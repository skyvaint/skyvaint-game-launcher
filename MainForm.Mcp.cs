using System.Text.Json.Nodes;

namespace Skyvaint;

// Work, Agents: MCP servers set up in Claude, Claude Code, VS Code and Cursor (only read, never written), plus the ones
// added by hand in the page (kept in data\work.json by the page, which sends them here). A server runs only after the
// page switches it on, and every one ends with Skyvaint Utility (McpClient.cs, ChildJob).
//
//   mcp {op list, mine [def]}            => mcp {servers [{name, from, kind, command, url, env [names], headers [names],
//                                                         problem, mine, state, tools, error}]}
//   mcp {op add, server def}             => the same list, with it in      (def: name, command, args [], env {}, url,
//   mcp {op remove, name}                => the same list, without it        headers {}, cwd)
//   mcp {op open|close|restart, name}    shell: mcp {server, state, info, protocol, tools [], resources [], prompts [],
//                                               instructions, error, running}
//   mcp {op call, name, tool, args}      => mcpResult {ok, text, images [], json, isError, ms}
//   mcp {op read, name, uri}             => mcpResult (the resource's text and pictures)
//   mcp {op prompt, name, prompt, args}  => mcpResult (the prompt's messages as text)
//   mcp {op cancel, name}                stops every call still running on it (mcpResult {ok false} follows)
//   mcp {op signIn|signOut, name}        => mcpAuth {name, ok, text}   opens the server's own sign-in page in your browser (McpAuth.cs)
//   mcp {op signInAgain}                 opens the page of the sign-in that is waiting once more; {op signInStop} gives it up
//   mcp {op log, name}                   => mcpLog {name, lines []}   recent stderr, with this server's secrets hidden
public sealed partial class MainForm
{
    readonly Dictionary<string, McpClient> mcpLive = new(StringComparer.OrdinalIgnoreCase);
    readonly Dictionary<string, CancellationTokenSource> mcpCalls = new();
    List<McpServerDef> mcpFound = [], mcpMine = [];
    bool mcpHooked;

    bool OnMcpMessage(JsonObject m)
    {
        if (m["type"]?.ToString() != "mcp") return false;
        string Str(string key) => m[key]?.ToString() ?? "";
        var token = m["token"]?.DeepClone();
        var name = Str("name");
        HookMcpExit();
        switch (Str("op"))
        {
            case "list":
                if (m["mine"] is JsonArray mine) mcpMine = ParseMine(mine);
                _ = McpList(token, rescan: true);
                return true;

            case "add":
                if (m["server"] is JsonObject def && ParseMineOne(def) is { } d)
                {
                    mcpMine.RemoveAll(x => x.Name.Equals(d.Name, StringComparison.OrdinalIgnoreCase));
                    mcpMine.Add(d);
                }
                _ = McpList(token, rescan: false);
                return true;

            case "remove":
                if (mcpLive.Remove(name, out var gone)) gone.Stop();
                mcpMine.RemoveAll(x => x.Name.Equals(name, StringComparison.OrdinalIgnoreCase));
                _ = McpList(token, rescan: false);
                return true;

            case "open":
                McpOpen(name, restart: false);
                return true;

            case "restart":
                McpOpen(name, restart: true);
                return true;

            case "close":
                if (mcpLive.TryGetValue(name, out var c)) _ = Task.Run(c.Stop);
                else McpPost(McpState(name, null));
                return true;

            case "cancel":
                lock (mcpCalls) foreach (var kv in mcpCalls.Where(kv => kv.Key.StartsWith(name + "\n", StringComparison.OrdinalIgnoreCase)).ToList()) kv.Value.Cancel();
                return true;

            case "signIn":
            case "signOut":
                _ = McpSign(Str("op") == "signIn", name, token);
                return true;

            case "signInAgain":
                if (mcpSigning is { IsCancellationRequested: false } && mcpSignUrl != "") McpBrowse(mcpSignUrl);
                return true;

            case "signInStop":
                mcpSigning?.Cancel();
                return true;

            case "log":
                McpPost(new JsonObject { ["type"] = "mcpLog", ["token"] = token, ["name"] = name, ["lines"] = new JsonArray((mcpLive.TryGetValue(name, out var l) ? l.RecentLog() : []).Select(x => (JsonNode)x).ToArray()) });
                return true;

            case "call":
            case "read":
            case "prompt":
                McpRun(Str("op"), name, m, token);
                return true;
        }
        McpPost(new JsonObject { ["type"] = "mcpResult", ["token"] = token, ["ok"] = false, ["text"] = "Unknown request: " + Str("op") });
        return true;
    }

