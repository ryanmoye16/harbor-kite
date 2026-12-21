// Harbor Kite, an original Season 3 Armor controller for battle.training.
// No imports. The arena calls draft, hello, then tick on this object.
(() => {
  'use strict';

  const F = 65536, TAU = 2 * Math.PI, R = TAU / 4096;
  const clamp = (x, a, b) => Math.max(a, Math.min(x, b));
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) / F;
  let rules, w, h, walk, points, home, center, near, roles, axisX, axisY;
  let gun, memory, flying, lastGround;

  // A shared distance map funnels paths into the *disk*, not one tile.
  // Ground units can take a different route on every approach. Roads are
  // cheaper and woods cost more. All edges are four-connected.
  function distanceMap(point) {
    const n = w * h;
    const cost = new Int32Array(n).fill(1000000);
    const next = new Int32Array(n).fill(-1);
    const head = new Int32Array(w * h * 12 + 20).fill(-1);
    let largest = 0;
    function enqueue(i, d) {
      next[i] = head[d];
      head[d] = i;
      cost[i] = d;
      if (d > largest) largest = d;
    }
    const x0 = point.x / F, y0 = point.y / F;
    const r = Math.max(1.5, point.radius / F - 1.25);
    for (let y = Math.max(0, Math.floor(y0 - r)); y <= Math.min(h - 1, y0 + r); ++y) {
      for (let x = Math.max(0, Math.floor(x0 - r)); x <= Math.min(w - 1, x0 + r); ++x) {
        if (walk[y*w + x] && (x+.5-x0)**2 + (y+.5-y0)**2 <= r*r)
          enqueue(y*w + x, 0);
      }
    }
    for (let d = 0; d <= largest; ++d) {
      for (let i = head[d]; i !== -1; i = next[i]) {
        // Every edge entering a tile has the same cost. The first
        // discovery from this increasing frontier is therefore final.
        const x = i % w;
        if (x > 0 && walk[i-1] && cost[i-1] === 1000000) enqueue(i-1,d+walk[i-1]);
        if (x+1 < w && walk[i+1] && cost[i+1] === 1000000) enqueue(i+1,d+walk[i+1]);
        if (i >= w && walk[i-w] && cost[i-w] === 1000000) enqueue(i-w,d+walk[i-w]);
        if (i+w < n && walk[i+w] && cost[i+w] === 1000000) enqueue(i+w,d+walk[i+w]);
      }
    }
    return cost;
  }

  function start(a) {
    rules = a.rules;
    gun = rules.units.missile.gun;
    w = a.map.width; h = a.map.height;
    walk = new Uint8Array(w*h);
    for (let i=0; i<w*h; ++i) {
      const vel = rules.terrainSpeed[a.map.terrain[i]];
      walk[i] = vel > 0 ? clamp(Math.round(5 * F / vel), 2, 12) : 0;
    }
    const [sx,sy] = a.map.spawns[a.side];
    home = {x:(sx+.5)*F, y:(sy+.5)*F};
    points = a.objectives.map((p,i)=>({...p,i}));
    center = points.reduce((p,q) => p.weight >= q.weight ? p:q);
    const others = points.filter(p => p!==center);
    near = others.sort((p,q) => dist(home,p)-dist(home,q))[0] || center;
    const scale = dist(center,home)*F || 1;
    axisX = (center.x-home.x)/scale;
    axisY = (center.y-home.y)/scale;
    for (const p of [center,near]) p.path = distanceMap(p);
    const lateral = p => ((p.y-home.y)*axisX-(p.x-home.x)*axisY)/F;
    const wing = Math.sign(lateral(near)) || 1;
    const g = a.units.filter(u=>u.kind==='missile').sort((a,b)=>wing*(lateral(b)-lateral(a)));
    const d = a.units.filter(u=>u.kind==='drone').sort((a,b)=>wing*(lateral(b)-lateral(a)));
    roles = {};
    for (const squad of [g,d]) squad.forEach((u,i)=>{
      roles[u.id] = {side:i ? -wing : wing, lane:i, stall:0, reverse:0, wiggle:0};
    });
    memory = {}; flying = []; lastGround = 0;
  }

  function steer(u, tx, ty, throttle, reverse = false) {
    const delta = Math.round(Math.atan2(ty-u.y/F,tx-u.x/F)/R) - u.heading;
    const turn = ((delta + (reverse ? 0 : 2048)) & 4095) - 2048;
    const rate = rules.units[u.kind].turnRate;
    return {
      id:u.id, steer: Math.round(F*clamp(turn/rate,-1,1)),
      throttle: Math.round((reverse ? -1:1) * F * throttle *
        clamp((1050 - Math.abs(turn)) / 700,0,1))
    };
  }

  function clear(x,y,dx,dy) {
    const steps = Math.ceil(Math.max(Math.abs(dx),Math.abs(dy))*4);
    let last = Math.floor(x)+w*Math.floor(y);
    for (let i=1; i<=steps; ++i) {
      const at = Math.floor(x+dx*i/steps)+w*Math.floor(y+dy*i/steps);
      if (!walk[at]) return false;
      if (Math.abs(at-last) > 1 && Math.abs(at-last)!==w) {
        if (!walk[last-last%w+at%w] || !walk[at-at%w+last%w]) return false;
      }
      last=at;
    }
    return true;
  }

  // Short lookahead, so a ground unit only smooths bends it can see through.
  function follow(u,p,role,friend) {
    const path=p.path, x=u.x/F, y=u.y/F;
    let at=Math.floor(y)*w+Math.floor(x);
    if (path[at]===0 || (dist(p,u)<p.radius/F-.75 && path[at]<20)) {
      role.stall=0;
      return {id:u.id, throttle:0};
    }
    role.stall=u.blocked ? role.stall+1 : Math.max(0,role.stall-2);
    if (role.stall>14) {
      role.reverse=13;
      role.wiggle^=1;
      role.stall=0;
    }
    if (role.reverse>0) {
      --role.reverse;
      return {id:u.id, steer:role.wiggle?F:-F, throttle:-F};
    }
    let tx=at%w+.5,ty=Math.floor(at/w)+.5;
    const horizontal = Math.abs(Math.cos(u.heading*R)) > .65;
    for (let j=0;j<6 && path[at];++j) {
      let b=at, ix=at%w;
      const sx1 = (p.x/F > ix) ? 1 : -1, sy1 = (p.y/F > Math.floor(at/w)) ? w : -w;
      const candidates=horizontal ? [sx1,sy1,-sy1,-sx1] : [sy1,sx1,-sx1,-sy1];
      for (const step of candidates) {
        if (step===-1 && ix===0 || step===1 && ix===w-1) continue;
        if (path[at+step]<path[b]) b=at+step;
      }
      if (b===at) break;
      const bx=b%w+.5, by=Math.floor(b/w)+.5;
      if (j && !clear(x,y,bx-x,by-y)) break;
      tx=bx;ty=by;at=b;
    }
    if (friend && dist(u,friend)<2.6) {
      const fx=friend.x/F-x, fy=friend.y/F-y;
      if (fx*(tx-x)+fy*(ty-y)>0) {
        const sign = role.side;
        if (clear(x,y,tx-x-fy*sign,ty-y+fx*sign)) {tx-=fy*sign; ty+=fx*sign;}
      }
    }
    return steer(u,tx,ty,1);
  }

  function observe(o) {
    for (const t of o.contacts) {
      const past=memory[t.id];
      if (past && past.hpFrac>t.hpFrac)
        flying = flying.filter(s=>s.id!==t.id || s.due>o.tick+3);
      memory[t.id]={...t,at:o.tick};
      if (t.kind!=='drone') lastGround=o.tick;
    }
    flying = flying.filter(s=>s.due>=o.tick);
  }

  // Ground units share sight. Allocate each shot against remaining HP,
  // including rounds already committed by the other unit.
  function lock(u, order, o) {
    if (u.ammo===0) return;
    let best=-Infinity, pick;
    for (const t of o.contacts) {
      const range=dist(u,t), max=gun.maxRange/F;
      if (range>max+12 || range<gun.minRange/F-.5) continue;
      const air = t.kind==='drone';
      const spec=rules.units[t.kind];
      let hp = t.hpFrac*spec.hp/F;
      for (const s of flying) if(s.id===t.id) hp-=s.damage;
      if (hp<=0) continue;
      const locked = u.lockTarget===t.id;
      const priority = {missile:155,mbt:108,artillery:85,apc:80,scout:78,engineer:61,drone:188}[t.kind]||50;
      const score=priority + (locked?Math.min(u.lockTicks,gun.lockTicks)*1.45:0)
        + (hp<=gun.damage-10 && !air ? 40:0) - 1.25*range
        - Math.max(0,range-max)*18 + (dist(t,center)<center.radius/F?15:0);
      if (score>best) {pick=t;best=score;}
    }
    if (!pick) return;
    order.target=pick.id;
    const range = dist(u,pick)*F;
    if (u.reload===0 && u.lockTarget===pick.id && u.lockTicks+1>=gun.lockTicks
      && range>=gun.minRange && range<=gun.maxRange) {
      order.fire=true;
      flying.push({id:pick.id,damage:pick.kind==='drone'?gun.damage*2:gun.damage-7,
        due:o.tick+Math.ceil(range/gun.shellSpeed)+5});
    }
  }

  // A pair of overlapping arcs keeps both wings in view. As the ground
  // units settle in the capture disks, the arcs shrink back towards cover.
  function fly(u,role,o,ally,point) {
    const t=o.tick, sign=role.side, cx=center.x/F, cy=center.y/F;
    const ax=ally ? ally.x/F : cx, ay=ally ? ally.y/F : cy;
    const far=Math.max(0,(cx-ax)*axisX+(cy-ay)*axisY);
    const reach=clamp(.3*far,2,10);
    const phase=t*.015+role.lane*1.8;
    let lead=reach+Math.cos(phase)*3;
    let offset=sign*(8+Math.sin(phase)*6);
    let tx=ax+axisX*lead-axisY*offset, ty=ay+axisY*lead+axisX*offset;
    if (point!==center && ally) {
      tx=tx*.72+cx*.28;ty=ty*.72+cy*.28;
    }
    for(const e of o.contacts) {
      if (e.kind==='drone'||e.kind==='mbt'||e.kind==='artillery') continue;
      const d=dist(u,e);
      const avoid=e.kind==='missile'?29:e.kind==='scout'?21:17;
      if(d<avoid) {
        const away=clamp((avoid-d)*1.3,0,17)/(d||1);
        tx+=(u.x-e.x)/F*away; ty+=(u.y-e.y)/F*away;
      }
    }
    const x=clamp(tx,1,w-1), y=clamp(ty,1,h-1);
    return steer(u,x,y,clamp(Math.hypot(x-u.x/F,y-u.y/F)/4,.1,1));
  }

  function play(o) {
    if (!o.canMove) return {units:[]};
    observe(o);
    const ground = o.units.filter(u=>u.alive && u.kind==='missile');
    const orders=[], goals={};
    for (const u of ground) {
      const role=roles[u.id], friend=ground.find(a=>a!==u);
      const sidePoint=role.lane===0 && friend && near!==center && dist(near,center)<33;
      let p=sidePoint?near:center;
      if(o.objectives[center.i].owner===1-o.side && sidePoint && o.tick>1520) p=center;
      if (!friend && dist(u,near)<near.radius/F && o.score[o.side]>o.score[1-o.side]
        && o.objectives[center.i].owner!==1-o.side) p=near;
      goals[role.lane]=p;
      let order;
      const cover=ground.some(g=>g.ammo>0) && o.tick<1450
        && (o.tick<780 || o.tick-lastGround<195 || o.objectives[center.i].owner===1-o.side);
      if (p===center && cover && dist(u,center)<(role.lane?24:26)) {
        order={id:u.id,throttle:0};
      } else {
        order=follow(u,p,role,friend);
      }
      lock(u,order,o);
      orders.push(order);
    }
    for (const u of o.units) if (u.alive && u.kind==='drone') {
      const role=roles[u.id];
      const guard = ground.find(g=>roles[g.id].lane===role.lane) || ground[0];
      orders.push(fly(u,role,o,guard,goals[role.lane]||center));
    }
    return {units:orders};
  }

  globalThis.controller = {
    draft() {return ['missile','missile','drone','drone'];},
    hello:start,
    tick:play
  };
})();
