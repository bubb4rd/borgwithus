import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { BorgAiProvider } from "../context/BorgAiContext";
import { POLL_FAST_MS } from "../lib/useBorgAi";
import JugConfigurator from "./JugConfigurator";

const mockRpc = jest.fn();
const mockInvoke = jest.fn();

jest.mock("../context/AuthContext", () => ({
  useAuth: () => ({
    online: true,
    ready: true,
    user: { id: "user-1", email: "member@example.com" },
    displayName: "Member",
    isAdmin: false,
  }),
}));

jest.mock("../context/BorgsContext", () => ({
  useBorgs: () => ({
    names: ["SpongeBorg", "Heisenborg"],
    avoid: ["SpongeBorg", "Heisenborg"],
  }),
}));

jest.mock("../context/LikesContext", () => ({
  useLikes: () => ({
    liked: new Set(),
    toggle: () => {},
  }),
}));

jest.mock("../context/DislikesContext", () => ({
  useDislikes: () => ({
    disliked: new Set(),
    toggle: () => {},
  }),
}));

jest.mock("../lib/jugRenderer", () => ({
  CLEAR: "Clear",
  SCENE: { width: 1080, height: 1350 },
  drawScene: () => {},
  loadFlavourPhoto: () => Promise.resolve(undefined),
  loadJugAssets: () => Promise.resolve({}),
  renderJugImage: () => Promise.resolve(new Blob(["img"], { type: "image/jpeg" })),
}));

jest.mock("../lib/generatorExperiment", () => ({
  experimentTags: () => ({}),
  logGeneratorEvent: jest.fn(),
  logRoll: jest.fn(),
}));

jest.mock("../lib/useReveal", () => () => [jest.fn(), true]);

jest.mock("../lib/supabase", () => ({
  supabase: {
    rpc: (...args) => mockRpc(...args),
    functions: {
      invoke: (...args) => mockInvoke(...args),
    },
  },
}));

async function flushMicrotasks(count = 4) {
  for (let i = 0; i < count; i += 1) {
    await Promise.resolve();
  }
}

describe("JugConfigurator durable BORG AI UX", () => {
  beforeAll(() => {
    global.ResizeObserver = class {
      observe() {}
      disconnect() {}
    };
    HTMLCanvasElement.prototype.getContext = () => null;
  });

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date("2026-12-22T20:00:00Z"));
    window.localStorage.clear();
    window.sessionStorage.clear();
    mockRpc.mockReset();
    mockInvoke.mockReset();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test("auto-opens BORG AI mode on return when a roll is in progress and displays it once ready", async () => {
    const startedIso = new Date(Date.now() - 2000).toISOString();
    mockRpc
      .mockResolvedValueOnce({
        data: {
          limit: 5,
          remaining: 4,
          pending: { id: 12, theme: "NBA", started_at: startedIso },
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
            id: 12,
            theme: "NBA",
            outcome: "named",
            name: "LeBorg James",
            error: null,
            today: true,
            started_at: startedIso,
            finished_at: new Date().toISOString(),
          },
          history: [
            {
              id: 12,
              name: "LeBorg James",
              theme: "NBA",
              today: true,
              created_at: new Date().toISOString(),
            },
          ],
        },
        error: null,
      });

    render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <BorgAiProvider>
          <JugConfigurator />
        </BorgAiProvider>
      </MemoryRouter>
    );

    await act(async () => {
      await flushMicrotasks();
    });

    // Automatically focused on BORG AI tab showing in-progress roll
    expect(screen.getByRole("button", { name: /^BORG AI/i })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(/Cooking up a BORG/i)).toBeInTheDocument();
    expect(screen.getByDisplayValue("NBA")).toBeInTheDocument();

    // Poll settles -> name appears on the jug and in recent rolls
    await act(async () => {
      jest.advanceTimersByTime(POLL_FAST_MS);
      await flushMicrotasks();
    });

    expect(screen.getAllByText("LeBorg James").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole("button", { name: "LeBorg James" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
  });

  test("shows a roll that finished while away and lets the user revisit earlier AI rolls", async () => {
    window.localStorage.setItem("borg_ai_watched_gen:user-1", "21");
    mockRpc.mockResolvedValueOnce({
      data: {
        limit: 5,
        remaining: 3,
        pending: null,
        latest: {
          id: 21,
          theme: "movies",
          outcome: "named",
          name: "Ron Borgundy",
          error: null,
          today: true,
          started_at: new Date(Date.now() - 25_000).toISOString(),
          finished_at: new Date(Date.now() - 5_000).toISOString(),
        },
        history: [
          {
            id: 21,
            name: "Ron Borgundy",
            theme: "movies",
            today: true,
            created_at: new Date(Date.now() - 5_000).toISOString(),
          },
          {
            id: 20,
            name: "Pablo Escoborg",
            theme: "crime",
            today: true,
            created_at: new Date(Date.now() - 90_000).toISOString(),
          },
        ],
      },
      error: null,
    });

    render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <BorgAiProvider>
          <JugConfigurator />
        </BorgAiProvider>
      </MemoryRouter>
    );

    await act(async () => {
      await flushMicrotasks();
    });

    // Newly finished roll automatically restored onto the jug in BORG AI mode
    expect(screen.getByRole("button", { name: /^BORG AI/i })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Ron Borgundy" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );

    // User can go back to an earlier roll with one click
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Pablo Escoborg" }));
      await flushMicrotasks();
    });
    expect(screen.getByRole("button", { name: "Pablo Escoborg" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(screen.getByRole("img", { name: /Pablo Escoborg/i })).toBeInTheDocument();
  });
});
