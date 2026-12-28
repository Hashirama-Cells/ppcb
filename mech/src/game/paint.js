// The materials: enamel over iron for everything that moves, glazed tile for the bath, steel, water, sky. And the pools of equal shapes drawn in one call each.
import * as THREE from 'three';
import { HEX, col } from './look.js';

const lin = (hex, k = 1) => { const c = col(hex); return `vec3(${(c.r * k).toFixed(4)}, ${(c.g * k).toFixed(4)}, ${(c.b * k).toFixed(4)})`; };
const swap = (s, from, to) => { if (!s.includes(from)) throw new Error('shader part missing: ' + from); return s.replace(from, to); };

/**
 * Enamel. Per instance: paint colour, st = (damage 0..1, temperature 0..1.2, white flash 0..1, cut 0..8), sx = (core 0..1, seed, torn edge heat 0..1, wet 0..1).
 * cut 1..4 keeps one quarter of a hull (loose wreck pieces): the points beyond the cut are pulled into its plane.
 */
const VERT_HEAD = `attribute vec4 st; attribute vec4 sx; varying vec4 vSt; varying vec4 vSx; varying vec3 vLocal; varying float vCut;`;
const CUT = `
  vCut = 0.0;
  if (st.w > .5) { float k = st.w - 1.0; vec2 sg = vec2(mod(k, 2.0) > .5 ? 1.0 : -1.0, k > 1.5 ? 1.0 : -1.0); vec2 q = transformed.xz * sg; float jag = .06 * sin(transformed.y * 19.0 + k);
    if (q.x < jag) { transformed.x = jag * sg.x; vCut = 1.0; } if (q.y < jag) { transformed.z = jag * sg.y; vCut = 1.0; } }`;
export function enamel(noise, env) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .3, metalness: 0, envMapIntensity: env });
  m.onBeforeCompile = s => {
    s.uniforms.noiseMap = { value: noise };
    s.vertexShader = swap(s.vertexShader, '#include <common>', `#include <common>\n${VERT_HEAD} attribute vec4 mask; varying vec4 vMask; varying vec3 vPaint; varying vec3 vLn;`);
    s.vertexShader = swap(s.vertexShader, '#include <begin_vertex>', `#include <begin_vertex>\n vLocal = position; vMask = mask; vSt = st; vSx = sx; vLn = normal; ${CUT}`);
    s.vertexShader = swap(s.vertexShader, '#include <color_vertex>', `vColor = vec4(color, 1.0);\n vPaint = instanceColor;`);
    s.fragmentShader = swap(s.fragmentShader, '#include <common>', `#include <common>\n uniform sampler2D noiseMap; varying vec4 vSt; varying vec4 vSx; varying vec3 vLocal; varying vec4 vMask; varying vec3 vPaint; varying vec3 vLn; varying float vCut;
      vec3 heatColour(float t) { return vec3(smoothstep(.12, .62, t) * 1.5, smoothstep(.42, 1.0, t) * .95, smoothstep(.85, 1.25, t) * .8) ; }`);
    s.fragmentShader = swap(s.fragmentShader, '#include <color_fragment>', `
      vec3 an = abs(vLn); vec2 nuv = (an.x > an.y && an.x > an.z ? vLocal.zy : an.y > an.z ? vLocal.xz : vLocal.xy) * .43 + vSx.y;
      vec4 nz = texture2D(noiseMap, nuv);
      float painted = step(.5, vMask.x), ry = vMask.y, aw = fwidth(ry) * .7 + .001, rim = smoothstep(.66 - aw, .66 + aw, ry) * painted, pin = smoothstep(.5 - aw, .5 + aw, ry) * (1.0 - smoothstep(.58 - aw, .58 + aw, ry)) * painted;
      vec3 coat = mix(vPaint, vPaint * .2 + ${lin(HEX.ink, .35)}, rim);
      coat = mix(coat, ${lin(HEX.cream, .9)}, pin); coat *= .94 + .12 * nz.b;
      vec3 bare = mix(${lin(HEX.iron, .95)}, ${lin('#B4674A')}, nz.b * nz.r);
      // chips: the enamel jumps off where it has been struck, first at the edges
      float worn = vSt.x * .78 + .06 + .1 * vMask.y, h = nz.r * .75 + nz.b * .25, chip = smoothstep(h - .02, h + .01, worn) * painted, lip = smoothstep(h - .075, h - .06, worn) * painted * (1.0 - chip);
      float crack = (1.0 - smoothstep(.06, .16, nz.g)) * smoothstep(.3, .36, vSt.x) * painted * (1.0 - chip);
      vec3 body = painted > .5 ? coat : vColor.rgb * (.9 + .2 * nz.b);
      body = mix(body, ${lin(HEX.cream, .95)}, lip); body = mix(body, bare, chip); body = mix(body, ${lin(HEX.dark, .5)}, crack);
      body = mix(body, bare * .8, step(.5, vCut));
      // soot low down, and darker when wet
      body *= mix(1.0, .72, vSx.w);
      diffuseColor.rgb = body;`);
    s.fragmentShader = swap(s.fragmentShader, '#include <roughnessmap_fragment>', `float roughnessFactor = mix(painted > .5 ? .24 : .55, .85, max(chip, max(crack, step(.5, vCut)))); roughnessFactor = mix(roughnessFactor, .12, vSx.w * .7);`);
    s.fragmentShader = swap(s.fragmentShader, '#include <emissivemap_fragment>', `
      totalEmissiveRadiance += heatColour(vSt.y) * vMask.z * 1.6;
      totalEmissiveRadiance += vMask.w * mix(vec3(.55, .03, .01), ${lin('#FFD27A', 1.5)}, vSx.x) * (vSx.x > .001 ? 1.0 : .06);
      totalEmissiveRadiance += vec3(1.6, .42, .08) * vSx.z * max(step(.5, vCut), smoothstep(.75, 1.0, vMask.y) * .7 * painted + lip);
      totalEmissiveRadiance += vec3(1.0, .93, .8) * vSt.z * .85;`);
  };
  m.customProgramCacheKey = () => 'enamel';
  return m;
}
export function enamelDepth() {
  const m = new THREE.MeshDepthMaterial();
  m.onBeforeCompile = s => { s.vertexShader = swap(s.vertexShader, '#include <common>', '#include <common>\nattribute vec4 st;'); s.vertexShader = swap(s.vertexShader, '#include <begin_vertex>', `#include <begin_vertex>\n float vCut; ${CUT}`); };
  m.customProgramCacheKey = () => 'enamelDepth'; return m;
}

