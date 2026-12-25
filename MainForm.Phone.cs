using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Skyvaint;

// Your Android phone in skyvaint: its notifications, texts and calls (PhoneLink.cs is the connection, PhonePop.cs the
// pop-ups, wwwroot/app/js/sections/phone.js the page). It works here in the shell, so a call also shows while you play and the page
// is asleep. What the phone sends is only ever held in memory: gone when skyvaint quits, when the phone is unpaired, never in a log.
//   phone {op state}                         => phone {...}: how it stands, what is waiting, the threads, the calls
//   phone {op look, on} {op ip, text}        find a phone to pair, or say where it is
//   phone {op pair, id} {op yes} {op no}     pairing; yes = the code is the same on both
//   phone {op unpair}
//   phone {op thread, id}                    => phoneThread {id, messages}
//   phone {op text, to [], text, thread}     sends a text from the phone
//   phone {op contacts}                      => phoneContacts {list}
//   phone {op reply, id, text} {op act, id, what} {op dismiss, id|all}   one of its notifications
//   phone {op quiet} {op ring}               stop its ringing; make it ring so you find it
//   phone {op front, on}                    the Phone page is what you see: its messages need no pop-up then
//   phone {op try, kind}                     shows a pop-up, to see how it looks
public sealed partial class MainForm
{
    sealed record PhoneCall(string Name, string Number, long At, string How); // how: missed, answered, ringing, out, rang (the link broke off meanwhile)
    PhoneLink? phone; bool phoneTold, phoneRinging, phoneFront; string phoneFace = "";
    int? phoneBattery; bool phoneCharging;
    readonly Dictionary<string, JsonObject> phoneNotes = [];
    readonly Dictionary<string, JsonObject> phoneThreads = [];                 // the newest message of each
    readonly Dictionary<string, SortedDictionary<long, JsonObject>> phoneTexts = []; // the ones you opened
    readonly Dictionary<string, (string name, string number)> phonePeople = [];     // by the end of the number
    readonly List<PhoneCall> phoneCalls = []; readonly HashSet<string> phoneGot = [], phoneSeen = [];
    readonly Dictionary<string, string> phoneIcons = []; readonly List<(DateTime at, string text)> phoneSaid = [];
    long phoneSim = -1;

    static string PhoneFile => Path.Combine(DataDir, "phone.bin");

    /// <summary>With the first page: only if a phone was paired before. Otherwise nothing runs until you open the Phone page.</summary>
    void PhoneStart() { if (phone == null && File.Exists(PhoneFile)) PhoneOn(); }
    PhoneLink PhoneOn()
    {
        if (phone != null) return phone;
        phone = new PhoneLink(PhoneFile, a => { if (!IsDisposed && IsHandleCreated) BeginInvoke(a); }, s => StartupGuard.Log(s));
        phone.Changed += PhoneTell; phone.Packet += (t, b, load, size) => { try { OnPhone(t, b, load, size); } catch (Exception ex) { StartupGuard.Log("Phone: a packet could not be used (" + ex.GetType().Name + ")"); } };
        phone.Linked += on =>
        {
            if (!on) { PhoneHush("call"); PhoneRang(); return; }
            // Ask for what is there now. What you did not allow on the phone is simply not answered.
            phone.Send("kdeconnect.notification.request", new JsonObject { ["request"] = true });
            phone.Send("kdeconnect.contacts.request_all_uids_timestamps");
            phone.Send("kdeconnect.sms.request_conversations");
        };
        phone.Forgotten += () => { phoneNotes.Clear(); phoneThreads.Clear(); phoneTexts.Clear(); phonePeople.Clear(); phoneCalls.Clear(); phoneGot.Clear(); phoneSeen.Clear(); phoneIcons.Clear(); phoneSaid.Clear(); phoneBattery = null; PhoneHush(""); PhonePop.TakeAll(); };
        FormClosed += (_, _) => { PhoneSound.Stop(); phone.Dispose(); };
        return phone;
    }

    // ---------- the page ----------

