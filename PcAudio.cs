using System.Runtime.InteropServices;
using System.Text.Json.Nodes;

namespace Skyvaint;

/// <summary>
/// The PC's own sound, through Windows Core Audio: the same controls as the taskbar's volume and the Windows mixer.
/// Moving the volume here moves the Windows slider and the other way round, because there is only one volume.
///  - the master volume and mute of the default output (IAudioEndpointVolume);
///  - the output devices, and which one is the default;
///  - the default microphone's level and mute, and the microphones;
///  - how loud the PC is playing right now (IAudioMeterInformation), for the sky;
///  - each program's own volume is in <see cref="NowPlaying.AppVolume"/>.
/// Every level is 0 to 1.
/// </summary>
static class PcAudio
{
    const int Render = 0, Capture = 1, Multimedia = 1, ClsctxAll = 0x17, DeviceActive = 1;

    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumerator { }

    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDeviceEnumerator
    {
        [PreserveSig] int EnumAudioEndpoints(int dataFlow, int stateMask, out IMMDeviceCollection devices);
        [PreserveSig] int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice device);
        [PreserveSig] int GetDevice([MarshalAs(UnmanagedType.LPWStr)] string id, out IMMDevice device);
    }

    [ComImport, Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDeviceCollection
    {
        [PreserveSig] int GetCount(out uint count);
        [PreserveSig] int Item(uint index, out IMMDevice device);
    }

    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDevice
    {
        [PreserveSig] int Activate(ref Guid iid, int clsCtx, IntPtr activationParams, [MarshalAs(UnmanagedType.IUnknown)] out object endpoint);
        [PreserveSig] int OpenPropertyStore(int access, out IPropertyStore store);
        [PreserveSig] int GetId([MarshalAs(UnmanagedType.LPWStr)] out string id);
        [PreserveSig] int GetState(out int state);
    }

    [StructLayout(LayoutKind.Sequential)] struct PropertyKey { public Guid Fmtid; public int Pid; }
    [StructLayout(LayoutKind.Sequential)] struct PropVariant { public ushort Vt; ushort r1, r2, r3; public IntPtr P; IntPtr p2; }

    [ComImport, Guid("886d8eeb-8cf2-4446-8d02-cdba1dbdcf99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IPropertyStore
    {
        [PreserveSig] int GetCount(out uint count);
        [PreserveSig] int GetAt(uint index, out PropertyKey key);
        [PreserveSig] int GetValue(ref PropertyKey key, out PropVariant value);
    }

    [DllImport("ole32.dll")] static extern int PropVariantClear(ref PropVariant pv);

    [ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioEndpointVolume
    {
        [PreserveSig] int RegisterControlChangeNotify(IntPtr notify);
        [PreserveSig] int UnregisterControlChangeNotify(IntPtr notify);
        [PreserveSig] int GetChannelCount(out uint count);
        [PreserveSig] int SetMasterVolumeLevel(float level, ref Guid context);
        [PreserveSig] int SetMasterVolumeLevelScalar(float level, ref Guid context);
        [PreserveSig] int GetMasterVolumeLevel(out float level);
        [PreserveSig] int GetMasterVolumeLevelScalar(out float level);
        [PreserveSig] int SetChannelVolumeLevel(uint channel, float level, ref Guid context);
        [PreserveSig] int SetChannelVolumeLevelScalar(uint channel, float level, ref Guid context);
        [PreserveSig] int GetChannelVolumeLevel(uint channel, out float level);
        [PreserveSig] int GetChannelVolumeLevelScalar(uint channel, out float level);
        [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, ref Guid context);
        [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);
    }

    [ComImport, Guid("C02216F6-8C67-4B5B-9D00-D008E73E0064"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioMeterInformation
    {
        [PreserveSig] int GetPeakValue(out float peak);
    }

    // Windows has no public call for choosing the default device; this is the one its own Sound settings use, and
    // the one every sound switcher uses. Unchanged from Windows 7 to 11.
    [ComImport, Guid("870af99c-171d-4f9e-af0d-e63df40c2bc9")] class PolicyConfigClient { }

    [ComImport, Guid("f8679f50-850a-41cf-9c72-430f290290c8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IPolicyConfig
    {
        void GetMixFormat(); void GetDeviceFormat(); void ResetDeviceFormat(); void SetDeviceFormat();
        void GetProcessingPeriod(); void SetProcessingPeriod(); void GetShareMode(); void SetShareMode();
        void GetPropertyValue(); void SetPropertyValue();
        [PreserveSig] int SetDefaultEndpoint([MarshalAs(UnmanagedType.LPWStr)] string deviceId, int role);
    }

    static readonly PropertyKey FriendlyName = new() { Fmtid = new Guid("a45c254e-df1c-4efd-8020-67d146a850e0"), Pid = 14 };

    static IMMDeviceEnumerator Enumerator() => (IMMDeviceEnumerator)AudioCom.Enumerator();

    static IMMDevice? Default(int flow)
    {
        var e = Enumerator();
        return e.GetDefaultAudioEndpoint(flow, Multimedia, out var d) == 0 ? d : null;
    }

    static T? Activate<T>(IMMDevice? device) where T : class
    {
        if (device == null) return null;
        var iid = typeof(T).GUID;
        return device.Activate(ref iid, ClsctxAll, IntPtr.Zero, out var o) == 0 ? o as T : null;
    }

    static string Id(IMMDevice d) => d.GetId(out var id) == 0 ? id : "";

    static string Name(IMMDevice d)
    {
        try
        {
            if (d.OpenPropertyStore(0, out var store) != 0) return "";
            var key = FriendlyName;
            if (store.GetValue(ref key, out var pv) != 0) return "";
            try { return pv.Vt == 31 /* VT_LPWSTR */ ? Marshal.PtrToStringUni(pv.P) ?? "" : ""; }
            finally { PropVariantClear(ref pv); }
        }
        catch { return ""; }
    }

    // ---------- the output ----------

    /// <summary>The master volume and mute of the default output.</summary>
    public static (float level, bool muted) Master()
    {
        var ep = Activate<IAudioEndpointVolume>(Default(Render)) ?? throw new InvalidOperationException("No sound output");
        ep.GetMasterVolumeLevelScalar(out var level);
        ep.GetMute(out var muted);
        return (level, muted);
    }

    public static void SetLevel(float level, bool capture = false)
    {
        var ep = Activate<IAudioEndpointVolume>(Default(capture ? Capture : Render));
        if (ep == null) return;
        var ctx = Guid.Empty;
        ep.SetMasterVolumeLevelScalar(Math.Clamp(level, 0f, 1f), ref ctx);
        // Moving the volume up on a muted output means you want to hear it, as on the taskbar.
        if (!capture && level > 0) ep.SetMute(false, ref ctx);
    }

    public static void SetMute(bool on, bool capture = false)
    {
        var ep = Activate<IAudioEndpointVolume>(Default(capture ? Capture : Render));
        if (ep == null) return;
        var ctx = Guid.Empty;
        ep.SetMute(on, ref ctx);
    }

    /// <summary>How loud the default output plays right now, 0 to 1. Nothing is recorded: Windows only reports the
    /// peak of what it is sending to the speakers.</summary>
    public static float Peak()
    {
        var meter = Activate<IAudioMeterInformation>(Default(Render));
        return meter != null && meter.GetPeakValue(out var p) == 0 ? Math.Clamp(p, 0f, 1f) : 0f;
    }

    public static List<(string id, string name)> Devices(bool capture)
    {
        var list = new List<(string, string)>();
        if (Enumerator().EnumAudioEndpoints(capture ? Capture : Render, DeviceActive, out var all) != 0) return list;
        all.GetCount(out uint n);
        for (uint i = 0; i < n; i++)
            if (all.Item(i, out var d) == 0) list.Add((Id(d), Name(d)));
        return list.OrderBy(x => x.Item2, StringComparer.CurrentCultureIgnoreCase).ToList();
    }

    public static string DefaultId(bool capture) => Default(capture ? Capture : Render) is { } d ? Id(d) : "";

    /// <summary>Makes a device the default for everything (games, music and calls), as Sound settings does.</summary>
    public static bool SetDefault(string id, bool capture)
    {
        if (string.IsNullOrEmpty(id) || !Devices(capture).Any(d => d.id == id)) return false;
        var policy = (IPolicyConfig)Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("870af99c-171d-4f9e-af0d-e63df40c2bc9"))!)!;
        bool ok = true;
        for (int role = 0; role < 3; role++) ok &= policy.SetDefaultEndpoint(id, role) == 0;
        return ok;
    }

    // ---------- everything at once, for the page ----------

    /// <summary>The page's picture of the PC's sound. <paramref name="apps"/> is read less often: listing the
    /// programs that play is the slow part.</summary>
    public static JsonObject State(JsonArray? apps)
    {
        var o = new JsonObject { ["type"] = "audio" };
        try
        {
            var (level, muted) = Master();
            o["level"] = Math.Round(level, 3);
            o["mute"] = muted;
        }
        catch { o["level"] = null; o["mute"] = null; o["why"] = "No sound output is connected."; }
        o["device"] = DefaultId(false);
        o["outputs"] = new JsonArray(Devices(false).Select(d => (JsonNode)new JsonObject { ["id"] = d.id, ["name"] = d.name }).ToArray());
        var mic = new JsonObject { ["device"] = DefaultId(true) };
        try
        {
            var ep = Activate<IAudioEndpointVolume>(Default(Capture));
            if (ep != null) { ep.GetMasterVolumeLevelScalar(out var l); ep.GetMute(out var m); mic["level"] = Math.Round(l, 3); mic["mute"] = m; }
        }
        catch { }
        mic["devices"] = new JsonArray(Devices(true).Select(d => (JsonNode)new JsonObject { ["id"] = d.id, ["name"] = d.name }).ToArray());
        o["mic"] = mic;
        if (apps != null)
        {
            o["apps"] = apps;
            // Programs are playing, but Windows did not let their volume be read: say so instead of showing nothing.
            if (apps.Count == 0 && NowPlaying.AppVolume.Refused > 0)
                o["appsWhy"] = "Windows on this PC does not let other programs change each program's volume. The Windows mixer still can: Win+Ctrl+V.";
        }
        return o;
    }

    public static JsonArray Apps()
    {
        var list = new JsonArray();
        foreach (var (key, name, level, muted) in NowPlaying.AppVolume.All())
            list.Add(new JsonObject { ["key"] = key, ["name"] = name, ["level"] = Math.Round(level, 3), ["mute"] = muted });
        return list;
    }
}

/// <summary>
/// Windows gives each program one shared audio device enumerator. .NET keeps one wrapper per COM object, typed by the
/// class that made it first, so three different "new MMDeviceEnumerator()" classes (here, in SystemStats and in
/// NowPlaying) made every one but the first fail with a cast error. Made without a class, it casts to any of the
/// interfaces declared for it.
/// </summary>
static class AudioCom
{
    static readonly Type EnumeratorType = Type.GetTypeFromCLSID(new Guid("BCDE0395-E52F-467C-8E3D-C4579291692E"))!;
    public static object Enumerator() => Activator.CreateInstance(EnumeratorType)!;
}
