import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import useBorgAi, { WARMING_THRESHOLD_MS } from "./useBorgAi";

const mockRpc = jest.fn();
const mockInvoke = jest.fn();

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
      <span data-testid="loading">{String(ai.loading)}</span>
      <span data-testid="warming">{String(ai.warming)}</span>
      <span data-testid="result">{ai.result ?? ""}</span>
    </div>
  );
}

describe("useBorgAi cold-start warming state", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockRpc.mockResolvedValue({ data: { limit: 5, remaining: 5 } });
    mockInvoke.mockReset();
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
      await Promise.resolve();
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
      await Promise.resolve();
    });

    expect(screen.getByTestId("loading")).toHaveTextContent("false");
    expect(screen.getByTestId("warming")).toHaveTextContent("false");
    expect(screen.getByTestId("result")).toHaveTextContent("LeBorg James");
  });
});