    bool OnPhoneMessage(JsonObject m)
    {
        if (m["type"]?.ToString() != "phone") return false;
        string Str(string k) => m[k]?.ToString() ?? ""; var op = Str("op");
        if (op == "state") { if (phone == null) Send(new JsonObject { ["type"] = "phone", ["status"] = "none" }); else PhoneSend(); return true; }
        if (op == "front") { phoneFront = PhoneYes(m["on"]); return true; }
        if (op == "try") { PhoneTry(Str("kind")); return true; }
        if (phone == null && op is not ("look" or "ip")) return true;
        var p = PhoneOn();
        switch (op)
        {
            case "look": p.Look(m["on"]?.GetValue<bool>() == true); PhoneTell(); break;
            case "ip": p.Look(true); p.TryAddress(Str("text")); break;
            case "pair": p.Ask(Str("id")); break;
            case "yes": p.SayYes(); break;
            case "no": p.SayNo(); break;
            case "unpair": _ = p.Unpair(); break;
            case "quiet": p.Send("kdeconnect.telephony.request_mute"); PhoneSound.Stop(); break;
            case "ring": p.Send("kdeconnect.findmyphone.request"); break;
            case "thread":
                PhoneThread(Str("id"));
                if (long.TryParse(Str("id"), out var id)) p.Send("kdeconnect.sms.request_conversation", new JsonObject { ["threadID"] = id, ["numberToRequest"] = 120 });
                break;
            case "text":
                var to = (m["to"] as JsonArray ?? []).Select(x => x?.ToString().Trim() ?? "").Where(x => x != "" && x.Length < 80).Take(20).ToList(); var say = Str("text");
                if (to.Count == 0 || say.Trim() == "" || p.Live == null) { Send(new JsonObject { ["type"] = "phoneSent", ["token"] = m["token"]?.DeepClone(), ["ok"] = false }); break; }
                var body = new JsonObject { ["version"] = 2, ["sendSms"] = true, ["phoneNumber"] = to[0], ["addresses"] = new JsonArray(to.Select(x => (JsonNode)new JsonObject { ["address"] = x }).ToArray()), ["messageBody"] = say };
                long sim = PhoneNum(phoneThreads.GetValueOrDefault(Str("thread"))?["sim"]); if (sim >= 0) body["subID"] = sim;
                _ = PhonePost(p.Live, "kdeconnect.sms.request", body, m["token"]?.DeepClone());
                break;
            case "contacts": Send(new JsonObject { ["type"] = "phoneContacts", ["list"] = new JsonArray(phonePeople.Values.DistinctBy(x => x.number).OrderBy(x => x.name, StringComparer.CurrentCultureIgnoreCase).Select(x => (JsonNode)new JsonObject { ["name"] = x.name, ["number"] = x.number }).ToArray()) }); break;
            case "reply" when phoneNotes.TryGetValue(Str("id"), out var n) && n["reply"]?.ToString() is { Length: > 0 } r && Str("text").Trim() != "": _ = PhonePost(p.Live, "kdeconnect.notification.reply", new JsonObject { ["requestReplyId"] = r, ["message"] = Str("text") }, m["token"]?.DeepClone()); n["reply"] = ""; break;
            case "reply": Send(new JsonObject { ["type"] = "phoneSent", ["token"] = m["token"]?.DeepClone(), ["ok"] = false }); break;
            case "act" when phoneNotes.ContainsKey(Str("id")): p.Send("kdeconnect.notification.action", new JsonObject { ["key"] = Str("id"), ["action"] = Str("what") }); break;
            case "dismiss": foreach (var x in phoneNotes.Values.Where(x => (Str("id") == "all" || x["id"]?.ToString() == Str("id")) && x["clear"]?.GetValue<bool>() != false).ToList()) { p.Send("kdeconnect.notification.request", new JsonObject { ["cancel"] = x["id"]!.ToString() }); phoneNotes.Remove(x["id"]!.ToString()); } PhoneTell(); break;
        }
        return true;
    }
    async Task PhonePost(PhoneLink.Line? l, string type, JsonObject body, JsonNode? token) { bool ok = l != null && await l.Send(type, body); try { BeginInvoke(() => Send(new JsonObject { ["type"] = "phoneSent", ["token"] = token, ["ok"] = ok })); } catch (InvalidOperationException) { } }

