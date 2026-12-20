using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Win32.SafeHandles;

namespace Skyvaint;

/// <summary>
/// A real terminal: PowerShell, Command Prompt, Git Bash or WSL running in a Windows pseudo console (ConPTY, the same
/// thing Windows Terminal uses). What the program writes arrives as text with its colours and cursor moves (VT
/// sequences), which the page draws; what you type is sent back as it is. The last 256 KB of output are kept, so a
/// terminal still shows what happened after the page was closed and opened again.
/// </summary>
sealed class ConPty : IDisposable
{
    [StructLayout(LayoutKind.Sequential)] struct COORD { public short X, Y; }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct STARTUPINFO
    {
        public int cb; public string? lpReserved, lpDesktop, lpTitle;
        public int dwX, dwY, dwXSize, dwYSize, dwXCountChars, dwYCountChars, dwFillAttribute, dwFlags;
        public short wShowWindow, cbReserved2; public IntPtr lpReserved2, hStdInput, hStdOutput, hStdError;
    }

    [StructLayout(LayoutKind.Sequential)] struct STARTUPINFOEX { public STARTUPINFO StartupInfo; public IntPtr lpAttributeList; }
    [StructLayout(LayoutKind.Sequential)] struct PROCESS_INFORMATION { public IntPtr hProcess, hThread; public int dwProcessId, dwThreadId; }

    [DllImport("kernel32.dll", SetLastError = true)] static extern int CreatePseudoConsole(COORD size, SafeFileHandle hInput, SafeFileHandle hOutput, uint flags, out IntPtr phPC);
    [DllImport("kernel32.dll", SetLastError = true)] static extern int ResizePseudoConsole(IntPtr hPC, COORD size);
    [DllImport("kernel32.dll", SetLastError = true)] static extern void ClosePseudoConsole(IntPtr hPC);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool CreatePipe(out SafeFileHandle hReadPipe, out SafeFileHandle hWritePipe, IntPtr lpPipeAttributes, int nSize);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool InitializeProcThreadAttributeList(IntPtr lpAttributeList, int dwAttributeCount, int dwFlags, ref IntPtr lpSize);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool UpdateProcThreadAttribute(IntPtr lpAttributeList, uint dwFlags, IntPtr attribute, IntPtr lpValue, IntPtr cbSize, IntPtr lpPreviousValue, IntPtr lpReturnSize);
    [DllImport("kernel32.dll", SetLastError = true)] static extern void DeleteProcThreadAttributeList(IntPtr lpAttributeList);
    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    static extern bool CreateProcessW(string? lpApplicationName, StringBuilder lpCommandLine, IntPtr lpProcessAttributes, IntPtr lpThreadAttributes, bool bInheritHandles, uint dwCreationFlags, IntPtr lpEnvironment, string? lpCurrentDirectory, ref STARTUPINFOEX lpStartupInfo, out PROCESS_INFORMATION lpProcessInformation);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool CloseHandle(IntPtr h);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool TerminateProcess(IntPtr h, uint code);
    [DllImport("kernel32.dll", SetLastError = true)] static extern uint WaitForSingleObject(IntPtr h, uint ms);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool GetExitCodeProcess(IntPtr h, out uint code);

    const uint EXTENDED_STARTUPINFO_PRESENT = 0x00080000, CREATE_UNICODE_ENVIRONMENT = 0x00000400;
    static readonly IntPtr PROC_THREAD_ATTRIBUTE_PSEUDOCONSOLE = (IntPtr)0x00020016;
    const int Keep = 256 * 1024;

    public string Id { get; }
    public string Name { get; set; }
    public string Shell { get; }
    public bool Exited { get; private set; }
    public int ExitCode { get; private set; }

    /// <summary>Text the program wrote, on a background thread.</summary>
    public event Action<ConPty, string>? Output;
    public event Action<ConPty, int>? Ended;

