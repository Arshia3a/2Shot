import React,{useState,FormEvent} from 'react'
import {Action,Dialog,find,Hold,isoInput,Popup,rows,Slider,Toggle,useStudio} from './core'

const schemas:Record<string,string>={
  projects:'name! description:area kind! seconds:number manager! priority status start:date due:date schedule:datetime-local instagram:url youtube:url notes:area',
  employees:'name! department! job category employment supervisor experience skills start:date status photo:url bio:area notes:area',
  departments:'name! supervisor description:area archived:toggle',
  pipeline:'name! position:number! department employee dependency start:date due:date gate:toggle',
  tasks:'name! project! stage! department! employee reviewer! priority start:date due:date estimate:number actual:number progress:slider description:area',
  calendar:'name! kind! start:datetime-local! end:datetime-local! project employee notes:area',
  comments:'note:area!',team:'employee!',units:'department!',dependencies:'requires!',
  users:'username! password:password! role!',
  review:'decision! note:area!',move:'note:area',
  submit:'note:area url:url uploads:file',attach:'link_name url:url uploads:file',
  remove:'',archive:'',work:'actual:number progress:slider'
}
const labels:Record<string,string>={
  manager:'Project manager',department:'Department',employee:'Assigned to',reviewer:'Reviewer',
  dependency:'Previous stage',requires:'Prerequisite task',position:'Order',gate:'Director approval required',
  estimate:'Estimated hours',actual:'Actual hours',seconds:'Duration (seconds)',progress:'Progress',
  job:'Job title',bio:'Biography',category:'Experience level',employment:'Employment type',
  photo:'Photo URL',due:'Due date',url:'Google Drive or external URL',link_name:'Link title',uploads:'Select files',schedule:'Scheduled publication',
  instagram:'Instagram Reel URL',youtube:'YouTube Shorts URL',notes:'Notes',note:'Notes',role:'Account role'
}
const priority=['Low','Normal','High','Urgent']
const choices:Record<string,string[]>={
  priority,role:['Director','Manager','Supervisor','Employee'],
  'employees.status':['Active','On Leave','Unavailable','Inactive','Archived'],
  'projects.status':['Active','Planned','On Hold','Completed','Archived'],
  'projects.kind':['Loop','Micro Comedy','Short Story','Series','Commercial','Film','Other'],
  'calendar.kind':['Milestone','Meeting','Review','Leave','Training','Studio event','Publishing'],
  category:['Studio Director','Production Manager','Department Supervisor','Senior Specialist','Specialist','Junior Specialist','Intern'],
  employment:['Full time','Part time','Contract','Freelance','Internship'],
  decision:['Approved','Revision Required','Rejected']
}
const refs:Record<string,string>={supervisor:'employees',employee:'employees',manager:'employees',reviewer:'employees',
  department:'departments',project:'projects',stage:'pipeline',dependency:'pipeline',requires:'tasks'}
const links:Record<string,string[]>={team:['project'],units:['project'],dependencies:['task'],comments:['project','task','employee'],users:['employee']}
  const fieldsFa:Record<string,string>={
    name:'نام',description:'شرح',kind:'نوع',seconds:'مدت (ثانیه)',manager:'مدیر پروژه',
    priority:'اولویت',status:'وضعیت',start:'شروع',due:'موعد تحویل',schedule:'زمان انتشار',
    instagram:'لینک اینستاگرام',youtube:'لینک یوتیوب',notes:'یادداشت‌ها',note:'یادداشت',department:'دپارتمان',
    job:'عنوان شغلی',category:'سطح تخصص',employment:'نوع همکاری',supervisor:'سرپرست',experience:'سابقه',
    skills:'مهارت‌ها',photo:'نشانی عکس',bio:'زندگی‌نامه',archived:'بایگانی',position:'ترتیب مرحله',
    employee:'عضو تیم',dependency:'مرحلهٔ پیش‌نیاز',gate:'نیازمند تأیید کارگردان',project:'پروژه',
    stage:'مرحله',reviewer:'بازبین',estimate:'برآورد ساعت',actual:'ساعت واقعی',progress:'پیشرفت',
    end:'پایان',requires:'وظیفهٔ پیش‌نیاز',username:'نام کاربری',password:'رمز عبور',role:'نقش حساب',
    decision:'نظر بازبین',url:'نشانی فایل',link_name:'عنوان لینک',uploads:'انتخاب فایل‌ها'
  }
