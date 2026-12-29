import * as THREE from 'three';
import { MonsterFSM, PHYSICS } from '../config/constants';
import { stepMonsterFSM } from '../game/rules';

/**
 * Tall (2.4m) obsidian wet humanoid Poolrooms entity blending Video 1's iconic
 * split-jaw petal head & pale pinhole eyes with Video 2's elongated lanky silhouette.
 */
export class MonsterAI {
  readonly group = new THREE.Group();
  fsm: MonsterFSM = 'DORMANT';
  stunTimer = 0;
  calmTimer = 0;
  baseSpeed = 6.4;
  alwaysChase = false;

  private readonly bodyRoot = new THREE.Group();
  private readonly torso = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly armL = new THREE.Group();
  private readonly armR = new THREE.Group();
  private readonly legL = new THREE.Group();
  private readonly legR = new THREE.Group();
  private readonly jawTop: THREE.Mesh;
  private readonly jawBot: THREE.Mesh;
  private readonly eyeMat: THREE.MeshStandardMaterial;
  private readonly bodyMat: THREE.MeshStandardMaterial;
  private readonly sparkLight: THREE.PointLight;
  private readonly contactShadow: THREE.Mesh;

  private waterTriggered = false;
  private animPhase = 0;
  private screechCooldown = 0;
  private hitFlash = 0;
  private readonly disposables: Array<{ dispose: () => void }> = [];

