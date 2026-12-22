import React, { useCallback, useEffect, useRef, useState } from "react";
import data from "../data.json";
import { useAuth } from "../context/AuthContext";
import { useBorgs } from "../context/BorgsContext";
import { logGeneratorEvent, logRoll } from "../lib/generatorExperiment";
import { dailyResetTime } from "../lib/resetTime";
import {
  CLEAR,
  drawScene,
  loadFlavourPhoto,
  loadJugAssets,
  renderJugImage,
  SCENE,
} from "../lib/jugRenderer";
import useBorgAi from "../lib/useBorgAi";
import useReveal from "../lib/useReveal";
import { MAX_THEME_LENGTH } from "./AiGenerator";
import { pickDifferent } from "./Borg";
import { useBorgAiBeta } from "./BorgAiLabel";
import DislikeButton from "./DislikeButton";
import LikeButton from "./LikeButton";
import "./JugConfigurator.css";

const POUR_MS = 1100;
const WRITE_MS_PER_CHAR = 55;
const WRITE_MS_MAX = 1600;
const THINKING_WORDS = ["Thinking", "Cooking", "Mixing", "Pouring"];
const THINKING_MS = 1800;

const FLAVOUR_SHORT_LABEL = {
  "Strawberry Watermelon": "Strawberry",
};

const easeOut = (t) => 1 - (1 - t) ** 3;

function reducedMotion() {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}

function fileName(name) {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `${slug || "my-borg"}.jpg`;
}

function JugCanvas({ assets, name, flavour }) {
  const canvasRef = useRef(null);
  const initialized = useRef(false);
  const frame = useRef({
    from: flavour?.name ?? CLEAR,
    to: flavour?.name ?? CLEAR,
    pour: 1,
    name: name ?? null,
    write: 1,
    flavour: flavour?.name ?? null,
    marks: false,
  });
  const timing = useRef({ pourStart: null, writeStart: null, writeMs: 0 });
  const raf = useRef(null);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !assets) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(canvas.width / SCENE.width, 0, 0, canvas.height / SCENE.height, 0, 0);
    drawScene(ctx, assets, frame.current);
  }, [assets]);

  const tick = useCallback(() => {
    const now = performance.now();
    const f = frame.current;
    const t = timing.current;
    f.pour = t.pourStart === null ? 1 : easeOut(Math.min(1, (now - t.pourStart) / POUR_MS));
    f.write = t.writeStart === null ? 1 : Math.min(1, (now - t.writeStart) / t.writeMs);
    draw();
    raf.current = f.pour < 1 || f.write < 1 ? requestAnimationFrame(tick) : null;
  }, [draw]);

  const animate = useCallback(() => {
    if (!raf.current) raf.current = requestAnimationFrame(tick);
  }, [tick]);

  useEffect(() => () => raf.current && cancelAnimationFrame(raf.current), []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const resize = () => {
      const ratio = window.devicePixelRatio || 1;
      const cover = Math.max(canvas.clientWidth, (canvas.clientHeight * SCENE.width) / SCENE.height);
      const width = Math.min(SCENE.width, Math.round(cover * ratio));
      const height = Math.round((width * SCENE.height) / SCENE.width);
      if (!width || (width === canvas.width && height === canvas.height)) return;
      canvas.width = width;
      canvas.height = height;
      draw();
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [draw]);

  useEffect(() => {
    if (!assets) return undefined;
    const f = frame.current;
    const next = flavour?.name ?? CLEAR;
    let active = true;
    loadFlavourPhoto(assets, next).then(
      () => {
        if (!active) return;
        const firstPaint = !initialized.current;
        initialized.current = true;
        if (firstPaint) {
          f.from = next;
          f.to = next;
          f.flavour = flavour?.name ?? null;
          f.pour = 1;
          timing.current.pourStart = null;
          draw();
          return;
        }
        if (next === f.to) return;
        f.from = f.to;
        f.to = next;
        f.flavour = flavour?.name ?? null;
        timing.current.pourStart = reducedMotion() ? null : performance.now();
        animate();
      },
      (error) => console.error(error)
    );
    return () => {
      active = false;
    };
  }, [assets, flavour, animate, draw]);

  useEffect(() => {
    const f = frame.current;
    if (name === f.name) return;
    f.name = name;
    const t = timing.current;
    t.writeMs = Math.min(WRITE_MS_MAX, (name?.length ?? 0) * WRITE_MS_PER_CHAR);
    t.writeStart = reducedMotion() || !name ? null : performance.now();
    animate();
  }, [name, animate]);

  useEffect(() => {
    draw();
  }, [draw]);

  useEffect(() => {
    if (!assets || !document.fonts?.ready) return undefined;
    let active = true;
    document.fonts.ready.then(() => {
      if (active) draw();
    });
    return () => {
      active = false;
    };
  }, [assets, draw]);

  const description = `A gallon jug${flavour ? ` of MiO ${flavour.name}` : " of clear water and vodka"}${
    name ? ` with "${name}" written on it in marker` : ""
  }.`;

  return <canvas ref={canvasRef} className="jug-canvas" role="img" aria-label={description} />;
}

