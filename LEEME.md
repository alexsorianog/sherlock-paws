# Sherlock Paws · Guía paso a paso (costo total: $0)

Tiempo aproximado: **1 a 1.5 horas** la primera vez. No necesitas saber programar: solo copiar, pegar y dar clic.

## Qué hay en esta carpeta

| Archivo | Para qué sirve |
|---|---|
| `index.html` | App de **voluntarios** (con usuario y contraseña) |
| `reportar.html` | **Formulario público**: cualquiera reporta, ustedes aprueban |
| `app.js`, `estilos.css` | El código de la app (no hay que tocarlo) |
| `config.js` | **El único archivo que editas** (claves y ajustes) |
| `supabase_setup.sql` | Crea la base de datos y la seguridad |
| `supabase/functions/sp-alertas/index.ts` | Alertas automáticas a Telegram |
| `PROTOCOLO_VOLUNTARIOS.md` | Reglas para el equipo |
| `logo.jpg`, `icono-192.png`, `manifest.json` | Logo e ícono |

**Para probar ya (opcional):** abre `index.html` con doble clic y toca "Cargar ejemplos de prueba". Así funciona en modo demo, guardando solo en tu navegador.

---

## PARTE 1 · Base de datos (Supabase) — 15 min

Sherlock Paws puede vivir **dentro de un proyecto de Supabase que ya tengas**, sin estorbar a tu otra app:
todo lo suyo lleva el prefijo `sp_`, las fotos van en su propio bucket `sp-fotos`, y **solo los correos
que pongas en la lista de voluntarios** pueden ver los datos, aunque el proyecto tenga otros usuarios.
(Si prefieres un proyecto aparte, pausa uno que no uses y crea uno nuevo; los pasos son los mismos.)

**1. Elegir el proyecto**
Entra a <https://supabase.com/dashboard> y abre el proyecto que menos uses.

**2. Crear las tablas**
1. Menú izquierdo → **SQL Editor** → **New query**.
2. Pega TODO `supabase_setup.sql` → **Run** → debe decir *Success*.
   No toca ninguna tabla de tu otra app.

**3. Copiar tus claves**
1. Botón **Connect** (arriba) o **Project Settings → API Keys**.
2. Copia la **Project URL** y la **Publishable key** (en proyectos antiguos se llama *anon public*).
3. Abre `config.js` con el Bloc de notas y pégalas:
   ```js
   SUPABASE_URL: "https://abcdxyz.supabase.co",
   SUPABASE_ANON_KEY: "sb_publishable_…",
   ```
   ⚠️ **Nunca** pongas la *secret key* / *service_role*.

**4. Usuarios y acceso**
1. **Authentication → Users → Add user → Create new user**: correo + contraseña, marca **Auto Confirm User**.
   Hazlo para ti y los 5 voluntarios. (Si alguien ya es usuario de tu otra app, no hay que crearlo otra vez.)
2. **No cambies** "Allow new users to sign up": eso es de tu otra app. Aunque alguien se registre allá,
   no podrá ver nada de Sherlock Paws si no está en la lista.
3. Da acceso en **SQL Editor** (cambia los correos):
   ```sql
   insert into public.sp_admins (user_id)
   select id from auth.users where email = 'tu-correo@ejemplo.com'
   on conflict do nothing;

   insert into public.sp_voluntarios (user_id)
   select id from auth.users where email in (
     'voluntario1@correo.com',
     'voluntario2@correo.com'
   ) on conflict do nothing;
   ```
   Para quitar a alguien: `delete from public.sp_voluntarios where user_id = (select id from auth.users where email = 'correo@ejemplo.com');`

> Si alguien que no está en la lista intenta entrar, la app le dice "Tu cuenta no está autorizada" y lo saca.

---

## PARTE 2 · Publicar la app gratis (GitHub Pages) — 10 min

