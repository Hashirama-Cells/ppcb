// The eye: behind the player on the line to his target, so what he aims at is always ahead.
import * as THREE from 'three';
const { sin, cos, PI, min, max, exp, atan2, hypot, random, abs } = Math, clamp = (x, a, b) => max(a, min(b, x)), wrap = a => atan2(sin(a), cos(a)), mix = (a, b, t) => a + (b - a) * t;

export function createCamera(cam) {
  const at = new THREE.Vector3(0, 9, 15), look = new THREE.Vector3(), want = new THREE.Vector3(), to = new THREE.Vector3(), side = new THREE.Vector3(); let yaw = 0, shake = 0, roll = 0, low = 0, high = 0, near = 0, wide = false, fov = 55, t = 0;
  const lens = f => { fov = mix(fov, f, .2); if (abs(cam.fov - fov) > .05) { cam.fov = fov; cam.updateProjectionMatrix(); } };
  function put(dt, k) { at.lerp(want, 1 - exp(-dt / k)); look.lerp(to, 1 - exp(-dt / (k * .7))); t += dt; cam.position.copy(at); cam.up.set(0, 1, 0); cam.lookAt(look); if (roll) cam.rotateZ(roll); if (shake > .001) { const s = shake * shake * 1.5; cam.rotateX(sin(t * 71) * s * .02); cam.rotateY(sin(t * 57 + 1) * s * .02); cam.rotateZ(sin(t * 43 + 2) * s * .012); shake = max(0, shake - dt * 4); } }
  return {
    get yaw() { return yaw; },
    get forward() { return { x: sin(yaw), z: cos(yaw) }; },
    shape(w, h) { wide = w > h; },
    hit(k) { shake = min(1, max(shake, k)); },
    /** me = where the player's hull is drawn, foe = where the target is, or null */
    follow(dt, me, foe, o = {}) {
      if (foe) { const dx = foe.x - me.x, dz = foe.z - me.z; if (hypot(dx, dz) > 2.5) { const d = wrap(atan2(dx, dz) - yaw); yaw += clamp(d * (1 - exp(-dt * 5)), -2.1 * dt, 2.1 * dt); } } else if (o.facing != null) yaw += clamp(wrap(o.facing - yaw), -1.2 * dt, 1.2 * dt);
      low += ((o.down ? 1 : 0) - low) * (1 - exp(-dt * 7)); high += ((o.airborne ? 1 : 0) - high) * (1 - exp(-dt * 4)); near = foe ? hypot(foe.x - me.x, foe.z - me.z) : 12;
      const back = (wide ? 13 : 14.6) * (1 - .2 * low) + 3 * high, up = (wide ? 6.2 : 8.4) * (1 - .25 * low) + high * 1.5, f = { x: sin(yaw), z: cos(yaw) }, ahead = clamp(near * (wide ? .5 : .42), 3, wide ? 7 : 6);
      want.set(me.x - f.x * back, max(me.y, 0) * .6 + up, me.z - f.z * back);
      // the eye may stand behind a wall: walls are drawn from the inside only. So the picture is the same at the wall, where every fight begins, as in the middle
      to.set(me.x + f.x * ahead, max(0, me.y) * .55 + (wide ? .9 : -.2), me.z + f.z * ahead);
      roll = mix(roll, o.tilt ?? 0, .1); lens(wide ? 44 : 54); put(dt, .16);
    },
    start(me, y) { yaw = y; const f = { x: sin(yaw), z: cos(yaw) }; at.set(me.x - f.x * 24, 17, me.z - f.z * 24); look.set(me.x, 2, me.z); roll = 0; shake = 0; },
    /** the garage: turned by hand */
    orbit(dt, c, a, dist, h, y, f, snap) { yaw = a; want.set(c.x + sin(a) * dist, h, c.z + cos(a) * dist); to.set(c.x, y, c.z); roll = 0; lens(f); if (snap) { at.copy(want); look.copy(to); fov = f; } put(dt, .09); },
    jump() { at.copy(want); look.copy(to); },
    pull(p) { side.set(p.x, p.y, p.z); return at.distanceTo(side); }, get at() { return at; },
  };
}
