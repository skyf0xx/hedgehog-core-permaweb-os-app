// The tags on a front end's manifest. PermawebOS Explore lists a transaction
// that carries App-Type: permaweb-app, and draws its card from Title,
// Description, App-Icon and Thumbnail.
import { creditText, FACTORY, FACTORY_URL, hasFrontend } from "./paths.mjs";

export const MAX_WORDS = 15;
export const MAX_GRADE = 6;
const MAX_TAG_BYTES = 2000; // an L1 transaction allows 2048 for names and values
const MANAGED = ["Content-Type", "Type", "App-Type", "Title", "Description", "App-Icon", "Thumbnail"];

const syllables = (word) => {
  const w = word.toLowerCase();
  let n = w.match(/[aeiouy]+/g)?.length ?? 0;
  if (/[^aeiouy]e$/.test(w) && !/[^aeiouy]le$/.test(w)) n--;
  else if (/[^aeiouytd]ed$/.test(w)) n--;
  else if (/[^aeiouyszxcghl]es$/.test(w)) n--;
  return Math.max(1, n);
};

// Flesch-Kincaid grade of one sentence.
export function grade(sentence) {
  const words = sentence.match(/[\p{L}\p{N}']+/gu) ?? [];
  if (!words.length) return 0;
  return 0.39 * words.length + (11.8 * words.reduce((n, w) => n + syllables(w), 0)) / words.length - 15.59;
}

// Why a description can't go on the listing, or null.
export function descriptionProblem(description) {
  const text = String(description ?? "").trim();
  const fix = `Write one sentence of at most ${MAX_WORDS} short, plain words (Flesch-Kincaid grade ${MAX_GRADE} or lower) and set it as "description" in app.json.`;
  if (!text) return `app.json has no description. ${fix}`;
  if (/[.!?]\s+\S|\n/.test(text)) return `the description is more than one sentence. ${fix}`;
  const words = text.split(/\s+/).length;
  if (words > MAX_WORDS) return `the description is ${words} words long. ${fix}`;
  const g = Math.round(grade(text) * 10) / 10;
  if (g > MAX_GRADE) {
    const long = (text.match(/[\p{L}']+/gu) ?? []).filter((w) => syllables(w) > 1);
    return `the description reads at grade ${g}${long.length ? ` (long words: ${long.join(", ")})` : ""}. ${fix}`;
  }
  return null;
}

// Why app.json's "listed" or "tags" can't be used, or null.
export function listingProblem(app) {
  if (app.listed !== undefined && typeof app.listed !== "boolean") return 'app.json: "listed" must be true or false';
  if (app.tags === undefined) return null;
  if (!app.tags || typeof app.tags !== "object" || Array.isArray(app.tags)) return 'app.json: "tags" must be an object of "<name>": "<value>"';
  for (const [name, value] of Object.entries(app.tags)) {
    if (!name.trim() || typeof value !== "string" || !value) return `app.json: tag "${name}" needs a name and a non-empty string value`;
    const managed = MANAGED.find((m) => m.toLowerCase() === name.toLowerCase());
    if (managed) return `app.json: the deploy sets the ${managed} tag; remove "${name}" from "tags"`;
  }
  const bytes = Buffer.byteLength(Object.entries(app.tags).flat().join("") + app.name + (app.description ?? ""));
  if (bytes > MAX_TAG_BYTES - 300) return `app.json: name, description and tags are ${bytes} bytes; keep them under ${MAX_TAG_BYTES - 300}`;
  return null;
}

export function manifestTags(app, { iconId, thumbnailId } = {}) {
  const problem = listingProblem(app);
  if (problem) throw new Error(problem);
  // The factory tags follow the on-page credit. A project's own Built-With replaces both.
  const factory = creditText(app) && !app.tags?.["Built-With"];
  const tags = {
    "Content-Type": "application/x.arweave-manifest+json",
    Type: "manifest",
    "App-Type": app.listed === false ? undefined : "permaweb-app",
    Title: app.name,
    Description: app.description?.trim(),
    "App-Icon": iconId,
    Thumbnail: thumbnailId,
    "Built-With": factory ? FACTORY : undefined,
    "Built-With-Url": factory ? FACTORY_URL : undefined,
    ...app.tags,
  };
  return Object.entries(tags).filter(([, value]) => value).map(([name, value]) => ({ name, value }));
}

// The plan's line about PermawebOS Explore.
export function listingLine(app) {
  if (!hasFrontend(app)) return "PermawebOS Explore: not listed (no front end).";
  if (app.listed === false) return 'PermawebOS Explore: not listed (app.json has "listed": false). Anyone with a link can still open it.';
  return `PermawebOS Explore: publicly listed as "${app.name}": ${app.description?.trim() || "(no description)"} Each deploy adds an entry that stays; "listed": false in app.json keeps later deploys out.`;
}
