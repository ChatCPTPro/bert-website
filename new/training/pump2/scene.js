// The setting: a country lane with a flooded ditch beside it. Units are roughly decimetres.
// The ditch runs along z at the left, the lane along z at the right, falling gently towards -z.
// Everything is generated here, so there are no pictures to download.
import * as T from './vendor/three.min.js';

const V = (x, y, z) => new T.Vector3(x, y, z);
const mix = (a, b, t) => a + (b - a) * t;
const clamp = v => Math.max(0, Math.min(1, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
let s0 = 7;
const rnd = () => { s0 = (s0 * 16807) % 2147483647; return s0 / 2147483647; };   // the same scene every time

/* ---------- where things are ---------- */
export const WATER = -.9;                         // level of the ditch water
export const EDDY = { x: -12, z: 1, r: 2.5 };      // above the strainer
const ROAD = [9, 44];
const ditch = z => -12 + 1.3 * Math.sin((z - 1) * .06) * smooth(12, 34, Math.abs(z - 1));
export const roadY = z => .03 * (Math.max(-130, Math.min(60, z)) - 6);

/* ---------- repeating noise, for textures and ground ---------- */
const lattice = Array.from({ length: 4096 }, rnd);
const noise = (x, y, wrap) => {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const at = (a, b) => lattice[(((a % wrap) + wrap) % wrap) + 64 * (((b % wrap) + wrap) % wrap) & 4095];
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return mix(mix(at(xi, yi), at(xi + 1, yi), u), mix(at(xi, yi + 1), at(xi + 1, yi + 1), u), v);
};
const fbm = (x, y, wrap, n = 4) => { let t = 0, a = .5; for (let i = 0; i < n; i++) { t += a * noise(x, y, Math.min(64, wrap)); x *= 2; y *= 2; wrap *= 2; a *= .5; } return t / (1 - a * 2 || 1); };
const texture = (w, h, fn, colour = true) => {
  const d = new Uint8Array(w * h * 4);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
    const c = fn(x / w, y / h); d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = c[3] ?? 255;
  }
  const t = new T.DataTexture(d, w, h);
  t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8; if (colour) t.colorSpace = T.SRGBColorSpace; t.needsUpdate = true;
  return t;
};
// A bump texture turned into surface directions, for ripples and rough ground.
const bumps = (size, strength, height) => {
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) h[y * size + x] = height(x / size, y / size);
  return texture(size, size, (u, v) => {
    const x = Math.round(u * size), y = Math.round(v * size), q = (a, b) => h[((b + size) % size) * size + (a + size) % size];
    const n = V((q(x - 1, y) - q(x + 1, y)) * strength, (q(x, y - 1) - q(x, y + 1)) * strength, 1).normalize();
    return [n.x * 127 + 128, n.y * 127 + 128, n.z * 127 + 128];
  }, false);
};

function height(x, z) {
  const d = Math.abs(x - ditch(z));
  const pad = smooth(8, 16, Math.abs(z - 2)) ;                          // level ground for the machine
  const rough = (noise(x * .35 + 40, z * .35 + 40, 64) - .5) * .5 * (x > -8 ? pad : .6);
  const toRoad = smooth(4.5, 9, x);
  let y = rough * (1 - toRoad) + roadY(z) * toRoad;
  if (x < -16) y += smooth(-16, -30, x) * 1.2;
  if (x > ROAD[1]) y += smooth(ROAD[1], ROAD[1] + 5, x) * 1.6;
  return y - 3 * (1 - smooth(1.4, 4.3, d));
}

