using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace Skyvaint;

/// <summary>
/// Rainmeter formulas: the "(…)" maths that skins use in Calc measures, positions, sizes and IfConditions.
/// Operators (in order, loosest first): ?: · || · &amp;&amp; · = == != &lt;&gt; · &lt; &gt; &lt;= &gt;= · &lt;&lt; &gt;&gt; · + - · * / % · ** ·
/// unary - + ! ~. Functions: Abs Acos Asin Atan Atan2 Ceil Clamp Cos Exp Floor Frac Ln Log Max Min Rad Deg Round Sgn
/// Sin Sqrt Tan Trunc. PI and E are constants; any other name is looked up (a measure's number, Counter, Random…).
/// Bad input gives 0 rather than an error, like Rainmeter's log-and-carry-on.
/// </summary>
static class RmMath
{
    public static double Eval(string text, Func<string, double?> lookup)
    {
        try
        {
            var p = new Parser(text, lookup);
            var v = p.Ternary();
            return double.IsFinite(v) ? v : 0;
        }
        catch { return 0; }
    }

    /// <summary>A number option: plain ("12.5"), a formula ("(#W# * 2)") or nothing (the fallback).</summary>
    public static double Num(string? text, double fallback, Func<string, double?> lookup)
    {
        if (string.IsNullOrWhiteSpace(text)) return fallback;
        var t = text.Trim();
        if (double.TryParse(t, NumberStyles.Float, CultureInfo.InvariantCulture, out var v)) return v;
        if (t.StartsWith('(')) return Eval(t, lookup);
        // Rainmeter reads the leading number of things like "10px".
        var m = Regex.Match(t, @"^[-+]?\d*\.?\d+");
        return m.Success && double.TryParse(m.Value, NumberStyles.Float, CultureInfo.InvariantCulture, out v) ? v : fallback;
    }

    sealed class Parser(string s, Func<string, double?> lookup)
    {
        int i;
        void Ws() { while (i < s.Length && char.IsWhiteSpace(s[i])) i++; }
        bool Eat(string op)
        {
            Ws();
            if (string.CompareOrdinal(s, i, op, 0, op.Length) != 0) return false;
            i += op.Length;
            return true;
        }
        char Peek() { Ws(); return i < s.Length ? s[i] : '\0'; }

