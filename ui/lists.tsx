import React,{useState} from 'react'
import {Plus,ChevronRight,Film,Clapperboard,FolderOpen,CheckCheck,Timer,Activity as Pulse,CalendarDays,ArrowUpRight,Clock,Users,Layers,ClipboardList} from 'lucide-react'
import {active,Avatar,Badge,Blank,date,day,find,Item,late,Like,Magnetic,Menu,name,pct,review,rows,Screen,Tabs,useStudio} from './core'

export function Feed({list}:{list:Item[]}){
  const {d,go}=useStudio()
  return <>{list.map(a=><details key={a.id} className="log"><summary>
    <Avatar row={find(d,'employees',a.actor)}/><span>{a.event.replace(/([a-z])([A-Z])/g,'$1 $2')}<small dir="auto">{a.detail}</small></span><small>{date(a.created,true)}</small></summary>
    <p>{name(d,'employees',a.actor)}</p>
    {Object.entries(a.changes||{}).map(([k,val])=><p key={k}><b>{k}</b> · {Array.isArray(val)?val.map(x=>typeof x==='string'?find(d,'employees',x)?.name||x:JSON.stringify(x)).join(' → '):JSON.stringify(val)}</p>)}
    {a.project&&<button onClick={()=>go('projects',a.project)}>View project</button>}
    </details>)}{!list.length&&<Blank>No activity yet</Blank>}</>
}
export function ProjectCard({p}:{p:Item}){
  const {d,go,open,admin}=useStudio()
  const stages=rows(d,'pipeline').filter(s=>s.project===p.id)
  const count=stages.filter(s=>s.finished).length
  const member=rows(d,'team').filter(x=>x.project===p.id)
  return <div className="project line">
    <button className="grow" onClick={()=>go('projects',p.id)}><span className="tile"><Clapperboard/></span>
    <span><b dir="auto">{p.name}</b><small>{p.kind} · {p.due?date(p.due):p.priority}</small></span></button>
    <div className="avatars">{member.slice(0,3).map(x=><Avatar key={x.id} row={find(d,'employees',x.employee)}/>)}</div>
    <div className="completion"><small>{count} / {stages.length} stages</small><progress max={stages.length||1} value={count}/></div>
    <Badge status={p.status}/><Like project={p.id}/>
    <Menu items={{'View project':()=>go('projects',p.id),'View tasks':()=>go('tasks',undefined,p.id,'project'),
      ...admin?{'Edit project':()=>open('projects',p),...(p.status==='Archived'?{}:{Archive:()=>open('archive',p)})}:{}}}/>
  </div>
}
export function TaskLine({t}:{t:Item}){
  const {go,d}=useStudio()
  return <button className="line full" onClick={()=>go('tasks',t.id)}>
    <Avatar row={find(d,'employees',t.employee)}/><span className="grow"><b dir="auto">{t.name}</b>
    <small>{name(d,'projects',t.project)} · {name(d,'employees',t.employee)} · {t.priority}</small></span>
    <span className={late(t)?'danger':''}>{date(t.due)}</span><Badge status={t.status}/><ChevronRight/></button>
}
export function deadlines(d:any):Item[]{
  const all:Item[]=[]
  for(const k of ['projects','tasks','pipeline','calendar']){
    for(const r of rows(d,k)){
      const at=k==='calendar'?r.start:r.due
      if(at && active(r) && !r.finished)all.push({...r,at,collection:k})
      if(k==='projects'&&r.schedule)all.push({...r,name:r.name+' · Publishing',at:r.schedule,collection:k})
    }
  }
  const time=(value:string)=>Date.parse(value.length===10?value+'T12:00':value)
  return all.sort((a,b)=>time(a.at)-time(b.at))
}
export function EventLine({r}:{r:Item}){
  const {go,open,d,admin,lead}=useStudio()
  const info=r.collection==='calendar'?r.kind:r.collection==='pipeline'?name(d,'projects',r.project):r.collection==='tasks'?'Task':'Project'
  function view(){
    if(r.collection==='calendar')open('calendar',r)
    else if(r.collection==='pipeline')go('projects',r.project)
    else go(r.collection,r.id)
  }
  return <button className="line full" onClick={view}><span className="tile"><CalendarDays/></span>
    <span className="grow"><b>{r.name}</b><small>{info} · {name(d,'employees',r.employee||r.manager)}</small></span>
    <span className={late(r)?'danger':''}>{date(r.at,r.at.length>10)}</span></button>
}
export function Dashboard(){
  const {d,go,open,admin,lang}=useStudio()
  const fa=lang==='fa'
  const me=find(d,'employees',d.me)!
  const projects=rows(d,'projects').filter(p=>p.status==='Active')
  const tasks=rows(d,'tasks').filter(t=>t.status!=='Cancelled')
  const done=tasks.filter(t=>t.status==='Completed').length
  const running=tasks.filter(t=>t.status==='In Progress').length
  const waiting=tasks.filter(t=>t.status===review).length
  const blocked=tasks.filter(t=>t.status==='Blocked').length
  const due=tasks.filter(late).length
  const list=deadlines(d).filter(r=>r.at.length===10?r.at>=day():Date.parse(r.end||r.at)>=Date.now())
  const [range,set]=useState('30')
  const recent=rows(d,'activity').filter(a=>Date.now()-Date.parse(a.created)<+range*86400000)
  const people=rows(d,'employees').filter(e=>e.status!=='Archived')
  const available=people.filter(e=>e.status==='Active'&&!rows(d,'calendar').some(c=>c.employee===e.id&&c.kind==='Leave'&&Date.parse(c.start)<=Date.now()&&Date.parse(c.end)>Date.now()))
  const underway=projects.map(p=>({p,stage:rows(d,'pipeline').filter(s=>s.project===p.id&&!s.finished)
    .sort((a,b)=>a.position-b.position)[0]})).filter(x=>x.stage)
  const spotlight=underway.find(x=>x.stage.status===review)||underway[0]
  const metrics=[
    [fa?'پروژه‌های فعال':'Active projects',projects.length,FolderOpen,'projects','Active'],
    [fa?'در حال انجام':'Tasks in progress',running,Layers,'tasks','In Progress'],
    [fa?'منتظر بررسی':'Pending reviews',waiting+rows(d,'pipeline').filter(s=>s.status===review).length,Clock,'reviews','']
  ] as const
  return <>
    <div className="row welcome"><h1>{fa?'خوش آمدی، ':'Welcome, '}<span dir="auto">{me.name.split(' ')[0]}</span></h1>
      <div className="inline period"><CalendarDays/><select aria-label="Activity period" value={range} onChange={e=>set(e.target.value)}>
      {[7,30,90].map(n=><option key={n} value={n}>{fa?n+' روز گذشته':'Last '+n+' days'}</option>)}</select></div></div>
    <div className="overview">
      <section className="panel progressCard">
        <div className="row"><h3>{fa?'پیشرفت وظایف':'Task completion'}</h3><button title="Reports" onClick={()=>go('reports')}><ArrowUpRight/></button></div>
        <button className="ring" title="Completed tasks" onClick={()=>go('tasks',undefined,'Completed','status')}>
          <svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="51" pathLength="100"/>
          <circle cx="60" cy="60" r="51" pathLength="100" strokeDasharray={pct(done,tasks.length)+' 100'} opacity={done?1:0}/></svg>
          <b>{pct(done,tasks.length)}<sup>%</sup></b>
        </button><div className="caption">{fa?done+' از '+tasks.length+' وظیفه انجام شد':done+' of '+tasks.length+' tasks completed'}</div>
        {[[CheckCheck,fa?'تکمیل‌شده':'Completed',done,'Completed'],[Timer,fa?'عقب‌افتاده':'Overdue',due,'Overdue'],[Pulse,fa?'متوقف':'Blocked',blocked,'Blocked']].map(([I,label,n,status]:any)=>
          <button className="sub" key={status} onClick={()=>go('tasks',undefined,status,'status')}><I/><span>{label}</span><b>{n}</b></button>)}
      </section>
      <div className="rightcol"><div className="metrics">{metrics.map(([title,n,Icon,key,filter])=>
        <button key={title} className="metric" onClick={()=>go(key,undefined,filter,'status')}><i><Icon/></i><span>{title}</span><b>{n}</b></button>)}</div>
        <section className="feature"><div className="hero">
        {spotlight?<><h2 dir="auto">{spotlight.p.name}</h2>
        <p>{spotlight.stage.name} · {spotlight.stage.status}</p>
        <Magnetic action={()=>go('projects',spotlight.p.id,'Pipeline')}>{fa?'مشاهده مراحل':'Open pipeline'}<ChevronRight/></Magnetic>
        </>:<>
        <h2>{fa?'پروژهٔ بعدی استودیو':'Studio production'}</h2>
        <p>{fa?'از اولین ایده تا انتشار':'From the first sketch to the final cut'}</p>
        <Magnetic action={()=>admin?open('projects'):go('tasks',undefined,d.me,'employee')}><Plus/>{admin?(fa?'پروژهٔ جدید':'New project'):'My tasks'}</Magnetic>
        </>}
        </div>
        <div className="row"><h3>{fa?'برنامهٔ پیش رو':'Up next'}</h3><button className="link" onClick={()=>go('calendar')}>{fa?'تقویم':'Calendar'} <ChevronRight/></button></div>
        {list.slice(0,2).map(r=><EventLine r={r} key={r.id+r.at}/>)}
        {!list.length&&<div className="line"><CalendarDays/><span className="grow">{fa?'موعدی ثبت نشده':'No upcoming deadlines'}</span>
          {admin&&<button className="quiet" onClick={()=>open('calendar')}><Plus/>{fa?'رویداد':'Add event'}</button>}</div>}</section>
      </div>
    </div>
    <div className="columns">
      <section className="panel"><div className="row"><h2>{fa?'پروژه‌های اخیر':'Recent projects'}</h2>
      <button className="link" onClick={()=>go('projects')}>{fa?'همه':'View all'} <ChevronRight/></button></div>
      {rows(d,'projects').filter(active).sort((a,b)=>b.updated.localeCompare(a.updated)).slice(0,4).map(p=><ProjectCard key={p.id} p={p}/>)}
      {!rows(d,'projects').some(active)&&<Blank>{fa?'پروژه‌ای در جریان نیست':'No projects in production'}</Blank>}</section>
      <section className="panel"><div className="row"><h2>{fa?'تیم استودیو':'Studio team'}</h2><button title="View employees" onClick={()=>go('employees')}><ArrowUpRight/></button></div>
      <div className="line"><Users/>{fa?'در دسترس':'Available'}<b>{available.length} / {people.length}</b></div>
      {available.slice(0,4).map(e=><button className="line full" key={e.id} onClick={()=>go('employees',e.id)}><Avatar row={e}/>{e.name}<small>{e.job}</small></button>)}</section>
      <section className="panel"><div className="row"><h2>{fa?'فعالیت اخیر':'Recent activity'}</h2><button title="Activity" onClick={()=>go('activity')}><ArrowUpRight/></button></div><Feed list={recent.slice(0,5)}/></section>
      <section className="panel"><div className="row"><h2>{fa?'حجم کار واحدها':'Department workload'}</h2><button title="Departments" onClick={()=>go('departments')}><ArrowUpRight/></button></div>
      {rows(d,'departments').map(e=>({id:e.id,name:e.name,total:tasks.filter(t=>active(t)&&t.department===e.id).length})).filter(e=>e.total).sort((a,b)=>b.total-a.total).slice(0,5).map(e=>
        <button key={e.id} className="line full" onClick={()=>go('departments',e.id)}>{e.name}<b>{e.total}</b></button>)}
      {!tasks.some(active)&&<Blank>{fa?'وظیفهٔ بازی وجود ندارد':'No open tasks'}</Blank>}</section>
    </div>
  </>
}

