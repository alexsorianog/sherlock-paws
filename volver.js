/* Sherlock Paws — en las páginas públicas, si este celular tiene sesión de voluntario, muestra "← Volver a la app". */
(function(){
  function haySesion(){
    try{
      for(let i=0;i<localStorage.length;i++){
        const k=localStorage.key(i);
        if(/^sb-.+-auth-token$/.test(k)){ const v=JSON.parse(localStorage.getItem(k)||"null"); if(v && (v.refresh_token || (v.currentSession&&v.currentSession.refresh_token))) return true; }
      }
      if(localStorage.getItem("sp_demo_sesion")) return true;
    }catch(e){}
    return false;
  }
  function poner(){
    if(!haySesion()) return;
    const h=document.querySelector("header"); if(!h || h.querySelector(".volver-app")) return;
    const a=document.createElement("a"); a.className="volver-app"; a.href="./"; a.textContent="← Volver a la app";
    h.appendChild(a);
  }
  if(document.readyState==="loading") document.addEventListener("DOMContentLoaded",poner); else poner();
})();