    /// <summary>Several things often change at once: the page is told once, a moment later.</summary>
    void PhoneTell() { if (phoneTold) return; phoneTold = true; _ = Task.Delay(120).ContinueWith(_ => { try { BeginInvoke(() => { phoneTold = false; PhoneSend(); }); } catch (InvalidOperationException) { } }); }
    void PhoneSend()
    {
        if (phone is not { } p || !pageReady) return;
        Send(new JsonObject
        {
            ["type"] = "phone", ["status"] = p.Phone == null ? "none" : p.Live != null ? "on" : "away", ["name"] = p.Phone?.Name ?? "", ["looking"] = p.Looking, ["trouble"] = p.Trouble, ["battery"] = phoneBattery, ["charging"] = phoneCharging,
            ["near"] = new JsonArray(p.Found.Values.Select(s => (JsonNode)new JsonObject { ["id"] = s.Id, ["name"] = s.Name, ["kind"] = s.Kind, ["old"] = s.Version is > 0 and < 8, ["ready"] = p.Near.Any(l => l.Id == s.Id) }).ToArray()),
            ["pair"] = p.Pair is { } q ? new JsonObject { ["name"] = q.With.Name, ["code"] = q.Code, ["mine"] = q.Mine, ["phoneYes"] = q.PhoneYes, ["pcYes"] = q.PcYes } : null,
            ["got"] = new JsonArray(phoneGot.Select(x => (JsonNode)x!).ToArray()), ["ringing"] = phoneRinging,
            ["notes"] = new JsonArray(phoneNotes.Values.OrderByDescending(n => PhoneNum(n["at"])).Take(150).Select(n => (JsonNode)n.DeepClone()).ToArray()),
            ["threads"] = new JsonArray(phoneThreads.Values.OrderByDescending(n => PhoneNum(n["at"])).Take(400).Select(n => { var o = (JsonObject)n.DeepClone(); o["who"] = PhoneWho(o["to"] as JsonArray); return (JsonNode)o; }).ToArray()),
            ["calls"] = new JsonArray(Enumerable.Reverse(phoneCalls).Select(c => (JsonNode)new JsonObject { ["name"] = PhoneName(c.Number, c.Name), ["number"] = c.Number, ["at"] = c.At, ["how"] = c.How }).ToArray()),
        });
    }
    void PhoneThread(string id) { if (phoneTexts.TryGetValue(id, out var l)) Send(new JsonObject { ["type"] = "phoneThread", ["id"] = id, ["messages"] = new JsonArray(l.Values.Select(x => (JsonNode)x.DeepClone()).ToArray()) }); }

    // ---------- what the phone says ----------

    static long PhoneNum(JsonNode? n) => n != null && double.TryParse(n.ToString(), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var v) ? (long)v : -1;
    static bool PhoneYes(JsonNode? n) => n?.ToString().Equals("true", StringComparison.OrdinalIgnoreCase) == true;
    static string PhoneCut(JsonNode? n, int most) { var s = n?.ToString() ?? ""; return s.Length > most ? s[..most] + "\u2026" : s; }

    void OnPhone(string type, JsonObject b, JsonObject? load, long size)
    {
        switch (type)
        {
            case "kdeconnect.battery": phoneBattery = PhoneNum(b["currentCharge"]) is >= 0 and <= 100 and var v ? (int)v : null; phoneCharging = PhoneYes(b["isCharging"]); PhoneTell(); break;
            case "kdeconnect.notification": PhoneNote(b, load, size); break;
            case "kdeconnect.telephony": PhoneRing(b); break;
            case "kdeconnect.sms.messages": PhoneMessages(b["messages"] as JsonArray ?? []); break;
            case "kdeconnect.contacts.response_uids_timestamps":
                // In small lots: a card may carry a picture, and a thousand of them at once is a lot for a phone.
                phoneGot.Add("people"); foreach (var lot in (b["uids"] as JsonArray ?? []).Select(x => x!.ToString()).Take(6000).Chunk(60)) phone!.Send("kdeconnect.contacts.request_vcards_by_uid", new JsonObject { ["uids"] = new JsonArray(lot.Select(x => (JsonNode)x!).ToArray()) });
                break;
            case "kdeconnect.contacts.response_vcards": foreach (var uid in (b["uids"] as JsonArray ?? []).Select(x => x!.ToString())) if (b[uid]?.ToString() is { } card) PhoneCard(card); PhoneTell(); break;
        }
    }

