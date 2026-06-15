"""PPT tools — navigate + jump to slide by number or title + summarize."""
import asyncio, logging
logger = logging.getLogger("pilot.tools.ppt")


async def ppt_navigate(args: dict, session_id: str) -> dict:
    direction = args.get("direction", "next")
    from queues.bus import bus
    await bus.emit_event("ppt_command", {"action": direction}, session_id)
    return {"status": "ok", "direction": direction}


async def ppt_jump_to_title(args: dict, session_id: str) -> dict:
    query        = args.get("query", "")
    slide_number = args.get("slide_number")   # already 0-indexed if from keyword fallback
    from queues.bus import bus

    # If explicit slide number given, use directly
    if slide_number is not None:
        idx = int(slide_number)
        await bus.emit_event("ppt_command", {"action": "goto", "index": idx}, session_id)
        return {"status": "ok", "index": idx, "title": f"Slide {idx+1}"}

    # Otherwise fuzzy match against uploaded slides
    # Fall back to "default" key for slides uploaded before session started
    from api.ppt import _slide_store
    import re
    slides = _slide_store.get(session_id, []) or _slide_store.get("default", [])
    q = query.lower()

    # Numeric match in query
    m = re.search(r'\b(\d+)\b', q)
    if m:
        idx = int(m.group(1)) - 1
        if 0 <= idx < max(len(slides), 50):
            await bus.emit_event("ppt_command", {"action": "goto", "index": idx}, session_id)
            return {"status": "ok", "index": idx}

    # Title fuzzy match
    best_idx, best_score = 0, 0
    for s in slides:
        score = sum(1 for w in q.split() if w in s.get("title","").lower())
        if score > best_score:
            best_score = score; best_idx = s["index"]

    await bus.emit_event("ppt_command", {"action": "goto", "index": best_idx}, session_id)
    return {"status": "ok", "index": best_idx}


async def ppt_delete_slide(args: dict, session_id: str) -> dict:
    from queues.bus import bus
    await bus.emit_event("ppt_command", {"action": "delete"}, session_id)
    return {"status": "ok", "spoken_reply": "Deleting the current slide now."}


async def ppt_summarize(args: dict, session_id: str) -> dict:
    from api.ppt import _slide_store
    # Fall back to "default" key for slides uploaded before session started
    slides = _slide_store.get(session_id, []) or _slide_store.get("default", [])
    if not slides:
        return {"spoken_reply": "No presentation is loaded yet. Please upload a PowerPoint file first."}

    lines = []
    for s in slides:
        title = s.get("title", f"Slide {s['index']+1}")
        notes = s.get("notes", "")
        lines.append(f"Slide {s['index']+1}: {title}" + (f" — {notes}" if notes else ""))

    content = "\n".join(lines)
    summary = await _summarize_ollama(content)
    return {"spoken_reply": summary}


async def _summarize_ollama(content: str) -> str:
    def _call() -> str:
        import ollama
        from core.config import settings
        resp = ollama.chat(
            model=settings.OLLAMA_MODEL,
            messages=[
                {"role": "system", "content":
                    "You are a helpful voice assistant. Summarize the presentation in 4-6 natural spoken sentences. "
                    "Mention the main topics and key points. No markdown, no bullet points — plain conversational speech only."},
                {"role": "user", "content": f"Summarize this presentation:\n\n{content[:3000]}"},
            ],
            think=False,
            options={"num_predict": 220},
            stream=False,
        )
        if isinstance(resp, dict):
            return resp["message"]["content"].strip()
        return resp.message.content.strip()

    try:
        return await asyncio.to_thread(_call)
    except Exception as e:
        logger.error(f"ppt_summarize ollama error: {e}")
        return "I wasn't able to summarize the presentation right now. Please try again."
