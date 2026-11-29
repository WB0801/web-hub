const COURT_WIDTH315 = 900;
const COURT_HEIGHT315 = 490;
const COURT_SPACE315 = Object.freeze({
  unit: 'm',
  origin: 'net-center',
  x: 'along-court',
  y: 'across-court',
  h: 'up'
});

function framePoint315(point) {
  if (!point) return null;
  const { x, y, h } = point;
  return Object.freeze(h === undefined ? { x, y } : { x, y, h });
}

// The pose sampler owns all nested rig data except the engine's contact point.
function freezePose315(pose) {
  for (const value of Object.values(pose)) {
    if (value && typeof value === 'object' && !Object.isFrozen(value)) freezePose315(value);
  }
  return Object.freeze(pose);
}

function makeCourtFrame315(match, playback, visual, scene, prefs) {
  const { rally, elapsed, approach, speed, playing } = playback;
  const serving = ['approach', 'ready', 'serve'].includes(visual.phase);
  const shot = visual.ev || (serving ? rally?.events[0] : null);
  const rallyNumber = match.rallies + 1;
  const rallyId = rally ? scene.matchId + '/' + rallyNumber : null;
  const index = shot ? rally.events.indexOf(shot) : -1;
  const doubles = scene.players.length === 4;
  const flip = !!match.flip;
  const athletes = scene.players.map((player, i) => {
    const position = framePoint315(visual.pos[i]);
    const drawPoint = visual.renderPos1973?.[i];
    const pose = visual.pose[i];
    const contact = framePoint315(pose.contact);
    const action = pose.kind ? (pose.hit < .5 ? 'prepare' : pose.hit === .5 ? 'contact' : 'follow-through') :
      pose.reaction1981 ? 'reaction' : pose.moving ? 'move' : 'ready';
    const progress = pose.kind ? pose.hit : pose.reaction1981?.strength ??
      (pose.moving ? pose.gait1971?.t ?? 0 : 0);
    return Object.freeze({
      ...player, position, drawPosition: drawPoint === visual.pos[i] || !drawPoint ? position : framePoint315(drawPoint),
      facing: (flip ? -1 : 1) * (player.side === 0 ? 1 : -1),
      action, progress, stroke: pose.stroke1972 || pose.kind || null, contact,
      pose: freezePose315({ ...pose, contact })
    });
  });
  return Object.freeze({
    version: 1,
    coordinates: COURT_SPACE315,
    match: Object.freeze({ id: scene.matchId, category: scene.category, phase: match.phase,
      set: match.set, score: Object.freeze([...match.score]), sets: Object.freeze([...match.sets]),
      games: Object.freeze(match.games.map(game => Object.freeze([...game]))),
      serverSide: match.server, rallies: match.rallies, flip, doubles }),
    arena: scene.arena,
    phase: visual.phase,
    label: visual.label,
    playback: Object.freeze({ seconds: elapsed, approachSeconds: approach?.elapsed ?? null,
      approachDurationSeconds: approach?.duration ?? null, playing: !!playing, speed }),
    rally: rally ? Object.freeze({ id: rallyId, number: rallyNumber, flightSeconds: rally.total,
      events: rally.events.length, winner: visual.phase === 'result' ? rally.winner : null,
      reason: visual.phase === 'result' ? rally.reason : null }) : null,
    event: shot ? Object.freeze({ id: rallyId + '/' + index, index, kind: shot.kind,
      stroke: strokeKey1972(shot, match), actor: shot.actor ?? shot.i, receiver: shot.receiver ?? null,
      durationSeconds: shot.duration, progress: serving ? 0 : visual.frac,
      contact: framePoint315(shot.from), target: framePoint315(shot.target),
      rotation: !!shot.rotation, terminal: !!shot.terminal }) : null,
    athletes: Object.freeze(athletes),
    shuttle: framePoint315(visual.shuttle),
    trail: Object.freeze(visual.trail.map(framePoint315)),
    flight: visual.flight198 ? Object.freeze({ ...visual.flight198 }) : null,
    prefs: Object.freeze({ names: prefs.names, trail: prefs.trail })
  });
}

