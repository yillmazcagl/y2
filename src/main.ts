import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { SoundFX } from './audio/SoundFX';
import {
  CHARACTERS,
  CharacterId,
  GameMode,
  GameOutcome,
  LEVELS,
  PHYSICS,
} from './config/constants';
import { MonsterAI } from './entities/MonsterAI';
import { PartnerAI } from './entities/PartnerAI';
import { ViewModel } from './entities/ViewModel';
import {
  createPuzzleData,
  PlayerMoveState,
  PuzzleData,
  rayHitsCylinder,
  resolvePlayerCollisions,
  sanitizeOglusMessage,
  verifyColorSequence,
  verifyOrderedSwitch,
  verifySymbols,
  verifyWallCode,
} from './game/rules';
import { GameHUD } from './ui/HUD';
import { BuiltLevel, InteractableItem, buildLevel } from './world/LevelGenerator';
import { createMaterialBank, MaterialBank } from './world/ProceduralTex';
import { createPoolWater, PoolWater } from './world/WaterShader';

interface Particle {
  active: boolean;
  life: number;
  maxLife: number;
  vx: number;
  vy: number;
  vz: number;
}

const isSoftwareGl = (() => {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
})();

export class PoolroomsGame {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly mats: MaterialBank;
  private readonly water: PoolWater;
  private readonly monster: MonsterAI;
  private readonly partner: PartnerAI;
  private readonly viewModel = new ViewModel();
  private readonly sound = new SoundFX();
  private readonly hud: GameHUD;

  // Player & World lighting
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly keyDirLight: THREE.DirectionalLight;
  private readonly playerFlashlight: THREE.SpotLight;
  private readonly playerFlashTarget = new THREE.Object3D();

  // Pooled particle buffer (120 slots: water splashes + stun electric sparks)
  private readonly splashPts: THREE.Points;
  private readonly splashGeo: THREE.BufferGeometry;
  private readonly splashPositions: Float32Array;
  private readonly splashPool: Particle[] = [];

  private readonly sparkPts: THREE.Points;
  private readonly sparkGeo: THREE.BufferGeometry;
  private readonly sparkPositions: Float32Array;
  private readonly sparkPool: Particle[] = [];

  // Stun Gun electric arc line (120ms)
  private readonly arcLine: THREE.Line;
  private arcTimer = 0;

  // Game state
  private mode: GameMode = 'title';
  private outcome: GameOutcome = 'none';
  private seed = 84920173;
  private currentLevelNum = 1;
  private activeLevel: BuiltLevel | null = null;
  private puzzle: PuzzleData = createPuzzleData(1, this.seed);
  private playerChar: CharacterId = 'yilmaz';
  private player: PlayerMoveState = {
    x: 0,
    y: 0.72,
    z: 20,
    vx: 0,
    vy: 0,
    vz: 0,
    grounded: true,
    onWater: false,
  };
  private yaw = 0;
  private pitch = 0;
  private stamina = 100;
  private hasGun = false;
  private ammo = 0;
  private stunCooldown = 0;
  private waterAlertTimer = 0;
  private wasOnWater = false;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private hitstopTimer = 0;
  private trauma = 0;
  private footstepDist = 0;
  private oglusNextMsgTimer = 14;
  private elapsedTotal = 0;
  private runTime = 0;
  private deaths = 0;
  private stunsLanded = 0;
  private partnerSwitchTimer = 0;

  // Input tracking
  private readonly heldKeys = new Set<string>();
  private jumpJustPressed = false;
  private interactJustPressed = false;
  private fireJustPressed = false;
  private mobileSprintHeld = false;
  private isDraggingLook = false;
  private lastDragPos = { x: 0, y: 0 };

  // Pre-allocated scratch vectors (zero GC in loop)
  private readonly _fwd = new THREE.Vector3();
  private readonly _right = new THREE.Vector3();
  private readonly _camPos = new THREE.Vector3();
  private readonly _lookDir = new THREE.Vector3();

  private frameId = 0;
  private lastFrameTime = performance.now();
  private disposed = false;

