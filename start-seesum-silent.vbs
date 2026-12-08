Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")

root = fso.GetParentFolderName(WScript.ScriptFullName)
command = "cmd /c cd /d " & Chr(34) & root & Chr(34) & " && node scripts\start-server.cjs"

shell.Run command, 0, False
