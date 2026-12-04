"use strict";
/* =====================================================================
   Sherlock Paws · mi-reporte.js
   Página privada de quien reportó desde el formulario público.
   La liga es mi-reporte.html#<id>.<clave>; la clave nunca sale del
   navegador salvo para comprobarla en el servidor.
   ===================================================================== */
(function(){
  const P=window.SP_Pub, esc=P.esc, box=document.getElementById("contenido");
  const TIPO={perdido:"🔴 Perdido", visto:"👀 Visto", resguardo:"🤲 En resguardo"};
  const ESTADO={pendiente:"⏳ En revisión", activo:"✅ Publicado", reunido:"🏠 Ya está en casa", cerrado:"Cerrado"};
  let ID="", TOKEN="", R=null;

  function cargando(on){ const c=document.getElementById("cargando"); if(c) c.style.display=on?"flex":"none"; }
  async function hashHex(t){ const h=await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)); return Array.from(new Uint8Array(h),x=>x.toString(16).padStart(2,"0")).join(""); }

  // ---------- servidor (o modo demo) ----------
  async function demoBuscar(){ const a=P.leerDemo("sp_reportes_v1"), h=await hashHex(TOKEN); return {a, i:a.findIndex(r=>r.id===ID && r.token_hash===h)}; }
  async function ver(){
    if(P.DEMO){ const {a,i}=await demoBuscar(); return i<0?null:Object.assign({contacto_publico:true}, a[i]); }
    const { data, error } = await P.sb.rpc("sp_dueno_ver",{p_id:ID, p_token:TOKEN}); if(error) throw error; return data;
  }
  async function actualizar(c){
    if(P.DEMO){ const {a,i}=await demoBuscar(); if(i<0) throw new Error("Liga no válida");
      const r=a[i];
      if(c.estado && ["activo","pendiente"].includes(r.estado)) r.estado = r.estado==="pendiente" ? "cerrado" : c.estado;
      ["contacto_publico","contacto_nombre","contacto_telefono","senas"].forEach(k=>{ if(k in c) r[k]=c[k]; });
      r.updated_at=new Date().toISOString(); localStorage.setItem("sp_reportes_v1",JSON.stringify(a)); return Object.assign({contacto_publico:true}, r); }
    const { data, error } = await P.sb.rpc("sp_dueno_actualizar",{p_id:ID, p_token:TOKEN, p_cambios:c}); if(error) throw error; return data;
  }
  async function borrar(){
    if(P.DEMO){ const {a,i}=await demoBuscar(); if(i<0) throw new Error("Liga no válida"); a.splice(i,1); localStorage.setItem("sp_reportes_v1",JSON.stringify(a)); return; }
    const { error } = await P.sb.rpc("sp_dueno_borrar",{p_id:ID, p_token:TOKEN}); if(error) throw error;
  }
  function olvidarLocal(){ try{ const m=JSON.parse(localStorage.getItem("sp_mis_reportes")||"[]").filter(x=>x.id!==ID); localStorage.setItem("sp_mis_reportes",JSON.stringify(m)); }catch(e){} }

  // ---------- vistas ----------
  function misReportes(){
    let m=[]; try{ m=JSON.parse(localStorage.getItem("sp_mis_reportes")||"[]"); }catch(e){}
    let h=`<section class="hero"><h1>🔑 Mis reportes</h1><p>Abre la liga privada que recibiste al enviar tu reporte para avisar que ya apareció, quitar tu teléfono o borrarlo.</p></section>`;
    if(m.length) h+=`<p class="ayuda">Reportes enviados desde este celular:</p>`+m.map(x=>`<a class="res-card" href="mi-reporte.html#${esc(x.id)}.${esc(x.token)}"><div class="sinfoto">${x.especie==="gato"?"🐈":"🐕"}</div><div class="cuerpo"><b>${esc(x.nombre||TIPO[x.tipo]||"Reporte")}</b><span class="ayuda">${TIPO[x.tipo]||""} · ${new Date(x.fecha).toLocaleDateString("es-MX")}</span></div></a>`).join("");
    else h+=`<div class="aviso">No encontramos reportes guardados en este celular. Si perdiste tu liga, escríbenos y te ayudamos.</div>`;
    box.innerHTML=h+P.nav("");
  }
  function invalida(){
    box.innerHTML=`<div class="gracias"><img src="logo.jpg" alt=""><h2 style="color:var(--cafe)">Esta liga ya no funciona</h2>
      <p>Puede que el reporte se haya borrado o que la liga esté incompleta. Si necesitas ayuda, escríbenos.</p></div>${P.nav("")}`;
  }
  function pintar(){
    const r=R, e=r.especie==="gato"?"gato":"perro", u=P.urlFoto(r.foto_path), abierto=["activo","pendiente"].includes(r.estado);
    const titulo=r.nombre_perro || [P.TAMS[e][r.tamano], r.raza].filter(Boolean).join(" · ") || (e==="gato"?"Gato":"Perro");
    const conTel = r.tipo!=="visto";
    const txtReunido = r.tipo==="perdido" ? "🏠 ¡Ya apareció! Está en casa" : "🏠 Ya está con su familia";
    let h=`<div class="aviso">🔒 Esta es tu página privada. Solo tú la puedes ver mientras no compartas la liga.</div>
      <article class="ver-ficha">
        ${u?`<img class="ver-foto" src="${esc(u)}" alt="">`:`<div class="ver-foto vacia">${e==="gato"?"🐈":"🐕"}</div>`}
        <div class="ver-cuerpo"><h1>${esc(titulo)}</h1>
          <p>${TIPO[r.tipo]||r.tipo} · <b>${ESTADO[r.estado]||r.estado}</b>${r.zona?` · 📍 ${esc(r.zona)}`:""}</p>
          ${r.estado==="activo"?`<p><a href="ver.html#${esc(r.id)}" target="_blank" rel="noopener">Ver la ficha pública</a></p>`:""}
          ${r.estado==="pendiente"?`<p class="ayuda">Un voluntario lo revisará pronto para publicarlo.</p>`:""}
        </div></article>`;
    if(abierto) h+=`<div class="mant-caja"><h4>¿Cómo va?</h4>
        <div class="acciones"><button class="btn verde" data-reunido>${txtReunido}</button><button class="btn borde chico" data-cerrar>Ya no necesito el reporte</button></div>
        <p class="ayuda">Al marcarlo, deja de aparecer en el mapa, en las búsquedas y en el canal de alertas.</p></div>`;
    else if(r.estado==="reunido") h+=`<div class="aviso" style="background:#e5f4ec;border-color:#a9d9bd;color:#1f6b40">¡Qué gusto! 💛 Gracias por avisarnos. Ya aparece en <a href="casa.html">"Ya están en casa"</a>.</div>`;
    if(conTel && abierto) h+=`<div class="mant-caja"><h4>📞 Tu teléfono</h4>
        <label class="consent"><input type="checkbox" id="mTelPub" ${r.contacto_publico!==false?"checked":""}> <span>Mostrar mi nombre y teléfono en la ficha pública y en el cartel</span></label>
        <p class="ayuda">Si lo quitas, solo los voluntarios lo verán y te contactarán ellos.</p></div>`;
    if(abierto) h+=`<div class="mant-caja"><h4>✏️ Actualizar datos</h4>
        <div class="campo"><label>Tu nombre</label><input type="text" id="mNombre" maxlength="80" value="${esc(r.contacto_nombre||"")}"></div>
        <div class="campo"><label>Teléfono</label><input type="tel" id="mTel" maxlength="20" value="${esc(r.contacto_telefono||"")}"></div>
        <div class="campo"><label>Señas o información nueva</label><textarea id="mSenas" maxlength="500">${esc(r.senas||"")}</textarea></div>
        <div class="acciones"><button class="btn primario chico" data-guardar>Guardar cambios</button></div></div>`;
    h+=`<div class="mant-caja"><h4>🗑️ Borrar mi reporte</h4><p class="ayuda">Se borra por completo, junto con tus datos de contacto. No se puede deshacer.</p>
        <div class="acciones"><button class="btn rojo chico" data-borrar>Borrar mi reporte</button></div></div>`;
    box.innerHTML=h+P.nav("");
    const on=(s,fn)=>{ const el=box.querySelector(s); if(el) el.onclick=fn; };
    const cambiar=async(c, ok)=>{ cargando(true); try{ R=await actualizar(c); if(!R) return invalida(); pintar(); P.toast(ok); }catch(err){ P.toast("No se pudo guardar: "+(err.message||err)); }finally{ cargando(false); } };
    on("[data-reunido]", ()=>{ if(confirm("¿Confirmas que ya está en casa? 🏠")) cambiar({estado:"reunido"}, "¡Qué alegría! Gracias por avisarnos 💛"); });
    on("[data-cerrar]", ()=>{ if(confirm("¿Cerrar tu reporte? Dejará de aparecer en el mapa.")) cambiar({estado:"cerrado"}, "Reporte cerrado"); });
    const tp=box.querySelector("#mTelPub"); if(tp) tp.onchange=()=>cambiar({contacto_publico:tp.checked}, tp.checked?"Tu teléfono vuelve a mostrarse":"Listo: tu teléfono ya no se muestra en público");
    on("[data-guardar]", ()=>{
      const tel=box.querySelector("#mTel").value.replace(/[^\d+ ]/g,"");
      if(conTel && tel && tel.replace(/\D/g,"").length<10) return P.toast("Revisa el teléfono (10 dígitos)");
      cambiar({contacto_nombre:box.querySelector("#mNombre").value.trim(), contacto_telefono:tel, senas:box.querySelector("#mSenas").value.trim()}, "Cambios guardados");
    });
    on("[data-borrar]", async()=>{
      if(!confirm("¿Seguro que quieres borrar tu reporte? No se puede deshacer.")) return;
      cargando(true);
      try{ await borrar(); olvidarLocal(); box.innerHTML=`<div class="gracias"><img src="logo.jpg" alt=""><h2 style="color:var(--cafe)">Reporte borrado</h2><p>Tu reporte y tus datos de contacto se borraron.</p></div>${P.nav("")}`; }
      catch(err){ P.toast("No se pudo borrar: "+(err.message||err)); }finally{ cargando(false); }
    });
  }
  async function inicio(){
    const m=/^#([0-9a-f-]{36})\.([0-9a-f]{20,})$/i.exec(location.hash||"");
    if(!m) return misReportes();
    ID=m[1]; TOKEN=m[2];
    try{ R=await ver(); if(!R) return invalida(); pintar(); }
    catch(e){ console.error(e); box.innerHTML=`<p class="ayuda" style="padding:20px">No se pudo cargar. Revisa tu conexión y vuelve a intentar.</p>${P.nav("")}`; }
  }
  window.addEventListener("hashchange", inicio);
  inicio();
})();
