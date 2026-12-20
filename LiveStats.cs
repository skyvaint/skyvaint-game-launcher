namespace Skyvaint;

/// <summary>
/// GPU use, video memory, disk activity and network speed for the stats panel. Since version 4 it only passes on
/// what <see cref="Sampler"/> measured: one reading for everything on screen. Graphics is the busiest card (never two
/// cards added together), disk the busiest drive, and network the adapter that carries the default route.
/// </summary>
static class LiveStats
{
    public record Snapshot(double Gpu, double VramUsed, double VramTotal, double Disk, double NetIn, double NetOut, string GpuName = "");

    public static Snapshot? Sample()
    {
        try
        {
            var s = Sampler.Latest;
            var card = s.BusiestCard;
            double disk = s.Drives.Where(d => d.Busy != null).Select(d => d.Busy!.Value).DefaultIfEmpty(0).Max();
            return new Snapshot(card?.Busy ?? 0, card?.VramUsed ?? 0, card?.VramTotal ?? 0, disk, s.NetIn ?? 0, s.NetOut ?? 0, card?.Name ?? "");
        }
        catch { return null; }
    }

    /// <summary>Kept for the callers of version 3. The sampler stops by itself once nobody looks.</summary>
    public static void Close() { }
}
