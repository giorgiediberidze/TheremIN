import { hand, Player, type Hand, type Point } from "./music";
import { s, tr } from "./settings";
export const player = new Player(),
  video = document.createElement("video");
video.muted = true;
video.playsInline = true;
export let hands: Hand[] = [],
  fps = 0,
  ms = 0,
  status = "",
  source = "",
  step = -1,
  remaining = 0;
let worker: Worker | undefined,
  stream: MediaStream | undefined,
  session = 0,
  last = 0,
  frames = 0,
  started = 0,
  stamp = 0,
  samples: number[] = [],
  values: number[] = [],
  old = {};
let pitch: Hand | undefined, volume: Hand | undefined;
export function calibrate() {
  if (step >= 0) return;
  old = {
    bounds: s.bounds,
    stability: s.stability,
    sensitivity: s.sensitivity,
  };
  step = 0;
  stamp = 0;
  samples = [];
  values = [];
}
export function finish(save: boolean) {
  if (!save) Object.assign(s, old);
  step = -1;
  player.reset();
}
export const instructions = [
  "Show your hands|აჩვენე ხელები",
  "Hold lowest pitch|მონიშნე ყველაზე დაბალი ნოტი",
  "Hold highest pitch|მონიშნე ყველაზე მაღალი ნოტი",
  "Hold minimum volume|მონიშნე მინიმალური ხმა",
  "Hold maximum volume|მონიშნე მაქსიმალური ხმა",
  "Hold still|ხელი უძრავად გააჩერე",
  "Try playing|სცადე დაკვრა",
];
function processHands(list: Hand[], time: number) {
  hands = list.sort((a, b) => a.center - b.center);
  if (s.left) hands.reverse();
  if (s.one) pitch = volume = hands.at(-1);
  else if (hands.length === 2) {
    // Near overlap, keep the assignment that moves both palms least.
    const [a, b] = hands;
    const dist = (l: Hand, r: Hand) =>
      Math.hypot(l.center - r.center, l.y - r.y);
    if (
      pitch &&
      volume &&
      time - last < 180 &&
      Math.abs(a.center - b.center) < 0.16 &&
      dist(a, pitch) + dist(b, volume) < dist(a, volume) + dist(b, pitch)
    )
      [pitch, volume] = hands;
    else [volume, pitch] = hands;
  } else {
    const h = hands[0];
    const right = h && (s.left ? h.center < 0.5 : h.center >= 0.5);
    const nearest =
      h && pitch && volume && time - last < 150
        ? Math.abs(h.center - pitch.center) < Math.abs(h.center - volume.center)
        : right;
    pitch = nearest ? h : undefined;
    volume = nearest ? undefined : h;
  }
  last = time;
  if (step >= 0 && step < 6) {
    if (!pitch || !volume) {
      stamp = 0;
      samples = [];
      remaining = 3;
      player.g = 0;
      return;
    }
    if (!stamp) stamp = time;
    remaining = Math.ceil(3 - (time - stamp) / 1000);
    if (remaining <= 2)
      samples.push(step === 3 || step === 4 ? volume.y : pitch.x);
    if (remaining <= 0 && samples.length >= 3) {
      const mean = samples.reduce((a, b) => a + b) / samples.length;
      if (step === 5) {
        const noise = Math.sqrt(
          samples.reduce((a, x) => a + (x - mean) ** 2, 0) / samples.length,
        );
        s.bounds = values;
        s.stability = Math.round(Math.min(85, 22 + noise * 4000));
        s.sensitivity = Math.round(100 - Math.min(12, noise * 800));
      } else if (step) values[step - 1] = mean;
      step++;
      if (
        (step === 3 && values[1] - values[0] < 0.22) ||
        (step === 5 && values[3] - values[2] < 0.08)
      ) {
        step -= 2;
        status = tr(
          "Move farther apart and retry|გაიმეორე უფრო ფართო მოძრაობით",
        );
      } else status = "";
      stamp = 0;
      samples = [];
    }
    player.g = 0;
    return;
  }
  player.update(pitch, volume, s, time);
}
export function stop() {
  player.reset();
  session++;
  worker?.terminate();
  stream?.getTracks().forEach((t) => t.stop());
  video.srcObject = null;
  if (step >= 0) finish(false);
  hands = [];
  pitch = volume = undefined;
  player.g = 0;
  source = "";
  status = "";
  fps = ms = 0;
}
export function tick(t: number) {
  if (source === "sim" && t - last > 32) {
    const u = (t / 1000) % 10;
    const fake = (x: number, y: number) => ({
      x,
      y,
      center: x,
      l: [],
      score: 1,
      fist: u > 7 && u < 8,
      pinch: false,
    });
    if (step >= 0 && step < 6) {
      const x =
        step === 1 ? 0.47 : step === 2 ? 0.9 : 0.7 + 0.005 * Math.sin(t / 40);
      const y = step === 3 ? 0.22 : step === 4 ? 0.78 : 0.5;
      processHands([fake(0.22, y), fake(x, y)], t);
    } else
      processHands(
        u > 9
          ? []
          : [
              fake(0.22, 0.52 + 0.18 * Math.sin(u * 2)),
              fake(0.7 + 0.17 * Math.sin(u * 3), 0.52),
            ],
        t,
      );
  }
  if (source === "camera" && t - last > 200) {
    player.g = 0;
    if (hands.length) hands = [];
    if (step >= 0 && step < 6) {
      stamp = 0;
      samples = [];
    }
  }
}
export async function start(type: string, wizard = false) {
  stop();
  source = type;
  if (type !== "camera") return;
  const id = session;
  status = tr("Connecting…|დაკავშირება…");
  function fail(message: string) {
    if (id === session) {
      stop();
      source = "pad";
      status = message;
    }
  }
  try {
    const local = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        deviceId: s.device || undefined,
        height: { ideal: s.resolution },
        frameRate: { ideal: 60 },
      },
    });
    if (id !== session) {
      local.getTracks().forEach((t) => t.stop());
      return;
    }
    stream = local;
    video.srcObject = local;
    await video.play();
    if (id !== session) return;
    const w = (worker = new Worker(new URL("./tracker.ts", import.meta.url), {
      type: "module",
    }));
    let busy = false,
      prev = -1,
      width = 800;
    const frame = () => {
      if (session !== id) return;
      requestAnimationFrame(frame);
      if (busy || video.currentTime === prev || video.readyState < 2) return;
      prev = video.currentTime;
      busy = true;
      const time = performance.now();
      createImageBitmap(video, {
        resizeWidth: Math.min(video.videoWidth, width),
        resizeHeight: Math.round(
          (Math.min(video.videoWidth, width) * video.videoHeight) /
            video.videoWidth,
        ),
      })
        .then((image) =>
          id === session
            ? w.postMessage({ image, time }, [image])
            : image.close(),
        )
        .catch((e) => fail(String(e)));
    };
    w.onerror = (e) => fail(e.message || "Tracker error");
    w.onmessage = ({ data }) => {
      if (id !== session) return;
      if (data.error) return fail(data.error);
      if (data.ready) {
        status = "";
        if (wizard) calibrate();
        started = performance.now();
        frames = 0;
        frame();
        return;
      }
      busy = false;
      ms = data.ms;
      frames++;
      if (data.time - started > 1000) {
        fps = (1000 * frames) / (data.time - started);
        started = data.time;
        frames = 0;
        width = ms > 32 ? 480 : ms < 19 ? 800 : width;
      }
      if (performance.now() - data.time < 200)
        processHands(
          data.hands.map((l: Point[], i: number) =>
            hand(l, data.labels[i].score, s.point),
          ),
          data.time,
        );
    };
    w.postMessage({ base: new URL(".", location.href).href });
  } catch (e) {
    fail(String(e));
  }
}
