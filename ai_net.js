// =============================================================================
// ai_net.js : 4人乱闘対応 3段階CPU AI & スター型WebRTC(PeerJS)接続・ロビー管理
// =============================================================================

class CPUController {
  constructor(cpuFighter, difficulty = 'STRONG') {
    this.cpu = cpuFighter;
    this.difficulty = difficulty; // 'WEAK', 'NORMAL', 'STRONG'
    this.decisionTimer = 0;
    this.desiredDir = 0;
    this.wantJump = false;
    this.downHoldTimer = 0;
    this.airJumpCooldown = 0;
    this.shieldHoldTimer = 0;
    this.attackCooldown = 0;
    this.throwTimer = 0;
  }

  getParams() {
    if (this.difficulty === 'WEAK') {
      return {
        thinkInterval: 0.38, attackCd: 1.05, dashChance: 0.05,
        guardChance: 0.08, grabChance: 0.05, smashChance: 0.15,
        upBRecoverChance: 0.25, projectileChance: 0.06
      };
    }
    if (this.difficulty === 'NORMAL') {
      return {
        thinkInterval: 0.2, attackCd: 0.62, dashChance: 0.35,
        guardChance: 0.3, grabChance: 0.25, smashChance: 0.4,
        upBRecoverChance: 0.72, projectileChance: 0.14
      };
    }
    return {
      thinkInterval: 0.08, attackCd: 0.32, dashChance: 0.75,
      guardChance: 0.62, grabChance: 0.68, smashChance: 0.78,
      upBRecoverChance: 0.98, projectileChance: 0.22
    };
  }

  findBestTarget(allFighters) {
    let best = null;
    let bestScore = Infinity;
    for (const f of allFighters) {
      if (!f || f === this.cpu || f.eliminated || f.state === 'respawn') continue;
      const dist = Math.hypot(f.x - this.cpu.x, f.y - this.cpu.y);
      // Slightly prefer closer & higher-damage opponents
      const score = dist - f.damage * 0.015;
      if (score < bestScore) {
        bestScore = score;
        best = f;
      }
    }
    return best;
  }

