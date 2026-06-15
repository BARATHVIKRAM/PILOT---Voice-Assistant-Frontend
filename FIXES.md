# PILOT — Session Fix Log

All bugs diagnosed and fixed across this development session, in order of resolution.

---

## 1. Python 3.13 Compatibility — `requirements.txt`

**Problem:** `numpy==1.26.4` only supports Python 3.9–3.12. `kokoro>=0.9.2` also incompatible with Python 3.13.

**Fix:**
```diff
- numpy==1.26.4
- kokoro>=0.9.2
+ numpy>=2.0.0
+ kokoro-onnx
```

**File:** `backend/requirements.txt`

---

## 2. Session Usecase Always "customercare" — `session_state.py`

**Problem:** `SessionPipelineState` defaulted `usecase = "customercare"` for every new session regardless of what page (general, PPT, customer care) created it. This meant general questions were filtered by customer care policies and PPT commands were silently dropped.

**Fix:** `get_state()` now lazily inherits the correct usecase from `session_manager` on first access.

```python
def get_state(session_id: str) -> SessionPipelineState:
    if session_id not in _states:
        try:
            sess = session_manager.get(session_id)
            usecase = sess.usecase if sess else "general"
        except Exception:
            usecase = "general"
        _states[session_id] = SessionPipelineState(session_id=session_id, usecase=usecase)
    return _states[session_id]
```

**File:** `backend/core/session_state.py`

---

## 3. STT Filter Dropped Valid Single-Word Commands — `stt.py`

**Problem:** Filter `if len(text.split()) < 2` silently dropped single-word commands like "yes", "next", "ok", "hello".

**Fix:** Changed to character-length check (minimum 2 characters, not 2 words).

```diff
- if len(text.split()) < 2:
+ if not text or len(text.strip()) < 2:
```

Also relaxed `no_speech_threshold` from `0.6` → `0.45` for more permissive speech detection.

**File:** `backend/services/stt.py`

---

## 4. Orphaned Audio Streams on Navigation — `TranscriptOverlay.tsx`

**Problem:** Navigating away from a page (Main → PPT → Main) left the previous page's mic stream and WebSocket connection active. Audio from the old session kept flowing through the pipeline.

**Fix:** Added unmount cleanup to stop the mic and close the WS when the component unmounts.

```tsx
React.useEffect(() => {
    return () => {
        capRef.current?.stop();
        wsRef.current?.close();
    };
}, []);
```

**File:** `frontend/src/components/TranscriptOverlay.tsx`

---

## 5. Silent Session Creation Failure — `TranscriptOverlay.tsx`

**Problem:** If `POST /api/v1/sessions` failed (returned non-200), `res.session_id` was `undefined` and the WebSocket connected to `/ws/events/undefined` silently. The user saw no error.

**Fix:** Added HTTP status check and `session_id` presence validation.

```tsx
if (!r.ok) throw new Error(`Server returned ${r.status}`);
const res = await r.json();
if (!res.session_id) throw new Error("No session_id in response");
```

**File:** `frontend/src/components/TranscriptOverlay.tsx`

---

## 6. VAD Shared State Across Sessions — `silero_vad.py`

**Problem:** `SileroVADWorker` stored speech state (`_in_speech`, `_buffer`, `_silence_cnt`, etc.) as instance-level variables shared across **all** sessions. If two sessions were active simultaneously, or one session ended mid-speech, audio frames from session A could be emitted as a turn for session B.

**Fix:** Moved all speech state into a per-session `_VADState` dataclass, keyed by `session_id`.

```python
class _VADState:
    __slots__ = ("in_speech", "buffer", "speech_start", "silence_cnt", "speech_cnt")
    ...

class SileroVADWorker:
    def __init__(self, bus):
        self._states: dict[str, _VADState] = {}

    def _state(self, session_id: str) -> _VADState:
        if session_id not in self._states:
            self._states[session_id] = _VADState()
        return self._states[session_id]
```

**File:** `backend/pipeline/vad/silero_vad.py`

---

## 7. WebSocket Reconnect Race After `close()` — `ws_client.ts`

**Problem:** If the events WS disconnected and `onclose` set a 2-second reconnect timer, then `close()` was called (setting `_closed = true`) before the timer fired, the timer would still fire and call `connectEvents()` — creating an orphaned WebSocket connection to the old session.

**Fix:** Added `if (this._closed) return` guard at the top of `connectEvents()` and `connectAudio()`. Also added `onerror` handler and `console.log` for diagnostics.

```ts
connectEvents() {
    if (this._closed) return;
    // ...
    this.eventsWs.onerror = (e) => {
        console.error(`[PILOT] events WS error`, e);
    };
}
```

**File:** `frontend/src/ws_client.ts`

---

## 8. Voice Enrollment Shown on Every Login — `SessionHeader.tsx`

**Problem:** The login handler redirected to the `"enroll"` page whenever `voice_enrolled = false`. This meant users who skipped or hadn't yet enrolled were forced through voice calibration on every login, not just during signup.

**Fix:** Login always navigates to `"dashboard"`. Voice enrollment is only gated in the signup OTP-verify flow (which is correct — first-time setup only).

```diff
  const r = await api("POST", "/auth/login", {email, password: pw});
  store.setUser(r.user, r.access_token);
- if (!r.voice_enrolled) {
-     store.setPage("enroll");
- } else {
-     store.setPage("dashboard");
- }
+ store.setPage("dashboard");
```

**File:** `frontend/src/components/SessionHeader.tsx`

---

## 9. Ollama Not Responding — `services/front_llm.py`

