@echo off
cd /d "%~dp0"
chcp 65001 >nul
python -X utf8 launcher.py ops
if errorlevel 1 pause
