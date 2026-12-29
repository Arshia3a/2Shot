import assert from 'node:assert/strict'
import {marqueeHits,moveSelection} from '../ui/annotationSelection'
import type {Mark} from '../ui/annotationGeometry'
const m:Mark={id:'one',kind:'pen',points:[{x:.1,y:.2},{x:.2,y:.3}],color:'#ff0000',width:.006,text:'',comment:'',time_ms:null,frame:null,frame_rate:null}
const second={...m,id:'two',points:[{x:.5,y:.6},{x:.7,y:.8}],rotation:15}
const size={w:1920,h:1080}
assert.ok(marqueeHits(m,{x:0,y:0},{x:.4,y:.4},size));assert.ok(!marqueeHits(second,{x:0,y:0},{x:.4,y:.4},size))
assert.ok(marqueeHits(m,{x:.9,y:.9},{x:0,y:0},size));assert.ok(marqueeHits(second,{x:.9,y:.9},{x:0,y:0},size))
const moved=moveSelection([m,second],1,1,size)
assert.ok(Math.abs(moved[0].points[0].x-.4)<1e-9);assert.ok(Math.abs(moved[1].points[1].x-1)<1e-9)
assert.ok(Math.abs((moved[1].points[0].x-moved[0].points[0].x)-.4)<1e-9)
console.log('Marquee selection and preserved group spacing passed')
