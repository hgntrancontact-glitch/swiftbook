import {compactAnnotationPanel} from './annotationPanelSize';
import {HIGHLIGHT_NOTE_ICON_SIZE,HIGHLIGHT_NOTE_SIZE,highlightReferenceRect,highlightViewMetrics} from './annotationUi';
import {highlightPopupScale,layoutHighlightPreviews,projectHighlightPreview,type HighlightPreviewPlan} from './highlightPopupPlacement';
import {captureHighlightAttachment,projectHighlightAttachment,constrainHighlightChange} from './highlightPopupInteraction';
import {pageNoteGeometry} from './pageNoteGeometry';
import type {OverlayRect} from './overlayPlacement';

const layouts=new WeakMap<HTMLElement,{signature:string;rects:Map<string,OverlayRect>}>();
const readingSizes=new WeakMap<HTMLElement,{key:string;sizes:ReturnType<typeof compactAnnotationPanel>[]}>();
const projectedLayouts=new WeakMap<HTMLElement,{key:string;rects:Map<string,OverlayRect>}>();

export function referenceHighlightIcon(anchor:HTMLElement,bottom:HTMLElement,side:'above'|'below') {
 const {referenceUiZoom,referenceWidth,referenceHeight}=highlightViewMetrics(anchor),end=side==='above'?anchor:bottom;
 const g=pageNoteGeometry({x:parseFloat(end.style.left)||0,y:parseFloat(end.style.top)||0,width:parseFloat(end.style.width)||0,height:parseFloat(end.style.height)||0,rise:Number(end.dataset.highlightRise || 0)},referenceUiZoom,side==='above',0,0);
 return {uiZoom:referenceUiZoom,icon:{left:referenceWidth*g.icon.x/100+g.icon.dx,top:referenceHeight*g.icon.y/100+g.icon.dy,width:HIGHLIGHT_NOTE_ICON_SIZE*referenceUiZoom,height:HIGHLIGHT_NOTE_ICON_SIZE*referenceUiZoom}};
}

export function screenHighlightIcon(anchor:HTMLElement,bottom:HTMLElement,side:'above'|'below') {
 const view=highlightViewMetrics(anchor),page=anchor.closest<HTMLElement>('[data-page-container]')!,paper=page.getBoundingClientRect(),end=side==='above'?anchor:bottom;
 const g=pageNoteGeometry({x:parseFloat(end.style.left)||0,y:parseFloat(end.style.top)||0,width:parseFloat(end.style.width)||0,height:parseFloat(end.style.height)||0,rise:Number(end.dataset.highlightRise || 0)},view.uiZoom,side==='above',0,0);
 return {left:paper.left+paper.width*g.icon.x/100+g.icon.dx,top:paper.top+paper.height*g.icon.y/100+g.icon.dy,width:HIGHLIGHT_NOTE_ICON_SIZE*view.uiZoom,height:HIGHLIGHT_NOTE_ICON_SIZE*view.uiZoom};
}

/** A page's reading arrangement depends only on authored PDF geometry and
 * reading content. Visibility, pin mode, editors and screen measurements are
 * deliberately absent: those cannot rearrange a neighbouring note. */
export function referenceHighlightPreviews(page:HTMLElement) {
 const {referenceWidth,referenceHeight,portrait}=highlightViewMetrics(page);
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
   const text=frame.querySelector<HTMLElement>('[data-highlight-note-body]')?.textContent || '';
   const longestLine=text.split('\n').reduce((length,line)=>Math.max(length,line.length),0);
   const cap=bounds.width*(portrait?.4:.3),preferred=bounds.width*(portrait?.35:.3);
   const ideal=Math.min(cap,Math.max(Math.min(180*unit,cap),Math.min(preferred,longestLine*6*unit+30*unit)));
   const widths=[ideal,cap,preferred,bounds.width*.3,bounds.width*.25,220*unit,180*unit,140*unit,100*unit];
   measured={key,sizes:[...new Set(widths.map(w=>Math.round(Math.min(w,cap)*1e6)/1e6))].map(w=>compactAnnotationPanel(frame,w,unit,undefined,bounds.height,portrait?5:7))};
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
 return {plans,rects,bounds,obstacles,signature};
}

