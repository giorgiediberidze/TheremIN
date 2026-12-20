import { FilesetResolver, HandLandmarker } from "@mediapipe/tasks-vision";
let model: HandLandmarker;
onmessage = async ({ data }) => {
  try {
    if (data.base) {
      model = await HandLandmarker.createFromOptions(
        await FilesetResolver.forVisionTasks(data.base + "wasm", true),
        {
          baseOptions: { modelAssetPath: data.base + "hand.task" },
          runningMode: "VIDEO",
          numHands: 2,
        },
      );
      postMessage({ ready: true });
      return;
    }
    const start = performance.now();
    const r = model.detectForVideo(data.image, data.time);
    postMessage({
      hands: r.landmarks,
      labels: r.handedness.map((h) => h[0]),
      ms: performance.now() - start,
      time: data.time,
    });
  } catch (e) {
    postMessage({ error: String(e) });
  } finally {
    data.image?.close();
  }
};
