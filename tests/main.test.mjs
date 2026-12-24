import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import * as THREE from 'three';
import * as cycle from '../src/day-night-cycle.js';
import * as motion from '../src/scene-motion.js';
import { PORTFOLIO_DATA } from '../src/data.js';

// Run the real controller without importing the renderer or booting the page.
const source = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8')
  .replace(/^import .*;\n/gm, '')
  .replace("await import('@splinetool/runtime')", 'await loadSplineRuntime()')
  .replace(/^initPage\(\);|^inject(?:SpeedInsights)?\(\);/gm, '');

function controller({ menus = false } = {}) {
  const elements = new Map(), activations = [], picks = [], sounds = [], warnings = [];
  const documentListeners = {}, windowListeners = {};
  let now = 0;
  const element = id => {
    if (!elements.has(id)) {
      const classes = new Set();
      elements.set(id, {
        id,
        dataset: id === 'app' ? { roomEntered: 'true' } : {},
        clientWidth: 242,
        value: id === 'lightingSlider' ? '100' : '',
        attributes: {}, listeners: {}, style: {},
        classList: {
          add: value => classes.add(value), remove: value => classes.delete(value),
          contains: value => classes.has(value),
          toggle(value, force = !classes.has(value)) { force ? classes.add(value) : classes.delete(value); }
        },
        setAttribute(name, value) { this.attributes[name] = value; },
        getAttribute(name) { return this.attributes[name]; },
        showModal() { this.open = true; },
        close() { this.open = false; },
        matches: () => false,
        addEventListener(name, listener) { this.listeners[name] = listener; },
        querySelector: selector => id === 'themeDropdown' && selector === '[aria-checked="true"]'
          ? null : element(`${id} ${selector === '[aria-checked="true"]' ? 'item' : selector}`),
        querySelectorAll: selector => selector === '.dropdown-item, input[type="range"]'
          ? [id === 'themeDropdown' ? element('lightingSlider') : element(`${id} item`)] : [], appendChild() {},
        contains: target => target?.id === id || target?.id?.startsWith(`${id} `)
          || (id === 'themeDropdown' && target?.id === 'lightingSlider'),
        focus() { context.document.activeElement = this; }
      });
    }
    return elements.get(id);
  };
  const context = createContext({
    THREE, PORTFOLIO_DATA, ...cycle, ...motion, activations, picks,
    gsap: {
      parseEase: () => p => 1 - (1 - p) ** 3,
      to(target, vars) {
        if ('value' in vars) target.value = vars.value;
        vars.onUpdate?.();
      },
      set: (target, vars) => Object.assign(target.style, vars)
    },
    performance: { now: () => now }, requestAnimationFrame() {},
    createSheepish: (dialog, onWake) => ({
      start(options) { dialog.options = options; dialog.wake = onWake; },
      stop() { dialog.stops = (dialog.stops || 0) + 1; }
    }),
    sound: { init() {}, toggleAmbient(on) { this.ambientPlaying = on; }, playPop: () => sounds.push('pop'),
      playWaterPour: () => sounds.push('water') },
    console: { warn: message => warnings.push(message) },
    window: { matchMedia: () => ({ matches: false, addEventListener() {} }),
      addEventListener(name, listener) { windowListeners[name] = listener; } },
    document: {
      hidden: false,
      documentElement: element('root'),
      addEventListener(name, listener) { (documentListeners[name] ||= []).push(listener); },
      createElement: () => element('created'),
      getElementById: element,
      querySelectorAll: selector => selector === '.lighting-stops .ui-icon'
        ? ['dayIcon', 'sunsetIcon', 'nightIcon'].map(element)
        : menus && selector === '.bottom-dock .dropdown'
          ? ['theme', 'camera', 'interactions'].map(id => element(`${id}Dropdown`)) : [],
      querySelector: selector => ['.top-nav-right', '.bottom-dock', '#sideNav [data-modal="projects"]'].includes(selector)
        ? element(selector) : { lastElementChild: { textContent: 'Night' } }
    }
  });
  runInContext(source, context);
  runInContext(`
    const originalActivateHotspot = activateHotspot;
    getInteractiveAtPointer = event => { picks.push(event); return {}; };
    activateHotspot = () => activations.push('hotspot');
  `, context);
  return { context, activations, picks, sounds, warnings, element, documentListeners, windowListeners,
    run: code => runInContext(code, context),
    advance: time => { now = time; }
  };
}

const pointer = (pointerId = 1, extra = {}) => ({
  pointerId, isPrimary: pointerId === 1, button: 0, clientX: 100, clientY: 100, ...extra
});

test('fullscreen shortcut does nothing when unavailable or denied by document policy', async () => {
  assert.doesNotMatch(readFileSync(new URL('../index.html', import.meta.url), 'utf8'), /fullscreenBtn/);
  for (const methodsPresent of [false, true]) {
    const { context, run, windowListeners } = controller();
    context.HTMLElement = class {};
    context.document.fullscreenEnabled = false;
    if (methodsPresent) {
      context.document.documentElement.requestFullscreen = () => assert.fail('fullscreen is disabled');
      context.document.exitFullscreen = () => {};
    }
    run('setupModalSectionMotion = () => {}; setupEventListeners();');
    await windowListeners.keydown({ key: 'f', preventDefault() {} });
  }
});

test('F toggles standard and legacy WebKit fullscreen using the browser current state', async () => {
  for (const legacy of [false, true]) {
    const { context, run, windowListeners } = controller();
    context.HTMLElement = class {};
    const doc = context.document, root = doc.documentElement;
    const enabled = legacy ? 'webkitFullscreenEnabled' : 'fullscreenEnabled';
    const current = legacy ? 'webkitFullscreenElement' : 'fullscreenElement';
    const request = legacy ? 'webkitRequestFullscreen' : 'requestFullscreen';
    const exit = legacy ? 'webkitExitFullscreen' : 'exitFullscreen';
    let requests = 0, exits = 0, prevented = 0;
    doc[enabled] = true;
    root[request] = function () {
      assert.equal(this, root);
      requests++;
      doc[current] = root;
      return legacy ? undefined : Promise.resolve();
    };
    doc[exit] = function () {
      assert.equal(this, doc);
      exits++;
      doc[current] = null;
      return legacy ? undefined : Promise.resolve();
    };
    run('setupModalSectionMotion = () => {}; setupEventListeners();');
    const press = key => windowListeners.keydown({ key, preventDefault() { prevented++; } });
    await press('f');
    assert.equal(requests, 1);
    await press('F');
    assert.equal(exits, 1);
    await press('f');
    doc[current] = null; // Escape or a browser control exits fullscreen.
    await press('f');
    assert.equal(requests, 3);
    assert.equal(exits, 1);
    assert.equal(prevented, 4);
  }
});

test('fullscreen catches synchronous errors and rejected requests', async () => {
  for (const asynchronous of [false, true]) {
    const { context, run, windowListeners, warnings } = controller();
    context.HTMLElement = class {};
    context.document.fullscreenEnabled = true;
    context.document.documentElement.requestFullscreen = () => {
      const error = new Error('Fullscreen denied');
      if (asynchronous) return Promise.reject(error);
      throw error;
    };
    context.document.exitFullscreen = () => {};
    run('setupModalSectionMotion = () => {}; setupEventListeners();');
    await windowListeners.keydown({ key: 'f', preventDefault() {} });
    assert.deepEqual(warnings, ['Fullscreen request failed:']);
  }
});

test('fullscreen shortcut respects room entry, editing, dialogs, menus, and keyboard guards', async () => {
  const { context, run, element, windowListeners } = controller({ menus: true });
  context.HTMLElement = class {};
  let requests = 0;
  context.document.fullscreenEnabled = true;
  context.document.documentElement.requestFullscreen = () => { requests++; };
  context.document.exitFullscreen = () => {};
  run('setupModalSectionMotion = () => {}; setupEventListeners();');
  const press = extra => windowListeners.keydown({ key: 'f', preventDefault() {}, ...extra });
  for (const guard of ['defaultPrevented', 'isComposing', 'repeat', 'ctrlKey', 'metaKey', 'altKey']) {
    await press({ [guard]: true });
  }
  const editable = new context.HTMLElement();
  editable.closest = () => true;
  await press({ target: editable });
  editable.closest = () => null;
  editable.isContentEditable = true;
  await press({ target: editable });
  element('app').dataset.roomEntered = 'entering';
  await press();
  element('app').dataset.roomEntered = 'true';
  run('activeModal = projectsModal');
  await press();
  run('activeModal = null');
  element('cameraDropdown').classList.add('open');
  await press();
  assert.equal(requests, 0);
  element('cameraDropdown').classList.remove('open');
  await press();
  assert.equal(requests, 1);
});

test('intro hats animate only with motion enabled and pause whenever the intro is hidden', () => {
  const { context, run, element, documentListeners } = controller();
  element('app').dataset = { sceneState: 'ready' };
  const hats = ['top-hat', 'cap', 'sun-hat', 'graduation-cap', 'helmet'].map(element);
  const queryAll = context.document.querySelectorAll;
  context.document.querySelectorAll = selector => selector === '.intro-hat' ? hats : queryAll(selector);
  let enableMotion, isPaused = true, created = 0;
  const entrances = [], exits = [];
  context.gsap.matchMedia = () => ({ add(query, callback) {
    assert.equal(query, '(prefers-reduced-motion: no-preference)');
    enableMotion = callback;
  } });
  context.gsap.set = () => {};
  context.gsap.timeline = options => {
    assert.equal(options.repeat, -1);
    created++;
    return {
      fromTo(hat, from, to, position) { entrances.push({ hat, from, to, position }); return this; },
      to(hat, to, position) { exits.push({ hat, to, position }); return this; },
      paused(value) { isPaused = value; }
    };
  };
  run('setupIntroHatMotion()');
  assert.equal(created, 0, 'reduced motion leaves the static CSS hat visible');
  const cleanup = enableMotion();
  assert.equal(entrances.length, hats.length);
  assert.equal(exits.length, hats.length);
  assert.equal(isPaused, false);
  assert.ok(entrances.every(({ from, to }) => from.x > to.x && from.autoAlpha === 0 && to.autoAlpha === 1));
  assert.ok(exits.every(({ to }) => to.x < 0 && to.autoAlpha === 0));
  context.document.hidden = true;
  documentListeners.visibilitychange.forEach(listener => listener());
  assert.equal(isPaused, true);
  context.document.hidden = false;
  documentListeners.visibilitychange.forEach(listener => listener());
  assert.equal(isPaused, false);
  run('activeModal = projectsModal; syncIntroHatMotion()');
  assert.equal(isPaused, true);
  run('activeModal = null; syncIntroHatMotion()');
  assert.equal(isPaused, false);
  run('enterRoom()');
  assert.equal(isPaused, true);
  cleanup();
  assert.equal(run('introHatTimeline'), null);
});

