import {ShotBoard} from './shotBoard'
import React,{useState} from 'react'
import {ArrowLeft,Check,Paperclip,Plus,ShieldCheck,X,ExternalLink} from 'lucide-react'
import {active,Assets,Avatar,Badge,Blank,date,find,Item,Like,name,review,rows,Screen,Tabs,useStudio} from './core'
import {Feed,ProjectCard,TaskLine} from './lists'
import {ReviewWorkspace} from './reviewWorkspace'

export function Version({v}:{v:Item}){
  const {d,go,open,admin}=useStudio()
  const task=find(d,'tasks',v.task)
  if(!task)return null
  const project=find(d,'projects',task.project)
  const verdict=rows(d,'reviews').find(x=>x.version===v.id)
  return <div className="entry">
    <div className="row"><button onClick={()=>go('tasks',v.task)}><b>{task.name} · v{v.number}</b></button><Badge status={v.status}/></div>
    <small>{name(d,'employees',v.author)} · {date(v.created,true)} · Reviewer: {name(d,'employees',task.reviewer)}</small>
    <p dir="auto">{v.note}</p>{v.url&&<a href={v.url} target="_blank" rel="noreferrer">Open external file ↗</a>}
    <Assets items={rows(d,'assets').filter(a=>a.version===v.id)}/>
    {verdict&&<blockquote>{verdict.note}<small>{name(d,'employees',verdict.reviewer)} · {date(verdict.created,true)}</small></blockquote>}
    {!verdict&&project&&active(project)&&v.status===review&&(admin||task.reviewer===d.me)&&<button className="primary" onClick={()=>open('review',{id:v.id,note:'',source:v.note})}>Review version</button>}
  </div>
}
export function Reviews({project,playlist}:{project?:string;playlist?:string}){
  const {d,go}=useStudio()
  const [tab,set]=useState('Playlists')
  const versions=rows(d,'versions').filter(v=>tab!=='Pending'||v.status===review)
  const stages=rows(d,'pipeline').filter(s=>s.status===review)
  return <><div className="row"><h1>Reviews</h1><Tabs values={['Playlists','Pending','All versions']} value={tab} onChange={set}/></div>
    {tab==='Playlists'?<ReviewWorkspace initialProject={project} initialPlaylist={playlist}/>:<div className="columns"><section className="panel"><h2>Deliverables</h2>
      {versions.map(v=><Version key={v.id} v={v}/>)}{!versions.length&&<Blank>No submissions here</Blank>}</section>
      <section className="panel"><h2>Stage approvals</h2>{stages.map(s=><button className="line full" key={s.id} onClick={()=>go('projects',s.project,'Pipeline')}>
        <ShieldCheck/>{s.name}<small>{name(d,'projects',s.project)}</small></button>)}
      {!stages.length&&<Blank>No open stage reviews</Blank>}</section></div>}</>
}
function Actions({r,collection}:{r:Item,collection:string}){
  const {d,open,lead,admin}=useStudio()
  const task=collection==='tasks'
  if(!task && r.status===review && (r.gate?d.role!=='Director':!admin))return null
  const project=find(d,'projects',r.project)
  const stage=task&&!rows(d,'episodeWork').some(w=>w.task===r.id)&&find(d,'pipeline',r.stage)
  if(!project||['Archived','Completed'].includes(project.status))return null
  if(stage&&(stage.finished||stage.status===review))return null
  const states=(task?d.taskFlow:d.stageFlow)[r.status]||[]
  const owner=lead(r.department)
  if(!owner&&r.employee!==d.me&&!(collection==='pipeline'&&admin))return null
  const actions=states.filter((x:string)=>{
    if(task){
      if(r.status===review)return false
      if(x===review)return owner||r.employee===d.me
      return owner||['In Progress','Blocked','Completed'].includes(x)
    }
    if(r.status===review)return r.gate?d.role==='Director':admin
    return !(x==='Completed'&&r.gate)
  })
  const labels:Record<string,string>={'In Progress':'Start work','Waiting for Review':task?'Submit for review':'Request approval',
    Approved:'Approve',Completed:'Complete',Blocked:'Block',Cancelled:'Cancel task',Assigned:'Assign',Backlog:'Restore','Revision Required':'Request revision'}
  return <div className="actions">{actions.map((x:string)=>
    <button className={['In Progress','Approved',review,'Completed'].includes(x)?'primary':''} key={x}
    onClick={()=>task&&x===review?open('submit',{task:r.id,project:r.project}):open('move',{...r,collection},x)}>{labels[x]}</button>)}</div>
}
function Pipeline({project}:{project:string}){
  const {d,open,admin,go,lead}=useStudio()
  const stages=rows(d,'pipeline').filter(x=>x.project===project).sort((a,b)=>a.position-b.position)
  return <section className="panel"><div className="row"><h2>Production pipeline</h2>{admin&&<button onClick={()=>open('pipeline',{project,position:Math.max(0,...stages.map(st=>st.position))+1})}><Plus/>Add stage</button>}</div>
    {stages.map(s=>{
      const tasks=rows(d,'tasks').filter(t=>t.stage===s.id&&!rows(d,'episodeWork').some(w=>w.task===t.id))
      const waiting=find(d,'pipeline',s.dependency)
      const locked=waiting&&!waiting.finished
      return <details key={s.id} className="step" open={s.status===review||s.status==='In Progress'}>
        <summary><span className="count">{s.position}</span><span className="grow">{s.name} {s.gate&&<ShieldCheck aria-label="Director approval"/>}
          <small>{name(d,'departments',s.department)} · {name(d,'employees',s.employee)} · {tasks.length} tasks</small></span><Badge status={s.status}/></summary>
        <p>{date(s.start)} → {date(s.due)} {s.finished&&' · Finished '+date(s.finished)}</p>
        {locked&&<p>Requires {waiting.name}</p>}
        {s.gate&&<p>Complete a task and submit this stage for director approval.</p>}
        {tasks.map(t=><TaskLine t={t} key={t.id}/>)}
        <div className="actions">
        {lead(s.department)&&!s.finished&&s.status!==review&&<>
          <button onClick={()=>open('pipeline',s)}>Edit stage</button>
          <button onClick={()=>open('tasks',{project,stage:s.id,department:s.department,employee:s.employee})}><Plus/>New task</button></>}
        {!locked&&<Actions r={s} collection="pipeline"/>}
        </div>
        {rows(d,'activity').filter(a=>a.entity===s.id&&a.changes.note).map(a=><p key={a.id}>{a.changes.note}</p>)}
      </details>
    })}</section>
}
function Discussion({target}:{target:Record<string,string>}){
  const {d,open}=useStudio()
  const [k,id]=Object.entries(target)[0]
  const comments=rows(d,'comments').filter(c=>c[k]===id)
  return <section className="panel"><div className="row"><h2>{k==='employee'?'Staff notes':'Discussion'}</h2>
    <button onClick={()=>open('comments',target)}><Plus/>Comment</button></div>
    {comments.map(c=><div className="entry" key={c.id}><b>{name(d,'employees',c.author)}</b>
      <small>{date(c.created,true)}</small><p dir="auto">{c.note}</p></div>)}
    {!comments.length&&<Blank>No comments</Blank>}</section>
}
export function Detail({screen}:{screen:Screen}){
  const {d,go,admin,lead,open,send}=useStudio()
  const {key,id,filter}=screen
  const [tab,set]=useState(filter||'Overview')
  const r=find(d,key,id!)!
  if(!r)return <Blank>This record is unavailable.</Blank>
  const project=key==='projects',task=key==='tasks',person=key==='employees',unit=key==='departments'
  const pid=project?id:r.project
  const closed=task&&['Archived','Completed'].includes(find(d,'projects',r.project)?.status)
  const canEdit=!closed&&(admin||task&&lead(r.department))
  const tasks=rows(d,'tasks').filter(t=>t[project?'project':person?'employee':'department']===id)
  const assets=rows(d,'assets').filter(a=>!a.version&&(project?a.project===id&&!a.task:task&&a.task===id))
  const stages=rows(d,'pipeline').filter(s=>s.project===id).sort((a,b)=>a.position-b.position)
  const versions=rows(d,'versions').filter(v=>task?v.task===id:tasks.some(t=>t.id===v.task))
  const subs=rows(d,'employees').filter(e=>unit?e.department===id:e.supervisor===id)
  const account=rows(d,'accounts').find(a=>a.employee===id)
  const progress=stages.filter(s=>s.finished).length
  const available=person&&r.status==='Active'&&!rows(d,'calendar').some(c=>c.employee===id&&c.kind==='Leave'&&Date.parse(c.start)<=Date.now()&&Date.parse(c.end)>Date.now())
  const keys=project?['kind','description','priority','manager','seconds','start','due','notes','schedule','instagram','youtube']:
    task?['description','project','stage','priority','department','employee','reviewer','start','due','estimate','actual','progress','finished']:
    person?['job','department','supervisor','category','employment','experience','skills','bio','start','notes']:['description','supervisor']
  const refs:Record<string,string>={project:'projects',department:'departments',employee:'employees',manager:'employees',reviewer:'employees',supervisor:'employees',stage:'pipeline'}
  const links=project?['team','units']:task?['dependencies']:[]
  const tabs=['Overview',...project?['Pipeline','Shots']:[],...!task?['Tasks']:[],...project||task?['Versions']:[],...person?['Training']:[], 'History']
  return <>
    <button className="back" onClick={()=>go(task?'projects':key,task?pid:undefined,task?'Tasks':undefined)}><ArrowLeft/>{task?name(d,'projects',pid):key}</button>
    <div className="row"><div className="inline">{person&&<Avatar row={r}/>}<h1 dir="auto">{r.name}</h1><Badge status={r.status||(r.archived?'Archived':'Active')}/>{project&&<Like project={r.id}/>}</div>
    <div className="actions">
      {canEdit&&!(task&&[review,'Approved','Completed','Cancelled'].includes(r.status))&&<button onClick={()=>open(key,r)}>Edit</button>}
      {person&&!d.singleUser&&d.role==='Director'&&id!==d.me&&<button onClick={()=>open('users',{employee:id,username:account?.username,role:account?.role||'Employee'})}>{account?.role||'Set login'}</button>}
      {project&&admin&&r.status!=='Archived'&&<button onClick={()=>open('archive',r)}>Archive</button>}
      {project&&d.role==='Director'&&r.status==='Archived'&&<button onClick={async()=>{const confirm=window.prompt('Permanent deletion of this archived project and all its dependent records. Type the exact project name to confirm:');if(confirm!==r.name)return;try{await send('projects/'+r.id+'/purge',{name:confirm});go('projects')}catch(e:any){window.alert(e.message)}}}>Permanently delete</button>}
      {task&&!closed&&r.employee===d.me&&!admin&&r.status==='In Progress'&&<button onClick={()=>open('work',r)}>Update work</button>}
      {task&&<Actions r={r} collection="tasks"/>}
    </div></div>
    <div className="tools"><Tabs values={tabs} value={tab} onChange={set}/></div>
    {tab==='Pipeline'&&<Pipeline project={r.id}/>}
    {tab==='Shots'&&project&&<ShotBoard fixedProject={r.id}/>}
    {tab==='Tasks'&&<section className="panel"><div className="row"><h2>Tasks · {tasks.length}</h2>{(admin||d.role==='Supervisor')&&<button onClick={()=>open('tasks',{[project?'project':person?'employee':'department']:id})}>New task</button>}</div>
      {tasks.map(t=><TaskLine t={t} key={t.id}/>)}{!tasks.length&&<Blank>No tasks yet</Blank>}</section>}
    {tab==='Training'&&<section className="panel"><div className="row"><h2>Training history</h2>{lead(r.department)&&<button onClick={()=>open('calendar',{employee:id,kind:'Training'})}>Add training</button>}</div>
      {rows(d,'calendar').filter(c=>c.employee===id&&c.kind==='Training').map(c=><button key={c.id} className="line" onClick={()=>open('calendar',c)}>{c.name} · {date(c.start,true)}</button>)}</section>}
    {tab==='Versions'&&<section className="panel">{versions.map(v=><Version v={v} key={v.id}/>)}{!versions.length&&<Blank>No deliverables</Blank>}</section>}
    {tab==='History'&&<section className="panel"><Feed list={rows(d,'activity').filter(a=>a.entity===id||project&&a.project===id||person&&a.actor===id)}/></section>}
    {tab==='Overview'&&<div className="columns">
      <div className="stack">
      {task&&versions.length>0&&<section className="panel"><h2>Latest submission</h2><Version v={versions[0]}/></section>}
      {person&&<section className="panel"><div className="row"><h2>Availability</h2><Badge status={available?'Available':'Unavailable'}/></div>
        {rows(d,'calendar').filter(c=>c.employee===id&&Date.parse(c.end)>Date.now()).map(c=>
          <button className="line full" key={c.id} onClick={()=>go('calendar')}>{c.name}<small>{date(c.start,true)} – {date(c.end,true)}</small></button>)}</section>}
      {project&&<section className="panel"><div className="row"><h2>Production stages · {progress}/{stages.length}</h2><button className="link" onClick={()=>set('Pipeline')}>Manage pipeline</button></div>
        <div className="strip">{stages.map(s=><button className={s.finished?'done':s.status==='Pending'?'':'current'} title={s.name} key={s.id} onClick={()=>set('Pipeline')}>{s.position}</button>)}</div>
        <p>{stages.find(s=>!s.finished)?.name||'All stages finished'} · {stages.filter(s=>s.finished).length} / {stages.length}</p></section>}
      <section className="panel"><h2>Details</h2>
        {keys.filter(k=>r[k]!==null&&r[k]!=='').map(k=><div className="line" key={k}><small>{k}</small>
          {refs[k]?<button onClick={()=>refs[k]==='pipeline'?go('projects',pid,'Pipeline'):go(refs[k],r[k])}>{name(d,refs[k],r[k])}</button>:
          ['youtube','instagram'].includes(k)?<a href={r[k]} target="_blank" rel="noreferrer">{r[k]}</a>:
          <span dir="auto">{['start','due','schedule','finished'].includes(k)?date(r[k],r[k].length>10):r[k]}</span>}</div>)}
        <small>ID · {id}</small>
      </section>
      {(task||project||person&&lead(r.department))&&<Discussion target={{[project?'project':person?'employee':'task']:r.id}}/>}
      </div>
      <div className="stack">
        {(task||project)&&<section className="panel"><div className="row"><h2>Attachments</h2>
        {(task||admin)&&!closed&&!(project&&['Archived','Completed'].includes(r.status))&&<button onClick={()=>open('attach',{project:pid,task:task?id:undefined})}><Paperclip/>Attach</button>}</div>
          <Assets items={assets}/>{!assets.length&&<Blank>No attached files</Blank>}</section>}
        {links.map(k=>{
          const foreign=k==='team'?'employee':k==='units'?'department':'requires'
          const type=k==='team'?'employees':k==='units'?'departments':'tasks'
          const records=rows(d,k).filter(x=>x[project?'project':'task']===id)
          return <section className="panel" key={k}><div className="row"><h2>{k==='team'?'Team':k==='units'?'Departments':'Dependencies'}</h2>
            {canEdit&&<button onClick={()=>open(k,{[project?'project':'task']:id,...task?{project:pid}:{}})}><Plus/>Add</button>}</div>
            {records.map(x=><div className="line" key={x.id}><button onClick={()=>go(type,x[foreign])}>{name(d,type,x[foreign])}</button>
            {canEdit&&<button title="Remove" onClick={()=>open('remove',x,k)}><X/></button>}</div>)}</section>
        })}
        {(unit||person)&&<>
        <section className="panel"><h2>{person?'Direct reports':'Employees'} · {subs.length}</h2>
          {subs.map(e=><button className="line full" key={e.id} onClick={()=>go('employees',e.id)}><Avatar row={e}/>{e.name}<Badge status={e.status}/></button>)}</section>
        <section className="panel"><h2>Workload</h2><p>{tasks.filter(active).length} open · {tasks.filter(t=>t.status==='Completed').length} completed</p>
          <p>{tasks.reduce((sum,t)=>sum+t.actual,0)}h recorded / {tasks.reduce((sum,t)=>sum+t.estimate,0)}h estimated</p>
          {rows(d,'projects').filter(p=>p.manager===id||tasks.some(t=>t.project===p.id)||rows(d,person?'team':'units').some(x=>x.project===p.id&&x[person?'employee':'department']===id)).map(p=>
            <button className="line full" key={p.id} onClick={()=>go('projects',p.id)}>{p.name}<Badge status={p.status}/></button>)}</section></>}
      </div>
    </div>}
  </>
}
