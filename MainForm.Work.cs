using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json.Nodes;

namespace Skyvaint;

// Work in the shell: reading code (only, and only inside the folders you listed), the timer in the tray, time counted
// by itself while the page is closed, saving exports where you choose, Roblox's public numbers for your games, and
// starting the agent of a preset. data\work.json is written by the page; data\activity.json by the shell.
public sealed partial class MainForm
{
    bool OnWorkMessage(JsonObject m)
    {
        string Str(string key) => m[key]?.ToString() ?? "";
        switch (Str("type"))
        {
            case "files":
                var token = m["token"]?.DeepClone();
                var op = Str("op");
                var paths = (m["paths"] as JsonArray)?.Select(p => p?.ToString() ?? "").ToList() ?? [];
                string path = Str("path"), q = Str("q");
                _ = Task.Run(() => Files(op, path, paths, q)).ContinueWith(t =>
                {
                    var reply = t.Status == TaskStatus.RanToCompletion ? t.Result : new JsonObject { ["type"] = "files", ["error"] = t.Exception?.InnerException?.Message ?? "Could not read that." };
                    reply["token"] = token;
                    BeginInvoke(() => Send(reply));
                });
                return true;

            case "openPath" when m["with"] != null:
                OpenWith(Str("path"), Str("with"), m["line"]?.GetValue<int>() ?? 0);
                return true;

            case "exportText":
                SaveExport(Str("name"), Str("text"), "Text|*.csv;*.txt|All files|*.*");
                return true;

            case "exportPage":
                SaveExport(Str("name").EndsWith(".html", StringComparison.OrdinalIgnoreCase) ? Str("name") : Str("name") + ".html", Str("html"), "Web page|*.html|All files|*.*");
                return true;

            case "timer":
                timerOn = m["on"]?.GetValue<bool>() == true;
                timerStart = m["start"]?.GetValue<long>() ?? 0;
                timerText = Str("text");
                TimerTray();
                return true;

            case "focusAlarm":
                FocusAlarm(m["at"]?.GetValue<long>() ?? 0, Str("title"), Str("text"));
                return true;

            case "autoTrack":
                SetAutoTrack(m["on"]?.GetValue<bool>() == true, (m["apps"] as JsonArray)?.Select(a => a?.ToString() ?? "").Where(a => a != "").ToList() ?? []);
                return true;

            case "robloxStats":
                var ids = (m["universeIds"] as JsonArray)?.Select(x => long.TryParse(x?.ToString(), out var v) ? v : 0).Where(v => v > 0).Distinct().ToList() ?? [];
                var tok = m["token"]?.DeepClone();
                _ = RobloxStats(ids).ContinueWith(t => { var r = t.Status == TaskStatus.RanToCompletion ? t.Result : new JsonObject { ["type"] = "robloxStats", ["error"] = "Roblox could not be reached." }; r["token"] = tok; BeginInvoke(() => Send(r)); });
                return true;

            case "agentStart":
                StartAgent(m);
                return true;
        }
        return false;
    }

    // ---------- reading code ----------

    /// <summary>The folders Work, Code may read: the ones listed in Settings, Work and each project's own folder.</summary>
    static List<string> CodeRoots()
    {
        var w = ReadJson(WorkPath);
        var list = new List<string>();
        foreach (var f in (w?["folders"] as JsonArray) ?? []) if (f?.ToString() is { Length: > 2 } p) list.Add(p);
        foreach (var p in (w?["projects"] as JsonArray)?.OfType<JsonObject>() ?? []) if (p["folder"]?.ToString() is { Length: > 2 } f) list.Add(f);
        return list.Select(p => { try { return Path.GetFullPath(p).TrimEnd('\\'); } catch { return ""; } }).Where(p => p != "" && Directory.Exists(p)).Distinct(StringComparer.OrdinalIgnoreCase).ToList();
    }

    static bool Inside(string full, IEnumerable<string> roots) =>
        roots.Any(r => full.Equals(r, StringComparison.OrdinalIgnoreCase) || full.StartsWith(r + "\\", StringComparison.OrdinalIgnoreCase));

