"""
Background agent — Gemini (primary) → Groq (fallback) → tool-only (stub).
Uses API keys from .env: GEMINI_API_KEY, GROQ_API_KEY
"""
import logging, json
from core.config import settings

logger = logging.getLogger("pilot.bg_agent")

AGENT_SYSTEM = """You are PILOT's background agent. A tool has been called and returned a result.
Generate a concise, natural spoken response (2-3 sentences max) summarising the result for the user.
Be conversational, helpful, and specific. No markdown, no lists — just natural speech."""


async def _gemini_reply(tool: str, result: dict, context: list) -> str | None:
    if not settings.GEMINI_API_KEY:
        return None
    try:
        import google.generativeai as genai
        genai.configure(api_key=settings.GEMINI_API_KEY)
        model = genai.GenerativeModel("gemini-2.0-flash")
        prompt = (f"Tool called: {tool}\n"
                  f"Result: {json.dumps(result, indent=2)[:800]}\n\n"
                  f"Generate a natural spoken summary for the user:")
        resp = await model.generate_content_async(prompt)
        return resp.text.strip()
    except Exception as e:
        logger.warning(f"Gemini reply failed: {e}")
        return None


async def _groq_reply(tool: str, result: dict) -> str | None:
    if not settings.GROQ_API_KEY:
        return None
    try:
        from groq import AsyncGroq
        client = AsyncGroq(api_key=settings.GROQ_API_KEY)
        prompt = (f"Tool: {tool}\nResult: {json.dumps(result)[:600]}\n"
                  f"Summarise in 2 sentences naturally for a voice assistant user:")
        resp = await client.chat.completions.create(
            model="llama-3.1-8b-instant",
            messages=[
                {"role": "system", "content": AGENT_SYSTEM},
                {"role": "user",   "content": prompt}
            ],
            max_tokens=120,
        )
        return resp.choices[0].message.content.strip()
    except Exception as e:
        logger.warning(f"Groq reply failed: {e}")
        return None


async def generate_reply(tool: str, result: dict, context: list = []) -> str | None:
    """Try Gemini → Groq → None (fallback to hardcoded in bg_supervisor)."""
    reply = await _gemini_reply(tool, result, context)
    if reply:
        logger.info(f"Gemini reply for {tool}: {reply[:60]}")
        return reply
    reply = await _groq_reply(tool, result)
    if reply:
        logger.info(f"Groq reply for {tool}: {reply[:60]}")
        return reply
    return None
