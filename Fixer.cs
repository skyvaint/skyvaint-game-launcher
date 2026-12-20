using System.Diagnostics;
using System.IO.Compression;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Skyvaint;

/// <summary>
/// Extras, Fix application: going to another published version, and back. Used by the page, by the tray menu and by
/// <c>Skyvaint.exe --fix</c>, so it works even when the page does not start.
///
/// How a change of version goes:
///  1. The program files in use are kept in versions\&lt;tag&gt; first (once), so there is always a way back.
///  2. The chosen version comes from versions\ if it is kept there, otherwise from its release on GitHub: downloaded
///     into data\temp, unpacked into versions\&lt;tag&gt;.part, checked (the program is there and says it is that
///     version), and only then renamed to versions\&lt;tag&gt;.
///  3. Once Skyvaint has closed, a small script copies those files over the program folder and starts them. The data
///     folder is never part of it, so settings, sign-ins and work stay as they are. Versions before 4 keep their data
///     in AppData and start on the copy that was left there.
///  4. data\fix.json remembers the change. The version left behind is not removed before the new one has started
///     properly three times; after that only the three newest kept versions stay.
/// </summary>
static class Fixer
{
    public const string Repo = "skyvaint/skyvaint-game-launcher";
    static readonly HttpClient Gh = MakeGh();
    static HttpClient MakeGh()
    {
        var h = new HttpClient { Timeout = TimeSpan.FromMinutes(10) };
        h.DefaultRequestHeaders.UserAgent.ParseAdd("Skyvaint");
        h.DefaultRequestHeaders.Accept.ParseAdd("application/vnd.github+json");
        return h;
    }

    /// <summary>The folder the program files are in (for a copy built from source: its bin folder).</summary>
    public static string ProgramDir => AppContext.BaseDirectory.TrimEnd('\\');
    static string FixFile => Path.Combine(DataSafety.Root, "fix.json");
    public static Version Current => typeof(Fixer).Assembly.GetName().Version ?? new Version(0, 0, 0);
    public static string Text(Version v) => $"{v.Major}.{v.Minor}.{Math.Max(0, v.Build)}";

    public static Version? Parse(string? s)
    {
        var m = Regex.Match(s ?? "", @"(\d+)\.(\d+)(?:\.(\d+))?");
        return m.Success ? new Version(int.Parse(m.Groups[1].Value), int.Parse(m.Groups[2].Value), m.Groups[3].Success ? int.Parse(m.Groups[3].Value) : 0) : null;
    }

    static readonly string[] ExeNames = ["Skyvaint.exe", "SkyvaintGameLauncher.exe"];

    /// <summary>The program in a folder: version 4's name first, then version 3's.</summary>
    static string? ExeIn(string dir) => ExeNames.Select(n => Path.Combine(dir, n)).FirstOrDefault(File.Exists);

    // ---------- what there is ----------

    static JsonArray? releases;
    static DateTime releasesAt;

