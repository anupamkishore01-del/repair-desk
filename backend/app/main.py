from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, HTTPException, Query, status
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.config import settings
from app.crud import (
    ConflictError,
    NotFoundError,
    create_ticket,
    get_ticket_detail,
    list_tickets,
    to_ticket_detail,
    update_ticket_atomic,
)
from app.database import Base, SessionLocal, engine, get_db
from app.schemas import (
    QuickAssignIn,
    TicketCreateIn,
    TicketDetailOut,
    TicketListResponse,
    TicketSummaryOut,
    TicketUpdateIn,
)
from app.seed import TECHNICIANS, seed_database
from app.transitions import ALLOWED_TRANSITIONS, VALID_PRIORITIES, VALID_STATUSES, TransitionError


@asynccontextmanager
async def lifespan(_app: FastAPI):
    Base.metadata.create_all(bind=engine)
    if settings.seed_on_startup:
        with SessionLocal() as db:
            seed_database(db)
    yield


app = FastAPI(
    title="Repair Desk API",
    version="1.0.0",
    description="Campus workshop repair-counter API with optimistic concurrency and audit history.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health(db: Session = Depends(get_db)):
    db.execute(text("SELECT 1"))
    return {"status": "ok"}


@app.get("/api/meta")
def get_meta():
    return {
        "technicians": TECHNICIANS,
        "statuses": list(VALID_STATUSES),
        "priorities": list(VALID_PRIORITIES),
        "allowed_transitions": {k: list(v) for k, v in ALLOWED_TRANSITIONS.items()},
    }


@app.get("/api/tickets", response_model=TicketListResponse)
def get_tickets(
    q: str | None = Query(default=None, max_length=120),
    status_filter: str | None = Query(default=None, alias="status"),
    priority: str | None = Query(default=None),
    technician: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=50),
    db: Session = Depends(get_db),
):
    rows, total, total_pages = list_tickets(
        db,
        q=q,
        status=status_filter,
        priority=priority,
        technician=technician,
        page=page,
        page_size=page_size,
    )
    return TicketListResponse(
        items=[TicketSummaryOut.model_validate(r) for r in rows],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


@app.post("/api/tickets", response_model=TicketDetailOut, status_code=status.HTTP_201_CREATED)
def post_ticket(payload: TicketCreateIn, db: Session = Depends(get_db)):
    ticket = create_ticket(db, payload)
    return to_ticket_detail(ticket)


@app.get("/api/tickets/{ticket_id}", response_model=TicketDetailOut)
def get_ticket(ticket_id: int, db: Session = Depends(get_db)):
    try:
        ticket = get_ticket_detail(db, ticket_id)
        return to_ticket_detail(ticket)
    except NotFoundError as exc:
        raise HTTPException(
            status_code=404, detail={"code": "not_found", "message": str(exc)}
        ) from exc


@app.patch("/api/tickets/{ticket_id}", response_model=TicketDetailOut)
def patch_ticket(ticket_id: int, payload: TicketUpdateIn, db: Session = Depends(get_db)):
    try:
        ticket = update_ticket_atomic(db, ticket_id, payload)
        return to_ticket_detail(ticket)
    except NotFoundError as exc:
        raise HTTPException(
            status_code=404, detail={"code": "not_found", "message": str(exc)}
        ) from exc
    except TransitionError as exc:
        raise HTTPException(
            status_code=422,
            detail={
                "code": exc.code,
                "message": exc.message,
                "allowed_next": list(exc.allowed_next),
            },
        ) from exc
    except ConflictError as exc:
        raise HTTPException(
            status_code=409,
            detail={
                "code": "version_conflict",
                "message": "Another operator saved a newer version of this ticket.",
                "server_ticket": exc.server_ticket.model_dump(mode="json"),
            },
        ) from exc


@app.post("/api/tickets/{ticket_id}/assign", response_model=TicketDetailOut)
def quick_assign_ticket(ticket_id: int, payload: QuickAssignIn, db: Session = Depends(get_db)):
    try:
        current = get_ticket_detail(db, ticket_id)
        next_status = "assigned" if current.status == "logged" else current.status
        update_payload = TicketUpdateIn(
            version=payload.version,
            actor=payload.actor,
            technician=payload.technician,
            status=next_status,  # type: ignore[arg-type]
        )
        ticket = update_ticket_atomic(db, ticket_id, update_payload)
        return to_ticket_detail(ticket)
    except NotFoundError as exc:
        raise HTTPException(
            status_code=404, detail={"code": "not_found", "message": str(exc)}
        ) from exc
    except TransitionError as exc:
        raise HTTPException(
            status_code=422,
            detail={
                "code": exc.code,
                "message": exc.message,
                "allowed_next": list(exc.allowed_next),
            },
        ) from exc
    except ConflictError as exc:
        raise HTTPException(
            status_code=409,
            detail={
                "code": "version_conflict",
                "message": "Another operator saved a newer version of this ticket.",
                "server_ticket": exc.server_ticket.model_dump(mode="json"),
            },
        ) from exc
