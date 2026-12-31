export const SITE_URL = "https://borgwithus.xyz";
export const SITE_NAME = "BORGwithUS";
export const OG_IMAGE_URL = `${SITE_URL}/og-image.png`;
export const LOGO_URL = `${SITE_URL}/logo512.png`;

export const HOME_FAQS = [
  {
    id: "what-is-borg",
    question: "What does BORG stand for?",
    answer:
      'BORG stands for Black Out Rage Gallon. It is a single-person gallon plastic jug mixed with water, vodka, and liquid flavor enhancer (usually MiO), customized with a funny pun name containing "borg" written on the jug in Sharpie.',
  },
  {
    id: "how-to-make-borg",
    question: "How do you make a classic BORG?",
    answer:
      "Fill a 1-gallon plastic jug halfway with water (½ gallon), pour in 750 mL of vodka (like Tito's or your favorite brand), and add 2 bottles (1.62 oz each) of MiO flavor enhancer. Cap it, shake it, and write your BORG name on the front.",
  },
  {
    id: "funny-borg-names",
    question: "What are some funny BORG name ideas?",
    answer:
      'The best BORG names swap a natural syllable in a famous name, movie, or phrase with "borg" — classics include Ron Borgundy, LeBorg James, Heisenborg, Ruth Bader-Ginsborg, Gettysborg Address, SpongeBorg, Borgzilla, and Borgan Freeman.',
  },
  {
    id: "name-generator",
    question: "How does the BORGwithUS name generator work?",
    answer:
      "Use the jug builder to roll instant names from our curated classic and community-approved board, or switch to BORG AI to generate original theme-based names. You can also pick a MiO flavor to preview your jug color and save or share the labeled image.",
  },
  {
    id: "what-is-borg-ai",
    question: "What is BORG AI?",
    answer:
      "BORG AI is powered by BORG-IX1, a fine-tuned model built specifically for BORG pun names. Give it any vibe or leave the prompt blank to roll original names filtered against existing classics and community submissions. Free members get 5 custom rolls a day.",
  },
];

export const BORG_AI_FAQS = [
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

export const FEATURED_CLASSIC_NAMES = [
  "Ron Borgundy",
  "LeBorg James",
  "Heisenborg",
  "Ruth Bader-Ginsborg",
  "Borgzilla",
  "SpongeBorg",
  "Borg Washington",
  "Gettysborg Address",
  "Mark Zuckerborg",
  "Pablo Escoborg",
  "Borgan Freeman",
  "Borger King",
  "Smorgasborg",
  "Curious Borg",
  "Arnold Borginator",
  "Rick and Borgy",
  "Borgingham Palace",
  "Borganic Chemistry",
  "Captain Borgan",
  "Souljia Borg",
];

function buildFaqSchema(faqs, id) {
  return {
    "@type": "FAQPage",
    "@id": id,
    mainEntity: faqs.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.answer,
      },
    })),
  };
}

export function buildHomeJsonLd() {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${SITE_URL}/#organization`,
        name: SITE_NAME,
        url: `${SITE_URL}/`,
        logo: {
          "@type": "ImageObject",
          url: LOGO_URL,
          width: 512,
          height: 512,
        },
        description:
          "BORGwithUS is the Black Out Rage Gallon (BORG) recipe guide, funny BORG name generator, interactive jug customizer, and community leaderboard.",
      },
      {
        "@type": "WebSite",
        "@id": `${SITE_URL}/#website`,
        url: `${SITE_URL}/`,
        name: SITE_NAME,
        alternateName: ["BORG with US", "Black Out Rage Gallon"],
        description:
          "Build your Black Out Rage Gallon (BORG): get the classic BORG recipe, roll funny BORG names with our classic and AI generator, and customize your jug.",
        publisher: { "@id": `${SITE_URL}/#organization` },
        inLanguage: "en-US",
      },
      {
        "@type": "WebApplication",
        "@id": `${SITE_URL}/#app`,
        name: "BORGwithUS BORG Name Generator & Jug Customizer",
        url: `${SITE_URL}/#borg`,
        applicationCategory: "EntertainmentApplication",
        operatingSystem: "Any",
        browserRequirements: "Requires JavaScript",
        offers: {
          "@type": "Offer",
          price: "0",
          priceCurrency: "USD",
        },
        description:
          "Roll classic and AI-generated funny BORG names, pick from 7 MiO flavors, preview your labeled gallon jug, and save or share the image.",
        publisher: { "@id": `${SITE_URL}/#organization` },
      },
      {
        "@type": "Recipe",
        "@id": `${SITE_URL}/#recipe`,
        name: "Classic BORG Recipe (Black Out Rage Gallon)",
        description:
          "How to make a classic Black Out Rage Gallon (BORG) with three ingredients: half a gallon of water, 750 mL of vodka, and two bottles of MiO flavor enhancer.",
        image: [OG_IMAGE_URL],
        author: { "@id": `${SITE_URL}/#organization` },
        prepTime: "PT3M",
        totalTime: "PT3M",
        recipeYield: "1 gallon",
        recipeCategory: "Cocktail",
        recipeCuisine: "American",
        keywords:
          "BORG, BORG recipe, Black Out Rage Gallon, how to make a BORG, BORG ingredients, vodka MiO gallon",
        recipeIngredient: [
          "1/2 gallon water (in a 1-gallon plastic jug)",
          "750 mL vodka (Tito's or vodka of your choice)",
          "2 bottles (1.62 oz each) MiO liquid water enhancer",
        ],
        recipeInstructions: [
          {
            "@type": "HowToStep",
            name: "Fill jug halfway with water",
            text: "Fill a 1-gallon plastic jug halfway with water (1/2 gallon).",
          },
          {
            "@type": "HowToStep",
            name: "Add vodka",
            text: "Pour in 750 mL of Tito's or a vodka of your choice.",
          },
          {
            "@type": "HowToStep",
            name: "Add MiO flavor enhancer",
            text: "Pour in 2 bottles of MiO (1.62 oz each) in your favorite flavor.",
          },
          {
            "@type": "HowToStep",
            name: "Cap, shake, and name your BORG",
            text: "Cap the jug tightly, shake it to mix, and write your BORG name on the front.",
          },
        ],
      },
      {
        "@type": "ItemList",
        "@id": `${SITE_URL}/#popular-borg-names`,
        name: "Popular Funny BORG Names",
        description:
          "Classic funny Black Out Rage Gallon (BORG) name ideas featured on BORGwithUS.",
        numberOfItems: FEATURED_CLASSIC_NAMES.length,
        itemListElement: FEATURED_CLASSIC_NAMES.map((name, idx) => ({
          "@type": "ListItem",
          position: idx + 1,
          name,
        })),
      },
      buildFaqSchema(HOME_FAQS, `${SITE_URL}/#faq`),
    ],
  };
}

