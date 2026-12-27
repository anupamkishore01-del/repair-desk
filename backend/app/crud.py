"""Database operations with atomic optimistic locking and transactional history."""

import math
from datetime import UTC, datetime

from sqlalchemy import func, or_, select, update
from sqlalchemy.orm import Session, selectinload

from app.models import RepairNote, Ticket, TicketHistory
from app.schemas import TicketCreateIn, TicketDetailOut, TicketUpdateIn
from app.transitions import ALLOWED_TRANSITIONS, validate_transition


class NotFoundError(Exception):
    pass


class ConflictError(Exception):
    def __init__(self, server_ticket: TicketDetailOut):
        self.server_ticket = server_ticket
        super().__init__("Ticket was modified by another operator.")


def to_ticket_detail(ticket: Ticket) -> TicketDetailOut:
    allowed = list(ALLOWED_TRANSITIONS.get(ticket.status, ()))
    return TicketDetailOut(
        id=ticket.id,
        ticket_ref=ticket.ticket_ref,
        device=ticket.device,
        issue=ticket.issue,
        owner_alias=ticket.owner_alias,
        technician=ticket.technician,
        status=ticket.status,  # type: ignore[arg-type]
        priority=ticket.priority,  # type: ignore[arg-type]
        diagnosis=ticket.diagnosis,
        handover_note=ticket.handover_note,
        version=ticket.version,
        updated_by=ticket.updated_by,
        created_at=ticket.created_at,
        updated_at=ticket.updated_at,
        allowed_transitions=allowed,  # type: ignore[arg-type]
        history_entries=ticket.history_entries,
        repair_notes=ticket.repair_notes,
    )


def list_tickets(
    db: Session,
    *,
    q: str | None = None,
    status: str | None = None,
    priority: str | None = None,
    technician: str | None = None,
    page: int = 1,
    page_size: int = 10,
) -> tuple[list[Ticket], int, int]:
    stmt = select(Ticket)
    count_stmt = select(func.count(Ticket.id))

    filters = []
    if q and q.strip():
        pattern = f"%{q.strip()}%"
        filters.append(
            or_(
                Ticket.ticket_ref.ilike(pattern),
                Ticket.device.ilike(pattern),
                Ticket.issue.ilike(pattern),
                Ticket.owner_alias.ilike(pattern),
                Ticket.diagnosis.ilike(pattern),
            )
        )
    if status and status.strip():
        filters.append(Ticket.status == status.strip())
    if priority and priority.strip():
        filters.append(Ticket.priority == priority.strip())
    if technician and technician.strip():
        if technician.strip() == "__unassigned__":
            filters.append(or_(Ticket.technician.is_(None), Ticket.technician == ""))
        else:
            filters.append(Ticket.technician == technician.strip())

    for f in filters:
        stmt = stmt.where(f)
        count_stmt = count_stmt.where(f)

    total = int(db.scalar(count_stmt) or 0)
    total_pages = max(1, math.ceil(total / page_size)) if total > 0 else 1
    offset = (page - 1) * page_size

    rows = list(
        db.scalars(
            stmt.order_by(Ticket.updated_at.desc(), Ticket.id.desc())
            .offset(offset)
            .limit(page_size)
        )
    )
    return rows, total, total_pages


def get_ticket_detail(db: Session, ticket_id: int) -> Ticket:
    ticket = db.scalar(
        select(Ticket)
        .options(selectinload(Ticket.history_entries), selectinload(Ticket.repair_notes))
        .where(Ticket.id == ticket_id)
    )
    if ticket is None:
        raise NotFoundError(f"Ticket {ticket_id} not found.")
    return ticket


def _next_ticket_ref(db: Session) -> str:
    year = datetime.now(UTC).year
    max_id = int(db.scalar(select(func.max(Ticket.id))) or 0)
    return f"RD-{year}-{max_id + 1:03d}"


