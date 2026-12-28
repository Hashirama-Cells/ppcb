// Who fights whom. The game asks for the machines of a fight and hands them to createSim.
import { DEFAULT_BUILDS } from './parts.js';

/** the first fight ever: one foe alone that fires itself off its feet, 18 m ahead. The others come after 20 s. First to 3. */
export const firstFight = (seed = 1) => ({ seed, arena: 'lido', limit: { time: 180, wrecks: 3 }, machines: [
  { id: 'you', team: 0, driver: 'player', ...DEFAULT_BUILDS.crab, at: { x: -20, z: 9, yaw: Math.PI } },
  { id: 'foe1', team: 1, driver: 'green', chassis: 'stilt', roof: 'breaker', belly: null, gadget: null, script: 'firstFoe', at: { x: -20, z: -9, yaw: 0 } },
  { id: 'mate1', team: 0, driver: 'green', ...DEFAULT_BUILDS.crab, joinAt: 20 }, { id: 'foe2', team: 1, driver: 'green', ...DEFAULT_BUILDS.crab, joinAt: 20 },
  { id: 'mate2', team: 0, driver: 'green', ...DEFAULT_BUILDS.crab, joinAt: 20 }, { id: 'foe3', team: 1, driver: 'green', ...DEFAULT_BUILDS.crab, joinAt: 20 },
] });

export const LEVEL_NAMES = ['green', 'regular', 'ace'];
/** levels = the three foes' levels last time, results = last fights, 1 won, 0 lost, .5 even. One step for one foe at a time. */
export function nextLevels(levels, results) {
  const l = [...levels], last = results.slice(-5), rate = last.reduce((a, b) => a + b, 0) / (last.length || 1), at = x => LEVEL_NAMES.indexOf(x);
  if (last.length < 2) return l;
  if (rate > .6) { const i = l.reduce((b, x, k) => at(x) < at(l[b]) ? k : b, 0); l[i] = LEVEL_NAMES[Math.min(2, at(l[i]) + 1)]; }
  else if (rate < .4) { const i = l.reduce((b, x, k) => at(x) > at(l[b]) ? k : b, 0); l[i] = LEVEL_NAMES[Math.max(0, at(l[i]) - 1)]; }
  return l;
}
/** your friends are as good as the weakest foe, so that it is you who tips the fight. After a lost fight: one step better */
export const mateLevel = (levels, lost = 0) => LEVEL_NAMES[Math.min(2, Math.min(...levels.map(l => Math.max(0, LEVEL_NAMES.indexOf(l)))) + (lost >= 1 ? 1 : 0))];
/** a normal fight. build = the player's, foes = three rivals: { id, driver, chassis, roof, belly, gadget, book, counters }, lost = fights lost in a row */
export const normalFight = ({ seed, build, foes, lost = 0, mates = [DEFAULT_BUILDS.stilt, DEFAULT_BUILDS.crab] }) => ({ seed, arena: 'lido', limit: { time: 180, wrecks: 12 }, machines: [
  { id: 'you', team: 0, driver: 'player', ...build }, ...mates.map((m, i) => ({ id: 'mate' + (i + 1), team: 0, driver: mateLevel(foes.map(f => f.driver), lost), ...m })), ...foes.map(f => ({ ...f, team: 1 })) ] });
