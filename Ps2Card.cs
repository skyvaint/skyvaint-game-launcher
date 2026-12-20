using System.Buffers.Binary;
using System.Text;
using System.Text.Json.Nodes;

namespace Skyvaint;

/// <summary>
/// Reads a PlayStation 2 memory card file (the .ps2 files PCSX2 makes): which saves are on it, their titles, sizes,
/// dates and their own 3D icons, and how much room is left. Only reads; the card is opened shared, so PCSX2 can keep
/// it open.
///
/// The format: the file starts with "Sony PS2 Memory Card Format ". It is made of 512-byte pages; a file of
/// 8,650,752 bytes has 16 more bytes (error correction) after each page. Two pages make a cluster. The superblock in
/// the first page holds where the allocatable clusters start (alloc_offset), the first cluster of the root folder and,
/// at 0x50, the clusters that list the FAT's own clusters. A FAT entry is 0x80000000 + the next cluster, 0xFFFFFFFF at
/// the end. A folder entry is 512 bytes: mode (u16 at 0), length (u32 at 4), created (8), first cluster (u32 at 0x10),
/// modified (0x18) and the name (32 bytes at 0x40). icon.sys says "PS2D", holds the title in Shift-JIS at 192 and the
/// icon's file name at 260.
/// </summary>
sealed class Ps2Card
{
    const string Magic = "Sony PS2 Memory Card Format ";
    readonly byte[] raw;
    readonly int rawPage, pageLen, perCluster, clusterLen;
    readonly uint allocOffset, allocEnd, rootCluster, clustersPerCard;
    readonly uint[] ifc = new uint[32];

    public sealed record Save(string Dir, string Title, long Size, DateTime At, byte[]? Icon);

    Ps2Card(byte[] raw)
    {
        this.raw = raw;
        if (raw.Length < 0x200 || Encoding.ASCII.GetString(raw, 0, Magic.Length) != Magic) throw new InvalidDataException("This is not a PlayStation 2 memory card.");
        pageLen = BinaryPrimitives.ReadUInt16LittleEndian(raw.AsSpan(0x28));
        perCluster = BinaryPrimitives.ReadUInt16LittleEndian(raw.AsSpan(0x2A));
        if (pageLen is not (512 or 1024) || perCluster is < 1 or > 16) throw new InvalidDataException("This memory card has a layout Skyvaint does not know.");
        clustersPerCard = BinaryPrimitives.ReadUInt32LittleEndian(raw.AsSpan(0x30));
        allocOffset = BinaryPrimitives.ReadUInt32LittleEndian(raw.AsSpan(0x34));
        allocEnd = BinaryPrimitives.ReadUInt32LittleEndian(raw.AsSpan(0x38));
        rootCluster = BinaryPrimitives.ReadUInt32LittleEndian(raw.AsSpan(0x3C));
        for (int i = 0; i < 32; i++) ifc[i] = BinaryPrimitives.ReadUInt32LittleEndian(raw.AsSpan(0x50 + i * 4));
        // With error correction bytes, each page is followed by 16 more (pages of 512) or 32 (pages of 1024).
        long plain = (long)clustersPerCard * perCluster * pageLen;
        rawPage = raw.Length > plain ? pageLen + pageLen / 32 : pageLen;
        clusterLen = pageLen * perCluster;
    }

    public static Ps2Card Open(string file)
    {
        using var fs = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
        if (fs.Length > 256L * 1024 * 1024) throw new InvalidDataException("This file is too big to be a memory card.");
        var b = new byte[fs.Length];
        fs.ReadExactly(b);
        return new Ps2Card(b);
    }

    /// <summary>One cluster's data (absolute cluster number), without the error correction bytes.</summary>
    byte[] Cluster(uint n)
    {
        var data = new byte[clusterLen];
        for (int p = 0; p < perCluster; p++)
        {
            long at = ((long)n * perCluster + p) * rawPage;
            if (at + pageLen > raw.Length) throw new InvalidDataException("The card is shorter than it says.");
            Buffer.BlockCopy(raw, (int)at, data, p * pageLen, pageLen);
        }
        return data;
    }

    readonly Dictionary<uint, byte[]> cache = new();
    byte[] Cached(uint n) => cache.TryGetValue(n, out var c) ? c : cache[n] = Cluster(n);

    /// <summary>The FAT entry of a cluster counted from alloc_offset.</summary>
    uint Fat(uint rel)
    {
        int per = clusterLen / 4;
        uint fatIndex = rel / (uint)per, indirect = fatIndex / (uint)per;
        if (indirect >= ifc.Length) throw new InvalidDataException("The card's table is damaged.");
        uint fatCluster = BinaryPrimitives.ReadUInt32LittleEndian(Cached(ifc[indirect]).AsSpan((int)(fatIndex % per) * 4));
        return BinaryPrimitives.ReadUInt32LittleEndian(Cached(fatCluster).AsSpan((int)(rel % per) * 4));
    }

    /// <summary>The clusters of a file or folder, in order (counted from alloc_offset).</summary>
    IEnumerable<uint> Chain(uint first)
    {
        var seen = new HashSet<uint>();
        for (uint c = first; c != 0xFFFFFFFF && c < clustersPerCard && seen.Add(c);)
        {
            yield return c;
            uint e = Fat(c);
            if ((e & 0x80000000) == 0 || e == 0xFFFFFFFF) break;
            c = e & 0x7FFFFFFF;
        }
    }

    byte[] Read(uint first, long length)
    {
        using var ms = new MemoryStream();
        foreach (var c in Chain(first))
        {
            var d = Cached(allocOffset + c);
            ms.Write(d, 0, (int)Math.Min(d.Length, length - ms.Length));
            if (ms.Length >= length) break;
        }
        return ms.ToArray();
    }