    // ---------- the list ----------

    async Task McpList(JsonNode? token, bool rescan)
    {
        if (rescan)
        {
            var folders = new List<string>();
            try { folders = CodeRoots(); } catch { }
            try { mcpFound = await Task.Run(() => McpDiscovery.Find(folders)); } catch (Exception ex) { StartupGuard.Log("MCP: reading the settings failed", ex); }
        }
        var list = new JsonArray();
        foreach (var d in McpAll())
        {
            var o = d.Public();
            if (mcpMine.Contains(d)) o["mine"] = true;
            if (d.Kind != "stdio" && McpAuth.Has(d.Url)) o["signedIn"] = true;
            if (mcpLive.TryGetValue(d.Name, out var c))
            {
                c.Redefine(d);
                o["state"] = c.State;
                o["tools"] = c.Tools.Count;
                if (c.Error != "") o["error"] = c.Error;
            }
            else { o["state"] = "off"; o["tools"] = 0; }
            list.Add(o);
        }
        // Running servers whose settings went away stay listed until they are switched off.
        foreach (var c in mcpLive.Values.Where(c => c.State != "off" && !McpAll().Any(d => d.Name.Equals(c.Def.Name, StringComparison.OrdinalIgnoreCase))))
        {
            var o = c.Def.Public(); o["state"] = c.State; o["tools"] = c.Tools.Count; list.Add(o);
        }
        McpPost(new JsonObject { ["type"] = "mcp", ["token"] = token, ["servers"] = list });
    }

    IEnumerable<McpServerDef> McpAll() => mcpMine.Concat(mcpFound.Where(f => !mcpMine.Any(x => x.Name.Equals(f.Name, StringComparison.OrdinalIgnoreCase))));

    McpServerDef? McpDef(string name) => McpAll().FirstOrDefault(d => d.Name.Equals(name, StringComparison.OrdinalIgnoreCase));

    static List<McpServerDef> ParseMine(JsonArray mine) => mine.OfType<JsonObject>().Select(ParseMineOne).OfType<McpServerDef>().ToList();

    static McpServerDef? ParseMineOne(JsonObject o)
    {
        var name = o["name"]?.ToString()?.Trim() ?? "";
        if (name == "") return null;
        var d = McpDiscovery.Parse(name, o, "You", o["cwd"]?.ToString() is { Length: > 0 } cwd ? cwd : null);
        // Arguments may come as one line from the form.
        if (o["args"] is JsonValue v && v.TryGetValue<string>(out var line)) d.Args = SplitArgs(line);
        return d;
    }

    static List<string> SplitArgs(string line)
    {
        var list = new List<string>();
        var cur = new System.Text.StringBuilder();
        bool quoted = false, any = false;
        foreach (var ch in line)
        {
            if (ch == '"') { quoted = !quoted; any = true; continue; }
            if (char.IsWhiteSpace(ch) && !quoted) { if (any || cur.Length > 0) list.Add(cur.ToString()); cur.Clear(); any = false; continue; }
            cur.Append(ch);
        }
        if (any || cur.Length > 0) list.Add(cur.ToString());
        return list;
    }

    // ---------- running a server ----------

    void McpOpen(string name, bool restart)
    {
        var def = McpDef(name);
        if (!mcpLive.TryGetValue(name, out var c))
        {
            if (def == null) { McpPost(new JsonObject { ["type"] = "mcp", ["server"] = name, ["state"] = "off", ["error"] = "This server is no longer set up on this PC." }); return; }
            c = new McpClient(def);
            c.Changed += x => McpPost(McpState(x.Def.Name, x));
            mcpLive[name] = c;
        }
        if (c.State == "on" && !restart) { McpPost(McpState(name, c)); return; }
        if (c.State == "starting") { McpPost(McpState(name, c)); return; }
        _ = Task.Run(async () =>
        {
            if (restart) c.Stop();
            if (def != null) c.Redefine(def);
            await c.StartAsync(TimeSpan.FromSeconds(90));
        });
    }

    CancellationTokenSource? mcpSigning;
    volatile string mcpSignUrl = ""; // the sign-in page that is waiting for an answer
    Task? mcpSignTask; string mcpSignName = "";

