import { audio, type AudioOut, env, filter, midi, noiseSrc, osc } from "./audio";
import { scratch } from "./sfx";

/**
 * The soundtrack: original songs, written for Owambe and played live by a band made of
 * oscillators. Nothing to download, nothing to license. "DJ Jollof" mixes between them as the
 * game moves on: a filter sweep and an echo out, a scratch in, a rewind when the room goes wild.
 *
 * Songs (lead sheets in `.kiro/specs/owambe-party/music.md`):
 * - "Lagos Sunset": highlife, 96 BPM, G major. Lobby and the vote.
 * - "Spray Am": afrobeats, 104 BPM, A minor. The party.
 * - "Chairman": amapiano, 112 BPM, F♯ minor. The last 10 seconds.
 * - "Odogwu": the results, a fanfare into the "Spray Am" hook.
 */
export type Cue = "off" | "lobby" | "party" | "countdown" | "vote" | "results";
type Chord = [root: number, quality: "maj" | "min" | "min7" | "maj7"];

interface Song {
  title: string;
  bpm: number;
  swing: number;
  level: number;
  /** One chord per bar, cycling. */
  chords: Chord[];
  /** Sections in order: [name, bars]. After the last, it loops from `loopFrom`. */
  form: [string, number][];
  loopFrom: number;
  play(b: Band, p: Pos): void;
}

/** Where the song is: the 16th in the bar, the bar in the song and in its section, and the chord. */
interface Pos {
  s: number;
  bar: number;
  sec: string;
  secBar: number;
  t: number;
  chord: number[];
  root: number;
}

/** A melody: [16th within the phrase, midi note, length in 16ths]. */
type Phrase = [number, number, number][];

/** One hit per instrument, scheduled at audio time `t`. */
class Band {
  constructor(private a: AudioOut, private out: AudioNode) {}
  private get ctx() {
    return this.a.ctx!;
  }
  sixteenth = 0.15;

  kick(t: number, v = 1) {
    const o = osc(this.ctx, "sine", 150, t, 0.4, env(this.ctx, this.out, t, 0.9 * v, 0.002, 0.32));
    o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
  }

  rim(t: number, v = 1) {
    const g = env(this.ctx, this.out, t, 0.32 * v, 0.001, 0.09);
    noiseSrc(this.a, t, 0.12, filter(this.ctx, "bandpass", 1800, 1.4, g));
    osc(this.ctx, "triangle", 820, t, 0.05, env(this.ctx, this.out, t, 0.12 * v, 0.001, 0.04));
  }

  clap(t: number, v = 1) {
    for (const d of [0, 0.011, 0.023]) {
      noiseSrc(this.a, t + d, 0.06, filter(this.ctx, "bandpass", 1500, 0.9, env(this.ctx, this.out, t + d, 0.22 * v, 0.001, d === 0.023 ? 0.12 : 0.02)));
    }
  }

  hat(t: number, open = false, v = 1) {
    noiseSrc(this.a, t, open ? 0.3 : 0.05, filter(this.ctx, "highpass", 7500, 0.6, env(this.ctx, this.out, t, 0.1 * v, 0.001, open ? 0.22 : 0.03)));
  }

  shaker(t: number, v = 1) {
    const g = env(this.ctx, this.out, t, 0.16 * v, 0.004, 0.045);
    noiseSrc(this.a, t, 0.08, filter(this.ctx, "highpass", 5200, 0.7, g));
  }

  crash(t: number, v = 1) {
    noiseSrc(this.a, t, 1.6, filter(this.ctx, "highpass", 4500, 0.5, env(this.ctx, this.out, t, 0.16 * v, 0.003, 1.4)));
  }

  /** Agogo: two FM bells, high and low. */
  bell(t: number, high: boolean, v = 1) {
    const f = high ? 1108 : 831;
    const car = osc(this.ctx, "sine", f, t, 0.3, env(this.ctx, this.out, t, 0.11 * v, 0.001, 0.22));
    const mod = this.ctx.createOscillator();
    const depth = this.ctx.createGain();
    mod.frequency.value = f * 2.76;
    depth.gain.setValueAtTime(f * 1.6, t);
    depth.gain.exponentialRampToValueAtTime(1, t + 0.2);
    mod.connect(depth).connect(car.frequency);
    mod.start(t);
    mod.stop(t + 0.3);
  }

