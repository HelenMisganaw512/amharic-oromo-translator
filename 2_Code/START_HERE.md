# Amharic <-> Afaan Oromo Translator: how to run the project

Needs Windows, Python 3.12 (command `py`), Node.js, about 6 GB free disk space and 4 GB free RAM.

## 1. Get the model (2.5 GB, not inside this zip)
Download these 5 files from the shared Drive folder (checkpoint-800) and put them in
`model\nllb_exp_b2_best`:
config.json, generation_config.json, model.safetensors, tokenizer.json, tokenizer_config.json
(Do not use the other files in that folder, and do not use any older model folder.)

## 2. One-time setup (needs internet, a few minutes)
Double-click `setup_once.bat`. Wait until it says "Setup finished".

## 3. Run
Double-click `start_demo.bat`. Two windows open; the browser opens the website after about 30 seconds.
The green pill "Model ready" means it works. Translation takes about 10-13 seconds per long sentence.

## What to check
- Translate the example sentences and compare with the human reference.
- Paste Oromo text while Amharic is selected: a notice offers to switch direction.
- Open the "Results & limitations" tab: numbers must match the report.

## Files
backend/ (FastAPI server, metrics.json = every number the site shows), frontend/ (React site),
docs/ (report and slides). Training was done in Google Colab (notebook not included here).
