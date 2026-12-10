' Start the checkout's built bridge without a console window.
Option Explicit
Dim fso, sh, here, root, node, entry
Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")
here = fso.GetParentFolderName(WScript.ScriptFullName)
root = fso.GetAbsolutePathName(fso.BuildPath(here, "..\.."))
entry = fso.BuildPath(root, "dist\index.js")
If Not fso.FileExists(entry) Then WScript.Quit 1
node = sh.ExpandEnvironmentStrings("%LOCALAPPDATA%") & "\Programs\nodejs\node.exe"
If Not fso.FileExists(node) Then node = "node"
sh.CurrentDirectory = root
sh.Run """" & node & """ """ & entry & """ codex-bridge", 0, False
