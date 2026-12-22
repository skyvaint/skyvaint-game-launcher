using System.Collections.Concurrent;
using System.Diagnostics;
using System.Net;
using System.Net.Http.Headers;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Skyvaint;

// A small MCP client: stdio (one JSON message per line), Streamable HTTP (POST, answered with JSON or an event stream,
// Mcp-Session-Id) and the older HTTP + SSE transport. It sends initialize (2025-11-25) first and switches to the
// 2026-07-28 way (no initialize, _meta on every request, server/discover) when the server refuses that.
// Values of environment variables and headers never leave this file: the page only sees their names.

/// <summary>One server as a settings file (or the user) describes it.</summary>
public sealed class McpServerDef
{
    public string Name = "", From = "", Kind = "stdio"; // stdio | http | sse
    public string Command = "", Url = "", Cwd = "";
    public List<string> Args = [];
    public Dictionary<string, string> Env = new(StringComparer.OrdinalIgnoreCase);
    public Dictionary<string, string> Headers = new(StringComparer.OrdinalIgnoreCase);
    /// <summary>Why it cannot start as written (a value VS Code asks for, no command), or "".</summary>
    public string Problem = "";

    public string Signature => Kind + "|" + Command + "|" + string.Join(" ", Args) + "|" + Url;

    /// <summary>What the page may see: no values of env or headers, and secrets in arguments or the address hidden.</summary>
    public JsonObject Public()
    {
        var o = new JsonObject
        {
            ["name"] = Name, ["from"] = From, ["kind"] = Kind,
            ["command"] = Kind == "stdio" ? McpSecrets.CommandLine(Command, Args) : "",
            ["url"] = Kind == "stdio" ? "" : McpSecrets.Url(Url),
            ["env"] = new JsonArray(Env.Keys.Select(k => (JsonNode)k).ToArray()),
            ["headers"] = new JsonArray(Headers.Keys.Select(k => (JsonNode)k).ToArray()),
        };
        if (Problem != "") o["problem"] = Problem;
        return o;
    }
}

/// <summary>A JSON-RPC error answered by the server.</summary>
public sealed class McpRpcException(int code, string message, JsonNode? data) : Exception(message)
{
    public int Code { get; } = code;
    public JsonNode? RpcData { get; } = data;
}

public sealed class McpClient : IDisposable
{
    public const string Classic = "2025-11-25", Stateless = "2026-07-28";
    public static string ClientName = "skyvaint utility";
    public static string ClientVersion = typeof(McpClient).Assembly.GetName().Version?.ToString(3) ?? "4.0.0";

    public McpServerDef Def { get; private set; }
    public string State { get; private set; } = "off"; // off | starting | on
    public string Error { get; private set; } = "";
    /// <summary>It would not start because it wants a sign-in.</summary>
    public bool SignInFirst { get; private set; }
    public string Protocol { get; private set; } = "";
    public bool NewStyle { get; private set; }
    public JsonObject? ServerInfo { get; private set; }
    public JsonObject? Capabilities { get; private set; }
    public string Instructions { get; private set; } = "";
    public JsonArray Tools { get; private set; } = [];
    public JsonArray Resources { get; private set; } = [];
    public JsonArray Prompts { get; private set; } = [];
    public int Running => pending.Count;

    /// <summary>Raised (on a worker thread) when the state, the tools or the error change.</summary>
    public event Action<McpClient>? Changed;

    readonly ConcurrentDictionary<string, TaskCompletionSource<JsonNode?>> pending = new();
    readonly LinkedList<string> log = new();
    CancellationTokenSource life = new();
    ITransport? io;
    int nextId;
    bool stopping;

    public McpClient(McpServerDef def) => Def = def;

    public void Redefine(McpServerDef def) { if (State == "off") Def = def; }

    // ---------- the log (stderr, and what the client saw); secrets of this server are hidden ----------

    public void Note(string line)
    {
        line = McpSecrets.Scrub(line, Def);
        if (line.Length > 600) line = line[..600] + "…";
        lock (log) { log.AddLast(DateTime.Now.ToString("HH:mm:ss") + "  " + line); while (log.Count > 300) log.RemoveFirst(); }
    }
    public List<string> RecentLog() { lock (log) return [.. log]; }

    // ---------- start and stop ----------

    public async Task StartAsync(TimeSpan timeout)
    {
        if (State != "off") return;
        stopping = false;
        life = new CancellationTokenSource();
        Error = ""; SignInFirst = false; Tools = []; Resources = []; Prompts = []; ServerInfo = null; Capabilities = null; NewStyle = false; Protocol = "";
        SetState("starting");
        try
        {
            if (Def.Problem != "") throw new InvalidOperationException(Def.Problem);
            io = Def.Kind switch
            {
                "http" => new HttpTransport(this, Def),
                "sse" => new SseTransport(this, Def),
                _ => new StdioTransport(this, Def),
            };
            using var cts = CancellationTokenSource.CreateLinkedTokenSource(life.Token);
            cts.CancelAfter(timeout);
            await io.OpenAsync(cts.Token);
            await Handshake(timeout, cts.Token);
            await RefreshLists(cts.Token);
            SetState("on");
        }
        catch (Exception ex)
        {
            if (State == "off") return; // stopped by the user, or the server went away (Lost said why)
            var why = ex is OperationCanceledException && !stopping ? $"It did not answer within {timeout.TotalSeconds:0} seconds." : Explain(ex);
            Note("Could not start: " + why);
            SignInFirst = Def.Kind != "stdio" && WantsSignIn(ex);
            Shutdown(why);
        }
    }

    public void Stop() { stopping = true; Shutdown(""); }

