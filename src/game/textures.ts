import * as THREE from 'three';

export interface TextureLibrary {
  cobble: THREE.CanvasTexture;
  cobbleRoughness: THREE.CanvasTexture;
  cobbleBump: THREE.CanvasTexture;
  asphalt: THREE.CanvasTexture;
  asphaltWetRoughness: THREE.CanvasTexture;
  asphaltBump: THREE.CanvasTexture;
  quayStone: THREE.CanvasTexture;
  quayBump: THREE.CanvasTexture;
  harbourConcrete: THREE.CanvasTexture;
  harbourRoughness: THREE.CanvasTexture;
  parkGrass: THREE.CanvasTexture;
  woodDeck: THREE.CanvasTexture;
  glassTower: THREE.CanvasTexture;
  oldTownFacade: THREE.CanvasTexture;
  residentialFacade: THREE.CanvasTexture;
  metalScratchedRoughness: THREE.CanvasTexture;
  interiorFloor: THREE.CanvasTexture;
  shopSignPressbyran: THREE.CanvasTexture;
  shopSign7Eleven: THREE.CanvasTexture;
  cafeSign: THREE.CanvasTexture;
  apartmentSign: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
  isColor = true,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/** Deterministic pseudo-noise helper for consistent grime, moss, and micro-scratches */
function hash2(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function createCobbleSet(anisotropy: number) {
  const [cCol, ctxCol] = makeCanvas(512, 512);
  const [cRough, ctxRough] = makeCanvas(512, 512);
  const [cBump, ctxBump] = makeCanvas(512, 512);

  // Grimy mossy mortar joints
  ctxCol.fillStyle = '#3c3e35';
  ctxCol.fillRect(0, 0, 512, 512);
  ctxRough.fillStyle = '#e8e8e8';
  ctxRough.fillRect(0, 0, 512, 512);
  ctxBump.fillStyle = '#242424';
  ctxBump.fillRect(0, 0, 512, 512);

  const rows = 14;
  const cols = 12;
  const cellH = 512 / rows;
  const cellW = 512 / cols;

  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (cellW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const h = hash2(r + 3, c + 7);
      const x = c * cellW + offset + 3;
      const y = r * cellH + 3;
      const w = cellW - 6;
      const bh = cellH - 6;

      // Stone base color with warm Nordic granite variation
      const base = 98 + Math.floor(h * 34);
      const warm = Math.floor((hash2(c, r) - 0.5) * 14);
      ctxCol.fillStyle = `rgb(${base + warm}, ${base}, ${base - 4})`;
      ctxCol.beginPath();
      ctxCol.roundRect(x, y, w, bh, 5);
      ctxCol.fill();

      // Worn edges & damp polish on stone crowns (lower roughness in center)
      const isDamp = hash2(r * 2, c * 3) > 0.62;
      const roughVal = isDamp ? 72 + Math.floor(h * 45) : 165 + Math.floor(h * 45);
      ctxRough.fillStyle = `rgb(${roughVal},${roughVal},${roughVal})`;
      ctxRough.beginPath();
      ctxRough.roundRect(x, y, w, bh, 5);
      ctxRough.fill();

      // Bump height
      const bVal = 165 + Math.floor(h * 60);
      ctxBump.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
      ctxBump.beginPath();
      ctxBump.roundRect(x + 1, y + 1, w - 2, bh - 2, 4);
      ctxBump.fill();

      // Subtle moss in damp crevices
      if (hash2(r + 19, c + 23) > 0.72) {
        ctxCol.fillStyle = 'rgba(68, 94, 48, 0.45)';
        ctxCol.fillRect(x - 2, y - 2, w * 0.5, 4);
      }
    }
  }

  // Micro-scratches & tire/boot wear streaks
  ctxCol.strokeStyle = 'rgba(255,255,255,0.06)';
  for (let i = 0; i < 90; i++) {
    const sx = hash2(i, 1) * 512;
    const sy = hash2(1, i) * 512;
    ctxCol.beginPath();
    ctxCol.moveTo(sx, sy);
    ctxCol.lineTo(sx + (hash2(i, 2) - 0.5) * 26, sy + (hash2(i, 3) - 0.5) * 14);
    ctxCol.stroke();
  }

  return {
    cobble: finalizeTexture(cCol, anisotropy, 12, 12, true),
    cobbleRoughness: finalizeTexture(cRough, anisotropy, 12, 12, false),
    cobbleBump: finalizeTexture(cBump, anisotropy, 12, 12, false),
  };
}

function createWetAsphaltSet(anisotropy: number) {
  const [cCol, ctxCol] = makeCanvas(512, 512);
  const [cRough, ctxRough] = makeCanvas(512, 512);
  const [cBump, ctxBump] = makeCanvas(512, 512);

  // Dark weathered Nordic asphalt
  ctxCol.fillStyle = '#2a2f36';
  ctxCol.fillRect(0, 0, 512, 512);
  ctxRough.fillStyle = '#cfcfcf'; // default dry-matte 0.81
  ctxRough.fillRect(0, 0, 512, 512);
  ctxBump.fillStyle = '#808080';
  ctxBump.fillRect(0, 0, 512, 512);

  // Aggregate mineral grit
  for (let i = 0; i < 6000; i++) {
    const x = Math.floor(hash2(i, 11) * 512);
    const y = Math.floor(hash2(i, 29) * 512);
    const v = 32 + Math.floor(hash2(i, 41) * 28);
    ctxCol.fillStyle = `rgb(${v},${v + 1},${v + 4})`;
    ctxCol.fillRect(x, y, 2, 2);
    const b = 105 + Math.floor(hash2(i, 53) * 70);
    ctxBump.fillStyle = `rgb(${b},${b},${b})`;
    ctxBump.fillRect(x, y, 2, 2);
  }

  // Wet rain puddles & damp tire-track channels (darkened albedo + low roughness 0.10–0.22 for real reflections!)
  const puddles: Array<[number, number, number, number]> = [
    [130, 140, 95, 58],
    [360, 290, 110, 70],
    [220, 410, 88, 52],
    [410, 105, 76, 48],
  ];
  for (const [px, py, rx, ry] of puddles) {
    const gradCol = ctxCol.createRadialGradient(px, py, rx * 0.15, px, py, rx);
    gradCol.addColorStop(0, 'rgba(14, 19, 25, 0.55)');
    gradCol.addColorStop(0.7, 'rgba(18, 24, 31, 0.32)');
    gradCol.addColorStop(1, 'rgba(22, 28, 35, 0)');
    ctxCol.fillStyle = gradCol;
    ctxCol.beginPath();
    ctxCol.ellipse(px, py, rx, ry, 0.3, 0, Math.PI * 2);
    ctxCol.fill();

    const gradR = ctxRough.createRadialGradient(px, py, rx * 0.2, px, py, rx);
    gradR.addColorStop(0, '#181818'); // ~0.09 mirror-like wet puddle
    gradR.addColorStop(0.65, '#343434'); // ~0.20 damp ring
    gradR.addColorStop(1, 'rgba(207, 207, 207, 0)');
    ctxRough.fillStyle = gradR;
    ctxRough.beginPath();
    ctxRough.ellipse(px, py, rx, ry, 0.3, 0, Math.PI * 2);
    ctxRough.fill();

    // Smooth water surface inside puddle bump
    const gradB = ctxBump.createRadialGradient(px, py, rx * 0.15, px, py, rx);
    gradB.addColorStop(0, 'rgba(128, 128, 128, 0.9)');
    gradB.addColorStop(1, 'rgba(128, 128, 128, 0)');
    ctxBump.fillStyle = gradB;
    ctxBump.beginPath();
    ctxBump.ellipse(px, py, rx, ry, 0.3, 0, Math.PI * 2);
    ctxBump.fill();
  }

  // Subtle asphalt cracks & hairline tar seams
  ctxCol.strokeStyle = 'rgba(12, 14, 18, 0.7)';
  ctxCol.lineWidth = 1.5;
  for (let c = 0; c < 6; c++) {
    let cx = hash2(c, 91) * 512;
    let cy = hash2(c, 97) * 512;
    ctxCol.beginPath();
    ctxCol.moveTo(cx, cy);
    for (let s = 0; s < 7; s++) {
      cx += (hash2(c * 10 + s, 3) - 0.5) * 44;
      cy += (hash2(c * 10 + s, 7) - 0.5) * 44;
      ctxCol.lineTo(cx, cy);
    }
    ctxCol.stroke();
  }

  return {
    asphalt: finalizeTexture(cCol, anisotropy, 10, 10, true),
    asphaltWetRoughness: finalizeTexture(cRough, anisotropy, 10, 10, false),
    asphaltBump: finalizeTexture(cBump, anisotropy, 10, 10, false),
  };
}

function createQuaySet(anisotropy: number) {
  const [cCol, ctxCol] = makeCanvas(256, 256);
  const [cBump, ctxBump] = makeCanvas(256, 256);
  ctxCol.fillStyle = '#53585c';
  ctxCol.fillRect(0, 0, 256, 256);
  ctxBump.fillStyle = '#303030';
  ctxBump.fillRect(0, 0, 256, 256);

  for (let r = 0; r < 6; r++) {
    const y = r * (256 / 6);
    const cols = 4;
    const off = (r % 2) * 32;
    for (let c = -1; c <= cols; c++) {
      const x = c * 64 + off;
      const g = 96 + ((r * 13 + c * 23) % 28);
      ctxCol.fillStyle = `rgb(${g},${g + 1},${g + 3})`;
      ctxCol.fillRect(x + 2, y + 3, 60, 256 / 6 - 5);
      ctxBump.fillStyle = '#c8c8c8';
      ctxBump.fillRect(x + 2, y + 3, 60, 256 / 6 - 5);
    }
  }
  // Waterline moss & algae staining on lower portion of quay wall
  const algaeGrad = ctxCol.createLinearGradient(0, 150, 0, 256);
  algaeGrad.addColorStop(0, 'rgba(42, 72, 44, 0)');
  algaeGrad.addColorStop(1, 'rgba(34, 62, 38, 0.72)');
  ctxCol.fillStyle = algaeGrad;
  ctxCol.fillRect(0, 150, 256, 106);

  return {
    quayStone: finalizeTexture(cCol, anisotropy, 5, 2, true),
    quayBump: finalizeTexture(cBump, anisotropy, 5, 2, false),
  };
}

function createHarbourSet(anisotropy: number) {
  const [cCol, ctxCol] = makeCanvas(256, 256);
  const [cRough, ctxRough] = makeCanvas(256, 256);
  ctxCol.fillStyle = '#626870';
  ctxCol.fillRect(0, 0, 256, 256);
  ctxRough.fillStyle = '#d4d4d4';
  ctxRough.fillRect(0, 0, 256, 256);

  // Slab joints with grime & rust staining
  ctxCol.strokeStyle = 'rgba(26, 30, 36, 0.55)';
  ctxCol.lineWidth = 3;
  for (let i = 0; i <= 256; i += 64) {
    ctxCol.beginPath();
    ctxCol.moveTo(i, 0);
    ctxCol.lineTo(i, 256);
    ctxCol.stroke();
    ctxCol.beginPath();
    ctxCol.moveTo(0, i);
    ctxCol.lineTo(256, i);
    ctxCol.stroke();
  }
  // Rust & oil patches
  for (let i = 0; i < 8; i++) {
    const rx = hash2(i, 5) * 256;
    const ry = hash2(i, 9) * 256;
    const g = ctxCol.createRadialGradient(rx, ry, 2, rx, ry, 26);
    g.addColorStop(0, i % 2 === 0 ? 'rgba(115, 58, 28, 0.35)' : 'rgba(22, 26, 30, 0.35)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctxCol.fillStyle = g;
    ctxCol.fillRect(rx - 28, ry - 28, 56, 56);

    const rg = ctxRough.createRadialGradient(rx, ry, 2, rx, ry, 26);
    rg.addColorStop(0, '#555555');
    rg.addColorStop(1, 'rgba(212,212,212,0)');
    ctxRough.fillStyle = rg;
    ctxRough.fillRect(rx - 28, ry - 28, 56, 56);
  }

  return {
    harbourConcrete: finalizeTexture(cCol, anisotropy, 12, 12, true),
    harbourRoughness: finalizeTexture(cRough, anisotropy, 12, 12, false),
  };
}

function createMetalScratchedRoughness(anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#888888';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 180; i++) {
    const x = hash2(i, 12) * 256;
    const y = hash2(i, 34) * 256;
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(40,40,40,0.45)' : 'rgba(225,225,225,0.4)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (hash2(i, 55) - 0.5) * 32, y + (hash2(i, 77) - 0.5) * 16);
    ctx.stroke();
  }
  // Edge wear border
  ctx.strokeStyle = '#3a3a3a';
  ctx.lineWidth = 6;
  ctx.strokeRect(0, 0, 256, 256);
  return finalizeTexture(canvas, anisotropy, 1, 1, false);
}

