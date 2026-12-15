// =============================================================================
// main.js : Three.js描画・動的ステージ構築・VFX・ロビー画面遷移・メインループ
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

let currentStage = STAGES['battlefield'];
let activeFighters = [];
let cpuControllers = [];
let hudElements = {};
let lastStocksCache = {};

// -----------------------------------------------------------------------------
// 2. THREE.JS SCENE, LIGHTING & DYNAMIC STAGE BUILDER
// -----------------------------------------------------------------------------
const isTouchDevice =
  ('ontouchstart' in window) ||
  (navigator.maxTouchPoints > 0) ||
  (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);

function isCompactHUD() {
  return isTouchDevice || window.innerHeight <= 540 || window.innerWidth <= 920;
}

const canvas = document.getElementById('game-canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, isTouchDevice ? 1.5 : 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(currentStage.bgHex);
scene.fog = new THREE.FogExp2(currentStage.bgHex, currentStage.fogDensity);

const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 160);
camera.position.set(0, 4.5, 22);

const hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x1e293b, 0.85);
scene.add(hemiLight);

const dirLight = new THREE.DirectionalLight(0xffffff, 1.15);
dirLight.position.set(8, 18, 14);
dirLight.castShadow = true;
const shadowRes = isTouchDevice ? 1024 : 2048;
dirLight.shadow.mapSize.width = shadowRes;
dirLight.shadow.mapSize.height = shadowRes;
dirLight.shadow.camera.near = 2;
dirLight.shadow.camera.far = 48;
const shadowD = 16;
dirLight.shadow.camera.left = -shadowD;
dirLight.shadow.camera.right = shadowD;
dirLight.shadow.camera.top = shadowD;
dirLight.shadow.camera.bottom = -shadowD;
scene.add(dirLight);

const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.55);
rimLight.position.set(-10, 6, -10);
scene.add(rimLight);

// Background pillars & rotating ring
const bgGroup = new THREE.Group();
const pillarMat = new THREE.MeshStandardMaterial({ color: 0x131c31, roughness: 0.8, metalness: 0.2 });
for (let i = -5; i <= 5; i++) {
  const h = 18 + Math.abs(i % 3) * 8;
  const pillar = new THREE.Mesh(new THREE.BoxGeometry(2.2, h, 2.2), pillarMat);
  pillar.position.set(i * 6.8, -2 + (i % 2) * 3, -17 - Math.abs(i) * 1.8);
  pillar.rotation.y = i * 0.15;
  bgGroup.add(pillar);
}
const bgRingGeo = new THREE.RingGeometry(11.5, 11.9, 64);
const bgRingMat = new THREE.MeshBasicMaterial({ color: 0x1d4ed8, side: THREE.DoubleSide, transparent: true, opacity: 0.28 });
const bgRing = new THREE.Mesh(bgRingGeo, bgRingMat);
bgRing.position.set(0, 3.8, -13);
bgGroup.add(bgRing);
scene.add(bgGroup);

let stageGroup = new THREE.Group();
scene.add(stageGroup);

function buildStage(stageId) {
  currentStage = STAGES[stageId] || STAGES['battlefield'];

  // Dispose previous stage meshes
  while (stageGroup.children.length > 0) {
    const child = stageGroup.children[0];
    stageGroup.remove(child);
    if (child.geometry) child.geometry.dispose();
    if (child.material) child.material.dispose();
  }

  scene.background = new THREE.Color(currentStage.bgHex);
  scene.fog = new THREE.FogExp2(currentStage.bgHex, currentStage.fogDensity);
  bgRingMat.color.setHex(currentStage.ringColor);
  rimLight.color.setHex(currentStage.trimColor);

  const st = currentStage;
  const mainWidth = st.main.right - st.main.left;
  const mainHeight = st.main.top - st.main.bottom;

  // Main Solid Platform
  const mainMesh = new THREE.Mesh(
    new THREE.BoxGeometry(mainWidth, mainHeight, 3.8),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55, metalness: 0.35 })
  );
  mainMesh.position.set(0, (st.main.top + st.main.bottom) / 2, 0);
  mainMesh.receiveShadow = true;
  mainMesh.castShadow = true;
  stageGroup.add(mainMesh);

  // Glowing Top Trim
  const topTrim = new THREE.Mesh(
    new THREE.BoxGeometry(mainWidth + 0.08, 0.16, 3.92),
    new THREE.MeshStandardMaterial({
      color: st.trimColor,
      emissive: st.trimEmissive,
      emissiveIntensity: 0.6,
      roughness: 0.3
    })
  );
  topTrim.position.set(0, st.main.top - 0.06, 0);
  topTrim.receiveShadow = true;
  stageGroup.add(topTrim);

  // Tapered Base
  const baseMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(mainWidth * 0.35, 1.5, 3.8, 6),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.7, metalness: 0.4 })
  );
  baseMesh.position.set(0, st.main.bottom - 1.6, 0);
  stageGroup.add(baseMesh);

  // Ledge Grab Indicators
  st.ledges.forEach((ledge) => {
    const indMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.32, 4.02),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xeab308, emissiveIntensity: 0.9 })
    );
    indMesh.position.set(ledge.x, ledge.y - 0.08, 0);
    stageGroup.add(indMesh);
  });

  // Pass-Through Floating Platforms
  st.passThrough.forEach((plat) => {
    const pMesh = new THREE.Mesh(
      new THREE.BoxGeometry(plat.width, 0.18, 2.6),
      new THREE.MeshStandardMaterial({
        color: st.platColor,
        emissive: st.platEmissive,
        emissiveIntensity: 0.65,
        transparent: true,
        opacity: 0.8,
        roughness: 0.2
      })
    );
    pMesh.position.set(plat.x, plat.y - 0.09, 0);
    pMesh.receiveShadow = true;
    stageGroup.add(pMesh);
  });

  // Blast Zone Boundary Frame
  const bzW = st.blastZones.right - st.blastZones.left;
  const bzH = st.blastZones.top - st.blastZones.bottom;
  const bzCenterY = (st.blastZones.top + st.blastZones.bottom) / 2;
  const bzLine = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(bzW, bzH, 0.1)),
    new THREE.LineBasicMaterial({ color: 0x334155, transparent: true, opacity: 0.35 })
  );
  bzLine.position.set(0, bzCenterY, -0.5);
  stageGroup.add(bzLine);

  const stageBadge = document.getElementById('stage-badge');
  if (stageBadge) stageBadge.textContent = `STAGE: ${st.name}`;
}

