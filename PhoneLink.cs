using System.Net;
using System.Net.NetworkInformation;
using System.Net.Security;
using System.Net.Sockets;
using System.Security.Authentication;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Windows.Devices.Enumeration;

namespace Skyvaint;

/// <summary>
/// The link to an Android phone. It speaks the open protocol of KDE Connect (version 8), so the free KDE Connect app is
/// all the phone needs; written for skyvaint from how that protocol behaves on the network.
///
/// Every connection goes out from this PC: nothing listens here, so there is no open port and no question from the
/// firewall. The phone is found by Windows' own network discovery (mDNS). That is not there on every PC and not every router
/// passes it on, so the addresses of the home network are also tried for the door KDE Connect keeps (Sweep), or you type one.
///
/// The connection is encrypted (TLS), and the phone's certificate is remembered when you pair: nobody else can answer
/// in its place afterwards. Pairing counts only once both sides have said yes to the same code. The keys are kept in
/// data\phone.bin, sealed for this Windows user. What the phone sends is never written to a file or to the log.
///
/// All of its state is touched on one thread only: whatever <c>post</c> runs things on.
/// </summary>
sealed class PhoneLink : IDisposable
{
    const int Protocol = 8, MaxStranger = 64 * 1024, MaxPhone = 32 * 1024 * 1024, MaxIdentity = 512 * 1024;
    static readonly Regex GoodId = new("^[a-zA-Z0-9_-]{32,38}$"), BadName = new("[\"',;:.!?()\\[\\]<>]");
    // What this side understands, and what it may ask of the phone. The phone only switches on the parts named here.
    static readonly string[] Takes = ["kdeconnect.notification", "kdeconnect.telephony", "kdeconnect.sms.messages", "kdeconnect.battery", "kdeconnect.contacts.response_uids_timestamps", "kdeconnect.contacts.response_vcards"];
    static readonly string[] Asks = ["kdeconnect.notification.request", "kdeconnect.notification.reply", "kdeconnect.notification.action", "kdeconnect.telephony.request_mute", "kdeconnect.sms.request", "kdeconnect.sms.request_conversations", "kdeconnect.sms.request_conversation", "kdeconnect.contacts.request_all_uids_timestamps", "kdeconnect.contacts.request_vcards_by_uid", "kdeconnect.findmyphone.request"];

    public sealed record Saved(string Id, string Name, string Cert, string Ip, int Port);
    public sealed record Seen(string Id, string Name, string Kind, string Ip, int Port, int Version);
    public sealed class Step
    {
        public required Line With; public bool Mine; // this PC asked; otherwise the phone did
        public long Stamp; public string Code = ""; public bool PhoneYes, PcYes; public DateTime Until;
        public readonly List<(string type, JsonObject body, JsonObject? load, long size)> Held = [];
    }

    readonly string file; readonly Action<Action> post; readonly Action<string> log; readonly bool testing;
    X509Certificate2? cert; SslStreamCertificateContext? context; string myId = "", myName = "";
    readonly Dictionary<string, Line> near = []; readonly Dictionary<string, DateTime> tried = []; readonly HashSet<string> dialing = [];
    readonly System.Threading.Timer beat; DeviceWatcher? watcher; DateTime watchFrom, nextDial = DateTime.MinValue; int misses; bool dead, sweeping; DateTime swept = DateTime.MinValue; readonly HashSet<string> notPhones = [];

    public Saved? Phone { get; private set; }
    public Line? Live { get; private set; }
    public Step? Pair { get; private set; }
    public Dictionary<string, Seen> Found { get; } = [];
    public IEnumerable<Line> Near => near.Values;
    public bool Looking { get; private set; }
    /// <summary>What went wrong last, in words for the page.</summary>
    public string Trouble { get; private set; } = "";

    public event Action? Changed;
    /// <summary>The phone came (true) or went (false).</summary>
    public event Action<bool>? Linked;
    public event Action? Forgotten;
    /// <summary>Something from the paired phone: its kind, what it says, and where a file with it can be fetched.</summary>
    public event Action<string, JsonObject, JsonObject?, long>? Packet;