  constructor(mount: HTMLElement, uiRoot: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.shadowMap.enabled = !isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.autoClear = false; // Dual-pass render for crisp depthClear viewmodel!
    this.renderer.setSize(mount.clientWidth || window.innerWidth, mount.clientHeight || window.innerHeight);
    mount.appendChild(this.renderer.domElement);

    // Studio PMREM environment so steel Dannio tanks, flashlight & Stun Gun gleam cleanly
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = envTex;
    this.viewModel.scene.environment = envTex;
    pmrem.dispose();

    const aspect = (mount.clientWidth || window.innerWidth) / Math.max(1, mount.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(PHYSICS.FOV, aspect, 0.1, 110);
    this.viewModel.setAspect(aspect);

    // Lighting rig (warm key vs cool turquoise Poolrooms hemisphere fill)
    this.hemiLight = new THREE.HemisphereLight(0xd7f5ee, 0x16443d, 0.95);
    this.scene.add(this.hemiLight);

    this.keyDirLight = new THREE.DirectionalLight(0xfff1d4, 1.25);
    this.keyDirLight.position.set(14, 24, 10);
    this.scene.add(this.keyDirLight);

    this.playerFlashlight = new THREE.SpotLight(0xe0f4ff, 4.2, 34, Math.PI / 4.8, 0.42, 1.3);
    this.scene.add(this.playerFlashlight, this.playerFlashTarget);
    this.playerFlashlight.target = this.playerFlashTarget;

    // Materials, Water Shader, Monster & Partner AI
    this.mats = createMaterialBank(this.renderer);
    this.water = createPoolWater(90, 96);
    this.scene.add(this.water.mesh);

    this.monster = new MonsterAI(this.mats.contactShadowTex);
    this.scene.add(this.monster.group);

    this.partner = new PartnerAI(this.mats.contactShadowTex);
    this.scene.add(this.partner.group);

    // Pooled particle systems (120 water splashes + 120 electric stun sparks)
    const count = 120;
    this.splashPositions = new Float32Array(count * 3);
    this.splashGeo = new THREE.BufferGeometry();
    this.splashGeo.setAttribute('position', new THREE.BufferAttribute(this.splashPositions, 3));
    const splashMat = new THREE.PointsMaterial({ color: 0xa5f3fc, size: 0.22, transparent: true, opacity: 0.9 });
    this.splashPts = new THREE.Points(this.splashGeo, splashMat);
    this.splashPts.frustumCulled = false;
    this.scene.add(this.splashPts);
    for (let i = 0; i < count; i++) {
      this.splashPositions[i * 3 + 1] = -99;
      this.splashPool.push({ active: false, life: 0, maxLife: 1, vx: 0, vy: 0, vz: 0 });
    }

    this.sparkPositions = new Float32Array(count * 3);
    this.sparkGeo = new THREE.BufferGeometry();
    this.sparkGeo.setAttribute('position', new THREE.BufferAttribute(this.sparkPositions, 3));
    const sparkMat = new THREE.PointsMaterial({ color: 0x38bdf8, size: 0.18, transparent: true, opacity: 0.95 });
    this.sparkPts = new THREE.Points(this.sparkGeo, sparkMat);
    this.sparkPts.frustumCulled = false;
    this.scene.add(this.sparkPts);
    for (let i = 0; i < count; i++) {
      this.sparkPositions[i * 3 + 1] = -99;
      this.sparkPool.push({ active: false, life: 0, maxLife: 0.6, vx: 0, vy: 0, vz: 0 });
    }

    // Stun gun electric arc zigzag line
    const arcGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(),
      new THREE.Vector3(),
      new THREE.Vector3(),
      new THREE.Vector3(),
      new THREE.Vector3(),
      new THREE.Vector3(),
    ]);
    this.arcLine = new THREE.Line(
      arcGeo,
      new THREE.LineBasicMaterial({ color: 0x7ce8ff, transparent: true, opacity: 0.95 }),
    );
    this.arcLine.visible = false;
    this.scene.add(this.arcLine);

    // HUD & UI Callbacks
    this.hud = new GameHUD(uiRoot, {
      onStart: (charId, lvl) => this.startGame(charId, lvl),
      onSelectChar: (charId) => {
        this.playerChar = charId;
        this.applyCharacterLighting();
      },
      onToggleMute: () => {
        const next = !this.sound.isMuted();
        this.sound.setMuted(next);
        this.hud.setMutedVisual(next);
      },
      onPauseToggle: () => this.togglePause(),
      onRestartLevel: () => this.loadLevel(this.currentLevelNum, false),
      onReturnTitle: () => this.returnToTitle(),
      onNextLevel: () => this.loadLevel(this.currentLevelNum + 1, false),
      onKeypadSubmit: (attempt) => {
        const ok = verifyWallCode(this.puzzle, attempt);
        this.sound.playSwitchClick(ok);
        if (ok) this.unlockDoorFeedback();
        return ok;
      },
      onSymbolSubmit: (attempt) => {
        const ok = verifySymbols(this.puzzle, attempt);
        this.sound.playSwitchClick(ok);
        if (ok) this.unlockDoorFeedback();
        return ok;
      },
      onColorSubmit: (attempt) => {
        const ok = verifyColorSequence(this.puzzle, attempt);
        this.sound.playSwitchClick(ok);
        if (ok) this.unlockDoorFeedback();
        return ok;
      },
      onTouchAction: (action, pressed) => {
        if (action === 'jump' && pressed) this.jumpJustPressed = true;
        if (action === 'interact' && pressed) this.interactJustPressed = true;
        if (action === 'fire' && pressed) this.fireJustPressed = true;
        if (action === 'sprint') this.mobileSprintHeld = pressed;
      },
    });

    this.loadLevel(1, true);
    this.applyCharacterLighting();
    this.attachEvents();

