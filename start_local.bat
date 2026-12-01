@echo off
setlocal
cd /d "%~dp0"
echo Starting STAR FORTUNE on http://localhost:8000
where py >nul 2>nul
if %errorlevel%==0 goto use_py
where python >nul 2>nul
if %errorlevel%==0 goto use_python
echo Python was not found. Install Python or use VS Code Live Server.
pause
exit /b 1

:use_py
start "STAR FORTUNE" cmd /c "timeout /t 2 /nobreak ^>nul ^& start http://localhost:8000"
py -m http.server 8000
pause
exit /b

:use_python
start "STAR FORTUNE" cmd /c "timeout /t 2 /nobreak ^>nul ^& start http://localhost:8000"
python -m http.server 8000
pause