    public PhoneLink(string file, Action<Action> post, Action<string> log, bool testing = false)
    {
        this.file = file; this.post = post; this.log = log; this.testing = testing;
        Load();
        beat = new System.Threading.Timer(_ => Do(Beat), null, 500, 2000);
        NetworkChange.NetworkAddressChanged += NetChanged;
    }
    void NetChanged(object? s, EventArgs e) => Do(() => { nextDial = DateTime.Now.AddSeconds(3); misses = 0; swept = DateTime.MinValue; });
    void Do(Action a) { if (!dead) try { post(() => { if (!dead) a(); }); } catch (InvalidOperationException) { } }

    public void Dispose()
    {
        if (dead) return; dead = true;
        beat.Dispose(); NetworkChange.NetworkAddressChanged -= NetChanged; Watch(false);
        Live?.Close(); foreach (var l in near.Values) l.Close();
        cert?.Dispose(); // also takes the key out of Windows' key store again
    }

    // ---------- who this PC is, and which phone is ours ----------

    void Load()
    {
        if (!File.Exists(file)) return;
        try
        {
            var j = JsonNode.Parse(ProtectedData.Unprotect(File.ReadAllBytes(file), null, DataProtectionScope.CurrentUser))!;
            Use(j["id"]!.ToString(), Convert.FromBase64String(j["key"]!.ToString()));
            if (j["phone"] is JsonObject p) Phone = new(p["id"]!.ToString(), p["name"]!.ToString(), p["cert"]!.ToString(), p["ip"]?.ToString() ?? "", (int?)p["port"] ?? 1716);
        }
        catch (Exception ex) { log("Phone: the saved pairing can't be read (" + ex.GetType().Name + ")"); cert = null; Phone = null; }
    }
    void Use(string id, byte[] pfx)
    {
        myId = id;
        myName = BadName.Replace("Skyvaint " + Environment.MachineName, ""); if (myName.Length > 32) myName = myName[..32];
        // Windows' TLS needs the key in the user's own key store while it is in use.
        cert = X509CertificateLoader.LoadPkcs12(pfx, null, X509KeyStorageFlags.UserKeySet | X509KeyStorageFlags.Exportable);
        context = SslStreamCertificateContext.Create(cert, null, true);
    }
    void Identity()
    {
        if (cert != null) return;
        string id = Guid.NewGuid().ToString("N");
        using var key = ECDsa.Create(ECCurve.NamedCurves.nistP256);
        var ask = new CertificateRequest($"CN={id}, OU=KDE Connect, O=KDE", key, HashAlgorithmName.SHA256);
        using var made = ask.CreateSelfSigned(DateTimeOffset.Now.AddYears(-1), DateTimeOffset.Now.AddYears(10));
        Use(id, made.Export(X509ContentType.Pfx)); Save();
    }
    void Save()
    {
        if (cert == null) return;
        var j = new JsonObject { ["id"] = myId, ["key"] = Convert.ToBase64String(cert.Export(X509ContentType.Pfx)) };
        if (Phone is { } p) j["phone"] = new JsonObject { ["id"] = p.Id, ["name"] = p.Name, ["cert"] = p.Cert, ["ip"] = p.Ip, ["port"] = p.Port };
        try
        {
            File.WriteAllBytes(file + ".new", ProtectedData.Protect(Encoding.UTF8.GetBytes(j.ToJsonString()), null, DataProtectionScope.CurrentUser));
            File.Move(file + ".new", file, true);
        }
        catch (Exception ex) { log("Phone: the pairing could not be saved (" + ex.GetType().Name + ")"); Trouble = "The pairing could not be saved, so it will be gone after a restart."; }
    }

    // ---------- finding it ----------

    /// <summary>Looks for phones on this network while the Pair page is open. Only then does this PC show itself to a phone that is not yours.</summary>
    public void Look(bool on)
    {
        if (on == Looking) return;
        Looking = on; Trouble = "";
        if (on) { try { Identity(); } catch (Exception ex) { log("Phone: no key could be made (" + ex.GetType().Name + ")"); Trouble = "Windows could not make a key for the link."; } tried.Clear(); notPhones.Clear(); swept = DateTime.MinValue; if (Phone == null) { Found.Clear(); Watch(false); Watch(true); } }
        else if (Pair == null) { DropNear(); if (Phone == null) Watch(false); }
        Changed?.Invoke();
    }
    void DropNear(string keep = "") { foreach (var l in near.Values.Where(l => l.Id != keep).ToList()) { near.Remove(l.Id); l.Close(); } }

