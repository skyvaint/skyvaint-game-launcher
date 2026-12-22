using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Globalization;
using System.Text.Json.Nodes;

namespace Skyvaint;

/// <summary>
/// The widget you make yourself: layers (text, pictures from this PC or the web, apps, shapes, meters) on a canvas of any
/// size, each with its own colours, motion, answer to the pointer and answer to a click. Made in js/scene.js.
/// It draws 30 times a second only while something on it moves, and once a second otherwise.
/// </summary>
sealed partial class WidgetForm
{
    sealed class Layer
    {
        public string Id = "", Type = "text", Text = "", Font = "", Weight = "", Case = "", Align = "center", Src = "", Fit = "contain", Shape = "rect", Source = "cpu", Meter = "ring", Tile = "none";
        public string Anim = "none", Hover = "none", Fx = "none", FxGif = "", Do = "none";
        public float X, Y, W, H, Turn, Opacity = 1, Size = 24, Radius, Stroke, Glow, GradAngle, Speed = 1, Amount = 1, Tint, Thick = 8, FxSize = 1;
        public int Refresh;
        public Color Color = Color.White, StrokeColor = Color.Black, GlowColor, TileColor, TintColor;
        public Color? Color2;
        public bool ShowName, Shadow, Clicks;
        public JsonObject? App;
        public float Over; // 0 to 1: how far the pointer's effect has come
    }

    readonly List<Layer> layers = new();
    readonly System.Windows.Forms.Timer sceneTimer = new() { Interval = 33 };
    readonly System.Diagnostics.Stopwatch sceneClock = new();
    readonly Dictionary<string, Moving> moving = new();
    readonly Random sceneRnd = new(5);
    SizeF sceneSize = new(320, 200);
    bool sceneAlive, sceneHooked;
    string sceneOver = "";

    void ConfigureScene(JsonObject w)
    {
        if (!sceneHooked)
        {
            sceneHooked = true;
            sceneTimer.Tick += (_, _) => SceneTick();
            Disposed += (_, _) => { sceneTimer.Dispose(); foreach (var m in moving.Values) m.Dispose(); };
        }
        sceneSize = new SizeF(F(w, "w", 320, 40, 2400), F(w, "h", 200, 30, 1600));
        var over = layers.ToDictionary(l => l.Id, l => l.Over);
        layers.Clear();
        foreach (var o in (w["layers"] as JsonArray)?.OfType<JsonObject>().Take(80) ?? [])
        {
            if (B(o, "off", false)) continue;
            var l = new Layer
            {
                Id = S(o, "id"), Type = S(o, "type", "text"), Text = S(o, "text"), Font = S(o, "font"), Weight = S(o, "weight"), Case = S(o, "case"), Align = S(o, "align", "center"), Src = S(o, "src"), Fit = S(o, "fit", "contain"),
                Shape = S(o, "shape", "rect"), Source = S(o, "source", "cpu"), Meter = S(o, "meter", "ring"), Tile = S(o, "tile", "none"), Anim = S(o, "anim", "none"), Hover = S(o, "hover", "none"), Fx = S(o, "fx", "none"), FxGif = S(o, "fxGif"), Do = S(o, "do", "none"),
                X = F(o, "x", 0, -4000, 4000), Y = F(o, "y", 0, -4000, 4000), W = F(o, "w", 80, 2, 4000), H = F(o, "h", 40, 2, 4000), Turn = F(o, "turn", 0, -360, 360), Opacity = F(o, "opacity", 1, 0, 1), Size = F(o, "size", 24, 4, 400),
                Radius = F(o, "radius", 0, 0, 1000), Stroke = F(o, "stroke", 0, 0, 40), Glow = F(o, "glow", 0, 0, 60), GradAngle = F(o, "gradAngle", 90, -360, 360), Speed = F(o, "speed", 1, 0.05f, 6), Amount = F(o, "amount", 1, 0.1f, 4),
                Tint = F(o, "tint", 0, 0, 1), Thick = F(o, "thick", 8, 1, 100), FxSize = F(o, "fxSize", 1, 0.3f, 4), Refresh = (int)F(o, "refresh", 0, 0, 1440),
                Color = Col(o, "color") ?? Color.White, Color2 = Col(o, "color2"), StrokeColor = Col(o, "strokeColor") ?? Color.Black, TileColor = Col(o, "tileColor") ?? Color.FromArgb(120, 20, 24, 32),
                ShowName = B(o, "showName", false), Shadow = B(o, "shadow", false), App = o["app"] as JsonObject,
            };
            l.GlowColor = Col(o, "glowColor") ?? l.Color;
            l.TintColor = Col(o, "tintColor") ?? accent;
            l.Clicks = l.App != null || l.Do != "none" || l.Fx != "none";
            l.Over = over.GetValueOrDefault(l.Id);
            layers.Add(l);
        }
        sceneAlive = layers.Any(l => l.Anim != "none");
        sceneClock.Start();
        SceneWake();
    }

