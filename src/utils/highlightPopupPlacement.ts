import {overlaysOverlap,placeOverlayNear,type OverlayRect} from './overlayPlacement';

export type NoteSide = 'above' | 'below';
const clamp = (value:number, min:number, max:number) => Math.max(min, Math.min(Math.max(min,max),value));

/** The icon owns the side. Lack of room changes the card size, never its side. */
export function highlightPopupRoom(icon:OverlayRect, bounds:OverlayRect, side:NoteSide, gap:number) {
  return Math.max(1, side==='above' ? icon.top-gap-bounds.top : bounds.top+bounds.height-icon.top-icon.height-gap);
}

export function placeHighlightPopup(icon:OverlayRect, size:{width:number;height:number}, bounds:OverlayRect,
  side:NoteSide, gap:number, preferred?:{left:number;top:number}):OverlayRect {
  const width=Math.min(size.width,Math.max(1,bounds.width));
  const height=Math.min(size.height,highlightPopupRoom(icon,bounds,side,gap));
  const adjacent=side==='above'?icon.top-gap-height:icon.top+icon.height+gap;
  return {width,height,
    left:clamp(preferred?.left ?? icon.left+icon.width-width,bounds.left,bounds.left+bounds.width-width),
    top:side==='above'?clamp(preferred?.top ?? adjacent,Math.min(bounds.top,adjacent),adjacent):
      clamp(preferred?.top ?? adjacent,adjacent,bounds.top+bounds.height-height)};
}

/** Keep the same text layout while the paper becomes narrow during zoom-out. */
export function highlightPopupScale(uiScale:number, width:number, availableWidth:number) {
  return Math.min(uiScale,Math.max(1,availableWidth)/Math.max(1,width));
}

/** Reading order comes from geometry, not PDF text-stream/DOM order. */
export function highlightEdgeRows(rects:Array<OverlayRect>) {
  const sorted=[...rects].sort((a,b)=>a.top-b.top || a.left-b.left);
  const row=(at:OverlayRect)=>{
    const parts=sorted.filter(r=>Math.abs(r.top-at.top)<=Math.max(1,Math.min(r.height,at.height)*.4));
    const left=Math.min(...parts.map(r=>r.left)),top=Math.min(...parts.map(r=>r.top));
    return {left,top,width:Math.max(...parts.map(r=>r.left+r.width))-left,height:Math.max(...parts.map(r=>r.top+r.height))-top};
  };
  return {first:row(sorted[0]),last:row(sorted[sorted.length-1])};
}

export function highlightRows(rects:OverlayRect[]) {
  const remaining=[...rects],rows:OverlayRect[]=[];
  while(remaining.length){const row=highlightEdgeRows(remaining).first;rows.push(row);
    for(let i=remaining.length-1;i>=0;i--)if(Math.abs(remaining[i].top-row.top)<=Math.max(1,Math.min(remaining[i].height,row.height)*.4))remaining.splice(i,1);
  }
  return rows;
}

/** Prefer below-left, even for a left-hand icon. Only try another line when
 * the actual toolbar cannot fit there without covering ink or another panel. */
export function placeHighlightToolbar(rects:OverlayRect[],size:{width:number;height:number},page:OverlayRect,obstacles:OverlayRect[],gap:number) {
  const rows=highlightRows(rects),last=rows.at(-1)!;
  const width=Math.min(size.width,page.width),height=Math.min(size.height,page.height);
  const candidate=(x:number,y:number)=>({left:clamp(x,page.left,page.left+page.width-width),top:y,width,height});
  const preferred=candidate(last.left,last.top+last.height+gap);
  const fits=(r:OverlayRect)=>r.top>=page.top && r.top+r.height<=page.top+page.height && ![...rects,...obstacles].some(o=>overlaysOverlap(r,o,4));
  if(fits(preferred))return preferred;
  for(const row of [...rows].reverse()){
    const beside=candidate(row.left+row.width+gap,row.top+row.height+gap);
    if(fits(beside))return beside;
  }
  return placeOverlayNear(last,{width,height},page,[...obstacles,...rects],preferred,4,true,{width:200*gap/10,height:84*gap/10});
}

/** A drop can change the popup's page, but only a strict majority transfers it.
 * Never use the visible viewport or a union of pages as a placement boundary. */
export function highlightPopupDropPage<T extends OverlayRect>(popup:OverlayRect,current:T,pages:T[]):T {
  const area=Math.max(1,popup.width*popup.height);
  return pages.find(p=>Math.max(0,Math.min(p.left+p.width,popup.left+popup.width)-Math.max(p.left,popup.left))*
    Math.max(0,Math.min(p.top+p.height,popup.top+popup.height)-Math.max(p.top,popup.top))/area>.5) || current;
}
