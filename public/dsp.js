// Targets change at control rate. Partial weights, phase and envelopes stay on the audio thread.
class Voice extends AudioWorkletProcessor {
  constructor() {
    super();
    this.p = { hz: 220, g: 0, h: [1], rich: 1, rate: 5, wait: 0, fade: 0.4 };
    this.w = new Float64Array(12);
    this.phase = this.g = this.age = this.t = 0;
    this.f = 220;
    this.port.onmessage = ({ data }) => {
      this.p = data;
      this.last = currentTime;
    };
  }
  process(_, outputs) {
    const y = outputs[0][0],
      p = this.p,
      dt = 1 / sampleRate;
    const gain = currentTime - this.last > 0.32 ? 0 : p.g;
    if (!gain) this.age = 0;
    if (!gain && this.g < 1e-7) {
      this.age = this.g = 0;
      y.fill(0);
      return true;
    }
    const a = dt / (0.003 + (p.glide || 0) / 1000);
    for (let i = 0; i < y.length; i++) {
      this.t += dt;
      if (gain) this.age += dt;
      this.g += ((gain - this.g) * dt) / (gain > this.g ? 0.009 : 0.006);
      this.f += (p.hz - this.f) * a;
      const v =
        (p.vib || 0) * Math.min(1, Math.max(0, (this.age - p.wait) / p.fade)) ||
        0;
      const f =
        this.f *
        2 **
          ((v * Math.sin(6.283185 * p.rate * this.t) +
            (p.drift || 0) * Math.sin(2.6 * this.t) || 0) /
            1200);
      this.phase = (this.phase + Math.PI * f * dt) % (2 * Math.PI);
      const s = Math.sin(this.phase * 2),
        c = 2 * Math.cos(this.phase * 2);
      let last = 0,
        x = s,
        sum = 0;
      for (let k = 0; k < this.w.length; k++) {
        const freq = k ? f * k : f / 2;
        let target = k ? p.h[k - 1] || 0 : p.sub || 0;
        if (k > 1) {
          target *= (p.rich * (0.52 + 0.62 * this.g)) / (1 + freq / 8500);
          if (p.vocal)
            target *=
              0.4 +
              3 / (1 + ((freq - 780) / 110) ** 2) +
              2 / (1 + ((freq - 1200) / 140) ** 2);
        }
        this.w[k] +=
          ((target *
            Math.min(
              1,
              Math.max(0, (sampleRate * 0.46 - freq) / (sampleRate * 0.08)),
            ) -
            this.w[k]) *
            dt) /
          0.018;
        if (!k) sum += Math.sin(this.phase) * this.w[k];
        else {
          sum += x * this.w[k];
          const next = c * x - last;
          last = x;
          x = next;
        }
      }
      y[i] = 0.47 * this.g * sum;
    }
    return true;
  }
}
class Capture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.active = false;
    this.port.onmessage = (e) => {
      if (e.data) {
        this.i = 0;
        this.b = new Float32Array(8192);
      } else {
        this.port.postMessage(this.b.slice(0, this.i));
        this.port.postMessage(null);
      }
      this.active = e.data;
    };
  }
  process([input]) {
    if (this.active && input[0])
      for (let j = 0; j < input[0].length; j++) {
        this.b[this.i++] = input[0][j];
        this.b[this.i++] = (input[1] || input[0])[j];
        if (this.i === 8192) {
          this.port.postMessage(this.b, [this.b.buffer]);
          this.b = new Float32Array(8192);
          this.i = 0;
        }
      }
    return true;
  }
}
registerProcessor("voice", Voice);
registerProcessor("capture", Capture);