    void SceneWake() { if (kind == "scene" && !renderOnly) sceneTimer.Start(); }

    void SceneTick()
    {
        if (kind != "scene" || suppressed || !Visible) { sceneTimer.Stop(); return; }
        bool busy = sceneAlive || moving.Values.Any(m => m.Frames > 1);
        foreach (var l in layers)
        {
            float to = l.Id == sceneOver && l.Id != "" && locked ? 1 : 0;
            if (Math.Abs(l.Over - to) < 0.01f) { l.Over = to; continue; }
            l.Over += (to - l.Over) * 0.22f;
            busy = true;
        }
        contentDirty = true;
        Render();
        if (!busy) sceneTimer.Stop();
    }

    void SceneHover()
    {
        string at = hover >= 0 && hover < hits.Count && hits[hover].action.StartsWith("layer:") ? hits[hover].action[6..] : "";
        if (at == sceneOver) return;
        sceneOver = at;
        SceneWake();
    }

    // ---------------------------------------------------------------- moving one layer while the widgets are unlocked

    Layer? grabbed;
    PointF grabAt, grabFrom;
    bool GrabLayer(Point p)
    {
        if (kind != "scene" || Map(p) is not PointF q || InCorner(p)) return false;
        float k = K;
        grabbed = layers.LastOrDefault(l => l.Type is "app" or "image" or "text" && new RectangleF(l.X * k, l.Y * k, l.W * k, l.H * k).Contains(q) && l.W * l.H < sceneSize.Width * sceneSize.Height * 0.8f);
        if (grabbed == null) return false;
        grabAt = q; grabFrom = new PointF(grabbed.X, grabbed.Y);
        return true;
    }
    bool DragLayer(Point p)
    {
        if (grabbed == null) return false;
        if (Map(p) is PointF q)
        {
            float k = K, step = snap > 0 ? snap : 1;
            grabbed.X = Math.Clamp(MathF.Round((grabFrom.X + (q.X - grabAt.X) / k) / step) * step, 0, Math.Max(0, sceneSize.Width - grabbed.W));
            grabbed.Y = Math.Clamp(MathF.Round((grabFrom.Y + (q.Y - grabAt.Y) / k) / step) * step, 0, Math.Max(0, sceneSize.Height - grabbed.H));
            contentDirty = true;
            Render();
        }
        return true;
    }
    bool DropLayer()
    {
        if (grabbed is not { } l) return false;
        grabbed = null;
        if (l.X != grabFrom.X || l.Y != grabFrom.Y) owner.OnWidgetMessage(new JsonObject { ["type"] = "layerMoved", ["id"] = WidgetId, ["layer"] = l.Id, ["x"] = l.X, ["y"] = l.Y });
        return true;
    }

    // ---------------------------------------------------------------- pictures, still and moving, from here or the web

    sealed class Moving : IDisposable
    {
        readonly MemoryStream data;
        readonly Image image;
        readonly int[] ends = [];
        public readonly int Frames = 1, Length;
        int shown = -1;
        public Bitmap Now;
        public DateTime Read = DateTime.Now;
        public Moving(byte[] bytes)
        {
            data = new MemoryStream(bytes);
            image = Image.FromStream(data);
            try { if (image.RawFormat.Equals(ImageFormat.Gif)) Frames = image.GetFrameCount(FrameDimension.Time); } catch { }
            if (Frames > 1)
            {
                var delays = image.GetPropertyItem(0x5100)?.Value;
                ends = new int[Frames];
                for (int i = 0; i < Frames; i++) { int d = delays != null && delays.Length >= (i + 1) * 4 ? BitConverter.ToInt32(delays, i * 4) * 10 : 100; Length += d < 20 ? 100 : d; ends[i] = Length; }
            }
            float s = Math.Min(1, 1400f / Math.Max(image.Width, image.Height)); // a huge photo is kept at a size a widget can use
            Now = new Bitmap(Math.Max(1, (int)(image.Width * s)), Math.Max(1, (int)(image.Height * s)), PixelFormat.Format32bppPArgb);
            Show(0);
        }
        public Bitmap At(double ms, bool once = false)
        {
            if (Frames > 1) { int t = once ? (int)Math.Min(ms, Length - 1) : (int)(ms % Length), i = Array.FindIndex(ends, e => t < e); Show(Math.Max(0, i)); }
            return Now;
        }
        void Show(int i)
        {
            if (i == shown) return;
            shown = i;
            try { if (Frames > 1) image.SelectActiveFrame(FrameDimension.Time, i); } catch { return; }
            using var g = Graphics.FromImage(Now);
            g.Clear(Color.Transparent);
            g.InterpolationMode = InterpolationMode.HighQualityBilinear;
            g.DrawImage(image, 0, 0, Now.Width, Now.Height);
        }
        public void Dispose() { image.Dispose(); data.Dispose(); Now.Dispose(); }
    }

