import * as THREE from 'three';

export interface MaterialBank {
  yellowTile: THREE.MeshStandardMaterial;
  wetWall: THREE.MeshStandardMaterial;
  wetPillar: THREE.MeshStandardMaterial;
  wetCeiling: THREE.MeshStandardMaterial;
  arrowPillarSign: THREE.CanvasTexture;
  dannioSignTex: THREE.CanvasTexture;
  dannioCrateTex: THREE.CanvasTexture;
  dannioSteel: THREE.MeshStandardMaterial;
  dannioBlue: THREE.MeshStandardMaterial;
  factoryConveyor: THREE.MeshStandardMaterial;
  exitDoorSteel: THREE.MeshStandardMaterial;
  contactShadowTex: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w = 512, h = 512): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function createTileTextures(
  baseRgb: [number, number, number],
  groutRgb: [number, number, number],
  gridCount: number,
  maxAniso: number,
  wetnessNoise: number,
  isDarkTheme = false,
) {
  const [albedoC, aCtx] = makeCanvas(512, 512);
  const [bumpC, bCtx] = makeCanvas(512, 512);
  const [roughC, rCtx] = makeCanvas(512, 512);

  const cell = 512 / gridCount;
  // Grout background
  aCtx.fillStyle = `rgb(${groutRgb[0]},${groutRgb[1]},${groutRgb[2]})`;
  aCtx.fillRect(0, 0, 512, 512);

  bCtx.fillStyle = 'rgb(40,40,40)';
  bCtx.fillRect(0, 0, 512, 512);

  rCtx.fillStyle = 'rgb(210,210,210)';
  rCtx.fillRect(0, 0, 512, 512);

  const grout = Math.max(3, Math.floor(cell * 0.08));
  for (let gx = 0; gx < gridCount; gx++) {
    for (let gy = 0; gy < gridCount; gy++) {
      const hash = Math.sin(gx * 12.9898 + gy * 78.233) * 43758.5453;
      const rand = hash - Math.floor(hash);
      const shade = (rand - 0.5) * 18;
      const r = Math.max(0, Math.min(255, Math.round(baseRgb[0] + shade)));
      const g = Math.max(0, Math.min(255, Math.round(baseRgb[1] + shade * 0.95)));
      const b = Math.max(0, Math.min(255, Math.round(baseRgb[2] + shade * 0.8)));

      const x = gx * cell + grout * 0.5;
      const y = gy * cell + grout * 0.5;
      const s = cell - grout;

      aCtx.fillStyle = `rgb(${r},${g},${b})`;
      aCtx.fillRect(x, y, s, s);

      // Subtle inner tile bevel highlight & baked AO edge
      aCtx.strokeStyle = 'rgba(255,255,245,0.18)';
      aCtx.lineWidth = 1.5;
      aCtx.strokeRect(x + 1, y + 1, s - 2, s - 2);

      // Wet drip / grime streak variation
      if (rand > 0.66) {
        aCtx.fillStyle = isDarkTheme ? 'rgba(0,18,16,0.18)' : 'rgba(22,55,48,0.10)';
        aCtx.fillRect(x, y + s * 0.55, s, s * 0.45);
      }

      bCtx.fillStyle = `rgb(${215 + Math.round((rand - 0.5) * 20)},${215 + Math.round((rand - 0.5) * 20)},${215 + Math.round((rand - 0.5) * 20)})`;
      bCtx.fillRect(x, y, s, s);

      const roughVal = Math.max(20, Math.min(240, Math.round(wetnessNoise * 255 + (rand - 0.5) * 55)));
      rCtx.fillStyle = `rgb(${roughVal},${roughVal},${roughVal})`;
      rCtx.fillRect(x, y, s, s);
    }
  }

  // Waterline damp AO gradient band near bottom of tile sheet
  const aoGrad = aCtx.createLinearGradient(0, 390, 0, 512);
  aoGrad.addColorStop(0, 'rgba(6, 28, 25, 0)');
  aoGrad.addColorStop(1, 'rgba(6, 28, 25, 0.22)');
  aCtx.fillStyle = aoGrad;
  aCtx.fillRect(0, 390, 512, 122);

  const albedo = new THREE.CanvasTexture(albedoC);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.wrapS = THREE.RepeatWrapping;
  albedo.wrapT = THREE.RepeatWrapping;
  albedo.anisotropy = maxAniso;

  const bump = new THREE.CanvasTexture(bumpC);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;
  bump.anisotropy = maxAniso;

  const rough = new THREE.CanvasTexture(roughC);
  rough.wrapS = THREE.RepeatWrapping;
  rough.wrapT = THREE.RepeatWrapping;
  rough.anisotropy = maxAniso;

  return { albedo, bump, rough };
}