function createParkGrassTexture(anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#476e42';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1800; i++) {
    const x = (i * 53) % 256;
    const y = (i * 97) % 256;
    ctx.fillStyle = i % 3 === 0 ? '#587e4d' : i % 2 === 0 ? '#3b5c37' : '#645c44';
    ctx.fillRect(x, y, 3, 3);
  }
  return finalizeTexture(canvas, anisotropy, 12, 12);
}

function createWoodDeckTexture(anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#6c4f35';
  ctx.fillRect(0, 0, 256, 256);
  for (let r = 0; r < 12; r++) {
    const y = r * (256 / 12);
    const shade = 92 + ((r * 19) % 22);
    ctx.fillStyle = `rgb(${shade + 14}, ${shade - 10}, ${shade - 32})`;
    ctx.fillRect(0, y + 1, 256, 256 / 12 - 2);
  }
  // Salt-water weathering & wood grain
  ctx.fillStyle = 'rgba(20, 15, 10, 0.22)';
  for (let i = 0; i < 140; i++) {
    ctx.fillRect(hash2(i, 2) * 256, hash2(i, 8) * 256, 18, 1);
  }
  return finalizeTexture(canvas, anisotropy, 3, 3);
}

function createGlassTowerTexture(anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 512);
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, '#37627d');
  grad.addColorStop(0.5, '#25455c');
  grad.addColorStop(1, '#1a2e3d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 512);

  const cols = 8;
  const rows = 16;
  const cw = 256 / cols;
  const rh = 512 / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const lit = (r * 7 + c * 11) % 5 === 0;
      ctx.fillStyle = lit ? 'rgba(253, 224, 154, 0.42)' : 'rgba(148, 206, 232, 0.18)';
      ctx.fillRect(c * cw + 3, r * rh + 4, cw - 6, rh - 8);
    }
    ctx.fillStyle = '#14202b';
    ctx.fillRect(0, r * rh, 256, 4);
  }
  ctx.fillStyle = '#121c26';
  for (let c = 0; c <= cols; c++) {
    ctx.fillRect(c * cw - 1, 0, 2, 512);
  }
  return finalizeTexture(canvas, anisotropy, 1, 1);
}

