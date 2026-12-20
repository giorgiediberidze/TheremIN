import assert from "node:assert/strict";
import { createServer } from "vite";
const server = await createServer({
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false },
  appType: "custom",
});
try {
  globalThis.Audio = class {};
  const { wav } = await server.ssrLoadModule("/src/audio.ts");
  for (const bits of [16, 24]) {
    const bytes = bits / 8;
    const data = Buffer.from(
      await wav(
        [new Float32Array([0, 0.5]), new Float32Array([-1, 1])],
        48000,
        bits,
      ).arrayBuffer(),
    );
    assert.equal(data.toString("ascii", 0, 4), "RIFF");
    assert.equal(data.readUInt16LE(20), 1);
    assert.equal(data.readUInt16LE(22), 2);
    assert.equal(data.readUInt32LE(24), 48000);
    assert.equal(data.readUInt32LE(28), 48000 * bytes * 2);
    assert.equal(data.readUInt16LE(34), bits);
    assert.equal(data.readUInt32LE(40), bytes * 4);
    assert.equal(data.readIntLE(44 + 2 * bytes, bytes), 1 - 2 ** (bits - 1));
    assert.equal(data.readIntLE(44 + 3 * bytes, bytes), 2 ** (bits - 1) - 1);
    console.log(bits, "bit PCM passed");
  }
} finally {
  await server.close();
}
