"""Pydantic request/response schemas."""
from __future__ import annotations

from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel, Field, ConfigDict


class HCPOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    name: str
    specialty: str = ""
    institution: str = ""
    city: str = ""


class HCPCreate(BaseModel):
    name: str
    specialty: str = ""
    institution: str = ""
    city: str = ""


class MaterialOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    name: str
    category: str = "Brochure"


class SampleOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    name: str
    dosage: str = ""


class InteractionBase(BaseModel):
    hcp_id: str
    interaction_type: str = "Meeting"
    date: str
    time: str = "09:00"
    attendees: List[str] = Field(default_factory=list)
    topics: List[str] = Field(default_factory=list)
    materials_shared: List[str] = Field(default_factory=list)
    samples_distributed: List[str] = Field(default_factory=list)
    sentiment: str = "Neutral"
    key_outcomes: str = ""
    follow_up_actions: str = ""
    ai_summary: str = ""
    voice_transcript: str = ""


class InteractionCreate(InteractionBase):
    pass


class InteractionUpdate(BaseModel):
    interaction_type: Optional[str] = None
    date: Optional[str] = None
    time: Optional[str] = None
    attendees: Optional[List[str]] = None
    topics: Optional[List[str]] = None
    materials_shared: Optional[List[str]] = None
    samples_distributed: Optional[List[str]] = None
    sentiment: Optional[str] = None
    key_outcomes: Optional[str] = None
    follow_up_actions: Optional[str] = None
    ai_summary: Optional[str] = None
    voice_transcript: Optional[str] = None


class InteractionOut(InteractionBase):
    model_config = ConfigDict(from_attributes=True)
    id: str
    created_at: datetime
    updated_at: datetime


class AgentRequest(BaseModel):
    session_id: str = "default"
    message: str
    # Optional context — currently editing which interaction / hcp
    context_hcp_id: Optional[str] = None
    context_interaction_id: Optional[str] = None


class AgentEvent(BaseModel):
    """One step emitted by the LangGraph agent (streamed as JSON lines)."""
    type: str  # "text" | "tool_call" | "tool_result" | "final" | "error"
    content: str = ""
    tool: Optional[str] = None
    data: Optional[dict] = None