function createOldTownFacadeTexture(anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#f6f2e8';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle grime & weathering near bottom base + plaster mottling
  const grime = ctx.createLinearGradient(0, 180, 0, 256);
  grime.addColorStop(0, 'rgba(52, 46, 38, 0)');
  grime.addColorStop(1, 'rgba(52, 46, 38, 0.28)');
  ctx.fillStyle = grime;
  ctx.fillRect(0, 180, 256, 76);

  ctx.fillStyle = 'rgba(0,0,0,0.045)';
  for (let i = 0; i < 800; i++) {
    ctx.fillRect((i * 41) % 256, (i * 83) % 256, 2, 2);
  }

  const cols = 4;
  const rows = 3;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = 20 + c * 58;
      const y = 20 + r * 78;
      ctx.fillStyle = 'rgba(232, 226, 214, 0.9)';
      ctx.fillRect(x - 3, y - 5, 36, 56);
      ctx.fillStyle = (r + c) % 3 === 0 ? '#d8b46a' : '#243544';
      ctx.fillRect(x, y, 30, 48);
      ctx.fillStyle = '#f3efe6';
      ctx.fillRect(x + 14, y, 2, 48);
      ctx.fillRect(x, y + 20, 30, 2);
    }
  }
  return finalizeTexture(canvas, anisotropy, 1, 1);
}

