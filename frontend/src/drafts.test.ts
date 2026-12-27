import { describe, expect, it } from "vitest";
import { deleteDraft, listDraftTicketIdsForTechnician, loadDraft, makeDraftKey, saveDraft } from "./drafts";
import type { TicketDraft } from "./types";

describe("IndexedDB draft persistence", () => {
  it("saves, loads, lists, and deletes drafts per technician and ticket", async () => {
    const draftA: TicketDraft = {
      key: makeDraftKey("Alex Rivera", 1),
      technician: "Alex Rivera",
      ticketId: 1,
      baseVersion: 1,
      assignedTechnician: "Alex Rivera",
      priority: "high",
      status: "diagnosing",
      diagnosis: "Fan bearing noisy at 48C",
      handoverNote: "",
      newNote: "Checked intake filter",
      newNoteType: "diagnosis",
      updatedAt: new Date().toISOString(),
    };

    const draftB: TicketDraft = {
      ...draftA,
      key: makeDraftKey("Priya Nair", 1),
      technician: "Priya Nair",
      diagnosis: "Priya's separate draft",
    };

    await saveDraft(draftA);
    await saveDraft(draftB);

    const loadedA = await loadDraft("Alex Rivera", 1);
    const loadedB = await loadDraft("Priya Nair", 1);
    expect(loadedA?.diagnosis).toBe("Fan bearing noisy at 48C");
    expect(loadedB?.diagnosis).toBe("Priya's separate draft");

    const idsForAlex = await listDraftTicketIdsForTechnician("Alex Rivera");
    expect(idsForAlex.has(1)).toBe(true);

    await deleteDraft("Alex Rivera", 1);
    expect(await loadDraft("Alex Rivera", 1)).toBeNull();
    expect(await loadDraft("Priya Nair", 1)).not.toBeNull();
  });
});
