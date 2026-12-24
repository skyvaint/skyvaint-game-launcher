using System.IO;
using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Skyvaint;

/// <summary>What every Steam and Epic account on this PC owns, installed or not. It is read from the lists the two
/// stores keep here themselves, one per account, so no account has to be signed in and no sign-in is ever read.
/// What was found is kept in data\library.json: an account a store has forgotten since does not lose its games.</summary>
internal static class Libraries
{
    public sealed record EpicGame(string App, string Name, string CatalogId);

    static readonly object Gate = new();
    static string Kept => Path.Combine(DataSafety.Root, "library.json");

    // ---------- Steam ----------

    /// <summary>Steam id => the numbers of the apps it owns (games, tools, extras: the caller picks the games).</summary>
    public static Dictionary<string, HashSet<string>> Steam(string steam)
    {
        var found = new Dictionary<string, HashSet<string>>();
        try
        {
            var packages = SteamPackages(Path.Combine(steam, "appcache", "packageinfo.vdf"));
            var users = Path.Combine(steam, "userdata");
            foreach (var dir in Directory.Exists(users) ? Directory.GetDirectories(users) : [])
            {
                if (!uint.TryParse(Path.GetFileName(dir), out var number) || number == 0) continue;
                try
                {
                    var file = Path.Combine(dir, "config", "licensecache");
                    if (!File.Exists(file)) continue;
                    var apps = new HashSet<string>();
                    foreach (var package in SteamLicenses(File.ReadAllBytes(file), number))
                        if (packages.TryGetValue(package, out var list)) apps.UnionWith(list);
                    if (apps.Count > 0) found[SteamAccounts.ToSteamId(number.ToString())] = apps;
                }
                catch { }
            }
        }
        catch { }
        return Remember("steam", found);
    }

    /// <summary>The packages one account has. Steam scrambles this list with a number stream that starts from the
    /// account's own number; inside is a plain protobuf list. Only the package number, its state and its owner are
    /// looked at.</summary>
    static List<uint> SteamLicenses(byte[] data, uint account)
    {
        var stream = new ValveStream((int)account);
        for (int i = 0; i < data.Length; i++) data[i] ^= (byte)stream.Next(32, 126);
        var list = new List<uint>();
        int end = data.Length - 4; // a checksum ends the file
        for (int p = 0; p < end;)
        {
            var (field, _, start, size) = Proto(data, ref p, end);
            if (field != 2 || size == 0) continue;
            ulong package = 0, flags = 0, owner = account;
            for (int q = start; q < start + size;)
            {
                var (f, value, _, _) = Proto(data, ref q, start + size);
                if (f == 1) package = value; else if (f == 7) flags = value; else if (f == 12) owner = value;
            }
            // 8, 16 and 32: run out, or cancelled. Another owner: lent by the Steam family, not its own.
            if ((flags & 56) == 0 && owner == account) list.Add((uint)package);
        }
        return list;
    }

    static (int field, ulong value, int start, int size) Proto(byte[] d, ref int p, int end)
    {
        ulong tag = Varint(d, ref p, end);
        int field = (int)(tag >> 3);
        switch (tag & 7)
        {
            case 0: return (field, Varint(d, ref p, end), 0, 0);
            case 1: p += 8; return (field, 0, 0, 0);
            case 5: p += 4; return (field, 0, 0, 0);
            case 2:
                int size = checked((int)Varint(d, ref p, end)), start = p;
                if (size < 0 || start + size > end) throw new InvalidDataException();
                p += size;
                return (field, 0, start, size);
            default: throw new InvalidDataException();
        }
    }

    static ulong Varint(byte[] d, ref int p, int end)
    {
        ulong value = 0;
        for (int shift = 0; shift < 64; shift += 7)
        {
            if (p >= end) throw new InvalidDataException();
            byte b = d[p++];
            value |= (ulong)(b & 127) << shift;
            if (b < 128) return value;
        }
        throw new InvalidDataException();
    }

    /// <summary>Valve's own number stream (Source SDK, "uniform random stream").</summary>
    sealed class ValveStream
    {
        int seed, last;
        readonly int[] table = new int[32];

        public ValveStream(int start) => seed = start < 0 ? start : -start;

        int Step()
        {
            int k = seed / 127773;
            seed = 16807 * (seed - k * 127773) - 2836 * k;
            if (seed < 0) seed += int.MaxValue;
            return seed;
        }

        int Raw()
        {
            if (seed <= 0 || last == 0)
            {
                seed = -seed < 1 ? 1 : -seed;
                for (int j = 39; j >= 0; j--) { int v = Step(); if (j < 32) table[j] = v; }
                last = table[0];
            }
            int next = Step(), at = last / 67108864;
            last = table[at];
            table[at] = next;
            return last;
        }

