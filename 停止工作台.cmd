@echo off
cd /d "%~dp0"
chcp 65001 >nul
echo Save all recordings and close capture pages before stopping.
pause
python -X utf8 launcher.py --stop
if errorlevel 1 pause