    void Shutdown(string error)
    {
        var t = io; io = null;
        foreach (var k in pending.Keys) if (pending.TryRemove(k, out var p)) p.TrySetException(new IOException(error != "" ? error : "The server was stopped."));
        try { life.Cancel(); } catch { }
        try { t?.Close(); } catch { }
        Tools = []; Resources = []; Prompts = [];
        Error = error;
        SetState("off");
    }

    internal CancellationToken Life => life.Token;

    /// <summary>Called by a transport when the server went away by itself. A transport of an earlier run is ignored.</summary>
    internal void Lost(ITransport from, string why)
    {
        if (stopping || State == "off" || !ReferenceEquals(io, from)) return;
        Note(why);
        Shutdown(why);
    }

    void SetState(string s) { State = s; try { Changed?.Invoke(this); } catch { } }

    public void Dispose() => Stop();

    // ---------- the handshake ----------

    async Task Handshake(TimeSpan timeout, CancellationToken ct)
    {
        var versions = new List<string> { Classic };
        for (int round = 0; round < 3; round++)
        {
            var version = versions[0];
            try
            {
                var r = await RequestAsync("initialize", new JsonObject
                {
                    ["protocolVersion"] = version,
                    ["capabilities"] = new JsonObject { ["roots"] = new JsonObject { ["listChanged"] = false } },
                    ["clientInfo"] = new JsonObject { ["name"] = ClientName, ["title"] = ClientName, ["version"] = ClientVersion },
                }, timeout, ct) as JsonObject;
                Protocol = r?["protocolVersion"]?.ToString() ?? version;
                ServerInfo = r?["serverInfo"] as JsonObject;
                Capabilities = r?["capabilities"] as JsonObject ?? [];
                Instructions = r?["instructions"]?.ToString() ?? "";
                await NotifyAsync("notifications/initialized", null, ct);
                Note($"Connected, protocol {Protocol}.");
                return;
            }
            catch (McpRpcException ex)
            {
                // -32022 lists the versions it speaks. One older than 2026-07-28 means: initialize again with it.
                var offered = Versions(ex.RpcData);
                Note($"initialize was refused ({ex.Code}: {ex.Message}){(offered.Count > 0 ? ", it speaks " + string.Join(", ", offered) : "")}.");
                var older = offered.Where(v => string.CompareOrdinal(v, Stateless) < 0 && v != version).OrderByDescending(v => v, StringComparer.Ordinal).FirstOrDefault();
                if (older != null && !offered.Any(v => string.CompareOrdinal(v, Stateless) >= 0)) { versions.Insert(0, older); continue; }
                break;
            }
        }
        // The 2026-07-28 way: no initialize, every request carries _meta, and server/discover says who it is.
        NewStyle = true;
        Protocol = Stateless;
        var d = await RequestAsync("server/discover", [], timeout, ct) as JsonObject;
        ServerInfo = (d?["serverInfo"] ?? d?["server"]) as JsonObject;
        Capabilities = d?["capabilities"] as JsonObject ?? [];
        Instructions = d?["instructions"]?.ToString() ?? "";
        Note("Connected the 2026-07-28 way.");
    }

    static List<string> Versions(JsonNode? data)
    {
        var list = new List<string>();
        void Walk(JsonNode? n, int depth)
        {
            if (n == null || depth > 3) return;
            if (n is JsonArray a) foreach (var x in a) Walk(x, depth + 1);
            else if (n is JsonObject o) foreach (var kv in o) Walk(kv.Value, depth + 1);
            else if (n is JsonValue v && v.TryGetValue<string>(out var s) && Regex.IsMatch(s, @"^\d{4}-\d{2}-\d{2}$")) list.Add(s);
        }
        Walk(data, 0);
        return list.Distinct().ToList();
    }

    bool Has(string capability) => NewStyle ? Capabilities?[capability] != null || Capabilities?.Count == 0 : Capabilities?[capability] != null;

    public async Task RefreshLists(CancellationToken ct)
    {
        Tools = Has("tools") || Capabilities?.Count == 0 ? await ListAll("tools/list", "tools", ct, quiet: !Has("tools")) : [];
        Resources = Has("resources") ? await ListAll("resources/list", "resources", ct, quiet: true) : [];
        Prompts = Has("prompts") ? await ListAll("prompts/list", "prompts", ct, quiet: true) : [];
    }

    async Task<JsonArray> ListAll(string method, string key, CancellationToken ct, bool quiet = false)
    {
        var all = new JsonArray();
        string? cursor = null;
        try
        {
            for (int page = 0; page < 50; page++)
            {
                var p = new JsonObject();
                if (cursor != null) p["cursor"] = cursor;
                var r = await RequestAsync(method, p, TimeSpan.FromSeconds(30), ct) as JsonObject;
                foreach (var x in (r?[key] as JsonArray) ?? []) all.Add(x?.DeepClone());
                cursor = r?["nextCursor"]?.ToString();
                if (string.IsNullOrEmpty(cursor)) break;
            }
        }
        catch (McpRpcException ex) when (quiet) { Note($"{method}: {ex.Message}"); }
        return all;
    }

    // ---------- what the page asks for ----------

    public async Task<JsonObject> CallToolAsync(string tool, JsonObject args, TimeSpan timeout, CancellationToken ct)
        => await RequestAsync("tools/call", new JsonObject { ["name"] = tool, ["arguments"] = args }, timeout, ct) as JsonObject ?? [];

    public async Task<JsonObject> ReadResourceAsync(string uri, TimeSpan timeout, CancellationToken ct)
        => await RequestAsync("resources/read", new JsonObject { ["uri"] = uri }, timeout, ct) as JsonObject ?? [];

    public async Task<JsonObject> GetPromptAsync(string name, JsonObject args, TimeSpan timeout, CancellationToken ct)
        => await RequestAsync("prompts/get", new JsonObject { ["name"] = name, ["arguments"] = args }, timeout, ct) as JsonObject ?? [];

    // ---------- JSON-RPC ----------

