import { advance, jersey, nearby, newRace } from './chaseState.js';

const ink = '#18294f', cream = '#fffdf3', gold = '#ffdb57';
function oval(c, color, x, y, rx, ry = rx) {
  c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, 2*Math.PI);
  c.fillStyle = color; c.fill();
}
function polygon(c, color, ...points) {
  c.beginPath(); c.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) c.lineTo(points[i], points[i+1]);
  c.closePath(); c.fillStyle = color; c.fill();
}
function bar(c, color, width, x, y, endX, endY) {
  c.beginPath(); c.moveTo(x,y); c.lineTo(endX,endY);
  c.lineWidth = width; c.strokeStyle = color; c.lineCap = 'round'; c.stroke();
}

// 두 시점에서 같은 말풍선의 끝이 내 모자를 가리킨다.
export function playerMarker() {
  const canvas = document.createElement('canvas');
  canvas.width = 128; canvas.height = 112;
  const c = canvas.getContext('2d');
  polygon(c, ink, 32, 72, 64, 112, 96, 72);
  bar(c, ink, 90, 46, 46, 82, 46);
  polygon(c, gold, 40, 72, 64, 102, 88, 72);
  bar(c, gold, 78, 46, 46, 82, 46);
  c.font = '900 54px system-ui, sans-serif'; c.textAlign = 'center';
  c.textBaseline = 'middle'; c.fillStyle = ink; c.fillText('나', 64, 47);
  return canvas;
}

// 원경과 노면은 크기가 바뀔 때만 그린다. 가로로 긴 창도 레인은 중앙 세 줄로 유지한다.
function landscape(c, w, h, horizon, width) {
  const sky = c.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, '#284aa6'); sky.addColorStop(.55, '#7fcaff'); sky.addColorStop(1, '#ffe3c2');
  c.fillStyle = sky; c.fillRect(0, 0, w, h);
  const r = Math.min(w*.1, horizon*.16);
  oval(c, '#fff6da4d', w*.68, horizon*.54, r*1.55);
  oval(c, '#fffadc', w*.68, horizon*.54, r);
  for (let i = 0; i < 6; i++) {
    const x = w*i/5, y = horizon * [.56,.36,.7,.78,.62,.4][i], d = w*.22;
    polygon(c, '#819fdb', x-d,horizon, x,y, x+d,horizon);
    polygon(c, '#adcaf1', x-d,horizon, x,y, x+d*.17,horizon);
    polygon(c, cream, x-d*.45,y+(horizon-y)*.45, x,y, x+d*.42,y+(horizon-y)*.42,
      x+d*.08,y+(horizon-y)*.3, x-d*.07,y+(horizon-y)*.42, x-d*.17,y+(horizon-y)*.31);
  }
  c.fillStyle = '#9ec8ea'; c.fillRect(0,horizon,w,h);
  const ice = c.createLinearGradient(0, horizon, 0, h);
  ice.addColorStop(0,'#ffffff'); ice.addColorStop(.6,'#dff6ff'); ice.addColorStop(1,'#a3d8ff');
  const mid = w/2;
  polygon(c, ice, mid-width*.16,horizon, mid+width*.16,horizon, mid+width*.61,h, mid-width*.61,h);
  for (const side of [-1,1]) {
    for (const lane of [1/3,1]) {
      bar(c, lane === 1 ? '#76adce' : '#aed6ed', Math.max(1,width*.006),
        mid+side*width*.16*lane,horizon, mid+side*width*.61*lane,h);
    }
  }
}

function track(c, w, h, horizon, width, travel, time) {
  for (let i = 0; i < 12; i++) {
    const depth = ((i + travel/4) % 12) / 12;
    const t = depth * depth, y = horizon + (h-horizon)*t;
    const half = width*(.16 + .45*t), size = Math.min(width,h)*(.018+.091*t);
    for (const side of [-1,1]) {
      const x = w/2 + side*half;
      bar(c,'#fff',size*.16,w/2+side*half/3,y,w/2+side*(half+size*.09)/3,y+size*.65);
      if (i%3 === 0) {
        const a = x+side*size*.75;
        for (let j = 0; j < 3; j++) {
          const b = size*(1-.2*j), base = y-j*size*.63;
          polygon(c,'#196b82',a-b,base,a,base-1.55*b,a+b,base);
          polygon(c,cream,a-b*.93,base-b*.31,a,base-1.7*b,a+b*.93,base-b*.31,a,base-b*.55);
        }
      } else {
        bar(c, i%3 === 1 ? '#fd5965' : '#3471c6',size*.29,x,y,x,y-size);
        oval(c, cream,x,y-size,size*.21);
      }
    }
  }
  for (let i = 0; i < 36; i++) {
    oval(c, '#ffffffcc', (i*.38197%1)*w, (i*.7123+time*(.03+.01*(i%4)))%1*h, .65+i%3*.46);
  }
}