    void Beat()
    {
        var now = DateTime.Now;
        if (Pair is { } p && now > p.Until)
        {
            if (p.PhoneYes) _ = p.With.Send("kdeconnect.pair", new JsonObject { ["pair"] = false });
            Pair = null; Trouble = p.PhoneYes ? "The code was not confirmed here in time." : p.Mine ? "The phone did not answer. Tap Accept on it within half a minute." : "The phone's request ran out. Ask again."; Changed?.Invoke();
        }
        if (Phone is { } mine && Live == null)
        {
            if (watcher == null ? now - watchFrom > TimeSpan.FromSeconds(100) : now - watchFrom > TimeSpan.FromSeconds(25)) Watch(watcher == null);
            if (now >= nextDial && mine.Ip != "") { nextDial = now.AddSeconds(Math.Min(60, 10 + misses++ * 5)); _ = Dial(mine.Ip, mine.Port, mine.Id); }
            // It may have been given another address: looked for after a few misses, then only now and then.
            if (misses >= 2 && now - swept > TimeSpan.FromMinutes(10)) _ = Sweep(mine.Id);
        }
        else if (Phone != null) Watch(false);
        else if (!Looking && Pair == null) { if (near.Count > 0) DropNear(); Watch(false); }
        else if (Looking)
        {
            if (now - watchFrom > TimeSpan.FromSeconds(40)) { Watch(false); Watch(true); }
            if (near.Count == 0 && now - swept > TimeSpan.FromSeconds(9)) _ = Sweep(null);
            foreach (var s in Found.Values.Where(s => s.Version >= Protocol && !near.ContainsKey(s.Id) && near.Count < 4 && !(tried.TryGetValue(s.Id, out var t) && now - t < TimeSpan.FromSeconds(8))).ToList()) { tried[s.Id] = now; _ = Dial(s.Ip, s.Port, s.Id); }
        }
    }

    void Watch(bool on)
    {
        if (testing) return;
        if (!on) { var w = watcher; watcher = null; if (w == null) return; watchFrom = DateTime.Now; try { w.Stop(); } catch { } return; }
        if (watcher != null) return;
        watchFrom = DateTime.Now;
        try
        {
            string[] want = ["System.Devices.IpAddress", "System.Devices.Dnssd.PortNumber", "System.Devices.Dnssd.TextAttributes"];
            var w = watcher = DeviceInformation.CreateWatcher("System.Devices.AepService.ProtocolId:=\"{4526e8c1-8aac-4153-9b16-55e86ada0e54}\" AND System.Devices.Dnssd.Domain:=\"local\" AND System.Devices.Dnssd.ServiceName:=\"_kdeconnect._udp\"", want, DeviceInformationKind.AssociationEndpointService);
            w.Added += (_, d) => Heard(d.Properties); w.Updated += (_, d) => Heard(d.Properties); w.Start();
        }
        catch (Exception ex) { watcher = null; log("Phone: network discovery did not start (" + ex.GetType().Name + ")"); }
    }
    void Heard(IReadOnlyDictionary<string, object> p)
    {
        if (!p.TryGetValue("System.Devices.Dnssd.TextAttributes", out var t) || t is not string[] text) return;
        string Of(string k) => text.FirstOrDefault(x => x.StartsWith(k + "=", StringComparison.Ordinal))?[(k.Length + 1)..] ?? "";
        var ip = (p.TryGetValue("System.Devices.IpAddress", out var a) && a is string[] l ? l : []).Select(x => IPAddress.TryParse(x, out var i) ? i : null).Where(i => i != null && Home(i)).OrderBy(i => i!.AddressFamily == AddressFamily.InterNetwork ? 0 : 1).FirstOrDefault();
        int port = p.TryGetValue("System.Devices.Dnssd.PortNumber", out var n) ? Convert.ToInt32(n) : 0;
        if (ip == null || port is < 1024 or > 65535 || !GoodId.IsMatch(Of("id"))) return;
        Do(() => Spotted(new(Of("id"), Clean(Of("name")), Of("type"), ip.ToString(), port, int.TryParse(Of("protocol"), out var v) ? v : 0)));
    }
    internal void Spotted(Seen s)
    {
        if (s.Id == myId) return;
        if (Phone is { } mine) { if (s.Id == mine.Id && Live == null && (s.Ip != mine.Ip || s.Port != mine.Port || misses > 0)) { misses = 0; _ = Dial(s.Ip, s.Port, s.Id); } return; }
        if (!Looking || s.Kind is not ("phone" or "tablet") || Found.Count > 20) return;
        Found[s.Id] = s; Changed?.Invoke();
    }

