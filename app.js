
const root=document.querySelector('#app');
const el=(tag,txt='',cls='')=>{const n=document.createElement(tag);if(txt)n.textContent=txt;if(cls)n.className=cls;return n};
const button=(txt,fn,cls='')=>{const n=el('button',txt,cls);n.onclick=fn;return n};
const panel=()=>{const p=el('section','','panel');root.append(p);return p};
const stack=p=>{const d=el('div','','stack');p.append(d);return d};
const progress=(p,n,max)=>{const a=el('progress');a.max=max;a.value=n;p.append(a)};
const shuffle=list=>{const a=[...list];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
const date=n=>new Date(n).toLocaleString('es-ES',{dateStyle:'short',timeStyle:'short'});
const uid=()=>crypto.randomUUID();
const modes={ordered:'Estudio en orden',random:'Test aleatorio',smart:'Test inteligente',pending:'Preguntas pendientes',errors:'Repaso de errores',exam:'Simulacro',topic:'Estudio por tema'};
let bank=[],topics=[],hints=[],auth,db,api,user=null,unsubscribe=null,records={},active=null,view='loading',timer=null,ready=false,sync='Conectando…',pendingWrites=false,fromCache=false,authBusy=false,epoch=0;
function base(){
  clearInterval(timer);root.replaceChildren();
  const head=el('header');head.append(el('div','PREPARACIÓN SCS','eyebrow'),el('h1','Celador/a'),el('div','Personal estatutario · Estabilización 2022 · 300 preguntas','sub'));
  if(user){
    const row=el('div','','between account');row.append(el('strong',user.displayName||'Estudiante'),button('Cerrar sesión',logout));
    head.append(row);
    const st=el('div',sync,'sync');st.id='sync';st.setAttribute('role','status');head.append(st);
  }
  root.append(head);
}
function setSync(t){sync=t;const n=document.getElementById('sync');if(n)n.textContent=t}
function updateSync(){
  if(!navigator.onLine||fromCache)setSync(pendingWrites?'Sin conexión · cambios pendientes de sincronizar':'Sin conexión o datos en caché');
  else setSync(pendingWrites?'Guardando en la nube…':'Sincronizado con Firebase');
}
function footer(){
  const f=el('footer','Herramienta independiente de estudio. Las respuestas son las del certificado definitivo de 2023; las ayudas son didácticas, no protocolos asistenciales vigentes. ');
  const a=el('a','Certificado oficial');a.href='https://www3.gobiernodecanarias.org/sanidad/scs/content/54c5ec1f-a622-11ee-9983-4bf17d6919d2/4.%20Certificaci%C3%B3n%20repertorio%20definitivo%20Celador.pdf';a.target='_blank';a.rel='noopener';f.append(a);root.append(f);
}
function login(message=''){
  view='login';base();const p=panel();
  p.append(el('h2','Tu estudio, en todos tus dispositivos'),el('p','Identifícate con tu cuenta de Google. No necesitas crear una contraseña para esta aplicación. Tus estadísticas se guardan en una cuenta privada.'));
  const b=button('Continuar con Google',async()=>{
    if(authBusy)return;authBusy=true;b.disabled=true;b.textContent='Abriendo Google…';
    try{const provider=new api.GoogleAuthProvider();provider.setCustomParameters({prompt:'select_account'});await api.signInWithPopup(auth,provider)}
    catch(e){login('No se pudo iniciar sesión: '+(e.code||e.message)+'. Abre la app directamente en Chrome o Safari y permite la ventana de Google.')}
    finally{authBusy=false}
  },'primary google');p.append(b);
  if(message)p.append(el('p',message,'notice'));
  p.append(el('small','Usa la misma cuenta en el móvil y el portátil. Se guardan tus sesiones, respuestas y fechas en Firestore (Madrid). En dispositivos compartidos, cierra sesión al terminar.'));
  footer();
}
async function logout(){
  if(pendingWrites&&!confirm('Hay cambios pendientes de sincronizar. Es preferible esperar a que se guarden antes de cerrar sesión. ¿Cerrar igualmente?'))return;
  try{await api.signOut(auth)}catch(e){alert('No se pudo cerrar sesión: '+e.message)}
}
const collectionRef=()=>api.collection(db,'users',user.uid,'sessions');
const docRef=id=>api.doc(db,'users',user.uid,'sessions',id);
function isValid(s){
  return s&&typeof s.id==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(s.id)&&Object.hasOwn(modes,s.mode)&&Array.isArray(s.ids)&&s.ids.length>0&&s.ids.length<=300&&new Set(s.ids).size===s.ids.length&&s.ids.every(n=>Number.isInteger(n)&&n>=1&&n<=300)&&s.answers&&typeof s.answers==='object'&&Number.isInteger(s.i)&&s.i>=0&&s.i<s.ids.length&&Number.isFinite(s.created)&&Number.isFinite(s.updated);
}
function clean(s){
  const ans={};for(const id of s.ids){const a=s.answers[id];if(a&&Number.isInteger(a.choice)&&a.choice>=0&&a.choice<=3&&Number.isFinite(a.at))ans[id]={choice:a.choice,at:a.at}}
  const out={id:s.id,mode:s.mode,ids:s.ids.slice(),i:s.i,answers:ans,created:s.created,updated:s.updated,done:!!s.done,topic:Number.isInteger(s.topic)&&s.topic>=1&&s.topic<=topics.length?s.topic:0,deadline:Number.isFinite(s.deadline)?s.deadline:0};return out;
}
function attach(u){
  const token=++epoch;if(unsubscribe)unsubscribe();unsubscribe=null;
  user=u;records={};active=null;ready=false;pendingWrites=false;fromCache=false;
  if(!u){login();return}
  view='loading';base();panel().append(el('p','Recuperando tu progreso de Firebase…'));
  unsubscribe=api.onSnapshot(collectionRef(),{includeMetadataChanges:true},snap=>{
    if(token!==epoch)return;
    const next={};snap.forEach(d=>{const s={...d.data(),id:d.id};if(isValid(s))next[d.id]=clean(s)});
    records=next;fromCache=snap.metadata.fromCache;pendingWrites=snap.metadata.hasPendingWrites;updateSync();
    if(!ready){if(fromCache&&navigator.onLine&&Object.keys(next).length===0)return;ready=true;home();return}
    if(view==='home')home();
    else if(view==='topics')topicsMenu();
    else if(view==='stats')statsPage();
    else if(view==='session'&&active){
      if(records[active.id]){
        const v=records[active.id];
        const changed=v.done!==active.done||JSON.stringify(v.answers)!==JSON.stringify(active.answers);
        // Keep this device's navigation position while the session is open.
        active={...v,i:Math.min(active.i,v.ids.length-1)};
        if(changed)render();
      }else if(!fromCache&&!pendingWrites){active=null;home()}
    }
  },e=>{if(token!==epoch)return;setSync('Error de sincronización: '+(e.code||e.message));if(!ready){view='loading';base();const p=panel();p.append(el('h2','No se han podido cargar tus datos'),el('p',e.code||e.message),button('Reintentar',()=>attach(u),'primary'),button('Cerrar sesión',logout))}});
}
function write(id,patch){
  if(!user)return;
  const token=epoch;setSync('Guardando en la nube…');pendingWrites=true;
  api.setDoc(docRef(id),patch,{merge:true}).catch(e=>{if(token===epoch){setSync('Error al guardar: '+(e.code||e.message));alert('No se ha podido guardar en Firebase. '+(e.code||e.message)+'. Exporta una copia de seguridad si es necesario.')}})
}
function change(patch){
  if(!active)return;
  patch.updated=Date.now();
  active={...active,...patch,answers:{...active.answers,...(patch.answers||{})}};
  records[active.id]=active;
  write(active.id,patch);
}
function allStats(){
  let count=0,correct=0;const by={},last={};
  for(const s of Object.values(records)){
    if(s.mode==='exam'&&!s.done)continue;
    for(const [id,a] of Object.entries(s.answers)){
      const q=bank[Number(id)-1];if(!q)continue;
      const good=a.choice===q.answer;
      count++;if(good)correct++;
      const x=by[id]||(by[id]={attempts:0,correct:0,failures:0});
      x.attempts++;if(good)x.correct++;else x.failures++;
      const stamp=a.at+':'+s.id;
      if(!last[id]||a.at>last[id].at||(a.at===last[id].at&&stamp>last[id].stamp))last[id]={at:a.at,stamp,good};
    }
  }
  return {count,correct,by,seen:Object.keys(by).length,errors:Object.keys(last).filter(id=>!last[id].good).map(Number)};
}
function pendingList(list=bank){const s=allStats();return list.filter(q=>!s.by[q.id])}
function errorsList(list=bank){const s=allStats(),set=new Set(s.errors);return list.filter(q=>set.has(q.id))}
function smartList(list,n){const st=allStats(),set=new Set(st.errors);const rank=a=>shuffle(a).sort((a,b)=>(st.by[b.id]?.failures||0)-(st.by[a.id]?.failures||0));return [...shuffle(list.filter(q=>!st.by[q.id])),...rank(list.filter(q=>set.has(q.id))),...rank(list.filter(q=>st.by[q.id]&&!set.has(q.id)))].slice(0,n)}
const drafts=(filter=()=>true)=>Object.values(records).filter(s=>!s.done&&filter(s)).sort((a,b)=>b.updated-a.updated);
function label(s){return s.topic?'Tema '+s.topic+' · '+modes[s.mode]:modes[s.mode]}
function home(){
  if(!user)return;view='home';active=null;base();const p=panel(),st=allStats();
  p.append(el('h2','Tu preparación'),el('div',st.seen+' / 300','score'),el('p','Preguntas distintas practicadas'),el('small',(300-st.seen)+' pendientes · '+st.errors.length+' errores pendientes'));progress(p,st.seen,300);
  const g=el('div','','grid');p.append(g);
  g.append(button('Estudiar por temas',topicsMenu,'primary'),button('Estudiar en orden',()=>orderedMenu()),button('Practicar pendientes ('+(300-st.seen)+')',()=>choosePool('pending',pendingList()),'primary'),button('Test inteligente',()=>config('smart')),button('Realizar test',()=>config('random')),button('Simulacro de examen',()=>config('exam')),button('Repasar errores ('+st.errors.length+')',()=>choosePool('errors',errorsList())),button('Estadísticas',statsPage));
  const open=drafts();
  if(open.length){const d=panel();d.append(el('h2','Continuar sesión'));for(const s of open.slice(0,8)){const b=button(label(s)+' · '+(s.i+1)+'/'+s.ids.length,()=>resume(s.id));b.style.width='100%';b.style.margin='5px 0';d.append(b)}if(open.length>8)d.append(button('Ver todas las sesiones',sessionsPage))}
  footer();
}
function sessionsPage(){
  view='sessions';base();const p=panel();p.append(el('h2','Sesiones pendientes'));const g=stack(p);
  for(const s of drafts())g.append(button(label(s)+' · '+(s.i+1)+'/'+s.ids.length+' · '+date(s.updated),()=>resume(s.id)));
  g.append(button('Volver',home))
}
function orderedMenu(){
  view='menu';base();const p=panel();p.append(el('h2','Estudio en orden'),el('p','Mantén tus sesiones anteriores o empieza una nueva desde la pregunta 1.'));
  const g=stack(p);for(const s of drafts(s=>s.mode==='ordered'&&!s.topic))g.append(button('Continuar desde la pregunta '+(s.i+1)+' · '+Object.keys(s.answers).length+' respondidas',()=>resume(s.id),'primary'));
  g.append(button('Comenzar desde la pregunta 1',()=>start('ordered',bank)),button('Volver',home))
}
function choosePool(mode,list,topic=0){
  if(list.length)return start(mode,list,topic);
  view='menu';base();const p=panel();p.append(el('h2','¡Sin preguntas pendientes!'),el('p','No hay preguntas disponibles en esta selección.'),button('Volver',topic?()=>topicMenu(topic):home))
}
function config(mode,topic=0){
  view='config';base();const p=panel(),list=topic?topics[topic-1].ids.map(id=>bank[id-1]):bank;
  p.append(el('h2',modes[mode]),el('p',mode==='exam'?'Corrección al finalizar. Duración configurable; puntuación bruta sin penalización.':mode==='smart'?'Prioriza preguntas nuevas, errores pendientes y más fallos registrados.':'Selecciona la cantidad de preguntas.'));
  const n=el('select');n.setAttribute('aria-label','Número de preguntas');
  [...new Set([10,25,50,100,300].filter(x=>x<=list.length).concat(list.length))].sort((a,b)=>a-b).forEach(v=>{const o=el('option',v+' preguntas');o.value=v;n.append(o)});
  n.value=String(mode==='exam'&&list.length>=50?50:Math.min(10,list.length));p.append(n);
  const mins=el('input');mins.type='number';mins.value='60';mins.min=1;mins.max=300;
  if(mode==='exam'){const l=el('label',' Minutos: ');l.append(mins);p.append(l)}
  const g=stack(p);g.append(button('Empezar',()=>{const m=Number(mins.value);if(mode==='exam'&&(!Number.isInteger(m)||m<1||m>300)){alert('Introduce entre 1 y 300 minutos.');return}const sel=mode==='smart'?smartList(list,Number(n.value)):shuffle(list).slice(0,Number(n.value));start(mode,sel,topic,m)},'primary'),button('Volver',topic?()=>topicMenu(topic):home));
}
function topicsMenu(){
  view='topics';base();const p=panel(),st=allStats();p.append(el('h2','Estudiar por temas'),el('p','13 bloques didácticos clasificados por contenido del repertorio. Cada pregunta pertenece a un solo bloque.'));
  for(const t of topics){const list=t.ids,seen=list.filter(id=>st.by[id]).length,err=list.filter(id=>st.errors.includes(id)).length;const a=el('div','','topic-item');a.append(button(t.id+'. '+t.title,()=>topicMenu(t.id)),el('p',seen+'/'+list.length+' practicadas · '+(list.length-seen)+' pendientes · '+err+' errores'));progress(a,seen,list.length);const d=drafts(s=>s.topic===t.id);if(d.length)a.append(el('small',d.length+' sesión(es) pendiente(s)'));p.append(a)}
  p.append(button('Volver',home));
}
function topicMenu(id){
  view='topic';base();const p=panel(),t=topics[id-1],list=t.ids.map(n=>bank[n-1]),st=allStats(),seen=list.filter(q=>st.by[q.id]).length;p.append(el('h2',t.title),el('p',seen+' / '+list.length+' practicadas'));progress(p,seen,list.length);
  const g=stack(p);for(const s of drafts(s=>s.topic===id))g.append(button('Continuar · '+modes[s.mode]+' · pregunta '+(s.i+1)+'/'+s.ids.length,()=>resume(s.id),'primary'));
  g.append(button('Estudiar todas en orden ('+list.length+')',()=>start('topic',list,id)),button('Test aleatorio del tema',()=>config('random',id)),button('Test inteligente del tema',()=>config('smart',id)));
  const pend=pendingList(list),errs=errorsList(list),pb=button('Practicar pendientes ('+pend.length+')',()=>choosePool('pending',pend,id)),eb=button('Repasar errores ('+errs.length+')',()=>choosePool('errors',errs,id));pb.disabled=!pend.length;eb.disabled=!errs.length;g.append(pb,eb,button('Ver todos los temas',topicsMenu),button('Inicio',home));
}
function start(mode,list,topic=0,minutes=60){
  if(!list.length||!user)return;
  const now=Date.now();active={id:uid(),mode,ids:list.map(q=>q.id),i:0,answers:{},created:now,updated:now,done:false,topic,deadline:mode==='exam'?now+minutes*60000:0};
  records[active.id]=active;write(active.id,active);render();
}
function resume(id){
  if(!records[id]){home();return}
  active={...records[id],answers:{...records[id].answers}};
  if(active.done)result(active);else render();
}
function render(){
  if(!active)return home();if(active.done)return result(active);
  view='session';base();const s=active,q=bank[s.ids[s.i]-1],p=panel();
  const t=el('div','','top');t.append(el('span','Pregunta '+(s.i+1)+' / '+s.ids.length),el('span','Original nº '+q.id));p.append(t,el('small',label(s)+' · '+Object.keys(s.answers).length+' respondidas'));progress(p,s.i+1,s.ids.length);
  if(s.mode==='exam'){
    const c=el('p','','clock');p.append(c);const tick=()=>{const left=Math.max(0,Math.ceil((s.deadline-Date.now())/1000));c.textContent='Tiempo restante: '+Math.floor(left/60)+':'+String(left%60).padStart(2,'0');if(!left&&active?.id===s.id&&!active.done)finish(true)};
    timer=setInterval(tick,1000);tick();if(active.done)return;
  }
  p.append(el('h2',q.question));
  if(s.mode!=='exam'){
    const h=el('div','','study-help');h.hidden=true;h.id='hint';h.append(el('strong','Cómo razonarla o recordarla'),el('p',hints[q.id-1]),el('small','Basado en la clave del repertorio, no en instrucciones asistenciales.'));
    const b=button('Ver ayuda para recordar',()=>{h.hidden=!h.hidden;b.textContent=h.hidden?'Ver ayuda para recordar':'Ocultar ayuda';b.setAttribute('aria-expanded',String(!h.hidden))});b.setAttribute('aria-expanded','false');b.setAttribute('aria-controls','hint');p.append(b,h)
  }
  const answer=s.answers[q.id]?.choice;
  for(let i=0;i<4;i++){const b=button('ABCD'[i]+'. '+q.options[i],()=>{
    if(!active||active.id!==s.id||active.done)return;
    if(active.mode!=='exam'&&active.answers[q.id])return;
    if(active.mode==='exam'&&Date.now()>=active.deadline){finish(true);return}
    change({answers:{[q.id]:{choice:i,at:Date.now()}}});render()
  },'option');
    if(answer!==undefined){if(s.mode==='exam'){if(answer===i)b.classList.add('selected')}else{b.disabled=true;if(i===q.answer)b.classList.add('correct');else if(i===answer)b.classList.add('wrong')}}p.append(b)}
  if(s.mode!=='exam'&&answer!==undefined)p.append(el('p',answer===q.answer?'Correcto':'Incorrecto · respuesta correcta: '+'ABCD'[q.answer],answer===q.answer?'good':'bad'));
  const nav=el('div','','nav');if(s.i>0)nav.append(button('Anterior',()=>{change({i:s.i-1});render()}));
  nav.append(button(s.i===s.ids.length-1?'Finalizar':'Siguiente',()=>{if(s.i===s.ids.length-1)finish();else{change({i:s.i+1});render()}},'primary'));p.append(nav);
  const g=stack(p);g.append(button('Guardar y salir',()=>{const topic=s.topic;active=null;topic?topicMenu(topic):home()}),button('Terminar sesión',()=>finish()));
}
function score(s){let good=0,bad=0;for(const id of s.ids){const a=s.answers[id];if(a){if(a.choice===bank[id-1].answer)good++;else bad++}}return{good,bad,blank:s.ids.length-good-bad}}
function finish(expired=false){
  if(!active||active.done)return;
  if(!expired&&!confirm('¿Finalizar esta sesión? Las preguntas no contestadas quedarán en blanco.'))return;
  change({done:true});result(active);
}
function result(s){
  view='result';base();const p=panel(),v=score(s);p.append(el('h2','Resultado · '+label(s)),el('div',v.good+' / '+s.ids.length,'score'),el('p',v.bad+' errores · '+v.blank+' en blanco'),el('p','Aciertos: '+Math.round(100*v.good/s.ids.length)+' % (sin penalización)'));
  if(s.mode==='exam')p.append(el('small','Puntuación orientativa, no es una calificación oficial.'));
  for(const id of s.ids){const q=bank[id-1],a=s.answers[id];if(a?.choice===q.answer)continue;const d=el('details');d.append(el('summary','Pregunta '+id+' · '+(a?'Incorrecta':'Sin responder')),el('p',q.question),el('p','Tu respuesta: '+(a?q.options[a.choice]:'—')),el('p','Correcta: '+q.options[q.answer],'good'),el('p',hints[id-1]));p.append(d)}
  const g=stack(p);if(s.topic)g.append(button('Volver al tema',()=>{active=null;topicMenu(s.topic)},'primary'));g.append(button('Volver al inicio',home,'primary'))
}
function statsPage(){
  view='stats';base();const p=panel(),st=allStats();p.append(el('h2','Estadísticas'));
  const m=el('div','','metrics');for(const [v,k] of [[st.seen+'/300','Practicadas'],[st.count,'Respuestas'],[st.count?Math.round(st.correct*100/st.count)+' %':'0 %','Precisión'],[st.errors.length,'Errores pendientes']]){const a=el('div','','metric');a.append(el('b',String(v)),el('small',k));m.append(a)}p.append(m,el('p',st.correct+' aciertos · '+(st.count-st.correct)+' fallos'),button('Progreso por temas',topicsMenu));
  p.append(el('h3','Últimas sesiones finalizadas'));
  const history=Object.values(records).filter(s=>s.done).sort((a,b)=>b.updated-a.updated);
  if(!history.length)p.append(el('small','Todavía no hay sesiones finalizadas.'));
  for(const s of history.slice(0,30)){const v=score(s);const b=button(date(s.updated)+' · '+label(s)+' · '+v.good+'/'+s.ids.length,()=>resume(s.id));b.style.width='100%';b.style.margin='5px 0';p.append(b)}
  const g=stack(p);g.append(button('Exportar copia de seguridad',backup),button('Importar copia de seguridad',importMenu),button('Reiniciar estadísticas',reset,'danger'),button('Volver',home));
}
function backup(){
  const blob=new Blob([JSON.stringify({repertorio:'celador-scs-2022-v1',sessions:Object.values(records)},null,2)],{type:'application/json'});const url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download='celador-scs-estadisticas.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000)
}
function importMenu(){
  view='import';base();const p=panel();p.append(el('h2','Importar copia'),el('p','Se añaden las sesiones nuevas y se conservan las existentes. No se cuentan dos veces las sesiones con el mismo identificador.'));
  const input=el('input');input.type='file';input.accept='.json,application/json';p.append(input);
  const msg=el('p');p.append(msg,button('Importar',async()=>{
    try{
      if(!input.files[0])throw Error('Selecciona el archivo.');
      const data=JSON.parse(await input.files[0].text());if(data.repertorio!=='celador-scs-2022-v1'||!Array.isArray(data.sessions)||data.sessions.length>10000||!data.sessions.every(isValid))throw Error('Copia incompatible o no válida.');
      const unique=new Map(data.sessions.map(s=>[s.id,clean(s)]));
      const list=[...unique.values()].filter(s=>!records[s.id]);
      if(!confirm('¿Añadir '+list.length+' sesiones?'))return;
      for(const s of list){records[s.id]=s;write(s.id,s)}
      msg.textContent='Importación en curso de sincronización. No cierres la página hasta que figure sincronizada.';
    }catch(e){msg.textContent=e.message}
  },'primary'),button('Volver',statsPage))
}
async function reset(){
  if(!navigator.onLine||pendingWrites||fromCache){alert('Conéctate y espera a que se sincronicen todos los cambios.');return}
  if(!confirm('¿Eliminar todo tu progreso de Celador en la nube y en tus dispositivos? Cierra antes las sesiones de la app en otros dispositivos. Esta acción no se puede deshacer.'))return;
  try{
    const snap=await api.getDocsFromServer(collectionRef());
    const docs=snap.docs;
    for(let i=0;i<docs.length;i+=400){const batch=api.writeBatch(db);for(const d of docs.slice(i,i+400))batch.delete(d.ref);await batch.commit()}
    home()
  }catch(e){alert('No se pudo completar el reinicio: '+e.message)}
}
async function init(){
  try{
    const [q,study,fa,au,fs]=await Promise.all([
      fetch('questions.json').then(r=>{if(!r.ok)throw Error('No se pudieron cargar las preguntas');return r.json()}),
      fetch('study.json').then(r=>{if(!r.ok)throw Error('No se pudieron cargar las ayudas');return r.json()}),
      import('https://www.gstatic.com/firebasejs/13.5.0/firebase-app.js'),
      import('https://www.gstatic.com/firebasejs/13.5.0/firebase-auth.js'),
      import('https://www.gstatic.com/firebasejs/13.5.0/firebase-firestore.js')
    ]);
    bank=q;topics=study.topics;hints=study.hints;
    if(bank.length!==300||bank.some((x,i)=>x.id!==i+1||x.options.length!==4||x.answer<0||x.answer>3)||hints.length!==300||new Set(topics.flatMap(t=>t.ids)).size!==300)throw Error('Banco de preguntas no válido');
    const app=fa.initializeApp({apiKey:'AIzaSyCrjdwLq8ax0qyvl4yrrjwAWFq6abeV56k',authDomain:'celador-scs.firebaseapp.com',projectId:'celador-scs',storageBucket:'celador-scs.firebasestorage.app',messagingSenderId:'609169174688',appId:'1:609169174688:web:17f1c9ce0d6f00578a19c5'});
    api={...au,...fs};auth=au.getAuth(app);
    try{db=fs.initializeFirestore(app,{localCache:fs.persistentLocalCache({tabManager:fs.persistentMultipleTabManager()})})}catch{db=fs.getFirestore(app)}
    au.onAuthStateChanged(auth,attach,e=>login('Error de autenticación: '+e.message));
    window.addEventListener('online',updateSync);window.addEventListener('offline',updateSync);
    if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
  }catch(e){root.replaceChildren();const p=panel();p.append(el('h2','No se pudo iniciar la aplicación'),el('p',e.message||String(e)),button('Reintentar',()=>location.reload(),'primary'))}
}
init();
