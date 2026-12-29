import React,{useEffect,useRef,useState} from 'react'
import type {Item} from './core'
import {boundsFor,fontSizeFor,moveMark,renderMark,resizeMark,rotateMark,rotationTransform,type Kind,type Mark,type Point,type Handle,type Size} from './annotationGeometry'
import {frameSeek,ReviewFrameStrip} from './reviewTimeline'
import {ReviewAutosave} from './reviewAutosave'
import {fetchVideoTiming,frameClock,indexAt,timeAt,type VideoTiming} from './videoTiming'
import {marqueeHits,moveSelection} from './annotationSelection'

type Tool=Kind|'select'
type Overlay={revision:number;fps:number|null;marks:Mark[];version:string|null}
type Draft={marks:Mark[];fps:number|null}
type Drag={mode:'draw'|'move'|'resize'|'rotate';original:Mark;latest:Mark;start:Point;handle?:Handle}
const empty:Draft={marks:[],fps:null}
const clamp=(v:number,lo=0,hi=1)=>Math.max(lo,Math.min(hi,v))
const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y)
const round=(n:number)=>Math.round(n*10000)/10000
const tools:Tool[]=['select','pen','arrow','rect','ellipse','text']
const labels:Record<Tool,string>={select:'Select / move',pen:'Pen',arrow:'Arrow',rect:'Rectangle',ellipse:'Circle / ellipse',text:'Text box'}
const pad=(n:number,w=2)=>String(n).padStart(w,'0')
const timecode=(ms:number)=>{const t=Math.max(0,Math.round(ms));return pad(Math.floor(t/3600000))+':'+pad(Math.floor(t/60000)%60)+':'+pad(Math.floor(t/1000)%60)+'.'+pad(t%1000,3)}
const markSeek=(m:Mark)=>m.frame!==null&&m.frame_rate!==null?frameSeek(m.frame,m.frame_rate):(m.time_ms??0)+1
const equal=(a:Draft,b:Draft)=>JSON.stringify(a)===JSON.stringify(b)
const handles:Handle[]=['nw','n','ne','e','se','s','sw','w']

function HandleBox({mark,size,scale}:{mark:Mark;size:Size;scale:number}){
 const b=boundsFor(mark,size),x=b.x*size.w,y=b.y*size.h,w=b.w*size.w,h=b.h*size.h
 const grip=clamp(scale*10,3,100),r=grip/2,rotateOffset=grip*2.8
 const coordinates=[[x,y],[x+w/2,y],[x+w,y],[x+w,y+h/2],[x+w,y+h],[x+w/2,y+h],[x,y+h],[x,y+h/2]]
 const top=y>rotateOffset+r,ry=top?y-rotateOffset:y+h+rotateOffset
 return <g className="annotation-handles" transform={rotationTransform(mark,size)} aria-label="Selected annotation resize and rotation handles">
  <rect className="annotation-bounds" x={x} y={y} width={w} height={h} fill="none" vectorEffect="non-scaling-stroke"/>
  <line className="annotation-bounds" x1={x+w/2} y1={top?y:y+h} x2={x+w/2} y2={ry} vectorEffect="non-scaling-stroke"/>
  {coordinates.map(([cx,cy],i)=><rect key={handles[i]} data-handle={handles[i]} aria-label={'Resize '+handles[i]} className="annotation-grip" style={{cursor:handles[i]+'-resize'}} x={cx-r} y={cy-r} width={grip} height={grip} rx={r*.22} vectorEffect="non-scaling-stroke"/>)}
  <circle data-handle="rotate" aria-label="Rotate annotation" className="annotation-grip annotation-rotate" cx={x+w/2} cy={ry} r={r*.9} vectorEffect="non-scaling-stroke"/>
 </g>
}