test('readiness keeps the intro and an open Projects dialog in place until room entry', async () => {
  const { context: c, run, element } = controller();
  let disposed = false, checkedReadiness = false, paused = false;
  c.loadSplineRuntime = async () => ({ Application: class {
    constructor() {
      this._scene = new THREE.Group();
      this._scene.activePage = { bgColor: new THREE.Color() };
      this._camera = new THREE.OrthographicCamera();
    }
    async load() {}
    stop() { paused = true; }
    play() { paused = false; }
    requestRender() {}
    dispose() { disposed = true; }
  } });
  c.loadDeskController = async () => null;
  c.applyRoomPalette = () => {};
  let finishReadiness;
  c.waitForSceneReady = () => { checkedReadiness = true; return new Promise(resolve => { finishReadiness = resolve; }); };
  c.ResizeObserver = class { observe() {} };
  c.setTimeout = setTimeout;
  c.clearTimeout = clearTimeout;
  element('app').dataset = {};
  element('enterRoomBtn').disabled = true;
  for (const id of ['canvas3d', 'hotspotContainer', 'sideNav', '.top-nav-right', '.bottom-dock']) element(id).inert = true;
  element('loadingProjectsBtn').focus();
  run(`syncResponsiveCameraZoom = configureCameraControls = setupSceneReferences =
    setupObjectInteractions = setupHotspots = setupLightingAndTheme = setupSceneInput = () => {};`);
  const initialized = c.init();
  while (!checkedReadiness) await Promise.resolve();
  assert.equal(element('enterRoomLabel').textContent, 'Loading room…');
  assert.equal(element('loaderSpinner').hidden, false);
  element('retrySceneBtn').hidden = false;
  run('enterRoom()');
  assert.equal(element('app').dataset.roomEntered, undefined, 'entry must wait for readiness');
  run('activeModal = projectsModal; modalBackgroundState.set(canvas, true);');
  element('projectsModal').focus();
  finishReadiness();
  await initialized;
  assert.equal(element('app').dataset.sceneState, 'ready');
  assert.equal(paused, true, 'the invisible room must stop rendering after readiness');
  assert.equal(checkedReadiness, true);
  assert.equal(disposed, false);
  assert.equal(run('objects.controller'), null);
  assert.equal(element('enterRoomBtn').disabled, false);
  assert.equal(element('enterRoomLabel').textContent, 'Enter the studio');
  assert.equal(element('loaderSpinner').hidden, true);
  assert.equal(element('retrySceneBtn').hidden, true);
  assert.equal(element('loadingScreen').classList.contains('hidden'), false);
  assert.equal(element('loadingBackdrop').classList.contains('hidden'), false);
  assert.equal(run('activeModal'), element('projectsModal'));
  assert.equal(c.document.activeElement, element('projectsModal'), 'readiness must preserve dialog focus');
  assert.equal(run('modalBackgroundState.get(canvas)'), true);
  assert.equal(element('sideNav').inert, true, 'readiness must leave the navigation inert until entry');
  run('enterRoom()');
  assert.equal(element('app').dataset.roomEntered, undefined, 'an open dialog prevents entry');
  run('activeModal = null; modalBackgroundState.clear(); enterRoom()');
  assert.equal(paused, false, 'entry must resume the renderer');
  assert.equal(element('app').dataset.roomEntered, 'true');
  assert.equal(element('loadingScreen').inert, true);
  assert.equal(element('loadingScreen').classList.contains('hidden'), true);
  assert.equal(element('loadingBackdrop').classList.contains('hidden'), true);
  for (const id of ['canvas3d', 'hotspotContainer', 'sideNav', '.top-nav-right', '.bottom-dock']) assert.equal(element(id).inert, false);
  assert.equal(c.document.activeElement, element('#sideNav [data-modal="projects"]'));
  element('loadingProjectsBtn').focus();
  run('enterRoom()');
  assert.equal(c.document.activeElement, element('loadingProjectsBtn'), 'repeated entry must do nothing');
});

test('the final card corners and About Me anchor project onto the same note face at both sizes', () => {
  const { run, element } = controller();
  const card = { left: 30, top: 120, width: 330, height: 280 };
  element('loadingScreen').getBoundingClientRect = () => card;
  run(`
    threeCamera = new THREE.OrthographicCamera(-80, 80, 60, -60, 1, 500);
    threeCamera.position.set(50, 100, 200);
    threeCamera.lookAt(0, 0, 0);
    threeCamera.updateMatrixWorld();
    const stack = objects.stickyNotes = new THREE.Group();
    stack.position.set(-12, 3, 15);
    const sheet = new THREE.Mesh(new THREE.BoxGeometry(36, 8, 39));
    sheet.name = 'Cube 73';
    sheet.scale.set(0.36, 0.03, 0.36);
    sheet.rotation.x = -Math.PI / 2;
    stack.add(sheet);
    const about = HOTSPOTS.find(spot => spot.id === 'about');
    about.noteFace = getNoteFace(stack);
  `);
  for (const [width, height] of [[1280, 720], [390, 844]]) {
    run(`sceneViewport = { left: 4, top: 6, width: ${width}, height: ${height} }`);
    const [a, b, c, d, dx, dy] = run('noteLandingTransform()').slice(7, -1).split(',').map(Number);
    const cx = card.left + card.width / 2 + dx, cy = card.top + card.height / 2 + dy;
    const project = p => [(1 + p.x) * width / 2 + 4, (1 - p.y) * height / 2 + 6];
    const [px, py] = project(run('stack.localToWorld(about.noteFace.center.clone()).project(threeCamera)'));
    assert.ok(Math.hypot(px - cx, py - cy) < 1e-6);
    const corners = run('about.noteFace.corners.map(p => stack.localToWorld(p.clone()).project(threeCamera))');
    for (const [x, y] of corners.map(project)) {
      assert.ok([-0.5, 0.5].some(u => [-0.5, 0.5].some(v => Math.hypot(
        cx + a * card.width * u + c * card.height * v - x,
        cy + b * card.width * u + d * card.height * v - y) < 1e-6)));
    }
  }
});

test('entry runs once, keeps controls inert in flight, and settles on completion or interruption', () => {
  for (const mode of ['complete', 'hidden', 'resize', 'reduced']) {
    const { context, run, element, documentListeners } = controller();
    element('app').dataset = { sceneState: 'ready' };
    element('canvas3d').inert = true;
    let complete, flights = 0;
    const tweens = [];
    context.gsap.timeline = ({ onComplete }) => {
      flights++;
      complete = onComplete;
      return { to(target, vars, start) { tweens.push({ target, vars, start }); return this; }, progress: onComplete };
    };
    run(`noteLandingTransform = () => 'matrix(0.1,0,0,0.1,42,24)';
      setupModalSectionMotion = () => {}; setupEventListeners();`);
    if (mode === 'reduced') run('interactionMotionMedia.matches = true');
    run('enterRoom(); enterRoom()');
    if (mode !== 'reduced') {
      const roomFade = tweens.find(tween => tween.target === element('canvas3d'));
      assert.equal(roomFade.vars.opacity, 1);
      const controlsFade = tweens.find(tween => '--entry-controls' in tween.vars);
      assert.ok(controlsFade.vars.duration >= 0.4, 'controls need a perceptible fade');
      assert.ok(controlsFade.start >= 0.6, 'controls follow the paper landing');
      assert.equal(element('app').dataset.roomEntered, 'entering');
      assert.equal(element('canvas3d').inert, true);
      assert.equal(element('loadingScreen').inert, true);
      if (mode === 'hidden') {
        context.document.hidden = true;
        documentListeners.visibilitychange.forEach(listener => listener());
      } else if (mode === 'resize') {
        for (const id of ['canvas3d', 'sideNav', '.top-nav-right', '.bottom-dock']) {
          element(id).getBoundingClientRect = () => ({ width: 390, height: 844, left: 0, right: 390, top: 0 });
        }
        run('threeCamera = new THREE.OrthographicCamera(); syncResponsiveCameraZoom()');
      } else complete();
    }
    assert.equal(flights, mode === 'reduced' ? 0 : 1);
    assert.equal(element('app').dataset.roomEntered, 'true');
    assert.equal(element('canvas3d').inert, false);
    assert.equal(context.document.activeElement, element('#sideNav [data-modal="projects"]'));
  }
});

test('room shortcuts start only after the visitor enters', () => {
  const { context, run, element, windowListeners, activations } = controller();
  context.HTMLElement = class {};
  element('app').dataset = { sceneState: 'ready' };
  run('setupModalSectionMotion = () => {}; toggleLamp = () => activations.push("lamp"); setupEventListeners();');
  windowListeners.keydown({ key: 'l' });
  assert.deepEqual(activations, []);
  run('enterRoom()');
  windowListeners.keydown({ key: 'l' });
  assert.deepEqual(activations, ['lamp']);
});

