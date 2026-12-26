import test from "node:test";
import assert from "node:assert/strict";
import { importId, matchFiles, parseName } from "../../src/library/names.ts";
import { CATALOG, HOUSE_PRINTS, printFor } from "../../src/library/catalog.ts";
import { matches, pair } from "../../src/library/library.ts";
import { parseSettings, settings, DEFAULTS } from "../../src/app/settings.ts";
import { contrast, palette } from "../../src/ui/tint.ts";
import { ORIGINALS } from "../../src/songs/originals.ts";
import { DIFFICULTIES } from "../../src/chart/types.ts";
import { arrangeAll } from "../../src/chart/arrange.ts";
import { between, forThumbs } from "../../src/chart/fit.ts";
import { fretCount } from "../../src/chart/types.ts";
import { scoreToMap } from "../../src/songs/score.ts";
import { SOUND_CHECK, findScore, lessonChart, lessonWords } from "../../src/songs/lesson.ts";

test("files find their song whatever they are called", () => {
  const { found, extra } = matchFiles([
    "Deep Purple - Smoke on the Water (Remastered 2012).mp3", "guns n roses sweet child o mine.m4a", "Queen_ Killer Queen [Official Video].flac",
    "My Band - Demo 3.wav", "Linkin Park - Numb.mp3", "notes.mp3",
  ], CATALOG);
  assert.equal(found.get("smoke-on-the-water"), "Deep Purple - Smoke on the Water (Remastered 2012).mp3");
  assert.equal(found.get("sweet-child-o-mine"), "guns n roses sweet child o mine.m4a");
  assert.equal(found.get("killer-queen"), "Queen_ Killer Queen [Official Video].flac");
  assert.equal(found.get("lp-numb"), "Linkin Park - Numb.mp3");
  assert.deepEqual(extra.map((s) => [s.artist, s.title]), [["My Band", "Demo 3"], ["From your files", "notes"]]);
  assert.equal(new Set(found.values()).size, found.size, "no file is used twice");
});

test("names are read as artist and title", () => {
  assert.deepEqual(parseName("AC-DC - Back in Black.mp3"), { artist: "AC-DC", title: "Back in Black" });
  assert.deepEqual(parseName("Untitled.mp3"), { artist: "", title: "Untitled" });
});

test("imported songs keep the key the first version stored them under", () => {
  assert.equal(importId("My Band - Demo 3.wav"), "imp:my band demo 3 wav");
});

test("names in any script keep their own song", () => {
  const files = ["Кино - Группа крови.mp3", "Земфира - Искала.mp3", "Кино - Звезда.mp3", "夜来香.mp3", "夜来香ライブ.mp3", "!!!.mp3", "???.mp3", "١٢.mp3"];
  const { found, extra } = matchFiles(files, CATALOG);
  assert.deepEqual(extra.map((s) => found.get(s.id)), files);
  assert.deepEqual(extra.map((s) => s.title), files.map((f) => parseName(f).title));
  assert.equal(importId("Ёлка.mp3"), importId("Ёлка.mp3".normalize("NFD")), "however the accents were written");
  assert.equal(importId("Beyoncé - Déjà Vu.mp3"), "imp:beyonce de ja vu mp3", "Latin names keep the key they had");
});

test("the same name twice is one song, with its own sound", () => {
  const { found, extra } = matchFiles(["My Band - Demo 3.wav", "my band, demo 3.wav"], CATALOG);
  assert.equal(extra.length, 1);
  assert.equal(extra[0].title, "Demo 3");
  assert.equal(found.get(extra[0].id), "My Band - Demo 3.wav");
});

test("search reads every script", () => {
  const s = { id: "x", title: "Группа Крови", artist: "Кино", group: "g", heat: 1, print: printFor("x") };
  assert.ok(matches(s, "группа"));
  assert.ok(!matches(s, "звезда"));
  assert.ok(matches({ ...s, title: "夜来香" }, "来香"));
  assert.ok(matches({ ...s, artist: "!!!" }, "!!"));
  assert.ok(!matches(s, "!!"));
});

test("search ignores accents, case and order", () => {
  const s = { id: "x", title: "Déjà Vu", artist: "Beyoncé", group: "g", heat: 1, print: printFor("x") };
  assert.ok(matches(s, "beyonce deja"));
  assert.ok(matches(s, "VU"));
  assert.ok(!matches(s, "queen"));
});

test("settings from the first version carry over", () => {
  const s = parseSettings(JSON.stringify({ masterVolume: 0.4, noteTravelSec: 1.6, colorblind: true, screenShake: false, audioOffsetMs: 90, libraryHost: { baseUrl: "https://a.example", token: "t" }, bindings: { frets: ["KeyQ", "KeyW", "KeyE", "KeyR", "KeyT"], overdrive: "KeyB" } }));
  assert.equal(s.volume, 0.4);
  assert.equal(s.travel, 1.6);
  assert.equal(s.shapes, true);
  assert.equal(s.shake, false);
  assert.equal(s.audioMs, 0);
  assert.deepEqual(s.host, { baseUrl: "https://a.example", token: "t" });
  assert.deepEqual(s.bindings.frets, ["KeyQ", "KeyW", "KeyE", "KeyR", "KeyT"]);
  assert.equal(s.bindings.star, "KeyB");
});

