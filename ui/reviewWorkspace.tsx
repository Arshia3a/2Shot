import React,{useEffect,useMemo,useRef,useState} from 'react'
import {active,api,find,Item,review,rows,useStudio} from './core'
import {ReviewCanvas} from './mediaReview'

type Shot={id:string;label:string;assets:string[];primary:string;compare:string|null;fps:number|null;still_seconds:number}
type Playlist={id:string;project:string;name:string;revision:number;shots:Shot[]}
type Mark={id:string;kind:string;points:{x:number;y:number}[];color:string;width:number;text:string;comment:string;time_ms:number|null;frame:number|null;frame_rate:number|null}
type Overlay={fps:number|null;marks:Mark[];revision:number}
const url=(id:string)=>'/api/v1/deliverables/'+id+'/download?inline=true'
const isMedia=(a:Item)=>a.storage!=='link'&&/^(image|video)\//.test(a.media_type||'')
const isVideo=(a?:Item)=>a?.media_type?.startsWith('video/')
const frameTime=(f:number,fps:number)=>(f+.1)*1000/fps
const stamp=(ms:number)=>{let t=Math.max(0,Math.round(ms));return [Math.floor(t/3600000),Math.floor(t/60000)%60,Math.floor(t/1000)%60].map(n=>String(n).padStart(2,'0')).join(':')+'.'+String(t%1000).padStart(3,'0')}
const clean=(p:Playlist)=>({name:p.name,revision:p.revision,shots:p.shots})
const clamp=(n:number,max:number)=>Math.max(0,Math.min(n,max))

function Artwork({marks,size,ms,video}:{marks:Mark[];size:{w:number,h:number};ms:number;video:boolean}){
 return <svg className="rw-overlay" aria-hidden viewBox={'0 0 '+size.w+' '+size.h}>
 {marks.filter(m=>!video||(m.time_ms!==null&&Math.abs(m.time_ms-ms)<(m.frame_rate?500/m.frame_rate:22))).map(m=>{
   const pts=m.points.map(p=>({x:p.x*size.w,y:p.y*size.h})),a=pts[0],b=pts[pts.length-1]
   if(!a||!b)return null
   const width=m.width*Math.min(size.w,size.h),common={stroke:m.color,strokeWidth:width,fill:'none',strokeLinecap:'round' as const,strokeLinejoin:'round' as const}
   if(m.kind==='text')return <text key={m.id} x={a.x} y={a.y} fontSize={Math.max(width*5,Math.min(size.w,size.h)*.027)} fill={m.color}>{m.text}</text>
   if(m.kind==='rect')return <rect key={m.id} {...common} x={Math.min(a.x,b.x)} y={Math.min(a.y,b.y)} width={Math.abs(a.x-b.x)} height={Math.abs(a.y-b.y)}/>
   if(m.kind==='ellipse')return <ellipse key={m.id} {...common} cx={(a.x+b.x)/2} cy={(a.y+b.y)/2} rx={Math.abs(a.x-b.x)/2} ry={Math.abs(a.y-b.y)/2}/>
   if(m.kind==='arrow'){const ang=Math.atan2(b.y-a.y,b.x-a.x),l=Math.max(width*4,Math.min(size.w,size.h)*.02);return <g key={m.id}><line {...common} x1={a.x} y1={a.y} x2={b.x} y2={b.y}/><polyline {...common} points={[ [b.x-l*Math.cos(ang-.55),b.y-l*Math.sin(ang-.55)],[b.x,b.y],[b.x-l*Math.cos(ang+.55),b.y-l*Math.sin(ang+.55)] ].map(q=>q.join(',')).join(' ')}/></g>}
   return <polyline key={m.id} {...common} points={pts.map(p=>p.x+','+p.y).join(' ')}/>
 })}
 </svg>
}

function Timeline({duration,ms,fps,marks,seek}:{duration:number;ms:number;fps:number|null;marks:Mark[];seek:(n:number)=>void}){
 const [span,setSpan]=useState(160),[page,setPage]=useState(0)
 const total=fps?Math.max(1,Math.ceil(duration/1000*fps)):0
 const current=fps?clamp(Math.round(ms/1000*fps),Math.max(0,total-1)):0
 const start=clamp(page*span,Math.max(0,total-span))
 const count=Math.min(span,total-start)
 const markerFrames=useMemo(()=>new Set(marks.filter(m=>m.time_ms!==null).map(m=>Math.round((m.time_ms||0)/1000*(fps||1)))),[marks,fps])
 useEffect(()=>{if(fps&&total&&!(current>=start&&current<start+count))setPage(Math.floor(current/span))},[current,total,span])
 return <div className="rw-timeline" aria-label="Review timeline">
   <div className="rw-ruler">
     <input aria-label="Timeline time" type="range" min="0" max={Math.max(1,Math.round(duration))} step="1" disabled={!duration} value={clamp(ms,duration)} onChange={e=>seek(e.target.valueAsNumber)}/>
     {duration>0&&marks.filter(m=>m.time_ms!==null).map(m=><button type="button" className="rw-marker" title={stamp(m.time_ms!)+' · '+(m.comment||m.text||'Annotation')} aria-label={'Seek annotation '+stamp(m.time_ms!)} key={m.id} style={{left:(clamp(m.time_ms!,duration)/duration*100)+'%',background:m.color}} onClick={()=>seek(m.frame!==null&&m.frame_rate?frameTime(m.frame,m.frame_rate):m.time_ms!+1)}/>)}
   </div>
   {fps&&total>0?<><div className="rw-frame-tools"><small>{current+1}/{total} frames · {fps} FPS (CFR)</small><button type="button" disabled={start===0} onClick={()=>{const p=Math.max(0,Math.floor(start/span)-1);setPage(p);seek(frameTime(p*span,fps))}}>‹ {span}</button><button type="button" disabled={start+count>=total} onClick={()=>{const p=Math.floor(start/span)+1;setPage(p);seek(frameTime(Math.min(total-1,p*span),fps))}}>{span} ›</button><label>Zoom <select aria-label="Frame ruler zoom" value={span} onChange={e=>{setSpan(Number(e.target.value));setPage(Math.floor(current/Number(e.target.value)))}}><option value="40">40 frames</option><option value="160">160 frames</option><option value="320">320 frames</option></select></label></div>
   <div className="rw-frames" style={{gridTemplateColumns:'repeat('+Math.max(1,count)+', minmax(4px,1fr))'}}> {Array.from({length:count},(_,i)=>start+i).map(f=><button type="button" key={f} aria-label={'Frame '+f} title={'Frame '+f+' · '+stamp(f*1000/fps)} className={(current===f?'current ':'')+(markerFrames.has(f)?'marked ':'')+(f%10===0?'major':'')} onClick={()=>seek(frameTime(f,fps))}>{span===40||f%10===0?f:''}</button>)}</div></>:<small>Time-based ruler · choose the source constant frame rate to reveal individual frames.</small>}
 </div>
}


