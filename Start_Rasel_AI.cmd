@echo off
setlocal
python "%~dp0serve.py" --open
if errorlevel 1 pause
