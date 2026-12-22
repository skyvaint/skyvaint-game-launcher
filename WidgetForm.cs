using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Text.Json.Nodes;

namespace Skyvaint;

/// <summary>
/// A desktop widget: a see-through window that draws one thing straight onto the desktop.
/// Kinds: clock, music, perf, net, calendar, text, picture, apps (a grid of app icons), icon (one app as a desktop
/// icon), the cards date / note / countdown, and rainmeter (a Rainmeter skin run by the launcher itself).
///
/// Everything about the look is the user's: font, weight, letter case, text and accent colours, background (glass,
/// colour, gradient, picture or none), corners, border, and the 3D effects (tilt, tilt towards the mouse, depth,
/// bevel, shadow, reflection, turn). App grids have them per icon too: size, tile, name, colour and hover.
/// Unlocked, a widget is dragged anywhere (optionally snapping to a grid) and its corner drags it bigger or smaller.
/// </summary>
sealed partial class WidgetForm : Form
{
    readonly MainForm owner;
    readonly Func<string, string?> localFile;
    public string WidgetId { get; }
    string kind = "clock";
    bool locked = true, suppressed;
    float scale = 1, opacity = 0.95f;
    int snap;
    Color accent = Color.FromArgb(255, 31, 31), accent2 = Color.FromArgb(255, 77, 61), themeBg = Color.FromArgb(14, 12, 12);
    JsonObject? data;
    JsonArray apps = new();
    readonly Dictionary<string, Bitmap?> images = new();
    readonly List<(RectangleF r, string action)> hits = new();
    readonly Queue<double> cpuHist = new(), ramHist = new(), inHist = new(), outHist = new();
    readonly System.Windows.Forms.Timer anim = new() { Interval = 15 }, skinTimer = new();
    float fade, fadeTarget = 1;
    int hover = -1;
    float hoverT;
    // Where the widget's own top-left sits on the screen (effects like shadows and tilt spill around it).
    float ax, ay;
    float anchorDX, anchorDY;
    Look L = new();
    RainmeterSkin? skin;
    string skinKey = "";

    /// <summary>Every look setting of one widget, read once per change.</summary>
    sealed class Look
    {
        public string Style = "glass", Font = "", Weight = "", Case = "", Align = "left", Layout = "";
        // Fonts by role (big numbers, small labels), how labels are written, the accent mark and a surface texture.
        public string NumFont = "", LabelFont = "", LabelStyle = "plain", Marker = "none", Texture = "none";
        public float TextureStrength = 1;
        public Color? Bg, Bg2, Ink, Sub, Acc, BorderColor, ShadowColor, DepthColor, TileColor, LabelColor, MarkerColor;
        public float BgAlpha = -1, BgAngle = 90, Radius = 16, Border, TextSize = 1;
        public string BgImage = "";
        public bool TextShadow, Bevel, Glare, ClickThrough;
        public float Shadow, ShadowX, ShadowY = 6, Depth, DepthAngle = 60, TiltX, TiltY, HoverTilt, Rotate, Reflect;
        // kind options
        public bool H24 = true, Seconds, ShowDate = true, ShowName = true;
        public string DateFormat = "", TimeFormat = "", Text = "", Label = "", Date = "", Template = "", Picture = "", Fit = "cover", WeekStart = "mon";
        public string[] Parts = ["cpu", "ram", "drives"];
        public float IconPx = 64, GridIcon = 44, GridGap, TilePad = 8;
        public int Cols = 6;
        public string Hover = "glow", AppHover = "grow", AppDepth = "flat", TileShape = "none";
    }

    public WidgetForm(MainForm owner, Func<string, string?> localFile, string id)
    {
        this.owner = owner;
        this.localFile = localFile;
        WidgetId = id;
        Text = "skyvaint widget";
        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false;
        StartPosition = FormStartPosition.Manual;
        anim.Tick += (_, _) => Step();
        skinTimer.Tick += (_, _) => SkinTick();
    }

    protected override bool ShowWithoutActivation => true;
    protected override CreateParams CreateParams
    {
        get { var cp = base.CreateParams; cp.ExStyle |= 0x80000 | 0x80 | 0x08000000; return cp; } // layered, tool window, no-activate
    }
    protected override void OnPaint(PaintEventArgs e) { }
    protected override void OnPaintBackground(PaintEventArgs e) { }

    // ================================================================ settings

    static double? Num(JsonNode? n) { try { return n == null ? null : double.TryParse(n.ToString(), NumberStyles.Float, CultureInfo.InvariantCulture, out var v) ? v : null; } catch { return null; } }
    static float F(JsonObject w, string k, float def, float min, float max) => Math.Clamp((float)(Num(w[k]) ?? def), min, max);
    static bool B(JsonObject w, string k, bool def) { try { return w[k] is JsonValue v && v.TryGetValue<bool>(out var b) ? b : def; } catch { return def; } }
    static string S(JsonObject w, string k, string def = "") => w[k]?.ToString() is { } s ? s : def;
    static Color? Col(JsonObject w, string k) => w[k]?.ToString() is { Length: 7 or 9 } h && h[0] == '#' ? Hex(h, Color.Empty) is var c && c != Color.Empty ? c : null : null;

    /// <summary>Settings for this widget (kind, place, size, look) and the theme colours.</summary>
    public void Configure(JsonObject w, JsonObject? theme, bool locked, int snapPx = 0)
    {
        kind = S(w, "kind", "clock");
        this.locked = locked;
        snap = Math.Clamp(snapPx, 0, 200);
        scale = F(w, "scale", 1, 0.3f, 4f);
        opacity = F(w, "opacity", 0.95f, 0.1f, 1f);
        apps = w["apps"] as JsonArray ?? new JsonArray();
        accent = Hex(theme?["accent"]?.ToString(), accent);
        accent2 = Hex(theme?["accent2"]?.ToString(), accent2);
        themeBg = Hex(theme?["bg"]?.ToString(), themeBg);
        var style = S(w, "style", kind is "icon" ? "none" : "studio");
        bool studio = style == "studio";
        var l = new Look
        {
            Style = style,
            NumFont = S(w, "numFont", studio ? "Bahnschrift" : ""), LabelFont = S(w, "labelFont"),
            LabelStyle = S(w, "labelStyle", studio ? "tag" : "plain"), Marker = S(w, "marker", studio ? "tick" : "none"), Texture = S(w, "texture", "none"),
            TextureStrength = F(w, "textureStrength", 1, 0.2f, 3f), MarkerColor = Col(w, "markerColor"),
            Font = S(w, "font"), Weight = S(w, "weight"), Case = S(w, "textCase"), Align = S(w, "align", "left"), Layout = S(w, "layout"),
            Bg = Col(w, "bgColor"), Bg2 = Col(w, "bgColor2"), Ink = Col(w, "textColor"), Sub = Col(w, "subColor"), Acc = Col(w, "accentColor"),
            BorderColor = Col(w, "borderColor"), ShadowColor = Col(w, "shadowColor"), DepthColor = Col(w, "depthColor"), TileColor = Col(w, "tileColor"), LabelColor = Col(w, "labelColor"),
            BgAlpha = F(w, "bgAlpha", -1, -1, 1), BgAngle = F(w, "bgAngle", 90, -360, 360), Radius = F(w, "radius", studio ? 4 : 16, 0, 200), Border = F(w, "border", 0, 0, 20), TextSize = F(w, "textSize", 1, 0.4f, 3f),
            BgImage = S(w, "bgImage"),
            TextShadow = B(w, "textShadow", style == "none"), Bevel = B(w, "bevel", false), Glare = B(w, "glare", false), ClickThrough = B(w, "clickThrough", false),
            Shadow = F(w, "shadow", 0, 0, 60), ShadowX = F(w, "shadowX", 0, -60, 60), ShadowY = F(w, "shadowY", 6, -60, 60),
            Depth = F(w, "depth", 0, 0, 60), DepthAngle = F(w, "depthAngle", 60, -360, 360),
            TiltX = F(w, "tiltX", 0, -70, 70), TiltY = F(w, "tiltY", 0, -70, 70), HoverTilt = F(w, "hoverTilt", 0, 0, 35), Rotate = F(w, "rotate", 0, -180, 180), Reflect = F(w, "reflect", 0, 0, 1),
            H24 = B(w, "clock24", true), Seconds = B(w, "seconds", false), ShowDate = B(w, "showDate", true), ShowName = B(w, "showName", true),
            DateFormat = S(w, "dateFormat"), TimeFormat = S(w, "timeFormat"), Text = S(w, "text"), Label = S(w, "label"), Date = S(w, "date"), Template = S(w, "template"),
            Picture = S(w, "image"), Fit = S(w, "fit", "cover"), WeekStart = S(w, "weekStart", "mon"),
            IconPx = F(w, "iconSize", 64, 16, 320), GridIcon = F(w, "gridIcon", 44, 16, 200), GridGap = F(w, "gap", 0, 0, 120), TilePad = F(w, "tilePad", 8, 0, 60),
            Cols = (int)F(w, "cols", 6, 1, 16),
            Hover = S(w, "hover", "glow"), AppHover = S(w, "appHover", "grow"), AppDepth = S(w, "appDepth", "flat"), TileShape = S(w, "tileShape", "none"),
        };
        if (w["parts"] is JsonArray parts) l.Parts = parts.Select(p => p?.ToString() ?? "").Where(p => p.Length > 0).ToArray();
        L = l;
        if (kind == "rainmeter") LoadSkin(w);
        else { skin?.Dispose(); skin = null; skinKey = ""; skinTimer.Stop(); }
        if (kind == "scene") ConfigureScene(w); else sceneTimer.Stop();
        SetClickThrough(locked && L.ClickThrough);

        // Kept on whichever screen it was put on (every screen counts). One whose screen was unplugged comes back.
        var main = (Screen.PrimaryScreen ?? Screen.AllScreens[0]).WorkingArea;
        var size = ContentSize();
        float x = (float)(Num(w["x"]) ?? main.Right - size.Width - 40), y = (float)(Num(w["y"]) ?? main.Top + 40);
        var on = Screen.AllScreens.FirstOrDefault(s => s.Bounds.IntersectsWith(new Rectangle((int)x, (int)y, size.Width, size.Height)))?.WorkingArea ?? main;
        ax = Math.Clamp(x, on.Left - size.Width + 40, on.Right - 40);
        ay = Math.Clamp(y, on.Top - size.Height + 40, on.Bottom - 40);
        if (!Visible && !suppressed && !renderOnly) Show();
        Cursor = locked ? Cursors.Default : Cursors.SizeAll;
        contentDirty = true;
        Render();
        if (fade != fadeTarget) anim.Start();
    }

    void LoadSkin(JsonObject w)
    {
        var path = S(w, "skin");
        var vars = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        if (w["rmVars"] is JsonObject o) foreach (var (k, v) in o) if (v != null) vars[k] = v.ToString();
        // "rev" goes up when REFRESH is pressed in the settings, so an edited .ini is read again.
        var key = path + "|" + S(w, "rev") + "|" + string.Join(";", vars.Select(kv => kv.Key + "=" + kv.Value));
        if (key == skinKey && skin != null) return;
        skinKey = key;
        skin?.Dispose();
        skin = null;
        if (!File.Exists(path)) return;
        try
        {
            skin = new RainmeterSkin(path, vars);
            skin.Wake = () => { try { BeginInvoke(SkinTick); } catch { } };
            skin.Redrawn = () => { contentDirty = true; Render(); };
            skin.Update();
            skinTimer.Interval = skin.UpdateMs > 0 ? skin.UpdateMs : 1000;
            if (skin.UpdateMs > 0) skinTimer.Start(); else skinTimer.Stop();
        }
        catch (Exception ex) { StartupGuard.Log("Rainmeter skin " + path, ex); skin = null; }
    }

    void SkinTick()
    {
        if (skin == null) return;
        if (skin.NeedsReload) { var k = skinKey; skinKey = ""; var w = owner.WidgetConfig(WidgetId); if (w != null) LoadSkin(w); else skinKey = k; }
        skin?.Update();
        contentDirty = true;
        Render();
    }

    public void SetData(JsonObject d)
    {
        data = d;
        if (kind == "perf" || kind == "net")
        {
            Push(cpuHist, Num(d["cpu"]) ?? 0);
            Push(ramHist, d["ramTotal"] is { } t ? (Num(d["ramUsed"]) ?? 0) / Math.Max(1, Num(t) ?? 1) * 100 : 0);
            RmShared.Sample();
            Push(inHist, RmShared.NetIn);
            Push(outHist, RmShared.NetOut);
        }
        contentDirty = true;
        Render();
    }
    static void Push(Queue<double> q, double v) { q.Enqueue(v); while (q.Count > 60) q.Dequeue(); }

    public void Suppress(bool on)
    {
        if (on == suppressed) return;
        suppressed = on;
        fadeTarget = on ? 0 : 1;
        if (!on && !Visible) Show();
        if (!on) SceneWake();
        anim.Start();
    }