    sealed record Entry(ushort Mode, uint Length, uint Cluster, DateTime Modified, string Name)
    {
        public bool Exists => (Mode & 0x8000) != 0;
        public bool IsDir => (Mode & 0x0020) != 0;
    }

    List<Entry> Folder(uint first, uint count)
    {
        var list = new List<Entry>();
        int per = clusterLen / 512;
        foreach (var c in Chain(first))
        {
            var d = Cached(allocOffset + c);
            for (int i = 0; i < per && list.Count < count; i++)
            {
                var s = d.AsSpan(i * 512, 512);
                var name = Encoding.ASCII.GetString(s.Slice(0x40, 32)).TrimEnd('\0');
                list.Add(new Entry(BinaryPrimitives.ReadUInt16LittleEndian(s), BinaryPrimitives.ReadUInt32LittleEndian(s[4..]),
                    BinaryPrimitives.ReadUInt32LittleEndian(s[0x10..]), Time(s.Slice(0x18, 8)), name));
            }
            if (list.Count >= count) break;
        }
        return list;
    }

    /// <summary>Card times are Japan time (UTC+9): unused, seconds, minutes, hours, day, month, year (u16).</summary>
    static DateTime Time(ReadOnlySpan<byte> t)
    {
        try
        {
            int year = BinaryPrimitives.ReadUInt16LittleEndian(t[6..]);
            if (year < 1990 || t[5] is 0 or > 12 || t[4] is 0 or > 31) return DateTime.MinValue;
            return new DateTime(year, t[5], t[4], Math.Min((int)t[3], 23), Math.Min((int)t[2], 59), Math.Min((int)t[1], 59), DateTimeKind.Utc).AddHours(-9).ToLocalTime();
        }
        catch { return DateTime.MinValue; }
    }

    public long Free()
    {
        long free = 0;
        uint usable = Math.Min(allocEnd, clustersPerCard - allocOffset);
        for (uint c = 0; c < usable; c++)
        {
            try { if ((Fat(c) & 0x80000000) == 0) free += clusterLen; } catch { break; }
        }
        return free;
    }

    static bool encodings;

    public List<Save> Saves()
    {
        if (!encodings) { Encoding.RegisterProvider(CodePagesEncodingProvider.Instance); encodings = true; }
        var root = Folder(rootCluster, 2);
        if (root.Count == 0) return [];
        var all = Folder(rootCluster, Math.Max(2, root[0].Length));
        var saves = new List<Save>();
        foreach (var e in all.Skip(2).Where(e => e.Exists && e.IsDir))
        {
            try
            {
                var files = Folder(e.Cluster, Math.Max(2, e.Length)).Skip(2).Where(f => f.Exists && !f.IsDir).ToList();
                long size = files.Sum(f => (long)Math.Ceiling(f.Length / (double)clusterLen) * clusterLen);
                string title = e.Name;
                byte[]? icon = null;
                var sys = files.FirstOrDefault(f => f.Name.Equals("icon.sys", StringComparison.OrdinalIgnoreCase));
                if (sys != null && sys.Length >= 964)
                {
                    var b = Read(sys.Cluster, sys.Length);
                    if (Encoding.ASCII.GetString(b, 0, 4) == "PS2D")
                    {
                        int lineBreak = BinaryPrimitives.ReadUInt16LittleEndian(b.AsSpan(6));
                        var bytes = b.AsSpan(192, 68).ToArray();
                        int end = Array.IndexOf(bytes, (byte)0);
                        var sjis = Encoding.GetEncoding(932).GetString(bytes, 0, end < 0 ? bytes.Length : end);
                        // The break is a byte position: the second line starts there.
                        if (lineBreak > 0 && lineBreak < (end < 0 ? bytes.Length : end))
                            sjis = Encoding.GetEncoding(932).GetString(bytes, 0, lineBreak) + " " + Encoding.GetEncoding(932).GetString(bytes, lineBreak, (end < 0 ? bytes.Length : end) - lineBreak);
                        title = sjis.Normalize(NormalizationForm.FormKC).Replace('\u3000', ' ').Trim();
                        var iconName = Encoding.ASCII.GetString(b, 260, 64).TrimEnd('\0');
                        var ic = files.FirstOrDefault(f => f.Name.Equals(iconName, StringComparison.OrdinalIgnoreCase));
                        if (ic != null && ic.Length is > 20 and < 2_000_000) icon = Read(ic.Cluster, ic.Length);
                    }
                }
                saves.Add(new Save(e.Name, title == "" ? e.Name : title, size, e.Modified, icon));
            }
            catch { saves.Add(new Save(e.Name, e.Name, 0, e.Modified, null)); }
        }
        return saves.OrderByDescending(s => s.At).ToList();
    }

    /// <summary>The card as the page wants it.</summary>
    public static JsonObject Describe(string file)
    {
        var reply = new JsonObject { ["type"] = "card", ["path"] = file };
        try
        {
            var card = Open(file);
            reply["free"] = card.Free();
            reply["saves"] = new JsonArray(card.Saves().Select(s => (JsonNode)new JsonObject
            {
                ["dir"] = s.Dir, ["title"] = s.Title, ["size"] = s.Size,
                ["at"] = s.At == DateTime.MinValue ? 0 : new DateTimeOffset(s.At).ToUnixTimeMilliseconds(),
                ["icon"] = s.Icon != null ? Convert.ToBase64String(s.Icon) : "",
            }).ToArray());
        }
        catch (Exception ex) { reply["error"] = ex.Message; reply["saves"] = new JsonArray(); }
        return reply;
    }
}
