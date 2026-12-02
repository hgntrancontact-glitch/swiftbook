import {highlightPopupRoom,highlightPopupScale,placeHighlightPopup} from '../utils/highlightPopupPlacement';
import { snapUiPixel } from '../utils/annotationSharpness';
import { initialNoteSide, pageNoteGeometry, type PagePoint } from '../utils/pageNoteGeometry';
import { routeAnnotationWheel } from '../utils/annotationWheel';
import { HIGHLIGHT_NOTE_SIZE, HIGHLIGHT_NOTE_ICON_SIZE, HIGHLIGHT_NOTE_GLYPH_SIZE, noteUiZoom, getAnnotationZoom } from '../utils/annotationUi';
import type {HighlightAnnotation} from '../types';
import React, { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MessageSquare, ChevronDown, ChevronUp } from 'lucide-react';

interface Props {
  anchorId: string;
  bottomAnchorId: string;
  side?: 'above'|'below';
  popupScale?: number;
  onSideChange: (side:'above'|'below')=>void;
  scopeId: string;
  owner: string;
  highlightId: string;
  mode: 'auto' | 'pinned' | 'transparent';
  showPopup: boolean;
  onEnter: () => void;
  onLeave: () => void;
  onEdit: () => void;
  toolbarOpen?: boolean;
  layout?: HighlightAnnotation['notePopupLayout'];
  onLayoutChange?:(layout:NonNullable<HighlightAnnotation['notePopupLayout']>)=>void;
  children: React.ReactNode;
}

// Page-relative dimensions, calibrated at document zoom 100%.
const ICON_SIZE = HIGHLIGHT_NOTE_ICON_SIZE;
const ICON_GLYPH_SIZE = HIGHLIGHT_NOTE_GLYPH_SIZE;
const POPUP_WIDTH = 236;
const POPUP_GAP = 6;
// Survives switching a Highlight between its base/elevated renderer. The page
// element is weakly held, so closing/virtualizing a document releases its cache.
const automaticWidths=new WeakMap<HTMLElement,Map<string,{key:string;width:number}>>();


