// =============================================================================
// main.js : Babylon.js PBR描画・プロシージャル3Dステージ・ライブ3Dタイトル/ロビー
//           光学ポストプロセス・graphics.json読み込み・画質調整ツール(F8)・メインループ
// =============================================================================

// -----------------------------------------------------------------------------
// 1. GLOBAL STATE & LOBBY STATE
// -----------------------------------------------------------------------------
const gameState = {
  screen: 'title',       // 'title' | 'lobby' | 'battle'
  mode: 'local',         // 'local' | 'online'
  gameOver: false,
  winnerText: '',
  shakeIntensity: 0,
  chromaticPulse: 0,
  finishZoomTimer: 0,
  finishZoomTargetSlot: -1
};

const lobbyState = {
  stageId: 'battlefield',
  slots: [
    { slot: 0, type: 'human', label: '1P (YOU)', charId: 'balanced', cpuDiff: 'STRONG', connected: true },
    { slot: 1, type: 'cpu',   label: '2P (CPU)', charId: 'speed',    cpuDiff: 'STRONG', connected: false },
    { slot: 2, type: 'off',   label: '3P',       charId: 'power',    cpuDiff: 'NORMAL', connected: false },
    { slot: 3, type: 'off',   label: '4P',       charId: 'floaty',   cpuDiff: 'NORMAL', connected: false }
  ]
};

// Default Graphics Config (overridden by ./graphics.json when available)
let currentGraphicsConfig = {
  glowIntensity: 0.28,
  bloomWeight: 0.2,
  bloomThreshold: 0.9,
  exposure: 1.08,
  contrast: 0.98,
  envIntensity: 1.15,
  hemiIntensity: 0.7,
  keyIntensity: 1.4,
  rimIntensity: 0.95
};

let currentStage = STAGES['battlefield'];
let activeFighters = [];
let showcaseFighters = [];
let cpuControllers = [];
let hudElements = {};
let lastStocksCache = {};

// -----------------------------------------------------------------------------
// 2. DEVICE DETECTION & BABYLON.JS ENGINE / SCENE SETUP
// -----------------------------------------------------------------------------
const isTouchDevice =
  !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches && window.matchMedia('(hover: none)').matches) ||
  (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent));

function isCompactHUD() {
  return isTouchDevice || window.innerHeight <= 540;
}

const canvas = document.getElementById('game-canvas');
const engine = new BABYLON.Engine(canvas, true, {
  preserveDrawingBuffer: false,
  stencil: true,
  antialias: true,
  powerPreference: 'high-performance'
}, true);

const maxDpr = isTouchDevice ? 1.5 : 2.0;
engine.setHardwareScalingLevel(1 / Math.min(window.devicePixelRatio || 1, maxDpr));

const scene = new BABYLON.Scene(engine);
scene.useRightHandedSystem = true;
scene.clearColor = new BABYLON.Color4(0.02, 0.04, 0.09, 1.0);
scene.fogMode = BABYLON.Scene.FOGMODE_EXP2;
scene.fogColor = hexToColor3(currentStage.fogHex);
scene.fogDensity = currentStage.fogDensity;

const camera = new BABYLON.FreeCamera('mainCamera', new BABYLON.Vector3(0, 4.2, 20), scene);
camera.fov = (42 * Math.PI) / 180;
camera.minZ = 0.1;
camera.maxZ = 240;
camera.setTarget(new BABYLON.Vector3(0, 2.0, 0));

// Lighting Rig (Key + Sky/Ground Hemi + Metallic Rim + Core Under-glow)
const hemiLight = new BABYLON.HemisphericLight('hemiLight', new BABYLON.Vector3(0, 1, 0.25), scene);
hemiLight.intensity = currentGraphicsConfig.hemiIntensity;
hemiLight.diffuse = new BABYLON.Color3(0.78, 0.86, 0.98);
hemiLight.groundColor = new BABYLON.Color3(0.12, 0.16, 0.24);

const dirLight = new BABYLON.DirectionalLight('keyLight', new BABYLON.Vector3(-0.36, -0.84, -0.40).normalize(), scene);
dirLight.position = new BABYLON.Vector3(9, 20, 10);
dirLight.intensity = currentGraphicsConfig.keyIntensity;
dirLight.diffuse = new BABYLON.Color3(1.0, 0.98, 0.95);
dirLight.shadowMinZ = 2;
dirLight.shadowMaxZ = 52;

const rimLight = new BABYLON.DirectionalLight('rimLight', new BABYLON.Vector3(0.45, -0.35, 0.82).normalize(), scene);
rimLight.intensity = currentGraphicsConfig.rimIntensity;
rimLight.diffuse = hexToColor3(currentStage.trimColor);

const corePointLight = new BABYLON.PointLight('coreLight', new BABYLON.Vector3(0, -3.4, 2.5), scene);
corePointLight.intensity = 6;
corePointLight.range = 20;
corePointLight.diffuse = hexToColor3(currentStage.ambientBounce);

// Soft Shadow Generator
let shadowGenerator = null;
try {
  shadowGenerator = new BABYLON.ShadowGenerator(isTouchDevice ? 1024 : 2048, dirLight);
  shadowGenerator.usePercentageCloserFiltering = true;
  shadowGenerator.filteringQuality = isTouchDevice
    ? BABYLON.ShadowGenerator.QUALITY_LOW
    : BABYLON.ShadowGenerator.QUALITY_MEDIUM;
  shadowGenerator.bias = 0.0008;
  shadowGenerator.normalBias = 0.02;
  shadowGenerator.darkness = 0.32;
} catch (e) {
  shadowGenerator = null;
}

// GlowLayer (toned down to avoid blown-out white glare)
const glowLayer = new BABYLON.GlowLayer('glowLayer', scene, {
  mainTextureFixedSize: isTouchDevice ? 256 : 512,
  blurKernelSize: isTouchDevice ? 16 : 24
});
glowLayer.intensity = currentGraphicsConfig.glowIntensity;

// Post-Processing Pipeline (ACES Tone Mapping, Bloom, FXAA, Dynamic Chromatic Aberration)
let renderPipeline = null;
try {
  renderPipeline = new BABYLON.DefaultRenderingPipeline('pbrPipeline', true, scene, [camera]);
  renderPipeline.samples = isTouchDevice ? 1 : 4;
  renderPipeline.fxaaEnabled = true;
  renderPipeline.bloomEnabled = true;
  renderPipeline.bloomThreshold = currentGraphicsConfig.bloomThreshold;
  renderPipeline.bloomWeight = currentGraphicsConfig.bloomWeight;
  renderPipeline.bloomKernel = isTouchDevice ? 20 : 32;
  renderPipeline.bloomScale = 0.5;

  renderPipeline.imageProcessingEnabled = true;
  renderPipeline.imageProcessing.toneMappingEnabled = true;
  renderPipeline.imageProcessing.toneMappingType = BABYLON.ImageProcessingConfiguration.TONEMAPPING_ACES;
  renderPipeline.imageProcessing.contrast = currentGraphicsConfig.contrast;
  renderPipeline.imageProcessing.exposure = currentGraphicsConfig.exposure;
  renderPipeline.imageProcessing.vignetteEnabled = true;
  renderPipeline.imageProcessing.vignetteWeight = 1.1;
  renderPipeline.imageProcessing.vignetteStretch = 0.4;
  renderPipeline.imageProcessing.vignetteColor = new BABYLON.Color4(0.01, 0.02, 0.05, 0);

  renderPipeline.chromaticAberrationEnabled = true;
  renderPipeline.chromaticAberration.aberrationAmount = 0;
  renderPipeline.chromaticAberration.radialIntensity = 0.9;
} catch (e) {
  renderPipeline = null;
}

function triggerChromaticPulse(amount = 18) {
  gameState.chromaticPulse = Math.max(gameState.chromaticPulse, amount);
}

// Apply & Load graphics.json
function applyGraphicsConfig(cfg) {
  if (!cfg) return;
  Object.assign(currentGraphicsConfig, cfg);

  if (glowLayer) glowLayer.intensity = currentGraphicsConfig.glowIntensity;
  if (renderPipeline) {
    renderPipeline.bloomWeight = currentGraphicsConfig.bloomWeight;
    renderPipeline.bloomThreshold = currentGraphicsConfig.bloomThreshold;
    if (renderPipeline.imageProcessing) {
      renderPipeline.imageProcessing.exposure = currentGraphicsConfig.exposure;
      renderPipeline.imageProcessing.contrast = currentGraphicsConfig.contrast;
    }
  }
  scene.environmentIntensity = currentGraphicsConfig.envIntensity;
  if (hemiLight) hemiLight.intensity = currentGraphicsConfig.hemiIntensity;
  if (dirLight) dirLight.intensity = currentGraphicsConfig.keyIntensity;
  if (rimLight) rimLight.intensity = currentGraphicsConfig.rimIntensity;
}