  update(dt, allFighters, stage) {
    const c = this.cpu;
    if (!c || c.eliminated) return;

    const t = this.findBestTarget(allFighters);
    const p = this.getParams();

    c.input.left = false;
    c.input.right = false;
    c.input.up = false;
    c.input.down = false;
    c.input.shield = false;

    if (this.attackCooldown > 0) this.attackCooldown -= dt;
    if (this.airJumpCooldown > 0) this.airJumpCooldown -= dt;

    // Maintain continuous Down input during platform drop-through (clears 4-frame buffer)
    if (this.downHoldTimer > 0) {
      this.downHoldTimer -= dt;
      c.input.down = true;
    }

    // 1. Execute Throw if currently grabbing someone
    if (c.state === 'grabbing' && c.grabTarget) {
      const victim = c.grabTarget;
      this.throwTimer -= dt;
      if (this.throwTimer <= 0 && c.throwAnimTimer <= 0) {
        if (victim.damage >= 95) {
          c.input.up = true;
        } else if (c.x < stage.main.left + 3.5 && c.facing === 1) {
          c.input.left = true;
        } else if (c.x > stage.main.right - 3.5 && c.facing === -1) {
          c.input.right = true;
        } else {
          c.input.attackPressed = true;
        }
      }
      return;
    }

    // 2. Ledge Hanging Getup
    if (c.state === 'ledge') {
      this.decisionTimer -= dt;
      if (this.decisionTimer <= 0) {
        this.decisionTimer = p.thinkInterval * 1.4;
        const distToTarget = t ? Math.abs(c.x - t.x) : 99;
        if (distToTarget < 2.2) {
          c.input.attackPressed = true;
        } else if (Math.random() < 0.45) {
          c.input.jumpPressed = true;
        } else {
          if (c.ledgeSide === -1) c.input.right = true;
          else c.input.left = true;
        }
      }
      return;
    }

    // 3. Respawn Platform Exit
    if (c.state === 'respawn') {
      if (c.respawnTimer < 1.85) c.input.down = true;
      return;
    }

    // 4. Off-Stage Recovery
    const offStageLeft = c.x < stage.main.left - 0.15;
    const offStageRight = c.x > stage.main.right + 0.15;

    if ((offStageLeft || offStageRight) && !c.grounded && c.state === 'normal') {
      if (offStageLeft) { c.input.right = true; c.facing = 1; }
      else { c.input.left = true; c.facing = -1; }

      if (c.vy < -1.0 && c.y < stage.main.top - 0.25) {
        if (c.jumpsLeft > 0) {
          c.input.jumpPressed = true;
        } else if (c.y < stage.main.top - 1.1 && Math.random() < p.upBRecoverChance) {
          c.input.up = true;
          c.input.specialPressed = true;
        }
      }
      return;
    }

    if (!t) return;

    // 5. Shield Hold Timer
    if (this.shieldHoldTimer > 0) {
      this.shieldHoldTimer -= dt;
      if (c.grounded && c.shieldHP > 22) {
        c.input.shield = true;
        return;
      } else {
        this.shieldHoldTimer = 0;
      }
    }

    // 6. Combat & Pursuit Decision
    this.decisionTimer -= dt;
    const dx = t.x - c.x;
    const dy = t.y - c.y;
    const absDx = Math.abs(dx);

    if (this.decisionTimer <= 0) {
      this.decisionTimer = p.thinkInterval;
      this.desiredDir = 0;
      this.wantJump = false;

      if (
        c.grounded && c.state === 'normal' && t.state === 'attack' &&
        absDx < 2.3 && Math.abs(dy) < 1.4 && c.shieldHP > 35 &&
        Math.random() < p.guardChance
      ) {
        this.shieldHoldTimer = 0.34;
        c.input.shield = true;
        return;
      }

      if (absDx > 1.35) {
        this.desiredDir = dx > 0 ? 1 : -1;
        c.isDashing = !!(c.grounded && absDx > 3.6 && Math.random() < p.dashChance);
      } else {
        c.isDashing = false;
        // Deadzone (0.42) prevents rapid left/right jitter when directly above/below target
        if (absDx > 0.42) {
          c.facing = dx >= 0 ? 1 : -1;
        }
      }

      // Climb to higher platforms (both ground jump and mid-air jump if still below target)
      if (dy > 1.55) {
        if (c.grounded) {
          this.wantJump = true;
          this.airJumpCooldown = 0.26;
        } else if (c.jumpsLeft > 0 && c.vy < 2.4 && this.airJumpCooldown <= 0) {
          this.wantJump = true;
          this.airJumpCooldown = 0.28;
        }
      }

      // Drop through pass-through platform reliably by holding Down for 0.16s
      if (dy < -1.35 && c.grounded && c.y > stage.main.top + 0.2 && this.downHoldTimer <= 0) {
        c.input.down = true;
        c.input.downPressed = true;
        this.downHoldTimer = 0.16;
      }

      if (this.attackCooldown <= 0 && c.state === 'normal') {
        if (absDx < 1.45 && Math.abs(dy) < 1.15) {
          if (absDx > 0.3) c.facing = dx >= 0 ? 1 : -1;
          if (t.state === 'shield' && c.grounded && c.grabCooldown <= 0 && t.regrabInvulnTimer <= 0 && Math.random() < p.grabChance) {
            c.input.grabPressed = true;
            this.throwTimer = 0.22;
            this.attackCooldown = p.attackCd;
          } else if ((t.damage >= 72 || t.state === 'dizzy') && Math.random() < p.smashChance) {
            c.input.smashDir = dx >= 0 ? 'right' : 'left';
            c.input.attackPressed = true;
            this.attackCooldown = p.attackCd * 1.25;
          } else {
            if (Math.random() < 0.25 && c.grounded) c.input.down = true;
            c.input.attackPressed = true;
            this.attackCooldown = p.attackCd;
          }
        } else if (absDx < 1.15 && dy >= 1.1 && dy < 2.3) {
          c.input.up = true;
          if (t.damage >= 85 && c.grounded && Math.random() < p.smashChance) {
            c.input.smashDir = 'up';
          }
          c.input.attackPressed = true;
          this.attackCooldown = p.attackCd;
        } else if (!c.grounded && dy < -1.1 && absDx < 1.0 && Math.random() < p.smashChance) {
          c.input.down = true;
          c.input.attackPressed = true;
          this.attackCooldown = p.attackCd;
        } else if (absDx > 4.5 && absDx < 9.5 && Math.abs(dy) < 1.2 && Math.random() < p.projectileChance) {
          const ownShots = projectiles.filter((pr) => pr.owner === c).length;
          if (ownShots < (c.charSpec.maxProjectiles || 1)) {
            c.facing = dx >= 0 ? 1 : -1;
            c.input.specialPressed = true;
            this.attackCooldown = p.attackCd * 1.5;
          }
        }
      }
    }

    if (this.desiredDir === -1) c.input.left = true;
    if (this.desiredDir === 1) c.input.right = true;
    if (this.wantJump) {
      c.input.jumpPressed = true;
      this.wantJump = false;
    }
  }
}

