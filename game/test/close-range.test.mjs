import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createFighter} from '../src/cast.mjs';
import {duelPlan} from '../src/action.mjs';
import {dressRook,unpackRooks} from '../src/rooks.mjs';
import {METRES} from '../src/flight.mjs';

test('HD defender holds through the charge and second elbow, winner steps into the finish and stays planted',t=>{
 const raw=gunzipSync(readFileSync(new URL('../assets/rooks.bin.gz',import.meta.url)));
 const suits=unpackRooks(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length));
 const [a,b]=['w','b'].map(c=>dressRook(createFighter('r',c),suits[c]));
 const plan=duelPlan('r','r',5,1);
 plan.sample(0,a,b);
 const beats=plan.events.filter(e=>e.style),first=beats[0].at;
 const elbow=beats.find(e=>e.kind==='elbow').at,rise=beats.find(e=>e.rising).at;
 const counter=beats.find(e=>e.riposte).at;
 const anchors=f=>f.support.map(d=>f.root.localToWorld(d.pivot.clone()));
 for(const [f,start,end] of [[b,0,first],[b,elbow,rise],[a,plan.finish,plan.duration]]){
  plan.sample(start,a,b);
  const base=anchors(f);
  for(let i=0;i<=Math.ceil((end-start)*120);i++){
   plan.sample(Math.min(start+i/120,end),a,b);
   assert.ok(f.support.every(d=>d.plant));
   anchors(f).forEach((p,j)=>assert.ok(p.distanceTo(base[j])<1e-7));
  }
 }
 // Check the actual animation, including any retargeted recovery tracks.
 plan.sample(counter,a,b);
 const base=anchors(a),lands=[0,0];
 let last=[true,true];
 for(let i=1;i<=Math.ceil((plan.finish-counter)*120);i++){
  plan.sample(Math.min(counter+i/120,plan.finish),a,b);
  const current=a.support.map(d=>d.plant);
  current.forEach((p,j)=>{if(p&&!last[j])lands[j]++});
  last=current;
 }
 const lengths=anchors(a).map((p,j)=>p.distanceTo(base[j])*METRES);
 assert.deepEqual(lands,[1,1]);
 assert.ok(lengths.every(x=>x>.60));
 t.diagnostic('Closing transfers in metres '+lengths.map(x=>x.toFixed(3)).join(' / '));
});