    public async Task<JsonNode?> RequestAsync(string method, JsonObject? p, TimeSpan timeout, CancellationToken ct)
    {
        var t = io ?? throw new IOException("The server is not running.");
        var id = Interlocked.Increment(ref nextId);
        var key = id.ToString();
        var tcs = new TaskCompletionSource<JsonNode?>(TaskCreationOptions.RunContinuationsAsynchronously);
        pending[key] = tcs;
        p ??= [];
        if (NewStyle) AddMeta(p);
        var msg = new JsonObject { ["jsonrpc"] = "2.0", ["id"] = id, ["method"] = method, ["params"] = p };
        using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct, life.Token);
        cts.CancelAfter(timeout);
        try
        {
            await t.SendAsync(msg, method, NameOf(method, p), cts.Token);
            using (cts.Token.Register(() => tcs.TrySetCanceled()))
                return await tcs.Task;
        }
        catch (OperationCanceledException) when (!life.IsCancellationRequested)
        {
            // Tell the server to stop working on it (not for initialize, which may not be cancelled).
            if (method != "initialize") _ = NotifyAsync("notifications/cancelled", new JsonObject { ["requestId"] = id, ["reason"] = ct.IsCancellationRequested ? "Cancelled by the user" : "Timed out" }, CancellationToken.None);
            if (!ct.IsCancellationRequested) throw new TimeoutException($"{method} got no answer within {timeout.TotalSeconds:0} seconds.");
            throw;
        }
        finally { pending.TryRemove(key, out _); }
    }

    static string NameOf(string method, JsonObject p) => method switch
    {
        "tools/call" or "prompts/get" => p["name"]?.ToString() ?? "",
        "resources/read" => p["uri"]?.ToString() ?? "",
        _ => "",
    };

    void AddMeta(JsonObject p)
    {
        var meta = p["_meta"] as JsonObject ?? [];
        meta["io.modelcontextprotocol/protocolVersion"] = Stateless;
        meta["io.modelcontextprotocol/clientCapabilities"] = new JsonObject();
        meta["io.modelcontextprotocol/clientInfo"] = new JsonObject { ["name"] = ClientName, ["version"] = ClientVersion };
        p["_meta"] = meta;
    }

    public async Task NotifyAsync(string method, JsonObject? p, CancellationToken ct)
    {
        var t = io;
        if (t == null) return;
        var msg = new JsonObject { ["jsonrpc"] = "2.0", ["method"] = method };
        if (p != null) msg["params"] = p;
        try { await t.SendAsync(msg, method, "", ct); } catch (Exception ex) { Note($"{method} not sent: {ex.Message}"); }
    }

    /// <summary>One message from the server: an answer, a request of its own, or a notification.</summary>
    internal void Receive(JsonNode? node)
    {
        if (node is JsonArray batch) { foreach (var n in batch) Receive(n); return; }
        if (node is not JsonObject m) return;
        var method = m["method"]?.ToString();
        var id = m["id"];
        if (method == null)
        {
            if (id != null && pending.TryRemove(id.ToString(), out var tcs))
            {
                if (m["error"] is JsonObject e)
                    tcs.TrySetException(new McpRpcException(int.TryParse(e["code"]?.ToString(), out var code) ? code : 0, e["message"]?.ToString() ?? "Error", e["data"]?.DeepClone()));
                else tcs.TrySetResult(m["result"]?.DeepClone());
            }
            return;
        }
        if (id != null) { _ = AnswerServer(id.DeepClone(), method, m["params"] as JsonObject); return; }
        switch (method)
        {
            case "notifications/tools/list_changed":
            case "notifications/resources/list_changed":
            case "notifications/prompts/list_changed":
                _ = Task.Run(async () => { try { await RefreshLists(life.Token); Changed?.Invoke(this); } catch { } });
                break;
            case "notifications/message":
                var d = m["params"]?["data"];
                Note($"[{m["params"]?["level"]}] {(d is JsonValue ? d.ToString() : d?.ToJsonString())}");
                break;
        }
    }

    // A server may ask things of us. We have no roots to offer, no model to sample and no one to ask (elicitation).
    async Task AnswerServer(JsonNode id, string method, JsonObject? p)
    {
        var reply = new JsonObject { ["jsonrpc"] = "2.0", ["id"] = id };
        switch (method)
        {
            case "ping": reply["result"] = new JsonObject(); break;
            case "roots/list": reply["result"] = new JsonObject { ["roots"] = new JsonArray() }; break;
            default: reply["error"] = new JsonObject { ["code"] = -32601, ["message"] = $"{ClientName} does not support {method}." }; break;
        }
        try { if (io is { } t) await t.SendAsync(reply, "", "", life.Token); } catch { }
    }

    /// <summary>True when the server answered 401: signing in may help.</summary>
    public static bool WantsSignIn(Exception? ex) { for (; ex != null; ex = ex.InnerException) if (ex is HttpRequestException { StatusCode: HttpStatusCode.Unauthorized }) return true; return false; }

    public static string Explain(Exception ex)
    {
        while (ex is AggregateException { InnerException: { } inner }) ex = inner;
        return ex switch
        {
            McpRpcException r => $"{r.Message} (error {r.Code})",
            HttpRequestException h when h.StatusCode == HttpStatusCode.Unauthorized => "The server wants you to sign in first.",
            HttpRequestException h when h.StatusCode == HttpStatusCode.Forbidden => "The server said no (403).",
            HttpRequestException h when h.StatusCode != null => $"The server answered {(int)h.StatusCode.Value} {h.StatusCode.Value}.",
            HttpRequestException h => "The server could not be reached: " + h.Message,
            _ => ex.Message,
        };
    }

    // ---------- transports ----------

    internal interface ITransport
    {
        Task OpenAsync(CancellationToken ct);
        Task SendAsync(JsonObject msg, string method, string name, CancellationToken ct);
        void Close();
    }

    sealed class StdioTransport(McpClient c, McpServerDef d) : ITransport
    {
        Process? p;
        readonly SemaphoreSlim gate = new(1, 1);
        static readonly UTF8Encoding Utf8 = new(false);

        public Task OpenAsync(CancellationToken ct)
        {
            var psi = McpLaunch.StartInfo(d);
            psi.RedirectStandardInput = psi.RedirectStandardOutput = psi.RedirectStandardError = true;
            psi.UseShellExecute = false;
            psi.CreateNoWindow = true; // no console window for the server
            psi.StandardInputEncoding = psi.StandardOutputEncoding = psi.StandardErrorEncoding = Utf8;
            var proc = p = new Process { StartInfo = psi, EnableRaisingEvents = true };
            var said = "";
            proc.ErrorDataReceived += (_, e) => { if (e.Data is { Length: > 0 } line) { c.Note(line); if (line.Trim() is { Length: > 3 } l) said = l; } };
            proc.Exited += async (_, _) =>
            {
                int code = -1; try { code = proc.ExitCode; } catch { }
                await Task.Delay(200); // its last words may still be on the way
                var last = McpSecrets.Scrub(said, d);
                c.Lost(this, $"The server stopped (exit code {code}). " + (last == "" ? "Its log may say why." : "It said: " + (last.Length > 200 ? last[..200] + "…" : last)));
            };
            if (!proc.Start()) throw new IOException("The server did not start.");
            ChildJob.Add(proc); // ends with Skyvaint Utility, whatever way it ends
            c.Note($"Started {Path.GetFileName(psi.FileName)}, process {proc.Id}.");
            proc.BeginErrorReadLine();
            _ = Task.Run(ReadLoop);
            return Task.CompletedTask;
        }

        async Task ReadLoop()
        {
            var r = p!.StandardOutput;
            try
            {
                while (await r.ReadLineAsync() is { } line)
                {
                    if (line.Length == 0) continue;
                    JsonNode? n;
                    try { n = JsonNode.Parse(line); }
                    catch { c.Note("Not JSON on stdout: " + line); continue; }
                    c.Receive(n);
                }
            }
            catch (Exception ex) { c.Note("Reading stopped: " + ex.Message); }
        }

        public async Task SendAsync(JsonObject msg, string method, string name, CancellationToken ct)
        {
            var proc = p ?? throw new IOException("The server is not running.");
            var line = msg.ToJsonString() + "\n";
            await gate.WaitAsync(ct);
            try
            {
                if (proc.HasExited) throw new IOException("The server has stopped.");
                await proc.StandardInput.WriteAsync(line.AsMemory(), ct);
                await proc.StandardInput.FlushAsync(ct);
            }
            finally { gate.Release(); }
        }

        public void Close()
        {
            var proc = p; p = null;
            if (proc == null) return;
            // Closing stdin asks it to end; anything still there after a moment is ended with all it started.
            try { proc.StandardInput.Close(); } catch { }
            try { if (!proc.WaitForExit(1500)) proc.Kill(entireProcessTree: true); } catch { }
            try { proc.Dispose(); } catch { }
        }
    }

    sealed class HttpTransport(McpClient c, McpServerDef d) : ITransport
    {
        readonly HttpClient http = McpLaunch.Http(d);
        string? session;
        public Task OpenAsync(CancellationToken ct) => Task.CompletedTask;

        public Task SendAsync(JsonObject msg, string method, string name, CancellationToken ct) => SendAsync(msg, method, name, false, ct);
        async Task SendAsync(JsonObject msg, string method, string name, bool again, CancellationToken ct)
        {
            using var req = new HttpRequestMessage(HttpMethod.Post, d.Url) { Content = new StringContent(msg.ToJsonString(), Encoding.UTF8, "application/json") };
            req.Headers.Accept.ParseAdd("application/json");
            req.Headers.Accept.ParseAdd("text/event-stream");
            if (session != null) req.Headers.TryAddWithoutValidation("Mcp-Session-Id", session);
            if (c.Protocol != "") req.Headers.TryAddWithoutValidation("MCP-Protocol-Version", c.Protocol);
            if (c.NewStyle)
            {
                if (method != "") req.Headers.TryAddWithoutValidation("Mcp-Method", method);
                if (name != "") req.Headers.TryAddWithoutValidation("Mcp-Name", name);
            }
            // The person's sign-in to this server, unless the settings bring a key of their own.
            bool own = d.Headers.ContainsKey("Authorization");
            if (!own && await McpAuth.Bearer(d.Url, again, ct) is { } bearer) req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", bearer);
            var res = await http.SendAsync(req, HttpCompletionOption.ResponseHeadersRead, ct);
            if (res.StatusCode == HttpStatusCode.Unauthorized && !own && !again && req.Headers.Authorization != null) { res.Dispose(); await SendAsync(msg, method, name, true, ct); return; }
            if (res.StatusCode == HttpStatusCode.Unauthorized) { res.Dispose(); throw new HttpRequestException(null, null, HttpStatusCode.Unauthorized); }
            if (res.Headers.TryGetValues("Mcp-Session-Id", out var sid)) session = sid.FirstOrDefault() ?? session;
            if (res.StatusCode == HttpStatusCode.Accepted || res.StatusCode == HttpStatusCode.NoContent) { res.Dispose(); return; }
            var type = res.Content.Headers.ContentType?.MediaType ?? "";
            if (!res.IsSuccessStatusCode)
            {
                // A JSON-RPC error in the body is an answer (initialize refused, for example); anything else is a failure.
                string body = "";
                try { body = await res.Content.ReadAsStringAsync(ct); } catch { }
                res.Dispose();
                if (res.StatusCode == HttpStatusCode.NotFound && session != null && method != "initialize") { session = null; throw new IOException("The server forgot this session (404). Switch it off and on again."); }
                JsonNode? n = null;
                try { n = JsonNode.Parse(body); } catch { }
                if (n is JsonObject o && o["error"] != null && msg["id"] != null) { o["id"] ??= msg["id"]!.DeepClone(); c.Receive(o); return; }
                throw new HttpRequestException(null, null, res.StatusCode);
            }
            if (type == "text/event-stream") { _ = Task.Run(() => Events(res, msg["id"]?.ToString(), c.Life)); return; }
            using (res)
            {
                var text = await res.Content.ReadAsStringAsync(ct);
                if (text.Trim().Length == 0) return;
                c.Receive(JsonNode.Parse(text));
            }
        }

        async Task Events(HttpResponseMessage res, string? id, CancellationToken ct)
        {
            using (res)
            {
                try
                {
                    using var s = await res.Content.ReadAsStreamAsync(ct);
                    await McpLaunch.ReadEvents(s, (ev, data) =>
                    {
                        if (ev != "message" && ev != "") return true;
                        JsonNode? n = null;
                        try { n = JsonNode.Parse(data); } catch { c.Note("Not JSON in the stream: " + data); }
                        c.Receive(n);
                        // The stream for one request ends with its answer.
                        return !(id != null && n is JsonObject o && o["method"] == null && o["id"]?.ToString() == id);
                    }, ct);
                }
                catch (Exception ex) when (ex is not OperationCanceledException) { c.Note("The answer stream broke: " + ex.Message); }
            }
        }

        public void Close()
        {
            var sid = session; session = null;
            if (sid != null)
            {
                // Ends the session on the server, without waiting long for it.
                try
                {
                    using var req = new HttpRequestMessage(HttpMethod.Delete, d.Url);
                    req.Headers.TryAddWithoutValidation("Mcp-Session-Id", sid);
                    http.SendAsync(req).Wait(1500);
                }
                catch { }
            }
            http.Dispose();
        }
    }

    // The transport of 2024-11-05: a GET opens an event stream whose first event names where to POST.
    sealed class SseTransport(McpClient c, McpServerDef d) : ITransport
    {
        readonly HttpClient http = McpLaunch.Http(d, longLived: true);
        readonly CancellationTokenSource stop = new();
        Uri? post;

        public async Task OpenAsync(CancellationToken ct)
        {
            var ready = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            var req = new HttpRequestMessage(HttpMethod.Get, d.Url);
            req.Headers.Accept.ParseAdd("text/event-stream");
            var res = await http.SendAsync(req, HttpCompletionOption.ResponseHeadersRead, ct);
            res.EnsureSuccessStatusCode();
            _ = Task.Run(async () =>
            {
                try
                {
                    using (res)
                    using (var s = await res.Content.ReadAsStreamAsync(stop.Token))
                        await McpLaunch.ReadEvents(s, (ev, data) =>
                        {
                            if (ev == "endpoint") { post = new Uri(new Uri(d.Url), data.Trim()); ready.TrySetResult(); }
                            else if (ev == "message" || ev == "")
                            {
                                try { c.Receive(JsonNode.Parse(data)); } catch { c.Note("Not JSON in the stream: " + data); }
                            }
                            return true;
                        }, stop.Token);
                    c.Lost(this, "The server closed its event stream.");
                }
                catch (Exception ex) when (!stop.IsCancellationRequested) { ready.TrySetException(ex); c.Lost(this, "The event stream broke: " + ex.Message); }
            });
            using (ct.Register(() => ready.TrySetCanceled()))
                await ready.Task;
        }

        public async Task SendAsync(JsonObject msg, string method, string name, CancellationToken ct)
        {
            var to = post ?? throw new IOException("The server has not said where to send messages.");
            using var res = await http.PostAsync(to, new StringContent(msg.ToJsonString(), Encoding.UTF8, "application/json"), ct);
            res.EnsureSuccessStatusCode();
        }

        public void Close() { try { stop.Cancel(); } catch { } http.Dispose(); }
    }
}

