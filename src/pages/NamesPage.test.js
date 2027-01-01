import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import NamesPage from "./NamesPage";
import { applyRouteSeo } from "../lib/seo";

jest.mock("../context/AuthContext", () => ({
  useAuth: () => ({
    online: false,
    ready: true,
    user: null,
    displayName: null,
    isAdmin: false,
    logOut: jest.fn(),
  }),
}));

jest.mock("../context/BorgsContext", () => ({
  useBorgs: () => ({
    status: "ready",
    rows: [
      { name: "Ron Borgundy", original: "Ron Burgundy", source: "classic", featured: true },
      { name: "LeBorg James", original: "LeBron James", source: "classic", featured: true },
      { name: "Borg Ross", original: "Bob Ross", source: "member", featured: false },
      { name: "Borgzilla", original: "Godzilla", source: "ai", featured: false },
    ],
  }),
}));

jest.mock("../context/LikesContext", () => ({
  useLikes: () => ({
    liked: new Set(),
    toggleLike: jest.fn(),
    leaderboard: {
      status: "ready",
      rows: [{ name: "LeBorg James", likes: 42 }],
    },
  }),
}));

function renderNames() {
  return render(
    <MemoryRouter
      initialEntries={["/names"]}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <NamesPage />
    </MemoryRouter>
  );
}

describe("BORG Names directory page (/names)", () => {
  afterEach(() => {
    document.head.innerHTML = "";
    document.title = "";
  });

  test("renders directory, searches by name or original, and filters by source", () => {
    renderNames();

    expect(screen.getByRole("heading", { level: 1, name: /Funny College BORG Names/i })).toBeInTheDocument();
    expect(screen.getByText(/Showing 4 of 4 BORG names/i)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /College & Campus BORG Names/i })).toBeInTheDocument();

    const search = screen.getByLabelText(/Search BORG names/i);
    fireEvent.change(search, { target: { value: "Bob Ross" } });
    expect(screen.getByRole("heading", { level: 2, name: "Borg Ross" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 2, name: "Ron Borgundy" })).toBeNull();

    fireEvent.change(search, { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: /BORG AI/i }));
    expect(screen.getByRole("heading", { level: 2, name: "Borgzilla" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 2, name: "Ron Borgundy" })).toBeNull();
  });

  test("applies /names SEO metadata with CollectionPage, BreadcrumbList, and ItemList JSON-LD", () => {
    applyRouteSeo("/names");

    expect(document.title).toContain("Funny College BORG Names");
    expect(document.head.querySelector('link[rel="canonical"]').getAttribute("href")).toBe(
      "https://borgwithus.xyz/names"
    );
    const parsed = JSON.parse(document.head.querySelector("#borg-jsonld").textContent);
    const types = parsed["@graph"].map((n) => n["@type"]);
    expect(types).toEqual(expect.arrayContaining(["CollectionPage", "BreadcrumbList", "ItemList"]));
  });

  test("applies /recipe SEO metadata with Recipe, BreadcrumbList, and FAQPage JSON-LD", () => {
    applyRouteSeo("/recipe");

    expect(document.title).toContain("BORG Recipe");
    expect(document.head.querySelector('link[rel="canonical"]').getAttribute("href")).toBe(
      "https://borgwithus.xyz/recipe"
    );
    const parsed = JSON.parse(document.head.querySelector("#borg-jsonld").textContent);
    const types = parsed["@graph"].map((n) => n["@type"]);
    expect(types).toEqual(expect.arrayContaining(["WebPage", "BreadcrumbList", "Recipe", "FAQPage"]));
  });
});
