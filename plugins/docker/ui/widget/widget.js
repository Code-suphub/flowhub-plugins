(() => {
  const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const active=r=>['running','restarting','paused'].includes(r.state);
  let context,busy=false,operating=false,pending=null,stopResult=null;
  const collapsed=new Set();let filterType=null;
  const navigate=selection=>FlowHubWidget.navigate('detail',{...selection,context:context?.snapshot?.context});
  // Use the browser's modal focus boundary even inside a sandboxed card.
  const confirm=document.createElement('dialog');
  confirm.id='confirm';
  confirm.className='fh-dialog-shell';
  confirm.setAttribute('aria-labelledby','confirm-title');
  document.body.append(confirm);
  let returnTarget;
  confirm.addEventListener('cancel',event=>{
    event.preventDefault();
    if(!operating)dismiss();
  });
  confirm.addEventListener('keydown',event=>{
    if(event.key!=='Tab')return;
    event.preventDefault();
    if(operating){confirm.focus();return;}
    const cancel=$('#cancel'),execute=$('#execute');
    (document.activeElement===cancel?execute:cancel).focus();
  });
  const result=document.createElement('div');result.id='result';result.setAttribute('role','status');$('#content').after(result);
  if(document.body.classList.contains('card')){
    document.querySelectorAll('[data-page]').forEach(button=>button.addEventListener('click',()=>{
      if(!context||pending||operating)return;
      if(button.dataset.page==='images')navigate({kind:'images'});
      else FlowHubWidget.navigate(button.dataset.page);
    }));
    const filters=document.createElement('div');filters.className='type-filter';filters.setAttribute('role','group');filters.setAttribute('aria-label','容器类型');filters.innerHTML='<button type="button" data-fh-card-control data-type="all">全部</button><button type="button" data-fh-card-control data-type="compose">Compose</button><button type="button" data-fh-card-control data-type="standalone">独立容器</button>';document.querySelector('header').after(filters);
    filters.addEventListener('click',event=>{
      const button=event.target.closest('button[data-type]');
      if(!button||!context||busy||pending||operating)return;
      filterType=button.dataset.type;
      render(context.snapshot);
    });
  }
  function render(snapshot){
    if(pending||operating)return;
    renderStopResult(snapshot);
    const filters=$('.type-filter');
    if(filters)filters.hidden=context.config?.showFilters===false;
    const v=DockerWidgetModel.view(snapshot,{...context.config,type:filterType??context.config?.type});
    document.querySelectorAll('[data-type]').forEach(b=>{const selected=b.dataset.type===(filterType??context.config?.type??'all');b.classList.toggle('selected',selected);b.setAttribute('aria-pressed',selected);});
    $('#title').textContent=context.title||(v.project==='*'?'Docker 容器':v.project||'独立容器');
    $('#context').textContent=snapshot?.context||'';
    $('#updated').textContent=snapshot?.at?`更新 ${new Date(snapshot.at).toLocaleTimeString()}${context.preview?' · 模拟':''}`:'等待首次采集';
    if(v.error||v.pending){$('#content').innerHTML=`<p class="message ${v.error?'alert':''}">${esc(v.error||'正在采集本机容器状态…')}</p>`;return;}
    const groups=new Map();for(const r of v.visible){const key=r.project||'';if(!groups.has(key))groups.set(key,[]);groups.get(key).push(r);}
    const rows=[...groups].map(([project,rows])=>{
      const count=v.rows.filter(r=>(r.project||'')===project&&active(r)).length;
      return `<section class="project"><div class="project-head">${project?`<button class="fold" data-fold="${esc(project)}" aria-expanded="${!collapsed.has(project)}" aria-label="${collapsed.has(project)?'展开':'收起'} ${esc(project)}">${collapsed.has(project)?'▸':'▾'}</button><button class="object-link" data-open-project="${esc(project)}">${esc(project)}</button><button data-project="${esc(project)}" ${context.preview||!count?'disabled':''} aria-label="停止项目 ${esc(project)} 的全部容器">停止全部${count?' · '+count:''}</button>`:'<strong>独立容器</strong>'}</div>${project&&collapsed.has(project)?'':rows.map(r=>`<div class="row"><button class="object-link" data-open-container="${esc(r.id)}"><strong>${esc(r.name)}</strong><small class="${['healthy','error','stale','unknown'].includes(r.status)?r.status:'unknown'}">${esc(r.summary)}</small></button>${active(r)?`<button type="button" data-stop="${esc(r.id)}" ${context.preview?'disabled':''} aria-label="停止容器 ${esc(r.name)}">停止</button>`:''}</div>`).join('')}</section>`;
    }).join('');
    const html=`<div class="overview"><strong>${v.running}<small> / ${v.rows.length} 运行</small></strong><span class="${v.issues?'alert':''}">● ${v.issues} 异常</span></div><div class="rows">${rows||`<p class="empty">${v.rows.length?'当前没有异常容器':'此范围暂无容器'}</p>`}</div>`;
    if($('#content').innerHTML!==html){
      const focused=document.activeElement;
      const restore=!!returnTarget && $('#content').contains(focused) && focused.dataset[returnTarget.key]===returnTarget.value;
      $('#content').innerHTML=html;
      if(restore)restoreTrigger();
    }
  }
  function renderStopResult(snapshot){
    if(!stopResult)return;
    stopResult=DockerWidgetModel.reconcileStopResult(stopResult,snapshot);
    if(!stopResult){result.textContent='';return;}
    const failures=stopResult.results.filter(row=>!row.stopped),success=stopResult.results.length-failures.length;
    result.dataset.state=failures.length?'warning':'success';
    result.innerHTML=`<strong>${success} 个已停止${failures.length?'，'+failures.length+' 个未确认停止':''}</strong>${failures.length?`<ul>${failures.map(row=>`<li>${esc(row.name)}：${esc(row.error)}</li>`).join('')}</ul>`:''}`;
  }
  async function refresh(){if(!context||context.preview||busy||pending||operating)return;busy=true;try{context.snapshot=await FlowHubWidget.invoke({action:'snapshot'});render(context.snapshot);}catch(e){render({...context.snapshot,error:e.message});}finally{busy=false;}}
  function dismiss(){
    pending=null;
    confirm.close();
    render(context.snapshot);
    restoreTrigger();
  }
  function restoreTrigger(){
    // A snapshot can replace the original row, or remove it after a stop.
    const target=Array.from($('#content').querySelectorAll('[data-project],[data-stop]'))
      .find(button=>!button.disabled&&button.dataset[returnTarget.key]===returnTarget.value);
    (target||$('.card-title')).focus({preventScroll:true});
  }
  async function prepare(request){
    if(context.preview||busy||pending||operating)return;
    returnTarget=request.scope==='container'?{key:'stop',value:request.id}:{key:'project',value:request.project};
    busy=true;stopResult=null;result.dataset.state='pending';result.textContent='正在核对停止目标…';
    try{const plan=await FlowHubWidget.invoke({action:'stop_preview',context:context.snapshot.context,...request});
      if(plan.snapshot){context.snapshot=plan.snapshot;render(context.snapshot);}
      if(!plan.targets?.length){result.dataset.state='success';result.textContent='目标已停止，无需重复操作。';return;}
      pending={...request,context:plan.context,ids:plan.targets.map(r=>r.id)};result.textContent='';
      confirm.innerHTML=`<h2 id="confirm-title">${request.scope==='project'?'停止整个项目？':'停止容器？'}</h2><p>${esc(plan.context)} · ${plan.targets.length} 个容器<br>保留容器、网络和数据卷。</p><ul>${plan.targets.map(r=>`<li>${esc(r.name)}</li>`).join('')}</ul><div class="confirm-actions"><button id="cancel">取消</button><button id="execute" class="danger">确认停止</button></div>`;
      $('#cancel').onclick=dismiss;$('#execute').onclick=execute;confirm.showModal();$('#cancel').focus();
    }catch(e){result.dataset.state='warning';result.textContent=e.message;}finally{busy=false;}
  }
  async function execute(){
    if(!pending||operating)return;const request=pending;operating=true;confirm.focus();$('#execute').disabled=true;$('#cancel').disabled=true;$('#execute').textContent='停止中…';
    try{const response=await FlowHubWidget.invoke({action:'stop_confirm',...request,confirmed:true});context.snapshot=response.snapshot;
      stopResult={context:request.context,at:response.snapshot.at,results:response.results};
    }catch(e){result.dataset.state='warning';result.textContent=e.message;}finally{operating=false;dismiss();await refresh();}
  }
  $('#content').onclick=e=>{const b=e.target.closest('button');if(!b||b.disabled||pending||operating)return;if(b.dataset.stop)prepare({scope:'container',id:b.dataset.stop});else if(b.dataset.project)prepare({scope:'project',project:b.dataset.project});else if(b.dataset.openContainer)navigate({kind:'container',id:b.dataset.openContainer});else if(b.dataset.openProject)navigate({kind:'project',project:b.dataset.openProject});else if(b.dataset.fold){collapsed.has(b.dataset.fold)?collapsed.delete(b.dataset.fold):collapsed.add(b.dataset.fold);render(context.snapshot);}};
  FlowHubWidget.onInit(data=>{const previous=context?.snapshot;context={...data,snapshot:previous?.at>data.snapshot?.at?previous:data.snapshot};render(context.snapshot);if(!data.editorPreview||!previous)refresh();});
  setInterval(()=>{if(!document.hidden)refresh();},5000);
})();