/** many equal shapes, one draw call. start(), put() for each, then end() */
export class Pool {
  /** true while something outside the picture is worked out */
  static off = false;
  constructor(scene, geo, mat, max, { shadow = true, depth = null, receive = true } = {}) {
    this.max = max; this.n = 0; geo = geo.clone(); this.st = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); this.sx = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); for (const a of [this.st, this.sx]) a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('st', this.st); geo.setAttribute('sx', this.sx);
    const m = this.mesh = new THREE.InstancedMesh(geo, mat, max); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3); m.instanceColor.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false; m.castShadow = shadow; m.receiveShadow = receive; if (depth) m.customDepthMaterial = depth; m.count = 0; m.visible = false; scene.add(m);
    // the shadow is drawn from the coarse version
    const { full, rough } = geo.userData; if (rough) { m.onBeforeShadow = () => geo.setDrawRange(full, rough); m.onAfterShadow = () => geo.setDrawRange(0, full); }
  }
  start() { this.n = 0; }
  put(mat, c, dmg = 0, heat = 0, flash = 0, cut = 0, core = 0, seed = 0, torn = 0, wet = 0) {
    if (Pool.off || this.n >= this.max) return; const i = this.n++; mat.toArray(this.mesh.instanceMatrix.array, i * 16); const k = i * 3, C = this.mesh.instanceColor.array; C[k] = c.r; C[k + 1] = c.g; C[k + 2] = c.b;
    const a = this.st.array, b = this.sx.array, j = i * 4; a[j] = dmg; a[j + 1] = heat; a[j + 2] = flash; a[j + 3] = cut; b[j] = core; b[j + 1] = seed; b[j + 2] = torn; b[j + 3] = wet;
  }
  end() {
    const m = this.mesh, n = this.n; m.count = n; m.visible = n > 0; if (!n) return;
    for (const [a, s] of [[m.instanceMatrix, 16], [m.instanceColor, 3], [this.st, 4], [this.sx, 4]]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * s); a.needsUpdate = true; }
  }
}

