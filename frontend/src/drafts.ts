import type { TicketDraft } from "./types";

const DB_NAME = "repair-desk-drafts";
const STORE_NAME = "drafts";
const DB_VERSION = 1;

export function makeDraftKey(technician: string, ticketId: number): string {
  return `${technician}::${ticketId}`;
}

function openDraftDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is unavailable in this browser."));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "key" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Failed to open IndexedDB."));
  });
}

export async function saveDraft(draft: TicketDraft): Promise<void> {
  const db = await openDraftDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(draft);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Failed to save draft."));
    });
  } finally {
    db.close();
  }
}

export async function loadDraft(technician: string, ticketId: number): Promise<TicketDraft | null> {
  const db = await openDraftDb();
  try {
    return await new Promise<TicketDraft | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(makeDraftKey(technician, ticketId));
      req.onsuccess = () => resolve((req.result as TicketDraft | undefined) ?? null);
      req.onerror = () => reject(req.error ?? new Error("Failed to read draft."));
    });
  } finally {
    db.close();
  }
}

export async function deleteDraft(technician: string, ticketId: number): Promise<void> {
  const db = await openDraftDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(makeDraftKey(technician, ticketId));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Failed to delete draft."));
    });
  } finally {
    db.close();
  }
}

export async function listDraftTicketIdsForTechnician(technician: string): Promise<Set<number>> {
  const db = await openDraftDb();
  try {
    return await new Promise<Set<number>>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const items = (req.result as TicketDraft[]) ?? [];
        const ids = new Set<number>();
        for (const item of items) {
          if (item.technician === technician) {
            ids.add(item.ticketId);
          }
        }
        resolve(ids);
      };
      req.onerror = () => reject(req.error ?? new Error("Failed to list drafts."));
    });
  } finally {
    db.close();
  }
}