    readonly HashSet<string> fetching = new();
    readonly Dictionary<string, DateTime> failed = new();

    Moving? Pic(string src, int refreshMin = 0)
    {
        if (src == "") return null;
        moving.TryGetValue(src, out var m);
        bool web = src.StartsWith("https://", StringComparison.OrdinalIgnoreCase) && localFile(src) is null or "";
        if (m != null && !(web && refreshMin > 0 && (DateTime.Now - m.Read).TotalMinutes >= refreshMin)) return m;
        if (failed.TryGetValue(src, out var at) && (DateTime.Now - at).TotalMinutes < 2) return m;
        if (web && src.StartsWith("https://", StringComparison.OrdinalIgnoreCase)) { if (!renderOnly && fetching.Add(src)) _ = Fetch(src); return m; }
        try
        {
            byte[]? bytes = src.StartsWith("data:") && src.IndexOf(',') is > 0 and var c ? Convert.FromBase64String(src[(c + 1)..]) : File.Exists(src) ? File.ReadAllBytes(src) : localFile(src) is { Length: > 0 } f ? File.ReadAllBytes(f) : null;
            if (bytes != null) return moving[src] = new Moving(bytes);
        }
        catch { }
        failed[src] = DateTime.Now;
        return null;
    }

    /// <summary>A picture from the web, read when the widget shows it and again as often as you chose.</summary>
    async Task Fetch(string src)
    {
        try
        {
            using var res = await RmShared.Web.GetAsync(src, HttpCompletionOption.ResponseHeadersRead);
            res.EnsureSuccessStatusCode();
            if (res.Content.Headers.ContentLength > 15_000_000) throw new Exception("larger than 15 MB");
            var bytes = await res.Content.ReadAsByteArrayAsync();
            if (bytes.Length > 15_000_000) throw new Exception("larger than 15 MB");
            if (IsDisposed) return;
            var fresh = new Moving(bytes);
            if (moving.Remove(src, out var old)) old.Dispose();
            moving[src] = fresh;
            contentDirty = true;
            SceneWake();
        }
        catch (Exception ex)
        {
            failed[src] = DateTime.Now;
            if (moving.TryGetValue(src, out var keep)) keep.Read = DateTime.Now;
            StartupGuard.Log("Widget picture: " + (Uri.TryCreate(src, UriKind.Absolute, out var u) ? u.Host : "") + ", " + ex.Message);
        }
        finally { fetching.Remove(src); }
    }

    // ---------------------------------------------------------------- drawing

    static Color Turned(Color c, double by)
    {
        double h = (c.GetHue() + by) % 360, s = Math.Max(0.55, c.GetSaturation()), l = Math.Clamp(c.GetBrightness(), 0.35, 0.75);
        double q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
        int Part(double t) { t = (t % 1 + 1) % 1; return (int)(255 * Math.Clamp(t < 1 / 6.0 ? p + (q - p) * 6 * t : t < 0.5 ? q : t < 2 / 3.0 ? p + (q - p) * (2 / 3.0 - t) * 6 : p, 0, 1)); }
        return Color.FromArgb(c.A, Part(h / 360 + 1 / 3.0), Part(h / 360), Part(h / 360 - 1 / 3.0));
    }
    static Color Fade(Color c, float a) => Color.FromArgb((int)Math.Clamp(c.A * a, 0, 255), c);

