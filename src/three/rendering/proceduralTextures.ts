import * as THREE from 'three';

export interface TerrainTextureAtlas {
  grass: THREE.CanvasTexture;
  grassBump: THREE.CanvasTexture;
  sand: THREE.CanvasTexture;
  rock: THREE.CanvasTexture;
  snow: THREE.CanvasTexture;
  moss: THREE.CanvasTexture;
  cobble: THREE.CanvasTexture;
  dirt: THREE.CanvasTexture;
  leavesFloor: THREE.CanvasTexture;
  clumpyDirt: THREE.CanvasTexture;
  chamferedAshlarStone: THREE.CanvasTexture;
  oakBark: THREE.CanvasTexture;
  oakBarkBump: THREE.CanvasTexture;
  pineBark: THREE.CanvasTexture;
  pineBarkBump: THREE.CanvasTexture;
  birchBark: THREE.CanvasTexture;
  birchBarkBump: THREE.CanvasTexture;
  oakLeaves: THREE.CanvasTexture;
  oakLeavesBump: THREE.CanvasTexture;
  pineLeaves: THREE.CanvasTexture;
  pineLeavesBump: THREE.CanvasTexture;
  birchLeaves: THREE.CanvasTexture;
  birchLeavesBump: THREE.CanvasTexture;
  woodRings: THREE.CanvasTexture;
  dampStoneBrick: THREE.CanvasTexture;
  craggyCaveRock: THREE.CanvasTexture;
  dungeonFlagstone: THREE.CanvasTexture;
  castleFloor: THREE.CanvasTexture;
  castleWall: THREE.CanvasTexture;
  scifiDeck: THREE.CanvasTexture;
  waterNormal: THREE.CanvasTexture;
  toonGradient: THREE.DataTexture;
  glowSprite: THREE.CanvasTexture;
}

let cachedAtlas: TerrainTextureAtlas | null = null;

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeTileCanvas(size = 256): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finishColorTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function finishDataTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createGrassTextures(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const size = 512;
  const [canvas, ctx] = makeTileCanvas(size);
  const [bumpCanvas, bCtx] = makeTileCanvas(size);
  const rand = mulberry32(101);

  // Immediate lush painterly fallback for frame 0 while grassseamless_bcb2015e.jpg loads
  ctx.fillStyle = '#5CA83A';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#686868';
  bCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 220; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 24 + rand() * 44;
    const g = Math.round(145 + rand() * 52);
    ctx.fillStyle = `rgba(${Math.round(g * 0.56)}, ${g}, ${Math.round(g * 0.36)}, 0.24)`;
    drawWrappedBounds(size, x - r, x + r, y - r, y + r, (ox, oy) => {
      ctx.beginPath();
      ctx.arc(x + ox, y + oy, r, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  for (let i = 0; i < 650; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 12 + rand() * 18;
    const tilt = (rand() - 0.5) * 10;
    const bright = rand() > 0.42;
    ctx.strokeStyle = bright ? 'rgba(154,214,84,0.45)' : 'rgba(62,118,42,0.38)';
    ctx.lineWidth = 2.4 + rand() * 2.0;
    ctx.lineCap = 'round';
    bCtx.strokeStyle = bright ? 'rgba(225,225,225,0.45)' : 'rgba(55,55,55,0.35)';
    bCtx.lineWidth = ctx.lineWidth;
    bCtx.lineCap = 'round';
    const minX = Math.min(x, x + tilt) - 3;
    const maxX = Math.max(x, x + tilt) + 3;
    drawWrappedBounds(size, minX, maxX, y - len - 3, y + 3, (ox, oy) => {
      ctx.beginPath();
      ctx.moveTo(x + ox, y + oy);
      ctx.lineTo(x + ox + tilt, y + oy - len);
      ctx.stroke();
      bCtx.beginPath();
      bCtx.moveTo(x + ox, y + oy);
      bCtx.lineTo(x + ox + tilt, y + oy - len);
      bCtx.stroke();
    });
  }

  const map = finishColorTexture(canvas);
  const bump = finishDataTexture(bumpCanvas);

  // Load user-provided seamless painterly grass ground texture and derive tactile grass-blade bump map
  if (typeof Image !== 'undefined') {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        ctx.clearRect(0, 0, size, size);
        ctx.drawImage(img, 0, 0, size, size);
        const srcData = ctx.getImageData(0, 0, size, size);
        const px = srcData.data;
        const bumpImg = bCtx.createImageData(size, size);
        const bpx = bumpImg.data;

        for (let i = 0; i < px.length; i += 4) {
          const r = px[i];
          const g = px[i + 1];
          const b = px[i + 2];

          // Luminance for bump height (bright sunlit blades protrude, shadowed crevices recede)
          const lum = 0.24 * r + 0.64 * g + 0.12 * b;
          const bumpVal = Math.max(0, Math.min(255, Math.round((lum - 36) * 1.45)));
          bpx[i] = bumpVal;
          bpx[i + 1] = bumpVal;
          bpx[i + 2] = bumpVal;
          bpx[i + 3] = 255;

          // Gently lift deep crevices & balance dynamic range so terrain lighting + shadows never crush the grass black
          const lift = Math.max(0, 1 - lum / 170) * 0.34;
          px[i] = Math.min(255, Math.round(r * (1 - lift) + 86 * lift));
          px[i + 1] = Math.min(255, Math.round(g * (1 - lift) + 132 * lift));
          px[i + 2] = Math.min(255, Math.round(b * (1 - lift) + 64 * lift));
        }

        ctx.putImageData(srcData, 0, 0);
        bCtx.putImageData(bumpImg, 0, 0);
        map.needsUpdate = true;
        bump.needsUpdate = true;
      } catch {
        // Keep procedural fallback if canvas readback is unavailable
      }
    };
    img.src = '/assets/aistudio/grassseamless_bcb2015e.jpg';
  }

  return { map, bump };
}

function sampleSeamlessFbm(
  u: number,
  v: number,
  seed: number,
  baseFreq: number,
  octaves: number,
  ridged = false
): number {
  let amp = 0.5;
  let freq = baseFreq;
  let sum = 0;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    const a1 = u * Math.PI * 2 * freq;
    const a2 = v * Math.PI * 2 * freq;
    const p1 = seed * (o + 1) * 1.37;
    const p2 = seed * (o + 1) * 2.19;
    const n =
      Math.sin(a1 + Math.cos(a2 + p1) * 0.85 + p2) * 0.45 +
      Math.cos(a2 - Math.sin(a1 - p2) * 0.75 + p1) * 0.35 +
      Math.sin(a1 + a2 + p1 * 0.7) * 0.2;
    const val = ridged ? 1.0 - Math.abs(n) : n * 0.5 + 0.5;
    sum += val * amp;
    norm += amp;
    amp *= 0.52;
    freq *= 2;
  }
  return norm > 0 ? sum / norm : 0.5;
}

function createMossTexture(): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeTileCanvas(size);
  const rand = mulberry32(202);
  const img = ctx.createImageData(size, size);
  const data = img.data;

  // Continuous multi-octave velvety woodland moss carpet (zero circle stamps)
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const macro = sampleSeamlessFbm(u, v, 2.3, 2, 4, false);
      const cushion = sampleSeamlessFbm(u + 0.17, v - 0.23, 5.1, 5, 3, true);
      const grain = (rand() - 0.5) * 0.08;
      const t = Math.max(0, Math.min(1, macro * 0.58 + cushion * 0.42 + grain));

      const r = Math.round(68 + t * 62);
      const g = Math.round(112 + t * 68);
      const b = Math.round(52 + t * 38);
      const idx = (y * size + x) * 4;
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Fine fibrous moss fronds & tiny lichen filaments
  for (let i = 0; i < 420; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 3 + rand() * 6;
    const ang = rand() * Math.PI * 2;
    ctx.strokeStyle = rand() > 0.45 ? 'rgba(164, 206, 112, 0.26)' : 'rgba(52, 88, 42, 0.24)';
    ctx.lineWidth = 1.1;
    drawWrappedBounds(size, x - len, x + len, y - len, y + len, (ox, oy) => {
      ctx.beginPath();
      ctx.moveTo(x + ox, y + oy);
      ctx.lineTo(x + ox + Math.cos(ang) * len, y + oy + Math.sin(ang) * len);
      ctx.stroke();
    });
  }

  return finishColorTexture(canvas);
}

function createSandTexture(): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeTileCanvas(size);
  const rand = mulberry32(303);
  const img = ctx.createImageData(size, size);
  const data = img.data;

  // Continuous riverbank alluvial silt & rich shore earth strata (zero circle stamps)
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const strata = sampleSeamlessFbm(u, v, 3.7, 2, 4, false);
      const ripple = Math.sin((v * 4 + u * 1 + strata * 0.45) * Math.PI * 2) * 0.5 + 0.5;
      const grit = (rand() - 0.5) * 0.1;
      const t = Math.max(0, Math.min(1, strata * 0.65 + ripple * 0.25 + grit + 0.05));

      const r = Math.round(74 + t * 58);
      const g = Math.round(50 + t * 42);
      const b = Math.round(34 + t * 28);
      const idx = (y * size + x) * 4;
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Small angular mineral stone chips & river gravel flecks
  for (let i = 0; i < 520; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const sz = 1.2 + rand() * 2.2;
    const ang = rand() * Math.PI * 2;
    const pTone = rand();
    ctx.fillStyle =
      pTone > 0.68
        ? 'rgba(162, 134, 108, 0.48)'
        : pTone > 0.34
        ? 'rgba(66, 44, 30, 0.44)'
        : 'rgba(118, 98, 82, 0.42)';
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(ang) * sz, y + Math.sin(ang) * sz);
    ctx.lineTo(x + Math.cos(ang + 2.1) * sz * 0.85, y + Math.sin(ang + 2.1) * sz * 0.85);
    ctx.lineTo(x + Math.cos(ang + 4.2) * sz * 0.9, y + Math.sin(ang + 4.2) * sz * 0.9);
    ctx.closePath();
    ctx.fill();
  }

  return finishColorTexture(canvas);
}

