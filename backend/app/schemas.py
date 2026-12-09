"""Pydantic schemas for Water Intelligence API."""

from datetime import datetime
from typing import Optional
from pydantic import BaseModel, Field


ALLOWED_STATUSES = "^(new|investigating|confirmed|dismissed|resolved)$"


class IncidentCreate(BaseModel):
    title: str = Field(..., min_length=3, max_length=200)
    asset_id: str = Field(..., min_length=1, max_length=64)
    asset_kind: str = Field(default="pipe")
    detection_type: str = Field(default="model_suspicion")
    severity: str = Field(default="medium")
    confidence: Optional[float] = Field(default=None, ge=0.0, le=1.0)
    model_version: Optional[str] = None
    provenance: str = Field(default="derived")
    evidence_json: Optional[str] = None
    notes: Optional[str] = None


class IncidentUpdate(BaseModel):
    status: Optional[str] = Field(default=None, pattern=ALLOWED_STATUSES)
    severity: Optional[str] = None
    notes: Optional[str] = None


class IncidentOut(BaseModel):
    id: int
    title: str
    asset_id: str
    asset_kind: str
    detection_type: str
    status: str
    severity: str
    confidence: Optional[float] = None
    model_version: Optional[str] = None
    provenance: str
    evidence_json: Optional[str] = None
    status_history_json: Optional[str] = None
    notes: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class InferenceRequest(BaseModel):
    split: str = Field(default="test_2019", pattern="^(train_2018|test_2019)$")
    row_index: int = Field(default=0, ge=0, lt=105120)
    top_k: int = Field(default=5, ge=1, le=20)


class SimulationRunRequest(BaseModel):
    scenario_type: str = Field(default="abrupt_leak", pattern="^(abrupt_leak|pipe_closure|demand_surge)$")
    pipe_id: str = Field(default="p227", min_length=1, max_length=32)
    leak_area_m2: float = Field(default=0.001, ge=0.00005, le=0.01)
    start_hour: int = Field(default=6, ge=1, le=20)
    end_hour: int = Field(default=18, ge=2, le=24)
    demand_multiplier: float = Field(default=1.35, ge=0.5, le=2.5)
    duration_hours: int = Field(default=24, ge=6, le=24)