function LazyThumbnail({asset,onDuration}:{asset:Item,onDuration?:(ms:number)=>void}){
 const ref=useRef<HTMLSpanElement>(null),[seen,setSeen]=useState(false)
 useEffect(()=>{const el=ref.current;if(!el)return;const obs=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){setSeen(true);obs.disconnect()}},{rootMargin:'80px'});obs.observe(el);return()=>obs.disconnect()},[asset.id])
 return <span ref={ref} className="rw-thumb-inner">{seen?(isVideo(asset)?<video muted playsInline preload="metadata" src={url(asset.id)+'#t=0.08'} onLoadedMetadata={e=>{if(Number.isFinite(e.currentTarget.duration))onDuration?.(e.currentTarget.duration*1000)}}/>:<img loading="lazy" src={url(asset.id)} alt=""/>):'Preview'}</span>
}

function statusColor(status:string){return ['Approved','Completed'].includes(status)?'#288f69':status==='Waiting for Review'?'#9a71db':['Revision Required','Rejected','Blocked','Cancelled'].includes(status)?'#d65468':status==='In Progress'?'#267db9':status==='Assigned'?'#c78a37':'#596174'}
type Segment={shot:Shot,asset?:Item,duration:number,known:boolean,status:string,start:number}
function PlaylistTimeline({segments,index,ms,choose,onDuration}:{segments:Segment[],index:number,ms:number,choose:(i:number)=>void,onDuration:(id:string,ms:number)=>void}){
 const [hover,setHover]=useState<number|null>(null)
 const total=segments.reduce((n,s)=>n+s.duration,0),unknown=segments.some(s=>!s.known),current=segments[index]
 const global=current?current.start+Math.min(ms,current.duration):0
 const position=total?Math.min(100,global/total*100):0
 const h=hover===null?undefined:segments[hover]
 return <section className="rw-global" aria-label="Full playlist timeline">
   <div className="rw-global-caption"><strong>Entire playlist</strong><output aria-label="Full movie timecode">{stamp(global)} / {unknown?'≈ ':''}{stamp(total)} · {Math.round(position)}%</output>{unknown&&<small>Unloaded clip durations are estimated until metadata loads.</small>}</div>
   <div className="rw-global-track" onMouseLeave={()=>setHover(null)}>
    {segments.map((s,i)=><button type="button" key={s.shot.id} aria-label={'Jump to '+s.shot.label+' · '+s.status+' · '+(s.known?'':'estimated ')+stamp(s.duration)} title={s.shot.label+' · '+s.status} aria-current={i===index?'true':undefined}
      style={{flexGrow:s.duration,background:statusColor(s.status)}} className={'rw-global-segment '+(i===index?'active':'')+(s.known?'':' estimated')} onMouseEnter={()=>setHover(i)} onFocus={()=>setHover(i)} onBlur={()=>setHover(null)} onClick={()=>choose(i)}><span>{i+1}</span></button>)}
    {total>0&&<i className="rw-global-playhead" style={{left:position+'%'}} aria-hidden="true"/>}
    {h&&hover!==null&&<div className="rw-global-hover" style={{left:Math.min(88,Math.max(12,(h.start+h.duration/2)/Math.max(1,total)*100))+'%'}} role="tooltip">
      {h.asset&&<LazyThumbnail key={h.asset.id} asset={h.asset} onDuration={n=>onDuration(h.asset!.id,n)}/>}
      <strong>{h.shot.label}</strong><small>{h.status} · {h.known?'':'≈ '}{stamp(h.duration)}</small><small>{stamp(h.start)} → {stamp(h.start+h.duration)}</small></div>}
   </div>
   <div className="rw-global-legend">{['Completed','In Progress','Waiting for Review','Revision Required','Assigned','Backlog'].map(s=><small key={s}><i style={{background:statusColor(s)}}/>{s}</small>)}</div>
 </section>
}

