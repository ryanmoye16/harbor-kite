import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { recentSets, summarize, report } from './report.mjs';

const fixture = (id, winner, extra={}) => ({
  id, ladder:'public', status:'done', a:{bot:'harbor-kite'}, b:{bot:'visitor'},
  games:[{swap:false},{swap:true}], winner, ...extra
});
test('swapping sides does not turn a drawn set into two wins',()=>{
  const records=[fixture('X',0),fixture('Y',null),fixture('Z',0,{a:{bot:'second'},b:{bot:'harbor-kite'}})];
  assert.deepEqual(summarize('harbor-kite',records),
    {won:1,lost:1,tied:1,halves:6,sample:3,opponents:2});
});
test('ignore unranked, unfinished, unrelated and duplicate matches, stop a repeated cursor',async()=>{
  const pages=[
    {matches:[fixture('X',0), fixture('Y',1,{status:'running'}),fixture('Z',0,{ladder:'test'})],next_before:21},
    {matches:[fixture('X',0),fixture('Q',1),fixture('U',null,{a:{bot:'other'}})],next_before:21}
  ];
  let count=0;
  const matches=await recentSets('harbor-kite',100,async url=>{
    if(count===1) assert.match(url,/before=21/);
    return pages[count++];
  });
  assert.deepEqual(matches.map(m=>m.id),['X','Q']);
  assert.equal(count,2);
});
test('rating belongs to the active version, history can cover older versions',async()=>{
  const mock = async path=> path.startsWith('bots/') ? {
    theater:'armor',name:path.slice(5),
    versions:[{active:false,rating:1900},{active:true,rating:path.endsWith('kite')?1100:900,games:1,label:'one'}]
  } : {matches:[fixture('a',0),fixture('b',null)]};
  const r=await report('harbor-kite',100,mock);
  assert.equal(r.ratingDifference,200);
  assert.equal(r.active.sets,1);
  assert.equal(r.recentPublicSetsAcrossVersions.sample,2);
  await assert.rejects(report('../other',100,mock),/Usage/);
});
test('an empty ladder and a missing version cannot masquerade as a score',async()=>{
  assert.deepEqual(await recentSets('harbor-kite',1,async()=>({matches:[]})),[]);
  await assert.rejects(report('harbor-kite',1,async()=>({versions:[],matches:[]})),/active Armor/);
});
test('the controller stays idle during startup and produces bounded integer orders',()=>{
  const src=readFileSync(new URL('./controller.js', import.meta.url),'utf8');
  const bot=new Function(src+'; return globalThis.controller;')();
  const F=65536;
  const point=(x,y,weight)=>({x:x*F,y:y*F,radius:4*F,weight,owner:null});
  const h={side:0,map:{width:64,height:64,spawns:[[8,32],[55,31]],terrain:Array(4096).fill(0)},
    objectives:[point(32,32,4),point(14,14,1),point(50,50,1)],
    rules:{terrainSpeed:{0:F,8:0},units:{
      missile:{gun:{lockTicks:50,minRange:6*F,maxRange:40*F,shellSpeed:1.5*F,damage:70},turnRate:34,hp:90},
      drone:{turnRate:137,hp:30}
    }}};
  for(let y=8;y<36;y++) h.map.terrain[y*64+20]=8;
  h.units=bot.draft(h).map((kind,i)=>({kind,id:i+1,alive:true,ammo:6,reload:0,
    x:8*F,y:(29+i*2)*F,heading:0,lockTarget:0,lockTicks:0}));
  bot.hello(h);
  const o={...h,tick:20,canMove:false,contacts:[],score:[0,0]};
  assert.deepEqual(bot.tick(o),{units:[]});
  for(const tick of [80,490,1100,1525,2200,4700]) {
    const orders=bot.tick({...o,tick,canMove:true}).units;
    assert.equal(orders.length,4);
    for (const order of orders) for (const key of ['steer','throttle']) {
      const v=order[key]??0;
      assert.ok(Number.isInteger(v) && Math.abs(v)<=F);
    }
  }
});
