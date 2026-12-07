/* Sherlock Paws — muestra una foto completa (sin recortar) sobre un fondo difuminado de la misma foto. */
(function(){
  function esc(s){ return String(s==null?"":s).replace(/[&<>"']/g, c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
  function cssUrl(u){ return String(u).replace(/["'()\\\s<>]/g, c=>"%"+c.charCodeAt(0).toString(16).padStart(2,"0")); }
  window.SP_marco = function(u, alt, clase, lazy){
    return `<div class="marco-img ${clase||""}" style="--f:url('${cssUrl(u)}')"><img src="${esc(u)}" alt="${esc(alt||"")}"${lazy?' loading="lazy"':""}></div>`;
  };
})();