    [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
    [DllImport("user32.dll")] static extern int SetWindowLong(IntPtr h, int i, int v);
    void SetClickThrough(bool on)
    {
        if (!IsHandleCreated) return;
        int ex = GetWindowLong(Handle, -20);
        int want = on ? ex | 0x20 : ex & ~0x20;
        if (want != ex) SetWindowLong(Handle, -20, want);
    }

    // ================================================================ animation

    float tiltNowX, tiltNowY, tiltGoalX, tiltGoalY;
    void Step()
    {
        bool busy = false;
        if (fade != fadeTarget) { fade = fadeTarget > fade ? Math.Min(fadeTarget, fade + 0.08f) : Math.Max(fadeTarget, fade - 0.08f); busy = true; }
        float goalHover = hover >= 0 ? 1 : 0;
        if (Math.Abs(hoverT - goalHover) > 0.001f) { hoverT += (goalHover - hoverT) * 0.3f; if (Math.Abs(hoverT - goalHover) < 0.01f) hoverT = goalHover; contentDirty = true; busy = true; }
        if (Math.Abs(tiltNowX - tiltGoalX) > 0.05f || Math.Abs(tiltNowY - tiltGoalY) > 0.05f)
        {
            tiltNowX += (tiltGoalX - tiltNowX) * 0.18f;
            tiltNowY += (tiltGoalY - tiltNowY) * 0.18f;
            busy = true;
        }
        else { tiltNowX = tiltGoalX; tiltNowY = tiltGoalY; }
        Render();
        if (!busy) { anim.Stop(); if (fade <= 0) Hide(); }
    }

    // ================================================================ input

    Point? dragFrom;
    Point dragScreen;
    float dragAx, dragAy, dragScale;
    bool resizing;
    PointF mouseContent = new(-1, -1);

    bool InCorner(Point p) => !locked && p.X > Width - 22 && p.Y > Height - 22;

    protected override void OnMouseDown(MouseEventArgs e)
    {
        base.OnMouseDown(e);
        if (e.Button == MouseButtons.Left && !locked)
        {
            dragFrom = e.Location; dragScreen = Cursor.Position; dragAx = ax; dragAy = ay; dragScale = scale;
            resizing = InCorner(e.Location);
            if (GrabLayer(e.Location)) dragFrom = null; // one layer of a scene moves by itself
            return;
        }
        if (e.Button == MouseButtons.Left && skin != null && Map(e.Location) is PointF p && skin.Mouse("LeftMouseDown", p)) { contentDirty = true; Render(); }
    }

    protected override void OnMouseMove(MouseEventArgs e)
    {
        base.OnMouseMove(e);
        if (DragLayer(e.Location)) return;
        if (dragFrom != null && e.Button == MouseButtons.Left)
        {
            var now = Cursor.Position;
            if (resizing)
            {
                var size = ContentSize(1f);
                float k = DeviceDpi / 96f;
                float baseW = Math.Max(40, size.Width * k);
                scale = Math.Clamp(dragScale * (baseW * dragScale + (now.X - dragScreen.X)) / (baseW * dragScale), 0.3f, 4f);
                scale = MathF.Round(scale * 20) / 20;
                contentDirty = true;
            }
            else
            {
                ax = dragAx + now.X - dragScreen.X;
                ay = dragAy + now.Y - dragScreen.Y;
                if (snap > 0) { ax = MathF.Round(ax / snap) * snap; ay = MathF.Round(ay / snap) * snap; }
            }
            Render();
            return;
        }
        var mp = Map(e.Location);
        mouseContent = mp ?? new PointF(-1, -1);
        int h = -1;
        if (mp is PointF q) h = hits.FindLastIndex(x => x.r.Contains(q));
        if (skin != null)
        {
            skin.MouseMove(mp);
            if (skin.NeedsRedraw) contentDirty = true;
            if (mp is PointF sp && locked && skin.ClickableAt(SkinPoint(sp))) h = 999;
        }
        // Tilting towards the mouse.
        if (L.HoverTilt > 0 && locked && mp is PointF t)
        {
            var size = ContentSize();
            tiltGoalY = (t.X / Math.Max(1, size.Width) - 0.5f) * 2 * L.HoverTilt;
            tiltGoalX = (t.Y / Math.Max(1, size.Height) - 0.5f) * 2 * L.HoverTilt;
            anim.Start();
        }
        if (L.Glare && locked) contentDirty = true;
        if (h != hover)
        {
            hover = h;
            SceneHover();
            if (h != 999 && kind is "apps" or "icon") hoverT = 0;
            anim.Start();
            contentDirty = true;
        }
        Cursor = InCorner(e.Location) ? Cursors.SizeNWSE : hover >= 0 && locked ? Cursors.Hand : locked ? Cursors.Default : Cursors.SizeAll;
        if (contentDirty) Render();
    }

    protected override void OnMouseLeave(EventArgs e)
    {
        base.OnMouseLeave(e);
        mouseContent = new PointF(-1, -1);
        skin?.MouseMove(null);
        tiltGoalX = tiltGoalY = 0;
        hover = -1;
        SceneHover();
        contentDirty = true;
        anim.Start();
    }

    protected override void OnMouseWheel(MouseEventArgs e)
    {
        base.OnMouseWheel(e);
        // Ctrl + wheel (or the wheel while unlocked) changes the size.
        if (!locked || ModifierKeys.HasFlag(Keys.Control))
        {
            scale = Math.Clamp(MathF.Round((scale + (e.Delta > 0 ? 0.05f : -0.05f)) * 20) / 20, 0.3f, 4f);
            contentDirty = true;
            Render();
            owner.OnWidgetMessage(new JsonObject { ["type"] = "scaled", ["id"] = WidgetId, ["scale"] = Math.Round(scale, 2) });
            return;
        }
        if (skin != null && Map(e.Location) is PointF p && skin.Mouse(e.Delta > 0 ? "MouseScrollUp" : "MouseScrollDown", SkinPoint(p))) { contentDirty = true; Render(); }
    }

    protected override void OnMouseDoubleClick(MouseEventArgs e)
    {
        base.OnMouseDoubleClick(e);
        if (locked && skin != null && e.Button == MouseButtons.Left && Map(e.Location) is PointF p && skin.Mouse("LeftMouseDoubleClick", SkinPoint(p))) { contentDirty = true; Render(); }
    }

    protected override void OnMouseUp(MouseEventArgs e)
    {
        base.OnMouseUp(e);
        if (DropLayer()) return;
        if (dragFrom != null)
        {
            bool moved = Math.Abs(Cursor.Position.X - dragScreen.X) > 3 || Math.Abs(Cursor.Position.Y - dragScreen.Y) > 3;
            dragFrom = null;
            if (resizing) { resizing = false; if (moved) owner.OnWidgetMessage(new JsonObject { ["type"] = "scaled", ["id"] = WidgetId, ["scale"] = Math.Round(scale, 2) }); return; }
            if (moved) { owner.OnWidgetMessage(new JsonObject { ["type"] = "moved", ["id"] = WidgetId, ["x"] = (int)ax, ["y"] = (int)ay }); return; }
            // Unlocked means arranging: a click doesn't open anything.
            if (e.Button == MouseButtons.Left) return;
        }
        var mp = Map(e.Location);
        if (skin != null && mp is PointF sp && locked)
        {
            var p = SkinPoint(sp);
            string what = e.Button switch { MouseButtons.Right => "RightMouseUp", MouseButtons.Middle => "MiddleMouseUp", _ => "LeftMouseUp" };
            // Right-click opens the menu unless the skin has its own right-click (Ctrl + right-click always opens it).
            if (!(e.Button == MouseButtons.Right && ModifierKeys.HasFlag(Keys.Control)) && skin.Mouse(what, p)) { contentDirty = true; Render(); return; }
        }
        if (e.Button == MouseButtons.Right) { ShowMenu(); return; }
        if (mp is PointF q)
        {
            var hit = hits.LastOrDefault(x => x.r.Contains(q)); // the one on top
            if (hit.action != null) owner.OnWidgetMessage(new JsonObject { ["type"] = "action", ["id"] = WidgetId, ["action"] = hit.action });
        }
    }

    void ShowMenu()
    {
        var menu = new ContextMenuStrip { ShowImageMargin = false, Font = new Font("Segoe UI", 9.5f), BackColor = Color.FromArgb(24, 22, 22), ForeColor = Color.FromArgb(240, 236, 234), Renderer = new ToolStripProfessionalRenderer(new DarkColors()) };
        void Add(string text, Action run) { var b = new ToolStripMenuItem(text) { ForeColor = Color.FromArgb(240, 236, 234) }; b.Click += (_, _) => run(); menu.Items.Add(b); }
        void Msg(string text, string type) => Add(text, () => owner.OnWidgetMessage(new JsonObject { ["type"] = type, ["id"] = WidgetId }));
        if (skin != null)
        {
            foreach (var (title, action) in skin.ContextItems())
            {
                if (title.Trim() == "-") { menu.Items.Add(new ToolStripSeparator()); continue; }
                var a = action;
                Add(title, () => { skin?.Exec(a); contentDirty = true; Render(); });
            }
            Add("Refresh skin", () => { if (skin != null) skin.NeedsReload = true; SkinTick(); });
            menu.Items.Add(new ToolStripSeparator());
        }
        Msg(locked ? "Unlock widgets (drag to move, corner to resize)" : "Lock widgets", "lock");
        Msg("Edit this widget…", "manage");
        Add("Bigger", () => { scale = Math.Min(4, scale + 0.1f); contentDirty = true; Render(); owner.OnWidgetMessage(new JsonObject { ["type"] = "scaled", ["id"] = WidgetId, ["scale"] = Math.Round(scale, 2) }); });
        Add("Smaller", () => { scale = Math.Max(0.3f, scale - 0.1f); contentDirty = true; Render(); owner.OnWidgetMessage(new JsonObject { ["type"] = "scaled", ["id"] = WidgetId, ["scale"] = Math.Round(scale, 2) }); });
        Msg("Duplicate", "duplicate");
        menu.Items.Add(new ToolStripSeparator());
        Msg("Remove this widget", "remove");
        menu.Closed += (_, _) => BeginInvoke(() => menu.Dispose());
        menu.Show(Cursor.Position);
    }

    sealed class DarkColors : ProfessionalColorTable
    {
        public override Color MenuItemSelected => Color.FromArgb(56, 52, 52);
        public override Color MenuItemBorder => Color.FromArgb(70, 66, 66);
        public override Color MenuBorder => Color.FromArgb(60, 56, 56);
        public override Color ToolStripDropDownBackground => Color.FromArgb(24, 22, 22);
        public override Color SeparatorDark => Color.FromArgb(60, 56, 56);
        public override Color SeparatorLight => Color.FromArgb(24, 22, 22);
    }

    // ================================================================ sizes

    float K => DeviceDpi / 96f * scale;

    Size ContentSize() => ContentSize(scale);
    Size ContentSize(float sc)
    {
        float k = DeviceDpi / 96f * sc, t = L.TextSize;
        SizeF b = kind switch
        {
            "music" => (L.Layout) switch { "compact" => new SizeF(340, 72), "cover" => new SizeF(220, 220), _ => new SizeF(360, 132) },
            "perf" => PerfSize(),
            "net" => new SizeF(300, 132),
            "calendar" => new SizeF(260 * t, 236 * t),
            "apps" => AppsSize(),
            "icon" => new SizeF(L.IconPx + 36, L.IconPx + (L.ShowName ? 46 : 24)),
            "note" or "date" or "countdown" => new SizeF(260 * Math.Max(1, t * 0.9f), 96 * t),
            "text" => TextWidgetSize(),
            "picture" => PictureSize(),
            "scene" => sceneSize,
            "rainmeter" => skin != null ? new SizeF(skin.Size.Width, skin.Size.Height) : new SizeF(220, 80),
            _ => ClockSize(),
        };
        return new Size(Math.Max(8, (int)(b.Width * k)), Math.Max(8, (int)(b.Height * k)));
    }

    SizeF ClockSize()
    {
        float t = L.TextSize;
        return L.Layout switch
        {
            "analog" => new SizeF(200 * t, 200 * t),
            "stacked" => new SizeF(190 * t, (L.ShowDate ? 232 : 196) * t),
            "minimal" => new SizeF((L.Seconds ? 300 : 230) * t, 92 * t),
            _ => new SizeF((L.Seconds ? 380 : 320) * t, (L.ShowDate ? 140 : 104) * t),
        };
    }

    SizeF PerfSize()
    {
        int rows = L.Parts.Sum(p => p == "drives" ? Math.Min(2, DriveCount()) : 1);
        rows = Math.Max(1, rows);
        return L.Layout switch
        {
            "rings" => new SizeF(Math.Max(1, L.Parts.Length) * 96 + 20, 128),
            "bars" => new SizeF(300, 24 + rows * 34),
            "text" => new SizeF(240, 24 + rows * 24),
            _ => new SizeF(300, 28 + rows * 46),
        };
    }
    int DriveCount() => (data?["drives"] as JsonArray)?.Count ?? 1;

    float AppScale(JsonObject a) => Math.Clamp((float)(Num(a["size"]) ?? 1), 0.4f, 3f);
    float MaxAppScale => apps.OfType<JsonObject>().Select(AppScale).DefaultIfEmpty(1).Max();
    float GridCell => Math.Max(L.ShowName ? 76 : 0, L.GridIcon * MaxAppScale + (L.TileShape != "none" ? L.TilePad * 2 : 0) + 22);
    float GridRow => L.GridIcon * MaxAppScale + (L.TileShape != "none" ? L.TilePad * 2 : 0) + (L.ShowName ? 40 : 18) + (L.AppDepth == "reflect" ? L.GridIcon * 0.35f : 0);

    SizeF AppsSize()
    {
        int n = Math.Max(1, apps.Count), cols = Math.Min(L.Cols, n), rows = (int)Math.Ceiling(n / (double)L.Cols);
        return new SizeF(Math.Max(140, cols * (GridCell + L.GridGap) - L.GridGap + 24), 24 + rows * (GridRow + L.GridGap) - L.GridGap);
    }

    SizeF TextWidgetSize()
    {
        // Measured the way Say() draws it (same letter case, normal GDI+ layout with its padding), so lines never clip.
        var text = Cased(Fill(L.Template.Length > 0 ? L.Template : "{time}\\n{date}"));
        using var f = MakeFont(22 * L.TextSize, L.Weight.Length > 0 ? L.Weight : "regular");
        using var fmt = new StringFormat { FormatFlags = StringFormatFlags.NoWrap };
        var lines = text.Split('\n');
        float w = 0, h = 0;
        foreach (var line in lines)
        {
            var sz = measureG.MeasureString(line.Length == 0 ? " " : line, f, new PointF(0, 0), fmt);
            w = Math.Max(w, sz.Width);
            h += f.GetHeight();
        }
        return new SizeF(Math.Max(60, w + 48), h + 32);
    }

    SizeF PictureSize()
    {
        var img = LoadPic(L.Picture);
        if (img == null) return new SizeF(240, 160);
        float w = 260, h = w * img.Height / Math.Max(1f, img.Width);
        if (h > 420) { h = 420; w = h * img.Width / Math.Max(1f, img.Height); }
        return new SizeF(w, h);
    }

    static readonly Bitmap measureBmp = new(1, 1);
    static readonly Graphics measureG = Graphics.FromImage(measureBmp);

    // ================================================================ drawing

    Bitmap? content, frame;
    bool contentDirty = true;

    void Render()
    {
        if (!IsHandleCreated) return;
        var size = ContentSize();
        if (contentDirty || content == null || content.Width != size.Width || content.Height != size.Height)
        {
            if (content == null || content.Width != size.Width || content.Height != size.Height) { content?.Dispose(); content = new Bitmap(size.Width, size.Height, PixelFormat.Format32bppPArgb); }
            DrawContent(content);
            contentDirty = false;
        }
        Compose(content);
    }

    void DrawContent(Bitmap bmp)
    {
        using var g = Graphics.FromImage(bmp);
        g.Clear(Color.Transparent);
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.InterpolationMode = InterpolationMode.HighQualityBicubic;
        g.PixelOffsetMode = PixelOffsetMode.HighQuality;
        g.TextRenderingHint = TextRenderingHint.AntiAlias;
        hits.Clear();
        float k = K;
        var all = new RectangleF(0, 0, bmp.Width, bmp.Height);
        DrawBackground(g, all, k);
        try
        {
            switch (kind)
            {
                case "music": DrawMusic(g, k); break;
                case "perf": DrawPerf(g, k); break;
                case "net": DrawNet(g, k); break;
                case "calendar": DrawCalendar(g, k); break;
                case "apps": DrawApps(g, k); break;
                case "icon": DrawIcon(g, k); break;
                case "note": case "date": case "countdown": DrawCard(g, k); break;
                case "text": DrawTextWidget(g, k); break;
                case "picture": DrawPicture(g, k); break;
                case "scene": DrawScene(g, k); break;
                case "rainmeter": DrawSkin(g, k); break;
                default: DrawClock(g, k); break;
            }
        }
        catch (Exception ex) { StartupGuard.Log("Widget draw " + kind, ex); }
        if (L.Glare && mouseContent.X >= 0 && locked)
        {
            using var path = new GraphicsPath();
            float r = Math.Max(bmp.Width, bmp.Height) * 0.7f;
            path.AddEllipse(mouseContent.X - r, mouseContent.Y - r, r * 2, r * 2);
            using var pg = new PathGradientBrush(path) { CenterColor = Color.FromArgb(46, 255, 255, 255), SurroundColors = [Color.FromArgb(0, 255, 255, 255)] };
            using var clip = Rounded(RectangleF.Inflate(all, -1, -1), L.Radius * k);
            g.SetClip(clip);
            g.FillRectangle(pg, all);
            g.ResetClip();
        }
        if (!locked)
        {
            // Arranging: a dashed frame and the resize corner.
            using var pen = new Pen(Color.FromArgb(200, accent), 1.5f) { DashStyle = DashStyle.Dash };
            g.DrawRectangle(pen, 1, 1, bmp.Width - 3, bmp.Height - 3);
            using var cb = new SolidBrush(Color.FromArgb(230, accent));
            g.FillPolygon(cb, [new PointF(bmp.Width - 2, bmp.Height - 16), new PointF(bmp.Width - 2, bmp.Height - 2), new PointF(bmp.Width - 16, bmp.Height - 2)]);
        }
    }

    Color Ink => L.Ink ?? Color.FromArgb(244, 241, 238);
    Color SubInk => L.Sub ?? Color.FromArgb(160, Ink);
    // On the accent-coloured background the theme accent would vanish into it, so graphs and buttons turn the text colour.
    Color Acc => L.Acc ?? (L.Style == "accent" ? Ink : accent);
    Color Acc2 => L.Acc is Color a ? Lighten(a, 0.25f) : accent2;

    void DrawBackground(Graphics g, RectangleF all, float k)
    {
        if (L.Style == "none") return;
        using var path = Rounded(RectangleF.Inflate(all, -1, -1), L.Radius * k);
        float alpha(float def) => L.BgAlpha >= 0 ? L.BgAlpha : def;
        switch (L.Style)
        {
            case "accent": { using var b = new SolidBrush(Color.FromArgb((int)(255 * alpha(0.85f)), Acc)); g.FillPath(b, path); break; }
            case "custom": { using var b = new SolidBrush(Color.FromArgb((int)(255 * alpha(0.88f)), L.Bg ?? Color.FromArgb(26, 22, 22))); g.FillPath(b, path); break; }
            case "gradient":
                {
                    var c1 = L.Bg ?? Acc; var c2 = L.Bg2 ?? Darken(c1, 0.55f);
                    int a = (int)(255 * alpha(0.9f));
                    using var b = new LinearGradientBrush(RectangleF.Inflate(all, 1, 1), Color.FromArgb(a, c1), Color.FromArgb(a, c2), L.BgAngle);
                    g.FillPath(b, path);
                    break;
                }
            case "image":
                {
                    var img = LoadPic(L.BgImage);
                    if (img == null) { Glass(); break; }
                    g.SetClip(path);
                    var src = Cover(img.Size, all.Size);
                    using var ia = Alpha(alpha(1f));
                    g.DrawImage(img, new[] { new PointF(0, 0), new PointF(all.Width, 0), new PointF(0, all.Height) }, src, GraphicsUnit.Pixel, ia);
                    g.ResetClip();
                    break;
                }
            case "studio":
                {
                    // Studio: a flat, almost-black panel with a hairline edge. No blur, no gradient: the type does the work.
                    var c = L.Bg ?? Mix(themeBg, Color.FromArgb(12, 12, 13), 0.75f);
                    using var b = new SolidBrush(Color.FromArgb((int)(255 * alpha(0.9f)), c));
                    g.FillPath(b, path);
                    if (L.Border <= 0)
                    {
                        using var hair = new Pen(Color.FromArgb(34, Ink), Math.Max(1, k));
                        using var hp = Rounded(RectangleF.Inflate(all, -1.5f, -1.5f), Math.Max(0, L.Radius * k - 0.5f));
                        g.DrawPath(hair, hp);
                    }
                    break;
                }
            default: Glass(); break;
        }
        void Glass()
        {
            // Glass: a dark, slightly see-through panel with a faint light that fades out from the top (no hard edge).
            var c = L.Bg ?? Mix(themeBg, Color.FromArgb(18, 18, 20), 0.6f);
            using var b = new SolidBrush(Color.FromArgb((int)(255 * alpha(0.62f)), c));
            g.FillPath(b, path);
            using var hl = new LinearGradientBrush(new RectangleF(0, -1, all.Width, all.Height * 0.7f + 2), Color.FromArgb(18, 255, 255, 255), Color.FromArgb(0, 255, 255, 255), 90f);
            g.SetClip(path);
            g.FillRectangle(hl, new RectangleF(0, 0, all.Width, all.Height * 0.7f));
            g.ResetClip();
        }
        if (L.Texture != "none") DrawTexture(g, path, all, k);
        if (L.Bevel)
        {
            g.SetClip(path);
            using var top = new LinearGradientBrush(all, Color.FromArgb(70, 255, 255, 255), Color.FromArgb(0, 255, 255, 255), 90f);
            g.FillRectangle(top, new RectangleF(0, 0, all.Width, all.Height * 0.42f));
            using var bot = new LinearGradientBrush(new RectangleF(0, all.Height * 0.6f, all.Width, all.Height * 0.4f + 1), Color.FromArgb(0, 0, 0, 0), Color.FromArgb(80, 0, 0, 0), 90f);
            g.FillRectangle(bot, new RectangleF(0, all.Height * 0.6f, all.Width, all.Height * 0.4f));
            g.ResetClip();
            using var rim = new Pen(Color.FromArgb(60, 255, 255, 255), 1f);
            using var inner = Rounded(RectangleF.Inflate(all, -1.5f, -1.5f), Math.Max(0, L.Radius * k - 1));
            g.DrawPath(rim, inner);
        }
        if (L.Border > 0)
        {
            using var pen = new Pen(L.BorderColor ?? Color.FromArgb(150, Acc), L.Border * k);
            using var bp = Rounded(RectangleF.Inflate(all, -L.Border * k / 2 - 0.5f, -L.Border * k / 2 - 0.5f), Math.Max(0, L.Radius * k - L.Border * k / 2));
            g.DrawPath(pen, bp);
        }
        DrawMarker(g, path, all, k);
    }

    Bitmap? texture;
    string textureKey = "";

    /// <summary>A surface texture over the background: film grain, scan lines, a dot grid or a line grid.</summary>
    void DrawTexture(Graphics g, GraphicsPath path, RectangleF all, float k)
    {
        int w = Math.Max(1, (int)all.Width), h = Math.Max(1, (int)all.Height);
        var key = $"{L.Texture}|{w}|{h}|{k:0.00}|{L.TextureStrength:0.00}|{Ink.ToArgb()}";
        if (texture == null || textureKey != key)
        {
            texture?.Dispose();
            texture = new Bitmap(w, h, PixelFormat.Format32bppPArgb);
            textureKey = key;
            using var t = Graphics.FromImage(texture);
            float s = L.TextureStrength;
            int A(float a) => Math.Clamp((int)(a * s), 0, 255);
            switch (L.Texture)
            {
                case "grain":
                    {
                        var rnd = new Random(1234);
                        using var lite = new SolidBrush(Color.FromArgb(A(16), 255, 255, 255));
                        using var dark = new SolidBrush(Color.FromArgb(A(22), 0, 0, 0));
                        int n = w * h / 7;
                        for (int i = 0; i < n; i++) t.FillRectangle(i % 2 == 0 ? lite : dark, rnd.Next(w), rnd.Next(h), 1, 1);
                        break;
                    }
                case "lines":
                    {
                        using var pen = new Pen(Color.FromArgb(A(34), 0, 0, 0), Math.Max(1, k));
                        float step = 3 * k;
                        for (float y = 0; y < h; y += step) t.DrawLine(pen, 0, y, w, y);
                        break;
                    }
                case "dots":
                    {
                        using var b = new SolidBrush(Color.FromArgb(A(26), Ink));
                        float step = 9 * k, d = Math.Max(1, 1.3f * k);
                        for (float y = step / 2; y < h; y += step) for (float x = step / 2; x < w; x += step) t.FillEllipse(b, x - d / 2, y - d / 2, d, d);
                        break;
                    }
                case "grid":
                    {
                        using var pen = new Pen(Color.FromArgb(A(14), Ink), 1);
                        float step = 16 * k;
                        for (float x = step; x < w; x += step) t.DrawLine(pen, x, 0, x, h);
                        for (float y = step; y < h; y += step) t.DrawLine(pen, 0, y, w, y);
                        break;
                    }
            }
        }
        g.SetClip(path);
        g.DrawImageUnscaled(texture, 0, 0);
        g.ResetClip();
    }

    /// <summary>The accent mark: a short tick on the top edge, a full top line, a bar down the left, or four corner brackets.</summary>
    void DrawMarker(Graphics g, GraphicsPath path, RectangleF all, float k)
    {
        if (L.Marker == "none") return;
        var c = L.MarkerColor ?? Acc;
        using var b = new SolidBrush(c);
        float r = L.Radius * k;
        switch (L.Marker)
        {
            case "tick":
                g.FillRectangle(b, Math.Max(16 * k, r + 4 * k), 0, 22 * k, 2.5f * k);
                break;
            case "line":
                g.SetClip(path);
                g.FillRectangle(b, 0, 0, all.Width, 2.5f * k);
                g.ResetClip();
                break;
            case "side":
                g.SetClip(path);
                g.FillRectangle(b, 0, Math.Max(10 * k, r), 3 * k, all.Height - Math.Max(10 * k, r) * 2);
                g.ResetClip();
                break;
            case "corners":
                {
                    float L2 = 12 * k, t = 1.6f * k, i = 3 * k, R = all.Width - i, B2 = all.Height - i;
                    g.FillRectangle(b, i, i, L2, t); g.FillRectangle(b, i, i, t, L2);
                    g.FillRectangle(b, R - L2, i, L2, t); g.FillRectangle(b, R - t, i, t, L2);
                    g.FillRectangle(b, i, B2 - t, L2, t); g.FillRectangle(b, i, B2 - L2, t, L2);
                    g.FillRectangle(b, R - L2, B2 - t, L2, t); g.FillRectangle(b, R - t, B2 - L2, t, L2);
                    break;
                }
        }
    }

    // ---------- fonts and text ----------

    static readonly Dictionary<string, FontFamily?> families = new(StringComparer.OrdinalIgnoreCase);
    static FontFamily? Family(string name)
    {
        if (families.TryGetValue(name, out var f)) return f;
        try { f = new FontFamily(name); } catch { f = null; }
        families[name] = f;
        return f;
    }

    /// <summary>A font in the widget's own family and the weight asked for (Light, Semibold, Black… use the real
    /// weights where the family has them, e.g. Segoe UI Light or Bahnschrift SemiBold).</summary>
    Font MakeFont(float px, string weight, bool italic = false, string role = "text")
    {
        // role "num": big numbers (time, values); "label": the small names over them. Each can have its own font.
        var fam = role == "num" && L.NumFont.Length > 0 ? L.NumFont : role == "label" ? LabelFamily() : L.Font.Length > 0 ? L.Font : "Segoe UI Variable Display";
        if (Family(fam) == null) fam = "Segoe UI";
        var w = weight;
        string[] suffixes = w switch
        {
            "thin" => [" Thin", " Light", " Semilight"],
            "light" => [" Light", " Semilight"],
            "semilight" => [" Semilight", " Light"],
            "semibold" => [" Semibold", " SemiBold", " Medium"],
            "black" => [" Black", " Heavy", " ExtraBold"],
            _ => [],
        };
        var style = italic ? FontStyle.Italic : FontStyle.Regular;
        FontFamily? family = null;
        foreach (var s in suffixes) if (Family(fam + s) is FontFamily ff) { family = ff; break; }
        if (family == null)
        {
            family = Family(fam) ?? FontFamily.GenericSansSerif;
            if (w is "bold" or "black" or "semibold") style |= FontStyle.Bold;
        }
        else if (w == "bold") style |= FontStyle.Bold;
        if (!family.IsStyleAvailable(style)) style = family.IsStyleAvailable(FontStyle.Regular) ? FontStyle.Regular : FontStyle.Bold;
        return new Font(family, Math.Max(1, px), style, GraphicsUnit.Pixel);
    }

    string Cased(string s) => L.Case switch
    {
        "upper" => s.ToUpper(CultureInfo.CurrentCulture),
        "lower" => s.ToLower(CultureInfo.CurrentCulture),
        "title" => CultureInfo.CurrentCulture.TextInfo.ToTitleCase(s.ToLower(CultureInfo.CurrentCulture)),
        _ => s,
    };

    /// <summary>A label as the label style writes it: as typed, SPACED CAPITALS, or [ TAG ] like the launcher's own headings.</summary>
    string LabelFamily() => L.LabelFont.Length > 0 ? L.LabelFont
        : L.LabelStyle == "tag" ? (Family("Cascadia Mono") != null ? "Cascadia Mono" : "Consolas")
        : L.Font.Length > 0 ? L.Font : "Segoe UI Variable Display";

    static readonly Dictionary<string, bool> monoFonts = new(StringComparer.OrdinalIgnoreCase);
    static bool IsMono(string family)
    {
        if (monoFonts.TryGetValue(family, out var m)) return m;
        try { using var f = new Font(family, 20, GraphicsUnit.Pixel); m = Math.Abs(measureG.MeasureString("iiiii", f).Width - measureG.MeasureString("WWWWW", f).Width) < 2; } catch { m = false; }
        return monoFonts[family] = m;
    }

    string Lab(string s)
    {
        if (L.LabelStyle == "plain") return Cased(s);
        var up = s.ToUpper(CultureInfo.CurrentCulture);
        // Letter spacing for capitals, except in monospaced fonts: they are spaced already, and a space there is a whole letter wide.
        var spaced = IsMono(LabelFamily()) ? up : string.Join("\u200A", up.EnumerateRunes().Select(r => r.ToString()));
        return L.LabelStyle == "tag" ? "[ " + spaced + " ]" : spaced;
    }
    Font LabelFont(float px) => MakeFont(px * (L.LabelStyle == "tag" ? 0.92f : 1f), L.LabelStyle == "plain" ? "semibold" : "regular", false, "label");

    StringAlignment HAlign => L.Align switch { "center" => StringAlignment.Center, "right" => StringAlignment.Far, _ => StringAlignment.Near };

    // tight: lay the text out the way GenericTypographic measures it (no GDI+ side padding), for text placed next to other text.
    void Say(Graphics g, string text, Font font, Color color, RectangleF r, StringAlignment h = StringAlignment.Near, StringAlignment v = StringAlignment.Near, bool ellipsis = true, bool shadow = true, bool tight = false)
    {
        using var fmt = tight ? new StringFormat(StringFormat.GenericTypographic) : new StringFormat();
        fmt.Alignment = h; fmt.LineAlignment = v; fmt.Trimming = ellipsis ? StringTrimming.EllipsisCharacter : StringTrimming.None;
        fmt.FormatFlags |= StringFormatFlags.NoWrap | (tight ? StringFormatFlags.NoClip : 0);
        if (shadow && L.TextShadow)
        {
            using var sb = new SolidBrush(Color.FromArgb(Math.Min(170, (int)color.A), 0, 0, 0));
            float o = Math.Max(1, K);
            g.DrawString(text, font, sb, new RectangleF(r.X + o, r.Y + o, r.Width, r.Height), fmt);
        }
        using var b = new SolidBrush(color);
        g.DrawString(text, font, b, r, fmt);
    }

    // ---------- clock ----------

    void DrawClock(Graphics g, float k)
    {
        var now = DateTime.Now;
        float t = L.TextSize, pad = 20 * k;
        var w = content!.Width; var h = content.Height;
        string time = L.TimeFormat.Length > 0 ? SafeFormat(now, L.TimeFormat) : now.ToString(L.H24 ? "HH:mm" : "h:mm", CultureInfo.InvariantCulture);
        string secs = now.ToString("ss", CultureInfo.InvariantCulture);
        string date = Cased(SafeFormat(now, L.DateFormat.Length > 0 ? L.DateFormat : L.Layout == "stacked" ? "ddd d MMM" : "dddd, d MMMM"));
        var ha = HAlign;
        switch (L.Layout)
        {
            case "analog": DrawAnalog(g, k, now); return;
            case "stacked":
                {
                    using var big = MakeFont(86 * k * t, L.Weight.Length > 0 ? L.Weight : "semibold", false, "num");
                    var hh = now.ToString(L.H24 ? "HH" : "hh", CultureInfo.InvariantCulture);
                    var mm = now.ToString("mm", CultureInfo.InvariantCulture);
                    Say(g, hh, big, Ink, new RectangleF(pad, 6 * k * t, w - pad * 2, 96 * k * t), ha, StringAlignment.Near, false);
                    Say(g, mm, big, Acc, new RectangleF(pad, 84 * k * t, w - pad * 2, 96 * k * t), ha, StringAlignment.Near, false);
                    if (L.ShowDate) { using var small = L.LabelStyle == "plain" ? MakeFont(15 * k * t, "regular") : LabelFont(12.5f * k * t); Say(g, L.LabelStyle == "plain" ? date : Lab(date), small, SubInk, new RectangleF(pad, h - 40 * k * t, w - pad * 2, 24 * k * t), ha); }
                    return;
                }
            case "minimal":
                {
                    using var big = MakeFont(62 * k * t, L.Weight.Length > 0 ? L.Weight : "light", false, "num");
                    Say(g, time + (L.Seconds ? ":" + secs : ""), big, Ink, new RectangleF(pad, 0, w - pad * 2, h), ha, StringAlignment.Center, false);
                    return;
                }
            default:
                {
                    using var big = MakeFont(70 * k * t, L.Weight.Length > 0 ? L.Weight : "light", false, "num");
                    var tr = new RectangleF(pad, 8 * k * t, w - pad * 2, 86 * k * t);
                    if (L.Seconds)
                    {
                        using var sf = MakeFont(26 * k * t, "regular", false, "num");
                        var tw = g.MeasureString(time, big, new PointF(0, 0), StringFormat.GenericTypographic).Width;
                        var sw = g.MeasureString(secs, sf, new PointF(0, 0), StringFormat.GenericTypographic).Width;
                        float total = tw + 8 * k + sw, x0 = ha == StringAlignment.Center ? (w - total) / 2 : ha == StringAlignment.Far ? w - pad - total : pad;
                        Say(g, time, big, Ink, new RectangleF(x0, tr.Y, tw + 6 * k, tr.Height), StringAlignment.Near, StringAlignment.Near, false, true, true);
                        Say(g, secs, sf, Acc, new RectangleF(x0 + tw + 8 * k, tr.Y + 44 * k * t, sw + 6 * k, 36 * k * t), StringAlignment.Near, StringAlignment.Near, false, true, true);
                    }
                    else Say(g, time, big, Ink, tr, ha, StringAlignment.Near, false);
                    if (L.ShowDate) { using var small = L.LabelStyle == "plain" ? MakeFont(16 * k * t, "regular") : LabelFont(12.5f * k * t); Say(g, L.LabelStyle == "plain" ? date : Lab(date), small, SubInk, new RectangleF(pad + 3 * k, 96 * k * t, w - pad * 2, 26 * k * t), ha); }
                    return;
                }
        }
    }

    static string SafeFormat(DateTime t, string fmt) { try { return t.ToString(fmt, CultureInfo.CurrentCulture); } catch { return t.ToString("D", CultureInfo.CurrentCulture); } }

    void DrawAnalog(Graphics g, float k, DateTime now)
    {
        float w = content!.Width, h = content.Height, r = Math.Min(w, h) / 2 - 14 * k, cx = w / 2, cy = h / 2;
        using (var tick = new Pen(Color.FromArgb(140, Ink), 2 * k) { StartCap = LineCap.Round, EndCap = LineCap.Round })
        using (var fine = new Pen(Color.FromArgb(60, Ink), 1 * k))
            for (int i = 0; i < 60; i++)
            {
                double a = i * Math.PI / 30;
                bool hour = i % 5 == 0;
                float r0 = r - (hour ? 12 : 5) * k;
                g.DrawLine(hour ? tick : fine, cx + (float)Math.Sin(a) * r0, cy - (float)Math.Cos(a) * r0, cx + (float)Math.Sin(a) * r, cy - (float)Math.Cos(a) * r);
            }
        void Hand(double turns, float len, float width, Color c)
        {
            double a = turns * Math.PI * 2;
            using var p = new Pen(c, width) { StartCap = LineCap.Round, EndCap = LineCap.Round };
            g.DrawLine(p, cx - (float)Math.Sin(a) * len * 0.12f, cy + (float)Math.Cos(a) * len * 0.12f, cx + (float)Math.Sin(a) * len, cy - (float)Math.Cos(a) * len);
        }
        Hand((now.Hour % 12 + now.Minute / 60.0) / 12, r * 0.52f, 5 * k, Ink);
        Hand((now.Minute + now.Second / 60.0) / 60, r * 0.78f, 3.5f * k, Ink);
        if (L.Seconds) Hand(now.Second / 60.0, r * 0.86f, 1.6f * k, Acc);
        using var dot = new SolidBrush(Acc);
        g.FillEllipse(dot, cx - 4 * k, cy - 4 * k, 8 * k, 8 * k);
        if (L.ShowDate)
        {
            using var f = LabelFont(12 * k * L.TextSize);
            Say(g, Lab(now.ToString(L.DateFormat.Length > 0 ? L.DateFormat : "ddd d", CultureInfo.CurrentCulture)), f, SubInk, new RectangleF(cx - r, cy + r * 0.32f, r * 2, 20 * k), StringAlignment.Center);
        }
    }

    // ---------- music ----------

    void DrawMusic(Graphics g, float k)
    {
        var t = data?["track"] as JsonObject;
        var name = Cased(t?["title"]?.ToString() is { Length: > 0 } s ? s : "Nothing playing");
        var artist = Cased(t?["artist"]?.ToString() ?? "");
        bool playing = t?["playing"]?.GetValue<bool>() == true;
        double dur = Num(t?["duration"]) ?? 0, pos = Num(t?["position"]) ?? 0;
        if (playing && t?["updated"] != null) pos = Math.Min(dur, pos + (DateTimeOffset.Now.ToUnixTimeMilliseconds() - (Num(t["updated"]) ?? 0)) / 1000);
        var file = data?["artFile"]?.ToString();
        var img = string.IsNullOrEmpty(file) ? null : LoadPic(file);
        float W = content!.Width, H = content.Height, ts = L.TextSize;

        void Art(RectangleF r, float radius)
        {
            using var path = Rounded(r, radius);
            g.SetClip(path);
            if (img != null) g.DrawImage(img, r, Cover(img.Size, r.Size), GraphicsUnit.Pixel);
            else
            {
                // No cover: a record, drawn in the widget's own colours.
                using (var b = new SolidBrush(Color.FromArgb(40, Ink))) g.FillPath(b, path);
                float cx = r.X + r.Width / 2, cy = r.Y + r.Height / 2, rad = Math.Min(r.Width, r.Height) * 0.36f;
                using (var disc = new SolidBrush(Color.FromArgb(200, 10, 10, 10))) g.FillEllipse(disc, cx - rad, cy - rad, rad * 2, rad * 2);
                using (var groove = new Pen(Color.FromArgb(40, 255, 255, 255), Math.Max(1, k * 0.8f)))
                    for (float q = 0.5f; q < 0.95f; q += 0.15f) g.DrawEllipse(groove, cx - rad * q, cy - rad * q, rad * 2 * q, rad * 2 * q);
                using (var label = new SolidBrush(Acc)) g.FillEllipse(label, cx - rad * 0.3f, cy - rad * 0.3f, rad * 0.6f, rad * 0.6f);
            }
            g.ResetClip();
        }
        void Controls(float x, float cy, float size, float gap)
        {
            string[] acts = ["prev", "toggle", "next"];
            for (int i = 0; i < 3; i++)
            {
                var r = new RectangleF(x + i * (size + gap), cy - size / 2, size, size);
                hits.Add((r, "media:" + acts[i]));
                bool hot = hover == hits.Count - 1;
                using (var b = new SolidBrush(i == 1 ? Color.FromArgb(hot ? 255 : 230, Acc) : Color.FromArgb(hot ? 70 : 32, Ink))) g.FillEllipse(b, r);
                using var ink = new SolidBrush(i == 1 ? Color.White : Ink);
                float cx = r.X + r.Width / 2, mid = r.Y + r.Height / 2, s2 = r.Width * 0.2f;
                if (i == 1 && playing) { g.FillRectangle(ink, cx - s2 * 0.9f, mid - s2, s2 * 0.65f, s2 * 2); g.FillRectangle(ink, cx + s2 * 0.25f, mid - s2, s2 * 0.65f, s2 * 2); }
                else if (i == 1) g.FillPolygon(ink, [new PointF(cx - s2 * 0.6f, mid - s2), new PointF(cx + s2 * 1.05f, mid), new PointF(cx - s2 * 0.6f, mid + s2)]);
                else
                {
                    float d = i == 0 ? -1 : 1;
                    g.FillPolygon(ink, [new PointF(cx - d * s2 * 0.6f, mid - s2), new PointF(cx + d * s2 * 0.8f, mid), new PointF(cx - d * s2 * 0.6f, mid + s2)]);
                    g.FillRectangle(ink, d > 0 ? cx + s2 * 0.8f : cx - s2 * 0.8f - 1.6f * k, mid - s2, 1.6f * k, s2 * 2);
                }
            }
        }
        void Progress(RectangleF bar)
        {
            using (var back = new SolidBrush(Color.FromArgb(40, Ink))) g.FillRectangle(back, bar);
            if (dur > 0) { using var fill = new SolidBrush(Acc); g.FillRectangle(fill, bar.X, bar.Y, (float)(bar.Width * Math.Clamp(pos / dur, 0, 1)), bar.Height); }
        }

        if (L.Layout == "cover")
        {
            var r = new RectangleF(0, 0, W, H);
            Art(RectangleF.Inflate(r, -1, -1), L.Radius * k);
            using var fadeB = new LinearGradientBrush(new RectangleF(0, H * 0.45f, W, H * 0.55f + 1), Color.FromArgb(0, 0, 0, 0), Color.FromArgb(200, 0, 0, 0), 90f);
            using (var clip = Rounded(RectangleF.Inflate(r, -1, -1), L.Radius * k)) { g.SetClip(clip); g.FillRectangle(fadeB, 0, H * 0.45f, W, H * 0.55f); g.ResetClip(); }
            using var tf = MakeFont(16 * k * ts, "semibold"); using var sf = MakeFont(12 * k * ts, "regular");
            float pad = 14 * k;
            Say(g, name, tf, Color.White, new RectangleF(pad, H - 92 * k, W - pad * 2, 22 * k * ts));
            Say(g, artist, sf, Color.FromArgb(200, 255, 255, 255), new RectangleF(pad, H - 70 * k, W - pad * 2, 18 * k * ts));
            Controls(pad, H - 30 * k, 28 * k, 10 * k);
            Progress(new RectangleF(pad + 3 * (28 * k + 10 * k), H - 31 * k, W - pad * 2 - 3 * (38 * k), 3 * k));
            return;
        }
        if (L.Layout == "compact")
        {
            float pad = 12 * k, art = H - pad * 2;
            Art(new RectangleF(pad, pad, art, art), Math.Min(L.Radius, 10) * k);
            float x = pad * 2 + art, cw = W - x - pad - 3 * (26 * k + 6 * k);
            using var tf = MakeFont(14 * k * ts, "semibold"); using var sf = MakeFont(11.5f * k * ts, "regular");
            Say(g, name, tf, Ink, new RectangleF(x, pad, cw, 20 * k * ts));
            Say(g, artist, sf, SubInk, new RectangleF(x, pad + 20 * k * ts, cw, 18 * k * ts));
            Progress(new RectangleF(x, H - pad - 3 * k, cw, 3 * k));
            Controls(W - pad - 3 * (26 * k) - 2 * 6 * k, H / 2, 26 * k, 6 * k);
            return;
        }
        {
            float pad = 14 * k, art = H - 2 * pad;
            Art(new RectangleF(pad, pad, art, art), Math.Min(L.Radius, 12) * k);
            float x = pad * 2 + art, w = W - x - pad;
            using var title = MakeFont(17 * k * ts, "semibold");
            using var sub = MakeFont(12.5f * k * ts, "regular");
            Say(g, name, title, Ink, new RectangleF(x, pad, w, 24 * k * ts));
            Say(g, artist, sub, SubInk, new RectangleF(x, pad + 24 * k * ts, w, 18 * k * ts));
            Progress(new RectangleF(x, pad + 54 * k, w, 3 * k));
            Controls(x, H - pad - 16 * k, 30 * k, 12 * k);
        }
    }

    // ---------- performance ----------

    void DrawPerf(Graphics g, float k)
    {
        float pad = 16 * k, y = pad, W = content!.Width, ts = L.TextSize;
        double cpu = Num(data?["cpu"]) ?? 0, used = Num(data?["ramUsed"]) ?? 0, total = Math.Max(1, Num(data?["ramTotal"]) ?? 1);
        var drives = (data?["drives"] as JsonArray)?.OfType<JsonObject>().Take(2).ToList() ?? [];
        using var label = LabelFont(11 * k * ts);
        using var val = MakeFont(20 * k * ts, L.Weight.Length > 0 ? L.Weight : "light", false, "num");
        var rows = new List<(string name, double pct, string text, Queue<double>? hist)>();
        foreach (var p in L.Parts)
        {
            switch (p)
            {
                case "cpu": rows.Add((Lab("CPU"), cpu, $"{cpu:0}%", cpuHist)); break;
                case "ram": rows.Add((Lab("Memory"), used / total * 100, $"{used / 1073741824:0.0} / {total / 1073741824:0} GB", ramHist)); break;
                case "net": rows.Add((Lab("Network"), 0, $"↓ {Speed(RmShared.NetIn)}   ↑ {Speed(RmShared.NetOut)}", inHist)); break;
                case "uptime": { var up = TimeSpan.FromMilliseconds(Environment.TickCount64); rows.Add((Lab("Up"), 0, up.Days > 0 ? $"{up.Days}d {up.Hours}h {up.Minutes}m" : $"{up.Hours}h {up.Minutes}m", null)); break; }
                case "drives":
                    foreach (var d in drives)
                    {
                        double tot = Math.Max(1, Num(d["total"]) ?? 1), free = Num(d["free"]) ?? 0;
                        rows.Add((Lab(d["name"]?.ToString() ?? ""), (1 - free / tot) * 100, $"{free / 1073741824:0} GB free", null));
                    }
                    break;
            }
        }
        if (L.Layout == "rings")
        {
            float size = 72 * k, gap = (W - pad * 2 - rows.Count * size) / Math.Max(1, rows.Count);
            float x = pad + gap / 2;
            using var pct = MakeFont(17 * k * ts, "semibold", false, "num");
            foreach (var r in rows)
            {
                var rr = new RectangleF(x, pad, size, size);
                using (var back = new Pen(Color.FromArgb(40, Ink), 6 * k)) g.DrawEllipse(back, RectangleF.Inflate(rr, -3 * k, -3 * k));
                using (var fg = new Pen(r.pct > 90 ? Color.FromArgb(255, 90, 70) : Acc, 6 * k) { StartCap = LineCap.Round, EndCap = LineCap.Round })
                    if (r.pct > 0.5) g.DrawArc(fg, RectangleF.Inflate(rr, -3 * k, -3 * k), -90, (float)(Math.Clamp(r.pct, 0, 100) * 3.6));
                Say(g, r.hist == cpuHist || r.name.Length < 5 ? $"{r.pct:0}%" : $"{r.pct:0}%", pct, Ink, rr, StringAlignment.Center, StringAlignment.Center, false);
                Say(g, r.name, label, SubInk, new RectangleF(x - 10 * k, pad + size + 8 * k, size + 20 * k, 18 * k), StringAlignment.Center);
                x += size + gap;
            }
            return;
        }
        foreach (var r in rows)
        {
            switch (L.Layout)
            {
                case "bars":
                    Say(g, r.name, label, SubInk, new RectangleF(pad, y, W / 2, 16 * k * ts));
                    Say(g, r.text, label, Ink, new RectangleF(W / 2, y, W / 2 - pad, 16 * k * ts), StringAlignment.Far);
                    var bar = new RectangleF(pad, y + 18 * k * ts, W - pad * 2, 5 * k);
                    using (var back = new SolidBrush(Color.FromArgb(36, Ink))) FillRound(g, back, bar, 2.5f * k);
                    if (r.pct > 0) using (var fill = new SolidBrush(r.pct > 90 ? Color.FromArgb(255, 90, 70) : Acc)) FillRound(g, fill, new RectangleF(bar.X, bar.Y, (float)(bar.Width * Math.Clamp(r.pct, 0, 100) / 100), bar.Height), 2.5f * k);
                    y += 34 * k;
                    break;
                case "text":
                    Say(g, r.name, label, SubInk, new RectangleF(pad, y, W * 0.4f, 18 * k * ts));
                    Say(g, r.text, label, Ink, new RectangleF(W * 0.4f, y, W * 0.6f - pad, 18 * k * ts), StringAlignment.Far);
                    y += 24 * k;
                    break;
                default:
                    Say(g, r.name, label, SubInk, new RectangleF(pad, y, W * 0.5f, 16 * k * ts));
                    Say(g, r.text, val, Ink, new RectangleF(pad, y + 13 * k, W * 0.55f, 28 * k * ts));
                    if (r.hist != null) Graph(g, new RectangleF(W * 0.5f, y + 3 * k, W * 0.5f - pad, 34 * k), r.hist, r.hist == inHist ? Math.Max(1, inHist.Concat(outHist).DefaultIfEmpty(1).Max()) : 100, k, r.hist == inHist ? outHist : null);
                    else if (r.pct > 0)
                    {
                        var b2 = new RectangleF(W * 0.5f, y + 20 * k, W * 0.5f - pad, 4 * k);
                        using (var back = new SolidBrush(Color.FromArgb(36, Ink))) FillRound(g, back, b2, 2 * k);
                        using var fill = new SolidBrush(r.pct > 90 ? Color.FromArgb(255, 90, 70) : Acc);
                        FillRound(g, fill, new RectangleF(b2.X, b2.Y, (float)(b2.Width * Math.Clamp(r.pct, 0, 100) / 100), b2.Height), 2 * k);
                    }
                    y += 46 * k;
                    break;
            }
        }
    }

    static string Speed(double bytes) => bytes >= 1048576 ? $"{bytes / 1048576:0.0} MB/s" : bytes >= 1024 ? $"{bytes / 1024:0} KB/s" : $"{bytes:0} B/s";

    void Graph(Graphics g, RectangleF r, Queue<double> hist, double max, float k, Queue<double>? second = null)
    {
        void One(Queue<double> h, Color line, int fillAlpha)
        {
            if (h.Count < 2) return;
            int n = h.Count;
            var pts = h.Select((v, i) => new PointF(r.Right - (n - 1 - i) * r.Width / 59f, r.Bottom - (float)(Math.Clamp(v / max, 0, 1) * r.Height))).ToArray();
            using var area = new GraphicsPath();
            area.AddLines(pts);
            area.AddLine(pts[^1], new PointF(pts[^1].X, r.Bottom));
            area.AddLine(new PointF(pts[^1].X, r.Bottom), new PointF(pts[0].X, r.Bottom));
            using var fill = new LinearGradientBrush(RectangleF.Inflate(r, 0, 1), Color.FromArgb(fillAlpha, line), Color.FromArgb(0, line), 90f);
            g.FillPath(fill, area);
            using var pen = new Pen(line, 1.6f * k) { LineJoin = LineJoin.Round };
            g.DrawLines(pen, pts);
        }
        One(hist, Acc, 110);
        if (second != null) One(second, Ink, 40);
    }

    // ---------- network ----------

    void DrawNet(Graphics g, float k)
    {
        float pad = 16 * k, W = content!.Width, H = content.Height, ts = L.TextSize;
        using var label = LabelFont(11 * k * ts);
        using var val = MakeFont(19 * k * ts, L.Weight.Length > 0 ? L.Weight : "light", false, "num");
        Say(g, Lab("Download"), label, SubInk, new RectangleF(pad, pad, W / 2, 16 * k));
        Say(g, Speed(RmShared.NetIn), val, Acc, new RectangleF(pad, pad + 13 * k, W / 2, 28 * k * ts));
        Say(g, Lab("Upload"), label, SubInk, new RectangleF(W / 2, pad, W / 2 - pad, 16 * k), StringAlignment.Far);
        Say(g, Speed(RmShared.NetOut), val, Ink, new RectangleF(W / 2, pad + 13 * k, W / 2 - pad, 28 * k * ts), StringAlignment.Far);
        double max = Math.Max(1024, inHist.Concat(outHist).DefaultIfEmpty(1).Max());
        Graph(g, new RectangleF(pad, H - pad - 50 * k, W - pad * 2, 50 * k), inHist, max, k, outHist);
    }

    // ---------- calendar ----------

    void DrawCalendar(Graphics g, float k)
    {
        var now = DateTime.Now;
        float pad = 16 * k, W = content!.Width, H = content.Height, ts = L.TextSize;
        using var head = MakeFont(17 * k * ts, "semibold");
        using var small = LabelFont(11 * k * ts);
        using var day = MakeFont(13 * k * ts, "regular", false, "num");
        Say(g, Cased(now.ToString("MMMM yyyy", CultureInfo.CurrentCulture)), head, Ink, new RectangleF(pad, pad - 2 * k, W - pad * 2, 24 * k * ts));
        bool mon = L.WeekStart != "sun";
        var names = CultureInfo.CurrentCulture.DateTimeFormat.ShortestDayNames;
        float cw = (W - pad * 2) / 7f, top = pad + 32 * k * ts, rh = (H - top - pad) / 7f;
        for (int i = 0; i < 7; i++)
            Say(g, L.LabelStyle == "plain" ? Cased(names[(i + (mon ? 1 : 0)) % 7]) : names[(i + (mon ? 1 : 0)) % 7].ToUpper(CultureInfo.CurrentCulture), small, SubInk, new RectangleF(pad + i * cw, top, cw, rh), StringAlignment.Center, StringAlignment.Center, false);
        var first = new DateTime(now.Year, now.Month, 1);
        int offset = ((int)first.DayOfWeek - (mon ? 1 : 0) + 7) % 7;
        int days = DateTime.DaysInMonth(now.Year, now.Month);
        for (int d = 1; d <= days; d++)
        {
            int cell = offset + d - 1, row = cell / 7 + 1, col = cell % 7;
            var r = new RectangleF(pad + col * cw, top + row * rh, cw, rh);
            bool today = d == now.Day;
            if (today) { using var b = new SolidBrush(Acc); float s = Math.Min(cw, rh) * 0.86f; g.FillEllipse(b, r.X + (cw - s) / 2, r.Y + (rh - s) / 2, s, s); }
            bool weekend = col >= (mon ? 5 : 6) || (!mon && col == 0);
            Say(g, d.ToString(CultureInfo.InvariantCulture), day, today ? Color.White : weekend ? SubInk : Ink, r, StringAlignment.Center, StringAlignment.Center, false, !today);
        }
    }

    // ---------- your own text ----------

    /// <summary>{time} {time24} {seconds} {date} {day} {month} {year} {cpu} {ram} {song} {artist} {down} {up} {uptime} {battery}; \n starts a new line.</summary>
    string Fill(string template)
    {
        var now = DateTime.Now;
        var t = data?["track"] as JsonObject;
        double cpu = Num(data?["cpu"]) ?? RmShared.Cpu, used = Num(data?["ramUsed"]) ?? 0, total = Math.Max(1, Num(data?["ramTotal"]) ?? 1);
        var up = TimeSpan.FromMilliseconds(Environment.TickCount64);
        var s = template.Replace("\\n", "\n");
        var map = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            ["time"] = now.ToString(L.H24 ? "HH:mm" : "h:mm tt", CultureInfo.CurrentCulture),
            ["time24"] = now.ToString("HH:mm", CultureInfo.InvariantCulture),
            ["seconds"] = now.ToString("ss", CultureInfo.InvariantCulture),
            ["date"] = now.ToString(L.DateFormat.Length > 0 ? L.DateFormat : "d MMMM yyyy", CultureInfo.CurrentCulture),
            ["day"] = now.ToString("dddd", CultureInfo.CurrentCulture),
            ["month"] = now.ToString("MMMM", CultureInfo.CurrentCulture),
            ["year"] = now.Year.ToString(CultureInfo.InvariantCulture),
            ["cpu"] = $"{cpu:0}%",
            ["ram"] = $"{used / total * 100:0}%",
            ["ramgb"] = $"{used / 1073741824:0.0} GB",
            ["song"] = t?["title"]?.ToString() ?? "",
            ["artist"] = t?["artist"]?.ToString() ?? "",
            ["down"] = Speed(RmShared.NetIn),
            ["up"] = Speed(RmShared.NetOut),
            ["uptime"] = up.Days > 0 ? $"{up.Days}d {up.Hours}h" : $"{up.Hours}h {up.Minutes}m",
            ["battery"] = $"{SystemInformation.PowerStatus.BatteryLifePercent * 100:0}%",
            ["user"] = Environment.UserName,
            ["pc"] = Environment.MachineName,
        };
        return System.Text.RegularExpressions.Regex.Replace(s, @"\{(\w+)\}", m => map.TryGetValue(m.Groups[1].Value, out var v) ? v : m.Value);
    }

