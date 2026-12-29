import React,{useState} from 'react'
import {ChevronLeft,ChevronRight,Plus,Clock} from 'lucide-react'
import {active,Badge,Blank,date,day,find,Item,late,Magnetic,name,pct,review,rows,Tabs,useStudio} from './core'
import {deadlines,EventLine,Filters,matches,TaskLine} from './lists'

export function Calendar(){
  const {d,open,admin,lead}=useStudio()
  const [period,set]=useState('Month')
  const [cursor,jump]=useState(new Date())
  const [filters,change]=useState({})
  const items=deadlines(d).filter(r=>matches({...r,project:r.collection==='projects'?r.id:r.project},filters))
  const shift=(dt:Date,n:number)=>new Date(dt.getFullYear(),dt.getMonth(),dt.getDate()+n)
  const move=(n:number)=>jump(period==='Month'?new Date(cursor.getFullYear(),cursor.getMonth()+n,1):shift(cursor,n*(period==='Day'?1:7)))
  const first=new Date(cursor.getFullYear(),cursor.getMonth(),1)
  const begin=period==='Day'?cursor:period==='Week'?shift(cursor,-cursor.getDay()):shift(first,-first.getDay())
  const days=Array.from({length:period==='Day'?1:period==='Week'?7:42},(_,i)=>shift(begin,i))
  const onDay=(event:Item,dt:Date)=>event.collection==='calendar'
    ? new Date(event.start)<shift(dt,1)&&new Date(event.end)>shift(dt,0)
    : (event.at.length===10?event.at:day(new Date(event.at)))===day(dt)
  const events=items.filter(event=>days.some(dt=>onDay(event,dt)))
  return <><div className="row"><h1>Calendar</h1>{(admin||d.role==='Supervisor')&&<Magnetic action={()=>open('calendar',{start:day(cursor)+'T10:00',end:day(cursor)+'T11:00'})}><Plus/>New event</Magnetic>}</div>
  <div className="row tools"><Tabs values={['Day','Week','Month']} value={period} onChange={set}/>
    <div className="inline"><button onClick={()=>jump(new Date())}>Today</button><button title="Previous" onClick={()=>move(-1)}><ChevronLeft/></button>
    <input type="date" aria-label="Choose date" value={day(cursor)} onChange={e=>e.target.value&&jump(new Date(e.target.value+'T12:00'))}/>
    <button title="Next" onClick={()=>move(1)}><ChevronRight/></button></div></div>
    <Filters values={filters} change={change} keys={['project','employee']}/>
    <section className="panel">
      {period!=='Day'&&<div className="month">
        {['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(n=><small key={n}>{n}</small>)}
        {days.map(dt=>{
          const key=day(dt)
          const matches=events.filter(x=>onDay(x,dt))
          return <button key={key} className={(key===day()?'today ':'')+(dt.getMonth()!==cursor.getMonth()?'dim':'')}
            onClick={()=>{jump(dt);set('Day')}}><b>{dt.getDate()}</b>
            {matches.slice(0,2).map(x=><span key={x.id+x.at}>{x.name}</span>)}{matches.length>2&&<small>+{matches.length-2}</small>}</button>})}
      </div>}
      <h2>{period==='Day'?date(day(cursor)):'Agenda'} · {Intl.DateTimeFormat().resolvedOptions().timeZone}</h2>
      {events.map(e=><div key={e.id+e.at}><EventLine r={e}/>{e.end&&<div className="row"><small>Until {date(e.end,true)} · {e.notes}</small>
        {(admin||e.employee&&lead(find(d,'employees',e.employee)?.department))&&<button onClick={()=>open('remove',e,'calendar')}>Remove</button>}</div>}</div>)}
      {!events.length&&<Blank>No events or deadlines</Blank>}</section></>
}

export function Reports(){
  const {d,go}=useStudio()
  const [filters,change]=useState<Record<string,string>>({})
  const [start,from]=useState('')
  const [end,to]=useState('')
  const tasks=rows(d,'tasks').filter(t=>matches(t,filters)&&(!start||day(new Date(t.created))>=start)&&(!end||day(new Date(t.created))<=end))
  const versions=rows(d,'versions').filter(v=>tasks.some(t=>t.id===v.task))
  const reviews=rows(d,'reviews').filter(r=>versions.some(v=>v.id===r.version))
  const delivered=tasks.filter(t=>t.finished)
  const mean=(arr:number[])=>arr.length?(arr.reduce((a,b)=>a+b,0)/arr.length/3600000).toFixed(1)+' h':'—'
  const stats=[
    ['Tasks',tasks.length],['Completed',delivered.length],['Overdue',tasks.filter(late).length],
    ['Backlog',tasks.filter(t=>t.status==='Backlog').length],
    ['Revision requests',reviews.filter(v=>v.decision==='Revision Required').length],
    ['Avg. completion',mean(delivered.map(t=>Date.parse(t.finished)-Date.parse(t.created)))],
    ['Avg. approval',mean(reviews.filter(r=>r.decision==='Approved').map(r=>Date.parse(r.created)-Date.parse(find(d,'versions',r.version)!.created)))],
    ['Actual hours',tasks.reduce((a,t)=>a+t.actual,0)],['Estimated hours',tasks.reduce((a,t)=>a+t.estimate,0)]]
  return <><div className="row"><h1>Reports</h1><button onClick={()=>window.print()}>Print / PDF</button></div>
    <div className="tools filters"><Filters values={filters} change={change}/>
    <label>Created from<input type="date" value={start} onChange={e=>from(e.target.value)}/></label>
    <label>Through<input type="date" min={start} value={end} onChange={e=>to(e.target.value)}/></label></div>
    <div className="metrics">{stats.map(([label,n])=><div className="metric" key={label}><span>{label}</span><b>{n}</b></div>)}</div>
    <section className="panel gap"><h2>Production by project, department and employee</h2>
      <div className="table"><table><thead><tr>{['Name','Open','Blocked','Review','Done','Overdue','Est. h','Actual h','Completion'].map(h=><th key={h}>{h}</th>)}</tr></thead>
      <tbody>{['projects','departments','employees'].map((key,i)=>{
        const k=['project','department','employee'][i]
        return <React.Fragment key={key}><tr><th colSpan={9}>{key.toUpperCase()}</th></tr>
        {rows(d,key).filter(r=>!filters[k]||filters[k]===r.id).map(r=>{
          const ts=tasks.filter(t=>t[k]===r.id)
          const n=(s:string)=>ts.filter(t=>t.status===s).length
          return <tr key={r.id}><td><button onClick={()=>go(key,r.id)}>{r.name}</button></td>
            <td>{ts.filter(active).length}</td><td>{n('Blocked')}</td><td>{n(review)}</td><td>{n('Completed')}</td><td>{ts.filter(late).length}</td>
            <td>{ts.reduce((s,t)=>s+t.estimate,0)}</td><td>{ts.reduce((s,t)=>s+t.actual,0)}</td><td>{ts.length?pct(n('Completed'),ts.filter(t=>t.status!=='Cancelled').length)+'%':'—'}</td></tr>})}</React.Fragment>
      })}</tbody></table></div></section>
      <div className="columns gap"><section className="panel"><h2>Blocked & overdue tasks</h2>
      {tasks.filter(t=>late(t)||t.status==='Blocked').map(t=><TaskLine key={t.id} t={t}/>)}</section>
      <section className="panel"><h2>Project delivery</h2>
        {rows(d,'projects').filter(r=>!filters.project||filters.project===r.id).map(r=>{
          const end=rows(d,'activity').find(a=>a.entity===r.id&&a.changes.status?.[1]==='Completed')
          return <button key={r.id} className="line full" onClick={()=>go('projects',r.id)}>{r.name}<small>Due {date(r.due)}</small>
            <Badge status={r.status==='Completed'&&r.due&&end?(day(new Date(end.created))<=r.due?'On time':'Late'):late(r)?'Overdue':r.status}/></button>
        })}</section></div></>
}