1. Crea cuenta en <https://github.com> → **New repository** → nombre `sherlock-paws` → **Public** → *Create repository*.
2. **uploading an existing file** → arrastra **todo el contenido** de esta carpeta (incluida la carpeta `supabase`) → **Commit changes**.
3. **Settings → Pages** → *Deploy from a branch* → `main` / `(root)` → **Save**.
4. En 1–2 minutos quedan tus dos ligas:
   - Voluntarios: `https://TU-USUARIO.github.io/sherlock-paws/`
   - Público: `https://TU-USUARIO.github.io/sherlock-paws/reportar.html`
5. Entra con tu usuario y crea un reporte de prueba.

Para actualizar algo después (ej. `config.js`): en GitHub abre el archivo → ✏️ → pega → *Commit*.

---

## PARTE 3 · Alertas por Telegram — 20 min

**1. Crear el bot**
1. En Telegram busca **@BotFather** → escribe `/newbot`.
2. Nombre: `Sherlock Paws Qro`. Usuario: algo que termine en `bot` (ej. `SherlockPawsQroBot`).
3. Copia el **token** que te da (ej. `7012345678:AAH…`). Es secreto.

**2. Crear el grupo**
1. Crea un grupo "Sherlock Paws · Voluntarios" y agrega a los voluntarios y al bot.
2. Hazlo **administrador** del grupo (así puede leer y escribir).
3. Escribe en el grupo: `/start@SherlockPawsQroBot` (con el nombre de tu bot).
4. En el navegador abre (cambiando TOKEN): `https://api.telegram.org/botTOKEN/getUpdates`
5. Busca `"chat":{"id":-100…` y copia ese número **con el signo menos**. Ese es el **chat id**.

**3. Subir la función de alertas a Supabase**
1. En Supabase → **Edge Functions** → **Deploy a new function** → **Via Editor**.
2. Nombre: `sp-alertas` (exactamente así).
3. Borra el ejemplo, pega TODO `supabase/functions/sp-alertas/index.ts` → **Deploy**.
4. Abre la función → **Details / Settings** → **apaga** *Verify JWT* / *Enforce JWT verification* → **Save**. La función valida por su cuenta y evita mensajes repetidos.
5. **Edge Functions → Secrets** → **Add new secret**, uno por uno:

   | Nombre | Valor |
   |---|---|
   | `SP_TELEGRAM_BOT_TOKEN` | el token de BotFather |
   | `SP_TELEGRAM_CHAT_ID` | el número -100… |
   | `SP_APP_URL` | `https://TU-USUARIO.github.io/sherlock-paws/` |

   (Llevan `SP_` para no chocar con secretos de tu otra app.)

6. Prueba: crea un reporte en la app → debe llegar un mensaje al grupo con foto y liga.

**Cuándo avisa el bot:**
- 🆕 Cada reporte nuevo, con sus coincidencias de 50 % o más.
- 📥 Cada reporte del público por revisar, con liga directa para aprobar.
- 🤲 Cuando un "visto" se cambia a "en resguardo".

---

## PARTE 4 · Arranque con el equipo — 15 min

1. Pásale a cada voluntario por WhatsApp: liga, correo, contraseña y `PROTOCOLO_VOLUNTARIOS.md`.
2. En el celular: abrir la liga → menú del navegador → **Agregar a pantalla de inicio**.
3. Primera semana: que cada voluntario suba 5–10 casos reales de los grupos de Facebook de Querétaro.
4. Cuando estén cómodos, publica la liga de `reportar.html` en los grupos.

---

## Cómo funciona por dentro

- **Especies:** perro y gato. Solo se comparan entre la misma especie. Rango sugerido para perro: 1, 1.5, 2.5 y 4 km. Para gato: 0.3, 0.5, 0.8 y 1 km, porque suelen esconderse cerca.
- **Tipos:** 🐕 perdido · 👀 visto · 🤲 en resguardo.
- **Rango:** crece 10 % por día hasta 3×, salvo los "en resguardo" (el animal ya no se mueve).
- **Coincidencia:** perdido con visto o resguardo, rangos que se tocan, tamaño igual o vecino, fechas compatibles.
- **Afinidad:** cercanía, tamaño, palabras en común (color, raza, señas) y, si hay fotos, **parecido de fotos con IA**. Las de "en resguardo" salen primero.
- **IA de fotos:** gratis, corre en el celular o computadora del voluntario con el modelo MobileNet. La primera vez descarga ~14 MB y luego queda guardada. Es una ayuda, no una prueba: siempre confirmar con la familia.
- **Duplicados:** al guardar, avisa si ya hay un reporte parecido a menos de 1.5 km.
- **Formulario público:** no puede ver nada, solo enviar. Sus reportes quedan en 📥 Revisar hasta que un voluntario los apruebe. Tiene trampa anti-bots y límite de 5 envíos por hora por celular.

