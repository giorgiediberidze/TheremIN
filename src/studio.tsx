import { useEffect, useState, useRef } from "react";
import { s, tr } from "./settings";
import { engine, track } from "./audio";
import { names, note, scales } from "./music";
import { player } from "./camera";
type Props = {
  audio: Awaited<ReturnType<typeof engine>>;
  controls: (keys: string) => React.ReactNode;
  change: (p: Record<string, any>) => void;
};
const db = new Promise<IDBDatabase>((resolve, reject) => {
  const r = indexedDB.open("aether", 1);
  r.onupgradeneeded = () =>
    r.result.createObjectStore("takes", { keyPath: "id" });
  r.onsuccess = () => resolve(r.result);
  r.onerror = () => reject(r.error);
});
type Take = { id: number; name: string; blob: Blob };
function Clip({
  take,
  edit,
}: {
  take: Take;
  edit: (t: Take, del?: boolean) => void;
}) {
  const [url, set] = useState("");
  useEffect(() => {
    const u = URL.createObjectURL(take.blob);
    set(u);
    return () => URL.revokeObjectURL(u);
  }, [take.blob]);
  return (
    <div className="row">
      <input
        aria-label="Recording name"
        value={take.name}
        onChange={(e) => edit({ ...take, name: e.target.value })}
      />
      <audio controls src={url} />
      <a href={url} download={take.name + ".wav"}>
        ↓ WAV
      </a>
      <button onClick={() => edit(take, true)}>{tr("Delete|წაშლა")}</button>
    </div>
  );
}
export function Studio({ audio, controls, change }: Props) {
  const [takes, set] = useState<Take[]>([]),
    [error, err] = useState(""),
    [bits, bit] = useState(24),
    [channel, ch] = useState(2),
    [recording, rec] = useState(0),
    [metro, click] = useState(false),
    [a, A] = useState(0),
    [b, B] = useState(0),
    [until, count] = useState(0),
    [file, name] = useState(""),
    [, refresh] = useState(0);
  const stop = useRef<() => void>(() => {}),
    wave = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    track.onpause =
      track.onseeked =
      track.onloadedmetadata =
        () => refresh(Date.now());
    db.then((d) => {
      const r = d.transaction("takes").objectStore("takes").getAll();
      r.onsuccess = () => set(r.result.reverse());
    }).catch((e) => err(String(e)));
  }, []);
  function edit(t: Take, del = false) {
    set((list) =>
      [...list.filter((i) => i.id !== t.id), ...(del ? [] : [t])].sort(
        (x, y) => y.id - x.id,
      ),
    );
    db.then((d) => {
      const store = d.transaction("takes", "readwrite").objectStore("takes");
      const r = del ? store.delete(t.id) : store.put(t);
      r.onerror = () => err(String(r.error));
    }).catch((e) => err(String(e)));
  }
  useEffect(() => {
    if (metro) {
      const id = setInterval(
        () => audio.reference(86, 0.04, true),
        60000 / s.bpm,
      );
      return () => clearInterval(id);
    }
  }, [metro, s.bpm]);
  const play = () =>
    track
      .play()
      .then(() => refresh(Date.now()))
      .catch((e) => err(String(e)));
  useEffect(() => {
    const id = setInterval(() => {
      if (until && Date.now() >= until) {
        count(0);
        play();
      }
      if (
        s.loop &&
        (b || track.duration) > a &&
        track.currentTime >= (b || track.duration) - 0.015 &&
        (!track.paused || track.ended)
      ) {
        track.currentTime = a;
        play();
      }
      if (recording || until || !track.paused) refresh(Date.now());
    }, 40);
    return () => clearInterval(id);
  }, [a, b, until, recording]);
  return (
    <>
      <h3>{tr("Backing track|ფონოგრამა")}</h3>
      <div className="row">
        <label className="btn">
          {file || tr("Load MP3 / WAV|ჩატვირთე MP3 / WAV")}
          <input
            hidden
            type="file"
            accept="audio/*"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              count(0);
              track.pause();
              URL.revokeObjectURL(track.src);
              track.src = URL.createObjectURL(f);
              track.playbackRate = s.speed / 100;
              name(f.name);
              A(0);
              B(0);
              err("");
              try {
                const data = (
                  await audio.c.decodeAudioData(await f.arrayBuffer())
                ).getChannelData(0);
                const ctx = wave.current!.getContext("2d")!;
                ctx.clearRect(0, 0, 1000, 60);
                ctx.fillStyle = "#d8b57c";
                for (let i = 0; i < 1000; i++) {
                  let peak = 0;
                  for (
                    let j = Math.floor((i * data.length) / 1000);
                    j < ((i + 1) * data.length) / 1000;
                    j += 4
                  )
                    peak = Math.max(peak, Math.abs(data[j]));
                  ctx.fillRect(i, 30 - peak * 30, 1, 60 * peak);
                }
              } catch (e) {
                err(String(e));
              }
            }}
          />
        </label>
        <button
          disabled={!file}
          onClick={() => {
            if (until) count(0);
            else if (!track.paused) track.pause();
            else if (s.count) count(Date.now() + 1000 * s.count);
            else play();
          }}
        >
          {until
            ? Math.ceil((until - Date.now()) / 1000)
            : track.paused
              ? "▶"
              : "Ⅱ"}
        </button>
        <button
          onClick={() => change({ loop: !s.loop })}
          className={s.loop ? "on" : ""}
        >
          ↻ {tr("Loop|გამეორება")}
        </button>
        <button onClick={() => A(track.currentTime)}>A {a.toFixed(1)}</button>
        <button onClick={() => B(track.currentTime)}>B {b.toFixed(1)}</button>
        <button
          onClick={() => {
            A(0);
            B(0);
          }}
        >
          ↺ AB
        </button>
        <button className={metro ? "on" : ""} onClick={() => click(!metro)}>
          {tr("Metronome|მეტრონომი")}
        </button>
      </div>
      <div style={{ position: "relative" }}>
        <canvas ref={wave} width="1000" height="60" />
        <input
          aria-label="Seek"
          type="range"
          style={{ position: "absolute", left: 0, top: "35%", width: "100%" }}
          min={0}
          max={track.duration || 1}
          step=".01"
          value={track.currentTime}
          onChange={(e) => (track.currentTime = +e.target.value)}
        />
      </div>
      {controls("back speed count bpm")}
      <h3>{tr("Recording library|ჩანაწერები")}</h3>
      <div className="row">
        <select
          disabled={!!recording}
          value={channel}
          onChange={(e) => ch(+e.target.value)}
        >
          {[
            "Dry|ეფექტების გარეშე",
            "Instrument + FX|ინსტრუმენტი და ეფექტები",
            "Full mix|სრული მიქსი",
            "Backing only|მხოლოდ ფონოგრამა",
          ].map((x, i) => (
            <option key={x} value={i}>
              {tr(x)}
            </option>
          ))}
        </select>
        <select
          disabled={!!recording}
          value={bits}
          onChange={(e) => bit(+e.target.value)}
        >
          <option value={16}>16 bit</option>
          <option value={24}>24 bit</option>
        </select>
        <button
          className={recording ? "gold recording" : "gold"}
          onClick={() => {
            if (recording) {
              stop.current();
              rec(0);
            } else {
              rec(Date.now());
              window.scrollTo(0, 0);
              stop.current = audio.record(channel, bits, (blob) =>
                edit({
                  id: Date.now(),
                  name: "AETHER " + new Date().toLocaleTimeString(),
                  blob,
                }),
              );
            }
          }}
        >
          {recording
            ? "■ " + Math.floor((Date.now() - recording) / 1000) + " s"
            : "● " + tr("Record|ჩაწერა")}
        </button>
      </div>
      {error}
      {takes.map((t) => (
        <Clip key={t.id} take={t} edit={edit} />
      ))}
    </>
  );
}
export function Practice({ audio, change }: Props) {
  const [generation, restart] = useState(0),
    [mode, set] = useState(0),
    [base, key] = useState(60),
    [target, aim] = useState(60),
    [interval, dist] = useState(7),
    [drone, hold] = useState(false),
    [stats, report] = useState(""),
    index = useRef(0);
  function next(reset = false) {
    if (reset) index.current = 0;
    const seq = [
      [0, 5, 2, 7, 4, 9],
      [0, interval],
      scales[0].split(" ").map(Number).concat(12),
      [0],
      [0],
      [0, 12],
      [0, 3, 7, 10, 8, 7, 3, 5, 2, 0],
    ][mode];
    const n = base + seq[index.current++ % seq.length];
    aim(n);
    restart((x) => x + 1);
    audio.reference(n);
  }
  useEffect(() => {
    if (drone) return audio.reference(target, 3600);
  }, [target, drone]);
  useEffect(() => {
    const start = performance.now(),
      history: number[] = [];
    let hit = 0,
      good = 0,
      total = 0;
    const id = setInterval(() => {
      if (!player.g) return;
      const delta = 100 * (player.pitch - target);
      history.push(delta);
      if (history.length > 40) history.shift();
      if (Math.abs(delta) < 15) {
        good++;
        if (!hit) hit = performance.now() - start;
      }
      total++;
      const mean = history.reduce((a, b) => a + b) / history.length;
      report(
        note(player.pitch) +
          " · " +
          Math.round(delta) +
          " ct · " +
          tr("First hit|პირველი დამთხვევა") +
          " " +
          (hit ? (hit / 1000).toFixed(2) + " s" : "—") +
          " · σ " +
          Math.sqrt(
            history.reduce((a, x) => a + (x - mean) ** 2, 0) / history.length,
          ).toFixed(1) +
          " ct · " +
          Math.round((100 * good) / total) +
          "%",
      );
    }, 50);
    report("");
    return () => clearInterval(id);
  }, [target, mode, base, generation]);
  return (
    <>
      <div className="row">
        <select
          value={mode}
          onChange={(e) => {
            set(+e.target.value);
            index.current = 0;
          }}
        >
          {[
            "Match|დამთხვევა",
            "Intervals|ინტერვალები",
            "Major scale|მაჟორი",
            "Sustain|ბგერის შენარჩუნება",
            "Vibrato|ვიბრატო",
            "Glissando|გლისანდო",
            "Melody|მელოდია",
          ].map((n, i) => (
            <option key={n} value={i}>
              {tr(n)}
            </option>
          ))}
        </select>
        {mode === 1 && (
          <select value={interval} onChange={(e) => dist(+e.target.value)}>
            {Array.from({ length: 12 }, (_, i) => (
              <option key={i}>{i + 1}</option>
            ))}
          </select>
        )}
        <button onClick={() => next(true)}>▶ {tr("Begin|დაწყება")}</button>
        <button onClick={() => next()}>{tr("Next|შემდეგი")} →</button>
        <button onClick={() => audio.reference(target)}>
          ♫ {s.hide ? "?" : note(target)}
        </button>
        <button className={drone ? "on" : ""} onClick={() => hold(!drone)}>
          {tr("Drone|უწყვეტი ბგერა")}
        </button>
        <button onClick={() => change({ hide: !s.hide })}>
          {tr("Hide target|მიზნის დამალვა")} {s.hide ? "✓" : ""}
        </button>
      </div>
      <p>
        {tr(
          [
            "Match within ±15 cents|დაუმთხვიე ±15 ცენტის სიზუსტით",
            "Alternate between the two notes|მონაცვლეობით დაუკარი ორი ნოტი",
            "Ascend one octave|აიარე ერთი ოქტავა",
            "Minimize σ for 2 seconds|შეამცირე რხევა ორი წამის განმავლობაში",
            "Oscillate evenly around the note|თანაბრად არხიე ბგერა ნოტის გარშემო",
            "Glide between octave endpoints|მდორედ გადადი ოქტავის ერთი ბოლოდან მეორეზე",
            "Echo each phrase one note at a time|გაიმეორე ფრაზა ნოტებად",
          ][mode],
        )}
      </p>
      <p>{s.hide ? "♫" : stats}</p>
      <div className="piano">
        {Array.from({ length: 25 }, (_, i) => 48 + i).map((n) => (
          <button
            className={names[n % 12].includes("♯") ? "black" : ""}
            key={n}
            onClick={() => {
              key(n);
              aim(n);
              index.current = 0;
              audio.reference(n, 1.7, true);
            }}
          >
            {note(n)}
          </button>
        ))}
      </div>
    </>
  );
}
