using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.Runtime.InteropServices;

namespace Skyvaint;

/// <summary>What a pop-up says.</summary>
sealed class PopNote
{
    public string Key = "", Kind = "note"; // call, missed, text, note
    public string Who = "", Text = "", From = "", Shout = "";
    public byte[]? Face;
    public (string id, string say)[] Acts = [];
    public double Stay = 7; // seconds; 0 stays until it is taken away
}

/// <summary>
/// The small pop-ups for a call or a message. Each is a window of its own that never takes the keyboard or the front, so a
/// game stays in front. Two looks, drawn here by hand: a cut manga panel with an aura burning round it, and a hologram.
/// A click opens it in skyvaint, a right click or the cross puts it away; it waits while the pointer is on it.
/// </summary>
sealed class PhonePop : Form
{
    const float Rim = 30; // room round the panel for the aura
    static readonly List<PhonePop> open = [];

    public readonly PopNote Note;
    readonly Action<PopNote, string> act; readonly string look, corner; readonly Color a, b; readonly float size;
    readonly System.Diagnostics.Stopwatch clock = System.Diagnostics.Stopwatch.StartNew(); readonly System.Windows.Forms.Timer frame = new() { Interval = 15 };
    Bitmap? face, page; Graphics? pen; string hot = ""; double held, last, leaving = -1; float y = float.NaN; bool over;

    protected override bool ShowWithoutActivation => true;
    protected override CreateParams CreateParams { get { var cp = base.CreateParams; cp.ExStyle |= 0x80 | 0x08000000 | 0x80000 | 0x8; return cp; } } // tool window, never active, layered, on top

    PhonePop(PopNote note, Action<PopNote, string> act, string look, string corner, float size, Color a, Color b)
    {
        Note = note; this.act = act; this.look = look; this.corner = corner; this.size = size; this.a = a; this.b = b;
        FormBorderStyle = FormBorderStyle.None; ShowInTaskbar = false; StartPosition = FormStartPosition.Manual; TopMost = true; Text = "Phone";
        face = Picture(note.Face);
        frame.Tick += (_, _) => { try { Step(); } catch (Exception ex) { StartupGuard.Log("Phone pop-up: " + ex.GetType().Name); Gone(); } };
    }

    /// <summary>Shows one, or changes the one with the same key that is there already.</summary>
    public static void Show(PopNote note, Action<PopNote, string> act, string look, string corner, float size, Color a, Color b)
    {
        foreach (var o in open.Where(o => o.Note.Key == note.Key).ToList()) o.Gone();
        while (open.Count >= 4 && open.FirstOrDefault(o => o.Note.Kind != "call") is { } oldest) oldest.Gone();
        var p = new PhonePop(note, act, look, corner, size, a, b); open.Add(p); p.Place(true); p.Show(); p.frame.Start(); p.Step();
    }
    public static void Take(string key) { foreach (var o in open.Where(o => o.Note.Key == key && o.leaving < 0).ToList()) o.leaving = o.clock.Elapsed.TotalSeconds; }
    public static void TakeAll() { foreach (var o in open.ToList()) o.Gone(); }
    void Gone() { open.Remove(this); frame.Stop(); Close(); Dispose(); }

    static Bitmap? Picture(byte[]? bytes)
    {
        if (bytes == null || bytes.Length == 0) return null;
        try { using var s = new MemoryStream(bytes); using var i = Image.FromStream(s, false, true); if (i.Width > 2048 || i.Height > 2048) return null; var p = new Bitmap(128, 128, PixelFormat.Format32bppPArgb); using var g = Graphics.FromImage(p); g.InterpolationMode = InterpolationMode.HighQualityBicubic; float k = Math.Max(128f / i.Width, 128f / i.Height); g.DrawImage(i, 64 - i.Width * k / 2, 64 - i.Height * k / 2, i.Width * k, i.Height * k); return p; }
        catch { return null; }
    }

    float K => DeviceDpi / 96f * size;
    internal static SizeF Panel(PopNote n) => n.Kind == "call" ? new(408, 158) : new(388, n.Acts.Length > 0 ? 152 : 122);