// =============================================================================
// STAR-TOPOLOGY WEBRTC MANAGER (1 HOST + UP TO 3 GUESTS = 4 PLAYERS)
// =============================================================================
function createEmptyRemoteInput() {
  return {
    left: false, right: false, up: false, down: false, shield: false, isDashing: false,
    jumpPressed: false, downPressed: false, attackPressed: false, specialPressed: false,
    grabPressed: false, smashDir: null
  };
}

class StarWebRTCManager {
  constructor() {
    this.peer = null;
    this.role = null;        // 'host' | 'guest' | null
    this.localSlot = 0;      // 0 for host, 1..3 for guest
    this.roomCode = '';
    this.active = false;
    this.isMatchLocked = false;

    // Host maintains up to 3 connections keyed by slotIndex (1, 2, 3)
    this.hostConns = new Map();
    // Guest maintains 1 connection to host
    this.guestConn = null;

    // Host-side per-slot remote input queues
    this.remoteInputs = {
      1: createEmptyRemoteInput(),
      2: createEmptyRemoteInput(),
      3: createEmptyRemoteInput()
    };

    this.pendingEvents = [];
    this.guestProjectileMeshes = [];
    this.lobbyHeartbeatTimer = null;

    // Callbacks injected by main.js
    this.onLobbyUpdated = null;
    this.onStartMatch = null;
    this.onBackToLobby = null;
    this.onRematch = null;
    this.onDisconnectNotice = null;
  }

  isOnline() {
    return gameState.mode === 'online' && this.active;
  }

  isHost() {
    return this.isOnline() && this.role === 'host';
  }

  isGuest() {
    return this.isOnline() && this.role === 'guest';
  }

  queueEvent(ev) {
    if (this.isHost()) {
      this.pendingEvents.push(ev);
    }
  }