def create_ticket(db: Session, payload: TicketCreateIn) -> Ticket:
    now = datetime.now(UTC)
    technician = (
        payload.technician.strip() if payload.technician and payload.technician.strip() else None
    )
    initial_status = "assigned" if technician else "logged"

    ticket = Ticket(
        ticket_ref=_next_ticket_ref(db),
        device=payload.device.strip(),
        issue=payload.issue.strip(),
        owner_alias=payload.owner_alias.strip(),
        technician=technician,
        status=initial_status,
        priority=payload.priority,
        diagnosis="",
        handover_note="",
        version=1,
        updated_by=payload.actor.strip(),
        created_at=now,
        updated_at=now,
    )
    db.add(ticket)
    db.flush()

    db.add(
        TicketHistory(
            ticket_id=ticket.id,
            changed_by=payload.actor.strip(),
            field_name="status",
            old_value=None,
            new_value=initial_status,
            note=f"Ticket created for {ticket.owner_alias}",
            changed_at=now,
        )
    )
    if technician:
        db.add(
            TicketHistory(
                ticket_id=ticket.id,
                changed_by=payload.actor.strip(),
                field_name="technician",
                old_value=None,
                new_value=technician,
                note="Assigned at intake",
                changed_at=now,
            )
        )

    db.commit()
    return get_ticket_detail(db, ticket.id)


def update_ticket_atomic(db: Session, ticket_id: int, payload: TicketUpdateIn) -> Ticket:
    """Update a ticket with an atomic WHERE id=:id AND version=:expected_version check.

    Writes ticket_history and repair_notes in the same DB transaction so any failure
    rolls back all changes cleanly.
    """
    current = db.scalar(select(Ticket).where(Ticket.id == ticket_id))
    if current is None:
        raise NotFoundError(f"Ticket {ticket_id} not found.")

    if current.version != payload.version:
        fresh = get_ticket_detail(db, ticket_id)
        raise ConflictError(to_ticket_detail(fresh))

    old_technician = current.technician
    old_priority = current.priority
    old_diagnosis = current.diagnosis
    old_handover = current.handover_note
    old_status = current.status

    next_technician = (
        (payload.technician.strip() or None)
        if "technician" in payload.model_fields_set and payload.technician is not None
        else (None if "technician" in payload.model_fields_set else old_technician)
    )
    next_priority = payload.priority if payload.priority is not None else old_priority
    next_diagnosis = payload.diagnosis if payload.diagnosis is not None else old_diagnosis
    next_handover = payload.handover_note if payload.handover_note is not None else old_handover
    next_status = payload.status if payload.status is not None else old_status

    validate_transition(
        old_status,
        next_status,
        technician=next_technician,
        handover_note=next_handover,
    )

    now = datetime.now(UTC)
    actor = payload.actor.strip()

    # Atomic version-checked UPDATE prevents lost updates under concurrent writes.
    result = db.execute(
        update(Ticket)
        .where(Ticket.id == ticket_id, Ticket.version == payload.version)
        .values(
            technician=next_technician,
            priority=next_priority,
            status=next_status,
            diagnosis=next_diagnosis,
            handover_note=next_handover,
            version=Ticket.version + 1,
            updated_by=actor,
            updated_at=now,
        )
    )

    if result.rowcount != 1:
        db.rollback()
        fresh = get_ticket_detail(db, ticket_id)
        raise ConflictError(to_ticket_detail(fresh))

    changes: list[tuple[str, str | None, str | None]] = []
    if next_status != old_status:
        changes.append(("status", old_status, next_status))
    if next_technician != old_technician:
        changes.append(("technician", old_technician, next_technician))
    if next_priority != old_priority:
        changes.append(("priority", old_priority, next_priority))
    if next_diagnosis != old_diagnosis:
        changes.append(("diagnosis", old_diagnosis, next_diagnosis))
    if next_handover != old_handover:
        changes.append(("handover_note", old_handover, next_handover))

    for field_name, old_val, new_val in changes:
        db.add(
            TicketHistory(
                ticket_id=ticket_id,
                changed_by=actor,
                field_name=field_name,
                old_value=old_val,
                new_value=new_val,
                note=payload.new_note.strip()
                if payload.new_note and payload.new_note.strip()
                else None,
                changed_at=now,
            )
        )

    if payload.new_note and payload.new_note.strip():
        db.add(
            RepairNote(
                ticket_id=ticket_id,
                author=actor,
                note_type=payload.new_note_type,
                body=payload.new_note.strip(),
                created_at=now,
            )
        )
    elif next_status == "handed_back" and next_handover != old_handover and next_handover.strip():
        db.add(
            RepairNote(
                ticket_id=ticket_id,
                author=actor,
                note_type="handover",
                body=next_handover.strip(),
                created_at=now,
            )
        )

    try:
        db.commit()
    except Exception:
        db.rollback()
        raise

    return get_ticket_detail(db, ticket_id)
