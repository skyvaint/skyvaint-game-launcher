using System.Drawing;
using System.Text.Json.Nodes;

namespace Skyvaint;

/// <summary>
/// The first start of version 4: copies what version 3 and older kept in AppData into the data folder.
///
/// The originals are only read, never changed, moved or deleted; they stay until the person says otherwise
/// (Settings, System). Everything is copied into a temporary folder inside data\ first, caches left out, each file is
/// checked against its original, and only then moved into place. A marker file, data\imported.json, says it was
/// done, so a second start does not copy again.
/// </summary>
static class FirstStart
{
    static string AppDataDir => Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
    static string LocalDir => Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);

    /// <summary>Version 3's three folders, in the order they are copied.</summary>
    public static string OldRoaming => Path.Combine(AppDataDir, "SkyvaintGameLauncher");
    public static string OldLocal => Path.Combine(LocalDir, "SkyvaintGameLauncher");
    public static string OldRoblox => Path.Combine(LocalDir, "SkyvaintRobloxManager");
    public static string[] OldFolders => [OldRoaming, OldLocal, OldRoblox];

    static string Marker => Path.Combine(DataSafety.Root, "imported.json");

    /// <summary>Set by <c>--import</c>: a <c>--data</c> test run copies from version 3 as well. Without it a test
    /// folder starts empty, like a fresh install.</summary>
    public static bool ImportInTest { get; set; }

    // Folders a browser engine fills again by itself. Left out, they cost nothing but some loading time.
    static readonly HashSet<string> CacheDirs = new(StringComparer.OrdinalIgnoreCase)
    {
        "Cache", "Code Cache", "GPUCache", "DawnCache", "DawnGraphiteCache", "DawnWebGPUCache", "GraphiteDawnCache",
        "GrShaderCache", "ShaderCache", "CacheStorage", "ScriptCache", "Crashpad", "BrowserMetrics",
        "component_crx_cache", "extensions_crx_cache",
    };
    static readonly HashSet<string> SkipFiles = new(StringComparer.OrdinalIgnoreCase) { "lockfile", "start-pending.flag" };

    sealed record Job(string From, string To);
    sealed record Copied(string From, string To, long Length);

    /// <summary>True when this start should copy data from version 3.</summary>
    public static bool Needed()
    {
        if (DataSafety.IsTest && !ImportInTest) return false;
        if (File.Exists(Marker) || File.Exists(Path.Combine(DataSafety.Root, "config.json"))) return false;
        return OldFolders.Any(Directory.Exists);
    }

    // ---------- "Bring in my 3.x data again" (Settings, System) ----------

    static string AgainFlag => Path.Combine(DataSafety.Root, "import-again.flag");
    // Never moved aside: sign-ins, logs, backups, temporary files, older versions.
    static readonly HashSet<string> KeepHere = new(StringComparer.OrdinalIgnoreCase) { "engine", "logs", "backups", "temp", "cache", "versions", "import-again.flag" };

    /// <summary>The page asked to copy version 3 in again; the next start does it.</summary>
    public static void AskAgain() => DataSafety.WriteAllText(AgainFlag, DateTimeOffset.Now.ToUnixTimeMilliseconds().ToString());

    /// <summary>Before <see cref="Needed"/>: when a copy again was asked for, what version 3 brings is moved aside into
    /// data\backups\before-import-…, nothing deleted, so the copy can put the fresh files in place. Returns that folder.</summary>
    public static string? PrepareAgain()
    {
        if (!File.Exists(AgainFlag)) return null;
        try
        {
            if (DataSafety.IsTest && !ImportInTest) return null;
            if (!OldFolders.Any(Directory.Exists)) return null;
            var root = DataSafety.Root;
            var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { "imported.json", "roblox-manager" };
            if (Directory.Exists(OldRoaming)) foreach (var e in Entries(OldRoaming)) names.Add(Path.GetFileName(e));
            if (Directory.Exists(OldLocal)) foreach (var e in Entries(OldLocal)) names.Add(Path.GetFileName(e));
            var keep = Path.Combine(root, "backups", "before-import-" + DateTime.Now.ToString("yyyyMMdd-HHmmss"));
            Directory.CreateDirectory(keep);
            foreach (var name in names.Where(n => !KeepHere.Contains(n)))
            {
                var p = Path.Combine(root, name);
                if (File.Exists(p)) File.Move(p, Path.Combine(keep, name));
                else if (Directory.Exists(p)) Directory.Move(p, Path.Combine(keep, name));
            }
            StartupGuard.Log("Copy from version 3 again: the files it replaces were moved to " + keep);
            return keep;
        }
        catch (Exception ex) { StartupGuard.Log("Copy from version 3 again was not prepared", ex); return null; }
        finally { try { File.Delete(AgainFlag); } catch { } }
    }

    /// <summary>After the copy again: version 4's own settings (themes, colours, lights, Games and the rest) come back
    /// from the copy that was moved aside, so only version 3's part is fresh.</summary>
    public static void CarryOver(string keep)
    {
        try
        {
            var oldCfg = Path.Combine(keep, "config.json"); var cfg = Path.Combine(DataSafety.Root, "config.json");
            if (!File.Exists(oldCfg)) return;
            if (JsonNode.Parse(File.ReadAllText(oldCfg)) is not JsonObject before) return;
            var now = File.Exists(cfg) && JsonNode.Parse(File.ReadAllText(cfg)) is JsonObject n ? n : new JsonObject();
            foreach (var key in new[] { "skyvaint", "_sv" })
                if (before[key] is { } v) now[key] = v.DeepClone();
            DataSafety.WriteAllText(cfg, now.ToJsonString(new System.Text.Json.JsonSerializerOptions { WriteIndented = true }));
        }
        catch (Exception ex) { StartupGuard.Log("Version 4's own settings were not carried over after the copy again", ex); }
    }

    /// <summary>Writes the marker for a start that had nothing to copy, so it never copies into a folder in use.</summary>
    public static void MarkNothing()
    {
        if (DataSafety.IsTest && !ImportInTest) return;
        if (File.Exists(Marker)) return;
        try
        {
            DataSafety.WriteAllText(Marker, new JsonObject { ["at"] = DateTimeOffset.Now.ToUnixTimeMilliseconds(), ["from"] = new JsonArray(), ["files"] = 0 }.ToJsonString());
        }
        catch { }
    }

    /// <summary>Copies with a small window that shows how far it is. Returns false when the person chose to quit.</summary>
    public static bool Run()
    {
        while (true)
        {
            using var win = new ImportWindow();
            string? problem = null;
            int files = 0;
            long bytes = 0;
            var work = Task.Run(() =>
            {
                try { (files, bytes) = Copy(win.Report); }
                catch (Exception ex) { problem = ex.Message; }
            });
            // Closed once the copy is done; hooked up when the window exists, so a quick copy cannot miss it.
            win.Shown += (_, _) => work.ContinueWith(_ => { try { win.BeginInvoke(win.Close); } catch { } });
            Application.Run(win);
            work.Wait();
            if (problem == null)
            {
                StartupGuard.Log($"First start: copied {files} files ({bytes / 1048576.0:0.0} MB) from version 3. The originals were not changed.");
                return true;
            }
            StartupGuard.Log("First start: copying from version 3 failed: " + problem);
            var answer = MessageBox.Show(
                "Skyvaint Utility could not copy your settings from version 3.\n\n" + problem +
                "\n\nThe originals in AppData are unchanged.\n\nRetry: try again (close version 3 first if it is running).\nIgnore: start without them, with empty settings.\nAbort: quit.",
                "Skyvaint Utility", MessageBoxButtons.AbortRetryIgnore, MessageBoxIcon.Warning);
            if (answer == DialogResult.Retry) continue;
            if (answer == DialogResult.Ignore)
            {
                try
                {
                    DataSafety.WriteAllText(Marker, new JsonObject { ["at"] = DateTimeOffset.Now.ToUnixTimeMilliseconds(), ["skipped"] = problem }.ToJsonString());
                }
                catch { }
                return true;
            }
            return false;
        }
    }

    /// <summary>The copy itself. Throws with a sentence that says what failed.</summary>
    static (int files, long bytes) Copy(Action<string> report)
    {
        var root = DataSafety.Root;
        var stage = Path.Combine(root, "temp", "import-" + DateTime.Now.ToString("yyyyMMdd-HHmmss"));
        Directory.CreateDirectory(stage);

        // Where each part of version 3 goes. Settings, pictures and the rest of the roaming folder sit at the top of
        // data\; the browser data of each engine goes to data\engine\<name>.
        var jobs = new List<Job>();
        if (Directory.Exists(OldRoaming))
            foreach (var e in Entries(OldRoaming)) jobs.Add(new Job(e, Path.Combine(stage, Path.GetFileName(e))));
        if (Directory.Exists(OldLocal))
            foreach (var e in Entries(OldLocal))
            {
                var name = Path.GetFileName(e);
                string? to = name.ToLowerInvariant() switch
                {
                    "webview" => Path.Combine(stage, "engine", "main"),
                    "browser-webview" => Path.Combine(stage, "engine", "side"),
                    "webview-wall" => null, // the wallpaper's engine holds nothing but caches
                    _ => Path.Combine(stage, name),
                };
                if (to != null) jobs.Add(new Job(e, to));
            }
        if (Directory.Exists(OldRoblox))
            foreach (var e in Entries(OldRoblox))
            {
                var name = Path.GetFileName(e);
                jobs.Add(new Job(e, name.Equals("webview", StringComparison.OrdinalIgnoreCase) ? Path.Combine(stage, "engine", "roblox") : Path.Combine(stage, "roblox-manager", name)));
            }

        var done = new List<Copied>();
        long bytes = 0;
        foreach (var job in jobs)
        {
            if (File.Exists(job.From)) CopyFile(job.From, job.To, done, ref bytes, report);
            else CopyTree(job.From, job.To, done, ref bytes, report);
        }

        // Check every file against its original before anything is put in place.
        report("Checking the copy");
        foreach (var c in done)
        {
            var fi = new FileInfo(c.To);
            if (!fi.Exists || fi.Length != c.Length) throw new IOException("The copy of " + c.From + " does not match the original.");
        }
        var cfg = Path.Combine(stage, "config.json");
        var oldCfg = Path.Combine(OldRoaming, "config.json");
        if (File.Exists(oldCfg) && Parses(oldCfg) && !Parses(cfg)) throw new IOException("The copy of config.json cannot be read.");

        // Into place: the staged folders and files move to the top of data\. A move inside one drive is a rename.
        report("Putting it in place");
        foreach (var e in Entries(stage)) MoveInto(e, Path.Combine(root, Path.GetFileName(e)));
        try { Directory.Delete(stage, recursive: true); } catch { }

        DataSafety.WriteAllText(Marker, new JsonObject
        {
            ["at"] = DateTimeOffset.Now.ToUnixTimeMilliseconds(),
            ["from"] = new JsonArray(OldFolders.Where(Directory.Exists).Select(f => (JsonNode)f).ToArray()),
            ["files"] = done.Count,
            ["bytes"] = bytes,
            ["version"] = Application.ProductVersion,
        }.ToJsonString());
        return (done.Count, bytes);
    }

    static IEnumerable<string> Entries(string dir) => Directory.EnumerateFileSystemEntries(dir).ToList();

    static bool Parses(string file)
    {
        try { return JsonNode.Parse(File.ReadAllText(file)) is JsonObject; }
        catch { return false; }
    }

    static void CopyTree(string from, string to, List<Copied> done, ref long bytes, Action<string> report)
    {
        var info = new DirectoryInfo(from);
        // Links and junctions could point anywhere, even back up the tree: they are not followed.
        if ((info.Attributes & FileAttributes.ReparsePoint) != 0) return;
        Directory.CreateDirectory(to);
        foreach (var d in info.EnumerateDirectories())
        {
            if (CacheDirs.Contains(d.Name)) continue;
            CopyTree(d.FullName, Path.Combine(to, d.Name), done, ref bytes, report);
        }
        foreach (var f in info.EnumerateFiles())
        {
            if (SkipFiles.Contains(f.Name) || f.Name.EndsWith(".tmp", StringComparison.OrdinalIgnoreCase)) continue;
            CopyFile(f.FullName, Path.Combine(to, f.Name), done, ref bytes, report);
        }
    }

    static void CopyFile(string from, string to, List<Copied> done, ref long bytes, Action<string> report)
    {
        var name = Path.GetFileName(from);
        if (SkipFiles.Contains(name)) return;
        Directory.CreateDirectory(Path.GetDirectoryName(to)!);
        // Opened for reading only, and shared, so a file another program has open is still read and never locked.
        using (var src = new FileStream(from, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
        using (var dst = new FileStream(to, FileMode.Create, FileAccess.Write, FileShare.None))
        {
            src.CopyTo(dst, 1 << 20);
            dst.Flush(true);
        }
        try { File.SetLastWriteTimeUtc(to, File.GetLastWriteTimeUtc(from)); } catch { }
        var length = new FileInfo(from).Length;
        done.Add(new Copied(from, to, length));
        bytes += length;
        if (done.Count % 25 == 0) report($"{done.Count:N0} files, {bytes / 1048576.0:N0} MB");
    }

    /// <summary>Moves a staged file or folder to its place. Where data\ already has a folder of that name (logs
    /// written during this start), the two are merged and what is already there is kept.</summary>
    static void MoveInto(string from, string to)
    {
        if (File.Exists(from))
        {
            if (!File.Exists(to)) File.Move(from, to);
            return;
        }
        if (!Directory.Exists(to)) { Directory.Move(from, to); return; }
        foreach (var e in Entries(from)) MoveInto(e, Path.Combine(to, Path.GetFileName(e)));
    }

    /// <summary>A plain window that says what is happening while the copy runs.</summary>
    sealed class ImportWindow : Form
    {
        readonly Label line = new() { Dock = DockStyle.Bottom, Height = 34, ForeColor = Color.FromArgb(139, 152, 169), Font = new Font("Bahnschrift", 11f), TextAlign = ContentAlignment.MiddleLeft, Padding = new Padding(28, 0, 0, 10) };

        public ImportWindow()
        {
            Text = "Skyvaint Utility";
            FormBorderStyle = FormBorderStyle.None;
            StartPosition = FormStartPosition.Manual;
            BackColor = Color.FromArgb(2, 3, 7);
            ShowInTaskbar = true;
            Size = new Size(560, 150);
            var screen = Screen.FromPoint(Cursor.Position).WorkingArea;
            Location = new Point(screen.Left + (screen.Width - Width) / 2, screen.Top + (screen.Height - Height) / 2);
            var title = new Label
            {
                Dock = DockStyle.Fill, ForeColor = Color.FromArgb(232, 239, 247), Font = new Font("Bahnschrift", 14f),
                Text = "Copying your settings from version 3.\nThe originals are not changed.", Padding = new Padding(28, 28, 28, 0),
            };
            Controls.Add(title);
            Controls.Add(line);
            line.Text = "Starting";
        }

        public void Report(string text)
        {
            try { if (IsHandleCreated) BeginInvoke(() => line.Text = text); } catch { }
        }
    }
}
