import { readFileSync, rmSync } from "node:fs";

const text = readFileSync(".env.prod.check", "utf8");
rmSync(".env.prod.check");
const line = text.split(/\r?\n/).find((item) => item.startsWith("NEXT_PUBLIC_SUPABASE_URL="));
if (!line) {
  console.log("missing");
  process.exit(0);
}
let value = line.slice("NEXT_PUBLIC_SUPABASE_URL=".length);
if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
  value = value.slice(1, -1);
}
let protocol = "";
let parsed = false;
try {
  protocol = new URL(value).protocol;
  parsed = true;
} catch {
  parsed = false;
}
console.log(
  JSON.stringify({
    len: value.length,
    parsed,
    protocol,
    https: value.startsWith("https://"),
    eyj: value.startsWith("eyJ"),
    hasSupabase: value.includes("supabase.co"),
    hasRest: value.includes("rest/v1"),
    hasQuote: value.includes('"') || value.includes("'"),
    hasSpace: /\s/.test(value),
  }),
);