// 캐릭터 좌표: 발바닥이 (0, 0). 두 발과 장갑은 서로 엇갈리게 움직인다.
function runner(c, color, stride, own) {
  oval(c, '#32639955', 0, 0, 14, 4);
  if (own) {
    oval(c, '#ed9827',0,0,16,5); oval(c,gold,0,0,14,4); oval(c,cream,0,0,10,2);
  }
  for (const side of [-1,1]) {
    const foot = -3 + 4*side*stride;
    bar(c,ink,6,side*4,-14,side*5,foot); bar(c,color,4,side*4,foot,side*6,foot);
  }
  c.save(); c.translate(0,-Math.abs(stride)*2);
  for (const side of [-1,1]) {
    const hand = -16-side*stride*6;
    bar(c,ink,7,side*6,-21,side*11,hand); bar(c,color,5,side*6,-21,side*11,hand);
    oval(c,ink,side*11,hand,3.7);
  }
  bar(c,ink,19,0,-20,0,-16); bar(c,color,16,0,-20,0,-16);
  bar(c,cream,3,-6,-12,6,-12);
  polygon(c,ink,-5,-25, 5,-23, 2+stride*4,-11, -4+stride*4,-13);
  bar(c,gold,4,-1,-24,stride*4,-14); bar(c,gold,5,-7,-24,7,-24);
  oval(c,ink,0,-33,12,10.5); oval(c,color,0,-35,10.5,9.5);
  bar(c,ink,7,-9,-31,9,-31); bar(c,cream,4.6,-9,-31,9,-31);
  oval(c,ink,0,-45,4.5); oval(c,cream,0,-45,3.6);
  c.restore();
}

function sled(c, color) {
  oval(c, '#32639944', 0, 29, 16, 6);
  for (const side of [-1,1]) {
    bar(c,'#ad6637',1.6,side*5,-13,side*12,22);
    bar(c,ink,4,side*12,14,side*12,32);
    bar(c,gold,2.5,side*12,15,side*12,31);
    bar(c,side > 0 ? '#ed4661':'#13b67d',12,side*6,12,side*6,19);
    bar(c,cream,2.4,side*6,7,side*6,18);
  }
  bar(c,ink,14,-9,24,9,24); bar(c,color,11,-9,24,9,24);
  bar(c,gold,3,-13,20,13,20); oval(c,gold,0,25,2.5);
}

export function createMiniRace(container, reduced) {
  const canvas = document.createElement('canvas'), backdrop = document.createElement('canvas');
  const c = canvas.getContext('2d', { alpha: false }), marker = playerMarker();
  backdrop.width = 0;
  canvas.dataset.renderer = '2d';
  canvas.setAttribute('aria-hidden', 'true');
  container.append(canvas);
  let view, rows = [], frame, last = 0, time = 0;
  function paint(now) {
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h || !view) return;
    const width = Math.min(w,h*1.65), horizon = h*.235;
    const scale = Math.min(devicePixelRatio || 1, 2, Math.sqrt(390000 / (w*h)));
    const cw = Math.floor(w*scale), ch = Math.floor(h*scale);
    if (canvas.width !== cw || canvas.height !== ch || !backdrop.width) {
      canvas.width = backdrop.width = cw; canvas.height = backdrop.height = ch;
      const bg = backdrop.getContext('2d'); bg.setTransform(cw/w,0,0,ch/h,0,0);
      landscape(bg,w,h,horizon,width);
    }
    c.setTransform(cw/w,0,0,ch/h,0,0); c.drawImage(backdrop,0,0,w,h);
    const dt = reduced ? 0 : Math.min(.1, (now-last)/1000);
    last = now; time += dt;
    const racing = advance(view, rows, now, dt, reduced);
    const own = rows[0], team = view.table.team;
    // 동작 줄이기에서는 입력으로 얻은 거리만 반영하고 시간에 따른 연출은 멈춘다.
    track(c,w,h,horizon,width,reduced ? (own.gain ?? own.dist) : own.dist,time);
    const unit = Math.min(width/100, h/(team ? 207 : 175));
    const base = h*(team ? .56 : .62);
    for (const row of rows) {
      const ahead = Math.tanh((row.dist - own.dist)/15);
      const y = base - h * (ahead > 0 ? .23 : .13)*ahead;
      const x = w/2 + row.lane*width*(.264-.076*ahead);
      const zoom = unit * (row === own ? 1 : .78-.18*ahead);
      if (racing) row.phase += dt*(6+Math.min(15,row.speed)*.42);
      const stride = racing && !reduced ? Math.sin(row.phase)*Math.min(1,row.speed/3) : 0;
      c.save(); c.translate(x,y); c.scale(zoom,zoom);
      if (team) sled(c,row.color);
      runner(c,row.color,stride,row === own);
      c.restore();
    }
    const label = Math.max(18, Math.min(56,unit*30));
    c.drawImage(marker, w/2-label/2, base-54*unit-label*.875,label,label*.875);
  }
  function tick(now) {
    if (!document.hidden && now-last >= (view.m.st === 2 ? 39 : 95)) paint(now);
    frame = requestAnimationFrame(tick);
  }
  const resize = new ResizeObserver(() => paint(performance.now()));
  resize.observe(container);
  return {
    receive(next) {
      if (newRace(view, next)) rows = [];
      const active = new Map(rows.map(row => [row.key, row]));
      rows = nearby(next.table, active, true, 3).map(({ key, lane, points }) =>
        Object.assign(active.get(key) ?? { key, phase: key % 6 }, {
          lane, points, color: jersey(next.table.team, key, !lane),
        }));
      view = next;
      if (reduced || !frame) paint(performance.now());
      if (!reduced && !frame) frame = requestAnimationFrame(tick);
    },
    dispose() { resize.disconnect(); cancelAnimationFrame(frame); canvas.remove(); },
  };
}
