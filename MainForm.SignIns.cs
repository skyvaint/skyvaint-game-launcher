using System.IO;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Web.WebView2.Core;

namespace Skyvaint;

// The Browser's sign-ins: cookies you bring over yourself (from Firefox, or from a file another browser exported), your
// email addresses on sign-in pages, and staying signed in. Cookies go straight into the engine's own locked store: they
// are never logged, sent to the page or kept in a file of skyvaint's. Passwords are the engine's business alone.
public sealed partial class MainForm
{
    sealed record BrCookie(string Name, string Value, string Domain, string Path, double Expires, bool Secure, bool HttpOnly, int SameSite);

    static List<BrCookie> BrFirefoxCookies(BrSource s) => BrReadDb(Path.Combine(s.Dir, "cookies.sqlite"), db =>
    {
        var list = new List<BrCookie>();
        using var c = db.CreateCommand();
        c.CommandText = "SELECT name, value, host, path, expiry, isSecure, isHttpOnly, sameSite FROM moz_cookies WHERE originAttributes = ''"; // no containers, no private windows
        using var r = c.ExecuteReader();
        while (r.Read())
        {
            double at = r.GetInt64(4);
            list.Add(new BrCookie(r.GetString(0), r.GetString(1), r.GetString(2), r.GetString(3), at > 1e11 ? at / 1000 : at, r.GetInt64(5) != 0, r.GetInt64(6) != 0, (int)r.GetInt64(7)));
        }
        return list;
    }, new List<BrCookie>());

    /// <summary>A cookies.txt, or the JSON list that cookie extensions export.</summary>
    static List<BrCookie> BrCookieFile(string file)
    {
        if (new FileInfo(file).Length > 30_000_000) throw new Exception("That file is too big to be a list of cookies.");
        var text = File.ReadAllText(file).TrimStart('\uFEFF', ' ', '\r', '\n', '\t');
        var list = new List<BrCookie>();
        if (text.StartsWith('[') || text.StartsWith('{'))
        {
            JsonNode? root;
            try { root = JsonNode.Parse(text); } catch (JsonException) { throw new Exception("That file could not be read as cookies."); }
            foreach (var o in (root as JsonArray ?? root?["cookies"] as JsonArray)?.OfType<JsonObject>() ?? [])
            {
                string T(string k) => o[k]?.ToString() ?? "";
                bool B(string k) => o[k] is JsonValue v && v.TryGetValue<bool>(out var b) && b;
                double at = (o["expirationDate"] ?? o["expires"]) is JsonValue e && e.TryGetValue<double>(out var d) ? d : 0;
                list.Add(new BrCookie(T("name"), T("value"), T("domain"), T("path"), at, B("secure"), B("httpOnly"), T("sameSite").ToLowerInvariant() switch { "strict" => 2, "none" or "no_restriction" => 0, _ => 1 }));
            }
            return list;
        }
        foreach (var raw in text.Split('\n'))
        {
            var line = raw.TrimEnd('\r');
            bool http = line.StartsWith("#HttpOnly_");
            if (http) line = line[10..]; else if (line.StartsWith('#')) continue;
            var p = line.Split('\t');
            if (p.Length < 7) continue;
            bool secure = p[3].Equals("TRUE", StringComparison.OrdinalIgnoreCase);
            list.Add(new BrCookie(p[5], p[6], p[0], p[2], double.TryParse(p[4], System.Globalization.CultureInfo.InvariantCulture, out var at) ? at : 0, secure, http, secure ? 0 : 1));
        }
        return list;
    }