function createResidentialFacadeTexture(anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#f3f1eb';
  ctx.fillRect(0, 0, 256, 256);

  const grime = ctx.createLinearGradient(0, 190, 0, 256);
  grime.addColorStop(0, 'rgba(40, 42, 46, 0)');
  grime.addColorStop(1, 'rgba(40, 42, 46, 0.24)');
  ctx.fillStyle = grime;
  ctx.fillRect(0, 190, 256, 66);

  const cols = 4;
  const rows = 4;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = 18 + c * 58;
      const y = 14 + r * 60;
      ctx.fillStyle = '#cfd4d8';
      ctx.fillRect(x - 2, y - 2, 34, 38);
      ctx.fillStyle = (r * 3 + c) % 4 === 0 ? '#e3c072' : '#2c4152';
      ctx.fillRect(x, y, 30, 34);
      ctx.fillStyle = '#eaedf0';
      ctx.fillRect(x + 14, y, 2, 34);
    }
  }
  return finalizeTexture(canvas, anisotropy, 1, 1);
}

function createInteriorFloorTexture(anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  const tiles = 8;
  const s = 256 / tiles;
  for (let r = 0; r < tiles; r++) {
    for (let c = 0; c < tiles; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#dfd7c8' : '#c4c8c9';
      ctx.fillRect(c * s, r * s, s, s);
    }
  }
  return finalizeTexture(canvas, anisotropy, 2, 2);
}