    void DrawScene(Graphics g, float k)
    {
        double now = renderOnly ? 1.35 : sceneClock.Elapsed.TotalSeconds;
        foreach (var l in layers)
        {
            var box = new RectangleF(l.X * k, l.Y * k, l.W * k, l.H * k);
            float a = l.Opacity, sx = 1, sy = 1, dx = 0, dy = 0, turn = l.Turn, glow = l.Glow, m = l.Amount;
            double t = now * l.Speed, wave = Math.Sin(t * Math.PI);
            Color c1 = l.Color, c2 = l.Color2 ?? l.Color;
            bool split = false;
            switch (l.Anim)
            {
                case "float": dy = (float)wave * 6 * m * k; break;
                case "drift": dx = (float)Math.Sin(t * 1.3) * 9 * m * k; dy = (float)Math.Cos(t * 0.9) * 5 * m * k; break;
                case "pulse": sx = sy = 1 + (float)wave * 0.06f * m; break;
                case "beat": { double b = t % 1; sx = sy = 1 + (float)(Math.Exp(-b * 9) + 0.6 * Math.Exp(-Math.Abs(b - 0.24) * 16)) * 0.13f * m; break; }
                case "spin": turn += (float)(t * 60 * m % 360); break;
                case "flip": sx = (float)Math.Cos(t * Math.PI); break;
                case "swing": turn += (float)wave * 9 * m; break;
                case "bounce": dy = -(float)Math.Abs(wave) * 14 * m * k; break;
                case "orbit": dx = (float)Math.Cos(t * 2) * 14 * m * k; dy = (float)Math.Sin(t * 2) * 14 * m * k; break;
                case "blink": a *= 0.25f + 0.75f * (float)(0.5 + 0.5 * wave); break;
                case "glow": glow += (float)(0.5 + 0.5 * wave) * 14 * m; break;
                case "rainbow": c1 = Turned(c1, t * 60); c2 = Turned(c2, t * 60 + 50); break;
                case "glitch": split = sceneRnd.NextDouble() < 0.16 * m; if (split) dx = (float)(sceneRnd.NextDouble() - 0.5) * 9 * m * k; break;
            }
            float o = Ease(l.Over);
            switch (l.Hover)
            {
                case "grow": sx *= 1 + 0.16f * o; sy *= 1 + 0.16f * o; break;
                case "lift": dy -= 9 * o * k; break;
                case "lean": turn += 8 * o; break;
                case "spin": turn += 360 * o; break;
                case "glow": glow += 16 * o; break;
                case "dim": a *= 1 - 0.5f * o; break;
            }
            if (l.Clicks) hits.Add((box, "layer:" + l.Id));
            if (a <= 0.01f) continue;
            var keep = g.Save();
            g.TranslateTransform(box.X + box.Width / 2 + dx, box.Y + box.Height / 2 + dy);
            g.RotateTransform(turn);
            if (Math.Abs(sx) < 0.02f) sx = 0.02f;
            g.ScaleTransform(sx, sy);
            var r = new RectangleF(-box.Width / 2, -box.Height / 2, box.Width, box.Height);
            try
            {
                switch (l.Type)
                {
                    case "image": Picture(g, l, Pic(l.Src, l.Refresh)?.At(now * 1000 * (l.Anim == "none" ? l.Speed : 1)), r, a, glow * k, k); break;
                    case "app": App(g, l, r, a, glow * k, k, c1); break;
                    case "shape": Shaped(g, l, r, a, glow * k, k, c1, c2); break;
                    case "meter": Metered(g, l, r, a, glow * k, k, c1, c2); break;
                    default: Words(g, l, r, a, glow * k, k, c1, l.Color2 != null || l.Anim == "rainbow" ? c2 : null, now, split); break;
                }
            }
            catch (Exception ex) { StartupGuard.Log("Widget layer " + l.Type, ex); }
            g.Restore(keep);
        }
    }

    void GlowRound(Graphics g, GraphicsPath p, Color c, float size, float a)
    {
        int n = (int)Math.Clamp(size * 0.7f, 6, 16); // many thin layers, so the light falls off without steps
        for (int i = n; i >= 1; i--)
        {
            float u = i / (float)n;
            using var pen = new Pen(Fade(c, a * 0.95f / n * (1.25f - u)), size * 2.2f * u) { LineJoin = LineJoin.Round };
            g.DrawPath(pen, p);
        }
    }