    void PhoneNote(JsonObject b, JsonObject? load, long size)
    {
        var id = b["id"]?.ToString() ?? ""; if (id == "") return; phoneGot.Add("notes");
        if (PhoneYes(b["isCancel"])) { phoneNotes.Remove(id); PhonePop.Take("n:" + id); PhoneTell(); return; }
        string app = PhoneCut(b["appName"], 60), title = PhoneCut(b["title"], 200), text = PhoneCut(b["text"], 2000), icon = b["payloadHash"]?.ToString() ?? ""; if (title == "" && text == "") text = PhoneCut(b["ticker"], 400);
        var talk = new JsonArray(); if (b["conversation"] is JsonArray c) foreach (var x in c.OfType<JsonObject>().TakeLast(12)) talk.Add(new JsonObject { ["who"] = PhoneCut(x["sender"], 80), ["text"] = PhoneCut(x["content"], 1000) });
        var n = new JsonObject { ["id"] = id, ["app"] = app, ["title"] = title, ["text"] = text, ["at"] = PhoneNum(b["time"]) is > 0 and var at ? at : DateTimeOffset.Now.ToUnixTimeMilliseconds(), ["clear"] = b["isClearable"] == null || PhoneYes(b["isClearable"]), ["reply"] = b["requestReplyId"]?.ToString() ?? "", ["acts"] = new JsonArray((b["actions"] as JsonArray ?? []).Select(x => PhoneCut(x, 40)).Where(x => x != "").Take(4).Select(x => (JsonNode)x!).ToArray()), ["talk"] = talk, ["icon"] = phoneIcons.GetValueOrDefault(icon, "") };
        bool same = phoneNotes.TryGetValue(id, out var was) && was["title"]?.ToString() == title && was["text"]?.ToString() == text; if (phoneNotes.Count > 300) phoneNotes.Remove(phoneNotes.MinBy(x => PhoneNum(x.Value["at"])).Key); phoneNotes[id] = n; PhoneTell();
        bool tell = !PhoneYes(b["silent"]) && !same && !PhoneSaid(text), pic = load != null && icon != "" && !phoneIcons.ContainsKey(icon); if (tell) phoneSaid.Add((DateTime.Now, text));
        if (!pic) { if (tell) Pop(phoneIcons.GetValueOrDefault(icon, "")); return; }
        _ = PhoneIcon(); async Task PhoneIcon()
        {
            var got = await phone!.Fetch(load, size, 600_000); var url = got is { Length: > 60 } && got[0] == 0x89 && got[1] == 0x50 ? "data:image/png;base64," + Convert.ToBase64String(got) : "";
            try { BeginInvoke(() => { if (url != "" && phone?.Phone != null) { if (phoneIcons.Count > 200) phoneIcons.Clear(); phoneIcons[icon] = url; if (phoneNotes.TryGetValue(id, out var x)) x["icon"] = url; PhoneTell(); } if (tell && phoneNotes.ContainsKey(id)) Pop(url); }); } catch (InvalidOperationException) { }
        }
        void Pop(string pic) => PhoneShow(new PopNote { Key = "n:" + id, Kind = "note", From = app.ToUpperInvariant(), Who = title != "" ? title : app, Text = text, Shout = "PING!", Face = PhoneBytes(pic), Acts = n["reply"]!.ToString() != "" ? [("open", "Reply")] : [] }, "notes", app);
    }
    static byte[]? PhoneBytes(string url) { int i = url.IndexOf(','); try { return i < 0 ? null : Convert.FromBase64String(url[(i + 1)..]); } catch { return null; } }
    // A text comes twice, as a text and as the notification of the phone's messages app: only the first makes a pop-up.
    bool PhoneSaid(string text) { phoneSaid.RemoveAll(x => DateTime.Now - x.at > TimeSpan.FromSeconds(15)); return text.Length > 0 && phoneSaid.Any(x => x.text != "" && (x.text.Contains(text) || text.Contains(x.text))); }