  // Enter room: First user becomes Host (slot 0), subsequent users join as Guest (slots 1..3)
  enterRoom(roomCode, onStatus, onJoinedLobby, onError) {
    this.cleanup();
    this.roomCode = roomCode;
    const hostPeerId = `smash25d-star-${roomCode}-host`;

    if (typeof Peer === 'undefined') {
      onError('PeerJSライブラリの読み込みに失敗しました。通信環境を確認してください。');
      return;
    }

    onStatus(`ルーム ${roomCode} を確認中...`);

    const hostPeer = new Peer(hostPeerId, { debug: 0 });
    this.peer = hostPeer;

    hostPeer.on('open', () => {
      this.role = 'host';
      this.localSlot = 0;
      this.active = true;
      this.isMatchLocked = false;

      // Initialize online lobby with Host in Slot 0, others OFF (waiting for guests or CPU)
      lobbyState.stageId = lobbyState.stageId || 'battlefield';
      lobbyState.slots = [
        { slot: 0, type: 'human', label: '1P (HOST)', charId: 'balanced', cpuDiff: 'STRONG', connected: true },
        { slot: 1, type: 'off',   label: '2P',        charId: 'speed',    cpuDiff: 'STRONG', connected: false },
        { slot: 2, type: 'off',   label: '3P',        charId: 'power',    cpuDiff: 'STRONG', connected: false },
        { slot: 3, type: 'off',   label: '4P',        charId: 'floaty',   cpuDiff: 'STRONG', connected: false }
      ];

      hostPeer.on('connection', (conn) => this.handleHostIncomingConnection(conn));

      // Periodically sync lobby state so late/dropped UDP packets recover automatically
      this.lobbyHeartbeatTimer = setInterval(() => {
        if (this.isHost() && gameState.screen === 'lobby') {
          this.broadcastLobbyState();
        }
      }, 900);

      onJoinedLobby('host', 0, roomCode);
    });

    hostPeer.on('error', (err) => {
      if (err.type === 'unavailable-id') {
        hostPeer.destroy();
        this.role = 'guest';
        onStatus(`ホストへ接続中... (ルーム ${roomCode})`);

        const guestPeer = new Peer({ debug: 0 });
        this.peer = guestPeer;

        guestPeer.on('open', () => {
          const conn = guestPeer.connect(hostPeerId, {
            reliable: false,
            serialization: 'json'
          });
          this.guestConn = conn;
          this.setupGuestConnection(conn, roomCode, onStatus, onJoinedLobby, onError);
        });

        guestPeer.on('error', (gErr) => {
          onError(`接続エラー: ${gErr.type || '通信に失敗しました'}`);
        });
      } else {
        onError(`サーバー接続エラー: ${err.type || '時間をおいて再試行してください'}`);
      }
    });
  }

  handleHostIncomingConnection(conn) {
    let assignedSlot = -1;

    const tryAssign = () => {
      if (assignedSlot !== -1) return;

      if (this.isMatchLocked) {
        conn.send({ t: 'reject', reason: 'このルームはすでに対戦開始済みです。' });
        setTimeout(() => { try { conn.close(); } catch (e) {} }, 200);
        return;
      }

      // Prefer 'off' slots first, then 'cpu' slots if room has human openings
      let openSlot = lobbyState.slots.findIndex((s, idx) => idx > 0 && s.type === 'off');
      if (openSlot === -1) {
        openSlot = lobbyState.slots.findIndex((s, idx) => idx > 0 && s.type === 'cpu');
      }

      if (openSlot === -1) {
        conn.send({ t: 'reject', reason: 'ルームが満員です（最大4人まで）。' });
        setTimeout(() => { try { conn.close(); } catch (e) {} }, 200);
        return;
      }

      assignedSlot = openSlot;
      this.hostConns.set(assignedSlot, conn);
      this.remoteInputs[assignedSlot] = createEmptyRemoteInput();

      lobbyState.slots[assignedSlot].type = 'human';
      lobbyState.slots[assignedSlot].label = `${assignedSlot + 1}P (PLAYER)`;
      lobbyState.slots[assignedSlot].connected = true;

      conn.send({ t: 'assign', slotIndex: assignedSlot, lobby: lobbyState });
      this.broadcastLobbyState();
      if (this.onLobbyUpdated) this.onLobbyUpdated();
    };

    conn.on('open', () => {
      // Wait briefly for hello or assign immediately
      tryAssign();
    });

    conn.on('data', (msg) => {
      if (!msg || typeof msg !== 'object') return;

      if (msg.t === 'hello') {
        tryAssign();
        if (assignedSlot !== -1) {
          conn.send({ t: 'assign', slotIndex: assignedSlot, lobby: lobbyState });
        }
      } else if (msg.t === 'char' && assignedSlot !== -1) {
        if (CHARACTERS[msg.charId]) {
          lobbyState.slots[assignedSlot].charId = msg.charId;
          this.broadcastLobbyState();
          if (this.onLobbyUpdated) this.onLobbyUpdated();
        }
      } else if (msg.t === 'in' && assignedSlot !== -1) {
        this.applyRemoteInputPacket(assignedSlot, msg);
      } else if (msg.t === 'rematch_req') {
        if (this.onRematch) this.onRematch(true);
      }
    });

    const handleLeave = () => {
      if (assignedSlot === -1) return;
      if (this.hostConns.get(assignedSlot) === conn) {
        this.hostConns.delete(assignedSlot);
      }

      if (gameState.screen === 'lobby') {
        lobbyState.slots[assignedSlot].type = 'off';
        lobbyState.slots[assignedSlot].label = `${assignedSlot + 1}P`;
        lobbyState.slots[assignedSlot].connected = false;
        this.broadcastLobbyState();
        if (this.onLobbyUpdated) this.onLobbyUpdated();
      } else if (gameState.screen === 'battle') {
        // In-match disconnect: eliminate disconnected fighter so remaining players can keep playing
        const f = activeFighters.find((ft) => ft.slotIndex === assignedSlot);
        if (f && !f.eliminated) {
          f.eliminate();
          emitSound('ko');
          if (this.onDisconnectNotice) {
            this.onDisconnectNotice(`${assignedSlot + 1}P が切断しました（残りのメンバーで続行します）`, false);
          }
        }
        lobbyState.slots[assignedSlot].type = 'off';
        lobbyState.slots[assignedSlot].connected = false;
      }
    };

    conn.on('close', handleLeave);
    conn.on('error', handleLeave);
  }

