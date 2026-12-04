"use strict";
/* =====================================================================
   Sherlock Paws · ayudar.js
   - Define las formas de ayudar (SP_ROLES_AYUDA), que también usa la app.
   - En ayudar.html pinta el formulario público "¿Cómo quieres ayudar?".
   ===================================================================== */
window.SP_ROLES_AYUDA = {
  busqueda:      {em:"🔦", txt:"Salir a buscar cuando se pierde uno cerca de mí"},
  difusion:      {em:"📣", txt:"Compartir reportes en redes y grupos"},
  hogar_temporal:{em:"🏠", txt:"Hogar temporal unos días"},
  transporte:    {em:"🚗", txt:"Transporte (al veterinario, a su casa…)"},
  fotos:         {em:"📸", txt:"Tomar fotos bonitas para adopción"},
  donativos:     {em:"🎁", txt:"Donar croquetas, medicinas o insumos"},
  eventos:       {em:"🎪", txt:"Apoyar en jornadas de adopción"},
  captura:       {em:"📲", txt:"Subir reportes en la app (voluntario)"},
  otro:          {em:"✨", txt:"Otra cosa (cuéntanos abajo)"}
};

(function(){
  const box=document.querySelector("[data-ayudar]");
  if(!box) return;   // en la app solo se usa SP_ROLES_AYUDA
  const CFG = Object.assign({SUPABASE_URL:"", SUPABASE_ANON_KEY:""}, window.SP_CONFIG || {});
  const DEMO = !(CFG.SUPABASE_URL && CFG.SUPABASE_ANON_KEY);
  const sb = DEMO ? null : window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, {auth:{persistSession:false, autoRefreshToken:false, detectSessionInUrl:false, storageKey:"sp-ayudar"}});
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : "10000000-1000-4000-8000-100000000000".replace(/[018]/g,c=>(c^crypto.getRandomValues(new Uint8Array(1))[0]&15>>c/4).toString(16)));
  let toastT;
  function toast(m){ const t=$("#toast"); t.textContent=m; t.classList.add("ver"); clearTimeout(toastT); toastT=setTimeout(()=>t.classList.remove("ver"),4000); }
  function cargando(on){ $("#cargando").style.display=on?"flex":"none"; }

  async function enviar(a){
    if(DEMO){
      let arr=[]; try{ arr=JSON.parse(localStorage.getItem("sp_ayudantes_demo_v1")||"[]"); }catch(e){}
      arr.unshift(Object.assign({created_at:new Date().toISOString(), estado:"nuevo", notas:null}, a));
      localStorage.setItem("sp_ayudantes_demo_v1", JSON.stringify(arr)); return;
    }
    const { error } = await sb.from("sp_ayudantes").insert(a);   // sin .select(): el público no puede leer
    if(error) throw error;
    try{ await sb.functions.invoke("sp-alertas",{body:{ayudante_id:a.id}}); }catch(e){}
  }

  function formulario(){
    const R=window.SP_ROLES_AYUDA;
    box.innerHTML=`<div class="intro-ayuda"><img src="logo.jpg" alt="">
      <h1>¿Cómo quieres ayudar? 🐾</h1>
      <p>En Sherlock Paws ayudamos a que perritos y gatitos de Querétaro vuelvan a casa o encuentren una familia. No hace falta mucho tiempo: cada quien ayuda como puede. Déjanos tus datos y te escribimos por WhatsApp.</p></div>
    <form class="form" id="formAyuda" autocomplete="on" novalidate>
      <div class="campo"><label for="aNombre">Tu nombre *</label><input type="text" id="aNombre" maxlength="80" autocomplete="name" required></div>
      <div class="campo"><label for="aWa">WhatsApp *</label><input type="tel" id="aWa" maxlength="20" inputmode="tel" autocomplete="tel" placeholder="10 dígitos" required></div>
      <div class="campo"><label for="aZona">¿En qué colonia o zona vives?</label><input type="text" id="aZona" maxlength="120" placeholder="Ej. Juriquilla, El Marqués, Centro…"></div>
      <div class="campo"><label>¿Cómo te gustaría ayudar? * <small>(elige todas las que quieras)</small></label>
        <div class="roles-ayuda">${Object.entries(R).map(([k,v])=>`<label class="rol"><input type="checkbox" name="rol" value="${k}"><span>${v.em} ${esc(v.txt)}</span></label>`).join("")}</div></div>
      <div class="campo"><label for="aDisp">¿Cuándo puedes?</label><input type="text" id="aDisp" maxlength="200" placeholder="Ej. fines de semana, tardes entre semana…"></div>
      <div class="campo"><label>¿Tienes auto?</label><div class="seg"><button type="button" data-auto="si">Sí</button><button type="button" data-auto="no" class="on esp">No</button></div></div>
      <div class="campo"><label for="aMsg">¿Algo más que quieras contarnos?</label><textarea id="aMsg" maxlength="1000" placeholder="Experiencia con animales, si tienes mascotas, ideas…"></textarea></div>
      <div class="campo" style="position:absolute;left:-5000px" aria-hidden="true"><label for="aWeb">No llenar</label><input type="text" id="aWeb" tabindex="-1" autocomplete="off"></div>
      <label class="consent"><input type="checkbox" id="aOk"> Acepto que Sherlock Paws me contacte por WhatsApp. Mis datos solo los ven los administradores y no se publican. <a href="privacidad.html" target="_blank" rel="noopener">Aviso de privacidad</a>.</label>
      <div class="acciones"><button type="submit" class="btn primario">Quiero ayudar 🐾</button></div>
    </form>`;
    let auto=false;
    box.querySelectorAll("[data-auto]").forEach(b=>b.onclick=()=>{ auto=b.dataset.auto==="si"; box.querySelectorAll("[data-auto]").forEach(x=>{ x.classList.toggle("on",x===b); x.classList.toggle("esp",x===b); }); });
    $("#formAyuda").onsubmit=async ev=>{
      ev.preventDefault();
      const v=s=>$(s).value.trim();
      const roles=[...box.querySelectorAll("input[name=rol]:checked")].map(x=>x.value);
      const wa=v("#aWa").replace(/[^\d+]/g,"");
      box.querySelectorAll(".campo.error").forEach(c=>c.classList.remove("error"));
      const falta=(sel,msg)=>{ const c=$(sel).closest(".campo"); if(c) c.classList.add("error"); $(sel).focus && $(sel).focus(); toast(msg); };
      if(v("#aNombre").length<2) return falta("#aNombre","Escribe tu nombre");
      if(wa.replace(/\D/g,"").length<10) return falta("#aWa","Escribe tu WhatsApp a 10 dígitos");
      if(!roles.length){ toast("Elige al menos una forma de ayudar"); box.querySelector(".roles-ayuda").closest(".campo").classList.add("error"); return; }
      if(!$("#aOk").checked) return toast("Marca la casilla para que podamos escribirte");
      if(v("#aWeb")) return gracias();   // trampa para bots
      let envios=[]; try{ envios=JSON.parse(localStorage.getItem("sp_ayudar_envios")||"[]").filter(t=>Date.now()-t<864e5); }catch(e){}
      if(envios.length>=3) return toast("Ya recibimos tus datos. ¡Gracias! Te escribiremos pronto.");
      cargando(true);
      try{
        await enviar({id:uuid(), nombre:v("#aNombre"), whatsapp:wa, zona:v("#aZona")||null, roles, disponibilidad:v("#aDisp")||null, tiene_auto:auto, mensaje:v("#aMsg")||null});
        try{ envios.push(Date.now()); localStorage.setItem("sp_ayudar_envios",JSON.stringify(envios)); }catch(e){}
        gracias();
      }catch(err){ console.error(err); toast("No se pudo enviar: "+(err.message||err)); }
      finally{ cargando(false); }
    };
  }
  function gracias(){
    box.innerHTML=`<div class="gracias"><img src="logo.jpg" alt=""><h2 style="color:var(--cafe)">¡Gracias por sumarte! 💛</h2>
      <p>Te escribiremos por WhatsApp muy pronto. Mientras tanto, puedes ayudar compartiendo:</p>
      <div class="ver-pie" style="justify-content:center"><a class="btn" href="adopta.html">🏡 Perritos en adopción</a><a class="btn" href="buscar.html">🔎 Mapa de búsqueda</a><a class="btn" href="casa.html">🏠 Ya están en casa</a></div></div>`;
    window.scrollTo(0,0);
  }
  formulario();
})();
