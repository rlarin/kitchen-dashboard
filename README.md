# Dashboard de cocina (P20 Lite)

Pantalla para la cocina con hora, fecha, clima de Heerlen, lluvia de las próximas 2 horas, pronóstico de la semana, noticias de Cuba, porcentaje de batería y accesos a YouTube y Claude. Tiene dos temas (oscuro y cielo, o automático según el sol) y un standby con fotos familiares de iCloud, fotos panorámicas de Bing o cuadros de museos que aparece a los 2 minutos sin uso o al tocar el botón de standby. De 23:00 a 07:00 el standby es un reloj tenue de noche.

## Archivos

| Archivo | Para qué |
|---|---|
| `index.html` | El dashboard completo (todo en un archivo) |
| `manifest.webmanifest`, `sw.js`, `icon-192.png`, `icon-512.png` | Para instalarlo como app a pantalla completa |
| `worker.js` | Proxy de noticias y fotos de iCloud para Cloudflare (no va en GitHub Pages) |

## 1. Publicarlo en GitHub Pages

1. Creá un repo nuevo, por ejemplo `cocina`.
2. Subí `index.html`, `manifest.webmanifest`, `sw.js`, `icon-192.png` e `icon-512.png`.
3. En el repo: **Settings > Pages > Source: Deploy from a branch**, rama `main`, carpeta `/ (root)`.
4. A los pocos minutos queda en `https://TU-USUARIO.github.io/cocina/`.

Para verlo con datos de ejemplo: `https://TU-USUARIO.github.io/cocina/?demo`

## 2. Activar las noticias (Cloudflare Worker, gratis)

Los medios no dejan leer su RSS directo desde el navegador, por eso hace falta este paso intermedio.

