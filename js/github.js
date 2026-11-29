// Descarga · guardado en un repositorio PRIVADO de GitHub.
// Cada descarga es un archivo Markdown: entradas/AAAA/MM/<id>.md
// Las fotos van en fotos/AAAA/MM/<id>.jpg y las frases guardadas en frases.md

const enc = new TextEncoder();
const dec = new TextDecoder();

export function aBase64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export const textoABase64 = (t) => aBase64(enc.encode(t));
export const base64ATexto = (b) => dec.decode(Uint8Array.from(atob(b.replace(/\s/g, "")), (c) => c.charCodeAt(0)));

export class ErrorGitHub extends Error {
  constructor(estado, mensaje) { super(mensaje); this.estado = estado; }
}

export function cliente({ owner, repo, token, rama = "main", api = "https://api.github.com" }) {
  const ruta = (p) => p.split("/").map(encodeURIComponent).join("/");
  const base = `${api.replace(/\/$/, "")}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;

  async function pedir(path, { metodo = "GET", cuerpo, aceptar = "application/vnd.github+json", crudo = false } = {}) {
    let r;
    try {
      r = await fetch(base + path, {
        method: metodo,
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: aceptar,
          "X-GitHub-Api-Version": "2022-11-28",
          ...(cuerpo ? { "Content-Type": "application/json" } : {}),
        },
        body: cuerpo ? JSON.stringify(cuerpo) : undefined,
        cache: "no-store",
      });
    } catch {
      throw new ErrorGitHub(0, "Sin conexión a internet");
    }
    if (!r.ok) {
      let msg = r.statusText;
      try { msg = (await r.json()).message || msg; } catch { /* sin cuerpo */ }
      throw new ErrorGitHub(r.status, msg);
    }
    if (crudo) return r.blob();
    return r.status === 204 ? null : r.json();
  }

  return {
    /** Comprueba la llave y devuelve datos del repositorio. */
    async probar() {
      const info = await pedir("");
      return { privado: info.private, rama: info.default_branch || "main", puedeEscribir: !!info.permissions?.push, nombre: info.full_name };
    },

    /** Lista todos los archivos con su huella (sha). Repositorio vacío → lista vacía. */
    async arbol() {
      try {
        const r = await pedir(`/git/trees/${encodeURIComponent(rama)}?recursive=1`);
        return r.tree.filter((x) => x.type === "blob").map((x) => ({ ruta: x.path, sha: x.sha }));
      } catch (e) {
        if (e.estado === 409 || e.estado === 404) return [];
        throw e;
      }
    },

    async leerTexto(sha) {
      const r = await pedir(`/git/blobs/${sha}`);
      return base64ATexto(r.content);
    },

    async leerArchivo(path) {
      try {
        const r = await pedir(`/contents/${ruta(path)}?ref=${encodeURIComponent(rama)}`);
        return { sha: r.sha, texto: base64ATexto(r.content) };
      } catch (e) {
        if (e.estado === 404) return null;
        throw e;
      }
    },

    async leerBinario(path) {
      return pedir(`/contents/${ruta(path)}?ref=${encodeURIComponent(rama)}`, { aceptar: "application/vnd.github.raw", crudo: true });
    },

    /** Crea o actualiza un archivo. Devuelve el sha nuevo. */
    async escribir(path, contenidoBase64, mensaje, sha) {
      const r = await pedir(`/contents/${ruta(path)}`, {
        metodo: "PUT",
        cuerpo: { message: mensaje, content: contenidoBase64, branch: rama, ...(sha ? { sha } : {}) },
      });
      return r.content.sha;
    },

    async borrar(path, sha, mensaje) {
      await pedir(`/contents/${ruta(path)}`, { metodo: "DELETE", cuerpo: { message: mensaje, sha, branch: rama } });
    },
  };
}

// ---------- Formato de los archivos ----------

export const rutaEntrada = (id) => `entradas/${id.slice(0, 4)}/${id.slice(5, 7)}/${id}.md`;
export const rutaFoto = (id) => `fotos/${id.slice(0, 4)}/${id.slice(5, 7)}/${id}.jpg`;
export const idDeRuta = (path) => (path.match(/^entradas\/\d{4}\/\d{2}\/([^/]+)\.md$/) || [])[1] || null;

export function entradaAMarkdown(e) {
  const campos = {
    id: e.id, fecha: e.fecha, tipo: e.tipo, palabras: e.palabras,
    voz_segundos: e.segundosVoz || 0, animo: e.animo || "", foto: e.foto || "",
  };
  const cabeza = Object.entries(campos).map(([k, v]) => `${k}: ${v}`).join("\n");
  const foto = e.foto ? `\n\n![foto](../../../${e.foto})` : "";
  return `---\n${cabeza}\n---\n\n${(e.texto || "").trim()}${foto}\n`;
}

export function markdownAEntrada(md) {
  const m = md.replace(/\r\n/g, "\n").match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) return null;
  const c = {};
  for (const linea of m[1].split("\n")) {
    const i = linea.indexOf(":");
    if (i > 0) c[linea.slice(0, i).trim()] = linea.slice(i + 1).trim();
  }
  const texto = m[2].replace(/\n*!\[foto\]\([^)]*\)\s*$/, "").trim();
  return {
    id: c.id, fecha: c.fecha, tipo: c.tipo || "texto", texto,
    palabras: Number(c.palabras) || 0, segundosVoz: Number(c.voz_segundos) || 0,
    animo: c.animo || null, foto: c.foto || null,
  };
}

const MESES_CORTOS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "set", "oct", "nov", "dic"];
const fechaCorta = (iso) => { const d = new Date(iso); return `${d.getDate()} ${MESES_CORTOS[d.getMonth()]} ${d.getFullYear()}`; };

export function frasesAMarkdown(frases) {
  const lineas = [...frases]
    .sort((a, b) => (a.fecha < b.fecha ? -1 : 1))
    .map((f) => `- ${f.texto.replace(/\s+/g, " ").trim()} · ${fechaCorta(f.fecha)} <!-- id:${f.id} fecha:${f.fecha}${f.entradaId ? ` entrada:${f.entradaId}` : ""} -->`);
  return `# Frases para mi libro\n\nGuardadas desde Descarga. Cada una salió de tu cabeza.\n\n${lineas.join("\n")}\n`;
}

export function markdownAFrases(md) {
  const out = [];
  for (const linea of (md || "").split(/\r?\n/)) {
    const m = linea.match(/^- (.*) · [^·]*<!-- id:(\S+) fecha:(\S+)(?: entrada:(\S+))? -->\s*$/);
    if (m) out.push({ texto: m[1], id: m[2], fecha: m[3], entradaId: m[4] || null });
  }
  return out;
}

export const README = `# Mi diario de descarga

Repositorio **privado**. Aquí guarda la app *Descarga* todo lo que suelto de mi cabeza.

- \`entradas/\` — una descarga por archivo, ordenadas por año y mes.
- \`fotos/\` — las fotos que acompañan algunas descargas.
- \`frases.md\` — las frases que marqué con ⭐ para un libro o para citar.
`;
