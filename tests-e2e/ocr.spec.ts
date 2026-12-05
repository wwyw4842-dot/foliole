import { expect, test } from "./fixtures";

test("reads an image through the packaged offscreen OCR worker", async ({ page, extensionId }) => {
  await page.goto(`chrome-extension://${extensionId}/src/popup/popup.html`);
  const response = await page.evaluate(() => {
    const image = document.createElement("canvas");
    image.width = 850;
    image.height = 150;
    const ctx = image.getContext("2d")!;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, image.width, image.height);
    ctx.fillStyle = "black";
    ctx.font = "48px sans-serif";
    ctx.fillText("Foliole reads this sentence.", 35, 94);
    return chrome.runtime.sendMessage({
      type: "ocr:recognize",
      payload: { src: image.toDataURL("image/png"), lang: "eng" },
    });
  });
  expect(response).toEqual({ ok: true, data: { text: "Foliole reads this sentence." } });
});
