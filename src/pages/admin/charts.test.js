import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { RadialMixChart, SegmentedBar, SparkTrend, TrendChart, WeekdayCadence } from "./charts";

const DAYS = ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"];
const LAYERS = [
  { key: "borg", label: "Borg", tone: "borg", values: [12, 18, 10, 24, 20] },
  { key: "ai", label: "BORG AI", tone: "ai", values: [5, 9, 14, 16, 18] },
  { key: "mio", label: "Mio", tone: "mio", values: [3, 4, 2, 6, 5] },
];

describe("Admin charts", () => {
  test("TrendChart renders bars & trend modes and reports keyboard scrubbing", () => {
    const onScrub = jest.fn();
    const { rerender } = render(
      <TrendChart
        days={DAYS}
        layers={LAYERS}
        mode="bars"
        avg={32}
        onScrub={onScrub}
        tip={(i) => <span>day-{i}</span>}
        label="Rolls per day"
        empty="No rolls"
      />
    );

    const plot = screen.getByRole("group", { name: /Rolls per day/i });
    fireEvent.focus(plot);
    expect(onScrub).toHaveBeenLastCalledWith(4);
    expect(screen.getByText("day-4")).toBeInTheDocument();

    fireEvent.keyDown(plot, { key: "ArrowLeft" });
    expect(onScrub).toHaveBeenLastCalledWith(3);
    expect(screen.getByText("day-3")).toBeInTheDocument();

    rerender(
      <TrendChart
        days={DAYS}
        layers={LAYERS}
        mode="lines"
        avg={32}
        onScrub={onScrub}
        tip={(i) => <span>day-{i}</span>}
        label="Rolls per day"
        empty="No rolls"
      />
    );
    expect(screen.getByRole("group", { name: /Rolls per day/i })).toBeInTheDocument();
  });

  test("RadialMixChart spotlights hovered/selected slice and updates center readout", () => {
    const parts = [
      { key: "borg", label: "BORG", tone: "borg", value: 84 },
      { key: "ai", label: "BORG AI", tone: "ai", value: 62 },
      { key: "mio", label: "Mio", tone: "mio", value: 20 },
    ];
    render(<RadialMixChart parts={parts} total={166} centerLabel="Total rolls" />);
    expect(screen.getByText("166")).toBeInTheDocument();

    const dots = document.querySelectorAll(".dash-radial-dot.is-hit");
    expect(dots.length).toBeGreaterThan(20);
    fireEvent.mouseEnter(dots[0]);
    expect(screen.getByText("84")).toBeInTheDocument();
  });

  test("SparkTrend and SegmentedBar render stipple, bars, pills, and LED variants", () => {
    const { container } = render(
      <>
        <SparkTrend values={[4, 9, 6, 14, 18]} days={DAYS} tone="borg" variant="stipple" />
        <SparkTrend values={[1, 3, 2, 5, 4]} days={DAYS} tone="members" variant="bars" />
        <SegmentedBar variant="led" value={65} max={100} segments={20} label="Progress" />
        <SegmentedBar
          variant="pills"
          parts={[
            { key: "a", label: "A", tone: "borg", value: 70 },
            { key: "b", label: "B", tone: "ai", value: 30 },
          ]}
          label="Mix"
        />
      </>
    );
    expect(container.querySelectorAll(".dash-led-cell").length).toBe(20);
    expect(container.querySelectorAll(".dash-led-cell.is-on").length).toBe(13);
    expect(container.querySelectorAll(".dash-seg-pill").length).toBe(2);
  });

  test("WeekdayCadence highlights peak weekday and updates on hover", () => {
    const weekdays = [
      { label: "Mon", days: 4, rolls: 12, members: 2 },
      { label: "Tue", days: 4, rolls: 15, members: 3 },
      { label: "Wed", days: 4, rolls: 18, members: 2 },
      { label: "Thu", days: 4, rolls: 22, members: 4 },
      { label: "Fri", days: 4, rolls: 44, members: 9 },
      { label: "Sat", days: 4, rolls: 38, members: 7 },
      { label: "Sun", days: 4, rolls: 20, members: 3 },
    ];
    render(<WeekdayCadence weekdays={weekdays} poolDays={28} />);
    expect(screen.getByText("Peak")).toBeInTheDocument();
    expect(screen.getByText("44")).toBeInTheDocument();

    fireEvent.mouseEnter(screen.getByRole("button", { name: /Mon:/i }));
    expect(screen.getByText("12")).toBeInTheDocument();
  });
});