    // They stand under each other from their corner, the newest nearest to it.
    void Place(bool first)
    {
        var wa = Screen.PrimaryScreen!.WorkingArea; var s = Panel(Note); int w = (int)((s.Width + Rim * 2) * K), h = (int)((s.Height + Rim * 2) * K); bool top = corner.StartsWith("top"), left = corner.EndsWith("left");
        float at = 0; foreach (var o in Enumerable.Reverse(open)) { if (o == this) break; at += (Panel(o.Note).Height + 14) * K; }
        float want = top ? wa.Top + at - (Rim - 14) * K : wa.Bottom - h - at + (Rim - 14) * K; y = first || float.IsNaN(y) ? want : y + (want - y) * 0.22f; if (Math.Abs(want - y) < 1) y = want;
        Bounds = new Rectangle(left ? (int)(wa.Left - (Rim - 14) * K) : (int)(wa.Right - w + (Rim - 14) * K), (int)y, w, h);
    }

    void Step()
    {
        double t = clock.Elapsed.TotalSeconds, d = t - last; last = t;
        if (!over && leaving < 0) held += d;
        if (leaving < 0 && Note.Stay > 0 && held > Note.Stay) leaving = t;
        double go = leaving < 0 ? 0 : (t - leaving) / 0.34; if (go >= 1) { Gone(); return; }
        Place(false);
        if (page == null || page.Width != Width || page.Height != Height) { pen?.Dispose(); page?.Dispose(); page = new Bitmap(Width, Height, PixelFormat.Format32bppPArgb); pen = Graphics.FromImage(page); }
        pen!.ResetTransform(); pen.Clear(Color.Transparent);
        Draw(pen, Note, face, K, t, go, hot, over, look, corner.EndsWith("left"), a, b, Note.Stay > 0 ? held / Note.Stay : 0);
        WidgetForm.BlitTo(Handle, Left, Top, page, 255);
        frame.Interval = t < 0.7 || go > 0 || over ? 15 : 30;
    }

    string Under(Point p) { foreach (var (id, r) in Spots(Note)) { var q = new RectangleF((r.X + Rim) * K, (r.Y + Rim) * K, r.Width * K, r.Height * K); if (q.Contains(p)) return id; } return "open"; }
    protected override void OnMouseMove(MouseEventArgs e) { over = true; hot = Under(e.Location); Cursor = Cursors.Hand; }
    protected override void OnMouseLeave(EventArgs e) { over = false; hot = ""; }
    protected override void OnMouseUp(MouseEventArgs e)
    {
        if (leaving >= 0) return; string what = e.Button == MouseButtons.Right ? "away" : Under(e.Location);
        leaving = clock.Elapsed.TotalSeconds; act(Note, what);
    }
    protected override void Dispose(bool d) { if (d) { frame.Dispose(); pen?.Dispose(); page?.Dispose(); face?.Dispose(); page = face = null; pen = null; } base.Dispose(d); }

    // ---------- drawing, in units of the panel (0,0 is its corner) ----------

    static readonly Color Ink = Color.FromArgb(236, 243, 250), Black = Color.FromArgb(5, 7, 13);
    static readonly string Loud = Has("Bahnschrift") ? "Bahnschrift" : "Segoe UI", Words = Has("Segoe UI Variable Text") ? "Segoe UI Variable Text" : "Segoe UI";
    static bool Has(string f) { try { using var x = new FontFamily(f); return true; } catch { return false; } }
    static Color Mix(Color x, Color z, double k) => Color.FromArgb((int)(x.R + (z.R - x.R) * k), (int)(x.G + (z.G - x.G) * k), (int)(x.B + (z.B - x.B) * k));
    static Color A(double alpha, Color c) => Color.FromArgb((int)Math.Clamp(alpha, 0, 255), c);
    static double Ease(double x) { x = Math.Clamp(x, 0, 1); return 1 - Math.Pow(1 - x, 3); }
    static double Kick(double x) { x = Math.Clamp(x, 0, 1); return 1 + 2.2 * Math.Pow(x - 1, 3) + 1.2 * Math.Pow(x - 1, 2); } // a little too far, then back

