import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import Faq from "../components/Faq";
import { applyRouteSeo, getRouteSeo, HOME_FAQS, BORG_AI_FAQS } from "./seo";

describe("SEO & AEO metadata (src/lib/seo.js)", () => {
  afterEach(() => {
    document.head.innerHTML = "";
    document.title = "";
  });

  test("applies homepage title, canonical, robots, OG tags, and JSON-LD graph", () => {
    applyRouteSeo("/");

    expect(document.title).toContain("BORG Drink Name Generator");
    expect(document.head.querySelector('link[rel="canonical"]').getAttribute("href")).toBe(
      "https://borgwithus.xyz/"
    );
    expect(document.head.querySelector('meta[name="robots"]').getAttribute("content")).toContain(
      "index, follow"
    );

    const script = document.head.querySelector("#borg-jsonld");
    expect(script).not.toBeNull();
    const parsed = JSON.parse(script.textContent);
    const types = parsed["@graph"].map((node) => node["@type"]);
    expect(types).toEqual(
      expect.arrayContaining([
        "Organization",
        "WebSite",
        "WebApplication",
        "Recipe",
        "ItemList",
        "FAQPage",
      ])
    );

    const faqNode = parsed["@graph"].find((node) => node["@type"] === "FAQPage");
    expect(faqNode.mainEntity).toHaveLength(HOME_FAQS.length);
  });

  test("applies /borgai canonical, title, and SoftwareApplication + FAQPage JSON-LD", () => {
    applyRouteSeo("/borgai");

    expect(document.title).toContain("BORG AI");
    expect(document.head.querySelector('link[rel="canonical"]').getAttribute("href")).toBe(
      "https://borgwithus.xyz/borgai"
    );

    const script = document.head.querySelector("#borg-jsonld");
    const parsed = JSON.parse(script.textContent);
    const types = parsed["@graph"].map((node) => node["@type"]);
    expect(types).toEqual(
      expect.arrayContaining(["WebPage", "BreadcrumbList", "SoftwareApplication", "FAQPage"])
    );

    const faqNode = parsed["@graph"].find((node) => node["@type"] === "FAQPage");
    expect(faqNode.mainEntity).toHaveLength(BORG_AI_FAQS.length);
  });

  test("sets noindex and clears JSON-LD on auth, admin, and unknown routes", () => {
    applyRouteSeo("/");
    expect(document.head.querySelector("#borg-jsonld")).not.toBeNull();

    for (const path of ["/login", "/register", "/admin", "/review", "/does-not-exist"]) {
      applyRouteSeo(path);
      expect(document.head.querySelector('meta[name="robots"]').getAttribute("content")).toBe(
        "noindex, nofollow"
      );
      expect(document.head.querySelector("#borg-jsonld")).toBeNull();
    }
  });

  test("normalizes trailing slashes in route lookup", () => {
    expect(getRouteSeo("/borgai/").canonical).toBe("https://borgwithus.xyz/borgai");
  });
});

describe("Homepage FAQ accordion", () => {
  test("renders all BORG FAQ questions and toggles open state", () => {
    render(<Faq />);

    expect(screen.getByRole("heading", { name: /BORG FAQ/i })).toBeInTheDocument();
    const q1 = screen.getByRole("button", { name: /What does BORG stand for\?/i });
    const q2 = screen.getByRole("button", { name: /How do you make a classic BORG\?/i });

    expect(q1).toHaveAttribute("aria-expanded", "true");
    expect(q2).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(q2);
    expect(q1).toHaveAttribute("aria-expanded", "false");
    expect(q2).toHaveAttribute("aria-expanded", "true");
  });
});