/// <summary>Turning a definition into a process or an HTTP client.</summary>
static class McpLaunch
{
    /// <summary>PATH as this program got it, plus what was installed since it started.</summary>
    public static string FullPath()
    {
        string Of(EnvironmentVariableTarget t) { try { return Environment.GetEnvironmentVariable("PATH", t) ?? ""; } catch { return ""; } }
        return string.Join(';', new[] { Of(EnvironmentVariableTarget.Process), Of(EnvironmentVariableTarget.User), Of(EnvironmentVariableTarget.Machine) }
            .SelectMany(p => p.Split(';', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)).Distinct(StringComparer.OrdinalIgnoreCase));
    }

    /// <summary>Says what to install when a program is not there.</summary>
    static FileNotFoundException Missing(string command)
    {
        var name = Path.GetFileNameWithoutExtension(command.Trim().Trim('"')).ToLowerInvariant();
        var need = name switch { "npx" or "npm" or "node" => "Node.js", "uvx" or "uv" => "uv", "docker" => "Docker Desktop", "python" or "python3" or "py" => "Python", "bunx" or "bun" => "Bun", "deno" => "Deno", _ => "" };
        return new FileNotFoundException(need == "" ? $"Could not find the program “{command}”. Is it installed, and on PATH?" : $"This server needs {need}, which is not installed on this PC. Install it, then switch the server on again.");
    }