  /** Talking drum: a pitch that bends, the way the player squeezes the strings. */
  talk(t: number, p: number, bend: number, v = 1) {
    const g = env(this.ctx, this.out, t, 0.42 * v, 0.004, 0.26);
    const o = osc(this.ctx, "triangle", p, t, 0.32, g);
    o.frequency.exponentialRampToValueAtTime(p * bend, t + 0.14);
    const sub = osc(this.ctx, "sine", p / 2, t, 0.3, env(this.ctx, this.out, t, 0.2 * v, 0.004, 0.22));
    sub.frequency.exponentialRampToValueAtTime((p * bend) / 2, t + 0.14);
  }

  bass(t: number, note: number, dur: number, v = 1) {
    const g = env(this.ctx, this.out, t, 0.36 * v, 0.006, dur);
    const lp = filter(this.ctx, "lowpass", 900, 3, g);
    lp.frequency.setValueAtTime(900, t);
    lp.frequency.exponentialRampToValueAtTime(260, t + dur);
    osc(this.ctx, "sawtooth", midi(note), t, dur, lp);
    osc(this.ctx, "sine", midi(note), t, dur, env(this.ctx, this.out, t, 0.32 * v, 0.006, dur));
  }

  /** Amapiano log drum: a round, woody bass that slides down as it rings. */
  log(t: number, note: number, dur: number, v = 1) {
    const f = midi(note);
    const g = env(this.ctx, this.out, t, 0.5 * v, 0.004, dur);
    const o = osc(this.ctx, "sine", f * 1.06, t, dur, g);
    o.frequency.exponentialRampToValueAtTime(f, t + 0.05);
    o.frequency.exponentialRampToValueAtTime(f * 0.94, t + dur);
    const knock = osc(this.ctx, "triangle", f * 2, t, 0.06, env(this.ctx, this.out, t, 0.16 * v, 0.001, 0.05));
    knock.frequency.exponentialRampToValueAtTime(f, t + 0.05);
  }

  /** Highlife guitar: a bright, quick pluck. */
  pluck(t: number, note: number, v = 1) {
    const g = env(this.ctx, this.out, t, 0.12 * v, 0.002, 0.3);
    const lp = filter(this.ctx, "lowpass", 2800, 0.8, g);
    osc(this.ctx, "triangle", midi(note), t, 0.35, lp);
    osc(this.ctx, "triangle", midi(note) * 1.004, t, 0.35, lp);
    osc(this.ctx, "square", midi(note) * 2, t, 0.08, env(this.ctx, this.out, t, 0.018 * v, 0.001, 0.06));
  }

  /** Marimba: a soft sine with a quick wooden overtone. Carries the "Spray Am" hook. */
  marimba(t: number, note: number, v = 1) {
    const f = midi(note);
    osc(this.ctx, "sine", f, t, 0.5, env(this.ctx, this.out, t, 0.2 * v, 0.002, 0.45));
    osc(this.ctx, "sine", f * 4, t, 0.08, env(this.ctx, this.out, t, 0.05 * v, 0.001, 0.06));
  }