test('a failed room keeps the intro visible and offers reload with entry disabled', async () => {
  const { context, run, element } = controller();
  context.loadSplineRuntime = async () => { throw new Error('Renderer unavailable'); };
  context.console.error = () => {};
  context.setTimeout = setTimeout;
  context.clearTimeout = clearTimeout;
  element('app').dataset = {};
  element('enterRoomBtn').disabled = true;
  await context.init();
  assert.equal(element('app').dataset.sceneState, 'error');
  assert.equal(element('enterRoomBtn').disabled, true);
  assert.equal(element('enterRoomLabel').textContent, 'Room unavailable');
  assert.equal(element('loaderSpinner').hidden, true);
  assert.equal(element('loadingStatus').classList.contains('visible'), true);
  assert.equal(element('retrySceneBtn').hidden, false);
  assert.equal(element('loadingScreen').classList.contains('hidden'), false);
  assert.equal(element('loadingBackdrop').classList.contains('hidden'), false);
  run('enterRoom()');
  assert.equal(element('app').dataset.roomEntered, undefined);
});

test('all dock menus dismiss on a second Safari tap and outside click, while retaining keyboard focus', () => {
  const { run, element, documentListeners } = controller({ menus: true });
  run('setupModalSectionMotion = () => {}; setupEventListeners();');
  for (const id of ['theme', 'camera', 'interactions']) {
    const dropdown = element(`${id}Dropdown`);
    const toggle = dropdown.querySelector('.dropdown-toggle');
    const menu = dropdown.querySelector('.dropdown-menu');
    const tap = () => toggle.listeners.click({ detail: 1, stopPropagation() {} });
    tap();
    assert.equal(toggle.attributes['aria-expanded'], 'true');
    assert.equal(menu.inert, false);
    dropdown.listeners.focusout({ relatedTarget: null });
    tap();
    assert.equal(toggle.attributes['aria-expanded'], 'false', `${id} must close on the second tap`);
    assert.equal(menu.inert, true);
    tap();
    documentListeners.click.forEach(listener => listener({ target: element('outside') }));
    assert.equal(menu.inert, true, 'outside tap closes the menu');

    toggle.listeners.click({ detail: 0, stopPropagation() {} });
    assert.equal(run('document.activeElement.id'), id === 'theme' ? 'lightingSlider' : `${id}Dropdown item`);
    dropdown.listeners.keydown({ key: 'Tab' });
    assert.equal(menu.inert, true);
    assert.equal(run('document.activeElement.id'), toggle.id);
    tap();
    dropdown.listeners.focusout({ relatedTarget: element('outside') });
    assert.equal(menu.inert, true, 'keyboard focus leaving the dropdown closes it');
  }
});

test('lighting slider scrubs the full atmosphere, interrupts fades, and resumes the cycle', () => {
  const { context: c, run, element, advance } = controller();
  run('setupModalSectionMotion = () => {}; setupEventListeners(); dayNightCycleStart = 0;');
  c.setTheme('day');
  advance(250);
  for (const [value, from, to, blend] of [
    [0, 'day', 'sunset', 0], [25, 'day', 'sunset', 0.5],
    [50, 'sunset', 'night', 0], [75, 'sunset', 'night', 0.5], [100, 'night', 'day', 0]
  ]) {
    element('lightingSlider').value = String(value);
    c.setTimeOfDay(value);
    assert.equal(run('themeTransition'), null);
    assert.equal(Number(element('lightingSlider').value), value);
    const expected = run(`THEMES.${from}.bg.clone().lerp(THEMES.${to}.bg, ${blend}).getStyle()`);
    assert.equal(element('app').style.background, expected);
    assert.equal(run('cycleCloudColor.getStyle()'), run(`THEMES.${from}.cloudColor.clone().lerp(THEMES.${to}.cloudColor, ${blend}).getStyle()`));
    assert.equal(run('cycleStarOpacity'), run(`THREE.MathUtils.lerp(THEMES.${from}.starOpacity, THEMES.${to}.starOpacity, ${blend})`));
  }
  c.setTimeOfDay(25);
  c.updateDayNightCycle(100250);
  assert.equal(Number(element('lightingSlider').value), 50);
  assert.equal(element('lightingSlider').attributes['aria-valuetext'], 'Sunset');
  c.setTheme('night');
  assert.equal(Number(element('lightingSlider').value), 100);
  c.toggleZenMode(true);
  c.setTimeOfDay(0);
  assert.equal(Number(element('lightingSlider').value), 100, 'Zen keeps night');
});

test('automatic dawn switches from Night to Day at halfway without selecting Sunset', () => {
  for (const open of [false, true]) {
    const { context: c, run, element } = controller();
    run('dayNightCycleStart = 0');
    element('themeDropdown').classList.toggle('open', open);
    for (const [now, value] of [[0, 100], [99900, 100], [100000, 0], [100100, 0], [199900, 0], [200000, 0], [300000, 25], [400000, 50], [500000, 75], [600000, 100], [699900, 100], [700000, 0], [800000, 0]]) {
      c.updateDayNightCycle(now);
      assert.equal(Number(element('lightingSlider').value), value, `slider at ${now}ms, open=${open}`);
      if (now < 200000) {
        assert.equal(element('lightingSlider').attributes['aria-valuetext'], value === 100 ? 'Night' : 'Day');
        assert.equal(element('sunsetIcon').classList.contains('is-lit'), false);
      }
      if (now === 100000) {
        assert.equal(element('app').style.background, run('THEMES.night.bg.clone().lerp(THEMES.day.bg, 0.5).getStyle()'));
      }
    }
  }
});

test('lighting slider keeps native keyboard handling and stays open during input', () => {
  const { run, element } = controller({ menus: true });
  run('setupModalSectionMotion = () => {}; setupEventListeners();');
  const dropdown = element('themeDropdown');
  dropdown.querySelector('.dropdown-toggle').listeners.click({ detail: 0, stopPropagation() {} });
  for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'Tab']) {
    dropdown.listeners.keydown({ key, target: element('lightingSlider'), preventDefault() { assert.fail('native slider key was intercepted'); } });
  }
  element('lightingSlider').value = '50';
  element('lightingSlider').listeners.input();
  assert.equal(dropdown.querySelector('.dropdown-menu').inert, false);
});

test('an open lighting slider follows the cycle and still accepts manual input', () => {
  const { context: c, run, element, advance } = controller({ menus: true });
  run('setupModalSectionMotion = () => {}; setupEventListeners(); dayNightCycleStart = 0;');
  const dropdown = element('themeDropdown');
  dropdown.querySelector('.dropdown-toggle').listeners.click({ detail: 1, stopPropagation() {} });
  c.updateDayNightCycle(300000);
  assert.equal(Number(element('lightingSlider').value), 25);
  c.updateDayNightCycle(400000);
  assert.equal(Number(element('lightingSlider').value), 50);
  advance(400000);
  element('lightingSlider').value = '75';
  element('lightingSlider').listeners.input();
  assert.equal(element('lightingSlider').attributes['aria-valuetext'], 'Sunset to Night, 50%');
  c.updateDayNightCycle(400200);
  assert.equal(Number(element('lightingSlider').value), 75, 'manual selection holds during its fade');
  assert.equal(dropdown.classList.contains('open'), true);
});

test('lighting icons light up only while under the thumb, including after resizing', () => {
  const { context: c, element } = controller();
  const icons = ['dayIcon', 'sunsetIcon', 'nightIcon'].map(element);
  for (const [value, litIndex] of [[0, 0], [5, 0], [7.3, 0], [7.4, -1], [8, -1], [10, -1], [45, 1], [50, 1], [60, -1], [95, 2], [100, 2]]) {
    c.updateLightingSlider(value);
    assert.deepEqual(icons.map(icon => icon.classList.contains('is-lit')), icons.map((_, index) => index === litIndex));
  }
  element('lightingSlider').clientWidth = 180;
  c.updateLightingSlider(9);
  assert.equal(icons[0].classList.contains('is-lit'), true, 'coverage follows the rendered thumb size');
});

test('lighting thumb eases independently of native values and retargets without moving the lighting late', () => {
  const { context: c, run, element } = controller();
  run("document.getElementById('themeDropdown').classList.add('open');");
  const tweens = [];
  c.gsap.to = (target, vars) => {
    tweens.push({ target, ...vars });
    if (vars.duration === 0) {
      if ('value' in vars) target.value = vars.value;
      vars.onUpdate?.();
    }
  };
  c.setTimeOfDay(50);
  assert.equal(element('lightingSlider').value, '50');
  assert.equal(element('lightingSlider').attributes['aria-valuetext'], 'Sunset');
  assert.equal(element('app').style.background, run('THEMES.sunset.bg.getStyle()'));
  assert.equal(run('lightingSliderMotion.value'), 100, 'only the decorative thumb follows with easing');
  assert.equal(tweens.at(-1).duration, 0.16);
  run('lightingSliderMotion.value = 75;');
  tweens.at(-1).onUpdate();
  assert.equal(element('lightingThumb').style.xPercent, 75);
  assert.equal(element('lightingThumb').style.x, 0, 'CSS initial translation does not double the offset');
  assert.equal(element('sunsetIcon').classList.contains('is-lit'), false, 'glow follows the visible thumb');
  c.setTimeOfDay(0);
  assert.equal(tweens.at(-1).overwrite, true);
  assert.equal(run('lightingSliderMotion.value'), 75, 'retarget starts from the current visual position');
  assert.equal(element('app').style.background, run('THEMES.day.bg.getStyle()'));
  run('interactionMotionMedia.matches = true;');
  c.updateLightingSlider(50);
  assert.equal(tweens.at(-1).duration, 0);
  assert.equal(element('lightingThumb').style.xPercent, 50);
  assert.equal(element('sunsetIcon').classList.contains('is-lit'), true);
  run('interactionMotionMedia.matches = false; document.hidden = true;');
  c.updateLightingSlider(100);
  assert.equal(tweens.at(-1).duration, 0);
  assert.equal(element('lightingThumb').style.xPercent, 100);
});

