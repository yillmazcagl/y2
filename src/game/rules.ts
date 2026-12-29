import {
  COLOR_SEQUENCE_PALETTE,
  FORBIDDEN_OGLU_WORDS,
  LEVELS,
  MonsterFSM,
  PHYSICS,
  SYMBOL_LIST,
} from '../config/constants';

/**
 * Deterministic 32-bit PRNG (Mulberry32) so every room layout & puzzle code
 * is reproducible from seed + level number.
 */
export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface AABB {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
  kind: 'platform' | 'pillar' | 'wall' | 'ceiling' | 'prop';
}

export class SpatialHashGrid {
  private readonly cellSize: number;
  private readonly buckets = new Map<string, AABB[]>();

  constructor(cellSize: number = PHYSICS.CELL_SIZE) {
    this.cellSize = cellSize;
  }

  private key(cx: number, cz: number): string {
    return `${cx},${cz}`;
  }

  clear(): void {
    this.buckets.clear();
  }

  insert(box: AABB): void {
    const minCx = Math.floor(box.minX / this.cellSize);
    const maxCx = Math.floor(box.maxX / this.cellSize);
    const minCz = Math.floor(box.minZ / this.cellSize);
    const maxCz = Math.floor(box.maxZ / this.cellSize);
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const k = this.key(cx, cz);
        let list = this.buckets.get(k);
        if (!list) {
          list = [];
          this.buckets.set(k, list);
        }
        list.push(box);
      }
    }
  }

  query(x: number, z: number, radius: number): AABB[] {
    const minCx = Math.floor((x - radius) / this.cellSize);
    const maxCx = Math.floor((x + radius) / this.cellSize);
    const minCz = Math.floor((z - radius) / this.cellSize);
    const maxCz = Math.floor((z + radius) / this.cellSize);
    const seen = new Set<AABB>();
    const out: AABB[] = [];
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const list = this.buckets.get(this.key(cx, cz));
        if (!list) continue;
        for (const b of list) {
          if (!seen.has(b)) {
            seen.add(b);
            out.push(b);
          }
        }
      }
    }
    return out;
  }
}

export interface PlayerMoveState {
  x: number;
  y: number; // feet Y
  z: number;
  vx: number;
  vy: number;
  vz: number;
  grounded: boolean;
  onWater: boolean;
}

/**
 * Resolves vertical and horizontal capsule-vs-AABB collisions using the spatial hash grid.
 */
export function resolvePlayerCollisions(
  state: PlayerMoveState,
  grid: SpatialHashGrid,
  radius: number = PHYSICS.PLAYER_RADIUS,
  height: number = PHYSICS.PLAYER_HEIGHT,
): { hitFloor: boolean; touchedWater: boolean } {
  const candidates = grid.query(state.x, state.z, radius + 0.6);
  let grounded = false;
  let hitFloor = false;

  // Horizontal push-out against solid vertical blocks (pillars, walls, props, tall platform sides)
  for (const box of candidates) {
    if (box.kind === 'ceiling') continue;
    const overlapY = state.y + height > box.minY + 0.05 && state.y < box.maxY - 0.16;
    if (!overlapY) continue;

    // Skip horizontal push if player is clearly stepping onto the top edge of a low platform
    if (box.kind === 'platform' && state.y >= box.maxY - 0.28) {
      continue;
    }

    const closestX = Math.max(box.minX, Math.min(state.x, box.maxX));
    const closestZ = Math.max(box.minZ, Math.min(state.z, box.maxZ));
    const dx = state.x - closestX;
    const dz = state.z - closestZ;
    const distSq = dx * dx + dz * dz;

    if (distSq < radius * radius) {
      const dist = Math.sqrt(distSq);
      if (dist > 0.0001) {
        const push = radius - dist;
        state.x += (dx / dist) * push;
        state.z += (dz / dist) * push;
      } else {
        // Inside AABB fallback: push out along shallowest axis
        const penLeft = Math.abs(state.x - box.minX);
        const penRight = Math.abs(box.maxX - state.x);
        const penBack = Math.abs(state.z - box.minZ);
        const penFront = Math.abs(box.maxZ - state.z);
        const minPen = Math.min(penLeft, penRight, penBack, penFront);
        if (minPen === penLeft) state.x = box.minX - radius;
        else if (minPen === penRight) state.x = box.maxX + radius;
        else if (minPen === penBack) state.z = box.minZ - radius;
        else state.z = box.maxZ + radius;
      }
    }
  }

  // Vertical landing on platforms or water floor
  let highestSupport: number = PHYSICS.WATER_FLOOR_Y;
  for (const box of candidates) {
    if (box.kind !== 'platform' && box.kind !== 'prop') continue;
    const withinX = state.x + radius * 0.72 > box.minX && state.x - radius * 0.72 < box.maxX;
    const withinZ = state.z + radius * 0.72 > box.minZ && state.z - radius * 0.72 < box.maxZ;
    if (!withinX || !withinZ) continue;
    if (state.y >= box.maxY - 0.36 && state.vy <= 0.1) {
      if (box.maxY > highestSupport) {
        highestSupport = box.maxY;
      }
    }
  }

  if (state.y <= highestSupport) {
    if (!state.grounded && state.vy < -2.0) {
      hitFloor = true;
    }
    state.y = highestSupport;
    state.vy = 0;
    grounded = true;
  }

  state.grounded = grounded;
  const touchedWater = state.y <= PHYSICS.WATER_TRIGGER_Y;
  state.onWater = touchedWater;
  return { hitFloor, touchedWater };
}

