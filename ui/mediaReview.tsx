import React,{useEffect,useRef,useState} from 'react'
import type {Item} from './core'
type Point={x:number,y:number}
type Kind='pen'|'arrow'|'rect'|'ellipse'|'text'
type Tool=Kind|'select'
type Mark={id:string,kind:Kind,points:Point[],color:string,width:number,text:string,comment:string,time_ms:number|null,frame:number|null,frame_rate:number|null}
type Overlay={revision:number,fps:number|null,marks:Mark[],version:string|null}
type Draft={marks:Mark[],fps:number|null}
const empty:Draft={marks:[],fps:null}
const clamp=(n:number)=>Math.max(0,Math.min(1,n))
const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y)
const round=(n:number)=>Math.round(n*10000)/10000
const tools:Tool[]=['select','pen','arrow','rect','ellipse','text']
const label:Record<Tool,string>={select:'Select / move',pen:'Pen',arrow:'Arrow',rect:'Rectangle',ellipse:'Circle / ellipse',text:'Text'}
const pad=(n:number,w=2)=>String(n).padStart(w,'0')
function timecode(ms:number){const t=Math.max(0,Math.round(ms));return pad(Math.floor(t/3600000))+':'+pad(Math.floor(t/60000)%60)+':'+pad(Math.floor(t/1000)%60)+'.'+pad(t%1000,3)}
function markSeek(m:Mark){return m.frame!==null&&m.frame_rate!==null?(m.frame+.1)*1000/m.frame_rate:(m.time_ms??0)+1}
function equal(a:Draft,b:Draft){return JSON.stringify(a)===JSON.stringify(b)}
export function ReviewCanvas({asset,title,close,canEdit,reviewDecision,request,initialMs,initialTool,initialFps}:{asset:Item,title:string,close:()=>void,canEdit:boolean,reviewDecision?:()=>void, initialMs?:number, initialTool?:Tool, initialFps?:number, request:(path:string,body?:any,method?:string)=>Promise<any>}){
 const video=asset.media_type.startsWith('video/')
 const media=useRef<HTMLVideoElement>(null),dialog=useRef<HTMLDialogElement>(null),svg=useRef<SVGSVGElement>(null)
 const [size,setSize]=useState({w:16,h:9}),[ready,setReady]=useState(false)
 const [doc,setDoc]=useState<Draft>(empty),[base,setBase]=useState<Draft>(empty),[revision,setRevision]=useState(0),[loaded,setLoaded]=useState(false)
 const [past,setPast]=useState<Draft[]>([]),[future,setFuture]=useState<Draft[]>([]),[tool,setTool]=useState<Tool>(initialTool||'pen')
 const [color,setColor]=useState('#ff4d61'),[width,setWidth]=useState(.006),[text,setText]=useState(''),[note,setNote]=useState('')
 const [selected,setSelected]=useState<string|null>(null),[drawing,setDrawing]=useState<Mark|null>(null)
 const [playing,setPlaying]=useState(false),[seeking,setSeeking]=useState(false),[ms,setMs]=useState(0),[duration,setDuration]=useState(0)
 const restoreFrame=useRef<number|null>(initialMs??null)
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[status,setStatus]=useState(''),[reload,setReload]=useState(0)
 const [fpsInput,setFpsInput]=useState('')
 const drag=useRef<{mark:Mark,point:Point,move:boolean}|null>(null)
 const stateRef=useRef({doc,base,revision,busy,drawing});stateRef.current={doc,base,revision,busy,drawing}
 const dirty=!equal(doc,base)
 const path='media-reviews/'+asset.id
 const url='/api/v1/deliverables/'+asset.id+'/download?inline=true'
 function adopt(data:Overlay){
   const d={marks:data.marks,fps:data.fps};const seeded=video&&canEdit&&data.fps===null&&initialFps?{...d,fps:initialFps}:d;setDoc(seeded);setBase(d);setRevision(data.revision);setFpsInput(seeded.fps==null?'':String(seeded.fps));setPast([]);setFuture([]);setSelected(null);setLoaded(true)
 }
 useEffect(()=>{dialog.current?.showModal();return()=>dialog.current?.close()},[])
 useEffect(()=>{let valid=true;setError('');setLoaded(false)
   request(path).then((r:Overlay)=>{if(valid){adopt(r);if(video&&initialMs===undefined&&r.marks.length){const mark=r.marks[r.marks.length-1];if(mark.time_ms!==null){const t=markSeek(mark);if(media.current?.readyState)seek(t);else restoreFrame.current=t}}setStatus('Loaded · revision '+r.revision)}}).catch(e=>{if(valid)setError(e.message)})
   return()=>{valid=false}
 },[path,reload])
 useEffect(()=>{if(!loaded)return
   let active=true
   const timer=window.setInterval(async()=>{
     const st=stateRef.current;if(document.hidden||st.busy||st.drawing||!equal(st.doc,st.base))return
     try{const r:Overlay=await request(path);const latest=stateRef.current;if(active&&!latest.busy&&!latest.drawing&&equal(latest.doc,latest.base)&&r.revision>latest.revision){adopt(r);setStatus('Synced from another device')}}catch{}
   },10000)
   return()=>{active=false;clearInterval(timer)}
 },[loaded,path])
 useEffect(()=>{const el=media.current;if(!el||!('requestVideoFrameCallback' in el))return
   let handle=0;let active=true
   const tick:VideoFrameRequestCallback=(_,meta)=>{if(active){setMs(Math.round(meta.mediaTime*1000));handle=el.requestVideoFrameCallback(tick)}}
   handle=el.requestVideoFrameCallback(tick);return()=>{active=false;el.cancelVideoFrameCallback(handle)}
 },[video])
 function commit(next:Draft){if(!canEdit||!loaded||busy||equal(next,doc))return;setPast(p=>[...p.slice(-39),doc]);setDoc(next);setFuture([]);setStatus('Unsaved changes')}
 function undo(){if(!past.length||busy)return;setFuture(f=>[doc,...f]);setDoc(past[past.length-1]);setPast(past.slice(0,-1));setSelected(null)}
 function redo(){if(!future.length||busy)return;setPast([...past,doc]);setDoc(future[0]);setFuture(future.slice(1));setSelected(null)}
 async function save(){
   if(!loaded||!canEdit||busy||!dirty)return false
   setBusy(true);setError('')
   const payload=doc
   try{const r:Overlay=await request(path,{revision,fps:payload.fps,marks:payload.marks},'PUT');setRevision(r.revision);setBase(payload);setStatus('Saved · revision '+r.revision);return true}
   catch(e:any){setError(e.message);return false}finally{setBusy(false)}
 }
 function quit(){if(busy)return;if(dirty&&!window.confirm('Discard unsaved annotation changes?'))return;close()}
 function seek(t:number){const el=media.current;if(!el||!Number.isFinite(t))return;el.pause();const next=Math.max(0,Math.min(Math.max(0,el.duration-.001),t/1000));el.currentTime=next;setMs(Math.round(next*1000))}
 const frame=doc.fps!==null?Math.max(0,Math.round(ms*doc.fps/1000)):null
 function step(n:number){if(!doc.fps||frame===null)return;seek((Math.max(0,frame+n)+.1)*1000/doc.fps)}
 function seekMark(m:Mark){setSelected(m.id);if(m.time_ms!==null)seek(markSeek(m))}
 const visible=(mark:Mark)=>!video||(mark.time_ms!==null&&Math.abs(mark.time_ms-ms)<(mark.frame_rate?500/mark.frame_rate:22))
 function point(e:React.PointerEvent):Point{const r=svg.current!.getBoundingClientRect();return {x:round(clamp((e.clientX-r.left)/r.width)),y:round(clamp((e.clientY-r.top)/r.height))}}
 function start(e:React.PointerEvent<SVGSVGElement>){
   if(!loaded||!canEdit||busy||!ready||e.button!==0||playing||seeking)return
   e.preventDefault();const p=point(e)
   if(tool==='select'){
     const target=(e.target as Element).closest('[data-mark]');const m=doc.marks.find(a=>a.id===target?.getAttribute('data-mark'))
     setSelected(m?.id||null);if(!m)return
     drag.current={mark:m,point:p,move:true};setDrawing(m)
   }else{
     if(tool==='text'&&!text.trim()){setError('Enter text before placing a label.');return}
     if(doc.marks.length>=200){setError('Maximum 200 marks per preview.');return}
     const m:Mark={id:crypto.randomUUID(),kind:tool,points:tool==='text'?[p]:[p,p],color,width,text:tool==='text'?text.trim():'',comment:note,time_ms:video?ms:null,frame:video?frame:null,frame_rate:video?doc.fps:null}
     if(tool==='text'){commit({...doc,marks:[...doc.marks,m]});setSelected(m.id);return}
     drag.current={mark:m,point:p,move:false};setDrawing(m)
   }
   e.currentTarget.setPointerCapture(e.pointerId)
 }
 function move(e:React.PointerEvent<SVGSVGElement>){
   const d=drag.current;if(!d||!drawing)return
   const p=point(e);let points=Array.from(drawing.points)
   if(d.move){
     const xs=d.mark.points.map(q=>q.x),ys=d.mark.points.map(q=>q.y)
     const dx=Math.max(-Math.min(...xs),Math.min(1-Math.max(...xs),p.x-d.point.x))
     const dy=Math.max(-Math.min(...ys),Math.min(1-Math.max(...ys),p.y-d.point.y))
     points=d.mark.points.map(q=>({x:round(clamp(q.x+dx)),y:round(clamp(q.y+dy))}))
   }else if(d.mark.kind==='pen'){
     if(points.length>=900||distance(points[points.length-1],p)<.002)return
     points.push(p)
   }else points=[d.point,p]
   setDrawing({...drawing,points})
 }
 function end(e:React.PointerEvent<SVGSVGElement>){
   const d=drag.current,m=drawing;drag.current=null;setDrawing(null)
   if(!d||!m)return
   if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId)
   if(d.move){commit({...doc,marks:doc.marks.map(x=>x.id===m.id?m:x)});return}
   if(distance(m.points[0],m.points[m.points.length-1])<.002&&m.points.length<=2)return
   commit({...doc,marks:[...doc.marks,m]});setSelected(m.id)
 }
 const selectedMark=doc.marks.find(m=>m.id===selected)
 function edit(patch:Partial<Mark>){if(selectedMark)commit({...doc,marks:doc.marks.map(m=>m.id===selected?{...m,...patch}:m)})}
 function remove(){if(selectedMark){commit({...doc,marks:doc.marks.filter(m=>m.id!==selected)});setSelected(null)}}
 function render(m:Mark){
   const w=size.w,h=size.h;const p=m.points.map(q=>({x:q.x*w,y:q.y*h}));const a=p[0],b=p[p.length-1],s=m.width*Math.min(w,h)
   const common={stroke:m.color,strokeWidth:s,fill:'none',strokeLinecap:'round' as const,strokeLinejoin:'round' as const}
   let shape:React.ReactNode
   if(m.kind==='pen')shape=<polyline {...common} points={p.map(q=>q.x+','+q.y).join(' ')}/>
   else if(m.kind==='rect')shape=<rect {...common} x={Math.min(a.x,b.x)} y={Math.min(a.y,b.y)} width={Math.abs(a.x-b.x)} height={Math.abs(a.y-b.y)}/>
   else if(m.kind==='ellipse')shape=<ellipse {...common} cx={(a.x+b.x)/2} cy={(a.y+b.y)/2} rx={Math.abs(a.x-b.x)/2} ry={Math.abs(a.y-b.y)/2}/>
   else if(m.kind==='arrow'){
     const angle=Math.atan2(b.y-a.y,b.x-a.x),len=Math.max(s*4,Math.min(w,h)*.02)
     shape=<g><line {...common} x1={a.x} y1={a.y} x2={b.x} y2={b.y}/><polyline {...common} points={[[b.x-len*Math.cos(angle-.55),b.y-len*Math.sin(angle-.55)],[b.x,b.y],[b.x-len*Math.cos(angle+.55),b.y-len*Math.sin(angle+.55)]].map(q=>q.join(',')).join(' ')}/></g>
   }else shape=<text x={a.x} y={a.y} fill={m.color} fontSize={Math.max(s*5,Math.min(w,h)*.027)} fontWeight="600">{m.text}</text>
   return <g key={m.id} data-mark={m.id} className={m.id===selected?'review-selected':''}>{shape}</g>
 }
 const rendered=doc.marks.filter(m=>visible(m)&&m.id!==drawing?.id)
 return <dialog className="media-review" ref={dialog} aria-label="Media review" onCancel={e=>{e.preventDefault();quit()}}>
   <header className="review-header"><div><h2>Media review · {asset.name}</h2><small>{title} · Non-destructive overlay {canEdit?'':'· Read only'}</small></div><button type="button" onClick={quit} disabled={busy}>Close</button></header>
   <div className="review-toolbar" aria-label="Drawing tools">{tools.map(t=><button type="button" key={t} aria-pressed={tool===t} disabled={!canEdit||!loaded||busy} onClick={()=>{media.current?.pause();setTool(t)}}>{label[t]}</button>)}
     <label>Color <input aria-label="Pen color" type="color" value={color} onChange={e=>setColor(e.target.value)} disabled={!canEdit}/></label>
     <label>Width <input aria-label="Pen width" type="range" min=".001" max=".035" step=".001" value={width} onChange={e=>setWidth(e.target.valueAsNumber)} disabled={!canEdit}/></label>
     <button type="button" disabled={!past.length||busy||!canEdit} onClick={undo}>Undo</button><button type="button" disabled={!future.length||busy||!canEdit} onClick={redo}>Redo</button>
   </div>
   <div className="review-layout"><section className="review-view">
     <div className="review-media" style={{aspectRatio:size.w+'/'+size.h,width:'min(100%, '+(62*size.w/size.h)+'dvh)'}}>
     {video?<video ref={media} src={url} playsInline preload="auto" onLoadedMetadata={e=>{const v=e.currentTarget;setSize({w:v.videoWidth||16,h:v.videoHeight||9});setDuration(v.duration*1000);setReady(true);if(restoreFrame.current!==null){seek(restoreFrame.current);restoreFrame.current=null}}} onSeeking={()=>setSeeking(true)} onPlay={()=>{setPlaying(true);setSelected(null)}} onPause={()=>{setPlaying(false);if(typeof media.current!.requestVideoFrameCallback!=='function')setMs(Math.round(media.current!.currentTime*1000))}} onSeeked={e=>{setSeeking(false);if(typeof e.currentTarget.requestVideoFrameCallback!=='function')setMs(Math.round(e.currentTarget.currentTime*1000))}} onTimeUpdate={e=>{if(typeof e.currentTarget.requestVideoFrameCallback!=='function')setMs(Math.round(e.currentTarget.currentTime*1000))}} onError={()=>setError('Preview could not load. Close and reopen to refresh the signed link.')}/>:<img src={url} alt={asset.name} onLoad={e=>{setSize({w:e.currentTarget.naturalWidth,h:e.currentTarget.naturalHeight});setReady(true)}} onError={()=>setError('Preview could not load. Close and reopen to refresh the signed link.')}/>}
     <svg ref={svg} viewBox={'0 0 '+size.w+' '+size.h} className={'review-overlay '+(canEdit&&!playing?'editable':'')} aria-label="Annotation layer" onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={()=>{drag.current=null;setDrawing(null)}}>{rendered.map(render)}{drawing&&render(drawing)}</svg>
     </div>
     {video&&<div className="review-player">
       <button type="button" onClick={()=>playing?media.current?.pause():media.current?.play().catch(()=>setError('Playback unavailable'))} disabled={!ready}>{playing?'Pause':'Play'}</button>
       <button type="button" onClick={()=>step(-1)} disabled={!ready||!doc.fps}>Previous frame</button><button type="button" onClick={()=>step(1)} disabled={!ready||!doc.fps}>Next frame</button>
       <input aria-label="Video time" type="range" min="0" max={Math.max(1,duration)} step="1" value={Math.min(ms,duration)} disabled={!ready} onChange={e=>seek(e.target.valueAsNumber)}/>
       <output>{timecode(ms)} {frame!==null&&' · Frame '+frame} / {timecode(duration)}</output>
       <label>Source FPS (CFR) <input aria-label="Source frame rate" type="number" min="1" max="120" step="any" placeholder="e.g. 25" value={fpsInput} disabled={!canEdit||busy} onChange={e=>setFpsInput(e.target.value)} onBlur={()=>{const n=fpsInput===''?null:Number(fpsInput);if(n!==null&&(!Number.isFinite(n)||n<1||n>120)){setError('Frame rate must be 1–120.');setFpsInput(doc.fps==null?'':String(doc.fps));return}commit({...doc,fps:n})}}/></label>
       {doc.fps!==null?<label>Go to frame <input aria-label="Go to frame" type="number" min="0" step="1" value={frame??0} onChange={e=>seek((e.target.valueAsNumber+.1)*1000/doc.fps!)}/></label>:<small>Set the actual constant frame rate to enable frame stepping. Timestamps use the presented media time.</small>}
       <small>Variable-frame-rate clips use presentation time; frame numbers/steps require constant FPS.</small>
     </div>}
   </section><aside className="review-sidebar">
     <label>New mark comment<textarea value={note} maxLength={2000} onChange={e=>setNote(e.target.value)} disabled={!canEdit}/></label>
     {tool==='text'&&<label>Label text<input value={text} maxLength={300} onChange={e=>setText(e.target.value)} disabled={!canEdit}/></label>}
     <h3>Annotations ({doc.marks.length})</h3>
     <div className="review-mark-list">{doc.marks.map(m=><button type="button" key={m.id} aria-pressed={selected===m.id} onClick={()=>seekMark(m)}><span style={{background:m.color}} className="review-swatch"/>{label[m.kind]} {video&&m.time_ms!==null?' · '+timecode(m.time_ms):''}<small>{m.comment||m.text||'—'}</small></button>)}</div>
     {selectedMark&&<div className="review-edit"><h3>Edit selected mark</h3><label>Comment<textarea disabled={!canEdit||busy} key={selectedMark.id+'comment'} defaultValue={selectedMark.comment} maxLength={2000} onBlur={e=>edit({comment:e.target.value})}/></label>
       {selectedMark.kind==='text'&&<label>Text<input disabled={!canEdit||busy} key={selectedMark.id+'text'} defaultValue={selectedMark.text} maxLength={300} onBlur={e=>{if(e.target.value.trim())edit({text:e.target.value.trim()})}}/></label>}
       <label>Mark color <input type="color" disabled={!canEdit||busy} value={selectedMark.color} onChange={e=>edit({color:e.target.value})}/></label>
       <label>Mark width <input type="range" min=".001" max=".035" step=".001" disabled={!canEdit||busy} value={selectedMark.width} onChange={e=>edit({width:e.target.valueAsNumber})}/></label>
       {video&&selectedMark.time_ms!==null&&<small>Timecode: {timecode(selectedMark.time_ms)} {selectedMark.frame!==null&&' · Frame '+selectedMark.frame+' @ '+selectedMark.frame_rate+' fps'}</small>}
       <button type="button" disabled={!canEdit||busy} onClick={remove}>Delete mark</button>
     </div>}
   </aside></div>
   {error&&<p role="alert" className="error">{error}</p>}
   <footer className="review-footer"><output role="status">{dirty?'Unsaved changes':status||'Loading…'}</output><button type="button" disabled={busy} onClick={()=>{if(!dirty||window.confirm('Discard unsaved local changes and reload saved annotations?'))setReload(v=>v+1)}}>Reload saved</button>
     <button type="button" className="primary" disabled={!dirty||!loaded||busy||!canEdit} onClick={save}>{busy?'Saving…':'Save annotations'}</button>
     {reviewDecision&&<button type="button" disabled={busy||!loaded} onClick={async()=>{if(dirty&&!(await save()))return;close();reviewDecision()}}>Revision / final approval</button>}
   </footer>
 </dialog>
}
