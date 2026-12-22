using System;
using System.Linq;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using System.Threading.Tasks;

namespace Skyvaint;

/// <summary>Your Roblox avatar (Roblox, Avatar): what it wears and how it is built, read and changed on roblox.com as that account,
/// with the same steps as Roblox's own editor. It only changes something when you press for it. Nothing is ever bought.
/// (Saved outfits, and putting one on before a game, are in MainForm.Social.cs.)</summary>
partial class MainForm
{
    const string AvatarScript = """
(async (ask) => {
  const post = (o) => chrome.webview.postMessage({ kind: 'avatar', ...o });
  try {
__CALL__
    const me = await send('https://users.roblox.com/v1/users/authenticated');
    if (!me.ok || !me.json || !me.json.id) return post({ ok: false, error: 'signed-out' });
    const uid = me.json.id, A = 'https://avatar.roblox.com', no = (r) => { const e = r.json && r.json.errors && r.json.errors[0]; return post({ ok: false, error: r.status === 429 ? 'Roblox asks for a short pause.' : `Roblox said no${e && (e.userFacingMessage || e.message) ? `: ${e.userFacingMessage || e.message}` : ` (${r.status}).`}` }); };
    if (ask.op === 'items') {
      const r = await send(`https://inventory.roblox.com/v2/users/${uid}/inventory/${ask.kind}?limit=50&sortOrder=Desc${ask.cursor ? '&cursor=' + encodeURIComponent(ask.cursor) : ''}`);
      if (!r.ok) return no(r);
      return post({ ok: true, items: ((r.json && r.json.data) || []).map((x) => ({ id: x.assetId, name: x.assetName || x.name || 'Item' })), next: (r.json && r.json.nextPageCursor) || '' });
    }
    const now = async () => { let r = await send(`${A}/v2/avatar/avatar`); if (!r.ok) r = await send(`${A}/v1/avatar`); return r; };
    const shot = async () => { const t = await send(`https://thumbnails.roblox.com/v1/users/avatar?userIds=${uid}&size=720x720&format=Png&isCircular=false`); const x = t.json && t.json.data && t.json.data[0]; return x ? { done: x.state === 'Completed', url: x.imageUrl || '' } : { done: false, url: '' }; };
    let before = ask.op === 'now' ? null : await shot(), warn = '';
    if (ask.op === 'wear') {
      const r = await send(`${A}/v2/avatar/set-wearing-assets`, { assets: ask.assets }); if (!r.ok) return no(r);
      if (r.json && ((r.json.invalidAssetIds || r.json.invalidAssets || []).length || r.json.success === false)) warn = 'Roblox did not accept every item.';
    } else if (ask.op === 'type') { const r = await send(`${A}/v1/avatar/set-player-avatar-type`, { playerAvatarType: ask.value }); if (!r.ok) return no(r); }
    else if (ask.op === 'scales') { const r = await send(`${A}/v1/avatar/set-scales`, ask.scales); if (!r.ok) return no(r); }
    else if (ask.op === 'colour') { const c = {}; for (const k of ['head', 'torso', 'rightArm', 'leftArm', 'rightLeg', 'leftLeg']) c[k + 'Color3'] = ask.value; const r = await send(`${A}/v2/avatar/set-body-colors`, c); if (!r.ok) return no(r); }
    else if (ask.op === 'save') {
      const n = await now(); if (!n.ok) return no(n); const a = n.json;
      const r = await send(`${A}/v3/outfits/create`, { name: ask.name, playerAvatarType: a.playerAvatarType, scale: a.scales, bodyColor3s: a.bodyColor3s, assets: (a.assets || []).map((x) => (x.meta ? { id: x.id, meta: x.meta } : { id: x.id })), outfitType: 'Avatar' });
      return r.ok ? post({ ok: true, saved: true }) : no(r);
    }
    const n = await now(); if (!n.ok) return no(n);
    let pic = await shot();
    // After a change Roblox takes a new picture of you, which needs a few seconds.
    if (before) { await send(`${A}/v1/avatar/redraw-thumbnail`, {}); for (let i = 0; i < 9; i++) { await new Promise((ok) => setTimeout(ok, 1100)); pic = await shot(); if (pic.done && pic.url !== before.url) break; } }
    else for (let i = 0; i < 4 && !pic.done; i++) { await new Promise((ok) => setTimeout(ok, 900)); pic = await shot(); }
    const a = n.json, c = a.bodyColor3s || {};
    post({ ok: true, warn, pic: pic.url, rig: a.playerAvatarType || '', scales: a.scales || null, skin: c.torsoColor3 ? '#' + c.torsoColor3 : '',
      assets: (a.assets || []).map((x) => ({ id: x.id, name: x.name, kind: (x.assetType && x.assetType.name) || '', kindId: (x.assetType && x.assetType.id) || 0, meta: x.meta || null })), emotes: (a.emotes || []).map((x) => ({ id: x.assetId, name: x.assetName })) });
  } catch (e) { post({ ok: false, error: 'Roblox could not be asked.' }); }
})(__ASK__);
""";

