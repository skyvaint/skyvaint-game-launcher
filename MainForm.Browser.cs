using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json.Nodes;
using Microsoft.Data.Sqlite;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace Skyvaint;

// The Browser place (docs/SKYVAINT_HANDOFF.txt, 8.1 and part 6). Every tab is a WebView2 of its own in the page's
// engine, in a profile of its own ("web"), laid over the rectangle the page leaves for it. Tabs cannot talk to the
// shell. The page draws everything around them and sends "web" {op ...}; the shell answers with the "web" state.
// data\browser.json keeps tabs, bookmarks, closed tabs, zoom per site and site icons; data\history.db the history.
public sealed partial class MainForm
{
    sealed class BrTab
    {
        public string Id = "", Url = "", Title = "", Icon = "";
        public WebView2? View;
        public Task? Init;
        public bool Loading, Audible, Muted, CertError, Suspended;
        public double Zoom = 1, Scroll;
        public DateTime HiddenSince = DateTime.Now;
    }

    sealed class BrDownload
    {
        public string Id = "", Name = "", Path = "", Url = "", State = "running", Why = "", Tab = "";
        public CoreWebView2DownloadOperation? Op;
        public long Done, Total, LastBytes;
        public double Speed;
        public bool Paused;
        public DateTime LastAt = DateTime.Now;
    }

    sealed class BrAsk
    {
        public string Tab = "";
        public CoreWebView2PermissionRequestedEventArgs? Permission;
        public CoreWebView2LaunchingExternalUriSchemeEventArgs? External;
        public CoreWebView2Deferral? Deferral;
    }

    readonly List<BrTab> brTabs = [];
    readonly List<JsonObject> brBookmarks = [];
    readonly List<JsonObject> brClosed = [];
    readonly List<BrDownload> brDownloads = [];
    readonly Dictionary<string, double> brZoom = new(StringComparer.OrdinalIgnoreCase);
    readonly Dictionary<string, string> brIcons = new(StringComparer.OrdinalIgnoreCase);
    readonly Dictionary<string, BrAsk> brAsks = [];
    string brActive = "";
    bool brLoaded, brShow, brCovered, brPushQueued, brDlQueued;
    int brSeq, brAskSeq;
    double bx, by, bw, bh;
    CoreWebView2Environment? brEnv;
    System.Windows.Forms.Timer? brTimer, brSaveTimer;
    string brProfileSig = "";
    string brLastVisit = "";
    DateTime brLastVisitAt = DateTime.MinValue;

    static string BrowserPath => Path.Combine(DataDir, "browser.json");
    static string HistoryDb => Path.Combine(DataDir, "history.db");
    static readonly object brHistGate = new();
    static bool brHistReady;
    static readonly HttpClient BrHttp = MakeBrHttp();
    static HttpClient MakeBrHttp()
    {
        var h = new HttpClient { Timeout = TimeSpan.FromSeconds(4) };
        h.DefaultRequestHeaders.UserAgent.ParseAdd("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36");
        return h;
    }

    static readonly double[] BrZoomSteps = [0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5];

    // ---------- settings (config.json, skyvaint.browser) ----------

    JsonNode? BrSet(string key) => config?["skyvaint"]?["browser"]?[key];
    string BrStr(string key, string def) => BrSet(key) is JsonValue v && v.TryGetValue<string>(out var s) ? s : def;
    bool BrBool(string key, bool def) => BrSet(key) is JsonValue v && v.TryGetValue<bool>(out var b) ? b : def;
    double BrNum(string key, double def) => BrSet(key) is JsonValue v && v.TryGetValue<double>(out var d) ? d : BrSet(key) is JsonValue s && double.TryParse(s.ToString(), out var p) ? p : def;