function createRockTexture(): THREE.CanvasTexture {
  const size = 512;
  const [canvas, ctx] = makeTileCanvas(size);
  const rand = mulberry32(404);
  const img = ctx.createImageData(size, size);
  const data = img.data;

  // High-contrast chiseled alpine granite & stratified cliff rock field
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const macroRidged = sampleSeamlessFbm(u, v, 4.1, 2, 4, true);
      const fineCrag = sampleSeamlessFbm(u + 0.31, v - 0.19, 8.3, 5, 3, true);
      // Horizontal geological strata bands & terraced bedding planes
      const warpV = v + (macroRidged - 0.5) * 0.14;
      const strataA = Math.sin(warpV * Math.PI * 2 * 6) * 0.5 + 0.5;
      const strataB = Math.cos((warpV * 14 + u * 2) * Math.PI * 2) * 0.5 + 0.5;
      const crevice = Math.pow(Math.max(0, 1.0 - fineCrag * 1.15), 2.2);
      const mineralGrit = (rand() - 0.5) * 0.08;

      const baseLum =
        86 +
        macroRidged * 54 +
        fineCrag * 38 +
        (strataA - 0.5) * 28 +
        (strataB - 0.5) * 16 -
        crevice * 58 +
        mineralGrit * 42;
      const warmVein = strataA > 0.62 ? (strataA - 0.62) * 24 : 0;
      const coolSlate = strataA < 0.38 ? (0.38 - strataA) * 22 : 0;

      const r = Math.max(24, Math.min(235, Math.round(baseLum + warmVein - coolSlate * 0.5)));
      const g = Math.max(26, Math.min(238, Math.round(baseLum + warmVein * 0.4 + coolSlate * 0.2)));
      const b = Math.max(30, Math.min(245, Math.round(baseLum - warmVein * 0.5 + coolSlate * 1.1 + 8)));
      const idx = (y * size + x) * 4;
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Chiseled angular rock blocks & faceted cliff plates with sunlit upper ledges and deep underside crevices
  for (let i = 0; i < 135; i++) {
    const cx = rand() * size;
    const cy = rand() * size;
    const rx = 20 + rand() * 48;
    const ry = 11 + rand() * 26;
    const lum = Math.round(82 + rand() * 86);
    const coolBias = Math.round((rand() - 0.42) * 16);
    const j1 = (rand() - 0.5) * 0.36;
    const j2 = (rand() - 0.5) * 0.36;
    const j3 = (rand() - 0.5) * 0.36;
    const pad = Math.max(rx, ry) * 1.3 + 8;
    drawWrappedBounds(size, cx - pad, cx + pad, cy - pad, cy + pad, (ox, oy) => {
      const p0x = cx + ox - rx * (0.96 + j1);
      const p0y = cy + oy + ry * 0.06;
      const p1x = cx + ox - rx * (0.36 - j2);
      const p1y = cy + oy - ry * (0.94 + j3);
      const p2x = cx + ox + rx * (0.52 + j1);
      const p2y = cy + oy - ry * (0.78 - j2);
      const p3x = cx + ox + rx * (0.98 - j3);
      const p3y = cy + oy - ry * 0.04;
      const p4x = cx + ox + rx * (0.60 + j2);
      const p4y = cy + oy + ry * (0.88 + j1);
      const p5x = cx + ox - rx * (0.44 - j3);
      const p5y = cy + oy + ry * (0.82 - j1);

      ctx.beginPath();
      ctx.moveTo(p0x, p0y);
      ctx.lineTo(p1x, p1y);
      ctx.lineTo(p2x, p2y);
      ctx.lineTo(p3x, p3y);
      ctx.lineTo(p4x, p4y);
      ctx.lineTo(p5x, p5y);
      ctx.closePath();
      ctx.fillStyle = `rgba(${lum - coolBias}, ${lum}, ${Math.min(255, lum + coolBias + 10)}, 0.52)`;
      ctx.fill();

      // Crisp sunlit upper shelf bevel
      ctx.strokeStyle = 'rgba(228, 236, 246, 0.42)';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(p0x, p0y);
      ctx.lineTo(p1x, p1y);
      ctx.lineTo(p2x, p2y);
      ctx.lineTo(p3x, p3y);
      ctx.stroke();

      // Deep dark rock fracture undercut shadow along bottom edge
      ctx.strokeStyle = 'rgba(24, 29, 38, 0.58)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(p3x, p3y);
      ctx.lineTo(p4x, p4y);
      ctx.lineTo(p5x, p5y);
      ctx.lineTo(p0x, p0y);
      ctx.stroke();
    });
  }

  // Pronounced sedimentary fissure cracks & terraced strata seams (periodic in X)
  for (let i = 0; i < 26; i++) {
    const baseY = ((i + rand() * 0.65) / 26) * size;
    const amp1 = 5 + rand() * 14;
    const amp2 = 2 + rand() * 7;
    const ph1 = rand() * Math.PI * 2;
    const ph2 = rand() * Math.PI * 2;
    for (const oy of [-size, 0, size]) {
      if (oy < 0 && baseY + amp1 + amp2 <= size) continue;
      if (oy > 0 && baseY - amp1 - amp2 >= 0) continue;
      // Dark fissure seam
      ctx.strokeStyle = 'rgba(26, 31, 40, 0.54)';
      ctx.lineWidth = 1.8 + rand() * 2.4;
      ctx.beginPath();
      for (let x = 0; x <= size; x += 10) {
        const t = (x / size) * Math.PI * 2;
        const y = baseY + oy + Math.sin(t + ph1) * amp1 + Math.cos(t * 2 + ph2) * amp2;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      // Bright quartz/granite lip immediately below the fissure
      ctx.strokeStyle = 'rgba(214, 222, 234, 0.34)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let x = 0; x <= size; x += 10) {
        const t = (x / size) * Math.PI * 2;
        const y = baseY + oy + 2.2 + Math.sin(t + ph1) * amp1 + Math.cos(t * 2 + ph2) * amp2;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }

  return finishColorTexture(canvas);
}

function createSnowTexture(): THREE.CanvasTexture {
  const size = 512;
  const [canvas, ctx] = makeTileCanvas(size);
  const rand = mulberry32(505);
  const img = ctx.createImageData(size, size);
  const data = img.data;

  // Wind-carved alpine snow with sastrugi wave ridges and cool shadow troughs
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const drift = sampleSeamlessFbm(u, v, 6.4, 2, 4, false);
      const sastrugi = sampleSeamlessFbm(u * 1.5, v + (drift - 0.5) * 0.18, 9.2, 4, 3, true);
      const sparkle = (rand() - 0.5) * 0.04;
      const shade = Math.max(0, Math.min(1, drift * 0.48 + sastrugi * 0.52 + sparkle));

      const r = Math.round(196 + shade * 56);
      const g = Math.round(212 + shade * 42);
      const b = Math.round(234 + shade * 21);
      const idx = (y * size + x) * 4;
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Crisp wind-swept sastrugi crust ribs (periodic across tile)
  for (let i = 0; i < 22; i++) {
    const baseY = ((i + rand() * 0.6) / 22) * size;
    const amp1 = 8 + rand() * 16;
    const amp2 = 3 + rand() * 8;
    const ph1 = rand() * Math.PI * 2;
    const ph2 = rand() * Math.PI * 2;
    for (const oy of [-size, 0, size]) {
      if (oy < 0 && baseY + amp1 + amp2 <= size) continue;
      if (oy > 0 && baseY - amp1 - amp2 >= 0) continue;
      ctx.strokeStyle = 'rgba(164, 188, 218, 0.34)';
      ctx.lineWidth = 2.4 + rand() * 2.2;
      ctx.beginPath();
      for (let x = 0; x <= size; x += 12) {
        const t = (x / size) * Math.PI * 2;
        const y = baseY + oy + Math.sin(t + ph1) * amp1 + Math.cos(t * 2 + ph2) * amp2;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.52)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let x = 0; x <= size; x += 12) {
        const t = (x / size) * Math.PI * 2;
        const y = baseY + oy - 2.0 + Math.sin(t + ph1) * amp1 + Math.cos(t * 2 + ph2) * amp2;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }

  return finishColorTexture(canvas);
}

function createCobbleTexture(): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeTileCanvas(size);
  const rand = mulberry32(606);

  // Recessed mossy & earthy flagstone mortar bed
  ctx.fillStyle = '#3F463E';
  ctx.fillRect(0, 0, size, size);

  // Hand-fitted polygonal quarried flagstone courses (zero circular stones!)
  const rows = 6;
  const cols = 5;
  const rowH = size / rows;
  const colW = size / cols;

  // Build a periodic grid of jittered corner vertices so neighboring flagstones fit together cleanly
  const vxGrid: number[][] = [];
  const vyGrid: number[][] = [];
  for (let r = 0; r < rows; r++) {
    vxGrid[r] = [];
    vyGrid[r] = [];
    const stagger = (r % 2) * (colW * 0.46);
    for (let c = 0; c < cols; c++) {
      vxGrid[r][c] = c * colW + stagger + (rand() - 0.5) * (colW * 0.24);
      vyGrid[r][c] = r * rowH + (rand() - 0.5) * (rowH * 0.22);
    }
  }

  const getCorner = (r: number, c: number): [number, number] => {
    const wr = ((r % rows) + rows) % rows;
    const wc = ((c % cols) + cols) % cols;
    const wrapX = Math.floor(c / cols) * size;
    const wrapY = Math.floor(r / rows) * size;
    const rowShift = ((r - wr) / rows) * ((rows % 2) * (colW * 0.46));
    return [vxGrid[wr][wc] + wrapX + rowShift, vyGrid[wr][wc] + wrapY];
  };

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const [x0, y0] = getCorner(r, c);
      const [x1, y1] = getCorner(r, c + 1);
      const [x2, y2] = getCorner(r + 1, c + 1);
      const [x3, y3] = getCorner(r + 1, c);
      const cx = (x0 + x1 + x2 + x3) * 0.25;
      const cy = (y0 + y1 + y2 + y3) * 0.25;

      // Inset each corner slightly for mortar gap + chamfered 6-to-8-point chiseled flagstone polygon
      const inset = 0.84;
      const m01x = (x0 + x1) * 0.5 + (rand() - 0.5) * 3.2;
      const m01y = (y0 + y1) * 0.5 + (rand() - 0.5) * 2.2;
      const m23x = (x2 + x3) * 0.5 + (rand() - 0.5) * 3.2;
      const m23y = (y2 + y3) * 0.5 + (rand() - 0.5) * 2.2;
      const rawPts: [number, number][] = [
        [x0, y0],
        [m01x, m01y],
        [x1, y1],
        [x2, y2],
        [m23x, m23y],
        [x3, y3],
      ];
      const poly: [number, number][] = rawPts.map(([px, py]) => [
        cx + (px - cx) * inset,
        cy + (py - cy) * inset,
      ]);

      const tone = Math.round(126 + rand() * 44);
      const warm = Math.round((rand() - 0.42) * 16);
      const rCol = tone + warm;
      const gCol = tone + Math.round(warm * 0.35);
      const bCol = tone - Math.round(warm * 0.55) + 4;

      const minX = Math.min(...poly.map((p) => p[0])) - 4;
      const maxX = Math.max(...poly.map((p) => p[0])) + 4;
      const minY = Math.min(...poly.map((p) => p[1])) - 4;
      const maxY = Math.max(...poly.map((p) => p[1])) + 4;

      drawWrappedBounds(size, minX, maxX, minY, maxY, (ox, oy) => {
        // Dark mortar recess shadow
        ctx.fillStyle = 'rgba(26, 30, 26, 0.55)';
        ctx.beginPath();
        poly.forEach(([px, py], idx) => {
          if (idx === 0) ctx.moveTo(px + ox + 1.5, py + oy + 1.8);
          else ctx.lineTo(px + ox + 1.5, py + oy + 1.8);
        });
        ctx.closePath();
        ctx.fill();

        // Main chiseled flagstone body
        ctx.fillStyle = `rgb(${rCol}, ${gCol}, ${bCol})`;
        ctx.beginPath();
        poly.forEach(([px, py], idx) => {
          if (idx === 0) ctx.moveTo(px + ox, py + oy);
          else ctx.lineTo(px + ox, py + oy);
        });
        ctx.closePath();
        ctx.fill();

        // Chiseled top-left bevel highlight edge (polygonal, never circular)
        ctx.strokeStyle = 'rgba(232, 228, 218, 0.34)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(poly[5][0] + ox, poly[5][1] + oy);
        ctx.lineTo(poly[0][0] + ox, poly[0][1] + oy);
        ctx.lineTo(poly[1][0] + ox, poly[1][1] + oy);
        ctx.lineTo(poly[2][0] + ox, poly[2][1] + oy);
        ctx.stroke();

        // Subtle stone cleavage hairline across slab face
        ctx.strokeStyle = 'rgba(58, 54, 48, 0.22)';
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.moveTo(
          cx + ox + (poly[0][0] - cx) * 0.55,
          cy + oy + (poly[0][1] - cy) * 0.55
        );
        ctx.lineTo(cx + ox, cy + oy + (rand() - 0.5) * 4);
        ctx.lineTo(
          cx + ox + (poly[3][0] - cx) * 0.55,
          cy + oy + (poly[3][1] - cy) * 0.55
        );
        ctx.stroke();
      });
    }
  }

  return finishColorTexture(canvas);
}

