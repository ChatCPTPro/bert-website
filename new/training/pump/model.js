// The pump and engine, built from simple shapes. Units are roughly decimetres.
// x runs along the machine: suction port at the left (-x), wheels at the right (+x).
// Everything the learner operates is orange.
import * as T from './vendor/three.min.js';

const V = (x, y, z) => new T.Vector3(x, y, z);
const mat = (color, roughness = .6, metalness = .1, extra = {}) =>
  new T.MeshStandardMaterial({ color, roughness, metalness, ...extra });

const M = {
  frame: mat(0x2b3130, .45, .5),
  metal: mat(0x9aa09c, .35, .8),
  block: mat(0x6b716e, .6, .5),
  dark: mat(0x232727, .7, .2),
  cover: mat(0x37503f, .5, .15),
  casing: mat(0x7d8a86, .5, .35),
  rubber: mat(0x1b1d1d, .95, 0),
  act: mat(0xd9601a, .5, .05),
  panel: mat(0x3a403e, .6, .1),
  slot: mat(0x0b0d0d, .9, 0),
  print: new T.MeshBasicMaterial({ color: 0xffffff }),
  hot: mat(0x8d7c6c, .5, .7),
  suction: mat(0x3c6b4c, .7, 0),
  discharge: mat(0x2f6590, .8, 0),
  water: mat(0x3f93c4, .15, 0, { transparent: true, opacity: .72, depthWrite: false }),
  grass: mat(0x9fae82, 1, 0),
  bank: mat(0x77694f, 1, 0, { side: T.DoubleSide }),
};

const mesh = (geo, m, x = 0, y = 0, z = 0) => {
  const o = new T.Mesh(geo, m);
  o.position.set(x, y, z);
  o.castShadow = o.receiveShadow = true;
  return o;
};
const box = (w, h, d, m, x, y, z, r = .08) => mesh(new T.RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.1, h / 2.1, d / 2.1)), m, x, y, z);
const cyl = (r, len, m, x, y, z, axis = 'y', r2 = r, seg = 36) => {
  const g = new T.CylinderGeometry(r, r2, len, seg);
  if (axis === 'x') g.rotateZ(Math.PI / 2);
  if (axis === 'z') g.rotateX(Math.PI / 2);
  return mesh(g, m, x, y, z);
};
const ring = (r, t, m, x, y, z, axis = 'x') => {
  const g = new T.TorusGeometry(r, t, 14, 44);
  if (axis === 'x') g.rotateY(Math.PI / 2);
  if (axis === 'y') g.rotateX(Math.PI / 2);
  return mesh(g, m, x, y, z);
};
// A bent steel tube through the given points, with rounded corners.
const pipe = (pts, r, m, bend = .45) => {
  const path = new T.CurvePath();
  let from = pts[0];
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i];
    const a = p.clone().add(pts[i - 1].clone().sub(p).setLength(bend));
    const b = p.clone().add(pts[i + 1].clone().sub(p).setLength(bend));
    path.add(new T.LineCurve3(from, a));
    path.add(new T.QuadraticBezierCurve3(a, p, b));
    from = b;
  }
  path.add(new T.LineCurve3(from, pts[pts.length - 1]));
  return mesh(new T.TubeGeometry(path, pts.length * 14, r, 12), m);
};

// ON and OFF as printed on the engine, drawn as shapes so they stay sharp. Faces +z.
const LETTER = {
  N: [[0, 0], [0, 1], [.2, 1], [.52, .36], [.52, 1], [.7, 1], [.7, 0], [.5, 0], [.18, .64], [.18, 0]],
  F: [[0, 0], [0, 1], [.6, 1], [.6, .82], [.18, .82], [.18, .58], [.52, .58], [.52, .4], [.18, .4], [.18, 0]],
};
const label = (text, h, x, y, z) => {
  const shapes = [], width = text.length * .88 - .18;
  [...text].forEach((c, i) => {
    const dx = i * .88 - width / 2;
    const s = new T.Shape();
    if (c === 'O') {
      s.absellipse(dx + .36, .5, .36, .5, 0, Math.PI * 2);
      s.holes.push(new T.Path().absellipse(dx + .36, .5, .19, .33, 0, Math.PI * 2));
    } else LETTER[c].forEach(([a, b], n) => n ? s.lineTo(a + dx, b) : s.moveTo(a + dx, b));
    shapes.push(s);
  });
  const o = mesh(new T.ShapeGeometry(shapes, 20).translate(0, -.5, 0).scale(h, h, 1), M.print, x, y, z);
  o.castShadow = o.receiveShadow = false;
  return o;
};

