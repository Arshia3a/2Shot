import test from 'node:test'
import assert from 'node:assert/strict'
import {selectGrid,gridKey,groupSelectedPreviewIds} from '../ui/shotSelection.ts'
const ordered=['a','b','c','d'],p=(shot,column)=>({shot,column})
test('plain click selects exactly one; Ctrl toggles independently',()=>{
 let s=selectGrid(new Set(),null,p('b',1),ordered,false,false)
 s=selectGrid(s,p('b',1),p('d',3),ordered,false,true)
 assert.deepEqual([...s],['b:1','d:3'])
 s=selectGrid(s,p('d',3),p('b',1),ordered,false,true)
 assert.deepEqual([...s],['d:3'])
})
test('Shift selects rectangle including anchor and rows across pages',()=>{
 assert.deepEqual([...selectGrid(new Set(),p('b',1),p('d',2),ordered,true,false)],['b:1','b:2','c:1','c:2','d:1','d:2'])
 assert.deepEqual([...selectGrid(new Set(['a:3']),p('b',-1),p('d',-1),ordered,true,true)],['a:3','b:-1','c:-1','d:-1'])
})
test('one grouped shot per selected row, selected stage primary, include other versions',()=>{
 const stages=[{column:0,ids:['layout','layout-old']},{column:1,ids:[]},{column:2,ids:['render']},{column:3,ids:[]}]
 assert.deepEqual(groupSelectedPreviewIds(new Set(['a:0']),'a',stages),['layout','layout-old','render'])
 assert.deepEqual(groupSelectedPreviewIds(new Set(['a:-1']),'a',stages),['render','layout','layout-old'])
 assert.deepEqual(groupSelectedPreviewIds(new Set(['a:1']),'a',stages),[])
 assert.deepEqual(groupSelectedPreviewIds(new Set(['b:-1']),'a',stages),[])
})