    void DrawTextWidget(Graphics g, float k)
    {
        var text = Cased(Fill(L.Template.Length > 0 ? L.Template : "{time}\\n{date}"));
        using var f = MakeFont(22 * k * L.TextSize, L.Weight.Length > 0 ? L.Weight : "regular");
        float pad = 20 * k, y = 16 * k, W = content!.Width;
        int i = 0;
        foreach (var line in text.Split('\n'))
        {
            Say(g, line, f, i == 0 ? Ink : SubInk, new RectangleF(pad, y, W - pad * 2, f.GetHeight() + 2), HAlign, StringAlignment.Near, false);
            y += f.GetHeight();
            i++;
        }
    }

    // ---------- picture ----------

    void DrawPicture(Graphics g, float k)
    {
        var img = LoadPic(L.Picture);
        var all = new RectangleF(0, 0, content!.Width, content.Height);
        using var path = Rounded(RectangleF.Inflate(all, -1, -1), L.Radius * k);
        if (img == null)
        {
            using var f = MakeFont(13 * k, "regular");
            Say(g, "Pick a picture in Settings → Widgets", f, SubInk, all, StringAlignment.Center, StringAlignment.Center);
            return;
        }
        g.SetClip(path);
        if (L.Fit == "contain")
        {
            float s = Math.Min(all.Width / img.Width, all.Height / img.Height);
            g.DrawImage(img, (all.Width - img.Width * s) / 2, (all.Height - img.Height * s) / 2, img.Width * s, img.Height * s);
        }
        else g.DrawImage(img, all, Cover(img.Size, all.Size), GraphicsUnit.Pixel);
        g.ResetClip();
    }

