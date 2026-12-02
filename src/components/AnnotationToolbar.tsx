import {placeOverlayNear} from '../utils/overlayPlacement';
import {annotationViewLimits} from '../utils/annotationBounds';
import { snapUiPixel } from '../utils/annotationSharpness';
import { routeAnnotationWheel } from '../utils/annotationWheel';
import { boxToolbarZoom, noteUiZoom, getAnnotationZoom, placeAnnotationToolbar, toolbarLimitsWithinPage } from '../utils/annotationUi';
import React, { forwardRef, useLayoutEffect, useRef } from 'react';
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
        const rects = anchors.map(el => el.getBoundingClientRect());
        const bounds = { left: Math.min(...rects.map(r => r.left)), right: Math.max(...rects.map(r => r.right)), top: Math.min(...rects.map(r => r.top)), bottom: Math.max(...rects.map(r => r.bottom)) };
        const viewport = anchor.closest('.pdf-viewport-container')?.getBoundingClientRect();
        const topLimit = Math.max(8, viewport?.top || 0, document.getElementById('app-header')?.getBoundingClientRect().bottom || 0) + 8;
        const bottomLimit = Math.min(window.innerHeight - 8, viewport?.bottom || window.innerHeight, document.getElementById('bottom-toolbar-dock')?.getBoundingClientRect().top || window.innerHeight) - 8;
        const page=anchor.closest<HTMLElement>('[data-page-container="true"]');
        const paper=page?.getBoundingClientRect();
        const zoom = scaleWithPage ? getAnnotationZoom(anchor) : 1;
        const portrait=!!paper && paper.height>paper.width;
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
        const highlightId=toolbar.dataset.highlightToolbar;
        const icon=highlightId?document.querySelector<HTMLElement>(`[data-highlight-note-icon="${CSS.escape(highlightId)}"]`):null;
        if(icon && paper){
          const popup=document.querySelector<HTMLElement>(`[data-highlight-note-popup-frame="${CSS.escape(highlightId!)}"]`);
          const ink=[...page!.querySelectorAll<HTMLElement>('[data-highlight-height]')].map(el=>el.getBoundingClientRect());
          const obstacles=[icon.getBoundingClientRect(),...ink];
          if(popup?.style.visibility==='visible')obstacles.push(popup.getBoundingClientRect());
          const placed=placeOverlayNear({...bounds,width:bounds.right-bounds.left,height:bounds.bottom-bounds.top},size,
            {left:limits.left,top:limits.top,width:limits.right-limits.left,height:limits.bottom-limits.top},obstacles,{left:parseFloat(toolbar.style.left)*scale,top:placement.top},5);
          toolbar.style.left=`${snapUiPixel(placed.left,dpr)/scale}px`;toolbar.style.top=`${snapUiPixel(placed.top,dpr)/scale}px`;
        }

        toolbar.style.visibility = bounds.bottom <= topLimit || bounds.top >= bottomLimit || bounds.right <= Math.max(0, viewport?.left || 0) || bounds.left >= Math.min(window.innerWidth, viewport?.right || window.innerWidth) ? 'hidden' : 'visible';
        window.dispatchEvent(new window.CustomEvent('annotation-toolbar-positioned',{detail:{anchorId}}));
      };
      const schedule = () => { if (!frame) frame = requestAnimationFrame(position); };
      const update = schedule;
      const viewport = anchor.closest<HTMLElement>('.pdf-viewport-container');
      const wheel = (event: WheelEvent) => { if (viewport) routeAnnotationWheel(event, viewport, toolbar); };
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
      const popupPositioned=(event:Event)=>{if((event as CustomEvent).detail?.highlightId===toolbar.dataset.highlightToolbar) schedule();};
      window.addEventListener('highlight-popup-positioned',popupPositioned);
      window.addEventListener('scroll', update, true);
      window.addEventListener('resize', update);
      position();
      return () => {
        cancelAnimationFrame(frame);
        toolbar.removeEventListener('wheel', wheel);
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
    }, [anchorId, anchorIds?.join('|'), scopeId, preserveAnchorGap, preferredAbove, aboveSelection, align, fitAnchorEdges, constrainToPage, scaleWithPage, uiScale, offsetX]);

    return createPortal(
      <div {...props} ref={node => {
        toolbarRef.current = node;
        if (typeof forwardedRef === 'function') forwardedRef(node);
        else if (forwardedRef) forwardedRef.current = node;
      }} className={className} style={{ position: 'fixed', zIndex: 90000, left: 0, top: 0, visibility: 'hidden', width: style?.width || 'max-content', flexWrap: fitAnchorEdges ? 'nowrap' : 'wrap', transformOrigin: '0 0' }}>
        {children}
      </div>, document.body
    );
  }
);
