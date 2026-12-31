import React, { Suspense, lazy, useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import About from "../components/About";
import AiGenerator from "../components/AiGenerator";
import BackToTop from "../components/BackToTop";
import Borg from "../components/Borg";
import BorgAiCta from "../components/BorgAiCta";
import ErrorBoundary from "../components/ErrorBoundary";
import Faq from "../components/Faq";
import Footer from "../components/Footer";
import Home from "../components/Home";
import Leaderboard from "../components/Leaderboard";
import Recipe from "../components/Recipe";
import SubmitBorg from "../components/SubmitBorg";
import { logGeneratorEvent, setRenderedGeneratorVariant } from "../lib/generatorExperiment";

const JugConfigurator = lazy(() => import("../components/JugConfigurator"));

function useGeneratorView(ref) {
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === "undefined") return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          logGeneratorEvent("view");
          observer.disconnect();
        }
      },
      { rootMargin: "0px 0px -40% 0px" }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref]);
}

export default function HomePage() {
  const { hash, search } = useLocation();
  const forceClassic = new URLSearchParams(search).get("gen") === "classic";
  const generatorRef = useRef(null);

  useEffect(() => {
    setRenderedGeneratorVariant(forceClassic ? "classic" : "jug");
  }, [forceClassic]);

  useGeneratorView(generatorRef);

  // Coming back from /login with a target like "/#ai" or "/#borg": jump to that section.
  // When JugConfigurator is active, #ai maps to #borg and #borg may mount asynchronously via Suspense.
  useEffect(() => {
    if (!hash) return undefined;
    const rawTarget = hash.slice(1);
    const targetId = !forceClassic && rawTarget === "ai" ? "borg" : rawTarget;
    if (!targetId) return undefined;

    const scrollToTarget = () => {
      const el = document.getElementById(targetId);
      if (!el) return false;
      el.scrollIntoView();
      return true;
    };

    if (scrollToTarget()) return undefined;
    if (typeof MutationObserver === "undefined") return undefined;

    const observer = new MutationObserver(() => {
      if (scrollToTarget()) {
        observer.disconnect();
        clearTimeout(timeoutId);
      }
    });
    observer.observe(generatorRef.current ?? document.body, { childList: true, subtree: true });
    const timeoutId = setTimeout(() => observer.disconnect(), 5000);

    return () => {
      observer.disconnect();
      clearTimeout(timeoutId);
    };
  }, [hash, forceClassic]);

  return (
    <>
      <main>
        <Home />
        <About />
        <Recipe />
        <BorgAiCta />
        {forceClassic ? (
          <div ref={generatorRef} className="wrap generators">
            <Borg />
            <AiGenerator />
          </div>
        ) : (
          <div ref={generatorRef} className="wrap jug-generators">
            <ErrorBoundary
              inline
              title="Couldn't load the jug builder"
              message="The interactive BORG builder failed to load. Reload the page to try again."
            >
              <Suspense fallback={<div className="jug-placeholder" aria-hidden="true" />}>
                <JugConfigurator />
              </Suspense>
            </ErrorBoundary>
          </div>
        )}
        <SubmitBorg />
        <Leaderboard />
        <Faq />
      </main>
      <Footer />
      <BackToTop />
    </>
  );
}
