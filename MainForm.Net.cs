using System.Collections.Concurrent;
using System.Net;
using System.Net.Http;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Skyvaint;

// What the page may read from the internet by itself: Roblox's public data, and nothing else. The page cannot connect
// anywhere (its own rules forbid it), so it asks here. Only reading, only the addresses below, never with a sign-in.
//
//   net    {url, keep, fresh}   => net {ok, status, data, at, error}     keep: how many seconds an answer may be reused
//   sound  {id, account}        => sound {ok, url, bytes, error, need}   a Roblox sound as a file the page can play; with
//                                  need "account" when Roblox only gives it to someone signed in
//   rbxApi {fresh}              => rbxApi {ok, url, version, was, error} the engine's own list of classes, made small
public sealed partial class MainForm
{
    static readonly (string Host, Regex Path)[] NetAllowed =
    [
        ("apis.roblox.com", new(@"^/(toolbox-service/v1/(marketplace/\d+|items/details)|explore-api/v1/get-sort(s|-content)|search-api/omni-search|universes/v1/places/\d+/universe|game-passes/v1/universes/\d+/game-passes|developer-products/v2/universes/\d+/developerproducts|virtual-events/v1/universes/\d+/virtual-events)$")),
        ("develop.roblox.com", new(@"^/v1/universes/\d+/places$")),
        ("games.roblox.com", new(@"^/(v1/games(/votes|/\d+/(favorites/count|servers/Public))?|v2/games/\d+/media|v2/users/\d+/(games|favorite/games))$")),
        ("thumbnails.roblox.com", new(@"^/v1/(assets|places/gameicons|games/icons|games/multiget/thumbnails|badges/icons|game-passes|users/avatar-headshot|users/avatar|groups/icons)$")),
        ("badges.roblox.com", new(@"^/v1/(universes|users)/\d+/badges$")),
        ("economy.roblox.com", new(@"^/v2/assets/\d+/details$")),
        ("users.roblox.com", new(@"^/v1/users/\d+$")),
        ("groups.roblox.com", new(@"^/(v1/groups/\d+|v1/users/\d+/groups/roles)$")),
        ("friends.roblox.com", new(@"^/v1/users/\d+/(friends|followers|followings)/count$")),
        ("presence.roblox.com", new(@"^/v1/presence/last-online$")),
        ("devforum.roblox.com", new(@"^/(c/[a-z0-9/-]+/\d+\.json|t/\d+\.json)$")),
        ("4277980205320394.hostedstatus.com", new(@"^/1\.0/status/[0-9a-f]{24}$")),
        ("clientsettingscdn.roblox.com", new(@"^/v2/client-version/(WindowsPlayer|WindowsStudio64|MacPlayer|MacStudio)$")),
    ];

    static readonly HttpClient Net = new(new SocketsHttpHandler { AutomaticDecompression = DecompressionMethods.All, PooledConnectionLifetime = TimeSpan.FromMinutes(5), AllowAutoRedirect = false }) { Timeout = TimeSpan.FromSeconds(16), MaxResponseContentBufferSize = 6_000_000 };
    static readonly ConcurrentDictionary<string, (DateTime At, int Status, string Body)> netKept = new();
    static readonly SemaphoreSlim netGate = new(6, 6);

    static string PreviewDir => Path.Combine(DataSafety.Cache, "previews");

    bool OnNetMessage(JsonObject m)
    {
        switch (m["type"]?.ToString())
        {
            case "net": _ = NetRead(m); return true;
            case "sound": _ = SoundPreview(m); return true;
            case "rbxApi": _ = EngineApi(m); return true;
        }
        return false;
    }

    internal static bool NetMay(string url) =>
        Uri.TryCreate(url, UriKind.Absolute, out var u) && u.Scheme == "https" && u.IsDefaultPort && u.UserInfo == ""
        && NetAllowed.Any(a => a.Host.Equals(u.Host, StringComparison.OrdinalIgnoreCase) && a.Path.IsMatch(u.AbsolutePath));

    async Task NetRead(JsonObject m)
    {
        var url = m["url"]?.ToString() ?? "";
        var reply = new JsonObject { ["type"] = "net", ["token"] = m["token"]?.DeepClone() };
        try
        {
            if (!NetMay(url)) throw new InvalidOperationException("That address is not one skyvaint reads.");
            double keep = 60; try { keep = m["keep"]?.GetValue<double>() ?? 60; } catch { }
            var (at, status, body) = await NetGet(url, Math.Clamp(keep, 2, 86400), m["fresh"]?.GetValue<bool>() == true);
            reply["status"] = status;
            reply["at"] = new DateTimeOffset(at, TimeSpan.Zero).ToUnixTimeMilliseconds();
            reply["ok"] = status is >= 200 and < 300;
            if (body.Length > 0) try { reply["data"] = await Task.Run(() => JsonNode.Parse(body)); } catch { reply["ok"] = false; reply["error"] = "Roblox answered something unreadable."; }
            if (reply["ok"]?.GetValue<bool>() != true && reply["error"] == null)
                reply["error"] = status == 429 ? "Roblox asks for a short pause. Try again in a moment." : status == 404 ? "Roblox has nothing there." : $"Roblox answered {status}.";
        }
        catch (TaskCanceledException) { reply["ok"] = false; reply["error"] = "Roblox took too long to answer."; }
        catch (HttpRequestException) { reply["ok"] = false; reply["error"] = "Roblox can't be reached. Is the internet working?"; }
        catch (Exception ex) { reply["ok"] = false; reply["error"] = ex.Message; }
        Send(reply);
    }

