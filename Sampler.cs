using System.Net.NetworkInformation;
using System.Runtime.InteropServices;
using System.Text.Json.Nodes;

namespace Skyvaint;

/// <summary>
/// The one place that measures the PC. It reads once a second, on its own thread, while anything shows the numbers
/// (a widget, a bar, the page, the stats panel), and stops a few seconds after the last one looked. Everything on
/// screen reads <see cref="Latest"/>, so two widgets can never reset each other's reading again, which is what made
/// the old numbers wrong.
///
/// How each number is made (the same way Task Manager makes it):
///  - Processor: busy time over total time since the previous sample, all cores together.
///  - Graphics: per card. For each engine of a card, the use of every process on it is added up; the card's figure
///    is its busiest engine. Two cards are never added together.
///  - Memory: total minus available, over total.
///  - Disk: 100 minus idle time, per drive, asked of the drive itself. Each drive is read on its own in the background:
///    an empty card reader can take ten seconds to say it is empty, and nothing else may wait for that.
///  - Network: only the adapter that carries the default route, in bytes and bits per second.
/// A figure that cannot be measured is left out (null), never made up: the screen shows a dash.
/// </summary>
static class Sampler
{
    public sealed record Card(string Name, string Luid, double? Busy, double? VramUsed, double VramTotal, bool Integrated);
    public sealed record Drive(string Name, string Label, long Total, long Free, double? Busy);
    public sealed record Snapshot(
        DateTime At, double? Cpu, ulong RamTotal, ulong RamUsed, IReadOnlyList<Drive> Drives, IReadOnlyList<Card> Cards,
        string? NetName, double? NetIn, double? NetOut, float? Volume, bool? Muted)
    {
        /// <summary>The card doing the most work right now, for places that show one figure.</summary>
        public Card? BusiestCard => Cards.Where(c => c.Busy != null).OrderByDescending(c => c.Busy).FirstOrDefault() ?? Cards.FirstOrDefault();
    }

    static readonly object gate = new();
    static Snapshot? latest;
    static DateTime wantedAt = DateTime.MinValue;
    static Thread? thread;

    /// <summary>The newest reading. Asking keeps the sampler running for five more seconds; the first ask after a
    /// pause measures on the spot.</summary>
    public static Snapshot Latest
    {
        get
        {
            lock (gate)
            {
                wantedAt = DateTime.UtcNow;
                if (thread == null)
                {
                    thread = new Thread(Loop) { IsBackground = true, Name = "Sampler", Priority = ThreadPriority.BelowNormal };
                    thread.Start();
                }
                if (latest == null || DateTime.UtcNow - latest.At > TimeSpan.FromSeconds(2.5)) latest = Measure();
                return latest;
            }
        }
    }

    static void Loop()
    {
        while (true)
        {
            Thread.Sleep(1000 - DateTime.UtcNow.Millisecond % 1000 + 5);
            lock (gate)
            {
                if (DateTime.UtcNow - wantedAt > TimeSpan.FromSeconds(5))
                {
                    // Nobody is looking: let go of the counters and end the thread.
                    Pdh.Close();
                    Disks.Forget();
                    thread = null;
                    return;
                }
                try { latest = Measure(); } catch (Exception ex) { StartupGuard.Log("Sampler", ex); }
            }
        }
    }

    // ---------- processor and memory ----------

    [StructLayout(LayoutKind.Sequential)] struct FILETIME { public uint Low, High; public ulong Value => ((ulong)High << 32) | Low; }
    [DllImport("kernel32.dll")] static extern bool GetSystemTimes(out FILETIME idle, out FILETIME kernel, out FILETIME user);

    [StructLayout(LayoutKind.Sequential)]
    struct MEMORYSTATUSEX { public uint Length, MemoryLoad; public ulong TotalPhys, AvailPhys, TotalPageFile, AvailPageFile, TotalVirtual, AvailVirtual, AvailExtendedVirtual; }
    [DllImport("kernel32.dll")] static extern bool GlobalMemoryStatusEx(ref MEMORYSTATUSEX status);

    static ulong lastIdle, lastTotal;

