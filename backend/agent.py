"""LangGraph agent orchestrating 5 CRM tools.

Flow:
  START -> classify (LLM decides which tool to use, or "chat")
        -> tool_node (executes chosen tool)
        -> respond   (LLM produces user-facing message)
        -> END

Tools:
  1. log_interaction       — persist a new interaction
  2. edit_interaction      — update an existing interaction
  3. summarize_interaction — LLM-generated summary + entity extraction
  4. analyze_sentiment     — LLM-classified sentiment + rationale
  5. suggest_follow_up     — LLM-suggested next steps
"""
from __future__ import annotations

import json
from datetime import date as _date
from typing import Any, AsyncIterator, Optional, TypedDict

from langgraph.graph import StateGraph, END
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from db import SessionLocal
from llm import llm_complete
from models import HCP, Interaction


# ----- Graph state -------------------------------------------------------

class AgentState(TypedDict, total=False):
    session_id: str
    message: str
    context_hcp_id: Optional[str]
    context_interaction_id: Optional[str]
    plan: dict           # {"tool": str, "args": dict, "reasoning": str}
    tool_result: dict    # {"ok": bool, "data": ...}
    final_text: str
    events: list         # emitted events for the SSE stream


# ----- Individual tools --------------------------------------------------

async def _get_or_create_hcp(session: AsyncSession, name: str, hcp_id: Optional[str] = None) -> HCP:
    if hcp_id:
        obj = await session.get(HCP, hcp_id)
        if obj:
            return obj
    q = await session.execute(select(HCP).where(HCP.name == name))
    obj = q.scalar_one_or_none()
    if obj:
        return obj
    obj = HCP(name=name or "Unknown HCP")
    session.add(obj)
    await session.flush()
    return obj


async def tool_log_interaction(args: dict, ctx: AgentState) -> dict:
    """Persist a new interaction row. args can be partial — sensible defaults applied."""
    async with SessionLocal() as session:
        hcp_id = args.get("hcp_id") or ctx.get("context_hcp_id")
        hcp_name = args.get("hcp_name") or ""
        if not hcp_id and not hcp_name:
            return {"ok": False, "error": "hcp_name or hcp_id is required"}
        hcp = await _get_or_create_hcp(session, hcp_name, hcp_id)

        row = Interaction(
            hcp_id=hcp.id,
            interaction_type=args.get("interaction_type", "Meeting"),
            date=args.get("date") or _date.today().isoformat(),
            time=args.get("time", "09:00"),
            attendees=args.get("attendees", []),
            topics=args.get("topics", []),
            materials_shared=args.get("materials_shared", []),
            samples_distributed=args.get("samples_distributed", []),
            sentiment=args.get("sentiment", "Neutral"),
            key_outcomes=args.get("key_outcomes", ""),
            follow_up_actions=args.get("follow_up_actions", ""),
            ai_summary=args.get("ai_summary", ""),
            voice_transcript=args.get("voice_transcript", ""),
        )
        session.add(row)
        await session.commit()
        await session.refresh(row)
        return {"ok": True, "interaction_id": row.id, "hcp_id": hcp.id, "hcp_name": hcp.name}


async def tool_edit_interaction(args: dict, ctx: AgentState) -> dict:
    interaction_id = args.get("interaction_id") or ctx.get("context_interaction_id")
    if not interaction_id:
        return {"ok": False, "error": "interaction_id is required"}
    async with SessionLocal() as session:
        row = await session.get(Interaction, interaction_id)
        if not row:
            return {"ok": False, "error": f"interaction {interaction_id} not found"}
        updatable = {
            "interaction_type", "date", "time", "attendees", "topics",
            "materials_shared", "samples_distributed", "sentiment",
            "key_outcomes", "follow_up_actions", "ai_summary", "voice_transcript",
        }
        for k, v in args.items():
            if k in updatable and v is not None:
                setattr(row, k, v)
        await session.commit()
        await session.refresh(row)
        return {"ok": True, "interaction_id": row.id, "updated_fields": [k for k in args if k in updatable]}


