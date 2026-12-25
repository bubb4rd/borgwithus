import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Navigate, Route, Routes } from "react-router-dom";
import BorgAiCta from "../components/BorgAiCta";
import BorgAiLabel from "../components/BorgAiLabel";
import BorgAiPage from "./BorgAiPage";

let mockAuth = {
  online: true,
  ready: true,
  user: null,
  displayName: null,
  isAdmin: false,
  logOut: jest.fn(),
};

jest.mock("../context/AuthContext", () => ({
  useAuth: () => mockAuth,
}));

jest.mock("../lib/supabase", () => ({
  supabase: null,
}));

function renderWithRouter(ui, initialEntry = "/borgai") {
  return render(
    <MemoryRouter
      initialEntries={[initialEntry]}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      {ui}
    </MemoryRouter>
  );
}

describe("BORG AI full page (/borgai) and callout links", () => {
  beforeEach(() => {
    mockAuth = {
      online: true,
      ready: true,
      user: null,
      displayName: null,
      isAdmin: false,
      logOut: jest.fn(),
    };
  });

  test("renders the updated BORG AI page with BORG-IX1, Quickies, and daily roll pass", () => {
    renderWithRouter(<BorgAiPage />);

    expect(screen.getByRole("heading", { level: 1, name: /BORG AI/i })).toBeInTheDocument();
    expect(screen.getByText(/As we become lazier: technology improves/i)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Under the hood/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /^BORG-IX1$/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Where we draw the line/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /^Quickies$/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /While it's in beta/i })).toBeInTheDocument();
    expect(screen.getByText(/5 free rolls a day/i)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Expect a few misses/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Empty rolls get refunded/i })).toBeInTheDocument();

    // Removed sections from previous version
    expect(screen.queryByRole("heading", { name: /How it works/i })).toBeNull();
    expect(screen.queryByRole("heading", { name: /Try BORG AI with a free account/i })).toBeNull();
    expect(screen.queryByText(/BORG-o1/i)).toBeNull();

    const registerLink = screen.getByRole("link", { name: /^Register$/i });
    expect(registerLink).toHaveAttribute("href", "/register");
  });

  test("toggles Quickies accordion across open and closed states with BORG-IX1 copy", () => {
    renderWithRouter(<BorgAiPage />);

    const q1 = screen.getByRole("button", { name: /What does "abliterated" mean\?/i });
    const q2 = screen.getByRole("button", { name: /Why not just use ChatGPT\?/i });
    const q5 = screen.getByRole("button", { name: /Why do some rolls take a few seconds\?/i });

    // Q1 starts open by default
    expect(q1).toHaveAttribute("aria-expanded", "true");
    expect(q2).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText(/so BORG-IX1 can play along/i)).toBeInTheDocument();

    // Clicking Q2 switches open state to Q2
    fireEvent.click(q2);
    expect(q1).toHaveAttribute("aria-expanded", "false");
    expect(q2).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText(/BORG-IX1 is tuned specifically to counter this/i)).toBeInTheDocument();

    // Clicking Q5 switches open state to Q5
    fireEvent.click(q5);
    expect(q2).toHaveAttribute("aria-expanded", "false");
    expect(q5).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText(/BORG-IX1 runs on serverless GPUs/i)).toBeInTheDocument();

    // Clicking the active question closes all items
    fireEvent.click(q5);
    expect(q5).toHaveAttribute("aria-expanded", "false");
  });

  test("shows direct builder CTA on /borgai when signed in", () => {
    mockAuth = {
      ...mockAuth,
      user: { id: "user-1", email: "member@example.com" },
      displayName: "Member",
    };

    renderWithRouter(<BorgAiPage />);

    expect(screen.getByRole("link", { name: /Try BORG AI/i })).toHaveAttribute("href", "/#ai");
    expect(screen.getByRole("link", { name: /Under the hood/i })).toHaveAttribute("href", "#model");
  });

  test("redirects legacy /borg-ai path to /borgai", () => {
    renderWithRouter(
      <Routes>
        <Route path="/borgai" element={<BorgAiPage />} />
        <Route path="/borg-ai" element={<Navigate to="/borgai" replace />} />
      </Routes>,
      "/borg-ai"
    );

    expect(screen.getByRole("heading", { level: 1, name: /BORG AI/i })).toBeInTheDocument();
  });

  test("BorgAiCta links to /borgai instead of opening a dialog modal", () => {
    const { container } = renderWithRouter(<BorgAiCta />, "/");

    const learnMore = screen.getByRole("link", { name: /Learn more about BORG AI/i });
    expect(learnMore).toHaveAttribute("href", "/borgai");
    expect(container.querySelector("dialog")).toBeNull();
  });

  test("BorgAiLabel links to /borgai instead of opening a dialog modal", () => {
    const { container } = renderWithRouter(<BorgAiLabel />, "/");

    const brandLink = screen.getByRole("link", { name: "BORG AI" });
    expect(brandLink).toHaveAttribute("href", "/borgai");
    expect(container.querySelector("dialog")).toBeNull();
  });
});
