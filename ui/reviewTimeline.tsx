import React,{useEffect,useMemo,useRef,useState} from 'react'
import type {Mark} from './annotationGeometry'

export const frameAt=(time:number,fps:number,total:number)=>Math.max(0,Math.min(Math.max(0,total-1),Math.round(time*fps/1000)))
export const frameSeek=(frame:number,fps:number)=>(frame+.1)*1000/fps
export function markedFrames(marks:Mark[],fps:number,total:number){
 return new Set(marks.filter(m=>m.time_ms!==null).map(m=>frameAt(m.time_ms!,fps,total)))
}
export function ReviewFrameStrip({duration,fps,ms,marks,seek}:{duration:number;fps:number|null;ms:number;marks:Mark[];seek:(time:number)=>void}){
 const count=fps&&duration>0?Math.max(1,Math.round(duration*fps/1000)):0
 const current=fps?frameAt(ms,fps,count):0
 const [zoom,setZoom]=useState(10),[page,setPage]=useState(0)
 const windowSize=240,first=Math.min(page*windowSize,Math.max(0,count-1)),last=Math.min(count,first+windowSize)
 const markerSet=useMemo(()=>fps?markedFrames(marks,fps,count):new Set<number>(),[marks,fps,count])
 const strip=useRef<HTMLDivElement>(null)
 useEffect(()=>{if(count&&(current<first||current>=last))setPage(Math.floor(current/windowSize))},[current,count,first,last])
 useEffect(()=>{const el=strip.current,active=el?.querySelector<HTMLElement>('[aria-current=true]');if(el&&active){const x=active.offsetLeft-el.offsetLeft;if(x<el.scrollLeft||x+active.offsetWidth>el.scrollLeft+el.clientWidth)el.scrollLeft=Math.max(0,x-el.clientWidth/2)}},[current,first,zoom])
 return <section className="review-frame-strip" aria-label="Annotation frame timeline">
  <div className="review-strip-header"><strong>{count?('Frame '+(current+1)+' / '+count):'Frame timeline'}</strong><span className="review-mark-legend"><i/> Correction present</span>
   {!!count&&<><button type="button" disabled={first===0} onClick={()=>{const f=Math.max(0,first-windowSize);setPage(Math.floor(f/windowSize));seek(frameSeek(f,fps!))}} aria-label="Previous frame page">‹</button><button type="button" disabled={last>=count} onClick={()=>{setPage(Math.floor(last/windowSize));seek(frameSeek(last,fps!))}} aria-label="Next frame page">›</button><label>Zoom <select aria-label="Frame timeline zoom" value={zoom} onChange={e=>setZoom(Number(e.target.value))}><option value={6}>Compact</option><option value={10}>Normal</option><option value={20}>Large</option></select></label></>}
  </div>
  {count>0?<div className="review-strip-scroll" ref={strip}><div className="review-strip-frames" style={{gridTemplateColumns:'repeat('+(last-first)+', minmax('+zoom+'px, 1fr))'}}>
   {Array.from({length:last-first},(_,i)=>first+i).map(f=><button type="button" aria-label={'Frame '+f+(markerSet.has(f)?' · annotated':'')} title={'Frame '+f+' · '+(f/fps!).toFixed(3)+'s'+(markerSet.has(f)?' · correction':'')} aria-current={f===current?'true':undefined} className={(markerSet.has(f)?'annotated ':'')+(f%10===0?'tick':'')} key={f} onClick={()=>seek(frameSeek(f,fps!))}>{f%10===0?f:''}</button>)}
  </div></div>:<small>Enter the video's actual constant FPS to enable every frame cell.</small>}
  <input aria-label="Video time" type="range" min="0" max={Math.max(1,duration)} step="1" value={Math.min(ms,duration)} disabled={!duration} onChange={e=>seek(e.target.valueAsNumber)}/>
 </section>
}
