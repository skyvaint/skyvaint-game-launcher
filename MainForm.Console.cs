using System.Diagnostics;
using System.Text;
using System.Text.Json.Nodes;

namespace Skyvaint;

// Console in the shell: the disc files of games you own (PlayStation 2, GameCube and Wii) started in the emulator you
// already have, the memory cards with backups, and real terminals that keep running while the page is closed.
// What it remembers (folders, names, pictures, emulators) is in data\discs.json.
public sealed partial class MainForm
{
    static string DiscsPath => Path.Combine(DataDir, "discs.json");
    static string CardCopies => Path.Combine(DataSafety.BackupDir, "cards");
    readonly Dictionary<string, ConPty> terms = new();
    readonly Dictionary<string, StringBuilder> termOut = new();
    System.Windows.Forms.Timer? termFlush;

    bool OnConsoleMessage(JsonObject m)
    {
        string Str(string key) => m[key]?.ToString() ?? "";
        switch (Str("type"))
        {
            case "discs":
                var token = m["token"]?.DeepClone();
                var copy = (JsonObject)m.DeepClone();
                _ = Task.Run(() => Discs(copy)).ContinueWith(t =>
                {
                    var reply = t.Status == TaskStatus.RanToCompletion ? t.Result : new JsonObject { ["type"] = "notice", ["ok"] = false, ["text"] = t.Exception?.InnerException?.Message ?? "That did not work." };
                    if (reply == null) return;
                    reply["token"] = token;
                    BeginInvoke(() => { Send(reply); if (reply["type"]?.ToString() == "discPlay" && reply["process"]?.ToString() is { Length: > 0 } emu) _ = DiscStarted(emu); });
                });
                return true;

            case "terminal":
                Terminal(m);
                return true;
        }
        return false;
    }

    // ---------- discs ----------

    static readonly Dictionary<string, (string name, string emu)> DiscSystems = new()
    {
        ["ps2"] = ("PlayStation 2", "PCSX2"),
        ["gc"] = ("GameCube and Wii", "Dolphin"),
    };

    /// <summary>The same ending as any other game: stay in front until the emulator's window is there, then step aside.</summary>
    async Task DiscStarted(string process)
    {
        try
        {
            if (mode != "home") return;
            var window = BehaviorFlag("waitForGame", fallback: true) ? await WaitForGame([process], new HashSet<int>(), 1) : IntPtr.Zero;
            await AfterLaunch(window);
        }
        catch (Exception ex) { StartupGuard.Log("Disc start", ex); }
    }

