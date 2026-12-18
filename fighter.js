// =============================================================================
// fighter.js : Babylon.js ハイディテールPBRメカ造形・物理演算・戦闘ステートマシン
// =============================================================================

class Fighter {
  constructor(slotIndex, label, charId, startX, isShowcase = false) {
    this.slotIndex = slotIndex;
    this.id = `p${slotIndex + 1}`;
    this.label = label;
    this.charId = CHARACTERS[charId] ? charId : 'balanced';
    this.charSpec = CHARACTERS[this.charId];
    this.isShowcase = isShowcase;

    const theme = SLOT_THEMES[slotIndex] || SLOT_THEMES[0];
    this.primaryColor = theme.primary;
    this.accentColor = theme.accent;
    this.darkArmorColor = theme.darkArmor || 0x111827;
    this.startX = startX;
    this.zOffset = isShowcase ? 0 : (slotIndex - 1.5) * 0.06;

    const shape = this.charSpec.shape;
    this.radius = shape === 'heavy' ? 0.56 : (shape === 'slim' ? 0.42 : 0.48);
    this.height = shape === 'heavy' ? 1.82 : (shape === 'round' ? 1.52 : 1.65);

    this.disposables = [];
    this.shadowCasters = [];
    this.gyroRings = [];

    this.root = new BABYLON.TransformNode(`fighter_${this.id}_root`, scene);
    this.bodyGroup = new BABYLON.TransformNode(`fighter_${this.id}_body`, scene);
    this.bodyGroup.parent = this.root;

    // -------------------------------------------------------------------------
    // PBR MATERIALS (Metallic Armor + Carbon Joint + ClearCoat + Neon Emissive)
    // -------------------------------------------------------------------------
    const armorMat = new BABYLON.PBRMaterial(`f_${this.id}_armor`, scene);
    armorMat.albedoColor = hexToColor3(this.primaryColor);
    armorMat.metallic = shape === 'heavy' ? 0.88 : 0.72;
    armorMat.roughness = shape === 'heavy' ? 0.28 : 0.22;
    armorMat.clearCoat.isEnabled = true;
    armorMat.clearCoat.intensity = 0.85;
    armorMat.clearCoat.roughness = 0.08;
    if (sharedTextures.carbonBump) {
      armorMat.bumpTexture = sharedTextures.carbonBump;
      armorMat.bumpTexture.level = 0.35;
    }

    const frameMat = new BABYLON.PBRMaterial(`f_${this.id}_frame`, scene);
    frameMat.albedoColor = hexToColor3(this.darkArmorColor);
    frameMat.metallic = 0.82;
    frameMat.roughness = 0.42;
    if (sharedTextures.carbonBump) {
      frameMat.bumpTexture = sharedTextures.carbonBump;
      frameMat.bumpTexture.level = 0.6;
    }

    const accentMat = new BABYLON.PBRMaterial(`f_${this.id}_accent`, scene);
    accentMat.albedoColor = hexToColor3(this.accentColor);
    accentMat.metallic = 0.78;
    accentMat.roughness = 0.18;
    accentMat.clearCoat.isEnabled = true;
    accentMat.clearCoat.intensity = 0.7;

    const glowMat = new BABYLON.PBRMaterial(`f_${this.id}_glow`, scene);
    glowMat.albedoColor = new BABYLON.Color3(1, 1, 1);
    glowMat.emissiveColor = hexToColor3(this.accentColor).scale(1.65);
    glowMat.metallic = 0.1;
    glowMat.roughness = 0.1;

    const visorMat = new BABYLON.PBRMaterial(`f_${this.id}_visor`, scene);
    visorMat.albedoColor = new BABYLON.Color3(0.95, 0.98, 1.0);
    visorMat.emissiveColor = new BABYLON.Color3(0.85, 0.96, 1.0).scale(1.4);
    visorMat.metallic = 0.2;
    visorMat.roughness = 0.05;

    this.disposables.push(armorMat, frameMat, accentMat, glowMat, visorMat);

    const addPart = (mesh, parent, x, y, z, mat, castShadow = true) => {
      mesh.parent = parent;
      mesh.position.set(x, y, z);
      if (mat) mesh.material = mat;
      if (castShadow && shadowGenerator) {
        shadowGenerator.addShadowCaster(mesh);
        this.shadowCasters.push(mesh);
      }
      this.disposables.push(mesh);
      return mesh;
    };

    // -------------------------------------------------------------------------
    // HIGH-DETAIL PROCEDURAL MECHA SILHOUETTES PER CHARACTER TYPE
    // -------------------------------------------------------------------------
    if (shape === 'heavy') {
      // TITAN (AEGIS-HVY): Multi-layered heavy assault mech
      addPart(BABYLON.MeshBuilder.CreateBox('t_pelvis', { width: 0.62, height: 0.24, depth: 0.62 }, scene), this.bodyGroup, 0, 0.42, 0, frameMat);
      addPart(BABYLON.MeshBuilder.CreateBox('t_chest', { width: 0.88, height: 0.66, depth: 0.78 }, scene), this.bodyGroup, 0, 0.82, 0, armorMat);
      addPart(BABYLON.MeshBuilder.CreateBox('t_chestPlate', { width: 0.94, height: 0.34, depth: 0.64 }, scene), this.bodyGroup, 0.04, 0.92, 0, accentMat);
      addPart(BABYLON.MeshBuilder.CreateCylinder('t_reactor', { diameter: 0.26, height: 0.12, tessellation: 16 }, scene), this.bodyGroup, 0.45, 0.86, 0, glowMat, false).rotation.z = Math.PI / 2;

      // Heavy Shoulder Pauldrons + Glowing Vents
      for (const side of [-1, 1]) {
        addPart(BABYLON.MeshBuilder.CreateBox('t_shld', { width: 0.46, height: 0.36, depth: 0.38 }, scene), this.bodyGroup, 0, 1.06, side * 0.52, armorMat);
        addPart(BABYLON.MeshBuilder.CreateBox('t_shldTrim', { width: 0.50, height: 0.08, depth: 0.40 }, scene), this.bodyGroup, 0, 1.22, side * 0.52, glowMat, false);
      }

      // Twin Back Thrusters
      for (const side of [-0.22, 0.22]) {
        const pack = addPart(BABYLON.MeshBuilder.CreateCylinder('t_pack', { diameterTop: 0.20, diameterBottom: 0.28, height: 0.54, tessellation: 10 }, scene), this.bodyGroup, -0.48, 0.86, side, frameMat);
        pack.rotation.z = 0.16;
        addPart(BABYLON.MeshBuilder.CreateSphere('t_thrGlow', { diameter: 0.18, segments: 8 }, scene), this.bodyGroup, -0.53, 0.58, side, glowMat, false);
      }

      // Armored Helmet & Visor
      this.head = addPart(BABYLON.MeshBuilder.CreateBox('t_head', { width: 0.62, height: 0.48, depth: 0.56 }, scene), this.bodyGroup, 0.02, 1.38, 0, armorMat);
      addPart(BABYLON.MeshBuilder.CreateBox('t_crown', { width: 0.56, height: 0.12, depth: 0.20 }, scene), this.bodyGroup, 0, 1.64, 0, accentMat);
      this.visor = addPart(BABYLON.MeshBuilder.CreateBox('t_visor', { width: 0.14, height: 0.14, depth: 0.48 }, scene), this.bodyGroup, 0.29, 1.40, 0, visorMat, false);

    } else if (shape === 'slim') {
      // STRIKER (PHANTOM-X): Aerodynamic cyber-assassin
      addPart(BABYLON.MeshBuilder.CreateCylinder('s_waist', { diameterTop: 0.32, diameterBottom: 0.42, height: 0.34, tessellation: 12 }, scene), this.bodyGroup, 0, 0.48, 0, frameMat);
      addPart(BABYLON.MeshBuilder.CreateCylinder('s_chest', { diameterTop: 0.62, diameterBottom: 0.36, height: 0.48, tessellation: 10 }, scene), this.bodyGroup, 0.02, 0.82, 0, armorMat);
      addPart(BABYLON.MeshBuilder.CreateBox('s_core', { width: 0.18, height: 0.26, depth: 0.16 }, scene), this.bodyGroup, 0.26, 0.86, 0, glowMat, false);

      // Swept Aero Wings on Back
      for (const side of [-1, 1]) {
        const wing = addPart(BABYLON.MeshBuilder.CreateBox('s_wing', { width: 0.62, height: 0.08, depth: 0.16 }, scene), this.bodyGroup, -0.36, 0.96, side * 0.26, accentMat);
        wing.rotation.z = 0.55;
        wing.rotation.y = side * 0.35;
        const edge = addPart(BABYLON.MeshBuilder.CreateBox('s_wingGlow', { width: 0.60, height: 0.03, depth: 0.05 }, scene), this.bodyGroup, -0.38, 0.99, side * 0.28, glowMat, false);
        edge.rotation.z = 0.55;
        edge.rotation.y = side * 0.35;
      }

      // Sleek Helmet + Blade Crest
      this.head = addPart(BABYLON.MeshBuilder.CreateSphere('s_head', { diameter: 0.64, segments: 18 }, scene), this.bodyGroup, 0.02, 1.24, 0, armorMat);
      this.head.scaling.set(1.12, 0.95, 0.88);
      const crest = addPart(BABYLON.MeshBuilder.CreateCylinder('s_crest', { diameterTop: 0.01, diameterBottom: 0.22, height: 0.52, tessellation: 6 }, scene), this.bodyGroup, -0.22, 1.50, 0, glowMat, false);
      crest.rotation.z = 0.68;
      this.visor = addPart(BABYLON.MeshBuilder.CreateBox('s_visor', { width: 0.24, height: 0.11, depth: 0.44 }, scene), this.bodyGroup, 0.24, 1.25, 0, visorMat, false);

    } else if (shape === 'round') {
      // AERO (SERAPH-04): Floating gyro-core celestial frame
      const coreBody = addPart(BABYLON.MeshBuilder.CreateSphere('a_torso', { diameter: 0.86, segments: 22 }, scene), this.bodyGroup, 0, 0.72, 0, armorMat);
      addPart(BABYLON.MeshBuilder.CreateTorus('a_belt', { diameter: 0.88, thickness: 0.09, tessellation: 24 }, scene), this.bodyGroup, 0, 0.72, 0, frameMat);
      addPart(BABYLON.MeshBuilder.CreateSphere('a_heart', { diameter: 0.24, segments: 14 }, scene), this.bodyGroup, 0.38, 0.74, 0, glowMat, false);

      // Dual Rotating Gyro Halos
      const ring1 = addPart(BABYLON.MeshBuilder.CreateTorus('a_gyro1', { diameter: 0.94, thickness: 0.055, tessellation: 28 }, scene), this.bodyGroup, -0.34, 0.94, 0, glowMat, false);
      ring1.rotation.z = Math.PI / 2;
      const ring2 = addPart(BABYLON.MeshBuilder.CreateTorus('a_gyro2', { diameter: 0.64, thickness: 0.04, tessellation: 24 }, scene), this.bodyGroup, -0.34, 0.94, 0, accentMat, false);
      ring2.rotation.x = Math.PI / 2;
      this.gyroRings.push(ring1, ring2);

      // Head + Floating Crown Halo
      this.head = addPart(BABYLON.MeshBuilder.CreateSphere('a_head', { diameter: 0.66, segments: 20 }, scene), this.bodyGroup, 0, 1.24, 0, armorMat);
      addPart(BABYLON.MeshBuilder.CreateTorus('a_halo', { diameter: 0.56, thickness: 0.04, tessellation: 24 }, scene), this.bodyGroup, 0, 1.62, 0, glowMat, false);
      this.visor = addPart(BABYLON.MeshBuilder.CreateBox('a_visor', { width: 0.22, height: 0.14, depth: 0.44 }, scene), this.bodyGroup, 0.24, 1.25, 0, visorMat, false);

    } else {
      // BALANCER (VALKYRIE-01): Heroic Cyber-Knight
      addPart(BABYLON.MeshBuilder.CreateCylinder('b_waist', { diameterTop: 0.46, diameterBottom: 0.54, height: 0.28, tessellation: 14 }, scene), this.bodyGroup, 0, 0.46, 0, frameMat);
      addPart(BABYLON.MeshBuilder.CreateCylinder('b_chest', { diameterTop: 0.70, diameterBottom: 0.48, height: 0.46, tessellation: 12 }, scene), this.bodyGroup, 0, 0.80, 0, armorMat);
      addPart(BABYLON.MeshBuilder.CreateBox('b_sternum', { width: 0.22, height: 0.24, depth: 0.26 }, scene), this.bodyGroup, 0.28, 0.82, 0, glowMat, false);

      // Shoulder Armor Plates
      for (const side of [-1, 1]) {
        const sh = addPart(BABYLON.MeshBuilder.CreateSphere('b_sh', { diameter: 0.30, segments: 12 }, scene), this.bodyGroup, 0, 0.96, side * 0.42, accentMat);
        sh.scaling.set(1.1, 0.85, 0.95);
      }

      // Compact Jet Thruster Pack
      addPart(BABYLON.MeshBuilder.CreateBox('b_pack', { width: 0.28, height: 0.42, depth: 0.40 }, scene), this.bodyGroup, -0.34, 0.80, 0, frameMat);
      addPart(BABYLON.MeshBuilder.CreateBox('b_packGlow', { width: 0.08, height: 0.24, depth: 0.26 }, scene), this.bodyGroup, -0.48, 0.80, 0, glowMat, false);

      // Helmet + Twin Antennae + Glowing Visor
      this.head = addPart(BABYLON.MeshBuilder.CreateSphere('b_head', { diameter: 0.76, segments: 20 }, scene), this.bodyGroup, 0, 1.26, 0, armorMat);
      for (const side of [-1, 1]) {
        const fin = addPart(BABYLON.MeshBuilder.CreateBox('b_fin', { width: 0.22, height: 0.05, depth: 0.05 }, scene), this.bodyGroup, -0.10, 1.54, side * 0.26, glowMat, false);
        fin.rotation.z = 0.5;
      }
      this.visor = addPart(BABYLON.MeshBuilder.CreateBox('b_visor', { width: 0.24, height: 0.15, depth: 0.48 }, scene), this.bodyGroup, 0.28, 1.28, 0, visorMat, false);
    }

    // -------------------------------------------------------------------------
    // ARTICULATED GAUNTLET HANDS & BOOTS
    // -------------------------------------------------------------------------
    const buildHand = (name) => {
      const node = new BABYLON.TransformNode(name, scene);
      node.parent = this.bodyGroup;
      const r = shape === 'heavy' ? 0.24 : (shape === 'slim' ? 0.15 : 0.18);
      addPart(BABYLON.MeshBuilder.CreateSphere(`${name}_fist`, { diameter: r * 2, segments: 14 }, scene), node, 0, 0, 0, accentMat);
      addPart(BABYLON.MeshBuilder.CreateTorus(`${name}_cuff`, { diameter: r * 1.9, thickness: 0.05, tessellation: 14 }, scene), node, -r * 0.55, 0, 0, glowMat, false).rotation.z = Math.PI / 2;
      this.disposables.push(node);
      return node;
    };

    const buildFoot = (name) => {
      const node = new BABYLON.TransformNode(name, scene);
      node.parent = this.bodyGroup;
      const r = shape === 'heavy' ? 0.23 : 0.19;
      const boot = addPart(BABYLON.MeshBuilder.CreateBox(`${name}_boot`, { width: r * 2.4, height: r * 1.2, depth: r * 1.5 }, scene), node, 0.04, 0, 0, frameMat);
      addPart(BABYLON.MeshBuilder.CreateBox(`${name}_sole`, { width: r * 2.5, height: 0.05, depth: r * 1.55 }, scene), node, 0.04, -r * 0.55, 0, glowMat, false);
      this.disposables.push(node);
      return node;
    };

    this.handR = buildHand(`f_${this.id}_handR`);
    this.handL = buildHand(`f_${this.id}_handL`);
    this.footR = buildFoot(`f_${this.id}_footR`);
    this.footL = buildFoot(`f_${this.id}_footL`);

    // -------------------------------------------------------------------------
    // SLOT MARKER, FOOT RING, HEX SHIELD, DIZZY HALO, HITBOX & RESPAWN PLATFORM
    // -------------------------------------------------------------------------
    this.markerMesh = addPart(
      BABYLON.MeshBuilder.CreatePolyhedron(`f_${this.id}_marker`, { type: 1, size: 0.16 }, scene),
      this.root, 0, this.height + 0.50, 0, glowMat, false
    );

    // Subtle ground projection ring for instant readability in 4P chaos
    const footRingMat = new BABYLON.StandardMaterial(`f_${this.id}_footRingMat`, scene);
    footRingMat.emissiveColor = hexToColor3(this.accentColor);
    footRingMat.disableLighting = true;
    footRingMat.alpha = 0.65;
    this.disposables.push(footRingMat);
    this.footRing = addPart(
      BABYLON.MeshBuilder.CreateTorus(`f_${this.id}_footRing`, { diameter: this.radius * 2.1, thickness: 0.04, tessellation: 24 }, scene),
      this.root, 0, 0.04, 0, footRingMat, false
    );

    // Hex-Pattern Energy Guard Shield
    const shieldMat = new BABYLON.PBRMaterial(`f_${this.id}_shieldMat`, scene);
    shieldMat.albedoColor = hexToColor3(this.primaryColor);
    shieldMat.emissiveColor = hexToColor3(this.accentColor).scale(1.1);
    shieldMat.alpha = 0.42;
    shieldMat.metallic = 0.1;
    shieldMat.roughness = 0.1;
    if (sharedTextures.hexGrid) {
      shieldMat.emissiveTexture = sharedTextures.hexGrid;
      shieldMat.opacityTexture = sharedTextures.hexGrid;
    }
    this.disposables.push(shieldMat);
    this.shieldMesh = addPart(
      BABYLON.MeshBuilder.CreateSphere(`f_${this.id}_shield`, { diameter: 2.36, segments: 24 }, scene),
      this.root, 0, 0.85, 0, shieldMat, false
    );
    this.shieldMesh.setEnabled(false);

    // Shield Break Dizzy Ring
    const dizzyMat = new BABYLON.StandardMaterial(`f_${this.id}_dizzyMat`, scene);
    dizzyMat.emissiveColor = hexToColor3(0xfacc15);
    dizzyMat.disableLighting = true;
    this.disposables.push(dizzyMat);
    this.dizzyMesh = addPart(
      BABYLON.MeshBuilder.CreateTorus(`f_${this.id}_dizzy`, { diameter: 0.96, thickness: 0.08, tessellation: 24 }, scene),
      this.root, 0, this.height + 0.22, 0, dizzyMat, false
    );
    this.dizzyMesh.setEnabled(false);

    // Active Attack Energy Sphere (World space)
    const hbMat = new BABYLON.StandardMaterial(`f_${this.id}_hbMat`, scene);
    hbMat.emissiveColor = hexToColor3(0x38bdf8);
    hbMat.disableLighting = true;
    hbMat.alpha = 0.52;
    this.disposables.push(hbMat);
    this.hitboxMat = hbMat;
    this.hitboxMesh = BABYLON.MeshBuilder.CreateSphere(`f_${this.id}_hitbox`, { diameter: 2, segments: 16 }, scene);
    this.hitboxMesh.material = hbMat;
    this.hitboxMesh.setEnabled(false);
    this.disposables.push(this.hitboxMesh);

    // Respawn Hologram Platform (World space)
    const rpMat = new BABYLON.StandardMaterial(`f_${this.id}_rpMat`, scene);
    rpMat.emissiveColor = hexToColor3(this.accentColor);
    rpMat.disableLighting = true;
    rpMat.alpha = 0.65;
    this.disposables.push(rpMat);
    this.respawnPlatMesh = BABYLON.MeshBuilder.CreateBox(`f_${this.id}_rp`, { width: 1.9, height: 0.12, depth: 1.9 }, scene);
    this.respawnPlatMesh.material = rpMat;
    this.respawnPlatMesh.setEnabled(false);
    this.disposables.push(this.respawnPlatMesh);

    this.input = {
      left: false, right: false, up: false, down: false, shield: false,
      jumpPressed: false, downPressed: false, attackPressed: false,
      specialPressed: false, grabPressed: false, smashDir: null
    };

    this.eliminated = false;
    this.resetMatch();
  }