test('lighting thumb press settles on release, cancellation, blur, panel close, and reduced motion', () => {
  const { context: c, run, element } = controller({ menus: true });
  run('setupModalSectionMotion = () => {}; setupEventListeners();');
  const dropdown = element('themeDropdown');
  c.setDockDropdownOpen(dropdown, true);
  const tweens = [];
  c.gsap.to = (target, vars) => tweens.push({ target, ...vars });
  const slider = element('lightingSlider');
  slider.listeners.pointerdown(pointer());
  assert.equal(tweens.at(-1).scaleX, 1.06);
  assert.equal(tweens.at(-1).scaleY, 0.94);
  assert.equal(tweens.at(-1).duration, 0.12);
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) {
    slider.listeners.pointerdown(pointer());
    slider.listeners[event]();
    assert.equal(tweens.at(-1).scaleX, 1);
    assert.equal(tweens.at(-1).scaleY, 1);
    assert.equal(tweens.at(-1).overwrite, true);
  }
  const settled = tweens.length;
  slider.listeners.pointerup();
  assert.equal(tweens.length, settled, 'unrelated pointer releases do not restart the response');
  const count = tweens.length;
  slider.listeners.pointerdown(pointer(1, { button: 2 }));
  assert.equal(tweens.length, count, 'right click does not press the thumb');
  c.setDockDropdownOpen(dropdown, false);
  assert.equal(tweens.at(-1).duration, 0);
  assert.equal(tweens.at(-2).duration, 0, 'closing also settles thumb position');
  c.setDockDropdownOpen(dropdown, true);
  run('interactionMotionMedia.matches = true;');
  slider.listeners.pointerdown(pointer());
  assert.equal(tweens.at(-1).duration, 0);
  assert.equal(tweens.at(-1).scaleX, 1);
  assert.equal(tweens.at(-1).scaleY, 1);
});

test('plant pin and Water Plant menu share progress and busy guards', () => {
  const { context: c, run, advance, element, sounds } = controller();
  run(`
    plantInteraction = createPlantInteraction([], new THREE.Vector3());
    HOTSPOTS.find(spot => spot.id === 'plant').domElement = document.getElementById('hotspot-plant');
    setupModalSectionMotion = () => {};
    setupEventListeners();
    updateObjectInteractions(0);
    originalActivateHotspot(HOTSPOTS.find(spot => spot.id === 'plant'));
  `);
  assert.deepEqual(sounds, ['water']);
  assert.equal(element('hotspot-plant').attributes['aria-label'], 'Water Plant: 75% hydrated · Water plant');
  assert.equal(element('hotspot-plant').attributes['aria-disabled'], 'true');
  element('waterPlantBtn').listeners.click();
  assert.equal(run('plantInteraction.hydration'), 75, 'busy plant rejects repeat watering');
  assert.deepEqual(sounds, ['water']);
  advance(1200);
  c.updateObjectInteractions(1200);
  assert.equal(element('hotspot-plant').attributes['aria-disabled'], 'false');
  element('waterPlantBtn').listeners.click();
  assert.equal(run('plantInteraction.hydration'), 100);
  assert.match(element('waterPlantBtn').attributes['aria-label'], /100% hydrated/);
  assert.equal(element('plantHydrationFill').style.clipPath, 'inset(0% 0 0)', 'full hydration leaves no unfilled area');
  for (const id of ['canvas3d', 'hotspot-plant']) {
    assert.equal(element(id).classList.contains('is-hydrated'), true);
  }
  c.updateObjectInteractions(7200);
  assert.equal(run('plantInteraction.hydration'), 99);
  for (const id of ['canvas3d', 'hotspot-plant']) {
    assert.equal(element(id).classList.contains('is-hydrated'), false, 'watering cursor returns as hydration drops');
  }
});

test('visibility and reduced-motion changes settle plant interaction', () => {
  const { context: c, run, advance } = controller();
  run(`
    plantInteraction = createPlantInteraction([], new THREE.Vector3());
    waterPlant();
    document.hidden = true;
  `);
  c.updateObjectInteractions(1000);
  assert.equal(run('plantInteraction.busy'), false);
  run('document.hidden = false');
  c.updateObjectInteractions(600000);
  assert.equal(run('plantInteraction.hydration'), 75);
  c.updateObjectInteractions(606000);
  assert.equal(run('plantInteraction.hydration'), 74);
  run('interactionMotionMedia.matches = true');
  advance(606000);
  c.waterPlant();
  assert.equal(run('plantInteraction.hydration'), 99);
  assert.equal(run('plantInteraction.busy'), false);
});

test('plant meter appears for hover and keyboard focus, then lingers four seconds after watering', () => {
  const { context: c, run, advance, element } = controller();
  run(`plantInteraction = createPlantInteraction([], new THREE.Vector3());
    threeCamera = new THREE.OrthographicCamera(-5,5,5,-5,0.1,100);
    threeCamera.position.z = 10; threeCamera.updateMatrixWorld(true);
    sceneViewport = { width: 500, height: 500 };
    objects.plant = new THREE.Object3D();
    plantMeterBounds.push(new THREE.Vector3(-1,-1,0), new THREE.Vector3(1,1,0));
    const plantSpot = HOTSPOTS.find(spot => spot.id === 'plant');
    plantSpot.domElement = document.getElementById('hotspot-plant');
    state.pinsVisible = false;
    state.hoveredInteractive = plantSpot;`);
  const meter = element('plantHydration');
  c.updateObjectInteractions(0);
  assert.equal(meter.attributes['aria-hidden'], 'false', 'hover works with Pins off');
  assert.equal(meter.attributes['aria-valuenow'], '50');
  assert.equal(meter.style.transform, 'translate(186px, 212px)');
  run('state.hoveredInteractive = null;');
  c.updatePlantMeter(1);
  assert.equal(meter.attributes['aria-hidden'], 'true');
  element('hotspot-plant').matches = () => true;
  c.updatePlantMeter(2);
  assert.equal(meter.attributes['aria-hidden'], 'false', 'keyboard focus also reveals hydration');
  element('hotspot-plant').matches = () => false;
  advance(100);
  c.waterPlant();
  assert.equal(meter.attributes['aria-valuenow'], '75');
  assert.equal(element('plantHydrationFill').style.clipPath, 'inset(25% 0 0)');
  assert.equal(element('canvas3d').classList.contains('is-watering'), true);
  c.updateObjectInteractions(1300);
  assert.equal(element('canvas3d').classList.contains('is-watering'), false);
  c.updatePlantMeter(4099);
  assert.equal(meter.attributes['aria-hidden'], 'false');
  c.updatePlantMeter(4100);
  assert.equal(meter.attributes['aria-hidden'], 'true');
  run('state.hoveredInteractive = plantSpot; activeModal = {};');
  c.updatePlantMeter(4101);
  assert.equal(meter.attributes['aria-hidden'], 'true', 'dialogs hide the meter');
  run('activeModal = null; state.zenMode = true;');
  c.updatePlantMeter(4102);
  assert.equal(meter.attributes['aria-hidden'], 'true', 'Zen hides the meter');
  run('state.zenMode = false; document.hidden = true;');
  c.updatePlantMeter(4103);
  assert.equal(meter.attributes['aria-hidden'], 'true', 'hidden pages hide the meter');
});

test('meter animation retargets current tweens and settles immediately for reduced motion and dialogs', () => {
  const { context: c, run, element } = controller();
  const tweens = [];
  c.gsap = { to: (target, vars) => tweens.push({ target, ...vars }) };
  const meter = element('plantHydration');
  meter.style.transform = 'translate(100px, 200px)';
  c.animatePlantMeter(true);
  c.animatePlantMeter(false);
  c.animatePlantMeter(true);
  assert.ok(tweens.every(tween => tween.overwrite === true));
  assert.equal(tweens.at(-2).autoAlpha, 1);
  assert.equal(tweens.at(-1).scale, 1);
  assert.equal(meter.style.transform, 'translate(100px, 200px)', 'animation leaves camera projection alone');
  run('interactionMotionMedia.matches = true;');
  c.animatePlantMeter(true);
  assert.equal(tweens.at(-2).duration, 0);
  assert.equal(tweens.at(-1).duration, 0);
  run('interactionMotionMedia.matches = false; activeModal = {};');
  c.animatePlantMeter(false);
  assert.equal(tweens.at(-2).autoAlpha, 0);
  assert.equal(tweens.at(-2).duration, 0);
  assert.equal(tweens.at(-1).duration, 0);
});

test('watering cursor follows plant hover, clears on exit and drag, and ignores touch hover', () => {
  const { context: c, run, element } = controller();
  run(`getInteractiveAtPointer = () => HOTSPOTS.find(spot => spot.id === 'plant'); setupSceneInput();`);
  const canvas = element('canvas3d');
  c.handlePointerMove(pointer()); c.flushPointerHover();
  assert.equal(canvas.classList.contains('watering-cursor'), true);
  assert.equal(element('hoverTooltip').classList.contains('visible'), false);
  canvas.listeners.pointerleave();
  assert.equal(canvas.classList.contains('watering-cursor'), false);
  c.handlePointerMove(pointer(1, { pointerType: 'touch' })); c.flushPointerHover();
  assert.equal(canvas.classList.contains('watering-cursor'), false);
  c.handlePointerMove(pointer()); c.flushPointerHover();
  c.handlePointerDown(pointer());
  c.handlePointerMove(pointer(1, { clientX: 120 }));
  assert.equal(canvas.classList.contains('watering-cursor'), false);
  assert.equal(run('state.hoveredInteractive'), null);
});

