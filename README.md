# Descarga · mi diario de descarga

Un diario para soltar lo que traes en la cabeza, por voz, texto o foto, y ver lo que tu mente repite. No usa IA de pago: todo el análisis se hace dentro del celular o la compu.

**Abrir la app:** https://estefaniaporrasbadilla.github.io/descarga/
(Para ver cómo se ve con datos inventados: https://estefaniaporrasbadilla.github.io/descarga/?demo)

Este repositorio solo tiene el **código** de la app. Las descargas se guardan en otro repositorio, **privado**, que la app usa con una llave que cada persona crea y pega en su propio dispositivo. Aquí no hay datos ni llaves.

## Qué hace

- **Soltar**: hablar (dictado del navegador, gratis), escribir o tomar una foto. «¿Por dónde empiezo?» da una frase para arrancar. Después pregunta, si quieres responder, cómo te sientes: más ligera, igual o todavía cargada.
- **Mi mente** (día, semana, mes y año): palabras soltadas y su equivalente en páginas de libro, nube de palabras, frases que repites, «Cómo te hablas» (lo que te exiges, deseas, dudas, sientes y agradeces), ritmo, calendario de calor, momento del día y cómo quedaste.
- **Tu semana como historia**: láminas tipo Instagram con tu palabra de la semana, tu frase más repetida y una frase tuya para guardar.
- **Cosecha**: frases guardadas con ⭐ («Para mi libro») y frases sugeridas, más el archivo completo con buscador.
- Sin rachas ni culpa: cuenta «días que te escuchaste», nunca «días que fallaste».

## Dónde se guarda

1. Primero en el dispositivo (IndexedDB), así funciona sin internet.
2. Después en un repositorio **privado** de GitHub (por defecto `diario-de-descarga`):
   - `entradas/AAAA/MM/<id>.md`: una descarga por archivo, en Markdown.
   - `fotos/AAAA/MM/<id>.jpg`: la foto achicada a un máximo de 1600 px.
   - `frases.md`: las frases guardadas con ⭐.
3. La app se niega a guardar en un repositorio público.

La llave es un *fine-grained token* de GitHub, restringido a ese repositorio, con permiso de lectura y escritura en *Contents*. Vive solo en el navegador de cada dispositivo.

**Conectar otro dispositivo sin copiar la llave:** en el que ya está conectado, ⚙️ → «Conectar mi celular» muestra un código QR. En el nuevo, ⚙️ → «Escanear código» (o la cámara del celular). El código lleva la conexión en el fragmento `#` del enlace, que el navegador nunca manda al servidor. La app lo borra de la barra de direcciones en cuanto lo lee y pregunta antes de conectar. El código desaparece al cerrar la ventana.

## Archivos

- `index.html`, `estilos.css`, `manifest.webmanifest`, `sw.js` (funciona sin conexión), `iconos/`
- `js/app.js`: pantallas. `js/analisis.js`: palabras, frases y patrones, sin IA. `js/sincronizar.js` y `js/github.js`: ida y vuelta con GitHub. `js/voz.js`: dictado continuo. `js/foto.js`: achica la foto y lee la letra con Tesseract.js, que se descarga solo al usarlo. `js/qr.js`: dibuja y lee el código para conectar otro dispositivo (qrcode-generator y jsQR, que también se descargan solo al usarlos). `js/datos.js`: almacén local. `js/demo.js`: textos inventados para la demostración.

## Probar en la compu

`python -m http.server 5180` en esta carpeta y abrir `http://localhost:5180/?demo`. La demostración usa datos inventados y no guarda nada en GitHub.

## Límites conocidos

- El dictado usa el reconocimiento de voz del navegador: funciona en Chrome (Android y compu) y necesita internet. En el celular, Chrome manda cada frase acumulada; la app une esos trozos para que no se repitan. Se pausa solo si pasan 3 minutos sin oírte o si sales de la app, y el texto se queda.
- No hay límite de palabras ni de tiempo, ni escribiendo ni hablando. Se probó una descarga de casi 21 mil palabras y llegó completa a GitHub.
- Leer la letra de una foto funciona bien con letra impresa o de molde. Con letra a mano puede fallar; la foto se guarda igual.
- No hay notificaciones push: la semana se muestra al abrir la app.
- El análisis es por reglas: cuenta palabras y expresiones, no entiende el sentido.