    /// <summary>The published versions, the ones kept on this PC, and the backups.</summary>
    public static async Task<JsonObject> List(bool fresh = false)
    {
        var reply = new JsonObject { ["type"] = "releases", ["current"] = Text(Current), ["safe"] = StartupGuard.SafeGraphics };
        try
        {
            if (fresh || releases == null || DateTime.Now - releasesAt > TimeSpan.FromMinutes(10))
            {
                var resp = await Gh.GetAsync($"https://api.github.com/repos/{Repo}/releases?per_page=30");
                resp.EnsureSuccessStatusCode();
                releases = JsonNode.Parse(await resp.Content.ReadAsStringAsync()) as JsonArray ?? new JsonArray();
                releasesAt = DateTime.Now;
            }
        }
        catch (Exception ex) { reply["error"] = "GitHub could not be reached: " + ex.Message + " The versions kept on this PC still work."; }
        var items = new JsonArray();
        foreach (var r in (releases ?? new JsonArray()).OfType<JsonObject>())
        {
            if (r["draft"]?.GetValue<bool>() == true) continue;
            var tag = r["tag_name"]?.ToString() ?? "";
            if (Parse(tag) == null) continue;
            var asset = Asset(r);
            items.Add(new JsonObject
            {
                ["tag"] = tag,
                ["name"] = r["name"]?.ToString() is { Length: > 0 } n ? n : tag,
                ["date"] = r["published_at"]?.ToString() ?? "",
                ["size"] = asset?["size"]?.GetValue<long>() ?? 0,
                ["notes"] = r["body"]?.ToString() ?? "",
                ["pre"] = r["prerelease"]?.GetValue<bool>() == true,
                ["download"] = asset != null,
            });
        }
        // A version kept on this PC that is not on GitHub (any more) can still be chosen.
        foreach (var k in Kept())
            if (!items.OfType<JsonObject>().Any(i => Same(i["tag"]?.ToString(), k.tag)))
                items.Add(new JsonObject { ["tag"] = k.tag, ["name"] = "Kept on this PC", ["date"] = k.at.ToString("o"), ["size"] = 0, ["notes"] = "", ["download"] = false });
        reply["items"] = new JsonArray(items.OfType<JsonObject>().OrderByDescending(i => Parse(i["tag"]?.ToString())).Select(i => (JsonNode)i.DeepClone()).ToArray());
        reply["kept"] = new JsonArray(Kept().Select(k => (JsonNode)new JsonObject { ["tag"] = k.tag, ["at"] = new DateTimeOffset(k.at).ToUnixTimeMilliseconds() }).ToArray());
        reply["backups"] = DataSafety.Describe(Path.Combine(DataSafety.Root, "config.json"));
        return reply;
    }

    static bool Same(string? a, string? b) => Parse(a) is { } x && Parse(b) is { } y && x == y;

    static JsonObject? Asset(JsonObject release) => (release["assets"] as JsonArray)?.OfType<JsonObject>()
        .Where(a => (a["name"]?.ToString() ?? "").EndsWith(".zip", StringComparison.OrdinalIgnoreCase))
        .OrderByDescending(a => (a["name"]?.ToString() ?? "").Contains("win-x64", StringComparison.OrdinalIgnoreCase))
        .FirstOrDefault();

    public static List<(string tag, DateTime at, string dir)> Kept()
    {
        var list = new List<(string, DateTime, string)>();
        try
        {
            if (!Directory.Exists(DataSafety.Versions)) return list;
            foreach (var d in Directory.GetDirectories(DataSafety.Versions))
            {
                var name = Path.GetFileName(d);
                if (name.EndsWith(".part", StringComparison.OrdinalIgnoreCase) || ExeIn(d) == null || Parse(name) == null) continue;
                list.Add((name, Directory.GetCreationTime(d), d));
            }
        }
        catch { }
        return list.OrderByDescending(k => Parse(k.Item1)).ToList();
    }

    // ---------- changing version ----------

    public sealed record Progress(string Stage, long Done, long Total, string Text);

