import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import { resolve, sep } from "node:path";
import test from "node:test";
import { JSDOM } from "jsdom";

const dist = resolve("dist");
const manifest = JSON.parse(await readFile(resolve(dist, "manifest.json"), "utf8"));
const origin = "chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/";

function packagedFile(reference, base = origin) {
  const url = new URL(reference, base);
  assert.equal(url.protocol + "//" + url.host + "/", origin, `External build asset: ${url.href}`);
  const file = resolve(dist, "." + decodeURIComponent(url.pathname));
  assert.ok(file.startsWith(dist + sep), `Asset outside extension root: ${reference}`);
  return file;
}

test("published manifest identifies Foliole, uses MV3 and matches the package version", async () => {
  const pkg = JSON.parse(await readFile("package.json", "utf8"));
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.version, pkg.version);
  assert.match(manifest.name, /^Foliole\b/);
});

test("each browser entry point and its startup assets resolve inside the extension", async () => {
  const pages = [manifest.action.default_popup, manifest.options_ui.page, manifest.side_panel.default_path];
  const all = new Set([packagedFile(manifest.background.service_worker)]);
  for (const script of manifest.content_scripts) {
    for (const asset of [...script.js, ...(script.css ?? [])]) all.add(packagedFile(asset));
  }
  for (const page of pages) {
    const dom = new JSDOM(await readFile(packagedFile(page), "utf8"));
    const elements = dom.window.document.querySelectorAll('script[src], link[rel="stylesheet"][href], link[rel="modulepreload"][href]');
    assert.ok(dom.window.document.querySelector("script[src]"), `No entry script for ${page}`);
    for (const el of elements) {
      all.add(packagedFile(el.getAttribute("src") ?? el.getAttribute("href"), new URL(page, origin)));
    }
  }
  for (const file of all) assert.ok((await stat(file)).isFile(), `Missing build entry: ${file}`);
});

test("manifest icons exist at all four advertised dimensions", async () => {
  for (const size of [16, 32, 48, 128]) {
    const file = manifest.icons[size];
    const png = await readFile(packagedFile(file));
    assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", file);
    assert.equal(png.subarray(12, 16).toString("ascii"), "IHDR", file);
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [size, size], file);
  }
});

test("OCR worker and language packs are local, while content-script TS sources stay out of the package", async () => {
  const { readdir } = await import("node:fs/promises");
  const { createRequire } = await import("node:module");
  const require = createRequire(import.meta.url);
  for (const language of ["eng", "chi_sim"]) {
    const file = language + ".traineddata.gz";
    const expected = require.resolve(`@tesseract.js-data/${language}/4.0.0_best_int/${file}`);
    assert.deepEqual(await readFile(packagedFile("vendor/tesseract/lang/" + file)), await readFile(expected));
  }
  for (const name of ["tesseract.min.js", "worker.min.js", "tesseract-core.wasm.js"]) {
    assert.ok((await stat(packagedFile("vendor/tesseract/" + name))).size > 0);
  }
  const bubbleFiles = await readdir(packagedFile("src/content/bubble"));
  assert.ok(bubbleFiles.includes("bubble.css"));
  assert.ok(!bubbleFiles.some(name => /\.tsx?$/.test(name)));
});
