# PILOT — Engineering Handbook (FSE-A Backend / FSE-B Frontend)

> Role-based summary of what's been built, why it was built that way, the stack on each
> side, and the things you must know cold before touching this codebase.
> For the deep architectural walkthrough (queue-by-queue, event-by-event), see
> [`UNDERSTANDING.md`](UNDERSTANDING.md). For the chronological bug log, see
> [`FIXES.md`](FIXES.md), [`FIX_01_PPT_ALIGNMENT.md`](FIX_01_PPT_ALIGNMENT.md),
> [`FIX_02_FLIGHT_SEARCH.md`](FIX_02_FLIGHT_SEARCH.md).

---

## 0. One-line summary

PILOT is a real-time voice-AI copilot: browser mic → FastAPI backend → 7-stage asyncio
pipeline (VAD → turn-detect → diarize → speaker-ID → ASR → intent-route → tool-execute)
→ TTS → back to browser over WebSocket. Two demo "usecases" sit on top: a PPT voice
copilot and an airline customer-care console. Single Python process, single SQLite file,
no microservices — chosen deliberately for latency (in-process `asyncio.Queue.put()` is
near-free; an HTTP/gRPC hop between stages would burn the entire latency budget).

---

## 1. FSE-A — Backend (FastAPI / Python)

### 1.1 Stack

| Layer | Choice | Why |
|---|---|---|
| Web framework | FastAPI + Uvicorn | async-native, WebSocket support built in, Pydantic validation for free |
| Concurrency | `asyncio` (single process, no Celery/RQ) | queue hops between pipeline stages must be ~0ms; HTTP/broker hops would blow the latency budget |
| DB | SQLite + SQLAlchemy 2.0 async (`aiosqlite`) | zero-config, single-machine deploy; async ORM keeps it non-blocking; swappable to Postgres via one `DATABASE_URL` change if it ever needs to scale out |
| Auth | `python-jose` JWT + `bcrypt` | stateless tokens, no session store needed |
| ASR | `faster-whisper` (distil-large-v3, INT8) | 6× faster than full Whisper, 99% of its accuracy, CPU-friendly |
| Diarization | `pyannote.audio` (primary) / energy-heuristic (fallback) | pyannote needs an `HF_TOKEN`; fallback keeps the pipeline alive without it |
| Speaker ID | WeSpeaker ECAPA-TDNN, 512-dim embeddings, cosine similarity | gives "who is talking" without a login step mid-call |
| Intent routing | Ollama (`qwen3:8b`, local) + regex/keyword fast-path | local LLM keeps the demo offline-capable; keyword fast-path skips the LLM entirely for high-frequency commands ("next slide", "slide 7") |
| Background reply gen | Gemini 2.0 Flash → Groq → hardcoded fallback | three-tier fallback so the system still talks even with zero API keys configured |
| TTS | Edge-TTS → Kokoro-ONNX → OS `say`/`espeak` | same three-tier fallback pattern, online → offline → guaranteed-available |
| PPT rendering | LibreOffice (`soffice --headless`) → PDF → `pdftoppm` (poppler) → PNG per slide | the only way to get pixel-faithful multi-slide images; see §1.4 |

### 1.2 What's implemented and why (backend)

- **7-stage asyncio pipeline** (`backend/pipeline/`, glued by `backend/queues/bus.py`):
  VAD → SmartTurn → Diarizer → IdentityResolver → ASR → FrontLLM → BGSupervisor.
  Each stage is a worker task reading one bounded `asyncio.Queue` and writing the next.
  Bounded queues = deliberate backpressure: if a stage falls behind, new audio is
  dropped rather than building a stale multi-second backlog.
