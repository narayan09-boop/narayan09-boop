import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import subsetFont from 'subset-font';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FONTS_DIR = path.resolve(__dirname, '../../node_modules/@fontsource/jetbrains-mono/files');

let regularBufPromise = null;
let boldBufPromise = null;

async function loadFonts() {
  if (!regularBufPromise) {
    regularBufPromise = fs.readFile(path.join(FONTS_DIR, 'jetbrains-mono-latin-400-normal.woff2'));
    boldBufPromise = fs.readFile(path.join(FONTS_DIR, 'jetbrains-mono-latin-700-normal.woff2'));
  }
  const [regular, bold] = await Promise.all([regularBufPromise, boldBufPromise]);
  return { regular, bold };
}

export async function embedFontCss(regularText, boldText = '') {
  const { regular, bold } = await loadFonts();
  const regChars = Array.from(new Set((regularText + ' ').split(''))).join('');
  const boldChars = Array.from(new Set((boldText + ' ').split(''))).join('');

  const rules = [];

  if (regChars.length > 0) {
    const subReg = await subsetFont(regular, regChars, { targetFormat: 'woff2' });
    const b64 = Buffer.from(subReg).toString('base64');
    rules.push(
      `@font-face{font-family:'JetBrains Mono';font-style:normal;font-weight:400;src:url(data:font/woff2;base64,${b64}) format('woff2');}`
    );
  }

  if (boldChars.length > 0) {
    const subBold = await subsetFont(bold, boldChars, { targetFormat: 'woff2' });
    const b64 = Buffer.from(subBold).toString('base64');
    rules.push(
      `@font-face{font-family:'JetBrains Mono';font-style:normal;font-weight:700;src:url(data:font/woff2;base64,${b64}) format('woff2');}`
    );
  }

  return rules.join('');
}
