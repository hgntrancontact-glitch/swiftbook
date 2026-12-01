/** Suppress only controls owned by the annotations being manipulated. */
const toolbars='.box-floating-toolbar,.ft-toolbar,.unified-group-toolbar,.floating-submenu,.highlight-popup-toolbar,.annotation-group-toolbar,[data-drawing-tools-panel]';
const handles='.box-handle,.ft-resize-handle,[data-quick-point],[data-quick-handle-hit],[data-stroke-endpoint],[data-smart-handle],[data-sticky-resize],[data-annotation-group-frame] button';
let current:{ids:string[];mode:'move'|'resize'}|null=null;
export function clearAnnotationInteraction(){
  current=null;
  document.querySelectorAll('[data-annotation-controls-hidden]').forEach(el=>el.removeAttribute('data-annotation-controls-hidden'));
}
export function refreshAnnotationInteraction(){
  if(!current)return;
  const {ids,mode}=current;
  for(const el of document.querySelectorAll(`${toolbars}${mode==='move'?','+handles:''}`)){
    const owner=el.closest('[data-annotation-owner],[data-annotation-id],[data-annotation-owners]');
    const owners=(owner?.getAttribute('data-annotation-owner') || owner?.getAttribute('data-annotation-id') || owner?.getAttribute('data-annotation-owners') || '').split(' ');
    const drawingPanel=el.matches('[data-drawing-tools-panel]') && ids.some(id=>document.querySelector(`[data-annotation-id="${CSS.escape(id)}"]`)?.matches('.stroke-vector-group,[data-quick-shape-hit],[data-annotation-highlighters] path'));
    if(owners.some(id=>ids.includes(id)) || drawingPanel)el.setAttribute('data-annotation-controls-hidden','true');
  }
}
export function beginAnnotationInteraction(ids:string[],mode:'move'|'resize'){
  clearAnnotationInteraction();current={ids,mode};refreshAnnotationInteraction();
}
