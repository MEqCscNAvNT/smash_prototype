// =============================================================================
// fighter.js : キャラクター素体・物理演算・戦闘ステートマシン・押し合い判定
// =============================================================================

class Fighter {
  constructor(slotIndex, label, charId, startX) {
    this.slotIndex = slotIndex;
    this.id = `p${slotIndex + 1}`;
    this.label = label;
    this.charId = CHARACTERS[charId] ? charId : 'balanced';
    this.charSpec = CHARACTERS[this.charId];

    const theme = SLOT_THEMES[slotIndex] || SLOT_THEMES[0];
    this.primaryColor = theme.primary;
    this.accentColor = theme.accent;
    this.startX = startX;
    this.zOffset = (slotIndex - 1.5) * 0.055; // Slight depth offset to prevent Z-fighting

    // Character silhouette scale
    const shape = this.charSpec.shape;
    this.radius = shape === 'heavy' ? 0.56 : (shape === 'slim' ? 0.42 : 0.48);
    this.height = shape === 'heavy' ? 1.82 : (shape === 'round' ? 1.52 : 1.65);

    this.root = new THREE.Group();
    this.bodyGroup = new THREE.Group();
    this.root.add(this.bodyGroup);

    const bodyMat = new THREE.MeshStandardMaterial({
      color: this.primaryColor,
      roughness: 0.35,
      metalness: shape === 'heavy' ? 0.38 : 0.15
    });
    const limbMat = new THREE.MeshStandardMaterial({
      color: this.accentColor,
      roughness: 0.28,
      metalness: 0.22
    });
    const visorMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xe0f2fe,
      emissiveIntensity: 0.8,
      roughness: 0.1
    });

    // Build distinct geometric silhouettes per character type
    if (shape === 'heavy') {
      // Titan: blocky armored torso & big fists
      const torsoMesh = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.72, 0.74), bodyMat);
      torsoMesh.position.set(0, 0.68, 0);
      torsoMesh.castShadow = true;
      this.bodyGroup.add(torsoMesh);

      const shoulderL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.26, 0.32), limbMat);
      shoulderL.position.set(0, 1.0, -0.46);
      const shoulderR = shoulderL.clone();
      shoulderR.position.z = 0.46;
      this.bodyGroup.add(shoulderL, shoulderR);

      this.head = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.54, 0.6), bodyMat);
      this.head.position.set(0, 1.34, 0);
      this.head.castShadow = true;
      this.bodyGroup.add(this.head);

      this.visor = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.46), visorMat);
      this.visor.position.set(0.28, 1.36, 0);
      this.bodyGroup.add(this.visor);
    } else if (shape === 'slim') {
      // Striker: agile tapered body & sleek fin crest
      const torsoMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 0.62, 14), bodyMat);
      torsoMesh.position.set(0, 0.62, 0);
      torsoMesh.castShadow = true;
      this.bodyGroup.add(torsoMesh);

      this.head = new THREE.Mesh(new THREE.SphereGeometry(0.36, 18, 18), bodyMat);
      this.head.position.set(0, 1.2, 0);
      this.head.castShadow = true;
      this.bodyGroup.add(this.head);

      const crest = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.42, 8), limbMat);
      crest.position.set(-0.22, 1.48, 0);
      crest.rotation.z = 0.55;
      this.bodyGroup.add(crest);

      this.visor = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.12, 0.38), visorMat);
      this.visor.position.set(0.24, 1.22, 0);
      this.bodyGroup.add(this.visor);
    } else if (shape === 'round') {
      // Aero: spherical body with floating wing halo
      const torsoMesh = new THREE.Mesh(new THREE.SphereGeometry(0.46, 20, 20), bodyMat);
      torsoMesh.position.set(0, 0.72, 0);
      torsoMesh.castShadow = true;
      this.bodyGroup.add(torsoMesh);

      this.head = new THREE.Mesh(new THREE.SphereGeometry(0.36, 18, 18), bodyMat);
      this.head.position.set(0, 1.22, 0);
      this.head.castShadow = true;
      this.bodyGroup.add(this.head);

      const wingRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.42, 0.045, 8, 24),
        new THREE.MeshBasicMaterial({ color: this.accentColor, transparent: true, opacity: 0.85 })
      );
      wingRing.position.set(-0.34, 0.92, 0);
      wingRing.rotation.y = Math.PI / 2;
      this.bodyGroup.add(wingRing);

      this.visor = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.42), visorMat);
      this.visor.position.set(0.24, 1.24, 0);
      this.bodyGroup.add(this.visor);
    } else {
      // Balancer: classic deformed cylinder + oversized sphere head
      const torsoMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.58, 16), bodyMat);
      torsoMesh.position.set(0, 0.62, 0);
      torsoMesh.castShadow = true;
      this.bodyGroup.add(torsoMesh);

      this.head = new THREE.Mesh(new THREE.SphereGeometry(0.42, 20, 20), bodyMat);
      this.head.position.set(0, 1.24, 0);
      this.head.castShadow = true;
      this.bodyGroup.add(this.head);

      this.visor = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.15, 0.44), visorMat);
      this.visor.position.set(0.28, 1.26, 0);
      this.bodyGroup.add(this.visor);
    }

    // Hands & Feet
    const handRad = shape === 'heavy' ? 0.24 : (shape === 'slim' ? 0.15 : 0.18);
    const handGeo = new THREE.SphereGeometry(handRad, 14, 14);
    this.handR = new THREE.Mesh(handGeo, limbMat);
    this.handL = new THREE.Mesh(handGeo, limbMat);
    this.handR.castShadow = true;
    this.handL.castShadow = true;
    this.bodyGroup.add(this.handR, this.handL);

    const footGeo = new THREE.SphereGeometry(shape === 'heavy' ? 0.23 : 0.19, 14, 14);
    footGeo.scale(1.25, 0.75, 1.0);
    this.footR = new THREE.Mesh(footGeo, limbMat);
    this.footL = new THREE.Mesh(footGeo, limbMat);
    this.footR.castShadow = true;
    this.footL.castShadow = true;
    this.bodyGroup.add(this.footR, this.footL);

    // Overhead Slot Marker Diamond (helps track 4 fighters at once)
    const markerGeo = new THREE.OctahedronGeometry(0.16, 0);
    const markerMat = new THREE.MeshBasicMaterial({ color: this.accentColor });
    this.markerMesh = new THREE.Mesh(markerGeo, markerMat);
    this.markerMesh.position.set(0, this.height + 0.45, 0);
    this.root.add(this.markerMesh);

    // Guard Shield Sphere Mesh
    const shieldGeo = new THREE.SphereGeometry(1.18, 22, 22);
    const shieldMat = new THREE.MeshStandardMaterial({
      color: this.primaryColor,
      emissive: this.accentColor,
      emissiveIntensity: 0.55,
      transparent: true,
      opacity: 0.44,
      roughness: 0.15
    });
    this.shieldMesh = new THREE.Mesh(shieldGeo, shieldMat);
    this.shieldMesh.position.set(0, 0.85, 0);
    this.shieldMesh.visible = false;
    this.root.add(this.shieldMesh);

    // Shield Break Dizzy Ring Mesh
    const dizzyGeo = new THREE.TorusGeometry(0.48, 0.055, 10, 28);
    const dizzyMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    this.dizzyMesh = new THREE.Mesh(dizzyGeo, dizzyMat);
    this.dizzyMesh.rotation.x = Math.PI / 2;
    this.dizzyMesh.position.set(0, this.height + 0.18, 0);
    this.dizzyMesh.visible = false;
    this.root.add(this.dizzyMesh);

    // Active Attack Hitbox Visual Sphere
    const hbGeo = new THREE.SphereGeometry(1, 14, 14);
    const hbMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.52
    });
    this.hitboxMesh = new THREE.Mesh(hbGeo, hbMat);
    this.hitboxMesh.visible = false;
    scene.add(this.hitboxMesh);

    // Respawn Temporary Platform Mesh
    const rpGeo = new THREE.BoxGeometry(1.8, 0.14, 1.8);
    const rpMat = new THREE.MeshBasicMaterial({
      color: this.primaryColor,
      transparent: true,
      opacity: 0.65
    });
    this.respawnPlatMesh = new THREE.Mesh(rpGeo, rpMat);
    this.respawnPlatMesh.visible = false;
    scene.add(this.respawnPlatMesh);

    scene.add(this.root);

    this.input = {
      left: false,
      right: false,
      up: false,
      down: false,
      shield: false,
      jumpPressed: false,
      downPressed: false,
      attackPressed: false,
      specialPressed: false,
      grabPressed: false,
      smashDir: null
    };

    this.eliminated = false;
    this.resetMatch();
  }

  dispose() {
    scene.remove(this.root);
    scene.remove(this.hitboxMesh);
    scene.remove(this.respawnPlatMesh);
    this.hitboxMesh.geometry.dispose();
    this.hitboxMesh.material.dispose();
    this.respawnPlatMesh.geometry.dispose();
    this.respawnPlatMesh.material.dispose();
  }

  resetMatch() {
    this.stocks = 3;
    this.eliminated = false;
    this.root.visible = true;
    this.spawn(this.startX, 2.2, false);
  }

  eliminate() {
    this.eliminated = true;
    this.stocks = 0;
    this.root.visible = false;
    this.hitboxMesh.visible = false;
    this.respawnPlatMesh.visible = false;
    this.shieldMesh.visible = false;
    this.dizzyMesh.visible = false;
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
    this.grounded = false;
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
    this.shieldMesh.visible = false;
    this.dizzyMesh.visible = false;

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
    this.hitboxMesh.visible = false;

    this.hitstunFrames = 0;
    this.hitstopFrames = 0;
    this.hitstopShake = 0;
    this.ledgeSide = 0;
    this.ledgeCooldown = 0;
    this.animTime = 0;
    this.smokeTimer = 0;

    this.respawnPlatMesh.visible = withRespawnPlatform;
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
    this.shieldMesh.visible = false;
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

    this.shieldMesh.visible = false;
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
      this.respawnPlatMesh.visible = false;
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
    this.hitboxMesh.visible = false;
    this.shieldMesh.visible = false;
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
    this.shieldMesh.visible = false;
    this.dizzyMesh.visible = false;
    this.state = 'hitstun';
    this.attackType = null;
    this.hitboxMesh.visible = false;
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

    // Melee attacks freeze attacker & victim; projectiles only freeze victim
    if (!isProjectile && attacker && !attacker.eliminated) {
      attacker.hitstopFrames = Math.max(attacker.hitstopFrames, stopFrames);
    }
    gameState.shakeIntensity = Math.max(gameState.shakeIntensity, isBigHit ? 0.55 : (isProjectile ? 0.12 : 0.24));

    const midX = (hitX + this.x) * 0.5;
    const midY = (hitY + this.y + 0.8) * 0.5;
    emitVFX('burst', midX, midY, isBigHit ? 0xf97316 : 0xfef08a, isBigHit ? 18 : 11, isBigHit ? 1.45 : 1.0);

    if (isHeavy || isMeteor) {
      emitVFX('speedlines', midX, midY, isMeteor ? 0xf43f5e : 0xf97316, 1, 1.0);
    }

    emitSound('hit', isHeavy, this.damage);
    triggerHudShake(this.slotIndex);

    // Check Smash Ultimate-style Guaranteed KO Finish Zoom (1v1 Last Stock)
    if (typeof checkAndTriggerFinishZoom === 'function') {
      checkAndTriggerFinishZoom(this, attacker);
    }
  }

  beginThrow(throwDir) {
    if (this.throwAnimTimer > 0) return;
    this.pendingThrowDir = throwDir;
    this.throwAnimTimer = 0.14; // ~8.5 frames windup so grabs cannot be zero-frame looped
    if (throwDir === 'back') {
      this.facing = -this.facing;
    }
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
    // Prevent immediate re-grab chain loops
    this.grabCooldown = 0.78;
    target.grabbedBy = null;
    target.receiveHit(dmg, baseKB, kbGrowth, angleDeg, dirX, target.x, target.y + 0.8, true, this, false, false);
    target.regrabInvulnTimer = 0.85;
  }

  update(dt, allFighters, stage) {
    if (this.eliminated) return;

    const frameScale = dt * 60;
    this.animTime += dt;

    // -------------------------------------------------------------------------
    // INDIVIDUAL HITSTOP (Only attacker & victim freeze; others keep moving)
    // -------------------------------------------------------------------------
    if (this.hitstopFrames > 0) {
      this.hitstopFrames = Math.max(0, this.hitstopFrames - frameScale);
      if (this.hitstopFrames === 0) {
        this.hitstopShake = 0;
      } else if (this.state === 'hitstun') {
        // Subtle Smash Directional Influence (SDI / ずらし) during hitstop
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

    // -------------------------------------------------------------------------
    // STATE: RESPAWN FLOATING PLATFORM
    // -------------------------------------------------------------------------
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

    // -------------------------------------------------------------------------
    // STATE: GRABBED
    // -------------------------------------------------------------------------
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

    // -------------------------------------------------------------------------
    // STATE: GRABBING
    // -------------------------------------------------------------------------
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
          const forwardPressed =
            (this.facing === 1 && this.input.right) ||
            (this.facing === -1 && this.input.left);
          const backPressed =
            (this.facing === 1 && this.input.left) ||
            (this.facing === -1 && this.input.right);

          if (this.input.up) {
            this.beginThrow('up');
          } else if (this.input.down) {
            this.beginThrow('down');
          } else if (backPressed) {
            this.beginThrow('back');
          } else if (forwardPressed || this.input.attackPressed || this.input.specialPressed) {
            this.beginThrow('forward');
          }
        }
      }

      this.clearPressedInputs();
      this.animate(dt);
      this.syncTransform();
      return;
    }

    // -------------------------------------------------------------------------
    // STATE: LEDGE HANGING
    // -------------------------------------------------------------------------
    if (this.state === 'ledge') {
      this.vx = 0;
      this.vy = 0;
      const towardStage =
        (this.ledgeSide === -1 && this.input.right) ||
        (this.ledgeSide === 1 && this.input.left);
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

    // -------------------------------------------------------------------------
    // STATE: SHIELD / GUARD
    // -------------------------------------------------------------------------
    if (this.state === 'shield') {
      this.vx *= Math.pow(0.75, frameScale);
      this.shieldMesh.visible = true;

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
          this.shieldMesh.visible = false;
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
          this.shieldMesh.visible = false;
          this.state = 'normal';
        }
      }

      const sc = this.getShieldScale();
      this.shieldMesh.scale.set(sc, sc, sc);

      this.clearPressedInputs();
      this.animate(dt);
      this.syncTransform();
      return;
    }

    // -------------------------------------------------------------------------
    // STATE: SHIELD BREAK DIZZY
    // -------------------------------------------------------------------------
    if (this.state === 'dizzy') {
      this.dizzyMesh.visible = this.grounded;
      if (this.grounded) {
        this.vx *= Math.pow(0.75, frameScale);
        this.dizzyTimer -= dt;
        if (this.dizzyTimer <= 0) {
          this.dizzyMesh.visible = false;
          this.shieldHP = 65;
          this.state = 'normal';
        }
      }
    }

    // -------------------------------------------------------------------------
    // STATE: HITSTUN
    // -------------------------------------------------------------------------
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

    // -------------------------------------------------------------------------
    // STATE: NORMAL / HELPLESS / ATTACK MOVEMENT & INPUTS
    // -------------------------------------------------------------------------
    const moveDir = (this.input.right ? 1 : 0) - (this.input.left ? 1 : 0);

    if (this.state === 'normal') {
      if (this.grounded && this.input.shield && this.shieldHP > 8) {
        this.state = 'shield';
        this.isDashing = false;
        this.jumpSquatFrames = 0;
        this.downBufferFrames = 0;
        this.shieldMesh.visible = true;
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
        if (moveDir === 0) {
          this.isDashing = false;
        } else if (this.facing !== moveDir) {
          this.facing = moveDir;
        }
      }

      // Smash Attacks (Double-Tap Direction + Z)
      if (this.input.smashDir && this.input.attackPressed) {
        if (this.input.smashDir === 'left' || this.input.smashDir === 'right') {
          this.facing = this.input.smashDir === 'right' ? 1 : -1;
          this.startAttack('fsmash');
        } else if (this.input.smashDir === 'up') {
          this.startAttack('usmash');
        } else if (this.input.smashDir === 'down') {
          this.startAttack('dsmash');
        }
      }

      // Special Attacks (X / B Button)
      if (this.state === 'normal' && this.input.specialPressed) {
        if (this.input.up) {
          this.startAttack('upB');
        } else {
          this.startAttack('neutralB');
        }
      }

      // Normal Attacks (Z / A Button)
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

      // Jump Squat Buffer (5 frames for Up+Z / Up+X cancel)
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

      // Pass-Through Platform Drop Buffer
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

      // Fast-fall in mid-air
      if (this.state === 'normal' && !this.grounded && this.input.down && this.vy < 0 && !this.fastFalling) {
        this.fastFalling = true;
        this.vy = Math.min(this.vy, -16.0);
      }
    }

    // Horizontal Acceleration & Friction
    if (this.state === 'normal' || this.state === 'helpless' || (this.state === 'attack' && !this.grounded)) {
      const maxSpeed = this.grounded
        ? (this.isDashing ? this.charSpec.dashSpeed : this.charSpec.walkSpeed)
        : this.charSpec.airSpeed;
      const accel = this.grounded
        ? (this.isDashing ? 86.0 : 54.0)
        : 36.0;

      if (moveDir !== 0) {
        this.vx += moveDir * accel * dt;
        if (Math.abs(this.vx) > maxSpeed) {
          this.vx = Math.sign(this.vx) * maxSpeed;
        }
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

    // Gravity & Air Drag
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

    // -------------------------------------------------------------------------
    // STAGE COLLISION (Dynamic stage dimensions)
    // -------------------------------------------------------------------------
    this.grounded = false;

    // 1. Main Platform Top Landing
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

    // 2. Main Platform Solid Side Walls & Bottom Ceiling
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

    // 3. Pass-Through Platforms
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

    // 4. Ledge Grab Detection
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

    // -------------------------------------------------------------------------
    // ATTACK ACTIVE HITBOX AGAINST ALL OTHER FIGHTERS (4-PLAYER SUPPORT)
    // -------------------------------------------------------------------------
    this.hitboxMesh.visible = false;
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
          // Misfire puff if max simultaneous projectiles already in flight
          emitSound('swing', false);
          emitVFX('ring', this.x + this.facing * 0.6, this.y + 0.85, 0x94a3b8);
        }
      }

      if (atk.radius > 0 && this.attackFrame >= atk.startup && this.attackFrame < atk.startup + atk.active) {
        const sizeScale = this.charSpec.shape === 'heavy' ? 1.12 : 1.0;
        const rad = atk.radius * sizeScale;
        const hx = this.x + atk.offsetX * this.facing;
        const hy = this.y + atk.offsetY;

        this.hitboxMesh.visible = true;
        this.hitboxMesh.position.set(hx, hy, 0.15);
        this.hitboxMesh.scale.setScalar(rad);
        this.hitboxMesh.material.color.setHex(atk.color);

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
              this.hitboxMesh.visible = false;
              this.state = 'grabbing';
              this.grabTarget = opponent;
              this.throwAnimTimer = 0;
              this.pendingThrowDir = null;
              this.attackType = null;
              this.grabTimer = Math.max(0.75, 1.35 - opponent.damage * 0.004);
              opponent.state = 'grabbed';
              opponent.grabbedBy = this;
              opponent.shieldMesh.visible = false;
              opponent.dizzyMesh.visible = false;
              opponent.attackType = null;
              opponent.hitboxMesh.visible = false;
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
              emitVFX('burst', (hx + opponent.x) * 0.5, (hy + shieldCenterY) * 0.5, 0x38bdf8, 10, 0.95);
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
        this.hitboxMesh.visible = false;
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
    this.markerMesh.position.y = this.height + 0.45 + Math.sin(this.animTime * 5) * 0.06;

    const targetRotY = this.facing === 1 ? 0 : Math.PI;
    this.bodyGroup.rotation.y += (targetRotY - this.bodyGroup.rotation.y) * Math.min(1, dt * 24);

    let targetTiltZ = 0;
    let bodyOffsetY = 0;

    let rHand = { x: 0.28, y: 0.68, z: 0.38 };
    let lHand = { x: -0.18, y: 0.68, z: -0.38 };
    let rFoot = { x: 0.14, y: 0.14, z: 0.18 };
    let lFoot = { x: -0.14, y: 0.14, z: -0.18 };

    if (this.state === 'ledge') {
      bodyOffsetY = -0.35;
      targetTiltZ = -0.15;
      rHand = { x: 0.36, y: 1.55, z: 0.22 };
      lHand = { x: 0.36, y: 1.55, z: -0.22 };
      const swing = Math.sin(this.animTime * 5) * 0.08;
      rFoot = { x: -0.1 + swing, y: 0.12, z: 0.16 };
      lFoot = { x: -0.1 - swing, y: 0.12, z: -0.16 };
    } else if (this.state === 'shield') {
      bodyOffsetY = -0.16;
      targetTiltZ = -0.1;
      rHand = { x: 0.38, y: 0.95, z: 0.24 };
      lHand = { x: 0.32, y: 0.85, z: -0.24 };
    } else if (this.state === 'dizzy') {
      targetTiltZ = Math.sin(this.animTime * 8) * 0.35;
      this.dizzyMesh.rotation.z += dt * 6;
      rHand = { x: 0.35, y: 0.55, z: 0.42 };
      lHand = { x: -0.35, y: 0.55, z: -0.42 };
    } else if (this.state === 'grabbing') {
      if (this.throwAnimTimer > 0) {
        targetTiltZ = 0.28;
        rHand = { x: -0.2, y: 1.35, z: 0.26 };
        lHand = { x: -0.2, y: 1.35, z: -0.26 };
      } else {
        rHand = { x: 0.65, y: 0.85, z: 0.26 };
        lHand = { x: 0.65, y: 0.85, z: -0.26 };
      }
    } else if (this.state === 'grabbed') {
      targetTiltZ = Math.sin(this.animTime * 24) * 0.14;
      rHand = { x: 0.3, y: 1.15, z: 0.3 };
      lHand = { x: -0.3, y: 1.15, z: -0.3 };
    } else if (this.state === 'helpless') {
      targetTiltZ = 0.22;
      rHand = { x: -0.22, y: 0.45, z: 0.4 };
      lHand = { x: -0.22, y: 0.45, z: -0.4 };
      rFoot = { x: 0.18, y: 0.08, z: 0.18 };
      lFoot = { x: -0.18, y: 0.08, z: -0.18 };
    } else if (this.state === 'hitstun') {
      targetTiltZ = this.animTime * 18 * -this.facing;
      rHand = { x: 0.45, y: 1.1, z: 0.35 };
      lHand = { x: -0.45, y: 1.1, z: -0.35 };
      rFoot = { x: 0.35, y: 0.25, z: 0.2 };
      lFoot = { x: -0.35, y: 0.25, z: -0.2 };
    } else if (this.state === 'attack' && this.attackType && ATTACK_DATA[this.attackType]) {
      const atk = ATTACK_DATA[this.attackType];
      const isActive = this.attackFrame >= atk.startup && this.attackFrame < atk.startup + atk.active;
      const extend = isActive ? 1.0 : 0.45;

      if (this.attackType === 'forward' || this.attackType === 'fair' || this.attackType === 'fsmash') {
        targetTiltZ = (this.attackType === 'fsmash' ? -0.32 : -0.2) * extend;
        rHand = { x: 0.3 + 0.9 * extend, y: 0.85, z: 0.15 };
        lHand = { x: -0.35, y: 0.72, z: -0.35 };
      } else if (this.attackType === 'up' || this.attackType === 'uair' || this.attackType === 'usmash' || this.attackType === 'upB') {
        bodyOffsetY = 0.14 * extend;
        rHand = { x: 0.25, y: 0.9 + 0.9 * extend, z: 0.15 };
        if (this.attackType === 'upB') this.bodyGroup.rotation.y += this.animTime * 22;
      } else if (this.attackType === 'down') {
        bodyOffsetY = -0.22 * extend;
        rFoot = { x: 0.25 + 0.75 * extend, y: 0.2, z: 0.1 };
      } else if (this.attackType === 'dair') {
        bodyOffsetY = -0.1 * extend;
        rFoot = { x: 0.05, y: -0.28 * extend, z: 0.12 };
        lFoot = { x: -0.05, y: -0.28 * extend, z: -0.12 };
      } else if (this.attackType === 'dsmash') {
        bodyOffsetY = -0.24 * extend;
        this.bodyGroup.rotation.y += this.animTime * 30;
        rHand = { x: 0.95, y: 0.5, z: 0.0 };
        lHand = { x: -0.95, y: 0.5, z: 0.0 };
      } else if (this.attackType === 'grab') {
        targetTiltZ = -0.18 * extend;
        rHand = { x: 0.25 + 0.75 * extend, y: 0.85, z: 0.25 };
        lHand = { x: 0.25 + 0.75 * extend, y: 0.85, z: -0.25 };
      } else if (this.attackType === 'neutralB') {
        rHand = { x: 0.65, y: 0.88, z: 0.12 };
      }
    } else if (!this.grounded) {
      targetTiltZ = Math.max(-0.25, Math.min(0.25, -this.vx * 0.025));
      rHand = { x: 0.25, y: 0.92, z: 0.38 };
      lHand = { x: -0.25, y: 0.92, z: -0.38 };
      rFoot = { x: 0.22, y: 0.24, z: 0.18 };
      lFoot = { x: -0.24, y: 0.14, z: -0.18 };
    } else if (Math.abs(this.vx) > 0.5) {
      const speedRatio = this.isDashing ? 22 : 13;
      const stride = Math.sin(this.animTime * speedRatio);
      targetTiltZ = this.isDashing ? -0.26 : -0.1;
      bodyOffsetY = Math.abs(Math.cos(this.animTime * speedRatio)) * (this.isDashing ? 0.1 : 0.05);
      rHand = { x: 0.2 - stride * 0.4, y: 0.68, z: 0.36 };
      lHand = { x: 0.2 + stride * 0.4, y: 0.68, z: -0.36 };
      rFoot = { x: stride * 0.44, y: 0.15 + Math.max(0, -stride) * 0.15, z: 0.18 };
      lFoot = { x: -stride * 0.44, y: 0.15 + Math.max(0, stride) * 0.15, z: -0.18 };
    } else {
      const breath = Math.sin(this.animTime * 4.5);
      bodyOffsetY = breath * 0.03;
      rHand.y += breath * 0.03;
      lHand.y += breath * 0.03;
    }

    this.bodyGroup.position.y = bodyOffsetY;
    this.bodyGroup.rotation.z = targetTiltZ;

    this.handR.position.set(rHand.x, rHand.y, rHand.z);
    this.handL.position.set(lHand.x, lHand.y, lHand.z);
    this.footR.position.set(rFoot.x, rFoot.y, rFoot.z);
    this.footL.position.set(lFoot.x, lFoot.y, lFoot.z);

    if (this.invulnTimer > 0) {
      this.bodyGroup.visible = Math.floor(this.invulnTimer * 22) % 2 === 0;
    } else {
      this.bodyGroup.visible = true;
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
      rv: this.respawnPlatMesh.visible ? 1 : 0,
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
      this.root.visible = true;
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

    if (this.damage > prevDamage) {
      triggerHudShake(this.slotIndex);
    }

    this.respawnPlatMesh.visible = !!s.rv;
    if (s.rv) {
      this.respawnPlatMesh.position.set(s.rx, s.ry, 0);
    }

    if (this.state === 'shield') {
      this.shieldMesh.visible = true;
      const sc = this.getShieldScale();
      this.shieldMesh.scale.set(sc, sc, sc);
    } else {
      this.shieldMesh.visible = false;
    }
    this.dizzyMesh.visible = (this.state === 'dizzy' && this.grounded);

    this.hitboxMesh.visible = false;
    if (this.state === 'attack' && this.attackType && ATTACK_DATA[this.attackType]) {
      const atk = ATTACK_DATA[this.attackType];
      if (atk.radius > 0 && this.attackFrame >= atk.startup && this.attackFrame < atk.startup + atk.active) {
        const sizeScale = this.charSpec.shape === 'heavy' ? 1.12 : 1.0;
        this.hitboxMesh.visible = true;
        this.hitboxMesh.position.set(this.x + atk.offsetX * this.facing, this.y + atk.offsetY, 0.15);
        this.hitboxMesh.scale.setScalar(atk.radius * sizeScale);
        this.hitboxMesh.material.color.setHex(atk.color);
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