    // Support ?autostart=1 for instant automated or quick preview testing
    if (new URLSearchParams(window.location.search).get('autostart') === '1') {
      this.startGame(this.playerChar, 1);
    }

    // Paint the very first frame immediately so Title Screen opens live on Dannio Fabrikası
    this.updateSimulation(0.016);
    this.renderDualPass();

    this.scheduleNextFrame();
  }

  private applyCharacterLighting(): void {
    const cfg = CHARACTERS[this.playerChar];
    this.playerFlashlight.color.setHex(cfg.lightHex);
    this.viewModel.setCharacter(this.playerChar);
    this.partner.setCharacter(this.playerChar === 'yilmaz' ? 'fadime' : 'yilmaz');
  }

  private startGame(charId: CharacterId, levelNum: number): void {
    this.sound.unlock();
    this.playerChar = charId;
    this.deaths = 0;
    this.stunsLanded = 0;
    this.runTime = 0;
    this.applyCharacterLighting();
    this.loadLevel(levelNum, false);
    this.mode = 'playing';
    this.outcome = 'none';
    this.heldKeys.clear();
    this.hud.setMode('playing');
    this.triggerOglusBubble(this.activeLevel!.spec.oglusMainMessage);
  }

  private returnToTitle(): void {
    document.exitPointerLock?.();
    this.mode = 'title';
    this.outcome = 'none';
    this.heldKeys.clear();
    this.loadLevel(this.hud.getSelectedLevel(), true);
    this.hud.setMode('title');
  }

  private togglePause(): void {
    if (this.mode === 'playing') {
      document.exitPointerLock?.();
      this.mode = 'paused';
      this.heldKeys.clear();
      this.hud.setMode('paused');
    } else if (this.mode === 'paused') {
      this.mode = 'playing';
      this.lastFrameTime = performance.now();
      this.hud.setMode('playing');
    }
  }

  private loadLevel(levelNum: number, stayTitle: boolean): void {
    if (this.activeLevel) {
      this.scene.remove(this.activeLevel.group);
      this.activeLevel.disposables.forEach((d) => d.dispose());
    }

    this.currentLevelNum = Math.max(1, Math.min(LEVELS.length, levelNum));
    this.puzzle = createPuzzleData(this.currentLevelNum, this.seed);
    this.activeLevel = buildLevel(this.currentLevelNum, this.seed, this.puzzle, this.mats);
    this.scene.add(this.activeLevel.group);

    const spec = this.activeLevel.spec;
    this.scene.background = new THREE.Color(spec.bgColor);
    this.scene.fog = new THREE.FogExp2(spec.fogColor, spec.fogDensity);
    this.water.setTheme(spec.waterDeepColor, spec.waterShallowColor, spec.fogColor, spec.fogDensity);

    this.hemiLight.intensity = spec.ambientIntensity;
    this.keyDirLight.intensity = spec.ceilingLightIntensity;
    this.keyDirLight.color.setHex(spec.lightColor);
    this.sound.setAmbientIntensity(spec.theme === 'blackout', spec.theme === 'dannio_factory');

    // Reset player
    this.player.x = this.activeLevel.spawnPos.x;
    this.player.y = this.activeLevel.spawnPos.y;
    this.player.z = this.activeLevel.spawnPos.z;
    this.player.vx = 0;
    this.player.vy = 0;
    this.player.vz = 0;
    this.player.grounded = true;
    this.player.onWater = false;
    this.yaw = this.activeLevel.spawnYaw;
    this.pitch = -0.04;
    this.stamina = 100;
    this.hasGun = false;
    this.ammo = 0;
    this.stunCooldown = 0;
    this.waterAlertTimer = 0;
    this.wasOnWater = false;
    this.trauma = 0;
    this.partnerSwitchTimer = 0;
    this.oglusNextMsgTimer = 18;

    this.monster.reset(this.activeLevel.monsterSpawn, spec.monsterSpeed, spec.theme === 'final_arena');
    this.partner.reset(this.activeLevel.partnerSpawn, this.playerChar);

    if (!stayTitle) {
      this.mode = 'playing';
      this.outcome = 'none';
      this.hud.setMode('playing');
      this.triggerOglusBubble(spec.oglusMainMessage);
    }
  }

  private triggerOglusBubble(msg: string): void {
    const clean = sanitizeOglusMessage(msg);
    const spec = LEVELS[this.currentLevelNum - 1];
    this.hud.showOglusBubble(this.currentLevelNum, clean, spec.avatarAccent);
    if (this.mode === 'playing') {
      this.sound.playOglusBubbleChime();
    }
  }

  private unlockDoorFeedback(): void {
    this.puzzle.doorOpen = true;
    this.activeLevel?.openExitDoor();
    this.sound.playDoorOpen();
    this.triggerOglusBubble('Kapı açıldı! Çabuk geçin!');
  }

  private spawnSplashBurst(x: number, y: number, z: number, count = 26): void {
    let spawned = 0;
    for (let i = 0; i < this.splashPool.length && spawned < count; i++) {
      const p = this.splashPool[i];
      if (p.active) continue;
      p.active = true;
      p.maxLife = 0.45 + Math.random() * 0.45;
      p.life = p.maxLife;
      const ang = Math.random() * Math.PI * 2;
      const spd = 1.6 + Math.random() * 3.4;
      p.vx = Math.cos(ang) * spd;
      p.vy = 2.8 + Math.random() * 3.6;
      p.vz = Math.sin(ang) * spd;
      this.splashPositions[i * 3] = x + (Math.random() - 0.5) * 0.3;
      this.splashPositions[i * 3 + 1] = y + 0.08;
      this.splashPositions[i * 3 + 2] = z + (Math.random() - 0.5) * 0.3;
      spawned++;
    }
    this.splashGeo.attributes.position.needsUpdate = true;
  }

  private spawnSparkBurst(x: number, y: number, z: number, count = 24): void {
    let spawned = 0;
    for (let i = 0; i < this.sparkPool.length && spawned < count; i++) {
      const p = this.sparkPool[i];
      if (p.active) continue;
      p.active = true;
      p.maxLife = 0.25 + Math.random() * 0.35;
      p.life = p.maxLife;
      const ang = Math.random() * Math.PI * 2;
      const spd = 2.0 + Math.random() * 4.5;
      p.vx = Math.cos(ang) * spd;
      p.vy = (Math.random() - 0.2) * 4.2;
      p.vz = Math.sin(ang) * spd;
      this.sparkPositions[i * 3] = x;
      this.sparkPositions[i * 3 + 1] = y;
      this.sparkPositions[i * 3 + 2] = z;
      spawned++;
    }
    this.sparkGeo.attributes.position.needsUpdate = true;
  }

  private updateParticles(dt: number): void {
    let dirtyS = false;
    for (let i = 0; i < this.splashPool.length; i++) {
      const p = this.splashPool[i];
      if (!p.active) continue;
      p.life -= dt;
      dirtyS = true;
      if (p.life <= 0) {
        p.active = false;
        this.splashPositions[i * 3 + 1] = -99;
      } else {
        p.vy -= 14.0 * dt;
        this.splashPositions[i * 3] += p.vx * dt;
        this.splashPositions[i * 3 + 1] += p.vy * dt;
        this.splashPositions[i * 3 + 2] += p.vz * dt;
      }
    }
    if (dirtyS) this.splashGeo.attributes.position.needsUpdate = true;

    let dirtyK = false;
    for (let i = 0; i < this.sparkPool.length; i++) {
      const p = this.sparkPool[i];
      if (!p.active) continue;
      p.life -= dt;
      dirtyK = true;
      if (p.life <= 0) {
        p.active = false;
        this.sparkPositions[i * 3 + 1] = -99;
      } else {
        p.vy -= 8.5 * dt;
        this.sparkPositions[i * 3] += p.vx * dt;
        this.sparkPositions[i * 3 + 1] += p.vy * dt;
        this.sparkPositions[i * 3 + 2] += p.vz * dt;
      }
    }
    if (dirtyK) this.sparkGeo.attributes.position.needsUpdate = true;

    if (this.arcTimer > 0) {
      this.arcTimer -= dt;
      if (this.arcTimer <= 0) this.arcLine.visible = false;
    }
  }

  private fireStunGun(isPartnerAssist = false): void {
    if (!isPartnerAssist) {
      if (!this.hasGun || this.puzzle.carryingOglus || this.ammo <= 0 || this.stunCooldown > 0) return;
      this.ammo -= 1;
      this.stunCooldown = PHYSICS.STUN_COOLDOWN;
      this.viewModel.triggerFireRecoil();
    }

    const origin = isPartnerAssist
      ? new THREE.Vector3(this.partner.group.position.x, this.partner.group.position.y + 1.2, this.partner.group.position.z)
      : this.camera.position.clone();

    const dir = new THREE.Vector3();
    if (isPartnerAssist) {
      dir.subVectors(
        new THREE.Vector3(this.monster.group.position.x, 1.4, this.monster.group.position.z),
        origin,
      ).normalize();
    } else {
      this.camera.getWorldDirection(dir);
    }

    const hitDist = rayHitsCylinder(
      origin.x,
      origin.y,
      origin.z,
      dir.x,
      dir.y,
      dir.z,
      this.monster.group.position.x,
      0,
      this.monster.group.position.z,
      PHYSICS.STUN_HIT_RADIUS,
      2.6,
      PHYSICS.STUN_RANGE,
    );

    const endPt = origin.clone().addScaledVector(dir, hitDist ?? 18);
    // Zigzag lightning arc
    const posAttr = this.arcLine.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < 6; i++) {
      const t = i / 5;
      const jitter = i === 0 || i === 5 ? 0 : 0.24;
      posAttr.setXYZ(
        i,
        THREE.MathUtils.lerp(origin.x, endPt.x, t) + (Math.random() - 0.5) * jitter,
        THREE.MathUtils.lerp(origin.y, endPt.y, t) + (Math.random() - 0.5) * jitter,
        THREE.MathUtils.lerp(origin.z, endPt.z, t) + (Math.random() - 0.5) * jitter,
      );
    }
    posAttr.needsUpdate = true;
    this.arcLine.visible = true;
    this.arcTimer = 0.14;

    if (hitDist !== null) {
      this.monster.applyStun(PHYSICS.STUN_DURATION);
      this.stunsLanded += 1;
      this.hitstopTimer = 0.045;
      this.trauma = Math.min(1, this.trauma + 0.32);
      this.spawnSparkBurst(endPt.x, endPt.y, endPt.z, 26);
      this.sound.playStunFire(true);
      if (isPartnerAssist) {
        this.triggerOglusBubble('Eşin onu durdurdu! Koş!');
      }
    } else {
      this.spawnSparkBurst(endPt.x, endPt.y, endPt.z, 10);
      this.sound.playStunFire(false);
    }
  }

  private findClosestInteractable(): InteractableItem | null {
    if (!this.activeLevel) return null;
    let best: InteractableItem | null = null;
    let bestDist = Infinity;
    for (const item of this.activeLevel.interactables) {
      if (item.used) continue;
      if (item.type === 'exit_door' && !this.puzzle.doorOpen && this.currentLevelNum !== 7) continue;
      if (item.type === 'exit_door' && this.currentLevelNum === 7 && !this.puzzle.carryingOglus) continue;
      const d = Math.hypot(item.pos.x - this.player.x, item.pos.z - this.player.z);
      if (d <= item.radius && d < bestDist) {
        best = item;
        bestDist = d;
      }
    }
    return best;
  }

  private handleInteract(item: InteractableItem): void {
    switch (item.type) {
      case 'keycard':
        item.used = true;
        if (item.mesh) item.mesh.visible = false;
        this.puzzle.keycardCollected = true;
        this.sound.playSwitchClick(true);
        this.unlockDoorFeedback();
        break;
      case 'switch_a':
      case 'switch_b': {
        if (item.type === 'switch_a') this.puzzle.switchA = true;
        else this.puzzle.switchB = true;
        item.used = true;
        if (item.leverMesh) item.leverMesh.rotation.x = 0.65;
        if (item.beaconMat) {
          item.beaconMat.color.setHex(0x69f0ae);
          item.beaconMat.emissive.setHex(0x00e676);
        }
        if (item.beaconLight) item.beaconLight.color.setHex(0x69f0ae);
        this.sound.playSwitchClick(true);
        // Helpful AI Partner pulls the second switch smoothly if player hits one!
        if (this.puzzle.switchA && this.puzzle.switchB) {
          this.unlockDoorFeedback();
        } else {
          this.partnerSwitchTimer = 1.6;
          this.triggerOglusBubble('Süper! Diğer şalteri eşin açıyor!');
        }
        break;
      }
      case 'gun_pickup':
        item.used = true;
        if (item.mesh) item.mesh.visible = false;
        this.hasGun = true;
        this.ammo += this.activeLevel!.spec.startingAmmo;
        this.sound.playSwitchClick(true);
        this.triggerOglusBubble('Şok tabancası hazır! Sol Tık / F ile ateş et!');
        break;
      case 'ammo_pickup':
        item.used = true;
        if (item.mesh) item.mesh.visible = false;
        this.ammo += 2;
        this.sound.playSwitchClick(true);
        break;
      case 'keypad':
        this.hud.openKeypadPuzzle(this.puzzle);
        break;
      case 'symbol_panel':
        this.hud.openSymbolPuzzle(this.puzzle);
        break;
      case 'color_panel':
        this.puzzle.colorSeen = true;
        this.hud.openColorPuzzle(this.puzzle);
        break;
      case 'ordered_switch': {
        const res = verifyOrderedSwitch(this.puzzle, item.switchNumber ?? 1);
        if (res === 'wrong') {
          this.sound.playSwitchClick(false);
          this.trauma = Math.min(1, this.trauma + 0.3);
          this.triggerOglusBubble('Sıra yanlış! I → II → III olmalı!');
          this.activeLevel?.interactables.forEach((it) => {
            if (it.type === 'ordered_switch') {
              it.used = false;
              if (it.leverMesh) it.leverMesh.rotation.x = -0.5;
            }
          });
        } else {
          item.used = true;
          if (item.leverMesh) item.leverMesh.rotation.x = 0.65;
          this.sound.playSwitchClick(true);
          // Turn up emergency lighting per switch!
          this.hemiLight.intensity += 0.22;
          if (res === 'complete') {
            this.unlockDoorFeedback();
          }
        }
        break;
      }
      case 'oglus_pickup':
        item.used = true;
        if (item.mesh) item.mesh.visible = false;
        this.puzzle.carryingOglus = true;
        this.puzzle.doorOpen = true;
        this.monster.alwaysChase = true;
        this.monster.triggerWaterAlert();
        this.sound.playDoorOpen();
        this.triggerOglusBubble('Beni sıkı tutun, ışıklı kapıya koşun!');
        break;
      case 'exit_door':
        if (this.currentLevelNum >= 7 && this.puzzle.carryingOglus) {
          // FINAL VICTORY!
          document.exitPointerLock?.();
          this.sound.playVictoryChord();
          this.mode = 'gameover';
          this.outcome = 'victory';
          this.hud.setMode('gameover', 'victory', {
            time: this.runTime,
            level: 7,
            deaths: this.deaths,
            stuns: this.stunsLanded,
          });
        } else if (this.puzzle.doorOpen) {
          this.sound.playVictoryChord();
          this.loadLevel(this.currentLevelNum + 1, false);
        }
        break;
    }
  }

  private updateSimulation(dt: number): void {
    this.elapsedTotal += dt;
    this.water.update(dt, this.elapsedTotal);
    this.updateParticles(dt);

    if (!this.activeLevel) return;

    // ── TITLE SCREEN: Live atmospheric camera tour inside Dannio Fabrikası! ──
    if (this.mode === 'title') {
      this.partner.group.visible = false;
      const t = this.elapsedTotal * 0.14;
      const cx = 3.2 + Math.sin(t) * 2.4;
      const cz = 22.8 - Math.cos(t * 0.7) * 1.4;
      this.camera.position.set(cx, 3.05 + Math.sin(t * 2) * 0.12, cz);
      this.camera.lookAt(-1.2 + Math.sin(t * 0.6) * 1.5, 2.35, 3.0);
      this.playerFlashlight.position.copy(this.camera.position);
      this.playerFlashTarget.position.set(0, 1.8, 3.5);
      this.monster.update(dt, this.camera.position, true, () => {}, () => {});
      this.activeLevel.update(this.elapsedTotal, dt, false);
      return;
    }

    this.partner.group.visible = true;

    if (this.mode !== 'playing') return;

    this.runTime += dt;
    this.stunCooldown = Math.max(0, this.stunCooldown - dt);
    this.waterAlertTimer = Math.max(0, this.waterAlertTimer - dt);
    this.trauma = Math.max(0, this.trauma - dt * 1.4);

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      return;
    }

    // Periodic Oğluş non-blocking speech bubble (every 28–44s)
    this.oglusNextMsgTimer -= dt;
    if (this.oglusNextMsgTimer <= 0) {
      const extras = this.activeLevel.spec.oglusExtraMessages;
      const pick = extras[Math.floor(Math.random() * extras.length)] ?? this.activeLevel.spec.oglusMainMessage;
      this.triggerOglusBubble(pick);
      this.oglusNextMsgTimer =
        PHYSICS.OGLU_MSG_INTERVAL_MIN +
        Math.random() * (PHYSICS.OGLU_MSG_INTERVAL_MAX - PHYSICS.OGLU_MSG_INTERVAL_MIN);
    }

    // Auto-complete Level 2 second switch via AI partner after short delay
    if (this.partnerSwitchTimer > 0) {
      this.partnerSwitchTimer -= dt;
      if (this.partnerSwitchTimer <= 0 && !this.puzzle.doorOpen) {
        const other = this.activeLevel.interactables.find(
          (i) => (i.type === 'switch_a' || i.type === 'switch_b') && !i.used,
        );
        if (other) {
          other.used = true;
          if (other.leverMesh) other.leverMesh.rotation.x = 0.65;
          if (other.beaconMat) {
            other.beaconMat.color.setHex(0x69f0ae);
            other.beaconMat.emissive.setHex(0x00e676);
          }
          this.puzzle.switchA = true;
          this.puzzle.switchB = true;
          this.unlockDoorFeedback();
        }
      }
    }

    // Consume mobile look pad + keyboard Arrow turn
    if (!this.hud.isPuzzleOpen()) {
      const mLook = this.hud.consumeLookDelta();
      this.yaw -= mLook.dx * 0.0045;
      this.pitch = THREE.MathUtils.clamp(this.pitch - mLook.dy * 0.0038, -1.32, 1.32);

      if (this.heldKeys.has('ArrowLeft')) this.yaw += 2.0 * dt;
      if (this.heldKeys.has('ArrowRight')) this.yaw -= 2.0 * dt;
    }

    // Movement input (WASD + Arrows + mobile joystick)
    let moveFwd = 0;
    let moveRight = 0;
    if (!this.hud.isPuzzleOpen()) {
      if (this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp')) moveFwd += 1;
      if (this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown')) moveFwd -= 1;
      if (this.heldKeys.has('KeyD')) moveRight += 1;
      if (this.heldKeys.has('KeyA')) moveRight -= 1;
      moveFwd -= this.hud.mobileInput.moveY;
      moveRight += this.hud.mobileInput.moveX;
    }

    const inputLen = Math.hypot(moveFwd, moveRight);
    if (inputLen > 1) {
      moveFwd /= inputLen;
      moveRight /= inputLen;
    }

    const wantsSprint =
      (this.heldKeys.has('ShiftLeft') || this.heldKeys.has('ShiftRight') || this.mobileSprintHeld) &&
      inputLen > 0.1 &&
      this.stamina > 2 &&
      !this.puzzle.carryingOglus;

    let speed: number = PHYSICS.WALK_SPEED;
    if (this.puzzle.carryingOglus) {
      speed = PHYSICS.CARRY_SPEED;
    } else if (wantsSprint) {
      speed = PHYSICS.SPRINT_SPEED;
      this.stamina = Math.max(0, this.stamina - PHYSICS.STAMINA_DRAIN * dt);
    } else {
      this.stamina = Math.min(100, this.stamina + PHYSICS.STAMINA_REGEN * dt);
    }

    this._fwd.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    this._right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    this.player.vx = (this._fwd.x * moveFwd + this._right.x * moveRight) * speed;
    this.player.vz = (this._fwd.z * moveFwd + this._right.z * moveRight) * speed;

    // Coyote time + Jump buffering
    if (this.player.grounded) this.coyoteTimer = PHYSICS.COYOTE_TIME;
    else this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);

    if (this.jumpJustPressed) {
      this.jumpBufferTimer = PHYSICS.JUMP_BUFFER;
      this.jumpJustPressed = false;
    } else {
      this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    }

    if (this.jumpBufferTimer > 0 && this.coyoteTimer > 0 && !this.hud.isPuzzleOpen()) {
      this.player.vy = PHYSICS.JUMP_VEL;
      this.player.grounded = false;
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;
      this.sound.playJump();
    }

    // Apply gravity & integrate position
    this.player.vy += PHYSICS.GRAVITY * dt;
    this.player.x += this.player.vx * dt;
    this.player.y += this.player.vy * dt;
    this.player.z += this.player.vz * dt;

    const { hitFloor, touchedWater } = resolvePlayerCollisions(this.player, this.activeLevel.grid);
    if (hitFloor) {
      this.sound.playLand();
      this.trauma = Math.min(1, this.trauma + 0.08);
    }

    // ── RULE #1: SUYA DEĞME! ──
    if (touchedWater) {
      this.water.triggerRipple(this.player.x, this.player.z, 1.35);
      this.monster.triggerWaterAlert();
      this.waterAlertTimer = 1.6;
      if (!this.wasOnWater) {
        this.spawnSplashBurst(this.player.x, 0.0, this.player.z, 28);
        this.sound.playWaterSplashDanger();
        this.trauma = Math.min(1, this.trauma + 0.58);
      }
    }
    this.wasOnWater = touchedWater;

    // Footstep sound & viewmodel bobbing
    const horizSpeed = Math.hypot(this.player.vx, this.player.vz);
    if (this.player.grounded && horizSpeed > 0.4) {
      this.footstepDist += horizSpeed * dt;
      if (this.footstepDist > (wantsSprint ? 1.85 : 2.25)) {
        this.footstepDist = 0;
        this.sound.playFootstep(touchedWater);
      }
    }

    // Fire Stun Gun
    if (this.fireJustPressed) {
      this.fireJustPressed = false;
      if (!this.hud.isPuzzleOpen()) this.fireStunGun(false);
    }

    // Context interaction
    const closest = this.findClosestInteractable();
    if (this.interactJustPressed) {
      this.interactJustPressed = false;
      if (closest && !this.hud.isPuzzleOpen()) {
        this.handleInteract(closest);
      }
    }
    // Auto-step into open exit door when walking straight into it
    if (closest && closest.type === 'exit_door' && Math.hypot(closest.pos.x - this.player.x, closest.pos.z - this.player.z) < 2.2) {
      this.handleInteract(closest);
    }

    // Position camera + trauma shake
    const shakeAmt = this.trauma * this.trauma * 0.085;
    const shakeX = (Math.random() - 0.5) * shakeAmt;
    const shakeY = (Math.random() - 0.5) * shakeAmt;

    this._camPos.set(this.player.x + shakeX, this.player.y + PHYSICS.EYE_HEIGHT + shakeY, this.player.z);
    this.camera.position.copy(this._camPos);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.x = this.pitch;

    // Sync player flashlight
    this.camera.getWorldDirection(this._lookDir);
    this.playerFlashlight.position.copy(this._camPos);
    this.playerFlashTarget.position.copy(this._camPos).addScaledVector(this._lookDir, 12);

    // Update Monster AI & Partner AI
    this.monster.update(
      dt,
      this._camPos,
      false,
      (intensity) => this.sound.playMonsterScreech(intensity),
      () => {
        document.exitPointerLock?.();
        this.deaths += 1;
        this.sound.playMonsterScreech(1.0);
        this.trauma = 1.0;
        this.mode = 'gameover';
        this.outcome = 'caught';
        this.hud.setMode('gameover', 'caught', {
          time: this.runTime,
          level: this.currentLevelNum,
          deaths: this.deaths,
          stuns: this.stunsLanded,
        });
      },
    );

    this.partner.update(
      dt,
      this._camPos,
      this.monster.group.position,
      this.puzzle.carryingOglus,
      () => this.fireStunGun(true),
    );

    // Update level animations & dual-pass viewmodel
    this.activeLevel.update(this.elapsedTotal, dt, this.puzzle.doorOpen);
    this.viewModel.update(dt, horizSpeed, this.hasGun, this.puzzle.carryingOglus, this.ammo);

    // Update HUD smoothly
    const partnerCfg = CHARACTERS[this.partner.getPartnerId()];
    this.hud.update(dt, {
      level: this.currentLevelNum,
      levelTitle: this.activeLevel.spec.title,
      elapsed: this.runTime,
      stamina: this.stamina,
      waterAlertTimer: this.waterAlertTimer,
      stunTimer: this.monster.stunTimer,
      prompt: closest ? closest.label : null,
      hasGun: this.hasGun,
      carryingOglus: this.puzzle.carryingOglus,
      ammo: this.ammo,
      puzzle: this.puzzle,
      partnerName: partnerCfg.name,
      partnerTemp: partnerCfg.lightTemp,
    });
  }

  private renderDualPass(): void {
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
    if (this.mode === 'playing') {
      this.renderer.clearDepth();
      this.renderer.render(this.viewModel.scene, this.viewModel.camera);
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || !gl.fenceSync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    const tick = () => {
      if (this.disposed) return;
      const now = performance.now();
      const rawDt = (now - this.lastFrameTime) / 1000;
      this.lastFrameTime = now;
      const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

      this.updateSimulation(dt);
      this.renderDualPass();

      if (isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (isSoftwareGl) {
      this.afterDraw(tick);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  private attachEvents(): void {
    const onResize = () => {
      const w = window.innerWidth;
      const h = Math.max(1, window.innerHeight);
      this.renderer.setSize(w, h);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.viewModel.setAspect(w / h);
    };
    window.addEventListener('resize', onResize);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'ArrowDown' || e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
        if (this.mode === 'playing') e.preventDefault();
      }
      if (this.mode === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        this.startGame(this.hud.getSelectedChar(), this.hud.getSelectedLevel());
        return;
      }
      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (this.hud.isPuzzleOpen()) {
          this.hud.closePuzzleModal();
          return;
        }
        if (this.mode === 'playing' || this.mode === 'paused') {
          this.togglePause();
        }
        return;
      }
      if (e.code === 'KeyM') {
        const next = !this.sound.isMuted();
        this.sound.setMuted(next);
        this.hud.setMutedVisual(next);
        return;
      }
      if (this.mode === 'playing') {
        if (e.code === 'Space' && !e.repeat) this.jumpJustPressed = true;
        if (e.code === 'KeyE' && !e.repeat) this.interactJustPressed = true;
        if (e.code === 'KeyF' && !e.repeat) this.fireJustPressed = true;
      }
      this.heldKeys.add(e.code);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      this.heldKeys.delete(e.code);
    };

    const onBlur = () => {
      this.heldKeys.clear();
      this.isDraggingLook = false;
      this.mobileSprintHeld = false;
    };

    // Mouse look: supports both PointerLock (FPS feel) AND fallback click-drag look
    const canvas = this.renderer.domElement;
    canvas.addEventListener('pointerdown', (e) => {
      if (this.mode !== 'playing' || this.hud.isPuzzleOpen()) return;
      this.sound.unlock();
      if (e.button === 0 && e.pointerType === 'mouse') {
        if (document.pointerLockElement === canvas) {
          this.fireJustPressed = true;
        } else {
          this.isDraggingLook = true;
          this.lastDragPos = { x: e.clientX, y: e.clientY };
          if (!isSoftwareGl) {
            try {
              void canvas.requestPointerLock?.();
            } catch {
              // fallback drag-look remains active
            }
          }
        }
      }
    });

    window.addEventListener('pointermove', (e) => {
      if (this.mode !== 'playing' || this.hud.isPuzzleOpen()) return;
      if (document.pointerLockElement === canvas) {
        this.yaw -= e.movementX * 0.0024;
        this.pitch = THREE.MathUtils.clamp(this.pitch - e.movementY * 0.0022, -1.32, 1.32);
      } else if (this.isDraggingLook) {
        const dx = e.clientX - this.lastDragPos.x;
        const dy = e.clientY - this.lastDragPos.y;
        this.lastDragPos = { x: e.clientX, y: e.clientY };
        this.yaw -= dx * 0.004;
        this.pitch = THREE.MathUtils.clamp(this.pitch - dy * 0.0036, -1.32, 1.32);
      }
    });

    window.addEventListener('pointerup', () => {
      this.isDraggingLook = false;
    });

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onBlur);
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.mats.dispose();
    this.water.dispose();
    this.monster.dispose();
    this.partner.dispose();
    this.sound.dispose();
    this.renderer.dispose();
  }
}
