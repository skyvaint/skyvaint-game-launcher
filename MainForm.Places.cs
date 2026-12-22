using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using System.Threading.Tasks;

namespace Skyvaint;

/// <summary>Where a public Roblox server is. The public list has no such thing, but the answer to "how do I join this
/// one" holds the server's address. It is asked for on roblox.com as a saved account, a few servers at a time, and only
/// the address comes back here: the rest of the answer (it includes a one-time ticket) never leaves that page.</summary>
partial class MainForm
{
    const string PlacesScript = """
(async () => {
  const post = (o) => chrome.webview.postMessage(o);
  try {
__CALL__
    const ids = __IDS__, items = [], say = {}, empty = [];
    let out = false, slow = false, way = 'v1';
    const one = async (id) => {
      const r = await send(`https://gamejoin.roblox.com/${way}/join-game-instance`, { placeId: __PLACE__, gameId: id, isTeleport: false, gameJoinAttemptId: crypto.randomUUID() });
      if (r.status === 401) { out = true; return; }
      if (r.status === 429) { slow = true; return; }
      const j = r.json || {}; let s = j.joinScript || {}; if (typeof s === 'string') { try { s = JSON.parse(s); } catch { s = {}; } }
      const u = (s.UdmuxEndpoints || [])[0] || {};
      const key = `${way} ${r.status}/${j.status ?? '-'}${u.Address ? '' : ' no address ' + String(j.message || '').slice(0, 90)}`; say[key] = (say[key] || 0) + 1;
      const ip = String(u.Address || s.MachineAddress || ''), full = /22|6/.test(String(j.status));
      if (r.ok && (ip || full)) items.push({ id, ip, up: +s.ServerClaimedTime || 0, v: +s.PlaceVersion || 0 }); else if (r.ok) empty.push(id);
    };
    await one(ids[0]);
    if (!out && !slow && !items.length) { way = 'v2'; await one(ids[0]); if (!items.length) way = 'v1'; }
    if (!out && !slow) { const rest = ids.slice(1); await Promise.all([0, 1].map(async () => { while (rest.length && !out && !slow) await one(rest.shift()); })); }
    if (out) return post({ kind: 'places', ok: false, error: 'signed-out' });
    if (!items.length) return post({ kind: 'places', ok: true, none: slow ? 'Roblox asks for a short pause.' : `Roblox did not say where these servers are. ${Object.keys(say)[0]?.split(' no address ')[1] || ''}`.trim(), items, say: JSON.stringify(say) });
    post({ kind: 'places', ok: true, items, say: JSON.stringify(say) });
  } catch (e) { post({ kind: 'places', ok: false, error: 'Roblox could not be asked.' }); }
})();
""";

    async Task ServerPlaces(JsonObject m)
    {
        var reply = new JsonObject { ["type"] = "serverPlaces", ["token"] = m["token"]?.ToString() ?? "" };
        try
        {
            string id = m["id"]?.ToString() ?? "";
            long place = Long(m["placeId"]);
            var servers = (m["servers"] as JsonArray)?.Select(x => x?.ToString() ?? "").Where(x => Regex.IsMatch(x, "^[0-9a-fA-F-]{36}$")).Take(10).ToArray() ?? [];
            if (id == "" || place <= 0 || servers.Length == 0) throw new Exception("There is nothing to look up.");
            var script = PlacesScript.Replace("__CALL__", RobloxCallJs).Replace("__PLACE__", place.ToString())
                .Replace("__IDS__", new JsonArray(servers.Select(s => (JsonNode)s).ToArray()).ToJsonString());
            var info = await RunOnRoblox(id, script, "places", 40000);
            reply["ok"] = true;
            reply["items"] = info["items"]?.DeepClone();
            if (info["none"]?.ToString() is { Length: > 0 } none) { reply["ok"] = false; reply["error"] = none; }
            StartupGuard.Log($"Server places: {servers.Length} asked, answers {info["say"]}");
        }
        catch (Exception ex)
        {
            reply["ok"] = false;
            reply["error"] = ex.Message;
            StartupGuard.Log("Server places: " + ex.Message);
        }
        Send(reply);
    }

    // The private servers a saved account owns or may enter in one game. Roblox gives an access code with each; joining
    // needs it, the page does not, so the codes are kept here (in memory only) and the page gets a number to name one by.
    const string PrivateScript = """
(async () => {
  const post = (o) => chrome.webview.postMessage(o);
  try {
__CALL__
    const me = await fetch('https://users.roblox.com/v1/users/authenticated', { credentials: 'include' });
    if (!me.ok) return post({ kind: 'private', ok: false, error: 'signed-out' });
    const uid = (await me.json()).id;
    const r = await send('https://games.roblox.com/v1/games/__PLACE__/private-servers?limit=100&sortOrder=Asc');
    if (r.status === 401) return post({ kind: 'private', ok: false, error: 'signed-out' });
    if (!r.ok) return post({ kind: 'private', ok: false, error: r.status === 429 ? 'Roblox asks for a short pause.' : `Roblox said no (${r.status}).` });
    const all = (r.json && r.json.data) || [];
    const items = all.filter((x) => x.vipServerId && x.accessCode).map((x) => {
      const o = x.owner || {}, owner = o.id || o.userId || x.ownerUserId || 0;
      return { id: String(x.vipServerId), name: String(x.name || 'Private server'), owner: String(o.displayName || o.name || ''), mine: owner === uid,
        playing: x.playing ?? (x.players || x.playerTokens || []).length, max: x.maxPlayers || 0, code: String(x.accessCode) };
    });
    post({ kind: 'private', ok: true, items, all: all.length });
  } catch (e) { post({ kind: 'private', ok: false, error: 'Roblox could not be asked.' }); }
})();
""";

    readonly Dictionary<string, string> serverCodes = new();

    /// <summary>A private server picked from the list: its number becomes the access code again.</summary>
    PrivateServer? OwnServer(JsonNode? node) =>
        node is JsonObject o && o["own"]?.ToString() is { Length: > 0 } id && serverCodes.TryGetValue(id, out var code) ? new PrivateServer(null, null, code) : null;

    async Task PrivateServers(JsonObject m)
    {
        var reply = new JsonObject { ["type"] = "privateServers", ["token"] = m["token"]?.ToString() ?? "" };
        try
        {
            string id = m["id"]?.ToString() ?? "";
            long place = Long(m["placeId"]);
            if (id == "" || place <= 0) throw new Exception("There is nothing to look up.");
            var info = await RunOnRoblox(id, PrivateScript.Replace("__CALL__", RobloxCallJs).Replace("__PLACE__", place.ToString()), "private", 30000);
            var items = new JsonArray();
            foreach (var x in (info["items"] as JsonArray)?.OfType<JsonObject>() ?? [])
            {
                string sid = x["id"]?.ToString() ?? "", code = x["code"]?.ToString() ?? "";
                if (sid == "" || !Regex.IsMatch(code, "^[\\w-]{6,128}$")) continue;
                serverCodes[sid] = code;
                var o = (JsonObject)x.DeepClone();
                o.Remove("code");
                items.Add(o);
            }
            reply["ok"] = true;
            reply["items"] = items;
            StartupGuard.Log($"Private servers: {items.Count} usable of {info["all"]}");
        }
        catch (Exception ex)
        {
            reply["ok"] = false;
            reply["error"] = ex.Message;
            StartupGuard.Log("Private servers: " + ex.Message);
        }
        Send(reply);
    }
}
