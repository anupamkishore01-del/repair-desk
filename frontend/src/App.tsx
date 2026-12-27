import { useCallback, useEffect, useRef, useState } from "react";
import {
  ApiConflictError,
  ApiNetworkError,
  ApiValidationError,
  createTicket,
  fetchMeta,
  fetchTicketDetail,
  fetchTickets,
  quickAssignTicket,
  updateTicket,
} from "./api";
import { CreateTicketModal } from "./components/CreateTicketModal";
import { TicketDetailPanel } from "./components/TicketDetailPanel";
import {
  deleteDraft,
  listDraftTicketIdsForTechnician,
  loadDraft,
  makeDraftKey,
  saveDraft,
} from "./drafts";
import type {
  MetaResponse,
  NoteType,
  TicketDetail,
  TicketDraft,
  TicketPriority,
  TicketStatus,
  TicketSummary,
} from "./types";
import { PRIORITY_LABELS, STATUS_LABELS, formatShortDate } from "./workflow";

const DEFAULT_TECHNICIANS = [
  "Alex Rivera",
  "Priya Nair",
  "Sam Chen",
  "Jordan Lee",
  "Maya Patel",
];

const OPERATOR_STORAGE_KEY = "repair-desk-operator";

function readUrlState() {
  const params = new URLSearchParams(window.location.search);
  const ticketParam = params.get("ticket");
  const pageParam = Number(params.get("page") || "1");
  return {
    q: params.get("q") || "",
    status: params.get("status") || "",
    priority: params.get("priority") || "",
    technician: params.get("tech") || "",
    page: Number.isFinite(pageParam) && pageParam >= 1 ? pageParam : 1,
    selectedTicketId: ticketParam && Number.isFinite(Number(ticketParam)) ? Number(ticketParam) : null,
  };
}

function buildEmptyDraft(ticket: TicketDetail, technician: string): TicketDraft {
  return {
    key: makeDraftKey(technician, ticket.id),
    technician,
    ticketId: ticket.id,
    baseVersion: ticket.version,
    assignedTechnician: ticket.technician ?? "",
    priority: ticket.priority,
    status: ticket.status,
    diagnosis: ticket.diagnosis,
    handoverNote: ticket.handover_note,
    newNote: "",
    newNoteType: "general",
    updatedAt: new Date().toISOString(),
  };
}

function isDraftDirty(draft: TicketDraft, ticket: TicketDetail): boolean {
  return (
    draft.assignedTechnician !== (ticket.technician ?? "") ||
    draft.priority !== ticket.priority ||
    draft.status !== ticket.status ||
    draft.diagnosis !== ticket.diagnosis ||
    draft.handoverNote !== ticket.handover_note ||
    draft.newNote.trim().length > 0
  );
}