// -----------------------------------------------------------------------------
// 3. VFX & PROJECTILE SYSTEM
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

// -----------------------------------------------------------------------------
// VISUAL JUICE HELPERS (SpeedLines & Finish Zoom)
// -----------------------------------------------------------------------------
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
  canvas.classList.add('finish-zoom-active');
  const fzOverlay = document.getElementById('finish-zoom-overlay');
  if (fzOverlay) fzOverlay.classList.remove('hidden');
  triggerSpeedLines();
}

function checkAndTriggerFinishZoom(victim, attacker) {
  if (victim.finishZoomUsed || gameState.finishZoomTimer > 0) return;
  const living = activeFighters.filter((f) => !f.eliminated);
  // Trigger only in 1v1 (2 survivors left) when victim is on their last stock (1)
  if (living.length !== 2 || victim.stocks !== 1) return;

  // Forward-simulate victim trajectory for ~55 frames to predict guaranteed blast-zone KO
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

    // If trajectory hits stage floor or side walls, KO is not guaranteed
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

function spawnNeonTrail(x, y, colorHex = 0x38bdf8) {
  const mesh = new THREE.Mesh(
    new THREE.RingGeometry(0.14, 0.36, 16),
    new THREE.MeshBasicMaterial({ color: colorHex, side: THREE.DoubleSide, transparent: true, opacity: 0.92 })
  );
  mesh.position.set(x, y, -0.05);
  scene.add(mesh);
  vfxList.push({ type: 'neontrail', mesh, life: 0, maxLife: 0.34 });
}

function spawnProjectile(owner) {
  const spec = owner.charSpec;
  const dir = owner.facing;
  const startX = owner.x + dir * (owner.radius + 0.42);
  const startY = owner.y + 0.88;

  const geo = new THREE.SphereGeometry(spec.projRadius, 14, 14);
  const mat = new THREE.MeshBasicMaterial({ color: owner.accentColor });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(startX, startY, 0.1);

  const core = new THREE.Mesh(
    new THREE.SphereGeometry(spec.projRadius * 0.52, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0xffffff })
  );
  mesh.add(core);
  scene.add(mesh);

  projectiles.push({
    owner,
    mesh,
    x: startX,
    y: startY,
    vx: dir * spec.projSpeed,
    vy: 0,
    radius: spec.projRadius,
    damage: spec.projDmg,
    baseKB: 3.4 * spec.kbMult,
    kbGrowth: 0.04 * spec.kbMult,
    angleDeg: 32,
    life: spec.projLife
  });
}

function updateProjectiles(dt, fighters) {
  // 1. Projectile vs Projectile Clashing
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
    p.mesh.position.set(p.x, p.y, 0.1);
    p.mesh.rotation.z += dt * 15;

    let remove = p.life <= 0;

    if (!remove) {
      for (const target of fighters) {
        if (!target || target === p.owner || target.eliminated) continue;

        // 2. Melee Attack Hitbox Clanks / Destroys Opposing Projectiles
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
      scene.remove(p.mesh);
      p.mesh.geometry.dispose();
      p.mesh.material.dispose();
      projectiles.splice(i, 1);
    }
  }
}

function clearAllProjectiles() {
  for (let i = projectiles.length - 1; i >= 0; i--) {
    scene.remove(projectiles[i].mesh);
    projectiles[i].mesh.geometry.dispose();
    projectiles[i].mesh.material.dispose();
  }
  projectiles.length = 0;
}