export function ReviewCanvas({asset,title,close,canEdit,reviewDecision,request,initialMs,initialTool,initialFps}:{asset:Item;title:string;close:()=>void;canEdit:boolean;reviewDecision?:()=>void;initialMs?:number;initialTool?:Tool;initialFps?:number;request:(path:string,body?:any,method?:string)=>Promise<any>}){
 const video=asset.media_type.startsWith('video/')
 const media=useRef<HTMLVideoElement>(null),dialog=useRef<HTMLDialogElement>(null),svg=useRef<SVGSVGElement>(null),textarea=useRef<HTMLTextAreaElement>(null)
 const [size,setSize]=useState<Size>({w:16,h:9}),[scale,setScale]=useState(1),[ready,setReady]=useState(false)
 const [doc,setDoc]=useState<Draft>(empty),[base,setBase]=useState<Draft>(empty),[loaded,setLoaded]=useState(false)
 const [past,setPast]=useState<Draft[]>([]),[future,setFuture]=useState<Draft[]>([]),[tool,setTool]=useState<Tool>(initialTool||'pen')
 const [color,setColor]=useState('#ff4d61'),[width,setWidth]=useState(.006),[selectedIds,setSelectedIds]=useState<string[]>([])
 const selected=selectedIds.length===1?selectedIds[0]:null
 function setSelected(id:string|null){setSelectedIds(id?[id]:[])}
 const [marquee,setMarquee]=useState<{start:Point;end:Point}|null>(null),marqueeDrag=useRef<{start:Point;base:string[]}|null>(null)
 const [groupDrawing,setGroupDrawing]=useState<Mark[]>([]),groupDrag=useRef<{start:Point;marks:Mark[]}|null>(null)
 const [timing,setTiming]=useState<VideoTiming|null>(null),[timingLoading,setTimingLoading]=useState(false)
 const [volume,setVolume]=useState(.8),[muted,setMuted]=useState(false),volumeRef=useRef(.8)
 const msRef=useRef(0),pendingSeek=useRef<number|null>(null)
 function updateMs(value:number){msRef.current=value;setMs(value)}
 function changeVolume(next:number){const v=clamp(next);volumeRef.current=v;setVolume(v);if(media.current)media.current.volume=v;if(v>0){setMuted(false);if(media.current)media.current.muted=false}}
 function toggleMute(){setMuted(v=>{if(media.current)media.current.muted=!v;return !v})}
 const [drawing,setDrawing]=useState<Mark|null>(null),[textEdit,setTextEdit]=useState<Mark|null>(null)
 const [playing,setPlaying]=useState(false),[seeking,setSeeking]=useState(false),[ms,setMs]=useState(0),[duration,setDuration]=useState<number>(asset.duration_ms||0)
 const [busy,setBusy]=useState(false),[closing,setClosing]=useState(false),[error,setError]=useState(''),[status,setStatus]=useState(''),[reload,setReload]=useState(0)
 const [fpsInput,setFpsInput]=useState(''),restoreFrame=useRef<number|null>(initialMs??null)
 const drag=useRef<Drag|null>(null),editingText=useRef<Mark|null>(null),alive=useRef(true),loadedRef=useRef(false),revision=useRef(0)
 const current=useRef<Draft>(empty),saved=useRef<Draft>(empty),pastRef=useRef<Draft[]>([]),futureRef=useRef<Draft[]>([]),timer=useRef<number|null>(null)
 const path='media-reviews/'+asset.id,url='/api/v1/deliverables/'+asset.id+'/download?inline=true'
 const reqRef=useRef(request);reqRef.current=request
 const dirty=!equal(doc,base)
 const queueRef=useRef<ReviewAutosave<Draft>|null>(null)
 if(!queueRef.current)queueRef.current=new ReviewAutosave(()=>({draft:current.current,base:saved.current,revision:revision.current}),async(payload,rev)=>{
   if(alive.current){setBusy(true);setStatus('Saving…');setError('')}
   const r:Overlay=await reqRef.current(path,{revision:rev,fps:payload.fps,marks:payload.marks},'PUT');return r.revision
 },(payload,rev)=>{
   revision.current=rev;saved.current=payload;if(alive.current){setBase(payload);setStatus('Saved automatically · revision '+rev)}
 },e=>{if(alive.current){setError(e instanceof Error?e.message:String(e));setStatus('Changes not saved')}},equal)
 const queue=queueRef.current
 function clearTimer(){if(timer.current!==null){window.clearTimeout(timer.current);timer.current=null}}
 async function flush(){
   clearTimer();if(!canEdit||!loadedRef.current)return true
   const ok=await queue.flush();if(alive.current)setBusy(false);return ok
 }
 function schedule(){
   clearTimer();if(!canEdit||!loadedRef.current||queue.failedSave)return
   timer.current=window.setTimeout(()=>{timer.current=null;void flush()},350)
 }
 function apply(next:Draft){current.current=next;setDoc(next);setStatus('Saving automatically…');schedule()}
 function commit(next:Draft,history=true){
   if(!canEdit||!loadedRef.current||equal(next,current.current))return
   if(history){pastRef.current=[...pastRef.current.slice(-59),current.current];futureRef.current=[];setPast(pastRef.current);setFuture([])}
   apply(next)
 }
 function undo(){
   if(!canEdit||!pastRef.current.length)return
   const next=pastRef.current[pastRef.current.length-1];futureRef.current=[current.current,...futureRef.current];pastRef.current=pastRef.current.slice(0,-1);setPast(pastRef.current);setFuture(futureRef.current);setSelected(null);apply(next)
 }
 function redo(){
   if(!canEdit||!futureRef.current.length)return
   const next=futureRef.current[0];pastRef.current=[...pastRef.current,current.current];futureRef.current=futureRef.current.slice(1);setPast(pastRef.current);setFuture(futureRef.current);setSelected(null);apply(next)
 }
 function adopt(data:Overlay){
   const d={marks:data.marks,fps:data.fps},seeded=video&&canEdit&&d.fps===null&&initialFps?{...d,fps:initialFps}:d
   saved.current=d;current.current=seeded;revision.current=data.revision;queue.reset();setBase(d);setDoc(seeded);setFpsInput(seeded.fps==null?'':String(seeded.fps));pastRef.current=[];futureRef.current=[];setPast([]);setFuture([]);setSelected(null);loadedRef.current=true;setLoaded(true);if(!equal(seeded,d))schedule()
 }
 useEffect(()=>{alive.current=true;dialog.current?.showModal();return()=>{alive.current=false;clearTimer();dialog.current?.close()}},[])
 useEffect(()=>{
   let valid=true;setError('');setLoaded(false);loadedRef.current=false;clearTimer()
   reqRef.current(path).then((r:Overlay)=>{if(valid){adopt(r);if(video&&initialMs===undefined&&r.marks.length){const m=r.marks.at(-1)!;if(m.time_ms!==null){const t=markSeek(m);if(media.current?.readyState)seek(t);else restoreFrame.current=t}}setStatus('Saved · revision '+r.revision)}}).catch(e=>{if(valid)setError(e.message)})
   return()=>{valid=false}
 },[path,reload])
 useEffect(()=>{if(!loaded)return;let active=true
   const interval=window.setInterval(async()=>{
    if(document.hidden||queue.saving||drag.current||marqueeDrag.current||groupDrag.current||editingText.current||!equal(current.current,saved.current))return
    try{const r:Overlay=await reqRef.current(path);if(active&&!queue.saving&&!drag.current&&!marqueeDrag.current&&!groupDrag.current&&!editingText.current&&equal(current.current,saved.current)&&r.revision>revision.current){adopt(r);setStatus('Synced from another device')}}catch{}
   },10000)
   return()=>{active=false;window.clearInterval(interval)}
 },[loaded,path])
 useEffect(()=>{const handle=(e:BeforeUnloadEvent)=>{if(!equal(current.current,saved.current)){e.preventDefault();e.returnValue=''}};window.addEventListener('beforeunload',handle);return()=>window.removeEventListener('beforeunload',handle)},[])
 useEffect(()=>{const el=svg.current;if(!el)return;const update=()=>{const rect=el.getBoundingClientRect();if(rect.width>0)setScale(size.w/rect.width)};update();const ro=new ResizeObserver(update);ro.observe(el);return()=>ro.disconnect()},[size.w,size.h])
 useEffect(()=>{if(!video||!loaded||doc.fps!==null||timing)return;let active=true;setTimingLoading(true);fetchVideoTiming(asset.id,p=>reqRef.current(p)).then(r=>{if(active){setTiming(r);setTimingLoading(false);if(r.duration_ms&&!duration)setDuration(r.duration_ms)}});return()=>{active=false}},[video,loaded,doc.fps,asset.id])
 useEffect(()=>{const el=media.current;if(!el||typeof el.requestVideoFrameCallback!=='function')return
   let handle=0,active=true
   const tick:VideoFrameRequestCallback=(_,meta)=>{if(active){if(pendingSeek.current===null&&!el.seeking)updateMs(Math.round(meta.mediaTime*1000));handle=el.requestVideoFrameCallback(tick)}}
   handle=el.requestVideoFrameCallback(tick);return()=>{active=false;el.cancelVideoFrameCallback(handle)}
 },[video])
 useEffect(()=>{if(textEdit&&textarea.current){textarea.current.focus();textarea.current.setSelectionRange(textarea.current.value.length,textarea.current.value.length)}},[textEdit?.id])
 function finishText(){editingText.current=null;setTextEdit(null)}
 async function quit(approval=false){
   if(closing)return;finishText();setClosing(true);const ok=await flush();setClosing(false)
   if(ok){close();if(approval)reviewDecision?.()}else setError('Automatic save failed. Your changes are still here. Retry saving, or reload the saved version if you want to discard them.')
 }
 function seek(t:number){
   const el=media.current;if(!el||!Number.isFinite(t)||!Number.isFinite(el.duration))return
   finishText();setSelected(null);const next=clamp(t/1000,0,Math.max(0,el.duration-.001))
   pendingSeek.current=next*1000;el.pause();updateMs(Math.round(next*1000));el.currentTime=next
 }
 const clock=frameClock(duration,doc.fps,timing),total=clock.count,frame=video&&total?indexAt(ms,clock):null
 function step(n:number){if(!total||!ready)return;seek(timeAt(clamp(indexAt(msRef.current,clock)+n,0,total-1),clock))}
 const visible=(m:Mark)=>!video||(m.time_ms!==null&&(total?indexAt(m.time_ms,clock)===frame:Math.abs(m.time_ms-ms)<22))
 const selection=doc.marks.filter(m=>selectedIds.includes(m.id)&&visible(m)),selectedMark=selection.length===1?selection[0]:undefined
 function edit(patch:Partial<Mark>){if(selection.length)commit({...current.current,marks:current.current.marks.map(m=>selectedIds.includes(m.id)?{...m,...patch}:m)})}
 function remove(){if(selection.length){finishText();commit({...current.current,marks:current.current.marks.filter(m=>!selectedIds.includes(m.id))});setSelected(null)}}
 useEffect(()=>{
   const key=(e:KeyboardEvent)=>{if(!dialog.current?.open||closing)return;const target=e.target
     if(target instanceof Element&&target.closest('textarea,select,input:not([type=range]),[contenteditable=true]'))return
     if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();e.shiftKey?redo():undo();return}
     if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='y'){e.preventDefault();redo();return}
     if(video&&(e.key==='ArrowLeft'||e.key==='ArrowRight')){e.preventDefault();step(e.key==='ArrowLeft'?-1:1);return}
     if(video&&(e.key==='ArrowUp'||e.key==='ArrowDown')){e.preventDefault();changeVolume(volumeRef.current+(e.key==='ArrowUp'?.05:-.05));return}
     if((e.key==='Delete'||e.key==='Backspace')&&selection.length){e.preventDefault();remove()}
     if(e.key==='Escape'&&selectedIds.length){e.preventDefault();finishText();setSelected(null)}
   }
   window.addEventListener('keydown',key,true);return()=>window.removeEventListener('keydown',key,true)
 },[doc,frame,total,selectedIds,video,closing,ready,timing])
 function point(e:React.PointerEvent,unbounded=false):Point{const r=svg.current!.getBoundingClientRect(),x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height;return {x:round(unbounded?x:clamp(x)),y:round(unbounded?y:clamp(y))}}
 function textBox(a:Point,b:Point):Point[]{
   let x=Math.min(a.x,b.x),y=Math.min(a.y,b.y),w=Math.abs(a.x-b.x),h=Math.abs(a.y-b.y)
   if(w<.018)w=.28;if(h<.018)h=.10;w=Math.min(w,1);h=Math.min(h,1);x=clamp(x,0,1-w);y=clamp(y,0,1-h)
   return [{x:round(x),y:round(y)},{x:round(x+w),y:round(y+h)}]
 }
 function beginText(mark:Mark){
   const b=boundsFor(mark,size),points=mark.points.length===2?mark.points:textBox({x:b.x,y:b.y},{x:b.x+b.w,y:b.y+b.h})
   const box={...mark,points,font_size:mark.font_size??clamp(fontSizeFor(mark,size)/Math.min(size.w,size.h),.005,.3)}
   editingText.current=box;setTextEdit(box);setSelected(mark.id);setTool('select')
 }
 function changeText(value:string){
   const active=editingText.current;if(!active)return
   const next={...active,text:value.slice(0,300)};editingText.current=next;setTextEdit(next)
   const prior=current.current,has=prior.marks.some(m=>m.id===next.id)
   if(next.text.trim())commit({...prior,marks:has?prior.marks.map(m=>m.id===next.id?next:m):[...prior.marks,next]})
   else if(has)commit({...prior,marks:prior.marks.filter(m=>m.id!==next.id)})
 }
 function start(e:React.PointerEvent<SVGSVGElement>){
   if(!loaded||!canEdit||!ready||e.button!==0||playing||seeking||closing||editingText.current)return
   e.preventDefault();const target=e.target as Element
   const h=target.closest('[data-handle]')?.getAttribute('data-handle') as Handle|'rotate'|null,p=point(e,!!h)
   if(h&&selectedMark){
     drag.current={mode:h==='rotate'?'rotate':'resize',original:selectedMark,latest:selectedMark,start:p,...h==='rotate'?{}:{handle:h}};setDrawing(selectedMark)
   }else if(tool==='select'){
     const id=target.closest('[data-mark]')?.getAttribute('data-mark'),m=doc.marks.find(a=>a.id===id&&visible(a)),additive=e.ctrlKey||e.metaKey||e.shiftKey
     if(!m){marqueeDrag.current={start:p,base:additive?selectedIds:[]};setMarquee({start:p,end:p});if(!additive)setSelected(null)}
     else if(additive){setSelectedIds(old=>old.includes(m.id)?old.filter(x=>x!==m.id):[...old,m.id]);return}
     else if(selectedIds.includes(m.id)&&selection.length>1){groupDrag.current={start:p,marks:selection};setGroupDrawing(selection)}
     else{setSelected(m.id);drag.current={mode:'move',original:m,latest:m,start:p};setDrawing(m)}
   }else{
     if(doc.marks.length>=200){setError('Maximum 200 marks per preview.');return}
     const m:Mark={id:crypto.randomUUID(),kind:tool,points:[p,p],color,width,text:'',comment:'',rotation:0,time_ms:video?Math.round(msRef.current):null,frame:video&&clock.exactRate&&frame!==null?frame:null,frame_rate:video&&clock.exactRate&&frame!==null?clock.exactRate:null}
     setSelected(null);drag.current={mode:'draw',original:m,latest:m,start:p};setDrawing(m)
   }
   try{e.currentTarget.setPointerCapture(e.pointerId)}catch{}
 }
 function transform(d:Drag,p:Point):Mark{
   const m=d.original
   if(d.mode==='move')return moveMark(m,p.x-d.start.x,p.y-d.start.y,size)
   if(d.mode==='resize')return resizeMark(m,d.handle!,p,size)
   if(d.mode==='rotate')return rotateMark(m,d.start,p,size)
   if(m.kind==='pen'){const points=d.latest.points;if(points.length>=900||distance(points[points.length-1],p)<.002)return d.latest;return {...m,points:[...points,p]}}
   return {...m,points:[d.start,p]}
 }
 function move(e:React.PointerEvent<SVGSVGElement>){
   const p=point(e),m=marqueeDrag.current,g=groupDrag.current
   if(m){setMarquee({start:m.start,end:p});const hits=doc.marks.filter(a=>visible(a)&&marqueeHits(a,m.start,p,size)).map(a=>a.id);setSelectedIds([...new Set([...m.base,...hits])]);return}
   if(g){setGroupDrawing(moveSelection(g.marks,p.x-g.start.x,p.y-g.start.y,size));return}
   const d=drag.current;if(!d)return;d.latest=transform(d,point(e,d.mode==='rotate'||d.mode==='resize'));setDrawing(d.latest)
 }
 function end(e:React.PointerEvent<SVGSVGElement>){
   const p=point(e),mar=marqueeDrag.current,g=groupDrag.current
   try{if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId)}catch{}
   if(mar){marqueeDrag.current=null;setMarquee(null);const hits=distance(mar.start,p)>.003?doc.marks.filter(a=>visible(a)&&marqueeHits(a,mar.start,p,size)).map(a=>a.id):[];setSelectedIds([...new Set([...mar.base,...hits])]);return}
   if(g){groupDrag.current=null;setGroupDrawing([]);const moved=moveSelection(g.marks,p.x-g.start.x,p.y-g.start.y,size),byId=new Map(moved.map(m=>[m.id,m]));commit({...current.current,marks:current.current.marks.map(m=>byId.get(m.id)||m)});return}
   const d=drag.current;drag.current=null;setDrawing(null);if(!d)return
   const m=transform(d,point(e,d.mode==='rotate'||d.mode==='resize'))
   if(d.mode!=='draw'){commit({...current.current,marks:current.current.marks.map(x=>x.id===m.id?m:x)});setSelected(m.id);return}
   if(m.kind==='text'){
     const points=textBox(m.points[0],m.points.at(-1)!),h=(points[1].y-points[0].y)*size.h
     beginText({...m,points,font_size:clamp(h/Math.min(size.w,size.h)*.40,.012,.22)});return
   }
   if(distance(m.points[0],m.points.at(-1)!)<.002&&m.points.length<=2)return
   commit({...current.current,marks:[...current.current.marks,m]});if(m.kind==='pen'){setSelected(null);setTool('pen')}else{setSelected(m.id);setTool('select')}
 }
 const rendered=doc.marks.filter(m=>visible(m)&&m.id!==drawing?.id&&m.id!==textEdit?.id&&!groupDrawing.some(g=>g.id===m.id))
 const activeHandle=drawing&&drag.current?.mode!=='draw'?drawing:selectedMark
 function render(m:Mark){const b=boundsFor(m,size);return <g key={m.id} data-mark={m.id} onDoubleClick={e=>{if(canEdit&&m.kind==='text'){e.stopPropagation();beginText(m)}}}>
  <rect transform={rotationTransform(m,size)} x={b.x*size.w} y={b.y*size.h} width={b.w*size.w} height={b.h*size.h} fill="transparent" pointerEvents="all"/>{renderMark(m,size)}</g>}
 const textBounds=textEdit?boundsFor(textEdit,size):null
 const textPixel=textEdit?fontSizeFor(textEdit,size):0
 return <dialog className="media-review professional-review" ref={dialog} aria-label="Media review" onCancel={e=>{e.preventDefault();void quit()}}>
   <header className="review-header"><div><h2>Media review · {asset.name}</h2><small>{title} · Non-destructive overlay {canEdit?'':'· Read only'}</small></div><button type="button" onClick={()=>void quit()} disabled={closing}>Close</button></header>
   <div className="review-toolbar" aria-label="Drawing tools">{tools.map(t=><button type="button" key={t} aria-pressed={tool===t} disabled={!canEdit||!loaded||closing} onClick={()=>{finishText();media.current?.pause();setTool(t);if(t!=='select')setSelected(null)}}>{labels[t]}</button>)}
     <label>Color <input aria-label="Pen color" type="color" value={selectedMark?.color||color} onChange={e=>{setColor(e.target.value);if(selection.length)edit({color:e.target.value})}} disabled={!canEdit}/></label>
     <label>Width <input aria-label="Pen width" type="range" min=".001" max=".035" step=".001" value={selectedMark?.width||width} onChange={e=>{setWidth(e.target.valueAsNumber);if(selection.length)edit({width:e.target.valueAsNumber})}} disabled={!canEdit}/></label>
     <button type="button" disabled={!past.length||!canEdit||closing} onClick={undo} title="Ctrl+Z">Undo</button><button type="button" disabled={!future.length||!canEdit||closing} onClick={redo} title="Ctrl+Shift+Z / Ctrl+Y">Redo</button>
     {selection.length>0&&<><button type="button" onClick={remove} disabled={!canEdit}>{selection.length===1?'Delete mark':'Delete selected ('+selection.length+')'}</button>{selectedMark?.kind==='text'&&<button type="button" onClick={()=>beginText(selectedMark)} disabled={!canEdit}>Edit text</button>}</>}
   </div>
   <section className="review-view review-canvas-view">
     <div className="review-media" style={{aspectRatio:size.w+'/'+size.h,width:'min(100%, max(240px, calc('+(100*size.w/size.h)+'dvh - '+(300*size.w/size.h)+'px)))'}}>
     {video?<video ref={media} src={url} muted={muted} playsInline preload="auto" onLoadedMetadata={e=>{const v=e.currentTarget;setSize({w:v.videoWidth||16,h:v.videoHeight||9});setDuration(v.duration*1000);v.volume=volumeRef.current;setReady(true);if(restoreFrame.current!==null){seek(restoreFrame.current);restoreFrame.current=null}}} onSeeking={()=>setSeeking(true)} onPlay={()=>{pendingSeek.current=null;finishText();setPlaying(true);setSelected(null)}} onPause={()=>{setPlaying(false);if(pendingSeek.current===null&&typeof media.current!.requestVideoFrameCallback!=='function')updateMs(Math.round(media.current!.currentTime*1000))}} onSeeked={e=>{setSeeking(false);const actual=Math.round(e.currentTarget.currentTime*1000);if(e.currentTarget.seeking)return;pendingSeek.current=null;updateMs(actual)}} onTimeUpdate={e=>{if(pendingSeek.current===null&&typeof e.currentTarget.requestVideoFrameCallback!=='function')updateMs(Math.round(e.currentTarget.currentTime*1000))}} onError={()=>setError('Preview could not load. Close and reopen to refresh the signed link.')}/>:<img src={url} alt={asset.name} onLoad={e=>{setSize({w:e.currentTarget.naturalWidth,h:e.currentTarget.naturalHeight});setReady(true)}} onError={()=>setError('Preview could not load. Close and reopen to refresh the signed link.')}/>}
     <svg ref={svg} viewBox={'0 0 '+size.w+' '+size.h} className={'review-overlay '+(canEdit&&!playing?'editable':'')+(tool==='select'?' selection-tool':'')} aria-label="Annotation layer" onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={()=>{drag.current=null;marqueeDrag.current=null;groupDrag.current=null;setDrawing(null);setMarquee(null);setGroupDrawing([])}}>
      {rendered.map(render)}{groupDrawing.map(render)}{drawing&&drawing.kind!=='text'&&render(drawing)}
      {drawing&&drawing.kind==='text'&&drag.current?.mode==='draw'&&<rect x={Math.min(drawing.points[0].x,drawing.points[1].x)*size.w} y={Math.min(drawing.points[0].y,drawing.points[1].y)*size.h} width={Math.abs(drawing.points[1].x-drawing.points[0].x)*size.w} height={Math.abs(drawing.points[1].y-drawing.points[0].y)*size.h} fill="none" className="annotation-bounds" vectorEffect="non-scaling-stroke"/>}
      {drawing&&drawing.kind==='text'&&drag.current?.mode!=='draw'&&render(drawing)}
      {selection.length>1&&(groupDrawing.length?groupDrawing:selection).map(m=>{const b=boundsFor(m,size);return <rect key={'outline-'+m.id} transform={rotationTransform(m,size)} className="annotation-bounds" x={b.x*size.w} y={b.y*size.h} width={b.w*size.w} height={b.h*size.h} vectorEffect="non-scaling-stroke"/>})}
      {marquee&&<rect className="annotation-marquee" x={Math.min(marquee.start.x,marquee.end.x)*size.w} y={Math.min(marquee.start.y,marquee.end.y)*size.h} width={Math.abs(marquee.end.x-marquee.start.x)*size.w} height={Math.abs(marquee.end.y-marquee.start.y)*size.h} vectorEffect="non-scaling-stroke"/>}
      {canEdit&&!playing&&!textEdit&&activeHandle&&(drawing?drag.current?.mode!=='draw':true)&&<HandleBox mark={activeHandle} size={size} scale={scale}/>}
      {textEdit&&textBounds&&<g transform={rotationTransform(textEdit,size)}><foreignObject x={textBounds.x*size.w} y={textBounds.y*size.h} width={Math.max(1,textBounds.w*size.w)} height={Math.max(1,textBounds.h*size.h)} className="annotation-text-editor" onPointerDown={e=>e.stopPropagation()}>
       <textarea ref={textarea} aria-label="Edit text on image" dir="auto" lang={/[\u0600-\u06ff]/.test(textEdit.text)?'fa':'en'} maxLength={300} value={textEdit.text} style={{fontSize:textPixel+'px',color:textEdit.color,fontFamily:'Vazirmatn, Segoe UI, sans-serif'}} onChange={e=>changeText(e.target.value)} onBlur={finishText} onKeyDown={e=>{if(e.key==='Escape'||(e.key==='Enter'&&(e.ctrlKey||e.metaKey))){e.preventDefault();e.stopPropagation();finishText()}}} placeholder="Type here…"/>
      </foreignObject></g>}
     </svg>
     </div>
     {video&&<><ReviewFrameStrip duration={duration} clock={clock} ms={ms} marks={doc.marks} seek={seek} loading={timingLoading&&doc.fps===null}/>
      <div className="review-player compact-review-player">
       <button type="button" onClick={()=>playing?media.current?.pause():media.current?.play().catch(()=>setError('Playback unavailable'))} disabled={!ready}>{playing?'Pause':'Play'}</button>
       <button type="button" onClick={()=>step(-1)} disabled={!ready||!total}>Previous frame</button><button type="button" onClick={()=>step(1)} disabled={!ready||!total}>Next frame</button>
       <output>{timecode(ms)} {frame!==null&&' · Frame '+frame} / {timecode(duration)}</output>
       <button type="button" onClick={toggleMute} aria-pressed={muted} aria-label={muted?'Unmute':'Mute'}>{muted?'Unmute':'Mute'}</button><label>Volume <input aria-label="Review volume" type="range" min="0" max="1" step=".05" value={volume} onChange={e=>changeVolume(e.target.valueAsNumber)}/><output>{Math.round(volume*100)}%</output></label>
       <label>FPS <input aria-label="Source frame rate" type="number" min="1" max="120" step="any" placeholder={clock.timestamps?"VFR":clock.estimated?"24 (est.)":String(Number(clock.fps.toFixed(3)))} value={fpsInput} disabled={!canEdit} onChange={e=>setFpsInput(e.target.value)} onBlur={()=>{const n=fpsInput===''?null:Number(fpsInput);if(n!==null&&(!Number.isFinite(n)||n<1||n>120)){setError('Frame rate must be 1–120.');setFpsInput(doc.fps==null?'':String(doc.fps));return}commit({...current.current,fps:n})}}/></label>
       {total>0&&<label>Go to frame <input aria-label="Go to frame" type="number" min="0" max={Math.max(0,total-1)} step="1" value={frame??0} onChange={e=>seek(timeAt(e.target.valueAsNumber,clock))}/></label>}
      </div></>}
   </section>
   {selectedMark&&!textEdit&&<div className="review-selected-properties"><strong>{labels[selectedMark.kind]}</strong><label>Comment <input aria-label="Selected mark comment" value={selectedMark.comment} disabled={!canEdit} maxLength={2000} onChange={e=>edit({comment:e.target.value})}/></label>{selectedMark.kind==='text'&&<small>Double-click the box to type; drag a handle to resize.</small>}<small>Drag round handle to rotate · Ctrl+Z Undo</small></div>}
   {error&&<p role="alert" className="error">{error}</p>}
   <footer className="review-footer"><output role="status">{queue.failedSave?'Changes not saved':busy||dirty?'Saving automatically…':status||'Loading…'}</output>
     {queue.failedSave&&<><button type="button" onClick={()=>{queue.reset();void flush()}}>Retry automatic save</button><button type="button" disabled={busy} onClick={()=>{if(window.confirm('Discard unsaved local changes and reload saved annotations?')){finishText();setReload(v=>v+1)}}}>Reload saved</button></>}
     {reviewDecision&&<button type="button" disabled={closing||!loaded} onClick={()=>void quit(true)}>Revision / final approval</button>}
   </footer>
 </dialog>
}
