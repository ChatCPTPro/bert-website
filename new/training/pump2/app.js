// Course logic. All wording comes from the written guide in index.html.
import * as T from './vendor/three.min.js';
// Raise ?v= here, in say() and in index.html with every change, so browsers never mix old and new files.
import { buildMachine } from './model.js?v=3';
import { buildScene } from './scene.js?v=3';

const $ = id => document.getElementById(id);
const still = matchMedia('(prefers-reduced-motion:reduce)').matches;

/* ---------- content, read from the page ---------- */
const parts = {};
for (const d of document.querySelectorAll('#parts>[data-part]'))
  parts[d.dataset.part] = { name: d.querySelector('dt').textContent, text: d.querySelector('dd').textContent };
parts.can = { name: 'Water can', text: '' };

// Close views of the engine controls, near enough to read their labels.
const LEVERS = { cam: [1.5, 3, 6.4], look: [.9, 2.6, 1.5] };
const KNOB = { cam: [2, 3.7, -6.2], look: [1.45, 2.8, -1.2] };
const CONTROLS = { tap: LEVERS, choke: LEVERS, ignition: KNOB };
const setting = on => on ? 'ON' : 'OFF';

// What each step does to the machine, the part to tap, and where to look from.
const DO = {
  site:        { cam: [-3, 11, 44], look: [5, 0, 0] },
  brake:       { part: 'brake', set: { brake: 1 }, cam: [10, 4.5, 7], look: [3.2, 1.8, .6] },
  frame:       { part: 'frame', set: { frame: 1 }, cam: [-7.5, 5, 9], look: [-1.6, 1.9, 0] },
  pump:        { part: 'pump', set: { pump: 1 }, cam: [-9.5, 7, 14], look: [-3.4, 2, 0] },
  inlet:       { part: 'inlet', set: { inlet: 1 }, cam: [-14.5, 7.5, 13], look: [-7, .7, .2] },
  outlet:      { part: 'outlet', set: { outlet: 1 }, cam: [-9, 9.5, 18], look: [.6, 1.9, 3] },
  open:        { part: 'plug', set: { open: 1 }, cam: [-7.5, 8, 6.5], look: [-2.1, 4.1, 0] },
  fill:        { part: 'can', set: { fill: 1 }, cam: [-8, 6.8, 8], look: [-2.1, 3.7, 0], inside: true },
  close:       { part: 'plug', set: { open: 0 }, cam: [-7.5, 8, 6.5], look: [-2.1, 4.1, 0] },
  oil:         { part: 'oil', set: { oil: 1 }, cam: [-1.5, 3.2, 8.5], look: [.3, 2, .5] },
  fuel:        { part: 'tank', set: { fuel: 1 }, cam: [3, 9, 7], look: [.6, 3.9, 0] },
  tapon:       { part: 'tap', set: { tap: 1 }, ...LEVERS },
  choke:       { part: 'choke', set: { choke: 1 }, ...LEVERS },
  ignition:    { part: 'ignition', set: { ignition: 1 }, ...KNOB },
  recoil:      { part: 'recoil', set: { run: 1 }, pull: true, cam: [11, 5.5, 4.5], look: [2.2, 2.9, 0] },
  chokeoff:    { part: 'choke', set: { choke: 0 }, ...LEVERS },
  flow:        { cam: [-3, 10.5, 25], look: [9.5, .2, 1.5] },
  ignitionoff: { part: 'ignition', set: { ignition: 0, run: 0 }, ...KNOB },
  tapoff:      { part: 'tap', set: { tap: 0 }, ...LEVERS },
  drain:       { part: 'drain', set: { drain: 1, fill: 0 }, cam: [-9.5, 3.4, 6], look: [-3, 1.7, .2] },
};
const steps = [...document.querySelectorAll('#steps>[data-step]')].map(li => ({
  id: li.dataset.step, title: li.querySelector('h3').textContent,
  does: li.querySelector('.do').textContent, why: li.querySelector('.why').textContent,
  src: li.dataset.src, tbc: 'tbc' in li.dataset, ...DO[li.dataset.step],
}));
// Hose pieces count as their port, so tapping a hose works in the course and in practice.
const SAME = { suctionhose: 'inlet', dischargehose: 'outlet' };
const PIECES = ['clamp', 'gasket', 'joiner', 'strainer'];
const START = { brake: 0, frame: 0, pump: 0, inlet: 0, outlet: 0, open: 0, fill: 0, oil: 0, fuel: 0, tap: 0, choke: 0, ignition: 0, run: 0, drain: 0 };
const READY = { ...START, brake: 1, frame: 1, pump: 1, inlet: 1, outlet: 1, fill: 1 };
const HOME = { cam: [-17.5, 12.5, 23.5], look: [-.4, .9, .6] };
// Practice accepts steps within one group in any order.
const GROUPS = [['brake'], ['frame'], ['pump'], ['inlet', 'outlet'], ['open'], ['fill'], ['close'], ['oil', 'fuel'],
  ['tapon', 'choke', 'ignition'], ['recoil'], ['chokeoff'], ['ignitionoff'], ['tapoff'], ['drain']];
