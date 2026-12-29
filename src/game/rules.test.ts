import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS, PHYSICS } from '../config/constants';
import {
  createPuzzleData,
  createSeededRng,
  formatTimeMMSS,
  rayHitsCylinder,
  resolvePlayerCollisions,
  SpatialHashGrid,
  stepMonsterFSM,
  validateAllLevelMessages,
  verifyColorSequence,
  verifyOrderedSwitch,
  verifySymbols,
  verifyWallCode,
} from './rules';

test('all 7 chapters exist and Chapter 1 features Dannio Fabrikası', () => {
  assert.equal(LEVELS.length, 7);
  assert.equal(LEVELS[0].theme, 'dannio_factory');
  assert.match(LEVELS[0].title, /Dannio/i);
});

test('all Oğluş speech bubbles strictly exclude forbidden family words', () => {
  assert.equal(validateAllLevelMessages(), true);
});

test('Mulberry32 seeded PRNG is deterministic', () => {
  const r1 = createSeededRng(84920173);
  const r2 = createSeededRng(84920173);
  for (let i = 0; i < 10; i++) {
    assert.equal(r1(), r2());
  }
});

test('spatial hash grid resolves platform landing and water trigger rule', () => {
  const grid = new SpatialHashGrid(4);
  grid.insert({ minX: -2, maxX: 2, minY: -0.5, maxY: 0.72, minZ: -2, maxZ: 2, kind: 'platform' });

  // Standing on yellow platform
  const onPlat = { x: 0, y: 0.65, z: 0, vx: 0, vy: -1, vz: 0, grounded: false, onWater: false };
  const r1 = resolvePlayerCollisions(onPlat, grid);
  assert.equal(onPlat.grounded, true);
  assert.equal(onPlat.y, 0.72);
  assert.equal(r1.touchedWater, false);

  // Off platform touching water (y <= 0.05)
  const inWater = { x: 10, y: -0.4, z: 10, vx: 0, vy: -2, vz: 0, grounded: false, onWater: false };
  const r2 = resolvePlayerCollisions(inWater, grid);
  assert.equal(r2.touchedWater, true);
  assert.equal(inWater.y, PHYSICS.WATER_FLOOR_Y);
});

test('monster FSM transitions accurately across water alert, stun, and kill capture', () => {
  assert.equal(
    stepMonsterFSM({
      fsm: 'DORMANT',
      waterTriggered: true,
      alwaysChase: false,
      distToPlayer: 12,
      stunTimer: 0,
      calmTimer: 8,
      hasLineOfSight: false,
    }),
    'SPRINT_CHASE',
  );

  assert.equal(
    stepMonsterFSM({
      fsm: 'SPRINT_CHASE',
      waterTriggered: true,
      alwaysChase: true,
      distToPlayer: 5,
      stunTimer: 5.5,
      calmTimer: 8,
      hasLineOfSight: true,
    }),
    'STUNNED',
  );

  assert.equal(
    stepMonsterFSM({
      fsm: 'SPRINT_CHASE',
      waterTriggered: false,
      alwaysChase: true,
      distToPlayer: 1.0,
      stunTimer: 0,
      calmTimer: 0,
      hasLineOfSight: true,
    }),
    'KILL_CAPTURE',
  );
});

test('stun gun raycast hits monster cylinder cleanly within range', () => {
  const t = rayHitsCylinder(0, 1.6, 5, 0, 0, -1, 0, 0, -2, 0.82, 2.6, 28);
  assert.ok(t !== null && Math.abs(t - 6.18) < 0.05);

  const miss = rayHitsCylinder(0, 1.6, 5, 1, 0, 0, 0, 0, -2, 0.82, 2.6, 28);
  assert.equal(miss, null);
});

test('all puzzle verifiers handle valid and invalid attempts correctly', () => {
  const p3 = createPuzzleData(3, 1234);
  assert.equal(verifyWallCode(p3, '0000'), false);
  assert.equal(verifyWallCode(p3, p3.wallCode), true);
  assert.equal(p3.doorOpen, true);

  const p4 = createPuzzleData(4, 1234);
  assert.equal(verifyOrderedSwitch(p4, 2), 'wrong');
  assert.equal(verifyOrderedSwitch(p4, 1), 'ok');
  assert.equal(verifyOrderedSwitch(p4, 2), 'ok');
  assert.equal(verifyOrderedSwitch(p4, 3), 'complete');

  const p5 = createPuzzleData(5, 1234);
  assert.equal(verifySymbols(p5, ['▲', '▲', '▲']), false);
  assert.equal(verifySymbols(p5, p5.symbolTarget), true);

  const p6 = createPuzzleData(6, 1234);
  assert.equal(verifyColorSequence(p6, ['red', 'red', 'red', 'red']), false);
  assert.equal(verifyColorSequence(p6, p6.colorTarget), true);

  assert.equal(formatTimeMMSS(125), '02:05');
});