    /// <summary>The full path, if it is inside one of the folders, also after following every link on the way.</summary>
    static string? Allowed(string path, List<string> roots)
    {
        if (string.IsNullOrWhiteSpace(path)) return null;
        string full;
        try { full = Path.GetFullPath(path).TrimEnd('\\'); } catch { return null; }
        if (!Inside(full, roots)) return null;
        // A link (or junction) anywhere on the way could lead out of the folder: where it really ends must be inside too.
        for (var at = full; at != null && Inside(at, roots); at = Path.GetDirectoryName(at))
        {
            try
            {
                FileSystemInfo info = Directory.Exists(at) ? new DirectoryInfo(at) : new FileInfo(at);
                if (!info.Exists || (info.Attributes & FileAttributes.ReparsePoint) == 0) continue;
                var target = info.ResolveLinkTarget(returnFinalTarget: true)?.FullName;
                if (target == null || !Inside(Path.GetFullPath(target).TrimEnd('\\'), roots)) return null;
            }
            catch { return null; }
        }
        return full;
    }

    static readonly HashSet<string> SkipDirs = new(StringComparer.OrdinalIgnoreCase) { ".git", "node_modules", "bin", "obj", ".vs", ".idea", "__pycache__", "packages", "dist", "target", ".next", "Library" };