    /// <summary>What can be pressed, besides the panel itself.</summary>
    static IEnumerable<(string id, RectangleF at)> Spots(PopNote n)
    {
        var s = Panel(n); yield return ("away", new RectangleF(s.Width - 40, 6, 30, 26));
        float x = 118; foreach (var (id, say) in n.Acts) { float w = 26 + say.Length * 7.4f; yield return (id, new RectangleF(x, s.Height - 42, w, 28)); x += w + 8; }
    }
    static PointF[] Cut(RectangleF r, float lean) => [new(r.X + lean, r.Y), new(r.Right, r.Y), new(r.Right - lean, r.Bottom), new(r.X, r.Bottom)];

    internal static void Draw(Graphics g, PopNote n, Bitmap? face, float k, double t, double go, string hot, bool over, string look, bool left, Color a, Color b, double used)
    {
        g.SmoothingMode = SmoothingMode.AntiAlias; g.TextRenderingHint = TextRenderingHint.AntiAlias; g.InterpolationMode = InterpolationMode.HighQualityBilinear; g.PixelOffsetMode = PixelOffsetMode.HighQuality;
        var s = Panel(n); g.ScaleTransform(k, k); g.TranslateTransform(Rim, Rim);
        if (n.Kind == "missed") { a = Color.FromArgb(255, 107, 107); b = Color.FromArgb(255, 191, 92); }
        if (n.Kind == "call" && go == 0) { double ring = t % 1.5; if (ring < 0.5) { float q = (float)(Math.Sin(ring * 75) * 1.7 * (1 - ring * 2)); g.TranslateTransform(q, q * 0.4f); } }
        if (look == "holo") Holo(g, n, face, s, t, go, hot, left, a, b, used); else Manga(g, n, face, s, t, go, hot, over, left, a, b, used);
    }

