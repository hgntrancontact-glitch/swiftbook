import {test} from 'node:test';
import assert from 'node:assert/strict';
import {moveAnnotationsAcrossPages} from '../src/utils/annotationMovement';
import {fixture} from './fixtures/annotations';
import {annotationEntries} from '../src/utils/annotationSelection';
const pages={1:{left:0,top:0,width:1000,height:800},2:{left:1020,top:0,width:1000,height:800}};
test('a live move rebases every annotation family to the destination before release and retains its content',()=>{
 const base=fixture(),measured={b:{left:100,top:80,width:200,height:80},n:{left:400,top:80,width:224,height:184},t:{left:100,top:400,width:200,height:40},d:{left:98,top:558,width:204,height:4},q:{left:498,top:518,width:204,height:44},h:{left:100,top:320,width:300,height:24}};
 const ids=annotationEntries(base).map(e=>e.item.id);
 const result=moveAnnotationsAcrossPages(base,ids,pages,measured,1020,0,pages);
 assert.ok(annotationEntries(result).every(e=>e.item.pageNumber===2));
 assert.equal(result.boxes[0].x,base.boxes[0].x);assert.equal(result.boxes[0].borderWidth,4);
 assert.deepEqual(result.drawings[0].points,base.drawings[0].points);
 assert.equal(result.freeTexts[0].text,base.freeTexts[0].text);assert.equal(result.textNotes[0].text,base.textNotes[0].text);
 assert.deepEqual(result.highlights[0].rects,base.highlights[0].rects);
 assert.ok(annotationEntries(base).every(e=>e.item.pageNumber===1));
});
test('moving into a gutter or past an outer edge leaves the full Box on a page',()=>{
 const base=fixture(),measured={b:{left:100,top:80,width:200,height:80}};
 for(const [dx,dy] of [[-500,-500],[900,0],[3000,2000]]) {
  const result=moveAnnotationsAcrossPages(base,['b'],pages,measured,dx,dy,pages).boxes[0];
  assert.ok(result.x>=0&&result.y>=0&&result.x+result.width<=100&&result.y+result.height<=100);
  assert.equal(result.borderWidth,4);
 }
});
