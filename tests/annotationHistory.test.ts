import {test} from 'node:test';
import assert from 'node:assert/strict';
import {commitAnnotationGesture,sameAnnotationSnapshot} from '../src/utils/annotationHistory';
import {annotationSnapshot} from '../src/utils/annotationSelection';
import {fixture} from './fixtures/annotations';

test('resize previews become one undo step; undo restores the object and redo reapplies its dimensions',()=>{
 const original={...fixture(),pastStates:[],futureStates:[]};const base=annotationSnapshot(original);
 let live=original;
 for(const width of [30,40,50])live={...live,boxes:live.boxes.map((box,i)=>i===0?{...box,width}:box)};
 const committed=commitAnnotationGesture(live,base);
 assert.equal(committed.pastStates.length,1);assert.deepEqual(committed.pastStates[0].boxes,original.boxes);
 const previous=committed.pastStates[0],undo={...committed,...previous,pastStates:[],futureStates:[annotationSnapshot(committed)]};
 assert.equal(undo.boxes.length,original.boxes.length);assert.deepEqual(undo.boxes[0],original.boxes[0]);assert.deepEqual(undo.textNotes,original.textNotes);
 const redo={...undo,...undo.futureStates[0]};assert.deepEqual(redo.boxes,live.boxes);
 assert.equal(commitAnnotationGesture(original,base),original);
});

test('subsequent gestures retain separate history and new edits discard the redo branch',()=>{
 const original={...fixture(),pastStates:[],futureStates:[annotationSnapshot(fixture())]};
 const base=annotationSnapshot(original),first=commitAnnotationGesture({...original,drawings:original.drawings.map((s,i)=>i? s:{...s,size:s.size+1})},base);
 assert.equal(first.pastStates.length,1);assert.equal(first.futureStates.length,0);
 const second=commitAnnotationGesture({...first,boxes:first.boxes.map((b,i)=>i?b:{...b,width:b.width+10})},annotationSnapshot(first));
 assert.equal(second.pastStates.length,2);assert.ok(sameAnnotationSnapshot(second.pastStates[1],annotationSnapshot(first)));
});
