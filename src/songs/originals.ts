/** The house setlist. Every note here was written for this game. */
import type { SongScore } from "./score.ts";

/** Eight even pulses per bar on each root. */
const pulse = (roots: string, len = 2, n = 8): string =>
  roots.split(" ").map((r) => [`${r}/${len}`, ...Array<string>(n - 1).fill(r)].join(" ")).join(" | ");

const cycle = (...bars: string[]): string => bars.join(" | ");

// ---------------------------------------------------------------------------
const paperCrowns: SongScore = (() => {
  const riff = cycle(
    "A4/2 C#5 E5 C#5 B4/4 A4", "F#4/2 A4 C#5 A4 B4/4 C#5",
    "D5/2 C#5 A4 F#4 A4/4 B4", "G#4/2 B4 E5 B4 D5/4 B4");
  const verse = cycle(
    "A2p/2> A2p' A2p' A2p> A2p' A2p' A2p> A2p'", "A2p/2> A2p' A2p' A2p> A2p' A2p' E3 G#3_",
    "F#2p/2> F#2p' F#2p' F#2p> F#2p' F#2p' F#2p> F#2p'", "D3p/2> D3p' D3p' D3p> D3p/4 E3p",
    "A2p/2> A2p' A2p' A2p> A2p' A2p' A2p> A2p'", "A2p/2> A2p' A2p' A2p> A2p' A2p' E3 G#3_",
    "F#2p/2> F#2p' F#2p' F#2p> F#2p' F#2p' F#2p> F#2p'", "D3p/2> D3p' D3p> D3p' E4 F#4_ A4 B4");
  const pre = cycle("B2p/6 B2p/2 B2p/4 C#3p", "D3p/6 D3p/2 D3p/4 D3p", "E3p/6 E3p/2 E3p/4 F#3p", "E3p/2 E3p E3p E3p E3p E3p E3p E3p");
  const chorus = cycle(
    "D3p/6 D3p/2 D3p/4 E3p", "A3p/6 A3p/2 A3p/4 E3p", "F#3p/6 F#3p/2 F#3p/4 E3p", "D3p/6 D3p/2 E3p/4 E3p",
    "D3p/6 D3p/2 D3p/4 E3p", "F#3p/6 F#3p/2 E3p/4 C#3p", "D3p/8 E3p/8", "A2p/12 -/4");
  const hook = cycle(
    "F#5/8 E5/4 D5", "C#5/8 E5/4 A4", "C#5/8 B4/4 A4", "B4/12 -/4",
    "F#5/8 E5/4 F#5", "A5/8 E5/4 C#5", "D5/8 E5/8", "A4/12~ -/4");
  const chorusBass = pulse("D2 A1 F#1 D2 D2 F#1 D2 A1");
  const back = cycle("A2p/6 A2p/2' A2p/4 A2p", "A2p/6 A2p/2' A2p/4 A2p", "D3p/6 D3p/2' D3p/4 D3p", "D3p/6 D3p/2' D3p/4 D3p",
    "F#2p/6 F#2p/2' F#2p/4 F#2p", "F#2p/6 F#2p/2' F#2p/4 F#2p", "E2p/6 E2p/2' E2p/4 E2p", "E2p/6 E2p/2' E2p/4 E2p");
  const solo = cycle(
    "E5/3 C#5 A4/4~ -/2 C#5 E5", "F#5/3 E5 C#5/6~ -/2 B4", "A4/2 B4_ D5 F#5_ E5/4 D5/2 B4", "A4/10~ -/2 E5 F#5",
    "A5/3 F#5 C#5/4~ -/2 E5 F#5", "A5/2 F#5_ E5 C#5_ E5/4~ C#5/2 B4", "B4/2 C#5_ E5 F#5_ G#5/4 F#5/2 E5", "B4/6~^2 B4/2 G#4 B4 E5 G#5",
    "A4/1 B4_ C#5_ E5 F#5_ E5_ C#5 B4_ A4 B4_ C#5_ E5 F#5_ A5_ F#5 E5_", "C#5/2 E5_ A5/4~ E5/2 C#5_ A4/4~",
    "D5/1 E5_ F#5_ A5 B5_ A5_ F#5 E5_ D5 E5_ F#5_ A5 B5_ A5_ F#5 D5_", "A5/2 B5_ D6/4~ A5/2 F#5_ D5/4~",
    "C#6/3 B5 A5/2 F#5/3 E5 C#5/2", "A5/3 F#5 E5/2 C#5/3 B4 A4/2",
    "G#4/1 B4_ E5 G#5_ B5 G#5_ E5 B4_ G#4 B4_ E5 G#5_ B5 G#5_ E5 B4_", "E5/2 F#5_ G#5 B5_ A5/8~^2");
  return {
    id: "paper-crowns", title: "Paper Crowns", artist: "The Night Buses", bpm: 150, div: 4,
    blurb: "Garage-pop with its sleeves rolled up. A bright hook, then the floor drops into the chorus.",
    tone: {
      rhythm: { drive: 23, tight: 110, push: 5, cab: "vintage" }, lead: { drive: 25, tight: 130, push: 6, cab: "lead" },
      kit: { room: 0.5, roomDecay: 0.5, snareTune: 1.06, kickTune: 1.05 }, echo: 6, hall: 1.3,
    },
    beats: {
      tick: { H: "X...X...X...X..." },
      main: { K: "x......xx.......", S: "....X.......X...", H: "X.x.X.x.X.x.X.x." },
      push: { K: "x..x....x.x.....", S: "....X.......X...", H: "X.x.X.x.X.x.X.o." },
      in: { K: "x......xx.......", S: "....X.......X...", H: "..x.X.x.X.x.X.x.", C: "x..............." },
      four: { K: "x...x...x...x...", S: "....X.......X...", H: "..o...o...o...o." },
      roll: { K: "x...x...x...x...", S: "x.x.x.x.xxxxXXXX" },
      big: { K: "x..x..x.x.x.....", S: "....X.......X...", R: "X.x.X.x.X.x.X.x." },
      bigin: { K: "x..x..x.x.x.....", S: "....X.......X...", R: "..x.X.x.X.x.X.x.", C: "x..............." },
      fill: { K: "x.......x.......", S: "....X...X.......", H: "X.x.X...........", T: "..........112233" },
      half: { K: "x.........x.....", S: "........X.......", R: "x...x...x...x..." },
      halfin: { K: "x.........x.....", S: "........X.......", R: "....x...x...x...", C: "y..............." },
      stop: { K: "X...............", C: "x..............." },
    },
    sections: [
      { name: "Intro", bars: 4, play: "gtr", gtr: riff, beats: "tick tick tick fill" },
      { name: "Hook", bars: 4, play: "gtr", gtr: riff, bass: pulse("A1 F#1 D2 E1"), beats: "in main main fill" },
      { name: "Verse 1", bars: 8, play: "gtr", gtr: verse, bass: "root", beats: "in main main push main main main fill" },
      { name: "Build 1", bars: 4, play: "gtr", gtr: pre, bass: "root", beats: "four four four roll" },
      { name: "Chorus 1", bars: 8, play: "gtr", gtr: chorus, lead: hook, bass: chorusBass, beats: "bigin big big big big big big fill" },
      { name: "Hook 2", bars: 4, play: "gtr", gtr: riff, bass: pulse("A1 F#1 D2 E1"), beats: "in main main fill" },
      { name: "Verse 2", bars: 8, play: "gtr", gtr: verse, bass: "root", beats: "in main main push main main main fill" },
      { name: "Build 2", bars: 4, play: "gtr", gtr: pre, bass: "root", beats: "four four four roll" },
      { name: "Chorus 2", bars: 8, play: "gtr", gtr: chorus, lead: hook, bass: chorusBass, beats: "bigin big big big big big big fill" },
      {
        name: "Bridge", bars: 8, play: "clean", beats: "halfin half half half half half half roll",
        clean: cycle("F#3/2 C#4 F#4 A4 C#5 A4 F#4 C#4", "D3/2 A3 D4 F#4 A4 F#4 D4 A3", "A2/2 E3 A3 C#4 E4 C#4 A3 E3", "E3/2 B3 E4 G#4 B4 G#4 E4 B3"),
        bass: "F#1/16 | D2 | A1 | E1", pad: "F#m D A E",
      },
      { name: "Solo", bars: 16, play: "lead", lead: solo, gtr: back, bass: pulse("A1 A1 D2 D2 F#1 F#1 E1 E1"), beats: "bigin big big big big big big fill bigin big big big big big big roll" },
      { name: "Chorus 3", bars: 8, play: "gtr", gtr: chorus, lead: hook, bass: chorusBass, beats: "bigin big big big big big big fill" },
      { name: "Chorus 4", bars: 8, play: "gtr", gtr: chorus, lead: hook, bass: chorusBass, pad: "D A F#m D D F#m D,E A", beats: "bigin big big big big big big fill" },
      { name: "Outro", bars: 4, play: "gtr", gtr: cycle("A4/2 C#5 E5 C#5 B4/4 A4", "F#4/2 A4 C#5 A4 B4/4 C#5", "D5/2 C#5 A4 F#4 A4/4 B4", "A2M/16"), bass: `${pulse("A1 F#1 D2")} | A1/16`, beats: "in main fill stop" },
    ],
  };
})();