function createCourtRenderer315() {
  let canvas = null, context = null;
  function mount(surface) {
    if (canvas === surface) return;
    context = surface.getContext('2d');
    canvas = surface;
  }
  function resize() {
    if (!canvas) return;
    // CSS scales the fixed logical surface. A viewport change keeps its pixels and context.
    if (canvas.width !== COURT_WIDTH315) canvas.width = COURT_WIDTH315;
    if (canvas.height !== COURT_HEIGHT315) canvas.height = COURT_HEIGHT315;
  }
  function draw(frame) {
    if (!context || !frame || frame.version !== 1) return false;
    paintCourtFrame315(context, frame);
    return true;
  }
  function dispose() {
    canvas = context = null;
  }
  return Object.freeze({ mount, resize, draw, dispose });
}

function paintCourtFrame315(ctx, frame) {
  const { match, shuttle, phase, athletes } = frame;
  ctx.clearRect(0, 0, COURT_WIDTH315, COURT_HEIGHT315);
  const project = (x, y, h = 0) => {
    if (match.flip) { x = -x; y = -y; }
    return { x: 450 + x * 49 + y * 12, y: 267 + y * 50 - heightScreen1992(y, h) * 36 };
  };
  function path(points) {
    ctx.beginPath();
    points.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
  }
  function line(points, color, width = 1) {
    path(points);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  function net() {
    const a = project(0, -3.13, 1.55), b = project(0, 3.13, 1.55);
    const c = project(0, 3.13), d = project(0, -3.13);
    path([a, b, c, d]);
    ctx.closePath();
    ctx.fillStyle = '#172e2c70';
    ctx.fill();
    for (let t = 0; t <= 1; t += .085) {
      line([{ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t },
        { x: d.x + (c.x - d.x) * t, y: d.y + (c.y - d.y) * t }], '#9bb9ae45');
    }
    for (let h = .22; h < 1.55; h += .23) line([project(0, -3.13, h), project(0, 3.13, h)], '#9bb9ae45');
    line([a, b], '#f4f1dc', 3);
    line([a, d], '#c4d4bb', 4);
    line([b, c], '#c4d4bb', 4);
  }
  ctx.drawImage(courtBackdropFromSpec315(frame.arena), 0, 0);
  if (shuttle) paintShuttleShadow198(ctx, project, shuttle);
  const order = athletes.map(athlete => ({ athlete,
    foot: project(athlete.drawPosition.x, athlete.drawPosition.y) })).sort((a, b) => a.foot.y - b.foot.y);
  for (let i = 0; i < order.length; i++) {
    if (i === Math.floor(order.length / 2)) net();
    const { athlete, foot } = order[i];
    const p = athlete.contact;
    const anchor = p ? project(p.x, p.y, p.h) : null;
    paintAthlete197(ctx, foot, athlete, anchor && { x: anchor.x - foot.x, y: anchor.y - foot.y }, frame.prefs.names);
  }
  if (shuttle) {
    paintShuttle198(ctx, project, shuttle, frame.flight, frame.trail, frame.prefs.trail);
    if (phase === 'result') {
      const p = project(shuttle.x, shuttle.y);
      ctx.strokeStyle = '#ffe4a4';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, 12 + Math.sin(frame.playback.seconds * 10) * 2, 5, 0, 0, Math.PI * 2);
      ctx.stroke();
      if (frame.rally) {
        ctx.fillStyle = '#102b24db';
        ctx.beginPath();
        ctx.roundRect(350, 86, 200, 30, 8);
        ctx.fill();
        ctx.font = 'bold 14px system-ui';
        ctx.textAlign = 'center';
        ctx.fillStyle = frame.rally.winner === 0 ? '#ffe4a4' : '#b7e9fa';
        ctx.fillText((frame.rally.winner === 0 ? '我方' : '对手') + ' 得分 · ' + frame.rally.reason, 450, 106);
      }
    }
  }
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ccdfcf';
  ctx.font = '12px system-ui';
  ctx.fillText(match.doubles ? '双打场地 · 13.40 × 6.10 m' : '单打场地 · 13.40 × 5.18 m', 25, 475);
  ctx.textAlign = 'right';
  ctx.fillText('逐拍模拟 / ' + frame.playback.speed + '×', 875, 475);
  if (match.phase === 'pre' || match.phase === 'break' || match.phase === 'done') {
    ctx.fillStyle = '#0e3028b0';
    ctx.fillRect(298, 12, 304, 30);
    ctx.fillStyle = '#f4ecd4';
    ctx.font = 'bold 13px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText(match.phase === 'done' ? '比赛结束' : match.phase === 'pre' ? '等待赛前部署' : '战术调整时间', 450, 32);
  }
}

