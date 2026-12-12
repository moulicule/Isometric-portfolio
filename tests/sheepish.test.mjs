import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

// Drive the real session on a deterministic clock, capturing poses before drawing.
const source = readFileSync(new URL('../src/sheepish.js', import.meta.url), 'utf8')
  .replace(/^import .*;$/gm, '').replace('export function', 'function');

function session(reduced = false, localStorage = { getItem: () => '1' }) {
  const elements = new Map();
  function element(selector) {
    if (!elements.has(selector)) elements.set(selector, Object.assign(new EventTarget(), {
      textContent: '', querySelector: element, focus() {}, setAttribute() {}
    }));
    return elements.get(selector);
  }
  const document = new EventTarget();
  const motion = Object.assign(new EventTarget(), { matches: reduced });
  let frame, interval, now = 100, pose;
  const cues = [];
  const audio = { cue: name => cues.push(name), setMusic() {}, setEffects() {} };
  const create = runInNewContext(source + '\ncreateSheepish', {
    document, localStorage, markup: '', matchMedia: () => motion,
    createInk: () => p => { pose = p; }, createSheepAudio: () => audio,
    setInterval(fn, period) { interval = { fn, period, next: now + period }; return interval; },
    clearInterval(handle) { if (handle === interval) interval = null; },
    requestAnimationFrame(fn) { frame = fn; return fn; },
    cancelAnimationFrame(fn) { if (fn === frame) frame = null; }
  });
  const game = create(element('root'), () => game.stop(), { resume() {} });
  const start = () => game.start({ music: false, effects: true });
  start();
  return {
    start, cues, element,
    click(selector = '#play') { element(selector).dispatchEvent(new Event('click')); },
    score: () => element('#score').textContent,
    running: () => !!frame,
    hide(hidden) {
      document.hidden = hidden;
      document.dispatchEvent(new Event('visibilitychange'));
    },
    tick(ms) {
      frame?.(now);
      for (let i = 0; i < ms; i += 50) {
        now += 50;
        frame?.(now);
        if (interval && now >= interval.next) {
          interval.next += interval.period;
          interval.fn();
        }
      }
      return pose;
    }
  };
}

test('one landing per jump, even with rapid taps, hidden tabs and mode changes', () => {
  const game = session();
  game.tick(300);
  game.click();
  game.tick(400);
  game.click();
  game.hide(true);
  assert.equal(game.running(), false);
  game.tick(3000);
  assert.equal(game.score(), '0 sheep');
  game.hide(false);
  game.tick(1100);
  assert.equal(game.score(), '1 sheep');
  assert.deepEqual(game.cues, ['spring', 'land']);
  game.click('#sheep-auto');
  assert.equal(game.score(), '1 sheep');
  game.tick(9000);
  game.click('#sheep-auto');
  assert.equal(game.score(), '2 sheep');
  game.tick(2000);
  assert.equal(game.score(), '3 sheep');
  game.click('#wake');
  assert.equal(game.running(), false);
  game.start();
  assert.equal(game.score(), '0 sheep');
});

test('auto brings a grazing sheep back, keeps special sheep and stops on a tap', () => {
  const game = session();
  assert.ok(game.tick(2600).graze > 0);
  game.click('#sheep-auto');
  const sheep = game.tick(15000);
  assert.equal(sheep.kind, 'cap');
  assert.equal(game.score(), '3 sheep');
  assert.ok(!game.cues.includes('bonk'));
  game.click();
  assert.ok(game.tick(2500).graze > 0);
  assert.equal(game.score(), '3 sheep');
});

test('reduced motion auto counts without animation and pauses when hidden or closed', () => {
  const game = session(true);
  game.click('#sheep-auto');
  assert.equal(game.running(), false);
  game.tick(5000);
  assert.equal(game.score(), '1 sheep');
  game.hide(true);
  game.tick(10000);
  assert.equal(game.score(), '1 sheep');
  game.hide(false);
  game.tick(5000);
  assert.equal(game.score(), '2 sheep');
  game.click('#wake');
  game.tick(5000);
  assert.equal(game.score(), '2 sheep');
});

test('a late sheep stays dazed through the peel and rebound, then retries', () => {
  const game = session();
  game.tick(1500);
  game.click();
  assert.equal(game.tick(500).mood, 'bump');
  assert.equal(game.tick(650).mood, 'dazed');
  assert.equal(game.tick(850).mood, 'dazed');
  assert.equal(game.tick(150).back, true);
  assert.deepEqual(game.cues, ['bonk']);
  assert.equal(game.score(), '0 sheep');
});

test('the first tap brings a grazing sheep back, the second starts the jump', () => {
  const game = session();
  assert.ok(game.tick(2600).graze > 0);
  game.click();
  game.tick(600);
  assert.equal(game.score(), '0 sheep');
  game.click();
  game.tick(1500);
  assert.equal(game.score(), '1 sheep');
});

test('the tuft bends in stages, settles and stays still through the last chews', () => {
  const game = session();
  const contact = game.tick(2400);
  assert.ok(contact.leftBend > contact.rightBend && contact.rightBend > contact.middleBend);
  const bite = game.tick(550);
  assert.equal(bite.sprig, 1);
  const firstChew = game.tick(350);
  const secondChew = game.tick(500);
  assert.ok(firstChew.sprig < bite.sprig && firstChew.sprig > secondChew.sprig);
  assert.ok(secondChew.sprig > 0);
  for (const bend of [secondChew.leftBend, secondChew.middleBend, secondChew.rightBend]) {
    assert.ok(Math.abs(bend) < 1e-6);
  }
  assert.equal(game.tick(400).sprig, 0);
});

test('reduced motion counts immediately with no animation loop', () => {
  const game = session(true);
  game.click();
  assert.equal(game.score(), '1 sheep');
  assert.equal(game.running(), false);
  assert.deepEqual(game.cues, ['land']);
});

test('the first sheep waits for a guided jump, then the guide is optional across visits', () => {
  const flags = new Map();
  const storage = { getItem: key => flags.get(key), setItem: (key, value) => flags.set(key, value) };
  const game = session(false, storage);
  assert.equal(game.tick(12000).guide, true);
  assert.equal(game.element('#score').hidden, true);
  assert.deepEqual(game.cues, []);
  game.click();
  game.click();
  game.tick(1500);
  assert.equal(game.score(), '1 sheep');
  assert.equal(game.element('#score').hidden, false);
  game.click('#sheep-help');
  assert.equal(game.tick(5000).guide, true);
  game.click();
  game.tick(1500);
  assert.equal(game.score(), '2 sheep');
  game.click('#wake');
  const next = session(false, storage);
  assert.equal(next.element('#sheep-guide').hidden, true);
  assert.equal(next.score(), '0 sheep');
});

test('tutorial works with reduced motion and blocked storage, and can be skipped', () => {
  const blocked = () => { throw new Error('Storage unavailable'); };
  const game = session(true, { getItem: blocked, setItem: blocked });
  assert.equal(game.tick(0).guide, true);
  game.click();
  assert.equal(game.score(), '1 sheep');
  assert.equal(game.running(), false);
  game.click('#wake');
  game.start();
  assert.equal(game.element('#sheep-guide').hidden, true);
  game.click('#sheep-help');
  game.click('#sheep-help');
  assert.equal(game.element('#sheep-guide').hidden, true);
  assert.equal(game.score(), '0 sheep');
});