/** glazed tile. kind: 0 plain colour, 1 floor with the mosaic, 2 outer wall with waves, 3 block */
export function tile(noise, floorMap, shade, env) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5, metalness: 0, envMapIntensity: env });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { noiseMap: { value: noise }, floorMap: { value: floorMap }, shadeMap: { value: shade } });
    s.vertexShader = swap(s.vertexShader, '#include <common>', '#include <common>\nattribute float kind; varying float vKind; varying vec3 vW; varying vec3 vNw;');
    s.vertexShader = swap(s.vertexShader, '#include <begin_vertex>', '#include <begin_vertex>\n vKind = kind; vW = position; vNw = normal;');
    s.fragmentShader = swap(s.fragmentShader, '#include <common>', `#include <common>\n uniform sampler2D noiseMap, floorMap, shadeMap; varying float vKind; varying vec3 vW; varying vec3 vNw;
      float hash1(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`);
    s.fragmentShader = swap(s.fragmentShader, '#include <color_fragment>', `
      vec3 an = abs(vNw); vec2 wuv = an.y > .6 ? vW.xz : an.x > an.z ? vW.zy : vW.xy;
      float size = vKind > 1.5 && an.y < .6 ? .25 : .25; vec2 cell = floor(wuv / size + .001), f = abs(fract(wuv / size + .001) - .5);
      float px = max(fwidth(wuv.x), fwidth(wuv.y)) / size, far = clamp(1.4 - px * 2.6, 0.0, 1.0);
      float grout = smoothstep(.44 - px * .5, .47 + px * .5, max(f.x, f.y)) * far, rnd = hash1(cell);
      vec4 nz = texture2D(noiseMap, wuv * .09), n2 = texture2D(noiseMap, wuv * .5);
      vec3 base = diffuseColor.rgb * vColor.rgb; float dirt = 1.0;
      vec2 fuv = vec2((vW.x + 30.0) / 60.0, (vW.z + 20.0) / 40.0);
      if (vKind > .5 && vKind < 1.5) { base *= texture2D(floorMap, fuv).rgb; dirt = texture2D(shadeMap, fuv).r; }
      if (vKind > 1.5 && an.y < .6) {
        float t = vKind < 2.5 ? 1.0 : .0, wave = 4.0 + 1.6 * sin(cell.x * .42) + 1.2 * sin(cell.x * .17 + 1.3), y = cell.y;
        base = mix(base, y < wave - 2.0 ? ${lin('#17307E')} : y < wave ? ${lin('#1D8F8C')} : y < wave + 1.0 ? ${lin('#8FD3C4')} : base, t);
        if (vKind > 2.5) base = mix(base, ${lin('#8C4A83')}, step(vColor.a, .5) + step(1.5, y) * step(y, 2.5));
        dirt = mix(.62, 1.0, smoothstep(-.1, 1.1, vW.y + nz.r * .5));
      }
      base *= .93 + .14 * rnd * far + .07 * (1.0 - far); base = mix(base, base * vec3(.62, .52, .5), grout * .75);
      // a few tiles have lost their glaze
      float lost = step(.985, rnd) * far * step(.5, vKind); base = mix(base, ${lin('#C98F74')} * (.7 + .4 * n2.b), lost);
      base *= mix(vec3(.6, .45, .48), vec3(1.0), dirt); base *= .9 + .16 * nz.r;
      diffuseColor.rgb = base;`);
    s.fragmentShader = swap(s.fragmentShader, '#include <roughnessmap_fragment>', `float roughnessFactor = vKind < .5 ? .7 : mix(.3 + .25 * nz.r, .85, max(grout, lost)); `);
    s.fragmentShader = swap(s.fragmentShader, '#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n normal = normalize(normal + (vec3(rnd, hash1(cell + 7.0), hash1(cell + 3.0)) - .5) * .05 * far * step(.5, vKind));`);
  };
  m.customProgramCacheKey = () => 'tile'; return m;
}

