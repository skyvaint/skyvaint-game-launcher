using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.Runtime.InteropServices;
using System.Text.Json.Nodes;

namespace Skyvaint;

/// <summary>
/// The first thing you see: the screen goes slowly black, a small Saturn made of light gathers in the middle over the
/// word STARTING, and when the page is ready its ring flies apart and the startup takes over from the same black.
///
/// It runs on a thread of its own, so it keeps moving while the program is busy starting. Two windows: a plain black
/// one whose opacity rises (Windows blends it, which costs nothing), and a small one with its own transparency for the
/// planet. It never takes the keyboard, and it always goes away by itself: after <see cref="Longest"/> ms at the latest.
/// </summary>
sealed class Curtain
{
    const int Fade = 950, Shortest = 2300, Longest = 18000, Leave = 620;

    public static Curtain? Current { get; private set; }

    readonly Screen screen;
    readonly Color accent, extra;
    readonly Thread thread;
    readonly System.Diagnostics.Stopwatch clock = new();
    volatile bool done;
    readonly bool quick; // coming back from the tray: short, and the planet only when it has to wait
    /// <summary>The screen is fully black: whatever is behind may change now.</summary>
    public volatile bool Black;
    Action? onLeave;

    /// <summary>Opens it, unless the startup or movement is switched off. A problem here never stops the program.</summary>
    public static void Open(JsonObject? config, JsonObject? state)
    {
        try
        {
            var own = config?["skyvaint"];
            if (own?["boot"]?["kind"]?.ToString() == "off" || own?["look"]?["motion"]?.ToString() == "off") return;
            if (own?["look"]?["motion"]?.ToString() == "auto" && !SystemInformation.UIEffectsEnabled) return;
            var (accent, extra) = Colours(config);
            Current = new Curtain(Where(config, state), accent, extra);
        }
        catch (Exception ex) { StartupGuard.Log("Curtain", ex); Current = null; }
    }

    /// <summary>The same black for coming back: null when movement is switched off or it could not open.</summary>
    public static Curtain? Return(Screen screen, JsonObject? config)
    {
        try
        {
            var motion = config?["skyvaint"]?["look"]?["motion"]?.ToString();
            if (Current != null || motion == "off" || (motion == "auto" && !SystemInformation.UIEffectsEnabled)) return null;
            var (accent, extra) = Colours(config);
            return Current = new Curtain(screen, accent, extra, true);
        }
        catch (Exception ex) { StartupGuard.Log("Curtain", ex); return null; }
    }

    /// <summary>The page is ready: let the planet go and lift the black. <paramref name="leaving"/> runs on this
    /// curtain's thread as it starts to lift. Before it has been seen long enough, it waits.</summary>
    public void Finish(Action leaving) { onLeave = leaving; done = true; }

    // The same choice as MainForm.TargetScreen, before there is a MainForm.
    static Screen Where(JsonObject? config, JsonObject? state)
    {
        var all = Screen.AllScreens;
        var here = Screen.FromPoint(Cursor.Position);
        Screen? named(string? n) => n == null ? null : all.FirstOrDefault(s => s.DeviceName.Equals(n, StringComparison.OrdinalIgnoreCase));
        var choice = config?["behavior"]?["screen"]?.ToString() ?? "cursor";
        return choice switch { "cursor" => here, "last" => named(state?["screen"]?.ToString()) ?? here, "primary" => Screen.PrimaryScreen ?? here, _ => named(choice) ?? Screen.PrimaryScreen ?? here };
    }

    /// <summary>The two colours of the theme in use, as the page saved them.</summary>
    internal static (Color accent, Color extra) Colours(JsonObject? config)
    {
        var light = config?["skyvaint"]?["look"]?["light"] as JsonArray;
        return (Colour(light is { Count: > 0 } ? light[0] : config?["theme"]?["accent"], "#28c8ff"), Colour(light is { Count: > 1 } ? light[1] : config?["theme"]?["accent2"], "#9b7bff"));
    }

    static Color Colour(JsonNode? from, string otherwise)
    {
        try { return ColorTranslator.FromHtml(from?.ToString() is { Length: 7 } s && s[0] == '#' ? s : otherwise); } catch { return ColorTranslator.FromHtml(otherwise); }
    }

