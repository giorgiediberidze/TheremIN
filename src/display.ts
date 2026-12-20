import * as cam from "./camera";
import { player as p } from "./camera";
import { s, tr } from "./settings";
import { hz, note, flatNote, solfege, inZones } from "./music";
export function draw(
  canvas: HTMLCanvasElement,
  t: number,
  meter?: AnalyserNode,
  wave?: Uint8Array<ArrayBuffer>,
) {
  const ctx = canvas.getContext("2d")!,
    w = canvas.clientWidth,
    h = canvas.clientHeight,
    r = window.devicePixelRatio;
  if (
    canvas.width !== Math.round(w * r) ||
    canvas.height !== Math.round(h * r)
  ) {
    canvas.width = Math.round(w * r);
    canvas.height = Math.round(h * r);
  }
  ctx.setTransform(r, 0, 0, r, 0, 0);
  ctx.clearRect(0, 0, w, h);
  if (!meter) {
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < 76; i++) {
      const q = i / 76;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 2) {
        const u = x / w,
          v = u * 10 - 5,
          amp = Math.exp(-v * v * 0.092);
        const y =
          h *
          (0.5 +
            amp *
              (0.34 *
                Math.sin(6 * u + 2.8 * q + t * 0.00048) *
                Math.cos(7 * u - 2 * q) +
                0.12 * Math.sin(13 * u + q + t * 0.00032)) +
            0.08 * Math.sin(16 * u + 3 * q));
        ctx.lineTo(x, y);
      }
      ctx.strokeStyle = "rgba(240,182,104," + (0.07 + 0.36 * q ** 6) + ")";
      ctx.lineWidth = 0.85;
      ctx.stroke();
    }
    ctx.globalCompositeOperation = "source-over";
    return;
  }
  const gold = "#eac486",
    muted = "#998e7d",
    white = "#f9eedb";
  const line = (x: number, y: number, a: number, b: number, color: string) => {
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(a, b);
    ctx.stroke();
  };
  const label = (
    str: string,
    x: number,
    y: number,
    size = 12,
    color = muted,
    font = "monospace",
  ) => {
    ctx.font = size + "px " + font;
    ctx.fillStyle = color;
    ctx.textAlign = "center";
    ctx.fillText(str, x, y);
  };
  if (cam.source === "camera" && s.preview && cam.video.readyState >= 2) {
    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(cam.video, 0, 0, w, h);
    ctx.restore();
  }
  if (cam.source === "camera" && s.marks)
    for (const hand of cam.hands) {
      for (const l of hand.l) {
        ctx.fillStyle = gold;
        ctx.beginPath();
        ctx.arc(w * (1 - l.x), h * l.y, 2, 0, 7);
        ctx.fill();
      }
    }
  if (s.blind) return;
  const n = p.pitch,
    diff = Math.round((n - Math.round(n)) * 100),
    active = p.g > 0;
  const col = active && Math.abs(diff) <= 5 ? "#bfedca" : gold;
  const X = (m: number) => 24 + ((w - 48) * (m - s.low)) / (s.high - s.low);
  const zones = inZones(s);
  const font = '"Noto Sans Georgian",sans-serif';
  if (zones) {
    label(
      solfege(n).replace("♭", " ბემოლი"),
      w / 2,
      80,
      Math.min(50, w / 6.5),
      active ? white : muted,
      font,
    );
    label(flatNote(n), w / 2, 103, 16, gold);
  } else label(note(n), w / 2, 91, 77, active ? white : muted, "Georgia");
  label(
    hz(n, s.tuning).toFixed(2) +
      " Hz    " +
      (diff > 0 ? "+" : "") +
      diff +
      " ct",
    w / 2,
    119,
    14,
    col,
  );
  for (let i = -50; i <= 50; i += 5)
    line(w / 2 + i * 2.5, 134, w / 2 + i * 2.5, i % 25 ? 140 : 146, muted);
  const needle = w / 2 + diff * 2.5;
  line(needle, 131, needle, 149, col);
  if (wave) {
    meter.getByteTimeDomainData(wave);
    ctx.beginPath();
    for (let x = 0; x < w; x++)
      ctx.lineTo(
        x,
        h * 0.62 + (wave[Math.floor((x * wave.length) / w)] - 128) * 1.2,
      );
    ctx.strokeStyle = "#eaca8e94";
    ctx.stroke();
  }
  if (zones) {
    const width = (w - 48) / (s.high - s.low + 1);
    for (let i = s.low; i <= s.high; i++) {
      const left = 24 + width * (i - s.low),
        center = left + width / 2;
      const selected = i === n;
      ctx.fillStyle = selected
        ? gold
        : solfege(i).includes("♭")
          ? "#090909"
          : "#393632";
      ctx.fillRect(left + 1, h - 68, width - 2, 63);
      const ink = selected ? "#151313" : white;
      if (width > 40)
        label(solfege(i), center, h - 40, Math.min(17, width / 3.6), ink, font);
      if (width > 19 || selected)
        label(
          flatNote(i),
          center,
          h - (width > 40 ? 16 : 32),
          Math.min(13, width * 0.45),
          ink,
        );
    }
    const cursor = 24 + width * (p.m - s.low + 0.5);
    line(cursor, h - 90, cursor, h - 69, white);
  } else {
    if (s.mode === 3) {
      const half = (X(s.low + 1) - X(s.low)) / 2;
      ctx.fillStyle = "#eac48622";
      ctx.fillRect(X(n) - half, h - 68, half * 2, 66);
      // The thin line follows the continuous pitch underneath the held note.
      line(X(p.m), h - 87, X(p.m), h - 67, white);
    }
    for (let i = s.low; i <= s.high; i++) {
      const x = X(i),
        oct = i % 12 === 0;
      line(x, h - 61, x, h - (oct ? 30 : 47), oct ? gold : muted);
      if (
        oct ||
        (s.mode === 3 && (w - 48) / (s.high - s.low) > 33) ||
        (w / (s.high - s.low) > 25 && !note(i).includes("♯"))
      )
        label(note(i), x, h - 12, 11, oct ? gold : muted);
    }
    ctx.shadowColor = col;
    ctx.shadowBlur = 12;
    line(X(n), h - 97, X(n), h - 32, col);
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(X(n), h - 61, 5, 0, 7);
    ctx.fill();
    ctx.shadowBlur = 0;
  }
  for (let i = 0; i < 25; i++)
    line(
      9,
      h - 80 - i * 7,
      18,
      h - 80 - i * 7,
      i < p.g * 25 ? gold : "#443d33",
    );
  line(w - 14, 24, w - 14, h - 78, gold);
  line(10, h - 71, 75, h - 71, gold);
  if (w > 620) {
    label(tr("VOLUME|ხმა"), 65, 34);
    label(tr("PITCH|ნოტი"), w - 65, 34);
  }
}
