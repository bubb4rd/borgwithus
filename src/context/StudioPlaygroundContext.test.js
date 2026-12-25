import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import {
  STUDIO_POLL_FAST_MS,
  StudioPlaygroundProvider,
  useStudioPlayground,
} from "./StudioPlaygroundContext";

const mockFetchStudioRuns = jest.fn();
const mockPromoteStudioRun = jest.fn();
const mockStartStudioBatch = jest.fn();

let mockAuth = { user: { id: "admin-1" }, isAdmin: true };

jest.mock("./AuthContext", () => ({
  useAuth: () => mockAuth,
}));

jest.mock("./BorgsContext", () => ({
  useBorgs: () => ({ avoid: ["SpongeBorg"] }),
}));

jest.mock("../pages/admin/studioApi", () => ({
  fetchStudioRuns: (...args) => mockFetchStudioRuns(...args),
  promoteStudioRun: (...args) => mockPromoteStudioRun(...args),
  startStudioBatch: (...args) => mockStartStudioBatch(...args),
}));

async function flushMicrotasks(count = 4) {
  for (let i = 0; i < count; i += 1) {
    await Promise.resolve();
  }
}

function StudioHarness() {
  const pg = useStudioPlayground();
  return (
    <div>
      <button type="button" onClick={() => pg.setMode("compare")}>
        Compare mode
      </button>
      <button
        type="button"
        onClick={() => pg.generate({ promptIds: [10, 11] })}
      >
        Generate
      </button>
      {pg.recentGroups.map((group) => (
        <button
          key={group.batchGroup}
          type="button"
          onClick={() => pg.selectGroup(group)}
        >
          Group {group.batchGroup}
        </button>
      ))}
      <span data-testid="mode">{pg.mode}</span>
      <span data-testid="active">{String(pg.hasActiveRun)}</span>
      <span data-testid="run0-status">{pg.runs[0]?.status ?? "none"}</span>
      <span data-testid="run0-first">{pg.runs[0]?.pairs?.[0]?.name ?? ""}</span>
      <span data-testid="run1-status">{pg.runs[1]?.status ?? "none"}</span>
      <span data-testid="run1-first">{pg.runs[1]?.pairs?.[0]?.name ?? ""}</span>
      <span data-testid="groups-count">{String(pg.recentGroups.length)}</span>
    </div>
  );
}

