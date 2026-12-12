$ErrorActionPreference = 'Stop'
Add-Type @'
using System.Runtime.InteropServices;

public static class ChandelierMouse {
    [DllImport("user32.dll")]
    private static extern short GetAsyncKeyState(int button);

    public static bool IsPressed() {
        // Left, right, middle and the two X buttons (the sign bit means held).
        return GetAsyncKeyState(0x01) < 0 || GetAsyncKeyState(0x02) < 0 ||
               GetAsyncKeyState(0x04) < 0 || GetAsyncKeyState(0x05) < 0 ||
               GetAsyncKeyState(0x06) < 0;
    }
}
'@

while ($null -ne [Console]::ReadLine()) {
    [Console]::WriteLine([int][ChandelierMouse]::IsPressed())
}