    /// <summary>Knocks at KDE Connect's own port on every address of the home network, at most 254 for each. Whoever opens is asked who it is.</summary>
    async Task Sweep(string? want)
    {
        if (sweeping || context == null) return; sweeping = true; swept = DateTime.Now; var skip = notPhones.Concat(near.Values.Select(l => l.Ip)).ToHashSet();
        try
        {
            var all = await Task.Run(Neighbours).ConfigureAwait(false); using var room = new SemaphoreSlim(128);
            await Task.WhenAll(all.Where(ip => !skip.Contains(ip)).Select(async ip =>
            {
                await room.WaitAsync().ConfigureAwait(false); var tcp = new TcpClient(AddressFamily.InterNetwork) { NoDelay = true };
                try { using var limit = new CancellationTokenSource(1500); await tcp.ConnectAsync(IPAddress.Parse(ip), 1716, limit.Token).ConfigureAwait(false); var open = tcp; tcp = null; if (dead) open.Dispose(); else Do(() => _ = Dial(ip, 1716, want, false, open)); }
                catch { } finally { tcp?.Dispose(); room.Release(); }
            })).ConfigureAwait(false);
        }
        catch (Exception ex) { log("Phone: the network could not be looked through (" + ex.GetType().Name + ")"); }
        finally { sweeping = false; }
    }
    // Only networks that lead somewhere: the made-up ones of virtual machines have no router.
    List<string> Neighbours()
    {
        if (testing) return Enumerable.Range(1, 254).Select(i => "127.0.0." + i).ToList();
        var l = new List<string>();
        foreach (var n in NetworkInterface.GetAllNetworkInterfaces().Where(n => n.OperationalStatus == OperationalStatus.Up && n.NetworkInterfaceType != NetworkInterfaceType.Loopback))
        {
            var p = n.GetIPProperties(); if (!p.GatewayAddresses.Any(g => g.Address.AddressFamily == AddressFamily.InterNetwork && !g.Address.Equals(IPAddress.Any))) continue;
            foreach (var a in p.UnicastAddresses.Where(a => a.Address.AddressFamily == AddressFamily.InterNetwork && Home(a.Address) && a.PrefixLength is >= 8 and <= 30))
            {
                var b = a.Address.GetAddressBytes(); uint me = (uint)(b[0] << 24 | b[1] << 16 | b[2] << 8 | b[3]), mask = uint.MaxValue << (32 - Math.Max(24, a.PrefixLength)), first = me & mask, last = first | ~mask;
                for (uint i = first + 1; i < last; i++) if (i != me) l.Add($"{i >> 24}.{i >> 16 & 255}.{i >> 8 & 255}.{i & 255}");
            }
        }
        return l.Distinct().Take(1100).ToList();
    }

    /// <summary>The address you typed, for networks where finding does not work.</summary>
    public void TryAddress(string text)
    {
        text = text.Trim(); int port = 1716; var m = Regex.Match(text, @"^(\d+\.\d+\.\d+\.\d+)(?::(\d+))?$");
        if (!m.Success || !IPAddress.TryParse(m.Groups[1].Value, out var ip) || !(Home(ip) || testing) || (m.Groups[2].Success && (!int.TryParse(m.Groups[2].Value, out port) || port is < 1024 or > 65535))) { Trouble = "That is not an address in your own network. It looks like 192.168.1.23."; Changed?.Invoke(); return; }
        Trouble = ""; Changed?.Invoke();
        try { Identity(); } catch { return; }
        _ = Dial(ip.ToString(), port, Phone?.Id, true);
    }

