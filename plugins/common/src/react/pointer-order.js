import { isComposingKey } from './composition.js';
// One controller per list. Only the active pointer owns document listeners.
export function bindPointerOrder(list,move,disabled=()=>false,onCancel=()=>{}){
  const {ownerDocument: document}=list;
  const window=document.defaultView;
  const {AbortController}=window;
  let drag=null,dragFrame=null;
  function endDrag(){
    drag?.tracking.abort();
    if(dragFrame!==null){window.cancelAnimationFrame(dragFrame);dragFrame=null;}
    const previous=drag;drag=null;
    previous?.ghost?.remove();
    try{if(previous?.handle.hasPointerCapture(previous.pointerId))previous.handle.releasePointerCapture(previous.pointerId);}catch{}
    previous?.list.classList.remove('is-order-dragging');
    previous?.sourceRow.classList.remove('is-dragging');
    previous?.target?.removeAttribute('data-drop');
    previous?.rows?.forEach(({row})=>row.style.removeProperty('--drag-shift'));
  }
  function liftRow(active){
    const {list,sourceRow}=active;
    const bounds=list.getBoundingClientRect();
    const origin=sourceRow.getBoundingClientRect();
    const horizontal=horizontalList(list);
    active.horizontal=horizontal;
    active.scrollKey=horizontal?'scrollLeft':'scrollTop';
    active.rows=[...list.querySelectorAll('[data-order-item]')].map(row=>{
      const rect=row.getBoundingClientRect();
      const midpoint=horizontal?rect.left-bounds.left+list.scrollLeft+rect.width/2:rect.top-bounds.top+list.scrollTop+rect.height/2;
      return {row,midpoint,start:horizontal?rect.left:rect.top,size:horizontal?rect.width:rect.height};
    });
    active.sourceIndex=active.rows.findIndex(item=>item.row===sourceRow);
    active.extent=horizontal?origin.width:origin.height;
    active.pointerOffset=horizontal?active.startX-origin.left:active.startY-origin.top;
    // Tall groups use the heading as the floating preview. Preserve the full
    // group height for insertion and moving its neighbors.
    const preview=sourceRow.querySelector('[data-order-preview]')||sourceRow;
    const rect=preview.getBoundingClientRect();
    const ghost=preview.cloneNode(true);
    active.previewExtent=horizontal?rect.width:rect.height;
    ghost.classList.add('widget-drag-ghost');
    ghost.removeAttribute('data-order-item');
    ghost.setAttribute('aria-hidden','true');
    ghost.inert=true;
    // A visual copy must not be discoverable as a second live command target.
    for(const child of ghost.querySelectorAll("button,input,select,textarea")){
      for(const key of Object.keys(child.dataset))if(!key.startsWith('fh'))delete child.dataset[key];
    }
    // Detached radio controls must not alter checked values in the live form.
    ghost.querySelectorAll('[name]').forEach(child=>child.removeAttribute('name'));
    if(horizontal){
      ghost.classList.add('horizontal-ghost');
      ghost.style.left='0';
      ghost.style.top=origin.top+'px';
    }else ghost.style.left=origin.left+'px';
    ghost.style.width=rect.width+'px';
    ghost.style.height=rect.height+'px';
    ghost.querySelectorAll('[id]').forEach(child=>child.removeAttribute('id'));
    (list.closest('dialog[open]')||document.body).append(ghost);
    active.ghost=ghost;
    sourceRow.classList.add('is-dragging');
    list.classList.add('is-order-dragging');
  }
  function showDropGap(active,gap){
    if(active.gap===gap)return;
    active.gap=gap;
    active.target?.removeAttribute('data-drop');
    const {rows,sourceIndex,extent}=active;
    const moved=gap!==null&&gap!==sourceIndex&&gap!==sourceIndex+1;
    const destination=moved?(gap>sourceIndex?gap-1:gap):sourceIndex;
    active.target=moved?(rows[gap]||rows[rows.length-1]).row:null;
    active.after=moved&&gap===rows.length;
    if(active.target)active.target.dataset.drop=active.after?'after':'before';
    rows.forEach(({row},index)=>{
      let shift=0;
      if(index===sourceIndex) {
        const dest=rows[destination];
        const distance=dest.start-rows[sourceIndex].start+(destination>sourceIndex?dest.size-extent:0);
        row.style.setProperty('--drag-shift',distance+'px');
        return;
      }
      else if(destination<sourceIndex&&index>=destination&&index<sourceIndex)shift=1;
      else if(destination>sourceIndex&&index>sourceIndex&&index<=destination)shift=-1;
      row.style.setProperty('--drag-shift',shift*extent+'px');
    });
  }
  function dragPosition(list,x,y){
    if(!drag)return;
    drag.x=x;
    drag.y=y;
    const bounds=list.getBoundingClientRect();
    const inside=x>=bounds.left&&x<=bounds.right&&y>=bounds.top&&y<=bounds.bottom;
    // Use the original row positions so animated neighbors never move the hit targets.
    const pointer=drag.horizontal?x:y;
    const start=drag.horizontal?bounds.left:bounds.top,end=drag.horizontal?bounds.right:bounds.bottom;
    const offset=pointer-start+list[drag.scrollKey];
    const next=inside?drag.rows.findIndex(({midpoint})=>offset<midpoint):-1;
    showDropGap(drag,inside?(next===-1?drag.rows.length:next):null);
    const along=Math.max(start,Math.min(end-drag.previewExtent,pointer-drag.pointerOffset));
    const left=drag.horizontal?along:Math.max(-5,Math.min(5,x-drag.startX));
    const top=drag.horizontal?Math.max(-5,Math.min(5,y-drag.startY)):along;
    drag.ghost.style.transform=`translate3d(${left}px,${top}px,0)`;
    drag.scroll=!inside?0:pointer<start+24?-6:pointer>end-24?6:0;
  }
  function scrollDrag(list){
    if(dragFrame!==null||!drag?.scroll)return;
    const scroll=()=>{
      dragFrame=null;
      if(!drag?.scroll)return;
      const key=drag.scrollKey,before=list[key];
      list[key]+=drag.scroll;
      if(list[key]!==before){dragPosition(list,drag.x,drag.y);scrollDrag(list);}
    };
    dragFrame=window.requestAnimationFrame(scroll);
  }
  function movePointer(event){
    if(!drag||event.pointerId!==drag.pointerId)return;
    if(!drag.moved&&Math.hypot(event.clientX-drag.startX,event.clientY-drag.startY)<5)return;
    event.preventDefault();
    event.stopPropagation();
    if(!drag.moved){
      drag.moved=true;
      liftRow(drag);
    }
    dragPosition(drag.list,event.clientX,event.clientY);scrollDrag(drag.list);
  }
  function finishPointer(event){
    if(!drag||event.pointerId!==drag.pointerId)return;
    event.preventDefault();event.stopPropagation();if(drag.moved)dragPosition(drag.list,event.clientX,event.clientY);
    const {id,target,after,moved,move}=drag;endDrag();
    if(!moved||!target||!move(id,target.dataset.orderItem,after))onCancel(id);
  }
  function cancelPointer(){if(drag){const {id}=drag;endDrag();onCancel(id);}}
  function leaveWidget(event){if(!event.relatedTarget)cancelPointer();}
  function horizontalList(list){
    return list.dataset.axis==='x';
  }
  const listeners = new AbortController();
  const listen=(node,type,fn)=>node.addEventListener(type,fn,{signal:listeners.signal});
  for(const handle of list.querySelectorAll('[data-order-handle]')){
    listen(handle,'keydown',event=>{
      if(event.defaultPrevented||isComposingKey(event))return;
      if(event.key==='Escape'&&drag){event.preventDefault();event.stopPropagation();cancelPointer();return;}
      if(disabled()||event.ctrlKey||event.metaKey||event.shiftKey)return;
      const [back,forward]=horizontalList(list)?['ArrowLeft','ArrowRight']:['ArrowUp','ArrowDown'];
      if(event.altKey && !['ArrowUp','ArrowDown'].includes(event.key))return;
      if(![back,forward,'Home','End'].includes(event.key))return;
      event.preventDefault();event.stopPropagation();
      if(event.repeat)return;
      const keys=[...list.querySelectorAll('[data-order-item]')].map(el=>el.dataset.orderItem),id=handle.dataset.orderHandle,index=keys.indexOf(id);
      const target=event.key==='Home'?0:event.key==='End'?keys.length-1:event.key===back?index-1:index+1;
      if(keys[target]!==undefined)move(id,keys[target],event.key===forward||event.key==='End',true);
    });
    listen(handle,'pointerdown',event=>{
      if(disabled()||drag||event.button!==0||!event.isPrimary)return;
      event.preventDefault();event.stopPropagation();handle.focus({preventScroll:true});
      const tracking=new AbortController();
      const options={capture:true,signal:tracking.signal};
      document.addEventListener('pointermove',movePointer,options);
      document.addEventListener('pointerup',finishPointer,options);
      document.addEventListener('pointerout',leaveWidget,options);
      window.addEventListener('blur',cancelPointer,options);
      drag={tracking,
        id:handle.dataset.orderHandle,handle,list,move,sourceRow:handle.closest('[data-order-item]'),
        pointerId:event.pointerId,startX:event.clientX,startY:event.clientY,
        target:null,after:false,scroll:0,moved:false
      };
      handle.setPointerCapture(event.pointerId);
    });
    for(const type of ['pointercancel','lostpointercapture'])listen(handle,type,cancelPointer);
    listen(handle,'click',event=>{event.preventDefault();event.stopPropagation();});
  }
  return {
    get active(){return Boolean(drag);},
    cancel:cancelPointer,
    dispose(){listeners.abort();endDrag();}
  };
}