    Curtain(Screen screen, Color accent, Color extra, bool quick = false)
    {
        this.quick = quick; this.screen = screen; this.accent = accent; this.extra = extra;
        thread = new Thread(Run) { IsBackground = true, Name = "Curtain" };
        thread.SetApartmentState(ApartmentState.STA);
        thread.Start();
    }

    void Run()
    {
        try
        {
            var b = screen.Bounds;
            using var black = new Sheet { BackColor = Color.Black, Bounds = b, Opacity = 0 };
            int h = Math.Min(900, (int)(b.Height * 0.62)), w = Math.Min(b.Width, (int)(h * 1.7));
            using var art = new Layer(w, h, new Point(b.Left + (b.Width - w) / 2, b.Top + (b.Height - h) / 2));
            using var saturn = new Saturn(w, h, accent, extra) { Word = !quick };
            int fade = quick ? 380 : Fade, shortest = quick ? 440 : Shortest, longest = quick ? 9000 : Longest, leave = quick ? 560 : Leave;
            black.Show(); black.Bounds = b; art.Show(black);
            clock.Start();
            double leaveAt = -1;
            using var tick = new System.Windows.Forms.Timer { Interval = 15 };
            tick.Tick += (_, _) =>
            {
                double t = clock.Elapsed.TotalMilliseconds;
                try
                {
                    if (leaveAt < 0 && ((done && t > shortest) || t > longest))
                    {
                        leaveAt = t;
                        try { onLeave?.Invoke(); } catch (Exception ex) { StartupGuard.Log("Curtain", ex); }
                    }
                    double k = leaveAt < 0 ? 0 : Math.Min(1, (t - leaveAt) / leave);
                    if (k >= 1) { tick.Stop(); Application.ExitThread(); return; }
                    double f = Math.Min(1, t / fade); f = f * f * (3 - 2 * f);
                    if (t > fade + 30) Black = true;
                    black.Opacity = f * (1 - Math.Clamp((k - 0.25) / 0.75, 0, 1));
                    if (!quick) art.Repaint((g, px) => saturn.Draw(g, px, t / 1000, k));
                    else if (t > 900 && (leaveAt < 0 || leaveAt > 900)) art.Repaint((g, px) => saturn.Draw(g, px, (t - 700) / 1000, k));
                }
                catch (Exception ex) { StartupGuard.Log("Curtain", ex); tick.Stop(); Application.ExitThread(); }
            };
            tick.Start();
            Application.Run();
        }
        catch (Exception ex) { StartupGuard.Log("Curtain", ex); }
        finally
        {
            if (Current == this) Current = null;
            // Lifted by an error before the page was told: tell it now, so it does not wait.
            Black = true;
            if (!quick && done && clock.Elapsed.TotalMilliseconds < Shortest) try { onLeave?.Invoke(); } catch { }
        }
    }

    /// <summary>A window that is only looked at: no focus, no taskbar button, not in Alt+Tab.</summary>
    class Sheet : Form
    {
        public Sheet() { FormBorderStyle = FormBorderStyle.None; StartPosition = FormStartPosition.Manual; ShowInTaskbar = false; TopMost = true; }
        protected override bool ShowWithoutActivation => true;
        protected override CreateParams CreateParams { get { var p = base.CreateParams; p.ExStyle |= 0x08000000 /* NOACTIVATE */ | 0x80 /* TOOLWINDOW */ | 0x8 /* TOPMOST */; return p; } }
    }

    /// <summary>A window drawn from a picture with its own transparency.</summary>
    sealed class Layer : Sheet
    {
        [StructLayout(LayoutKind.Sequential)] struct BITMAPINFOHEADER { public int Size, Width, Height; public short Planes, BitCount; public int Compression, SizeImage, XPels, YPels, ClrUsed, ClrImportant; }
        [StructLayout(LayoutKind.Sequential, Pack = 1)] struct BLEND { public byte Op, Flags, Alpha, Format; }
        [DllImport("gdi32.dll")] static extern IntPtr CreateCompatibleDC(IntPtr dc);
        [DllImport("gdi32.dll")] static extern bool DeleteDC(IntPtr dc);
        [DllImport("gdi32.dll")] static extern IntPtr SelectObject(IntPtr dc, IntPtr obj);
        [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr obj);
        [DllImport("gdi32.dll")] static extern IntPtr CreateDIBSection(IntPtr dc, ref BITMAPINFOHEADER info, uint usage, out IntPtr bits, IntPtr section, uint offset);
        [DllImport("user32.dll", SetLastError = true)] static extern bool UpdateLayeredWindow(IntPtr hwnd, IntPtr dst, ref Point at, ref Size size, IntPtr src, ref Point from, int key, ref BLEND blend, int flags);