// Page-local overlays scroll natively; dimensions follow document zoom.
export function HighlightNoteOverlay({ anchorId, bottomAnchorId, side, popupScale=1, onSideChange, scopeId, owner, highlightId, mode, showPopup, onEnter, onLeave, onEdit, toolbarOpen=false, layout, onLayoutChange, children }: Props) {
  const [iconSide,setIconSide]=useState(side || 'above');
  const interactionPending=useRef(false);
  const layoutRef=useRef(layout);
  if(!interactionPending.current)layoutRef.current=layout;
  const interaction=useRef<{pointer:number;corner?:number;x:number;y:number;rect:DOMRect;page:DOMRect;unit:number}|null>(null);
  const clickTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
  React.useEffect(()=>()=>{if(clickTimer.current)clearTimeout(clickTimer.current);},[]);
  const moveSide=()=>{
    const next=directionRef.current==='above'?'below':'above';
    sideRef.current.side=next;placementRef.current=null;directionRef.current=next;
    setIconSide(next);onSideChange(next);positionRef.current?.();
  };
  const rootRef = useRef<HTMLDivElement>(null);
  const iconRef = useRef<HTMLButtonElement>(null);
  const badgeRef = useRef<HTMLDivElement>(null);
  const [hovered,setHovered]=useState(false);
  const sideRef=useRef({side,onSideChange});
  sideRef.current={side,onSideChange};

  const popupRef = useRef<HTMLDivElement>(null);
  const positionedRef=useRef('');
  const positionRef = useRef<(() => void) | null>(null);
  const bridgeRef = useRef<HTMLDivElement>(null);
  const directionRef = useRef<'above' | 'below'>('above');
  const placementRef = useRef<{direction:'above'|'below'} | null>(null);
  const [portalTarget,setPortalTarget]=useState<HTMLElement|null>(null);
  useLayoutEffect(()=> {
    const scope=document.getElementById(scopeId)?.closest('[data-page-container="true"]') || document;
    const anchor=scope.querySelector<HTMLElement>(`#${CSS.escape(anchorId)}`);
    setPortalTarget(anchor?.closest<HTMLElement>('[data-pdf-page-slot="true"]') || null);
  },[anchorId,scopeId]);
  useLayoutEffect(() => {
    const scope = document.getElementById(scopeId)?.closest('[data-page-container="true"]') || document;
    const anchor = scope.querySelector<HTMLElement>(`#${CSS.escape(anchorId)}`);
    const bottomAnchor=scope.querySelector<HTMLElement>(`#${CSS.escape(bottomAnchorId)}`) || anchor;
    const icon = iconRef.current;
    if (!anchor || !icon || !portalTarget) return;
    let frame=0;
    const position = () => {
      if(frame) cancelAnimationFrame(frame);frame=0;
      const paper=anchor.closest<HTMLElement>('[data-page-container]')?.getBoundingClientRect();
      const uiZoom=noteUiZoom(getAnnotationZoom(anchor),!!paper && paper.height>paper.width);
      const firstRect=anchor.getBoundingClientRect();
      const lastRect=bottomAnchor!.getBoundingClientRect();
      const slot=portalTarget.getBoundingClientRect();
      const layoutWidth=parseFloat(portalTarget.style.getPropertyValue('--pdf-page-width')) || slot.width;
      const live=slot.width/Math.max(1,layoutWidth);
      const factor=uiZoom/Math.max(.01,live);
      const dpr=window.devicePixelRatio || 1;
      const sized=(pixels:number)=>`${pixels*live}px`;
      const aligned=(point:PagePoint)=>({
        left:`${snapUiPixel(slot.left+slot.width*point.x/100+point.dx*live,dpr)-slot.left}px`,
        top:`${snapUiPixel(slot.top+slot.height*point.y/100+point.dy*live,dpr)-slot.top}px`,
      });
      const iconSize=ICON_SIZE*factor;
      if(rootRef.current) rootRef.current.dataset.highlightNoteScale=String(factor*live);
      icon.style.width=icon.style.height=icon.style.minWidth=icon.style.maxWidth=sized(iconSize);
      icon.style.borderWidth=sized(2*factor);
      icon.style.boxShadow=`0 ${sized(2*factor)} ${sized(4*factor)} rgba(0,0,0,.16)`;
      const badge=badgeRef.current;
      if(badge) {
        badge.style.width=sized(iconSize);badge.style.height=sized(iconSize);
        badge.style.gap='0px';
      }
      const glyph=icon.querySelector('svg');
      if(glyph) glyph.style.width=glyph.style.height=sized(ICON_GLYPH_SIZE*factor);
      const viewport=anchor.closest('.pdf-viewport-container')?.getBoundingClientRect();
      const popup = popupRef.current;
      if (!popup) return;
      const screenTop = Math.max(8, (document.getElementById('app-header')?.getBoundingClientRect().bottom || 0) + 4);
      const screenBottom = window.innerHeight - 8;
      const iconTop = Math.max(screenTop, (viewport?.top || 0) + 4,slot.top+4);
      const iconBottom = Math.min(screenBottom, (viewport?.bottom || window.innerHeight) - 4,slot.bottom-4);
      // Retained/virtual pages can mount far outside the view. Choose a side
      // only when the note first reaches its real, measured visible page.
      if(!placementRef.current && !sideRef.current.side &&
        (slot.width<=0 || slot.height<=0 || lastRect.bottom<iconTop || firstRect.top>iconBottom)) {
        icon.style.visibility='hidden';
        if(badge) badge.style.visibility='hidden';

        popup.style.visibility='hidden';
        if(bridgeRef.current) bridgeRef.current.style.visibility='hidden';
        return;
      }
      const custom=layoutRef.current;
      const text=popup.querySelector('[data-highlight-note-text]')?.textContent || '';
      const preferredWidth=Math.max(POPUP_WIDTH,Math.min(360,Math.max(...text.split('\n').map(line=>line.length))*6.5+24));
      const bounds={left:(paper?.left ?? slot.left)+4,top:(paper?.top ?? slot.top)+4,
        width:Math.max(1,(paper?.width ?? slot.width)-8),height:Math.max(1,(paper?.height ?? slot.height)-8)};
      // Fit the UI unit, rather than wrapping the same large text into an ever
      // narrower column at small zooms. The card keeps its layout and its side.
      let unit=highlightPopupScale(uiZoom*HIGHLIGHT_NOTE_SIZE*popupScale,preferredWidth,bounds.width);
      const gap=POPUP_GAP*factor;
      let direction=sideRef.current.side || placementRef.current?.direction || directionRef.current;
      if(!placementRef.current) {
        direction=sideRef.current.side || initialNoteSide(firstRect.top,lastRect.bottom,bounds.top,bounds.top+bounds.height,(iconSize+gap)*live+80*unit);
        placementRef.current={direction};
        if(!sideRef.current.side)sideRef.current.onSideChange(direction);
      }
      if(directionRef.current!==direction)setIconSide(direction);
      directionRef.current=direction;
      const widthKey=`${direction}:${text}`;
      let pageWidths=automaticWidths.get(portalTarget);
      if(!pageWidths){pageWidths=new Map();automaticWidths.set(portalTarget,pageWidths);}
      const cached=pageWidths.get(highlightId),automaticWidth=cached?.key===widthKey?cached.width:undefined;
      unit=highlightPopupScale(uiZoom*HIGHLIGHT_NOTE_SIZE*popupScale,automaticWidth || preferredWidth,bounds.width);
      const end=direction==='above'?anchor:bottomAnchor!;
      const geometry=pageNoteGeometry({x:parseFloat(end.style.left)||0,y:parseFloat(end.style.top)||0,
        width:parseFloat(end.style.width)||0,height:parseFloat(end.style.height)||0,rise:Number(end.dataset.highlightRise || 0)},factor,direction==='above',0,0);
      if(badge){Object.assign(badge.style,aligned(geometry.icon));badge.style.visibility='visible';}
      icon.style.visibility='visible';icon.dataset.popupDirection=direction;
      const iconX=slot.left+slot.width*geometry.icon.x/100+geometry.icon.dx*live;
      const iconY=slot.top+slot.height*geometry.icon.y/100+geometry.icon.dy*live;
      const iconBounds={left:iconX,top:iconY,width:iconSize*live,height:iconSize*live};
      // A centred, short page may have almost no paper above its first line
      // but ample space in the reading viewport. Use that vertical gutter only
      // when even the header/body/footer cannot fit; never cross the icon.
      if(highlightPopupRoom(iconBounds,bounds,direction,gap*live)<84*unit){
        if(direction==='above'){
          const top=Math.min(bounds.top,Math.max(screenTop,(viewport?.top || 0)+4));
          bounds.height+=bounds.top-top;bounds.top=top;
        }else{
          const bottom=Math.min(screenBottom,viewport?.bottom || screenBottom,document.getElementById('bottom-toolbar-dock')?.getBoundingClientRect().top || screenBottom)-4;
          bounds.height=Math.max(bounds.height,bottom-bounds.top);
        }
      }
      const room=highlightPopupRoom(iconBounds,bounds,direction,gap*live);
      const card=popup.firstElementChild as HTMLElement|null,inner=card?.firstElementChild as HTMLElement|null;
      popup.dataset.popupUnit=String(unit);
      popup.style.borderRadius=`${12*unit}px`;popup.style.overflow='visible';
      if(card){
        card.style.zoom='1';card.style.maxWidth='none';
        card.style.setProperty('--highlight-ui-scale',String(unit));
        card.style.setProperty('--panel-ui-scale',String(unit));
      }
      let cardWidth=(custom?.width || automaticWidth || preferredWidth)*unit;
      const measure=(width:number)=>{
        popup.style.width=`${width}px`;popup.style.height='';popup.style.maxHeight='none';
        if(card){card.style.width=`${width}px`;card.style.height='';card.style.maxHeight='none';}
        if(inner){inner.style.height='';inner.style.maxHeight='none';}
        return card?.getBoundingClientRect().height || 100*unit;
      };
      let height=custom?custom.height*unit:measure(cardWidth);
      if(!custom && automaticWidth===undefined && height>room) {
        const maxWidth=Math.min(480*unit,bounds.width);
        cardWidth=Math.min(maxWidth,cardWidth*Math.sqrt(height/room));
        height=measure(cardWidth);
        if(height>room && cardWidth<maxWidth){cardWidth=maxWidth;height=measure(cardWidth);}
      }
      if(!custom && automaticWidth===undefined)pageWidths.set(highlightId,{key:widthKey,width:cardWidth/unit});
      const preferred=custom && custom.anchorX!==undefined && custom.anchorY!==undefined?
        {left:iconX+custom.anchorX*unit,top:iconY+custom.anchorY*unit}:undefined;
      const placed=placeHighlightPopup(iconBounds,{width:cardWidth,height},bounds,direction,gap*live,preferred);
      geometry.popup={x:0,y:0,dx:(placed.left-slot.left)/live,dy:(placed.top-slot.top)/live};
      height=placed.height/live;cardWidth=placed.width/live;
      popup.style.width=sized(cardWidth);popup.style.height=sized(height);popup.style.maxHeight=sized(height);
      popup.style.setProperty('--highlight-popup-height',sized(height));
      if(card){card.style.width=sized(cardWidth);card.style.height='100%';card.style.maxHeight='100%';card.style.overflow='hidden';}
      if(inner){inner.style.height='100%';inner.style.maxHeight='100%';inner.style.overflow='hidden';}
      Object.assign(popup.style,aligned(geometry.popup));
      popup.style.visibility=showPopup?'visible':'hidden';popup.dataset.popupDirection=direction;
      // Popup placement has priority. Only the toolbar moves out of its way.
      const positioned=[showPopup,placed.left,placed.top,placed.width,placed.height,iconX,iconY].join(':');
      if(positionedRef.current!==positioned){positionedRef.current=positioned;window.dispatchEvent(new CustomEvent('highlight-popup-positioned',{detail:{highlightId}}));}
      const bridge=bridgeRef.current;
      if(bridge) {
        const iconX=slot.left+slot.width*geometry.icon.x/100+geometry.icon.dx*live;
        const cardX=slot.left+slot.width*geometry.popup.x/100+geometry.popup.dx*live;
        const popupY=slot.top+slot.height*geometry.popup.y/100+geometry.popup.dy*live;
        const iconRight=iconX+iconSize*live,iconBottom=iconY+iconSize*live;
        const cardRight=cardX+cardWidth*live,cardBottom=popupY+height*live;
        // Connect the facing edges on every side, including lateral placement.
        // Otherwise a small horizontal gap closes auto-preview before it is reached.
        const points=cardBottom<=iconY?[[cardX,cardBottom],[cardRight,cardBottom],[iconRight,iconY],[iconX,iconY]]:
          popupY>=iconBottom?[[iconX,iconBottom],[iconRight,iconBottom],[cardRight,popupY],[cardX,popupY]]:
          cardRight<=iconX?[[cardRight,popupY],[iconX,iconY],[iconX,iconBottom],[cardRight,cardBottom]]:
          [[iconRight,iconY],[cardX,popupY],[cardX,cardBottom],[iconRight,iconBottom]];
        const bridgeLeft=Math.min(...points.map(p=>p[0]))-1,bridgeTop=Math.min(...points.map(p=>p[1]))-1;
        const bridgeWidth=Math.max(...points.map(p=>p[0]))-bridgeLeft+1,bridgeHeight=Math.max(...points.map(p=>p[1]))-bridgeTop+1;
        bridge.style.left=sized((bridgeLeft-slot.left)/live);bridge.style.top=sized((bridgeTop-slot.top)/live);
        bridge.style.width=sized(bridgeWidth/live);bridge.style.height=sized(bridgeHeight/live);
        bridge.style.clipPath=`polygon(${points.map(p=>`${(p[0]-bridgeLeft)/bridgeWidth*100}% ${(p[1]-bridgeTop)/bridgeHeight*100}%`).join(',')})`;
        bridge.style.visibility=showPopup?'visible':'hidden';
      }
    };
    positionRef.current = position;
    // Keep wheel/pinch routing identical while hovering the note body.
    const viewport = anchor.closest<HTMLElement>('.pdf-viewport-container');
    const wheel = (event: WheelEvent) => {
      if (viewport) routeAnnotationWheel(event, viewport, popupRef.current);
    };
    viewport?.addEventListener('pdf-zoom-end', position);
    viewport?.addEventListener('pdf-zoom-frame', position);
    const pan=()=>{if(viewport?.dataset.zoomGesture!=='true') position();};
    viewport?.addEventListener('pdf-viewport-pan', pan);
    const root = rootRef.current;
    root?.addEventListener('wheel', wheel, { passive: false });
    const schedule=()=> {if(!frame) frame=requestAnimationFrame(()=>{frame=0;position();});};
    viewport?.addEventListener('scroll',schedule,{passive:true});
    const body=popupRef.current?.querySelector('[data-highlight-note-body]');
    const resize = new ResizeObserver(schedule);
    resize.observe(portalTarget);
    if(body) resize.observe(body);
    const mutation = new MutationObserver(schedule);
    const wrapper = anchor.closest('[data-scale]');
    if (wrapper) mutation.observe(wrapper, { attributes: true, attributeFilter: ['data-user-zoom'] });

    mutation.observe(anchor, { attributes: true, attributeFilter: ['style'] });
    if(bottomAnchor!==anchor) mutation.observe(bottomAnchor!, { attributes: true, attributeFilter: ['style'] });
    if (popupRef.current) mutation.observe(popupRef.current, { childList: true, characterData: true, subtree: true });
    window.addEventListener('resize', schedule);
    position();
    return () => {
      positionRef.current = null;
      viewport?.removeEventListener('pdf-zoom-end', position);
      viewport?.removeEventListener('pdf-zoom-frame', position);
      viewport?.removeEventListener('pdf-viewport-pan', pan);
      viewport?.removeEventListener('scroll',schedule);
      root?.removeEventListener('wheel', wheel);
      cancelAnimationFrame(frame);
      resize.disconnect();
      mutation.disconnect();
      window.removeEventListener('resize', schedule);
    };
  }, [anchorId, bottomAnchorId, scopeId, mode, showPopup,portalTarget,popupScale,layout,toolbarOpen]);

  // React commits the final page dimensions before paint. Rebase HTML zoom in
  // that same commit rather than leaving one frame with the old live ratio.
  useLayoutEffect(() => { positionRef.current?.(); });

  const startPopup=(event:React.PointerEvent,corner?:number)=>{
    if(event.button!==0 || !popupRef.current)return;
    const target=event.target as Element;
    if(corner===undefined && (!target.closest('[data-highlight-note-header]') || target.closest('button,input,textarea,a')))return;
    const page=portalTarget?.querySelector<HTMLElement>('[data-page-container]')?.getBoundingClientRect();if(!page)return;
    event.preventDefault();event.stopPropagation();
    interactionPending.current=true;
    interaction.current={pointer:event.pointerId,corner,x:event.clientX,y:event.clientY,rect:popupRef.current.getBoundingClientRect(),page,unit:Number(popupRef.current.dataset.popupUnit || 1)};
    rootRef.current?.setAttribute('data-highlight-note-interacting','true');
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const movePopup=(event:React.PointerEvent)=>{
    const own=interaction.current;if(!own || own.pointer!==event.pointerId)return;
    event.preventDefault();event.stopPropagation();
    const {rect:r,page,corner,unit}=own,dx=event.clientX-own.x,dy=event.clientY-own.y;
    let left=r.left,top=r.top,right=r.right,bottom=r.bottom;
    if(corner===undefined){left+=dx;right+=dx;top+=dy;bottom+=dy;}
    else {if(corner===0 || corner===3)left=Math.min(right-160*unit,left+dx);else right=Math.max(left+160*unit,right+dx);
      if(corner<2)top=Math.min(bottom-70*unit,top+dy);else bottom=Math.max(top+70*unit,bottom+dy);}
    const width=right-left,height=bottom-top;
    const icon=iconRef.current!.getBoundingClientRect();
    const next={x:(left-page.left)/page.width*100,y:(top-page.top)/page.height*100,width:width/unit,height:height/unit,anchorX:(left-icon.left)/unit,anchorY:(top-icon.top)/unit};
    layoutRef.current=next;positionRef.current?.();
    // Persist the same constrained rectangle that was painted. Preview and
    // commit use one set of limits, including a short page's vertical gutter.
    const actual=popupRef.current!.getBoundingClientRect();
    layoutRef.current={x:(actual.left-page.left)/page.width*100,y:(actual.top-page.top)/page.height*100,
      width:actual.width/unit,height:actual.height/unit,anchorX:(actual.left-icon.left)/unit,anchorY:(actual.top-icon.top)/unit};
  };
  const finishPopup=(event:React.PointerEvent,cancel=false)=>{
    if(interaction.current?.pointer!==event.pointerId)return;
    if(!cancel)movePopup(event);
    interaction.current=null;interactionPending.current=false;rootRef.current?.removeAttribute('data-highlight-note-interacting');
    if(!cancel && layoutRef.current)onLayoutChange?.(layoutRef.current);
    if(cancel){layoutRef.current=layout;positionRef.current?.();}
    event.stopPropagation();
    if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);
  };
  return portalTarget ? createPortal(
    <div ref={rootRef} data-highlight-note-overlay={highlightId} data-highlight-note-owner={owner} data-highlight-note-open={showPopup} className="absolute inset-0 pointer-events-none z-[90000]" onMouseLeave={event => {
      if (event.relatedTarget instanceof Node && rootRef.current?.contains(event.relatedTarget)) return;
      if(event.relatedTarget instanceof Element && event.relatedTarget.closest(`[data-highlight-toolbar="${CSS.escape(highlightId)}"]`))return;
      if(event.relatedTarget instanceof Element && event.relatedTarget.closest('.sticky-note-paper'))return;
      const popup=popupRef.current?.getBoundingClientRect();
      if(showPopup && popup && event.clientX>=popup.left-12 && event.clientX<=popup.right+12 && event.clientY>=popup.top-12 && event.clientY<=popup.bottom+12)return;
      if(interaction.current)return;
      setHovered(false);onLeave();
    }}>
      <div ref={badgeRef} data-highlight-note-badge={highlightId}
        className="absolute flex items-center pointer-events-auto z-[90000]"
        style={{visibility:'hidden',width:ICON_SIZE,height:ICON_SIZE}}>
      <button ref={iconRef} type="button" data-highlight-note-icon={highlightId}
        className="relative before:absolute before:-inset-1.5 before:content-[''] flex shrink-0 items-center justify-center bg-[#f5c41a] hover:bg-[#e5b512] text-neutral-950 rounded-full border-2 border-white cursor-pointer"
        style={{visibility: 'hidden', boxSizing:'border-box', flexShrink: 0, transform: 'none', zoom: 1 }} title="Xem/Sửa ghi chú"
        onMouseEnter={()=>{setHovered(true);onEnter();}}
        onMouseDown={e => e.stopPropagation()}
        onClick={e => {
          e.stopPropagation();if(e.detail===2)return;
          if(clickTimer.current)clearTimeout(clickTimer.current);
          clickTimer.current=setTimeout(()=>{clickTimer.current=null;moveSide();},240);
        }}
        onDoubleClick={e => {
          e.stopPropagation();e.preventDefault();
          if(clickTimer.current)clearTimeout(clickTimer.current);clickTimer.current=null;
          moveSide();
        }}
        onContextMenu={e => { e.stopPropagation(); e.preventDefault(); }}>
        {hovered ? (iconSide==='above'?<ChevronDown size={ICON_GLYPH_SIZE}/>:<ChevronUp size={ICON_GLYPH_SIZE}/>) : <MessageSquare size={ICON_GLYPH_SIZE} className="fill-neutral-950 stroke-neutral-950"/>}
      </button>
      </div>
      {<>
        <div ref={bridgeRef} className="absolute z-[89999]" style={{ visibility: 'hidden', pointerEvents: mode === 'auto' ? 'auto' : 'none' }} />
        <div ref={popupRef} data-highlight-note-popup-frame={highlightId} onMouseDown={event=>event.stopPropagation()} onClick={event=>event.stopPropagation()} onDoubleClick={event=>event.stopPropagation()} onPointerDown={event=>startPopup(event)} onPointerMove={movePopup} onPointerUp={event=>finishPopup(event)} onPointerCancel={event=>finishPopup(event,true)} className="absolute rounded-xl z-[90001]" style={{ left: 0, top: 0, visibility: 'hidden', pointerEvents: mode === 'transparent' ? 'none' : 'auto' }}>
          {children}
          {[0,1,2,3].map(corner=><div key={corner} data-highlight-popup-resize={corner} aria-label={`Đổi kích thước popup góc ${corner+1}`}
            style={{position:'absolute',width:16,height:16,zIndex:2,left:corner===0 || corner===3?-7:undefined,right:corner===1 || corner===2?-7:undefined,top:corner<2?-7:undefined,bottom:corner>=2?-7:undefined,pointerEvents:'auto',cursor:corner%2?'nesw-resize':'nwse-resize',touchAction:'none'}}
            onPointerDown={event=>startPopup(event,corner)} onPointerMove={movePopup} onPointerUp={event=>finishPopup(event)} onPointerCancel={event=>finishPopup(event,true)}/>)}
        </div>
      </>}
    </div>, portalTarget
  ) : null;
}
