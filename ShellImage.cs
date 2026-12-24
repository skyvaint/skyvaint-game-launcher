using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;

namespace Skyvaint;

internal static class ShellImage
{
	[ComImport]
	[Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b")]
	[InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
	private interface IShellItemImageFactory
	{
		[PreserveSig]
		int GetImage(SIZE size, int flags, out nint bitmap);
	}

	private struct SIZE
	{
		public int cx;

		public int cy;
	}

	private const int BiggerSizeOk = 1;

	private const int IconOnly = 4;

	private const int ThumbnailOnly = 8;

	[DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]
	private static extern void SHCreateItemFromParsingName(string path, nint bindContext, [MarshalAs(UnmanagedType.LPStruct)] Guid iid, [MarshalAs(UnmanagedType.Interface)] out IShellItemImageFactory item);

	[DllImport("gdi32.dll")]
	private static extern bool DeleteObject(nint handle);

	private static Bitmap? Get(string path, int size, int flags, bool alpha)
	{
		SHCreateItemFromParsingName(path, IntPtr.Zero, typeof(IShellItemImageFactory).GUID, out IShellItemImageFactory factory);
		try
		{
			if (factory.GetImage(new SIZE
			{
				cx = size,
				cy = size
			}, flags, out var handle) != 0 || handle == IntPtr.Zero)
			{
				return null;
			}
			try
			{
				using Bitmap raw = Image.FromHbitmap(handle);
				if (!alpha)
				{
					return new Bitmap(raw);
				}
				BitmapData bits = raw.LockBits(new Rectangle(Point.Empty, raw.Size), ImageLockMode.ReadOnly, raw.PixelFormat);
				try
				{
					using Bitmap view = new Bitmap(raw.Width, raw.Height, bits.Stride, PixelFormat.Format32bppPArgb, bits.Scan0);
					return new Bitmap(view);
				}
				finally
				{
					raw.UnlockBits(bits);
				}
			}
			finally
			{
				DeleteObject(handle);
			}
		}
		finally
		{
			Marshal.ReleaseComObject(factory);
		}
	}

	// Icons saved before this were kept with their empty border.
	private static readonly DateTime Trimmed = new DateTime(2026, 12, 24, 23, 0, 0, DateTimeKind.Utc);

	/// <summary>A program with only a small icon gives it in the middle of an empty 256 pixel picture. Without that border the
	/// page sees how small it is, and shows the game's cover instead.</summary>
	private static Bitmap Trim(Bitmap b)
	{
		int l = b.Width, t = b.Height, r = -1, m = -1, rim = b.Width / 20; // Windows draws a thin frame at the very edge
		for (int y = rim; y < b.Height - rim; y++)
		{
			for (int x = rim; x < b.Width - rim; x++)
			{
				if (b.GetPixel(x, y).A > 40)
				{
					l = Math.Min(l, x);
					r = Math.Max(r, x);
					t = Math.Min(t, y);
					m = Math.Max(m, y);
				}
			}
		}
		int side = Math.Max(r - l, m - t) + 1;
		if (r < 0 || side >= b.Width * 0.6)
		{
			return new Bitmap(b);
		}
		int left = Math.Clamp((l + r + 1 - side) / 2, 0, b.Width - side), top = Math.Clamp((t + m + 1 - side) / 2, 0, b.Height - side);
		return b.Clone(new Rectangle(left, top, side, side), b.PixelFormat);
	}

	public static string SaveIcon(string exe, string mediaDir, string mediaHost, string name)
	{
		try
		{
			string dest = Path.Combine(mediaDir, name + ".png");
			if (!File.Exists(dest) || File.GetLastWriteTimeUtc(dest) < File.GetLastWriteTimeUtc(exe) || File.GetLastWriteTimeUtc(dest) < Trimmed)
			{
				using Bitmap bmp = Get(exe, 256, 5, alpha: true);
				if (bmp == null)
				{
					return "";
				}
				using Bitmap tight = Trim(bmp);
				tight.Save(dest, ImageFormat.Png);
			}
			return $"https://{mediaHost}/{name}.png";
		}
		catch
		{
			return "";
		}
	}

	/// <summary>The small picture Explorer shows for a file (a video's frame, a photo made small), as a PNG; null when it has none.</summary>
	public static byte[]? Small(string file, int size)
	{
		try
		{
			using Bitmap? bmp = Get(file, size, ThumbnailOnly | BiggerSizeOk, alpha: file.EndsWith(".png", StringComparison.OrdinalIgnoreCase) || file.EndsWith(".webp", StringComparison.OrdinalIgnoreCase) || file.EndsWith(".gif", StringComparison.OrdinalIgnoreCase));
			if (bmp == null) return null;
			using var to = new MemoryStream();
			bmp.Save(to, ImageFormat.Png);
			return to.ToArray();
		}
		catch { return null; }
	}

	public static bool SaveThumbnail(string file, string dest, int size = 480)
	{
		try
		{
			using Bitmap bmp = Get(file, size, 9, alpha: false);
			if (bmp == null)
			{
				return false;
			}
			bmp.Save(dest, ImageFormat.Jpeg);
			return true;
		}
		catch
		{
			return false;
		}
	}
}