test('hydration meter stays inside narrow viewports and follows the rendered camera', () => {
  const { context: c, run, element } = controller();
  run(`threeCamera = new THREE.OrthographicCamera(-5,5,5,-5,0.1,100);
    threeCamera.position.z = 10; threeCamera.updateMatrixWorld(true);
    sceneViewport = { width: 320, height: 400 };
    objects.plant = new THREE.Object3D();
    plantMeterBounds.push(new THREE.Vector3(-5,-1,0), new THREE.Vector3(-4,1,0));`);
  c.positionPlantMeter();
  const meter = element('plantHydration');
  const position = () => [...meter.style.transform.matchAll(/(-?[\d.]+)px/g)].map(match => Math.round(Number(match[1])));
  assert.deepEqual(position(), [31, 162]);
  run('threeCamera.position.x = -4; threeCamera.updateMatrixWorld(true);');
  c.positionPlantMeter();
  assert.deepEqual(position(), [107, 162]);
});

test('a primary tap picks at release, while a drag, right click, or orphan release does not activate', () => {
  const { context: c, activations, picks } = controller();
  c.handlePointerDown(pointer());
  c.handlePointerUp(pointer(1, { clientX: 102 }));
  assert.equal(activations.length, 1);
  assert.equal(picks[0].clientX, 102);
  c.handlePointerDown(pointer());
  c.handlePointerMove(pointer(1, { clientX: 110 }));
  c.handlePointerUp(pointer(1, { clientX: 110 }));
  c.handlePointerDown(pointer(1, { button: 2 }));
  c.handlePointerUp(pointer(1, { button: 2 }));
  c.handlePointerUp(pointer());
  assert.equal(activations.length, 1);
});

test('a two-finger gesture cannot activate in either release order, even without movement', () => {
  for (const order of [[1, 2], [2, 1]]) {
    const { context: c, activations } = controller();
    c.handlePointerDown(pointer());
    c.handlePointerDown(pointer(2, { clientX: 200 }));
    for (const id of order) c.handlePointerUp(pointer(id));
    assert.equal(activations.length, 0);
    c.handlePointerDown(pointer());
    c.handlePointerUp(pointer());
    assert.equal(activations.length, 1, 'the next tap must work');
  }
});

test('cancelled pointers and lost capture end tracking without turning a pinch into a tap', () => {
  for (const event of ['pointercancel', 'lostpointercapture']) {
    const { context: c, activations, element, run } = controller();
    run('setupSceneInput()');
    c.handlePointerDown(pointer());
    c.handlePointerDown(pointer(2));
    element('canvas3d').listeners[event](pointer(2));
    c.handlePointerUp(pointer());
    assert.equal(activations.length, 0);
    c.handlePointerDown(pointer());
    element('canvas3d').listeners[event](pointer());
    c.handlePointerUp(pointer());
    assert.equal(activations.length, 0);
    c.handlePointerDown(pointer());
    c.handlePointerUp(pointer());
    assert.equal(activations.length, 1);
  }
});

test('Fall Asheep pauses room lofi, respects muted effects and restores the bed on wake', () => {
  const { context, run, element, windowListeners } = controller();
  const bed = element('hotspot-bed');
  bed.getClientRects = () => [{}];
  bed.closest = () => null;
  const dialog = element('zenOverlay');
  run('setupModalSectionMotion = () => {}; setupEventListeners();');
  const sound = context.sound;
  sound.ambientPlaying = sound.isMuted = true;
  const spot = run("HOTSPOTS.find(spot => spot.id === 'bed')");
  assert.equal(spot.label, 'Fall Asheep');
  spot.action(bed);
  assert.equal(dialog.open, true);
  assert.equal(sound.ambientPlaying, false);
  assert.deepEqual({ ...dialog.options }, { music: true, effects: false });
  windowListeners.keydown({ key: 'l' });
  assert.equal(run('state.lampOn'), true);
  dialog.wake();
  dialog.wake();
  assert.equal(dialog.stops, 1);
  assert.equal(dialog.open, false);
  assert.equal(sound.ambientPlaying, true);
  assert.equal(context.document.activeElement, bed);
  sound.ambientPlaying = false;
  spot.action(bed);
  dialog.listeners.cancel({ preventDefault() {} });
  assert.equal(dialog.open, false);
  assert.equal(sound.ambientPlaying, false);
});

test('Zen holds night against manual changes, then resumes the cycle on exit', () => {
  const { context: c, run, advance, element } = controller();
  run('dayNightCycleStart = 0');
  c.setTheme('day');
  c.toggleZenMode(true);
  advance(1000);
  c.updateDayNightCycle(1000);
  const cycleStart = run('dayNightCycleStart');
  for (const change of [() => c.setTheme('day'), () => c.setTheme('sunset'), () => c.cycleTheme()]) {
    change();
    assert.equal(run('state.theme'), 'night');
    assert.equal(element('app').attributes['data-theme'], 'night');
    assert.equal(run('themeTransition'), null);
    assert.equal(run('dayNightCycleStart'), cycleStart);
  }
  advance(2000);
  c.toggleZenMode(false);
  c.updateDayNightCycle(3000);
  c.updateDayNightCycle(203000);
  assert.equal(run('state.theme'), 'day');
  c.setTheme('sunset');
  assert.equal(run('state.theme'), 'sunset', 'manual lighting works after Zen');
});

test('overview fits phone, landscape, and desktop bounds and preserves zoom during resize', () => {
  const { context: c, element, run } = controller();
  let width, height;
  element('canvas3d').getBoundingClientRect = () => ({ left: 0, top: 0, right: width, width, height });
  element('sideNav').getBoundingClientRect = () => ({ left: 12 });
  c.document.querySelector = selector => ({ getBoundingClientRect: () => selector === '.bottom-dock'
    ? { top: height - 70 } : { top: 12, bottom: 206, right: width - 12 } });
  run(`threeCamera = new THREE.OrthographicCamera(); threeCamera.zoom = DEFAULT_CAM_ZOOM;
    splineApp = { _controls: { orbitControls: { minTheta: -0.25, maxTheta: 0.25 } } };`);
  for ([width, height] of [[320,568],[390,844],[568,320],[667,375],[844,390],[1024,600],[1440,1000]]) {
    c.syncResponsiveCameraZoom();
    const footprint = run('cameraZoomScale * OVERVIEW_FRAME_SIZE');
    assert.ok(footprint <= width - 32 + 1e-8);
    assert.ok(height / 2 - footprint / 2 >= 16 - 1e-8);
    assert.ok(height / 2 + footprint / 2 <= height - 86 + 1e-8);
    assert.ok(Math.abs(run('threeCamera.zoom / cameraZoomScale') - run('DEFAULT_CAM_ZOOM')) < 1e-8);
  }
  width = 844; height = 390; c.syncResponsiveCameraZoom();
  assert.ok(run('cameraZoomScale * OVERVIEW_FRAME_SIZE') > 200, 'landscape must not collapse to an 80px room');
  run(`threeCamera.zoom *= 1.2;
    currentCamAnim = { startZoom: threeCamera.zoom, targetZoom: CAMERA_PRESETS.desk.zoom * cameraZoomScale };
    zoomBounce = { startZoom: ZOOM_BOUNDS.min * 0.965 };`);
  width = 390; height = 844; c.syncResponsiveCameraZoom();
  assert.ok(Math.abs(run('threeCamera.zoom / cameraZoomScale') - run('DEFAULT_CAM_ZOOM * 1.2')) < 1e-8);
  assert.ok(Math.abs(run('currentCamAnim.targetZoom / cameraZoomScale') - 3.2) < 1e-8);
  assert.ok(Math.abs(run('zoomBounce.startZoom / ZOOM_BOUNDS.min') - 0.965) < 1e-8);
  assert.equal(run('splineApp._controls.orbitControls.minTheta'), -0.25);
  assert.equal(run('splineApp._controls.orbitControls.maxTheta'), 0.25);
  const zoom = run('threeCamera.zoom');
  height = 0; c.syncResponsiveCameraZoom();
  assert.equal(run('threeCamera.zoom'), zoom, 'a hidden canvas must not destroy zoom');
});

test('the ready intro updates its sky without updating or rendering the hidden room, then resumes on entry', () => {
  const { context: c, run, element, advance } = controller();
  element('app').dataset = { sceneState: 'ready' };
  let renders = 0, roomUpdates = 0, backgroundUpdates = 0, resumed = false;
  c.countRender = () => renders++;
  c.countRoomUpdate = () => roomUpdates++;
  c.countBackground = () => backgroundUpdates++;
  c.resume = () => { resumed = true; };
  run(`
    splineApp = { requestRender: countRender, play: resume };
    threeScene = { activePage: { bgColor: { setRGB: countBackground } } };
    dayNightCycleStart = 0;
    updateClockHands = updateObjectInteractions = updateHotspots = countRoomUpdate;
    chairSwivel = { update: countRoomUpdate };
    animateLoop(0);
  `);
  const initialSky = element('skyClouds').style.opacity;
  for (let now = 100; now <= 10000; now += 100) c.animateLoop(now);
  assert.notEqual(element('skyClouds').style.opacity, initialSky, 'the visible sky keeps cycling');
  assert.equal(renders, 0);
  assert.equal(roomUpdates, 0);
  assert.equal(backgroundUpdates, 0, 'hidden room materials must not be dirtied');
  advance(10000);
  run('enterRoom()');
  assert.equal(resumed, true);
  assert.equal(renders, 1, 'entry applies the current sky lighting to the room immediately');
  assert.equal(backgroundUpdates, 1);
  c.animateLoop(10100);
  assert.ok(roomUpdates > 0);
  assert.ok(renders > 1);
});

