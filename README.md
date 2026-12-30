# Study Buddy — AI-Powered Learning Companion

A personalized, multimodal, multilingual AI tutor for school students (Grades 6–12) covering **Mathematics, Physics, and Chemistry** — built with **FastAPI**, **Gemini / Gemma Vision LLMs**, **Local Curriculum RAG**, **SymPy Symbolic Verification**, **Interactive Science Labs**, **Offline-First PWA**, and a runnable **Gemma QLoRA Fine-Tuning Pipeline**.

## Architecture

```mermaid
flowchart LR
    UI["PWA Frontend (Offline-first)\nTutor • Quiz • Labs • Board"] -->|Text / Compressed Photo / Voice| API["FastAPI Backend (main.py)"]
    API --> RAG["Local BM25 RAG\n(knowledge_base.json)"]
    API --> SYM["SymPy & Stoichiometry\nVerifier"]
    API --> LLM["Model Router\nGemini 3.5 Flash / Gemma 4\nor Custom LoRA Endpoint"]
    API --> OFF["Offline Fallback Tutor\n(RAG + SymPy)"]
    API --> DB["SQLite (db.py)\nMastery • XP • Badges • Leaderboard"]
```

## Quick Start

```bash
cd study-buddy/tutor
pip install -r requirements.txt
cp .env.example .env    # Add your GEMINI_API_KEY from Google AI Studio
uvicorn main:app --reload
```
Open **http://localhost:8000** in your browser.

## Hackathon Judging Criteria Coverage

| Criterion | Implementation |
|---|---|
| **AI Implementation & Accuracy (30%)** | Multi-turn Gemini 3.5 Flash Lite / Flash + Gemma 4 routing, local BM25 Curriculum RAG grounding (`rag_engine.py`), SymPy symbolic math & chemistry balancer verification (`sympy_checker.py`), plus runnable QLoRA fine-tuning & 50-question evaluator (`finetune/`). |
| **Usability & UI/UX (20%)** | Editorial Science Notebook UI, Grade 6–12 personalization, subject accents (Math/Physics/Chem), dark mode, dyslexia spacing (`Aa+`), responsive mobile drawer, quick-action chips. |
| **Multimodal Capabilities (15%)** | Upload handwritten notes/diagrams OR capture live via webcam modal. Client-side low-bandwidth compression reports KB saved. Gemini Vision transcribes handwriting into a dedicated OCR box before solving! |
| **Personalization & Engagement (15%)** | SQLite-backed student profiles, topic mastery tracking, adaptive difficulty & next-best-topic recommendations, XP levels, daily streaks, 10 unlockable badges, and live class leaderboard (demo peers clearly marked `*`). |
| **Language & Accessibility (10%)** | 6 languages (English, Hindi, Telugu, Tamil, Spanish, French) across UI + AI responses + quizzes; Web Speech API STT (voice input) & TTS (listen aloud with speed control); ARIA live regions. |
| **Scalability & Deployment (10%)** | Zero-build ultra-light frontend, `Dockerfile` + `render.yaml` ready for one-click cloud deploy, CORS enabled, health endpoint (`/api/health`). |
| **Bonus: Fine-Tuned LLMs** | `finetune/dataset_builder.py`, `finetune/train_gemma_lora.py` (Colab T4 QLoRA), `finetune/evaluate.py` (50-question benchmark), plug-in support via `FINETUNED_BASE_URL`. |
| **Bonus: Offline & Low-Bandwidth** | Installable PWA (`manifest.json` + `sw.js`), Lite Data toggle (800px q=0.65 compression, animations off), offline quiz bank & progress sync queue (`/api/sync`), honest local RAG + SymPy fallback. |
| **Bonus: Interactive Visualization Labs** | 3 offline 60fps Canvas simulations — **Projectile Motion**, **Quadratic Grapher**, and **Bohr Atom Explorer** — with one-click **"Ask Tutor About This Lab →"**. |

## API Endpoints

- `GET /api/health` — Model availability, SymPy status, KB card count
- `POST /api/chat` — Multimodal tutoring (FormData: text, image, grade, language, subject, pedagogy, model)
- `POST /api/quiz` — Adaptive MCQ quiz generation (Gemini + offline fallback)
- `POST /api/quiz/submit` — Records quiz attempt, updates mastery, awards XP & badges
- `GET /api/profile/{student_id}` & `POST /api/profile` — Student stats, mastery, recommendations, badges
- `GET /api/leaderboard` — Ranked class leaderboard
- `GET /api/curriculum` — Searchable Grade 6–12 RAG knowledge cards
- `POST /api/sync` — Syncs queued offline quiz attempts

## 3-Minute Live Demo Script

1. **Multimodal + Socratic Hint (45s):** Upload/snap a handwritten equation or click a starter problem → show OCR transcription, **SymPy Verified** badge, **Hint Mode** guiding step-by-step, and **Curriculum Grounding** citation.
2. **Multilingual + Voice (30s):** Switch language to Hindi/Telugu/Spanish → tap mic or ask a doubt → click **Listen** for spoken TTS output.
3. **Interactive Labs → Tutor (45s):** Open **Interactive Labs**, launch a projectile on the Moon or adjust quadratic coefficients to watch roots/discriminant move live, then click **Ask Tutor About This Lab →**.
4. **Adaptive Quiz & Gamification (30s):** Take a 3-question quiz → watch XP bar, mastery, badges, and leaderboard update.
5. **Offline + Fine-Tuning (30s):** Show Lite Data toggle, PWA Study Guide, and `finetune/evaluate.py` + `train_gemma_lora.py`.