        readonly IntPtr dc, dib, old, bits;
        readonly int[] pixels; // drawn here (by GDI+ and by hand), then copied to the window's picture in one go
        readonly GCHandle pin;
        readonly Bitmap picture;
        readonly Graphics g;
        readonly Point at;

        public Layer(int w, int h, Point at)
        {
            this.at = at; Location = at; Size = new Size(w, h);
            dc = CreateCompatibleDC(IntPtr.Zero);
            var info = new BITMAPINFOHEADER { Size = 40, Width = w, Height = -h, Planes = 1, BitCount = 32 };
            dib = CreateDIBSection(dc, ref info, 0, out bits, IntPtr.Zero, 0);
            if (dib == IntPtr.Zero) throw new InvalidOperationException("No picture for the curtain");
            old = SelectObject(dc, dib);
            pixels = new int[w * h]; pin = GCHandle.Alloc(pixels, GCHandleType.Pinned);
            picture = new Bitmap(w, h, w * 4, PixelFormat.Format32bppPArgb, pin.AddrOfPinnedObject());
            g = Graphics.FromImage(picture);
        }

        protected override CreateParams CreateParams { get { var p = base.CreateParams; p.ExStyle |= 0x80000 /* LAYERED */ | 0x20 /* TRANSPARENT */; return p; } }

        public void Repaint(Action<Graphics, int[]> draw)
        {
            Array.Clear(pixels); draw(g, pixels); g.Flush(FlushIntention.Sync); Marshal.Copy(pixels, 0, bits, pixels.Length);
            Point p = at, zero = default; Size s = picture.Size; var blend = new BLEND { Alpha = 255, Format = 1 };
            UpdateLayeredWindow(Handle, IntPtr.Zero, ref p, ref s, dc, ref zero, 0, ref blend, 2);
        }

        protected override void Dispose(bool disposing)
        {
            base.Dispose(disposing);
            if (disposing) { g.Dispose(); picture.Dispose(); pin.Free(); SelectObject(dc, old); DeleteObject(dib); DeleteDC(dc); }
        }
    }

    /// <summary>The planet, its ring of light and the word. t: seconds since it opened; k: 0 while waiting, to 1 as it
    /// leaves.</summary>
    internal sealed class Saturn : IDisposable
    {
        const float Tilt = -9f, Flat = 0.27f;
        readonly int w, h;
        readonly float r;
        readonly PointF c;
        readonly (float R, float A, float Z, int C, float D)[] grains;
        readonly int[] glow; // the air round the planet, ready to be added
        readonly int glowSize;
        readonly Color[] tones;
        readonly Bitmap ball;
        readonly float cosT = MathF.Cos(Tilt * MathF.PI / 180), sinT = MathF.Sin(Tilt * MathF.PI / 180);
        readonly Font font;
        readonly Color accent, extra;
        /// <summary>Off for the planet alone (the panel at the tray).</summary>
        public bool Word = true;

        public Saturn(int w, int h, Color accent, Color extra)
        {
            this.w = w; this.h = h; this.accent = accent; this.extra = extra; r = h * 0.17f; c = new PointF(w / 2f, h * 0.43f);
            var rnd = new Random(7);
            grains = Enumerable.Range(0, 6500).Select(_ =>
            {
                float R; do R = 1.38f + (float)rnd.NextDouble() * 0.98f; while (Math.Abs(R - 1.93f) < 0.035f || Math.Abs(R - 1.6f) < 0.012f); // the gaps
                return (R, (float)(rnd.NextDouble() * Math.PI * 2), 0.35f + (float)Math.Pow(rnd.NextDouble(), 3) * 0.65f, rnd.NextDouble() < 0.14 ? 2 : rnd.NextDouble() < (R - 1.3) ? 1 : 0, (float)rnd.NextDouble());
            }).ToArray();
            tones = [accent, extra, Mix(accent, Color.White, 0.75)];
            glowSize = Math.Min(h, (int)(r * 5)) & ~1; glow = Glow(glowSize);
            ball = Ball((int)Math.Ceiling(r * 2) + 2);
            FontFamily family; try { family = new FontFamily("Bahnschrift"); } catch { family = FontFamily.GenericSansSerif; }
            font = new Font(family, h * 0.036f, FontStyle.Regular, GraphicsUnit.Pixel);
        }