    [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
    static extern int SHGetKnownFolderPath([MarshalAs(UnmanagedType.LPStruct)] Guid id, uint flags, IntPtr token, out string path);

    static string WindowsDownloads()
    {
        try { if (SHGetKnownFolderPath(new Guid("374DE290-123F-4565-9164-39C4925E467B"), 0, IntPtr.Zero, out var p) == 0 && Directory.Exists(p)) return p; } catch { }
        return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Downloads");
    }

    string BrDownloadFolder()
    {
        var own = BrStr("downloads", "");
        return own != "" && Directory.Exists(own) ? own : WindowsDownloads();
    }

    void BrApplyProfile(CoreWebView2 core, bool force = false)
    {
        string sig = $"{BrStr("dark", "site")}|{BrStr("tracking", "balanced")}|{BrBool("passwords", true)}|{BrBool("autofill", true)}|{BrDownloadFolder()}";
        try
        {
            var s = core.Settings;
            s.IsPasswordAutosaveEnabled = BrBool("passwords", true);
            s.IsGeneralAutofillEnabled = BrBool("autofill", true);
            if (!force && sig == brProfileSig) return;
            brProfileSig = sig;
            var p = core.Profile;
            p.PreferredColorScheme = BrStr("dark", "site") switch { "dark" => CoreWebView2PreferredColorScheme.Dark, "light" => CoreWebView2PreferredColorScheme.Light, _ => CoreWebView2PreferredColorScheme.Auto };
            p.PreferredTrackingPreventionLevel = BrStr("tracking", "balanced") switch { "off" => CoreWebView2TrackingPreventionLevel.None, "basic" => CoreWebView2TrackingPreventionLevel.Basic, "strict" => CoreWebView2TrackingPreventionLevel.Strict, _ => CoreWebView2TrackingPreventionLevel.Balanced };
            p.IsPasswordAutosaveEnabled = BrBool("passwords", true);
            p.IsGeneralAutofillEnabled = BrBool("autofill", true);
            p.DefaultDownloadFolderPath = BrDownloadFolder();
        }
        catch (Exception ex) { StartupGuard.Log("Browser profile settings", ex); }
    }

    // ---------- start, save ----------

    void BrEnsure()
    {
        if (brLoaded) return;
        brLoaded = true;
        try
        {
            var j = ReadJson(BrowserPath) ?? new JsonObject();
            foreach (var b in (j["bookmarks"] as JsonArray)?.OfType<JsonObject>() ?? []) brBookmarks.Add((JsonObject)b.DeepClone());
            foreach (var c in (j["closed"] as JsonArray)?.OfType<JsonObject>() ?? []) brClosed.Add((JsonObject)c.DeepClone());
            brTidied = j["tidied"] is JsonValue td && td.TryGetValue<int>(out var tn) ? tn : 0;
            if (j["zoom"] is JsonObject z) foreach (var (k, v) in z) if (v is JsonValue n && n.TryGetValue<double>(out var d)) brZoom[k] = d;
            if (j["icons"] is JsonObject ic) foreach (var (k, v) in ic) if (v?.ToString() is { Length: > 0 } s) brIcons[k] = s;
            foreach (var d in (j["downloads"] as JsonArray)?.OfType<JsonObject>() ?? [])
                brDownloads.Add(new BrDownload { Id = d["id"]?.ToString() ?? "d" + (++brSeq), Name = d["name"]?.ToString() ?? "", Path = d["path"]?.ToString() ?? "", Url = d["url"]?.ToString() ?? "", State = d["state"]?.ToString() is "done" ? "done" : "failed", Why = d["why"]?.ToString() is { Length: > 0 } w ? w : "Stopped when skyvaint closed", Done = d["done"]?.GetValue<long>() ?? 0, Total = d["total"]?.GetValue<long>() ?? 0 });
            if (BrBool("restore", true))
            {
                foreach (var t in (j["tabs"] as JsonArray)?.OfType<JsonObject>() ?? [])
                {
                    var url = t["url"]?.ToString() ?? "";
                    brTabs.Add(new BrTab { Id = "w" + (++brSeq), Url = url, Title = t["title"]?.ToString() ?? "", Icon = t["icon"]?.ToString() ?? brIcons.GetValueOrDefault(BrHost(url)) ?? "", Muted = t["muted"]?.GetValue<bool>() == true, Scroll = t["scroll"]?.GetValue<double>() ?? 0, Zoom = BrZoomFor(url) });
                }
                int at = j["active"]?.GetValue<int>() ?? 0;
                if (brTabs.Count > 0) brActive = brTabs[Math.Clamp(at, 0, brTabs.Count - 1)].Id;
            }
        }
        catch (Exception ex) { StartupGuard.Log("Browser: browser.json could not be read", ex); }

        // The tabs follow the window: hidden with it, laid out again when it comes back or changes size.
        VisibleChanged += (_, _) => BrLayout();
        Resize += (_, _) => BrLayout();
        Activated += (_, _) => BrLayout();
        brTimer = new System.Windows.Forms.Timer { Interval = 20000 };
        brTimer.Tick += (_, _) => BrSleepTick();
        brTimer.Start();
        _ = BrTidyMarks();
    }

    void BrSaveSoon()
    {
        if (brSaveTimer == null)
        {
            brSaveTimer = new System.Windows.Forms.Timer { Interval = 1500 };
            brSaveTimer.Tick += (_, _) => { brSaveTimer.Stop(); SaveBrowser(); };
        }
        brSaveTimer.Stop();
        brSaveTimer.Start();
    }

    /// <summary>Writes data\browser.json. Called a moment after each change, at page sleep and when Skyvaint closes.</summary>
    void SaveBrowser()
    {
        if (!brLoaded || restoring) return;
        brSaveTimer?.Stop();
        try
        {
            var keepHosts = new HashSet<string>(brTabs.Select(t => BrHost(t.Url)).Concat(brBookmarks.Select(b => BrHost(b["url"]?.ToString() ?? ""))), StringComparer.OrdinalIgnoreCase);
            // Icons: the newest few hundred, and always those of open tabs and bookmarks.
            var icons = new JsonObject();
            foreach (var (k, v) in brIcons.Where(x => keepHosts.Contains(x.Key)).Concat(brIcons.Where(x => !keepHosts.Contains(x.Key)).TakeLast(300))) icons[k] = v;
            var j = new JsonObject
            {
                ["v"] = 1,
                ["tidied"] = brTidied,
                ["tabs"] = new JsonArray(brTabs.Where(t => t.Url != "").Select(t => (JsonNode)new JsonObject { ["url"] = t.Url, ["title"] = t.Title, ["muted"] = t.Muted, ["scroll"] = t.Scroll }).ToArray()),
                ["active"] = Math.Max(0, brTabs.Where(t => t.Url != "").ToList().FindIndex(t => t.Id == brActive)),
                ["bookmarks"] = new JsonArray(brBookmarks.Select(b => b.DeepClone()).ToArray()),
                ["closed"] = new JsonArray(brClosed.Select(c => c.DeepClone()).ToArray()),
                ["zoom"] = new JsonObject(brZoom.Select(z => KeyValuePair.Create(z.Key, (JsonNode?)z.Value))),
                ["icons"] = icons,
                ["downloads"] = new JsonArray(brDownloads.Where(d => d.State is "done" or "failed").TakeLast(60).Select(d => (JsonNode)BrDlJson(d)).ToArray()),
            };
            WriteJson(BrowserPath, j);
        }
        catch (Exception ex) { StartupGuard.Log("Browser: browser.json not written", ex); }
    }

    // ---------- the messages ----------

    bool OnBrowserMessage(JsonObject m)
    {
        switch (m["type"]?.ToString())
        {
            case "web":
                try { BrEnsure(); WebOp(m); }
                catch (Exception ex) { StartupGuard.Log("Browser: " + m["op"], ex); }
                return true;
            case "webImport":
                try { BrEnsure(); WebImport(m); }
                catch (Exception ex) { StartupGuard.Log("Browser import", ex); Send(new JsonObject { ["type"] = "webImport", ["token"] = m["token"]?.DeepClone(), ["error"] = ex.Message }); }
                return true;
        }
        return false;
    }

    static JsonObject BrReply(string type, JsonObject m) => new() { ["type"] = type, ["token"] = m["token"]?.DeepClone() };

    BrTab? BrTabOf(JsonObject m) => m["id"]?.ToString() is { Length: > 0 } id ? brTabs.Find(t => t.Id == id) : brTabs.Find(t => t.Id == brActive);
    BrTab? BrCurrent => brTabs.Find(t => t.Id == brActive);
    static CoreWebView2? BrCore(BrTab? t) => t?.View?.CoreWebView2;

    void WebOp(JsonObject m)
    {
        string Str(string key) => m[key]?.ToString() ?? "";
        bool Flag(string key) => m[key] is JsonValue v && v.TryGetValue<bool>(out var b) && b;
        var t = BrTabOf(m);
        var core = BrCore(t);
        // Settings, Browser may have changed since: the profile follows (only when something differs).
        if (brTabs.Select(BrCore).FirstOrDefault(c => c != null) is { } any) BrApplyProfile(any);
        switch (Str("op"))
        {
            case "state":
            case "open0":
                if (Str("op") == "open0")
                {
                    var url = Str("url");
                    if (url != "")
                    {
                        // An empty new tab in front is used rather than adding another.
                        var cur = BrCurrent;
                        if (cur != null && cur.Url == "") BrGo(cur, url); else BrOpen(url, false);
                    }
                    if (brTabs.Count == 0) BrOpen("", false);
                    if (BrCurrent == null && brTabs.Count > 0) brActive = brTabs[0].Id;
                }
                var state = BrState();
                state["token"] = m["token"]?.DeepClone();
                Send(state);
                BrLayout();
                return;

            case "open":
                BrOpen(Str("url"), Flag("background"));
                break;

            case "go":
                if (t == null) { BrOpen(Str("url"), false); break; }
                BrGo(t, Str("url"));
                break;

            case "back": try { if (core?.CanGoBack == true) core.GoBack(); } catch { } return;
            case "forward": try { if (core?.CanGoForward == true) core.GoForward(); } catch { } return;
            case "stop": try { core?.Stop(); } catch { } return;

            case "reload":
                if (t == null || t.Url == "") return;
                if (core == null) { _ = BrView(t); break; }
                if (Flag("hard")) _ = core.CallDevToolsProtocolMethodAsync("Page.reload", "{\"ignoreCache\":true}");
                else core.Reload();
                return;

            case "activate":
                if (t == null) return;
                brActive = t.Id;
                if (t.Suspended) { try { core?.Resume(); } catch { } t.Suspended = false; }
                break;

            case "close":
                if (t != null) BrClose(t);
                break;

            case "closeMany":
                foreach (var id in (m["ids"] as JsonArray)?.Select(x => x?.ToString()).ToList() ?? [])
                    if (brTabs.Find(x => x.Id == id) is { } c) BrClose(c, quiet: true);
                if (brTabs.Count == 0) BrOpen("", false);
                break;

            case "reopen":
                if (brClosed.Count == 0) return;
                var last = brClosed[^1];
                brClosed.RemoveAt(brClosed.Count - 1);
                BrOpen(last["url"]?.ToString() ?? "", false, last["index"]?.GetValue<int>());
                break;

            case "move":
                if (t == null) return;
                brTabs.Remove(t);
                brTabs.Insert(Math.Clamp(m["index"]?.GetValue<int>() ?? brTabs.Count, 0, brTabs.Count), t);
                break;

            case "mute":
                if (t == null) return;
                t.Muted = Flag("on");
                try { if (core != null) core.IsMuted = t.Muted; } catch { }
                break;

            case "sleep":
                if (t == null || t.Id == brActive || t.View == null) return;
                _ = BrPutAwayKeepingScroll(t);
                return;

            case "bounds":
                bx = m["x"]?.GetValue<double>() ?? 0; by = m["y"]?.GetValue<double>() ?? 0;
                bw = m["w"]?.GetValue<double>() ?? 0; bh = m["h"]?.GetValue<double>() ?? 0;
                BrLayout();
                return;

            case "show":
                brShow = Flag("on");
                if (!brShow) { brCovered = false; brCoverRun++; }
                BrLayout();
                return;

            case "unfull":
                if (BrCore(t) is { } big) _ = big.ExecuteScriptAsync("document.fullscreenElement&&document.exitFullscreen()");
                return;

            case "ext":
                // An extension's own small page, in a tab. Only for one that was added here.
                if (Str("ext") is { Length: 32 } ext && ext.All(char.IsAsciiLetterLower) && (ReadJson(ExtensionsPath)?["folders"] as JsonObject)?[ext]?.ToString() is { } where && ExtensionFace(where).popup is { } small)
                    BrOpen($"chrome-extension://{ext}/{small}", false);
                break;

            case "mail":
                if (BrCore(t) is { } mailTo) _ = BrFillMail(mailTo, m["mail"]?.ToString() ?? "");
                return;

            case "cover":
                BrHoles(m);
                BrCover(Flag("on"), m["still"]?.GetValue<bool>() ?? true);
                return;

            case "cut":
                BrHoles(m);
                BrLayout();
                // Keys belong to the menu, and a click into the page after this is then seen as leaving it.
                if (brHoles.Count > 0 && !Flag("keep") && BrCurrent?.View is { ContainsFocus: true }) web?.Focus();
                return;

            case "find":
                if (t?.View == null || !t.View.Visible) return;
                t.View.Focus();
                // Ctrl+F is left to the engine (it is not passed on to the page), which opens its own find bar.
                BeginInvoke(() => { try { SendKeys.SendWait("^f"); } catch { } });
                return;

            case "print": try { core?.ShowPrintUI(CoreWebView2PrintDialogKind.Browser); } catch (Exception ex) { StartupGuard.Log("Browser print", ex); } return;
            case "tools": try { core?.OpenDevToolsWindow(); } catch { } return;
            case "pip": if (core != null) _ = BrPip(core); return;
            case "shot": if (t != null && core != null) _ = BrShot(t, core); return;

            case "zoom":
                if (t == null) return;
                double z = t.Zoom;
                if (m["value"] is JsonValue zv && zv.TryGetValue<double>(out var want)) z = want;
                else
                {
                    int step = m["by"]?.GetValue<int>() ?? 0;
                    if (step > 0) z = BrZoomSteps.FirstOrDefault(s => s > t.Zoom + 0.005, 5);
                    else if (step < 0) z = BrZoomSteps.LastOrDefault(s => s < t.Zoom - 0.005, 0.25);
                }
                z = Math.Clamp(z, 0.25, 5);
                BrSetZoom(t, z, remember: true);
                Send(new JsonObject { ["type"] = "webZoom", ["value"] = z });
                break;

            case "history":
                {
                    string q = Str("q");
                    long before = m["before"] is JsonValue bv && bv.TryGetValue<long>(out var bl) ? bl : 0;
                    var icons = new Dictionary<string, string>(brIcons, StringComparer.OrdinalIgnoreCase);
                    var reply = BrReply("webHistory", m);
                    _ = Task.Run(() => BrHistory(q, before, icons)).ContinueWith(r => BeginInvoke(() => { reply["items"] = r.Status == TaskStatus.RanToCompletion ? r.Result : new JsonArray(); Send(reply); }));
                    return;
                }

            case "suggest":
                {
                    string q = Str("q");
                    bool online = Flag("online") && q.Trim().Length > 0;
                    var marks = brBookmarks.Select(b => (b["url"]?.ToString() ?? "", b["title"]?.ToString() ?? "")).ToList();
                    var icons = new Dictionary<string, string>(brIcons, StringComparer.OrdinalIgnoreCase);
                    string engine = BrStr("search", "google");
                    var reply = BrReply("webSuggest", m);
                    reply["q"] = q;
                    _ = Task.Run(async () =>
                    {
                        var words = online ? BrWords(engine, q) : Task.FromResult(new JsonArray());
                        JsonArray items;
                        try { items = BrLocalSuggest(q, marks, icons); } catch { items = []; }
                        JsonArray w;
                        try { w = await words; } catch { w = []; }
                        return (items, w);
                    }).ContinueWith(r => BeginInvoke(() =>
                    {
                        reply["items"] = r.Status == TaskStatus.RanToCompletion ? r.Result.items : new JsonArray();
                        reply["words"] = r.Status == TaskStatus.RanToCompletion ? r.Result.w : new JsonArray();
                        Send(reply);
                    }));
                    return;
                }

            case "forget":
                {
                    string url = Str("url");
                    _ = Task.Run(() => BrHist(db => { BrExec(db, "DELETE FROM visits WHERE url=$u", ("$u", url)); BrExec(db, "DELETE FROM pages WHERE url=$u", ("$u", url)); }));
                    return;
                }

            case "bookmark":
                {
                    string url = Str("url"), id = Str("id");
                    if (url == "") return;
                    var b = (id != "" ? brBookmarks.Find(x => x["id"]?.ToString() == id) : null) ?? brBookmarks.Find(x => x["url"]?.ToString() == url);
                    if (b == null) { b = new JsonObject { ["id"] = "b" + DateTimeOffset.Now.ToUnixTimeMilliseconds().ToString("x") + (++brSeq) }; brBookmarks.Add(b); }
                    b["title"] = Str("title") is { Length: > 0 } title ? title : BrHost(url);
                    b["url"] = url;
                    b["folder"] = Str("folder");
                    if (brIcons.TryGetValue(BrHost(url), out var ic)) b["icon"] = ic;
                    break;
                }

            case "bookmarkDelete":
                brBookmarks.RemoveAll(x => x["id"]?.ToString() == Str("id"));
                break;

            case "clear":
                _ = BrClear(m["since"]?.GetValue<double>() ?? 0, Flag("history"), Flag("cache"), Flag("cookies"), Flag("downloads"));
                return;

            case "download":
                BrDownloadAct(Str("act"), Str("id"));
                return;

            case "answer":
                BrAnswer(Str("id"), Flag("allow"), Flag("keep"));
                return;

            case "site":
                {
                    var reply = BrReply("webSite", m);
                    _ = BrSitePermissions(Str("url")).ContinueWith(r => BeginInvoke(() => { reply["items"] = r.Status == TaskStatus.RanToCompletion ? r.Result : new JsonArray(); Send(reply); }));
                    return;
                }

            case "siteReset":
                _ = BrSiteReset(Str("url"), Str("kind"));
                return;

            case "siteClear":
                _ = BrSiteClear(Str("url"));
                return;

            case "icon":
                _ = BrIconFor(Str("url"));
                return;

            default:
                return;
        }
        BrLayout();
        BrPush();
        BrSaveSoon();
    }

    // ---------- tabs ----------

    BrTab BrOpen(string url, bool background, int? index = null)
    {
        var t = new BrTab { Id = "w" + (++brSeq), Url = url, Zoom = BrZoomFor(url), Icon = brIcons.GetValueOrDefault(BrHost(url)) ?? "" };
        int cur = brTabs.FindIndex(x => x.Id == brActive);
        brTabs.Insert(Math.Clamp(index ?? (cur >= 0 ? cur + 1 : brTabs.Count), 0, brTabs.Count), t);
        if (!background) brActive = t.Id;
        if (url != "") _ = BrView(t);
        BrLayout();
        BrPush();
        BrSaveSoon();
        return t;
    }

    void BrGo(BrTab t, string url)
    {
        if (url == "")
        {
            // Alt+Home: the home page, or the launcher's own new-tab page.
            var home = BrStr("home", "");
            if (home == "" || BrStr("newTab", "sky") != "home")
            {
                BrPutAway(t);
                t.Url = t.Title = t.Icon = "";
                t.Scroll = 0;
                return;
            }
            url = home;
        }
        t.Url = url;
        t.Scroll = 0;
        t.Loading = true;
        var core = BrCore(t);
        if (core == null) { _ = BrView(t); return; }
        if (t.Suspended) { try { core.Resume(); } catch { } t.Suspended = false; }
        try { core.Navigate(url); }
        catch (Exception ex) { t.Loading = false; Send(new JsonObject { ["type"] = "notice", ["ok"] = false, ["text"] = "That address cannot be opened: " + ex.Message }); }
    }

    void BrClose(BrTab t, bool quiet = false)
    {
        int i = brTabs.IndexOf(t);
        if (i < 0) return;
        if (t.Url != "")
        {
            brClosed.Add(new JsonObject { ["url"] = t.Url, ["title"] = t.Title, ["index"] = i });
            if (brClosed.Count > 25) brClosed.RemoveAt(0);
        }
        BrPutAway(t);
        brTabs.RemoveAt(i);
        if (brActive == t.Id) brActive = brTabs.Count == 0 ? "" : brTabs[Math.Min(i, brTabs.Count - 1)].Id;
        if (brTabs.Count == 0 && !quiet) BrOpen("", false);
    }

    /// <summary>Makes the tab's view (once) and loads its address in it.</summary>
    Task BrView(BrTab t, bool navigate = true, CoreWebView2Environment? env = null)
    {
        if (t.View == null && t.Init is { IsCompleted: true }) t.Init = null; // an earlier try that made nothing
        return t.Init ??= BrMakeView(t, navigate, env);
    }

    async Task BrMakeView(BrTab t, bool navigate, CoreWebView2Environment? env)
    {
        // A pop-up is made in its opener's engine; after a page sleep that may be an older one than mainEnv.
        env ??= mainEnv ?? brEnv;
        if (env == null) return;
        brEnv = env;
        var v = new WebView2 { DefaultBackgroundColor = Color.White, Location = new Point(-32000, -32000), Size = BrRect() is { Width: > 0 } r ? r.Size : new Size(1280, 800) };
        t.View = v;
        Controls.Add(v);
        try
        {
            var options = env.CreateCoreWebView2ControllerOptions();
            options.ProfileName = "web";
            await v.EnsureCoreWebView2Async(env, options);
        }
        catch (Exception ex)
        {
            StartupGuard.Log("Browser: a tab could not start", ex);
            if (t.View == v) { t.View = null; t.Init = null; }
            try { Controls.Remove(v); v.Dispose(); } catch { }
            return;
        }
        if (t.View != v || !brTabs.Contains(t))
        {
            try { Controls.Remove(v); v.Dispose(); } catch { }
            return;
        }
        v.Visible = false;
        t.HiddenSince = DateTime.Now;
        BrWire(t, v);
        if (navigate && t.Url != "")
        {
            t.Loading = true;
            try { v.CoreWebView2.Navigate(t.Url); }
            catch (Exception ex) { t.Loading = false; StartupGuard.Log("Browser: cannot open " + t.Url, ex); }
        }
        BrLayout();
        BrPush();
    }

    void BrWire(BrTab t, WebView2 v)
    {
        var c = v.CoreWebView2;
        var s = c.Settings;
        // A web page in a tab can never talk to the shell.
        s.IsWebMessageEnabled = false;
        s.AreHostObjectsAllowed = false;
        s.AreDefaultContextMenusEnabled = true;
        s.AreDefaultScriptDialogsEnabled = true;
        s.AreDevToolsEnabled = true;
        s.AreBrowserAcceleratorKeysEnabled = true;
        s.IsStatusBarEnabled = true;
        s.IsZoomControlEnabled = true;
        s.IsPinchZoomEnabled = true;
        s.IsSwipeNavigationEnabled = true;
        s.IsBuiltInErrorPageEnabled = true;
        BrApplyProfile(c, force: brProfileSig == "");
        c.IsMuted = t.Muted;
        BrSetZoom(t, t.Zoom, remember: false);

        c.NavigationStarting += (_, _) => { t.Loading = true; t.CertError = false; BrDropAsks(t.Id); BrPush(); };
        c.SourceChanged += (_, _) =>
        {
            t.Url = c.Source;
            BrSetZoom(t, BrZoomFor(t.Url), remember: false);
            if (brIcons.TryGetValue(BrHost(t.Url), out var ic)) t.Icon = ic;
            BrPush();
            BrSaveSoon();
        };
        c.HistoryChanged += (_, _) => BrPush();
        c.DocumentTitleChanged += (_, _) =>
        {
            t.Title = c.DocumentTitle;
            BrNoteTitle(t.Url, t.Title);
            BrPush();
            BrSaveSoon();
        };
        c.NavigationCompleted += (_, e) =>
        {
            t.Loading = false;
            t.Url = c.Source;
            if (e.IsSuccess)
            {
                BrNoteVisit(t.Url, c.DocumentTitle);
                _ = BrSignedIn(c);
                if (t.Scroll > 0) { var y = t.Scroll; t.Scroll = 0; _ = c.ExecuteScriptAsync($"scrollTo(0,{y.ToString(System.Globalization.CultureInfo.InvariantCulture)})"); }
            }
            BrPush();
        };
        c.FaviconChanged += async (_, _) =>
        {
            try
            {
                using var stream = await c.GetFaviconAsync(CoreWebView2FaviconImageFormat.Png);
                var data = BrIconData(stream);
                if (data == null) return;
                t.Icon = data;
                var host = BrHost(t.Url);
                if (host != "")
                {
                    brIcons.Remove(host);
                    brIcons[host] = data;
                    foreach (var b in brBookmarks.Where(b => BrHost(b["url"]?.ToString() ?? "") == host)) b["icon"] = data;
                    Send(new JsonObject { ["type"] = "webIcon", ["url"] = t.Url, ["icon"] = data });
                }
                BrPush();
            }
            catch { }
        };
        c.IsDocumentPlayingAudioChanged += (_, _) => { t.Audible = c.IsDocumentPlayingAudio; BrPush(); };
        c.IsMutedChanged += (_, _) => { t.Muted = c.IsMuted; BrPush(); };
        c.ContainsFullScreenElementChanged += (_, _) =>
        {
            Send(new JsonObject { ["type"] = "webFull", ["on"] = c.ContainsFullScreenElement });
            if (c.ContainsFullScreenElement && WindowKind() != "full") SetWindowKind("full");
        };
        c.WindowCloseRequested += (_, _) => BeginInvoke(() => { if (brTabs.Contains(t)) { BrClose(t); BrLayout(); BrPush(); BrSaveSoon(); } });
        c.ServerCertificateErrorDetected += (_, _) => { t.CertError = true; BrPush(); };
        c.ProcessFailed += (_, e) =>
        {
            StartupGuard.Log($"Browser tab process failed: {e.ProcessFailedKind} ({e.Reason})");
            if (e.ProcessFailedKind is CoreWebView2ProcessFailedKind.BrowserProcessExited or CoreWebView2ProcessFailedKind.RenderProcessExited)
                BeginInvoke(() => { if (t.View == v) { BrPutAway(t); BrLayout(); BrPush(); } });
        };
        v.ZoomFactorChanged += (_, _) =>
        {
            // Ctrl and the mouse wheel: remembered for the site, like the keys.
            if (Math.Abs(v.ZoomFactor - t.Zoom) < 0.005) return;
            t.Zoom = Math.Round(v.ZoomFactor, 2);
            var host = BrHost(t.Url);
            if (host != "") brZoom[host] = t.Zoom;
            Send(new JsonObject { ["type"] = "webZoom", ["value"] = t.Zoom });
            BrPush();
            BrSaveSoon();
        };
        v.KeyDown += (_, e) => BrKey(e);
        c.NewWindowRequested += (_, e) => BrNewWindow(t, e);
        c.PermissionRequested += (_, e) => BrPermission(t, e);
        c.LaunchingExternalUriScheme += (_, e) => BrExternal(t, e);
        c.DownloadStarting += (_, e) => BrDownloadStarting(t, e);
    }

    async void BrNewWindow(BrTab opener, CoreWebView2NewWindowRequestedEventArgs e)
    {
        string mode = BrStr("popups", "tab");
        if (mode == "no" || (mode == "ask" && !e.IsUserInitiated)) { e.Handled = true; return; }
        // A pop-up becomes a real tab that keeps its opener (window.opener), so sign-in windows work.
        var deferral = e.GetDeferral();
        try
        {
            bool popup = e.WindowFeatures.HasSize || e.WindowFeatures.HasPosition;
            bool background = !popup && (ModifierKeys & Keys.Control) != 0;
            int at = brTabs.IndexOf(opener);
            var t = new BrTab { Id = "w" + (++brSeq), Url = e.Uri, Zoom = BrZoomFor(e.Uri) };
            brTabs.Insert(at >= 0 ? at + 1 : brTabs.Count, t);
            if (!background) brActive = t.Id;
            await BrView(t, navigate: false, env: BrCore(opener)?.Environment);
            if (BrCore(t) is { } core) { e.NewWindow = core; e.Handled = true; }
            else e.Handled = false;
            BrLayout();
            BrPush();
            BrSaveSoon();
        }
        catch (Exception ex) { StartupGuard.Log("Browser pop-up", ex); }
        finally { deferral.Complete(); }
    }

    /// <summary>Takes the tab's view away (title, address and scroll stay). One click brings it back.</summary>
    void BrPutAway(BrTab t)
    {
        BrDropAsks(t.Id);
        var v = t.View;
        t.View = null;
        t.Init = null;
        t.Suspended = t.Loading = t.Audible = false;
        if (v == null) return;
        try { Controls.Remove(v); v.Dispose(); } catch { }
    }

    async Task BrPutAwayKeepingScroll(BrTab t)
    {
        await BrReadScroll(t);
        if (t.Id != brActive || !brShow) BrPutAway(t);
        BrPush();
        BrSaveSoon();
    }

    static async Task BrReadScroll(BrTab t)
    {
        try
        {
            if (BrCore(t) is { } core && !t.Suspended && double.TryParse(await core.ExecuteScriptAsync("scrollY"), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var y)) t.Scroll = y;
        }
        catch { }
    }

    bool BrDownloading(BrTab t) => brDownloads.Any(d => d.Tab == t.Id && d.State is "running" or "paused");

    /// <summary>The page is about to close for a page sleep: every tab that is not playing or downloading is put
    /// away, so the engine can end. The rest keep going, out of sight.</summary>
    void BrowserPageSleep()
    {
        if (!brLoaded) return;
        brShow = brCovered = false;
        foreach (var t in brTabs.ToList())
            if (t.View != null && !(t.Audible && !t.Muted) && !BrDownloading(t)) BrPutAway(t);
        BrLayout();
        SaveBrowser();
    }

    // ---------- where the tabs go ----------

    Rectangle BrRect()
    {
        if (bw <= 0 || bh <= 0 || web == null) return Rectangle.Empty;
        double k = DeviceDpi / 96.0 * (web.ZoomFactor > 0 ? web.ZoomFactor : 1);
        int x = (int)Math.Round(bx * k), y = (int)Math.Round(by * k);
        return new Rectangle(web.Left + x, web.Top + y, (int)Math.Round((bx + bw) * k) - x, (int)Math.Round((by + bh) * k) - y);
    }

    // What skyvaint shows over the web page (menus, the address list), in the page's pixels from the corner of the stage.
    readonly List<(double x, double y, double w, double h, double r)> brHoles = new();

    void BrHoles(JsonObject m)
    {
        brHoles.Clear();
        foreach (var h in (m["holes"] as JsonArray)?.OfType<JsonObject>().Take(12) ?? [])
        {
            double N(string k) => h[k] is JsonValue v && v.TryGetValue<double>(out var d) && double.IsFinite(d) ? Math.Clamp(d, -20000, 20000) : 0;
            if (N("w") > 0 && N("h") > 0) brHoles.Add((N("x"), N("y"), N("w"), N("h"), Math.Max(0, N("r"))));
        }
    }

    /// <summary>Cuts those shapes out of the tab, so what lies under it shows there. The tab itself goes on as before.</summary>
    void BrCut(BrTab t, Control v)
    {
        double k = DeviceDpi / 96.0 * (web!.ZoomFactor > 0 ? web.ZoomFactor : 1);
        var sig = brHoles.Count == 0 ? "" : $"{v.Width},{v.Height},{k};" + string.Join(";", brHoles);
        if ((v.Tag as string ?? "") == sig) return;
        v.Tag = sig;
        var before = v.Region;
        if (sig == "") v.Region = null;
        else
        {
            var left = new Region(new Rectangle(0, 0, v.Width, v.Height));
            foreach (var h in brHoles)
            {
                var b = Rectangle.FromLTRB((int)Math.Floor(h.x * k), (int)Math.Floor(h.y * k), (int)Math.Ceiling((h.x + h.w) * k), (int)Math.Ceiling((h.y + h.h) * k));
                int d = Math.Min((int)Math.Round(h.r * k * 2), Math.Min(b.Width, b.Height));
                if (d < 2) { left.Exclude(b); continue; }
                using var path = new System.Drawing.Drawing2D.GraphicsPath();
                path.AddArc(b.Left, b.Top, d, d, 180, 90);
                path.AddArc(b.Right - d, b.Top, d, d, 270, 90);
                path.AddArc(b.Right - d, b.Bottom - d, d, d, 0, 90);
                path.AddArc(b.Left, b.Bottom - d, d, d, 90, 90);
                path.CloseFigure();
                left.Exclude(path);
            }
            v.Region = left;
        }
        before?.Dispose();
    }

    /// <summary>Shows the active tab over the stage when the page wants it, hides every other one.</summary>
    void BrLayout()
    {
        if (!brLoaded) return;
        var r = BrRect();
        var act = BrCurrent;
        bool can = brShow && !brCovered && pageReady && !pageAsleep && mode == "home" && !OutOfSight() && r.Width > 0 && r.Height > 0;
        foreach (var t in brTabs)
        {
            var v = t.View;
            if (v == null || BrCore(t) == null) continue;
            if (t == act && can && t.Url != "")
            {
                if (v.Bounds != r) v.Bounds = r;
                BrCut(t, v);
                if (t.Suspended) { try { v.CoreWebView2.Resume(); } catch { } t.Suspended = false; }
                if (!v.Visible) v.Visible = true;
                v.BringToFront();
            }
            else if (v.Visible)
            {
                _ = BrReadScroll(t);
                v.Visible = false;
                t.HiddenSince = DateTime.Now;
            }
        }
        if (act != null && can && act.Url != "" && act.View == null) _ = BrView(act);
    }

    int brCoverRun;

    /// <summary>Something that covers the whole screen comes in front: its box is cut out of the tab at once, and as soon as
    /// there is a still picture of the tab, that takes its place. No picture: the tab just stays, so it never turns black.</summary>
    async void BrCover(bool on, bool still = true)
    {
        int run = ++brCoverRun;
        if (!on) { brCovered = false; BrLayout(); return; }
        string img = "";
        var t = BrCurrent;
        if (still && BrCore(t) is { } core && t!.View!.Visible)
        {
            BrLayout();
            if (t.View.ContainsFocus) web?.Focus();
            try
            {
                var ms = new MemoryStream(); // not disposed here: a late picture still writes into it
                var shot = core.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, ms); // a JPEG blurs the text
                if (await Task.WhenAny(shot, Task.Delay(1500)) == shot) { await shot; img = "data:image/png;base64," + Convert.ToBase64String(ms.ToArray()); }
                else _ = shot.ContinueWith(x => _ = x.Exception, TaskScheduler.Default);
            }
            catch { }
        }
        if (run != brCoverRun) return; // closed again meanwhile
        if (still && img == "" && t?.View is { Visible: true }) return;
        Send(new JsonObject { ["type"] = "webCover", ["img"] = img });
        if (img != "") await Task.Delay(50); // the picture is on screen before the tab goes
        if (run != brCoverRun) return;
        brCovered = true;
        BrLayout();
    }