## Límites gratuitos y qué hacer

| Límite | Para ustedes | Si se llega |
|---|---|---|
| Fotos 1 GB (compartido con tu otra app) | ~4,000–6,000 fotos | Supabase Pro 25 USD/mes, o borrar fotos de casos cerrados |
| Base de datos 500 MB (compartida) | Cientos de miles de reportes | — |
| Pausa tras 7 días sin uso | Con uso diario de cualquiera de las dos apps no pasa | Panel de Supabase → *Restore project* (no se pierde nada) |
| Telegram | Ilimitado y gratis | — |

## Si algo falla

- **"Correo o contraseña incorrectos":** revisa que el usuario se creó con *Auto Confirm User*.
- **"Tu cuenta no está autorizada":** falta agregar su correo a `sp_voluntarios` (Parte 1, paso 4).
- **El mapa no carga:** revisa la conexión; la app necesita internet.
- **No llegan alertas:** en Supabase → Edge Functions → sp-alertas → **Logs**. Lo normal es un token o chat id mal copiado, o que el JWT siga activado.
- **Error al guardar en la versión pública:** revisa que corriste el `supabase_setup.sql` más reciente.
- **Desactivar el formulario público de emergencia (spam):** en SQL Editor ejecuta
  `drop policy "sp_reportes_publico" on public.sp_reportes;` (para reactivarlo, vuelve a correr el SQL completo).

---

## PARTE 5 · Adopciones

**Qué incluye**
- **Catálogo** en la app (pestaña 🏡 Adopción): administradores y voluntarios publican animales con fotos, salud, carácter y convivencia.
- **Página pública `adopta.html`**: muestra los animales *Disponibles* y *En proceso*. Cada uno tiene liga propia (`adopta.html#a-…`) para compartir.
- **Solicitud en línea** en 8 pasos, basada en el formato de adopción: datos, hogar, mascotas, familia, cuidados, compromisos, **INE y comprobante de domicilio** (obligatorios) y aceptación de condiciones con firma.
- **Evaluación automática** (🟢 buen candidato · 🟡 revisar con llamada · 🔴 no apto) con la lista de motivos. La decisión final siempre es de una persona.
- **Revisores**: los administradores ven todas las solicitudes y pueden nombrar voluntarios revisores desde *Adopción → 👥 Revisores*.
- **Aviso por Telegram** de cada solicitud nueva, sin datos personales.

**Instalación**
1. SQL Editor → pega todo `supabase_adopcion.sql` → **Run**.
2. Edge Functions → **sp-alertas** → Code → pega `supabase/functions/sp-alertas/index.ts` → **Deploy**.
3. Sube a GitHub: `adopta.html`, `adopta.js`, `adopcion-form.js`, `app.js`, `estilos.css`, `index.html`, `reportar.html`.

**Privacidad**
- Los documentos (INE y comprobante) van a un espacio **privado** (`sp-documentos`). Solo administradores y revisores los abren, con ligas que caducan en 10 minutos.
- El público solo puede **enviar** solicitudes; no puede leer ninguna.
- Los voluntarios que no son revisores no ven solicitudes ni documentos.

## PARTE 6 · Equipo, "Quiero ayudar" y carteles para compartir (dic 2026)

**Archivos nuevos:** `supabase_equipo.sql`, `compartir.js`, `qr.js`, `ver.html`, `ver.js`, `ayudar.html`, `ayudar.js`.