  /** A sung "ooh": a buzzy tone through a vowel-shaped filter, with vibrato that comes in late. */
  voice(t: number, note: number, dur: number, v = 1) {
    const f = midi(note);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.07 * v, t + 0.04);
    g.gain.setValueAtTime(0.07 * v, t + Math.max(0.05, dur - 0.06));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.05);
    g.connect(this.out);
    const f1 = filter(this.ctx, "bandpass", 450, 4, g);
    const f2 = filter(this.ctx, "bandpass", 1100, 6, g);
    const o = osc(this.ctx, "sawtooth", f, t, dur + 0.1, f1);
    o.connect(f2);
    // Scoop up into the note, then vibrato.
    o.frequency.setValueAtTime(f * 0.97, t);
    o.frequency.exponentialRampToValueAtTime(f, t + 0.05);
    if (dur > 0.25) {
      const lfo = this.ctx.createOscillator();
      const d = this.ctx.createGain();
      lfo.frequency.value = 5.5;
      d.gain.setValueAtTime(0, t);
      d.gain.linearRampToValueAtTime(f * 0.012, t + dur);
      lfo.connect(d).connect(o.frequency);
      lfo.start(t);
      lfo.stop(t + dur + 0.1);
    }
  }

  /** The amapiano whistle lead. */
  whistle(t: number, note: number, dur: number, v = 1) {
    const f = midi(note);
    const g = env(this.ctx, this.out, t, 0.06 * v, 0.02, dur);
    const o = osc(this.ctx, "sine", f, t, dur + 0.05, g);
    o.frequency.setValueAtTime(f * 1.03, t);
    o.frequency.exponentialRampToValueAtTime(f, t + 0.04);
  }

  /** Electric piano chord: soft and round (amapiano and highlife). */
  keys(t: number, notes: number[], dur: number, v = 1) {
    for (const n of notes) {
      const g = env(this.ctx, this.out, t, 0.045 * v, 0.006, dur);
      osc(this.ctx, "sine", midi(n), t, dur, g);
      osc(this.ctx, "triangle", midi(n) * 2.001, t, dur * 0.4, env(this.ctx, this.out, t, 0.012 * v, 0.003, dur * 0.3));
    }
  }

  /** Short organ chord on the offbeat. */
  stab(t: number, notes: number[], v = 1) {
    const g = env(this.ctx, this.out, t, 0.05 * v, 0.004, 0.14);
    const lp = filter(this.ctx, "lowpass", 1900, 0.7, g);
    for (const n of notes) osc(this.ctx, "square", midi(n), t, 0.18, lp);
  }

  pad(t: number, notes: number[], dur: number, v = 1) {
    for (const n of notes) {
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.04 * v, t + dur * 0.35);
      g.gain.linearRampToValueAtTime(0, t + dur);
      g.connect(this.out);
      osc(this.ctx, "sine", midi(n), t, dur, g);
      osc(this.ctx, "triangle", midi(n + 12), t, dur, g).detune.value = 6;
    }
  }

  brass(t: number, notes: number[], dur: number, v = 1) {
    const g = env(this.ctx, this.out, t, 0.11 * v, 0.03, dur);
    const lp = filter(this.ctx, "lowpass", 500, 1.2, g);
    lp.frequency.setValueAtTime(500, t);
    lp.frequency.exponentialRampToValueAtTime(2600, t + 0.06);
    lp.frequency.exponentialRampToValueAtTime(1100, t + dur);
    for (const n of notes) {
      osc(this.ctx, "sawtooth", midi(n), t, dur, lp).detune.value = -5;
      osc(this.ctx, "sawtooth", midi(n), t, dur, lp).detune.value = 5;
    }
  }

  /** Plays the notes of `phrase` that start on this 16th (`step` counts across the phrase). */
  melody(phrase: Phrase, step: number, t: number, play: (t: number, note: number, dur: number) => void) {
    for (const [at, note, len] of phrase) if (at === step) play(t, note, len * this.sixteenth);
  }
}

const SHAPES: Record<Chord[1], number[]> = { maj: [0, 4, 7], min: [0, 3, 7], min7: [0, 3, 7, 10], maj7: [0, 4, 7, 11] };

/** Chord tones on `root`, voiced between G3 and G4 so chord changes stay smooth. */
function voice([root, q]: Chord): number[] {
  return SHAPES[q].map((i) => {
    let n = root + i;
    while (n < 55) n += 12;
    while (n > 67) n -= 12;
    return n;
  }).sort((a, b) => a - b);
}

const hit = (pattern: string, s: number) => pattern[s] === "x";

// ── "Spray Am": afrobeats, A minor ──────────────────────────────────────
// Hook (2 bars, marimba and voice): "E D C A, C D E" / "D C A G, A". The answer lands home on A.
const SPRAY_HOOK: Phrase = [
  [0, 76, 2], [3, 74, 1], [4, 72, 2], [6, 69, 3], [10, 72, 1], [11, 74, 1], [12, 76, 3],
  [16, 74, 2], [18, 72, 1], [19, 69, 2], [22, 67, 2], [24, 69, 6],
];
// The second time round, the answer climbs instead: "D C A, C, E".
const SPRAY_HOOK_B: Phrase = [...SPRAY_HOOK.slice(0, 7), [16, 74, 2], [18, 72, 1], [19, 69, 2], [22, 72, 2], [24, 76, 6]];
const SPRAY_RIFF: Phrase = [[0, 69, 1], [3, 72, 1], [6, 76, 1], [8, 74, 1], [10, 72, 1], [12, 69, 1], [14, 67, 1]];

