import {test} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {beginAnnotationInteraction,clearAnnotationInteraction,refreshAnnotationInteraction} from '../src/utils/annotationInteraction';

test('moving or resizing a Note suppresses its controls without hiding an independent Highlight toolbar',()=>{
 const dom=new JSDOM('<div data-annotation-id="note"><div data-sticky-resize="nw"></div></div><div class="highlight-popup-toolbar" data-annotation-owner="highlight"></div><div class="annotation-group-toolbar" data-annotation-owners="note box"></div>');
 const old=Object.getOwnPropertyDescriptor(globalThis,'document');Object.defineProperty(globalThis,'document',{value:dom.window.document,configurable:true});
 try {
  const doc=dom.window.document,note=doc.querySelector('[data-sticky-resize]')!,highlight=doc.querySelector('.highlight-popup-toolbar')!,group=doc.querySelector('.annotation-group-toolbar')!;
  beginAnnotationInteraction(['note'],'move');
  assert.ok(note.hasAttribute('data-annotation-controls-hidden'));assert.ok(group.hasAttribute('data-annotation-controls-hidden'));assert.ok(!highlight.hasAttribute('data-annotation-controls-hidden'));
  beginAnnotationInteraction(['note'],'resize');assert.ok(!note.hasAttribute('data-annotation-controls-hidden'));assert.ok(!highlight.hasAttribute('data-annotation-controls-hidden'));
  beginAnnotationInteraction(['highlight'],'move');assert.ok(highlight.hasAttribute('data-annotation-controls-hidden'));assert.ok(!note.hasAttribute('data-annotation-controls-hidden'));
  const replacement=highlight.cloneNode(true) as Element;replacement.removeAttribute('data-annotation-controls-hidden');highlight.replaceWith(replacement);refreshAnnotationInteraction();assert.ok(replacement.hasAttribute('data-annotation-controls-hidden'));
  clearAnnotationInteraction();assert.equal(doc.querySelectorAll('[data-annotation-controls-hidden]').length,0);
 }finally{clearAnnotationInteraction();if(old)Object.defineProperty(globalThis,'document',old);else delete (globalThis as any).document;dom.window.close();}
});