// ---------------------------------------------------------------------------
const blackIce: SongScore = (() => {
  const riff = cycle(
    "A2p/3 A2p/1' C3p/2 A2p' D3p/4 C3p/2 G2p", "A2p/6 -/2 A2' C3 D3_ E3",
    "A2p/3 A2p/1' C3p/2 A2p' D3p/4 C3p/2 G2p", "E3/2 D3_ C3 D3/1 C3_ A2/4~ G2/2 G#2");
  const verse = cycle(
    "A2p/2 -/4 A2p/2 - G2p A2p/4", "-/4 C3p/2 - D3p C3p A2p/4",
    "A2p/2 -/4 A2p/2 - G2p A2p/4", "A2/2 C3_ D3 D#3_ E3 G3_ E3 D3_");
  const pre = cycle("F2p/6 F2p/2 F2p/4 G2p", "G2p/6 G2p/2 G2p/4 A2p", "F2p/6 F2p/2 F2p/4 G2p", "G2p/4 G2p G#2p G#2p");
  const chorus = cycle(
    "F3p/6 F3p/2' F3p/4 G3p", "A3p/6 A3p/2' A3p/4 G3p", "F3p/6 F3p/2' F3p/4 G3p", "C3p/6 C3p/2' E3p/4 G3p",
    "F3p/6 F3p/2' F3p/4 G3p", "A3p/6 A3p/2' A3p/4 G3p", "F3p/6 F3p/2' G3p/4 G3p", "E3p/4 E3p G3p G#3p");
  const hook = cycle("A4/6 G4/2 A4/4 B4", "C5/8 A4/4 B4", "A4/6 G4/2 A4/4 B4", "G4/8 B4",
    "A4/6 G4/2 A4/4 B4", "C5/8 E5", "A4/6 C5/2 B4/4 D5", "B4/8 G#4");
  const solo = cycle(
    "A4/2 C5_ D5/4~^2 C5/2 A4_ G4 A4", "-/2 E5 G5^2 E5 D5_ C5 A4/4~", "A4/1 C5_ D5 D#5_ E5 D5_ C5 A4_ G4/2 A4 C5/4~", "D5/3 C5 A4/6~ -/2 E5",
    "A5/3 G5 E5/2 D5/3 C5 A4/2", "C5/1 D5_ E5 G5_ A5 G5_ E5 D5_ C5 D5_ E5 D5_ C5/2 A4", "G5/4~^2 E5/2 G5_ E5 D5_ C5 D5", "A4/10~ -/2 A4 C5_",
    "E5/1 G5_ E5 D5_ E5 G5_ E5 D5_ E5 G5_ A5 G5_ E5 D5_ C5 A4_", "C5/2 D5_ E5/4~ D5/2 C5_ A4/4",
    "D5/1 E5_ D5 C5_ D5 E5_ D5 C5_ A4 C5_ D5 E5_ G5 A5_ G5 E5_", "A5/6~^2 G5/2 E5 D5_ C5/4",
    "A5/1 C6_ A5 G5_ A5 C6_ A5 G5_ E5 G5_ E5 D5_ E5 G5_ E5 D5_", "C5/1 E5_ D5 C5_ A4 C5_ A4 G4_ A4/8~",
    "E4/2 G4_ A4 C5_ D5 E5_ G5 A5_", "C6/8~ A5~");
  return {
    id: "black-ice-driver", title: "Black Ice Driver", artist: "Motorcade", bpm: 116, div: 4,
    blurb: "Hard rock built on one riff and a lot of nerve. Leave the gaps empty; that's where the swagger is.",
    tone: {
      rhythm: { drive: 25, tight: 95, push: 6, cab: "vintage" }, lead: { drive: 28, tight: 120, push: 7, cab: "lead" },
      kit: { room: 0.62, roomDecay: 0.62, snareTune: 0.94, kickTune: 0.96 }, echo: 6, hall: 1.2,
    },
    beats: {
      count: { H: "p...p...p...p..." },
      main: { K: "x..x....x.x.....", S: "....X..g.g..X...", H: "X.x.X.x.X.x.X.x." },
      in: { K: "x..x....x.x.....", S: "....X..g.g..X...", H: "..x.X.x.X.x.X.x.", C: "x..............." },
      space: { K: "x.....x...x.....", S: "....X.......X..g", H: "x.x.x.x.x.x.x.xo" },
      floor: { K: "x...x...x...x...", S: "....X.......X...", T: "3.3.3.3.3.3.3.3." },
      rise: { K: "x...x...x...x...", S: "....X...X.X.XXXX", T: "3.3.....3.3....." },
      big: { K: "x.....x.x..x....", S: "....X.......X...", H: "o.o.o.o.o.o.o.o." },
      bigin: { K: "x.....x.x..x....", S: "....X.......X...", H: "..o.o.o.o.o.o.o.", C: "x..............." },
      fill: { K: "x.......x.......", S: "....X..XX.......", H: "X.x.X...........", T: ".........1122333" },
      slow: { K: "x.......x.......", R: "x...x...x...x...", S: "............X..." },
      end: { K: "X...............", C: "y..............." },
    },
    sections: [
      { name: "Riff", bars: 4, play: "gtr", gtr: riff, beats: "count count count fill" },
      { name: "Riff, full band", bars: 4, play: "gtr", gtr: riff, bass: "riff", organ: "Am - Am -", beats: "in main main fill" },
      { name: "Verse 1", bars: 8, play: "gtr", gtr: verse, bass: "riff", beats: "in space space space space space space fill" },
      { name: "Climb 1", bars: 4, play: "gtr", gtr: pre, bass: "root", beats: "floor floor floor rise" },
      { name: "Chorus 1", bars: 8, play: "gtr", gtr: chorus, lead: hook, bass: "root", organ: "F,G Am,G F,G C,E F,G Am,G F,G E", beats: "bigin big big big big big big fill" },
      { name: "Riff 2", bars: 4, play: "gtr", gtr: riff, bass: "riff", beats: "in main main fill" },
      { name: "Verse 2", bars: 8, play: "gtr", gtr: verse, bass: "riff", organ: "Am -", beats: "in space space space space space space fill" },
      { name: "Climb 2", bars: 4, play: "gtr", gtr: pre, bass: "root", beats: "floor floor floor rise" },
      { name: "Chorus 2", bars: 8, play: "gtr", gtr: chorus, lead: hook, bass: "root", organ: "F,G Am,G F,G C,E F,G Am,G F,G E", beats: "bigin big big big big big big fill" },
      { name: "Breakdown", bars: 4, play: "gtr", gtr: cycle("A2p/8 C3p", "D3p/8 C3p/4 G2p", "A2p/16", "E3p/4 D3p C3p G2p"), bass: "riff", organ: "Am,C D,C Am E", beats: "slow slow slow rise" },
      { name: "Solo", bars: 16, play: "lead", lead: solo, gtr: riff, bass: "riff", organ: "Am Am Dm Am", beats: "in main main main main main main fill in main main main main main main rise" },
      { name: "Chorus 3", bars: 8, play: "gtr", gtr: chorus, lead: hook, bass: "root", organ: "F,G Am,G F,G C,E F,G Am,G F,G E", beats: "bigin big big big big big big fill" },
      { name: "Outro", bars: 4, play: "gtr", gtr: cycle("A2p/3 A2p/1' C3p/2 A2p' D3p/4 C3p/2 G2p", "A2p/6 -/2 A2' C3 D3_ E3", "A2p/3 A2p/1' C3p/2 A2p' D3p/4 C3p/2 G2p", "A2p/16"), bass: "riff", organ: "Am - Am Am", beats: "in main fill end" },
    ],
  };
})();

