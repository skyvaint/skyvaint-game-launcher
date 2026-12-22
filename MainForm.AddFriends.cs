using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using System.Threading.Tasks;

namespace Skyvaint;

/// <summary>Adding friends, and the friends in the Riot Client.
/// Roblox: looked up and asked on roblox.com as your account. Steam: Steam itself sends the invite, skyvaint only finds the person.
/// Riot: the running Riot Client answers on this PC only (127.0.0.1), with the key it writes down for programs here; the key is
/// read each time, used for that call and kept nowhere.</summary>
partial class MainForm
{
    bool OnFriendMessage(JsonObject m)
    {
        switch (m["type"]?.ToString())
        {
            case "pads": _ = Pads(m); return true;
            case "robloxAvatar": _ = RobloxAvatar(m); return true;
            case "friendAdd": _ = FriendAdd(m); return true;
            case "riotFriends": _ = RiotFriends(m); return true;
        }
        return false;
    }

    // ================================================================ Roblox

    const string AddScript = """
(async (ask) => {
  const post = (o) => chrome.webview.postMessage({ kind: 'add', ...o });
  try {
__CALL__
    const me = await send('https://users.roblox.com/v1/users/authenticated');
    if (!me.ok || !me.json || !me.json.id) return post({ ok: false, error: 'signed-out' });
    const uid = me.json.id, F = 'https://friends.roblox.com/v1/', rows = (r) => (r.json && r.json.data) || [];
    const no = (r) => { const e = r.json && r.json.errors && r.json.errors[0], t = (e && (e.userFacingMessage || e.message)) || ''; return post({ ok: false, check: r.status === 403 && /challenge|captcha/i.test(JSON.stringify(r.json || '')), error: r.status === 429 ? 'Roblox asks for a short pause.' : t || `Roblox said no (${r.status}).` }); };
    const dress = async (l) => {
      const ids = l.map((x) => x.id); if (!ids.length) return l;
      if (l.some((x) => !x.name)) { const n = await send('https://users.roblox.com/v1/users', { userIds: ids, excludeBannedUsers: false }); for (const u of rows(n)) { const x = l.find((y) => y.id === u.id); if (x) { x.name = u.name; x.displayName = u.displayName; } } }
      const h = await send(`https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${ids.join(',')}&size=150x150&format=Png&isCircular=false`); for (const t of rows(h)) { const x = l.find((y) => y.id === t.targetId); if (x && t.state === 'Completed') x.head = t.imageUrl; }
      return l;
    };
    if (ask.op === 'find') {
      const l = [], put = (u) => { if (u && u.id && u.id !== uid && !l.some((x) => x.id === u.id)) l.push({ id: u.id, name: u.name, displayName: u.displayName }); };
      if (ask.user) { const r = await send(`https://users.roblox.com/v1/users/${ask.user}`); if (r.ok) put(r.json); }
      else {
        const [exact, some] = await Promise.all([send('https://users.roblox.com/v1/usernames/users', { usernames: [ask.q], excludeBannedUsers: true }), ask.q.length > 2 ? send(`https://users.roblox.com/v1/users/search?keyword=${encodeURIComponent(ask.q)}&limit=10`) : { json: null }]);
        rows(exact).forEach(put); rows(some).forEach(put);
      }
      await dress(l); if (l.length) { const s = await send(`${F}users/${uid}/friends/statuses?userIds=${l.map((x) => x.id).join(',')}`); for (const t of rows(s)) { const x = l.find((y) => y.id === t.id); if (x) x.status = t.status; } }
      return post({ ok: true, people: l });
    }
    if (ask.op === 'requests') {
      const r = await send(`${F}my/friends/requests?limit=25&sortOrder=Desc`); if (!r.ok) return no(r);
      return post({ ok: true, people: await dress(rows(r).map((x) => ({ id: x.id, name: x.name || '', displayName: x.displayName || '', at: (x.friendRequest && x.friendRequest.sentAt) || '' }))), more: !!(r.json && r.json.nextPageCursor) });
    }
    const r = ask.op === 'add' ? await send(`${F}users/${ask.user}/request-friendship`, { friendshipOriginSourceType: 0 }) : await send(`${F}users/${ask.user}/${ask.op === 'accept' ? 'accept' : 'decline'}-friend-request`, {});
    return r.ok ? post({ ok: true }) : no(r);
  } catch (e) { post({ ok: false, error: 'Roblox could not be asked.' }); }
})(__ASK__);
""";

