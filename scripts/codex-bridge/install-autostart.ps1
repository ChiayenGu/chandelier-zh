# Install or remove the per-user Windows Startup shortcut for this checkout's bridge.
param([switch]$Uninstall)
$ErrorActionPreference = 'Stop'
$startup = [Environment]::GetFolderPath('Startup')
$shortcutPath = Join-Path $startup 'Chandelier Codex Bridge.lnk'
if ($Uninstall) {
    if (Test-Path -LiteralPath $shortcutPath) { Remove-Item -LiteralPath $shortcutPath }
    Write-Output 'Chandelier Codex bridge autostart is off.'
    exit 0
}

$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../..')).Path
$entry = Join-Path $root 'dist/index.js'
$bridge = Join-Path $root 'dist/codex-bridge.js'
if (!(Test-Path -LiteralPath $entry) -or !(Test-Path -LiteralPath $bridge)) { throw 'Run npm run build before installing autostart.' }
$launcher = Join-Path $PSScriptRoot 'start-hidden.vbs'
$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($shortcutPath)
$shortcut.TargetPath = Join-Path $env:SystemRoot 'System32/wscript.exe'
$shortcut.Arguments = '"' + $launcher + '"'
$shortcut.WorkingDirectory = $root
$shortcut.WindowStyle = 7
$shortcut.Description = 'Start the Chandelier Codex bridge at sign-in'
$shortcut.Save()
Write-Output "Chandelier Codex bridge autostart points to $launcher"