    static bool Home(IPAddress a)
    {
        if (a.IsIPv4MappedToIPv6) a = a.MapToIPv4(); var b = a.GetAddressBytes();
        return a.AddressFamily == AddressFamily.InterNetwork ? b[0] == 10 || (b[0] == 172 && b[1] is >= 16 and < 32) || (b[0] == 192 && b[1] == 168) || (b[0] == 169 && b[1] == 254) || (b[0] == 100 && b[1] is >= 64 and < 128)
            : a.IsIPv6LinkLocal || (b[0] & 0xFE) == 0xFC;
    }
    static string Clean(string? s) { s = new string((s ?? "").Where(c => !char.IsControl(c)).ToArray()).Trim(); return s == "" ? "Phone" : s.Length > 40 ? s[..40] : s; }

    // ---------- connecting ----------

    async Task Dial(string ip, int port, string? want, bool told = false, TcpClient? open = null)
    {
        if (context == null || (open != null && Live != null) || !dialing.Add(ip)) { open?.Dispose(); return; }
        TcpClient? tcp = open; SslStream? tls = null; string wrong = "";
        var mine = Phone; // only read here, on the one thread
        try
        {
            using var limit = new CancellationTokenSource(TimeSpan.FromSeconds(12));
            if (tcp == null) { tcp = new TcpClient(IPAddress.Parse(ip).AddressFamily) { NoDelay = true }; using var quick = CancellationTokenSource.CreateLinkedTokenSource(limit.Token); quick.CancelAfter(5000); await tcp.ConnectAsync(IPAddress.Parse(ip), port, quick.Token).ConfigureAwait(false); }
            var s = tcp.Client; s.SetSocketOption(SocketOptionLevel.Socket, SocketOptionName.KeepAlive, true);
            s.SetSocketOption(SocketOptionLevel.Tcp, SocketOptionName.TcpKeepAliveTime, 30); s.SetSocketOption(SocketOptionLevel.Tcp, SocketOptionName.TcpKeepAliveInterval, 10); s.SetSocketOption(SocketOptionLevel.Tcp, SocketOptionName.TcpKeepAliveRetryCount, 3);
            // The first line is in the clear, so it says no more than it has to.
            var hello = new JsonObject { ["deviceId"] = myId, ["deviceName"] = myName, ["deviceType"] = "desktop", ["protocolVersion"] = Protocol, ["targetProtocolVersion"] = Protocol }; if (want != null) hello["targetDeviceId"] = want;
            await tcp.GetStream().WriteAsync(Bytes("kdeconnect.identity", hello), limit.Token).ConfigureAwait(false);
            // Whoever connects takes the server's part in the encryption.
            byte[]? shown = null;
            tls = new SslStream(tcp.GetStream(), false);
            await tls.AuthenticateAsServerAsync(new SslServerAuthenticationOptions
            {
                ServerCertificateContext = context, ClientCertificateRequired = true, EnabledSslProtocols = SslProtocols.Tls12, AllowRenegotiation = false, AllowTlsResume = false, CertificateRevocationCheckMode = X509RevocationMode.NoCheck,
                // Certificates here are made by the devices themselves: what counts is that a paired phone shows the very one it paired with.
                RemoteCertificateValidationCallback = (_, c, _, _) => { shown = c?.GetRawCertData(); return shown != null && (mine == null || want != mine.Id || Same(shown, mine.Cert)); },
            }, limit.Token).ConfigureAwait(false);
            if (shown == null) throw new AuthenticationException();
            await tls.WriteAsync(Bytes("kdeconnect.identity", new JsonObject { ["deviceId"] = myId, ["deviceName"] = myName, ["deviceType"] = "desktop", ["protocolVersion"] = Protocol, ["incomingCapabilities"] = new JsonArray(Takes.Select(x => (JsonNode)x!).ToArray()), ["outgoingCapabilities"] = new JsonArray(Asks.Select(x => (JsonNode)x!).ToArray()) }), limit.Token).ConfigureAwait(false);
            var read = new Lines(tls);
            var first = JsonNode.Parse(await read.Next(MaxIdentity, limit.Token).ConfigureAwait(false) ?? "{}"); var who = first?["body"] as JsonObject; string id = who?["deviceId"]?.ToString() ?? "";
            if (first?["type"]?.ToString() != "kdeconnect.identity" || !GoodId.IsMatch(id) || (want != null && id != want)) throw new InvalidDataException();
            if (Num(who!["protocolVersion"]) < Protocol) { wrong = "KDE Connect on the phone is too old. Update it there, then try again."; throw new InvalidDataException(); }
            if (mine != null && (id != mine.Id || !Same(shown, mine.Cert))) throw new AuthenticationException();
            var line = new Line { Id = id, Name = Clean(who["deviceName"]?.ToString()), Kind = who["deviceType"]?.ToString() ?? "", Ip = ip, Port = port, Cert = shown, Can = (who["outgoingCapabilities"] as JsonArray ?? []).Select(x => x?.ToString() ?? "").ToHashSet(), Tcp = tcp, Tls = tls };
            tcp = null; tls = null;
            Do(() => { dialing.Remove(ip); Up(line, read); });
            if (dead) line.Close();
            return;
        }
        catch (Exception ex)
        {
            // Said plainly and without the address: a phone that is away is not a fault.
            if (ex is AuthenticationException && (open == null || told)) { wrong = mine != null ? "Something else answered in place of your phone, so nothing was sent to it. If you reinstalled KDE Connect, unpair here and pair again." : "The phone refused the encryption."; log("Phone: the certificate did not match, or encryption failed"); }
            else if (wrong == "" && told) wrong = "No phone answered there. Is KDE Connect open on it, and is it on the same network?";
        }
        tls?.Dispose(); tcp?.Dispose();
        Do(() => { dialing.Remove(ip); if (wrong != "" && wrong != Trouble) { Trouble = wrong; Changed?.Invoke(); } });
    }
    static bool Same(byte[] shown, string saved) { try { return CryptographicOperations.FixedTimeEquals(shown, Convert.FromBase64String(saved)); } catch { return false; } }
    static byte[] Bytes(string type, JsonObject body) => Encoding.UTF8.GetBytes(new JsonObject { ["id"] = DateTimeOffset.Now.ToUnixTimeMilliseconds(), ["type"] = type, ["body"] = body }.ToJsonString() + "\n");
    static long Num(JsonNode? n) => n != null && double.TryParse(n.ToString(), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var v) ? (long)v : -1;
    static bool Yes(JsonNode? n) => n?.ToString().Equals("true", StringComparison.OrdinalIgnoreCase) == true;