        static Color Mix(Color a, Color b, double k) => Color.FromArgb((int)(a.R + (b.R - a.R) * k), (int)(a.G + (b.G - a.G) * k), (int)(a.B + (b.B - a.B) * k));

        int[] Glow(int size)
        {
            var g = new int[size * size]; float m = size / 2f;
            for (int y = 0; y < size; y++) for (int x = 0; x < size; x++)
            {
                float dx = (x + 0.5f - m) / r, dy = (y + 0.5f - m) / r, d = MathF.Sqrt(dx * dx + dy * dy); if (d > m / r) continue;
                float lit = 0.5f + 0.5f * (-0.75f * dx - 0.62f * dy) / MathF.Max(d, 0.01f), o = MathF.Max(0, d - 1), edge = MathF.Min(1, (m / r - d) * 1.2f);
                float a = (MathF.Exp(-o * 8) * (0.10f + 0.62f * lit * lit) + MathF.Exp(-o * 1.7f) * 0.05f) * edge, e = MathF.Exp(-o * 2.4f) * 0.17f * edge; if (d < 0.9f) { a *= 0.4f; e *= 0.4f; }
                g[y * size + x] = Light(accent.R * a + extra.R * e, accent.G * a + extra.G * e, accent.B * a + extra.B * e);
            }
            return g;
        }

        // Light with only as much cover as it is bright, so it adds to what is behind the window.
        static int Light(float R, float G, float B) { int x = (int)MathF.Min(255, R), y = (int)MathF.Min(255, G), z = (int)MathF.Min(255, B); return Math.Max(x, Math.Max(y, z)) << 24 | x << 16 | y << 8 | z; }
        static int Add(int a, int b)
        {
            int A = Math.Min(255, (int)((uint)a >> 24) + (int)((uint)b >> 24)), R = Math.Min(255, (a >> 16 & 255) + (b >> 16 & 255)), G = Math.Min(255, (a >> 8 & 255) + (b >> 8 & 255)), B = Math.Min(255, (a & 255) + (b & 255));
            return A << 24 | R << 16 | G << 8 | B;
        }

        // The black ball with its lit rim, once: only the lines on it move.
        Bitmap Ball(int size)
        {
            var b = new Bitmap(size, size, PixelFormat.Format32bppPArgb);
            for (int y = 0; y < size; y++) for (int x = 0; x < size; x++)
            {
                double dx = (x + 0.5 - size / 2.0) / r, dy = (y + 0.5 - size / 2.0) / r, d = Math.Sqrt(dx * dx + dy * dy), cover = Math.Clamp((1 - d) * r + 0.5, 0, 1);
                if (cover <= 0) continue;
                double z = Math.Sqrt(Math.Max(0, 1 - d * d)), lit = Math.Max(0, (-0.62 * dx - 0.55 * dy + 0.56 * z)), rim = Math.Pow(1 - z, 3), a = rim * (0.1 + 1.25 * lit) + lit * lit * 0.03, e = rim * (1 - Math.Min(1, lit)) * 0.35;
                int ch(int ca, int ce, int floor) => (int)Math.Clamp(floor + ca * a + ce * e, 0, 255);
                b.SetPixel(x, y, Color.FromArgb((int)(cover * 255), ch(accent.R, extra.R, 2), ch(accent.G, extra.G, 3), ch(accent.B, extra.B, 6)));
            }
            return b;
        }

        static double Ease(double x) { x = Math.Clamp(x, 0, 1); return 1 - Math.Pow(1 - x, 3); }