    static JsonObject Files(string op, string path, List<string> paths, string q)
    {
        var roots = CodeRoots();
        string No(string p) => $"{p} is not in a folder Work may read. Add it in Settings, Work.";
        switch (op)
        {
            case "list":
            {
                var full = Allowed(path, roots) ?? throw new Exception(No(path));
                var items = new JsonArray();
                var dir = new DirectoryInfo(full);
                foreach (var d in dir.EnumerateDirectories().Where(d => (d.Attributes & FileAttributes.Hidden) == 0).OrderBy(d => d.Name, StringComparer.OrdinalIgnoreCase))
                    items.Add(new JsonObject { ["name"] = d.Name, ["dir"] = true });
                foreach (var f in dir.EnumerateFiles().Where(f => (f.Attributes & FileAttributes.Hidden) == 0).OrderBy(f => f.Name, StringComparer.OrdinalIgnoreCase))
                    items.Add(new JsonObject { ["name"] = f.Name, ["size"] = f.Length });
                return new JsonObject { ["type"] = "files", ["path"] = path, ["items"] = items };
            }
            case "read":
            {
                var full = Allowed(path, roots) ?? throw new Exception(No(path));
                const int Max = 16 * 1024 * 1024;
                using var fs = new FileStream(full, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
                long size = fs.Length;
                var buf = new byte[(int)Math.Min(size, Max)];
                int read = 0;
                while (read < buf.Length) { int n = fs.Read(buf, read, buf.Length - read); if (n == 0) break; read += n; }
                // A NUL in the first part means a program or a picture, not text.
                if (buf.AsSpan(0, Math.Min(read, 8000)).IndexOf((byte)0) >= 0 && !HasUtf16Bom(buf)) throw new Exception("This file is not text, so it is not shown here.");
                var text = Decode(buf, read);
                return new JsonObject { ["type"] = "fileText", ["path"] = path, ["text"] = text, ["size"] = size, ["truncated"] = size > Max };
            }
            case "names":
            {
                var items = new JsonArray();
                foreach (var p in paths)
                {
                    var full = Allowed(p, roots);
                    if (full == null) continue;
                    foreach (var f in Walk(full)) { items.Add(f); if (items.Count >= 50000) break; }
                }
                return new JsonObject { ["type"] = "fileNames", ["items"] = items };
            }
            case "search":
            {
                var items = new JsonArray();
                if (q.Length < 2) return new JsonObject { ["type"] = "fileHits", ["q"] = q, ["items"] = items };
                var until = DateTime.Now.AddSeconds(20);
                foreach (var p in paths)
                {
                    var full = Allowed(p, roots);
                    if (full == null) continue;
                    foreach (var f in Walk(full))
                    {
                        if (items.Count >= 2000 || DateTime.Now > until) break;
                        try
                        {
                            var fi = new FileInfo(f);
                            if (fi.Length > 2 * 1024 * 1024) continue;
                            var bytes = File.ReadAllBytes(f);
                            if (bytes.AsSpan(0, Math.Min(bytes.Length, 8000)).IndexOf((byte)0) >= 0) continue;
                            var lines = Decode(bytes, bytes.Length).Split('\n');
                            for (int i = 0; i < lines.Length && items.Count < 2000; i++)
                                if (lines[i].Contains(q, StringComparison.OrdinalIgnoreCase))
                                    items.Add(new JsonObject { ["path"] = f, ["line"] = i + 1, ["text"] = lines[i].TrimEnd('\r').Length > 400 ? lines[i][..400] : lines[i].TrimEnd('\r') });
                        }
                        catch { }
                    }
                }
                return new JsonObject { ["type"] = "fileHits", ["q"] = q, ["items"] = items };
            }
        }
        throw new Exception("Unknown request: " + op);
    }

    static bool HasUtf16Bom(byte[] b) => b.Length >= 2 && ((b[0] == 0xFF && b[1] == 0xFE) || (b[0] == 0xFE && b[1] == 0xFF));

    static string Decode(byte[] b, int length)
    {
        if (length >= 3 && b[0] == 0xEF && b[1] == 0xBB && b[2] == 0xBF) return Encoding.UTF8.GetString(b, 3, length - 3);
        if (HasUtf16Bom(b)) return (b[0] == 0xFF ? Encoding.Unicode : Encoding.BigEndianUnicode).GetString(b, 2, length - 2);
        return Encoding.UTF8.GetString(b, 0, length);
    }

    /// <summary>Every file under a folder, without the folders that are build output or tools' own.</summary>
    static IEnumerable<string> Walk(string root)
    {
        var todo = new Stack<string>();
        todo.Push(root);
        while (todo.Count > 0)
        {
            var dir = todo.Pop();
            string[] files = [], dirs = [];
            try { files = Directory.GetFiles(dir); dirs = Directory.GetDirectories(dir); } catch { }
            foreach (var f in files) yield return f;
            foreach (var d in dirs)
            {
                var name = Path.GetFileName(d);
                try { if (SkipDirs.Contains(name) || name.StartsWith('.') || (File.GetAttributes(d) & FileAttributes.ReparsePoint) != 0) continue; } catch { continue; }
                todo.Push(d);
            }
        }
    }

    // ---------- opening a path ----------

    static readonly HashSet<string> RunsCode = new(StringComparer.OrdinalIgnoreCase) { ".exe", ".bat", ".cmd", ".com", ".ps1", ".vbs", ".js", ".jse", ".wsf", ".msi", ".scr", ".lnk", ".url", ".hta", ".reg", ".pif", ".cpl" };

    /// <summary>Shows a file in Explorer, or opens it in VS Code at a line. Opening it the default way never runs a
    /// program: those are shown in their folder instead.</summary>
    void OpenWith(string path, string with, int line)
    {
        try
        {
            if (string.IsNullOrWhiteSpace(path)) return;
            var full = Path.GetFullPath(path);
            bool dir = Directory.Exists(full), file = File.Exists(full);
            if (!dir && !file) { Send(new JsonObject { ["type"] = "notice", ["ok"] = false, ["text"] = $"{full} is not there any more." }); return; }
            if (with == "code")
            {
                var code = VsCode();
                if (code == null) { Send(new JsonObject { ["type"] = "notice", ["ok"] = false, ["text"] = "VS Code was not found on this PC." }); return; }
                var psi = new ProcessStartInfo(code) { UseShellExecute = false, CreateNoWindow = true };
                if (file && line > 0) { psi.ArgumentList.Add("-g"); psi.ArgumentList.Add($"{full}:{line}"); } else psi.ArgumentList.Add(full);
                Detached.Start(psi);
                return;
            }
            if (with == "explorer" || (file && RunsCode.Contains(Path.GetExtension(full))))
            {
                Process.Start("explorer.exe", dir ? $"\"{full}\"" : $"/select,\"{full}\"")?.Dispose();
                return;
            }
            Detached.Start(new ProcessStartInfo(full) { UseShellExecute = true });
        }
        catch (Exception ex) { StartupGuard.Log("Open " + path, ex); }
    }

    static string? VsCode()
    {
        var local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        var pf = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
        foreach (var c in new[] { Path.Combine(local, @"Programs\Microsoft VS Code\Code.exe"), Path.Combine(pf, @"Microsoft VS Code\Code.exe") })
            if (File.Exists(c)) return c;
        return OnPath("code.cmd");
    }

    // ---------- exports ----------

    /// <summary>Saves a file the page made (hours as CSV, a page for a client) where you choose, then shows it.</summary>
    void SaveExport(string name, string text, string filter)
    {
        try
        {
            using var dlg = new SaveFileDialog
            {
                FileName = string.Concat(name.Split(Path.GetInvalidFileNameChars())),
                Filter = filter,
                InitialDirectory = Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments),
                OverwritePrompt = true,
            };
            if (dlg.ShowDialog(this) != DialogResult.OK) return;
            File.WriteAllText(dlg.FileName, text, new UTF8Encoding(false));
            Process.Start("explorer.exe", $"/select,\"{dlg.FileName}\"")?.Dispose();
            Send(new JsonObject { ["type"] = "notice", ["ok"] = true, ["text"] = "Saved as " + Path.GetFileName(dlg.FileName) });
        }
        catch (Exception ex) { Send(new JsonObject { ["type"] = "notice", ["ok"] = false, ["text"] = "Not saved: " + ex.Message }); }
    }

