/** Rebuild the desktop Spark icon from the one canonical mark.
 * Run: node scripts/spark-icon.mjs && npm run tauri -- icon public/app-icons/spark.svg
 * Copy icons/icon.png as public/app-icons/spark-512.png and icons/128x128@2x.png
 * as public/app-icons/spark.png (from src-tauri/). Commit the generated desktop assets.
 */
import { readFileSync, writeFileSync } from "node:fs";
const mark = readFileSync(new URL("../src/assets/comet/spark.svg", import.meta.url), "utf8")
  .replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "").trim();
const tile = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect x="4" y="4" width="504" height="504" rx="112" fill="#F5F1E9"/>
  <rect x="4.5" y="4.5" width="503" height="503" rx="111.5" fill="none" stroke="#DED9D0"/>
  <g transform="translate(30 30) scale(4.52)" fill="#242424">
    ${mark}
  </g>
</svg>
`;
writeFileSync(new URL("../public/app-icons/spark.svg", import.meta.url), tile);
writeFileSync(new URL("../public/logo.svg", import.meta.url), tile);
