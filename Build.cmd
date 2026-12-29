@echo off
cd /d "%~dp0"
call node_modules\.bin\tsc.cmd --noEmit
if errorlevel 1 exit /b 1
call node_modules\.bin\esbuild.cmd ui\app.tsx --bundle --minify --outfile=dist\studio.js
if errorlevel 1 exit /b 1
copy /Y ui\studio.css dist\studio.css >nul