    /// <summary>Gets the chosen version ready beside the current one and returns the script that puts it in place
    /// once Skyvaint has closed. Throws with a sentence that says what failed; nothing in use is changed before the
    /// script runs.</summary>
    /// <param name="fresh">Repair: always the published files, never a kept copy.</param>
    public static async Task<(string script, string exe)> Prepare(string tag, Action<Progress> progress, CancellationToken stop, bool fresh = false)
    {
        var target = Parse(tag) ?? throw new Exception("That is not a version number: " + tag);
        Directory.CreateDirectory(DataSafety.Versions);

        // 1. Keep the version in use, so there is always a way back.
        var mine = Path.Combine(DataSafety.Versions, "v" + Text(Current));
        if (ExeIn(mine) == null)
        {
            progress(new Progress("keep", 0, 0, $"Keeping {Text(Current)} on this PC"));
            await Task.Run(() => CopyProgram(ProgramDir, mine + ".part", stop), stop);
            if (Directory.Exists(mine)) Directory.Delete(mine, true);
            Directory.Move(mine + ".part", mine);
        }

        // 2. The chosen version: kept here already, or from GitHub.
        var kept = Kept().FirstOrDefault(k => Parse(k.tag) == target);
        string dir;
        if (!fresh && kept.dir != null && Verify(kept.dir, target) == null) dir = kept.dir;
        else
        {
            await List(fresh: true);
            var rel = (releases ?? new JsonArray()).OfType<JsonObject>().FirstOrDefault(r => Parse(r["tag_name"]?.ToString()) == target)
                ?? throw new Exception($"Version {Text(target)} is not on GitHub and not kept on this PC.");
            var asset = Asset(rel) ?? throw new Exception($"Version {Text(target)} has no download attached on GitHub.");
            var url = asset["browser_download_url"]?.ToString() ?? throw new Exception("The download address is missing.");
            var temp = Path.Combine(DataSafety.Temp, "fix");
            Directory.CreateDirectory(temp);
            var zip = Path.Combine(temp, $"v{Text(target)}.zip");
            using (var resp = await Gh.GetAsync(url, HttpCompletionOption.ResponseHeadersRead, stop))
            {
                resp.EnsureSuccessStatusCode();
                long total = resp.Content.Headers.ContentLength ?? asset["size"]?.GetValue<long>() ?? 0, done = 0;
                await using var src = await resp.Content.ReadAsStreamAsync(stop);
                await using (var dst = new FileStream(zip, FileMode.Create, FileAccess.Write, FileShare.None))
                {
                    var buf = new byte[1 << 16];
                    var tick = DateTime.Now;
                    for (int n; (n = await src.ReadAsync(buf, stop)) > 0;)
                    {
                        await dst.WriteAsync(buf.AsMemory(0, n), stop);
                        done += n;
                        if ((DateTime.Now - tick).TotalMilliseconds > 200) { tick = DateTime.Now; progress(new Progress("download", done, total, $"Downloading {Text(target)}")); }
                    }
                    dst.Flush(true);
                }
            }
            progress(new Progress("unpack", 0, 0, "Unpacking"));
            dir = Path.Combine(DataSafety.Versions, "v" + Text(target));
            var part = dir + ".part";
            if (Directory.Exists(part)) Directory.Delete(part, true);
            await Task.Run(() => ZipFile.ExtractToDirectory(zip, part), stop);
            // The zip may hold the files at its root or inside one folder.
            var root = ExeNames.SelectMany(n => Directory.GetFiles(part, n, SearchOption.AllDirectories)).Select(Path.GetDirectoryName).FirstOrDefault()
                ?? throw new Exception("The download does not contain Skyvaint.");
            if (!root!.Equals(part, StringComparison.OrdinalIgnoreCase))
            {
                var inner = part + ".in";
                Directory.Move(root, inner);
                Directory.Delete(part, true);
                Directory.Move(inner, part);
            }
            if (Directory.Exists(dir)) Directory.Delete(dir, true);
            Directory.Move(part, dir);
            try { File.Delete(zip); } catch { }
        }

        // 3. Checked before anything in use changes.
        progress(new Progress("check", 0, 0, "Checking"));
        if (Verify(dir, target) is { } problem) throw new Exception(problem);
        var exeName = Path.GetFileName(ExeIn(dir)!);

        // 4. The script that swaps the files once this program has closed, then starts the chosen version.
        DataSafety.WriteAllText(FixFile, new JsonObject
        {
            ["from"] = Text(Current), ["to"] = Text(target), ["at"] = DateTimeOffset.Now.ToUnixTimeMilliseconds(), ["starts"] = 0,
        }.ToJsonString());
        var script = Path.Combine(DataSafety.Temp, "fix-apply.cmd");
        int pid = Environment.ProcessId;
        var dst2 = ProgramDir;
        File.WriteAllText(script, string.Join("\r\n",
            "@echo off",
            "rem Skyvaint, Fix application: puts the chosen version in place once Skyvaint has closed. The data folder is not touched.",
            ":wait",
            $"tasklist /FI \"PID eq {pid}\" 2>nul | find \"{pid}\" >nul && (timeout /t 1 /nobreak >nul & goto wait)",
            $"robocopy \"{dir}\" \"{dst2}\" /E /R:5 /W:1 /NFL /NDL /NJH /NJS /NP /XD \"{Path.Combine(dst2, "data")}\" \"{Path.Combine(dst2, "versions")}\" >nul",
            $"start \"\" \"{Path.Combine(dst2, exeName)}\"",
            ""));
        progress(new Progress("ready", 1, 1, $"Starting {Text(target)}"));
        return (script, exeName);
    }