function createWaterNormalTexture(): THREE.CanvasTexture {
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * 2;
      const v = (y / size) * Math.PI * 2;
      const dx =
        Math.cos(u * 3 + v * 2) * 0.35 +
        Math.cos(u * 5 - v * 4) * 0.22 +
        Math.sin(u * 2 + v * 6) * 0.15;
      const dy =
        Math.sin(u * 2 + v * 4) * 0.35 +
        Math.cos(u * 4 + v * 3) * 0.22 -
        Math.cos(u * 6 - v * 2) * 0.15;
      const nx = Math.max(-1, Math.min(1, -dx * 0.7));
      const ny = Math.max(-1, Math.min(1, -dy * 0.7));
      const nz = Math.sqrt(Math.max(0.01, 1 - nx * nx - ny * ny));
      const idx = (y * size + x) * 4;
      data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  // Convert to CanvasTexture for universal browser compatibility
  const [canvas, ctx] = makeTileCanvas(size);
  const imgData = new ImageData(new Uint8ClampedArray(data.buffer), size, size);
  ctx.putImageData(imgData, 0, 0);
  tex.dispose();
  const cTex = new THREE.CanvasTexture(canvas);
  cTex.wrapS = THREE.RepeatWrapping;
  cTex.wrapT = THREE.RepeatWrapping;
  cTex.needsUpdate = true;
  return cTex;
}

function createToonGradientTexture(): THREE.DataTexture {
  const colors = new Uint8Array([
    82, 82, 98, 255,
    148, 148, 162, 255,
    218, 218, 224, 255,
    255, 255, 255, 255,
  ]);
  const tex = new THREE.DataTexture(colors, 4, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

function createGlowSpriteTexture(): THREE.CanvasTexture {
  const size = 64;
  const [canvas, ctx] = makeTileCanvas(size);
  const grad = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,244,180,0.8)');
  grad.addColorStop(1, 'rgba(255,244,180,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createDampStoneBrickTexture(): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeTileCanvas(size);
  const rand = mulberry32(707);

  // Dark damp mortar
  ctx.fillStyle = '#20242A';
  ctx.fillRect(0, 0, size, size);

  const rows = 5;
  const cols = 4;
  const bh = size / rows;
  const bw = size / cols;

  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (bw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x = c * bw + offset + 2;
      const y = r * bh + 2;
      const w = bw - 4;
      const h = bh - 4;
      const shade = Math.round(62 + rand() * 32);
      const blue = shade + 6;
      ctx.fillStyle = `rgb(${shade}, ${shade + 2}, ${blue})`;
      ctx.fillRect(x, y, w, h);

      // Top highlight & bottom shadow bevel
      ctx.fillStyle = 'rgba(185, 195, 210, 0.14)';
      ctx.fillRect(x, y, w, 4);
      ctx.fillStyle = 'rgba(10, 12, 16, 0.35)';
      ctx.fillRect(x, y + h - 4, w, 4);

      // Damp vertical water streak on occasional blocks
      if (rand() > 0.6) {
        const sx = x + 6 + rand() * (w - 14);
        ctx.fillStyle = 'rgba(20, 26, 30, 0.38)';
        ctx.fillRect(sx, y, 5 + rand() * 7, h);
      }

      // Mossy creep in mortar / corners
      if (rand() > 0.58) {
        ctx.fillStyle = 'rgba(54, 102, 58, 0.42)';
        ctx.beginPath();
        ctx.arc(x + rand() * w, y + h, 6 + rand() * 10, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Grit & pit speckles
  for (let i = 0; i < 650; i++) {
    const x = rand() * size;
    const y = rand() * size;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(15,17,22,0.34)' : 'rgba(160,170,185,0.16)';
    ctx.fillRect(x, y, 2, 2);
  }

  return finishColorTexture(canvas);
}

function createCraggyCaveRockTexture(): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeTileCanvas(size);
  const rand = mulberry32(808);

  ctx.fillStyle = '#363942';
  ctx.fillRect(0, 0, size, size);

  // Overlapping jagged strata facets
  for (let i = 0; i < 220; i++) {
    const cx = rand() * size;
    const cy = rand() * size;
    const rx = 14 + rand() * 28;
    const ry = 8 + rand() * 18;
    const lum = Math.round(42 + rand() * 44);
    ctx.fillStyle = `rgba(${lum}, ${lum + 3}, ${lum + 8}, 0.55)`;
    drawWrappedBounds(size, cx - rx, cx + rx, cy - ry, cy + ry, (ox, oy) => {
      ctx.beginPath();
      ctx.moveTo(cx + ox - rx, cy + oy);
      ctx.lineTo(cx + ox - rx * 0.3, cy + oy - ry);
      ctx.lineTo(cx + ox + rx * 0.7, cy + oy - ry * 0.6);
      ctx.lineTo(cx + ox + rx, cy + oy + ry * 0.4);
      ctx.lineTo(cx + ox, cy + oy + ry);
      ctx.closePath();
      ctx.fill();
    });
  }

  // Damp moss flecks inside cave crevices
  for (let i = 0; i < 90; i++) {
    const x = rand() * size;
    const y = rand() * size;
    ctx.fillStyle = 'rgba(56, 108, 62, 0.34)';
    ctx.beginPath();
    ctx.arc(x, y, 4 + rand() * 9, 0, Math.PI * 2);
    ctx.fill();
  }

  return finishColorTexture(canvas);
}

function createDungeonFlagstoneTexture(): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeTileCanvas(size);
  const rand = mulberry32(909);

  ctx.fillStyle = '#1E2229';
  ctx.fillRect(0, 0, size, size);

  const tiles = 4;
  const step = size / tiles;
  for (let r = 0; r < tiles; r++) {
    for (let c = 0; c < tiles; c++) {
      const ox = (r % 2) * (step * 0.45);
      const x = ((c * step + ox) % size) + 2;
      const y = r * step + 2;
      const w = step - 4;
      const h = step - 4;
      const tone = Math.round(64 + rand() * 24);
      for (const wrapX of [-size, 0, size]) {
        if (wrapX < 0 && x + w <= size) continue;
        if (wrapX > 0 && x >= 0) continue;
        ctx.fillStyle = `rgb(${tone}, ${tone + 3}, ${tone + 8})`;
        ctx.fillRect(x + wrapX, y, w, h);
        ctx.strokeStyle = 'rgba(130, 142, 160, 0.14)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(x + wrapX + 1, y + 1, w - 2, h - 2);
      }
      // Occasional crack
      if (rand() > 0.5) {
        ctx.strokeStyle = 'rgba(18, 20, 26, 0.55)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(x + w * 0.2, y + h * 0.25);
        ctx.lineTo(x + w * 0.52, y + h * 0.55);
        ctx.lineTo(x + w * 0.78, y + h * 0.48);
        ctx.stroke();
      }
    }
  }

  // Mossy joints
  for (let i = 0; i < 65; i++) {
    const x = rand() * size;
    const y = rand() * size;
    ctx.fillStyle = 'rgba(58, 108, 60, 0.32)';
    ctx.beginPath();
    ctx.arc(x, y, 3 + rand() * 7, 0, Math.PI * 2);
    ctx.fill();
  }

  return finishColorTexture(canvas);
}

function createCastleFloorTexture(): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeTileCanvas(size);
  const rand = mulberry32(1010);

  ctx.fillStyle = '#756F65';
  ctx.fillRect(0, 0, size, size);

  const n = 4;
  const step = size / n;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const shade = Math.round(145 + rand() * 26);
      ctx.fillStyle = `rgb(${shade + 8}, ${shade + 4}, ${shade - 4})`;
      ctx.fillRect(c * step + 2, r * step + 2, step - 4, step - 4);
      ctx.strokeStyle = 'rgba(255, 250, 240, 0.22)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(c * step + 3, r * step + 3, step - 6, step - 6);
    }
  }
  return finishColorTexture(canvas);
}

