import { createInk } from './sheep-ink.js';
import { createSheepAudio } from './sheep-audio.js';
import markup from './sheepish.html?raw';

const specials = ['cap','cool','long','shortcut'];
const autoJumpAt = 2.24;
const jumpDuration = 2.55;
const clamp = n => Math.min(1, Math.max(0,n));
const smooth = n => clamp(n)**2*(3-2*clamp(n));
const mix = (from,to,t) => from+(to-from)*t;
const stride = t => Math.sin(t * 12);

const ramp = (t,a,b) => smooth((t-a)/(b-a));
const pulse = (t,a,b) => Math.sin(Math.PI * clamp((t-a)/(b-a)));
const retreatAt = { early:1.56, late:2.08 };
const guideKey = 'sheepish.guideSeen';

// A long, forgiving runway near the fence, then a short overrun before grazing.
function approach(t) {
  if (t < 1.4) return mix(-78,110,t/1.4);
  // Ease to a halt over the grass, clear of the post.
  const x = mix(110,178,(Math.min(t,2.65)-1.4)/1.6);
  return mix(x,167,ramp(t,2.65,3));
}

function latePose(p,t) {
  // Nose hits on the bonk. The rump falls first and pulls the cheek loose.
  const contact = ramp(t,.13,.24);
  const kick = pulse(t,.13,.48);
  const slip = ramp(t,.51,.98);
  const release = ramp(t,.87,1.11);
  const up = ramp(t,1.53,1.85);
  const spread = slip-up;
  const pinned = contact-release;
  p.x = mix(p.x,182,ramp(t,0,.13)) + 20*contact - 45*slip - 6*release;
  p.impact = pinned;
  p.kick = kick;
  p.spread = spread;
  p.rock = 6 * Math.sin((t-.13)*35) * pulse(t,.13,.46);
  p.flash = pulse(t,.13,.43);
  p.air = 9*pulse(t,1.66,1.92);
  p.tilt = .27*kick - .23*(ramp(t,.42,.79)-slip);
  p.sx = 1-.26*pinned+.31*spread;
  p.sy = 1+.14*pinned-.62*spread-.1*pulse(t,1.42,1.59)
    +.08*pulse(t,1.65,1.84)-.075*pulse(t,1.86,2.04);
  p.behind = true;
  // Head position is independent of fleece compression.
  const height = p.long ? 118 : 63;
  const stuckY = mix(height,49,contact) - 19*ramp(t,.52,1);
  p.headX = mix(mix(47,234+p.rock-p.x,contact),55,release) - 26*up;
  p.headY = -mix(mix(stuckY,23,release),height,up) - 6*pulse(t,1.05,1.23);
  p.headTilt = -.15*kick+.34*slip-.39*release+.05*up;
  p.ear = -.7*kick+.5*slip-.5*release+.45*pulse(t,1.15,1.34);
  p.blink = pulse(t,1.32,1.46);
  // Stay dazed through the rebound. The smile returns on the trot back.
  if (t>=.13) p.mood = t<1.02 ? 'bump' : 'dazed';
}

function grazingPose(p,time,amount = 1) {
  const t = time % 2.85;
  const reach = (ramp(t,.08,.73)-ramp(t,1.15,1.7))*amount;
  const bite = pulse(t,.72,.9) + pulse(t,.97,1.16);
  const chew = pulse(t,1.28,1.54)+pulse(t,1.62,1.9)+pulse(t,2,2.28);
  const bend = reach * (1-.09*bite);
  p.graze = bend;
  p.chew = (bite+chew)*amount;
  // The muzzle parts the tuft. Each blade springs past upright as it is released.
  function press(delay) {
    const u = t-delay;
    return (ramp(u,.5,.75) - ramp(u,1.14,1.48)
      - .16*pulse(u,1.48,1.68) + .05*pulse(u,1.68,1.88) - .16*bite)*amount;
  }
  p.leftBend = press(0);
  p.middleBend = press(.09);
  p.rightBend = press(.04);
  if (t >= 1.1) {
    const eaten = .32*ramp(t,1.39,1.54) + .36*ramp(t,1.67,1.85) + .32*ramp(t,2.05,2.23);
    p.sprig = (1-eaten)*amount;
    p.lift = 1-(1-ramp(t,1.1,1.43))*amount;
  }
  p.ear = (.5*pulse(t,.36,.63)-.65*pulse(t,1.86,2.04)+.23*pulse(t,2.04,2.2))*amount;
  p.tilt = .19*bend;
  p.headX = 47+3*bend;
  p.headY = -(p.long ? 118 : 63) + (p.long ? 88 : 33)*bend - p.chew*1.8;
  p.headTilt = .94*bend + .05*p.chew;
}

