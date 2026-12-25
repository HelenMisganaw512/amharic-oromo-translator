@echo off
cd /d %~dp0
echo Creating Python environment...
py -m venv .venv
call .venv\Scripts\activate
py -m pip install --upgrade pip
py -m pip install torch --index-url https://download.pytorch.org/whl/cpu
py -m pip install -r backend\requirements.txt
cd frontend
call npm install
echo.
echo Setup finished. Next: put the 5 model files in model\nllb_exp_b2_best, then run start_demo.bat
pause
