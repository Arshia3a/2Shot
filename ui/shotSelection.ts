// Row keys use column -1; stage cells use 0..3. The visible filtered
// ordering, not the current page, defines a shift-click range.
export type GridPoint={shot:string;column:number}
export const gridKey=(p:GridPoint)=>p.shot+':'+p.column
export function selectGrid(old:Set<string>,anchor:GridPoint|null,point:GridPoint,ordered:string[],shift:boolean,toggle:boolean):Set<string>{
 const key=gridKey(point)
 if(shift&&anchor){
   const from=ordered.indexOf(anchor.shot),to=ordered.indexOf(point.shot)
   if(from>=0&&to>=0){
     const next=toggle?new Set(old):new Set<string>()
     const rowRange=anchor.column===-1||point.column===-1
     for(const shot of ordered.slice(Math.min(from,to),Math.max(from,to)+1)){
      if(rowRange)next.add(gridKey({shot,column:-1}))
      else for(let column=Math.min(anchor.column,point.column);column<=Math.max(anchor.column,point.column);column++)next.add(gridKey({shot,column}))
     }
     return next
   }
 }
 if(toggle){
    const next=new Set(old),row=gridKey({shot:point.shot,column:-1})
    if(point.column>=0&&next.has(row)){
      next.delete(row);for(let column=0;column<4;column++)if(column!==point.column)next.add(gridKey({shot:point.shot,column}))
    }else if(point.column===-1){
      for(let column=0;column<4;column++)next.delete(gridKey({shot:point.shot,column}))
      if(next.has(row))next.delete(row);else next.add(row)
    }else if(next.has(key))next.delete(key);else next.add(key)
    return next
 }

 return new Set([key])
}
export type StagePreviews={column:number;ids:string[]}
export function groupSelectedPreviewIds(selection:Set<string>,shot:string,stages:StagePreviews[]):string[]{
 const entire=selection.has(gridKey({shot,column:-1}))
 const selected=stages.filter(s=>selection.has(gridKey({shot,column:s.column})))
 if(!entire&&!selected.length)return []
 // Latest production stage in the selected cells is primary. Include every
 // available stage/version of this shot so the comparison selectors work.
 const chosen=(entire?stages:selected).slice().reverse().find(s=>s.ids.length)
 if(!chosen)return []
 return Array.from(new Set([...chosen.ids,...stages.filter(s=>s!==chosen).slice().reverse().flatMap(s=>s.ids)])).slice(0,25)
}