  dispose() {
    if (shadowGenerator) {
      for (const m of this.shadowCasters) {
        try { shadowGenerator.removeShadowCaster(m); } catch (e) {}
      }
    }
    this.shadowCasters = [];
    for (const item of this.disposables) {
      try { item.dispose(); } catch (e) {}
    }
    this.disposables = [];
    try { this.bodyGroup.dispose(); } catch (e) {}
    try { this.root.dispose(); } catch (e) {}
  }

  resetMatch() {
    this.stocks = 3;
    this.eliminated = false;
    this.root.setEnabled(true);
    this.spawn(this.startX, this.isShowcase ? 0.0 : 2.2, false);
  }

  eliminate() {
    this.eliminated = true;
    this.stocks = 0;
    this.root.setEnabled(false);
    this.hitboxMesh.setEnabled(false);
    this.respawnPlatMesh.setEnabled(false);
    this.shieldMesh.setEnabled(false);
    this.dizzyMesh.setEnabled(false);
    if (this.grabTarget) {
      this.grabTarget.grabbedBy = null;
      if (this.grabTarget.state === 'grabbed') this.grabTarget.state = 'normal';
      this.grabTarget = null;
    }
    this.grabbedBy = null;
    this.state = 'eliminated';
  }

  spawn(x, y, withRespawnPlatform = true) {
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.facing = x <= 0 ? 1 : -1;
    this.damage = 0;
    this.grounded = this.isShowcase;
    this.jumpsLeft = this.charSpec.maxJumps;
    this.fastFalling = false;
    this.dropThroughTimer = 0;

    this.isDashing = false;
    this.jumpSquatFrames = 0;
    this.downBufferFrames = 0;

    this.shieldMax = 100;
    this.shieldHP = 100;
    this.shieldStunFrames = 0;
    this.dizzyTimer = 0;
    this.shieldMesh.setEnabled(false);
    this.dizzyMesh.setEnabled(false);

    this.grabTimer = 0;
    this.grabbedBy = null;
    this.grabTarget = null;
    this.grabCooldown = 0;
    this.throwAnimTimer = 0;
    this.pendingThrowDir = null;
    this.regrabInvulnTimer = 0;
    this.canGetLedgeInvuln = true;
    this.ledgeInvulnCooldown = 0;
    this.wasInDanger = false;
    this.finishZoomUsed = false;

    this.state = withRespawnPlatform ? 'respawn' : 'normal';
    this.respawnTimer = withRespawnPlatform ? 2.4 : 0;
    this.invulnTimer = withRespawnPlatform ? 3.2 : 0;

    this.attackType = null;
    this.attackFrame = 0;
    this.attackHitTargets = new Set();
    this.projectileSpawned = false;
    this.hitboxMesh.setEnabled(false);

    this.hitstunFrames = 0;
    this.hitstopFrames = 0;
    this.hitstopShake = 0;
    this.ledgeSide = 0;
    this.ledgeCooldown = 0;
    this.animTime = Math.random() * 6.0;
    this.smokeTimer = 0;

    this.respawnPlatMesh.setEnabled(withRespawnPlatform);
    if (withRespawnPlatform) {
      this.respawnPlatMesh.position.set(x, y - 0.08, 0);
    }
    this.syncTransform();
  }

