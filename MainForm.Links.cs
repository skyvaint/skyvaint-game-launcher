using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json.Nodes;
using Microsoft.Win32;

namespace Skyvaint;

/// <summary>
/// skyvaint utility as a browser Windows can use for links. Writing the entries only puts it on Windows' list; which
/// browser gets the links is chosen by you, on Windows' own page (no program may switch that by itself).
/// Everything is under HKEY_CURRENT_USER, needs no administrator, and Remove takes all of it out again.
/// A click on a link starts "Skyvaint.exe --open address". If skyvaint already runs, that second start only leaves the
/// address in a file, wakes the first one and ends (Program.cs).
/// </summary>
static class WebDefault
{
    public const string Name = "skyvaint utility";
    const string LinkId = "SkyvaintUtilityURL", FileId = "SkyvaintUtilityHTML";
    const string Client = @"Software\Clients\StartMenuInternet\" + Name, Registered = @"Software\RegisteredApplications";

    // ---------- the links on their way in ----------

    static string Inbox => Path.Combine(DataSafety.Root, "open-links");

    /// <summary>A web address or a web page saved on this PC, as an address the Browser can open; anything else is null.</summary>
    public static string? Clean(string? given)
    {
        var s = (given ?? "").Trim().Trim('"').Trim();
        if (s == "" || s.Length > 32000 || s.Any(c => c < ' ')) return null;
        try
        {
            if (Uri.TryCreate(s, UriKind.Absolute, out var u))
            {
                if (u.Scheme is "http" or "https") return u.Host == "" ? null : u.AbsoluteUri;
                if (!u.IsFile || u.IsUnc) return null; // a page on another computer could ask for your Windows sign-in
                var path = u.LocalPath;
                return Path.GetExtension(path).ToLowerInvariant() is ".htm" or ".html" && File.Exists(path) ? new Uri(path).AbsoluteUri : null;
            }
        }
        catch { }
        return null;
    }

    public static void Leave(string url)
    {
        try
        {
            Directory.CreateDirectory(Inbox);
            var file = Path.Combine(Inbox, $"{DateTime.UtcNow.Ticks:D19}-{Guid.NewGuid():N}");
            File.WriteAllText(file + ".part", url);
            File.Move(file + ".part", file + ".txt"); // whole, or not there at all
        }
        catch (Exception ex) { StartupGuard.Log("A link could not be passed on", ex); }
    }

    public static List<string> Take()
    {
        var list = new List<string>();
        try
        {
            if (!Directory.Exists(Inbox)) return list;
            foreach (var f in Directory.GetFiles(Inbox, "*.txt").OrderBy(f => f, StringComparer.Ordinal))
            {
                try
                {
                    // One left behind long ago (the PC went off just then) is not opened out of nowhere.
                    bool old = DateTime.UtcNow - File.GetLastWriteTimeUtc(f) > TimeSpan.FromMinutes(3);
                    var url = old ? null : Clean(File.ReadAllText(f));
                    File.Delete(f);
                    if (url != null && list.Count < 20) list.Add(url);
                }
                catch { }
            }
        }
        catch { }
        return list;
    }

    [DllImport("user32.dll")] static extern bool AllowSetForegroundWindow(int pid);
    /// <summary>Lets the running skyvaint come to the front: Windows gives that right to the program you just started, this one.</summary>
    public static void LetForward() { try { AllowSetForegroundWindow(-1); } catch { } }

    // ---------- on Windows' list ----------

    static string Exe => Environment.ProcessPath ?? "";

    static string Command => $"\"{Exe}\" --open \"%1\"";

    public static bool Listed
    {
        get { try { using var k = Registry.CurrentUser.OpenSubKey(Registered); return k?.GetValue(Name) != null; } catch { return false; } }
    }

    public static void Register()
    {
        void Set(string key, params (string name, string value)[] values)
        {
            using var k = Registry.CurrentUser.CreateSubKey(key);
            foreach (var (n, v) in values) k.SetValue(n, v);
        }
        var icon = Exe + ",0";
        foreach (var (id, text) in new[] { (LinkId, Name + " link"), (FileId, Name + " page") })
        {
            Set($@"Software\Classes\{id}", ("", text), ("FriendlyTypeName", text));
            if (id == LinkId) Set($@"Software\Classes\{id}", ("URL Protocol", ""));
            Set($@"Software\Classes\{id}\DefaultIcon", ("", icon));
            Set($@"Software\Classes\{id}\Application", ("ApplicationName", Name), ("ApplicationIcon", icon), ("ApplicationDescription", "The browser inside skyvaint utility"));
            Set($@"Software\Classes\{id}\shell\open\command", ("", Command));
        }
        Set(Client, ("", Name));
        Set(Client + @"\DefaultIcon", ("", icon));
        Set(Client + @"\shell\open\command", ("", $"\"{Exe}\""));
        Set(Client + @"\Capabilities", ("ApplicationName", Name), ("ApplicationIcon", icon), ("ApplicationDescription", "Links open in the Browser of skyvaint utility, on the whole screen."));
        Set(Client + @"\Capabilities\StartMenu", ("StartMenuInternet", Name));
        Set(Client + @"\Capabilities\URLAssociations", ("http", LinkId), ("https", LinkId));
        Set(Client + @"\Capabilities\FileAssociations", (".htm", FileId), (".html", FileId));
        Set(@"Software\Classes\.htm\OpenWithProgids", (FileId, ""));
        Set(@"Software\Classes\.html\OpenWithProgids", (FileId, ""));
        Set(Registered, (Name, Client + @"\Capabilities"));
        SHChangeNotify(0x08000000, 0, 0, 0); // file types changed
    }

