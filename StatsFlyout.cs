using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Text.Json.Nodes;

namespace Skyvaint;

/// <summary>
/// The panel at the tray: a small Saturn in the colours of the theme, how busy this PC is, and Open and Quit. It comes on
/// a click (the tray icon, the logo on a NEXUS bar, Stats in the tray menu), never by hovering, and goes on a click
/// elsewhere. Drawn by hand (no web page), and it only reads and moves while it is open.
/// </summary>
sealed class StatsFlyout : Form
{
    const int Wide = 348, Head = 128, Dials = 118, Line = 38, Net = 66, Foot = 66; // at 100 percent

    readonly Action open, quit;
    readonly Func<(Color, Color)> colours;
    readonly System.Windows.Forms.Timer tick = new() { Interval = 1000 }, frame = new() { Interval = 25 };
    readonly System.Diagnostics.Stopwatch clock = new();
    readonly List<double> down = [], up = []; // the last minute, from when it was opened
    Rectangle anchor;
    Point home; // where it comes to rest; it slides the last bit
    string side = "bottom";
    JsonObject? sys;
    int hot = -1; // 0 open, 1 quit
    Rectangle openR, quitR;
    double[] shown = [0, 0, 0]; // what the dials show, on their way to the real figure
    Color accent = Color.FromArgb(40, 200, 255), extra = Color.FromArgb(155, 123, 255);

    // Saturn has a picture of its own, drawn anew for each frame.
    Curtain.Saturn? saturn;
    Bitmap? sky; Graphics? skyG; int[] skyPx = []; GCHandle skyPin;

    [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int value, int size);

    public StatsFlyout(Action open, Action quit, Func<(Color, Color)> colours)
    {
        this.open = open; this.quit = quit; this.colours = colours;
        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false;
        StartPosition = FormStartPosition.Manual;
        TopMost = true;
        BackColor = Color.FromArgb(3, 5, 10);
        DoubleBuffered = true;
        Text = "skyvaint";
        tick.Tick += (_, _) => Read();
        frame.Tick += (_, _) => { Watch(); Step(); };
    }
    protected override bool ShowWithoutActivation => true;
    protected override CreateParams CreateParams { get { var cp = base.CreateParams; cp.ExStyle |= 0x80 | 0x08000000; return cp; } } // tool window, no activate

    float K => DeviceDpi / 96f;
    int S(float v) => (int)Math.Round(v * K);

    /// <summary>Shows the panel next to <paramref name="near"/>, kept on screen and away from the edge it came from.</summary>
    public void ShowAt(Rectangle near, Point cursor, string edge)
    {
        anchor = near; side = edge; wasDown = true;
        bool fresh = !Visible;
        if (fresh) Begin();
        var size = Measure();
        var wa = Screen.FromPoint(cursor).WorkingArea;
        int gap = S(12), x = cursor.X - size.Width / 2, y = cursor.Y - size.Height / 2;
        // Away from the edge it sits on: above a bar at the bottom, below one at the top, beside one on a side.
        switch (edge)
        {
            case "top": y = near.Bottom + gap; break;
            case "left": x = near.Right + gap; break;
            case "right": x = near.Left - size.Width - gap; break;
            default: y = near.Top - size.Height - gap; break;
        }
        home = new Point(Math.Clamp(x, wa.Left + S(8), wa.Right - size.Width - S(8)), Math.Clamp(y, wa.Top + S(8), wa.Bottom - size.Height - S(8)));
        Bounds = new Rectangle(home, size);
        if (fresh)
        {
            Opacity = 0;
            Show();
            try { int round = 2, line = ColorTranslator.ToWin32(Mix(BackColor, accent, 0.28)); DwmSetWindowAttribute(Handle, 33, ref round, 4); DwmSetWindowAttribute(Handle, 34, ref line, 4); } catch { }
            Read();
            tick.Start();
            frame.Start();
        }
        Invalidate();
    }

    void Begin()
    {
        (accent, extra) = colours();
        down.Clear(); up.Clear(); shown = [0, 0, 0]; clock.Restart();
        DropSky();
        int w = S(176), h = S(196);
        saturn = new Curtain.Saturn(w, h, accent, extra) { Word = false };
        skyPx = new int[w * h]; skyPin = GCHandle.Alloc(skyPx, GCHandleType.Pinned);
        sky = new Bitmap(w, h, w * 4, PixelFormat.Format32bppPArgb, skyPin.AddrOfPinnedObject()); skyG = Graphics.FromImage(sky);
    }
    void DropSky()
    {
        saturn?.Dispose(); saturn = null; skyG?.Dispose(); skyG = null; sky?.Dispose(); sky = null;
        if (skyPin.IsAllocated) skyPin.Free(); skyPx = [];
    }

