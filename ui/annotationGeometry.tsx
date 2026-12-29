import React from 'react'

export type Point={x:number,y:number}
export type Size={w:number,h:number}
export type Bounds={x:number,y:number,w:number,h:number}
export type Kind='pen'|'arrow'|'rect'|'ellipse'|'text'
export type Handle='nw'|'n'|'ne'|'e'|'se'|'s'|'sw'|'w'
export type Mark={id:string,kind:Kind,points:Point[],color:string,width:number,text:string,comment:string,time_ms:number|null,frame:number|null,frame_rate:number|null,rotation?:number|null,font_size?:number|null}

const clamp=(n:number,min=0,max=1)=>Math.max(min,Math.min(max,n))
const finite=(n:number)=>Number.isFinite(n)?n:0
const angle=(degrees:number)=>((degrees+180)%360+360)%360-180
const centerFor=(b:Bounds):Point=>({x:b.x+b.w/2,y:b.y+b.h/2})
const minSize=(size:Size)=>Math.min(size.w,size.h)
export function fontSizeFor(mark:Mark,size:Size):number{
 return (mark.font_size??Math.max(mark.width*5,.027))*minSize(size)
}
const minimum=(size:Size):Size=>({w:.004*minSize(size)/size.w,h:.004*minSize(size)/size.h})

/** Selection bounds are unrotated and normalized to the media, not to CSS pixels. */
export function boundsFor(mark:Mark,size:Size):Bounds{
 const a=mark.points[0]??{x:0,y:0}
 if(mark.kind==='text'&&mark.points.length===1){
   // Original text was an SVG baseline anchor. Estimate its visual bounds without
   // relying on a browser canvas, which would make saved geometry device-dependent.
   const f=fontSizeFor(mark,size),lines=mark.text.split('\n')
   const w=Math.max(f,Math.max(...lines.map(l=>Array.from(l).length))*f*.62)/size.w
   const h=f*(1+Math.max(0,lines.length-1)*1.2)/size.h
   return {x:a.x,y:a.y-f*.85/size.h,w,h}
 }
 const xs=mark.points.map(p=>p.x),ys=mark.points.map(p=>p.y)
 let x=Math.min(...xs),y=Math.min(...ys),w=Math.max(...xs)-x,h=Math.max(...ys)-y
 if(!Number.isFinite(x))return {x:0,y:0,w:0,h:0}
 const m=minimum(size)
 // A perfectly straight pen stroke or arrow remains selectable on both axes.
 if(w<m.w){x-= (m.w-w)/2;w=m.w}
 if(h<m.h){y-= (m.h-h)/2;h=m.h}
 return {x,y,w,h}
}
export function rotatePoint(p:Point,center:Point,degrees:number,size:Size):Point{
 const a=degrees*Math.PI/180,c=Math.cos(a),s=Math.sin(a)
 const dx=(p.x-center.x)*size.w,dy=(p.y-center.y)*size.h
 return {x:center.x+(c*dx-s*dy)/size.w,y:center.y+(s*dx+c*dy)/size.h}
}
export function rotationTransform(mark:Mark,size:Size):string|undefined{
 if(!mark.rotation)return undefined
 const c=centerFor(boundsFor(mark,size))
 return 'rotate('+mark.rotation+' '+c.x*size.w+' '+c.y*size.h+')'
}

function fit(points:Point[]):Point[]{
 // Translate the entire unrotated geometry to stay in the media. In an extreme
 // resize wider than the media, reduce the affected axis before translating it.
 const xs=points.map(p=>p.x),ys=points.map(p=>p.y),x=Math.min(...xs),y=Math.min(...ys)
 const w=Math.max(...xs)-x,h=Math.max(...ys)-y
 const sx=w>1?1/w:1,sy=h>1?1/h:1
 const ox=clamp(x,0,Math.max(0,1-w*sx)),oy=clamp(y,0,Math.max(0,1-h*sy))
 return points.map(p=>({x:clamp(ox+(p.x-x)*sx),y:clamp(oy+(p.y-y)*sy)}))
}

export function moveMark(mark:Mark,dx:number,dy:number,_size:Size):Mark{
 const xs=mark.points.map(p=>p.x),ys=mark.points.map(p=>p.y)
 dx=clamp(finite(dx),-Math.min(...xs),1-Math.max(...xs));dy=clamp(finite(dy),-Math.min(...ys),1-Math.max(...ys))
 return {...mark,points:mark.points.map(p=>({x:clamp(p.x+dx),y:clamp(p.y+dy)}))}
}

/** Resize in mark-local axes. The opposite handle stays stationary in screen space
 * except when clamped to the media boundary. Pen points scale with their box.
 */