    // ---------- Rainmeter ----------

    PointF SkinPoint(PointF p) => new(p.X / Math.Max(0.01f, K), p.Y / Math.Max(0.01f, K));

    void DrawSkin(Graphics g, float k)
    {
        if (skin == null)
        {
            using var f = MakeFont(12 * k, "regular");
            Say(g, "Skin not found. Pick it again in Settings → Widgets.", f, SubInk, new RectangleF(10 * k, 0, content!.Width - 20 * k, content.Height), StringAlignment.Near, StringAlignment.Center);
            return;
        }
        var state = g.Save();
        g.ScaleTransform(k, k);
        skin.Draw(g);
        g.Restore(state);
    }

    // ---------- app grid and icon ----------

    void DrawApps(Graphics g, float k)
    {
        float pad = 12 * k, cell = GridCell * k, gap = L.GridGap * k, rowH = GridRow * k;
        using var name = MakeFont(11 * k * L.TextSize, L.Weight.Length > 0 ? L.Weight : "semibold");
        if (apps.Count == 0) { Say(g, "Add apps in Settings → Widgets", name, SubInk, new RectangleF(0, 0, content!.Width, content.Height), StringAlignment.Center, StringAlignment.Center); return; }
        int i = 0;
        foreach (var a in apps.OfType<JsonObject>())
        {
            int col = i % L.Cols, row = i / L.Cols;
            var c = new RectangleF(pad + col * (cell + gap), pad + row * (rowH + gap), cell, rowH - 2 * k);
            hits.Add((c, "app:" + i));
            bool hot = hover == hits.Count - 1 && locked;
            float icon = L.GridIcon * AppScale(a) * k;
            float tile = L.TileShape != "none" ? L.TilePad * k : 0;
            float boxSize = icon + tile * 2;
            var box = new RectangleF(c.X + (cell - boxSize) / 2, c.Y + 6 * k + (L.GridIcon * MaxAppScale * k + tile * 2 - boxSize) / 2, boxSize, boxSize);
            DrawAppIcon(g, a, box, icon, k, hot ? hoverT : 0, L.AppHover, L.AppDepth);
            if (L.ShowName)
            {
                var label = Cased(a["name"]?.ToString() ?? "");
                var lc = Col(a, "labelColor") ?? L.LabelColor ?? Ink;
                Say(g, label, name, lc, new RectangleF(c.X + 2, c.Y + L.GridIcon * MaxAppScale * k + tile * 2 + 12 * k, cell - 4, 18 * k * L.TextSize), StringAlignment.Center);
            }
            i++;
        }
    }

