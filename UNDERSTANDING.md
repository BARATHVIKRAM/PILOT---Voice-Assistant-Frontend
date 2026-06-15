# PILOT — How Everything Works Behind the Scenes

> A deep-dive into the asyncio pipeline, service architecture, WebSocket flows,
> folder structure reasoning, and why a monolith makes sense for this system.

---

## 1. The Big Picture

PILOT is a **real-time voice AI copilot**. A user speaks into a microphone in the browser. Within roughly 1–2 seconds, the system:

1. Detects that speech started (VAD)
2. Determines the speech is complete (SmartTurn)
3. Identifies who is speaking (Diarizer → Identity)
4. Converts speech to text (ASR / Whisper)
5. Decides what to do with it (Front LLM / Ollama)
6. Either responds directly (TTS) or runs a tool in the background (BGSupervisor)
7. Pushes everything live to the browser over WebSocket

All of this happens inside **one Python process** using **asyncio** — no message brokers, no subprocesses, no network hops between stages.

---

## 2. The Asyncio Queue Pipeline

This is the core of the system. Every stage of audio processing is a **worker** — a Python class with a `run()` coroutine that loops forever, pulling from one queue and pushing to the next.

```
Browser mic
    │  PCM audio (ArrayBuffer over WebSocket)
    ▼
/ws/audio/{session_id}
    │  RawAudioChunk
    ▼
raw_audio_q  ──▶  SileroVADWorker
                      │  TurnSegment (speech-only PCM, silence removed)
                      ▼
                   turn_q  ──▶  SmartTurnWorker
                                    │  TurnSegment (confirmed complete)
                                    ▼
                                 diar_q  ──▶  DiarizerWorker
                                                  │  LabeledTurn (+ speaker label e.g. "spk-0")
                                                  ▼
                                               identity_q  ──▶  IdentityResolverWorker
                                                                    │  LabeledTurn (+ name + role + confidence)
                                                                    ▼
                                                                 labeled_turn_q  ──▶  ASRWorker
                                                                                          │  TranscriptSpan (text)
                                                                                          ▼
                                                                                       transcript_q  ──▶  FrontLLMWorker
                                                                                                              │
                                                                                          ┌───────────────────┴───────────────────┐
                                                                                          ▼                                       ▼
                                                                                     "respond_now"                          "delegate"
                                                                                     TTS → tts_audio                    BGSupervisor
                                                                                     event → browser                   runs the tool
                                                                                                                    TTS result → browser
```

Each queue is a bounded `asyncio.Queue`. If a stage is too slow (e.g. Whisper is busy), the queue fills up and new audio is **dropped** (backpressure by design — you never accumulate a 10-second backlog of stale audio).

### Queue size limits (from `config.py`)

| Queue | Max size | Why |
|-------|----------|-----|
| `raw_audio_q` | 100 | Browser sends ~30ms chunks; 100 = ~3s buffer |
| `turn_q` | 30 | Turns complete less often |
| `labeled_turn_q` | 30 | Same |
| `transcript_q` | 50 | ASR is fast, this is mostly instant |
| `event_q` | 500 | Events fan out to multiple WS clients |

---

## 3. Each Worker Explained

### SileroVADWorker (`pipeline/vad/silero_vad.py`)
**Voice Activity Detection** — decides which audio frames contain speech.

Uses an energy-based RMS threshold (no ML model needed) on 30ms frames:
- RMS > 300 → speech frame
- 15 consecutive silent frames (450ms) → turn is complete → emit to `turn_q`
- Hard cap of 12 seconds → force-flush even if still speaking (prevents "mega-turns")
- Minimum 8 speech frames (240ms) required → filters out coughs and keyboard clicks

This worker is **the gatekeeper**. Everything downstream only sees clean speech segments.

### SmartTurnWorker (`pipeline/vad/smart_turn.py`)
**Turn completeness check** — currently a pass-through stub.

