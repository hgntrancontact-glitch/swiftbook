import type {HistorySnapshot} from '../types';
import {annotationKeys,annotationSnapshot} from './annotationSelection';

export function sameAnnotationSnapshot(a:HistorySnapshot,b:HistorySnapshot){
  return annotationKeys.every(key=>JSON.stringify(a[key])===JSON.stringify(b[key]));
}
/** Commit the state captured before a gesture, never its live preview. */
export function commitAnnotationGesture<T extends HistorySnapshot & {pastStates:HistorySnapshot[];futureStates:HistorySnapshot[]}>(doc:T,base:HistorySnapshot):T {
  if(sameAnnotationSnapshot(annotationSnapshot(doc),base))return doc;
  return {...doc,pastStates:[...doc.pastStates,base].slice(-50),futureStates:[]};
}