test('automatic lighting updates at 10Hz while manual fades keep every animation frame', () => {
  const { context: c, run, advance } = controller();
  run('let lightUpdates = 0; applyThemeLighting = () => lightUpdates++; dayNightCycleStart = 0;');
  for (let now = 0; now < 1000; now += 10) c.updateDayNightCycle(now);
  assert.equal(run('lightUpdates'), 10);
  advance(1000); c.setTheme('day');
  run('lightUpdates = 0;');
  for (let now = 1000; now <= 2000; now += 10) c.updateDayNightCycle(now);
  assert.equal(run('lightUpdates'), 101);
  assert.equal(run('themeTransition'), null);
  assert.equal(run('state.theme'), 'day');
  c.updateDayNightCycle(602000);
  assert.equal(run('state.theme'), 'day', 'the cycle catches up after a long gap');
});

test('hover events coalesce while release picks immediately and queued hover cannot survive leaving or dragging', () => {
  const { context: c, run, picks, element } = controller();
  run('getInteractiveAtPointer = event => { picks.push(event); return null; }; setupSceneInput();');
  for (let x = 0; x < 100; x++) c.handlePointerMove(pointer(1, { clientX: x }));
  assert.equal(picks.length, 0);
  c.flushPointerHover();
  assert.equal(picks.length, 1);
  assert.equal(picks[0].clientX, 99);
  c.flushPointerHover();
  assert.equal(picks.length, 1);
  c.handlePointerMove(pointer());
  element('canvas3d').listeners.pointerleave();
  c.flushPointerHover();
  assert.equal(picks.length, 1);
  c.handlePointerMove(pointer());
  c.handlePointerDown(pointer());
  c.handlePointerUp(pointer(1, { clientX: 102 }));
  assert.equal(picks.length, 2);
  assert.equal(picks[1].clientX, 102);
  c.flushPointerHover();
  assert.equal(picks.length, 2);
  c.handlePointerMove(pointer());
  run('activeModal = {};'); c.flushPointerHover();
  assert.equal(picks.length, 2);
});

test('stationary hotspots do no layout reads or position writes, but follow camera, object, and label changes', () => {
  const { context: c, run, element } = controller();
  let writes = 0, projections = 0;
  const pin = element('pin');
  pin.matches = () => false;
  pin.style = new Proxy({ setProperty() { writes++; } }, { set(target, key, value) { writes++; target[key] = value; return true; } });
  c.pin = pin;
  c.bubble = { get offsetWidth() { throw new Error('unexpected label measurement'); }, get offsetHeight() { throw new Error('unexpected label measurement'); } };
  c.countBubbleWrite = () => writes++;
  run(`threeCamera = new THREE.OrthographicCamera(-5,5,5,-5,0.1,100); threeCamera.position.z = 10;
    sceneViewport = { width: 500, height: 500 };
    objects.computer = new THREE.Object3D();
    HOTSPOTS.splice(0, HOTSPOTS.length, { id: 'test', objKey: 'computer', domElement: pin, bubble,
      worldMatrix: new THREE.Matrix4(), layoutDirty: true, bounds: [], offsetY: 0, revealOffsetY: 0,
      bubbleSize: { width: 100, height: 44 }, motion: { rise: 0 },
      revealTimeline: { play() {}, reverse() {} }, setBubbleX: countBubbleWrite, setBubbleY: countBubbleWrite });`);
  const object = run('objects.computer');
  const project = object.getWorldPosition.bind(object);
  object.getWorldPosition = point => { projections++; return project(point); };
  c.updateHotspots();
  const initialPosition = pin.style.transform;
  writes = projections = 0;
  for (let frame = 0; frame < 60; frame++) c.updateHotspots();
  assert.equal(writes, 0);
  assert.equal(projections, 0);
  run('HOTSPOTS[0].motion.rise = 0.5;'); c.updateHotspots(false);
  assert.equal(writes, 2, 'label reveal still updates between projections');
  run('threeCamera.position.x = 1;'); c.updateHotspots();
  assert.notEqual(pin.style.transform, initialPosition);
  const cameraPosition = pin.style.transform;
  object.position.x = 2; c.updateHotspots();
  assert.notEqual(pin.style.transform, cameraPosition);
  const beforeLabel = projections;
  run('HOTSPOTS[0].bubbleSize.width = 200; HOTSPOTS[0].layoutDirty = true;'); c.updateHotspots();
  assert.ok(projections > beforeLabel);
  run('activeModal = {};');
  writes = projections = 0;
  for (let frame = 0; frame < 60; frame++) c.updateHotspots();
  assert.equal(writes, 0);
  assert.equal(projections, 0);
  run('activeModal = null;'); c.updateHotspots();
  assert.ok(projections > 0, 'closing the dialog refreshes positions');
});

test('hotspot pointers follow their object when labels shift at viewport edges', () => {
  const { context: c, run, element } = controller();
  const pin = element('pin');
  const properties = {};
  pin.matches = () => false;
  pin.style.setProperty = (name, value) => { properties[name] = value; };
  c.pin = pin;
  run(`threeCamera = new THREE.OrthographicCamera(-5,5,5,-5,0.1,100); threeCamera.position.z = 10;
    sceneViewport = { width: 500, height: 500 };
    objects.computer = new THREE.Object3D();
    HOTSPOTS.splice(0, HOTSPOTS.length, { objKey: 'computer', domElement: pin,
      worldMatrix: new THREE.Matrix4(), layoutDirty: true, bounds: [], offsetY: 0, revealOffsetY: 0,
      bubbleSize: { width: 100, height: 44 }, motion: { rise: 1 },
      revealTimeline: { play() {}, reverse() {} }, setBubbleX() {}, setBubbleY() {} });`);
  for (const [screenX, expectedPointer] of [[250, 50], [30, 22], [470, 78], [5, 12], [495, 88]]) {
    run(`objects.computer.position.x = ${(screenX - 250) / 50};`);
    c.updateHotspots();
    assert.ok(Math.abs(parseFloat(properties['--pin-pointer-x']) - expectedPointer) < 1e-8);
    const spot = run('HOTSPOTS[0]');
    if (screenX >= 20 && screenX <= 480) {
      const tipX = spot.screenX + spot.bubbleX - spot.bubbleSize.width / 2 + expectedPointer;
      assert.ok(Math.abs(tipX - screenX) < 1e-8, 'pointer stays aligned with the object');
    }
  }
  run('objects.computer.position.x = 4.4; HOTSPOTS[0].bubbleSize.width = 200; HOTSPOTS[0].layoutDirty = true;');
  c.updateHotspots();
  assert.ok(Math.abs(parseFloat(properties['--pin-pointer-x']) - 178) < 1e-8, 'label resizing updates pointer');
  run('sceneViewport.width = 1000; hotspotsDirty = true;');
  c.updateHotspots();
  assert.ok(Math.abs(parseFloat(properties['--pin-pointer-x']) - 148) < 1e-8, 'viewport resizing updates pointer');
});

test('camera animations request every frame, including their final frame, independently of lighting', () => {
  const { context: c, run } = controller();
  run(`let renders = 0; splineApp = { requestRender() { renders++; } };
    threeCamera = new THREE.OrthographicCamera();
    currentCamAnim = { startPos: new THREE.Vector3(), targetPos: new THREE.Vector3(10,0,0),
      startQuat: new THREE.Quaternion(), targetQuat: new THREE.Quaternion(), startZoom: 1, targetZoom: 2,
      duration: 0.02, elapsed: 0 };
    lastTime = 0; updateDayNightCycle = updateClockHands = updateObjectInteractions = updateHotspots = updateRoomEffects = () => {};`);
  c.animateLoop(10); c.animateLoop(20); c.animateLoop(30);
  assert.equal(run('renders'), 2);
  assert.equal(run('threeCamera.zoom'), 2);
  assert.equal(run('currentCamAnim'), null);
});

test('chair camera transitions keep pins on the rendered room until Spline finalizes the next frame', () => {
  const { context: c, run, element } = controller();
  c.ResizeObserver = class { observe() {} };
  c.gsap = { matchMedia: () => ({ add() {} }) };
  run(`HOTSPOTS.length = 0; setupHotspots();
    threeCamera = new THREE.OrthographicCamera(-5,5,5,-5,0.1,100); threeCamera.position.z = 10;
    sceneViewport = { width: 500, height: 500 };
    splineApp = { requestRender() {} };
    lastTime = 0; updateDayNightCycle = updateClockHands = updateObjectInteractions = () => {};
    objects.chair = new THREE.Object3D(); objects.computer = new THREE.Object3D();
    objects.computer.position.set(1, 1, 0);
    HOTSPOTS.push(...['chair', 'computer'].map(objKey => ({ objKey, offsetY: 0, bounds: [],
      domElement: document.getElementById(objKey + '-pin'), worldMatrix: new THREE.Matrix4(),
      bubbleSize: { width: 100, height: 44 }, motion: { rise: 0 },
      revealTimeline: { play() {}, reverse() {} }, setBubbleX() {}, setBubbleY() {} })));
    for (const spot of HOTSPOTS) {
      spot.domElement.matches = () => false;
      spot.domElement.style.setProperty = () => {};
    }
    chairSwivel = { start() { return true; }, update() {} };
    sound.playWhoosh = () => {};
    originalActivateHotspot({ id: 'chair', cameraPreset: 'desk', action: spinChair });
    currentCamAnim.targetPos.set(0, -2, 10); currentCamAnim.targetQuat.identity(); currentCamAnim.targetZoom = 1;
    updateHotspots();`);
  const pins = [element('chair-pin'), element('computer-pin')];
  const initial = pins.map(pin => pin.style.transform);

  c.animateLoop(300);
  assert.deepEqual(pins.map(pin => pin.style.transform), initial,
    'an unrendered camera pose must not move any pin');

  // Spline applies its orbit controls before rendering, replacing the pending pose.
  run('threeCamera.position.y = -0.5; threeCamera.updateMatrixWorld(true);');
  element('canvas3d').listeners.rendered();
  assert.deepEqual(pins.map(pin => pin.style.transform), [
    'translate(250px, 225px) translate(-50%, -50%)',
    'translate(300px, 175px) translate(-50%, -50%)'
  ]);
  const rendered = pins.map(pin => pin.style.transform);
  c.animateLoop(1200);
  assert.deepEqual(pins.map(pin => pin.style.transform), rendered,
    'the final camera animation frame must also wait for the render');
  run('threeCamera.position.y = -1; threeCamera.updateMatrixWorld(true);');
  element('canvas3d').listeners.rendered();
  assert.equal(pins[0].style.transform, 'translate(250px, 200px) translate(-50%, -50%)');
});