    public static ProcessStartInfo StartInfo(McpServerDef d)
    {
        if (d.Command.Trim() == "") throw new InvalidOperationException("This server has no command.");
        var env = new Dictionary<string, string?>(StringComparer.OrdinalIgnoreCase);
        foreach (System.Collections.DictionaryEntry e in Environment.GetEnvironmentVariables()) env[e.Key.ToString()!] = e.Value?.ToString();
        env["PATH"] = FullPath();
        foreach (var kv in d.Env) env[kv.Key] = kv.Value;
        var cwd = d.Cwd != "" && Directory.Exists(d.Cwd) ? d.Cwd : Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
        var exe = Resolve(d.Command, env.GetValueOrDefault("PATH") ?? "", env.GetValueOrDefault("PATHEXT") ?? ".COM;.EXE;.BAT;.CMD", cwd)
                  ?? throw Missing(d.Command);
        // "cmd /c npx …" would start and then only say that npx is not recognized.
        if (Path.GetFileNameWithoutExtension(exe).Equals("cmd", StringComparison.OrdinalIgnoreCase) && d.Args.FindIndex(a => a.Equals("/c", StringComparison.OrdinalIgnoreCase)) is >= 0 and var at && at + 1 < d.Args.Count
            && d.Args[at + 1].Trim().ToLowerInvariant() is "npx" or "npm" or "node" or "uvx" or "uv" or "docker" or "python" or "bunx" or "deno"
            && Resolve(d.Args[at + 1], env["PATH"] ?? "", env.GetValueOrDefault("PATHEXT") ?? ".COM;.EXE;.BAT;.CMD", cwd) == null) throw Missing(d.Args[at + 1]);
        ProcessStartInfo psi;
        var ext = Path.GetExtension(exe).ToLowerInvariant();
        if (ext is ".cmd" or ".bat")
        {
            // Batch files (npx.cmd, uvx.cmd...) run through cmd. With /s the outer quotes go and the rest stays as is.
            var comspec = Environment.GetEnvironmentVariable("ComSpec") is { Length: > 0 } cs ? cs : Path.Combine(Environment.SystemDirectory, "cmd.exe");
            var line = string.Join(" ", new[] { exe }.Concat(d.Args).Select(Quote));
            psi = new ProcessStartInfo(comspec, $"/d /s /c \"{line}\"");
        }
        else
        {
            psi = new ProcessStartInfo(exe);
            foreach (var a in d.Args) psi.ArgumentList.Add(a);
        }
        psi.WorkingDirectory = cwd;
        psi.Environment.Clear();
        foreach (var kv in env) if (kv.Value != null) psi.Environment[kv.Key] = kv.Value;
        return psi;
    }

