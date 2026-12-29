import React,{useEffect,useMemo,useRef,useState} from 'react'
import {Plus,Clapperboard,Film,Image as ImageIcon,ChevronRight,X,CheckSquare,Square,ListVideo} from 'lucide-react'
import {gridKey,selectGrid,groupSelectedPreviewIds,type GridPoint} from './shotSelection'
import {api,Assets,Badge,find,Item,rows,useStudio,review,active,date,name} from './core'

const PRE=[['idea','Idea','ایده'],['character','Character','کاراکتر'],['environment','Environment','محیط'],['style','Style','استایل']]
const STAGES=[['layout','Layout','لی‌اوت'],['animation','Animation','انیمیت'],['render','Render','رندر'],['editing','Editing','تدوین']]
const isPreview=(a:Item)=>a.storage!=='link'&&/^(image|video)\//.test(a.media_type||'')
const src=(a:Item)=>'/api/v1/deliverables/'+a.id+'/download?inline=true'
function Thumb({asset}:{asset?:Item}){
 const ref=useRef<HTMLDivElement>(null); const [seen,setSeen]=useState(false)
 useEffect(()=>{setSeen(false);const el=ref.current;if(!el)return;const ob=new IntersectionObserver(([entry])=>{if(entry.isIntersecting){setSeen(true);ob.disconnect()}},{rootMargin:'80px'});ob.observe(el);return()=>ob.disconnect()},[asset?.id])
 return <div className="shot-thumb" ref={ref}>
  {asset&&seen?(asset.media_type?.startsWith('image/')?<img alt={asset.name} loading="lazy" src={src(asset)}/>:<video src={src(asset)+'#t=0.08'} muted playsInline preload="metadata" aria-label={asset.name}/>):
   <span><ImageIcon size={19}/><small>{asset?'Preview':'No preview'}</small></span>}
  </div>
}
export function ShotBoard({fixedProject}:{fixedProject?:string}){
 const {d,go,open,send,admin,lang}=useStudio();const fa=lang==='fa'
 const projects=rows(d,'projects')
 const [pid,setPid]=useState(fixedProject||projects[0]?.id||'')
 const [eid,setEid]=useState(''),[selected,setSelected]=useState<string|null>(null),[create,setCreate]=useState(false),[add,setAdd]=useState(false),[busy,setBusy]=useState(false),[err,setErr]=useState('')
 const [code,setCode]=useState(''),[title,setTitle]=useState(''),[count,setCount]=useState(2),[mode,setMode]=useState<'design'|'reuse'>('design'),[source,setSource]=useState(''),[characters,setCharacters]=useState<any[]>([])
 const [shotCode,setShotCode]=useState(''),[shotName,setShotName]=useState(''),[query,setQuery]=useState(''),[page,setPage]=useState(0)
 const [versionId,setVersionId]=useState('')
 const [selectMode,setSelectMode]=useState(false),[selectedGrid,setSelectedGrid]=useState<Set<string>>(new Set()),[playlistForm,setPlaylistForm]=useState(false),[playlistName,setPlaylistName]=useState('')
 const anchor=useRef<GridPoint|null>(null)
 const project=find(d,'projects',pid),editable=admin&&!!project&&active(project)
 const episodes=rows(d,'episodes').filter(e=>e.project===pid).sort((a,b)=>a.code.localeCompare(b.code,undefined,{numeric:true}))
 const episode=episodes.find(e=>e.id===eid)||episodes[0]
 const shots=rows(d,'shots').filter(s=>s.episode===episode?.id).sort((a,b)=>a.position-b.position)
 const work=rows(d,'episodeWork').filter(w=>w.episode===episode?.id)
 const allAssets=rows(d,'assets')
 function cell(step:string,shot?:string){const w=work.find(w=>w.step===step&&(shot?w.shot===shot:!w.shot));return w?find(d,'tasks',w.task):undefined}
 function versions(t?:Item){return t?rows(d,'versions').filter(x=>x.task===t.id).sort((a,b)=>b.number-a.number):[]}
 function assets(t?:Item,v?:Item){return t?allAssets.filter(a=>a.task===t.id&&isPreview(a)&&(v?a.version===v.id:!a.version)):[]}
 function preview(t?:Item){const vs=versions(t);let a=assets(t,vs[0]);if(!a.length)a=assets(t);return a.find(x=>x.media_type.startsWith('image/'))||a[0]}
 const selectedTask=selected?find(d,'tasks',selected):undefined
 const selectedWork=selected?work.find(w=>w.task===selected):undefined
 const selectedVersions=versions(selectedTask),chosen=selectedVersions.find(v=>v.id===versionId)||selectedVersions[0]
 const filtered=shots.filter(sh=>[sh.code,sh.name].join(' ').toLowerCase().includes(query.toLowerCase()))
 const shown=filtered.slice(page*12,page*12+12)
 useEffect(()=>{if(fixedProject)setPid(fixedProject);else if(!pid&&projects.length)setPid(projects[0].id)},[fixedProject,projects.length])
 useEffect(()=>{setSelected(null);setPage(0);setQuery('');setCreate(false);setAdd(false);setSelectedGrid(new Set());setSelectMode(false);setPlaylistForm(false);anchor.current=null},[pid,episode?.id])
 useEffect(()=>{setVersionId('')},[selected])
 function openEpisode(){setCode('EP'+String(episodes.length+1).padStart(3,'0'));setTitle('');setCount(2);setMode('design');setSource('');setErr('');setCreate(true);api('episodes/characters').then(setCharacters).catch(e=>setErr(e.message))}
 function openShot(){setShotCode('SH'+String((Math.max(0,...shots.map(s=>s.position))+1)*10).padStart(3,'0'));setShotName('Shot '+String(shots.length+1));setErr('');setAdd(true)}
 async function createEpisode(e:React.FormEvent){e.preventDefault();if(!editable||busy)return;setBusy(true);setErr('');try{const ep=await send('episodes',{project:pid,code,name:title,shot_count:count,character_mode:mode,...mode==='reuse'?{character_source:source}:{}});setEid(ep.id);setCreate(false)}catch(e:any){setErr(e.message)}finally{setBusy(false)}}
 async function createShot(e:React.FormEvent){e.preventDefault();if(!episode||!editable||busy)return;setBusy(true);setErr('');try{await send('episodes/'+episode.id+'/shots',{code:shotCode,name:shotName});setAdd(false)}catch(e:any){setErr(e.message)}finally{setBusy(false)}}
 function choose(t?:Item){if(t)setSelected(t.id)}
 function selectPoint(shot:string,column:number,e:React.MouseEvent,checkbox=false){
   const point={shot,column}
   setSelectMode(true);setSelected(null);setPlaylistForm(false)
   const shift=e.shiftKey,toggle=e.ctrlKey||e.metaKey||checkbox&&!shift,prior=anchor.current
   setSelectedGrid(old=>selectGrid(old,prior,point,filtered.map(s=>s.id),shift,toggle))
   if(!shift)anchor.current=point
 }
 function clearSelection(){setSelectedGrid(new Set());anchor.current=null;setPlaylistForm(false)}
 function toggleMode(){if(selectMode)clearSelection();else setSelected(null);setSelectMode(!selectMode)}
 function stageAssets(sh:Item){return STAGES.map(([step],column)=>{
   const t=cell(step,sh.id)
   const previews=t?allAssets.filter(a=>a.task===t.id&&isPreview(a)).sort((a,b)=>{
     const av=rows(d,'versions').find(v=>v.id===a.version)?.number||0,bv=rows(d,'versions').find(v=>v.id===b.version)?.number||0
     return bv-av||String(b.created||'').localeCompare(String(a.created||''))
   }):[]
   return {column,ids:previews.map(a=>a.id)}
 })}
 const selectedRows=shots.filter(sh=>selectedGrid.has(gridKey({shot:sh.id,column:-1}))||STAGES.some((_,column)=>selectedGrid.has(gridKey({shot:sh.id,column}))))
 const groups=selectedRows.map(sh=>({sh,ids:groupSelectedPreviewIds(selectedGrid,sh.id,stageAssets(sh))})).filter(g=>g.ids.length)
 const missing=selectedRows.length-groups.length,assetCount=new Set(groups.flatMap(g=>g.ids)).size
 const validPlaylist=groups.length>0&&groups.length<=100&&assetCount<=500
 function startPlaylist(){setPlaylistName((episode?.code+' · Review').slice(0,120));setPlaylistForm(true);setErr('')}
 async function createSelectedPlaylist(e:React.FormEvent){
   e.preventDefault();if(!validPlaylist||!playlistName.trim()||busy||!editable)return
   setBusy(true);setErr('')
   try{
     const result=await api('review-playlists',{project:pid,name:playlistName.trim(),shots:groups.map(({sh,ids})=>({id:crypto.randomUUID(),label:((episode?.code||'')+' · '+sh.code+' · '+sh.name).slice(0,120),assets:ids,primary:ids[0],compare:ids.find(id=>allAssets.find(a=>a.id===id)?.task!==allAssets.find(a=>a.id===ids[0])?.task)||ids[1]||null,fps:null,still_seconds:2}))})
     clearSelection();go('reviews',pid,result.id)
   }catch(e:any){setErr(e.message)}finally{setBusy(false)}
 }

 function card(t:Item|undefined,label:string,fallback?:Item,point?:GridPoint){
   const v=versions(t)[0],a=preview(t)||fallback
   const chosenForPlaylist=!!point&&(selectedGrid.has(gridKey(point))||selectedGrid.has(gridKey({shot:point.shot,column:-1})))
   return <button type="button" className={'shot-cell '+(t?.id===selected?'selected ':'')+(chosenForPlaylist?'playlist-selected':'')} disabled={!t} aria-pressed={point&&selectMode?chosenForPlaylist:undefined} title={t?.name||label} onClick={e=>point&&(selectMode||e.ctrlKey||e.metaKey||e.shiftKey)?selectPoint(point.shot,point.column,e):choose(t)} onDoubleClick={()=>{if(point&&t){setSelectMode(false);clearSelection();choose(t)}}}>
     <Thumb asset={a}/><span className="shot-cell-meta"><Badge status={t?.status||'Not created'}/>{v&&<small>v{v.number}</small>}</span>
   </button>
 }
 const mix=cell('mix'),mixStarted=!!mix&&!['Backlog','Assigned'].includes(mix.status)
 return <section className="shot-board panel" aria-label="Episode shot board">
  <div className="shot-board-header"><div><div className="inline"><Clapperboard/><h2>{fa?'قسمت‌ها و پلان‌ها':'Episodes & shots'}</h2></div><small>{fa?'پیش‌تولید قسمت، مراحل پلان و میکس نهایی':'Episode pre-production · shot-by-shot production · final mix'}</small></div>
  <div className="shot-board-controls">{!fixedProject&&<label>{fa?'پروژه':'Project'}<select aria-label="Shot board project" value={pid} onChange={e=>{setPid(e.target.value);setEid('')}}><option value="">Choose project</option>{projects.map(p=><option key={p.id} value={p.id}>{p.name} · {p.kind}</option>)}</select></label>}
    <label>{fa?'قسمت':'Episode'}<select aria-label="Episode" value={episode?.id||''} onChange={e=>setEid(e.target.value)}><option value="">Choose episode</option>{episodes.map(ep=><option key={ep.id} value={ep.id}>{ep.code} · {ep.name}</option>)}</select></label>
    <button type="button" className="primary" disabled={!editable} onClick={openEpisode}><Plus size={16}/> {fa?'قسمت جدید':'New episode'}</button>
    <button type="button" disabled={!editable||!episode||mixStarted} onClick={openShot}><Plus size={16}/> {fa?'افزودن پلان':'Add shot'}</button></div></div>
  {!project&&<p className="blank">Create a project first.</p>}
  {err&&<p role="alert" className="error">{err}</p>}
  {create&&<form className="shot-create" onSubmit={createEpisode}><h3>New episode</h3>
    <label>Episode code <input required value={code} maxLength={40} onChange={e=>setCode(e.target.value)}/></label>
    <label>Episode title <input required value={title} maxLength={180} onChange={e=>setTitle(e.target.value)}/></label>
    <label>Number of shots <input required type="number" min="1" max="30" value={count} onChange={e=>setCount(e.target.valueAsNumber)}/></label>
    <label>Character workflow <select value={mode} onChange={e=>setMode(e.target.value as 'design'|'reuse')}><option value="design">Design new character</option><option value="reuse">Select existing character</option></select></label>
    {mode==='reuse'&&<label>Approved character preview <select required value={source} onChange={e=>setSource(e.target.value)}><option value="">Choose character</option>{characters.map(c=><option value={c.asset} key={c.asset}>{c.code} · {c.episode} · {c.name} · v{c.version}</option>)}</select><small>{!characters.length?'No approved character designs yet. Design one in a previous episode.':'The original preview is referenced, not copied.'}</small></label>}
    <div className="actions"><button type="button" onClick={()=>setCreate(false)}>Cancel</button><button type="submit" className="primary" disabled={busy||mode==='reuse'&&!source}>Create episode & shots</button></div>
  </form>}
  {add&&<form className="shot-create" onSubmit={createShot}><h3>Add shot to {episode?.code}</h3><label>Shot code <input required value={shotCode} onChange={e=>setShotCode(e.target.value)} maxLength={40}/></label>
    <label>Shot name <input required value={shotName} onChange={e=>setShotName(e.target.value)} maxLength={180}/></label><div className="actions"><button type="button" onClick={()=>setAdd(false)}>Cancel</button><button type="submit" className="primary" disabled={busy}>Create shot</button></div></form>}
  {project&&!episode&&<div className="shot-board-blank"><Film size={42}/><h3>No episodes yet</h3><p>Create the first episode; two shots and their production tasks are created by default.</p><button disabled={!editable} className="primary" onClick={openEpisode}>Create first episode</button></div>}
  {episode&&<div className={'shot-board-content '+(selectedTask?'has-detail':'')}>
   <div className="shot-grid-main"><div className="row"><h3>{episode.code} · {episode.name}</h3><small>{shots.length} shots · {episode.character_mode==='reuse'?'Existing character':'New character design'}</small></div>
    <h4>Episode pre-production</h4><div className="shot-pre-grid">{PRE.map(([k,en,per])=><div key={k}><div className="shot-col-head">{fa?per:k==='character'?(episode.character_mode==='reuse'?'Select character':'Design character'):en}</div>{card(cell(k),en,k==='character'&&episode.character_source?allAssets.find(a=>a.id===episode.character_source):undefined)}</div>)}</div>
    <div className="row shot-grid-heading"><h4>Shot production</h4><div className="actions"><button type="button" aria-pressed={selectMode} className={selectMode?'primary':''} onClick={toggleMode}>{selectMode?<CheckSquare size={16}/>:<Square size={16}/>} {fa?'انتخاب پلان‌ها':'Select shots'}</button><input type="search" aria-label="Filter shots" placeholder="Find shot…" value={query} onChange={e=>{setQuery(e.target.value);setPage(0)}}/></div></div>
    {selectMode&&<div className="shot-selection-toolbar">
      <strong>{selectedRows.length} {fa?'پلان انتخاب شده':'shots selected'}</strong>
      <span>{fa?'Ctrl: انتخاب چندتایی · Shift: انتخاب بازه':'Click rows or cells · Ctrl / ⌘ to toggle · Shift to select a range'}</span>
      <button type="button" onClick={()=>{setSelectedGrid(new Set(filtered.map(sh=>gridKey({shot:sh.id,column:-1}))));anchor.current=null}}>{fa?'انتخاب همه':'Select all'}</button>
      <button type="button" onClick={clearSelection}>{fa?'پاک کردن انتخاب':'Clear selection'}</button>
      <button type="button" className="primary" disabled={!validPlaylist||!editable||busy} onClick={startPlaylist}><ListVideo size={16}/> {fa?'ساخت پلی‌لیست':'Create playlist'} ({groups.length})</button>
      {missing>0&&<small role="status">{missing} selected shot(s) have no preview in the selected cell(s); only playable shots will be included.</small>}
      {(groups.length>100||assetCount>500)&&<small role="alert">Select at most 100 shots and 500 previews.</small>}
    </div>}
    {playlistForm&&<form className="shot-selection-toolbar" onSubmit={createSelectedPlaylist}><label>{fa?'نام پلی‌لیست':'Playlist name'} <input autoFocus maxLength={120} required value={playlistName} onChange={e=>setPlaylistName(e.target.value)}/></label><small>{groups.length} shots · {assetCount} linked previews</small><button type="submit" className="primary" disabled={busy||!validPlaylist||!playlistName.trim()}>{fa?'ساخت و باز کردن':'Create & open playlist'}</button><button type="button" onClick={()=>setPlaylistForm(false)}>Cancel</button></form>}
    <div className={'shot-scroll '+(selectMode?'select-mode':'')}><table className="shot-table"><thead><tr><th>Shot</th>{STAGES.map(([k,en,per])=><th key={k}><i className={'step-dot '+k}/>{fa?per:en}</th>)}</tr></thead>
    <tbody>{shown.map(sh=>{const first=STAGES.slice().reverse().map(([k])=>preview(cell(k,sh.id))).find(Boolean);return <tr key={sh.id}><th><button type="button" className={'shot-row-label shot-row-button '+(selectedGrid.has(gridKey({shot:sh.id,column:-1}))?'playlist-selected':'')} aria-label={'Select shot '+sh.code} aria-pressed={selectedGrid.has(gridKey({shot:sh.id,column:-1}))} onClick={e=>selectPoint(sh.id,-1,e,true)}><span className="shot-check">{selectedGrid.has(gridKey({shot:sh.id,column:-1}))?<CheckSquare size={16}/>:<Square size={16}/>}<strong>{sh.code}</strong></span><Thumb asset={first}/><small>{sh.name}</small></button></th>{STAGES.map(([k,en,per],column)=><td key={k}>{card(cell(k,sh.id),fa?per:en,undefined,{shot:sh.id,column})}</td>)}</tr>})}</tbody></table></div>
    {!shown.length&&<p className="blank">No matching shots</p>}
    <div className="row"><small>{filtered.length?Math.min(filtered.length,page*12+1):0}–{Math.min(filtered.length,(page+1)*12)} of {filtered.length} shots</small><div className="actions"><button disabled={!page} onClick={()=>setPage(p=>p-1)}>Previous</button><button disabled={(page+1)*12>=filtered.length} onClick={()=>setPage(p=>p+1)}>Next</button></div></div>
    <h4>Episode final mix</h4><div className="shot-mix">{card(mix,'Final mix')}<p>Final mix becomes available when every shot’s edit is approved and completed. The final mix itself requires Director review.</p></div>
   </div>
   {selectedTask&&<aside className="shot-detail"><div className="row"><h3>{selectedTask.name}</h3><button title="Close shot details" onClick={()=>setSelected(null)}><X size={18}/></button></div>
    <Badge status={selectedTask.status}/><small>{selectedWork?.step} · {name(d,'employees',selectedTask.employee)}</small>
    <button className="primary" onClick={()=>go('tasks',selectedTask.id)}>Open task <ChevronRight size={16}/></button>
    {selectedVersions.length>0&&<label>Version<select value={chosen?.id||''} onChange={e=>setVersionId(e.target.value)}>{selectedVersions.map(v=><option value={v.id} key={v.id}>v{v.number} · {v.status}</option>)}</select></label>}
    {chosen&&<><small>{date(chosen.created,true)}</small><p>{chosen.note}</p><Assets items={allAssets.filter(a=>a.version===chosen.id)}/>
      {chosen.status===review&&editable&&(admin||selectedTask.reviewer===d.me)&&<button className="primary" onClick={()=>open('review',{id:chosen.id,note:'',source:chosen.note})}>Review / Revision / Approve</button>}
      {rows(d,'reviews').filter(v=>v.version===chosen.id).map(v=><blockquote key={v.id}>{v.decision} · {v.note}</blockquote>)}</>}
    {!chosen&&<Assets items={assets(selectedTask)}/>}
    <h4>Discussion</h4>{rows(d,'comments').filter(c=>c.task===selectedTask.id).map(c=><div className="entry" key={c.id}>{c.note}<small>{date(c.created,true)}</small></div>)}
    {editable&&<button onClick={()=>open('comments',{task:selectedTask.id})}>Add comment</button>}
   </aside>}
  </div>}
 </section>
}
