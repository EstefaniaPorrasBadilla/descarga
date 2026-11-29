// Descarga · almacén local (IndexedDB). Todo se guarda primero aquí,
// así nada se pierde aunque no haya internet.

let db = null;
const ALMACENES = ["entradas", "frases", "fotos", "meta"];

export function abrir(nombre = "descarga") {
  return new Promise((ok, mal) => {
    const req = indexedDB.open(nombre, 1);
    req.onupgradeneeded = () => {
      const d = req.result;
      for (const a of ALMACENES) if (!d.objectStoreNames.contains(a)) d.createObjectStore(a, { keyPath: "id" });
    };
    req.onsuccess = () => { db = req.result; ok(db); };
    req.onerror = () => mal(req.error);
  });
}

function tx(almacen, modo, fn) {
  return new Promise((ok, mal) => {
    const t = db.transaction(almacen, modo);
    const s = t.objectStore(almacen);
    const r = fn(s);
    t.oncomplete = () => ok(r && "result" in r ? r.result : undefined);
    t.onerror = () => mal(t.error);
    t.onabort = () => mal(t.error);
  });
}

export const todas = (a) => tx(a, "readonly", (s) => s.getAll());
export const obtener = (a, id) => tx(a, "readonly", (s) => s.get(id));
export const poner = (a, obj) => tx(a, "readwrite", (s) => s.put(obj));
export const quitar = (a, id) => tx(a, "readwrite", (s) => s.delete(id));
export const vaciar = (a) => tx(a, "readwrite", (s) => s.clear());

export async function leerMeta(clave, porDefecto = null) {
  const r = await obtener("meta", clave);
  return r ? r.valor : porDefecto;
}
export const guardarMeta = (clave, valor) => poner("meta", { id: clave, valor });