function createArrowSignTexture(maxAniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 256);
  ctx.fillStyle = '#ddd3b8';
  ctx.fillRect(0, 0, 512, 256);
  // Subtle tile lines
  ctx.strokeStyle = 'rgba(70,62,48,0.22)';
  ctx.lineWidth = 3;
  for (let x = 0; x <= 512; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 256);
    ctx.stroke();
  }
  for (let y = 0; y <= 256; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }
  // Bold stencil arrow matching Video 1
  ctx.fillStyle = '#2d2d29';
  ctx.font = 'bold 124px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('--->', 256, 128);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

function createDannioSignTexture(maxAniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(1024, 320);
  // Deep factory navy-teal enamel sign plate
  ctx.fillStyle = '#0c3559';
  ctx.fillRect(0, 0, 1024, 320);
  // Hazard yellow-amber bottom stripe
  ctx.fillStyle = '#e8b931';
  ctx.fillRect(0, 272, 1024, 48);
  ctx.fillStyle = '#182229';
  for (let x = -48; x < 1080; x += 72) {
    ctx.beginPath();
    ctx.moveTo(x, 272);
    ctx.lineTo(x + 36, 272);
    ctx.lineTo(x + 12, 320);
    ctx.lineTo(x - 24, 320);
    ctx.closePath();
    ctx.fill();
  }
  // Border & bolts
  ctx.strokeStyle = '#d9ecf7';
  ctx.lineWidth = 10;
  ctx.strokeRect(18, 18, 988, 240);

  // Subtle grime overlay
  const gr = ctx.createLinearGradient(0, 0, 0, 272);
  gr.addColorStop(0, 'rgba(255,255,255,0.08)');
  gr.addColorStop(0.65, 'rgba(0,0,0,0)');
  gr.addColorStop(1, 'rgba(10,32,26,0.45)');
  ctx.fillStyle = gr;
  ctx.fillRect(0, 0, 1024, 272);

  // Milk drop emblem on left
  ctx.fillStyle = '#53c8ff';
  ctx.beginPath();
  ctx.moveTo(132, 66);
  ctx.bezierCurveTo(174, 126, 188, 168, 132, 198);
  ctx.bezierCurveTo(76, 168, 90, 126, 132, 66);
  ctx.fill();
  ctx.fillStyle = '#eaf8ff';
  ctx.beginPath();
  ctx.arc(118, 152, 13, 0, Math.PI * 2);
  ctx.fill();

  // Main title
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 108px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('DANNİO', 228, 118);

  ctx.fillStyle = '#7ce2ff';
  ctx.font = '700 42px "Segoe UI", Arial, sans-serif';
  ctx.fillText('FABRİKASI  ·  ÜRETİM BLOK 01', 232, 198);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

function createDannioCrateTexture(maxAniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#1c5a8a';
  ctx.fillRect(0, 0, 512, 512);
  // White band
  ctx.fillStyle = '#e7f2f8';
  ctx.fillRect(24, 92, 464, 260);
  // Accent wave
  ctx.fillStyle = '#29b6f6';
  ctx.fillRect(24, 304, 464, 48);
  // Label
  ctx.fillStyle = '#0c3559';
  ctx.font = '900 84px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('DANNİO', 256, 190);
  ctx.fillStyle = '#d32f2f';
  ctx.font = '700 32px sans-serif';
  ctx.fillText('SÜT & YOĞURT', 256, 262);
  // Slatted crate frame
  ctx.strokeStyle = '#0f3654';
  ctx.lineWidth = 22;
  ctx.strokeRect(11, 11, 490, 490);
  // Damp streaks
  ctx.fillStyle = 'rgba(12, 40, 35, 0.25)';
  ctx.fillRect(0, 410, 512, 102);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

function createBrushedSteelTexture(maxAniso: number): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#a8b7bf';
  ctx.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 2) {
    const shade = 155 + Math.round(Math.sin(y * 0.45) * 14 + (Math.random() - 0.5) * 18);
    ctx.fillStyle = `rgb(${shade},${shade + 6},${shade + 10})`;
    ctx.fillRect(0, y, 512, 2);
  }
  // Welded tank seam bands
  ctx.fillStyle = '#6c7c85';
  ctx.fillRect(0, 120, 512, 8);
  ctx.fillRect(0, 384, 512, 8);
  // Subtle rust near base
  const rg = ctx.createLinearGradient(0, 390, 0, 512);
  rg.addColorStop(0, 'rgba(110,60,30,0)');
  rg.addColorStop(1, 'rgba(105,58,28,0.45)');
  ctx.fillStyle = rg;
  ctx.fillRect(0, 390, 512, 122);

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAniso;

  const bump = new THREE.CanvasTexture(c);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;
  bump.anisotropy = maxAniso;
  return { map, bump };
}

