import {boundsFor,rotatePoint,moveMark,type Mark,type Point,type Size} from './annotationGeometry'
export function marqueeHits(m:Mark,a:Point,b:Point,size:Size){
 const box=boundsFor(m,size),center={x:box.x+box.w/2,y:box.y+box.h/2}
 const corners=[{x:box.x,y:box.y},{x:box.x+box.w,y:box.y},{x:box.x,y:box.y+box.h},{x:box.x+box.w,y:box.y+box.h}].map(p=>rotatePoint(p,center,m.rotation||0,size))
 const xs=corners.map(p=>p.x),ys=corners.map(p=>p.y)
 return Math.max(...xs)>=Math.min(a.x,b.x)&&Math.min(...xs)<=Math.max(a.x,b.x)&&Math.max(...ys)>=Math.min(a.y,b.y)&&Math.min(...ys)<=Math.max(a.y,b.y)
}
export function moveSelection(marks:Mark[],dx:number,dy:number,size:Size){
 if(!marks.length)return []
 const pts=marks.flatMap(m=>m.points)
 const x=Math.max(-Math.min(...pts.map(p=>p.x)),Math.min(1-Math.max(...pts.map(p=>p.x)),dx))
 const y=Math.max(-Math.min(...pts.map(p=>p.y)),Math.min(1-Math.max(...pts.map(p=>p.y)),dy))
 return marks.map(m=>moveMark(m,x,y,size))
}
