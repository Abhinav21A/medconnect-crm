from __future__ import annotations

import asyncio
import os

from dotenv import load_dotenv
from google import genai
from google.genai import types

load_dotenv()

API_KEY = os.getenv("GEMINI_API_KEY")

if not API_KEY:
    raise RuntimeError("GEMINI_API_KEY not found in .env")

MODEL = os.getenv("LLM_MODEL", "gemini-2.5-pro")

client = genai.Client(api_key=API_KEY)


async def llm_complete(
    system_message: str,
    user_text: str,
    session_id: str = "default",
) -> str:
    """
    Compatible replacement for the old Emergent SDK.
    """

    def generate():
        response = client.models.generate_content(
            model=MODEL,
            contents=user_text,
            config=types.GenerateContentConfig(
                system_instruction=system_message,
                temperature=0.3,
            ),
        )

        return response.text or ""

    return await asyncio.to_thread(generate)


async def llm_stream(
    system_message: str,
    user_text: str,
    session_id: str,
):
    """
    Streaming wrapper compatible with the existing agent.py
    """

    text = await llm_complete(system_message, user_text, session_id)

    for token in text.split():
        yield token + " "
        await asyncio.sleep(0)