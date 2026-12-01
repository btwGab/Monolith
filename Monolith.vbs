' Monolith Portable Launcher (Windows)
' Zero hardcoded paths - double-click anywhere after cloning from GitHub!
Option Explicit

Dim fso, shell, scriptDir, launchScript, cmd
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")

scriptDir = fso.GetParentFolderName(WScript.ScriptFullName)
launchScript = fso.BuildPath(scriptDir, "launch.pyw")

shell.CurrentDirectory = scriptDir

' Prefer pythonw.exe, fallback to pyw.exe (Windows Python Launcher)
On Error Resume Next
shell.Run "pythonw """ & launchScript & """", 0, False
If Err.Number <> 0 Then
    Err.Clear
    shell.Run "pyw """ & launchScript & """", 0, False
    If Err.Number <> 0 Then
        MsgBox "Python 3 não encontrado no PATH." & vbCrLf & "Instale o Python 3 (python.org) para executar o Monolith.", vbCritical, "Monolith"
    End If
End If
On Error GoTo 0