- **Wake-word gate** (`pipeline/asr_worker.py`) — the system listens continuously, but
  only *acts* on speech within a 25-second window after hearing a wake word
  (`"hey pilot"`, `"hey jarvis"`, `"pilot"`, etc., longest-match-first so `"hey pilot"`
  wins over the bare `"pilot"` fallback). Outside the window, transcribed text is
  discarded before it ever reaches intent routing — this is what makes "continuous
  listening" not also mean "the LLM tries to act on every word said in the room."
  Emits a `wake_word` WS event so the frontend can show an active/standby indicator.
- **RBAC + destructive-tool confirmation** (`tools/policy.py`) — every tool call is
  checked against the speaker's role (`ROLE_PERMS`) before it runs; tools in
  `DESTRUCTIVE_TOOLS` (`flight_book`, `ticket_close`) require a spoken confirmation
  step. This exists because the pipeline identifies *who* is speaking — RBAC is only
  meaningful once you know that.
- **Provider-interface pattern** for every ML dependency (`services/`) — STT, TTS,
  diarizer, embedder, front-LLM, and background-LLM are all behind a swappable
  interface selected by an env var (`ASR_PROVIDER`, `TTS_PROVIDER`, etc.). The goal:
  swapping Whisper for Deepgram, or Ollama for GPT-4, is a new file in `services/` +
  one env var, not a rewrite of the pipeline.
- **Audit trail** (`AuditLog` table) — every policy decision and tool execution is
  persisted with latency, so RBAC denials and confirmations are replayable later.
- **Voice enrollment** (`api/enrollment.py`, `services/enrollment.py`) — records a
  passage, extracts a WeSpeaker embedding, stores it as a BLOB on `VoiceEnrollment`.
  At runtime every turn's embedding is compared by cosine similarity against all
  enrolled speakers (threshold `COSINE_THRESHOLD=0.82`) to resolve a name + role.
- **PPT copilot** (`api/ppt.py`, `tools/ppt_copilot.py`) — upload a `.pptx`, get back
  pixel-faithful slide images plus extracted text/position metadata for voice
  navigation ("next slide", "go to slide 7", "summarize this").

### 1.3 Things you MUST know — backend gotchas (fixed this session and earlier)

1. **Voice enrollment was silently broken for months: `user_id` was never set.**
   `POST /enrollment/start` created every `VoiceEnrollment` row with `user_id=None`.
   `auth.py`'s login/verify-otp queries filter `VoiceEnrollment.user_id == user.id` —
   which could never match, so `voice_enrolled` was permanently `False` for everyone,
   forever, even right after a successful enrollment. **Fix**: `start()` now decodes
   the JWT (`Authorization` header) to get `user_id`, links the row to it, and reuses
   the existing row on re-enrollment instead of creating duplicates. **If you ever see
   voice calibration re-asking after a user already enrolled, check this first** — it's
   the classic symptom of an orphaned enrollment row.
   One-time data fix was needed too: 5 of 8 pre-existing rows in `data/pilot.db` had
   `user_id IS NULL` and were backfilled by hand-matching `speaker_name` to `users.name`.
   Two rows (`speaker_name="Barath"` vs user `"Barath Vikram R"`, and user `"pawan"`
   with no matching row at all) couldn't be matched and need one fresh enrollment.
2. **There are two SQLite files in this repo: `backend/pilot.db` (empty, unused) and
   `backend/data/pilot.db` (the real one).** `DATABASE_URL` in `.env`/`config.py`
   points at the one under `data/`. If you're debugging "my data isn't there," check
   you're inspecting the right file.
3. **LibreOffice's PNG export only renders the first slide of a PPTX — always.**
   `soffice --headless --convert-to png` on a multi-slide deck silently produces a
   single image. The fix (`api/ppt.py::_convert_to_images_sync`) is a two-step
   pipeline: PPTX → PDF via LibreOffice (PDF export is reliably multi-page), then
   PDF → one PNG per page via `pdftoppm` (poppler, `brew install poppler`). Don't try
   to go back to direct PNG export — it will regress to slide-1-only.