  setupGuestConnection(conn, roomCode, onStatus, onJoinedLobby, onError) {
    let joined = false;
    let helloTimer = null;

    conn.on('open', () => {
      onStatus('ホストにスロット割り当てを要求中...');
      conn.send({ t: 'hello' });
      helloTimer = setInterval(() => {
        if (!joined && conn.open) conn.send({ t: 'hello' });
        else clearInterval(helloTimer);
      }, 350);
    });

    conn.on('data', (msg) => {
      if (!msg || typeof msg !== 'object') return;

      if (msg.t === 'reject') {
        clearInterval(helloTimer);
        onError(msg.reason || '入室できませんでした');
        this.cleanup();
        return;
      }

      if (msg.t === 'assign') {
        clearInterval(helloTimer);
        this.localSlot = msg.slotIndex;
        this.active = true;
        if (msg.lobby) {
          lobbyState.stageId = msg.lobby.stageId;
          lobbyState.slots = msg.lobby.slots;
        }
        if (!joined) {
          joined = true;
          onJoinedLobby('guest', this.localSlot, roomCode);
        }
        if (this.onLobbyUpdated) this.onLobbyUpdated();
      } else if (msg.t === 'lobby') {
        if (msg.lobby) {
          lobbyState.stageId = msg.lobby.stageId;
          lobbyState.slots = msg.lobby.slots;
          if (this.onLobbyUpdated) this.onLobbyUpdated();
        }
      } else if (msg.t === 'start') {
        if (msg.lobby) {
          lobbyState.stageId = msg.lobby.stageId;
          lobbyState.slots = msg.lobby.slots;
        }
        if (gameState.screen !== 'battle' && this.onStartMatch) {
          this.onStartMatch();
        }
      } else if (msg.t === 'back_lobby') {
        if (msg.lobby) {
          lobbyState.stageId = msg.lobby.stageId;
          lobbyState.slots = msg.lobby.slots;
        }
        if (this.onBackToLobby) this.onBackToLobby();
      } else if (msg.t === 'rematch') {
        if (this.onRematch) this.onRematch(false);
      } else if (msg.t === 'st') {
        // Auto-recover if guest missed 'start' packet
        if (gameState.screen !== 'battle' && this.onStartMatch) {
          if (msg.lb) {
            lobbyState.stageId = msg.lb.stageId;
            lobbyState.slots = msg.lb.slots;
          }
          this.onStartMatch();
        }
        this.applyHostStatePacket(msg);
      }
    });

    const handleHostLost = () => {
      clearInterval(helloTimer);
      if (!joined) {
        onError('ホストとの接続が切れました。ルーム番号を確認してください。');
        this.cleanup();
      } else if (this.active) {
        this.active = false;
        if (this.onDisconnectNotice) {
          this.onDisconnectNotice('ホスト（1P）との通信が切断されました', true);
        }
      }
    };

    conn.on('close', handleHostLost);
    conn.on('error', handleHostLost);
  }