        public double Ternary()
        {
            var c = Or();
            if (Eat("?"))
            {
                var a = Ternary();
                Eat(":");
                var b = Ternary();
                return c != 0 ? a : b;
            }
            return c;
        }
        double Or() { var v = And(); while (Eat("||")) { var r = And(); v = (v != 0 || r != 0) ? 1 : 0; } return v; }
        double And() { var v = BitOr(); while (Eat("&&")) { var r = BitOr(); v = (v != 0 && r != 0) ? 1 : 0; } return v; }
        double BitOr()
        {
            var v = BitXor();
            while (Peek() == '|' && !(i + 1 < s.Length && s[i + 1] == '|')) { i++; v = (long)v | (long)BitXor(); }
            return v;
        }
        double BitXor() { var v = BitAnd(); while (Peek() == '^') { i++; v = (long)v ^ (long)BitAnd(); } return v; }
        double BitAnd()
        {
            var v = Equality();
            while (Peek() == '&' && !(i + 1 < s.Length && s[i + 1] == '&')) { i++; v = (long)v & (long)Equality(); }
            return v;
        }
        double Equality()
        {
            var v = Relation();
            while (true)
            {
                if (Eat("==") || (Peek() == '=' && Eat("="))) v = v == Relation() ? 1 : 0;
                else if (Eat("!=") || Eat("<>")) v = v != Relation() ? 1 : 0;
                else return v;
            }
        }
        double Relation()
        {
            var v = Shift();
            while (true)
            {
                if (Eat("<=")) v = v <= Shift() ? 1 : 0;
                else if (Eat(">=")) v = v >= Shift() ? 1 : 0;
                else if (Peek() == '<' && !Next("<<") && !Next("<>")) { i++; v = v < Shift() ? 1 : 0; }
                else if (Peek() == '>' && !Next(">>")) { i++; v = v > Shift() ? 1 : 0; }
                else return v;
            }
        }
        bool Next(string op) => string.CompareOrdinal(s, i, op, 0, op.Length) == 0;
        double Shift()
        {
            var v = Add();
            while (true)
            {
                if (Eat("<<")) v = (long)v << (int)Add();
                else if (Eat(">>")) v = (long)v >> (int)Add();
                else return v;
            }
        }
        double Add()
        {
            var v = Mul();
            while (true)
            {
                var c = Peek();
                if (c == '+') { i++; v += Mul(); }
                else if (c == '-') { i++; v -= Mul(); }
                else return v;
            }
        }
        double Mul()
        {
            var v = Pow();
            while (true)
            {
                var c = Peek();
                if (c == '*' && !Next("**")) { i++; v *= Pow(); }
                else if (c == '/') { i++; var d = Pow(); v = d == 0 ? 0 : v / d; }
                else if (c == '%') { i++; var d = Pow(); v = d == 0 ? 0 : v % d; }
                else return v;
            }
        }
        double Pow()
        {
            var v = Unary();
            if (Eat("**")) return Math.Pow(v, Pow());
            return v;
        }
        double Unary()
        {
            var c = Peek();
            if (c == '-') { i++; return -Unary(); }
            if (c == '+') { i++; return Unary(); }
            if (c == '!' && !Next("!=")) { i++; return Unary() == 0 ? 1 : 0; }
            if (c == '~') { i++; return ~(long)Unary(); }
            return Primary();
        }
        double Primary()
        {
            var c = Peek();
            if (c == '(')
            {
                i++;
                var v = Ternary();
                Eat(")");
                return v;
            }
            if (char.IsDigit(c) || c == '.') return Number();
            if (char.IsLetter(c) || c == '_' || c == '#' || c == '@')
            {
                int start = i;
                while (i < s.Length && (char.IsLetterOrDigit(s[i]) || s[i] is '_' or '.' or '#' or '@' or ':')) i++;
                var name = s[start..i];
                if (Peek() == '(')
                {
                    i++;
                    var args = new List<double>();
                    if (Peek() != ')')
                    {
                        do args.Add(Ternary()); while (Eat(","));
                    }
                    Eat(")");
                    return Call(name, args);
                }
                return name.ToLowerInvariant() switch
                {
                    "pi" => Math.PI,
                    "e" => Math.E,
                    _ => lookup(name) ?? 0,
                };
            }
            // Something we don't know: skip it so the rest still works.
            i++;
            return 0;
        }
        double Number()
        {
            Ws();
            if (i + 1 < s.Length && s[i] == '0' && (s[i + 1] is 'x' or 'X' or 'b' or 'B' or 'o' or 'O'))
            {
                int radix = s[i + 1] is 'x' or 'X' ? 16 : s[i + 1] is 'b' or 'B' ? 2 : 8;
                i += 2;
                int st = i;
                while (i < s.Length && Uri.IsHexDigit(s[i])) i++;
                try { return Convert.ToInt64(s[st..i], radix); } catch { return 0; }
            }
            int start = i;
            while (i < s.Length && (char.IsDigit(s[i]) || s[i] == '.')) i++;
            if (i < s.Length && s[i] is 'e' or 'E' && i + 1 < s.Length && (char.IsDigit(s[i + 1]) || s[i + 1] is '-' or '+'))
            {
                i += 2;
                while (i < s.Length && char.IsDigit(s[i])) i++;
            }
            return double.TryParse(s[start..i], NumberStyles.Float, CultureInfo.InvariantCulture, out var v) ? v : 0;
        }
        static double Call(string name, List<double> a)
        {
            double A(int n) => n < a.Count ? a[n] : 0;
            switch (name.ToLowerInvariant())
            {
                case "abs": return Math.Abs(A(0));
                case "acos": return Math.Acos(A(0));
                case "asin": return Math.Asin(A(0));
                case "atan": return Math.Atan(A(0));
                case "atan2": return Math.Atan2(A(0), A(1));
                case "ceil": return Math.Ceiling(A(0));
                case "clamp": return Math.Clamp(A(0), Math.Min(A(1), A(2)), Math.Max(A(1), A(2)));
                case "cos": return Math.Cos(A(0));
                case "exp": return Math.Exp(A(0));
                case "floor": return Math.Floor(A(0));
                case "frac": return A(0) - Math.Truncate(A(0));
                case "ln": return A(0) <= 0 ? 0 : Math.Log(A(0));
                case "log": return A(0) <= 0 ? 0 : Math.Log10(A(0));
                case "max": return a.Count == 0 ? 0 : a.Max();
                case "min": return a.Count == 0 ? 0 : a.Min();
                case "rad": return A(0) * Math.PI / 180;
                case "deg": return A(0) * 180 / Math.PI;
                case "round": return a.Count > 1 ? Math.Round(A(0), Math.Clamp((int)A(1), 0, 15), MidpointRounding.AwayFromZero) : Math.Round(A(0), MidpointRounding.AwayFromZero);
                case "sgn": return Math.Sign(A(0));
                case "sin": return Math.Sin(A(0));
                case "sqrt": return A(0) < 0 ? 0 : Math.Sqrt(A(0));
                case "tan": return Math.Tan(A(0));
                case "trunc": return Math.Truncate(A(0));
                case "random": return Random.Shared.NextDouble() * (a.Count > 1 ? A(1) - A(0) : 1) + (a.Count > 1 ? A(0) : 0);
                default: return 0;
            }
        }
    }

    // ---------------------------------------------------------------- time

