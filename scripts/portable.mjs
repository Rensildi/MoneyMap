import { readFile, writeFile, readdir } from "node:fs/promises";
const files = await readdir("portable/assets");
const get = (ext) =>
  readFile("portable/assets/" + files.find((f) => f.endsWith(ext)), "utf8");
const js = await get(".js");
const css = await get(".css");
const icon = await readFile("public/favicon.svg", "base64");
const template = await readFile("portable/index.html", "utf8");
const page = template
  .replace(/<link[^>]+>/g, "")
  .replace(/<script[^>]*><\/script>/g, "")
  .replace(
    "</head>",
    () =>
      '<link rel="icon" href="data:image/svg+xml;base64,' +
      icon +
      '"/><style>' +
      css +
      "</style></head>",
  )
  .replace(
    "</body>",
    () =>
      '<script type="module">' +
      js.replace(/<\/script/gi, "<\\/script") +
      "</script></body>",
  );
if (/(?:src|href)="\/assets\//.test(page))
  throw Error("Non-portable asset found");
await writeFile("portable/MoneyMap.html", page);
