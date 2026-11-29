// Descarga · fotos: se achican antes de guardarlas y, si quieres, se intenta leer la letra.

export async function achicar(archivo, maximo = 1600, calidad = 0.82) {
  const url = URL.createObjectURL(archivo);
  try {
    const img = await new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = mal; i.src = url; });
    const escala = Math.min(1, maximo / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * escala);
    c.height = Math.round(img.naturalHeight * escala);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    return await new Promise((ok) => c.toBlob(ok, "image/jpeg", calidad));
  } finally {
    URL.revokeObjectURL(url);
  }
}

let cargando = null;
function cargarLector() {
  if (window.Tesseract) return Promise.resolve(window.Tesseract);
  if (!cargando) cargando = new Promise((ok, mal) => {
    const s = document.createElement("script");
    s.src = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js";
    s.onload = () => ok(window.Tesseract);
    s.onerror = () => { cargando = null; mal(new Error("No se pudo cargar el lector")); };
    document.head.appendChild(s);
  });
  return cargando;
}

/** Lee el texto de la foto en el dispositivo. Funciona mejor con letra clara o impresa. */
export async function leerLetra(blob, alProgreso = () => {}) {
  const T = await cargarLector();
  const r = await T.recognize(blob, "spa", {
    logger: (m) => { if (m.status === "recognizing text") alProgreso(Math.round(m.progress * 100)); },
  });
  return (r.data.text || "").replace(/\n{3,}/g, "\n\n").trim();
}