    /// <summary>One app: its tile (shape and colour), picture, the depth effect and the hover effect.</summary>
    void DrawAppIcon(Graphics g, JsonObject? a, RectangleF box, float icon, float k, float hot, string hoverMode, string depth)
    {
        if (hot > 0)
        {
            switch (hoverMode)
            {
                case "grow": box = Inflate(box, box.Width * 0.09f * hot); break;
                case "lift": box.Offset(0, -6 * k * hot); break;
                case "glow":
                    {
                        using var gp = new GraphicsPath();
                        var gr = Inflate(box, 10 * k);
                        gp.AddEllipse(gr);
                        using var pg = new PathGradientBrush(gp) { CenterColor = Color.FromArgb((int)(150 * hot), Acc), SurroundColors = [Color.FromArgb(0, Acc)] };
                        g.FillEllipse(pg, gr);
                        break;
                    }
            }
        }
        string shape = L.TileShape;
        float rad = shape switch { "circle" => box.Width / 2, "square" => 0, "rounded" => Math.Min(box.Width / 2, L.Radius * k * 0.7f), _ => Math.Min(box.Width / 2, L.Radius * k * 0.7f) };
        var tileColor = Col(a ?? new JsonObject(), "tile") ?? L.TileColor;
        // Depth under the icon.
        if (depth == "shadow")
        {
            using var sp = Rounded(new RectangleF(box.X + 2 * k, box.Y + 6 * k, box.Width - 4 * k, box.Height), rad);
            for (int s = 3; s >= 1; s--)
            {
                using var spi = Rounded(Inflate(new RectangleF(box.X, box.Y + 5 * k, box.Width, box.Height), s * 2 * k), rad + s * 2 * k);
                using var sb = new SolidBrush(Color.FromArgb(28, 0, 0, 0));
                g.FillPath(sb, spi);
            }
        }
        else if (depth == "extrude")
        {
            var dc = tileColor is Color tc ? Darken(tc, 0.5f) : Color.FromArgb(200, 10, 10, 10);
            for (int s = (int)(6 * k); s >= 1; s--)
            {
                using var ep = Rounded(new RectangleF(box.X + s * 0.6f, box.Y + s, box.Width, box.Height), rad);
                using var eb = new SolidBrush(dc);
                g.FillPath(eb, ep);
            }
        }
        if (tileColor is Color t2 && shape != "none")
        {
            using var tp = Rounded(box, rad);
            using var tb = new LinearGradientBrush(box, Lighten(t2, 0.12f), t2, 90f);
            g.FillPath(tb, tp);
        }
        // The picture sits inside the tile, with the tile's padding around it (the padding grows with the hover).
        float padIn = shape != "none" ? box.Width * (L.TilePad * k) / Math.Max(1, icon + 2 * L.TilePad * k) : 0;
        var inner = Inflate(box, -padIn);
        var img = a == null ? null : LoadPic(a["icon"]?.ToString() ?? "");
        float clipR = shape == "circle" ? inner.Width / 2 : shape == "square" ? 0 : shape == "none" ? Math.Min(inner.Width / 2, L.Radius * k * 0.6f) : Math.Max(0, rad - padIn * 0.5f);
        void Pic(RectangleF r, ImageAttributes? ia = null)
        {
            using var clip = Rounded(r, clipR);
            if (img != null)
            {
                var st = g.Save();
                if (clipR > 0.5f && (shape != "none" || a?["clip"] is null || B(a, "clip", true))) g.SetClip(clip, CombineMode.Intersect);
                var pts = new[] { r.Location, new PointF(r.Right, r.Y), new PointF(r.X, r.Bottom) };
                if (ia != null) g.DrawImage(img, pts, new RectangleF(0, 0, img.Width, img.Height), GraphicsUnit.Pixel, ia);
                else g.DrawImage(img, pts, new RectangleF(0, 0, img.Width, img.Height), GraphicsUnit.Pixel);
                g.Restore(st);
            }
            else
            {
                using var b = new LinearGradientBrush(r, Lighten(Acc, 0.2f), Darken(Acc, 0.25f), 60f);
                g.FillPath(b, clip);
                using var letter = MakeFont(r.Width * 0.44f, "semibold");
                Say(g, ((a?["name"]?.ToString() ?? "?") + "?")[..1].ToUpperInvariant(), letter, Color.White, r, StringAlignment.Center, StringAlignment.Center, false, false);
            }
        }
        if (hot > 0 && hoverMode == "tilt" && img != null && inner.Width > 4)
        {
            // A small 3D lean towards the mouse.
            using var icon3 = new Bitmap(Math.Max(2, (int)inner.Width), Math.Max(2, (int)inner.Height), PixelFormat.Format32bppPArgb);
            using (var ig = Graphics.FromImage(icon3)) { ig.SmoothingMode = SmoothingMode.AntiAlias; ig.InterpolationMode = InterpolationMode.HighQualityBicubic; ig.DrawImage(img, 0, 0, icon3.Width, icon3.Height); }
            float mx = mouseContent.X - (inner.X + inner.Width / 2), my = mouseContent.Y - (inner.Y + inner.Height / 2);
            using var warped = Perspective(icon3, Math.Clamp(my / inner.Height, -0.5f, 0.5f) * 40 * hot, Math.Clamp(mx / inner.Width, -0.5f, 0.5f) * 40 * hot);
            g.DrawImage(warped, inner.X + inner.Width / 2 - warped.Width / 2f, inner.Y + inner.Height / 2 - warped.Height / 2f, warped.Width, warped.Height);
        }
        else Pic(inner);
        if (depth == "reflect")
        {
            // A fading mirror image under the icon, in thin slices.
            int slices = 10;
            float rh = inner.Height * 0.35f;
            for (int s = 0; s < slices; s++)
            {
                float f0 = s / (float)slices, f1 = (s + 1) / (float)slices;
                using var ia = Alpha(0.28f * (1 - f0));
                var dst = new RectangleF(inner.X, inner.Bottom + 3 * k + rh * f0, inner.Width, rh * (f1 - f0) + 0.5f);
                if (img != null)
                {
                    var src = new RectangleF(0, img.Height * (1 - f0 * 0.35f), img.Width, -img.Height * 0.35f * (f1 - f0));
                    g.DrawImage(img, new[] { dst.Location, new PointF(dst.Right, dst.Y), new PointF(dst.X, dst.Bottom) }, src, GraphicsUnit.Pixel, ia);
                }
            }
        }
    }