    void Up(Line l, Lines read)
    {
        if (Phone is { } p)
        {
            if (l.Id != p.Id || !Same(l.Cert, p.Cert)) { l.Close(); return; }
            var old = Live; l.Trusted = true; Live = l; old?.Close(); misses = 0; Trouble = "";
            if (p.Ip != l.Ip || p.Port != l.Port || p.Name != l.Name) { Phone = p with { Ip = l.Ip, Port = l.Port, Name = l.Name }; Save(); }
            _ = Listen(l, read); Linked?.Invoke(true); Changed?.Invoke(); return;
        }
        if (!Looking) { l.Close(); return; }
        if (l.Kind is not ("phone" or "tablet")) { notPhones.Add(l.Ip); l.Close(); return; } // another PC with KDE Connect
        if (near.Remove(l.Id, out var was)) { if (Pair?.With == was) Pair = null; was.Close(); }
        near[l.Id] = l; Found[l.Id] = new(l.Id, l.Name, l.Kind, l.Ip, l.Port, Protocol); Trouble = "";
        _ = Listen(l, read); Changed?.Invoke();
    }
    async Task Listen(Line l, Lines read)
    {
        try
        {
            while (true)
            {
                var text = await read.Next(l.Trusted ? MaxPhone : MaxStranger, default).ConfigureAwait(false); if (text == null) break; if (text.Length == 0) continue;
                JsonObject? j; try { j = JsonNode.Parse(text) as JsonObject; } catch (System.Text.Json.JsonException) { continue; }
                if (j?["type"]?.ToString() is not { } type || j["body"] is not JsonObject body) continue;
                var load = j["payloadTransferInfo"] as JsonObject; long size = Num(j["payloadSize"]);
                Do(() => Got(l, type, body, load, size));
            }
        }
        catch { } // the connection ended: said once, below
        Do(() => Down(l));
    }
    void Down(Line l)
    {
        l.Close();
        if (near.TryGetValue(l.Id, out var n) && n == l) { near.Remove(l.Id); tried[l.Id] = DateTime.Now; if (Pair?.With == l) { Pair = null; Trouble = "The connection to the phone broke off while pairing."; } Changed?.Invoke(); }
        if (Live == l) { Live = null; nextDial = DateTime.Now.AddSeconds(3); misses = 0; Linked?.Invoke(false); Changed?.Invoke(); }
    }

