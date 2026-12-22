using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Skyvaint;

// Signing in to an MCP server, the way the MCP specification asks for it (OAuth 2.1): find out who signs people in for
// this server, register as a public program, open the person's own browser, and wait on this PC for the code. The password
// is typed on the site and never passes through here. What comes back is kept encrypted for this Windows account in
// data\mcpauth.bin, is sent to that one server only, and never reaches the page.
public static class McpAuth
{
    /// <summary>Where the encrypted file is. Set once at the start; empty means nothing is kept.</summary>
    public static string Folder = "";
    static string Store => Path.Combine(Folder, "mcpauth.bin");
    static readonly object gate = new();
    static JsonObject? all;
    static readonly ConcurrentDictionary<string, SemaphoreSlim> turns = new();
    static readonly HttpClient http = new(new SocketsHttpHandler { AllowAutoRedirect = false, AutomaticDecompression = DecompressionMethods.All }) { Timeout = TimeSpan.FromSeconds(20) };

    // ---------- what is kept ----------

    static JsonObject All()
    {
        if (all != null) return all;
        try { if (Folder != "" && File.Exists(Store)) all = JsonNode.Parse(ProtectedData.Unprotect(File.ReadAllBytes(Store), null, DataProtectionScope.CurrentUser)) as JsonObject; } catch { }
        return all ??= [];
    }
    static void Save()
    {
        if (Folder == "") return;
        var tmp = Store + ".tmp";
        File.WriteAllBytes(tmp, ProtectedData.Protect(Encoding.UTF8.GetBytes(All().ToJsonString()), null, DataProtectionScope.CurrentUser));
        File.Move(tmp, Store, true);
    }
    /// <summary>One key for each server address: without the query, so a changed option does not lose the sign-in.</summary>
    static string Key(string url) { var u = new Uri(url); return u.GetLeftPart(UriPartial.Path).TrimEnd('/'); }
    static JsonObject? Get(string url) { lock (gate) return All()[Key(url)] is JsonObject o ? (JsonObject)o.DeepClone() : null; }
    static void Put(string url, JsonObject? o) { lock (gate) { if (o == null) All().Remove(Key(url)); else All()[Key(url)] = o; Save(); } }

    public static bool Has(string url) { try { return Get(url)?["access"] != null; } catch { return false; } }

    // ---------- the token for a request ----------

    /// <summary>The access token for this server, renewed when it is about to end; null when not signed in.</summary>
    public static async Task<string?> Bearer(string url, bool renew, CancellationToken ct)
    {
        var t = Get(url);
        if (t?["access"] == null) return null;
        bool Old(JsonObject x) => x["until"] is { } u && (long)u < DateTimeOffset.UtcNow.ToUnixTimeSeconds() + 60;
        if (!renew && !Old(t)) return t["access"]!.ToString();
        if (t["refresh"] == null) return renew ? null : t["access"]!.ToString();
        // One renewal at a time: a refresh token often works only once.
        var turn = turns.GetOrAdd(Key(url), _ => new SemaphoreSlim(1, 1));
        await turn.WaitAsync(ct);
        try
        {
            var now = Get(url);
            if (now?["access"] == null) return null;
            if (now["access"]!.ToString() != t["access"]!.ToString()) return now["access"]!.ToString(); // renewed meanwhile
            var form = new Dictionary<string, string> { ["grant_type"] = "refresh_token", ["refresh_token"] = now["refresh"]!.ToString(), ["client_id"] = now["client"]!.ToString(), ["resource"] = now["resource"]!.ToString() };
            using var res = await http.PostAsync(now["token"]!.ToString(), new FormUrlEncodedContent(form), ct);
            var body = await Json(res, ct);
            if (!res.IsSuccessStatusCode || body?["access_token"] == null)
            {
                // Said no for good: forget it, so the page can offer a new sign-in. A server in trouble (5xx) is not a no.
                if ((int)res.StatusCode is 400 or 401) { Put(url, null); return null; }
                return renew ? null : now["access"]!.ToString();
            }
            Keep(now, body);
            Put(url, now);
            return now["access"]!.ToString();
        }
        finally { turn.Release(); }
    }

    static void Keep(JsonObject o, JsonObject answer)
    {
        o["access"] = answer["access_token"]!.ToString();
        if (answer["refresh_token"]?.ToString() is { Length: > 0 } r) o["refresh"] = r;
        if (double.TryParse(answer["expires_in"]?.ToString(), out var s)) o["until"] = DateTimeOffset.UtcNow.ToUnixTimeSeconds() + (long)s; else o.Remove("until");
    }