function spawnJumpRing(x, y, color = 0x38bdf8) {
  const mesh = new THREE.Mesh(
    new THREE.RingGeometry(0.18, 0.34, 24),
    new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.9 })
  );
  mesh.rotation.x = Math.PI / 2;
  mesh.position.set(x, y, 0);
  scene.add(mesh);
  vfxList.push({ type: 'ring', mesh, life: 0, maxLife: 0.28 });
}

function spawnHitBurst(x, y, color = 0xfef08a, count = 12, scale = 1.0) {
  const flash = new THREE.Mesh(
    new THREE.SphereGeometry(0.55 * scale, 14, 14),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95 })
  );
  flash.position.set(x, y, 0.3);
  scene.add(flash);
  vfxList.push({ type: 'flash', mesh: flash, life: 0, maxLife: 0.14 });

  for (let i = 0; i < count; i++) {
    const p = new THREE.Mesh(
      new THREE.SphereGeometry(0.11 * scale, 8, 8),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1 })
    );
    p.position.set(x, y, 0.2);
    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
    const speed = (6 + Math.random() * 10) * scale;
    scene.add(p);
    vfxList.push({
      type: 'particle', mesh: p,
      vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, vz: (Math.random() - 0.5) * 4,
      life: 0, maxLife: 0.25 + Math.random() * 0.15
    });
  }
}

function spawnSmokeTrail(x, y, highDamage = false) {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(highDamage ? 0.26 : 0.18, 8, 8),
    new THREE.MeshBasicMaterial({ color: highDamage ? 0xf97316 : 0xe2e8f0, transparent: true, opacity: 0.75 })
  );
  mesh.position.set(x + (Math.random() - 0.5) * 0.3, y + (Math.random() - 0.5) * 0.3, -0.1);
  scene.add(mesh);
  vfxList.push({
    type: 'smoke', mesh,
    vx: (Math.random() - 0.5) * 1.2, vy: 0.8 + Math.random() * 1.2, vz: 0,
    life: 0, maxLife: 0.32
  });
}

function spawnKOBeam(x, y, colorHex) {
  const angle = Math.atan2(-y, -x);
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.2, 2.2, 26, 16, 1, true),
    new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.9, side: THREE.DoubleSide })
  );
  beam.position.set(x, y, 0);
  beam.rotation.z = angle - Math.PI / 2;
  scene.add(beam);
  vfxList.push({ type: 'kobeam', mesh: beam, life: 0, maxLife: 0.55 });
  spawnHitBurst(Math.max(-18, Math.min(18, x)), Math.max(-11, Math.min(15, y)), colorHex, 24, 1.8);
}

function updateVFX(dt) {
  for (let i = vfxList.length - 1; i >= 0; i--) {
    const v = vfxList[i];
    v.life += dt;
    const t = v.life / v.maxLife;
    if (t >= 1) {
      scene.remove(v.mesh);
      v.mesh.geometry.dispose();
      v.mesh.material.dispose();
      vfxList.splice(i, 1);
      continue;
    }
    if (v.type === 'ring') {
      const s = 1 + t * 3.4;
      v.mesh.scale.set(s, s, 1);
      v.mesh.material.opacity = 1 - t;
    } else if (v.type === 'flash') {
      const s = 1 + t * 1.8;
      v.mesh.scale.set(s, s, s);
      v.mesh.material.opacity = 1 - t;
    } else if (v.type === 'particle') {
      v.mesh.position.x += v.vx * dt;
      v.mesh.position.y += v.vy * dt;
      v.mesh.position.z += v.vz * dt;
      v.mesh.scale.setScalar(1 - t);
      v.mesh.material.opacity = 1 - t;
    } else if (v.type === 'smoke') {
      v.mesh.position.x += v.vx * dt;
      v.mesh.position.y += v.vy * dt;
      v.mesh.scale.setScalar(1 + t * 1.2);
      v.mesh.material.opacity = (1 - t) * 0.7;
    } else if (v.type === 'kobeam') {
      v.mesh.scale.set(1 - t * 0.7, 1, 1 - t * 0.7);
      v.mesh.material.opacity = (1 - t) * 0.92;
    } else if (v.type === 'neontrail') {
      const s = 1.15 - t * 0.85;
      v.mesh.scale.set(s, s, 1);
      v.mesh.material.opacity = (1 - t) * 0.9;
    }
  }
}

