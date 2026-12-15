import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CARDS_DIR = path.join(__dirname, 'cards');
const PORT = Number(process.env.PORT || 4173);

async function validateCards() {
  const files = (await fs.readdir(CARDS_DIR)).filter((f) => f.endsWith('.svg')).sort();
  if (files.length === 0) {
    throw new Error('No SVG cards found in profile/cards/. Run node profile/render.mjs first.');
  }

  for (const file of files) {
    const full = path.join(CARDS_DIR, file);
    const content = await fs.readFile(full, 'utf8');
    if (!content.includes('<svg') || !content.includes('</svg>')) {
      throw new Error(`${file}: invalid SVG root`);
    }
    if (/<script\b/i.test(content)) {
      throw new Error(`${file}: contains forbidden <script> tag`);
    }
    if (/:hover\b/i.test(content)) {
      throw new Error(`${file}: contains forbidden :hover rule`);
    }
    // Verify librsvg can parse and rasterize the SVG without errors
    await sharp(Buffer.from(content)).png().toBuffer();
  }

  console.log(`Validated ${files.length} SVG cards successfully.`);
  return files;
}

function buildPreviewHtml(readmeHtml) {
  const buildColumn = (mode) => {
    const isDark = mode === 'dark';
    const bg = isDark ? '#0d1117' : '#ffffff';
    const border = isDark ? '#30363d' : '#d0d7de';
    const fg = isDark ? '#e6edf3' : '#1f2328';
    const muted = isDark ? '#8b949e' : '#656d76';

    const swapped = readmeHtml
      .replace(/<picture>[\s\S]*?<img\s+src="([^"]+)"([^>]*)>\s*<\/picture>/g, (_, src, rest) => {
        const modeSrc = src.replace(/-(light|dark)\.svg$/, `-${mode}.svg`);
        return `<img src="/${modeSrc}"${rest} />`;
      });

    return `
      <section class="gh-col" style="background:${bg};border:1px solid ${border};color:${fg}">
        <div class="gh-bar" style="border-bottom:1px solid ${border};color:${muted}">
          <span>README.md · <strong>${mode} mode</strong> (GitHub 896px width)</span>
        </div>
        <div class="gh-readme">
          ${swapped}
        </div>
      </section>
    `;
  };

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>GitHub Profile README Preview</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 24px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif;
      background: #161b22;
      color: #e6edf3;
    }
    .toolbar {
      max-width: 1840px;
      margin: 0 auto 20px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 16px;
      flex-wrap: wrap;
    }
    .toolbar h1 { margin: 0; font-size: 18px; }
    .toolbar p { margin: 0; color: #8b949e; font-size: 13px; }
    .grid {
      max-width: 1840px;
      margin: 0 auto;
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 896px), 1fr));
      gap: 24px;
      align-items: start;
    }
    .gh-col {
      width: 100%;
      max-width: 896px;
      margin: 0 auto;
      border-radius: 8px;
      overflow: hidden;
    }
    .gh-bar {
      padding: 10px 16px;
      font-size: 12px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    }
    .gh-readme {
      padding: 24px 32px;
    }
    .gh-readme p {
      margin: 0 0 12px;
      text-align: center;
      display: flex;
      justify-content: center;
      flex-wrap: wrap;
      gap: 1.5%;
    }
    .gh-readme p:last-child { margin-bottom: 0; }
    .gh-readme a {
      display: contents;
    }
    .gh-readme img {
      display: inline-block;
      height: auto;
      vertical-align: middle;
    }
    .gh-readme img[width="100%"] { width: 100%; }
    .gh-readme img[width="49%"] { width: 49.2%; }
    .gh-readme img[width="23%"] { width: 23.8%; }
  </style>
</head>
<body>
  <div class="toolbar">
    <h1>GitHub Profile README Preview (Light &amp; Dark)</h1>
    <p>Cards animate in a 12s build → hold → clear loop · Check face crop &amp; layout before pushing</p>
  </div>
  <main class="grid">
    ${buildColumn('dark')}
    ${buildColumn('light')}
  </main>
</body>
</html>`;
}

async function main() {
  await validateCards();
  if (process.argv.includes('--check-only')) {
    return;
  }

  const server = http.createServer(async (req, res) => {
    try {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      if (urlPath === '/' || urlPath === '/index.html') {
        const readmeHtml = await fs.readFile(path.join(ROOT, 'README.md'), 'utf8');
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(buildPreviewHtml(readmeHtml));
        return;
      }

      if (urlPath.startsWith('/profile/cards/') && urlPath.endsWith('.svg')) {
        const filePath = path.join(ROOT, urlPath.slice(1));
        if (!filePath.startsWith(CARDS_DIR)) {
          res.writeHead(403);
          res.end('Forbidden');
          return;
        }
        const svg = await fs.readFile(filePath, 'utf8');
        res.writeHead(200, { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(svg);
        return;
      }

      res.writeHead(404);
      res.end('Not found');
    } catch (err) {
      res.writeHead(500);
      res.end(err.message);
    }
  });

  server.listen(PORT, '127.0.0.1', () => {
    console.log(`Preview server running at http://127.0.0.1:${PORT}`);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
