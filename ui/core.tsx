import React,{useLayoutEffect,useRef,useState,useEffect,useContext,createContext,ReactNode} from 'react'
import {ReviewCanvas} from './mediaReview'
import {Heart,LoaderCircle,X,MoreHorizontal,Search,FileDown,Link} from 'lucide-react'

export type Item={id:string;[key:string]:any}
export type State={me:string;role:string;taskFlow:Record<string,string[]>;stageFlow:Record<string,string[]>} & Record<string,any>
export type Screen={key:string,id?:string,filter?:string,group?:string}
export type Popup={kind:string,row?:Partial<Item>,action?:string}
export type Context={d:State,go:(key:string,id?:string,filter?:string,group?:string)=>void,
  open:(kind:string,row?:Partial<Item>,action?:string)=>void,send:(path:string,body?:any,method?:string)=>Promise<any>,
  admin:boolean,lead:(dept:string)=>boolean,lang:string}
export const Studio=createContext<Context>(null!)
export const useStudio=()=>useContext(Studio)
export const rows=(d:State,k:string):Item[]=>d[k]||[]
export const find=(d:State,k:string,id:string)=>rows(d,k).find(r=>r.id===id)
export const name=(d:State,k:string,id:string)=>find(d,k,id)?.name||'—'
export const active=(r:Item)=>!['Completed','Archived','Cancelled'].includes(r.status)
export const final=(r:Item)=>['Completed','Approved'].includes(r.status)
export const review='Waiting for Review'
export const pad=(n:number)=>String(n).padStart(2,'0')
export const day=(d=new Date())=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())
export const late=(r:Item)=>r.due && r.due<day() && active(r) && !r.finished
export const pct=(done:number,total:number)=>total?Math.round(100*done/total):0
export const isoInput=(x:string)=>{
  const dt=new Date(x)
  return day(dt)+'T'+pad(dt.getHours())+':'+pad(dt.getMinutes())
}
export function date(x:string,time=false){
  if(!x)return '—'
  return new Date(x.length===10?x+'T12:00':x).toLocaleString(document.documentElement.lang==='fa'?'fa-IR':'en-GB',
    {day:'numeric',month:'short',year:'numeric',...(time?{hour:'2-digit',minute:'2-digit'}:{})})
}
export async function api(path:string,body?:any,method=body?'POST':'GET'){
  const form=body instanceof FormData
  const res=await fetch('/api/v1/'+path,{method,body:form?body:JSON.stringify(body),headers:form?{}:{'Content-Type':'application/json'}})
  if(!res.headers.get('content-type')?.includes('application/json')){
    throw Error('The studio could not process your request. Refresh and try again. ('+res.status+')')
  }
  const result=await res.json()
  if(!res.ok){
    if(res.status===401 && !path.startsWith('auth/'))window.dispatchEvent(new Event('expired'))
    throw Error(Array.isArray(result.detail)?result.detail.map((e:any)=>e.loc.slice(1).join(' · ')+' '+e.msg).join(' / '):result.detail)
  }
  return result
}
export function Avatar({row}:{row?:Item}){
  return row?.photo?<img className="avatar" referrerPolicy="no-referrer" src={row.photo} alt={row.name}/>:
    <span className="avatar">{row?.name?.split(' ').slice(0,2).map((n:string)=>n[0]).join('').toUpperCase()||'?'}</span>
}
export function Tabs({values,value,onChange}:{values:string[],value:string,onChange:(x:string)=>void}){
  const el=useRef<HTMLDivElement>(null)
  useLayoutEffect(()=>{
    const track=el.current!, current=track.querySelector<HTMLButtonElement>('[aria-pressed=true]')
    const move=()=>{
      if(!current)return
      track.style.setProperty('--at',current.offsetLeft+'px')
      track.style.setProperty('--length',current.offsetWidth+'px')
    }
    move()
    const observer=new ResizeObserver(move)
    observer.observe(track)
    if(current)observer.observe(current)
    return ()=>observer.disconnect()
  },[value,values.join()])
  return <div className="tabs" ref={el}>{values.map(v=><button key={v} type="button" aria-pressed={v===value} onClick={()=>onChange(v)}>{v}</button>)}</div>
}
export function Toggle({value,onChange,label}:{value:boolean,onChange:(b:boolean)=>void,label:string}){
  return <button type="button" role="switch" aria-checked={value} className="toggle" onClick={()=>onChange(!value)}><i/>{label}</button>
}
export function Like({project}:{project:string}){
  const {d,send}=useStudio()
  const f=rows(d,'favorites').find(f=>f.project===project)
  const [busy,set]=useState(false)
  return <button type="button" aria-pressed={!!f} title="Favorite" disabled={busy} className="like" onClick={async()=>{
    set(true)
    try{await (f?send('favorites/'+f.id,undefined,'DELETE'):send('favorites',{project}))}catch{}finally{set(false)}
  }}><Heart fill={f?'currentColor':'none'}/></button>
}
export function Slider({value,set}:{value:number,set:(v:number)=>void}){
  const [tilt,rotate]=useState(0)
  const last=useRef([0,0])
  const timer=useRef<number>(0)
  useEffect(()=>()=>clearTimeout(timer.current),[])
  return <div className="slider"><span style={{left:'calc('+value+'% + '+(50-value)*.17+'px)',transform:'translateX(-50%) rotate('+tilt+'deg)'}}>{value}%</span>
    <input aria-label="Work progress" type="range" min="0" max="99" value={value} onChange={e=>{
      const n=e.target.valueAsNumber,ts=performance.now()
      rotate(Math.min(28,Math.max(-28,120*(n-last.current[0])/(ts-last.current[1]+1))))
      clearTimeout(timer.current)
      timer.current=window.setTimeout(()=>rotate(0),115)
      last.current=[n,ts];set(n)
    }}/></div>
}
export function Magnetic({children,action}:{children:ReactNode,action:()=>void}){
  return <button className="primary magnet" onPointerMove={e=>{
    if(e.pointerType!=='mouse')return
    const r=e.currentTarget.getBoundingClientRect()
    e.currentTarget.style.translate=(e.clientX-r.left-r.width/2)*.09+'px '+(e.clientY-r.top-r.height/2)*.16+'px'
  }} onPointerLeave={e=>e.currentTarget.style.translate=''} onClick={action}>{children}</button>
}
export function Hold({label,commit}:{label:string,commit:()=>void}){
  const timer=useRef<number>(0)
  const [holding,set]=useState(false)
  function cancel(){clearTimeout(timer.current);timer.current=0;set(false)}
  function begin(){
    if(timer.current)return
    set(true)
    timer.current=window.setTimeout(()=>{cancel();commit()},1050)
  }
  useEffect(()=>()=>clearTimeout(timer.current),[])
  return <button type="button" className={'hold '+(holding?'holding':'')} onKeyDown={e=>{
    if(['Enter',' '].includes(e.key)){e.preventDefault();if(!e.repeat)begin()}
  }} onKeyUp={cancel} onPointerDown={e=>{if(e.button===0)begin()}} onPointerLeave={cancel}
    onPointerCancel={cancel} onPointerUp={cancel} onBlur={cancel} onContextMenu={e=>e.preventDefault()}>{label}</button>
}
export function Menu({items}:{items:Record<string,()=>void>}){
  const [show,set]=useState(false)
  return <div className="more" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))set(false)}} onKeyDown={e=>{if(e.key==='Escape')set(false)}}>
    <button title="Actions" aria-expanded={show} onClick={()=>set(!show)}><MoreHorizontal/></button>
    {show&&<div className="pop">{Object.entries(items).map(([key,fn])=><button key={key} onClick={()=>{set(false);fn()}}>{key}</button>)}</div>}</div>
}
export function SearchBox({query,set}:{query:string,set:(q:string)=>void}){
  const el=useRef<HTMLInputElement>(null)
  useEffect(()=>{
    const shortcut=(e:KeyboardEvent)=>{
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'&&!document.querySelector('dialog[open]')){
        e.preventDefault();el.current?.focus()
      }
    }
    window.addEventListener('keydown',shortcut)
    return ()=>window.removeEventListener('keydown',shortcut)
  },[])
  return <div className={'search '+(query?'expanded':'')}><Search/>
  <input ref={el} type="search" placeholder="Search studio…" aria-label="Search" value={query}
    onChange={e=>set(e.target.value)} onKeyDown={e=>{if(e.key==='Escape'){set('');el.current?.blur()}}}/></div>
}
export function Action({label,busy,progress}:{label:string,busy:boolean,progress:number}){
  return <button type="submit" className={'primary submit '+(busy?'busy':'')} disabled={busy}>
    {busy?<><progress aria-label="Saving" max={100} value={progress>=0?progress:undefined}/>{progress>=0?progress+'%':<LoaderCircle className="spin"/>}</>:label}</button>
}
export function Assets({items}:{items:Item[]}){
  const {d,open,admin,lead}=useStudio()
  const [reviewAsset,setReviewAsset]=useState<Item|null>(null)
  const v=reviewAsset?.version?find(d,'versions',reviewAsset.version):undefined
  const project=reviewAsset?find(d,'projects',reviewAsset.project):undefined
  const task=reviewAsset?.task?find(d,'tasks',reviewAsset.task):undefined
  const canEdit=!!project&&active(project)&&(admin||!!task&&(lead(task.department)||task.employee===d.me||task.reviewer===d.me))
  const decide=v&&project&&active(project)&&v.status===review&&task&&(admin||task.reviewer===d.me)&&!rows(d,'reviews').some(r=>r.version===v.id)
  return <>{items.map(asset=>{
    if(asset.url)return <a className="line" key={asset.id} href={asset.url} target="_blank" rel="noreferrer"><Link/>{asset.name}</a>
    const url='/api/v1/deliverables/'+asset.id+'/download'
    const preview=url+'?inline=true'
    return <div key={asset.id} className="asset">
      {asset.media_type?.startsWith('image/')&&<img src={preview} loading="lazy" alt={asset.name}/>}
      {asset.media_type?.startsWith('video/')&&<video src={preview} controls playsInline preload="metadata" aria-label={asset.name}/>}
      {/^(image|video)\//.test(asset.media_type||'')&&<button className="review-launch" type="button" onClick={()=>setReviewAsset(asset)}>Annotate / Review</button>}
      <a className="line" href={url} download><FileDown/>{asset.name}<small>{Math.ceil(asset.size/1024)} KB</small></a>
    </div>
  })}{reviewAsset&&<ReviewCanvas key={reviewAsset.id} asset={reviewAsset}
      title={v?(task?.name||'Shot')+' · v'+v.number:'Attachment · '+(project?.name||'Project')}
      canEdit={canEdit} close={()=>setReviewAsset(null)} request={api}
      reviewDecision={decide?()=>open('review',{id:v!.id,note:'',source:v!.note}):undefined}/>}</>
}
export function Blank({children}:{children:ReactNode}){return <p className="blank">{children}</p>}
export function Badge({status}:{status:string}){
  const color=['Completed','Approved','Active'].includes(status)?'green':['Blocked','Rejected','Revision Required','Urgent','Overdue'].includes(status)?'red':status===review?'gold':'purple'
  return <span className={'badge '+color}>{status}</span>
}
export function Dialog({close,title,children}:{close:()=>void,title:string,children:ReactNode}){
  const ref=useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const el=ref.current!
    el.showModal()
    return ()=>el.close()
  },[])
  return <dialog ref={ref} onCancel={e=>{e.preventDefault();close()}} aria-label={title}>
    <div className="row"><h2>{title}</h2><button title="Close" type="button" onClick={close}><X/></button></div>
    {children}</dialog>
}