const SPRAY_AM: Song = {
  title: "Spray Am",
  bpm: 104,
  swing: 0.1,
  level: 1,
  chords: [[57, "min"], [53, "maj"], [48, "maj"], [55, "maj"]],
  form: [["intro", 4], ["verse", 8], ["hook", 8], ["drop", 2], ["hook", 8], ["verse", 8], ["break", 4], ["hook", 8]],
  loopFrom: 1,
  play(b, p) {
    const { s, t, sec, secBar, chord, root } = p;
    const drums = sec !== "intro" && sec !== "drop";
    const full = sec === "hook";
    if (sec === "drop") {
      // Everything drops out but the voice, then the band slams back in.
      if (secBar === 1 && s === 12) b.talk(t, 220, 1.5);
      if (secBar === 1 && s === 14) b.talk(t, 260, 0.7);
      b.melody(SPRAY_HOOK, s + secBar * 16, t, (tt, n, d) => b.voice(tt, n, d, 0.9));
      return;
    }
    if (drums || (sec === "intro" && secBar >= 2)) {
      if (hit("x..x..x...x.....", s)) b.kick(t, s === 0 ? 1 : 0.8);
      if (sec === "intro" && secBar < 3) return void b.shaker(t, 0.5);
    }
    if (sec !== "intro") {
      if (hit("....x.......x...", s)) full ? b.clap(t) : b.rim(t);
      b.shaker(t, s % 4 === 2 ? 1 : s % 2 ? 0.7 : 0.4);
      if (s % 4 === 2) b.hat(t, full && s === 14);
      if (hit("x.x.xx.x.x.x.xx.", s)) b.bell(t, [0, 4, 7, 11, 14].includes(s), sec === "break" ? 0.5 : 0.8);
    }
    if (sec !== "break" && hit("x..x..x...x.x...", s)) b.bass(t, root - 12 + (s === 10 ? 7 : s === 3 ? 12 : 0), 0.22);
    if (sec === "break") {
      if (s === 0) b.pad(t, chord, 60 / 104 * 4);
      if (secBar === 3 && s >= 8 && s % 2 === 0) b.talk(t, 170 + s * 8, 1.2, 0.8);
    }
    // The riff under the verse; the hook on top in the hook.
    if (sec === "verse" || sec === "intro") {
      b.melody(SPRAY_RIFF, s, t, (tt, n) => b.marimba(tt, n, 0.8));
      if (hit("..x...x...x...x.", s)) b.pluck(t, chord[(s >> 2) % chord.length]! + 12, 0.7);
    }
    if (full) {
      const phrase = secBar % 4 < 2 ? SPRAY_HOOK : SPRAY_HOOK_B;
      const step = s + (secBar % 2) * 16;
      b.melody(phrase, step, t, (tt, n, d) => {
        b.marimba(tt, n, 1);
        b.voice(tt, n - 12, d, 1);
      });
      if (hit("..x...x...x...x.", s)) b.stab(t, chord, 0.7);
      if (secBar === 7 && s === 8) b.talk(t, 210, 1.45);
      if (secBar === 7 && s === 11) b.talk(t, 180, 1.6);
    }
  },
};

// ── "Chairman": amapiano, F♯ minor ──────────────────────────────────────
const CHAIR_HOOK: Phrase = [
  [0, 85, 2], [3, 83, 1], [4, 81, 3], [8, 78, 2], [12, 81, 1], [13, 83, 1], [14, 85, 2],
  [16, 83, 2], [19, 81, 1], [20, 78, 4], [26, 76, 1], [27, 78, 5],
];

