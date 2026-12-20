import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/noto-sans-georgian/georgian-400.css";
import "./style.css";
import { s, defaults, sliders, tr, preset, patchKeys } from "./settings";
import { voices, note, names, clamp, type Settings } from "./music";
import { engine, track } from "./audio";
import * as cam from "./camera";
import { player as p } from "./camera";
import { draw } from "./display";
import { Practice, Studio } from "./studio";
let audio: Awaited<ReturnType<typeof engine>> | undefined,
  wave: Uint8Array<ArrayBuffer>,
  muted = false,
  demo = 0,
  down = false;
const sources = ["camera", "pad", "sim"];
const choices = [
  "Camera|კამერა",
  "Mouse / Touch|მაუსი / შეხება",
  "Simulation|სიმულაცია",
];
function App() {
  const canvas = useRef<HTMLCanvasElement>(null),
    diagnostics = useRef<HTMLSpanElement>(null);
  const [live, show] = useState(false),
    [page, tab] = useState(-1),
    [help, guide] = useState(false),
    [hear, listen] = useState(false),
    [error, err] = useState(""),
    [devices, list] = useState<MediaDeviceInfo[]>([]),
    [, refresh] = useState(0);
  const update = () => refresh((i) => i + 1);
  function change(obj: Settings) {
    if (
      ["mode", "point", "low", "high", "bounds", "curve", "one", "left"].some(
        (k) => k in obj,
      )
    )
      p.reset();
    Object.assign(s, obj);
    if ("left" in obj && !s.one && !obj.bounds)
      s.bounds = [1 - s.bounds[1], 1 - s.bounds[0], ...s.bounds.slice(2)];
    if ("bounds" in obj) s.bounds = obj.bounds;
    if ("one" in obj && !("bounds" in obj))
      s.bounds = s.one
        ? [0.2, 0.8, 0.2, 0.8]
        : s.left
          ? [0.1, 0.53, 0.22, 0.78]
          : defaults.bounds;
    localStorage.aether = JSON.stringify(s);
    document.documentElement.lang = s.ka ? "ka" : "en";
    if ("speed" in obj) track.playbackRate = s.speed / 100;
    audio?.config(s);
    update();
  }
  async function boot(type: string) {
    try {
      audio ??= await engine();
      muted = false;
      audio.mute(false);
      await audio.c.resume();
      wave = new Uint8Array(audio.meter.fftSize);
      audio.config(s);
      if (type === "hear") {
        listen(true);
        demo = performance.now() + 3200;
        return;
      }
      demo = 0;
      show(true);
      await cam.start(type, type === "camera" && !s.calibrated);
      list(
        (
          (await navigator.mediaDevices?.enumerateDevices().catch(() => [])) ||
          []
        ).filter((d) => d.kind === "videoinput"),
      );
      update();
    } catch (e) {
      err(String(e));
    }
  }
  function mute(value: boolean) {
    muted = value;
    audio?.mute(value);
    if (value) {
      demo = 0;
      track.pause();
      document.querySelectorAll("audio").forEach((a) => a.pause());
    } else audio?.c.resume();
    update();
  }
  useEffect(() => {
    document.documentElement.lang = s.ka ? "ka" : "en";
    let frame = 0,
      last = "",
      prev = 0;
    function loop(t: number) {
      frame = requestAnimationFrame(loop);
      cam.tick(t);
      if (audio && (!live ? demo > 0 : true)) {
        const u = demo - t;
        audio.play(
          u > 0
            ? [60, 63, 67, 65][Math.min(3, Math.floor((3200 - u) / 800))]
            : p.pitch,
          u > 0 ? 0.52 : p.g,
        );
        if (u <= 0) demo = 0;
      }
      if (canvas.current)
        draw(canvas.current, t, live ? audio?.meter : undefined, wave);
      if (t - prev > 100 && diagnostics.current && audio) {
        prev = t;
        const c = audio.c;
        diagnostics.current.textContent =
          cam.source === "camera"
            ? [
                cam.video.videoWidth + "×" + cam.video.videoHeight,
                cam.fps.toFixed(1) + " fps",
                cam.ms.toFixed(1) + " ms",
                tr("Handedness|ხელის მხარე") +
                  " " +
                  cam.hands
                    .map((h) => Math.round(h.score * 100) + "%")
                    .join(" · "),
              ].join("  /  ")
            : cam.source === "sim"
              ? tr("Simulated hands|ხელების სიმულაცია")
              : tr(
                  "Drag to play   ↔ Pitch   ↕ Volume|დაკვრა — გაასრიალე   ↔ ნოტი   ↕ ხმა",
                );
        if (c.baseLatency)
          diagnostics.current.textContent +=
            "   ·   " +
            tr("Audio|აუდიო") +
            " " +
            (c.baseLatency * 1000).toFixed(1) +
            " ms";
      }
      const state = [
        cam.step,
        cam.remaining,
        cam.status,
        cam.source,
        audio?.c.state,
      ].join();
      if (last !== state) {
        last = state;
        update();
      }
    }
    frame = requestAnimationFrame(loop);
    const key = (e: KeyboardEvent) => {
      if (
        live &&
        e.code === "Space" &&
        !(
          e.target instanceof HTMLInputElement &&
          ["text", "file"].includes(e.target.type)
        )
      ) {
        e.preventDefault();
        if (!e.repeat) mute(!muted);
      }
    };
    const hidden = () => {
      if (document.hidden) {
        mute(true);
        down = false;
        p.g = 0;
      }
    };
    const exit = (e: PageTransitionEvent) => {
      cam.stop();
      if (!e.persisted) audio?.c.close();
      else cam.start("pad");
    };
    addEventListener("keydown", key);
    document.addEventListener("visibilitychange", hidden);
    addEventListener("pagehide", exit);
    return () => {
      cancelAnimationFrame(frame);
      removeEventListener("keydown", key);
      document.removeEventListener("visibilitychange", hidden);
      removeEventListener("pagehide", exit);
    };
  }, [live]);
  function controls(keys: string) {
    return (
      <div className="sliders">
        {keys.split(" ").map((k) => {
          const [label, min = 0, max = 100, unit = "%"] = sliders[k];
          return (
            <label key={k} onDoubleClick={() => change({ [k]: defaults[k] })}>
              {tr(label)}
              <output>
                {s[k]}
                {unit}
              </output>
              <input
                type="range"
                value={s[k]}
                min={min}
                max={max}
                onChange={(e) =>
                  change({
                    [k]: +e.target.value,
                    ...(k === "assist" ? { mode: 1 } : {}),
                  })
                }
              />
            </label>
          );
        })}
      </div>
    );
  }
  function select(k: string, label: string, options: string[], offset = 0) {
    return (
      <label>
        {tr(label)}{" "}
        <select
          value={s[k]}
          onChange={(e) => {
            const value = +e.target.value;
            change(
              k === "voice"
                ? preset(value)
                : k === "mode" && value === 1 && !s.assist
                  ? { mode: 1, assist: 35 }
                  : { [k]: value },
            );
          }}
        >
          {options.map((n, i) => (
            <option key={i} value={i + offset}>
              {tr(n)}
            </option>
          ))}
        </select>
      </label>
    );
  }
  const toggle = (k: string, label: string) => (
    <button className={s[k] ? "on" : ""} onClick={() => change({ [k]: !s[k] })}>
      {s[k] ? "✓ " : ""}
      {tr(label)}
    </button>
  );
  function library(k: string, keys: string[]) {
    function save(name?: string) {
      const next = prompt(tr("Name|სახელი"), name || "")?.trim();
      if (!next) return;
      const copy = { ...s[k] };
      if (name) delete copy[name];
      copy[next] = name
        ? s[k][name]
        : Object.fromEntries(keys.map((x) => [x, s[x]]));
      change({ [k]: copy });
    }
    return (
      <div className="row">
        <button onClick={() => save()}>
          ＋{" "}
          {tr(
            k === "sounds"
              ? "Save sound|ხმის შენახვა"
              : "Save profile|პროფილის შენახვა",
          )}
        </button>
        {Object.keys(s[k]).map((n) => (
          <span key={n}>
            <button onClick={() => change(s[k][n])}>{n}</button>
            <button title={tr("Rename|სახელის შეცვლა")} onClick={() => save(n)}>
              ✎
            </button>
          </span>
        ))}
      </div>
    );
  }
  const language = (
    <button onClick={() => change({ ka: !s.ka })}>
      {s.ka ? "EN" : "ქართული"}
    </button>
  );
  const voice = select("voice", "", voices);
  if (!live)
    return (
      <main className="welcome">
        <header>
          <b>∿　A E T H E R</b>
          {language}
        </header>
        <section>
          <small>{tr("VIRTUAL THEREMIN|ვირტუალური ტერემინი")}</small>
          <h1>AETHER</h1>
          <em>{tr("Play the air.|ააჟღერე ჰაერი.")}</em>
        </section>
        <canvas ref={canvas} />
        <div className="actions">
          <button className="gold" onClick={() => boot(sources[s.startup])}>
            {tr("Start Instrument|ინსტრუმენტის ჩართვა")}　→
          </button>
          <div className="row">
            <button
              onClick={() => {
                easyNotes(true);
                boot("camera");
              }}
            >
              ♫ დო · რე · მი — {tr("Hand notes|ხელით დაკვრა")}
            </button>
            <button onClick={() => boot("pad")}>
              {tr("Try without camera|სცადე კამერის გარეშე")}
            </button>
            <button onClick={() => boot("hear")}>
              ♫　{tr("Hear sound presets|მოუსმინე ტემბრებს")}
            </button>
            <button onClick={() => guide(!help)}>
              {tr("Learn how to play|როგორ დავუკრათ")}
            </button>
          </div>
          {hear && (
            <div>
              {voice}{" "}
              <button
                onClick={() => {
                  mute(false);
                  boot("hear");
                }}
              >
                ▶
              </button>
            </div>
          )}
          {help && (
            <p>
              <span className="demo">
                <i>↑</i> ♫ <i>→</i>
              </span>
              {tr(
                "Left hand ↑ louder · Close fist to mute. Right hand → higher · Gently oscillate for vibrato. In touch mode, drag across the display.|მარცხენა ხელი ↑ ხმა ძლიერდება. მუშტი შეკარი ხმის გასაჩერებლად. მარჯვენა ხელი → ნოტი მაღლდება. ვიბრატოსთვის მსუბუქად არხიე თითი. ეკრანზე დაკვრისას გაასრიალე თითი.",
              )}
            </p>
          )}
          {error}
        </div>
      </main>
    );
  function move(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!down || cam.source !== "pad") return;
    const r = e.currentTarget.getBoundingClientRect();
    const h = {
      x: clamp((e.clientX - r.left - 24) / (r.width - 48)),
      y: clamp(1 - (e.clientY - r.top) / r.height),
      fist: false,
      pinch: false,
      center: 0,
      score: 1,
      l: [],
    };
    p.update(h, h, s, performance.now(), true);
  }
  function release() {
    if (down) {
      down = false;
      p.g = 0;
    }
  }
  function easyNotes(start = false) {
    if (s.beforeEasy && !start) {
      change({ ...s.beforeEasy, beforeEasy: null });
      return;
    }
    const [a, b, c, d] = s.bounds;
    const bounds =
      b - a >= 0.28
        ? s.bounds
        : [...(s.one ? [0.2, 0.8] : s.left ? [0.1, 0.53] : [0.47, 0.9]), c, d];
    const easy = {
      low: 60,
      high: 72,
      point: 1,
      mode: 3,
      sensitivity: 100,
      stability: 65,
      curve: 0,
      fine: 0,
      dead: 0,
      glide: 7,
      bounds,
      blind: false,
      calibrated: !!s.calibrated,
    };
    const beforeEasy = Object.fromEntries(
      Object.keys(easy).map((k) => [k, s[k] ?? false]),
    );
    change({ ...easy, beforeEasy: s.beforeEasy || beforeEasy });
  }
  const range = s.high - s.low;
  return (
    <main>
      <header>
        <b>∿　A E T H E R</b>
        <div className="row">
          {language}
          <button
            onClick={() =>
              document.fullscreenElement
                ? document.exitFullscreen()
                : document.documentElement
                    .requestFullscreen()
                    .catch((e) => err(String(e)))
            }
          >
            ⛶
          </button>
          <button
            className={muted ? "gold" : "panic"}
            onClick={() => mute(!muted)}
          >
            {tr(muted ? "Unmute|ხმის აღდგენა" : "Mute|დადუმება")}　␣
          </button>
        </div>
      </header>
      <div className="row bar">
        {voice}
        {select("mode", "", [
          "Pure Theremin|თავისუფალი",
          "Assisted|დახმარებით",
          "Scale|კილო",
          "Aerial Piano|საჰაერო პიანინო",
        ])}
        <select
          value={range}
          onChange={(e) => {
            if (!+e.target.value) tab(0);
            else change({ high: s.low + +e.target.value });
          }}
        >
          {[12, 24, 36, 48, 60].map((i) => (
            <option disabled={s.low + i > 108} key={i} value={i}>
              {note(s.low)} – {note(s.low + i)}
            </option>
          ))}
          <option value={range % 12 || range > 60 ? range : 0}>
            {tr("Custom|სხვა")}
          </option>
        </select>
        <select value={cam.source} onChange={(e) => boot(e.target.value)}>
          {sources.map((x, i) => (
            <option key={x} value={x}>
              {tr(choices[i])}
            </option>
          ))}
        </select>
        <button
          disabled={cam.step >= 0}
          className={s.beforeEasy ? "on" : "easy"}
          onClick={() => easyNotes()}
        >
          {tr(
            s.beforeEasy
              ? "Restore settings|პარამეტრების დაბრუნება"
              : "Easy notes|მარტივი დაკვრა",
          )}
        </button>
        {toggle("blind", "By ear|სმენით")}
        {audio?.c.state !== "running" && (
          <button onClick={() => audio?.c.resume()}>▶ Audio</button>
        )}
      </div>
      {cam.source === "camera" && cam.step < 0 && (
        <div className="row">
          {s.beforeEasy && s.point === 1 && (
            <span>
              {tr(
                s.left
                  ? "Move the left palm sideways|მარცხენა ხელისგული ამოძრავე მარცხნივ და მარჯვნივ"
                  : "Move the right palm sideways|მარჯვენა ხელისგული ამოძრავე მარცხნივ და მარჯვნივ",
              )}
            </span>
          )}
          <button onClick={() => cam.calibrate()}>
            {tr("Recalibrate|ხელახლა დაკალიბრება")}
          </button>
        </div>
      )}
      {s.mode === 2 && (
        <div className="row">
          {select("key", "", names)}
          {select("scale", "", [
            "Major|მაჟორი",
            "Minor|მინორი",
            "Harmonic minor|ჰარმონიული მინორი",
            "Melodic minor|მელოდიური მინორი",
            "Major pentatonic|მაჟორული პენტატონიკა",
            "Minor pentatonic|მინორული პენტატონიკა",
            "Blues|ბლუზი",
            "Dorian|დორიული",
            "Phrygian|ფრიგიული",
            "Chromatic|ქრომატიული",
            "Custom|სხვა",
          ])}
          {s.scale === 10 && (
            <input
              type="text"
              value={s.custom}
              onChange={(e) => change({ custom: e.target.value })}
            />
          )}
        </div>
      )}
      <section className="display">
        <canvas
          ref={canvas}
          onPointerDown={(e) => {
            audio?.c.resume();
            if (cam.source === "pad") {
              e.currentTarget.setPointerCapture(e.pointerId);
              down = true;
              move(e);
            }
          }}
          onPointerMove={move}
          onLostPointerCapture={release}
          onPointerCancel={release}
          onPointerUp={release}
        />
        {cam.step >= 0 && (
          <aside>
            {tr(cam.instructions[cam.step])}　
            {cam.step < 6 ? (
              cam.remaining
            ) : (
              <>
                <span>
                  {tr("Sensitivity|მგრძნობელობა")} {s.sensitivity}% ·{" "}
                  {tr("Stability|სტაბილურობა")} {s.stability}%{" "}
                </span>
                <button
                  onClick={() => {
                    cam.finish(true);
                    change({ calibrated: true });
                  }}
                >
                  {tr("Confirm|დადასტურება")}
                </button>
              </>
            )}{" "}
            <button
              onClick={() => {
                cam.finish(false);
                update();
              }}
            >
              {tr("Skip|გამოტოვება")}
            </button>
          </aside>
        )}
      </section>
      <footer>
        <span ref={diagnostics} /> {cam.status} {error}
      </footer>
      {controls(
        "master sensitivity stability assist vib rich warmth reverb delay expression",
      )}
      <nav>
        {[
          "Pitch|ნოტები",
          "Sound & FX|ხმა და ეფექტები",
          "Tracking|კამერა",
          "Practice|ვარჯიში",
          "Studio|სტუდია",
        ].map((n, i) => (
          <button
            key={i}
            className={i === page ? "on" : ""}
            onClick={() => tab(i === page ? -1 : i)}
          >
            {tr(n)}
          </button>
        ))}
      </nav>
      {page === 0 && (
        <>
          <div className="row">
            {select(
              "low",
              "Low|ქვედა",
              Array.from({ length: s.high - 24 }, (_, i) => note(24 + i)),
              24,
            )}
            {select(
              "high",
              "High|ზედა",
              Array.from({ length: 108 - s.low }, (_, i) =>
                note(s.low + i + 1),
              ),
              s.low + 1,
            )}
            {select("curve", "", [
              "Linear|წრფივი",
              "Traditional|ტრადიციული",
              "Custom|სხვა",
            ])}
          </div>
          {controls(
            "tuning fine dead glide" + (s.curve === 2 ? " curvePower" : ""),
          )}
        </>
      )}
      {page === 1 && (
        <>
          {library("sounds", patchKeys)}
          <div className="row">
            {select("room", "", [
              "Small room|ოთახი",
              "Studio|სტუდია",
              "Concert hall|საკონცერტო დარბაზი",
              "Cathedral|ტაძარი",
              "Cinematic hall|დიდი დარბაზი",
              "Ambient space|ვრცელი სივრცე",
            ])}
            {toggle("limit", "Limiter|შემზღუდველი")}
            {toggle("bypassLP", "Bypass LP|LP გამორთვა")}
            {toggle("bypassHP", "Bypass HP|HP გამორთვა")}
          </div>
          {controls(
            "rate wait fade decay pre damp width chorus eq hp lp sat trem comp",
          )}
        </>
      )}
      {page === 2 && (
        <>
          <div className="row">
            {cam.source !== "pad" && (
              <button
                onClick={() => {
                  cam.calibrate();
                  window.scrollTo(0, 0);
                }}
              >
                {tr("Calibrate|კალიბრაცია")}
              </button>
            )}
            {toggle("one", "One hand|ერთი ხელი")}
            {toggle("left", "Left-handed|ცაცია")}
            {toggle("preview", "Preview|ვიდეო")}
            {toggle("marks", "Landmarks|წერტილები")}
            {toggle("fist", "Fist mute|მუშტით დადუმება")}
            {toggle("both", "Both fists|ორივე მუშტი")}
            {select("pinch", "Pinch|თითების შეერთება", [
              "Off|გამორთული",
              "Expression|ექსპრესია",
              "Mute|დადუმება",
            ])}
            {select("point", "", [
              "Index|საჩვენებელი",
              "Palm|ხელისგული",
              "Middle|შუა თითი",
              "Average|საშუალო",
            ])}
            <select
              value={s.device}
              onChange={(e) => {
                change({ device: e.target.value });
                boot("camera");
              }}
            >
              <option value="">{tr("Default camera|ძირითადი კამერა")}</option>
              {devices.map((d) => (
                <option key={d.deviceId} value={d.deviceId}>
                  {d.label}
                </option>
              ))}
            </select>
            <select
              value={s.resolution}
              onChange={(e) => {
                change({ resolution: +e.target.value });
                boot("camera");
              }}
            >
              {[480, 720, 1080].map((x) => (
                <option key={x} value={x}>
                  {x}p
                </option>
              ))}
            </select>
            {select("startup", "Start|ჩართვა", choices)}
          </div>
          {library("profiles", [
            "bounds",
            "point",
            "one",
            "left",
            "sensitivity",
            "stability",
          ])}
        </>
      )}
      <div hidden={page !== 3}>
        <Practice audio={audio!} controls={controls} change={change} />
      </div>
      <div hidden={page !== 4}>
        <Studio audio={audio!} controls={controls} change={change} />
      </div>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
