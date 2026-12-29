import React,{useEffect,useState} from 'react'
import {api} from './core'

export function MCPSettings(){
 const [count,setCount]=useState<number|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false)
 const endpoint=location.origin+'/mcp'
 async function refresh(){try{setCount((await api('mcp/connections')).active);setError('')}catch(e:any){setError(e.message)}}
 useEffect(()=>{refresh()},[])
 return <section className="panel gap"><h2>ChatGPT · Private MCP</h2>
   <p>Connect this studio through ChatGPT → Plugins → Add custom MCP server. Use OAuth, not public access.</p>
   <label>Server URL<input aria-label="MCP server URL" readOnly value={endpoint}/></label>
   <small>ChatGPT can read production data and, if authorized, create projects, tasks and notes. Publication, approvals, deletion and account changes stay under your direct control.</small>
   <p>Active authorized connections: {count===null?'—':count}</p>
   <div className="actions"><button onClick={refresh} disabled={busy}>Refresh connections</button><button disabled={busy||!count} onClick={async()=>{if(!window.confirm('Revoke all ChatGPT MCP connections? Your studio data will stay intact.'))return;setBusy(true);try{await api('mcp/connections',undefined,'DELETE');await refresh()}catch(e:any){setError(e.message)}finally{setBusy(false)}}}>Revoke all MCP access</button></div>
   {error&&<p role="alert">{error}</p>}
 </section>
}
