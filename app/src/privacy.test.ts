// This repository is public and each house serves the built page without sign-in, so the room-icon rules know a room by
// generic words only, never by a person's name (a room's own icon in Home Assistant's area registry covers that).
// Checked in the source and in the committed bundle; scripts/build.py runs it after a build.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { brotliDecompressSync, gunzipSync } from "node:zlib";
import { roomIcon } from "./model.ts";

const ROOM_WORDS = new Set([
  "living", "stue", "kitchen", "kj.kken", "dining", "spise", "office", "kontor", "study", "bath", "bad", "shower",
  "\\bwc\\b", "toilet", "laundry", "vaske", "wardrobe", "garderobe", "garage", "printer", "3d", "hall", "lobby",
  "vestibule", "entr", "gang", "kid", "child", "barn", "bed", "sove", "soverom", "garden", "hage", "outside", "ute",
]);
const RULES = 14;

/** The words of every [/words/, "mdi:icon"] pair in a piece of code, minified or not. */
function ruleWords(code: string): { rules: number; words: string[] } {
  const pairs = [...code.matchAll(/\[\/((?:\\.|[^/\n[\]])+)\/,\s*["'`]mdi:[a-z0-9-]+["'`]\]/g)];
  return { rules: pairs.length, words: pairs.flatMap((m) => m[1].split("|")) };
}

/** Only a count is reported: a word that does not belong may be somebody's name. */
function onlyRoomWords(code: string) {
  const found = ruleWords(code);
  assert.equal(found.rules, RULES, "the room-icon rules were not all found");
  const others = found.words.filter((w) => !ROOM_WORDS.has(w)).length;
  assert.equal(others, 0, `${others} word(s) in the room-icon rules are not ordinary room words`);
}

test("the room-icon rules in the source use ordinary room words only", () => {
  onlyRoomWords(roomIcon.toString());
});

test("so do the rules in the served bundle and its compressed copies", () => {
  const www = new URL("../../custom_components/wall_panel/www/", import.meta.url);
  const entry = /src="\.\/(assets\/index-[^"]+\.js)"/.exec(readFileSync(new URL("index.html", www), "utf8"))?.[1];
  assert.ok(entry, "index.html names the bundle");
  const code = readFileSync(new URL(entry, www), "utf8");
  onlyRoomWords(code);
  assert.ok(gunzipSync(readFileSync(new URL(`${entry}.gz`, www))).toString("utf8") === code, "the gzip copy is the same page");
  const br = new URL(`${entry}.br`, www);         // built only where Python has the brotli module
  if (existsSync(br)) assert.ok(brotliDecompressSync(readFileSync(br)).toString("utf8") === code, "the brotli copy is the same page");
  const bundles = readdirSync(new URL("assets/", www)).filter((n) => /^index-.*\.js$/.test(n));
  assert.equal(bundles.length, 1, "no earlier bundle is left behind");
});