    /// <summary>Null when the folder holds the program of that version; otherwise what is wrong.</summary>
    static string? Verify(string dir, Version target)
    {
        var exe = ExeIn(dir);
        if (exe == null) return "The program is missing from the download.";
        try
        {
            var info = FileVersionInfo.GetVersionInfo(exe);
            var dll = Path.ChangeExtension(exe, ".dll");
            var have = Parse(File.Exists(dll) ? FileVersionInfo.GetVersionInfo(dll).ProductVersion : info.ProductVersion) ?? Parse(info.FileVersion);
            if (have != null && have != target) return $"The download says it is version {Text(have)}, not {Text(target)}.";
            if (!File.Exists(dll) && new FileInfo(exe).Length < 1_000_000) return "The program in the download is incomplete.";
        }
        catch (Exception ex) { return "The download could not be checked: " + ex.Message; }
        return null;
    }

    /// <summary>The program files of a folder, without the data folder and the kept versions.</summary>
    static void CopyProgram(string from, string to, CancellationToken stop)
    {
        if (Directory.Exists(to)) Directory.Delete(to, true);
        Directory.CreateDirectory(to);
        var skip = new[] { Path.Combine(from, "data"), Path.Combine(from, "versions"), DataSafety.Root, DataSafety.Versions }
            .Select(p => Path.GetFullPath(p).TrimEnd('\\')).ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var f in Directory.EnumerateFiles(from, "*", new EnumerationOptions { RecurseSubdirectories = true, IgnoreInaccessible = true, AttributesToSkip = FileAttributes.ReparsePoint }))
        {
            stop.ThrowIfCancellationRequested();
            if (skip.Any(s => f.StartsWith(s + "\\", StringComparison.OrdinalIgnoreCase))) continue;
            var dest = Path.Combine(to, Path.GetRelativePath(from, f));
            Directory.CreateDirectory(Path.GetDirectoryName(dest)!);
            File.Copy(f, dest, overwrite: true);
        }
    }

    /// <summary>Starts the script, hidden. Skyvaint quits right after.</summary>
    public static void Run(string script) =>
        Process.Start(new ProcessStartInfo("cmd.exe", $"/c \"{script}\"") { CreateNoWindow = true, UseShellExecute = false, WindowStyle = ProcessWindowStyle.Hidden })?.Dispose();

    /// <summary>Called once the page is up: counts the good starts of a version that was just put in place. After the
    /// third, the oldest kept versions go, so at most three stay.</summary>
    public static void GoodStart()
    {
        try
        {
            if (!File.Exists(FixFile)) return;
            var j = JsonNode.Parse(File.ReadAllText(FixFile)) as JsonObject;
            if (j == null || j["done"] != null || !Same(j["to"]?.ToString(), Text(Current))) return;
            int starts = (j["starts"]?.GetValue<int>() ?? 0) + 1;
            j["starts"] = starts;
            if (starts >= 3)
            {
                j["done"] = DateTimeOffset.Now.ToUnixTimeMilliseconds();
                foreach (var old in Kept().Skip(3))
                {
                    try { Directory.Delete(old.dir, true); StartupGuard.Log("Fix application: removed the kept version " + old.tag); } catch { }
                }
            }
            DataSafety.WriteAllText(FixFile, j.ToJsonString());
        }
        catch (Exception ex) { StartupGuard.Log("Fix application: counting starts", ex); }
    }

    // ---------- repairs ----------

    /// <summary>Empties the caches: thumbnails, the last scan, downloaded skin pictures and the temporary files.
    /// Sign-ins and settings are not caches and stay.</summary>
    public static (int files, long bytes) ClearCaches()
    {
        int n = 0; long b = 0;
        foreach (var dir in new[] { DataSafety.Cache, Path.Combine(DataSafety.Root, "temp") })
        {
            if (!Directory.Exists(dir)) continue;
            foreach (var f in Directory.EnumerateFiles(dir, "*", SearchOption.AllDirectories))
            {
                try { var len = new FileInfo(f).Length; File.Delete(f); n++; b += len; } catch { }
            }
        }
        return (n, b);
    }

    public static void OpenLog()
    {
        try
        {
            if (!File.Exists(StartupGuard.LogFile)) StartupGuard.Log("Log opened from Extras, Fix");
            Process.Start(new ProcessStartInfo("notepad.exe", $"\"{StartupGuard.LogFile}\"") { UseShellExecute = false })?.Dispose();
        }
        catch { }
    }
}
