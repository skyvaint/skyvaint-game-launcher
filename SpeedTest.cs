using System.Diagnostics;
using System.Net.Http;

namespace Skyvaint;

/// <summary>How fast this connection is: answer time, down and up, measured against Cloudflare's public speed test. It runs
/// only when its button is pressed, for about twelve seconds, and stops at 200 MB down and 60 MB up.</summary>
static class SpeedTest
{
    const string Host = "https://speed.cloudflare.com/";
    static readonly HttpClient http = new(new SocketsHttpHandler { MaxConnectionsPerServer = 8, AutomaticDecompression = System.Net.DecompressionMethods.None }) { Timeout = TimeSpan.FromSeconds(20) };

    public static bool Running { get; private set; }
    public static string Stage { get; private set; } = "";       // ping, down, up, done, failed
    public static double Part { get; private set; }              // 0 to 1, for the bar
    public static double? Ping { get; private set; }             // milliseconds
    public static double? Down { get; private set; }             // megabits a second
    public static double? Up { get; private set; }

    public static async Task Run()
    {
        if (Running) return;
        Running = true; Ping = Down = Up = null; Part = 0;
        try
        {
            Stage = "ping";
            var times = new List<double>();
            for (int i = 0; i < 6; i++)
            {
                var w = Stopwatch.StartNew();
                using (var r = await http.GetAsync(Host + "__down?bytes=0")) r.EnsureSuccessStatusCode();
                if (i > 0) times.Add(w.Elapsed.TotalMilliseconds); // the first one also makes the connection
                Part = 0.02 * (i + 1);
            }
            times.Sort(); Ping = times[times.Count / 2];
            Stage = "down";
            Down = await Measure(6, 200_000_000, 0.12, 0.6, v => Down = v, async (count, stop) =>
            {
                var buffer = new byte[128 * 1024];
                while (!stop.IsCancellationRequested)
                {
                    using var r = await http.GetAsync(Host + "__down?bytes=25000000", HttpCompletionOption.ResponseHeadersRead, stop);
                    r.EnsureSuccessStatusCode();
                    using var s = await r.Content.ReadAsStreamAsync(stop);
                    for (int n; (n = await s.ReadAsync(buffer, stop)) > 0;) count(n);
                }
            });
            Stage = "up";
            var block = new byte[1_000_000]; Random.Shared.NextBytes(block);
            Up = await Measure(5, 60_000_000, 0.6, 1, v => Up = v, async (count, stop) =>
            {
                while (!stop.IsCancellationRequested)
                {
                    using var body = new ByteArrayContent(block);
                    using var r = await http.PostAsync(Host + "__up", body, stop);
                    r.EnsureSuccessStatusCode();
                    count(block.Length);
                }
            });
            Stage = "done";
        }
        catch (Exception ex) { Stage = "failed"; StartupGuard.Log("Speed test: " + ex.Message); }
        finally { Part = 1; Running = false; }
    }

    /// <summary>Four at once for some seconds. The first second only gets it up to speed and is not counted.</summary>
    static async Task<double> Measure(double seconds, long most, double from, double to, Action<double> tell, Func<Action<int>, CancellationToken, Task> one)
    {
        using var stop = new CancellationTokenSource();
        long all = 0, before = 0; double since = 0; Exception? failed = null;
        var w = Stopwatch.StartNew();
        var work = Enumerable.Range(0, 4).Select(async _ => { try { await one(n => Interlocked.Add(ref all, n), stop.Token); } catch (OperationCanceledException) when (stop.IsCancellationRequested) { } catch (Exception ex) { failed = ex; } }).ToArray();
        double rate = 0;
        while (w.Elapsed.TotalSeconds < seconds && Interlocked.Read(ref all) < most && !work.All(t => t.IsCompleted))
        {
            await Task.Delay(120);
            double t = w.Elapsed.TotalSeconds; long now = Interlocked.Read(ref all);
            if (since == 0 && t >= 1) { since = t; before = now; }
            rate = since > 0 && t > since + 0.2 ? (now - before) * 8 / (t - since) / 1e6 : now * 8 / Math.Max(t, 0.1) / 1e6;
            tell(rate); Part = from + (to - from) * Math.Min(1, t / seconds);
        }
        stop.Cancel();
        await Task.WhenAll(work);
        if (Interlocked.Read(ref all) == 0) throw failed ?? new Exception("no answer");
        return rate;
    }
}
