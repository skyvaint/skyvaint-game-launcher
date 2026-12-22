using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json.Nodes;

namespace Skyvaint;

// Code in the shell: the editor in Work can write, create, rename and delete, but only inside the folders you listed
// in Work (and your projects' folders), checked the same way reading is (MainForm.Work.cs: CodeRoots, Allowed).
// Every answer is codeDone {op, ok, error, ...} with the question's token. Deleting goes to the Recycle Bin.
public sealed partial class MainForm
{
    // Asked before every other handler. Return true only for messages this file answers.
    bool OnCodeMessage(JsonObject m)
    {
        if (m["type"]?.ToString() != "code") return false;
        var op = m["op"]?.ToString() ?? "";
        var token = m["token"]?.DeepClone();
        void Reply(JsonObject r) { r["type"] = "codeDone"; r["op"] = op; r["token"] = token?.DeepClone(); if (r["ok"] == null) r["ok"] = r["error"] == null; Send(r); }

        switch (op)
        {
            case "pickFolder":
                // On the UI thread: the dialog belongs to the window.
                try
                {
                    using var dlg = new FolderBrowserDialog { Description = "Choose a folder with your code. skyvaint utility reads and writes only inside the folders you add.", UseDescriptionForTitle = true, ShowNewFolderButton = true };
                    var start = m["start"]?.ToString();
                    if (!string.IsNullOrWhiteSpace(start) && Directory.Exists(start)) dlg.InitialDirectory = start;
                    if (dlg.ShowDialog(this) != DialogResult.OK || string.IsNullOrWhiteSpace(dlg.SelectedPath)) { Reply(new JsonObject { ["path"] = "", ["ok"] = false }); return true; }
                    var full = Path.GetFullPath(dlg.SelectedPath).TrimEnd('\\');
                    if (full.Length <= 3) { Reply(new JsonObject { ["path"] = "", ["error"] = "A whole drive is too much. Choose the folder of a project." }); return true; }
                    lock (codePicked) codePicked.Add(full);
                    Reply(new JsonObject { ["path"] = full });
                }
                catch (Exception ex) { Reply(new JsonObject { ["error"] = ex.Message }); }
                return true;

            case "delete":
                // On the UI thread too: if the Recycle Bin cannot take it (a network drive), Windows itself asks first.
                try { Reply(CodeDelete(m["path"]?.ToString() ?? "")); }
                catch (Exception ex) { Reply(new JsonObject { ["error"] = ex.Message }); }
                return true;

            case "scratch":
                // An empty page to write in at once: Documents\skyvaint code\page N.luau. Nothing that is there is touched.
                try
                {
                    var pages = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments), "skyvaint code");
                    Directory.CreateDirectory(pages);
                    int n = 1;
                    while (File.Exists(Path.Combine(pages, $"page {n}.luau"))) n++;
                    var file = Path.Combine(pages, $"page {n}.luau");
                    using (new FileStream(file, FileMode.CreateNew)) { }
                    lock (codePicked) codePicked.Add(pages);
                    Reply(new JsonObject { ["path"] = pages, ["file"] = file });
                }
                catch (Exception ex) { Reply(new JsonObject { ["error"] = ex.Message }); }
                return true;

            case "read": case "write": case "create": case "rename": case "stat":
                _ = Task.Run(() => CodeOp(op, m)).ContinueWith(t =>
                {
                    var r = t.Status == TaskStatus.RanToCompletion ? t.Result : new JsonObject { ["error"] = t.Exception?.InnerException?.Message ?? "That did not work." };
                    BeginInvoke(() => Reply(r));
                });
                return true;

