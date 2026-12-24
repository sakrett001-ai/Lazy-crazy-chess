import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {measure} from '../scripts/fencing-report.mjs';

const report=await measure(fileURLToPath(new URL('../',import.meta.url)));
test('HD guard engages on both planted feet and the first recovery leaves the line',()=>{
 const {entry,afterBlock,firstHit_s,release_s,finish_s}=report;
 assert.ok(entry.doubleSupport&&entry.pivotTravel_cm<.01);
 assert.ok(entry.minLead_cm>23&&entry.shoulderSweep_deg>4&&entry.shoulderSweep_deg<10);
 assert.ok(afterBlock.lateralRange_cm>25&&afterBlock.lateralRange_cm<40);
 assert.deepEqual([firstHit_s,release_s,finish_s].map(t=>Math.round(t*1000)),[1175,2132,7405]);
});
test('HD press rises out of compression, then brakes without losing the shield lock',()=>{
 const p=report.press;
 assert.equal(p.samples,80);
 assert.ok(p.range_cm>5&&p.range_cm<10);
 assert.ok(p.peakAt_s-p.start_s>.26&&p.peakAt_s-p.start_s<.48);
 assert.ok(p.brake_cm>3&&p.travel_cm>65&&p.travel_cm<66);
 assert.ok(p.bossGap_mm<1);
});