    // ---------- the timer, in the tray ----------

    bool timerOn;
    long timerStart;
    string timerText = "";
    System.Windows.Forms.Timer? timerTick;

    /// <summary>The tray shows the running timer, and its menu can stop it (the page then writes the hours down).</summary>
    // A focus session ends with a notice from the tray, even while the page is asleep. at = 0 cancels it.
    System.Windows.Forms.Timer? focusTick;
    void FocusAlarm(long at, string title, string text)
    {
        focusTick?.Stop(); focusTick?.Dispose(); focusTick = null;
        long wait = at - DateTimeOffset.Now.ToUnixTimeMilliseconds();
        if (at <= 0 || wait > 12 * 3600_000L) return;
        focusTick = new System.Windows.Forms.Timer { Interval = (int)Math.Max(500, wait) };
        focusTick.Tick += (_, _) =>
        {
            focusTick?.Stop(); focusTick?.Dispose(); focusTick = null;
            try { System.Media.SystemSounds.Asterisk.Play(); } catch { }
            tray.ShowBalloonTip(8000, title == "" ? "Focus done" : title, text == "" ? "Time for a short break." : text, ToolTipIcon.Info);
            Send(new JsonObject { ["type"] = "focusDone" });
        };
        focusTick.Start();
    }

    void TimerTray()
    {
        if (timerOn && timerTick == null)
        {
            timerTick = new System.Windows.Forms.Timer { Interval = 30000 };
            timerTick.Tick += (_, _) => TimerTray();
            timerTick.Start();
        }
        if (!timerOn) { timerTick?.Stop(); timerTick?.Dispose(); timerTick = null; tray.Text = "skyvaint utility"; return; }
        var for_ = TimeSpan.FromMilliseconds(Math.Max(0, DateTimeOffset.Now.ToUnixTimeMilliseconds() - timerStart));
        var text = $"skyvaint utility, timer {(int)for_.TotalHours}:{for_.Minutes:00}" + (timerText != "" ? ": " + timerText : "");
        tray.Text = text.Length > 63 ? text[..63] : text;
    }

    // ---------- time counted by itself ----------

