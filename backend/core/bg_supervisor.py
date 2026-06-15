"""
Background job supervisor — runs tools, speaks results via Gemini/Groq/fallback.
"""
import asyncio, logging, time, base64
from dataclasses import dataclass
from typing import Optional

logger = logging.getLogger("pilot.supervisor")


@dataclass
class Job:
    job_id:     str
    tool:       str
    args:       dict
    mode:       str
    speaker_id: Optional[str]
    role:       Optional[str]
    session_id: str


def _fallback_reply(tool: str, result: dict) -> Optional[str]:
    """Hardcoded reply when no API key available."""
    if result.get("status") == "error":
        return f"Sorry, I hit an issue: {result.get('message','unknown error')}"
    if tool == "kb_search":
        items = result.get("results", [])
        if not items:
            return "I searched but didn't find anything relevant. Could you rephrase?"
        first = items[0].get("excerpt","")[:120]
        return f"Found {len(items)} result{'s' if len(items)>1 else ''}. {first}"
    if tool == "flight_search":
        # spoken_reply from the tool itself is preferred — this is only a last-resort fallback
        if result.get("spoken_reply"):
            return result["spoken_reply"]
        flights = result.get("flights", [])
        if not flights:
            return "No flights found for those details. Want to try different dates?"
        f = flights[0]
        return (f"Found {len(flights)} options. Best is {f.get('airline','')} "
                f"departing {f.get('departure','')} for {f.get('price','')}.")
    if tool == "flight_book":
        ref = result.get("booking_ref","")
        return f"Booked! Your reference is {ref}."
    if tool in ("ticket_create","ticket_update"):
        ref = result.get("ticket_ref","")
        return f"Ticket {ref} created successfully."
    if tool == "ticket_close":
        return "Ticket closed."
    if tool == "crm_lookup":
        c = result.get("customer", {})
        return (f"Found {c.get('name','')} — {c.get('tier','')} tier, "
                f"{c.get('total_flights',0)} flights." if c else "Customer not found.")
    if tool in ("ppt_navigate","ppt_jump_to_title"):
        return None
    return None


class BGSupervisor:
    def __init__(self):
        self._queue:   asyncio.Queue[Job]     = asyncio.Queue()
        self._current: Optional[asyncio.Task] = None

    async def submit(self, job: Job):
        if job.mode == "interrupt" and self._current and not self._current.done():
            self._current.cancel()
        await self._queue.put(job)

    async def run(self):
        logger.info("BGSupervisor started")
        while True:
            job = await self._queue.get()
            self._current = asyncio.create_task(self._execute(job))
            try:
                await self._current
            except asyncio.CancelledError:
                pass

    async def _execute(self, job: Job):
        from tools.registry import TOOL_REGISTRY
        from queues.bus import bus
        from core.session_manager import session_manager, SessionState
        from db.engine import AsyncSessionLocal
        from db.models import AuditLog

        await bus.emit_event("tool_start", {
            "job_id": job.job_id, "tool": job.tool,
            "speaker": job.speaker_id, "role": job.role,
        }, job.session_id)

        result = {"status": "error", "message": "unknown tool"}
        t0 = time.time()
        try:
            handler = TOOL_REGISTRY.get(job.tool)
            result = await handler(job.args, job.session_id) if handler else \
                     {"status": "error", "message": f"Unknown: {job.tool}"}
        except asyncio.CancelledError:
            result = {"status": "cancelled"}; raise
        except Exception as e:
            result = {"status": "error", "message": str(e)}
            logger.error(f"Tool {job.tool}: {e}")
        finally:
            latency = round((time.time() - t0) * 1000, 1)
            await bus.emit_event("tool_end", {
                "job_id": job.job_id, "tool": job.tool,
                "result": result, "latency_ms": latency,
            }, job.session_id)

            # Audit log
            try:
                async with AsyncSessionLocal() as db:
                    db.add(AuditLog(
                        session_id=job.session_id, speaker_id=job.speaker_id,
                        role=job.role, action="tool_call", tool=job.tool,
                        decision=result.get("status","unknown"), latency_ms=latency,
                    ))
                    await db.commit()
            except Exception as e:
                logger.error(f"Audit log failed: {e}")

            # Use spoken_reply directly if tool provided one (e.g. general_qa)
            reply: str | None = result.get("spoken_reply") if isinstance(result, dict) else None
            if reply is None:
                from services.bg_agent import generate_reply
                reply = await generate_reply(job.tool, result)
            if reply is None:
                reply = _fallback_reply(job.tool, result)

            if reply:
                await session_manager.transition(job.session_id, SessionState.SPEAKING)
                await bus.emit_event("transcript", {
                    "text": reply, "speaker": "PILOT", "role": "assistant",
                    "confidence": 1.0, "timestamp": time.time(),
                }, job.session_id)
                asyncio.create_task(_speak(reply, job.session_id))
            else:
                await session_manager.transition(job.session_id, SessionState.LISTENING)


async def _speak(text: str, session_id: str):
    from services.tts import tts_to_bytes
    from queues.bus import bus
    from core.session_manager import session_manager, SessionState
    try:
        data, mime = await tts_to_bytes(text)
        if data:
            b64 = base64.b64encode(data).decode("ascii")
            await bus.emit_event("tts_audio", {"b64": b64, "mime": mime}, session_id)
    except Exception as e:
        logger.error(f"Speak error: {e}")
    finally:
        await session_manager.transition(session_id, SessionState.LISTENING)


bg_supervisor = BGSupervisor()
