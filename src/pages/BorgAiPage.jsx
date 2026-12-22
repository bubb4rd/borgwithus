import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import mysteryJugSky from "../assets/brand/borg-ai-mystery-jug.jpg";
import BackToTop from "../components/BackToTop";
import Footer from "../components/Footer";
import NavBar from "../components/Navbar";
import TroubleMark from "../components/TroubleMark";
import { useAuth } from "../context/AuthContext";
import { logGeneratorEvent } from "../lib/generatorExperiment";
import { dailyResetTime } from "../lib/resetTime";
import { supabase } from "../lib/supabase";
import useReveal from "../lib/useReveal";
import "./BorgAiPage.css";

const QUICKIES = [
  {
    id: "abliterated",
    question: 'What does "abliterated" mean?',
    answer:
      "Most AI models refuse edgy jokes by default. Abliteration removes that default refusal reflex from the base weights, so BORG-IX1 can play along, while still having safeguards.",
  },
  {
    id: "chatgpt",
    question: "Why not just use ChatGPT?",
    answer:
      'General models either refuse party humor or just tack "borg" onto the end of words. BORG-IX1 is tuned specifically to counter this.',
  },
  {
    id: "privacy",
    question: "Are my prompts and rolls private?",
    answer:
      "Yes. Your prompts and AI rolls stay on your jug unless you choose to save, share, or submit them. Anything submitted goes through manual review.",
  },
  {
    id: "repeats",
    question: "Can it repeat existing BORG names?",
    answer:
      "Every batch is checked against the classics, approved community submissions, and recent AI rolls. Exact repeats and close respellings get filtered out so your jug stays original.",
  },
  {
    id: "load-times",
    question: "Why do some rolls take a few seconds?",
    answer:
      "BORG-IX1 runs on serverless GPUs, so the first roll after a quiet stretch takes a moment to warm up. If a roll ever times out or comes back empty, your credit is refunded automatically.",
  },
];

const TICKET_ROLL_XS = [37, 115, 193, 271, 349];

const TROUBLE_MARK_PATH =
  "M9.574 5.07L9.041 3.085C8.864 2.423 9.147 1.993 9.892 1.793L16.344 0.063C17.088 -0.136 17.56 0.136 17.76 0.881L18.259 2.742L9.574 5.07ZM10.245 6.087L18.186 3.958C19.139 5.032 22.464 4.54 24.849 5.496C26.019 5.892 26.939 6.842 27.608 8.347C29.617 12.862 31.719 19.214 31.963 22.606C32.209 24.846 31.226 26.306 29.015 26.987C23.336 28.953 17.452 30.487 11.364 31.587C8.838 32.087 7.16 31.118 6.329 28.681C4.512 23.228 3.585 18.778 3.547 15.33C3.493 12.153 5.618 10.652 8.411 8.175C9.436 7.368 10.047 6.672 10.245 6.087ZM20.524 7.72C19.035 8.119 21.068 12.229 23.114 13.409C24.372 14.135 26.366 14.133 25.967 12.644C25.258 9.997 24.412 8.495 23.429 8.138C22.447 7.781 21.478 7.641 20.524 7.72ZM10.866 18.82C12.852 18.288 12.595 12.372 10.734 12.871C8.749 13.404 9.005 19.319 10.866 18.82ZM15.987 17.581C17.972 17.048 17.716 11.132 15.854 11.632C13.869 12.164 14.126 18.08 15.987 17.581ZM8.545 21.571C9.982 25.441 14.254 27.487 18.563 26.199C22.512 25.052 24.56 22.109 24.708 17.37C25.21 17.59 25.709 17.634 26.206 17.501C25.536 15.996 24.314 15.57 22.538 16.223L23.482 16.768C19.35 20.536 14.371 22.136 8.545 21.571ZM5.085 8.667C4.514 8.023 1.221 8.639 0.359 7.408C-0.918 5.622 1.488 4.179 3.228 5.708C4.029 6.38 4.648 7.366 5.085 8.667ZM6.59 7.333C5.86 6.598 4.078 4.416 4.838 3.281C5.292 2.494 6.814 2.219 7.214 3.708C7.353 4.557 7.145 5.766 6.59 7.333Z";

