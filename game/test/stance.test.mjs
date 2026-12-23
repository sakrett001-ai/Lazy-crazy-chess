import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createFighter} from '../src/cast.mjs';
import {duelPlan} from '../src/action.mjs';
import {balance} from '../src/balance.mjs';
import {dressRook,unpackRooks} from '../src/rooks.mjs';
import {METRES} from '../src/flight.mjs';

const data=gunzipSync(readFileSync(new URL('../assets/rooks.bin.gz',import.meta.url)));
const suits=unpackRooks(data.buffer.slice(data.byteOffset,data.byteOffset+data.length));
const pair=(hd,flip)=>(flip?['b','w']:['w','b']).map(c=>{
 const fighter=createFighter('r',c);
 return hd?dressRook(fighter,suits[c]):fighter;
});
test('Every attacking rook braces at impact across both move orders, seven distances and either suit',t=>{
 let count=0,attenuated=0,min=Infinity;
 for(const flip of [false,true]){
  const light=pair(false,flip),hd=pair(true,flip);
  for(const variant of [0,1])for(let distance=1;distance<=7;distance++){
   const p=duelPlan('r','r',distance,variant);
   const blows=p.events.filter(e=>e.style&&!['dodge','feint'].includes(e.kind));
   let first;
   for(const actors of [light,hd,light]){
    const snapshot=[];
    for(const e of blows){
     p.sample(e.at,...actors);
     const f=actors[e.side===1?0:1],q=balance(f);
     snapshot.push([e.power,e.transmission,q.margin,...q.center.toArray()]);
     if(first&&actors===light)continue;
     const label=[f.color,distance,variant,e.kind,actors===hd?'HD':'SD'].join(' ');
     assert.ok(q.feet.every(x=>x.plant),label);
     assert.ok(q.margin>0,label+' margin '+q.margin);
     min=Math.min(min,q.margin);
     assert.ok(e.transmission>=.62&&e.transmission<=1);
     if(e.transmission<1)attenuated++;
     count++;
    }
    if(actors===light){
     if(first)assert.deepEqual(snapshot,first);
     first=snapshot;
    }
   }
  }
 }
 t.diagnostic(JSON.stringify({count,attenuated,min_cm:100*METRES*min}));
 assert.equal(count,336);
 assert.ok(attenuated>0);
});