async def tool_summarize_interaction(args: dict, ctx: AgentState) -> dict:
    """LLM summary + light entity extraction from raw transcript/notes."""
    raw = args.get("text") or ctx.get("message", "")
    sys = (
        "You are a pharma sales assistant. Given a rep's raw notes or a voice transcript of "
        "an HCP interaction, produce a concise structured JSON with keys: "
        "summary (2-3 sentences), topics (array of short strings), attendees (array of names), "
        "materials_shared (array), samples_distributed (array), key_outcomes (string). "
        "Only output valid JSON, no prose."
    )
    text = await llm_complete(sys, raw, session_id=ctx.get("session_id", "sum"))
    # Best-effort JSON parse — fall back to a plain-summary object.
    parsed: dict[str, Any]
    try:
        text_clean = text.strip().lstrip("```json").lstrip("```").rstrip("```")
        parsed = json.loads(text_clean)
    except Exception:
        parsed = {"summary": text, "topics": [], "attendees": [], "materials_shared": [], "samples_distributed": [], "key_outcomes": ""}
    return {"ok": True, **parsed}


async def tool_analyze_sentiment(args: dict, ctx: AgentState) -> dict:
    raw = args.get("text") or ctx.get("message", "")
    sys = (
        "Classify the HCP's overall sentiment during the described interaction as exactly one of: "
        "Positive, Neutral, Negative. Respond with strict JSON: "
        '{"sentiment": "...", "confidence": 0.0-1.0, "rationale": "one short sentence"}'
    )
    text = await llm_complete(sys, raw, session_id=ctx.get("session_id", "sen"))
    try:
        text_clean = text.strip().lstrip("```json").lstrip("```").rstrip("```")
        parsed = json.loads(text_clean)
        s = parsed.get("sentiment", "Neutral").capitalize()
        if s not in {"Positive", "Neutral", "Negative"}:
            s = "Neutral"
        parsed["sentiment"] = s
    except Exception:
        parsed = {"sentiment": "Neutral", "confidence": 0.5, "rationale": text[:180]}
    return {"ok": True, **parsed}


async def tool_suggest_follow_up(args: dict, ctx: AgentState) -> dict:
    raw = args.get("text") or ctx.get("message", "")
    sys = (
        "You are helping a pharma field rep plan next steps after an HCP interaction. "
        "Return strict JSON with keys: "
        'follow_up_actions (array of 3-5 short imperative items), '
        'suggested_date (ISO date string, within the next 14 days), '
        'priority (Low|Medium|High).'
    )
    text = await llm_complete(sys, raw, session_id=ctx.get("session_id", "fol"))
    try:
        text_clean = text.strip().lstrip("```json").lstrip("```").rstrip("```")
        parsed = json.loads(text_clean)
    except Exception:
        parsed = {"follow_up_actions": [text], "suggested_date": _date.today().isoformat(), "priority": "Medium"}
    return {"ok": True, **parsed}


TOOL_REGISTRY = {
    "log_interaction": tool_log_interaction,
    "edit_interaction": tool_edit_interaction,
    "summarize_interaction": tool_summarize_interaction,
    "analyze_sentiment": tool_analyze_sentiment,
    "suggest_follow_up": tool_suggest_follow_up,
}


TOOL_DESCRIPTIONS = """
Available tools (choose exactly ONE, or "chat" if none apply):
- log_interaction: persist a NEW interaction. args: hcp_name?, hcp_id?, interaction_type, date, time, attendees[], topics[], materials_shared[], samples_distributed[], sentiment, key_outcomes, follow_up_actions
- edit_interaction: update an EXISTING interaction. args: interaction_id, plus any field to change
- summarize_interaction: produce a concise summary + entity extraction from raw notes/transcript. args: text
- analyze_sentiment: classify HCP sentiment. args: text
- suggest_follow_up: propose 3-5 follow-up actions. args: text
"""


