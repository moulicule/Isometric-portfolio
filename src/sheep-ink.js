// All poses share a 510 × 278 drawing surface with 22 units of headroom above the stage.
const ink = '#482640';
const paper = '#f6f1e7';
const paths = new Map();
const tau = Math.PI * 2;

export function createInk(canvas) {
  const c = canvas.getContext('2d');
  const wool = new Path2D('M-51 4 Q-69-10-51-22 Q-55-39-37-38 Q-29-52-12-43 Q4-56 15-42 Q34-46 39-29 Q57-28 53-11 Q67 0 51 15 Q53 30 35 29 Q28 45 9 36 Q-2 50-17 38 Q-31 44-39 30 Q-60 31-51 14 Q-62 11-51 4Z');
  let wobble = 0;
  function pen(d, fill = '', width = 3, stroke = ink) {
    let path = d;
    if (typeof d === 'string') {
      if (!paths.has(d)) paths.set(d, new Path2D(d));
      path = paths.get(d);
    }
    if (fill) { c.fillStyle = fill; c.fill(path); }
    c.lineWidth = width;
    c.strokeStyle = stroke;
    c.stroke(path);
    // A slightly misregistered second pass gives the outlines their pen texture.
    if (width > 2 && stroke === ink) {
      c.save();
      c.translate(.8 + wobble, -.9);
      c.lineWidth = 1.35;
      c.globalAlpha *= .55;
      c.stroke(path);
      c.restore();
    }
  }
  function at(x, y, angle, sx, sy, draw) {
    c.save();
    c.translate(x,y);
    c.rotate(angle);
    c.scale(sx,sy);
    draw();
    c.restore();
  }
  function star(x,y,s,a=0) {
    at(x,y,a,s,s,()=>pen('M0-11 L3-3 11-4 5 2 8 10 0 5 -8 10 -5 1 -11-4 -3-3 Z', '', 2.2));
  }
  function fence(rock = 0) {
    at(256,213,0,1,1,()=>{
      c.transform(1,0,-rock/63,1,0,0);
      pen('M5-53 Q38-51 68-53 L68-39 Q41-40 4-38 Z M4-29 Q33-28 64-30 L66-17 L5-15Z',paper);
      pen('M0 0 Q2-37 0-63 Q6-68 14-64 L13 0 M61 0 Q59-35 60-64 Q67-68 74-64 L75 0',paper,3.4);
      pen('M1-63Q7-59 13-63 M61-63Q68-59 73-64 M7-54l-1 13 M9-25l-2 8 M67-46l1 17 M65-31l1 6 M23-47l16 1 M42-22l10-1','',1.65);
    });
  }
  function grass(x,y,s=1) {
    at(x,y,0,s,s,()=>pen('M-7 0Q-8-5-13-7 M0-2Q-2-9-1-12 M6-1Q6-7 12-9','',2.8));
  }
  function grazingGrass(p) {
    // Rotate each curved stroke around its own root. The stems keep their length.
    at(212,214,-.65*(p.leftBend || 0),1,1,()=>pen('M0 0Q-1-7-9-10'));
    at(221,213,1.12*(p.middleBend || 0),1,1,()=>pen('M0 0Q-3-9-1-16'));
    at(230,213,.76*(p.rightBend || 0),1,1,()=>pen('M0 0Q0-9 9-12'));
  }
  function mouthful(p) {
    // Pull a full-size sprig past the lips, one chew at a time.
    at(0,0,.52*(1-p.lift)-.64*p.graze*p.lift+.14*p.chew,1,1,()=>{
      c.beginPath();
      // The tip clears the tuft last as the sheep lifts its head.
      c.rect(0,-12,26*p.lift,28);
      c.clip();
      c.translate(-25*(1-p.sprig),0);
      pen('M0 0Q12-6 23 2Q14 4 0 0 M0 0Q13 1 16 10Q6 8 0 0Z','#dce7ba',2.1);
    });
  }
  function jumpGuide(p,t) {
    c.save();
    c.fillStyle = '#dce7ba';
    c.beginPath();
    c.ellipse(p.x,214,56,8,-.03,0,tau);
    c.fill();
    const lilac = '#88659f';
    c.setLineDash([2,8]);
    c.lineDashOffset = -t*14;
    pen(p.kind === 'shortcut' ? 'M202 223 Q300 267 403 225' :
      p.long ? 'M214 39 Q351 -36 411 167' : 'M195 88 C258 -10 375 6 411 167','',3.2,lilac);
    c.setLineDash([]);
    pen(p.kind === 'shortcut' ? 'M390 220 L405 224 L398 237' : 'M397 157 L412 170 L418 152','',3.5,lilac);
    c.restore();
  }
  function leg(x,y,angle,length,front,fold = 0) {
    // The long-legged visitor bends a knee mid-stride.
    at(x,y,angle,1,1,()=>{
      if (length > 60 || fold) {
        c.lineWidth = 4;
        c.strokeStyle = ink;
        c.beginPath();
        c.moveTo(0,0);
        c.lineTo((front ? 1 : -1)*(7+fold*.48), length * .47);
        c.lineTo(0,length);
        c.stroke();
      } else {
        at(0,0,0,1,length/30,()=>pen('M-5-2L-4 30H5L6 0',paper,3.2));
      }
      at(0,length,0,1,1,()=>pen('M-5-7L6-7L6 1Q-2 4-5 1Z',ink,2.5));
    });
  }
  function head(p, time) {
    const { mood, kind } = p;
    const front = mood === 'look' || mood === 'dazed';
    const down = p.graze || 0;
    const angle = (p.headTilt ?? (mood === 'shy' ? .23 : 0)) - (kind === 'cool' ? .18 : 0);
    at(p.headX ?? (front ? 31 : 47), p.headY ?? -5, angle,1,1,()=>{
      if (front) pen('M13-14Q40-25 38-10Q38 2 16-3Z',ink);
      pen('M-20-8 C-16-28 13-29 24-13 Q37 7 20 19 Q3 30-15 17 Q-26 9-20-8Z',ink);
      at(-14,-10,Math.sin(time*5)*.13+down*.3+(p.ear||0),1,1,()=>{
        pen('M0 0Q-18-7-28 7Q-32 19-15 16Q-5 15 0 0Z',ink);
        pen('M-22 10l10-6 M-17 11l9-6','',1.25,'#795574');
      });
      // A few scratchy pen strokes inside the face.
      pen('M-13 9l7-6 M-10 14l9-9 M-6 16l6-6 M15-14l3-3 M18-11l2-3','',1.35,'#775270');
      if (kind === 'cool') {
        pen('M-21-9L31-11Q30 4 23 5Q13 8 10-5L7-5Q4 8-6 6Q-16 5-17-6Z','#251429',2);
        pen('M-11 0l5-7 M-6 0l5-7 M18-2l4-6','',2.1,paper);
      } else if (front && p.blink>.65) {
        pen('M-12-3h10 M7-3h10','',2.5,paper);
      } else if (front) {
        for (const x of [-7,12]) {
          c.fillStyle = paper;
          c.beginPath(); c.arc(x,-3,6.3,0,tau); c.fill();
          c.fillStyle = ink;
          c.beginPath(); c.arc(x+1,-3,2.7,0,tau); c.fill();
        }
      } else if (mood === 'bump') {
        pen('M-4-11L5-5-4 0','',3,paper);
      } else if (mood === 'shy' || down || kind === 'cap') {
        pen('M-6-7Q0 3 6-7','',2.7,paper);
      } else {
        pen('M-5-3Q-2-15 5-7','',3,paper);
      }
      if (front) pen(mood === 'dazed' ? 'M-2 13q5-6 10 0' : 'M-2 10q5 4 10-1','',2,paper);
      else if (mood !== 'bump') {
        pen('M22 0l-2 1','',2.25,paper);
        at(17,10+(p.chew||0)*2,0,1,1,()=>{
          if (p.sprig > 0) mouthful(p);
          pen(p.chew>.45 ? 'M-3 0q3-3 6 0' : 'M-5-1Q1 4 5-3','',2.25,paper);
        });
      }
      if (kind === 'cap') {
        pen('M-24-19Q-46-43-65-16Q-55-59-23-55Q6-53 15-26Z',paper);
        pen('M-53-38Q-46-41-42-34 M-40-49Q-27-46-28-31 M-25-52Q-10-46-12-32 M-12-49Q2-41 3-32','',4);
        pen('M-29-24Q-12-38 15-31Q26-25 17-17Q-5-21-18-12Q-30-10-29-24Z',paper);
        pen('M-74-19q1-10 8-6q9-3 10 7q5 7-4 10q-7 5-12-1q-8 0-2-10Z',paper);
      } else {
        pen('M-32-28Q-28-41-15-36Q-4-48 7-36Q21-38 19-27Q22-17 9-19Q0-13-8-19Q-22-13-24-23',paper,3.1);
      }
    });
  }

  function sheep(p,t) {
    const stride = p.stride || 0;
    const tuck = p.tuck || 0;
    const length = p.long ? 88 : 33;
    const down = p.graze || 0;
    const spread = p.spread || 0;
    const fold = p.long ? 55*Math.max(down,spread,p.impact||0) : 0;
    const height = 25 + length;
    const bounce = Math.abs(stride)*5;
    const sy = p.sy || 1;
    const sx = p.sx || 1;
    const y = 213 + (p.depth || 0) - (p.air || 0) - bounce;
    const facing = p.back ? -1 : 1;
    at(p.x,y,0,1,1,()=>{
      at(0,(p.air||0)+bounce,0,1-(p.air||0)/260,1,()=>{
        pen('M-40 1l11-2 -5 4 17-3 M-6 3L9 0 5 4 19 1 M28 2l13-2','',2.6);
      });
      // The body rolls forward to graze, but the hooves stay planted.
      const hip = -(height-fold-16*spread)*sy;
      if (down || spread || p.impact) {
        const kick = p.kick || 0;
        const reach = -hip-25;
        if (reach>0) {
          leg(-31,hip+24,-.12+kick*.92,reach,false,fold);
          leg(27,hip+24,.06-kick*.44,reach,true,fold);
        }
      } else {
        at(0,hip,p.tilt||0,sx*facing,sy,()=>{
          leg(-31,24,-.12+stride*.84-tuck*.63,length,false);
          leg(27,24,.06-stride*.84+tuck*.68,length,true);
        });
      }
      at(0,hip,p.tilt||0,sx*facing,sy,()=>{
        at(0,0,wobble*.009,1,1+.017*Math.sin(t*3),()=>{
          // Give the flattened fleece the same ink weight as the upright sheep.
          if (!spread) return pen(wool,paper,3.65);
          const fleece = new Path2D();
          fleece.addPath(wool,new DOMMatrix().scale(sx,sy));
          c.scale(1/sx,1/sy);
          pen(fleece,paper,3.65);
        });
        if (p.headX == null) head(p,t);
      });
      if (p.headX != null) head(p,t);
      if (p.mood==='shy') at(0,hip,p.tilt,1,1,()=>pen('M64-35Q53-35 64-51Q75-35 64-35Z',paper,2.5));
      if (p.kind==='cap' && !p.impact && !spread && !down) {
        at(facing*75,hip-50+Math.sin(t*4)*4,-.22,.85,.85,()=>pen('M-8-9H6L-6 6H9','',3.5));
      }
      if (Math.abs(stride)>.4 && !p.air) pen('M-93-53l20-3 M-87-42l13-1','',3);
      if (p.flash>0 || p.crouch) {
        const k = p.flash || 1;
        at(p.crouch ? 0 : 258-p.x,p.crouch ? hip-48*sy-12 : -85-10*k,.2,k,k,()=>{
          pen('M-13-1l-6-8 M-1-6l-2-11 M10-3l5-9');
        });
      }
    });
  }
  return function draw(p,t) {
    c.setTransform(canvas.width/510,0,0,canvas.height/278,0,0);
    c.clearRect(0,0,510,278);
    c.translate(0,22);
    c.lineJoin = c.lineCap = 'round';
    wobble = Math.sin(Math.floor(t*7)*37)*.54;
    grass(23,214,.82); grazingGrass(p);
    grass(355,214,.8); grass(485,210); grass(383,229,.56);
    pen('M40 223l14-2 M60 220l5 0 M181 228l18-2 M295 224l6-2 M447 219l10-3','',2.2);
    star(94,48,.81,-.25); star(382,6,.97,.14); star(449,41,.67,-.19);
    if (p.guide) jumpGuide(p,t);
    if (p.trail) {
      for (let i=0;i<7;i++) {
        if (i/7>p.trail) break;
        at(205+i*27,220+Math.sin(i*.56)*20,i*.5,.86,.86,()=>pen('M-5-2l3 3 M2-4l2 3'));
      }
    }
    if (p.behind) sheep(p,t);
    fence(p.rock);
    if (!p.behind) sheep(p,t);
    if (p.reward != null) {
      const k = p.reward;
      c.globalAlpha = Math.min(1,(1-k)*3);
      star(365-20*k,124-50*k,.9+k*.25,k);
      star(471+14*k,124-37*k,.7+k*.18,-k);
      at(434,87-k*35,.05,1,1,()=>pen('M-11-10V7 M-20-2H-3 M4-7L13-14 12 11 M5 11H19','',3.6));
      c.globalAlpha = 1;
    }
  };
}