export function App() {
  const initial = useRef(readUrlState()).current;

  const [operator, setOperator] = useState<string>(() => {
    try {
      return localStorage.getItem(OPERATOR_STORAGE_KEY) || DEFAULT_TECHNICIANS[0];
    } catch {
      return DEFAULT_TECHNICIANS[0];
    }
  });

  const [meta, setMeta] = useState<MetaResponse>({
    technicians: DEFAULT_TECHNICIANS,
    statuses: ["logged", "assigned", "diagnosing", "awaiting_parts", "ready", "handed_back"],
    priorities: ["low", "normal", "high", "urgent"],
    allowed_transitions: {
      logged: ["assigned", "diagnosing"],
      assigned: ["diagnosing", "logged"],
      diagnosing: ["awaiting_parts", "ready", "assigned"],
      awaiting_parts: ["diagnosing", "ready"],
      ready: ["handed_back", "diagnosing"],
      handed_back: ["diagnosing"],
    },
  });

  // Queue filters & pagination
  const [searchInput, setSearchInput] = useState(initial.q);
  const [q, setQ] = useState(initial.q);
  const [statusFilter, setStatusFilter] = useState(initial.status);
  const [priorityFilter, setPriorityFilter] = useState(initial.priority);
  const [techFilter, setTechFilter] = useState(initial.technician);
  const [page, setPage] = useState(initial.page);

  // Queue data
  const [tickets, setTickets] = useState<TicketSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [isQueueLoading, setIsQueueLoading] = useState(true);
  const [queueError, setQueueError] = useState<string | null>(null);

  // Selected ticket & draft state
  const [selectedTicketId, setSelectedTicketId] = useState<number | null>(initial.selectedTicketId);
  const [selectedTicket, setSelectedTicket] = useState<TicketDetail | null>(null);
  const [draft, setDraft] = useState<TicketDraft | null>(null);
  const [draftTicketIds, setDraftTicketIds] = useState<Set<number>>(new Set());
  const [isDetailLoading, setIsDetailLoading] = useState(false);
  const [detailLoadError, setDetailLoadError] = useState<string | null>(null);
  const [detailValidationError, setDetailValidationError] = useState<string | null>(null);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [conflictTicket, setConflictTicket] = useState<TicketDetail | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  // Create modal
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const detailSeqRef = useRef(0);

  // Sync URL query parameters
  useEffect(() => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (statusFilter) params.set("status", statusFilter);
    if (priorityFilter) params.set("priority", priorityFilter);
    if (techFilter) params.set("tech", techFilter);
    if (page > 1) params.set("page", String(page));
    if (selectedTicketId !== null) params.set("ticket", String(selectedTicketId));
    const qs = params.toString();
    const nextUrl = `${window.location.pathname}${qs ? `?${qs}` : ""}`;
    window.history.replaceState(null, "", nextUrl);
  }, [q, statusFilter, priorityFilter, techFilter, page, selectedTicketId]);

  // Persist operator
  const handleOperatorChange = (nextOperator: string) => {
    setOperator(nextOperator);
    try {
      localStorage.setItem(OPERATOR_STORAGE_KEY, nextOperator);
    } catch {
      // Ignore storage failure
    }
  };

  // Load metadata once
  useEffect(() => {
    const controller = new AbortController();
    fetchMeta(controller.signal)
      .then(setMeta)
      .catch(() => {
        // Fallback defaults already set
      });
    return () => controller.abort();
  }, []);

  // Refresh draft indicator set for current operator
  const refreshDraftIds = useCallback(async () => {
    try {
      const ids = await listDraftTicketIdsForTechnician(operator);
      setDraftTicketIds(ids);
      setStorageWarning(null);
    } catch {
      setStorageWarning("IndexedDB draft storage is unavailable; drafts will only stay in memory.");
    }
  }, [operator]);

  useEffect(() => {
    refreshDraftIds();
  }, [refreshDraftIds]);

  // Load queue
  const loadQueue = useCallback(
    async (signal?: AbortSignal) => {
      setIsQueueLoading(true);
      setQueueError(null);
      try {
        const res = await fetchTickets(
          {
            q: q || undefined,
            status: statusFilter || undefined,
            priority: priorityFilter || undefined,
            technician: techFilter || undefined,
            page,
            page_size: 10,
          },
          signal
        );
        setTickets(res.items);
        setTotal(res.total);
        setTotalPages(res.total_pages);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setQueueError(
          err instanceof Error ? err.message : "Failed to load repair queue."
        );
      } finally {
        setIsQueueLoading(false);
      }
    },
    [q, statusFilter, priorityFilter, techFilter, page]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadQueue(controller.signal);
    return () => controller.abort();
  }, [loadQueue]);

  // Load ticket detail + restore draft from IndexedDB with stale-fetch protection
  const loadDetail = useCallback(
    async (ticketId: number, signal?: AbortSignal) => {
      const seq = ++detailSeqRef.current;
      setIsDetailLoading(true);
      setDetailLoadError(null);
      setDetailValidationError(null);
      setConflictTicket(null);

      try {
        const ticket = await fetchTicketDetail(ticketId, signal);
        if (seq !== detailSeqRef.current) return;

        let nextDraft = buildEmptyDraft(ticket, operator);
        try {
          const saved = await loadDraft(operator, ticketId);
          if (seq !== detailSeqRef.current) return;
          if (saved) {
            nextDraft = saved;
          }
          setStorageWarning(null);
        } catch {
          setStorageWarning("Could not read saved draft from IndexedDB.");
        }

        setSelectedTicket(ticket);
        setDraft(nextDraft);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (seq !== detailSeqRef.current) return;
        setDetailLoadError(
          err instanceof Error ? err.message : "Failed to load ticket details."
        );
      } finally {
        if (seq === detailSeqRef.current) {
          setIsDetailLoading(false);
        }
      }
    },
    [operator]
  );

  useEffect(() => {
    if (selectedTicketId === null) {
      setSelectedTicket(null);
      setDraft(null);
      setDetailLoadError(null);
      setDetailValidationError(null);
      setConflictTicket(null);
      return;
    }
    const controller = new AbortController();
    loadDetail(selectedTicketId, controller.signal);
    return () => controller.abort();
  }, [selectedTicketId, loadDetail]);

  const handleDraftChange = (patch: Partial<TicketDraft>) => {
    if (!draft || !selectedTicket) return;
    const updated: TicketDraft = {
      ...draft,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    setDraft(updated);
    setDetailValidationError(null);

    if (isDraftDirty(updated, selectedTicket)) {
      saveDraft(updated)
        .then(() => {
          setStorageWarning(null);
          setDraftTicketIds((prev) => new Set(prev).add(selectedTicket.id));
        })
        .catch(() => {
          setStorageWarning("Could not persist draft to IndexedDB; keeping changes in memory.");
        });
    } else {
      deleteDraft(operator, selectedTicket.id)
        .then(() => {
          setDraftTicketIds((prev) => {
            const next = new Set(prev);
            next.delete(selectedTicket.id);
            return next;
          });
        })
        .catch(() => {
          // Ignore
        });
    }
  };

  const clearDraftForTicket = async (ticketId: number) => {
    try {
      await deleteDraft(operator, ticketId);
      setDraftTicketIds((prev) => {
        const next = new Set(prev);
        next.delete(ticketId);
        return next;
      });
    } catch {
      // Ignore
    }
  };

  const handleSave = async (overrideStatus?: TicketStatus) => {
    if (!selectedTicket || !draft || isSaving) return;
    const nextStatus = overrideStatus ?? draft.status;
    setIsSaving(true);
    setDetailValidationError(null);
    setStatusBanner(null);

    try {
      const updated = await updateTicket(selectedTicket.id, {
        version: draft.baseVersion,
        actor: operator,
        technician: draft.assignedTechnician || null,
        priority: draft.priority,
        status: nextStatus,
        diagnosis: draft.diagnosis,
        handover_note: draft.handoverNote,
        new_note: draft.newNote.trim() ? draft.newNote.trim() : undefined,
        new_note_type: draft.newNoteType,
      });
      await clearDraftForTicket(selectedTicket.id);
      setSelectedTicket(updated);
      setDraft(buildEmptyDraft(updated, operator));
      setConflictTicket(null);
      setStatusBanner(`Saved ${updated.ticket_ref} (v${updated.version}).`);
      loadQueue();
    } catch (err) {
      if (err instanceof ApiConflictError) {
        setConflictTicket(err.serverTicket);
      } else if (err instanceof ApiValidationError || err instanceof ApiNetworkError) {
        setDetailValidationError(err.message);
      } else {
        setDetailValidationError("Unexpected error while saving ticket.");
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleMergeSave = async (merged: {
    technician: string | null;
    priority: TicketPriority;
    status: TicketStatus;
    diagnosis: string;
    handoverNote: string;
    newNote: string;
    newNoteType: NoteType;
  }) => {
    if (!conflictTicket || isSaving) return;
    setIsSaving(true);
    setDetailValidationError(null);

    try {
      const updated = await updateTicket(conflictTicket.id, {
        version: conflictTicket.version,
        actor: operator,
        technician: merged.technician,
        priority: merged.priority,
        status: merged.status,
        diagnosis: merged.diagnosis,
        handover_note: merged.handoverNote,
        new_note: merged.newNote.trim() ? merged.newNote.trim() : undefined,
        new_note_type: merged.newNoteType,
      });
      await clearDraftForTicket(conflictTicket.id);
      setSelectedTicket(updated);
      setDraft(buildEmptyDraft(updated, operator));
      setConflictTicket(null);
      setStatusBanner(`Merged and saved ${updated.ticket_ref} (v${updated.version}).`);
      loadQueue();
    } catch (err) {
      if (err instanceof ApiConflictError) {
        setConflictTicket(err.serverTicket);
      } else if (err instanceof ApiValidationError || err instanceof ApiNetworkError) {
        setDetailValidationError(err.message);
      } else {
        setDetailValidationError("Unexpected error while merging ticket.");
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleReloadServer = async () => {
    if (!selectedTicket) return;
    await clearDraftForTicket(selectedTicket.id);
    setConflictTicket(null);
    await loadDetail(selectedTicket.id);
    setStatusBanner(`Reloaded latest server state for ${selectedTicket.ticket_ref}.`);
  };

  const handleDiscardDraft = async () => {
    if (!selectedTicket) return;
    await clearDraftForTicket(selectedTicket.id);
    const freshTarget = conflictTicket ?? selectedTicket;
    setSelectedTicket(freshTarget);
    setDraft(buildEmptyDraft(freshTarget, operator));
    setConflictTicket(null);
    setDetailValidationError(null);
    setStatusBanner(`Discarded local draft for ${freshTarget.ticket_ref}.`);
  };

  const handleQuickAssign = async (ticket: TicketSummary, technician: string) => {
    if (!technician) return;
    try {
      const updated = await quickAssignTicket(ticket.id, {
        version: ticket.version,
        actor: operator,
        technician,
      });
      setStatusBanner(`Assigned ${updated.ticket_ref} to ${technician}.`);
      loadQueue();
      if (selectedTicketId === ticket.id) {
        loadDetail(ticket.id);
      }
    } catch (err) {
      setQueueError(
        err instanceof Error ? err.message : "Could not assign technician."
      );
    }
  };

  const handleCreateTicket = async (payload: {
    device: string;
    issue: string;
    owner_alias: string;
    technician: string | null;
    priority: TicketPriority;
  }) => {
    setIsCreating(true);
    setCreateError(null);
    try {
      const created = await createTicket({ ...payload, actor: operator });
      setIsCreateOpen(false);
      setPage(1);
      setSelectedTicketId(created.id);
      setStatusBanner(`Created ${created.ticket_ref}.`);
      loadQueue();
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : "Failed to create ticket.");
    } finally {
      setIsCreating(false);
    }
  };

  const hasUnsavedDraft =
    Boolean(draft && selectedTicket && isDraftDirty(draft, selectedTicket)) ||
    Boolean(selectedTicket && draftTicketIds.has(selectedTicket.id));

  return (
    <div className={`app-shell ${selectedTicketId !== null ? "has-selection" : ""}`}>
      <header className="topbar">
        <div className="topbar-brand">
          <h1>Repair Desk</h1>
          <span className="topbar-subtitle">Campus Workshop Service Log</span>
        </div>

        <div className="topbar-controls">
          <div className="operator-picker">
            <label htmlFor="operator-select">Local Operator (Simulated)</label>
            <select
              id="operator-select"
              value={operator}
              onChange={(e) => handleOperatorChange(e.target.value)}
            >
              {meta.technicians.map((tech) => (
                <option key={tech} value={tech}>
                  {tech}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setCreateError(null);
              setIsCreateOpen(true);
            }}
          >
            + Log Broken Device
          </button>
        </div>
      </header>

      {statusBanner && (
        <div className="status-toast" role="status" aria-live="polite">
          <span>{statusBanner}</span>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setStatusBanner(null)}
            aria-label="Dismiss message"
          >
            Dismiss
          </button>
        </div>
      )}

      <main className="workspace">
        <section className="queue-pane" aria-label="Work Queue">
          <form
            className="filter-bar"
            onSubmit={(e) => {
              e.preventDefault();
              setQ(searchInput);
              setPage(1);
            }}
          >
            <div className="filter-search">
              <label htmlFor="search-q" className="sr-only">
                Search tickets
              </label>
              <input
                id="search-q"
                type="search"
                value={searchInput}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  setQ(e.target.value);
                  setPage(1);
                }}
                placeholder="Search ref, device, issue, owner..."
              />
            </div>

            <div className="filter-selects">
              <label htmlFor="filter-status" className="sr-only">
                Filter by status
              </label>
              <select
                id="filter-status"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All Statuses</option>
                {meta.statuses.map((st) => (
                  <option key={st} value={st}>
                    {STATUS_LABELS[st]}
                  </option>
                ))}
              </select>

              <label htmlFor="filter-priority" className="sr-only">
                Filter by priority
              </label>
              <select
                id="filter-priority"
                value={priorityFilter}
                onChange={(e) => {
                  setPriorityFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All Priorities</option>
                {meta.priorities.map((p) => (
                  <option key={p} value={p}>
                    {PRIORITY_LABELS[p]}
                  </option>
                ))}
              </select>

              <label htmlFor="filter-tech" className="sr-only">
                Filter by technician
              </label>
              <select
                id="filter-tech"
                value={techFilter}
                onChange={(e) => {
                  setTechFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All Technicians</option>
                <option value="__unassigned__">Unassigned</option>
                {meta.technicians.map((tech) => (
                  <option key={tech} value={tech}>
                    {tech}
                  </option>
                ))}
              </select>
            </div>
          </form>

          {queueError && (
            <div className="alert alert-error" role="alert">
              <span>{queueError}</span>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => loadQueue()}>
                Retry
              </button>
            </div>
          )}

          {isQueueLoading ? (
            <p className="state-message" aria-busy="true">
              Loading service log...
            </p>
          ) : tickets.length === 0 ? (
            <div className="empty-state">
              <p>No repair tickets match the current filters.</p>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setSearchInput("");
                  setQ("");
                  setStatusFilter("");
                  setPriorityFilter("");
                  setTechFilter("");
                  setPage(1);
                }}
              >
                Clear filters
              </button>
            </div>
          ) : (
            <ul className="ticket-list" aria-label="Service log tickets">
              {tickets.map((t) => {
                const isSelected = t.id === selectedTicketId;
                const hasDraft = draftTicketIds.has(t.id);
                return (
                  <li
                    key={t.id}
                    className={`ticket-row ${isSelected ? "is-selected" : ""}`}
                  >
                    <button
                      type="button"
                      className="ticket-row-btn"
                      aria-current={isSelected ? "true" : undefined}
                      onClick={() => setSelectedTicketId(t.id)}
                    >
                      <div className="row-top">
                        <span className="ticket-ref">{t.ticket_ref}</span>
                        <span className={`status-badge status-${t.status}`}>
                          {STATUS_LABELS[t.status]}
                        </span>
                        <span className={`priority-tag priority-${t.priority}`}>
                          {PRIORITY_LABELS[t.priority]}
                        </span>
                        {hasDraft && <span className="draft-pill">Draft</span>}
                      </div>
                      <div className="row-device">{t.device}</div>
                      <div className="row-issue">{t.issue}</div>
                      <div className="row-meta">
                        <span>Owner: {t.owner_alias}</span>
                        <span>Tech: {t.technician || "Unassigned"}</span>
                        <span>v{t.version} · {formatShortDate(t.updated_at)}</span>
                      </div>
                    </button>

                    <div className="row-quick-assign">
                      <label htmlFor={`quick-assign-${t.id}`} className="sr-only">
                        Quick assign {t.ticket_ref}
                      </label>
                      <select
                        id={`quick-assign-${t.id}`}
                        value={t.technician || ""}
                        onChange={(e) => handleQuickAssign(t, e.target.value)}
                      >
                        <option value="" disabled>
                          Quick assign...
                        </option>
                        {meta.technicians.map((tech) => (
                          <option key={tech} value={tech}>
                            {tech}
                          </option>
                        ))}
                      </select>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          <nav className="pagination-bar" aria-label="Queue pagination">
            <span className="muted-text">
              Page {page} of {totalPages} ({total} tickets)
            </span>
            <div className="pagination-buttons">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Next
              </button>
            </div>
          </nav>
        </section>

        <section className="detail-pane" aria-label="Ticket Detail">
          <TicketDetailPanel
            ticket={selectedTicket}
            draft={draft}
            technicians={meta.technicians}
            currentOperator={operator}
            isLoading={isDetailLoading}
            isSaving={isSaving}
            hasUnsavedDraft={hasUnsavedDraft}
            loadError={detailLoadError}
            validationError={detailValidationError}
            storageWarning={storageWarning}
            conflictTicket={conflictTicket}
            onBackToQueue={() => setSelectedTicketId(null)}
            onDraftChange={handleDraftChange}
            onSave={handleSave}
            onDiscardDraft={handleDiscardDraft}
            onReloadServer={handleReloadServer}
            onMergeSave={handleMergeSave}
            onRetryLoad={() => {
              if (selectedTicketId !== null) loadDetail(selectedTicketId);
            }}
          />
        </section>
      </main>

      <CreateTicketModal
        isOpen={isCreateOpen}
        technicians={meta.technicians}
        currentOperator={operator}
        isSubmitting={isCreating}
        errorMessage={createError}
        onClose={() => setIsCreateOpen(false)}
        onSubmit={handleCreateTicket}
      />
    </div>
  );
}
export default App;
