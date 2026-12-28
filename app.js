"use strict";
/* =====================================================================
   Sherlock Paws · app.js
   Lo usan index.html (voluntarios) y reportar.html (público, SP_PUBLICO)
   ===================================================================== */
const PUBLICO = !!window.SP_PUBLICO;

const CFG = Object.assign({
  SUPABASE_URL:"", SUPABASE_ANON_KEY:"", CIUDAD:"Querétaro", CENTRO:[20.5888,-100.3899], ZOOM:12,
  CAJA_BUSQUEDA:[-100.62,20.85,-100.12,20.40],
  RADIO_POR_TAMANO:{ perro:{mini:1,chico:1.5,mediano:2.5,grande:4}, gato:{mini:0.3,chico:0.5,mediano:0.8,grande:1} },
  CRECIMIENTO_DIARIO:0.10, FACTOR_MAXIMO:3, DIAS_MAX_COINCIDENCIA:90,
  COMPARAR_FOTOS:true,
  CAPTURAS_PARA:"voluntarios",    // "voluntarios" o "admins"
  IA_PARA:"voluntarios"           // quién ve el botón "Mejorar con IA": "voluntarios", "admins" o "nadie"
}, window.SP_CONFIG || {});
// Compatibilidad con config.js de la versión 1 (radios sin especie)
if(typeof CFG.RADIO_POR_TAMANO.mini === "number"){
  CFG.RADIO_POR_TAMANO = { perro:CFG.RADIO_POR_TAMANO, gato:{mini:0.3,chico:0.5,mediano:0.8,grande:1} };
}

const ESPECIES = { perro:{label:"Perro", em:"🐕"}, gato:{label:"Gato", em:"🐈"} };
const TAM = {
  perro:{
    mini:    {label:"Mini",    desc:"menos de 5 kg · chihuahua, pomerania"},
    chico:   {label:"Chico",   desc:"5–10 kg · schnauzer mini, poodle"},
    mediano: {label:"Mediano", desc:"10–25 kg · beagle, mestizo típico"},
    grande:  {label:"Grande",  desc:"más de 25 kg · pastor, labrador"}
  },
  gato:{
    mini:    {label:"Gatito",  desc:"cachorro, menos de 6 meses"},
    chico:   {label:"Chico",   desc:"adulto pequeño o delgado"},
    mediano: {label:"Mediano", desc:"adulto promedio"},
    grande:  {label:"Grande",  desc:"adulto grande · maine coon"}
  }
};
const ORDEN_TAM = ["mini","chico","mediano","grande"];
const TIPOS = {
  perdido:   {label:"Perdido",       verbo:"se perdió",       pin:"perdido"},
  visto:     {label:"Visto",         verbo:"lo viste",        pin:"visto"},
  resguardo: {label:"En resguardo",  verbo:"lo encontraron",  pin:"resguardo"}
};
const RAZAS_BASE = {
  perro:["Mestizo / criollo","Akita","Basset hound","Beagle","Bichón frisé","Bichón maltés","Border collie","Boston terrier","Bóxer","Bull terrier","Bulldog francés","Bulldog inglés",
    "Cane corso","Chihuahua","Chow chow","Cocker spaniel","Corgi","Dachshund (salchicha)","Dálmata","Doberman","Fox terrier","Galgo","Golden retriever","Gran danés","Husky siberiano",
    "Jack Russell terrier","Labrador","Pastor alemán","Pastor australiano","Pastor belga","Pequinés","Pinscher","Pitbull","Pomerania","Poodle / french poodle","Pug","Rottweiler",
    "San Bernardo","Schnauzer","Shar pei","Shiba inu","Shih Tzu","Weimaraner","Xoloitzcuintle","Yorkshire terrier"],
  gato:["Doméstico / mestizo","Angora turco","Azul ruso","Bengalí","Bombay","Británico de pelo corto","Esfinge","Himalayo","Maine coon","Persa","Ragdoll","Scottish fold","Siamés"]
};
const RAZAS = { perro:RAZAS_BASE.perro.slice().sort((a,b)=>a.localeCompare(b,"es")), gato:RAZAS_BASE.gato.slice().sort((a,b)=>a.localeCompare(b,"es")) };
const MODO_DEMO = !(CFG.SUPABASE_URL && CFG.SUPABASE_ANON_KEY);

/* =====================================================================
   Utilidades
   ===================================================================== */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const hoyISO = () => { const d=new Date(); d.setMinutes(d.getMinutes()-d.getTimezoneOffset()); return d.toISOString().slice(0,10); };
function fechaLocal(iso){ const [y,m,d]=String(iso).slice(0,10).split("-").map(Number); return new Date(y,(m||1)-1,d||1); }
function diasDesde(iso){ return Math.max(0, Math.round((fechaLocal(hoyISO()) - fechaLocal(iso))/864e5)); }
function fmtFecha(iso){ return fechaLocal(iso).toLocaleDateString("es-MX",{day:"numeric",month:"short",year:"numeric"}); }
function haceTexto(iso){ const d=diasDesde(iso); return d===0?"hoy":d===1?"ayer":`hace ${d} días`; }
const esp = r => r.especie==="gato" ? "gato" : "perro";
const tamLabel = r => TAM[esp(r)][r.tamano]?.label || "";
const radioSugerido = (especie,tam) => (CFG.RADIO_POR_TAMANO[especie]||CFG.RADIO_POR_TAMANO.perro)[tam] || 1;
function radioEf(r){
  if(r.tipo==="resguardo") return Number(r.radio_km);       // el animal ya está resguardado: no se mueve
  const f=Math.min(1 + CFG.CRECIMIENTO_DIARIO*diasDesde(r.fecha_evento), CFG.FACTOR_MAXIMO);
  return Number(r.radio_km)*f;
}
function distKm(a,b){
  const R=6371, toR=x=>x*Math.PI/180;
  const dLa=toR(b.lat-a.lat), dLo=toR(b.lng-a.lng);
  const h=Math.sin(dLa/2)**2 + Math.cos(toR(a.lat))*Math.cos(toR(b.lat))*Math.sin(dLo/2)**2;
  return 2*R*Math.asin(Math.sqrt(h));
}
const fmtKm = k => k<1 ? `${Math.round(k*1000)} m` : `${k.toFixed(1)} km`;
function telWa(t){ let d=String(t||"").replace(/\D/g,""); if(!d) return ""; if(d.length===10) d="52"+d; return d; }
let toastT;
function toast(msg){ const t=$("#toast"); t.textContent=msg; t.classList.add("ver"); clearTimeout(toastT); toastT=setTimeout(()=>t.classList.remove("ver"),3600); }
function cargando(on,txt){ const c=$("#cargando"); c.textContent=txt||"Guardando…"; c.style.display=on?"flex":"none"; }
async function copiar(txt){
  try{ await navigator.clipboard.writeText(txt); return true; }
  catch(e){ const ta=document.createElement("textarea"); ta.value=txt; document.body.appendChild(ta); ta.select(); let ok=false; try{ ok=document.execCommand("copy"); }catch(_){} ta.remove(); return ok; }
}
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() :
  "10000000-1000-4000-8000-100000000000".replace(/[018]/g,c=>(c^crypto.getRandomValues(new Uint8Array(1))[0]&15>>c/4).toString(16)));

// Palabras clave de color/raza/señas
const STOP=new Set("de la el los las y con en un una unos unas color perro perra perrito perrita gato gata gatito gatita muy tiene lleva sin del al es su se le lo que por para como mas tipo poco algo esta este estaba trae".split(" "));
const SINON={marron:"cafe",chocolate:"cafe",cafecit:"cafe",cafe:"cafe",canel:"cafe",bayo:"cafe",dorad:"amarill",guer:"amarill",naranj:"amarill",crem:"blanc",hues:"blanc",plata:"gris",atigrad:"atigrad",manchad:"manch",pint:"manch",tricolor:"tricolor",carey:"tricolor"};
function tokens(txt){
  const out=new Set();
  String(txt||"").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"").split(/[^a-z0-9ñ]+/).forEach(w=>{
    if(w.length<3 || STOP.has(w)) return;
    let s=w.replace(/(es|s)$/,""); if(s.length>4) s=s.replace(/[ao]$/,"");
    out.add(SINON[s]||s);
  });
  return out;
}
// Comprime una imagen a JPEG (Blob)
function comprimir(file, maxDim, calidad){
  return new Promise((res,rej)=>{
    const url=URL.createObjectURL(file), img=new Image();
    img.onerror=()=>{ URL.revokeObjectURL(url); rej(new Error("Formato de imagen no compatible")); };
    img.onload=()=>{
      const k=Math.min(1, maxDim/Math.max(img.width,img.height)), c=document.createElement("canvas");
      c.width=Math.round(img.width*k); c.height=Math.round(img.height*k);
      c.getContext("2d").drawImage(img,0,0,c.width,c.height);
      URL.revokeObjectURL(url);
      c.toBlob(b=>b?res(b):rej(new Error("No se pudo comprimir")),"image/jpeg",calidad);
    };
    img.src=url;
  });
}
const blobADataURL = b => new Promise(r=>{ const fr=new FileReader(); fr.onload=()=>r(fr.result); fr.readAsDataURL(b); });
function cargarImagen(src, cors){
  return new Promise((res,rej)=>{ const i=new Image(); if(cors) i.crossOrigin="anonymous"; i.onload=()=>res(i); i.onerror=()=>rej(new Error("No se pudo cargar la foto")); i.src=src; });
}
function cargarScript(src){
  return new Promise((res,rej)=>{ const s=document.createElement("script"); s.src=src; s.onload=res; s.onerror=()=>rej(new Error("No cargó "+src)); document.head.appendChild(s); });
}
const conLimite = (p,ms) => Promise.race([p, new Promise((_,rej)=>setTimeout(()=>rej(new Error("tiempo agotado")),ms))]);

/* =====================================================================
   Huella de foto (IA en el navegador, gratis: MobileNet + TensorFlow.js)
   Convierte cada foto en 1280 números; fotos parecidas → números parecidos.
   ===================================================================== */
let _modelo=null;
function cargarModelo(){
  if(!_modelo){
    _modelo=(async()=>{
      if(!window.tf) await cargarScript("https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/dist/tf.min.js");
      if(!window.mobilenet) await cargarScript("https://cdn.jsdelivr.net/npm/@tensorflow-models/mobilenet@2.1.1/dist/mobilenet.min.js");
      return await window.mobilenet.load({version:2, alpha:1.0});
    })().catch(e=>{ _modelo=null; throw e; });
  }
  return _modelo;
}
async function huellaDeImagen(img){
  const m=await cargarModelo();
  const t=m.infer(img,true); const v=await t.data(); t.dispose();
  let n=0; for(const x of v) n+=x*x; n=Math.sqrt(n)||1;
  let mx=0; for(const x of v) mx=Math.max(mx,Math.abs(x/n));
  const q=new Int8Array(v.length); for(let i=0;i<v.length;i++) q[i]=Math.round((v[i]/n)/(mx||1)*127);
  let bin=""; for(let i=0;i<q.length;i++) bin+=String.fromCharCode(q[i]&255);
  return btoa(bin);
}
const _cacheH=new Map();
function decodHuella(b64){
  if(!b64) return null;
  if(_cacheH.has(b64)) return _cacheH.get(b64);
  try{ const s=atob(b64), a=new Int8Array(s.length); for(let i=0;i<s.length;i++) a[i]=(s.charCodeAt(i)<<24)>>24; _cacheH.set(b64,a); return a; }
  catch(e){ return null; }
}
function similitudFoto(a,b){
  const x=decodHuella(a), y=decodHuella(b); if(!x||!y||x.length!==y.length) return null;
  let d=0,nx=0,ny=0; for(let i=0;i<x.length;i++){ d+=x[i]*y[i]; nx+=x[i]*x[i]; ny+=y[i]*y[i]; }
  const cos=d/(Math.sqrt(nx*ny)||1);
  return Math.max(0, Math.min(1, (cos-0.55)/(0.92-0.55)));   // 0 = nada parecido · 1 = casi idéntico
}
async function huellaSegura(img){
  if(!CFG.COMPARAR_FOTOS) return null;
  try{ return await conLimite(huellaDeImagen(img), 30000); }
  catch(e){ console.warn("Huella no disponible:", e.message); return null; }
}

/* =====================================================================
   Almacenamiento: modo DEMO (navegador) o modo EQUIPO (Supabase)
   ===================================================================== */
const DemoStore = {
  _k:"sp_reportes_v1", _kd:"sp_descartes_v1",
  _leer(k){ try{ return JSON.parse(localStorage.getItem(k)||"[]"); }catch(e){ return []; } },
  _guardar(k,v){ try{ localStorage.setItem(k,JSON.stringify(v)); }catch(e){ throw new Error("El navegador no tiene espacio para guardar (modo demo). Conecta Supabase."); } },
  async iniciar(){ return {id:"demo", email:"modo demo"}; },
  async listar(){ return this._leer(this._k); },
  async crear(r){
    const arr=this._leer(this._k);
    const n=Object.assign({id:uuid(), created_at:new Date().toISOString(), created_by:"demo", estado:"activo", especie:"perro"}, r);
    try{ if(localStorage.getItem("sp_demo_prueba")==="1" && r.created_by!==null) n.estado="pendiente"; }catch(e){}   // simula el periodo de prueba
    arr.push(n); this._guardar(this._k,arr); return n;
  },
  async crearPublico(r){ const n=await this.crear(Object.assign({},r,{estado:"pendiente",created_by:null})); return n.id; },
  async actualizar(id,patch){
    const arr=this._leer(this._k), i=arr.findIndex(x=>x.id===id);
    if(i<0) throw new Error("No encontrado"); Object.assign(arr[i],patch); this._guardar(this._k,arr); return arr[i];
  },
  async borrar(id){ this._guardar(this._k, this._leer(this._k).filter(x=>x.id!==id)); },
  async subirFoto(blob){ return await blobADataURL(blob); },
  async borrarFoto(){},
  urlFoto(path){ return path || ""; },
  urlMini(path){ return path || ""; },
  async listarDescartes(){ return this._leer(this._kd); },
  async descartar(p,v){ const d=this._leer(this._kd); d.push({perdido_id:p,visto_id:v}); this._guardar(this._kd,d); },
  async esAdmin(){ try{ return localStorage.getItem("sp_demo_prueba")!=="1"; }catch(e){ return true; } },
  async esVoluntario(){ return true; },
  async leerConIA(){ throw new Error("La IA solo funciona con Supabase conectado (no en modo demo)."); },
  suscribir(){},
  async avisar(){},
  async salir(){}
};

const SupaStore = {
  sb:null, user:null,
  async iniciar(){
    // En el formulario público nunca se usa la sesión de un voluntario: siempre envía como anónimo
    this.sb = PUBLICO
      ? window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, {auth:{persistSession:false, autoRefreshToken:false, detectSessionInUrl:false, storageKey:"sp-publico"}})
      : window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY);
    if(PUBLICO) return null;
    const { data } = await this.sb.auth.getSession();
    this.user = data.session ? data.session.user : null;
    return this.user;
  },
  async entrar(email,pass){ const { data, error } = await this.sb.auth.signInWithPassword({email, password:pass}); if(error) throw error; this.user=data.user; return data.user; },
  async salir(){ await this.sb.auth.signOut(); this.user=null; },
  async listar(desde){
    let q=this.sb.from("sp_reportes").select("*");
    if(desde) q=q.gte("updated_at",desde);   // solo lo que cambió (ahorra datos)
    const { data, error } = await q.order("fecha_evento",{ascending:false}).limit(5000); if(error) throw error; return data;
  },
  async crear(r){ const { data, error } = await this.sb.from("sp_reportes").insert(r).select().single(); if(error) throw error; return data; },
  async crearPublico(r){
    const id=uuid();
    const { error } = await this.sb.from("sp_reportes").insert(Object.assign({}, r, {id, estado:"pendiente"}));   // sin .select(): el público no puede leer
    if(error) throw error; return id;
  },
  async actualizar(id,patch){ const { data, error } = await this.sb.from("sp_reportes").update(patch).eq("id",id).select().single(); if(error) throw error; return data; },
  async borrar(id){
    const { error, count } = await this.sb.from("sp_reportes").delete({count:"exact"}).eq("id",id);
    if(error) throw error; if(count===0) throw new Error("Solo quien lo creó o un administrador puede borrarlo.");
  },
  async subirFoto(blob, mini){
    const carpeta = PUBLICO ? "publico" : this.user.id;
    const path=`${carpeta}/${Date.now()}-${Math.random().toString(36).slice(2,8)}.jpg`;
    const { error } = await this.sb.storage.from("sp-fotos").upload(path,blob,{contentType:"image/jpeg",upsert:false,cacheControl:"31536000"});
    if(error) throw error;
    if(mini){ try{ await this.subirMini(path, mini); }catch(e){ console.warn("Sin miniatura:",e); } }
    return path;
  },
  // Miniatura chica (~10 KB) para listas: se guarda en t/<ruta de la foto>
  async subirMini(path, mini){
    const { error } = await this.sb.storage.from("sp-fotos").upload("t/"+path, mini, {contentType:"image/jpeg",upsert:false,cacheControl:"31536000"});
    if(error && !/exists|Duplicate/i.test(error.message||"")) throw error;
  },
  urlMini(path){ if(!path) return ""; if(/^(https?:|data:)/.test(path)) return path; return this.sb.storage.from("sp-fotos").getPublicUrl("t/"+path).data.publicUrl; },
  async borrarFoto(path){ if(path && !/^(https?:|data:)/.test(path)) await this.sb.storage.from("sp-fotos").remove([path, "t/"+path]); },
  urlFoto(path){ if(!path) return ""; if(/^(https?:|data:)/.test(path)) return path; return this.sb.storage.from("sp-fotos").getPublicUrl(path).data.publicUrl; },
  async listarDescartes(){ const { data, error } = await this.sb.from("sp_descartes").select("perdido_id,visto_id"); if(error) throw error; return data; },
  async descartar(p,v){ const { error } = await this.sb.from("sp_descartes").insert({perdido_id:p, visto_id:v}); if(error && error.code!=="23505") throw error; },
  async esAdmin(){ const { data } = await this.sb.from("sp_admins").select("user_id").eq("user_id",this.user.id).maybeSingle(); return !!data; },
  async esVoluntario(){ const { data, error } = await this.sb.rpc("sp_es_voluntario"); if(error) throw error; return data===true; },
  suscribir(cb, estado){
    try{
      this.sb.channel("sp-reportes")
        .on("postgres_changes",{event:"*",schema:"public",table:"sp_reportes"},p=>cb(p))
        .subscribe(st=>estado && estado(st==="SUBSCRIBED"));
    }catch(e){ console.warn("Sin tiempo real:",e); }
  },
  async leerConIA(imagen){
    const { data, error } = await this.sb.functions.invoke("sp-ia",{body:{imagen, mime:"image/jpeg", hoy:hoyISO()}});
    if(error){ let m=error.message; try{ const j=await error.context.json(); if(j && j.error) m=j.error; }catch(_){} throw new Error(m); }
    if(!data || !data.ok) throw new Error((data && data.error) || "Sin respuesta de la IA");
    return data;
  },
  async avisar(id){ try{ await this.sb.functions.invoke("sp-alertas",{body:{id}}); }catch(e){ console.warn("Alerta no enviada", e); } }
};
/* ---------- Adopción: almacenamiento ---------- */
const DEMO_ADOP="sp_adop_demo_v1", DEMO_SOL="sp_solicitudes_demo_v1";
Object.assign(DemoStore, {
  async adopAnimales(){ return this._leer(DEMO_ADOP); },
  async adopGuardar(id, d){ const arr=this._leer(DEMO_ADOP); let r;
    if(id){ const i=arr.findIndex(x=>x.id===id); Object.assign(arr[i], d); r=arr[i]; }
    else { r=Object.assign({id:uuid(), created_at:new Date().toISOString(), created_by:"demo"}, d); arr.unshift(r); }
    this._guardar(DEMO_ADOP, arr); return r; },
  async adopBorrar(id){ this._guardar(DEMO_ADOP, this._leer(DEMO_ADOP).filter(x=>x.id!==id)); },
  async puedeRevisar(){ return true; },
  async solicitudes(){ return this._leer(DEMO_SOL); },
  async solicitudActualizar(id, patch){ const arr=this._leer(DEMO_SOL), i=arr.findIndex(x=>x.id===id); Object.assign(arr[i], patch); this._guardar(DEMO_SOL, arr); return arr[i]; },
  async docUrl(){ return null; },
  async revisores(){ return []; }, async revisorAgregar(){ return "ok"; }, async revisorQuitar(){}
});
/* ---------- Equipo (voluntarios en prueba, quienes quieren ayudar) ---------- */
const DEMO_EQ="sp_equipo_demo_v1", DEMO_AY="sp_ayudantes_demo_v1";
Object.assign(DemoStore, {
  async enPrueba(){ try{ return localStorage.getItem("sp_demo_prueba")==="1"; }catch(e){ return false; } },
  async equipo(){ return [{user_id:"demo", email:"tú (modo demo)", en_prueba:false, es_admin:true, desde:new Date().toISOString(), reportes:this._leer(this._k).length}].concat(this._leer(DEMO_EQ)); },
  async equipoAgregar(email, prueba){ const a=this._leer(DEMO_EQ), e=email.trim().toLowerCase();
    if(a.some(x=>x.email===e)) return "ya_estaba";
    a.push({user_id:uuid(), email:e, en_prueba:!!prueba, es_admin:false, desde:new Date().toISOString(), reportes:0}); this._guardar(DEMO_EQ,a); return "ok"; },
  async equipoPrueba(uid, b){ const a=this._leer(DEMO_EQ); a.forEach(x=>{ if(x.user_id===uid) x.en_prueba=!!b; }); this._guardar(DEMO_EQ,a); },
  async equipoQuitar(uid){ if(uid==="demo") return "es_admin"; this._guardar(DEMO_EQ, this._leer(DEMO_EQ).filter(x=>x.user_id!==uid)); return "ok"; },
  async ayudantes(){ return this._leer(DEMO_AY); },
  async ayudanteActualizar(id, patch){ const a=this._leer(DEMO_AY), i=a.findIndex(x=>x.id===id); Object.assign(a[i],patch); this._guardar(DEMO_AY,a); return a[i]; },
  async ayudanteBorrar(id){ this._guardar(DEMO_AY, this._leer(DEMO_AY).filter(x=>x.id!==id)); }
});
/* ---------- Muro de agradecimiento y aliados (solo administradores) ---------- */
const DEMO_DON="sp_donativos_demo_v1", DEMO_ALI="sp_aliados_demo_v1";
function guardarDemo(st, k, o){ const a=st._leer(k); if(o.id){ const i=a.findIndex(x=>x.id===o.id); if(i>=0){ a[i]=Object.assign(a[i],o); st._guardar(k,a); return a[i]; } }
  const n=Object.assign({id:uuid(), created_at:new Date().toISOString()}, o); a.push(n); st._guardar(k,a); return n; }