export function buildMachine() {
  const root = new T.Group();
  const picks = [];           // meshes that can be tapped
  const anchors = {};         // where each part's marker sits
  const groups = {};          // the objects that make up each part, for viewing it alone
  const part = (name, obj, anchor, hit = 0) => {
    (groups[name] ||= []).push(obj);
    obj.traverse(o => { if (o.isMesh) { o.userData.part = name; picks.push(o); } });
    if (anchor) {
      const a = new T.Object3D();
      a.position.copy(anchor);
      obj.add(a);
      anchors[name] = a;
      if (hit) {              // a larger invisible target for small controls
        const h = new T.Mesh(new T.SphereGeometry(hit, 10, 8), new T.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false }));
        h.userData = { part: name, proxy: true };
        a.add(h);
        picks.push(h);
      }
    }
    return obj;
  };
  const add = (parent, ...os) => { os.forEach(o => parent.add(o)); return parent; };
  const at = (g, x, y, z) => { g.position.set(x, y, z); return g; };

  /* ---------- ground and pond ---------- */
  const ground = new T.Shape().absarc(0, 0, 19, 0, Math.PI * 2);
  const hole = new T.Path().absellipse(-11.6, -1, 3, 2.3, 0, Math.PI * 2);
  ground.holes.push(hole);
  const g0 = new T.ShapeGeometry(ground, 72);
  g0.rotateX(-Math.PI / 2);
  const grass = mesh(g0, M.grass); grass.castShadow = false;
  const bankGeo = new T.CylinderGeometry(1, .72, 1.5, 60, 1, true);
  const bank = mesh(bankGeo, M.bank, -11.6, -.75, 1); bank.scale.set(3, 1, 2.3); bank.castShadow = false;
  const bed = mesh(new T.CircleGeometry(1, 48).rotateX(-Math.PI / 2), M.bank, -11.6, -1.45, 1); bed.scale.set(2.3, 1, 1.8);
  const pond = mesh(new T.CircleGeometry(1, 60).rotateX(-Math.PI / 2), M.water, -11.6, -.3, 1); pond.scale.set(2.85, 1, 2.18);
  pond.castShadow = false;
  add(root, grass, bank, bed, pond);

  /* ---------- engine unit ---------- */
  const unit = new T.Group(); root.add(unit);
  for (const z of [-2.1, 2.1]) {
    unit.add(pipe([V(-1.5, .85, z), V(-1.5, 4.7, z), V(3.1, 4.7, z), V(3.1, .85, z)], .15, M.frame));
    unit.add(pipe([V(-1.5, .85, z), V(3.1, .85, z)], .15, M.frame));
    unit.add(cyl(.17, .85, M.rubber, -1.35, .43, z));
    // wheels
    const w = z > 0 ? 2.75 : -2.75;
    unit.add(cyl(1.3, .55, M.rubber, 3.1, 1.3, w, 'z'), cyl(.78, .6, M.metal, 3.1, 1.3, w, 'z'), cyl(.2, .72, M.dark, 3.1, 1.3, w, 'z'));
  }
  unit.add(pipe([V(-1.5, .85, -2.1), V(-1.5, .85, 2.1)], .15, M.frame), pipe([V(3.1, .85, -2.1), V(3.1, .85, 2.1)], .15, M.frame));
  unit.add(pipe([V(-1.5, 4.7, -2.1), V(-1.5, 4.7, 2.1)], .15, M.frame), pipe([V(3.1, 4.7, -2.1), V(3.1, 4.7, 2.1)], .15, M.frame));
  unit.add(cyl(.1, 5.6, M.metal, 3.1, 1.3, 0, 'z'));
  unit.add(pipe([V(3.2, 3.9, -1.9), V(4.3, 8.4, -1.9), V(4.3, 8.4, 1.9), V(3.2, 3.9, 1.9)], .17, M.frame, .7));
  unit.add(pipe([V(4.3, 8.4, -1.1), V(4.3, 8.4, 1.1)], .22, M.rubber));

  const engine = new T.Group(); unit.add(engine);
  add(engine,
    box(3.4, .22, 2.6, M.dark, .9, 1.02, 0),
    box(2.3, 1.7, 1.9, M.block, .8, 2, 0, .2),
    cyl(1, .5, M.block, -.45, 2.3, 0, 'x'));
  for (let i = 0; i < 6; i++) engine.add(box(1.5, .07, 1.3, M.metal, .8, 2.95 + i * .13, -.25, .02));
  const tank = new T.Group();
  add(tank, box(2.6, .95, 2.3, M.cover, .7, 4.12, -.25, .3), cyl(.42, .24, M.act, .5, 4.7, -.4));
  engine.add(part('tank', tank, V(.5, 4.85, -.4), .5));
  // air filter and controls, on the near side
  add(engine, box(1.25, .95, .75, M.dark, .9, 3.62, 1.42, .16), box(1.4, 1.3, .5, M.panel, .9, 2.5, 1.3, .08));
  // Two levers that slide in slots. Positions follow the engine manual, figures 11, 12, 15 and 16:
  // choke on top with ON at the left, fuel tap below with OFF at the left.
  const lever = (name, y, h, labelY, leftText, rightText) => {
    const g = at(new T.Group(), .9, y, 1);
    const arm = new T.Group();
    add(arm, box(.2, h, .34, M.act, 0, 0, .7, .04));
    const slot = mesh(new T.RoundedBoxGeometry(1, h + .06, .04, 2, .015), M.slot, 0, 0, .55);
    add(g, slot, label(leftText, .15, -.32, labelY, .556), label(rightText, .15, .32, labelY, .556));
    part(name, g);
    g.add(arm); part(name, arm, V(0, 0, .87), .2); groups[name].pop();
    engine.add(g);
    return arm;
  };
  const choke = lever('choke', 2.74, .13, .24, 'ON', 'OFF');
  const tap = lever('tap', 2.38, .26, -.31, 'OFF', 'ON');
  // exhaust, on the far side
  const exhaust = new T.Group();
  add(exhaust, box(1.5, 1, .7, M.hot, .1, 3.05, -1.5, .16), cyl(.13, .45, M.hot, -.4, 3.1, -1.98, 'z'));
  engine.add(part('exhaust', exhaust, V(.1, 3.2, -1.9)));
  // oil dipstick
  const oil = at(new T.Group(), .1, 1.55, 1.02);
  add(oil, cyl(.2, .2, M.act, 0, 0, .1, 'z'), cyl(.045, .8, M.metal, 0, 0, -.4, 'z'));
  engine.add(part('oil', oil, V(0, 0, .22), .38));
  // starter
  engine.add(cyl(1.08, .5, M.cover, 2.15, 2.3, 0, 'x'), ring(1.02, .07, M.dark, 2.42, 2.3, 0));
  for (let i = 0; i < 10; i++) {
    const a = i / 10 * Math.PI * 2;
    engine.add(box(.06, .1, .42, M.dark, 2.41, 2.3 + Math.sin(a) * .62, Math.cos(a) * .62, .02));
  }
  const cord = cyl(.035, 1, M.rubber, 0, 0, 0, 'x'); engine.add(cord);
  const grip = new T.Group();
  grip.add(box(.2, .22, .8, M.act, 0, 0, 0, .09));
  engine.add(part('recoil', grip, V(.1, 0, 0), .42));
  // ignition switch
  // A knob on the side beside the starter: OFF above ON (engine manual figure 13, pump manual figure 5).
  const knob = at(new T.Group(), 1.62, 2.78, -1.18); knob.rotation.y = Math.PI;
  const ignition = new T.Group();
  add(ignition, cyl(.27, .12, M.metal, 0, 0, .06, 'z'), box(.64, .11, .13, M.act, .02, 0, .17, .04), box(.15, .045, .02, M.print, .25, 0, .236, .008));
  add(knob, box(1.08, .95, .3, M.panel, .24, 0, -.15, .06), label('OFF', .13, .52, .22, .006), label('ON', .13, .52, -.14, .006), ignition);
  engine.add(part('ignition', knob, V(0, 0, .25), .34));
  // coupling
  add(engine, cyl(1.2, .3, M.metal, -.85, 2.3, 0, 'x'), ring(1.12, .1, M.dark, -1.02, 2.3, 0), cyl(.3, .3, M.dark, -1.05, 2.3, 0, 'x'));

  // brake pedal
  const brake = at(new T.Group(), 3.25, .95, 1.35);
  add(brake, box(.9, .1, .2, M.metal, .45, 0, 0), box(.42, .13, .62, M.act, 1, .02, 0, .05));
  unit.add(part('brake', brake, V(1, .15, 0), .45));

  // folding frame for the pump
  const fold = at(new T.Group(), -1.62, .85, 0);
  for (const z of [-1.35, 1.35]) {
    fold.add(cyl(.17, .72, M.rubber, -2.75, -.46, z), cyl(.13, .5, M.metal, -.55, .3, z));
  }
  fold.add(pipe([V(0, 0, -1.35), V(-3, 0, -1.35), V(-3, 0, 1.35), V(0, 0, 1.35)], .14, M.frame, .3));
  unit.add(part('frame', fold, V(-1.6, .1, 1.35)));
  const locks = [-1, 1].map(s => {
    const g = at(new T.Group(), -1.5, 1.35, 2.36 * s);
    add(g, cyl(.13, .22, M.metal, 0, 0, 0, 'z'), box(.17, .75, .12, M.act, 0, .3, .1 * s, .05));
    unit.add(part('frame', g));
    return g;
  });

  /* ---------- pump ---------- */
  const pump = new T.Group(); root.add(pump);
  const casing = M.casing;
  const body = new T.Group();
  add(body,
    cyl(1.42, 1.5, casing, -2.25, 2.3, 0, 'x'),
    box(1.35, 1.9, 1.9, casing, -2.25, 3.35, 0, .25),
    cyl(.42, .5, casing, -2.25, 4.45, -.35),
    cyl(1.1, .22, M.metal, -1.38, 2.3, 0, 'x'));
  for (let i = 0; i < 6; i++) {
    const a = (i + .5) / 6 * Math.PI * 2;
    body.add(cyl(.09, .12, M.metal, -3.04, 2.3 + Math.sin(a) * 1.2, Math.cos(a) * 1.2, 'x', .09, 6));
  }
  for (const x of [-1.62, -3.5]) body.add(pipe([V(x, .98, -1.75), V(x, 4.15, -1.75), V(x, 4.15, 1.75), V(x, .98, 1.75)], .13, M.frame, .5));
  for (const z of [-1.75, 1.75]) body.add(pipe([V(-1.62, 1.05, z), V(-3.5, 1.05, z)], .13, M.frame));
  for (const z of [-1.35, 1.35]) body.add(cyl(.08, .8, M.metal, -2.17, 1.25, z));
  for (let i = 0; i < 3; i++) {
    const a = i / 3 * Math.PI * 2 + Math.PI / 2;
    body.add(cyl(.09, .5, M.act, -1.1, 2.3 + Math.sin(a) * .8, Math.cos(a) * .8, 'x', .09));
  }
  pump.add(part('pump', body, V(-2.25, 3, 1.05)));

  const inlet = new T.Group();
  add(inlet, cyl(.55, .6, casing, -3.25, 2.3, 0, 'x'), ring(.56, .1, M.metal, -3.5, 2.3, 0));
  const mouth = cyl(.44, .06, M.rubber, -3.6, 2.3, 0, 'x'); inlet.add(mouth);
  pump.add(part('inlet', inlet, V(-3.4, 2.75, .3), .6));
  const outlet = new T.Group();
  add(outlet, cyl(.55, .65, casing, -2.25, 3.65, 1.15, 'z'), ring(.56, .1, M.metal, -2.25, 3.65, 1.4, 'z'), cyl(.44, .06, M.rubber, -2.25, 3.65, 1.48, 'z'));
  pump.add(part('outlet', outlet, V(-2.25, 4.15, 1.3), .6));

  const plug = new T.Group();
  add(plug, cyl(.36, .2, M.act, 0, .1, 0), box(.5, .2, .2, M.act, 0, .28, 0, .05), cyl(.26, .3, M.metal, 0, -.12, 0));
  pump.add(part('plug', plug, V(0, .35, 0), .45));
  const drain = new T.Group();
  add(drain, cyl(.2, .22, M.act, 0, 0, 0, 'x', .2, 6));
  pump.add(part('drain', drain, V(-.15, 0, 0), .38));

  // inside the pump
  const impeller = at(new T.Group(), -2.25, 2.3, 0);
  impeller.add(cyl(.26, .5, M.metal, 0, 0, 0, 'x'));
  for (let i = 0; i < 6; i++) {
    const g = new T.Group();
    const b = box(.45, .8, .1, M.act, 0, .58, .12, .03); b.rotation.x = .5;
    g.add(b); g.rotation.x = i / 6 * Math.PI * 2; impeller.add(g);
  }
  impeller.userData.core = true;
  pump.add(impeller);
  const level = new T.Plane(V(0, -1, 0), 1);
  const inner = M.water.clone(); inner.clippingPlanes = [level]; inner.side = T.DoubleSide;
  const fillWater = add(new T.Group(), cyl(1.3, 1.36, inner, -2.25, 2.3, 0, 'x'), box(1.2, 1, 1.7, inner, -2.25, 3.7, 0, .1));
  fillWater.traverse(o => { o.castShadow = false; });
  pump.add(fillWater);

  // water can, used for priming
  const can = new T.Group(), tin = M.discharge.clone();
  const spout = cyl(.09, 1.1, tin, -.75, .15, 0, 'y'); spout.rotation.z = .9;
  add(can, cyl(.5, .95, tin, 0, 0, 0), spout, ring(.4, .06, tin, .45, .1, 0, 'z'));
  pump.add(part('can', can, V(0, .2, .5), .7));
  const stream = cyl(.06, 1, M.water, -2.25, 5.1, -.35); stream.castShadow = false; pump.add(stream);
  const drip = cyl(.08, .9, M.water, -3.25, .6, .5); drip.castShadow = false; pump.add(drip);

  /* ---------- hoses ---------- */
  const inCurve = new T.CatmullRomCurve3([V(-3.6, 2.3, 0), V(-4.7, 2.25, 0), V(-6.3, 1.25, .2), V(-8, .55, .5), V(-9.4, .4, .8), V(-10.6, -.3, 1), V(-11.3, -.85, 1)]);
  const outCurve = new T.CatmullRomCurve3([V(-2.25, 3.65, 1.5), V(-2.25, 3.6, 2.7), V(-2.1, 1.8, 4.3), V(-1.3, .42, 5.7), V(.8, .4, 7.2), V(4.2, .4, 7.8), V(8, .4, 8)]);
  casing.transparent = M.suction.transparent = M.discharge.transparent = true;
  // Clamp and gasket are built facing along x, then turned to suit each port.
  const clamp = () => {
    const g = new T.Group();
    const band = ring(.56, .055, M.act, 0, 0, 0); band.scale.x = 2.2;
    add(g, band, box(.2, .3, .16, M.act, 0, .68, -.14, .03), box(.2, .3, .16, M.act, 0, .68, .14, .03), cyl(.06, .7, M.metal, 0, .72, 0, 'z'), cyl(.11, .1, M.metal, 0, .72, .36, 'z', .11, 6));
    return g;
  };
  const gasket = () => new T.Group().add(ring(.47, .075, M.rubber, 0, 0, 0));
  const hoseIn = new T.Group();
  hoseIn.add(mesh(new T.TubeGeometry(inCurve, 90, .42, 18), M.suction), cyl(.52, .6, M.metal, -3.95, 2.3, 0, 'x'));
  for (let i = 4; i < 60; i++) {
    const r = mesh(new T.TorusGeometry(.42, .045, 6, 22), M.suction);
    r.position.copy(inCurve.getPointAt(i / 60));
    r.quaternion.setFromUnitVectors(V(0, 0, 1), inCurve.getTangentAt(i / 60));
    hoseIn.add(r);
  }
  part('suctionhose', hoseIn, V(-7, 1.4, .3));
  const gasketIn = part('gasket', at(gasket(), -3.63, 2.3, 0), V(0, -.47, .1), .2);
  const clampIn = part('clamp', at(clamp(), -3.95, 2.3, 0), V(-.1, .75, .1), .4);
  hoseIn.add(gasketIn, clampIn);
  const strainer = at(new T.Group(), -11.45, -.95, 1);
  add(strainer, cyl(.5, .7, M.act, 0, 0, 0, 'y', .58));
  for (let i = 0; i < 4; i++) strainer.add(ring(.57, .035, M.dark, 0, -.24 + i * .16, 0, 'y'));
  strainer.rotation.z = -.7;
  hoseIn.add(part('strainer', strainer, V(0, .3, .2), .7));
  // Discharge: two lengths of hose with a joiner between them.
  const hoseOut = part('dischargehose', new T.Group().add(mesh(new T.TubeGeometry(outCurve, 110, .4, 18), M.discharge), cyl(.52, .6, M.metal, -2.25, 3.65, 1.85, 'z')), V(-1.6, 1.4, 4.9));
  const turn = new T.Group(), clampOut = clamp(), gasketOut = gasket();
  at(turn, -2.25, 3.65, 0).rotation.y = Math.PI / 2;
  turn.add(part('gasket', gasketOut), part('clamp', clampOut));
  const joiner = new T.Group();
  add(joiner, cyl(.5, 1, M.metal, 0, 0, 0, 'x'), cyl(.6, .2, M.act, -.2, 0, 0, 'x'), cyl(.6, .2, M.act, .2, 0, 0, 'x'));
  for (const s of [-1, 1]) joiner.add(box(.18, .22, .34, M.act, s * .2, 0, .68, .05), box(.18, .22, .34, M.act, s * .2, 0, -.68, .05));
  joiner.position.copy(outCurve.getPointAt(.62));
  joiner.quaternion.setFromUnitVectors(V(1, 0, 0), outCurve.getTangentAt(.62));
  hoseOut.add(turn, part('joiner', joiner, V(0, .6, 0), .6));
  root.add(hoseIn, hoseOut);

  /* ---------- moving water ---------- */
  const N = 150, drops = new T.InstancedMesh(new T.SphereGeometry(.13, 8, 6), new T.MeshStandardMaterial({ color: 0x4aa3d6, roughness: .2 }), N);
  drops.frustumCulled = false; root.add(drops);
  const inside = new T.CatmullRomCurve3([V(-3.6, 2.3, 0), V(-2.6, 2.3, 0), V(-2.25, 2.9, .5), V(-2.25, 3.6, .8), V(-2.25, 3.65, 1.5)]);
  const dummy = new T.Object3D();
  const seed = Array.from({ length: N }, (_, i) => [((i * 7919) % 97) / 97, ((i * 104729) % 89) / 89, ((i * 1299709) % 83) / 83]);

  const mix = (a, b, t) => a + (b - a) * t;
  let spin = 0;
  // Pose the whole machine from a set of 0..1 values.
  function pose(s, time, dt, still) {
    brake.rotation.z = mix(.28, -.12, s.brake);
    fold.rotation.z = mix(-1.45, 0, s.frame);
    const unlocked = Math.sin(Math.PI * Math.min(1, s.frame)) ;
    locks.forEach(l => { l.rotation.z = mix(0, 2.6, unlocked); });
    pump.position.x = mix(-4.2, 0, s.pump);
    pump.position.y = mix(-.75, 0, Math.min(1, s.pump * 2.2));
    // Gasket first, then the hose, then the clamp tightens over it.
    const phase = (v, a, b) => Math.max(0, Math.min(1, (v - a) / (b - a)));
    const fit = (v, g, c, home) => {
      const hose = mix(-2.2, 0, phase(v, .2, .7)), tight = phase(v, .7, 1);
      g.position.x = home + mix(-1.1, 0, phase(v, 0, .3)) - hose;
      c.scale.setScalar(mix(1.22, 1, tight)); c.rotation.x = mix(-1.2, 0, tight);
      return hose;
    };
    hoseIn.visible = s.inlet > .02; hoseIn.position.x = fit(s.inlet, gasketIn, clampIn, -3.63);
    hoseOut.visible = s.outlet > .02; hoseOut.position.z = -fit(s.outlet, gasketOut, clampOut, -1.53);
    clampOut.position.x = -1.85;
    plug.position.set(mix(-2.25, -3.5, s.open), 4.75 + s.open * .35, -.35);
    plug.rotation.y = s.open * -7;
    can.visible = s.open > .6;
    can.position.set(-1.05, 5.95, -.35);
    const pouring = s.fill > .02 && s.fill < .985 && s.open > .6;
    can.rotation.z = pouring ? .55 : 0;
    stream.visible = pouring;
    level.constant = pump.position.y + mix(.95, 4.3, s.fill);
    fillWater.visible = s.fill > .02;
    drain.position.set(mix(-3.12, -4.1, s.drain), mix(1.35, 1.2, s.drain), .5);
    drip.visible = s.drain > .5 && s.fill > .03;
    tap.rotation.y = mix(-.45, .45, s.tap);
    choke.rotation.y = mix(.45, -.45, s.choke);
    ignition.rotation.z = mix(.42, -.25, s.ignition);
    const pull = s.pull;
    grip.position.set(2.55 + pull * 1.5, 2.95 + pull * .7, 0);
    const a = V(2.4, 2.9, 0), len = a.distanceTo(grip.position);
    cord.scale.x = len; cord.position.copy(a).lerp(grip.position, .5);
    cord.rotation.z = Math.atan2(grip.position.y - a.y, grip.position.x - a.x);

    const x = s.xray;
    casing.opacity = 1 - .8 * x; casing.depthWrite = x < .5;
    for (const h of [M.suction, M.discharge]) { h.opacity = 1 - .7 * x; h.depthWrite = x < .5; }
    impeller.visible = x > .01;

    spin += dt * (s.run * 14 + pull * 6); impeller.rotation.x = -spin;
    engine.position.y = s.run > .5 && !still ? Math.sin(time * 70) * .012 : 0;

    const flow = s.flow;
    drops.visible = flow > .05;
    if (drops.visible) {
      for (let i = 0; i < N; i++) {
        const [r1, r2, r3] = seed[i];
        const kind = i % 5;
        let size = 1;
        if (kind < 3) {
          const c = kind === 0 ? inCurve : kind === 1 ? inside : outCurve;
          const u = (r1 + time * (kind === 1 ? .55 : .22)) % 1;
          c.getPointAt(kind === 0 ? 1 - u : u, dummy.position);
          dummy.position.y += (r2 - .5) * .4; dummy.position.z += (r3 - .5) * .4;
          size = x > .3 ? 1 : 0;
        } else {              // out of the end of the hose
          const u = (r1 + time * .9) % 1;
          dummy.position.set(8 + u * 3, .4 + u * .7 - u * u * 1.35 + (r2 - .5) * .35, 8 + (r3 - .5) * (.4 + u));
          size = 1.25;
        }
        dummy.scale.setScalar(size * flow);
        dummy.updateMatrix();
        drops.setMatrixAt(i, dummy.matrix);
      }
      drops.instanceMatrix.needsUpdate = true;
    }
  }
  // A copy of one part, centred on the origin, to turn on its own.
  // Matched parts such as the two clamps show just one. The frame and pump need all their pieces.
  function copyOf(name) {
    root.updateMatrixWorld(true);
    const inner = new T.Group();
    const pieces = name === 'frame' ? groups.frame : name === 'pump' ? [body, inlet, outlet, plug, drain, impeller] : [groups[name][0]];
    for (const o of pieces) {
      const c = o.clone();
      o.matrixWorld.decompose(c.position, c.quaternion, c.scale);
      c.visible = o !== impeller || o.visible; inner.add(c);
    }
    const proxies = [];
    inner.traverse(o => { if (o.userData.proxy) proxies.push(o); });
    proxies.forEach(o => o.removeFromParent());
    const bounds = new T.Box3().setFromObject(inner), middle = bounds.getCenter(V(0, 0, 0));
    inner.position.sub(middle);
    return { object: new T.Group().add(inner), radius: bounds.getSize(V(0, 0, 0)).length() / 2 };
  }
  return { root, picks, anchors, pose, copyOf };
}
