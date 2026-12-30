"""Study Buddy — AI-Powered Personalized Learning Companion API.

Features:
- Multimodal Gemini Vision tutoring (text + handwritten equations/diagrams)
- Dual pedagogy: Socratic Hint Mode vs Full Step-by-Step Mode
- Local Curriculum RAG grounding (Math, Physics, Chemistry Grades 6-12)
- SymPy symbolic math & stoichiometry verification
- Optional custom LoRA-finetuned model endpoint support (FINETUNED_BASE_URL)
- Honest offline fallback powered by local RAG + SymPy
- SQLite persistence for mastery, adaptive learning paths, badges & leaderboard
"""

from __future__ import annotations

import json
import os
import re
from pathlib import Path
from typing import Any

import requests
from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from google import genai
from google.genai import types
from pydantic import BaseModel

import db
from offline_tutor import build_offline_reply, get_offline_quiz
from rag_engine import rag_engine
from sympy_checker import HAS_SYMPY, verify_query

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")
if not os.getenv("GEMINI_API_KEY"):
    # Convenience fallback if the hackathon repo root holds .env
    root_env = BASE_DIR.parent.parent / ".env"
    if root_env.exists():
        load_dotenv(root_env)

DEFAULT_MODEL = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")
MODEL_CHOICES = [
    {"id": "gemini-3.5-flash-lite", "label": "Gemini 3.5 Flash Lite (Fast • Multimodal)"},
    {"id": "gemini-3.5-flash", "label": "Gemini 3.5 Flash (Deep Reasoning • Multimodal)"},
    {"id": "gemma-4-26b-a4b-it", "label": "Gemma 4 26B (Open-Weights • LoRA Family)"},
]
FINETUNED_BASE_URL = os.getenv("FINETUNED_BASE_URL", "").strip()
FINETUNED_MODEL_NAME = os.getenv("FINETUNED_MODEL_NAME", "study-buddy-gemma-lora").strip()

if FINETUNED_BASE_URL:
    MODEL_CHOICES.append({"id": "finetuned-lora", "label": f"Fine-Tuned ({FINETUNED_MODEL_NAME})"})

db.init_db()

app = FastAPI(title="Study Buddy API", version="2.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


class TutorStructuredReply(BaseModel):
    transcription: str = ""
    detected_subject: str = "Mathematics"
    detected_topic: str = "General"
    reply: str
    real_world: str = ""
    follow_up: str = ""


class QuizQuestion(BaseModel):
    question: str
    options: list[str]
    answer: int
    why: str


class QuizIn(BaseModel):
    topic: str
    subject: str = "Auto"
    grade: int = 8
    language: str = "English"
    level: str = "beginner"
    count: int = 3
    model: str = ""


class QuizResultIn(BaseModel):
    student_id: str = "guest"
    student_name: str = "Student"
    grade: int = 8
    language: str = "English"
    topic: str
    subject: str = "Mathematics"
    score: int
    total: int


class ProfileIn(BaseModel):
    student_id: str = "guest"
    name: str = "Student"
    grade: int = 8
    language: str = "English"


class SyncItem(BaseModel):
    kind: str
    payload: dict[str, Any]


class SyncIn(BaseModel):
    student_id: str = "guest"
    items: list[SyncItem]


def _safe_model(requested: str) -> str:
    allowed = {m["id"] for m in MODEL_CHOICES}
    if requested and requested in allowed:
        return requested
    return DEFAULT_MODEL if DEFAULT_MODEL in allowed else MODEL_CHOICES[0]["id"]


def _call_finetuned_openai_compat(system: str, user_text: str) -> str:
    """Calls any OpenAI-compatible vLLM / Ollama / HF endpoint hosting the LoRA model."""
    url = FINETUNED_BASE_URL.rstrip("/") + "/v1/chat/completions"
    payload = {
        "model": FINETUNED_MODEL_NAME,
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": user_text},
        ],
        "temperature": 0.35,
    }
    resp = requests.post(url, json=payload, timeout=30)
    resp.raise_for_status()
    data = resp.json()
    return data["choices"][0]["message"]["content"]


