"use strict";
/* =====================================================================
   Sherlock Paws · compartir.js
   Genera el cartel para redes (1080×1350, formato Instagram/Facebook)
   con foto, datos, contacto y un QR a la ficha pública (ver.html).
   Lo usan index.html (voluntarios) y ver.html (público).
   Requiere qr.js antes.
   ===================================================================== */
(function(){
  const COL = {perdido:"#d93a2b", visto:"#2f6fb5", resguardo:"#7b4bb7", reunido:"#2e8b57"};
  const TAMS = {perro:{mini:"Mini",chico:"Chico",mediano:"Mediano",grande:"Grande"}, gato:{mini:"Gatito",chico:"Chico",mediano:"Mediano",grande:"Grande"}};
  const CAFE="#5b3a1e", CREMA="#fbf5ea", GRIS="#6f6a62";
  const ciudad = () => (window.SP_CONFIG && window.SP_CONFIG.CIUDAD) || "Querétaro";

  const especie = r => r.especie==="gato" ? "gato" : "perro";
  const reunido = r => r.estado && r.estado!=="activo" && r.estado!=="pendiente";
  // Teléfono visible solo en perdidos y en resguardo activos (y si se aceptó publicarlo)
  const telPublico = r => !reunido(r) && r.tipo!=="visto" && !!r.contacto_telefono && r.contacto_publico!==false;
  function fechaTxt(iso){
    if(!iso) return "";
    const [y,m,d]=String(iso).slice(0,10).split("-").map(Number);
    return new Date(y,m-1,d).toLocaleDateString("es-MX",{day:"numeric",month:"long"});
  }
  function telBonito(t){
    const d=String(t||"").replace(/\D/g,"").replace(/^52(?=\d{10}$)/,"");
    return d.length===10 ? `${d.slice(0,3)} ${d.slice(3,6)} ${d.slice(6)}` : String(t||"").trim();
  }
  function liga(id){ return new URL("ver.html#"+id, location.href).href; }

  function titulos(r){
    const e=especie(r), E=e==="gato"?"GATO":"PERRO", a=e==="gato"?"GATITO":"PERRITO";
    if(reunido(r)) return {banda:"¡YA ESTÁ EN CASA!", sub:`Gracias por compartir 💛`, color:COL.reunido};
    return {
      perdido:  {banda:"SE BUSCA", sub:`${E} PERDIDO · ${ciudad().toUpperCase()}`, color:COL.perdido},
      visto:    {banda:`¿CONOCES A ESTE ${a}?`, sub:`LO VIERON EN LA CALLE · ${ciudad().toUpperCase()}`, color:COL.visto},
      resguardo:{banda:"BUSCAMOS A SU FAMILIA", sub:`${E} ENCONTRADO Y A SALVO · ${ciudad().toUpperCase()}`, color:COL.resguardo}
    }[r.tipo] || {banda:"SHERLOCK PAWS", sub:"", color:CAFE};
  }

  /* ---------- Texto para pegar en Facebook / WhatsApp ---------- */
  function texto(r, url){
    const e=especie(r), E=e==="gato"?"Gato":"Perro";
    const L=[];
    if(reunido(r)) L.push(`🏠 ¡${r.nombre_perro||"Este "+E.toLowerCase()} ya está en casa! Gracias a todos por compartir 💛`);
    else L.push({perdido:`🚨 SE BUSCA · ${E} perdido`, visto:`👀 ${E} visto en la calle · ¿lo conoces?`, resguardo:`🤲 ${E} encontrado · buscamos a su familia`}[r.tipo]);
    if(r.nombre_perro) L.push(`🐾 Se llama: ${r.nombre_perro}`);
    const desc=[TAMS[e][r.tamano], r.raza, r.color, {macho:"macho",hembra:"hembra"}[r.sexo]].filter(Boolean).join(" · ");
    if(desc) L.push(`📋 ${desc}`);
    if(r.senas) L.push(`🔎 Señas: ${r.senas}`);
    L.push(`📍 ${r.zona||ciudad()}${r.fecha_evento?" · "+fechaTxt(r.fecha_evento):""}`);
    if(telPublico(r)) L.push(`📞 ${r.contacto_nombre?r.contacto_nombre+": ":""}${telBonito(r.contacto_telefono)}`);
    if(!reunido(r)) L.push(`\nSi lo has visto, ¡avísanos! Mapa y más datos 👉 ${url}`);
    L.push(`\n#SherlockPaws #${e==="gato"?"Gatos":"Perros"}Perdidos${ciudad().normalize("NFD").replace(/[^A-Za-z]/g,"")} #Querétaro`);
    return L.join("\n");
  }

  /* ---------- Dibujo ---------- */
  function cargarImg(src){
    return new Promise(res=>{
      if(!src) return res(null);
      const i=new Image(); i.crossOrigin="anonymous";
      i.onload=()=>res(i); i.onerror=()=>res(null); i.src=src;
      setTimeout(()=>res(null), 15000);
    });
  }
  function redondo(x, X, Y, W, H, R){
    x.beginPath(); x.moveTo(X+R,Y); x.arcTo(X+W,Y,X+W,Y+H,R); x.arcTo(X+W,Y+H,X,Y+H,R); x.arcTo(X,Y+H,X,Y,R); x.arcTo(X,Y,X+W,Y,R); x.closePath();
  }
  // Escribe en varias líneas; devuelve la Y final
  function parrafo(x, txt, X, Y, W, alto, maxL){
    const pal=String(txt||"").split(/\s+/).filter(Boolean); let lin="", n=0;
    for(let i=0;i<pal.length;i++){
      const prueba=lin?lin+" "+pal[i]:pal[i];
      if(x.measureText(prueba).width>W && lin){
        n++; if(n===maxL){ let l=lin; while(x.measureText(l+"…").width>W && l.length) l=l.slice(0,-1); x.fillText(l+"…",X,Y); return Y+alto; }
        x.fillText(lin,X,Y); Y+=alto; lin=pal[i];
      } else lin=prueba;
    }
    if(lin){ x.fillText(lin,X,Y); Y+=alto; }
    return Y;
  }
  function ajustar(x, txt, W, base, min, peso){
    let t=base; do { x.font=`${peso||800} ${t}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`; t-=2; } while(x.measureText(txt).width>W && t>min);
  }
  function qr(x, url, X, Y, T){
    const m=window.SP_QR.matriz(url), n=m.length, q=2, k=T/(n+2*q);
    x.fillStyle="#fff"; redondo(x,X-8,Y-8,T+16,T+16,14); x.fill();
    x.fillStyle="#1d1208";
    for(let i=0;i<n;i++) for(let j=0;j<n;j++) if(m[i][j]) x.fillRect(Math.floor(X+(j+q)*k), Math.floor(Y+(i+q)*k), Math.ceil(k), Math.ceil(k));
  }
  // Dibuja la foto dentro del marco según el encuadre elegido:
  // enc = {modo:"cubrir"|"completa", zoom:1..3, ox:0..1, oy:0..1}
  function fotoEnMarco(x, foto, X, Y, W, H, enc){
    enc=enc||{}; const iw=foto.width, ih=foto.height, cub=Math.max(W/iw, H/ih);
    if(enc.modo==="completa"){
      x.drawImage(foto, X+(W-iw*cub)/2, Y+(H-ih*cub)/2, iw*cub, ih*cub);      // fondo con la misma foto…
      x.fillStyle="rgba(251,245,234,0.8)"; x.fillRect(X,Y,W,H);               // …aclarado
      const k=Math.min(W/iw, H/ih), dw=iw*k, dh=ih*k;
      x.drawImage(foto, X+(W-dw)/2, Y+(H-dh)/2, dw, dh);                     // y la foto completa encima
      return;
    }
    const k=cub*(enc.zoom||1), dw=iw*k, dh=ih*k;
    x.drawImage(foto, X+(W-dw)*(enc.ox??0.5), Y+(H-dh)*(enc.oy??0.35), dw, dh);
  }
  const F = (p,t)=>`${p} ${t}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;

  async function dibujar(r, fotoUrl, url, conFoto, enc){
    const W=1080, H=1350, c=document.createElement("canvas"); c.width=W; c.height=H;
    const x=c.getContext("2d"), t=titulos(r), e=especie(r), M=56;
    const [foto, logo] = await Promise.all([conFoto?cargarImg(fotoUrl):null, cargarImg("logo.jpg")]);

    x.fillStyle=CREMA; x.fillRect(0,0,W,H);
    // Banda superior
    x.fillStyle=t.color; x.fillRect(0,0,W,196);
    x.fillStyle="#fff"; x.textAlign="center"; x.textBaseline="alphabetic";
    ajustar(x, t.banda, W-2*M, 104, 50); x.fillText(t.banda, W/2, 118);
    x.font=F(700,34); x.globalAlpha=.92; x.fillText(t.sub, W/2, 170); x.globalAlpha=1;

    // Foto
    const fy=228, fh=600, fw=W-2*M;
    x.save(); redondo(x,M,fy,fw,fh,28); x.clip();
    if(foto){ fotoEnMarco(x, foto, M, fy, fw, fh, enc); }
    else {
      x.fillStyle="#efe3cf"; x.fillRect(M,fy,fw,fh);
      x.fillStyle=CAFE; x.font=F(400,220); x.textAlign="center"; x.fillText(e==="gato"?"🐈":"🐕", W/2, fy+fh/2+70);
      x.font=F(700,34); x.fillStyle=GRIS; x.fillText("Sin foto", W/2, fy+fh-40);
    }
    x.restore();
    x.lineWidth=8; x.strokeStyle=t.color; redondo(x,M,fy,fw,fh,28); x.stroke();

    // Datos
    let y=fy+fh+74; x.textAlign="left"; x.fillStyle=CAFE;
    const nombre = r.nombre_perro ? r.nombre_perro.toUpperCase() : [TAMS[e][r.tamano], r.raza].filter(Boolean).join(" · ") || (e==="gato"?"Gato":"Perro");
    ajustar(x, nombre, W-2*M, 70, 40, 900); x.fillText(nombre, M, y); y+=54;
    const desc=[r.nombre_perro?TAMS[e][r.tamano]:"", r.nombre_perro?r.raza:"", r.color, {macho:"Macho",hembra:"Hembra"}[r.sexo]].filter(Boolean).join(" · ");
    x.font=F(600,36); x.fillStyle="#3b2a1a";
    if(desc) y=parrafo(x, desc, M, y, W-2*M, 46, 2);
    if(r.senas){ x.font=F(500,32); x.fillStyle=GRIS; y=parrafo(x, "Señas: "+r.senas, M, y, W-2*M, 42, 2); }
    x.font=F(700,34); x.fillStyle=CAFE; y=parrafo(x, `📍 ${r.zona||ciudad()}${r.fecha_evento?" · "+fechaTxt(r.fecha_evento):""}`, M, y+4, W-2*M, 44, 1);

    // Pie: contacto + QR
    const pieY=H-250, T=190;
    x.fillStyle="#fff"; redondo(x,M-16,pieY-20,W-2*M+32,236,26); x.fill();
    x.strokeStyle="#e7dccb"; x.lineWidth=3; x.stroke();
    qr(x, url, W-M-T, pieY+2, T);
    const izqW=W-2*M-T-40; let py=pieY+44; x.textAlign="left";
    const tel = telPublico(r);
    if(tel){
      x.font=F(700,28); x.fillStyle=GRIS; x.fillText(r.tipo==="perdido"?"Si lo ves, llama o escribe a:":"¿Es tuyo? Contacta a:", M+4, py); py+=62;
      x.fillStyle=t.color; ajustar(x, "📞 "+telBonito(r.contacto_telefono), izqW, 56, 34, 900); x.fillText("📞 "+telBonito(r.contacto_telefono), M+4, py); py+=40;
      if(r.contacto_nombre){ x.font=F(600,30); x.fillStyle=CAFE; x.fillText(r.contacto_nombre.slice(0,32), M+4, py); py+=36; }
    } else {
      x.font=F(800,38); x.fillStyle=CAFE;
      py=parrafo(x, reunido(r) ? "¡Gracias a todos por compartir!" : (r.tipo==="visto" ? "¿Es tuyo o lo has visto?" : "¿Lo reconoces?"), M+4, py, izqW, 46, 2);
      x.font=F(600,30); x.fillStyle=GRIS; py=parrafo(x, reunido(r)?"Cada vez que compartes, ayudas a otro a volver.":"Escanea el código para ver el mapa y avisarnos.", M+4, py+4, izqW, 38, 2);
    }
    // Marca
    const by=H-36;
    if(logo){ x.save(); x.beginPath(); x.arc(M+22, by-14, 24, 0, Math.PI*2); x.clip(); x.drawImage(logo, M-2, by-38, 48, 48); x.restore(); }
    x.font=F(800,30); x.fillStyle=CAFE; x.fillText("Sherlock Paws", M+(logo?56:0), by-4);
    x.font=F(600,24); x.fillStyle=GRIS; x.textAlign="right";
    x.fillText(new URL(url).host.replace(/^www\./,"")+" · ¡Comparte! 🐾", W-M, by-4);

    return await new Promise((res,rej)=>{ try{ c.toBlob(b=>b?res(b):rej(new Error("sin imagen")),"image/jpeg",0.9); }catch(err){ rej(err); } });
  }

  /* ---------- Cartel ADÓPTAME ---------- */
  const NARANJA="#e07a1f";
  function ligaAdop(id){ return new URL("adopta.html#a-"+id, location.href).href; }
  function quien(a){ const g=a.especie==="gato", h=a.sexo==="hembra"; return g?(h?"Gatita":"Gatito"):(h?"Perrita":"Perrito"); }
  function salud(a){ return [a.vacunado&&"vacunad"+(a.sexo==="hembra"?"a":"o"), a.esterilizado&&"esterilizad"+(a.sexo==="hembra"?"a":"o"), a.desparasitado&&"desparasitad"+(a.sexo==="hembra"?"a":"o")].filter(Boolean); }
  function convive(a){ const c=[a.convive_ninos==="si"&&"niños", a.convive_perros==="si"&&"perros", a.convive_gatos==="si"&&"gatos"].filter(Boolean);
    return c.length ? "Se lleva bien con "+(c.length>1?c.slice(0,-1).join(", ")+" y "+c[c.length-1]:c[0]) : ""; }
  function textoAdop(a, url){
    const L=[`🏡 ¡ADÓPTAME! Soy ${a.nombre}`];
    L.push(`🐾 ${[quien(a), a.edad, TAMS[a.especie==="gato"?"gato":"perro"][a.tamano]].filter(Boolean).join(" · ")}`);
    const sl=salud(a); if(sl.length) L.push(`💉 ${sl.join(", ")}`);
    const cv=convive(a); if(cv) L.push(`💛 ${cv}`);
    if(a.caracter) L.push(`✨ ${a.caracter}`);
    L.push(`\nConóceme y llena la solicitud aquí 👉 ${url}`);
    L.push(`\n#AdoptaNoCompres #SherlockPaws #Adopción${ciudad().normalize("NFD").replace(/[^A-Za-z]/g,"")}`);
    return L.join("\n");
  }
  async function dibujarAdop(a, fotoUrl, url, conFoto, enc){
    const W=1080, H=1350, c=document.createElement("canvas"); c.width=W; c.height=H;
    const x=c.getContext("2d"), M=56, e=a.especie==="gato"?"gato":"perro";
    const [foto, logo] = await Promise.all([conFoto?cargarImg(fotoUrl):null, cargarImg("logo.jpg")]);
    x.fillStyle=CREMA; x.fillRect(0,0,W,H);
    x.fillStyle=NARANJA; x.fillRect(0,0,W,196);
    x.fillStyle="#fff"; x.textAlign="center";
    ajustar(x, "¡ADÓPTAME!", W-2*M, 110, 50); x.fillText("¡ADÓPTAME!", W/2, 120);
    x.font=F(700,34); x.globalAlpha=.92; x.fillText(`BUSCO FAMILIA · ${ciudad().toUpperCase()}`, W/2, 172); x.globalAlpha=1;
    const fy=228, fh=600, fw=W-2*M;
    x.save(); redondo(x,M,fy,fw,fh,28); x.clip();
    if(foto){ fotoEnMarco(x, foto, M, fy, fw, fh, enc); }
    else { x.fillStyle="#efe3cf"; x.fillRect(M,fy,fw,fh); x.fillStyle=CAFE; x.font=F(400,220); x.textAlign="center"; x.fillText(e==="gato"?"🐈":"🐕", W/2, fy+fh/2+70); }
    x.restore(); x.lineWidth=8; x.strokeStyle=NARANJA; redondo(x,M,fy,fw,fh,28); x.stroke();
    let y=fy+fh+74; x.textAlign="left"; x.fillStyle=CAFE;
    const nom=String(a.nombre||"").toUpperCase(); ajustar(x, nom, W-2*M, 76, 40, 900); x.fillText(nom, M, y); y+=54;
    x.font=F(600,36); x.fillStyle="#3b2a1a"; y=parrafo(x, [quien(a), a.edad, TAMS[e][a.tamano]].filter(Boolean).join(" · "), M, y, W-2*M, 46, 1);
    const sl=salud(a), cv=convive(a);
    if(sl.length){ x.font=F(700,32); x.fillStyle="#2e8b57"; y=parrafo(x, "✓ "+sl.join("  ✓ "), M, y, W-2*M, 42, 1); }
    if(cv){ x.font=F(600,32); x.fillStyle=CAFE; y=parrafo(x, cv, M, y, W-2*M, 42, 1); }
    if(a.caracter && y<H-280){ x.font=F(500,30); x.fillStyle=GRIS; y=parrafo(x, a.caracter, M, y, W-2*M, 40, 1); }
    const pieY=H-250, T=190;
    x.fillStyle="#fff"; redondo(x,M-16,pieY-20,W-2*M+32,236,26); x.fill(); x.strokeStyle="#e7dccb"; x.lineWidth=3; x.stroke();
    qr(x, url, W-M-T, pieY+2, T);
    const izqW=W-2*M-T-40; let py=pieY+44;
    x.font=F(800,40); x.fillStyle=NARANJA; py=parrafo(x, "¿Me das un hogar?", M+4, py, izqW, 48, 1);
    x.font=F(600,30); x.fillStyle=GRIS; parrafo(x, "Escanea el código para conocerme y llenar la solicitud de adopción.", M+4, py+6, izqW, 38, 3);
    const by=H-36;
    if(logo){ x.save(); x.beginPath(); x.arc(M+22, by-14, 24, 0, Math.PI*2); x.clip(); x.drawImage(logo, M-2, by-38, 48, 48); x.restore(); }
    x.font=F(800,30); x.fillStyle=CAFE; x.fillText("Sherlock Paws", M+(logo?56:0), by-4);
    x.font=F(600,24); x.fillStyle=GRIS; x.textAlign="right"; x.fillText(new URL(url).host.replace(/^www\./,"")+" · ¡Comparte! 🐾", W-M, by-4);
    return await new Promise((res,rej)=>{ try{ c.toBlob(b=>b?res(b):rej(new Error("sin imagen")),"image/jpeg",0.9); }catch(err){ rej(err); } });
  }
  async function cartelAdop(a, fotoUrl, url, enc){
    try{ return await dibujarAdop(a, fotoUrl, url, true, enc); }
    catch(e){ console.warn("Cartel sin foto:", e); return await dibujarAdop(a, fotoUrl, url, false); }
  }

  // Si la foto no deja exportar (permisos del servidor), se hace sin foto
  async function cartel(r, fotoUrl, url, enc){
    try{ return await dibujar(r, fotoUrl, url, true, enc); }
    catch(e){ console.warn("Cartel sin foto:", e); return await dibujar(r, fotoUrl, url, false); }
  }

  /* ---------- Ventana para compartir ---------- */
  function copiarTxt(t){
    if(navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(t).then(()=>true,()=>viejo());
    return Promise.resolve(viejo());
    function viejo(){ const ta=document.createElement("textarea"); ta.value=t; document.body.appendChild(ta); ta.select(); let ok=false; try{ ok=document.execCommand("copy"); }catch(_){} ta.remove(); return ok; }
  }
  function aviso(m){ const t=document.getElementById("toast"); if(!t) return; t.textContent=m; t.classList.add("ver"); clearTimeout(aviso._t); aviso._t=setTimeout(()=>t.classList.remove("ver"),3600); }

  async function abrir(r, fotoUrl){
    const url=liga(r.id);
    return ventana({url, txt:texto(r,url), nombre:r.nombre_perro||r.tipo||"reporte", fotoUrl, generar:(enc)=>cartel(r, fotoUrl, url, enc),
      ayuda:"Comparte la imagen en Facebook, Instagram o tu estado de WhatsApp y pega el texto en la descripción. El QR lleva a la ficha con mapa."});
  }
  async function abrirAdopcion(a, fotoUrl){
    const url=ligaAdop(a.id);
    return ventana({url, txt:textoAdop(a,url), nombre:"adoptame-"+(a.nombre||"peludito"), fotoUrl, generar:(enc)=>cartelAdop(a, fotoUrl, url, enc),
      ayuda:"Comparte la imagen en Facebook, Instagram o tu estado de WhatsApp y pega el texto en la descripción. El QR lleva a su ficha para llenar la solicitud."});
  }
  async function ventana(o){
    const url=o.url, txt=o.txt;
    const d=document.createElement("div"); d.className="modal"; d.id="modalCompartir";
    d.innerHTML=`<div class="modal-caja compartir"><h3>📤 Compartir</h3>
      <div class="cartel-prev"><p class="ayuda">Creando el cartel…</p></div>
      <div class="editor-foto" style="display:none"></div>
      <div class="acciones" id="accCompartir" style="display:none">
        <button class="btn" data-c="ajustar" style="display:none">✂️ Ajustar foto</button>
        <button class="btn primario" data-c="share">📤 Compartir imagen</button>
        <button class="btn" data-c="bajar">⬇️ Descargar imagen</button>
        <button class="btn" data-c="texto">📋 Copiar texto</button>
        <button class="btn" data-c="liga">🔗 Copiar liga</button>
      </div>
      <p class="ayuda">${o.ayuda}</p>
      <div class="acciones"><button class="btn borde chico" data-c="cerrar">Cerrar</button></div></div>`;
    document.body.appendChild(d);
    const prev=d.querySelector(".cartel-prev"), ed=d.querySelector(".editor-foto"), acc=d.querySelector("#accCompartir");
    const cerrar=()=>{ if(d._url) URL.revokeObjectURL(d._url); d.remove(); };
    d.addEventListener("click", ev=>{ if(ev.target===d) cerrar(); });
    d.querySelector("[data-c=cerrar]").onclick=cerrar;
    let archivo=null;
    const nombreArch=`sherlock-paws-${String(o.nombre).toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g,"-")}.jpg`;

    // Encuadre inicial: si la foto es vertical, se muestra completa para que no salga cortada
    const foto = o.fotoUrl ? await cargarImg(o.fotoUrl) : null;
    let enc = {modo:"cubrir", zoom:1, ox:0.5, oy:0.35};
    if(foto && foto.height > foto.width*1.15) enc.modo="completa";

    async function hacer(){
      try{
        const blob=await o.generar(enc);
        archivo=new File([blob], nombreArch, {type:"image/jpeg"});
        if(d._url) URL.revokeObjectURL(d._url);
        d._url=URL.createObjectURL(blob);
        prev.innerHTML=`<img src="${d._url}" alt="Cartel para compartir">`;
        acc.style.display="";
        acc.querySelector("[data-c=ajustar]").style.display = foto ? "" : "none";
        const puede = !!(navigator.canShare && navigator.canShare({files:[archivo]}));
        acc.querySelector("[data-c=share]").style.display = puede ? "" : "none";
        acc.querySelector("[data-c=bajar]").style.display = "";
      }catch(err){ prev.innerHTML=`<p class="ayuda">No se pudo crear la imagen (${String(err.message||err)}). Puedes copiar el texto.</p>`; acc.style.display=""; acc.querySelector("[data-c=share]").style.display="none"; acc.querySelector("[data-c=bajar]").style.display="none"; }
    }

    function editor(){
      const tmp=Object.assign({}, enc);
      prev.style.display="none"; acc.style.display="none"; ed.style.display="";
      ed.innerHTML=`<p class="ayuda"><b>Acomoda la foto:</b> arrástrala con el dedo y usa el zoom, o muéstrala completa sin recortar.</p>
        <div class="marco-foto"><canvas width="490" height="300"></canvas></div>
        <div class="seg"><button type="button" data-m="cubrir">🔍 Llenar el espacio</button><button type="button" data-m="completa">🖼️ Foto completa</button></div>
        <label class="zoom">Zoom <input type="range" min="1" max="3" step="0.01"></label>
        <div class="acciones"><button class="btn primario" data-e="listo">✅ Listo</button><button class="btn borde chico" data-e="reset">Restablecer</button></div>`;
      const cv=ed.querySelector("canvas"), cx=cv.getContext("2d"), rng=ed.querySelector("input[type=range]");
      const dib=()=>{
        cx.fillStyle="#efe3cf"; cx.fillRect(0,0,cv.width,cv.height);
        fotoEnMarco(cx, foto, 0, 0, cv.width, cv.height, tmp);
        ed.querySelectorAll("[data-m]").forEach(b=>{ const on=b.dataset.m===tmp.modo; b.classList.toggle("on",on); b.classList.toggle("esp",on); });
        rng.value=tmp.zoom; rng.disabled=tmp.modo==="completa";
        cv.style.cursor = tmp.modo==="cubrir" ? "grab" : "default";
      };
      dib();
      ed.querySelectorAll("[data-m]").forEach(b=>b.onclick=()=>{ tmp.modo=b.dataset.m; dib(); });
      rng.oninput=()=>{ tmp.zoom=+rng.value; dib(); };
      let arr=null;
      cv.onpointerdown=e=>{ if(tmp.modo!=="cubrir") return; arr={x:e.clientX, y:e.clientY, ox:tmp.ox, oy:tmp.oy}; try{ cv.setPointerCapture(e.pointerId); }catch(_){} };
      cv.onpointermove=e=>{
        if(!arr) return;
        const r=cv.getBoundingClientRect(), f=cv.width/r.width;
        const k=Math.max(cv.width/foto.width, cv.height/foto.height)*tmp.zoom;
        const sx=foto.width*k-cv.width, sy=foto.height*k-cv.height;
        if(sx>0) tmp.ox=Math.min(1, Math.max(0, arr.ox-(e.clientX-arr.x)*f/sx));
        if(sy>0) tmp.oy=Math.min(1, Math.max(0, arr.oy-(e.clientY-arr.y)*f/sy));
        dib();
      };
      cv.onpointerup=cv.onpointercancel=()=>{ arr=null; };
      ed.querySelector("[data-e=reset]").onclick=()=>{ Object.assign(tmp, {modo:"cubrir", zoom:1, ox:0.5, oy:0.35}); dib(); };
      ed.querySelector("[data-e=listo]").onclick=async()=>{
        enc=tmp; ed.style.display="none"; prev.style.display=""; prev.innerHTML=`<p class="ayuda">Creando el cartel…</p>`;
        await hacer();
      };
    }

    await hacer();
    acc.querySelector("[data-c=ajustar]").onclick=()=>editor();
    acc.querySelector("[data-c=share]").onclick=async()=>{
      copiarTxt(txt);
      try{ await navigator.share({files:[archivo], text:txt, title:"Sherlock Paws"}); }
      catch(e){ if(e && e.name!=="AbortError") aviso("No se pudo compartir; descarga la imagen."); }
    };
    acc.querySelector("[data-c=bajar]").onclick=()=>{ const a=document.createElement("a"); a.href=d._url; a.download=nombreArch; document.body.appendChild(a); a.click(); a.remove(); };
    acc.querySelector("[data-c=texto]").onclick=async()=>aviso(await copiarTxt(txt)?"Texto copiado: pégalo en tu publicación":"No se pudo copiar");
    acc.querySelector("[data-c=liga]").onclick=async()=>aviso(await copiarTxt(url)?"Liga copiada":"No se pudo copiar");
  }

  window.SP_Compartir = { liga, texto, cartel, abrir, telBonito, abrirAdopcion, textoAdop, cartelAdop, ligaAdop };
})();