function ThinkingLabel() {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (reducedMotion()) return undefined;
    const id = setInterval(() => setIndex((i) => (i + 1) % THINKING_WORDS.length), THINKING_MS);
    return () => clearInterval(id);
  }, []);

  return <span className="jug-thinking-word">{THINKING_WORDS[index]}…</span>;
}

function AiCreditsHeader({ credits }) {
  if (!credits) return null;
  return (
    <div className="jug-ai-credits" title={`Resets at ${dailyResetTime()}`}>
      <span className="credit-pips" aria-hidden="true">
        {Array.from({ length: credits.limit }, (_, i) => (
          <span key={i} className={`credit-pip${i < credits.remaining ? " is-full" : ""}`} />
        ))}
      </span>
      <span className="jug-ai-credits-text">
        {credits.remaining > 0 ? `${credits.remaining} left today` : "0 left today"}
      </span>
    </div>
  );
}

export default function JugConfigurator() {
  const { names } = useBorgs();
  const { user, ready, online } = useAuth();
  const beta = useBorgAiBeta();
  const ai = useBorgAi(user?.id ?? null);

  const [assets, setAssets] = useState(null);
  const [assetError, setAssetError] = useState(false);
  const [source, setSource] = useState("classic");
  const [theme, setTheme] = useState("");
  const [name, setName] = useState(null);
  const [flavour, setFlavour] = useState(null);
  const [file, setFile] = useState(null);
  const [exportError, setExportError] = useState(null);
  const [canShare, setCanShare] = useState(false);
  const [shareNote, setShareNote] = useState(null);
  const shareTimerRef = useRef(null);

  useEffect(() => () => clearTimeout(shareTimerRef.current), []);

  const rootRef = useRef(null);
  const [revealRef, visible] = useReveal();
  const setSectionRef = useCallback(
    (node) => {
      rootRef.current = node;
      revealRef(node);
    },
    [revealRef]
  );
  useEffect(() => {
    let active = true;
    const load = () =>
      loadJugAssets().then(
        (loaded) => active && setAssets(loaded),
        () => active && setAssetError(true)
      );
    const node = rootRef.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      load();
      return () => {
        active = false;
      };
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        load();
      },
      { rootMargin: "1200px 0px" }
    );
    observer.observe(node);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, []);

  useEffect(() => {
    try {
      const probe = new File([new Blob()], "borg.jpg", { type: "image/jpeg" });
      setCanShare(Boolean(navigator.canShare?.({ files: [probe] })));
    } catch {
      setCanShare(false);
    }
  }, []);

  const rollName = () => {
    if (!names.length) return;
    const next = pickDifferent(names, name?.source === "classic" ? name.text : null);
    setName({ text: next, source: "classic" });
    logRoll("borg", next);
  };

  const submitAi = async (event) => {
    event.preventDefault();
    const generated = await ai.generate(theme);
    if (generated) setName({ text: generated, source: "ai" });
  };

  const chooseFlavour = (next) => {
    if (next === flavour) return;
    setFlavour(next);
    if (next) logRoll("mio", next.name);
  };

  const surpriseFlavour = () => chooseFlavour(pickDifferent(data.mio, flavour));

  useEffect(() => {
    setFile(null);
    setExportError(null);
    if (!assets || !name) return undefined;
    let active = true;
    renderJugImage(assets, { name: name.text, flavour: flavour?.name ?? null }).then(
      (blob) => {
        if (active) setFile(new File([blob], fileName(name.text), { type: "image/jpeg" }));
      },
      (error) => {
        console.error(error);
        if (active) setExportError("Couldn't prepare the jug image. Try rolling again.");
      }
    );
    return () => {
      active = false;
    };
  }, [assets, name, flavour]);

  const save = () => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = file.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    logGeneratorEvent("save");
  };

  const share = async () => {
    if (!file) return;
    if (canShare) {
      try {
        await navigator.share({ files: [file], title: name.text });
        logGeneratorEvent("share");
      } catch (error) {
        if (error?.name !== "AbortError") console.error(error);
      }
      return;
    }
    try {
      const shareText = `${name.text}${flavour ? ` · MiO ${flavour.name}` : ""} — ${window.location.origin}`;
      await navigator.clipboard.writeText(shareText);
      clearTimeout(shareTimerRef.current);
      setShareNote("Copied to clipboard");
      shareTimerRef.current = setTimeout(() => setShareNote(null), 2000);
      logGeneratorEvent("share");
    } catch {
      save();
    }
  };

  const canUseAi = Boolean(online && ready && user);
  const isAi = source === "ai" && canUseAi;

  return (
    <section
      ref={setSectionRef}
      id="borg"
      className={`jug-section reveal-group${visible ? " is-visible" : ""}`}
      aria-labelledby="jug-title"
    >
      <h2 id="jug-title" className="section-heading jug-heading reveal">
        Build your BORG
      </h2>

      <div className="jug-config">
        {/* Left: live interactive jug canvas photo */}
        <div className="jug-stage reveal-scale reveal-d1">
          <JugCanvas assets={assets} name={name?.text ?? null} flavour={flavour} />
          <span className="jug-tag">
            <i
              aria-hidden="true"
              style={{ background: flavour ? flavour.color : "#cbd5e1" }}
            />
            {flavour ? `MiO ${flavour.name}` : "Clear Jug"}
          </span>
          {assetError && (
            <p className="jug-stage-error">The jug didn&apos;t load. Refresh to try again.</p>
          )}
        </div>

        {/* Right: stacked white cards matching Home Redesign v2 */}
        <div className="jug-cards">
          {/* Card 1: Name generator */}
          <div className="jug-card reveal reveal-d2">
            <div className="jug-card-top">
              {online ? (
                <div className="jug-seg" role="group" aria-label="Name source">
                  <button
                    type="button"
                    aria-pressed={!isAi}
                    className={!isAi ? "is-active" : ""}
                    onClick={() => setSource("classic")}
                  >
                    Classic
                  </button>
                  <button
                    type="button"
                    aria-pressed={isAi}
                    className={isAi ? "is-active" : ""}
                    disabled={!canUseAi}
                    title={canUseAi ? undefined : "Log in to use BORG AI"}
                    onClick={() => canUseAi && setSource("ai")}
                  >
                    BORG AI
                  </button>
                </div>
              ) : (
                <span className="jug-card-label">Classic BORG</span>
              )}

              {isAi && <AiCreditsHeader credits={ai.credits} />}
            </div>

            <div className="jug-name-well">
              <p
                key={name?.text ?? `empty-${source}`}
                className={`jug-name${name ? " is-set" : " is-empty"}`}
                aria-live="polite"
              >
                {name?.text ?? (isAi ? "Ask BORG AI" : "Roll a BORG")}
              </p>
              <div className="jug-name-rate">
                <LikeButton name={name?.text ?? null} from="/#borg" compact disabled={!name} />
                {name?.source === "ai" && <DislikeButton name={name.text} compact />}
              </div>
            </div>

            {!isAi ? (
              <button type="button" className="jug-roll-btn" onClick={rollName}>
                Roll BORG
              </button>
            ) : (
              <form className="jug-ai-form" onSubmit={submitAi}>
                <div className="jug-ai-row">
                  <input
                    className="jug-input"
                    type="text"
                    value={theme}
                    maxLength={MAX_THEME_LENGTH}
                    placeholder="Optional theme: your team, your city, finals week..."
                    aria-label="BORG AI theme (optional)"
                    onChange={(event) => setTheme(event.target.value)}
                  />
                  <button
                    type="submit"
                    className={`jug-ai-submit${ai.loading ? " is-thinking" : ""}`}
                    disabled={ai.loading || ai.outOfCredits}
                    aria-busy={ai.loading}
                  >
                    {ai.loading ? <ThinkingLabel /> : "Roll BORG"}
                  </button>
                </div>
                {ai.loading && ai.warming && (
                  <p className="jug-ai-note" role="status" aria-live="polite">
                    Waking up BORG AI from a cold start — the first roll can take up to a minute.
                  </p>
                )}
                {ai.error && (
                  <p className="form-error" role="alert">
                    {ai.error}
                  </p>
                )}
                <button
                  type="button"
                  className="jug-beta-link"
                  aria-haspopup="dialog"
                  onClick={beta.open}
                >
                  Learn more about BORG AI
                </button>
              </form>
            )}
          </div>

          {/* Card 2: Flavor + Save/Share */}
          <div className="jug-card reveal reveal-d3">
            <div className="jug-card-top">
              <span className="jug-card-label">{isAi ? "Flavor + Color" : "MiO Flavor"}</span>
              <button type="button" className="jug-surprise-btn" onClick={surpriseFlavour}>
                Surprise me
              </button>
            </div>

            <div className="jug-swatches" role="group" aria-label="MiO flavor">
              {data.mio.map((option) => {
                const active = flavour?.name === option.name;
                return (
                  <button
                    key={option.name}
                    type="button"
                    className={`jug-swatch${active ? " is-active" : ""}`}
                    aria-pressed={active}
                    onClick={() => chooseFlavour(option)}
                  >
                    <i aria-hidden="true" style={{ background: option.color }} />
                    <span>{FLAVOUR_SHORT_LABEL[option.name] ?? option.name}</span>
                  </button>
                );
              })}
              <button
                type="button"
                className={`jug-swatch${flavour === null ? " is-active" : ""}`}
                aria-pressed={flavour === null}
                onClick={() => chooseFlavour(null)}
              >
                <i aria-hidden="true" style={{ background: "#cbd5e1" }} />
                <span>Clear Jug</span>
              </button>
            </div>

            <div className="jug-actions">
              <button
                type="button"
                className="jug-save-btn"
                onClick={save}
                disabled={!file}
              >
                Save jug image
              </button>
              <button
                type="button"
                className="jug-share-btn"
                onClick={share}
                disabled={!file}
              >
                {shareNote ?? "Share"}
              </button>
            </div>
            {exportError && (
              <p className="form-error" role="alert">
                {exportError}
              </p>
            )}
          </div>
        </div>
      </div>

      {beta.dialog}
    </section>
  );
}