    bool trackOn;
    List<string> trackApps = [];
    JsonObject? activity;
    DateTime trackAt = DateTime.MinValue, activitySaved = DateTime.Now;
    System.Windows.Forms.Timer? trackTimer;

    [StructLayout(LayoutKind.Sequential)] struct LASTINPUTINFO { public uint cbSize, dwTime; }
    [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref LASTINPUTINFO info);

    static TimeSpan Idle()
    {
        var li = new LASTINPUTINFO { cbSize = (uint)Marshal.SizeOf<LASTINPUTINFO>() };
        return GetLastInputInfo(ref li) ? TimeSpan.FromMilliseconds((uint)Environment.TickCount - li.dwTime) : TimeSpan.Zero;
    }

    /// <summary>Called at start (from data\activity.json) and when the page changes the setting.</summary>
    void SetAutoTrack(bool on, List<string> apps)
    {
        trackOn = on;
        trackApps = apps.Select(a => a.Replace(".exe", "", StringComparison.OrdinalIgnoreCase)).ToList();
        activity ??= ReadJson(ActivityPath) ?? new JsonObject();
        activity["tracking"] = new JsonObject { ["on"] = on, ["apps"] = new JsonArray(trackApps.Select(a => (JsonNode)a).ToArray()) };
        WriteJson(ActivityPath, activity);
        if (on && trackTimer == null)
        {
            trackTimer = new System.Windows.Forms.Timer { Interval = 5000 };
            trackTimer.Tick += (_, _) => TrackTick();
            trackTimer.Start();
            trackAt = DateTime.Now;
        }
        else if (!on && trackTimer != null) { trackTimer.Stop(); trackTimer.Dispose(); trackTimer = null; SaveActivity(); }
    }

    /// <summary>Started with the shell: time keeps being counted while the page is closed.</summary>
    void ResumeAutoTrack()
    {
        activity = ReadJson(ActivityPath);
        var t = activity?["tracking"];
        if (t?["on"]?.GetValue<bool>() == true)
            SetAutoTrack(true, (t["apps"] as JsonArray)?.Select(a => a?.ToString() ?? "").Where(a => a != "").ToList() ?? []);
    }

    /// <summary>Every five seconds: the program in front, if it is one of yours and you have used the PC in the last
    /// two minutes, gets those seconds for today.</summary>
    void TrackTick()
    {
        var now = DateTime.Now;
        double secs = Math.Clamp((now - trackAt).TotalSeconds, 0, 30);
        trackAt = now;
        if (!trackOn || trackApps.Count == 0 || Idle() > TimeSpan.FromMinutes(2)) return;
        string? name = null;
        try
        {
            GetWindowThreadProcessId(GetForegroundWindow(), out uint pid);
            if (pid != 0) { using var p = Process.GetProcessById((int)pid); name = p.ProcessName; }
        }
        catch { }
        var app = name == null ? null : trackApps.FirstOrDefault(a => a.Equals(name, StringComparison.OrdinalIgnoreCase));
        if (app == null) return;
        activity ??= new JsonObject();
        var days = activity["days"] as JsonObject ?? (JsonObject)(activity["days"] = new JsonObject());
        var key = now.ToString("yyyy-MM-dd");
        var day = days[key] as JsonObject ?? (JsonObject)(days[key] = new JsonObject());
        day[app] = Math.Round((day[app]?.GetValue<double>() ?? 0) + secs);
        if (now - activitySaved > TimeSpan.FromMinutes(1)) SaveActivity();
    }

    void SaveActivity()
    {
        if (activity == null) return;
        activitySaved = DateTime.Now;
        WriteJson(ActivityPath, activity);
        if (pageReady) Send(new JsonObject { ["type"] = "activity", ["days"] = activity["days"]?.DeepClone() ?? new JsonObject() });
    }

    // ---------- Roblox's public numbers ----------

    static string RobloxStatsPath => Path.Combine(DataDir, "roblox-stats.json");