    static double? Cpu()
    {
        if (!GetSystemTimes(out var idle, out var kernel, out var user)) return null;
        ulong total = kernel.Value + user.Value; // kernel time includes idle time
        ulong dTotal = total - lastTotal, dIdle = idle.Value - lastIdle;
        bool first = lastTotal == 0;
        lastTotal = total;
        lastIdle = idle.Value;
        if (first || dTotal == 0) return null;
        return Math.Clamp(100.0 * (dTotal - dIdle) / dTotal, 0, 100);
    }

    // ---------- everything ----------

    static Snapshot Measure()
    {
        var cpu = Cpu();
        var mem = new MEMORYSTATUSEX { Length = (uint)Marshal.SizeOf<MEMORYSTATUSEX>() };
        ulong ramTotal = 0, ramUsed = 0;
        if (GlobalMemoryStatusEx(ref mem)) { ramTotal = mem.TotalPhys; ramUsed = mem.TotalPhys - mem.AvailPhys; }

        Pdh.Collect();
        var drives = Disks.Read();

        var cards = new List<Card>();
        var busy = Pdh.GpuBusy();
        var vram = Pdh.GpuMemory();
        // A laptop can list the same card twice (once for each way the screen is wired): the one Windows keeps
        // counters for is the real one, so a name is shown once.
        foreach (var group in Adapters().GroupBy(a => a.Name))
        {
            var list = group.ToList();
            var real = list.Where(a => busy.ContainsKey(a.Luid) || vram.ContainsKey(a.Luid)).ToList();
            foreach (var a in (real.Count > 0 ? real : list).Take(1))
                cards.Add(new Card(a.Name, a.Luid, busy.TryGetValue(a.Luid, out var g) ? g : (busy.Count > 0 ? 0 : null),
                    vram.TryGetValue(a.Luid, out var v) ? v : null, a.Dedicated, a.Integrated));
        }

        var (netName, netIn, netOut) = Network();
        float? volume = null; bool? muted = null;
        try { var (lv, mu) = PcAudio.Master(); volume = lv; muted = mu; } catch { }
        return new Snapshot(DateTime.UtcNow, cpu, ramTotal, ramUsed, drives, cards, netName, netIn, netOut, volume, muted);
    }

    /// <summary>The reading as JSON, in the shape the widgets and the page know (older keys kept).</summary>
    public static JsonObject ToJson(Snapshot s)
    {
        var o = new JsonObject
        {
            ["cpu"] = s.Cpu is { } c ? Math.Round(c, 1) : null,
            ["ramTotal"] = s.RamTotal,
            ["ramUsed"] = s.RamUsed,
            ["drives"] = new JsonArray(s.Drives.Select(d => (JsonNode)new JsonObject
            {
                ["name"] = d.Name, ["label"] = d.Label, ["total"] = d.Total, ["free"] = d.Free, ["busy"] = d.Busy is { } b ? Math.Round(b, 1) : null,
            }).ToArray()),
            ["gpus"] = new JsonArray(s.Cards.Select(g => (JsonNode)new JsonObject
            {
                ["name"] = g.Name, ["busy"] = g.Busy is { } b ? Math.Round(b, 1) : null, ["vramUsed"] = g.VramUsed, ["vramTotal"] = g.VramTotal, ["integrated"] = g.Integrated,
            }).ToArray()),
            ["net"] = s.NetName,
            ["netIn"] = s.NetIn is { } i ? Math.Round(i) : null,
            ["netOut"] = s.NetOut is { } u ? Math.Round(u) : null,
            ["netInBits"] = s.NetIn is { } i2 ? Math.Round(i2 * 8) : null,
            ["netOutBits"] = s.NetOut is { } u2 ? Math.Round(u2 * 8) : null,
        };
        var card = s.BusiestCard;
        o["gpu"] = card?.Busy is { } gb ? Math.Round(gb, 1) : null;
        o["gpuName"] = card?.Name;
        if (s.Volume is { } vol) o["volume"] = Math.Round(vol * 100);
        if (s.Muted is { } m) o["muted"] = m;
        return o;
    }

    // ---------- graphics cards ----------

    sealed record Adapter(string Name, string Luid, double Dedicated, bool Integrated);
    static List<Adapter>? adapters;
    static DateTime adaptersAt;