async function loadGraphicsConfig() {
  try {
    const res = await fetch(`./graphics.json?t=${Date.now()}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    applyGraphicsConfig(data);
  } catch (err) {
    console.warn('graphics.json の読み込みに失敗したためデフォルト値を使用します:', err);
    applyGraphicsConfig(currentGraphicsConfig);
  }
}

// -----------------------------------------------------------------------------
// 3. PROCEDURAL PBR TEXTURES (NO EXTERNAL IMAGES OR .GLB NEEDED)
// -----------------------------------------------------------------------------
const sharedTextures = {};

function initProceduralTextures() {
  // 1) Carbon-Fiber Weave Normal Map
  const carbonSize = 128;
  const carbonTex = new BABYLON.DynamicTexture('carbonNormalTex', { width: carbonSize, height: carbonSize }, scene, true);
  const cCtx = carbonTex.getContext();
  const cImg = cCtx.createImageData(carbonSize, carbonSize);
  const heights = new Float32Array(carbonSize * carbonSize);
  for (let y = 0; y < carbonSize; y++) {
    for (let x = 0; x < carbonSize; x++) {
      const cellX = Math.floor(x / 8);
      const cellY = Math.floor(y / 8);
      const lx = (x % 8) / 8;
      const ly = (y % 8) / 8;
      const diag = (cellX + cellY) % 2 === 0;
      heights[y * carbonSize + x] = diag ? Math.sin(lx * Math.PI) * 0.85 : Math.sin(ly * Math.PI) * 0.85;
    }
  }
  for (let y = 0; y < carbonSize; y++) {
    for (let x = 0; x < carbonSize; x++) {
      const hL = heights[y * carbonSize + ((x - 1 + carbonSize) % carbonSize)];
      const hR = heights[y * carbonSize + ((x + 1) % carbonSize)];
      const hU = heights[((y - 1 + carbonSize) % carbonSize) * carbonSize + x];
      const hD = heights[((y + 1) % carbonSize) * carbonSize + x];
      const dx = (hL - hR) * 2.2;
      const dy = (hU - hD) * 2.2;
      const dz = 1.0;
      const inv = 1 / Math.hypot(dx, dy, dz);
      const i = (y * carbonSize + x) * 4;
      cImg.data[i] = Math.floor((dx * inv * 0.5 + 0.5) * 255);
      cImg.data[i + 1] = Math.floor((dy * inv * 0.5 + 0.5) * 255);
      cImg.data[i + 2] = Math.floor((dz * inv * 0.5 + 0.5) * 255);
      cImg.data[i + 3] = 255;
    }
  }
  cCtx.putImageData(cImg, 0, 0);
  carbonTex.update();
  carbonTex.uScale = 3.5;
  carbonTex.vScale = 3.5;
  sharedTextures.carbonBump = carbonTex;

  // 2) Hexagonal Energy Shield & Hologram Platform Texture
  const hexSize = 256;
  const hexTex = new BABYLON.DynamicTexture('hexGridTex', { width: hexSize, height: hexSize }, scene, true);
  const hCtx = hexTex.getContext();
  hCtx.fillStyle = 'rgba(130, 195, 255, 0.22)';
  hCtx.fillRect(0, 0, hexSize, hexSize);
  hCtx.strokeStyle = 'rgba(255, 255, 255, 0.96)';
  hCtx.lineWidth = 2.6;
  const r = 20;
  const dxHex = r * 1.5;
  const dyHex = r * Math.sqrt(3);
  for (let row = -1; row < hexSize / dyHex + 2; row++) {
    for (let col = -1; col < hexSize / dxHex + 2; col++) {
      const cx = col * dxHex;
      const cy = row * dyHex + (col % 2 === 0 ? 0 : dyHex * 0.5);
      hCtx.beginPath();
      for (let s = 0; s < 6; s++) {
        const ang = (Math.PI / 3) * s;
        const px = cx + r * Math.cos(ang);
        const py = cy + r * Math.sin(ang);
        if (s === 0) hCtx.moveTo(px, py);
        else hCtx.lineTo(px, py);
      }
      hCtx.closePath();
      hCtx.stroke();
    }
  }
  hexTex.update();
  hexTex.hasAlpha = true;
  hexTex.getAlphaFromRGB = true;
  hexTex.uScale = 2.5;
  hexTex.vScale = 2.5;
  sharedTextures.hexGrid = hexTex;

  // 3) Armored Sci-Fi Stage Deck Albedo & Panel Normal Map
  const deckSize = 512;
  const deckAlbedo = new BABYLON.DynamicTexture('deckAlbedoTex', { width: deckSize, height: deckSize }, scene, true);
  const daCtx = deckAlbedo.getContext();
  daCtx.fillStyle = '#253144';
  daCtx.fillRect(0, 0, deckSize, deckSize);

  for (let i = 0; i < 420; i++) {
    const y = Math.random() * deckSize;
    daCtx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.05)';
    daCtx.fillRect(0, y, deckSize, 1.5);
  }
  daCtx.strokeStyle = '#0e1522';
  daCtx.lineWidth = 4;
  for (let p = 0; p <= deckSize; p += 128) {
    daCtx.beginPath(); daCtx.moveTo(p, 0); daCtx.lineTo(p, deckSize); daCtx.stroke();
    daCtx.beginPath(); daCtx.moveTo(0, p); daCtx.lineTo(deckSize, p); daCtx.stroke();
  }
  daCtx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
  daCtx.lineWidth = 2;
  for (let x = 0; x < deckSize; x += 128) {
    for (let y = 0; y < deckSize; y += 128) {
      daCtx.strokeRect(x + 8, y + 8, 112, 112);
      daCtx.fillStyle = '#475569';
      for (const bx of [x + 16, x + 112]) {
        for (const by of [y + 16, y + 112]) {
          daCtx.beginPath();
          daCtx.arc(bx, by, 3, 0, Math.PI * 2);
          daCtx.fill();
        }
      }
    }
  }
  daCtx.save();
  daCtx.fillStyle = 'rgba(250, 204, 21, 0.14)';
  for (let x = -deckSize; x < deckSize * 2; x += 32) {
    daCtx.beginPath();
    daCtx.moveTo(x, 0);
    daCtx.lineTo(x + 14, 0);
    daCtx.lineTo(x - 10, 24);
    daCtx.lineTo(x - 24, 24);
    daCtx.closePath();
    daCtx.fill();
  }
  daCtx.restore();
  deckAlbedo.update();
  deckAlbedo.uScale = 3.0;
  deckAlbedo.vScale = 1.2;
  sharedTextures.deckAlbedo = deckAlbedo;

  const deckBump = new BABYLON.DynamicTexture('deckBumpTex', { width: 256, height: 256 }, scene, true);
  const dbCtx = deckBump.getContext();
  dbCtx.fillStyle = 'rgb(128,128,255)';
  dbCtx.fillRect(0, 0, 256, 256);
  for (let p = 0; p < 256; p += 64) {
    dbCtx.fillStyle = 'rgb(70,128,240)';
    dbCtx.fillRect(p, 0, 2, 256);
    dbCtx.fillStyle = 'rgb(186,128,240)';
    dbCtx.fillRect(p + 2, 0, 2, 256);
    dbCtx.fillStyle = 'rgb(128,70,240)';
    dbCtx.fillRect(0, p, 256, 2);
    dbCtx.fillStyle = 'rgb(128,186,240)';
    dbCtx.fillRect(0, p + 2, 256, 2);
  }
  deckBump.update();
  deckBump.uScale = 3.0;
  deckBump.vScale = 1.2;
  sharedTextures.deckBump = deckBump;

  // 4) Soft Radial Particle Flare Texture
  const flareSize = 64;
  const flareTex = new BABYLON.DynamicTexture('particleFlareTex', { width: flareSize, height: flareSize }, scene, true);
  const fCtx = flareTex.getContext();
  const grad = fCtx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.75)');
  grad.addColorStop(0.75, 'rgba(255,255,255,0.18)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  fCtx.fillStyle = grad;
  fCtx.fillRect(0, 0, flareSize, flareSize);
  flareTex.update();
  flareTex.hasAlpha = true;
  sharedTextures.particleFlare = flareTex;
}

initProceduralTextures();

// -----------------------------------------------------------------------------
// 4. HIGH-DETAIL PROCEDURAL STAGE BUILDER + IBL REFLECTION PROBE
// -----------------------------------------------------------------------------
let stageDisposables = [];
let stageAnimNodes = [];
let stageGlowExcluded = [];
let stageReflectionProbe = null;
let ambientParticleSystem = null;

function excludeFromGlow(mesh) {
  if (glowLayer && mesh) {
    glowLayer.addExcludedMesh(mesh);
    stageGlowExcluded.push(mesh);
  }
  return mesh;
}

function disposeCurrentStage() {
  if (ambientParticleSystem) {
    try { ambientParticleSystem.stop(); ambientParticleSystem.dispose(); } catch (e) {}
    ambientParticleSystem = null;
  }
  if (stageReflectionProbe) {
    try { stageReflectionProbe.dispose(); } catch (e) {}
    stageReflectionProbe = null;
  }
  for (const m of stageGlowExcluded) {
    try { glowLayer.removeExcludedMesh(m); } catch (e) {}
  }
  stageGlowExcluded = [];
  for (const d of stageDisposables) {
    try { d.dispose(); } catch (e) {}
  }
  stageDisposables = [];
  stageAnimNodes = [];
}

function createSkyDomeTexture(st) {
  const tex = new BABYLON.DynamicTexture(`skyTex_${st.id}`, { width: 1024, height: 512 }, scene, true);
  const ctx = tex.getContext();

  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, st.skyTop);
  grad.addColorStop(0.42, st.skyMid);
  grad.addColorStop(0.62, st.skyHorizon);
  grad.addColorStop(0.78, st.skyMid);
  grad.addColorStop(1.0, st.skyBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 512);

  // Subtle nebula clouds
  for (let i = 0; i < 14; i++) {
    const cx = Math.random() * 1024;
    const cy = 110 + Math.random() * 240;
    const rx = 120 + Math.random() * 200;
    const nGrad = ctx.createRadialGradient(cx, cy, 8, cx, cy, rx);
    nGrad.addColorStop(0, st.sunColor + '10');
    nGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = nGrad;
    ctx.fillRect(cx - rx, cy - rx * 0.45, rx * 2, rx * 0.9);
  }

  // Calm starfield
  const starCount = st.id === 'final' ? 180 : 110;
  for (let i = 0; i < starCount; i++) {
    const sx = Math.random() * 1024;
    const sy = Math.random() * 340;
    const sr = Math.random() * 1.4 + 0.4;
    ctx.fillStyle = `rgba(255,255,255,${0.12 + Math.random() * 0.42})`;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle horizon band
  const band = ctx.createLinearGradient(0, 270, 0, 345);
  band.addColorStop(0, 'rgba(255,255,255,0)');
  band.addColorStop(0.5, st.sunColor + '1a');
  band.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = band;
  ctx.fillRect(0, 270, 1024, 75);

  tex.update();
  return tex;
}

function buildStage(stageId) {
  disposeCurrentStage();
  currentStage = STAGES[stageId] || STAGES['battlefield'];
  const st = currentStage;

  scene.fogColor = hexToColor3(st.fogHex);
  scene.fogDensity = st.fogDensity;
  rimLight.diffuse = hexToColor3(st.trimColor);
  corePointLight.diffuse = hexToColor3(st.ambientBounce);
  hemiLight.groundColor = hexToColor3(st.ambientBounce).scale(0.28);

  const track = (obj) => { stageDisposables.push(obj); return obj; };

  // 1) Procedural Sky Dome + ReflectionProbe IBL
  const skyTex = track(createSkyDomeTexture(st));
  const skyMat = track(new BABYLON.StandardMaterial(`skyMat_${st.id}`, scene));
  skyMat.emissiveTexture = skyTex;
  skyMat.disableLighting = true;
  skyMat.backFaceCulling = false;
  skyMat.fogEnabled = false;

  const skyDome = track(BABYLON.MeshBuilder.CreateSphere('skyDome', {
    diameter: 185, segments: 24, sideOrientation: BABYLON.Mesh.BACKSIDE
  }, scene));
  skyDome.material = skyMat;
  skyDome.isPickable = false;
  excludeFromGlow(skyDome);

  try {
    stageReflectionProbe = new BABYLON.ReflectionProbe(`stageIBL_${st.id}`, 128, scene, true);
    stageReflectionProbe.renderList.push(skyDome);
    stageReflectionProbe.refreshRate = BABYLON.RenderTargetTexture.REFRESHRATE_RENDER_ONCE;
    scene.environmentTexture = stageReflectionProbe.cubeTexture;
    scene.environmentIntensity = currentGraphicsConfig.envIntensity;
  } catch (e) {
    scene.environmentTexture = null;
  }

  // 2) Shared Stage PBR Materials (calm matte-metal contrast so fighters pop)
  const deckMat = track(new BABYLON.PBRMaterial(`deckMat_${st.id}`, scene));
  deckMat.albedoColor = hexToColor3(st.deckColor);
  deckMat.albedoTexture = sharedTextures.deckAlbedo;
  deckMat.bumpTexture = sharedTextures.deckBump;
  deckMat.bumpTexture.level = 0.6;
  deckMat.metallic = 0.48;
  deckMat.roughness = 0.56;
  deckMat.clearCoat.isEnabled = true;
  deckMat.clearCoat.intensity = 0.12;
  deckMat.clearCoat.roughness = 0.35;

  const chassisMat = track(new BABYLON.PBRMaterial(`chassisMat_${st.id}`, scene));
  chassisMat.albedoColor = new BABYLON.Color3(0.09, 0.12, 0.18);
  chassisMat.metallic = 0.72;
  chassisMat.roughness = 0.52;
  chassisMat.bumpTexture = sharedTextures.carbonBump;
  chassisMat.bumpTexture.level = 0.4;

  const trimGlowMat = track(new BABYLON.PBRMaterial(`trimGlow_${st.id}`, scene));
  trimGlowMat.albedoColor = hexToColor3(st.trimColor);
  trimGlowMat.emissiveColor = hexToColor3(st.trimEmissive).scale(0.55);
  trimGlowMat.metallic = 0.25;
  trimGlowMat.roughness = 0.25;

  const bgDimGlowMat = track(new BABYLON.StandardMaterial(`bgDimGlow_${st.id}`, scene));
  bgDimGlowMat.emissiveColor = hexToColor3(st.trimEmissive).scale(0.36);
  bgDimGlowMat.disableLighting = true;
  bgDimGlowMat.alpha = 0.42;

  const ledgeGlowMat = track(new BABYLON.PBRMaterial(`ledgeGlow_${st.id}`, scene));
  ledgeGlowMat.albedoColor = hexToColor3(0xfde047);
  ledgeGlowMat.emissiveColor = hexToColor3(0xeab308).scale(0.55);
  ledgeGlowMat.metallic = 0.2;
  ledgeGlowMat.roughness = 0.2;

  const platMat = track(new BABYLON.PBRMaterial(`platMat_${st.id}`, scene));
  platMat.albedoColor = hexToColor3(st.platColor);
  platMat.emissiveColor = hexToColor3(st.platEmissive).scale(0.42);
  platMat.emissiveTexture = sharedTextures.hexGrid;
  platMat.metallic = 0.3;
  platMat.roughness = 0.25;
  platMat.alpha = 0.68;

  const mainW = st.main.right - st.main.left;
  const mainH = st.main.top - st.main.bottom;

  // 3) Multi-Layered Main Armored Deck
  const deckSlab = track(BABYLON.MeshBuilder.CreateBox('mainDeck', {
    width: mainW, height: 0.72, depth: 4.1
  }, scene));
  deckSlab.position.set(0, st.main.top - 0.36, 0);
  deckSlab.material = deckMat;
  deckSlab.receiveShadows = true;

  for (const zSide of [-2.08, 2.08]) {
    const rail = track(BABYLON.MeshBuilder.CreateBox('deckRail', {
      width: mainW - 0.2, height: 0.06, depth: 0.10
    }, scene));
    rail.position.set(0, st.main.top - 0.12, zSide);
    rail.material = bgDimGlowMat;
    excludeFromGlow(rail);
  }

  const centerLine = track(BABYLON.MeshBuilder.CreateBox('deckCenterLine', {
    width: mainW * 0.76, height: 0.02, depth: 0.08
  }, scene));
  centerLine.position.set(0, st.main.top - 0.005, 0);
  centerLine.material = bgDimGlowMat;
  excludeFromGlow(centerLine);

  const hull = track(BABYLON.MeshBuilder.CreateBox('mainHull', {
    width: mainW - 0.6, height: mainH - 0.72, depth: 3.5
  }, scene));
  hull.position.set(0, st.main.bottom + (mainH - 0.72) * 0.5, 0);
  hull.material = chassisMat;
  hull.receiveShadows = true;

  const ribCount = 5;
  for (let i = 0; i < ribCount; i++) {
    const rx = -mainW * 0.38 + (mainW * 0.76 * i) / (ribCount - 1);
    const rib = track(BABYLON.MeshBuilder.CreateBox(`hullRib_${i}`, {
      width: 0.34, height: mainH - 0.5, depth: 3.92
    }, scene));
    rib.position.set(rx, st.main.top - mainH * 0.52, 0);
    rib.material = chassisMat;
  }

  const underCone = track(BABYLON.MeshBuilder.CreateCylinder('underCore', {
    diameterTop: mainW * 0.56, diameterBottom: 2.2, height: 3.6, tessellation: 8
  }, scene));
  underCone.position.set(0, st.main.bottom - 1.75, 0);
  underCone.material = chassisMat;

  const coreRing = track(BABYLON.MeshBuilder.CreateTorus('coreRing', {
    diameter: 4.8, thickness: 0.2, tessellation: 32
  }, scene));
  coreRing.position.set(0, st.main.bottom - 1.6, 0);
  coreRing.material = bgDimGlowMat;
  excludeFromGlow(coreRing);
  stageAnimNodes.push({ node: coreRing, rotY: 0.85 });

  for (const side of [-1, 1]) {
    const podX = side * (mainW * 0.34);
    const pod = track(BABYLON.MeshBuilder.CreateCylinder(`thrPod_${side}`, {
      diameterTop: 1.5, diameterBottom: 1.0, height: 1.9, tessellation: 12
    }, scene));
    pod.position.set(podX, st.main.bottom - 0.8, 0);
    pod.material = chassisMat;

    const nozzleGlow = track(BABYLON.MeshBuilder.CreateDisc(`thrGlow_${side}`, {
      radius: 0.45, tessellation: 16
    }, scene));
    nozzleGlow.rotation.x = Math.PI / 2;
    nozzleGlow.position.set(podX, st.main.bottom - 1.76, 0);
    nozzleGlow.material = bgDimGlowMat;
    excludeFromGlow(nozzleGlow);
  }

  // 4) Ledge Grab Bumpers
  st.ledges.forEach((ledge, idx) => {
    const housing = track(BABYLON.MeshBuilder.CreateBox(`ledgeHouse_${idx}`, {
      width: 0.46, height: 0.48, depth: 4.22
    }, scene));
    housing.position.set(ledge.x - ledge.side * 0.16, ledge.y - 0.24, 0);
    housing.material = chassisMat;

    const beacon = track(BABYLON.MeshBuilder.CreateBox(`ledgeBeacon_${idx}`, {
      width: 0.22, height: 0.22, depth: 4.32
    }, scene));
    beacon.position.set(ledge.x, ledge.y - 0.10, 0);
    beacon.material = ledgeGlowMat;
  });

  // 5) Pass-Through Platforms
  st.passThrough.forEach((plat, idx) => {
    const pSlab = track(BABYLON.MeshBuilder.CreateBox(`passPlat_${idx}`, {
      width: plat.width, height: 0.14, depth: 2.5
    }, scene));
    pSlab.position.set(plat.x, plat.y - 0.07, 0);
    pSlab.material = platMat;
    pSlab.receiveShadows = true;

    for (const side of [-1, 1]) {
      const cap = track(BABYLON.MeshBuilder.CreateBox(`platCap_${idx}_${side}`, {
        width: 0.24, height: 0.28, depth: 2.68
      }, scene));
      cap.position.set(plat.x + side * (plat.width * 0.5), plat.y - 0.08, 0);
      cap.material = chassisMat;

      const capGlow = track(BABYLON.MeshBuilder.CreateBox(`platCapGlow_${idx}_${side}`, {
        width: 0.28, height: 0.06, depth: 2.74
      }, scene));
      capGlow.position.set(plat.x + side * (plat.width * 0.5), plat.y - 0.08, 0);
      capGlow.material = bgDimGlowMat;
      excludeFromGlow(capGlow);
    }
  });

  // 6) Stage-Unique Cinematic Background Architecture (excluded from Glow)
  const bgMat = track(new BABYLON.PBRMaterial(`bgPillarMat_${st.id}`, scene));
  bgMat.albedoColor = hexToColor3(st.deckColor).scale(1.15);
  bgMat.metallic = 0.45;
  bgMat.roughness = 0.62;

  const ringMat = track(new BABYLON.StandardMaterial(`bgRingMat_${st.id}`, scene));
  ringMat.emissiveColor = hexToColor3(st.ringColor).scale(0.30);
  ringMat.disableLighting = true;
  ringMat.alpha = 0.24;

  if (st.id === 'final') {
    const bhCore = track(BABYLON.MeshBuilder.CreateSphere('bhCore', { diameter: 11.5, segments: 28 }, scene));
    bhCore.position.set(0, 4.5, -26);
    const bhMat = track(new BABYLON.StandardMaterial('bhMat', scene));
    bhMat.emissiveColor = new BABYLON.Color3(0.01, 0.0, 0.03);
    bhMat.disableLighting = true;
    bhCore.material = bhMat;
    excludeFromGlow(bhCore);

    const bhHalo = track(BABYLON.MeshBuilder.CreateTorus('bhHalo', { diameter: 13.4, thickness: 0.42, tessellation: 48 }, scene));
    bhHalo.position.set(0, 4.5, -26);
    bhHalo.rotation.x = Math.PI / 2;
    bhHalo.material = bgDimGlowMat;
    excludeFromGlow(bhHalo);

    const accDisk = track(BABYLON.MeshBuilder.CreateTorus('accDisk', { diameter: 28, thickness: 0.28, tessellation: 64 }, scene));
    accDisk.position.set(0, 4.5, -26);
    accDisk.rotation.set(1.22, 0.22, 0);
    accDisk.material = ringMat;
    excludeFromGlow(accDisk);
    stageAnimNodes.push({ node: accDisk, rotZ: 0.28 });

    const accDisk2 = track(BABYLON.MeshBuilder.CreateTorus('accDisk2', { diameter: 21, thickness: 0.16, tessellation: 56 }, scene));
    accDisk2.position.set(0, 4.5, -26);
    accDisk2.rotation.set(1.32, -0.3, 0);
    accDisk2.material = ringMat;
    excludeFromGlow(accDisk2);
    stageAnimNodes.push({ node: accDisk2, rotZ: -0.45 });

    for (let i = -4; i <= 4; i++) {
      if (i === 0) continue;
      const mono = track(BABYLON.MeshBuilder.CreatePolyhedron(`mono_${i}`, { type: 1, size: 1.4 + Math.abs(i % 2) * 0.9 }, scene));
      mono.position.set(i * 6.5, -2 + (i % 3) * 4.2, -16 - Math.abs(i) * 2.5);
      mono.material = bgMat;
      stageAnimNodes.push({ node: mono, rotY: 0.25 * (i % 2 ? 1 : -1), bobY: 0.6, baseY: mono.position.y, phase: i });
    }
  } else if (st.id === 'twin_peaks') {
    const forgeSun = track(BABYLON.MeshBuilder.CreateSphere('forgeSun', { diameter: 16, segments: 24 }, scene));
    forgeSun.position.set(0, 2.5, -36);
    const sunMat = track(new BABYLON.StandardMaterial('forgeSunMat', scene));
    sunMat.emissiveColor = hexToColor3(0xea580c).scale(0.55);
    sunMat.disableLighting = true;
    forgeSun.material = sunMat;
    excludeFromGlow(forgeSun);

    for (let i = -5; i <= 5; i++) {
      const h = 24 + Math.abs(i % 3) * 10;
      const tower = track(BABYLON.MeshBuilder.CreateBox(`forgeTower_${i}`, { width: 2.8, height: h, depth: 2.8 }, scene));
      tower.position.set(i * 7.2, -4 + (i % 2) * 2.5, -18 - Math.abs(i) * 2.2);
      tower.material = bgMat;

      const lavaStrip = track(BABYLON.MeshBuilder.CreateBox(`forgeGlow_${i}`, { width: 0.28, height: h * 0.78, depth: 2.9 }, scene));
      lavaStrip.position.set(tower.position.x, tower.position.y, tower.position.z);
      lavaStrip.material = bgDimGlowMat;
      excludeFromGlow(lavaStrip);
    }

    const forgeRing = track(BABYLON.MeshBuilder.CreateTorus('forgeRing', { diameter: 25, thickness: 0.26, tessellation: 48 }, scene));
    forgeRing.position.set(0, 3.5, -19);
    forgeRing.rotation.x = Math.PI / 2;
    forgeRing.material = ringMat;
    excludeFromGlow(forgeRing);
    stageAnimNodes.push({ node: forgeRing, rotZ: 0.18 });
  } else {
    for (let i = -5; i <= 5; i++) {
      const h = 18 + Math.abs(i % 3) * 8;
      const spire = track(BABYLON.MeshBuilder.CreateCylinder(`citadelSpire_${i}`, {
        diameterTop: 1.4, diameterBottom: 2.6, height: h, tessellation: 6
      }, scene));
      spire.position.set(i * 6.8, -3 + (i % 2) * 3.2, -17 - Math.abs(i) * 2.0);
      spire.rotation.y = i * 0.25;
      spire.material = bgMat;

      const band = track(BABYLON.MeshBuilder.CreateTorus(`spireRing_${i}`, {
        diameter: 2.9, thickness: 0.12, tessellation: 18
      }, scene));
      band.position.set(spire.position.x, spire.position.y + h * 0.22, spire.position.z);
      band.material = bgDimGlowMat;
      excludeFromGlow(band);
    }

    const outerRing = track(BABYLON.MeshBuilder.CreateTorus('astroRingOuter', {
      diameter: 26, thickness: 0.24, tessellation: 64
    }, scene));
    outerRing.position.set(0, 4.2, -16);
    outerRing.rotation.x = Math.PI / 2;
    outerRing.material = ringMat;
    excludeFromGlow(outerRing);
    stageAnimNodes.push({ node: outerRing, rotZ: 0.16 });

    const innerRing = track(BABYLON.MeshBuilder.CreateTorus('astroRingInner', {
      diameter: 18, thickness: 0.14, tessellation: 48
    }, scene));
    innerRing.position.set(0, 4.2, -16);
    innerRing.rotation.set(Math.PI / 2 + 0.28, 0.2, 0);
    innerRing.material = bgDimGlowMat;
    excludeFromGlow(innerRing);
    stageAnimNodes.push({ node: innerRing, rotZ: -0.32 });
  }

  // 7) Subtle Blast Zone Frame Lines
  const bz = st.blastZones;
  const bzPoints = [
    new BABYLON.Vector3(bz.left, bz.bottom, -0.5),
    new BABYLON.Vector3(bz.right, bz.bottom, -0.5),
    new BABYLON.Vector3(bz.right, bz.top, -0.5),
    new BABYLON.Vector3(bz.left, bz.top, -0.5),
    new BABYLON.Vector3(bz.left, bz.bottom, -0.5)
  ];
  const bzLines = track(BABYLON.MeshBuilder.CreateLines('blastZoneLines', { points: bzPoints }, scene));
  bzLines.color = hexToColor3(st.trimColor);
  bzLines.alpha = 0.18;

  // 8) Subtle Ambient Atmosphere Dust
  try {
    const amb = new BABYLON.ParticleSystem(`amb_${st.id}`, isTouchDevice ? 45 : 90, scene);
    amb.particleTexture = sharedTextures.particleFlare;
    amb.emitter = new BABYLON.Vector3(0, -4, -3);
    amb.minEmitBox = new BABYLON.Vector3(-18, -4, -10);
    amb.maxEmitBox = new BABYLON.Vector3(18, 12, 4);
    const c1 = hexToColor3(st.trimColor);
    amb.color1 = new BABYLON.Color4(c1.r, c1.g, c1.b, 0.24);
    amb.color2 = new BABYLON.Color4(1, 1, 1, 0.14);
    amb.colorDead = new BABYLON.Color4(c1.r, c1.g, c1.b, 0);
    amb.minSize = 0.05;
    amb.maxSize = 0.14;
    amb.minLifeTime = 2.6;
    amb.maxLifeTime = 5.4;
    amb.emitRate = isTouchDevice ? 8 : 16;
    amb.blendMode = BABYLON.ParticleSystem.BLENDMODE_ADD;
    amb.direction1 = new BABYLON.Vector3(-0.6, 0.8, -0.2);
    amb.direction2 = new BABYLON.Vector3(0.6, 2.2, 0.2);
    amb.minEmitPower = 0.5;
    amb.maxEmitPower = 1.4;
    amb.start();
    ambientParticleSystem = amb;
  } catch (e) {}

  const stageBadge = document.getElementById('stage-badge');
  if (stageBadge) stageBadge.textContent = `STAGE: ${st.subName}`;
}

// -----------------------------------------------------------------------------
// 5. LIVE 3D SHOWCASE FIGHTERS (TITLE & LOBBY REAL-TIME PREVIEW)
// -----------------------------------------------------------------------------
function clearShowcaseFighters() {
  for (const f of showcaseFighters) f.dispose();
  showcaseFighters = [];
}

function rebuildShowcaseFighters() {
  clearShowcaseFighters();
  if (gameState.screen === 'battle') return;

  if (gameState.screen === 'title') {
    const lineup = [
      { slot: 0, charId: 'balanced', x: -3.4, facing: 1 },
      { slot: 1, charId: 'speed',    x: -1.15, facing: 1 },
      { slot: 2, charId: 'power',    x:  1.25, facing: -1 },
      { slot: 3, charId: 'floaty',   x:  3.45, facing: -1 }
    ];
    for (const item of lineup) {
      const f = new Fighter(item.slot, `${item.slot + 1}P`, item.charId, item.x, true);
      f.facing = item.facing;
      f.y = currentStage.main.top;
      f.syncTransform();
      showcaseFighters.push(f);
    }
  } else if (gameState.screen === 'lobby') {
    const activeSlots = lobbyState.slots.filter((s) => s.type !== 'off');
    const count = activeSlots.length;
    const spacing = count <= 2 ? 4.0 : (count === 3 ? 3.2 : 2.65);
    activeSlots.forEach((slotCfg, i) => {
      const x = (i - (count - 1) / 2) * spacing;
      const f = new Fighter(slotCfg.slot, `${slotCfg.slot + 1}P`, slotCfg.charId, x, true);
      f.facing = x <= 0 ? 1 : -1;
      f.y = currentStage.main.top;
      f.syncTransform();
      showcaseFighters.push(f);
    });
  }
}

// -----------------------------------------------------------------------------
// 6. VFX & PROJECTILE SYSTEM
// -----------------------------------------------------------------------------
const vfxList = [];
const projectiles = [];

function emitSound(name, arg1 = false, arg2 = 0) {
  sfx.playByName(name, arg1, arg2);
  if (netManager && netManager.isHost()) {
    netManager.queueEvent({ kind: 'sfx', name, arg1, arg2 });
  }
}

function dispatchVFXLocal(type, x, y, color = 0x38bdf8, count = 12, scale = 1.0) {
  if (type === 'ring') spawnJumpRing(x, y, color);
  else if (type === 'burst') spawnHitBurst(x, y, color, count, scale);
  else if (type === 'kobeam') spawnKOBeam(x, y, color);
  else if (type === 'neontrail') spawnNeonTrail(x, y, color);
  else if (type === 'speedlines') triggerSpeedLines();
  else if (type === 'finishzoom') activateFinishZoomVisual(count);
}

function emitVFX(type, x, y, color = 0x38bdf8, count = 12, scale = 1.0) {
  dispatchVFXLocal(type, x, y, color, count, scale);
  if (netManager && netManager.isHost()) {
    netManager.queueEvent({ kind: 'vfx', type, x, y, color, count, scale });
  }
}

let speedLinesTimeout = null;
function triggerSpeedLines() {
  const el = document.getElementById('speed-lines-overlay');
  if (!el) return;
  el.classList.remove('hidden');
  clearTimeout(speedLinesTimeout);
  speedLinesTimeout = setTimeout(() => el.classList.add('hidden'), 210);
}

function activateFinishZoomVisual(targetSlot) {
  gameState.finishZoomTimer = 0.42;
  gameState.finishZoomTargetSlot = targetSlot;
  triggerChromaticPulse(28);
  canvas.classList.add('finish-zoom-active');
  const fzOverlay = document.getElementById('finish-zoom-overlay');
  if (fzOverlay) fzOverlay.classList.remove('hidden');
  triggerSpeedLines();
}

function checkAndTriggerFinishZoom(victim, attacker) {
  if (victim.finishZoomUsed || gameState.finishZoomTimer > 0) return;
  const living = activeFighters.filter((f) => !f.eliminated);
  if (living.length !== 2 || victim.stocks !== 1) return;

  let sx = victim.x;
  let sy = victim.y;
  let svx = victim.vx;
  let svy = victim.vy;
  const grav = victim.charSpec.gravity;
  const bz = currentStage.blastZones;
  const st = currentStage.main;
  const dtStep = 1 / 60;

  for (let step = 0; step < 58; step++) {
    svy -= grav * dtStep;
    svx *= 0.965;
    svy *= 0.975;
    sx += svx * dtStep;
    sy += svy * dtStep;

    if (
      sy <= st.top && sy >= st.bottom &&
      sx + victim.radius * 0.65 >= st.left &&
      sx - victim.radius * 0.65 <= st.right
    ) {
      return;
    }

    if (sx < bz.left || sx > bz.right || sy > bz.top || sy < bz.bottom) {
      victim.finishZoomUsed = true;
      emitSound('finishZoom');
      emitVFX('finishzoom', victim.x, victim.y, 0xef4444, victim.slotIndex, 1.0);
      return;
    }
  }
}

function createUnlitMat(name, hexColor, alpha = 1.0, intensity = 1.1) {
  const mat = new BABYLON.StandardMaterial(name, scene);
  mat.emissiveColor = hexToColor3(hexColor).scale(intensity);
  mat.disableLighting = true;
  mat.alpha = alpha;
  mat.backFaceCulling = false;
  return mat;
}

function spawnNeonTrail(x, y, colorHex = 0x38bdf8) {
  const mesh = BABYLON.MeshBuilder.CreateTorus('vfx_neon', { diameter: 0.68, thickness: 0.12, tessellation: 16 }, scene);
  const mat = createUnlitMat('vfx_neonMat', colorHex, 0.8, 1.1);
  mesh.material = mat;
  mesh.rotation.x = Math.PI / 2;
  mesh.position.set(x, y, -0.05);
  vfxList.push({ type: 'neontrail', mesh, mat, life: 0, maxLife: 0.34 });
}

function spawnJumpRing(x, y, color = 0x38bdf8) {
  const mesh = BABYLON.MeshBuilder.CreateTorus('vfx_ring', { diameter: 0.56, thickness: 0.08, tessellation: 24 }, scene);
  const mat = createUnlitMat('vfx_ringMat', color, 0.85, 1.1);
  mesh.material = mat;
  mesh.position.set(x, y + 0.04, 0);
  vfxList.push({ type: 'ring', mesh, mat, life: 0, maxLife: 0.28 });
}

function spawnHitBurst(x, y, color = 0xfef08a, count = 14, scale = 1.0) {
  const flash = BABYLON.MeshBuilder.CreateSphere('vfx_flash', { diameter: 1.0 * scale, segments: 12 }, scene);
  const flashMat = createUnlitMat('vfx_flashMat', 0xffffff, 0.9, 1.3);
  flash.material = flashMat;
  flash.position.set(x, y, 0.32);
  vfxList.push({ type: 'flash', mesh: flash, mat: flashMat, life: 0, maxLife: 0.14 });

  const wave = BABYLON.MeshBuilder.CreateTorus('vfx_wave', { diameter: 0.7 * scale, thickness: 0.07, tessellation: 20 }, scene);
  const waveMat = createUnlitMat('vfx_waveMat', color, 0.85, 1.2);
  wave.material = waveMat;
  wave.rotation.x = Math.PI / 2;
  wave.position.set(x, y, 0.26);
  vfxList.push({ type: 'wave', mesh: wave, mat: waveMat, life: 0, maxLife: 0.22 });

  try {
    const ps = new BABYLON.ParticleSystem('hitSparks', Math.max(20, count * 2), scene);
    ps.particleTexture = sharedTextures.particleFlare;
    ps.emitter = new BABYLON.Vector3(x, y, 0.22);
    const c = hexToColor3(color);
    ps.color1 = new BABYLON.Color4(1, 1, 1, 1);
    ps.color2 = new BABYLON.Color4(c.r, c.g, c.b, 1);
    ps.colorDead = new BABYLON.Color4(c.r, c.g, c.b, 0);
    ps.minSize = 0.14 * scale;
    ps.maxSize = 0.34 * scale;
    ps.minLifeTime = 0.18;
    ps.maxLifeTime = 0.36;
    ps.manualEmitCount = Math.min(48, Math.floor(count * 1.5));
    ps.blendMode = BABYLON.ParticleSystem.BLENDMODE_ADD;
    ps.direction1 = new BABYLON.Vector3(-1, -1, -0.4);
    ps.direction2 = new BABYLON.Vector3(1, 1, 0.4);
    ps.minEmitPower = 6 * scale;
    ps.maxEmitPower = 15 * scale;
    ps.gravity = new BABYLON.Vector3(0, -14, 0);
    ps.disposeOnStop = true;
    ps.targetStopDuration = 0.08;
    ps.start();
  } catch (e) {}
}

function spawnSmokeTrail(x, y, highDamage = false) {
  const mesh = BABYLON.MeshBuilder.CreateSphere('vfx_smoke', { diameter: highDamage ? 0.46 : 0.32, segments: 8 }, scene);
  const mat = createUnlitMat('vfx_smokeMat', highDamage ? 0xf97316 : 0xe2e8f0, 0.65, highDamage ? 1.1 : 0.65);
  mesh.material = mat;
  mesh.position.set(x + (Math.random() - 0.5) * 0.28, y + (Math.random() - 0.5) * 0.28, -0.1);
  vfxList.push({
    type: 'smoke', mesh, mat,
    vx: (Math.random() - 0.5) * 1.2, vy: 0.8 + Math.random() * 1.2,
    life: 0, maxLife: 0.32
  });
}

function spawnKOBeam(x, y, colorHex) {
  const angle = Math.atan2(-y, -x);
  const beam = BABYLON.MeshBuilder.CreateCylinder('vfx_kobeam', {
    diameterTop: 0.4, diameterBottom: 4.4, height: 28, tessellation: 18, hasRings: false
  }, scene);
  const mat = createUnlitMat('vfx_kobeamMat', colorHex, 0.88, 1.45);
  beam.material = mat;
  beam.position.set(x, y, 0);
  beam.rotation.z = angle - Math.PI / 2;
  vfxList.push({ type: 'kobeam', mesh: beam, mat, life: 0, maxLife: 0.55 });
  triggerChromaticPulse(24);
  spawnHitBurst(Math.max(-18, Math.min(18, x)), Math.max(-11, Math.min(15, y)), colorHex, 26, 1.8);
}

function spawnProjectile(owner) {
  const spec = owner.charSpec;
  const dir = owner.facing;
  const startX = owner.x + dir * (owner.radius + 0.44);
  const startY = owner.y + 0.88;

  const mesh = BABYLON.MeshBuilder.CreateSphere('proj_outer', { diameter: spec.projRadius * 2, segments: 14 }, scene);
  const mat = createUnlitMat('proj_mat', owner.accentColor, 0.88, 1.35);
  mesh.material = mat;
  mesh.position.set(startX, startY, 0.12);

  const core = BABYLON.MeshBuilder.CreateSphere('proj_core', { diameter: spec.projRadius * 1.05, segments: 10 }, scene);
  const coreMat = createUnlitMat('proj_coreMat', 0xffffff, 1.0, 1.6);
  core.material = coreMat;
  core.parent = mesh;

  projectiles.push({
    owner, mesh, mat, core, coreMat,
    x: startX, y: startY,
    vx: dir * spec.projSpeed, vy: 0,
    radius: spec.projRadius,
    damage: spec.projDmg,
    baseKB: 3.4 * spec.kbMult,
    kbGrowth: 0.04 * spec.kbMult,
    angleDeg: 32,
    life: spec.projLife
  });
}

function disposeProjectile(p) {
  try { p.core.dispose(); } catch (e) {}
  try { p.coreMat.dispose(); } catch (e) {}
  try { p.mesh.dispose(); } catch (e) {}
  try { p.mat.dispose(); } catch (e) {}
}

function updateProjectiles(dt, fighters) {
  for (let i = 0; i < projectiles.length; i++) {
    const p1 = projectiles[i];
    if (p1.life <= 0) continue;
    for (let j = i + 1; j < projectiles.length; j++) {
      const p2 = projectiles[j];
      if (p2.life <= 0 || p1.owner === p2.owner) continue;
      if (Math.hypot(p1.x - p2.x, p1.y - p2.y) <= p1.radius + p2.radius) {
        p1.life = 0;
        p2.life = 0;
        emitSound('shieldBlock');
        emitVFX('burst', (p1.x + p2.x) * 0.5, (p1.y + p2.y) * 0.5, 0xfef08a, 10, 0.9);
      }
    }
  }

  for (let i = projectiles.length - 1; i >= 0; i--) {
    const p = projectiles[i];
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.mesh.position.set(p.x, p.y, 0.12);
    p.mesh.rotation.z += dt * 15;

    let remove = p.life <= 0;

    if (!remove) {
      for (const target of fighters) {
        if (!target || target === p.owner || target.eliminated) continue;

        if (target.state === 'attack' && target.attackType && ATTACK_DATA[target.attackType]) {
          const atk = ATTACK_DATA[target.attackType];
          if (atk.radius > 0 && target.attackFrame >= atk.startup && target.attackFrame < atk.startup + atk.active) {
            const hx = target.x + atk.offsetX * target.facing;
            const hy = target.y + atk.offsetY;
            if (Math.hypot(p.x - hx, p.y - hy) <= p.radius + atk.radius) {
              emitSound('shieldBlock');
              emitVFX('burst', p.x, p.y, 0xfef08a, 9, 0.85);
              remove = true;
              break;
            }
          }
        }

        if (target.invulnTimer > 0 || target.state === 'respawn' || target.state === 'grabbed') continue;

        if (target.state === 'shield') {
          const shieldCenterY = target.y + 0.85;
          const shieldRadius = target.getShieldWorldRadius();
          const dist = Math.hypot(p.x - target.x, p.y - shieldCenterY);
          if (dist <= p.radius + shieldRadius) {
            target.onShieldHit(p.damage, Math.sign(p.vx) || p.owner.facing, null);
            emitVFX('burst', p.x, p.y, 0x38bdf8, 8, 0.85);
            remove = true;
            break;
          }
        } else {
          const oppCenterY = target.y + target.height * 0.5;
          const dist = Math.hypot(p.x - target.x, p.y - oppCenterY);
          if (dist <= p.radius + target.radius * 1.1) {
            const dir = Math.sign(p.vx) || p.owner.facing;
            target.receiveHit(p.damage, p.baseKB, p.kbGrowth, p.angleDeg, dir, p.x, p.y, false, p.owner, true, false);
            remove = true;
            break;
          }
        }
      }
    }

    if (remove) {
      disposeProjectile(p);
      projectiles.splice(i, 1);
    }
  }
}

function clearAllProjectiles() {
  for (let i = projectiles.length - 1; i >= 0; i--) {
    disposeProjectile(projectiles[i]);
  }
  projectiles.length = 0;
}

function updateVFX(dt) {
  for (let i = vfxList.length - 1; i >= 0; i--) {
    const v = vfxList[i];
    v.life += dt;
    const t = v.life / v.maxLife;
    if (t >= 1) {
      try { v.mesh.dispose(); } catch (e) {}
      try { v.mat.dispose(); } catch (e) {}
      vfxList.splice(i, 1);
      continue;
    }
    if (v.type === 'ring') {
      const s = 1 + t * 3.5;
      v.mesh.scaling.set(s, 1, s);
      v.mat.alpha = (1 - t) * 0.85;
    } else if (v.type === 'wave') {
      const s = 1 + t * 3.8;
      v.mesh.scaling.set(s, s, 1);
      v.mat.alpha = (1 - t) * 0.82;
    } else if (v.type === 'flash') {
      const s = 1 + t * 1.85;
      v.mesh.scaling.setAll(s);
      v.mat.alpha = 1 - t;
    } else if (v.type === 'smoke') {
      v.mesh.position.x += v.vx * dt;
      v.mesh.position.y += v.vy * dt;
      v.mesh.scaling.setAll(1 + t * 1.25);
      v.mat.alpha = (1 - t) * 0.65;
    } else if (v.type === 'kobeam') {
      v.mesh.scaling.set(1 - t * 0.72, 1, 1 - t * 0.72);
      v.mat.alpha = (1 - t) * 0.88;
    } else if (v.type === 'neontrail') {
      const s = 1.18 - t * 0.85;
      v.mesh.scaling.set(s, s, 1);
      v.mat.alpha = (1 - t) * 0.82;
    }
  }
}

// -----------------------------------------------------------------------------
// 7. MATCH LIFECYCLE, FIGHTER SPAWNING & DYNAMIC HUD
// -----------------------------------------------------------------------------
function getLocalFighter() {
  const slotIdx = netManager.isOnline() ? netManager.localSlot : 0;
  return activeFighters.find((f) => f.slotIndex === slotIdx) || null;
}

function clearFighters() {
  for (const f of activeFighters) f.dispose();
  activeFighters = [];
  cpuControllers = [];
}

let lastHudCompactMode = null;

function buildDynamicHUD() {
  const container = document.getElementById('hud-container');
  container.innerHTML = '';
  hudElements = {};
  lastStocksCache = {};

  const mobileSlim = isCompactHUD();
  lastHudCompactMode = mobileSlim;
  const multi = activeFighters.length >= 3;

  if (mobileSlim) {
    const widthClass = multi ? 'w-20 px-1.5 py-1' : 'w-24 sm:w-28 px-2 py-1';
    activeFighters.forEach((f) => {
      const theme = SLOT_THEMES[f.slotIndex];
      const shortTag = f.slotIndex === (netManager.isOnline() ? netManager.localSlot : 0)
        ? `${f.slotIndex + 1}P★`
        : `${f.slotIndex + 1}P`;
      const card = document.createElement('div');
      card.id = `hud-slot-${f.slotIndex}`;
      card.className = `relative ${widthClass} rounded-xl bg-slate-950/65 border ${theme.border} shadow-lg backdrop-blur-md transition-opacity`;
      card.innerHTML = `
        <div class="flex items-center justify-between gap-1">
          <span class="px-1 py-0.2 rounded ${theme.badgeBg} text-[9px] font-black leading-tight">${shortTag}</span>
          <div id="stocks-${f.slotIndex}" class="flex items-center gap-0.5"></div>
        </div>
        <div class="flex items-baseline justify-between gap-1 mt-0.5">
          <div class="w-8 sm:w-10 h-1 bg-slate-800/90 rounded-full overflow-hidden self-center">
            <div id="shield-${f.slotIndex}" class="h-full ${theme.shieldBar} transition-all duration-75" style="width: 100%"></div>
          </div>
          <div class="flex items-baseline">
            <span id="dmg-${f.slotIndex}" class="smash-font text-xl sm:text-2xl font-black text-white leading-none drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]">0</span>
            <span class="smash-font text-[10px] font-bold text-slate-300 ml-0.5">%</span>
          </div>
        </div>
      `;
      container.appendChild(card);

      hudElements[f.slotIndex] = {
        card,
        dmgEl: card.querySelector(`#dmg-${f.slotIndex}`),
        stocksEl: card.querySelector(`#stocks-${f.slotIndex}`),
        shieldEl: card.querySelector(`#shield-${f.slotIndex}`),
        stateEl: null,
        dotSize: 'w-2 h-2',
        theme
      };
      lastStocksCache[f.slotIndex] = -1;
    });
  } else {
    const widthClass = multi ? 'w-38 lg:w-44 p-2.5' : 'w-44 lg:w-52 p-3.5';
    const dmgSizeClass = multi ? 'text-3xl lg:text-4xl' : 'text-4xl lg:text-5xl';

    activeFighters.forEach((f) => {
      const theme = SLOT_THEMES[f.slotIndex];
      const card = document.createElement('div');
      card.id = `hud-slot-${f.slotIndex}`;
      card.className = `relative ${widthClass} rounded-2xl bg-gradient-to-br ${theme.cardGrad} border-2 ${theme.border} shadow-2xl backdrop-blur-md transition-opacity`;
      card.innerHTML = `
        <div class="flex items-center justify-between gap-1 mb-0.5">
          <span class="px-1.5 py-0.5 rounded-md ${theme.badgeBg} text-[10px] font-black tracking-wider truncate">${f.label}</span>
          <div id="stocks-${f.slotIndex}" class="flex items-center gap-1"></div>
        </div>
        <div class="flex items-center justify-between text-[10px]">
          <span class="font-bold text-slate-200 truncate">${f.charSpec.name}</span>
          <span class="cyber-font text-[9px] text-slate-400">${f.charSpec.enName}</span>
        </div>
        <div class="flex items-baseline justify-end gap-0.5">
          <span id="dmg-${f.slotIndex}" class="smash-font ${dmgSizeClass} font-black text-white drop-shadow-[0_3px_6px_rgba(0,0,0,0.9)]">0</span>
          <span class="smash-font text-base font-bold text-slate-300">%</span>
        </div>
        <div class="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden mt-1 border border-slate-700/70">
          <div id="shield-${f.slotIndex}" class="h-full ${theme.shieldBar} transition-all duration-75" style="width: 100%"></div>
        </div>
        <div id="state-${f.slotIndex}" class="cyber-font text-[9px] ${theme.text} font-bold truncate mt-0.5 text-right">READY</div>
      `;
      container.appendChild(card);

      hudElements[f.slotIndex] = {
        card,
        dmgEl: card.querySelector(`#dmg-${f.slotIndex}`),
        stocksEl: card.querySelector(`#stocks-${f.slotIndex}`),
        shieldEl: card.querySelector(`#shield-${f.slotIndex}`),
        stateEl: card.querySelector(`#state-${f.slotIndex}`),
        dotSize: 'w-3 h-3',
        theme
      };
      lastStocksCache[f.slotIndex] = -1;
    });
  }
}