    IntPtr pc, process, thread;
    SafeFileHandle? inWrite, outRead;
    FileStream? input;
    readonly StringBuilder kept = new();
    readonly object gate = new();

    ConPty(string id, string name, string shell) { Id = id; Name = name; Shell = shell; }

    /// <summary>The shells this PC has, in the order they are offered.</summary>
    public static List<(string id, string name, string command)> Shells()
    {
        var list = new List<(string, string, string)>();
        string sys = Environment.SystemDirectory, pf = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
        var pwsh = new[] { Path.Combine(pf, "PowerShell", "7", "pwsh.exe"), Path.Combine(pf, "PowerShell", "7-preview", "pwsh.exe") }.FirstOrDefault(File.Exists);
        if (pwsh != null) list.Add(("pwsh", "PowerShell 7", $"\"{pwsh}\" -NoLogo"));
        list.Add(("powershell", "Windows PowerShell", $"\"{Path.Combine(sys, "WindowsPowerShell", "v1.0", "powershell.exe")}\" -NoLogo"));
        list.Add(("cmd", "Command Prompt", $"\"{Path.Combine(sys, "cmd.exe")}\""));
        var bash = new[] { Path.Combine(pf, "Git", "bin", "bash.exe"), Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "Git", "bin", "bash.exe") }.FirstOrDefault(File.Exists);
        if (bash != null) list.Add(("bash", "Git Bash", $"\"{bash}\" --login -i"));
        var wsl = Path.Combine(sys, "wsl.exe");
        if (File.Exists(wsl)) list.Add(("wsl", "Linux (WSL)", $"\"{wsl}\""));
        return list;
    }

    public static ConPty Start(string id, string shellId, string folder, string run, int cols, int rows)
    {
        var shells = Shells();
        var shell = shells.FirstOrDefault(s => s.id == shellId);
        if (shell.id == null) shell = shells.First(s => s.id == "powershell");
        var t = new ConPty(id, shell.name, shell.id);
        if (string.IsNullOrWhiteSpace(folder) || !Directory.Exists(folder)) folder = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
        var command = shell.command;
        // A command to run first (a task's preset): given to the shell so it stays open afterwards.
        if (!string.IsNullOrWhiteSpace(run))
            command += shell.id switch
            {
                "cmd" => " /k " + run,
                "pwsh" or "powershell" => " -NoExit -Command " + run,
                "bash" => " -c " + Quote(run + "; exec bash -i"),
                _ => "",
            };
        t.Open(command, folder, cols, rows);
        return t;
    }

    static string Quote(string s) => "\"" + s.Replace("\"", "\\\"") + "\"";

    void Open(string command, string folder, int cols, int rows)
    {
        if (!CreatePipe(out var inRead, out inWrite, IntPtr.Zero, 0)) throw new InvalidOperationException("No pipe for the terminal.");
        if (!CreatePipe(out outRead, out var outWrite, IntPtr.Zero, 0)) throw new InvalidOperationException("No pipe for the terminal.");
        int hr = CreatePseudoConsole(new COORD { X = (short)Math.Clamp(cols, 20, 500), Y = (short)Math.Clamp(rows, 5, 300) }, inRead, outWrite, 0, out pc);
        // The console holds its own copies now.
        inRead.Dispose();
        outWrite.Dispose();
        if (hr != 0) throw new InvalidOperationException("Windows did not make a terminal (" + hr + "). It needs Windows 10 1809 or newer.");

        var size = IntPtr.Zero;
        InitializeProcThreadAttributeList(IntPtr.Zero, 1, 0, ref size);
        var attrs = Marshal.AllocHGlobal(size);
        try
        {
            if (!InitializeProcThreadAttributeList(attrs, 1, 0, ref size)) throw new InvalidOperationException("The terminal could not be prepared.");
            if (!UpdateProcThreadAttribute(attrs, 0, PROC_THREAD_ATTRIBUTE_PSEUDOCONSOLE, pc, (IntPtr)IntPtr.Size, IntPtr.Zero, IntPtr.Zero))
                throw new InvalidOperationException("The terminal could not be prepared.");
            // STARTF_USESTDHANDLES with no handles: the shell must not take over the parent's own console or
            // standard handles, only the pseudo console.
            var si = new STARTUPINFOEX { StartupInfo = new STARTUPINFO { cb = Marshal.SizeOf<STARTUPINFOEX>(), dwFlags = 0x00000100 }, lpAttributeList = attrs };
            if (!CreateProcessW(null, new StringBuilder(command), IntPtr.Zero, IntPtr.Zero, false, EXTENDED_STARTUPINFO_PRESENT | CREATE_UNICODE_ENVIRONMENT, IntPtr.Zero, folder, ref si, out var pi))
                throw new InvalidOperationException("The shell did not start (" + Marshal.GetLastWin32Error() + ").");
            process = pi.hProcess;
            thread = pi.hThread;
        }
        finally
        {
            DeleteProcThreadAttributeList(attrs);
            Marshal.FreeHGlobal(attrs);
        }
        input = new FileStream(inWrite, FileAccess.Write);
        new Thread(ReadLoop) { IsBackground = true, Name = "Terminal " + Id }.Start();
        new Thread(WaitLoop) { IsBackground = true, Name = "Terminal wait " + Id }.Start();
    }

    void ReadLoop()
    {
        var decoder = Encoding.UTF8.GetDecoder(); // keeps a character split over two reads together
        var buf = new byte[16384];
        var chars = new char[16384 + 4];
        try
        {
            using var stream = new FileStream(outRead!, FileAccess.Read);
            int n;
            while ((n = stream.Read(buf, 0, buf.Length)) > 0)
            {
                int c = decoder.GetChars(buf, 0, n, chars, 0);
                var text = new string(chars, 0, c);
                lock (gate)
                {
                    kept.Append(text);
                    if (kept.Length > Keep * 2) kept.Remove(0, kept.Length - Keep);
                }
                Output?.Invoke(this, text);
            }
        }
        catch { }
    }

    void WaitLoop()
    {
        WaitForSingleObject(process, 0xFFFFFFFF);
        GetExitCodeProcess(process, out var code);
        Exited = true;
        ExitCode = (int)code;
        // The console ends the output pipe once it is closed, which ends the read loop.
        try { if (pc != IntPtr.Zero) { ClosePseudoConsole(pc); pc = IntPtr.Zero; } } catch { }
        Ended?.Invoke(this, ExitCode);
    }

    /// <summary>What it wrote so far (the last 256 KB), for a page that opens again.</summary>
    public string Kept() { lock (gate) return kept.Length > Keep ? kept.ToString(kept.Length - Keep, Keep) : kept.ToString(); }

    public void Write(string text)
    {
        if (Exited || input == null) return;
        try { var b = Encoding.UTF8.GetBytes(text); input.Write(b, 0, b.Length); input.Flush(); } catch { }
    }

    public void Resize(int cols, int rows)
    {
        if (pc != IntPtr.Zero) ResizePseudoConsole(pc, new COORD { X = (short)Math.Clamp(cols, 20, 500), Y = (short)Math.Clamp(rows, 5, 300) });
    }

    public void Dispose()
    {
        try { if (!Exited && process != IntPtr.Zero) TerminateProcess(process, 1); } catch { }
        try { if (pc != IntPtr.Zero) { ClosePseudoConsole(pc); pc = IntPtr.Zero; } } catch { }
        try { input?.Dispose(); } catch { }
        if (thread != IntPtr.Zero) { CloseHandle(thread); thread = IntPtr.Zero; }
        // The process handle is kept until the wait loop has read the exit code.
        if (Exited && process != IntPtr.Zero) { CloseHandle(process); process = IntPtr.Zero; }
    }
}