    // ---------- signing in ----------

    /// <summary>Goes through the whole sign-in. open gets the address for the person's browser.</summary>
    public static async Task SignIn(string url, Action<string> open, CancellationToken ct)
    {
        var server = Checked(url, url, "This server");
        var (meta, scope) = await FindResource(server, ct);
        var resource = meta["resource"]?.ToString() ?? url;
        var ru = Checked(resource, url, "The server's name for itself");
        if (ru.GetLeftPart(UriPartial.Authority) != server.GetLeftPart(UriPartial.Authority) || !server.AbsolutePath.StartsWith(ru.AbsolutePath.TrimEnd('/'), StringComparison.Ordinal))
            throw new InvalidOperationException("The server describes itself as another one, so signing in was stopped.");
        var issuer = (meta["authorization_servers"] as JsonArray)?.FirstOrDefault()?.ToString() ?? server.GetLeftPart(UriPartial.Authority);
        var auth = await FindIssuer(Checked(issuer, url, "The sign-in address"), ct);
        string Need(string k) => Checked(auth[k]?.ToString() ?? throw new InvalidOperationException($"The sign-in service does not say its {k.Replace('_', ' ')}."), url, k).ToString();
        string authorize = Need("authorization_endpoint"), token = Need("token_endpoint");
        if (auth["code_challenge_methods_supported"] is not JsonArray methods || !methods.Any(x => x?.ToString() == "S256")) throw new InvalidOperationException("The sign-in service has no protection for the code (PKCE), so signing in was stopped.");
        if (auth["registration_endpoint"] == null) throw new InvalidOperationException("The sign-in service does not let new programs register, so skyvaint utility cannot sign in there.");

        var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        try
        {
            var back = $"http://127.0.0.1:{((IPEndPoint)listener.LocalEndpoint).Port}/callback";
            if (scope == "") scope = string.Join(" ", ((meta["scopes_supported"] as JsonArray) ?? []).Select(x => x?.ToString()).Where(x => x != null));
            // Without this scope some services give no way to renew, and the sign-in is gone after an hour.
            if (scope != "" && !scope.Split(' ').Contains("offline_access") && auth["scopes_supported"] is JsonArray known && known.Any(x => x?.ToString() == "offline_access")) scope += " offline_access";
            var ask = new JsonObject { ["client_name"] = McpClient.ClientName, ["redirect_uris"] = new JsonArray(back), ["grant_types"] = new JsonArray("authorization_code", "refresh_token"), ["response_types"] = new JsonArray("code"), ["token_endpoint_auth_method"] = "none", ["application_type"] = "native" };
            if (scope != "") ask["scope"] = scope;
            using var reg = await http.PostAsync(Need("registration_endpoint"), new StringContent(ask.ToJsonString(), Encoding.UTF8, "application/json"), ct);
            var client = (await Json(reg, ct))?["client_id"]?.ToString();
            if (!reg.IsSuccessStatusCode || string.IsNullOrEmpty(client)) throw new InvalidOperationException($"The sign-in service did not accept skyvaint utility ({(int)reg.StatusCode}).");

            string verifier = Random(48), state = Random(24);
            var q = new Dictionary<string, string> { ["response_type"] = "code", ["client_id"] = client, ["redirect_uri"] = back, ["state"] = state, ["code_challenge"] = B64(SHA256.HashData(Encoding.ASCII.GetBytes(verifier))), ["code_challenge_method"] = "S256", ["resource"] = resource };
            if (scope != "") q["scope"] = scope;
            open(authorize + (authorize.Contains('?') ? "&" : "?") + string.Join("&", q.Select(kv => kv.Key + "=" + Uri.EscapeDataString(kv.Value))));

            var got = await WaitForCode(listener, state, ct);
            if (got.TryGetValue("iss", out var iss) && iss.TrimEnd('/') != (auth["issuer"]?.ToString() ?? "").TrimEnd('/')) throw new InvalidOperationException("The answer came from another sign-in service, so it was thrown away.");
            if (got.TryGetValue("error", out var err)) throw new InvalidOperationException(err == "access_denied" ? "You said no in the browser. Nothing was connected." : "The sign-in service said: " + (got.GetValueOrDefault("error_description") ?? err));
            var form = new Dictionary<string, string> { ["grant_type"] = "authorization_code", ["code"] = got.GetValueOrDefault("code") ?? "", ["redirect_uri"] = back, ["client_id"] = client, ["code_verifier"] = verifier, ["resource"] = resource };
            using var res = await http.PostAsync(token, new FormUrlEncodedContent(form), ct);
            var body = await Json(res, ct);
            if (!res.IsSuccessStatusCode || body?["access_token"] == null) throw new InvalidOperationException($"The sign-in could not be finished ({body?["error_description"] ?? body?["error"] ?? (int)res.StatusCode}).");
            var o = new JsonObject { ["client"] = client, ["token"] = token, ["resource"] = resource };
            if (auth["revocation_endpoint"]?.ToString() is { } rv) try { o["revoke"] = Checked(rv, url, "revocation").ToString(); } catch { }
            Keep(o, body);
            Put(url, o);
        }
        finally { listener.Stop(); }
    }

