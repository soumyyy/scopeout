/** Checks that a quote really appears on a page, ignoring formatting but not wording. */

export function normalize(text: string): string {
  return text
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]{1,200}>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/[‘’‚′]/g, "'")
    .replace(/[“”„″]/g, '"')
    .replace(/[‐-―−]/g, "-")
    .replace(/\\([\\`*_{}[\]()#+\-.!|>~])/g, "$1")
    .replace(/[*_`#|>~]/g, " ")
    .replace(/[​-‍﻿­]/g, "")
    .replace(/\s+/g, " ")
    .replace(/ ([.,;:!?)])/g, "$1")
    .trim()
    .toLowerCase();
}

/** Whole words only, so "5 days" does not pass as a quote from "15 days". */
function appears(quote: string, page: string): boolean {
  const joins = (a = "", b = "") => /[a-z0-9]/.test(a) && /[a-z0-9]/.test(b);
  for (let at = page.indexOf(quote); at >= 0; at = page.indexOf(quote, at + 1)) {
    const end = at + quote.length;
    const decimal = /\d[.,]$/.test(page.slice(Math.max(0, at - 2), at)) && /^\d/.test(quote);
    if (!decimal && !joins(page[at - 1], quote[0]) && !joins(quote.at(-1), page[end])) return true;
  }
  return false;
}

export type QuoteCheck = { ok: true } | { ok: false; reason: string };

export function checkQuote(quote: string, page: string): QuoteCheck {
  const q = normalize(quote);
  // Chinese, Japanese and Thai do not put spaces between words, so those are measured in letters.
  const letters = q.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/gu)?.length ?? 0;
  if (q.split(" ").length < 4 && letters < 8 && !NAME.test(quote.trim())) return { ok: false, reason: "Quote is too short. Copy a full phrase of at least four words." };
  if (q.length > 900) return { ok: false, reason: "Quote is too long. Copy only the sentence that proves the claim." };
  if (/\.\.\.|…/.test(quote) && !normalize(page).includes(q)) {
    return { ok: false, reason: "Do not shorten quotes with an ellipsis. Copy one continuous passage." };
  }
  return appears(q, normalize(page))
    ? { ok: true }
    : { ok: false, reason: "That wording is not on the page. Copy it exactly, or drop the claim." };
}

/** A permission name such as "data.records:read" is worth quoting by itself. */
const NAME = /^[`"']?[a-z][\w.-]*[:_][\w.:*-]+[`"']?$/i;

/** Permission names a claim uses that its quotes do not contain. */
export function unquotedNames(claim: string, quotes: string[]): string[] {
  const source = quotes.join(" ").toLowerCase().replace(/\\/g, "");
  const names = claim.replace(/https?:\/\/\S+/g, " ").match(/(?<![\w.])[a-z][\w.-]*[:_][a-z][\w.:-]*\w/gi) ?? [];
  return [...new Set(names)].filter((n) => !source.includes(n.toLowerCase()));
}

const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
const numbersIn = (text: string) => (text.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((n) => n.replace(/,/g, ""));

/**
 * Numbers a claim uses that its quotes do not contain. Researchers tend to bundle a true but unquoted
 * figure into a claim, and limits, prices and dates are exactly what a reader will plan around.
 */
export function unquotedNumbers(claim: string, quotes: string[], context = ""): string[] {
  const source = normalize([...quotes, context].join(" "));
  const known = new Set(numbersIn(source));
  WORDS.forEach((w, i) => {
    if (new RegExp(`\\b${w}\\b`).test(source)) known.add(String(i));
  });
  // Skips version-like tokens such as "OAuth2", "S256" or "v2", which are names and not figures.
  return [...new Set(numbersIn(claim.replace(/\b[A-Za-z]+[-.]?\d[\w.]*/g, " ").replace(/OAuth 2(\.\d)?/gi, " ")))].filter((n) => !known.has(n));
}

/** A quote as a person would read it, without the page's formatting marks. */
export function plainQuote(text: string): string {
  return text
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\\([\\`*_{}[\]()#+\-.!|>~])/g, "$1")
    .replace(/\*\*|__|`/g, "")
    .replace(/(^|\s)[*_](\S[^*_]*\S)[*_](?=[\s.,;:!?)]|$)/g, "$1$2")
    .replace(/^\s*(#{1,6}|>|[*-])\s+/gm, "")
    .replace(/\s*\|\s*/g, ", ")
    .replace(/^, |, $/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Opens the page scrolled to the quote, in browsers that support it. */
export function quoteLink(url: string, quote: string): string {
  const line = quote.split(/\n+|\[|\]\([^)]*\)|[|*_`]/).map((s) => s.trim()).sort((a, b) => b.length - a.length)[0] ?? "";
  const words = line.split(/\s+/).slice(0, 8).join(" ");
  if (words.split(" ").length < 3 || url.includes("#")) return url;
  return `${url}#:~:text=${encodeURIComponent(words).replace(/-/g, "%2D")}`;
}
