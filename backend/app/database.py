"""SQLAlchemy database setup and ORM models for Water Intelligence."""

import os
from datetime import datetime, timezone
from pathlib import Path
from sqlalchemy import Column, DateTime, Float, Integer, String, Text, create_engine
from sqlalchemy.orm import declarative_base, sessionmaker

ROOT_DIR = Path(__file__).resolve().parent.parent.parent
DEFAULT_DB_PATH = ROOT_DIR / "data" / "water_intelligence.db"
DATABASE_URL = os.environ.get("DATABASE_URL", f"sqlite:///{DEFAULT_DB_PATH}")

connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}
engine = create_engine(DATABASE_URL, connect_args=connect_args)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


class Incident(Base):
    __tablename__ = "incidents"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(200), nullable=False)
    asset_id = Column(String(64), nullable=False, index=True)
    asset_kind = Column(String(32), nullable=False, default="pipe")
    detection_type = Column(String(48), nullable=False, default="model_suspicion")
    status = Column(String(32), nullable=False, default="new")
    severity = Column(String(32), nullable=False, default="medium")
    confidence = Column(Float, nullable=True)
    model_version = Column(String(64), nullable=True)
    provenance = Column(String(32), nullable=False, default="derived")
    evidence_json = Column(Text, nullable=True)
    status_history_json = Column(Text, nullable=True)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime, nullable=False, default=lambda: datetime.now(timezone.utc))
    updated_at = Column(DateTime, nullable=False, default=lambda: datetime.now(timezone.utc))


def init_db() -> None:
    DEFAULT_DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    Base.metadata.create_all(bind=engine)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
