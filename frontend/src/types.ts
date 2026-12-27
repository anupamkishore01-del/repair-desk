export type TicketStatus =
  | "logged"
  | "assigned"
  | "diagnosing"
  | "awaiting_parts"
  | "ready"
  | "handed_back";

export type TicketPriority = "low" | "normal" | "high" | "urgent";

export type NoteType = "general" | "diagnosis" | "parts" | "handover";

export interface TicketHistoryEntry {
  id: number;
  ticket_id: number;
  changed_by: string;
  field_name: string;
  old_value: string | null;
  new_value: string | null;
  note: string | null;
  changed_at: string;
}

export interface RepairNoteEntry {
  id: number;
  ticket_id: number;
  author: string;
  note_type: string;
  body: string;
  created_at: string;
}

export interface TicketSummary {
  id: number;
  ticket_ref: string;
  device: string;
  issue: string;
  owner_alias: string;
  technician: string | null;
  status: TicketStatus;
  priority: TicketPriority;
  diagnosis: string;
  handover_note: string;
  version: number;
  updated_by: string;
  created_at: string;
  updated_at: string;
}

export interface TicketDetail extends TicketSummary {
  allowed_transitions: TicketStatus[];
  history_entries: TicketHistoryEntry[];
  repair_notes: RepairNoteEntry[];
}

export interface TicketListResponse {
  items: TicketSummary[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface TicketDraft {
  key: string; // `${technician}::${ticketId}`
  technician: string;
  ticketId: number;
  baseVersion: number;
  assignedTechnician: string;
  priority: TicketPriority;
  status: TicketStatus;
  diagnosis: string;
  handoverNote: string;
  newNote: string;
  newNoteType: NoteType;
  updatedAt: string;
}

export interface ConflictDetail {
  code: "version_conflict";
  message: string;
  server_ticket: TicketDetail;
}

export interface MetaResponse {
  technicians: string[];
  statuses: TicketStatus[];
  priorities: TicketPriority[];
  allowed_transitions: Record<TicketStatus, TicketStatus[]>;
}
