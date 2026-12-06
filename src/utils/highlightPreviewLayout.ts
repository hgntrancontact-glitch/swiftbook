import {compactAnnotationPanel} from './annotationPanelSize';
import {HIGHLIGHT_NOTE_ICON_SIZE,HIGHLIGHT_NOTE_SIZE,highlightReferenceRect,highlightViewMetrics} from './annotationUi';
import {highlightPopupScale,layoutHighlightPreviews,type HighlightPreviewPlan} from './highlightPopupPlacement';
import {pageNoteGeometry} from './pageNoteGeometry';
import type {OverlayRect} from './overlayPlacement';

const layouts=new WeakMap<HTMLElement,{signature:string;rects:Map<string,OverlayRect>}>();
const readingSizes=new WeakMap<HTMLElement,{key:string;sizes:HighlightPreviewPlan['sizes']}>();

export function referenceHighlightIcon(anchor:HTMLElement,bottom:HTMLElement,side:'above'|'below') {
 const {referenceUiZoom,referenceWidth,referenceHeight}=highlightViewMetrics(anchor),end=side==='above'?anchor:bottom;
 const g=pageNoteGeometry({x:parseFloat(end.style.left)||0,y:parseFloat(end.style.top)||0,width:parseFloat(end.style.width)||0,height:parseFloat(end.style.height)||0,rise:Number(end.dataset.highlightRise || 0)},referenceUiZoom,side==='above',0,0);
 return {uiZoom:referenceUiZoom,icon:{left:referenceWidth*g.icon.x/100+g.icon.dx,top:referenceHeight*g.icon.y/100+g.icon.dy,width:HIGHLIGHT_NOTE_ICON_SIZE*referenceUiZoom,height:HIGHLIGHT_NOTE_ICON_SIZE*referenceUiZoom}};
}

/** A page's reading arrangement depends only on authored PDF geometry and
 * reading content. Visibility, pin mode, editors and screen measurements are
 * deliberately absent: those cannot rearrange a neighbouring note. */
export function referenceHighlightPreviews(page:HTMLElement) {
 const {referenceWidth,referenceHeight}=highlightViewMetrics(page);
 const bounds={left:4,top:4,width:referenceWidth-8,height:referenceHeight-8};
 const plans:HighlightPreviewPlan[]=[],icons:OverlayRect[]=[];
 for(const frame of document.querySelectorAll<HTMLElement>('[data-highlight-note-popup-frame]')){
  const anchor=document.getElementById(frame.dataset.popupTopAnchor || '');
  const bottom=document.getElementById(frame.dataset.popupBottomAnchor || '') || anchor;
  if(!anchor || !bottom || anchor.closest('[data-page-container]')!==page)continue;
  const side=frame.dataset.popupSide==='below'?'below':'above',pose=referenceHighlightIcon(anchor,bottom,side);
  icons.push(pose.icon);
  // Closed notes also own a footprint, so reopening them cannot repack pins.
  const unit=highlightPopupScale(pose.uiZoom*HIGHLIGHT_NOTE_SIZE*Number(frame.dataset.popupScale || 1),180,bounds.width);
  const key=JSON.stringify([unit,referenceWidth,referenceHeight,frame.querySelector<HTMLElement>('[data-highlight-note-preview]')?.dataset.highlightReadingKey]);
  let measured=readingSizes.get(frame);
  if(!measured || (measured.key!==key && !frame.querySelector('[data-note-expanded]'))){
   measured={key,sizes:[236,220,200,180,160,140,120,100].map(w=>compactAnnotationPanel(frame,Math.min(w*unit,bounds.width),unit,undefined,bounds.height))};
   readingSizes.set(frame,measured);
  }
  const first=highlightReferenceRect(anchor),last=highlightReferenceRect(bottom);
  const ownerCenter=(first.top+last.bottom)/2/referenceHeight;
  plans.push({id:frame.dataset.highlightNotePopupFrame!,owner:{left:first.left,top:first.top,width:Math.max(first.right,last.right)-first.left,height:last.bottom-first.top},icon:pose.icon,side,dock:ownerCenter>.8?'above':'below',unit,sizes:measured.sizes});
 }
 const fixed=[...page.querySelectorAll<HTMLElement>('[data-highlight-height]')].map(highlightReferenceRect).filter(r=>r.width>0 && r.height>0);
 const obstacles=[...icons,...fixed].map(r=>({left:r.left-.25,top:r.top-.25,width:r.width+.5,height:r.height+.5}));
 const signature=JSON.stringify({plans,bounds,obstacles}),cached=layouts.get(page);
 const rects=cached?.signature===signature?cached.rects:layoutHighlightPreviews(plans,bounds,obstacles);
 if(cached?.signature!==signature)layouts.set(page,{signature,rects});
 return {plans,rects,bounds,obstacles};
}
