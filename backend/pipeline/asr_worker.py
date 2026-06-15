"""
ASR Worker — faster-whisper.
Fix: _persist called with loop reference, not create_task from thread context.
"""
import asyncio, logging, time
from queues.bus import QueueBus, LabeledTurn, TranscriptSpan

logger = logging.getLogger("pilot.asr")


class ASRWorker:
    def __init__(self, bus: QueueBus):
        self.bus = bus
        self._loop: asyncio.AbstractEventLoop | None = None

    def _load(self):
        from services.stt import whisper_provider
        whisper_provider.load()

    async def run(self):
        self._loop = asyncio.get_running_loop()
        await asyncio.to_thread(self._load)
        logger.info("ASR worker started")
        while True:
            turn: LabeledTurn = await self.bus.labeled_turn_q.get()
            try:
                await self._process(turn)
            except Exception as e:
                logger.error(f"ASR error: {e}", exc_info=True)

    async def _process(self, turn: LabeledTurn):
        from services.stt import whisper_provider
        from core.session_manager import session_manager, SessionState
        from core.session_state import get_state

        await session_manager.transition(turn.session_id, SessionState.PROCESSING)

        text = await whisper_provider.transcribe(turn.pcm)
        if not text.strip():
            await session_manager.transition(turn.session_id, SessionState.LISTENING)
            return

        span = TranscriptSpan(
            text=text, session_id=turn.session_id,
            speaker_id=turn.speaker_id, role=turn.role,
            confidence=turn.confidence, timestamp=turn.timestamp,
        )

        get_state(turn.session_id).add_span({
            "speaker": turn.speaker_id, "role": turn.role,
            "text": text, "confidence": turn.confidence
        })

        # Emit to browser
        logger.info(f"[{turn.session_id[:8]}] transcript → '{text[:60]}' speaker={turn.speaker_id}")
        await self.bus.emit_event("transcript", {
            "text":       text,
            "speaker":    turn.speaker_id or "You",
            "role":       turn.role or "user",
            "confidence": round(turn.confidence, 3),
            "timestamp":  turn.timestamp,
        }, turn.session_id)

        # Persist — await directly (not create_task) so it runs in this coroutine
        await _persist(span)

        await self.bus.transcript_q.put(span)
        await session_manager.transition(turn.session_id, SessionState.LISTENING)


async def _persist(span: TranscriptSpan):
    from db.engine import AsyncSessionLocal
    from db.models import TranscriptLog
    try:
        async with AsyncSessionLocal() as db:
            db.add(TranscriptLog(
                session_id=span.session_id, speaker_id=span.speaker_id,
                role=span.role, text=span.text,
                confidence=span.confidence, timestamp=span.timestamp,
            ))
            await db.commit()
            logger.debug(f"Persisted: [{span.speaker_id}] {span.text[:50]}")
    except Exception as e:
        logger.error(f"Persist failed: {e}", exc_info=True)
