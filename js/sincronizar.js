// Descarga · ida y vuelta con GitHub.
// 1) Sube lo pendiente (fotos, descargas, borrados).  2) Baja lo que llegó de otro dispositivo.  3) Une las frases.
import * as datos from "./datos.js";
import * as gh from "./github.js";

let corriendo = null;

export function sincronizar(config, avisar = () => {}) {
  if (!config?.token) return Promise.resolve({ estado: "local" });
  if (corriendo) return corriendo;
  corriendo = hacer(config, avisar).finally(() => { corriendo = null; });
  return corriendo;
}

async function hacer(config, avisar) {
  const api = gh.cliente(config);
  let cambiosLocales = 0;
  avisar({ estado: "subiendo" });

  // --- 1. Subir ---
  const entradas = await datos.todas("entradas");
  for (const e of entradas.filter((x) => x.estado === "pendiente")) {
    let shaFoto = e.shaFoto;
    if (e.foto) {
      const f = await datos.obtener("fotos", e.id);
      if (f && !f.subida) {
        const bytes = new Uint8Array(await f.blob.arrayBuffer());
        shaFoto = await api.escribir(e.foto, gh.aBase64(bytes), `Foto de ${e.id}`, e.shaFoto);
        await datos.poner("fotos", { ...f, subida: true });
      }
    }
    const md = gh.entradaAMarkdown(e);
    const ruta = gh.rutaEntrada(e.id);
    let sha;
    try {
      sha = await api.escribir(ruta, gh.textoABase64(md), `Descarga ${e.id}`, e.sha);
    } catch (err) {
      // El archivo cambió en otro lado o ya existía: se toma su huella actual y se guarda esta versión.
      if (![409, 422].includes(err.estado)) throw err;
      const actual = await api.leerArchivo(ruta);
      sha = await api.escribir(ruta, gh.textoABase64(md), `Descarga ${e.id}`, actual?.sha);
    }
    await datos.poner("entradas", { ...e, sha, shaFoto, estado: "sincronizada" });
  }

  const borradas = await datos.leerMeta("borradas", []);
  const quedan = [];
  for (const b of borradas) {
    try {
      if (b.sha) await api.borrar(gh.rutaEntrada(b.id), b.sha, `Borrar ${b.id}`);
      if (b.foto && b.shaFoto) await api.borrar(b.foto, b.shaFoto, `Borrar foto ${b.id}`);
    } catch (err) {
      if (err.estado !== 404 && err.estado !== 409 && err.estado !== 422) { quedan.push(b); continue; }
    }
  }
  await datos.guardarMeta("borradas", quedan);

  // --- 2. Bajar ---
  const arbol = await api.arbol();
  const remotas = new Map();
  const fotos = new Map();
  for (const a of arbol) {
    const id = gh.idDeRuta(a.ruta);
    if (id) remotas.set(id, a.sha);
    if (a.ruta.startsWith("fotos/")) fotos.set(a.ruta, a.sha);
  }
  const locales = new Map((await datos.todas("entradas")).map((e) => [e.id, e]));
  const porBajar = [...remotas].filter(([id, sha]) => {
    const l = locales.get(id);
    return !l || (l.estado === "sincronizada" && l.sha !== sha);
  });
  let hechas = 0;
  const trabajar = async () => {
    while (porBajar.length) {
      const [id, sha] = porBajar.shift();
      const e = gh.markdownAEntrada(await api.leerTexto(sha));
      if (e?.id) { await datos.poner("entradas", { ...e, sha, estado: "sincronizada", shaFoto: e.foto ? fotos.get(e.foto) : undefined }); cambiosLocales++; }
      hechas++;
      if (hechas % 10 === 0) avisar({ estado: "bajando", hechas });
    }
  };
  await Promise.all(Array.from({ length: 6 }, trabajar));

  // Lo que se borró en otro dispositivo.
  for (const [id, e] of locales) {
    if (e.estado === "sincronizada" && !remotas.has(id)) { await datos.quitar("entradas", id); cambiosLocales++; }
    else if (e.foto && !e.shaFoto && fotos.has(e.foto)) await datos.poner("entradas", { ...e, shaFoto: fotos.get(e.foto) });
  }

  // --- 3. Frases ---
  const remoto = await api.leerArchivo("frases.md");
  const deGitHub = gh.markdownAFrases(remoto?.texto);
  const mias = await datos.todas("frases");
  const quitadas = new Set(mias.filter((f) => f.quitada).map((f) => f.id));
  const unidas = new Map();
  for (const f of [...deGitHub, ...mias]) if (!quitadas.has(f.id) && !f.quitada) unidas.set(f.id, { id: f.id, texto: f.texto, fecha: f.fecha, entradaId: f.entradaId || null });
  const nuevoMd = gh.frasesAMarkdown([...unidas.values()]);
  if (nuevoMd !== (remoto?.texto || "") && (unidas.size || remoto)) {
    await api.escribir("frases.md", gh.textoABase64(nuevoMd), "Frases para mi libro", remoto?.sha);
  }
  const idsAntes = new Set(mias.filter((f) => !f.quitada).map((f) => f.id));
  await datos.vaciar("frases");
  for (const f of unidas.values()) await datos.poner("frases", f);
  if (unidas.size !== idsAntes.size || [...unidas.keys()].some((k) => !idsAntes.has(k))) cambiosLocales++;

  if (!arbol.some((a) => a.ruta === "README.md")) {
    try { await api.escribir("README.md", gh.textoABase64(gh.README), "Bienvenida al diario"); } catch { /* no es grave */ }
  }

  const ahora = new Date().toISOString();
  await datos.guardarMeta("ultimaSincronizacion", ahora);
  return { estado: "ok", cambiosLocales, ahora };
}

/** Trae una foto (de la caché local o de GitHub). */
export async function foto(config, entrada) {
  const local = await datos.obtener("fotos", entrada.id);
  if (local?.blob) return local.blob;
  if (!config?.token || !entrada.foto) return null;
  const blob = await gh.cliente(config).leerBinario(entrada.foto);
  await datos.poner("fotos", { id: entrada.id, blob, subida: true });
  return blob;
}
