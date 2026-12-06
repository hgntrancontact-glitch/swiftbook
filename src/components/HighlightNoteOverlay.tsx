import {compactAnnotationPanel,measureAnnotationPanel} from '../utils/annotationPanelSize';
import type {OverlayRect} from '../utils/overlayPlacement';
import {projectHighlightPreview,highlightPopupDropPage,highlightPopupScale,placeReadableHighlightPopup} from '../utils/highlightPopupPlacement';
import {referenceHighlightIcon,referenceHighlightPreviews,screenHighlightPreviews,screenHighlightIcon} from '../utils/highlightPreviewLayout';
import {captureHighlightAttachment,storedHighlightAttachment,fitHighlightAttachment,constrainHighlightChange} from '../utils/highlightPopupInteraction';
import { initialNoteSide, pageNoteGeometry, type PagePoint } from '../utils/pageNoteGeometry';
import { routeAnnotationWheel } from '../utils/annotationWheel';
import { HIGHLIGHT_NOTE_SIZE, HIGHLIGHT_NOTE_ICON_SIZE, highlightViewMetrics,highlightReferenceRect,highlightAnchorRect } from '../utils/annotationUi';
import type {HighlightAnnotation} from '../types';
import React, { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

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
  toolbarOpen?: boolean;
  popupFirst?:boolean;
  onPosition?:(layout:NonNullable<HighlightAnnotation['notePopupLayout']>)=>void;
  layout?: HighlightAnnotation['notePopupLayout'];
  onLayoutChange?:(layout:HighlightAnnotation['notePopupLayout'])=>void;
  children: React.ReactNode;
}


