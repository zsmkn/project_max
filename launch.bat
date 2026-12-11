@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo [CAF-26M] 正在啟動本機模組工作坊啟動器...
where node >nul 2>nul
if %errorlevel% neq 0 (
  echo ❌ 找不到 Node.js，請先安裝 Node.js 22 以上版本：https://nodejs.org/
  pause
  exit /b 1
)
node cli\launcher.mjs
pause