const arenas199 = new Map();

function paintAthlete197(ctx,v,athlete,contact,showNames){const {appearance:ap,color,pose:a,facing:face,handSign:hand,index:i,shirtNumber,shirt,nameplate}=athlete;let g=athleteRig197(athlete,ap,a,face,hand,i,contact),{hip,neck,head,shoulder,free,legs,center,grip,elbow,freeHand,freeElbow}=g;let dark=tint197(color,-.39),light=tint197(color,.28),shorts=tint197('#243e39',athlete.gender==='女'?.08:0),skin=ap.skin,shade=ap.shade,hair=ap.hair;let pt=(x,y)=>({x,y});const stroke=(points,c,w)=>{ctx.beginPath();for(let [j,p] of points.entries())j?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y);ctx.strokeStyle=c;ctx.lineWidth=w;ctx.stroke()};const poly=(points,c)=>{ctx.beginPath();for(let [j,p] of points.entries())j?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y);ctx.closePath();ctx.fillStyle=c;ctx.fill()};const ellipse=(x,y,rx,ry,c,rot=0)=>{ctx.beginPath();ctx.ellipse(x,y,rx,ry,rot,0,Math.PI*2);ctx.fillStyle=c;ctx.fill()};const mix=(a,b,t)=>pt(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t);const bone=(a,b,w,c,ed)=>{stroke([a,b],ed,w+1.1);stroke([a,b],c,w)};
ctx.save();ctx.translate(v.x,v.y);ctx.lineCap='round';ctx.lineJoin='round';ellipse(0,3,13-g.jump*.16,4.4,'#102b2355');ellipse(0,2,8,2.4,'#0a241f40');
// Far limb, then near limb, with separate thigh, shin, sock and shoe segments.
for(let j of [face>0?0:1,face>0?1:0]){let {hip:h,knee:k,foot:f}=legs[j],far=j===(face>0?0:1),legSkin=far?shade:skin,mid=mix(h,k,.68),ankle=mix(k,f,.83);bone(h,mid,7.6,far?tint197(shorts,-.20):shorts,'#172c28');bone(mid,k,5.8,legSkin,tint197(shade,-.12));bone(k,ankle,4.7,legSkin,tint197(shade,-.13));bone(ankle,pt(f.x,f.y-1.6),4.4,far?'#c0d0c8':'#f0eee4','#778e82');let toe=pt(f.x+face*5.3,f.y+.5),heel=pt(f.x-face*3.1,f.y+.1);stroke([heel,toe],'#263d36',5.8);stroke([pt(heel.x,heel.y-.7),pt(toe.x,toe.y-.9)],far?'#becdc5':'#f5f3e8',4.2);stroke([pt(f.x,f.y-1.6),pt(f.x+face*2.4,f.y-1.4)],dark,1.6);stroke([pt(heel.x,f.y+2),pt(toe.x,f.y+2)],'#aebfb2',1.1)}
const arm=(s,e,h,far=false)=>{bone(s,e,5.1,far?shade:skin,tint197(shade,-.15));bone(e,h,4.1,far?shade:skin,tint197(shade,-.15));ellipse(h.x,h.y,2.5,2.8,far?shade:skin);stroke([s,mix(s,e,.33)],far?dark:color,6.9)};
arm(free,freeElbow,freeHand,true);let w=g.wide,topL=pt(neck.x-w,-48+g.body),topR=pt(neck.x+w,-48+g.body),waistL=pt(hip.x-6.3,hip.y-1),waistR=pt(hip.x+6.3,hip.y-1);poly([pt(neck.x-3.6,neck.y-1),pt(neck.x+3.6,neck.y-1),topR,pt(topR.x-1,topR.y+7),waistR,pt(hip.x+6.8,hip.y+2),pt(hip.x-6.8,hip.y+2),waistL,pt(topL.x+1,topL.y+7),topL],'#19332e');poly([pt(neck.x-3.1,neck.y),pt(neck.x+3.1,neck.y),pt(topR.x-.9,topR.y+.7),pt(topR.x-1.8,topR.y+7),pt(waistR.x-.6,waistR.y),pt(hip.x+6,hip.y+1),pt(hip.x-6,hip.y+1),pt(waistL.x+.6,waistL.y),pt(topL.x+1.8,topL.y+7),pt(topL.x+.9,topL.y+.7)],color);poly([pt(neck.x-face*4,neck.y+2),pt(neck.x-face*w*.85,topL.y+1),pt(hip.x-face*6,hip.y),pt(hip.x-face*3.4,hip.y)],dark);poly([pt(neck.x+face*3,neck.y+2),pt(neck.x+face*w*.8,topR.y+1),pt(hip.x+face*3.5,hip.y-6),pt(hip.x+face*1,hip.y-9)],light);if(shirt){let id=shirt,c=id.accent,L=pt(topL.x+2,topL.y+7),R=pt(topR.x-2,topR.y+7),A=pt(waistL.x+1,waistL.y-1),B=pt(waistR.x-1,waistR.y-1),at=(x,y)=>mix(mix(L,R,x),mix(A,B,x),y),fill=(coords)=>poly(coords.map(([x,y])=>at(x,y)),c);if(id.pattern==='diagonal')fill([[0,.78],[1,.08],[1,.30],[0,1]]);else if(id.pattern==='split')fill([[.5,0],[1,0],[1,1],[.5,1]]);else if(id.pattern==='stripe'){for(let x of [.28,.56])fill([[x,0],[x+.12,0],[x+.12,1],[x,1]])}else if(id.pattern==='chevron')fill([[0,.15],[.5,.42],[1,.15],[1,.32],[.5,.60],[0,.32]]);else if(id.pattern==='shoulder')fill([[0,0],[1,0],[1,.18],[0,.18]]);else if(id.pattern==='wave')fill([[0,.72],[.35,.65],[.7,.39],[1,.12],[1,.35],[.7,.65],[.35,.89],[0,.96]]);else if(id.pattern==='band')fill([[0,.38],[1,.38],[1,.57],[0,.57]]);stroke([pt(neck.x-3.1,neck.y+.4),pt(neck.x,neck.y+3.1),pt(neck.x+3.1,neck.y+.4)],c,1.4)}else stroke([pt(neck.x-3.1,neck.y+.4),pt(neck.x,neck.y+3.1),pt(neck.x+3.1,neck.y+.4)],'#f3eee0',1.4);stroke([pt(hip.x-5.6,hip.y),pt(hip.x+5.6,hip.y)],dark,1.1);ctx.textAlign='center';ctx.font='600 6px system-ui';ctx.strokeStyle='#132b25';ctx.lineWidth=1.7;ctx.strokeText(String(shirtNumber),hip.x+face*1.8,hip.y-5.4);ctx.fillStyle='#faf8eb';ctx.fillText(String(shirtNumber),hip.x+face*1.8,hip.y-5.4);
// Neck, compact realistic head, face profile and individual hair silhouettes.
stroke([pt(head.x-face*.4,head.y+5),neck],shade,5.3);if(ap.shape===3){ellipse(head.x-face*5.8,head.y+3,4,5.8,hair,-face*.25);ellipse(head.x-face*7.5,head.y+7,2.7,6.2,hair,-face*.35)}ellipse(head.x,head.y,5.9,7.6,tint197(shade,-.15));ellipse(head.x+face*.5,head.y+.35,5.5,7,skin);poly([pt(head.x+face*4,head.y-.3),pt(head.x+face*6.9,head.y+1.6),pt(head.x+face*4.5,head.y+2.4)],skin);ellipse(head.x-face*3.6,head.y+1.1,1.7,2.1,shade);ctx.beginPath();ctx.ellipse(head.x-face*.7,head.y-2.5,5.9,5.2,0,Math.PI,Math.PI*2);ctx.lineTo(head.x+face*4,head.y-.8);ctx.lineTo(head.x-face*1,head.y-3.2);ctx.lineTo(head.x-face*5.8,head.y+1);ctx.closePath();ctx.fillStyle=hair;ctx.fill();if(ap.shape===1)poly([pt(head.x-5,head.y-5),pt(head.x-3,head.y-8.4),pt(head.x+1,head.y-7),pt(head.x+4.5,head.y-8),pt(head.x+5,head.y-4)],hair);if(ap.shape===2)stroke([pt(head.x-3,head.y-6),pt(head.x+3,head.y-6)],tint197(hair,.22),1);if(ap.band)stroke([pt(head.x-4.8,head.y-2.9),pt(head.x+5,head.y-2.9)],'#e1ece3',1.5);ellipse(head.x+face*2.6,head.y-.1,.75,.85,'#25322d');stroke([pt(head.x+face*2,head.y+3.9),pt(head.x+face*3.6,head.y+3.8)],shade,.8);
arm(shoulder,elbow,grip,false);stroke([pt(grip.x,grip.y),mix(grip,center,.64)],'#243c36',2.6);stroke([mix(grip,center,.22),mix(grip,center,.66)],'#e6eee2',1.3);stroke([grip,mix(grip,center,.25)],'#d1c4a2',2.5);ctx.save();ctx.translate(center.x,center.y);ctx.rotate(g.angle);ellipse(0,0,5.5,8.1,'#dbead920');ctx.strokeStyle='#e9f2de';ctx.lineWidth=1.45;ctx.beginPath();ctx.ellipse(0,0,5.5,8.1,0,0,Math.PI*2);ctx.stroke();for(let x of [-2.5,0,2.5])stroke([pt(x,-6.4),pt(x,6.4)],'#dce8cc85',.55);for(let y of [-4,0,4])stroke([pt(-4.4,y),pt(4.4,y)],'#dce8cc85',.55);ctx.restore();
if(showNames){let label=nameplate;ctx.font='600 10px system-ui';let tw=ctx.measureText(label).width+10;ctx.fillStyle='#0d2622c7';ctx.beginPath();ctx.roundRect(-tw/2,9,tw,14,4);ctx.fill();ctx.fillStyle='#f0f5eb';ctx.textAlign='center';ctx.fillText(label,0,19)}ctx.restore()}