    /// <summary>Finds a program the way a command prompt would: a full path, or each PATH folder with each PATHEXT.</summary>
    public static string? Resolve(string command, string path, string pathext, string cwd)
    {
        command = command.Trim().Trim('"');
        var exts = pathext.Split(';', StringSplitOptions.RemoveEmptyEntries);
        IEnumerable<string> Candidates(string baseName) => Path.HasExtension(baseName) && exts.Contains(Path.GetExtension(baseName), StringComparer.OrdinalIgnoreCase) ? [baseName] : exts.Select(e => baseName + e).Prepend(baseName);
        if (Path.IsPathRooted(command) || command.Contains('\\') || command.Contains('/'))
        {
            var full = Path.IsPathRooted(command) ? command : Path.GetFullPath(Path.Combine(cwd, command));
            return Candidates(full).FirstOrDefault(f => File.Exists(f) && Path.HasExtension(f));
        }
        foreach (var dir in path.Split(';', StringSplitOptions.RemoveEmptyEntries).Prepend(cwd))
        {
            string folder;
            try { folder = Environment.ExpandEnvironmentVariables(dir.Trim().Trim('"')); } catch { continue; }
            foreach (var f in Candidates(Path.Combine(folder, command)))
                if (Path.HasExtension(f) && File.Exists(f)) return f;
        }
        return null;
    }

    public static string Quote(string a)
    {
        if (a.Length > 0 && a.IndexOfAny([' ', '\t', '"', '&', '|', '<', '>', '^', '(', ')']) < 0) return a;
        var sb = new StringBuilder("\"");
        int slashes = 0;
        foreach (var ch in a)
        {
            if (ch == '\\') { slashes++; continue; }
            if (ch == '"') { sb.Append('\\', slashes * 2 + 1); sb.Append('"'); }
            else { sb.Append('\\', slashes); sb.Append(ch); }
            slashes = 0;
        }
        sb.Append('\\', slashes * 2);
        return sb.Append('"').ToString();
    }

    public static HttpClient Http(McpServerDef d, bool longLived = false)
    {
        var h = new HttpClient(new SocketsHttpHandler { AutomaticDecompression = DecompressionMethods.All, PooledConnectionLifetime = TimeSpan.FromMinutes(5) }) { Timeout = Timeout.InfiniteTimeSpan };
        h.DefaultRequestHeaders.UserAgent.Add(new ProductInfoHeaderValue("SkyvaintUtility", McpClient.ClientVersion));
        foreach (var kv in d.Headers) h.DefaultRequestHeaders.TryAddWithoutValidation(kv.Key, kv.Value);
        return h;
    }

    /// <summary>Reads server-sent events; onEvent returns false to stop.</summary>
    public static async Task ReadEvents(Stream s, Func<string, string, bool> onEvent, CancellationToken ct)
    {
        using var r = new StreamReader(s, Encoding.UTF8);
        string ev = ""; var data = new StringBuilder();
        while (!ct.IsCancellationRequested && await r.ReadLineAsync(ct) is { } line)
        {
            if (line.Length == 0)
            {
                if (data.Length > 0 && !onEvent(ev, data.ToString())) return;
                ev = ""; data.Clear();
                continue;
            }
            if (line[0] == ':') continue;
            var i = line.IndexOf(':');
            var field = i < 0 ? line : line[..i];
            var value = i < 0 ? "" : line[(i + 1)..].TrimStart(' ');
            if (field == "event") ev = value;
            else if (field == "data") { if (data.Length > 0) data.Append('\n'); data.Append(value); }
        }
        if (data.Length > 0) onEvent(ev, data.ToString());
    }
}

