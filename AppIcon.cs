using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Text.Json.Nodes;

namespace Skyvaint;

/// <summary>
/// The launcher's own icon (window, tray, dock, shortcuts), drawn from the settings: a bolt, a letter, a ring or a
/// picture of your own, on a rounded square, circle or plain square, in the theme's colours or the classic red.
/// </summary>
static class AppIcon
{
    static Color Hex(string? hex, Color fallback)
    {
        try
        {
            if (string.IsNullOrEmpty(hex) || hex[0] != '#' || hex.Length != 7) return fallback;
            return Color.FromArgb(Convert.ToInt32(hex[1..3], 16), Convert.ToInt32(hex[3..5], 16), Convert.ToInt32(hex[5..7], 16));
        }
        catch { return fallback; }
    }

    static GraphicsPath Shape(string shape, float size)
    {
        var path = new GraphicsPath();
        float w = size - 1;
        if (shape == "circle") path.AddEllipse(0, 0, w, w);
        else if (shape == "square") path.AddRectangle(new RectangleF(0, 0, w, w));
        else
        {
            float d = size * 0.44f;
            path.AddArc(0, 0, d, d, 180, 90);
            path.AddArc(w - d, 0, d, d, 270, 90);
            path.AddArc(w - d, w - d, d, d, 0, 90);
            path.AddArc(0, w - d, d, d, 90, 90);
            path.CloseFigure();
        }
        return path;
    }

    /// <summary>Your own .ico (Settings → Icon → My .ico file), when that is the icon chosen and the file is there.</summary>
    public static string? IcoFile(JsonNode? config, string mediaDir)
    {
        var icon = config?["appIcon"];
        if (icon?["style"]?.ToString() != "ico") return null;
        var file = PictureFile(icon?["ico"]?.ToString(), mediaDir);
        return file != null && file.EndsWith(".ico", StringComparison.OrdinalIgnoreCase) ? file : null;
    }

    /// <summary>The size of your .ico closest to <paramref name="size"/>, as it is (no frame, no colours).</summary>
    static Bitmap? FromIco(string file, int size)
    {
        try
        {
            using var stream = new MemoryStream(File.ReadAllBytes(file));
            using var ico = new Icon(stream, size, size);
            using var bmp = ico.ToBitmap();
            if (bmp.Width == size && bmp.Height == size) return new Bitmap(bmp);
            var outBmp = new Bitmap(size, size);
            using var g = Graphics.FromImage(outBmp);
            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
            g.DrawImage(bmp, 0, 0, size, size);
            return outBmp;
        }
        catch { return null; }
    }