4. **PyMuPDF (`pymupdf`) has no prebuilt wheel for Python 3.13 on macOS arm64** — `pip
   install` tries to compile MuPDF from source and fails. Don't re-add it to
   `requirements.txt`; `pdftoppm` (a system binary, not a Python package) does the
   PDF→PNG step instead.
5. **Qwen3's thinking mode adds 30–60s of latency per call.** Always pass
   `think=False` to `ollama.chat()`. This is easy to lose if `services/front_llm.py`
   or `tools/general_qa.py` get rewritten — check for it explicitly.
6. **WeSpeaker crashes on import under `torchaudio` 2.x** (`set_audio_backend` was
   removed). `services/enrollment.py` monkey-patches a no-op stub onto `torchaudio`
   *before* importing `wespeaker`. If WeSpeaker enrollment starts crashing again on a
   dependency bump, this is the first place to look.
7. **VAD state must be per-session, not per-worker-instance.** `SileroVADWorker` used
   to hold `_in_speech`/`_buffer`/etc. as instance attributes shared across every
   concurrent session — two simultaneous calls would corrupt each other's turn
   boundaries. Now keyed by `session_id` in a `_VADState` dict. Any new pipeline stage
   that accumulates state across multiple audio chunks must follow this pattern.
8. **`SmartTurnWorker` is a literal pass-through stub** — it does not actually check
   semantic turn-completeness yet. Don't assume "the user can pause mid-sentence and
   PILOT will wait" actually works; it currently fires on VAD silence alone (450ms).
9. **Destructive-tool confirmation is simplified, not fully implemented.** The policy
   gate emits `confirm_prompt` but doesn't yet enforce a same-speaker-within-10s latch
   — treat `flight_book`/`ticket_close` confirmation as a UI affordance today, not a
   real security boundary.
10. **Required external dependencies that aren't pip packages**: Ollama (`ollama serve`
    + `ollama pull qwen3:8b`) and LibreOffice (for PPT) and `poppler`/`pdftoppm` (for
    PPT) must all be installed on the host separately. The app degrades gracefully if
    they're missing (keyword fallback, energy-based diarization, no PPT images) but
    several features are silently weaker without them — always check backend startup
    logs for "X not found" / "X load failed" warnings.

---

## 2. FSE-B — Frontend (React / TypeScript)

### 2.1 Stack

| Layer | Choice | Why |
|---|---|---|
| Framework | React 18 + TypeScript | standard, type-safe |
| Bundler | Vite | fast dev server, proxies `/api` and `/ws` to the backend in dev |
| State | Zustand (`store/SessionStore.ts` + 2 smaller stores) | one flat store for ~200 lines of code vs. Redux's boilerplate; components subscribe only to the slices they need |
| Realtime | Two parallel native WebSockets (`ws_client.ts`) | `/ws/audio` (binary PCM, fire-and-forget) and `/ws/events` (JSON, structured); kept separate so a slow event consumer never backs up audio ingestion |
| Audio capture | `getUserMedia` + `ScriptProcessor`/`AudioWorklet` → Int16 PCM @ 16kHz mono | exact format faster-whisper expects, no client-side resampling needed server-side |
| Styling | Inline utility styles (no CSS framework) | small app surface, avoided a dependency |

### 2.2 What's implemented and why (frontend)

- **Page routing via Zustand `page` state**, not a router library — `landing → signup
  → verify (OTP) → enroll (voice calibration) → dashboard / ppt / care → profile /
  settings`. Chosen because the whole app is effectively one SPA shell with swappable
  panels, not a multi-route site.
- **Voice-enrollment gate, two layers** (see backend §1.3 for the deeper root cause):
  - `app.tsx` reload effect: on page load, only auto-route to `dashboard` if
    `pilot_voice_enrolled === "true"` in localStorage; otherwise route to `enroll`.
  - `SessionHeader.tsx` login handler: routes based on `r.voice_enrolled` returned by
    `/auth/login`, and `VoiceCalibration`'s success handler calls
    `store.setVoiceEnrolled(true)` before advancing to dashboard.
  - **Do not** route unconditionally to dashboard after login (this was bug #8 in
    `FIXES.md` going the *other* direction — forcing enroll on every login). The
    correct behavior is conditional on the actual enrollment status from the backend,
    not a blanket rule either way.