    public void HideNow()
    {
        tick.Stop();
        frame.Stop();
        Hide();
        DropSky();
        LiveStats.Close();
    }

    // Goes away on a click anywhere but the panel. A click on what opened it is left to that (it toggles the panel).
    bool wasDown = true;
    void Watch()
    {
        bool isDown = Control.MouseButtons != MouseButtons.None;
        if (isDown && !wasDown)
        {
            var p = Cursor.Position;
            if (!Bounds.Contains(p) && !Rectangle.Inflate(anchor, S(6), S(6)).Contains(p)) { HideNow(); return; }
        }
        wasDown = isDown;
    }

    void Step()
    {
        if (!Visible) return;
        double t = clock.Elapsed.TotalSeconds, e = Ease(t / 0.24);
        if (Opacity < 1) Opacity = e;
        int off = (int)Math.Round((1 - e) * S(14));
        var at = side switch { "top" => new Point(home.X, home.Y - off), "left" => new Point(home.X - off, home.Y), "right" => new Point(home.X + off, home.Y), _ => new Point(home.X, home.Y + off) };
        if (Location != at) Location = at;
        double[] want = [Num(sys?["cpu"]) ?? 0, Num(sys?["gpu"]) ?? 0, Ram() is { } r ? r.used / r.total * 100 : 0];
        for (int i = 0; i < 3; i++) shown[i] += (want[i] - shown[i]) * 0.14;
        Invalidate();
    }
    static double Ease(double x) { x = Math.Clamp(x, 0, 1); return 1 - Math.Pow(1 - x, 3); }

    async void Read()
    {
        var s = await Task.Run(() => { try { return SystemStats.Read(); } catch (Exception ex) { StartupGuard.Log("Stats panel", ex); return null; } });
        if (IsDisposed || !Visible) return;
        sys = s ?? sys;
        Keep(down, Num(sys?["netIn"])); Keep(up, Num(sys?["netOut"]));
        // A drive came or went: grow away from the edge it sits on.
        var size = Measure();
        if (size.Height != Height) { if (side is not ("top" or "left" or "right")) home.Y -= size.Height - Height; Height = size.Height; }
    }
    static void Keep(List<double> l, double? v) { l.Add(v ?? 0); if (l.Count > 60) l.RemoveAt(0); }

    List<JsonObject> Drives() => (sys?["drives"] as JsonArray)?.OfType<JsonObject>().ToList() ?? [];
    Size Measure() => new(S(Wide), S(Head + Dials + Line + Net + 26 + Math.Max(1, Drives().Count) * Line + Foot));

    // ---------- the figures: what could not be measured is a dash, never a zero ----------

    static double? Num(JsonNode? n) => n != null && double.TryParse(n.ToString(), NumberStyles.Float, CultureInfo.InvariantCulture, out var v) ? v : null;
    (double used, double total)? Ram() => Num(sys?["ramTotal"]) is { } t && t > 0 && Num(sys?["ramUsed"]) is { } u ? (u, t) : null;
    JsonObject? Card() { var name = sys?["gpuName"]?.ToString(); return (sys?["gpus"] as JsonArray)?.OfType<JsonObject>().FirstOrDefault(c => c["name"]?.ToString() == name); }

    // Same units as Task Manager (1 GB = 1024 MB).
    const double KB = 1024, MB = KB * 1024, GB = MB * 1024, TB = GB * 1024;
    static string Bytes(double b) => b >= TB ? (b / TB).ToString("0.0") + " TB" : b >= GB ? (b / GB).ToString(b >= 100 * GB ? "0" : "0.0") + " GB" : b >= MB ? (b / MB).ToString("0") + " MB" : (b / KB).ToString("0") + " KB";
    static string Speed(double b) => b >= MB ? (b / MB).ToString("0.0") + " MB/s" : (b / KB).ToString("0") + " KB/s";

    // ---------- drawing ----------

