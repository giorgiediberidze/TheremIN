# AETHER

A browser theremin for one or two hands. [ქართული ინსტრუქცია](PLAYING.ka.md)

## Run

Use Node 24 and npm. From the source directory run `npm ci`, then `npm run dev`. Open the localhost URL printed by Vite in current Chrome. Start Instrument requests video permission. Try without camera opens a touch and mouse surface. Hold and drag horizontally for pitch and vertically for loudness. Space toggles the output gate.

For a production build run `npm run build` (strict TypeScript and Vite). Run `npm run preview` for a local check at http://localhost:4173. To use the prebuilt ZIP without npm, extract it, open a terminal in the directory containing index.html and run `python3 -m http.server 4173 --bind 127.0.0.1`. On Windows use `py -m http.server 4173 --bind 127.0.0.1`.

Deploy the contents of dist together to an HTTPS static host. Preserve assets, wasm, hand.task and dsp.js alongside index.html. Use JavaScript MIME types for JS, application/wasm for WASM, and a trailing slash for a subdirectory URL. Allow same-origin workers, WebAssembly and camera access. Opening a file directly will fail. Model, fonts and runtime are served locally. Camera frames stay in the browser. Audio input is never requested. Changing origin creates a different storage library.

## Playing and calibration

Keep the hands separated in the mirrored view. The default right index moves right for higher pitch. Raise the left palm for more volume. Close it to silence the oscillator. A long reverb can still ring. Use Mute for immediate output silence. Start with modest speaker volume.

During first camera setup, show both hands and follow the six three-second prompts. Move only within a comfortable span. Hold the two pitch endpoints, then the two volume endpoints, then stay still. The last sample window estimates tremor. Test the suggested stability and sensitivity, confirm and use Tracking → Save profile. Recalibrate when changing camera, seating distance, tracking point or handedness. Select Simulation to repeat the synthetic ten-second sweep, fist and loss sequence. Its calibration uses fixed endpoints. Switch to a different input to end simulation.

Pure mode ignores assistance. Moving the assistance slider selects Assisted. Scale follows the nearest allowed pitch class. Custom entries are space-separated semitone offsets from the key, e.g. `0 3 5 7 10`. Aerial Piano rounds to semitones. Portamento sets glide time. Double-click a slider label to reset it. To duplicate a sound load it, adjust effects and save under a new name. Saving the same name replaces that entry. Depth zero disables automatic vibrato. Set mix controls to zero to disable effects, EQ to zero for flat response. LP and HP have separate bypasses.

Practice uses the piano key as the starting note. Begin starts a sequence and Next advances it. Accuracy counts sounding samples within 15 cents. Sigma measures pitch variation in cents over the most recent 40 sounding samples. Hide target and By ear remove visual cues. The melody is original.

Studio accepts browser-decodable files. Place A and B with the seek bar, then enable loop. The countdown applies to backing playback. Choose the recording bus before recording. Stop and save WAV locally before clearing browser data. Full mix includes reference and metronome signals. Playback of previously saved clips is separate.

## Implementation

- src/main.tsx and src/display.ts render React controls, pointer input, meter, note ruler and canvas. The tuner displays the commanded pitch before DSP modulation. The waveform measures the processed instrument.
- src/camera.ts and src/tracker.ts run MediaPipe Hand Landmarker on a dedicated module worker with one frame in flight. The preview can be hidden. Handedness scores are classifier outputs. FPS counts processed frames and ms measures inference. Audio ms uses AudioContext.baseLatency when available. It excludes camera delay and speaker latency.
- src/music.ts maps normalized coordinates to fractional MIDI. Frequency is A4 × 2^((m−69)/12). The adaptive one-pole filter shortens its time constant as pitch error grows. The volume law is y^1.7. Pitch loss holds for up to 110 ms with a valid volume hand. Missing volume releases the voice. A stale stream is silenced after 200 ms.
- public/dsp.js runs a continuously phased additive oscillator and stereo capture processor. A half-frequency phase supplies the subharmonic. A sine recurrence generates partials. Coefficients fade toward zero near Nyquist. Gain, frequency and partial weights slew independently. A 320 ms message watchdog releases the voice on control stalls.
- src/audio.ts routes the oscillator through filters, saturation, tremolo and compression into parallel stereo chorus, feedback echo and convolution returns. Generated impulses vary by space. The instrument and backing feed separate gains and a shared dynamics limiter. The limiter is a high-ratio compressor, not a certified true-peak ceiling. The dry tap is before effects and master gain. WAV encoding clamps samples and writes interleaved little-endian PCM at the context rate.
- src/settings.ts stores settings and profiles in localStorage. src/studio.tsx manages IndexedDB takes, backing and exercises. Takes buffer in RAM until stopped. Keep sessions short enough for available RAM and browser quota.

## Validation and limitations

Run `npm test` for mapping, gestures, tracking loss and recovery, worklet samples, switching and watchdog checks. For browser tests, keep the production preview running on port 4173 and run `npm run test:browser`. Set CHROME to your Chromium executable if outside /usr/bin/chromium. The test uses Playwright with synthetic video and a temporary profile.

Verified in Linux Chromium with a virtual camera. The browser run exercised pointer synthesis, stereo 24-bit PCM with nonzero samples, reloading that WAV as backing, transport progress, preset selection, fullscreen, mobile width and touch input, simulated calibration, saved bounds after reload and local model inference. No uncaught browser errors in the passing run. MediaPipe writes a TensorFlow initialization info message to the error stream.

The cloud CPU processed only a few synthetic frames per second. 30 and 60 FPS remain unverified. A real camera is required to assess hand identity, occlusions, lighting, natural vibrato and end-to-end delay. Hands crossing can exchange roles. Browser scheduling affects the metronome and loop boundaries. Convolution changes may cause a brief tail change. Test on target Apple Silicon, Safari and Windows before live use. A long memory soak, exhaustive control and codec coverage, and listening tests on physical audio equipment remain outstanding.

MediaPipe JS and WASM come from @mediapipe/tasks-vision. See public/wasm/LICENSE and NOTICE. The [hand model](https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task) is the Google MediaPipe float16 v1 bundle. Georgian glyphs use Noto Sans Georgian via Fontsource.
