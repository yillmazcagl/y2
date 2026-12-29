import * as THREE from 'three';
import { COLOR_SEQUENCE_PALETTE, LEVELS, LevelSpec, PHYSICS } from '../config/constants';
import { AABB, createSeededRng, PuzzleData, SpatialHashGrid } from '../game/rules';
import { createTextPlaqueTexture, MaterialBank } from './ProceduralTex';

export interface InteractableItem {
  id: string;
  type:
    | 'keycard'
    | 'switch_a'
    | 'switch_b'
    | 'gun_pickup'
    | 'ammo_pickup'
    | 'keypad'
    | 'ordered_switch'
    | 'symbol_panel'
    | 'color_panel'
    | 'oglus_pickup'
    | 'exit_door';
  label: string;
  pos: THREE.Vector3;
  radius: number;
  mesh?: THREE.Object3D;
  switchNumber?: number;
  used?: boolean;
  leverMesh?: THREE.Object3D;
  beaconLight?: THREE.PointLight;
  beaconMat?: THREE.MeshStandardMaterial;
}

export interface BuiltLevel {
  spec: LevelSpec;
  group: THREE.Group;
  grid: SpatialHashGrid;
  blockCount: number;
  spawnPos: THREE.Vector3;
  spawnYaw: number;
  monsterSpawn: THREE.Vector3;
  partnerSpawn: THREE.Vector3;
  exitPos: THREE.Vector3;
  exitDoorMesh: THREE.Group;
  exitDoorLeft: THREE.Mesh;
  exitDoorLight: THREE.MeshStandardMaterial;
  exitGlowLight: THREE.PointLight;
  interactables: InteractableItem[];
  safeWaypoints: THREE.Vector3[];
  fluorescentMeshes: THREE.Mesh[];
  disposables: Array<{ dispose: () => void }>;
  openExitDoor: () => void;
  update: (elapsed: number, dt: number, doorOpen: boolean) => void;
}

interface BoxPlacement {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  kind: AABB['kind'];
  ry?: number;
}

/**
 * Builds composite Dannio Fabrikası stainless dairy vat (6 parts).
 */
function buildDairyTank(mats: MaterialBank): THREE.Group {
  const g = new THREE.Group();
  // Legs / pedestal
  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.32, 0.55, 16), mats.dannioBlue);
  base.position.y = 0.275;
  g.add(base);
  // Main tank cylinder
  const body = new THREE.Mesh(new THREE.CylinderGeometry(1.12, 1.12, 4.4, 20), mats.dannioSteel);
  body.position.y = 2.75;
  g.add(body);
  // Dome top cap
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(1.12, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
    mats.dannioSteel,
  );
  dome.position.y = 4.95;
  g.add(dome);
  // Blue collar rings
  const ring1 = new THREE.Mesh(new THREE.TorusGeometry(1.14, 0.06, 8, 24), mats.dannioBlue);
  ring1.rotation.x = Math.PI / 2;
  ring1.position.y = 1.6;
  g.add(ring1);
  const ring2 = ring1.clone();
  ring2.position.y = 4.0;
  g.add(ring2);
  // Front valve wheel + gauge pipe
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 3.2, 8), mats.dannioSteel);
  pipe.position.set(1.22, 2.3, 0);
  g.add(pipe);
  const wheel = new THREE.Mesh(
    new THREE.TorusGeometry(0.24, 0.04, 8, 12),
    new THREE.MeshStandardMaterial({ color: 0xd84315, roughness: 0.4, metalness: 0.5 }),
  );
  wheel.rotation.y = Math.PI / 2;
  wheel.position.set(1.32, 1.5, 0);
  g.add(wheel);
  return g;
}

/**
 * Builds composite Dannio product storage rack / conveyor aisle (evoking Video 2).
 */
function buildFactoryRack(mats: MaterialBank, length = 7.0, isConveyor = false): THREE.Group {
  const g = new THREE.Group();
  const crateMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: mats.dannioCrateTex,
    roughness: 0.48,
    metalness: 0.08,
  });
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x3b4d52,
    roughness: 0.42,
    metalness: 0.72,
  });

  if (isConveyor) {
    const belt = new THREE.Mesh(new THREE.BoxGeometry(length, 0.22, 1.15), mats.factoryConveyor);
    belt.position.y = 1.05;
    g.add(belt);
    const railL = new THREE.Mesh(new THREE.BoxGeometry(length, 0.34, 0.1), frameMat);
    railL.position.set(0, 1.14, 0.6);
    g.add(railL);
    const railR = railL.clone();
    railR.position.z = -0.6;
    g.add(railR);
    for (let x = -length * 0.42; x <= length * 0.42; x += length * 0.28) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.05, 1.05), frameMat);
      leg.position.set(x, 0.525, 0);
      g.add(leg);
    }
    // Crates riding along conveyor belt
    for (let i = 0; i < 4; i++) {
      const crate = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.62, 0.72), crateMat);
      crate.position.set(-length * 0.34 + i * (length * 0.22), 1.47, 0);
      crate.rotation.y = (i % 2 === 0 ? 1 : -1) * 0.08;
      g.add(crate);
    }
  } else {
    // Tall shelf rack with stocked Dannio milk crates
    const uprights = [-length * 0.48, 0, length * 0.48];
    for (const ux of uprights) {
      const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 3.6, 0.12), frameMat);
      p1.position.set(ux, 1.8, 0.55);
      g.add(p1);
      const p2 = p1.clone();
      p2.position.z = -0.55;
      g.add(p2);
    }
    for (const sy of [0.95, 2.05, 3.15]) {
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(length, 0.08, 1.2), frameMat);
      shelf.position.y = sy;
      g.add(shelf);
      if (sy < 3.1) {
        const count = Math.floor(length / 1.15);
        for (let i = 0; i < count; i++) {
          const cx = -length * 0.42 + i * 1.12;
          const crate = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.65, 0.8), crateMat);
          crate.position.set(cx, sy + 0.36, (i % 2 - 0.5) * 0.08);
          g.add(crate);
        }
      }
    }
  }
  return g;
}

