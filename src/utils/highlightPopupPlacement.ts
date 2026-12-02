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