export function resizeMark(mark:Mark,handle:Handle,pointer:Point,size:Size):Mark{
 const b=boundsFor(mark,size),oldCenter=centerFor(b),r=mark.rotation??0
 const p=rotatePoint(pointer,oldCenter,-r,size),minimumSize=minimum(size)
 let left=b.x,right=b.x+b.w,top=b.y,bottom=b.y+b.h
 if(handle.includes('w'))left=Math.min(p.x,right-minimumSize.w)
 if(handle.includes('e'))right=Math.max(p.x,left+minimumSize.w)
 if(handle.includes('n'))top=Math.min(p.y,bottom-minimumSize.h)
 if(handle.includes('s'))bottom=Math.max(p.y,top+minimumSize.h)
 const newBounds={x:left,y:top,w:right-left,h:bottom-top}
 const localCenter=centerFor(newBounds),newCenter=rotatePoint(localCenter,oldCenter,r,size)
 const offset={x:newCenter.x-localCenter.x,y:newCenter.y-localCenter.y}
 const points=mark.kind==='text'&&mark.points.length===1?[{x:b.x,y:b.y},{x:b.x+b.w,y:b.y+b.h}]:mark.points
 const scaled=points.map(q=>({
   x:offset.x+left+(q.x-b.x)/Math.max(b.w,1e-9)*newBounds.w,
   y:offset.y+top+(q.y-b.y)/Math.max(b.h,1e-9)*newBounds.h
 }))
 const sx=newBounds.w/b.w,sy=newBounds.h/b.h
 const factor=handle==='e'||handle==='w'?sx:handle==='n'||handle==='s'?sy:Math.sqrt(sx*sy)
 return {...mark,points:fit(scaled),...(mark.kind==='text'?{font_size:clamp(fontSizeFor(mark,size)/minSize(size)*factor,.005,.3)}:{})}
}

/** Pointer angles must be measured in the media's pixel axes, not normalized axes. */
export function rotateMark(mark:Mark,start:Point,pointer:Point,size:Size):Mark{
 const c=centerFor(boundsFor(mark,size))
 const a=(p:Point)=>Math.atan2((p.y-c.y)*size.h,(p.x-c.x)*size.w)
 return {...mark,rotation:angle((mark.rotation??0)+(a(pointer)-a(start))*180/Math.PI)}
}

/** Shared non-destructive mark renderer for the review editor and playlists. */
export function renderMark(mark:Mark,size:Size):React.ReactNode{
 const pts=mark.points.map(p=>({x:p.x*size.w,y:p.y*size.h})),a=pts[0],b=pts[pts.length-1]
 if(!a||!b)return null
 const s=mark.width*minSize(size),common={stroke:mark.color,strokeWidth:s,fill:'none',strokeLinecap:'round' as const,strokeLinejoin:'round' as const}
 let shape:React.ReactNode
 if(mark.kind==='pen')shape=<polyline {...common} points={pts.map(p=>p.x+','+p.y).join(' ')}/>
 else if(mark.kind==='rect')shape=<rect {...common} x={Math.min(a.x,b.x)} y={Math.min(a.y,b.y)} width={Math.abs(a.x-b.x)} height={Math.abs(a.y-b.y)}/>
 else if(mark.kind==='ellipse')shape=<ellipse {...common} cx={(a.x+b.x)/2} cy={(a.y+b.y)/2} rx={Math.abs(a.x-b.x)/2} ry={Math.abs(a.y-b.y)/2}/>
 else if(mark.kind==='arrow'){
   const ang=Math.atan2(b.y-a.y,b.x-a.x),l=Math.max(s*4,minSize(size)*.02)
   shape=<g><line {...common} x1={a.x} y1={a.y} x2={b.x} y2={b.y}/><polyline {...common} points={[[b.x-l*Math.cos(ang-.55),b.y-l*Math.sin(ang-.55)],[b.x,b.y],[b.x-l*Math.cos(ang+.55),b.y-l*Math.sin(ang+.55)]].map(p=>p.join(',')).join(' ')}/></g>
 }else if(pts.length===1){
   const f=fontSizeFor(mark,size)
   shape=<text x={a.x} y={a.y} fontSize={f} fontWeight="600" fontFamily="Vazirmatn, system-ui, sans-serif" fill={mark.color}>{mark.text.split('\n').map((line,i)=><tspan key={i} x={a.x} dy={i?f*1.2:0}>{line}</tspan>)}</text>
 }else {
   const x=Math.min(a.x,b.x),y=Math.min(a.y,b.y),w=Math.max(.01,Math.abs(a.x-b.x)),h=Math.max(.01,Math.abs(a.y-b.y))
   shape=<foreignObject x={x} y={y} width={w} height={h} className="annotation-text-box">
     <div dir="auto" className="annotation-text" style={{color:mark.color,fontFamily:'Vazirmatn, system-ui, sans-serif',fontSize:fontSizeFor(mark,size),fontWeight:600,lineHeight:1.18,whiteSpace:'pre-wrap',overflowWrap:'anywhere',overflow:'hidden',width:'100%',height:'100%',boxSizing:'border-box',background:'transparent',pointerEvents:'none'}}>{mark.text}</div>
   </foreignObject>
 }
 return <g transform={rotationTransform(mark,size)}>{shape}</g>
}
