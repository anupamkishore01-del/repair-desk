"""Deterministic seed data for the campus workshop Repair Desk."""

from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import RepairNote, Ticket, TicketHistory

TECHNICIANS = [
    "Alex Rivera",
    "Priya Nair",
    "Sam Chen",
    "Jordan Lee",
    "Maya Patel",
]

SEED_TICKETS = [
    {
        "ticket_ref": "RD-2026-001",
        "device": "Epson EB-982W Classroom Projector",
        "issue": (
            "Intermittent cooling fan rattle after 15 minutes; thermal "
            "warning blinks in Room 204."
        ),
        "owner_alias": "bio-av-desk",
        "technician": "Alex Rivera",
        "status": "diagnosing",
        "priority": "high",
        "diagnosis": (
            "Intake fan bearing draws spiky current when warm; dust filter " "partially clogged."
        ),
        "handover_note": "",
        "days_ago": 3,
        "notes": [
            (
                "diagnosis",
                "Alex Rivera",
                "Tested on bench for 20 min; fan stalls briefly at 48C before restarting.",
            )
        ],
    },
    {
        "ticket_ref": "RD-2026-002",
        "device": "Borrowed Lenovo 65W USB-C Power Adapter",
        "issue": (
            "Loaner charger returned with frayed strain relief near the "
            "USB-C plug; intermittent charging."
        ),
        "owner_alias": "library-loan-04",
        "technician": "Priya Nair",
        "status": "awaiting_parts",
        "priority": "normal",
        "diagnosis": "Cable continuity drops when flexed 30 degrees; replacement OEM cord ordered.",
        "handover_note": "",
        "days_ago": 5,
        "notes": [
            (
                "parts",
                "Priya Nair",
                "Tagged out of loaner pool. Ordered replacement 65W USB-C lead from campus stores.",
            )
        ],
    },
    {
        "ticket_ref": "RD-2026-003",
        "device": "Samsung Galaxy Tab S9 FE (Field Kit #7)",
        "issue": (
            "Cracked digitizer glass and unresponsive lower-left touch "
            "zone; awaiting replacement screen assembly."
        ),
        "owner_alias": "geo-field-team",
        "technician": "Sam Chen",
        "status": "awaiting_parts",
        "priority": "high",
        "diagnosis": (
            "Display panel intact, digitizer flex damaged at corner "
            "impact. Part #GH82-32901A on backorder."
        ),
        "handover_note": "",
        "days_ago": 7,
        "notes": [
            (
                "parts",
                "Sam Chen",
                "ETA from vendor is Thursday afternoon; backed up field notes image.",
            )
        ],
    },
    {
        "ticket_ref": "RD-2026-004",
        "device": "Dell Latitude 5440 Loaner #12",
        "issue": "Won't wake from sleep when lid opens; power LED blinks amber three times.",
        "owner_alias": "cs-lab-coord",
        "technician": None,
        "status": "logged",
        "priority": "urgent",
        "diagnosis": "",
        "handover_note": "",
        "days_ago": 0,
        "notes": [],
    },
    {
        "ticket_ref": "RD-2026-005",
        "device": "Rigol DS1054Z Oscilloscope (Bench 3)",
        "issue": (
            "Channel 2 BNC connector loose; trace drops out unless probe " "cable is held upward."
        ),
        "owner_alias": "ece-teaching-lab",
        "technician": "Jordan Lee",
        "status": "ready",
        "priority": "high",
        "diagnosis": (
            "Cold solder joint on CH2 BNC shield pin; reflowed and "
            "verified 1kHz square wave calibration."
        ),
        "handover_note": "",
        "days_ago": 4,
        "notes": [
            (
                "diagnosis",
                "Jordan Lee",
                "Reflowed BNC ground tabs and checked compensation on all 4 channels.",
            )
        ],
    },
    {
        "ticket_ref": "RD-2026-006",
        "device": "Focusrite Scarlett 2i2 Audio Interface",
        "issue": "Phantom power 48V switch fails to latch; condenser mic gets no signal.",
        "owner_alias": "music-studio-b",
        "technician": "Maya Patel",
        "status": "assigned",
        "priority": "normal",
        "diagnosis": "",
        "handover_note": "",
        "days_ago": 2,
        "notes": [],
    },
    {
        "ticket_ref": "RD-2026-007",
        "device": "Prusa MK4 3D Printer Extruder #2",
        "issue": "Filament jams mid-print with clicking extruder motor after 40 minutes.",
        "owner_alias": "makerspace-north",
        "technician": "Alex Rivera",
        "status": "handed_back",
        "priority": "normal",
        "diagnosis": (
            "Heatbreak PTFE liner slightly deformed; replaced nozzle and "
            "cleared heat-creep buildup."
        ),
        "handover_note": (
            "Completed 2-hour PLA test cube with zero clicking; advised "
            "keeping enclosure door ajar for PLA."
        ),
        "days_ago": 9,
        "notes": [
            ("handover", "Alex Rivera", "Picked up by makerspace TA after 2-hour test print.")
        ],
    },
    {
        "ticket_ref": "RD-2026-008",
        "device": "Apple MacBook Air M2 (Design Dept #3)",
        "issue": "Left-side Thunderbolt port no longer recognizes external HDMI or SSD.",
        "owner_alias": "arch-studio-03",
        "technician": "Priya Nair",
        "status": "diagnosing",
        "priority": "normal",
        "diagnosis": (
            "Port pins visibly oxidized; cleaning with isopropyl and "
            "checking board-level CC line."
        ),
        "handover_note": "",
        "days_ago": 2,
        "notes": [],
    },
    {
        "ticket_ref": "RD-2026-009",
        "device": "Logitech Rally Bar Mini (Seminar 108)",
        "issue": "Camera pans erratically on startup and fails to center on speaker.",
        "owner_alias": "hum-seminar-108",
        "technician": None,
        "status": "logged",
        "priority": "normal",
        "diagnosis": "",
        "handover_note": "",
        "days_ago": 1,
        "notes": [],
    },
    {
        "ticket_ref": "RD-2026-010",
        "device": "Wacom Cintiq 16 Pen Display",
        "issue": "Cursor offset by 2 cm near the right bezel even after driver recalibration.",
        "owner_alias": "visarts-lab",
        "technician": "Sam Chen",
        "status": "ready",
        "priority": "low",
        "diagnosis": (
            "EMR sensor grid connector partially unseated after stand "
            "adjustment; reseated and calibrated."
        ),
        "handover_note": "",
        "days_ago": 6,
        "notes": [],
    },
    {
        "ticket_ref": "RD-2026-011",
        "device": "Canon EOS R50 Workshop Camera",
        "issue": "SD card slot spring fails to eject card; card has to be pulled with tweezers.",
        "owner_alias": "media-checkout",
        "technician": "Jordan Lee",
        "status": "awaiting_parts",
        "priority": "normal",
        "diagnosis": "Push-push latch spring bent; replacement SD daughterboard ordered.",
        "handover_note": "",
        "days_ago": 8,
        "notes": [],
    },
    {
        "ticket_ref": "RD-2026-012",
        "device": "Fluke 87V Multimeter #5",
        "issue": "mA/uA current range reads OL even on known 10mA test loop.",
        "owner_alias": "physics-ug-lab",
        "technician": "Maya Patel",
        "status": "handed_back",
        "priority": "high",
        "diagnosis": (
            "Blown 440mA HRC fuse; replaced fuse and verified current "
            "accuracy across all ranges."
        ),
        "handover_note": (
            "Replaced 440mA ceramic fuse, tested against bench reference "
            "source, returned to Physics TA."
        ),
        "days_ago": 11,
        "notes": [],
    },
    {
        "ticket_ref": "RD-2026-013",
        "device": "Anker 737 Power Bank (Field Kit #2)",
        "issue": "OLED screen stays black; USB-C1 outputs 5V only and refuses PD negotiation.",
        "owner_alias": "env-sci-field",
        "technician": "Alex Rivera",
        "status": "assigned",
        "priority": "low",
        "diagnosis": "",
        "handover_note": "",
        "days_ago": 3,
        "notes": [],
    },
    {
        "ticket_ref": "RD-2026-014",
        "device": "ThinkPad X1 Carbon Gen 11 (Faculty Loaner)",
        "issue": "TrackPoint drift to upper right; spacebar double-registers.",
        "owner_alias": "econ-dept-loan",
        "technician": "Priya Nair",
        "status": "ready",
        "priority": "normal",
        "diagnosis": (
            "Swapped keyboard bezel assembly from spares stock; drift and " "key bounce resolved."
        ),
        "handover_note": "",
        "days_ago": 4,
        "notes": [],
    },
    {
        "ticket_ref": "RD-2026-015",
        "device": "Shure SM58 Wireless Handheld Mic #4",
        "issue": "Battery compartment latch snapped; AA cells lose contact when shaken.",
        "owner_alias": "auditorium-av",
        "technician": None,
        "status": "logged",
        "priority": "high",
        "diagnosis": "",
        "handover_note": "",
        "days_ago": 0,
        "notes": [],
    },
    {
        "ticket_ref": "RD-2026-016",
        "device": "Meta Quest 3 Headset (HCI Lab #2)",
        "issue": "Right controller trigger squeaks and sticks at 50% travel.",
        "owner_alias": "hci-vr-lab",
        "technician": "Sam Chen",
        "status": "diagnosing",
        "priority": "low",
        "diagnosis": "Lubricated pivot pin; checking Hall sensor return spring tension.",
        "handover_note": "",
        "days_ago": 2,
        "notes": [],
    },
    {
        "ticket_ref": "RD-2026-017",
        "device": "CalDigit TS4 Thunderbolt Dock",
        "issue": "2.5GbE Ethernet drops link whenever host laptop draws >60W.",
        "owner_alias": "robotics-ws-01",
        "technician": "Jordan Lee",
        "status": "diagnosing",
        "priority": "high",
        "diagnosis": (
            "Testing with known-good 230W PSU brick to isolate power rail "
            "droop vs NIC thermal fault."
        ),
        "handover_note": "",
        "days_ago": 1,
        "notes": [],
    },
    {
        "ticket_ref": "RD-2026-018",
        "device": "HP LaserJet Pro M404dn (Print Kiosk B)",
        "issue": "Repeated 13.B2 paper jam in rear fuser door on heavy cardstock.",
        "owner_alias": "student-union-b",
        "technician": "Maya Patel",
        "status": "handed_back",
        "priority": "normal",
        "diagnosis": (
            "Cleaned pickup rollers and replaced worn separation pad; ran " "30-page duplex test."
        ),
        "handover_note": (
            "Separation pad replaced and rollers cleaned; reminded kiosk "
            "staff to use Tray 1 for cardstock."
        ),
        "days_ago": 12,
        "notes": [],
    },
    {
        "ticket_ref": "RD-2026-019",
        "device": "Saleae Logic Pro 8 Analyzer",
        "issue": "Channel 0 input reads constant high even when grounded.",
        "owner_alias": "embedded-lab-02",
        "technician": "Alex Rivera",
        "status": "awaiting_parts",
        "priority": "normal",
        "diagnosis": (
            "ESD protection diode array on CH0 shorted to 3.3V rail; "
            "replacement SOT-23 array ordered."
        ),
        "handover_note": "",
        "days_ago": 6,
        "notes": [],
    },
    {
        "ticket_ref": "RD-2026-020",
        "device": "Epson Perfection V600 Photo Scanner",
        "issue": "Calibration bar stalls halfway with grinding belt noise.",
        "owner_alias": "archives-digitize",
        "technician": None,
        "status": "logged",
        "priority": "low",
        "diagnosis": "",
        "handover_note": "",
        "days_ago": 1,
        "notes": [],
    },
    {
        "ticket_ref": "RD-2026-021",
        "device": "Apple iPad Air (Chem Lab Cart #9)",
        "issue": "Lightning/USB-C port only charges in one cable orientation.",
        "owner_alias": "chem-ug-cart",
        "technician": "Priya Nair",
        "status": "ready",
        "priority": "normal",
        "diagnosis": (
            "Compacted lint and dried lab residue cleared from USB-C "
            "receptacle; fast charging verified."
        ),
        "handover_note": "",
        "days_ago": 3,
        "notes": [],
    },
    {
        "ticket_ref": "RD-2026-022",
        "device": "Novation Launchkey 49 MIDI Keyboard",
        "issue": "Middle C key velocity always sends 127 regardless of touch.",
        "owner_alias": "music-tech-101",
        "technician": "Sam Chen",
        "status": "assigned",
        "priority": "low",
        "diagnosis": "",
        "handover_note": "",
        "days_ago": 4,
        "notes": [],
    },
    {
        "ticket_ref": "RD-2026-023",
        "device": "Rodecaster Pro II Podcast Console",
        "issue": "Fader 1 physical travel feels gritty and jumps +/- 4dB.",
        "owner_alias": "campus-radio",
        "technician": "Jordan Lee",
        "status": "handed_back",
        "priority": "normal",
        "diagnosis": (
            "Cleared dried coffee residue from fader track and applied " "DeoxIT F5 fader lube."
        ),
        "handover_note": (
            "Fader 1 cleaned and calibrated; tested 15-minute recording "
            "session with campus radio producer."
        ),
        "days_ago": 14,
        "notes": [],
    },
    {
        "ticket_ref": "RD-2026-024",
        "device": "Ubiquiti UniFi U6-Pro Access Point",
        "issue": "Fails to negotiate PoE+ on switch port 14; boot loops after 10 seconds.",
        "owner_alias": "netops-dorm-east",
        "technician": "Maya Patel",
        "status": "diagnosing",
        "priority": "urgent",
        "diagnosis": (
            "Confirmed fault follows AP across two known-good PoE+ "
            "injectors; inspecting TVS diode."
        ),
        "handover_note": "",
        "days_ago": 1,
        "notes": [],
    },
    {
        "ticket_ref": "RD-2026-025",
        "device": "Garmin eTrex 32x GPS Handheld #3",
        "issue": "Joystick clicks down but fails to register 'up' navigation.",
        "owner_alias": "forestry-survey",
        "technician": None,
        "status": "logged",
        "priority": "normal",
        "diagnosis": "",
        "handover_note": "",
        "days_ago": 0,
        "notes": [],
    },
]