const CHAIRMAN: Song = {
  title: "Chairman",
  bpm: 112,
  swing: 0.06,
  level: 1,
  chords: [[54, "min7"], [50, "maj7"], [47, "min7"], [49, "min7"]],
  form: [["hook", 8], ["log", 8], ["hook", 8]],
  loopFrom: 0,
  play(b, p) {
    const { s, t, sec, secBar, chord, root } = p;
    if (hit("x...x...x...x...", s)) b.kick(t, 0.85);
    if (hit("....x.......x...", s)) b.clap(t, 0.9);
    b.shaker(t, s % 2 ? 0.9 : 0.5);
    if (s % 4 === 2) b.hat(t, s === 14);
    // The log drum: the amapiano sound.
    if (hit("x..x..x...x.x..x", s)) b.log(t, root - 12 + (s === 6 || s === 15 ? 7 : s === 12 ? 5 : 0), s === 10 ? 0.5 : 0.28);
    if (s === 0 || s === 10) b.keys(t, chord, s === 0 ? 0.9 : 0.5);
    if (sec === "hook") b.melody(CHAIR_HOOK, s + (secBar % 2) * 16, t, (tt, n, d) => b.whistle(tt, n, d));
    if (sec === "log" && secBar % 2 === 1 && s >= 12) b.log(t, root - 12 + (s - 12) * 2, 0.12, 0.8);
  },
};

// ── "Lagos Sunset": highlife, G major ───────────────────────────────────
const SUNSET_HORNS: Phrase = [[0, 71, 2], [2, 74, 2], [4, 76, 2], [6, 74, 4], [12, 71, 2], [14, 69, 2], [16, 67, 6], [24, 69, 2], [26, 71, 4]];

const LAGOS_SUNSET: Song = {
  title: "Lagos Sunset",
  bpm: 96,
  swing: 0.12,
  level: 0.8,
  chords: [[55, "maj"], [48, "maj"], [50, "maj"], [55, "maj"]],
  form: [["guitar", 8], ["horns", 8]],
  loopFrom: 0,
  play(b, p) {
    const { s, t, sec, secBar, chord, root } = p;
    if (hit("x.......x.......", s)) b.kick(t, 0.75);
    if (hit("....x.......x...", s)) b.rim(t, 0.6);
    if (s % 2 === 0) b.shaker(t, s % 4 ? 0.8 : 0.45);
    if (hit("x..x..x...x.x...", s)) b.bell(t, s < 8, 0.6);
    if (hit("x.....x.x...x...", s)) b.bass(t, root - 12 + (s === 6 ? 7 : s === 12 ? 4 : 0), 0.3);
    // Two guitars, interlocking: one on the beat, one answering.
    if (s % 2 === 0) b.pluck(t, chord[[0, 1, 2, 1][(s >> 1) % 4]!]! + 12, s % 4 ? 0.7 : 1);
    if (s % 4 === 3) b.pluck(t, chord[2]! + 24, 0.45);
    if (sec === "horns") b.melody(SUNSET_HORNS, s + (secBar % 2) * 16, t, (tt, n, d) => b.brass(tt, [n, n - 5], d, 0.8));
  },
};

/** The vote: "Lagos Sunset" with the drums out, quiet, so people think. */
const SUNSET_SOFT: Song = {
  ...LAGOS_SUNSET,
  title: "Lagos Sunset (quiet)",
  bpm: 92,
  level: 0.6,
  form: [["soft", 8]],
  play(b, p) {
    const { s, t, chord, root } = p;
    if (s === 0) {
      b.pad(t, chord, (60 / 92) * 4);
      b.bass(t, root - 12, 0.6, 0.6);
    }
    if (s % 2 === 0) b.shaker(t, 0.3);
    if (s % 4 === 0) b.pluck(t, chord[(s >> 2) % chord.length]! + 12, 0.55);
  },
};

/** The results: a fanfare, then the "Spray Am" hook with everything in. */
const ODOGWU: Song = {
  ...SPRAY_AM,
  title: "Odogwu",
  level: 0.95,
  form: [["fanfare", 1], ["hook", 8], ["verse", 4]],
  loopFrom: 1,
  play(b, p) {
    const { s, t, sec } = p;
    if (sec !== "fanfare") return SPRAY_AM.play(b, p);
    if (s === 0) b.brass(t, [57, 60, 64, 69], 0.25);
    if (s === 3) b.brass(t, [57, 60, 64, 69], 0.2);
    if (s === 6) b.brass(t, [53, 57, 60, 65], 0.3);
    if (s === 10) b.brass(t, [55, 59, 62, 67], 0.2);
    if (s === 12) {
      b.brass(t, [57, 60, 64, 69, 72], 0.7);
      b.crash(t);
    }
    if (s === 0 || s === 12) b.kick(t);
  },
};