// Page-relative dimensions, calibrated at document zoom 100%.
const ICON_SIZE = HIGHLIGHT_NOTE_ICON_SIZE;
const POPUP_WIDTH = 236;
const POPUP_GAP = 6;
// Full-page coordinates follow scrolling without refitting to the visible slice.
export function HighlightNoteOverlay({ anchorId, bottomAnchorId, side, popupScale=1, onSideChange, scopeId, owner, highlightId, mode, showPopup, onEnter, onLeave, toolbarOpen=false,popupFirst=false,onPosition, layout, onLayoutChange, children }: Props) {
  const [iconSide,setIconSide]=useState(side || 'above');
  // Keep a stable portal host when a popup is dropped onto another page. Moving
  // this host preserves the editor draft while keeping scrolling fully native.
  const [popupHost]=useState(()=>{const e=document.createElement('div');e.className='absolute inset-0 pointer-events-none z-[91000]';return e;});
  useLayoutEffect(()=>()=>popupHost.remove(),[popupHost]);
  const focused=useRef<{x:number;y:number}|null>(null);
  const interactionPending=useRef(false);
  const layoutRef=useRef(layout);
  if(!interactionPending.current)layoutRef.current=layout;
  const interaction=useRef<{pointer:number;corner?:number;x:number;y:number;rect:DOMRect;page:DOMRect;unit:number;moved:boolean;preview?:OverlayRect;reading?:{width:number;height:number}}|null>(null);
  const callbacks=useRef({onPosition,onLayoutChange});callbacks.current={onPosition,onLayoutChange};
  const actualLayout=useRef<HighlightAnnotation['notePopupLayout']>(undefined);
  const readingLayout=useRef<HighlightAnnotation['notePopupLayout']>(undefined);
  const manualPlacement=useRef<{key:string;rect:OverlayRect;icon:OverlayRect}|null>(null);
  const clickTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
  React.useEffect(()=>()=>{if(clickTimer.current)clearTimeout(clickTimer.current);},[]);
  const moveSide=()=>{
    if(anchorId===bottomAnchorId)return;
    const next=directionRef.current==='above'?'below':'above';
    sideRef.current.side=next;placementRef.current=null;directionRef.current=next;
    layoutRef.current=undefined;callbacks.current.onLayoutChange?.(undefined);
    setIconSide(next);onSideChange(next);positionRef.current?.();
  };
  const rootRef = useRef<HTMLDivElement>(null);
  const iconRef = useRef<HTMLButtonElement>(null);
  const badgeRef = useRef<HTMLDivElement>(null);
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
      const {uiZoom,panelScale:contentScale,referenceHeight}=highlightViewMetrics(anchor);
      const slot=portalTarget.getBoundingClientRect();
      const layoutWidth=parseFloat(portalTarget.style.getPropertyValue('--pdf-page-width')) || slot.width;
      const live=slot.width/Math.max(1,layoutWidth);
      const factor=uiZoom/Math.max(.01,live);
      const sized=(pixels:number)=>`${pixels*live}px`;
      const aligned=(point:PagePoint)=>({
        left:`${slot.width*point.x/100+point.dx*live}px`,
        top:`${slot.height*point.y/100+point.dy*live}px`,
      });
      const iconSize=ICON_SIZE*factor;
      if(rootRef.current) rootRef.current.dataset.highlightNoteScale=String(factor*live);
      icon.style.width=icon.style.height=icon.style.minWidth=icon.style.maxWidth=sized(iconSize);
      icon.style.setProperty('--highlight-icon-scale',String(contentScale));
      icon.style.borderWidth='0px';
      icon.style.boxShadow=`0 ${sized(2*factor)} ${sized(4*factor)} rgba(0,0,0,.16)`;
      const badge=badgeRef.current;
      if(badge) {
        badge.style.width=sized(iconSize);badge.style.height=sized(iconSize);
        badge.style.gap='0px';
      }
      const popup=popupRef.current;if(!popup)return;
      if(slot.width<=0 || slot.height<=0)return;
      // Freezing a pinned default preview must not convert its icon anchor to
      // a manual page position. Those coordinate systems scale differently.
      const saved=layoutRef.current;
      // Old builds also saved automatic/transient poses as page layouts. Only
      // explicit move/resize intent may override the normal owner attachment.
      const custom=saved?.userPlaced?saved:undefined;
      const ownerPage=anchor.closest<HTMLElement>('[data-page-container]')!;
      const pages=[...((anchor.closest('[data-workspace-doc]') || scope).querySelectorAll<HTMLElement>('[data-page-container]'))];
      const popupPage=pages.find(el=>custom?.pageNumber!==undefined && Number(el.dataset.pageNumber)===custom.pageNumber) || ownerPage;
      const popupPaper=popupPage.getBoundingClientRect();
      const targetSlot=popupPage.closest<HTMLElement>('[data-pdf-page-slot]') || portalTarget;
      if(popupHost.parentElement!==targetSlot)targetSlot.appendChild(popupHost);
      popupHost.dataset.highlightNoteOpen=String(showPopup);
      const bounds={left:popupPaper.left+4*contentScale,top:popupPaper.top+4*contentScale,width:Math.max(1,popupPaper.width-8*contentScale),height:Math.max(1,popupPaper.height-8*contentScale)};
      const baseUnit=uiZoom*HIGHLIGHT_NOTE_SIZE*popupScale;
      // Fit the UI unit, rather than wrapping the same large text into an ever
      // narrower column at small zooms. The card keeps its layout and its side.
      let unit=highlightPopupScale(baseUnit,180,bounds.width);
      let direction=anchorId===bottomAnchorId?'above':sideRef.current.side || placementRef.current?.direction || directionRef.current;
      if(!placementRef.current) {
        const first=highlightReferenceRect(anchor),last=highlightReferenceRect(bottomAnchor!);
        const referenceUi=highlightViewMetrics(anchor).referenceUiZoom;
        direction=anchorId===bottomAnchorId?'above':sideRef.current.side || initialNoteSide(first.top,last.bottom,4,referenceHeight-4,(ICON_SIZE+POPUP_GAP+80*HIGHLIGHT_NOTE_SIZE*popupScale)*referenceUi);
        placementRef.current={direction};
        if(!sideRef.current.side || (anchorId===bottomAnchorId && sideRef.current.side!=='above'))sideRef.current.onSideChange(direction);
      }
      if(directionRef.current!==direction)setIconSide(direction);
      directionRef.current=direction;
      unit=interaction.current?.unit || highlightPopupScale(baseUnit,180,bounds.width);
      const end=direction==='above'?anchor:bottomAnchor!;
      popup.dataset.popupOwnerAnchor=anchorId;popup.dataset.popupManual=String(!!custom);
      const geometry=pageNoteGeometry({x:parseFloat(end.style.left)||0,y:parseFloat(end.style.top)||0,
        width:parseFloat(end.style.width)||0,height:parseFloat(end.style.height)||0,rise:Number(end.dataset.highlightRise || 0)},factor,direction==='above',0,0);
      if(badge){Object.assign(badge.style,aligned(geometry.icon));badge.style.visibility='visible';}
      icon.style.visibility='visible';icon.dataset.popupDirection=direction;
      const iconX=slot.left+slot.width*geometry.icon.x/100+geometry.icon.dx*live;
      const iconY=slot.top+slot.height*geometry.icon.y/100+geometry.icon.dy*live;
      const iconBounds={left:iconX,top:iconY,width:iconSize*live,height:iconSize*live};
      icon.style.visibility='visible';if(badge)badge.style.visibility='visible';
      if(!showPopup && !interaction.current){popup.style.visibility='hidden';if(bridgeRef.current)bridgeRef.current.style.visibility='hidden';return;}
      const card=popup.firstElementChild as HTMLElement|null,inner=card?.firstElementChild as HTMLElement|null;
      popup.dataset.popupUnit=String(unit);popup.dataset.popupBaseUnit=String(baseUnit);
      popup.dataset.popupCompact=String((custom?.width || POPUP_WIDTH)<200);
      popup.style.borderRadius=`${12*unit}px`;popup.style.overflow='visible';
      popup.style.setProperty('--highlight-frame-scale',String(contentScale));
      if(card){
        card.style.zoom=String(contentScale);card.style.maxWidth='none';
        card.style.setProperty('--highlight-ui-scale',String(unit/contentScale));
        card.style.setProperty('--panel-ui-scale',String(unit/contentScale));
      }
      let cardWidth=Math.min(bounds.width,(custom?.width || POPUP_WIDTH)*unit);
      const body=popup.querySelector<HTMLElement>('[data-highlight-note-body]');
      let chrome=48*unit;
      const measure=(width:number)=>{
        popup.dataset.popupCompact=String(width/unit<200);popup.dataset.scrollable='true';
        popup.style.width=`${width}px`;popup.style.height='';popup.style.maxHeight='none';
        if(card){card.style.width=`${width/contentScale}px`;card.style.height='';card.style.maxHeight='none';}
        if(inner){inner.style.height='';inner.style.maxHeight='none';}
        const editor=popup.querySelector<HTMLTextAreaElement>('textarea');
        if(editor){editor.style.height='0px';editor.style.height=`${Math.max(80,editor.scrollHeight)}px`;}
        const measured=measureAnnotationPanel(card || popup,body,contentScale);
        chrome=measured.chrome || chrome;
        return {height:measured.height || 112*unit,minimumHeight:Math.min(bounds.height,chrome+Math.min(measured.content || 36*unit,36*unit))};
      };
      const editing=!!popup.querySelector('[data-note-editing]'),expanded=!!popup.querySelector('[data-note-expanded]');
      if(expanded && !focused.current){
        const r=popup.getBoundingClientRect();focused.current={x:(r.left-popupPaper.left)/popupPaper.width,y:(r.top-popupPaper.top)/popupPaper.height};
      }
      if(!expanded)focused.current=null;
      popup.dataset.popupTransient=String(expanded);popupHost.style.zIndex=expanded?'93000':'91000';
      popup.dataset.popupSide=direction;
      const toolbar=document.querySelector<HTMLElement>(`[data-highlight-toolbar="${CSS.escape(highlightId)}"]`);
      const toolbarRect=toolbarOpen && toolbar?toolbar.getBoundingClientRect():null;
      const manual=!!custom,dragging=!!interaction.current;
      let attachment=custom?storedHighlightAttachment(custom,popupScale):null;
      if(custom && !custom.attachment && custom.allowHighlightOverlap!==true && popupPage===ownerPage){
        // Older resize-only saves contain the position chosen after mouse-up,
        // including the unwanted jump. Recover the owner dock, not that pose.
        const reading=referenceHighlightPreviews(ownerPage),plan=reading.plans.find(p=>p.id===highlightId);
        if(plan)attachment=captureHighlightAttachment(reading.rects.get(highlightId)!,plan.icon,plan.unit);
      }
      let placed:OverlayRect;
      if(expanded && !dragging){
        const width=Math.min((editing?420:320)*unit,bounds.width),measured=measure(width),point=focused.current!;
        const minimum=Math.min(bounds.height,Math.max(measured.minimumHeight,editing?140*unit:measured.height));
        const top=Math.max(bounds.top,Math.min(bounds.top+bounds.height-minimum,popupPaper.top+point.y*popupPaper.height));
        placed={left:Math.max(bounds.left,Math.min(bounds.left+bounds.width-width,popupPaper.left+point.x*popupPaper.width)),top,width,height:Math.min(measured.height,360*unit,bounds.top+bounds.height-top)};
      }else if(dragging){
        placed=interaction.current!.preview || interaction.current!.rect;
      }else if(manual && popupPage===ownerPage && attachment){
        const at=attachment;
        const obstacles:OverlayRect[]=[...ownerPage.querySelectorAll<HTMLElement>('[data-highlight-height]')].filter(()=>!custom.allowHighlightOverlap).map(highlightAnchorRect);
        for(const frame of targetSlot.querySelectorAll<HTMLElement>('[data-highlight-note-popup-frame]')){
          const a=document.getElementById(frame.dataset.popupTopAnchor || ''),b=document.getElementById(frame.dataset.popupBottomAnchor || '') || a;
          if(a && b && a.closest('[data-page-container]')===ownerPage)obstacles.push(screenHighlightIcon(a,b,frame.dataset.popupSide==='below'?'below':'above'));
        }
        for(const [id,rect] of screenHighlightPreviews(ownerPage)){
          const peer=document.querySelector<HTMLElement>(`[data-highlight-note-popup-frame="${CSS.escape(id)}"]`);
          if(id!==highlightId && peer?.dataset.highlightNoteOpen==='true' && peer.dataset.popupTransient!=='true')obstacles.push(peer.dataset.popupManual==='true'?peer.getBoundingClientRect():rect);
        }
        const size={width:custom.width*unit,height:custom.height*unit};
        const maxLines=highlightViewMetrics(anchor).portrait?5:7;
        const minimum=compactAnnotationPanel(popup,size.width/contentScale,unit/contentScale,undefined,bounds.height/contentScale,maxLines);
        size.height=Math.min(size.height,minimum.height*contentScale);
        placed=fitHighlightAttachment(at,iconBounds,size,unit,bounds,obstacles,{width:Math.min(size.width,100*unit),height:Math.min(size.height,minimum.minimumHeight*contentScale)},
          width=>compactAnnotationPanel(popup,width/contentScale,unit/contentScale,undefined,bounds.height/contentScale,maxLines).minimumHeight*contentScale);
      }else if(manual){
        const metrics=highlightViewMetrics(popupPage),scale=metrics.viewScale;
        const referenceBounds={left:4,top:4,width:metrics.referenceWidth-8,height:metrics.referenceHeight-8};
        const u=highlightPopupScale(metrics.referenceUiZoom*HIGHLIGHT_NOTE_SIZE*popupScale,180,referenceBounds.width);
        const reading=referenceHighlightPreviews(popupPage);
        const key=JSON.stringify([custom,metrics.referenceWidth,metrics.referenceHeight,popupScale,reading.obstacles,[...reading.rects]]);
        if(manualPlacement.current?.key!==key){
          const toReference=(r:OverlayRect)=>({left:(r.left-popupPaper.left)/scale,top:(r.top-popupPaper.top)/scale,width:r.width/scale,height:r.height/scale});
          const icon=popupPage===ownerPage?referenceHighlightIcon(anchor,bottomAnchor!,direction).icon:toReference(iconBounds);
          const measured=compactAnnotationPanel(popup,Math.min((custom.width || POPUP_WIDTH)*u,referenceBounds.width),u,(custom.height || 112)*u,referenceBounds.height);
          const obstacles:OverlayRect[]=[...popupPage.querySelectorAll<HTMLElement>('[data-highlight-height]')].filter(()=>!custom.allowHighlightOverlap).map(highlightReferenceRect);
          for(const peer of document.querySelectorAll<HTMLElement>('[data-highlight-note-popup-frame]')){
            const a=document.getElementById(peer.dataset.popupTopAnchor || ''),b=document.getElementById(peer.dataset.popupBottomAnchor || '') || a;
            if(a && b && a.closest('[data-page-container]')===popupPage)obstacles.push(referenceHighlightIcon(a,b,peer.dataset.popupSide==='below'?'below':'above').icon);
            if(peer===popup || !a || a.closest('[data-page-container]')!==popupPage)continue;
            const reserved=reading.rects.get(peer.dataset.highlightNotePopupFrame!);
            if(reserved)obstacles.push(reserved);
            if(peer.dataset.popupManual==='true' && peer.dataset.highlightNoteOpen==='true')obstacles.push(toReference(peer.getBoundingClientRect()));
          }
          // x/y were captured from the displayed top-left at the drop zoom.
          // Recover its alignment within the available page space; otherwise
          // projecting a smaller high-zoom UI shifts it again on mouse-up.
          const savedPageWidth=custom.pageWidth || metrics.referenceWidth/(metrics.referenceUiZoom*HIGHLIGHT_NOTE_SIZE);
          const ax=Math.max(0,Math.min(1,custom.x/100/Math.max(.001,1-custom.width*popupScale/savedPageWidth)));
          const ay=Math.max(0,Math.min(1,custom.y/100/Math.max(.001,1-custom.height*popupScale/savedPageWidth*metrics.referenceWidth/metrics.referenceHeight)));
          const preferred={left:ax*(metrics.referenceWidth-measured.width),top:ay*(metrics.referenceHeight-measured.height)};
          const rect=placeReadableHighlightPopup(icon,[measured],referenceBounds,obstacles,direction,u,preferred,measured.minimumHeight);
          manualPlacement.current={key,rect,icon:{left:rect.left+ax*rect.width,top:rect.top+ay*rect.height,width:0,height:0}};
        }
        placed=projectHighlightPreview(manualPlacement.current.rect,manualPlacement.current.icon,popupPaper,scale,metrics.panelScale);
      }else{
        placed=screenHighlightPreviews(ownerPage).get(highlightId)!;
      }
      let height=placed.height;
      const docked=!custom && !!toolbarRect;
      popup.dataset.popupDocked=String(docked || !!custom?.automatic);
      popup.dataset.popupPage=popupPage.dataset.pageNumber || '';
      const basis=custom?.uiWidth || POPUP_WIDTH;
      popup.dataset.popupBasisWidth=String(basis);
      const placedLayout={x:(placed.left-popupPaper.left)/popupPaper.width*100,y:(placed.top-popupPaper.top)/popupPaper.height*100,
        pageNumber:Number(popupPage.dataset.pageNumber || ownerPage.dataset.pageNumber || 1),pageWidth:popupPaper.width/unit*popupScale,anchorMode:(!custom && !docked?'icon':'page') as 'icon'|'page',width:placed.width/unit,height:placed.height/unit,
        anchorX:(placed.left-iconX)/unit,anchorY:(placed.top-iconY)/unit,automatic:manual?false:docked || custom?.automatic || false,uiScale:unit/baseUnit,uiWidth:basis,userPlaced:manual,allowHighlightOverlap:custom?.allowHighlightOverlap,attachment:custom?.attachment};
      actualLayout.current=placedLayout;
      if(!expanded && !dragging){readingLayout.current=placedLayout;callbacks.current.onPosition?.(placedLayout);}
      geometry.popup={x:0,y:0,dx:(placed.left-slot.left)/live,dy:(placed.top-slot.top)/live};
      height=placed.height/live;cardWidth=placed.width/live;
      popup.dataset.popupCompact=String(placed.width/unit<200);
      // The portal is outside the transformed PDF layer: these already are
      // screen pixels. A divide/multiply by live zoom also changes the last
      // fractional pixel when the gesture is committed.
      popup.style.width=`${placed.width}px`;popup.style.height=`${placed.height}px`;popup.style.maxHeight=`${placed.height}px`;
      popup.style.setProperty('--highlight-popup-height',`${placed.height/contentScale}px`);
      if(card){card.style.width=`${placed.width/contentScale}px`;card.style.height=`${placed.height/contentScale}px`;card.style.maxHeight=`${placed.height/contentScale}px`;card.style.overflow='hidden';}
      if(inner){inner.style.height='100%';inner.style.maxHeight='100%';inner.style.overflow='hidden';}
      const popupSlot=targetSlot.getBoundingClientRect();
      const px=placed.left,py=placed.top;
      popup.style.left=`${(dragging?px:Math.max(bounds.left,Math.min(bounds.left+bounds.width-placed.width,px)))-popupSlot.left}px`;
      popup.style.top=`${(dragging?py:Math.max(bounds.top,Math.min(bounds.top+bounds.height-placed.height,py)))-popupSlot.top}px`;
      popup.style.visibility=showPopup?'visible':'hidden';popup.dataset.popupDirection=direction;
      popup.dataset.scrollable=String(!!body && body.scrollHeight>body.clientHeight+1);
      // Publish changed geometry for dependent toolbars and pointer bridges.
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
        bridge.style.left=`${bridgeLeft-slot.left}px`;bridge.style.top=`${bridgeTop-slot.top}px`;
        bridge.style.width=sized(bridgeWidth/live);bridge.style.height=sized(bridgeHeight/live);
        bridge.style.clipPath=`polygon(${points.map(p=>`${(p[0]-bridgeLeft)/bridgeWidth*100}% ${(p[1]-bridgeTop)/bridgeHeight*100}%`).join(',')})`;
        bridge.style.visibility=showPopup && popupPage===ownerPage && icon.style.visibility==='visible'?'visible':'hidden';
      }
    };
    positionRef.current = position;
    // Keep wheel/pinch routing identical while hovering the note body.
    const viewport = anchor.closest<HTMLElement>('.pdf-viewport-container');
    const wheel = (event: WheelEvent) => {
      if (viewport) routeAnnotationWheel(event, viewport, popupRef.current,!!popupRef.current?.contains(event.target as Node));
    };
    viewport?.addEventListener('pdf-zoom-end', position);
    viewport?.addEventListener('pdf-zoom-frame', position);
    const pan=()=>{if(viewport?.dataset.zoomGesture!=='true') position();};
    viewport?.addEventListener('pdf-viewport-pan', pan);
    const root = rootRef.current;
    root?.addEventListener('wheel', wheel, { passive: false });popupHost.addEventListener('wheel',wheel,{passive:false});
    const schedule=()=> {if(!frame) frame=requestAnimationFrame(()=>{frame=0;position();});};
    popupRef.current?.addEventListener('input',schedule);

    const body=popupRef.current?.querySelector('[data-highlight-note-body]');
    const resize = new ResizeObserver(schedule);
    resize.observe(portalTarget);
    if(body) resize.observe(body);
    const mutation = new MutationObserver(schedule);
    const wrapper = anchor.closest('[data-scale]');
    if (wrapper) mutation.observe(wrapper, { attributes: true, attributeFilter: ['data-user-zoom'] });

    mutation.observe(anchor, { attributes: true, attributeFilter: ['style'] });
    if(bottomAnchor!==anchor) mutation.observe(bottomAnchor!, { attributes: true, attributeFilter: ['style'] });
    if (popupRef.current) mutation.observe(popupRef.current, { childList: true, characterData: true, subtree: true,attributes:true,attributeFilter:['data-note-editing','data-note-expanded'] });
    const toolbarPositioned=(event:Event)=>{if((event as CustomEvent).detail?.highlightId===highlightId && !interaction.current)schedule();};
    const peerPositioned=(event:Event)=>{const other=(event as CustomEvent).detail?.highlightId;if(!other || other===highlightId)return;
      const peer=document.querySelector<HTMLElement>(`[data-highlight-note-popup-frame="${CSS.escape(other)}"]`);
      if(peer && !interaction.current)schedule();
    };
    const reset=(event:Event)=>{if((event as CustomEvent).detail?.highlightId!==highlightId)return;
      layoutRef.current=undefined;popupRef.current!.dataset.popupDocked='false';
      callbacks.current.onLayoutChange?.(undefined);position();
    };
    window.addEventListener('annotation-toolbar-positioned',toolbarPositioned);window.addEventListener('highlight-popup-positioned',peerPositioned);
    window.addEventListener('highlight-popup-reset',reset);
    window.addEventListener('resize', schedule);
    position();
    return () => {
      positionRef.current = null;
      viewport?.removeEventListener('pdf-zoom-end', position);
      viewport?.removeEventListener('pdf-zoom-frame', position);
      viewport?.removeEventListener('pdf-viewport-pan', pan);
      viewport?.removeEventListener('scroll',schedule);
      root?.removeEventListener('wheel', wheel);popupHost.removeEventListener('wheel',wheel);
      cancelAnimationFrame(frame);
      resize.disconnect();
      mutation.disconnect();
      popupRef.current?.removeEventListener('input',schedule);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('annotation-toolbar-positioned',toolbarPositioned);window.removeEventListener('highlight-popup-positioned',peerPositioned);window.removeEventListener('highlight-popup-reset',reset);
    };
  }, [anchorId, bottomAnchorId, scopeId, mode, showPopup,portalTarget,popupScale,layout,toolbarOpen,popupFirst]);

  // React commits the final page dimensions before paint. Rebase HTML zoom in
  // that same commit rather than leaving one frame with the old live ratio.
  useLayoutEffect(() => { positionRef.current?.(); });

  const startPopup=(event:React.PointerEvent,corner?:number)=>{
    if(event.button!==0 || !popupRef.current)return;
    const target=event.target as Element;
    if(corner===undefined && (!target.closest('[data-highlight-note-header]') || target.closest('button,input,textarea,a')))return;
    const ownerPage=portalTarget?.querySelector<HTMLElement>('[data-page-container]');
    const pages=[...(ownerPage?.closest('[data-workspace-doc]') || document).querySelectorAll<HTMLElement>('[data-page-container]')];
    const page=(pages.find(el=>Number(el.dataset.pageNumber)===layoutRef.current?.pageNumber) || ownerPage)?.getBoundingClientRect();if(!page)return;
    event.preventDefault();event.stopPropagation();
    interactionPending.current=true;
    const reading=popupRef.current.querySelector('[data-note-expanded]') && readingLayout.current?{width:readingLayout.current.width,height:readingLayout.current.height}:undefined;
    interaction.current={pointer:event.pointerId,corner,x:event.clientX,y:event.clientY,rect:popupRef.current.getBoundingClientRect(),page,unit:Number(popupRef.current.dataset.popupUnit || 1),moved:false,reading};
    rootRef.current?.setAttribute('data-highlight-note-interacting','true');
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const movePopup=(event:React.PointerEvent)=>{
    const own=interaction.current;if(!own || own.pointer!==event.pointerId)return;
    event.preventDefault();event.stopPropagation();
    const {rect:r,page,corner,unit}=own,dx=event.clientX-own.x,dy=event.clientY-own.y;
    if(!own.moved && Math.hypot(dx,dy)<3)return;
    own.moved=true;
    let left=r.left,top=r.top,right=r.right,bottom=r.bottom;
    if(corner===undefined){left+=dx;right+=dx;top+=dy;bottom+=dy;}
    else {if(corner===0 || corner===3)left=Math.min(right-100*unit,left+dx);else right=Math.max(left+100*unit,right+dx);
      if(corner<2)top=Math.min(bottom-88*unit,top+dy);else bottom=Math.max(top+88*unit,bottom+dy);}
    const expanded=!!popupRef.current!.querySelector('[data-note-expanded]');
    const pageElement=portalTarget?.querySelector<HTMLElement>('[data-page-container]');
    const slot=pageElement?.closest<HTMLElement>('[data-pdf-page-slot]');
    const scale=pageElement?highlightViewMetrics(pageElement).panelScale:1;
    if(corner!==undefined){
      const portrait=pageElement?highlightViewMetrics(pageElement).portrait:true;
      const measured=compactAnnotationPanel(popupRef.current!, (right-left)/scale,unit/scale,expanded?(bottom-top)/scale:undefined,page.height/scale,portrait?5:7);
      const minimum=measured.minimumHeight*scale;
      if(bottom-top<minimum){if(corner<2)top=bottom-minimum;else bottom=top+minimum;}
      if(!expanded && bottom-top>measured.height*scale){if(corner<2)top=bottom-measured.height*scale;else bottom=top+measured.height*scale;}
    }
    const allowInk=corner===undefined || layoutRef.current?.allowHighlightOverlap===true;
    const obstacles:OverlayRect[]=[];
    if(!expanded && slot){
      for(const node of slot.querySelectorAll<HTMLElement>('[data-highlight-height],[data-highlight-note-icon],[data-highlight-note-popup-frame],[data-highlight-toolbar]')){
        if(node===popupRef.current || (allowInk && node.hasAttribute('data-highlight-height')) || node.dataset.popupTransient==='true')continue;
        if(node.hasAttribute('data-highlight-note-popup-frame') && node.dataset.highlightNoteOpen!=='true')continue;
        obstacles.push(node.hasAttribute('data-highlight-height')?highlightAnchorRect(node):node.getBoundingClientRect());
      }
    }
    const margin=4*scale,bounds={left:page.left+margin,top:page.top+margin,width:page.width-2*margin,height:page.height-2*margin};
    const requested={left,top,width:right-left,height:bottom-top};
    const clearance=.5*scale;
    const placed=constrainHighlightChange(r,requested,bounds,obstacles.map(o=>{
      const padded={left:o.left-clearance,top:o.top-clearance,width:o.width+2*clearance,height:o.height+2*clearance};
      // An already tight legal slot must still respect the real obstacle.
      const overlap=r.left<padded.left+padded.width && r.left+r.width>padded.left && r.top<padded.top+padded.height && r.top+r.height>padded.top;
      return overlap?o:padded;
    }));
    own.preview=placed;
    const {width,height}=placed;left=placed.left;top=placed.top;
    const icon=iconRef.current!.getBoundingClientRect();
    const next={pageNumber:actualLayout.current?.pageNumber,pageWidth:page.width/unit*popupScale,anchorMode:'icon' as const,x:(left-page.left)/page.width*100,y:(top-page.top)/page.height*100,width:width/unit,height:height/unit,anchorX:(left-icon.left)/unit,anchorY:(top-icon.top)/unit,uiScale:unit/Number(popupRef.current!.dataset.popupBaseUnit || unit),uiWidth:Number(popupRef.current!.dataset.popupBasisWidth || width/unit),userPlaced:true,allowHighlightOverlap:allowInk,attachment:captureHighlightAttachment(placed,icon,unit)};
    layoutRef.current=next;positionRef.current?.();

  };
  const finishPopup=(event:React.PointerEvent,cancel=false)=>{
    if(interaction.current?.pointer!==event.pointerId)return;
    const reading=interaction.current.reading,corner=interaction.current.corner;
    if(!cancel)movePopup(event);
    const moved=interaction.current.moved;
    interaction.current=null;interactionPending.current=false;rootRef.current?.removeAttribute('data-highlight-note-interacting');
    if(!cancel && moved){
      const owner=portalTarget?.querySelector<HTMLElement>('[data-page-container]');
      const pageElements=[...(owner?.closest('[data-workspace-doc]') || document).querySelectorAll<HTMLElement>('[data-page-container]')];
      const pages=pageElements.map(el=>{const r=el.getBoundingClientRect();return {left:r.left,top:r.top,width:r.width,height:r.height,pageNumber:Number(el.dataset.pageNumber || 1)};});
      const current=pages.find(p=>p.pageNumber===layoutRef.current?.pageNumber) || pages.find(p=>p.pageNumber===Number(owner?.dataset.pageNumber || 1));
      const rect=popupRef.current!.getBoundingClientRect();
      if(current && layoutRef.current){const page=corner===undefined?highlightPopupDropPage(rect,current,pages):current;
        layoutRef.current={...layoutRef.current,pageNumber:page.pageNumber,x:(rect.left-page.left)/page.width*100,y:(rect.top-page.top)/page.height*100};
      }
      if(focused.current && layoutRef.current)focused.current={x:layoutRef.current.x/100,y:layoutRef.current.y/100};
      if(reading && layoutRef.current){
        layoutRef.current={...layoutRef.current,...reading,attachment:captureHighlightAttachment({left:rect.left,top:rect.top,width:reading.width*Number(popupRef.current!.dataset.popupUnit),height:reading.height*Number(popupRef.current!.dataset.popupUnit)},iconRef.current!.getBoundingClientRect(),Number(popupRef.current!.dataset.popupUnit))};
      }
      positionRef.current?.();if(actualLayout.current){const saved={...actualLayout.current,...reading,attachment:layoutRef.current?.attachment};layoutRef.current=saved;onLayoutChange?.(saved);}
    }
    if(cancel){layoutRef.current=layout;positionRef.current?.();}
    event.stopPropagation();
    if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);
  };
  return portalTarget ? createPortal(
    <div ref={rootRef} data-highlight-note-overlay={highlightId} data-highlight-note-owner={owner} data-highlight-note-open={showPopup} className="absolute inset-0 pointer-events-none z-[91000]" onMouseLeave={event => {
      if (event.relatedTarget instanceof Node && rootRef.current?.contains(event.relatedTarget)) return;
      if(event.relatedTarget instanceof Element && event.relatedTarget.closest(`[data-highlight-toolbar="${CSS.escape(highlightId)}"]`))return;
      if(event.relatedTarget instanceof Element && event.relatedTarget.closest('.sticky-note-paper'))return;
      const popup=popupRef.current?.getBoundingClientRect();
      if(showPopup && popup && event.clientX>=popup.left-12 && event.clientX<=popup.right+12 && event.clientY>=popup.top-12 && event.clientY<=popup.bottom+12)return;
      if(interaction.current)return;
      onLeave();
    }}>
      <div ref={badgeRef} data-highlight-note-badge={highlightId}
        className="absolute flex items-center pointer-events-auto z-[90000]"
        style={{visibility:'hidden',width:ICON_SIZE,height:ICON_SIZE}}>
      <button ref={iconRef} type="button" data-highlight-note-icon={highlightId}
        className="relative block shrink-0 text-neutral-950 rounded-full cursor-pointer"
        style={{visibility: 'hidden', boxSizing:'border-box', flexShrink: 0, transform: 'none', zoom: 1,padding:0,border:0,background:'transparent',lineHeight:0 }} title="Xem/Sửa ghi chú"
        onMouseEnter={onEnter}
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
        <svg data-highlight-note-symbol viewBox="0 0 24 24" preserveAspectRatio="xMidYMid meet" aria-hidden="true" style={{position:'absolute',inset:0,width:'100%',height:'100%',display:'block',overflow:'visible'}}>
          <circle className="highlight-note-disc" cx="12" cy="12" r="11" fill="#f5c41a" stroke="white" strokeWidth="2"/>
          <path className="highlight-note-direction" d={iconSide==='above'?'M8 10l4 4 4-4':'M8 14l4-4 4 4'} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
          <path className="highlight-note-glyph" d="M8 6h8a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-6l-4 1V8a2 2 0 0 1 2-2Z" fill="currentColor"/>
        </svg>
      </button>
      </div>
      {<>
        <div ref={bridgeRef} className="absolute z-[89999]" style={{ visibility: 'hidden', pointerEvents: 'none' }} />
        {createPortal(<div ref={popupRef} data-popup-top-anchor={anchorId} data-popup-bottom-anchor={bottomAnchorId} data-popup-side={iconSide} data-popup-scale={popupScale} data-popup-manual={layout?.userPlaced===true} data-highlight-note-popup-frame={highlightId} data-highlight-note-overlay={highlightId} data-highlight-note-owner={owner} data-highlight-note-open={showPopup} onMouseEnter={onEnter} onMouseLeave={onLeave} onMouseDown={event=>event.stopPropagation()} onClick={event=>event.stopPropagation()} onDoubleClick={event=>event.stopPropagation()} onPointerDown={event=>startPopup(event)} onPointerMove={movePopup} onPointerUp={event=>finishPopup(event)} onPointerCancel={event=>finishPopup(event,true)} className="absolute rounded-xl z-[90001]" style={{ left: 0, top: 0, visibility: 'hidden', pointerEvents: mode === 'transparent' ? 'none' : 'auto' }}>
          {children}
          {[0,1,2,3].map(corner=><div key={corner} data-highlight-popup-resize={corner} aria-label={`Đổi kích thước popup góc ${corner+1}`}
            style={{position:'absolute',width:'calc(16px * var(--highlight-frame-scale,1))',height:'calc(16px * var(--highlight-frame-scale,1))',zIndex:2,left:corner===0 || corner===3?'calc(-7px * var(--highlight-frame-scale,1))':undefined,right:corner===1 || corner===2?'calc(-7px * var(--highlight-frame-scale,1))':undefined,top:corner<2?'calc(-7px * var(--highlight-frame-scale,1))':undefined,bottom:corner>=2?'calc(-7px * var(--highlight-frame-scale,1))':undefined,pointerEvents:'auto',cursor:corner%2?'nesw-resize':'nwse-resize',touchAction:'none'}}
            onPointerDown={event=>startPopup(event,corner)} onPointerMove={movePopup} onPointerUp={event=>finishPopup(event)} onPointerCancel={event=>finishPopup(event,true)}/>)}
        </div>,popupHost)}
      </>}
    </div>, portalTarget
  ) : null;
}