function createCastleWallTexture(): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeTileCanvas(size);
  const rand = mulberry32(1111);

  ctx.fillStyle = '#625E5A';
  ctx.fillRect(0, 0, size, size);

  const rows = 6;
  const cols = 4;
  const bh = size / rows;
  const bw = size / cols;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * (bw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const v = Math.round(130 + rand() * 28);
      ctx.fillStyle = `rgb(${v + 6}, ${v + 2}, ${v - 4})`;
      ctx.fillRect(c * bw + off + 2, r * bh + 2, bw - 4, bh - 4);
    }
  }
  return finishColorTexture(canvas);
}

function createScifiDeckTexture(): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeTileCanvas(size);

  ctx.fillStyle = '#1E2534';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = '#33415C';
  ctx.lineWidth = 3;
  ctx.strokeRect(4, 4, size - 8, size - 8);
  ctx.strokeRect(size / 2 + 4, 4, size / 2 - 8, size / 2 - 8);
  ctx.strokeRect(4, size / 2 + 4, size / 2 - 8, size / 2 - 8);

  // Ribbed treads
  ctx.fillStyle = '#2A344B';
  for (let i = 20; i < 110; i += 14) {
    ctx.fillRect(20, i, 84, 5);
    ctx.fillRect(148, i + 128, 84, 5);
  }

  // Cyan micro conduit line
  ctx.fillStyle = 'rgba(56, 189, 248, 0.5)';
  ctx.fillRect(0, size / 2 - 2, size, 4);
  ctx.fillRect(size / 2 - 2, 0, 4, size);

  return finishColorTexture(canvas);
}