/** Project the whole page in owner order. Every panel sees the same current
 * inputs, never another panel's previous zoom frame. Slide toward its actual
 * icon only until first contact; no side switching or free-slot search. */
export function screenHighlightPreviews(page:HTMLElement) {
 const reference=referenceHighlightPreviews(page),view=highlightViewMetrics(page),paper=page.getBoundingClientRect();
 const key=JSON.stringify([reference.signature,paper.left,paper.top,paper.width,paper.height]);
 const cached=projectedLayouts.get(page);if(cached?.key===key)return cached.rects;
 const mapRect=(r:OverlayRect)=>({left:paper.left+r.left*view.viewScale,top:paper.top+r.top*view.viewScale,width:r.width*view.viewScale,height:r.height*view.viewScale});
 const bounds=mapRect(reference.bounds),result=new Map<string,OverlayRect>();
 const plans=[...reference.plans].sort((a,b)=>reference.rects.get(a.id)!.top-reference.rects.get(b.id)!.top || a.id.localeCompare(b.id));
 const poses=plans.map(plan=>{
  const frame=document.querySelector<HTMLElement>(`[data-highlight-note-popup-frame="${CSS.escape(plan.id)}"]`)!;
  const anchor=document.getElementById(frame.dataset.popupTopAnchor!)!,bottom=document.getElementById(frame.dataset.popupBottomAnchor!) || anchor;
  const icon=screenHighlightIcon(anchor,bottom,plan.side);
  const rect=reference.rects.get(plan.id)!,unit=plan.unit*view.panelScale;
  const responsive=(readingSizes.get(frame)?.sizes[0]?.contentHeight || 0)>36*plan.unit+.01;
  const width=rect.width*(responsive?view.viewScale:view.panelScale);
  const measured=compactAnnotationPanel(frame,width/view.panelScale,plan.unit,undefined,bounds.height/view.panelScale,view.portrait?5:7);
  const height=Math.min(rect.height*view.viewScale,measured.height*view.panelScale);
  const safe=projectHighlightPreview(rect,plan.icon,paper,view.viewScale,view.panelScale,{width,height});
  const at=captureHighlightAttachment(rect,plan.icon,plan.unit);
  const desired=projectHighlightAttachment(at,icon,{width,height},unit);
  return {plan,icon,safe,desired};
 });
 // Authored Highlights and current-size icons remain the fixed obstacles.
 const fixed=[...page.querySelectorAll<HTMLElement>('[data-highlight-height]')].map(el=>mapRect(highlightReferenceRect(el)));
 fixed.push(...poses.map(p=>p.icon));
 const clearance=.25*view.panelScale;
 const obstaclesFixed=fixed.map(r=>({left:r.left-clearance,top:r.top-clearance,width:r.width+2*clearance,height:r.height+2*clearance}));
 for(let i=0;i<poses.length;i++){
  const {plan,safe,desired}=poses[i],previous=[...result.values()].at(-1),next=poses[i+1]?.safe;
  const target={...desired,left:Math.max(bounds.left,Math.min(bounds.left+bounds.width-desired.width,desired.left)),
   top:Math.max(bounds.top,previous?previous.top+1e-5:bounds.top,Math.min(next?next.top-1e-5:bounds.top+bounds.height-desired.height,desired.top))};
  const obstacles=[...obstaclesFixed,...result.values(),...poses.slice(i+1).map(p=>p.safe)];
  result.set(plan.id,constrainHighlightChange(safe,target,bounds,obstacles));
 }
 projectedLayouts.set(page,{key,rects:result});return result;
}
