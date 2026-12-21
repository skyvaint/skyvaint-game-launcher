using System.Text;
using System.Text.Json;

namespace Skyvaint;

/// <summary>
/// Roblox's own list of every class, property, function, event and enum (the API dump that comes with each Studio
/// version), made small enough to search while you type. Compared with the list from the version before, when there is
/// one on this PC, it also says what is new and what is gone.
///
///   { version, was, classes: [{ n name, s inherits, t [tags], m: [[kind, name, what, [tags], security]] }], enums: [{ n, i: [[name, value]] }],
///     news: [[sign, class, member]] }
///   kind: P property, F function, E event, C callback. what: the type, or "(a: string, b: number = 1): Instance".
/// </summary>
static class RobloxDump
{
    static string S(JsonElement e, string key) => e.TryGetProperty(key, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() ?? "" : "";

    static string TypeOf(JsonElement t)
    {
        if (t.ValueKind == JsonValueKind.Array) return "(" + string.Join(", ", t.EnumerateArray().Select(TypeOf)) + ")";
        if (t.ValueKind != JsonValueKind.Object) return "";
        var name = S(t, "Name");
        return S(t, "Category") == "Enum" ? "Enum." + name : name;
    }

    static string Params(JsonElement m)
    {
        if (!m.TryGetProperty("Parameters", out var list) || list.ValueKind != JsonValueKind.Array) return "()";
        return "(" + string.Join(", ", list.EnumerateArray().Select(p =>
        {
            var d = p.TryGetProperty("Default", out var dv) && dv.ValueKind == JsonValueKind.String ? " = " + (dv.GetString() is { Length: > 0 } x ? x : "\"\"") : "";
            return $"{S(p, "Name")}: {(p.TryGetProperty("Type", out var t) ? TypeOf(t) : "any")}{d}";
        })) + ")";
    }

    static string Security(JsonElement m)
    {
        if (!m.TryGetProperty("Security", out var s)) return "";
        if (s.ValueKind == JsonValueKind.String) return s.GetString() is { } one && one != "None" ? one : "";
        string read = S(s, "Read"), write = S(s, "Write");
        return read is not ("None" or "") ? read : write is not ("None" or "") ? "write: " + write : "";
    }

    static List<string> Tags(JsonElement e)
    {
        var l = new List<string>();
        if (e.TryGetProperty("Tags", out var t) && t.ValueKind == JsonValueKind.Array)
            foreach (var x in t.EnumerateArray()) if (x.ValueKind == JsonValueKind.String && x.GetString() is { } s && s != "NotReplicated") l.Add(s);
        return l;
    }

    public static void Make(Stream from, string? before, string to, string version)
    {
        using var doc = JsonDocument.Parse(from, new JsonDocumentOptions { MaxDepth = 64 });
        var names = new HashSet<string>(StringComparer.Ordinal);
        var part = to + ".part";
        using (var file = File.Create(part))
        using (var w = new Utf8JsonWriter(file, new JsonWriterOptions { Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping }))
        {
            void list(IEnumerable<string> l) { w.WriteStartArray(); foreach (var x in l) w.WriteStringValue(x); w.WriteEndArray(); }
            w.WriteStartObject();
            w.WriteString("version", version);
            w.WriteStartArray("classes");
            foreach (var c in doc.RootElement.GetProperty("Classes").EnumerateArray())
            {
                var cn = S(c, "Name"); names.Add(cn);
                w.WriteStartObject();
                w.WriteString("n", cn);
                w.WriteString("s", S(c, "Superclass") is "<<<ROOT>>>" ? "" : S(c, "Superclass"));
                w.WritePropertyName("t"); list(Tags(c));
                w.WriteStartArray("m");
                if (c.TryGetProperty("Members", out var members))
                    foreach (var m in members.EnumerateArray())
                    {
                        var kind = S(m, "MemberType"); var mn = S(m, "Name"); names.Add(cn + "." + mn);
                        var what = kind switch
                        {
                            "Property" => m.TryGetProperty("ValueType", out var vt) ? TypeOf(vt) : "",
                            "Function" or "Callback" => Params(m) + ": " + (m.TryGetProperty("ReturnType", out var rt) ? TypeOf(rt) : "()"),
                            _ => Params(m),
                        };
                        w.WriteStartArray();
                        w.WriteStringValue(kind is { Length: > 0 } ? kind[..1] : "P"); w.WriteStringValue(mn); w.WriteStringValue(what); list(Tags(m)); w.WriteStringValue(Security(m));
                        w.WriteEndArray();
                    }
                w.WriteEndArray();
                w.WriteEndObject();
            }
            w.WriteEndArray();
            w.WriteStartArray("enums");
            foreach (var e in doc.RootElement.GetProperty("Enums").EnumerateArray())
            {
                var en = S(e, "Name"); names.Add("Enum." + en);
                w.WriteStartObject(); w.WriteString("n", en); w.WriteStartArray("i");
                foreach (var i in e.GetProperty("Items").EnumerateArray())
                {
                    names.Add($"Enum.{en}.{S(i, "Name")}");
                    w.WriteStartArray(); w.WriteStringValue(S(i, "Name")); w.WriteNumberValue(i.TryGetProperty("Value", out var v) && v.TryGetInt64(out var n) ? n : 0); w.WriteEndArray();
                }
                w.WriteEndArray(); w.WriteEndObject();
            }
            w.WriteEndArray();
            WriteNews(w, names, before);
            w.WriteEndObject();
        }
        File.Move(part, to, true);
    }

    static void WriteNews(Utf8JsonWriter w, HashSet<string> now, string? before)
    {
        if (before == null || !File.Exists(before)) return;
        try
        {
            using var f = File.OpenRead(before); using var old = JsonDocument.Parse(f);
            var was = new HashSet<string>(StringComparer.Ordinal);
            foreach (var c in old.RootElement.GetProperty("classes").EnumerateArray()) { var cn = S(c, "n"); was.Add(cn); foreach (var m in c.GetProperty("m").EnumerateArray()) was.Add(cn + "." + m[1].GetString()); }
            foreach (var e in old.RootElement.GetProperty("enums").EnumerateArray()) { var en = S(e, "n"); was.Add("Enum." + en); foreach (var i in e.GetProperty("i").EnumerateArray()) was.Add($"Enum.{en}.{i[0].GetString()}"); }
            w.WriteString("was", S(old.RootElement, "version"));
            w.WriteStartArray("news");
            foreach (var (sign, l) in new[] { ("+", now.Except(was)), ("-", was.Except(now)) })
                foreach (var x in l.Order(StringComparer.Ordinal).Take(600)) { w.WriteStartArray(); w.WriteStringValue(sign); w.WriteStringValue(x); w.WriteEndArray(); }
            w.WriteEndArray();
        }
        catch (Exception ex) when (ex is JsonException or IOException or KeyNotFoundException) { }
    }
}
