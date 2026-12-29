import React,{useEffect,useMemo,useRef,useState} from 'react'
import type {Mark} from './annotationGeometry'
import {indexAt,timeAt,frameLabel,type FrameClock} from './videoTiming'
export const frameAt=(time:number,fps:number,total:number)=>Math.max(0,Math.min(Math.max(0,total-1),Math.round(time*fps/1000)))
export const frameSeek=(frame:number,fps:number)=>(frame+.1)*1000/fps
export function markedFrames(marks:Mark[],clock:FrameClock){return new Set(marks.filter(m=>m.time_ms!==null).map(m=>indexAt(m.time_ms!,clock)))}
export function ReviewFrameStrip({duration,clock,ms,marks,seek,loading}:{duration:number;clock:FrameClock;ms:number;marks:Mark[];seek:(time:number)=>void;loading?:boolean}){
 const count=clock.count,current=indexAt(ms,clock)
 const [zoom,setZoom]=useState(6),[page,setPage]=useState(0)
 const windowSize=300,first=Math.min(page*windowSize,Math.max(0,count-1)),last=Math.min(count,first+windowSize)
 const markerSet=useMemo(()=>markedFrames(marks,clock),[marks,clock.count,clock.fps,clock.timestamps])
 const strip=useRef<HTMLDivElement>(null)
 useEffect(()=>{if(count&&(current<first||current>=last))setPage(Math.floor(current/windowSize))},[current,count,first,last])
 useEffect(()=>{const el=strip.current,active=el?.querySelector<HTMLElement>('[aria-current=true]');if(el&&active){const x=active.offsetLeft-el.offsetLeft;if(x<el.scrollLeft||x+active.offsetWidth>el.scrollLeft+el.clientWidth)el.scrollLeft=Math.max(0,x-el.clientWidth/2)}},[current,first,zoom])
 return <section className="review-frame-strip" aria-label="Annotation frame timeline">
  <div className="review-strip-header"><strong>{count?('Frame '+(current+1)+' / '+count):'Frame timeline'}</strong><small>{loading?'Reading video frame rate…':frameLabel(clock)}</small>
   {!!count&&<><button type="button" disabled={first===0} onClick={()=>{const f=Math.max(0,first-windowSize);setPage(Math.floor(f/windowSize));seek(timeAt(f,clock))}} aria-label="Previous frame page">‹</button><button type="button" disabled={last>=count} onClick={()=>{setPage(Math.floor(last/windowSize));seek(timeAt(last,clock))}} aria-label="Next frame page">›</button><label>Zoom <select aria-label="Frame timeline zoom" value={zoom} onChange={e=>setZoom(Number(e.target.value))}><option value={6}>Compact</option><option value={10}>Normal</option><option value={20}>Large</option></select></label></>}
  </div>
  {count>0?<div className="review-strip-scroll" ref={strip}><div className="review-strip-frames" style={{gridTemplateColumns:'repeat('+(last-first)+', minmax('+zoom+'px, 1fr))'}}>
   {Array.from({length:last-first},(_,i)=>first+i).map(f=><button type="button" aria-label={'Frame '+f+(markerSet.has(f)?' · annotated':'')} title={'Frame '+f+' · '+(timeAt(f,clock)/1000).toFixed(3)+'s'+(markerSet.has(f)?' · correction':'')} aria-current={f===current?'true':undefined} className={(markerSet.has(f)?'annotated ':'')+(f%10===0?'tick':'')} key={f} onClick={()=>seek(timeAt(f,clock))}>{f%10===0?f:''}</button>)}
  </div></div>:<small>Loading video…</small>}
 </section>
}
