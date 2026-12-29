import test from 'node:test'
import assert from 'node:assert/strict'
import {ReviewAutosave} from '../ui/reviewAutosave.ts'
test('serial autosave does not overwrite edits while a request is pending',async()=>{
 let state={draft:'first',base:'',revision:0},requests=[],release
 const q=new ReviewAutosave(()=>state,(d,r)=>{requests.push([d,r]);return requests.length===1?new Promise(resolve=>release=resolve):Promise.resolve(r+1)},(base,revision)=>{state={...state,base,revision}},()=>assert.fail('save failed'),(a,b)=>a===b)
 const p=q.flush();await Promise.resolve();state={...state,draft:'second'}
 assert.equal(q.flush(),p);release(1);assert.equal(await p,true);assert.deepEqual(requests,[['first',0],['second',1]]);assert.equal(state.base,'second')
})
test('conflict holds local work and retries only after explicit reset',async()=>{
 let state={draft:'local',base:'',revision:2},calls=0,errors=0
 const q=new ReviewAutosave(()=>state,async()=>{calls++;throw Error('conflict')},()=>{},()=>errors++,(a,b)=>a===b)
 assert.equal(await q.flush(),false);assert.equal(await q.flush(),false);assert.equal(calls,1);assert.equal(errors,1);assert.equal(state.draft,'local');q.reset();await q.flush();assert.equal(calls,2)
})