    void Got(Line l, string type, JsonObject body, JsonObject? load, long size)
    {
        if (type == "kdeconnect.pair") { Pairing(l, body); return; }
        if (l == Live) Packet?.Invoke(type, body, load, size);
        else if (Pair is { Mine: true, PhoneYes: true } p && p.With == l && p.Held.Count < 200) p.Held.Add((type, body, load, size)); // it said yes already; kept until you do
    }

    // ---------- pairing ----------

    void Pairing(Line l, JsonObject body)
    {
        bool yes = Yes(body["pair"]);
        if (l == Live) { if (yes) { Forget("Your phone had forgotten this PC and asks to pair again."); } else Forget("The phone was unpaired there."); return; }
        if (!near.TryGetValue(l.Id, out var n) || n != l) return;
        if (!yes) { if (Pair?.With == l) { Pair = null; Trouble = "The phone said no."; Changed?.Invoke(); } return; }
        if (Pair is { } p) { if (p.With == l && p.Mine) { p.PhoneYes = true; p.Until = DateTime.Now.AddMinutes(2); if (p.PcYes) Done(p); Changed?.Invoke(); } return; }
        long stamp = Num(body["timestamp"]), now = DateTimeOffset.Now.ToUnixTimeSeconds();
        if (stamp < 0 || Math.Abs(now - stamp) > 1800) { Trouble = "The clocks of the phone and this PC are more than half an hour apart. Set them right, then pair again."; _ = l.Send("kdeconnect.pair", new JsonObject { ["pair"] = false }); Changed?.Invoke(); return; }
        Pair = new Step { With = l, Stamp = stamp, Code = Code(l, stamp), Until = DateTime.Now.AddSeconds(25) }; Trouble = ""; Changed?.Invoke();
    }
    /// <summary>Asks a phone that was found. It shows the same code; both sides have to say yes.</summary>
    public void Ask(string id)
    {
        if (Pair != null || Phone != null || !near.TryGetValue(id, out var l)) return;
        long stamp = DateTimeOffset.Now.ToUnixTimeSeconds();
        Pair = new Step { With = l, Mine = true, Stamp = stamp, Code = Code(l, stamp), Until = DateTime.Now.AddSeconds(31) }; Trouble = "";
        _ = l.Send("kdeconnect.pair", new JsonObject { ["pair"] = true, ["timestamp"] = stamp }); Changed?.Invoke();
    }
    /// <summary>You say here that the code is the same on both.</summary>
    public void SayYes()
    {
        if (Pair is not { } p || p.PcYes) return; p.PcYes = true;
        if (p.Mine) { if (p.PhoneYes) Done(p); }
        else { _ = p.With.Send("kdeconnect.pair", new JsonObject { ["pair"] = true }); Done(p); }
        Changed?.Invoke();
    }
    public void SayNo() { if (Pair is not { } p) return; Pair = null; Trouble = ""; _ = p.With.Send("kdeconnect.pair", new JsonObject { ["pair"] = false }); Changed?.Invoke(); }
    void Done(Step p)
    {
        var l = p.With; Pair = null; near.Remove(l.Id); DropNear(); Found.Clear(); Trouble = ""; Looking = false; Watch(false);
        Phone = new(l.Id, l.Name, Convert.ToBase64String(l.Cert), l.Ip, l.Port); l.Trusted = true; Live = l; misses = 0; Save();
        Linked?.Invoke(true); foreach (var (type, body, load, size) in p.Held) Packet?.Invoke(type, body, load, size); Changed?.Invoke();
    }
    public async Task Unpair() { if (Live is { } l) await l.Send("kdeconnect.pair", new JsonObject { ["pair"] = false }); if (Phone != null) Forget(""); }
    void Forget(string why) { var l = Live; Live = null; Phone = null; Pair = null; Trouble = why; Save(); l?.Close(); Found.Clear(); tried.Clear(); Forgotten?.Invoke(); Changed?.Invoke(); }