/// <summary>Keeps secrets out of what the page sees.</summary>
static class McpSecrets
{
    static readonly Regex Secretish = new(@"(key|token|secret|password|passwd|pwd|auth|bearer|credential|cookie|session)", RegexOptions.IgnoreCase);
    static readonly Regex LongOpaque = new(@"^[A-Za-z0-9_\-\.=+/]{28,}$");

    public static string CommandLine(string command, List<string> args)
    {
        var shown = new List<string> { command };
        bool hideNext = false;
        foreach (var a in args)
        {
            if (hideNext) { shown.Add("••••"); hideNext = false; continue; }
            var eq = a.IndexOf('=');
            if (a.StartsWith('-') && Secretish.IsMatch(eq > 0 ? a[..eq] : a)) { if (eq > 0) shown.Add(a[..(eq + 1)] + "••••"); else { shown.Add(a); hideNext = true; } continue; }
            if (eq > 0 && Secretish.IsMatch(a[..eq])) { shown.Add(a[..(eq + 1)] + "••••"); continue; }
            if (LongOpaque.IsMatch(a) && !a.Contains('/') && !a.Contains('\\') && !a.Contains('@')) { shown.Add("••••"); continue; }
            shown.Add(a);
        }
        return string.Join(" ", shown.Select(x => x.Contains(' ') ? $"\"{x}\"" : x));
    }

    public static string Url(string url)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var u)) return url;
        var query = u.Query.TrimStart('?');
        var shown = query == "" ? "" : "?" + string.Join("&", query.Split('&').Select(kv => { var i = kv.IndexOf('='); return i > 0 ? kv[..(i + 1)] + "…" : kv; }));
        return $"{u.Scheme}://{u.Authority}{u.AbsolutePath}{shown}";
    }

    /// <summary>Hides this server's env and header values wherever they show up in a line of text.</summary>
    public static string Scrub(string text, McpServerDef d)
    {
        foreach (var v in d.Env.Values.Concat(d.Headers.Values).Concat(d.Headers.Values.Select(h => h.Split(' ').Last())))
            if (v.Length >= 6) text = text.Replace(v, "••••", StringComparison.Ordinal);
        return text;
    }
}

/// <summary>A Windows job object that ends every server, and all they started, when Skyvaint Utility ends.</summary>
static class ChildJob
{
    static IntPtr job;
    static readonly object gate = new();

    public static void Add(Process p)
    {
        try
        {
            lock (gate)
            {
                if (job == IntPtr.Zero)
                {
                    job = CreateJobObject(IntPtr.Zero, null);
                    var info = new JOBOBJECT_EXTENDED_LIMIT_INFORMATION { BasicLimitInformation = new JOBOBJECT_BASIC_LIMIT_INFORMATION { LimitFlags = 0x2000 /* KILL_ON_JOB_CLOSE */ } };
                    int size = Marshal.SizeOf<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>();
                    var ptr = Marshal.AllocHGlobal(size);
                    try { Marshal.StructureToPtr(info, ptr, false); SetInformationJobObject(job, 9 /* ExtendedLimitInformation */, ptr, (uint)size); }
                    finally { Marshal.FreeHGlobal(ptr); }
                }
                AssignProcessToJobObject(job, p.Handle);
            }
        }
        catch { } // the Kill on Stop still ends it
    }

    [StructLayout(LayoutKind.Sequential)]
    struct JOBOBJECT_BASIC_LIMIT_INFORMATION { public long PerProcessUserTimeLimit, PerJobUserTimeLimit; public uint LimitFlags; public UIntPtr MinimumWorkingSetSize, MaximumWorkingSetSize; public uint ActiveProcessLimit; public UIntPtr Affinity; public uint PriorityClass, SchedulingClass; }
    [StructLayout(LayoutKind.Sequential)]
    struct IO_COUNTERS { public ulong ReadOperationCount, WriteOperationCount, OtherOperationCount, ReadTransferCount, WriteTransferCount, OtherTransferCount; }
    [StructLayout(LayoutKind.Sequential)]
    struct JOBOBJECT_EXTENDED_LIMIT_INFORMATION { public JOBOBJECT_BASIC_LIMIT_INFORMATION BasicLimitInformation; public IO_COUNTERS IoInfo; public UIntPtr ProcessMemoryLimit, JobMemoryLimit, PeakProcessMemoryUsed, PeakJobMemoryUsed; }

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr CreateJobObject(IntPtr attributes, string? name);
    [DllImport("kernel32.dll")] static extern bool SetInformationJobObject(IntPtr job, int infoClass, IntPtr info, uint length);
    [DllImport("kernel32.dll")] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
}

/// <summary>Finds MCP servers already set up in Claude, Claude Code, VS Code and Cursor. Only reads those files.</summary>
public static class McpDiscovery
{
    static readonly JsonDocumentOptions Loose = new() { CommentHandling = JsonCommentHandling.Skip, AllowTrailingCommas = true };

    public static List<McpServerDef> Find(IEnumerable<string> workFolders)
    {
        var found = new List<McpServerDef>();
        string appData = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);

        // Claude (the desktop app), also the copy Windows keeps for the Store version.
        var claudeFiles = new List<string> { Path.Combine(appData, "Claude", "claude_desktop_config.json") };
        try
        {
            var packages = Path.Combine(local, "Packages");
            if (Directory.Exists(packages))
                foreach (var dir in Directory.EnumerateDirectories(packages, "Claude_*"))
                    claudeFiles.Add(Path.Combine(dir, "LocalCache", "Roaming", "Claude", "claude_desktop_config.json"));
        }
        catch { }
        foreach (var f in claudeFiles) Add(found, Read(f)?["mcpServers"], "Claude", null);