            default:
                Reply(new JsonObject { ["error"] = "Unknown request: " + op });
                return true;
        }
    }

    /// <summary>Folders chosen with pickFolder in this run. They count until the page has saved them into Work.</summary>
    static readonly HashSet<string> codePicked = new(StringComparer.OrdinalIgnoreCase);

    static List<string> CodeWriteRoots()
    {
        var roots = CodeRoots();
        lock (codePicked) roots.AddRange(codePicked.Where(Directory.Exists));
        return roots.Distinct(StringComparer.OrdinalIgnoreCase).ToList();
    }

    static string Need(string path, List<string> roots) =>
        Allowed(path, roots) ?? throw new Exception($"{path} is not in a folder Work may use. Add the folder in Code first.");

    static bool IsRoot(string full, List<string> roots) => roots.Any(r => r.Equals(full, StringComparison.OrdinalIgnoreCase));

    static long Mtime(FileSystemInfo f) => new DateTimeOffset(f.LastWriteTimeUtc).ToUnixTimeMilliseconds();

    static readonly HashSet<string> Reserved = new(StringComparer.OrdinalIgnoreCase) { "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8", "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9" };

    static void CheckName(string name)
    {
        if (string.IsNullOrWhiteSpace(name) || name == "." || name == "..") throw new Exception("The name is empty.");
        if (name.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0) throw new Exception("A name cannot hold \\ / : * ? \" < > |.");
        if (name.EndsWith(' ') || name.EndsWith('.')) throw new Exception("A name cannot end with a space or a dot.");
        if (Reserved.Contains(Path.GetFileNameWithoutExtension(name))) throw new Exception(name + " is a name Windows keeps for itself.");
    }

    /// <summary>The encoding a file is in, from its first bytes: utf8, utf8bom, utf16le or utf16be.</summary>
    static string EncodingOf(byte[] b, int n)
    {
        if (n >= 3 && b[0] == 0xEF && b[1] == 0xBB && b[2] == 0xBF) return "utf8bom";
        if (n >= 2 && b[0] == 0xFF && b[1] == 0xFE) return "utf16le";
        if (n >= 2 && b[0] == 0xFE && b[1] == 0xFF) return "utf16be";
        return "utf8";
    }

    static byte[] Encode(string text, string enc) => enc switch
    {
        "utf8bom" => [.. Encoding.UTF8.GetPreamble(), .. new UTF8Encoding(false).GetBytes(text)],
        "utf16le" => [.. Encoding.Unicode.GetPreamble(), .. Encoding.Unicode.GetBytes(text)],
        "utf16be" => [.. Encoding.BigEndianUnicode.GetPreamble(), .. Encoding.BigEndianUnicode.GetBytes(text)],
        _ => new UTF8Encoding(false).GetBytes(text),
    };

    static JsonObject CodeOp(string op, JsonObject m)
    {
        string Str(string key) => m[key]?.ToString() ?? "";
        var roots = CodeWriteRoots();
        switch (op)
        {
            case "read":
            {
                // Like files {op read}, with what saving needs: when it was last written, its encoding and line ends.
                var full = Need(Str("path"), roots);
                const int Max = 16 * 1024 * 1024;
                var info = new FileInfo(full);
                if (!info.Exists) throw new Exception(Path.GetFileName(full) + " is not there any more.");
                using var fs = new FileStream(full, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
                long size = fs.Length;
                var buf = new byte[(int)Math.Min(size, Max)];
                int read = 0;
                while (read < buf.Length) { int n = fs.Read(buf, read, buf.Length - read); if (n == 0) break; read += n; }
                var enc = EncodingOf(buf, read);
                if (enc.StartsWith("utf8") && buf.AsSpan(0, Math.Min(read, 8000)).IndexOf((byte)0) >= 0) throw new Exception("This file is not text, so it is not opened here.");
                var text = Decode(buf, read);
                int crlf = 0, lf = 0;
                for (int i = 0; i < text.Length && crlf + lf < 2000; i++) if (text[i] == '\n') { if (i > 0 && text[i - 1] == '\r') crlf++; else lf++; }
                return new JsonObject
                {
                    ["path"] = Str("path"), ["text"] = text, ["size"] = size, ["mtime"] = Mtime(info), ["enc"] = enc,
                    ["eol"] = crlf > lf ? "crlf" : lf > 0 ? "lf" : "", ["truncated"] = size > Max,
                    ["readonly"] = info.IsReadOnly || size > Max,
                };
            }

            case "write":
            {
                var full = Need(Str("path"), roots);
                if (Directory.Exists(full)) throw new Exception("That is a folder.");
                var info = new FileInfo(full);
                bool force = m["force"]?.GetValue<bool>() == true;
                long expect = m["mtime"]?.GetValue<long>() ?? 0;
                if (info.Exists)
                {
                    if (info.IsReadOnly) throw new Exception(info.Name + " is read-only.");
                    // Someone else (Studio, Rojo, git, another editor) wrote it after it was read: do not lose their change.
                    if (!force && expect > 0 && Math.Abs(Mtime(info) - expect) > 1)
                        return new JsonObject { ["ok"] = false, ["conflict"] = true, ["mtime"] = Mtime(info), ["error"] = info.Name + " changed on disk after it was opened." };
                }
                else if (!force && expect > 0)
                    return new JsonObject { ["ok"] = false, ["conflict"] = true, ["gone"] = true, ["error"] = Path.GetFileName(full) + " was deleted or moved after it was opened." };

                // The page sends \n only. Keep the file's own line ends and encoding.
                var text = Str("text").Replace("\r\n", "\n");
                if (Str("eol") == "crlf") text = text.Replace("\n", "\r\n");
                var enc = Str("enc");
                if (enc == "" && info.Exists) { var head = new byte[3]; int n; using (var f = new FileStream(full, FileMode.Open, FileAccess.Read, FileShare.ReadWrite)) n = f.Read(head, 0, 3); enc = EncodingOf(head, n); }
                var bytes = Encode(text, enc);

                // Atomic: write beside it, flush to the disk, then swap. A crash never leaves half a file.
                var dir = Path.GetDirectoryName(full)!;
                Directory.CreateDirectory(dir);
                var tmp = Path.Combine(dir, "." + Path.GetFileName(full) + "." + Guid.NewGuid().ToString("N")[..8] + ".svtmp");
                try
                {
                    using (var fs = new FileStream(tmp, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                    {
                        fs.Write(bytes, 0, bytes.Length);
                        fs.Flush(true);
                    }
                    if (info.Exists)
                    {
                        try { File.Replace(tmp, full, null, ignoreMetadataErrors: true); }
                        catch (IOException) { File.Copy(tmp, full, overwrite: true); } // some synced folders refuse Replace
                    }
                    else File.Move(tmp, full);
                }
                finally { try { if (File.Exists(tmp)) File.Delete(tmp); } catch { } }
                var now = new FileInfo(full);
                return new JsonObject { ["path"] = Str("path"), ["mtime"] = Mtime(now), ["size"] = now.Length, ["enc"] = enc };
            }

            case "create":
            {
                var full = Need(Str("path"), roots);
                if (IsRoot(full, roots)) throw new Exception("That folder is already there.");
                // Every new part of the path must be a good name, also the folders made on the way (src/server/Foo.luau).
                var root = roots.Where(r => full.StartsWith(r + "\\", StringComparison.OrdinalIgnoreCase)).OrderByDescending(r => r.Length).First();
                foreach (var part in full[(root.Length + 1)..].Split('\\')) CheckName(part);
                if (File.Exists(full) || Directory.Exists(full)) throw new Exception(Path.GetFileName(full) + " is already there.");
                if (m["dir"]?.GetValue<bool>() == true)
                {
                    Directory.CreateDirectory(full);
                    return new JsonObject { ["path"] = full, ["dir"] = true };
                }
                Directory.CreateDirectory(Path.GetDirectoryName(full)!);
                if (Allowed(full, roots) == null) throw new Exception("That folder leads outside the folders Work may use.");
                var text = Str("text").Replace("\r\n", "\n");
                if (Str("eol") == "crlf") text = text.Replace("\n", "\r\n");
                using (var fs = new FileStream(full, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                {
                    var bytes = Encode(text, Str("enc"));
                    fs.Write(bytes, 0, bytes.Length);
                    fs.Flush(true);
                }
                var info = new FileInfo(full);
                return new JsonObject { ["path"] = full, ["dir"] = false, ["mtime"] = Mtime(info), ["size"] = info.Length };
            }

            case "rename":
            {
                var from = Need(Str("from"), roots);
                var to = Need(Str("to"), roots);
                if (IsRoot(from, roots)) throw new Exception("A folder of your list cannot be renamed here. Remove it from the list and add it again instead.");
                CheckName(Path.GetFileName(to));
                if (!string.Equals(Path.GetDirectoryName(from), Path.GetDirectoryName(to), StringComparison.OrdinalIgnoreCase) && !Directory.Exists(Path.GetDirectoryName(to)))
                    throw new Exception("The folder it should go to is not there.");
                bool isDir = Directory.Exists(from);
                if (!isDir && !File.Exists(from)) throw new Exception(Path.GetFileName(from) + " is not there any more.");
                bool sameName = string.Equals(from, to, StringComparison.OrdinalIgnoreCase);
                if (from == to) return new JsonObject { ["from"] = from, ["to"] = to, ["dir"] = isDir };
                if (!sameName && (File.Exists(to) || Directory.Exists(to))) throw new Exception(Path.GetFileName(to) + " is already there.");
                if (isDir && to.StartsWith(from + "\\", StringComparison.OrdinalIgnoreCase)) throw new Exception("A folder cannot go inside itself.");
                // Only the case changes (shop.luau to Shop.luau): Windows needs a step through another name.
                var step = sameName ? from + "." + Guid.NewGuid().ToString("N")[..6] + ".svtmp" : null;
                if (isDir) { if (step != null) { Directory.Move(from, step); Directory.Move(step, to); } else Directory.Move(from, to); }
                else { if (step != null) { File.Move(from, step); File.Move(step, to); } else File.Move(from, to); }
                return new JsonObject { ["from"] = from, ["to"] = to, ["dir"] = isDir };
            }

            case "stat":
            {
                var items = new JsonArray();
                var paths = (m["paths"] as JsonArray)?.Select(p => p?.ToString() ?? "").ToList() ?? [];
                if (Str("path") != "") paths.Insert(0, Str("path"));
                foreach (var p in paths.Take(200))
                {
                    var full = Allowed(p, roots);
                    if (full == null) { items.Add(new JsonObject { ["path"] = p, ["exists"] = false, ["error"] = "not allowed" }); continue; }
                    if (Directory.Exists(full)) { items.Add(new JsonObject { ["path"] = p, ["exists"] = true, ["dir"] = true, ["mtime"] = Mtime(new DirectoryInfo(full)) }); continue; }
                    var info = new FileInfo(full);
                    items.Add(info.Exists ? new JsonObject { ["path"] = p, ["exists"] = true, ["dir"] = false, ["size"] = info.Length, ["mtime"] = Mtime(info), ["readonly"] = info.IsReadOnly } : new JsonObject { ["path"] = p, ["exists"] = false });
                }
                var first = items.Count > 0 ? (JsonObject)items[0]!.DeepClone() : new JsonObject();
                first["items"] = items;
                return first;
            }
        }
        throw new Exception("Unknown request: " + op);
    }

    // ---------- to the Recycle Bin ----------

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct SHFILEOPSTRUCT
    {
        public IntPtr hwnd;
        public uint wFunc;
        public string pFrom;
        public string? pTo;
        public ushort fFlags;
        [MarshalAs(UnmanagedType.Bool)] public bool fAnyOperationsAborted;
        public IntPtr hNameMappings;
        public string? lpszProgressTitle;
    }

    [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
    static extern int SHFileOperation(ref SHFILEOPSTRUCT op);

    JsonObject CodeDelete(string path)
    {
        var roots = CodeWriteRoots();
        var full = Need(path, roots);
        if (IsRoot(full, roots)) throw new Exception("A folder of your list is not deleted from here. Remove it from the list instead.");
        bool isDir = Directory.Exists(full);
        if (!isDir && !File.Exists(full)) throw new Exception(Path.GetFileName(full) + " is not there any more.");
        const uint FO_DELETE = 3;
        const ushort FOF_SILENT = 0x4, FOF_NOCONFIRMATION = 0x10, FOF_ALLOWUNDO = 0x40, FOF_WANTNUKEWARNING = 0x4000;
        var op = new SHFILEOPSTRUCT
        {
            hwnd = Handle,
            wFunc = FO_DELETE,
            pFrom = full + "\0\0",
            // ALLOWUNDO sends it to the Recycle Bin. WANTNUKEWARNING makes Windows ask when it cannot, instead of
            // deleting it for good without a word.
            fFlags = (ushort)(FOF_ALLOWUNDO | FOF_NOCONFIRMATION | FOF_WANTNUKEWARNING | FOF_SILENT),
        };
        int rc = SHFileOperation(ref op);
        if (op.fAnyOperationsAborted) return new JsonObject { ["path"] = path, ["ok"] = false, ["cancelled"] = true, ["error"] = "Not deleted." };
        if (rc != 0) throw new Exception($"Windows could not move it to the Recycle Bin (code {rc}).");
        if (File.Exists(full) || Directory.Exists(full)) throw new Exception("It is still there: something has it open.");
        return new JsonObject { ["path"] = path, ["dir"] = isDir, ["recycled"] = true };
    }
}
