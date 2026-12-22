using System;
using System.Linq;
using System.Text.Json.Nodes;
using System.Threading.Tasks;

namespace Skyvaint;

/// <summary>What Roblox tells an account about itself: Robux, limiteds, communities, what was bought and in which game, and
/// which badges it has. Read on roblox.com as that account, only when the page asks. Nothing is bought, sold or changed.</summary>
partial class MainForm
{
    const string MineScript = """
(async () => {
  const post = (o) => chrome.webview.postMessage({ kind: 'mine', ...o });
  try {
__CALL__
    const me = await send('https://users.roblox.com/v1/users/authenticated');
    if (!me.ok || !me.json || !me.json.id) return post({ ok: false, error: 'signed-out' });
    const uid = me.json.id, get = async (u) => { const r = await send(u); return r.ok ? r.json : null; };
    const what = '__WHAT__';
    if (what === 'badges') {
      const ids = __IDS__, won = {};
      for (let i = 0; i < ids.length; i += 100) {
        const r = await send(`https://badges.roblox.com/v1/users/${uid}/badges/awarded-dates?badgeIds=${ids.slice(i, i + 100).join(',')}`);
        if (!r.ok) return post({ ok: false, error: `Roblox said no (${r.status}).` });
        for (const b of r.json.data || []) won[b.badgeId] = b.awardedDate;
      }
      return post({ ok: true, won });
    }
    if (what === 'spent') {
      const by = {}; let cursor = '__CURSOR__', n = 0, robux = 0, first = '', pages = 0, slow = false;
      for (; pages < 10; pages++) {
        const r = await send(`https://apis.roblox.com/transaction-records/v1/users/${uid}/transactions?limit=100&transactionType=Purchase&itemPricingType=PaidAndLimited${cursor ? '&cursor=' + encodeURIComponent(cursor) : ''}`);
        if (!r.ok) { if (!pages) return post({ ok: false, error: r.status === 429 ? 'Roblox asks for a short pause.' : `Roblox said no (${r.status}).` }); slow = true; break; }
        for (const t of r.json.data || []) {
          const cost = Math.abs((t.currency && t.currency.amount) || 0), d = t.details || {}, p = d.place || {}, u = p.universeId || 0, k = u ? 'g' + u : 'x';
          const o = by[k] || (by[k] = { u, name: u ? p.name || '' : '', robux: 0, n: 0 }); o.robux += cost; o.n++; n++; robux += cost; first = t.created || first;
        }
        cursor = r.json.nextPageCursor || ''; if (!cursor) { pages++; break; }
      }
      return post({ ok: true, n, robux, first, next: cursor, slow, games: Object.values(by) });
    }
    const [money, day, week, month, year, groups] = await Promise.all([get(`https://economy.roblox.com/v1/users/${uid}/currency`),
      ...['Day', 'Week', 'Month', 'Year'].map((t) => get(`https://apis.roblox.com/transaction-records/v1/users/${uid}/transaction-totals?timeFrame=${t}&transactionType=summary`).then((j) => j || get(`https://economy.roblox.com/v2/users/${uid}/transaction-totals?timeFrame=${t}&transactionType=summary`))),
      get(`https://groups.roblox.com/v2/users/${uid}/groups/roles`)]);
    const items = []; let cursor = '', open = true;
    for (let i = 0; i < 10; i++) { const j = await get(`https://inventory.roblox.com/v1/users/${uid}/assets/collectibles?limit=100&sortOrder=Desc${cursor ? '&cursor=' + cursor : ''}`); if (!j) { open = i > 0; break; } items.push(...(j.data || [])); cursor = j.nextPageCursor || ''; if (!cursor) break; }
    const mine = ((groups && groups.data) || []).filter((g) => g.role && g.role.rank === 255), funds = await Promise.all(mine.slice(0, 12).map((g) => get(`https://economy.roblox.com/v1/groups/${g.group.id}/currency`)));
    post({ ok: true, me: { id: uid, robux: money ? money.robux : null, totals: { day, week, month, year }, limiteds: open ? { n: items.length, more: !!cursor, rap: items.reduce((a, b) => a + (b.recentAveragePrice || 0), 0), top: items.sort((a, b) => (b.recentAveragePrice || 0) - (a.recentAveragePrice || 0)).slice(0, 18).map((x) => ({ id: x.assetId, name: x.name, rap: x.recentAveragePrice || 0, serial: x.serialNumber })) } : null,
      groups: ((groups && groups.data) || []).map((g) => { const i = mine.indexOf(g); return { id: g.group.id, name: g.group.name, members: g.group.memberCount, role: g.role.name, own: i >= 0, funds: i >= 0 && funds[i] ? funds[i].robux : null }; }) } });
  } catch (e) { post({ ok: false, error: 'Roblox could not be asked.' }); }
})();
""";

    async Task RobloxMine(JsonObject m)
    {
        var reply = new JsonObject { ["type"] = "robloxMine", ["token"] = m["token"]?.ToString() ?? "" };
        try
        {
            string id = m["id"]?.ToString() ?? "", what = m["what"]?.ToString() is "badges" or "spent" ? m["what"]!.ToString() : "me";
            if (id == "") throw new Exception("No Roblox account is saved.");
            var ids = new JsonArray((m["badges"] as JsonArray)?.Select(x => Long(x)).Where(x => x > 0).Take(500).Select(x => (JsonNode)x).ToArray() ?? []);
            var cursor = new string((m["cursor"]?.ToString() ?? "").Where(c => char.IsLetterOrDigit(c) || c is '_' or '-' or '=' or '+' or '/' or '.' or '|' or ':').ToArray());
            var info = await RunOnRoblox(id, MineScript.Replace("__CALL__", RobloxCallJs).Replace("__WHAT__", what).Replace("__IDS__", ids.ToJsonString()).Replace("__CURSOR__", cursor), "mine", 60000);
            foreach (var (k, v) in info) if (k != "kind") reply[k] = v?.DeepClone();
        }
        catch (Exception ex) { reply["ok"] = false; reply["error"] = ex.Message; StartupGuard.Log("Roblox, my account: " + ex.Message); }
        Send(reply);
    }
}
