using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace Skyvaint;

/// <summary>
/// The Friends place. Steam friends are read from the friends page Steam shows for a profile: the public one, or, when
/// the list is private, the one your own sign-in in the Browser sees. Discord is its own web version, shown inside
/// skyvaint and signed in to by you; it sleeps as soon as it is out of sight and is closed for real a little later.
/// (Roblox friends are in MainForm.Social.cs.)
/// </summary>
partial class MainForm
{
    bool OnPeopleMessage(JsonObject m)
    {
        switch (m["type"]?.ToString())
        {
            case "steamFriends": _ = SteamFriends(m); return true;
            case "steamProfile": _ = SteamProfile(m); return true;
            case "robloxProfile": _ = RobloxProfile(m); return true;
            case "robloxMine": _ = RobloxMine(m); return true;
            case "claudeSetup": _ = ClaudeSetup(m); return true;
            case "tryFx": Burst(m); return true;
            case "screenList": Send(new JsonObject { ["type"] = "screenList", ["token"] = m["token"]?.ToString() ?? "", ["n"] = Screen.AllScreens.Length }); return true;
            case "discord": OnDiscordMessage(m); return true;
        }
        return false;
    }

    // ================================================================ Steam

    static readonly HttpClient steamWeb = MakeSteamWeb();
    static HttpClient MakeSteamWeb()
    {
        var h = new HttpClient(new SocketsHttpHandler { AutomaticDecompression = DecompressionMethods.All }) { Timeout = TimeSpan.FromSeconds(20), MaxResponseContentBufferSize = 12_000_000 };
        h.DefaultRequestHeaders.UserAgent.ParseAdd("Mozilla/5.0 (Windows NT 10.0; Win64; x64) skyvaint-utility");
        h.DefaultRequestHeaders.AcceptLanguage.ParseAdd("en");
        return h;
    }

    static readonly Regex steamId = new(@"^7656119\d{10}$");

    static string Plain(string html) => WebUtility.HtmlDecode(Regex.Replace(html, "<[^>]+>", " ")).Replace('\u00a0', ' ').Trim() is var t ? Regex.Replace(t, @"\s+", " ") : "";

    /// <summary>The people on a Steam friends page.</summary>
    static JsonArray SteamPeople(string html)
    {
        var list = new JsonArray();
        foreach (var part in html.Split("friend_block_v2 persona ").Skip(1))
        {
            var id = Regex.Match(part, @"data-steamid=""(\d{17})""").Groups[1].Value;
            if (id == "") continue;
            var state = Regex.Match(part, @"^\s*([\w-]+)").Groups[1].Value;
            var said = Regex.Match(part, @"friend_block_content"">(.*?)<br\s*/?>\s*(.*?)</div>", RegexOptions.Singleline);
            var game = Plain(Regex.Match(part, @"friend_game_link"">(.*?)</span>", RegexOptions.Singleline).Groups[1].Value);
            list.Add(new JsonObject
            {
                ["id"] = id,
                ["name"] = Plain(said.Groups[1].Value),
                ["state"] = state switch { "in-game" => 2, "online" => 1, _ => 0 },
                ["game"] = game,
                ["seen"] = game == "" ? Plain(said.Groups[2].Value) : "",
                ["head"] = Regex.Match(part, @"player_avatar.*?<img src=""(https://[^""]+)""", RegexOptions.Singleline).Groups[1].Value,
            });
        }
        return list;
    }

    async Task SteamFriends(JsonObject m)
    {
        var id = m["id"]?.ToString() ?? "";
        var reply = new JsonObject { ["type"] = "steamFriends", ["token"] = m["token"]?.ToString() ?? "", ["id"] = id };
        try
        {
            if (!steamId.IsMatch(id)) throw new Exception("That is not a Steam account.");
            var url = $"https://steamcommunity.com/profiles/{id}/friends/";
            var html = await steamWeb.GetStringAsync(url);
            var people = SteamPeople(html);
            if (people.Count == 0 && m["signed"]?.GetValue<bool>() == true)
            {
                html = await SteamSignedPage(url);
                people = SteamPeople(html);
                reply["signedIn"] = !html.Contains("g_steamID = false");
            }
            reply["ok"] = true;
            // No people on the page: the list is private, or there really is nobody. Steam says which only with this block.
            reply["hidden"] = people.Count == 0 && (html.Contains("profile_private_info") || !html.Contains("search_results"));
            reply["friends"] = people;
        }
        catch (Exception ex) { reply["ok"] = false; reply["error"] = ex is HttpRequestException or TaskCanceledException ? "Steam did not answer." : ex.Message; StartupGuard.Log("Steam friends: " + ex.Message); }
        Send(reply);
    }