  getShieldScale() {
    const ratio = Math.max(0, this.shieldHP / this.shieldMax);
    return 0.28 + ratio * 0.72;
  }

  getShieldWorldRadius() {
    return 1.18 * this.getShieldScale();
  }

  onShieldHit(dmg, pushDir, attacker = null) {
    this.shieldHP -= dmg * 1.45;
    this.shieldStunFrames = 6;
    this.vx = pushDir * 3.8;
    this.canGetLedgeInvuln = true;
    this.ledgeInvulnCooldown = 0;
    emitSound('shieldBlock');

    const blockFrames = Math.max(3, Math.min(9, Math.floor(3 + dmg * 0.25)));
    this.hitstopFrames = blockFrames;
    this.hitstopShake = 0.06;
    if (attacker && !attacker.eliminated) {
      attacker.hitstopFrames = Math.max(attacker.hitstopFrames, blockFrames);
    }

    if (this.shieldHP <= 0) {
      this.triggerShieldBreak();
    }
  }

  triggerShieldBreak() {
    this.shieldHP = 0;
    this.hitstopFrames = 0;
    this.hitstopShake = 0;
    this.shieldMesh.setEnabled(false);
    this.state = 'dizzy';
    this.dizzyTimer = 3.2;
    this.vy = 16.5;
    this.vx = 0;
    this.grounded = false;
    this.isDashing = false;
    this.canGetLedgeInvuln = true;
    this.ledgeInvulnCooldown = 0;
    emitSound('shieldBreak');
    emitVFX('burst', this.x, this.y + 0.9, 0x38bdf8, 22, 1.6);
    emitVFX('speedlines', this.x, this.y, 0x38bdf8, 1, 1.0);
    gameState.shakeIntensity = 0.65;
    triggerHudShake(this.slotIndex);
  }

  startAttack(type) {
    if (this.state === 'respawn') {
      this.exitRespawnPlatform();
    }
    if (this.state !== 'normal' && this.state !== 'shield') return;

    this.shieldMesh.setEnabled(false);
    this.jumpSquatFrames = 0;
    this.downBufferFrames = 0;
    this.state = 'attack';
    this.attackType = type;
    this.attackFrame = 0;
    this.attackHitTargets = new Set();
    this.projectileSpawned = false;

    const data = ATTACK_DATA[type];
    if (type === 'upB') {
      emitSound('upSpecial');
      this.grounded = false;
      this.fastFalling = false;
      this.vy = this.charSpec.upBForce;
      const steer = (this.input.right ? 1 : 0) - (this.input.left ? 1 : 0);
      if (steer !== 0) {
        this.facing = steer;
        this.vx = steer * (this.charSpec.airSpeed * 0.9);
      } else {
        this.vx = this.facing * 3.6;
      }
      emitVFX('ring', this.x, this.y + 0.3, 0x34d399);
    } else if (type === 'grab') {
      emitSound('grab');
    } else if (type === 'neutralB') {
      emitSound('swing', false);
    } else {
      emitSound('swing', data.heavy);
      if (data.heavy) {
        emitVFX('ring', this.x, this.y + 0.6, 0xf97316);
      }
    }
  }