Object.assign(DemoStore, {
  async donativos(){ return this._leer(DEMO_DON); }, async donativoGuardar(d){ return guardarDemo(this, DEMO_DON, d); },
  async donativoBorrar(id){ this._guardar(DEMO_DON, this._leer(DEMO_DON).filter(x=>x.id!==id)); },
  async aliados(){ return this._leer(DEMO_ALI); }, async aliadoGuardar(a){ return guardarDemo(this, DEMO_ALI, a); },
  async aliadoBorrar(id){ this._guardar(DEMO_ALI, this._leer(DEMO_ALI).filter(x=>x.id!==id)); }
});
Object.assign(SupaStore, {
  async _guardarEn(t, o){ const q = o.id ? this.sb.from(t).update(o).eq("id",o.id) : this.sb.from(t).insert(o); const { data, error } = await q.select().single(); if(error) throw error; return data; },
  async donativos(){ const { data, error } = await this.sb.from("sp_donativos").select("*").order("fecha",{ascending:false}); if(error) throw error; return data||[]; },
  async donativoGuardar(d){ return this._guardarEn("sp_donativos", d); },
  async donativoBorrar(id){ const { error } = await this.sb.from("sp_donativos").delete().eq("id",id); if(error) throw error; },
  async aliados(){ const { data, error } = await this.sb.from("sp_aliados").select("*").order("orden").order("nombre"); if(error) throw error; return data||[]; },
  async aliadoGuardar(a){ return this._guardarEn("sp_aliados", a); },
  async aliadoBorrar(id){ const { error } = await this.sb.from("sp_aliados").delete().eq("id",id); if(error) throw error; }
});

/* ---------- Mantenimiento (solo administradores) ---------- */
const DEMO_RESP="sp_respaldos_demo_v1";
function docVencido(s){   // mismas reglas que sp_docs_vencidos() en supabase_privacidad.sql
  if(s.docs_borrados_at || (!s.ine_path && !s.comprobante_path)) return false;
  const dias=(Date.now()-new Date(s.updated_at||s.created_at).getTime())/864e5;
  return (["rechazada","cancelada"].includes(s.estado) && dias>30) || (s.estado==="aprobada" && dias>180) || (["nueva","en_revision","visita"].includes(s.estado) && dias>180);
}
Object.assign(DemoStore, {
  async docsVencidos(){ return this._leer(DEMO_SOL).filter(docVencido); },
  async borrarArchivos(){},
  async marcarDocsBorrados(ids){ const a=this._leer(DEMO_SOL); let n=0; a.forEach(s=>{ if(ids.includes(s.id) && !s.docs_borrados_at){ s.ine_path=null; s.comprobante_path=null; s.docs_borrados_at=new Date().toISOString(); n++; } }); this._guardar(DEMO_SOL,a); return n; },
  async espacio(){ let b=0; try{ for(let i=0;i<localStorage.length;i++){ const k=localStorage.key(i); b+=(k.length+(localStorage.getItem(k)||"").length)*2; } }catch(e){}
    return {total:b, fotos:b, documentos:0, archivos:0, base_datos:0}; },
  async ultimoRespaldo(){ const a=this._leer(DEMO_RESP); return a.length ? a[a.length-1].created_at : null; },
  async registrarRespaldo(filas){ const a=this._leer(DEMO_RESP); a.push({created_at:new Date().toISOString(), filas}); this._guardar(DEMO_RESP,a); },
  async exportarTablas(){
    return { reportes:this._leer(this._k), adopcion_animales:this._leer(DEMO_ADOP), adopcion_solicitudes:this._leer(DEMO_SOL),
             quieren_ayudar:this._leer(DEMO_AY), voluntarios:await this.equipo() };
  }
});
Object.assign(SupaStore, {
  async espacio(){ const { data, error } = await this.sb.rpc("sp_mant_espacio"); if(error) throw error; return data; },
  async docsVencidos(){ const { data, error } = await this.sb.rpc("sp_docs_vencidos"); if(error) throw error; return data||[]; },
  async borrarArchivos(paths){ if(!paths.length) return; const { error } = await this.sb.storage.from("sp-documentos").remove(paths); if(error) throw error; },
  async marcarDocsBorrados(ids){ const { data, error } = await this.sb.rpc("sp_docs_marcar_borrados",{p_ids:ids}); if(error) throw error; return data; },
  async ultimoRespaldo(){ const { data, error } = await this.sb.rpc("sp_mant_ultimo_respaldo"); if(error) throw error; return data || null; },
  async registrarRespaldo(filas){ const { data, error } = await this.sb.rpc("sp_mant_registrar_respaldo",{p_filas:filas}); if(error) throw error; return data; },
  async _todo(tabla){
    const out=[];
    for(let i=0;;i+=1000){
      const { data, error } = await this.sb.from(tabla).select("*").order("created_at",{ascending:true}).range(i,i+999);
      if(error) throw error; out.push(...data); if(data.length<1000) break;
    }
    return out;
  },
  async exportarTablas(){
    const t={}, errores=[];
    const uno=async(nombre, fn)=>{ try{ t[nombre]=await fn(); }catch(e){ errores.push(`${nombre}: ${e.message}`); } };
    await uno("reportes", ()=>this._todo("sp_reportes"));
    await uno("adopcion_animales", ()=>this._todo("sp_adopcion_animales"));
    await uno("adopcion_solicitudes", ()=>this._todo("sp_solicitudes"));
    await uno("quieren_ayudar", ()=>this._todo("sp_ayudantes"));
    await uno("voluntarios", ()=>this.equipo());
    if(errores.length) t._errores=errores;
    return t;
  }
});
Object.assign(SupaStore, {
  async enPrueba(){ const { data, error } = await this.sb.rpc("sp_en_prueba"); if(error) return false; return data===true; },
  async equipo(){ const { data, error } = await this.sb.rpc("sp_equipo_listar"); if(error) throw error; return data||[]; },
  async equipoAgregar(email, prueba){ const { data, error } = await this.sb.rpc("sp_equipo_agregar",{p_email:email, p_prueba:!!prueba}); if(error) throw error; return data; },
  async equipoPrueba(uid, b){ const { error } = await this.sb.rpc("sp_equipo_prueba",{p_user:uid, p_prueba:!!b}); if(error) throw error; },
  async equipoQuitar(uid){ const { data, error } = await this.sb.rpc("sp_equipo_quitar",{p_user:uid}); if(error) throw error; return data; },
  async ayudantes(){ const { data, error } = await this.sb.from("sp_ayudantes").select("*").order("created_at",{ascending:false}).limit(500); if(error) throw error; return data||[]; },
  async ayudanteActualizar(id, patch){ const { data, error } = await this.sb.from("sp_ayudantes").update(patch).eq("id",id).select().single(); if(error) throw error; return data; },
  async ayudanteBorrar(id){ const { error } = await this.sb.from("sp_ayudantes").delete().eq("id",id); if(error) throw error; }
});
Object.assign(SupaStore, {
  async adopAnimales(){ const { data, error } = await this.sb.from("sp_adopcion_animales").select("*").order("created_at",{ascending:false}); if(error) throw error; return data||[]; },
  async adopGuardar(id, d){
    const q = id ? this.sb.from("sp_adopcion_animales").update(d).eq("id",id) : this.sb.from("sp_adopcion_animales").insert(d);
    const { data, error } = await q.select().single(); if(error) throw error; return data; },
  async adopBorrar(id){ const { error } = await this.sb.from("sp_adopcion_animales").delete().eq("id",id); if(error) throw error; },
  async puedeRevisar(){ const { data } = await this.sb.rpc("sp_puede_revisar"); return data===true; },
  async solicitudes(){ const { data, error } = await this.sb.from("sp_solicitudes").select("*").order("created_at",{ascending:false}).limit(500); if(error) throw error; return data||[]; },
  async solicitudActualizar(id, patch){ const { data, error } = await this.sb.from("sp_solicitudes").update(patch).eq("id",id).select().single(); if(error) throw error; return data; },
  async docUrl(path){ const { data, error } = await this.sb.storage.from("sp-documentos").createSignedUrl(path, 600); if(error) throw error; return data.signedUrl; },
  async revisores(){ const { data, error } = await this.sb.rpc("sp_revisores_listar"); if(error) throw error; return data||[]; },
  async revisorAgregar(email){ const { data, error } = await this.sb.rpc("sp_revisores_agregar",{p_email:email}); if(error) throw error; return data; },
  async revisorQuitar(uid){ const { error } = await this.sb.rpc("sp_revisores_quitar",{p_user:uid}); if(error) throw error; }
});
const Store = MODO_DEMO ? DemoStore : SupaStore;

/* =====================================================================
   Estado
   ===================================================================== */
const S = {
  reportes:[], descartes:new Set(), user:null, admin:false, prueba:false,
  eq:{sub:"voluntarios", lista:[], ayudantes:[], filtro:"nuevo", cargado:false, error:null},
  muro:{don:[], ali:[], cargado:false, error:null, editDon:null, editAli:null, guardando:false},
  mant:{espacio:null, ultimo:undefined, cargado:false, error:null, trabajando:false, limpieza:null, limpiezaError:null, limpiando:false},
  tab:"lista", vista:"lista",          // lista | matches | revisar | form | detalle | gracias
  sel:null, editId:null, form:null, dups:[], coincid:[],
  f:{ perdido:true, visto:true, resguardo:true, reunidos:false, esp:new Set(["perro","gato"]), tam:new Set(ORDEN_TAM), periodo:"todo", rangos:true, q:"" }
};
const activos = () => S.reportes.filter(r=>r.estado==="activo");
const pendientes = () => S.reportes.filter(r=>r.estado==="pendiente" && (!S.prueba || (S.user && r.created_by===S.user.id)));
const puedeCambiar = r => !S.prueba || (S.user && r.created_by===S.user.id);

/* =====================================================================
   Coincidencias: perdido ↔ (visto | resguardo)
   ===================================================================== */
function evaluar(p,v){
  if(esp(p)!==esp(v)) return null;
  const dT=Math.abs(ORDEN_TAM.indexOf(p.tamano)-ORDEN_TAM.indexOf(v.tamano));
  if(dT>1) return null;
  const dd=(fechaLocal(v.fecha_evento)-fechaLocal(p.fecha_evento))/864e5;
  if(dd < -1 || dd > CFG.DIAS_MAX_COINCIDENCIA) return null;
  const d=distKm(p,v), lim=radioEf(p)+radioEf(v);
  if(d>lim) return null;
  const sDist=1-d/lim, sTam=dT===0?1:0.45;
  const a=tokens([p.color,p.raza,p.senas].join(" ")), b=tokens([v.color,v.raza,v.senas].join(" "));
  let sTxt=0.5;
  if(a.size && b.size){ let i=0; a.forEach(x=>{ if(b.has(x)) i++; }); sTxt=Math.min(1, i/Math.min(a.size,b.size)); }
  let fSexo=1;
  if(p.sexo && v.sexo && p.sexo!=="desconocido" && v.sexo!=="desconocido" && p.sexo!==v.sexo) fSexo=0.4;
  const sFoto=similitudFoto(p.huella, v.huella);
  const base = sFoto==null
    ? 0.45*sDist + 0.25*sTam + 0.30*sTxt
    : 0.35*sDist + 0.20*sTam + 0.20*sTxt + 0.25*sFoto;
  return {p, v, d, dd, sFoto, score:Math.round(100*base*fSexo)};
}
function calcularCoincidencias(){
  const act=activos(), P=act.filter(r=>r.tipo==="perdido"), V=act.filter(r=>r.tipo!=="perdido"), out=[];
  for(const p of P) for(const v of V){
    if(S.descartes.has(p.id+"|"+v.id)) continue;
    const m=evaluar(p,v); if(m && m.score>=25) out.push(m);
  }
  out.sort((x,y)=>(y.v.tipo==="resguardo")-(x.v.tipo==="resguardo") || y.score-x.score);
  S.coincid=out;
}
function posiblesDuplicados(F){
  return S.reportes.filter(r=> r.id!==S.editId && (r.estado==="activo"||r.estado==="pendiente") &&
    r.tipo===F.tipo && esp(r)===F.especie &&
    Math.abs(ORDEN_TAM.indexOf(r.tamano)-ORDEN_TAM.indexOf(F.tamano))<=1 &&
    distKm(r,F)<=1.5 && Math.abs((fechaLocal(r.fecha_evento)-fechaLocal(F.fecha_evento||hoyISO()))/864e5)<=21);
}

/* =====================================================================
   Mapa
   ===================================================================== */
let map, capaMarcas, capaRangos, capaMatch, pinNuevo=null, circNuevo=null;

