"""Amharic <-> Afaan Oromo translation API (fine-tuned NLLB-200-distilled-600M, Experiment B2).

Run from this folder:
    py -m uvicorn app:app --host 127.0.0.1 --port 8000
"""
import json
import os
import re
import time
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

BASE_DIR = Path(__file__).parent
MODEL_DIR = os.getenv("MODEL_DIR", r"E:\ML\nllb_exp_b2_best")
METRICS_FILE = BASE_DIR / "metrics.json"

# Same decoding settings that were used to score the test set (no extra penalties).
NUM_BEAMS = 4
MAX_NEW_TOKENS = 128
BATCH_SIZE = 4

# CPU translation is slow, so keep inputs short enough for a live demo.
MAX_CHARS = 1500
MAX_SENTENCES = 12
MIN_SCRIPT_SHARE = 0.70

MODEL_LABEL = "NLLB-200-distilled-600M fine-tuned on HornMT (Experiment B2)"

ETHIOPIC = re.compile(r"[\u1200-\u137F]")
LATIN = re.compile(r"[A-Za-z]")
SENTENCE_END = re.compile(r"(?<=[.!?\u1362\u1367])\s+")  # . ! ? ። ፧

LANG_NAME = {"amh_Ethi": "Amharic", "gaz_Latn": "Afaan Oromo"}

state = {"tokenizer": None, "model": None, "error": None, "device": "cpu"}


def load_model():
    """Load the tokenizer and model once. Imports are inside so the API starts fast."""
    import torch
    from transformers import AutoModelForSeq2SeqLM, AutoTokenizer
    from transformers.utils import logging as hf_logging

    hf_logging.set_verbosity_error()
    if not os.path.isdir(MODEL_DIR):
        raise FileNotFoundError(f"Model folder not found: {MODEL_DIR}")
    tokenizer = AutoTokenizer.from_pretrained(MODEL_DIR)
    model = AutoModelForSeq2SeqLM.from_pretrained(MODEL_DIR).eval()
    model.config.use_cache = True
    state.update(tokenizer=tokenizer, model=model, error=None,
                 device="cuda" if torch.cuda.is_available() else "cpu")
    if state["device"] == "cuda":
        state["model"] = model.to("cuda")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    try:
        load_model()
        print("Model loaded.")
    except Exception as exc:  # keep the API alive so /health can explain the problem
        state["error"] = str(exc)
        print(f"WARNING: model not loaded: {exc}")
    yield


app = FastAPI(title="Amharic <-> Afaan Oromo MT API", version="2.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173",
                   "http://localhost:4173", "http://127.0.0.1:4173"],
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


class TranslateRequest(BaseModel):
    text: str
    source_lang: Literal["amh_Ethi", "gaz_Latn"]
    target_lang: Literal["amh_Ethi", "gaz_Latn"]


class TranslateResponse(BaseModel):
    translation: str
    source_lang: str
    target_lang: str
    sentences: int
    seconds: float
    device: str
    model: str
    warnings: list[str] = []


def script_share(text: str, lang: str) -> float:
    """Share of letters written in the script that `lang` should use."""
    eth = len(ETHIOPIC.findall(text))
    lat = len(LATIN.findall(text))
    total = eth + lat
    if total == 0:
        return 0.0
    return (eth if lang == "amh_Ethi" else lat) / total


def split_paragraphs(text: str) -> list[list[str]]:
    """Keep line breaks: returns a list of paragraphs, each a list of sentences."""
    paragraphs = []
    for line in text.replace("\r\n", "\n").split("\n"):
        line = " ".join(line.split())
        if line:
            paragraphs.append([s for s in SENTENCE_END.split(line) if s.strip()])
    return paragraphs


def translate_batch(sentences: list[str], src: str, tgt: str) -> list[str]:
    import torch

    tokenizer, model = state["tokenizer"], state["model"]
    tokenizer.src_lang = src
    forced = tokenizer.convert_tokens_to_ids(tgt)
    results: list[str] = []
    for i in range(0, len(sentences), BATCH_SIZE):
        chunk = sentences[i:i + BATCH_SIZE]
        enc = tokenizer(chunk, return_tensors="pt", padding=True,
                        truncation=True, max_length=128)
        if state["device"] == "cuda":
            enc = enc.to("cuda")
        with torch.no_grad():
            out = model.generate(**enc, forced_bos_token_id=forced,
                                 num_beams=NUM_BEAMS, max_new_tokens=MAX_NEW_TOKENS,
                                 use_cache=True)
        results += tokenizer.batch_decode(out, skip_special_tokens=True)
    return results


@app.get("/health")
def health():
    return {
        "status": "ok" if state["model"] is not None else "model_not_loaded",
        "model_loaded": state["model"] is not None,
        "device": state["device"],
        "model_dir": MODEL_DIR,
        "error": state["error"],
        "limits": {"max_chars": MAX_CHARS, "max_sentences": MAX_SENTENCES},
    }


@app.get("/metrics")
def metrics():
    """Single source of truth for every number shown on the website."""
    with open(METRICS_FILE, encoding="utf-8") as f:
        return json.load(f)


@app.post("/translate", response_model=TranslateResponse)
def translate(req: TranslateRequest):
    if state["model"] is None:
        raise HTTPException(503, f"The translation model is not loaded. {state['error'] or ''}".strip())
    if req.source_lang == req.target_lang:
        raise HTTPException(400, "Source and target language must be different.")

    text = req.text.strip()
    if not text:
        raise HTTPException(400, "Please enter some text.")
    if len(text) > MAX_CHARS:
        raise HTTPException(413, f"Text is too long ({len(text)} characters). The limit is {MAX_CHARS}.")

    # Boundary check: the text must really be in the selected source language's script.
    if script_share(text, req.source_lang) < MIN_SCRIPT_SHARE:
        raise HTTPException(
            422,
            f"This text does not look like {LANG_NAME[req.source_lang]}. "
            f"Check the language you selected, or switch the direction.",
        )

    paragraphs = split_paragraphs(text)
    flat = [s for p in paragraphs for s in p]
    if len(flat) > MAX_SENTENCES:
        raise HTTPException(413, f"Too many sentences ({len(flat)}). The limit is {MAX_SENTENCES}.")

    start = time.time()
    try:
        translated = translate_batch(flat, req.source_lang, req.target_lang)
    except Exception as exc:
        raise HTTPException(500, f"Translation failed: {exc}") from exc
    seconds = round(time.time() - start, 1)

    # Rebuild the original paragraph structure.
    it = iter(translated)
    lines = [" ".join(next(it) for _ in p) for p in paragraphs]
    output = "\n".join(lines)

    warnings = []
    if script_share(output, req.target_lang) < MIN_SCRIPT_SHARE:
        warnings.append(
            f"The output contains characters that are not normal {LANG_NAME[req.target_lang]} script. "
            "Treat this translation as unreliable."
        )

    return TranslateResponse(
        translation=output, source_lang=req.source_lang, target_lang=req.target_lang,
        sentences=len(flat), seconds=seconds, device=state["device"],
        model=MODEL_LABEL, warnings=warnings,
    )