    void PhoneRing(JsonObject b)
    {
        phoneGot.Add("calls"); var how = b["event"]?.ToString() ?? ""; string number = PhoneCut(b["phoneNumber"], 60), name = PhoneName(number, PhoneCut(b["contactName"], 100)); long now = DateTimeOffset.Now.ToUnixTimeMilliseconds();
        if (PhoneYes(b["isCancel"])) { PhoneHush("call"); PhoneTell(); return; }
        if (how == "ringing")
        {
            PhoneRang(); phoneRinging = true; phoneFace = b["phoneThumbnail"]?.ToString() ?? ""; byte[]? face = null; try { if (phoneFace.Length is > 20 and < 600_000) face = Convert.FromBase64String(Regex.Replace(phoneFace, @"\s", "")); } catch { }
            phoneCalls.Add(new(name, number, now, "ringing")); if (phoneCalls.Count > 100) phoneCalls.RemoveAt(0);
            PhoneShow(new PopNote { Key = "call", Kind = "call", From = "INCOMING CALL", Who = name == "" ? "Hidden number" : name, Text = name == number ? "" : number, Shout = "RING!", Face = face, Stay = 0, Acts = number == "" ? [("quiet", "Quiet")] : [("quiet", "Quiet"), ("text", "Text back")] }, "calls", "");
        }
        else if (how == "talking") { if (phoneRinging && phoneCalls.Count > 0) phoneCalls[^1] = phoneCalls[^1] with { How = "answered" }; else phoneCalls.Add(new(name, number, now, "out")); PhoneHush("call"); }
        else if (how == "missedCall")
        {
            if (phoneCalls.FindLastIndex(c => c.How == "ringing") is >= 0 and var i) phoneCalls[i] = phoneCalls[i] with { How = "missed" }; else phoneCalls.Add(new(name, number, now, "missed")); PhoneHush("call");
            PhoneShow(new PopNote { Key = "missed:" + number, Kind = "missed", From = "MISSED CALL", Who = name == "" ? "Hidden number" : name, Text = DateTime.Now.ToString("HH:mm"), Shout = "MISSED", Stay = 12, Acts = number == "" ? [] : [("text", "Text back")] }, "calls", "");
        }
        PhoneTell();
    }
    void PhoneRang() { for (int i = 0; i < phoneCalls.Count; i++) if (phoneCalls[i].How == "ringing") phoneCalls[i] = phoneCalls[i] with { How = "rang" }; }
    void PhoneHush(string key) { phoneRinging = false; PhoneSound.Stop(); if (key != "") PhonePop.Take(key); }

