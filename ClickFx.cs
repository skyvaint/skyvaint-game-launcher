using System.Drawing.Drawing2D;
using System.Drawing.Imaging;

namespace Skyvaint;

/// <summary>
/// What bursts out of an icon when you click it on the desktop (widgets and NEXUS bars): one small see-through window the
/// mouse goes through, there for about a second. Or a GIF of your own, played once.
/// </summary>
sealed class ClickFx : Form
{
    static readonly List<ClickFx> open = new();
    readonly System.Windows.Forms.Timer timer = new() { Interval = 15 };
    readonly System.Diagnostics.Stopwatch clock = System.Diagnostics.Stopwatch.StartNew();
    readonly string kind;
    readonly Color a, b;
    readonly Image? gif;
    readonly MemoryStream? gifData;
    readonly int[] ends = [];
    readonly int length = 900;
    readonly Bitmap frame;
    readonly (float ang, float speed, float size, float spin, int col)[] bits;
    int gifAt = -1;

    /// <summary>Plays an effect with its middle at a point on the screen. Unknown names and "none" do nothing.</summary>
    public static void Play(string kind, Point at, Color a, Color b, float size = 1, string? gifFile = null)
    {
        if (kind is "" or "none" || !SystemInformation.UIEffectsEnabled) return;
        while (open.Count >= 4) open[0].Close();
        try { new ClickFx(kind, at, a, b, Math.Clamp(size, 0.3f, 4), gifFile).Show(); }
        catch (Exception ex) { StartupGuard.Log("Click effect " + kind, ex); }
    }

    ClickFx(string kind, Point at, Color a, Color b, float scale, string? gifFile)
    {
        this.kind = kind; this.a = a; this.b = b;
        FormBorderStyle = FormBorderStyle.None; ShowInTaskbar = false; StartPosition = FormStartPosition.Manual; TopMost = true;
        int w = (int)(360 * scale * DeviceDpi / 96f), h = w;
        if (kind == "gif")
        {
            if (string.IsNullOrEmpty(gifFile) || !File.Exists(gifFile)) throw new Exception("the GIF is not there");
            gifData = new MemoryStream(File.ReadAllBytes(gifFile));
            gif = Image.FromStream(gifData);
            float s = w * 0.7f / Math.Max(gif.Width, gif.Height);
            h = Math.Max(1, (int)(gif.Height * s)); w = Math.Max(1, (int)(gif.Width * s));
            int n = gif.RawFormat.Equals(ImageFormat.Gif) ? gif.GetFrameCount(FrameDimension.Time) : 1;
            if (n > 1)
            {
                var d = gif.GetPropertyItem(0x5100)?.Value;
                ends = new int[n]; length = 0;
                for (int i = 0; i < n; i++) { int ms = d != null && d.Length >= (i + 1) * 4 ? BitConverter.ToInt32(d, i * 4) * 10 : 100; length += ms < 20 ? 100 : ms; ends[i] = length; }
                length = Math.Min(length, 8000);
            }
            else length = 1400;
        }
        else if (kind is "galaxy" or "saturn") length = 1300;
        else if (kind == "confetti") length = 1500;
        Bounds = new Rectangle(at.X - w / 2, at.Y - h / 2, w, h);
        frame = new Bitmap(w, h, PixelFormat.Format32bppPArgb);
        var rnd = new Random();
        bits = Enumerable.Range(0, kind is "galaxy" or "saturn" ? 260 : kind == "confetti" ? 70 : 44).Select(i => ((float)(rnd.NextDouble() * Math.PI * 2), 0.35f + (float)rnd.NextDouble() * 0.65f, 0.6f + (float)rnd.NextDouble(), (float)(rnd.NextDouble() - 0.5) * 9, rnd.Next(4))).ToArray();
        open.Add(this);
        timer.Tick += (_, _) => Next();
        Shown += (_, _) => { Next(); timer.Start(); };
        FormClosed += (_, _) => { open.Remove(this); timer.Dispose(); gif?.Dispose(); gifData?.Dispose(); frame.Dispose(); };
    }

    protected override bool ShowWithoutActivation => true;
    protected override CreateParams CreateParams { get { var cp = base.CreateParams; cp.ExStyle |= 0x80000 | 0x80 | 0x08000000 | 0x20 | 0x8; return cp; } } // layered, tool window, never active, the mouse goes through, on top
    protected override void OnPaint(PaintEventArgs e) { }
    protected override void OnPaintBackground(PaintEventArgs e) { }

    void Next()
    {
        double ms = clock.Elapsed.TotalMilliseconds;
        if (ms >= length) { Close(); return; }
        float t = (float)(ms / length), alpha = 1;
        using (var g = Graphics.FromImage(frame))
        {
            g.Clear(Color.Transparent);
            g.SmoothingMode = SmoothingMode.AntiAlias;
            if (kind == "gif") { Gif(g, (int)ms); alpha = Math.Min(1, (float)(length - ms) / 180); }
            else Draw(g, t);
        }
        WidgetForm.BlitTo(Handle, Left, Top, frame, (byte)(alpha * 255));
    }

    void Gif(Graphics g, int ms)
    {
        if (ends.Length > 1) { int i = Math.Max(0, Array.FindIndex(ends, e => ms < e)); if (i != gifAt) { gifAt = i; gif!.SelectActiveFrame(FrameDimension.Time, i); } }
        g.InterpolationMode = InterpolationMode.HighQualityBilinear;
        g.DrawImage(gif!, 0, 0, frame.Width, frame.Height);
    }

