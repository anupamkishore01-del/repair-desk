import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "./App";

const mockMeta = {
  technicians: ["Alex Rivera", "Priya Nair"],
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
};

const ticket1 = {
  id: 1,
  ticket_ref: "RD-2026-001",
  device: "Epson EB-982W Classroom Projector",
  issue: "Intermittent cooling fan rattle",
  owner_alias: "bio-av-desk",
  technician: "Alex Rivera",
  status: "diagnosing",
  priority: "high",
  diagnosis: "Fan bearing noisy",
  handover_note: "",
  version: 1,
  updated_by: "Alex Rivera",
  created_at: "2026-12-24T10:00:00Z",
  updated_at: "2026-12-25T10:00:00Z",
  allowed_transitions: ["awaiting_parts", "ready", "assigned"],
  history_entries: [],
  repair_notes: [],
};

const ticket2 = {
  ...ticket1,
  id: 2,
  ticket_ref: "RD-2026-002",
  device: "Borrowed Lenovo 65W USB-C Power Adapter",
  issue: "Frayed strain relief",
  version: 1,
};

describe("App component", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    window.history.replaceState(null, "", "/");
  });

  it("shows error state when server is disconnected and retries cleanly", async () => {
    let calls = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/meta")) {
        return new Response(JSON.stringify(mockMeta), { status: 200 });
      }
      calls += 1;
      if (calls === 1) {
        throw new TypeError("Failed to fetch");
      }
      return new Response(
        JSON.stringify({ items: [ticket1], total: 1, page: 1, page_size: 10, total_pages: 1 }),
        { status: 200 }
      );
    });

    render(<App />);
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/Cannot reach the Repair Desk server/i);
    });

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => {
      expect(screen.getByText("Epson EB-982W Classroom Projector")).toBeInTheDocument();
    });
  });

  it("prevents stale fetch from replacing a newly opened ticket", async () => {
    let resolveTicket1!: (value: Response) => void;
    const ticket1Promise = new Promise<Response>((resolve) => {
      resolveTicket1 = resolve;
    });

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/meta")) {
        return new Response(JSON.stringify(mockMeta), { status: 200 });
      }
      if (url.endsWith("/api/tickets/1")) {
        return ticket1Promise;
      }
      if (url.endsWith("/api/tickets/2")) {
        return new Response(JSON.stringify(ticket2), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          items: [ticket1, ticket2],
          total: 2,
          page: 1,
          page_size: 10,
          total_pages: 1,
        }),
        { status: 200 }
      );
    });

    render(<App />);
    await waitFor(() => {
      expect(screen.getByText("Epson EB-982W Classroom Projector")).toBeInTheDocument();
    });

    // Click ticket 1 (slow), then immediately click ticket 2 (fast)
    fireEvent.click(screen.getByRole("button", { name: /Epson EB-982W Classroom Projector/i }));
    fireEvent.click(screen.getByRole("button", { name: /Borrowed Lenovo 65W USB-C Power Adapter/i }));

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Borrowed Lenovo 65W USB-C Power Adapter" })).toBeInTheDocument();
    });

    // Now resolve slow ticket 1 response — it must NOT replace ticket 2!
    resolveTicket1(new Response(JSON.stringify(ticket1), { status: 200 }));
    await new Promise((r) => setTimeout(r, 30));

    expect(screen.getByRole("heading", { name: "Borrowed Lenovo 65W USB-C Power Adapter" })).toBeInTheDocument();
  });
});