    /// <summary>Forgets the sign-in here, and tells the service that these tokens are no longer good.</summary>
    public static async Task SignOut(string url)
    {
        var t = Get(url);
        Put(url, null);
        if (t?["revoke"]?.ToString() is not { } revoke) return;
        foreach (var (kind, name) in new[] { ("refresh_token", "refresh"), ("access_token", "access") })
            if (t[name]?.ToString() is { } v)
                try { (await http.PostAsync(revoke, new FormUrlEncodedContent(new Dictionary<string, string> { ["token"] = v, ["token_type_hint"] = kind, ["client_id"] = t["client"]!.ToString() }))).Dispose(); } catch { }
    }

    // ---------- finding the way ----------

    /// <summary>Only https, or this PC itself when the server is on this PC too. An address a server hands us must not reach into the home network.</summary>
    static Uri Checked(string address, string server, string what)
    {
        if (!Uri.TryCreate(address, UriKind.Absolute, out var u) || u.UserInfo != "" || u.Fragment != "") throw new InvalidOperationException($"{what} is not a proper address.");
        bool home = new Uri(server).IsLoopback;
        if (u.Scheme == "https" && (home || !u.IsLoopback) && (home || !IPAddress.TryParse(u.Host.Trim('[', ']'), out _))) return u;
        if (u.Scheme == "http" && u.IsLoopback && home) return u;
        throw new InvalidOperationException($"{what} is not a safe (https) address.");
    }

    static async Task<(JsonObject meta, string scope)> FindResource(Uri server, CancellationToken ct)
    {
        string scope = "", told = "";
        using (var probe = new HttpRequestMessage(HttpMethod.Post, server) { Content = new StringContent("{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/call\",\"params\":{\"name\":\"\",\"arguments\":{}}}", Encoding.UTF8, "application/json") })
        {
            probe.Headers.Accept.ParseAdd("application/json"); probe.Headers.Accept.ParseAdd("text/event-stream");
            try
            {
                using var res = await http.SendAsync(probe, HttpCompletionOption.ResponseHeadersRead, ct);
                if (res.Headers.TryGetValues("WWW-Authenticate", out var h))
                {
                    var line = string.Join(", ", h);
                    told = Regex.Match(line, "resource_metadata=\"([^\"]+)\"").Groups[1].Value;
                    scope = Regex.Match(line, "\\bscope=\"([^\"]*)\"").Groups[1].Value;
                }
            }
            catch (HttpRequestException) { }
        }
        var root = server.GetLeftPart(UriPartial.Authority);
        foreach (var at in new[] { told, root + "/.well-known/oauth-protected-resource" + server.AbsolutePath.TrimEnd('/'), root + "/.well-known/oauth-protected-resource" }.Where(x => x != "").Distinct())
            if (await Read(Checked(at, server.ToString(), "The server's description"), ct) is { } o && (o["authorization_servers"] != null || o["resource"] != null)) return (o, scope);
        return (new JsonObject(), scope); // an older server: its own address signs people in
    }