/**
 * Builds stylized friendly toddler Oğluş model (composite, warm yellow onesie, calm pose).
 */
export function buildOglusModel(): THREE.Group {
  const g = new THREE.Group();
  const onesieMat = new THREE.MeshStandardMaterial({ color: 0xf7d046, roughness: 0.72, metalness: 0.02 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf2c8a8, roughness: 0.65, metalness: 0.0 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x5c3c24, roughness: 0.8, metalness: 0.0 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x1a1410, roughness: 0.15, metalness: 0.1 });

  // Torso (warm yellow onesie)
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.24, 6, 12), onesieMat);
  torso.position.y = 0.42;
  g.add(torso);
  // Head
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 16, 14), skinMat);
  head.position.y = 0.76;
  g.add(head);
  // Soft hair tuft
  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.195, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58),
    hairMat,
  );
  hair.position.set(0, 0.78, -0.02);
  g.add(hair);
  // Friendly eyes
  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 8), eyeMat);
  eyeL.position.set(-0.068, 0.77, 0.168);
  g.add(eyeL);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.068;
  g.add(eyeR);
  // Cheerful cheeks
  const cheekMat = new THREE.MeshStandardMaterial({ color: 0xec9c94, roughness: 0.7 });
  const cheekL = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8), cheekMat);
  cheekL.scale.set(1.2, 0.6, 0.4);
  cheekL.position.set(-0.1, 0.72, 0.162);
  g.add(cheekL);
  const cheekR = cheekL.clone();
  cheekR.position.x = 0.1;
  g.add(cheekR);
  // Outstretched friendly arms
  const armL = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.19, 4, 8), onesieMat);
  armL.position.set(-0.23, 0.48, 0.08);
  armL.rotation.set(-0.7, 0, 0.55);
  g.add(armL);
  const armR = armL.clone();
  armR.position.x = 0.23;
  armR.rotation.z = -0.55;
  g.add(armR);
  // Legs
  const legL = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.16, 4, 8), onesieMat);
  legL.position.set(-0.09, 0.16, 0.02);
  g.add(legL);
  const legR = legL.clone();
  legR.position.x = 0.09;
  g.add(legR);

  return g;
}

/**
 * Builds Level 6's empty white wooden baby crib with plush teddy bear inside.
 */
function buildEmptyCrib(): THREE.Group {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0xebe6dc, roughness: 0.58, metalness: 0.04 });
  const blanket = new THREE.MeshStandardMaterial({ color: 0x8adbc2, roughness: 0.9, metalness: 0.0 });
  const bearMat = new THREE.MeshStandardMaterial({ color: 0xb07c4f, roughness: 0.95, metalness: 0.0 });

  const mat = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.2, 0.85), blanket);
  mat.position.y = 0.48;
  g.add(mat);
  // Corner posts
  for (const x of [-0.75, 0.75]) {
    for (const z of [-0.42, 0.42]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.15, 8), wood);
      post.position.set(x, 0.575, z);
      g.add(post);
    }
  }
  // Top rails
  for (const z of [-0.42, 0.42]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.07, 0.07), wood);
    rail.position.set(0, 1.08, z);
    g.add(rail);
  }
  // Slats
  for (let x = -0.58; x <= 0.58; x += 0.19) {
    for (const z of [-0.42, 0.42]) {
      const slat = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.62, 6), wood);
      slat.position.set(x, 0.76, z);
      g.add(slat);
    }
  }
  // Cute plush teddy bear sitting inside
  const bBody = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 10), bearMat);
  bBody.position.set(-0.32, 0.68, 0.05);
  g.add(bBody);
  const bHead = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 10), bearMat);
  bHead.position.set(-0.32, 0.91, 0.06);
  g.add(bHead);
  const bEarL = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), bearMat);
  bEarL.position.set(-0.42, 1.02, 0.06);
  g.add(bEarL);
  const bEarR = bEarL.clone();
  bEarR.position.x = -0.22;
  g.add(bEarR);

  return g;
}

/**
 * Builds composite heavy bulkhead Exit Door with red/green status beacon.
 */
function buildExitDoor(
  mats: MaterialBank,
  isFinalLight = false,
): {
  group: THREE.Group;
  doorLeaf: THREE.Mesh;
  statusMat: THREE.MeshStandardMaterial;
  glowLight: THREE.PointLight;
} {
  const group = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x263536, roughness: 0.48, metalness: 0.78 });

  // Solid frame jambs + header
  const leftJamb = new THREE.Mesh(new THREE.BoxGeometry(0.42, 3.4, 0.6), frameMat);
  leftJamb.position.set(-1.35, 1.7, 0);
  group.add(leftJamb);
  const rightJamb = leftJamb.clone();
  rightJamb.position.x = 1.35;
  group.add(rightJamb);
  const header = new THREE.Mesh(new THREE.BoxGeometry(3.12, 0.55, 0.65), frameMat);
  header.position.set(0, 3.42, 0);
  group.add(header);

  // Sliding door leaf
  const doorLeaf = new THREE.Mesh(new THREE.BoxGeometry(2.34, 3.16, 0.24), mats.exitDoorSteel);
  doorLeaf.position.set(0, 1.58, 0);
  group.add(doorLeaf);

  // Warm daylight backdrop behind door for Level 7 climax
  const portalColor = isFinalLight ? 0xffe8a3 : 0x56f0b0;
  const portal = new THREE.Mesh(
    new THREE.PlaneGeometry(2.26, 3.08),
    new THREE.MeshBasicMaterial({ color: portalColor }),
  );
  portal.position.set(0, 1.56, -0.22);
  group.add(portal);

  // LED Status light bar above door
  const statusMat = new THREE.MeshStandardMaterial({
    color: isFinalLight ? 0xffd54f : 0xff5252,
    emissive: isFinalLight ? 0xffca28 : 0xff1744,
    emissiveIntensity: 1.9,
    roughness: 0.25,
  });
  const beacon = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.16, 0.22), statusMat);
  beacon.position.set(0, 3.38, 0.34);
  group.add(beacon);

  const glowLight = new THREE.PointLight(isFinalLight ? 0xffdf80 : 0xff5252, isFinalLight ? 3.2 : 1.6, 14, 1.6);
  glowLight.position.set(0, 2.7, 1.2);
  group.add(glowLight);

  return { group, doorLeaf, statusMat, glowLight };
}