test("the key for bending never takes a key that already has a job", () => {
  for (const taken of [["ShiftLeft", "KeyS", "KeyD", "KeyF", "KeyG"], ["ShiftLeft", "ShiftRight", "KeyZ", "KeyX", "KeyC"]]) {
    const b = parseSettings(JSON.stringify({ bindings: { frets: taken, strumDown: "KeyV", strumUp: "KeyB", overdrive: "KeyN", pause: "KeyM" } })).bindings;
    assert.deepEqual(b.frets, taken);
    assert.ok(b.whammy && ![...taken, "KeyV", "KeyB", "KeyN", "KeyM"].includes(b.whammy), b.whammy);
  }
  assert.equal(parseSettings(null).bindings.whammy, "ShiftLeft");
});

test("pause is never on a key that already has a job", () => {
  const pause = (b: object) => parseSettings(JSON.stringify({ bindings: b })).bindings.pause;
  assert.equal(pause({ pause: "KeyP" }), "KeyP");
  assert.equal(pause({ pause: "KeyP", overdrive: "KeyP" }), "Escape");
  assert.equal(pause({ pause: "KeyS" }), "Escape");
});

test("damaged settings fall back quietly", () => {
  for (const raw of [null, "", "{", "null", "7", "[]", '{"volume":"loud","travel":99,"difficulty":"insane","bindings":{"frets":["A"]},"host":{"baseUrl":3}}']) {
    const s = parseSettings(raw);
    assert.equal(s.difficulty, DEFAULTS.difficulty);
    assert.equal(s.bindings.frets.length, 5);
    assert.ok(s.travel <= 2.2 && s.volume <= 1 && s.host === null);
  }
});

test("pairing takes a link or a bare code, and nothing else", () => {
  const code = `${encodeURIComponent("https://host.example/")}~${encodeURIComponent("s3cret-_token")}`;
  for (const text of [`https://app.example/#connect=${code}`, code, `  ${code}\n`]) {
    settings.host = null;
    assert.ok(pair(text), text);
    assert.deepEqual(settings.host, { baseUrl: "https://host.example", token: "s3cret-_token" });
  }
  settings.host = null;
  for (const text of ["", "hello", "javascript%3Aalert(1)~x", "https://host.example", "~", `${encodeURIComponent("ftp://x")}~t`, "%E0%A4%A~t"]) assert.equal(pair(text), false, text);
  assert.equal(settings.host, null);
});

test("every poster gives a page that can be read", () => {
  const prints = [...CATALOG.map((s) => s.print), ...Object.values(HOUSE_PRINTS).map((h) => h.print), ...Array.from({ length: 200 }, (_, i) => printFor(`imp:${i}`))];
  for (const p of prints) {
    const c = palette(p);
    assert.ok(contrast(c.paper, c.deep) >= 6.9, `${p.inks} on ${p.paper}: ${contrast(c.paper, c.deep)}`);
    assert.ok(contrast(c.accent, c.deep) >= 3, `${c.accent} on ${c.deep}`);
    assert.ok(contrast(c.ink, c.paper) >= 4.5);
  }
});

test("thumbs never get more than two frets, and practice keeps to its part", () => {
  for (const o of ORIGINALS) {
    const map = scoreToMap(o), all = arrangeAll(map);
    for (const d of DIFFICULTIES) {
      const c = all[d], t = forThumbs(c);
      assert.equal(t.notes.length, c.notes.length);
      t.notes.forEach((n, i) => { assert.ok(fretCount(n.frets) <= 2); assert.equal(n.frets & c.notes[i].frets, n.frets); });
      const { t: from } = map.sections[2], to = map.sections[3].t, part = between(c, from, to);
      assert.ok(part.notes.every((n) => n.t >= from - 0.03 && n.t + n.len <= to + 0.001));
    }
  }
});

test("the sound check teaches one thing at a time", () => {
  assert.equal(findScore("sound-check"), SOUND_CHECK);
  const map = scoreToMap(SOUND_CHECK), c = lessonChart(map), at = (n: string) => map.sections.find((s) => s.name === n)!.t;
  const during = (a: string, b: string) => c.notes.filter((n) => n.t >= at(a) - 0.01 && n.t < at(b) - 0.01);
  assert.ok(map.duration < 80);
  assert.ok(during("Green", "Red").every((n) => n.frets === 1 && !n.len));
  assert.ok(during("Red", "Yellow").every((n) => n.frets <= 2));
  assert.ok(during("Yellow", "Long notes").some((n) => n.frets === 4));
  assert.ok(during("Long notes", "Chords").every((n) => n.len > 0.5));
  assert.ok(during("Chords", "Star notes").every((n) => fretCount(n.frets) === 2));
  assert.ok(during("Star notes", "Victory lap").every((n) => n.phrase >= 0));
  assert.equal(c.phrases.length, 2, "enough to charge star power once");
  for (const how of ["tap", "strum", "touch"] as const) { const w = lessonWords(map, how, ["A", "S", "D"], "↓"); assert.ok(w.every((x, i) => !i || x.t > w[i - 1].t)); }
});
