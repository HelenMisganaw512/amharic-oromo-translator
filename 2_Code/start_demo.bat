@echo off
start "Backend (model)" cmd /k "%~dp0start_backend.bat"
echo Waiting 25 seconds for the model to load...
timeout /t 25 >nul
start "Website" cmd /k "%~dp0start_frontend.bat"
timeout /t 6 >nul
start http://127.0.0.1:5173