const TICKET_BARCODE_PATH =
  "M0 0H40V2.655H0V0ZM0 3.983H40V5.31H0V3.983ZM0 7.966H40V9.293H0V7.966ZM0 10.621H40V14.603H0V10.621ZM0 15.931H40V18.586H0V15.931ZM0 22.569H40V23.897H0V22.569ZM0 25.224H40V26.552H0V25.224ZM0 29.207H40V30.534H0V29.207ZM0 31.862H40V35.845H0V31.862ZM0 38.5H40V39.828H0V38.5ZM0 41.155H40V43.81H0V41.155ZM0 46.466H40V49.121H0V46.466ZM0 50.448H40V51.776H0V50.448ZM0 53.103H40V57.086H0V53.103ZM0 61.069H40V62.397H0V61.069ZM0 63.724H40V65.052H0V63.724ZM0 67.707H40V70.362H0V67.707ZM0 71.69H40V73.017H0V71.69ZM0 75.672H40V79.655H0V75.672ZM0 80.983H40V82.31H0V80.983ZM0 84.966H40V86.293H0V84.966ZM0 87.621H40V90.276H0V87.621ZM0 91.603H40V94.259H0V91.603ZM0 98.241H40V102.224H0V98.241ZM0 103.552H40V104.879H0V103.552ZM0 107.534H40V108.862H0V107.534ZM0 110.19H40V111.517H0V110.19ZM0 114.172H40V116.828H0V114.172ZM0 118.155H40V122.138H0V118.155ZM0 124.793H40V126.121H0V124.793ZM0 127.448H40V130.103H0V127.448ZM0 131.431H40V135.414H0V131.431ZM0 139.397H40V140.724H0V139.397ZM0 142.052H40V143.379H0V142.052ZM0 146.034H40V148.69H0V146.034ZM0 150.017H40V151.345H0V150.017Z";