    Brush Paint(RectangleF r, Color c, Color? c2, float angle, float a) => c2 is Color d && d != c ? new LinearGradientBrush(RectangleF.Inflate(r, 1, 1), Fade(c, a), Fade(d, a), angle) : new SolidBrush(Fade(c, a));

    void Words(Graphics g, Layer l, RectangleF r, float a, float glow, float k, Color c, Color? c2, double now, bool split)
    {
        var text = Fill(l.Text);
        text = l.Case switch { "upper" => text.ToUpper(CultureInfo.CurrentCulture), "lower" => text.ToLower(CultureInfo.CurrentCulture), "title" => CultureInfo.CurrentCulture.TextInfo.ToTitleCase(text.ToLower(CultureInfo.CurrentCulture)), _ => text };
        double t = now * l.Speed;
        if (l.Anim == "type") { int n = (int)(t * 9) % (text.Length + 24); text = n < text.Length ? text[..n] + "\u258f" : text; }
        if (text.Length == 0) return;
        var keepFont = L.Font;
        L.Font = l.Font;
        using var font = MakeFont(l.Size * k, l.Weight.Length > 0 ? l.Weight : "regular");
        L.Font = keepFont;
        using var path = new GraphicsPath(FillMode.Winding);
        using var fmt = new StringFormat(StringFormat.GenericTypographic) { FormatFlags = l.Anim == "marquee" ? StringFormatFlags.NoWrap | StringFormatFlags.NoClip : StringFormatFlags.NoClip, Alignment = l.Align switch { "left" => StringAlignment.Near, "right" => StringAlignment.Far, _ => StringAlignment.Center }, LineAlignment = StringAlignment.Center };
        float em = font.Unit == GraphicsUnit.Pixel ? font.Size : font.SizeInPoints * g.DpiY / 72f;
        var at = r;
        if (l.Anim == "marquee")
        {
            fmt.Alignment = StringAlignment.Near;
            float w = g.MeasureString(text, font, new PointF(0, 0), fmt).Width, run = w + r.Width;
            at = new RectangleF(r.Right - (float)(t * 60 * k % run), r.Y, w + 20, r.Height);
            g.SetClip(r, CombineMode.Intersect);
        }
        path.AddString(text, font.FontFamily, (int)font.Style, em, at, fmt);
        if (l.Shadow) { g.TranslateTransform(1.5f * k, 2 * k); using var sh = new SolidBrush(Color.FromArgb((int)(150 * a), 0, 0, 0)); g.FillPath(sh, path); g.TranslateTransform(-1.5f * k, -2 * k); }
        if (glow > 0.3f) GlowRound(g, path, l.GlowColor, glow, a);
        if (split)
        {
            foreach (var (d, col) in new[] { (-3f, Color.FromArgb(255, 0, 230, 255)), (3f, Color.FromArgb(255, 255, 40, 110)) }) { g.TranslateTransform(d * k, 0); using var s = new SolidBrush(Fade(col, a * 0.75f)); g.FillPath(s, path); g.TranslateTransform(-d * k, 0); }
        }
        if (l.Stroke > 0) { using var pen = new Pen(Fade(l.StrokeColor, a), l.Stroke * 2 * k) { LineJoin = LineJoin.Round }; g.DrawPath(pen, path); }
        using var b = Paint(r, c, c2, l.GradAngle, a);
        g.FillPath(b, path);
    }

    static ImageAttributes Tinted(float a, float tint, Color c)
    {
        // Tint 0 leaves the picture alone; 1 keeps only its brightness, in the colour.
        float q = 1 - tint, R = c.R / 255f * tint * 1.25f, G = c.G / 255f * tint * 1.25f, Bl = c.B / 255f * tint * 1.25f;
        var ia = new ImageAttributes();
        ia.SetColorMatrix(new ColorMatrix([[q + 0.3f * R, 0.3f * G, 0.3f * Bl, 0, 0], [0.59f * R, q + 0.59f * G, 0.59f * Bl, 0, 0], [0.11f * R, 0.11f * G, q + 0.11f * Bl, 0, 0], [0, 0, 0, a, 0], [0, 0, 0, 0, 1]]));
        ia.SetWrapMode(WrapMode.TileFlipXY);
        return ia;
    }

