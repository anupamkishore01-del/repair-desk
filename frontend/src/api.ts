import type {
  ConflictDetail,
  MetaResponse,
  NoteType,
  TicketDetail,
  TicketListResponse,
  TicketPriority,
  TicketStatus,
} from "./types";

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) || "http://127.0.0.1:8000";

export class ApiNetworkError extends Error {
  constructor(message = "Cannot reach the Repair Desk server. Your local draft is preserved.") {
    super(message);
    this.name = "ApiNetworkError";
  }
}

export class ApiConflictError extends Error {
  serverTicket: TicketDetail;

  constructor(detail: ConflictDetail) {
    super(detail.message);
    this.name = "ApiConflictError";
    this.serverTicket = detail.server_ticket;
  }
}

export class ApiValidationError extends Error {
  code: string;

  constructor(message: string, code = "validation_error") {
    super(message);
    this.name = "ApiValidationError";
    this.code = code;
  }
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...(init?.headers ?? {}),
      },
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw err;
    }
    throw new ApiNetworkError();
  }

  if (response.ok) {
    return (await response.json()) as T;
  }

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  const detail = (body as { detail?: Record<string, unknown> } | null)?.detail;

  if (response.status === 409 && detail && detail.code === "version_conflict") {
    throw new ApiConflictError(detail as unknown as ConflictDetail);
  }

  if (detail && typeof detail.message === "string") {
    throw new ApiValidationError(detail.message, String(detail.code ?? "error"));
  }

  throw new ApiValidationError(`Request failed with status ${response.status}`);
}

export function fetchMeta(signal?: AbortSignal): Promise<MetaResponse> {
  return requestJson<MetaResponse>("/api/meta", { signal });
}

export interface TicketQueryParams {
  q?: string;
  status?: string;
  priority?: string;
  technician?: string;
  page?: number;
  page_size?: number;
}

export function fetchTickets(params: TicketQueryParams, signal?: AbortSignal): Promise<TicketListResponse> {
  const qs = new URLSearchParams();
  if (params.q) qs.set("q", params.q);
  if (params.status) qs.set("status", params.status);
  if (params.priority) qs.set("priority", params.priority);
  if (params.technician) qs.set("technician", params.technician);
  if (params.page) qs.set("page", String(params.page));
  if (params.page_size) qs.set("page_size", String(params.page_size));
  const query = qs.toString();
  return requestJson<TicketListResponse>(`/api/tickets${query ? `?${query}` : ""}`, { signal });
}

export function fetchTicketDetail(ticketId: number, signal?: AbortSignal): Promise<TicketDetail> {
  return requestJson<TicketDetail>(`/api/tickets/${ticketId}`, { signal });
}

export interface CreateTicketPayload {
  device: string;
  issue: string;
  owner_alias: string;
  technician: string | null;
  priority: TicketPriority;
  actor: string;
}

export function createTicket(payload: CreateTicketPayload): Promise<TicketDetail> {
  return requestJson<TicketDetail>("/api/tickets", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export interface UpdateTicketPayload {
  version: number;
  actor: string;
  technician?: string | null;
  priority?: TicketPriority;
  status?: TicketStatus;
  diagnosis?: string;
  handover_note?: string;
  new_note?: string;
  new_note_type?: NoteType;
}

export function updateTicket(ticketId: number, payload: UpdateTicketPayload): Promise<TicketDetail> {
  return requestJson<TicketDetail>(`/api/tickets/${ticketId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function quickAssignTicket(
  ticketId: number,
  payload: { version: number; actor: string; technician: string }
): Promise<TicketDetail> {
  return requestJson<TicketDetail>(`/api/tickets/${ticketId}/assign`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}