export function createSheepish(root, onWake, audioContext) {
  root.innerHTML = markup;
  const $ = selector => root.querySelector(selector);
  const draw = createInk($('canvas'));
  const play = $('#play'), autoButton = $('#sheep-auto');
  const score = $('#score');
  const guide = $('#sheep-guide'), help = $('#sheep-help');
  let learned = false;
  try { learned = localStorage.getItem(guideKey) === '1'; } catch { /* Storage may be disabled. */ }
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let playing = false, auto = false, count = 0, autoTimer;
  let kind, phase, elapsed, startX, grazeTime, clock = 0, last = 0, frame;
  let nextRare = 3;
  let specialIndex = 0;
  let landed = false;

  const musicButton = $('#music'), effectsButton = $('#effects');
  let soundtrack;
  let musicOn = false, effectsOn = false, soundChosen = false;

  function setSound(music, effects) {
    soundChosen = true;
    if ((music || effects) && !soundtrack) {
      if (!audioContext && !window.AudioContext) return;
      audioContext ??= new AudioContext();
      soundtrack = createSheepAudio(audioContext);
    }
    musicOn = music;
    effectsOn = effects;
    musicButton.setAttribute('aria-pressed',String(music));
    effectsButton.setAttribute('aria-pressed',String(effects));
    syncSound();
  }

  function syncSound() {
    if (!soundtrack) return;
    const active = playing && !document.hidden;
    if (active && (musicOn || effectsOn)) audioContext.resume();
    soundtrack.setMusic(active && musicOn);
    soundtrack.setEffects(active && effectsOn);
  }

  function effect(name) {
    if (effectsOn && playing && !document.hidden) soundtrack.cue(name);
  }

  function phaseStart(next) {
    phase = next;
    elapsed = 0;
  }

  function begin(reset = false) {
    if (count === nextRare) {
      kind = specials[specialIndex++ % specials.length];
      nextRare += 3 + Math.floor(Math.random()*4);
    } else kind = 'plain';
    landed = false;
    phaseStart('trot');
    if (reset) elapsed = 1.3;
  }

  function launch(action) {
    startX = approach(elapsed);
    phaseStart(action);
  }

  function setGuide(visible) {
    guide.hidden = !visible;
    score.hidden = visible;
    help.setAttribute('aria-pressed', String(visible));
    play.setAttribute('aria-label', visible ? guide.textContent.trim() :
      auto ? 'Switch to manual play' : 'Help the sheep jump');
    if (visible) {
      // Hold the real sheep inside the jump window until the visitor tries it.
      elapsed = 2;
    }
  }

  function finishGuide() {
    learned = true;
    try { localStorage.setItem(guideKey, '1'); } catch { /* Remember for this page only. */ }
    setGuide(false);
  }

  function endGrazing() {
    grazeTime = elapsed;
    phaseStart('return');
  }

  function instantJump() {
    land();
    begin();
    elapsed = 2;
  }

  function tap() {
    if (!playing || document.hidden) return;
    if (!soundChosen) setSound(true,true);
    if (auto) {
      setAuto(false);
      return;
    }
    if (!guide.hidden) finishGuide();
    if (phase === 'graze') {
      endGrazing();
    } else if (phase === 'trot') {
      if (motion.matches) instantJump();
      else launch(elapsed < 1.4 ? 'early' : elapsed > 2.65 ? 'late' : 'jump');
    }
    paint();
  }

  function updateScore() {
    score.textContent = `${count} sheep`;
  }

  function land() {
    if (landed) return;
    landed = true;
    effect('land');
    count++;
    updateScore();
  }

  function advance(previous) {
    // Trigger on crossing a pose boundary even if a slow frame skips past it.
    const crosses = time => previous < time && elapsed >= time;
    if (phase === 'jump' && crosses(.24)) effect(kind === 'shortcut' ? 'step' : 'spring');
    if (phase === 'jump' && kind === 'shortcut' && crosses(.71)) effect('step');
    if ((phase === 'late' && crosses(.13)) || (phase === 'early' && crosses(.68))) effect('bonk');
    if (phase === 'trot') {
      if (auto && elapsed >= autoJumpAt) launch('jump');
      else if (elapsed >= 3) phaseStart('graze');
      return;
    }
    if (phase === 'jump' && elapsed >= 1.32) land();
    if (phase === 'return') {
      if (elapsed >= .52) {
        phaseStart('trot');
        elapsed = 1.42;
      }
      return;
    }
    if (phase === 'graze') return;
    if (elapsed >= (phase === 'jump' ? jumpDuration : retreatAt[phase]+.72)) {
      if (phase === 'jump') begin();
      else phaseStart('trot');
    }
  }

  function pose() {
    const t = elapsed;
    const p = { x:startX, kind, long:kind==='long' };
    if (phase === 'trot') {
      p.x = approach(t);
      p.stride = stride(t);
      p.tilt = p.stride*.055;
    } else if (phase === 'return') {
      grazingPose(p,grazeTime,1-ramp(t,0,.22));
      p.x = mix(approach(3),111,ramp(t,.13,.52));
      p.air = 12*pulse(t,.13,.52);
      p.tuck = p.air/18;
    } else if (phase === 'graze') {
      p.x = approach(3);
      grazingPose(p,t);
    } else if (phase === 'jump') {
      const flight = clamp((t-.24)/1.08);
      const settle = clamp((t-1.32)/.38);
      const lift = 4*flight*(1-flight);
      const exit = clamp((t-1.87)/.68);
      p.x = mix(startX,411,flight)+exit*178;
      if (kind === 'shortcut') {
        // Step towards the viewer, skirt the near end post and glance back.
        p.depth = lift * 27;
        p.trail = flight;
        p.stride = stride(t)*(1-settle+exit);
        if (settle > .1 && !exit) p.mood = 'look';
      } else {
        const squat = Math.sin(Math.PI*clamp(t/.24))*.23;
        const spring = .14*Math.sin(settle*2*Math.PI)*(1-settle);
        p.sy = 1-squat-spring;
        p.sx = 1+squat*.72+spring*.6;
        p.crouch = squat>.08;
        p.air = lift*(p.long ? 55 : 97);
        p.tilt = (flight-.5)*lift*.79;
        p.tuck = p.long ? 0 : lift;
        p.stride = p.long ? Math.sin(flight*Math.PI)*1.09 : 0;
        if (exit) p.stride = stride(t);
      }
      if (landed && t < 2.12) p.reward = (t-1.32)/.8;
    } else if (phase === 'early') {
      const f = clamp(t/.68);
      p.x = mix(startX,169,f);
      p.air = 4*f*(1-f)*47;
      p.tuck = Math.sin(Math.PI*f);
      p.sy = 1-.19*Math.sin(Math.PI*clamp((t-.68)/.25));
      if (t>.68) p.mood = 'shy';
      p.tilt = .12*smooth((t-.68)/.28);
    } else if (phase === 'late') {
      latePose(p,t);
    }
    if (t > retreatAt[phase]) {
      const retreat = clamp((t-retreatAt[phase])/.72);
      p.x = mix(p.x,-110,retreat*retreat*(2-retreat));
      p.headX = p.headY = p.headTilt = undefined;
      p.back = true;
      p.stride = stride(t);
      p.graze = 0;
      p.mood = '';
    }
    return p;
  }

  function paint() {
    const current = pose();
    if (!guide.hidden) {
      current.guide = true;
      current.stride = current.tilt = 0;
    }
    draw(current,clock);
  }

  function update(now) {
    const delta = last ? Math.min(.08,(now-last)/1000) : 0;
    last = now;
    clock += delta;
    if (guide.hidden) {
      const previous = elapsed;
      elapsed += delta;
      advance(previous);
    }
    paint();
    frame = requestAnimationFrame(update);
  }

  function sync() {
    cancelAnimationFrame(frame);
    clearInterval(autoTimer);
    last = 0;
    if (!playing || document.hidden) return;
    if (motion.matches) {
      if (phase === 'jump') {
        if (!landed) land();
        begin();
      } else phaseStart('trot');
      elapsed = 2;
      paint();
      if (auto) {
        // Keep the normal cadence without animating the crossing.
        autoTimer = setInterval(() => {
          instantJump();
          paint();
        }, (autoJumpAt + jumpDuration) * 1000);
      }
    } else {
      paint();
      frame = requestAnimationFrame(update);
    }
  }

  function setAuto(on, guided = false) {
    auto = on;
    autoButton.setAttribute('aria-pressed', String(on));
    if (auto && phase === 'graze') endGrazing();
    setGuide(guided);
    sync();
    play.focus({ preventScroll:true });
  }

  play.addEventListener('click',tap);
  autoButton.addEventListener('click',()=>{
    if (!soundChosen) setSound(true,true);
    setAuto(!auto);
  });
  help.addEventListener('click',()=>{
    if (guide.hidden) {
      begin(true);
      setAuto(false, true);
    } else {
      finishGuide();
      play.focus({ preventScroll:true });
    }
  });
  musicButton.addEventListener('click',()=>setSound(!musicOn,effectsOn));
  effectsButton.addEventListener('click',()=>setSound(musicOn,!effectsOn));
  $('#wake').addEventListener('click',onWake);
  root.addEventListener('keydown',event => {
    if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.repeat && (event.key === ' ' || event.key === 'Enter')) event.preventDefault();
    if (event.code === 'Space' && event.target === play) {
      event.preventDefault();
      if (!event.repeat) tap();
    }
  });

  function visibilityChanged() {
    sync();
    syncSound();
  }

  function start({ autoMode = false, music, effects } = {}) {
    if (playing) return;
    playing = true;
    count = specialIndex = clock = 0;
    nextRare = 3;
    if (music !== undefined) setSound(music,effects);
    else syncSound();
    updateScore();
    begin(true);
    setAuto(autoMode, !autoMode && !learned);
    document.addEventListener('visibilitychange',visibilityChanged);
    motion.addEventListener('change',sync);
  }

  function stop() {
    playing = false;
    document.removeEventListener('visibilitychange',visibilityChanged);
    motion.removeEventListener('change',sync);
    sync();
    syncSound();
  }

  return { start, stop };
}
