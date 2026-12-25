// Fails the build when what a visitor downloads to open the app gets too big.
// Usually that means a page or a large library is imported directly instead of
// on demand (see src/lib/lazyPage.ts).
import { readFileSync, readdirSync } from "node:fs";
import { gzipSync } from "node:zlib";

const FIRST_LOAD_LIMIT_KB = 200;
const SINGLE_FILE_LIMIT_KB = 140;

const DIST = new URL("../dist/", import.meta.url);
const gzipKb = (path) => gzipSync(readFileSync(new URL(path, DIST))).length / 1024;

const html = readFileSync(new URL("index.html", DIST), "utf8");
const firstLoad = [...html.matchAll(/(?:src|href)="\/(assets\/[^"]+\.(?:js|css))"/g)].map((match) => match[1]);
if (firstLoad.length === 0) throw new Error("No scripts found in dist/index.html");

const problems = [];
const total = firstLoad.reduce((sum, file) => sum + gzipKb(file), 0);
console.log(`First load: ${total.toFixed(0)} KB compressed (limit ${FIRST_LOAD_LIMIT_KB} KB)`);
if (total > FIRST_LOAD_LIMIT_KB) problems.push(`First load is ${total.toFixed(0)} KB, over ${FIRST_LOAD_LIMIT_KB} KB.`);

for (const file of readdirSync(new URL("assets/", DIST)).filter((name) => name.endsWith(".js"))) {
  const size = gzipKb(`assets/${file}`);
  if (size > SINGLE_FILE_LIMIT_KB) problems.push(`${file} is ${size.toFixed(0)} KB, over ${SINGLE_FILE_LIMIT_KB} KB.`);
}

if (problems.length > 0) {
  console.error(problems.join("\n"));
  process.exit(1);
}