    static void McpBrowse(string url)
    {
        if (url.StartsWith("https://") || url.StartsWith("http://127.0.0.1")) Detached.Start(new System.Diagnostics.ProcessStartInfo(url) { UseShellExecute = true });
    }

    /// <summary>Signs in to (or out of) one server. The person does it in their own browser; this only waits for the answer.</summary>
    async Task McpSign(bool signIn, string name, JsonNode? token)
    {
        var reply = new JsonObject { ["type"] = "mcpAuth", ["token"] = token, ["name"] = name, ["ok"] = false };
        var def = McpDef(name) ?? (mcpLive.TryGetValue(name, out var c) ? c.Def : null);
        CancellationTokenSource? cts = null;
        if (def == null || def.Kind == "stdio" || def.Url == "") { reply["text"] = "This server has no address to sign in to."; McpPost(reply); return; }
        try
        {
            // Pressed again while the first page still waits (after making an account, say): the same sign-in goes on and its
            // page opens once more. A new one would close the door that the first tab comes back to.
            if (signIn && mcpSigning is { IsCancellationRequested: false } && mcpSignTask is { IsCompleted: false } waiting && mcpSignUrl != "" && mcpSignName.Equals(name, StringComparison.OrdinalIgnoreCase))
            {
                McpBrowse(mcpSignUrl);
                await waiting;
                reply["text"] = "Signed in";
            }
            else if (signIn)
            {
                mcpSigning?.Cancel();
                mcpSignUrl = ""; mcpSignName = name;
                // Long enough to make an account and confirm an e-mail address on the way.
                cts = mcpSigning = new CancellationTokenSource(TimeSpan.FromMinutes(60));
                var stop = cts.Token;
                StartupGuard.Log("Sign-in to " + name + ": started");
                await (mcpSignTask = Task.Run(() => McpAuth.SignIn(def.Url, url => { if (stop.IsCancellationRequested) return; mcpSignUrl = url; StartupGuard.Log("Sign-in to " + name + ": its page was opened in the browser"); McpBrowse(url); }, stop)));
                reply["text"] = "Signed in";
            }
            else { mcpSigning?.Cancel(); await Task.Run(() => McpAuth.SignOut(def.Url)); reply["text"] = "Signed out"; }
            reply["ok"] = true;
        }
        catch (OperationCanceledException) { reply["text"] = "The sign-in was not finished in the browser."; reply["cancelled"] = true; }
        catch (Exception ex) { reply["text"] = McpClient.Explain(ex); }
        if (cts != null && ReferenceEquals(mcpSigning, cts)) { mcpSigning = null; mcpSignUrl = ""; }
        if (cts != null) StartupGuard.Log("Sign-in to " + name + ": " + reply["text"]);
        reply["signedIn"] = McpAuth.Has(def.Url);
        McpPost(reply);
    }

    static JsonObject McpState(string name, McpClient? c)
    {
        var o = new JsonObject { ["type"] = "mcp", ["server"] = name, ["state"] = c?.State ?? "off" };
        if (c == null) return o;
        if (c.Error != "") o["error"] = c.Error;
        if (c.SignInFirst) o["signIn"] = true;
        if (c.Def.Kind != "stdio" && McpAuth.Has(c.Def.Url)) o["signedIn"] = true;
        if (c.State != "on") return o;
        o["info"] = c.ServerInfo?.DeepClone() ?? new JsonObject { ["name"] = name };
        o["protocol"] = c.Protocol;
        o["tools"] = c.Tools.DeepClone();
        o["resources"] = c.Resources.DeepClone();
        o["prompts"] = c.Prompts.DeepClone();
        if (c.Instructions != "") o["instructions"] = c.Instructions.Length > 4000 ? c.Instructions[..4000] + "…" : c.Instructions;
        o["running"] = c.Running;
        return o;
    }

