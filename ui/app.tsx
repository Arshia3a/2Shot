import {MCPSettings} from './mcpSettings'
import {ShotBoard} from './shotBoard'
import React,{useEffect,useRef,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {LayoutDashboard,FolderKanban,Workflow,ClipboardList,CalendarDays,Users,Building2,History,ChartNoAxesCombined,Settings,LogOut,PanelLeftClose,Bell,Moon,Sun,X,FileCheck2,Plus,Menu,ChevronDown,ChevronRight,Clapperboard,Search,RefreshCcw,ArrowUpRight,Languages} from 'lucide-react'
import {Studio,State,Item,Popup,Screen,Avatar,api,rows,find,name,Action,Dialog,Menu as Actions,SearchBox,Toggle,date,active,day,Magnetic} from './core'
import {Dashboard,Listing,Feed} from './lists'
import {Detail,Reviews} from './detail'
import {Calendar,Reports} from './operations'
import {Editor} from './forms'

const sections=[
  ['dashboard','Dashboard','داشبورد',LayoutDashboard],
  ['projects','Projects','پروژه‌ها',FolderKanban],
  ['shots','Shots','پلان‌ها',Clapperboard],
  ['pipeline','Pipeline','مراحل تولید',Workflow],
  ['tasks','Tasks','وظایف',ClipboardList],
  ['reviews','Reviews','بازبینی',FileCheck2],
  ['calendar','Calendar','تقویم',CalendarDays],
  ['employees','Employees','کارکنان',Users],
  ['departments','Departments','دپارتمان‌ها',Building2],
  ['reports','Reports','گزارش‌ها',ChartNoAxesCombined],
  ['activity','Activity','فعالیت‌ها',History],
  ['settings','Settings','تنظیمات',Settings]
] as const
const titles=(key:string,lang:string)=>sections.find(r=>r[0]===key)?.[lang==='fa'?2:1]
const base:Screen={key:'dashboard'}
function route():Screen{
  try {
    const [key,id,filter,group]=location.hash.slice(1).split('/').map(x=>decodeURIComponent(x)||undefined)
    if(!key||!sections.some(r=>r[0]===key))return base
    if(id&&!['projects','tasks','departments','employees','reviews'].includes(key))return base
    return {key,id,filter,group}
  } catch {
    return base
  }
}
function Logo(){
  return <div className="brand" dir="ltr"><span><Clapperboard/></span><div><b>2Shot</b><small>ANIMATION STUDIO</small></div></div>
}
function Login({first,needsToken,done}:{first:boolean,needsToken:boolean,done:()=>Promise<void>}){
  const [busy,set]=useState(false)
  const [err,fail]=useState('')
  return <div className="welcomePage"><section><Logo/>
    <div className="loginArt"/>
    <form onSubmit={async e=>{
      e.preventDefault()
      const body=Object.fromEntries(new FormData(e.currentTarget))
      set(true);fail('')
      try{await api('auth/'+(first?'setup':'login'),body);await done()}catch(e){fail((e as Error).message)}finally{set(false)}
    }}><h1>{first?'Set up your studio':'Welcome back'}</h1>
    <p>{first?'Create the director account.':'Sign in to your studio.'}</p>
    {first&&<label>Director name · نام کارگردان<input required dir="auto" name="name" autoComplete="name" maxLength={120}/></label>}
    {first&&needsToken&&<label>Setup token · کد راه‌اندازی<input name="setup_token" type="password" required autoComplete="off" maxLength={256}/></label>}
    <label>Username · نام کاربری<input name="username" required dir="auto" minLength={2} maxLength={64} autoComplete="username"/></label>
    <label>Password · رمز عبور<input type="password" name="password" required minLength={8} maxLength={128} autoComplete={first?'new-password':'current-password'}/></label>
    {err&&<p role="alert" className="error">{err}</p>}
    <Action label={first?'Create studio':'Sign in'} busy={busy} progress={-1}/></form>
  </section></div>
}
function App(){
  const [d,store]=useState<State>()
  const [screen,view]=useState<Screen>(route)
  const [auth,setAuth]=useState('loading')
  const [needsToken,requireToken]=useState(false)
  const [popup,dialog]=useState<Popup>()
  const [query,search]=useState('')
  const [mobile,menu]=useState(false)
  const [compact,fold]=useState(false)
  const [error,fail]=useState('')
  const [theme,paint]=useState(localStorage.theme||'dark')
  const [lang,translate]=useState(localStorage.lang||'en')
  const [reduce,motion]=useState(localStorage.motion==='reduced')
  const stamp=useRef(0)
  const fa=lang==='fa'
  const {key,id}=screen
  const admin=d?.role==='Director'||d?.role==='Manager'
  const me=d&&find(d,'employees',d.me)
  const lead=(dept:string)=>admin||d?.role==='Supervisor'&&me?.department===dept
  function go(k:string,id?:string,filter?:string,group?:string){
    const hash=[k,id||'',filter||'',group||''].map(encodeURIComponent).join('/').replace(/\/+$/,'')
    if(location.hash==='#'+hash)view({key:k,id,filter,group})
    else location.hash=hash
    dialog(undefined);menu(false);search('')
    window.scrollTo(0,0)
  }
  function open(kind:string,row?:Partial<Item>,action?:string){dialog({kind,row,action})}
  async function refresh(){
    const id=++stamp.current
    const result=await api('workspace')
    if(id===stamp.current){store(result);setAuth('ready')}
  }
  async function send(path:string,body?:any,method?:string){
    try{
      const result=await api(path,body,method)
      if(path==='workspace')store(result)
      else await refresh()
      return result
    }catch(e){if(!popup)fail((e as Error).message);throw e}
  }
  function expired(){stamp.current++;store(undefined);dialog(undefined);setAuth('login');search('');menu(false)}
  async function begin(){
    try{
      const {setup,setupToken}=await api('auth/status')
      if(setup){requireToken(setupToken);setAuth('setup')}
      else await refresh()
    }catch(e){if((e as Error).message!=='Please sign in')fail((e as Error).message)}
  }
  useEffect(()=>{
    begin()
    const hash=()=>{view(route());search('');dialog(undefined);menu(false);window.scrollTo(0,0)}
    window.addEventListener('expired',expired);window.addEventListener('hashchange',hash)
    return ()=>{window.removeEventListener('expired',expired);window.removeEventListener('hashchange',hash)}
  },[])
  useEffect(()=>{
    if(!d)return
    const sync=()=>{if(!document.hidden&&!popup)refresh().catch(e=>fail(e.message))}
    const timer=setInterval(sync,30000)
    window.addEventListener('focus',sync)
    return ()=>{clearInterval(timer);window.removeEventListener('focus',sync)}
  },[auth,popup])
  useEffect(()=>{
    const html=document.documentElement
    html.dataset.theme=localStorage.theme=theme
    html.dataset.motion=localStorage.motion=reduce?'reduced':'full'
    html.dir=fa?'rtl':'ltr'
    html.lang=localStorage.lang=lang
  },[lang,theme,reduce])
  useEffect(()=>{
    document.title='2Shot · '+titles(key,lang)
    const close=(e:KeyboardEvent)=>{if(e.key==='Escape'){search('');menu(false)}}
    window.addEventListener('keydown',close)
    return ()=>window.removeEventListener('keydown',close)
  },[key,lang])
  if(!d||!me)return auth==='loading'?<div className="skeleton" role="status">{error?<button onClick={()=>location.reload()}>{error} · Retry</button>:<><div/><div/><div/><div/></>}</div>:
    <Login first={auth==='setup'} needsToken={needsToken} done={refresh}/>
  const logout=async()=>{await api('auth/session',undefined,'DELETE');expired();go('dashboard')}
  const unread=rows(d,'notifications').filter(n=>!n.seen)
  const history=rows(d,'activity').filter(a=>rows(d,'notifications').some(n=>n.activity===a.id))
  const hits=['projects','tasks','employees','departments','calendar'].flatMap(k=>rows(d,k).filter(r=>
    [r.name,r.id,r.description,r.skills,r.job,r.notes].join(' ').toLowerCase().includes(query.trim().toLowerCase())).map(r=>({k,r}))).slice(0,12)

  const settings=<><h1>Settings</h1><section className="panel gap"><h2>{me.name} · {d.role}</h2>
    <div className="line"><Toggle label="Light appearance" value={theme==='light'} onChange={v=>paint(v?'light':'dark')}/></div>
    <div className="line"><Toggle label="نمای فارسی و راست‌چین" value={fa} onChange={v=>translate(v?'fa':'en')}/></div>
    <div className="line"><Toggle label="Reduce motion" value={reduce} onChange={motion}/></div>
    <div className="line"><button onClick={()=>go('employees',d.me)}>My profile</button>
      <a href="/api/v1/docs" target="_blank" rel="noreferrer">API v1 <ArrowUpRight/></a></div>
    <p>2Shot · {Intl.DateTimeFormat().resolvedOptions().timeZone}</p></section>{d.role==='Director'&&<MCPSettings/>}</>
  function page(){
    if(key==='reviews')return <Reviews key={id+'-'+screen.filter} project={id} playlist={screen.filter}/>
    if(id)return <Detail screen={screen}/>
    if(key==='dashboard')return <Dashboard/>
    if(key==='calendar')return <Calendar/>
    if(key==='shots')return <ShotBoard/>
    if(key==='reports')return <Reports/>
    if(key==='settings')return settings
    if(key==='pipeline')return <><h1>Pipeline</h1><section className="panel gap">
      {rows(d!,'projects').filter(active).map(p=><button className="line full" key={p.id} onClick={()=>go('projects',p.id,'Pipeline')}>
        <b>{p.name}</b><small>{rows(d!,'pipeline').filter(s=>s.project===p.id&&!s.finished).sort((a,b)=>a.position-b.position)[0]?.name||'Finished'}</small><ChevronRight/></button>)}
      {!rows(d!,'projects').some(active)&&<p>Create a project to configure its production stages.</p>}
      {admin&&<button className="primary" onClick={()=>open('projects')}>New project</button>}</section></>
    return <Listing screen={screen}/>
  }

  return <Studio.Provider value={{d,go,open,send,admin,lead,lang}}>
  <div className={'shell '+(compact?'compact ':'')+(mobile?'mobile':'')}>
    {mobile&&<button aria-label="Dismiss navigation" className="veil" onClick={()=>menu(false)}/>}
    <aside className="side">
      <button className="home" onClick={()=>go('dashboard')}><Logo/></button>
      <nav>{sections.map(([k,en,faText,I],i)=><React.Fragment key={k}>
        {i===1&&<small>{fa?'تولید':'Production'}</small>}{i===7&&<small>{fa?'استودیو':'Studio'}</small>}
        <button title={fa?faText:en} className={key===k?'selected':''} onClick={()=>go(k)}>
          <I/><span>{fa?faText:en}</span>
          {k==='reviews'&&rows(d,'versions').some(v=>v.status==='Waiting for Review')&&<em>{rows(d,'versions').filter(v=>v.status==='Waiting for Review').length}</em>}</button></React.Fragment>)}</nav>
      <button className="logout" onClick={logout} title="Sign out"><LogOut/><span>{fa?'خروج':'Sign out'}</span></button>
    </aside>
    <div className="main">
      <header><button className="icon fold" aria-label="Toggle menu" onClick={()=>matchMedia('(max-width:950px)').matches?menu(!mobile):fold(!compact)}><Menu/></button>
      <span className="divider"/>
      <div className="inline studioName"><Clapperboard/>{fa?'استودیوی انیمیشن':'Animation Studio'}</div>
      <div className="grow"/>
      <div className="lookup"><SearchBox query={query} set={search}/>
      {query&&<div className="pop results">{hits.map(({k,r})=><button key={r.id} onClick={()=>{if(k==='calendar'){open(k,r);search('')}else go(k,r.id)}}>
        {r.name}<small>{k}</small></button>)}{!hits.length&&<p>No results</p>}</div>}</div>
      <button className="icon language" title="Language" onClick={()=>translate(fa?'en':'fa')}>{fa?'EN':'فا'}</button>
      <button title="Change theme" className="icon switchTheme" onClick={()=>paint(theme==='dark'?'light':'dark')}>{theme==='dark'?<Moon/>:<Sun/>}</button>
      <button className="icon bell" title="Notifications" onClick={()=>open('inbox')}><Bell/>{unread.length>0&&<em/>}</button>
      <span className="divider"/>
      <button className="identity" title="Profile" onClick={()=>go('employees',d.me)}><span>{me.name}<small>{d.role}</small></span><Avatar row={me}/></button>
      </header>
      <main key={JSON.stringify(screen)}>{page()}</main>
    </div>
    {popup&& (popup.kind==='inbox'?<Dialog title="Notifications" close={()=>dialog(undefined)}>
      {!!unread.length&&<button onClick={()=>send('notifications/read',{})}>Mark all read</button>}<Feed list={history}/></Dialog>:
      <Editor popup={popup} close={()=>dialog(undefined)}/>)}
    {error&&<button className="toast" onClick={()=>fail('')}>{error} <X/></button>}
  </div></Studio.Provider>
}

createRoot(document.getElementById('root')!).render(<App/>)