    /// <summary>Players now, visits, favourites and votes of your games, from Roblox's public data, with one point a
    /// day kept so the line has a history (a year at most).</summary>
    async Task<JsonObject> RobloxStats(List<long> ids)
    {
        var reply = new JsonObject { ["type"] = "robloxStats", ["items"] = new JsonArray(), ["history"] = new JsonObject() };
        if (ids.Count == 0) return reply;
        var list = string.Join(",", ids.Take(50));
        async Task<JsonArray> Get(string url)
        {
            using var resp = await Web.GetAsync(url);
            resp.EnsureSuccessStatusCode();
            return (JsonNode.Parse(await resp.Content.ReadAsStringAsync())?["data"] as JsonArray) ?? new JsonArray();
        }
        var games = await Get($"https://games.roblox.com/v1/games?universeIds={list}");
        JsonArray votes = new(), icons = new();
        try { votes = await Get($"https://games.roblox.com/v1/games/votes?universeIds={list}"); } catch { }
        try { icons = await Get($"https://thumbnails.roblox.com/v1/games/icons?universeIds={list}&size=512x512&format=Png&isCircular=false"); } catch { }
        var store = ReadJson(RobloxStatsPath) ?? new JsonObject();
        var today = DateTime.Now.ToString("yyyy-MM-dd");
        var items = (JsonArray)reply["items"]!;
        foreach (var g in games.OfType<JsonObject>())
        {
            long id = g["id"]?.GetValue<long>() ?? 0;
            var v = votes.OfType<JsonObject>().FirstOrDefault(x => x["id"]?.GetValue<long>() == id);
            var ic = icons.OfType<JsonObject>().FirstOrDefault(x => x["targetId"]?.GetValue<long>() == id);
            long playing = g["playing"]?.GetValue<long>() ?? 0, visits = g["visits"]?.GetValue<long>() ?? 0;
            items.Add(new JsonObject
            {
                ["universeId"] = id, ["name"] = g["name"]?.ToString(), ["playing"] = playing, ["visits"] = visits,
                ["favorites"] = g["favoritedCount"]?.GetValue<long>() ?? 0, ["up"] = v?["upVotes"]?.GetValue<long>(), ["down"] = v?["downVotes"]?.GetValue<long>(),
                ["updated"] = g["updated"]?.ToString(), ["icon"] = ic?["imageUrl"]?.ToString() ?? "",
            });
            // One point a day: the latest reading of the day replaces the earlier one.
            var hist = store[id.ToString()] as JsonArray ?? (JsonArray)(store[id.ToString()] = new JsonArray());
            var last = hist.OfType<JsonObject>().LastOrDefault();
            if (last?["d"]?.ToString() == today) hist.Remove(last);
            hist.Add(new JsonObject { ["d"] = today, ["playing"] = playing, ["visits"] = visits });
            while (hist.Count > 366) hist.RemoveAt(0);
        }
        WriteJson(RobloxStatsPath, store);
        var history = (JsonObject)reply["history"]!;
        foreach (var id in ids) if (store[id.ToString()] is JsonArray h) history[id.ToString()] = h.DeepClone();
        return reply;
    }

    // ---------- starting an agent ----------