function getDamageColor(dmg) {
  if (dmg < 40) return '#ffffff';
  if (dmg < 80) return '#fde047';
  if (dmg < 120) return '#fb923c';
  return '#ef4444';
}

function triggerHudShake(slotIndex) {
  const h = hudElements[slotIndex];
  if (!h) return;
  h.card.classList.remove('shake-hud');
  void h.card.offsetWidth;
  h.card.classList.add('shake-hud');
}

function updateHUD() {
  activeFighters.forEach((f) => {
    const h = hudElements[f.slotIndex];
    if (!h) return;

    h.card.style.opacity = f.eliminated ? '0.4' : '1';
    h.dmgEl.textContent = Math.floor(f.damage);
    h.dmgEl.style.color = getDamageColor(f.damage);
    h.shieldEl.style.width = `${Math.max(0, Math.min(100, f.shieldHP))}%`;

    if (lastStocksCache[f.slotIndex] !== f.stocks) {
      lastStocksCache[f.slotIndex] = f.stocks;
      const sz = h.dotSize || 'w-2.5 h-2.5';
      let dots = '';
      for (let i = 0; i < 3; i++) {
        dots += i < f.stocks
          ? `<span class="${sz} rounded-full ${h.theme.stockDot}"></span>`
          : `<span class="${sz} rounded-full bg-slate-800 border border-slate-600"></span>`;
      }
      h.stocksEl.innerHTML = dots;
    }

    if (h.stateEl) {
      const label = f.eliminated
        ? 'KO OUT'
        : (f.state === 'attack' && f.attackType && ATTACK_DATA[f.attackType]
            ? ATTACK_DATA[f.attackType].name
            : f.state.toUpperCase());
      h.stateEl.textContent = label;
    }
  });
}