export function ReviewWorkspace({initialProject,initialPlaylist}:{initialProject?:string;initialPlaylist?:string}){
 const {d,open,admin,lead,go}=useStudio()
 const projects=rows(d,'projects')
 const [project,setProject]=useState(initialProject&&projects.some(p=>p.id===initialProject)?initialProject:projects[0]?.id||'')
 const [lists,setLists]=useState<Playlist[]>([]),[draft,setDraft]=useState<Playlist|null>(null),[base,setBase]=useState('')
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('')
 const [shotIndex,setShotIndex]=useState(0),[groupEditor,setGroupEditor]=useState<'add'|'edit'|null>(null),[groupName,setGroupName]=useState(''),[groupIds,setGroupIds]=useState<string[]>([]),[groupSearch,setGroupSearch]=useState('')
 const [newName,setNewName]=useState(''),[showNew,setShowNew]=useState(false)
 const [compare,setCompare]=useState(false),[playing,setPlaying]=useState(false),[loop,setLoop]=useState(false),[rate,setRate]=useState(1),[mute,setMute]=useState(false),[showMarks,setShowMarks]=useState(true),[loopShot,setLoopShot]=useState(false)
 const workspaceRef=useRef<HTMLElement>(null)
 const [annotationTool,setAnnotationTool]=useState<'pen'|'arrow'|'rect'|'ellipse'|'text'|'select'>('pen')
 const [ms,setMs]=useState(0),[fpsText,setFpsText]=useState('')
 const [durations,setDurations]=useState<Record<string,number>>({})
 function rememberDuration(id:string,n:number){if(Number.isFinite(n)&&n>0)setDurations(old=>old[id]===Math.round(n)?old:{...old,[id]:Math.round(n)})}
 const [overlays,setOverlays]=useState<Record<string,Overlay>>({}),[annotation,setAnnotation]=useState<Item|null>(null),[annotationMs,setAnnotationMs]=useState(0)
 const [sizeA,setSizeA]=useState({w:16,h:9}),[sizeB,setSizeB]=useState({w:16,h:9})
 const [mediaError,setMediaError]=useState(''),[reloadMedia,setReloadMedia]=useState(0),[loopNonce,setLoopNonce]=useState(0)
 const aRef=useRef<HTMLVideoElement>(null),bRef=useRef<HTMLVideoElement>(null)
 const requestSerial=useRef(0)
 const projectRow=find(d,'projects',project)
 const editable=!!projectRow&&active(projectRow)
 const media=rows(d,'assets').filter(a=>a.project===project&&isMedia(a))
 const projectEpisodes=rows(d,'episodes').filter(e=>e.project===project)
 const actualShots=rows(d,'shots').filter(sh=>projectEpisodes.some(e=>e.id===sh.episode))
 const refsForShot=(id:string)=>{const tasks=rows(d,'episodeWork').filter(w=>w.shot===id).map(w=>w.task);return media.filter(a=>tasks.includes(a.task)).sort((a,b)=>String(b.created).localeCompare(String(a.created))).map(a=>a.id).slice(0,25)}
 function fillActualShot(id:string){const sh=actualShots.find(s=>s.id===id);if(!sh)return;const ep=projectEpisodes.find(e=>e.id===sh.episode);setGroupName((ep?.code+' · '+sh.code+' · '+sh.name).slice(0,120));setGroupIds(refsForShot(id))}
 const idx=clamp(shotIndex,Math.max(0,(draft?.shots.length||1)-1))
 const shot=draft?.shots[idx]
 const primary=media.find(a=>a.id===shot?.primary)
 const secondary=compare?media.find(a=>a.id===shot?.compare):undefined
 const firstOverlay=primary?overlays[primary.id]:undefined
 const secondOverlay=secondary?overlays[secondary.id]:undefined
 const fps=shot?.fps??firstOverlay?.fps??null
 const duration=primary?(isVideo(primary)?(durations[primary.id]||primary.duration_ms||0):(shot?.still_seconds||2)*1000):0
 let offset=0
 const segments:Segment[]=(draft?.shots||[]).map((s,i)=>{
   const a=media.find(x=>x.id===s.primary)
   const actual=isVideo(a)?(durations[a!.id]||a?.duration_ms):(s.still_seconds||2)*1000
   const length=actual||Math.max(500,(s.still_seconds||2)*1000)
   const status=a?(taskOf(a)?.status||versionOf(a)?.status||'Attachment'):'Missing preview'
   const start=offset;offset+=length;return {shot:s,asset:a,duration:length,known:!!actual,status,start}
 })
 const dirty=!!draft&&JSON.stringify(clean(draft))!==base
 const canLeave=()=>!dirty||window.confirm('Discard unsaved playlist changes?')
 function taskOf(a:Item){return a.task?find(d,'tasks',a.task):undefined}
 function stageOf(a:Item){return taskOf(a)?.stage||''}
 function stageName(a:Item){return find(d,'pipeline',stageOf(a))?.name||'Project attachment'}
 function versionOf(a:Item){return a.version?find(d,'versions',a.version):undefined}
 function caption(a:Item){return stageName(a)+' · '+(versionOf(a)?'v'+versionOf(a)?.number:'Attachment')+' · '+(taskOf(a)?.name||a.name)+' / '+a.name}
 function adopt(p:Playlist|null){setDraft(p);setBase(p?JSON.stringify(clean(p)):'');setShotIndex(0);setMs(0);setPlaying(false);setCompare(!!p?.shots[0]?.compare)}
 async function load(projectId:string,selectId?:string){const serial=++requestSerial.current;setBusy(true);setError('');try{const r:Playlist[]=await api('review-playlists?project='+encodeURIComponent(projectId));if(serial!==requestSerial.current)return;setLists(r);adopt(r.find(p=>p.id===selectId)||r[0]||null)}catch(e:any){if(serial===requestSerial.current)setError(e.message)}finally{if(serial===requestSerial.current)setBusy(false)}}
 useEffect(()=>{if(project)load(project,project===initialProject?initialPlaylist:undefined);else {setLists([]);adopt(null)}},[project])
 useEffect(()=>{if(!project&&projects.length)setProject(projects[0].id)},[projects.length])
 useEffect(()=>{const handler=(e:BeforeUnloadEvent)=>{if(dirty){e.preventDefault()}};window.addEventListener('beforeunload',handler);return()=>window.removeEventListener('beforeunload',handler)},[dirty])
 function editShot(patch:Partial<Shot>){if(!draft||!shot||!editable)return;setDraft({...draft,shots:draft.shots.map((s,i)=>i===idx?{...s,...patch}:s)})}
 function choose(i:number,keepPlaying=false){if(!draft?.shots.length)return;setShotIndex(clamp(i,draft.shots.length-1));setPlaying(keepPlaying);setMs(0);for(const el of [aRef.current,bRef.current])if(el){el.pause();if(Number.isFinite(el.duration))el.currentTime=0}}
 function advance(){if(!draft||!shot)return;if(loopShot){seek(0,false);setLoopNonce(n=>n+1);aRef.current?.play().catch(()=>setPlaying(false));return}if(idx+1<draft.shots.length)choose(idx+1,true);else if(loop)choose(0,true);else setPlaying(false)}
 function seek(target:number,stop=true){
   const el=aRef.current,other=bRef.current
   const t=clamp(target,Math.max(0,duration-.1))
   if(stop){setPlaying(false);el?.pause();other?.pause()}
   if(el&&Number.isFinite(el.duration))el.currentTime=clamp(t/1000,Math.max(0,el.duration-.0001))
   if(other&&Number.isFinite(other.duration))other.currentTime=clamp(t/1000,Math.max(0,other.duration-.0001))
   setMs(t)
 }
 useEffect(()=>{
   setMediaError('');setMs(0);const a=aRef.current,b=bRef.current;setSizeA({w:a?.videoWidth||16,h:a?.videoHeight||9});setSizeB({w:b?.videoWidth||16,h:b?.videoHeight||9});if(primary&&a&&Number.isFinite(a.duration))rememberDuration(primary.id,a.duration*1000);if(secondary&&b&&Number.isFinite(b.duration))rememberDuration(secondary.id,b.duration*1000)
   setFpsText(shot?.fps==null?'':String(shot.fps))
 },[primary?.id,idx,reloadMedia])
 useEffect(()=>{
   let live=true;const ids=[primary?.id,secondary?.id].filter((v):v is string=>!!v)
   async function get(){try{const result=await Promise.all(ids.map(async id=>[id,await api('media-reviews/'+id)] as const));if(live)setOverlays(old=>({...old,...Object.fromEntries(result)}))}catch(e:any){if(live)setError(e.message)}}
   if(ids.length)get()
   const timer=window.setInterval(()=>{if(!document.hidden&&ids.length)get()},10000)
   return()=>{live=false;window.clearInterval(timer)}
 },[primary?.id,secondary?.id,annotation?.id])
 useEffect(()=>{
   const el=aRef.current
   if(!el||typeof el.requestVideoFrameCallback!=='function')return
   let handle=0,live=true
   const tick:VideoFrameRequestCallback=(_,meta)=>{if(live){setMs(Math.round(meta.mediaTime*1000));handle=el.requestVideoFrameCallback(tick)}}
   handle=el.requestVideoFrameCallback(tick);return()=>{live=false;el.cancelVideoFrameCallback(handle)}
 },[primary?.id,reloadMedia,idx])
 useEffect(()=>{
   if(!playing||!primary)return
   if(!isVideo(primary)){const start=performance.now(),at=ms;let timer=window.setInterval(()=>{const n=at+(performance.now()-start)*rate;setMs(Math.min(n,duration));if(n>=duration&&duration>0){clearInterval(timer);advance()}},40);return()=>clearInterval(timer)}
 },[playing,primary?.id,duration,rate,idx,loop,loopShot,loopNonce])
 useEffect(()=>{
   const a=aRef.current,b=bRef.current
   for(const el of [a,b])if(el){el.playbackRate=rate;if(playing){if(el===a&&el.ended)el.currentTime=0;el.play().catch(()=>{setMediaError('Playback blocked. Press Play again.');setPlaying(false)})}else el.pause()}
 },[playing,primary?.id,secondary?.id,rate,reloadMedia,idx])
 useEffect(()=>{
   const b=bRef.current,a=aRef.current
   if(!b||!Number.isFinite(b.duration)||!b.readyState)return
   const t=clamp((a?a.currentTime:ms/1000),Math.max(0,b.duration-.001))
   if(Math.abs(b.currentTime-t)>.12)b.currentTime=t
   if(a&&a.paused&&!b.paused)b.pause()
 },[ms,secondary?.id])
 function selectVersion(id:string,side:'primary'|'compare'){if(!shot)return;setPlaying(false);if(side==='primary')editShot({primary:id,compare:shot.compare===id?null:shot.compare});else editShot({compare:id||null})}
 const variants=(shot?.assets||[]).map(id=>media.find(a=>a.id===id)).filter((a):a is Item=>!!a)
 function selector(side:'primary'|'compare',val?:Item){
   const v=side==='primary'?primary:secondary,st=v?stageOf(v):''
   const groups=Array.from(new Set(variants.map(stageOf)))
   const options=variants.filter(a=>stageOf(a)===st&&!(side==='compare'&&a.id===primary?.id)).sort((a,b)=>(versionOf(b)?.number||0)-(versionOf(a)?.number||0))
   return <div className="rw-selectors"><label>Stage <select aria-label={side+' stage'} disabled={!editable} value={v?st:'__none'} onChange={e=>{const chosen=variants.filter(a=>stageOf(a)===e.target.value&&!(side==='compare'&&a.id===primary?.id)).sort((a,b)=>(versionOf(b)?.number||0)-(versionOf(a)?.number||0))[0];if(chosen)selectVersion(chosen.id,side)}}>{!v&&<option value="__none">Choose stage</option>}{groups.map(g=><option key={g} value={g}>{find(d,'pipeline',g)?.name||'Project attachment'}</option>)}</select></label><label>Version <select aria-label={side+' version'} disabled={!editable} value={v?.id||''} onChange={e=>selectVersion(e.target.value,side)}>{!v&&<option value="">Choose version</option>}{options.map(a=><option key={a.id} value={a.id}>{versionOf(a)?'v'+versionOf(a)?.number:'Attachment'} · {a.name}</option>)}</select></label></div>
 }
 async function save(){
   if(!draft||!editable||busy)return
   setBusy(true);setError('');try{const p:Playlist=await api('review-playlists/'+draft.id,clean(draft),'PUT');setLists(ls=>ls.map(x=>x.id===p.id?p:x));setDraft(p);setBase(JSON.stringify(clean(p)));setNotice('Saved · revision '+p.revision)}catch(e:any){setError(e.message)}finally{setBusy(false)}
 }
 async function create(){if(!project||!newName.trim()||busy||!editable)return;setBusy(true);setError('');try{const p:Playlist=await api('review-playlists',{project,name:newName.trim(),shots:[]});setLists(ls=>[p,...ls]);adopt(p);setShowNew(false);setNewName('');setNotice('Playlist created')}catch(e:any){setError(e.message)}finally{setBusy(false)}}
 async function remove(){if(!draft||busy||!window.confirm('Delete playlist '+draft.name+'? Preview files and annotations remain unchanged.'))return;setBusy(true);setError('');try{await api('review-playlists/'+draft.id+'?revision='+draft.revision,undefined,'DELETE');const next=lists.filter(p=>p.id!==draft.id);setLists(next);adopt(next[0]||null)}catch(e:any){setError(e.message)}finally{setBusy(false)}}
 function group(mode:'add'|'edit'){if(!draft||!editable)return;setPlaying(false);setGroupEditor(mode);setGroupName(mode==='edit'&&shot?shot.label:'Shot '+String(draft.shots.length+1).padStart(3,'0'));setGroupIds(mode==='edit'&&shot?shot.assets:[]);setGroupSearch('')}
 function finishGroup(){if(!draft||!groupName.trim()||!groupIds.length||!editable)return;const ids=groupIds.filter(id=>media.some(a=>a.id===id));if(!ids.length)return;const prev=groupEditor==='edit'?shot:undefined;const first=prev&&ids.includes(prev.primary)?prev.primary:ids[0];const next=prev?.compare&&ids.includes(prev.compare)&&prev.compare!==first?prev.compare:ids.find(id=>id!==first)||null
   const item:Shot={id:prev?.id||crypto.randomUUID(),label:groupName.trim(),assets:ids,primary:first,compare:next,fps:prev?.fps??null,still_seconds:prev?.still_seconds??2}
   setDraft({...draft,shots:prev?draft.shots.map((s,i)=>i===idx?item:s):[...draft.shots,item]});if(!prev)setShotIndex(draft.shots.length);setGroupEditor(null);setCompare(!!next);setMs(0)
 }
 function order(delta:number){if(!draft||!editable)return;const n=idx+delta;if(n<0||n>=draft.shots.length)return;const items=[...draft.shots];[items[idx],items[n]]=[items[n],items[idx]];setDraft({...draft,shots:items});setShotIndex(n)}
 function chooseCard(i:number,id:string){if(!draft||!editable)return;const card=draft.shots[i];if(i===idx){setPlaying(false);setMs(0)}setDraft({...draft,shots:draft.shots.map((s,n)=>n===i?{...s,primary:id,compare:s.compare===id?null:s.compare}:s)})}
 function batchShots(){if(!draft||!editable||!groupIds.length)return;const selected=groupIds.map(id=>media.find(a=>a.id===id)).filter((a):a is Item=>!!a).slice(0,100-draft.shots.length);if(!selected.length)return;const items:Shot[]=selected.map(a=>({id:crypto.randomUUID(),label:(taskOf(a)?.name||a.name).slice(0,120),assets:[a.id],primary:a.id,compare:null,fps:null,still_seconds:2}));setShotIndex(draft.shots.length);setDraft({...draft,shots:[...draft.shots,...items]});setGroupEditor(null);setPlaying(false);setCompare(false)}
 function removeShot(){if(!draft||!editable||!shot)return;setPlaying(false);setDraft({...draft,shots:draft.shots.filter((_,i)=>i!==idx)});setShotIndex(Math.max(0,Math.min(idx,draft.shots.length-2)))}
 function annotate(a:Item,other=false,tool:typeof annotationTool='pen'){setPlaying(false);setAnnotationTool(tool);const t=other?(bRef.current?.currentTime||0)*1000:ms;setAnnotationMs(!other&&fps?frameTime(Math.round(t/1000*fps),fps):t+.2);setAnnotation(a)}
 const annVersion=annotation?.version?find(d,'versions',annotation.version):undefined
 const annTask=annotation?taskOf(annotation):undefined
 const annCan=!!annotation&&editable&&(admin||!!annTask&&(lead(annTask.department)||annTask.employee===d.me||annTask.reviewer===d.me))
 const annDecision=annVersion&&editable&&annVersion.status===review&&annTask&&(admin||annTask.reviewer===d.me)&&!rows(d,'reviews').some(r=>r.version===annVersion.id)
 useEffect(()=>{const handler=(e:KeyboardEvent)=>{if(document.querySelector('dialog[open]')||['INPUT','TEXTAREA','SELECT','BUTTON'].includes((e.target as HTMLElement)?.tagName))return;if(e.code==='Space'&&primary){e.preventDefault();setPlaying(p=>!p)}else if((e.key==='ArrowLeft'||e.key==='ArrowRight')&&fps&&isVideo(primary)){e.preventDefault();seek(frameTime(clamp(Math.round(ms/1000*fps)+(e.key==='ArrowLeft'?-1:1),Math.max(0,Math.ceil(duration/1000*fps)-1)),fps))}};window.addEventListener('keydown',handler);return()=>window.removeEventListener('keydown',handler)},[primary?.id,fps,ms,duration])
 function viewport(a:Item|undefined,side:'primary'|'compare'){
   const left=side==='primary',ref=left?aRef:bRef,size=left?sizeA:sizeB,setSize=left?setSizeA:setSizeB
   return <div className="rw-view"><div className="rw-viewhead"><span className="rw-side">{left?'A':'B'}</span><strong>{a?stageName(a)+' · '+(versionOf(a)?'v'+versionOf(a)?.number:'Attachment'):'Choose comparison'}</strong>{a&&<button type="button" onClick={()=>annotate(a,!left)}>Annotate</button>}{a&&a.task&&<button type="button" onClick={()=>{if(canLeave())go('tasks',a.task,'Versions')}}>Versions</button>}</div>
     <div className="rw-picture">
     {a?(isVideo(a)?<video key={a.id+'-'+reloadMedia+'-'+idx} ref={ref} src={url(a.id)} muted={!left||mute} playsInline preload="auto" onLoadedMetadata={e=>{const v=e.currentTarget;setSize({w:v.videoWidth||16,h:v.videoHeight||9});v.playbackRate=rate;rememberDuration(a.id,v.duration*1000);if(!left)v.currentTime=clamp(ms/1000,Math.max(0,v.duration-.001));if(playing)v.play().catch(()=>setPlaying(false))}} onTimeUpdate={e=>{if(left&&typeof e.currentTarget.requestVideoFrameCallback!=='function')setMs(e.currentTarget.currentTime*1000)}} onSeeked={e=>{if(left&&typeof e.currentTarget.requestVideoFrameCallback!=='function')setMs(e.currentTarget.currentTime*1000)}} onEnded={()=>{if(left&&playing)advance()}} onError={()=>{setPlaying(false);setMediaError('Could not load '+a.name+'. Reload the preview to refresh its link.')}}/>:<img key={a.id+'-'+reloadMedia+'-'+idx} src={url(a.id)} alt={a.name} onLoad={e=>setSize({w:e.currentTarget.naturalWidth,h:e.currentTarget.naturalHeight})} onError={()=>setMediaError('Could not load '+a.name)}/>):<div className="rw-empty">Add another stage or version to this shot group.</div>}
     {a&&showMarks&&<Artwork size={size} marks={(left?firstOverlay:secondOverlay)?.marks||[]} video={!!isVideo(a)} ms={left?ms:(bRef.current?.currentTime??ms/1000)*1000}/>}
     </div>{selector(side,a)}</div>
 }
 return <section ref={workspaceRef} className="rw-workspace" aria-label="Review playlist workspace">
  <div className="rw-top"><div><h2>Review player</h2><small>Compare stage versions · frame review · ordered playlists</small></div><div className="rw-projects"><label>Project <select aria-label="Review project" value={project} onChange={e=>{if(canLeave())setProject(e.target.value)}}><option value="">Choose project</option>{projects.map(p=><option value={p.id} key={p.id}>{p.name}</option>)}</select></label>
   <label>Playlist <select aria-label="Review playlist" value={draft?.id||''} onChange={e=>{if(canLeave())adopt(lists.find(p=>p.id===e.target.value)||null)}}><option value="">Choose playlist</option>{lists.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label><button type="button" disabled={!editable||busy} onClick={()=>{if(canLeave())setShowNew(!showNew)}}>＋ Playlist</button><button type="button" disabled={!draft||!editable||!media.length||draft.shots.length>=100} className="primary" onClick={()=>group('add')}>＋ Add shots</button><button type="button" disabled={!draft||busy||!dirty||!editable} onClick={save}>Save playlist</button><button type="button" disabled={!draft||busy} onClick={()=>{if(canLeave())load(project,draft?.id)}}>Reload</button><button type="button" disabled={!draft||busy} onClick={remove}>Delete playlist</button></div></div>
  {showNew&&<form className="rw-new" onSubmit={e=>{e.preventDefault();create()}}><label>Playlist name <input aria-label="Playlist name" value={newName} maxLength={120} onChange={e=>setNewName(e.target.value)} autoFocus required/></label><button type="submit" disabled={!newName.trim()||busy}>Create playlist</button><button type="button" onClick={()=>setShowNew(false)}>Cancel</button></form>}
  {error&&<p role="alert" className="error">{error}</p>}{mediaError&&<p role="alert" className="error">{mediaError} <button type="button" onClick={()=>setReloadMedia(x=>x+1)}>Reload previews</button></p>}
  {draft&&<><div className="rw-caption"><label>Playlist title <input aria-label="Playlist title" value={draft.name} maxLength={120} disabled={!editable} onChange={e=>setDraft({...draft,name:e.target.value})}/></label><strong>{shot?.label||'No shots'} · {draft.shots.length?idx+1:0}/{draft.shots.length}</strong><output role="status">{dirty?'Unsaved playlist changes':notice||'Saved playlist'}</output></div>
   <div className={'rw-viewports '+(compare?'compare':'')}>{viewport(primary,'primary')}{compare&&viewport(secondary,'compare')}</div>
   <Timeline duration={duration} ms={ms} fps={isVideo(primary)?fps:null} marks={firstOverlay?.marks||[]} seek={seek}/>
   <PlaylistTimeline segments={segments} index={idx} ms={ms} choose={i=>choose(i,false)} onDuration={rememberDuration}/>
   <div className="rw-transport">
    <button type="button" aria-label="Previous shot" disabled={idx===0||!shot} onClick={()=>choose(idx-1,playing)}>⏮</button>
    <button type="button" aria-label="Previous frame" disabled={!fps||!isVideo(primary)} onClick={()=>seek(frameTime(Math.max(0,Math.round(ms/1000*fps!)-1),fps!))}>‹ Frame</button>
    <button type="button" className="primary" disabled={!primary||duration===0} onClick={()=>{if(!playing){if(ms>=duration-.1)seek(0,false);setPlaying(true)}else setPlaying(false)}}>{playing?'Pause':'Play playlist'}</button>
    <button type="button" aria-label="Next frame" disabled={!fps||!isVideo(primary)} onClick={()=>seek(frameTime(Math.min(Math.max(0,Math.ceil(duration/1000*fps!)-1),Math.round(ms/1000*fps!)+1),fps!))}>Frame ›</button>
    <button type="button" aria-label="Next shot" disabled={!shot||idx>=draft.shots.length-1} onClick={()=>choose(idx+1,playing)}>⏭</button>
    <output>{stamp(ms)} / {stamp(duration)}</output>
    <label>Speed <select aria-label="Playback speed" value={rate} onChange={e=>setRate(Number(e.target.value))}><option value=".25">0.25×</option><option value=".5">0.5×</option><option value="1">1×</option><option value="1.5">1.5×</option><option value="2">2×</option></select></label>
    <button type="button" aria-pressed={loop} onClick={()=>{setLoop(!loop);setLoopShot(false)}}>Loop playlist</button><button type="button" aria-pressed={loopShot} onClick={()=>{setLoopShot(!loopShot);setLoop(false)}}>Loop shot</button><button aria-pressed={mute} type="button" onClick={()=>setMute(!mute)}>{mute?'Unmute':'Mute'}</button><button type="button" aria-pressed={showMarks} onClick={()=>setShowMarks(!showMarks)}>Annotations</button><button type="button" onClick={()=>{if(document.fullscreenElement)document.exitFullscreen?.();else workspaceRef.current?.requestFullscreen?.().catch(()=>setMediaError('Fullscreen unavailable'))}}>Full screen</button>
    <button type="button" aria-pressed={compare} onClick={()=>{setCompare(!compare);if(!compare&&shot&&!shot.compare){const id=shot.assets.find(id=>id!==shot.primary);if(id)editShot({compare:id})}}}>Side by side</button>
    {isVideo(primary)&&<label>Source FPS (CFR) <input aria-label="Playlist source frame rate" type="number" min="1" max="120" step="any" placeholder={fps?String(fps):'e.g. 25'} disabled={!editable} value={fpsText} onChange={e=>setFpsText(e.target.value)} onBlur={()=>{const f=fpsText===''?null:Number(fpsText);if(f===null||Number.isFinite(f)&&f>=1&&f<=120)editShot({fps:f});else setFpsText(shot?.fps==null?'':String(shot.fps))}}/></label>}
   <div className="rw-annotate-tools" aria-label="Frame annotation toolbar">{(['pen','arrow','rect','ellipse','text'] as const).map(t=><button type="button" key={t} disabled={!primary||!editable} onClick={()=>primary&&annotate(primary,false,t)}>{({pen:'✎ Pen',arrow:'↗ Arrow',rect:'□ Rectangle',ellipse:'○ Circle',text:'T Text'})[t]}</button>)}</div></div>
   {firstOverlay?.marks.length? <div className="rw-marks"><strong>Annotations</strong>{firstOverlay.marks.map(m=><button key={m.id} type="button" onClick={()=>{if(m.time_ms!==null)seek(m.frame!==null&&m.frame_rate?frameTime(m.frame,m.frame_rate):m.time_ms);else if(primary)annotate(primary)}}><span style={{background:m.color}}/>{m.time_ms===null?'Image':stamp(m.time_ms)} {m.comment||m.text||m.kind}</button>)}</div>:null}
   <div className="rw-cut"><div className="rw-cuthead"><strong>Playlist · {draft.shots.length} shots</strong><button type="button" onClick={()=>group('add')} disabled={!editable||!media.length||draft.shots.length>=100}>＋ Add shot</button><button type="button" onClick={()=>group('edit')} disabled={!shot||!editable}>Group previews</button><button type="button" onClick={()=>order(-1)} disabled={!editable||idx===0}>Move left</button><button type="button" onClick={()=>order(1)} disabled={!editable||idx>=draft.shots.length-1}>Move right</button><button type="button" onClick={removeShot} disabled={!editable||!shot}>Remove shot</button></div>
   <div className="rw-cards">{draft.shots.map((s,i)=>{const preview=media.find(a=>a.id===s.primary);const cardAssets=s.assets.map(id=>media.find(a=>a.id===id)).filter((a):a is Item=>!!a);const stage=preview?stageOf(preview):'';const stages=Array.from(new Set(cardAssets.map(stageOf)));return <article key={s.id} data-current={idx===i} className="rw-card"><button type="button" aria-pressed={idx===i} className="rw-card-open" onClick={()=>choose(i)}><span className="rw-thumb">{preview?<LazyThumbnail asset={preview} onDuration={n=>rememberDuration(preview.id,n)}/>:'No preview'}</span><strong>{String(i+1).padStart(2,'0')} / {s.label}</strong></button><select aria-label={s.label+' stage'} disabled={!editable} value={stage} onChange={e=>{const found=cardAssets.filter(a=>stageOf(a)===e.target.value).sort((a,b)=>(versionOf(b)?.number||0)-(versionOf(a)?.number||0))[0];if(found)chooseCard(i,found.id)}}>{stages.map(st=><option key={st} value={st}>{find(d,'pipeline',st)?.name||'Attachment'}</option>)}</select><select aria-label={s.label+' version'} disabled={!editable} value={s.primary} onChange={e=>chooseCard(i,e.target.value)}>{cardAssets.filter(a=>stageOf(a)===stage).sort((a,b)=>(versionOf(b)?.number||0)-(versionOf(a)?.number||0)).map(a=><option key={a.id} value={a.id}>{versionOf(a)?'v'+versionOf(a)?.number:'Attachment'} · {a.name}</option>)}</select><small>{s.assets.length} linked previews</small></article>})}{!draft.shots.length&&<p>Add each shot, then explicitly group its Layout, Animation, Render and other task-version previews.</p>}</div></div>
   {shot&&!isVideo(primary)&&editable&&<label className="rw-hold">Still image hold (seconds) <input type="number" min=".5" max="60" step=".5" value={shot.still_seconds} onChange={e=>{if(e.target.valueAsNumber>=.5&&e.target.valueAsNumber<=60)editShot({still_seconds:e.target.valueAsNumber})}}/></label>}
  </>}
  {!draft&&!showNew&&<div className="rw-empty"><h3>No review playlist selected</h3><p>Create a playlist in a project after uploading previews to its tasks or version attachments.</p></div>}
  {groupEditor&&<div className="rw-group"><div className="row"><h3>{groupEditor==='add'?'Add shot':'Edit shot preview grouping'}</h3><button type="button" onClick={()=>setGroupEditor(null)}>Close</button></div><p>Choose a production shot to group its real stage/version previews, or select preview files manually.</p>{actualShots.length>0&&<label>Shot from episode<select aria-label="Shot from episode" defaultValue="" onChange={e=>fillActualShot(e.target.value)}><option value="">Select an existing shot</option>{actualShots.map(sh=><option key={sh.id} value={sh.id} disabled={!refsForShot(sh.id).length}>{projectEpisodes.find(e=>e.id===sh.episode)?.code} · {sh.code} · {sh.name} ({refsForShot(sh.id).length} previews)</option>)}</select></label>}<label>Shot label<input aria-label="Shot label" maxLength={120} value={groupName} onChange={e=>setGroupName(e.target.value)}/></label><input type="search" placeholder="Filter by task, stage, version or filename" aria-label="Filter previews" value={groupSearch} onChange={e=>setGroupSearch(e.target.value)}/>
   <div className="rw-group-list">{media.filter(a=>caption(a).toLowerCase().includes(groupSearch.toLowerCase())).map(a=><label key={a.id}><input type="checkbox" checked={groupIds.includes(a.id)} disabled={groupIds.length>=25&&!groupIds.includes(a.id)} onChange={e=>setGroupIds(ids=>e.target.checked?[...ids,a.id]:ids.filter(id=>id!==a.id))}/><span>{caption(a)}</span></label>)}</div><button className="primary" type="button" disabled={!groupName.trim()||!groupIds.length} onClick={finishGroup}>Apply {groupIds.length} previews as one shot</button>{groupEditor==='add'&&<button type="button" disabled={!groupIds.length||draft!.shots.length>=100} onClick={batchShots}>Add selected previews as separate shots</button>}</div>}
  {annotation&&<ReviewCanvas key={annotation.id} asset={annotation} title={caption(annotation)} close={()=>setAnnotation(null)} canEdit={annCan} request={api} initialMs={annotationMs} initialTool={annotationTool} initialFps={annotation.id===primary?.id?(fps??undefined):(secondOverlay?.fps??undefined)} reviewDecision={annDecision?()=>open('review',{id:annVersion.id,note:'',source:annVersion.note}):undefined}/>}
 </section>
}