    async Task FriendAdd(JsonObject m)
    {
        var reply = new JsonObject { ["type"] = "friendAdd", ["token"] = m["token"]?.ToString() ?? "" };
        string p = m["p"]?.ToString() ?? "", op = m["op"]?.ToString() ?? "", q = (m["q"]?.ToString() ?? "").Trim();
        try
        {
            if (q.Length > 200) q = q[..200];
            if (p == "roblox")
            {
                if (op is not ("find" or "requests" or "add" or "accept" or "decline")) throw new Exception("Not something this page does.");
                var link = Regex.Match(q, @"roblox\.com/(?:[a-z-]+/)?users/(\d+)", RegexOptions.IgnoreCase);
                var ask = new JsonObject { ["op"] = op, ["q"] = q.TrimStart('@'), ["user"] = link.Success ? long.Parse(link.Groups[1].Value) : Long(m["user"]) };
                if (op is "add" or "accept" or "decline" && Long(ask["user"]) <= 0) throw new Exception("Nobody was chosen.");
                var info = await RunOnRoblox(m["id"]?.ToString() ?? "", AddScript.Replace("__CALL__", RobloxCallJs).Replace("__ASK__", ask.ToJsonString()), "add", 40000);
                foreach (var (k, v) in info) if (k is not ("kind" or "type" or "token")) reply[k] = v?.DeepClone();
            }
            else if (p == "steam") { reply["people"] = await SteamFind(q); reply["ok"] = true; }
            else if (p == "riot") { await RiotAsk(op, q, m["user"]?.ToString() ?? ""); reply["ok"] = true; }
            else throw new Exception("Not something this page does.");
        }
        catch (Exception ex) { reply["ok"] = false; reply["error"] = ex is HttpRequestException or TaskCanceledException ? $"{(p == "steam" ? "Steam" : "The Riot Client")} did not answer." : ex.Message; StartupGuard.Log($"Add a friend, {p}: {ex.Message}"); }
        Send(reply);
    }

    /// <summary>A Steam person by profile link, 17-digit id, friend code or custom address.</summary>
    static async Task<JsonArray> SteamFind(string q)
    {
        var id = Regex.Match(q, @"(?:^|/profiles/)(7656119\d{10})(?:/|$|\?)").Groups[1].Value;
        if (id == "" && Regex.IsMatch(q, @"^\d{4,10}$")) id = SteamAccounts.ToSteamId(q);
        var own = Regex.Match(q, @"^(?:https?://)?(?:www\.)?steamcommunity\.com/id/([\w-]{2,64})", RegexOptions.IgnoreCase).Groups[1].Value;
        if (own == "" && id == "" && Regex.IsMatch(q, @"^[\w-]{2,64}$")) own = q;
        if (id == "" && own == "") throw new Exception("Use a profile link, a friend code or the name in their profile address.");
        var x = System.Xml.Linq.XDocument.Parse(await steamWeb.GetStringAsync($"https://steamcommunity.com/{(id != "" ? "profiles/" + id : "id/" + own)}/?xml=1")).Root;
        var got = x?.Element("steamID64")?.Value ?? "";
        if (!steamId.IsMatch(got)) return [];
        return [new JsonObject { ["id"] = got, ["name"] = x!.Element("steamID")?.Value.Trim() ?? "", ["head"] = x.Element("avatarMedium")?.Value.Trim() ?? "", ["says"] = Plain(x.Element("stateMessage")?.Value ?? "") }];
    }

    // ================================================================ Riot