    void PhoneMessages(JsonArray l)
    {
        phoneGot.Add("texts"); var open = new HashSet<string>(); long now = DateTimeOffset.Now.ToUnixTimeMilliseconds();
        foreach (var x in l.OfType<JsonObject>())
        {
            var thread = x["thread_id"]?.ToString() ?? ""; long at = PhoneNum(x["date"]); if (thread == "" || at < 0) continue; int kind = (int)PhoneNum(x["type"]); bool mine = kind != 1;
            var to = (x["addresses"] as JsonArray ?? []).Select(a => a?["address"]?.ToString() ?? "").Where(a => a != "").Distinct().ToList(); string text = PhoneCut(x["body"], 8000);
            var pics = new JsonArray(); foreach (var a in (x["attachments"] as JsonArray ?? []).OfType<JsonObject>().Take(6)) pics.Add(new JsonObject { ["kind"] = PhoneCut(a["mime_type"], 60), ["pic"] = a["encoded_thumbnail"]?.ToString() is { Length: > 20 and < 400_000 } t && Regex.IsMatch(t, @"^[A-Za-z0-9+/=\s]+$") ? "data:image/png;base64," + Regex.Replace(t, @"\s", "") : "" });
            var one = new JsonObject { ["id"] = x["_id"]?.ToString() ?? "", ["at"] = at, ["out"] = mine, ["bad"] = kind == 5, ["text"] = text, ["from"] = !mine && to.Count > 1 ? PhoneName(to[0], "") : "", ["pics"] = pics };
            if (!phoneTexts.TryGetValue(thread, out var all)) phoneTexts[thread] = all = []; long key = at; while (all.TryGetValue(key, out var o) && o["id"]?.ToString() != one["id"]!.ToString()) key++; all[key] = one; open.Add(thread);
            if (!phoneThreads.TryGetValue(thread, out var had) || PhoneNum(had["at"]) <= at) phoneThreads[thread] = new JsonObject { ["id"] = thread, ["to"] = new JsonArray(to.Select(a => (JsonNode)a!).ToArray()), ["text"] = text != "" ? PhoneCut(text, 160) : pics.Count > 0 ? "Picture" : "", ["at"] = at, ["out"] = mine, ["unread"] = !mine && PhoneNum(x["read"]) == 0, ["sim"] = PhoneNum(x["sub_id"]) };
            if (mine || PhoneNum(x["read"]) != 0 || Math.Abs(now - at) > 120_000 || !phoneSeen.Add(thread + "|" + at)) continue;
            _ = PhoneSoon(thread, to, text != "" ? text : "Sent a picture");
        }
        foreach (var t in open) PhoneThread(t); PhoneTell();
    }
    // The notification of the same text usually has the better picture and a reply button, so it gets a moment to come first.
    async Task PhoneSoon(string thread, List<string> to, string text)
    {
        await Task.Delay(1300); if (IsDisposed || phone?.Phone == null || PhoneSaid(text)) return; phoneSaid.Add((DateTime.Now, text));
        PhoneShow(new PopNote { Key = "t:" + thread, Kind = "text", From = "TEXT", Who = PhoneName(to.FirstOrDefault() ?? "", ""), Text = text, Shout = "BZZT!", Acts = [("open", "Reply")] }, "texts", "");
    }

    // ---------- people ----------

    static string PhoneKey(string number) { var d = new string(number.Where(char.IsDigit).ToArray()); return d.Length > 9 ? d[^9..] : d; }
    string PhoneName(string number, string said) => PhoneKey(number) is { Length: > 4 } k && phonePeople.TryGetValue(k, out var p) ? p.name : said != "" ? said : number;
    string PhoneWho(JsonArray? to) => string.Join(", ", (to ?? []).Select(x => PhoneName(x!.ToString(), "")).Take(6));
    void PhoneCard(string card)
    {
        // Long lines are folded: the rest starts with a space, or with = in the old quoted form.
        var lines = Regex.Replace(Regex.Replace(card, "=\r?\n=", "="), "\r?\n[ \t]", "").Split('\n'); string name = ""; var numbers = new List<string>();
        foreach (var raw in lines) { var line = raw.TrimEnd('\r'); int i = line.IndexOf(':'); if (i < 0) continue; string head = line[..i].ToUpperInvariant(), v = line[(i + 1)..]; if (head.Contains("QUOTED-PRINTABLE")) v = Quoted(v); if (head is "FN" || head.StartsWith("FN;")) name = v.Replace("\\,", ",").Replace("\\;", ";").Trim(); else if (Regex.IsMatch(head, @"^(\w+\.)?TEL\b")) numbers.Add(v.Replace("tel:", "").Trim()); }
        if (name == "" || phonePeople.Count > 12000) return; foreach (var n in numbers) if (PhoneKey(n) is { Length: > 2 } k) phonePeople[k] = (name.Length > 100 ? name[..100] : name, n);
        static string Quoted(string s) { var b = new List<byte>(); for (int i = 0; i < s.Length; i++) if (s[i] == '=' && i + 2 < s.Length && Uri.IsHexDigit(s[i + 1]) && Uri.IsHexDigit(s[i + 2])) { b.Add(Convert.ToByte(s.Substring(i + 1, 2), 16)); i += 2; } else b.AddRange(Encoding.UTF8.GetBytes(s[i].ToString())); return Encoding.UTF8.GetString([.. b]); }
    }