    public static Bitmap Draw(int size, JsonNode? config, string mediaDir)
    {
        if (IcoFile(config, mediaDir) is { } icoFile && FromIco(icoFile, size) is { } own) return own;
        var icon = config?["appIcon"];
        string style = icon?["style"]?.ToString() ?? "bolt", shape = icon?["shape"]?.ToString() ?? "rounded";
        bool theme = true;
        try { theme = icon?["useTheme"]?.GetValue<bool>() ?? true; } catch { }
        var c1 = theme ? Hex(config?["theme"]?["accent2"]?.ToString(), Color.FromArgb(255, 59, 47)) : Color.FromArgb(255, 59, 47);
        var c2 = theme ? Hex(config?["theme"]?["accent"]?.ToString(), Color.FromArgb(138, 0, 0)) : Color.FromArgb(138, 0, 0);
        c2 = Color.FromArgb(c2.R * 3 / 5, c2.G * 3 / 5, c2.B * 3 / 5); // the dark end of the gradient
        var mark = Hex(icon?["markColor"]?.ToString(), Color.White);

        var bmp = new Bitmap(size, size);
        using var g = Graphics.FromImage(bmp);
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.InterpolationMode = InterpolationMode.HighQualityBicubic;
        g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.AntiAliasGridFit;
        g.Clear(Color.Transparent);
        using var body = Shape(shape, size);

        if (style == "image" && PictureFile(icon?["image"]?.ToString(), mediaDir) is { } file)
        {
            try
            {
                // Your own picture: fill the shape or fit inside it, zoomed and nudged, or used as-is with no frame.
                using var src = LoadPicture(file);
                string fit = icon?["fit"]?.ToString() ?? "cover";
                bool bare = false;
                try { bare = icon?["bare"]?.GetValue<bool>() ?? false; } catch { }
                float zoom = 1, ox = 0, oy = 0;
                try { zoom = Math.Clamp((float)(icon?["zoom"]?.GetValue<double>() ?? 100) / 100f, 0.3f, 3f); } catch { }
                try { ox = (float)(icon?["offsetX"]?.GetValue<double>() ?? 0) / 100f; } catch { }
                try { oy = (float)(icon?["offsetY"]?.GetValue<double>() ?? 0) / 100f; } catch { }
                float s = (fit == "contain" || bare ? Math.Min((float)size / src.Width, (float)size / src.Height) : Math.Max((float)size / src.Width, (float)size / src.Height)) * zoom;
                float w = src.Width * s, h = src.Height * s;
                float x = (size - w) / 2 + ox * size, y = (size - h) / 2 + oy * size;
                if (!bare)
                {
                    if (fit == "contain")
                        using (var back = new LinearGradientBrush(new Rectangle(0, 0, size, size), c1, c2, 60f)) g.FillPath(back, body);
                    g.SetClip(body);
                }
                g.DrawImage(src, x, y, w, h);
                g.ResetClip();
                return bmp;
            }
            catch { } // unreadable picture: fall through to the drawn icon
        }

        using (var fill = new LinearGradientBrush(new Rectangle(0, 0, size, size), c1, c2, 60f)) g.FillPath(fill, body);
        using var brush = new SolidBrush(mark);

        if (style == "letter")
        {
            var text = (icon?["letter"]?.ToString() ?? "S").Trim();
            if (text == "") text = "S";
            text = text.Length > 2 ? text[..2] : text;
            using var font = new Font("Impact", size * (text.Length > 1 ? 0.42f : 0.6f), FontStyle.Regular, GraphicsUnit.Pixel);
            using var format = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center };
            g.DrawString(text.ToUpperInvariant(), font, brush, new RectangleF(0, size * 0.03f, size, size), format);
        }
        else if (style == "ring")
        {
            using var pen = new Pen(mark, size * 0.1f);
            g.DrawEllipse(pen, size * 0.22f, size * 0.22f, size * 0.56f, size * 0.56f);
            g.FillEllipse(brush, size * 0.42f, size * 0.42f, size * 0.16f, size * 0.16f);
        }
        else if (style == "diamond")
        {
            g.FillPolygon(brush, new[] { new PointF(size / 2f, size * 0.16f), new PointF(size * 0.84f, size / 2f), new PointF(size / 2f, size * 0.84f), new PointF(size * 0.16f, size / 2f) });
        }
        else
        {
            (float x, float y)[] bolt = [(62, 4), (18, 78), (46, 78), (34, 136), (84, 54), (54, 54)];
            float s = size * 0.76f / 140f, ox = (size - 100 * s) / 2f, oy = size * 0.12f;
            g.FillPolygon(brush, bolt.Select(p => new PointF(ox + p.x * s, oy + p.y * s)).ToArray());
        }
        return bmp;
    }

    static string? PictureFile(string? url, string mediaDir)
    {
        if (string.IsNullOrEmpty(url) || !Uri.TryCreate(url, UriKind.Absolute, out var u)) return null;
        var file = Path.Combine(mediaDir, Path.GetFileName(u.AbsolutePath));
        return File.Exists(file) ? file : null;
    }

    /// <summary>Reads a picture without keeping the file locked (so it can be replaced while the launcher runs).</summary>
    static Bitmap LoadPicture(string file)
    {
        using var stream = new MemoryStream(File.ReadAllBytes(file));
        using var img = Image.FromStream(stream);
        return new Bitmap(img);
    }

    /// <summary>Tells Explorer that icons changed, so shortcuts redraw with the new one.</summary>
    public static void RefreshShell() => SHChangeNotify(0x08000000, 0, IntPtr.Zero, IntPtr.Zero);

    [DllImport("user32.dll")] static extern bool DestroyIcon(IntPtr handle);

    /// <summary>Makes an Icon that owns a copy of its handle, so the drawing can be freed straight away.</summary>
    public static Icon ToIcon(Bitmap bmp)
    {
        var handle = bmp.GetHicon();
        try { return (Icon)Icon.FromHandle(handle).Clone(); }
        finally { DestroyIcon(handle); bmp.Dispose(); }
    }

    /// <summary>Writes a real multi-size .ico file (PNG frames), for shortcuts to point at.</summary>
    public static void SaveIco(string path, Func<int, Bitmap> draw)
    {
        int[] sizes = [16, 24, 32, 48, 64, 128, 256];
        var frames = sizes.Select(s =>
        {
            using var bmp = draw(s);
            using var ms = new MemoryStream();
            bmp.Save(ms, ImageFormat.Png);
            return ms.ToArray();
        }).ToList();
        using var file = new BinaryWriter(File.Create(path));
        file.Write((short)0); file.Write((short)1); file.Write((short)sizes.Length);
        int offset = 6 + 16 * sizes.Length;
        for (int i = 0; i < sizes.Length; i++)
        {
            file.Write((byte)(sizes[i] >= 256 ? 0 : sizes[i])); file.Write((byte)(sizes[i] >= 256 ? 0 : sizes[i]));
            file.Write((byte)0); file.Write((byte)0); file.Write((short)1); file.Write((short)32);
            file.Write(frames[i].Length); file.Write(offset);
            offset += frames[i].Length;
        }
        foreach (var f in frames) file.Write(f);
    }

    [DllImport("shell32.dll")] static extern void SHChangeNotify(int eventId, int flags, IntPtr item1, IntPtr item2);

    // ---------- an .ico from any picture ----------

    /// <summary>Every size Windows asks an .ico for: lists, the taskbar, the tray, tiles and Explorer's large view.</summary>
    public static readonly int[] IcoSizes = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256];

    /// <summary>Reads a picture Windows can read: PNG, JPG, BMP, GIF, TIFF and ICO directly, WebP, AVIF and HEIC
    /// through Windows' own picture readers when they are installed.</summary>
    public static Bitmap LoadAnyPicture(string file)
    {
        if (file.EndsWith(".ico", StringComparison.OrdinalIgnoreCase) && FromIco(file, 256) is { } ico) return ico;
        try { return LoadPicture(file); }
        catch
        {
            using var stream = new MemoryStream(File.ReadAllBytes(file));
            var decoder = System.Windows.Media.Imaging.BitmapDecoder.Create(stream, System.Windows.Media.Imaging.BitmapCreateOptions.PreservePixelFormat, System.Windows.Media.Imaging.BitmapCacheOption.OnLoad);
            var frame = decoder.Frames[0];
            var encoder = new System.Windows.Media.Imaging.PngBitmapEncoder();
            encoder.Frames.Add(System.Windows.Media.Imaging.BitmapFrame.Create(frame));
            using var png = new MemoryStream();
            encoder.Save(png);
            png.Position = 0;
            using var img = Image.FromStream(png);
            return new Bitmap(img);
        }
    }

    /// <summary>One square frame as PNG bytes: the picture fitted in the middle, scaled down in halves so it stays
    /// clean, and sharpened a little at 32 pixels and below, where scaling makes edges soft.</summary>
    public static byte[] Frame(Bitmap picture, int size)
    {
        Bitmap current = new(picture);
        try
        {
            int side = Math.Max(current.Width, current.Height);
            // Halve while the picture is more than twice the target: one big step loses detail.
            while (side / 2 >= size * 2)
            {
                var half = new Bitmap(Math.Max(1, current.Width / 2), Math.Max(1, current.Height / 2), PixelFormat.Format32bppArgb);
                using (var g = Graphics.FromImage(half))
                {
                    g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                    g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                    g.DrawImage(current, 0, 0, half.Width, half.Height);
                }
                current.Dispose();
                current = half;
                side = Math.Max(current.Width, current.Height);
            }
            using var outBmp = new Bitmap(size, size, PixelFormat.Format32bppArgb);
            using (var g = Graphics.FromImage(outBmp))
            {
                g.Clear(Color.Transparent);
                g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                g.CompositingQuality = CompositingQuality.HighQuality;
                float k = (float)size / Math.Max(current.Width, current.Height);
                float w = current.Width * k, h = current.Height * k;
                g.DrawImage(current, (size - w) / 2f, (size - h) / 2f, w, h);
            }
            if (size <= 32) Sharpen(outBmp, size <= 20 ? 0.5f : 0.35f);
            using var ms = new MemoryStream();
            outBmp.Save(ms, ImageFormat.Png);
            return ms.ToArray();
        }
        finally { current.Dispose(); }
    }

    /// <summary>A light unsharp mask on the colour, leaving the transparency as it is.</summary>
    static void Sharpen(Bitmap bmp, float amount)
    {
        var rect = new Rectangle(0, 0, bmp.Width, bmp.Height);
        var data = bmp.LockBits(rect, ImageLockMode.ReadWrite, PixelFormat.Format32bppArgb);
        try
        {
            int stride = data.Stride, w = bmp.Width, h = bmp.Height;
            var src = new byte[stride * h];
            Marshal.Copy(data.Scan0, src, 0, src.Length);
            var dst = (byte[])src.Clone();
            for (int y = 1; y < h - 1; y++)
                for (int x = 1; x < w - 1; x++)
                {
                    int i = y * stride + x * 4;
                    if (src[i + 3] == 0) continue;
                    for (int c = 0; c < 3; c++)
                    {
                        int blur = (src[i - 4 + c] + src[i + 4 + c] + src[i - stride + c] + src[i + stride + c]) / 4;
                        int v = (int)Math.Round(src[i + c] + amount * (src[i + c] - blur));
                        dst[i + c] = (byte)Math.Clamp(v, 0, 255);
                    }
                }
            Marshal.Copy(dst, 0, data.Scan0, dst.Length);
        }
        finally { bmp.UnlockBits(data); }
    }

    /// <summary>An .ico file from PNG frames, keyed by size.</summary>
    public static byte[] IcoBytes(SortedDictionary<int, byte[]> frames)
    {
        using var ms = new MemoryStream();
        using (var file = new BinaryWriter(ms, System.Text.Encoding.UTF8, leaveOpen: true))
        {
            file.Write((short)0); file.Write((short)1); file.Write((short)frames.Count);
            int offset = 6 + 16 * frames.Count;
            foreach (var (size, png) in frames)
            {
                file.Write((byte)(size >= 256 ? 0 : size)); file.Write((byte)(size >= 256 ? 0 : size));
                file.Write((byte)0); file.Write((byte)0); file.Write((short)1); file.Write((short)32);
                file.Write(png.Length); file.Write(offset);
                offset += png.Length;
            }
            foreach (var png in frames.Values) file.Write(png);
        }
        return ms.ToArray();
    }

    static IEnumerable<string> ShortcutFolders() => new[]
    {
        Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),
        Environment.GetFolderPath(Environment.SpecialFolder.CommonDesktopDirectory),
        Environment.GetFolderPath(Environment.SpecialFolder.Programs),
        Environment.GetFolderPath(Environment.SpecialFolder.StartMenu),
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), @"Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar"),
    }.Where(Directory.Exists).Distinct();

    /// <summary>Shortcuts that start <paramref name="oldExe"/> start <paramref name="newExe"/> instead. Returns how many.</summary>
    public static int ReaimShortcuts(string oldExe, string newExe)
    {
        if (string.IsNullOrEmpty(newExe) || !File.Exists(newExe)) return 0;
        var shellType = Type.GetTypeFromProgID("WScript.Shell");
        if (shellType == null) return 0;
        dynamic shell = Activator.CreateInstance(shellType)!;
        int changed = 0;
        foreach (var folder in ShortcutFolders())
            foreach (var lnk in Directory.EnumerateFiles(folder, "*.lnk", SearchOption.AllDirectories))
            {
                try
                {
                    dynamic s = shell.CreateShortcut(lnk);
                    if (!string.Equals((string)s.TargetPath, oldExe, StringComparison.OrdinalIgnoreCase)) continue;
                    s.TargetPath = newExe;
                    string icon = (string)s.IconLocation;
                    if (icon.StartsWith(oldExe, StringComparison.OrdinalIgnoreCase)) s.IconLocation = newExe + ",0";
                    s.Save();
                    changed++;
                }
                catch { }
            }
        if (changed > 0) SHChangeNotify(0x08000000, 0, IntPtr.Zero, IntPtr.Zero);
        return changed;
    }

    /// <summary>Points every desktop / Start menu shortcut to this launcher at the given .ico. Returns how many changed.</summary>
    public static int ApplyToShortcuts(string ico)
    {
        var exe = Environment.ProcessPath ?? "";
        var shellType = Type.GetTypeFromProgID("WScript.Shell");
        if (shellType == null) return 0;
        dynamic shell = Activator.CreateInstance(shellType)!;
        var folders = new[]
        {
            Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),
            Environment.GetFolderPath(Environment.SpecialFolder.CommonDesktopDirectory),
            Environment.GetFolderPath(Environment.SpecialFolder.Programs),
            Environment.GetFolderPath(Environment.SpecialFolder.StartMenu),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), @"Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar"),
        }.Where(Directory.Exists).Distinct();
        int changed = 0;
        foreach (var folder in folders)
            foreach (var lnk in Directory.EnumerateFiles(folder, "*.lnk", SearchOption.AllDirectories))
            {
                try
                {
                    dynamic s = shell.CreateShortcut(lnk);
                    if (!string.Equals((string)s.TargetPath, exe, StringComparison.OrdinalIgnoreCase)) continue;
                    s.IconLocation = ico + ",0";
                    s.Save();
                    changed++;
                }
                catch { }
            }
        SHChangeNotify(0x08000000, 0, IntPtr.Zero, IntPtr.Zero); // tell Explorer icons changed
        return changed;
    }
}
