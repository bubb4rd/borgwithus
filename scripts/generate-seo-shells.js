const fs = require("fs");
const path = require("path");
const NAME_CATEGORIES = require("../src/data/nameCategories.json");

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

const NAMES_TITLE = "Funny College BORG Names — Best Blackout Rage Gallon Ideas | BORGwithUS";
const NAMES_DESCRIPTION =
  "Browse funny college BORG names & Blackout Rage Gallon ideas by category: campus, pop culture, sports, and party puns, plus community & BORG AI picks.";
const NAMES_CANONICAL = `${SITE_URL}/names`;

const ALL_CATEGORY_NAMES = NAME_CATEGORIES.flatMap((c) => c.names);

const NAMES_JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "CollectionPage",
      "@id": `${NAMES_CANONICAL}#webpage`,
      url: NAMES_CANONICAL,
      name: NAMES_TITLE,
      description: NAMES_DESCRIPTION,
      isPartOf: { "@id": `${SITE_URL}/#website` },
      inLanguage: "en-US",
    },
    {
      "@type": "BreadcrumbList",
      "@id": `${NAMES_CANONICAL}#breadcrumb`,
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
          name: "Funny College BORG Names",
          item: NAMES_CANONICAL,
        },
      ],
    },
    {
      "@type": "ItemList",
      "@id": `${NAMES_CANONICAL}#list`,
      name: "Best Funny College BORG Names",
      description:
        "Searchable directory of classic, community-submitted, and AI-generated Blackout Rage Gallon (BORG) drink names organized by category.",
      numberOfItems: ALL_CATEGORY_NAMES.length,
      itemListElement: ALL_CATEGORY_NAMES.map((name, idx) => ({
        "@type": "ListItem",
        position: idx + 1,
        name,
      })),
    },
  ],
};

const NAMES_NOSCRIPT = `<noscript>
      <main style="max-width:760px;margin:48px auto;padding:32px;border-radius:20px;background:#ffffff;color:#0f172a;font-family:system-ui,-apple-system,'Segoe UI',sans-serif;line-height:1.6;">
        <h1>Funny College BORG Names — Best Blackout Rage Gallon Name Ideas</h1>
        <p>Browse funny college BORG drink names by category, plus community-submitted and BORG AI originals.</p>
        ${NAME_CATEGORIES.map(
          (c) =>
            `<h2>${c.title}</h2><p>${c.description}</p><ul>${c.names.map((n) => `<li>${n}</li>`).join("")}</ul>`
        ).join("")}
        <p><a href="/">Customize your BORG jug</a> · <a href="/recipe">Classic BORG recipe</a> · <a href="/borgai">Generate custom names with BORG AI</a></p>
      </main>
    </noscript>`;

const RECIPE_TITLE = "BORG Recipe — How to Make a Blackout Rage Gallon Drink | BORGwithUS";
const RECIPE_DESCRIPTION =
  "Learn how to make a classic Blackout Rage Gallon (BORG) drink in 3 minutes: exact water, vodka & MiO ratios, best MiO flavors, and tips for college parties.";
const RECIPE_CANONICAL = `${SITE_URL}/recipe`;

