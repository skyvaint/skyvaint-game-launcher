using System.Runtime.InteropServices;
using System.Text.Json.Nodes;

namespace Skyvaint;

/// <summary>
/// The numbers in the profile panel and the widgets (read from <see cref="Sampler"/>), and the Windows volume (read and
/// set through the Core Audio API, the same control as the taskbar volume slider).
/// </summary>
static class SystemStats
{
    /// <summary>The numbers, from the one sampler (see <see cref="Sampler"/>), in the shape version 3's callers know:
    /// cpu, ramTotal, ramUsed, drives, volume, muted, and since version 4 gpus, gpu, net and the network speeds.</summary>
    public static JsonObject Read() => Sampler.ToJson(Sampler.Latest);

    // ---------- Windows volume (Core Audio) ----------

    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
    class MMDeviceEnumerator { }

    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDeviceEnumerator
    {
        int NotImpl1();
        [PreserveSig] int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice device);
    }

    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDevice
    {
        [PreserveSig] int Activate(ref Guid iid, int clsCtx, IntPtr activationParams, [MarshalAs(UnmanagedType.IUnknown)] out object endpoint);
    }

    [ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioEndpointVolume
    {
        int RegisterControlChangeNotify(IntPtr notify);
        int UnregisterControlChangeNotify(IntPtr notify);
        int GetChannelCount(out uint count);
        int SetMasterVolumeLevel(float level, ref Guid context);
        int SetMasterVolumeLevelScalar(float level, ref Guid context);
        int GetMasterVolumeLevel(out float level);
        int GetMasterVolumeLevelScalar(out float level);
        int SetChannelVolumeLevel(uint channel, float level, ref Guid context);
        int SetChannelVolumeLevelScalar(uint channel, float level, ref Guid context);
        int GetChannelVolumeLevel(uint channel, out float level);
        int GetChannelVolumeLevelScalar(uint channel, out float level);
        int SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, ref Guid context);
        int GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);
    }

    public static class Volume
    {
        static IAudioEndpointVolume Endpoint()
        {
            var enumerator = (IMMDeviceEnumerator)AudioCom.Enumerator();
            Marshal.ThrowExceptionForHR(enumerator.GetDefaultAudioEndpoint(0 /* render */, 1 /* multimedia */, out var device));
            var iid = typeof(IAudioEndpointVolume).GUID;
            Marshal.ThrowExceptionForHR(device.Activate(ref iid, 0x17 /* CLSCTX_ALL */, IntPtr.Zero, out var endpoint));
            return (IAudioEndpointVolume)endpoint;
        }

        public static (float level, bool muted) Get()
        {
            var ep = Endpoint();
            ep.GetMasterVolumeLevelScalar(out var level);
            ep.GetMute(out var muted);
            return (level, muted);
        }

        public static void Set(float level)
        {
            var ep = Endpoint();
            var ctx = Guid.Empty;
            ep.SetMasterVolumeLevelScalar(Math.Clamp(level, 0f, 1f), ref ctx);
            if (level > 0) ep.SetMute(false, ref ctx);
        }

        public static void Mute(bool on)
        {
            var ctx = Guid.Empty;
            Endpoint().SetMute(on, ref ctx);
        }
    }
}