// -----------------------------------------------------------------------------
// 4. MATCH LIFECYCLE, FIGHTER SPAWNING & DYNAMIC HUD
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
    // Ultra-slim 2-row translucent HUD (~48px tall) centered between virtual controls
    const widthClass = multi ? 'w-20 px-1.5 py-1' : 'w-24 sm:w-28 px-2 py-1';
    activeFighters.forEach((f) => {
      const theme = SLOT_THEMES[f.slotIndex];
      const shortTag = f.slotIndex === (netManager.isOnline() ? netManager.localSlot : 0)
        ? `${f.slotIndex + 1}P★`
        : `${f.slotIndex + 1}P`;
      const card = document.createElement('div');
      card.id = `hud-slot-${f.slotIndex}`;
      card.className = `relative ${widthClass} rounded-xl bg-slate-950/60 border ${theme.border} shadow-lg backdrop-blur-sm transition-opacity`;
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
    // Full Desktop HUD
    const widthClass = multi ? 'w-36 lg:w-44 p-2.5' : 'w-44 lg:w-52 p-3.5';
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
        <div class="text-[10px] font-bold text-slate-300 truncate">${f.charSpec.name}</div>
        <div class="flex items-baseline justify-end gap-0.5">
          <span id="dmg-${f.slotIndex}" class="smash-font ${dmgSizeClass} font-black text-white drop-shadow-[0_3px_6px_rgba(0,0,0,0.9)]">0</span>
          <span class="smash-font text-base font-bold text-slate-300">%</span>
        </div>
        <div class="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden mt-1 border border-slate-700/70">
          <div id="shield-${f.slotIndex}" class="h-full ${theme.shieldBar} transition-all duration-75" style="width: 100%"></div>
        </div>
        <div id="state-${f.slotIndex}" class="text-[10px] ${theme.text} font-semibold truncate mt-0.5 text-right">READY</div>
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

    const fighter = new Fighter(idx, label, slotCfg.charId, spawns[idx]);
    activeFighters.push(fighter);

    if (slotCfg.type === 'cpu' && !netManager.isGuest()) {
      cpuControllers.push(new CPUController(fighter, slotCfg.cpuDiff || 'STRONG'));
    }
  });

  gameState.screen = 'battle';
  gameState.gameOver = false;
  gameState.winnerText = '';
  gameState.shakeIntensity = 0;

  buildDynamicHUD();
  updateHUD();
  gameState.finishZoomTimer = 0;
  gameState.finishZoomTargetSlot = -1;
  canvas.classList.remove('finish-zoom-active');
  document.getElementById('finish-zoom-overlay').classList.add('hidden');
  sfx.setBGMPinch(false);
  sfx.startBGM();

  // Screen visibility
  document.getElementById('title-overlay').classList.add('hidden');
  document.getElementById('lobby-overlay').classList.add('hidden');
  document.getElementById('gameover-overlay').classList.add('hidden');
  document.getElementById('battle-topbar').classList.remove('hidden');
  document.getElementById('hud-container').classList.remove('hidden');

  const modeBadge = document.getElementById('mode-badge');
  if (gameState.mode === 'online') {
    modeBadge.textContent = isCompactHUD()
      ? `ROOM ${netManager.roomCode} (${netManager.localSlot + 1}P)`
      : `ROOM ${netManager.roomCode} | あなたは ${netManager.localSlot + 1}P`;
  } else {
    modeBadge.textContent = isCompactHUD()
      ? `${activeFighters.length}P LOCAL`
      : `LOCAL ${activeFighters.length}P BATTLE`;
  }
  syncTouchControlsVisibility();

  // Only host (or local) can click "ロビーへ" directly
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

    if (inDanger) {
      f.wasInDanger = true;
    } else if (f.wasInDanger && f.grounded) {
      f.wasInDanger = false;
    }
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
      gameState.shakeIntensity = 0.75;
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
  // Accelerate BGM tempo when any survivor is down to their last stock (1)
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
// 5. LOBBY UI RENDERING & TRANSITIONS
// -----------------------------------------------------------------------------
function showScreen(screenName) {
  gameState.screen = screenName;
  document.getElementById('title-overlay').classList.toggle('hidden', screenName !== 'title');
  document.getElementById('lobby-overlay').classList.toggle('hidden', screenName !== 'lobby');
  document.getElementById('battle-topbar').classList.toggle('hidden', screenName !== 'battle');
  document.getElementById('hud-container').classList.toggle('hidden', screenName !== 'battle');
  document.getElementById('gameover-overlay').classList.add('hidden');
  if (typeof syncTouchControlsVisibility === 'function') {
    syncTouchControlsVisibility();
  }
}