        public int Next(int low, int high)
        {
            uint span = (uint)(high - low + 1), most = 0x7FFFFFFF - 0x80000000 % span, n;
            do n = (uint)Raw(); while (n > most);
            return low + (int)(n % span);
        }
    }

    /// <summary>Package number => the apps in it.</summary>
    static Dictionary<uint, List<string>> SteamPackages(string path)
    {
        var map = new Dictionary<uint, List<string>>();
        if (!File.Exists(path)) return map;
        var d = File.ReadAllBytes(path);
        uint magic = BitConverter.ToUInt32(d, 0);
        if (magic >> 8 != 0x065655) return map;
        int head = (magic & 255) >= 0x28 ? 32 : 24; // checksum, change number and, from version 40, a token
        for (int p = 8; p + 4 <= d.Length;)
        {
            uint id = BitConverter.ToUInt32(d, p);
            if (id == uint.MaxValue) break;
            p += 4 + head;
            var apps = new List<string>();
            Walk(d, ref p, "", apps);
            map[id] = apps;
        }
        return map;
    }

    static void Walk(byte[] d, ref int p, string inside, List<string> apps)
    {
        while (true)
        {
            byte type = d[p++];
            if (type is 8 or 11) return;
            string key = Text(d, ref p);
            switch (type)
            {
                case 0: Walk(d, ref p, key, apps); break;
                case 1: Text(d, ref p); break;
                case 2 or 3 or 4 or 6:
                    if (type == 2 && inside == "appids") apps.Add(BitConverter.ToUInt32(d, p).ToString());
                    p += 4;
                    break;
                case 7 or 10: p += 8; break;
                default: throw new InvalidDataException();
            }
        }
    }

    static string Text(byte[] d, ref int p)
    {
        int start = p;
        while (d[p] != 0) p++;
        return Encoding.UTF8.GetString(d, start, p++ - start);
    }

    // ---------- Epic ----------

