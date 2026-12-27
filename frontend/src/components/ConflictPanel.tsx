import { useEffect, useRef, useState } from "react";
import type { TicketDetail, TicketDraft } from "../types";
import { PRIORITY_LABELS, STATUS_LABELS, formatShortDate } from "../workflow";

interface ConflictPanelProps {
  localDraft: TicketDraft;
  serverTicket: TicketDetail;
  isSaving: boolean;
  onReloadServer: () => void;
  onDiscardDraft: () => void;
  onMergeSave: (merged: {
    technician: string | null;
    priority: TicketDetail["priority"];
    status: TicketDetail["status"];
    diagnosis: string;
    handoverNote: string;
    newNote: string;
    newNoteType: TicketDraft["newNoteType"];
  }) => void;
}

type Choice = "local" | "server";

export function ConflictPanel({
  localDraft,
  serverTicket,
  isSaving,
  onReloadServer,
  onDiscardDraft,
  onMergeSave,
}: ConflictPanelProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);

  const [picks, setPicks] = useState<{
    technician: Choice;
    priority: Choice;
    status: Choice;
    diagnosis: Choice;
    handoverNote: Choice;
  }>({
    technician: localDraft.assignedTechnician !== (serverTicket.technician ?? "") ? "local" : "server",
    priority: localDraft.priority !== serverTicket.priority ? "local" : "server",
    status: localDraft.status !== serverTicket.status ? "local" : "server",
    diagnosis: localDraft.diagnosis !== serverTicket.diagnosis ? "local" : "server",
    handoverNote: localDraft.handoverNote !== serverTicket.handover_note ? "local" : "server",
  });

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  const rows = [
    {
      key: "technician" as const,
      label: "Technician",
      localVal: localDraft.assignedTechnician || "Unassigned",
      serverVal: serverTicket.technician || "Unassigned",
      differs: (localDraft.assignedTechnician || "") !== (serverTicket.technician || ""),
    },
    {
      key: "priority" as const,
      label: "Priority",
      localVal: PRIORITY_LABELS[localDraft.priority],
      serverVal: PRIORITY_LABELS[serverTicket.priority],
      differs: localDraft.priority !== serverTicket.priority,
    },
    {
      key: "status" as const,
      label: "Status",
      localVal: STATUS_LABELS[localDraft.status],
      serverVal: STATUS_LABELS[serverTicket.status],
      differs: localDraft.status !== serverTicket.status,
    },
    {
      key: "diagnosis" as const,
      label: "Diagnosis",
      localVal: localDraft.diagnosis || "(empty)",
      serverVal: serverTicket.diagnosis || "(empty)",
      differs: localDraft.diagnosis !== serverTicket.diagnosis,
    },
    {
      key: "handoverNote" as const,
      label: "Handover Note",
      localVal: localDraft.handoverNote || "(empty)",
      serverVal: serverTicket.handover_note || "(empty)",
      differs: localDraft.handoverNote !== serverTicket.handover_note,
    },
  ];

  const handleMerge = () => {
    onMergeSave({
      technician:
        picks.technician === "local"
          ? localDraft.assignedTechnician || null
          : serverTicket.technician,
      priority: picks.priority === "local" ? localDraft.priority : serverTicket.priority,
      status: picks.status === "local" ? localDraft.status : serverTicket.status,
      diagnosis: picks.diagnosis === "local" ? localDraft.diagnosis : serverTicket.diagnosis,
      handoverNote:
        picks.handoverNote === "local" ? localDraft.handoverNote : serverTicket.handover_note,
      newNote: localDraft.newNote,
      newNoteType: localDraft.newNoteType,
    });
  };

  return (
    <section
      className="conflict-panel"
      role="region"
      aria-labelledby="conflict-heading"
      aria-live="assertive"
    >
      <div className="conflict-header">
        <h3 id="conflict-heading" ref={headingRef} tabIndex={-1}>
          Edit Conflict Detected (Server v{serverTicket.version} vs Your Base v{localDraft.baseVersion})
        </h3>
        <p>
          <strong>{serverTicket.updated_by}</strong> saved changes at{" "}
          {formatShortDate(serverTicket.updated_at)}. Your local draft is preserved below. Choose
          how to resolve:
        </p>
      </div>

      <div className="conflict-table-wrap">
        <table className="conflict-table">
          <thead>
            <tr>
              <th>Field</th>
              <th>Your Local Draft</th>
              <th>Server (v{serverTicket.version})</th>
              <th>Keep in Merge</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key} className={row.differs ? "conflict-row-diff" : ""}>
                <th scope="row">{row.label}</th>
                <td>{row.localVal}</td>
                <td>{row.serverVal}</td>
                <td>
                  {row.differs ? (
                    <div className="conflict-choice-group" role="group" aria-label={`Choose ${row.label}`}>
                      <label>
                        <input
                          type="radio"
                          name={`pick-${row.key}`}
                          checked={picks[row.key] === "local"}
                          onChange={() => setPicks((prev) => ({ ...prev, [row.key]: "local" }))}
                        />
                        Mine
                      </label>
                      <label>
                        <input
                          type="radio"
                          name={`pick-${row.key}`}
                          checked={picks[row.key] === "server"}
                          onChange={() => setPicks((prev) => ({ ...prev, [row.key]: "server" }))}
                        />
                        Server
                      </label>
                    </div>
                  ) : (
                    <span className="muted-text">Identical</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {localDraft.newNote.trim() && (
        <p className="conflict-note-hint">
          Pending repair note ({localDraft.newNoteType}): &ldquo;{localDraft.newNote}&rdquo; will be
          appended on merge.
        </p>
      )}

      <div className="conflict-actions">
        <button
          type="button"
          className="btn btn-primary"
          disabled={isSaving}
          onClick={handleMerge}
        >
          {isSaving ? "Saving Merge..." : `Merge & Save as v${serverTicket.version + 1}`}
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          disabled={isSaving}
          onClick={onReloadServer}
        >
          Reload Server Version
        </button>
        <button
          type="button"
          className="btn btn-danger"
          disabled={isSaving}
          onClick={onDiscardDraft}
        >
          Discard Draft
        </button>
      </div>
    </section>
  );
}