function renderLobbyUI() {
  const isOnline = gameState.mode === 'online';
  const canEditRoom = !isOnline || netManager.isHost();
  const mySlot = isOnline ? netManager.localSlot : 0;

  document.getElementById('lobby-title').textContent = isOnline
    ? (netManager.isHost() ? 'ONLINE LOBBY (HOST)' : `ONLINE LOBBY (${mySlot + 1}P GUEST)`)
    : 'LOCAL BATTLE LOBBY';
  document.getElementById('lobby-subtitle').textContent = isOnline
    ? (netManager.isHost()
        ? '空き枠にCPUを入れたり、2人以上揃った時点で開始できます'
        : '自分のキャラクターを選んでホストの開始を待ってください')
    : '1P〜4Pのキャラクター・CPU設定・ステージを選んで開始してください';

  const roomBar = document.getElementById('lobby-room-bar');
  if (isOnline) {
    roomBar.classList.remove('hidden');
    document.getElementById('lobby-room-code').textContent = netManager.roomCode;
  } else {
    roomBar.classList.add('hidden');
  }

  // Render 4 Slots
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
    card.className = `rounded-2xl p-3 border-2 transition ${
      isActive
        ? `bg-gradient-to-b ${theme.cardGrad} ${theme.border}`
        : 'bg-slate-900/50 border-slate-800/90 opacity-75'
    }`;

    let statusPill = '';
    if (slot.type === 'human') {
      statusPill = isMySlot
        ? '<span class="px-2 py-0.5 rounded bg-white/15 text-[10px] font-black text-white">YOU</span>'
        : '<span class="px-2 py-0.5 rounded bg-emerald-500/25 text-[10px] font-black text-emerald-300">ONLINE</span>';
    } else if (slot.type === 'cpu') {
      statusPill = '<span class="px-2 py-0.5 rounded bg-amber-500/25 text-[10px] font-black text-amber-300">CPU</span>';
    } else {
      statusPill = isOnline
        ? '<span class="px-2 py-0.5 rounded bg-slate-800 text-[10px] font-bold text-slate-400">募集中 / OFF</span>'
        : '<span class="px-2 py-0.5 rounded bg-slate-800 text-[10px] font-bold text-slate-400">OFF</span>';
    }

    const charButtonsHtml = CHARACTER_LIST.map((ch) => {
      const selected = slot.charId === ch.id;
      const cls = selected
        ? 'bg-white text-slate-950 font-black shadow'
        : 'bg-slate-900/85 text-slate-300 hover:bg-slate-800 border border-slate-700/70';
      return `<button data-action="char" data-slot="${idx}" data-char="${ch.id}" ${canPickChar ? '' : 'disabled'}
        class="px-2 py-1.5 rounded-lg text-[11px] text-left transition ${cls} disabled:opacity-55 disabled:cursor-default">
        <div class="leading-tight">${ch.name}</div>
        <div class="text-[9px] opacity-75">${ch.role}</div>
      </button>`;
    }).join('');

    const curChar = CHARACTERS[slot.charId] || CHARACTER_LIST[0];

    let slotTypeControls = '';
    if (canToggleSlotType) {
      const btnStyle = (active) => active
        ? 'bg-amber-500 text-slate-950 font-black'
        : 'bg-slate-800 text-slate-300 hover:bg-slate-700 font-bold';
      slotTypeControls = `
        <div class="grid grid-cols-4 gap-1 mt-2 pt-2 border-t border-slate-700/60">
          <button data-action="slottype" data-slot="${idx}" data-val="off" class="py-1 rounded text-[10px] ${slot.type === 'off' ? 'bg-slate-600 text-white font-black' : 'bg-slate-800 text-slate-400 hover:bg-slate-700'}">なし</button>
          <button data-action="slottype" data-slot="${idx}" data-val="WEAK" class="py-1 rounded text-[10px] ${btnStyle(slot.type === 'cpu' && slot.cpuDiff === 'WEAK')}">CPU弱</button>
          <button data-action="slottype" data-slot="${idx}" data-val="NORMAL" class="py-1 rounded text-[10px] ${btnStyle(slot.type === 'cpu' && slot.cpuDiff === 'NORMAL')}">CPU中</button>
          <button data-action="slottype" data-slot="${idx}" data-val="STRONG" class="py-1 rounded text-[10px] ${btnStyle(slot.type === 'cpu' && slot.cpuDiff === 'STRONG')}">CPU強</button>
        </div>
      `;
    }

    card.innerHTML = `
      <div class="flex items-center justify-between mb-2">
        <span class="px-2 py-0.5 rounded-md ${theme.badgeBg} text-xs font-black">${theme.tag}</span>
        ${statusPill}
      </div>
      ${isActive ? `
        <div class="grid grid-cols-2 gap-1.5 mb-2">${charButtonsHtml}</div>
        <div class="text-[10px] text-slate-300/90 bg-slate-950/55 rounded-lg p-1.5 leading-snug">
          <span class="font-bold text-white">${curChar.name}</span>：${curChar.desc}
        </div>
      ` : `
        <div class="h-28 flex flex-col items-center justify-center text-center text-slate-500 text-xs px-2">
          <div>${isOnline ? '別端末の参加を待機中...' : '未参加スロット'}</div>
          ${canToggleSlotType ? '<div class="text-[10px] mt-1 text-slate-400">下のボタンでCPUを追加可能</div>' : ''}
        </div>
      `}
      ${slotTypeControls}
    `;
    slotsGrid.appendChild(card);
  });

  document.getElementById('lobby-player-count').textContent = `参加: ${activeCount}体`;

  // Render Stages
  const stagesGrid = document.getElementById('lobby-stages-grid');
  stagesGrid.innerHTML = '';
  STAGE_LIST.forEach((st) => {
    const selected = lobbyState.stageId === st.id;
    const btn = document.createElement('button');
    btn.dataset.action = 'stage';
    btn.dataset.stage = st.id;
    btn.disabled = !canEditRoom;
    btn.className = `text-left p-3 rounded-2xl border-2 transition ${
      selected
        ? 'bg-cyan-950/75 border-cyan-400 shadow-[0_0_15px_rgba(34,211,238,0.3)]'
        : 'bg-slate-900/80 border-slate-800 hover:border-slate-600'
    } disabled:cursor-default`;
    btn.innerHTML = `
      <div class="flex items-center justify-between mb-1">
        <span class="text-xs sm:text-sm font-black ${selected ? 'text-cyan-300' : 'text-white'}">${st.name}</span>
        ${selected ? '<span class="text-[10px] px-1.5 py-0.5 rounded bg-cyan-500 text-slate-950 font-black">選択中</span>' : ''}
      </div>
      <div class="text-[11px] text-slate-400 leading-snug">${st.desc}</div>
    `;
    stagesGrid.appendChild(btn);
  });

  // Start Button & Footer State
  const startBtn = document.getElementById('btn-lobby-start');
  const footerNote = document.getElementById('lobby-footer-note');
  const humanCount = lobbyState.slots.filter((s) => s.type === 'human').length;

  if (!canEditRoom) {
    startBtn.disabled = true;
    startBtn.textContent = 'ホストの開始待ち...';
    footerNote.textContent = `現在 ${activeCount}体（人間 ${humanCount}人）がエントリー中。ホストが開始を押すとバトルが始まります。`;
  } else if (activeCount < 2) {
    startBtn.disabled = true;
    startBtn.textContent = 'あと1体以上必要です';
    footerNote.textContent = isOnline
      ? '2人目の参加を待つか、空き枠にCPUを追加すると開始できます。'
      : '2P〜4PのいずれかにCPUを追加してください。';
  } else {
    startBtn.disabled = false;
    startBtn.textContent = `${activeCount}人で対戦開始！`;
    footerNote.textContent = isOnline
      ? `現在 人間 ${humanCount}人 / 合計 ${activeCount}体。このまま開始すると新規募集は締め切られます。`
      : `${activeCount}体乱闘でスタートします（ステージ: ${STAGES[lobbyState.stageId].name}）。`;
  }
}