    public static void Unregister()
    {
        using (var k = Registry.CurrentUser.OpenSubKey(Registered, writable: true)) k?.DeleteValue(Name, throwOnMissingValue: false);
        foreach (var ext in new[] { ".htm", ".html" })
            using (var k = Registry.CurrentUser.OpenSubKey($@"Software\Classes\{ext}\OpenWithProgids", writable: true)) k?.DeleteValue(FileId, throwOnMissingValue: false);
        Registry.CurrentUser.DeleteSubKeyTree(Client, throwOnMissingSubKey: false);
        foreach (var id in new[] { LinkId, FileId }) Registry.CurrentUser.DeleteSubKeyTree($@"Software\Classes\{id}", throwOnMissingSubKey: false);
        SHChangeNotify(0x08000000, 0, 0, 0);
    }

    /// <summary>The program moved (another folder, a new version): the entries point at where it is now.</summary>
    public static void Follow()
    {
        try
        {
            if (DataSafety.IsTest || !Listed) return;
            using var k = Registry.CurrentUser.OpenSubKey($@"Software\Classes\{LinkId}\shell\open\command");
            if (k?.GetValue("")?.ToString() != Command) Register();
        }
        catch (Exception ex) { StartupGuard.Log("Browser entry", ex); }
    }

    // ---------- who gets the links now ----------

    static string Ask(int what, string scheme)
    {
        uint n = 1024;
        var sb = new StringBuilder((int)n);
        return AssocQueryString(0x1000, what, scheme, null, sb, ref n) == 0 ? sb.ToString() : ""; // 0x1000: it is a kind of link, not a file type
    }

    public static bool Mine => Ask(20, "https").Equals(LinkId, StringComparison.OrdinalIgnoreCase);

    /// <summary>The name of the browser that gets links, as Windows says it.</summary>
    public static string Now => Mine ? Name : Ask(4, "https") is { Length: > 0 } s ? s : "";

    static string NowExe => Mine ? "" : Ask(2, "https");

    /// <summary>The other browsers on this PC: their programs, the one that had the links before first.</summary>
    static IEnumerable<string> Others(string before)
    {
        var seen = new List<string>();
        if (before != "" && File.Exists(before) && !before.Equals(Exe, StringComparison.OrdinalIgnoreCase)) seen.Add(before);
        foreach (var (root, path) in new[] { (Registry.CurrentUser, @"Software\Clients\StartMenuInternet"), (Registry.LocalMachine, @"Software\Clients\StartMenuInternet"), (Registry.LocalMachine, @"Software\WOW6432Node\Clients\StartMenuInternet") })
        {
            try
            {
                using var k = root.OpenSubKey(path);
                foreach (var name in k?.GetSubKeyNames() ?? [])
                {
                    if (name.Equals(Name, StringComparison.OrdinalIgnoreCase) || name.Contains("IEXPLORE", StringComparison.OrdinalIgnoreCase)) continue;
                    using var c = k!.OpenSubKey(name + @"\shell\open\command");
                    var line = c?.GetValue("")?.ToString()?.Trim() ?? "";
                    var exe = line.StartsWith('"') ? line.Split('"').ElementAtOrDefault(1) ?? "" : line.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) ? line : line.Split(".exe")[0] + ".exe";
                    if (exe != "" && File.Exists(exe) && !exe.Equals(Exe, StringComparison.OrdinalIgnoreCase) && !seen.Contains(exe, StringComparer.OrdinalIgnoreCase)) seen.Add(exe);
                }
            }
            catch { }
        }
        return seen;
    }

    static string BeforeFile => Path.Combine(DataSafety.Root, "browser-before.txt");

    /// <summary>Kept so that "open in my other browser" still has one after skyvaint gets the links.</summary>
    public static void RememberBefore()
    {
        try { var e = NowExe; if (e != "" && File.Exists(e) && !e.Equals(Exe, StringComparison.OrdinalIgnoreCase)) File.WriteAllText(BeforeFile, e); } catch { }
    }

    static string Before { get { try { return File.Exists(BeforeFile) ? File.ReadAllText(BeforeFile).Trim() : ""; } catch { return ""; } } }

    /// <summary>A web address that is meant for a browser outside skyvaint. While skyvaint itself gets the links, Windows
    /// would send it straight back, so it goes to the other browser by name; with no other one, false.</summary>
    public static bool Outside(string url)
    {
        if (!Mine) return false;
        if (Others(Before).FirstOrDefault() is { } exe)
        {
            var psi = new ProcessStartInfo(exe) { UseShellExecute = false };
            psi.ArgumentList.Add(url);
            Process.Start(psi)?.Dispose();
            return true;
        }
        return false;
    }

    [DllImport("shell32.dll")] static extern void SHChangeNotify(int what, uint flags, nint a, nint b);
    [DllImport("shlwapi.dll", CharSet = CharSet.Unicode)] static extern int AssocQueryString(int flags, int str, string assoc, string? extra, StringBuilder? result, ref uint size);
}

