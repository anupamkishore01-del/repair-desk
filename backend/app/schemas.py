from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

StatusType = Literal["logged", "assigned", "diagnosing", "awaiting_parts", "ready", "handed_back"]
PriorityType = Literal["low", "normal", "high", "urgent"]
NoteType = Literal["general", "diagnosis", "parts", "handover"]


class TicketHistoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    ticket_id: int
    changed_by: str
    field_name: str
    old_value: str | None
    new_value: str | None
    note: str | None
    changed_at: datetime


class RepairNoteOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    ticket_id: int
    author: str
    note_type: str
    body: str
    created_at: datetime


class TicketSummaryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    ticket_ref: str
    device: str
    issue: str
    owner_alias: str
    technician: str | None
    status: StatusType
    priority: PriorityType
    diagnosis: str
    handover_note: str
    version: int
    updated_by: str
    created_at: datetime
    updated_at: datetime


class TicketDetailOut(TicketSummaryOut):
    allowed_transitions: list[StatusType]
    history_entries: list[TicketHistoryOut]
    repair_notes: list[RepairNoteOut]


class TicketListResponse(BaseModel):
    items: list[TicketSummaryOut]
    total: int
    page: int
    page_size: int
    total_pages: int


class TicketCreateIn(BaseModel):
    device: str = Field(min_length=2, max_length=160)
    issue: str = Field(min_length=3, max_length=2000)
    owner_alias: str = Field(min_length=2, max_length=80)
    technician: str | None = Field(default=None, max_length=80)
    priority: PriorityType = "normal"
    actor: str = Field(default="Intake Desk", min_length=1, max_length=80)


class TicketUpdateIn(BaseModel):
    version: int = Field(ge=1)
    actor: str = Field(min_length=1, max_length=80)
    technician: str | None = Field(default=None, max_length=80)
    priority: PriorityType | None = None
    status: StatusType | None = None
    diagnosis: str | None = None
    handover_note: str | None = None
    new_note: str | None = Field(default=None, max_length=2000)
    new_note_type: NoteType = "general"


class QuickAssignIn(BaseModel):
    version: int = Field(ge=1)
    actor: str = Field(min_length=1, max_length=80)
    technician: str = Field(min_length=1, max_length=80)


class ConflictPayload(BaseModel):
    code: str = "version_conflict"
    message: str
    server_ticket: TicketDetailOut