    /// <summary>Every 20 seconds: a tab out of sight for longer than skyvaint.browser.sleepAfter (minutes, 0 is
    /// never) sleeps, unless it plays or downloads.</summary>
    void BrSleepTick()
    {
        if (OutOfSight()) foreach (var t in brTabs) if (t.View is { Visible: true } v) { _ = BrReadScroll(t); v.Visible = false; t.HiddenSince = DateTime.Now; }
        double minutes = BrNum("sleepAfter", 60);
        if (minutes <= 0) return;
        foreach (var t in brTabs.ToList())
        {
            if (t.View is not { Visible: false } || t.Suspended || BrCore(t) is not { } core) continue;
            if ((DateTime.Now - t.HiddenSince).TotalMinutes < minutes || (t.Audible && !t.Muted) || BrDownloading(t)) continue;
            _ = BrSuspend(t, core);
        }
    }

    async Task BrSuspend(BrTab t, CoreWebView2 core)
    {
        await BrReadScroll(t);
        try { if (t.View is { Visible: false } && await core.TrySuspendAsync()) { t.Suspended = true; BrPush(); } } catch { }
    }

    /// <summary>For the memory governor: lets the tab that has been out of sight longest sleep. It keeps its page, and what
    /// was typed in it, and goes on when you open it. False when there is none (playing, downloading, on screen).</summary>
    async Task<bool> BrSleepOldest()
    {
        var t = brTabs.Where(x => x.View is { Visible: false } && !x.Suspended && !(x.Audible && !x.Muted) && !BrDownloading(x) && (DateTime.Now - x.HiddenSince).TotalSeconds > 20).OrderBy(x => x.HiddenSince).FirstOrDefault();
        if (t == null || BrCore(t) is not { } core) return false;
        await BrSuspend(t, core);
        return t.Suspended;
    }