def _call_gemini(
    contents: Any,
    model_name: str,
    system_instruction: str | None = None,
    response_schema: Any = None,
) -> str:
    if not os.getenv("GEMINI_API_KEY"):
        raise RuntimeError("GEMINI_API_KEY is not configured")
    client = genai.Client()
    cfg_kwargs: dict[str, Any] = {"temperature": 0.4}
    if system_instruction:
        cfg_kwargs["system_instruction"] = system_instruction
    if response_schema is not None:
        cfg_kwargs["response_mime_type"] = "application/json"
        cfg_kwargs["response_schema"] = response_schema
    resp = client.models.generate_content(
        model=model_name,
        contents=contents,
        config=types.GenerateContentConfig(**cfg_kwargs),
    )
    return resp.text or ""


def _parse_json_safe(raw: str) -> dict[str, Any] | list[Any] | None:
    if not raw:
        return None
    cleaned = raw.strip()
    cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
    cleaned = re.sub(r"\s*```$", "", cleaned)
    try:
        return json.loads(cleaned)
    except Exception:
        return None


def _get_level_for_topic(student_id: str, topic: str) -> str:
    profile = db.get_student_profile(student_id)
    low = (topic or "").strip().lower()
    for m in profile.get("mastery", []):
        if m["topic"] == low or low in m["topic"] or m["topic"] in low:
            return m["level"]
    return "beginner"


@app.get("/api/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "gemini_configured": bool(os.getenv("GEMINI_API_KEY")),
        "finetuned_configured": bool(FINETUNED_BASE_URL),
        "sympy_enabled": HAS_SYMPY,
        "default_model": _safe_model(DEFAULT_MODEL),
        "models": MODEL_CHOICES,
        "kb_cards": len(rag_engine.all_cards()),
    }


@app.get("/api/curriculum")
def curriculum(subject: str | None = None) -> dict[str, Any]:
    return {"cards": rag_engine.all_cards(subject)}


@app.post("/api/profile")
def update_profile(body: ProfileIn) -> dict[str, Any]:
    return db.ensure_student(body.student_id, body.name, body.grade, body.language)


@app.get("/api/profile/{student_id}")
def get_profile(student_id: str) -> dict[str, Any]:
    return db.get_student_profile(student_id)


@app.get("/api/leaderboard")
def leaderboard(limit: int = 12) -> dict[str, Any]:
    return {"entries": db.get_leaderboard(limit)}