  exitRespawnPlatform() {
    if (this.state === 'respawn') {
      this.state = 'normal';
      this.respawnPlatMesh.setEnabled(false);
      this.invulnTimer = Math.min(this.invulnTimer, 1.0);
    }
  }

  grabLedge(ledge) {
    this.state = 'ledge';
    this.ledgeSide = ledge.side;
    this.x = ledge.grabX;
    this.y = ledge.grabY;
    this.vx = 0;
    this.vy = 0;
    this.facing = -ledge.side;
    this.jumpsLeft = this.charSpec.maxJumps;
    this.fastFalling = false;
    this.isDashing = false;
    if (this.canGetLedgeInvuln && this.ledgeInvulnCooldown <= 0) {
      this.invulnTimer = 1.25;
      this.canGetLedgeInvuln = false;
      this.ledgeInvulnCooldown = 2.0;
    } else {
      this.invulnTimer = 0;
    }
    this.attackType = null;
    this.hitboxMesh.setEnabled(false);
    this.shieldMesh.setEnabled(false);
    emitSound('ledgeGrab');
    emitVFX('ring', ledge.x, ledge.y, 0xfacc15);
  }

  receiveHit(dmg, baseKB, kbGrowth, angleDeg, dirX, hitX, hitY, isHeavy = false, attacker = null, isProjectile = false, isMeteor = false) {
    if (this.state === 'grabbing') {
      if (this.grabTarget) {
        this.grabTarget.grabbedBy = null;
        if (this.grabTarget.state === 'grabbed') this.grabTarget.state = 'normal';
        this.grabTarget = null;
      }
      this.throwAnimTimer = 0;
      this.pendingThrowDir = null;
      this.state = 'normal';
    }
    if (this.state === 'grabbed') {
      if (this.grabbedBy && this.grabbedBy.grabTarget === this) {
        this.grabbedBy.grabTarget = null;
        this.grabbedBy.throwAnimTimer = 0;
        this.grabbedBy.pendingThrowDir = null;
        if (this.grabbedBy.state === 'grabbing') this.grabbedBy.state = 'normal';
      }
      this.grabbedBy = null;
    }

    this.damage = Math.min(999, this.damage + dmg);
    const weightFactor = 1 / this.charSpec.weight;
    const kbMagnitude = (baseKB + this.damage * kbGrowth) * weightFactor;
    const rad = (angleDeg * Math.PI) / 180;

    this.vx = Math.cos(rad) * kbMagnitude * dirX;
    this.vy = Math.sin(rad) * kbMagnitude;
    this.grounded = false;
    this.fastFalling = false;
    this.isDashing = false;
    this.jumpSquatFrames = 0;
    this.downBufferFrames = 0;
    this.shieldMesh.setEnabled(false);
    this.dizzyMesh.setEnabled(false);
    this.state = 'hitstun';
    this.attackType = null;
    this.hitboxMesh.setEnabled(false);
    this.canGetLedgeInvuln = true;
    this.ledgeInvulnCooldown = 0;
    this.finishZoomUsed = false;
    this.regrabInvulnTimer = Math.max(this.regrabInvulnTimer, 0.55);
    this.hitstunFrames = Math.min(48, Math.floor((isProjectile ? 7 : 10) + kbMagnitude * 0.92));

    const isBigHit = isHeavy || this.damage >= 95;
    const stopFrames = isProjectile
      ? 2
      : Math.max(3, Math.min(14, Math.floor(3 + dmg * 0.45 + (isHeavy ? 3 : 0))));
    this.hitstopFrames = stopFrames;
    this.hitstopShake = isBigHit ? 0.16 : (isProjectile ? 0.05 : 0.10);

    if (!isProjectile && attacker && !attacker.eliminated) {
      attacker.hitstopFrames = Math.max(attacker.hitstopFrames, stopFrames);
    }
    gameState.shakeIntensity = Math.max(gameState.shakeIntensity, isBigHit ? 0.58 : (isProjectile ? 0.12 : 0.25));
    if (isBigHit && typeof triggerChromaticPulse === 'function') {
      triggerChromaticPulse(18);
    }

    const midX = (hitX + this.x) * 0.5;
    const midY = (hitY + this.y + 0.8) * 0.5;
    emitVFX('burst', midX, midY, isBigHit ? 0xf97316 : 0xfef08a, isBigHit ? 22 : 12, isBigHit ? 1.5 : 1.0);

    if (isHeavy || isMeteor) {
      emitVFX('speedlines', midX, midY, isMeteor ? 0xf43f5e : 0xf97316, 1, 1.0);
    }

    emitSound('hit', isHeavy, this.damage);
    triggerHudShake(this.slotIndex);

    if (typeof checkAndTriggerFinishZoom === 'function') {
      checkAndTriggerFinishZoom(this, attacker);
    }
  }

  beginThrow(throwDir) {
    if (this.throwAnimTimer > 0) return;
    this.pendingThrowDir = throwDir;
    this.throwAnimTimer = 0.14;
    if (throwDir === 'back') this.facing = -this.facing;
    emitSound('swing', false);
  }

  executeThrowRelease(target, throwDir) {
    let angleDeg = 38;
    let dirX = this.facing;
    let dmg = 8 * this.charSpec.dmgMult;
    let baseKB = 8.5 * this.charSpec.kbMult;
    let kbGrowth = 0.125;

    if (throwDir === 'back') {
      angleDeg = 42;
      dmg = 10 * this.charSpec.dmgMult;
      baseKB = 9.4 * this.charSpec.kbMult;
      kbGrowth = 0.135;
    } else if (throwDir === 'up') {
      angleDeg = 86;
      baseKB = 8.8 * this.charSpec.kbMult;
      kbGrowth = 0.13;
    } else if (throwDir === 'down') {
      angleDeg = 62;
      dmg = 9 * this.charSpec.dmgMult;
      baseKB = 7.6 * this.charSpec.kbMult;
      kbGrowth = 0.11;
    }

    this.state = 'normal';
    this.grabTarget = null;
    this.throwAnimTimer = 0;
    this.pendingThrowDir = null;
    this.grabCooldown = 0.78;
    target.grabbedBy = null;
    target.receiveHit(dmg, baseKB, kbGrowth, angleDeg, dirX, target.x, target.y + 0.8, true, this, false, false);
    target.regrabInvulnTimer = 0.85;
  }

