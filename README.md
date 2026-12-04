# Dashboard de cocina

Una página web que convierte un teléfono o una tablet vieja en una pantalla para la cocina. Se usa en horizontal, se instala como app a pantalla completa y no necesita servidor propio: se publica gratis con GitHub Pages.

**Ejemplo en vivo:** [rlarin.github.io/kitchen-dashboard](https://rlarin.github.io/kitchen-dashboard/) · [con datos de ejemplo](https://rlarin.github.io/kitchen-dashboard/?demo) · [tema cielo con lluvia al atardecer](https://rlarin.github.io/kitchen-dashboard/?demo&theme=sky&at=17:00&wx=rain) · [tema LCD](https://rlarin.github.io/kitchen-dashboard/?demo&theme=lcd&at=12:00) · [in English](https://rlarin.github.io/kitchen-dashboard/?demo&lang=en) · [in het Nederlands](https://rlarin.github.io/kitchen-dashboard/?demo&lang=nl)

## Qué muestra

- Hora y fecha grandes.
- Clima actual, lluvia de las próximas 2 horas y pronóstico de 7 días (ícono, condición, máxima y mínima).
- Noticias de los medios que elijas (por RSS), que rotan solas y se cambian deslizando.
- Accesos a apps (por defecto YouTube y Claude).
- Porcentaje de batería (Android).
- Tres temas, oscuro, **cielo** y **LCD**, o automático según el sol. El tema cielo es un degradado que sigue la hora del día (amanecer, día, atardecer, noche con estrellas) y el clima actual (nubes, lluvia, nieve, niebla, tormenta). El tema LCD imita la pantalla de un reloj digital.
- **Standby:** tras unos minutos sin uso, fotos a pantalla completa (fotos del día de Bing, cuadros de museos en dominio público o un álbum compartido de iCloud) con hora y clima.
- **Modo noche:** de noche el standby es un reloj tenue. De madrugada deja que el sistema apague la pantalla.
- **Ahorro de batería:** sin cargador, la lluvia animada es más liviana y las fotos del standby cambian menos seguido. Bajo el standby no corre nada que no se vea.
- **Idiomas:** español, inglés y neerlandés. Toma el idioma del dispositivo y se puede cambiar en el menú.

## Archivos

| Archivo | Para qué |
|---|---|
| `index.html` | El dashboard completo (todo en un archivo) |
| `manifest.webmanifest`, `sw.js`, `icon-192.png`, `icon-512.png` | Para instalarlo como app a pantalla completa y que funcione sin conexión |
| `worker.js` | Proxy para noticias y fotos de iCloud, para Cloudflare Workers (no va en GitHub Pages) |

## 1. Hacé tu copia y publicala

1. Hacé un **fork** de este repo (o descargalo y subilo a un repo tuyo).
2. En tu repo: **Settings > Pages > Source: Deploy from a branch**, rama `main`, carpeta `/ (root)`.
3. A los pocos minutos queda en `https://TU-USUARIO.github.io/NOMBRE-DEL-REPO/`.
4. Editá el bloque `CONFIG` de `index.html` con tu ubicación y lo demás que quieras cambiar (ver [Configuración](#5-configuración)).

Para verlo con datos de ejemplo, agregá `?demo` al final de la URL.

El clima, el pronóstico, las fotos de Bing y los cuadros funcionan sin nada más. Las noticias y las fotos de iCloud necesitan el paso 2.

## 2. Noticias: Cloudflare Worker (opcional, gratis)

Los medios no dejan leer su RSS directo desde el navegador, por eso hace falta este paso intermedio. El mismo worker trae también las fotos de iCloud.

1. Entrá a [dash.cloudflare.com](https://dash.cloudflare.com) > **Workers & Pages > Create > Create Worker**.
2. Ponele un nombre (por ejemplo `dashboard-cocina`) y **Deploy**.
3. **Edit code**, borrá lo que hay y pegá el contenido de `worker.js`.
4. Elegí tus medios en la lista `FEEDS`, al principio del archivo: un nombre y la URL del RSS de cada uno (y opcionalmente `label`, que reemplaza a `NEWS_LABEL` para ese medio; `''` = sin etiqueta). Después, **Deploy**.
5. Copiá la URL del worker (algo como `https://dashboard-cocina.TU-CUENTA.workers.dev`).
6. En `index.html`, dentro de `CONFIG`, poné esa URL en `NEWS_URL` y en `NEWS_LABEL` la etiqueta que va antes del nombre del medio (por ejemplo `'Mundo'` o `'Deportes'`).

Las noticias se actualizan cada 15 minutos y rotan cada 30 segundos mientras se ve el dashboard (bajo el standby no se piden ni rotan). Tocar una noticia la abre en el navegador.

Cada vez que cambies `worker.js` tenés que volver a pegarlo en Cloudflare y darle **Deploy**: GitHub Pages no lo publica.

## 3. Fotos familiares de iCloud (opcional)

El standby puede mostrar fotos de un **álbum compartido** de iCloud que tenga el link público activado. La fototeca de iCloud y la Fototeca compartida no se pueden leer desde una página web. Necesita el worker del paso 2.

**En un iPhone, iPad o Mac:**

1. **Fotos > Álbumes > + > Nuevo álbum compartido**. Ponele un nombre y agregá fotos.
2. Abrí el álbum y activá su link público (en versiones viejas se llama **Sitio web público**).
3. Tocá **Compartir enlace** y mandátelo a vos mismo (por WhatsApp o correo) para abrirlo en el dispositivo del dashboard.

**En el dispositivo del dashboard:**

1. Copiá el link. Sirven los dos formatos: el nuevo (`https://photos.icloud.com/shared/album/...`) y el viejo (`https://www.icloud.com/sharedalbum/#...`).
2. Botón de **opciones** > **Álbum de iCloud** > pegá el link > **Aceptar**. Debajo aparece "Conectado: nombre del álbum · N fotos".
3. En **Imágenes del standby** aparece **Fotos familiares**. Para ver solo esas fotos, desmarcá las demás fuentes.

Para cambiar de álbum, tocá **Álbum de iCloud** otra vez y pegá otro link. Para desconectarlo, dejalo vacío.

Cómo se ven: se usa la versión editada de cada foto, así que si la recortás en Fotos (por ejemplo a 16:9) se ve recortada. Las fotos horizontales bien anchas llenan la pantalla; las verticales y las 4:3 se muestran enteras con un fondo difuminado a los lados, para no cortar caras. Abajo a la derecha aparecen la descripción de la foto (si tiene), quién la subió y el mes. Los videos se saltean y las fotos nuevas del álbum aparecen solas.

**Privacidad:** cualquiera que tenga el link puede ver el álbum. Por eso el link no va en el código (si tu repo es público, todos lo verían): queda guardado solo en el dispositivo, y el worker lo usa en cada pedido sin guardarlo. Poné en ese álbum solo fotos que no te moleste que se vean con el link.

## 4. Instalarlo en el dispositivo

**Android:**

1. Abrí tu URL en **Chrome**.
2. Menú (⋮) > **Instalar app** (o **Agregar a pantalla de inicio**).
3. Abrilo desde el ícono: abre a pantalla completa y en horizontal.

**iPhone o iPad:**

1. Abrí tu URL en **Safari** > botón Compartir > **Agregar a pantalla de inicio**.
2. La página detecta iOS sola y usa los links de `APPS_IOS` para las apps.
3. En iOS, una web instalada a veces abre los links dentro de su propia ventana en vez de saltar a la app. Eso depende de iOS y no se puede controlar desde la página.

**Pantalla:** el diseño mide 760×360 y se escala para llenar la pantalla. En pantallas de otra proporción quedan bandas negras a los costados o arriba y abajo. A la izquierda hay más margen para el notch o la cámara: si en tu dispositivo quedan del otro lado, giralo 180°.

Ajustes recomendados:

- **Pantalla siempre encendida:** la página le pide al sistema que no apague la pantalla, salvo en el horario de `SCREEN_OFF_START` a `SCREEN_OFF_END`.
- **Pantalla apagada de madrugada:** para que se apague rápido, poné el tiempo de espera de la pantalla del sistema en 30 segundos o 1 minuto (en Android, *Ajustes > Pantalla > Suspender*; durante el día la página la mantiene encendida igual). Dejá desactivada *Opciones de desarrollador > Mantener pantalla activa*: con el cargador puesto no la dejaría apagarse. Si el bloqueo de pantalla es *Ninguno*, el botón de encendido vuelve directo al dashboard.
- **Brillo:** es lo que más gasta y la página no lo puede cambiar. Ponelo bajo y en manual. En pantallas LCD los temas oscuros no ahorran (la luz de fondo queda igual); en OLED, sí.
- **Batería:** si queda siempre enchufado, un enchufe inteligente con ciclos de carga (por ejemplo 2 h sí, 4 h no) cuida la batería.

## 5. Configuración

Todo está en el bloque `CONFIG` al principio del `<script>` de `index.html`:

| Opción | Qué hace | Por defecto |
|---|---|---|
| `PLACE` | Nombre de la ciudad que se muestra | `'Heerlen'` |
| `LAT`, `LON` | Coordenadas para el clima (buscalas en Google Maps o en [open-meteo.com](https://open-meteo.com)) | Heerlen |
| `TIMEZONE` | Zona horaria del clima, en formato IANA | `'Europe/Amsterdam'` |
| `LANG` | Idioma: `'es'`, `'en'`, `'nl'` o `'auto'` (el del dispositivo; si no es ninguno de los tres, inglés). Lo que se elija en el menú tiene prioridad | `'auto'` |
| `NEWS_URL` | URL de tu worker (noticias y fotos de iCloud). Vacío = sin noticias | el worker del ejemplo |
| `NEWS_LABEL` | Etiqueta antes del nombre del medio | `'Cuba'` |
| `NEWS_ROTATE_SECONDS` | Cada cuánto rota la noticia | 30 |
| `IDLE_MINUTES` | Minutos sin tocar para entrar en standby | 2 |
| `ART_ROTATE_MINUTES` | Cada cuánto cambia la imagen del standby (sin cargador, 3 veces menos seguido) | 5 |
| `NIGHT_START_HOUR`, `NIGHT_END_HOUR` | Horario del modo noche | 23 a 7 |
| `SCREEN_OFF_START`, `SCREEN_OFF_END` | Horario (`'HH:MM'`) en que el standby deja que el sistema apague la pantalla. `''` = nunca | `'00:00'` a `'06:30'` |
| `ECO_ON_BATTERY` | Ahorro de batería sin cargador (solo Android informa la batería) | `true` |
| `ALARM` | Texto de la alarma a mostrar, por ejemplo `'07:00'` | vacío (oculto) |
| `APPS` | Links que abren cada app en Android (links `intent://` de Chrome) | YouTube y Claude |
| `APPS_IOS` | Links que abren cada app en iPhone/iPad | YouTube y claude.ai |
| `RELOAD_HOUR` | Hora de la recarga diaria | 4 |

Si dejás `NEWS_URL` apuntando al worker del ejemplo, vas a ver sus noticias. Para las tuyas, creá tu propio worker (paso 2).

Para cambiar el nombre y el ícono de la app instalada, editá `manifest.webmanifest`, `icon-192.png` e `icon-512.png`.

Arriba a la derecha hay dos botones: el de **standby** lo activa al instante, y el de **opciones** permite elegir el tema (oscuro, cielo, LCD o automático), el idioma y de qué fuentes salen las imágenes del standby. Para ver solo imágenes que llenan la pantalla, dejá marcado únicamente **Bing**. El dispositivo recuerda lo que elijas. En ese mismo menú, **Actualizar** baja la última versión de la página: usalo después de subir cambios a GitHub (GitHub Pages tarda 1 o 2 minutos en publicarlos).

## Cómo se comporta

- **Standby:** a los `IDLE_MINUTES` minutos sin tocar (o con el botón de standby) aparece una foto o un cuadro a pantalla completa con hora, fecha y clima. Las fotos de Bing (16:9) llenan toda la pantalla; los cuadros se muestran enteros, con un fondo difuminado a los lados. Tocás y vuelve el dashboard.
- **Otras apps:** mientras YouTube (u otra app) está abierta, el dashboard queda en segundo plano y el contador se pausa. Al volver arranca de cero, así que el standby nunca tapa un video.
- **Tema cielo:** el degradado sigue la salida y la puesta del sol en tu ubicación, con un resplandor de sol que sale, sube y se pone. Con nubes el cielo se apaga hacia un gris y pasan nubes; con nieve o niebla se ven copos o bancos de niebla; con tormenta, relámpagos. La lluvia se dibuja gota por gota: las cercanas son más largas, rápidas y claras, el viento real las inclina, salpican sobre el borde de las tarjetas y en el vidrio aparecen gotas que se juntan y escurren. La cantidad de gotas sigue los milímetros previstos para los próximos 15 minutos. La lluvia corre a 30 cuadros por segundo (20 y a menor resolución sin cargador); si el dispositivo no llega, baja sola la resolución (y después la cantidad de gotas) y lo recuerda, y en cada carga de la página prueba un nivel más arriba. Las animaciones no corren bajo el standby ni con el tema oscuro. Si el dispositivo tiene activado *Quitar animaciones* en accesibilidad, el clima se muestra quieto.
- **Tema LCD:** dígitos de 7 segmentos con los segmentos apagados apenas visibles, segundos y dos puntos que parpadean, íconos pixelados y textos en matriz de puntos. Entre la salida y la puesta del sol es un LCD gris verdoso; de noche pasa a pantalla negativa, con segmentos verdes sobre negro.
- **Tema automático:** cielo entre la salida y la puesta del sol, oscuro el resto.
- **Pantalla apagada de madrugada:** si el standby está activo entre `SCREEN_OFF_START` y `SCREEN_OFF_END`, se muestra el modo noche y la página deja de pedir la pantalla encendida, así que el sistema la apaga con su tiempo de espera. Se enciende con el botón de encendido: aparece el dashboard y, tras `IDLE_MINUTES` sin tocarlo, se vuelve a apagar.
- **Ahorro de batería:** sin cargador la lluvia baja a 20 cuadros por segundo y a menor resolución, y las fotos del standby cambian 3 veces menos seguido. Al enchufarlo vuelve todo como antes. Siempre, con o sin cargador: bajo el standby el reloj se actualiza una vez por minuto, las noticias no rotan ni se piden y el clima se pide cada 30 minutos (cada hora en el modo noche); con la pantalla apagada no se pide nada, y al volver se pone al día.
- **Sin internet:** muestra los últimos datos que tenía guardados.
- **Batería:** el porcentaje se ve arriba a la derecha del dashboard, arriba a la izquierda en el standby y junto a la fecha en el modo noche. Muestra un rayo mientras carga y se pone rojo por debajo del 20%.
- **Recarga diaria:** a la hora de `RELOAD_HOUR` la página se recarga sola para mantenerse fresca (y de paso baja la última versión). Si a esa hora la pantalla está apagada, se recarga la primera vez que se enciende.

## Probar sin esperar

Con `?demo` la página usa datos de ejemplo y se le pueden agregar parámetros:

| Parámetro | Qué hace | Ejemplo |
|---|---|---|
| `theme` | Tema: `dark`, `sky`, `lcd` o `auto` | `?demo&theme=lcd` |
| `lang` | Idioma: `es`, `en` o `nl` (también funciona sin `demo`) | `?demo&lang=nl` |
| `at` | Simula una hora del día | `?demo&theme=sky&at=07:45` |
| `wx` | Simula el clima en el tema cielo: `clear`, `partly`, `cloudy`, `fog`, `drizzle`, `rain`, `heavy`, `snow` o `storm` | `?demo&theme=sky&wx=snow` |
| `standby` | Muestra el standby (`standby=night` para el modo noche) | `?demo&standby` |
| `menu` | Abre el menú de opciones | `?demo&menu` |
| `eco` | Simula que no está cargando (ahorro de batería) | `?demo&theme=sky&wx=rain&eco` |

## Limitaciones conocidas

- **Alarmas:** una página web no puede leer las alarmas del dispositivo. Por eso `ALARM` es un texto fijo.
- **Encender la pantalla:** una página web puede dejar que la pantalla se apague, pero no encenderla. A la hora de `SCREEN_OFF_END` sigue apagada hasta que toques el botón de encendido.
- **Reinicio:** la app no se abre sola después de reiniciar el dispositivo. Para eso hace falta un navegador kiosco como Fully Kiosk Browser (con licencia).
- **Batería en iPhone/iPad:** iOS no deja que las páginas web lean la batería, así que ahí el indicador no aparece.
- **Apps:** si la app no está instalada, el link abre la versión web en el navegador.

## Fuentes de datos

- Clima y pronóstico: [Open-Meteo](https://open-meteo.com) (gratis, sin key)
- Noticias: los RSS que pongas en `FEEDS` de `worker.js` (el ejemplo usa CiberCuba, 14ymedio y NL Times)
- Fotos familiares: álbum compartido de iCloud vía `worker.js`, con las mismas APIs que usa la página pública del álbum: CloudKit para los links nuevos (como [ha-icloud-shared-album](https://github.com/DeltaEchoFour/ha-icloud-shared-album)) y "sharedstreams" para los viejos (como [ICloud-Shared-Album](https://github.com/ghostops/ICloud-Shared-Album))
- Fotos panorámicas: archivo de fotos del día de Bing del repo [niumoo/bing-wallpaper](https://github.com/niumoo/bing-wallpaper) (miles de fotos 16:9, se actualiza a diario; los derechos son de cada fotógrafo, que se muestra en pantalla)
- Cuadros (solo obras en dominio público, sin key): [Art Institute of Chicago](https://api.artic.edu/docs/), [Cleveland Museum of Art](https://openaccess-api.clevelandart.org/), [The Met](https://metmuseum.github.io/) y [SMK, Galería Nacional de Dinamarca](https://open.smk.dk/)