function iniciarMapa(){
  map=L.map("map",{zoomControl:true}).setView(CFG.CENTRO, CFG.ZOOM);
  // Mapas gratuitos sin clave (OpenStreetMap)
  const osm=L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,
    attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(map);
  const hot=L.tileLayer("https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png",{maxZoom:19, subdomains:"abc",
    attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>, estilo HOT'});
  L.control.layers({"OpenStreetMap":osm,"Humanitario (más claro)":hot},null,{position:"topright"}).addTo(map);
  L.control.scale({imperial:false}).addTo(map);
  capaRangos=L.layerGroup().addTo(map); capaMatch=L.layerGroup().addTo(map); capaMarcas=L.layerGroup().addTo(map);
  map.on("click", e=>{ if(S.vista==="form"){ if(S.form) S.form.pinAuto=false; moverPin(e.latlng); } });
}
function emoji(r){
  if(r.estado==="reunido"||r.estado==="cerrado") return "🏠";
  if(r.tipo==="perdido") return ESPECIES[esp(r)].em;
  if(r.tipo==="resguardo") return "🤲";
  return "👀";
}
function claseEstado(r){ return (r.estado==="reunido"||r.estado==="cerrado") ? "reunido" : r.tipo; }
function icono(r, sel){
  return L.divIcon({className:"", html:`<div class="pin ${claseEstado(r)}${sel?" sel":""}"><span>${emoji(r)}</span></div>`, iconSize:[34,34], iconAnchor:[17,34]});
}
function filtrados(){
  const f=S.f, lim = f.periodo==="todo" ? Infinity : Number(f.periodo), q=f.q.trim().toLowerCase();
  return S.reportes.filter(r=>{
    if(r.estado==="pendiente") return false;
    if(r.estado!=="activo" && !f.reunidos) return false;
    if(r.estado==="activo" && !f[r.tipo]) return false;
    if(!f.esp.has(esp(r))) return false;
    if(!f.tam.has(r.tamano)) return false;
    if(diasDesde(r.fecha_evento)>lim) return false;
    if(q){ const t=[r.nombre_perro,r.raza,r.color,r.senas,r.zona,r.contacto_nombre].join(" ").toLowerCase(); if(!t.includes(q)) return false; }
    return true;
  });
}
function etiqueta(r){
  const t = r.estado!=="activo" ? "Reunido" : TIPOS[r.tipo].label;
  return `${t} · ${ESPECIES[esp(r)].label} ${tamLabel(r).toLowerCase()}${r.nombre_perro?" · "+r.nombre_perro:""}`;
}
const COLORES = {perdido:"#d93a2b", visto:"#2f6fb5", resguardo:"#7b4bb7"};
function pintarMapa(){
  capaMarcas.clearLayers(); capaRangos.clearLayers();
  if(PUBLICO) return;
  for(const r of filtrados()){
    const m=L.marker([r.lat,r.lng],{icon:icono(r, S.sel===r.id), title:etiqueta(r)});
    m.on("click",()=>abrirDetalle(r.id));
    m.bindTooltip(etiqueta(r),{direction:"top",offset:[0,-30]});
    m.addTo(capaMarcas);
    if(S.f.rangos && r.estado==="activo"){
      const col=COLORES[r.tipo];
      L.circle([r.lat,r.lng],{radius:radioEf(r)*1000, color:col, weight:1, opacity:.5, fillColor:col, fillOpacity:.07, interactive:false}).addTo(capaRangos);
    }
  }
}

/* ---------- Pin para nuevo reporte ---------- */
function ponerPin(latlng){
  quitarPin();
  pinNuevo=L.marker(latlng,{draggable:true, zIndexOffset:1000,
    icon:L.divIcon({className:"",html:'<div class="pin nuevo"><span>🐾</span></div>',iconSize:[40,40],iconAnchor:[20,40]})}).addTo(map);
  circNuevo=L.circle(latlng,{radius:(S.form?.radio_km||2)*1000,color:"#c8893f",weight:2,dashArray:"6 6",fillColor:"#c8893f",fillOpacity:.12,interactive:false}).addTo(map);
  pinNuevo.on("drag",e=>circNuevo.setLatLng(e.target.getLatLng()));
  pinNuevo.on("dragend",e=>{ if(S.form) S.form.pinAuto=false; fijarUbicacion(e.target.getLatLng()); });
  fijarUbicacion(latlng);
}
function moverPin(latlng){ if(!pinNuevo) return ponerPin(latlng); pinNuevo.setLatLng(latlng); circNuevo.setLatLng(latlng); fijarUbicacion(latlng); }
function quitarPin(){ if(pinNuevo){ map.removeLayer(pinNuevo); pinNuevo=null; } if(circNuevo){ map.removeLayer(circNuevo); circNuevo=null; } }
let geoT;
function fijarUbicacion(ll){
  if(!S.form) return;
  S.form.lat=+ll.lat.toFixed(6); S.form.lng=+ll.lng.toFixed(6); S.form.ubicada=true;
  const c=$("#fCoords"); if(c) c.textContent="✅ Ubicación marcada";
  clearTimeout(geoT); geoT=setTimeout(()=>zonaInversa(S.form?.lat,S.form?.lng),700);
}
async function zonaInversa(lat,lng){
  if(lat==null) return;
  try{
    const j=await (await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=16&accept-language=es`)).json();
    const a=j.address||{};
    const zona=[a.neighbourhood||a.suburb||a.quarter||a.residential||a.hamlet||a.village, a.city||a.town||a.municipality].filter(Boolean).join(", ");
    if(!S.form || S.form.zonaManual || !zona) return;
    S.form.zona=zona; const inp=$("#fZona"); if(inp) inp.value=zona;
  }catch(e){ /* sin geocodificador: se escribe a mano */ }
}
async function buscarDireccion(){
  const q=$("#qDir").value.trim(); if(!q) return;
  const [o,n,e,s]=CFG.CAJA_BUSQUEDA, box=$("#resultados");
  try{
    const arr=await (await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&countrycodes=mx&accept-language=es&viewbox=${o},${n},${e},${s}&bounded=1&q=${encodeURIComponent(q)}`)).json();
    if(!arr.length){ box.innerHTML='<div>Sin resultados. Prueba otra referencia o toca el mapa.</div>'; box.style.display="block"; return; }
    box.innerHTML=arr.map((r,i)=>`<div data-i="${i}">${esc(r.display_name)}</div>`).join(""); box.style.display="block";
    box.querySelectorAll("[data-i]").forEach(el=>el.onclick=()=>{ const r=arr[+el.dataset.i], ll=L.latLng(+r.lat,+r.lon); map.setView(ll,16); if(S.form) S.form.pinAuto=false; moverPin(ll); box.style.display="none"; });
  }catch(err){ box.innerHTML='<div>No se pudo buscar ahora. Toca el mapa para marcar.</div>'; box.style.display="block"; }
}
function miUbicacion(){
  if(!navigator.geolocation) return toast("Tu navegador no permite ubicación");
  navigator.geolocation.getCurrentPosition(
    p=>{ const ll=L.latLng(p.coords.latitude,p.coords.longitude); map.setView(ll,16); if(S.vista==="form"){ if(S.form) S.form.pinAuto=false; moverPin(ll); } },
    ()=>toast("No se pudo obtener tu ubicación"), {enableHighAccuracy:true,timeout:10000});
}

/* =====================================================================
   Vistas
   ===================================================================== */
function render(){
  if(!PUBLICO){
    calcularCoincidencias();
    const lista=filtrados(), np=pendientes().length;
    $("#nLista").textContent=lista.length; $("#nMatch").textContent=S.coincid.length; $("#nRev").textContent=np;
    $("#tabRev").style.display = (np || S.tab==="revisar") ? "" : "none";
    document.querySelectorAll("#tabs button").forEach(b=>b.classList.toggle("activo", b.dataset.tab===S.tab && ["lista","matches","revisar","adopcion","adop_form","solicitud","equipo","ligas"].includes(S.vista)));
    const tl=$("#tabLigas"); if(tl) tl.style.display=(S.user&&!PUBLICO)?"":"none";
    const te=$("#tabEquipo"); if(te){ te.style.display=S.admin?"":"none"; const nn=S.eq.ayudantes.filter(a=>a.estado==="nuevo").length; $("#nEquipo").textContent=nn; $("#nEquipo").style.display=nn?"":"none"; }
  }
  const modoAdop=["adopcion","adop_form","solicitud","equipo","ligas"].includes(S.vista);
  if(modoAdop && S.modo!=="lista"){ S.modoAntesAdop=S.modo; setVista("lista"); }
  else if(!modoAdop && S.modoAntesAdop && S.vista!=="form"){ setVista(S.modoAntesAdop); S.modoAntesAdop=null; }
  if(document.body.classList.contains("adop")!==modoAdop){ document.body.classList.toggle("adop",modoAdop); if(!modoAdop && map) setTimeout(()=>map.invalidateSize(),50); }
  $("#barraPick").style.display = (S.vista==="form" && (PUBLICO || S.pick)) ? "flex" : "none";
  if(S.vista!=="form" || (!PUBLICO && !S.pick)) $("#resultados").style.display="none";
  pintarMapa();
  const v=$("#vista");
  v.innerHTML = ({lista:()=>vistaLista(filtrados()), matches:vistaMatches, revisar:vistaRevisar, detalle:vistaDetalle, form:vistaForm, gracias:vistaGracias, adopcion:vistaAdopcion, adop_form:vistaAnimalForm, solicitud:vistaSolicitud, equipo:vistaEquipo, ligas:vistaLigas})[S.vista]();
  enlazar();
}
// Imagen chica: usa la miniatura; si una foto vieja aún no la tiene, cae a la foto completa
function imgMini(path, clase){
  const u=Store.urlFoto(path), m=Store.urlMini(path);
  return `<img${clase?` class="${clase}"`:""} src="${esc(m)}" data-full="${esc(u)}" onerror="if(this.dataset.full&&this.src!==this.dataset.full){this.src=this.dataset.full}" alt="" loading="lazy">`;
}
function fotoMini(r){
  return r.foto_path ? imgMini(r.foto_path,"foto") : `<div class="foto">${emoji(r)}</div>`;
}
function badges(r){
  const t = r.estado==="pendiente" ? `<span class="badge b-pendiente">Por revisar</span>` :
            r.estado!=="activo" ? `<span class="badge b-reunido">Reunido</span>` :
            `<span class="badge b-${r.tipo}">${TIPOS[r.tipo].label}</span>`;
  return `${t} <span class="badge b-esp">${ESPECIES[esp(r)].em} ${ESPECIES[esp(r)].label}</span> <span class="badge b-tam">${esc(tamLabel(r))}</span>`;
}
function tarjeta(r){
  return `<div class="tarjeta" data-id="${esc(r.id)}">${fotoMini(r)}
    <div class="info"><div class="t1">${badges(r)}</div>
      <div class="t2"><b>${esc(r.nombre_perro||"")}</b> ${esc([r.raza,r.color].filter(Boolean).join(" · ")||"Sin descripción")}</div>
      <div class="t2">📍 ${esc(r.zona||"Sin zona")} · ${haceTexto(r.fecha_evento)}</div></div></div>`;
}
function vistaLista(lista){
  const f=S.f, ch=(k,txt,cls)=>`<button class="chip ${cls||""} ${f[k]?"on":""}" data-f="${k}">${txt}</button>`;
  let h="";
  const dr=diasSinRespaldo();
  if(dr!==null && dr>30) h+=`<div class="aviso respaldo">💾 <b>${dr===Infinity?"Aún no han hecho ningún respaldo.":`Han pasado ${dr} días desde el último respaldo.`}</b> Toma un minuto. <button class="btn chico" data-ir-mant>Respaldar ahora</button></div>`;
  if(S.prueba) h+=`<div class="aviso prueba">⏳ <b>Estás en periodo de prueba.</b> Tus reportes los revisa otro voluntario o un administrador antes de publicarse. ¡Gracias por sumarte!</div>`;
  if(MODO_DEMO) h+=`<div class="aviso"><b>Modo demo:</b> los datos se guardan solo en este navegador. Para trabajar en equipo conecta Supabase (ver LEEME). ${S.reportes.length?"":'<br><button class="btn chico" id="btnEjemplos" style="margin-top:6px">Cargar ejemplos de prueba</button>'}</div>`;
  h+=`<input class="buscar" id="q" placeholder="Buscar por nombre, color, raza, colonia…" value="${esc(f.q)}">`;
  h+=`<div class="filtros">${ch("perdido","Perdidos","perdido")}${ch("visto","👀 Vistos","visto")}${ch("resguardo","🤲 En resguardo","resguardo")}${ch("reunidos","🏠 Reunidos","reunido")}</div>`;
  h+=`<div class="filtros">${Object.keys(ESPECIES).map(e=>`<button class="chip ${f.esp.has(e)?"on":""}" data-esp="${e}">${ESPECIES[e].em} ${ESPECIES[e].label}s</button>`).join("")}
      ${ORDEN_TAM.map(t=>`<button class="chip ${f.tam.has(t)?"on":""}" data-tam="${t}">${TAM.perro[t].label}</button>`).join("")}</div>`;
  h+=`<div class="filtros" style="align-items:center"><select class="mini" id="periodo">
        ${[["todo","Todas las fechas"],["7","Últimos 7 días"],["30","Últimos 30 días"],["90","Últimos 90 días"]].map(([v,t])=>`<option value="${v}" ${f.periodo===v?"selected":""}>${t}</option>`).join("")}
      </select>${ch("rangos","◎ Rangos")}</div>`;
  const visibles=S.reportes.filter(r=>r.estado==="activo" || (S.f.reunidos && r.estado!=="pendiente")).length;
  const ocultos=Math.max(0, visibles-lista.length);
  h+=`<div class="filtros" style="justify-content:space-between;align-items:center">
        <span class="ayuda" style="margin:0">${S.ultimaCarga?`Actualizado ${S.ultimaCarga.toLocaleTimeString("es-MX",{hour:"2-digit",minute:"2-digit"})}${S.enVivo?" · en vivo 🟢":""}`:""}</span>
        ${MODO_DEMO?"":`<button class="chip" id="btnActualizar">🔄 Actualizar</button>`}</div>`;
  if(ocultos) h+=`<div class="aviso">${ocultos} reporte${ocultos>1?"s":""} oculto${ocultos>1?"s":""} por los filtros. <button class="btn chico" id="btnVerTodos">Ver todos</button></div>`;
  if(!lista.length) return h+`<div class="vacio"><img src="logo.jpg" alt=""><p>${S.reportes.length?"Nada con estos filtros.":"Aún no hay reportes. Toca <b>+ Reportar</b> para crear el primero."}</p></div>`;
  return h+lista.slice().sort((a,b)=>(b.fecha_evento||"").localeCompare(a.fecha_evento||"")||(b.created_at||"").localeCompare(a.created_at||"")).map(tarjeta).join("");
}
function ladoMatch(r){
  return `<div class="lado" data-id="${esc(r.id)}">
    ${r.foto_path?imgMini(r.foto_path):`<div class="sinfoto">${emoji(r)}</div>`}
    <div style="margin-top:5px">${badges(r)}</div>
    <div class="t2">${esc([r.nombre_perro,r.raza,r.color].filter(Boolean).join(" · ")||"Sin descripción")}</div>
    <div class="t2">📍 ${esc(r.zona||"")} · ${fmtFecha(r.fecha_evento)}</div></div>`;
}
function tarjetaMatch(m){
  const n=Math.round(m.dd), cuando = n<=0 ? "el mismo día" : `${n} día${n===1?"":"s"} después`;
  const verbo = m.v.tipo==="resguardo" ? "encontrado" : "visto";
  return `<div class="match">
    <div class="par">${ladoMatch(m.p)}${ladoMatch(m.v)}</div>
    <div class="score"><b>${m.score}%</b><div class="barra"><i style="width:${m.score}%"></i></div></div>
    <div class="ayuda">A ${fmtKm(m.d)} · ${verbo} ${cuando}</div>
    ${m.sFoto!=null?`<div class="fotoSim">📷 Parecido de fotos (IA): ${Math.round(m.sFoto*100)}%</div>`:""}
    <div class="acciones"><button class="btn chico azul" data-vermatch="${esc(m.p.id)}|${esc(m.v.id)}">Ver en mapa</button>
    <button class="btn chico borde" data-descartar="${esc(m.p.id)}|${esc(m.v.id)}">No es el mismo</button></div></div>`;
}
function vistaMatches(){
  let h=`<p class="ayuda" style="margin:0 0 12px">Se comparan <b>perdidos</b> con <b>vistos</b> y <b>en resguardo</b> de la misma especie cuyos rangos se tocan, con tamaño parecido y fechas compatibles. Primero aparecen los que alguien ya tiene resguardados. <b>Siempre confirma con fotos y con la familia.</b></p>`;
  const sinH=activos().filter(r=>r.foto_path && !r.huella).length;
  if(CFG.COMPARAR_FOTOS && sinH) h+=`<div class="aviso">${sinH} foto${sinH>1?"s":""} sin analizar. <button class="btn chico" id="btnHuellas">📷 Analizar fotos con IA</button></div>`;
  if(!S.coincid.length) return h+`<div class="vacio"><img src="logo.jpg" alt=""><p>Sin coincidencias por ahora.</p></div>`;
  return h+S.coincid.map(tarjetaMatch).join("");
}
function vistaRevisar(){
  const p=pendientes();
  let h = S.prueba
    ? `<p class="ayuda" style="margin:0 0 12px">Tus reportes que esperan aprobación. En cuanto otro voluntario o un administrador los revise, aparecerán en el mapa.</p>`
    : `<p class="ayuda" style="margin:0 0 12px">Reportes enviados por el público (formulario <b>reportar.html</b>) y por voluntarios en periodo de prueba. No aparecen en el mapa hasta que alguien los aprueba. Revisa que tengan sentido y que no estén repetidos.</p>`;
  if(!p.length) return h+`<div class="vacio"><img src="logo.jpg" alt=""><p>${S.prueba?"No tienes reportes esperando aprobación.":"Nada pendiente por revisar. 🎉"}</p></div>`;
  return h+p.sort((a,b)=>(a.created_at||"").localeCompare(b.created_at||"")).map(tarjeta).join("");
}
function vistaDetalle(){
  const r=S.reportes.find(x=>x.id===S.sel);
  if(!r) return `<button class="volver" data-volver>← Volver</button><p>Reporte no encontrado.</p>`;
  const u=Store.urlFoto(r.foto_path), tel=telWa(r.contacto_telefono);
  const msg=encodeURIComponent(`Hola, te escribo por ${r.nombre_perro||"el "+ESPECIES[esp(r)].label.toLowerCase()} que reportaste (Sherlock Paws).`);
  const propios=S.coincid.filter(m=>m.p.id===r.id||m.v.id===r.id);
  const puedeBorrar = S.admin || (S.user && r.created_by===S.user.id);
  const titulo = r.nombre_perro || `${ESPECIES[esp(r)].label} ${TIPOS[r.tipo].label.toLowerCase()}`;
  const etiqContacto = {perdido:"Contacto de la familia", visto:"Quién lo reportó", resguardo:"Quién lo tiene en resguardo"}[r.tipo];
  let h=`<div class="detalle"><button class="volver" data-volver>← Volver</button>`;
  if(r.estado==="pendiente") h+= S.prueba
    ? `<div class="revision"><b>⏳ En revisión.</b> Otro voluntario o un administrador lo aprobará pronto. Mientras tanto puedes editarlo si algo cambió.</div>`
    : `<div class="revision"><b>${r.created_by?"Reporte de un voluntario en periodo de prueba":"Reporte del público"}, pendiente de revisión.</b> Revisa los datos (puedes editarlos) y apruébalo para que aparezca en el mapa.
      <div class="acciones"><button class="btn chico verde" data-aprobar>✅ Aprobar</button><button class="btn chico rojo" data-rechazar>Rechazar y borrar</button></div></div>`;
  h+= u ? SP_marco(u, "Foto", "grande chica") : "";
  h+=`<div>${badges(r)}</div><h2 style="margin-top:8px">${esc(titulo)}</h2>
    <dl class="datos">
      <dt>Fecha</dt><dd>${fmtFecha(r.fecha_evento)} (${haceTexto(r.fecha_evento)})</dd>
      <dt>Zona</dt><dd>${esc(r.zona||"—")}</dd>
      <dt>Raza</dt><dd>${esc(r.raza||"—")}</dd>
      <dt>Color</dt><dd>${esc(r.color||"—")}</dd>
      <dt>Sexo</dt><dd>${esc({macho:"Macho",hembra:"Hembra"}[r.sexo]||"No se sabe")}</dd>
      <dt>Señas</dt><dd>${esc(r.senas||"—")}</dd>
      <dt>Rango</dt><dd>${r.tipo==="resguardo"?fmtKm(Number(r.radio_km)):`${fmtKm(Number(r.radio_km))} inicial → hoy ${fmtKm(radioEf(r))}`}</dd>
      <dt>Foto IA</dt><dd>${r.huella?"✅ analizada":(r.foto_path?"pendiente":"sin foto")}</dd>
    </dl>`;
  if(r.contacto_nombre || r.contacto_telefono || r.contacto_notas){
    h+=`<div class="contacto"><b>${etiqContacto}</b><br>${esc(r.contacto_nombre||"")} ${r.contacto_telefono?`· <b>${esc(r.contacto_telefono)}</b>`:""}
        ${r.contacto_notas?`<div class="ayuda">${esc(r.contacto_notas)}</div>`:""}
        <div class="acciones">${tel?`<a class="btn verde chico" href="https://wa.me/${tel}?text=${msg}" target="_blank" rel="noopener">WhatsApp</a><a class="btn borde chico" href="tel:+${tel}">Llamar</a>`:""}</div></div>`;
  }
  if(r.fuente_url && /^https?:\/\//i.test(r.fuente_url)) h+=`<p><a href="${esc(r.fuente_url)}" target="_blank" rel="noopener">🔗 Ver publicación original</a></p>`;
  h+=`<p><a href="https://www.google.com/maps?q=${r.lat},${r.lng}" target="_blank" rel="noopener">🗺️ Abrir en Google Maps</a></p>
    <div class="acciones">${r.estado!=="pendiente"?`<button class="btn chico primario" data-compartir>📤 Compartir cartel</button>`:""}${puedeCambiar(r)?`<button class="btn chico" data-editar>✏️ Editar</button>`:""}</div>`;
  if(r.estado!=="pendiente" && puedeCambiar(r)){
    h+=`<div class="acciones">${r.estado==="activo"
        ? `<button class="btn chico verde" data-estado="reunido">🏠 ${r.tipo==="perdido"?"¡Ya regresó a casa!":"Ya está con su familia / adoptado"}</button>`
        : `<button class="btn chico borde" data-estado="activo">Reabrir reporte</button>`}
      ${r.tipo==="visto"&&r.estado==="activo"?`<button class="btn chico" data-resguardar>🤲 Alguien ya lo resguardó</button>`:""}
      ${puedeBorrar?`<button class="btn chico rojo" data-borrar>Eliminar</button>`:""}</div>`;
  }
  if(r.estado==="activo"){
    h+=`<h3 style="color:var(--cafe);margin:18px 0 8px">Posibles coincidencias (${propios.length})</h3>`;
    h+= propios.length ? propios.map(tarjetaMatch).join("") : `<p class="ayuda">Ninguna por ahora. Se recalcula con cada nuevo reporte.</p>`;
  }
  h+=`<p class="ayuda" style="margin-top:14px">Registrado ${r.created_at?new Date(r.created_at).toLocaleString("es-MX"):""}${r.created_by?"":" · enviado por el público"}</p></div>`;
  return h;
}
function vistaForm(){
  const F=S.form, e=F.especie;
  const btnTam=k=>`<button type="button" class="${F.tamano===k?"on":""}" data-tamano="${k}"><b>${TAM[e][k].label}</b><small>${TAM[e][k].desc}</small></button>`;
  const contactoObligatorio = PUBLICO && F.tipo!=="visto";
  const tituloContacto = {perdido:"Contacto de la familia", visto:"Quién lo vio", resguardo:"Quién lo tiene en resguardo"}[F.tipo] + (contactoObligatorio?" (obligatorio)":" (opcional)");
  const pregunta = {perdido:"¿Dónde se perdió?", visto:"¿Dónde lo viste?", resguardo:"¿Dónde lo encontraron?"}[F.tipo];
  let dups="";
  if(S.dups.length) dups=`<div class="dups" id="cajaDups"><b>⚠️ Puede que ya esté registrado:</b>
      <p class="ayuda">Mismo tipo, especie y tamaño parecido a menos de 1.5 km. Si es el mismo, ábrelo y edítalo en vez de duplicarlo.</p>
      ${S.dups.map(tarjeta).join("")}
      <button type="button" class="btn chico primario" data-dupok>Es otro, guardar de todos modos</button></div>`;
  return `<form class="form" id="formRep" autocomplete="off">
    ${PUBLICO?"":`<button type="button" class="volver" data-cancelar>← Cancelar</button>`}
    <h2>${S.editId?"Editar reporte":(PUBLICO?"Reportar un perrito o gatito":"Nuevo reporte")}</h2>
    ${PUBLICO?`<p class="ayuda" style="margin:-4px 0 12px">Un voluntario revisará tu reporte antes de publicarlo en el mapa. ¡Gracias por ayudar!</p>`:""}
    ${puedeCapturas()?`<div class="captura">
      <b>📸 Sube la publicación o el póster</b> (captura de Facebook, foto del cartel…). ${puedeIA()?"La IA lee todo, llena los datos y ubica el pin;":"Leo los datos y ubico el pin;"} tú solo confirmas el recorte del animal.
      <div class="acciones"><label class="btn chico primario">${F.capturaArchivo?"Subir otra imagen":"📸 Subir imagen"}<input type="file" id="fCaptura" accept="image/*" hidden></label>
        ${F.capturaArchivo ? `<button type="button" class="btn chico" data-recortar>✂️ ${F.fotoArchivo?"Cambiar recorte":"Recortar foto"}</button>`:""}
        ${F.capturaArchivo && puedeIA() && F.analisis!=="ia" ? `<button type="button" class="btn chico ia" data-ia>✨ Analizar con IA</button>`:""}</div>
      ${F.ocrTexto && F.analisis==="lectura"?`<details><summary>Texto leído de la imagen</summary><pre>${esc(F.ocrTexto)}</pre></details>`:""}
    </div>`:""}
    <div class="campo"><div class="seg">
      ${Object.keys(ESPECIES).map(k=>`<button type="button" class="esp ${e===k?"on":""}" data-especie="${k}">${ESPECIES[k].em} ${ESPECIES[k].label}</button>`).join("")}
    </div></div>
    <div class="campo"><div class="seg tres">
      <button type="button" class="perdido ${F.tipo==="perdido"?"on":""}" data-tipo="perdido">${ESPECIES[e].em} Se perdió</button>
      <button type="button" class="visto ${F.tipo==="visto"?"on":""}" data-tipo="visto">👀 Lo vi</button>
      <button type="button" class="resguardo ${F.tipo==="resguardo"?"on":""}" data-tipo="resguardo">🤲 Lo tengo / resguardado</button>
    </div></div>
    <div class="campo"><label>${pregunta}</label>
      <div class="ubic ${F.ubicada?"ok":""}">
        <div class="coords" id="fCoords">${F.ubicada ? `✅ Ubicación marcada${F.pinAuto?" automáticamente (revísala)":""}${F.zona?`: <b>${esc(F.zona)}</b>`:""}` : "Aún sin ubicación"}</div>
        <button type="button" class="btn ${F.ubicada?"":"primario"}" data-pickmapa style="width:100%;margin-top:8px">📍 ${F.ubicada?"Ver o ajustar en el mapa":"Marcar en el mapa"}</button></div></div>
    <div class="campo"><label for="fZona">Colonia / referencia</label><input type="text" id="fZona" maxlength="200" value="${esc(F.zona||"")}" placeholder="ej. Juriquilla, cerca del parque"></div>
    <div class="campo"><label>Tamaño</label><div class="tams">${ORDEN_TAM.map(btnTam).join("")}</div></div>
    ${PUBLICO?"":`<div class="campo"><label>Rango de búsqueda</label>
      <div class="rango"><input type="range" id="fRadio" min="0.1" max="15" step="0.1" value="${F.radio_km}"><output id="oRadio">${fmtKm(Number(F.radio_km))}</output></div>
      <p class="ayuda">${F.tipo==="resguardo"?"Para animales resguardados el rango no crece: indica la zona donde lo encontraron.":`Sugerido según especie y tamaño; ajústalo si es muy miedoso, muy andariego, etc. Crece ${Math.round(CFG.CRECIMIENTO_DIARIO*100)}% cada día (hasta ${CFG.FACTOR_MAXIMO}×).`}</p></div>`}
    <div class="campo"><label for="fFecha">Fecha</label><input type="date" id="fFecha" value="${esc(F.fecha_evento)}" max="${hoyISO()}"></div>
    <div class="campo"><label>Foto ${F.capturaArchivo?"(recorte de la imagen que subiste)":""}</label>
      <img class="fotoPrev" id="fPrev" alt="">
      ${F.capturaArchivo
        ? `<p class="ayuda">${F.fotoArchivo?(F.cajaIA?"La IA eligió esta foto; es la que se publicará.":"Esta es la foto que se publicará."):"Aún no hay recorte."} Usa <b>✂️ ${F.fotoArchivo?"Cambiar recorte":"Recortar foto"}</b> arriba para ajustarla.</p>`
        : (puedeCapturas() && !S.editId
            ? `<p class="ayuda">Usa <b>📸 Subir imagen</b> arriba: sirve tanto para una foto del animal como para una captura o póster.</p>`
            : `<input type="file" id="fFoto" accept="image/*"><p class="ayuda">Una foto clara del animal ayuda muchísimo.</p>`)}</div>
    ${F.tipo==="perdido"?`<div class="campo"><label for="fNombre">Nombre</label><input type="text" id="fNombre" maxlength="80" value="${esc(F.nombre_perro||"")}"></div>`:""}
    <div class="campo"><label for="fRaza">Raza o tipo</label>${campoAuto("fRaza", F.raza, "Escribe o elige de la lista")}</div>
    <div class="campo"><label for="fColor">Color(es)</label><input type="text" id="fColor" maxlength="120" value="${esc(F.color||"")}" placeholder="ej. negro con café, pecho blanco"></div>
    <div class="campo"><label for="fSexo">Sexo</label><select id="fSexo">${[["desconocido","No se sabe"],["macho","Macho"],["hembra","Hembra"]].map(([v,t])=>`<option value="${v}" ${F.sexo===v?"selected":""}>${t}</option>`).join("")}</select></div>
    <div class="campo"><label for="fSenas">Señas particulares</label><textarea id="fSenas" maxlength="1000" placeholder="collar rojo, placa, cojea, oreja caída, muy asustadizo…">${esc(F.senas||"")}</textarea></div>
    <div class="grupo"><h3>${tituloContacto}</h3>
      <div class="campo"><label for="fCNombre">Nombre</label><input type="text" id="fCNombre" maxlength="80" value="${esc(F.contacto_nombre||"")}"></div>
      <div class="campo"><label for="fCTel">Teléfono / WhatsApp</label><input type="tel" id="fCTel" maxlength="20" value="${esc(F.contacto_telefono||"")}" placeholder="10 dígitos"${contactoObligatorio?" required":""}></div>
      <div class="campo"><label for="fCNotas">Notas de contacto</label><input type="text" id="fCNotas" maxlength="200" value="${esc(F.contacto_notas||"")}" placeholder="horario, recompensa, etc."></div>
    </div>
    ${PUBLICO?"":`<p class="ayuda" style="margin-top:-6px">Si la publicación no trae teléfono, basta con el nombre de quien publicó o la liga de Facebook.</p>`}
    <div class="campo"><label for="fFuente">Liga de la publicación (Facebook, grupo, etc.)</label><input type="url" id="fFuente" maxlength="500" value="${esc(F.fuente_url||"")}" placeholder="https://facebook.com/…"></div>
    ${PUBLICO?`<div class="campo oculto" aria-hidden="true"><label>Sitio web</label><input type="text" id="fWeb" tabindex="-1" autocomplete="off"></div>
      <div class="campo"><label class="consent"><input type="checkbox" id="fConsent" ${F.consent?"checked":""}> <span>${F.tipo==="visto"?"Acepto que los voluntarios de Sherlock Paws vean estos datos de contacto para ayudar a reunir al animal con su familia.":"Acepto que mi nombre y teléfono aparezcan en la ficha pública y en el cartel del reporte para que puedan contactarme, y que los voluntarios de Sherlock Paws los vean."} <a href="privacidad.html" target="_blank" rel="noopener">Aviso de privacidad</a>.</span></label></div>`:""}
    ${dups}
    <div class="acciones"><button type="submit" class="btn primario">${S.editId?"Guardar cambios":(PUBLICO?"Enviar reporte":"Guardar reporte")}</button></div>
  </form>`;
}
async function nuevaClaveDueno(){
  const b=new Uint8Array(18); crypto.getRandomValues(b);
  const token=Array.from(b,x=>x.toString(16).padStart(2,"0")).join("");
  const h=await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return {token, hash:Array.from(new Uint8Array(h),x=>x.toString(16).padStart(2,"0")).join("")};
}
function vistaGracias(){
  const L=S.ligaDueno, msg=L?encodeURIComponent(`Mi liga privada de Sherlock Paws para mi reporte (no la compartas): ${L}`):"";
  return `<div class="gracias"><img src="logo.jpg" alt=""><h2 style="color:var(--cafe)">¡Gracias! 🐾</h2>
    <p>Recibimos tu reporte. Un voluntario lo revisará y, si encontramos una coincidencia, te contactaremos.</p>
    ${L?`<div class="liga-dueno"><b>🔑 Tu liga privada</b>
      <p class="ayuda">Guárdala: con ella puedes avisar que <b>ya apareció</b>, quitar tu teléfono de la ficha o borrar tu reporte cuando quieras. No la compartas.</p>
      <input type="text" readonly value="${esc(L)}" id="ligaDueno" onclick="this.select()">
      <div class="acciones" style="justify-content:center"><button class="btn primario chico" data-copiar-liga>📋 Copiar liga</button>
        <a class="btn verde chico" href="https://wa.me/?text=${msg}" target="_blank" rel="noopener">💬 Guardarla en WhatsApp</a>
        <a class="btn chico" href="mailto:?subject=${encodeURIComponent("Mi reporte en Sherlock Paws")}&body=${msg}">✉️ Mandármela por correo</a></div></div>`:""}
    <div class="acciones" style="justify-content:center"><a class="btn" href="buscar.html">🔎 Buscar en el mapa</a><a class="btn" href="guia.html">📋 Qué hacer en las primeras 24 horas</a></div>
    <button class="btn primario" data-otro>Hacer otro reporte</button>
    <p class="ayuda" style="margin-top:16px">¿Te gustaría ayudar a más perritos y gatitos? <a href="ayudar.html">Súmate aquí</a> 🐾</p></div>`;
}

/* ---------- Autocompletado (razas) ---------- */
function campoAuto(id, valor, ph){
  return `<div class="auto"><input type="text" id="${id}" maxlength="80" value="${esc(valor||"")}" placeholder="${esc(ph||"")}" autocomplete="off"><div class="sugerencias" id="${id}_sug"></div></div>`;
}
function enlazarAuto(id, opciones){
  const inp=$("#"+id), box=$("#"+id+"_sug"); if(!inp||!box) return;
  const n=t=>String(t||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");
  const pintar=()=>{
    const q=n(inp.value.trim());
    const empieza=opciones.filter(o=>!q || n(o).startsWith(q)), contiene=q?opciones.filter(o=>!n(o).startsWith(q) && n(o).includes(q)):[];
    const lista=[...empieza,...contiene];
    const otra = q && !opciones.some(o=>n(o)===q);
    if(!lista.length && !otra){ box.style.display="none"; return; }
    box.innerHTML=lista.map(o=>`<div data-op="${esc(o)}">${esc(o)}</div>`).join("") + (otra ? `<div class="otra">Usar «${esc(inp.value.trim())}»</div>`:"");
    box.style.display="block";
  };
  inp.addEventListener("focus",pintar); inp.addEventListener("input",pintar);
  inp.addEventListener("blur",()=>setTimeout(()=>{ box.style.display="none"; },180));
  box.addEventListener("mousedown",e=>{
    const d=e.target.closest("[data-op], .otra"); if(!d) return; e.preventDefault();
    if(d.dataset.op) inp.value=d.dataset.op;
    box.style.display="none"; inp.blur(); inp.dispatchEvent(new Event("change",{bubbles:true}));
  });
}

/* =====================================================================
   Eventos
   ===================================================================== */
function enlazar(){
  const v=$("#vista"), on=(sel,fn)=>v.querySelectorAll(sel).forEach(el=>el.onclick=e=>fn(el,e));
  on("[data-f]", b=>{ S.f[b.dataset.f]=!S.f[b.dataset.f]; render(); });
  on("[data-tam]", b=>{ const t=b.dataset.tam; S.f.tam.has(t)?S.f.tam.delete(t):S.f.tam.add(t); render(); });
  on("[data-esp]", b=>{ const t=b.dataset.esp; S.f.esp.has(t)?S.f.esp.delete(t):S.f.esp.add(t); render(); });
  const per=$("#periodo"); if(per) per.onchange=()=>{ S.f.periodo=per.value; render(); };
  const q=$("#q"); if(q) q.oninput=()=>{ S.f.q=q.value; const pos=q.selectionStart; render(); const nq=$("#q"); nq.focus(); nq.setSelectionRange(pos,pos); };
  const ej=$("#btnEjemplos"); if(ej) ej.onclick=cargarEjemplos;
  const ba=$("#btnActualizar"); if(ba) ba.onclick=async()=>{ ba.textContent="🔄 Actualizando…"; await refrescarDatos(true); };
  const vt=$("#btnVerTodos"); if(vt) vt.onclick=()=>{ Object.assign(S.f,{perdido:true,visto:true,resguardo:true,periodo:"todo",q:""}); S.f.esp=new Set(["perro","gato"]); S.f.tam=new Set(ORDEN_TAM); render(); };
  const bh=$("#btnHuellas"); if(bh) bh.onclick=analizarFotosPendientes;
  on(".tarjeta[data-id], .lado[data-id]", el=>{ if(S.vista==="form"){ cerrarForm(); } abrirDetalle(el.dataset.id); });
  on("[data-volver]", ()=>{ S.sel=null; capaMatch.clearLayers(); S.vista=S.tab; limpiarHash(); render(); });
  on("[data-vermatch]", (b,e)=>{ e.stopPropagation(); const [p,vv]=b.dataset.vermatch.split("|"); verMatch(p,vv); });
  on("[data-descartar]", async (b,e)=>{ e.stopPropagation(); const [p,vv]=b.dataset.descartar.split("|");
    try{ await Store.descartar(p,vv); S.descartes.add(p+"|"+vv); capaMatch.clearLayers(); render(); toast("Coincidencia descartada"); }catch(err){ toast("Error: "+err.message); } });
  on("[data-copiar]", async ()=>{ const r=S.reportes.find(x=>x.id===S.sel); toast(await copiar(ficha(r))?"Ficha copiada: pégala en Facebook o WhatsApp":"No se pudo copiar"); });
  on("[data-ir-mant]", ()=>irAMantenimiento());
  on("[data-compartir]", ()=>{ const r=S.reportes.find(x=>x.id===S.sel); if(!r) return; if(!window.SP_Compartir) return toast("Falta el archivo compartir.js"); SP_Compartir.abrir(r, Store.urlFoto(r.foto_path)); });
  on("[data-editar]", ()=>abrirForm(S.sel));
  on("[data-estado]", b=>cambiar(S.sel,{estado:b.dataset.estado}, b.dataset.estado==="reunido"?"¡Qué alegría! Marcado como reunido 🏠":"Reporte reabierto"));
  on("[data-resguardar]", ()=>abrirForm(S.sel, {tipo:"resguardo"}));
  on("[data-borrar]", b=>confirmar(b, ()=>borrar(S.sel)));
  on("[data-aprobar]", ()=>aprobar(S.sel));
  on("[data-rechazar]", b=>confirmar(b, ()=>rechazar(S.sel)));
  on("[data-otro]", ()=>{ S.ligaDueno=null; abrirForm(null); });
  on("[data-copiar-liga]", async()=>toast(await copiar(S.ligaDueno)?"Liga copiada: guárdala en un lugar seguro":"No se pudo copiar; mantén presionado el recuadro para copiarla"));
  if(S.vista==="form"){ enlazarForm(); enlazarAuto("fRaza", RAZAS[S.form.especie]); }
  if(["adopcion","adop_form","solicitud"].includes(S.vista)) enlazarAdopcion();
  if(S.vista==="equipo") enlazarEquipo();
  if(S.vista==="ligas") enlazarLigas();
  if(S.vista==="adop_form" && S.adop.form) enlazarAuto("aRaza", RAZAS[S.adop.form.especie]);
}
function enlazarForm(){
  const F=S.form, v=$("#vista");
  const c=v.querySelector("[data-cancelar]"); if(c) c.onclick=()=>cerrarForm();
  const pk=v.querySelector("[data-pickmapa]"); if(pk) pk.onclick=()=>entrarAPick();
  v.querySelectorAll("[data-especie]").forEach(b=>b.onclick=()=>{ leerForm(); F.especie=b.dataset.especie; if(!F.radioTocado) F.radio_km=radioSugerido(F.especie,F.tamano); actualizarCirculo(); S.dups=[]; render(); });
  v.querySelectorAll("[data-tipo]").forEach(b=>b.onclick=()=>{ leerForm(); F.tipo=b.dataset.tipo; S.dups=[]; render(); });
  v.querySelectorAll("[data-tamano]").forEach(b=>b.onclick=()=>{ leerForm(); F.tamano=b.dataset.tamano; if(!F.radioTocado) F.radio_km=radioSugerido(F.especie,F.tamano); actualizarCirculo(); render(); });
  const rad=$("#fRadio");
  if(rad) rad.oninput=()=>{ F.radio_km=Number(rad.value); F.radioTocado=true; $("#oRadio").textContent=fmtKm(F.radio_km); actualizarCirculo(); };
  $("#fZona").oninput=()=>{ F.zonaManual=true; };
  const foto=$("#fFoto"), prev=$("#fPrev");
  if(F.fotoArchivo || F.foto_path){ prev.src = F.fotoArchivo ? URL.createObjectURL(F.fotoArchivo) : Store.urlFoto(F.foto_path); prev.style.display="block"; }
  if(foto) foto.onchange=()=>{ const f=foto.files[0]; if(!f) return; F.fotoArchivo=f; F.fotoPropia=true; prev.src=URL.createObjectURL(f); prev.style.display="block"; };
  const dok=v.querySelector("[data-dupok]"); if(dok) dok.onclick=()=>{ F.dupOk=true; guardar(); };
  const cap=$("#fCaptura"); if(cap) cap.onchange=()=>{ const f=cap.files[0]; if(f) procesarCaptura(f); };
  const bia=v.querySelector("[data-ia]"); if(bia) bia.onclick=()=>reanalizarConIA();
  const brc=v.querySelector("[data-recortar]"); if(brc) brc.onclick=async()=>{ leerForm(); await recortarDesdeCaptura(true); };
  $("#formRep").onsubmit=e=>{ e.preventDefault(); guardar(); };
}
function actualizarCirculo(){ if(circNuevo && S.form) circNuevo.setRadius(Number(S.form.radio_km)*1000); }
function leerForm(){
  const F=S.form, val=id=>{ const el=$(id); return el?el.value.trim():undefined; };
  const m={zona:"#fZona",fecha_evento:"#fFecha",nombre_perro:"#fNombre",raza:"#fRaza",color:"#fColor",sexo:"#fSexo",senas:"#fSenas",contacto_nombre:"#fCNombre",contacto_telefono:"#fCTel",contacto_notas:"#fCNotas",fuente_url:"#fFuente",web:"#fWeb"};
  for(const k in m){ const x=val(m[k]); if(x!==undefined) F[k]=x; }
  const cs=$("#fConsent"); if(cs) F.consent=cs.checked;
}
function abrirForm(id, extra){
  const base = id ? S.reportes.find(r=>r.id===id) : null;
  S.editId = id || null; S.dups=[];
  S.form = base ? Object.assign({}, base, {especie:esp(base), radioTocado:true, zonaManual:!!base.zona, ubicada:true}, extra||{}) : {
    especie:"perro", tipo:"perdido", tamano:"mediano", radio_km:radioSugerido("perro","mediano"), fecha_evento:hoyISO(), sexo:"desconocido", lat:null, lng:null
  };
  S.vista="form"; if(capaMatch) capaMatch.clearLayers();
  if(!S.modoAntesForm) S.modoAntesForm=S.modo||"ambos";
  setVista(PUBLICO?"ambos":"lista"); render();
  const ll = base ? L.latLng(base.lat,base.lng) : map.getCenter();
  if(base){ ponerPin(ll); map.setView(ll, Math.max(map.getZoom(),14)); }
  else { ponerPin(ll); clearTimeout(geoT); S.form.ubicada=false; const c=$("#fCoords"); if(c) c.textContent="Aún sin ubicación"; }
}
function cerrarForm(){ salirDePick(); quitarPin(); S.form=null; S.editId=null; S.dups=[]; S.vista = S.sel ? "detalle" : S.tab; restaurarModo(); render(); if(_refrescoPendiente) refrescarDatos(false); }
function restaurarModo(){ if(S.modoAntesForm){ setVista(S.modoAntesForm); S.modoAntesForm=null; } }
// Paso "marcar en el mapa": se ve solo el mapa con una barra para confirmar
function entrarAPick(){
  leerForm(); const F=S.form; if(!F) return;
  S.pick={lat:F.lat, lng:F.lng, ubicada:F.ubicada};
  document.body.classList.add("pick"); setVista("mapa");
  $("#barraConfirm").style.display="flex"; $("#barraPick").style.display="flex";
  if(pinNuevo){ map.setView(pinNuevo.getLatLng(), Math.max(map.getZoom(), F.ubicada?16:13)); }
  if(!F.ubicada && (F.busquedaPendiente||F.zona)){ $("#qDir").value=F.busquedaPendiente||F.zona; buscarDireccion(); }
}
function salirDePick(){ S.pick=null; document.body.classList.remove("pick"); const b=$("#barraConfirm"); if(b) b.style.display="none"; $("#resultados").style.display="none"; if(!PUBLICO) $("#barraPick").style.display="none"; }
function confirmarUbicacion(){
  const F=S.form; if(!F) return salirDePick();
  if(pinNuevo){ fijarUbicacion(pinNuevo.getLatLng()); }
  F.ubicada=true; F.busquedaPendiente=null;
  salirDePick(); setVista(PUBLICO?"ambos":"lista"); render();
  toast("📍 Ubicación confirmada");
}
function cancelarUbicacion(){
  const F=S.form, P=S.pick;
  if(F && P){ F.ubicada=P.ubicada; if(P.lat!=null){ const ll=L.latLng(P.lat,P.lng); if(pinNuevo){ pinNuevo.setLatLng(ll); circNuevo.setLatLng(ll); } F.lat=P.lat; F.lng=P.lng; } }
  salirDePick(); setVista(PUBLICO?"ambos":"lista"); render();
}

/* ---------- Capturas de Facebook ---------- */
function puedeCapturas(){ return !PUBLICO && !!window.SP_Captura && (CFG.CAPTURAS_PARA!=="admins" || S.admin); }
const TIPOS_GENERICOS=/^(city|town|state|country|county|municipality|administrative|region|province)$/;
function dentroDeCaja(lat,lng){ const [o,n,e,s]=CFG.CAJA_BUSQUEDA; return lng>=o && lng<=e && lat>=s && lat<=n; }
async function geoNominatim(q){
  const [o,n,e,s]=CFG.CAJA_BUSQUEDA;
  try{
    const arr=await (await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&countrycodes=mx&accept-language=es&viewbox=${o},${n},${e},${s}&bounded=1&q=${encodeURIComponent(q)}`)).json();
    const r=(arr||[]).find(x=>!TIPOS_GENERICOS.test(x.addresstype||x.type||""));
    return r ? L.latLng(+r.lat,+r.lon) : null;
  }catch(err){ return null; }
}
async function geoPhoton(q){
  const [o,n,e,s]=CFG.CAJA_BUSQUEDA, c=CFG.CENTRO;
  try{
    const j=await (await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=6&lat=${c[0]}&lon=${c[1]}&bbox=${o},${s},${e},${n}`)).json();
    const f=(j.features||[]).find(x=>{ const [lng,lat]=x.geometry.coordinates; return dentroDeCaja(lat,lng) && !TIPOS_GENERICOS.test((x.properties||{}).type||""); });
    return f ? L.latLng(f.geometry.coordinates[1], f.geometry.coordinates[0]) : null;
  }catch(err){ return null; }
}
async function geocodificar(q){ return (await geoNominatim(q)) || (await geoPhoton(q)); }
// Intenta varias combinaciones con dos buscadores gratuitos. Regresa {ll, como} o null.
async function ubicarDireccion({calle, colonia, municipio, lat, lng}){
  const mun=municipio||CFG.CIUDAD, consultas=[];
  if(calle && colonia) consultas.push(`${calle}, ${colonia}, ${mun}`);
  if(colonia){ consultas.push(`${colonia}, ${mun}`); consultas.push(`${colonia}, ${CFG.CIUDAD}`); consultas.push(`Fraccionamiento ${colonia}, ${mun}`); }
  if(calle) consultas.push(`${calle}, ${mun}`);
  for(const q of [...new Set(consultas)]){ const ll=await geocodificar(q); if(ll) return {ll, como:"buscador"}; }
  if(typeof lat==="number" && typeof lng==="number" && dentroDeCaja(lat,lng)) return {ll:L.latLng(lat,lng), como:"ia"};
  return null;
}
// Coloca el pin (o deja la búsqueda lista para que el voluntario elija)
async function ponerPinDesdeTexto(datos){
  const F=S.form; if(!F || (F.ubicada && !F.pinAuto)) return "";
  if(!datos.calle && !datos.colonia && datos.lat==null) return "";
  cargando(true,"Buscando la ubicación en el mapa…");
  const r=await ubicarDireccion(datos);
  cargando(false);
  if(!S.form) return "";
  if(r){ map.setView(r.ll, r.como==="ia"?15:16); moverPin(r.ll); S.form.pinAuto=true;
    return r.como==="ia" ? "📍 Ubicación APROXIMADA (calculada por la IA): revísala y mueve el pin." : "📍 Pin colocado: revisa que esté en el lugar exacto."; }
  S.form.busquedaPendiente=[datos.calle,datos.colonia].filter(Boolean).join(", ");
  return "📍 No encontré el lugar exacto: toca «Marcar en el mapa» para ubicarlo.";
}
// Un solo paso: se sube la imagen → la IA la analiza sola (o la lectura gratuita si no hay IA)
// → se llenan los datos y el pin → solo se pide confirmar el recorte del animal.
async function procesarCaptura(file){
  leerForm(); const F=S.form; if(!F) return;
  F.capturaArchivo=file; F.cajaIA=null; F.fotoArchivo=null; F.fotoPropia=false; F.analisis=null;
  let res=null;
  if(puedeIA()) res=await analizarConIA(true);
  if(!res) res=await analizarConLectura();
  if(!res || !S.form) return;
  await recortarDesdeCaptura(false);
  toast(res.msg + (S.form && S.form.fotoArchivo && S.form.cajaIA ? " 📷 La IA eligió la foto del animal; si no te gusta, usa ✂️ Cambiar recorte." : ""));
}
// Recorta con la caja que propuso la IA (sin preguntar y sin gastar otra consulta)
async function recorteAutomatico(file, caja){
  try{
    const url=URL.createObjectURL(file), img=await cargarImagen(url,false); URL.revokeObjectURL(url);
    const [y0,x0,y1,x1]=caja, pad=0.01;
    const sx=Math.max(0,(x0/1000-pad)*img.width), sy=Math.max(0,(y0/1000-pad)*img.height);
    const sw=Math.min(img.width-sx,((x1-x0)/1000+2*pad)*img.width), sh=Math.min(img.height-sy,((y1-y0)/1000+2*pad)*img.height);
    if(sw<40 || sh<40) return null;
    const c=document.createElement("canvas"); c.width=Math.round(sw); c.height=Math.round(sh);
    c.getContext("2d").drawImage(img,sx,sy,sw,sh,0,0,c.width,c.height);
    const b=await new Promise(r=>c.toBlob(r,"image/jpeg",0.92));
    return b ? new File([b],"recorte.jpg",{type:"image/jpeg"}) : null;
  }catch(e){ return null; }
}
async function recortarDesdeCaptura(preguntar){
  const F=S.form; if(!F || !F.capturaArchivo) return;
  if(!preguntar && F.cajaIA){
    const auto=await recorteAutomatico(F.capturaArchivo, F.cajaIA);
    if(auto && S.form){ S.form.fotoArchivo=auto; S.form.fotoPropia=false; render(); return; }
  }
  const foto=await abrirRecorte(F.capturaArchivo, F.cajaIA);
  if(foto && S.form){ S.form.fotoArchivo=foto; S.form.fotoPropia=false; render(); }
}
async function analizarConLectura(){
  const F=S.form; let texto="";
  try{
    cargando(true,"Leyendo la imagen… (la primera vez tarda un poco)");
    texto=await window.SP_Captura.leerTexto(F.capturaArchivo, p=>cargando(true,`Leyendo la imagen… ${p}%`));
  }catch(err){ cargando(false); toast("No se pudo leer la imagen: "+err.message); return {msg:"Llena los datos a mano."}; }
  cargando(false);
  if(!S.form) return null;
  const d=window.SP_Captura.parsear(texto, hoyISO());
  F.ocrTexto=texto.trim(); F.analisis="lectura";
  for(const k of ["tipo","especie","tamano","sexo","fecha_evento"]) if(d[k]) F[k]=d[k];
  for(const k of ["raza","color","senas","nombre_perro","contacto_telefono","contacto_nombre","contacto_notas","fuente_url","zona"]) if(d[k] && !F[k]) F[k]=d[k];
  if(d.zona) F.zonaManual=true;
  if(!F.radioTocado) F.radio_km=radioSugerido(F.especie,F.tamano);
  actualizarCirculo(); S.dups=[]; render();
  const z=(d.zonaBusqueda||"").split(",").map(x=>x.trim()).filter(Boolean);
  const msgPin=await ponerPinDesdeTexto({calle:z.length>1?z[0]:null, colonia:z.length>1?z[z.length-1]:z[0]});
  const n=d.detectados.length;
  return {msg: n ? `Llené ${n} dato${n>1?"s":""} (lectura gratuita). ${msgPin||"Marca la ubicación en el mapa."} Revisa todo antes de guardar.` : "No encontré datos claros en la imagen; llénalos a mano."};
}
function puedeIA(){ return !PUBLICO && !MODO_DEMO && CFG.IA_PARA!=="nadie" && (CFG.IA_PARA!=="admins" || S.admin); }
// automatico=true: si falla, no molesta con error (se usa la lectura gratuita en su lugar)
async function analizarConIA(automatico){
  const F=S.form; if(!F || !F.capturaArchivo) return null;
  let d, aviso="";
  try{
    cargando(true,"✨ La IA está analizando la imagen…");
    const blob=await comprimir(F.capturaArchivo,1600,0.85);
    const b64=(await blobADataURL(blob)).split(",")[1];
    const r=await Store.leerConIA(b64); d=r.datos;
    if(typeof r.restantes==="number" && r.restantes<=5) aviso=` Te quedan ${r.restantes} análisis con IA hoy.`;
  }catch(err){
    cargando(false);
    if(automatico){ toast("IA no disponible ("+err.message+"). Uso la lectura gratuita."); await new Promise(r=>setTimeout(r,1200)); }
    else toast("IA: "+err.message);
    return null;
  }
  cargando(false);
  if(!S.form) return null;
  F.analisis="ia";
  const map1={tipo:"tipo",especie:"especie",tamano:"tamano",sexo:"sexo",fecha:"fecha_evento",raza:"raza",color:"color",senas:"senas",telefono:"contacto_telefono",contacto_nombre:"contacto_nombre"};
  let n=0;
  for(const k in map1){ if(d[k] && !(k==="sexo" && d[k]==="desconocido")){ F[map1[k]]=d[k]; n++; } }
  if(d.nombre){ F.nombre_perro=d.nombre; n++; }
  const zona=[d.calle,d.colonia].filter(Boolean).join(", ");
  if(zona){ F.zona=zona; F.zonaManual=true; n++; }
  if(d.recompensa && !/recompensa/i.test(F.contacto_notas||"")) F.contacto_notas=[F.contacto_notas,"Ofrecen recompensa"].filter(Boolean).join(" · ");
  if(!F.radioTocado) F.radio_km=radioSugerido(F.especie,F.tamano);
  F.cajaIA=d.foto_animal||null;
  actualizarCirculo(); S.dups=[]; render();
  const msgPin=await ponerPinDesdeTexto({calle:d.calle, colonia:d.colonia, municipio:d.municipio, lat:d.lat, lng:d.lng});
  const viejo = F.fecha_evento && diasDesde(F.fecha_evento)>60 ? ` ⚠️ La fecha quedó ${fmtFecha(F.fecha_evento)}: revisa que sea correcta.` : "";
  return {msg:`✨ La IA llenó ${n} dato${n===1?"":"s"}. ${msgPin}${viejo} Revisa todo antes de guardar.${aviso}`};
}
// Botón manual "Analizar con IA" (cuando se usó la lectura gratuita)
async function reanalizarConIA(){
  leerForm(); const r=await analizarConIA(false);
  if(r && S.form){ await recortarDesdeCaptura(false); toast(r.msg + (S.form && S.form.cajaIA ? " 📷 La IA eligió la foto del animal; si no te gusta, usa ✂️ Cambiar recorte." : "")); }
}
function abrirRecorte(file, caja){
  return new Promise(async res=>{
    let img; const url=URL.createObjectURL(file);
    try{ img=await cargarImagen(url,false); }catch(e){ URL.revokeObjectURL(url); return res(null); }
    const ov=document.createElement("div"); ov.id="recorte";
    ov.innerHTML=`<div class="caja"><b>✂️ Recorta la foto del animal</b>
      <p class="ayuda">Arrastra el dedo o el mouse sobre la foto del perrito o gatito. Solo ese recorte se publica como foto del reporte (la captura completa no se guarda).</p>
      <canvas></canvas>
      <div class="acciones"><button class="btn primario" data-r="ok" disabled>Usar recorte</button>
      <button class="btn borde" data-r="no">Sin foto por ahora</button></div></div>`;
    document.body.appendChild(ov);
    const cv=ov.querySelector("canvas"), ctx=cv.getContext("2d"), ok=ov.querySelector('[data-r="ok"]');
    const k=Math.min((Math.min(window.innerWidth,700)-48)/img.width, (window.innerHeight-230)/img.height, 1);
    cv.width=Math.max(1,Math.round(img.width*k)); cv.height=Math.max(1,Math.round(img.height*k));
    let sel=null, ini=null;
    const dibujar=()=>{ ctx.drawImage(img,0,0,cv.width,cv.height);
      if(sel){ ctx.fillStyle="rgba(0,0,0,.5)"; ctx.fillRect(0,0,cv.width,cv.height);
        ctx.drawImage(img, sel.x/k, sel.y/k, sel.w/k, sel.h/k, sel.x, sel.y, sel.w, sel.h);
        ctx.strokeStyle="#c8893f"; ctx.lineWidth=3; ctx.strokeRect(sel.x,sel.y,sel.w,sel.h); } };
    if(Array.isArray(caja) && caja.length===4){
      sel={x:caja[1]/1000*cv.width, y:caja[0]/1000*cv.height, w:(caja[3]-caja[1])/1000*cv.width, h:(caja[2]-caja[0])/1000*cv.height};
      ok.disabled=false; ov.querySelector(".ayuda").textContent="La IA marcó la foto del animal. Si no quedó bien, vuelve a arrastrar para ajustarla. Solo este recorte se publica.";
    }
    dibujar();
    const pos=e=>{ const r=cv.getBoundingClientRect();
      return {x:Math.max(0,Math.min(cv.width,(e.clientX-r.left)*cv.width/r.width)), y:Math.max(0,Math.min(cv.height,(e.clientY-r.top)*cv.height/r.height))}; };
    cv.onpointerdown=e=>{ e.preventDefault(); ini=pos(e); sel=null; try{ cv.setPointerCapture(e.pointerId); }catch(_){} };
    cv.onpointermove=e=>{ if(!ini) return; const p=pos(e); sel={x:Math.min(ini.x,p.x), y:Math.min(ini.y,p.y), w:Math.abs(p.x-ini.x), h:Math.abs(p.y-ini.y)}; dibujar(); };
    cv.onpointerup=()=>{ ini=null; ok.disabled=!(sel && sel.w>15 && sel.h>15); };
    const cerrar=v=>{ ov.remove(); URL.revokeObjectURL(url); res(v); };
    ov.querySelector('[data-r="no"]').onclick=()=>cerrar(null);
    ok.onclick=()=>{
      const c=document.createElement("canvas"); c.width=Math.round(sel.w/k); c.height=Math.round(sel.h/k);
      c.getContext("2d").drawImage(img, sel.x/k, sel.y/k, sel.w/k, sel.h/k, 0, 0, c.width, c.height);
      c.toBlob(b=>cerrar(b ? new File([b],"recorte.jpg",{type:"image/jpeg"}) : null), "image/jpeg", 0.92);
    };
  });
}

async function guardar(){
  leerForm(); const F=S.form;
  if(!F.ubicada) return toast(PUBLICO?"Mueve el pin o toca el mapa en el lugar exacto":"Falta la ubicación: toca «📍 Marcar en el mapa»");
  if(PUBLICO && F.tipo!=="visto" && !F.contacto_telefono) return toast("El teléfono de contacto es obligatorio para este tipo de reporte");
  if(!PUBLICO && F.tipo!=="visto" && !F.contacto_telefono && !F.contacto_nombre && !F.fuente_url && !F.sinContactoOk){
    F.sinContactoOk=true;
    return toast("No hay teléfono, nombre ni liga de la publicación. Si de verdad no hay datos, toca Guardar otra vez.");
  }
  if(PUBLICO && F.contacto_telefono && !F.consent) return toast("Marca la casilla de consentimiento para compartir tu contacto");
  if(F.fuente_url && !/^https?:\/\//i.test(F.fuente_url)) F.fuente_url="https://"+F.fuente_url;
  if(!PUBLICO && !S.editId && !F.dupOk){
    S.dups=posiblesDuplicados(F);
    if(S.dups.length){ render(); const c=$("#cajaDups"); if(c) c.scrollIntoView({behavior:"smooth",block:"center"}); return; }
  }
  if(PUBLICO){
    if(F.web) { S.vista="gracias"; quitarPin(); return render(); }                // trampa para bots
    try{ const n=JSON.parse(localStorage.getItem("sp_envios")||"[]").filter(t=>Date.now()-t<36e5); if(n.length>=5) return toast("Has enviado varios reportes seguidos; espera un rato, por favor."); }catch(e){}
  }
  cargando(true, F.fotoArchivo?"Subiendo foto…":"Guardando…");
  try{
    let foto_path=F.foto_path||null, huella=F.huella||null;
    if(F.fotoArchivo && F.fotoArchivo===F.capturaArchivo) F.fotoArchivo=null;   // la captura completa nunca se publica
    if(F.fotoArchivo){
      const blob=await comprimir(F.fotoArchivo, MODO_DEMO?800:1280, MODO_DEMO?0.7:0.75);
      foto_path=await Store.subirFoto(blob, MODO_DEMO?null:await comprimir(blob, 240, 0.7));
      if(!PUBLICO){
        cargando(true,"Analizando foto con IA… (la primera vez tarda un poco)");
        const url=URL.createObjectURL(blob);
        try{ huella=await huellaSegura(await cargarImagen(url,false)); } finally { URL.revokeObjectURL(url); }
      } else huella=null;
    }
    const reg={
      especie:F.especie, tipo:F.tipo, tamano:F.tamano, lat:F.lat, lng:F.lng,
      radio_km:Number(F.radio_km)||radioSugerido(F.especie,F.tamano), fecha_evento:F.fecha_evento||hoyISO(),
      zona:F.zona||null, raza:F.raza||null, color:F.color||null, sexo:F.sexo||"desconocido", senas:F.senas||null,
      nombre_perro:F.tipo==="perdido"?(F.nombre_perro||null):null, foto_path,
      contacto_nombre:F.contacto_nombre||null, contacto_telefono:F.contacto_telefono||null, contacto_notas:F.contacto_notas||null,
      fuente_url:F.fuente_url||null
    };
    if(PUBLICO){
      reg.radio_km=radioSugerido(F.especie,F.tamano);
      let clave=null; try{ clave=await nuevaClaveDueno(); reg.token_hash=clave.hash; }catch(e){ console.warn("Sin liga privada:", e); }
      const id=await Store.crearPublico(reg);
      S.ligaDueno = clave ? new URL(`mi-reporte.html#${id}.${clave.token}`, location.href).href : null;
      if(clave){ try{ const m=JSON.parse(localStorage.getItem("sp_mis_reportes")||"[]"); m.unshift({id, token:clave.token, fecha:new Date().toISOString(), tipo:reg.tipo, especie:reg.especie, nombre:reg.nombre_perro||reg.raza||""}); localStorage.setItem("sp_mis_reportes", JSON.stringify(m.slice(0,20))); }catch(e){} }
      try{ const n=JSON.parse(localStorage.getItem("sp_envios")||"[]"); n.push(Date.now()); localStorage.setItem("sp_envios",JSON.stringify(n)); }catch(e){}
      Store.avisar(id);
      quitarPin(); S.form=null; S.vista="gracias"; render(); return;
    }
    reg.huella=huella;
    let r;
    if(S.editId){ r=await Store.actualizar(S.editId, reg); S.reportes=S.reportes.map(x=>x.id===r.id?r:x); Store.avisar(r.id); }
    else { r=await Store.crear(reg); S.reportes.push(r); Store.avisar(r.id); }
    quitarPin(); S.form=null; S.editId=null; S.dups=[]; S.vista=S.tab; restaurarModo();
    calcularCoincidencias();
    const n=S.coincid.filter(m=>m.p.id===r.id||m.v.id===r.id).length;
    if(r.estado==="pendiente") toast("Enviado a revisión ⏳ Aparecerá en el mapa cuando lo aprueben.");
    else toast(n ? `Guardado. ¡Hay ${n} posible${n>1?"s":""} coincidencia${n>1?"s":""}! 🔎` : "Reporte guardado");
    abrirDetalle(r.id);
  }catch(err){ console.error(err); toast("No se pudo guardar: "+(err.message||err)); }
  finally{ cargando(false); }
}
async function cambiar(id,patch,msg){
  try{ const r=await Store.actualizar(id,patch); S.reportes=S.reportes.map(x=>x.id===id?r:x); toast(msg); render(); }
  catch(err){ toast("Error: "+err.message); }
}
function confirmar(btn, accion){
  if(btn.dataset.confirmar){ accion(); return; }
  const txt=btn.textContent; btn.dataset.confirmar="1"; btn.textContent="¿Seguro? Toca otra vez";
  setTimeout(()=>{ if(btn.isConnected){ delete btn.dataset.confirmar; btn.textContent=txt; } },4000);
}
async function borrar(id){
  try{ await Store.borrar(id); S.reportes=S.reportes.filter(x=>x.id!==id); S.sel=null; S.vista=S.tab; limpiarHash(); toast("Reporte eliminado"); render(); }
  catch(err){ toast("Error: "+err.message); }
}
async function aprobar(id){
  const r=S.reportes.find(x=>x.id===id); if(!r) return;
  cargando(true, r.foto_path&&!r.huella ? "Analizando foto con IA…" : "Aprobando…");
  try{
    const patch={estado:"activo"};
    if(r.foto_path && !r.huella){ try{ patch.huella=await huellaSegura(await cargarImagen(Store.urlFoto(r.foto_path), true)); }catch(e){} }
    const n=await Store.actualizar(id,patch); S.reportes=S.reportes.map(x=>x.id===id?n:x);
    Store.avisar(id);
    toast("Aprobado: ya aparece en el mapa"); render();
  }catch(err){ toast("Error: "+err.message); }
  finally{ cargando(false); }
}
async function rechazar(id){
  const r=S.reportes.find(x=>x.id===id); if(!r) return;
  try{ await Store.borrar(id); try{ await Store.borrarFoto(r.foto_path); }catch(e){}
    S.reportes=S.reportes.filter(x=>x.id!==id); S.sel=null; S.vista="revisar"; S.tab="revisar"; toast("Reporte rechazado"); render(); }
  catch(err){ toast("Error: "+err.message); }
}
async function analizarFotosPendientes(){
  const lista=activos().filter(r=>r.foto_path && !r.huella);
  let ok=0;
  for(let i=0;i<lista.length;i++){
    cargando(true, `Analizando fotos con IA… ${i+1} de ${lista.length}`);
    try{
      const h=await huellaSegura(await cargarImagen(Store.urlFoto(lista[i].foto_path), true));
      if(h){ const n=await Store.actualizar(lista[i].id,{huella:h}); S.reportes=S.reportes.map(x=>x.id===n.id?n:x); ok++; }
    }catch(e){ console.warn(e); }
  }
  cargando(false); toast(ok?`Listo: ${ok} foto${ok>1?"s":""} analizada${ok>1?"s":""}`:"No se pudieron analizar (revisa tu conexión)"); render();
}
function abrirDetalle(id){
  if(S.vista==="form") return;
  S.sel=id; S.vista="detalle"; if(capaMatch) capaMatch.clearLayers();
  const r=S.reportes.find(x=>x.id===id);
  try{ history.replaceState(null,"","#r-"+id); }catch(e){}
  render();
  if(r) map.panTo([r.lat,r.lng]);
  $("#vista").scrollTop=0;
  if(panelEs("min")) panelEstado("mid");
}
function limpiarHash(){ try{ history.replaceState(null,"",location.pathname+location.search); }catch(e){} }
function verMatch(pid,vid){
  const p=S.reportes.find(x=>x.id===pid), v=S.reportes.find(x=>x.id===vid); if(!p||!v) return;
  capaMatch.clearLayers();
  L.polyline([[p.lat,p.lng],[v.lat,v.lng]],{color:"#5b3a1e",weight:3,dashArray:"8 8"}).addTo(capaMatch);
  [p,v].forEach(r=>{ const c=COLORES[r.tipo]; L.circle([r.lat,r.lng],{radius:radioEf(r)*1000,color:c,weight:2,fillOpacity:.12,fillColor:c,interactive:false}).addTo(capaMatch); });
  map.fitBounds(L.latLngBounds([[p.lat,p.lng],[v.lat,v.lng]]).pad(0.6));
  if(panelEs("max")) panelEstado("mid");
}
function ficha(r){
  const e=ESPECIES[esp(r)];
  const L1 = {perdido:`🐾 SE BUSCA · ${e.label.toUpperCase()} PERDIDO`, visto:`🐾 ${e.label.toUpperCase()} VISTO · ¿ES TUYO?`, resguardo:`🐾 ${e.label.toUpperCase()} ENCONTRADO · BUSCAMOS A SU FAMILIA`}[r.tipo];
  const partes=[L1];
  if(r.nombre_perro) partes.push(`Nombre: ${r.nombre_perro}`);
  partes.push(`Tamaño: ${tamLabel(r)}${r.raza?" · "+r.raza:""}${r.color?" · "+r.color:""}`);
  if(r.senas) partes.push(`Señas: ${r.senas}`);
  partes.push(`📍 ${r.zona||CFG.CIUDAD} · ${fmtFecha(r.fecha_evento)}`);
  if(r.contacto_telefono) partes.push(`📞 ${r.contacto_nombre?r.contacto_nombre+": ":""}${r.contacto_telefono}`);
  partes.push(r.estado!=="pendiente" && window.SP_Compartir ? `Mapa y más datos: ${SP_Compartir.liga(r.id)}` : `Mapa: https://www.google.com/maps?q=${r.lat},${r.lng}`);
  partes.push("#SherlockPaws #PerrosPerdidosQro #GatosPerdidosQro");
  return partes.join("\n");
}

/* =====================================================================
   Adopción: catálogo (voluntarios) y solicitudes (admins + revisores)
   ===================================================================== */
S.adop = { sub:"animales", animales:[], solicitudes:[], revisores:[], puedeRevisar:false, cargado:false, filtroSol:"activas", form:null, selSol:null };
const AD_ESTADOS = {disponible:"Disponible", en_proceso:"Adopción en proceso", adoptado:"Adoptado 🏠", pausado:"Pausado (oculto)"};
const SOL_ESTADOS = {nueva:"Nueva", en_revision:"En revisión", visita:"Visita agendada", aprobada:"Aprobada ✅", rechazada:"Rechazada", cancelada:"Cancelada"};
const SN = {si:"Sí", no:"No", no_se:"No se sabe"};
const urlPublica = (hash) => { try{ return new URL("adopta.html"+(hash||""), location.href).href; }catch(e){ return "adopta.html"+(hash||""); } };
async function cargarAdopcion(){
  try{
    const [an, pr] = await Promise.all([Store.adopAnimales(), Store.puedeRevisar().catch(()=>false)]);
    S.adop.animales=an; S.adop.puedeRevisar=pr;
    S.adop.solicitudes = pr ? await Store.solicitudes() : [];
    S.adop.revisores = S.admin && !MODO_DEMO ? await Store.revisores().catch(()=>[]) : [];
    S.adop.cargado=true;
  }catch(err){ toast("No se pudo cargar adopción: "+err.message); }
  if(["adopcion","adop_form","solicitud"].includes(S.vista)) render();
}
const fotoAdop = p => Store.urlFoto(p);
function badgeEstadoAd(a){ const c={disponible:"b-visto",en_proceso:"b-pendiente",adoptado:"b-reunido",pausado:"b-tam"}[a.estado]; return `<span class="badge ${c}">${AD_ESTADOS[a.estado]||a.estado}</span>`; }
function semaforoHTML(e){
  if(e.rojos && e.rojos.length) return `<span class="semaforo rojo">🔴 No apto</span>`;
  const ic={verde:"🟢",amarillo:"🟡",rojo:"🔴"}[e.semaforo]; return `<span class="semaforo ${e.semaforo}">${ic} ${e.puntos}/100</span>`; }
function evalSol(s){ return window.SP_Adopcion.evaluar(s.respuestas||{}, S.adop.animales.find(a=>a.id===s.animal_id)); }

function vistaAdopcion(){
  const A=S.adop;
  if(!window.SP_Adopcion) return `<p class="ayuda">Falta el archivo adopcion-form.js.</p>`;
  if(!A.cargado) return `<p class="ayuda">Cargando…</p>`;
  const nuevas=A.solicitudes.filter(x=>x.estado==="nueva").length;
  let h=`<div class="subtabs">
    <button class="chip ${A.sub==="animales"?"on":""}" data-sub="animales">🐾 En adopción (${A.animales.filter(a=>a.estado!=="adoptado").length})</button>
    ${A.puedeRevisar?`<button class="chip ${A.sub==="solicitudes"?"on":""}" data-sub="solicitudes">📨 Solicitudes${nuevas?` (${nuevas} nuevas)`:""}</button>`:""}
    ${S.admin?`<button class="chip ${A.sub==="revisores"?"on":""}" data-sub="revisores">👥 Revisores</button>`:""}
    <button class="chip" data-recargar-adop>🔄</button></div>`;
  if(A.sub==="solicitudes" && A.puedeRevisar) return h+vistaListaSolicitudes();
  if(A.sub==="revisores" && S.admin) return h+vistaRevisores();
  h+=`<div class="acciones" style="margin-bottom:10px">${S.prueba?"":`<button class="btn primario chico" data-nuevo-animal>+ Agregar animal en adopción</button>`}
      <button class="btn chico" data-copiar-pub>🔗 Copiar liga pública</button></div>
      <p class="ayuda" style="margin-top:0">La página pública <b>adopta.html</b> muestra los animales "Disponibles" y "En proceso", y ahí la gente llena la solicitud.</p>`;
  if(!A.animales.length) return h+`<div class="vacio"><img src="logo.jpg" alt=""><p>Aún no hay animales en adopción.</p></div>`;
  const orden={disponible:0,en_proceso:1,pausado:2,adoptado:3};
  return h+A.animales.slice().sort((a,b)=>orden[a.estado]-orden[b.estado]).map(a=>{
    const ns=A.solicitudes.filter(x=>x.animal_id===a.id && !["rechazada","cancelada"].includes(x.estado)).length;
    return `<div class="tarjeta" data-animal="${esc(a.id)}">
      ${a.fotos&&a.fotos[0]?imgMini(a.fotos[0],"foto"):`<div class="foto">${a.especie==="gato"?"🐈":"🐕"}</div>`}
      <div class="info"><div class="t1">${esc(a.nombre)} ${badgeEstadoAd(a)}</div>
      <div class="t2">${a.especie==="gato"?"Gato":"Perro"} · ${esc(TAM.perro[a.tamano]?.label||"")}${a.edad?" · "+esc(a.edad):""}</div>
      ${A.puedeRevisar&&ns?`<div class="t2">📨 ${ns} solicitud${ns>1?"es":""}</div>`:""}</div></div>`; }).join("");
}
function vistaListaSolicitudes(){
  const A=S.adop, f=A.filtroSol;
  const grupos={activas:x=>["nueva","en_revision","visita"].includes(x.estado), aprobada:x=>x.estado==="aprobada", rechazada:x=>["rechazada","cancelada"].includes(x.estado), todas:()=>true};
  const lista=A.solicitudes.filter(grupos[f]);
  let h=`<div class="filtros">${[["activas","Por atender"],["aprobada","Aprobadas"],["rechazada","Rechazadas"],["todas","Todas"]].map(([k,t])=>`<button class="chip ${f===k?"on":""}" data-fsol="${k}">${t}</button>`).join("")}</div>`;
  if(!lista.length) return h+`<div class="vacio"><p>No hay solicitudes aquí.</p></div>`;
  return h+lista.map(x=>{ const e=evalSol(x), an=A.animales.find(a=>a.id===x.animal_id);
    return `<div class="tarjeta" data-sol="${esc(x.id)}"><div class="info">
      <div class="t1">${semaforoHTML(e)} ${esc(x.nombre)}</div>
      <div class="t2">Para: <b>${esc(an?an.nombre:"(sin animal específico)")}</b> · ${SOL_ESTADOS[x.estado]}</div>
      <div class="t2">${new Date(x.created_at).toLocaleString("es-MX",{dateStyle:"medium",timeStyle:"short"})} · ${esc(e.resumen)}</div></div></div>`; }).join("");
}
function vistaRevisores(){
  const A=S.adop;
  return `<p class="ayuda" style="margin-top:0">Los <b>administradores</b> siempre pueden revisar solicitudes. Aquí puedes nombrar a <b>voluntarios</b> de confianza para que también las vean (con domicilio, teléfono y documentos).</p>
    <div class="fila" style="margin-bottom:10px"><input class="buscar" id="revEmail" type="email" placeholder="correo del voluntario" style="margin:0"><button class="btn primario chico" data-rev-agregar>Agregar</button></div>
    ${A.revisores.length ? A.revisores.map(r=>`<div class="tarjeta" style="cursor:default"><div class="info"><div class="t1">👤 ${esc(r.email)}</div></div><button class="btn chico rojo" data-rev-quitar="${esc(r.user_id)}">Quitar</button></div>`).join("") : `<p class="ayuda">Aún no hay revisores nombrados (además de los administradores).</p>`}`;
}
function vistaAnimalForm(){
  const F=S.adop.form, sel=(id,ops,v)=>`<select id="${id}">${ops.map(([k,t])=>`<option value="${k}" ${v===k?"selected":""}>${t}</option>`).join("")}</select>`;
  const fotos=(F.fotos||[]).map((p,i)=>`<div class="mini"><img src="${esc(typeof p==="string"?fotoAdop(p):URL.createObjectURL(p))}" alt=""><button type="button" data-quitar-foto="${i}">✕</button></div>`).join("");
  const conv=[["si","Sí"],["no","No"],["no_se","No se sabe"]];
  return `<form class="form" id="formAnimal">
    <button type="button" class="volver" data-volver-adop>← Volver</button>
    <h2>${F.id?"Editar":"Nuevo animal en adopción"}</h2>
    ${F.id?`<div class="acciones" style="margin-top:-4px"><button type="button" class="btn chico primario" data-cartel-adop>📤 Compartir cartel ADÓPTAME</button></div>`:""}
    <div class="campo"><div class="seg">${Object.keys(ESPECIES).map(k=>`<button type="button" class="esp ${F.especie===k?"on":""}" data-aespecie="${k}">${ESPECIES[k].em} ${ESPECIES[k].label}</button>`).join("")}</div></div>
    <div class="campo"><label for="aNombre">Nombre *</label><input type="text" id="aNombre" maxlength="60" value="${esc(F.nombre||"")}"></div>
    <div class="campo"><label>Fotos (hasta 6; la primera es la principal)</label><input type="file" id="aFotos" accept="image/*" multiple><div class="fotos-adop">${fotos}</div></div>
    <div class="campo"><label for="aSexo">Sexo</label>${sel("aSexo",[["macho","Macho"],["hembra","Hembra"],["desconocido","No se sabe"]],F.sexo)}</div>
    <div class="campo"><label for="aEdad">Edad aproximada</label><input type="text" id="aEdad" maxlength="40" placeholder="ej. 2 años, 6 meses" value="${esc(F.edad||"")}"></div>
    <div class="campo"><label>Tamaño</label><div class="tams">${ORDEN_TAM.map(k=>`<button type="button" class="${F.tamano===k?"on":""}" data-atam="${k}"><b>${TAM[F.especie][k].label}</b><small>${TAM[F.especie][k].desc}</small></button>`).join("")}</div></div>
    <div class="campo"><label for="aRaza">Raza</label>${campoAuto("aRaza", F.raza, "Escribe o elige de la lista")}</div>
    <div class="campo"><label for="aColor">Color</label><input type="text" id="aColor" maxlength="120" value="${esc(F.color||"")}"></div>
    <div class="campo"><label>Salud</label><div class="opciones">
      <label class="op"><input type="checkbox" id="aEster" ${F.esterilizado?"checked":""}> <span>Esterilizado</span></label>
      <label class="op"><input type="checkbox" id="aVac" ${F.vacunado?"checked":""}> <span>Vacunado</span></label>
      <label class="op"><input type="checkbox" id="aDesp" ${F.desparasitado?"checked":""}> <span>Desparasitado</span></label></div></div>
    <div class="campo"><label>¿Convive bien con…?</label>
      <div class="fila" style="flex-wrap:wrap">Niños ${sel("aNinos",conv,F.convive_ninos)} Perros ${sel("aPerros",conv,F.convive_perros)} Gatos ${sel("aGatos",conv,F.convive_gatos)}</div>
      <p class="ayuda">Si pones "No", la evaluación marcará en rojo a quien tenga niños, perros o gatos según el caso.</p></div>
    <div class="campo"><label for="aCaracter">Carácter</label><textarea id="aCaracter" maxlength="500" placeholder="juguetón, tranquilo, algo tímido al inicio…">${esc(F.caracter||"")}</textarea></div>
    <div class="campo"><label for="aNec">Cuidados especiales</label><textarea id="aNec" maxlength="500" placeholder="dieta, medicamento, necesita patio…">${esc(F.necesidades||"")}</textarea></div>
    <div class="campo"><label for="aDesc">Su historia / descripción</label><textarea id="aDesc" maxlength="1500">${esc(F.descripcion||"")}</textarea></div>
    <div class="campo"><label for="aZona">Zona donde está</label><input type="text" id="aZona" maxlength="100" value="${esc(F.zona||"")}"></div>
    <div class="campo"><label for="aEstado">Estado</label>${sel("aEstado",Object.entries(AD_ESTADOS),F.estado)}</div>
    <div class="acciones"><button type="submit" class="btn primario">${F.id?"Guardar cambios":"Publicar en adopción"}</button></div>
    ${F.id?`<div class="acciones"><button type="button" class="btn chico" data-copiar-animal>🔗 Copiar liga de ${esc(F.nombre||"")}</button>
      ${(S.admin || F.created_by===S.user?.id)?`<button type="button" class="btn chico rojo" data-borrar-animal>Eliminar</button>`:""}</div>`:""}
  </form>`;
}
function vistaSolicitud(){
  const x=S.adop.solicitudes.find(s=>s.id===S.adop.selSol);
  if(!x) return `<button class="volver" data-volver-adop>← Volver</button><p>Solicitud no encontrada.</p>`;
  const AD=window.SP_Adopcion, e=evalSol(x), an=S.adop.animales.find(a=>a.id===x.animal_id), r=x.respuestas||{};
  const tel=telWa(x.telefono), msg=encodeURIComponent(`Hola ${String(x.nombre).split(" ")[0]}, te escribimos de Sherlock Paws por tu solicitud de adopción${an?" de "+an.nombre:""}.`);
  const lista=(arr,c)=>arr.length?`<ul class="motivos">${arr.map(m=>`<li>${c} ${esc(m)}</li>`).join("")}</ul>`:"";
  let h=`<div class="detalle"><button class="volver" data-volver-adop>← Volver a solicitudes</button>
    <h2>${esc(x.nombre)}</h2>
    <p>${semaforoHTML(e)} <b>${esc(e.resumen)}</b></p>
    ${e.rojos.length?`<b style="color:var(--rojo)">Motivos para no aprobar</b>${lista(e.rojos,"🔴")}`:""}
    ${e.amarillos.length?`<b style="color:#8a6400">Para revisar en la llamada o visita</b>${lista(e.amarillos,"🟡")}`:""}
    ${e.verdes.length?`<details><summary><b style="color:var(--verde)">${e.verdes.length} señales positivas</b></summary>${lista(e.verdes,"🟢")}</details>`:""}
    <p class="ayuda">La evaluación es una guía automática; la decisión final es de ustedes.</p>
    <dl class="datos"><dt>Para</dt><dd>${an?`<b>${esc(an.nombre)}</b> (${an.especie==="gato"?"gato":"perro"})`:"Solicitud general"}</dd>
      <dt>Recibida</dt><dd>${new Date(x.created_at).toLocaleString("es-MX")}</dd>
      <dt>Teléfono</dt><dd>${esc(x.telefono)}</dd><dt>Correo</dt><dd>${esc(x.email||"—")}</dd>
      <dt>Firma</dt><dd>${esc(r._firma||"—")} ${r._fecha_aceptacion?`· aceptó condiciones el ${new Date(r._fecha_aceptacion).toLocaleDateString("es-MX")}`:""}${r._consiento_datos?" · consintió el tratamiento de datos sensibles y patrimoniales":""}</dd></dl>
    <div class="acciones">${tel?`<a class="btn verde chico" href="https://wa.me/${tel}?text=${msg}" target="_blank" rel="noopener">WhatsApp</a><a class="btn borde chico" href="tel:+${tel}">Llamar</a>`:""}
      ${x.docs_borrados_at?`<span class="ayuda">🗑️ Documentos borrados el ${new Date(x.docs_borrados_at).toLocaleDateString("es-MX")} (aviso de privacidad)</span>`:`<button class="btn chico" data-doc="ine_path">🪪 Ver identificación</button><button class="btn chico" data-doc="comprobante_path">🏠 Ver comprobante</button>`}</div>
    <div class="grupo" style="margin-top:12px"><h3>Seguimiento</h3>
      <div class="campo"><label for="sEstado">Estado</label><select id="sEstado">${Object.entries(SOL_ESTADOS).map(([k,t])=>`<option value="${k}" ${x.estado===k?"selected":""}>${t}</option>`).join("")}</select></div>
      <div class="campo"><label for="sNotas">Notas internas (llamada, visita, acuerdos)</label><textarea id="sNotas" maxlength="3000">${esc(x.notas||"")}</textarea></div>
      <div class="acciones"><button class="btn primario chico" data-guardar-sol>Guardar</button>
      ${an && x.estado==="aprobada" && an.estado!=="adoptado"?`<button class="btn verde chico" data-marcar-adoptado="${esc(an.id)}">🏠 Marcar a ${esc(an.nombre)} como adoptado</button>`:""}</div></div>
    <div class="respuestas">`;
  for(const sec of AD.SECCIONES){
    const ps=sec.preguntas.filter(p=>AD.visible(p,r,an?an.especie:null) && p.id!=="nombre");
    h+=`<h4>${esc(sec.titulo)}</h4><dl>${ps.map(p=>`<dt>${esc(p.etiqueta)}</dt><dd>${esc(AD.textoRespuesta(p,r[p.id]))}</dd>`).join("")}</dl>`;
  }
  return h+`</div></div>`;
}
function abrirSolicitud(id){ S.adop.selSol=id; S.vista="solicitud"; try{ history.replaceState(null,"","#s-"+id); }catch(e){} render(); $("#vista").scrollTop=0; }
function abrirAnimalForm(id){
  const base = id ? S.adop.animales.find(a=>a.id===id) : null;
  S.adop.form = base ? Object.assign({}, base, {fotos:[...(base.fotos||[])]}) :
    {especie:"perro", sexo:"desconocido", tamano:"mediano", estado:"disponible", convive_ninos:"no_se", convive_perros:"no_se", convive_gatos:"no_se", fotos:[]};
  S.vista="adop_form"; render(); $("#vista").scrollTop=0;
}
function leerAnimalForm(){
  const F=S.adop.form, v=id=>{ const el=$(id); return el?el.value.trim():undefined; }, c=id=>{ const el=$(id); return el?el.checked:undefined; };
  Object.assign(F,{nombre:v("#aNombre"), sexo:v("#aSexo"), edad:v("#aEdad"), raza:v("#aRaza"), color:v("#aColor"), esterilizado:c("#aEster"), vacunado:c("#aVac"), desparasitado:c("#aDesp"),
    convive_ninos:v("#aNinos"), convive_perros:v("#aPerros"), convive_gatos:v("#aGatos"), caracter:v("#aCaracter"), necesidades:v("#aNec"), descripcion:v("#aDesc"), zona:v("#aZona"), estado:v("#aEstado")});
}
async function guardarAnimal(){
  leerAnimalForm(); const F=S.adop.form;
  if(!F.nombre) return toast("Ponle nombre al animalito");
  cargando(true, "Guardando…");
  try{
    const fotos=[];
    for(const f of F.fotos){ if(typeof f==="string") fotos.push(f); else { const b=await comprimir(f, MODO_DEMO?700:1280, MODO_DEMO?0.7:0.8); fotos.push(await Store.subirFoto(b, MODO_DEMO?null:await comprimir(b, 240, 0.7))); } }
    const d={especie:F.especie, nombre:F.nombre, sexo:F.sexo, edad:F.edad||null, tamano:F.tamano, raza:F.raza||null, color:F.color||null,
      esterilizado:!!F.esterilizado, vacunado:!!F.vacunado, desparasitado:!!F.desparasitado, convive_ninos:F.convive_ninos, convive_perros:F.convive_perros, convive_gatos:F.convive_gatos,
      caracter:F.caracter||null, necesidades:F.necesidades||null, descripcion:F.descripcion||null, zona:F.zona||null, fotos, estado:F.estado};
    const r=await Store.adopGuardar(F.id||null, d);
    S.adop.animales = F.id ? S.adop.animales.map(a=>a.id===r.id?r:a) : [r, ...S.adop.animales];
    S.adop.form=null; S.vista="adopcion"; S.adop.sub="animales";
    toast(F.id?"Cambios guardados":`${r.nombre} ya está publicado en adopción 🐾`); render();
  }catch(err){ toast("No se pudo guardar: "+err.message); }
  finally{ cargando(false); }
}
function enlazarAdopcion(){
  const v=$("#vista"), on=(sel,fn)=>v.querySelectorAll(sel).forEach(el=>el.onclick=e=>fn(el,e));
  on("[data-sub]", b=>{ S.adop.sub=b.dataset.sub; render(); });
  on("[data-recargar-adop]", ()=>cargarAdopcion());
  on("[data-fsol]", b=>{ S.adop.filtroSol=b.dataset.fsol; render(); });
  on("[data-nuevo-animal]", ()=>abrirAnimalForm(null));
  on("[data-animal]", el=>abrirAnimalForm(el.dataset.animal));
  on("[data-sol]", el=>abrirSolicitud(el.dataset.sol));
  on("[data-cartel-adop]", ()=>{
    const a=S.adop.animales.find(x=>x.id===S.adop.form.id); if(!a) return toast("Guarda primero los cambios");
    if(!window.SP_Compartir) return toast("Falta el archivo compartir.js");
    SP_Compartir.abrirAdopcion(a, a.fotos&&a.fotos[0]?fotoAdop(a.fotos[0]):""); });
  on("[data-volver-adop]", ()=>{ S.adop.form=null; S.vista="adopcion"; limpiarHash(); render(); });
  on("[data-copiar-pub]", async()=>toast(await copiar(urlPublica(""))?"Liga copiada: compártela en Facebook o WhatsApp":"No se pudo copiar"));
  on("[data-copiar-animal]", async()=>{ const F=S.adop.form; toast(await copiar(`🐾 ${F.nombre} busca hogar\n${urlPublica("#a-"+F.id)}`)?"Liga copiada":"No se pudo copiar"); });
  on("[data-aespecie]", b=>{ leerAnimalForm(); S.adop.form.especie=b.dataset.aespecie; render(); });
  on("[data-atam]", b=>{ leerAnimalForm(); S.adop.form.tamano=b.dataset.atam; render(); });
  on("[data-quitar-foto]", b=>{ leerAnimalForm(); S.adop.form.fotos.splice(+b.dataset.quitarFoto,1); render(); });
  const af=$("#aFotos"); if(af) af.onchange=()=>{ leerAnimalForm(); const F=S.adop.form; for(const f of af.files){ if(F.fotos.length<6) F.fotos.push(f); } if(af.files.length+F.fotos.length>6) toast("Máximo 6 fotos"); render(); };
  const fa=$("#formAnimal"); if(fa) fa.onsubmit=e=>{ e.preventDefault(); guardarAnimal(); };
  on("[data-borrar-animal]", b=>confirmar(b, async()=>{ try{ await Store.adopBorrar(S.adop.form.id); S.adop.animales=S.adop.animales.filter(a=>a.id!==S.adop.form.id); S.adop.form=null; S.vista="adopcion"; toast("Eliminado"); render(); }catch(err){ toast("Error: "+err.message); } }));
  on("[data-doc]", async b=>{
    const x=S.adop.solicitudes.find(s=>s.id===S.adop.selSol); if(!x) return;
    const w=window.open("","_blank");
    try{ const u=await Store.docUrl(x[b.dataset.doc]); if(!u){ if(w) w.close(); return toast("Los documentos solo se ven con Supabase conectado"); } if(w) w.location=u; else location.href=u; }
    catch(err){ if(w) w.close(); toast("No se pudo abrir el documento: "+err.message); }
  });
  on("[data-guardar-sol]", async()=>{
    try{ const n=await Store.solicitudActualizar(S.adop.selSol,{estado:$("#sEstado").value, notas:$("#sNotas").value.trim()||null, revisado_por:S.user&&S.user.id!=="demo"?S.user.id:null});
      S.adop.solicitudes=S.adop.solicitudes.map(s=>s.id===n.id?n:s); toast("Solicitud actualizada"); render(); }
    catch(err){ toast("Error: "+err.message); }
  });
  on("[data-marcar-adoptado]", async b=>{
    try{ const r=await Store.adopGuardar(b.dataset.marcarAdoptado,{estado:"adoptado"}); S.adop.animales=S.adop.animales.map(a=>a.id===r.id?r:a); toast(`¡${r.nombre} tiene hogar! 🏠🎉`); render(); }
    catch(err){ toast("Error: "+err.message); }
  });
  on("[data-rev-agregar]", async()=>{
    const em=$("#revEmail").value.trim(); if(!em) return;
    try{ const r=await Store.revisorAgregar(em);
      if(r==="no_existe") return toast("No hay ninguna cuenta con ese correo. Créala primero en Supabase.");
      if(r==="no_voluntario") return toast("Esa cuenta no es voluntaria de Sherlock Paws. Agrégala primero como voluntaria.");
      S.adop.revisores=await Store.revisores(); toast("Revisor agregado"); render(); }
    catch(err){ toast("Error: "+err.message); }
  });
  on("[data-rev-quitar]", async b=>{ try{ await Store.revisorQuitar(b.dataset.revQuitar); S.adop.revisores=await Store.revisores(); toast("Revisor quitado"); render(); }catch(err){ toast("Error: "+err.message); } });
}

/* =====================================================================
   Equipo (solo administradores): voluntarios y "quieren ayudar"
   ===================================================================== */
const AY_ESTADOS={nuevo:"🆕 Nuevo", contactado:"💬 Contactado", activo:"✅ Ya ayuda", descartado:"Descartado"};
async function cargarEquipo(forzar, silencioso){
  const E=S.eq; if(E.cargado && !forzar) return render();
  try{ const [l,a]=await Promise.all([Store.equipo(), Store.ayudantes()]); E.lista=l||[]; E.ayudantes=a||[]; E.error=null; }
  catch(err){ console.error(err); E.error = /function|does not exist|relation|schema cache/i.test(err.message||"") ? "Falta correr el archivo supabase_equipo.sql en Supabase → SQL Editor." : "No se pudo cargar: "+err.message; }
  E.cargado=true;
  if(!silencioso || S.vista==="equipo") render(); else { const nn=E.ayudantes.filter(a=>a.estado==="nuevo").length, ne=$("#nEquipo"); if(ne){ ne.textContent=nn; ne.style.display=nn?"":"none"; } }
}
// ===== 🔗 Ligas para compartir (todos los voluntarios) =====
function ligasPublicas(){
  const abs=u=>new URL(u, location.href).href.replace(/#.*$/,"");
  const L=[
    ["🐾","Página de inicio","./","Todas las opciones: reportar, buscar, adoptar y ayudar."],
    ["📣","Reportar un perro o gato","reportar.html","Para quien perdió, vio o tiene resguardado un animalito."],
    ["🔎","Buscar en el mapa","buscar.html","Mapa con los vistos y en resguardo; se puede buscar con una foto."],
    ["🏡","Adopción","adopta.html","Animalitos que buscan familia, con su solicitud en línea."],
    ["🏠","Ya están en casa","casa.html","Reencuentros y adopciones logradas."],
    ["🙋","¿Cómo quieres ayudar?","ayudar.html","Para quien quiere ayudar sin subir reportes."],
    ["🎁","Apoya a Sherlock Paws","apoya.html","Donativos, muro de agradecimiento y negocios aliados."],
    ["📖","Guía: perdí a mi mascota","guia.html","Qué hacer en las primeras 24 horas."],
  ].map(([e,t,u,d])=>({e,t,url:abs(u),d,ver:u==="./"?"./?inicio":""}));
  const canal=(window.SP_SITIO&&window.SP_SITIO.canal_telegram)||"";
  if(canal) L.push({e:"📢",t:"Canal de alertas en Telegram",url:canal,d:"Avisos de perros y gatos perdidos y encontrados.",externa:true});
  L.push({e:"🔒",t:"Aviso de privacidad",url:abs("privacidad.html"),d:"Cómo se cuidan los datos."});
  return L;
}
function vistaLigas(){
  const L=ligasPublicas();
  return `<div class="ligas-pub">
    <h3>🔗 Ligas para compartir</h3>
    <p class="ayuda">Así ve la página alguien sin cuenta. <b>👁️ Ver</b> la abre aquí mismo (arriba tendrás <b>← Volver a la app</b>, sin volver a iniciar sesión). <b>📋 Copiar</b> la deja lista para pegar en WhatsApp o Facebook.</p>
    <div class="acciones"><button class="btn chico" data-liga-todas>📋 Copiar todas en un mensaje</button></div>
    ${L.map((l,i)=>`<div class="liga-pub">
      <div class="liga-tit"><span class="liga-e">${l.e}</span><div><b>${esc(l.t)}</b><small>${esc(l.d)}</small><code>${esc(l.url.replace(/^https?:\/\//,""))}</code></div></div>
      <div class="acciones">
        <a class="btn chico" href="${esc(l.ver||l.url)}"${l.externa?' target="_blank" rel="noopener"':""}>👁️ Ver</a>
        <button class="btn chico" data-liga-copiar="${i}">📋 Copiar</button>
        <a class="btn chico" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(l.e+" "+l.t+" · Sherlock Paws\n"+l.url)}">💬 WhatsApp</a>
      </div></div>`).join("")}
  </div>`;
}
function enlazarLigas(){
  const L=ligasPublicas();
  document.querySelectorAll("[data-liga-copiar]").forEach(b=>b.onclick=async()=>{
    const l=L[+b.dataset.ligaCopiar]; if(await copiar(l.url)){ toast("Liga copiada ✅"); b.textContent="✅ Copiada"; setTimeout(()=>b.textContent="📋 Copiar",2000); } else toast("No se pudo copiar");
  });
  const t=$("[data-liga-todas]"); if(t) t.onclick=async()=>{
    const txt="🐾 Sherlock Paws · Querétaro\nAyudamos a perros y gatos perdidos a volver a casa.\n\n"+L.filter(l=>!/privacidad/.test(l.url)).map(l=>`${l.e} ${l.t}: ${l.url}`).join("\n");
    if(await copiar(txt)) toast("Mensaje con todas las ligas copiado ✅"); else toast("No se pudo copiar");
  };
}
function vistaEquipo(){
  const E=S.eq;
  if(!S.admin) return `<p class="ayuda">Solo los administradores ven esta sección.</p>`;
  const nuevos=E.ayudantes.filter(a=>a.estado==="nuevo").length;
  let h=`<div class="subtabs">
    <button class="chip ${E.sub==="voluntarios"?"on":""}" data-eqsub="voluntarios">👥 Voluntarios (${E.lista.length})</button>
    <button class="chip ${E.sub==="ayudantes"?"on":""}" data-eqsub="ayudantes">🙋 Quieren ayudar${nuevos?` (${nuevos} nuevo${nuevos>1?"s":""})`:` (${E.ayudantes.length})`}</button>
    <button class="chip ${E.sub==="gracias"?"on":""}" data-eqsub="gracias">💛 Gracias</button>
    <button class="chip ${E.sub==="mantenimiento"?"on":""}" data-eqsub="mantenimiento">🧹 Mantenimiento${(diasSinRespaldo()??0)>30?" ⚠️":""}</button>
    <button class="chip" data-eq-recargar title="Actualizar">🔄</button></div>`;
  if(E.sub==="mantenimiento") return h+vistaMantenimiento();
  if(E.sub==="gracias") return h+vistaMuro();
  if(!E.cargado) return h+`<p class="ayuda">Cargando…</p>`;
  if(E.error) return h+`<div class="aviso">${esc(E.error)}</div>`;
  return h+(E.sub==="ayudantes"?vistaAyudantes():vistaVoluntarios());
}
function vistaVoluntarios(){
  const L=S.eq.lista, enP=L.filter(x=>x.en_prueba).length;
  let h=`<div class="caja-agregar"><b>Agregar voluntario</b>
    <ol class="ayuda" style="margin:6px 0 8px;padding-left:18px"><li>Crea su cuenta en Supabase → <b>Authentication → Users → Add user</b> (con «Auto Confirm User»).</li><li>Escribe aquí su correo y toca <b>Agregar</b>.</li></ol>
    <div class="fila"><input type="email" id="eqEmail" placeholder="correo@ejemplo.com" autocomplete="off"><button class="btn primario chico" data-eq-agregar>Agregar</button></div>
    <label class="consent"><input type="checkbox" id="eqPrueba" checked> <span>Empieza en <b>periodo de prueba</b> (recomendado): sus reportes los revisa alguien más antes de publicarse y no puede cambiar reportes de otros.</span></label></div>`;
  if(enP) h+=`<p class="ayuda">⏳ ${enP} en periodo de prueba. Cuando veas que suben bien sus reportes, toca <b>«Ya es de confianza»</b>.</p>`;
  h+=L.map(x=>{
    const est = x.es_admin ? `<span class="badge b-tam">Admin</span>` : x.en_prueba ? `<span class="badge b-pendiente">⏳ En prueba</span>` : `<span class="badge b-visto">✅ Voluntario</span>`;
    const yo = S.user && x.user_id===S.user.id;
    return `<div class="miembro"><div class="t1"><b>${esc(x.email)}</b>${yo?" (tú)":""} ${est}</div>
      <div class="t2">${Number(x.reportes)||0} reporte${Number(x.reportes)===1?"":"s"} · desde ${x.desde?new Date(x.desde).toLocaleDateString("es-MX",{day:"numeric",month:"short",year:"numeric"}):"—"}</div>
      ${x.es_admin?"":`<div class="acciones">${x.en_prueba
          ? `<button class="btn chico verde" data-eq-confianza="${esc(x.user_id)}">✅ Ya es de confianza</button>`
          : `<button class="btn chico borde" data-eq-enprueba="${esc(x.user_id)}">⏳ Poner en prueba</button>`}
        <button class="btn chico" data-eq-bienvenida="${esc(x.email)}">💬 Copiar bienvenida</button>
        <button class="btn chico rojo" data-eq-quitar="${esc(x.user_id)}">Quitar acceso</button></div>`}</div>`;
  }).join("");
  return h;
}
function vistaAyudantes(){
  const E=S.eq, A=E.ayudantes, R=window.SP_ROLES_AYUDA||{};
  const url=new URL("ayudar.html", location.href).href;
  let h=`<div class="aviso">Comparte esta liga para que más gente se sume: <b>${esc(url.replace(/^https?:\/\//,""))}</b> <button class="btn chico" data-eq-liga>📋 Copiar liga</button></div>`;
  const cuenta=k=>A.filter(a=>k==="todos"||a.estado===k).length;
  h+=`<div class="filtros">${[...Object.keys(AY_ESTADOS),"todos"].map(k=>`<button class="chip ${E.filtro===k?"on":""}" data-eqfiltro="${k}">${k==="todos"?"Todos":AY_ESTADOS[k]} (${cuenta(k)})</button>`).join("")}</div>`;
  const lista=A.filter(a=>E.filtro==="todos"||a.estado===E.filtro);
  if(!lista.length) return h+`<div class="vacio"><img src="logo.jpg" alt=""><p>${A.length?"Nadie en este grupo.":"Aún nadie ha llenado el formulario. ¡Comparte la liga!"}</p></div>`;
  return h+lista.map(a=>{
    const tel=telWa(a.whatsapp), nombre=String(a.nombre||"").trim().split(/\s+/)[0];
    const msg=encodeURIComponent(`¡Hola ${nombre}! Soy de Sherlock Paws 🐾 Muchas gracias por querer ayudar a los perritos y gatitos de Querétaro. ¿Tienes un momento para platicar cómo te gustaría participar?`);
    return `<div class="ayudante" data-ay="${esc(a.id)}">
      <div class="t1"><b>${esc(a.nombre)}</b>${a.zona?` · 📍 ${esc(a.zona)}`:""} <span class="badge ${a.estado==="nuevo"?"b-pendiente":a.estado==="activo"?"b-visto":"b-tam"}">${AY_ESTADOS[a.estado]||a.estado}</span></div>
      <div class="t2">${a.created_at?new Date(a.created_at).toLocaleDateString("es-MX",{day:"numeric",month:"short"}):""} · 📱 ${esc(a.whatsapp)}${a.tiene_auto?" · 🚗 tiene auto":""}${a.disponibilidad?` · 🕐 ${esc(a.disponibilidad)}`:""}</div>
      <div class="roles">${(a.roles||[]).map(k=>`<span class="rol-chip">${R[k]?R[k].em+" "+esc(R[k].txt):esc(k)}</span>`).join("")}</div>
      ${a.mensaje?`<p class="msj">“${esc(a.mensaje)}”</p>`:""}
      <div class="acciones">${tel?`<a class="btn verde chico" href="https://wa.me/${tel}?text=${msg}" target="_blank" rel="noopener" data-ay-wa="${esc(a.id)}">WhatsApp</a>`:""}
        <select data-ay-estado="${esc(a.id)}">${Object.entries(AY_ESTADOS).map(([k,t])=>`<option value="${k}" ${a.estado===k?"selected":""}>${t}</option>`).join("")}</select></div>
      <div class="campo" style="margin:8px 0 0"><textarea data-ay-notas="${esc(a.id)}" maxlength="1000" placeholder="Notas (solo administradores)">${esc(a.notas||"")}</textarea></div>
      <div class="acciones"><button class="btn chico" data-ay-guardar="${esc(a.id)}">Guardar notas</button><button class="btn chico rojo" data-ay-borrar="${esc(a.id)}">Borrar</button></div></div>`;
  }).join("");
}
/* ---------- Muro de agradecimiento y negocios aliados ---------- */
const TIPO_DON={especie:"🥫 En especie", dinero:"💵 Dinero", servicio:"🚗 Servicio o traslado", otro:"✨ Otro"};
const TIPO_ALI={veterinaria:"🩺 Veterinaria", tienda:"🛍️ Tienda de mascotas", estetica:"✂️ Estética", albergue:"🏠 Albergue o rescatistas", negocio:"🏪 Negocio", otro:"✨ Otro"};
async function cargarMuro(){
  const M=S.muro;
  try{ const [d,a]=await Promise.all([Store.donativos(), Store.aliados()]); M.don=d; M.ali=a; M.error=null; }
  catch(err){ console.error(err); M.error=/relation|does not exist|schema cache/i.test(err.message||"")?"Falta correr el archivo supabase_comunidad.sql en Supabase → SQL Editor.":"No se pudo cargar: "+err.message; }
  M.cargado=true; if(S.vista==="equipo" && S.eq.sub==="gracias") render();
}
function vistaMuro(){
  const M=S.muro; if(!M.cargado) return `<p class="ayuda">Cargando…</p>`;
  if(M.error) return `<div class="aviso">${esc(M.error)}</div>`;
  const d=M.editDon||{tipo:"especie", fecha:hoyISO(), publicar:false, anonimo:false};
  const a=M.editAli||{tipo:"veterinaria", activo:true};
  const opt=(o,v)=>Object.entries(o).map(([k,t])=>`<option value="${k}" ${v===k?"selected":""}>${t}</option>`).join("");
  let h=`<p class="ayuda">Lo que se publique aquí aparece en <a href="apoya.html" target="_blank" rel="noopener">sherlockpaws.org/apoya.html</a>.</p>`;
  // Donativos
  h+=`<div class="mant-caja"><h4>💛 ${d.id?"Editar donativo":"Registrar donativo"}</h4>
    <div class="campo"><label>Nombre de quien donó *</label><input type="text" id="dNombre" maxlength="80" value="${esc(d.nombre||"")}"></div>
    <div class="fila" style="gap:8px;flex-wrap:wrap"><div class="campo" style="flex:1;min-width:150px"><label>Tipo</label><select id="dTipo">${opt(TIPO_DON,d.tipo)}</select></div>
      <div class="campo" style="flex:1;min-width:150px"><label>Fecha</label><input type="date" id="dFecha" value="${esc(d.fecha||hoyISO())}"></div></div>
    <div class="campo"><label>¿Qué donó? <small>(no se publica)</small></label><input type="text" id="dQue" maxlength="200" placeholder="Ej. 20 kg de croquetas" value="${esc(d.que||"")}"></div>
    <label class="consent"><input type="checkbox" id="dPublicar" ${d.publicar?"checked":""}> <span><b>Aceptó aparecer en el muro de agradecimiento.</b> Sin esta casilla, el donativo queda solo para ustedes.</span></label>
    <label class="consent"><input type="checkbox" id="dAnonimo" ${d.anonimo?"checked":""}> <span>Prefiere salir como <b>Anónimo</b></span></label>
    <div class="campo"><label>Notas internas</label><textarea id="dNotas" maxlength="500">${esc(d.notas||"")}</textarea></div>
    <div class="acciones"><button class="btn primario chico" data-don-guardar ${M.guardando?"disabled":""}>${d.id?"Guardar cambios":"Agregar"}</button>${d.id?`<button class="btn chico borde" data-don-cancelar>Cancelar</button>`:""}</div></div>`;
  const porAnio={}; M.don.forEach(x=>{ const y=String(x.fecha||x.created_at||"").slice(0,4); (porAnio[y]=porAnio[y]||[]).push(x); });
  Object.keys(porAnio).sort().reverse().forEach(y=>{
    h+=`<h4 class="anio">${esc(y)} · ${porAnio[y].length} donativo${porAnio[y].length===1?"":"s"}</h4>`+porAnio[y].map(x=>`<div class="miembro"><div class="t1"><b>${esc(x.nombre)}</b>${x.anonimo?" <span class='ayuda'>(sale como Anónimo)</span>":""} <span class="badge ${x.publicar?"b-visto":"b-tam"}">${x.publicar?"En el muro":"Privado"}</span></div>
      <div class="t2">${TIPO_DON[x.tipo]||x.tipo}${x.que?" · "+esc(x.que):""} · ${esc(x.fecha||"")}</div>
      <div class="acciones"><button class="btn chico" data-don-editar="${esc(x.id)}">✏️ Editar</button><button class="btn chico rojo" data-don-borrar="${esc(x.id)}">Borrar</button></div></div>`).join("");
  });
  // Aliados
  h+=`<div class="mant-caja" style="margin-top:18px"><h4>🤝 ${a.id?"Editar negocio aliado":"Agregar negocio aliado"}</h4>
    <div class="campo"><label>Nombre *</label><input type="text" id="aNombreAli" maxlength="100" value="${esc(a.nombre||"")}"></div>
    <div class="fila" style="gap:8px;flex-wrap:wrap"><div class="campo" style="flex:1;min-width:150px"><label>Tipo</label><select id="aTipoAli">${opt(TIPO_ALI,a.tipo)}</select></div>
      <div class="campo" style="flex:1;min-width:150px"><label>Zona</label><input type="text" id="aZonaAli" maxlength="100" value="${esc(a.zona||"")}" placeholder="Ej. Juriquilla"></div></div>
    <div class="campo"><label>¿Cómo ayudan?</label><input type="text" id="aOfrece" maxlength="200" value="${esc(a.ofrece||"")}" placeholder="Ej. 10% de descuento a adoptantes · centro de acopio · lector de microchip"></div>
    <div class="fila" style="gap:8px;flex-wrap:wrap"><div class="campo" style="flex:2;min-width:180px"><label>Página o red social</label><input type="url" id="aLiga" maxlength="300" value="${esc(a.liga||"")}" placeholder="https://..."></div>
      <div class="campo" style="flex:1;min-width:130px"><label>WhatsApp del negocio</label><input type="tel" id="aWaAli" maxlength="20" value="${esc(a.whatsapp||"")}"></div></div>
    <div class="campo"><label>Logo</label>${a.logo_path?`<img class="logo-ali" src="${esc(Store.urlFoto(a.logo_path))}" alt="">`:""}<input type="file" id="aLogo" accept="image/*"></div>
    <label class="consent"><input type="checkbox" id="aActivo" ${a.activo!==false?"checked":""}> <span>Mostrar en la página pública</span></label>
    <div class="acciones"><button class="btn primario chico" data-ali-guardar ${M.guardando?"disabled":""}>${a.id?"Guardar cambios":"Agregar"}</button>${a.id?`<button class="btn chico borde" data-ali-cancelar>Cancelar</button>`:""}</div></div>`;
  h+=M.ali.map(x=>`<div class="miembro"><div class="t1">${x.logo_path?`<img class="logo-ali chico" src="${esc(Store.urlFoto(x.logo_path))}" alt="">`:""}<b>${esc(x.nombre)}</b> <span class="badge ${x.activo?"b-visto":"b-tam"}">${x.activo?"Visible":"Oculto"}</span></div>
    <div class="t2">${TIPO_ALI[x.tipo]||x.tipo}${x.zona?" · "+esc(x.zona):""}${x.ofrece?" · "+esc(x.ofrece):""}</div>
    <div class="acciones"><button class="btn chico" data-ali-editar="${esc(x.id)}">✏️ Editar</button><button class="btn chico rojo" data-ali-borrar="${esc(x.id)}">Borrar</button></div></div>`).join("");
  return h;
}
function enlazarMuro(v, on){
  const M=S.muro, val=sel=>{ const el=v.querySelector(sel); return el?el.value.trim():""; };
  on("[data-don-cancelar]", ()=>{ M.editDon=null; render(); });
  on("[data-ali-cancelar]", ()=>{ M.editAli=null; render(); });
  on("[data-don-editar]", b=>{ M.editDon=Object.assign({}, M.don.find(x=>x.id===b.dataset.donEditar)); render(); v.scrollTop=0; });
  on("[data-ali-editar]", b=>{ M.editAli=Object.assign({}, M.ali.find(x=>x.id===b.dataset.aliEditar)); render(); });
  on("[data-don-borrar]", b=>confirmar(b, async()=>{ try{ await Store.donativoBorrar(b.dataset.donBorrar); M.don=M.don.filter(x=>x.id!==b.dataset.donBorrar); toast("Donativo borrado"); render(); }catch(e){ toast("Error: "+e.message); } }));
  on("[data-ali-borrar]", b=>confirmar(b, async()=>{ try{ await Store.aliadoBorrar(b.dataset.aliBorrar); M.ali=M.ali.filter(x=>x.id!==b.dataset.aliBorrar); toast("Aliado borrado"); render(); }catch(e){ toast("Error: "+e.message); } }));
  on("[data-don-guardar]", async()=>{
    const nombre=val("#dNombre"); if(!nombre) return toast("Escribe el nombre de quien donó");
    const d={nombre, tipo:val("#dTipo"), fecha:val("#dFecha")||hoyISO(), que:val("#dQue")||null, notas:val("#dNotas")||null,
             publicar:v.querySelector("#dPublicar").checked, anonimo:v.querySelector("#dAnonimo").checked};
    if(M.editDon&&M.editDon.id) d.id=M.editDon.id;
    M.guardando=true;
    try{ const n=await Store.donativoGuardar(d); M.don=d.id?M.don.map(x=>x.id===n.id?n:x):[n].concat(M.don); M.editDon=null;
      toast(n.publicar?"Guardado 💛 Ya aparece en el muro":"Guardado (privado: no aparece en el muro)"); }
    catch(e){ toast("Error: "+e.message); } finally{ M.guardando=false; render(); }
  });
  on("[data-ali-guardar]", async()=>{
    const nombre=val("#aNombreAli"); if(nombre.length<2) return toast("Escribe el nombre del negocio");
    let liga=val("#aLiga"); if(liga && !/^https?:\/\//i.test(liga)) liga="https://"+liga;
    const wa=val("#aWaAli").replace(/[^\d+ ]/g,"");
    const a={nombre, tipo:val("#aTipoAli"), zona:val("#aZonaAli")||null, ofrece:val("#aOfrece")||null, liga:liga||null, whatsapp:wa||null, activo:v.querySelector("#aActivo").checked};
    if(M.editAli&&M.editAli.id){ a.id=M.editAli.id; a.logo_path=M.editAli.logo_path||null; }
    const f=document.getElementById("aLogo"), arch=f&&f.files&&f.files[0];   // leerlo antes de volver a dibujar
    M.guardando=true; render();
    try{
      if(arch){ const blob=await comprimir(arch, 400, 0.85); a.logo_path=await Store.subirFoto(blob); }
      const n=await Store.aliadoGuardar(a); M.ali=a.id?M.ali.map(x=>x.id===n.id?n:x):M.ali.concat([n]); M.editAli=null; toast("Negocio aliado guardado 🤝");
    }catch(e){ toast("Error: "+e.message); } finally{ M.guardando=false; render(); }
  });
}

/* ---------- Mantenimiento ---------- */
const LIMITE_ALMACEN = 1024*1024*1024;   // 1 GB del plan gratis de Supabase
function diasSinRespaldo(){
  if(!S.admin || S.mant.ultimo===undefined) return null;   // aún no se sabe (o no aplica)
  if(S.mant.ultimo===null) return Infinity;
  return Math.floor((Date.now()-new Date(S.mant.ultimo).getTime())/864e5);
}
function tamTxt(b){ b=Number(b)||0; if(b<1024*1024) return Math.round(b/1024)+" KB"; if(b<1024*1024*1024) return (b/1048576).toFixed(b<10485760?1:0)+" MB"; return (b/1073741824).toFixed(2)+" GB"; }
function tituloCorto(r){ return r.nombre_perro || [TAM_TXT(r), r.raza].filter(Boolean).join(" · ") || `${ESPECIES[esp(r)].label} ${TIPOS[r.tipo].label.toLowerCase()}`; }
function TAM_TXT(r){ try{ return (TAM[esp(r)]||TAM.perro)[r.tamano].label; }catch(e){ return ""; } }
function irAMantenimiento(){ S.tab="equipo"; S.vista="equipo"; S.eq.sub="mantenimiento"; S.sel=null; render(); cargarEquipo(true); cargarMantenimiento(); }
function reportesViejos(){
  const lim=Date.now()-60*864e5;
  return S.reportes.filter(r=>r.estado==="activo" && new Date(r.updated_at||r.created_at||Date.now()).getTime()<lim)
    .sort((a,b)=>new Date(a.updated_at||a.created_at)-new Date(b.updated_at||b.created_at));
}
async function cargarUltimoRespaldo(){
  if(!S.admin) return;
  try{ S.mant.ultimo=await Store.ultimoRespaldo(); }catch(e){ S.mant.ultimo=undefined; }   // si falta el SQL, no molesta con avisos
}
async function cargarMantenimiento(){
  const M=S.mant;
  try{ const [e,u]=await Promise.all([Store.espacio(), Store.ultimoRespaldo()]); M.espacio=e; M.ultimo=u; M.error=null; }
  catch(err){ console.error(err); M.error = /function|does not exist|relation|schema cache/i.test(err.message||"") ? "Falta correr el archivo supabase_mantenimiento.sql en Supabase → SQL Editor." : "No se pudo cargar: "+err.message; }
  M.cargado=true; render();
}
function vistaMantenimiento(){
  const M=S.mant;
  if(!M.cargado) return `<p class="ayuda">Cargando…</p>`;
  let h = M.error ? `<div class="aviso">${esc(M.error)}</div>` : "";
  // Espacio
  if(M.espacio){
    const e=M.espacio, pct=Math.min(100, e.total/LIMITE_ALMACEN*100), col=pct>=90?"rojo":pct>=70?"amarillo":"verde";
    h+=`<div class="mant-caja"><h4>📦 Espacio para fotos y documentos</h4>
      <div class="barra ${col}"><span style="width:${Math.max(pct,1).toFixed(1)}%"></span></div>
      <p><b>${tamTxt(e.total)}</b> de 1 GB (${pct.toFixed(pct<10?1:0)} %)</p>
      <p class="ayuda">Fotos de reportes: ${tamTxt(e.fotos)} · Documentos de adopción: ${tamTxt(e.documentos)}${e.total>e.fotos+e.documentos?` · Tiny Desk y otros: ${tamTxt(e.total-e.fotos-e.documentos)}`:""}.<br>
      El espacio es compartido con Tiny Desk. ${pct>=90?"⚠️ Ya casi se llena: borren documentos de solicitudes terminadas o consideren el plan Pro de Supabase.":pct>=70?"Conviene empezar a borrar documentos de solicitudes terminadas.":"Todo bien. 👍"}</p></div>`;
  }
  // Respaldo
  const d=diasSinRespaldo();
  const ult = M.ultimo ? `${new Date(M.ultimo).toLocaleDateString("es-MX",{day:"numeric",month:"long",year:"numeric"})} (${d===0?"hoy":d===1?"ayer":`hace ${d} días`})` : "nunca";
  h+=`<div class="mant-caja"><h4>💾 Respaldo</h4>
    <p>Último respaldo: <b>${ult}</b> ${d!==null&&d>30?"⚠️":"✅"}</p>
    <div class="acciones"><button class="btn primario" data-mant-respaldo ${M.trabajando?"disabled":""}>${M.trabajando?"Preparando…":"⬇️ Descargar respaldo"}</button></div>
    <p class="ayuda">Descarga un archivo .zip con los reportes, la adopción, quienes quieren ayudar y los voluntarios, en tablas que se abren en Excel. No incluye las fotos ni las INE.<br>
    🔒 Trae teléfonos y datos de solicitantes: guárdalo en un lugar seguro y no lo compartas por WhatsApp. Hagan uno al mes.</p></div>`;
  // Miniaturas (ahorro de datos)
  const Mi=M.minis||{};
  h+=`<div class="mant-caja"><h4>📶 Ahorro de datos: miniaturas</h4>
    <p class="ayuda">Las fotos nuevas ya se guardan con una versión chica (~10 KB) para las listas, en lugar de bajar la foto completa (~150 KB). Este botón crea esa versión chica para las <b>fotos que ya estaban</b>. Se hace una sola vez y conviene hacerlo con <b>WiFi</b>, porque baja cada foto una vez.</p>
    ${Mi.error?`<div class="aviso">${esc(Mi.error)}</div>`:""}
    ${Mi.total?`<p>${Mi.trabajando?"Creando":"Listo"}: <b>${Mi.hechas}</b> nuevas · ${Mi.ya} ya existían${Mi.fallas?` · ${Mi.fallas} no se pudieron`:""} (de ${Mi.total})</p>`:""}
    <div class="acciones"><button class="btn chico" data-mant-minis ${Mi.trabajando?"disabled":""}>${Mi.trabajando?"Trabajando… no cierres la app":"🖼️ Crear miniaturas de fotos anteriores"}</button></div></div>`;
  // Documentos de adopción
  const Lp=M.limpieza;
  h+=`<div class="mant-caja"><h4>🗑️ Documentos de adopción</h4>
    <p class="ayuda">La INE y el comprobante se borran solos: <b>30 días</b> después de rechazar o cancelar una solicitud, y <b>6 meses</b> después de aprobarla o de que deje de tener movimiento (así lo dice el <a href="privacidad.html" target="_blank" rel="noopener">aviso de privacidad</a>). La app lo revisa una vez al día cuando entra un administrador.</p>
    ${M.limpiezaError?`<div class="aviso">${esc(M.limpiezaError)}</div>`:""}
    <p>Última revisión: <b>${Lp?`${new Date(Lp.fecha).toLocaleString("es-MX",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"})} · ${Lp.n?`${Lp.n} solicitud${Lp.n>1?"es":""} con documentos borrados`:"nada que borrar"}`:"aún no"}</b></p>
    <div class="acciones"><button class="btn chico" data-mant-limpiar ${M.limpiando?"disabled":""}>${M.limpiando?"Revisando…":"Revisar ahora"}</button></div></div>`;
  // Reportes viejos
  const V=reportesViejos();
  h+=`<div class="mant-caja"><h4>🧹 Reportes con más de 60 días sin cambios (${V.length})</h4>`;
  if(!V.length) h+=`<p class="ayuda">No hay reportes viejos. El mapa está al día. 🎉</p>`;
  else {
    h+=`<p class="ayuda">Si ya se resolvieron, márquenlos para que el mapa y las coincidencias sigan siendo confiables. Si siguen vigentes, ábranlos y guárdenlos de nuevo para reiniciar el conteo.</p>`;
    h+=V.slice(0,50).map(r=>{
      const dias=Math.floor((Date.now()-new Date(r.updated_at||r.created_at).getTime())/864e5);
      return `<div class="miembro"><div class="t1"><b>${esc(tituloCorto(r))}</b> · ${esc(r.zona||"sin zona")}</div>
        <div class="t2">${{perdido:"Perdido",visto:"Visto",resguardo:"En resguardo"}[r.tipo]||r.tipo} · sin cambios hace ${dias} días</div>
        <div class="acciones"><button class="btn chico verde" data-mant-estado="reunido" data-id="${esc(r.id)}">🏠 Ya en casa</button>
        <button class="btn chico borde" data-mant-estado="cerrado" data-id="${esc(r.id)}">Cerrar</button>
        <button class="btn chico" data-abrir="${esc(r.id)}">Ver</button></div></div>`;
    }).join("");
    if(V.length>50) h+=`<p class="ayuda">…y ${V.length-50} más.</p>`;
  }
  return h+`</div>`;
}
async function crearMiniaturas(){
  const M=S.mant; if(!S.admin || MODO_DEMO || (M.minis&&M.minis.trabajando)) return;
  const esRuta=p=>p && !/^(https?:|data:)/.test(p);
  M.minis={trabajando:true,hechas:0,ya:0,fallas:0,total:0}; render();
  try{
    if(!S.adop.animales || !S.adop.animales.length){ try{ S.adop.animales=await Store.adopAnimales(); }catch(e){} }
    const rutas=[...new Set([...S.reportes.map(r=>r.foto_path), ...(S.adop.animales||[]).flatMap(a=>a.fotos||[])].filter(esRuta))];
    M.minis.total=rutas.length; render();
    for(const p of rutas){
      try{
        const h=await fetch(Store.urlMini(p),{method:"HEAD",cache:"no-store"});
        if(h.ok){ M.minis.ya++; }
        else{
          const r=await fetch(Store.urlFoto(p)); if(!r.ok) throw new Error("foto "+r.status);
          await Store.subirMini(p, await comprimir(await r.blob(), 240, 0.7)); M.minis.hechas++;
        }
      }catch(e){ console.warn("Miniatura",p,e); M.minis.fallas++; if(!M.minis.error && /row-level|policy|Unauthorized|403/i.test(e.message||"")) M.minis.error="Falta correr supabase_datos.sql en Supabase (permiso para guardar miniaturas)."; }
      if((M.minis.hechas+M.minis.ya+M.minis.fallas)%5===0 && S.vista==="equipo") render();
    }
  }catch(e){ M.minis.error=e.message; }
  M.minis.trabajando=false; if(S.vista==="equipo") render();
  toast(`Miniaturas: ${M.minis.hechas} creadas, ${M.minis.ya} ya existían`);
}
async function limpiarDocumentos(manual){
  const M=S.mant; if(!S.admin || M.limpiando) return;
  const hoy=hoyISO();
  if(!manual){ try{ if(localStorage.getItem("sp_limpieza_docs")===hoy){ M.limpieza=JSON.parse(localStorage.getItem("sp_limpieza_docs_res")||"null"); return; } }catch(e){} }
  M.limpiando=true; if(manual) render();
  try{
    const v=await Store.docsVencidos();
    let n=0;
    if(v.length){
      await Store.borrarArchivos(v.flatMap(x=>[x.ine_path,x.comprobante_path]).filter(Boolean));
      n=await Store.marcarDocsBorrados(v.map(x=>x.id)) || v.length;
      const ids=new Set(v.map(x=>x.id)), ahora=new Date().toISOString();
      if(S.adop && Array.isArray(S.adop.solicitudes)) S.adop.solicitudes.forEach(s=>{ if(ids.has(s.id)){ s.ine_path=null; s.comprobante_path=null; s.docs_borrados_at=ahora; } });
    }
    M.limpieza={fecha:new Date().toISOString(), n}; M.limpiezaError=null;
    try{ localStorage.setItem("sp_limpieza_docs",hoy); localStorage.setItem("sp_limpieza_docs_res",JSON.stringify(M.limpieza)); }catch(e){}
    if(manual) toast(n?`Se borraron los documentos de ${n} solicitud${n>1?"es":""} 🗑️`:"No hay documentos por borrar ✅");
  }catch(err){
    console.error(err);
    M.limpiezaError = /function|schema cache/i.test(err.message||"") ? "Falta correr el archivo supabase_privacidad.sql en Supabase → SQL Editor." : "No se pudieron borrar los documentos: "+err.message;
    if(manual) toast(M.limpiezaError);
  }finally{ M.limpiando=false; if(manual || S.vista==="equipo") render(); }
}
async function descargarRespaldo(){
  const M=S.mant; if(M.trabajando) return;
  if(!window.SP_Respaldo) return toast("Falta el archivo respaldo.js");
  M.trabajando=true; render();
  try{
    const t=await Store.exportarTablas(), R=window.SP_Respaldo, hoy=hoyISO();
    const conFoto=(t.reportes||[]).map(r=>Object.assign({}, r, {foto_url:Store.urlFoto(r.foto_path)}));
    const archivos=[], cuenta={};
    const agregar=(nombre, filas, primeras, quitar)=>{ if(!filas) return; cuenta[nombre]=filas.length; archivos.push({nombre:nombre+".csv", texto:R.csv(filas, primeras, quitar)}); };
    agregar("reportes", conFoto, ["created_at","estado","tipo","especie","tamano","nombre_perro","raza","color","sexo","senas","zona","fecha_evento","contacto_nombre","contacto_telefono","contacto_notas","fuente_url","foto_url","lat","lng"], ["huella"]);
    agregar("adopcion_animales", t.adopcion_animales, ["created_at","estado","nombre","especie","tamano"]);
    agregar("adopcion_solicitudes", t.adopcion_solicitudes, ["created_at","estado","semaforo","puntos"]);
    agregar("quieren_ayudar", t.quieren_ayudar, ["created_at","estado","nombre","whatsapp","zona","roles","disponibilidad","tiene_auto","mensaje","notas"]);
    agregar("voluntarios", t.voluntarios, ["email","es_admin","en_prueba","reportes","desde"]);
    const total=Object.values(cuenta).reduce((a,b)=>a+b,0);
    archivos.unshift({nombre:"LEEME.txt", texto:
`Respaldo de Sherlock Paws · ${new Date().toLocaleString("es-MX")}
${Object.entries(cuenta).map(([k,v])=>`- ${k}.csv: ${v} fila${v===1?"":"s"}`).join("\n")}
${t._errores?`\n⚠️ No se pudieron respaldar:\n${t._errores.map(x=>"- "+x).join("\n")}\n`:""}
No incluye fotos ni documentos (INE, comprobantes): esos siguen en Supabase.
Contiene datos personales: guárdalo en un lugar seguro.
`});
    R.descargar(R.zip(archivos), `sherlock-paws-respaldo-${hoy}.zip`);
    let anotado=true;
    try{ M.ultimo = (await Store.registrarRespaldo(total)) || new Date().toISOString(); }
    catch(e){ console.error(e); anotado=false;
      toast("El archivo se descargó, pero no se pudo anotar el respaldo: "+(/function|schema cache/i.test(e.message||"")?"falta volver a correr supabase_mantenimiento.sql.":e.message)); }
    if(anotado) toast(t._errores ? "Respaldo descargado, pero faltó alguna tabla (revisa LEEME.txt)" : `Respaldo descargado ✅ (${total} registros)`);
  }catch(err){ console.error(err); toast("No se pudo hacer el respaldo: "+err.message); }
  finally{ M.trabajando=false; render(); }
}
function bienvenida(email){
  const url=new URL("app.html", location.href).href;
  return `¡Hola! 🐾 Bienvenida/o a *Sherlock Paws*, gracias por sumarte a ayudar a que perritos y gatitos vuelvan a casa.

Entra aquí: ${url}
📧 Correo: ${email}
🔑 Contraseña: ________

Cómo subir un reporte:
1. Toca *+ Reportar* y luego *📸 Subir imagen* con la captura de la publicación de Facebook.
2. La IA llena los datos, recorta la foto del animal y pone el pin. Tú solo revisa que todo esté bien.
3. Confirma la ubicación en el mapa y guarda.

Al principio tus reportes pasan por una revisión rápida antes de aparecer en el mapa.
Desde cada reporte puedes tocar *📤 Compartir cartel* para publicarlo en redes con su código QR.

Si algo falla o tienes dudas, escríbeme. ¡Gracias! 💛`;
}
function enlazarEquipo(){
  const v=$("#vista"), on=(sel,fn)=>v.querySelectorAll(sel).forEach(el=>el.onclick=e=>fn(el,e)), E=S.eq;
  on("[data-eqsub]", b=>{ E.sub=b.dataset.eqsub; render(); if(E.sub==="mantenimiento") cargarMantenimiento(); if(E.sub==="gracias" && !S.muro.cargado) cargarMuro(); });
  enlazarMuro(v, on);
  on("[data-eq-recargar]", ()=>{ cargarEquipo(true); if(E.sub==="mantenimiento") cargarMantenimiento(); if(E.sub==="gracias") cargarMuro(); });
  on("[data-mant-respaldo]", ()=>descargarRespaldo());
  on("[data-mant-limpiar]", ()=>limpiarDocumentos(true));
  on("[data-mant-minis]", ()=>crearMiniaturas());
  on("[data-abrir]", b=>{ S.tab="lista"; abrirDetalle(b.dataset.abrir); });
  on("[data-mant-estado]", async b=>{
    const id=b.dataset.id, est=b.dataset.mantEstado;
    try{ const n=await Store.actualizar(id,{estado:est}); S.reportes=S.reportes.map(x=>x.id===id?Object.assign(x,n):x);
      toast(est==="reunido"?"Marcado como «ya en casa» 🏠":"Reporte cerrado"); render(); }
    catch(err){ toast("Error: "+err.message); } });
  on("[data-eqfiltro]", b=>{ E.filtro=b.dataset.eqfiltro; render(); });
  on("[data-eq-liga]", async()=>toast(await copiar(new URL("ayudar.html", location.href).href)?"Liga copiada: compártela en redes o grupos":"No se pudo copiar"));
  on("[data-eq-agregar]", async()=>{
    const em=$("#eqEmail").value.trim(); if(!/^\S+@\S+\.\S+$/.test(em)) return toast("Escribe un correo válido");
    try{ const r=await Store.equipoAgregar(em, $("#eqPrueba").checked);
      if(r==="no_existe") return toast("No hay ninguna cuenta con ese correo. Créala primero en Supabase → Authentication → Add user.");
      if(r==="ya_estaba") return toast("Esa persona ya es voluntaria.");
      await cargarEquipo(true); toast("Voluntario agregado ✅ Copia su mensaje de bienvenida"); }
    catch(err){ toast("Error: "+err.message); }
  });
  on("[data-eq-confianza]", async b=>{ try{ await Store.equipoPrueba(b.dataset.eqConfianza,false); await cargarEquipo(true); toast("Listo: ya publica directo en el mapa ✅"); }catch(err){ toast("Error: "+err.message); } });
  on("[data-eq-enprueba]", async b=>{ try{ await Store.equipoPrueba(b.dataset.eqEnprueba,true); await cargarEquipo(true); toast("Puesto en periodo de prueba ⏳"); }catch(err){ toast("Error: "+err.message); } });
  on("[data-eq-bienvenida]", async b=>toast(await copiar(bienvenida(b.dataset.eqBienvenida))?"Mensaje copiado: pégalo en WhatsApp y pon su contraseña":"No se pudo copiar"));
  on("[data-eq-quitar]", b=>confirmar(b, async()=>{ try{ const r=await Store.equipoQuitar(b.dataset.eqQuitar);
      if(r==="es_admin") return toast("No se puede quitar a un administrador desde aquí.");
      await cargarEquipo(true); toast("Acceso quitado. Su cuenta sigue existiendo, pero ya no entra a Sherlock Paws."); }catch(err){ toast("Error: "+err.message); } }));
  v.querySelectorAll("[data-ay-estado]").forEach(sel=>sel.onchange=async()=>{
    try{ const n=await Store.ayudanteActualizar(sel.dataset.ayEstado,{estado:sel.value}); E.ayudantes=E.ayudantes.map(x=>x.id===n.id?n:x); toast("Estado actualizado"); render(); }catch(err){ toast("Error: "+err.message); } });
  on("[data-ay-wa]", async b=>{ const a=E.ayudantes.find(x=>x.id===b.dataset.ayWa);
    if(a && a.estado==="nuevo"){ try{ const n=await Store.ayudanteActualizar(a.id,{estado:"contactado"}); E.ayudantes=E.ayudantes.map(x=>x.id===n.id?n:x); setTimeout(render,300); }catch(e){} } });
  on("[data-ay-guardar]", async b=>{ const id=b.dataset.ayGuardar, t=v.querySelector(`[data-ay-notas="${id}"]`);
    try{ const n=await Store.ayudanteActualizar(id,{notas:t.value.trim()||null}); E.ayudantes=E.ayudantes.map(x=>x.id===n.id?n:x); toast("Notas guardadas"); }catch(err){ toast("Error: "+err.message); } });
  on("[data-ay-borrar]", b=>confirmar(b, async()=>{ try{ await Store.ayudanteBorrar(b.dataset.ayBorrar); E.ayudantes=E.ayudantes.filter(x=>x.id!==b.dataset.ayBorrar); toast("Borrado"); render(); }catch(err){ toast("Error: "+err.message); } }));
}

/* ---------- Panel móvil ---------- */
// Modos de vista: "mapa" (solo mapa), "ambos" (mapa + lista) y "lista" (pantalla completa)
const MODOS={min:"mapa",mid:"ambos",max:"lista"};
function setVista(m, recordar){
  document.body.classList.remove("v-mapa","v-ambos","v-lista"); document.body.classList.add("v-"+m);
  S.modo=m; if(recordar){ try{ localStorage.setItem("sp_modo",m); }catch(e){} }
  document.querySelectorAll("#vistaBar [data-modo]").forEach(b=>b.classList.toggle("on",b.dataset.modo===m));
  setTimeout(()=>map&&map.invalidateSize(),260);
}
function panelEstado(e){ setVista(MODOS[e]||e); }
function panelEs(e){ return S.modo===(MODOS[e]||e); }

/* ---------- Ejemplos (modo demo) ---------- */
async function cargarEjemplos(){
  const menos=n=>{ const d=fechaLocal(hoyISO()); d.setDate(d.getDate()-n); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; };
  const ej=[
    {especie:"perro",tipo:"perdido",tamano:"mediano",lat:20.6105,lng:-100.4062,radio_km:2.5,fecha_evento:menos(3),zona:"Jurica, Querétaro",nombre_perro:"Canela",raza:"Mestizo",color:"café claro, pecho blanco",sexo:"hembra",senas:"collar rojo con placa",contacto_nombre:"Laura",contacto_telefono:"4421234567"},
    {especie:"perro",tipo:"visto",tamano:"mediano",lat:20.6262,lng:-100.3925,radio_km:2.5,fecha_evento:menos(1),zona:"Juriquilla",raza:"Mestizo",color:"café con blanco",sexo:"desconocido",senas:"traía collar rojo, asustada"},
    {especie:"perro",tipo:"resguardo",tamano:"mediano",lat:20.6190,lng:-100.4010,radio_km:1,fecha_evento:menos(0),zona:"Jurica",raza:"Mestizo",color:"café claro",sexo:"hembra",senas:"collar rojo",contacto_nombre:"Mario",contacto_telefono:"4425550000"},
    {especie:"perro",tipo:"perdido",tamano:"mini",lat:20.5755,lng:-100.3711,radio_km:1,fecha_evento:menos(2),zona:"Centro Sur",nombre_perro:"Toby",raza:"Chihuahua",color:"negro y fuego",sexo:"macho",contacto_nombre:"Pedro",contacto_telefono:"4429876543"},
    {especie:"perro",tipo:"visto",tamano:"chico",lat:20.5801,lng:-100.3790,radio_km:1.5,fecha_evento:menos(1),zona:"Álamos",raza:"Chihuahua",color:"negro",senas:"muy pequeño, corría por la avenida"},
    {especie:"gato",tipo:"perdido",tamano:"mediano",lat:20.5925,lng:-100.3925,radio_km:0.8,fecha_evento:menos(2),zona:"Centro",nombre_perro:"Michi",raza:"Doméstico",color:"atigrado gris",sexo:"macho",contacto_nombre:"Ana",contacto_telefono:"4421112233"},
    {especie:"gato",tipo:"visto",tamano:"mediano",lat:20.5960,lng:-100.3890,radio_km:0.8,fecha_evento:menos(1),zona:"Centro",color:"gris atigrado",senas:"en una azotea"}
  ];
  for(const r of ej) S.reportes.push(await Store.crear(r));
  // un reporte "del público" pendiente de revisión
  const id=await Store.crearPublico({especie:"perro",tipo:"visto",tamano:"grande",lat:20.556,lng:-100.411,radio_km:4,fecha_evento:menos(0),zona:"Corregidora",raza:"Pastor alemán",color:"negro y café"});
  S.reportes=await Store.listar();
  toast("Ejemplos cargados: revisa Coincidencias y Por revisar");
  render();
}

/* =====================================================================
   Arranque
   ===================================================================== */
// Ahorro de datos: la carga completa se hace al abrir y cada 30 min; en medio solo se baja lo que cambió.
function marcaMax(){ S.maxUpd=(S.reportes||[]).reduce((m,r)=>r.updated_at&&r.updated_at>m?r.updated_at:m,""); }
async function cargarDatos(completo){
  const incremental = !completo && !MODO_DEMO && S.maxUpd && S.ultimaCompleta && (Date.now()-S.ultimaCompleta < 30*60000);
  if(incremental){
    const nuevos=await Store.listar(S.maxUpd);
    S.ultimaCarga=new Date();
    const m=new Map(S.reportes.map(r=>[r.id,r])); let cambio=false;
    for(const n of (nuevos||[])){ const v=m.get(n.id); if(!v || v.updated_at!==n.updated_at){ m.set(n.id,n); cambio=true; } }
    if(cambio){ S.reportes=[...m.values()]; marcaMax(); }
    return cambio;
  }
  const [reps, desc] = await Promise.all([Store.listar(), Store.listarDescartes()]);
  S.reportes=reps||[]; S.descartes=new Set((desc||[]).map(d=>d.perdido_id+"|"+d.visto_id));
  S.ultimaCarga=new Date(); S.ultimaCompleta=Date.now(); marcaMax();
  return true;
}
// Vuelve a cargar sin interrumpir a quien está escribiendo o llenando un reporte
let _refrescoPendiente=false;
async function refrescarDatos(forzar){
  if(S.vista==="form" && !forzar){ _refrescoPendiente=true; return; }
  const a=document.activeElement;
  if(!forzar && a && a.closest && a.closest("#vista") && /INPUT|TEXTAREA|SELECT/.test(a.tagName)){ _refrescoPendiente=true; return; }
  try{ const cambio=await cargarDatos(forzar); _refrescoPendiente=false; if(cambio||forzar) render(); }catch(e){ if(forzar) toast("No se pudo actualizar: "+e.message); }
}
async function arrancarApp(){
  const lg=$("#login"); if(lg) lg.style.display="none";
  if(!map) iniciarMapa();
  if(PUBLICO){
    abrirForm(null);
    // Desde la página de inicio: reportar.html#perdido, #visto o #resguardo ya traen elegido el tipo
    const mt=/^#(perdido|visto|resguardo)$/.exec(location.hash);
    if(mt && S.form && mt[1]!==S.form.tipo){ const b=document.querySelector(`#vista [data-tipo="${mt[1]}"]`); if(b) b.click(); }
    return;
  }
  let autorizado=false; try{ autorizado=await Store.esVoluntario(); }catch(e){ console.error(e); }
  if(!autorizado){
    await Store.salir(); S.user=null;
    if(lg){ lg.style.display="flex"; $("#lErr").textContent="Tu cuenta no está autorizada como voluntario de Sherlock Paws. Pide acceso al administrador."; }
    $("#btnSalir").style.display="none"; return;
  }
  try{ S.admin=await Store.esAdmin(); }catch(e){ S.admin=false; }
  try{ S.prueba=!S.admin && await Store.enPrueba(); }catch(e){ S.prueba=false; }
  try{ await cargarDatos(); }catch(err){ console.error(err); toast("No se pudieron cargar los reportes: "+err.message); }
  render();
  const m=/^#r-(.+)$/.exec(location.hash);
  if(m && S.reportes.some(r=>r.id===m[1])) abrirDetalle(m[1]);
  const ms=/^#s-(.+)$/.exec(location.hash);
  if(location.hash==="#equipo" && S.admin){ S.tab="equipo"; S.vista="equipo"; S.eq.sub="ayudantes"; render(); cargarEquipo(true); }
  else if(S.admin) cargarEquipo(true, true);   // para el contador de "quieren ayudar"
  if(S.admin) cargarUltimoRespaldo().then(()=>{ if(S.vista==="lista") render(); });
  if(S.admin) setTimeout(()=>limpiarDocumentos(false), 4000);   // borrado automático de documentos vencidos (1 vez al día)
  if(ms){ S.tab="adopcion"; S.vista="adopcion"; await cargarAdopcion(); if(S.adop.solicitudes.some(x=>x.id===ms[1])){ S.adop.sub="solicitudes"; abrirSolicitud(ms[1]); } else render(); }
  if(!MODO_DEMO){
    setInterval(()=>{ if(document.visibilityState==="visible") refrescarDatos(false); },180000);
    setInterval(()=>{ if(_refrescoPendiente) refrescarDatos(false); },5000);
    document.addEventListener("visibilitychange",()=>{ if(document.visibilityState==="visible") refrescarDatos(false); });
    // En vivo: cuando cualquier voluntario guarda o cambia algo, se actualiza en segundos
    let t=null;
    Store.suscribir(p=>{
      if(p && p.eventType==="DELETE" && p.old && p.old.id){ const n=S.reportes.length; S.reportes=S.reportes.filter(r=>r.id!==p.old.id); if(S.reportes.length!==n && S.vista!=="form") render(); return; }
      clearTimeout(t); t=setTimeout(()=>refrescarDatos(false),800);
    }, ok=>{ S.enVivo=ok; if(S.vista==="lista") render(); });
  }
}
async function inicio(){
  const sub=$("#subtitulo"); if(sub) sub.textContent = PUBLICO ? `Reporta un perrito o gatito perdido o encontrado · ${CFG.CIUDAD}` : `Mapa de perritos y gatitos perdidos · ${CFG.CIUDAD}`;
  const bn=$("#btnNuevo"); if(bn) bn.onclick=()=>{ if(S.vista!=="form") abrirForm(null); };
  $("#btnBuscarDir").onclick=buscarDireccion;
  $("#qDir").onkeydown=e=>{ if(e.key==="Enter"){ e.preventDefault(); buscarDireccion(); } };
  $("#btnMiUbic").onclick=miUbicacion;
  let modoIni="ambos"; try{ modoIni=localStorage.getItem("sp_modo")||"ambos"; }catch(e){}
  if(PUBLICO) modoIni="ambos";
  setVista(modoIni);
  document.querySelectorAll("#vistaBar [data-modo]").forEach(b=>b.onclick=()=>{ if(S.pick) return; setVista(b.dataset.modo,true); });
  const bc=$("#btnConfirmarUbic"), bx=$("#btnCancelarUbic");
  if(bc) bc.onclick=confirmarUbicacion; if(bx) bx.onclick=cancelarUbicacion;
  document.querySelectorAll("#tabs button").forEach(b=>b.onclick=()=>{
    if(S.vista==="form") return toast("Termina o cancela el reporte primero");
    S.tab=b.dataset.tab; S.vista=S.tab; S.sel=null; capaMatch.clearLayers(); limpiarHash(); render();
    if(S.tab==="adopcion") cargarAdopcion();
    if(S.tab==="equipo") cargarEquipo(true);
  });
  if(typeof L==="undefined"){ document.body.innerHTML='<p style="padding:20px">No se pudo cargar el mapa. Revisa tu conexión a internet y recarga.</p>'; return; }
  if(MODO_DEMO){ S.user=await Store.iniciar(); return arrancarApp(); }
  if(!window.supabase){ toast("No se pudo cargar Supabase. Revisa tu conexión."); return; }
  S.user=await Store.iniciar();
  if(PUBLICO) return arrancarApp();
  $("#btnSalir").onclick=async()=>{ await Store.salir(); location.reload(); };
  if(S.user){ $("#btnSalir").style.display=""; return arrancarApp(); }
  $("#login").style.display="flex";
  $("#formLogin").onsubmit=async e=>{
    e.preventDefault(); $("#lErr").textContent="";
    try{ S.user=await Store.entrar($("#lCorreo").value.trim(), $("#lPass").value); $("#btnSalir").style.display=""; arrancarApp(); }
    catch(err){ $("#lErr").textContent = /invalid/i.test(err.message) ? "Correo o contraseña incorrectos" : err.message; }
  };
}
inicio();
