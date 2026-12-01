@echo off
setlocal
set "DIR=%~dp0"
if "%DIR:~-1%"=="\" set "DIR=%DIR:~0,-1%"

powershell -NoProfile -Command ^
  "$pyw = (Get-Command pythonw.exe -ErrorAction SilentlyContinue).Source; " ^
  "if (-not $pyw) { $pyw = (Get-Command pyw.exe -ErrorAction SilentlyContinue).Source }; " ^
  "if (-not $pyw) { Write-Host 'Python 3 nao encontrado no PATH.'; exit 1 }; " ^
  "$sh = New-Object -ComObject WScript.Shell; " ^
  "$lnk = $sh.CreateShortcut('%DIR%\Monolith.lnk'); " ^
  "$lnk.TargetPath = $pyw; " ^
  "$lnk.Arguments = '\"%DIR%\launch.pyw\"'; " ^
  "$lnk.WorkingDirectory = '%DIR%'; " ^
  "$lnk.IconLocation = '%DIR%\assets\monolith.ico'; " ^
  "$lnk.Description = 'Monolith — Biblioteca Portátil de Consoles e Jogos'; " ^
  "$lnk.Save(); " ^
  "Write-Host 'Atalho Monolith.lnk criado com sucesso!'"

pause