# ----- Graph nodes -------------------------------------------------------

async def classify_node(state: AgentState) -> AgentState:
    sys = (
        "You are the routing brain of an HCP CRM agent. Decide which tool best handles "
        "the user's request. Return STRICT JSON only, no prose: "
        '{"tool": "<tool_name_or_chat>", "args": {..}, "reasoning": "one sentence"}. '
        + TOOL_DESCRIPTIONS
    )
    ctx_hint = ""
    if state.get("context_interaction_id"):
        ctx_hint = f'\nContext: user is currently viewing interaction_id={state["context_interaction_id"]}.'
    if state.get("context_hcp_id"):
        ctx_hint += f'\nContext: current hcp_id={state["context_hcp_id"]}.'
    user = f'User message: """{state["message"]}"""{ctx_hint}'
    text = await llm_complete(sys, user, session_id=state.get("session_id", "cls") + "-cls")
    plan: dict
    try:
        clean = text.strip().lstrip("```json").lstrip("```").rstrip("```")
        plan = json.loads(clean)
    except Exception:
        plan = {"tool": "chat", "args": {}, "reasoning": "fallback"}
    if plan.get("tool") not in TOOL_REGISTRY and plan.get("tool") != "chat":
        plan["tool"] = "chat"
    state["plan"] = plan
    state.setdefault("events", []).append({"type": "tool_call", "tool": plan.get("tool"), "data": plan})
    return state


async def tool_node(state: AgentState) -> AgentState:
    plan = state.get("plan") or {}
    tool_name = plan.get("tool")
    if tool_name in TOOL_REGISTRY:
        result = await TOOL_REGISTRY[tool_name](plan.get("args", {}) or {}, state)
    else:
        result = {"ok": True, "chat": True}
    state["tool_result"] = result
    state.setdefault("events", []).append({"type": "tool_result", "tool": tool_name, "data": result})
    return state


async def respond_node(state: AgentState) -> AgentState:
    plan = state.get("plan") or {}
    tool_name = plan.get("tool", "chat")
    result = state.get("tool_result") or {}
    sys = (
        "You are the AI Assistant inside a pharma CRM. Speak to a field rep. Be concise, "
        "warm, and professional. Prefer short paragraphs and bullet points. Never invent "
        "database IDs; if a tool succeeded, briefly confirm what happened."
    )
    prompt = (
        f'User said: "{state["message"]}"\n'
        f'Tool used: {tool_name}\n'
        f'Tool result: {json.dumps(result)[:1500]}\n\n'
        "Write the reply the user should see now."
    )
    text = await llm_complete(sys, prompt, session_id=state.get("session_id", "rsp") + "-rsp")
    state["final_text"] = text
    state.setdefault("events", []).append({"type": "final", "content": text})
    return state


# ----- Compile graph -----------------------------------------------------

def build_graph():
    g = StateGraph(AgentState)
    g.add_node("classify", classify_node)
    g.add_node("tool", tool_node)
    g.add_node("respond", respond_node)
    g.set_entry_point("classify")
    g.add_edge("classify", "tool")
    g.add_edge("tool", "respond")
    g.add_edge("respond", END)
    return g.compile()


GRAPH = build_graph()


async def run_agent(payload: dict) -> AsyncIterator[dict]:
    """Runs the graph and yields events sequentially."""
    state: AgentState = {
        "session_id": payload.get("session_id", "default"),
        "message": payload["message"],
        "context_hcp_id": payload.get("context_hcp_id"),
        "context_interaction_id": payload.get("context_interaction_id"),
        "events": [],
    }
    # Execute the graph — this drives the classify → tool → respond flow.
    result: AgentState = await GRAPH.ainvoke(state)
    for ev in result.get("events", []):
        yield ev