/**
 * Builds glowing electro-Stun Gun pickup prop.
 */
function buildStunGunPickup(): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x262f38, roughness: 0.3, metalness: 0.85 });
  const glowMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x00e5ff,
    emissiveIntensity: 2.2,
    roughness: 0.15,
  });
  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.52, 0.9, 12), bodyMat);
  pedestal.position.y = 0.45;
  g.add(pedestal);
  const gun = new THREE.Group();
  gun.position.set(0, 1.18, 0);
  const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 0.56), bodyMat);
  gun.add(barrel);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.28, 0.14), bodyMat);
  grip.position.set(0, -0.18, 0.14);
  grip.rotation.x = 0.28;
  gun.add(grip);
  const coil = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 0.3), glowMat);
  coil.position.set(0, 0.07, -0.04);
  gun.add(coil);
  const prongL = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.18, 6), glowMat);
  prongL.rotation.x = Math.PI / 2;
  prongL.position.set(-0.045, 0, -0.35);
  gun.add(prongL);
  const prongR = prongL.clone();
  prongR.position.x = 0.045;
  gun.add(prongR);
  gun.name = 'floatingGun';
  g.add(gun);
  return g;
}

/**
 * Builds industrial wall switch lever box.
 */
function buildWallSwitch(labelHex: number): {
  group: THREE.Group;
  lever: THREE.Mesh;
  beaconMat: THREE.MeshStandardMaterial;
  beaconLight: THREE.PointLight;
} {
  const group = new THREE.Group();
  const casing = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 0.85, 0.26),
    new THREE.MeshStandardMaterial({ color: 0x3b484a, roughness: 0.48, metalness: 0.72 }),
  );
  group.add(casing);

  const lever = new THREE.Mesh(
    new THREE.BoxGeometry(0.1, 0.42, 0.26),
    new THREE.MeshStandardMaterial({ color: 0xf4511e, roughness: 0.36, metalness: 0.45 }),
  );
  lever.position.set(0, 0.08, 0.18);
  lever.rotation.x = -0.5;
  group.add(lever);

  const beaconMat = new THREE.MeshStandardMaterial({
    color: labelHex,
    emissive: labelHex,
    emissiveIntensity: 1.8,
    roughness: 0.2,
  });
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), beaconMat);
  bulb.position.set(0, 0.56, 0.05);
  group.add(bulb);

  const beaconLight = new THREE.PointLight(labelHex, 1.8, 9, 1.6);
  beaconLight.position.set(0, 0.6, 0.55);
  group.add(beaconLight);

  return { group, lever, beaconMat, beaconLight };
}

/**
 * Builds a single level deterministically using ~250 structural blocks grouped into
 * 4 InstancedMeshes + 4x4m SpatialHashGrid + themed hero props.
 */