  constructor(contactShadowTex: THREE.Texture) {
    this.group.name = 'PoolroomsMonster';
    this.group.add(this.bodyRoot);

    this.bodyMat = new THREE.MeshStandardMaterial({
      color: 0x0b0f12,
      roughness: 0.16,
      metalness: 0.18,
    });
    const innerMawMat = new THREE.MeshStandardMaterial({
      color: 0xc2c8c4,
      emissive: 0x1a1e1d,
      roughness: 0.48,
      metalness: 0.05,
    });
    this.eyeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xe8fffb,
      emissiveIntensity: 3.4,
      roughness: 0.08,
    });
    this.disposables.push(this.bodyMat, innerMawMat, this.eyeMat);

    // Contact shadow disc grounded under feet
    const shGeo = new THREE.CircleGeometry(0.95, 20);
    const shMat = new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    this.contactShadow = new THREE.Mesh(shGeo, shMat);
    this.contactShadow.rotation.x = -Math.PI / 2;
    this.contactShadow.position.y = 0.04;
    this.group.add(this.contactShadow);
    this.disposables.push(shGeo, shMat);

    // Legs (lanky!)
    const legGeo = new THREE.CapsuleGeometry(0.085, 0.92, 5, 10);
    this.disposables.push(legGeo);
    this.legL.position.set(-0.22, 1.08, 0);
    const lMesh = new THREE.Mesh(legGeo, this.bodyMat);
    lMesh.position.y = -0.46;
    this.legL.add(lMesh);
    this.bodyRoot.add(this.legL);

    this.legR.position.set(0.22, 1.08, 0);
    const rMesh = new THREE.Mesh(legGeo, this.bodyMat);
    rMesh.position.y = -0.46;
    this.legR.add(rMesh);
    this.bodyRoot.add(this.legR);

    // Torso / sunken ribcage
    this.torso.position.set(0, 1.12, 0);
    this.bodyRoot.add(this.torso);

    const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.24, 0.28), this.bodyMat);
    this.torso.add(pelvis);
    const ribs = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.16, 0.72, 10), this.bodyMat);
    ribs.position.set(0, 0.48, 0.04);
    this.torso.add(ribs);
    const shoulders = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.18, 0.3), this.bodyMat);
    shoulders.position.set(0, 0.84, 0.06);
    this.torso.add(shoulders);

    // Elongated arms + sharp fingers
    const armGeo = new THREE.CapsuleGeometry(0.068, 1.05, 5, 10);
    const clawGeo = new THREE.ConeGeometry(0.032, 0.28, 5);
    this.disposables.push(armGeo, clawGeo);

    for (const [grp, side] of [[this.armL, -1], [this.armR, 1]] as const) {
      grp.position.set(side * 0.44, 0.82, 0.05);
      const mesh = new THREE.Mesh(armGeo, this.bodyMat);
      mesh.position.y = -0.58;
      grp.add(mesh);
      for (const fi of [-0.04, 0, 0.04]) {
        const claw = new THREE.Mesh(clawGeo, this.bodyMat);
        claw.position.set(fi, -1.2, 0.05);
        claw.rotation.x = Math.PI + 0.25;
        grp.add(claw);
      }
      this.torso.add(grp);
    }

    // Iconic dramatic split-jaw head (Video 1 inspiration!)
    this.head.position.set(0, 1.05, 0.14);
    this.torso.add(this.head);

    const skullCore = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 12), this.bodyMat);
    this.head.add(skullCore);

    // Inner bright serrated maw ring
    const mawRing = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.048, 8, 16), innerMawMat);
    mawRing.position.set(0, 0.02, 0.2);
    this.head.add(mawRing);
    const mawVoid = new THREE.Mesh(
      new THREE.CircleGeometry(0.16, 12),
      new THREE.MeshBasicMaterial({ color: 0x030506 }),
    );
    mawVoid.position.set(0, 0.02, 0.19);
    this.head.add(mawVoid);

    // Wide pale-edged petal flaps that flare open during SPRINT_CHASE!
    const petalGeo = new THREE.BoxGeometry(0.36, 0.42, 0.12);
    this.jawTop = new THREE.Mesh(petalGeo, innerMawMat);
    this.jawTop.position.set(0, 0.24, 0.16);
    this.jawTop.rotation.x = -0.55;
    this.head.add(this.jawTop);

    this.jawBot = new THREE.Mesh(petalGeo, innerMawMat);
    this.jawBot.position.set(0, -0.22, 0.16);
    this.jawBot.rotation.x = 0.55;
    this.head.add(this.jawBot);

    const cheekL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.48, 0.24), innerMawMat);
    cheekL.position.set(-0.27, 0.02, 0.14);
    cheekL.rotation.y = -0.5;
    this.head.add(cheekL);
    const cheekR = cheekL.clone();
    cheekR.position.x = 0.27;
    cheekR.rotation.y = 0.5;
    this.head.add(cheekR);

    // Pinpoint pale glowing eyes visible in blackout level 4!
    const eyeGeo = new THREE.SphereGeometry(0.036, 8, 8);
    const eyeL = new THREE.Mesh(eyeGeo, this.eyeMat);
    eyeL.position.set(-0.08, 0.08, 0.28);
    this.head.add(eyeL);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.08;
    this.head.add(eyeR);
    this.disposables.push(petalGeo, eyeGeo);

    // Electric stun spark light
    this.sparkLight = new THREE.PointLight(0x38bdf8, 0, 10, 1.5);
    this.sparkLight.position.set(0, 1.8, 0.4);
    this.group.add(this.sparkLight);
  }

  reset(pos: THREE.Vector3, baseSpeed: number, alwaysChase: boolean): void {
    this.group.position.copy(pos);
    this.baseSpeed = baseSpeed;
    this.alwaysChase = alwaysChase;
    this.fsm = alwaysChase ? 'SPRINT_CHASE' : 'DORMANT';
    this.stunTimer = 0;
    this.calmTimer = alwaysChase ? 999 : 0;
    this.waterTriggered = false;
    this.hitFlash = 0;
    this.screechCooldown = 0;
    this.sparkLight.intensity = 0;
    this.bodyMat.emissive.setHex(0x000000);
  }

  triggerWaterAlert(): void {
    if (this.fsm === 'KILL_CAPTURE') return;
    this.waterTriggered = true;
    this.calmTimer = 8.0;
    if (this.fsm !== 'STUNNED') {
      this.fsm = 'SPRINT_CHASE';
    }
  }

  applyStun(duration: number = PHYSICS.STUN_DURATION): void {
    this.stunTimer = duration;
    this.fsm = 'STUNNED';
    this.hitFlash = 0.14;
  }

  update(
    dt: number,
    playerPos: THREE.Vector3,
    isTitleMode: boolean,
    onScreech: (intensity: number) => void,
    onCapture: () => void,
  ): void {
    this.screechCooldown = Math.max(0, this.screechCooldown - dt);
    if (this.stunTimer > 0) this.stunTimer = Math.max(0, this.stunTimer - dt);
    if (!this.alwaysChase && this.calmTimer > 0) {
      this.calmTimer = Math.max(0, this.calmTimer - dt);
      if (this.calmTimer <= 0) this.waterTriggered = false;
    }

    if (this.hitFlash > 0) {
      this.hitFlash = Math.max(0, this.hitFlash - dt);
      this.bodyMat.emissive.setHex(0x38bdf8);
      this.bodyMat.emissiveIntensity = 1.6;
    } else if (this.fsm === 'STUNNED') {
      const flicker = Math.sin(performance.now() * 0.045) > 0 ? 0.55 : 0.08;
      this.bodyMat.emissive.setHex(0x0ea5e9);
      this.bodyMat.emissiveIntensity = flicker;
      this.sparkLight.intensity = flicker * 7.5;
    } else {
      this.bodyMat.emissive.setHex(0x000000);
      this.bodyMat.emissiveIntensity = 0;
      this.sparkLight.intensity = 0;
    }

    // Idle atmospheric swaying on Title Screen
    if (isTitleMode) {
      this.animPhase += dt * 1.4;
      this.torso.rotation.z = Math.sin(this.animPhase) * 0.07;
      this.head.rotation.y = Math.sin(this.animPhase * 0.7) * 0.25;
      this.armL.rotation.x = Math.sin(this.animPhase) * 0.14;
      this.armR.rotation.x = -Math.sin(this.animPhase) * 0.14;
      this.jawTop.rotation.x = -0.55;
      this.jawBot.rotation.x = 0.55;
      return;
    }

    const dx = playerPos.x - this.group.position.x;
    const dz = playerPos.z - this.group.position.z;
    const dist = Math.hypot(dx, dz);

    const prevFsm = this.fsm;
    this.fsm = stepMonsterFSM({
      fsm: this.fsm,
      waterTriggered: this.waterTriggered,
      alwaysChase: this.alwaysChase,
      distToPlayer: dist,
      stunTimer: this.stunTimer,
      calmTimer: this.calmTimer,
      hasLineOfSight: dist < 24,
    });

    if (this.fsm === 'SPRINT_CHASE' && prevFsm !== 'SPRINT_CHASE' && this.screechCooldown <= 0) {
      onScreech(Math.max(0.35, Math.min(1.0, 1 - dist / 30)));
      this.screechCooldown = 3.2;
    }

    if (this.fsm === 'KILL_CAPTURE') {
      if (prevFsm !== 'KILL_CAPTURE') {
        onCapture();
      }
      // Dramatic lunge pose toward player camera
      this.jawTop.rotation.x = -1.25;
      this.jawBot.rotation.x = 1.25;
      return;
    }

    // Movement & facing
    const targetYaw = Math.atan2(dx, dz);
    this.group.rotation.y = THREE.MathUtils.damp(this.group.rotation.y, targetYaw, 6, dt);

    let speed = 0;
    if (this.fsm === 'STALK') {
      speed = PHYSICS.MONSTER_STALK_MIN;
      this.animPhase += dt * 4.5;
    } else if (this.fsm === 'SPRINT_CHASE') {
      speed = this.baseSpeed;
      this.animPhase += dt * 11.2;
    } else {
      this.animPhase += dt * 1.8;
    }

    if (speed > 0 && dist > 0.2) {
      const nx = dx / dist;
      const nz = dz / dist;
      this.group.position.x += nx * speed * dt;
      this.group.position.z += nz * speed * dt;
      // Subtle sinusoidal flank weave so pursuit feels organic & uncanny
      this.group.position.x += -nz * Math.sin(this.animPhase * 0.45) * 0.45 * dt;
    }

    // Procedural skeletal animation
    if (this.fsm === 'STUNNED') {
      const j = Math.sin(performance.now() * 0.08) * 0.14;
      this.torso.position.x = j;
      this.torso.rotation.z = j * 1.5;
      this.armL.rotation.x = -0.9 + j * 2;
      this.armR.rotation.x = -0.9 - j * 2;
      this.jawTop.rotation.x = -0.95 + j;
      this.jawBot.rotation.x = 0.95 - j;
    } else if (this.fsm === 'SPRINT_CHASE') {
      this.torso.position.x = 0;
      this.torso.rotation.x = 0.34;
      this.torso.rotation.z = Math.sin(this.animPhase) * 0.11;
      this.legL.rotation.x = Math.sin(this.animPhase) * 0.92;
      this.legR.rotation.x = -Math.sin(this.animPhase) * 0.92;
      this.armL.rotation.x = -1.1 - Math.sin(this.animPhase) * 0.72;
      this.armR.rotation.x = -1.1 + Math.sin(this.animPhase) * 0.72;
      this.jawTop.rotation.x = -1.18;
      this.jawBot.rotation.x = 1.18;
      this.bodyRoot.position.y = Math.abs(Math.sin(this.animPhase)) * 0.14;
    } else if (this.fsm === 'STALK') {
      this.torso.position.x = 0;
      this.torso.rotation.x = 0.14;
      this.legL.rotation.x = Math.sin(this.animPhase) * 0.42;
      this.legR.rotation.x = -Math.sin(this.animPhase) * 0.42;
      this.armL.rotation.x = -0.25 + Math.sin(this.animPhase) * 0.35;
      this.armR.rotation.x = -0.25 - Math.sin(this.animPhase) * 0.35;
      this.jawTop.rotation.x = -0.68;
      this.jawBot.rotation.x = 0.68;
      this.bodyRoot.position.y = Math.abs(Math.sin(this.animPhase)) * 0.05;
    } else {
      this.torso.position.x = 0;
      this.torso.rotation.x = 0.06;
      this.torso.rotation.z = Math.sin(this.animPhase) * 0.05;
      this.legL.rotation.x = 0;
      this.legR.rotation.x = 0;
      this.jawTop.rotation.x = -0.45;
      this.jawBot.rotation.x = 0.45;
    }
  }

  dispose(): void {
    this.disposables.forEach((d) => d.dispose());
  }
}