export function Editor({popup,close}:{popup:Popup,close:()=>void}){
  const {d,send,go,lead,admin}=useStudio()
  const {kind,row={},action=''}=popup
  const editing=row.id && ['projects','employees','departments','tasks','calendar','pipeline','work'].includes(kind)
  const readOnly=editing&&kind==='calendar'&&!admin&&!(row.employee&&lead(find(d,'employees',row.employee)?.department))
  const title=readOnly?'Event details':editing?'Edit '+kind: ['projects','employees','departments','tasks','calendar','pipeline'].includes(kind)?'New '+({employees:'employee',departments:'department',projects:'project',calendar:'event',tasks:'task',pipeline:'stage'} as any)[kind]:({
    users:'Set login and role',move:'Change status',review:'Review submission',submit:'Submit for review',attach:'Attach files',dependencies:'Add dependency',
    comments:'Add comment',archive:'Archive project',remove:'Remove link',team:'Add team member',units:'Link department'
  } as any)[kind]
  const directorAssignee=kind==='tasks'&&d.singleUser&&d.role==='Director'?d.me:''
  const [v,set]=useState<Record<string,any>>({employee:directorAssignee,manager:d.me,reviewer:d.me,role:'Employee',priority:'Normal',decision:action||'Approved',...row,...kind==='review'?{note:'',decision:''}:{}})
  const [error,fail]=useState('')
  const [busy,wait]=useState(false)
  const [progress,track]=useState(-1)
  const [uploads,select]=useState<File[]>([])
  function update(key:string,val:any){
    const next={...v,[key]:val}
    if(key==='project'&&kind==='tasks'){next.stage='';next.employee=directorAssignee}
    if(key==='stage'){next.department=find(d,'pipeline',val)?.department||'';next.employee=directorAssignee}
    if(key==='department')next.employee=directorAssignee
    set(next)
  }
  const projectStages=rows(d,'pipeline').filter(st=>st.project===row.id)
  const signedOff=projectStages.length>0 && projectStages.filter(st=>st.gate).every(st=>st.finished)
  const fields=schemas[kind].split(' ').filter(Boolean).map(spec=>{
    const [key,type='text']=spec.replace('!','').split(':')
    return {key,type,required:spec.endsWith('!')}
  }).filter(f=>!['schedule','instagram','youtube'].includes(f.key)||signedOff&&d.role==='Director')
    .filter(f=>!(editing && ((f.key==='project'&&kind!=='calendar')||f.key==='stage'||f.key==='gate'&&row.gate)))
  const language=d.me && document.documentElement.lang==='fa'
  function input({key,type,required}:typeof fields[number]){
    const label=(language&&fieldsFa[key])||labels[key]||key.charAt(0).toUpperCase()+key.slice(1)
    const ref=refs[key]
    const options=choices[kind+'.'+key]||choices[key]
    const value=v[key]??''
    const props={required,name:key,value,onChange:(e:React.ChangeEvent<HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement>)=>update(key,e.target.value)}
    let content
    if(ref||options){
      const list=options?options.map(key=>({id:key,name:key})):rows(d,ref).filter(r=>{
        if(key==='stage'&&(r.finished||r.status==='Waiting for Review'))return false
        if(key==='task'&&r.project!==v.project)return false
        if(key==='department'&&kind==='tasks'&&d.role==='Supervisor')return r.id===find(d,'employees',d.me)?.department
        if(key==='employee'&&kind==='team')return !rows(d,'team').some(m=>m.project===v.project&&m.employee===r.id)
        if(key==='department'&&kind==='units'&&rows(d,'units').some(m=>m.project===v.project&&m.department===r.id))return false
        if(key==='requires'&&rows(d,'dependencies').some(x=>x.task===v.task&&x.requires===r.id))return false
        if(key==='employee'&&kind==='calendar'&&d.role==='Supervisor')return r.department===find(d,'employees',d.me)?.department
        if(['stage','dependency','requires'].includes(key))return r.project===v.project && r.id!==row.id && r.id!==row.task
        if(key==='employee' && ['tasks','pipeline'].includes(kind))return ((r.department===v.department || r.id===directorAssignee) && r.status==='Active')||r.id===value
        if(key==='supervisor' && kind==='employees')return r.id!==row.id
        if(key==='department')return !r.archived||r.id===value
        return true
      })
      content=<select {...props}><option value="">—</option>{list.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select>
    }else if(type==='toggle')return <Toggle key={key} value={!!v[key]} label={label} onChange={b=>update(key,b)}/>
    else if(type==='slider')content=<Slider value={+value} set={n=>update(key,n)}/>
    else if(type==='area')content=<textarea {...props} rows={3} dir="auto"/>
    else if(type==='file')content=<><input type="file" multiple required={required}
      accept={d.hosted?'.jpg,.jpeg,.png,.webp,.gif,.mp4,.webm':undefined} onChange={e=>select(Array.from(e.target.files||[]))}/>
      {d.hosted&&<small>Preview files only · 8 MiB per file. Use a Drive link for originals.</small>}</>
    else content=<input {...props} type={type} dir="auto" minLength={type==='password'?8:undefined} autoComplete={type==='password'?'new-password':'off'}
      min={type==='number'?0:undefined} step={type==='number'?'any':undefined}
      value={type==='datetime-local'&&value&&value.length>16?isoInput(value):value}/>
    return <label key={key} className={['slider','area','file'].includes(type)?'wide':''}>{label}{required?' *':''}{content}</label>
  }
  function upload():Promise<unknown>{
    const fd=new FormData()
    fd.set('project',v.project)
    if(v.task)fd.set('task',v.task)
    fd.set('submission',String(kind==='submit'))
    fd.set('note',v.note||'')
    fd.set('url',v.url||'')
    fd.set('link_name',v.link_name||'')
    for(const f of uploads)fd.append('uploads',f)
    return new Promise((resolve,reject)=>{
      const xhr=new XMLHttpRequest()
      xhr.open('POST','/api/v1/deliverables')
      xhr.upload.onprogress=e=>{if(e.lengthComputable)track(Math.floor(e.loaded/e.total*100))}
      xhr.upload.onload=()=>track(-1)
      xhr.responseType='json'
      xhr.onload=()=>{
        if(xhr.status>=200 && xhr.status<300 && xhr.response){
          resolve(xhr.response)
          return
        }
        const detail=xhr.response?.detail
        const message=Array.isArray(detail)?detail.map(item=>item.msg).join(' / '):detail
        reject(Error(message||'Upload failed ('+xhr.status+'). Check the file and retry.'))
      }
      xhr.onerror=xhr.onabort=()=>reject(Error('Upload interrupted. Retry the upload.'))
      xhr.send(fd)
    })
  }
  async function save(e?:FormEvent){
    e?.preventDefault()
    if(busy)return
    wait(true);fail('')
    try{
      const data:Record<string,any>={}
      for(const {key,type} of fields){
        const val=v[key]
        if(val===undefined||type==='file'||(editing && val===row[key]))continue
        if(type==='datetime-local' && val)data[key]=new Date(val).toISOString()
        else if(type==='number')data[key]=val===''?null:Number(val)
        else if(!val && (refs[key]||type==='date'||type==='datetime-local'))data[key]=null
        else data[key]=val
      }
      for(const key of links[kind]||[])if(row[key])data[key]=row[key]
      if(kind==='pipeline'&&!editing)data.project=row.project
      if(kind==='projects' && editing && (data.instagram||data.youtube)){
        if(!v.instagram||!v.youtube)throw Error('Enter both publication links.')
        if(!window.confirm('Record these posts as published on Instagram and YouTube?'))return
      }
      if(kind==='remove')await send(action+'/'+row.id,undefined,'DELETE')
      else if(kind==='archive')await send('projects/'+row.id,{status:'Archived'},'PATCH')
      else if(kind==='move')await send(v.collection+'/'+row.id+'/transition',{status:action,note:data.note||''})
      else if(kind==='review')await send('reviews/'+row.id,data)
      else if(kind==='submit'||kind==='attach'){await upload();await send('workspace',undefined,'GET')}
      else {
        if(editing && !Object.keys(data).length){close();return}
        const res=await send((kind==='work'?'tasks':kind)+(editing?'/'+row.id:''),data,editing?'PATCH':'POST')
        if(!editing&&['projects','tasks','employees','departments'].includes(kind))go(kind,res.id)
      }
      close()
    }catch(e){fail((e as Error).message)}finally{wait(false)}
  }
  return <Dialog title={title} close={()=>{if(!busy)close()}}>
    {readOnly?<section>{fields.filter(f=>row[f.key]).map(({key})=>{
      const value=row[key]
      const content=refs[key]?find(d,refs[key],value)?.name:
        ['start','end'].includes(key)?new Date(value).toLocaleString():value
      return <p key={key}><b>{labels[key]||key}</b> · <bdi>{content}</bdi></p>
    })}</section>:<form onSubmit={e=>{e.preventDefault();if(!['archive','remove'].includes(kind))save()}}>
      {kind==='move'&&<p>{v.name} → <b>{action}</b></p>}
      {kind==='users'&&<p>Saving replaces this member’s login and signs out their sessions.</p>}
      {kind==='submit'&&<p>Every submission creates a new version for the reviewer.</p>}
      {kind==='projects'&&!editing&&<p>13 production stages will be created with this project.</p>}
      {['remove','archive'].includes(kind)&&<p>{row.name||'Remove this relationship?'}</p>}
      {kind==='review'&&<blockquote dir="auto">{row.source}</blockquote>}
      {kind==='projects'&&!signedOff&&<small>Set the publishing time and both public links after final approval. Publishing is manual.</small>}
      <div className="fields">{fields.map(input)}</div>
      {error&&<p className="error" role="alert">{error}</p>}
      <footer><button type="button" onClick={close} disabled={busy}>{language?'انصراف':'Cancel'}</button>
      {kind==='archive'||kind==='remove'?<Hold label={'Hold to '+(kind==='archive'?'archive':'remove')} commit={()=>save()}/>:
        <Action label={kind==='submit'?'Submit for review':kind==='move'?action:kind==='attach'?'Save attachment':language?'ذخیره':'Save'} progress={progress} busy={busy}/>}</footer>
    </form>}</Dialog>
  }