    static async Task<JsonObject> FindIssuer(Uri issuer, CancellationToken ct)
    {
        string root = issuer.GetLeftPart(UriPartial.Authority), path = issuer.AbsolutePath.TrimEnd('/');
        foreach (var at in new[] { root + "/.well-known/oauth-authorization-server" + path, root + "/.well-known/openid-configuration" + path, root + path + "/.well-known/openid-configuration" }.Distinct())
            if (await Read(new Uri(at), ct) is { } o && o["authorization_endpoint"] != null)
            {
                if ((o["issuer"]?.ToString() ?? "").TrimEnd('/') != issuer.ToString().TrimEnd('/')) throw new InvalidOperationException("The sign-in service gives another name than expected, so signing in was stopped.");
                return o;
            }
        throw new InvalidOperationException("skyvaint utility could not find out how to sign in to this server.");
    }

    static async Task<JsonObject?> Read(Uri at, CancellationToken ct)
    {
        try { using var res = await http.GetAsync(at, ct); return res.IsSuccessStatusCode ? await Json(res, ct) : null; }
        catch (HttpRequestException) { return null; }
    }
    static async Task<JsonObject?> Json(HttpResponseMessage res, CancellationToken ct)
    {
        if (res.Content.Headers.ContentLength > 1_000_000) return null;
        try { return JsonNode.Parse(await res.Content.ReadAsStringAsync(ct)) as JsonObject; } catch (System.Text.Json.JsonException) { return null; }
    }

    // ---------- the way back ----------

    static async Task<Dictionary<string, string>> WaitForCode(TcpListener listener, string state, CancellationToken ct)
    {
        while (true)
        {
            using var c = await listener.AcceptTcpClientAsync(ct);
            try
            {
                using var one = CancellationTokenSource.CreateLinkedTokenSource(ct);
                one.CancelAfter(TimeSpan.FromSeconds(5)); // a connection that says nothing must not hold up the real one
                await using var s = c.GetStream();
                var buf = new byte[16384]; int n = 0;
                while (n < buf.Length && !Encoding.ASCII.GetString(buf, 0, n).Contains("\r\n\r\n"))
                {
                    var k = await s.ReadAsync(buf.AsMemory(n), one.Token);
                    if (k == 0) break;
                    n += k;
                }
                var target = Regex.Match(Encoding.ASCII.GetString(buf, 0, n), @"^GET (/callback\?[^ ]*) HTTP/1").Groups[1].Value;
                var q = new Dictionary<string, string>();
                foreach (var kv in (target == "" ? "" : target[(target.IndexOf('?') + 1)..]).Split('&', StringSplitOptions.RemoveEmptyEntries))
                {
                    var i = kv.IndexOf('=');
                    q[Uri.UnescapeDataString(i < 0 ? kv : kv[..i])] = i < 0 ? "" : Uri.UnescapeDataString(kv[(i + 1)..].Replace('+', ' '));
                }
                bool ours = q.TryGetValue("state", out var st) && CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(st), Encoding.UTF8.GetBytes(state)) && (q.ContainsKey("code") || q.ContainsKey("error"));
                var html = Encoding.UTF8.GetBytes(ours ? Page(q.ContainsKey("code") ? "You are signed in" : "Nothing was connected", "You can close this tab and go back to skyvaint utility.") : Page("Nothing here", "This address only waits for a sign-in."));
                await s.WriteAsync(Encoding.ASCII.GetBytes($"HTTP/1.1 {(ours ? "200 OK" : "404 Not Found")}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {html.Length}\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nContent-Security-Policy: default-src 'none'; style-src 'unsafe-inline'\r\nConnection: close\r\n\r\n"), one.Token);
                await s.WriteAsync(html, one.Token);
                await s.FlushAsync(one.Token);
                if (ours) return q;
            }
            catch (Exception ex) when (ex is IOException or SocketException or UriFormatException || ex is OperationCanceledException && !ct.IsCancellationRequested) { }
        }
    }

    static string Page(string title, string text) => $"<!doctype html><meta charset=utf-8><title>{title}</title><style>html{{height:100%;background:radial-gradient(circle at 50% 110%,#0b4a6b,#04060b 55%);color:#eaf6ff;font:300 18px Bahnschrift,system-ui}}body{{height:100%;margin:0;display:grid;place-content:center;text-align:center}}h1{{font-weight:300;font-size:44px;margin:0 0 8px}}p{{color:#9db4c4;margin:0}}</style><h1>{title}</h1><p>{text}</p>";
    static string Random(int bytes) => B64(RandomNumberGenerator.GetBytes(bytes));
    static string B64(byte[] b) => Convert.ToBase64String(b).TrimEnd('=').Replace('+', '-').Replace('/', '_');
}