@app.post("/api/chat")
def chat(
    message: str = Form(""),
    history: str = Form("[]"),
    grade: int = Form(8),
    language: str = Form("English"),
    subject: str = Form("Auto"),
    pedagogy: str = Form("socratic"),
    model: str = Form(""),
    student_id: str = Form("guest"),
    student_name: str = Form("Student"),
    from_lab: str = Form("0"),
    image: UploadFile | None = File(None),
) -> dict[str, Any]:
    user_text = (message or "").strip()
    has_image = image is not None
    if not user_text and not has_image:
        raise HTTPException(400, "Please type a question or upload an image.")

    image_bytes: bytes | None = None
    image_mime: str | None = None
    if image:
        image_bytes = image.file.read(5_000_001)
        image_mime = image.content_type or "image/jpeg"
        if len(image_bytes) > 5_000_000 or not image_mime.startswith("image/"):
            raise HTTPException(400, "Please upload an image under 5 MB.")

    detected_subject = rag_engine.detect_subject(user_text, subject)
    citations = rag_engine.retrieve(user_text, grade=grade, subject=detected_subject, top_k=2)
    verification = verify_query(user_text)
    adaptive_level = _get_level_for_topic(student_id, citations[0]["topic"] if citations else detected_subject)
    selected_model = _safe_model(model)

    rag_block = ""
    if citations:
        rag_lines = [
            f"- [{c['subject']} | {c['topic']}] Formula: {c['formula']} | Summary: {c['summary']}"
            for c in citations
        ]
        rag_block = "\nRelevant curriculum context:\n" + "\n".join(rag_lines)

    verify_block = ""
    if verification:
        verify_block = (
            f"\nVerified symbolic calculation ({verification['engine']}): "
            f"{verification['input']} => {verification['result']}. Ensure your answer matches this."
        )

    pedagogy_rule = (
        "SOCRATIC MODE: Guide like a warm teacher! Give a clear concept intuition and ONLY the first step or hint, "
        "then invite the student to attempt the next step. If they ask for the full solution or say they are stuck twice, "
        "provide the complete step-by-step derivation cleanly."
        if pedagogy == "socratic"
        else "STEP-BY-STEP MODE: Provide a clear, complete, numbered step-by-step solution, conceptual breakdown, "
        "units check, and final answer."
    )

    system_prompt = (
        f"You are Study Buddy, an encouraging Mathematics, Physics, and Chemistry tutor for a Grade {grade} "
        f"school student at the '{adaptive_level}' mastery level. "
        f"Always reply in {language} (keep mathematical symbols and chemical formulas standard). "
        f"{pedagogy_rule} "
        "If an image is attached, FIRST transcribe every handwritten equation, diagram label, or question text accurately "
        "into the `transcription` field, then explain/solve gently pointing out any mistake if present. "
        "Write clean readable plain math using Unicode symbols (x², √, ÷, ×, →, Δ, θ, H₂O) — avoid raw LaTeX backslashes. "
        "Stay focused on school science & math learning."
        f"{rag_block}{verify_block}"
    )

    result: dict[str, Any] | None = None

    # Route 1: Custom Fine-Tuned LoRA endpoint (text-only)
    if selected_model == "finetuned-lora" and FINETUNED_BASE_URL and not has_image:
        try:
            raw_text = _call_finetuned_openai_compat(system_prompt, user_text)
            result = {
                "reply": raw_text,
                "transcription": "",
                "subject": detected_subject,
                "topic": citations[0]["topic"] if citations else detected_subject,
                "real_world": citations[0]["real_world"] if citations else "",
                "follow_up": "Want to try a similar practice question?",
                "provider": "finetuned-lora",
                "model_used": FINETUNED_MODEL_NAME,
            }
        except Exception as exc:
            print(f"[finetuned-lora fallback] {exc}")

    # Route 2: Live Gemini Vision / Text with structured output
    if result is None and os.getenv("GEMINI_API_KEY"):
        model_to_use = "gemini-3.5-flash-lite" if selected_model == "finetuned-lora" else selected_model
        # Gemma models work best with plain text instruction rather than strict JSON schema
        use_schema = model_to_use.startswith("gemini-")
        try:
            hist_items = json.loads(history or "[]")
            if not isinstance(hist_items, list):
                hist_items = []
        except Exception:
            hist_items = []

        turns: list[types.Content] = []
        for t in hist_items[-10:]:
            role = t.get("role", "user")
            if role not in ("user", "model"):
                role = "user"
            txt = str(t.get("text", "")).strip()
            if txt:
                turns.append(types.Content(role=role, parts=[types.Part.from_text(text=txt)]))

        parts: list[types.Part] = [
            types.Part.from_text(
                text=user_text
                or "Please transcribe what is written or drawn in this image and tutor me through it."
            )
        ]
        if image_bytes and image_mime:
            parts.append(types.Part.from_bytes(data=image_bytes, mime_type=image_mime))
        turns.append(types.Content(role="user", parts=parts))

        try:
            raw = _call_gemini(
                turns,
                model_name=model_to_use,
                system_instruction=system_prompt,
                response_schema=TutorStructuredReply if use_schema else None,
            )
            parsed = _parse_json_safe(raw) if use_schema else None
            if isinstance(parsed, dict) and parsed.get("reply"):
                result = {
                    "reply": str(parsed.get("reply", "")).strip(),
                    "transcription": str(parsed.get("transcription", "")).strip(),
                    "subject": parsed.get("detected_subject")
                    if parsed.get("detected_subject") in ("Mathematics", "Physics", "Chemistry")
                    else detected_subject,
                    "topic": str(parsed.get("detected_topic") or (citations[0]["topic"] if citations else detected_subject)),
                    "real_world": str(parsed.get("real_world") or (citations[0]["real_world"] if citations else "")),
                    "follow_up": str(parsed.get("follow_up") or ""),
                    "provider": "gemini",
                    "model_used": model_to_use,
                }
            else:
                result = {
                    "reply": raw.strip(),
                    "transcription": "",
                    "subject": detected_subject,
                    "topic": citations[0]["topic"] if citations else detected_subject,
                    "real_world": citations[0]["real_world"] if citations else "",
                    "follow_up": "",
                    "provider": "gemini" if model_to_use.startswith("gemini-") else "gemma",
                    "model_used": model_to_use,
                }
        except Exception as exc:
            print(f"[Gemini API error] {exc}")

    # Route 3: Honest offline fallback
    if result is None:
        result = build_offline_reply(user_text, grade, detected_subject, pedagogy, has_image=has_image)

    # Check if verification should run on OCR transcription from an image!
    if has_image and not verification and result.get("transcription"):
        verification = verify_query(result["transcription"])

    activity = db.record_chat_activity(
        student_id=student_id,
        name=student_name,
        grade=grade,
        language=language,
        subject=result["subject"],
        user_msg=user_text or "(image problem)",
        reply_msg=result["reply"],
        has_image=has_image,
        from_lab=from_lab == "1",
        provider=result["provider"],
    )

    result["citations"] = citations
    result["verification"] = verification
    result["adaptive_level"] = adaptive_level
    result["xp_gained"] = activity["xp_gained"]
    result["new_badges"] = activity["new_badges"]
    result["profile"] = db.get_student_profile(student_id)
    return result