    static string EpicLists => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "EpicGamesLauncher", "Saved", "Data");

    /// <summary>Every Epic account that has been signed in on this PC and when Epic last wrote its list.</summary>
    public static List<(string id, long at)> EpicSeen()
    {
        var seen = new Dictionary<string, long>();
        lock (Gate)
            foreach (var (id, node) in Load()?["epic"] as JsonObject ?? []) seen[id] = (long?)(node?["at"] as JsonValue) ?? 0;
        try
        {
            foreach (var file in EpicFiles()) seen[EpicId(file)] = new DateTimeOffset(File.GetLastWriteTimeUtc(file)).ToUnixTimeMilliseconds();
        }
        catch { }
        return seen.Select(s => (s.Key, s.Value)).ToList();
    }

    static string[] EpicFiles() => Directory.Exists(EpicLists) ? Directory.GetFiles(EpicLists, "OC_*.dat").Where(f => Regex.IsMatch(EpicId(f), "^[0-9a-f]{32}$")).ToArray() : [];
    static string EpicId(string file) => Path.GetFileNameWithoutExtension(file)[3..].ToLowerInvariant();

    /// <summary>The games in every Epic account's own list, by app name, with who owns each. Epic's catalog also holds
    /// a few games that no list names; those come without an owner.</summary>
    public static Dictionary<string, (EpicGame game, List<string> owners)> Epic(JsonArray? catalog)
    {
        var games = new Dictionary<string, (EpicGame, List<string>)>(StringComparer.OrdinalIgnoreCase);
        var known = new Dictionary<string, JsonObject>();
        foreach (var item in catalog?.OfType<JsonObject>() ?? []) if (item["id"]?.ToString() is { Length: > 0 } id) known[id] = item;

        lock (Gate)
        {
            var kept = Load() ?? new JsonObject();
            var before = kept.ToJsonString();
            var accounts = kept["epic"] as JsonObject; if (accounts == null) kept["epic"] = accounts = new JsonObject();
            var loose = kept["epicLoose"] as JsonObject; if (loose == null) kept["epicLoose"] = loose = new JsonObject();
            var names = kept["epicNames"] as JsonObject; if (names == null) kept["epicNames"] = names = new JsonObject();
            var listed = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

            foreach (var (id, item) in known)
                if (EpicGameIn(item) is { } g) names[id] = new JsonObject { ["app"] = g.App, ["name"] = g.Name };

            foreach (var file in EpicFiles())
            {
                try
                {
                    var own = new JsonArray();
                    foreach (var item in EpicList(file)) own.Add(item);
                    if (own.Count > 0) accounts[EpicId(file)] = new JsonObject { ["at"] = new DateTimeOffset(File.GetLastWriteTimeUtc(file)).ToUnixTimeMilliseconds(), ["items"] = own };
                }
                catch { }
            }
            foreach (var (account, node) in accounts)
                foreach (var item in (node?["items"] as JsonArray)?.Select(x => x?.ToString() ?? "") ?? [])
                {
                    listed.Add(item);
                    if (names[item] is not JsonObject n) continue; // an engine version, an asset, or part of a game
                    string app = n["app"]!.ToString();
                    if (!games.TryGetValue(app, out var g)) games[app] = g = (new EpicGame(app, n["name"]!.ToString(), item), []);
                    if (!g.Item2.Contains(account)) g.Item2.Add(account);
                }
            foreach (var (id, item) in known) if (!listed.Contains(id) && EpicGameIn(item) != null) loose[id] = true;
            foreach (var id in loose.Select(x => x.Key).ToList())
            {
                if (listed.Contains(id)) { loose.Remove(id); continue; } // a list names it by now
                if (names[id] is JsonObject n && !games.ContainsKey(n["app"]!.ToString())) games[n["app"]!.ToString()] = (new EpicGame(n["app"]!.ToString(), n["name"]!.ToString(), id), []);
            }
            Save(kept, before);
        }
        return games;
    }

    /// <summary>A catalog entry that is a whole game for Windows, or null.</summary>
    static EpicGame? EpicGameIn(JsonObject item)
    {
        var kinds = (item["categories"] as JsonArray)?.Select(c => c?["path"]?.ToString() ?? "").ToList() ?? [];
        if (!kinds.Contains("games") || kinds.Any(k => k.StartsWith("addons")) || !string.IsNullOrEmpty(item["mainGameItem"]?["id"]?.ToString())) return null;
        var app = (item["releaseInfo"] as JsonArray)?.OfType<JsonObject>().FirstOrDefault(r => (r["platform"] as JsonArray)?.Any(p => p?.ToString() == "Windows") == true)?["appId"]?.ToString();
        var name = Clean(item["title"]?.ToString() ?? "");
        return string.IsNullOrEmpty(app) || name == "" ? null : new EpicGame(app, name, item["id"]!.ToString());
    }

    public static string Clean(string name) => name.Replace("®", "").Replace("™", "").Trim();

    /// <summary>The catalog ids in one account's list: a version, the account, a time, how many; then for each a
    /// namespace, a catalog id, an app name and 24 bytes that are not needed here.</summary>
    static List<string> EpicList(string file)
    {
        byte[] d;
        using (var fs = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
        using (var copy = new MemoryStream()) { fs.CopyTo(copy); d = copy.ToArray(); }
        int p = 4;
        string account = Unreal(d, ref p);
        if (!account.Equals(EpicId(file), StringComparison.OrdinalIgnoreCase)) throw new InvalidDataException();
        p += 8;
        int count = BitConverter.ToInt32(d, p);
        p += 4;
        if (count is < 0 or > 100000) throw new InvalidDataException();
        var list = new List<string>();
        for (int i = 0; i < count; i++) { Unreal(d, ref p); list.Add(Unreal(d, ref p)); Unreal(d, ref p); p += 24; }
        return list.Distinct().ToList();
    }

    static string Unreal(byte[] d, ref int p)
    {
        int n = BitConverter.ToInt32(d, p), at = p + 4;
        if (n == 0) { p = at; return ""; }
        int size = n > 0 ? n : checked(-n * 2);
        if (size > d.Length - at) throw new InvalidDataException();
        p = at + size;
        return n > 0 ? Encoding.UTF8.GetString(d, at, n - 1) : Encoding.Unicode.GetString(d, at, size - 2);
    }

    // ---------- what was found before ----------

    /// <summary>Keeps what was found now, and adds back the accounts the store no longer has a list for.</summary>
    static Dictionary<string, HashSet<string>> Remember(string store, Dictionary<string, HashSet<string>> found)
    {
        lock (Gate)
        {
            var kept = Load() ?? new JsonObject();
            var before = kept.ToJsonString();
            var all = kept[store] as JsonObject; if (all == null) kept[store] = all = new JsonObject();
            foreach (var (id, node) in all)
                if (!found.ContainsKey(id) && node is JsonArray old) found[id] = old.Select(x => x?.ToString() ?? "").ToHashSet();
            foreach (var (id, apps) in found) all[id] = new JsonArray(apps.OrderBy(a => a.Length).ThenBy(a => a, StringComparer.Ordinal).Select(a => (JsonNode?)a).ToArray());
            Save(kept, before);
        }
        return found;
    }

    static JsonObject? Load()
    {
        try { return File.Exists(Kept) ? JsonNode.Parse(File.ReadAllText(Kept)) as JsonObject : null; }
        catch { return null; }
    }

    static void Save(JsonObject kept, string before)
    {
        try { var now = kept.ToJsonString(); if (now != before) DataSafety.WriteAllText(Kept, now); }
        catch { }
    }
}