    static float Out(float x) => 1 - MathF.Pow(1 - Math.Clamp(x, 0, 1), 3);
    Color Tone(int i) => i switch { 0 => a, 1 => b, 2 => Color.White, _ => Color.FromArgb((a.R + b.R) / 2, (a.G + b.G) / 2, (a.B + b.B) / 2) };
    static Color At(Color c, float alpha) => Color.FromArgb((int)Math.Clamp(alpha * 255, 0, 255), c);

    void Draw(Graphics g, float t)
    {
        float R = frame.Width / 2f, k = frame.Width / 360f, fade = 1 - t * t;
        g.TranslateTransform(R, R);
        void Ring(Color c, float at, float wide, float alpha, float flat = 1) { if (alpha <= 0 || at < 1) return; for (int i = 3; i >= 1; i--) { using var p = new Pen(At(c, alpha * (i == 1 ? 1 : 0.18f)), wide * (i == 1 ? 1 : i * 2.4f)); g.DrawEllipse(p, -at, -at * flat, at * 2, at * 2 * flat); } }
        void Dot(Color c, float x, float y, float s, float alpha) { using var halo = new SolidBrush(At(c, alpha * 0.22f)); g.FillEllipse(halo, x - s * 2, y - s * 2, s * 4, s * 4); using var core = new SolidBrush(At(c, alpha)); g.FillEllipse(core, x - s / 2, y - s / 2, s, s); }
        switch (kind)
        {
            case "ripple":
                for (int i = 0; i < 3; i++) { float u = Math.Clamp(t * 1.5f - i * 0.2f, 0, 1); if (u > 0) Ring(i == 1 ? b : a, Out(u) * R * 0.82f, 2.4f * k, (1 - u) * 0.9f); }
                break;
            case "shock":
                Ring(Color.White, Out(t * 1.6f) * R * 0.86f, 9 * k * (1 - t), fade * 0.8f); Ring(a, Out(t * 1.35f) * R * 0.8f, 3 * k, fade);
                using (var flash = new SolidBrush(At(a, 0.5f * Math.Max(0, 1 - t * 5)))) g.FillEllipse(flash, -R * 0.4f, -R * 0.4f, R * 0.8f, R * 0.8f);
                break;
            case "sparks":
                foreach (var p in bits)
                {
                    float d = Out(t) * R * 0.92f * p.speed, back = Math.Max(0, d - 34 * k * (1 - t)), c = MathF.Cos(p.ang), s = MathF.Sin(p.ang), drop = t * t * 46 * k;
                    using var pen = new Pen(At(Tone(p.col), fade), 2.2f * k * p.size * (1 - t * 0.6f)) { StartCap = LineCap.Round, EndCap = LineCap.Round };
                    g.DrawLine(pen, c * back, s * back + drop, c * d, s * d + drop);
                }
                break;
            case "confetti":
                foreach (var p in bits)
                {
                    float d = Out(t * 1.4f) * R * 0.8f * p.speed, x = MathF.Cos(p.ang) * d, y = MathF.Sin(p.ang) * d - 40 * k * Out(t * 2) + t * t * 150 * k, w = 7 * k * p.size;
                    var st = g.Save(); g.TranslateTransform(x, y); g.RotateTransform(p.spin * t * 160); g.ScaleTransform(1, 0.35f + 0.65f * MathF.Abs(MathF.Cos(t * 14 * p.speed + p.ang)));
                    using var br = new SolidBrush(At(Tone(p.col), Math.Min(1, (1 - t) * 2.4f))); g.FillRectangle(br, -w / 2, -w / 3, w, w * 0.66f); g.Restore(st);
                }
                break;
            case "galaxy":
                foreach (var p in bits)
                {
                    float r = Out(t * 1.15f) * R * 0.85f * p.speed, w = p.ang * 0.35f + (p.col % 2) * MathF.PI + p.speed * 5 - t * 5.5f, tw = 0.6f + 0.4f * MathF.Sin(p.spin * 3 + t * 20);
                    Dot(Tone(p.col), MathF.Cos(w) * r, MathF.Sin(w) * r * 0.62f, 2.6f * k * p.size, fade * tw);
                }
                break;
            case "saturn":
            {
                float grow = Out(t * 1.8f), size = R * 0.2f * grow, st1 = Math.Clamp(1.5f - t * 1.5f, 0, 1);
                g.RotateTransform(-14);
                void Grains(bool front) { foreach (var p in bits) { float w = p.ang + t * (3.4f - p.speed * 1.6f), r = size * (1.55f + p.speed * 1.25f) + Math.Max(0, t - 0.5f) * R * p.speed; if (MathF.Sin(w) > 0 == front) Dot(Tone(p.col), MathF.Cos(w) * r, MathF.Sin(w) * r * 0.28f, 1.9f * k * p.size, st1 * 0.9f); } }
                Grains(false);
                if (size > 1) { using var ball = new GraphicsPath(); ball.AddEllipse(-size, -size, size * 2, size * 2); using var br = new PathGradientBrush(ball) { CenterPoint = new PointF(-size * 0.35f, -size * 0.4f), CenterColor = At(Color.White, st1), SurroundColors = [At(a, st1 * 0.85f)] }; g.FillPath(br, ball); }
                Grains(true);
                break;
            }
            default: // burst
                Ring(a, Out(t * 1.3f) * R * 0.62f, 3 * k * (1 - t) + 0.5f, fade * 0.8f);
                foreach (var p in bits) { float d = Out(t) * R * 0.9f * p.speed; Dot(Tone(p.col), MathF.Cos(p.ang) * d, MathF.Sin(p.ang) * d, 5 * k * p.size * (1 - t), fade); }
                break;
        }
    }
}