// Delegated click handler inside Lobby
document.getElementById('lobby-overlay').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-action]');
  if (!btn || btn.disabled) return;
  sfx.init();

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
  } else if (action === 'stage') {
    lobbyState.stageId = btn.dataset.stage;
    buildStage(lobbyState.stageId);
    if (netManager.isHost()) netManager.broadcastLobbyState();
    renderLobbyUI();
  }
});

// -----------------------------------------------------------------------------
// 6. INPUT HANDLING (KEYBOARD, DOUBLE-TAP, GAMEPAD API, VIRTUAL PAD)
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

// -----------------------------------------------------------------------------
// VIRTUAL ANALOG STICK (LEFT) + FLICK SMASH & UP-B RECOVERY (RIGHT)
// -----------------------------------------------------------------------------
const vstickZone = document.getElementById('vstick-zone');
const vstickKnob = document.getElementById('vstick-knob');
const stickState = {
  touchId: null,
  originX: 0,
  originY: 0,
  startTime: 0,
  jumpTriggered: false,
  downTriggered: false,
  dashTriggered: false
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
  const elapsed = performance.now() - stickState.startTime;

  // Horizontal walk / dash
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

  // Upward flick or strong upward tilt -> Jump
  virtualHeld.up = normY < -0.45;
  if (!stickState.jumpTriggered && ((rawDy < -30 && elapsed < 190) || normY < -0.74)) {
    stickState.jumpTriggered = true;
    if (localF) localF.input.jumpPressed = true;
  } else if (normY > -0.3) {
    stickState.jumpTriggered = false;
  }

  // Downward tilt / flick -> Crouch / Fast-fall / Pass-through drop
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

// Mouse fallback for desktop testing of virtual stick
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

// Right-side Action Buttons: Z/A (Tap = Tilt/Aerial, Flick = Smash!), X/B, Up-B, Guard, Grab
const vbtnAttack = document.getElementById('vbtn-attack');
const atkTouch = { id: null, startX: 0, startY: 0, fired: false };

function fireMobileAttack(smashDir = null) {
  const localF = getLocalFighter();
  if (!localF) return;
  if (smashDir) {
    localF.input.smashDir = smashDir;
  } else if (tapTracker.activeSmashDir && performance.now() <= tapTracker.smashExpireTime) {
    localF.input.smashDir = tapTracker.activeSmashDir;
    tapTracker.activeSmashDir = null;
  }
  localF.input.attackPressed = true;
}

vbtnAttack.addEventListener('touchstart', (ev) => {
  ev.preventDefault();
  sfx.init();
  if (atkTouch.id !== null) return;
  const t = ev.changedTouches[0];
  atkTouch.id = t.identifier;
  atkTouch.startX = t.clientX;
  atkTouch.startY = t.clientY;
  atkTouch.fired = false;
}, { passive: false });

vbtnAttack.addEventListener('touchmove', (ev) => {
  ev.preventDefault();
  if (atkTouch.fired) return;
  for (let i = 0; i < ev.changedTouches.length; i++) {
    const t = ev.changedTouches[i];
    if (t.identifier === atkTouch.id) {
      const dx = t.clientX - atkTouch.startX;
      const dy = t.clientY - atkTouch.startY;
      if (Math.hypot(dx, dy) >= 18) {
        atkTouch.fired = true;
        const dir = Math.abs(dx) >= Math.abs(dy)
          ? (dx > 0 ? 'right' : 'left')
          : (dy > 0 ? 'down' : 'up');
        fireMobileAttack(dir);
      }
      break;
    }
  }
}, { passive: false });

const endAttackTouch = (ev) => {
  for (let i = 0; i < ev.changedTouches.length; i++) {
    const t = ev.changedTouches[i];
    if (t.identifier === atkTouch.id) {
      ev.preventDefault();
      if (!atkTouch.fired) {
        const dx = t.clientX - atkTouch.startX;
        const dy = t.clientY - atkTouch.startY;
        if (Math.hypot(dx, dy) >= 18) {
          const dir = Math.abs(dx) >= Math.abs(dy)
            ? (dx > 0 ? 'right' : 'left')
            : (dy > 0 ? 'down' : 'up');
          fireMobileAttack(dir);
        } else {
          fireMobileAttack(null);
        }
      }
      atkTouch.id = null;
      atkTouch.fired = false;
      break;
    }
  }
};
vbtnAttack.addEventListener('touchend', endAttackTouch, { passive: false });
vbtnAttack.addEventListener('touchcancel', endAttackTouch, { passive: false });
vbtnAttack.addEventListener('mousedown', (ev) => {
  ev.preventDefault();
  sfx.init();
  fireMobileAttack(null);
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

bindSimpleActionBtn(document.getElementById('vbtn-special'), () => {
  const localF = getLocalFighter();
  if (localF) localF.input.specialPressed = true;
});

bindSimpleActionBtn(document.getElementById('vbtn-upb'), () => {
  const localF = getLocalFighter();
  if (!localF) return;
  localF.input.up = true;
  localF.input.specialPressed = true;
});

bindSimpleActionBtn(document.getElementById('vbtn-grab'), () => {
  const localF = getLocalFighter();
  if (localF) localF.input.grabPressed = true;
});

bindSimpleActionBtn(
  document.getElementById('vbtn-shield'),
  () => {
    virtualHeld.shield = true;
    syncPlayerHeldInputs();
  },
  () => {
    virtualHeld.shield = false;
    syncPlayerHeldInputs();
  }
);

document.getElementById('btn-dismiss-portrait').addEventListener('click', () => {
  document.getElementById('portrait-hint').classList.add('dismissed');
});

// -----------------------------------------------------------------------------
// 7. TITLE, NAVIGATION & WEBRTC CALLBACK WIRING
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
    tabLocalBtn.classList.add('bg-cyan-600', 'text-white', 'shadow');
    tabLocalBtn.classList.remove('text-slate-400');
    tabOnlineBtn.classList.remove('bg-emerald-600', 'text-white', 'shadow');
    tabOnlineBtn.classList.add('text-slate-400');
    panelLocal.classList.remove('hidden');
    panelOnline.classList.add('hidden');
  } else {
    tabOnlineBtn.classList.add('bg-emerald-600', 'text-white', 'shadow');
    tabOnlineBtn.classList.remove('text-slate-400');
    tabLocalBtn.classList.remove('bg-cyan-600', 'text-white', 'shadow');
    tabLocalBtn.classList.add('text-slate-400');
    panelOnline.classList.remove('hidden');
    panelLocal.classList.add('hidden');
  }
}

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
  const temp = document.createElement('input');
  temp.value = inviteUrl;
  document.body.appendChild(temp);
  temp.select();
  document.execCommand('copy');
  document.body.removeChild(temp);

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

// Wire StarWebRTCManager callbacks
netManager.onLobbyUpdated = () => {
  buildStage(lobbyState.stageId);
  renderLobbyUI();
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

// Check ?room=XXXX URL parameter on load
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
  inputRoomCode.value = generateRandomRoomCode();
});
document.getElementById('btn-copy-invite-title').addEventListener('click', (e) => {
  sfx.init();
  copyInviteLink(e.currentTarget);
});
document.getElementById('btn-copy-invite-lobby').addEventListener('click', (e) => {
  sfx.init();
  copyInviteLink(e.currentTarget);
});