    async Task WebCookies(JsonObject m, JsonObject reply)
    {
        try
        {
            List<BrCookie> list;
            if (m["id"]?.ToString() is { Length: > 0 } id)
            {
                var s = BrSources().FirstOrDefault(x => x.Id == id && x.Firefox) ?? throw new Exception("Only Firefox lets another program read its cookies. Use a cookie file for this one.");
                list = await Task.Run(() => BrFirefoxCookies(s));
            }
            else
            {
                using var ask = new OpenFileDialog { Title = "Choose the cookie file", Filter = "Cookies (*.txt;*.json)|*.txt;*.json", CheckFileExists = true };
                if (ask.ShowDialog(this) != DialogResult.OK) { reply["cancelled"] = true; Send(reply); return; }
                var file = ask.FileName;
                list = await Task.Run(() => BrCookieFile(file));
            }
            double now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
            int n = 0;
            var sites = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            await BrWithCore(core =>
            {
                foreach (var c in list)
                {
                    if (c.Name == "" || c.Domain == "" || (c.Expires > 0 && c.Expires < now)) continue;
                    try
                    {
                        var k = core.CookieManager.CreateCookie(c.Name, c.Value, c.Domain, c.Path == "" ? "/" : c.Path);
                        k.IsSecure = c.Secure;
                        k.IsHttpOnly = c.HttpOnly;
                        k.SameSite = c.SameSite switch { 2 => CoreWebView2CookieSameSiteKind.Strict, 0 when c.Secure => CoreWebView2CookieSameSiteKind.None, _ => CoreWebView2CookieSameSiteKind.Lax };
                        if (c.Expires > 0) k.Expires = DateTimeOffset.FromUnixTimeSeconds((long)Math.Min(c.Expires, now + 400 * 86400)).UtcDateTime;
                        core.CookieManager.AddOrUpdateCookie(k);
                        n++;
                        sites.Add(c.Domain.TrimStart('.'));
                    }
                    catch { } // one the engine does not take
                }
                return Task.CompletedTask;
            });
            if (n == 0) throw new Exception("No cookies that still work were found there.");
            reply["cookies"] = n;
            reply["sites"] = sites.Count;
        }
        catch (Exception ex) { reply["error"] = ex.Message; }
        Send(reply);
    }

    /// <summary>Puts an email address in the page's empty sign-in field. Only where you asked for it: from the menu, and
    /// from then on by itself on that same site. No other site gets to see it.</summary>
    static async Task BrFillMail(CoreWebView2 core, string mail)
    {
        if (mail == "" || !core.Source.StartsWith("https://", StringComparison.OrdinalIgnoreCase)) return;
        try
        {
            await core.ExecuteScriptAsync("(m=>{let n=0;const go=()=>{const i=[...document.querySelectorAll('input')].find(e=>!e.disabled&&!e.readOnly&&e.offsetWidth>0&&/^(email|text|)$/.test(e.getAttribute('type')||'')&&(e.type==='email'||/username|email/.test(e.autocomplete)||/e-?mail|user_?name|login|identifier/i.test(e.name+' '+e.id)));"
                + "if(!i){if(++n<12)setTimeout(go,500);return}if(i.value)return;Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(i,m);i.dispatchEvent(new Event('input',{bubbles:true}));i.dispatchEvent(new Event('change',{bubbles:true}))};go()})(" + JsonSerializer.Serialize(mail) + ")");
        }
        catch { }
    }

    /// <summary>After a page has loaded: your address where you used it before, and with "stay signed in" on, sign-ins
    /// that would end with the window last 30 days instead.</summary>
    async Task BrSignedIn(CoreWebView2 core)
    {
        try
        {
            var url = core.Source;
            if (!Uri.TryCreate(url, UriKind.Absolute, out var u) || u.Scheme != "https") return;
            if ((BrSet("mailSites") as JsonObject)?[u.Host.ToLowerInvariant()]?.ToString() is { Length: > 0 } mail) await BrFillMail(core, mail);
            if (!BrBool("stay", false)) return;
            foreach (var c in await core.CookieManager.GetCookiesAsync(url))
            {
                if (!c.IsSession) continue;
                c.Expires = DateTime.UtcNow.AddDays(30);
                core.CookieManager.AddOrUpdateCookie(c);
            }
        }
        catch { }
    }
}