// ---------------------------------------------------------------------------
const cathedral: SongScore = (() => {
  const theme = cycle(
    "E5/4 F#5/2 G5 B5/6 A5/2", "G5/4 F#5/2 E5 G5/8~", "F#5/4 E5/2 D5 A5/6 G5/2", "F#5/8~ D#5/4 F#5",
    "E5/4 F#5/2 G5 B5/6 C6/2", "B5/4 A5/2 G5 E5/8~", "A5/2 G5_ F#5 E5_ C5 E5_ A5 G5_", "F#5/4 D#5 B4/8~");
  const twin = cycle(
    "G5/4 A5/2 B5 D6/6 C6/2", "B5/4 A5/2 G5 B5/8~", "A5/4 G5/2 F#5 C6/6 B5/2", "A5/8~ F#5/4 A5",
    "G5/4 A5/2 B5 D6/6 E6/2", "D6/4 C6/2 B5 G5/8~", "C6/2 B5_ A5 G5_ E5 G5_ C6 B5_", "A5/4 F#5 D#5/8~");
  const under = cycle(
    "E3p/6 E3p/2' E3p/4 E3p", "C3p/6 C3p/2' C3p/4 C3p", "D3p/6 D3p/2' D3p/4 D3p", "B2p/6 B2p/2' B2p/4 B2p",
    "E3p/6 E3p/2' E3p/4 E3p", "C3p/6 C3p/2' C3p/4 C3p", "A2p/6 A2p/2' A2p/4 A2p", "B2p/6 B2p/2' B2p/4 B2p");
  const gallop = cycle(
    "E2/2' E2/1' E2' E2/2' E2/1' E2' G2p/4 F#2p", "E2/2' E2/1' E2' E2/2' E2/1' E2' A2p/4 A#2p",
    "E2/2' E2/1' E2' E2/2' E2/1' E2' G2p/4 F#2p", "C3p/4 B2p A#2p B2p");
  const verse = cycle(
    "E2/1' E2' E2' E2' E2' E2' B2/2 E2/1' E2' E2' E2' C3/2 B2", "E2/1' E2' E2' E2' E2' E2' G2/2 E2/1' E2' E2' E2' A2/2 G2",
    "E2/1' E2' E2' E2' E2' E2' B2/2 E2/1' E2' E2' E2' C3/2 B2", "F2p/4 E2p/2' E2p' F2p/4 G2p");
  const pre = cycle("C3p/6 C3p/2' D3p/6 D3p/2'", "E3p/6 E3p/2' D3p/4 B2p", "C3p/6 C3p/2' D3p/6 D3p/2'", "B2p/2 B2p B2p B2p B2p B2p B2p B2p");
  const chorus = cycle(
    "E3p/8 E3p/4 D3p", "C3p/8 C3p/4 D3p", "G3p/8 G3p/4 F#3p", "D3p/8 D#3p",
    "E3p/8 E3p/4 D3p", "C3p/8 C3p/4 B2p", "A2p/8 A2p/4 C3p", "B2p/8 B2p");
  const hook = cycle(
    "B5/8 G5/4 A5", "G5/8 E5/4 F#5", "D5/8 G5/4 A5", "F#5/8 F#5",
    "B5/8 G5/4 A5", "G5/8 E5/4 D5", "C5/8 E5/4 A5", "F#5/8 D#5");
  const solo = cycle(
    "E5/1 G5_ B5 G5_ E5 G5_ B5 G5_ E5 G5_ B5 G5_ E5 D5_ B4 D5_", "E5/2 B4 G4 B4 E5/4~ G5",
    "E5/1 G5_ C6 G5_ E5 G5_ C6 G5_ E5 G5_ C6 G5_ E5 C5_ G4 C5_", "E5/2 C5 G4 C5 E5/4~ G5",
    "F#5/1 A5_ D6 A5_ F#5 A5_ D6 A5_ F#5 A5_ D6 A5_ F#5 D5_ A4 D5_", "F#5/2 D5 A4 D5 F#5/4~ A5",
    "B5/1 A5_ F#5 D#5_ B5 A5_ F#5 D#5_ C6 A5_ F#5 D#5_ C6 A5_ F#5 D#5_", "D#5/2 F#5 A5 B5 F#5/8~",
    "E6/1 D#6_ B5 C6_ B5 A5_ G5 F#5_ G5 F#5_ E5 D#5_ E5 B4_ C5 B4_", "A4/1 C5_ E5 A5_ E5 C5_ A4 C5_ E5 A5_ C6 A5_ E5 C5_ A4 B4_",
    "D5/1 F#5_ A5 D6_ A5 F#5_ D5 F#5_ A5 D6_ F#5 A5_ D6 A5_ F#5 D5_", "B4/1 D5_ G5 B5_ G5 D5_ B4 D5_ G5 B5_ D6 B5_ G5 D5_ B4 A4_",
    "C5/2 E5 G5 C6 B5/4~ G5", "A5/2 C6 B5 A5 G5/4~ E5",
    "D#5/1 E5_ F#5 G5_ A5 G5_ F#5 E5_ D#5 E5_ F#5 G5_ A5 B5_ C6 D#6_", "E6/16~");
  const chug = pulse("E2p' E2p' C3p' C3p' D3p' D3p' B2p' B2p' E2p' A2p' D3p' G2p' C3p' A2p' B2p' E2p'").replaceAll("'/2", "/2'");
  return {
    id: "cathedral-of-rust", title: "Cathedral of Rust", artist: "Iron Meridian", bpm: 184, div: 4,
    blurb: "Twin guitars, galloping lows and a solo that does not wait for you.",
    tone: {
      rhythm: { drive: 34, tight: 150, push: 8, cab: "modern" }, lead: { drive: 32, tight: 150, push: 8, cab: "lead" },
      kit: { room: 0.42, roomDecay: 0.45, snareTune: 1.0, kickTune: 1.02 }, echo: 6, hall: 1.6,
    },
    beats: {
      theme: { K: "x.....x.x.......", S: "....X.......X...", R: "X.x.X.x.X.x.X.x." },
      themein: { K: "x.....x.x.......", S: "....X.......X...", R: "..x.X.x.X.x.X.x.", C: "x..............." },
      gallop: { K: "x.xxx.xxx.xxx.xx", S: "....X.......X...", H: "X...X...X...X..." },
      gallin: { K: "x.xxx.xxx.xxx.xx", S: "....X.......X...", C: "x...............", H: "....X...X...X..." },
      thrash: { K: "x...x...x...x...", S: "..X...X...X...X.", H: "X.x.X.x.X.x.X.x." },
      thrin: { K: "x...x...x...x...", S: "..X...X...X...X.", H: "..x.X.x.X.x.X.x.", C: "y..............." },
      double: { K: "xxxxxxxxxxxxxxxx", S: "....X.......X...", R: "b...b...b...b..." },
      dblin: { K: "xxxxxxxxxxxxxxxx", S: "....X.......X...", R: "....b...b...b...", C: "x..............." },
      half: { K: "x.....x...x.....", S: "........X.......", R: "b...b...b...b..." },
      halfin: { K: "x.....x...x.....", S: "........X.......", R: "....b...b...b...", C: "x.......y......." },
      chug: { K: "x..x..x.x..x..x.", S: "........X.......", C: "y...............", H: "....o...o...o..." },
      fill: { K: "x.x.x.x.x.x.x.x.", S: "XX..XX..........", T: "..11..11112233.3" },
      roll: { K: "xxxxxxxxxxxxxxxx", S: "x.x.x.x.XXXXXXXX" },
      end: { K: "X...............", C: "x..............." },
    },
    sections: [
      { name: "Twin leads", bars: 8, play: "lead", lead: theme, harmony: twin, gtr: under, bass: "root", beats: "themein theme theme theme themein theme theme fill" },
      { name: "Gallop", bars: 8, play: "gtr", gtr: gallop, bass: "riff", beats: "gallin gallop gallop fill gallin gallop gallop fill" },
      { name: "Verse 1", bars: 8, play: "gtr", gtr: verse, bass: "riff", beats: "thrin thrash thrash thrash thrash thrash thrash fill" },
      { name: "Ascent 1", bars: 4, play: "gtr", gtr: pre, bass: "root", beats: "dblin double double roll" },
      { name: "Chorus 1", bars: 8, play: "gtr", gtr: chorus, lead: hook, bass: "root", pad: "Em C G D Em C Am B", beats: "halfin half half half halfin half half fill" },
      { name: "Gallop 2", bars: 4, play: "gtr", gtr: gallop, bass: "riff", beats: "gallin gallop gallop fill" },
      { name: "Verse 2", bars: 8, play: "gtr", gtr: verse, bass: "riff", beats: "thrin thrash thrash thrash thrash thrash thrash fill" },
      { name: "Ascent 2", bars: 4, play: "gtr", gtr: pre, bass: "root", beats: "dblin double double roll" },
      { name: "Chorus 2", bars: 8, play: "gtr", gtr: chorus, lead: hook, bass: "root", pad: "Em C G D Em C Am B", beats: "halfin half half half halfin half half fill" },
      {
        name: "Breakdown", bars: 8, play: "gtr", bass: "riff", beats: "chug chug chug chug chug chug chug roll",
        gtr: cycle("E2p/3' E2p' E2p/2' E2p/3' E2p' F2p/2", "E2p/3' E2p' E2p/2' A#2p/4 A2p", "E2p/3' E2p' E2p/2' E2p/3' E2p' F2p/2", "G2p/4 F#2p F2p E2p"),
      },
      { name: "Solo", bars: 16, play: "lead", lead: solo, gtr: chug, bass: "root", beats: "dblin double double double dblin double double fill dblin double double double dblin double double roll" },
      { name: "Twin leads 2", bars: 8, play: "lead", lead: theme, harmony: twin, gtr: under, bass: "root", beats: "themein theme theme theme themein theme theme fill" },
      { name: "Chorus 3", bars: 8, play: "gtr", gtr: chorus, lead: hook, bass: "root", pad: "Em C G D Em C Am B", beats: "halfin half half half halfin half half fill" },
      { name: "Last gallop", bars: 4, play: "gtr", gtr: cycle("E2/2' E2/1' E2' E2/2' E2/1' E2' G2p/4 F#2p", "E2/2' E2/1' E2' E2/2' E2/1' E2' A2p/4 A#2p", "C3p/4 B2p A#2p B2p", "E2p/16"), bass: "riff", beats: "gallin gallop fill end" },
    ],
  };
})();