export function Filters({values,change,keys=['project','department','employee','status']}:{values:Record<string,string>,change:(v:Record<string,string>)=>void,keys?:string[]}){
  const {d}=useStudio()
  return <div className="filters">{keys.map(k=>{
    const options=k==='status'?[...Object.keys(d.taskFlow),'Overdue','Open'].map(name=>({name,id:name})):rows(d,k+'s')
    return <select key={k} title={options.find(r=>r.id===values[k])?.name||k} aria-label={k} value={values[k]||''} onChange={e=>change({...values,[k]:e.target.value})}>
      <option value="">All {k==='status'?'statuses':k+'s'}</option>
      {options.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select>
  })}</div>
}
export const matches=(t:Item,f:Record<string,string>)=>Object.entries(f).every(([k,v])=>!v||
  (v==='Overdue'?late(t):v==='Open'?active(t):t[k]===v))

export function Listing({screen}:{screen:Screen}){
  const {key,group,filter}=screen
  const {d,go,open,admin,lang}=useStudio()
  const [q,set]=useState('')
  const [tab,choose]=useState(filter&&!group?filter:'All')
  const [view,mode]=useState('List')
  const [filters,change]=useState<Record<string,string>>(group?{[group]:filter||''}:{})
  const [from,startRange]=useState('')
  const [until,endRange]=useState('')
  const [sort,order]=useState('Recent')
  const [limit,more]=useState(20)
  const [department,dept]=useState('')
  const faKey:Record<string,string>={projects:'پروژه‌ها',departments:'دپارتمان‌ها',employees:'کارکنان',activity:'فعالیت‌ها',tasks:'وظایف'}
  const faNew:Record<string,string>={projects:'پروژهٔ جدید',departments:'دپارتمان جدید',employees:'کارمند جدید',tasks:'وظیفهٔ جدید'}
  const source=rows(d,key)
  const options:Record<string,string[]>={projects:['All','Active','Favorites','Archived'],employees:['All','Active','On Leave','Archived'],departments:['All','Open','Archived']}
  const needle=q.trim().toLocaleLowerCase()
  let list=source.filter(r=>{
    if(!needle)return true
    const searchable=key==='activity'
      ? [r.event,r.event?.replace(/([a-z])([A-Z])/g,'$1 $2'),r.detail,JSON.stringify(r.changes),name(d,'employees',r.actor)]
      : [r.name,r.id,r.description,r.job,r.skills,r.notes,r.status,r.kind,r.priority]
    return searchable.join(' ').toLocaleLowerCase().includes(needle)
  })
  if(key==='activity')list=list.filter(a=>(!from||day(new Date(a.created))>=from)&&(!until||day(new Date(a.created))<=until))
  if(key==='tasks')list=list.filter(t=>matches(t,filters))
  else if(key==='employees'&&department)list=list.filter(e=>e.department===department)
  if(tab==='Favorites')list=list.filter(p=>rows(d,'favorites').some(f=>f.project===p.id))
  else if(tab!=='All')list=list.filter(r=>key==='departments'?r.archived===(tab==='Archived'):r.status===tab)
  if(sort==='Name')list.sort((a,b)=>(a.name||a.detail||'').localeCompare(b.name||b.detail||''))
  else if(sort==='Deadline')list.sort((a,b)=>(a.due||'9999').localeCompare(b.due||'9999'))
  else if(sort==='Priority')list.sort((a,b)=>['Urgent','High','Normal','Low'].indexOf(a.priority)-['Urgent','High','Normal','Low'].indexOf(b.priority))
  else list.sort((a,b)=>b.updated.localeCompare(a.updated))
  const canAdd=admin||key==='tasks'&&d.role==='Supervisor'
  const add=({tasks:'task',projects:'project',employees:'employee',departments:'department'} as Record<string,string>)[key]
  return <>
    <div className="row"><h1>{lang==='fa'?faKey[key]:key[0].toUpperCase()+key.slice(1)} <small>{list.length}</small></h1>
    {add&&canAdd&&<Magnetic action={()=>open(key,filters)}><Plus/>{lang==='fa'?faNew[key]:'New '+add}</Magnetic>}</div>
    <div className="row tools">
    {options[key]&&<Tabs values={options[key]} value={tab} onChange={choose}/>}
    {key==='tasks'&&<Tabs values={['List','Kanban','Project','Department','Employee']} value={view} onChange={mode}/>}
    <input className="query" type="search" placeholder={lang==="fa"?"فیلتر نتایج…":"Filter results…"} value={q} onChange={e=>set(e.target.value)}/>
    {key!=='activity'&&<select className="short" aria-label="Sort" value={sort} onChange={e=>order(e.target.value)}>
      {['Recent','Name',...(['tasks','projects'].includes(key)?['Deadline','Priority']:[])].map(k=><option key={k}>{k}</option>)}</select>}</div>
    {key==='activity'&&<div className="filters"><label>From<input type="date" value={from} onChange={e=>startRange(e.target.value)}/></label>
      <label>Through<input type="date" min={from} value={until} onChange={e=>endRange(e.target.value)}/></label></div>}
    {key==='tasks'&&<Filters values={filters} change={change}/>}
    {key==='employees'&&<Filters keys={['department']} values={{department}} change={v=>dept(v.department)}/>}
    {view==='List'?<section className="panel">
      {key==='activity'?<Feed list={list.slice(0,limit)}/>:list.slice(0,limit).map(r=>{
        if(key==='tasks')return <TaskLine t={r} key={r.id}/>
        if(key==='projects')return <ProjectCard p={r} key={r.id}/>
        const tasks=rows(d,'tasks').filter(t=>active(t)&&t[key==='employees'?'employee':'department']===r.id)
        return <button key={r.id} className="line full" onClick={()=>go(key,r.id)}>
          {key==='employees'?<Avatar row={r}/>:<i><Layers/></i>}
          <span className="grow"><b>{r.name}</b><small>{key==='employees'?[r.job,name(d,'departments',r.department)].filter(Boolean).join(' · '):rows(d,'employees').filter(e=>e.department===r.id).length+' people'}</small></span>
          <small>{tasks.length} open · {tasks.reduce((a,t)=>a+t.estimate,0)}h estimated</small>
          <Badge status={r.status||(r.archived?'Archived':'Active')}/><ChevronRight/></button>
      })}
      {!list.length&&key!=='activity'&&<Blank>{source.length?'No matches':'No '+key+' yet'}</Blank>}
      {list.length>limit&&<button onClick={()=>more(limit+20)}>Load more</button>}
    </section>:<div className="board">{(view==='Kanban'?Object.keys(d.taskFlow):[...new Set(list.map(t=>t[view.toLowerCase()]))]).map(id=>{
      const cards=list.filter(t=>view==='Kanban'?t.status===id:t[view.toLowerCase()]===id)
      return <section key={id||'none'} className="panel"><div className="row"><h3>{view==='Kanban'?id:name(d,view.toLowerCase()+'s',id)==='—'?'Unassigned':name(d,view.toLowerCase()+'s',id)}</h3><small>{cards.length}</small></div>
        {cards.map(t=><button key={t.id} className="ticket" onClick={()=>go('tasks',t.id)}><b>{t.name}</b><small>{name(d,'projects',t.project)}</small>
          <div className="row"><Badge status={view==='Kanban'?t.priority:t.status}/><Avatar row={find(d,'employees',t.employee)}/></div>
          <small>{date(t.due)}</small></button>)}</section>
    })}{!list.length&&view!=='Kanban'&&<Blank>No tasks</Blank>}</div>}
  </>
}