    static readonly Color Ink = Color.FromArgb(232, 239, 247), Mist = Color.FromArgb(139, 152, 169), Faint = Color.FromArgb(86, 97, 111), Amber = Color.FromArgb(255, 191, 92), Ember = Color.FromArgb(255, 107, 107);
    static Color Mix(Color a, Color b, double k) => Color.FromArgb((int)(a.R + (b.R - a.R) * k), (int)(a.G + (b.G - a.G) * k), (int)(a.B + (b.B - a.B) * k));
    static string Face(string want, string other) { try { using var f = new FontFamily(want); return want; } catch { return other; } }
    static readonly string Digits = Face("Bahnschrift", "Segoe UI"), Words = Face("Segoe UI Variable Text", "Segoe UI");
    Font F(string face, float px, FontStyle style = FontStyle.Regular) => new(face, px * K, style, GraphicsUnit.Pixel);

    protected override void OnPaint(PaintEventArgs e)
    {
        try { Draw(e.Graphics); } catch (Exception ex) { StartupGuard.Log("Stats panel", ex); }
    }

    void Draw(Graphics g)
    {
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;
        double t = clock.Elapsed.TotalSeconds; int pad = S(22), w = Width - pad * 2, y;
        using var name = F(Digits, 25); using var big = F(Digits, 21); using var body = F(Words, 12.5f); using var small = F(Words, 11.5f); using var button = F(Words, 13.5f, FontStyle.Bold);
        using var ink = new SolidBrush(Ink); using var mist = new SolidBrush(Mist); using var faint = new SolidBrush(Faint);

        // Light from the planet falls on the top of the panel.
        using (var path = new GraphicsPath())
        {
            path.AddEllipse(S(-150), S(-170), S(470), S(470));
            using var glow = new PathGradientBrush(path) { CenterColor = Color.FromArgb(46, extra), SurroundColors = [Color.FromArgb(0, extra)], CenterPoint = new PointF(S(84), S(66)) }; g.FillPath(glow, path);
        }
        if (saturn != null && skyG != null && sky != null)
        {
            Array.Clear(skyPx); saturn.Draw(skyG, skyPx, t + 0.45, 0); skyG.Flush(FlushIntention.Sync);
            g.DrawImage(sky, new Rectangle(S(-4), S(-20), sky.Width, sky.Height));
        }
        double say = Ease((t - 0.12) / 0.5); int lift = (int)((1 - say) * S(8));
        using (var b = new SolidBrush(Color.FromArgb((int)(255 * say), Ink))) g.DrawString("skyvaint", name, b, S(182), S(39) + lift, StringFormat.GenericTypographic);
        using (var b = new SolidBrush(Color.FromArgb((int)(255 * say), Mix(accent, Ink, 0.25)))) g.DrawString("utility " + Fixer.Text(Fixer.Current), body, b, S(183), S(71) + lift, StringFormat.GenericTypographic);

        // Three dials.
        y = S(Head); int cell = w / 3;
        Dial(g, pad + cell / 2, y, 0, "Processor", Num(sys?["cpu"]) != null, big, small, ink, mist);
        Dial(g, pad + cell + cell / 2, y, 1, "Graphics", Num(sys?["gpu"]) != null, big, small, ink, mist);
        Dial(g, pad + cell * 2 + cell / 2, y, 2, "Memory", Ram() != null, big, small, ink, mist);
        y += S(Dials);

        var card = Card(); double? vu = Num(card?["vramUsed"]), vt = Num(card?["vramTotal"]);
        Bar(g, ref y, pad, w, "Graphics memory", vu is { } u && vt is > 0 ? $"{Bytes(u)} of {Bytes(vt.Value)}" : "—", vu is { } q && vt is > 0 ? q / vt.Value : null, body, ink, mist);
        Network(g, y, pad, w, body, ink, mist); y += S(Net);

        using (var line = new Pen(Color.FromArgb(26, 150, 185, 220))) g.DrawLine(line, pad, y + S(6), pad + w, y + S(6));
        y += S(26);
        var drives = Drives(); if (drives.Count == 0) g.DrawString(sys == null ? "Reading the drives" : "No drives found", body, faint, pad, y, StringFormat.GenericTypographic);
        foreach (var d in drives)
        {
            string label = d["label"]?.ToString() ?? "", n = d["name"]?.ToString() ?? ""; double? total = Num(d["total"]), free = Num(d["free"]);
            Bar(g, ref y, pad, w, label != "" ? $"{label} ({n})" : n, total is > 0 && free is { } f ? $"{Bytes(f)} free" : "—", total is > 0 && free is { } f2 ? (total.Value - f2) / total.Value : null, body, ink, mist);
        }

        // Open and Quit.
        int bh = S(38), by = Height - S(Foot) + S(8), qw = S(84), gap = S(10); openR = new Rectangle(pad, by, w - qw - gap, bh); quitR = new Rectangle(pad + w - qw, by, qw, bh);
        using (var path = Round(openR, bh / 2)) { using var fill = new LinearGradientBrush(Rectangle.Inflate(openR, 1, 1), hot == 0 ? Mix(accent, Color.White, 0.28) : accent, hot == 0 ? Mix(extra, Color.White, 0.28) : Mix(accent, extra, 0.7), 12f); g.FillPath(fill, path); }
        using (var path = Round(quitR, bh / 2)) { using var fill = new SolidBrush(hot == 1 ? Color.FromArgb(70, Ember) : Color.FromArgb(22, 150, 185, 220)); g.FillPath(fill, path); }
        using var mid = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center }; using var dark = new SolidBrush(Color.FromArgb(0, 19, 28)); using var red = new SolidBrush(Color.FromArgb(255, 190, 190));
        g.DrawString("Open skyvaint", button, dark, openR, mid); g.DrawString("Quit", button, hot == 1 ? red : mist, quitR, mid);
    }

    // A ring that fills up, with a bright point at its end; amber, then red, when little is left.
    void Dial(Graphics g, int cx, int top, int i, string what, bool known, Font big, Font small, Brush ink, Brush mist)
    {
        int d = S(74); float v = (float)Math.Clamp(shown[i], 0, 100), sweep = 360f * v / 100, thick = 4.5f * K; var r = new RectangleF(cx - d / 2f, top + S(4), d, d);
        using (var track = new Pen(Color.FromArgb(30, 150, 185, 220), thick)) g.DrawEllipse(track, r);
        Color a = v > 92 ? Ember : v > 80 ? Amber : accent, b = v > 80 ? a : Mix(accent, extra, 0.85);
        if (known && sweep > 1)
        {
            using (var soft = new Pen(Color.FromArgb(34, a), thick * 2.6f) { StartCap = LineCap.Round, EndCap = LineCap.Round }) g.DrawArc(soft, r, -90, sweep);
            // The colour runs along the ring: short pieces, each a little further on.
            int n = Math.Max(1, (int)(sweep / 6)); for (int k = 0; k < n; k++) { using var p = new Pen(Mix(b, a, (k + 1.0) / n), thick) { StartCap = k == 0 ? LineCap.Round : LineCap.Flat }; g.DrawArc(p, r, -90 + sweep * k / n, sweep / n + (k < n - 1 ? 0.8f : 0)); }
            double end = (sweep - 90) * Math.PI / 180; float ex = cx + (float)Math.Cos(end) * d / 2, ey = r.Top + d / 2f + (float)Math.Sin(end) * d / 2, z = thick * 0.95f;
            using var tip = new SolidBrush(Mix(a, Color.White, 0.75)); g.FillEllipse(tip, ex - z / 2, ey - z / 2, z, z); using var halo = new SolidBrush(Color.FromArgb(50, a)); g.FillEllipse(halo, ex - z * 1.5f, ey - z * 1.5f, z * 3, z * 3);
        }
        using var mid = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center };
        g.DrawString(known ? Math.Round(v) + "%" : "—", big, ink, new RectangleF(cx - d, r.Top + 1.5f * K, d * 2, d), mid); g.DrawString(what, small, mist, new RectangleF(cx - d, r.Bottom + S(7), d * 2, S(20)), mid);
    }

    void Bar(Graphics g, ref int y, int pad, int w, string what, string value, double? part, Font f, Brush ink, Brush mist)
    {
        using var right = new StringFormat(StringFormat.GenericTypographic) { Alignment = StringAlignment.Far }; using var cut = new StringFormat(StringFormat.GenericTypographic) { Trimming = StringTrimming.EllipsisCharacter, FormatFlags = StringFormatFlags.NoWrap };
        g.DrawString(what, f, mist, new RectangleF(pad, y, w * 0.6f, S(18)), cut); g.DrawString(value, f, ink, new RectangleF(pad, y, w, S(18)), right);
        float ty = y + S(23), th = 3 * K; using (var track = new SolidBrush(Color.FromArgb(30, 150, 185, 220))) using (var p = Round(new RectangleF(pad, ty, w, th), th / 2)) g.FillPath(track, p);
        if (part is { } k && k > 0.004)
        {
            k = Math.Min(1, k) * Ease((clock.Elapsed.TotalSeconds - 0.15) / 0.9); var r = new RectangleF(pad, ty, Math.Max(th, (float)(w * k)), th); Color a = part > 0.95 ? Ember : part > 0.88 ? Amber : accent;
            using var fill = new LinearGradientBrush(new RectangleF(r.X - 1, r.Y - 1, r.Width + 2, r.Height + 2), part > 0.88 ? a : Mix(accent, extra, 0.85), a, 0f); using var p = Round(r, th / 2); g.FillPath(fill, p);
        }
        y += S(Line);
    }

    // The last minute, down as a filled line and up as a thin one, on the same scale.
    void Network(Graphics g, int y, int pad, int w, Font f, Brush ink, Brush mist)
    {
        double? i = Num(sys?["netIn"]), o = Num(sys?["netOut"]); using var right = new StringFormat(StringFormat.GenericTypographic) { Alignment = StringAlignment.Far };
        g.DrawString(sys?["net"]?.ToString() is { Length: > 0 } n ? n : "Network", f, mist, pad, y, StringFormat.GenericTypographic); g.DrawString(i != null && o != null ? $"↓ {Speed(i.Value)}   ↑ {Speed(o.Value)}" : "—", f, ink, new RectangleF(pad, y, w, S(18)), right);
        float top = y + S(24), h = S(28), bottom = top + h; using (var line = new Pen(Color.FromArgb(30, 150, 185, 220))) g.DrawLine(line, pad, bottom, pad + w, bottom);
        if (down.Count < 2) return; double max = Math.Max(64 * KB, Math.Max(down.Max(), up.Max())) * 1.1;
        PointF[] pts(List<double> l) => l.Select((v, k) => new PointF(pad + w - (l.Count - 1 - k) * w / 59f, bottom - (float)(v / max) * h)).ToArray();
        var d = pts(down); using (var area = new GraphicsPath()) { area.AddLines(d); area.AddLine(d[^1], new PointF(d[^1].X, bottom)); area.AddLine(new PointF(d[^1].X, bottom), new PointF(d[0].X, bottom)); area.CloseFigure(); using var fill = new LinearGradientBrush(new RectangleF(pad, top - 1, w, h + 2), Color.FromArgb(90, accent), Color.FromArgb(0, accent), 90f); g.FillPath(fill, area); }
        using (var p = new Pen(Color.FromArgb(170, extra), 1.2f * K) { LineJoin = LineJoin.Round }) g.DrawLines(p, pts(up)); using (var p = new Pen(accent, 1.6f * K) { LineJoin = LineJoin.Round }) g.DrawLines(p, d);
        float z = 5 * K; using var dot = new SolidBrush(Mix(accent, Color.White, 0.6)); g.FillEllipse(dot, d[^1].X - z / 2, d[^1].Y - z / 2, z, z);
    }

    static GraphicsPath Round(RectangleF r, float rad)
    {
        var p = new GraphicsPath(); float d = Math.Max(0.5f, Math.Min(rad * 2, Math.Min(r.Width, r.Height)));
        p.AddArc(r.Left, r.Top, d, d, 180, 90); p.AddArc(r.Right - d, r.Top, d, d, 270, 90); p.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90); p.AddArc(r.Left, r.Bottom - d, d, d, 90, 90); p.CloseFigure(); return p;
    }

    // ---------- the two buttons ----------

    protected override void OnMouseMove(MouseEventArgs e)
    {
        base.OnMouseMove(e);
        hot = openR.Contains(e.Location) ? 0 : quitR.Contains(e.Location) ? 1 : -1;
        Cursor = hot >= 0 ? Cursors.Hand : Cursors.Default;
    }
    protected override void OnMouseLeave(EventArgs e) { base.OnMouseLeave(e); hot = -1; }
    protected override void OnMouseUp(MouseEventArgs e)
    {
        base.OnMouseUp(e);
        if (e.Button != MouseButtons.Left) return;
        if (openR.Contains(e.Location)) { HideNow(); open(); }
        else if (quitR.Contains(e.Location)) { HideNow(); quit(); }
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing) { tick.Dispose(); frame.Dispose(); DropSky(); LiveStats.Close(); }
        base.Dispose(disposing);
    }
}