// ---------------------------------------------------------------------------
const slowBurn: SongScore = (() => {
  const arp = cycle(
    "B2/2 F#3 B3 D4 F#4 D4 B3 D4 F#4 D4 B3 F#3", "G2/2 D3 B3 D4 G4 D4 B3 D4 G4 D4 B3 D3",
    "D3/2 A3 D4 F#4 A4 F#4 D4 F#4 A4 F#4 D4 A3", "A2/2 E3 A3 C#4 E4 C#4 A3 C#4 E4 C#4 A3 E3");
  const arp2 = cycle(
    arp,
    "B2/2 F#3 B3 D4 F#4 D4 B3 D4 F#4 D4 B3 F#3", "G2/2 D3 B3 D4 G4 D4 B3 D4 G4 D4 B3 D3",
    "E3/2 B3 E4 G4 B4 G4 E4 G4 B4 G4 E4 B3", "F#2/2 C#3 F#3 A#3 C#4 A#3 F#3 A#3 C#4 A#3 F#3 C#3");
  const melody = cycle(
    "F#4/6 B4/4 C#5/2 D5/6 C#5/4 B4/2", "D5/4 C#5/2_ B4/12~ A4/4 B4/2", "F#4/6 A4/4 B4/2 A4/6 F#4/4 E4/2", "E4/12~ -/4 E4/2 F#4/4 A4/2",
    "F#4/6 B4/4 C#5/2 D5/6 E5/4 F#5/2", "G5/6 F#5/4 D5/2_ B4/10~ D5/2", "E5/6 D5/4 B4/2_ G4/6 B4/4 E5/2", "C#5/12~ A#4/6 C#5");
  const chorus = cycle(
    "G2p/6 G2p/4 G2p/2 G2p/6 A2p", "A2p/6 A2p/4 A2p/2 A2p/6 A2p", "B2p/6 B2p/4 B2p/2 B2p/6 A2p", "B2p/18 -/6",
    "G2p/6 G2p/4 G2p/2 G2p/6 A2p", "A2p/6 A2p/4 A2p/2 A2p/6 A2p", "D3p/6 D3p/4 D3p/2 D3p/6 C#3p", "F#2p/12 F#2p");
  const hook = cycle(
    "B4/12 D5/6 E5", "C#5/18~ A4/6", "D5/12 F#5/6 E5", "D5/18~ -/6", "B4/12 D5/6 E5", "E5/12 C#5/6 E5", "F#5/12 A5/6 F#5", "C#5/12 A#4");
  const solo = cycle(
    "E5/8~^2 D5/2 B4_ A4 B4/4 D5/2 E5 F#5", "G5/6 F#5/2_ D5 B4/8~ D5/2 B4_ A4", "A4/2 B4_ D5 F#5/6~ E5/2 D5_ B4 A4/4 B4/2", "C#5/12~ -/4 E5/2 F#5_ A5/4",
    "B5/6 A5/2_ F#5 E5_ F#5 D5 B4_ D5 E5_ F#5", "D5/1 E5_ F#5 G5_ F#5 E5_ D5 E5_ F#5 G5_ A5 B5_ A5/6~ G5/4 F#5/2",
    "G5/1 F#5_ E5 D5_ B4 D5_ G5 F#5_ E5 D5_ B4 D5_ E5/8~ G5/4", "F#5/6 E5/2 C#5/4 A#4/6~ C#5/4 F#5/2",
    "B5/2 G5_ D5 B5 G5_ D5 B5 G5_ D5 B5 A5_ G5", "C#6/2 A5_ E5 C#6 A5_ E5 C#6 A5_ E5 C#6 B5_ A5",
    "B5/1 D6_ B5 A5_ F#5 A5_ F#5 E5_ D5 E5_ D5 B4_ A4 B4_ D5 E5_ F#5 E5_ F#5 A5_ B5 A5_ B5 D6_", "D6/6 B5/18~");
  const under = cycle(
    "B2p/12 B2p", "G2p/12 G2p", "D3p/12 D3p", "A2p/12 A2p", "B2p/12 B2p", "G2p/12 G2p", "E2p/12 E2p", "F#2p/12 F#2p",
    "G2p/6 G2p G2p G2p", "A2p/6 A2p A2p A2p", "B2p/6 B2p B2p B2p", "B2p/24");
  const cb = "G1/6 G1/4 G1/2 G1/6 A1 | A1/6 A1/4 A1/2 A1/6 A1 | B1/6 B1/4 B1/2 B1/6 A1 | B1/18 A1/6 | G1/6 G1/4 G1/2 G1/6 A1 | A1/6 A1/4 A1/2 A1/6 A1 | D2/6 D2/4 D2/2 D2/6 C#2 | F#1/12 F#1";
  return {
    id: "slow-burn-avenue", title: "Slow Burn Avenue", artist: "Velvet Static", bpm: 66, div: 6,
    blurb: "A slow twelve-eight ache with a solo to close your eyes to. Hold every note for all it's worth.",
    tone: {
      rhythm: { drive: 24, tight: 85, push: 4, cab: "vintage" }, lead: { drive: 27, tight: 110, push: 7, cab: "lead" },
      kit: { room: 0.75, roomDecay: 0.95, snareTune: 0.9, kickTune: 0.94 }, echo: 6, hall: 2.4,
    },
    beats: {
      brush: { K: "x...........x.........x.", S: "......x...........x.....", H: "x.x.x.x.x.x.x.x.x.x.x.x." },
      main: { K: "x.........x.x...........", S: "......X...........X.....", R: "X.x.x.X.x.x.X.x.x.X.x.x." },
      in: { K: "x.........x.x...........", S: "......X...........X.....", R: "..x.x.X.x.x.X.x.x.X.x.x.", C: "x......................." },
      wait: { H: "p.....p.....p.....p....." },
      fill: { K: "x...........x...........", S: "......X.....X.X.........", R: "X.x.x...................", T: "................1.1.2233" },
      end: { K: "X.......................", C: "x......................." },
    },
    sections: [
      { name: "Intro", bars: 4, play: "clean", clean: arp, pad: "Bm G D A", beats: "wait wait wait wait" },
      { name: "Verse", bars: 8, play: "lead", lead: melody, clean: arp2, pad: "Bm G D A Bm G Em F#", bass: "B1/12 B1/10 A1/2 | G1/12 G1 | D2/12 D2/10 C#2/2 | A1/12 A1 | B1/12 B1/10 A1/2 | G1/12 G1 | E1/12 E1 | F#1/12 F#1", beats: "brush brush brush brush brush brush brush fill" },
      { name: "Chorus 1", bars: 8, play: "gtr", gtr: chorus, lead: hook, bass: cb, organ: "G,A A Bm Bm G,A A D F#", beats: "in main main main in main main fill" },
      { name: "Turnaround", bars: 2, play: "clean", clean: "B2/2 F#3 B3 D4 F#4 D4 B3 D4 F#4 D4 B3 F#3 | G2/2 D3 B3 D4 G4 D4 A2 E3 C#4 E4 C#4 A3", pad: "Bm G,A", bass: "B1/24 | G1/12 A1", beats: "brush fill" },
      { name: "Solo", bars: 12, play: "lead", lead: solo, gtr: under, bass: "B1/12 B1 | G1/12 G1 | D2/12 D2 | A1/12 A1 | B1/12 B1 | G1/12 G1 | E1/12 E1 | F#1/12 F#1 | G1/6 G1 G1 G1 | A1/6 A1 A1 A1 | B1/6 B1 B1 B1 | B1/24", organ: "Bm G D A Bm G Em F# G A Bm Bm", beats: "in main main main in main main main in main main fill" },
      { name: "Chorus 2", bars: 8, play: "gtr", gtr: chorus, lead: hook, bass: cb, organ: "G,A A Bm Bm G,A A D F#", beats: "in main main main in main main fill" },
      { name: "Outro", bars: 3, play: "clean", clean: "B2/2 F#3 B3 D4 F#4 D4 B3 D4 F#4 D4 B3 F#3 | G2/2 D3 B3 D4 G4 D4 A2 E3 C#4 E4 C#4 A3 | B2m/24", pad: "Bm G,A Bm", bass: "B1/24 | G1/12 A1 | B1/24", beats: "brush brush end" },
    ],
  };
})();

