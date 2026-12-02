import { BoxBorder } from './BoxBorder';
import { AnnotationToolbar } from './AnnotationToolbar';
import React, { useState, useRef, useEffect } from 'react';
import { BoxAnnotation, BoxConfig, DEFAULT_BOX_CONFIG } from '../types';
import { BoxToolbarControls, boxLightFill } from './BoxToolbarControls';
import { findBestMatchingPage, elevatePageZIndex, resetPageZIndex } from '../utils/pageBoundaryHelper';

interface BoxAnnotationsLayerProps {
  fileId?: string;
  pageNumber: number;
  totalPages?: number;
  scale?: number;
  boxes: BoxAnnotation[];
  isBoxToolActive: boolean;
  boxConfig?: BoxConfig;
  onUpdateBoxConfig?: (updates: Partial<BoxConfig>) => void;
  activeColor?: string;
  onAddBox: (box: Omit<BoxAnnotation, 'id' | 'createdAt'>) => void;
  onUpdateBox: (id: string, updates: Partial<BoxAnnotation>, skipHistory?: boolean) => void;
  onDeleteBox: (id: string) => void;
  selectedIds?: string[];
  onSelect?: (id: string, isShift: boolean) => void;
}

export const BoxAnnotationsLayer: React.FC<BoxAnnotationsLayerProps> = ({
  fileId,
  pageNumber,
  scale = 1,
  boxes,
  isBoxToolActive,
  boxConfig = DEFAULT_BOX_CONFIG,
  onUpdateBoxConfig,
  activeColor = '#ef4444',
  onAddBox,
  onUpdateBox,
  onDeleteBox,
  selectedIds,
  onSelect,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);

  const getPageEl = (targetPage: number): HTMLElement | null => {
    if (containerRef.current && targetPage === pageNumber) {
      const currentContainer = containerRef.current.closest<HTMLElement>('[data-page-container="true"]') || containerRef.current.parentElement;
      if (currentContainer) return currentContainer;
    }
    if (containerRef.current) {
      const colContainer = containerRef.current.closest('.pdf-viewport-container');
      if (colContainer) {
        const match = colContainer.querySelector<HTMLElement>(`[data-page-number="${targetPage}"]`);
        if (match) return match;
      }
    }
    if (fileId) {
      const el = document.getElementById(`page-container-${fileId}-${targetPage}`);
      if (el) return el;
    }
    return document.getElementById(`page-container-${targetPage}`);
  };
  const [isDrawing, setIsDrawing] = useState(false);
  const [drawStart, setDrawStart] = useState<{ x: number; y: number } | null>(null);
  const [currentBox, setCurrentBox] = useState<{ x: number; y: number; width: number; height: number } | null>(null);

  const [selectedBoxId, setSelectedBoxId] = useState<string | null>(null);
  const [draggingBoxId, setDraggingBoxId] = useState<string | null>(null);
  const [resizingBoxId, setResizingBoxId] = useState<string | null>(null);
  const [resizeHandle, setResizeHandle] = useState<string | null>(null);
  const [altGhost, setAltGhost] = useState<BoxAnnotation | null>(null);
  const altGhostRef = useRef<BoxAnnotation | null>(null);
  useEffect(() => { altGhostRef.current = altGhost; }, [altGhost]);
  const justAltDuplicatedRef = useRef<boolean>(false);
  const shiftClickHandledRef = useRef<boolean>(false);

  const selectedIdsRef = useRef<string[] | undefined>(selectedIds);
  useEffect(() => {
    selectedIdsRef.current = selectedIds;
  }, [selectedIds]);

  const dragStartRef = useRef<{ startClientX: number; startClientY: number; startX: number; startY: number } | null>(null);
  const resizeStartRef = useRef<{
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    origWidth: number;
    origHeight: number;
    boxId: string;
  } | null>(null);
  const hasMovedRef = useRef<boolean>(false);
  const creation=useRef<{start:{x:number;y:number};box:{x:number;y:number;width:number;height:number}}|null>(null);

  const pageBoxes = [...boxes.filter((b) => b.pageNumber === pageNumber), ...(altGhost && altGhost.pageNumber === pageNumber ? [altGhost] : [])];

  // Deselect box when clicking outside
  useEffect(() => {
    const handleGlobalMouseDown = (e: MouseEvent) => {
      const el = e.target instanceof Element ? e.target : (e.target as Node | null)?.parentElement;
      if (!el?.closest?.(`[id^="box-"]`) && !el?.closest?.('.box-floating-toolbar') && !el?.closest?.('.unified-group-toolbar') && !el?.closest?.('.floating-submenu')) {
        setSelectedBoxId(null);
      }
    };
    window.addEventListener('mousedown', handleGlobalMouseDown);
    return () => window.removeEventListener('mousedown', handleGlobalMouseDown);
  }, []);

  // Global mousemove & mouseup listeners for dragging/resizing across pages
  useEffect(() => {
    if (!draggingBoxId && !resizingBoxId) return;

    const handleWindowMouseMove = (e: MouseEvent) => {
      const pageEl = getPageEl(pageNumber);
      if (!pageEl) return;
      const pageRect = pageEl.getBoundingClientRect();

      // 1. Dragging Box across pages
      if (draggingBoxId && dragStartRef.current) {
        const dxPx = e.clientX - dragStartRef.current.startClientX;
        const dyPx = e.clientY - dragStartRef.current.startClientY;

        if (Math.abs(dxPx) > 3 || Math.abs(dyPx) > 3) {
          if (!hasMovedRef.current) {
            hasMovedRef.current = true;
            if (!(dragStartRef.current as any).historyRecorded && !altGhostRef.current) {
              (dragStartRef.current as any).historyRecorded = true;
              window.dispatchEvent(new CustomEvent('app-record-history'));
              const currentSelected = selectedIdsRef.current;
              if (currentSelected && currentSelected.length > 1 && currentSelected.includes(draggingBoxId)) {
                window.dispatchEvent(new CustomEvent('batch-translate-start'));
              }
            }
          }
        }
        if (!altGhostRef.current) {
          document.body.style.cursor = 'grabbing';
        }

        const dxPct = (dxPx / pageRect.width) * 100;
        const dyPct = (dyPx / pageRect.height) * 100;

        if (altGhostRef.current && altGhostRef.current.id === draggingBoxId) {
           setAltGhost({ ...altGhostRef.current, x: dragStartRef.current.startX + dxPct, y: dragStartRef.current.startY + dyPct });
        } else {
           onUpdateBox(draggingBoxId, {
             x: dragStartRef.current.startX + dxPct,
             y: dragStartRef.current.startY + dyPct,
           }, true);
           const currentSelected = selectedIdsRef.current;
           if (currentSelected && currentSelected.length > 1 && currentSelected.includes(draggingBoxId)) {
             const lastDx = (dragStartRef.current as any).lastDispatchedDx || 0;
             const lastDy = (dragStartRef.current as any).lastDispatchedDy || 0;
             const stepDx = dxPct - lastDx;
             const stepDy = dyPct - lastDy;
             (dragStartRef.current as any).lastDispatchedDx = dxPct;
             (dragStartRef.current as any).lastDispatchedDy = dyPct;
             window.dispatchEvent(new CustomEvent('batch-translate', {
               detail: { leaderId: draggingBoxId, dxPct: stepDx, dyPct: stepDy }
             }));
           }
        }
      }

      // 2. Resizing Box (4 corners + 4 edge centers)
      if (resizingBoxId && resizeStartRef.current && resizeHandle) {
        if (!hasMovedRef.current) {
          hasMovedRef.current = true;
          if (!(resizeStartRef.current as any).historyRecorded) {
            (resizeStartRef.current as any).historyRecorded = true;
            window.dispatchEvent(new CustomEvent('app-record-history'));
          }
        }
        const dxPx = e.clientX - resizeStartRef.current.startClientX;
        const dyPx = e.clientY - resizeStartRef.current.startClientY;
        const dxPct = (dxPx / pageRect.width) * 100;
        const dyPct = (dyPx / pageRect.height) * 100;

        const { origX, origY, origWidth, origHeight } = resizeStartRef.current;
        let newX = origX;
        let newY = origY;
        let newWidth = origWidth;
        let newHeight = origHeight;

        // Horizontal resizing
        if (resizeHandle.includes('e')) {
          newWidth = Math.max(1, origWidth + dxPct);
          if (newX + newWidth > 100) {
            newWidth = 100 - newX;
          }
        } else if (resizeHandle.includes('w')) {
          const proposedWidth = origWidth - dxPct;
          if (proposedWidth >= 1) {
            newX = Math.max(0, origX + dxPct);
            newWidth = origWidth - (newX - origX);
          } else {
            newWidth = 1;
            newX = origX + origWidth - 1;
          }
        }

        // Vertical resizing
        if (resizeHandle.includes('s')) {
          newHeight = Math.max(1, origHeight + dyPct);
          if (newY + newHeight > 100) {
            newHeight = 100 - newY;
          }
        } else if (resizeHandle.includes('n')) {
          const proposedHeight = origHeight - dyPct;
          if (proposedHeight >= 1) {
            newY = Math.max(0, origY + dyPct);
            newHeight = origHeight - (newY - origY);
          } else {
            newHeight = 1;
            newY = origY + origHeight - 1;
          }
        }

        onUpdateBox(resizingBoxId, {
          x: Number(newX.toFixed(2)),
          y: Number(newY.toFixed(2)),
          width: Number(newWidth.toFixed(2)),
          height: Number(newHeight.toFixed(2)),
        }, true);
      }
    };

    const handleWindowMouseUp = (e: MouseEvent) => {
      document.body.style.cursor = '';
      if (draggingBoxId && dragStartRef.current) {
        if (altGhostRef.current && altGhostRef.current.id === draggingBoxId) {
          const ghost = altGhostRef.current;
          const originPage = ghost.pageNumber || pageNumber;
          const ghostEl = document.getElementById(`box-${ghost.id}`);
          let finalPage = originPage;
          let finalX = ghost.x;
          let finalY = ghost.y;

          if (ghostEl) {
            const rect = ghostEl.getBoundingClientRect();
            const match = findBestMatchingPage(rect, originPage, ghost.width, ghost.height, fileId);
            if (match) {
              finalPage = match.targetPage;
              finalX = match.relXPct;
              finalY = match.relYPct;
            }
          }

          const finalBox: BoxAnnotation = {
            ...ghost,
            pageNumber: finalPage,
            x: Math.max(0, Math.min(100 - ghost.width, finalX)),
            y: Math.max(0, Math.min(100 - ghost.height, finalY)),
          };

          onAddBox(finalBox);
          const addedId = finalBox.id;
          setAltGhost(null);
          altGhostRef.current = null;
          if (onSelect) onSelect(addedId, false);
          setSelectedBoxId(addedId);
          resetPageZIndex(finalPage, fileId);
          setDraggingBoxId(null);
          dragStartRef.current = null;
          justAltDuplicatedRef.current = true;
          setTimeout(() => {
            justAltDuplicatedRef.current = false;
            hasMovedRef.current = false;
          }, 150);
          return;
        }

        const targetBox = boxes.find((b) => b.id === draggingBoxId);
        const originPage = targetBox?.pageNumber || pageNumber;
        const pageEl = getPageEl(originPage);

        if (targetBox && hasMovedRef.current) {
          const draggedEl = document.getElementById(`box-${draggingBoxId}`);
          const rect = draggedEl?.getBoundingClientRect();

          if (rect && pageEl) {
            const match = findBestMatchingPage(
              rect,
              originPage,
              targetBox.width,
              targetBox.height,
              fileId
            );

            if (match) {
              onUpdateBox(draggingBoxId, {
                pageNumber: match.targetPage,
                x: match.relXPct,
                y: match.relYPct,
              }, true);
            } else {
              onUpdateBox(draggingBoxId, {
                x: Math.max(0, Math.min(100 - targetBox.width, targetBox.x)),
                y: Math.max(0, Math.min(100 - targetBox.height, targetBox.y)),
              }, true);
            }
          }
          const currentSelected = selectedIdsRef.current;
          if (currentSelected && currentSelected.length > 1) {
            window.dispatchEvent(new CustomEvent('batch-translate-commit', { detail: { leaderId: draggingBoxId } }));
          }
        }

        resetPageZIndex(originPage, fileId);
        setDraggingBoxId(null);
        dragStartRef.current = null;
      }

      if (resizingBoxId) {
        const targetBox = boxes.find((b) => b.id === resizingBoxId);
        const targetPage = targetBox?.pageNumber || pageNumber;
        if (targetBox && hasMovedRef.current) {
          onUpdateBox(resizingBoxId, {
            x: targetBox.x,
            y: targetBox.y,
            width: targetBox.width,
            height: targetBox.height,
          }, true);
        }
        resetPageZIndex(targetPage, fileId);
        setResizingBoxId(null);
        setResizeHandle(null);
        resizeStartRef.current = null;
      }
    };

    window.addEventListener('mousemove', handleWindowMouseMove);
    window.addEventListener('mouseup', handleWindowMouseUp);

    return () => {
      window.removeEventListener('mousemove', handleWindowMouseMove);
      window.removeEventListener('mouseup', handleWindowMouseUp);
    };
  }, [draggingBoxId, resizingBoxId, resizeHandle, pageNumber, boxes, onUpdateBox, onAddBox, onSelect, fileId]);

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isBoxToolActive || !containerRef.current) return;
    if (
      (e.target as HTMLElement).closest('.box-handle') ||
      (e.target as HTMLElement).closest('.box-floating-toolbar') ||
      (e.target as HTMLElement).closest('button')
    ) {
      return;
    }

    const rect = containerRef.current.getBoundingClientRect();
    const x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));

    setIsDrawing(true);
    setDrawStart({ x, y });
    setCurrentBox({ x, y, width: 0, height: 0 });
    creation.current={start:{x,y},box:{x,y,width:0,height:0}};
  };

  const handleMouseMove = (e: {clientX:number;clientY:number}) => {
    if (!creation.current || !containerRef.current) return;
    const drawStart=creation.current.start;

    const rect = containerRef.current.getBoundingClientRect();
    const currentX = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    const currentY = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));

    const x = Math.min(drawStart.x, currentX);
    const y = Math.min(drawStart.y, currentY);
    const width = Math.abs(currentX - drawStart.x);
    const height = Math.abs(currentY - drawStart.y);

    setCurrentBox({ x, y, width, height });
    creation.current.box={x,y,width,height};
  };

  const handleMouseUp = () => {
    const currentBox=creation.current?.box;
    creation.current=null;
    if (currentBox && (currentBox.width > 2 || currentBox.height > 2)) {
      const activeBorderColor = boxConfig.color || activeColor || '#ef4444';
      const hasBg = boxConfig.hasBackground ?? true;
      onAddBox({
        pageNumber,
        x: Math.max(0, Math.min(100 - currentBox.width, currentBox.x)),
        y: Math.max(0, Math.min(100 - currentBox.height, currentBox.y)),
        width: Math.min(100, currentBox.width),
        height: Math.min(100, currentBox.height),
        color: activeBorderColor,
        borderWidth: boxConfig.borderWidth || 2,
        referenceScale: 1,
        borderStyle: boxConfig.borderStyle || 'solid',
        fillColor: hasBg ? boxLightFill(activeBorderColor) : 'transparent',
      });
    }

    setIsDrawing(false);
    setDrawStart(null);
    setCurrentBox(null);
  };
  const creationActions=useRef({move:handleMouseMove,finish:handleMouseUp});
  creationActions.current={move:handleMouseMove,finish:handleMouseUp};
  useEffect(()=>{
    if(!isDrawing)return;
    const move=(event:MouseEvent)=>creationActions.current.move(event);
    const up=(event:MouseEvent)=>{creationActions.current.move(event);creationActions.current.finish();};
    const stop=()=>creationActions.current.finish();
    window.addEventListener('mousemove',move);window.addEventListener('mouseup',up,true);window.addEventListener('blur',stop);
    return()=>{window.removeEventListener('mousemove',move);window.removeEventListener('mouseup',up,true);window.removeEventListener('blur',stop);};
  },[isDrawing]);

  const startDragBox = (e: React.MouseEvent, box: BoxAnnotation) => {
    e.stopPropagation();
    hasMovedRef.current = false;
    dragStartRef.current = {
      startClientX: e.clientX,
      startClientY: e.clientY,
      startX: box.x,
      startY: box.y,
    };
    elevatePageZIndex(box.pageNumber || pageNumber, fileId);
    setDraggingBoxId(box.id);
    setSelectedBoxId(box.id);
    document.body.style.cursor = 'grabbing';
  };

  const startResizeBox = (e: React.MouseEvent, box: BoxAnnotation, handle: string) => {
    e.stopPropagation();
    e.preventDefault();
    hasMovedRef.current = false;
    resizeStartRef.current = {
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: box.x,
      origY: box.y,
      origWidth: box.width,
      origHeight: box.height,
      boxId: box.id,
    };
    elevatePageZIndex(box.pageNumber || pageNumber, fileId);
    setResizingBoxId(box.id);
    setResizeHandle(handle);
    setSelectedBoxId(box.id);
    if (onSelect) {
      onSelect(box.id, false);
    }
  };

  const isMultiSelected = Boolean(selectedIds && selectedIds.length > 1);
  const isEditingAnyBox = Boolean(
    selectedBoxId ||
    draggingBoxId ||
    resizingBoxId ||
    isDrawing ||
    (selectedIds && selectedIds.length > 0 && pageBoxes.some((b) => selectedIds.includes(b.id)))
  );

  return (
    <div
      ref={containerRef}
      data-annotation-creation-surface
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      className={`absolute inset-0 select-none overflow-visible ${
        draggingBoxId || resizingBoxId || isDrawing
          ? 'z-[9999] pointer-events-auto'
          : isEditingAnyBox
          ? 'z-[8500] pointer-events-auto'
          : 'z-20'
      } ${
        isBoxToolActive ? 'cursor-crosshair pointer-events-auto' : 'pointer-events-none'
      }`}
    >
      {/* Existing Boxes */}
      {pageBoxes.map((box) => {
        const isSelected = selectedIds ? selectedIds.includes(box.id) : selectedBoxId === box.id;
        const isDragging = draggingBoxId === box.id;
        return (
          <div
            key={box.id}
            id={`box-${box.id}`} data-annotation-id={box.id}
            onClick={(e) => {
              e.stopPropagation();
              if (e.shiftKey || shiftClickHandledRef.current) {
                shiftClickHandledRef.current = false;
                return;
              }
              if (justAltDuplicatedRef.current || hasMovedRef.current) {
                return;
              }
              const currentSelected = selectedIdsRef.current;
              if (currentSelected && currentSelected.length > 1 && currentSelected.includes(box.id)) {
                return;
              }
              if (onSelect) {
                onSelect(box.id, false);
              } else {
                setSelectedBoxId(box.id);
              }
            }}
            onMouseDown={(e) => {
              if (
                (e.target as HTMLElement).closest('.box-handle') ||
                (e.target as HTMLElement).closest('.box-floating-toolbar') ||
                (e.target as HTMLElement).closest('button')
              ) {
                return;
              }
              e.stopPropagation();

              // Option (Alt) + Left Click Drag -> Duplicate Box!
              if (e.altKey) {
                e.preventDefault();
                const dupId = `box_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;
                const duplicated: BoxAnnotation = {
                  ...box,
                  id: dupId,
                  createdAt: Date.now(),
                };
                setAltGhost(duplicated);
                altGhostRef.current = duplicated;
                hasMovedRef.current = true;
                dragStartRef.current = { startClientX: e.clientX, startClientY: e.clientY, startX: box.x, startY: box.y };
                setDraggingBoxId(dupId);
                document.body.style.cursor = 'copy';
                return;
              }

              if (e.shiftKey) {
                shiftClickHandledRef.current = true;
                if (onSelect) {
                  onSelect(box.id, true);
                }
                setSelectedBoxId(box.id);
                return;
              }

              const currentSelected = selectedIdsRef.current;
              if (currentSelected && currentSelected.includes(box.id) && currentSelected.length > 1) {
                setSelectedBoxId(box.id);
              } else {
                if (onSelect) {
                  onSelect(box.id, false);
                }
                setSelectedBoxId(box.id);
              }
              startDragBox(e, box);
            }}
            className={`absolute pointer-events-auto group ${
              isDragging
                ? 'cursor-grabbing z-[9999]'
                : 'cursor-grab active:cursor-grabbing z-20'
            }`}
            title={
              isSelected
                ? 'Đã chọn khung (Đè/giữ chuột để di chuyển khung hoặc kéo các nút vuông để đổi kích thước)'
                : 'Nhấn vào khung để chọn, đổi màu viền, kích thước hoặc di chuyển'
            }
            style={{
              left: `${box.x}%`,
              top: `${box.y}%`,
              width: `${box.width}%`,
              height: `${box.height}%`,
              border: 'none',
              backgroundColor: box.fillColor || 'transparent',
            }}
          >
            <BoxBorder borderWidth={box.borderWidth} borderStyle={box.borderStyle}
              color={box.color} referenceScale={box.referenceScale} scale={scale} />
            {/* Option (Alt) Clone Ghost Badge */}
            {altGhost && altGhost.id === box.id && (
              <div className="absolute -top-6 left-1/2 -translate-x-1/2 bg-blue-600 text-white text-[10px] font-medium px-1.5 py-0.5 rounded shadow pointer-events-none whitespace-nowrap z-50">
                Bản sao (Option/Alt)
              </div>
            )}

            {/* Floating Toolbar with smart boundary positioning & compact sleek styling */}
            {isSelected && !isMultiSelected && !isDragging && (!altGhost || altGhost.id !== box.id) && (
              <AnnotationToolbar anchorId={`box-${box.id}`} align="center" fitAnchorEdges scaleWithPage
                onMouseDown={e=>e.stopPropagation()} onClick={e=>e.stopPropagation()}
                className="box-floating-toolbar noto-ui pointer-events-auto select-none">
                <BoxToolbarControls boxes={[box]} onChange={edit=>{
                  const patch=edit(box);
                  onUpdateBox(box.id,patch);
                  onUpdateBoxConfig?.({
                    ...(patch.color!==undefined?{color:patch.color}:{}),
                    ...(patch.borderWidth!==undefined?{borderWidth:patch.borderWidth}:{}),
                    ...(patch.borderStyle!==undefined?{borderStyle:patch.borderStyle}:{}),
                    ...(patch.fillColor!==undefined?{hasBackground:!!patch.fillColor && patch.fillColor!=='transparent'}:{}),
                  });
                }} onDelete={()=>onDeleteBox(box.id)}/>
              </AnnotationToolbar>
            )}

            {isSelected && !isMultiSelected && <div data-annotation-selection-frame className="annotation-object-frame" style={{inset:-1,zIndex:40}}/>}
            {/* 8 Smart Resize Handles (4 corners + 4 edge centers) */}
            {isSelected && !isMultiSelected && (() => {
              const resizeHandleDefs: {
                handle: string;
                className: string;
                style: React.CSSProperties;
                title: string;
              }[] = [
                // 4 Corner Handles
                { handle: 'nw', className: 'cursor-nwse-resize', style: { left: '0%', top: '0%' }, title: 'Kéo góc trên-trái' },
                { handle: 'ne', className: 'cursor-nesw-resize', style: { left: '100%', top: '0%' }, title: 'Kéo góc trên-phải' },
                { handle: 'sw', className: 'cursor-nesw-resize', style: { left: '0%', top: '100%' }, title: 'Kéo góc dưới-trái' },
                { handle: 'se', className: 'cursor-nwse-resize', style: { left: '100%', top: '100%' }, title: 'Kéo góc dưới-phải' },
                // 4 Edge Center Handles
                { handle: 'n', className: 'cursor-ns-resize', style: { left: '50%', top: '0%' }, title: 'Kéo cạnh trên' },
                { handle: 's', className: 'cursor-ns-resize', style: { left: '50%', top: '100%' }, title: 'Kéo cạnh dưới' },
                { handle: 'w', className: 'cursor-ew-resize', style: { left: '0%', top: '50%' }, title: 'Kéo cạnh trái' },
                { handle: 'e', className: 'cursor-ew-resize', style: { left: '100%', top: '50%' }, title: 'Kéo cạnh phải' },
              ];

              return (
                <>
                  {resizeHandleDefs.map((h) => (
                    <div
                      key={h.handle}
                      onMouseDown={(e) => startResizeBox(e, box, h.handle)}
                      className={`annotation-selection-handle box-handle absolute -translate-x-1/2 -translate-y-1/2 z-50 before:absolute before:-inset-2.5 before:content-[''] ${h.className}`}
                      style={{
                        ...h.style,
                        left:h.style.left==='0%'?'-.5px':h.style.left==='100%'?'calc(100% + .5px)':h.style.left,
                        top:h.style.top==='0%'?'-.5px':h.style.top==='100%'?'calc(100% + .5px)':h.style.top,
                      }}
                      title={h.title}
                    />
                  ))}
                </>
              );
            })()}
          </div>
        );
      })}



      {/* Currently Drawing Box Preview */}
      {isDrawing && currentBox && (
        <div
          className="absolute pointer-events-none"
          style={{
            border: 'none',
            backgroundColor: (boxConfig.hasBackground ?? true)
              ? boxLightFill(boxConfig.color || activeColor || '#ef4444')
              : 'transparent',
            left: `${currentBox.x}%`,
            top: `${currentBox.y}%`,
            width: `${currentBox.width}%`,
            height: `${currentBox.height}%`,
          }}
        >
          <BoxBorder borderWidth={boxConfig.borderWidth || 2} borderStyle={boxConfig.borderStyle || 'solid'}
            color={boxConfig.color || activeColor || '#ef4444'} referenceScale={1} scale={scale} />
        </div>
      )}
    </div>
  );
};


