// Serial optimistic writes. Each pass snapshots the current local draft; edits
// made during a request are sent in the next pass, never overwritten by its reply.
export class ReviewAutosave<T> {
 private inFlight:Promise<boolean>|null=null
 private blocked=false
 private state:()=>{draft:T;base:T;revision:number}
 private write:(draft:T,revision:number)=>Promise<number>
 private accepted:(draft:T,revision:number)=>void
 private failed:(error:unknown)=>void
 private equal:(a:T,b:T)=>boolean
 constructor(state:()=>{draft:T;base:T;revision:number},write:(draft:T,revision:number)=>Promise<number>,accepted:(draft:T,revision:number)=>void,failed:(error:unknown)=>void,equal:(a:T,b:T)=>boolean){this.state=state;this.write=write;this.accepted=accepted;this.failed=failed;this.equal=equal}
 get saving(){return !!this.inFlight}
 get failedSave(){return this.blocked}
 reset(){this.blocked=false}
 flush():Promise<boolean>{
   if(this.inFlight)return this.inFlight
   if(this.blocked)return Promise.resolve(false)
   const run=async()=>{
     try{
       for(;;){const {draft,base,revision}=this.state();if(this.equal(draft,base))return true;const next=await this.write(draft,revision);this.accepted(draft,next)}
     }catch(e){this.blocked=true;this.failed(e);return false}
   }
   // Defer invocation so synchronous completions also clear the promise.
   this.inFlight=Promise.resolve().then(run).finally(()=>{this.inFlight=null})
   return this.inFlight
 }
}
