"""SQLAlchemy async engine + session for MySQL (works with any SQL DB URL)."""
from __future__ import annotations

import os
from typing import AsyncGenerator

from dotenv import load_dotenv
from sqlalchemy.ext.asyncio import (
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.orm import DeclarativeBase

# Load environment variables from .env
load_dotenv()

# Get database URL
DATABASE_URL = os.environ["DATABASE_URL"]

# Create async engine
engine = create_async_engine(
    DATABASE_URL,
    echo=False,
    pool_pre_ping=True,
)

# Session factory
SessionLocal = async_sessionmaker(
    bind=engine,
    expire_on_commit=False,
    class_=AsyncSession,
)


class Base(DeclarativeBase):
    """Base class for all SQLAlchemy models."""
    pass


async def get_session() -> AsyncGenerator[AsyncSession, None]:
    """Dependency that provides an async database session."""
    async with SessionLocal() as session:
        yield session


async def init_db() -> None:
    """Create all database tables."""
    # Import models so metadata is populated before create_all
    from models import ChatMessage, HCP, Interaction, Material, Sample  # noqa: F401

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)