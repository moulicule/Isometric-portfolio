// A lilting 6/8 tune. Each bar pairs three accompaniment notes with a melody
// written as [eighth-note offset, MIDI pitch]. Leave room for the sheep.
const eighth = .39;
const bars = [
  [[50,57,66], [[0,78],[2,76],[3,74]]],
  [[47,54,62], [[1,69],[3,71]]],
  [[43,50,59], [[0,74],[2,71],[4,69]]],
  [[45,52,61], [[0,76]]],
  [[50,57,66], [[0,78],[2,81],[3,78]]],
  [[42,49,57], [[0,76],[3,73]]],
  [[43,50,59], [[0,71],[2,74],[4,76]]],
  [[45,52,62], [[0,69]]],
  [[47,54,62], [[0,74],[1,76],[3,78]]],
  [[42,49,57], [[0,73],[3,69]]],
  [[43,50,59], [[0,71],[2,74],[3,78]]],
  [[50,57,66], [[1,76],[3,74]]],
  [[40,47,55], [[0,67],[2,71],[4,74]]],
  [[45,52,61], [[0,76],[3,73]]],
  [[50,57,66], [[0,74],[2,69],[3,66]]],
  [[50,57,62], []]
];
const pitch = midi => 440 * 2 ** ((midi - 69) / 12);

export function createSheepAudio(ctx) {
  let music = ctx.createGain();
  const effects = ctx.createGain();
  music.connect(ctx.destination);
  effects.connect(ctx.destination);

  function tone(bus, time, frequency, strength, duration, attack, bends = []) {
    const source = ctx.createOscillator();
    const envelope = ctx.createGain();
    source.frequency.setValueAtTime(frequency,time);
    for (const [offset,hz] of bends) source.frequency.exponentialRampToValueAtTime(hz,time+offset);
    envelope.gain.setValueAtTime(0,time);
    envelope.gain.linearRampToValueAtTime(strength,time+attack);
    envelope.gain.exponentialRampToValueAtTime(.00005,time+duration);
    source.connect(envelope);
    envelope.connect(bus);
    source.start(time);
    source.stop(time+duration);
  }

  function pluck(bus, time, midi, level) {
    const hz = pitch(midi);
    // A sustained tine, a slightly detuned neighbour and a short metallic attack.
    tone(bus,time,hz,level,2.6,.012);
    tone(bus,time+.008,hz*1.003,level*.22,1.7,.016);
    tone(bus,time,hz*2.01,level*.18,.55,.006);
    tone(bus,time,hz*4.19,level*.055,.18,.004);
    tone(bus,time+.14,hz,level*.09,1.6,.04);
  }

  function bar(index, time) {
    const [chord, melody] = bars[index % bars.length];
    chord.forEach((note,i) => pluck(music,time+i*eighth,note,[.053,.03,.022][i]));
    for (const [beat,note] of melody) {
      pluck(music,time+.024+beat*eighth,note,beat===0 ? .062 : .049);
    }
  }

  function cue(name, t = ctx.currentTime) {
    switch (name) {
      case 'spring':
        tone(effects,t,246,.073,.43,.016,[[.045,192],[.17,523],[.26,425],[.36,460]]);
        tone(effects,t,492,.014,.22,.01,[[.045,384],[.17,1046]]);
        break;
      case 'bonk':
        // Three damped hollow resonances and the first brief knock of the wood.
        tone(effects,t,277,.115,.24,.004,[[.042,211]]);
        tone(effects,t,512,.068,.15,.003,[[.025,493]]);
        tone(effects,t,814,.035,.12,.002);
        tone(effects,t,1379,.018,.045,.002);
        break;
      case 'step':
        tone(effects,t,133,.052,.13,.007,[[.08,87]]);
        break;
      case 'land':
        cue('step',t);
        pluck(effects,t+.035,74,.039);
        break;
    }
  }

  let timer, nextBar, index;
  function schedule() {
    // Sleep between bars. Web Audio owns the exact note start times.
    nextBar = Math.max(ctx.currentTime,nextBar);
    bar(index++,nextBar);
    nextBar += 6*eighth;
    timer = setTimeout(schedule,(nextBar-ctx.currentTime-.15)*1000);
  }
  function setMusic(enabled) {
    if (enabled === (timer != null)) return;
    if (enabled) {
      // Each play gets a fresh bus so old scheduled notes cannot return on unmute.
      music.gain.setValueAtTime(0,ctx.currentTime);
      music.gain.setTargetAtTime(1,ctx.currentTime,.055);
      index = 0;
      nextBar = ctx.currentTime+.03;
      schedule();
    } else {
      clearTimeout(timer);
      timer = null;
      const previous = music;
      previous.gain.setTargetAtTime(0,ctx.currentTime,.045);
      setTimeout(() => previous.disconnect(),350);
      music = ctx.createGain();
      music.connect(ctx.destination);
    }
  }
  return { bar, cue, setMusic, setEffects(on) {
    effects.gain.setTargetAtTime(on ? 1 : 0,ctx.currentTime,.015);
  }};
}
