import { useEffect, useState } from "react";

function prefersReducedMotion() {
  return (
    typeof window !== "undefined" &&
    Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches)
  );
}

// Reuse one IntersectionObserver per configuration across landing-page sections.
const observers = new Map();
const callbacks = new WeakMap();

function getObserver(rootMargin, threshold) {
  const key = `${rootMargin}|${threshold}`;
  if (observers.has(key)) return observers.get(key);

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting || entry.boundingClientRect.top < 0) {
          const onReveal = callbacks.get(entry.target);
          if (onReveal) {
            onReveal();
            callbacks.delete(entry.target);
          }
          observer.unobserve(entry.target);
        }
      }
    },
    { rootMargin, threshold }
  );

  observers.set(key, observer);
  return observer;
}

export default function useReveal({
  rootMargin = "0px 0px -24px 0px",
  threshold = 0.01,
} = {}) {
  const [node, setNode] = useState(null);
  const [visible, setVisible] = useState(
    () =>
      typeof window === "undefined" ||
      typeof IntersectionObserver !== "function" ||
      prefersReducedMotion()
  );

  useEffect(() => {
    if (visible || !node) return undefined;

    const reveal = () => setVisible(true);
    let observer;
    try {
      observer = getObserver(rootMargin, threshold);
      callbacks.set(node, reveal);
      observer.observe(node);
    } catch {
      callbacks.delete(node);
      reveal();
      return undefined;
    }

    node.addEventListener("focusin", reveal);

    return () => {
      node.removeEventListener("focusin", reveal);
      callbacks.delete(node);
      observer.unobserve(node);
    };
  }, [node, visible, rootMargin, threshold]);

  return [setNode, visible];
}