    /// <summary>One app, game or site, like a desktop shortcut but in your own style.</summary>
    void DrawIcon(Graphics g, float k)
    {
        var a = apps.OfType<JsonObject>().FirstOrDefault();
        float size = L.IconPx * k, x = (content!.Width - size) / 2, y = 12 * k;
        hits.Add((new RectangleF(0, 0, content.Width, content.Height), "app:0"));
        bool hot = hover == 0 && locked;
        string hoverMode = L.Hover == "glow" ? "glow" : L.Hover;
        DrawAppIcon(g, a, new RectangleF(x, y, size, size), size, k, hot ? hoverT : 0, hoverMode, L.AppDepth);
        if (L.ShowName && a != null)
        {
            using var name = MakeFont(12f * k * L.TextSize, L.Weight.Length > 0 ? L.Weight : "semibold");
            var lc = Col(a, "labelColor") ?? L.LabelColor ?? Ink;
            var old = L.TextShadow;
            L.TextShadow = true;
            Say(g, Cased(a["name"]?.ToString() ?? ""), name, lc, new RectangleF(2, y + size + 6 * k, content.Width - 4, 18 * k * L.TextSize), StringAlignment.Center);
            L.TextShadow = old;
        }
    }

    // ---------- cards ----------

    /// <summary>A text card: today's date, a note of your own, or the days left until a date.</summary>
    void DrawCard(Graphics g, float k)
    {
        string big, small;
        var now = DateTime.Now;
        if (kind == "date") { big = now.ToString(L.DateFormat.Length > 0 ? L.DateFormat : "dddd d", CultureInfo.CurrentCulture); small = now.ToString("MMMM yyyy", CultureInfo.CurrentCulture); }
        else if (kind == "countdown")
        {
            small = L.Label == "" ? "Countdown" : L.Label;
            if (DateTime.TryParse(L.Date, CultureInfo.InvariantCulture, DateTimeStyles.None, out var when))
            {
                int days = (int)Math.Ceiling((when.Date - now.Date).TotalDays);
                big = days > 1 ? $"{days} days" : days == 1 ? "Tomorrow" : days == 0 ? "Today" : "Done";
            }
            else big = "—";
        }
        else { big = L.Text == "" ? "Your note" : L.Text; small = L.Label == "" ? "Note" : L.Label; }
        float pad = 18 * k, W = content!.Width, ts = L.TextSize;
        using var bigFont = MakeFont(28 * k * ts, L.Weight.Length > 0 ? L.Weight : "semibold", false, kind == "note" ? "text" : "num");
        using var smallFont = L.LabelStyle == "plain" ? MakeFont(12.5f * k * ts, "regular") : LabelFont(11.5f * k * ts);
        Say(g, Cased(big), bigFont, Ink, new RectangleF(pad, pad - 4 * k, W - pad * 2, 40 * k * ts), HAlign);
        Say(g, L.LabelStyle == "plain" ? Cased(small) : Lab(small), smallFont, L.Sub ?? Color.FromArgb(170, Acc2), new RectangleF(pad, pad + 38 * k * ts, W - pad * 2, 18 * k * ts), HAlign);
    }