    static void Manga(Graphics g, PopNote n, Bitmap? face, SizeF s, double t, double go, string hot, bool over, bool left, Color a, Color b, double used)
    {
        // It is slashed open from one side and cut in two when it goes.
        double come = Ease(t / 0.3); float way = left ? -1 : 1, push = (float)((1 - Kick(t / 0.42)) * 120 * way); g.TranslateTransform(push, 0);
        PointF[] shape = [new(16, 4), new(s.Width - 2, 0), new(s.Width - 18, s.Height - 5), new(0, s.Height)];
        double strong = come * (1 - go);

        // The aura: tongues of light that lick outward, two layers against each other.
        for (int layer = 0; layer < 2; layer++) { using var p = Flame(shape, t * (layer == 0 ? 1 : 1.5) + layer * 9, layer == 0 ? 24 : 14, n.Kind == "call" ? 1.25 : 1); using var br = new SolidBrush(A((layer == 0 ? 62 : 96) * strong, layer == 0 ? b : a)); g.FillPath(br, p); }

        if (go > 0) { Halves(g, s, go, () => Body(A(255 * (1 - go), Color.White).A)); return; }
        var state = g.Save(); if (come < 1) { float x = (float)(left ? s.Width * come * 1.25 : s.Width * (1 - come * 1.25)); using var open = new GraphicsPath(); open.AddPolygon(left ? (PointF[])[new(-60, -60), new(x + 40, -60), new(x - 40, s.Height + 60), new(-60, s.Height + 60)] : [new(x + 40, -60), new(s.Width + 60, -60), new(s.Width + 60, s.Height + 60), new(x - 40, s.Height + 60)]); g.SetClip(open, CombineMode.Intersect); }
        Body(255); g.Restore(state);
        // The slash itself.
        if (t < 0.36) { double q = t / 0.36; float x = (float)(left ? s.Width * q * 1.25 : s.Width * (1 - q * 1.25)); PointF[] blade = [new(x + 52, -26), new(x + 46, -26), new(x - 48, s.Height + 26), new(x - 44, s.Height + 26)]; using var w = new SolidBrush(A(255 * (1 - q), Color.White)); g.FillPolygon(w, blade); using var gl = new Pen(A(120 * (1 - q), a), 9); g.DrawLine(gl, x + 49, -26, x - 46, s.Height + 26); }

        void Body(int alpha)
        {
            double f = alpha / 255.0; using var path = new GraphicsPath(); path.AddPolygon(shape);
            using (var fill = new SolidBrush(A(250 * f, Black))) g.FillPath(fill, path);
            var keep = g.Save(); g.SetClip(path, CombineMode.Intersect);
            // Speed lines run out of the picture, slowly turning.
            var c = new PointF(58, s.Height / 2); for (int i = 0; i < 44; i++) { double r = i * 0.1428 + Math.Sin(i * 7.7) * 0.05 + t * 0.05, w = 0.010 + 0.012 * Math.Abs(Math.Sin(i * 3.1 + t * 2)); float near = 62 + 26 * (float)Math.Abs(Math.Sin(i * 5.3)); PointF At(double u, float d) => new(c.X + (float)Math.Cos(u) * d, c.Y + (float)Math.Sin(u) * d); using var ln = new SolidBrush(A((i % 3 == 0 ? 64 : 30) * f, i % 3 == 0 ? a : Ink)); g.FillPolygon(ln, [At(r, near), At(r - w, 460), At(r + w, 460)]); }
            // Printed dots, larger toward the far corner, drifting.
            float drift = (float)(t * 5 % 9); for (int iy = 0; iy < 11; iy++) for (int ix = 0; ix < 20; ix++) { float x = s.Width - 176 + ix * 9 + (iy % 2) * 4.5f + drift, yy = s.Height - 88 + iy * 9, d = (ix / 20f + iy / 11f) * 2.7f; if (d < 0.7f) continue; using var dot = new SolidBrush(A(58 * f, b)); g.FillEllipse(dot, x - d, yy - d, d * 2, d * 2); }
            using (var dim = new LinearGradientBrush(new RectangleF(99, -1, 230, s.Height + 2), A(190 * f, Black), A(0, Black), 0f)) g.FillRectangle(dim, 100, 0, 228, s.Height);

            // The picture's own cell, with a burst behind it.
            PointF[] cell = [new(16, 4), new(112, 2.4f), new(96, s.Height - 1.5f), new(0, s.Height)]; using (var cp = new GraphicsPath())
            {
                cp.AddPolygon(cell); var keep2 = g.Save(); g.SetClip(cp, CombineMode.Intersect);
                using (var bg = new LinearGradientBrush(new RectangleF(-1, -1, 116, s.Height + 2), A(255 * f, Mix(a, Black, 0.35)), A(255 * f, Mix(b, Black, 0.5)), 60f)) g.FillRectangle(bg, 0, 0, 114, s.Height);
                using (var burst = Star(c, 20, 74 + 5 * (float)Math.Sin(t * 5), 40, t * 0.35)) using (var bb = new SolidBrush(A(235 * f, Mix(a, Color.White, 0.55)))) g.FillPath(bb, burst);
                using (var burst = Star(c, 20, 60 + 4 * (float)Math.Sin(t * 5 + 1), 36, -t * 0.3)) using (var bb = new SolidBrush(A(255 * f, Black))) g.FillPath(bb, burst);
                Portrait(g, n, face, c, 31, f, a); g.Restore(keep2);
            }
            using (var sep = new Pen(A(255 * f, Color.White), 3.2f)) g.DrawLine(sep, 112, 2.4f, 96, s.Height - 1.5f);
            Say(g, n, s, f, t, a, 124); Tags(g, n, s, f, t, hot, a, b, true);
            if (n.Stay > 0) { using var left2 = new SolidBrush(A(255 * f, a)); g.FillRectangle(left2, 98, s.Height - 8, (float)((s.Width - 116) * Math.Clamp(1 - used, 0, 1)), 4); }
            g.Restore(keep);
            using (var line = new Pen(A(255 * f, Color.White), 3.4f) { LineJoin = LineJoin.Miter }) g.DrawPath(line, path);
            // The shout breaks out of the panel.
            if (n.Shout != "") Shout(g, n.Shout, new PointF(s.Width - 86, n.Kind == "call" ? 34 : 6), f, t, a, n.Kind == "call" ? 34 : 23);
        }
    }
    static void Halves(Graphics g, SizeF s, double go, Action body)
    {
        float far = (float)(go * go * 70); for (int i = 0; i < 2; i++) { var keep = g.Save(); g.TranslateTransform(i == 0 ? -far : far, i == 0 ? -far * 0.25f : far * 0.25f); using var half = new GraphicsPath(); half.AddPolygon(i == 0 ? (PointF[])[new(-40, -60), new(s.Width * 0.62f, -60), new(s.Width * 0.40f, s.Height + 60), new(-40, s.Height + 60)] : [new(s.Width * 0.62f, -60), new(s.Width + 60, -60), new(s.Width + 60, s.Height + 60), new(s.Width * 0.40f, s.Height + 60)]); g.SetClip(half, CombineMode.Intersect); body(); g.Restore(keep); }
    }
    static GraphicsPath Star(PointF c, int n, float far, float near, double turn)
    {
        var p = new GraphicsPath(); var l = new PointF[n * 2]; for (int i = 0; i < n * 2; i++) { double u = Math.PI * i / n + turn; float d = i % 2 == 0 ? far * (0.86f + 0.14f * (float)Math.Sin(i * 4.1)) : near; l[i] = new(c.X + (float)Math.Cos(u) * d, c.Y + (float)Math.Sin(u) * d); }
        p.AddPolygon(l); return p;
    }
    // The outline, walked round, pushed outward by tongues that rise.
    static GraphicsPath Flame(PointF[] shape, double t, float high, double wild)
    {
        var mid = new PointF(shape.Average(p => p.X), shape.Average(p => p.Y)); var l = new List<PointF>(); int k = 0;
        for (int i = 0; i < shape.Length; i++)
        {
            PointF p = shape[i], q = shape[(i + 1) % shape.Length]; float len = (float)Math.Sqrt((q.X - p.X) * (q.X - p.X) + (q.Y - p.Y) * (q.Y - p.Y)); int steps = Math.Max(3, (int)(len / 11));
            float nx = (q.Y - p.Y) / len, ny = -(q.X - p.X) / len; for (int j = 0; j < steps; j++, k++)
            {
                float u = j / (float)steps; double wave = 0.5 + 0.5 * Math.Sin(k * 1.9 + t * 7) * Math.Sin(k * 0.73 - t * 4.3); float up = ny < -0.5f ? 1.15f : ny > 0.5f ? 0.45f : 0.7f, d = (float)((k % 2 == 0 ? 0.22 : 1) * wave * wild) * high * up + 2;
                l.Add(new(p.X + (q.X - p.X) * u + nx * d, p.Y + (q.Y - p.Y) * u + ny * d - (k % 2 == 0 ? 0 : d * 0.25f)));
            }
        }
        var path = new GraphicsPath(); path.AddClosedCurve(l.ToArray(), 0.35f); return path;
    }