function createSignTexture(
  anisotropy: number,
  bg: string,
  stripe1: string,
  stripe2: string,
  title: string,
  subtitle: string,
  textColor = '#ffffff',
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 160);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 160);

  ctx.fillStyle = stripe1;
  ctx.fillRect(0, 0, 512, 22);
  ctx.fillStyle = stripe2;
  ctx.fillRect(0, 138, 512, 22);

  ctx.fillStyle = textColor;
  ctx.font = 'bold 48px Outfit, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 256, 68);

  ctx.font = '600 22px Plus Jakarta Sans, system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.fillText(subtitle, 256, 112);

  return finalizeTexture(canvas, anisotropy, 1, 1);
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 128);
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, 'rgba(6, 12, 18, 0.65)');
  grad.addColorStop(0.55, 'rgba(6, 12, 18, 0.28)');
  grad.addColorStop(1, 'rgba(6, 12, 18, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createTextureLibrary(anisotropy: number): TextureLibrary {
  const { cobble, cobbleRoughness, cobbleBump } = createCobbleSet(anisotropy);
  const { asphalt, asphaltWetRoughness, asphaltBump } = createWetAsphaltSet(anisotropy);
  const { quayStone, quayBump } = createQuaySet(anisotropy);
  const { harbourConcrete, harbourRoughness } = createHarbourSet(anisotropy);
  const metalScratchedRoughness = createMetalScratchedRoughness(anisotropy);
  const parkGrass = createParkGrassTexture(anisotropy);
  const woodDeck = createWoodDeckTexture(anisotropy);
  const glassTower = createGlassTowerTexture(anisotropy);
  const oldTownFacade = createOldTownFacadeTexture(anisotropy);
  const residentialFacade = createResidentialFacadeTexture(anisotropy);
  const interiorFloor = createInteriorFloorTexture(anisotropy);

  const shopSignPressbyran = createSignTexture(
    anisotropy,
    '#0d5e3a',
    '#facc15',
    '#dc2626',
    'POSTKIOSK & KAFFE',
    'TIDNINGAR · FIKA · PAKETOMBUD',
  );
  const shopSign7Eleven = createSignTexture(
    anisotropy,
    '#0f5132',
    '#ea580c',
    '#dc2626',
    'NÄRKÖP 7–23',
    'KAFFE · KORV · POSTOMBUD',
  );
  const cafeSign = createSignTexture(
    anisotropy,
    '#3b2416',
    '#d97706',
    '#fbbf24',
    'KAFÉ KANEL',
    'NYBAKADE BULLAR & ESPRESSO',
  );
  const apartmentSign = createSignTexture(
    anisotropy,
    '#1e293b',
    '#ca8a04',
    '#ca8a04',
    'BOSTADSHUS & POSTBOXAR',
    'PORTKOD ÖPPEN FÖR BREVBÄRARE',
  );

  const contactShadow = createContactShadowTexture();

  const all = [
    cobble,
    cobbleRoughness,
    cobbleBump,
    asphalt,
    asphaltWetRoughness,
    asphaltBump,
    quayStone,
    quayBump,
    harbourConcrete,
    harbourRoughness,
    metalScratchedRoughness,
    parkGrass,
    woodDeck,
    glassTower,
    oldTownFacade,
    residentialFacade,
    interiorFloor,
    shopSignPressbyran,
    shopSign7Eleven,
    cafeSign,
    apartmentSign,
    contactShadow,
  ];

  return {
    cobble,
    cobbleRoughness,
    cobbleBump,
    asphalt,
    asphaltWetRoughness,
    asphaltBump,
    quayStone,
    quayBump,
    harbourConcrete,
    harbourRoughness,
    metalScratchedRoughness,
    parkGrass,
    woodDeck,
    glassTower,
    oldTownFacade,
    residentialFacade,
    interiorFloor,
    shopSignPressbyran,
    shopSign7Eleven,
    cafeSign,
    apartmentSign,
    contactShadow,
    dispose: () => {
      all.forEach((t) => t.dispose());
    },
  };
}