/** water: clear at the edge, caustic lines, rings where something fell in */
export function waterMaterial(noise) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { time: { value: 0 }, noiseMap: { value: noise }, rings: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, -99, 0)) }, sun: { value: new THREE.Vector3(0, 1, 0) } },
    vertexShader: 'varying vec3 vW; varying vec3 vE; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vE = cameraPosition - w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `uniform float time; uniform sampler2D noiseMap; uniform vec4 rings[4]; uniform vec3 sun; varying vec3 vW; varying vec3 vE;
      void main() {
        vec2 p = vW.xz; vec2 a = texture2D(noiseMap, p * .06 + time * vec2(.012, .008)).rb, b = texture2D(noiseMap, p * .09 - time * vec2(.01, .013)).br; vec2 n2 = (a - b);
        float foam = 0.0; for (int i = 0; i < 4; i++) { float t = time - rings[i].z, r = length(p - rings[i].xy), w = t * 4.0; float k = exp(-pow((r - w) * 1.6, 2.0)) * exp(-t * 1.5) * rings[i].w * step(0.0, t); foam += k; n2 += normalize(p - rings[i].xy + .001) * k * .8; }
        vec3 n = normalize(vec3(n2.x * .55, 1.0, n2.y * .55)), e = normalize(vE); float fr = pow(1.0 - max(dot(n, e), 0.0), 4.0);
        float ca = texture2D(noiseMap, p * .11 + n2 * .12).g; ca = 1.0 - smoothstep(.0, .22, ca);
        float edge = max(smoothstep(9.0, 10.0, abs(p.x) + n2.x * .7), smoothstep(7.3, 8.0, abs(p.y) + n2.y * .5));
        vec3 c = mix(${lin(HEX.water, .8)}, ${lin(HEX.foam)}, clamp(ca * .6 + foam * .9 + edge * .5 * ca, 0.0, 1.0));
        c = mix(c, ${lin(HEX.skyLow)}, fr * .7); c += vec3(1.0, .85, .6) * pow(max(dot(reflect(-e, n), sun), 0.0), 90.0) * 1.6;
        gl_FragColor = vec4(c, clamp(.24 + fr * .5 + foam * .5 + ca * .26 + edge * .1, 0.0, .95));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

export function skyMaterial(sun) {
  return new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { sun: { value: sun } },
    vertexShader: 'varying vec3 vD; void main() { vD = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `uniform vec3 sun; varying vec3 vD; float h1(vec2 p) { return fract(sin(dot(p, vec2(12.98, 78.2))) * 43758.5); }
      void main() { vec3 d = normalize(vD); float y = d.y; vec3 c = mix(${lin('#FFE3B4')}, ${lin('#F9B491')}, smoothstep(0.0, .22, y)); c = mix(c, ${lin('#8FB7D6')}, smoothstep(.16, .62, y)); c = mix(c, ${lin('#4F86C2')}, smoothstep(.55, 1.0, y));
        float s = max(dot(d, sun), 0.0); c += vec3(1.0, .72, .38) * (pow(s, 6.0) * .35 + smoothstep(.9975, .9985, s) * 1.4);
        // long flat clouds, cut like paper
        float a = atan(d.x, d.z), k = 0.0; for (int i = 0; i < 3; i++) { float f = float(i); float w = sin(a * (3.0 + f * 2.0) + f * 2.1) * .5 + sin(a * (7.0 + f * 3.0) + f) * .3; k = max(k, smoothstep(.0, .006, .03 * w - abs(y - .11 - f * .085))); }
        c = mix(c, ${lin('#FFF1DC')}, k * .75);
        float sea = 1.0 - smoothstep(-.002, .002, y); vec3 w = mix(${lin('#2C8E97')}, ${lin('#F6CFA0')}, smoothstep(-.12, 0.0, y) * .75); float dash = step(.8, h1(vec2(floor(a * 46.0 / max(.12, -y * 6.0) + floor(y * 420.0) * .37), floor(y * 420.0)))) * smoothstep(-.35, -.01, y); w += dash * .13 * (1.0 + 5.0 * pow(max(dot(normalize(d.xz), normalize(sun.xz)), 0.0), 14.0)); c = mix(c, w, sea);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
}