1. **Supabase → SQL Editor:** pega `supabase_equipo.sql` y dale Run. Abajo deben salir 5 ✅.
2. **Supabase → Edge Functions → sp-alertas → Code:** reemplaza todo con el nuevo `index.ts` y dale Deploy.
3. **GitHub:** sube todos los archivos de la carpeta (reemplazando los anteriores).

**Voluntarios en prueba.** En la pestaña **👥 Equipo** (solo administradores):
- Para agregar a alguien: crea su cuenta en Supabase → Authentication → Add user (Auto Confirm) y luego escribe su correo en el panel. Ya no hace falta el SQL Editor.
- Si dejas palomeado *periodo de prueba*, sus reportes quedan en 📥 Revisar hasta que otro voluntario o un administrador los apruebe, y no puede cambiar reportes de otros ni registrar animales en adopción.
- Cuando veas que sube bien sus reportes, toca **✅ Ya es de confianza**.
- **💬 Copiar bienvenida** copia el mensaje de WhatsApp con la liga y su correo.
- Los voluntarios que ya tenías siguen igual (de confianza).

**"¿Cómo quieres ayudar?"** (`ayudar.html`): formulario público para quien quiera ayudar sin subir reportes (búsquedas, difusión, hogar temporal, transporte, fotos, donativos, eventos). Llega una alerta al grupo de Telegram sin datos personales, y los datos solo los ven los administradores en 👥 Equipo → 🙋 Quieren ayudar.

**📤 Compartir cartel.** En cada reporte aprobado se genera una imagen 1080×1350 (Instagram/Facebook/estados) con foto, datos, teléfono (solo perdidos y en resguardo) y un QR a su ficha pública `ver.html#…`. La ficha pública solo muestra reportes aprobados, con la ubicación aproximada (~100 m). A los reportes del público enviados antes de este cambio no se les publica el teléfono.

## PARTE 7 · Dominio propio

1. Compra el dominio (por ejemplo, en Cloudflare: Dashboard → Domain Registration → Register Domains).
2. En el DNS del dominio:
   - 4 registros **A** con nombre `@` → `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`
   - 1 registro **CNAME** con nombre `www` → `alexsorianog.github.io`
   - En Cloudflare, deja la nube en **gris (DNS only)**.
3. GitHub → repo `sherlock-paws` → Settings → Pages → **Custom domain** → escribe el dominio → Save. Cuando salga "DNS check successful", activa **Enforce HTTPS** (puede tardar hasta 24 h en aparecer).
   - GitHub crea un archivo `CNAME` en el repo: **no lo borres** al subir archivos.
4. Supabase → Edge Functions → Secrets → `SP_APP_URL` = `https://tu-dominio/`
5. Supabase → Authentication → URL Configuration → **Site URL** = `https://tu-dominio`

La liga vieja (`alexsorianog.github.io/sherlock-paws/`) redirige sola al dominio nuevo. Cada voluntario solo tendrá que volver a iniciar sesión una vez.

## PARTE 8 · Mantenimiento (solo administradores)

**Instalación:**
1. Supabase → SQL Editor: corre `supabase_mantenimiento.sql`. Deben salir 2 ✅.
2. GitHub: sube `app.js`, `estilos.css`, `respaldo.js`, `index.html`, `reportar.html`, `adopta.html`, `ver.html` y `ayudar.html`.

**Uso** (👥 Equipo → 🧹 Mantenimiento):
- 📦 **Espacio**: cuánto se ha usado de 1 GB. Es compartido con Tiny Desk. La barra se pone amarilla al 70 % y roja al 90 %.
- 💾 **Respaldo**: descarga un .zip con tablas para Excel (reportes, adopción, quienes quieren ayudar y voluntarios). No incluye fotos ni INE. Trae datos personales, así que hay que guardarlo en un lugar seguro. Si pasan más de 30 días sin respaldo, a los administradores les sale un aviso al abrir la app.
- 🧹 **Reportes viejos**: los activos con más de 60 días sin cambios, para marcarlos como "ya en casa" o cerrarlos en un clic.

Con esto ya no hace falta revisar *Usage* ni exportar tablas a mano en Supabase.

