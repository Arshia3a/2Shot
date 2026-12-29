import test from 'node:test'
import assert from 'node:assert/strict'
import {frameClock,indexAt,timeAt} from '../ui/videoTiming.ts'
test('direct video attachment without saved FPS gets a usable timeline immediately',()=>{
 const fallback=frameClock(5000,null,null)
 assert.equal(fallback.count,120); assert.equal(fallback.estimated,true);assert.equal(fallback.exactRate,null)
 const clock=frameClock(5000,null,{fps:24,frame_count:120,duration_ms:5000,exact:true,timestamps_ms:null,source:'container'})
 assert.equal(clock.count,120);assert.equal(clock.estimated,false);assert.equal(clock.exactRate,24)
 for(const f of [0,1,2,48,119])assert.equal(indexAt(timeAt(f,clock),clock),f)
})
test('VFR uses actual source timestamps, not a fabricated frame rate',()=>{
 const clock=frameClock(100,null,{fps:null,frame_count:4,duration_ms:100,exact:false,timestamps_ms:[0,12,49,72],source:'container'})
 assert.equal(clock.count,4);assert.equal(clock.exactRate,null);assert.equal(clock.estimated,false)
 for(let i=0;i<clock.count;i++)assert.equal(indexAt(timeAt(i,clock),clock),i)
 assert.equal(indexAt(65,clock),2)
})