    [ComImport, Guid("770aae78-f26f-4dba-a829-253c83d1b387"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IDXGIFactory1
    {
        void SetPrivateData(); void SetPrivateDataInterface(); void GetPrivateData(); void GetParent();
        void EnumAdapters(); void MakeWindowAssociation(); void GetWindowAssociation(); void CreateSwapChain(); void CreateSoftwareAdapter();
        [PreserveSig] int EnumAdapters1(uint index, out IDXGIAdapter1 adapter);
    }

    [ComImport, Guid("29038f61-3839-4626-91fd-086879011a05"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IDXGIAdapter1
    {
        void SetPrivateData(); void SetPrivateDataInterface(); void GetPrivateData(); void GetParent();
        void EnumOutputs(); void GetDesc(); void CheckInterfaceSupport();
        [PreserveSig] int GetDesc1(out DXGI_ADAPTER_DESC1 desc);
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct DXGI_ADAPTER_DESC1
    {
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string Description;
        public uint VendorId, DeviceId, SubSysId, Revision;
        public nuint DedicatedVideoMemory, DedicatedSystemMemory, SharedSystemMemory;
        public uint LuidLow; public int LuidHigh;
        public uint Flags;
    }

    [DllImport("dxgi.dll")] static extern int CreateDXGIFactory1(ref Guid riid, [MarshalAs(UnmanagedType.Interface)] out IDXGIFactory1 factory);

    /// <summary>The real graphics cards (no software renderer), named as their drivers name them. Read again every
    /// minute, so a card that comes or goes (an external one) shows up.</summary>
    static List<Adapter> Adapters()
    {
        if (adapters != null && DateTime.UtcNow - adaptersAt < TimeSpan.FromMinutes(1)) return adapters;
        var list = new List<Adapter>();
        try
        {
            var iid = typeof(IDXGIFactory1).GUID;
            if (CreateDXGIFactory1(ref iid, out var factory) == 0)
            {
                try
                {
                    for (uint i = 0; factory.EnumAdapters1(i, out var a) == 0; i++)
                    {
                        try
                        {
                            if (a.GetDesc1(out var d) != 0 || (d.Flags & 2) != 0) continue; // 2: software adapter
                            if (d.VendorId == 0x1414) continue; // Microsoft Basic Render
                            var luid = $"0x{(uint)d.LuidHigh:X8}_0x{d.LuidLow:X8}";
                            if (list.Any(x => x.Luid == luid)) continue;
                            // A card with little memory of its own shares the PC's: integrated graphics.
                            bool integrated = (double)d.DedicatedVideoMemory < 1.5 * 1024 * 1024 * 1024 && d.SharedSystemMemory > d.DedicatedVideoMemory;
                            list.Add(new Adapter(d.Description.Trim(), luid, d.DedicatedVideoMemory, integrated));
                        }
                        finally { Marshal.ReleaseComObject(a); }
                    }
                }
                finally { Marshal.ReleaseComObject(factory); }
            }
        }
        catch (Exception ex) { StartupGuard.Log("Graphics cards", ex); }
        adapters = list;
        adaptersAt = DateTime.UtcNow;
        return list;
    }

    // ---------- drives ----------

    static class Disks
    {
        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        struct DISK_PERFORMANCE
        {
            public long BytesRead, BytesWritten, ReadTime, WriteTime, IdleTime; public uint ReadCount, WriteCount, QueueDepth, SplitCount; public long QueryTime;
            public uint StorageDeviceNumber; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 8)] public string StorageManagerName;
        }
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern Microsoft.Win32.SafeHandles.SafeFileHandle CreateFile(string name, uint access, uint share, IntPtr security, uint how, uint flags, IntPtr template);
        [DllImport("kernel32.dll", SetLastError = true)] static extern bool DeviceIoControl(Microsoft.Win32.SafeHandles.SafeFileHandle h, uint code, IntPtr input, int inSize, out DISK_PERFORMANCE output, int outSize, out int returned, IntPtr overlapped);
        const uint IOCTL_DISK_PERFORMANCE = 0x70020;

        sealed class Slot { public Task<Drive?> Asked = null!; public Drive? Last; public DateTime At; public long Idle, Query; }
        static readonly Dictionary<string, Slot> slots = new(StringComparer.OrdinalIgnoreCase);

        /// <summary>The drives as last read. A drive that has not answered yet is simply not in the list. Called with the
        /// sampler's gate held, so only one caller at a time.</summary>
        public static IReadOnlyList<Drive> Read()
        {
            var now = DateTime.UtcNow; bool first = slots.Count == 0; var here = new List<string>();
            foreach (var d in DriveInfo.GetDrives())
            {
                // The kind is known without asking the device; whether there is anything in it is not.
                if (d.DriveType is not (DriveType.Fixed or DriveType.Removable)) continue;
                var letter = d.Name.TrimEnd('\\'); here.Add(letter);
                if (!slots.TryGetValue(letter, out var slot)) { slots[letter] = slot = new Slot { At = now }; slot.Asked = Task.Run(() => Ask(letter, slot)); continue; }
                if (!slot.Asked.IsCompleted) continue;
                slot.Last = slot.Asked.Status == TaskStatus.RanToCompletion ? slot.Asked.Result : null;
                // An empty slot is asked again only now and then.
                if (now - slot.At > TimeSpan.FromSeconds(slot.Last == null ? 45 : 0.8)) { slot.At = now; slot.Asked = Task.Run(() => Ask(letter, slot)); }
            }
            foreach (var gone in slots.Keys.Where(k => !here.Contains(k)).ToList()) slots.Remove(gone);
            // The very first time, a moment for the drives that answer at once.
            if (first)
            {
                Task.WaitAll(slots.Values.Select(x => (Task)x.Asked).ToArray(), 150);
                foreach (var slot in slots.Values) if (slot.Asked.Status == TaskStatus.RanToCompletion) slot.Last = slot.Asked.Result;
            }
            return here.Select(k => slots[k].Last).OfType<Drive>().ToList();
        }

        /// <summary>Nobody is looking any more: the next reading of activity starts afresh.</summary>
        public static void Forget() { foreach (var slot in slots.Values) slot.Query = 0; }

        static Drive? Ask(string letter, Slot slot)
        {
            try
            {
                var d = new DriveInfo(letter); if (!d.IsReady) return null;
                return new Drive(letter, d.VolumeLabel, d.TotalSize, d.AvailableFreeSpace, Busy(letter, slot));
            }
            catch { return null; }
        }

        // Asking needs no rights and reads nothing from the disk.
        static double? Busy(string letter, Slot slot)
        {
            using var h = CreateFile(@"\\.\" + letter, 0, 3 /* share read, write */, IntPtr.Zero, 3 /* existing */, 0, IntPtr.Zero);
            if (h.IsInvalid || !DeviceIoControl(h, IOCTL_DISK_PERFORMANCE, IntPtr.Zero, 0, out var p, Marshal.SizeOf<DISK_PERFORMANCE>(), out _, IntPtr.Zero)) return null;
            long query = p.QueryTime - slot.Query, idle = p.IdleTime - slot.Idle; bool known = slot.Query != 0 && query > 0;
            slot.Query = p.QueryTime; slot.Idle = p.IdleTime;
            return known ? Math.Clamp(100 - 100.0 * idle / query, 0, 100) : null;
        }
    }

    // ---------- network ----------

    [DllImport("iphlpapi.dll")] static extern int GetBestInterface(uint destAddr, out uint bestIfIndex);

    static NetworkInterface? nic;
    static int nicIndex = -1;
    static DateTime nicAt;
    static long lastIn = -1, lastOut = -1;
    static DateTime lastNetAt;
    /// <summary>Bytes through the default-route adapter since Windows started (Rainmeter's cumulative measures).</summary>
    public static long NetInTotal => Math.Max(0, lastIn);
    public static long NetOutTotal => Math.Max(0, lastOut);

    /// <summary>Speed of the adapter Windows would send to the internet through. Nothing is sent to find it out.</summary>
    static (string? name, double? down, double? up) Network()
    {
        try
        {
            if (nic == null || DateTime.UtcNow - nicAt > TimeSpan.FromSeconds(10))
            {
                nicAt = DateTime.UtcNow;
                // 8.8.8.8 reads the same in either byte order; only the routing table is asked.
                int index = GetBestInterface(0x08080808, out var best) == 0 ? (int)best : -1;
                if (index != nicIndex || nic == null)
                {
                    nicIndex = index;
                    nic = index < 0 ? null : NetworkInterface.GetAllNetworkInterfaces().FirstOrDefault(n =>
                    {
                        try { return n.GetIPProperties().GetIPv4Properties()?.Index == index; } catch { return false; }
                    });
                    lastIn = lastOut = -1;
                }
            }
            if (nic == null) return (null, null, null);
            var st = nic.GetIPStatistics();
            long rx = st.BytesReceived, tx = st.BytesSent;
            var now = DateTime.UtcNow;
            double? down = null, up = null;
            if (lastIn >= 0)
            {
                double secs = Math.Max(0.2, (now - lastNetAt).TotalSeconds);
                down = Math.Max(0, (rx - lastIn) / secs);
                up = Math.Max(0, (tx - lastOut) / secs);
            }
            lastIn = rx; lastOut = tx; lastNetAt = now;
            return (nic.Name, down, up);
        }
        catch { nic = null; return (null, null, null); }
    }

    // ---------- Windows' performance counters ----------

    static class Pdh
    {
        [DllImport("pdh.dll", CharSet = CharSet.Unicode)] static extern int PdhOpenQuery(string? source, IntPtr user, out IntPtr query);
        [DllImport("pdh.dll", CharSet = CharSet.Unicode)] static extern int PdhAddEnglishCounter(IntPtr query, string path, IntPtr user, out IntPtr counter);
        [DllImport("pdh.dll")] static extern int PdhCollectQueryData(IntPtr query);
        [DllImport("pdh.dll")] static extern int PdhCloseQuery(IntPtr query);
        [DllImport("pdh.dll", CharSet = CharSet.Unicode)] static extern int PdhGetFormattedCounterArray(IntPtr counter, uint format, ref uint bytes, out uint count, IntPtr buffer);

        const uint PDH_FMT_DOUBLE = 0x200, PDH_FMT_NOCAP100 = 0x8000;
        const int PDH_MORE_DATA = unchecked((int)0x800007D2);

        static IntPtr query, engine, gpuMem;
        static int collected;

        static void Open()
        {
            if (query != IntPtr.Zero) return;
            if (PdhOpenQuery(null, IntPtr.Zero, out query) != 0) { query = IntPtr.Zero; return; }
            PdhAddEnglishCounter(query, @"\GPU Engine(*)\Utilization Percentage", IntPtr.Zero, out engine);
            PdhAddEnglishCounter(query, @"\GPU Adapter Memory(*)\Dedicated Usage", IntPtr.Zero, out gpuMem);
            collected = 0;
        }

        public static void Collect()
        {
            Open();
            if (query != IntPtr.Zero && PdhCollectQueryData(query) == 0) collected++;
        }

        /// <summary>Rates need two readings; until then nothing is reported.</summary>
        static bool Ready => query != IntPtr.Zero && collected >= 2;

        public static void Close()
        {
            if (query != IntPtr.Zero) PdhCloseQuery(query);
            query = engine = gpuMem = IntPtr.Zero;
            collected = 0;
        }

        static List<(string name, double value)> Values(IntPtr counter)
        {
            var list = new List<(string, double)>();
            if (counter == IntPtr.Zero) return list;
            uint bytes = 0;
            if (PdhGetFormattedCounterArray(counter, PDH_FMT_DOUBLE | PDH_FMT_NOCAP100, ref bytes, out _, IntPtr.Zero) != PDH_MORE_DATA || bytes == 0) return list;
            var buf = Marshal.AllocHGlobal((int)bytes);
            try
            {
                if (PdhGetFormattedCounterArray(counter, PDH_FMT_DOUBLE | PDH_FMT_NOCAP100, ref bytes, out uint n, buf) != 0) return list;
                // Each item: a name pointer, then PDH_FMT_COUNTERVALUE { uint status; (pad) double value }.
                int size = IntPtr.Size + 16;
                for (int i = 0; i < n; i++)
                {
                    IntPtr at = buf + i * size;
                    uint status = (uint)Marshal.ReadInt32(at + IntPtr.Size);
                    if (status is not (0 or 1)) continue;
                    var name = Marshal.PtrToStringUni(Marshal.ReadIntPtr(at)) ?? "";
                    list.Add((name, BitConverter.Int64BitsToDouble(Marshal.ReadInt64(at + IntPtr.Size + 8))));
                }
            }
            finally { Marshal.FreeHGlobal(buf); }
            return list;
        }

        static string? LuidOf(string instance)
        {
            int i = instance.IndexOf("luid_", StringComparison.OrdinalIgnoreCase);
            if (i < 0 || instance.Length < i + 5 + 21) return null;
            return instance.Substring(i + 5, 21).ToUpperInvariant().Replace("0X", "0x");
        }

        /// <summary>Per card: for each engine the processes are added up, then the busiest engine is the figure.</summary>
        public static Dictionary<string, double> GpuBusy()
        {
            var result = new Dictionary<string, double>();
            if (!Ready) return result;
            var perEngine = new Dictionary<(string luid, string eng), double>();
            foreach (var (name, value) in Values(engine))
            {
                var luid = LuidOf(name);
                int e = name.IndexOf("_phys_", StringComparison.OrdinalIgnoreCase);
                int t = name.IndexOf("_engtype_", StringComparison.OrdinalIgnoreCase);
                if (luid == null || e < 0 || t < e) continue;
                var key = (luid, name[e..t]); // "_phys_0_eng_3": one engine of one card
                perEngine[key] = perEngine.GetValueOrDefault(key) + value;
            }
            foreach (var ((luid, _), sum) in perEngine)
                result[luid] = Math.Max(result.GetValueOrDefault(luid), Math.Clamp(sum, 0, 100));
            return result;
        }

        public static Dictionary<string, double> GpuMemory()
        {
            var result = new Dictionary<string, double>();
            if (query == IntPtr.Zero || collected < 1) return result;
            foreach (var (name, value) in Values(gpuMem))
                if (LuidOf(name) is { } luid) result[luid] = result.GetValueOrDefault(luid) + value;
            return result;
        }
    }

    // ---------- memory of Skyvaint's own processes ----------

    public sealed record Proc(int Pid, int Parent, string Name, long PrivateWorkingSet);

    [DllImport("ntdll.dll")] static extern int NtQuerySystemInformation(int infoClass, IntPtr buffer, int length, out int needed);

    /// <summary>Every process with its private working set: the "Memory" column of Task Manager. One call to Windows
    /// for all of them.</summary>
    public static List<Proc> Processes()
    {
        var list = new List<Proc>();
        if (IntPtr.Size != 8) return list;
        int size = 1 << 20;
        for (int tries = 0; tries < 6; tries++)
        {
            var buf = Marshal.AllocHGlobal(size);
            try
            {
                int status = NtQuerySystemInformation(5 /* SystemProcessInformation */, buf, size, out int needed);
                if (status == unchecked((int)0xC0000004)) { size = Math.Max(size * 2, needed + (1 << 16)); continue; }
                if (status != 0) return list;
                int offset = 0;
                while (true)
                {
                    IntPtr at = buf + offset;
                    long privateWs = Marshal.ReadInt64(at + 8);
                    ushort nameBytes = (ushort)Marshal.ReadInt16(at + 56);
                    IntPtr namePtr = Marshal.ReadIntPtr(at + 64);
                    int pid = (int)Marshal.ReadInt64(at + 80);
                    int parent = (int)Marshal.ReadInt64(at + 88);
                    string name = namePtr != IntPtr.Zero && nameBytes > 0 ? Marshal.PtrToStringUni(namePtr, nameBytes / 2) : "";
                    list.Add(new Proc(pid, parent, name, privateWs));
                    int next = Marshal.ReadInt32(at);
                    if (next == 0) break;
                    offset += next;
                }
                return list;
            }
            finally { Marshal.FreeHGlobal(buf); }
        }
        return list;
    }

    /// <summary>This program and every browser engine process below it, however deep. Games and programs it
    /// started are not counted.</summary>
    public static List<Proc> Own()
    {
        var all = Processes();
        var me = Environment.ProcessId;
        var byParent = all.GroupBy(p => p.Parent).ToDictionary(g => g.Key, g => g.ToList());
        var found = all.Where(p => p.Pid == me).ToList();
        var todo = new Queue<int>([me]);
        var seen = new HashSet<int> { me };
        while (todo.Count > 0)
        {
            int at = todo.Dequeue();
            if (!byParent.TryGetValue(at, out var kids)) continue;
            foreach (var k in kids)
            {
                if (!seen.Add(k.Pid) || !k.Name.Equals("msedgewebview2.exe", StringComparison.OrdinalIgnoreCase)) continue;
                found.Add(k);
                todo.Enqueue(k.Pid);
            }
        }
        return found;
    }
}