public sealed partial class MainForm
{
    readonly List<string> linksWaiting = new();
    bool menuUp; // the page has its menu on screen, so it can go to a place

    /// <summary>Links clicked in other programs: the window comes up on the whole screen with the Browser at that address.
    /// Called when a second start wakes this one, and once at the start. True when there was one.</summary>
    bool TakeLinks()
    {
        var l = WebDefault.Take();
        if (l.Count == 0) return false;
        linksWaiting.AddRange(l);
        StartupGuard.Log($"Opening {l.Count} link{(l.Count == 1 ? "" : "s")} from another program");
        return true;
    }

    /// <summary>A web address from anywhere in skyvaint (a button, a widget, a bar, a sign-in): a new tab in its own Browser.</summary>
    bool OpenInside(string url)
    {
        if (quitting || !IsHandleCreated || !(url.StartsWith("https://", StringComparison.OrdinalIgnoreCase) || url.StartsWith("http://", StringComparison.OrdinalIgnoreCase)) || WebDefault.Clean(url) is not { } clean) return false;
        BeginInvoke(() => { linksWaiting.Add(clean); if (!(Visible && mode == "home")) SetMode("home"); ShowLinks(); });
        return true;
    }

    void ComeForLinks()
    {
        if (Visible && mode == "home")
        {
            if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
            if (WindowKind() != "full") SetWindowKind("full");
        }
        SetMode("home");
        BringToFront();
        Activate();
        ShowLinks();
    }

    void ShowLinks()
    {
        if (linksWaiting.Count == 0 || !pageReady || !menuUp) return; // the menu asks again once it is there
        try
        {
            BrEnsure();
            foreach (var url in linksWaiting)
            {
                // An empty new tab in front is used rather than adding another.
                if (BrCurrent is { Url: "" } empty) BrGo(empty, url); else BrOpen(url, false);
            }
            BrPush();
        }
        catch (Exception ex) { StartupGuard.Log("A link did not open", ex); }
        linksWaiting.Clear();
        Send(new JsonObject { ["type"] = "openLink" });
    }

    bool OnLinkMessage(JsonObject m)
    {
        if (m["type"]?.ToString() != "webDefault") return false;
        var reply = new JsonObject { ["type"] = "webDefault", ["token"] = m["token"]?.DeepClone(), ["ok"] = true };
        try
        {
            switch (m["op"]?.ToString())
            {
                case "set":
                    if (DataSafety.IsTest) throw new Exception("A test run does not change which browser Windows uses.");
                    WebDefault.RememberBefore();
                    WebDefault.Register();
                    // Windows' page for this one program, with "Set default" at the top.
                    Process.Start(new ProcessStartInfo("ms-settings:defaultapps?registeredAppUser=" + Uri.EscapeDataString(WebDefault.Name)) { UseShellExecute = true })?.Dispose();
                    break;
                case "other":
                    Process.Start(new ProcessStartInfo("ms-settings:defaultapps") { UseShellExecute = true })?.Dispose();
                    break;
                case "remove":
                    if (DataSafety.IsTest) throw new Exception("A test run does not change which browser Windows uses.");
                    if (WebDefault.Mine) throw new Exception("Choose another browser in Windows first. Then this can go.");
                    WebDefault.Unregister();
                    break;
            }
        }
        catch (Exception ex) { reply["ok"] = false; reply["error"] = ex.Message; StartupGuard.Log("Default browser: " + ex.Message); }
        reply["mine"] = WebDefault.Mine;
        reply["listed"] = WebDefault.Listed;
        reply["now"] = WebDefault.Now;
        Send(reply);
        return true;
    }
}