function startBattleFromLobby() {
  clearShowcaseFighters();
  clearAllProjectiles();
  netManager.syncGuestProjectiles([]);
  clearFighters();
  buildStage(lobbyState.stageId);

  const spawns = currentStage.spawns;
  lobbyState.slots.forEach((slotCfg, idx) => {
    if (slotCfg.type === 'off') return;
    const isMe = (gameState.mode === 'online' && idx === netManager.localSlot) || (gameState.mode === 'local' && idx === 0);
    let label = `${idx + 1}P`;
    if (slotCfg.type === 'cpu') {
      const diffMap = { WEAK: '弱', NORMAL: '中', STRONG: '強' };
      label = `${idx + 1}P CPU(${diffMap[slotCfg.cpuDiff] || '強'})`;
    } else if (isMe) {
      label = `${idx + 1}P (YOU)`;
    } else {
      label = `${idx + 1}P PLAYER`;
    }

    const fighter = new Fighter(idx, label, slotCfg.charId, spawns[idx], false);
    activeFighters.push(fighter);

    if (slotCfg.type === 'cpu' && !netManager.isGuest()) {
      cpuControllers.push(new CPUController(fighter, slotCfg.cpuDiff || 'STRONG'));
    }
  });

  gameState.screen = 'battle';
  gameState.gameOver = false;
  gameState.winnerText = '';
  gameState.shakeIntensity = 0;
  gameState.finishZoomTimer = 0;
  gameState.finishZoomTargetSlot = -1;

  buildDynamicHUD();
  updateHUD();
  canvas.classList.remove('finish-zoom-active');
  document.getElementById('finish-zoom-overlay').classList.add('hidden');
  document.getElementById('menu-vignette').classList.add('hidden');
  sfx.setBGMPinch(false);
  sfx.startBGM();

  document.getElementById('title-overlay').classList.add('hidden');
  document.getElementById('lobby-overlay').classList.add('hidden');
  document.getElementById('gameover-overlay').classList.add('hidden');
  document.getElementById('battle-topbar').classList.remove('hidden');
  document.getElementById('hud-container').classList.remove('hidden');

  const modeBadge = document.getElementById('mode-badge');
  if (gameState.mode === 'online') {
    modeBadge.textContent = isCompactHUD()
      ? `ROOM ${netManager.roomCode} (${netManager.localSlot + 1}P)`
      : `ROOM ${netManager.roomCode} | YOU: ${netManager.localSlot + 1}P`;
  } else {
    modeBadge.textContent = isCompactHUD()
      ? `${activeFighters.length}P LOCAL`
      : `LOCAL ${activeFighters.length}P BATTLE`;
  }
  syncTouchControlsVisibility();

  const backLobbyBtn = document.getElementById('btn-back-lobby');
  const goLobbyBtn = document.getElementById('btn-gameover-lobby');
  if (netManager.isGuest()) {
    backLobbyBtn.classList.add('hidden');
    goLobbyBtn.classList.add('hidden');
  } else {
    backLobbyBtn.classList.remove('hidden');
    goLobbyBtn.classList.remove('hidden');
  }
}

