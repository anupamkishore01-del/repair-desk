"""Explicit repair ticket status transition graph and validation rules."""

from dataclasses import dataclass

VALID_STATUSES = (
    "logged",
    "assigned",
    "diagnosing",
    "awaiting_parts",
    "ready",
    "handed_back",
)

VALID_PRIORITIES = ("low", "normal", "high", "urgent")

# Explicit directed transition graph.
# To modify a workflow rule (e.g. requiring diagnosis before ready or disallowing a jump),
# edit ALLOWED_TRANSITIONS or validate_transition below.
ALLOWED_TRANSITIONS: dict[str, tuple[str, ...]] = {
    "logged": ("assigned", "diagnosing"),
    "assigned": ("diagnosing", "logged"),
    "diagnosing": ("awaiting_parts", "ready", "assigned"),
    "awaiting_parts": ("diagnosing", "ready"),
    "ready": ("handed_back", "diagnosing"),
    "handed_back": ("diagnosing",),  # Reopen a completed repair
}


@dataclass(frozen=True)
class TransitionError(Exception):
    code: str
    message: str
    allowed_next: tuple[str, ...]


def validate_transition(
    current_status: str,
    next_status: str,
    *,
    technician: str | None,
    handover_note: str,
) -> None:
    """Validate a status transition against the server transition graph and business rules."""
    if next_status not in VALID_STATUSES:
        raise TransitionError(
            code="invalid_status",
            message=f"Unknown status '{next_status}'.",
            allowed_next=ALLOWED_TRANSITIONS.get(current_status, ()),
        )

    if next_status == current_status:
        return

    allowed = ALLOWED_TRANSITIONS.get(current_status, ())
    if next_status not in allowed:
        allowed_str = ", ".join(allowed) if allowed else "none"
        raise TransitionError(
            code="invalid_transition",
            message=(
                f"Cannot transition from '{current_status}' to '{next_status}'. "
                f"Allowed next statuses: {allowed_str}."
            ),
            allowed_next=allowed,
        )

    if next_status in {"assigned", "diagnosing", "awaiting_parts", "ready", "handed_back"}:
        if not technician or not technician.strip():
            raise TransitionError(
                code="technician_required",
                message=f"A technician must be assigned before moving a ticket to '{next_status}'.",
                allowed_next=allowed,
            )

    if next_status == "handed_back" and not handover_note.strip():
        raise TransitionError(
            code="handover_note_required",
            message="A handover note is required before marking a ticket as 'handed_back'.",
            allowed_next=allowed,
        )