    /// <summary>C's strftime, which is what Rainmeter's Time measure uses for Format: %H:%M, %A %#d %B, …</summary>
    public static string Strftime(DateTime t, string fmt, CultureInfo culture)
    {
        if (fmt.Equals("locale-time", StringComparison.OrdinalIgnoreCase)) return t.ToString("t", culture);
        if (fmt.Equals("locale-date", StringComparison.OrdinalIgnoreCase)) return t.ToString("d", culture);
        var sb = new StringBuilder();
        for (int i = 0; i < fmt.Length; i++)
        {
            char c = fmt[i];
            if (c != '%' || i + 1 >= fmt.Length) { sb.Append(c); continue; }
            c = fmt[++i];
            bool noPad = false;
            if (c == '#' && i + 1 < fmt.Length) { noPad = true; c = fmt[++i]; }
            string Two(int v) => noPad ? v.ToString(CultureInfo.InvariantCulture) : v.ToString("00", CultureInfo.InvariantCulture);
            switch (c)
            {
                case 'a': sb.Append(t.ToString("ddd", culture)); break;
                case 'A': sb.Append(t.ToString("dddd", culture)); break;
                case 'b': case 'h': sb.Append(t.ToString("MMM", culture)); break;
                case 'B': sb.Append(t.ToString("MMMM", culture)); break;
                case 'c': sb.Append(noPad ? t.ToString("F", culture) : t.ToString("g", culture)); break;
                case 'C': sb.Append(Two(t.Year / 100)); break;
                case 'd': sb.Append(Two(t.Day)); break;
                case 'D': sb.Append(t.ToString("MM/dd/yy", CultureInfo.InvariantCulture)); break;
                case 'e': sb.Append(t.Day.ToString(CultureInfo.InvariantCulture).PadLeft(noPad ? 1 : 2)); break;
                case 'F': sb.Append(t.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)); break;
                case 'g': sb.Append(Two(ISOWeek.GetYear(t) % 100)); break;
                case 'G': sb.Append(ISOWeek.GetYear(t)); break;
                case 'H': sb.Append(Two(t.Hour)); break;
                case 'I': sb.Append(Two(t.Hour % 12 == 0 ? 12 : t.Hour % 12)); break;
                case 'j': sb.Append(noPad ? t.DayOfYear.ToString(CultureInfo.InvariantCulture) : t.DayOfYear.ToString("000", CultureInfo.InvariantCulture)); break;
                case 'm': sb.Append(Two(t.Month)); break;
                case 'M': sb.Append(Two(t.Minute)); break;
                case 'n': sb.Append('\n'); break;
                case 'p': sb.Append(t.Hour < 12 ? (culture.DateTimeFormat.AMDesignator is { Length: > 0 } am ? am : "AM") : (culture.DateTimeFormat.PMDesignator is { Length: > 0 } pm ? pm : "PM")); break;
                case 'r': sb.Append(t.ToString("hh:mm:ss tt", CultureInfo.InvariantCulture)); break;
                case 'R': sb.Append(t.ToString("HH:mm", CultureInfo.InvariantCulture)); break;
                case 'S': sb.Append(Two(t.Second)); break;
                case 't': sb.Append('\t'); break;
                case 'T': sb.Append(t.ToString("HH:mm:ss", CultureInfo.InvariantCulture)); break;
                case 'u': sb.Append(t.DayOfWeek == DayOfWeek.Sunday ? 7 : (int)t.DayOfWeek); break;
                case 'U': sb.Append(Two((t.DayOfYear + 6 - (int)t.DayOfWeek) / 7)); break;
                case 'V': sb.Append(Two(ISOWeek.GetWeekOfYear(t))); break;
                case 'w': sb.Append((int)t.DayOfWeek); break;
                case 'W': sb.Append(Two((t.DayOfYear + 6 - ((int)t.DayOfWeek + 6) % 7) / 7)); break;
                case 'x': sb.Append(noPad ? t.ToString("D", culture) : t.ToString("d", culture)); break;
                case 'X': sb.Append(t.ToString("T", culture)); break;
                case 'y': sb.Append(Two(t.Year % 100)); break;
                case 'Y': sb.Append(t.Year); break;
                case 'z': { var o = TimeZoneInfo.Local.GetUtcOffset(t); sb.Append((o < TimeSpan.Zero ? "-" : "+") + o.ToString("hhmm", CultureInfo.InvariantCulture)); break; }
                case 'Z': sb.Append(TimeZoneInfo.Local.IsDaylightSavingTime(t) ? TimeZoneInfo.Local.DaylightName : TimeZoneInfo.Local.StandardName); break;
                case '%': sb.Append('%'); break;
                default: sb.Append('%').Append(c); break;
            }
        }
        return sb.ToString();
    }

    /// <summary>The Uptime measure's Format: %4 days, %3 hours, %2 minutes, %1 seconds, each with an optional printf
    /// spec between ! marks (%2!02i! is minutes as two digits).</summary>
    public static string Uptime(TimeSpan up, string fmt, bool daysInHours)
    {
        long[] parts = [0, up.Seconds, up.Minutes, daysInHours ? (long)up.TotalHours : up.Hours, daysInHours ? 0 : up.Days];
        return Regex.Replace(fmt, @"%([1-4])(?:!([^!]*)!)?", m =>
        {
            long v = parts[m.Groups[1].Value[0] - '0'];
            var spec = m.Groups[2].Value;
            var pad = Regex.Match(spec, @"^0?(\d+)");
            return pad.Success && spec.StartsWith('0') ? v.ToString(new string('0', int.Parse(pad.Groups[1].Value)), CultureInfo.InvariantCulture) : v.ToString(CultureInfo.InvariantCulture);
        });
    }
}