The plan here is to wire in a **semantic turn detector** (like Pipecat's model) that can tell the difference between a natural pause mid-sentence ("I want to... go to slide 5") versus a completed thought. Currently it just forwards straight to the diarizer.

### DiarizerWorker (`pipeline/diarizer.py`)
**Speaker diarization** — who is speaking?

- Primary: **pyannote.audio** (ML model, gives `spk-0`, `spk-1` labels with timestamps)
- Fallback: energy-based diarizer (`_energy_diarize`) — alternates speaker on silence gaps
- Tracks `prev_label` per session to avoid flip-flopping on short segments
- Output: `LabeledTurn` with a `speaker_label` string (not yet a real name)

### IdentityResolverWorker (`pipeline/identity_resolver.py`)
**Speaker identification** — maps label → real person.

Takes the raw PCM and runs it against **WeSpeaker ECAPA-TDNN** embeddings stored in the database. Computes cosine similarity against every enrolled speaker. If similarity > `COSINE_THRESHOLD` (0.82), it assigns the person's name and role. Below that → `"You"` / `"user"`.

This is how the system knows "Alex is speaking (admin)" vs "Sarah (guest)" without any login during the call.

### ASRWorker (`pipeline/asr_worker.py`)
**Automatic Speech Recognition** — speech → text.

Uses **faster-whisper** (CTranslate2 backend for `distil-large-v3`). The heavy transcription runs in `asyncio.to_thread()` so it doesn't block the event loop. 

Has a hallucination filter — Whisper frequently outputs "Thanks for watching", "[music]", etc. on silence. These are filtered out before going downstream.

After transcription, the text is:
1. Persisted to `TranscriptLog` in SQLite
2. Pushed to the browser via `event_q` as a `transcript` event
3. Put in `transcript_q` for the FrontLLM to process

### FrontLLMWorker (`pipeline/front_llm.py`)
**Intent classification and routing** — the brain of the pipeline.

Calls `front_llm_provider.classify()` which runs **Ollama (qwen3:8b)** locally (in a thread). Has a keyword fast-path that bypasses Ollama for common patterns:
- "next slide" → immediately delegate to `ppt_navigate`
- "slide 7" → regex extracts number, immediately delegate to `ppt_jump_to_title`
- "from X to Y" flights → extract cities, delegate to `flight_search`

Ollama returns a JSON routing decision:
- `ignore` → do nothing (filler words, noise)
- `respond_now` → TTS the preamble, no tool
- `delegate` → speak preamble + hand off to BGSupervisor

Maintains **per-session conversation memory** (last 10 turns) so Ollama has context.

### BGSupervisor (`core/bg_supervisor.py`)
**Background tool runner** — executes tools and speaks results.

Has its own `asyncio.Queue[Job]`. When a tool is delegated:
1. Emits `tool_start` event to browser (shows spinner in UI)
2. Looks up handler in `TOOL_REGISTRY`
3. Runs the async handler (e.g. `flight_search`, `ppt_summarize`)
4. Emits `tool_end` event with result + latency
5. Gets a spoken reply:
   - First: tool's own `spoken_reply` field (e.g. flight results already formatted)
   - Second: Gemini API to summarise the result
   - Third: Groq (llama-3.1-8b-instant) as fallback
   - Fourth: hardcoded `_fallback_reply()` if no API keys
6. TTS the reply → `tts_audio` event → browser plays audio

Audit log entry written to SQLite for every tool execution.

---

## 4. The WebSocket Architecture (Two Connections)

The browser maintains **two simultaneous WebSocket connections** per session.

```
Browser
 ├── /ws/audio/{session_id}    →  sends raw PCM (mic audio), binary frames
 └── /ws/events/{session_id}   ←  receives all push events (JSON), server-side only
```

### Why two connections?
Audio is a constant binary stream — 30ms chunks, high frequency, no acknowledgement needed. Events are sparse JSON objects — transcript text, tool status, TTS audio chunks, session state. Mixing them on one connection complicates framing and error handling. Separate sockets mean separate concerns: audio ingestion is fire-and-forget, events have structured routing.

### The Event Router (`api/ws_events.py`)

The `event_q` (global) drains via a single `route_events()` coroutine. For each event:
1. If `session_id == "*"` → fan out to **all** connected clients
2. Otherwise → find all WebSocket connections registered for that session_id
3. Put the event into each connection's local `asyncio.Queue`
4. Each connection's `_drain()` coroutine forwards from local queue → WebSocket send

This design means if one client is slow to receive, its local queue fills up and drops events — it doesn't slow down the pipeline or other clients.

### Event types the browser receives

| Event type | What it means |
|------------|---------------|
| `transcript` | A new speech-to-text segment (user or PILOT) |
| `session_state` | State machine transition (LISTENING, PROCESSING, etc.) |
| `tool_start` | A tool was dispatched |
| `tool_end` | Tool finished + result |
| `job_queued` | Tool queued in BGSupervisor |
| `tts_audio` | Base64-encoded audio for the browser to play |
| `ppt_command` | Navigate/delete slide (forwarded as `CustomEvent` on `window`) |
| `tool_blocked` | RBAC denied a tool (shows Access Denied UI) |
| `confirm_prompt` | Destructive tool needs spoken confirmation |
| `ping` | Keepalive (sent every 25s if no messages) |

### PilotWSClient (`frontend/src/ws_client.ts`)
The frontend client manages both connections. On `tts_audio` events, the base64 audio is decoded and played via the Web Audio API. On `transcript` events, the Zustand store is updated and the UI re-renders. On disconnect, both connections auto-reconnect after 2 seconds.

---

## 5. The Session State Machine

Every session has a state, tracked in `SessionManager`. Workers call `transition()` which:
- Updates the in-memory state
- Emits a `session_state` event to the browser (drives the status badge in the UI)

```
IDLE ──▶ LISTENING ──▶ PROCESSING ──▶ SPEAKING ──▶ LISTENING
                  ▲         │                            │
                  └─────────┘           DELEGATING ──────┘
                  (empty/noise)     (tool running in BG)
```

| State | Meaning |
|-------|---------|
| `LISTENING` | Mic open, waiting for speech |
| `PROCESSING` | VAD fired, ASR is running |
| `SPEAKING` | TTS audio is being sent/played |
| `DELEGATING` | Tool dispatched to BGSupervisor |
| `ENDED` | WebSocket disconnected |

---

## 6. TTS — Three-Layer Fallback

`services/tts.py` tries three providers in order, every time:

```
1. edge-tts  (Microsoft neural voices, 40+ languages, needs internet)
        │ fails?
        ▼
2. Kokoro-ONNX  (offline English, auto-downloads ~100MB model to ~/.cache/kokoro/)
        │ fails?
        ▼
3. macOS say / espeak-ng  (system TTS, always works on Mac/Linux)
```

Why this order? `edge-tts` gives the best voice quality and supports Indian languages (Tamil, Hindi, Telugu...). If there's no internet, `Kokoro` gives acceptable offline quality. `say`/`espeak-ng` is the last resort.

The result is base64-encoded and sent as a `tts_audio` WebSocket event. The browser decodes and plays it natively via `AudioContext`.

---

## 7. STT — Hallucination Filtering

`services/stt.py` wraps faster-whisper with extra safeguards:

- **RMS energy check** — if audio is essentially silent, skip transcription entirely
- **Length check** — audio under 200ms (< 3200 samples) is skipped
- **Hallucination filter** — Whisper commonly outputs "Thanks for watching", "[music]", "." on silence. These are filtered out by an exact-match blocklist before the text goes downstream
- **`condition_on_previous_text=False`** — prevents Whisper from "remembering" previous transcriptions and hallucinating continuations

---

## 8. Speaker Identity (Enrollment)

`services/enrollment.py` uses **WeSpeaker ECAPA-TDNN** to extract 512-dimensional voice embeddings. During enrollment, a user's voice sample is embedded and stored as a binary blob in `VoiceEnrollment.embedding` (SQLite `BLOB`).

During a live session, every turn's PCM is embedded and compared against all enrolled speakers via **cosine similarity**. The best match above the threshold (0.82) becomes the identified speaker.

If WeSpeaker isn't installed, the system falls back to a deterministic energy-based stub (not real biometrics, but the API stays identical).

---

## 9. Tools, Registry, and Policy

### Tool Registry (`tools/registry.py`)
A plain dict: `tool_name → async function(args, session_id) → dict`. Adding a new tool is two lines: implement the async function, add it to `TOOL_REGISTRY`.

### Policy Gate (`tools/policy.py`)
RBAC enforcement before every tool execution. Each role has an explicit set of allowed tool names. Admin has `"*"` (wildcard). Non-admins are blocked from tools not in their set.

```python
ROLE_PERMS = {
    "admin":    {"*"},                     # all tools
    "manager":  {"ppt_navigate", "ticket_create", ...},
    "guest":    {"ppt_navigate", "general_qa"},
    "customer": set(),                     # nothing
}
```

`DESTRUCTIVE_TOOLS` (currently `flight_book`, `ticket_close`) require an additional spoken confirmation before execution — the policy gate emits a `confirm_prompt` event and waits.

If blocked, a `tool_blocked` event is emitted to the browser, which shows an "Access Denied" modal in the UI.

### Current tools

| Tool | What it does |
|------|--------------|
| `ppt_navigate` | Next/prev/first/last slide |
| `ppt_jump_to_title` | Jump to slide by number or title |
| `ppt_summarize` | Ollama summarises all slide content |
| `ppt_delete_slide` | Admin-only — fires `ppt_command:delete` |
| `flight_search` | SerpApi Google Flights / mock fallback |
| `flight_book` | Book a flight (destructive — needs confirmation) |
| `ticket_create/update/close` | CRM ticket management |
| `kb_search` | Knowledge base full-text search |
| `crm_lookup` | Customer record lookup |
| `general_qa` | Gemini/Groq for open-ended Q&A |

---

## 10. The Database (`db/`)

SQLite via SQLAlchemy 2.0 async (`aiosqlite`). No Alembic migrations — tables are created on startup via `init_db()`.

| Table | Purpose |
|-------|---------|
| `users` | Auth — email, hashed password, role, OTP |
| `voice_enrollments` | ECAPA-TDNN embeddings per speaker (stored as BLOB) |
| `sessions` | Session records + JSON ring buffer snapshot for reconnect |
| `transcript_log` | Every transcribed utterance with speaker, role, confidence |
| `tickets` | Customer care tickets |
| `kb_documents` | Knowledge base articles |
| `audit_log` | Every policy decision + tool execution with latency |

Why SQLite? Single-machine deployment. No config needed, no connection pool, works everywhere. If this scaled to multiple instances, you'd swap in PostgreSQL — the async SQLAlchemy layer makes that a one-line `DATABASE_URL` change.

---

## 11. The Frontend (`frontend/src/`)

### State Management — Zustand (`store/SessionStore.ts`)

One flat store holds all runtime state: the current page, user session, transcripts, tool cards, job queue, PPT slides, and theme. Components subscribe to exactly the slices they need.

Why Zustand over Redux? It's 200 lines vs 1000 lines for the same feature set. No boilerplate, direct mutations via `set()`, works natively with TypeScript.

### Component Structure

```
TranscriptOverlay.tsx  — main dashboard: sidebar + transcript + tool cards
  ├── PPTCopilotView   — PPT upload, slide canvas, thumbnail slider, agent panel
  └── CustomerCareView — flight search, task queue, status timeline

ProfilePage.tsx        — user profile + voice enrollment + settings
PPTView.tsx            — PPT copilot (same as PPTCopilotView, standalone route)
ws_client.ts           — dual WebSocket manager
audio_capture.ts       — microphone → PCM → WebSocket
```

### Audio Capture (`audio_capture.ts`)
Uses `getUserMedia()` + `AudioWorkletProcessor` to capture 16kHz 16-bit PCM (the exact format faster-whisper expects). Chunks are sent as `ArrayBuffer` over `/ws/audio` every ~30ms.

---

## 12. The Folder Structure — Why It's Organized This Way

```
backend/
 ├── api/          ← HTTP + WebSocket endpoints only. No business logic.
 ├── pipeline/     ← The 7 asyncio worker stages. Each reads one queue, writes next.
 ├── services/     ← Stateful provider singletons (Whisper, TTS, WeSpeaker, Ollama).
 │                    Workers call services; services own model loading + inference.
 ├── tools/        ← Business logic functions. Stateless async handlers.
 │                    Registry + policy gate live here too.
 ├── core/         ← Cross-cutting infrastructure: config, session manager,
 │                    state machine, bg_supervisor, WS broadcast manager.
 ├── queues/       ← Queue bus + typed message dataclasses. No logic here.
 ├── db/           ← ORM models + engine. Schema only, no queries.
 └── schemas/      ← Pydantic/TypedDict for WebSocket event contracts.
```

### The separation principle
- `api/` knows about HTTP. It does not import from `pipeline/`.
- `pipeline/` workers know about queues and services. They never touch `api/`.
- `services/` are singleton providers with lazy loading. They never know about sessions.
- `tools/` are pure async functions. They do not know about the pipeline.
- `core/` is the glue everyone can import from.

This means you can test a tool function directly without starting a WebSocket, test a worker by pushing to a queue, or swap a service (e.g. replace Whisper with a cloud ASR) by changing only one file in `services/`.

---

## 13. Why a Monolith?

### The short answer
All pipeline stages run in the **same asyncio event loop**. A `queue.put()` between stages has zero overhead — it's a Python object assignment. Compare that to a microservice architecture where each stage would need HTTP/gRPC/AMQP — adding ~5–50ms of serialization + network latency per hop, in a system where total latency budget is 1–2 seconds.

### The asyncio advantage
Python's `asyncio` is single-threaded but **concurrently multiplexed**. When the ASR worker is waiting for Whisper to finish (running in a thread via `to_thread()`), the event loop is free to:
- Accept new audio chunks from the WebSocket
- Drain the event queue and push events to browsers
- Run the TTS for the previous turn
- Handle HTTP API requests

None of these block each other. This is why a single Python process can simultaneously handle audio ingestion, AI inference, database writes, and WebSocket delivery.

### Where the GIL matters
CPU-bound work (Whisper transcription, WeSpeaker embedding) runs in `asyncio.to_thread()` — separate OS threads that release the GIL during NumPy/CTranslate2 operations. So inference is genuinely parallel to I/O.

### When you'd break it apart
- Multiple concurrent sessions with heavy inference load → separate ASR workers per session, or a GPU-backed inference service
- Geographic distribution → put the WebSocket layer on edge, inference in a data centre
- Team scale → too many engineers modifying one repo → split by domain (audio, LLM, tools)

For a single-machine, single-team product, the monolith is the right call: simpler deployment, simpler debugging (one log stream), zero network overhead between stages.

---

## 14. The Full Request Flow — "Go to slide 7"

Here's every step traced, with which file handles it:

```
1.  User says "Go to slide 7"
    → audio_capture.ts captures PCM chunks
    → PilotWSClient.sendAudio() → /ws/audio/{sid}

2.  ws_audio.py: put RawAudioChunk into bus.raw_audio_q

3.  SileroVADWorker: RMS frames above threshold → accumulate
    → 450ms silence detected → emit TurnSegment to bus.turn_q

4.  SmartTurnWorker: pass-through → emit to bus.diar_q

5.  DiarizerWorker: pyannote OR energy → speaker_label="spk-0"
    → emit LabeledTurn (no name yet) to bus.identity_q

6.  IdentityResolverWorker: WeSpeaker embedding → cosine sim → "Alex (admin)"
    → emit LabeledTurn (name+role+confidence) to bus.labeled_turn_q

7.  ASRWorker: asyncio.to_thread(whisper.transcribe) → "Go to slide 7"
    → emit "transcript" event to browser (user sees their words appear)
    → persist to TranscriptLog in SQLite
    → emit TranscriptSpan to bus.transcript_q

8.  FrontLLMWorker:
    → FAST PATH: regex \bslide\s+(\d+)\b matches "slide 7"
    → num=7, slide_number=6 (0-indexed)
    → returns {"action":"delegate", "preamble":"Going to slide 7!",
               "tool":"ppt_jump_to_title", "args":{"slide_number":6}}
    → emit "transcript" {text:"Going to slide 7!", speaker:"PILOT"} to browser
    → asyncio.create_task(_speak("Going to slide 7!", sid))
    → asyncio.create_task(_delegate(decision))

9.  _speak(): edge-tts → base64 → emit "tts_audio" event → browser plays audio

10. _delegate(): policy_gate.check("ppt_jump_to_title", "Alex", "admin", sid)
    → allowed (admin has "*")
    → BGSupervisor.submit(Job(tool="ppt_jump_to_title", args={slide_number:6}))
    → emit "job_queued" event to browser (shows tool spinner in UI)

11. BGSupervisor._execute():
    → emit "tool_start" event
    → ppt_jump_to_title({slide_number:6}, sid)
        → bus.emit_event("ppt_command", {action:"goto", index:6}, sid)
    → emit "tool_end" event
    → spoken_reply=None → _fallback_reply → None for ppt_jump_to_title
    → session → LISTENING

12. ws_events.py route_events():
    → "ppt_command" event → fan out to all connections for this session_id

13. PilotWSClient (browser):
    → receives {type:"ppt_command", payload:{action:"goto", index:6}}
    → dispatches window.CustomEvent("ppt_command", {detail:{action:"goto", index:6}})

14. PPTCopilotView useEffect listener:
    → action=="goto", index=6
    → setCurrent(6)  ← React state update
    → slide 7 renders on screen
```

Total time from "Go to slide 7" finishing to slide change: **~800ms–1.5s**
(~400ms VAD wait + ~100ms Whisper + ~50ms keyword match + ~200ms TTS + ~50ms event routing)

---

## 15. Quick Reference — Where to Find Things

| You want to... | Look in |
|----------------|---------|
| Change how audio is chunked | `pipeline/vad/silero_vad.py` — `ENERGY_THRESHOLD`, `SILENCE_FRAMES_TO_END` |
| Add a new voice command keyword | `services/front_llm.py` — `_KEYWORDS` list |
| Add a new tool | `tools/YourTool.py` + register in `tools/registry.py` + add to `tools/policy.py` |
| Change which roles can use a tool | `tools/policy.py` — `ROLE_PERMS` dict |
| Change which TTS engine runs | `services/tts.py` — `tts_to_bytes()` priority order |
| Change the Whisper model | `.env` → `WHISPER_MODEL=distil-large-v3` |
| Change the Ollama model | `.env` → `OLLAMA_MODEL=qwen3:8b` |
| Add a new WebSocket event type | `schemas/ws_events.py` + handle in `frontend/src/ws_client.ts` |
| Change session state machine | `core/session_manager.py` |
| See audit trail of all tool calls | `audit_log` table in SQLite |
| Handle a new voice event in the UI | Listen to `window.CustomEvent` in the relevant React component |
