// Descarga · dictado por voz con el reconocimiento del navegador (gratis, sin IA de pago).
// Chrome corta el reconocimiento en cada silencio; aquí se reinicia solo para que puedas hablar largo.

export const MAX_MS = 20 * 60_000;

export function vozDisponible() {
  return !!(window.SpeechRecognition || window.webkitSpeechRecognition);
}

export function empezar({ inicial = "", idioma = "es-MX", alTexto, alEscuchar, alMensaje }) {
  const R = window.SpeechRecognition || window.webkitSpeechRecognition;
  const rec = new R();
  let quiere = true, terminado = false, reconociendo = false;
  let base = inicial.trimEnd();
  let final = "";
  let reintento;
  const inicio = Date.now();
  const unir = (...p) => p.filter(Boolean).join(" ");
  const tope = setTimeout(() => parar("Llegaste a 20 minutos seguidos. Toca el micrófono para seguir."), MAX_MS);

  function parar(mensaje = "") {
    if (terminado) return;
    quiere = false;
    clearTimeout(tope); clearTimeout(reintento);
    alTexto(unir(base, final));
    alMensaje(mensaje);
    if (reconociendo) rec.stop(); else cerrar();
  }
  function cerrar() {
    if (terminado) return;
    terminado = true; quiere = false;
    clearTimeout(tope); clearTimeout(reintento);
    rec.onresult = rec.onerror = rec.onend = null;
    try { rec.abort(); } catch { /* ya estaba cerrado */ }
    alEscuchar(false, Math.round((Date.now() - inicio) / 1000));
  }
  function arrancar() {
    if (!quiere || terminado) return;
    try { rec.start(); reconociendo = true; }
    catch (e) {
      if (e && ["NotAllowedError", "SecurityError"].includes(e.name)) sinPermiso();
      else { alMensaje("Reconectando el micrófono…"); reintento = setTimeout(arrancar, 800); }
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
  rec.onresult = (ev) => {
    if (terminado) return;
    const r = Array.from(ev.results);
    final = r.filter((x) => x.isFinal).map((x) => x[0]?.transcript.trim() || "").filter(Boolean).join(" ");
    const parcial = quiere ? r.filter((x) => !x.isFinal).map((x) => x[0]?.transcript.trim() || "").filter(Boolean).join(" ") : "";
    alTexto(unir(base, final, parcial));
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
    if (quiere) reintento = setTimeout(arrancar, 250); else cerrar();
  };

  alMensaje("");
  alEscuchar(true, 0);
  arrancar();
  return { parar };
}