    async Task RobloxAvatar(JsonObject m)
    {
        var reply = new JsonObject { ["type"] = "robloxAvatar", ["token"] = m["token"]?.ToString() ?? "" };
        try
        {
            string id = m["id"]?.ToString() ?? "", op = m["op"]?.ToString() ?? "now";
            if (id == "") throw new Exception("No Roblox account is saved.");
            if (op is not ("now" or "items" or "wear" or "type" or "scales" or "colour" or "save")) throw new Exception("Not something this page does.");
            // Only what the step needs, each piece checked, goes into the script.
            var ask = new JsonObject { ["op"] = op };
            if (op == "items") { ask["kind"] = Long(m["kind"]); ask["cursor"] = Regex.Replace(m["cursor"]?.ToString() ?? "", @"[^\w=+/.|:-]", ""); }
            if (op == "wear")
                ask["assets"] = new JsonArray((m["assets"] as JsonArray ?? []).OfType<JsonObject>().Where(a => Long(a["id"]) > 0).Take(60)
                    .Select(a => { var o = new JsonObject { ["id"] = Long(a["id"]) }; if (a["meta"] is JsonObject meta) o["meta"] = meta.DeepClone(); return (JsonNode)o; }).ToArray());
            if (op == "type") ask["value"] = m["value"]?.ToString() == "R6" ? "R6" : "R15";
            if (op == "colour") ask["value"] = Regex.Match(m["value"]?.ToString() ?? "", "^#?([0-9a-fA-F]{6})$") is { Success: true } c ? c.Groups[1].Value.ToUpperInvariant() : throw new Exception("That is not a colour.");
            if (op == "save") ask["name"] = (m["name"]?.ToString() ?? "").Trim() is { Length: > 0 } n ? n[..Math.Min(n.Length, 25)] : throw new Exception("It needs a name.");
            if (op == "scales")
            {
                var s = new JsonObject();
                foreach (var (k, lo, hi) in new[] { ("height", 0.9, 1.05), ("width", 0.7, 1.0), ("head", 0.95, 1.0), ("depth", 0.85, 1.0), ("proportion", 0.0, 1.0), ("bodyType", 0.0, 1.0) })
                    if (m["scales"]?[k] is JsonValue v && v.TryGetValue<double>(out var d)) s[k] = Math.Round(Math.Clamp(d, lo, hi), 2);
                ask["scales"] = s;
            }
            var info = await RunOnRoblox(id, AvatarScript.Replace("__CALL__", RobloxCallJs).Replace("__ASK__", ask.ToJsonString()), "avatar", 60000);
            foreach (var (k, v) in info) if (k is not ("kind" or "type" or "token")) reply[k] = v?.DeepClone();
        }
        catch (Exception ex) { reply["ok"] = false; reply["error"] = ex.Message; StartupGuard.Log("Roblox, avatar: " + ex.Message); }
        Send(reply);
    }
}