    /// <summary>For the memory governor: puts away the tab that has been out of sight longest. False when there is
    /// none it may touch (playing, downloading or on screen).</summary>
    internal bool BrPutAwayOldest()
    {
        var t = brTabs.Where(x => x.View is { Visible: false } && !(x.Audible && !x.Muted) && !BrDownloading(x)).OrderBy(x => x.HiddenSince).FirstOrDefault();
        if (t == null) return false;
        BrPutAway(t);
        BrPush();
        return true;
    }

    // ---------- the state the page draws ----------

    void BrPush()
    {
        if (brPushQueued || !IsHandleCreated) return;
        brPushQueued = true;
        BeginInvoke(() => { brPushQueued = false; Send(BrState()); });
    }

    JsonObject BrState() => new()
    {
        ["type"] = "web",
        ["tabs"] = new JsonArray(brTabs.Select(t => (JsonNode)BrTabJson(t)).ToArray()),
        ["active"] = brActive,
        ["bookmarks"] = new JsonArray(brBookmarks.Select(b => b.DeepClone()).ToArray()),
        ["downloads"] = BrDlItems(),
        ["closed"] = brClosed.Count,
    };

    static JsonObject BrTabJson(BrTab t)
    {
        var core = BrCore(t);
        bool back = false, forward = false;
        try { back = core?.CanGoBack == true; forward = core?.CanGoForward == true; } catch { }
        var j = new JsonObject
        {
            ["id"] = t.Id,
            ["url"] = t.Url,
            ["title"] = t.Title,
            ["icon"] = t.Icon,
            ["loading"] = t.Loading,
            ["audible"] = t.Audible,
            ["muted"] = t.Muted,
            ["sleeping"] = t.Url != "" && (t.View == null || t.Suspended),
            ["canBack"] = back,
            ["canForward"] = forward,
            ["zoom"] = t.Zoom,
        };
        if (t.Url.StartsWith("https:", StringComparison.OrdinalIgnoreCase)) j["secure"] = !t.CertError;
        else if (t.Url.StartsWith("http:", StringComparison.OrdinalIgnoreCase)) j["secure"] = false;
        return j;
    }

    // ---------- keys ----------

    static readonly HashSet<string> BrKeys = ["ctrl+t", "ctrl+w", "ctrl+f4", "ctrl+shift+t", "ctrl+l", "alt+d", "f6", "ctrl+tab", "ctrl+shift+tab", "ctrl+pagedown", "ctrl+pageup",
        "ctrl+r", "f5", "ctrl+shift+r", "ctrl+f5", "alt+arrowleft", "alt+arrowright", "alt+home", "ctrl+d", "ctrl+h", "ctrl+j", "ctrl+shift+o", "ctrl+shift+b", "ctrl+p",
        "ctrl++", "ctrl+shift++", "ctrl+-", "ctrl+0", "f12", "ctrl+shift+i", "f11", "ctrl+,", "ctrl+shift+delete",
        "ctrl+1", "ctrl+2", "ctrl+3", "ctrl+4", "ctrl+5", "ctrl+6", "ctrl+7", "ctrl+8", "ctrl+9"];

    static string? BrKeyName(Keys k) => k switch
    {
        >= Keys.A and <= Keys.Z => ((char)('a' + (k - Keys.A))).ToString(),
        >= Keys.D0 and <= Keys.D9 => ((char)('0' + (k - Keys.D0))).ToString(),
        >= Keys.NumPad0 and <= Keys.NumPad9 => ((char)('0' + (k - Keys.NumPad0))).ToString(),
        >= Keys.F1 and <= Keys.F24 => "f" + (k - Keys.F1 + 1),
        Keys.Oemplus or Keys.Add => "+",
        Keys.OemMinus or Keys.Subtract => "-",
        Keys.Oemcomma => ",",
        Keys.Left => "arrowleft",
        Keys.Right => "arrowright",
        Keys.Up => "arrowup",
        Keys.Down => "arrowdown",
        Keys.Tab => "tab",
        Keys.PageUp => "pageup",
        Keys.PageDown => "pagedown",
        Keys.Home => "home",
        Keys.Delete => "delete",
        _ => null,
    };

    /// <summary>The browser's own shortcuts, pressed inside a tab, go to the page, which handles them the same way
    /// as when the column has the keyboard. Everything else (Ctrl+F, copy, paste) stays with the web page.</summary>
    DateTime brEscAt;

    void BrLeaveKey(string run)
    {
        BeginInvoke(() =>
        {
            if (run != "back") web?.Focus(); // the keyboard goes back to skyvaint
            Send(new JsonObject { ["type"] = "webKey", ["run"] = run });
        });
    }

    void BrKey(KeyEventArgs e)
    {
        // Escape is the web page's own (it closes a menu, or a full screen video). Twice in a row leaves the Browser.
        if (e.KeyCode == Keys.Escape && e.Modifiers == Keys.None)
        {
            bool twice = (DateTime.Now - brEscAt).TotalMilliseconds < 600;
            brEscAt = twice ? DateTime.MinValue : DateTime.Now;
            if (twice) { e.Handled = true; BrLeaveKey("home"); }
            return;
        }
        if (BrKeyName(e.KeyCode) is not { } name) return;
        string k = (e.Control ? "ctrl+" : "") + (e.Alt ? "alt+" : "") + (e.Shift ? "shift+" : "") + name;
        // Your keys for getting out (Settings, Keys) work inside a web page too.
        foreach (var (id, std) in new[] { ("back", "F7"), ("home", "F9"), ("hide", "F10"), ("quit", "Ctrl+Q") })
            if ((config?["skyvaint"]?["keys"]?[id]?.ToString() ?? std).Equals(k, StringComparison.OrdinalIgnoreCase))
            {
                e.Handled = true;
                e.SuppressKeyPress = true;
                BrLeaveKey(id);
                return;
            }
        if (!BrKeys.Contains(k)) return;
        e.Handled = true;
        e.SuppressKeyPress = true;
        Send(new JsonObject { ["type"] = "webKey", ["key"] = k });
    }

    // ---------- zoom ----------

    double BrZoomFor(string url) => brZoom.TryGetValue(BrHost(url), out var z) ? z : Math.Clamp(BrNum("scale", 1), 0.25, 5);

