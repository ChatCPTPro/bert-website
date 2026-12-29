// The pump and engine, built from simple shapes. Units are roughly decimetres.
// x runs along the machine: suction port at the left (-x), wheels at the right (+x).
// Colours and layout follow shop photographs of the Evolution EVO200 and DWP1000.
import * as T from './vendor/three.min.js';
import { WATER, EDDY, LANDING, roadY } from './scene.js?v=4';

const V = (x, y, z) => new T.Vector3(x, y, z);
const mat = (color, roughness = .6, metalness = .1, extra = {}) =>
  new T.MeshStandardMaterial({ color, roughness, metalness, ...extra });

const M = {
  frame: mat(0xe0691c, .38, .15),
  metal: mat(0xb9bdbb, .3, .85),
  chrome: mat(0xdfe2e1, .14, .95),
  gold: mat(0xb99a4e, .35, .8),
  block: mat(0x8d918f, .5, .65),
  dark: mat(0x1c1f1f, .6, .2),
  tank: mat(0x141616, .3, .15),
  cover: mat(0xdc661a, .42, .15),
  casing: mat(0xb4b8b6, .42, .6),
  rubber: mat(0x1b1d1d, .92, 0),
  knob: mat(0x161818, .5, .05),
  red: mat(0xc8201c, .4, .05),
  panel: mat(0x2a2e2d, .6, .1),
  slot: mat(0x050606, .9, 0),
  print: new T.MeshBasicMaterial({ color: 0xffffff }),
  hot: mat(0x77706a, .45, .75),
  suction: mat(0x1f7f6c, .4, 0),
  helix: mat(0xcfe5dc, .45, 0),
  discharge: mat(0x1c62b8, .55, 0),
  strainer: mat(0xe3b31a, .5, 0),
  can: mat(0x2f9a3c, .45, 0),
  water: mat(0x7f8f86, .1, 0, { transparent: true, opacity: .7, depthWrite: false }),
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

  /* ---------- engine unit ---------- */
  const unit = new T.Group(); root.add(unit);
  for (const z of [-2.1, 2.1]) {
    unit.add(pipe([V(-1.5, .85, z), V(-1.5, 4.7, z), V(3.1, 4.7, z), V(3.1, .85, z)], .15, M.frame));
    unit.add(pipe([V(-1.5, .85, z), V(3.1, .85, z)], .15, M.frame));
    unit.add(cyl(.17, .85, M.rubber, -1.35, .43, z));
    // wheels
    const w = z > 0 ? 2.75 : -2.75;
    const tyre = new T.TorusGeometry(1.02, .29, 16, 52); tyre.scale(1, 1, 1.05);
    unit.add(mesh(tyre, M.rubber, 3.1, 1.3, w), cyl(.78, .34, M.block, 3.1, 1.3, w, 'z'), cyl(.24, .62, M.metal, 3.1, 1.3, w, 'z'), ring(.74, .07, M.metal, 3.1, 1.3, w + .2 * Math.sign(w), 'z'));
    for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2 + .3, sp = box(.2, .68, .12, M.metal, 3.1 - Math.sin(a) * .45, 1.3 + Math.cos(a) * .45, w + .2 * Math.sign(w), .04); sp.rotation.z = a; unit.add(sp); }
    for (let i = 0; i < 40; i++) { const a = i / 40 * Math.PI * 2, tr = box(.07, .07, .34, M.rubber, 3.1 - Math.sin(a) * 1.3, 1.3 + Math.cos(a) * 1.3, w, .01); tr.rotation.z = a; unit.add(tr); }
    unit.add(cyl(.2, .16, M.knob, 3.55, 4.7, z * 1.05, 'z', .2, 5));      // knob that sets the handle
  }
  unit.add(pipe([V(-1.5, .85, -2.1), V(-1.5, .85, 2.1)], .15, M.frame), pipe([V(3.1, .85, -2.1), V(3.1, .85, 2.1)], .15, M.frame));
  unit.add(pipe([V(-1.5, 4.7, -2.1), V(-1.5, 4.7, 2.1)], .15, M.frame), pipe([V(3.1, 4.7, -2.1), V(3.1, 4.7, 2.1)], .15, M.frame));
  unit.add(cyl(.1, 5.6, M.metal, 3.1, 1.3, 0, 'z'));
  unit.add(pipe([V(3.2, 3.9, -1.9), V(4.3, 8.4, -1.9), V(4.3, 8.4, 1.9), V(3.2, 3.9, 1.9)], .17, M.frame, .7));
  unit.add(pipe([V(3.95, 7.1, -1.9), V(4.3, 8.4, -1.9), V(4.3, 8.4, 1.9), V(3.95, 7.1, 1.9)], .21, M.rubber, .7));
  const plate = box(.1, 1.05, 2.9, M.dark, -1.42, 4.95, 0, .04); plate.rotation.z = -.5; unit.add(plate, box(.4, .16, 3.9, M.frame, -.3, .93, 0, .03), box(.4, .16, 3.9, M.frame, 1.9, .93, 0, .03));

  const engine = new T.Group(); unit.add(engine);
  add(engine,
    box(3.4, .22, 2.6, M.dark, .9, 1.02, 0),
    box(2.3, 1.7, 1.9, M.block, .8, 2, 0, .2),
    cyl(1, .5, M.block, -.45, 2.3, 0, 'x'));
  for (let i = 0; i < 6; i++) engine.add(box(1.5, .07, 1.3, M.dark, .8, 2.95 + i * .13, -.25, .02));
  for (const [x, z] of [[-.2, .8], [-.2, -.8], [1.8, .8], [1.8, -.8]]) engine.add(cyl(.2, .2, M.rubber, x, 1.05, z), cyl(.08, .1, M.gold, x, 1.2, z, 'y', .08, 6));
  for (const [x, y] of [[-.15, 1.4], [1.75, 1.4], [-.15, 2.6]]) engine.add(cyl(.08, .08, M.gold, x, y, .98, 'z', .08, 6));
  engine.add(pipe([V(1.75, 2.7, -.98), V(1.5, 2.2, -1.12), V(.9, 1.9, -1.08), V(.6, 1.6, -1)], .03, M.red, .15), pipe([V(1.75, 2.6, -1), V(1.4, 1.95, -1.14), V(.7, 1.7, -1.06), V(.3, 2, -1)], .03, M.knob, .15));
  add(engine, cyl(.05, .5, M.chrome, .2, 3.3, .62, 'z'), cyl(.13, .3, M.knob, .2, 3.3, .85, 'z'));          // spark plug
  const tank = new T.Group();
  add(tank, box(2.6, .95, 2.3, M.tank, .7, 4.12, -.25, .3), box(2.72, .1, 2.42, M.tank, .7, 3.98, -.25, .05), cyl(.42, .2, M.chrome, .5, 4.68, -.4), cyl(.36, .1, M.chrome, .5, 4.82, -.4, 'y', .42));
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; tank.add(cyl(.05, .18, M.chrome, .5 + Math.cos(a) * .42, 4.69, -.4 + Math.sin(a) * .42)); }
  engine.add(part('tank', tank, V(.5, 4.85, -.4), .5));
  // air filter and controls, on the near side
  add(engine, box(1.25, .95, .75, M.dark, .9, 3.62, 1.42, .16), cyl(.13, .1, M.chrome, .9, 3.62, 1.82, 'z', .1, 6), box(.8, .05, .04, M.slot, .9, 3.36, 1.8, .01), box(.8, .05, .04, M.slot, .9, 3.26, 1.8, .01), box(1.4, 1.3, .5, M.panel, .9, 2.5, 1.3, .08));
  // Two levers that slide in slots. Positions follow the engine manual, figures 11, 12, 15 and 16:
  // choke on top with ON at the left, fuel tap below with OFF at the left.
  const lever = (name, y, h, labelY, leftText, rightText) => {
    const g = at(new T.Group(), .9, y, 1);
    const arm = new T.Group();
    add(arm, box(.2, h, .34, M.chrome, 0, 0, .7, .04));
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
  for (let i = 0; i < 7; i++) exhaust.add(box(.07, .7, .05, M.dark, -.15 + i * .13, 3.05, -1.87, .01));
  engine.add(part('exhaust', exhaust, V(.1, 3.2, -1.9)));
  // oil dipstick
  const oil = at(new T.Group(), .1, 1.55, 1.02);
  add(oil, cyl(.2, .2, M.knob, 0, 0, .1, 'z', .2, 8), ring(.2, .03, M.knob, 0, 0, .2, 'z'), cyl(.045, .8, M.metal, 0, 0, -.4, 'z'));
  engine.add(part('oil', oil, V(0, 0, .22), .38));
  // starter
  engine.add(cyl(1.08, .5, M.cover, 2.15, 2.3, 0, 'x'), ring(1.02, .07, M.dark, 2.42, 2.3, 0));
  for (let i = 0; i < 10; i++) {
    const a = i / 10 * Math.PI * 2;
    engine.add(box(.06, .1, .42, M.dark, 2.41, 2.3 + Math.sin(a) * .62, Math.cos(a) * .62, .02));
  }
  const cord = cyl(.035, 1, M.rubber, 0, 0, 0, 'x'); engine.add(cord);
  const grip = new T.Group();
  grip.add(box(.2, .22, .8, M.knob, 0, 0, 0, .09));
  engine.add(part('recoil', grip, V(.1, 0, 0), .42));
  // ignition switch
  // A knob on the side beside the starter: OFF above ON (engine manual figure 13, pump manual figure 5).
  const knob = at(new T.Group(), 1.62, 2.78, -1.18); knob.rotation.y = Math.PI;
  const ignition = new T.Group();
  add(ignition, cyl(.27, .12, M.metal, 0, 0, .06, 'z'), box(.64, .13, .13, M.red, .02, 0, .17, .04), cyl(.21, .1, M.red, 0, 0, .13, 'z'), box(.15, .045, .02, M.print, .25, 0, .236, .008));
  add(knob, box(1.08, .95, .3, M.panel, .24, 0, -.15, .06), label('OFF', .13, .52, .22, .006), label('ON', .13, .52, -.14, .006), ignition);
  engine.add(part('ignition', knob, V(0, 0, .25), .34));
  // coupling
  add(engine, cyl(1.2, .3, M.metal, -.85, 2.3, 0, 'x'), ring(1.12, .1, M.dark, -1.02, 2.3, 0), cyl(.3, .3, M.dark, -1.05, 2.3, 0, 'x'));

  // brake pedal
  const brake = at(new T.Group(), 3.25, .95, 1.35);
  add(brake, box(.9, .1, .2, M.metal, .45, 0, 0), box(.42, .13, .62, M.rubber, 1, .02, 0, .05), box(.1, .02, .5, M.dark, .92, .095, 0, .005), box(.1, .02, .5, M.dark, 1.08, .095, 0, .005));
  unit.add(part('brake', brake, V(1, .15, 0), .45));

  // folding frame for the pump
  const fold = at(new T.Group(), -1.62, .85, 0);
  for (const z of [-1.35, 1.35]) {
    fold.add(cyl(.17, .72, M.rubber, -2.75, -.46, z), cyl(.13, .5, M.metal, -.55, .3, z));
  }
  fold.add(pipe([V(0, 0, -1.35), V(-3, 0, -1.35), V(-3, 0, 1.35), V(0, 0, 1.35)], .14, M.frame, .3));
  // cast cradle that grips the pump's own frame
  for (const z of [-.95, .95]) fold.add(cyl(.27, .42, M.metal, -2.95, .16, z, 'z'), cyl(.13, .44, M.dark, -2.95, .16, z, 'z'));
  fold.add(box(.16, .2, 1.6, M.metal, -2.95, .1, 0, .05));
  for (const z of [-1.62, 1.62]) fold.add(box(.75, .8, .09, M.frame, -.05, .2, z, .04));
  unit.add(part('frame', fold, V(-1.6, .1, 1.35)));
  const locks = [-1, 1].map(s => {
    const g = at(new T.Group(), -1.5, 1.35, 2.36 * s);
    add(g, cyl(.15, .3, M.metal, 0, 0, 0, 'z'), box(.17, .85, .13, M.chrome, 0, .42, .1 * s, .05), cyl(.15, .13, M.chrome, 0, .84, .1 * s, 'z'));
    unit.add(box(.6, .95, .1, M.frame, -1.5, 1.2, 2.24 * s, .05));
    unit.add(part('frame', g));
    return g;
  });

  /* ---------- pump ---------- */
  const pump = new T.Group(); root.add(pump);
  const casing = M.casing;
  const body = new T.Group();
  // Volute, square bolted flange, then the priming tower with its angled outlet.
  add(body,
    cyl(1.36, 1.35, casing, -2.35, 2.3, 0, 'x'), cyl(1.16, .3, casing, -3.05, 2.3, 0, 'x', 1.34),
    box(.2, 2.75, 2.75, casing, -1.6, 2.3, 0, .28), box(.05, 2.7, 2.7, M.dark, -1.73, 2.3, 0, .02),
    box(1.5, .2, 1.75, casing, -2.35, 3.62, -.05, .06), box(1.46, .05, 1.71, M.dark, -2.35, 3.74, -.05, .02), box(1.5, .14, 1.75, casing, -2.35, 3.83, -.05, .05),
    box(1.2, .8, 1.5, casing, -2.35, 3.3, 0, .2),
    cyl(.5, 1.05, casing, -2.25, 4.25, -.35, 'y', .62), cyl(.56, .14, casing, -2.25, 4.72, -.35),
    cyl(1.1, .22, M.metal, -1.4, 2.3, 0, 'x'),
    box(1.05, .8, .02, M.dark, -2.35, 2.3, 1.365, .005), box(.5, .74, .02, M.frame, -2.1, 2.3, 1.372, .005));
  for (const [y, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) body.add(cyl(.12, .16, M.gold, -1.76, 2.3 + y * 1.14, z * 1.14, 'x', .12, 6), cyl(.12, .18, M.gold, -2.35 + y * .6, 3.95, -.05 + z * .72, 'y', .12, 6));
  for (let i = 0; i < 4; i++) {
    const a = (i + .5) / 4 * Math.PI * 2;
    body.add(cyl(.1, .16, M.gold, -3.24, 2.3 + Math.sin(a) * .82, Math.cos(a) * .82, 'x', .1, 6));
  }
  for (const x of [-1.42, -3.62]) body.add(pipe([V(x, .98, -1.75), V(x, 4.75, -1.75), V(x, 4.75, 1.75), V(x, .98, 1.75)], .14, M.frame, .6));
  for (const z of [-1.75, 1.75]) body.add(pipe([V(-1.42, 1.1, z), V(-3.62, 1.1, z)], .14, M.frame));
  body.add(pipe([V(-3.62, 1.1, -1.75), V(-3.62, 1.1, 1.75)], .13, M.frame), box(1.9, .1, .5, M.frame, -2.5, 1.06, 0, .03), box(.5, .3, .9, M.dark, -2.35, 1.12, 0, .05));
  for (const z of [-1.75, 1.75]) for (const x of [-1.42, -3.62]) body.add(cyl(.2, .2, M.rubber, x, .92, z));
  for (let i = 0; i < 3; i++) {
    const a = i / 3 * Math.PI * 2 + Math.PI / 2;
    body.add(cyl(.09, .5, M.chrome, -1.1, 2.3 + Math.sin(a) * .8, Math.cos(a) * .8, 'x', .09));
  }
  pump.add(part('pump', body, V(-2.25, 3, 1.05)));

  // Each port carries a grooved adaptor for a quick-release coupling. Built along -x.
  const adaptor = (g, x) => add(g, ring(.53, .07, casing, x + .28, 0, 0), ring(.52, .06, casing, x + .14, 0, 0), cyl(.5, .16, M.chrome, x - .02, 0, 0, 'x'), cyl(.41, .16, M.chrome, x - .16, 0, 0, 'x'), cyl(.5, .14, M.chrome, x - .3, 0, 0, 'x'), cyl(.42, .02, M.rubber, x - .375, 0, 0, 'x'));
  const inlet = new T.Group();
  const inPort = at(new T.Group(), 0, 2.3, 0); add(inPort, cyl(.62, .2, casing, -3.2, 0, 0, 'x'), cyl(.5, .5, casing, -3.3, 0, 0, 'x')); adaptor(inPort, -3.6);
  inlet.add(inPort);
  pump.add(part('inlet', inlet, V(-3.4, 2.75, .3), .6));
  // The outlet leans up and out from the priming tower. OUT is the way the water leaves.
  const OUT = V(0, .42, .907).normalize(), MOUTH = V(-2.25, 4.42, 1.5);
  const face = new T.Quaternion().setFromUnitVectors(V(-1, 0, 0), OUT);
  const outlet = new T.Group(), outPort = new T.Group();
  outPort.position.copy(MOUTH); outPort.quaternion.copy(face);
  add(outPort, cyl(.5, 1.6, casing, .85, 0, 0, 'x'), cyl(.64, .22, casing, .2, 0, 0, 'x')); adaptor(outPort, 0);
  outlet.add(outPort);
  pump.add(part('outlet', outlet, V(-2.25, 4.95, 1.3), .6));

  const plug = new T.Group();
  add(plug, cyl(.38, .16, M.knob, 0, .1, 0), box(.66, .26, .2, M.knob, 0, .28, 0, .06), cyl(.26, .3, M.metal, 0, -.12, 0));
  pump.add(part('plug', plug, V(0, .35, 0), .45));
  const drain = new T.Group();
  add(drain, cyl(.21, .16, M.knob, 0, 0, 0, 'x', .21, 10), box(.16, .4, .1, M.knob, -.12, 0, 0, .03));
  pump.add(part('drain', drain, V(-.15, 0, 0), .38));

  // inside the pump
  const impeller = at(new T.Group(), -2.25, 2.3, 0);
  impeller.add(cyl(.26, .5, M.metal, 0, 0, 0, 'x'));
  for (let i = 0; i < 6; i++) {
    const g = new T.Group();
    const b = box(.45, .8, .1, M.gold, 0, .58, .12, .03); b.rotation.x = .5;
    g.add(b); g.rotation.x = i / 6 * Math.PI * 2; impeller.add(g);
  }
  impeller.userData.core = true;
  pump.add(impeller);
  const level = new T.Plane(V(0, -1, 0), 1);
  const inner = M.water.clone(); inner.clippingPlanes = [level]; inner.side = T.DoubleSide;
  const fillWater = add(new T.Group(), cyl(1.24, 1.3, inner, -2.35, 2.3, 0, 'x'), box(1.1, .9, 1.4, inner, -2.35, 3.55, 0, .1), cyl(.44, 1, inner, -2.25, 4.25, -.35));
  fillWater.traverse(o => { o.castShadow = false; });
  pump.add(fillWater);

  // water can, used for priming
  const can = new T.Group(), tin = M.can;
  const spout = cyl(.09, 1.3, tin, -.85, .2, 0, 'y', .13); spout.rotation.z = .9;
  add(can, box(.95, 1.05, .8, tin, 0, 0, 0, .2), spout, pipe([V(-.35, .45, 0), V(-.25, .95, 0), V(.6, .85, 0), V(.62, -.2, 0), V(.4, -.3, 0)], .07, tin, .2));
  pump.add(part('can', can, V(0, .2, .5), .7));
  const stream = cyl(.06, 1, M.water, -2.25, 5.1, -.35); stream.castShadow = false; pump.add(stream);
  const drip = cyl(.08, .9, M.water, -3.25, .6, .5); drip.castShadow = false; pump.add(drip);

  /* ---------- hoses ---------- */
  const inCurve = new T.CatmullRomCurve3([V(-4.3, 2.3, 0), V(-5.2, 2.28, 0), V(-6.7, 1.5, .2), V(-8.2, .75, .55), V(-9.6, .15, .85), V(-10.9, -.95, 1), V(-11.7, -1.76, 1)]);
  const along = (t, x = 0) => MOUTH.clone().addScaledVector(OUT, t).add(V(x, 0, 0));
  const outCurve = new T.CatmullRomCurve3([along(.7), along(1.5), V(-2.2, 4.3, 4.1), V(-1.9, 1.9, 5.3), V(-.9, .5, 6.5), V(1.6, .43, 7.5), V(5.2, .43, 7.9), V(8.2, .47, 7.75), V(10.1, .52, 7.6)]);
  casing.transparent = M.suction.transparent = M.helix.transparent = M.discharge.transparent = true;
  // Quick-release coupling: a collar on the hose end with two arms. The arms swing out to let it
  // slide on, then fold back along the hose to lock it. Built facing along x, port at +x.
  const coupling = () => {
    const g = new T.Group(), arms = [];
    add(g, cyl(.64, .62, M.metal, 0, 0, 0, 'x'), ring(.62, .06, M.metal, .3, 0, 0), ring(.6, .05, M.metal, -.3, 0, 0), cyl(.5, .7, M.metal, -.6, 0, 0, 'x'), ring(.51, .035, M.metal, -.75, 0, 0), ring(.51, .035, M.metal, -.88, 0, 0));
    for (const s of [-1, 1]) {
      const side = new T.Group(); side.rotation.x = .5;
      for (const z of [-.17, .17]) side.add(box(.3, .26, .08, M.metal, .1, .7 * s, z, .03));
      side.add(cyl(.05, .5, M.gold, .12, .76 * s, 0, 'z'));
      const arm = at(new T.Group(), .12, .76 * s, 0);
      add(arm, cyl(.13, .22, M.gold, 0, 0, 0, 'z'), box(.72, .1, .24, M.gold, -.4, .02 * s, 0, .04), ring(.13, .028, M.chrome, -.86, .02 * s, 0, 'y'));
      arm.userData.swing = s; arms.push(arm); side.add(arm); g.add(side);
    }
    g.userData.arms = arms;
    return g;
  };
  const gasket = () => new T.Group().add(ring(.47, .075, M.rubber, 0, 0, 0));
  const hoseIn = new T.Group();
  hoseIn.add(mesh(new T.TubeGeometry(inCurve, 110, .42, 20), M.suction));
  { // the white spiral that stops the suction hose collapsing
    const turns = 46, pts = [], up = V(0, 0, 1);
    for (let i = 0; i <= turns * 10; i++) {
      const u = i / (turns * 10), t = inCurve.getTangentAt(u), a = up.clone().cross(t).normalize(), b = t.clone().cross(a), w = i / 10 * Math.PI * 2;
      pts.push(inCurve.getPointAt(u).addScaledVector(a, Math.cos(w) * .425).addScaledVector(b, Math.sin(w) * .425));
    }
    const spiral = mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts), turns * 20, .05, 6), M.helix); spiral.castShadow = false; hoseIn.add(spiral);
  }
  part('suctionhose', hoseIn, V(-7, 1.75, .3));
  const gasketIn = part('gasket', at(gasket(), -3.99, 2.3, 0), V(0, -.47, .1), .2);
  const clampIn = part('clamp', at(coupling(), -3.86, 2.3, 0), V(-.1, .8, .35), .4);
  hoseIn.add(gasketIn, clampIn);
  const strainer = at(new T.Group(), -11.98, -2.02, 1);
  add(strainer, cyl(.5, .95, M.dark, 0, 0, 0), cyl(.5, .16, M.strainer, 0, .5, 0, 'y', .6), cyl(.62, .12, M.strainer, 0, -.5, 0));
  for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2; strainer.add(box(.09, .95, .09, M.strainer, Math.cos(a) * .55, 0, Math.sin(a) * .55, .02)); }
  for (let i = 0; i < 3; i++) strainer.add(ring(.56, .035, M.strainer, 0, -.24 + i * .24, 0, 'y'));
  strainer.rotation.z = -.85;
  hoseIn.add(part('strainer', strainer, V(0, .3, .2), .7));

  // Lay-flat hose: flat on the ground until water fills it. `full` goes from 0 to 1.
  const SEG = 130, SIDES = 20, flatGeo = new T.BufferGeometry(), nv = (SEG + 1) * (SIDES + 1);
  const spine = Array.from({ length: SEG + 1 }, (_, i) => {
    const u = i / SEG, t = outCurve.getTangentAt(u), across = V(0, 1, 0).cross(t).normalize();
    return { p: outCurve.getPointAt(u), across, up: t.clone().cross(across), u };
  });
  {
    const idx = [], W = SIDES + 1;
    for (let i = 0; i < SEG; i++) for (let j = 0; j < SIDES; j++) { const a = i * W + j; idx.push(a, a + W, a + 1, a + 1, a + W, a + W + 1); }
    flatGeo.setAttribute('position', new T.BufferAttribute(new Float32Array(nv * 3), 3)); flatGeo.setIndex(idx);
  }
  const JOIN = .7, LENGTH = outCurve.getLength();
  let shape = -1;
  function inflate(full) {
    if (Math.abs(full - shape) < .002) return;
    shape = full;
    const pos = flatGeo.attributes.position, v = V(0, 0, 0);
    spine.forEach(({ p, across, up, u }, i) => {
      // Stay round inside the coupling and the joiner, then taper to flat just outside them.
      const taper = d => 1 - Math.max(0, Math.min(1, d / 1.7));
      const firm = Math.max(full, taper(u * LENGTH - .65), taper(Math.abs(u - JOIN) * LENGTH - 1.05));
      const f = firm * firm * (3 - 2 * firm), w = .6 + (.42 - .6) * f, h = .07 + (.42 - .07) * f, down = p.y < 1 ? (.42 - h) : 0;
      const crease = (1 - f) * .035 * Math.sin(u * 90);
      for (let j = 0; j <= SIDES; j++) {
        const a = j / SIDES * Math.PI * 2;
        v.copy(p).addScaledVector(across, Math.cos(a) * w).addScaledVector(up, Math.sin(a) * h + crease); v.y -= down;
        pos.setXYZ(i * (SIDES + 1) + j, v.x, v.y, v.z);
      }
    });
    pos.needsUpdate = true; flatGeo.computeVertexNormals(); flatGeo.computeBoundingSphere(); flatGeo.computeBoundingBox();
  }
  inflate(0);
  const lay = M.discharge; lay.side = T.DoubleSide;
  const hoseOut = part('dischargehose', new T.Group().add(mesh(flatGeo, lay)), V(-1.4, 1.5, 5.8));
  const turn = new T.Group(), clampOut = coupling(), gasketOut = gasket();
  turn.position.copy(MOUTH); turn.quaternion.copy(face);
  clampOut.position.x = -.26;
  turn.add(part('gasket', gasketOut), part('clamp', clampOut));
  const joiner = new T.Group();
  joiner.add(...coupling().children, cyl(.5, .7, M.metal, .55, 0, 0, 'x'), ring(.51, .035, M.metal, .8, 0, 0));
  joiner.position.copy(outCurve.getPointAt(JOIN));
  joiner.quaternion.setFromUnitVectors(V(1, 0, 0), outCurve.getTangentAt(JOIN));
  hoseOut.add(turn, part('joiner', joiner, V(0, .7, 0), .6));
  root.add(hoseIn, hoseOut);

  // Water leaving the hose and falling on to the road.
  const jetTop = roadY(LANDING.z), jet = mesh(new T.TubeGeometry(new T.CatmullRomCurve3([V(9.9, .52, 7.6), V(11, .5, 7.6), V(12.2, .36, 7.6), V(LANDING.x + .3, jetTop + .1, 7.6)]), 24, .37, 14), mat(0xb9c4bd, .12, 0, { transparent: true, opacity: .78 }));
  jet.castShadow = false; root.add(jet);

  /* ---------- moving water ---------- */
  const N = 150, drops = new T.InstancedMesh(new T.SphereGeometry(.13, 8, 6), new T.MeshStandardMaterial({ color: 0x58b4e8, roughness: .2 }), N);
  drops.frustumCulled = false; root.add(drops);
  const inside = new T.CatmullRomCurve3([V(-4.3, 2.3, 0), V(-2.8, 2.3, 0), V(-2.3, 2.7, .5), V(-2.3, 3.5, .4), V(-2.25, 4.1, .5), along(.7)]);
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
    // Gasket first, then the hose slides on, then the two arms fold back to lock it.
    const phase = (v, a, b) => Math.max(0, Math.min(1, (v - a) / (b - a)));
    const fit = (v, g, c, home) => {
      const hose = mix(-2.2, 0, phase(v, .2, .7)), tight = phase(v, .7, 1);
      g.position.x = home + mix(1, 0, phase(v, 0, .2));       // gasket sits inside the coupling
      c.userData.arms.forEach(a => { a.rotation.z = mix(-1.9, 0, tight) * a.userData.swing; });
      return hose;
    };
    hoseIn.visible = s.inlet > .02; hoseIn.position.x = fit(s.inlet, gasketIn, clampIn, -3.99);
    hoseOut.visible = s.outlet > .02; hoseOut.position.copy(OUT).multiplyScalar(-fit(s.outlet, gasketOut, clampOut, -.39));
    inflate(s.hose);
    plug.position.set(mix(-2.25, -3.1, s.open), 4.8 + s.open * .75, -.35 - s.open * .9);
    plug.rotation.y = s.open * -7;
    can.visible = s.open > .6;
    can.position.set(-1.05, 6.2, -.35);
    const pouring = s.fill > .02 && s.fill < .985 && s.open > .6;
    can.rotation.z = pouring ? .55 : 0;
    stream.visible = pouring;
    level.constant = pump.position.y + mix(.95, 4.72, s.fill);
    fillWater.visible = s.fill > .02;
    drain.position.set(mix(-3.24, -4.2, s.drain), mix(1.45, 1.2, s.drain), .5);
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
    for (const h of [M.suction, M.helix, M.discharge]) { h.opacity = 1 - (h === M.helix ? .45 : .72) * x; h.depthWrite = x < .5; }
    impeller.visible = x > .01;

    spin += dt * (s.run * 14 + pull * 6); impeller.rotation.x = -spin;
    engine.position.y = s.run > .5 && !still ? Math.sin(time * 70) * .012 : 0;

    const flow = s.flow;
    drops.visible = flow > .05; jet.visible = flow > .35 && s.hose > .6;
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
        } else if (kind === 3) {   // drawn in through the ditch water to the strainer
          const u = (r1 + time * .45) % 1, far = (1 - u) ** 1.5 * 2.6 + .3, a = r2 * 6.283 + u * 3;
          dummy.position.set(EDDY.x + Math.cos(a) * far, Math.min(WATER - .15, -2 + (r3 - .35) * far * .6), EDDY.z + Math.sin(a) * far);
          size = .9;
        } else {              // the last stretch to the road
          const u = (r1 + time * 2.2) % 1;
          dummy.position.set(10 + u * 3.4, .5 - .4 * u * u + (r2 - .5) * .7, 7.6 + (r3 - .5) * (.7 + u * .8));
          size = .7 * s.xray;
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