    // The client signs its own certificate, so it is taken only from this PC itself.
    static readonly HttpClient riotLocal = new(new HttpClientHandler { UseProxy = false, AllowAutoRedirect = false, ServerCertificateCustomValidationCallback = (r, _, _, _) => r.RequestUri?.Host == "127.0.0.1" }) { Timeout = TimeSpan.FromSeconds(6) };

    static (int Port, string Key)? RiotDoor()
    {
        try
        {
            var file = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Riot Games", "Riot Client", "Config", "lockfile");
            if (!File.Exists(file) || !RiotAccounts.Running) return null;
            using var fs = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
            using var r = new StreamReader(fs);
            var l = r.ReadToEnd().Trim().Split(':');
            return l.Length >= 5 && int.TryParse(l[2], out var port) && port is > 0 and < 65536 ? (port, l[3]) : null;
        }
        catch { return null; }
    }

    static async Task<JsonNode?> RiotCall(HttpMethod how, string path, JsonObject? body = null)
    {
        var door = RiotDoor() ?? throw new Exception("closed");
        using var q = new HttpRequestMessage(how, $"https://127.0.0.1:{door.Port}{path}");
        q.Headers.Authorization = new AuthenticationHeaderValue("Basic", System.Convert.ToBase64String(Encoding.ASCII.GetBytes("riot:" + door.Key)));
        if (body != null) q.Content = new StringContent(body.ToJsonString(), Encoding.UTF8, "application/json");
        using var a = await riotLocal.SendAsync(q);
        var text = await a.Content.ReadAsStringAsync();
        JsonNode? j = null; try { j = JsonNode.Parse(text); } catch { }
        if (!a.IsSuccessStatusCode) throw new Exception(j?["message"]?.ToString() is { Length: > 0 } why ? $"The Riot Client said no: {why}" : $"The Riot Client said no ({(int)a.StatusCode}).");
        return j;
    }

    static readonly Dictionary<string, string> RiotGames = new(StringComparer.OrdinalIgnoreCase) { ["valorant"] = "VALORANT", ["league_of_legends"] = "League of Legends", ["bacon"] = "Legends of Runeterra", ["lion"] = "2XKO", ["wildrift"] = "Wild Rift" };

    /// <summary>What someone's game says about them: { game, detail, playing }.</summary>
    static (string Game, string Detail, bool Playing) RiotDoing(JsonObject p)
    {
        var product = p["product"]?.ToString() ?? "";
        if (!RiotGames.TryGetValue(product, out var game)) return ("", "", false);
        string raw = p["private"]?.ToString() ?? "", detail = ""; bool playing = false;
        try
        {
            if (raw != "" && !raw.TrimStart().StartsWith('{')) raw = Encoding.UTF8.GetString(System.Convert.FromBase64String(raw.PadRight((raw.Length + 3) / 4 * 4, '=')));
            if (raw != "" && JsonNode.Parse(raw) is JsonObject o)
            {
                var state = (o["sessionLoopState"] ?? o["matchPresenceData"]?["sessionLoopState"] ?? o["gameStatus"])?.ToString() ?? "";
                playing = state is "INGAME" or "inGame";
                detail = state switch { "INGAME" or "inGame" => "in a match", "PREGAME" => "picking agents", "championSelect" => "picking champions", "MENUS" or "outOfGame" => "in the menus", _ => "" };
            }
        }
        catch { }
        return (game, detail, playing);
    }