function performLocalRematch() {
  gameState.gameOver = false;
  gameState.winnerText = '';
  gameState.shakeIntensity = 0;
  gameState.finishZoomTimer = 0;
  gameState.finishZoomTargetSlot = -1;
  canvas.classList.remove('finish-zoom-active');
  document.getElementById('finish-zoom-overlay').classList.add('hidden');
  sfx.setBGMPinch(false);
  sfx.startBGM();
  clearAllProjectiles();
  netManager.syncGuestProjectiles([]);
  activeFighters.forEach((f) => f.resetMatch());
  Object.keys(lastStocksCache).forEach((k) => { lastStocksCache[k] = -1; });
  updateHUD();
  document.getElementById('gameover-overlay').classList.add('hidden');
}

function updateDangerEdgeIndicators() {
  const bz = currentStage.blastZones;
  const margin = 3.2;
  let dLeft = false, dRight = false, dTop = false, dBottom = false;

  for (const f of activeFighters) {
    if (f.eliminated || f.state === 'respawn') continue;
    const nearLeft = f.x < bz.left + margin;
    const nearRight = f.x > bz.right - margin;
    const nearTop = f.y > bz.top - margin && f.vy > 2.0;
    const nearBottom = f.y < bz.bottom + margin;
    const inDanger = nearLeft || nearRight || nearTop || nearBottom;

    if (nearLeft) dLeft = true;
    if (nearRight) dRight = true;
    if (nearTop) dTop = true;
    if (nearBottom) dBottom = true;

    if (inDanger) f.wasInDanger = true;
    else if (f.wasInDanger && f.grounded) f.wasInDanger = false;
  }

  document.getElementById('danger-left').classList.toggle('hidden', !dLeft);
  document.getElementById('danger-right').classList.toggle('hidden', !dRight);
  document.getElementById('danger-top').classList.toggle('hidden', !dTop);
  document.getElementById('danger-bottom').classList.toggle('hidden', !dBottom);
}

function checkBlastZonesAndVictory() {
  if (gameState.gameOver) return;
  const bz = currentStage.blastZones;

  for (const f of activeFighters) {
    if (f.eliminated) continue;
    if (f.x < bz.left || f.x > bz.right || f.y > bz.top || f.y < bz.bottom) {
      emitSound('ko');
      emitVFX('kobeam', f.x, f.y, f.primaryColor);
      gameState.shakeIntensity = 0.78;
      f.wasInDanger = false;
      f.stocks = Math.max(0, f.stocks - 1);

      if (f.stocks <= 0) {
        f.eliminate();
      } else {
        f.spawn(0, currentStage.main.top + 6.6, true);
      }
      updateHUD();
    }
  }

  updateDangerEdgeIndicators();

  const survivors = activeFighters.filter((f) => !f.eliminated);
  const anyLastStock = survivors.some((f) => f.stocks === 1);
  sfx.setBGMPinch(anyLastStock);

  if (survivors.length <= 1 && activeFighters.length >= 2) {
    gameState.gameOver = true;
    sfx.stopBGM();
    document.getElementById('danger-left').classList.add('hidden');
    document.getElementById('danger-right').classList.add('hidden');
    document.getElementById('danger-top').classList.add('hidden');
    document.getElementById('danger-bottom').classList.add('hidden');
    gameState.winnerText = survivors.length === 1
      ? `${survivors[0].label} (${survivors[0].charSpec.name}) WINS!`
      : 'DRAW GAME!';
    emitSound('gameSet');
    document.getElementById('winner-text').textContent = gameState.winnerText;
    document.getElementById('gameover-overlay').classList.remove('hidden');
  }
}

// -----------------------------------------------------------------------------
// 8. SCREEN TRANSITIONS & LIVE 3D LOBBY UI RENDERING
// -----------------------------------------------------------------------------
function showScreen(screenName) {
  gameState.screen = screenName;
  document.getElementById('title-overlay').classList.toggle('hidden', screenName !== 'title');
  document.getElementById('lobby-overlay').classList.toggle('hidden', screenName !== 'lobby');
  document.getElementById('battle-topbar').classList.toggle('hidden', screenName !== 'battle');
  document.getElementById('hud-container').classList.toggle('hidden', screenName !== 'battle');
  document.getElementById('menu-vignette').classList.toggle('hidden', screenName === 'battle');
  document.getElementById('gameover-overlay').classList.add('hidden');
  if (typeof syncTouchControlsVisibility === 'function') {
    syncTouchControlsVisibility();
  }
  if (screenName === 'title' || screenName === 'lobby') {
    rebuildShowcaseFighters();
  }
}

function renderStatBar(label, value, colorClass) {
  let pips = '';
  for (let i = 1; i <= 5; i++) {
    pips += `<span class="h-1 flex-1 rounded-full ${i <= value ? colorClass : 'bg-slate-800'}"></span>`;
  }
  return `
    <div class="flex items-center gap-1.5">
      <span class="cyber-font text-[8px] text-slate-400 w-7">${label}</span>
      <div class="flex-1 flex gap-0.5">${pips}</div>
    </div>
  `;
}

function renderLobbyUI() {
  const isOnline = gameState.mode === 'online';
  const canEditRoom = !isOnline || netManager.isHost();
  const mySlot = isOnline ? netManager.localSlot : 0;

  document.getElementById('lobby-title').textContent = isOnline
    ? (netManager.isHost() ? 'ONLINE LOBBY // HOST' : `ONLINE LOBBY // ${mySlot + 1}P GUEST`)
    : 'LOCAL BATTLE LOBBY';
  document.getElementById('lobby-subtitle').textContent = isOnline
    ? (netManager.isHost()
        ? '空き枠にCPUを入れたり、2人以上揃った時点で開始できます'
        : '自分の機体を選んでホストの開始を待ってください')
    : '1P〜4Pの機体・CPU設定・ステージを選択（背景3Dリアルタイム連動）';

  const roomBar = document.getElementById('lobby-room-bar');
  if (isOnline) {
    roomBar.classList.remove('hidden');
    document.getElementById('lobby-room-code').textContent = netManager.roomCode;
  } else {
    roomBar.classList.add('hidden');
  }

  const slotsGrid = document.getElementById('lobby-slots-grid');
  slotsGrid.innerHTML = '';
  let activeCount = 0;

  lobbyState.slots.forEach((slot, idx) => {
    const theme = SLOT_THEMES[idx];
    const isActive = slot.type !== 'off';
    if (isActive) activeCount++;

    const isMySlot = idx === mySlot;
    const canPickChar = isActive && (isMySlot || (canEditRoom && slot.type === 'cpu'));
    const canToggleSlotType = canEditRoom && idx > 0 && !(isOnline && slot.type === 'human');

    const card = document.createElement('div');
    card.className = `rounded-2xl p-2.5 border transition ${
      isActive
        ? `bg-gradient-to-b ${theme.cardGrad} ${theme.border} shadow-lg`
        : 'bg-slate-950/45 border-slate-800/80 opacity-75'
    }`;

    let statusPill = '';
    if (slot.type === 'human') {
      statusPill = isMySlot
        ? '<span class="px-1.5 py-0.5 rounded bg-white/15 text-[9px] font-black text-white">YOU</span>'
        : '<span class="px-1.5 py-0.5 rounded bg-emerald-500/25 text-[9px] font-black text-emerald-300">ONLINE</span>';
    } else if (slot.type === 'cpu') {
      statusPill = '<span class="px-1.5 py-0.5 rounded bg-amber-500/25 text-[9px] font-black text-amber-300">CPU</span>';
    } else {
      statusPill = isOnline
        ? '<span class="px-1.5 py-0.5 rounded bg-slate-800 text-[9px] font-bold text-slate-400">待機 / OFF</span>'
        : '<span class="px-1.5 py-0.5 rounded bg-slate-800 text-[9px] font-bold text-slate-400">OFF</span>';
    }

    const charButtonsHtml = CHARACTER_LIST.map((ch) => {
      const selected = slot.charId === ch.id;
      const cls = selected
        ? 'bg-white text-slate-950 font-black shadow-md'
        : 'bg-slate-900/85 text-slate-300 hover:bg-slate-800 border border-slate-700/70';
      return `<button data-action="char" data-slot="${idx}" data-char="${ch.id}" ${canPickChar ? '' : 'disabled'}
        class="px-1.5 py-1 rounded-lg text-[10px] text-left transition ${cls} disabled:opacity-55 disabled:cursor-default">
        <div class="leading-tight truncate">${ch.name}</div>
        <div class="cyber-font text-[8px] opacity-70 truncate">${ch.enName}</div>
      </button>`;
    }).join('');

    const curChar = CHARACTERS[slot.charId] || CHARACTER_LIST[0];

    let slotTypeControls = '';
    if (canToggleSlotType) {
      const btnStyle = (active) => active
        ? 'bg-amber-400 text-slate-950 font-black'
        : 'bg-slate-800/90 text-slate-300 hover:bg-slate-700 font-bold';
      slotTypeControls = `
        <div class="grid grid-cols-4 gap-1 mt-2 pt-1.5 border-t border-slate-700/50">
          <button data-action="slottype" data-slot="${idx}" data-val="off" class="py-0.5 rounded text-[9px] ${slot.type === 'off' ? 'bg-slate-600 text-white font-black' : 'bg-slate-800/90 text-slate-400 hover:bg-slate-700'}">なし</button>
          <button data-action="slottype" data-slot="${idx}" data-val="WEAK" class="py-0.5 rounded text-[9px] ${btnStyle(slot.type === 'cpu' && slot.cpuDiff === 'WEAK')}">CPU弱</button>
          <button data-action="slottype" data-slot="${idx}" data-val="NORMAL" class="py-0.5 rounded text-[9px] ${btnStyle(slot.type === 'cpu' && slot.cpuDiff === 'NORMAL')}">CPU中</button>
          <button data-action="slottype" data-slot="${idx}" data-val="STRONG" class="py-0.5 rounded text-[9px] ${btnStyle(slot.type === 'cpu' && slot.cpuDiff === 'STRONG')}">CPU強</button>
        </div>
      `;
    }

    card.innerHTML = `
      <div class="flex items-center justify-between mb-1.5">
        <div class="flex items-center gap-1.5">
          <span class="px-1.5 py-0.5 rounded-md ${theme.badgeBg} text-[10px] font-black">${theme.tag}</span>
          ${isActive ? `<span class="text-[10px] font-bold text-slate-200 truncate">${curChar.role}</span>` : ''}
        </div>
        ${statusPill}
      </div>
      ${isActive ? `
        <div class="grid grid-cols-2 gap-1 mb-1.5">${charButtonsHtml}</div>
        <div class="hidden sm:grid grid-cols-2 gap-x-2 gap-y-0.5 bg-slate-950/60 rounded-lg px-2 py-1">
          ${renderStatBar('SPD', curChar.stats.speed, 'bg-cyan-400')}
          ${renderStatBar('PWR', curChar.stats.power, 'bg-rose-400')}
          ${renderStatBar('WGT', curChar.stats.weight, 'bg-amber-400')}
          ${renderStatBar('AIR', curChar.stats.air, 'bg-emerald-400')}
        </div>
      ` : `
        <div class="h-20 sm:h-24 flex flex-col items-center justify-center text-center text-slate-500 text-[11px] px-1">
          <div>${isOnline ? '参加待機中...' : '未参加スロット'}</div>
          ${canToggleSlotType ? '<div class="text-[9px] mt-0.5 text-slate-400">下でCPUを追加可</div>' : ''}
        </div>
      `}
      ${slotTypeControls}
    `;
    slotsGrid.appendChild(card);
  });

  document.getElementById('lobby-player-count').textContent = `参加: ${activeCount}体`;

  const stagesGrid = document.getElementById('lobby-stages-grid');
  stagesGrid.innerHTML = '';
  STAGE_LIST.forEach((st) => {
    const selected = lobbyState.stageId === st.id;
    const btn = document.createElement('button');
    btn.dataset.action = 'stage';
    btn.dataset.stage = st.id;
    btn.disabled = !canEditRoom;
    btn.className = `text-left p-2 sm:p-2.5 rounded-xl border transition ${
      selected
        ? `bg-slate-900/90 ${st.badgeColor} shadow-[0_0_16px_rgba(56,189,248,0.28)]`
        : 'bg-slate-950/65 border-slate-800 hover:border-slate-600'
    } disabled:cursor-default`;
    btn.innerHTML = `
      <div class="flex items-center justify-between gap-1">
        <span class="text-xs font-black ${selected ? 'text-white' : 'text-slate-200'} truncate">${st.name}</span>
        ${selected ? '<span class="text-[8px] px-1.5 py-0.5 rounded bg-cyan-400 text-slate-950 font-black shrink-0">ON</span>' : ''}
      </div>
      <div class="cyber-font text-[8px] sm:text-[9px] text-slate-400 truncate mt-0.5">${st.subName}</div>
      <div class="hidden sm:block text-[10px] text-slate-400 leading-tight mt-1 line-clamp-1">${st.desc}</div>
    `;
    stagesGrid.appendChild(btn);
  });

  const startBtn = document.getElementById('btn-lobby-start');
  const footerNote = document.getElementById('lobby-footer-note');
  const humanCount = lobbyState.slots.filter((s) => s.type === 'human').length;

  if (!canEditRoom) {
    startBtn.disabled = true;
    startBtn.textContent = 'ホストの開始待ち...';
    footerNote.textContent = `現在 ${activeCount}体（人間 ${humanCount}人）。ホストが開始すると出撃します。`;
  } else if (activeCount < 2) {
    startBtn.disabled = true;
    startBtn.textContent = 'あと1体以上必要です';
    footerNote.textContent = isOnline
      ? '2人目の参加を待つか、空き枠にCPUを追加すると開始できます。'
      : '2P〜4PのいずれかにCPUを追加してください。';
  } else {
    startBtn.disabled = false;
    startBtn.textContent = `${activeCount}人でバトル開始！`;
    footerNote.textContent = isOnline
      ? `人間 ${humanCount}人 / 合計 ${activeCount}体。開始で新規募集を締切。`
      : `${activeCount}体乱闘 · STAGE: ${STAGES[lobbyState.stageId].subName}`;
  }
}