**Nota sobre Cloudflare:** el dominio pasa por Cloudflare (nube naranja, SSL en modo **Full**) porque Telcel no llegaba directo a GitHub. Si después de subir cambios no se ven, ve a Cloudflare → Caching → Configuration → **Purge Everything**.

## PARTE 9 · Aviso de privacidad y borrado automático de documentos

**Instalación:**
1. Supabase → SQL Editor: corre `supabase_privacidad.sql`. Deben salir 2 ✅.
2. GitHub: sube los archivos del zip, incluidos los nuevos `privacidad.html` y `aviso-datos.js`.
3. Cloudflare → Caching → Configuration → **Purge Everything**.
4. En GitHub, abre `aviso-datos.js` → ✏️ → llena `responsable`, `domicilio` y `correo` → **Commit changes**. Mientras estén vacíos, el aviso muestra "[pendiente]".

**Qué hace:**
- `sherlockpaws.org/privacidad.html`: aviso de privacidad integral, conforme a la LFPDPPP de 2025. Hay ligas desde el inicio de sesión, el formulario de reportes, "¿Cómo quieres ayudar?", la página de adopción y las fichas públicas.
- Solicitud de adopción: un resumen del aviso al inicio y, al final, una casilla obligatoria de **consentimiento expreso** para los datos sensibles (alergias en casa) y patrimoniales (recursos y vivienda). La firma es el nombre escrito.
- **Borrado automático** de INE y comprobantes: 30 días después de que una solicitud se rechaza o cancela, y 6 meses después de aprobarla o de que deje de tener movimiento. Lo hace la app una vez al día, cuando entra un administrador. Se ve en 👥 Equipo → 🧹 Mantenimiento. Si se cambian los plazos, hay que cambiarlos también en `supabase_privacidad.sql` y en `privacidad.html`.

⚖️ El aviso es un borrador. Conviene que lo revise alguien con conocimiento legal.

## PARTE 10 · Páginas públicas, canal de alertas y recordatorios

**Páginas nuevas (todas sin teléfonos ni datos de contacto):**
- `buscar.html`: mapa público para dueños. Filtros por especie, tipo y tamaño; ordenar por cercanía (tocando el mapa o con "Usar mi ubicación"); **buscar con una foto**, que se analiza solo en el celular de quien busca y no se guarda.
- `casa.html`: "Ya están en casa", con reencuentros, adopciones y un contador de impacto.
- `guia.html`: qué hacer en las primeras 24 horas cuando se pierde un perro o un gato.
- `apoya.html`: donativos y otras formas de ayudar. Se configura en `sitio-datos.js`.
- La pantalla de inicio de sesión ahora tiene accesos para el público.

**Instalación:**
1. Supabase → SQL Editor: corre `supabase_publico.sql` (3 ✅) y luego `supabase_recordatorios.sql` (1 fila "sp-recordatorios"). Si el segundo marca error de pg_cron o pg_net: Database → Extensions → activa **pg_cron** y **pg_net**, y vuelve a correrlo.
2. Supabase → Edge Functions → sp-alertas → Code: pega el nuevo `index.ts` → Deploy.
3. GitHub: sube los archivos del zip. **No reemplaces `aviso-datos.js`**: no viene en el zip porque tiene tus datos.
4. Cloudflare → Purge Everything.

**Canal público de Telegram (opcional):**
1. Telegram → Nuevo canal → público, con un nombre de usuario (p. ej. `SherlockPawsQro`).
2. Agrega al bot como **administrador** con permiso de publicar mensajes.
3. Supabase → Edge Functions → Secrets → `SP_TELEGRAM_CANAL` = `@SherlockPawsQro`
4. En GitHub, `sitio-datos.js` → `canal_telegram: "https://t.me/SherlockPawsQro"`

Desde entonces, cada reporte aprobado se publica también en el canal, con su foto, zona y liga a la ficha (sin teléfonos).

