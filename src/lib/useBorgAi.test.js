import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { BorgAiProvider } from "../context/BorgAiContext";
import useBorgAi, { POLL_FAST_MS, WARMING_THRESHOLD_MS } from "./useBorgAi";

const mockRpc = jest.fn();
const mockInvoke = jest.fn();
let mockAuthUser = { id: "user-1" };

jest.mock("../context/AuthContext", () => ({
  useAuth: () => ({ user: mockAuthUser }),
}));

jest.mock("../context/BorgsContext", () => ({
  useBorgs: () => ({ avoid: [] }),
}));

jest.mock("./generatorExperiment", () => ({
  experimentTags: () => ({}),
}));

jest.mock("./supabase", () => ({
  supabase: {
    rpc: (...args) => mockRpc(...args),
    functions: {
      invoke: (...args) => mockInvoke(...args),
    },
  },
}));

function Harness({ userId = "user-1" }) {
  const ai = useBorgAi(userId);
  return (
    <div>
      <button type="button" onClick={() => ai.generate("sports")}>
        Go
      </button>
      {ai.history.map((roll) => (
        <button key={roll.id} type="button" onClick={() => ai.selectRoll(roll)}>
          Pick {roll.name}
        </button>
      ))}
      <span data-testid="loading">{String(ai.loading)}</span>
      <span data-testid="warming">{String(ai.warming)}</span>
      <span data-testid="result">{ai.result ?? ""}</span>
      <span data-testid="error">{ai.error ?? ""}</span>
      <span data-testid="theme">{ai.theme}</span>
      <span data-testid="remaining">{ai.credits ? String(ai.credits.remaining) : ""}</span>
      <span data-testid="history-count">{String(ai.history.length)}</span>
      <span data-testid="unseen">{ai.unseenFinish?.name ?? ai.unseenFinish?.error ?? ""}</span>
    </div>
  );
}

async function flushMicrotasks(count = 4) {
  for (let i = 0; i < count; i += 1) {
    await Promise.resolve();
  }
}

