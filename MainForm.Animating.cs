using System.Diagnostics;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Skyvaint;

// Work, Animating (beta), in the shell: finds Blender, opens it with wwwroot\app\blender\skyvaint_r6.py and lists what you
// made. Everything lives in Documents\skyvaint animations: name.blend is your work, name.rbxmx is what Studio opens.
// Nothing is ever deleted here, and only files inside that folder are opened or shown.
public sealed partial class MainForm
{
    static string AnimFolder => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments), "skyvaint animations");
    static string AnimScript => Path.Combine(AppContext.BaseDirectory, "wwwroot", "app", "blender", "skyvaint_r6.py");
    static readonly string[] AnimKinds = ["Idle", "Movement", "Action", "Action2"], AnimStarts = ["blank", "idle", "walk", "punch", "file"];
    /// <summary>Characters chosen in the file window in this run: only those are handed to Blender.</summary>
    static readonly HashSet<string> animPicked = new(StringComparer.OrdinalIgnoreCase);

    bool OnAnimatingMessage(JsonObject m)
    {
        if (m["type"]?.ToString() != "animating") return false;
        var op = m["op"]?.ToString() ?? "";
        var token = m["token"]?.DeepClone();
        void Reply(JsonObject r) { r["type"] = "animatingDone"; r["op"] = op; r["token"] = token?.DeepClone(); r["ok"] = r["error"] == null; Send(r); }
        try
        {
            switch (op)
            {
                case "state":
                    _ = Task.Run(AnimState).ContinueWith(t => BeginInvoke(() => Reply(t.Status == TaskStatus.RanToCompletion ? t.Result : new JsonObject { ["error"] = t.Exception?.InnerException?.Message ?? "That did not work." })));
                    return true;

                case "pick":
                {
                    using var dlg = new System.Windows.Forms.OpenFileDialog { Title = "Choose your R6 character", Filter = "Roblox model|*.rbxm;*.rbxmx", CheckFileExists = true };
                    var loads = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Downloads");
                    if (Directory.Exists(loads)) dlg.InitialDirectory = loads;
                    if (dlg.ShowDialog(this) != DialogResult.OK) { Reply(new JsonObject { ["path"] = "" }); return true; }
                    var full = Path.GetFullPath(dlg.FileName);
                    lock (animPicked) animPicked.Add(full);
                    Reply(new JsonObject { ["path"] = full, ["name"] = Path.GetFileNameWithoutExtension(full) });
                    return true;
                }

                case "start":
                {
                    string rig = m["rig"]?.ToString() ?? "plain", kind = m["kind"]?.ToString() ?? "", start = m["start"]?.ToString() ?? "";
                    if (rig != "plain") lock (animPicked) if (!animPicked.Contains(rig) || !File.Exists(rig)) { Reply(new JsonObject { ["error"] = "Choose your character again: that file is not there any more." }); return true; }
                    var name = Regex.Replace(m["name"]?.ToString() ?? "", "[<>:\"/\\\\|?*\\x00-\\x1f]+", " ").Trim(' ', '.', '-');
                    if (name.Length > 60) name = name[..60].Trim();
                    Directory.CreateDirectory(AnimFolder);
                    OpenBlender(null, "--sv-rig", rig, "--sv-name", name == "" ? "Animation" : name, "--sv-kind", AnimKinds.Contains(kind) ? kind : "Action", "--sv-start", AnimStarts.Contains(start) ? start : "blank");
                    Reply([]);
                    return true;
                }

                case "open":
                    OpenBlender(AnimFile(m, ".blend"));
                    Reply([]);
                    return true;

                case "show":
                    Process.Start(new ProcessStartInfo("explorer.exe", $"/select,\"{AnimFile(m, ".blend", ".rbxmx")}\"") { UseShellExecute = true });
                    Reply([]);
                    return true;

                default:
                    Reply(new JsonObject { ["error"] = "Unknown request: " + op });
                    return true;
            }
        }
        catch (Exception ex) { Reply(new JsonObject { ["error"] = ex.Message }); return true; }
    }

    /// <summary>A file named by the page, only when it lies directly in the animations folder and has one of these endings.</summary>
    static string AnimFile(JsonObject m, params string[] ends)
    {
        var full = Path.GetFullPath(m["path"]?.ToString() ?? "");
        if (!string.Equals(Path.GetDirectoryName(full), AnimFolder, StringComparison.OrdinalIgnoreCase) || !ends.Contains(Path.GetExtension(full), StringComparer.OrdinalIgnoreCase) || !File.Exists(full))
            throw new InvalidOperationException("That file is not there any more.");
        return full;
    }

    static void OpenBlender(string? file, params string[] more)
    {
        var exe = FindBlender() ?? throw new InvalidOperationException("Blender is not installed yet.");
        if (!File.Exists(AnimScript)) throw new InvalidOperationException("The Blender script is missing. Install skyvaint utility again.");
        var p = new ProcessStartInfo(exe) { UseShellExecute = false, CreateNoWindow = true, WorkingDirectory = AnimFolder };
        if (file != null) p.ArgumentList.Add(file);
        foreach (var a in new[] { "--python", AnimScript, "--", "--sv-folder", AnimFolder }.Concat(more)) p.ArgumentList.Add(a);
        using var _ = Process.Start(p);
    }

    static JsonObject AnimState()
    {
        var exe = FindBlender();
        var items = new JsonArray();
        if (Directory.Exists(AnimFolder))
            foreach (var f in new DirectoryInfo(AnimFolder).GetFiles("*.blend").OrderByDescending(f => f.LastWriteTimeUtc).Take(200))
            {
                var sent = new FileInfo(Path.ChangeExtension(f.FullName, ".rbxmx"));
                items.Add(new JsonObject
                {
                    ["name"] = Path.GetFileNameWithoutExtension(f.Name), ["path"] = f.FullName, ["at"] = new DateTimeOffset(f.LastWriteTimeUtc).ToUnixTimeMilliseconds(),
                    ["sent"] = sent.Exists ? sent.FullName : "", ["sentAt"] = sent.Exists ? new DateTimeOffset(sent.LastWriteTimeUtc).ToUnixTimeMilliseconds() : 0,
                });
            }
        return new JsonObject { ["blender"] = exe != null, ["version"] = exe == null ? "" : FileVersionInfo.GetVersionInfo(exe).ProductVersion ?? "", ["folder"] = AnimFolder, ["items"] = items };
    }

    /// <summary>The newest Blender (4.2 or later): the usual folder, Steam, or whatever opens .blend files.</summary>
    static string? FindBlender()
    {
        var found = new List<string>();
        foreach (var root in new[] { Environment.SpecialFolder.ProgramFiles, Environment.SpecialFolder.ProgramFilesX86 }.Select(Environment.GetFolderPath).Where(r => r != ""))
        {
            var home = Path.Combine(root, "Blender Foundation");
            try { if (Directory.Exists(home)) found.AddRange(Directory.GetDirectories(home).Select(d => Path.Combine(d, "blender.exe"))); } catch { }
            found.Add(Path.Combine(root, "Steam", "steamapps", "common", "Blender", "blender.exe"));
        }
        try
        {
            using var c = Microsoft.Win32.Registry.ClassesRoot.OpenSubKey(@"blendfile\shell\open\command");
            var cmd = Regex.Match(c?.GetValue(null)?.ToString() ?? "", "^\"([^\"]+)\"").Groups[1].Value;
            if (cmd != "") found.Add(Path.Combine(Path.GetDirectoryName(cmd) ?? "", "blender.exe"));
        }
        catch { }
        static Version V(string f) { var i = FileVersionInfo.GetVersionInfo(f); return new Version(i.FileMajorPart, i.FileMinorPart, i.FileBuildPart); }
        return found.Distinct(StringComparer.OrdinalIgnoreCase).Where(File.Exists).Select(f => (f, v: V(f))).Where(x => x.v >= new Version(4, 2)).OrderByDescending(x => x.v).Select(x => x.f).FirstOrDefault();
    }
}