    void Picture(Graphics g, Layer l, Bitmap? img, RectangleF r, float a, float glow, float k)
    {
        if (img == null)
        {
            if (locked && !renderOnly) return;
            using var pen = new Pen(Color.FromArgb(120, accent), 1.2f * k) { DashStyle = DashStyle.Dash };
            using var none = Rounded(r, 6 * k);
            g.DrawPath(pen, none);
            return;
        }
        RectangleF to = r, from = new(0, 0, img.Width, img.Height);
        if (l.Fit == "cover") from = Cover(img.Size, r.Size);
        else if (l.Fit != "fill") { float s = Math.Min(r.Width / img.Width, r.Height / img.Height); to = new RectangleF(-img.Width * s / 2, -img.Height * s / 2, img.Width * s, img.Height * s); }
        if (glow > 0.3f) Halo(g, img, from, to, l.GlowColor, glow, a);
        using var ia = Tinted(a, l.Tint, l.TintColor);
        GraphicsState? keep = null;
        if (l.Radius > 0) { keep = g.Save(); using var clip = Rounded(to, l.Radius * k); g.SetClip(clip, CombineMode.Intersect); }
        g.DrawImage(img, [to.Location, new PointF(to.Right, to.Top), new PointF(to.Left, to.Bottom)], from, GraphicsUnit.Pixel, ia);
        if (keep != null) g.Restore(keep);
        if (l.Stroke > 0) { using var pen = new Pen(Fade(l.StrokeColor, a), l.Stroke * k); using var edge = Rounded(to, l.Radius * k); g.DrawPath(pen, edge); }
    }

    /// <summary>Light in the picture's own outline.</summary>
    void Halo(Graphics g, Bitmap img, RectangleF from, RectangleF to, Color c, float size, float a)
    {
        using var ia = Silhouette(c, a * 0.13f);
        for (int i = 0; i < 10; i++)
        {
            double w = i * Math.PI / 5;
            float d = size * (i % 2 == 0 ? 0.55f : 1f);
            var at = to; at.Offset((float)Math.Cos(w) * d, (float)Math.Sin(w) * d);
            g.DrawImage(img, [at.Location, new PointF(at.Right, at.Top), new PointF(at.Left, at.Bottom)], from, GraphicsUnit.Pixel, ia);
        }
    }