function createExitDoorTexture(maxAniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#385150';
  ctx.fillRect(0, 0, 512, 512);
  // Recessed panels
  ctx.fillStyle = '#2b403f';
  ctx.fillRect(48, 48, 416, 180);
  ctx.fillRect(48, 260, 416, 196);
  // Frame rivets
  ctx.strokeStyle = '#5f7673';
  ctx.lineWidth = 10;
  ctx.strokeRect(18, 18, 476, 476);
  // Rust streaks near bottom
  const rg = ctx.createLinearGradient(0, 350, 0, 512);
  rg.addColorStop(0, 'rgba(120,62,28,0)');
  rg.addColorStop(1, 'rgba(112,54,22,0.55)');
  ctx.fillStyle = rg;
  ctx.fillRect(0, 350, 512, 162);
  // ÇIKIŞ stencil
  ctx.fillStyle = '#d9ebe4';
  ctx.font = '800 58px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('ÇIKIŞ', 256, 138);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

function createConveyorTexture(maxAniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 512);
  ctx.fillStyle = '#2a3033';
  ctx.fillRect(0, 0, 256, 512);
  for (let y = 0; y < 512; y += 32) {
    ctx.fillStyle = '#3e484d';
    ctx.fillRect(10, y + 4, 236, 12);
    ctx.fillStyle = '#1b2022';
    ctx.fillRect(10, y + 16, 236, 4);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 4);
  tex.anisotropy = maxAniso;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
  g.addColorStop(0, 'rgba(3, 16, 14, 0.72)');
  g.addColorStop(0.55, 'rgba(3, 16, 14, 0.28)');
  g.addColorStop(1, 'rgba(3, 16, 14, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createTextPlaqueTexture(
  text: string,
  bgHex: string,
  fgHex: string,
  borderHex: string,
  maxAniso = 4,
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 512, 512);
  ctx.strokeStyle = borderHex;
  ctx.lineWidth = 22;
  ctx.strokeRect(18, 18, 476, 476);
  ctx.fillStyle = fgHex;
  ctx.font = '900 260px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 268);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

export function createMaterialBank(renderer: THREE.WebGLRenderer): MaterialBank {
  const maxAniso = Math.min(4, renderer.capabilities.getMaxAnisotropy());

  // Video 1 yellow-beige square pool tiles for floating platforms
  const yellowMaps = createTileTextures([216, 191, 134], [96, 76, 45], 8, maxAniso, 0.34);
  // Warm wet ivory walls/pillars — repeat vertically so tall 8m pillars keep square tiles
  const wallMaps = createTileTextures([204, 194, 165], [108, 102, 86], 6, maxAniso, 0.24);
  wallMaps.albedo.repeat.set(1, 2.2);
  wallMaps.bump.repeat.set(1, 2.2);
  wallMaps.rough.repeat.set(1, 2.2);
  const ceilingMaps = createTileTextures([186, 194, 182], [96, 108, 102], 4, maxAniso, 0.62);

  const arrowPillarSign = createArrowSignTexture(maxAniso);
  const dannioSignTex = createDannioSignTexture(maxAniso);
  const dannioCrateTex = createDannioCrateTexture(maxAniso);
  const steelMaps = createBrushedSteelTexture(maxAniso);
  const exitDoorTex = createExitDoorTexture(maxAniso);
  const conveyorTex = createConveyorTexture(maxAniso);
  const contactShadowTex = createContactShadowTexture();

  const yellowTile = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: yellowMaps.albedo,
    bumpMap: yellowMaps.bump,
    bumpScale: 0.045,
    roughnessMap: yellowMaps.rough,
    roughness: 0.52,
    metalness: 0.04,
  });

  const wetWall = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: wallMaps.albedo,
    bumpMap: wallMaps.bump,
    bumpScale: 0.05,
    roughnessMap: wallMaps.rough,
    roughness: 0.36,
    metalness: 0.05,
  });

  const wetPillar = new THREE.MeshStandardMaterial({
    color: 0xf4eee0,
    map: wallMaps.albedo,
    bumpMap: wallMaps.bump,
    bumpScale: 0.055,
    roughnessMap: wallMaps.rough,
    roughness: 0.28,
    metalness: 0.06,
  });

  const wetCeiling = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: ceilingMaps.albedo,
    roughness: 0.68,
    metalness: 0.02,
  });

  const dannioSteel = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: steelMaps.map,
    bumpMap: steelMaps.bump,
    bumpScale: 0.025,
    roughness: 0.26,
    metalness: 0.86,
  });

  const dannioBlue = new THREE.MeshStandardMaterial({
    color: 0x165b8c,
    roughness: 0.38,
    metalness: 0.25,
  });

  const factoryConveyor = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: conveyorTex,
    roughness: 0.72,
    metalness: 0.12,
  });

  const exitDoorSteel = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: exitDoorTex,
    roughness: 0.44,
    metalness: 0.68,
  });

  const allTextures: THREE.Texture[] = [
    yellowMaps.albedo,
    yellowMaps.bump,
    yellowMaps.rough,
    wallMaps.albedo,
    wallMaps.bump,
    wallMaps.rough,
    ceilingMaps.albedo,
    ceilingMaps.bump,
    ceilingMaps.rough,
    arrowPillarSign,
    dannioSignTex,
    dannioCrateTex,
    steelMaps.map,
    steelMaps.bump,
    exitDoorTex,
    conveyorTex,
    contactShadowTex,
  ];
  const allMaterials: THREE.Material[] = [
    yellowTile,
    wetWall,
    wetPillar,
    wetCeiling,
    dannioSteel,
    dannioBlue,
    factoryConveyor,
    exitDoorSteel,
  ];

  return {
    yellowTile,
    wetWall,
    wetPillar,
    wetCeiling,
    arrowPillarSign,
    dannioSignTex,
    dannioCrateTex,
    dannioSteel,
    dannioBlue,
    factoryConveyor,
    exitDoorSteel,
    contactShadowTex,
    dispose: () => {
      allTextures.forEach((t) => t.dispose());
      allMaterials.forEach((m) => m.dispose());
    },
  };
}