export function buildBorgAiJsonLd() {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        "@id": `${SITE_URL}/borgai#webpage`,
        url: `${SITE_URL}/borgai`,
        name: "BORG AI — Custom AI BORG Name Generator | BORGwithUS",
        description:
          "Generate original, funny BORG names on demand with BORG AI (BORG-IX1). Enter any vibe or theme for custom Black Out Rage Gallon puns—5 free rolls a day.",
        isPartOf: { "@id": `${SITE_URL}/#website` },
        inLanguage: "en-US",
      },
      {
        "@type": "BreadcrumbList",
        "@id": `${SITE_URL}/borgai#breadcrumb`,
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
            item: `${SITE_URL}/borgai`,
          },
        ],
      },
      {
        "@type": "SoftwareApplication",
        "@id": `${SITE_URL}/borgai#software`,
        name: "BORG AI (BORG-IX1)",
        url: `${SITE_URL}/borgai`,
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
      buildFaqSchema(BORG_AI_FAQS, `${SITE_URL}/borgai#faq`),
    ],
  };
}

export function buildNamesJsonLd() {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        "@id": `${SITE_URL}/names#webpage`,
        url: `${SITE_URL}/names`,
        name: "Funny BORG Names — Best Black Out Rage Gallon Name Ideas | BORGwithUS",
        description:
          "Browse funny BORG names & Black Out Rage Gallon ideas on BORGwithUS. Search classics, community favorites, and BORG AI originals, then build your jug.",
        isPartOf: { "@id": `${SITE_URL}/#website` },
        inLanguage: "en-US",
      },
      {
        "@type": "BreadcrumbList",
        "@id": `${SITE_URL}/names#breadcrumb`,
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
            name: "Funny BORG Names",
            item: `${SITE_URL}/names`,
          },
        ],
      },
      {
        "@type": "ItemList",
        "@id": `${SITE_URL}/names#list`,
        name: "Best Funny BORG Names",
        description:
          "Searchable directory of classic, community-submitted, and AI-generated Black Out Rage Gallon (BORG) names.",
        numberOfItems: FEATURED_CLASSIC_NAMES.length,
        itemListElement: FEATURED_CLASSIC_NAMES.map((name, idx) => ({
          "@type": "ListItem",
          position: idx + 1,
          name,
        })),
      },
    ],
  };
}

const INDEX_ROBOTS = "index, follow, max-image-preview:large, max-snippet:-1";
const NOINDEX_ROBOTS = "noindex, nofollow";

