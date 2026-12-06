import {CanvasSelectIntent,supportsSelectIntent} from '../utils/canvasSelectIntent';
import {beginAnnotationInteraction,clearAnnotationInteraction,refreshAnnotationInteraction} from '../utils/annotationInteraction';
import React,{useEffect,useLayoutEffect,useRef,useCallback} from 'react';
import {createPortal} from 'react-dom';
import {Copy,Trash2} from 'lucide-react';
import type {ActiveTool,HistorySnapshot,WorkspaceDoc,DrawingStroke} from '../types';
import {moveAnnotationsAcrossPages} from '../utils/annotationMovement';
import {hasStrokeEndpoints,hasStrokeFrame} from '../utils/strokeEndpoints';
import {useQuickShapes} from '../contexts/QuickShapesContext';
import {annotationEntries,annotationSnapshot,editAnnotations,transformAnnotations,type PageBounds,type SelectionBounds,type GroupTransform} from '../utils/annotationSelection';
import {AnnotationToolbar} from './AnnotationToolbar';
import {BoxToolbarControls} from './BoxToolbarControls';
import {annotationInkElements,annotationInkBounds,annotationViewLimits,clipAnnotationFrame,annotationIntersectsRegion} from '../utils/annotationBounds';

type Props={docs:WorkspaceDoc[];activeId:string;activeTool:ActiveTool;disabled:boolean;
  onActiveToolChange?:(tool:ActiveTool)=>void;
  onSelect:(docId:string,id:string,shift:boolean)=>void;
  onApply:(docId:string,snapshot:HistorySnapshot,ids:string[],historyBase?:HistorySnapshot)=>void;
  renderTextToolbar?:(copy:()=>void)=>React.ReactNode};
type Drag={docId:string;pointer:number;x:number;y:number;lastX:number;lastY:number;ids:string[];base:HistorySnapshot;
  pages:PageBounds;measured:Record<string,SelectionBounds>;bounds:SelectionBounds;clones?:Record<string,string>;corner?:number;moved:boolean};
const editable=(target:Element|null)=>!!target?.closest('input,textarea,select,[contenteditable="true"]');
const surface=(target:Element|null)=>target?.closest('[data-annotation-id], [data-annotation-move-id]');
const ui=(target:Element|null)=>target?.closest('[data-highlight-note-overlay],[data-quick-shape-ui],[data-note-size-controls],.annotation-group-ui,.ft-toolbar,.unified-group-toolbar,.floating-submenu,.box-floating-toolbar,.highlight-popup-toolbar,.highlight-note-preview,.sticky-note-paper button,.sticky-note-paper [data-note-size-controls],#bottom-toolbar-dock');

