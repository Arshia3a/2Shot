@echo off
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" call Install.cmd
if not exist "dist\studio.js" call Build.cmd
".venv\Scripts\python.exe" launch.py --open
if errorlevel 1 pause
