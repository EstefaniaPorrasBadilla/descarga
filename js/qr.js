// Descarga · pasar la conexión con GitHub de un dispositivo a otro con un código QR,
// sin copiar la llave. Las dos librerías se descargan solo cuando se usan.
const LIB_QR = "https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js";
const LIB_LECTOR = "https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js";

const cargas = {};
function cargarScript(src, nombreGlobal) {
  if (window[nombreGlobal]) return Promise.resolve(window[nombreGlobal]);
  cargas[src] ??= new Promise((ok, mal) => {
    const s = document.createElement("script");
    s.src = src;
    s.onload = () => (window[nombreGlobal] ? ok(window[nombreGlobal]) : mal(new Error("No se pudo cargar")));
    s.onerror = () => { delete cargas[src]; mal(new Error("No se pudo cargar")); };
    document.head.appendChild(s);
  });
  return cargas[src];
}

const aBase64url = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const desdeBase64url = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)));

/** Enlace que lleva la conexión en el fragmento (#), que el navegador nunca manda al servidor. */
export const enlaceConexion = (base, datos) => `${base}#conectar=${aBase64url(JSON.stringify(datos))}`;

/** null si el texto no es un código de Descarga; false si lo es pero viene roto; si no, { o, r, t }. */
export function leerEnlace(texto) {
  const m = String(texto || "").match(/#conectar=([A-Za-z0-9_-]+)/);
  if (!m) return null;
  try {
    const d = JSON.parse(desdeBase64url(m[1]));
    return d && typeof d.o === "string" && typeof d.r === "string" && typeof d.t === "string" && d.o && d.r && d.t ? d : false;
  } catch {
    return false;
  }
}

/** Dibuja el código como SVG: negro sobre blanco, con su margen, para que cualquier cámara lo lea. */
export async function qrSVG(texto) {
  const qrcode = await cargarScript(LIB_QR, "qrcode");
  const q = qrcode(0, "M");
  q.addData(texto);
  q.make();
  const n = q.getModuleCount();
  const margen = 4;
  const lado = n + margen * 2;
  let d = "";
  for (let f = 0; f < n; f++) for (let c = 0; c < n; c++) if (q.isDark(f, c)) d += `M${c + margen} ${f + margen}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${lado} ${lado}" shape-rendering="crispEdges" role="img" aria-label="Código para conectar otro dispositivo"><rect width="${lado}" height="${lado}" style="fill:#fff;stroke:none"/><path d="${d}" style="fill:#000;stroke:none"/></svg>`;
}

/**
 * Abre la cámara de atrás en `video` y busca un código QR. Por cada lectura llama a alLeer(texto);
 * si alLeer devuelve true sigue buscando, si no, apaga la cámara. Devuelve la función para apagarla.
 */
export async function escanear(video, alLeer) {
  let detector = null;
  let jsQR = null;
  if ("BarcodeDetector" in window) {
    try {
      if ((await window.BarcodeDetector.getSupportedFormats()).includes("qr_code")) detector = new window.BarcodeDetector({ formats: ["qr_code"] });
    } catch { /* sin detector nativo */ }
  }
  if (!detector) jsQR = await cargarScript(LIB_LECTOR, "jsQR");

  const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
  video.srcObject = stream;
  video.muted = true;
  video.setAttribute("playsinline", "");
  await video.play().catch(() => {});

  let vivo = true;
  const apagar = () => {
    if (!vivo) return;
    vivo = false;
    stream.getTracks().forEach((t) => t.stop());
    video.srcObject = null;
  };
  const lienzo = document.createElement("canvas");
  const ctx = lienzo.getContext("2d", { willReadFrequently: true });

  const buscar = async () => {
    if (!vivo) return;
    try {
      if (video.readyState >= 2 && video.videoWidth) {
        let texto = null;
        if (detector) {
          texto = (await detector.detect(video))[0]?.rawValue || null;
        } else {
          const k = Math.min(1, 720 / Math.max(video.videoWidth, video.videoHeight));
          lienzo.width = Math.round(video.videoWidth * k);
          lienzo.height = Math.round(video.videoHeight * k);
          ctx.drawImage(video, 0, 0, lienzo.width, lienzo.height);
          const img = ctx.getImageData(0, 0, lienzo.width, lienzo.height);
          texto = jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" })?.data || null;
        }
        if (texto && vivo && alLeer(texto) !== true) { apagar(); return; }
      }
    } catch { /* un cuadro que no se pudo leer: se intenta con el siguiente */ }
    setTimeout(buscar, 250);
  };
  buscar();
  return apagar;
}
