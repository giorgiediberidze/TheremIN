const syllables = "დო რე♭ რე მი♭ მი ფა სოლ♭ სოლ ლა♭ ლა სი♭ სი".split(" ");
const flats = "C D♭ D E♭ E F G♭ G A♭ A B♭ B".split(" ");
export const solfege = (m: number) => syllables[Math.round(m) % 12];
export const flatNote = (m: number) =>
  flats[Math.round(m) % 12] + (Math.floor(Math.round(m) / 12) - 1);
export const inZones = (s: Settings) => !!s.beforeEasy && s.mode === 3;
export const names = "C C♯ D D♯ E F F♯ G G♯ A A♯ B".split(" ");
export const note = (n: number) =>
  names[Math.round(n) % 12] + (Math.floor(Math.round(n) / 12) - 1);
export const hz = (m: number, a = 440) => a * 2 ** ((m - 69) / 12);
export const clamp = (x: number) => Math.max(0, Math.min(1, x));
export const voices = [
  "Classic Theremin",
  "Clara",
  "Human Voice",
  "Cello",
  "Violin",
  "Cinematic",
  "Desert",
  "Ethereal",
  "Vintage Analog",
  "Pure Sine",
  "Glass",
  "Dark Matter",
];
export const harmonics = [
  [1, 0.24, 0.1, 0.045, 0.024],
  [1, 0.15, 0.064, 0.027, 0.012, 0.005],
  [0.84, 0.38, 0.31, 0.25, 0.19, 0.15, 0.12, 0.1, 0.09, 0.08, 0.07],
  [0.82, 0.53, 0.31, 0.12, 0.19, 0.08, 0.09, 0.05],
  [0.78, 0.38, 0.36, 0.23, 0.12, 0.14, 0.09, 0.075, 0.06, 0.04],
  [0.94, 0.27, 0.17, 0.04, 0.09, 0.04],
  [0.9, 0.06, 0.34, 0.02, 0.13, 0.01, 0.05],
  [1, 0.045, 0.07, 0, 0.024],
  [0.85, 0.45, 0.26, 0.2, 0.16, 0.11, 0.095, 0.08, 0.06],
  [1],
  [0.95, 0.02, 0.01, 0.26, 0, 0.1, 0, 0.06],
  [0.72, 0.14, 0.24, 0, 0.09],
];
export const scales = [
  "0 2 4 5 7 9 11",
  "0 2 3 5 7 8 10",
  "0 2 3 5 7 8 11",
  "0 2 3 5 7 9 11",
  "0 2 4 7 9",
  "0 3 5 7 10",
  "0 3 5 6 7 10",
  "0 2 3 5 7 9 10",
  "0 1 3 5 7 8 10",
  "0 1 2 3 4 5 6 7 8 9 10 11",
];
export type Point = { x: number; y: number };
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
export function hand(l: Point[], score: number, point: number) {
  const palm = [0, 5, 9, 13, 17].reduce(
    (a, i) => ({ x: a.x + l[i].x / 5, y: a.y + l[i].y / 5 }),
    { x: 0, y: 0 },
  );
  const tip = [
    l[8],
    palm,
    l[12],
    { x: (l[8].x + l[12].x + l[16].x + l[20].x) / 4 },
  ][point];
  return {
    x: 1 - 0.92 * tip.x - 0.08 * palm.x,
    y: 1 - palm.y,
    center: 1 - palm.x,
    l,
    score,
    fist: [8, 12, 16, 20].every(
      (i) => distance(l[i], l[0]) < distance(l[i - 2], l[0]),
    ),
    pinch: distance(l[4], l[8]) < 0.35 * distance(l[5], l[17]),
  };
}
export type Hand = ReturnType<typeof hand>;
export type Settings = Record<string, any>;
// Sensitivity adjusts the slope around the middle without losing either endpoint.
export function pitchPosition(position: number, sensitivity: number) {
  const z = 2 * position - 1;
  const slope = sensitivity / 100;
  return slope <= 1
    ? (1 + z * (slope + (1 - slope) * z * z)) / 2
    : (1 + (z * slope) / (1 + (slope - 1) * Math.abs(z))) / 2;
}
export class Player {
  held?: number;
  reset() {
    this.seen = -Infinity;
    this.held = undefined;
    this.g = 0;
  }

  m = 60;
  g = 0;
  x = 0;
  y = 0;
  seen = -Infinity;
  time = 0;
  bias = 0;
  update(
    p: Hand | undefined,
    v: Hand | undefined,
    s: Settings,
    t: number,
    raw = false,
  ) {
    const dt = Math.min(0.1, Math.max(0.001, (t - this.time) / 1000));
    this.time = t;
    if (!p) {
      if (!v || t - this.seen > 110) this.g = 0;
      return;
    }
    const fresh = t - this.seen > 180;
    this.seen = t;
    const [a, b, c, d] = raw ? [0, 1, 0, 1] : s.bounds;
    this.x = clamp((p.x - a) / (b - a));
    this.y = v ? clamp((v.y - c) / (d - c)) : 0;
    this.g =
      !v ||
      (s.fist && v.fist) ||
      (s.both && p.fist && v.fist) ||
      (s.pinch === 2 && v.pinch)
        ? 0
        : ((this.y ** 1.7 * s.expression) / 100) *
          (s.pinch === 1 && v.pinch ? 0.38 : 1);
    const x = pitchPosition(this.x, s.sensitivity);
    const position = x ** [1, 1.7, s.curvePower / 100][s.curve];
    // Give both outer notes the same travel as each interior note.
    const span = s.high - s.low;
    const dest =
      s.low +
      (inZones(s)
        ? Math.max(0, Math.min(span, position * (span + 1) - 0.5))
        : span * position) +
      s.fine / 100;
    const delta = dest - this.m;
    if (fresh) {
      this.held = undefined;
      this.m = dest;
      this.bias = 0;
    } else if (Math.abs(delta) > s.dead / 100)
      this.m +=
        (delta * dt) /
        (dt + (s.stability * 0.00095) / (1 + (delta / 0.55) ** 2));
    let target = Math.round(this.m);
    if (s.mode === 3) {
      // Require a deliberate move past the semitone boundary before switching back.
      if (
        this.held === undefined ||
        Math.abs(this.m - this.held) > 0.65 ||
        this.held < s.low ||
        this.held > s.high
      )
        this.held = target;
      this.pitch = this.held;
      this.bias = 0;
      return;
    }
    this.held = undefined;
    if (s.mode === 2) {
      const allowed = (scales[s.scale] ?? s.custom).split(/[, ]+/).map(Number);
      let best = Infinity;
      for (let i = 0; i <= 12; i++)
        for (const n of [Math.floor(this.m) - i, Math.ceil(this.m) + i])
          if (
            allowed.includes((n - s.key + 24) % 12) &&
            Math.abs(this.m - n) < best
          ) {
            target = n;
            best = Math.abs(this.m - n);
          }
    }
    this.bias +=
      ((((target - this.m) * (s.mode === 2 ? 1 : s.assist / 100)) /
        (1 + Math.abs(delta) ** 2) -
        this.bias) *
        dt) /
      (0.065 + dt);
    this.pitch = this.m + (s.mode ? this.bias : 0);
  }
  pitch = 60;
}
