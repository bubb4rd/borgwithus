import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import StudioInbox from "./StudioInbox";

const SAMPLE_ITEMS = [
  {
    id: 101,
    name: "LeBorg James",
    original: "LeBron James",
    source: "model",
    origin: "harvest",
    prompt_id: 2,
    prompt_version: 2,
    theme: "NBA",
    topic: null,
    swap_score: 8,
    created_at: "2026-12-24T20:00:00Z",
  },
  {
    id: 102,
    name: "Pearl Harborg",
    original: "Pearl Harbor",
    source: "code",
    origin: "slipstream",
    prompt_id: 2,
    prompt_version: 2,
    theme: "",
    topic: "US history",
    swap_score: 8,
    created_at: "2026-12-24T19:00:00Z",
  },
];

const SAMPLE_CONFIG = {
  slipstream_enabled: true,
  nightly_enabled: true,
  inbox_cap: 40,
  min_swap_score: 6,
  slipstream_cooldown_min: 10,
  nightly_max_batches: 4,
  topic_mode: "roam",
  focus_themes: [],
  focus_updated_at: null,
  last_slipstream_at: null,
  last_nightly_at: null,
  last_nightly_added: 0,
};

function makeProps(overrides = {}) {
  return {
    isActive: true,
    inbox: {
      pendingCount: SAMPLE_ITEMS.length,
      items: SAMPLE_ITEMS,
      config: SAMPLE_CONFIG,
      stats: { harvested_7d: 10, slipstream_7d: 5, nightly_7d: 12, approved_7d: 8 },
    },
    loading: false,
    error: null,
    exampleKeys: new Set(),
    onRefresh: jest.fn(),
    onDecide: jest.fn().mockResolvedValue({ status: "approved", rating: { id: 55 } }),
    onUndo: jest.fn().mockResolvedValue({ id: 101 }),
    onSaveConfig: jest.fn().mockResolvedValue(SAMPLE_CONFIG),
    onClearInbox: jest.fn().mockResolvedValue(2),
    onTriggerBurst: jest.fn().mockResolvedValue({ status: "ok", added: 6, batches: 1 }),
    onSwitchToPlayground: jest.fn(),
    ...overrides,
  };
}

describe("StudioInbox rapid-fire triage & passive settings", () => {
  test("supports rapid-fire keyboard shortcuts: approve (1), pass (X), star (S), bad chip (2), fix (3), and undo (Z)", async () => {
    const props = makeProps();
    render(<StudioInbox {...props} />);

    expect(screen.getByText("LeBorg James")).toBeInTheDocument();
    expect(screen.getByText("Member theme: NBA")).toBeInTheDocument();
    expect(screen.getByText("Pearl Harborg")).toBeInTheDocument(); // up-next peek

    // Key 1 approves top card to board
    fireEvent.keyDown(document, { key: "1" });
    await waitFor(() =>
      expect(props.onDecide).toHaveBeenCalledWith(SAMPLE_ITEMS[0], {
        action: "approve",
        reason: "",
        fixedName: "",
        star: false,
      })
    );

    // Undo banner appears and Z triggers undo
    expect(await screen.findByText(/Approved “LeBorg James”/i)).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "z" });
    await waitFor(() => expect(props.onUndo).toHaveBeenCalledWith(101));

    // Key X passes without needing a reason
    fireEvent.keyDown(document, { key: "x" });
    await waitFor(() =>
      expect(props.onDecide).toHaveBeenCalledWith(SAMPLE_ITEMS[0], {
        action: "pass",
        reason: "",
        fixedName: "",
        star: false,
      })
    );
    expect(await screen.findByText(/Passed “LeBorg James”/i)).toBeInTheDocument();

    // Key S approves & stars
    fireEvent.keyDown(document, { key: "s" });
    await waitFor(() =>
      expect(props.onDecide).toHaveBeenCalledWith(SAMPLE_ITEMS[0], {
        action: "approve",
        reason: "",
        fixedName: "",
        star: true,
      })
    );
    expect(await screen.findByText(/Approved & starred “LeBorg James”/i)).toBeInTheDocument();

    // Key 2 opens 1-click bad chips and clicking a chip submits bad immediately
    fireEvent.keyDown(document, { key: "2" });
    fireEvent.click(await screen.findByRole("button", { name: "Weak swap" }));
    await waitFor(() =>
      expect(props.onDecide).toHaveBeenCalledWith(SAMPLE_ITEMS[0], {
        action: "bad",
        reason: "Weak swap",
        fixedName: "",
        star: false,
      })
    );
    expect(await screen.findByText(/Flagged “LeBorg James” as bad/i)).toBeInTheDocument();

    // Key 3 opens inline fix drawer
    fireEvent.keyDown(document, { key: "3" });
    const fixInput = await screen.findByLabelText("Fixed BORG name");
    fireEvent.change(fixInput, { target: { value: "LeBorgy James" } });
    fireEvent.click(screen.getByRole("button", { name: "Save fix" }));
    await waitFor(() =>
      expect(props.onDecide).toHaveBeenCalledWith(SAMPLE_ITEMS[0], {
        action: "fixed",
        fixedName: "LeBorgy James",
        reason: "",
        star: false,
      })
    );
    expect(await screen.findByText(/Fixed to “LeBorgy James”/i)).toBeInTheDocument();
  });

  test("lets admin add seasonal focus themes, switch topic mode, and save passive settings", async () => {
    const props = makeProps();
    render(<StudioInbox {...props} />);

    fireEvent.click(screen.getByRole("button", { name: /Passive settings/i }));

    const themeInput = screen.getByPlaceholderText(/March Madness/i);
    fireEvent.change(themeInput, { target: { value: "March Madness" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));

    // Adding a focus theme while in roam automatically moves to Mix (50/50)
    expect(screen.getByText("March Madness")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mix (50/50)" })).toHaveAttribute("aria-pressed", "true");

    // Can also switch to Focus only
    fireEvent.click(screen.getByRole("button", { name: "Focus only" }));
    fireEvent.click(screen.getByRole("button", { name: "Save settings" }));

    await waitFor(() =>
      expect(props.onSaveConfig).toHaveBeenCalledWith(
        expect.objectContaining({
          topic_mode: "focus",
          focus_themes: ["March Madness"],
          slipstream_enabled: true,
          nightly_enabled: true,
        })
      )
    );
    expect(await screen.findByText("Passive settings saved.")).toBeInTheDocument();
  });

  test("switches cleanly between Deck and List views and triggers manual top-up from empty state", async () => {
    const props = makeProps();
    const { rerender } = render(<StudioInbox {...props} />);

    fireEvent.click(screen.getByRole("button", { name: "List" }));
    expect(screen.getAllByRole("button", { name: "Approve" })).toHaveLength(2);

    rerender(
      <StudioInbox
        {...props}
        inbox={{ pendingCount: 0, items: [], config: { ...SAMPLE_CONFIG, nightly_max_batches: 2 }, stats: null }}
      />
    );
    expect(screen.getByText("Inbox clear")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Run top-up now" }));
    await waitFor(() => expect(props.onTriggerBurst).toHaveBeenCalledTimes(2));
    expect(props.onTriggerBurst).toHaveBeenCalledWith({ maxBatches: 1 });
    expect(await screen.findByText(/Top-up added 12 fresh candidates across 2 batches/i)).toBeInTheDocument();
  });
});