    static async Task<(DateTime At, int Status, string Body)> NetGet(string url, double keep, bool fresh)
    {
        if (!fresh && netKept.TryGetValue(url, out var had) && DateTime.UtcNow - had.At < TimeSpan.FromSeconds(keep)) return had;
        await netGate.WaitAsync();
        try
        {
            for (int tries = 0; ; tries++)
            {
                using var res = await Net.GetAsync(url);
                int code = (int)res.StatusCode;
                if ((code == 429 || code >= 500) && tries < 2)
                {
                    var wait = res.Headers.RetryAfter?.Delta ?? TimeSpan.FromMilliseconds(700 * (tries + 1));
                    await Task.Delay(wait > TimeSpan.FromSeconds(5) ? TimeSpan.FromSeconds(5) : wait);
                    continue;
                }
                // Something slightly old is better than nothing while Roblox is busy.
                if (code == 429 && netKept.TryGetValue(url, out var old)) return old;
                var got = (DateTime.UtcNow, code, await res.Content.ReadAsStringAsync());
                if (code is >= 200 and < 300)
                {
                    netKept[url] = got;
                    if (netKept.Count > 240) foreach (var k in netKept.OrderBy(x => x.Value.At).Take(80).Select(x => x.Key).ToList()) netKept.TryRemove(k, out _);
                }
                return got;
            }
        }
        finally { netGate.Release(); }
    }

    // ---------- sounds ----------

    readonly SemaphoreSlim soundGate = new(3, 3);
    bool previewsTidied;

    async Task SoundPreview(JsonObject m)
    {
        long id = Long(m["id"]);
        var account = m["account"]?.ToString() ?? "";
        var reply = new JsonObject { ["type"] = "sound", ["token"] = m["token"]?.DeepClone(), ["id"] = id };
        await soundGate.WaitAsync();
        try
        {
            if (id <= 0) throw new InvalidOperationException("That is not a Roblox sound id.");
            Directory.CreateDirectory(PreviewDir);
            if (!previewsTidied) { previewsTidied = true; _ = Task.Run(TidyPreviews); }
            var have = Directory.EnumerateFiles(PreviewDir, id + ".*").FirstOrDefault(f => !f.EndsWith(".part"));
            if (have == null)
            {
                var (at, need) = await SoundAddress(id);
                if (at == null && need && account != "") at = await SoundAddressSignedIn(id, account);
                if (at == null)
                {
                    reply["ok"] = false;
                    if (need && account == "") reply["need"] = "account";
                    reply["error"] = need ? (account == "" ? "Roblox plays this one only for someone signed in." : "Roblox does not let this account hear it.") : "Roblox has no sound under that id.";
                    Send(reply);
                    return;
                }
                // Only from Roblox's own file servers.
                if (!Uri.TryCreate(at, UriKind.Absolute, out var u) || u.Scheme != "https" || !u.Host.EndsWith(".rbxcdn.com", StringComparison.OrdinalIgnoreCase)) throw new InvalidOperationException("The sound is kept somewhere skyvaint does not read from.");
                var bytes = await Net.GetByteArrayAsync(u);
                var kind = SoundKind(bytes) ?? throw new InvalidDataException("That id is not a sound.");
                have = Path.Combine(PreviewDir, id + kind);
                await File.WriteAllBytesAsync(have + ".part", bytes);
                File.Move(have + ".part", have, true);
            }
            reply["ok"] = true;
            reply["bytes"] = new FileInfo(have).Length;
            reply["url"] = $"https://{LibHost}/c/{Path.GetFileName(have)}";
        }
        catch (TaskCanceledException) { reply["ok"] = false; reply["error"] = "Roblox took too long to answer."; }
        catch (HttpRequestException) { reply["ok"] = false; reply["error"] = "The sound could not be fetched."; }
        catch (Exception ex) { reply["ok"] = false; reply["error"] = ex.Message; }
        finally { soundGate.Release(); }
        Send(reply);
    }

