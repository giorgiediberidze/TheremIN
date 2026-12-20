import { Player, hz, hand, harmonics } from "../src/music.ts";
import assert from "node:assert/strict";
import vm from "node:vm";
import fs from "node:fs";
assert.equal(hz(69), 440);
assert.equal(hz(81, 432), 864);
assert(Math.abs(hz(60) - 261.625565) < 0.00001);
const s = {
  bounds: [0.45, 0.9, 0.2, 0.8],
  curve: 0,
  sensitivity: 100,
  expression: 100,
  low: 48,
  high: 72,
  stability: 35,
  mode: 0,
  fine: 0,
  dead: 0,
  fist: true,
  assist: 0,
};
const p = new Player(),
  h = { x: 0.675, y: 0.8 };
p.update(h, h, s, 0);
assert.equal(p.pitch, 60);
assert.equal(p.g, 1);
p.update(undefined, h, s, 50);
assert.equal(p.g, 1);
p.update(undefined, h, s, 120);
assert.equal(p.g, 0);
p.update(h, h, s, 250);
assert.equal(p.g, 1);
p.update(h, undefined, s, 270);
assert.equal(p.g, 0);
p.update(h, { ...h, y: 0.2 }, s, 300);
assert.equal(p.g, 0);
const points = Array.from({ length: 21 }, (_, i) => ({
  x: i / 100,
  y: i / 30,
}));
assert(!hand(points, 1, 0).fist);
for (const i of [8, 12, 16, 20]) points[i] = points[4];
const fist = hand(points, 1, 0);
assert(fist.fist && fist.pinch);
p.update(h, { ...h, fist: true }, s, 330);
assert.equal(p.g, 0);
p.update({ ...h, x: 0.9 }, h, s, 360);
assert(p.pitch > 60 && p.pitch < 72);
const ctx = {
  sampleRate: 48000,
  currentTime: 0,
  AudioWorkletProcessor: class {
    port = {};
  },
  registerProcessor(k, v) {
    ctx[k] = v;
  },
};
vm.runInNewContext(fs.readFileSync("public/dsp.js", "utf8"), ctx);
const synth = new ctx.voice(),
  out = new Float32Array(128);
let prev = 0;
for (let i = -1; i < 12; i++) {
  if (i >= 0)
    synth.port.onmessage({
      data: {
        h: harmonics[i],
        hz: i % 2 ? 440 : 220,
        g: 0.65,
        rich: 1,
        glide: 5,
      },
    });
  let power = 0;
  for (let j = 0; j < 80; j++) {
    synth.process([], [[out]]);
    for (const x of out) {
      assert(Number.isFinite(x) && Math.abs(prev - x) < 0.2);
      prev = x;
      power += x * x;
    }
  }
  if (i >= 0) assert(power > 5);
}
ctx.currentTime = 1;
for (let j = 0; j < 80; j++) synth.process([], [[out]]);
assert(out.every((x) => Math.abs(x) < 0.00001));
console.log(
  "Mapping, tracking loss, recovery, gestures, 12 voices, transitions and watchdog passed",
);