    // ================================================================ 3D and effects

    /// <summary>
    /// Puts the content through the effects (perspective tilt, turn, shadow, depth, reflection), sizes the window
    /// around the result and shows it. The widget's own top-left stays where it was put.
    /// </summary>
    void Compose(Bitmap src)
    {
        float k = K;
        float tx = L.TiltX + tiltNowX, ty = L.TiltY + tiltNowY;
        Bitmap main = src;
        bool ownMain = false;
        if (Math.Abs(tx) > 0.05f || Math.Abs(ty) > 0.05f) { main = Perspective(src, tx, ty); ownMain = true; }
        if (Math.Abs(L.Rotate) > 0.05f) { var r = RotateBitmap(main, L.Rotate); if (ownMain) main.Dispose(); main = r; ownMain = true; }
        try
        {
            float blur = L.Shadow * k, sx = L.ShadowX * k, sy = L.ShadowY * k;
            float depth = L.Depth * k, da = L.DepthAngle * MathF.PI / 180, ddx = MathF.Cos(da) * depth, ddy = MathF.Sin(da) * depth;
            float refl = L.Reflect > 0 ? main.Height * 0.5f : 0;
            float left = Math.Max(0, Math.Max(blur > 0 ? blur * 1.5f - sx : 0, -ddx)) + 2;
            float top = Math.Max(0, Math.Max(blur > 0 ? blur * 1.5f - sy : 0, -ddy)) + 2;
            float right = Math.Max(0, Math.Max(blur > 0 ? blur * 1.5f + sx : 0, ddx)) + 2;
            float bottom = Math.Max(0, Math.Max(Math.Max(blur > 0 ? blur * 1.5f + sy : 0, ddy), refl > 0 ? refl + 4 * k : 0)) + 2;
            int fw = (int)Math.Ceiling(main.Width + left + right), fh = (int)Math.Ceiling(main.Height + top + bottom);
            if (frame == null || frame.Width != fw || frame.Height != fh) { frame?.Dispose(); frame = new Bitmap(Math.Max(1, fw), Math.Max(1, fh), PixelFormat.Format32bppPArgb); }
            using (var g = Graphics.FromImage(frame))
            {
                g.Clear(Color.Transparent);
                g.InterpolationMode = InterpolationMode.Bilinear;
                g.PixelOffsetMode = PixelOffsetMode.Half;
                if (blur > 0)
                {
                    var sc = L.ShadowColor ?? Color.Black;
                    float strength = Math.Clamp(sc.A / 255f * 0.9f, 0, 1);
                    var offsets = new List<PointF> { new(0, 0) };
                    for (int i = 0; i < 8; i++) { float a = i * MathF.PI / 4; offsets.Add(new PointF(MathF.Cos(a) * blur * 0.5f, MathF.Sin(a) * blur * 0.5f)); offsets.Add(new PointF(MathF.Cos(a + 0.39f) * blur, MathF.Sin(a + 0.39f) * blur)); }
                    using var ia = Silhouette(sc, strength / offsets.Count * 2.2f);
                    foreach (var o in offsets) Draw(g, main, left + sx + o.X, top + sy + o.Y, ia);
                }
                if (depth >= 1)
                {
                    var dc = L.DepthColor ?? Darken(L.Style is "custom" or "gradient" && L.Bg is Color bc ? bc : L.Style == "accent" ? Acc : Mix(themeBg, Color.FromArgb(40, 40, 44), 0.5f), 0.35f);
                    int steps = (int)Math.Ceiling(depth);
                    for (int s = steps; s >= 1; s--)
                    {
                        float f = s / (float)steps;
                        using var ia = Silhouette(Darken(dc, 0.25f * f), 1f);
                        Draw(g, main, left + ddx * f, top + ddy * f, ia);
                    }
                }
                Draw(g, main, left, top, null);
                if (refl > 0)
                {
                    int slices = 14;
                    for (int s = 0; s < slices; s++)
                    {
                        float f0 = s / (float)slices, f1 = (s + 1) / (float)slices;
                        using var ia = Alpha(L.Reflect * 0.55f * (1 - f0) * (1 - f0));
                        var dst = new RectangleF(left, top + main.Height + 3 * k + refl * f0, main.Width, refl * (f1 - f0) + 0.6f);
                        var srcR = new RectangleF(0, main.Height - refl * f0, main.Width, -refl * (f1 - f0));
                        g.DrawImage(main, new[] { dst.Location, new PointF(dst.Right, dst.Y), new PointF(dst.X, dst.Bottom) }, srcR, GraphicsUnit.Pixel, ia);
                    }
                }
            }
            anchorDX = left + (main.Width - src.Width) / 2f;
            anchorDY = top + (main.Height - src.Height) / 2f;
            mainW = main.Width; mainH = main.Height; frameLeft = left; frameTop = top;
        }
        finally { if (ownMain) main.Dispose(); }
        if (renderOnly) return;
        var bounds = new Rectangle((int)MathF.Round(ax - anchorDX), (int)MathF.Round(ay - anchorDY), frame!.Width, frame.Height);
        if (Bounds != bounds) Bounds = bounds;
        Blit(frame, (byte)Math.Clamp(255 * opacity * Ease(fade), 0, 255));
    }
    float mainW, mainH, frameLeft, frameTop;

    static void Draw(Graphics g, Bitmap b, float x, float y, ImageAttributes? ia)
    {
        if (ia == null) g.DrawImage(b, x, y, b.Width, b.Height);
        else g.DrawImage(b, new Rectangle((int)MathF.Round(x), (int)MathF.Round(y), b.Width, b.Height), 0, 0, b.Width, b.Height, GraphicsUnit.Pixel, ia);
    }

    static ImageAttributes Silhouette(Color c, float alpha)
    {
        var ia = new ImageAttributes();
        ia.SetColorMatrix(new ColorMatrix([[0, 0, 0, 0, 0], [0, 0, 0, 0, 0], [0, 0, 0, 0, 0], [0, 0, 0, alpha, 0], [c.R / 255f, c.G / 255f, c.B / 255f, 0, 1]]));
        return ia;
    }
    static ImageAttributes Alpha(float a)
    {
        var ia = new ImageAttributes();
        ia.SetColorMatrix(new ColorMatrix { Matrix33 = Math.Clamp(a, 0, 1) });
        return ia;
    }

    const float Lens = 2.4f;

