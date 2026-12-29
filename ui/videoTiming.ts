export type VideoTiming={fps:number|null;frame_count:number|null;duration_ms:number|null;exact:boolean;timestamps_ms:number[]|null;source:'container'|'unavailable'}
const cache=new Map<string,Promise<VideoTiming>>()
export function fetchVideoTiming(id:string,request:(path:string)=>Promise<any>){
 const old=cache.get(id);if(old)return old
 const p=request('deliverables/'+id+'/timing').then((raw:VideoTiming)=>{
  const stamps=Array.isArray(raw.timestamps_ms)&&raw.timestamps_ms.length>0&&raw.timestamps_ms.every((n,i,a)=>Number.isFinite(n)&&n>=0&&(i===0||n>a[i-1]))?raw.timestamps_ms:null
  if(raw.source==='unavailable')cache.delete(id)
  return {...raw,timestamps_ms:stamps,fps:raw.exact&&Number.isFinite(raw.fps)&&raw.fps!>0&&raw.fps!<=120?raw.fps:null}
 }).catch(()=>{cache.delete(id);return {fps:null,frame_count:null,duration_ms:null,exact:false,timestamps_ms:null,source:'unavailable'} as VideoTiming})
 if(cache.size>=50)cache.delete(cache.keys().next().value!)
 cache.set(id,p);return p
}
export type FrameClock={fps:number;count:number;timestamps:number[]|null;estimated:boolean;exactRate:number|null}
export function frameClock(duration:number,explicitFps:number|null,timing:VideoTiming|null):FrameClock{
 const hasExplicit=explicitFps!==null&&Number.isFinite(explicitFps)&&explicitFps>0
 const timestamps=!hasExplicit&&timing?.timestamps_ms?.length?timing.timestamps_ms:null
 const exactRate=hasExplicit?explicitFps:timing?.exact?timing.fps:null
 const fps=exactRate||24
 const exactCount=timing?.exact&&timing?.frame_count&&(!hasExplicit||Math.abs((timing.fps||0)-fps)<.001)?timing.frame_count:null
 const count=timestamps?.length||exactCount||(duration>0?Math.max(1,Math.round(duration*fps/1000)):0)
 return {fps,count,timestamps,estimated:!exactRate&&!timestamps,exactRate}
}
export function indexAt(ms:number,clock:FrameClock){
 const a=clock.timestamps
 if(!a)return Math.max(0,Math.min(Math.max(0,clock.count-1),Math.round(ms*clock.fps/1000)))
 let l=0,r=a.length-1
 while(l<r){const mid=Math.floor((l+r+1)/2);if(a[mid]<=ms+.5)l=mid;else r=mid-1}
 return l
}
export function timeAt(index:number,clock:FrameClock){const i=Math.max(0,Math.min(Math.max(0,clock.count-1),index)); return clock.timestamps?(clock.timestamps[i]+Math.min(1,((clock.timestamps[i+1]??clock.timestamps[i]+10)-clock.timestamps[i])/10)):(i+.1)*1000/clock.fps}
export function frameLabel(clock:FrameClock){return clock.timestamps?'VFR · source frames':clock.estimated?'24 FPS (estimated)':Number(clock.fps.toFixed(3))+' FPS'}