- **Jarvis-style wake-word UI** (`TranscriptOverlay.tsx`) — `useSession()` hook tracks
  a `wakeActive` boolean driven by the backend's `wake_word` WS event, with a 25s
  client-side timer mirroring the backend's activation window (cosmetic only — the
  backend is the real gate). Drives a green pulsing "PILOT Active" indicator across
  three different views (dashboard mic button, PPT page, customer-care chat header)
  that all share the same hook, vs. a static "Say 'Hey Pilot'..." standby prompt.
- **PPT copilot view** (`PPTView.tsx`) — renders either the LibreOffice-converted PNG
  (`slide.image_url`, pixel-faithful) when available, or a fallback absolutely
  positioned text/shape reconstruction (`shape.left/top/width/align` as % of slide
  dimensions, extracted server-side via `python-pptx`) when it isn't. The shape
  fallback exists because LibreOffice/poppler might not be installed in every
  environment — the feature still half-works without them.
- **Unmount cleanup for mic + WebSocket** (`TranscriptOverlay.tsx`) — navigating
  between pages used to leave the previous page's mic stream and WS connection alive,
  feeding stale audio into the new page's session. Fixed with a cleanup effect that
  stops the capture and closes the socket on unmount. Any new page that opens its own
  audio/WS session must follow this pattern or it will leak.
- **Reconnect-after-close guard** (`ws_client.ts`) — a `_closed` flag checked at the
  top of `connectEvents()`/`connectAudio()` so a pending 2-second reconnect timer
  doesn't resurrect a connection after the user has already left the page.

### 2.3 Things you MUST know — frontend gotchas

1. **The shared `api()` helper auto-attaches `Authorization: Bearer <token>` from
   `localStorage.pilot_token`.** Any new authenticated endpoint just works from the
   frontend without extra wiring — but if a backend endpoint needs the user identity
   and isn't getting it, check the endpoint is reading the `Authorization` header
   server-side (see backend gotcha #1 — this was exactly the missing half of that bug).
2. **`pilot_voice_enrolled` in localStorage is a cache of a server fact, not the
   source of truth.** It can drift from the backend's actual `VoiceEnrollment.status`
   if enrollment fails partway. When in doubt, the backend's `voice_enrolled` field on
   login/verify-otp responses is authoritative.
3. **`PPTView` and `TranscriptOverlay` both render slide/transcript state — don't
   assume there's only one place state flows through.** `LiveTranscriptBar` (inside
   `TranscriptOverlay.tsx`) is instantiated at three separate call sites (general
   dashboard, PPT page, customer-care page); a prop added to its signature must be
   passed at all three or you get a silent missing-prop TS error only at those sites.
4. **Do not touch the Profile/Settings page** — explicit standing constraint from the
   user for this work; leave `ProfilePage.tsx` and the `profile`/`settings` page
   routes untouched unless specifically asked.
5. **WS event types are a contract, not a suggestion.** `contracts/ws_events.ts`
   (frontend) and `contracts/ws_events.py` / `backend/schemas/ws_events.py` (backend)
   must be kept in sync manually — there's no codegen. Adding a new event type (like
   `wake_word` this session) means editing the TS union *and* checking whether the
   Python schema file needs a matching payload class, even though the actual emit call
   (`bus.emit_event("wake_word", {...}, session_id)`) doesn't enforce that schema at
   runtime — it's just a dict.

---

## 3. Cross-cutting: things both roles must agree on

- **`contracts/ws_events.ts` / `ws_events.py`** — the WebSocket event vocabulary
  (`transcript`, `tool_start`, `tool_end`, `job_queued`, `confirm_prompt`,
  `ppt_command`, `tts_audio`, `tool_blocked`, `route_decision`, `session_state`,
  `wake_word`, `ping`). Any new event needs both sides updated together.
