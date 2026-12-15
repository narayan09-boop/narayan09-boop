import fs from 'node:fs/promises';
import sharp from 'sharp';

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function rgbToHex(r, g, b) {
  return (
    '#' +
    [r, g, b]
      .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
      .join('')
  );
}

function lerpColor(hexA, hexB, t) {
  const [r1, g1, b1] = hexToRgb(hexA);
  const [r2, g2, b2] = hexToRgb(hexB);
  return rgbToHex(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
}

export function buildSevenShades(squaresPalette) {
  // squaresPalette has 5 colors: [empty, c1, c2, c3, c4]
  const [, c1, c2, c3, c4] = squaresPalette;
  return [
    c1,
    lerpColor(c1, c2, 0.5),
    c2,
    lerpColor(c2, c3, 0.5),
    c3,
    lerpColor(c3, c4, 0.5),
    c4,
  ];
}

export async function buildAvatarGrid(avatarPath, size = 40) {
  try {
    await fs.access(avatarPath);
  } catch {
    return null;
  }

  const { data } = await sharp(avatarPath)
    .resize(size, size, { fit: 'cover', position: 'attention' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const pixels = [];
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const idx = (y * size + x) * 3;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      pixels.push({ x, y, r, g, b, lum });
    }
  }

  // Estimate background color from top corners & upper side edges
  const borderSamples = pixels.filter(
    (p) => (p.y < 3 && (p.x < 8 || p.x >= size - 8)) || (p.y < size * 0.65 && (p.x === 0 || p.x === size - 1))
  );
  const bg = borderSamples.reduce(
    (acc, p) => ({ r: acc.r + p.r, g: acc.g + p.g, b: acc.b + p.b, lum: acc.lum + p.lum }),
    { r: 0, g: 0, b: 0, lum: 0 }
  );
  const count = borderSamples.length || 1;
  bg.r /= count;
  bg.g /= count;
  bg.b /= count;
  bg.lum /= count;

  // Flood-fill background from top/side border so inner bright skin highlights aren't erased
  const isNearBg = (p) => {
    const dr = p.r - bg.r;
    const dg = p.g - bg.g;
    const db = p.b - bg.b;
    const dist = Math.sqrt(dr * dr + dg * dg + db * db);
    const stdBgThreshold = bg.lum > 0.72 ? 48 : 34;
    return dist < stdBgThreshold;
  };

  const bgMask = new Uint8Array(size * size);
  const queue = [];
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      if (y === 0 || x === 0 || x === size - 1) {
        const idx = y * size + x;
        if (isNearBg(pixels[idx])) {
          bgMask[idx] = 1;
          queue.push(idx);
        }
      }
    }
  }

  let head = 0;
  while (head < queue.length) {
    const idx = queue[head++];
    const x = idx % size;
    const y = Math.floor(idx / size);
    const neighbors = [
      [x - 1, y],
      [x + 1, y],
      [x, y - 1],
      [x, y + 1],
    ];
    for (const [nx, ny] of neighbors) {
      if (nx >= 0 && nx < size && ny >= 0 && ny < size) {
        const nIdx = ny * size + nx;
        if (!bgMask[nIdx] && isNearBg(pixels[nIdx])) {
          bgMask[nIdx] = 1;
          queue.push(nIdx);
        }
      }
    }
  }

  // Contrast-stretch foreground luminance
  const fgLums = pixels
    .filter((_, idx) => !bgMask[idx])
    .map((p) => p.lum)
    .sort((a, b) => a - b);

  const lowLum = fgLums.length > 20 ? fgLums[Math.floor(fgLums.length * 0.04)] : 0.05;
  const highLum = fgLums.length > 20 ? fgLums[Math.floor(fgLums.length * 0.96)] : 0.95;
  const span = Math.max(0.15, highLum - lowLum);

  return pixels.map((p, idx) => {
    if (bgMask[idx]) {
      return { x: p.x, y: p.y, level: 0 };
    }
    const norm = Math.max(0, Math.min(1, (p.lum - lowLum) / span));
    // Store normalized brightness 0..1 for foreground
    return { x: p.x, y: p.y, brightness: norm };
  });
}