**Recordatorios:** todos los días a las 10:00 a.m., el grupo de voluntarios recibe la lista de reportes activos con 2 o más semanas sin cambios, incluido quién los subió. Cada reporte se recuerda a lo mucho una vez cada 14 días.

## PARTE 11 · Muro de agradecimiento, negocios aliados, cartel ADÓPTAME y liga privada del dueño

**Instalación:**
1. Supabase → SQL Editor: corre `supabase_comunidad.sql`. Deben salir 3 ✅.
2. GitHub: sube los archivos del zip. Incluye los nuevos `mi-reporte.html` y `mi-reporte.js`. **No** trae `aviso-datos.js` ni `sitio-datos.js`, para no borrar lo que ya llenaste.
3. Cloudflare → Purge Everything.

**💛 Muro de agradecimiento** (👥 Equipo → 💛 Gracias, solo administradores):
- Registra cada donativo: nombre, tipo, qué donó (privado), fecha y notas.
- Solo aparece en `apoya.html` si se marca **"Aceptó aparecer en el muro"**. Se puede mostrar como **Anónimo**, y nunca se publican montos.

**🤝 Negocios aliados** (misma pestaña): nombre, tipo, cómo ayudan, zona, página, WhatsApp y logo. Se muestran en `apoya.html` si están marcados como visibles.

**🏡 Cartel ADÓPTAME:** en la app (Adopción → abrir un animal → 📤 Compartir cartel ADÓPTAME) y en la página pública de cada animal. Imagen lista para redes con foto, datos, salud, convivencia y un QR a su solicitud.

**🔑 Liga privada del dueño:** quien reporta desde el formulario público recibe una liga `mi-reporte.html#…` para marcar que ya apareció (pasa a "Ya están en casa"), cerrar el reporte, quitar o mostrar su teléfono, actualizar sus datos o borrarlo. La base de datos solo guarda una huella cifrada de la clave, así que ni los voluntarios pueden usarla. `mi-reporte.html` sin liga muestra los reportes enviados desde ese celular.

**✂️ Ajustar la foto del cartel** (reportes y ADÓPTAME): en la ventana de compartir, el botón **✂️ Ajustar foto** permite arrastrar la foto, hacer zoom o mostrarla **completa** sin recortar. Las fotos verticales arrancan en "completa" para que no salgan cortadas.

### Fotos completas (v21)
En el catálogo de adopción, la ficha de cada animal, "Ya están en casa", la ficha pública (ver.html), la liga privada del dueño y el detalle de reportes en la app, las fotos ya **no se recortan**: se muestran completas sobre un fondo difuminado de la misma foto (archivo `marco.js`). Las miniaturas pequeñas siguen recortadas en cuadrito, pero centradas un poco hacia arriba para que se vea la cara.

### Ahorro de datos (v22)
- La app de voluntarios ya no vuelve a bajar **todos** los reportes cada minuto: al abrirla baja todo una vez y después solo lo que cambió (cada 3 min, y al instante cuando alguien guarda algo). Cada 30 min hace una carga completa para mantenerse al día.
- Las fotos nuevas se guardan también en versión **miniatura** (~10 KB, carpeta `t/` del bucket) para las listas, en vez de bajar la foto completa (~150 KB).
- **Instalación:** corre `supabase_datos.sql` en Supabase (3 ✅), sube los archivos a GitHub y haz Purge Everything. Luego, con WiFi: 👥 Equipo → 🧹 Mantenimiento → **🖼️ Crear miniaturas de fotos anteriores** (una sola vez).

### Ligas para compartir y "Volver a la app" (v23)
- Nueva pestaña **🔗 Ligas** (todos los voluntarios): cada página pública con **👁️ Ver** (cómo la ve alguien sin cuenta), **📋 Copiar**, **💬 WhatsApp** y **📋 Copiar todas en un mensaje**. El canal de Telegram aparece si está en `sitio-datos.js`.
- En las páginas públicas, si el celular tiene sesión de voluntario, arriba sale **← Volver a la app** (archivo `volver.js`). No hay que volver a iniciar sesión. El público no ve ese botón.
- Si las pestañas no caben en el celular, se deslizan de lado.
