import sharp from "sharp";
import { mkdir } from "node:fs/promises";
await mkdir("public/icons", { recursive: true });
for (const size of [192, 512, 180]) {
  await sharp("public/favicon.svg")
    .resize(size, size)
    .png()
    .toFile(
      "public/icons/" +
        (size === 180 ? "apple-touch-icon" : "pwa-" + size + "x" + size) +
        ".png",
    );
}
await sharp("public/favicon.svg")
  .resize(420, 420)
  .extend({ top: 46, bottom: 46, left: 46, right: 46, background: "white" })
  .png()
  .toFile("public/icons/maskable-512x512.png");