- **Auth/session lifecycle**: signup → OTP verify → JWT issued → voice enrollment →
  dashboard. Both `app.tsx` (reload) and `SessionHeader.tsx` (fresh login) implement
  this gate independently — they must agree, or you get the class of bug fixed this
  session (enrollment re-asked forever, or skipped when it shouldn't be).
- **PPT slide schema**: backend's `_extract_sync()` (python-pptx) output shape
  (`index, title, notes, bg_color, shapes[], image_url`) must match frontend's
  `SlideShape`/slide types in `SessionStore.ts`. Position fields (`left/top/width/
  align`) were added together on both sides in `FIX_01_PPT_ALIGNMENT.md`.
- **Run order for local dev**: Ollama (`ollama serve`) → backend
  (`uvicorn main:app --reload --port 8000`, from `backend/`) → frontend (`npm run
  dev`, from `frontend/`, Vite proxies `/api`+`/ws` to :8000). Voice features degrade
  silently (not loudly) if Ollama, LibreOffice, or `pyannote`'s `HF_TOKEN` are
  missing — always read backend startup logs, don't assume silence means success.
- **Restart required after backend code changes** — `enrollment.py`'s fix this
  session needs a backend restart to take effect; uvicorn `--reload` should pick it
  up automatically in dev, but confirm the process actually restarted (check the
  startup log timestamp) before assuming a fix is live.

---

## 4. Quick map: where things live

| Concern | Backend owner | Frontend owner |
|---|---|---|
| Auth / JWT / OTP | `api/auth.py`, `core/security.py` | `components/SessionHeader.tsx` |
| Voice enrollment | `api/enrollment.py`, `services/enrollment.py`, `db/models.py::VoiceEnrollment` | `components/SessionHeader.tsx` (EnrollmentCapture), `app.tsx` (gate) |
| Audio pipeline | `pipeline/*.py`, `queues/bus.py` | `audio_capture.ts` (capture only) |
| Wake word | `pipeline/asr_worker.py` | `components/TranscriptOverlay.tsx` (`useSession`) |
| Intent routing | `services/front_llm.py`, `pipeline/front_llm.py` | n/a (server-side only) |
| Tools / RBAC | `tools/*.py`, `tools/policy.py` | `components/ToolStatusCard.tsx`, `BacklogQueue.tsx` |
| PPT copilot | `api/ppt.py`, `tools/ppt_copilot.py` | `components/PPTView.tsx` |
| Flight booking | `tools/flight_booking.py` | `components/FlightView.tsx` |
| WS transport | `api/ws_audio.py`, `api/ws_events.py` | `ws_client.ts` |
| Shared event contract | `contracts/ws_events.py`, `schemas/ws_events.py` | `contracts/ws_events.ts` |

---

## 5. Recent work log (this session)

| Feature/Fix | Files | Why |
|---|---|---|
| PPT multi-slide rendering | `backend/api/ppt.py` | LibreOffice PNG export only rendered slide 1; switched to PPTX→PDF→pdftoppm |
| Voice-enrollment re-asking bug | `backend/api/enrollment.py`, `data/pilot.db` backfill | enrollment rows were never linked to `user_id`, so `voice_enrolled` was permanently false |
| Jarvis wake-word assistant | `backend/pipeline/asr_worker.py`, `contracts/ws_events.ts`, `frontend/src/components/TranscriptOverlay.tsx` | continuous listening needed a gate so the LLM doesn't act on every ambient word |
| Voice-enrollment skip-on-reload fix | `frontend/src/app.tsx`, `frontend/src/components/SessionHeader.tsx` | reload/login must not bypass enrollment status check |

See `FIXES.md` for the full earlier-session bug log (13 entries) and `FIX_01`/`FIX_02`
for the PPT alignment and flight-search pipeline fixes specifically.