describe("StudioPlaygroundContext durable runs & tab switching", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date("2026-12-22T20:00:00Z"));
    mockAuth = { user: { id: "admin-1" }, isAdmin: true };
    mockFetchStudioRuns.mockReset();
    mockPromoteStudioRun.mockReset();
    mockStartStudioBatch.mockReset();
    mockFetchStudioRuns.mockResolvedValue([]);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test("keeps a compare A/B generation running across admin tab unmounts and settles both slots", async () => {
    const startedIso = new Date().toISOString();
    const pendingRows = [
      {
        id: 201,
        prompt_id: 10,
        slot: 0,
        mode: "compare",
        batch_group: "grp-1",
        is_prefetch: false,
        theme: "NBA",
        topic: null,
        status: "pending",
        started_at: startedIso,
        finished_at: null,
        ms: null,
        result: null,
        error: null,
      },
      {
        id: 202,
        prompt_id: 11,
        slot: 1,
        mode: "compare",
        batch_group: "grp-1",
        is_prefetch: false,
        theme: "NBA",
        topic: null,
        status: "queued",
        started_at: startedIso,
        finished_at: null,
        ms: null,
        result: null,
        error: null,
      },
    ];

    const halfDoneRows = [
      {
        ...pendingRows[0],
        status: "ready",
        finished_at: new Date(Date.now() + 1200).toISOString(),
        ms: 1200,
        result: {
          version: 1,
          pairs: [{ original: "LeBron James", name: "LeBorg James", source: "model", swap: true }],
          dropped: [],
          lost: [],
          prompt: { system: "sys", user: "usr" },
          raw: "LeBron James -> LeBorg James",
        },
      },
      {
        ...pendingRows[1],
        status: "pending",
        started_at: new Date(Date.now() + 1200).toISOString(),
      },
    ];

    const allDoneRows = [
      halfDoneRows[0],
      {
        ...pendingRows[1],
        status: "ready",
        finished_at: new Date(Date.now() + 2400).toISOString(),
        ms: 1100,
        result: {
          version: 2,
          pairs: [{ original: "Michael Jordan", name: "Michael Borgan", source: "code", swap: true }],
          dropped: [],
          lost: [],
          prompt: { system: "sys2", user: "usr2" },
          raw: "Michael Jordan -> Michael Borgan",
        },
      },
    ];

    mockFetchStudioRuns
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce(halfDoneRows)
      .mockResolvedValueOnce(allDoneRows);

    mockStartStudioBatch.mockResolvedValueOnce({
      async: true,
      mode: "compare",
      batchGroup: "grp-1",
      runs: pendingRows,
    });

    function AdminShellSim({ tab }) {
      return (
        <StudioPlaygroundProvider>
          {tab === "studio" ? <StudioHarness /> : <div data-testid="dashboard-tab">Dashboard</div>}
        </StudioPlaygroundProvider>
      );
    }

    const { rerender } = render(<AdminShellSim tab="studio" />);
    await act(async () => {
      await flushMicrotasks();
    });

    fireEvent.click(screen.getByRole("button", { name: "Compare mode" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Generate" }));
      await flushMicrotasks();
    });

    expect(screen.getByTestId("active")).toHaveTextContent("true");
    expect(screen.getByTestId("run0-status")).toHaveTextContent("loading");
    expect(screen.getByTestId("run1-status")).toHaveTextContent("queued");

    // Admin switches to Dashboard tab while batches are generating
    rerender(<AdminShellSim tab="dashboard" />);
    expect(screen.getByTestId("dashboard-tab")).toBeInTheDocument();

    // First poll: A finishes, B starts loading
    await act(async () => {
      jest.advanceTimersByTime(STUDIO_POLL_FAST_MS);
      await flushMicrotasks();
    });

    // Switch back to Studio mid-compare: A is already visible while B is loading
    rerender(<AdminShellSim tab="studio" />);
    expect(screen.getByTestId("run0-status")).toHaveTextContent("ready");
    expect(screen.getByTestId("run0-first")).toHaveTextContent("LeBorg James");
    expect(screen.getByTestId("run1-status")).toHaveTextContent("loading");
    expect(screen.getByTestId("active")).toHaveTextContent("true");

    // Second poll: B finishes too
    await act(async () => {
      jest.advanceTimersByTime(STUDIO_POLL_FAST_MS);
      await flushMicrotasks();
    });

    expect(screen.getByTestId("run1-status")).toHaveTextContent("ready");
    expect(screen.getByTestId("run1-first")).toHaveTextContent("Michael Borgan");
    expect(screen.getByTestId("active")).toHaveTextContent("false");
  });

  test("hydrates an in-progress run after page reload and lets admin switch back to older batches", async () => {
    const now = Date.now();
    const olderReady = {
      id: 300,
      prompt_id: 10,
      slot: 0,
      mode: "single",
      batch_group: "grp-old",
      is_prefetch: false,
      theme: "movies",
      topic: null,
      status: "ready",
      started_at: new Date(now - 60_000).toISOString(),
      finished_at: new Date(now - 55_000).toISOString(),
      ms: 5000,
      result: {
        version: 1,
        pairs: [{ original: "Ron Burgundy", name: "Ron Borgundy", source: "model", swap: true }],
        dropped: [],
        lost: [],
        prompt: { system: "s", user: "u" },
        raw: "Ron Burgundy -> Ron Borgundy",
      },
      error: null,
    };
    const activePending = {
      id: 301,
      prompt_id: 11,
      slot: 0,
      mode: "single",
      batch_group: "grp-new",
      is_prefetch: false,
      theme: "rap",
      topic: null,
      status: "pending",
      started_at: new Date(now - 5_000).toISOString(),
      finished_at: null,
      ms: null,
      result: null,
      error: null,
    };
    const activeReady = {
      ...activePending,
      status: "ready",
      finished_at: new Date(now + 1200).toISOString(),
      ms: 6200,
      result: {
        version: 2,
        pairs: [{ original: "Playboi Carti", name: "Playborg Carti", source: "model", swap: true }],
        dropped: [],
        lost: [],
        prompt: { system: "s2", user: "u2" },
        raw: "Playboi Carti -> Playborg Carti",
      },
    };

    mockFetchStudioRuns
      .mockResolvedValueOnce([activePending, olderReady])
      .mockResolvedValueOnce([activeReady, olderReady]);

    render(
      <StudioPlaygroundProvider>
        <StudioHarness />
      </StudioPlaygroundProvider>
    );

    await act(async () => {
      await flushMicrotasks();
    });

    // Hydrated directly into the in-progress batch with both recent groups available
    expect(screen.getByTestId("active")).toHaveTextContent("true");
    expect(screen.getByTestId("run0-status")).toHaveTextContent("loading");
    expect(screen.getByTestId("groups-count")).toHaveTextContent("2");

    // Admin can even inspect the older batch while the new one finishes in the background
    fireEvent.click(screen.getByRole("button", { name: "Group grp-old" }));
    expect(screen.getByTestId("run0-first")).toHaveTextContent("Ron Borgundy");
    expect(screen.getByTestId("active")).toHaveTextContent("true");

    // New batch settles on next poll
    await act(async () => {
      jest.advanceTimersByTime(STUDIO_POLL_FAST_MS);
      await flushMicrotasks();
    });

    expect(screen.getByTestId("active")).toHaveTextContent("false");

    // Switch back to the newly finished batch
    fireEvent.click(screen.getByRole("button", { name: "Group grp-new" }));
    expect(screen.getByTestId("run0-status")).toHaveTextContent("ready");
    expect(screen.getByTestId("run0-first")).toHaveTextContent("Playborg Carti");
  });

  test("does not query Studio runs for non-admin users", async () => {
    mockAuth = { user: { id: "member-1" }, isAdmin: false };
    render(
      <StudioPlaygroundProvider>
        <StudioHarness />
      </StudioPlaygroundProvider>
    );
    await act(async () => {
      await flushMicrotasks();
    });

    expect(mockFetchStudioRuns).not.toHaveBeenCalled();
    expect(screen.getByTestId("run0-status")).toHaveTextContent("none");
  });
});