    void App(Graphics g, Layer l, RectangleF r, float a, float glow, float k, Color ink)
    {
        float under = l.ShowName ? l.Size * 1.5f * k : 0;
        var icon = new RectangleF(r.X, r.Y, r.Width, Math.Max(4, r.Height - under));
        float side = Math.Min(icon.Width, icon.Height);
        icon = new RectangleF(icon.X + (icon.Width - side) / 2, icon.Y + (icon.Height - side) / 2, side, side);
        if (l.Tile != "none")
        {
            using var tile = Rounded(icon, l.Tile == "circle" ? side / 2 : l.Tile == "square" ? 0 : side * 0.22f);
            if (glow > 0.3f) GlowRound(g, tile, l.GlowColor, glow, a);
            using var b = Paint(icon, l.TileColor, l.Color2, l.GradAngle, a);
            g.FillPath(b, tile);
            if (l.Stroke > 0) { using var pen = new Pen(Fade(l.StrokeColor, a), l.Stroke * k); g.DrawPath(pen, tile); }
            icon.Inflate(-side * 0.17f, -side * 0.17f);
            glow = 0;
        }
        var src = l.Src != "" ? l.Src : l.App?["icon"]?.ToString() ?? "";
        if (Pic(src)?.Now is { } img)
        {
            var one = new Layer { Radius = l.Radius, Tint = l.Tint, TintColor = l.TintColor, GlowColor = l.GlowColor, Fit = "contain" };
            var st = g.Save();
            g.TranslateTransform(icon.X + icon.Width / 2, icon.Y + icon.Height / 2);
            Picture(g, one, img, new RectangleF(-icon.Width / 2, -icon.Height / 2, icon.Width, icon.Height), a, glow, k);
            g.Restore(st);
        }
        else
        {
            var name = l.App?["name"]?.ToString() ?? "?";
            using var f = MakeFont(icon.Height * 0.55f, "semibold");
            using var b = new SolidBrush(Fade(ink, a));
            using var mid = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center };
            g.DrawString(name.Length > 0 ? name[..1].ToUpperInvariant() : "?", f, b, icon, mid);
        }
        if (!l.ShowName) return;
        var words = new Layer { Text = l.Text != "" ? l.Text : (l.App?["name"]?.ToString() ?? "").Replace("{", "("), Font = l.Font, Weight = l.Weight, Size = l.Size, Shadow = l.Shadow, GlowColor = l.GlowColor };
        Words(g, words, new RectangleF(r.X - 10 * k, r.Bottom - under, r.Width + 20 * k, under), a, 0, k, ink, null, 0, false);
    }

    void Shaped(Graphics g, Layer l, RectangleF r, float a, float glow, float k, Color c, Color c2)
    {
        using var p = new GraphicsPath();
        switch (l.Shape)
        {
            case "circle": p.AddEllipse(r); break;
            case "ring": { var i = RectangleF.Inflate(r, -l.Thick * k / 2, -l.Thick * k / 2); p.AddEllipse(i); using (var ring = Paint(r, c, c2, l.GradAngle, a)) using (var pen = new Pen(ring, l.Thick * k)) { if (glow > 0.3f) GlowRound(g, p, l.GlowColor, glow, a); g.DrawPath(pen, p); } return; }
            case "triangle": p.AddPolygon([new PointF(r.X + r.Width / 2, r.Y), new PointF(r.Right, r.Bottom), new PointF(r.X, r.Bottom)]); break;
            case "star": { var pts = new PointF[10]; for (int i = 0; i < 10; i++) { double w = -Math.PI / 2 + i * Math.PI / 5; float d = i % 2 == 0 ? 0.5f : 0.21f; pts[i] = new PointF((float)Math.Cos(w) * r.Width * d, (float)Math.Sin(w) * r.Height * d); } p.AddPolygon(pts); break; }
            case "hex": { var pts = new PointF[6]; for (int i = 0; i < 6; i++) { double w = i * Math.PI / 3; pts[i] = new PointF((float)Math.Cos(w) * r.Width / 2, (float)Math.Sin(w) * r.Height / 2); } p.AddPolygon(pts); break; }
            default: { using var q = Rounded(r, l.Radius * k); p.AddPath(q, false); break; }
        }
        if (glow > 0.3f) GlowRound(g, p, l.GlowColor, glow, a);
        using var b = Paint(r, c, c2, l.GradAngle, a);
        g.FillPath(b, p);
        if (l.Stroke > 0) { using var pen = new Pen(Fade(l.StrokeColor, a), l.Stroke * k); g.DrawPath(pen, p); }
    }

    void Metered(Graphics g, Layer l, RectangleF r, float a, float glow, float k, Color c, Color c2)
    {
        var now = DateTime.Now;
        float v = (float)Math.Clamp(l.Source switch
        {
            "ram" => (Num(data?["ramUsed"]) ?? 0) / Math.Max(1, Num(data?["ramTotal"]) ?? 1),
            "battery" => SystemInformation.PowerStatus.BatteryLifePercent,
            "day" => now.TimeOfDay.TotalDays,
            "hour" => (now.Minute * 60 + now.Second) / 3600.0,
            "minute" => now.Second / 60.0,
            "year" => (now.DayOfYear - 1) / (DateTime.IsLeapYear(now.Year) ? 366.0 : 365.0),
            _ => (Num(data?["cpu"]) ?? 0) / 100,
        }, 0, 1);
        float w = l.Thick * k;
        using var back = new SolidBrush(Fade(c, a * 0.18f));
        if (l.Meter == "bar")
        {
            FillRound(g, back, r, Math.Min(r.Height / 2, l.Radius * k + 0.1f));
            var part = new RectangleF(r.X, r.Y, Math.Max(r.Height * 0.4f, r.Width * v), r.Height);
            using var p = Rounded(part, Math.Min(part.Height / 2, l.Radius * k + 0.1f));
            if (glow > 0.3f) GlowRound(g, p, l.GlowColor, glow, a);
            using var b = Paint(r, c, c2, 0, a);
            g.FillPath(b, p);
            return;
        }
        var ring = RectangleF.Inflate(r, -w / 2 - 1, -w / 2 - 1);
        if (ring.Width < 2 || ring.Height < 2) return;
        using (var pen = new Pen(back, w)) g.DrawEllipse(pen, ring);
        using var arc = new GraphicsPath();
        arc.AddArc(ring, -90, Math.Max(1, 360 * v));
        if (glow > 0.3f) GlowRound(g, arc, l.GlowColor, glow, a);
        using var paint = Paint(r, c, c2, l.GradAngle, a);
        using var line = new Pen(paint, w) { StartCap = LineCap.Round, EndCap = LineCap.Round };
        g.DrawPath(line, arc);
    }
}