    /// <summary>
    /// A real perspective tilt: turned rotY degrees around the vertical axis (columns shrink with distance) and rotX
    /// around the horizontal one (rows shrink), drawn in thin strips. The middle of the picture stays in the middle.
    /// </summary>
    static Bitmap Perspective(Bitmap src, float rotX, float rotY)
    {
        rotX = Math.Clamp(rotX, -75, 75); rotY = Math.Clamp(rotY, -75, 75);
        float f = Lens * Math.Max(src.Width, src.Height);
        // Pass 1: around the vertical axis.
        double a = rotY * Math.PI / 180, ca = Math.Cos(a), sa = Math.Sin(a);
        float hw = src.Width / 2f, hh = src.Height / 2f;
        float X(float u) => (float)(u * ca * f / (f + u * sa));
        float Sv(float u) => (float)(f / (f + u * sa));
        int w1 = (int)Math.Ceiling(2 * Math.Max(Math.Abs(X(-hw)), Math.Abs(X(hw)))) + 4, h1 = (int)Math.Ceiling(src.Height * Math.Max(Sv(-hw), Sv(hw))) + 4;
        var b1 = new Bitmap(Math.Max(2, w1), Math.Max(2, h1), PixelFormat.Format32bppPArgb);
        using (var g = Graphics.FromImage(b1))
        {
            g.InterpolationMode = InterpolationMode.Bilinear;
            g.PixelOffsetMode = PixelOffsetMode.Half;
            g.CompositingMode = CompositingMode.SourceOver;
            float cx = w1 / 2f, cy = h1 / 2f;
            const int step = 2;
            for (int i = 0; i < src.Width; i += step)
            {
                int iw = Math.Min(step, src.Width - i);
                float u0 = i - hw, u1 = i + iw - hw;
                float x0 = X(u0), x1 = X(u1), s = Sv((u0 + u1) / 2);
                float left = Math.Min(x0, x1), width = Math.Abs(x1 - x0) + 0.75f;
                g.DrawImage(src, new RectangleF(cx + left, cy - hh * s, width, src.Height * s), new RectangleF(i, 0, iw, src.Height), GraphicsUnit.Pixel);
            }
        }
        if (Math.Abs(rotX) < 0.05f) return b1;
        // Pass 2: around the horizontal axis.
        double b = rotX * Math.PI / 180, cb = Math.Cos(b), sb = Math.Sin(b);
        float hw1 = b1.Width / 2f, hh1 = b1.Height / 2f;
        float Y(float v) => (float)(v * cb * f / (f + v * sb));
        float Sh(float v) => (float)(f / (f + v * sb));
        int w2 = (int)Math.Ceiling(b1.Width * Math.Max(Sh(-hh1), Sh(hh1))) + 4, h2 = (int)Math.Ceiling(2 * Math.Max(Math.Abs(Y(-hh1)), Math.Abs(Y(hh1)))) + 4;
        var b2 = new Bitmap(Math.Max(2, w2), Math.Max(2, h2), PixelFormat.Format32bppPArgb);
        using (var g = Graphics.FromImage(b2))
        {
            g.InterpolationMode = InterpolationMode.Bilinear;
            g.PixelOffsetMode = PixelOffsetMode.Half;
            float cx = w2 / 2f, cy = h2 / 2f;
            const int step = 2;
            for (int j = 0; j < b1.Height; j += step)
            {
                int jh = Math.Min(step, b1.Height - j);
                float v0 = j - hh1, v1 = j + jh - hh1;
                float y0 = Y(v0), y1 = Y(v1), s = Sh((v0 + v1) / 2);
                float topY = Math.Min(y0, y1), height = Math.Abs(y1 - y0) + 0.75f;
                g.DrawImage(b1, new RectangleF(cx - hw1 * s, cy + topY, b1.Width * s, height), new RectangleF(0, j, b1.Width, jh), GraphicsUnit.Pixel);
            }
        }
        b1.Dispose();
        return b2;
    }

    static Bitmap RotateBitmap(Bitmap src, float deg)
    {
        double r = deg * Math.PI / 180, c = Math.Abs(Math.Cos(r)), s = Math.Abs(Math.Sin(r));
        int w = (int)Math.Ceiling(src.Width * c + src.Height * s) + 2, h = (int)Math.Ceiling(src.Width * s + src.Height * c) + 2;
        var b = new Bitmap(w, h, PixelFormat.Format32bppPArgb);
        using var g = Graphics.FromImage(b);
        g.InterpolationMode = InterpolationMode.HighQualityBilinear;
        g.PixelOffsetMode = PixelOffsetMode.Half;
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.TranslateTransform(w / 2f, h / 2f);
        g.RotateTransform(deg);
        g.DrawImage(src, -src.Width / 2f, -src.Height / 2f, src.Width, src.Height);
        return b;
    }

    /// <summary>A point in the window back to the widget's own (untilted, unturned) picture, for clicks and hover.</summary>
    PointF? Map(Point p)
    {
        if (content == null) return null;
        float x = p.X - frameLeft - mainW / 2, y = p.Y - frameTop - mainH / 2;
        if (Math.Abs(L.Rotate) > 0.05f)
        {
            double r = -L.Rotate * Math.PI / 180, c = Math.Cos(r), s = Math.Sin(r);
            (x, y) = ((float)(x * c - y * s), (float)(x * s + y * c));
        }
        float tx = L.TiltX + tiltNowX, ty = L.TiltY + tiltNowY;
        float f = Lens * Math.Max(content.Width, content.Height);
        if (Math.Abs(tx) > 0.05f)
        {
            double b = Math.Clamp(tx, -75, 75) * Math.PI / 180, cb = Math.Cos(b), sb = Math.Sin(b);
            double y1 = y * f / (f * cb - y * sb);
            double sh = f / (f + y1 * sb);
            x = (float)(x / sh); y = (float)y1;
        }
        if (Math.Abs(ty) > 0.05f)
        {
            double a = Math.Clamp(ty, -75, 75) * Math.PI / 180, ca = Math.Cos(a), sa = Math.Sin(a);
            double u = x * f / (f * ca - x * sa);
            double sv = f / (f + u * sa);
            x = (float)u; y = (float)(y / sv);
        }
        var pt = new PointF(x + content.Width / 2f, y + content.Height / 2f);
        return pt.X >= 0 && pt.Y >= 0 && pt.X <= content.Width && pt.Y <= content.Height ? pt : null;
    }

    // ================================================================ helpers

    static float Ease(float x) => 1 - MathF.Pow(1 - Math.Clamp(x, 0, 1), 3);
    static RectangleF Inflate(RectangleF r, float d) => RectangleF.Inflate(r, d, d);
    static RectangleF Cover(Size img, SizeF box)
    {
        float k = Math.Max(box.Width / Math.Max(1, img.Width), box.Height / Math.Max(1, img.Height));
        float w = box.Width / k, h = box.Height / k;
        return new RectangleF((img.Width - w) / 2, (img.Height - h) / 2, w, h);
    }
    static Color Darken(Color c, float f) => Color.FromArgb(c.A, (int)(c.R * (1 - f)), (int)(c.G * (1 - f)), (int)(c.B * (1 - f)));
    static Color Lighten(Color c, float f) => Color.FromArgb(c.A, (int)(c.R + (255 - c.R) * f), (int)(c.G + (255 - c.G) * f), (int)(c.B + (255 - c.B) * f));
    static Color Mix(Color a, Color b, float t) => Color.FromArgb(255, (int)(a.R + (b.R - a.R) * t), (int)(a.G + (b.G - a.G) * t), (int)(a.B + (b.B - a.B) * t));
    static void FillRound(Graphics g, Brush b, RectangleF r, float rad) { if (r.Width <= 0) return; using var p = Rounded(r, Math.Min(rad, r.Width / 2)); g.FillPath(b, p); }

    Bitmap? LoadPic(string url)
    {
        if (string.IsNullOrEmpty(url)) return null;
        if (images.TryGetValue(url, out var b)) return b;
        var file = File.Exists(url) ? url : localFile(url);
        Bitmap? img = null;
        try { if (file != null) { using var s = new MemoryStream(File.ReadAllBytes(file)); using var i = Image.FromStream(s); img = new Bitmap(i); } } catch { }
        if (images.Count > 60) { foreach (var v in images.Values) v?.Dispose(); images.Clear(); }
        images[url] = img;
        return img;
    }

    static GraphicsPath Rounded(RectangleF r, float radius)
    {
        var p = new GraphicsPath();
        float d = Math.Min(radius * 2, Math.Min(r.Width, r.Height));
        if (d < 0.5f) { p.AddRectangle(r); return p; }
        p.AddArc(r.X, r.Y, d, d, 180, 90); p.AddArc(r.Right - d, r.Y, d, d, 270, 90);
        p.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90); p.AddArc(r.X, r.Bottom - d, d, d, 90, 90);
        p.CloseFigure();
        return p;
    }

    static Color Hex(string? hex, Color fallback)
    {
        try
        {
            if (string.IsNullOrEmpty(hex) || hex[0] != '#') return fallback;
            if (hex.Length == 7) return Color.FromArgb(Convert.ToInt32(hex[1..3], 16), Convert.ToInt32(hex[3..5], 16), Convert.ToInt32(hex[5..7], 16));
            if (hex.Length == 9) return Color.FromArgb(Convert.ToInt32(hex[7..9], 16), Convert.ToInt32(hex[1..3], 16), Convert.ToInt32(hex[3..5], 16), Convert.ToInt32(hex[5..7], 16));
            return fallback;
        }
        catch { return fallback; }
    }

    // ================================================================ the layered window

    [StructLayout(LayoutKind.Sequential)] struct POINT { public int x, y; }
    [StructLayout(LayoutKind.Sequential)] struct SIZE { public int cx, cy; }
    [StructLayout(LayoutKind.Sequential, Pack = 1)] struct BLENDFUNCTION { public byte BlendOp, BlendFlags, SourceConstantAlpha, AlphaFormat; }
    [DllImport("user32.dll")] static extern bool UpdateLayeredWindow(IntPtr hwnd, IntPtr hdcDst, ref POINT pptDst, ref SIZE psize, IntPtr hdcSrc, ref POINT pprSrc, int crKey, ref BLENDFUNCTION pblend, int dwFlags);
    [DllImport("user32.dll")] static extern IntPtr GetDC(IntPtr hwnd);
    [DllImport("user32.dll")] static extern int ReleaseDC(IntPtr hwnd, IntPtr hdc);
    [DllImport("gdi32.dll")] static extern IntPtr CreateCompatibleDC(IntPtr hdc);
    [DllImport("gdi32.dll")] static extern bool DeleteDC(IntPtr hdc);
    [DllImport("gdi32.dll")] static extern IntPtr SelectObject(IntPtr hdc, IntPtr obj);
    [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr obj);

    void Blit(Bitmap bmp, byte alpha) => BlitTo(Handle, Left, Top, bmp, alpha);
    internal static void BlitTo(IntPtr window, int left, int top, Bitmap bmp, byte alpha)
    {
        IntPtr screen = GetDC(IntPtr.Zero), mem = CreateCompatibleDC(screen), hbmp = IntPtr.Zero, old = IntPtr.Zero;
        try
        {
            hbmp = bmp.GetHbitmap(Color.FromArgb(0));
            old = SelectObject(mem, hbmp);
            var size = new SIZE { cx = bmp.Width, cy = bmp.Height };
            var src = new POINT();
            var dst = new POINT { x = left, y = top };
            var blend = new BLENDFUNCTION { SourceConstantAlpha = alpha, AlphaFormat = 1 };
            UpdateLayeredWindow(window, screen, ref dst, ref size, mem, ref src, 0, ref blend, 2);
        }
        finally
        {
            if (old != IntPtr.Zero) SelectObject(mem, old);
            if (hbmp != IntPtr.Zero) DeleteObject(hbmp);
            DeleteDC(mem);
            ReleaseDC(IntPtr.Zero, screen);
        }
    }

    protected override void OnHandleCreated(EventArgs e) { base.OnHandleCreated(e); SetClickThrough(locked && L.ClickThrough); Render(); }
    protected override void Dispose(bool disposing)
    {
        if (disposing) { anim.Dispose(); skinTimer.Dispose(); skin?.Dispose(); content?.Dispose(); frame?.Dispose(); foreach (var b in images.Values) b?.Dispose(); }
        base.Dispose(disposing);
    }

    // ================================================================ a picture of a widget, for checking without the desktop

    /// <summary>Draws a widget (its settings as JSON) into a PNG: the same drawing as on the desktop.</summary>
    public static void RenderToFile(MainForm? owner, JsonObject w, JsonObject? theme, string png, JsonObject? feed = null)
    {
        using var f = new WidgetForm(owner!, _ => null, "preview");
        f.renderOnly = true;
        f.Configure(w, theme, true);
        if (feed != null) f.SetData(feed);
        if (f.skin != null) for (int i = 0; i < 4; i++) { Thread.Sleep(350); f.skin.Update(); }
        f.contentDirty = true;
        var size = f.ContentSize();
        f.content = new Bitmap(size.Width, size.Height, PixelFormat.Format32bppPArgb);
        f.DrawContent(f.content);
        f.Compose(f.content);
        using var bg = new Bitmap(f.frame!.Width + 40, f.frame.Height + 40, PixelFormat.Format32bppArgb);
        using (var g = Graphics.FromImage(bg))
        {
            using var back = new LinearGradientBrush(new Rectangle(0, 0, bg.Width, bg.Height), Color.FromArgb(60, 70, 96), Color.FromArgb(150, 110, 90), 35f);
            g.FillRectangle(back, 0, 0, bg.Width, bg.Height);
            g.DrawImage(f.frame, 20, 20, f.frame.Width, f.frame.Height);
        }
        bg.Save(png, ImageFormat.Png);
    }
    bool renderOnly;
}