    void BrSetZoom(BrTab t, double z, bool remember)
    {
        t.Zoom = z;
        if (remember && BrHost(t.Url) is { Length: > 0 } host)
        {
            if (Math.Abs(z - Math.Clamp(BrNum("scale", 1), 0.25, 5)) < 0.005) brZoom.Remove(host); else brZoom[host] = z;
            // Every open tab of the same site follows.
            foreach (var o in brTabs.Where(o => o != t && BrHost(o.Url) == host)) BrSetZoom(o, z, false);
        }
        try { if (t.View != null && BrCore(t) != null && Math.Abs(t.View.ZoomFactor - z) > 0.005) t.View.ZoomFactor = z; } catch { }
    }

    // ---------- permission questions ----------

    static string? BrKind(CoreWebView2PermissionKind k) => k switch
    {
        CoreWebView2PermissionKind.Microphone => "microphone",
        CoreWebView2PermissionKind.Camera => "camera",
        CoreWebView2PermissionKind.Geolocation => "location",
        CoreWebView2PermissionKind.Notifications => "notifications",
        CoreWebView2PermissionKind.OtherSensors => "sensors",
        CoreWebView2PermissionKind.ClipboardRead => "clipboard",
        CoreWebView2PermissionKind.MultipleAutomaticDownloads => "downloads",
        CoreWebView2PermissionKind.MidiSystemExclusiveMessages => "midi",
        CoreWebView2PermissionKind.WindowManagement => "window",
        CoreWebView2PermissionKind.LocalFonts => "fonts",
        CoreWebView2PermissionKind.FileReadWrite => "files",
        _ => null,
    };

    static CoreWebView2PermissionKind? BrKindOf(string k) => k switch
    {
        "microphone" => CoreWebView2PermissionKind.Microphone,
        "camera" => CoreWebView2PermissionKind.Camera,
        "location" => CoreWebView2PermissionKind.Geolocation,
        "notifications" => CoreWebView2PermissionKind.Notifications,
        "sensors" => CoreWebView2PermissionKind.OtherSensors,
        "clipboard" => CoreWebView2PermissionKind.ClipboardRead,
        "downloads" => CoreWebView2PermissionKind.MultipleAutomaticDownloads,
        "midi" => CoreWebView2PermissionKind.MidiSystemExclusiveMessages,
        "window" => CoreWebView2PermissionKind.WindowManagement,
        "fonts" => CoreWebView2PermissionKind.LocalFonts,
        "files" => CoreWebView2PermissionKind.FileReadWrite,
        _ => null,
    };

    void BrPermission(BrTab t, CoreWebView2PermissionRequestedEventArgs e)
    {
        if (e.PermissionKind == CoreWebView2PermissionKind.Autoplay)
        {
            e.State = BrBool("autoplay", true) ? CoreWebView2PermissionState.Allow : CoreWebView2PermissionState.Deny;
            return;
        }
        if (BrKind(e.PermissionKind) is not { } kind) return; // the engine's own answer
        string id = "q" + (++brAskSeq);
        brAsks[id] = new BrAsk { Tab = t.Id, Permission = e, Deferral = e.GetDeferral() };
        Send(new JsonObject { ["type"] = "webAsk", ["id"] = id, ["origin"] = e.Uri, ["kind"] = kind, ["what"] = "" });
    }

    static readonly HashSet<string> BrBadSchemes = new(StringComparer.OrdinalIgnoreCase) { "file", "javascript", "vbscript", "ms-msdt", "search-ms", "search", "ms-officecmd", "shell", "ms-appinstaller", "res", "hcp" };

    void BrExternal(BrTab t, CoreWebView2LaunchingExternalUriSchemeEventArgs e)
    {
        // A link that opens a program (roblox-player:, mailto:, steam:). The shell asks, and starts it itself.
        string scheme = e.Uri.Split(':')[0];
        e.Cancel = true;
        if (BrBadSchemes.Contains(scheme)) return;
        string id = "q" + (++brAskSeq);
        brAsks[id] = new BrAsk { Tab = t.Id, External = e, Deferral = e.GetDeferral() };
        Send(new JsonObject { ["type"] = "webAsk", ["id"] = id, ["origin"] = e.InitiatingOrigin is { Length: > 0 } o ? o : t.Url, ["kind"] = "external", ["what"] = scheme });
    }

    void BrAnswer(string id, bool allow, bool keep)
    {
        if (!brAsks.Remove(id, out var a)) return;
        try
        {
            if (a.Permission != null)
            {
                a.Permission.SavesInProfile = keep;
                a.Permission.State = allow ? CoreWebView2PermissionState.Allow : CoreWebView2PermissionState.Deny;
            }
            else if (a.External != null && allow)
            {
                var uri = a.External.Uri;
                _ = Task.Run(() => { try { Process.Start(new ProcessStartInfo(uri) { UseShellExecute = true })?.Dispose(); } catch (Exception ex) { StartupGuard.Log("Browser: open " + uri.Split(':')[0], ex); } });
            }
        }
        catch { }
        try { a.Deferral?.Complete(); } catch { }
    }

    void BrDropAsks(string tab)
    {
        foreach (var (id, a) in brAsks.Where(x => x.Value.Tab == tab).ToList())
        {
            brAsks.Remove(id);
            try { a.Deferral?.Complete(); } catch { }
            Send(new JsonObject { ["type"] = "webAskGone", ["id"] = id });
        }
    }

    async Task<JsonArray> BrSitePermissions(string url)
    {
        var list = new JsonArray();
        string origin = BrOrigin(url);
        await BrWithCore(async core =>
        {
            foreach (var p in await core.Profile.GetNonDefaultPermissionSettingsAsync())
                if (BrOrigin(p.PermissionOrigin) == origin && BrKind(p.PermissionKind) is { } kind)
                    list.Add(new JsonObject { ["kind"] = kind, ["allow"] = p.PermissionState == CoreWebView2PermissionState.Allow });
        });
        return list;
    }

    Task BrSiteReset(string url, string kind) => BrKindOf(kind) is { } k
        ? BrWithCore(core => core.Profile.SetPermissionStateAsync(k, BrOrigin(url), CoreWebView2PermissionState.Default))
        : Task.CompletedTask;

    async Task BrSiteClear(string url)
    {
        string origin = BrOrigin(url);
        if (origin == "") return;
        await BrWithCore(async core =>
        {
            await core.CallDevToolsProtocolMethodAsync("Storage.clearDataForOrigin", new JsonObject { ["origin"] = origin, ["storageTypes"] = "all" }.ToJsonString());
            foreach (var c in await core.CookieManager.GetCookiesAsync(origin)) core.CookieManager.DeleteCookie(c);
        });
        Send(new JsonObject { ["type"] = "notice", ["ok"] = true, ["text"] = $"{BrHost(url)} keeps nothing now" });
    }

    /// <summary>Runs something on a view in the "web" profile: an open tab's, or a hidden one made for it.</summary>
    async Task BrWithCore(Func<CoreWebView2, Task> run)
    {
        if (brTabs.Select(BrCore).FirstOrDefault(c => c != null) is { } any) { try { await run(any); } catch (Exception ex) { StartupGuard.Log("Browser", ex); } return; }
        var env = mainEnv ?? brEnv;
        if (env == null) return;
        var v = new WebView2 { Location = new Point(-32000, -32000), Size = new Size(200, 200) };
        Controls.Add(v);
        try
        {
            var options = env.CreateCoreWebView2ControllerOptions();
            options.ProfileName = "web";
            await v.EnsureCoreWebView2Async(env, options);
            v.CoreWebView2.Settings.IsWebMessageEnabled = false;
            await run(v.CoreWebView2);
        }
        catch (Exception ex) { StartupGuard.Log("Browser", ex); }
        finally { try { Controls.Remove(v); v.Dispose(); } catch { } }
    }

    // ---------- page tools ----------

    async Task BrPip(CoreWebView2 core)
    {
        const string script = "(async()=>{if(document.pictureInPictureElement){await document.exitPictureInPicture();return 'off'}const v=[...document.querySelectorAll('video')].filter(v=>v.readyState>0).sort((a,b)=>b.clientWidth*b.clientHeight-a.clientWidth*a.clientHeight)[0];if(!v)return 'none';v.disablePictureInPicture=false;await v.requestPictureInPicture();return 'on'})()";
        try
        {
            var r = await core.CallDevToolsProtocolMethodAsync("Runtime.evaluate", new JsonObject { ["expression"] = script, ["awaitPromise"] = true, ["userGesture"] = true, ["returnByValue"] = true }.ToJsonString());
            if (r.Contains("\"none\"")) Send(new JsonObject { ["type"] = "notice", ["ok"] = false, ["text"] = "There is no video on this page that can play in a small window" });
        }
        catch (Exception ex) { StartupGuard.Log("Browser pip", ex); }
    }