export function AnnotationSelectionController(props:Props) {
  const ctx=useQuickShapes()!;
  const latest=useRef({...props,ctx});latest.current={...props,ctx};
  useEffect(()=>{
    const intent=new CanvasSelectIntent();let pending:ReturnType<typeof setTimeout>|undefined,sequenceTool:ActiveTool|undefined;
    let createdBefore:{text:number;notes:number}|null=null;
    const down=(e:PointerEvent)=>{
      const p=latest.current,target=e.target instanceof Element?e.target:null;
      const workspace=target?.closest<HTMLElement>('[data-workspace-doc]');
      if(p.disabled || !supportsSelectIntent(p.activeTool) || e.button!==0 || e.shiftKey || e.metaKey || e.ctrlKey || e.altKey ||
        !target?.closest('[data-page-container]') || workspace?.dataset.workspaceDoc!==p.activeId || editable(target) || ui(target) ||
        target.closest('button,a,[data-annotation-handle],.sticky-note-paper,.free-text-item-container')) {intent.reset();return;}
      if(sequenceTool!==p.activeTool){intent.reset();sequenceTool=p.activeTool;}
      const doc=p.docs.find(d=>d.id===p.activeId);
      createdBefore=doc && (p.activeTool==='text' || p.activeTool==='sticky')?{text:doc.freeTexts.length,notes:doc.textNotes.length}:null;
      intent.start(e.clientX,e.clientY,Date.now(),e.pointerId);
    };
    const move=(e:PointerEvent)=>intent.move(e.clientX,e.clientY,e.pointerId);
    const up=(e:PointerEvent)=>{
      const {activeTool,activeId}=latest.current,before=createdBefore;
      const switchTool=intent.finish(e.clientX,e.clientY,Date.now(),e.pointerId);
      if(!switchTool && !before)return;
      // Finish after creation handlers: Text/Note taps that created real objects
      // are not empty taps. Drawing dots remain intact when the tool changes.
      pending=setTimeout(()=>{
        const p=latest.current,doc=p.docs.find(d=>d.id===activeId);
        if(p.disabled || p.activeTool!==activeTool || p.activeId!==activeId || (before && doc && (doc.freeTexts.length>before.text || doc.textNotes.length>before.notes))){intent.reset();return;}
        if(switchTool)p.onActiveToolChange?.('select');
      },0);
    };
    const cancel=()=>intent.reset();
    window.addEventListener('pointerdown',down,true);window.addEventListener('pointermove',move,true);window.addEventListener('pointerup',up,true);window.addEventListener('pointercancel',cancel,true);
    return()=>{clearTimeout(pending);window.removeEventListener('pointerdown',down,true);window.removeEventListener('pointermove',move,true);window.removeEventListener('pointerup',up,true);window.removeEventListener('pointercancel',cancel,true);};
  },[]);
  const drag=useRef<Drag|null>(null),frame=useRef(0),blockedClick=useRef(false);
  const groupFrame=useRef<HTMLDivElement>(null);
  const elevation=useRef<{ids:string[];marked:Set<Element>;order:Map<Element,{parent:Node;next:ChildNode|null}>}>({ids:[],marked:new Set(),order:new Map()});
  const restoreElevation=()=>{
    const state=elevation.current;
    for(const element of state.marked)element.removeAttribute('data-annotation-operating');
    for(const [element,old] of [...state.order].reverse())if(element.isConnected && element.parentNode===old.parent)old.parent.insertBefore(element,old.next?.parentNode===old.parent?old.next:null);
    state.ids=[];state.marked.clear();state.order.clear();
  };
  const elevate=()=>{
    const state=elevation.current;
    for(const id of state.ids)for(const element of elements(id)){
      if(element instanceof element.ownerDocument.defaultView!.SVGElement && element.parentNode){
        if(!state.order.has(element))state.order.set(element,{parent:element.parentNode,next:element.nextSibling});
        if(element!==element.parentNode.lastChild)element.parentNode.appendChild(element);
      }
      let ancestor:Element|null=element;
      while(ancestor && !ancestor.classList.contains('pdf-viewport-container')){
        if(!ancestor.hasAttribute('data-page-container')){ancestor.setAttribute('data-annotation-operating','true');state.marked.add(ancestor);}
        if(ancestor.hasAttribute('data-pdf-page-slot'))break;ancestor=ancestor.parentElement;
      }
    }
  };
  const members=useRef<HTMLDivElement>(null);
  const copyToolbar=useRef<HTMLDivElement>(null);
  const marquee=useRef<{docId:string;pointer:number;x:number;y:number;matched:boolean;ids:string[]}|null>(null);
  const suppressMouseUp=useRef(false);
  const previousTool=useRef<{tool:ActiveTool;docId:string}|null>(null);
  const active=props.docs.find(doc=>doc.id===props.activeId);
  useLayoutEffect(()=>{
    const previous=previousTool.current;
    if(!previous)return;
    if(props.activeTool!=='select') {previousTool.current=null;return;}
    if(props.disabled || previous.docId!==active?.id || !active.selectedIds.length) {
      previousTool.current=null;
      props.onActiveToolChange?.(previous.tool);
    }
  },[props.activeTool,props.disabled,active?.id,active?.selectedIds]);
  const snapshot=(doc:WorkspaceDoc)=>({...annotationSnapshot(doc),freeTexts:doc.freeTexts.map(text=>{
    const editor=document.getElementById(`editable-${text.id}`);
    return editor?.getAttribute('contenteditable')==='true'?{...text,text:editor.innerHTML}:text;
  }),drawings:[...doc.drawings,...latest.current.ctx.temporary.filter(s=>s.fileId===doc.fileId),...latest.current.ctx.previewShapes.filter(s=>s.fileId===doc.fileId)]});
  const elements=(id:string)=>Array.from(document.querySelectorAll<HTMLElement>(`[data-annotation-id="${CSS.escape(id)}"]`));
  const measure=(ids:string[])=>annotationInkBounds(ids.flatMap(elements));
  const copy=useCallback(()=>{
    const active=latest.current.docs.find(d=>d.id===latest.current.activeId);if(!active)return;
    const ids=active.selectedIds;
    const selected=annotationEntries(snapshot(active)).filter(({item})=>ids.includes(item.id));
    const base=snapshot(active),pages:PageBounds={};
    for(const {item} of selected) {
      const page=elements(item.id)[0]?.closest('[data-page-container]');
      if(page)pages[item.pageNumber]=page.getBoundingClientRect();
    }
    const clones=Object.fromEntries(ids.map(id=>[id,`annotation_${crypto.randomUUID()}`]));
    let next=transformAnnotations(base,ids,pages,{dx:12,dy:12,scale:1,originX:0,originY:0},clones);
    for(const {item} of selected){const ink=measure([item.id]),page=pages[item.pageNumber],id=clones[item.id];
      if(ink && page)next=moveAnnotationsAcrossPages(next,[id],pages,{[id]:{...ink,left:ink.left+12,top:ink.top+12}},0,0,{[item.pageNumber]:page});
    }
    apply(active.id,next,Object.values(clones),base,clones);
  },[]);
  const remove=useCallback(()=>{
    const doc=latest.current.docs.find(d=>d.id===latest.current.activeId);if(!doc)return;
    const base=snapshot(doc);apply(doc.id,editAnnotations(base,doc.selectedIds,()=>null),[],base);
    latest.current.ctx.setSelection(null);latest.current.ctx.setOpen(false);
  },[]);
  const refresh=()=>{
    elevate();refreshAnnotationInteraction();
    const {docs,activeId}=latest.current,doc=docs.find(d=>d.id===activeId);
    const frame=groupFrame.current;
    if(members.current) {
      const selected=doc?.selectedIds || [];
      members.current.replaceChildren(...(selected.length>1?selected.flatMap(id=>{
        const bounds=measure([id]);if(!bounds)return [];
        const source=elements(id)[0];if(!source)return [];
        const isPaper=!!source.closest('.free-text-item-container,.sticky-note-paper');
        const marker=document.createElement('div');marker.className='annotation-member-marker';
        marker.dataset.memberId=id;
        if(isPaper){Object.assign(marker.style,{left:`${bounds.left-1}px`,top:`${bounds.top-1}px`,width:`${bounds.width+2}px`,height:`${bounds.height+2}px`,border:'1px solid #f5c41a'});return [marker];}
        marker.style.border='0';marker.style.background='transparent';Object.assign(marker.style,{inset:'0'});
        const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('width','100%');svg.setAttribute('height','100%');svg.style.overflow='visible';
        const paths=elements(id).flatMap(annotationInkElements).filter(ink=>ink instanceof ink.ownerDocument.defaultView!.SVGElement);
        for(const ink of paths){
          if(!(ink instanceof ink.ownerDocument.defaultView!.SVGGraphicsElement))continue;
          const matrix=ink.getScreenCTM?.();if(!matrix)continue;
          const clone=ink.cloneNode(true) as SVGElement;
          clone.removeAttribute('id');clone.removeAttribute('data-annotation-id');clone.setAttribute('transform',`matrix(${matrix.a} ${matrix.b} ${matrix.c} ${matrix.d} ${matrix.e} ${matrix.f})`);
          clone.setAttribute('fill','none');clone.setAttribute('stroke','#f5c41a');clone.setAttribute('stroke-width','1');clone.setAttribute('vector-effect','non-scaling-stroke');clone.setAttribute('stroke-linecap','round');clone.setAttribute('stroke-linejoin','round');clone.removeAttribute('stroke-dasharray');clone.style.pointerEvents='none';clone.style.stroke='#f5c41a';clone.style.fill='none';svg.appendChild(clone);
        }
        if(!paths.length){const rect=document.createElementNS('http://www.w3.org/2000/svg','rect');rect.setAttribute('x',String(bounds.left-1));rect.setAttribute('y',String(bounds.top-1));rect.setAttribute('width',String(bounds.width+2));rect.setAttribute('height',String(bounds.height+2));rect.setAttribute('fill','none');rect.setAttribute('stroke','#f5c41a');rect.setAttribute('stroke-width','1');svg.appendChild(rect);}
        marker.appendChild(svg);return [marker];
      }):[]));
    }
    members.current?.querySelectorAll<HTMLElement>('[data-member-id]').forEach(marker=>{
      const anchor=elements(marker.dataset.memberId!)[0];if(anchor)clipAnnotationFrame(marker,annotationViewLimits(anchor,false));
    });
    if(!frame)return;
    const ink=doc && measure(doc.selectedIds);
    const bounds=ink?{left:ink.left-1,top:ink.top-1,width:ink.width+2,height:ink.height+2}:null;
    const toolbar=copyToolbar.current;
    frame.style.visibility=bounds?'visible':'hidden';
    if(toolbar)toolbar.style.visibility=bounds?'visible':'hidden';
    if(!bounds)return;
    // Read the transformed annotation bounds and move the frame before the
    // browser paints this zoom frame. A React state update can land a frame late.
    const {left,top,width,height}=bounds;
    Object.assign(frame.style,{left:`${left}px`,top:`${top}px`,width:`${Math.max(2,width)}px`,height:`${Math.max(2,height)}px`});
    const anchors=doc?.selectedIds.flatMap(elements) || [];
    const limits=anchors.length?annotationViewLimits(anchors[0],false):null;
    if(limits)clipAnnotationFrame(frame,limits);
    if(toolbar) {
      const size=toolbar.getBoundingClientRect();
      const header=limits?.top || 0;
      const y=top-size.height-8;
      toolbar.style.left=`${Math.max(limits?.left || 8,Math.min((limits?.right || window.innerWidth)-size.width-8,left+(width-size.width)/2))}px`;
      toolbar.style.top=`${Math.max(header,Math.min(window.innerHeight-size.height-8,y))}px`;
      toolbar.style.visibility=top>(limits?.bottom || window.innerHeight) || top+height<header || left+width<(limits?.left || 0) || left>(limits?.right || window.innerWidth)?'hidden':'visible';
    }
  };
  useLayoutEffect(()=>{
    const doc=latest.current.docs.find(d=>d.id===latest.current.activeId);
    const entries=doc?annotationEntries(snapshot(doc)).filter(({item})=>doc.selectedIds.includes(item.id)):[];
    const editors=new Set(entries.map(({kind,item})=>kind==='drawings'?((item as DrawingStroke).quickShape?'quick':(item as DrawingStroke).isHighlighter?'highlighter':'pen'):kind));
    document.body.toggleAttribute('data-annotation-mixed',editors.size>1);
    refresh();window.dispatchEvent(new window.Event('annotation-geometry-change'));
  },[props.disabled,active?.id,active?.selectedIds,active?.drawings,active?.boxes,active?.textNotes,active?.freeTexts,active?.highlights,ctx.temporary,ctx.previewShapes]);
  useLayoutEffect(()=>{
    if(!groupFrame.current || !active || typeof ResizeObserver==='undefined')return;
    const observer=new ResizeObserver(refresh);
    active.selectedIds.flatMap(elements).forEach(element=>observer.observe(element));
    return()=>observer.disconnect();
  },[active?.selectedIds,active?.id,props.disabled]);
  useEffect(()=>{
    if(!active || drag.current || !active.selectedIds.length)return;
    const available=new Set(annotationEntries(snapshot(active)).map(({item})=>item.id));
    const ids=active.selectedIds.filter(id=>available.has(id));
    if(ids.length!==active.selectedIds.length) {
      latest.current.onApply(active.id,annotationSnapshot(active),ids);
      if(!ids.length && props.activeTool==='select'){ctx.setSelection(null);ctx.setOpen(false);}
    }
  },[active?.selectedIds,active?.drawings,active?.boxes,active?.textNotes,active?.freeTexts,active?.highlights,ctx.temporary,ctx.previewShapes]);
  useEffect(()=>{
    const refreshSoon=()=>{if(!drag.current)refresh();};
    window.addEventListener('scroll',refreshSoon,true);window.addEventListener('resize',refreshSoon);
    window.addEventListener('pdf-zoom-frame',refreshSoon,true);window.addEventListener('pdf-zoom-end',refreshSoon,true);
    window.addEventListener('pdf-viewport-pan',refreshSoon,true);
    return()=>{window.removeEventListener('scroll',refreshSoon,true);window.removeEventListener('resize',refreshSoon);window.removeEventListener('pdf-zoom-frame',refreshSoon,true);window.removeEventListener('pdf-zoom-end',refreshSoon,true);window.removeEventListener('pdf-viewport-pan',refreshSoon,true);};
  },[]);
  const apply=(docId:string,next:HistorySnapshot,ids:string[],base?:HistorySnapshot,clones?:Record<string,string>)=>{
    const {ctx,docs,onApply}=latest.current,doc=docs.find(d=>d.id===docId);if(!doc)return;
    const temp=new Set(ctx.temporary.filter(s=>s.fileId===doc.fileId).map(s=>s.id));
    const tempCopies=new Set(Object.entries(clones || {}).filter(([id])=>temp.has(id)).map(([,copy])=>copy));
    const persistent={...next,drawings:next.drawings.filter(s=>!temp.has(s.id) && !tempCopies.has(s.id) && !('expiresAt' in s))};
    const persistentBase=base?{...base,drawings:base.drawings.filter(s=>!('expiresAt' in s))}:undefined;
    ctx.setPreviewShapes(base?[]:next.drawings.filter(shape=>tempCopies.has(shape.id)).map(shape=>({...shape,fileId:doc.fileId})));
    const changed=persistentBase && (Object.keys(persistent) as (keyof HistorySnapshot)[]).some(key=>persistent[key].length!==persistentBase[key].length ||
      persistent[key].some((item,index)=>item!==persistentBase[key][index] && JSON.stringify(item)!==JSON.stringify(persistentBase[key][index])));
    onApply(docId,persistent,ids,changed?persistentBase:undefined);
    const selectedStroke=next.drawings.find(s=>s.id===ctx.selection?.id);
    if(selectedStroke && selectedStroke.pageNumber!==ctx.selection?.pageNumber)ctx.select(selectedStroke,doc.fileId);
    for(const shape of next.drawings) {
      if(temp.has(shape.id))ctx.store.update(shape.id,shape);
      else if(base && tempCopies.has(shape.id))ctx.store.add(shape,doc.fileId,ctx.temporaryDuration);
    }
    for(const id of temp)if(!next.drawings.some(s=>s.id===id))ctx.store.remove(id);
  };
  const begin=(event:{clientX:number;clientY:number;pointerId:number;altKey:boolean},doc:WorkspaceDoc,ids:string[],corner?:number)=>{
    restoreElevation();elevation.current.ids=ids;elevate();
    const base=snapshot(doc),pages:PageBounds={},measured:Record<string,SelectionBounds>={};
    for(const {item} of annotationEntries(base).filter(({item})=>ids.includes(item.id))) {
      const el=elements(item.id)[0],page=el?.closest<HTMLElement>('[data-page-container="true"]') ||
        document.querySelector<HTMLElement>(`[data-workspace-doc="${CSS.escape(doc.id)}"] [data-continuous-page="${item.pageNumber}"]`);
      if(page)pages[item.pageNumber]=page.getBoundingClientRect();
      const rect=measure([item.id]);if(rect)measured[item.id]=rect;
    }
    const box=measure(ids);if(!box)return;
    drag.current={docId:doc.id,pointer:event.pointerId,x:event.clientX,y:event.clientY,lastX:event.clientX,lastY:event.clientY,ids,base,pages,measured,bounds:box,
      clones:event.altKey?Object.fromEntries(ids.map(id=>[id,`annotation_${crypto.randomUUID()}`])):undefined,corner,moved:false};
    (document.activeElement as HTMLElement)?.blur?.();
    if(corner!==undefined){document.body.setAttribute('data-annotation-resizing','true');beginAnnotationInteraction(ids,'resize');}
    blockedClick.current=true;
    if(corner===undefined && ids.length===1) {
      latest.current.ctx.setSelection(null);latest.current.ctx.setOpen(false);
    }
    window.getSelection()?.removeAllRanges();
  };
  const transformed=(own:Drag)=>{
    const {bounds:b,corner,pages,measured}=own;
    const transform:GroupTransform={dx:own.lastX-own.x,dy:own.lastY-own.y,scale:1,originX:0,originY:0};
    if(corner!==undefined) {
      const right=corner===1 || corner===2,bottom=corner>=2;
      const fixed={x:b.left+(right?0:b.width),y:b.top+(bottom?0:b.height)};
      const vx=(right?1:-1)*Math.max(1,b.width),vy=(bottom?1:-1)*Math.max(1,b.height);
      transform.scale=Math.max(.1,Math.min(20,1+(transform.dx*vx+transform.dy*vy)/(vx*vx+vy*vy)));
      transform.dx=0;transform.dy=0;transform.originX=fixed.x;transform.originY=fixed.y;
    } else {
      const destinations:PageBounds={};
      const column=document.querySelector(`[data-workspace-doc="${CSS.escape(own.docId)}"]`);
      column?.querySelectorAll<HTMLElement>('[data-page-container="true"]').forEach(page=>{
        const number=Number(page.dataset.pageNumber || page.id.split('-').at(-1));
        const rect=page.getBoundingClientRect();
        if(number && rect.width>0 && rect.height>0)destinations[number]=rect;
      });
      if(!Object.keys(destinations).length)Object.assign(destinations,pages);
      const moved=moveAnnotationsAcrossPages(own.base,own.ids,pages,measured,transform.dx,transform.dy,destinations);
      if(own.clones)return editAnnotations(own.base,own.ids,item=>annotationEntries(moved).find(entry=>entry.item.id===item.id)?.item || item,own.clones);
      return moved;
    }
    let scaled=transformAnnotations(own.base,own.ids,pages,transform,own.clones,measured);
    for(const {item} of annotationEntries(own.base).filter(({item})=>own.ids.includes(item.id))) {
      const ink=measured[item.id],page=pages[item.pageNumber];if(!ink || !page)continue;
      const id=own.clones?.[item.id] || item.id;
      const scaledInk={left:(ink.left-transform.originX)*transform.scale+transform.originX,
        top:(ink.top-transform.originY)*transform.scale+transform.originY,width:ink.width*transform.scale,height:ink.height*transform.scale};
      scaled=moveAnnotationsAcrossPages(scaled,[id],pages,{[id]:scaledInk},0,0,{[item.pageNumber]:page});
    }
    return scaled;
  };
  const preview=()=>{
    frame.current=0;
    const own=drag.current;
    if(own?.moved)apply(own.docId,transformed(own),own.clones?Object.values(own.clones):own.ids,undefined,own.clones);
  };
  const finish=(cancel=false)=>{
    if(frame.current)cancelAnimationFrame(frame.current);frame.current=0;
    document.body.removeAttribute('data-annotation-moving');clearAnnotationInteraction();
    const own=drag.current;drag.current=null;if(!own){restoreElevation();return;}
    if(cancel)apply(own.docId,own.base,own.ids);
    else if(!own.moved && own.ids.length===1 && own.base.textNotes.some(n=>n.id===own.ids[0] && n.isMinimized)) {
      apply(own.docId,editAnnotations(own.base,own.ids,(item,kind)=>kind==='textNotes'?{...item,isMinimized:false}:item),own.ids,own.base);
    }
    else if(own.moved)apply(own.docId,transformed(own),own.clones?Object.values(own.clones):own.ids,own.base,own.clones);
    restoreElevation();refresh();
    document.body.removeAttribute('data-annotation-resizing');
  };
  useEffect(()=>{
    const down=(event:PointerEvent)=>{
      const {docs,activeTool,onSelect,ctx,disabled}=latest.current;
      if(disabled || event.button!==0 || drag.current)return;
      blockedClick.current=false;suppressMouseUp.current=false;marquee.current=null;
      let target=event.target instanceof Element?event.target:null;
      // The group's empty-area drag surface must not swallow Shift-clicks on
      // unselected objects inside its bounding box (e.g. selecting rows 1,4,2,3).
      if(event.shiftKey && target?.closest('[data-annotation-group-frame]')){
        target=(document.elementsFromPoint(event.clientX,event.clientY).find(el=>!ui(el) && surface(el)) || null);
        if(!target){event.preventDefault();event.stopImmediatePropagation();blockedClick.current=true;return;}
      }
      if(target?.closest('.box-handle, .ft-resize-handle, [title^="Kéo co giãn góc"], [data-annotation-resize-handle]')) {
        restoreElevation();elevation.current.ids=latest.current.docs.find(d=>d.id===latest.current.activeId)?.selectedIds || [];elevate();
        document.body.setAttribute('data-annotation-resizing','true');
        const owner=target?.closest('[data-annotation-owner],[data-annotation-id]');
        const id=owner?.getAttribute('data-annotation-owner') || owner?.getAttribute('data-annotation-id');
        beginAnnotationInteraction(id?[id]:elevation.current.ids,'resize');
        return; // The object's own handle edits its endpoint/corner, not the whole group.
      }
      if(target?.closest('[data-quick-handle-hit], [data-quick-point], [data-stroke-endpoint], [data-smart-handle]')){restoreElevation();elevation.current.ids=latest.current.docs.find(d=>d.id===latest.current.activeId)?.selectedIds || [];elevate();return;}
      if(ui(target))return;
      const hit=surface(target);
      const id=hit?.getAttribute('data-annotation-id') || hit?.getAttribute('data-annotation-move-id');
      const doc=id?docs.find(d=>annotationEntries(snapshot(d)).some(({item})=>item.id===id)):undefined;
      if(!id || !doc) {
        const column=target?.closest<HTMLElement>('[data-workspace-doc]');
        if(column && target?.closest('.pdf-viewport-container, [data-page-container="true"]')) {
          const current=docs.find(item=>item.id===column.dataset.workspaceDoc);
          if(current && (current.selectedIds.length>1 || previousTool.current)) {
            event.preventDefault();event.stopImmediatePropagation();blockedClick.current=true;
          }
          if(current && activeTool==='select' && !editable(target) && target.closest('[data-page-container]'))
            marquee.current={docId:current.id,pointer:event.pointerId,x:event.clientX,y:event.clientY,matched:false,ids:[]};
          onSelect(column.dataset.workspaceDoc!,'',false);ctx.setSelection(null);
          if(activeTool==='select')ctx.setOpen(false);
        }
        return;
      }
      // Text Highlights are fixed ink, not movable selection objects.
      if(doc.highlights.some(h=>h.id===id))return;
      if(event.shiftKey && (doc.highlights.some(h=>h.id===id) || doc.textNotes.some(n=>n.id===id && n.isMinimized))) {
        event.preventDefault();event.stopImmediatePropagation();blockedClick.current=true;return;
      }
      if(editable(target) && target?.closest('input,textarea,[contenteditable="true"]')?.contains(document.activeElement) && !event.altKey && !event.shiftKey)return;
      if(!editable(target) || event.shiftKey || event.altKey)(document.activeElement as HTMLElement)?.blur?.();
      if(event.shiftKey) {
        document.body.setAttribute('data-annotation-shift','true');
        event.preventDefault();event.stopImmediatePropagation();blockedClick.current=true;
        if(activeTool!=='select') {
          previousTool.current={tool:activeTool,docId:doc.id};
          latest.current.onActiveToolChange?.('select');
        }
        const first=ctx.selection?.fileId===doc.fileId?ctx.selection.id:null;
        if(first && !doc.selectedIds.length && first!==id) {onSelect(doc.id,first,false);onSelect(doc.id,id,true);}
        else onSelect(doc.id,id,true);
        ctx.setSelection(null);ctx.setOpen(false);return;
      }
      const ids=doc.selectedIds.includes(id)?doc.selectedIds:[id];
      if(event.altKey || ids.length>1 || doc.highlights.some(h=>h.id===id) || (!target?.closest('button,input,textarea') && !target?.closest('[contenteditable="true"]')?.contains(document.activeElement))) {
        event.preventDefault();event.stopImmediatePropagation();
        if(ids.length===1)onSelect(doc.id,id,false);
        begin(event,doc,ids);
        const stroke=snapshot(doc).drawings.find(s=>s.id===id);if(stroke)ctx.select(stroke,doc.fileId);
        return;
      }
      const stroke=snapshot(doc).drawings.find(s=>s.id===id);
      if(stroke && activeTool==='select') {
        event.preventDefault();event.stopImmediatePropagation();
        onSelect(doc.id,id,false);begin(event,doc,ids);ctx.select(stroke,doc.fileId);
      }
      else if(!stroke){ctx.setSelection(null);ctx.setOpen(false);}
    };
    const move=(event:PointerEvent)=>{
      const region=marquee.current;
      if(region && region.pointer===event.pointerId && Math.hypot(event.clientX-region.x,event.clientY-region.y)>4) {
        const doc=latest.current.docs.find(d=>d.id===region.docId);
        const bounds={left:Math.min(region.x,event.clientX),right:Math.max(region.x,event.clientX),top:Math.min(region.y,event.clientY),bottom:Math.max(region.y,event.clientY)};
        const ids=doc?annotationEntries(snapshot(doc)).filter(({item,kind})=>{
          if(kind==='highlights' || (kind==='textNotes' && 'isMinimized' in item && item.isMinimized))return false;
          return annotationIntersectsRegion(elements(item.id),bounds);
        }).map(({item})=>item.id):[];
        if(ids.length || region.matched) {
          region.matched=true;blockedClick.current=true;
          event.preventDefault();event.stopImmediatePropagation();window.getSelection()?.removeAllRanges();
          window.dispatchEvent(new window.Event('annotation-selection-start'));
          if(doc && ids.join('|')!==region.ids.join('|')) {
            region.ids=ids;latest.current.onSelect(doc.id,'',false);
            ids.forEach(id=>latest.current.onSelect(doc.id,id,true));
          }
        }
        return;
      }
      const own=drag.current;if(!own || own.pointer!==event.pointerId)return;
      event.preventDefault();event.stopImmediatePropagation();own.lastX=event.clientX;own.lastY=event.clientY;
      own.moved=own.moved || Math.hypot(own.lastX-own.x,own.lastY-own.y)>2;
      if(own.moved && own.corner===undefined){document.body.setAttribute('data-annotation-moving','true');beginAnnotationInteraction(own.ids,'move');}
      if(own.moved && !frame.current)frame.current=requestAnimationFrame(preview);
    };
    const up=(event:PointerEvent)=>{
      if(marquee.current?.pointer===event.pointerId) {
        const region=marquee.current;marquee.current=null;
        if(region.matched) {event.preventDefault();event.stopImmediatePropagation();suppressMouseUp.current=true;
          const doc=latest.current.docs.find(d=>d.id===region.docId);
          const strokes=doc?snapshot(doc).drawings.filter(s=>region.ids.includes(s.id)):[];
          if(doc && strokes.length===region.ids.length && strokes.length)latest.current.ctx.select(strokes[0],doc.fileId);
        }
      }
      if(drag.current?.pointer===event.pointerId){move(event);const own=drag.current;if(!own.moved && own.ids.length===1 && own.base.highlights.some(h=>h.id===own.ids[0]))blockedClick.current=false;finish(event.type==='pointercancel');suppressMouseUp.current=true;}
      restoreElevation();clearAnnotationInteraction();document.body.removeAttribute('data-annotation-resizing');
    };
    const suppressText=(event:MouseEvent)=>{
      if(marquee.current?.matched || (event.type==='mouseup' && suppressMouseUp.current)) {
        event.preventDefault();event.stopImmediatePropagation();window.getSelection()?.removeAllRanges();
        if(event.type==='mouseup')suppressMouseUp.current=false;
      }
    };
    const click=(event:MouseEvent)=>{
      const target=event.target instanceof Element?event.target:null;
      if(blockedClick.current && (surface(target) || target?.closest('.pdf-viewport-container, [data-page-container]'))) {
        blockedClick.current=false;event.preventDefault();event.stopImmediatePropagation();
      }
    };
    const updateShift=(event:KeyboardEvent)=>{
      if(editable(event.target instanceof Element?event.target:null) || editable(document.activeElement))return;
      const wasHeld=document.body.hasAttribute('data-annotation-shift');
      document.body.toggleAttribute('data-annotation-shift',event.shiftKey);
      if(!wasHeld || event.shiftKey || latest.current.activeTool!=='select')return;
      const {ctx,docs,activeId}=latest.current,doc=docs.find(item=>item.id===activeId);
      if(!doc?.selectedIds.length)return;
      const strokes=snapshot(doc).drawings.filter(stroke=>doc.selectedIds.includes(stroke.id));
      if(strokes.length!==doc.selectedIds.length)return;
      const first=strokes[0];
      if(strokes.every(stroke=>!!stroke.quickShape===!!first.quickShape && !!stroke.isHighlighter===!!first.isHighlighter))ctx.select(first,doc.fileId);
    };
    const key=(event:KeyboardEvent)=>{
      updateShift(event);
      if(editable(event.target instanceof Element?event.target:null) || editable(document.activeElement) || latest.current.disabled)return;
      if(event.key==='Escape'){
        marquee.current=null;suppressMouseUp.current=false;
        window.dispatchEvent(new window.Event('annotation-selection-start'));
        const wasDragging=!!drag.current;
        finish(true);
        if(!wasDragging) {
          const {docs,activeId,onSelect,ctx}=latest.current;
          const doc=docs.find(item=>item.id===activeId);
          if(doc?.selectedIds.length)onSelect(doc.id,'',false);
          ctx.setSelection(null);ctx.setOpen(false);
        }
        return;
      }
      if(event.key!=='Delete' && event.key!=='Backspace')return;
      const doc=latest.current.docs.find(d=>d.id===latest.current.activeId);
      if(!doc?.selectedIds.length)return;
      event.preventDefault();event.stopImmediatePropagation();
      const base=snapshot(doc);apply(doc.id,editAnnotations(base,doc.selectedIds,()=>null),[],base);latest.current.ctx.setSelection(null);latest.current.ctx.setOpen(false);
    };
    const blur=()=>{document.body.removeAttribute('data-annotation-moving');restoreElevation();document.body.removeAttribute('data-annotation-shift');document.body.removeAttribute('data-annotation-resizing');finish(true);};
    window.addEventListener('pointerdown',down,true);window.addEventListener('pointermove',move,true);window.addEventListener('pointerup',up,true);window.addEventListener('pointercancel',up,true);
    window.addEventListener('mousemove',suppressText,true);window.addEventListener('mouseup',suppressText,true);window.addEventListener('click',click,true);window.addEventListener('keydown',key,true);window.addEventListener('keyup',updateShift,true);window.addEventListener('blur',blur);
    return()=>{clearAnnotationInteraction();document.body.removeAttribute('data-annotation-moving');restoreElevation();if(frame.current)cancelAnimationFrame(frame.current);document.body.removeAttribute('data-annotation-shift');document.body.removeAttribute('data-annotation-mixed');document.body.removeAttribute('data-annotation-resizing');window.removeEventListener('pointerdown',down,true);window.removeEventListener('pointermove',move,true);window.removeEventListener('pointerup',up,true);window.removeEventListener('pointercancel',up,true);window.removeEventListener('mousemove',suppressText,true);window.removeEventListener('mouseup',suppressText,true);window.removeEventListener('click',click,true);window.removeEventListener('keydown',key,true);window.removeEventListener('keyup',updateShift,true);window.removeEventListener('blur',blur);};
  },[]);
  useLayoutEffect(()=>{
    const entries=active?annotationEntries(snapshot(active)).filter(({item})=>active.selectedIds.includes(item.id)):[];
    const families=new Set(entries.map(({kind,item})=>kind==='drawings'?((item as DrawingStroke).quickShape?'quick':(item as DrawingStroke).isHighlighter?'highlighter':'pen'):kind));
    const drawingGroup=entries.length>1 && entries.every(({kind})=>kind==='drawings') && families.size===1;
    ctx.setGroupCopy(()=>drawingGroup?copy:null);
    ctx.setGroupDelete(()=>drawingGroup?remove:null);
  },[active?.selectedIds,active?.drawings,ctx.temporary,ctx.previewShapes,copy,remove]);
  // The reopened drawing panel edits its selected objects, not the next tool alone.
  const revisions=useRef([ctx.revision,ctx.highlightRevision]);
  useEffect(()=>{
    const normal=revisions.current[0]!==ctx.revision,highlight=revisions.current[1]!==ctx.highlightRevision;
    revisions.current=[ctx.revision,ctx.highlightRevision];
    if((!normal && !highlight) || !active?.selectedIds.length || !ctx.selection)return;
    const base=snapshot(active),ids=active.selectedIds;
    const next=editAnnotations(base,ids,(item,kind)=>kind==='drawings'?{...item as DrawingStroke,...(normal?{color:ctx.settings.color,dashStyle:ctx.settings.dashStyle}:{}),
      ...((item as DrawingStroke).isHighlighter?(highlight?{size:ctx.highlightSize}:{}):(normal?{size:ctx.settings.size}:{}))}:item);
    apply(active.id,next,ids,base);
  },[ctx.revision,ctx.highlightRevision]);
  if(!active || !active.selectedIds.length || props.disabled)return null;
  const ids=active.selectedIds;
  const selected=annotationEntries(snapshot(active)).filter(({item})=>ids.includes(item.id));
  const kinds=new Set(selected.map(({kind})=>kind));
  const pureText=kinds.size===1 && kinds.has('freeTexts');
  const boxes=kinds.size===1 && kinds.has('boxes')?active.boxes.filter(box=>ids.includes(box.id)):[];
  const showCopy=ids.length>1 && !pureText && boxes.length<2;
  const singleNative=ids.length===1 && (kinds.has('highlights') || kinds.has('freeTexts') || kinds.has('boxes') ||
    selected.some(({kind,item})=>kind==='textNotes' && !(item as {isMinimized?:boolean}).isMinimized) ||
    (kinds.has('drawings') && selected.some(({item})=>!!(item as DrawingStroke).quickShape || hasStrokeFrame(item as DrawingStroke) || hasStrokeEndpoints(item as DrawingStroke))));
  return createPortal(<div className="annotation-group-ui noto-ui" data-quick-shape-ui>
    <div ref={members} aria-hidden="true"/>
    {!singleNative && <div ref={groupFrame} data-annotation-group-frame data-annotation-selection-frame data-annotation-owners={ids.join(' ')} style={{position:'fixed',zIndex:89000,visibility:'hidden',border:'1px solid #f5c41a',pointerEvents:'none'}}>
      {ids.length>1 && <div data-annotation-group-drag aria-label="Di chuyển vùng chọn" style={{position:'absolute',inset:0,pointerEvents:'auto',cursor:'move',touchAction:'none'}}
        onPointerDown={e=>{e.preventDefault();e.stopPropagation();begin(e,active,ids);}}/>}
      {ids.length>1 && [0,1,2,3].map(side=><div key={side} aria-label="Di chuyển nhóm" style={{position:'absolute',pointerEvents:'auto',cursor:'move',...(side%2===0?{left:0,right:0,height:8,...(side===0?{top:-4}:{bottom:-4})}:{top:0,bottom:0,width:8,...(side===1?{right:-4}:{left:-4})})}}
        onPointerDown={e=>{e.preventDefault();e.stopPropagation();begin(e,active,ids);}}/>)}
      {ids.length>1 && [0,1,2,3].map(corner=><button key={corner} aria-label={`Đổi kích thước nhóm góc ${corner+1}`} className="annotation-selection-handle" style={{position:'absolute',background:'#fff',border:'1px solid #f5c41a',pointerEvents:'auto',left:corner===0 || corner===3?-.5:undefined,right:corner===1 || corner===2?-.5:undefined,top:corner<2?-.5:undefined,bottom:corner>=2?-.5:undefined,transform:`translate(${corner===0 || corner===3?'-50%':'50%'},${corner<2?'-50%':'50%'})`,cursor:corner%2?'nesw-resize':'nwse-resize'}}
        onPointerDown={e=>{e.preventDefault();e.stopPropagation();begin(e,active,ids,corner);}}/>) }
    </div>}
    {showCopy && <div ref={copyToolbar} data-annotation-owners={ids.join(' ')} className="annotation-group-toolbar" style={{position:'fixed',zIndex:90000,visibility:'hidden'}}>
      <button aria-label="Xóa nhóm" title="Xóa nhóm" style={{color:'#dc2626'}} onClick={remove}><Trash2 size={16}/></button>
      <button aria-label="Sao chép nhóm" title="Sao chép nhóm" onClick={copy}><Copy size={16}/></button>
    </div>}
    {boxes.length>1 && <AnnotationToolbar anchorId={`box-${boxes[0].id}`} anchorIds={boxes.map(box=>`box-${box.id}`)}
      fitAnchorEdges scaleWithPage aboveSelection className="box-floating-toolbar noto-ui pointer-events-auto select-none">
      <BoxToolbarControls boxes={[boxes[0],...boxes.slice(1)]} onCopy={copy} onChange={edit=>{
        const base=snapshot(active);
        const boxes=base.boxes.map(box=>ids.includes(box.id)?{...box,...edit(box)}:box);
        apply(active.id,{...base,boxes},ids,base);
      }} onDelete={()=>{
        const base=snapshot(active);
        apply(active.id,editAnnotations(base,ids,()=>null),[],base);
      }}/>
    </AnnotationToolbar>}
    {pureText && props.renderTextToolbar?.(copy)}
  </div>,document.body);
}
