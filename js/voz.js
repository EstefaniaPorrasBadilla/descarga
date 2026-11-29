// Descarga · dictado por voz con el reconocimiento del navegador (gratis, sin IA de pago).
// Chrome corta el reconocimiento en cada silencio; aquí se reinicia solo para que puedas hablar largo.
// No hay tope de tiempo ni de palabras: solo se pausa si pasan varios minutos sin oírte
// (para no dejar el micrófono prendido por olvido) y el texto nunca se pierde.

export const SILENCIO_MS = 3 * 60_000;

export function vozDisponible() {
  return !!(window.SpeechRecognition || window.webkitSpeechRecognition);
}

// Palabras sin acentos, mayúsculas ni signos, para comparar trozos de dictado.
const palabras = (t) => t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);

// ¿«nuevo» empieza repitiendo a «viejo»? Tolera que Chrome corrija alguna palabra en el camino.
function repite(nuevo, viejo) {
  const a = palabras(viejo);
  const b = palabras(nuevo);
  if (!a.length || b.length < a.length) return false;
  if (a.every((w, i) => b[i] === w)) return true; // lo mismo, con más palabras al final
  if (a.length < 3) return false; // en trozos cortos solo cuenta si es idéntico
  const limite = Math.min(b.length, a.length + 3);
  let j = 0, iguales = 0;
  for (const w of a) {
    let k = j;
    while (k < limite && b[k] !== w) k++;
    if (k < limite) { iguales++; j = k + 1; }
  }
  return iguales / a.length >= 0.6;
}

// En el celular (Android y iPhone) el reconocimiento manda cada frase acumulada; en la compu, en trozos.
export const ACUMULA = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

/**
 * Une los trozos que entrega el reconocimiento. Chrome en Android manda cada frase acumulada
 * («hoy», «hoy experimentado», «hoy experimentado ciertas…»): si un trozo repite al anterior
 * desde el principio, se queda solo el más completo en vez de pegarlos todos.
 */
export function unirTrozos(trozos, acumula = ACUMULA) {
  const limpios = trozos.map((x) => (x || "").trim()).filter(Boolean);
  if (!acumula) return limpios.join(" ");
  const salida = [];
  for (const t of limpios) {
    const ultimo = salida[salida.length - 1];
    if (ultimo && repite(t, ultimo)) salida[salida.length - 1] = t;
    else if (ultimo && repite(ultimo, t)) continue;
    else salida.push(t);
  }
  return salida.join(" ");
}

export function empezar({ inicial = "", idioma = "es-MX", alTexto, alEscuchar, alMensaje }) {
  const R = window.SpeechRecognition || window.webkitSpeechRecognition;
  const rec = new R();
  let quiere = true, terminado = false, reconociendo = false;
  let base = inicial.trimEnd();
  let final = "";
  let reintento, silencio;
  let fallos = 0;
  const inicio = Date.now();
  const unir = (...p) => p.filter(Boolean).join(" ");
  const vigilarSilencio = () => {
    clearTimeout(silencio);
    silencio = setTimeout(() => parar("Pausé el micrófono porque no te escuché en 3 minutos. Tócalo para seguir: tu texto está aquí."), SILENCIO_MS);
  };

  function parar(mensaje = "") {
    if (terminado) return;
    quiere = false;
    clearTimeout(silencio); clearTimeout(reintento);
    alTexto(unir(base, final));
    alMensaje(mensaje);
    if (reconociendo) rec.stop(); else cerrar();
  }
  function cerrar() {
    if (terminado) return;
    terminado = true; quiere = false;
    clearTimeout(silencio); clearTimeout(reintento);
    rec.onresult = rec.onerror = rec.onend = rec.onstart = null;
    try { rec.abort(); } catch { /* ya estaba cerrado */ }
    alEscuchar(false, Math.round((Date.now() - inicio) / 1000));
  }
  // Se vuelve a prender en cuanto Chrome lo apaga por un silencio. Si el micrófono todavía
  // no está listo, reintenta rápido y en silencio; solo avisa si falla varias veces seguidas.
  function arrancar() {
    if (!quiere || terminado) return;
    try { rec.start(); reconociendo = true; }
    catch (e) {
      if (e && ["NotAllowedError", "SecurityError"].includes(e.name)) { sinPermiso(); return; }
      fallos++;
      if (fallos > 4) alMensaje("Reconectando el micrófono…");
      reintento = setTimeout(arrancar, fallos > 4 ? 800 : 60);
    }
  }
  function sinPermiso() {
    alTexto(unir(base, final));
    alMensaje("El micrófono no tiene permiso. Puedes escribir o usar el micrófono del teclado.");
    cerrar();
  }

  rec.lang = idioma;
  rec.continuous = true;
  rec.interimResults = true;
  rec.onstart = () => { fallos = 0; };
  rec.onresult = (ev) => {
    if (terminado) return;
    fallos = 0;
    vigilarSilencio();
    const r = Array.from(ev.results).map((x) => ({ texto: x[0]?.transcript || "", final: x.isFinal }));
    final = unirTrozos(r.filter((x) => x.final).map((x) => x.texto));
    const conParcial = quiere ? unirTrozos(r.map((x) => x.texto)) : final;
    alTexto(unir(base, conParcial));
    if (quiere) alMensaje("");
  };
  rec.onerror = ({ error }) => {
    if (terminado) return;
    if (["not-allowed", "service-not-allowed"].includes(error)) sinPermiso();
    else if (error === "network") alMensaje("El dictado necesita internet. Puedes seguir escribiendo.");
    else if (quiere && error !== "no-speech" && error !== "aborted") alMensaje("Reconectando el micrófono…");
  };
  rec.onend = () => {
    if (terminado) return;
    reconociendo = false;
    base = unir(base, final);
    final = "";
    alTexto(base);
    if (quiere) arrancar(); else cerrar();
  };

  alMensaje("");
  alEscuchar(true, 0);
  vigilarSilencio();
  arrancar();
  return { parar };
}
