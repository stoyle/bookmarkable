import assert from "node:assert/strict";

Deno.test("Bookmarkable can launch from the Home Screen as a standalone app", async () => {
  const app = await Deno.readTextFile(
    new URL("../src/app.html", import.meta.url),
  );
  assert.match(
    app,
    /rel="manifest" href="\/app\.webmanifest"/,
  );
  assert.match(
    app,
    /rel="apple-touch-icon" href="\/apple-touch-icon\.png"/,
  );

  const assets = new URL("../static/", import.meta.url);
  const manifest = JSON.parse(
    await Deno.readTextFile(new URL("app.webmanifest", assets)),
  );
  assert.equal(manifest.name, "Bookmarkable");
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.start_url, "./");
  assert.equal(manifest.scope, "./");

  for (const size of [180, 192, 512]) {
    const icon = size === 180
      ? { src: "apple-touch-icon.png" }
      : manifest.icons.find((icon: { sizes: string }) =>
        icon.sizes === `${size}x${size}`
      );
    assert.ok(icon, `Missing ${size}px icon`);
    const png = await Deno.readFile(new URL(icon.src, assets));
    assert.equal(new TextDecoder().decode(png.subarray(12, 16)), "IHDR");
    const header = new DataView(png.buffer, png.byteOffset, png.byteLength);
    assert.equal(header.getUint32(16), size);
    assert.equal(header.getUint32(20), size);
  }
});