  broadcast(payload) {
    if (!this.isHost()) return;
    for (const conn of this.hostConns.values()) {
      if (conn && conn.open) {
        conn.send(payload);
      }
    }
  }

  broadcastLobbyState() {
    this.broadcast({ t: 'lobby', lobby: lobbyState });
  }

  broadcastStartMatch() {
    this.isMatchLocked = true;
    const payload = { t: 'start', lobby: lobbyState };
    this.broadcast(payload);
    // Send a quick duplicate to guard against single UDP drop
    setTimeout(() => { if (this.isHost() && gameState.screen === 'battle') this.broadcast(payload); }, 120);
  }

  broadcastBackToLobby() {
    this.isMatchLocked = false;
    this.broadcast({ t: 'back_lobby', lobby: lobbyState });
  }

  broadcastRematch() {
    this.broadcast({ t: 'rematch' });
  }

  sendGuestCharSelect(charId) {
    if (this.isGuest() && this.guestConn && this.guestConn.open) {
      this.guestConn.send({ t: 'char', charId });
    }
  }

  sendGuestRematchRequest() {
    if (this.isGuest() && this.guestConn && this.guestConn.open) {
      this.guestConn.send({ t: 'rematch_req' });
    }
  }

  applyRemoteInputPacket(slotIndex, msg) {
    const ri = this.remoteInputs[slotIndex];
    if (!ri) return;
    ri.left = !!msg.l;
    ri.right = !!msg.r;
    ri.up = !!msg.u;
    ri.down = !!msg.d;
    ri.shield = !!msg.sh;
    ri.isDashing = !!msg.da;
    if (msg.jp) ri.jumpPressed = true;
    if (msg.dp) ri.downPressed = true;
    if (msg.ap) ri.attackPressed = true;
    if (msg.sp) ri.specialPressed = true;
    if (msg.gp) ri.grabPressed = true;
    if (msg.sm) ri.smashDir = msg.sm;
  }

  feedRemoteInputToFighter(fighter) {
    const ri = this.remoteInputs[fighter.slotIndex];
    if (!ri) return;
    fighter.input.left = ri.left;
    fighter.input.right = ri.right;
    fighter.input.up = ri.up;
    fighter.input.down = ri.down;
    fighter.input.shield = ri.shield;
    if (ri.isDashing) fighter.isDashing = true;
    else if (!ri.left && !ri.right) fighter.isDashing = false;

    if (ri.jumpPressed) fighter.input.jumpPressed = true;
    if (ri.downPressed) fighter.input.downPressed = true;
    if (ri.attackPressed) fighter.input.attackPressed = true;
    if (ri.specialPressed) fighter.input.specialPressed = true;
    if (ri.grabPressed) fighter.input.grabPressed = true;
    if (ri.smashDir) fighter.input.smashDir = ri.smashDir;

    ri.jumpPressed = false;
    ri.downPressed = false;
    ri.attackPressed = false;
    ri.specialPressed = false;
    ri.grabPressed = false;
    ri.smashDir = null;
  }

  sendGuestInput(localFighter) {
    if (!this.isGuest() || !this.guestConn || !this.guestConn.open || !localFighter) return;
    this.guestConn.send({
      t: 'in',
      l: localFighter.input.left ? 1 : 0,
      r: localFighter.input.right ? 1 : 0,
      u: localFighter.input.up ? 1 : 0,
      d: localFighter.input.down ? 1 : 0,
      sh: localFighter.input.shield ? 1 : 0,
      da: localFighter.isDashing ? 1 : 0,
      jp: localFighter.input.jumpPressed ? 1 : 0,
      dp: localFighter.input.downPressed ? 1 : 0,
      ap: localFighter.input.attackPressed ? 1 : 0,
      sp: localFighter.input.specialPressed ? 1 : 0,
      gp: localFighter.input.grabPressed ? 1 : 0,
      sm: localFighter.input.smashDir || null
    });
    localFighter.clearPressedInputs();
  }

