import {overlaysOverlap,type OverlayRect} from './overlayPlacement';
import type {HighlightAnnotation} from '../types';
import {HIGHLIGHT_NOTE_ICON_SIZE,HIGHLIGHT_NOTE_SIZE} from './annotationUi';

export type HighlightPopupAttachment={x:number;y:number;ax:number;ay:number;ix:number;iy:number};
const clamp=(n:number)=>Math.max(0,Math.min(1,n));

export function storedHighlightAttachment(layout:NonNullable<HighlightAnnotation['notePopupLayout']>,popupScale:number) {
 if(layout.attachment)return layout.attachment;
 if(layout.anchorX===undefined || layout.anchorY===undefined)return null;
 const size=HIGHLIGHT_NOTE_ICON_SIZE/(HIGHLIGHT_NOTE_SIZE*popupScale);
 return captureHighlightAttachment({left:layout.anchorX,top:layout.anchorY,width:layout.width,height:layout.height},{left:0,top:0,width:size,height:size},1);
}

/** Attach facing points, so a gentler UI zoom never increases the owner gap. */
export function captureHighlightAttachment(rect:OverlayRect,icon:OverlayRect,unit:number):HighlightPopupAttachment {
 const ax=clamp((icon.left+icon.width/2-rect.left)/rect.width),ay=clamp((icon.top+icon.height/2-rect.top)/rect.height);
 const ix=clamp((rect.left+rect.width/2-icon.left)/icon.width),iy=clamp((rect.top+rect.height/2-icon.top)/icon.height);
 return {ax,ay,ix,iy,x:(rect.left+rect.width*ax-icon.left-icon.width*ix)/unit,y:(rect.top+rect.height*ay-icon.top-icon.height*iy)/unit};
}

export function projectHighlightAttachment(at:HighlightPopupAttachment,icon:OverlayRect,size:{width:number;height:number},unit:number):OverlayRect {
 return {...size,left:icon.left+icon.width*at.ix+at.x*unit-size.width*at.ax,top:icon.top+icon.height*at.iy+at.y*unit-size.height*at.ay};
}

/** First contact along a continuous move/resize. No alternative slot search:
 * resizing keeps its opposite corner, and mouse-up keeps the displayed frame. */
export function constrainHighlightChange(start:OverlayRect,target:OverlayRect,page:OverlayRect,obstacles:OverlayRect[]):OverlayRect {
 let progress=1;
 const values=(r:OverlayRect)=>[r.left,r.top,r.left+r.width,r.top+r.height];
 const a=values(start),b=values(target);
 const bounds=[page.left,page.top,page.left+page.width,page.top+page.height];
 for(let i=0;i<4;i++){
  if((i<2?b[i]<bounds[i]:b[i]>bounds[i]) && b[i]!==a[i])progress=Math.min(progress,Math.max(0,(bounds[i]-a[i])/(b[i]-a[i])));
 }
 for(const o of obstacles){
  const overlapX=Math.min(start.left+start.width,o.left+o.width)-Math.max(start.left,o.left);
  const overlapY=Math.min(start.top+start.height,o.top+o.height)-Math.max(start.top,o.top);
  if(overlapX>1e-6 && overlapY>1e-6)continue;
  const from=[a[2]-o.left,o.left+o.width-a[0],a[3]-o.top,o.top+o.height-a[1]];
  const to=[b[2]-o.left,o.left+o.width-b[0],b[3]-o.top,o.top+o.height-b[1]];
  let enter=0,leave=1,possible=true;
  for(let i=0;i<4;i++){
   const delta=to[i]-from[i];
   if(Math.abs(delta)<1e-10){if(from[i]<=0){possible=false;break;}}
   else if(delta>0)enter=Math.max(enter,-from[i]/delta);
   else leave=Math.min(leave,-from[i]/delta);
  }
  if(possible && enter<leave-1e-9 && leave>0 && enter<progress)progress=Math.max(0,enter-1e-8);
 }
 if(progress===1)return target;
 return {left:start.left+(target.left-start.left)*progress,top:start.top+(target.top-start.top)*progress,
  width:start.width+(target.width-start.width)*progress,height:start.height+(target.height-start.height)*progress};
}

/** Compact within the same attachment, preserving its side and readable UI.
 * Only the frame shrinks; text retains the shared zoom and scrolls. */
export function fitHighlightAttachment(at:HighlightPopupAttachment,icon:OverlayRect,size:{width:number;height:number},unit:number,page:OverlayRect,obstacles:OverlayRect[],minimum:{width:number;height:number},minimumHeightForWidth?:(width:number)=>number) {
 const desired=projectHighlightAttachment(at,icon,size,unit);
 const valid=(r:OverlayRect)=>r.left>=page.left-1e-6 && r.top>=page.top-1e-6 && r.left+r.width<=page.left+page.width+1e-6 && r.top+r.height<=page.top+page.height+1e-6 && !obstacles.some(o=>overlaysOverlap(r,o));
 if(valid(desired))return desired;
 const px=desired.left+at.ax*desired.width,py=desired.top+at.ay*desired.height;
 const widths=[size.width,minimum.width],heights=[size.height,minimum.height];
 for(const edge of [page,...obstacles]){
  for(const x of [edge.left,edge.left+edge.width]){if(at.ax>0)widths.push((px-x)/at.ax);if(at.ax<1)widths.push((x-px)/(1-at.ax));}
  for(const y of [edge.top,edge.top+edge.height]){if(at.ay>0)heights.push((py-y)/at.ay);if(at.ay<1)heights.push((y-py)/(1-at.ay));}
 }
 const ws=[...new Set(widths.filter(w=>w>=minimum.width-1e-6 && w<=size.width).map(w=>w===size.width || w===minimum.width?w:Math.max(minimum.width,w-1e-6)))];
 const hs=[...new Set(heights.filter(h=>h>=minimum.height-1e-6 && h<=size.height).map(h=>h===size.height || h===minimum.height?h:Math.max(minimum.height,h-1e-6)))];
 let best:OverlayRect|null=null;
 for(const width of ws){
  const minHeight=minimumHeightForWidth?.(width) ?? minimum.height;
  for(const height of [...hs,minHeight]){if(height<minHeight-1e-6 || (height>size.height+1e-6 && height!==minHeight))continue;
   const r=projectHighlightAttachment(at,icon,{width,height},unit);if(valid(r) && (!best || width*height>best.width*best.height))best=r;
  }
 }
 return best || desired;
}
