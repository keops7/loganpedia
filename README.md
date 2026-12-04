# LoganPedia

App web para peques de 2 y 3 años, en español. El inicio tiene un selector de edad (se recuerda en el
dispositivo) que divide las secciones en dos grupos:

- **Desde 2 años** (mirar, escuchar y nombrar): Vocabulario, Frases simples, ¿Qué suena? y Conceptos.
- **Desde 3 años** (entender órdenes, clasificar y buscar): Escucha y haz, Comprensión y Dobble.

Secciones:

- **Frases simples** — un vídeo real corto con la frase debajo (ej. *"El niño bebe agua"*); al tocar el vídeo se oye la frase.
- **Vocabulario** — la sección con más contenido de la app, al menos 20 palabras por letra del abecedario
  (menos en K, Q, W, X, Ñ, I, U: el español no tiene 20 palabras reales para niños que empiecen por esas letras),
  en dos niveles de dificultad:
  - **Fácil**: la palabra empieza por la letra elegida.
  - **Difícil**: la letra está dentro de la palabra, no al principio (ej. M → *almohada*).
- **¿Qué suena?** — juego de discriminación auditiva: suena un audio real (ladrido, maullido, bocina...) y el niño toca el pictograma correspondiente entre 3 opciones, con avance automático al acertar y sin penalización al fallar.
- **Conceptos** — pares de opuestos básicos (grande/pequeño, arriba/abajo, dentro/fuera...).
- **Dobble** — dos tarjetas redondas con un único dibujo en común que hay que encontrar (de 4 a 7 dibujos por tarjeta).
- **Comprensión** — arrastrar cada dibujo a su carpeta, en rondas de 8. Hay 7 carpetas (animales, transportes,
  comidas, ropa, cuerpo, casa y juguetes) y en cada ronda salen 3, rotando. Al acertar dice la frase completa
  (*"El perro es un animal"*).
- **Escucha y haz** — juegos de arrastrar en los que la orden llega **solo por voz** (ver abajo).
- **Área para papás** (botón 📊 del inicio) — letras más vistas, aciertos/fallos de cada juego y un interruptor
  para ocultar el nombre escrito de los dibujos en Comprensión.

La sección *Frase libre* (banco de pictogramas para construir frases) está oculta del menú hasta rediseñarla.

Lee las palabras y frases en voz alta (español de España) con la síntesis de voz del navegador.
Instalable como app desde Safari (Añadir a pantalla de inicio) y funciona offline una vez cargada.

Alojado en **Cloudflare Workers** (assets estáticos), conectado a este repo (`keops7/loganpedia`):
cada push a `main` publica automáticamente. No hay build: `wrangler.jsonc` sirve `public/` tal cual.

## Estructura