    void McpRun(string op, string name, JsonObject m, JsonNode? token)
    {
        var reply = new JsonObject { ["type"] = "mcpResult", ["token"] = token, ["name"] = name };
        if (!mcpLive.TryGetValue(name, out var c) || c.State != "on")
        {
            reply["ok"] = false; reply["text"] = "That server is not running. Switch it on first.";
            McpPost(reply); return;
        }
        var key = name + "\n" + Guid.NewGuid().ToString("N");
        var cts = new CancellationTokenSource();
        lock (mcpCalls) mcpCalls[key] = cts;
        var wait = TimeSpan.FromSeconds(Math.Clamp(m["wait"]?.GetValue<double>() ?? 170, 5, 3600));
        var args = m["args"] as JsonObject ?? [];
        var started = Environment.TickCount64;
        _ = Task.Run(async () =>
        {
            try
            {
                var r = op switch
                {
                    "read" => await c.ReadResourceAsync(m["uri"]?.ToString() ?? "", wait, cts.Token),
                    "prompt" => await c.GetPromptAsync(m["prompt"]?.ToString() ?? "", (JsonObject)args.DeepClone(), wait, cts.Token),
                    _ => await c.CallToolAsync(m["tool"]?.ToString() ?? "", (JsonObject)args.DeepClone(), wait, cts.Token),
                };
                McpShape(r, reply);
            }
            catch (OperationCanceledException) { reply["ok"] = false; reply["text"] = "Cancelled."; }
            catch (Exception ex) { reply["ok"] = false; reply["text"] = McpClient.Explain(ex); if (McpClient.WantsSignIn(ex)) reply["signIn"] = true; }
            finally { lock (mcpCalls) mcpCalls.Remove(key); cts.Dispose(); }
            reply["ms"] = Environment.TickCount64 - started;
            McpPost(reply);
        });
    }

    /// <summary>A tool's, resource's or prompt's answer as text, pictures (data URLs) and any structured JSON.</summary>
    static void McpShape(JsonObject r, JsonObject reply)
    {
        var text = new List<string>();
        var images = new JsonArray();
        void Content(JsonNode? n)
        {
            if (n is not JsonObject c) return;
            switch (c["type"]?.ToString())
            {
                case "text": text.Add(c["text"]?.ToString() ?? ""); break;
                case "image":
                    if (c["data"]?.ToString() is { Length: > 0 } data) images.Add($"data:{c["mimeType"] ?? "image/png"};base64,{data}");
                    break;
                case "audio": text.Add($"[sound, {c["mimeType"]}]"); break;
                case "resource_link": text.Add($"[link] {c["name"] ?? c["title"] ?? ""} {c["uri"]}".Trim()); break;
                case "resource": Resource(c["resource"]); break;
                default: text.Add(c.ToJsonString(new System.Text.Json.JsonSerializerOptions { WriteIndented = true })); break;
            }
        }
        void Resource(JsonNode? n)
        {
            if (n is not JsonObject res) return;
            var mime = res["mimeType"]?.ToString() ?? "";
            if (res["text"] != null) text.Add(res["text"]!.ToString());
            else if (res["blob"]?.ToString() is { Length: > 0 } blob && mime.StartsWith("image/")) images.Add($"data:{mime};base64,{blob}");
            else if (res["blob"] != null) text.Add($"[{mime} file, {res["blob"]!.ToString().Length * 3 / 4:N0} bytes] {res["uri"]}");
        }
        foreach (var c in (r["content"] as JsonArray) ?? []) Content(c);
        foreach (var c in (r["contents"] as JsonArray) ?? []) Resource(c);
        foreach (var msg in (r["messages"] as JsonArray) ?? [])
        {
            text.Add($"— {msg?["role"]} —");
            if (msg?["content"] is JsonArray many) foreach (var c in many) Content(c); else Content(msg?["content"]);
        }
        bool isError = r["isError"]?.GetValueKind() == System.Text.Json.JsonValueKind.True;
        if (r["structuredContent"] is JsonNode sc) reply["json"] = sc.DeepClone();
        if (r["description"]?.ToString() is { Length: > 0 } desc && r["messages"] != null) text.Insert(0, desc);
        var all = string.Join("\n\n", text);
        if (all.Length > 2_000_000) all = all[..2_000_000] + "\n… (cut: over two million characters)";
        reply["ok"] = !isError;
        reply["isError"] = isError;
        reply["text"] = all;
        reply["images"] = images;
    }

    // ---------- to the page, and the end ----------

    void McpPost(JsonObject msg)
    {
        if (IsDisposed || Disposing || !IsHandleCreated) return;
        try { BeginInvoke(() => Send(msg)); } catch { }
    }

    void HookMcpExit()
    {
        if (mcpHooked) return;
        McpAuth.Folder = DataDir;
        mcpHooked = true;
        Application.ApplicationExit += (_, _) => McpStopAll();
        AppDomain.CurrentDomain.ProcessExit += (_, _) => McpStopAll();
    }

    void McpStopAll()
    {
        foreach (var c in mcpLive.Values.ToList()) { try { c.Stop(); } catch { } }
    }
}
