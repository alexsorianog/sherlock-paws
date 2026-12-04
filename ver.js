"use strict";
/* =====================================================================
   Sherlock Paws · ver.js  (ficha pública de un reporte: ver.html#<id>)
   Es a donde lleva el QR del cartel. Solo muestra reportes aprobados.
   ===================================================================== */
(function(){
  const CFG = Object.assign({SUPABASE_URL:"", SUPABASE_ANON_KEY:"", CIUDAD:"Querétaro"}, window.SP_CONFIG || {});
  const DEMO = !(CFG.SUPABASE_URL && CFG.SUPABASE_ANON_KEY);
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const TAMS = {perro:{mini:"Mini",chico:"Chico",mediano:"Mediano",grande:"Grande"}, gato:{mini:"Gatito",chico:"Chico",mediano:"Mediano",grande:"Grande"}};
  const COL = {perdido:"#d93a2b", visto:"#2f6fb5", resguardo:"#7b4bb7", reunido:"#2e8b57"};
  const sb = DEMO ? null : window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, {auth:{persistSession:false, autoRefreshToken:false, detectSessionInUrl:false, storageKey:"sp-ver"}});

  async function leer(id){
    if(DEMO){
      let arr=[]; try{ arr=JSON.parse(localStorage.getItem("sp_reportes_v1")||"[]"); }catch(e){}
      const r=arr.find(x=>x.id===id && x.estado!=="pendiente"); if(!r) return null;
      const o=Object.assign({}, r, {estado:r.estado==="activo"?"activo":"reunido", lat:+(+r.lat).toFixed(3), lng:+(+r.lng).toFixed(3)});
      if(o.estado!=="activo" || o.tipo==="visto"){ o.contacto_nombre=null; o.contacto_telefono=null; }
      delete o.contacto_notas; delete o.huella; delete o.created_by; return o;
    }
    const { data, error } = await sb.rpc("sp_reporte_publico", {p_id:id});
    if(error) throw error; return data;
  }
  function urlFoto(p){ if(!p) return ""; if(/^(https?:|data:)/.test(p)) return p; return DEMO ? p : sb.storage.from("sp-fotos").getPublicUrl(p).data.publicUrl; }
  function fecha(iso){ const [y,m,d]=String(iso).slice(0,10).split("-").map(Number); return new Date(y,m-1,d).toLocaleDateString("es-MX",{day:"numeric",month:"long",year:"numeric"}); }
  function telWa(t){ let d=String(t||"").replace(/\D/g,""); if(!d) return ""; if(d.length===10) d="52"+d; return d; }

  function pie(){
    return `<div class="ver-pie">
      <a class="btn" href="buscar.html">🔎 Ver más en el mapa</a>
      <a class="btn" href="reportar.html">📣 Reportar un perrito o gatito</a>
      <a class="btn" href="adopta.html">🏡 Adoptar</a>
      <a class="btn" href="casa.html">🏠 Ya en casa</a>
      <a class="btn" href="ayudar.html">🙋 Quiero ayudar</a></div>
      <p class="ayuda" style="text-align:center"><a href="privacidad.html">Aviso de privacidad</a></p>`;
  }
  function noEncontrado(){
    $("#contenido").innerHTML=`<div class="gracias"><img src="logo.jpg" alt=""><h2 style="color:var(--cafe)">Este reporte ya no está disponible</h2>
      <p>Puede que ya haya vuelto a casa 🏠 o que lo hayan quitado.</p></div>${pie()}`;
  }

  function pintar(r){
    const e=r.especie==="gato"?"gato":"perro", E=e==="gato"?"Gato":"Perro", casa=r.estado!=="activo";
    const col=casa?COL.reunido:COL[r.tipo];
    const banda = casa ? "🏠 ¡Ya está en casa!" : {perdido:`🚨 Se busca · ${E} perdido`, visto:`👀 ${E} visto en la calle`, resguardo:`🤲 ${E} encontrado · buscamos a su familia`}[r.tipo];
    const titulo = r.nombre_perro || [TAMS[e][r.tamano], r.raza].filter(Boolean).join(" · ") || E;
    const tel=telWa(r.contacto_telefono);
    const msg=encodeURIComponent(`Hola, te escribo por ${r.nombre_perro||"el "+E.toLowerCase()} que vi en Sherlock Paws: ${location.href}`);
    const u=urlFoto(r.foto_path);
    const datos=[["Tamaño",TAMS[e][r.tamano]],["Raza",r.raza],["Color",r.color],["Sexo",{macho:"Macho",hembra:"Hembra"}[r.sexo]],["Señas",r.senas],["Zona",r.zona],["Fecha",r.fecha_evento?fecha(r.fecha_evento):""]].filter(x=>x[1]);
    let h=`<article class="ver-ficha">
      <div class="ver-banda" style="background:${col}">${esc(banda)}</div>
      ${u?`<img class="ver-foto" src="${esc(u)}" alt="Foto">`:`<div class="ver-foto vacia">${e==="gato"?"🐈":"🐕"}</div>`}
      <div class="ver-cuerpo"><h1>${esc(titulo)}</h1>
      <dl class="datos">${datos.map(([k,v])=>`<dt>${k}</dt><dd>${esc(v)}</dd>`).join("")}</dl>`;
    if(casa) h+=`<div class="aviso" style="background:#e5f4ec;border-color:#a9d9bd;color:#1f6b40">¡Gracias a todos los que compartieron! Cada vez que compartes, ayudas a que otro vuelva a casa. 💛</div>`;
    else if(tel){
      h+=`<div class="contacto"><b>${r.tipo==="perdido"?"¿Lo has visto? Avisa a su familia":"¿Es tuyo? Contacta a quien lo tiene"}</b><br>${esc(r.contacto_nombre||"")} · <b>${esc(SP_Compartir.telBonito(r.contacto_telefono))}</b>
        <div class="acciones"><a class="btn verde" href="https://wa.me/${tel}?text=${msg}" target="_blank" rel="noopener">WhatsApp</a><a class="btn borde" href="tel:+${tel}">Llamar</a></div></div>`;
    } else {
      h+=`<div class="contacto"><b>${r.tipo==="visto"?"¿Es tu perrito o gatito?":"¿Lo reconoces?"}</b><br>Repórtalo como perdido y nuestros voluntarios te ayudarán a encontrarlo.
        <div class="acciones"><a class="btn primario" href="reportar.html">📣 Es mío, quiero reportarlo</a></div></div>`;
    }
    if(!casa) h+=`<p class="ayuda">¿Lo viste en otro lugar? <a href="reportar.html">Avísanos aquí</a>: cada pista cuenta.</p>`;
    h+=`<div class="ver-mapa" id="mapaVer"></div><p class="ayuda">Zona aproximada.</p>
      ${r.fuente_url && /^https?:\/\//i.test(r.fuente_url)?`<p><a href="${esc(r.fuente_url)}" target="_blank" rel="noopener">🔗 Ver publicación original</a></p>`:""}
      <div class="acciones"><button class="btn primario" id="btnCompartir">📤 Compartir para que más gente lo vea</button></div>
      </div></article>${pie()}`;
    $("#contenido").innerHTML=h;
    document.title = `${casa?"¡Ya está en casa!":banda.replace(/^\S+\s/,"")} · Sherlock Paws`;
    $("#btnCompartir").onclick=()=>SP_Compartir.abrir(r, u);
    if(typeof L!=="undefined"){
      const m=L.map("mapaVer",{scrollWheelZoom:false, attributionControl:true}).setView([r.lat,r.lng],15);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19, attribution:"© OpenStreetMap"}).addTo(m);
      L.circle([r.lat,r.lng],{radius:250,color:col,weight:2,fillOpacity:.18}).addTo(m);
    }
  }

  async function inicio(){
    const id=(location.hash||"").replace(/^#/,"").trim();
    if(!/^[0-9a-f-]{36}$/i.test(id)) return noEncontrado();
    try{ const r=await leer(id); if(!r) return noEncontrado(); pintar(r); }
    catch(e){ console.error(e); $("#contenido").innerHTML=`<p class="ayuda" style="padding:20px">No se pudo cargar. Revisa tu conexión y vuelve a intentar.</p>${pie()}`; }
  }
  window.addEventListener("hashchange", inicio);
  inicio();
})();
