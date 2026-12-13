@echo off
setlocal EnableExtensions
chcp 65001 >nul
title Mobda3 Studio
cd /d "%~dp0"

echo ============================================
echo   Mobda3 Studio - Local Launcher
echo ============================================
echo.

where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js is not installed.
    echo Please download and install Node.js LTS from: https://nodejs.org
    echo.
    pause
    exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
    echo [ERROR] npm was not found. Please reinstall Node.js LTS.
    echo.
    pause
    exit /b 1
)

if not exist ".env" (
    if exist ".env.example" (
        copy /y ".env.example" ".env" >nul
        echo [INFO] Created .env from .env.example.
        echo [INFO] Open .env to add UNIFIED_API_KEY and OPENAI_BASE_URL if needed.
        echo.
    )
)

set "PORT=3000"
if exist ".env" (
    for /f "usebackq tokens=1,* delims==" %%A in (".env") do (
        if /I "%%A"=="PORT" (
            if not "%%B"=="" set "PORT=%%B"
        )
    )
)
set "PORT=%PORT: =%"

if not exist "node_modules" (
    echo [INFO] Installing dependencies for the first time...
    echo.
    call npm install
    if errorlevel 1 (
        echo.
        echo [ERROR] npm install failed. Check your internet connection and try again.
        pause
        exit /b 1
    )
    echo.
)

echo [INFO] Starting Mobda3 Studio on http://localhost:%PORT%
echo [INFO] Close this window or press Ctrl+C to stop the server.
echo.

start "" /min powershell -NoProfile -WindowStyle Hidden -Command "for ($i=0; $i -lt 45; $i++) { try { $c = New-Object Net.Sockets.TcpClient('127.0.0.1', %PORT%); $c.Close(); Start-Process 'http://localhost:%PORT%'; break } catch { Start-Sleep -Seconds 1 } }"

call npm run dev

if errorlevel 1 (
    echo.
    echo [ERROR] Server stopped with an error.
    pause
    exit /b 1
)

pause