const RECIPE_JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebPage",
      "@id": `${RECIPE_CANONICAL}#webpage`,
      url: RECIPE_CANONICAL,
      name: RECIPE_TITLE,
      description: RECIPE_DESCRIPTION,
      isPartOf: { "@id": `${SITE_URL}/#website` },
      inLanguage: "en-US",
    },
    {
      "@type": "BreadcrumbList",
      "@id": `${RECIPE_CANONICAL}#breadcrumb`,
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
          name: "BORG Recipe",
          item: RECIPE_CANONICAL,
        },
      ],
    },
    {
      "@type": "Recipe",
      "@id": `${RECIPE_CANONICAL}#recipe`,
      name: "Classic BORG Drink Recipe (Blackout Rage Gallon)",
      description:
        "How to make a classic Blackout Rage Gallon (BORG) drink with three ingredients: half a gallon of water, 750 mL of vodka, and two bottles of MiO flavor enhancer.",
      image: [`${SITE_URL}/og-image.png`],
      author: { "@id": `${SITE_URL}/#organization` },
      prepTime: "PT3M",
      totalTime: "PT3M",
      recipeYield: "1 gallon",
      recipeCategory: "Cocktail",
      recipeCuisine: "American",
      keywords:
        "BORG recipe, how to make a BORG drink, Blackout Rage Gallon recipe, BORG ratios, best MiO flavors for BORG, college party drink",
      recipeIngredient: [
        "1/2 gallon cold water (in a 1-gallon plastic jug)",
        "750 mL vodka (Tito's or vodka of your choice)",
        "2 bottles (1.62 oz each) MiO liquid water enhancer",
      ],
      recipeInstructions: [
        {
          "@type": "HowToStep",
          name: "Fill jug halfway with water",
          text: "Start with a 1-gallon plastic water jug and pour out half so it is filled halfway with cold water (1/2 gallon).",
        },
        {
          "@type": "HowToStep",
          name: "Add vodka",
          text: "Pour in 750 mL of Tito's or your vodka of choice (or 375 mL for a lighter mix).",
        },
        {
          "@type": "HowToStep",
          name: "Add MiO flavor enhancer",
          text: "Squeeze in 2 bottles (1.62 oz each) of MiO liquid water enhancer.",
        },
        {
          "@type": "HowToStep",
          name: "Cap, shake, and name your BORG",
          text: "Cap the jug tightly, shake until mixed, and write your funny BORG name on the front with a Sharpie.",
        },
      ],
    },
    {
      "@type": "FAQPage",
      "@id": `${RECIPE_CANONICAL}#faq`,
      mainEntity: [
        {
          "@type": "Question",
          name: "How much vodka goes in a BORG?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "The classic BORG recipe uses one 750 mL fifth of vodka mixed with a half gallon of water and 2 bottles of MiO. If you want a lighter college darty drink, many people pour a half-fifth (375 mL) and top off with extra cold water and electrolytes.",
          },
        },
        {
          "@type": "Question",
          name: "What are the best MiO flavors for a BORG?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "Strawberry Watermelon, Fruit Punch, Lemonade, Black Cherry, Berry Grape, Green Thunder, and Lemon Lime are the 7 classic MiO flavors. Fruit Punch and Strawberry Watermelon mask vodka taste best, while Lemonade and Lemon Lime stay crisp.",
          },
        },
        {
          "@type": "Question",
          name: "Should you add electrolytes like Liquid I.V. to a BORG?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "Yes—many people add 1 to 2 packets of Liquid I.V., Pedialyte, or MiO Hydrate alongside the water and MiO to stay hydrated during long tailgates or darties.",
          },
        },
        {
          "@type": "Question",
          name: "Why is a BORG made in a sealed gallon jug?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "A personal gallon plastic jug with a screw-on cap keeps your drink sealed, lets you control your own vodka-to-water ratio, and gives you a blank canvas to write a funny BORG pun name in Sharpie.",
          },
        },
      ],
    },
  ],
};

const RECIPE_NOSCRIPT = `<noscript>
      <main style="max-width:720px;margin:48px auto;padding:32px;border-radius:20px;background:#ffffff;color:#0f172a;font-family:system-ui,-apple-system,'Segoe UI',sans-serif;line-height:1.6;">
        <h1>How to Make a BORG — Classic Blackout Rage Gallon Drink Recipe</h1>
        <p>Make a classic Blackout Rage Gallon (BORG) drink in 3 minutes with three ingredients: 1/2 gallon cold water, 750 mL vodka, and 2 bottles (1.62 oz each) of MiO flavor enhancer.</p>
        <h2>Best MiO Flavors for a BORG</h2>
        <p>Lemonade, Fruit Punch, Strawberry Watermelon, Berry Grape, Black Cherry, Green Thunder, and Lemon Lime.</p>
        <p><a href="/names">Browse funny college BORG names</a> · <a href="/">Build &amp; preview your jug</a> · <a href="/borgai">Try BORG AI</a></p>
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

  const namesHtml = buildRouteHtml(baseHtml, {
    title: NAMES_TITLE,
    description: NAMES_DESCRIPTION,
    canonical: NAMES_CANONICAL,
    jsonLd: NAMES_JSON_LD,
    noscript: NAMES_NOSCRIPT,
  });

  const legacyNamesDir = path.join(BUILD_DIR, "names");
  if (fs.existsSync(legacyNamesDir)) {
    fs.rmSync(legacyNamesDir, { recursive: true, force: true });
  }
  fs.writeFileSync(path.join(BUILD_DIR, "names.html"), namesHtml, "utf8");
  console.log("Generated SEO shell: build/names.html");

  const recipeHtml = buildRouteHtml(baseHtml, {
    title: RECIPE_TITLE,
    description: RECIPE_DESCRIPTION,
    canonical: RECIPE_CANONICAL,
    jsonLd: RECIPE_JSON_LD,
    noscript: RECIPE_NOSCRIPT,
  });

  const legacyRecipeDir = path.join(BUILD_DIR, "recipe");
  if (fs.existsSync(legacyRecipeDir)) {
    fs.rmSync(legacyRecipeDir, { recursive: true, force: true });
  }
  fs.writeFileSync(path.join(BUILD_DIR, "recipe.html"), recipeHtml, "utf8");
  console.log("Generated SEO shell: build/recipe.html");
}

main();