  update(dt, allFighters, stage) {
    if (this.eliminated) return;

    const frameScale = dt * 60;
    this.animTime += dt;

    // INDIVIDUAL HITSTOP + SDI
    if (this.hitstopFrames > 0) {
      this.hitstopFrames = Math.max(0, this.hitstopFrames - frameScale);
      if (this.hitstopFrames === 0) {
        this.hitstopShake = 0;
      } else if (this.state === 'hitstun') {
        const sdiX = (this.input.right ? 1 : 0) - (this.input.left ? 1 : 0);
        const sdiY = (this.input.up ? 1 : 0) - (this.input.down ? 1 : 0);
        if (sdiX !== 0 || sdiY !== 0) {
          this.x += sdiX * 0.75 * dt;
          const nextY = this.y + sdiY * 0.75 * dt;
          if (!(this.y >= stage.main.top && nextY < stage.main.top &&
                this.x + this.radius * 0.65 >= stage.main.left &&
                this.x - this.radius * 0.65 <= stage.main.right)) {
            this.y = nextY;
          }
        }
      }
      this.clearPressedInputs();
      this.animate(dt);
      this.syncTransform();
      return;
    }

    if (this.invulnTimer > 0) {
      this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    } else if (this.ledgeInvulnCooldown > 0) {
      this.ledgeInvulnCooldown = Math.max(0, this.ledgeInvulnCooldown - dt);
    }
    if (this.ledgeCooldown > 0) this.ledgeCooldown = Math.max(0, this.ledgeCooldown - dt);
    if (this.dropThroughTimer > 0) this.dropThroughTimer = Math.max(0, this.dropThroughTimer - dt);
    if (this.grabCooldown > 0) this.grabCooldown = Math.max(0, this.grabCooldown - dt);
    if (this.regrabInvulnTimer > 0) this.regrabInvulnTimer = Math.max(0, this.regrabInvulnTimer - dt);

    if (this.state !== 'shield' && this.state !== 'dizzy') {
      this.shieldHP = Math.min(this.shieldMax, this.shieldHP + 11.5 * dt);
    }

    // RESPAWN PLATFORM
    if (this.state === 'respawn') {
      this.respawnTimer -= dt;
      this.vx = 0;
      this.vy = 0;
      this.grounded = true;
      this.jumpsLeft = this.charSpec.maxJumps;
      const anyAction =
        this.input.left || this.input.right || this.input.down || this.input.shield ||
        this.input.jumpPressed || this.input.attackPressed || this.input.specialPressed || this.input.grabPressed;
      if (anyAction || this.respawnTimer <= 0) {
        this.exitRespawnPlatform();
      } else {
        this.clearPressedInputs();
        this.animate(dt);
        this.syncTransform();
        return;
      }
    }

    // GRABBED
    if (this.state === 'grabbed') {
      if (!this.grabbedBy || this.grabbedBy.eliminated || this.grabbedBy.state !== 'grabbing') {
        this.state = 'normal';
        this.grabbedBy = null;
      } else {
        this.x = this.grabbedBy.x + this.grabbedBy.facing * 0.92;
        this.y = this.grabbedBy.y + 0.15;
        this.vx = 0;
        this.vy = 0;
        this.facing = -this.grabbedBy.facing;
      }
      this.clearPressedInputs();
      this.animate(dt);
      this.syncTransform();
      return;
    }

    // GRABBING
    if (this.state === 'grabbing') {
      this.vx = 0;
      this.vy = 0;
      const target = this.grabTarget;

      if (!target || target.eliminated || target.state !== 'grabbed' || target.grabbedBy !== this) {
        this.state = 'normal';
        this.grabTarget = null;
        this.throwAnimTimer = 0;
        this.pendingThrowDir = null;
      } else if (this.throwAnimTimer > 0) {
        this.throwAnimTimer -= dt;
        if (this.throwAnimTimer <= 0) {
          this.executeThrowRelease(target, this.pendingThrowDir || 'forward');
        }
      } else {
        this.grabTimer -= dt;
        if (this.grabTimer <= 0) {
          this.state = 'normal';
          this.grabCooldown = 0.55;
          this.grabTarget = null;
          target.state = 'normal';
          target.grabbedBy = null;
          target.regrabInvulnTimer = 0.65;
          target.vx = -this.facing * 4.5;
          target.vy = 4.0;
        } else {
          const forwardPressed = (this.facing === 1 && this.input.right) || (this.facing === -1 && this.input.left);
          const backPressed = (this.facing === 1 && this.input.left) || (this.facing === -1 && this.input.right);

          if (this.input.up) this.beginThrow('up');
          else if (this.input.down) this.beginThrow('down');
          else if (backPressed) this.beginThrow('back');
          else if (forwardPressed || this.input.attackPressed || this.input.specialPressed) this.beginThrow('forward');
        }
      }

      this.clearPressedInputs();
      this.animate(dt);
      this.syncTransform();
      return;
    }

    // LEDGE HANGING
    if (this.state === 'ledge') {
      this.vx = 0;
      this.vy = 0;
      const towardStage = (this.ledgeSide === -1 && this.input.right) || (this.ledgeSide === 1 && this.input.left);
      const getupX = this.ledgeSide === -1 ? (stage.main.left + 0.9) : (stage.main.right - 0.9);

      if (this.input.jumpPressed) {
        this.state = 'normal';
        this.ledgeCooldown = 0.45;
        this.vy = this.charSpec.jumpForce;
        this.vx = -this.ledgeSide * 4.5;
        this.jumpsLeft = Math.max(1, this.charSpec.maxJumps - 1);
        emitSound('jump', false);
        emitVFX('ring', this.x, this.y, 0x38bdf8);
      } else if (this.input.attackPressed || this.input.specialPressed) {
        this.x = getupX;
        this.y = stage.main.top;
        this.grounded = true;
        this.ledgeCooldown = 0.5;
        this.invulnTimer = Math.max(this.invulnTimer, 0.35);
        this.state = 'normal';
        this.startAttack('forward');
      } else if (towardStage) {
        this.state = 'normal';
        this.ledgeCooldown = 0.45;
        this.x = getupX;
        this.y = stage.main.top;
        this.grounded = true;
        this.vx = -this.ledgeSide * 3.0;
      } else if (this.input.down) {
        this.state = 'normal';
        this.ledgeCooldown = 0.55;
        this.vy = -4.0;
      }

      this.clearPressedInputs();
      this.animate(dt);
      this.syncTransform();
      return;
    }

    // SHIELD / GUARD
    if (this.state === 'shield') {
      this.vx *= Math.pow(0.75, frameScale);
      this.shieldMesh.setEnabled(true);

      if (this.shieldStunFrames > 0) {
        this.shieldStunFrames -= frameScale;
      } else {
        this.shieldHP -= 15.5 * dt;
        if (this.shieldHP <= 0) {
          this.triggerShieldBreak();
          this.clearPressedInputs();
          this.animate(dt);
          this.syncTransform();
          return;
        }

        if (this.input.attackPressed || this.input.grabPressed) {
          if (this.grabCooldown <= 0) {
            this.startAttack('grab');
            this.clearPressedInputs();
            this.animate(dt);
            this.syncTransform();
            return;
          }
        }

        if (this.input.specialPressed && this.input.up) {
          this.startAttack('upB');
          this.clearPressedInputs();
          this.animate(dt);
          this.syncTransform();
          return;
        }

        if (this.input.jumpPressed) {
          this.shieldMesh.setEnabled(false);
          this.state = 'normal';
          this.vy = this.charSpec.jumpForce;
          this.grounded = false;
          this.jumpsLeft = Math.max(1, this.charSpec.maxJumps - 1);
          emitSound('jump', false);
          emitVFX('ring', this.x, this.y, 0x38bdf8);
          this.clearPressedInputs();
          this.animate(dt);
          this.syncTransform();
          return;
        }

        if (!this.input.shield || !this.grounded) {
          this.shieldMesh.setEnabled(false);
          this.state = 'normal';
        }
      }

      const sc = this.getShieldScale();
      this.shieldMesh.scaling.setAll(sc);

      this.clearPressedInputs();
      this.animate(dt);
      this.syncTransform();
      return;
    }

    // DIZZY
    if (this.state === 'dizzy') {
      this.dizzyMesh.setEnabled(this.grounded);
      if (this.grounded) {
        this.vx *= Math.pow(0.75, frameScale);
        this.dizzyTimer -= dt;
        if (this.dizzyTimer <= 0) {
          this.dizzyMesh.setEnabled(false);
          this.shieldHP = 65;
          this.state = 'normal';
        }
      }
    }

    // HITSTUN
    if (this.state === 'hitstun') {
      this.hitstunFrames -= frameScale;
      const speed = Math.hypot(this.vx, this.vy);
      if (speed > 8.5) {
        this.smokeTimer -= dt;
        if (this.smokeTimer <= 0) {
          this.smokeTimer = 0.032;
          spawnSmokeTrail(this.x, this.y + 0.8, this.damage >= 90);
          if (this.damage >= 100 && typeof spawnNeonTrail === 'function') {
            spawnNeonTrail(this.x, this.y + 0.8, this.accentColor);
          }
        }
      }
      const moveDir = (this.input.right ? 1 : 0) - (this.input.left ? 1 : 0);
      this.vx += moveDir * 8.0 * dt;

      if (this.hitstunFrames <= 0) {
        this.state = 'normal';
      }
    }

    // NORMAL / HELPLESS / ATTACK
    const moveDir = (this.input.right ? 1 : 0) - (this.input.left ? 1 : 0);

    if (this.state === 'normal') {
      if (this.grounded && this.input.shield && this.shieldHP > 8) {
        this.state = 'shield';
        this.isDashing = false;
        this.jumpSquatFrames = 0;
        this.downBufferFrames = 0;
        this.shieldMesh.setEnabled(true);
        this.clearPressedInputs();
        this.animate(dt);
        this.syncTransform();
        return;
      }

      if (this.grounded && this.grabCooldown <= 0 && (this.input.grabPressed || (this.input.shield && this.input.attackPressed))) {
        this.startAttack('grab');
        this.clearPressedInputs();
        this.animate(dt);
        this.syncTransform();
        return;
      }

      if (this.grounded) {
        if (moveDir === 0) this.isDashing = false;
        else if (this.facing !== moveDir) this.facing = moveDir;
      }

      if (this.input.smashDir && this.input.attackPressed) {
        if (this.input.smashDir === 'left' || this.input.smashDir === 'right') {
          this.facing = this.input.smashDir === 'right' ? 1 : -1;
          this.startAttack('fsmash');
        } else if (this.input.smashDir === 'up') this.startAttack('usmash');
        else if (this.input.smashDir === 'down') this.startAttack('dsmash');
      }

      if (this.state === 'normal' && this.input.specialPressed) {
        if (this.input.up) this.startAttack('upB');
        else this.startAttack('neutralB');
      }

      if (this.state === 'normal' && this.input.attackPressed) {
        if (this.grounded || this.jumpSquatFrames > 0) {
          if (this.input.up) this.startAttack('up');
          else if (this.input.down) this.startAttack('down');
          else this.startAttack('forward');
        } else {
          if (this.input.up) this.startAttack('uair');
          else if (this.input.down) this.startAttack('dair');
          else this.startAttack('fair');
        }
      }

      if (this.state === 'normal' && this.input.jumpPressed && this.jumpsLeft > 0) {
        if (this.grounded) {
          this.jumpSquatFrames = 5;
        } else {
          this.vy = this.charSpec.doubleJumpForce;
          if (moveDir !== 0) {
            this.vx = moveDir * this.charSpec.airSpeed;
            this.facing = moveDir;
          }
          this.fastFalling = false;
          this.jumpsLeft--;
          emitSound('jump', true);
          emitVFX('ring', this.x, this.y, 0xa855f7);
        }
      }

      if (this.state === 'normal' && this.jumpSquatFrames > 0) {
        this.jumpSquatFrames -= frameScale;
        if (this.jumpSquatFrames <= 0) {
          this.jumpSquatFrames = 0;
          this.vy = this.charSpec.jumpForce;
          if (moveDir !== 0) {
            this.vx = moveDir * (this.isDashing ? this.charSpec.dashSpeed * 0.92 : this.charSpec.airSpeed);
            this.facing = moveDir;
          }
          this.grounded = false;
          this.fastFalling = false;
          this.jumpsLeft = Math.max(0, this.jumpsLeft - 1);
          emitSound('jump', false);
          emitVFX('ring', this.x, this.y, 0x38bdf8);
        }
      }

      if (this.state === 'normal' && this.grounded && this.input.downPressed && this.y > stage.main.top + 0.1) {
        this.downBufferFrames = 4;
      }

      if (this.state === 'normal' && this.downBufferFrames > 0) {
        this.downBufferFrames -= frameScale;
        if (this.downBufferFrames <= 0) {
          this.downBufferFrames = 0;
          if (this.grounded && this.input.down && this.y > stage.main.top + 0.1) {
            this.grounded = false;
            this.dropThroughTimer = 0.24;
            this.y -= 0.08;
            this.vy = -3.8;
          }
        }
      }

      if (this.state === 'normal' && !this.grounded && this.input.down && this.vy < 0 && !this.fastFalling) {
        this.fastFalling = true;
        this.vy = Math.min(this.vy, -16.0);
      }
    }

    // HORIZONTAL PHYSICS
    if (this.state === 'normal' || this.state === 'helpless' || (this.state === 'attack' && !this.grounded)) {
      const maxSpeed = this.grounded
        ? (this.isDashing ? this.charSpec.dashSpeed : this.charSpec.walkSpeed)
        : this.charSpec.airSpeed;
      const accel = this.grounded ? (this.isDashing ? 86.0 : 54.0) : 36.0;

      if (moveDir !== 0) {
        this.vx += moveDir * accel * dt;
        if (Math.abs(this.vx) > maxSpeed) this.vx = Math.sign(this.vx) * maxSpeed;
        if (this.grounded && this.isDashing && Math.random() < 0.28) {
          spawnSmokeTrail(this.x - this.facing * 0.3, this.y + 0.1, false);
        }
      } else if (this.grounded) {
        const friction = 60.0 * dt;
        if (Math.abs(this.vx) <= friction) this.vx = 0;
        else this.vx -= Math.sign(this.vx) * friction;
      } else {
        this.vx *= Math.pow(0.86, frameScale);
      }
    } else if (this.state === 'attack' && this.grounded) {
      this.vx *= Math.pow(0.72, frameScale);
    }

    const prevY = this.y;
    const prevX = this.x;

    if (!this.grounded) {
      const gravity = this.fastFalling ? (this.charSpec.gravity * 1.42) : this.charSpec.gravity;
      this.vy -= gravity * dt;
      const maxFall = this.fastFalling ? -21.0 : -15.5;
      if (this.vy < maxFall) this.vy = maxFall;
    }

    if (this.state === 'hitstun') {
      this.vx *= Math.pow(0.965, frameScale);
      this.vy *= Math.pow(0.975, frameScale);
    }

    this.x += this.vx * dt;
    this.y += this.vy * dt;

    // STAGE COLLISION
    this.grounded = false;

    if (
      this.vy <= 0 &&
      prevY >= stage.main.top - 0.05 &&
      this.y <= stage.main.top &&
      this.x + this.radius * 0.65 >= stage.main.left &&
      this.x - this.radius * 0.65 <= stage.main.right
    ) {
      this.y = stage.main.top;
      this.vy = 0;
      this.grounded = true;
      if (this.x >= stage.main.left + 0.6 && this.x <= stage.main.right - 0.6) {
        this.canGetLedgeInvuln = true;
      }
      this.jumpsLeft = this.charSpec.maxJumps;
      this.fastFalling = false;
      if (this.state === 'helpless') this.state = 'normal';
    }

    if (this.y + this.height > stage.main.bottom && this.y < stage.main.top - 0.08) {
      if (prevX + this.radius <= stage.main.left + 0.1 && this.x + this.radius > stage.main.left) {
        this.x = stage.main.left - this.radius;
        if (this.vx > 0) this.vx = 0;
      }
      if (prevX - this.radius >= stage.main.right - 0.1 && this.x - this.radius < stage.main.right) {
        this.x = stage.main.right + this.radius;
        if (this.vx < 0) this.vx = 0;
      }
    }
    if (
      this.vy > 0 &&
      prevY + this.height <= stage.main.bottom + 0.1 &&
      this.y + this.height >= stage.main.bottom &&
      this.x + this.radius * 0.6 >= stage.main.left &&
      this.x - this.radius * 0.6 <= stage.main.right
    ) {
      this.y = stage.main.bottom - this.height;
      this.vy = -1.5;
    }

    const allowPassLanding =
      !this.grounded &&
      this.vy <= 0 &&
      this.dropThroughTimer <= 0 &&
      (!this.input.down || this.state === 'dizzy' || this.state === 'hitstun');

    if (allowPassLanding) {
      for (const plat of stage.passThrough) {
        if (
          prevY >= plat.y - 0.06 &&
          this.y <= plat.y &&
          this.x + this.radius * 0.55 >= plat.left &&
          this.x - this.radius * 0.55 <= plat.right
        ) {
          this.y = plat.y;
          this.vy = 0;
          this.grounded = true;
          this.canGetLedgeInvuln = true;
          this.jumpsLeft = this.charSpec.maxJumps;
          this.fastFalling = false;
          if (this.state === 'helpless') this.state = 'normal';
          break;
        }
      }
    }

    const canGrabLedge =
      !this.grounded &&
      this.ledgeCooldown <= 0 &&
      this.state !== 'hitstun' &&
      this.state !== 'dizzy' &&
      !this.input.down &&
      (this.vy <= 1.5 || (this.state === 'attack' && this.attackType === 'upB' && this.attackFrame > 6));

    if (canGrabLedge) {
      for (const ledge of stage.ledges) {
        const dx = Math.abs(this.x - ledge.grabX);
        const dy = Math.abs((this.y + 1.1) - ledge.y);
        if (dx < 0.9 && dy < 1.0) {
          this.grabLedge(ledge);
          break;
        }
      }
    }

    // ACTIVE HITBOX DETECTION
    this.hitboxMesh.setEnabled(false);
    if (this.state === 'attack' && this.attackType) {
      const atk = ATTACK_DATA[this.attackType];
      const speedBonus = this.charSpec.id === 'speed' ? 1.12 : 1.0;
      this.attackFrame += frameScale * speedBonus;
      const totalFrames = atk.startup + atk.active + atk.recovery;

      if (this.attackType === 'neutralB' && this.attackFrame >= atk.startup && !this.projectileSpawned) {
        this.projectileSpawned = true;
        const ownActiveShots = projectiles.filter((p) => p.owner === this).length;
        if (ownActiveShots < (this.charSpec.maxProjectiles || 1)) {
          emitSound('specialShot');
          spawnProjectile(this);
        } else {
          emitSound('swing', false);
          emitVFX('ring', this.x + this.facing * 0.6, this.y + 0.85, 0x94a3b8);
        }
      }

      if (atk.radius > 0 && this.attackFrame >= atk.startup && this.attackFrame < atk.startup + atk.active) {
        const sizeScale = this.charSpec.shape === 'heavy' ? 1.12 : 1.0;
        const rad = atk.radius * sizeScale;
        const hx = this.x + atk.offsetX * this.facing;
        const hy = this.y + atk.offsetY;

        this.hitboxMesh.setEnabled(true);
        this.hitboxMesh.position.set(hx, hy, 0.15);
        this.hitboxMesh.scaling.setAll(rad);
        this.hitboxMat.emissiveColor = hexToColor3(atk.color);

        for (const opponent of allFighters) {
          if (opponent === this || opponent.eliminated) continue;
          if (this.attackHitTargets.has(opponent.slotIndex)) continue;
          if (opponent.invulnTimer > 0 || opponent.state === 'respawn' || opponent.state === 'grabbed') continue;

          if (this.attackType === 'grab') {
            if (opponent.regrabInvulnTimer > 0 || opponent.state === 'hitstun') continue;
            const oppCenterX = opponent.x;
            const oppCenterY = opponent.y + opponent.height * 0.5;
            const dist = Math.hypot(hx - oppCenterX, hy - oppCenterY);
            if (dist <= rad + opponent.radius * 1.15) {
              this.attackHitTargets.add(opponent.slotIndex);
              this.hitboxMesh.setEnabled(false);
              this.state = 'grabbing';
              this.grabTarget = opponent;
              this.throwAnimTimer = 0;
              this.pendingThrowDir = null;
              this.attackType = null;
              this.grabTimer = Math.max(0.75, 1.35 - opponent.damage * 0.004);
              opponent.state = 'grabbed';
              opponent.grabbedBy = this;
              opponent.shieldMesh.setEnabled(false);
              opponent.dizzyMesh.setEnabled(false);
              opponent.attackType = null;
              opponent.hitboxMesh.setEnabled(false);
              emitSound('grab');
              emitVFX('burst', oppCenterX, oppCenterY, 0xc084fc, 10, 0.9);
              break;
            }
          } else if (opponent.state === 'shield') {
            const shieldCenterY = opponent.y + 0.85;
            const shieldRadius = opponent.getShieldWorldRadius();
            const dist = Math.hypot(hx - opponent.x, hy - shieldCenterY);
            if (dist <= rad + shieldRadius) {
              this.attackHitTargets.add(opponent.slotIndex);
              const dirX = this.attackType === 'dsmash'
                ? (opponent.x >= this.x ? 1 : -1)
                : this.facing;
              opponent.onShieldHit(atk.damage * this.charSpec.dmgMult, dirX, this);
              this.vx = -dirX * 2.8;
              emitVFX('burst', (hx + opponent.x) * 0.5, (hy + shieldCenterY) * 0.5, 0x38bdf8, 12, 0.95);
            }
          } else {
            const oppCenterX = opponent.x;
            const oppCenterY = opponent.y + opponent.height * 0.5;
            const dist = Math.hypot(hx - oppCenterX, hy - oppCenterY);
            if (dist <= rad + opponent.radius * 1.15) {
              this.attackHitTargets.add(opponent.slotIndex);
              const dirX = this.attackType === 'dsmash'
                ? (opponent.x >= this.x ? 1 : -1)
                : this.facing;
              opponent.receiveHit(
                atk.damage * this.charSpec.dmgMult,
                atk.baseKB * this.charSpec.kbMult,
                atk.kbGrowth * this.charSpec.kbMult,
                atk.angleDeg,
                dirX,
                hx,
                hy,
                atk.heavy,
                this,
                false,
                this.attackType === 'dair'
              );
            }
          }
        }
      }

      if (this.state === 'attack' && this.attackFrame >= totalFrames) {
        const endedType = this.attackType;
        this.attackType = null;
        this.hitboxMesh.setEnabled(false);
        if (endedType === 'grab') this.grabCooldown = 0.35;
        if (endedType === 'upB' && !this.grounded) this.state = 'helpless';
        else this.state = 'normal';
      }
    }

    this.clearPressedInputs();
    this.animate(dt);
    this.syncTransform();
  }