    /// <summary>The claude command: on PATH, or where its installers put it.</summary>
    static string? FindClaudeCode()
    {
        string home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), roaming = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
        return OnPath("claude.exe") ?? OnPath("claude.cmd") ?? new[]
        {
            Path.Combine(home, ".local", "bin", "claude.exe"),
            Path.Combine(local, "Microsoft", "WinGet", "Links", "claude.exe"),
            Path.Combine(roaming, "npm", "claude.cmd"),
        }.FirstOrDefault(File.Exists) ?? RunningClaudeCode();
    }

    /// <summary>A Claude Code that is running right now, wherever it was put (the Claude app brings one of its own).</summary>
    static string? RunningClaudeCode()
    {
        string? found = null;
        foreach (var p in Process.GetProcessesByName("claude"))
            using (p)
                try
                {
                    // The Claude app's own window has the same name but takes no commands.
                    if (found == null && p.MainModule?.FileName is { } f && File.Exists(f) && !f.Contains(@"\WindowsApps\", StringComparison.OrdinalIgnoreCase) && !f.Contains("AnthropicClaude", StringComparison.OrdinalIgnoreCase)) found = f;
                }
                catch { }
        return found;
    }

    /// <summary>OpenAI's codex command: on PATH, or where winget and npm put it.</summary>
    static string? FindCodex()
    {
        string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), roaming = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
        return OnPath("codex.exe") ?? OnPath("codex.cmd") ?? new[] { Path.Combine(local, "Microsoft", "WinGet", "Links", "codex.exe"), Path.Combine(roaming, "npm", "codex.cmd") }.FirstOrDefault(File.Exists);
    }

    static bool HasClaudeApp()
    {
        try { using var k = Microsoft.Win32.Registry.ClassesRoot.OpenSubKey("claude"); return k != null; } catch { return false; }
    }

    /// <summary>Opens the Claude app with the brief written in, ready to be read and sent
    /// (support.claude.com, "Open Claude Desktop with a link"). Returns what to tell the person.</summary>
    static string OpenClaudeApp(string page, string brief, string folder)
    {
        var q = new List<string>();
        // Windows cuts long addresses, so a long brief goes by the clipboard. It is copied either way.
        bool fits = Uri.EscapeDataString(brief).Length <= 1600;
        if (brief != "") Clipboard.SetText(brief);
        if (brief != "" && fits) q.Add("q=" + Uri.EscapeDataString(brief));
        if (folder != "") q.Add("folder=" + Uri.EscapeDataString(folder));
        Detached.Start(new ProcessStartInfo("claude://" + page + (q.Count > 0 ? "?" + string.Join("&", q) : "")) { UseShellExecute = true });
        return brief == "" ? "Claude is open." : fits ? "Claude is open with the brief. Read it, then send it." : "Claude is open. The brief is long, so it is on the clipboard: paste it in.";
    }

    /// <summary>Opens the agent a preset names, with the brief the page showed you. Claude Code runs in a terminal
    /// in the preset's folder; without it on this PC, the brief is copied and the chosen program opened.</summary>
    void StartAgent(JsonObject m)
    {
        string Str(string key) => m[key]?.ToString() ?? "";
        var reply = new JsonObject { ["type"] = "agentStarted", ["token"] = m["token"]?.DeepClone() };
        string agent = Str("agent"), brief = Str("brief"), folder = Str("folder");
        if (folder != "" && !Directory.Exists(folder)) folder = "";
        try
        {
            switch (agent)
            {
                case "claude-code":
                {
                    var claude = FindClaudeCode();
                    if (claude == null)
                    {
                        // No claude command: the Claude app has Claude Code in it, in its Code tab.
                        if (HasClaudeApp()) { reply["ok"] = true; reply["text"] = OpenClaudeApp("code/new", brief, folder); break; }
                        if (brief != "") Clipboard.SetText(brief);
                        reply["ok"] = false;
                        reply["text"] = "Neither Claude Code nor the Claude app is on this PC. The brief is on the clipboard.";
                        reply["get"] = "https://claude.com/download";
                        break;
                    }
                    var args = new List<string>();
                    if (Str("model") != "") { args.Add("--model"); args.Add(Str("model")); }
                    if (Str("effort") != "") { args.Add("--effort"); args.Add(Str("effort")); }
                    // The brief goes in as the first message; a very long one is put on the clipboard instead.
                    // Straight to claude.exe, lines and quotes arrive whole. Through cmd (claude.cmd) a line break would end the command and % & | mean something.
                    bool exe = claude.EndsWith(".exe", StringComparison.OrdinalIgnoreCase);
                    bool onClipboard = brief.Length > 6000 || !exe && brief.IndexOfAny(['"', '\n', '\r', '%', '&', '|', '<', '>', '^', '!']) >= 0;
                    if (onClipboard && brief != "") Clipboard.SetText(brief);
                    else if (brief != "") args.Add(brief);
                    var line = string.Join(" ", args.Select(a => a.Contains(' ') ? $"\"{a}\"" : a));
                    var psi = new ProcessStartInfo(exe ? claude : "cmd.exe", exe ? string.Join(" ", args.Select(McpLaunch.Quote)) : $"/k \"\"{claude}\" {line}\"") { UseShellExecute = true, WorkingDirectory = folder != "" ? folder : Environment.GetFolderPath(Environment.SpecialFolder.UserProfile) };
                    Detached.Start(psi);
                    reply["ok"] = true;
                    reply["text"] = onClipboard ? "Claude Code is open. The brief is on the clipboard: paste it in." : "Claude Code is open with the brief.";
                    break;
                }
                case "codex":
                {
                    var codex = FindCodex();
                    if (codex == null)
                    {
                        if (brief != "") Clipboard.SetText(brief);
                        reply["ok"] = false;
                        reply["text"] = "Codex is not on this PC. The brief is on the clipboard.";
                        break;
                    }
                    bool exe = codex.EndsWith(".exe", StringComparison.OrdinalIgnoreCase);
                    // A brief that starts with a dash would be read as a setting, and cmd would trip over signs of its own.
                    bool clip = brief.Length > 6000 || brief.StartsWith('-') || !exe && brief.IndexOfAny(['"', '\n', '\r', '%', '&', '|', '<', '>', '^', '!']) >= 0;
                    if (clip && brief != "") Clipboard.SetText(brief);
                    var words = clip || brief == "" ? "" : exe ? McpLaunch.Quote(brief) : $"\"{brief}\"";
                    Detached.Start(new ProcessStartInfo(exe ? codex : "cmd.exe", exe ? words : $"/k \"\"{codex}\" {words}\"") { UseShellExecute = true, WorkingDirectory = folder != "" ? folder : Environment.GetFolderPath(Environment.SpecialFolder.UserProfile) });
                    reply["ok"] = true;
                    reply["text"] = clip && brief != "" ? "Codex is open. The brief is on the clipboard: paste it in." : "Codex is open with the brief. The first time, it asks you to sign in.";
                    break;
                }
                case "claude-app":
                    reply["ok"] = true;
                    if (HasClaudeApp()) { reply["text"] = OpenClaudeApp("claude.ai/new", brief, ""); break; }
                    if (brief != "") Clipboard.SetText(brief);
                    Detached.Start(new ProcessStartInfo("https://claude.ai/new") { UseShellExecute = true });
                    reply["text"] = brief != "" ? "Claude is open in your browser. The brief is on the clipboard: paste it in." : "Claude is open in your browser.";
                    break;
                case "vscode":
                    if (brief != "") Clipboard.SetText(brief);
                    if (folder != "") OpenWith(folder, "code", 0); else if (VsCode() is { } code) Detached.Start(new ProcessStartInfo(code) { UseShellExecute = false });
                    reply["ok"] = true;
                    reply["text"] = "VS Code is open. The brief is on the clipboard.";
                    break;
                case "studio":
                    if (brief != "") Clipboard.SetText(brief);
                    OnMessage(new JsonObject { ["type"] = "openStudio" });
                    reply["ok"] = true;
                    reply["text"] = "Roblox Studio is opening. The brief is on the clipboard.";
                    break;
                case "command":
                    var command = Str("command");
                    if (command == "") { reply["ok"] = false; reply["text"] = "This preset has no command."; break; }
                    if (brief != "") Clipboard.SetText(brief);
                    Detached.Start(new ProcessStartInfo("cmd.exe", "/k " + command) { UseShellExecute = true, WorkingDirectory = folder != "" ? folder : Environment.GetFolderPath(Environment.SpecialFolder.UserProfile) });
                    reply["ok"] = true;
                    reply["text"] = "Started. The brief is on the clipboard.";
                    break;
                default:
                    reply["ok"] = false;
                    reply["text"] = "Unknown agent: " + agent;
                    break;
            }
        }
        catch (Exception ex) { reply["ok"] = false; reply["text"] = "It did not start: " + ex.Message; }
        Send(reply);
    }
}
