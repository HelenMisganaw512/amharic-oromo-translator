@echo off
cd /d %~dp0
call .venv\Scripts\activate
set MODEL_DIR=%~dp0model\nllb_exp_b2_best
cd backend
py -m uvicorn app:app --host 127.0.0.1 --port 8000
pause