    static async Task<(string? Url, bool NeedsSignIn)> SoundAddress(long id)
    {
        using var res = await Net.GetAsync($"https://assetdelivery.roblox.com/v2/assetId/{id}");
        JsonNode? j = null; try { j = JsonNode.Parse(await res.Content.ReadAsStringAsync()); } catch { }
        var at = j?["locations"]?[0]?["location"]?.ToString();
        int why = 0; try { why = j?["errors"]?[0]?["code"]?.GetValue<int>() ?? 0; } catch { }
        return (at, at == null && (why is 401 or 403 || res.StatusCode is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden));
    }

    /// <summary>The same question, asked by a page where one of your saved Roblox accounts is signed in.</summary>
    async Task<string?> SoundAddressSignedIn(long id, string account)
    {
        var script = "(async () => { const post = (o) => chrome.webview.postMessage(o); try { const r = await fetch('https://assetdelivery.roblox.com/v2/assetId/" + id
            + "', { credentials: 'include' }); const j = await r.json(); const at = j.locations && j.locations[0] && j.locations[0].location; post({ kind: 'asset', ok: true, url: at || '' }); } catch (e) { post({ kind: 'asset', ok: false, error: String(e) }); } })()";
        try { var got = await RunOnRoblox(account, script, "asset", 15000); return got["url"]?.ToString() is { Length: > 0 } at ? at : null; }
        catch (Exception ex) { StartupGuard.Log("Sound preview with an account", ex); return null; }
    }

    internal static string? SoundKind(byte[] b)
    {
        if (b.Length < 12) return null;
        if (b[0] == 'O' && b[1] == 'g' && b[2] == 'g' && b[3] == 'S') return ".ogg";
        if ((b[0] == 'I' && b[1] == 'D' && b[2] == '3') || (b[0] == 0xFF && (b[1] & 0xE0) == 0xE0)) return ".mp3";
        if (b[0] == 'R' && b[1] == 'I' && b[2] == 'F' && b[3] == 'F' && b[8] == 'W' && b[9] == 'A') return ".wav";
        if (b[0] == 'f' && b[1] == 'L' && b[2] == 'a' && b[3] == 'C') return ".flac";
        if (b[4] == 'f' && b[5] == 't' && b[6] == 'y' && b[7] == 'p') return ".m4a";
        return null;
    }

    // Previews are only a cache: two weeks, or the newest 300 MB.
    static void TidyPreviews()
    {
        try
        {
            long sum = 0;
            foreach (var f in new DirectoryInfo(PreviewDir).EnumerateFiles().Where(f => !f.Name.StartsWith("api-")).OrderByDescending(f => f.LastWriteTimeUtc).ToList())
                if ((sum += f.Length) > 300_000_000 || DateTime.UtcNow - f.LastWriteTimeUtc > TimeSpan.FromDays(14) || f.Extension == ".part") try { f.Delete(); } catch { }
        }
        catch { }
    }

    // ---------- the engine's API ----------

    readonly SemaphoreSlim apiGate = new(1, 1);

    async Task EngineApi(JsonObject m)
    {
        var reply = new JsonObject { ["type"] = "rbxApi", ["token"] = m["token"]?.DeepClone() };
        await apiGate.WaitAsync();
        try
        {
            Directory.CreateDirectory(PreviewDir);
            var had = Directory.EnumerateFiles(PreviewDir, "api-*.json").OrderByDescending(File.GetLastWriteTimeUtc).ToList();
            string? guid = null;
            try { guid = JsonNode.Parse((await NetGet("https://clientsettingscdn.roblox.com/v2/client-version/WindowsStudio64", 3600, false)).Body)?["clientVersionUpload"]?.ToString(); }
            catch when (had.Count > 0) { } // without the internet the list from last time is fine
            guid = guid != null && Regex.IsMatch(guid, "^version-[0-9a-f]{8,32}$") ? guid : null;
            var file = guid != null ? Path.Combine(PreviewDir, $"api-{guid}.json") : had.FirstOrDefault();
            if (file == null) throw new HttpRequestException();
            if (!File.Exists(file))
            {
                // Downloaded once for each Studio version (about 8 MB), then kept as a tenth of that.
                using var big = new HttpClient(new SocketsHttpHandler { AutomaticDecompression = DecompressionMethods.All }) { Timeout = TimeSpan.FromSeconds(90) };
                await using var from = await big.GetStreamAsync($"https://setup.rbxcdn.com/{guid}-API-Dump.json");
                var before = had.FirstOrDefault();
                await Task.Run(() => RobloxDump.Make(from, before, file, guid!));
                foreach (var old in had.Skip(1)) try { File.Delete(old); } catch { }
            }
            reply["ok"] = true;
            reply["url"] = $"https://{LibHost}/c/{Path.GetFileName(file)}";
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException) { reply["ok"] = false; reply["error"] = "Roblox's API list can't be reached right now."; }
        catch (Exception ex) { StartupGuard.Log("Engine API list", ex); reply["ok"] = false; reply["error"] = ex.Message; }
        finally { apiGate.Release(); }
        Send(reply);
    }
}
