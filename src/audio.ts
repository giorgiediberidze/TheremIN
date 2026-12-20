import { harmonics, hz, type Settings } from "./music";
export function wav(parts: Float32Array[], rate: number, bits: number) {
  const size = (parts.reduce((n, p) => n + p.length, 0) * bits) / 8;
  const b = new ArrayBuffer(44 + size),
    d = new DataView(b);
  for (const [offset, text] of [
    [0, "RIFF"],
    [8, "WAVEfmt "],
    [36, "data"],
  ] as const)
    for (let i = 0; i < text.length; i++)
      d.setUint8(offset + i, text.charCodeAt(i));
  for (const [i, n] of [
    [4, size + 36],
    [16, 16],
    [24, rate],
    [28, (rate * bits) / 4],
    [40, size],
  ])
    d.setUint32(i, n, true);
  for (const [i, n] of [
    [20, 1],
    [22, 2],
    [32, bits / 4],
    [34, bits],
  ])
    d.setUint16(i, n, true);
  let i = 44;
  for (const p of parts)
    for (const x of p) {
      const value = Math.round(
        Math.min(1, Math.max(-1, x)) * (2 ** (bits - 1) - 1),
      );
      for (let shift = 0; shift < bits; shift += 8)
        d.setUint8(i++, value >> shift);
    }
  return new Blob([b], { type: "audio/wav" });
}
export const track = new Audio();
export async function engine() {
  const c = new AudioContext({ latencyHint: "interactive" });
  await c.resume();
  await c.audioWorklet.addModule("./dsp.js");
  const gain = (value = 1) => new GainNode(c, { gain: value });
  const set = (p: AudioParam, x: number) =>
    p.setTargetAtTime(x, c.currentTime, 0.013);
  const voice = new AudioWorkletNode(c, "voice"),
    capture = new AudioWorkletNode(c, "capture", {
      channelCount: 2,
      channelCountMode: "explicit",
    });
  capture.connect(c.destination);
  const master = gain(),
    back = gain(),
    mix = gain(),
    wet = gain(),
    gate = gain(),
    meter = c.createAnalyser();
  const compressor = c.createDynamicsCompressor(),
    limit = c.createDynamicsCompressor();
  limit.threshold.value = -5;
  limit.knee.value = 0;
  limit.ratio.value = 20;
  limit.attack.value = 0.001;
  limit.release.value = 0.11;
  const filter = (type: BiquadFilterType) =>
    new BiquadFilterNode(c, { type, Q: 0.65 });
  const hp = filter("highpass"),
    lp = filter("lowpass"),
    eq = filter("highshelf"),
    tone = filter("lowpass");
  eq.frequency.value = 2000;
  const sat = c.createWaveShaper(),
    clean = gain(),
    drive = gain(),
    bus = gain(),
    trem = gain();
  sat.curve = Float32Array.from(
    { length: 2049 },
    (_, i) => Math.tanh(1.65 * (i / 1024 - 1)) / 1.3,
  );
  sat.oversample = "2x";
  voice
    .connect(hp)
    .connect(lp)
    .connect(eq)
    .connect(tone)
    .connect(clean)
    .connect(bus);
  tone.connect(sat).connect(drive).connect(bus);
  bus.connect(trem).connect(compressor).connect(wet);
  function mod(f: number, node: AudioParam) {
    const osc = new OscillatorNode(c, { frequency: f }),
      depth = gain(0);
    osc.connect(depth).connect(node);
    osc.start();
    return depth.gain;
  }
  const tremDepth = mod(4.8, trem.gain);
  const echo = new DelayNode(c, { delayTime: 0.355 }),
    feedback = gain(0.31),
    delay = gain(),
    chorus = gain(),
    room = gain(),
    pre = c.createDelay(),
    damp = filter("lowpass"),
    ir = c.createConvolver();
  compressor.connect(echo).connect(feedback).connect(echo);
  echo.connect(delay).connect(wet);
  compressor.connect(pre).connect(ir).connect(damp).connect(room).connect(wet);
  const pans = [-1, 1].map((sign) => {
    const pan = c.createStereoPanner(),
      line = new DelayNode(c, { delayTime: 0.016 + sign * 0.003 });
    set(mod(0.33 + sign * 0.09, line.delayTime), 0.002);
    compressor.connect(line).connect(pan).connect(chorus);
    return pan;
  });
  chorus.connect(wet);
  wet.connect(master).connect(meter).connect(mix);
  c.createMediaElementSource(track).connect(back).connect(mix);
  mix.connect(limit).connect(gate).connect(c.destination);
  let last = "",
    settings: Settings = {},
    muted = false;
  function config(s: Settings) {
    settings = s;
    previous = -1;
    set(master.gain, s.master / 100);
    set(back.gain, s.back / 100);
    set(lp.frequency, s.bypassLP ? c.sampleRate / 2 : s.lp);
    set(hp.frequency, s.bypassHP ? 0 : s.hp);
    set(eq.gain, s.eq);
    set(clean.gain, 1 - s.sat / 100);
    set(drive.gain, s.sat / 100);
    set(trem.gain, 1 - s.trem / 200);
    set(tremDepth, s.trem / 200);
    set(compressor.threshold, -24);
    set(compressor.ratio, 1 + s.comp / 15);
    set(limit.ratio, s.limit ? 20 : 1);
    set(limit.threshold, s.limit ? -5 : 0);
    set(delay.gain, s.delay / 100);
    set(chorus.gain, s.chorus / 220);
    pans.forEach((p, i) => set(p.pan, ((i ? 1 : -1) * s.width) / 100));
    set(room.gain, s.reverb / 100);
    set(pre.delayTime, s.pre / 1000);
    set(damp.frequency, s.damp);
    const key = s.room + "-" + s.decay + "-" + s.width;
    if (last !== key) {
      last = key;
      const length = Math.round(
        ((c.sampleRate * s.decay) / 10) * [0.22, 0.4, 1, 1.45, 1.7, 2][s.room],
      );
      const b = c.createBuffer(2, length, c.sampleRate),
        l = b.getChannelData(0),
        r = b.getChannelData(1);
      for (let i = 0; i < length; i++) {
        const env = Math.exp((-6 * i) / length);
        l[i] = (Math.random() * 2 - 1) * env;
        r[i] =
          l[i] * (1 - s.width / 100) +
          ((Math.random() * 2 - 1) * env * s.width) / 100;
      }
      ir.buffer = b;
    }
  }
  let previous = -1;
  function play(m: number, g: number) {
    const s = settings,
      i = s.voice;
    if (previous !== g) {
      set(
        tone.frequency,
        s.warmth === 0
          ? c.sampleRate / 2
          : Math.min(20000, (20000 - 173 * s.warmth) * (0.72 + 0.28 * g)),
      );
      previous = g;
    }
    voice.port.postMessage({
      g: muted ? 0 : g,
      hz: hz(m, s.tuning),
      h: harmonics[i],
      vocal: i === 2,
      sub: i === 11 ? 0.55 : i === 6 ? 0.22 : i === 5 ? 0.09 : 0,
      rich: s.rich / 50,
      drift: i === 9 ? 0 : i === 8 ? 2 : 0.52,
      vib: s.vib,
      rate: s.rate / 10,
      wait: s.wait / 1000,
      fade: s.fade / 1000,
      glide: s.glide,
    });
  }
  function reference(m: number, duration = 1, piano = false) {
    const env = gain(0),
      now = c.currentTime;
    env.connect(mix);
    env.gain.linearRampToValueAtTime(0.11, now + 0.018);
    if (piano) env.gain.exponentialRampToValueAtTime(0.001, now + duration);
    const oscs = (piano ? [1, 0.38, 0.16, 0.07] : [1, 0.09]).map((v, i) => {
      const o = new OscillatorNode(c, {
        frequency: hz(m, settings.tuning) * (1 + i),
      });
      o.connect(gain(v)).connect(env);
      o.start();
      o.stop(now + duration + 0.1);
      return o;
    });
    env.gain.setTargetAtTime(0, now + duration, 0.017);
    return () => {
      env.gain.cancelScheduledValues(c.currentTime);
      set(env.gain, 0);
      oscs.forEach((o) => o.stop(c.currentTime + 0.12));
    };
  }
  function record(channel: number, bits: number, done: (b: Blob) => void) {
    const source = [voice, master, gate, back][channel],
      parts: Float32Array[] = [];
    capture.port.onmessage = (e) =>
      e.data
        ? parts.push(e.data)
        : (done(wav(parts, c.sampleRate, bits)),
          (capture.port.onmessage = null));
    source.connect(capture);
    capture.port.postMessage(true);
    return () => {
      source.disconnect(capture);
      capture.port.postMessage(false);
    };
  }
  return {
    c,
    meter,
    config,
    play,
    reference,
    record,
    mute(value: boolean) {
      muted = value;
      gate.gain.setTargetAtTime(value ? 0 : 1, c.currentTime, 0.002);
    },
  };
}