tabLocalBtn.addEventListener('click', () => {
  sfx.init();
  netManager.cleanup();
  resetOnlineEntryUI();
  switchTitleTab('local');
});
tabOnlineBtn.addEventListener('click', () => {
  sfx.init();
  switchTitleTab('online');
});

// Enter Local Lobby
document.getElementById('btn-go-local-lobby').addEventListener('click', () => {
  sfx.init();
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

// Enter Online Star-WebRTC Lobby
btnOnlineEntry.addEventListener('click', () => {
  sfx.init();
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
  netManager.cleanup();
  resetOnlineEntryUI();
});

// Lobby buttons
document.getElementById('btn-lobby-back').addEventListener('click', () => {
  sfx.init();
  returnToTitle();
});

document.getElementById('btn-lobby-start').addEventListener('click', () => {
  sfx.init();
  if (gameState.mode === 'online' && netManager.isHost()) {
    netManager.broadcastStartMatch();
  }
  startBattleFromLobby();
});

// Battle & GameOver buttons
document.getElementById('btn-rematch').addEventListener('click', () => {
  sfx.init();
  if (netManager.isGuest()) {
    netManager.sendGuestRematchRequest();
  } else {
    performLocalRematch();
    if (netManager.isHost()) netManager.broadcastRematch();
  }
});
document.getElementById('btn-reset').addEventListener('click', () => {
  sfx.init();
  if (netManager.isGuest()) {
    netManager.sendGuestRematchRequest();
  } else {
    performLocalRematch();
    if (netManager.isHost()) netManager.broadcastRematch();
  }
});
document.getElementById('btn-back-lobby').addEventListener('click', () => { sfx.init(); returnToLobby(); });
document.getElementById('btn-gameover-lobby').addEventListener('click', () => { sfx.init(); returnToLobby(); });
document.getElementById('btn-title').addEventListener('click', () => { sfx.init(); returnToTitle(); });
document.getElementById('btn-gameover-title').addEventListener('click', () => { sfx.init(); returnToTitle(); });
document.getElementById('btn-disconnect-title').addEventListener('click', () => { sfx.init(); returnToTitle(); });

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
// 8. DYNAMIC MULTI-FIGHTER CAMERA & MAIN ANIMATION LOOP
// -----------------------------------------------------------------------------
const camTarget = new THREE.Vector3(0, 2.2, 0);
const camPos = new THREE.Vector3(0, 4.5, 22);

function updateCamera(dt) {
  const living = activeFighters.filter((f) => !f.eliminated);
  let desiredX = 0;
  let desiredTargetY = 2.2;
  let desiredZ = 22.0;

  const zoomTarget = gameState.finishZoomTimer > 0
    ? activeFighters.find((f) => f.slotIndex === gameState.finishZoomTargetSlot && !f.eliminated)
    : null;

  if (zoomTarget) {
    desiredX = Math.max(-18, Math.min(18, zoomTarget.x));
    desiredTargetY = Math.max(-9, Math.min(15, zoomTarget.y + 0.8));
    desiredZ = 10.8;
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
    desiredTargetY = (minY + maxY) * 0.5 + 0.6 + mobileLift;
    const spreadX = maxX - minX;
    const spreadY = maxY - minY;
    const dist = Math.max(spreadX * 0.88, spreadY * 1.3);
    desiredZ = Math.max(15.5, Math.min(33.5, 14.0 + dist * 0.95 + mobileZoomPad));
  }

  const desiredCamY = desiredTargetY + 1.7;
  const smooth = Math.min(1, dt * 6.5);

  camTarget.x += (desiredX - camTarget.x) * smooth;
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
  camera.lookAt(camTarget.x + shakeX * 0.5, camTarget.y + shakeY * 0.5, 0);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  if (gameState.screen === 'battle' && lastHudCompactMode !== isCompactHUD()) {
    buildDynamicHUD();
    updateHUD();
  }
});

let lastTime = performance.now();

function animate(now) {
  requestAnimationFrame(animate);
  const rawDt = (now - lastTime) / 1000;
  lastTime = now;
  const realDt = Math.min(rawDt, 0.05);

  // Finish Zoom dramatic slow-motion dilation
  let simDt = realDt;
  if (gameState.finishZoomTimer > 0) {
    gameState.finishZoomTimer = Math.max(0, gameState.finishZoomTimer - realDt);
    simDt = realDt * 0.15;
    if (gameState.finishZoomTimer === 0) {
      canvas.classList.remove('finish-zoom-active');
      document.getElementById('finish-zoom-overlay').classList.add('hidden');
    }
  }

  bgRing.rotation.z += simDt * 0.15;

  if (gameState.screen === 'battle') {
    const padHeld = pollGamepad();
    syncPlayerHeldInputs(padHeld);

    if (netManager.isGuest()) {
      netManager.sendGuestInput(getLocalFighter());
      updateDangerEdgeIndicators();
    } else if (!gameState.gameOver) {
      // Feed remote human inputs on Host
      if (netManager.isHost()) {
        for (const f of activeFighters) {
          if (f.slotIndex > 0 && lobbyState.slots[f.slotIndex].type === 'human') {
            netManager.feedRemoteInputToFighter(f);
          }
        }
      }
      // Update CPUs
      for (const ai of cpuControllers) {
        ai.update(simDt, activeFighters, currentStage);
      }
      // Update all active fighters (each handles its own individual hitstop)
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
  renderer.render(scene, camera);
}

// Initialize initial background stage preview & start render loop
window.onload = function () {
  buildStage(lobbyState.stageId);
  requestAnimationFrame(animate);
};
