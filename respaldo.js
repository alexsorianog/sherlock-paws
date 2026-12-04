"use strict";
/* =====================================================================
   Sherlock Paws · respaldo.js
   Arma un .zip con tablas en CSV (se abren en Excel, con acentos bien).
   Sin librerías: CSV + ZIP sin compresión, hechos aquí mismo.
   ===================================================================== */
(function(){
  // ---------- CSV ----------
  function celda(v){
    if(v===null || v===undefined) return "";
    if(Array.isArray(v)) v = v.map(x => typeof x==="object" ? JSON.stringify(x) : String(x)).join("; ");
    else if(typeof v==="object") v = JSON.stringify(v);
    else v = String(v);
    return /[",\r\n;]/.test(v) ? `"${v.replace(/"/g,'""')}"` : v;
  }
  // primeras = columnas que van al inicio (las demás se agregan en orden de aparición)
  function csv(filas, primeras, quitar){
    quitar = new Set(quitar||[]);
    const cols=[]; const ya=new Set();
    (primeras||[]).forEach(c=>{ if(!quitar.has(c) && filas.some(f=>c in f)){ cols.push(c); ya.add(c); } });
    filas.forEach(f=>Object.keys(f).forEach(c=>{ if(!ya.has(c) && !quitar.has(c)){ cols.push(c); ya.add(c); } }));
    const lineas=[cols.map(celda).join(",")];
    filas.forEach(f=>lineas.push(cols.map(c=>celda(f[c])).join(",")));
    return "﻿"+lineas.join("\r\n")+"\r\n";   // BOM: Excel reconoce UTF-8
  }

  // ---------- ZIP (método "store", sin compresión) ----------
  const TABLA=(()=>{ const t=new Uint32Array(256); for(let n=0;n<256;n++){ let c=n; for(let k=0;k<8;k++) c = c&1 ? 0xEDB88320^(c>>>1) : c>>>1; t[n]=c>>>0; } return t; })();
  function crc32(b){ let c=0xFFFFFFFF; for(let i=0;i<b.length;i++) c=TABLA[(c^b[i])&0xFF]^(c>>>8); return (c^0xFFFFFFFF)>>>0; }
  function fechaDos(d){
    const t=((d.getHours()<<11)|(d.getMinutes()<<5)|(d.getSeconds()>>1))&0xFFFF;
    const f=(((d.getFullYear()-1980)<<9)|((d.getMonth()+1)<<5)|d.getDate())&0xFFFF;
    return [t,f];
  }
  // archivos: [{nombre, texto}]
  function zip(archivos){
    const enc=new TextEncoder(), partes=[], central=[]; let off=0;
    const [hora,dia]=fechaDos(new Date());
    archivos.forEach(a=>{
      const nom=enc.encode(a.nombre), dat=enc.encode(a.texto), crc=crc32(dat);
      const h=new DataView(new ArrayBuffer(30));
      h.setUint32(0,0x04034b50,true); h.setUint16(4,20,true); h.setUint16(6,0x0800,true); h.setUint16(8,0,true);
      h.setUint16(10,hora,true); h.setUint16(12,dia,true); h.setUint32(14,crc,true);
      h.setUint32(18,dat.length,true); h.setUint32(22,dat.length,true); h.setUint16(26,nom.length,true); h.setUint16(28,0,true);
      partes.push(new Uint8Array(h.buffer), nom, dat);
      const c=new DataView(new ArrayBuffer(46));
      c.setUint32(0,0x02014b50,true); c.setUint16(4,20,true); c.setUint16(6,20,true); c.setUint16(8,0x0800,true); c.setUint16(10,0,true);
      c.setUint16(12,hora,true); c.setUint16(14,dia,true); c.setUint32(16,crc,true);
      c.setUint32(20,dat.length,true); c.setUint32(24,dat.length,true); c.setUint16(28,nom.length,true);
      c.setUint16(30,0,true); c.setUint16(32,0,true); c.setUint16(34,0,true); c.setUint16(36,0,true); c.setUint32(38,0,true); c.setUint32(42,off,true);
      central.push(new Uint8Array(c.buffer), nom);
      off += 30+nom.length+dat.length;
    });
    const tamC=central.reduce((s,p)=>s+p.length,0);
    const fin=new DataView(new ArrayBuffer(22));
    fin.setUint32(0,0x06054b50,true); fin.setUint16(8,archivos.length,true); fin.setUint16(10,archivos.length,true);
    fin.setUint32(12,tamC,true); fin.setUint32(16,off,true);
    return new Blob([...partes, ...central, new Uint8Array(fin.buffer)], {type:"application/zip"});
  }
  function descargar(blob, nombre){
    const u=URL.createObjectURL(blob), a=document.createElement("a");
    a.href=u; a.download=nombre; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(()=>URL.revokeObjectURL(u), 60000);
  }
  window.SP_Respaldo = { csv, zip, descargar, crc32 };
})();
