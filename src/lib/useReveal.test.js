import React from "react";
import { act, fireEvent, render } from "@testing-library/react";
import useReveal from "./useReveal";

function TestSection({ mounted = true }) {
  const [revealRef, visible] = useReveal();
  if (!mounted) return null;
  return (
    <section
      ref={revealRef}
      data-testid="section"
      className={`reveal-group${visible ? " is-visible" : ""}`}
    >
      <button>Action</button>
    </section>
  );
}

describe("useReveal", () => {
  let originalIO;
  let originalMatchMedia;
  let ioCallback;
  const observedNodes = new Set();

  beforeAll(() => {
    originalIO = global.IntersectionObserver;
    originalMatchMedia = window.matchMedia;

    global.IntersectionObserver = class MockIntersectionObserver {
      constructor(cb) {
        ioCallback = cb;
      }
      observe(el) {
        observedNodes.add(el);
      }
      unobserve(el) {
        observedNodes.delete(el);
      }
      disconnect() {
        observedNodes.clear();
      }
    };
  });

  beforeEach(() => {
    observedNodes.clear();
    window.matchMedia = () => ({ matches: false });
  });

  afterAll(() => {
    global.IntersectionObserver = originalIO;
    window.matchMedia = originalMatchMedia;
  });

  test("stays hidden until intersecting, then reveals and unobserves", () => {
    const { getByTestId } = render(<TestSection />);
    const el = getByTestId("section");
    expect(el).not.toHaveClass("is-visible");
    expect(observedNodes.has(el)).toBe(true);

    act(() => {
      ioCallback([{ target: el, isIntersecting: true, boundingClientRect: { top: 100 } }]);
    });

    expect(el).toHaveClass("is-visible");
    expect(observedNodes.has(el)).toBe(false);
  });

  test("reveals sections already above the viewport (hash jump / scroll restore)", () => {
    const { getByTestId } = render(<TestSection />);
    const el = getByTestId("section");

    act(() => {
      ioCallback([{ target: el, isIntersecting: false, boundingClientRect: { top: -240 } }]);
    });

    expect(el).toHaveClass("is-visible");
  });

  test("observes elements that mount conditionally after initial render", () => {
    const { rerender, queryByTestId, getByTestId } = render(<TestSection mounted={false} />);
    expect(queryByTestId("section")).toBeNull();

    rerender(<TestSection mounted />);
    const el = getByTestId("section");
    expect(observedNodes.has(el)).toBe(true);
    expect(el).not.toHaveClass("is-visible");

    act(() => {
      ioCallback([{ target: el, isIntersecting: true, boundingClientRect: { top: 40 } }]);
    });

    expect(el).toHaveClass("is-visible");
  });

  test("starts immediately visible when prefers-reduced-motion is enabled", () => {
    window.matchMedia = jest.fn(() => ({ matches: true }));
    const { getByTestId } = render(<TestSection />);
    expect(getByTestId("section")).toHaveClass("is-visible");
  });

  test("focus reveals the entire section and stops observation", () => {
    const { getByRole, getByTestId } = render(<TestSection />);
    fireEvent.focusIn(getByRole("button"));
    expect(getByTestId("section")).toHaveClass("is-visible");
    expect(observedNodes.size).toBe(0);
  });

  test("shows content without IntersectionObserver", () => {
    const observer = global.IntersectionObserver;
    try {
      delete global.IntersectionObserver;
      const { getByTestId } = render(<TestSection />);
      expect(getByTestId("section")).toHaveClass("is-visible");
    } finally {
      global.IntersectionObserver = observer;
    }
  });

  test("unmount removes pending observations", () => {
    const { unmount } = render(<TestSection />);
    unmount();
    expect(observedNodes.size).toBe(0);
  });
});