test('repeated chair activations spin without restarting the active Desk camera', () => {
  const { run, picks } = controller();
  run(`let spins = 0;
    chairSwivel = { start() { spins++; return true; } };
    sound.playWhoosh = () => {};
    setCameraPreset = preset => { picks.push(preset); state.cameraPreset = preset; currentCamAnim = {}; };
    const chair = HOTSPOTS.find(spot => spot.id === 'chair');
    originalActivateHotspot(chair);
    originalActivateHotspot(chair);
    originalActivateHotspot(chair);`);
  assert.equal(run('spins'), 3, 'every activation still spins the chair');
  assert.deepEqual(picks, ['desk'], 'only the first activation should move the camera');
  run(`state.cameraPreset = 'bed'; originalActivateHotspot(chair);`);
  assert.deepEqual(picks, ['desk', 'desk'], 'returning from another view still focuses the desk');
});

test('desk object taps refocus after a completed transition and manual camera movement', () => {
  for (const id of ['projects', 'chair', 'about', 'funProjects']) {
    const { run } = controller();
    run(`
      threeCamera = new THREE.OrthographicCamera();
      const spot = { ...HOTSPOTS.find(spot => spot.id === '${id}'), action: () => true };
      originalActivateHotspot(spot);
      const firstTransition = currentCamAnim;
      originalActivateHotspot(spot);
    `);
    assert.equal(run('currentCamAnim === firstTransition'), true, `${id}: active transition is retained`);
    run(`
      threeCamera.position.copy(currentCamAnim.targetPos);
      threeCamera.quaternion.copy(currentCamAnim.targetQuat);
      threeCamera.zoom = currentCamAnim.targetZoom;
      currentCamAnim = null;
      threeCamera.position.x += 20;
      threeCamera.zoom *= 0.8;
      const movedPosition = threeCamera.position.clone();
      const movedZoom = threeCamera.zoom;
      originalActivateHotspot(spot);
    `);
    assert.equal(run('state.cameraPreset'), 'desk');
    assert.equal(run('currentCamAnim.startPos.equals(movedPosition)'), true, `${id}: refocus starts from the moved camera`);
    assert.equal(run('currentCamAnim.startZoom === movedZoom'), true);
    assert.equal(run('currentCamAnim.targetPos.equals(CAMERA_PRESETS.desk.pos)'), true);
    assert.equal(run('currentCamAnim.targetZoom === CAMERA_PRESETS.desk.zoom * cameraZoomScale'), true);
  }
});

test('overlapping touch targets choose the nearest circle but preserve revealed-label activation', () => {
  const { context: c, run, element } = controller();
  c.firstPin = element('first-pin');
  c.lastPin = element('last-pin');
  run(`sceneViewport = { left: 10, top: 20 };
    HOTSPOTS.splice(0, HOTSPOTS.length,
      { id: 'projects', screenX: 100, screenY: 100, domElement: firstPin },
      { id: 'about', screenX: 116, screenY: 101, domElement: lastPin });`);
  const topmost = run('HOTSPOTS[1]');
  const center = { clientX: 110, clientY: 120, target: { closest: () => null } };
  assert.equal(c.getPinHotspot(center, topmost).id, 'projects');
  assert.equal(c.getPinHotspot({ ...center, clientX: 126 }, topmost).id, 'about');
  assert.equal(c.getPinHotspot({ ...center, target: { closest: () => ({}) } }, topmost).id, 'about');
  c.firstPin.hidden = true;
  assert.equal(c.getPinHotspot(center, topmost).id, 'about');
});

test('controller parts resolve to the Creative Playground pin and open its dialog', () => {
  const { run } = controller();
  run(`
    threeScene = new THREE.Group();
    objects.controller = new THREE.Group();
    objects.controller.name = 'Gaming Controller';
    const controllerPart = new THREE.Mesh(new THREE.BoxGeometry());
    objects.controller.add(controllerPart);
    threeScene.add(objects.controller);
    const trigger = { id: 'hotspot-funProjects' };
    let openedDialog;
    openModal = (name, opener) => { openedDialog = { name, opener }; };
    setCameraPreset = () => {};
    const controllerSpot = findInteractiveParent(controllerPart);
    originalActivateHotspot(controllerSpot, trigger);
  `);
  assert.equal(run('controllerSpot.label'), 'Creative Playground');
  assert.notEqual(run('controllerSpot.pin'), false);
  assert.equal(run('openedDialog.name'), 'funProjects');
  assert.equal(run('openedDialog.opener === trigger'), true);
});

test('creative projects render in Creative Playground with their links', () => {
  const { context: c, element } = controller();
  c.renderContent();
  const funProjects = element('funProjectsGrid').innerHTML;
  assert.match(funProjects, /Timescape/);
  assert.match(funProjects, /Film, Motion & Video Editing/);
  assert.match(funProjects, /Video portfolio/);
  assert.match(funProjects, /Watch Sunbird in the Garden/);
  assert.match(funProjects, /href="https:\/\/github.com\/moulicule\/timescape-Moulik"/);
  assert.doesNotMatch(funProjects, /exhibition-notes\.pdf/);
  assert.doesNotMatch(element('projectsGrid').innerHTML, /Timescape|Film, Motion & Video Editing/);
});

test('both project grids show full descriptions, tags, and links without disclosures or duplicate previews', () => {
  const { context: c, element } = controller();
  c.renderContent();
  for (const [grid, projects] of [['projectsGrid', PORTFOLIO_DATA.projects], ['funProjectsGrid', PORTFOLIO_DATA.funProjects]]) {
    const articles = [...element(grid).innerHTML.matchAll(/<article\b[^>]*>([\s\S]*?)<\/article>/g)];
    assert.equal(articles.length, projects.length);
    projects.forEach((project, index) => {
      const article = articles[index][1];
      assert.doesNotMatch(article, /<details\b|<summary\b|\shidden(?:\s|=|>)|project-summary/);
      assert.ok(article.includes(`<p class="project-desc">${project.description}</p>`), 'full description is visible');
      assert.equal(article.split(project.description).length - 1, 1, 'description appears once');
      assert.ok(!article.includes(project.summary), 'short preview is not repeated');
      assert.ok(article.includes(`data-src="${project.image}"`));
      assert.doesNotMatch(article, /\ssrc="/, 'dialog markup keeps image requests deferred until opening');
      assert.ok(article.includes(`loading="${index === 0 ? 'eager' : 'lazy'}"`));
      assert.equal(article.includes('fetchpriority="high"'), index === 0, 'the first visible cover gets priority on opening');
      assert.ok(article.includes('decoding="async"'));
      assert.ok(existsSync(new URL(`../public${project.image}`, import.meta.url)), 'the delivery thumbnail exists');
      assert.ok(article.includes(project.badge));
      for (const tag of project.tags) assert.ok(article.includes(`<span class="project-tag">${tag}</span>`));
      for (const link of project.links) {
        if (link.action === 'close') {
          assert.match(article, /<button type="button" data-close class="btn-primary">/);
          assert.doesNotMatch(article, /target="_blank"|opens in a new tab|arrow-up-right/);
        } else {
          assert.ok(article.includes(`href="${link.url}"`), 'original link is preserved');
        }
        assert.ok(article.includes(`<span>${link.label}</span>`));
      }
    });
  }
});

test('optimized CAP, About, and Creative Playground images share low-priority preloads', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const preloads = [...html.matchAll(/<link\b(?=[^>]*\brel="preload")(?=[^>]*\bas="image")[^>]*>/g)];
  const cap = PORTFOLIO_DATA.projects.find(project => project.id === 'cap');
  const images = [cap.image, PORTFOLIO_DATA.developer.photo, ...PORTFOLIO_DATA.funProjects.map(project => project.image)];
  assert.equal(preloads.length, images.length, 'preload only the requested sections');
  for (const image of images) {
    const preload = preloads.find(([tag]) => tag.includes(`href="${image}"`));
    assert.ok(preload, `the preload and displayed image must reuse the same URL: ${image}`);
    assert.match(preload[0], /fetchpriority="low"/);
    assert.ok(preload[0].includes(`type="${image.endsWith('.svg') ? 'image/svg+xml' : 'image/webp'}"`));
    assert.ok(html.indexOf(preload[0]) < html.indexOf('</head>'));
  }
  for (const [image, budget] of [[cap.image, 12], [PORTFOLIO_DATA.developer.photo, 100], [PORTFOLIO_DATA.funProjects.find(project => project.id === 'timescape').image, 50], [PORTFOLIO_DATA.funProjects.find(project => project.id === 'this-portfolio').image, 20]]) {
    assert.ok(statSync(new URL(`../public${image}`, import.meta.url)).size < budget * 1024, `${image} must stay below ${budget} KiB`);
  }
  const { context: c, element } = controller();
  c.renderContent();
  assert.ok(html.includes(`class="intro-photo" src="${PORTFOLIO_DATA.developer.photo}"`), 'the introduction reuses the About photo');
  assert.ok(element('aboutContainer').innerHTML.includes(`data-src="${PORTFOLIO_DATA.developer.photo}"`));
  assert.match(element('aboutContainer').innerHTML, /class="profile-photo"[^>]*loading="eager"[^>]*fetchpriority="high"/);
});