  clearPressedInputs() {
    this.input.jumpPressed = false;
    this.input.downPressed = false;
    this.input.attackPressed = false;
    this.input.specialPressed = false;
    this.input.grabPressed = false;
    this.input.smashDir = null;
  }

  animate(dt) {
    if (this.eliminated) return;

    this.markerMesh.rotation.y += dt * 3.0;
    this.markerMesh.position.y = this.height + 0.50 + Math.sin(this.animTime * 5) * 0.06;
    this.footRing.setEnabled(this.grounded || this.isShowcase);

    if (this.gyroRings.length > 0) {
      this.gyroRings[0].rotation.x += dt * 2.8;
      this.gyroRings[1].rotation.z -= dt * 3.6;
    }

    // In showcase mode (Title / Lobby), face slightly toward the front-right camera
    const targetRotY = this.isShowcase
      ? (this.facing === 1 ? -0.45 : Math.PI + 0.45)
      : (this.facing === 1 ? 0 : Math.PI);
    this.bodyGroup.rotation.y += (targetRotY - this.bodyGroup.rotation.y) * Math.min(1, dt * 20);

    let targetTiltZ = 0;
    let bodyOffsetY = 0;

    let rHand = { x: 0.30, y: 0.72, z: 0.44 };
    let lHand = { x: -0.18, y: 0.72, z: -0.44 };
    let rFoot = { x: 0.14, y: 0.14, z: 0.20 };
    let lFoot = { x: -0.14, y: 0.14, z: -0.20 };

    if (this.isShowcase) {
      const breath = Math.sin(this.animTime * 3.2 + this.slotIndex);
      bodyOffsetY = breath * 0.045 + (this.charSpec.shape === 'round' ? 0.18 : 0);
      targetTiltZ = Math.sin(this.animTime * 1.6 + this.slotIndex) * 0.04;
      rHand = { x: 0.42, y: 0.86 + breath * 0.05, z: 0.44 };
      lHand = { x: -0.22, y: 0.68 - breath * 0.04, z: -0.44 };
    } else if (this.state === 'ledge') {
      bodyOffsetY = -0.35;
      targetTiltZ = -0.15;
      rHand = { x: 0.36, y: 1.55, z: 0.24 };
      lHand = { x: 0.36, y: 1.55, z: -0.24 };
      const swing = Math.sin(this.animTime * 5) * 0.08;
      rFoot = { x: -0.1 + swing, y: 0.12, z: 0.18 };
      lFoot = { x: -0.1 - swing, y: 0.12, z: -0.18 };
    } else if (this.state === 'shield') {
      bodyOffsetY = -0.16;
      targetTiltZ = -0.1;
      rHand = { x: 0.42, y: 0.95, z: 0.26 };
      lHand = { x: 0.34, y: 0.85, z: -0.26 };
      this.shieldMesh.rotation.y += dt * 1.4;
    } else if (this.state === 'dizzy') {
      targetTiltZ = Math.sin(this.animTime * 8) * 0.35;
      this.dizzyMesh.rotation.y += dt * 6;
      rHand = { x: 0.35, y: 0.55, z: 0.46 };
      lHand = { x: -0.35, y: 0.55, z: -0.46 };
    } else if (this.state === 'grabbing') {
      if (this.throwAnimTimer > 0) {
        targetTiltZ = 0.28;
        rHand = { x: -0.2, y: 1.35, z: 0.28 };
        lHand = { x: -0.2, y: 1.35, z: -0.28 };
      } else {
        rHand = { x: 0.68, y: 0.85, z: 0.28 };
        lHand = { x: 0.68, y: 0.85, z: -0.28 };
      }
    } else if (this.state === 'grabbed') {
      targetTiltZ = Math.sin(this.animTime * 24) * 0.14;
      rHand = { x: 0.3, y: 1.15, z: 0.34 };
      lHand = { x: -0.3, y: 1.15, z: -0.34 };
    } else if (this.state === 'helpless') {
      targetTiltZ = 0.22;
      rHand = { x: -0.22, y: 0.45, z: 0.44 };
      lHand = { x: -0.22, y: 0.45, z: -0.44 };
      rFoot = { x: 0.18, y: 0.08, z: 0.20 };
      lFoot = { x: -0.18, y: 0.08, z: -0.20 };
    } else if (this.state === 'hitstun') {
      targetTiltZ = this.animTime * 18 * -this.facing;
      rHand = { x: 0.45, y: 1.1, z: 0.38 };
      lHand = { x: -0.45, y: 1.1, z: -0.38 };
      rFoot = { x: 0.35, y: 0.25, z: 0.22 };
      lFoot = { x: -0.35, y: 0.25, z: -0.22 };
    } else if (this.state === 'attack' && this.attackType && ATTACK_DATA[this.attackType]) {
      const atk = ATTACK_DATA[this.attackType];
      const isActive = this.attackFrame >= atk.startup && this.attackFrame < atk.startup + atk.active;
      const extend = isActive ? 1.0 : 0.45;

      if (this.attackType === 'forward' || this.attackType === 'fair' || this.attackType === 'fsmash') {
        targetTiltZ = (this.attackType === 'fsmash' ? -0.32 : -0.2) * extend;
        rHand = { x: 0.32 + 0.92 * extend, y: 0.85, z: 0.18 };
        lHand = { x: -0.35, y: 0.72, z: -0.38 };
      } else if (this.attackType === 'up' || this.attackType === 'uair' || this.attackType === 'usmash' || this.attackType === 'upB') {
        bodyOffsetY = 0.14 * extend;
        rHand = { x: 0.25, y: 0.92 + 0.92 * extend, z: 0.18 };
        if (this.attackType === 'upB') this.bodyGroup.rotation.y += this.animTime * 22;
      } else if (this.attackType === 'down') {
        bodyOffsetY = -0.22 * extend;
        rFoot = { x: 0.25 + 0.78 * extend, y: 0.2, z: 0.12 };
      } else if (this.attackType === 'dair') {
        bodyOffsetY = -0.1 * extend;
        rFoot = { x: 0.05, y: -0.28 * extend, z: 0.14 };
        lFoot = { x: -0.05, y: -0.28 * extend, z: -0.14 };
      } else if (this.attackType === 'dsmash') {
        bodyOffsetY = -0.24 * extend;
        this.bodyGroup.rotation.y += this.animTime * 30;
        rHand = { x: 0.95, y: 0.5, z: 0.0 };
        lHand = { x: -0.95, y: 0.5, z: 0.0 };
      } else if (this.attackType === 'grab') {
        targetTiltZ = -0.18 * extend;
        rHand = { x: 0.28 + 0.75 * extend, y: 0.85, z: 0.28 };
        lHand = { x: 0.28 + 0.75 * extend, y: 0.85, z: -0.28 };
      } else if (this.attackType === 'neutralB') {
        rHand = { x: 0.68, y: 0.88, z: 0.14 };
      }
    } else if (!this.grounded) {
      targetTiltZ = Math.max(-0.25, Math.min(0.25, -this.vx * 0.025));
      rHand = { x: 0.25, y: 0.95, z: 0.42 };
      lHand = { x: -0.25, y: 0.95, z: -0.42 };
      rFoot = { x: 0.22, y: 0.24, z: 0.20 };
      lFoot = { x: -0.24, y: 0.14, z: -0.20 };
    } else if (Math.abs(this.vx) > 0.5) {
      const speedRatio = this.isDashing ? 22 : 13;
      const stride = Math.sin(this.animTime * speedRatio);
      targetTiltZ = this.isDashing ? -0.26 : -0.1;
      bodyOffsetY = Math.abs(Math.cos(this.animTime * speedRatio)) * (this.isDashing ? 0.1 : 0.05);
      rHand = { x: 0.2 - stride * 0.42, y: 0.72, z: 0.42 };
      lHand = { x: 0.2 + stride * 0.42, y: 0.72, z: -0.42 };
      rFoot = { x: stride * 0.44, y: 0.15 + Math.max(0, -stride) * 0.16, z: 0.20 };
      lFoot = { x: -stride * 0.44, y: 0.15 + Math.max(0, stride) * 0.16, z: -0.20 };
    } else {
      const breath = Math.sin(this.animTime * 4.5);
      bodyOffsetY = breath * 0.035;
      rHand.y += breath * 0.035;
      lHand.y += breath * 0.035;
    }

    this.bodyGroup.position.y = bodyOffsetY;
    this.bodyGroup.rotation.z = targetTiltZ;

    this.handR.position.set(rHand.x, rHand.y, rHand.z);
    this.handL.position.set(lHand.x, lHand.y, lHand.z);
    this.footR.position.set(rFoot.x, rFoot.y, rFoot.z);
    this.footL.position.set(lFoot.x, lFoot.y, lFoot.z);

    if (this.invulnTimer > 0) {
      this.bodyGroup.setEnabled(Math.floor(this.invulnTimer * 22) % 2 === 0);
    } else {
      this.bodyGroup.setEnabled(true);
    }
  }