document.getElementById('lobby-overlay').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-action]');
  if (!btn || btn.disabled) return;
  sfx.init();
  sfx.uiClick();

  const action = btn.dataset.action;
  if (action === 'char') {
    const slotIdx = Number(btn.dataset.slot);
    const charId = btn.dataset.char;
    lobbyState.slots[slotIdx].charId = charId;
    if (netManager.isGuest() && slotIdx === netManager.localSlot) {
      netManager.sendGuestCharSelect(charId);
    } else if (netManager.isHost()) {
      netManager.broadcastLobbyState();
    }
    renderLobbyUI();
    rebuildShowcaseFighters();
  } else if (action === 'slottype') {
    const slotIdx = Number(btn.dataset.slot);
    const val = btn.dataset.val;
    if (val === 'off') {
      lobbyState.slots[slotIdx].type = 'off';
    } else {
      lobbyState.slots[slotIdx].type = 'cpu';
      lobbyState.slots[slotIdx].cpuDiff = val;
    }
    if (netManager.isHost()) netManager.broadcastLobbyState();
    renderLobbyUI();
    rebuildShowcaseFighters();
  } else if (action === 'stage') {
    lobbyState.stageId = btn.dataset.stage;
    buildStage(lobbyState.stageId);
    if (netManager.isHost()) netManager.broadcastLobbyState();
    renderLobbyUI();
    rebuildShowcaseFighters();
  }
});

// -----------------------------------------------------------------------------
// 9. BABYLON.JS INSPECTOR ON-DEMAND LOADER (BUTTON & F9 SHORTCUT)
// -----------------------------------------------------------------------------
let inspectorLoading = false;

function toggleBabylonInspector() {
  if (scene.debugLayer.isVisible()) {
    scene.debugLayer.hide();
    return;
  }
  const showIt = () => {
    try {
      scene.debugLayer.show({ overlay: true, embedMode: false });
    } catch (e) {
      console.warn('Inspector could not open:', e);
    }
  };
  if (window.BABYLON && window.BABYLON.Inspector) {
    showIt();
    return;
  }
  if (inspectorLoading) return;
  inspectorLoading = true;
  const script = document.createElement('script');
  script.src = 'https://cdn.babylonjs.com/inspector/babylon.inspector.bundle.js';
  script.onload = () => {
    inspectorLoading = false;
    showIt();
  };
  script.onerror = () => {
    inspectorLoading = false;
  };
  document.head.appendChild(script);
}

const btnInspector = document.getElementById('btn-inspector');
if (btnInspector) {
  btnInspector.addEventListener('click', () => {
    sfx.init();
    sfx.uiClick();
    toggleBabylonInspector();
  });
}

// -----------------------------------------------------------------------------
// 10. INPUT HANDLING (KEYBOARD, DOUBLE-TAP, GAMEPAD API, VIRTUAL PAD)
// -----------------------------------------------------------------------------
const tapTracker = {
  lastDir: null,
  lastTime: 0,
  activeSmashDir: null,
  smashExpireTime: 0
};

function registerDirectionTap(dir) {
  const localF = getLocalFighter();
  if (!localF) return;
  const now = performance.now();
  const isDoubleTap = tapTracker.lastDir === dir && (now - tapTracker.lastTime) < 250;

  if (isDoubleTap) {
    tapTracker.activeSmashDir = dir;
    tapTracker.smashExpireTime = now + 220;
    if (dir === 'left' || dir === 'right') localF.isDashing = true;
  } else {
    if (dir === 'left' || dir === 'right') localF.isDashing = false;
  }

  tapTracker.lastDir = dir;
  tapTracker.lastTime = now;
}

const keysDown = {};
window.addEventListener('keydown', (e) => {
  if (e.code === 'F9') {
    e.preventDefault();
    toggleBabylonInspector();
    return;
  }
  if (document.activeElement && document.activeElement.tagName === 'INPUT') return;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
    e.preventDefault();
  }
  if (gameState.screen !== 'battle') return;
  sfx.init();

  const localF = getLocalFighter();
  if (!localF) return;
  const wasDown = !!keysDown[e.code];
  keysDown[e.code] = true;

  if (!wasDown) {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') registerDirectionTap('left');
    if (e.code === 'ArrowRight' || e.code === 'KeyD') registerDirectionTap('right');
    if (e.code === 'ArrowUp' || e.code === 'KeyW') {
      registerDirectionTap('up');
      localF.input.jumpPressed = true;
    }
    if (e.code === 'ArrowDown' || e.code === 'KeyS') {
      registerDirectionTap('down');
      localF.input.downPressed = true;
    }
    if (e.code === 'KeyZ' || e.code === 'KeyJ') {
      if (tapTracker.activeSmashDir && performance.now() <= tapTracker.smashExpireTime) {
        localF.input.smashDir = tapTracker.activeSmashDir;
        tapTracker.activeSmashDir = null;
      }
      localF.input.attackPressed = true;
    }
    if (e.code === 'KeyX' || e.code === 'KeyK') localF.input.specialPressed = true;
    if (e.code === 'KeyC' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') localF.input.grabPressed = true;
  }
  syncPlayerHeldInputs();
});

window.addEventListener('keyup', (e) => {
  keysDown[e.code] = false;
  syncPlayerHeldInputs();
});

const virtualHeld = { left: false, right: false, up: false, down: false, shield: false };
const prevPadState = { up: false, down: false, left: false, right: false, jump: false, attack: false, special: false, grab: false };

function pollGamepad() {
  if (!navigator.getGamepads) return null;
  const pads = navigator.getGamepads();
  const pad = pads && (pads[0] || pads[1] || pads[2] || pads[3]);
  if (!pad) return null;

  const localF = getLocalFighter();
  if (!localF) return null;

  const deadzone = 0.28;
  const axX = Math.abs(pad.axes[0] || 0) > deadzone ? pad.axes[0] : 0;
  const axY = Math.abs(pad.axes[1] || 0) > deadzone ? pad.axes[1] : 0;

  const left = axX < -deadzone || !!(pad.buttons[14] && pad.buttons[14].pressed);
  const right = axX > deadzone || !!(pad.buttons[15] && pad.buttons[15].pressed);
  const up = axY < -0.5 || !!(pad.buttons[12] && pad.buttons[12].pressed);
  const down = axY > 0.5 || !!(pad.buttons[13] && pad.buttons[13].pressed);

  const jumpBtn = !!((pad.buttons[2] && pad.buttons[2].pressed) || (pad.buttons[3] && pad.buttons[3].pressed));
  const attackBtn = !!(pad.buttons[1] && pad.buttons[1].pressed);
  const specialBtn = !!(pad.buttons[0] && pad.buttons[0].pressed);
  const shieldBtn = !!((pad.buttons[6] && pad.buttons[6].pressed) || (pad.buttons[7] && pad.buttons[7].pressed) || (pad.buttons[5] && pad.buttons[5].pressed));
  const grabBtn = !!(pad.buttons[4] && pad.buttons[4].pressed);

  if (left && !prevPadState.left) registerDirectionTap('left');
  if (right && !prevPadState.right) registerDirectionTap('right');
  if ((up && !prevPadState.up) || (jumpBtn && !prevPadState.jump)) {
    if (up && !prevPadState.up) registerDirectionTap('up');
    localF.input.jumpPressed = true;
  }
  if (down && !prevPadState.down) {
    registerDirectionTap('down');
    localF.input.downPressed = true;
  }
  if (attackBtn && !prevPadState.attack) {
    if (Math.abs(axX) > 0.85) localF.input.smashDir = axX > 0 ? 'right' : 'left';
    else if (tapTracker.activeSmashDir && performance.now() <= tapTracker.smashExpireTime) {
      localF.input.smashDir = tapTracker.activeSmashDir;
      tapTracker.activeSmashDir = null;
    }
    localF.input.attackPressed = true;
  }
  if (specialBtn && !prevPadState.special) localF.input.specialPressed = true;
  if (grabBtn && !prevPadState.grab) localF.input.grabPressed = true;
  if (Math.abs(axX) > 0.78) localF.isDashing = true;

  prevPadState.left = left;
  prevPadState.right = right;
  prevPadState.up = up;
  prevPadState.down = down;
  prevPadState.jump = jumpBtn;
  prevPadState.attack = attackBtn;
  prevPadState.special = specialBtn;
  prevPadState.grab = grabBtn;

  return { left, right, up, down, shield: shieldBtn };
}

function syncPlayerHeldInputs(padHeld = null) {
  const localF = getLocalFighter();
  if (!localF) return;
  localF.input.left = !!(keysDown['ArrowLeft'] || keysDown['KeyA'] || virtualHeld.left || (padHeld && padHeld.left));
  localF.input.right = !!(keysDown['ArrowRight'] || keysDown['KeyD'] || virtualHeld.right || (padHeld && padHeld.right));
  localF.input.up = !!(keysDown['ArrowUp'] || keysDown['KeyW'] || virtualHeld.up || (padHeld && padHeld.up));
  localF.input.down = !!(keysDown['ArrowDown'] || keysDown['KeyS'] || virtualHeld.down || (padHeld && padHeld.down));
  localF.input.shield = !!(keysDown['Space'] || virtualHeld.shield || (padHeld && padHeld.shield));
}

// Virtual Analog Stick + Touch Action Buttons
const vstickZone = document.getElementById('vstick-zone');
const vstickKnob = document.getElementById('vstick-knob');
const stickState = {
  touchId: null, originX: 0, originY: 0, normY: 0,
  startTime: 0, jumpTriggered: false, downTriggered: false, dashTriggered: false
};

function updateVirtualStick(clientX, clientY) {
  const localF = getLocalFighter();
  const maxR = 44;
  const rawDx = clientX - stickState.originX;
  const rawDy = clientY - stickState.originY;
  const dist = Math.hypot(rawDx, rawDy);
  const scale = dist > maxR ? maxR / dist : 1;
  const clampedX = rawDx * scale;
  const clampedY = rawDy * scale;

  vstickKnob.style.transform = `translate(${clampedX}px, ${clampedY}px)`;

  const normX = clampedX / maxR;
  const normY = clampedY / maxR;
  stickState.normY = normY;
  const elapsed = performance.now() - stickState.startTime;

  if (Math.abs(normX) > 0.22) {
    virtualHeld.left = normX < 0;
    virtualHeld.right = normX > 0;
    if (localF) {
      const fastFlickX = Math.abs(rawDx) > 26 && elapsed < 160;
      if (Math.abs(normX) > 0.72 || fastFlickX) {
        localF.isDashing = true;
        stickState.dashTriggered = true;
      } else if (!stickState.dashTriggered) {
        localF.isDashing = false;
      }
    }
  } else {
    virtualHeld.left = false;
    virtualHeld.right = false;
    stickState.dashTriggered = false;
    if (localF) localF.isDashing = false;
  }

  virtualHeld.up = normY < -0.45;
  if (!stickState.jumpTriggered && ((rawDy < -30 && elapsed < 190) || normY < -0.74)) {
    stickState.jumpTriggered = true;
    if (localF) localF.input.jumpPressed = true;
  } else if (normY > -0.3) {
    stickState.jumpTriggered = false;
  }

  virtualHeld.down = normY > 0.45;
  if (!stickState.downTriggered && normY > 0.58) {
    stickState.downTriggered = true;
    if (localF) localF.input.downPressed = true;
  } else if (normY < 0.3) {
    stickState.downTriggered = false;
  }

  syncPlayerHeldInputs();
}

function resetVirtualStick() {
  stickState.touchId = null;
  stickState.normY = 0;
  stickState.jumpTriggered = false;
  stickState.downTriggered = false;
  stickState.dashTriggered = false;
  vstickKnob.style.transform = 'translate(0px, 0px)';
  virtualHeld.left = false;
  virtualHeld.right = false;
  virtualHeld.up = false;
  virtualHeld.down = false;
  const localF = getLocalFighter();
  if (localF) localF.isDashing = false;
  syncPlayerHeldInputs();
}

