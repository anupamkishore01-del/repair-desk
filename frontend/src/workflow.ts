import type { TicketPriority, TicketStatus } from "./types";

export const STATUS_LABELS: Record<TicketStatus, string> = {
  logged: "Logged",
  assigned: "Assigned",
  diagnosing: "Diagnosing",
  awaiting_parts: "Awaiting Parts",
  ready: "Ready",
  handed_back: "Handed Back",
};

export const PRIORITY_LABELS: Record<TicketPriority, string> = {
  low: "Low",
  normal: "Normal",
  high: "High",
  urgent: "Urgent",
};

export interface PrimaryStepAction {
  targetStatus: TicketStatus;
  label: string;
}

/**
 * Returns the single primary next-step action for the ticket's current status.
 */
export function getPrimaryStepAction(status: TicketStatus): PrimaryStepAction | null {
  switch (status) {
    case "logged":
      return { targetStatus: "assigned", label: "Assign & Accept" };
    case "assigned":
      return { targetStatus: "diagnosing", label: "Start Diagnosis" };
    case "diagnosing":
      return { targetStatus: "ready", label: "Mark Ready" };
    case "awaiting_parts":
      return { targetStatus: "diagnosing", label: "Parts Arrived — Diagnose" };
    case "ready":
      return { targetStatus: "handed_back", label: "Hand Back Device" };
    case "handed_back":
      return { targetStatus: "diagnosing", label: "Reopen Repair" };
    default:
      return null;
  }
}

export function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
