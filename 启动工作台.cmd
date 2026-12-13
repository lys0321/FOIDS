@echo off
cd /d "%~dp0"
echo Open http://127.0.0.1:8765/ in your browser. Press Ctrl+C to stop.
python -X utf8 server.py --open
if errorlevel 1 pause