    async Task BrShot(BrTab t, CoreWebView2 core)
    {
        try
        {
            byte[] png;
            try
            {
                // The whole page, not only what is on screen, up to 16000 pixels long.
                var metrics = JsonNode.Parse(await core.CallDevToolsProtocolMethodAsync("Page.getLayoutMetrics", "{}"));
                var size = metrics?["cssContentSize"] ?? metrics?["contentSize"];
                double w = size?["width"]?.GetValue<double>() ?? 0, h = Math.Min(16000, size?["height"]?.GetValue<double>() ?? 0);
                var shot = JsonNode.Parse(await core.CallDevToolsProtocolMethodAsync("Page.captureScreenshot", new JsonObject
                {
                    ["format"] = "png",
                    ["captureBeyondViewport"] = true,
                    ["clip"] = new JsonObject { ["x"] = 0, ["y"] = 0, ["width"] = w, ["height"] = h, ["scale"] = 1 },
                }.ToJsonString()));
                png = Convert.FromBase64String(shot?["data"]?.ToString() ?? "");
                if (w <= 0 || h <= 0 || png.Length == 0) throw new Exception("empty");
            }
            catch
            {
                using var ms = new MemoryStream();
                await core.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, ms);
                png = ms.ToArray();
            }
            var dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyPictures), "Skyvaint");
            Directory.CreateDirectory(dir);
            var name = BrSafeName((BrHost(t.Url) is { Length: > 0 } h0 ? h0 : "page") + " " + DateTime.Now.ToString("yyyy-MM-dd HH.mm.ss")) + ".png";
            var path = BrUnique(Path.Combine(dir, name));
            await File.WriteAllBytesAsync(path, png);
            brDownloads.Add(new BrDownload { Id = "d" + (++brSeq), Name = Path.GetFileName(path), Path = path, Url = t.Url, State = "done", Done = png.Length, Total = png.Length });
            BrDlSoon();
            BrSaveSoon();
            Send(new JsonObject { ["type"] = "notice", ["ok"] = true, ["text"] = "Saved in Pictures, skyvaint" });
        }
        catch (Exception ex)
        {
            StartupGuard.Log("Browser picture", ex);
            Send(new JsonObject { ["type"] = "notice", ["ok"] = false, ["text"] = "The picture was not made: " + ex.Message });
        }
    }

    // ---------- downloads ----------

    void BrDownloadStarting(BrTab t, CoreWebView2DownloadStartingEventArgs e)
    {
        e.Handled = true; // the engine's own download pop-up stays closed: the column shows them
        string folder = BrDownloadFolder();
        string name = Path.GetFileName(e.ResultFilePath);
        if (string.IsNullOrWhiteSpace(name)) name = "download";
        if (BrBool("askWhere", false))
        {
            var deferral = e.GetDeferral();
            BeginInvoke(() =>
            {
                try
                {
                    using var dlg = new SaveFileDialog { FileName = name, InitialDirectory = folder, OverwritePrompt = true, Title = "Save the download" };
                    if (dlg.ShowDialog(this) == DialogResult.OK) { e.ResultFilePath = dlg.FileName; BrTrack(t, e.DownloadOperation, dlg.FileName); }
                    else e.Cancel = true;
                }
                catch (Exception ex) { StartupGuard.Log("Browser download", ex); e.Cancel = true; }
                finally { deferral.Complete(); }
            });
            return;
        }
        var path = BrUnique(Path.Combine(folder, name));
        e.ResultFilePath = path;
        BrTrack(t, e.DownloadOperation, path);
    }

    void BrTrack(BrTab t, CoreWebView2DownloadOperation op, string path)
    {
        var d = new BrDownload { Id = "d" + (++brSeq), Op = op, Path = path, Name = Path.GetFileName(path), Url = op.Uri, Tab = t.Id, Total = (long)(op.TotalBytesToReceive ?? 0) };
        brDownloads.Add(d);
        op.BytesReceivedChanged += (_, _) =>
        {
            d.Done = op.BytesReceived;
            d.Total = (long)(op.TotalBytesToReceive ?? 0);
            var now = DateTime.Now;
            double secs = (now - d.LastAt).TotalSeconds;
            if (secs >= 0.5) { d.Speed = Math.Max(0, (d.Done - d.LastBytes) / secs); d.LastBytes = d.Done; d.LastAt = now; }
            BrDlSoon();
        };
        op.StateChanged += (_, _) =>
        {
            try
            {
                d.Path = op.ResultFilePath;
                d.Name = Path.GetFileName(d.Path);
                switch (op.State)
                {
                    case CoreWebView2DownloadState.Completed: d.State = "done"; d.Done = op.BytesReceived; d.Op = null; break;
                    case CoreWebView2DownloadState.Interrupted:
                        var why = op.InterruptReason;
                        if (d.Paused || why == CoreWebView2DownloadInterruptReason.UserPaused) { d.State = "paused"; break; }
                        d.State = "failed";
                        d.Why = why switch
                        {
                            CoreWebView2DownloadInterruptReason.UserCanceled => "Cancelled",
                            CoreWebView2DownloadInterruptReason.FileNoSpace => "The disk is full",
                            CoreWebView2DownloadInterruptReason.FileAccessDenied => "That folder cannot be written to",
                            CoreWebView2DownloadInterruptReason.FileBlockedByPolicy or CoreWebView2DownloadInterruptReason.FileMalicious or CoreWebView2DownloadInterruptReason.FileSecurityCheckFailed => "Blocked by Windows",
                            CoreWebView2DownloadInterruptReason.NetworkDisconnected or CoreWebView2DownloadInterruptReason.NetworkFailed or CoreWebView2DownloadInterruptReason.NetworkTimeout => "The connection was lost",
                            _ => "Stopped: " + why,
                        };
                        if (!op.CanResume) d.Op = null;
                        break;
                    default: d.State = d.Paused ? "paused" : "running"; break;
                }
            }
            catch { }
            BrDlSoon();
            BrSaveSoon();
        };
        BrDlSoon();
    }

    void BrDlSoon()
    {
        if (brDlQueued || !IsHandleCreated) return;
        brDlQueued = true;
        // At most four times a second while files arrive.
        _ = Task.Delay(250).ContinueWith(_ => { if (!IsDisposed && !quitting) BeginInvoke(() => { brDlQueued = false; Send(new JsonObject { ["type"] = "webDownloads", ["items"] = BrDlItems() }); }); });
    }

    JsonArray BrDlItems() => new(brDownloads.AsEnumerable().Reverse().Take(100).Select(d => (JsonNode)BrDlJson(d)).ToArray());

    static JsonObject BrDlJson(BrDownload d) => new()
    {
        ["id"] = d.Id, ["name"] = d.Name, ["path"] = d.Path, ["url"] = d.Url, ["state"] = d.State,
        ["done"] = d.Done, ["total"] = d.Total, ["speed"] = d.State == "running" ? Math.Round(d.Speed) : 0, ["why"] = d.Why,
    };

    void BrDownloadAct(string act, string id)
    {
        var d = brDownloads.Find(x => x.Id == id);
        try
        {
            switch (act)
            {
                case "open":
                    if (d != null && File.Exists(d.Path)) Process.Start(new ProcessStartInfo(d.Path) { UseShellExecute = true })?.Dispose();
                    break;
                case "show":
                    if (d != null && File.Exists(d.Path)) Process.Start("explorer.exe", $"/select,\"{d.Path}\"")?.Dispose();
                    else if (d != null && Path.GetDirectoryName(d.Path) is { } dir && Directory.Exists(dir)) Process.Start("explorer.exe", $"\"{dir}\"")?.Dispose();
                    break;
                case "folder":
                    Process.Start("explorer.exe", $"\"{BrDownloadFolder()}\"")?.Dispose();
                    break;
                case "pause":
                    if (d?.Op != null) { d.Paused = true; d.Op.Pause(); d.State = "paused"; }
                    break;
                case "resume":
                    if (d?.Op != null && d.Op.CanResume) { d.Paused = false; d.Op.Resume(); d.State = "running"; d.LastAt = DateTime.Now; d.LastBytes = d.Done; }
                    break;
                case "cancel":
                    if (d?.Op != null) { d.Paused = false; d.Op.Cancel(); }
                    if (d != null) { d.State = "failed"; d.Why = "Cancelled"; }
                    break;
                case "remove":
                    if (d != null && d.State is not ("running" or "paused")) brDownloads.Remove(d);
                    break;
                case "clear":
                    brDownloads.RemoveAll(x => x.State is "done" or "failed");
                    break;
            }
        }
        catch (Exception ex) { StartupGuard.Log("Browser download " + act, ex); }
        BrDlSoon();
        BrSaveSoon();
    }

    // ---------- clearing ----------

    async Task BrClear(double since, bool history, bool cache, bool cookies, bool downloads)
    {
        long fromMs = since > 0 ? DateTimeOffset.Now.ToUnixTimeMilliseconds() - (long)(since * 1000) : 0;
        if (history)
            await Task.Run(() => BrHist(db =>
            {
                if (fromMs == 0) { BrExec(db, "DELETE FROM visits"); BrExec(db, "DELETE FROM pages"); }
                else
                {
                    BrExec(db, "DELETE FROM visits WHERE at >= $f", ("$f", fromMs));
                    BrExec(db, "DELETE FROM pages WHERE last >= $f AND url NOT IN (SELECT url FROM visits)", ("$f", fromMs));
                    BrExec(db, "UPDATE pages SET last = (SELECT MAX(at) FROM visits WHERE visits.url = pages.url) WHERE last >= $f", ("$f", fromMs));
                }
            }));
        if (downloads) brDownloads.RemoveAll(x => x.State is "done" or "failed");
        var kinds = (CoreWebView2BrowsingDataKinds)0;
        if (cache) kinds |= CoreWebView2BrowsingDataKinds.DiskCache | CoreWebView2BrowsingDataKinds.CacheStorage;
        if (cookies) kinds |= CoreWebView2BrowsingDataKinds.AllSite;
        if (history) kinds |= CoreWebView2BrowsingDataKinds.BrowsingHistory;
        if (downloads) kinds |= CoreWebView2BrowsingDataKinds.DownloadHistory;
        if (kinds != 0)
            await BrWithCore(core => fromMs > 0
                ? core.Profile.ClearBrowsingDataAsync(kinds, DateTimeOffset.FromUnixTimeMilliseconds(fromMs).UtcDateTime, DateTime.UtcNow.AddMinutes(1))
                : core.Profile.ClearBrowsingDataAsync(kinds));
        BrPush();
        BrSaveSoon();
    }

    // ---------- history (data\history.db) ----------

    static void BrHist(Action<SqliteConnection> run)
    {
        lock (brHistGate)
        {
            try
            {
                using var db = new SqliteConnection(new SqliteConnectionStringBuilder { DataSource = HistoryDb, Pooling = false }.ToString());
                db.Open();
                if (!brHistReady)
                {
                    BrExec(db, "PRAGMA journal_mode=WAL");
                    BrExec(db, "CREATE TABLE IF NOT EXISTS visits(id INTEGER PRIMARY KEY, url TEXT NOT NULL, title TEXT, at INTEGER NOT NULL)");
                    BrExec(db, "CREATE INDEX IF NOT EXISTS visits_at ON visits(at)");
                    BrExec(db, "CREATE INDEX IF NOT EXISTS visits_url ON visits(url)");
                    BrExec(db, "CREATE TABLE IF NOT EXISTS pages(url TEXT PRIMARY KEY, title TEXT, n INTEGER NOT NULL DEFAULT 0, last INTEGER NOT NULL DEFAULT 0)");
                    // A year and a half is kept.
                    BrExec(db, "DELETE FROM visits WHERE at < $old", ("$old", DateTimeOffset.Now.AddDays(-550).ToUnixTimeMilliseconds()));
                    brHistReady = true;
                }
                run(db);
            }
            catch (Exception ex) { StartupGuard.Log("Browser history", ex); }
        }
    }

    static int BrExec(SqliteConnection db, string sql, params (string, object)[] args)
    {
        using var cmd = db.CreateCommand();
        cmd.CommandText = sql;
        foreach (var (k, v) in args) cmd.Parameters.AddWithValue(k, v);
        return cmd.ExecuteNonQuery();
    }

    void BrNoteVisit(string url, string title)
    {
        if (!url.StartsWith("http", StringComparison.OrdinalIgnoreCase)) return;
        if (url == brLastVisit && (DateTime.Now - brLastVisitAt).TotalSeconds < 20) return;
        brLastVisit = url;
        brLastVisitAt = DateTime.Now;
        long at = DateTimeOffset.Now.ToUnixTimeMilliseconds();
        _ = Task.Run(() => BrHist(db =>
        {
            BrExec(db, "INSERT INTO visits(url, title, at) VALUES($u, $t, $a)", ("$u", url), ("$t", title ?? ""), ("$a", at));
            BrExec(db, "INSERT INTO pages(url, title, n, last) VALUES($u, $t, 1, $a) ON CONFLICT(url) DO UPDATE SET n = n + 1, last = $a, title = CASE WHEN $t <> '' THEN $t ELSE title END", ("$u", url), ("$t", title ?? ""), ("$a", at));
        }));
    }

    static void BrNoteTitle(string url, string title)
    {
        if (!url.StartsWith("http", StringComparison.OrdinalIgnoreCase) || string.IsNullOrEmpty(title)) return;
        _ = Task.Run(() => BrHist(db =>
        {
            BrExec(db, "UPDATE visits SET title = $t WHERE id = (SELECT MAX(id) FROM visits WHERE url = $u)", ("$u", url), ("$t", title));
            BrExec(db, "UPDATE pages SET title = $t WHERE url = $u", ("$u", url), ("$t", title));
        }));
    }

    static JsonArray BrHistory(string q, long before, Dictionary<string, string> icons)
    {
        var items = new JsonArray();
        BrHist(db =>
        {
            using var cmd = db.CreateCommand();
            cmd.CommandText = "SELECT url, title, at FROM visits WHERE ($b = 0 OR at < $b) AND ($q = '' OR url LIKE $l OR title LIKE $l) ORDER BY at DESC LIMIT 100";
            cmd.Parameters.AddWithValue("$b", before);
            cmd.Parameters.AddWithValue("$q", q);
            cmd.Parameters.AddWithValue("$l", "%" + q + "%");
            using var r = cmd.ExecuteReader();
            while (r.Read())
            {
                var url = r.GetString(0);
                var j = new JsonObject { ["url"] = url, ["title"] = r.IsDBNull(1) ? "" : r.GetString(1), ["at"] = r.GetInt64(2) };
                if (icons.TryGetValue(BrHost(url), out var ic)) j["icon"] = ic;
                items.Add(j);
            }
        });
        return items;
    }

    /// <summary>Pages from the history and bookmarks that match what is typed; with nothing typed, the most visited.</summary>
    static JsonArray BrLocalSuggest(string q, List<(string url, string title)> marks, Dictionary<string, string> icons)
    {
        q = q.Trim();
        string ql = q.ToLowerInvariant();
        var found = new Dictionary<string, (string title, long n, double score)>();
        BrHist(db =>
        {
            using var cmd = db.CreateCommand();
            cmd.CommandText = q == ""
                ? "SELECT url, title, n FROM pages WHERE url LIKE 'http%' ORDER BY n DESC, last DESC LIMIT 12"
                : "SELECT url, title, n FROM pages WHERE url LIKE $l OR title LIKE $l ORDER BY n DESC, last DESC LIMIT 60";
            cmd.Parameters.AddWithValue("$l", "%" + q + "%");
            using var r = cmd.ExecuteReader();
            while (r.Read())
            {
                var url = r.GetString(0);
                long n = r.GetInt64(2);
                found[url] = (r.IsDBNull(1) ? "" : r.GetString(1), n, n + (ql != "" && BrHost(url).StartsWith(ql) ? 100000 : 0) + (ql != "" && BrHost(url).StartsWith(ql) && new Uri(url).AbsolutePath.Length <= 1 ? 50000 : 0));
            }
        });
        if (q != "")
            foreach (var (url, title) in marks)
                if ((url + " " + title).Contains(q, StringComparison.OrdinalIgnoreCase))
                {
                    var had = found.GetValueOrDefault(url);
                    found[url] = (title, had.n, had.score + 500 + (BrHost(url).StartsWith(ql) ? 100000 : 0));
                }
        var items = new JsonArray();
        foreach (var (url, v) in found.OrderByDescending(x => x.Value.score).Take(8))
        {
            var j = new JsonObject { ["url"] = url, ["title"] = v.title, ["n"] = v.n };
            if (icons.TryGetValue(BrHost(url), out var ic)) j["icon"] = ic;
            items.Add(j);
        }
        return items;
    }

    /// <summary>Ideas from the chosen search engine's public suggestion address, only when the setting allows it.</summary>
    static async Task<JsonArray> BrWords(string engine, string q)
    {
        string e = Uri.EscapeDataString(q.Trim());
        string? url = engine switch
        {
            "google" => $"https://suggestqueries.google.com/complete/search?client=firefox&q={e}",
            "duckduckgo" => $"https://duckduckgo.com/ac/?q={e}&type=list",
            "bing" => $"https://api.bing.com/osjson.aspx?query={e}",
            "brave" => $"https://search.brave.com/api/suggest?q={e}",
            "ecosia" => $"https://ac.ecosia.org/autocomplete?q={e}&type=list",
            _ => null,
        };
        var words = new JsonArray();
        if (url == null) return words;
        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(2));
        var bytes = await BrHttp.GetByteArrayAsync(url, cts.Token);
        // Google answers in the page's own code page for some places; the list format is the same everywhere.
        var node = JsonNode.Parse(Encoding.UTF8.GetString(bytes));
        if (node is JsonArray a && a.Count > 1 && a[1] is JsonArray list)
            foreach (var w in list.Take(8)) if (w?.ToString() is { Length: > 0 } s) words.Add(s);
        return words;
    }

    // ---------- icons ----------

    /// <summary>A site's icon as a small PNG data address (32 pixels), or null.</summary>
    static string? BrIconData(Stream s)
    {
        try
        {
            using var ms = new MemoryStream();
            s.CopyTo(ms);
            if (ms.Length == 0) return null;
            ms.Position = 0;
            using var img = Image.FromStream(ms);
            int size = Math.Min(32, Math.Max(img.Width, img.Height));
            using var bmp = new Bitmap(size, size, System.Drawing.Imaging.PixelFormat.Format32bppArgb);
            using (var g = Graphics.FromImage(bmp))
            {
                g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
                g.PixelOffsetMode = System.Drawing.Drawing2D.PixelOffsetMode.HighQuality;
                g.DrawImage(img, new Rectangle(0, 0, size, size));
            }
            using var o = new MemoryStream();
            bmp.Save(o, System.Drawing.Imaging.ImageFormat.Png);
            return "data:image/png;base64," + Convert.ToBase64String(o.ToArray());
        }
        catch { return null; }
    }

    async Task BrIconFor(string url)
    {
        string host = BrHost(url), origin = BrOrigin(url);
        if (host == "" || origin == "") return;
        if (!brIcons.TryGetValue(host, out var icon))
        {
            icon = await Task.Run(async () =>
            {
                try
                {
                    using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(5));
                    var bytes = await BrHttp.GetByteArrayAsync(origin + "/favicon.ico", cts.Token);
                    using var ms = new MemoryStream(bytes);
                    return BrIconData(ms);
                }
                catch { return null; }
            });
            if (icon == null) return;
            brIcons[host] = icon;
            BrSaveSoon();
        }
        Send(new JsonObject { ["type"] = "webIcon", ["url"] = url, ["icon"] = icon });
    }

    // ---------- small things ----------

    static string BrHost(string url)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var u) || u.Host == "") return "";
        var h = u.Host.ToLowerInvariant();
        return h.StartsWith("www.") ? h[4..] : h;
    }

    static string BrOrigin(string url) => Uri.TryCreate(url, UriKind.Absolute, out var u) && u.Host != "" ? u.GetLeftPart(UriPartial.Authority) : "";

    static string BrSafeName(string name) => string.Concat(name.Select(c => Path.GetInvalidFileNameChars().Contains(c) ? '_' : c)).Trim();

    static string BrUnique(string path)
    {
        if (!File.Exists(path)) return path;
        string dir = Path.GetDirectoryName(path) ?? "", stem = Path.GetFileNameWithoutExtension(path), ext = Path.GetExtension(path);
        for (int i = 1; ; i++)
        {
            var p = Path.Combine(dir, $"{stem} ({i}){ext}");
            if (!File.Exists(p)) return p;
        }
    }

    // ---------- bringing things over from another browser ----------

    sealed record BrSource(string Id, string Name, string Kind, string Profile, string Dir, bool Firefox);

    static IEnumerable<BrSource> BrSources()
    {
        string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), roaming = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
        (string kind, string name, string root)[] chromium =
        [
            ("operagx", "Opera GX", Path.Combine(roaming, "Opera Software", "Opera GX Stable")),
            ("opera", "Opera", Path.Combine(roaming, "Opera Software", "Opera Stable")),
            ("chrome", "Chrome", Path.Combine(local, "Google", "Chrome", "User Data")),
            ("edge", "Edge", Path.Combine(local, "Microsoft", "Edge", "User Data")),
            ("brave", "Brave", Path.Combine(local, "BraveSoftware", "Brave-Browser", "User Data")),
            ("vivaldi", "Vivaldi", Path.Combine(local, "Vivaldi", "User Data")),
            ("chromium", "Chromium", Path.Combine(local, "Chromium", "User Data")),
        ];
        foreach (var (kind, name, root) in chromium)
        {
            if (!Directory.Exists(root)) continue;
            JsonNode? names = null;
            try { names = JsonNode.Parse(File.ReadAllText(Path.Combine(root, "Local State")))?["profile"]?["info_cache"]; } catch { }
            var dirs = new List<string>();
            if (File.Exists(Path.Combine(root, "Bookmarks")) || File.Exists(Path.Combine(root, "History"))) dirs.Add(root);
            try
            {
                foreach (var d in Directory.GetDirectories(root))
                {
                    var n = Path.GetFileName(d);
                    if ((n == "Default" || n.StartsWith("Profile ")) && (File.Exists(Path.Combine(d, "Bookmarks")) || File.Exists(Path.Combine(d, "History")))) dirs.Add(d);
                }
            }
            catch { }
            foreach (var d in dirs)
            {
                var folder = d == root ? "" : Path.GetFileName(d);
                var profile = names?[folder == "" ? "Default" : folder]?["name"]?.ToString() is { Length: > 0 } pn ? pn : folder == "" ? "Default" : folder;
                yield return new BrSource(kind + "|" + folder, name, kind, profile, d, false);
            }
        }
        var ff = Path.Combine(roaming, "Mozilla", "Firefox", "Profiles");
        if (Directory.Exists(ff))
        {
            string[] dirs = [];
            try { dirs = Directory.GetDirectories(ff); } catch { }
            foreach (var d in dirs.Where(d => File.Exists(Path.Combine(d, "places.sqlite"))))
            {
                var n = Path.GetFileName(d);
                yield return new BrSource("firefox|" + n, "Firefox", "firefox", n.Contains('.') ? n[(n.IndexOf('.') + 1)..] : n, d, true);
            }
        }
    }

    /// <summary>A copy of a file another program may hold open (its browser is running), in data\temp.</summary>
    static string? BrCopyShared(string src)
    {
        if (!File.Exists(src)) return null;
        var dst = Path.Combine(DataSafety.Temp, "import-" + Guid.NewGuid().ToString("N") + Path.GetExtension(src));
        try
        {
            using (var i = new FileStream(src, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
            using (var o = File.Create(dst)) i.CopyTo(o);
            // Firefox keeps recent changes beside the file until it closes.
            if (File.Exists(src + "-wal"))
            {
                using var i = new FileStream(src + "-wal", FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
                using var o = File.Create(dst + "-wal");
                i.CopyTo(o);
            }
            return dst;
        }
        catch { BrDropCopy(dst); return null; }
    }

    static void BrDropCopy(string? path)
    {
        if (path == null) return;
        foreach (var p in new[] { path, path + "-wal", path + "-shm", path + "-journal" }) try { if (File.Exists(p)) File.Delete(p); } catch { }
    }

    static T BrReadDb<T>(string file, Func<SqliteConnection, T> read, T fallback)
    {
        var copy = BrCopyShared(file);
        if (copy == null) return fallback;
        try
        {
            using var db = new SqliteConnection(new SqliteConnectionStringBuilder { DataSource = copy, Pooling = false }.ToString());
            db.Open();
            return read(db);
        }
        catch { return fallback; }
        finally { SqliteConnection.ClearAllPools(); BrDropCopy(copy); }
    }

    static long BrScalar(SqliteConnection db, string sql) { using var c = db.CreateCommand(); c.CommandText = sql; return Convert.ToInt64(c.ExecuteScalar() ?? 0); }

    static List<(string url, string title, string folder)> BrChromiumBookmarks(BrSource s)
    {
        var list = new List<(string, string, string)>();
        try
        {
            var root = JsonNode.Parse(File.ReadAllText(Path.Combine(s.Dir, "Bookmarks")))?["roots"] as JsonObject;
            bool bar = false; // what lies on the other browser's bar lies loose on this one
            void Walk(JsonNode? n, List<string> path, bool top)
            {
                if (n is not JsonObject o || list.Count >= 5000) return;
                var type = o["type"]?.ToString();
                if (type == "url")
                {
                    var url = o["url"]?.ToString() ?? "";
                    if (url.StartsWith("http", StringComparison.OrdinalIgnoreCase)) list.Add((url, o["name"]?.ToString() ?? "", string.Join(" / ", bar ? path : path.Prepend(s.Name))));
                    return;
                }
                if (type == "folder" || o["children"] is JsonArray)
                {
                    var name = o["name"]?.ToString() ?? "";
                    if (name.Equals("Trash", StringComparison.OrdinalIgnoreCase)) return;
                    var next = top || name == "" ? path : [.. path, name];
                    foreach (var c in (o["children"] as JsonArray) ?? []) Walk(c, next, false);
                    return;
                }
                // Opera keeps more roots inside one (speed dial, unsorted, trash).
                foreach (var (k, v) in o) if (!k.Contains("trash", StringComparison.OrdinalIgnoreCase)) Walk(v, path, true);
            }
            if (root != null) foreach (var (k, v) in root) if (k is not ("sync_transaction_version")) { bar = k == "bookmark_bar"; Walk(v, [], true); }
        }
        catch { }
        return list;
    }

    static List<(string url, string title, string folder)> BrFirefoxBookmarks(BrSource s) => BrReadDb(Path.Combine(s.Dir, "places.sqlite"), db =>
    {
        var list = new List<(string, string, string)>();
        using var c = db.CreateCommand();
        c.CommandText = "SELECT p.url, COALESCE(b.title, p.title, ''), COALESCE(f.title, '') FROM moz_bookmarks b JOIN moz_places p ON b.fk = p.id LEFT JOIN moz_bookmarks f ON b.parent = f.id WHERE b.type = 1 AND p.url LIKE 'http%' LIMIT 5000";
        using var r = c.ExecuteReader();
        while (r.Read())
        {
            var folder = r.GetString(2);
            list.Add((r.GetString(0), r.GetString(1), folder == "toolbar" ? "" : folder is "" or "menu" or "unfiled" or "mobile" ? "Firefox" : "Firefox / " + folder));
        }
        return list;
    }, new List<(string, string, string)>());

    /// <summary>Every page of the other browser's history, newest first, at most 50,000.</summary>
    static List<(string url, string title, long n, long at)> BrForeignHistory(BrSource s, bool countOnly, out long count)
    {
        long total = -1;
        var list = BrReadDb(Path.Combine(s.Dir, s.Firefox ? "places.sqlite" : "History"), db =>
        {
            var l = new List<(string, string, long, long)>();
            string where = s.Firefox ? "FROM moz_places WHERE last_visit_date IS NOT NULL AND hidden = 0 AND url LIKE 'http%'" : "FROM urls WHERE hidden = 0 AND url LIKE 'http%'";
            total = BrScalar(db, "SELECT COUNT(*) " + where);
            if (countOnly) return l;
            using var c = db.CreateCommand();
            c.CommandText = s.Firefox
                ? "SELECT url, COALESCE(title, ''), visit_count, last_visit_date / 1000 " + where + " ORDER BY last_visit_date DESC LIMIT 50000"
                : "SELECT url, COALESCE(title, ''), visit_count, last_visit_time / 1000 - 11644473600000 " + where + " ORDER BY last_visit_time DESC LIMIT 50000";
            using var r = c.ExecuteReader();
            while (r.Read()) l.Add((r.GetString(0), r.GetString(1), r.GetInt64(2), r.GetInt64(3)));
            return l;
        }, new List<(string, string, long, long)>());
        count = total;
        return list;
    }

    /// <summary>The open tabs of a Chromium browser, read from its last session file (SNSS). Firefox: none.</summary>
    static List<(string url, string title)> BrSessionTabs(BrSource s)
    {
        var tabs = new List<(string, string)>();
        if (s.Firefox) return tabs;
        try
        {
            string? file = null;
            var dir = Path.Combine(s.Dir, "Sessions");
            if (Directory.Exists(dir)) file = Directory.GetFiles(dir, "Session_*").OrderByDescending(File.GetLastWriteTimeUtc).FirstOrDefault();
            if (file == null && File.Exists(Path.Combine(s.Dir, "Current Session"))) file = Path.Combine(s.Dir, "Current Session");
            if (file == null) return tabs;
            byte[] b;
            using (var f = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete)) { b = new byte[f.Length]; f.ReadExactly(b); }
            if (b.Length < 8 || Encoding.ASCII.GetString(b, 0, 4) != "SNSS") return tabs;
            int version = BitConverter.ToInt32(b, 4);
            if (version is 2 or 4) return tabs; // encrypted
            var navs = new Dictionary<int, SortedDictionary<int, (string url, string title)>>();
            var selected = new Dictionary<int, int>();
            var window = new Dictionary<int, int>();
            var index = new Dictionary<int, int>();
            var closedTabs = new HashSet<int>();
            var closedWindows = new HashSet<int>();
            int pos = 8;
            while (pos + 2 <= b.Length)
            {
                int size = BitConverter.ToUInt16(b, pos);
                pos += 2;
                if (size == 0 || pos + size > b.Length) break;
                int id = b[pos], p = pos + 1, end = pos + size;
                pos = end;
                int I(int at) => at + 4 <= end ? BitConverter.ToInt32(b, at) : 0;
                switch (id)
                {
                    case 0: window[I(p + 4)] = I(p); break;                 // tab in window: {window, tab}
                    case 2: index[I(p)] = I(p + 4); break;                  // tab's place in its window
                    case 7: selected[I(p)] = I(p + 4); break;               // the page of its history shown
                    case 16: closedTabs.Add(I(p)); break;
                    case 17: closedWindows.Add(I(p)); break;
                    case 5:                                                 // history cut from the back: {tab, count}
                        if (navs.TryGetValue(I(p), out var cut)) foreach (var k in cut.Keys.Where(k => k >= I(p + 4)).ToList()) cut.Remove(k);
                        break;
                    case 6:                                                 // a page of a tab's history (a pickle)
                        {
                            int r = p + 4;
                            int tab = I(r); r += 4;
                            int idx = I(r); r += 4;
                            int ulen = I(r); r += 4;
                            if (ulen < 0 || r + ulen > end) break;
                            var url = Encoding.UTF8.GetString(b, r, ulen); r += (ulen + 3) & ~3;
                            int tlen = I(r); r += 4;
                            var title = tlen > 0 && r + tlen * 2 <= end ? Encoding.Unicode.GetString(b, r, tlen * 2) : "";
                            if (!navs.TryGetValue(tab, out var l)) navs[tab] = l = new();
                            l[idx] = (url, title);
                            break;
                        }
                }
            }
            foreach (var (tab, list) in navs.OrderBy(x => window.GetValueOrDefault(x.Key)).ThenBy(x => index.GetValueOrDefault(x.Key)))
            {
                if (closedTabs.Contains(tab) || (window.TryGetValue(tab, out var w) && closedWindows.Contains(w)) || list.Count == 0) continue;
                var nav = selected.TryGetValue(tab, out var sel) && list.TryGetValue(sel, out var n0) ? n0 : list.Last().Value;
                if (nav.url.StartsWith("http", StringComparison.OrdinalIgnoreCase)) tabs.Add(nav);
            }
        }
        catch { }
        return tabs.Take(100).ToList();
    }

    static (string? search, string? home) BrChromiumPrefs(BrSource s)
    {
        string? search = null, home = null;
        try
        {
            var p = JsonNode.Parse(File.ReadAllText(Path.Combine(s.Dir, "Preferences")));
            var url = p?["default_search_provider_data"]?["template_url_data"]?["url"]?.ToString() ?? "";
            search = url switch
            {
                _ when url.Contains("duckduckgo.") => "duckduckgo",
                _ when url.Contains("bing.") => "bing",
                _ when url.Contains("search.brave.") => "brave",
                _ when url.Contains("startpage.") => "startpage",
                _ when url.Contains("ecosia.") => "ecosia",
                _ when url.Contains("google.") => "google",
                _ => null,
            };
            var h = p?["homepage"]?.ToString() ?? "";
            if (p?["homepage_is_newtabpage"]?.GetValue<bool>() != true && h.StartsWith("http", StringComparison.OrdinalIgnoreCase)) home = h;
        }
        catch { }
        // Nothing chosen there: the browser's own engine.
        search ??= s.Kind switch { "chrome" or "opera" or "operagx" or "chromium" => "google", "edge" => "bing", "brave" => "brave", _ => null };
        return (search, home);
    }

    void WebImport(JsonObject m)
    {
        var reply = BrReply("webImport", m);
        bool Flag(string key) => m[key] is JsonValue v && v.TryGetValue<bool>(out var b) && b;
        switch (m["op"]?.ToString())
        {
            case "cookies":
                _ = WebCookies(m, reply);
                return;

            case "sources":
                _ = Task.Run(() =>
                {
                    var list = new JsonArray();
                    foreach (var s in BrSources())
                    {
                        int marks = s.Firefox ? BrFirefoxBookmarks(s).Count : BrChromiumBookmarks(s).Count;
                        BrForeignHistory(s, true, out long pages);
                        var j = new JsonObject { ["id"] = s.Id, ["name"] = s.Name, ["profile"] = s.Profile, ["cookies"] = s.Firefox, ["bookmarks"] = marks, ["tabs"] = BrSessionTabs(s).Count };
                        // A history that could not be read (the file is locked) has no number rather than a wrong one.
                        if (pages >= 0) j["history"] = pages;
                        list.Add(j);
                    }
                    return list;
                }).ContinueWith(r => BeginInvoke(() =>
                {
                    if (r.Status == TaskStatus.RanToCompletion) reply["sources"] = r.Result;
                    else reply["error"] = "Other browsers could not be looked at: " + r.Exception?.InnerException?.Message;
                    Send(reply);
                }));
                return;

            case "run":
                {
                    var s = BrSources().FirstOrDefault(x => x.Id == m["id"]?.ToString());
                    if (s == null) { reply["error"] = "That browser is not on this PC any more."; Send(reply); return; }
                    bool wantMarks = Flag("bookmarks"), wantHistory = Flag("history"), wantTabs = Flag("tabs"), wantSearch = Flag("search");
                    _ = Task.Run(() =>
                    {
                        var marks = wantMarks ? (s.Firefox ? BrFirefoxBookmarks(s) : BrChromiumBookmarks(s)) : [];
                        long pages = 0;
                        string? why = null;
                        if (wantHistory)
                        {
                            var h = BrForeignHistory(s, false, out long count);
                            if (count < 0) why = $"The history could not be read. Close {s.Name} and try again.";
                            BrHist(db =>
                            {
                                using var tx = db.BeginTransaction();
                                foreach (var (url, title, n, at) in h)
                                {
                                    BrExec(db, "INSERT INTO pages(url, title, n, last) VALUES($u, $t, $n, $a) ON CONFLICT(url) DO UPDATE SET n = n + $n, last = MAX(last, $a), title = CASE WHEN title = '' OR title IS NULL THEN $t ELSE title END", ("$u", url), ("$t", title), ("$n", Math.Max(1, n)), ("$a", at));
                                    BrExec(db, "INSERT INTO visits(url, title, at) SELECT $u, $t, $a WHERE NOT EXISTS (SELECT 1 FROM visits WHERE url = $u AND at = $a)", ("$u", url), ("$t", title), ("$a", at));
                                }
                                tx.Commit();
                            });
                            pages = h.Count;
                        }
                        var tabs = wantTabs ? BrSessionTabs(s) : [];
                        var (search, home) = wantSearch && !s.Firefox ? BrChromiumPrefs(s) : (null, null);
                        return (marks, pages, tabs, search, home, why);
                    }).ContinueWith(r => BeginInvoke(() =>
                    {
                        if (r.Status != TaskStatus.RanToCompletion) { reply["error"] = "Copying stopped: " + r.Exception?.InnerException?.Message; Send(reply); return; }
                        var (marks, pages, tabs, search, home, why) = r.Result;
                        int added = 0;
                        var have = new HashSet<string>(brBookmarks.Select(b => b["url"]?.ToString() ?? ""));
                        foreach (var (url, title, folder) in marks)
                        {
                            if (!have.Add(url)) continue;
                            brBookmarks.Add(new JsonObject { ["id"] = "b" + DateTimeOffset.Now.ToUnixTimeMilliseconds().ToString("x") + (++brSeq), ["title"] = title is { Length: > 0 } ? title : BrHost(url), ["url"] = url, ["folder"] = folder });
                            added++;
                        }
                        foreach (var (url, title) in tabs)
                            brTabs.Add(new BrTab { Id = "w" + (++brSeq), Url = url, Title = title, Zoom = BrZoomFor(url), Icon = brIcons.GetValueOrDefault(BrHost(url)) ?? "" });
                        if (added > 0) reply["bookmarks"] = added;
                        if (pages > 0) reply["history"] = pages;
                        if (tabs.Count > 0) reply["tabs"] = tabs.Count;
                        if (search != null) reply["search"] = search;
                        if (home != null) reply["home"] = home;
                        if (why != null && added == 0 && tabs.Count == 0) reply["error"] = why;
                        else if (why != null) Send(new JsonObject { ["type"] = "notice", ["ok"] = false, ["text"] = why });
                        Send(reply);
                        BrPush();
                        SaveBrowser();
                        if (added > 0) _ = BrTidyMarks(); // their icons
                    }));
                    return;
                }
        }
        reply["error"] = "Unknown request";
        Send(reply);
    }
}