const ROUTE_SEO = {
  "/": {
    title: "BORGwithUS — BORG Name Generator, Recipe & Funny BORG Names",
    description:
      "Build your Black Out Rage Gallon (BORG) with BORGwithUS. Get the classic BORG recipe, roll funny BORG names with classic & AI generators, and top charts.",
    canonical: `${SITE_URL}/`,
    robots: INDEX_ROBOTS,
    jsonLd: buildHomeJsonLd,
  },
  "/names": {
    title: "Funny BORG Names — Best BORG Name Ideas | BORGwithUS",
    description:
      "Browse funny BORG names & Black Out Rage Gallon ideas on BORGwithUS. Search classics, community favorites, and BORG AI originals, then build your jug.",
    canonical: `${SITE_URL}/names`,
    robots: INDEX_ROBOTS,
    jsonLd: buildNamesJsonLd,
  },
  "/borg-names": {
    title: "Funny BORG Names — Best BORG Name Ideas | BORGwithUS",
    description:
      "Browse funny BORG names & Black Out Rage Gallon ideas on BORGwithUS. Search classics, community favorites, and BORG AI originals, then build your jug.",
    canonical: `${SITE_URL}/names`,
    robots: INDEX_ROBOTS,
    jsonLd: buildNamesJsonLd,
  },
  "/borgai": {
    title: "BORG AI — Custom AI BORG Name Generator | BORGwithUS",
    description:
      "Generate original, funny BORG names on demand with BORG AI (BORG-IX1). Enter any vibe or theme for custom Black Out Rage Gallon puns—5 free rolls a day.",
    canonical: `${SITE_URL}/borgai`,
    robots: INDEX_ROBOTS,
    jsonLd: buildBorgAiJsonLd,
  },
  "/borg-ai": {
    title: "BORG AI — Custom AI BORG Name Generator | BORGwithUS",
    description:
      "Generate original, funny BORG names on demand with BORG AI (BORG-IX1). Enter any vibe or theme for custom Black Out Rage Gallon puns—5 free rolls a day.",
    canonical: `${SITE_URL}/borgai`,
    robots: INDEX_ROBOTS,
    jsonLd: buildBorgAiJsonLd,
  },
  "/login": {
    title: "Sign in · BORGwithUS",
    description: "Sign in to your BORGwithUS account to use BORG AI, submit BORG names, and vote on the leaderboard.",
    canonical: `${SITE_URL}/login`,
    robots: NOINDEX_ROBOTS,
  },
  "/register": {
    title: "Create account · BORGwithUS",
    description: "Create a free BORGwithUS account to get 5 daily BORG AI rolls, submit BORG names, and vote on the Top BORGs.",
    canonical: `${SITE_URL}/register`,
    robots: NOINDEX_ROBOTS,
  },
  "/forgot-password": {
    title: "Forgot password · BORGwithUS",
    description: "Reset your BORGwithUS account password.",
    canonical: `${SITE_URL}/forgot-password`,
    robots: NOINDEX_ROBOTS,
  },
  "/reset-password": {
    title: "Reset password · BORGwithUS",
    description: "Choose a new password for your BORGwithUS account.",
    canonical: `${SITE_URL}/reset-password`,
    robots: NOINDEX_ROBOTS,
  },
  "/review": {
    title: "Review queue · BORGwithUS",
    description: "Moderation review queue for BORGwithUS.",
    canonical: `${SITE_URL}/review`,
    robots: NOINDEX_ROBOTS,
  },
  "/admin": {
    title: "Admin · BORGwithUS",
    description: "Admin dashboard for BORGwithUS.",
    canonical: `${SITE_URL}/admin`,
    robots: NOINDEX_ROBOTS,
  },
};

const NOT_FOUND_SEO = {
  title: "Page not found · BORGwithUS",
  description: "The page you requested could not be found on BORGwithUS.",
  canonical: `${SITE_URL}/`,
  robots: NOINDEX_ROBOTS,
};

export function getRouteSeo(pathname) {
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  return ROUTE_SEO[normalized] ?? NOT_FOUND_SEO;
}

function upsertMeta(attrName, attrValue, content) {
  let el = document.head.querySelector(`meta[${attrName}="${attrValue}"]`);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attrName, attrValue);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

function upsertCanonical(href) {
  let link = document.head.querySelector('link[rel="canonical"]');
  if (!link) {
    link = document.createElement("link");
    link.setAttribute("rel", "canonical");
    document.head.appendChild(link);
  }
  link.setAttribute("href", href);
}

function upsertJsonLd(data) {
  const existing = document.head.querySelector("#borg-jsonld");
  if (!data) {
    if (existing) existing.remove();
    return;
  }
  const script = existing || document.createElement("script");
  script.id = "borg-jsonld";
  script.type = "application/ld+json";
  script.textContent = JSON.stringify(data);
  if (!existing) document.head.appendChild(script);
}

export function applyRouteSeo(pathname) {
  if (typeof document === "undefined") return;
  const seo = getRouteSeo(pathname);

  document.title = seo.title;
  upsertMeta("name", "description", seo.description);
  upsertMeta("name", "robots", seo.robots);
  upsertCanonical(seo.canonical);

  upsertMeta("property", "og:title", seo.title);
  upsertMeta("property", "og:description", seo.description);
  upsertMeta("property", "og:url", seo.canonical);
  upsertMeta("property", "og:image", OG_IMAGE_URL);

  upsertMeta("name", "twitter:title", seo.title);
  upsertMeta("name", "twitter:description", seo.description);
  upsertMeta("name", "twitter:image", OG_IMAGE_URL);

  upsertJsonLd(typeof seo.jsonLd === "function" ? seo.jsonLd() : null);
}