  syncTransform() {
    let shakeX = 0;
    let shakeY = 0;
    if (this.hitstopFrames > 0 && this.hitstopShake > 0) {
      shakeX = Math.sin(this.animTime * 95) * this.hitstopShake;
      shakeY = Math.cos(this.animTime * 115) * this.hitstopShake * 0.55;
    }
    this.root.position.set(this.x + shakeX, this.y + shakeY, this.zOffset);
  }

  serializeState() {
    return {
      si: this.slotIndex,
      el: this.eliminated ? 1 : 0,
      x: Math.round(this.x * 1000) / 1000,
      y: Math.round(this.y * 1000) / 1000,
      vx: Math.round(this.vx * 100) / 100,
      vy: Math.round(this.vy * 100) / 100,
      fc: this.facing,
      dm: Math.round(this.damage * 10) / 10,
      sk: this.stocks,
      gr: this.grounded ? 1 : 0,
      da: this.isDashing ? 1 : 0,
      st: this.state,
      at: this.attackType,
      af: Math.round(this.attackFrame * 10) / 10,
      sh: Math.round(this.shieldHP * 10) / 10,
      iv: Math.round(this.invulnTimer * 100) / 100,
      hs: this.hitstopFrames > 0 ? Math.round(this.hitstopShake * 100) / 100 : 0,
      rv: this.respawnPlatMesh.isEnabled() ? 1 : 0,
      rx: Math.round(this.respawnPlatMesh.position.x * 100) / 100,
      ry: Math.round(this.respawnPlatMesh.position.y * 100) / 100
    };
  }

