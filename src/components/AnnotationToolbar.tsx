import {measureAnnotationPanel} from '../utils/annotationPanelSize';
import {highlightRows,placeHighlightToolbar} from '../utils/highlightPopupPlacement';
import {referenceHighlightPreviews} from '../utils/highlightPreviewLayout';
import {annotationViewLimits} from '../utils/annotationBounds';
import { snapUiPixel } from '../utils/annotationSharpness';
import { routeAnnotationWheel } from '../utils/annotationWheel';
import { boxToolbarZoom, noteUiZoom, getAnnotationZoom, highlightViewMetrics, highlightAnchorRect,highlightReferenceRect, placeAnnotationToolbar, toolbarLimitsWithinPage } from '../utils/annotationUi';
import React, { forwardRef, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface AnnotationToolbarProps extends React.HTMLAttributes<HTMLDivElement> {
  anchorId: string;
  anchorIds?: string[];
  scopeId?: string;
  preserveAnchorGap?: boolean;
  preferredAbove?: boolean;
  aboveSelection?: boolean;
  align?: 'left' | 'center';
  fitAnchorEdges?: boolean;
  constrainToPage?: boolean;
  scaleWithPage?: boolean;
  uiScale?: number;
  offsetX?: number;
}

// Tool UI lives in screen coordinates; the annotation remains in page coordinates.
export const AnnotationToolbar = forwardRef<HTMLDivElement, AnnotationToolbarProps>(
  ({ anchorId, anchorIds, scopeId, preserveAnchorGap = false, preferredAbove = true, aboveSelection = false, align = 'center', fitAnchorEdges = false, constrainToPage = false, scaleWithPage = false, uiScale = 1, offsetX = 0, children, className, style, ...props }, forwardedRef) => {
    const toolbarRef = useRef<HTMLDivElement | null>(null);
    const highlightPlacement=useRef<{id:string;dx:number;dy:number}|null>(null);
    const [portalTarget,setPortalTarget]=useState<HTMLElement|null>(null);
    const isHighlight=!!(props as Record<string,unknown>)['data-highlight-toolbar'];
    useLayoutEffect(()=>{
      if(isHighlight)setPortalTarget(document.getElementById(anchorId)?.closest<HTMLElement>('[data-pdf-page-slot]') || null);
    },[anchorId,isHighlight]);
    useLayoutEffect(() => {
      const toolbar = toolbarRef.current;
      const scope = scopeId ? document.getElementById(scopeId)?.closest('[data-page-container="true"]') || document : document;
      let anchors = (anchorIds || [anchorId]).map(id => scope.querySelector<HTMLElement>(`#${CSS.escape(id)}`)).filter((el): el is HTMLElement => !!el);
      let anchor = anchors[0];
      if (!toolbar || !anchor) return;
      let frame = 0;
      const position = () => {
        if(frame) cancelAnimationFrame(frame);
        frame = 0;
        if(anchors.some(el=>!el.isConnected)) {
          anchors=(anchorIds || [anchorId]).map(id=>document.getElementById(id)).filter((el):el is HTMLElement=>!!el);
          if(!anchors.length){toolbar.style.visibility='hidden';return;}anchor=anchors[0];
        }
        toolbar.dataset.annotationOwner=anchor.closest('[data-annotation-id]')?.getAttribute('data-annotation-id') || '';
        const rects = anchors.map(el => isHighlight?highlightAnchorRect(el):el.getBoundingClientRect());
        const bounds = { left: Math.min(...rects.map(r => r.left)), right: Math.max(...rects.map(r => r.right)), top: Math.min(...rects.map(r => r.top)), bottom: Math.max(...rects.map(r => r.bottom)) };
        const viewport = anchor.closest('.pdf-viewport-container')?.getBoundingClientRect();
        const topLimit = Math.max(8, viewport?.top || 0, document.getElementById('app-header')?.getBoundingClientRect().bottom || 0) + 8;
        const bottomLimit = Math.min(window.innerHeight - 8, viewport?.bottom || window.innerHeight, document.getElementById('bottom-toolbar-dock')?.getBoundingClientRect().top || window.innerHeight) - 8;
        const page=anchor.closest<HTMLElement>('[data-page-container="true"]');
        const paper=page?.getBoundingClientRect();
        const zoom = scaleWithPage ? getAnnotationZoom(anchor) : 1;
        const portrait=!!paper && paper.height>paper.width;
        const highlightId=toolbar.dataset.highlightToolbar;
        if(highlightId && paper){
          const rows=highlightRows(rects),last=rows.at(-1)!;
          const icon=document.querySelector<HTMLElement>(`[data-highlight-note-icon="${CSS.escape(highlightId)}"]`);
          // Fit to the complete paper, never its currently visible slice. Scroll
          // translates the layout; it cannot resize or move either panel.
          const view=highlightViewMetrics(anchor),margin=4*view.contentScale;
          const limits={left:paper.left+margin,top:paper.top+margin,width:paper.width-2*margin,height:paper.height-2*margin};
          const scale=Math.min(uiScale*view.uiZoom,Math.max(1,limits.width)/300);
          toolbar.dataset.annotationToolbarScale=String(scale);
          toolbar.style.transform='';toolbar.style.zoom=String(scale);
          toolbar.style.display='flex';toolbar.style.flexDirection='column';toolbar.style.flexWrap='nowrap';
          const prior=highlightPlacement.current?.id===highlightId?highlightPlacement.current:null;
          const body=toolbar.querySelector<HTMLElement>('[data-highlight-toolbar-body] [data-annotation-scroll-body]');
          const editing=!!toolbar.querySelector('textarea');toolbar.dataset.popupTransient=String(editing);
          const measure=(logicalWidth:number)=>{
            toolbar.style.width=`${logicalWidth}px`;toolbar.style.maxWidth=`${limits.width/scale}px`;
            toolbar.style.height='';toolbar.style.maxHeight='none';toolbar.style.overflow='hidden';
            const editor=toolbar.querySelector('textarea');
            if(editor){editor.style.height='0px';editor.style.height=`${Math.max(80,editor.scrollHeight)}px`;}
            return measureAnnotationPanel(toolbar,body,scale);
          };
          let logicalWidth=Math.min(300,limits.width/scale),natural=measure(logicalWidth);
          if(editing || natural.height>320*scale){logicalWidth=Math.min(420,limits.width/scale);natural=measure(logicalWidth);}
          const minimum=Math.min(limits.height,natural.chrome+Math.min(natural.content,36*scale));
          const desired={width:logicalWidth*scale,height:Math.min(Math.max(minimum,natural.height),360*scale,limits.height)};
          const gap=10*scale;
          const obstacles=icon?[icon.getBoundingClientRect()]:[];
          for(const panel of document.querySelectorAll<HTMLElement>('[data-highlight-note-popup-frame],[data-highlight-toolbar],[data-highlight-height]')){
            if(panel===toolbar || anchors.includes(panel) || panel.dataset.popupTransient==='true')continue;
            if(panel.hasAttribute('data-highlight-note-popup-frame') && panel.closest<HTMLElement>('[data-highlight-note-open]')?.dataset.highlightNoteOpen!=='true')continue;
            const r=panel.getBoundingClientRect();if(r.right>limits.left && r.left<limits.left+limits.width && r.bottom>limits.top && r.top<limits.top+limits.height)obstacles.push(r);
          }
          let placed;
          if(prior){
            const left=Math.max(limits.left,Math.min(limits.left+limits.width-desired.width,last.left+prior.dx*paper.width));
            let top=last.top+prior.dy*paper.width;
            top=Math.max(limits.top,Math.min(limits.top+limits.height-minimum,top));
            placed={left,top,width:desired.width,height:Math.min(desired.height,limits.top+limits.height-top)};
          }else{
            // Choose the initial attachment in the same PDF reference frame
            // as reading popups, even when opened mid-zoom or in a narrow window.
            const reading=referenceHighlightPreviews(page!),referenceRects=anchors.map(highlightReferenceRect);
            const extra=obstacles.map(r=>({left:(r.left-paper.left)/view.viewScale,top:(r.top-paper.top)/view.viewScale,width:r.width/view.viewScale,height:r.height/view.viewScale}));
            const reference=placeHighlightToolbar(referenceRects,{width:desired.width/view.panelScale,height:desired.height/view.panelScale},reading.bounds,
              [...reading.obstacles,...reading.rects.values(),...extra],gap/view.panelScale,minimum/view.panelScale);
            placed={left:paper.left+reference.left*view.viewScale,top:paper.top+reference.top*view.viewScale,width:reference.width*view.panelScale,height:reference.height*view.panelScale};
            // A placement may reduce the body, but cannot remove its controls.
            if(placed.height<minimum)placed={...placed,height:minimum,top:Math.max(limits.top,Math.min(placed.top,limits.top+limits.height-minimum))};
            // Keep one page-relative attachment for this toolbar's lifetime.
            // Neither fitted sizes nor zoom-frame output become the next input.
            highlightPlacement.current={id:highlightId,dx:(placed.left-last.left)/paper.width,dy:(placed.top-last.top)/paper.width};
          }
          toolbar.style.width=`${logicalWidth}px`;
          toolbar.style.height=`${placed.height/scale}px`;toolbar.style.maxHeight=`${limits.height/scale}px`;
          const x=placed.left,y=placed.top;
          const origin=toolbar.closest<HTMLElement>('[data-pdf-page-slot]')?.getBoundingClientRect();
          const ox=origin?.left || 0,oy=origin?.top || 0;
          const px=Math.max(limits.left,Math.min(limits.left+limits.width-desired.width,x));
          const py=Math.max(limits.top,Math.min(limits.top+limits.height-placed.height,y));
          toolbar.style.left=`${(px-ox)/scale}px`;toolbar.style.top=`${(py-oy)/scale}px`;
          toolbar.style.visibility='visible';
          window.dispatchEvent(new window.CustomEvent('annotation-toolbar-positioned',{detail:{anchorId,highlightId}}));
          return;
        }

        let scale = uiScale * (fitAnchorEdges ? boxToolbarZoom(zoom,portrait) : className?.includes('highlight-popup-toolbar') ? noteUiZoom(zoom,portrait) : zoom);
        // Native CSS zoom rasterizes text at its actual display size. A transform
        // kept a low-resolution text layer after the gesture finished.
        toolbar.style.transform = '';
        toolbar.style.zoom = String(scale);
        const dpr=window.devicePixelRatio || 1;
        const leftLimit = align === 'left' || fitAnchorEdges ? Math.max(8, (viewport?.left || 0) + 8) : 8;
        const rightLimit = align === 'left' || fitAnchorEdges ? Math.min(window.innerWidth - 8, viewport?.right || window.innerWidth) : window.innerWidth - 8;
        const screenLimits={left:leftLimit,right:rightLimit,top:topLimit,bottom:bottomLimit};
        let limits=constrainToPage?annotationViewLimits(anchor):screenLimits;
        if(constrainToPage) {
          toolbar.style.maxWidth='none';
          const natural=toolbar.getBoundingClientRect();
          scale*=Math.min(1,Math.max(1,limits.right-limits.left)/Math.max(1,natural.width));
          toolbar.style.zoom=String(scale);
        }
        if(fitAnchorEdges) {
          // Paper edges position the row without changing the control size.
          toolbar.style.maxWidth='none';
          const natural=toolbar.getBoundingClientRect();
          scale*=Math.min(1,Math.max(1,rightLimit-leftLimit)/Math.max(1,natural.width));
          toolbar.style.zoom=String(scale);
          if (paper) {
            const paperLimits = toolbarLimitsWithinPage(screenLimits,paper);
            if (paperLimits.right-paperLimits.left >= natural.width) limits=paperLimits;
          }
        }
        toolbar.dataset.annotationToolbarScale = String(scale);
        toolbar.style.maxWidth = `${Math.max(1, (fitAnchorEdges || constrainToPage?limits.right-limits.left:window.innerWidth-16)) / scale}px`;
        const size = toolbar.getBoundingClientRect();
        const placement = placeAnnotationToolbar(bounds, { width: size.width / scale, height: size.height / scale },
          limits, scale, aboveSelection || preferredAbove, aboveSelection || preserveAnchorGap, align, fitAnchorEdges);
        toolbar.style.left = `${snapUiPixel(Math.max(limits.left,Math.min(limits.right-size.width,placement.left+offsetX*scale)),dpr)/scale}px`;
        toolbar.style.top = `${snapUiPixel(aboveSelection?Math.max(limits.top,placement.top):placement.top,dpr)/scale}px`;


        toolbar.style.visibility = bounds.bottom <= topLimit || bounds.top >= bottomLimit || bounds.right <= Math.max(0, viewport?.left || 0) || bounds.left >= Math.min(window.innerWidth, viewport?.right || window.innerWidth) ? 'hidden' : 'visible';
        window.dispatchEvent(new window.CustomEvent('annotation-toolbar-positioned',{detail:{anchorId}}));
      };
      const schedule = () => { if (!frame) frame = requestAnimationFrame(position); };
      const update = schedule;
      toolbar.addEventListener('input',update);
      const viewport = anchor.closest<HTMLElement>('.pdf-viewport-container');
      const wheel = (event: WheelEvent) => { if (viewport) routeAnnotationWheel(event, viewport, toolbar,isHighlight); };
      if (preserveAnchorGap) toolbar.addEventListener('wheel', wheel, { passive: false });
      const resize = new ResizeObserver(update);
      anchors.forEach(el => resize.observe(el));
      resize.observe(toolbar);
      const mutation = new MutationObserver(update);
      mutation.observe(toolbar,{childList:true,characterData:true,subtree:true});
      const wrapper = anchor.closest('[data-scale]');
      if (wrapper) mutation.observe(wrapper, { attributes: true, attributeFilter: ['style', 'data-scale', 'data-user-zoom'] });
      const page = anchor.closest('[data-page-container="true"]');
      if (page) mutation.observe(page, { attributes: true, attributeFilter: ['style'] });
      if (page && (fitAnchorEdges || constrainToPage)) resize.observe(page);
      anchors.forEach(el => mutation.observe(el, { attributes: true, attributeFilter: ['style'] }));
      viewport?.addEventListener('pdf-zoom-end', position);
      viewport?.addEventListener('pdf-zoom-frame', position);
      viewport?.addEventListener('pdf-viewport-pan', update);
      window.addEventListener('annotation-geometry-change', position);
      const popupPositioned=(event:Event)=>{if((event as CustomEvent).detail?.highlightId===toolbar.dataset.highlightToolbar && !document.querySelector(`[data-highlight-note-overlay="${CSS.escape(toolbar.dataset.highlightToolbar!)}"][data-highlight-note-interacting]`)) schedule();};
      window.addEventListener('highlight-popup-positioned',popupPositioned);
      if(!isHighlight)window.addEventListener('scroll', update, true);
      window.addEventListener('resize', update);
      position();
      return () => {
        cancelAnimationFrame(frame);
        toolbar.removeEventListener('wheel', wheel);
        toolbar.removeEventListener('input',update);
        viewport?.removeEventListener('pdf-zoom-end', position);
        viewport?.removeEventListener('pdf-zoom-frame', position);
        viewport?.removeEventListener('pdf-viewport-pan', update);
        resize.disconnect();
        mutation.disconnect();
        window.removeEventListener('annotation-geometry-change', position);
        window.removeEventListener('highlight-popup-positioned',popupPositioned);
        window.removeEventListener('scroll', update, true);
        window.removeEventListener('resize', update);
      };
    }, [anchorId, anchorIds?.join('|'), scopeId, preserveAnchorGap, preferredAbove, aboveSelection, align, fitAnchorEdges, constrainToPage, scaleWithPage, uiScale, offsetX, portalTarget]);

    return createPortal(
      <div {...props} ref={node => {
        toolbarRef.current = node;
        if (typeof forwardedRef === 'function') forwardedRef(node);
        else if (forwardedRef) forwardedRef.current = node;
      }} className={className} style={{ position: portalTarget?'absolute':'fixed', zIndex: 90000, left: 0, top: 0, visibility: 'hidden', width: style?.width || 'max-content', flexWrap: fitAnchorEdges ? 'nowrap' : 'wrap', transformOrigin: '0 0' }}>
        {children}
      </div>, portalTarget || document.body
    );
  }
);