function paintShuttleShadow198(ctx,P,s){let p=P(s.x,s.y),h=clamp(s.h,0,5);ctx.save();ctx.fillStyle=`rgba(10,33,27,${.30-.035*h})`;ctx.beginPath();ctx.ellipse(p.x,p.y,4.2+h*.85,2.1+h*.35,0,0,Math.PI*2);ctx.fill();ctx.restore()}
function paintShuttle198(ctx,P,s,flight,trail,showTrail){let q=P(s.x,s.y,s.h),p=flight||{angle:0,velocity:0,ink:'#fff1cb'};ctx.save();ctx.lineCap='round';ctx.lineJoin='round';
 if(showTrail&&trail.length){let points=[...trail.map(t=>P(t.x,t.y,t.h)),q];for(let j=1;j<points.length;j++){let a=points[j-1],b=points[j],f=j/(points.length-1);if(Math.hypot(a.x-b.x,a.y-b.y)<.1)continue;ctx.globalAlpha=.055+.36*f*f;ctx.strokeStyle=p.ink;ctx.lineWidth=.7+2.3*f;ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke()}ctx.globalAlpha=1}
 ctx.translate(q.x,q.y);ctx.rotate(p.angle);ctx.strokeStyle='#243e36';ctx.lineWidth=.8;ctx.fillStyle='#f6f2df';ctx.beginPath();ctx.moveTo(-2,-2.2);ctx.lineTo(-10.7,-5.4);ctx.quadraticCurveTo(-12,-4.2,-11.4,0);ctx.quadraticCurveTo(-12,4.2,-10.7,5.4);ctx.lineTo(-2,2.2);ctx.closePath();ctx.fill();ctx.stroke();ctx.strokeStyle='#9baaa0';ctx.lineWidth=.65;for(let y of [-3.8,-1.3,1.3,3.8]){ctx.beginPath();ctx.moveTo(-10.2,y);ctx.lineTo(-2.7,y*.36);ctx.stroke()}ctx.beginPath();ctx.moveTo(-7.2,-4.1);ctx.lineTo(-7.2,4.1);ctx.stroke();ctx.fillStyle='#f9e7b9';ctx.strokeStyle='#917f61';ctx.beginPath();ctx.ellipse(0,0,3.35,3.05,0,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.fillStyle='#fff9e9';ctx.beginPath();ctx.ellipse(.6,-.85,1.5,.85,0,0,Math.PI*2);ctx.fill();ctx.restore();
}

function courtBackdropFromSpec315(a){const tier=a.tier;if(arenas199.has(a.key))return arenas199.get(a.key);const canvas=document.createElement('canvas');canvas.width=900;canvas.height=490;const c=canvas.getContext('2d'),t=VENUES18[tier],h=a.host,accent=h[2],P=(x,y,z=0)=>({x:450+x*49+y*12,y:267+y*50-z*36});
 const fill=(x,y,w,H,color)=>{c.fillStyle=color;c.fillRect(x,y,w,H)},line=(x,y,X,Y,col,w=1)=>{c.beginPath();c.moveTo(x,y);c.lineTo(X,Y);c.strokeStyle=col;c.lineWidth=w;c.stroke()},ellipse=(x,y,rx,ry,col)=>{c.beginPath();c.ellipse(x,y,rx,ry,0,0,Math.PI*2);c.fillStyle=col;c.fill()},poly=(points,col)=>{c.beginPath();points.forEach((p,i)=>i?c.lineTo(p.x,p.y):c.moveTo(p.x,p.y));c.closePath();c.fillStyle=col;c.fill()},rect=(x,y,X,Y,col)=>poly([P(x,y),P(X,y),P(X,Y),P(x,Y)],col),worldLine=(x,y,X,Y,col,w=1)=>{let p=P(x,y),q=P(X,Y);line(p.x,p.y,q.x,q.y,col,w)},txt=(str,x,y,size,color,weight=500,align='center')=>{c.font=`${weight} ${size}px system-ui,sans-serif`;c.fillStyle=color;c.textAlign=align;c.fillText(str,x,y)};
 let seed=0x4139;for(const ch of a.key)seed=(Math.imul(seed,31)+ch.charCodeAt(0))>>>0;const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
 // Architecture, depth and floor. Host materials and silhouettes are deliberately distinct.
 let bg=c.createLinearGradient(0,0,0,490);bg.addColorStop(0,tier===0?'#384742': '#15282c');bg.addColorStop(.23,t.wall);bg.addColorStop(1,'#112a25');fill(0,0,900,490,bg);
 if(tier===0){fill(0,0,900,60,h[3]+'44');for(let x=12;x<900;x+=110){fill(x,5,83,38,'#152d2d');if(h[4]==='window'){fill(x+5,8,73,29,'#94b9ad55');line(x+40,8,x+40,37,'#233b36',3);line(x+5,22,x+78,22,'#233b36',2)}else if(h[4]==='timber'){for(let q=0;q<8;q++)fill(x+4+q*10,8,5,29,h[3]+'aa')}else if(h[4]==='ridge'){poly([{x:x+4,y:34},{x:x+31,y:10},{x:x+46,y:24},{x:x+59,y:15},{x:x+80,y:34}],accent+'66')}else{for(let q=0;q<3;q++)fill(x+5,9+q*10,73,5,accent+'55')}fill(x+91,0,5,63,'#223731');}line(0,46,900,46,'#c1d1c24a',2)}else{for(let x=0;x<=900;x+=tier===3?150:112){line(x,0,x+(h[4]==='arch'?35:0),76,accent+'28',tier===3?5:3);line(x,2,x+70,2,'#d7e8e955',2)}if(h[4]==='ridge'||h[4]==='arch'){c.strokeStyle=accent+'66';c.lineWidth=2;c.beginPath();c.moveTo(0,17);c.quadraticCurveTo(450,-21,900,17);c.stroke()}}
 let crowdTop=tier===0?49:5,rowH=tier===0?15:Math.min(13,69/a.rows),occupied=0;
 for(let row=0;row<a.rows;row++){let y=crowdTop+row*rowH;fill(12,y,876,rowH-1,tier===0?'#4b6055':row%2?'#243c40':'#29464a');line(12,y+rowH-1,888,y+rowH-1,'#142b2c',1);let spacing=862/a.seats;for(let k=0;k<a.seats;k++){let x=20+k*spacing+((row%2)*spacing*.21);if(k%19===0||rand()>a.fill){fill(x-3,y+3,6,5,'#49605c77');continue}occupied++;let skin=['#d4aa8c','#bb8a67','#efc7a3','#926747'][Math.floor(rand()*4)],shirt=['#789f9e','#9caa87','#b89b75','#698fae','#b7c4b8',accent][Math.floor(rand()*6)];ellipse(x,y+4,2.25,2.5,skin);ellipse(x,y+2.8,2.25,1.3,'#263330');c.beginPath();c.roundRect(x-3.5,y+6,7,Math.max(3,rowH-6),1.4);c.fillStyle=shirt;c.fill();}}
 if(tier>0){for(let x of [185,390,595,800]){line(x,crowdTop,x,69,'#9caead55',2);line(x-5,69,x-5,7,'#15292c',3)}line(12,69,888,69,'#9db1ac88',2)}
 // Event banner and lights; leave broadcast overlay's space undisturbed.
 fill(0,74,900,21,tier===0?'#243e34':'#122b2e');line(0,74,900,74,accent+'88',1);line(0,94,900,94,'#071d19',3);
 const label=['LOCAL OPEN','REGIONAL CHALLENGE','NATIONAL MASTERS','INTERNATIONAL TOUR'][tier];txt(h[0]+' · '+h[1],240,87,10,accent,700);txt(label,660,87,10,accent,700);
 for(let x of [82,220,365,535,680,818]){if(tier===0&&x!==82&&x!==365&&x!==680)continue;fill(x-20,0,40,3,'#e5edd9');let glow=c.createRadialGradient(x,2,1,x,4,42);glow.addColorStop(0,'#fffde72b');glow.addColorStop(1,'#fffde700');fill(x-42,0,84,46,glow)}
 // Mat geometry is identical to the original 13.4m court. No changes to the play projection.
 rect(-7.8,-3.58,7.8,3.58,'#0b201c');rect(-7.55,-3.45,7.55,3.45,tier===0?h[3]:t.outer);for(let k=-7;k<=7;k++)worldLine(k,-3.45,k,3.45,'#ffffff0a',.7);
 rect(-6.7,-3.05,6.7,3.05,t.mat);if(!a.doubles){rect(-6.7,-3.05,6.7,-2.59,'#285f50');rect(-6.7,2.59,6.7,3.05,'#285f50')}
 for(let k=-6;k<7;k+=2)rect(k,-3.05,k+1,3.05,'#ffffff04');for(let k=0;k<320;k++){let x=-6.6+rand()*13.2,y=-3+rand()*6,p=P(x,y);fill(p.x,p.y,.6,.7,'#ffffff0d')}
 let wash=c.createLinearGradient(0,105,0,427);wash.addColorStop(0,'#ffffff09');wash.addColorStop(.55,'#ffffef02');wash.addColorStop(1,'#00000011');rect(-6.7,-3.05,6.7,3.05,wash);for(let y of [-3.05,-2.59,2.59,3.05])worldLine(-6.7,y,6.7,y,'#ecf1e7',1.65);for(let x of [-6.7,-5.94,-1.98,1.98,5.94,6.7])worldLine(x,-3.05,x,3.05,'#ecf1e7',x===-5.94||x===5.94?1.1:1.65);worldLine(-6.7,0,-1.98,0,'#ecf1e7',1.5);worldLine(1.98,0,6.7,0,'#ecf1e7',1.5);
 // Compact officials sit outside the playing area; positions are visual approximations of assigned lines.
 function official(x,y,kind,dir=1){let p=P(x,y),X=p.x,Y=p.y,high=kind==='umpire';let raise=high?25:0,base=Y-raise,shirt=high?'#a7beb8':kind==='service'?'#b0bcb5':'#71878a';ellipse(X,Y+1,high?11:8,3,'#091c1855');if(high){line(X-8,Y,X-6,base,'#9bb1a7',2);line(X+8,Y,X+6,base,'#9bb1a7',2);for(let i=0;i<4;i++)line(X-7,Y-i*6,X+7,Y-i*6,'#a9b9ac',1.2);fill(X-9,base-3,18,4,'#405653');fill(X-9,base-8,3,8,'#b2c1b9')}else{fill(X-6,Y-3,12,3,'#536967');line(X-5,Y-1,X-6,Y+3,'#a0b1a7',1);line(X+5,Y-1,X+6,Y+3,'#a0b1a7',1)}line(X-3,base-5,X-3+dir*3,base+1,'#25332f',3.2);line(X+3,base-5,X+3+dir*3,base+1,'#25332f',3.2);c.beginPath();c.roundRect(X-5,base-15,10,11,2);c.fillStyle=shirt;c.fill();ellipse(X,base-19,3.8,4.4,'#cfaa85');ellipse(X-.6,base-21.2,3.7,2,'#233832');line(X-4,base-12,X-5+dir*4,base-6,'#cfaa85',2);line(X+4,base-12,X+3+dir*4,base-6,'#cfaa85',2);if(high){fill(X+8,base-8,6,4,'#d3dcd1');fill(X+8,base-5,4,2,'#758f86')}}
 official(-.48,-3.58,'umpire',1);if(a.service)official(.1,3.66,'service',-1);
 const judges=[[-6.7,-3.73],[6.7,-3.73],[-7.65,-2.59],[7.65,2.59],[-6.7,3.73],[6.7,3.73],[-1.98,-3.73],[1.98,-3.73],[-7.65,0],[7.65,0]];
 for(let i=0;i<a.lineJudges;i++)official(...judges[i],'line',judges[i][0]<0?1:-1);
 // Event-owned signage, not invented sponsor contracts. Side equipment and tournament trim.
 if(tier>=1){for(let x of [14,732]){fill(x,98,154,13,'#132e31');fill(x,98,154,1.5,accent);txt(x===14?'SHUTTLE DYNASTY':h[1]+' ARENA',x+77,108,7,'#d9e7e2',700)}for(let x of [45,823]){fill(x,448,32,11,'#182d2a');fill(x+3,450,26,3,accent+'88')}}
 if(tier>=2){fill(0,465,900,25,'#0d2421');line(0,465,900,465,accent+'75',1)}
 txt(a.stage+'  /  '+h[0],450,459,10,accent,650);
 canvas.dataset.crowd=String(occupied);canvas.dataset.officials=String(1+Number(a.service)+a.lineJudges);if(arenas199.size>=24)arenas199.delete(arenas199.keys().next().value);arenas199.set(a.key,canvas);return canvas;
}

export { createCourtRenderer315, makeCourtFrame315 };
