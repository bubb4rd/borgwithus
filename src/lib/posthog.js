import posthog from "posthog-js";

const token = process.env.REACT_APP_POSTHOG_PROJECT_TOKEN;
const host = process.env.REACT_APP_POSTHOG_HOST;

// Supabase email links (confirm, password reset) arrive with the session in the hash:
// `#access_token=…&refresh_token=…`. Drop such a hash from any URL before it leaves the browser.
const TOKEN_HASH = /#.*\b(access_token|refresh_token|provider_token)=.*$/;

function scrub(values) {
  if (!values) return;
  for (const [key, value] of Object.entries(values)) {
    if (typeof value === "string" && TOKEN_HASH.test(value)) values[key] = value.replace(TOKEN_HASH, "");
  }
}

function scrubTokens(event) {
  if (!event) return event;
  scrub(event.properties);
  scrub(event.$set);
  scrub(event.$set_once);
  return event;
}

// Null when the env vars are missing: the site runs without analytics.
let client = null;
if (token && host) {
  posthog.init(token, {
    api_host: host,
    defaults: "2026-08-30",
    before_send: scrubTokens,
  });
  client = posthog;
}

export { client as posthog };