    // ---------- the pop-ups: how, when and where is yours to choose (skyvaint.phone, on the Phone page) ----------

    void PhoneShow(PopNote n, string part, string app, bool trying = false)
    {
        var o = config?["skyvaint"]?["phone"]; bool On(string k, bool or) => o?[k] is JsonValue v && v.TryGetValue<bool>(out var x) ? x : or; string Of(string k, string or) => o?[k]?.ToString() is { Length: > 0 } s ? s : or; double Much(string k, double or) => o?[k] is JsonValue v && v.TryGetValue<double>(out var x) ? x : or;
        if (!trying)
        {
            if (quitting || !On(part, true) || (app != "" && o?["mute"] is JsonArray mute && mute.Any(x => x?.ToString() == app))) return;
            string play = Of("play", "all"); if (running.Count > 0 && (play == "none" || (play == "calls" && part != "calls"))) return;
            // Someone may be watching your screen: who it is and what they say stays hidden.
            var live = config?["skyvaint"]?["stream"]; bool said = live?["on"]?.ToString() == "true" || (streamSeen && live?["auto"]?.ToString() != "false");
            if (said || On("hide", false)) { n.Who = n.Kind switch { "call" => "Someone is calling", "missed" => "Someone called", _ => "New message" }; n.Text = n.Kind is "call" or "missed" ? "" : "Open it to read it"; n.Face = null; if (n.Kind == "note") n.From = "PHONE"; }
        }
        var (a, b) = Curtain.Colours(config); double master = config?["sound"]?["master"] is JsonValue mv && mv.TryGetValue<double>(out var mm) ? mm : 0.6;
        if (trying || n.Kind is "call" or "missed" || !(phoneFront && mode == "home" && Form.ActiveForm == this)) PhonePop.Show(n, PhoneDo, Of("look", "manga"), Of("corner", "top-right"), (float)Math.Clamp(Much("size", 1), 0.7, 1.6), a, b);
        if (On("sound", true) && (n.Kind == "call" || !phoneRinging)) PhoneSound.Play(n.Kind == "call" ? "ring" : n.Kind == "missed" ? "missed" : "note", master * 1.3);
    }
    void PhoneDo(PopNote n, string what)
    {
        if (n.Key.StartsWith("try")) { PhoneSound.Stop(); return; }
        if (n.Kind == "call") { PhoneSound.Stop(); if (what == "quiet") { phone?.Send("kdeconnect.telephony.request_mute"); return; } }
        if (what == "away") return;
        var at = new JsonObject { ["show"] = n.Kind is "call" or "missed" ? "calls" : n.Kind == "text" ? "texts" : "notes" }; if (n.Key.StartsWith("t:")) at["thread"] = n.Key[2..]; if (n.Key.StartsWith("n:")) at["note"] = n.Key[2..];
        if (what == "text" && phoneCalls.Count > 0) { at["show"] = "texts"; at["number"] = n.Kind == "missed" ? n.Key["missed:".Length..] : phoneCalls[^1].Number; }
        SetMode("home"); Activate(); Send(new JsonObject { ["type"] = "open", ["place"] = "friends", ["view"] = "phone", ["args"] = new JsonObject { ["phone"] = at } });
    }
    void PhoneTry(string kind) => PhoneShow(kind == "call" ? new PopNote { Key = "try-call", Kind = "call", From = "INCOMING CALL", Who = "Someone you know", Text = "This is only a try", Shout = "RING!", Stay = 6, Acts = [("quiet", "Quiet"), ("text", "Text back")] } : new PopNote { Key = "try", Kind = "text", From = "TEXT", Who = "Someone you know", Text = "This is how a message looks. It never takes the keyboard from your game.", Shout = "BZZT!", Acts = [("open", "Reply")] }, "", "", true);
}
