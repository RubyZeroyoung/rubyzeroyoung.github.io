@echo off
setlocal
cd /d "%~dp0"

set "BLOG_POWERSHELL=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"
if not exist "%BLOG_POWERSHELL%" (
  echo [ERROR] Windows PowerShell was not found.
  echo Please use Windows 10 or Windows 11.
  pause
  exit /b 1
)

"%BLOG_POWERSHELL%" -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\start-admin.ps1"
if errorlevel 1 (
  echo.
  echo Startup failed. Read the message above, then press any key to close.
  pause >nul
  exit /b 1
)

endlocal