1. Entrá a [dash.cloudflare.com](https://dash.cloudflare.com) > **Workers & Pages > Create > Create Worker**.
2. Ponele un nombre (por ejemplo `noticias-cuba`) y **Deploy**.
3. **Edit code**, borrá lo que hay, pegá el contenido de `worker.js` y **Deploy**.
4. Copiá la URL del worker (algo como `https://noticias-cuba.TU-CUENTA.workers.dev`).
5. En `index.html`, dentro de `CONFIG`, poné esa URL en `NEWS_URL` y subí el cambio.

Fuentes: CiberCuba, 14ymedio y Diario de Cuba. Se actualizan cada 15 minutos y rotan cada 30 segundos. Tocar la noticia la abre en el navegador.

## 2b. Fotos familiares de iCloud

El standby puede mostrar fotos de un **álbum compartido** de iCloud que tenga el link público activado. La fototeca de iCloud y la Fototeca compartida no se pueden leer desde una página web.

**Una vez, en Cloudflare:** el mismo worker de las noticias trae las fotos. Si ya lo tenías, entrá al worker > **Edit code**, pegá el `worker.js` nuevo y **Deploy**.

**En el iPhone:**

1. **Fotos > Álbumes > + > Nuevo álbum compartido**. Ponele un nombre (por ejemplo "Cocina") y agregá fotos.
2. Abrí el álbum y activá su link público (en iOS más viejos se llama **Sitio web público** y está en el ícono de personas).
3. Tocá **Compartir enlace** y mandátelo (por WhatsApp o correo) para abrirlo en el teléfono de la cocina.

**En el teléfono de la cocina:**

1. Copiá el link. Sirven los dos formatos: el nuevo (`https://photos.icloud.com/shared/album/...`) y el viejo (`https://www.icloud.com/sharedalbum/#...`).
2. Botón de **opciones** > **Álbum de iCloud** > pegá el link > **Aceptar**. Debajo aparece "Conectado: nombre del álbum · N fotos".
3. En **Imágenes del standby** aparece **Fotos familiares**. Para ver solo fotos de la familia, desmarcá las demás.

Para cambiar de álbum, tocá **Álbum de iCloud** otra vez y pegá otro link. Para desconectarlo, dejalo vacío.

Cómo se ven: se usa la versión editada de cada foto, así que si la recortás en Fotos (por ejemplo a 16:9) se ve recortada. Las fotos horizontales bien anchas llenan la pantalla; las verticales y las 4:3 se muestran enteras con un fondo difuminado a los lados, para no cortar caras. Abajo a la derecha aparecen la descripción de la foto (si tiene), quién la subió y el mes. Los videos del álbum se saltean. Las fotos nuevas que agregues al álbum aparecen solas.

**Privacidad:** cualquiera que tenga el link puede ver el álbum. Por eso el link no está en el código (este repo es público): queda guardado solo en el teléfono, y el worker lo usa en cada pedido sin guardarlo. Poné en ese álbum solo fotos que no te moleste que se vean con el link.

## 3. Instalarlo en el teléfono

1. En el P20 Lite abrí la URL en **Chrome**.
2. Menú (⋮) > **Instalar app** (o **Agregar a pantalla de inicio**).
3. Abrilo desde el ícono "Cocina": abre a pantalla completa y en horizontal.

Ajustes recomendados:

- **Pantalla:** la página pide al sistema que no apague la pantalla. Como respaldo, activá *Opciones de desarrollador > Mantener pantalla activa* (funciona mientras carga).
- **Batería:** enchufe inteligente con ciclos de carga (por ejemplo 2 h sí, 4 h no).
- **Rotación:** si el notch queda del lado derecho, girá el teléfono 180°.

## 3b. En iPhone o iPad

1. Abrí la URL en **Safari** > botón Compartir > **Agregar a pantalla de inicio**.
2. La página detecta iOS sola y usa otros links para las apps:
   - **YouTube:** abre la app con `youtube://`.
   - **Claude:** abre claude.ai.
3. En iOS, una web instalada a veces abre los links dentro de su propia ventana en vez de saltar a la app. Eso depende de iOS y no se puede controlar desde la página.

## 4. Configuración

Todo está en el bloque `CONFIG` al principio del `<script>` de `index.html`:

| Opción | Qué hace | Valor actual |
|---|---|---|
| `PLACE`, `LAT`, `LON` | Ubicación del clima | Heerlen |
| `NEWS_URL` | URL del worker (noticias y fotos de iCloud) | el worker de `noticias-cuba` |
| `IDLE_MINUTES` | Minutos sin tocar para entrar en standby | 2 |
| `ART_ROTATE_MINUTES` | Cada cuánto cambia el cuadro | 5 |
| `NIGHT_START_HOUR`, `NIGHT_END_HOUR` | Horario del modo noche | 23 a 7 |
| `ALARM` | Texto de la alarma a mostrar, por ejemplo `'07:00'` | vacío (oculto) |
| `APPS` | Links que abren cada app en Android | ver abajo |
| `APPS_IOS` | Links que abren cada app en iPhone/iPad | ver arriba |

Arriba a la derecha hay dos botones: el de **standby** (ícono de imagen) lo activa al instante, y el de **opciones** permite elegir el tema (oscuro, cielo o automático) y de qué fuentes salen las imágenes del standby (Bing y/o museos). Para ver solo imágenes que llenan la pantalla, dejá marcado únicamente **Bing**. El teléfono recuerda lo que elijas. En ese mismo menú, **Actualizar** baja la última versión de la página: usalo después de subir cambios a GitHub (GitHub Pages tarda 1 o 2 minutos en publicarlos).

## Cómo se comporta

- **Standby:** a los 2 minutos sin tocar (o con el botón de standby) aparece una foto o un cuadro a pantalla completa con hora, fecha y clima. Las fotos de Bing (16:9) llenan toda la pantalla; los cuadros se muestran enteros, sin recortar, con un fondo difuminado a los lados. Tocás y vuelve el dashboard.
- **YouTube:** mientras YouTube (u otra app) está abierta, el dashboard queda en segundo plano y el contador se pausa. Al volver arranca de cero, así que el standby nunca tapa un video.
- **Tema cielo:** el fondo es un degradado que sigue la hora del día según la salida y la puesta del sol en Heerlen: amanecer rosado, cielo azul de día, atardecer naranja y violeta, y noche con estrellas. Un resplandor de sol sale, sube y se pone. Además refleja el clima actual: con nubes el cielo se apaga hacia un gris y pasan nubes; con lluvia, nieve o niebla se ven gotas, copos o bancos de niebla; con tormenta, relámpagos. Para verlo a cualquier hora y con cualquier clima: `index.html?demo&theme=sky&at=17:00&wx=rain` (`wx` puede ser `clear`, `partly`, `cloudy`, `fog`, `drizzle`, `rain`, `heavy`, `snow` o `storm`). Las animaciones son livianas (una capa por efecto, a pocos cuadros por segundo) y no corren bajo el standby. Si el teléfono tiene activado *Accesibilidad > Quitar animaciones*, el clima se muestra quieto.
- **Tema automático:** cielo entre la salida y la puesta del sol, oscuro el resto.
- **Pronóstico:** los dos temas muestran los próximos 7 días (desde hoy) con ícono, condición (soleado, nublado, lluvia, etc.) y máxima y mínima, de Open-Meteo.
- **Sin internet:** muestra los últimos datos que tenía guardados.
- **Batería:** el porcentaje se ve arriba a la derecha del dashboard, arriba a la izquierda en el standby y junto a la fecha en el modo noche. Muestra un rayo mientras carga y se pone rojo por debajo del 20%.
- **Recarga diaria:** a las 04:00 la página se recarga sola para mantenerse fresca (y de paso baja la última versión).

## Limitaciones conocidas

- **Alarmas:** una página web no puede leer las alarmas del teléfono. Por eso `ALARM` es un texto fijo.
- **Reinicio del teléfono:** la app no se abre sola después de reiniciar. Para eso hace falta Fully Kiosk Browser (con licencia).
- **Batería en iPhone/iPad:** iOS no deja que las páginas web lean la batería, así que ahí el indicador no aparece.
- **Claude:** si la app no está instalada, abre claude.ai en el navegador.

## Fuentes de datos

- Clima: [Open-Meteo](https://open-meteo.com) (gratis, sin key)
- Fotos familiares: álbum compartido de iCloud vía `worker.js`, con las mismas APIs que usa la página pública del álbum: CloudKit para los links nuevos (como [ha-icloud-shared-album](https://github.com/DeltaEchoFour/ha-icloud-shared-album)) y "sharedstreams" para los viejos (como [ICloud-Shared-Album](https://github.com/ghostops/ICloud-Shared-Album))
- Fotos panorámicas: archivo de fotos del día de Bing del repo [niumoo/bing-wallpaper](https://github.com/niumoo/bing-wallpaper) (~2100 fotos 16:9 desde 2021, se actualiza a diario; los derechos son de cada fotógrafo, que se muestra en pantalla)
- Cuadros (solo obras en dominio público, sin key): [Art Institute of Chicago](https://api.artic.edu/docs/), [Cleveland Museum of Art](https://openaccess-api.clevelandart.org/), [The Met](https://metmuseum.github.io/) y [SMK, Galería Nacional de Dinamarca](https://open.smk.dk/)
- Noticias: RSS de CiberCuba, 14ymedio y Diario de Cuba vía `worker.js`
