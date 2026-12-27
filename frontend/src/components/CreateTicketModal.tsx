import { useEffect, useRef, useState } from "react";
import type { TicketPriority } from "../types";

interface CreateTicketModalProps {
  isOpen: boolean;
  technicians: string[];
  currentOperator: string;
  isSubmitting: boolean;
  errorMessage: string | null;
  onClose: () => void;
  onSubmit: (payload: {
    device: string;
    issue: string;
    owner_alias: string;
    technician: string | null;
    priority: TicketPriority;
  }) => void;
}

export function CreateTicketModal({
  isOpen,
  technicians,
  currentOperator,
  isSubmitting,
  errorMessage,
  onClose,
  onSubmit,
}: CreateTicketModalProps) {
  const [device, setDevice] = useState("");
  const [ownerAlias, setOwnerAlias] = useState("");
  const [issue, setIssue] = useState("");
  const [priority, setPriority] = useState<TicketPriority>("normal");
  const [technician, setTechnician] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);
  const deviceInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setLocalError(null);
      setTimeout(() => deviceInputRef.current?.focus(), 0);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (device.trim().length < 2) {
      setLocalError("Device name must be at least 2 characters.");
      return;
    }
    if (ownerAlias.trim().length < 2) {
      setLocalError("Owner alias must be at least 2 characters.");
      return;
    }
    if (issue.trim().length < 3) {
      setLocalError("Issue description must be at least 3 characters.");
      return;
    }
    setLocalError(null);
    onSubmit({
      device: device.trim(),
      owner_alias: ownerAlias.trim(),
      issue: issue.trim(),
      priority,
      technician: technician || null,
    });
  };

  const displayError = localError || errorMessage;

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="modal-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-ticket-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id="create-ticket-title">Log Broken Device</h2>
          <button type="button" className="btn btn-ghost" onClick={onClose} aria-label="Close dialog">
            Close
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate>
          <p className="muted-text">Logging as operator: <strong>{currentOperator}</strong></p>

          {displayError && (
            <div className="alert alert-error" role="alert">
              {displayError}
            </div>
          )}

          <div className="form-field">
            <label htmlFor="new-device">Device</label>
            <input
              ref={deviceInputRef}
              id="new-device"
              type="text"
              required
              value={device}
              onChange={(e) => setDevice(e.target.value)}
              placeholder="e.g. Sony VPL-PHZ12 Projector"
            />
          </div>

          <div className="form-field">
            <label htmlFor="new-owner">Owner / Lab Alias</label>
            <input
              id="new-owner"
              type="text"
              required
              value={ownerAlias}
              onChange={(e) => setOwnerAlias(e.target.value)}
              placeholder="e.g. chem-lecture-102"
            />
          </div>

          <div className="form-field">
            <label htmlFor="new-issue">Reported Issue</label>
            <textarea
              id="new-issue"
              rows={3}
              required
              value={issue}
              onChange={(e) => setIssue(e.target.value)}
              placeholder="Describe symptoms, error codes, or physical damage"
            />
          </div>

          <div className="form-row-2">
            <div className="form-field">
              <label htmlFor="new-priority">Priority</label>
              <select
                id="new-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as TicketPriority)}
              >
                <option value="low">Low</option>
                <option value="normal">Normal</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>

            <div className="form-field">
              <label htmlFor="new-tech">Assign Technician (optional)</label>
              <select
                id="new-tech"
                value={technician}
                onChange={(e) => setTechnician(e.target.value)}
              >
                <option value="">Unassigned (Logged)</option>
                {technicians.map((tech) => (
                  <option key={tech} value={tech}>
                    {tech}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={isSubmitting}>
              {isSubmitting ? "Creating..." : "Create Ticket"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