    JsonObject? Discs(JsonObject m)
    {
        string Str(string key) => m[key]?.ToString() ?? "";
        var d = ReadJson(DiscsPath) ?? new JsonObject();
        JsonObject Obj(string k) => d[k] as JsonObject ?? (JsonObject)(d[k] = new JsonObject());
        JsonArray folders = d["folders"] as JsonArray ?? (JsonArray)(d["folders"] = new JsonArray());
        string? Emu(string system) => system == "ps2" ? Emulators.FindPcsx2(Obj("emulators")["ps2"]?.ToString()) : Emulators.FindDolphin(Obj("emulators")["gc"]?.ToString());
        string path = Str("path");
        switch (Str("op"))
        {
            case "folder":
                var full = Path.GetFullPath(path);
                var have = folders.Select(f => f?.ToString()).FirstOrDefault(f => string.Equals(f, full, StringComparison.OrdinalIgnoreCase));
                if (m["on"]?.GetValue<bool>() == true) { if (have == null && Directory.Exists(full)) folders.Add(full); }
                else if (have != null) folders.Remove(folders.First(f => f?.ToString() == have));
                WriteJson(DiscsPath, d);
                return null;
            case "emulator":
                if (File.Exists(path) && path.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)) { Obj("emulators")[Str("system")] = path; WriteJson(DiscsPath, d); }
                return null;
            case "name":
                Obj("names")[path] = Str("name").Trim();
                WriteJson(DiscsPath, d);
                return null;
            case "cover":
                Obj("covers")[path] = Str("url");
                WriteJson(DiscsPath, d);
                return null;
            case "play":
            {
                var system = Str("system");
                var emu = Emu(system);
                if (emu == null) return new JsonObject { ["type"] = "discPlay", ["error"] = $"{(DiscSystems.TryGetValue(system, out var s) ? s.emu : "The emulator")} was not found. Choose where it is under Folders and emulators." };
                if (!File.Exists(path) || !KnownDisc(path, folders)) return new JsonObject { ["type"] = "discPlay", ["error"] = "That disc is not in one of your folders any more." };
                if (path.EndsWith(".zip", StringComparison.OrdinalIgnoreCase)) return new JsonObject { ["type"] = "discPlay", ["error"] = "This disc is inside a .zip. Unpack it next to the .zip first; it then shows up here by itself." };
                var psi = new ProcessStartInfo(emu) { UseShellExecute = false, WorkingDirectory = Path.GetDirectoryName(emu) };
                // PCSX2 boots the file it is given; Dolphin needs -e (run this).
                if (system == "gc") psi.ArgumentList.Add("-e");
                psi.ArgumentList.Add(path);
                Detached.Start(psi);
                Obj("last")[path] = DateTimeOffset.Now.ToUnixTimeMilliseconds();
                WriteJson(DiscsPath, d);
                return new JsonObject { ["type"] = "discPlay", ["process"] = Path.GetFileNameWithoutExtension(emu) };
            }
            case "game":
            {
                // A tile in Games that starts this disc in its emulator. The page puts it on the shelf.
                var item = DiscItems(folders, d).FirstOrDefault(x => string.Equals(x["path"]?.ToString(), path, StringComparison.OrdinalIgnoreCase));
                var emu = item == null ? null : Emu(item["system"]!.ToString());
                if (item == null || emu == null) return new JsonObject { ["type"] = "notice", ["ok"] = false, ["text"] = "The emulator for this disc was not found." };
                var id = "disc_" + Convert.ToHexString(System.Security.Cryptography.SHA1.HashData(Encoding.UTF8.GetBytes(path.ToLowerInvariant())), 0, 5).ToLowerInvariant();
                return new JsonObject
                {
                    ["type"] = "discGame",
                    ["game"] = new JsonObject
                    {
                        ["id"] = id, ["scanId"] = id, ["name"] = item["name"]?.ToString(), ["platform"] = "emu", ["target"] = emu,
                        ["args"] = item["system"]!.ToString() == "gc" ? $"-e \"{path}\"" : $"\"{path}\"",
                        ["process"] = Path.GetFileNameWithoutExtension(emu), ["cover"] = item["cover"]?.ToString() ?? "", ["hero"] = "", ["icon"] = "", ["tagline"] = "",
                    },
                };
            }
            case "card":
                if (!KnownCard(path)) return new JsonObject { ["type"] = "card", ["path"] = path, ["error"] = "That memory card is not one skyvaint found.", ["saves"] = new JsonArray() };
                return Ps2Card.Describe(path);
            case "backup":
                if (!KnownCard(path)) return new JsonObject { ["type"] = "cardDone", ["error"] = "That memory card is not one skyvaint found." };
                try { BackupCard(path); return new JsonObject { ["type"] = "cardDone", ["copies"] = Copies(path) }; }
                catch (Exception ex) { return new JsonObject { ["type"] = "cardDone", ["error"] = "Not backed up: " + ex.Message }; }
            case "restore":
            {
                if (!KnownCard(path)) return new JsonObject { ["type"] = "cardDone", ["error"] = "That memory card is not one skyvaint found." };
                if (Process.GetProcesses().Any(p => { try { return p.ProcessName.StartsWith("pcsx2", StringComparison.OrdinalIgnoreCase) || p.ProcessName.StartsWith("dolphin", StringComparison.OrdinalIgnoreCase); } catch { return false; } finally { p.Dispose(); } }))
                    return new JsonObject { ["type"] = "cardDone", ["error"] = "Close the emulator first: it has the card open." };
                long at = Whole(m["at"]);
                var file = CopyFiles(path).FirstOrDefault(f => Math.Abs(new DateTimeOffset(File.GetLastWriteTime(f)).ToUnixTimeMilliseconds() - at) < 2000);
                if (file == null) return new JsonObject { ["type"] = "cardDone", ["error"] = "That copy is not there any more." };
                try
                {
                    BackupCard(path); // what is on it now is kept too
                    var tmp = path + ".restoring";
                    File.Copy(file, tmp, overwrite: true);
                    File.Move(tmp, path, overwrite: true);
                    return new JsonObject { ["type"] = "cardDone", ["copies"] = Copies(path) };
                }
                catch (Exception ex) { return new JsonObject { ["type"] = "cardDone", ["error"] = "Not put back: " + ex.Message }; }
            }
            default: // list
                var systems = new JsonObject();
                foreach (var (k, (name, emu)) in DiscSystems) systems[k] = new JsonObject { ["name"] = name, ["emu"] = emu, ["path"] = Emu(k) };
                return new JsonObject
                {
                    ["type"] = "discs",
                    ["items"] = DiscItems(folders, d),
                    ["systems"] = systems,
                    ["folders"] = folders.DeepClone(),
                    ["cards"] = Cards(),
                };
        }
    }

    static JsonArray DiscItems(JsonArray folders, JsonObject d)
    {
        var found = Emulators.ScanFiles(folders.Select(f => f?.ToString() ?? "").Where(f => f != ""), []);
        var items = new JsonArray();
        foreach (var x in found.OfType<JsonObject>())
        {
            var p = x["path"]?.ToString() ?? "";
            items.Add(new JsonObject
            {
                ["path"] = p,
                ["name"] = d["names"]?[p]?.ToString() is { Length: > 0 } n ? n : x["name"]?.ToString(),
                ["system"] = x["kind"]?.ToString() == "wii" ? "gc" : "ps2",
                ["size"] = x["size"]?.DeepClone(),
                ["cover"] = d["covers"]?[p]?.ToString() ?? "",
                ["last"] = d["last"]?[p]?.DeepClone() ?? 0L,
            });
        }
        return new JsonArray(items.OfType<JsonObject>().OrderByDescending(i => Whole(i["last"])).ThenBy(i => i["name"]?.ToString()).Select(i => (JsonNode)i.DeepClone()).ToArray());
    }

    static bool KnownDisc(string path, JsonArray folders) =>
        folders.Select(f => f?.ToString() ?? "").Any(f => f != "" && Path.GetFullPath(path).StartsWith(Path.GetFullPath(f).TrimEnd('\\') + "\\", StringComparison.OrdinalIgnoreCase));

    // ---------- memory cards ----------

    /// <summary>PCSX2's cards (.ps2 in its memcards folder). Only these can be read, backed up and restored.</summary>
    List<string> CardFiles()
    {
        var list = new List<string>();
        var d = ReadJson(DiscsPath);
        var pcsx2 = Emulators.FindPcsx2(d?["emulators"]?["ps2"]?.ToString());
        if (pcsx2 != null)
        {
            var dir = Path.Combine(Emulators.Pcsx2Dir(pcsx2), "memcards");
            try { if (Directory.Exists(dir)) list.AddRange(Directory.GetFiles(dir, "*.ps2")); } catch { }
        }
        return list;
    }

    bool KnownCard(string path) => CardFiles().Any(c => string.Equals(Path.GetFullPath(c), Path.GetFullPath(path), StringComparison.OrdinalIgnoreCase));

    JsonArray Cards() => new(CardFiles().Select(f => (JsonNode)new JsonObject
    {
        ["path"] = f, ["name"] = Path.GetFileName(f), ["system"] = "ps2", ["size"] = new FileInfo(f).Length,
        ["at"] = new DateTimeOffset(File.GetLastWriteTime(f)).ToUnixTimeMilliseconds(), ["copies"] = Copies(f),
    }).ToArray());

    static string CardCopyDir(string card) => Path.Combine(CardCopies, Path.GetFileName(card));
    static List<string> CopyFiles(string card) => Directory.Exists(CardCopyDir(card)) ? Directory.GetFiles(CardCopyDir(card)).OrderBy(f => f).ToList() : [];
    static JsonArray Copies(string card) => new(CopyFiles(card).Select(f => (JsonNode)new JsonObject { ["at"] = new DateTimeOffset(File.GetLastWriteTime(f)).ToUnixTimeMilliseconds() }).ToArray());

    /// <summary>A dated copy in data\backups\cards. The newest 30 of each card are kept.</summary>
    static void BackupCard(string card)
    {
        var dir = CardCopyDir(card);
        Directory.CreateDirectory(dir);
        var dest = Path.Combine(dir, $"{DateTime.Now:yyyyMMdd-HHmmss}{Path.GetExtension(card)}");
        using (var src = new FileStream(card, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
        using (var dst = new FileStream(dest, FileMode.Create, FileAccess.Write, FileShare.None)) { src.CopyTo(dst); dst.Flush(true); }
        File.SetLastWriteTime(dest, DateTime.Now);
        foreach (var old in CopyFiles(card).OrderByDescending(f => f).Skip(30)) try { File.Delete(old); } catch { }
    }

    // ---------- terminals ----------

    void Terminal(JsonObject m)
    {
        string Str(string key) => m[key]?.ToString() ?? "";
        var id = Str("id");
        terms.TryGetValue(id, out var t);
        switch (Str("op"))
        {
            case "list":
                Send(new JsonObject
                {
                    ["type"] = "terminals", ["token"] = m["token"]?.DeepClone(),
                    ["items"] = new JsonArray(terms.Values.Where(x => !x.Exited).Select(x => (JsonNode)new JsonObject { ["id"] = x.Id, ["name"] = x.Name, ["shell"] = x.Shell }).ToArray()),
                    ["shells"] = new JsonArray(ConPty.Shells().Select(s => (JsonNode)new JsonObject { ["id"] = s.id, ["name"] = s.name }).ToArray()),
                });
                return;
            case "open":
                if (t != null || id == "") return;
                try
                {
                    t = ConPty.Start(id, Str("shell"), Str("folder"), Str("run"), m["cols"]?.GetValue<int>() ?? 100, m["rows"]?.GetValue<int>() ?? 30);
                    terms[id] = t;
                    t.Output += (x, text) => { lock (termOut) { if (!termOut.TryGetValue(x.Id, out var sb)) termOut[x.Id] = sb = new StringBuilder(); sb.Append(text); } };
                    t.Ended += (x, code) => { try { BeginInvoke(() => { FlushTerms(); Send(new JsonObject { ["type"] = "terminal", ["id"] = x.Id, ["exit"] = code }); }); } catch { } };
                    if (termFlush == null)
                    {
                        // Output goes to the page in pieces every 30 ms: a busy program never floods it with messages.
                        termFlush = new System.Windows.Forms.Timer { Interval = 30 };
                        termFlush.Tick += (_, _) => FlushTerms();
                        termFlush.Start();
                    }
                }
                catch (Exception ex) { Send(new JsonObject { ["type"] = "terminal", ["id"] = id, ["out"] = "\x1b[31m" + ex.Message + "\x1b[0m\r\n", ["exit"] = -1 }); }
                return;
            case "attach":
                if (t != null) Send(new JsonObject { ["type"] = "terminal", ["id"] = id, ["out"] = t.Kept() });
                return;
            case "in":
                t?.Write(Str("text"));
                return;
            case "size":
                t?.Resize(m["cols"]?.GetValue<int>() ?? 100, m["rows"]?.GetValue<int>() ?? 30);
                return;
            case "close":
                if (t == null) return;
                terms.Remove(id);
                lock (termOut) termOut.Remove(id);
                _ = Task.Run(t.Dispose);
                if (terms.Count == 0) { termFlush?.Stop(); termFlush?.Dispose(); termFlush = null; }
                return;
        }
    }

    void FlushTerms()
    {
        List<(string id, string text)> batch;
        lock (termOut)
        {
            batch = termOut.Where(kv => kv.Value.Length > 0).Select(kv => (kv.Key, kv.Value.ToString())).ToList();
            foreach (var kv in termOut) kv.Value.Clear();
        }
        // While the page is closed the output is only kept (ConPty keeps the last 256 KB) and sent on attach.
        if (!pageReady) return;
        foreach (var (id, text) in batch) Send(new JsonObject { ["type"] = "terminal", ["id"] = id, ["out"] = text });
    }

    void CloseTerminals()
    {
        foreach (var t in terms.Values) try { t.Dispose(); } catch { }
        terms.Clear();
    }
    // A whole number from the settings or the page, whichever way it was stored (a small or a large number, or text).
    // GetValue<long>() throws on a number that was created as an int, which broke the disc list.
    static long Whole(JsonNode? n)
    {
        var s = n?.ToString();
        if (string.IsNullOrEmpty(s)) return 0;
        if (long.TryParse(s, out var l)) return l;
        return double.TryParse(s, System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var d) ? (long)d : 0;
    }
}
