import assert from 'node:assert/strict'
import {renderToStaticMarkup} from 'react-dom/server'
import {boundsFor,moveMark,resizeMark,rotateMark,rotatePoint,renderMark} from '../ui/annotationGeometry'
import type {Mark,Point,Size} from '../ui/annotationGeometry'
const size:Size={w:1920,h:1080}
const mark:Mark={id:'abc',kind:'pen',points:[{x:.3,y:.3},{x:.35,y:.4},{x:.5,y:.5}],color:'#FF0000',width:.006,text:'',comment:'',time_ms:null,frame:null,frame_rate:null}
const near=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`)
const nearPoint=(a:Point,b:Point)=>{near(a.x,b.x);near(a.y,b.y)}
const b=boundsFor(mark,size)
near(b.x,.3);near(b.y,.3);near(b.w,.2);near(b.h,.2)
const center={x:b.x+b.w/2,y:b.y+b.h/2}
const p={x:.7,y:.4}
nearPoint(rotatePoint(rotatePoint(p,center,42,size),center,-42,size),p)
const rotated=rotateMark(mark,p,rotatePoint(p,center,90,size),size)
near(rotated.rotation!,90)
const m={...mark,rotation:35}
const resizePointer=rotatePoint({x:.6,y:.65},center,35,size)
const resized=resizeMark(m,'se',resizePointer,size)
const newBounds=boundsFor(resized,size),newCenter={x:newBounds.x+newBounds.w/2,y:newBounds.y+newBounds.h/2}
nearPoint(rotatePoint(resized.points[0],newCenter,35,size),rotatePoint(mark.points[0],center,35,size))
nearPoint(rotatePoint(resized.points[2],newCenter,35,size),resizePointer)
near((resized.points[1].x-resized.points[0].x)/newBounds.w,.25)
near((resized.points[1].y-resized.points[0].y)/newBounds.h,.5)
assert.ok(moveMark(m,99,-99,size).points.every(q=>q.x>=0&&q.x<=1&&q.y>=0&&q.y<=1))
const text:Mark={...mark,kind:'text',points:[{x:.2,y:.2},{x:.5,y:.4}],text:'سلام\nHello',font_size:.035,rotation:12}
const rendered=renderToStaticMarkup(<svg>{renderMark(text,size)}</svg>)
assert.match(rendered,/<foreignObject/);assert.match(rendered,/white-space:pre-wrap/);assert.match(rendered,/سلام/);assert.match(rendered,/rotate\(12 /)
const flatText={...text,rotation:0};const wider=resizeMark(flatText,'e',{x:.62,y:.3},size);assert.ok(wider.font_size!>flatText.font_size!);const narrower=resizeMark(flatText,'w',{x:.35,y:.3},size);assert.ok(narrower.font_size!<flatText.font_size!);
const legacy:Mark={...text,points:[text.points[0]],rotation:undefined,font_size:undefined}
assert.match(renderToStaticMarkup(<svg>{renderMark(legacy,size)}</svg>),/<text/);assert.equal(resizeMark(legacy,'se',{x:.6,y:.5},size).points.length,2)
console.log('annotation geometry and rendering tests passed')
