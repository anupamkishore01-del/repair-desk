import type {
  NoteType,
  TicketDetail,
  TicketDraft,
  TicketPriority,
  TicketStatus,
} from "../types";
import {
  PRIORITY_LABELS,
  STATUS_LABELS,
  formatShortDate,
  getPrimaryStepAction,
} from "../workflow";
import { ConflictPanel } from "./ConflictPanel";

interface TicketDetailPanelProps {
  ticket: TicketDetail | null;
  draft: TicketDraft | null;
  technicians: string[];
  currentOperator: string;
  isLoading: boolean;
  isSaving: boolean;
  hasUnsavedDraft: boolean;
  loadError: string | null;
  validationError: string | null;
  storageWarning: string | null;
  conflictTicket: TicketDetail | null;
  onBackToQueue: () => void;
  onDraftChange: (patch: Partial<TicketDraft>) => void;
  onSave: (overrideStatus?: TicketStatus) => void;
  onDiscardDraft: () => void;
  onReloadServer: () => void;
  onMergeSave: (merged: {
    technician: string | null;
    priority: TicketPriority;
    status: TicketStatus;
    diagnosis: string;
    handoverNote: string;
    newNote: string;
    newNoteType: NoteType;
  }) => void;
  onRetryLoad: () => void;
}