/**
 * Ray-vs-vertical-cylinder hit test for the Stun Gun (generous mobile-friendly hitbox).
 */
export function rayHitsCylinder(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  cx: number,
  cyBottom: number,
  cz: number,
  radius: number,
  height: number,
  maxDist: number,
): number | null {
  const lx = ox - cx;
  const lz = oz - cz;
  const a = dx * dx + dz * dz;
  if (a < 1e-6) return null;
  const b = 2 * (lx * dx + lz * dz);
  const c = lx * lx + lz * lz - radius * radius;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return null;
  const sqrtD = Math.sqrt(disc);
  const t1 = (-b - sqrtD) / (2 * a);
  const t2 = (-b + sqrtD) / (2 * a);
  for (const t of [t1, t2]) {
    if (t >= 0 && t <= maxDist) {
      const hitY = oy + dy * t;
      if (hitY >= cyBottom - 0.25 && hitY <= cyBottom + height + 0.25) {
        return t;
      }
    }
  }
  return null;
}

export interface MonsterDecisionInput {
  fsm: MonsterFSM;
  waterTriggered: boolean;
  alwaysChase: boolean;
  distToPlayer: number;
  stunTimer: number;
  calmTimer: number;
  hasLineOfSight: boolean;
}

export function stepMonsterFSM(input: MonsterDecisionInput): MonsterFSM {
  if (input.fsm === 'KILL_CAPTURE') return 'KILL_CAPTURE';
  if (input.stunTimer > 0) return 'STUNNED';
  if (input.fsm === 'STUNNED' && input.stunTimer <= 0) return 'SPRINT_CHASE';

  if (input.distToPlayer <= PHYSICS.MONSTER_KILL_DIST) {
    return 'KILL_CAPTURE';
  }

  if (input.alwaysChase || input.waterTriggered) {
    return 'SPRINT_CHASE';
  }

  if (input.fsm === 'SPRINT_CHASE') {
    if (input.calmTimer <= 0) return 'STALK';
    return 'SPRINT_CHASE';
  }

  if (input.fsm === 'DORMANT') {
    if (input.distToPlayer < 16 || input.hasLineOfSight && input.distToPlayer < 22) {
      return 'STALK';
    }
    return 'DORMANT';
  }

  // STALK
  if (input.hasLineOfSight && input.distToPlayer < 9.0) {
    return 'SPRINT_CHASE';
  }
  return 'STALK';
}

export function sanitizeOglusMessage(text: string): string {
  const lower = text.toLocaleLowerCase('tr-TR');
  for (const bad of FORBIDDEN_OGLU_WORDS) {
    if (lower.includes(bad)) {
      throw new Error(`Forbidden word "${bad}" found in Oğluş message: ${text}`);
    }
  }
  return text.trim();
}

export function validateAllLevelMessages(): boolean {
  for (const lvl of LEVELS) {
    sanitizeOglusMessage(lvl.oglusMainMessage);
    for (const extra of lvl.oglusExtraMessages) {
      sanitizeOglusMessage(extra);
    }
  }
  return true;
}

export interface PuzzleData {
  level: number;
  type: LevelSpec['puzzleType'];
  keycardCollected: boolean;
  switchA: boolean;
  switchB: boolean;
  switchATimer: number;
  switchBTimer: number;
  wallCode: string; // e.g. "4729"
  wallCodeFound: boolean[];
  orderedTarget: number[]; // [1, 2, 3]
  orderedProgress: number;
  symbolTarget: string[]; // 3 symbols
  symbolFound: boolean[];
  colorTarget: string[]; // 4 color ids
  colorSeen: boolean;
  carryingOglus: boolean;
  doorOpen: boolean;
  errorFlash: number;
}

export type LevelSpec = (typeof LEVELS)[number];

