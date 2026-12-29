@echo off
cd /d "%~dp0"
call npm ci --no-audit --no-fund
if errorlevel 1 exit /b 1
uv venv --python 3.11 .venv
if errorlevel 1 exit /b 1
uv pip install -r requirements.txt
if errorlevel 1 exit /b 1
call Build.cmd