    static void Portrait(Graphics g, PopNote n, Bitmap? face, PointF c, float r, double f, Color a)
    {
        using var round = new GraphicsPath(); round.AddEllipse(c.X - r, c.Y - r, r * 2, r * 2);
        if (face != null) { var keep = g.Save(); g.SetClip(round, CombineMode.Intersect); using var at = new ImageAttributes(); at.SetColorMatrix(new ColorMatrix { Matrix33 = (float)f }); g.DrawImage(face, Rectangle.Round(new RectangleF(c.X - r, c.Y - r, r * 2, r * 2)), 0, 0, face.Width, face.Height, GraphicsUnit.Pixel, at); g.Restore(keep); }
        else
        {
            using var bg = new SolidBrush(A(255 * f, Mix(a, Black, 0.72))); g.FillPath(bg, round); string ch = (n.Who.FirstOrDefault(char.IsLetterOrDigit) is var x && x != 0 ? x.ToString() : "?").ToUpperInvariant();
            using var p = new GraphicsPath(); using var fam = new FontFamily(Loud); using var mid = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center }; p.AddString(ch, fam, (int)FontStyle.Bold, r * 1.25f, new RectangleF(c.X - r, c.Y - r + 2, r * 2, r * 2), mid); using var w = new SolidBrush(A(255 * f, Color.White)); g.FillPath(w, p);
        }
        using var ring = new Pen(A(255 * f, Color.White), 2.4f); g.DrawPath(ring, round);
    }

    static void Say(Graphics g, PopNote n, SizeF s, double f, double t, Color a, float x)
    {
        using var cut = new StringFormat(StringFormat.GenericTypographic) { Trimming = StringTrimming.EllipsisCharacter, FormatFlags = StringFormatFlags.NoWrap }; using var wrap = new StringFormat(StringFormat.GenericTypographic) { Trimming = StringTrimming.EllipsisWord, FormatFlags = 0 };
        using var small = new Font(Words, 11.5f, FontStyle.Bold, GraphicsUnit.Pixel); using var body = new Font(Words, 14f, FontStyle.Regular, GraphicsUnit.Pixel); float slide = (float)((1 - Ease((t - 0.14) / 0.4)) * 18); double fade = f * Ease((t - 0.14) / 0.3);
        using var hi = new SolidBrush(A(255 * fade, Mix(a, Color.White, 0.35))); using var ink = new SolidBrush(A(255 * fade, Color.White)); using var mist = new SolidBrush(A(255 * fade, Color.FromArgb(202, 214, 228)));
        bool call = n.Kind == "call"; float w = s.Width - x - (call ? 128 : 92); g.DrawString(n.From, small, hi, new RectangleF(x + slide, 15, w, 16), cut);
        float px = call ? 27 : 21; using var who = new Font(Loud, px, FontStyle.Bold, GraphicsUnit.Pixel); g.DrawString(n.Who, who, ink, new RectangleF(x + slide, call ? 34 : 31, s.Width - x - (call ? 108 : 40), px * 1.35f), cut);
        float ty = call ? 72 : 60, room = s.Height - ty - (n.Acts.Length > 0 ? 48 : 16); int rows = Math.Max(1, (int)((room + 3) / 18.6f)); g.DrawString(n.Text, body, mist, new RectangleF(x + slide, ty, s.Width - x - 34, rows * 18.9f), wrap);
    }

    static void Tags(Graphics g, PopNote n, SizeF s, double f, double t, string hot, Color a, Color b, bool manga)
    {
        using var font = new Font(Words, 12.5f, FontStyle.Bold, GraphicsUnit.Pixel); using var mid = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center, FormatFlags = StringFormatFlags.NoWrap }; int i = 0;
        foreach (var (id, r0) in Spots(n))
        {
            bool on = hot == id; if (id == "away") { using var x = new Pen(A((on ? 255 : 130) * f, Color.White), on ? 2.6f : 1.8f) { StartCap = LineCap.Round, EndCap = LineCap.Round }; float cx = r0.X + 15, cy = r0.Y + 14, d = 4.5f; g.DrawLine(x, cx - d, cy - d, cx + d, cy + d); g.DrawLine(x, cx + d, cy - d, cx - d, cy + d); continue; }
            double come = Ease((t - 0.26 - i * 0.07) / 0.3); var r = r0; r.Y += (float)((1 - come) * 14) - (on ? 2 : 0); using var p = new GraphicsPath(); p.AddPolygon(Cut(r, 7)); bool first = i++ == 0;
            if (on || first) { using var fill = new LinearGradientBrush(RectangleF.Inflate(r, 1, 1), A(255 * f * come, on ? Mix(a, Color.White, 0.4) : a), A(255 * f * come, on ? Mix(b, Color.White, 0.4) : Mix(a, b, 0.6)), 0f); g.FillPath(fill, p); }
            else { using var fill = new SolidBrush(A((manga ? 235 : 90) * f * come, manga ? Black : Mix(a, Black, 0.6))); g.FillPath(fill, p); using var line = new Pen(A(230 * f * come, manga ? Color.White : a), 1.6f); g.DrawPath(line, p); }
            using var ink = new SolidBrush(A(255 * f * come, on || first ? Color.FromArgb(2, 14, 24) : Color.White)); g.DrawString(n.Acts.First(q => q.id == id).say, font, ink, r, mid);
        }
    }

    static void Shout(Graphics g, string say, PointF c, double f, double t, Color a, float px)
    {
        double come = Kick((t - 0.2) / 0.3); if (t < 0.2) return; var keep = g.Save(); g.TranslateTransform(c.X, c.Y); g.RotateTransform(-9 + (float)Math.Sin(t * 9) * 1.4f); float z = (float)come * (1 + 0.03f * (float)Math.Sin(t * 13)); g.ScaleTransform(Math.Max(0.01f, z), Math.Max(0.01f, z));
        using var p = new GraphicsPath(FillMode.Winding); using var fam = new FontFamily(Loud); using var mid = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center }; p.AddString(say, fam, (int)(FontStyle.Bold | FontStyle.Italic), px, new PointF(0, 0), mid);
        using (var o = new Pen(A(255 * f, Black), 9) { LineJoin = LineJoin.Round }) g.DrawPath(o, p); using (var o = new Pen(A(255 * f, Color.White), 4.5f) { LineJoin = LineJoin.Round }) g.DrawPath(o, p); using var fill = new SolidBrush(A(255 * f, Mix(a, Black, 0.12))); g.FillPath(fill, p); g.Restore(keep);
    }

    static void Holo(Graphics g, PopNote n, Bitmap? face, SizeF s, double t, double go, string hot, bool left, Color a, Color b, double used)
    {
        // Switched on like a projection: a line that opens up, with a flicker; it folds back into the line when it goes.
        double open = go > 0 ? 1 - go : Ease(t / 0.34), flick = t < 0.55 && ((int)(t * 34) % 3 == 0) ? 0.45 : 1, f = Math.Min(1, open * 1.6) * flick * (0.94 + 0.06 * Math.Sin(t * 21));
        float h = Math.Max(2, (float)(s.Height * open)); var keep = g.Save(); g.TranslateTransform(0, (s.Height - h) / 2); g.ScaleTransform(1, h / s.Height); g.TranslateTransform((float)((1 - open) * (left ? -26 : 26)), 0);
        const float c = 16; PointF[] shape = [new(c, 0), new(s.Width, 0), new(s.Width, s.Height - c), new(s.Width - c, s.Height), new(0, s.Height), new(0, c)]; using var path = new GraphicsPath(); path.AddPolygon(shape);
        for (int i = 3; i >= 1; i--) { using var glow = new Pen(A(26 * f, a), i * 7) { LineJoin = LineJoin.Round }; g.DrawPath(glow, path); }
        using (var fill = new LinearGradientBrush(new RectangleF(-1, -1, s.Width + 2, s.Height + 2), A(226 * f, Mix(a, Black, 0.86)), A(214 * f, Mix(b, Black, 0.82)), 20f)) g.FillPath(fill, path);
        var inside = g.Save(); g.SetClip(path, CombineMode.Intersect);
        // A net of six-sided cells, lit where a wave passes.
        for (int iy = -1; iy < 9; iy++) for (int ix = 0; ix < 18; ix++) { float hx = ix * 26 + (iy & 1) * 13, hy = iy * 22.5f, d = 14.2f; double lit = Math.Max(0, Math.Sin(hx * 0.021 + hy * 0.03 - t * 2.6)); if (lit < 0.25) continue; var hex = new PointF[6]; for (int q = 0; q < 6; q++) { double u = Math.PI / 3 * q + Math.PI / 6; hex[q] = new(hx + (float)Math.Cos(u) * d, hy + (float)Math.Sin(u) * d); } using var hp = new Pen(A(46 * lit * f, a), 1); g.DrawPolygon(hp, hex); }
        using (var line = new Pen(A(20 * f, Color.White), 1)) for (float yy = (float)(t * 12 % 4); yy < s.Height; yy += 4) g.DrawLine(line, 0, yy, s.Width, yy);
        float scan = (float)(t * 62 % (s.Height + 60)) - 30; using (var sc = new LinearGradientBrush(new RectangleF(0, scan - 1, s.Width, 32), A(0, a), A(58 * f, a), 90f)) g.FillRectangle(sc, 0, scan, s.Width, 30);
        // The picture floats in turning rings.
        var m = new PointF(60, s.Height / 2); for (int i = 0; i < 3; i++) { float r = 38 + i * 6.5f; using var rp = new Pen(A((230 - i * 55) * f, i == 1 ? b : a), i == 0 ? 2.4f : 1.4f); for (int q = 0; q < 3; q++) g.DrawArc(rp, m.X - r, m.Y - r, r * 2, r * 2, (float)(t * (i % 2 == 0 ? 70 : -95) + q * 120), 74 - i * 14); }
        Portrait(g, n, face, m, 30, f, a); Say(g, n, s, f, t, a, 124); Tags(g, n, s, f, t, hot, a, b, false);
        if (n.Stay > 0) { using var rest = new SolidBrush(A(220 * f, a)); g.FillRectangle(rest, 0, s.Height - 3, (float)(s.Width * Math.Clamp(1 - used, 0, 1)), 3); }
        g.Restore(inside);
        using (var edge = new Pen(A(120 * f, a), 1.2f)) g.DrawPath(edge, path);
        using (var bold = new Pen(A(255 * f, Mix(a, Color.White, 0.45)), 3)) { const float e = 24; g.DrawLines(bold, (PointF[])[new(0, c + e), new(0, c), new(c, 0), new(c + e, 0)]); g.DrawLines(bold, (PointF[])[new(s.Width, s.Height - c - e), new(s.Width, s.Height - c), new(s.Width - c, s.Height), new(s.Width - c - e, s.Height)]); }
        if (n.Shout != "") { using var font = new Font(Loud, n.Kind == "call" ? 17 : 13, FontStyle.Bold, GraphicsUnit.Pixel); using var far = new StringFormat { Alignment = StringAlignment.Far }; double beat = n.Kind == "call" ? 0.55 + 0.45 * Math.Sin(t * 8) : 0.85; var at = new RectangleF(s.Width - 180, 12, 136, 24); using (var gh = new SolidBrush(A(130 * f * beat, b))) g.DrawString(n.Shout, font, gh, new RectangleF(at.X + 2.5f, at.Y, at.Width, at.Height), far); using var ink = new SolidBrush(A(255 * f * beat, Mix(a, Color.White, 0.4))); g.DrawString(n.Shout, font, ink, at, far); }
        g.Restore(keep);
    }

    /// <summary>One picture of it, for checking how it looks without showing a window.</summary>
    internal static Bitmap Sample(PopNote n, float k, double t, double go, string look, string hot, Color a, Color b)
    {
        var s = Panel(n); var p = new Bitmap((int)((s.Width + Rim * 2) * k), (int)((s.Height + Rim * 2) * k), PixelFormat.Format32bppPArgb); using var g = Graphics.FromImage(p); using var face = Picture(n.Face); Draw(g, n, face, k, t, go, hot, hot != "", look, false, a, b, 0.3); return p;
    }
}