@app.post("/api/quiz")
def quiz(q: QuizIn) -> dict[str, Any]:
    count = max(3, min(5, q.count))
    detected_subject = rag_engine.detect_subject(q.topic, q.subject)
    selected_model = _safe_model(q.model)
    model_to_use = selected_model if selected_model.startswith("gemini-") else "gemini-3.5-flash-lite"

    if os.getenv("GEMINI_API_KEY"):
        prompt = (
            f"Create exactly {count} {q.level}-difficulty multiple-choice questions on the topic '{q.topic}' "
            f"({detected_subject}) for a Grade {q.grade} student, written in {q.language}. "
            "Each question must have 4 distinct options, the 0-based index `answer` (0-3), and a short clear explanation `why`. "
            "Use Unicode math/chemistry symbols instead of LaTeX."
        )
        try:
            raw = _call_gemini(prompt, model_name=model_to_use, response_schema=list[QuizQuestion])
            parsed = _parse_json_safe(raw)
            if isinstance(parsed, list) and len(parsed) > 0:
                return {
                    "subject": detected_subject,
                    "topic": q.topic,
                    "provider": "gemini",
                    "questions": parsed[:count],
                }
        except Exception as exc:
            print(f"[Quiz fallback] {exc}")

    return {
        "subject": detected_subject,
        "topic": q.topic,
        "provider": "offline-bank",
        "questions": get_offline_quiz(q.topic, detected_subject, count),
    }


@app.post("/api/quiz/submit")
def quiz_submit(body: QuizResultIn) -> dict[str, Any]:
    res = db.record_quiz_result(
        student_id=body.student_id,
        name=body.student_name,
        grade=body.grade,
        language=body.language,
        topic=body.topic,
        subject=body.subject,
        score=body.score,
        total=body.total,
    )
    return {
        "xp_gained": res["xp_gained"],
        "new_badges": res["new_badges"],
        "profile": db.get_student_profile(body.student_id),
    }


@app.post("/api/sync")
def sync_offline(body: SyncIn) -> dict[str, Any]:
    """Syncs progress recorded while the student was offline."""
    synced = 0
    for item in body.items[:50]:
        if item.kind == "quiz":
            p = item.payload
            db.record_quiz_result(
                student_id=body.student_id,
                name=str(p.get("student_name", "Student")),
                grade=int(p.get("grade", 8)),
                language=str(p.get("language", "English")),
                topic=str(p.get("topic", "General")),
                subject=str(p.get("subject", "Mathematics")),
                score=int(p.get("score", 0)),
                total=int(p.get("total", 1)),
            )
            synced += 1
    return {"synced": synced, "profile": db.get_student_profile(body.student_id)}


STATIC_DIR = BASE_DIR / "static"
ALLOWED_STATIC_FILES = {
    "index.html",
    "styles.css",
    "app.js",
    "labs.js",
    "offline_data.js",
    "manifest.json",
    "sw.js",
    "icon.svg",
}

if STATIC_DIR.is_dir():
    app.mount("/", StaticFiles(directory=str(STATIC_DIR), html=True), name="static")
else:
    @app.get("/")
    def serve_index():
        target = BASE_DIR / "index.html"
        if not target.is_file():
            raise HTTPException(404, "index.html not found")
        return FileResponse(target)

    @app.get("/{filename}")
    def serve_static_root(filename: str):
        if filename not in ALLOWED_STATIC_FILES:
            raise HTTPException(404, "Not found")
        target = BASE_DIR / filename
        if not target.is_file():
            raise HTTPException(404, "Not found")
        return FileResponse(target)
