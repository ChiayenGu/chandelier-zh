$ErrorActionPreference = 'Stop'
Add-Type @'
using System;
using System.Runtime.InteropServices;
using System.Text;

public static class ChandelierInput {
    private delegate bool WindowCallback(IntPtr window, IntPtr data);

    [DllImport("user32.dll")]
    private static extern short GetAsyncKeyState(int button);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string className, string title);

    [DllImport("user32.dll")]
    private static extern uint GetWindowThreadProcessId(IntPtr window, IntPtr processId);

    [DllImport("user32.dll")]
    private static extern bool EnumThreadWindows(uint thread, WindowCallback callback, IntPtr data);

    [DllImport("user32.dll")]
    private static extern bool IsWindowVisible(IntPtr window);

    [DllImport("user32.dll")]
    private static extern bool IsWindowEnabled(IntPtr window);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetClassName(IntPtr window, StringBuilder className, int maxCount);

    private static bool IsPressed() {
        // Left, right, middle and the two X buttons (the sign bit means held).
        return GetAsyncKeyState(0x01) < 0 || GetAsyncKeyState(0x02) < 0 ||
               GetAsyncKeyState(0x04) < 0 || GetAsyncKeyState(0x05) < 0 ||
               GetAsyncKeyState(0x06) < 0;
    }

    public static bool ShouldDeferSnapshot() {
        if (IsPressed()) return true;

        var main = IntPtr.Zero;
        while ((main = FindWindowEx(IntPtr.Zero, main, "illustrator", null)) != IntPtr.Zero) {
            if (IsWindowVisible(main) && !IsWindowEnabled(main)) return true;

            // Illustrator's color picker is an ownerless Win32 dialog on its UI thread.
            // It remains open during the preview even when all mouse buttons are up.
            bool dialogOpen = false;
            var className = new StringBuilder(32);
            EnumThreadWindows(GetWindowThreadProcessId(main, IntPtr.Zero), (window, data) => {
                if (!IsWindowVisible(window)) return true;
                dialogOpen = GetClassName(window, className, className.Capacity) > 0 &&
                             className.ToString() == "#32770";
                return !dialogOpen;
            }, IntPtr.Zero);
            if (dialogOpen) return true;
        }
        return false;
    }
}
'@

while ($null -ne [Console]::ReadLine()) {
    [Console]::WriteLine([int][ChandelierInput]::ShouldDeferSnapshot())
}
