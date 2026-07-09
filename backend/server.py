"""FastAPI application for the AI-First CRM HCP module."""
from __future__ import annotations

import json
import logging
import os
from contextlib import asynccontextmanager
from pathlib import Path
from typing import List

from dotenv import load_dotenv
from fastapi import APIRouter, Depends, FastAPI, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.middleware.cors import CORSMiddleware

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

from agent import run_agent  # noqa: E402
from db import get_session, init_db, SessionLocal  # noqa: E402
from models import HCP, Interaction, Material, Sample, ChatMessage  # noqa: E402
from schemas import (  # noqa: E402
    AgentRequest,
    HCPCreate,
    HCPOut,
    InteractionCreate,
    InteractionOut,
    InteractionUpdate,
    MaterialOut,
    SampleOut,
)

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s | %(message)s")
logger = logging.getLogger("hcp-crm")


SEED_HCPS = [
    ("Dr. Priya Sharma", "Cardiologist", "Apollo Hospital", "Mumbai"),
    ("Dr. Arjun Mehta", "Endocrinologist", "Fortis Escorts", "Delhi"),
    ("Dr. Nisha Rao", "General Physician", "Manipal Hospital", "Bengaluru"),
    ("Dr. Kabir Patel", "Oncologist", "Tata Memorial", "Mumbai"),
    ("Dr. Sara Iyer", "Pediatrician", "Rainbow Children's", "Hyderabad"),
]
SEED_MATERIALS = [
    ("Cardio-X Patient Brochure", "Brochure"),
    ("Clinical Study — GLP-1 Trial 2025", "Study"),
    ("Dosing Reference Card", "Reference"),
    ("Onco-Rx MOA Deck", "Slide Deck"),
]
SEED_SAMPLES = [
    ("Cardio-X 10mg", "10 mg × 7"),
    ("Insulex Pen", "3 mL × 1"),
    ("Pedi-Cold Syrup", "60 mL × 1"),
]


async def seed_if_empty() -> None:
    async with SessionLocal() as session:
        n = (await session.execute(select(HCP))).scalars().first()
        if not n:
            session.add_all([HCP(name=n_, specialty=s, institution=i, city=c) for n_, s, i, c in SEED_HCPS])
        m = (await session.execute(select(Material))).scalars().first()
        if not m:
            session.add_all([Material(name=n_, category=c) for n_, c in SEED_MATERIALS])
        sm = (await session.execute(select(Sample))).scalars().first()
        if not sm:
            session.add_all([Sample(name=n_, dosage=d) for n_, d in SEED_SAMPLES])
        await session.commit()


@asynccontextmanager
async def lifespan(app: FastAPI):
    await init_db()
    await seed_if_empty()
    logger.info("DB ready. LLM=%s / model=%s", os.environ.get("LLM_PROVIDER"), os.environ.get("LLM_MODEL"))
    yield


app = FastAPI(title="AI-First CRM — HCP Module", lifespan=lifespan)
api = APIRouter(prefix="/api")


# ----- Health -------------------------------------------------------------

@api.get("/")
async def health() -> dict:
    return {
        "status": "ok",
        "llm_provider": os.environ.get("LLM_PROVIDER"),
        "llm_model": os.environ.get("LLM_MODEL"),
    }


# ----- HCPs ---------------------------------------------------------------

@api.get("/hcps", response_model=List[HCPOut])
async def list_hcps(session: AsyncSession = Depends(get_session)):
    rows = (await session.execute(select(HCP).order_by(HCP.name))).scalars().all()
    return rows


@api.post("/hcps", response_model=HCPOut)
async def create_hcp(body: HCPCreate, session: AsyncSession = Depends(get_session)):
    row = HCP(**body.model_dump())
    session.add(row)
    await session.commit()
    await session.refresh(row)
    return row


# ----- Materials & Samples ------------------------------------------------

@api.get("/materials", response_model=List[MaterialOut])
async def list_materials(session: AsyncSession = Depends(get_session)):
    return (await session.execute(select(Material).order_by(Material.name))).scalars().all()


@api.get("/samples", response_model=List[SampleOut])
async def list_samples(session: AsyncSession = Depends(get_session)):
    return (await session.execute(select(Sample).order_by(Sample.name))).scalars().all()


# ----- Interactions -------------------------------------------------------

@api.get("/interactions", response_model=List[InteractionOut])
async def list_interactions(session: AsyncSession = Depends(get_session)):
    rows = (await session.execute(select(Interaction).order_by(Interaction.created_at.desc()))).scalars().all()
    return rows


@api.get("/interactions/{interaction_id}", response_model=InteractionOut)
async def get_interaction(interaction_id: str, session: AsyncSession = Depends(get_session)):
    row = await session.get(Interaction, interaction_id)
    if not row:
        raise HTTPException(404, "Interaction not found")
    return row


@api.post("/interactions", response_model=InteractionOut)
async def create_interaction(body: InteractionCreate, session: AsyncSession = Depends(get_session)):
    hcp = await session.get(HCP, body.hcp_id)
    if not hcp:
        raise HTTPException(400, "hcp_id does not exist")
    row = Interaction(**body.model_dump())
    session.add(row)
    await session.commit()
    await session.refresh(row)
    return row


@api.patch("/interactions/{interaction_id}", response_model=InteractionOut)
async def update_interaction(interaction_id: str, body: InteractionUpdate, session: AsyncSession = Depends(get_session)):
    row = await session.get(Interaction, interaction_id)
    if not row:
        raise HTTPException(404, "Interaction not found")
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(row, k, v)
    await session.commit()
    await session.refresh(row)
    return row


@api.delete("/interactions/{interaction_id}")
async def delete_interaction(interaction_id: str, session: AsyncSession = Depends(get_session)):
    row = await session.get(Interaction, interaction_id)
    if not row:
        raise HTTPException(404, "Interaction not found")
    await session.delete(row)
    await session.commit()
    return {"ok": True}


# ----- LangGraph Agent (SSE stream) --------------------------------------

@api.post("/agent/chat")
async def agent_chat(body: AgentRequest):
    """Runs the LangGraph agent and streams events as Server-Sent Events."""
    async def _persist(role: str, content: str, tool: str = "") -> None:
        async with SessionLocal() as s:
            s.add(ChatMessage(session_id=body.session_id, role=role, content=content, tool_name=tool))
            await s.commit()

    await _persist("user", body.message)

    async def event_stream():
        try:
            async for ev in run_agent(body.model_dump()):
                yield f"data: {json.dumps(ev)}\n\n"
                if ev.get("type") == "final":
                    await _persist("assistant", ev.get("content", ""), tool=(ev.get("tool") or ""))
                elif ev.get("type") == "tool_call":
                    await _persist("tool", json.dumps(ev.get("data", {}))[:1500], tool=(ev.get("tool") or ""))
        except Exception as e:  # noqa: BLE001
            logger.exception("Agent error")
            yield f"data: {json.dumps({'type': 'error', 'content': str(e)})}\n\n"
        yield "data: [DONE]\n\n"

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@api.get("/agent/history/{session_id}")
async def agent_history(session_id: str, session: AsyncSession = Depends(get_session)):
    rows = (await session.execute(
        select(ChatMessage).where(ChatMessage.session_id == session_id).order_by(ChatMessage.created_at)
    )).scalars().all()
    return [{"role": r.role, "content": r.content, "tool": r.tool_name, "created_at": r.created_at.isoformat()} for r in rows]


app.include_router(api)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get("CORS_ORIGINS", "*").split(","),
    allow_methods=["*"],
    allow_headers=["*"],
)