const SONGS: Record<Exclude<Cue, "off">, Song> = {
  lobby: LAGOS_SUNSET, party: SPRAY_AM, countdown: CHAIRMAN, vote: SUNSET_SOFT, results: ODOGWU,
};

/** Which section a bar falls in, with the song's loop. */
function section(song: Song, bar: number): { sec: string; secBar: number } {
  const total = song.form.reduce((n, [, b]) => n + b, 0);
  const head = song.form.slice(0, song.loopFrom).reduce((n, [, b]) => n + b, 0);
  let x = bar < total ? bar : head + ((bar - head) % (total - head));
  for (const [sec, bars] of song.form) {
    if (x < bars) return { sec, secBar: x };
    x -= bars;
  }
  return { sec: song.form[0]![0], secBar: 0 };
}

export class Music {
  private cue: Cue = "off";
  private song: Song | null = null;
  /** A song waiting for the next bar line, with how the DJ brings it in. */
  private queued: { song: Song; fx: "cut" | "rewind" | "none" } | null = null;
  private bus: GainNode | null = null;
  private djFilter: BiquadFilterNode | null = null;
  private echo: GainNode | null = null;
  private band: Band | null = null;
  private bpm = 104;
  /** Next 16th to schedule and when (audio time). */
  private step = 0;
  private next = 0;
  private bar = 0;
  private timer: ReturnType<typeof setInterval> | undefined;
  /** Beat clock: beats = anchorBeat + (time - anchorTime) * bpm / 60. */
  private anchorBeat = 0;
  private anchorTime = performance.now() / 1000;
  private usingAudioClock = false;
  /** Called with the song title whenever the DJ brings in a new song. */
  onSong: ((title: string) => void) | null = null;

  constructor(private a: AudioOut) {
    a.onReady(() => {
      // Switch the beat clock to audio time without a jump.
      const b = this.beat();
      this.usingAudioClock = true;
      this.anchorBeat = b;
      this.anchorTime = a.now;
      this.start();
    });
  }

  private time(): number {
    return this.usingAudioClock && this.a.ctx ? this.a.ctx.currentTime : performance.now() / 1000;
  }

  /** Beats since the party started; guests dance on it, with or without sound. */
  beat(): number {
    return this.anchorBeat + ((this.time() - this.anchorTime) * this.bpm) / 60;
  }

  get title(): string | null {
    return this.song?.title ?? null;
  }

  play(cue: Cue): void {
    if (cue === this.cue) return;
    const from = this.cue;
    this.cue = cue;
    const song = cue === "off" ? null : SONGS[cue];
    if (!song) {
      this.song = null;
      this.queued = null;
      if (this.bus && this.a.ctx) this.bus.gain.setTargetAtTime(0, this.a.ctx.currentTime, 0.1);
      return;
    }
    if (!this.song || !this.a.ctx) {
      this.switchTo(song);
      this.start();
      return;
    }
    // The DJ mixes on the next bar: a filter sweep and an echo on the way out, a scratch in.
    this.queued = { song, fx: from === "off" ? "none" : "cut" };
    this.sweepOut();
    this.start();
  }

  /**
   * The DJ reacts to the room: "rewind" pulls the song back with a scratch and drops it in again
   * from the hook; "horn" is an airhorn on the next beat.
   */
  hype(kind: "rewind"): void {
    if (!this.song || !this.a.ctx || this.queued) return;
    this.queued = { song: this.song, fx: "rewind" };
    this.sweepOut(0.25);
  }