        // Claude Code: ~/.claude.json (user and per project), ~/.claude/settings.json, and .mcp.json in Work's folders.
        var cc = Read(Path.Combine(home, ".claude.json"));
        Add(found, cc?["mcpServers"], "Claude Code", null);
        foreach (var kv in (cc?["projects"] as JsonObject) ?? [])
            Add(found, kv.Value?["mcpServers"], $"Claude Code, {Short(kv.Key)}", kv.Key);
        Add(found, Read(Path.Combine(home, ".claude", "settings.json"))?["mcpServers"], "Claude Code", null);
        foreach (var folder in workFolders.Distinct(StringComparer.OrdinalIgnoreCase))
            Add(found, Read(Path.Combine(folder, ".mcp.json"))?["mcpServers"], $".mcp.json in {Short(folder)}", folder);

        // VS Code: mcp.json ("servers") and settings.json ("mcp": {"servers"}).
        var code = Path.Combine(appData, "Code", "User");
        Add(found, Read(Path.Combine(code, "mcp.json"))?["servers"], "VS Code", null);
        var settings = Read(Path.Combine(code, "settings.json"));
        Add(found, settings?["mcp"]?["servers"] ?? settings?["mcp.servers"], "VS Code", null);

        // Cursor.
        Add(found, Read(Path.Combine(home, ".cursor", "mcp.json"))?["mcpServers"], "Cursor", null);
        return found;
    }

    static string Short(string folder) { var n = Path.GetFileName(folder.TrimEnd('\\', '/')); return n == "" ? folder : n; }

    static JsonNode? Read(string file)
    {
        try { return File.Exists(file) ? JsonNode.Parse(File.ReadAllText(file), null, Loose) : null; }
        catch { return null; }
    }

    /// <summary>Adds each server of one file. Same name and same command: one entry from both places. Same name,
    /// another command: the second is named after where it came from.</summary>
    public static void Add(List<McpServerDef> list, JsonNode? servers, string from, string? folder)
    {
        if (servers is not JsonObject o) return;
        foreach (var kv in o)
        {
            if (kv.Value is not JsonObject s) continue;
            if (s["disabled"]?.GetValueKind() == JsonValueKind.True) continue;
            var d = Parse(kv.Key, s, from, folder);
            var same = list.FirstOrDefault(x => x.Name.Equals(d.Name, StringComparison.OrdinalIgnoreCase));
            if (same != null && same.Signature == d.Signature) { if (!same.From.Split(", ").Contains(from)) same.From += ", " + from; continue; }
            if (same != null) d.Name = $"{d.Name} ({from})";
            if (list.Any(x => x.Name.Equals(d.Name, StringComparison.OrdinalIgnoreCase))) continue;
            list.Add(d);
        }
    }

    public static McpServerDef Parse(string name, JsonObject s, string from, string? folder)
    {
        var d = new McpServerDef { Name = name, From = from };
        var problems = new List<string>();
        string X(string? v) => Expand(v ?? "", folder, problems);
        var type = s["type"]?.ToString()?.ToLowerInvariant() ?? s["transport"]?.ToString()?.ToLowerInvariant() ?? "";
        var url = s["url"]?.ToString() ?? s["serverUrl"]?.ToString() ?? "";
        d.Kind = type is "http" or "streamable-http" or "streamablehttp" ? "http" : type == "sse" ? "sse" : url != "" && s["command"] == null ? (url.TrimEnd('/').EndsWith("/sse", StringComparison.OrdinalIgnoreCase) ? "sse" : "http") : "stdio";
        d.Command = X(s["command"]?.ToString());
        d.Args = ((s["args"] as JsonArray) ?? []).Select(a => X(a?.ToString())).ToList();
        d.Url = X(url);
        d.Cwd = X(s["cwd"]?.ToString() ?? folder ?? "");
        foreach (var kv in (s["env"] as JsonObject) ?? []) d.Env[kv.Key] = X(kv.Value?.ToString());
        foreach (var kv in (s["headers"] as JsonObject) ?? []) d.Headers[kv.Key] = X(kv.Value?.ToString());
        if (s["envFile"]?.ToString() is { Length: > 0 } envFile) problems.Add("it reads an envFile, which skyvaint utility does not read");
        if (d.Kind == "stdio" && d.Command == "") problems.Add("it has no command");
        if (d.Kind != "stdio" && !Uri.TryCreate(d.Url, UriKind.Absolute, out _)) problems.Add("its address is not a full URL");
        if (problems.Count > 0) d.Problem = "Cannot start as set up: " + string.Join("; ", problems.Distinct()) + ".";
        return d;
    }

    /// <summary>${env:VAR}, ${VAR}, ${VAR:-default}, %VAR%, ${userHome}, ${workspaceFolder}. ${input:x} cannot be filled here.</summary>
    public static string Expand(string v, string? folder, List<string> problems)
    {
        if (v == "") return v;
        v = Regex.Replace(v, @"\$\{([^}]+)\}", m =>
        {
            var k = m.Groups[1].Value;
            if (k.StartsWith("env:")) return Environment.GetEnvironmentVariable(k[4..]) ?? "";
            if (k == "userHome") return Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
            if (k is "workspaceFolder" or "workspaceRoot") { if (folder != null) return folder; problems.Add("it needs a workspace folder"); return m.Value; }
            if (k == "pathSeparator" || k == "/") return "\\";
            if (k.StartsWith("input:")) { problems.Add("it needs a value that VS Code asks you for (" + k[6..] + ")"); return m.Value; }
            var dash = k.IndexOf(":-", StringComparison.Ordinal);
            if (dash > 0) return Environment.GetEnvironmentVariable(k[..dash]) is { Length: > 0 } e ? e : k[(dash + 2)..];
            if (Regex.IsMatch(k, @"^[A-Za-z_][A-Za-z0-9_]*$")) return Environment.GetEnvironmentVariable(k) ?? "";
            return m.Value;
        });
        return Environment.ExpandEnvironmentVariables(v);
    }
}