    // Both sides work this out from the two public keys and the time of the request: the same eight signs only if nobody sits in between.
    string Code(Line l, long stamp)
    {
        using var other = X509CertificateLoader.LoadCertificate(l.Cert);
        return CodeOf(cert!.PublicKey.ExportSubjectPublicKeyInfo(), other.PublicKey.ExportSubjectPublicKeyInfo(), stamp);
    }
    internal static string CodeOf(byte[] a, byte[] b, long stamp)
    {
        if (a.AsSpan().SequenceCompareTo(b) < 0) (a, b) = (b, a);
        return Convert.ToHexString(SHA256.HashData([.. a, .. b, .. Encoding.ASCII.GetBytes(stamp.ToString(System.Globalization.CultureInfo.InvariantCulture))]))[..8];
    }

    // ---------- talking ----------

    public void Send(string type, JsonObject? body = null) { if (Live is { } l) _ = l.Send(type, body ?? []); }

    /// <summary>A small file the phone offers with a packet (the picture of a notification). Fetched from the phone itself, over the same certificates.</summary>
    public async Task<byte[]?> Fetch(JsonObject? load, long size, int most)
    {
        if (Live is not { } l || context == null || Num(load?["port"]) is not (>= 1024 and <= 65535) || size <= 0 || size > most) return null;
        int port = (int)Num(load!["port"]);
        try
        {
            using var limit = new CancellationTokenSource(TimeSpan.FromSeconds(9)); using var tcp = new TcpClient(IPAddress.Parse(l.Ip).AddressFamily);
            await tcp.ConnectAsync(IPAddress.Parse(l.Ip), port, limit.Token).ConfigureAwait(false);
            using var tls = new SslStream(tcp.GetStream(), false);
            await tls.AuthenticateAsClientAsync(new SslClientAuthenticationOptions
            {
                TargetHost = "", ClientCertificateContext = context, EnabledSslProtocols = SslProtocols.Tls12, AllowTlsResume = false, CertificateRevocationCheckMode = X509RevocationMode.NoCheck,
                RemoteCertificateValidationCallback = (_, c, _, _) => c != null && CryptographicOperations.FixedTimeEquals(c.GetRawCertData(), l.Cert),
            }, limit.Token).ConfigureAwait(false);
            var got = new byte[size]; await tls.ReadExactlyAsync(got, limit.Token).ConfigureAwait(false); return got;
        }
        catch { return null; }
    }

    /// <summary>One open connection.</summary>
    public sealed class Line
    {
        public required string Id, Name, Kind, Ip; public required int Port; public required byte[] Cert; public required HashSet<string> Can;
        public required TcpClient Tcp; public required SslStream Tls; public volatile bool Trusted;
        readonly SemaphoreSlim turn = new(1, 1);
        public async Task<bool> Send(string type, JsonObject body)
        {
            var b = Bytes(type, body);
            await turn.WaitAsync().ConfigureAwait(false);
            try { using var limit = new CancellationTokenSource(10000); await Tls.WriteAsync(b, limit.Token).ConfigureAwait(false); await Tls.FlushAsync(limit.Token).ConfigureAwait(false); return true; }
            catch { Close(); return false; } // the reading side notices and says so
            finally { turn.Release(); }
        }
        public void Close() { try { Tcp.Close(); } catch { } }
    }

    /// <summary>Lines of text from the connection, never longer than allowed.</summary>
    sealed class Lines(Stream from)
    {
        readonly byte[] buf = new byte[16384]; int at, end;
        public async Task<string?> Next(int most, CancellationToken stop)
        {
            using var line = new MemoryStream();
            while (true)
            {
                if (at == end) { at = 0; end = await from.ReadAsync(buf, stop).ConfigureAwait(false); if (end == 0) return null; }
                int nl = Array.IndexOf(buf, (byte)'\n', at, end - at), take = (nl < 0 ? end : nl) - at;
                if (line.Length + take > most) throw new InvalidDataException();
                line.Write(buf, at, take); at += take; if (nl < 0) continue;
                at++; return Encoding.UTF8.GetString(line.GetBuffer(), 0, (int)line.Length);
            }
        }
    }
}