describe("useBorgAi durable generation & persistence", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date("2026-12-22T20:00:00Z"));
    window.localStorage.clear();
    window.sessionStorage.clear();
    mockAuthUser = { id: "user-1" };
    mockRpc.mockReset();
    mockInvoke.mockReset();
    mockRpc.mockResolvedValue({ data: { limit: 5, remaining: 5 }, error: null });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test("marks request as warming after threshold and clears it when the name arrives", async () => {
    let resolveInvoke;
    mockInvoke.mockReturnValue(
      new Promise((resolve) => {
        resolveInvoke = resolve;
      })
    );

    render(<Harness />);
    await act(async () => {
      await flushMicrotasks();
    });

    fireEvent.click(screen.getByRole("button", { name: "Go" }));
    expect(screen.getByTestId("loading")).toHaveTextContent("true");
    expect(screen.getByTestId("warming")).toHaveTextContent("false");

    act(() => {
      jest.advanceTimersByTime(WARMING_THRESHOLD_MS);
    });
    expect(screen.getByTestId("warming")).toHaveTextContent("true");

    await act(async () => {
      resolveInvoke({ data: { name: "LeBorg James", remaining: 4 }, error: null });
      await flushMicrotasks();
    });

    expect(screen.getByTestId("loading")).toHaveTextContent("false");
    expect(screen.getByTestId("warming")).toHaveTextContent("false");
    expect(screen.getByTestId("result")).toHaveTextContent("LeBorg James");
  });

  test("handles 202 async background job and polls get_ai_generation_state until settled", async () => {
    const startedIso = new Date().toISOString();
    mockRpc
      .mockResolvedValueOnce({
        data: { limit: 5, remaining: 5, pending: null, latest: null, history: [] },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          limit: 5,
          remaining: 4,
          pending: { id: 42, theme: "sports", started_at: startedIso },
          latest: null,
          history: [],
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          limit: 5,
          remaining: 4,
          pending: null,
          latest: {
            id: 42,
            theme: "sports",
            outcome: "named",
            name: "LeBorg James",
            error: null,
            today: true,
            started_at: startedIso,
            finished_at: new Date(Date.now() + 2500).toISOString(),
          },
          history: [
            {
              id: 42,
              name: "LeBorg James",
              theme: "sports",
              today: true,
              created_at: new Date(Date.now() + 2500).toISOString(),
            },
          ],
        },
        error: null,
      });

    mockInvoke.mockResolvedValueOnce({
      data: {
        status: "pending",
        id: 42,
        theme: "sports",
        started_at: startedIso,
        limit: 5,
        remaining: 4,
      },
      error: null,
    });

    render(<Harness />);
    await act(async () => {
      await flushMicrotasks();
    });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Go" }));
      await flushMicrotasks();
    });

    expect(screen.getByTestId("loading")).toHaveTextContent("true");
    expect(screen.getByTestId("remaining")).toHaveTextContent("4");
    expect(window.localStorage.getItem("borg_ai_watched_gen:user-1")).toBe("42");

    // First poll: still pending
    await act(async () => {
      jest.advanceTimersByTime(POLL_FAST_MS);
      await flushMicrotasks();
    });
    expect(screen.getByTestId("loading")).toHaveTextContent("true");

    // Second poll: settled with name
    await act(async () => {
      jest.advanceTimersByTime(POLL_FAST_MS);
      await flushMicrotasks();
    });
    expect(screen.getByTestId("loading")).toHaveTextContent("false");
    expect(screen.getByTestId("result")).toHaveTextContent("LeBorg James");
    expect(screen.getByTestId("history-count")).toHaveTextContent("1");
    expect(window.localStorage.getItem("borg_ai_watched_gen:user-1")).toBeNull();
  });

  test("resumes an in-progress generation after reload with accurate warming state", async () => {
    const startedTenSecondsAgo = new Date(Date.now() - 10_000).toISOString();
    mockRpc
      .mockResolvedValueOnce({
        data: {
          limit: 5,
          remaining: 4,
          pending: { id: 77, theme: "finals week", started_at: startedTenSecondsAgo },
          latest: null,
          history: [],
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          limit: 5,
          remaining: 4,
          pending: null,
          latest: {
            id: 77,
            theme: "finals week",
            outcome: "named",
            name: "Exam Borg",
            error: null,
            today: true,
            started_at: startedTenSecondsAgo,
            finished_at: new Date().toISOString(),
          },
          history: [
            {
              id: 77,
              name: "Exam Borg",
              theme: "finals week",
              today: true,
              created_at: new Date().toISOString(),
            },
          ],
        },
        error: null,
      });

    render(<Harness />);
    await act(async () => {
      await flushMicrotasks();
    });

    // Immediately shows in-progress, theme restored, and warming already true (10s > 6s).
    expect(screen.getByTestId("loading")).toHaveTextContent("true");
    expect(screen.getByTestId("warming")).toHaveTextContent("true");
    expect(screen.getByTestId("theme")).toHaveTextContent("finals week");

    await act(async () => {
      jest.advanceTimersByTime(POLL_FAST_MS);
      await flushMicrotasks();
    });

    expect(screen.getByTestId("loading")).toHaveTextContent("false");
    expect(screen.getByTestId("result")).toHaveTextContent("Exam Borg");
  });

  test("recovers a roll that finished while the user had left the site", async () => {
    window.localStorage.setItem("borg_ai_watched_gen:user-1", "88");
    mockRpc.mockResolvedValueOnce({
      data: {
        limit: 5,
        remaining: 3,
        pending: null,
        latest: {
          id: 88,
          theme: "hip-hop",
          outcome: "named",
          name: "Playborg Carti",
          error: null,
          today: true,
          started_at: new Date(Date.now() - 40_000).toISOString(),
          finished_at: new Date(Date.now() - 15_000).toISOString(),
        },
        history: [
          {
            id: 88,
            name: "Playborg Carti",
            theme: "hip-hop",
            today: true,
            created_at: new Date(Date.now() - 15_000).toISOString(),
          },
          {
            id: 87,
            name: "Heisenborg",
            theme: "tv",
            today: true,
            created_at: new Date(Date.now() - 120_000).toISOString(),
          },
        ],
      },
      error: null,
    });

    render(<Harness />);
    await act(async () => {
      await flushMicrotasks();
    });

    expect(screen.getByTestId("result")).toHaveTextContent("Playborg Carti");
    expect(screen.getByTestId("unseen")).toHaveTextContent("Playborg Carti");
    expect(screen.getByTestId("remaining")).toHaveTextContent("3");
    expect(window.localStorage.getItem("borg_ai_watched_gen:user-1")).toBeNull();

    // User can go back to an earlier roll in history
    fireEvent.click(screen.getByRole("button", { name: "Pick Heisenborg" }));
    expect(screen.getByTestId("result")).toHaveTextContent("Heisenborg");
  });

  test("recovers a refunded failure that happened while away without stranding the credit", async () => {
    window.localStorage.setItem("borg_ai_watched_gen:user-1", "91");
    mockRpc.mockResolvedValueOnce({
      data: {
        limit: 5,
        remaining: 5,
        pending: null,
        latest: {
          id: 91,
          theme: "movies",
          outcome: "refunded",
          name: null,
          error: "BORG AI came up empty. Your credit was refunded, try again.",
          today: true,
          started_at: new Date(Date.now() - 30_000).toISOString(),
          finished_at: new Date(Date.now() - 5_000).toISOString(),
        },
        history: [],
      },
      error: null,
    });

    render(<Harness />);
    await act(async () => {
      await flushMicrotasks();
    });

    expect(screen.getByTestId("remaining")).toHaveTextContent("5");
    expect(screen.getByTestId("error")).toHaveTextContent(
      "BORG AI came up empty. Your credit was refunded, try again."
    );
  });

  test("persists in-flight generation across page unmounts when wrapped in BorgAiProvider", async () => {
    const startedIso = new Date().toISOString();
    mockRpc
      .mockResolvedValueOnce({
        data: { limit: 5, remaining: 5, pending: null, latest: null, history: [] },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          limit: 5,
          remaining: 4,
          pending: null,
          latest: {
            id: 55,
            theme: "sports",
            outcome: "named",
            name: "Michael Borgan",
            error: null,
            today: true,
            started_at: startedIso,
            finished_at: new Date(Date.now() + 1200).toISOString(),
          },
          history: [
            {
              id: 55,
              name: "Michael Borgan",
              theme: "sports",
              today: true,
              created_at: new Date(Date.now() + 1200).toISOString(),
            },
          ],
        },
        error: null,
      });

    mockInvoke.mockResolvedValueOnce({
      data: {
        status: "pending",
        id: 55,
        theme: "sports",
        started_at: startedIso,
        limit: 5,
        remaining: 4,
      },
      error: null,
    });

    function AppShell({ page }) {
      return (
        <BorgAiProvider>
          {page === "home" ? <Harness /> : <div data-testid="other-page">Other page</div>}
        </BorgAiProvider>
      );
    }

    const { rerender } = render(<AppShell page="home" />);
    await act(async () => {
      await flushMicrotasks();
    });

    // Start roll on Home
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Go" }));
      await flushMicrotasks();
    });
    expect(screen.getByTestId("loading")).toHaveTextContent("true");

    // Switch away to another page while still generating
    rerender(<AppShell page="borgai" />);
    expect(screen.getByTestId("other-page")).toBeInTheDocument();

    // Poll settles while user is on the other page
    await act(async () => {
      jest.advanceTimersByTime(POLL_FAST_MS);
      await flushMicrotasks();
    });

    // Switch back to Home: generated roll is waiting right there
    rerender(<AppShell page="home" />);
    expect(screen.getByTestId("loading")).toHaveTextContent("false");
    expect(screen.getByTestId("result")).toHaveTextContent("Michael Borgan");
    expect(screen.getByTestId("remaining")).toHaveTextContent("4");
  });
});