// A rectangular grid with closer lines near the machine.
function grid(xs, zs, y, uv) {
  const p = [], t = [], idx = [], W = xs.length;
  for (const z of zs) for (const x of xs) { p.push(x, y(x, z), z); t.push(x * uv, z * uv); }
  for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < W - 1; i++) {
    const a = j * W + i; idx.push(a, a + W, a + 1, a + 1, a + W, a + W + 1);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(new Float32Array(p), 3));
  g.setAttribute('uv', new T.BufferAttribute(new Float32Array(t), 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
const lines = (...parts) => parts.flatMap(([a, b, step], i) => {
  const n = Math.round((b - a) / step), out = [];
  for (let k = i ? 1 : 0; k <= n; k++) out.push(a + (b - a) * k / n);
  return out;
});

export function buildScene() {
  const root = new T.Group();
  const put = (geo, m, x = 0, y = 0, z = 0, shadow = false) => {
    const o = new T.Mesh(geo, m); o.position.set(x, y, z); o.receiveShadow = true; o.castShadow = shadow; root.add(o); return o;
  };
  const std = (color, roughness = .9, extra = {}) => new T.MeshStandardMaterial({ color, roughness, metalness: 0, ...extra });

  /* ---------- sky: broken cloud after rain ---------- */
  const skyMap = texture(512, 256, (u, v) => {
    const up = clamp((v - .5) * 2), c = fbm(u * 8, v * 13 / (.35 + up), 8, 5), cloud = smooth(.4, .68, c) * smooth(0, .12, up);
    const sky = [mix(214, 112, up ** .6), mix(222, 152, up ** .6), mix(222, 196, up ** .6)], shade = mix(236, 178, smooth(.55, .85, c));
    const glow = 26 * Math.exp(-((u - .62) ** 2 * 60 + (up - .45) ** 2 * 14));
    return sky.map((s, i) => Math.min(255, mix(s, shade + i * 3, cloud * .85) + glow)).concat(255);
  });
  skyMap.generateMipmaps = false; skyMap.minFilter = T.LinearFilter;
  const sky = put(new T.SphereGeometry(230, 40, 24), new T.MeshBasicMaterial({ map: skyMap, side: T.BackSide, fog: false, toneMapped: false, depthWrite: false }));
  sky.receiveShadow = false;

  /* ---------- ground and road ---------- */
  const xs = lines([-150, -40, 11], [-40, -18, 1.5], [-18, 10, .5], [10, 44, 4.25], [44, 56, 1.5], [56, 170, 14]);
  const zs = lines([-190, -60, 6], [-60, -14, 2], [-14, 18, .7], [18, 50, 2], [50, 110, 6]);
  const turf = texture(256, 256, (u, v) => {
    const n = fbm(u * 8, v * 8, 8, 5), f = noise(u * 64, v * 64, 64), k = .62 + n * .5 + (f - .5) * .34;
    return [94 * k + 16 * n, 112 * k, 56 * k];
  });
  const groundGeo = grid(xs, zs, (x, z) => height(x, z) - (x > ROAD[0] + .3 && x < ROAD[1] - .6 ? .5 : x > ROAD[0] - .2 && x < ROAD[1] ? .06 : 0), .11);
  { // muddier towards the ditch and along the edge of the road
    const p = groundGeo.attributes.position, c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), n = fbm(x * .12 + 30, z * .12 + 30, 64, 3);
      const mud = clamp(1 - smooth(2.2, 4.6, Math.abs(x - ditch(z))) + (1 - smooth(.2, 1.7, Math.abs(x - ROAD[0] + .5))) * .75);
      const tone = .8 + n * .4;
      c.set([mix(tone, 1.02, mud), mix(tone, .74, mud), mix(tone, .8, mud)], i * 3);
    }
    groundGeo.setAttribute('color', new T.BufferAttribute(c, 3));
  }
  put(groundGeo, std(0xffffff, 1, { map: turf, vertexColors: true }));
  const tar = texture(256, 256, (u, v) => {
    const f = noise(u * 64, v * 64, 64) * .6 + fbm(u * 16, v * 16, 16, 4) * .4, k = 58 + f * 52;
    return [k, k, k * 1.02];
  });
  const tarBumps = bumps(256, 2.2, (u, v) => noise(u * 64, v * 64, 64));
  const roadGeo = grid(lines([ROAD[0] - .4, ROAD[1] + .4, 2.2]), lines([-190, 110, 5]), (x, z) => roadY(z), .13);
  put(roadGeo, std(0xffffff, .78, { map: tar, normalMap: tarBumps }));

  /* ---------- grass, reeds and hedges ---------- */
  const o = new T.Object3D(), tint = new T.Color();
  const scatter = (geo, m, n, place, shadow = false) => {
    const mesh = new T.InstancedMesh(geo, m, n); let k = 0;
    for (let tries = 0; k < n && tries < n * 6; tries++) {
      const hue = place(o); if (!hue) continue;
      o.updateMatrix(); mesh.setMatrixAt(k, o.matrix); mesh.setColorAt(k++, tint.setHSL(...hue));
    }
    mesh.count = k; mesh.receiveShadow = true; mesh.castShadow = shadow; mesh.frustumCulled = false; root.add(mesh); return mesh;
  };
  const tuftGeo = (blades, wide, lean) => {
    const p = [], c = [], nrm = [];
    for (let i = 0; i < blades; i++) {
      const a = i / blades * 6.283 + rnd(), h = .55 + rnd() * .45, r = .12 * rnd(), bx = Math.cos(a) * r, bz = Math.sin(a) * r;
      const sx = -Math.sin(a) * wide, sz = Math.cos(a) * wide, l = lean * (.5 + rnd()), mx = bx + Math.cos(a) * l * .35, mz = bz + Math.sin(a) * l * .35, tx = bx + Math.cos(a) * l, tz = bz + Math.sin(a) * l;
      p.push(bx - sx, -.05, bz - sz, bx + sx, -.05, bz + sz, mx + sx * .8, h * .6, mz + sz * .8, bx - sx, -.05, bz - sz, mx + sx * .8, h * .6, mz + sz * .8, mx - sx * .8, h * .6, mz - sz * .8, mx - sx * .8, h * .6, mz - sz * .8, mx + sx * .8, h * .6, mz + sz * .8, tx, h, tz);
      for (const k of [.45, .45, .85, .45, .85, .85, .85, .85, 1.15]) c.push(k, k, k);
      for (let q = 0; q < 9; q++) nrm.push(0, 1, 0);
    }
    const g = new T.BufferGeometry();
    for (const [n, d] of [['position', p], ['color', c], ['normal', nrm]]) g.setAttribute(n, new T.BufferAttribute(new Float32Array(d), 3));
    return g;
  };
  // Light both sides of a leaf alike; otherwise the backs turn black.
  const evenly = m => { m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;'); }; return m; };
  const blade = evenly(std(0xffffff, 1, { vertexColors: true, side: T.DoubleSide, envMapIntensity: .5 }));
  const clear = (x, z) => (x > -5 && x < 5 && Math.abs(z) < 3.6) || (x > -3.4 && x < 9 && z > 2 && z < 9.6);     // under the machine and hoses
  const LINE = [[-2.1, 4.6], [-.9, 6.5], [1.6, 7.5], [5.2, 7.9], [8.2, 7.75], [10.1, 7.6]];      // the discharge hose
  const underHose = (x, z) => LINE.some(([a, b], i) => {
    if (!i) return false;
    const [c, d] = LINE[i - 1], ux = a - c, uz = b - d, t = clamp(((x - c) * ux + (z - d) * uz) / (ux * ux + uz * uz));
    return Math.hypot(x - c - ux * t, z - d - uz * t) < .75;
  });
  const grass = scatter(tuftGeo(7, .035, .35), blade, 9000, q => {
    const near = rnd() < .8, x = near ? mix(-19, 9.3, rnd()) : mix(-26, 9.3, rnd()), z = near ? mix(-20, 20, rnd()) : mix(-75, 34, rnd());
    const y = height(x, z); if (y < WATER + .1 || underHose(x, z)) return null;
    const short = clear(x, z), h = short ? .22 + rnd() * .16 : .5 + rnd() * .75;
    q.position.set(x, y, z); q.rotation.set(0, rnd() * 6.3, 0); q.scale.set(short ? .8 : 1.1, h, short ? .8 : 1.1);
    return [.2 + rnd() * .05, .36 + rnd() * .16, .13 + rnd() * .08];
  });
  scatter(tuftGeo(6, .03, .3), blade, 420, q => {                 // reeds along the water
    const z = mix(-60, 26, rnd()), side = rnd() < .62 ? -1 : 1, x = ditch(z) + side * (3 + rnd() * .8);
    if (Math.abs(z - 1) < 7 && side > 0) return null;
    q.position.set(x, height(x, z), z); q.rotation.set(0, rnd() * 6.3, 0); q.scale.set(1.8, 2.6 + rnd() * 2.6, 1.8);
    return [.13 + rnd() * .05, .32, .2 + rnd() * .1];
  });
  // Leaves are small folded cards. Hedges and trees are many leaves around a dark core.
  const leaf = new T.BufferGeometry();
  leaf.setAttribute('position', new T.BufferAttribute(new Float32Array([-.5, 0, 0, 0, -.16, .32, 0, .16, -.34, .5, 0, 0, 0, .16, -.34, 0, -.16, .32]), 3));
  leaf.computeVertexNormals();
  const leafy = evenly(std(0xffffff, .95, { side: T.DoubleSide, envMapIntensity: .6 })), core = std(0x20281a, 1), bark = std(0x4a4136, 1);
  const hedge = (x, y, z0, z1, tall, wide, n) => {
    put(grid([x - wide * .42, x - wide * .4, x + wide * .4, x + wide * .42], lines([z0, z1, 4]), (a, b) => Math.abs(a - x) > wide * .41 ? y(b) - 1 : y(b) + tall * (.8 + .1 * noise(b * .3 + 50, 3, 64)), .1), core);
    scatter(leaf, leafy, n, q => {
      const z = mix(z0, z1, rnd() ** .8), u = rnd() * 2 - 1, v = rnd(), bulge = 1 + .25 * (noise(z * .4 + 70, v * 4, 64) - .5) * 2;
      const top = v > .72, h = top ? tall * (.9 + .16 * noise(z * .5 + 80, 9, 64)) * bulge : tall * v * 1.3;
      q.position.set(x + (top ? u : Math.sign(u) * (.86 + rnd() * .2)) * wide * .5 * bulge, y(z) + h * (.95 + rnd() * .1), z);
      q.rotation.set(rnd() * 6.3, rnd() * 6.3, rnd() * 6.3); q.scale.setScalar(.55 + rnd() * .75);
      return [.17 + rnd() * .11, .3 + rnd() * .2, .08 + rnd() * .13];
    });
  };
  hedge(50.5, z => roadY(z) + 1.4, -150, 60, 13, 7, 20000);
  hedge(-30, () => .9, -150, 40, 10, 6, 9000);
  const limbs = [];
  const tree = (x, z, size) => {
    const y = height(x, z) - .5, limb = (from, dir, len, r, depth) => {
      const to = from.clone().addScaledVector(dir, len), m = new T.Object3D();
      m.position.copy(from).lerp(to, .5); m.quaternion.setFromUnitVectors(V(0, 1, 0), dir); m.scale.set(r, len, r); m.updateMatrix(); limbs.push(m.matrix);
      if (depth < 3) for (let i = 0; i < 3; i++) limb(to, dir.clone().multiplyScalar(1.1).add(V(rnd() - .5, rnd() * .45, rnd() - .5).multiplyScalar(1.7)).normalize(), len * .66, r * .55, depth + 1);
      else tips.push(to);
    }, tips = [];
    limb(V(x, y, z), V(0, 1, 0), size * .3, size * .035, 0);
    return tips;
  };
  const tips = [[56, -34, 62], [60, -92, 74], [-36, -58, 58], [-40, -120, 70], [57, 30, 60], [-60, -88, 66]].flatMap(t => tree(...t));
  const wood = new T.InstancedMesh(new T.CylinderGeometry(.62, 1, 1, 7), bark, limbs.length);
  limbs.forEach((m, i) => wood.setMatrixAt(i, m)); wood.frustumCulled = false; root.add(wood);
  scatter(leaf, leafy, 7000, q => {
    const t = tips[Math.floor(rnd() * tips.length)];
    q.position.copy(t).add(V(rnd() - .5, rnd() - .5, rnd() - .5).multiplyScalar(12));
    q.rotation.set(rnd() * 6.3, rnd() * 6.3, rnd() * 6.3); q.scale.setScalar(1.3 + rnd() * 1.3);
    return [.1 + rnd() * .12, .34 + rnd() * .2, .2 + rnd() * .17];
  });

  /* ---------- warning sign and cones ---------- */
  const red = std(0xc3201f, .5), white = std(0xf2f2ee, .5), black = std(0x141414, .8), orange = std(0xe8521c, .55);
  const cone = (x, z) => {
    const g = new T.Group(); g.position.set(x, x > ROAD[0] - .4 ? roadY(z) : height(x, z), z);
    const add = (geo, m, y) => { const c = new T.Mesh(geo, m); c.position.y = y; c.castShadow = c.receiveShadow = true; g.add(c); };
    add(new T.RoundedBoxGeometry(3, .35, 3, 2, .12), black, .18); add(new T.CylinderGeometry(.28, 1.15, 4.8, 28), orange, 2.7); add(new T.CylinderGeometry(.585, .87, 1.55, 28), white, 3.25);
    root.add(g);
  };
  cone(11.2, 17); cone(18.6, 13.6); cone(22.5, 4);
  {
    const sign = new T.Group(); sign.position.set(7.4, .4, 20); sign.rotation.y = .12;
    const tri = (k, z, m) => { const s = new T.Shape(); s.moveTo(-3.7 * k, -2.13 * k); s.lineTo(3.7 * k, -2.13 * k); s.lineTo(0, 4.27 * k); s.lineTo(-3.7 * k, -2.13 * k); const f = new T.Mesh(new T.ShapeGeometry(s), m); f.position.set(0, 2.9, z); f.castShadow = z === 0; sign.add(f); };
    red.side = T.DoubleSide; tri(1, 0, red); tri(.74, .02, white);
    // The word FLOOD, drawn as shapes.
    const strokes = { F: [[0, 0, .2, 1], [0, .8, .62, 1], [0, .42, .5, .6]], L: [[0, 0, .2, 1], [0, 0, .6, .2]] };
    const word = [];
    [...'FLOOD'].forEach((c, i) => {
      const x = (i - 2.5) * .86 + .08;
      if (strokes[c]) for (const [a, b, d, e] of strokes[c]) { const s = new T.Shape(); s.moveTo(x + a, b); s.lineTo(x + d, b); s.lineTo(x + d, e); s.lineTo(x + a, e); word.push(s); }
      else {
        const s = new T.Shape(), h = new T.Path();
        if (c === 'O') { s.absellipse(x + .34, .5, .36, .5, 0, Math.PI * 2); h.absellipse(x + .34, .5, .17, .31, 0, Math.PI * 2); }
        else { s.moveTo(x, 0); s.lineTo(x + .25, 0); s.absellipse(x + .25, .5, .43, .5, -1.5708, 1.5708); s.lineTo(x, 1); h.moveTo(x + .2, .2); h.lineTo(x + .25, .2); h.absellipse(x + .25, .5, .24, .3, -1.5708, 1.5708); h.lineTo(x + .2, .8); }
        s.holes.push(h); word.push(s);
      }
    });
    const text = new T.Mesh(new T.ShapeGeometry(word, 16), black); text.position.set(0, 1.5, .04); text.scale.setScalar(.88); sign.add(text);
    for (const x of [-2.6, 2.6]) { const leg = new T.Mesh(new T.CylinderGeometry(.09, .09, 3, 8), black); leg.position.set(x, .4, -.8); leg.rotation.x = .55; leg.castShadow = true; sign.add(leg); }
    root.add(sign);
  }

  /* ---------- ditch water, with a patch that turns above the strainer ---------- */
  const ripples = bumps(256, 5, (u, v) => fbm(u * 8, v * 8, 8, 4));
  const still1 = ripples.clone(); still1.needsUpdate = true; still1.repeat.set(.09, .09);
  const wet = { roughness: .07, transparent: true, opacity: .9 };
  const pond = std(0x4b4a34, .07, { ...wet, normalMap: still1 }); pond.normalScale = new T.Vector2(.22, .22);
  const pool = new T.Shape(); pool.moveTo(-6.6, -110); pool.lineTo(6.6, -110); pool.lineTo(6.6, 190); pool.lineTo(-6.6, 190); pool.lineTo(-6.6, -110);
  pool.holes.push(new T.Path().absarc(0, 0, EDDY.r, 0, Math.PI * 2, true));
  put(new T.ShapeGeometry(pool, 64).rotateX(-Math.PI / 2), pond, EDDY.x, WATER, EDDY.z);
  const RINGS = 34, SPOKES = 64, eddyGeo = new T.BufferGeometry(), count = (RINGS + 1) * SPOKES;
  {
    const uv = new Float32Array(count * 2), idx = [];
    for (let i = 0; i <= RINGS; i++) for (let j = 0; j < SPOKES; j++) {
      const r = EDDY.r * (i / RINGS) ** 1.25, a = j / SPOKES * Math.PI * 2, k = i * SPOKES + j;
      uv[k * 2] = Math.cos(a) * r; uv[k * 2 + 1] = -Math.sin(a) * r;
      if (i < RINGS) { const n = i * SPOKES + (j + 1) % SPOKES; idx.push(k, n, k + SPOKES, n, n + SPOKES, k + SPOKES); }
    }
    eddyGeo.setAttribute('position', new T.BufferAttribute(new Float32Array(count * 3), 3));
    eddyGeo.setAttribute('color', new T.BufferAttribute(new Float32Array(count * 3).fill(1), 3));
    eddyGeo.setAttribute('uv', new T.BufferAttribute(uv, 2)); eddyGeo.setIndex(idx);
  }
  const eddyMat = pond.clone(); eddyMat.vertexColors = true; eddyMat.side = T.DoubleSide;
  const eddy = put(eddyGeo, eddyMat, EDDY.x, WATER, EDDY.z); eddy.frustumCulled = false;
  function swirl(k, t) {
    const p = eddyGeo.attributes.position, c = eddyGeo.attributes.color;
    for (let i = 0; i <= RINGS; i++) {
      const r = EDDY.r * (i / RINGS) ** 1.25, edge = 1 - smooth(.72, 1, r / EDDY.r), l = Math.log(r + .16);
      for (let j = 0; j < SPOKES; j++) {
        const a = j / SPOKES * Math.PI * 2, n = i * SPOKES + j;
        const arm = Math.sin(2 * a + 5.2 * l + t * 4.2), fine = Math.sin(5 * a + 8 * l + t * 7);
        const calm = smooth(.12, .5, r);
        const y = k * edge * (-.34 * Math.exp(-((r / .42) ** 2)) - .1 * Math.exp(-((r / 1.2) ** 2)) + calm * (.035 * arm + .012 * fine));
        p.setXYZ(n, Math.cos(a) * r, y, Math.sin(a) * r);
        const foam = 1 + k * edge * calm * (2.1 * smooth(.72, 1, arm) + .5 * smooth(.6, 1, fine));
        c.setXYZ(n, foam, foam, foam);
      }
    }
    p.needsUpdate = c.needsUpdate = true; eddyGeo.computeVertexNormals();
  }
  // Fallen leaves and bubbles that drift in and circle.
  const FLOAT = 70, bits = new T.InstancedMesh(new T.CircleGeometry(.075, 7).rotateX(-Math.PI / 2), std(0xffffff, .6, { side: T.DoubleSide }), FLOAT);
  const bit = Array.from({ length: FLOAT }, (_, i) => { bits.setColorAt(i, i % 3 ? tint.setHSL(.12, .12, .62) : tint.setHSL(.07 + rnd() * .05, .55, .26)); return [rnd(), rnd(), .55 + rnd() * .8, i % 3 ? .55 : 1.5]; });
  bits.frustumCulled = false; root.add(bits);
  let drift = 0;
  function float(k, dt) {
    drift += dt * k * .11;
    bit.forEach(([a, b, s, size], i) => {
      const u = (b + drift * s) % 1, r = mix(.12, 5, (1 - u) ** 1.35), round = a * 6.283 - drift * 6 - 3.4 * Math.log(r + .12) * mix(.15, 1, k);
      const x = Math.max(-2.3, Math.min(2.3, Math.cos(round) * r)), z = Math.sin(round) * r * 1.25;
      const dip = -.34 * k * Math.exp(-((r / .42) ** 2));
      o.position.set(EDDY.x + x, WATER + .025 + dip, EDDY.z + z); o.rotation.set(0, round, 0); o.scale.setScalar(size * smooth(0, .08, u) * (1 - smooth(.94, 1, u) * k)); o.updateMatrix(); bits.setMatrixAt(i, o.matrix);
    });
    bits.instanceMatrix.needsUpdate = true;
  }

  /* ---------- water running down the road ---------- */
  // One surface from the mouth of the hose: a thick gush that flattens into a fan, swings round
  // downhill and runs away along the lane. `d` is the distance the water has travelled.
  const LONG = 170, ACROSS = 18, REACH = 135, BEND = 4.3, OUT = { x: 9.8, z: 7.6 }, TURN = 1 + BEND * Math.PI / 2;
  const path = d => {
    if (d < 1) return [OUT.x + d, OUT.z, 1, 0];
    if (d < TURN) { const a = (d - 1) / BEND; return [OUT.x + 1 + Math.sin(a) * BEND, OUT.z - BEND + Math.cos(a) * BEND, Math.cos(a), -Math.sin(a)]; }
    const r = d - TURN;
    return [OUT.x + 1 + BEND - 2.2 * smooth(0, 50, r) + 1.1 * Math.sin(r * .07) * smooth(4, 40, r), OUT.z - BEND - r, 0, -1];
  };
  const half = d => mix(mix(.35, 2.5, smooth(.2, 5.5, d)), 5.4, smooth(6, 80, d)) + .6 * (noise(d * .45 + 60, 5, 64) - .5) * smooth(3, 9, d);
  const rise = d => .12 * (1 - smooth(.2, .9, d));          // leaves the hose just clear of the road
  const thick = d => .68 * Math.exp(-((d / 1.7) ** 1.5)) + .1 * Math.exp(-(((d - 4.2) / 1.1) ** 2));     // the second part is the ridge where fast water meets slow
  const sheet = (extra, lift, m, body, alpha) => {
    const p = [], uv = [], c = [], idx = [], W = ACROSS + 1;
    for (let j = 0; j <= LONG; j++) {
      const d = REACH * (j / LONG) ** 1.7, [x0, z0, dx, dz] = path(d), w = half(d) + extra * smooth(-.5, 2, d);
      for (let i = 0; i <= ACROSS; i++) {
        const u = i / ACROSS * 2 - 1, x = Math.max(ROAD[0] - .2, x0 - dz * u * w), z = z0 + dx * u * w;
        p.push(x, roadY(z) + lift + (body ? rise(d) + thick(d) * Math.sqrt(Math.max(0, 1 - u * u)) : 0), z);
        uv.push(u * .5, .11 * (d - 2 * (1 - Math.exp(-d / 4))));
        c.push(1, 1, 1, alpha(d, Math.abs(u), i) * (1 - smooth(REACH * .7, REACH, d)));
        if (j < LONG && i < ACROSS) { const a = j * W + i; idx.push(a, a + W, a + 1, a + 1, a + W, a + W + 1); }
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(p), 3)); g.setAttribute('uv', new T.BufferAttribute(new Float32Array(uv), 2));
    g.setAttribute('color', new T.BufferAttribute(new Float32Array(c), 4)); g.setIndex(idx); g.computeVertexNormals();
    m.side = T.DoubleSide;
    const o = put(g, m); o.renderOrder = lift * 100; o.frustumCulled = false; return o;
  };
  // Noise that repeats separately in each direction, so streaks can be long and thin.
  const tile = (x, y, wx, wy) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const at = (a, b) => lattice[(((a % wx) + wx) % wx) + 64 * (((b % wy) + wy) % wy) & 4095];
    return mix(mix(at(xi, yi), at(xi + 1, yi), u), mix(at(xi, yi + 1), at(xi + 1, yi + 1), u), v);
  };
  // Foam: broken, wandering threads with fine bubbles between them.
  const froth = texture(512, 512, (u, v) => {
    const wx = u + .06 * (tile(u * 6, v * 5, 6, 5) - .5), wy = v + .1 * (tile(u * 5 + 9, v * 4, 5, 4) - .5);
    const thread = (a, b) => 1 - Math.abs(2 * (.65 * tile(wx * a, wy * b, a, b) + .35 * tile(wx * a * 2, wy * b * 2, a * 2, b * 2)) - 1);
    const lines = smooth(.86, 1, thread(14, 5)) * .8 + smooth(.88, 1, thread(26, 11)) * .55, patch = smooth(.3, .7, tile(u * 7, v * 6 + 3, 7, 6));
    const fizz = smooth(.62, .95, tile(u * 64, v * 48, 64, 48)) * .5;
    return [236, 238, 230, 255 * clamp(lines * (.35 + .65 * patch) + fizz * patch)];
  });
  const run = ripples.clone(); run.needsUpdate = true; run.repeat.set(1.6, 1.6);
  const edge = (a, i, d) => 1 - smooth(.72 + .16 * (noise(d * .8 + 30, i > 9 ? 3 : 11, 64) - .5), 1, a);
  const damp = sheet(1.3, .03, new T.MeshStandardMaterial({ color: 0x111315, roughness: .3, transparent: true, opacity: .6, vertexColors: true, depthWrite: false }), false, (d, a) => 1 - smooth(.6, 1, a));
  const flowMat = new T.MeshStandardMaterial({ color: 0x6f6c58, normalMap: run, roughness: .06, transparent: true, vertexColors: true, depthWrite: false });
  flowMat.normalScale = new T.Vector2(.55, .55);
  const stream = sheet(0, .06, flowMat, true, (d, a, i) => mix(edge(a, i, d), 1, 1 - smooth(.2, 1.6, d)) * mix(.95, .5, smooth(.5, 9, d)));
  const foamMat = new T.MeshStandardMaterial({ map: froth, roughness: .7, transparent: true, vertexColors: true, depthWrite: false });
  const foam = sheet(0, .075, foamMat, true, (d, a, i) => edge(a, i, d) * Math.min(1, .32 + .75 * Math.exp(-((d / 7) ** 2)) + .35 * smooth(.45, .8, a) * Math.exp(-d / 40)));
  // Fine spray around the fan, and small bubbles carried down the road.
  const SPRAY = 170, spray = new T.InstancedMesh(new T.SphereGeometry(.042, 6, 5), std(0xe6ebe6, .2, { transparent: true, opacity: .7 }), SPRAY);
  const drop = Array.from({ length: SPRAY }, () => [rnd(), rnd(), rnd(), rnd()]);
  spray.frustumCulled = false; root.add(spray);

  function pose(s, time, dt, quiet) {
    swirl(s.draw, quiet ? 1 : time); float(s.draw, quiet ? 0 : dt);
    const t = quiet ? 1 : time;
    still1.offset.set(t * .012, t * .02); run.offset.set(t * .03, -t * 1.35); froth.offset.set(0, -t * .85);
    const on = s.wet > .005, rows = Math.max(1, Math.floor(LONG * Math.min(1, .12 + s.wet * .88)));
    damp.visible = on; stream.visible = foam.visible = on && s.flow > .02;
    for (const o of [damp, stream, foam]) o.geometry.setDrawRange(0, rows * ACROSS * 6);
    flowMat.opacity = foamMat.opacity = s.flow; damp.material.opacity = .6 * Math.min(1, s.wet * 6);
    spray.visible = s.flow > .3;
    if (spray.visible) {
      drop.forEach(([a, b, c, d], i) => {
        const side = b * 2 - 1;
        if (i % 3) {            // hops off the surface as the gush flattens
          const u = (a + t * (1.5 + c)) % 1, far = .9 + d * 3.6 + u * 1.3, [x, z, dx, dz] = path(far), w = half(far) * side * .95;
          o.position.set(x - dz * w, roadY(z) + .08 + thick(far) * (1 - side * side) + (.35 + c * .9) * 4 * u * (1 - u) * .45, z + dx * w);
          o.scale.setScalar((.35 + c * .75) * s.flow);
        } else {                // carried along
          const far = 3 + ((a + t * .11 * (.8 + c * .4)) % 1) * 55 * s.wet, [x, z, dx, dz] = path(far), w = half(far) * side * .75;
          o.position.set(x - dz * w, roadY(z) + .08 + thick(far), z + dx * w); o.scale.set(.6 + d * .7, .3, .6 + d * .7);
        }
        o.rotation.set(0, 0, 0); o.updateMatrix(); spray.setMatrixAt(i, o.matrix);
      });
      spray.instanceMatrix.needsUpdate = true;
    }
  }
  // Fewer grass tufts, for slower devices.
  const thin = () => { grass.count = Math.max(1500, Math.floor(grass.count * .6)); };
  return { root, pose, thin };
}
