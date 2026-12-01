import {annotationEntries,editAnnotations,transformAnnotations,type PageBounds,type SelectionBounds} from './annotationSelection';
import type {HistorySnapshot,DrawingStroke,BoxAnnotation,TextNoteAnnotation,FreeTextAnnotation,HighlightAnnotation} from '../types';

/** Rebase from the gesture's original screen geometry on every frame. Ownership
 * changes during the gesture, so no page-local drag state is needed on release. */
export function moveAnnotationsAcrossPages(base:HistorySnapshot,ids:string[],origins:PageBounds,measured:Record<string,SelectionBounds>,dx:number,dy:number,destinations:PageBounds):HistorySnapshot {
  let result=base;
  for(const {item,kind} of annotationEntries(base).filter(({item})=>ids.includes(item.id))) {
    const origin=origins[item.pageNumber],ink=measured[item.id];if(!origin || !ink || ('isLocked' in item && item.isLocked))continue;
    const x=ink.left+dx,y=ink.top+dy,cx=x+ink.width/2,cy=y+ink.height/2;
    const nearest=Object.entries(destinations).filter(([,page])=>page.width>0 && page.height>0).sort(([,a],[,b])=>{
      const distance=(p:SelectionBounds)=>Math.hypot(Math.max(p.left-cx,0,cx-p.left-p.width),Math.max(p.top-cy,0,cy-p.top-p.height));
      return distance(a)-distance(b);
    })[0];if(!nearest)continue;
    const [pageNumber,page]=nearest;
    const scale=Math.min(1,page.width/Math.max(1,ink.width),page.height/Math.max(1,ink.height));
    const left=Math.max(page.left,Math.min(page.left+page.width-ink.width*scale,x));
    const top=Math.max(page.top,Math.min(page.top+page.height-ink.height*scale,y));
    const transformed=transformAnnotations(base,[item.id],origins,{dx:left-ink.left,dy:top-ink.top,scale,originX:ink.left,originY:ink.top},undefined,measured);
    const moved=annotationEntries(transformed).find(entry=>entry.item.id===item.id)!.item;
    const point=(x:number,y:number)=>({x:(origin.left+x/100*origin.width-page.left)/page.width*100,y:(origin.top+y/100*origin.height-page.top)/page.height*100});
    const rebase=()=>{
      if(kind==='drawings') {const s=moved as DrawingStroke;return {...s,pageNumber:Number(pageNumber),points:s.points.map(p=>point(p.x,p.y))};}
      if(kind==='highlights') {const h=moved as HighlightAnnotation;return {...h,pageNumber:Number(pageNumber),rects:h.rects.map(r=>({...r,...point(r.x,r.y),width:r.width*origin.width/page.width,height:r.height*origin.height/page.height}))};}
      const a=moved as BoxAnnotation|TextNoteAnnotation|FreeTextAnnotation;
      return {...a,...point(a.x,a.y),pageNumber:Number(pageNumber),...(kind==='boxes'?{width:(a as BoxAnnotation).width*origin.width/page.width,height:(a as BoxAnnotation).height*origin.height/page.height}:kind==='freeTexts' && a.width?{width:a.width*origin.width/page.width}:{})};
    };
    result=editAnnotations(result,[item.id],()=>rebase());
  }
  return result;
}