const stepOf = id => steps.find(s => s.id === id);

/* ---------- 3D view ---------- */
const canvas = $('view'), stage = $('stage');
let renderer;
try { renderer = new T.WebGLRenderer({ canvas, antialias: true }); } catch { /* the written guide stays */ }
if (renderer) start();

function start() {
  $('nogl').hidden = true;
  $('course').hidden = false;
  document.querySelector('.modes').hidden = false;
  $('print').hidden = false;
  $('print').onclick = () => print();

  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.localClippingEnabled = true;
  const scene = new T.Scene();
  scene.background = new T.Color(0xd3dad1);
  const pm = new T.PMREMGenerator(renderer);
  const place = buildScene();
  scene.add(place.root);
  // Outdoor light and reflections come from the same sky.
  const dome = new T.Scene();
  dome.add(place.root.children[0].clone(), new T.Mesh(new T.CircleGeometry(200, 24).rotateX(-Math.PI / 2).translate(0, -6, 0), new T.MeshBasicMaterial({ color: 0x4c5238 })));
  scene.environment = pm.fromScene(dome, 0, .1, 500).texture;
  scene.environmentIntensity = .75;
  const mist = new T.Fog(0xcdd3d0, 60, 235);
  scene.fog = mist;
  scene.add(new T.HemisphereLight(0xeaf2ff, 0x6a6f4e, .8));
  const sun = new T.DirectionalLight(0xfff0d6, 2.7);
  sun.position.set(-10, 19, 15); sun.castShadow = true; sun.shadow.autoUpdate = false;
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0006; sun.shadow.normalBias = .03;
  Object.assign(sun.shadow.camera, { left: -21, right: 22, top: 17, bottom: -17, near: 1, far: 60 });
  scene.add(sun);
  const camera = new T.PerspectiveCamera(34, 1, .5, 480);
  const orbit = new T.OrbitControls(camera, canvas);
  orbit.enablePan = false; orbit.enableDamping = !still;
  const machine = buildMachine();
  scene.add(machine.root);

  let want = { ...READY }, cur = { ...READY, xray: 0, flow: 0, pull: 0, hose: 0, draw: 0, wet: 0 };
  let insideOn = false, stepInside = false, pullAt = 0, runAfter = 0, fly = null, dirty = 2;
  const RATE = { inlet: .5, outlet: .5, fill: .45, pump: .8, frame: .9, pull: 9, hose: .9, draw: .7, wet: .2 };

  // Limits differ: the whole machine stays above ground, a single part turns right over.
  function limits(min, max, polar) { orbit.minDistance = min; orbit.maxDistance = max; orbit.maxPolarAngle = polar; }
  limits(4, 70, 1.5);

  /* ---------- one part on its own ---------- */
  let bench = null;
  function openBench(name) {
    closeBench(true);
    const { object, radius } = machine.copyOf(name);
    bench = { object, radius, name };
    scene.add(object); machine.root.visible = place.root.visible = false; scene.fog = null; setPins([]);
    limits(radius * 1.2, radius * 9, Math.PI);
    benchView();
    explainPart(name);
  }
  function benchView() {
    const d = bench.radius / Math.sin(17 * Math.PI / 180) * 1.05 / Math.min(1, camera.aspect);
    camera.position.set(-.55, .42, bench.name === 'ignition' ? -.72 : .72).setLength(d); orbit.target.set(0, 0, 0); fly = null; dirty = 2;
  }
  function closeBench(quiet) {
    if (!bench) return;
    scene.remove(bench.object); machine.root.visible = place.root.visible = true; scene.fog = mist; bench = null;
    limits(4, 70, 1.5);
    if (!quiet) { explorePins(); goTo(HOME); if (fly) fly.t = 1; }
  }

  // Buttons and arrow keys do the same as dragging.
  function turn(kind) {
    fly = null;
    const off = camera.position.clone().sub(orbit.target);
    let r = off.length(), polar = Math.acos(off.y / r), round = Math.atan2(off.x, off.z);
    if (kind === 'left') round -= .26;
    if (kind === 'right') round += .26;
    if (kind === 'up') polar -= .2;
    if (kind === 'down') polar += .2;
    if (kind === 'in') r *= .85;
    if (kind === 'out') r *= 1.18;
    polar = Math.max(.02, Math.min(orbit.maxPolarAngle - .02, polar));
    r = Math.max(orbit.minDistance, Math.min(orbit.maxDistance, r));
    camera.position.set(Math.sin(polar) * Math.sin(round), Math.cos(polar), Math.sin(polar) * Math.cos(round)).multiplyScalar(r).add(orbit.target);
    dirty = 2;
  }
  for (const b of document.querySelectorAll('[data-turn]')) b.onclick = () => turn(b.dataset.turn);
  const KEYS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', '+': 'in', '=': 'in', '-': 'out' };
  canvas.addEventListener('keydown', e => {
    if (KEYS[e.key] && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); turn(KEYS[e.key]); }
  });

  function goTo(view) {
    const wide = camera.aspect;
    const look = new T.Vector3(...view.look);
    const to = new T.Vector3(...view.cam).sub(look).multiplyScalar(wide < 1.25 ? Math.min(1.5, Math.pow(1.25 / wide, .85)) : 1).add(look);
    if (still) { camera.position.copy(to); orbit.target.copy(look); fly = null; }
    else fly = { t: 0, p0: camera.position.clone(), l0: orbit.target.clone(), p1: to, l1: look };
    dirty = 2;
  }
  orbit.addEventListener('start', () => { fly = null; });
  // Ignore tiny rounding changes, so a still picture isn't drawn over and over.
  const seen = new T.Vector3(), aim = new T.Vector3();
  orbit.addEventListener('change', () => {
    if (seen.distanceToSquared(camera.position) + aim.distanceToSquared(orbit.target) < 1e-8) return;
    seen.copy(camera.position); aim.copy(orbit.target); dirty = Math.max(dirty, 1);
  });

  let size = '';
  function resize() {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h || size === w + 'x' + h) return;
    size = w + 'x' + h;
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix(); dirty = 2;
  }
  new ResizeObserver(resize).observe(stage);
  resize();

  let last = performance.now(), time = 0, slow = 0, sharp = Math.min(devicePixelRatio, 2);
  let drew = false;
  function frame(now) {
    requestAnimationFrame(frame);
    const gap = now - last, dt = Math.min(.05, gap / 1000); last = now; time += dt;
    // Picture quality comes first. Only a device that stays below 20 pictures a second gets a
    // slightly softer view, and thinner grass if that isn't enough.
    if (drew && gap < 400) slow = slow * .98 + (gap > 50 ? .02 : 0);
    if (slow > .85) {
      if (sharp > 1) { sharp = Math.max(1, sharp * .8); renderer.setPixelRatio(sharp); } else place.thin();
      slow = 0; dirty = 2;
    }
    drew = false;
    let moving = false;
    if (fly) {
      fly.t = Math.min(1, fly.t + dt / 1.1);
      const e = fly.t * fly.t * (3 - 2 * fly.t);
      camera.position.lerpVectors(fly.p0, fly.p1, e); orbit.target.lerpVectors(fly.l0, fly.l1, e);
      if (fly.t === 1) fly = null;
      dirty = Math.max(dirty, 1);
    }
    orbit.update();
    const pumping = want.run && now > runAfter && want.fill && !want.choke ? 1 : 0;
    const target = {
      ...want,
      run: want.run && now > runAfter ? 1 : 0,
      xray: insideOn || stepInside ? 1 : 0,
      draw: pumping, hose: pumping, flow: pumping && cur.hose > .7 ? 1 : 0, wet: pumping && cur.hose > .7 ? 1 : 0,
      pull: now < pullAt ? 1 : 0,
      drain: want.drain && cur.fill > .02 ? 1 : 0,   // plug goes back once empty
    };
    for (const k in target) {
      const gap = target[k] - cur[k];
      if (!gap) continue;
      const max = (RATE[k] || 1.8) * dt;
      cur[k] = still || Math.abs(gap) <= max ? target[k] : cur[k] + Math.sign(gap) * max;
      moving = true;
    }
    if (moving || dirty > 1) sun.shadow.needsUpdate = true;      // shadows only change when a part moves
    if (cur.run || now < pullAt || now < runAfter) moving = true;
    if (moving || dirty > 0) {
      machine.pose(cur, still ? 1 : time, still ? 0 : dt, still);
      place.pose(cur, time, dt, still);
      renderer.render(scene, camera);
      drew = true;
      placePins();
      dirty--;
    }
  }

  /* ---------- markers over the model ---------- */
  const ray = new T.Raycaster();
  let pins = [], settle = 0;
  const spot = new T.Vector3();
  function setPins(names, target, label) {
    const focused = document.activeElement?.dataset?.pin;
    $('pins').replaceChildren();
    pins = names.map(n => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'pin' + (target ? ' target' : '') + (n === 'choke' || n === 'ignition' ? ' below' : ''); b.dataset.pin = n;
      const dot = document.createElement('i'), tag = document.createElement('span');
      tag.textContent = label || parts[n].name;
      b.append(dot, tag);
      b.onclick = () => tapPart(n);
      $('pins').append(b);
      if (focused === n) b.focus();
      return b;
    });
    dirty = 2;
  }
  function placePins() {
    const w = stage.clientWidth, h = stage.clientHeight;
    for (const b of pins) {
      machine.anchors[b.dataset.pin].getWorldPosition(spot).project(camera);
      b.style.transform = `translate(${(spot.x + 1) / 2 * w}px,${(1 - spot.y) / 2 * h}px)`;
      b.style.display = Math.abs(spot.x) > 1 || Math.abs(spot.y) > 1 || spot.z > 1 ? 'none' : '';
    }
    clearTimeout(settle);
    settle = setTimeout(fadeHidden, 160);
  }

  // Once the view settles, fade markers whose part is behind something else.
  function fadeHidden() {
    for (const b of pins) {
      machine.anchors[b.dataset.pin].getWorldPosition(spot);
      const far = spot.distanceTo(camera.position);
      ray.set(camera.position, spot.sub(camera.position).normalize());
      const hit = ray.intersectObjects(machine.picks, false).find(h => !h.object.userData.proxy && shown(h.object));
      b.classList.toggle('behind', !!hit && hit.distance < far - .7);
    }
  }

  /* ---------- tapping the model ---------- */
  let down = null;
  const shown = o => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
  canvas.addEventListener('pointerdown', e => { down = e.isPrimary ? [e.clientX, e.clientY] : null; });
  canvas.addEventListener('pointerup', e => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 8) return;
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(new T.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), camera);
    const hits = ray.intersectObjects(machine.picks, false).filter(h => shown(h.object));
    if (!hits.length) return;
    const solid = hits.find(h => !h.object.userData.proxy);
    const near = hits.find(h => h.object.userData.proxy && (!solid || h.distance < solid.distance + .5));
    tapPart((near || solid).object.userData.part);
  });

  /* ---------- voice ---------- */
  const audio = new Audio();
  audio.preload = 'none';
  let voice = true, clip = '';
  function say(name) {
    clip = name; audio.pause();
    if (voice && name) { audio.src = `audio/${name}.m4a?v=3`; audio.play().catch(() => {}); }
  }
  $('voice').onclick = () => {
    voice = !voice;
    $('voice').setAttribute('aria-pressed', voice);
    $('voice').textContent = voice ? 'Voice on' : 'Voice off';
    say(clip);
  };

  /* ---------- panel ---------- */
  function card(title, ...paras) {
    const h = document.createElement('h2'); h.textContent = title;
    $('card').replaceChildren(h, ...paras.filter(Boolean).map(([text, cls]) => {
      const p = document.createElement('p'), s = document.createElement(cls === 'tbc' ? 'span' : 'p');
      s.textContent = text; s.className = cls || '';
      if (cls === 'tbc') { p.append(s); return p; }
      return s;
    }));
  }
  function buttons(...list) {
    $('actions').replaceChildren(...list.filter(Boolean).map(([text, fn, main, off]) => {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = text; b.onclick = fn; b.disabled = !!off; if (main) b.className = 'main';
      return b;
    }));
  }
  const tell = (text, kind = '') => { $('feedback').textContent = text; $('feedback').className = kind; };
  const progress = (text, share) => { $('count').textContent = text; $('bar').style.width = share * 100 + '%'; };
  const focusCard = () => { $('card').focus({ preventScroll: true }); };
  function act(step) {
    want = { ...want, ...step.set };
    if (step.pull) { const now = performance.now(); pullAt = now + (still ? 0 : 420); runAfter = now + (still ? 0 : 700); }
    dirty = 2;
  }

  /* ---------- the three ways to learn ---------- */
  let mode = '', at = 0, done = false, left = [], group = 0, slips = 0, misses = 0;

  function setMode(m, quiet) {
    closeBench(true);
    mode = m; stepInside = false; runAfter = pullAt = 0;
    for (const b of document.querySelectorAll('[data-mode]')) b.setAttribute('aria-pressed', b.dataset.mode === m);
    tell(''); audio.pause(); clip = '';
    if (m === 'explore') explore();
    if (m === 'guided') showStep(0, quiet);
    if (m === 'practice') practiceIntro();
  }

  function explore() {
    want = { ...READY };
    progress('Explore the machine', 0);
    card('Get to know the pump', ['Tap a marker to see what each part does.'], ['The pump is set up beside a flooded ditch, with its hose running to the road. Choose See inside to look through the pump.', 'why']);
    buttons(['Start guided setup', () => setMode('guided'), true], ['Show water flowing', toggleRun]);
    explorePins();
    goTo(HOME);
  }
  function explorePins() { setPins(Object.keys(parts).filter(p => p !== 'can')); }
  function explainPart(name) {
    const control = !bench && CONTROLS[name];
    card(parts[name].name, [parts[name].text], control && [`Now set to ${setting(want[name])}.`, 'now']);
    pins.forEach(b => b.classList.toggle('on', b.dataset.pin === name));
    buttons(bench ? ['Back to whole machine', () => { closeBench(); explainPart(name); }, true] : ['Turn this part on its own', () => openBench(name), true],
      control && [`Move it to ${setting(!want[name])}`, () => flip(name)],
      !bench && [want.run ? 'Stop the water' : 'Show water flowing', toggleRun]);
  }
  function flip(name) {
    want = { ...want, [name]: want[name] ? 0 : 1 };
    if (!want.tap || !want.ignition) want.run = 0;
    dirty = 2;
    explainPart(name);
    [...$('actions').children][1].focus({ preventScroll: true });
  }
  function toggleRun() {
    const on = !want.run;
    want = { ...want, run: on ? 1 : 0, tap: on ? 1 : 0, ignition: on ? 1 : 0 };
    if (on) setInside(true);
    this.textContent = on ? 'Stop the water' : 'Show water flowing';
    dirty = 2;
  }

  function showStep(n, quiet) {
    at = n; const s = steps[n]; done = !s.part;
    want = steps.slice(0, n).reduce((w, p) => ({ ...w, ...p.set }), { ...START });
    stepInside = !!s.inside; pullAt = runAfter = 0;
    progress(`Step ${n + 1} of ${steps.length}`, (n + 1) / steps.length);
    card(s.title, s.tbc && ['To be confirmed', 'tbc'], [s.does], [s.why, 'why'], ['Source: ' + s.src, 'src']);
    tell('');
    stepButtons();
    setPins(s.part ? [s.part] : [], true, 'Tap here');
    goTo(s);
    if (!quiet) { say('step-' + s.id); focusCard(); }
  }
  function stepButtons() {
    const s = steps[at], end = at === steps.length - 1;
    buttons(
      ['Back', () => showStep(at - 1), false, at === 0],
      s.part && !done && ['Show me', () => tapPart(s.part), true],
      end ? done && ['Try it yourself', () => setMode('practice'), true] : ['Next', () => showStep(at + 1), done]);
  }

  function practiceIntro() {
    want = { ...START }; setPins([]); goTo(HOME);
    progress('Practice', 0);
    card('Can you do it from memory?', ['Set up, start, stop and drain the pump by tapping the right parts in the right order.'],
      ['If you get stuck, ask for a hint. Nothing can break here, so have a go.', 'why']);
    buttons(['Start practice', () => { group = slips = 0; left = [...GROUPS[0]]; misses = 0; ask(); focusCard(); }, true]);
  }
  const doneCount = () => GROUPS.slice(0, group).flat().length + GROUPS[group].length - left.length;
  const total = GROUPS.flat().length;
  function ask() {
    const n = doneCount();
    progress(`${n} of ${total} done`, n / total);
    card('What do you do next?', ['Tap the part on the machine.'], slips ? [`Mistakes so far: ${slips}`, 'why'] : null);
    buttons(['Give me a hint', hint], ['Start again', () => setMode('practice')]);
  }
  function hint() {
    const s = stepOf(left[0]);
    tell(s.title + '.');
    setPins([s.part], true, 'Tap here');
    goTo(s);
  }
  function practise(name) {
    if (PIECES.includes(name)) return tell('That fits on a hose. Choose a port or a hose instead.');
    const id = left.find(i => stepOf(i).part === name);
    if (!id) {
      slips++; misses++;
      tell(whyNot(name), 'bad');
      card('What do you do next?', ['Tap the part on the machine.'], [`Mistakes so far: ${slips}`, 'why']);
      if (misses >= 3) { const h = stepOf(left[0]); setPins([h.part], true, 'Tap here'); goTo(h); }
      return;
    }
    const s = stepOf(id);
    act(s); misses = 0; setPins([]);
    left = left.filter(i => i !== id);
    tell('Yes. ' + s.title + '.', 'good');
    stepInside = !!s.inside;
    if (!left.length) {
      group++;
      if (group === GROUPS.length) return finish();
      left = [...GROUPS[group]];
    }
    ask();
  }
  function finish() {
    progress('Finished', 1);
    card(slips ? 'You finished it' : 'Perfect run', [slips ? `You set up, ran and drained the pump with ${slips} ${slips === 1 ? 'mistake' : 'mistakes'}.` : 'You set up, ran and drained the pump with no mistakes.'],
      ['This is practice, not a qualification. Before you use the real pump, do it with someone from BERT who knows the machine.', 'why']);
    buttons(['Practise again', () => setMode('practice'), true], ['Go through the steps', () => setMode('guided')]);
    goTo(HOME); focusCard();
  }
  // Explain a wrong choice using the state of the machine.
  function whyNot(name) {
    const w = want, runs = w.run;
    if (name === 'exhaust') return 'Careful. The exhaust gets very hot. Never touch it.';
    if (name === 'recoil') {
      if (runs) return 'The engine is already running.';
      if (w.drain || group > 9) return 'You have finished pumping. There is no need to start it again.';
      if (!w.pump) return "The engine won't start. It needs the pump connected first.";
      if (!w.inlet || !w.outlet) return 'Not yet. Connect both hoses first.';
      if (!w.fill) return 'Stop. The pump is empty, and it must never run dry.';
      if (w.open) return 'Not yet. The filler plug is still out.';
      if (!w.oil || !w.fuel) return 'Not yet. Check the oil and the fuel first.';
      if (!w.tap) return "It won't start. The fuel tap is closed.";
      if (!w.ignition) return "It won't start. The ignition is off.";
      return 'Not yet. This is a cold engine, so think about the choke.';
    }
    if (runs && ['plug', 'drain', 'inlet', 'outlet', 'pump', 'frame', 'brake', 'tank', 'oil'].includes(name)) return 'Leave that alone while the engine is running.';
    if (runs && name === 'ignition') return 'That would stop the engine. It is warming up, so there is something else to do first.';
    if (runs && name === 'choke') return 'The choke is already off.';
    if (runs && name === 'tap') return 'Stop the engine with the ignition switch first.';
    if (name === 'plug' && w.open && !w.fill) return "Don't close it yet. The pump is still empty.";
    if (name === 'can') return 'The pump is already full.';
    if (name === 'drain') return w.fill ? 'Not yet. That would empty the pump.' : 'There is no water in the pump to drain yet.';
    if (!w.brake) return 'Not yet. First, make sure the machine cannot roll away.';
    if (name === 'pump' && !w.frame) return 'Not yet. The pump needs something to rest on.';
    if (name === 'pump' && !w.pump) return 'Not yet.';
    if (['inlet', 'outlet', 'plug'].includes(name) && !w.pump) return 'Not yet. Connect the pump to the engine first.';
    if (name === 'plug' && !w.fill) return 'Not yet. Connect both hoses first.';
    const isDone = { brake: w.brake, frame: w.frame, pump: w.pump, inlet: w.inlet, outlet: w.outlet, plug: w.fill, oil: w.oil, tank: w.fuel, tap: w.tap, choke: w.choke, ignition: w.ignition }[name];
    if (isDone) return 'That one is already done.';
    if (group > 10) return 'You are shutting down now, so that is not needed.';
    return 'Not yet. Something else has to come first.';
  }

  function tapPart(name) {
    if (mode === 'explore') {
      if (!parts[name] || name === 'can') return;
      if (bench) openBench(name); else { explainPart(name); if (CONTROLS[name]) goTo(CONTROLS[name]); }
      say('part-' + name);
      return;
    }
    name = SAME[name] || name;
    if (mode === 'guided') {
      const s = steps[at];
      if (done) return;
      if (name !== s.part) return tell(`That is the ${parts[name].name.toLowerCase()}. Look for the marker.`, 'bad');
      act(s); done = true;
      tell(s.id === 'pump' ? 'Click. The pump is locked on.' : s.id === 'recoil' ? 'The engine is running.' : CONTROLS[name] ? `Done. The ${parts[name].name.toLowerCase()} is ${setting(want[name])}.` : 'Done.', 'good');
      setPins([]); stepButtons();
      [...$('actions').children].at(-1)?.focus({ preventScroll: true });
    } else if (mode === 'practice' && left.length) practise(name);
  }

  /* ---------- controls ---------- */
  function setInside(on) {
    insideOn = on; $('inside').setAttribute('aria-pressed', on); dirty = 2;
    if (bench?.name === 'pump') bench.object.traverse(o => { if (o.userData.core) o.visible = on; });
  }
  $('inside').onclick = () => setInside(!insideOn);
  $('reset').onclick = () => bench ? benchView() : goTo(mode === 'guided' ? steps[at] : HOME);
  canvas.addEventListener('pointerdown', () => { $('tip').hidden = true; }, { once: true });
  for (const b of document.querySelectorAll('[data-mode]')) b.onclick = () => setMode(b.dataset.mode);
  for (const p in parts) {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = parts[p].name; b.onclick = () => tapPart(p);
    $('partlist').append(b);
  }
  camera.position.set(...HOME.cam); orbit.target.set(...HOME.look);
  setMode('explore', true);
  goTo(HOME); if (fly) fly.t = 1;
  requestAnimationFrame(frame);
  document.documentElement.dataset.ready = '';
}