  applySerializedState(s, dt) {
    if (s.el) {
      if (!this.eliminated) this.eliminate();
      return;
    }
    if (this.eliminated) {
      this.eliminated = false;
      this.root.setEnabled(true);
    }

    const prevDamage = this.damage;
    this.x = s.x;
    this.y = s.y;
    this.vx = s.vx;
    this.vy = s.vy;
    this.facing = s.fc;
    this.damage = s.dm;
    this.stocks = s.sk;
    this.grounded = !!s.gr;
    this.isDashing = !!s.da;
    this.state = s.st;
    this.attackType = s.at;
    this.attackFrame = s.af;
    this.shieldHP = s.sh;
    this.invulnTimer = s.iv;
    this.hitstopFrames = s.hs > 0 ? 1 : 0;
    this.hitstopShake = s.hs || 0;

    if (this.damage > prevDamage) triggerHudShake(this.slotIndex);

    this.respawnPlatMesh.setEnabled(!!s.rv);
    if (s.rv) this.respawnPlatMesh.position.set(s.rx, s.ry, 0);

    if (this.state === 'shield') {
      this.shieldMesh.setEnabled(true);
      this.shieldMesh.scaling.setAll(this.getShieldScale());
    } else {
      this.shieldMesh.setEnabled(false);
    }
    this.dizzyMesh.setEnabled(this.state === 'dizzy' && this.grounded);

    this.hitboxMesh.setEnabled(false);
    if (this.state === 'attack' && this.attackType && ATTACK_DATA[this.attackType]) {
      const atk = ATTACK_DATA[this.attackType];
      if (atk.radius > 0 && this.attackFrame >= atk.startup && this.attackFrame < atk.startup + atk.active) {
        const sizeScale = this.charSpec.shape === 'heavy' ? 1.12 : 1.0;
        this.hitboxMesh.setEnabled(true);
        this.hitboxMesh.position.set(this.x + atk.offsetX * this.facing, this.y + atk.offsetY, 0.15);
        this.hitboxMesh.scaling.setAll(atk.radius * sizeScale);
        this.hitboxMat.emissiveColor = hexToColor3(atk.color);
      }
    }

    this.animTime += dt;
    this.animate(dt);
    this.syncTransform();
  }
}

// =============================================================================
// MULTI-FIGHTER PUSHBOX / ANTI-OVERLAP SYSTEM
// =============================================================================
function resolveAllCharacterCollisions(fighters, stage, dt) {
  const ignoreStates = ['ledge', 'respawn', 'grabbed', 'hitstun', 'eliminated'];

  for (let i = 0; i < fighters.length; i++) {
    const f1 = fighters[i];
    if (!f1 || f1.eliminated || f1.hitstopFrames > 0 || ignoreStates.includes(f1.state)) continue;

    for (let j = i + 1; j < fighters.length; j++) {
      const f2 = fighters[j];
      if (!f2 || f2.eliminated || f2.hitstopFrames > 0 || ignoreStates.includes(f2.state)) continue;

      const dy = Math.abs(f1.y - f2.y);
      if (dy > 1.15) continue;

      const minDist = f1.radius + f2.radius;
      const dx = f2.x - f1.x;
      const absDx = Math.abs(dx);
      if (absDx >= minDist) continue;

      const dir = absDx > 0.001 ? Math.sign(dx) : (f1.facing || 1);
      const overlap = minDist - absDx;
      const bothGrounded = f1.grounded && f2.grounded;
      const eitherDashing = f1.isDashing || f2.isDashing;

      if (bothGrounded && !eitherDashing) {
        const pushForce = overlap * 24.0 * dt;
        const f1Moving = Math.abs(f1.vx) > 0.2;
        const f2Moving = Math.abs(f2.vx) > 0.2;

        let f1Share = 0.5;
        let f2Share = 0.5;
        if (f1Moving && !f2Moving) { f1Share = 0.35; f2Share = 0.65; }
        else if (!f1Moving && f2Moving) { f1Share = 0.65; f2Share = 0.35; }

        f1.x -= dir * pushForce * f1Share;
        f2.x += dir * pushForce * f2Share;

        if (f1.vx * dir > 0) f1.vx *= 0.82;
        if (f2.vx * dir < 0) f2.vx *= 0.82;
      } else {
        const softPush = overlap * 8.5 * dt;
        f1.x -= dir * softPush * 0.5;
        f2.x += dir * softPush * 0.5;
      }

      if (f1.grounded && f1.y <= stage.main.top + 0.05) {
        f1.x = Math.max(stage.main.left + 0.3, Math.min(stage.main.right - 0.3, f1.x));
      }
      if (f2.grounded && f2.y <= stage.main.top + 0.05) {
        f2.x = Math.max(stage.main.left + 0.3, Math.min(stage.main.right - 0.3, f2.x));
      }

      f1.syncTransform();
      f2.syncTransform();
    }
  }
}
