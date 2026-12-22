using System.Runtime.InteropServices;

namespace Skyvaint;

/// <summary>"Hear yourself": what the microphone hears, played straight back to you. It lives in the shell, so it goes on while
/// the page sleeps and while you play. Nothing is kept, written or sent anywhere: each piece of sound is a few hundredths of
/// a second old when it is played, and gone after that. It never starts by itself.</summary>
internal static class HearMe
{
    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IEnumerator
    {
        [PreserveSig] int EnumAudioEndpoints(int flow, int state, out IntPtr devices);
        [PreserveSig] int GetDefaultAudioEndpoint(int flow, int role, out IDevice device);
        [PreserveSig] int GetDevice([MarshalAs(UnmanagedType.LPWStr)] string id, out IDevice device);
    }
    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IDevice
    {
        [PreserveSig] int Activate(ref Guid iid, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o);
        [PreserveSig] int OpenPropertyStore(int access, out IntPtr store);
        [PreserveSig] int GetId([MarshalAs(UnmanagedType.LPWStr)] out string id);
    }
    [ComImport, Guid("1CB9AD4C-DBFA-4C32-B178-C2F568A703B2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IClient
    {
        [PreserveSig] int Initialize(int mode, uint flags, long buffer, long period, ref Format format, IntPtr session);
        [PreserveSig] int GetBufferSize(out uint frames);
        [PreserveSig] int GetStreamLatency(out long latency);
        [PreserveSig] int GetCurrentPadding(out uint frames);
        [PreserveSig] int IsFormatSupported(int mode, IntPtr format, out IntPtr closest);
        [PreserveSig] int GetMixFormat(out IntPtr format);
        [PreserveSig] int GetDevicePeriod(out long usual, out long least);
        [PreserveSig] int Start();
        [PreserveSig] int Stop();
        [PreserveSig] int Reset();
        [PreserveSig] int SetEventHandle(IntPtr handle);
        [PreserveSig] int GetService(ref Guid iid, [MarshalAs(UnmanagedType.IUnknown)] out object o);
    }
    [ComImport, Guid("C8ADBD64-E71E-48A0-A4DE-185C395CD317"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface ICapture
    {
        [PreserveSig] int GetBuffer(out IntPtr data, out uint frames, out uint flags, IntPtr position, IntPtr time);
        [PreserveSig] int ReleaseBuffer(uint frames);
        [PreserveSig] int GetNextPacketSize(out uint frames);
    }
    [ComImport, Guid("F294ACFC-3146-4483-A7BF-ADDCA7C260E2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IRender
    {
        [PreserveSig] int GetBuffer(uint frames, out IntPtr data);
        [PreserveSig] int ReleaseBuffer(uint frames, uint flags);
    }
    [StructLayout(LayoutKind.Sequential, Pack = 2)]
    struct Format { public ushort Tag, Channels; public uint Rate, Bytes; public ushort Block, Bits, Extra; }

    const int Rate = 48000;
    const uint Convert = 0x80000000 | 0x08000000, OnEvent = 0x40000, Loopback = 0x20000;
    static readonly object gate = new();
    static CancellationTokenSource? stop;
    static volatile float level = 1f;

    public static bool On { get; private set; }
    /// <summary>Why it is silent, in plain words; empty while it works.</summary>
    public static string Error { get; private set; } = "";
    public static string Mic { get; private set; } = "";
    public static float Level { get => level; set => level = Math.Clamp(value, 0f, 2f); }

    /// <param name="mic">The microphone's own id, or empty for the one Windows uses.</param>
    public static void Start(string mic, bool fromOutput = false)
    {
        lock (gate)
        {
            stop?.Cancel();
            var cts = stop = new CancellationTokenSource();
            On = true; Error = ""; Mic = mic;
            var t = new Thread(() => Run(mic, fromOutput, cts.Token)) { IsBackground = true, Priority = ThreadPriority.AboveNormal, Name = "Hear yourself" };
            t.SetApartmentState(ApartmentState.MTA);
            t.Start();
        }
    }
    public static void Stop() { lock (gate) { stop?.Cancel(); stop = null; On = false; Error = ""; } }

    static void Run(string mic, bool fromOutput, CancellationToken end)
    {
        // A headset that is unplugged, or another one chosen in Windows, only means: open it again.
        while (!end.IsCancellationRequested)
        {
            try { Error = ""; Pass(mic, fromOutput, end); }
            catch (Exception ex) { if (!end.IsCancellationRequested) Error = ex.Message; }
            end.WaitHandle.WaitOne(Error == "" ? 100 : 1500);
        }
    }

    static void Check(int hr, string what)
    {
        if (hr >= 0) return;
        throw new Exception(unchecked((uint)hr) switch
        {
            0x80070005 => "Windows does not let programs use the microphone. Allow it in Windows' Settings, Privacy, Microphone.",
            0x80070490 => what + " is not connected.",
            0x8889000A => what + " is being used by one program alone.",
            0x88890004 => what + " was disconnected.",
            _ => $"{what} did not answer (0x{hr:X8}).",
        });
    }

    static string IdOf(IEnumerator all, int flow) => all.GetDefaultAudioEndpoint(flow, 0, out var d) >= 0 && d.GetId(out var id) >= 0 ? id : "";

    static void Pass(string mic, bool fromOutput, CancellationToken end)
    {
        var all = (IEnumerator)AudioCom.Enumerator();
        IDevice from, to;
        Check(all.GetDefaultAudioEndpoint(0, 0, out to), "Your headphones or speakers");
        if (fromOutput) from = to;
        else if (mic != "") Check(all.GetDevice(mic, out from), "That microphone");
        else Check(all.GetDefaultAudioEndpoint(1, 0, out from), "A microphone");
        string wasOut = IdOf(all, 0), wasIn = IdOf(all, 1);

        var f = new Format { Tag = 3, Channels = 2, Rate = Rate, Bits = 32, Block = 8, Bytes = Rate * 8 };
        var iid = typeof(IClient).GUID;
        Check(from.Activate(ref iid, 0x17, IntPtr.Zero, out var a), "The microphone");
        Check(to.Activate(ref iid, 0x17, IntPtr.Zero, out var b), "Your headphones or speakers");
        IClient mc = (IClient)a, sc = (IClient)b;
        using var ready = new AutoResetEvent(false);
        try
        {
            Check(mc.Initialize(0, Convert | OnEvent | (fromOutput ? Loopback : 0), 400000, 0, ref f, IntPtr.Zero), "The microphone");
            Check(sc.Initialize(0, Convert, 600000, 0, ref f, IntPtr.Zero), "Your headphones or speakers");
            Check(mc.SetEventHandle(ready.SafeWaitHandle.DangerousGetHandle()), "The microphone");
            iid = typeof(ICapture).GUID; Check(mc.GetService(ref iid, out a), "The microphone");
            iid = typeof(IRender).GUID; Check(sc.GetService(ref iid, out b), "Your headphones or speakers");
            var cap = (ICapture)a; var ren = (IRender)b;
            Check(sc.GetBufferSize(out uint room), "Your headphones or speakers");
            var piece = new float[Rate * 2];
            Check(mc.Start(), "The microphone"); Check(sc.Start(), "Your headphones or speakers");
            long looked = Environment.TickCount64;
            while (!end.IsCancellationRequested)
            {
                ready.WaitOne(100);
                Check(cap.GetNextPacketSize(out uint n), "The microphone");
                while (n > 0)
                {
                    Check(cap.GetBuffer(out var data, out uint frames, out uint flags, IntPtr.Zero, IntPtr.Zero), "The microphone");
                    int count = (int)Math.Min(frames, Rate) * 2;
                    if ((flags & 2) != 0 || data == IntPtr.Zero) Array.Clear(piece, 0, count); else Marshal.Copy(data, piece, 0, count);
                    cap.ReleaseBuffer(frames);
                    Check(sc.GetCurrentPadding(out uint waiting), "Your headphones or speakers");
                    // Never let it fall behind: what does not fit is left out, so you hear yourself at once and not later and later.
                    int fit = (int)Math.Max(0, Math.Min((long)frames, Math.Min(room, Rate / 25) - (long)waiting)); // at most 40 thousandths of a second waiting
                    if (fit > 0)
                    {
                        float g = level;
                        for (int i = 0; i < fit * 2; i++) piece[i] = Math.Clamp(piece[i] * g, -1f, 1f);
                        Check(ren.GetBuffer((uint)fit, out var into), "Your headphones or speakers");
                        Marshal.Copy(piece, 0, into, fit * 2);
                        Check(ren.ReleaseBuffer((uint)fit, 0), "Your headphones or speakers");
                    }
                    Passed += fit;
                    Check(cap.GetNextPacketSize(out n), "The microphone");
                }
                if (Environment.TickCount64 - looked > 2000)
                {
                    looked = Environment.TickCount64;
                    if (IdOf(all, 0) != wasOut || (mic == "" && IdOf(all, 1) != wasIn)) return;
                }
            }
        }
        finally
        {
            try { mc.Stop(); sc.Stop(); } catch { }
            Marshal.FinalReleaseComObject(mc); Marshal.FinalReleaseComObject(sc);
        }
    }
    internal static long Passed;
}
