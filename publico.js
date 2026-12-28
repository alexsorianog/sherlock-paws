"use strict";
/* =====================================================================
   Sherlock Paws · publico.js
   Piezas comunes de las páginas públicas (buscar, casa, apoya, guía).
   ===================================================================== */
(function(){
  const CFG = Object.assign({SUPABASE_URL:"", SUPABASE_ANON_KEY:"", CIUDAD:"Querétaro", CENTRO:[20.5888,-100.3899], ZOOM:12}, window.SP_CONFIG || {});
  const DEMO = !(CFG.SUPABASE_URL && CFG.SUPABASE_ANON_KEY);
  const sb = (!DEMO && window.supabase) ? window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY,
    {auth:{persistSession:false, autoRefreshToken:false, detectSessionInUrl:false, storageKey:"sp-publico-paginas"}}) : null;
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  function urlFoto(p){ if(!p) return ""; if(/^(https?:|data:)/.test(p)) return p; return sb ? sb.storage.from("sp-fotos").getPublicUrl(p).data.publicUrl : p; }
  function leerDemo(k){ try{ return JSON.parse(localStorage.getItem(k)||"[]"); }catch(e){ return []; } }
  async function rpc(nombre){ const { data, error } = await sb.rpc(nombre); if(error) throw error; return data; }
  const TAMS = {perro:{mini:"Mini",chico:"Chico",mediano:"Mediano",grande:"Grande"}, gato:{mini:"Gatito",chico:"Chico",mediano:"Mediano",grande:"Grande"}};
  function fecha(iso, conAnio){ if(!iso) return ""; const [y,m,d]=String(iso).slice(0,10).split("-").map(Number); return new Date(y,m-1,d).toLocaleDateString("es-MX",{day:"numeric",month:"long",...(conAnio?{year:"numeric"}:{})}); }
  function hace(iso){
    if(!iso) return ""; const [y,m,d]=String(iso).slice(0,10).split("-").map(Number);
    const n=Math.round((new Date().setHours(0,0,0,0)-new Date(y,m-1,d).getTime())/864e5);
    return n<=0?"hoy":n===1?"ayer":n<7?`hace ${n} días`:n<14?"hace 1 semana":n<60?`hace ${Math.floor(n/7)} semanas`:`hace ${Math.floor(n/30)} meses`;
  }
  const PAGINAS=[["./?inicio","🐾 Inicio"],["buscar.html","🔎 Buscar"],["reportar.html","📣 Reportar"],["adopta.html","🏡 Adoptar"],["casa.html","🏠 Ya en casa"],["ayudar.html","🙋 Ayudar"],["apoya.html","🎁 Apoya"]];
  function nav(actual){
    const canal=(window.SP_SITIO&&window.SP_SITIO.canal_telegram)||"";
    return `<nav class="pub-nav">${PAGINAS.filter(([u])=>u!==actual).map(([u,t])=>`<a class="btn" href="${u}">${t}</a>`).join("")}</nav>
      ${canal?`<p class="ayuda" style="text-align:center">📢 <a href="${esc(canal)}" target="_blank" rel="noopener">Únete al canal de alertas en Telegram</a></p>`:""}
      <p class="ayuda" style="text-align:center"><a href="guia.html">Guía: perdí a mi mascota</a> · <a href="privacidad.html">Aviso de privacidad</a></p>`;
  }
  let toastT;
  function toast(m){ const t=document.getElementById("toast"); if(!t) return; t.textContent=m; t.classList.add("ver"); clearTimeout(toastT); toastT=setTimeout(()=>t.classList.remove("ver"),4000); }
  function urlMini(p){ if(!p) return ""; if(/^(https?:|data:)/.test(p)) return p; return sb ? sb.storage.from("sp-fotos").getPublicUrl("t/"+p).data.publicUrl : p; }
  // Imagen chica con miniatura; si no existe, usa la foto completa
  function imgMini(p){ const u=urlFoto(p), m=urlMini(p); return `<img src="${esc(m)}" data-full="${esc(u)}" onerror="if(this.dataset.full&&this.src!==this.dataset.full){this.src=this.dataset.full}" alt="" loading="lazy">`; }
  window.SP_Pub = {CFG, DEMO, sb, esc, urlFoto, urlMini, imgMini, leerDemo, rpc, TAMS, fecha, hace, nav, toast};
})();