- `public/` — todo lo que se publica.
  - `index.html`, `style.css`, `app.js` — la app.
  - `manifest.json`, `sw.js`, `icons/` — PWA instalable + caché offline.
  - `content/content.json` — frases, vocabulario, sonidos, conceptos y banco de frase libre, con sus pictogramas.
  - `assets/pictos/` — imágenes de [ARASAAC](https://arasaac.org) descargadas para cada palabra.
  - `assets/sounds/` — los 10 audios reales de "¿Qué suena?" (ver licencias abajo).
- `content/words_source.json` — listas de palabras origen (frases, letras, sonidos, conceptos, banco de frase libre) usadas para generar `content.json`.
- `scripts/fetch_pictos.py` — busca cada palabra en la API de ARASAAC, descarga su pictograma y genera `public/content/content.json`. Reutiliza lo ya descargado si se vuelve a ejecutar.
- `scripts/make_icons.py` — genera los iconos de la app (`public/icons/`).
- `wrangler.jsonc` — le dice a Cloudflare que sirva `public/` como sitio estático (sin código de Worker).

## Ajustes del proyecto en Cloudflare (Workers, flujo "Conectar a Git")

| Campo | Valor |
|---|---|
| Production branch | `main` |
| Build command | *(vacío)* |
| Deploy command | `npx wrangler deploy` |
| Root directory | `/` |

## Desarrollo local

```bash
python -m http.server 8123 --directory public
```

## Ampliar contenido

Añade palabras/frases en `content/words_source.json` y ejecuta:

```bash
python scripts/fetch_pictos.py
```

## Pictogramas

Los pictogramas son © [ARASAAC](https://arasaac.org) (Gobierno de Aragón), usados bajo su licencia
Creative Commons (BY-NC-SA), que permite este uso no comercial.

Si el primer resultado de ARASAAC para una palabra no es el más claro (ambiguo, poco representativo...),
se puede forzar un pictograma concreto añadiendo su id al diccionario `OVERRIDES` en `scripts/fetch_pictos.py`.

## Sonidos

Los 10 audios de "¿Qué suena?" (`public/assets/sounds/`) son grabaciones reales recortadas y niveladas a mano
(no voz sintética), descargadas de bancos de sonido gratuitos:

- **Mixkit** (`perro`, `gato`, `vaca`, `reloj`, `campana`) — [Mixkit Free Sound Effects License](https://mixkit.co/license/#sfxFree), uso libre sin atribución.
- **Pixabay** (`oveja`, `pato`, `coche`, `tren`, `abeja`) — [Pixabay Content License](https://pixabay.com/service/license-summary/), uso libre sin atribución.

Para añadir o cambiar un sonido: descargar el audio, recortarlo a 1-3s con `ffmpeg` y guardarlo en
`public/assets/sounds/<palabra>.mp3`, luego apuntar el nombre de fichero en el campo `"sound"` de la
entrada correspondiente en `content/words_source.json` (sección `sonidos`) y volver a ejecutar
`scripts/fetch_pictos.py`.

## Escucha y haz

Juegos para trabajar la comprensión de órdenes: los dibujos no llevan el nombre escrito, así que solo se
aciertan escuchando. Todos comparten el mismo motor (`app.js`, sección *ESCUCHA Y HAZ*):

- Arrastre con Touch Events + ratón (el mismo de Comprensión; Pointer Events fallaba en iOS). Solo se bloquea
  el gesto sobre el dibujo, el resto de la pantalla sigue pudiendo hacer scroll.
- Botón grande 👂 para repetir la orden; si pasan ~8 s sin tocar nada, la orden se repite sola (máx. 3 veces).
- Tocar un dibujo sin arrastrarlo no dice su nombre (solo da un saltito): así no se puede acertar probando
  uno a uno, hay que entender la orden.
- Sin penalización: al fallar el dibujo vuelve a su sitio y se repite la orden; tras 2 fallos seguidos en la
  misma orden, el dibujo (o la zona) correcto se mueve un poco como pista.
- Al acertar: sonido (`assets/sounds/acierto.mp3`, generado para la app), estrellas y la frase completa.
  La siguiente orden sale medio segundo después de que la voz termine la frase (antes había una espera fija
  más larga y el niño perdía el foco).
- Dificultad automática: sube de nivel tras 3 aciertos seguidos y baja si falla 3 veces seguidas. Los puntos de
  abajo indican el nivel.
- Aciertos y fallos de cada juego se guardan en el navegador (`localStorage`) y se ven en el Área para papás.

Juegos:

1. **Mete el…** — *"Mete el perro en la caja"*: 3-4 dibujos y una caja; solo vale el dibujo nombrado.
   Nivel 3: dos órdenes seguidas (*"Mete el perro y luego el coche"*), en ese orden.
2. **¿Dónde lo pongo?** — *"Pon el gato encima de la mesa"*: un mueble dibujado (mesa, cama o caja) con zonas
   alrededor y un dibujo para mover. Nivel 1: encima/dentro · nivel 2: + debajo · nivel 3: + al lado.
3. **Encima y debajo** — sacado de un ejercicio de la logopeda con tarjetas: *"Pon el mono encima del león"*.
   Los dos son animales que se pueden mover, así que hay que entender cuál se mueve y cuál se queda (el error
   típico es el contrario, y cuenta como fallo). Se arrastra un animal sobre otro y se quedan apilados.
   Nivel 1: 2 animales, encima · nivel 2: 3 animales · nivel 3: encima o debajo (en "debajo" también vale
   poner el otro encima, porque queda igual). La pista mueve el animal que hay que llevar.
4. **¿Cuál es?** — pelotas, coches y globos iguales que solo cambian de color (rojo, azul, amarillo, verde)
   o de tamaño: *"Mete la pelota roja"*, *"Mete el coche grande"*. Nivel 4: color + tamaño
   (*"Mete la pelota roja pequeña"*). Dibujos propios en SVG para controlar el color exacto.
5. **¿Para qué sirve?** — la orden no nombra el objeto: *"Mete lo que sirve para beber"*, *"lo que nos
   ponemos en los pies"*, *"lo que sirve para dormir"*. 3-4 opciones; los niveles 1-2 usan solo los objetos
   más fáciles (campo `"facil"`), el 3 todos.
6. **Parejas** — arriba las cosas, abajo sus parejas: *"Lleva el hueso a su pareja"* → perro. Al acertar se
   dice la relación (*"El perro come el hueso"*). Nivel 1: 2 parejas · 2: 3 · 3: 4. Máximo 2 parejas de
   "animal + comida" por ronda para que no haya dudas (el hueso también lo podría querer el gato).
7. **¿Quién lo hace?** — *"¿Quién bebe agua?"*: tocar (o arrastrar a la pantalla) al personaje correcto entre
   3-4. Los otros personajes de cada pregunta están elegidos a mano para que no puedan hacer esa acción (el
   coche no bebe agua), así se responde entendiendo la pregunta y no recordando. Al acertar se ve el vídeo de
   *Frases simples* con la frase completa.

El contenido de cada juego está en la sección `escucha` de `content/words_source.json` (con artículo:
`"el perro"`), y `scripts/fetch_pictos.py` le añade los pictogramas.

## Pendiente

- Elegir/confirmar el pictograma de algunas palabras poco comunes (K, Q, W, X, Ñ tienen pocas opciones en español).