vstickZone.addEventListener('touchstart', (ev) => {
  ev.preventDefault();
  sfx.init();
  if (stickState.touchId !== null) return;
  const t = ev.changedTouches[0];
  stickState.touchId = t.identifier;
  stickState.originX = t.clientX;
  stickState.originY = t.clientY;
  stickState.startTime = performance.now();
  stickState.jumpTriggered = false;
  stickState.downTriggered = false;
  stickState.dashTriggered = false;
  updateVirtualStick(t.clientX, t.clientY);
}, { passive: false });

vstickZone.addEventListener('touchmove', (ev) => {
  ev.preventDefault();
  for (let i = 0; i < ev.changedTouches.length; i++) {
    const t = ev.changedTouches[i];
    if (t.identifier === stickState.touchId) {
      updateVirtualStick(t.clientX, t.clientY);
      break;
    }
  }
}, { passive: false });

const endStickTouch = (ev) => {
  for (let i = 0; i < ev.changedTouches.length; i++) {
    if (ev.changedTouches[i].identifier === stickState.touchId) {
      ev.preventDefault();
      resetVirtualStick();
      break;
    }
  }
};
vstickZone.addEventListener('touchend', endStickTouch, { passive: false });
vstickZone.addEventListener('touchcancel', endStickTouch, { passive: false });

let mouseStickDown = false;
vstickZone.addEventListener('mousedown', (ev) => {
  ev.preventDefault();
  sfx.init();
  mouseStickDown = true;
  stickState.originX = ev.clientX;
  stickState.originY = ev.clientY;
  stickState.startTime = performance.now();
  updateVirtualStick(ev.clientX, ev.clientY);
});
window.addEventListener('mousemove', (ev) => {
  if (mouseStickDown) updateVirtualStick(ev.clientX, ev.clientY);
});
window.addEventListener('mouseup', () => {
  if (mouseStickDown) {
    mouseStickDown = false;
    resetVirtualStick();
  }
});

function bindSimpleActionBtn(el, onPress, onRelease = null) {
  let activeTouchId = null;
  el.addEventListener('touchstart', (ev) => {
    ev.preventDefault();
    sfx.init();
    if (activeTouchId !== null) return;
    activeTouchId = ev.changedTouches[0].identifier;
    onPress();
  }, { passive: false });

  const endFn = (ev) => {
    for (let i = 0; i < ev.changedTouches.length; i++) {
      if (ev.changedTouches[i].identifier === activeTouchId) {
        ev.preventDefault();
        activeTouchId = null;
        if (onRelease) onRelease();
        break;
      }
    }
  };
  el.addEventListener('touchend', endFn, { passive: false });
  el.addEventListener('touchcancel', endFn, { passive: false });

  el.addEventListener('mousedown', (ev) => {
    ev.preventDefault();
    sfx.init();
    onPress();
  });
  if (onRelease) {
    el.addEventListener('mouseup', (ev) => { ev.preventDefault(); onRelease(); });
    el.addEventListener('mouseleave', () => { onRelease(); });
  }
}

bindSimpleActionBtn(document.getElementById('vbtn-attack'), () => {
  const localF = getLocalFighter();
  if (!localF) return;
  if (tapTracker.activeSmashDir && performance.now() <= tapTracker.smashExpireTime) {
    localF.input.smashDir = tapTracker.activeSmashDir;
    tapTracker.activeSmashDir = null;
  }
  localF.input.attackPressed = true;
});

bindSimpleActionBtn(document.getElementById('vbtn-smash'), () => {
  const localF = getLocalFighter();
  if (!localF) return;
  let dir = null;
  if (virtualHeld.up || keysDown['ArrowUp'] || keysDown['KeyW']) dir = 'up';
  else if (virtualHeld.down || keysDown['ArrowDown'] || keysDown['KeyS']) dir = 'down';
  else if (virtualHeld.left || keysDown['ArrowLeft'] || keysDown['KeyA']) dir = 'left';
  else if (virtualHeld.right || keysDown['ArrowRight'] || keysDown['KeyD']) dir = 'right';
  else dir = localF.facing === -1 ? 'left' : 'right';
  localF.input.smashDir = dir;
  localF.input.attackPressed = true;
});

bindSimpleActionBtn(document.getElementById('vbtn-special'), () => {
  const localF = getLocalFighter();
  if (!localF) return;
  if (virtualHeld.up || stickState.normY < -0.30) {
    localF.input.up = true;
  }
  localF.input.specialPressed = true;
});

bindSimpleActionBtn(document.getElementById('vbtn-grab'), () => {
  const localF = getLocalFighter();
  if (localF) localF.input.grabPressed = true;
});

bindSimpleActionBtn(
  document.getElementById('vbtn-shield'),
  () => { virtualHeld.shield = true; syncPlayerHeldInputs(); },
  () => { virtualHeld.shield = false; syncPlayerHeldInputs(); }
);

document.getElementById('btn-dismiss-portrait').addEventListener('click', () => {
  document.getElementById('portrait-hint').classList.add('dismissed');
});

// -----------------------------------------------------------------------------
// 11. TITLE, NAVIGATION & WEBRTC CALLBACK WIRING
// -----------------------------------------------------------------------------
const tabLocalBtn = document.getElementById('tab-local');
const tabOnlineBtn = document.getElementById('tab-online');
const panelLocal = document.getElementById('panel-local');
const panelOnline = document.getElementById('panel-online');
const inputRoomCode = document.getElementById('input-room-code');
const entryStatusBox = document.getElementById('entry-status-box');
const entryStatusText = document.getElementById('entry-status-text');
const btnOnlineEntry = document.getElementById('btn-online-entry');
const btnOnlineCancel = document.getElementById('btn-online-cancel');

function generateRandomRoomCode() {
  return String(Math.floor(1000 + Math.random() * 9000));
}

function switchTitleTab(mode) {
  if (mode === 'local') {
    tabLocalBtn.classList.add('bg-gradient-to-r', 'from-cyan-600', 'to-blue-600', 'text-white', 'shadow-lg');
    tabLocalBtn.classList.remove('text-slate-400');
    tabOnlineBtn.classList.remove('bg-gradient-to-r', 'from-emerald-600', 'to-teal-600', 'text-white', 'shadow-lg');
    tabOnlineBtn.classList.add('text-slate-400');
    panelLocal.classList.remove('hidden');
    panelOnline.classList.add('hidden');
  } else {
    tabOnlineBtn.classList.add('bg-gradient-to-r', 'from-emerald-600', 'to-teal-600', 'text-white', 'shadow-lg');
    tabOnlineBtn.classList.remove('text-slate-400');
    tabLocalBtn.classList.remove('bg-gradient-to-r', 'from-cyan-600', 'to-blue-600', 'text-white', 'shadow-lg');
    tabLocalBtn.classList.add('text-slate-400');
    panelOnline.classList.remove('hidden');
    panelLocal.classList.add('hidden');
  }
}

document.querySelectorAll('.title-stage-pill').forEach((pill) => {
  pill.addEventListener('click', () => {
    sfx.init();
    sfx.uiClick();
    const stId = pill.dataset.titleStage;
    if (!STAGES[stId]) return;
    lobbyState.stageId = stId;
    buildStage(stId);
    rebuildShowcaseFighters();
    document.querySelectorAll('.title-stage-pill').forEach((p) => {
      const active = p.dataset.titleStage === stId;
      p.classList.toggle('bg-cyan-500/25', active);
      p.classList.toggle('border-cyan-400/70', active);
      p.classList.toggle('text-cyan-200', active);
      p.classList.toggle('bg-slate-900/70', !active);
      p.classList.toggle('border-slate-700', !active);
      p.classList.toggle('text-slate-300', !active);
    });
  });
});

function resetOnlineEntryUI() {
  entryStatusBox.classList.add('hidden');
  btnOnlineEntry.disabled = false;
  btnOnlineEntry.classList.remove('opacity-50', 'cursor-not-allowed');
  btnOnlineCancel.classList.add('hidden');
}

function copyInviteLink(buttonEl) {
  const code = (gameState.mode === 'online' && netManager.roomCode)
    ? netManager.roomCode
    : inputRoomCode.value.padStart(4, '0');
  const inviteUrl = `${window.location.origin}${window.location.pathname}?room=${code}`;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(inviteUrl).catch(() => {});
  } else {
    const temp = document.createElement('input');
    temp.value = inviteUrl;
    document.body.appendChild(temp);
    temp.select();
    document.execCommand('copy');
    document.body.removeChild(temp);
  }
  const orig = buttonEl.textContent;
  buttonEl.textContent = '✅ コピー完了!';
  setTimeout(() => { buttonEl.textContent = orig; }, 1600);
}

function returnToTitle() {
  sfx.stopBGM();
  canvas.classList.remove('finish-zoom-active');
  document.getElementById('finish-zoom-overlay').classList.add('hidden');
  netManager.cleanup();
  clearAllProjectiles();
  clearFighters();
  gameState.mode = 'local';
  gameState.gameOver = false;
  document.getElementById('disconnect-banner').classList.add('hidden');
  resetOnlineEntryUI();
  showScreen('title');
}

function returnToLobby() {
  sfx.stopBGM();
  canvas.classList.remove('finish-zoom-active');
  document.getElementById('finish-zoom-overlay').classList.add('hidden');
  clearAllProjectiles();
  netManager.syncGuestProjectiles([]);
  clearFighters();
  gameState.gameOver = false;
  if (netManager.isHost()) {
    netManager.broadcastBackToLobby();
  }
  showScreen('lobby');
  renderLobbyUI();
}

netManager.onLobbyUpdated = () => {
  buildStage(lobbyState.stageId);
  renderLobbyUI();
  if (gameState.screen === 'lobby') rebuildShowcaseFighters();
};
netManager.onStartMatch = () => {
  startBattleFromLobby();
};
netManager.onBackToLobby = () => {
  returnToLobby();
};
netManager.onRematch = (isHostBroadcast) => {
  performLocalRematch();
  if (isHostBroadcast && netManager.isHost()) {
    netManager.broadcastRematch();
  }
};
netManager.onDisconnectNotice = (msg, fatal) => {
  const banner = document.getElementById('disconnect-banner');
  document.getElementById('disconnect-msg').textContent = `⚠️ ${msg}`;
  banner.classList.remove('hidden');
  if (!fatal) {
    setTimeout(() => banner.classList.add('hidden'), 4000);
  }
};

const urlParams = new URLSearchParams(window.location.search);
const queryRoom = (urlParams.get('room') || '').replace(/\D/g, '').slice(0, 4);
if (queryRoom.length === 4) {
  inputRoomCode.value = queryRoom;
  switchTitleTab('online');
} else {
  inputRoomCode.value = generateRandomRoomCode();
}

inputRoomCode.addEventListener('input', () => {
  inputRoomCode.value = inputRoomCode.value.replace(/\D/g, '').slice(0, 4);
});

document.getElementById('btn-random-room').addEventListener('click', () => {
  sfx.init();
  sfx.uiClick();
  inputRoomCode.value = generateRandomRoomCode();
});
document.getElementById('btn-copy-invite-title').addEventListener('click', (e) => {
  sfx.init();
  sfx.uiClick();
  copyInviteLink(e.currentTarget);
});
document.getElementById('btn-copy-invite-lobby').addEventListener('click', (e) => {
  sfx.init();
  sfx.uiClick();
  copyInviteLink(e.currentTarget);
});

tabLocalBtn.addEventListener('click', () => {
  sfx.init();
  sfx.uiClick();
  netManager.cleanup();
  resetOnlineEntryUI();
  switchTitleTab('local');
});
tabOnlineBtn.addEventListener('click', () => {
  sfx.init();
  sfx.uiClick();
  switchTitleTab('online');
});

document.getElementById('btn-go-local-lobby').addEventListener('click', () => {
  sfx.init();
  sfx.uiConfirm();
  netManager.cleanup();
  gameState.mode = 'local';
  lobbyState.slots = [
    { slot: 0, type: 'human', label: '1P (YOU)', charId: lobbyState.slots[0].charId || 'balanced', cpuDiff: 'STRONG', connected: true },
    { slot: 1, type: 'cpu',   label: '2P (CPU)', charId: lobbyState.slots[1].charId || 'speed',    cpuDiff: 'STRONG', connected: false },
    { slot: 2, type: 'off',   label: '3P',       charId: lobbyState.slots[2].charId || 'power',    cpuDiff: 'NORMAL', connected: false },
    { slot: 3, type: 'off',   label: '4P',       charId: lobbyState.slots[3].charId || 'floaty',   cpuDiff: 'NORMAL', connected: false }
  ];
  showScreen('lobby');
  renderLobbyUI();
});

btnOnlineEntry.addEventListener('click', () => {
  sfx.init();
  sfx.uiConfirm();
  const code = inputRoomCode.value.replace(/\D/g, '');
  if (code.length !== 4) {
    entryStatusBox.classList.remove('hidden');
    entryStatusText.textContent = '4桁の数字を入力してください';
    return;
  }

  btnOnlineEntry.disabled = true;
  btnOnlineEntry.classList.add('opacity-50', 'cursor-not-allowed');
  btnOnlineCancel.classList.remove('hidden');
  entryStatusBox.classList.remove('hidden');

  netManager.enterRoom(
    code,
    (statusMsg) => { entryStatusText.textContent = statusMsg; },
    () => {
      gameState.mode = 'online';
      resetOnlineEntryUI();
      showScreen('lobby');
      buildStage(lobbyState.stageId);
      renderLobbyUI();
      rebuildShowcaseFighters();
    },
    (errMsg) => {
      entryStatusText.textContent = errMsg;
      btnOnlineEntry.disabled = false;
      btnOnlineEntry.classList.remove('opacity-50', 'cursor-not-allowed');
    }
  );
});

btnOnlineCancel.addEventListener('click', () => {
  sfx.init();
  sfx.uiClick();
  netManager.cleanup();
  resetOnlineEntryUI();
});

document.getElementById('btn-lobby-back').addEventListener('click', () => {
  sfx.init();
  sfx.uiClick();
  returnToTitle();
});

document.getElementById('btn-lobby-start').addEventListener('click', () => {
  sfx.init();
  sfx.uiConfirm();
  if (gameState.mode === 'online' && netManager.isHost()) {
    netManager.broadcastStartMatch();
  }
  startBattleFromLobby();
});

document.getElementById('btn-rematch').addEventListener('click', () => {
  sfx.init();
  sfx.uiConfirm();
  if (netManager.isGuest()) {
    netManager.sendGuestRematchRequest();
  } else {
    performLocalRematch();
    if (netManager.isHost()) netManager.broadcastRematch();
  }
});
document.getElementById('btn-reset').addEventListener('click', () => {
  sfx.init();
  sfx.uiClick();
  if (netManager.isGuest()) {
    netManager.sendGuestRematchRequest();
  } else {
    performLocalRematch();
    if (netManager.isHost()) netManager.broadcastRematch();
  }
});
document.getElementById('btn-back-lobby').addEventListener('click', () => { sfx.init(); sfx.uiClick(); returnToLobby(); });
document.getElementById('btn-gameover-lobby').addEventListener('click', () => { sfx.init(); sfx.uiClick(); returnToLobby(); });
document.getElementById('btn-title').addEventListener('click', () => { sfx.init(); sfx.uiClick(); returnToTitle(); });
document.getElementById('btn-gameover-title').addEventListener('click', () => { sfx.init(); sfx.uiClick(); returnToTitle(); });
document.getElementById('btn-disconnect-title').addEventListener('click', () => { sfx.init(); sfx.uiClick(); returnToTitle(); });