function createDirtTrailTexture(): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeTileCanvas(size);
  const rand = mulberry32(1212);

  // Continuous multi-octave sunlit compacted trail earth with subtle track striations (no circles)
  const imgData = ctx.createImageData(size, size);
  const data = imgData.data;
  for (let py = 0; py < size; py++) {
    const v = py / size;
    for (let px = 0; px < size; px++) {
      const u = px / size;
      const n1 = sampleSeamlessFbm(u, v, 1212, 3, 4, false);
      const n2 = sampleSeamlessFbm(u + 0.31, v + 0.47, 1229, 7, 3, true);
      const striation = sampleSeamlessFbm(u * 0.65, v * 2.4, 1247, 5, 2, false);
      const blend = n1 * 0.52 + n2 * 0.28 + striation * 0.2;
      const r = Math.max(82, Math.min(206, Math.round(118 + blend * 56)));
      const g = Math.max(64, Math.min(176, Math.round(93 + blend * 46)));
      const b = Math.max(46, Math.min(144, Math.round(69 + blend * 36)));
      const idx = (py * size + px) * 4;
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(imgData, 0, 0);

  // Angular crushed stone & flint grit embedded in trail surface
  for (let i = 0; i < 115; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const w = 2.0 + rand() * 4.2;
    const h = 1.4 + rand() * 2.8;
    const ang = rand() * Math.PI;
    ctx.fillStyle = rand() > 0.45 ? 'rgba(198, 186, 170, 0.38)' : 'rgba(104, 82, 62, 0.34)';
    drawWrappedBounds(size, x - 5, x + 5, y - 5, y + 5, (ox, oy) => {
      ctx.save();
      ctx.translate(x + ox, y + oy);
      ctx.rotate(ang);
      ctx.beginPath();
      ctx.moveTo(-w * 0.5, -h * 0.35);
      ctx.lineTo(w * 0.18, -h * 0.52);
      ctx.lineTo(w * 0.52, h * 0.12);
      ctx.lineTo(-w * 0.15, h * 0.48);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    });
  }

  return finishColorTexture(canvas);
}

function createLeavesFloorTexture(): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeTileCanvas(size);
  const rand = mulberry32(1313);

  // Rich forest humus underlayment
  ctx.fillStyle = '#4B3624';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 85; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 14 + rand() * 24;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(84, 58, 34, 0.35)' : 'rgba(56, 40, 26, 0.35)';
    drawWrappedBounds(size, x - r, x + r, y - r, y + r, (ox, oy) => {
      ctx.beginPath();
      ctx.arc(x + ox, y + oy, r, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  // Scattered fallen autumn & woodland oak leaves
  const leafColors = ['#9A5B2C', '#B77234', '#7C4D2B', '#C98A3E', '#5D6E32', '#8B4527'];
  for (let i = 0; i < 360; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rx = 3.2 + rand() * 5.2;
    const ry = 1.6 + rand() * 2.8;
    const ang = rand() * Math.PI * 2;
    const col = leafColors[Math.floor(rand() * leafColors.length)];
    const pad = Math.max(rx, ry) + 2;
    drawWrappedBounds(size, x - pad, x + pad, y - pad, y + pad, (ox, oy) => {
      ctx.save();
      ctx.translate(x + ox, y + oy);
      ctx.rotate(ang);
      ctx.fillStyle = 'rgba(24, 16, 10, 0.28)';
      ctx.beginPath();
      ctx.ellipse(1.2, 1.4, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  }

  // Crisp small twigs
  for (let i = 0; i < 32; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 8 + rand() * 14;
    const ang = rand() * Math.PI * 2;
    ctx.strokeStyle = 'rgba(64, 42, 24, 0.58)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
  }

  return finishColorTexture(canvas);
}

function createClumpyDirtTexture(): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeTileCanvas(size);
  const rand = mulberry32(1419);

  // Dark rich forest loam & compacted earth strata via continuous ridged FBM (eliminates circular ellipses)
  const imgData = ctx.createImageData(size, size);
  const data = imgData.data;
  for (let py = 0; py < size; py++) {
    const v = py / size;
    for (let px = 0; px < size; px++) {
      const u = px / size;
      const nBroad = sampleSeamlessFbm(u, v, 1419, 3, 4, false);
      const nRidged = sampleSeamlessFbm(u + 0.19, v + 0.27, 1433, 6, 3, true);
      const nMicro = sampleSeamlessFbm(u + 0.43, v + 0.61, 1451, 12, 2, false);
      const shade = nBroad * 0.46 + nRidged * 0.36 + nMicro * 0.18;
      const r = Math.max(38, Math.min(126, Math.round(52 + shade * 54)));
      const g = Math.max(26, Math.min(96, Math.round(37 + shade * 42)));
      const b = Math.max(16, Math.min(72, Math.round(25 + shade * 31)));
      const idx = (py * size + px) * 4;
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(imgData, 0, 0);

  // Fine organic root fibrils & angular soil crumbs
  for (let i = 0; i < 95; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 6 + rand() * 14;
    const ang = rand() * Math.PI * 2;
    ctx.strokeStyle = rand() > 0.45 ? 'rgba(30, 20, 12, 0.38)' : 'rgba(112, 86, 62, 0.28)';
    ctx.lineWidth = 1.1 + rand() * 1.1;
    drawWrappedBounds(size, x - len, x + len, y - len, y + len, (ox, oy) => {
      ctx.beginPath();
      ctx.moveTo(x + ox, y + oy);
      ctx.quadraticCurveTo(
        x + ox + Math.cos(ang + 0.35) * (len * 0.55),
        y + oy + Math.sin(ang + 0.35) * (len * 0.55),
        x + ox + Math.cos(ang) * len,
        y + oy + Math.sin(ang) * len
      );
      ctx.stroke();
    });
  }

  return finishColorTexture(canvas);
}

function createChamferedAshlarStoneTexture(): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeTileCanvas(size);
  const rand = mulberry32(1515);

  ctx.fillStyle = '#363A42';
  ctx.fillRect(0, 0, size, size);

  const rows = 5;
  const cols = 4;
  const bh = size / rows;
  const bw = size / cols;

  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (bw * 0.48);
    for (let c = -1; c <= cols; c++) {
      const x = c * bw + offset + 2.5;
      const y = r * bh + 2.5;
      const w = bw - 5;
      const h = bh - 5;
      const shade = Math.round(108 + rand() * 34);
      ctx.fillStyle = `rgb(${shade + 4}, ${shade + 2}, ${shade - 4})`;
      ctx.fillRect(x, y, w, h);
      // Chamfer highlight & shadow edge
      ctx.strokeStyle = 'rgba(235, 240, 248, 0.28)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x + 1, y + h - 1);
      ctx.lineTo(x + 1, y + 1);
      ctx.lineTo(x + w - 1, y + 1);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(18, 22, 28, 0.42)';
      ctx.beginPath();
      ctx.moveTo(x + w - 1, y + 1);
      ctx.lineTo(x + w - 1, y + h - 1);
      ctx.lineTo(x + 1, y + h - 1);
      ctx.stroke();
    }
  }

  return finishColorTexture(canvas);
}

function drawWrappedBounds(
  size: number,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  drawFn: (ox: number, oy: number) => void
) {
  const crossLeft = minX < 0;
  const crossRight = maxX > size;
  const crossTop = minY < 0;
  const crossBottom = maxY > size;

  drawFn(0, 0);
  if (crossRight) drawFn(-size, 0);
  if (crossLeft) drawFn(size, 0);
  if (crossBottom) {
    drawFn(0, -size);
    if (crossRight) drawFn(-size, -size);
    if (crossLeft) drawFn(size, -size);
  }
  if (crossTop) {
    drawFn(0, size);
    if (crossRight) drawFn(-size, size);
    if (crossLeft) drawFn(size, size);
  }
}

function drawWrapped(
  size: number,
  drawFn: (ox: number, oy: number) => void,
  cx?: number,
  cy?: number,
  pad = 48
) {
  if (cx !== undefined && cy !== undefined) {
    drawWrappedBounds(size, cx - pad, cx + pad, cy - pad, cy + pad, drawFn);
    return;
  }
  drawWrappedBounds(size, -1, size + 1, -1, size + 1, drawFn);
}

function drawLeafBlade(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  len: number,
  wid: number,
  angle: number,
  fill: string,
  veinStroke?: string
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(0, -len * 0.5);
  ctx.quadraticCurveTo(wid * 0.85, -len * 0.1, 0, len * 0.5);
  ctx.quadraticCurveTo(-wid * 0.85, -len * 0.1, 0, -len * 0.5);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (veinStroke) {
    ctx.strokeStyle = veinStroke;
    ctx.lineWidth = Math.max(0.8, wid * 0.08);
    ctx.beginPath();
    ctx.moveTo(0, -len * 0.38);
    ctx.lineTo(0, len * 0.36);
    ctx.stroke();
  }
  ctx.restore();
}

function createOakBarkTextures(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const size = 512;
  const [canvas, ctx] = makeTileCanvas(size);
  const [bCanvas, bCtx] = makeTileCanvas(size);
  const rand = mulberry32(1414);

  // Warm weathered oak bark base
  ctx.fillStyle = '#7C5336';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Broad vertical tonal variation bands
  for (let i = 0; i < 36; i++) {
    const bx = rand() * size;
    const bw = 12 + rand() * 28;
    const tone = rand();
    ctx.fillStyle =
      tone > 0.55
        ? 'rgba(148, 106, 72, 0.22)'
        : tone > 0.25
        ? 'rgba(84, 54, 34, 0.26)'
        : 'rgba(104, 72, 48, 0.22)';
    for (const ox of [-size, 0, size]) {
      if (ox < 0 && bx + bw <= size) continue;
      if (ox > 0 && bx >= 0) continue;
      ctx.fillRect(bx + ox, 0, bw, size);
    }
  }

  // Deep undulating vertical bark ridges & fissured furrows (seamlessly tiled in Y via 2*PI harmonics)
  const ridgeCount = 26;
  for (let r = 0; r < ridgeCount; r++) {
    const baseX = (r / ridgeCount) * size + (rand() - 0.5) * 10;
    const freq1 = 1 + Math.floor(rand() * 2);
    const freq2 = 2 + Math.floor(rand() * 3);
    const phase1 = rand() * Math.PI * 2;
    const phase2 = rand() * Math.PI * 2;
    const amp1 = 5 + rand() * 9;
    const amp2 = 2 + rand() * 4;
    const furrowW = 3.2 + rand() * 4.5;
    const ridgeW = 6.5 + rand() * 7.5;
    const maxOffset = amp1 + amp2 + furrowW + ridgeW;

    const tracePath = (c: CanvasRenderingContext2D, ox: number, shiftX: number) => {
      c.beginPath();
      const steps = 48;
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const y = t * size;
        const wave =
          Math.sin(t * Math.PI * 2 * freq1 + phase1) * amp1 +
          Math.sin(t * Math.PI * 2 * freq2 + phase2) * amp2;
        const x = baseX + wave + shiftX + ox;
        if (s === 0) c.moveTo(x, y);
        else c.lineTo(x, y);
      }
    };

    for (const ox of [-size, 0, size]) {
      if (ox < 0 && baseX + maxOffset <= size) continue;
      if (ox > 0 && baseX - maxOffset >= 0) continue;
      // Sunlit raised bark ridge beside the furrow
      tracePath(ctx, ox, furrowW * 0.72);
      ctx.strokeStyle = rand() > 0.4 ? 'rgba(164, 120, 84, 0.52)' : 'rgba(144, 102, 68, 0.48)';
      ctx.lineWidth = ridgeW;
      ctx.lineCap = 'round';
      ctx.stroke();

      tracePath(bCtx, ox, furrowW * 0.72);
      bCtx.strokeStyle = 'rgba(228, 228, 228, 0.62)';
      bCtx.lineWidth = ridgeW;
      bCtx.lineCap = 'round';
      bCtx.stroke();

      // Deep dark fissure trough
      tracePath(ctx, ox, 0);
      ctx.strokeStyle = 'rgba(42, 24, 14, 0.74)';
      ctx.lineWidth = furrowW;
      ctx.stroke();

      tracePath(bCtx, ox, 0);
      bCtx.strokeStyle = 'rgba(24, 24, 24, 0.78)';
      bCtx.lineWidth = furrowW;
      bCtx.stroke();
    }
  }

  // Fine fibrous bark grain striations & short diagonal bark splits
  for (let i = 0; i < 420; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 16 + rand() * 44;
    const dx = (rand() - 0.5) * 6;
    const bright = rand() > 0.52;
    ctx.strokeStyle = bright ? 'rgba(182, 140, 102, 0.34)' : 'rgba(46, 28, 16, 0.42)';
    ctx.lineWidth = 1.2 + rand() * 1.6;
    bCtx.strokeStyle = bright ? 'rgba(215, 215, 215, 0.38)' : 'rgba(35, 35, 35, 0.46)';
    bCtx.lineWidth = ctx.lineWidth;
    drawWrappedBounds(
      size,
      Math.min(x, x + dx) - 2,
      Math.max(x, x + dx) + 2,
      y - 2,
      y + len + 2,
      (ox, oy) => {
        ctx.beginPath();
        ctx.moveTo(x + ox, y + oy);
        ctx.lineTo(x + ox + dx, y + oy + len);
        ctx.stroke();
        bCtx.beginPath();
        bCtx.moveTo(x + ox, y + oy);
        bCtx.lineTo(x + ox + dx, y + oy + len);
        bCtx.stroke();
      }
    );
  }

  // Occasional gnarled bark knots & soft weathered lichen flecks
  for (let i = 0; i < 6; i++) {
    const kx = rand() * size;
    const ky = rand() * size;
    const rx = 7 + rand() * 7;
    const ry = 12 + rand() * 11;
    drawWrappedBounds(size, kx - rx - 4, kx + rx + 4, ky - ry - 4, ky + ry + 4, (ox, oy) => {
      ctx.fillStyle = 'rgba(54, 34, 20, 0.72)';
      ctx.beginPath();
      ctx.ellipse(kx + ox, ky + oy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(156, 114, 80, 0.65)';
      ctx.lineWidth = 3;
      ctx.stroke();

      bCtx.fillStyle = 'rgba(30, 30, 30, 0.78)';
      bCtx.beginPath();
      bCtx.ellipse(kx + ox, ky + oy, rx * 0.75, ry * 0.75, 0, 0, Math.PI * 2);
      bCtx.fill();
      bCtx.strokeStyle = 'rgba(235, 235, 235, 0.75)';
      bCtx.lineWidth = 4;
      bCtx.stroke();
    });
  }

  for (let i = 0; i < 28; i++) {
    const lx = rand() * size;
    const ly = rand() * size;
    const lr = 4 + rand() * 8;
    const lAngle = rand() * Math.PI;
    ctx.fillStyle = 'rgba(128, 146, 102, 0.22)';
    drawWrappedBounds(size, lx - lr * 1.3, lx + lr * 1.3, ly - lr * 1.3, ly + lr * 1.3, (ox, oy) => {
      ctx.beginPath();
      ctx.ellipse(lx + ox, ly + oy, lr * 0.75, lr * 1.25, lAngle, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  return { map: finishColorTexture(canvas), bump: finishDataTexture(bCanvas) };
}

function createPineBarkTextures(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const size = 512;
  const [canvas, ctx] = makeTileCanvas(size);
  const [bCanvas, bCtx] = makeTileCanvas(size);
  const rand = mulberry32(1515);

  // Deep dark carved conifer crevice base (inspired by warm stylized interlocking wood-bark plates)
  ctx.fillStyle = '#25140A';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#181818';
  bCtx.fillRect(0, 0, size, size);

  // Non-uniform variable-width columns summing exactly to 1.0 (organic wide slabs + slim flanking strips!)
  const colWeights = [0.145, 0.088, 0.132, 0.168, 0.096, 0.128, 0.085, 0.158];
  const colStarts: number[] = [];
  const colWidths: number[] = [];
  let accumX = 0;
  for (const w of colWeights) {
    colStarts.push(accumX);
    colWidths.push(w * size);
    accumX += w * size;
  }

  for (let c = 0; c < colWeights.length; c++) {
    const cw = colWidths[c];
    const cxBase = colStarts[c] + cw * 0.5;
    const platesInCol = cw > 70 ? 2 + (c % 2) : 3 + (c % 2);
    const colStartY = ((c * 0.373 + rand() * 0.19) % 1.0) * size;
    let curY = colStartY;

    for (let p = 0; p < platesInCol; p++) {
      const isLast = p === platesInCol - 1;
      const avgH = size / platesInCol;
      const spanH = isLast ? size - (curY - colStartY) : avgH * (0.74 + rand() * 0.52);
      const cy = (curY + spanH * 0.5) % size;
      curY += spanH;

      const cx = cxBase + (rand() - 0.5) * 2.4;
      const pw = (cw - 3.2) * 0.5;
      const ph = (spanH - 4.2) * 0.5;
      const phase = rand() * Math.PI * 2;
      const topSlope = (rand() - 0.5) * 9.0;
      const botSlope = (rand() - 0.5) * 9.0;
      const sideWave = (rand() - 0.5) * Math.min(5.5, pw * 0.22);

      // Warm amber-cedar stylized palette with subtle natural per-plate warmth variation
      const toneShift = (rand() - 0.5) * 24;
      const rTone = Math.round(THREE.MathUtils.clamp(146 + toneShift, 114, 178));
      const gTone = Math.round(THREE.MathUtils.clamp(100 + toneShift * 0.72, 74, 128));
      const bTone = Math.round(THREE.MathUtils.clamp(64 + toneShift * 0.48, 44, 88));
      const bumpVal = Math.round(176 + rand() * 54);
      const hasSplit = pw > 24 && rand() > 0.38;
      const splitFromBot = rand() > 0.45;
      const splitOffX = (rand() - 0.5) * pw * 0.55;
      const splitDepth = ph * (0.36 + rand() * 0.34);
      const hasPinKnot = rand() > 0.42;
      const knotOffX = (rand() - 0.5) * pw * 0.7;
      const knotOffY = (rand() - 0.5) * ph * 0.6;

      const traceSlab = (target: CanvasRenderingContext2D, ox: number, oy: number, inset = 0) => {
        const x = cx + ox;
        const y = cy + oy;
        const w = Math.max(4, pw - inset);
        const h = Math.max(8, ph - inset);
        const r = Math.min(7, w * 0.34);
        target.beginPath();
        target.moveTo(x - w + r, y - h + topSlope);
        target.quadraticCurveTo(x, y - h + topSlope * 0.35 - 1.5, x + w - r, y - h - topSlope);
        target.quadraticCurveTo(x + w, y - h - topSlope + r * 0.5, x + w + sideWave * 0.4, y - h * 0.35);
        target.bezierCurveTo(
          x + w - sideWave,
          y - h * 0.05,
          x + w + sideWave * 0.8,
          y + h * 0.42,
          x + w - r * 0.3,
          y + h + botSlope - r
        );
        target.quadraticCurveTo(x + w - r * 0.4, y + h + botSlope, x + w - r * 1.4, y + h + botSlope);
        target.quadraticCurveTo(x, y + h + botSlope * 0.35 + 1.5, x - w + r * 1.4, y + h - botSlope);
        target.quadraticCurveTo(x - w + r * 0.2, y + h - botSlope, x - w - sideWave * 0.3, y + h * 0.4);
        target.bezierCurveTo(
          x - w + sideWave,
          y + h * 0.04,
          x - w - sideWave * 0.7,
          y - h * 0.42,
          x - w + r,
          y - h + topSlope
        );
        target.closePath();
      };

      drawWrappedBounds(size, cx - pw - 10, cx + pw + 10, cy - ph - 12, cy + ph + 12, (ox, oy) => {
        // Recessed crevice shadow beneath bark slab
        traceSlab(ctx, ox + 2.5, oy + 3.2, 0);
        ctx.fillStyle = 'rgba(24, 12, 5, 0.92)';
        ctx.fill();

        // Main sculpted bark plate with subtle horizontal cylindrical shading
        traceSlab(ctx, ox, oy, 0);
        const grad = ctx.createLinearGradient(cx + ox - pw, cy + oy, cx + ox + pw, cy + oy);
        grad.addColorStop(0.0, `rgb(${Math.min(255, rTone + 26)}, ${Math.min(255, gTone + 20)}, ${Math.min(255, bTone + 12)})`);
        grad.addColorStop(0.32, `rgb(${rTone}, ${gTone}, ${bTone})`);
        grad.addColorStop(0.82, `rgb(${Math.max(0, rTone - 18)}, ${Math.max(0, gTone - 15)}, ${Math.max(0, bTone - 12)})`);
        grad.addColorStop(1.0, `rgb(${Math.max(0, rTone - 38)}, ${Math.max(0, gTone - 30)}, ${Math.max(0, bTone - 22)})`);
        ctx.fillStyle = grad;
        ctx.fill();

        ctx.save();
        ctx.clip();

        // Soft painterly weathering shadow wash inside plate so no two slabs look identical
        const washGrad = ctx.createRadialGradient(
          cx + ox + Math.sin(phase) * pw * 0.4,
          cy + oy + Math.cos(phase) * ph * 0.35,
          2,
          cx + ox,
          cy + oy,
          Math.max(pw * 1.4, ph * 0.7)
        );
        washGrad.addColorStop(0, 'rgba(64, 38, 22, 0.24)');
        washGrad.addColorStop(1, 'rgba(64, 38, 22, 0.0)');
        ctx.fillStyle = washGrad;
        ctx.fillRect(cx + ox - pw - 8, cy + oy - ph - 12, pw * 2 + 16, ph * 2 + 24);

        // Warm sunlit beveled edge highlight (left & bottom chisel catch-light)
        traceSlab(ctx, ox + 2.2, oy + 1.8, 1.5);
        ctx.strokeStyle = `rgba(${Math.min(255, rTone + 56)}, ${Math.min(255, gTone + 44)}, ${Math.min(255, bTone + 26)}, 0.56)`;
        ctx.lineWidth = 3.2;
        ctx.stroke();

        // Flowing organic vertical grain strokes inside slab
        const grainCount = Math.max(2, Math.round(pw / 10));
        for (let g = 0; g < grainCount; g++) {
          const frac = grainCount === 1 ? 0 : (g / (grainCount - 1) - 0.5) * 1.4;
          const gx = cx + ox + frac * pw;
          const wobble = Math.sin(phase + g * 1.9) * 3.4;
          ctx.strokeStyle = g % 2 === 0 ? 'rgba(48, 26, 13, 0.36)' : 'rgba(218, 168, 118, 0.28)';
          ctx.lineWidth = 1.35;
          ctx.beginPath();
          ctx.moveTo(gx, cy + oy - ph * 0.88);
          ctx.bezierCurveTo(
            gx + wobble,
            cy + oy - ph * 0.28,
            gx - wobble * 0.8,
            cy + oy + ph * 0.28,
            gx + wobble * 0.35,
            cy + oy + ph * 0.88
          );
          ctx.stroke();
        }

        // Tapered V-split check biting into wide slabs (signature look from reference)
        if (hasSplit) {
          const sx = cx + ox + splitOffX;
          ctx.fillStyle = 'rgba(26, 13, 6, 0.94)';
          ctx.beginPath();
          if (splitFromBot) {
            ctx.moveTo(sx - 3.0, cy + oy + ph + 8);
            ctx.lineTo(sx + 0.6, cy + oy + ph - splitDepth);
            ctx.lineTo(sx + 3.0, cy + oy + ph + 8);
          } else {
            ctx.moveTo(sx - 3.0, cy + oy - ph - 8);
            ctx.lineTo(sx - 0.6, cy + oy - ph + splitDepth);
            ctx.lineTo(sx + 3.0, cy + oy - ph - 8);
          }
          ctx.closePath();
          ctx.fill();
        }

        // Tiny weathered vertical bark pin-knot / wood dimple
        if (hasPinKnot) {
          ctx.fillStyle = 'rgba(34, 18, 9, 0.72)';
          ctx.beginPath();
          ctx.ellipse(cx + ox + knotOffX, cy + oy + knotOffY, 1.5, 4.2, 0.05, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.restore();

        // Crisp dark carved crevice outline
        traceSlab(ctx, ox, oy, 0);
        ctx.strokeStyle = 'rgba(28, 14, 7, 0.92)';
        ctx.lineWidth = 2.6;
        ctx.stroke();

        // Matching deep-relief bump slab
        traceSlab(bCtx, ox, oy, 0);
        bCtx.fillStyle = `rgb(${bumpVal}, ${bumpVal}, ${bumpVal})`;
        bCtx.fill();
        bCtx.strokeStyle = 'rgba(18, 18, 18, 0.94)';
        bCtx.lineWidth = 3.2;
        bCtx.stroke();
      });
    }
  }

  return { map: finishColorTexture(canvas), bump: finishDataTexture(bCanvas) };
}

function createBirchBarkTextures(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const size = 512;
  const [canvas, ctx] = makeTileCanvas(size);
  const [bCanvas, bCtx] = makeTileCanvas(size);
  const rand = mulberry32(1313);

  ctx.fillStyle = '#EFECE4';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#C8C8C8';
  bCtx.fillRect(0, 0, size, size);

  // Organic papery birch peel patches & warm tan inner-bark peeks (wrapped in X & Y — no full-width horizontal stripes!)
  for (let i = 0; i < 110; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rx = 28 + rand() * 56;
    const ry = 5 + rand() * 11;
    const warm = rand();
    const tilt = (rand() - 0.5) * 0.08;
    const fill =
      warm > 0.72
        ? 'rgba(210, 186, 150, 0.34)'
        : warm > 0.35
        ? 'rgba(226, 222, 212, 0.46)'
        : 'rgba(182, 178, 168, 0.3)';
    const bFill = warm > 0.5 ? 'rgba(225, 225, 225, 0.35)' : 'rgba(155, 155, 155, 0.3)';
    drawWrappedBounds(size, x - rx - 4, x + rx + 4, y - ry - 4, y + ry + 4, (ox, oy) => {
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.ellipse(x + ox, y + oy, rx, ry, tilt, 0, Math.PI * 2);
      ctx.fill();

      bCtx.fillStyle = bFill;
      bCtx.beginPath();
      ctx.ellipse(x + ox, y + oy, rx, ry, tilt, 0, Math.PI * 2);
      bCtx.fill();
    });
  }

  // Tapered organic charcoal lenticels (classic birch dashes wrapped cleanly across X and Y)
  for (let i = 0; i < 135; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const w = 14 + rand() * 58;
    const h = 2.2 + rand() * 5.2;
    const dark = rand() > 0.28;
    const tilt = (rand() - 0.5) * 0.06;
    const cStyle = dark ? 'rgba(42, 39, 36, 0.86)' : 'rgba(98, 90, 80, 0.65)';
    const bStyle = dark ? 'rgba(42, 42, 42, 0.82)' : 'rgba(84, 84, 84, 0.62)';
    drawWrappedBounds(
      size,
      x - w * 0.5 - 3,
      x + w * 0.5 + 3,
      y - h * 0.5 - 3,
      y + h * 0.5 + 3,
      (ox, oy) => {
        ctx.fillStyle = cStyle;
        ctx.beginPath();
        ctx.ellipse(x + ox, y + oy, w * 0.5, h * 0.5, tilt, 0, Math.PI * 2);
        ctx.fill();
        bCtx.fillStyle = bStyle;
        bCtx.beginPath();
        bCtx.ellipse(x + ox, y + oy, w * 0.5, h * 0.5, 0, 0, Math.PI * 2);
        bCtx.fill();
      }
    );
  }

  // A few gnarled dark diamond bark knots / scars
  for (let i = 0; i < 12; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const w = 22 + rand() * 34;
    const h = 10 + rand() * 14;
    drawWrappedBounds(size, x - w * 0.5, x + w * 0.5, y - h * 0.7, y + h * 0.7, (ox, oy) => {
      ctx.fillStyle = 'rgba(48, 44, 40, 0.88)';
      ctx.beginPath();
      ctx.moveTo(x + ox - w * 0.5, y + oy);
      ctx.quadraticCurveTo(x + ox, y + oy - h * 0.7, x + ox + w * 0.5, y + oy);
      ctx.quadraticCurveTo(x + ox, y + oy + h * 0.7, x + ox - w * 0.5, y + oy);
      ctx.fill();

      bCtx.fillStyle = 'rgba(26, 26, 26, 0.9)';
      bCtx.beginPath();
      bCtx.moveTo(x + ox - w * 0.5, y + oy);
      bCtx.quadraticCurveTo(x + ox, y + oy - h * 0.7, x + ox + w * 0.5, y + oy);
      bCtx.quadraticCurveTo(x + ox, y + oy + h * 0.7, x + ox - w * 0.5, y + oy);
      bCtx.fill();
    });
  }

  return { map: finishColorTexture(canvas), bump: finishDataTexture(bCanvas) };
}

function createOakLeavesTextures(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const size = 512;
  const [canvas, ctx] = makeTileCanvas(size);
  const [bCanvas, bCtx] = makeTileCanvas(size);
  const rand = mulberry32(1616);

  // Deep interior foliage shadow pockets (neutral-bright so instance green multiplies vividly)
  ctx.fillStyle = '#7A8672';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#2B2B2B';
  bCtx.fillRect(0, 0, size, size);

  // Soft depth mottling
  for (let i = 0; i < 110; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 18 + rand() * 32;
    const shade = Math.round(108 + rand() * 44);
    ctx.fillStyle = `rgba(${shade}, ${shade + 8}, ${shade - 8}, 0.45)`;
    drawWrappedBounds(size, x - r, x + r, y - r, y + r, (ox, oy) => {
      ctx.beginPath();
      ctx.arc(x + ox, y + oy, r, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  // Three layered depths of overlapping broadleaf rosettes (shadow -> mid -> sunlit crown)
  const layers = [
    { count: 140, lenMin: 20, lenMax: 30, lumMin: 148, lumMax: 178, bumpMin: 78, bumpMax: 120, veins: false },
    { count: 165, lenMin: 18, lenMax: 27, lumMin: 186, lumMax: 218, bumpMin: 132, bumpMax: 182, veins: true },
    { count: 130, lenMin: 15, lenMax: 23, lumMin: 222, lumMax: 252, bumpMin: 192, bumpMax: 245, veins: true },
  ];

  for (const layer of layers) {
    for (let i = 0; i < layer.count; i++) {
      const cx = rand() * size;
      const cy = rand() * size;
      const rosetteCount = 3 + Math.floor(rand() * 3);
      const baseAngle = rand() * Math.PI * 2;
      const lum = Math.round(layer.lumMin + rand() * (layer.lumMax - layer.lumMin));
      const warmShift = Math.round((rand() - 0.45) * 14);
      const fill = `rgb(${Math.min(255, lum + warmShift)}, ${Math.min(255, lum + 5)}, ${Math.max(0, lum - 10 - warmShift * 0.5)})`;
      const vein = layer.veins ? `rgba(255, 255, 238, 0.36)` : undefined;
      const bVal = Math.round(layer.bumpMin + rand() * (layer.bumpMax - layer.bumpMin));
      const bFill = `rgb(${bVal}, ${bVal}, ${bVal})`;
      const bVein = layer.veins ? `rgba(255, 255, 255, 0.45)` : undefined;

      for (let k = 0; k < rosetteCount; k++) {
        const ang = baseAngle + (k / rosetteCount) * Math.PI * 2 + (rand() - 0.5) * 0.4;
        const len = layer.lenMin + rand() * (layer.lenMax - layer.lenMin);
        const wid = len * (0.48 + rand() * 0.14);
        const lx = cx + Math.cos(ang) * (len * 0.42);
        const ly = cy + Math.sin(ang) * (len * 0.42);
        const pad = len * 0.56 + 3;

        drawWrappedBounds(size, lx - pad, lx + pad, ly - pad, ly + pad, (ox, oy) => {
          // Soft drop shadow beneath each leaf for crisp separation
          drawLeafBlade(ctx, lx + ox + 1.5, ly + oy + 2.2, len, wid, ang + Math.PI * 0.5, 'rgba(38, 48, 34, 0.32)');
          drawLeafBlade(ctx, lx + ox, ly + oy, len, wid, ang + Math.PI * 0.5, fill, vein);
          drawLeafBlade(bCtx, lx + ox, ly + oy, len, wid, ang + Math.PI * 0.5, bFill, bVein);
        });
      }
    }
  }

  return { map: finishColorTexture(canvas), bump: finishDataTexture(bCanvas) };
}

function createPineLeavesTextures(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const size = 512;
  const [canvas, ctx] = makeTileCanvas(size);
  const [bCanvas, bCtx] = makeTileCanvas(size);
  const rand = mulberry32(1717);

  // Shadowed evergreen bough interior
  ctx.fillStyle = '#70806E';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#282828';
  bCtx.fillRect(0, 0, size, size);

  // Layered downward-fanning conifer needle sprays (matches cone/tier UV orientation)
  const layers = [
    { count: 160, lenMin: 24, lenMax: 36, lumMin: 142, lumMax: 175, bumpMin: 76, bumpMax: 122 },
    { count: 180, lenMin: 20, lenMax: 32, lumMin: 184, lumMax: 218, bumpMin: 136, bumpMax: 186 },
    { count: 140, lenMin: 16, lenMax: 26, lumMin: 222, lumMax: 252, bumpMin: 196, bumpMax: 248 },
  ];

  for (const layer of layers) {
    for (let i = 0; i < layer.count; i++) {
      const cx = rand() * size;
      const cy = rand() * size;
      const sprayAngle = Math.PI * 0.5 + (rand() - 0.5) * 0.55; // fanning downward along boughs
      const needles = 7 + Math.floor(rand() * 4);
      const len = layer.lenMin + rand() * (layer.lenMax - layer.lenMin);
      const lum = Math.round(layer.lumMin + rand() * (layer.lumMax - layer.lumMin));
      const bVal = Math.round(layer.bumpMin + rand() * (layer.bumpMax - layer.bumpMin));
      const pad = len + 4;

      drawWrappedBounds(size, cx - pad, cx + pad, cy - 4, cy + pad, (ox, oy) => {
        for (let n = 0; n < needles; n++) {
          const frac = (n / (needles - 1)) - 0.5;
          const ang = sprayAngle + frac * 1.15;
          const nLen = len * (1.0 - Math.abs(frac) * 0.32);
          const x0 = cx + ox;
          const y0 = cy + oy;
          const x1 = x0 + Math.cos(ang) * nLen;
          const y1 = y0 + Math.sin(ang) * nLen;

          // Subtle dark backing stroke for needle separation
          ctx.strokeStyle = 'rgba(34, 48, 36, 0.35)';
          ctx.lineWidth = 3.4;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(x0, y0 + 1.5);
          ctx.lineTo(x1, y1 + 1.5);
          ctx.stroke();

          // Bright needle frond
          const tipBoost = Math.round((1 - Math.abs(frac)) * 12);
          ctx.strokeStyle = `rgb(${Math.min(255, lum - 6 + tipBoost)}, ${Math.min(255, lum + 6 + tipBoost)}, ${Math.min(255, lum - 4 + tipBoost)})`;
          ctx.lineWidth = 2.1;
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.stroke();

          bCtx.strokeStyle = `rgb(${bVal}, ${bVal}, ${bVal})`;
          bCtx.lineWidth = 2.4;
          bCtx.lineCap = 'round';
          bCtx.beginPath();
          bCtx.moveTo(x0, y0);
          bCtx.lineTo(x1, y1);
          bCtx.stroke();
        }
      });
    }
  }

  return { map: finishColorTexture(canvas), bump: finishDataTexture(bCanvas) };
}

function createBirchLeavesTextures(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const size = 512;
  const [canvas, ctx] = makeTileCanvas(size);
  const [bCanvas, bCtx] = makeTileCanvas(size);
  const rand = mulberry32(1818);

  // Airy dappled birch canopy interior
  ctx.fillStyle = '#899880';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#383838';
  bCtx.fillRect(0, 0, size, size);

  const layers = [
    { count: 240, lenMin: 12, lenMax: 18, lumMin: 154, lumMax: 184, bumpMin: 82, bumpMax: 126 },
    { count: 280, lenMin: 11, lenMax: 16, lumMin: 194, lumMax: 226, bumpMin: 138, bumpMax: 190 },
    { count: 240, lenMin: 9, lenMax: 14, lumMin: 228, lumMax: 254, bumpMin: 198, bumpMax: 248 },
  ];

  for (const layer of layers) {
    for (let i = 0; i < layer.count; i++) {
      const cx = rand() * size;
      const cy = rand() * size;
      const ang = rand() * Math.PI * 2;
      const len = layer.lenMin + rand() * (layer.lenMax - layer.lenMin);
      const wid = len * 0.56;
      const lum = Math.round(layer.lumMin + rand() * (layer.lumMax - layer.lumMin));
      const bVal = Math.round(layer.bumpMin + rand() * (layer.bumpMax - layer.bumpMin));
      const fill = `rgb(${Math.min(255, lum + 4)}, ${Math.min(255, lum + 6)}, ${Math.max(0, lum - 12)})`;
      const bFill = `rgb(${bVal}, ${bVal}, ${bVal})`;
      const pad = len * 0.6 + 3;

      drawWrappedBounds(size, cx - pad, cx + pad, cy - pad, cy + pad, (ox, oy) => {
        drawLeafBlade(ctx, cx + ox + 1.2, cy + oy + 1.6, len, wid, ang, 'rgba(42, 54, 38, 0.28)');
        drawLeafBlade(ctx, cx + ox, cy + oy, len, wid, ang, fill, 'rgba(255, 255, 240, 0.3)');
        drawLeafBlade(bCtx, cx + ox, cy + oy, len, wid, ang, bFill);
      });
    }
  }

  return { map: finishColorTexture(canvas), bump: finishDataTexture(bCanvas) };
}

function createWoodRingsTexture(): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeTileCanvas(size);
  const rand = mulberry32(1919);
  const cx = size * 0.5;
  const cy = size * 0.5;

  // Outer sapwood ring
  ctx.fillStyle = '#E2C496';
  ctx.fillRect(0, 0, size, size);

  // Heartwood warm radial gradient
  const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, size * 0.48);
  grad.addColorStop(0, '#B98856');
  grad.addColorStop(0.55, '#D4AE7A');
  grad.addColorStop(0.9, '#E4C89B');
  grad.addColorStop(1, '#754C2E');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Concentric organic annual growth rings
  for (let r = 8; r < size * 0.47; r += 6 + rand() * 3.5) {
    ctx.strokeStyle = rand() > 0.4 ? 'rgba(122, 80, 44, 0.48)' : 'rgba(154, 106, 62, 0.34)';
    ctx.lineWidth = 1.4 + rand() * 1.4;
    ctx.beginPath();
    const wobblePhase = rand() * Math.PI * 2;
    for (let a = 0; a <= 48; a++) {
      const ang = (a / 48) * Math.PI * 2;
      const rad = r + Math.sin(ang * 3 + wobblePhase) * 2.2 + Math.cos(ang * 5 - wobblePhase) * 1.1;
      const x = cx + Math.cos(ang) * rad;
      const y = cy + Math.sin(ang) * rad;
      if (a === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();
  }

  // Subtle radial drying cracks
  for (let i = 0; i < 6; i++) {
    const ang = rand() * Math.PI * 2;
    const len = 24 + rand() * 72;
    ctx.strokeStyle = 'rgba(72, 44, 24, 0.45)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(ang) * len, cy + Math.sin(ang) * len);
    ctx.stroke();
  }

  return finishColorTexture(canvas);
}

export function getTerrainTextureAtlas(): TerrainTextureAtlas {
  if (!cachedAtlas) {
    const grassTex = createGrassTextures();
    const oakBark = createOakBarkTextures();
    const pineBark = createPineBarkTextures();
    const birchBark = createBirchBarkTextures();
    const oakLeaves = createOakLeavesTextures();
    const pineLeaves = createPineLeavesTextures();
    const birchLeaves = createBirchLeavesTextures();

    cachedAtlas = {
      grass: grassTex.map,
      grassBump: grassTex.bump,
      sand: createSandTexture(),
      rock: createRockTexture(),
      snow: createSnowTexture(),
      moss: createMossTexture(),
      cobble: createCobbleTexture(),
      dirt: createDirtTrailTexture(),
      leavesFloor: createLeavesFloorTexture(),
      clumpyDirt: createClumpyDirtTexture(),
      chamferedAshlarStone: createChamferedAshlarStoneTexture(),
      oakBark: oakBark.map,
      oakBarkBump: oakBark.bump,
      pineBark: pineBark.map,
      pineBarkBump: pineBark.bump,
      birchBark: birchBark.map,
      birchBarkBump: birchBark.bump,
      oakLeaves: oakLeaves.map,
      oakLeavesBump: oakLeaves.bump,
      pineLeaves: pineLeaves.map,
      pineLeavesBump: pineLeaves.bump,
      birchLeaves: birchLeaves.map,
      birchLeavesBump: birchLeaves.bump,
      woodRings: createWoodRingsTexture(),
      dampStoneBrick: createDampStoneBrickTexture(),
      craggyCaveRock: createCraggyCaveRockTexture(),
      dungeonFlagstone: createDungeonFlagstoneTexture(),
      castleFloor: createCastleFloorTexture(),
      castleWall: createCastleWallTexture(),
      scifiDeck: createScifiDeckTexture(),
      waterNormal: createWaterNormalTexture(),
      toonGradient: createToonGradientTexture(),
      glowSprite: createGlowSpriteTexture(),
    };
  }
  return cachedAtlas;
}