    /// <summary>The same page as the sign-in in skyvaint's own Browser sees it: opened out of sight and closed again.</summary>
    async Task<string> SteamSignedPage(string url)
    {
        var env = mainEnv ?? throw new Exception("The Browser is not ready yet.");
        var v = new WebView2 { Location = new Point(-32000, -32000), Size = new Size(900, 700) };
        Controls.Add(v);
        try
        {
            var options = env.CreateCoreWebView2ControllerOptions();
            options.ProfileName = "web";
            await v.EnsureCoreWebView2Async(env, options);
            v.CoreWebView2.Settings.IsWebMessageEnabled = false;
            v.CoreWebView2.IsMuted = true;
            v.CoreWebView2.NewWindowRequested += (_, e) => e.Handled = true;
            var ready = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            v.CoreWebView2.DOMContentLoaded += (_, _) => ready.TrySetResult();
            v.CoreWebView2.Navigate(url);
            if (await Task.WhenAny(ready.Task, Task.Delay(20000)) != ready.Task) throw new Exception("Steam did not answer.");
            return JsonNode.Parse(await v.CoreWebView2.ExecuteScriptAsync("document.documentElement.outerHTML"))?.ToString() ?? "";
        }
        finally { Controls.Remove(v); v.Dispose(); }
    }

    /// <summary>One person: what Steam's own profile file says, and the way into their game when the page offers one.</summary>
    async Task SteamProfile(JsonObject m)
    {
        var id = m["id"]?.ToString() ?? "";
        var reply = new JsonObject { ["type"] = "steamProfile", ["token"] = m["token"]?.ToString() ?? "", ["id"] = id };
        try
        {
            if (!steamId.IsMatch(id)) throw new Exception("That is not a Steam profile.");
            var url = $"https://steamcommunity.com/profiles/{id}/";
            var xmlTask = steamWeb.GetStringAsync(url + "?xml=1");
            var page = steamWeb.GetStringAsync(url);
            var x = System.Xml.Linq.XDocument.Parse(await xmlTask).Root ?? throw new Exception("Steam did not answer.");
            string At(string name) => x.Element(name)?.Value.Trim() ?? "";
            reply["ok"] = true;
            reply["name"] = At("steamID");
            reply["head"] = At("avatarFull");
            reply["real"] = At("realname");
            reply["about"] = Plain(At("summary").Replace("<br>", "\n"));
            reply["since"] = At("memberSince");
            reply["where"] = At("location");
            reply["hours"] = At("hoursPlayed2Wk");
            reply["says"] = Plain(At("stateMessage"));
            reply["open"] = At("privacyState") == "public";
            reply["vac"] = At("vacBanned") == "1";
            reply["games"] = new JsonArray((x.Element("mostPlayedGames")?.Elements("mostPlayedGame") ?? []).Take(6).Select(g => (JsonNode)new JsonObject
            {
                ["name"] = g.Element("gameName")?.Value ?? "", ["pic"] = g.Element("gameLogo")?.Value ?? "", ["icon"] = g.Element("gameIcon")?.Value ?? "",
                ["app"] = Regex.Match(g.Element("gameLink")?.Value ?? "", @"/app/(\d+)").Groups[1].Value,
                ["hours"] = g.Element("hoursPlayed")?.Value ?? "", ["total"] = g.Element("hoursOnRecord")?.Value ?? "",
            }).ToArray());
            var html = await page;
            if (m["signed"]?.GetValue<bool>() == true) try { html = await SteamSignedPage(url); } catch { }
            reply["join"] = Regex.Match(html, @"steam://(joinlobby/\d+/\d+/\d+|connect/[\d.]+:\d+)").Value;
            reply["level"] = Regex.Match(html, @"friendPlayerLevelNum"">(\d+)<").Groups[1].Value;
        }
        catch (Exception ex) { reply["ok"] = false; reply["error"] = ex is HttpRequestException or TaskCanceledException ? "Steam did not answer." : ex.Message; StartupGuard.Log("Steam profile: " + ex.Message); }
        Send(reply);
    }

    // ================================================================ one person on Roblox