        public void Draw(Graphics g, int[] px, double t, double k)
        {
            g.SmoothingMode = SmoothingMode.AntiAlias; g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit; g.InterpolationMode = InterpolationMode.Bilinear;
            double come = Ease((t - 0.35) / 1.5), go = Ease(k * 1.25), body = come * (1 - go);
            int shine = (int)(256 * Math.Pow(come, 6) * Math.Max(0, 1 - k * 7) * (0.88 + 0.12 * Math.Sin(t * 2.2))); // only once the ball fills the hole in it
            if (shine > 2)
            {
                int x0 = (int)c.X - glowSize / 2, y0 = (int)c.Y - glowSize / 2;
                for (int y = Math.Max(0, -y0); y < glowSize && y + y0 < h; y++)
                {
                    int to = (y + y0) * w + x0, from = y * glowSize;
                    for (int x = Math.Max(0, -x0); x < glowSize && x + x0 < w; x++)
                    {
                        int v = glow[from + x]; if (v == 0) continue; uint ag = (uint)v >> 8 & 0xFF00FF, rb = (uint)v & 0xFF00FF; // two channels at a time
                        px[to + x] = (int)((ag * (uint)shine & 0xFF00FF00) | (rb * (uint)shine >> 8 & 0xFF00FF));
                    }
                }
            }
            Ring(px, t, k, back: true);
            var keep = g.Save(); g.TranslateTransform(c.X, c.Y); g.RotateTransform(Tilt);
            if (body > 0.01)
            {
                float s = (float)(0.55 + 0.45 * come) * (float)(1 - go * 0.92); Stamp(g, ball, ball.Width * s, (float)Math.Min(1, body * 1.6));
                using var pen = new Pen(Color.FromArgb((int)(66 * body), accent), Math.Max(1, h / 900f)); float R = r * s;
                using (var clip = new GraphicsPath())
                {
                    clip.AddEllipse(-R, -R, R * 2, R * 2); var inner = g.Save(); g.SetClip(clip, CombineMode.Intersect);
                    for (int i = 0; i < 12; i++) { double a = (i / 12.0 + t * 0.03) % 1 * Math.PI; float x = (float)Math.Cos(a) * R; if (Math.Abs(x) > 1) g.DrawArc(pen, -Math.Abs(x), -R, Math.Abs(x) * 2, R * 2, x > 0 ? -90 : 90, 180); }
                    for (int i = -2; i <= 2; i++) { double la = i * Math.PI / 6; float y = (float)-Math.Sin(la) * R * 0.963f, x = (float)Math.Cos(la) * R; g.DrawArc(pen, -x, y - x * Flat, x * 2, x * 2 * Flat, 0, 180); }
                    g.Restore(inner);
                }
            }
            // The ring's light, thrown outward as it lets go; gone before it reaches the edge of this window.
            if (k > 0 && k < 1) { float q = r * 1.4f + (float)go * (w * 0.49f - r * 1.4f); using var wave = new Pen(Color.FromArgb((int)(190 * Math.Pow(1 - go, 0.8)), Mix(accent, Color.White, 0.4)), h * 0.004f * (float)(1.6 - k)); g.DrawEllipse(wave, -q, -q * Flat, q * 2, q * 2 * Flat); }
            g.Restore(keep); g.Flush(FlushIntention.Sync);
            Ring(px, t, k, back: false);
            if (Word) Letters(g, t, k);
        }

        static void Stamp(Graphics g, Bitmap b, float size, float alpha)
        {
            using var at = new ImageAttributes(); at.SetColorMatrix(new ColorMatrix { Matrix33 = Math.Clamp(alpha, 0, 1) });
            var p = new[] { new PointF(-size / 2, -size / 2), new PointF(size / 2, -size / 2), new PointF(-size / 2, size / 2) }; g.DrawImage(b, p, new RectangleF(0, 0, b.Width, b.Height), GraphicsUnit.Pixel, at);
        }

