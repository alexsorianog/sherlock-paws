"use strict";
/* =====================================================================
   Sherlock Paws · buscar.js — mapa público para dueños
   Muestra reportes activos (sin datos de contacto) y permite ordenar por
   cercanía o por parecido con una foto (MobileNet en el navegador).
   ===================================================================== */
(function(){
  const P=window.SP_Pub, $=s=>document.querySelector(s), esc=P.esc;
  const COL={perdido:"#d93a2b", visto:"#2f6fb5", resguardo:"#7b4bb7"};
  const TIPO={perdido:"Perdido", visto:"Visto en la calle", resguardo:"En resguardo"};
  const S={todos:[], especie:"todos", tipos:new Set(["visto","resguardo"]), tam:"", punto:null, miHuella:null, huellas:null, sims:{}};
  let map=null, capa=null, marcaPunto=null;

  // ---------- datos ----------
  async function cargar(){
    if(P.DEMO){
      const lim=Date.now()-120*864e5;
      return P.leerDemo("sp_reportes_v1").filter(r=>r.estado==="activo" && new Date(r.fecha_evento||r.created_at).getTime()>=lim)
        .map(r=>({id:r.id,tipo:r.tipo,especie:r.especie,tamano:r.tamano,lat:+(+r.lat).toFixed(3),lng:+(+r.lng).toFixed(3),fecha_evento:r.fecha_evento,zona:r.zona,nombre_perro:r.nombre_perro,raza:r.raza,color:r.color,sexo:r.sexo,senas:r.senas,foto_path:r.foto_path,con_huella:!!r.huella}));
    }
    return await P.rpc("sp_publico_mapa") || [];
  }
  async function cargarHuellas(){
    if(S.huellas) return S.huellas;
    if(P.DEMO){ const o={}; P.leerDemo("sp_reportes_v1").forEach(r=>{ if(r.estado==="activo"&&r.huella) o[r.id]=r.huella; }); return S.huellas=o; }
    return S.huellas = await P.rpc("sp_publico_huellas") || {};
  }

  // ---------- huella de foto (igual que en la app de voluntarios) ----------
  let _modelo=null;
  const script=src=>new Promise((res,rej)=>{ const s=document.createElement("script"); s.src=src; s.onload=res; s.onerror=()=>rej(new Error("No se pudo descargar el analizador de fotos")); document.head.appendChild(s); });
  function modelo(){
    if(!_modelo) _modelo=(async()=>{
      if(!window.tf) await script("https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/dist/tf.min.js");
      if(!window.mobilenet) await script("https://cdn.jsdelivr.net/npm/@tensorflow-models/mobilenet@2.1.1/dist/mobilenet.min.js");
      return await window.mobilenet.load({version:2, alpha:1.0});
    })().catch(e=>{ _modelo=null; throw e; });
    return _modelo;
  }
  async function huella(img){
    const m=await modelo(), t=m.infer(img,true), v=await t.data(); t.dispose();
    let n=0; for(const x of v) n+=x*x; n=Math.sqrt(n)||1;
    let mx=0; for(const x of v) mx=Math.max(mx,Math.abs(x/n));
    const q=new Int8Array(v.length); for(let i=0;i<v.length;i++) q[i]=Math.round((v[i]/n)/(mx||1)*127);
    return q;
  }
  function decod(b64){ try{ const s=atob(b64), a=new Int8Array(s.length); for(let i=0;i<s.length;i++) a[i]=(s.charCodeAt(i)<<24)>>24; return a; }catch(e){ return null; } }
  function similitud(x,y){
    if(!x||!y||x.length!==y.length) return null;
    let d=0,nx=0,ny=0; for(let i=0;i<x.length;i++){ d+=x[i]*y[i]; nx+=x[i]*x[i]; ny+=y[i]*y[i]; }
    return Math.max(0, Math.min(1, (d/(Math.sqrt(nx*ny)||1)-0.55)/(0.92-0.55)));
  }
  function km(a,b){
    const r=x=>x*Math.PI/180, dLa=r(b.lat-a.lat), dLo=r(b.lng-a.lng);
    const h=Math.sin(dLa/2)**2+Math.cos(r(a.lat))*Math.cos(r(b.lat))*Math.sin(dLo/2)**2;
    return 2*6371*Math.asin(Math.sqrt(h));
  }

  // ---------- pintar ----------
  function filtrados(){
    let L=S.todos.filter(r=>(S.especie==="todos"||(r.especie||"perro")===S.especie) && S.tipos.has(r.tipo) && (!S.tam||r.tamano===S.tam));
    L=L.map(r=>Object.assign({}, r, {_d:S.punto?km(S.punto,r):null, _s:S.miHuella?(S.sims[r.id]??null):null}));
    if(S.miHuella) L.sort((a,b)=>(b._s??-1)-(a._s??-1) || (a._d??0)-(b._d??0));
    else if(S.punto) L.sort((a,b)=>a._d-b._d);
    return L;
  }
  function chips(){
    $("#fEspecie").innerHTML=[["todos","Todos"],["perro","🐕 Perros"],["gato","🐈 Gatos"]].map(([k,t])=>`<button class="chip ${S.especie===k?"on":""}" data-esp="${k}">${t}</button>`).join("");
    $("#fTipo").innerHTML=[["visto","👀 Vistos"],["resguardo","🤲 En resguardo"],["perdido","🔴 Perdidos"]].map(([k,t])=>`<button class="chip ${S.tipos.has(k)?"on":""}" data-tipo="${k}">${t}</button>`).join("");
    document.querySelectorAll("[data-esp]").forEach(b=>b.onclick=()=>{ S.especie=b.dataset.esp; pintar(); });
    document.querySelectorAll("[data-tipo]").forEach(b=>b.onclick=()=>{ const k=b.dataset.tipo; if(S.tipos.has(k)&&S.tipos.size>1) S.tipos.delete(k); else S.tipos.add(k); pintar(); });
  }
  function tarjeta(r){
    const e=r.especie==="gato"?"gato":"perro", u=P.urlFoto(r.foto_path);
    const titulo=r.nombre_perro || [P.TAMS[e][r.tamano], r.raza].filter(Boolean).join(" · ") || (e==="gato"?"Gato":"Perro");
    const extra=[r._s!=null&&r._s>=0.2?`<b class="parecido">📸 ${Math.round(r._s*100)}% parecido</b>`:"", r._d!=null?`📍 a ${r._d<1?Math.round(r._d*1000)+" m":r._d.toFixed(1)+" km"}`:""].filter(Boolean).join(" · ");
    return `<a class="res-card" id="c-${esc(r.id)}" href="ver.html#${esc(r.id)}">
      ${u?`<img src="${esc(u)}" alt="" loading="lazy">`:`<div class="sinfoto">${e==="gato"?"🐈":"🐕"}</div>`}
      <div class="cuerpo"><span class="badge" style="background:${COL[r.tipo]}22;color:${COL[r.tipo]}">${TIPO[r.tipo]}</span>
        <b>${esc(titulo)}</b>
        <span class="ayuda">${esc([r.nombre_perro?P.TAMS[e][r.tamano]:"", r.color].filter(Boolean).join(" · "))}</span>
        <span class="ayuda">📍 ${esc(r.zona||"Sin zona")} · ${P.hace(r.fecha_evento)}</span>
        ${extra?`<span class="ayuda">${extra}</span>`:""}</div></a>`;
  }
  function pintar(){
    chips();
    const L=filtrados();
    if(capa){ capa.clearLayers(); L.forEach(r=>{ const m=L_circ(r); if(m) m.addTo(capa); }); }
    const n=L.length;
    let h=`<p class="ayuda"><b>${n}</b> resultado${n===1?"":"s"}${S.punto?" · ordenados por cercanía":""}${S.miHuella?" · ordenados por parecido con tu foto":""}</p>`;
    if(!n) h+=`<div class="vacio"><img src="logo.jpg" alt=""><p>No hay reportes con estos filtros. Prueba quitando alguno, o repórtalo como perdido para que te avisemos.</p></div>`;
    else h+=`<div class="res-lista">${L.slice(0,60).map(tarjeta).join("")}</div>${n>60?`<p class="ayuda">Mostrando los primeros 60.</p>`:""}`;
    $("#listaBusq").innerHTML=h;
  }
  function L_circ(r){
    if(typeof L==="undefined" || !L.circleMarker) return null;
    const m=L.circleMarker([r.lat,r.lng],{radius:8, color:"#fff", weight:2, fillColor:COL[r.tipo], fillOpacity:.9});
    m.on("click",()=>{ const c=document.getElementById("c-"+r.id); if(c){ c.scrollIntoView({behavior:"smooth",block:"center"}); c.classList.add("resaltar"); setTimeout(()=>c.classList.remove("resaltar"),1600); } });
    return m;
  }
  function ponerPunto(ll){
    S.punto={lat:+ll.lat, lng:+ll.lng};
    if(map){ if(marcaPunto) map.removeLayer(marcaPunto); marcaPunto=L.marker([S.punto.lat,S.punto.lng]).addTo(map); map.setView([S.punto.lat,S.punto.lng], 14); }
    $("#estadoBusq").textContent="📍 Ordenando por cercanía al punto que marcaste.";
    pintar();
  }

  // ---------- foto ----------
  async function buscarConFoto(archivo){
    const st=$("#estadoBusq");
    st.textContent="⏳ Analizando tu foto… la primera vez tarda un poco (descarga unos 14 MB).";
    try{
      const img=await new Promise((res,rej)=>{ const i=new Image(); i.onload=()=>res(i); i.onerror=()=>rej(new Error("No se pudo abrir la foto")); i.src=URL.createObjectURL(archivo); });
      const [mia, hs]=await Promise.all([huella(img), cargarHuellas()]);
      S.miHuella=mia; S.sims={};
      Object.entries(hs).forEach(([id,b])=>{ const s=similitud(mia, decod(b)); if(s!=null) S.sims[id]=s; });
      const conFoto=Object.keys(S.sims).length;
      st.innerHTML=`📸 Comparada con ${conFoto} foto${conFoto===1?"":"s"}. Los más parecidos salen primero. <button class="btn chico" id="quitarFoto">Quitar foto</button>`;
      $("#quitarFoto").onclick=()=>{ S.miHuella=null; S.sims={}; st.textContent=""; pintar(); };
      pintar();
      document.getElementById("listaBusq").scrollIntoView({behavior:"smooth"});
    }catch(e){ console.error(e); st.textContent="No se pudo analizar la foto: "+(e.message||e)+". Puedes buscar por zona en el mapa."; }
  }

  // ---------- inicio ----------
  async function inicio(){
    $("#pie").innerHTML=P.nav("buscar.html");
    if(typeof L!=="undefined"){
      map=L.map("mapaBuscar",{scrollWheelZoom:false}).setView(P.CFG.CENTRO, P.CFG.ZOOM||12);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19, attribution:"© OpenStreetMap"}).addTo(map);
      capa=L.layerGroup().addTo(map);
      map.on("click", e=>ponerPunto(e.latlng));
    }
    $("#fTam").onchange=e=>{ S.tam=e.target.value; pintar(); };
    $("#btnUbic").onclick=()=>{
      if(!navigator.geolocation) return P.toast("Tu navegador no permite ubicación; toca el mapa.");
      navigator.geolocation.getCurrentPosition(p=>ponerPunto({lat:p.coords.latitude,lng:p.coords.longitude}), ()=>P.toast("No se pudo obtener tu ubicación; toca el mapa donde se perdió."), {timeout:10000});
    };
    $("#fFoto").onchange=e=>{ const f=e.target.files&&e.target.files[0]; if(f) buscarConFoto(f); e.target.value=""; };
    try{ S.todos=await cargar(); }catch(e){ console.error(e); $("#listaBusq").innerHTML=`<p class="ayuda">No se pudo cargar. Revisa tu conexión y vuelve a intentar.</p>`; return; }
    pintar();
  }
  inicio();
  window.SP_Buscar={S, ponerPunto, pintar};
})();