export function TicketDetailPanel({
  ticket,
  draft,
  technicians,
  currentOperator,
  isLoading,
  isSaving,
  hasUnsavedDraft,
  loadError,
  validationError,
  storageWarning,
  conflictTicket,
  onBackToQueue,
  onDraftChange,
  onSave,
  onDiscardDraft,
  onReloadServer,
  onMergeSave,
  onRetryLoad,
}: TicketDetailPanelProps) {
  if (isLoading) {
    return (
      <div className="detail-card" aria-busy="true">
        <div className="detail-topbar">
          <button type="button" className="btn btn-secondary back-btn" onClick={onBackToQueue}>
            Back to Queue
          </button>
        </div>
        <p className="state-message">Loading ticket details...</p>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="detail-card">
        <div className="detail-topbar">
          <button type="button" className="btn btn-secondary back-btn" onClick={onBackToQueue}>
            Back to Queue
          </button>
        </div>
        <div className="alert alert-error" role="alert">
          {loadError}
        </div>
        <button type="button" className="btn btn-primary" onClick={onRetryLoad}>
          Retry
        </button>
      </div>
    );
  }

  if (!ticket || !draft) {
    return (
      <div className="detail-card detail-empty">
        <h2>Select a ticket</h2>
        <p className="muted-text">
          Choose a repair ticket from the service log to inspect notes, update diagnosis, or advance
          its workflow status.
        </p>
      </div>
    );
  }

  const primaryAction = getPrimaryStepAction(ticket.status);
  const selectableStatuses: TicketStatus[] = Array.from(
    new Set([ticket.status, ...ticket.allowed_transitions])
  );

  return (
    <article className="detail-card" aria-label={`Ticket ${ticket.ticket_ref}`}>
      <div className="detail-topbar">
        <button type="button" className="btn btn-secondary back-btn" onClick={onBackToQueue}>
          Back to Queue
        </button>
        <div className="detail-badges">
          <span className={`status-badge status-${ticket.status}`}>
            {STATUS_LABELS[ticket.status]}
          </span>
          <span className="version-badge">v{ticket.version}</span>
          {hasUnsavedDraft && (
            <span className="draft-badge" role="status" aria-live="polite">
              Unsaved draft ({currentOperator})
            </span>
          )}
        </div>
      </div>

      <header className="detail-header">
        <div className="detail-ref-row">
          <span className="ticket-ref">{ticket.ticket_ref}</span>
          <span className={`priority-tag priority-${ticket.priority}`}>
            {PRIORITY_LABELS[ticket.priority]}
          </span>
        </div>
        <h2>{ticket.device}</h2>
        <p className="detail-meta">
          Owner: <strong>{ticket.owner_alias}</strong> · Last saved by{" "}
          <strong>{ticket.updated_by}</strong> on {formatShortDate(ticket.updated_at)}
        </p>
        <p className="detail-issue">{ticket.issue}</p>
      </header>

      {storageWarning && (
        <div className="alert alert-warning" role="status">
          {storageWarning}
        </div>
      )}

      {validationError && (
        <div className="alert alert-error" role="alert">
          {validationError}
        </div>
      )}

      {conflictTicket && (
        <ConflictPanel
          localDraft={draft}
          serverTicket={conflictTicket}
          isSaving={isSaving}
          onReloadServer={onReloadServer}
          onDiscardDraft={onDiscardDraft}
          onMergeSave={onMergeSave}
        />
      )}

      <form
        className="detail-form"
        onSubmit={(e) => {
          e.preventDefault();
          onSave();
        }}
        noValidate
      >
        <div className="primary-action-bar">
          {primaryAction && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={isSaving || Boolean(conflictTicket)}
              onClick={() => onSave(primaryAction.targetStatus)}
            >
              {isSaving ? "Saving..." : primaryAction.label}
            </button>
          )}
          <button
            type="submit"
            className="btn btn-secondary"
            disabled={isSaving || Boolean(conflictTicket)}
          >
            {isSaving ? "Saving..." : "Save Changes"}
          </button>
          {hasUnsavedDraft && (
            <button
              type="button"
              className="btn btn-ghost"
              disabled={isSaving}
              onClick={onDiscardDraft}
            >
              Discard Draft
            </button>
          )}
        </div>

        <div className="form-row-3">
          <div className="form-field">
            <label htmlFor="detail-tech">Technician</label>
            <select
              id="detail-tech"
              value={draft.assignedTechnician}
              onChange={(e) => onDraftChange({ assignedTechnician: e.target.value })}
            >
              <option value="">Unassigned</option>
              {technicians.map((tech) => (
                <option key={tech} value={tech}>
                  {tech}
                </option>
              ))}
            </select>
          </div>

          <div className="form-field">
            <label htmlFor="detail-priority">Priority</label>
            <select
              id="detail-priority"
              value={draft.priority}
              onChange={(e) => onDraftChange({ priority: e.target.value as TicketPriority })}
            >
              <option value="low">Low</option>
              <option value="normal">Normal</option>
              <option value="high">High</option>
              <option value="urgent">Urgent</option>
            </select>
          </div>

          <div className="form-field">
            <label htmlFor="detail-status">Workflow Status</label>
            <select
              id="detail-status"
              value={draft.status}
              onChange={(e) => onDraftChange({ status: e.target.value as TicketStatus })}
            >
              {selectableStatuses.map((st) => (
                <option key={st} value={st}>
                  {STATUS_LABELS[st]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="form-field">
          <label htmlFor="detail-diagnosis">Diagnosis &amp; Bench Findings</label>
          <textarea
            id="detail-diagnosis"
            rows={3}
            value={draft.diagnosis}
            onChange={(e) => onDraftChange({ diagnosis: e.target.value })}
            placeholder="Record measurements, root cause, or part numbers needed"
          />
        </div>

        <div className="form-field">
          <label htmlFor="detail-handover">
            Handover Note{" "}
            {draft.status === "handed_back" || ticket.status === "ready" ? (
              <span className="required-hint">(required to mark Handed Back)</span>
            ) : null}
          </label>
          <textarea
            id="detail-handover"
            rows={2}
            value={draft.handoverNote}
            onChange={(e) => onDraftChange({ handoverNote: e.target.value })}
            placeholder="Verification tests run and pickup instructions"
          />
        </div>

        <div className="form-row-2">
          <div className="form-field">
            <label htmlFor="detail-new-note">Append Repair Note (optional)</label>
            <input
              id="detail-new-note"
              type="text"
              value={draft.newNote}
              onChange={(e) => onDraftChange({ newNote: e.target.value })}
              placeholder="Timestamped log entry stored separately"
            />
          </div>
          <div className="form-field">
            <label htmlFor="detail-note-type">Note Category</label>
            <select
              id="detail-note-type"
              value={draft.newNoteType}
              onChange={(e) => onDraftChange({ newNoteType: e.target.value as NoteType })}
            >
              <option value="general">General</option>
              <option value="diagnosis">Diagnosis</option>
              <option value="parts">Parts</option>
              <option value="handover">Handover</option>
            </select>
          </div>
        </div>
      </form>

      <section className="history-section" aria-labelledby="notes-heading">
        <h3 id="notes-heading">Repair Notes ({ticket.repair_notes.length})</h3>
        {ticket.repair_notes.length === 0 ? (
          <p className="muted-text">No separate repair notes recorded yet.</p>
        ) : (
          <ul className="log-list">
            {ticket.repair_notes.map((n) => (
              <li key={n.id} className="log-item">
                <div className="log-item-head">
                  <strong>{n.author}</strong> · <span className="tag-small">{n.note_type}</span> ·{" "}
                  <span>{formatShortDate(n.created_at)}</span>
                </div>
                <p>{n.body}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="history-section" aria-labelledby="history-heading">
        <h3 id="history-heading">Status &amp; Change History ({ticket.history_entries.length})</h3>
        <ul className="log-list">
          {ticket.history_entries.map((h) => (
            <li key={h.id} className="log-item">
              <div className="log-item-head">
                <strong>{h.changed_by}</strong> changed <code>{h.field_name}</code> ·{" "}
                <span>{formatShortDate(h.changed_at)}</span>
              </div>
              <p>
                <span className="muted-text">{h.old_value || "(none)"}</span> &rarr;{" "}
                <strong>{h.new_value || "(none)"}</strong>
                {h.note ? ` — ${h.note}` : ""}
              </p>
            </li>
          ))}
        </ul>
      </section>
    </article>
  );
}
