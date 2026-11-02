@echo off
title Demo - Context that Remembers
cd /d "d:\Projects\Live translation\.private\team-repo"

set PYTHONIOENCODING=utf-8
set OPENBLAS_NUM_THREADS=1

start "Ollama" /min "C:\Users\Huy\AppData\Local\Programs\Ollama\ollama.exe" serve
timeout /t 2 /nobreak >nul

start "Gateway" /min "C:\Users\Huy\AppData\Local\Programs\Python\Python311\python.exe" -m src.localai --no-external
timeout /t 2 /nobreak >nul

start "Streamlit" "C:\Users\Huy\AppData\Local\Programs\Python\Python311\python.exe" -m streamlit run src/app.py --server.port 8501 --browser.gatherUsageStats false
timeout /t 2 /nobreak >nul

start http://localhost:8501