def seed_database(db: Session) -> int:
    """Seed the database once if no tickets exist. Returns number of inserted tickets."""
    existing = db.scalar(select(Ticket.id).limit(1))
    if existing is not None:
        return 0

    now = datetime.now(UTC)
    for item in SEED_TICKETS:
        created_at = now - timedelta(days=item["days_ago"], hours=2)
        updated_at = now - timedelta(days=max(0, item["days_ago"] - 1))
        ticket = Ticket(
            ticket_ref=item["ticket_ref"],
            device=item["device"],
            issue=item["issue"],
            owner_alias=item["owner_alias"],
            technician=item["technician"],
            status=item["status"],
            priority=item["priority"],
            diagnosis=item["diagnosis"],
            handover_note=item["handover_note"],
            version=1,
            updated_by=item["technician"] or "Intake Desk",
            created_at=created_at,
            updated_at=updated_at,
        )
        db.add(ticket)
        db.flush()

        db.add(
            TicketHistory(
                ticket_id=ticket.id,
                changed_by="Intake Desk",
                field_name="status",
                old_value=None,
                new_value="logged",
                note=f"Logged ticket for {item['owner_alias']}",
                changed_at=created_at,
            )
        )

        if item["status"] != "logged":
            db.add(
                TicketHistory(
                    ticket_id=ticket.id,
                    changed_by=item["technician"] or "Intake Desk",
                    field_name="status",
                    old_value="logged",
                    new_value=item["status"],
                    note="Seeded workflow state",
                    changed_at=updated_at,
                )
            )

        for note_type, author, body in item["notes"]:
            db.add(
                RepairNote(
                    ticket_id=ticket.id,
                    author=author,
                    note_type=note_type,
                    body=body,
                    created_at=updated_at,
                )
            )

    db.commit()
    return len(SEED_TICKETS)