    // Read as one of your accounts, because Roblox shows friends (and badges) more than strangers. Each part on its own:
    // what a person keeps private is simply missing.
    const string PersonScript = """
(async () => {
  const post = (o) => chrome.webview.postMessage(o);
  try {
    const get = async (url) => { try { const r = await fetch(url, { credentials: 'include' }); return r.ok ? await r.json() : null; } catch { return null; } };
    const me = await fetch('https://users.roblox.com/v1/users/authenticated', { credentials: 'include' });
    if (!me.ok) return post({ kind: 'person', ok: false, error: 'signed-out' });
    const id = __USER__, F = `https://friends.roblox.com/v1/users/${id}/`, rows = (x) => (x && x.data) || [];
    const worth = async () => {
      let sum = 0, cursor = '';
      for (let i = 0; i < 5; i++) {
        const p = await get(`https://inventory.roblox.com/v1/users/${id}/assets/collectibles?limit=100&sortOrder=Asc&cursor=${cursor}`);
        if (!p) return i ? sum : null;
        for (const a of rows(p)) sum += a.recentAveragePrice || 0;
        cursor = p.nextPageCursor; if (!cursor) break;
      }
      return sum;
    };
    const [user, fr, fo, fi, list, games, favs, badges, groups, names, body, rap] = await Promise.all([
      get(`https://users.roblox.com/v1/users/${id}`), get(F + 'friends/count'), get(F + 'followers/count'), get(F + 'followings/count'), get(F + 'friends'),
      get(`https://games.roblox.com/v2/users/${id}/games?accessFilter=Public&limit=10&sortOrder=Desc`), get(`https://games.roblox.com/v2/users/${id}/favorite/games?limit=10&sortOrder=Desc`),
      get(`https://badges.roblox.com/v1/users/${id}/badges?limit=10&sortOrder=Desc`), get(`https://groups.roblox.com/v1/users/${id}/groups/roles`),
      get(`https://users.roblox.com/v1/users/${id}/username-history?limit=10&sortOrder=Desc`), get(`https://thumbnails.roblox.com/v1/users/avatar?userIds=${id}&size=420x420&format=Png&isCircular=false`), worth()]);
    if (!user) return post({ kind: 'person', ok: false, error: 'Roblox did not answer.' });
    const game = (g) => ({ u: g.id, name: g.name || '', visits: g.placeVisits || 0 }), n = (x) => (x && typeof x.count === 'number' ? x.count : null);
    post({ kind: 'person', ok: true, person: { about: user.description || '', created: user.created || '', friends: n(fr), followers: n(fo), following: n(fi), friendIds: rows(list).map((x) => x.id), rap,
      games: rows(games).map(game), favs: rows(favs).map(game), badges: rows(badges).map((b) => ({ id: b.id, name: b.displayName || b.name || '' })),
      groups: rows(groups).map((g) => ({ name: (g.group && g.group.name) || '', role: (g.role && g.role.name) || '' })), names: rows(names).map((x) => x.name), body: ((rows(body)[0] || {}).state === 'Completed' && rows(body)[0].imageUrl) || '' } });
  } catch (e) { post({ kind: 'person', ok: false, error: String(e) }); }
})();
""";

    async Task RobloxProfile(JsonObject m)
    {
        var reply = new JsonObject { ["type"] = "robloxProfile", ["token"] = m["token"]?.ToString() ?? "" };
        try
        {
            string id = m["id"]?.ToString() ?? "";
            long user = Long(m["user"]);
            if (id == "" || user <= 0) throw new Exception("There is nobody to look up.");
            var info = await RunOnRoblox(id, PersonScript.Replace("__USER__", user.ToString()), "person", 40000);
            reply["ok"] = info["ok"]?.DeepClone();
            reply["error"] = info["error"]?.DeepClone();
            reply["person"] = info["person"]?.DeepClone();
        }
        catch (Exception ex) { reply["ok"] = false; reply["error"] = ex.Message; StartupGuard.Log("Roblox profile: " + ex.Message); }
        Send(reply);
    }

    // ================================================================ Connect Claude

