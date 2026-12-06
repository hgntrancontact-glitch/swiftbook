export const HIGHLIGHT_TOOLBAR_SIZE = 0.94;
export const HIGHLIGHT_NOTE_SIZE = 0.94;
export const HIGHLIGHT_NOTE_ICON_SIZE = 23;
export const HIGHLIGHT_NOTE_GLYPH_SIZE = 12;

/** Fit-to-page scale is deliberately excluded: 100% is the UI size reference. */
export function annotationZoom(userZoom: number, renderedPageWidth: number, layoutPageWidth: number): number {
  const zoom = Number.isFinite(userZoom) && userZoom > 0 ? userZoom : 1;
  const liveRatio = renderedPageWidth > 0 && layoutPageWidth > 0 ? renderedPageWidth / layoutPageWidth : 1;
  return Math.max(0.2, zoom * liveRatio);
}

export function getAnnotationZoom(anchor: HTMLElement): number {
  const wrapper = anchor.closest<HTMLElement>('[data-user-zoom]');
  const page = anchor.closest<HTMLElement>('[data-page-container="true"]');
  return annotationZoom(Number(wrapper?.dataset.userZoom || 1), page?.getBoundingClientRect().width || 0,
    page ? parseFloat(page.style.width) : 0);
}

/** Highlight UI uses one PDF reference frame. Below that size the whole panel
 * scales with the paper, so a free slot at 100% remains the same free slot. */
export function highlightViewMetrics(anchor:HTMLElement) {
  const page=anchor.closest<HTMLElement>('[data-page-container="true"]')!,paper=page.getBoundingClientRect();
  const referenceWidth=Number(page.dataset.pdfReferenceWidth) || (parseFloat(page.style.width) || paper.width)/getAnnotationZoom(anchor);
  const referenceHeight=Number(page.dataset.pdfReferenceHeight) || referenceWidth*paper.height/Math.max(1,paper.width);
  const viewScale=Math.max(.01,paper.width/Math.max(1,referenceWidth)),contentScale=Math.min(1,viewScale),portrait=referenceHeight>referenceWidth;
  const referenceUiZoom=noteUiZoom(1,portrait),uiZoom=noteUiZoom(Math.max(1,viewScale),portrait)*contentScale;
  return {viewScale,contentScale,portrait,referenceWidth,referenceHeight,referenceUiZoom,uiZoom,panelScale:uiZoom/referenceUiZoom};
}

/** Authored PDF coordinates are independent of fit width, live CSS zoom and
 * the order in which React commits the final zoom dimensions. */
export function highlightReferenceRect(anchor:HTMLElement) {
  const {referenceWidth,referenceHeight,viewScale}=highlightViewMetrics(anchor);
  const page=anchor.closest<HTMLElement>('[data-page-container="true"]')!,paper=page.getBoundingClientRect();
  const r=highlightAnchorRect(anchor),exact=(n:number)=>Math.round(n*1e6)/1e6;
  const values=[anchor.style.left,anchor.style.top,anchor.style.width,anchor.style.height];
  const [left,top,width,height]=values.every(v=>v.endsWith('%'))?
    [parseFloat(values[0])*referenceWidth/100,parseFloat(values[1])*referenceHeight/100,parseFloat(values[2])*referenceWidth/100,parseFloat(values[3])*referenceHeight/100]:
    [(r.left-paper.left)/viewScale,(r.top-paper.top)/viewScale,r.width/viewScale,r.height/viewScale];
  return {left:exact(left),top:exact(top),width:exact(width),height:exact(height),right:exact(left+width),bottom:exact(top+height)};
}

/** Preserve the authored percentage geometry instead of reusing CSS layout's
 * per-frame pixel rounding when projecting a Highlight through zoom. */
export function highlightAnchorRect(anchor:HTMLElement) {
  const values=[anchor.style.left,anchor.style.top,anchor.style.width,anchor.style.height];
  const page=anchor.closest<HTMLElement>('[data-page-container="true"]');
  if(!page || !values.every(v=>v.endsWith('%')))return anchor.getBoundingClientRect();
  const paper=page.getBoundingClientRect(),left=paper.left+paper.width*parseFloat(values[0])/100,top=paper.top+paper.height*parseFloat(values[1])/100;
  const width=paper.width*parseFloat(values[2])/100,height=paper.height*parseFloat(values[3])/100;
  return {left,top,width,height,right:left+width,bottom:top+height};
}

export function boxToolbarZoom(zoom: number, portrait: boolean): number {
  const z=Math.max(.2,zoom);
  return portrait ? (z>1?.84*Math.min(1.65,Math.pow(z,.32)):.84*Math.max(.98,Math.min(1.02,Math.pow(z,-.02)))):Math.max(.985,Math.min(1.02,Math.pow(z,-.018)));
}

type Bounds = { left: number; right: number; top: number; bottom: number };

/** Box controls must fit the visible paper, including when it is narrower than the viewport. */
export function toolbarLimitsWithinPage(limits:Bounds,page:Bounds):Bounds {
  const left=Math.max(limits.left,page.left+4),right=Math.min(limits.right,page.right-4);
  const top=Math.max(limits.top,page.top+4),bottom=Math.min(limits.bottom,page.bottom-4);
  return {left,right:Math.max(left+1,right),top,bottom:Math.max(top+1,bottom)};
}

export function placeAnnotationToolbar(anchor: Bounds, size: { width: number; height: number }, limits: Bounds,
  scale: number, preferredAbove: boolean, preserveAnchorGap: boolean, align: 'left' | 'center', fitAnchorEdges = false) {
  const width = size.width * scale;
  const height = size.height * scale;
  const gap = 10 * scale;
  // Box controls stay centred until a paper edge requires shifting. Clamping
  // this continuous position avoids jumping between opposite box edges.
  const requestedLeft = align === 'left' && !fitAnchorEdges ? anchor.left : (anchor.left + anchor.right - width) / 2;
  const left = Math.max(limits.left, Math.min(Math.max(limits.left, limits.right - width), requestedLeft));
  let above = preferredAbove;
  // Highlight controls travel with the page. Re-evaluating their side from
  // viewport space on scroll makes them jump across the selected text.
  if (!preserveAnchorGap) {
    if (above && anchor.top - height - gap < limits.top && anchor.bottom + height + gap <= limits.bottom) above = false;
    if (!above && anchor.bottom + height + gap > limits.bottom && anchor.top - height - gap >= limits.top) above = true;
  }
  const requestedTop = above ? anchor.top - height - gap : anchor.bottom + gap;
  const top = preserveAnchorGap ? requestedTop : Math.max(limits.top, Math.min(limits.bottom - height, requestedTop));
  return { left, top, width, height, above, gap };
}

export function noteUiZoom(zoom:number,portrait:boolean):number {
  // Keep note text above 8px on portrait pages; compact/scroll the frame before
  // making its text and controls smaller at low document zoom.
  return (portrait ? .9 : 1) * Math.max(.8,Math.min(1.65,Math.pow(Math.max(.2,zoom),.4)));
}