/// <summary>The short sounds of the phone, made here: a ring of two notes and a small bell. No files.</summary>
static class PhoneSound
{
    static readonly System.Media.SoundPlayer player = new(); static string now = "";
    public static void Play(string what, double loud)
    {
        if (loud <= 0.01) return; Stop();
        try { player.Stream = Make(what, Math.Min(1, loud)); player.Load(); now = what; if (what == "ring") player.PlayLooping(); else player.Play(); } catch { now = ""; }
    }
    public static void Stop() { if (now == "") return; now = ""; try { player.Stop(); } catch { } }
    static MemoryStream Make(string what, double loud)
    {
        const int rate = 22050; (double at, double hz, double len)[] notes = what == "ring" ? [(0, 659.3, .5), (.11, 987.8, .5), (.22, 1318.5, .7), (.62, 659.3, .5), (.73, 987.8, .5), (.84, 1318.5, .9)] : what == "missed" ? [(0, 784, .4), (.14, 523.3, .7)] : [(0, 1046.5, .35), (.09, 1568, .7)];
        double all = what == "ring" ? 2.6 : 1.1; int n = (int)(rate * all); var w = new double[n];
        foreach (var (at, hz, len) in notes) for (int i = (int)(at * rate), e = Math.Min(n, i + (int)(len * rate)), z = i; z < e; z++) { double u = (z - i) / (double)rate; w[z] += Math.Exp(-u * 7) * Math.Min(1, u * 300) * (Math.Sin(2 * Math.PI * hz * u) + 0.35 * Math.Sin(4 * Math.PI * hz * u) * Math.Exp(-u * 9)); }
        var m = new MemoryStream(); var b = new BinaryWriter(m); b.Write("RIFF"u8); b.Write(36 + n * 2); b.Write("WAVEfmt "u8); b.Write(16); b.Write((short)1); b.Write((short)1); b.Write(rate); b.Write(rate * 2); b.Write((short)2); b.Write((short)16); b.Write("data"u8); b.Write(n * 2);
        foreach (var v in w) b.Write((short)Math.Clamp(v * loud * 9000, -32000, 32000)); m.Position = 0; return m;
    }
}