const btnSound = document.getElementById('btn-sound');
btnSound.addEventListener('click', () => {
  sfx.init();
  const muted = sfx.toggleMute();
  btnSound.textContent = muted ? '🔇 OFF' : '🔊 ON';
});

const btnControlsToggle = document.getElementById('btn-controls-toggle');
const touchControlsEl = document.getElementById('touch-controls');
let showTouchControls = isTouchDevice;

function syncTouchControlsVisibility() {
  const visible = showTouchControls && gameState.screen === 'battle';
  touchControlsEl.classList.toggle('hidden', !visible);
  btnControlsToggle.textContent = `パッド: ${showTouchControls ? 'ON' : 'OFF'}`;
}

btnControlsToggle.addEventListener('click', () => {
  showTouchControls = !showTouchControls;
  syncTouchControlsVisibility();
});

// -----------------------------------------------------------------------------
// 12. CINEMATIC TITLE/LOBBY & DYNAMIC BATTLE CAMERA + MAIN RENDER LOOP
// -----------------------------------------------------------------------------
const camTarget = new BABYLON.Vector3(0, 1.5, 0);
const camPos = new BABYLON.Vector3(0, 4.0, 18);
let menuClock = 0;

function updateCamera(dt) {
  let desiredX = 0;
  let desiredCamY = 3.8;
  let desiredTargetX = 0;
  let desiredTargetY = 2.0;
  let desiredZ = 21.5;

  if (gameState.screen === 'title') {
    const orbit = Math.sin(menuClock * 0.28) * 0.34;
    const dist = 14.5;
    desiredX = Math.sin(orbit) * dist + 1.1;
    desiredZ = Math.cos(orbit) * dist;
    desiredCamY = 2.4 + Math.sin(menuClock * 0.45) * 0.35;
    desiredTargetX = 0.7;
    desiredTargetY = 0.85;
  } else if (gameState.screen === 'lobby') {
    desiredX = Math.sin(menuClock * 0.35) * 1.4;
    desiredZ = isCompactHUD() ? 15.2 : 13.8;
    desiredCamY = 1.65;
    desiredTargetX = 0;
    desiredTargetY = isCompactHUD() ? -0.95 : -0.75;
  } else {
    const living = activeFighters.filter((f) => !f.eliminated);
    const zoomTarget = gameState.finishZoomTimer > 0
      ? activeFighters.find((f) => f.slotIndex === gameState.finishZoomTargetSlot && !f.eliminated)
      : null;

    if (zoomTarget) {
      desiredX = Math.max(-18, Math.min(18, zoomTarget.x));
      desiredTargetX = desiredX;
      desiredTargetY = Math.max(-9, Math.min(15, zoomTarget.y + 0.8));
      desiredZ = 10.6;
    } else if (living.length > 0) {
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const f of living) {
        const cx = Math.max(-16, Math.min(16, f.x));
        const cy = Math.max(-6, Math.min(13, f.y + 0.9));
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;
      }
      const mobileLift = (showTouchControls || isCompactHUD()) ? -0.75 : 0.0;
      const mobileZoomPad = (showTouchControls || isCompactHUD()) ? 1.4 : 0.0;
      desiredX = (minX + maxX) * 0.5;
      desiredTargetX = desiredX;
      desiredTargetY = (minY + maxY) * 0.5 + 0.6 + mobileLift;
      const spreadX = maxX - minX;
      const spreadY = maxY - minY;
      const dist = Math.max(spreadX * 0.88, spreadY * 1.3);
      desiredZ = Math.max(15.5, Math.min(33.5, 14.0 + dist * 0.95 + mobileZoomPad));
    }
    desiredCamY = desiredTargetY + 1.7;
  }

  const smooth = Math.min(1, dt * (gameState.screen === 'battle' ? 6.5 : 3.2));
  camTarget.x += (desiredTargetX - camTarget.x) * smooth;
  camTarget.y += (desiredTargetY - camTarget.y) * smooth;
  camPos.x += (desiredX - camPos.x) * smooth;
  camPos.y += (desiredCamY - camPos.y) * smooth;
  camPos.z += (desiredZ - camPos.z) * smooth;

  let shakeX = 0;
  let shakeY = 0;
  if (gameState.shakeIntensity > 0.005) {
    shakeX = (Math.random() - 0.5) * gameState.shakeIntensity;
    shakeY = (Math.random() - 0.5) * gameState.shakeIntensity;
    gameState.shakeIntensity *= Math.pow(0.08, dt);
  } else {
    gameState.shakeIntensity = 0;
  }

  camera.position.set(camPos.x + shakeX, camPos.y + shakeY, camPos.z);
  camera.setTarget(new BABYLON.Vector3(camTarget.x + shakeX * 0.5, camTarget.y + shakeY * 0.5, 0));
}

window.addEventListener('resize', () => {
  engine.resize();
  if (gameState.screen === 'battle' && lastHudCompactMode !== isCompactHUD()) {
    buildDynamicHUD();
    updateHUD();
  }
});

let lastTime = performance.now();

engine.runRenderLoop(() => {
  const now = performance.now();
  const rawDt = (now - lastTime) / 1000;
  lastTime = now;
  const realDt = Math.min(rawDt, 0.05);
  menuClock += realDt;

  let simDt = realDt;
  if (gameState.finishZoomTimer > 0) {
    gameState.finishZoomTimer = Math.max(0, gameState.finishZoomTimer - realDt);
    simDt = realDt * 0.15;
    if (gameState.finishZoomTimer === 0) {
      canvas.classList.remove('finish-zoom-active');
      document.getElementById('finish-zoom-overlay').classList.add('hidden');
    }
  }

  if (renderPipeline && renderPipeline.chromaticAberration) {
    if (gameState.chromaticPulse > 0.15) {
      renderPipeline.chromaticAberration.aberrationAmount = gameState.chromaticPulse;
      gameState.chromaticPulse *= Math.pow(0.015, realDt);
    } else {
      gameState.chromaticPulse = 0;
      renderPipeline.chromaticAberration.aberrationAmount = 0;
    }
  }

  for (const anim of stageAnimNodes) {
    if (anim.rotY) anim.node.rotation.y += simDt * anim.rotY;
    if (anim.rotZ) anim.node.rotation.z += simDt * anim.rotZ;
    if (anim.bobY) anim.node.position.y = anim.baseY + Math.sin(menuClock * 0.9 + anim.phase) * anim.bobY;
  }

  if (gameState.screen !== 'battle') {
    for (const sf of showcaseFighters) {
      sf.animTime += realDt;
      sf.animate(realDt);
      sf.syncTransform();
    }
  } else {
    const padHeld = pollGamepad();
    syncPlayerHeldInputs(padHeld);

    if (netManager.isGuest()) {
      netManager.sendGuestInput(getLocalFighter());
      updateDangerEdgeIndicators();
    } else if (!gameState.gameOver) {
      if (netManager.isHost()) {
        for (const f of activeFighters) {
          if (f.slotIndex > 0 && lobbyState.slots[f.slotIndex].type === 'human') {
            netManager.feedRemoteInputToFighter(f);
          }
        }
      }
      for (const ai of cpuControllers) {
        ai.update(simDt, activeFighters, currentStage);
      }
      for (const f of activeFighters) {
        f.update(simDt, activeFighters, currentStage);
      }
      resolveAllCharacterCollisions(activeFighters, currentStage, simDt);
      updateProjectiles(simDt, activeFighters);
      checkBlastZonesAndVictory();
      updateHUD();

      if (netManager.isHost()) {
        netManager.sendHostState();
      }
    } else if (netManager.isHost()) {
      netManager.sendHostState();
    }
  }

  updateVFX(simDt);
  updateCamera(realDt * (gameState.finishZoomTimer > 0 ? 2.4 : 1.0));
  scene.render();
});

// -----------------------------------------------------------------------------
// 13. REAL-TIME GRAPHICS TUNER (F8 or button) — SYNCED WITH graphics.json
// -----------------------------------------------------------------------------
let syncGraphicsTunerUI = null;

(function initGraphicsTuner() {
  const sliders = [
    { key: 'glowIntensity',  label: 'Glow 強さ',       min: 0,    max: 1.2,  step: 0.02 },
    { key: 'bloomWeight',    label: 'Bloom 強さ',      min: 0,    max: 0.8,  step: 0.02 },
    { key: 'bloomThreshold', label: 'Bloom しきい値',  min: 0.4,  max: 1.8,  step: 0.05 },
    { key: 'exposure',       label: '露出 (明るさ)',   min: 0.5,  max: 1.6,  step: 0.02 },
    { key: 'contrast',       label: 'コントラスト',    min: 0.8,  max: 1.6,  step: 0.02 },
    { key: 'envIntensity',   label: '環境反射 (IBL)',  min: 0,    max: 2.0,  step: 0.05 },
    { key: 'hemiIntensity',  label: '全体光 (Hemi)',   min: 0.2,  max: 1.8,  step: 0.05 },
    { key: 'keyIntensity',   label: '主光 (Key)',      min: 0.5,  max: 3.0,  step: 0.05 },
    { key: 'rimIntensity',   label: '輪郭光 (Rim)',    min: 0,    max: 2.5,  step: 0.05 }
  ];

  const toggleBtn = document.createElement('button');
  toggleBtn.id = 'btn-tuner-toggle';
  toggleBtn.textContent = '🎨 画質調整 (F8)';
  toggleBtn.className = 'fixed bottom-2 left-2 z-50 px-2.5 py-1.5 rounded-xl bg-slate-900/85 hover:bg-slate-800 border border-cyan-400/50 text-cyan-200 text-[11px] font-bold backdrop-blur-md shadow-lg transition active:scale-95';
  document.body.appendChild(toggleBtn);

  const panel = document.createElement('div');
  panel.id = 'gfx-tuner-panel';
  panel.className = 'hidden fixed bottom-11 left-2 z-50 w-72 max-h-[70vh] overflow-y-auto custom-scroll rounded-2xl bg-slate-950/92 border border-slate-600/70 p-3 shadow-2xl backdrop-blur-md text-xs text-slate-100';

  const inputs = {};
  const valLabels = {};
  const initialSnapshot = { ...currentGraphicsConfig };

  panel.innerHTML = `
    <div class="flex items-center justify-between mb-2 pb-1.5 border-b border-slate-700/70">
      <span class="font-black text-cyan-300 tracking-wide">🎨 PBR / GLOW TUNER</span>
      <button id="tuner-close" class="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px]">✕</button>
    </div>
    <div class="grid grid-cols-3 gap-1 mb-2.5">
      <button data-preset="calm" class="py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[10px] font-bold text-cyan-200">目に優しい</button>
      <button data-preset="crisp" class="py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[10px] font-bold text-amber-200">くっきり</button>
      <button data-preset="neon" class="py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[10px] font-bold text-fuchsia-200">ネオン強め</button>
    </div>
    <div id="tuner-rows" class="space-y-2"></div>
    <div class="flex gap-1.5 mt-3 pt-2 border-t border-slate-700/70">
      <button id="tuner-copy" class="flex-1 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-black text-[11px] transition">JSONをコピー</button>
      <button id="tuner-reset" class="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-[11px] transition">初期値</button>
    </div>
  `;
  document.body.appendChild(panel);

  const rowsEl = panel.querySelector('#tuner-rows');
  sliders.forEach((s) => {
    const row = document.createElement('div');
    row.innerHTML = `
      <div class="flex items-center justify-between text-[10px] mb-0.5">
        <span class="text-slate-300 font-semibold">${s.label}</span>
        <span id="tval-${s.key}" class="font-mono text-cyan-300">${Number(currentGraphicsConfig[s.key]).toFixed(2)}</span>
      </div>
      <input id="tinp-${s.key}" type="range" min="${s.min}" max="${s.max}" step="${s.step}" value="${currentGraphicsConfig[s.key]}"
        class="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-400" />
    `;
    rowsEl.appendChild(row);
    const inp = row.querySelector(`#tinp-${s.key}`);
    const valEl = row.querySelector(`#tval-${s.key}`);
    inputs[s.key] = inp;
    valLabels[s.key] = valEl;

    inp.addEventListener('input', () => {
      const next = { [s.key]: parseFloat(inp.value) };
      applyGraphicsConfig(next);
      valEl.textContent = currentGraphicsConfig[s.key].toFixed(2);
    });
  });

  syncGraphicsTunerUI = () => {
    sliders.forEach((s) => {
      inputs[s.key].value = currentGraphicsConfig[s.key];
      valLabels[s.key].textContent = Number(currentGraphicsConfig[s.key]).toFixed(2);
    });
  };

  const PRESETS = {
    calm:  { glowIntensity: 0.14, bloomWeight: 0.06, bloomThreshold: 1.15, exposure: 0.94, contrast: 1.04, envIntensity: 0.95, hemiIntensity: 0.98, keyIntensity: 1.75, rimIntensity: 0.75 },
    crisp: { glowIntensity: 0.22, bloomWeight: 0.12, bloomThreshold: 1.05, exposure: 1.02, contrast: 1.12, envIntensity: 1.15, hemiIntensity: 0.88, keyIntensity: 2.15, rimIntensity: 1.10 },
    neon:  { glowIntensity: 0.52, bloomWeight: 0.26, bloomThreshold: 0.82, exposure: 1.08, contrast: 1.14, envIntensity: 1.25, hemiIntensity: 0.72, keyIntensity: 2.20, rimIntensity: 1.55 }
  };

  panel.querySelectorAll('button[data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = PRESETS[btn.dataset.preset];
      if (!p) return;
      applyGraphicsConfig(p);
      syncGraphicsTunerUI();
    });
  });

  panel.querySelector('#tuner-reset').addEventListener('click', () => {
    applyGraphicsConfig(initialSnapshot);
    syncGraphicsTunerUI();
  });

  panel.querySelector('#tuner-copy').addEventListener('click', (e) => {
    const out = JSON.stringify(currentGraphicsConfig, null, 2);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(out).catch(() => {});
    }
    const orig = e.currentTarget.textContent;
    e.currentTarget.textContent = 'コピー完了!';
    setTimeout(() => { e.currentTarget.textContent = orig; }, 1200);
  });

  const togglePanel = () => panel.classList.toggle('hidden');
  toggleBtn.addEventListener('click', togglePanel);
  panel.querySelector('#tuner-close').addEventListener('click', togglePanel);
  window.addEventListener('keydown', (e) => {
    if (e.code === 'F8') {
      e.preventDefault();
      togglePanel();
    }
  });
})();

// -----------------------------------------------------------------------------
// 14. INITIALIZE (Load graphics.json -> Build Stage -> Spawn Showcase)
// -----------------------------------------------------------------------------
window.addEventListener('load', async () => {
  await loadGraphicsConfig();
  if (syncGraphicsTunerUI) syncGraphicsTunerUI();
  buildStage(lobbyState.stageId);
  rebuildShowcaseFighters();
});