// ---------------------------------------------------------------------------
const signalFires: SongScore = (() => {
  const octaves = cycle("D4o/4 D4o/2 F4o E4o/4 C4o", "D4o/6 C4o/2 A#3o/8", "A3o/4 A3o/2 C4o D4o/4 F4o", "E4o/8 C4o");
  const verse = cycle(
    "D3/2' D3' D3' A3 D3' D3' F3 E3_", "A#2/2' A#2' A#2' F3 A#2' A#2' D3 C3_",
    "F2/2' F2' F2' C3 F2' F2' A2 C3_", "C3/2' C3' C3' G3 C3' C3' E3 D3_");
  const build = cycle("D3p/4 D3p D3p D3p", "A#2p/4 A#2p A#2p A#2p", "F3p/2 F3p F3p F3p F3p F3p F3p F3p", "C3p/2 C3p C3p C3p C3/1 C3 C3 C3 C3 C3 C3 C3");
  const chorus = cycle("D3p/3 D3p D3p/2 D3p/4 F3p", "A#2p/3 A#2p A#2p/2 A#2p/4 C3p", "F3p/3 F3p F3p/2 F3p/4 G3p", "C3p/3 C3p C3p/2 C3p/4 E3p");
  const hook = cycle("A5/3 F5 D5/2 E5/4 F5", "D5/3 F5 A#5/2 A5/8~", "C6/3 A5 F5/2 G5/4 A5", "G5/3 E5 C5/2 E5/8~");
  const arp = cycle(
    "D4/1 A4 D5 F5 D5 A4 D4 A4 D5 F5 D5 A4 D4 A4 D5 A4", "D4/1 A#4 D5 F5 D5 A#4 D4 A#4 D5 F5 D5 A#4 D4 A#4 D5 A#4",
    "C4/1 A4 C5 F5 C5 A4 C4 A4 C5 F5 C5 A4 C4 A4 C5 A4", "C4/1 G4 C5 E5 C5 G4 C4 G4 C5 E5 C5 G4 C4 G4 C5 G4");
  const drop = cycle("D3p/3 F3p D3p/2 C3p/3 D3p A2p/2", "A#2p/3 D3p A#2p/2 C3p/3 A#2p F2p/2", "F3p/3 A3p F3p/2 G3p/3 F3p C3p/2", "C3p/3 E3p C3p/2 D3p/3 E3p G3p/2");
  const roots = pulse("D2 A#1 F1 C2");
  return {
    id: "signal-fires", title: "Signal Fires", artist: "Halogen Youth", bpm: 128, div: 4,
    blurb: "Festival-sized electronic rock. Four on the floor, octaves over the top, hands in the air.",
    tone: {
      rhythm: { drive: 29, tight: 130, push: 6, cab: "modern" }, lead: { drive: 27, tight: 140, push: 6, cab: "lead" },
      kit: { room: 0.35, roomDecay: 0.4, snareTune: 1.1, kickTune: 1.08 }, echo: 6, hall: 1.9,
    },
    beats: {
      hats: { H: "x.x.x.x.x.x.x.x." },
      four: { K: "X...X...X...X...", H: "..o...o...o...o.", P: "....x.......x..." },
      fourin: { K: "X...X...X...X...", H: "..o...o...o...o.", P: "....x.......x...", C: "x..............." },
      live: { K: "X...X...X...X.x.", S: "....X.......X...", H: "x.o.x.o.x.o.x.o." },
      livein: { K: "X...X...X...X.x.", S: "....X.......X...", H: "..o.x.o.x.o.x.o.", C: "x..............." },
      rise1: { K: "X...X...X...X...", S: "....x.......x..." },
      rise2: { K: "X.X.X.X.X.X.X.X.", S: "x.x.x.x.x.x.x.x." },
      rise3: { S: "x.x.x.x.XXXXXXXX", K: "X.X.X.X........." },
      break: { K: "x...............", C: "y..............." },
      kick: { K: "X...X...X...X..." },
      half: { K: "X.....X...X.....", S: "........X.......", H: "x.x.x.x.x.x.x.x.", C: "y..............." },
      end: { K: "X...............", C: "x..............." },
    },
    sections: [
      { name: "Intro", bars: 8, play: "gtr", gtr: octaves, arp, pad: "Dm Bb F C", beats: "hats hats hats hats kick kick kick rise3" },
      { name: "Verse 1", bars: 8, play: "gtr", gtr: verse, bass: roots, arp, beats: "fourin four four four four four four rise1" },
      { name: "Build 1", bars: 4, play: "gtr", gtr: build, pad: "Dm Bb F C", beats: "rise1 rise1 rise2 rise3" },
      { name: "Chorus 1", bars: 8, play: "gtr", gtr: chorus, lead: hook, bass: roots, pad: "Dm Bb F C", beats: "livein live live live livein live live rise1" },
      { name: "Verse 2", bars: 8, play: "gtr", gtr: verse, bass: roots, arp, beats: "fourin four four four four four four rise1" },
      { name: "Build 2", bars: 4, play: "gtr", gtr: build, pad: "Dm Bb F C", beats: "rise1 rise1 rise2 rise3" },
      { name: "Chorus 2", bars: 8, play: "gtr", gtr: chorus, lead: hook, bass: roots, pad: "Dm Bb F C", beats: "livein live live live livein live live live" },
      {
        name: "Afterglow", bars: 8, play: "clean", pad: "Dm Bb F C", beats: "break . . . . . kick rise3",
        clean: cycle("D3/2 A3 D4 F4 A4 F4 D4 A3", "A#2/2 F3 A#3 D4 F4 D4 A#3 F3", "F3/2 C4 F4 A4 C5 A4 F4 C4", "C3/2 G3 C4 E4 G4 E4 C4 G3"),
      },
      { name: "Drop", bars: 8, play: "gtr", gtr: drop, bass: "riff", arp, beats: "half half half half half half half rise3" },
      { name: "Chorus 3", bars: 8, play: "lead", lead: hook, gtr: chorus, bass: roots, pad: "Dm Bb F C", beats: "livein live live live livein live live live" },
      { name: "Chorus 4", bars: 8, play: "gtr", gtr: chorus, lead: hook, bass: roots, arp, pad: "Dm Bb F C", beats: "livein live live live livein live live rise3" },
      { name: "Outro", bars: 1, play: "gtr", gtr: "D3p/16", bass: "D2/16", pad: "Dm", beats: "end" },
    ],
  };
})();

export const ORIGINALS: readonly SongScore[] = [paperCrowns, blackIce, signalFires, slowBurn, cathedral];