  sendHostState() {
    if (!this.isHost()) return;
    // Only send data for active fighters (e.g. 2 players when only 2 are playing)
    const fightersData = activeFighters.map((f) => f.serializeState());
    const projData = projectiles.map((p) => ({
      x: Math.round(p.x * 100) / 100,
      y: Math.round(p.y * 100) / 100,
      r: p.radius,
      c: p.owner.accentColor
    }));

    this.broadcast({
      t: 'st',
      fs: fightersData,
      pr: projData,
      sh: Math.round(gameState.shakeIntensity * 100) / 100,
      go: gameState.gameOver ? 1 : 0,
      wn: gameState.winnerText || '',
      ev: this.pendingEvents
    });
    this.pendingEvents = [];
  }

  applyHostStatePacket(msg) {
    const dt = 1 / 60;
    if (Array.isArray(msg.fs)) {
      for (const s of msg.fs) {
        const f = activeFighters.find((ft) => ft.slotIndex === s.si);
        if (f) f.applySerializedState(s, dt);
      }
    }

    if (typeof msg.sh === 'number' && msg.sh > gameState.shakeIntensity) {
      gameState.shakeIntensity = msg.sh;
    }

    this.syncGuestProjectiles(msg.pr || []);

    if (Array.isArray(msg.ev)) {
      for (const ev of msg.ev) {
        if (ev.kind === 'sfx') sfx.playByName(ev.name, ev.arg1, ev.arg2);
        else if (ev.kind === 'vfx') {
          dispatchVFXLocal(ev.type, ev.x, ev.y, ev.color, ev.count, ev.scale);
        }
      }
    }

    updateHUD();

    if (msg.go && !gameState.gameOver) {
      gameState.gameOver = true;
      document.getElementById('winner-text').textContent = msg.wn || 'GAME SET!';
      document.getElementById('gameover-overlay').classList.remove('hidden');
    } else if (!msg.go && gameState.gameOver) {
      document.getElementById('gameover-overlay').classList.add('hidden');
      gameState.gameOver = false;
    }
  }

  syncGuestProjectiles(list) {
    while (this.guestProjectileMeshes.length < list.length) {
      const geo = new THREE.SphereGeometry(1, 12, 12);
      const mat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
      const mesh = new THREE.Mesh(geo, mat);
      scene.add(mesh);
      this.guestProjectileMeshes.push(mesh);
    }
    for (let i = 0; i < this.guestProjectileMeshes.length; i++) {
      const mesh = this.guestProjectileMeshes[i];
      if (i < list.length) {
        mesh.visible = true;
        mesh.position.set(list[i].x, list[i].y, 0.1);
        mesh.scale.setScalar(list[i].r || 0.28);
        mesh.material.color.setHex(list[i].c || 0x38bdf8);
      } else {
        mesh.visible = false;
      }
    }
  }

  cleanup() {
    clearInterval(this.lobbyHeartbeatTimer);
    this.lobbyHeartbeatTimer = null;
    this.active = false;
    this.role = null;
    this.localSlot = 0;
    this.isMatchLocked = false;
    this.pendingEvents = [];
    this.syncGuestProjectiles([]);

    for (const conn of this.hostConns.values()) {
      try { conn.close(); } catch (e) {}
    }
    this.hostConns.clear();

    if (this.guestConn) {
      try { this.guestConn.close(); } catch (e) {}
      this.guestConn = null;
    }
    if (this.peer) {
      try { this.peer.destroy(); } catch (e) {}
      this.peer = null;
    }
  }
}

const netManager = new StarWebRTCManager();
