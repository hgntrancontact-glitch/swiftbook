import type {OverlayRect} from './overlayPlacement';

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