    async Task RiotFriends(JsonObject m)
    {
        var reply = new JsonObject { ["type"] = "riotFriends", ["token"] = m["token"]?.ToString() ?? "" };
        try
        {
            if (!RiotAccounts.Installed) throw new Exception("missing");
            if (m["open"]?.GetValue<bool>() == true && RiotDoor() == null)
            {
                RiotAccounts.Open();
                for (int i = 0; i < 40 && RiotDoor() == null; i++) await Task.Delay(750);
            }
            JsonNode? friends = null;
            // Just opened, it needs a moment until its chat is connected.
            for (int i = 0; ; i++)
                try { friends = await RiotCall(HttpMethod.Get, "/chat/v4/friends"); if ((friends?["friends"] as JsonArray)?.Count > 0 || i >= (m["open"] != null ? 8 : 1)) break; await Task.Delay(900); }
                catch (Exception ex) when (ex.Message != "closed" && i < (m["open"] != null ? 12 : 0)) { await Task.Delay(1200); }
            var here = new Dictionary<string, JsonObject>();
            try
            {
                foreach (var p in ((await RiotCall(HttpMethod.Get, "/chat/v4/presences"))?["presences"] as JsonArray ?? []).OfType<JsonObject>())
                    if (p["puuid"]?.ToString() is { Length: > 0 } u && (!here.TryGetValue(u, out var was) || (RiotGames.ContainsKey(p["product"]?.ToString() ?? "") && !RiotGames.ContainsKey(was["product"]?.ToString() ?? "")))) here[u] = p;
            }
            catch { }
            reply["friends"] = new JsonArray((friends?["friends"] as JsonArray ?? []).OfType<JsonObject>().Where(f => f["puuid"] != null).Select(f =>
            {
                var o = new JsonObject { ["id"] = f["puuid"]!.ToString(), ["name"] = f["game_name"]?.ToString() ?? "", ["tag"] = f["game_tag"]?.ToString() ?? "", ["seen"] = Long(f["last_online_ts"]), ["state"] = 0 };
                if (!here.TryGetValue(o["id"]!.ToString(), out var p)) return (JsonNode)o;
                var (game, detail, playing) = RiotDoing(p); var state = p["state"]?.ToString() ?? "";
                o["state"] = game != "" && state != "mobile" ? 3 : 1; o["game"] = state == "mobile" ? "" : game; o["detail"] = detail; o["playing"] = playing;
                o["says"] = state switch { "mobile" => "On the phone app", "away" => "Away", "dnd" => "Busy", _ => "" };
                return o;
            }).ToArray());
            try
            {
                reply["requests"] = new JsonArray(((await RiotCall(HttpMethod.Get, "/chat/v4/friendrequests"))?["requests"] as JsonArray ?? []).OfType<JsonObject>().Where(r => r["subscription"]?.ToString() == "pending_in")
                    .Select(r => (JsonNode)new JsonObject { ["id"] = r["puuid"]?.ToString() ?? "", ["name"] = r["game_name"]?.ToString() ?? "", ["tag"] = r["game_tag"]?.ToString() ?? "" }).ToArray());
            }
            catch { }
            reply["who"] = RiotCurrent() is { } cur ? RiotName(cur) : "";
            reply["ok"] = true;
        }
        catch (Exception ex)
        {
            reply["ok"] = false;
            reply["closed"] = ex.Message == "closed"; reply["missing"] = ex.Message == "missing";
            reply["error"] = ex.Message is "closed" or "missing" ? "" : ex is HttpRequestException or TaskCanceledException ? "The Riot Client did not answer." : ex.Message;
            if (ex.Message is not ("closed" or "missing")) StartupGuard.Log("Riot friends: " + ex.Message);
        }
        Send(reply);
    }

    static async Task RiotAsk(string op, string q, string user)
    {
        if (RiotDoor() == null) throw new Exception("The Riot Client is closed. Open it first.");
        if (op == "decline") { await RiotCall(HttpMethod.Delete, "/chat/v4/friendrequests", new JsonObject { ["puuid"] = user }); return; }
        // Riot has one step for both: asking someone who already asked you makes you friends.
        var name = Regex.Match(q, @"^\s*(.{3,16}?)\s*#\s*([\p{L}\p{N}]{2,5})\s*$");
        if (op is not ("add" or "accept") || !name.Success) throw new Exception("Write it like Name#TAG.");
        await RiotCall(HttpMethod.Post, "/chat/v4/friendrequests", new JsonObject { ["game_name"] = name.Groups[1].Value, ["game_tag"] = name.Groups[2].Value });
    }
}