export function createPuzzleData(levelNum: number, seed: number): PuzzleData {
  const spec = LEVELS[Math.max(0, Math.min(LEVELS.length - 1, levelNum - 1))];
  const rng = createSeededRng(seed + levelNum * 7919);

  // 4-digit wall code (Level 3)
  let wallCode = '';
  for (let i = 0; i < 4; i++) {
    wallCode += String(1 + Math.floor(rng() * 9));
  }

  // 3 distinct symbols (Level 5)
  const symPool = [...SYMBOL_LIST];
  const symbolTarget: string[] = [];
  for (let i = 0; i < 3; i++) {
    const idx = Math.floor(rng() * symPool.length);
    symbolTarget.push(symPool.splice(idx, 1)[0]);
  }

  // 4 colors (Level 6)
  const colPool = COLOR_SEQUENCE_PALETTE.map((c) => c.id);
  const colorTarget: string[] = [];
  for (let i = 0; i < 4; i++) {
    const idx = Math.floor(rng() * colPool.length);
    colorTarget.push(colPool.splice(idx, 1)[0]);
  }

  return {
    level: levelNum,
    type: spec.puzzleType,
    keycardCollected: false,
    switchA: false,
    switchB: false,
    switchATimer: 0,
    switchBTimer: 0,
    wallCode,
    wallCodeFound: [false, false, false, false],
    orderedTarget: [1, 2, 3],
    orderedProgress: 0,
    symbolTarget,
    symbolFound: [false, false, false],
    colorTarget,
    colorSeen: false,
    carryingOglus: false,
    doorOpen: false,
    errorFlash: 0,
  };
}

export function verifyWallCode(puzzle: PuzzleData, attempt: string): boolean {
  if (attempt === puzzle.wallCode) {
    puzzle.doorOpen = true;
    return true;
  }
  puzzle.errorFlash = 0.5;
  return false;
}

export function verifyOrderedSwitch(puzzle: PuzzleData, switchNumber: number): 'ok' | 'wrong' | 'complete' {
  const expected = puzzle.orderedTarget[puzzle.orderedProgress];
  if (switchNumber === expected) {
    puzzle.orderedProgress += 1;
    if (puzzle.orderedProgress >= puzzle.orderedTarget.length) {
      puzzle.doorOpen = true;
      return 'complete';
    }
    return 'ok';
  }
  puzzle.orderedProgress = 0;
  puzzle.errorFlash = 0.6;
  return 'wrong';
}

export function verifySymbols(puzzle: PuzzleData, attempt: string[]): boolean {
  if (attempt.length !== puzzle.symbolTarget.length) {
    puzzle.errorFlash = 0.5;
    return false;
  }
  const ok = attempt.every((s, i) => s === puzzle.symbolTarget[i]);
  if (ok) {
    puzzle.doorOpen = true;
    return true;
  }
  puzzle.errorFlash = 0.5;
  return false;
}

export function verifyColorSequence(puzzle: PuzzleData, attempt: string[]): boolean {
  if (attempt.length !== puzzle.colorTarget.length) {
    puzzle.errorFlash = 0.5;
    return false;
  }
  const ok = attempt.every((c, i) => c === puzzle.colorTarget[i]);
  if (ok) {
    puzzle.doorOpen = true;
    return true;
  }
  puzzle.errorFlash = 0.5;
  return false;
}

export function formatTimeMMSS(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

export function getPuzzleProgress(puzzle: PuzzleData): { done: number; total: number; label: string } {
  switch (puzzle.type) {
    case 'keycard':
      return {
        done: puzzle.keycardCollected ? 1 : 0,
        total: 1,
        label: puzzle.keycardCollected ? 'Çıkış Kapısı Açıldı' : 'Anahtar Kartı Bul',
      };
    case 'dual_switch':
      return {
        done: (puzzle.switchA ? 1 : 0) + (puzzle.switchB ? 1 : 0),
        total: 2,
        label: puzzle.doorOpen ? 'Çıkış Kapısı Açıldı' : 'Eşzamanlı Şalter',
      };
    case 'wall_code':
      return {
        done: puzzle.doorOpen ? 4 : puzzle.wallCodeFound.filter(Boolean).length,
        total: 4,
        label: puzzle.doorOpen ? 'Kapı Açıldı' : 'Duvar Şifresi',
      };
    case 'ordered_switches':
      return {
        done: puzzle.orderedProgress,
        total: 3,
        label: puzzle.doorOpen ? 'Işıklar Açıldı' : 'Sıralı Şalter (I→II→III)',
      };
    case 'symbol_match':
      return {
        done: puzzle.doorOpen ? 3 : puzzle.symbolFound.filter(Boolean).length,
        total: 3,
        label: puzzle.doorOpen ? 'Kapı Açıldı' : 'Sembolleri Eşleştir',
      };
    case 'color_sequence':
      return {
        done: puzzle.doorOpen ? 4 : puzzle.colorSeen ? 2 : 0,
        total: 4,
        label: puzzle.doorOpen ? 'Kapı Açıldı' : 'Renk Sırası',
      };
    case 'final_rescue':
      return {
        done: puzzle.carryingOglus ? 1 : 0,
        total: 1,
        label: puzzle.carryingOglus ? 'IŞIKLI KAPIYA KOŞ!' : 'Oğluş\'u Kucağına Al!',
      };
  }
}
