const fs = require("fs");
const path = require("path");

const BUILD_DIR = path.resolve(__dirname, "..", "build");
const INDEX_PATH = path.join(BUILD_DIR, "index.html");
const SITE_URL = "https://borgwithus.xyz";

const BORG_AI_TITLE = "BORG AI — Custom AI BORG Name Generator | BORGwithUS";
const BORG_AI_DESCRIPTION =
  "Generate original, funny BORG names on demand with BORG AI (BORG-IX1). Enter any vibe or theme for custom Black Out Rage Gallon puns—5 free rolls a day.";
const BORG_AI_CANONICAL = `${SITE_URL}/borgai`;

const BORG_AI_JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebPage",
      "@id": `${BORG_AI_CANONICAL}#webpage`,
      url: BORG_AI_CANONICAL,
      name: BORG_AI_TITLE,
      description: BORG_AI_DESCRIPTION,
      isPartOf: { "@id": `${SITE_URL}/#website` },
      inLanguage: "en-US",
    },
    {
      "@type": "BreadcrumbList",
      "@id": `${BORG_AI_CANONICAL}#breadcrumb`,
      itemListElement: [
        {
          "@type": "ListItem",
          position: 1,
          name: "BORGwithUS",
          item: `${SITE_URL}/`,
        },
        {
          "@type": "ListItem",
          position: 2,
          name: "BORG AI",
          item: BORG_AI_CANONICAL,
        },
      ],
    },
    {
      "@type": "SoftwareApplication",
      "@id": `${BORG_AI_CANONICAL}#software`,
      name: "BORG AI (BORG-IX1)",
      url: BORG_AI_CANONICAL,
      applicationCategory: "EntertainmentApplication",
      operatingSystem: "Any",
      offers: {
        "@type": "Offer",
        price: "0",
        priceCurrency: "USD",
        description: "5 free custom AI BORG name rolls per day for members.",
      },
      description:
        "Custom fine-tuned AI model (BORG-IX1) built to generate original phonetic BORG pun names from any theme or vibe.",
    },
    {
      "@type": "FAQPage",
      "@id": `${BORG_AI_CANONICAL}#faq`,
      mainEntity: [
        {
          "@type": "Question",
          name: 'What does "abliterated" mean?',
          acceptedAnswer: {
            "@type": "Answer",
            text: "Most AI models refuse edgy jokes by default. Abliteration removes that default refusal reflex from the base weights, so BORG-IX1 can play along, while still having safeguards.",
          },
        },
        {
          "@type": "Question",
          name: "Why not just use ChatGPT?",
          acceptedAnswer: {
            "@type": "Answer",
            text: 'General models either refuse party humor or just tack "borg" onto the end of words. BORG-IX1 is tuned specifically to counter this.',
          },
        },
        {
          "@type": "Question",
          name: "Are my prompts and rolls private?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "Yes. Your prompts and AI rolls stay on your jug unless you choose to save, share, or submit them. Anything submitted goes through manual review.",
          },
        },
        {
          "@type": "Question",
          name: "Can it repeat existing BORG names?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "Every batch is checked against the classics, approved community submissions, and recent AI rolls. Exact repeats and close respellings get filtered out so your jug stays original.",
          },
        },
        {
          "@type": "Question",
          name: "Why do some rolls take a few seconds?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "BORG-IX1 runs on serverless GPUs, so the first roll after a quiet stretch takes a moment to warm up. If a roll ever times out or comes back empty, your credit is refunded automatically.",
          },
        },
      ],
    },
  ],
};

const BORG_AI_NOSCRIPT = `<noscript>
      <main style="max-width:720px;margin:48px auto;padding:32px;border-radius:20px;background:#ffffff;color:#0f172a;font-family:system-ui,-apple-system,'Segoe UI',sans-serif;line-height:1.6;">
        <h1>BORG AI (BORG-IX1) — Custom AI BORG Name Generator</h1>
        <p>BORG AI is powered by <strong>BORG-IX1</strong>, a fine-tuned model built on an abliterated Llama 2 7B base specifically to create original, phonetic Black Out Rage Gallon (BORG) pun names from any vibe or theme.</p>
        <h2>How BORG AI Works</h2>
        <ul>
          <li>Free members get 5 custom AI BORG name rolls per day (credits reset at midnight UTC).</li>
          <li>Every batch is filtered against classic names, approved community submissions, and recent AI rolls to avoid repeats.</li>
          <li>Empty or timed-out rolls are automatically refunded.</li>
        </ul>
        <p><a href="/">Back to BORGwithUS — BORG Recipe, Name Generator &amp; Top BORGs</a></p>
      </main>
    </noscript>`;

function escapeHtmlAttr(str) {
  return str
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function buildRouteHtml(baseHtml, { title, description, canonical, jsonLd, noscript }) {
  const safeTitle = escapeHtmlAttr(title);
  const safeDesc = escapeHtmlAttr(description);
  const safeCanonical = escapeHtmlAttr(canonical);
  const jsonLdStr = JSON.stringify(jsonLd);

  return baseHtml
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`)
    .replace(
      /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="description" content="${safeDesc}"/>`
    )
    .replace(
      /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i,
      `<link rel="canonical" href="${safeCanonical}"/>`
    )
    .replace(
      /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:title" content="${safeTitle}"/>`
    )
    .replace(
      /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:description" content="${safeDesc}"/>`
    )
    .replace(
      /<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:url" content="${safeCanonical}"/>`
    )
    .replace(
      /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="twitter:title" content="${safeTitle}"/>`
    )
    .replace(
      /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="twitter:description" content="${safeDesc}"/>`
    )
    .replace(
      /<script\s+id="borg-jsonld"\s+type="application\/ld\+json">[\s\S]*?<\/script>/i,
      `<script id="borg-jsonld" type="application/ld+json">${jsonLdStr}</script>`
    )
    .replace(/<noscript>[\s\S]*?<\/noscript>/i, noscript);
}

function main() {
  if (!fs.existsSync(INDEX_PATH)) {
    throw new Error(`Missing ${INDEX_PATH}. Run react-scripts build first.`);
  }

  const baseHtml = fs.readFileSync(INDEX_PATH, "utf8");
  const borgAiHtml = buildRouteHtml(baseHtml, {
    title: BORG_AI_TITLE,
    description: BORG_AI_DESCRIPTION,
    canonical: BORG_AI_CANONICAL,
    jsonLd: BORG_AI_JSON_LD,
    noscript: BORG_AI_NOSCRIPT,
  });

  const legacyDir = path.join(BUILD_DIR, "borgai");
  if (fs.existsSync(legacyDir)) {
    fs.rmSync(legacyDir, { recursive: true, force: true });
  }
  fs.writeFileSync(path.join(BUILD_DIR, "borgai.html"), borgAiHtml, "utf8");
  console.log("Generated SEO shell: build/borgai.html");
}

main();