  private sweepOut(secs?: number): void {
    const ctx = this.a.ctx;
    if (!ctx || !this.djFilter || !this.echo) return;
    const t = ctx.currentTime;
    const toBar = secs ?? Math.max(0.2, this.timeToBar());
    this.djFilter.frequency.cancelScheduledValues(t);
    this.djFilter.frequency.setValueAtTime(this.djFilter.frequency.value, t);
    this.djFilter.frequency.exponentialRampToValueAtTime(450, t + toBar);
    this.echo.gain.cancelScheduledValues(t);
    this.echo.gain.setTargetAtTime(0.45, t, 0.05);
  }

  private timeToBar(): number {
    const b = this.beat();
    return (Math.ceil(b / 4 + 1e-6) * 4 - b) * (60 / this.bpm);
  }

  private switchTo(song: Song): void {
    if (song.bpm !== this.bpm) {
      this.anchorBeat = this.beat();
      this.anchorTime = this.time();
      this.bpm = song.bpm;
    }
    this.song = song;
    this.bar = 0;
    this.step = 0;
    if (this.bus && this.a.ctx) this.bus.gain.setTargetAtTime(song.level, this.a.ctx.currentTime, 0.05);
    this.onSong?.(song.title);
  }

  private start(): void {
    const ctx = this.a.ctx;
    if (!ctx || !this.song || this.timer) return;
    if (!this.bus) {
      // band → bus → DJ filter → music, with an echo send for the mixes.
      this.bus = ctx.createGain();
      this.djFilter = ctx.createBiquadFilter();
      this.djFilter.type = "lowpass";
      this.djFilter.frequency.value = 18000;
      this.djFilter.Q.value = 0.9;
      const delay = ctx.createDelay(1);
      delay.delayTime.value = (60 / this.bpm) * 0.75;
      const fb = ctx.createGain();
      fb.gain.value = 0.42;
      this.echo = ctx.createGain();
      this.echo.gain.value = 0;
      this.bus.connect(this.djFilter).connect(this.a.music);
      this.bus.connect(this.echo).connect(delay).connect(fb).connect(delay);
      delay.connect(this.a.music);
      this.band = new Band(this.a, this.bus);
    }
    this.bus.gain.value = this.song.level;
    if (this.next < ctx.currentTime) this.next = ctx.currentTime + 0.05;
    this.timer = setInterval(() => this.schedule(), 25);
  }

  private schedule(): void {
    const ctx = this.a.ctx;
    if (!ctx || (!this.song && !this.queued)) {
      clearInterval(this.timer);
      this.timer = undefined;
      return;
    }
    while (this.next < ctx.currentTime + 0.12) {
      // On a bar line, a queued song comes in.
      if (this.queued && this.step % 16 === 0) {
        const { song, fx } = this.queued;
        this.queued = null;
        const t = this.next;
        this.switchTo(song);
        if (fx === "rewind") this.bar = song.form.findIndex(([sec]) => sec === "hook") >= 0 ? this.barOf(song, "hook") : 0;
        this.djFilter!.frequency.cancelScheduledValues(t);
        this.djFilter!.frequency.setValueAtTime(fx === "none" ? 18000 : 2000, t);
        this.djFilter!.frequency.exponentialRampToValueAtTime(18000, t + (fx === "none" ? 0.01 : 0.4));
        this.echo!.gain.setTargetAtTime(0, t, 0.3);
        if (fx !== "none") {
          scratch(t - 0.18, fx === "rewind");
          this.band!.crash(t, 0.8);
          this.band!.kick(t, 1);
        }
      }
      const song = this.song!;
      const sixteenth = 60 / this.bpm / 4;
      this.band!.sixteenth = sixteenth;
      const s = this.step % 16;
      const t = this.next + (s % 2 ? song.swing * sixteenth : 0);
      const { sec, secBar } = section(song, this.bar);
      const c = song.chords[this.bar % song.chords.length]!;
      if (!document.hidden) song.play(this.band!, { s, bar: this.bar, sec, secBar, t, chord: voice(c), root: c[0] });
      this.next += sixteenth;
      this.step += 1;
      if (this.step % 16 === 0) this.bar += 1;
    }
  }

  private barOf(song: Song, name: string): number {
    let n = 0;
    for (const [sec, bars] of song.form) {
      if (sec === name) return n;
      n += bars;
    }
    return 0;
  }

  stop(): void {
    this.play("off");
    clearInterval(this.timer);
    this.timer = undefined;
  }
}

export const music = new Music(audio);