**Problem:** Three issues caused Ollama to either not respond or return broken output:
1. `format="json"` forced on Qwen3 — conflicts with the model's `<think>…</think>` output, causing timeouts or invalid JSON
2. `ollama.AsyncClient` was unreliable for local connections
3. No conversation memory — every turn was stateless

**Fix:** Rewrote to match the `core/llm.py` reference pattern:
- Sync `ollama.chat()` called inside `asyncio.to_thread()` (reliable, non-blocking)
- Removed `format="json"` — system prompt instructs JSON output; `_extract_json()` strips think tags
- Added `ConversationMemory` per session (rolling 10-turn history)
- Added `num_predict=80` cap for fast classification responses

```python
def _ollama_chat_sync(messages: list[dict]) -> str:
    import ollama
    response = ollama.chat(
        model=settings.OLLAMA_MODEL,
        messages=messages,
        think=False,
        options={"num_predict": 80},
        stream=False,
    )
    ...
```

Memory is keyed by `session_id` and cleaned up on WS disconnect.

**Files:** `backend/services/front_llm.py`, `backend/pipeline/front_llm.py`, `backend/api/ws_events.py`

---

## 10. `general_qa` Returned Canned "Great Question" Response — `tools/general_qa.py`

**Problem:** `general_qa` only tried Gemini and Groq for answering questions. Since neither API key was configured, both returned `None` and the tool fell through to the hardcoded fallback: *"That's a great question. I don't have enough information to answer right now."*

**Fix:** Added Ollama as a local fallback (always available when Ollama is running), using the same sync-in-thread pattern.

```python
reply = (
    await _try_gemini(query)
    or await _try_groq(query)
    or await _try_ollama(query)   # ← new
    or "Sorry, I wasn't able to answer that right now."
)
```

**File:** `backend/tools/general_qa.py`

---

## 11. Qwen3 Thinking Mode Causing ~1 Minute Latency

**Problem:** Qwen3:8b runs an internal `<think>…</think>` reasoning block before every response. For classification (routing) and Q&A, this added 30–60 seconds of latency per query.

**Fix:** Passed `think=False` to disable thinking mode in both the classification call and the `general_qa` tool call.

```python
response = ollama.chat(
    model=settings.OLLAMA_MODEL,
    messages=messages,
    think=False,               # disables Qwen3 thinking — cuts ~50s
    options={"num_predict": 80},
    stream=False,
)
```

Also tuned `num_predict`:
- Classification: `80` tokens (only needs short JSON)
- Q&A answers: `120` tokens (enough for 2–3 spoken sentences)

**Files:** `backend/services/front_llm.py`, `backend/tools/general_qa.py`

---

## 12. "What is AI?" Triggered `kb_search` Instead of `general_qa`

**Problem:** The keyword fallback mapped `"what is"` → `kb_search`. So "what is the definition of AI?" matched `kb_search`, which searched the internal knowledge base and returned an irrelevant result instead of asking Ollama.

**Fix:** Removed vague triggers (`"what is"`, `"explain"`, `"describe"`, `"tell me about"`) from the `kb_search` keyword list. Only explicit search phrases now trigger it.

```diff
- (["search","look up","find","tell me about","what is","explain","describe"], kb_search),
+ (["search for","look up","find me","kb search"], kb_search),
```

General questions (≥3 words, no keyword match) now correctly fall through to `general_qa` → Ollama.

**File:** `backend/services/front_llm.py`

---

## 13. WeSpeaker Crash — `torchaudio.set_audio_backend` Removed — `enrollment.py`

**Problem:** `torchaudio 2.x` removed `set_audio_backend()`. WeSpeaker internally calls this on import, causing:
```
pilot.enrollment ERROR WeSpeaker load failed: module 'torchaudio' has no attribute 'set_audio_backend'
```

**Fix:** Monkey-patch a no-op stub onto `torchaudio` before importing WeSpeaker.

```python
import torchaudio
if not hasattr(torchaudio, "set_audio_backend"):
    torchaudio.set_audio_backend = lambda *_: None

import wespeaker
```

**File:** `backend/services/enrollment.py`

---

## Summary Table

| # | File | Problem | Fix |
|---|------|---------|-----|
| 1 | `requirements.txt` | numpy/kokoro Python 3.13 incompatibility | Bumped numpy ≥2.0, switched to `kokoro-onnx` |
| 2 | `core/session_state.py` | All sessions defaulted to "customercare" usecase | Lazy usecase inheritance from session_manager |
| 3 | `services/stt.py` | Single-word commands silently dropped | Changed word-count filter to character-length |
| 4 | `TranscriptOverlay.tsx` | Orphaned mic/WS on page navigation | Added unmount cleanup effect |
| 5 | `TranscriptOverlay.tsx` | Silent failure when session creation 500s | Added HTTP + session_id validation |
| 6 | `vad/silero_vad.py` | VAD state shared across all sessions | Per-session `_VADState` dict |
| 7 | `ws_client.ts` | Reconnect timer fires after close() | Guard `if (this._closed) return` in connectEvents/connectAudio |
| 8 | `SessionHeader.tsx` | Voice enrollment shown on every login | Login always goes to dashboard |
| 9 | `services/front_llm.py` | Ollama not responding (`format="json"` + async client) | Sync client in thread, removed format param, added memory |
| 10 | `tools/general_qa.py` | Canned "great question" response | Added Ollama as local fallback |
| 11 | Both LLM files | ~1 minute latency (Qwen3 thinking mode) | `think=False` + tuned `num_predict` |
| 12 | `services/front_llm.py` | "what is X" → kb_search (wrong tool) | Narrowed kb_search keyword triggers |
| 13 | `services/enrollment.py` | WeSpeaker crash on torchaudio 2.x | Monkey-patched `set_audio_backend` stub |
