import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {measure} from '../scripts/stride-report.mjs';

test('HD rook leads with the hip and then the knee, then steps through into a shield-side plant',async()=>{
 const rows=await measure(fileURLToPath(new URL('../',import.meta.url)),[1,2,3,4,5,6,7],['wb','bw']);
 assert.equal(rows.length,14);
 for(const {distance,steps,defenderSteps,lateSpeed_m_s} of rows){
  assert.equal(steps.length,distance<=3?2:distance<=5?3:4);
  assert.equal(defenderSteps,0);
  assert.equal(steps.at(-1).foot,'left');
  for(const [i,s] of steps.entries()){
   assert.notEqual(s.foot,steps[i-1]?.foot);
   assert.ok(s.hipLead_ms>s.kneeLead_ms&&s.kneeLead_ms>=20);
   assert.ok(s.hipLead_ms>=45&&s.hipLead_ms<125);
   assert.ok(s.advance_m>(distance===5?.50:.34));
  }
  if(distance===5)assert.ok(lateSpeed_m_s>1.35);
 }
});
