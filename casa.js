"use strict";
/* Sherlock Paws · casa.js — "Ya están en casa" + contador de impacto */
(function(){
  const P=window.SP_Pub, esc=P.esc, box=document.getElementById("contenido");
  let datos=null, pestana="reencuentros";

  async function cargar(){
    if(P.DEMO){
      const R=P.leerDemo("sp_reportes_v1"), A=P.leerDemo("sp_adop_demo_v1");
      const reu=R.filter(r=>r.estado==="reunido").sort((a,b)=>String(b.updated_at||b.created_at).localeCompare(String(a.updated_at||a.created_at)));
      const ado=A.filter(a=>a.estado==="adoptado");
      return {reunidos:reu.length, adoptados:ado.length, reportes:R.filter(r=>r.estado!=="pendiente").length,
        reencuentros:reu.slice(0,30).map(r=>({id:r.id,tipo:r.tipo,especie:r.especie,nombre_perro:r.nombre_perro,raza:r.raza,zona:r.zona,foto_path:r.foto_path,fecha:r.updated_at||r.created_at})),
        adopciones:ado.slice(0,30).map(a=>({id:a.id,nombre:a.nombre,especie:a.especie,foto:(a.fotos||[])[0],fecha:a.updated_at||a.created_at}))};
    }
    return await P.rpc("sp_publico_casa");
  }
  function mes(iso){ return iso ? new Date(iso).toLocaleDateString("es-MX",{month:"long",year:"numeric"}) : ""; }
  function pintar(){
    const d=datos, lista = pestana==="reencuentros" ? d.reencuentros : d.adopciones;
    let h=`<section class="hero"><h1>🏠 Ya están en casa</h1>
      <p>Cada uno de estos perritos y gatitos volvió con su familia o encontró un hogar gracias a quienes reportaron, compartieron y ayudaron. ¡Gracias! 💛</p></section>
      <div class="contadores">
        <div><b>${d.reunidos}</b><span>de vuelta con su familia</span></div>
        <div><b>${d.adoptados}</b><span>adoptados</span></div>
        <div><b>${d.reportes}</b><span>reportes atendidos</span></div>
      </div>
      <div class="filtros" style="justify-content:center">
        <button class="chip ${pestana==="reencuentros"?"on":""}" data-p="reencuentros">🏠 Reencuentros (${d.reunidos})</button>
        <button class="chip ${pestana==="adopciones"?"on":""}" data-p="adopciones">🏡 Adopciones (${d.adoptados})</button>
      </div>`;
    if(!lista.length) h+=`<div class="vacio"><img src="logo.jpg" alt=""><p>Muy pronto aquí estarán las primeras historias. 🐾</p></div>`;
    else h+=`<div class="rejilla">${lista.map(x=>{
      const e=x.especie==="gato"?"gato":"perro";
      if(pestana==="reencuentros"){
        const u=P.urlFoto(x.foto_path), titulo=x.nombre_perro || [x.raza, e==="gato"?"Gatito":"Perrito"].filter(Boolean)[0];
        return `<a class="card-adop" href="ver.html#${esc(x.id)}">${u?`<img src="${esc(u)}" alt="" loading="lazy">`:`<div class="sinfoto">${e==="gato"?"🐈":"🐕"}</div>`}
          <div class="cuerpo"><h3>${esc(titulo)}</h3><p class="ayuda">${x.tipo==="perdido"?"Volvió a casa":"Encontró a su familia"}${x.zona?` · ${esc(x.zona)}`:""}</p><p class="ayuda">${esc(mes(x.fecha))}</p></div></a>`;
      }
      const u=P.urlFoto(x.foto);
      return `<div class="card-adop">${u?`<img src="${esc(u)}" alt="" loading="lazy">`:`<div class="sinfoto">${e==="gato"?"🐈":"🐕"}</div>`}
        <div class="cuerpo"><h3>${esc(x.nombre)}</h3><p class="ayuda">Adoptado · ${esc(mes(x.fecha))}</p></div></div>`;
    }).join("")}</div>`;
    h+=`<div class="aviso cta-busq"><b>¿Quieres que haya más historias así?</b> Comparte esta página, adopta o súmate como voluntario.
      <div class="acciones"><button class="btn primario" id="btnComp">📤 Compartir</button><a class="btn" href="adopta.html">🏡 Adoptar</a><a class="btn" href="ayudar.html">🙋 Ayudar</a></div></div>`;
    h+=P.nav("casa.html");
    box.innerHTML=h;
    box.querySelectorAll("[data-p]").forEach(b=>b.onclick=()=>{ pestana=b.dataset.p; pintar(); });
    document.getElementById("btnComp").onclick=async()=>{
      const t=`🏠 ${d.reunidos} perritos y gatitos ya volvieron a casa y ${d.adoptados} fueron adoptados en Querétaro gracias a Sherlock Paws. ¡Súmate! 🐾`;
      try{ if(navigator.share) return await navigator.share({title:"Sherlock Paws", text:t, url:location.href}); }catch(e){ return; }
      try{ await navigator.clipboard.writeText(t+" "+location.href); P.toast("Texto copiado: pégalo en tus redes"); }catch(e){ P.toast(location.href); }
    };
  }
  (async()=>{
    try{ datos=await cargar(); pintar(); }
    catch(e){ console.error(e); box.innerHTML=`<p class="ayuda" style="padding:20px">No se pudo cargar. Revisa tu conexión y vuelve a intentar.</p>${P.nav("casa.html")}`; }
  })();
})();