        void Ring(int[] px, double t, double k, bool back)
        {
            float go = (float)(k * k * (3 - 2 * k)), size = h / 760f;
            foreach (var p in grains)
            {
                // Each grain comes in from far out, a little later than the one before, and winds down into its lane.
                float own = (float)Ease((t - 0.2 - p.D * 0.7) / 1.3); if (own <= 0) continue;
                float R = p.R * (1 + (1 - own) * 2.6f + go * (1.5f + p.D * 3)), a = p.A + (float)t * 1.5f / MathF.Pow(p.R, 1.5f) + (1 - own) * 2.4f + go * 0.8f, s = MathF.Sin(a);
                if (s < 0 != back) continue;
                float lx = R * MathF.Cos(a) * r, ly = R * s * Flat * r, x = c.X + lx * cosT - ly * sinT, y = c.Y + lx * sinT + ly * cosT;
                float edge = Math.Clamp((w / 2f - Math.Abs(x - c.X)) / (w * 0.08f), 0, 1) * Math.Clamp(Math.Min(y, h - y) / (h * 0.08f), 0, 1);
                float b = own * (float)(1 - k) * p.Z * (0.62f + 0.38f * s) * (0.8f + 0.2f * MathF.Sin((float)t * 5 + p.D * 40)) * edge * (p.C == 2 ? 1.25f : 0.8f) * size; if (b < 0.02f) continue;
                // Shared between the four pixels it lies on, so it glides instead of hopping.
                var q = tones[p.C]; int ix = (int)x, iy = (int)y; float fx = x - ix, fy = y - iy; if (ix < 0 || iy < 0 || ix >= w - 1 || iy >= h - 1) continue; int at = iy * w + ix;
                void put(int i, float v) => px[i] = Add(px[i], Light(q.R * v, q.G * v, q.B * v));
                put(at, b * (1 - fx) * (1 - fy) * 1.6f); put(at + 1, b * fx * (1 - fy) * 1.6f); put(at + w, b * (1 - fx) * fy * 1.6f); put(at + w + 1, b * fx * fy * 1.6f);
            }
        }

        void Letters(Graphics g, double t, double k)
        {
            const string text = "STARTING"; float gap = h * (0.026f + 0.05f * (float)Ease(k)), y = h * 0.80f;
            using var fmt = new StringFormat(StringFormat.GenericTypographic) { FormatFlags = StringFormatFlags.NoWrap };
            var wide = text.Select(ch => g.MeasureString(ch.ToString(), font, 1000, fmt).Width).ToArray(); float full = wide.Sum() + gap * (text.Length - 1), x = c.X - full / 2;
            for (int i = 0; i < text.Length; i++)
            {
                double a = Ease((t - 0.75 - i * 0.07) / 0.6) * (1 - Math.Min(1, k * 1.7)), glow = 0.72 + 0.28 * Math.Sin(t * 3.1 - i * 0.55);
                if (a > 0.01) { using var br = new SolidBrush(Color.FromArgb((int)(255 * a * glow), Mix(accent, Color.White, 0.72))); g.DrawString(text[i].ToString(), font, br, x, y + (float)(1 - Math.Min(1, a * 1.4)) * h * 0.012f, fmt); }
                x += wide[i] + gap;
            }
            // A light that runs back and forth under it: something is going on, without pretending to know how much is left.
            double l = Ease((t - 1.2) / 0.6) * (1 - Math.Min(1, k * 2)); if (l < 0.02) return;
            float W = full * 0.9f, X = c.X - W / 2, Y = y + h * 0.075f, at = (float)(0.5 + 0.5 * Math.Sin(t * 1.9)) * W;
            using var line = new Pen(Color.FromArgb((int)(40 * l), accent), Math.Max(1, h / 700f)); g.DrawLine(line, X, Y, X + W, Y);
            var box = new RectangleF(X + at - W * 0.16f, Y - 2, W * 0.32f, 4);
            using var run = new LinearGradientBrush(box, Color.Transparent, Color.Transparent, 0f) { InterpolationColors = new ColorBlend { Colors = [Color.FromArgb(0, accent), Color.FromArgb((int)(255 * l), Mix(accent, Color.White, 0.5)), Color.FromArgb(0, accent)], Positions = [0, 0.5f, 1] } };
            g.FillRectangle(run, box.X + 1, Y - h / 1100f, box.Width - 2, Math.Max(1.5f, h / 480f));
        }

        public void Dispose() { ball.Dispose(); font.Dispose(); }
    }
}
