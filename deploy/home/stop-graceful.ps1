# Sends Ctrl+C to the console that the process -ProcessId is attached to (Windows). Used by Stop-Graceful in lib.ps1: uvicorn
# treats it as a normal shutdown and runs the app's shutdown code (the API writes its in-memory security counters). ASCII only.
# It runs in its own throwaway process because attaching to another console detaches this one.
param([Parameter(Mandatory = $true)][int]$ProcessId)
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class LpConsole {
  [DllImport("kernel32.dll", SetLastError = true)] public static extern bool FreeConsole();
  [DllImport("kernel32.dll", SetLastError = true)] public static extern bool AttachConsole(uint pid);
  [DllImport("kernel32.dll", SetLastError = true)] public static extern bool SetConsoleCtrlHandler(IntPtr handler, bool add);
  [DllImport("kernel32.dll", SetLastError = true)] public static extern bool GenerateConsoleCtrlEvent(uint ctrlEvent, uint group);
}
'@
[void][LpConsole]::FreeConsole()
if (-not [LpConsole]::AttachConsole([uint32]$ProcessId)) { exit 2 }
[void][LpConsole]::SetConsoleCtrlHandler([IntPtr]::Zero, $true)   # this helper ignores the Ctrl+C it sends
[void][LpConsole]::GenerateConsoleCtrlEvent(0, 0)                 # CTRL_C_EVENT to every process on that console
Start-Sleep -Milliseconds 500
[void][LpConsole]::FreeConsole()
exit 0