function ShieldCheckIcon() {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="borg-ai-guidelines-icon"
      aria-hidden="true"
    >
      <path
        transform="translate(3 2)"
        d="M5 10L8 13L13 7.5M9 0L18 4L18 9C18 13.667 15 17.333 9 20C3 17.333 0 13.667 0 9L0 4L9 0Z"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ChevronIcon({ open }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 20 20"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`borg-ai-quickie-chevron${open ? " is-open" : ""}`}
      aria-hidden="true"
    >
      <path
        d="M5 7.5L10 12.5L15 7.5"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ShuffleIcon() {
  return (
    <svg
      width="24"
      height="26"
      viewBox="0 0 24 26"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="borg-ai-beta-icon"
      aria-hidden="true"
    >
      <path
        transform="translate(2 2)"
        d="M0 4L3 4C9 4 10 18 16 18L20 18M16 14L20 18L16 22M0 18L3 18C5.5 18 7 15.5 8 14M12 8C13.5 5.5 14.5 4 16 4L20 4M16 0L20 4L16 8"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function RefundIcon() {
  return (
    <svg
      width="24"
      height="26"
      viewBox="0 0 24 26"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="borg-ai-beta-icon"
      aria-hidden="true"
    >
      <path
        transform="translate(3 3.987)"
        d="M0 1.013L0 7.013L6 7.013M0.4 6.413C2.4 -0.687 12.1 -2.287 16.6 3.613C21 9.213 17.4 18.013 9.4 18.013C5.6 18.013 2.5 16.013 1 13.013"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function DailyRollPass({ resetAt, credits }) {
  const remaining = credits ? Math.max(0, Math.min(5, credits.remaining)) : 5;
  const label = credits
    ? `${credits.remaining} of ${credits.limit} free rolls left today. Credits reset at ${resetAt}.`
    : `5 free rolls a day. Credits reset at ${resetAt}.`;

  return (
    <figure className="borg-ai-ticket-stage" aria-label={label}>
      <svg
        className="borg-ai-ticket-svg"
        viewBox="0 0 530 264"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label={label}
      >
        <defs>
          <linearGradient
            id="borg-ticket-paper"
            x1="159"
            y1="0"
            x2="371"
            y2="264"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0" stopColor="#F2FAFF" />
            <stop offset="1" stopColor="#CEE9FF" />
          </linearGradient>
          <linearGradient
            id="borg-ticket-stub"
            x1="0"
            y1="0"
            x2="0"
            y2="264"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0" stopColor="#158BFA" />
            <stop offset="1" stopColor="#005CC9" />
          </linearGradient>
          <path id="borg-ticket-trouble" d={TROUBLE_MARK_PATH} />
        </defs>

        {/* Notched ticket paper */}
        <path
          d="M20 0H431C431 19.95 461 19.95 461 0H510C523.333 0 530 6.667 530 20V244C530 257.333 523.333 264 510 264H461C461 244.05 431 244.05 431 264H20C6.667 264 0 257.333 0 244V20C0 6.667 6.667 0 20 0Z"
          fill="url(#borg-ticket-paper)"
          stroke="#B4DAFF"
          strokeWidth="1"
        />

        {/* Right blue tear-off stub */}
        <path
          transform="translate(446 0)"
          d="M0 15C8.25 15 15 8.25 15 0H64C77.333 0 84 6.667 84 20V244C84 257.333 77.333 264 64 264H15C15 255.75 8.25 249 0 249V15Z"
          fill="url(#borg-ticket-stub)"
        />

        {/* Perforation */}
        <line
          x1="445"
          y1="17"
          x2="445"
          y2="247"
          stroke="#67AFF0"
          strokeWidth="1.5"
          strokeDasharray="4.1 4.1"
          strokeDashoffset="2.05"
        />

        {/* Daily allowance title */}
        <text
          x="37"
          y="66"
          fill="#073164"
          fontFamily="var(--font-display)"
          fontSize="44"
          fontWeight="700"
          letterSpacing="-1.2"
        >
          5 free rolls a day
        </text>

        {/* Five punch circles */}
        {TICKET_ROLL_XS.map((x, idx) => {
          const filled = idx < remaining;
          return (
            <g key={x} transform={`translate(${x} 111)`}>
              <circle
                cx="28"
                cy="28"
                r="32.5"
                stroke="#6CB7FA"
                strokeWidth="1"
                strokeDasharray="3.3 2.7"
              />
              <circle
                cx="28"
                cy="28"
                r="28"
                fill={filled ? "#0077ED" : "rgba(0, 119, 237, 0.14)"}
              />
              <g transform="translate(11.5 11.65) scale(1.03125)">
                <use
                  href="#borg-ticket-trouble"
                  fill={filled ? "#FFFFFF" : "rgba(7, 95, 181, 0.35)"}
                />
              </g>
            </g>
          );
        })}

        {/* Reset clock icon + refill time */}
        <g transform="translate(37 214)">
          <path
            d="M10.006 4.444V10L14.45 12.222M10.006 0C15.527 0.003 20.002 4.481 20 10.003C19.998 15.525 15.522 20 10 20C4.478 20 0.002 15.525 0 10.003C-0.002 4.481 4.473 0.003 9.994 0H10.006Z"
            stroke="#075FB5"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
        <text
          x="65"
          y="230"
          fill="#073164"
          fontFamily="var(--font-body)"
          fontSize="18"
          fontWeight="500"
        >
          Credits reset at {resetAt}
        </text>

        {/* Decorative barcode + stub mascot */}
        <path
          transform="translate(468 30)"
          d={TICKET_BARCODE_PATH}
          fill="#FFFFFF"
        />
        <g transform="translate(471 202.15) scale(1.0625)">
          <use href="#borg-ticket-trouble" fill="#FFFFFF" />
        </g>
      </svg>
    </figure>
  );
}

function BorgAiHero({ resetAt, credits }) {
  const { online, ready, user } = useAuth();
  const signedIn = Boolean(online && ready && user);
  const signedOut = Boolean(online && ready && !user);

  return (
    <section className="hero-shell" aria-labelledby="borg-ai-hero-title">
      <div
        className="borg-ai-hero"
        style={{ backgroundImage: `url(${mysteryJugSky})` }}
      >
        <div className="borg-ai-hero-scrim" aria-hidden="true" />
        <NavBar />

        <div className="borg-ai-hero-grid">
          <div className="borg-ai-hero-copy">
            <h1 id="borg-ai-hero-title" className="borg-ai-hero-title">
              <TroubleMark className="borg-ai-hero-mark" size={52} />
              <span>BORG AI</span>
            </h1>

            <p className="borg-ai-hero-lede">
              As we become lazier: technology improves. Today, we expect
              machines to do more for us. BORG AI is built for names nobody has
              even heard yet. Give it a vibe or just leave it blank let it cook
              up a name for you.
            </p>

            <div className="borg-ai-hero-actions">
              {signedIn && (
                <>
                  <Link to="/#ai" className="btn btn-white">
                    Try BORG AI
                  </Link>
                  <a href="#model" className="btn btn-glass">
                    Under the hood
                  </a>
                </>
              )}

              {signedOut && (
                <>
                  <Link
                    to="/register"
                    state={{ from: "/#ai" }}
                    className="btn btn-white"
                    onClick={() => logGeneratorEvent("signup_click")}
                  >
                    Register
                  </Link>
                  <Link
                    to="/login"
                    state={{ from: "/#ai" }}
                    className="btn btn-glass"
                  >
                    Log in
                  </Link>
                </>
              )}

              {online && !ready && (
                <a href="#model" className="btn btn-glass">
                  Under the hood
                </a>
              )}

              {!online && (
                <>
                  <Link to="/#borg" className="btn btn-white">
                    Build a classic BORG
                  </Link>
                  <a href="#model" className="btn btn-glass">
                    Under the hood
                  </a>
                </>
              )}
            </div>

            <div className="borg-ai-hero-meta" aria-label="Quick facts">
              <span>
                {signedIn && credits
                  ? `${credits.remaining} of ${credits.limit} credits left today`
                  : "5 rolls a day for members"}
              </span>
              <span className="borg-ai-meta-dot" aria-hidden="true" />
              <span>Resets at {resetAt}</span>
            </div>
          </div>

          <div className="borg-ai-hero-spacer" aria-hidden="true" />
        </div>
      </div>
    </section>
  );
}

function UnderTheHoodSection() {
  const [revealRef, visible] = useReveal();
  const [openIndex, setOpenIndex] = useState(0);

  const toggleQuickie = (index) => {
    setOpenIndex((current) => (current === index ? null : index));
  };

  return (
    <section
      ref={revealRef}
      id="model"
      className={`borg-ai-section reveal-group${visible ? " is-visible" : ""}`}
      aria-labelledby="borg-ai-model-title"
    >
      <div className="wrap">
        <div className="borg-ai-section-head reveal">
          <h2 id="borg-ai-model-title" className="section-heading">
            Under the hood
          </h2>
          <p className="section-subtitle">
            Custom fine-tuned weights with clear rules around what stays out.
          </p>
        </div>

        <div className="borg-ai-hood-grid">
          <article className="borg-ai-model-card reveal-scale reveal-d1">
            <TroubleMark className="borg-ai-model-watermark" size={160} />

            <div className="borg-ai-model-copy">
              <h3 className="borg-ai-model-lockup">
                <TroubleMark className="borg-ai-model-mark" size={32} />
                <span>BORG-IX1</span>
              </h3>

              <p>
                Most models will often refuse our humor, especially dark humor,
                which is what <strong>BORGwithUS</strong> was built upon. We
                believe that the references and jokes that make BORG names funny
                should stay within our culture. AI models will often refuse for
                these reasons. BORG-IX1 is a fine-tuned model, which is tuned on
                an abliterated Llama 2 7B base.
              </p>

              <p>
                Your thumbs up and thumbs down help us tune the prompts and pick
                examples for future training runs.
              </p>
            </div>

            <div className="borg-ai-guidelines-box">
              <h4 className="borg-ai-guidelines-head">
                <ShieldCheckIcon />
                <span>Where we draw the line</span>
              </h4>
              <p className="borg-ai-guidelines-copy">
                Slurs and content that exploits minors are off limits. We review
                every submission before it goes up on the community wall.
              </p>
            </div>
          </article>

          <div className="borg-ai-quickies reveal-scale reveal-d2">
            <h3 id="borg-ai-quickies-title" className="borg-ai-quickies-title">
              Quickies
            </h3>

            <div
              className="borg-ai-quickies-list"
              aria-labelledby="borg-ai-quickies-title"
            >
              {QUICKIES.map((item, index) => {
                const isOpen = openIndex === index;
                const buttonId = `borg-quickie-btn-${item.id}`;
                const panelId = `borg-quickie-panel-${item.id}`;

                return (
                  <div
                    key={item.id}
                    className={`borg-ai-quickie-item${isOpen ? " is-open" : ""}`}
                  >
                    <h4 className="borg-ai-quickie-heading">
                      <button
                        type="button"
                        id={buttonId}
                        className="borg-ai-quickie-trigger"
                        aria-expanded={isOpen}
                        aria-controls={panelId}
                        onClick={() => toggleQuickie(index)}
                      >
                        <span>{item.question}</span>
                        <ChevronIcon open={isOpen} />
                      </button>
                    </h4>

                    <div
                      id={panelId}
                      role="region"
                      aria-labelledby={buttonId}
                      className="borg-ai-quickie-panel"
                      aria-hidden={!isOpen}
                    >
                      <div className="borg-ai-quickie-answer-wrap">
                        <p className="borg-ai-quickie-answer">{item.answer}</p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function BetaSection({ resetAt, credits }) {
  const [revealRef, visible] = useReveal();

  return (
    <section
      ref={revealRef}
      id="beta"
      className={`borg-ai-section borg-ai-beta-section reveal-group${visible ? " is-visible" : ""}`}
      aria-labelledby="borg-ai-beta-title"
    >
      <div className="wrap">
        <div className="borg-ai-beta-grid">
          <h2 id="borg-ai-beta-title" className="borg-ai-beta-title reveal">
            While it&apos;s in beta
          </h2>

          <div className="borg-ai-beta-ticket reveal-scale reveal-d2">
            <DailyRollPass resetAt={resetAt} credits={credits} />
          </div>

          <div className="borg-ai-beta-notes reveal-scale reveal-d1">
            <div className="borg-ai-beta-note">
              <ShuffleIcon />
              <div className="borg-ai-beta-note-copy">
                <h3>Expect a few misses</h3>
                <p>
                  Some names might sound familiar. Others may make no sense at
                  all. Keep the good ones and roll past the rest.
                </p>
              </div>
            </div>

            <div className="borg-ai-beta-rule" aria-hidden="true" />

            <div className="borg-ai-beta-note">
              <RefundIcon />
              <div className="borg-ai-beta-note-copy">
                <h3>Empty rolls get refunded</h3>
                <p>
                  The first roll after a break can take longer or time out. If
                  you get no name back, we automatically refund your credit up
                  to three times a day.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export default function BorgAiPage() {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [credits, setCredits] = useState(null);
  const resetAt = dailyResetTime();

  useEffect(() => {
    setCredits(null);
    if (!supabase || !userId) return undefined;
    let active = true;
    supabase
      .rpc("get_ai_credits")
      .then(({ data: next }) => {
        if (active && next) setCredits(next);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [userId]);

  return (
    <div className="borg-ai-page">
      <main>
        <BorgAiHero resetAt={resetAt} credits={credits} />
        <UnderTheHoodSection />
        <BetaSection resetAt={resetAt} credits={credits} />
      </main>
      <Footer />
      <BackToTop />
    </div>
  );
}