test('opening a dialog loads only its own deferred images, once', () => {
  const { context: c, run, element } = controller();
  c.HTMLElement = class {};
  const images = new Map();
  for (const id of ['projectsModal', 'funProjectsModal', 'aboutModal']) {
    const image = { dataset: { src: `/${id}.webp` }, loads: 0,
      set src(value) { this.loadedSource = value; this.loads++; },
      removeAttribute() { delete this.dataset.src; } };
    images.set(id, image);
    const modal = element(id);
    const originalQuery = modal.querySelector;
    modal.querySelector = selector => selector === '.modal-nav' ? null : originalQuery(selector);
    modal.querySelectorAll = selector => selector === 'img[data-src]' && image.dataset.src ? [image] : [];
  }
  element('app').children = [];
  run('closeAllModals = () => { activeModal = null; };');
  c.openModal('projects');
  assert.equal(images.get('projectsModal').loads, 1);
  assert.equal(images.get('funProjectsModal').loads, 0);
  assert.equal(images.get('aboutModal').loads, 0);
  c.openModal('about');
  assert.equal(images.get('aboutModal').loads, 1);
  c.openModal('projects');
  assert.equal(images.get('projectsModal').loads, 1, 'reopening reuses the loaded image');
});

test('modal keyboard loop includes disclosure summaries and skips collapsed or disabled descendants', () => {
  const { context, run } = controller();
  const focusable = (id, extra = {}) => ({
    id, tabIndex: 0, disabled: false, getClientRects: () => [{}], closest: () => null,
    focus() { context.document.activeElement = this; }, ...extra
  });
  const first = focusable('first');
  const summary = focusable('summary');
  let open = false;
  const details = { querySelector: () => summary };
  const closedAncestor = selector => selector === 'details:not([open])' && !open ? details : null;
  summary.closest = closedAncestor;
  const hiddenLink = focusable('details-link', { closest: closedAncestor });
  const disabled = focusable('disabled', { disabled: true });
  const offscreen = focusable('hidden', { getClientRects: () => [] });
  context.testDialog = { querySelectorAll(selector) {
    assert.ok(selector.includes('summary'));
    return [first, summary, hiddenLink, disabled, offscreen];
  }};
  run('activeModal = { querySelector: () => testDialog };');
  let prevented = 0;
  context.key = { shiftKey: false, preventDefault() { prevented++; } };
  context.document.activeElement = first;
  run('trapModalFocus(key)');
  assert.equal(prevented, 0, 'Tab from first proceeds naturally toward summary');
  context.document.activeElement = summary;
  run('trapModalFocus(key)');
  assert.equal(context.document.activeElement, first, 'closed summary is the last reachable control');
  open = true;
  context.document.activeElement = summary;
  run('trapModalFocus(key)');
  assert.equal(context.document.activeElement, summary, 'open content participates in natural tab order');
  context.document.activeElement = hiddenLink;
  run('trapModalFocus(key)');
  assert.equal(context.document.activeElement, first);
  context.key.shiftKey = true;
  run('trapModalFocus(key)');
  assert.equal(context.document.activeElement, hiddenLink, 'Shift+Tab wraps to expanded content');
});

test('sky blends preserve Spline RGB and alpha without repeated parsing or warnings', async t => {
  // The installed browser runtime's Color4 import needs a window during module setup.
  globalThis.window = {};
  let SplineColor;
  try {
    ({ i: SplineColor } = await import('../node_modules/@splinetool/runtime/build/runtime-chunk-KMKMRLPZ.js'));
  } finally {
    delete globalThis.window;
  }
  const warn = t.mock.method(console, 'warn', () => {});
  const { context: c, run, element } = controller();
  c.runtimeBackground = new SplineColor();
  run(`
    const skyBackgrounds = [];
    threeScene = { activePage: { bgColor: runtimeBackground } };
    splineApp = {
      setBackgroundColor(color) { skyBackgrounds.push(color); runtimeBackground.setStyle(color); },
      requestRender() {}
    };
    setupLightingAndTheme();
    objects.sunLight = { color: new THREE.Color(), intensity: 0 };
    objects.skyLight = { color: new THREE.Color(), intensity: 0 };
    objects.lampLight1 = { intensity: 0 };
    objects.lampLight2 = { intensity: 0 };
    applyThemeLighting(THEMES.sunset, THEMES.night, 0.5);
  `);
  assert.equal(element('skyClouds').style.opacity, 0.425);
  assert.equal(element('skyStars').style.opacity, 0.575);
  assert.equal(element('skyClouds').style.color,
    run('THEMES.sunset.cloudColor.clone().lerp(THEMES.night.cloudColor, 0.5).getStyle()'));
  assert.equal(element('app').style.background,
    run('THEMES.sunset.bg.clone().lerp(THEMES.night.bg, 0.5).getStyle()'));
  assert.equal(run('skyBackgrounds.length'), 1);
  assert.equal(run('skyBackgrounds[0]'), 'transparent');
  assert.equal(c.runtimeBackground.a, 0);
  assert.equal(c.runtimeBackground.getStyle(), element('app').style.background);
  assert.equal(c.runtimeBackground.r, run('runtimeBackgroundColor.r'));
  assert.ok(Math.abs(run('objects.lampLight1.intensity') - 1.45) < 1e-12);
  run('state.lampOn = false; applyThemeLighting(THEMES.night);');
  assert.equal(run('objects.lampLight1.intensity'), 0);
  assert.equal(element('skyStars').style.opacity, 1, 'lamp toggle does not dim the sky');
  for (const blend of [0, 0.2, 0.8, 1, 0.3]) {
    run(`applyThemeLighting(THEMES.day, THEMES.sunset, ${blend});`);
    assert.equal(c.runtimeBackground.a, 0);
    assert.equal(c.runtimeBackground.getStyle(), element('app').style.background);
  }
  assert.equal(run('skyBackgrounds.length'), 1, 'blending never reparses a background string');
  assert.equal(warn.mock.callCount(), 0);
});

test('interrupting a theme fade captures the visible sky and continues without a jump', () => {
  const { context: c, run, advance, element } = controller();
  run('applyThemeLighting(THEMES.sunset); dayNightCycleStart = 0;');
  c.setTheme('night');
  advance(400); c.updateDayNightCycle(400);
  const visible = {
    bg: element('app').style.background,
    color: element('skyClouds').style.color,
    shadow: element('cloudShadow').getAttribute('stop-color'),
    clouds: element('skyClouds').style.opacity,
    stars: element('skyStars').style.opacity
  };
  c.setTheme('day');
  c.updateDayNightCycle(400);
  assert.equal(element('app').style.background, visible.bg);
  assert.equal(element('skyClouds').style.color, visible.color);
  assert.equal(element('cloudShadow').getAttribute('stop-color'), visible.shadow);
  assert.equal(element('skyClouds').style.opacity, visible.clouds);
  assert.equal(element('skyStars').style.opacity, visible.stars);
  advance(900); c.updateDayNightCycle(900);
  assert.equal(element('skyClouds').style.opacity, (visible.clouds + 1) / 2);
  assert.equal(element('skyStars').style.opacity, visible.stars / 2);
  advance(1400); c.updateDayNightCycle(1400);
  assert.equal(element('skyClouds').style.opacity, 1);
  assert.equal(element('skyStars').style.opacity, 0);
  assert.equal(run('themeTransition'), null);
});

test('decorative motion follows page visibility, including an initially hidden page', () => {
  const { context: c, run, element, documentListeners } = controller();
  c.document.hidden = true;
  run('setupModalSectionMotion = () => {}; setupEventListeners();');
  const sky = element('skyAtmosphere');
  assert.ok(sky.classList.contains('is-paused'));
  c.document.hidden = false;
  documentListeners.visibilitychange.forEach(listener => listener());
  assert.equal(sky.classList.contains('is-paused'), false);
  c.document.hidden = true;
  documentListeners.visibilitychange.forEach(listener => listener());
  assert.ok(sky.classList.contains('is-paused'));
});

test('cloud particle shadows blend with each lighting phase', () => {
  const { run, element } = controller();
  const fills = new Set();
  for (const [from, to] of [['night', 'day'], ['day', 'sunset'], ['sunset', 'night']]) {
    for (const blend of [0, 0.5, 1]) {
      run(`applyThemeLighting(THEMES.${from}, THEMES.${to}, ${blend});`);
      const fill = element('cloudShadow').getAttribute('stop-color');
      assert.equal(fill, run(`THEMES.${from}.cloudShadowColor.clone().lerp(THEMES.${to}.cloudShadowColor, ${blend}).getStyle()`));
      fills.add(fill);
    }
  }
  assert.equal(fills.size, 6, 'three distinct shadow colors and their intermediate blends');
});


test('slider input fades atmosphere from the visible colours and retargets without a flash', () => {
  const { context: c, run, element, advance } = controller();
  run('setupModalSectionMotion = () => {}; setupEventListeners();');
  c.setTimeOfDay(100);
  const night = element('app').style.background;
  element('lightingSlider').value = '0';
  element('lightingSlider').listeners.input();
  assert.equal(element('app').style.background, night);
  assert.equal(element('lightingSlider').value, '0');
  advance(200);
  c.updateDayNightCycle(200);
  const midway = element('app').style.background;
  assert.notEqual(midway, night);
  assert.notEqual(midway, run('THEMES.day.bg.getStyle()'));
  const clouds = run('cycleCloudColor.getStyle()');
  element('lightingSlider').value = '50';
  element('lightingSlider').listeners.input();
  assert.equal(element('app').style.background, midway);
  assert.equal(run('cycleCloudColor.getStyle()'), clouds);
  advance(600);
  c.updateDayNightCycle(600);
  assert.equal(element('app').style.background, run('THEMES.sunset.bg.getStyle()'));
  assert.equal(run('themeTransition'), null);
  c.updateDayNightCycle(700);
  assert.equal(run('themeTransition'), null);
  run('interactionMotionMedia.matches = true;');
  element('lightingSlider').value = '100';
  element('lightingSlider').listeners.input();
  assert.equal(element('app').style.background, night);
  assert.equal(run('themeTransition'), null);
});