    /// <summary>Runs one short claude command out of sight. Its answer stays here; only what the page needs goes on.</summary>
    static async Task<(int code, string text)> RunClaude(string claude, params string[] args)
    {
        bool exe = claude.EndsWith(".exe", StringComparison.OrdinalIgnoreCase);
        var psi = new ProcessStartInfo(exe ? claude : "cmd.exe") { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true, WorkingDirectory = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile) };
        if (exe) foreach (var a in args) psi.ArgumentList.Add(a); else psi.Arguments = $"/c \"\"{claude}\" {string.Join(" ", args)}\""; // the arguments are fixed words, a checked name and a checked address
        psi.Environment["PATH"] = McpLaunch.FullPath();
        using var p = Process.Start(psi) ?? throw new Exception("Claude Code did not start.");
        var outText = p.StandardOutput.ReadToEndAsync();
        var err = p.StandardError.ReadToEndAsync();
        try { await p.WaitForExitAsync().WaitAsync(TimeSpan.FromSeconds(30)); }
        catch (TimeoutException) { try { p.Kill(true); } catch { } throw new Exception("Claude Code took too long to answer."); }
        var said = await outText;
        return (p.ExitCode, said.Trim() != "" ? said : await err);
    }

    async Task ClaudeSetup(JsonObject m)
    {
        var reply = new JsonObject { ["type"] = "claudeSetup", ["token"] = m["token"]?.ToString() ?? "", ["ok"] = true, ["text"] = "" };
        try
        {
            string op = m["op"]?.ToString() ?? "", name = m["name"]?.ToString() ?? "", url = m["url"]?.ToString() ?? "";
            // The same few steps for OpenAI's Codex: its command takes "mcp add" too.
            bool codex = m["who"]?.ToString() == "codex";
            string who = codex ? "Codex" : "Claude Code";
            if (codex && op != "give") throw new Exception("Codex signs in by itself when it starts.");
            var claude = codex ? FindCodex() : FindClaudeCode();
            reply["installed"] = claude != null;
            reply["app"] = HasClaudeApp();
            if (op != "state")
            {
                if (claude == null) throw new Exception(who + " is not on this PC yet.");
                if (op != "login" && !Regex.IsMatch(name, "^[A-Za-z0-9_-]{1,40}$")) throw new Exception("That name cannot be used.");
            }
            switch (op)
            {
                case "state":
                    if (claude == null) break;
                    var v = await RunClaude(claude, "--version");
                    reply["version"] = Regex.Match(v.text, @"\d+\.\d+\.\d+").Value;
                    var st = await RunClaude(claude, "auth", "status"); // says 0 when signed in, 1 when not
                    reply["signedIn"] = st.code == 0;
                    reply["rt"] = (await RunClaude(claude, "mcp", "get", "roterminal")).code == 0;
                    break;
                case "login":
                case "mcpLogin":
                {
                    // In a window of its own, so you see what it asks and where it sends you.
                    bool exe = claude!.EndsWith(".exe", StringComparison.OrdinalIgnoreCase);
                    var words = op == "login" ? "auth login" : "mcp login " + name;
                    Detached.Start(new ProcessStartInfo(exe ? claude : "cmd.exe", exe ? words : $"/k \"\"{claude}\" {words}\"") { UseShellExecute = true, WorkingDirectory = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile) });
                    break;
                }
                case "give":
                {
                    // A server another program on this PC has: the same one, in Claude Code's own list. Its secrets never go on a
                    // command line, where other programs could read them.
                    var d = McpDef(name) ?? throw new Exception("This server is no longer set up on this PC.");
                    if (d.Problem != "") throw new Exception(d.Problem);
                    if (d.Env.Count > 0 || d.Headers.Count > 0 || d.Public()["command"]?.ToString().Contains('\u2022') == true || d.Public()["url"]?.ToString().Contains('\u2022') == true) throw new Exception($"{name} has private settings (like a key), so add it in Claude Code yourself: claude mcp add");
                    if (codex && d.Kind == "sse") throw new Exception("Codex does not take this older kind of web server.");
                    string[] words = codex ? d.Kind == "stdio" ? ["mcp", "add", name, "--", d.Command, .. d.Args] : ["mcp", "add", name, "--url", d.Url] : d.Kind == "stdio" ? ["mcp", "add", "--scope", "user", name, "--", d.Command, .. d.Args] : ["mcp", "add", "--transport", d.Kind, "--scope", "user", name, d.Url];
                    // Through cmd (claude.cmd) these signs would mean something else.
                    if (!claude!.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) && words.Any(w => w.IndexOfAny(['"', '%', '&', '|', '<', '>', '^', '!', '\n', '\r']) >= 0)) throw new Exception($"{name} has signs in its command that cannot be passed on. Add it in Claude Code yourself: claude mcp add");
                    if (!claude!.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)) words = words.Select(McpLaunch.Quote).ToArray();
                    var given = await RunClaude(claude!, words);
                    reply["ok"] = given.code == 0;
                    reply["text"] = given.code == 0 ? $"{who} can use {name} now." : given.text.Trim().Split('\n').Last().Trim();
                    break;
                }
                case "add":
                {
                    if (!Regex.IsMatch(url, @"^https://[A-Za-z0-9.-]+(/[A-Za-z0-9._~/-]*)?$")) throw new Exception("That address cannot be used.");
                    var done = await RunClaude(claude!, "mcp", "add", "--transport", "http", "--scope", "user", name, url);
                    reply["ok"] = done.code == 0;
                    reply["text"] = done.code == 0 ? $"Claude Code can use {name} now." : done.text.Trim().Split('\n').Last().Trim();
                    break;
                }
            }
            StartupGuard.Log($"Claude setup, {op}: installed {claude != null}, {(reply["ok"]!.GetValue<bool>() ? "fine" : "refused")}");
        }
        catch (Exception ex) { reply["ok"] = false; reply["text"] = ex.Message; StartupGuard.Log("Claude setup: " + ex.Message); }
        Send(reply);
    }

    // ================================================================ Discord

    WebView2? dcView;
    Task? dcMaking;
    bool dcShow, dcCovered, dcAsleep, dcHooked;
    double dcX, dcY, dcW, dcH, dcCloseAfter = 5;
    DateTime dcHiddenSince = DateTime.MaxValue;
    readonly System.Windows.Forms.Timer dcTimer = new() { Interval = 4000 };

    static bool IsDiscord(string? url) => Uri.TryCreate(url, UriKind.Absolute, out var u) && u.Scheme == "https" && (u.Host == "discord.com" || u.Host.EndsWith(".discord.com"));

    void OnDiscordMessage(JsonObject m)
    {
        bool Flag(string k) => m[k] is JsonValue v && v.TryGetValue<bool>(out var b) && b;
        double Num(string k) => m[k] is JsonValue v && v.TryGetValue<double>(out var d) ? d : 0;
        if (!dcHooked)
        {
            dcHooked = true;
            VisibleChanged += (_, _) => DcLayout();
            Resize += (_, _) => DcLayout();
            dcTimer.Tick += (_, _) => DcTick();
        }
        switch (m["op"]?.ToString())
        {
            case "bounds": dcX = Num("x"); dcY = Num("y"); dcW = Num("w"); dcH = Num("h"); break;
            case "show": dcShow = Flag("on"); if (Num("closeAfter") > 0) dcCloseAfter = Num("closeAfter"); break;
            case "cover": dcCovered = Flag("on"); break;
            case "reload": try { dcView?.CoreWebView2?.Reload(); } catch { } return;
            case "home": try { dcView?.CoreWebView2?.Navigate("https://discord.com/channels/@me"); } catch { } return;
            case "close": dcShow = false; DcClose(); return;
            case "state": DcPush(); return;
        }
        DcLayout();
    }

    void DcLayout()
    {
        double k = web == null ? 1 : DeviceDpi / 96.0 * (web.ZoomFactor > 0 ? web.ZoomFactor : 1);
        bool can = dcShow && !dcCovered && web != null && pageReady && !pageAsleep && mode == "home" && !OutOfSight() && dcW > 40 && dcH > 40;
        if (!can)
        {
            if (dcView is { Visible: true }) { dcView.Visible = false; dcHiddenSince = DateTime.Now; dcTimer.Start(); DcPush(); }
            return;
        }
        if (dcView?.CoreWebView2 == null) { dcMaking ??= DcMake(); return; }
        int x = (int)Math.Round(dcX * k), y = (int)Math.Round(dcY * k);
        var r = new Rectangle(web!.Left + x, web.Top + y, (int)Math.Round((dcX + dcW) * k) - x, (int)Math.Round((dcY + dcH) * k) - y);
        if (dcView.Bounds != r) dcView.Bounds = r;
        if (dcAsleep) { try { dcView.CoreWebView2.Resume(); } catch { } dcAsleep = false; }
        if (!dcView.Visible)
        {
            try { dcView.CoreWebView2.MemoryUsageTargetLevel = CoreWebView2MemoryUsageTargetLevel.Normal; } catch { }
            dcView.Visible = true;
            dcTimer.Start();
        }
        dcView.BringToFront();
    }

    async Task DcMake()
    {
        var env = mainEnv;
        if (env == null) { dcMaking = null; return; }
        var v = new WebView2 { DefaultBackgroundColor = Color.FromArgb(49, 51, 56), Location = new Point(-32000, -32000), Size = new Size(1100, 760) };
        dcView = v;
        Controls.Add(v);
        try
        {
            var options = env.CreateCoreWebView2ControllerOptions();
            options.ProfileName = "web"; // the Browser's own: signed in there is signed in here
            await v.EnsureCoreWebView2Async(env, options);
            var c = v.CoreWebView2;
            c.Settings.IsWebMessageEnabled = false; // a web page can never talk to the shell
            c.Settings.AreHostObjectsAllowed = false;
            c.Settings.IsStatusBarEnabled = false;
            // Discord stays Discord: any other address opens in the Browser.
            c.NewWindowRequested += (_, e) => { e.Handled = true; DcLink(e.Uri); };
            c.NavigationStarting += (_, e) => { if (IsDiscord(e.Uri) || e.Uri.StartsWith("about:") || e.Uri.StartsWith("blob:")) return; e.Cancel = true; if (e.IsUserInitiated) DcLink(e.Uri); };
            c.LaunchingExternalUriScheme += (_, e) => e.Cancel = true; // "open the app" would leave skyvaint
            c.ProcessFailed += (_, _) => BeginInvoke(() => { if (dcView == v) { DcClose(); DcLayout(); } });
            c.Navigate("https://discord.com/channels/@me");
            v.Visible = false;
            StartupGuard.Log("Discord opened");
        }
        catch (Exception ex)
        {
            StartupGuard.Log("Discord could not open", ex);
            if (dcView == v) DcClose();
            return;
        }
        finally { dcMaking = null; }
        if (dcView == v) DcLayout();
        DcPush();
    }

    void DcLink(string url)
    {
        if (!Regex.IsMatch(url, "^https?://", RegexOptions.IgnoreCase)) return;
        BeginInvoke(() => Send(new JsonObject { ["type"] = "open", ["place"] = "browser", ["view"] = "web", ["args"] = new JsonObject { ["url"] = url } }));
    }

    /// <summary>Every few seconds while Discord is there: asleep after ten seconds out of sight, gone after some minutes.
    /// While it plays sound (a call) it is left alone.</summary>
    void DcTick()
    {
        if (dcView?.CoreWebView2 is not { } c) { dcTimer.Stop(); return; }
        if (dcView.Visible) { DcPush(); return; }
        bool loud = false;
        try { loud = c.IsDocumentPlayingAudio; } catch { }
        double away = dcHiddenSince == DateTime.MaxValue ? 0 : (DateTime.Now - dcHiddenSince).TotalSeconds;
        if (loud) { dcHiddenSince = DateTime.Now; return; }
        if (away > dcCloseAfter * 60) { DcClose(); return; }
        if (away > 10 && !dcAsleep) _ = DcSleep(c);
    }

    async Task DcSleep(CoreWebView2 c)
    {
        try
        {
            c.MemoryUsageTargetLevel = CoreWebView2MemoryUsageTargetLevel.Low;
            if (dcView is { Visible: false } && await c.TrySuspendAsync()) { dcAsleep = true; DcPush(); }
        }
        catch { }
    }

    void DcClose()
    {
        var v = dcView;
        dcView = null; dcAsleep = false; dcHiddenSince = DateTime.MaxValue;
        dcTimer.Stop();
        if (v == null) return;
        try { Controls.Remove(v); v.Dispose(); StartupGuard.Log("Discord closed"); } catch { }
        DcPush();
    }

    /// <summary>How Discord stands and what its own process really uses, for the line above it.</summary>
    async void DcPush()
    {
        var o = new JsonObject { ["type"] = "discord", ["state"] = dcView == null ? "closed" : dcAsleep ? "asleep" : dcView.Visible ? "open" : "hidden", ["mb"] = 0 };
        try
        {
            if (dcView?.CoreWebView2 != null && mainEnv != null)
            {
                long bytes = 0;
                foreach (var p in await mainEnv.GetProcessExtendedInfosAsync())
                {
                    if (p.ProcessInfo.Kind != CoreWebView2ProcessKind.Renderer || !p.AssociatedFrameInfos.Any(f => IsDiscord(f.Source))) continue;
                    try { using var proc = Process.GetProcessById(p.ProcessInfo.ProcessId); bytes += proc.PrivateMemorySize64; } catch { }
                }
                o["mb"] = (int)(bytes / 1048576);
            }
        }
        catch { }
        Send(o);
    }
}