export function buildLevel(
  levelNum: number,
  seed: number,
  puzzle: PuzzleData,
  mats: MaterialBank,
): BuiltLevel {
  const spec = LEVELS[Math.max(0, Math.min(LEVELS.length - 1, levelNum - 1))];
  const rng = createSeededRng(seed + levelNum * 4127);
  const group = new THREE.Group();
  group.name = `Level_${levelNum}_${spec.theme}`;

  const grid = new SpatialHashGrid(PHYSICS.CELL_SIZE);
  const disposables: Array<{ dispose: () => void }> = [];
  const interactables: InteractableItem[] = [];
  const safeWaypoints: THREE.Vector3[] = [];
  const fluorescentMeshes: THREE.Mesh[] = [];

  const platforms: BoxPlacement[] = [];
  const pillars: BoxPlacement[] = [];
  const walls: BoxPlacement[] = [];
  const ceilings: BoxPlacement[] = [];

  const hw = spec.width * 0.5;
  const hd = spec.depth * 0.5;
  const H = spec.roomHeight;

  const pushPlat = (x: number, z: number, w: number, d: number, topY = 0.72, recordWaypoint = true) => {
    const h = topY + 0.55;
    platforms.push({ x, y: topY - h * 0.5, z, w, h, d, kind: 'platform' });
    if (recordWaypoint) safeWaypoints.push(new THREE.Vector3(x, topY, z));
  };
  const pushPillar = (x: number, z: number, w = 2.0, d = 2.0, h = H, ry = 0) => {
    pillars.push({ x, y: h * 0.5 - 0.35, z, w, h, d, kind: 'pillar', ry });
  };
  const pushWall = (x: number, z: number, w: number, d: number, h = H, yCenter?: number) => {
    walls.push({ x, y: yCenter ?? h * 0.5 - 0.35, z, w, h, d, kind: 'wall' });
  };
  const pushCeil = (x: number, z: number, w: number, d: number, y = H - 0.35) => {
    ceilings.push({ x, y, z, w, h: 0.65, d, kind: 'ceiling' });
  };

  // Perimeter tiled walls segmented to hit crisp ~250 structural blocks per room
  const wallSegW = 8;
  for (let x = -hw + wallSegW * 0.5; x <= hw - wallSegW * 0.5 + 0.1; x += wallSegW) {
    pushWall(x, -hd, wallSegW + 0.1, 1.2, H);
    pushWall(x, hd, wallSegW + 0.1, 1.2, H);
  }
  for (let z = -hd + wallSegW * 0.5; z <= hd - wallSegW * 0.5 + 0.1; z += wallSegW) {
    pushWall(-hw, z, 1.2, wallSegW + 0.1, H);
    pushWall(hw, z, 1.2, wallSegW + 0.1, H);
  }

  // Ceiling beams/slabs grid (leaving sunlit skylight slits in non-blackout levels)
  const ceilCols = 6;
  const ceilRows = 6;
  const cw = spec.width / ceilCols;
  const cd = spec.depth / ceilRows;
  for (let ix = 0; ix < ceilCols; ix++) {
    for (let iz = 0; iz < ceilRows; iz++) {
      if (spec.theme === 'dannio_factory' && (ix === 2 || ix === 3) && iz % 2 === 1) continue;
      if (spec.theme === 'final_arena' && ix >= 2 && ix <= 3 && iz <= 1) continue;
      pushCeil(-hw + (ix + 0.5) * cw, -hd + (iz + 0.5) * cd, cw + 0.1, cd * (spec.theme === 'blackout' ? 1.02 : 0.9));
    }
  }

  // Spawn & Exit coordinates
  const spawnPos = new THREE.Vector3(0, 0.72, hd - 5.5);
  const spawnYaw = 0; // faces -Z toward exit & landmark!
  const exitPos = new THREE.Vector3(0, 0.72, -hd + 1.4);
  let monsterSpawn = new THREE.Vector3(-12, 0, -6);
  const partnerSpawn = new THREE.Vector3(1.5, 0.72, hd - 6.0);

  // Starting wide safe deck + Exit deck
  pushPlat(0, hd - 5.5, 7.2, 6.2, 0.72);
  pushPlat(0, -hd + 4.2, 8.2, 6.2, 0.72);

  // Theme-specific architecture & puzzles
  if (spec.theme === 'dannio_factory') {
    // ── BÖLÜM 1: DANNİO FABRİKASI & GİRİŞ HAVUZU ──
    // Stepping stone path of yellow square Poolrooms platforms (Video 1!) with clear jumps
    const mainPath: Array<[number, number, number, number, number]> = [
      [0, 14, 4.2, 4.2, 0.72],
      [4.2, 8.5, 3.8, 3.8, 0.78],
      [-0.2, 3.2, 4.2, 4.0, 0.75],
      [-4.6, -2.5, 3.8, 3.8, 0.82],
      [0.2, -8.2, 4.4, 4.2, 0.78],
      [4.8, -13.8, 3.8, 3.8, 0.8],
      [0, -18.5, 4.4, 4.0, 0.72],
    ];
    for (const [px, pz, pw, pd, py] of mainPath) pushPlat(px, pz, pw, pd, py);

    // Side factory wing platforms (Left: Dairy Vats, Right: Dannio Racks & Keycard behind broken pillar!)
    pushPlat(-10.5, 11, 5.4, 6.2, 0.82);
    pushPlat(-10.5, 3, 5.4, 5.8, 0.82);
    pushPlat(-10.5, -5.5, 5.4, 6.2, 0.82);
    pushPlat(10.8, 10, 5.4, 6.0, 0.82);
    pushPlat(10.8, 1.5, 5.4, 5.8, 0.82);
    pushPlat(10.8, -7.0, 6.0, 6.4, 0.85);
    pushPlat(7.5, -15.0, 4.6, 4.6, 0.85);
    pushPlat(12.2, -16.2, 5.0, 5.0, 0.9); // Keycard island behind broken pillar!

    // Additional floating decorative yellow platforms across the hall
    for (let i = 0; i < 42; i++) {
      const px = (rng() - 0.5) * (spec.width - 10);
      const pz = (rng() - 0.5) * (spec.depth - 14);
      if (Math.abs(px) < 6 && Math.abs(pz) < 22) continue;
      if (Math.hypot(px - 12.2, pz + 16.2) < 4.5) continue;
      pushPlat(px, pz, 2.2 + rng() * 1.4, 2.2 + rng() * 1.4, 0.62 + rng() * 0.25, false);
    }

    // Giant Poolrooms pillars with Video-1 directional arrows
    const arrowCoords: Array<[number, number]> = [
      [-6.5, 12], [6.5, 12], [-7.2, 0], [7.2, 0], [-6.8, -11], [6.8, -11],
      [-16, 16], [16, 16], [-16, 6], [16, 6], [-16, -4], [16, -4],
      [-16, -14], [16, -14], [10.0, -14.2], // tilted broken pillar!
    ];
    arrowCoords.forEach(([px, pz], idx) => {
      pushPillar(px, pz, 2.2, 2.2, H, idx === arrowCoords.length - 1 ? 0.16 : 0);
      if (idx < 6) {
        const signMat = new THREE.MeshBasicMaterial({ map: mats.arrowPillarSign });
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.85), signMat);
        sign.position.set(px, 2.6, pz + 1.12);
        group.add(sign);
        disposables.push(signMat);
      }
    });

    // ── DANNİO FABRİKASI HERO PROPS (Spawn Vista Landmark!) ──
    const dannioBannerMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: mats.dannioSignTex,
      roughness: 0.35,
      metalness: 0.25,
      emissive: 0x0b3556,
      emissiveIntensity: 0.35,
    });
    const banner = new THREE.Mesh(new THREE.BoxGeometry(10.5, 3.1, 0.35), dannioBannerMat);
    banner.position.set(0, 5.2, 12.2);
    group.add(banner);
    // Steel hanger rods
    const rodMat = new THREE.MeshStandardMaterial({ color: 0x3b494e, roughness: 0.4, metalness: 0.85 });
    for (const rx of [-4.2, 4.2]) {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.6, 8), rodMat);
      rod.position.set(rx, 7.1, 12.2);
      group.add(rod);
    }
    disposables.push(dannioBannerMat, rodMat);

    // Foreground hero framing props right beside the flooded main corridor
    const heroTankL = buildDairyTank(mats);
    heroTankL.position.set(-7.6, 0.0, 6.2);
    group.add(heroTankL);

    const heroRackR = buildFactoryRack(mats, 5.4, false);
    heroRackR.position.set(7.6, 0.0, 6.8);
    heroRackR.rotation.y = Math.PI / 2;
    group.add(heroRackR);

    // Huge stainless milk/yogurt fermentation tanks along left factory wing
    for (const tz of [11.5, 3.5, -5.0, -13.0]) {
      const tank = buildDairyTank(mats);
      tank.position.set(-14.6, 0.0, tz);
      group.add(tank);
    }
    // Overhead factory transfer pipe connecting the tanks
    const bigPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 30, 12), mats.dannioSteel);
    bigPipe.rotation.x = Math.PI / 2;
    bigPipe.position.set(-14.6, 5.8, -0.5);
    group.add(bigPipe);

    // Dannio crate racks & conveyor belts along right factory wing (evoking Video 2 supermarket/factory aisles!)
    const conv1 = buildFactoryRack(mats, 8.2, true);
    conv1.position.set(11.6, 0.82, 10.0);
    conv1.rotation.y = Math.PI / 2;
    group.add(conv1);

    const rack1 = buildFactoryRack(mats, 7.4, false);
    rack1.position.set(14.8, 0.0, 2.0);
    rack1.rotation.y = Math.PI / 2;
    group.add(rack1);

    const rack2 = buildFactoryRack(mats, 7.4, false);
    rack2.position.set(14.8, 0.0, -7.2);
    rack2.rotation.y = Math.PI / 2;
    group.add(rack2);

    const conv2 = buildFactoryRack(mats, 6.2, true);
    conv2.position.set(-10.5, 0.82, -5.5);
    group.add(conv2);

    // Glowing overhead factory fluorescent strip fixtures (Video 2!)
    const tubeMat = new THREE.MeshBasicMaterial({ color: 0xeafff6 });
    disposables.push(tubeMat);
    for (let z = -18; z <= 18; z += 7.5) {
      for (const x of [-9.5, 0, 9.5]) {
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.12, 3.6), tubeMat);
        strip.position.set(x, H - 0.82, z);
        group.add(strip);
        fluorescentMeshes.push(strip);
      }
    }

    // Broken pillar visual accent + Glowing Yellow Keycard pickup!
    const keycardGroup = new THREE.Group();
    const cardMat = new THREE.MeshStandardMaterial({
      color: 0xffd54f,
      emissive: 0xffb300,
      emissiveIntensity: 2.0,
      roughness: 0.25,
      metalness: 0.6,
    });
    const cardMesh = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.26, 0.04), cardMat);
    keycardGroup.add(cardMesh);
    const cardLight = new THREE.PointLight(0xffd54f, 2.6, 10, 1.6);
    keycardGroup.add(cardLight);
    keycardGroup.position.set(12.2, 2.1, -16.2);
    group.add(keycardGroup);
    disposables.push(cardMat);

    interactables.push({
      id: 'keycard_1',
      type: 'keycard',
      label: 'Anahtar Kartı Al [E]',
      pos: new THREE.Vector3(12.2, 1.8, -16.2),
      radius: 3.0,
      mesh: keycardGroup,
    });

    monsterSpawn = new THREE.Vector3(-12.5, 0, -14.5);
  } else if (spec.theme === 'pillar_maze') {
    // ── BÖLÜM 2: SÜTUNLU LABİRENT ──
    for (let z = 14; z >= -16; z -= 5.8) {
      pushPlat(0, z, 3.8, 3.4, 0.72);
      pushPlat(-9.5, z, 4.0, 3.4, 0.76);
      pushPlat(9.5, z, 4.0, 3.4, 0.76);
    }
    pushPlat(-16.5, 0, 5.2, 5.2, 0.8);
    pushPlat(16.5, 0, 5.2, 5.2, 0.8);
    pushPlat(-5.0, 0, 4.4, 2.6, 0.76);
    pushPlat(5.0, 0, 4.4, 2.6, 0.76);

    for (let x = -18; x <= 18; x += 6) {
      for (let z = -18; z <= 18; z += 6) {
        if (Math.abs(x) < 3 && Math.abs(z) < 22) continue;
        if (Math.hypot(Math.abs(x) - 16.5, z) < 3.6) continue;
        pushPillar(x, z, 2.0, 2.0, H);
      }
    }

    const swA = buildWallSwitch(0xffab40);
    swA.group.position.set(-18.6, 1.9, 0);
    swA.group.rotation.y = Math.PI / 2;
    group.add(swA.group);
    interactables.push({
      id: 'switch_a',
      type: 'switch_a',
      label: 'Şalter A İndir [E]',
      pos: new THREE.Vector3(-16.5, 1.6, 0),
      radius: 3.4,
      mesh: swA.group,
      leverMesh: swA.lever,
      beaconLight: swA.beaconLight,
      beaconMat: swA.beaconMat,
    });

    const swB = buildWallSwitch(0x40c4ff);
    swB.group.position.set(18.6, 1.9, 0);
    swB.group.rotation.y = -Math.PI / 2;
    group.add(swB.group);
    interactables.push({
      id: 'switch_b',
      type: 'switch_b',
      label: 'Şalter B İndir [E]',
      pos: new THREE.Vector3(16.5, 1.6, 0),
      radius: 3.4,
      mesh: swB.group,
      leverMesh: swB.lever,
      beaconLight: swB.beaconLight,
      beaconMat: swB.beaconMat,
    });

    monsterSpawn = new THREE.Vector3(-8, 0, -14);
  } else if (spec.theme === 'deep_water') {
    // ── BÖLÜM 3: DERİN SU + STUN GUN + 4 DUVAR ŞİFRESİ ──
    const islands: Array<[number, number, number, number, number]> = [
      [0, 12.5, 4.2, 4.2, 0.72],
      [0, 6.2, 4.8, 4.8, 0.8], // Gun pedestal island
      [-8, 12, 4.2, 4.2, 0.78],
      [-15, 14, 4.8, 4.8, 0.8], // Digit 1
      [8, 12, 4.2, 4.2, 0.78],
      [15, 14, 4.8, 4.8, 0.8], // Digit 2
      [-8.5, 0, 4.0, 4.0, 0.8],
      [8.5, 0, 4.0, 4.0, 0.8],
      [0, -2.5, 4.6, 4.2, 0.78],
      [-14.5, -12, 4.8, 4.8, 0.8], // Digit 3
      [14.5, -12, 4.8, 4.8, 0.8], // Digit 4
      [-7.5, -12, 4.0, 4.0, 0.78],
      [7.5, -12, 4.0, 4.0, 0.78],
      [0, -10.5, 4.2, 4.2, 0.76],
      [0, -16.2, 4.2, 3.8, 0.72],
    ];
    for (const [px, pz, pw, pd, py] of islands) pushPlat(px, pz, pw, pd, py);

    const gunPickup = buildStunGunPickup();
    gunPickup.position.set(0, 0.8, 6.2);
    group.add(gunPickup);
    interactables.push({
      id: 'gun_3',
      type: 'gun_pickup',
      label: 'Şok Tabancası Al (4 Mermi) [E]',
      pos: new THREE.Vector3(0, 1.5, 6.2),
      radius: 3.2,
      mesh: gunPickup,
    });

    // 4 Phosphor glowing wall digits
    const digitSpots: Array<[number, number, number]> = [
      [-19.8, 14, Math.PI / 2],
      [19.8, 14, -Math.PI / 2],
      [-19.8, -12, Math.PI / 2],
      [19.8, -12, -Math.PI / 2],
    ];
    digitSpots.forEach(([dx, dz, rot], idx) => {
      const tex = createTextPlaqueTexture(
        `${idx + 1}:${puzzle.wallCode[idx]}`,
        '#0c2829',
        '#69f0ff',
        '#38bdf8',
      );
      const plaque = new THREE.Mesh(
        new THREE.PlaneGeometry(3.2, 3.2),
        new THREE.MeshBasicMaterial({ map: tex }),
      );
      plaque.position.set(dx + (rot > 0 ? -4.2 : 4.2) * 0, 3.2, dz);
      plaque.position.x = dx > 0 ? hw - 0.8 : -hw + 0.8;
      plaque.rotation.y = rot;
      group.add(plaque);
      disposables.push(tex);
    });

    interactables.push({
      id: 'keypad_3',
      type: 'keypad',
      label: 'Şifre Panelini Aç [E]',
      pos: new THREE.Vector3(0, 1.8, -hd + 3.2),
      radius: 3.8,
    });

    for (let i = 0; i < 26; i++) {
      const px = (rng() - 0.5) * (spec.width - 12);
      const pz = (rng() - 0.5) * (spec.depth - 12);
      if (Math.hypot(px, pz - 6.2) < 5) continue;
      if (Math.abs(px) < 4) continue;
      pushPillar(px, pz, 1.5, 1.5, H);
    }

    monsterSpawn = new THREE.Vector3(12, 0, -10);
  } else if (spec.theme === 'blackout') {
    // ── BÖLÜM 4: KARANLIK KAT (I -> II -> III) ──
    const pathCoords: Array<[number, number, number, number]> = [
      [0, 14, 4.2, 4.2], [-7, 11, 4.2, 4.2], [-14, 8, 5.2, 5.2], // Switch I
      [0, 5, 4.4, 4.4], [8, 3, 4.2, 4.2], [14, 0, 5.2, 5.2], // Switch II
      [0, -6, 4.4, 4.4], [-8, -11, 4.2, 4.2], [-14, -14, 5.2, 5.2], // Switch III
      [0, -15, 4.5, 4.5],
    ];
    for (const [px, pz, pw, pd] of pathCoords) pushPlat(px, pz, pw, pd, 0.72);

    const swCoords: Array<[number, number, number]> = [
      [-14, 8, 1],
      [14, 0, 2],
      [-14, -14, 3],
    ];
    swCoords.forEach(([sx, sz, num]) => {
      const sw = buildWallSwitch(num === 1 ? 0xffd54f : num === 2 ? 0x69f0ae : 0x40c4ff);
      sw.group.position.set(sx, 1.9, sz - 2.0);
      group.add(sw.group);

      const roman = num === 1 ? 'I' : num === 2 ? 'II' : 'III';
      const tex = createTextPlaqueTexture(roman, '#101817', '#ffe082', '#ffb300');
      const sign = new THREE.Mesh(
        new THREE.PlaneGeometry(1.5, 1.5),
        new THREE.MeshBasicMaterial({ map: tex }),
      );
      sign.position.set(sx, 3.25, sz - 2.0);
      group.add(sign);
      disposables.push(tex);

      interactables.push({
        id: `ord_sw_${num}`,
        type: 'ordered_switch',
        switchNumber: num,
        label: `Şalter ${roman} İndir [E]`,
        pos: new THREE.Vector3(sx, 1.8, sz - 1.2),
        radius: 3.4,
        mesh: sw.group,
        leverMesh: sw.lever,
        beaconLight: sw.beaconLight,
        beaconMat: sw.beaconMat,
      });
    });

    for (let x = -12; x <= 12; x += 8) {
      for (let z = -12; z <= 12; z += 8) {
        if (Math.abs(x) < 4) continue;
        pushPillar(x, z, 2.0, 2.0, H);
      }
    }
    monsterSpawn = new THREE.Vector3(10, 0, -14);
  } else if (spec.theme === 'fast_parkour') {
    // ── BÖLÜM 5: HIZLI PARKUR + STUN GUN + 3 SEMBOL ──
    const steps: Array<[number, number, number]> = [
      [0, 17, 0.78], [4.5, 12.2, 0.88], [-0.2, 7.2, 0.96],
      [-5.2, 2.4, 1.04], [0, -2.6, 0.94], [5.4, -7.8, 1.06],
      [0.2, -13.0, 0.92], [-4.5, -18.0, 0.82], [0, -21.2, 0.72],
    ];
    steps.forEach(([px, pz, py]) => pushPlat(px, pz, 3.8, 3.6, py));

    const gunPickup = buildStunGunPickup();
    gunPickup.position.set(0, 0.72, 21.0);
    group.add(gunPickup);
    interactables.push({
      id: 'gun_5',
      type: 'gun_pickup',
      label: 'Şok Tabancası Al (5 Mermi) [E]',
      pos: new THREE.Vector3(0, 1.4, 21.0),
      radius: 3.4,
      mesh: gunPickup,
    });

    // 3 Symbol plaques along the run
    const symPos: Array<[number, number]> = [[-8.5, 12], [8.5, -2], [-8.5, -14]];
    symPos.forEach(([sx, sz], idx) => {
      pushPillar(sx, sz, 2.2, 2.2, H);
      const tex = createTextPlaqueTexture(
        `${idx + 1}:${puzzle.symbolTarget[idx]}`,
        '#241422',
        '#ff9ec0',
        '#f472b6',
      );
      const plaque = new THREE.Mesh(
        new THREE.PlaneGeometry(2.6, 2.6),
        new THREE.MeshBasicMaterial({ map: tex }),
      );
      plaque.position.set(sx + (sx < 0 ? 1.15 : -1.15), 2.8, sz);
      plaque.rotation.y = sx < 0 ? Math.PI / 2 : -Math.PI / 2;
      group.add(plaque);
      disposables.push(tex);
    });

    interactables.push({
      id: 'sym_panel_5',
      type: 'symbol_panel',
      label: 'Sembol Panelini Aç [E]',
      pos: new THREE.Vector3(0, 1.8, -hd + 3.2),
      radius: 3.8,
    });

    monsterSpawn = new THREE.Vector3(10, 0, -14);
  } else if (spec.theme === 'parallel_corridor') {
    // ── BÖLÜM 6: DERİN HAVUZ — İKİ PARALEL KORİDOR + BOŞ BEŞİK ──
    // Central dividing wall with a glass/open alcove at center showing Oğluş's empty crib
    for (let z = -22; z <= 18; z += 5.5) {
      if (Math.abs(z) < 4.5) continue;
      pushWall(0, z, 1.4, 5.3, H);
    }
    // Left & Right walkway platforms
    for (let z = 18; z >= -20; z -= 5.0) {
      pushPlat(-8.5, z, 4.4, 3.8, 0.72);
      pushPlat(8.5, z, 4.4, 3.8, 0.72);
    }
    pushPlat(0, 0, 10.5, 6.4, 0.76); // Central crib alcove!
    pushPlat(-4.5, 19.5, 5.2, 4.2, 0.72);
    pushPlat(4.5, 19.5, 5.2, 4.2, 0.72);
    pushPlat(-4.5, -21, 5.2, 4.2, 0.72);
    pushPlat(4.5, -21, 5.2, 4.2, 0.72);

    // Emotional landmark: Oğluş's empty crib + plush teddy bear!
    const crib = buildEmptyCrib();
    crib.position.set(0, 0.76, -1.6);
    group.add(crib);
    const cribLight = new THREE.PointLight(0xffe0b2, 2.2, 12, 1.5);
    cribLight.position.set(0, 2.8, -1.0);
    group.add(cribLight);

    // 4 Color beacon lamps along left corridor wall
    puzzle.colorTarget.forEach((colId, idx) => {
      const def = COLOR_SEQUENCE_PALETTE.find((c) => c.id === colId) ?? COLOR_SEQUENCE_PALETTE[0];
      const lamp = new THREE.Mesh(
        new THREE.BoxGeometry(0.45, 2.2, 1.4),
        new THREE.MeshStandardMaterial({
          color: def.hex,
          emissive: def.hex,
          emissiveIntensity: 2.0,
          roughness: 0.2,
        }),
      );
      lamp.position.set(-1.0, 2.6, 13 - idx * 8.5);
      group.add(lamp);
      const tex = createTextPlaqueTexture(String(idx + 1), '#0e1d1c', def.css, def.css);
      const badge = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.2), new THREE.MeshBasicMaterial({ map: tex }));
      badge.position.set(-1.05, 4.3, 13 - idx * 8.5);
      badge.rotation.y = -Math.PI / 2;
      group.add(badge);
      disposables.push(tex);
    });

    interactables.push({
      id: 'col_panel_6',
      type: 'color_panel',
      label: 'Renk Sırası Paneli [E]',
      pos: new THREE.Vector3(0, 1.8, -hd + 3.2),
      radius: 4.2,
    });

    monsterSpawn = new THREE.Vector3(10, 0, -16);
  } else {
    // ── BÖLÜM 7: FİNAL — OĞLUŞ'U KURTAR! ──
    pushPlat(0, 0, 9.5, 9.5, 0.86); // Central Rescue Island!
    pushPlat(0, 14, 4.8, 4.6, 0.78);
    pushPlat(0, 7.8, 4.6, 4.4, 0.82);
    pushPlat(-8.2, -9.0, 4.6, 4.6, 0.82); // Escape bridge left
    pushPlat(8.2, -9.0, 4.6, 4.6, 0.82); // Escape bridge right
    pushPlat(0, -13.5, 5.4, 5.2, 0.78);
    pushPlat(0, -19.5, 5.8, 5.0, 0.74);

    // Grand arena columns
    for (const [px, pz] of [[-12, 10], [12, 10], [-14, -2], [14, -2], [-12, -14], [12, -14]]) {
      pushPillar(px, pz, 2.5, 2.5, H);
    }

    // Stun Gun pickup right on starting approach + 2 ammo capsules
    const gunPickup = buildStunGunPickup();
    gunPickup.position.set(2.2, 0.72, hd - 7.0);
    group.add(gunPickup);
    interactables.push({
      id: 'gun_7',
      type: 'gun_pickup',
      label: 'Şok Tabancası Al (5 Mermi) [E]',
      pos: new THREE.Vector3(2.2, 1.4, hd - 7.0),
      radius: 3.2,
      mesh: gunPickup,
    });

    // Oğluş waiting calmly in warm golden spotlight on central island!
    const oglus = buildOglusModel();
    oglus.position.set(0, 0.86, 0);
    group.add(oglus);
    const oglusLight = new THREE.PointLight(0xffe082, 4.0, 16, 1.4);
    oglusLight.position.set(0, 3.6, 1.2);
    group.add(oglusLight);
    interactables.push({
      id: 'oglus_7',
      type: 'oglus_pickup',
      label: 'Oğluş\'u Kucağına Al [E]',
      pos: new THREE.Vector3(0, 1.6, 0),
      radius: 3.6,
      mesh: oglus,
    });

    // Extra ammo capsule along escape bridge
    const capMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x00e5ff,
      emissiveIntensity: 2.0,
    });
    const cap = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.36, 4, 8), capMat);
    cap.position.set(-8.2, 1.5, -9.0);
    group.add(cap);
    disposables.push(capMat);
    interactables.push({
      id: 'ammo_7',
      type: 'ammo_pickup',
      label: '+2 Yedek Şok Kapsülü [E]',
      pos: new THREE.Vector3(-8.2, 1.5, -9.0),
      radius: 3.0,
      mesh: cap,
    });

    monsterSpawn = new THREE.Vector3(-13, 0, -16);
  }

  // Pad up to ~250 structural blocks with perimeter architectural columns/beams for rich depth
  let blockCount = platforms.length + pillars.length + walls.length + ceilings.length;
  let guard = 0;
  while (blockCount < PHYSICS.BLOCKS_PER_ROOM && guard < 400) {
    guard++;
    const x = (rng() - 0.5) * (spec.width - 8);
    const z = (rng() - 0.5) * (spec.depth - 8);
    if (Math.abs(x) < 5.5 && Math.abs(z) < hd - 2) continue;
    pushPillar(x, z, 1.6 + rng() * 0.6, 1.6 + rng() * 0.6, H);
    blockCount++;
  }

  // Fluorescent overhead lights for non-blackout rooms (skipped in Level 1 since already built)
  if (spec.theme !== 'dannio_factory' && spec.theme !== 'blackout') {
    const tubeMat = new THREE.MeshBasicMaterial({
      color: spec.theme === 'final_arena' ? 0xfff3cc : 0xe4fbf2,
    });
    disposables.push(tubeMat);
    for (let z = -hd + 8; z <= hd - 8; z += 11) {
      for (const x of [-8.5, 8.5]) {
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 3.2), tubeMat);
        strip.position.set(x, H - 0.85, z);
        group.add(strip);
        fluorescentMeshes.push(strip);
      }
    }
  }

  // Build 4 InstancedMeshes (1 draw call each!) & register all AABBs in SpatialHashGrid
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  disposables.push(unitBox);

  const buildInstanced = (list: BoxPlacement[], mat: THREE.Material, name: string) => {
    if (list.length === 0) return;
    const im = new THREE.InstancedMesh(unitBox, mat, list.length);
    im.name = name;
    im.matrixAutoUpdate = false;
    const dummy = new THREE.Object3D();
    list.forEach((b, i) => {
      dummy.position.set(b.x, b.y, b.z);
      dummy.rotation.set(0, b.ry ?? 0, b.ry ? b.ry * 0.5 : 0);
      dummy.scale.set(b.w, b.h, b.d);
      dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);

      grid.insert({
        minX: b.x - b.w * 0.5,
        maxX: b.x + b.w * 0.5,
        minY: b.y - b.h * 0.5,
        maxY: b.y + b.h * 0.5,
        minZ: b.z - b.d * 0.5,
        maxZ: b.z + b.d * 0.5,
        kind: b.kind,
      });
    });
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    group.add(im);
  };

  buildInstanced(platforms, mats.yellowTile, 'PlatformsIM');
  buildInstanced(pillars, mats.wetPillar, 'PillarsIM');
  buildInstanced(walls, mats.wetWall, 'WallsIM');
  buildInstanced(ceilings, mats.wetCeiling, 'CeilingsIM');

  // Heavy bulkhead Exit Door at far north wall
  const exit = buildExitDoor(mats, spec.theme === 'final_arena');
  exit.group.position.set(0, 0.72, -hd + 0.9);
  group.add(exit.group);

  interactables.push({
    id: 'exit_door',
    type: 'exit_door',
    label: 'Çıkış Kapısı',
    pos: new THREE.Vector3(0, 1.8, -hd + 2.4),
    radius: 3.4,
  });

  // Sort safe waypoints so partner AI navigates cleanly
  safeWaypoints.sort((a, b) => b.z - a.z);

  let doorSlide = 0;

  return {
    spec,
    group,
    grid,
    blockCount: platforms.length + pillars.length + walls.length + ceilings.length,
    spawnPos,
    spawnYaw,
    monsterSpawn,
    partnerSpawn,
    exitPos,
    exitDoorMesh: exit.group,
    exitDoorLeft: exit.doorLeaf,
    exitDoorLight: exit.statusMat,
    exitGlowLight: exit.glowLight,
    interactables,
    safeWaypoints,
    fluorescentMeshes,
    disposables,
    openExitDoor() {
      exit.statusMat.color.setHex(0x69f0ae);
      exit.statusMat.emissive.setHex(0x00e676);
      exit.glowLight.color.setHex(0x69f0ae);
      exit.glowLight.intensity = 3.6;
    },
    update(elapsed: number, dt: number, doorOpen: boolean) {
      // Animate floating pickups gently
      for (const item of interactables) {
        if (!item.used && item.mesh && (item.type === 'keycard' || item.type === 'gun_pickup' || item.type === 'ammo_pickup')) {
          item.mesh.rotation.y = elapsed * 1.6;
          if (item.type === 'keycard') {
            item.mesh.position.y = 2.05 + Math.sin(elapsed * 3.0) * 0.14;
          }
        }
        if (item.type === 'oglus_pickup' && item.mesh && !item.used) {
          item.mesh.position.y = 0.86 + Math.sin(elapsed * 2.4) * 0.03;
          item.mesh.rotation.y = Math.sin(elapsed * 1.2) * 0.15;
        }
      }
      // Smoothly slide exit door upward when unlocked
      const targetSlide = doorOpen || spec.theme === 'final_arena' ? 2.95 : 0;
      doorSlide = THREE.MathUtils.damp(doorSlide, targetSlide, 4.5, dt);
      exit.doorLeaf.position.y = 1.58 + doorSlide;
    },
  };
}
