// Descarga · análisis del texto, todo dentro del dispositivo.
// No usa IA ni internet: cuenta palabras, frases y patrones de lenguaje.

export const normalizar = (s) =>
  (s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

const lista = (s) => new Set(s.trim().split(/\s+/));

// Palabras que no dicen nada del tema (ya sin acentos).
const STOP = lista(`
a al algo algun alguna algunas alguno algunos ante antes aquel aquella aquellas aquello aquellos aqui asi aun aunque
bajo bien cada casi como con contra cual cuales cualquier cuando cuanto cuanta cuantos de del desde donde dos e el ella ellas ello
ellos en entre era eran eres es esa esas ese eso esos esta estaba estaban estado estamos estan estar estas este esto estos estoy
estuve estuvo fue fueron fui ha habia habian haber hace hacia han has hasta hay he hemos hubo la las le les lo los mas me mi mis
mucho mucha muchos muchas muy nada ni no nos nosotros nosotras o os otra otras otro otros para pero poco poca pocos por porque pues
que quien quienes se sea ser si sido sin sino sobre solo son soy su sus tambien tan tanto tanta tantos tantas te ti tiene tienen todo toda todos
todas tu tus u un una unas uno unos usted ustedes y ya yo eh em mmm aja ok okay osea bueno entonces ahi alla aca ahora luego
tipo verdad digamos igual cosa cosas vez veces dia dias hoy ayer manana algo alguien nadie cual mismo misma mismos asi esto
sera seria serian fuera fuese sean siendo tenia tenian tenemos tienes tengo tener tuve tuvo hago hace hacen hacer hice hizo hecho
haciendo dice dijo decir digo dije diciendo puede pueden poder pude pudo podria puedes va van vas voy ir iba fui vamos yendo ver veo vi
visto dar doy da dio dado saber sabia sabe se sabes creo crei creer parece pense pienso estes este estas estamos estuviera
`);

// Verbos y palabras muy comunes que sí cuentan para las frases pero no para la nube.
const COMUNES = lista(`
quiero quieres queria quisiera siento sentir senti necesito necesitas necesitaba puedo debo deberia gusta gustaria
siempre nunca mejor peor bueno buena malo mala gran grande poco nuevo nueva primera primero ultimo ultima ver hora horas
momento tiempo cada todavia aun casa algo menos ademas despues antes mientras aunque sigo seguir solo sola gente persona
personas parte forma manera lado tema temas punto bien mal claro realmente simplemente pues
`);

// Cómo NO debe empezar una frase repetida.
const NO_EMPIEZA = lista(`
el la los las un una unos unas y o e u de del al a en con por para sin sobre entre que pero porque como cuando donde si ni
`);

const TOKEN = /[a-záéíóúüñ]+/gi;
const ES_TAREA = /^(pagar|terminar|crear|llamar|agendar|subir|buscar|coordinar|dar|hacer|enviar|mandar|actualizar|sacar|cancelar|llevar|revisar|comprar|preparar|grabar|editar|publicar|contestar|responder|escribir a|limpiar)\b/;

/** Cuenta palabras de un texto (para el volumen). */
export function contarPalabras(texto) {
  return ((texto || "").match(/[\p{L}\p{N}]+/gu) || []).length;
}

function tokens(texto) {
  const out = [];
  for (const m of (texto || "").matchAll(TOKEN)) {
    const original = m[0];
    out.push({ original, n: normalizar(original) });
  }
  return out;
}

// Parte el texto en tramos que no cruzan oraciones.
function tramos(texto) {
  return (texto || "").split(/[.!?¡¿…;:\n\r]+/).map((t) => t.trim()).filter(Boolean);
}

const esMayusculasTodo = (w) => w.length > 1 && w === w.toUpperCase();
const esCapitalizada = (w) => !esMayusculasTodo(w) && w[0] === w[0].toUpperCase() && w[0] !== w[0].toLowerCase();

/** Palabras con significado, de más a menos repetidas. */
export function nubeDePalabras(textos, max = 32) {
  const conteo = new Map();
  for (const texto of textos) {
    for (const tramo of tramos(texto)) tokens(tramo).forEach(({ original, n }, i) => {
      if (n.length < 3 && n !== "fe") return;
      if (STOP.has(n) || COMUNES.has(n)) return;
      let c = conteo.get(n);
      if (!c) { c = { n, veces: 0, formas: new Map(), mayus: 0, conCaso: 0 }; conteo.set(n, c); }
      c.veces++;
      const forma = original.toLowerCase();
      c.formas.set(forma, (c.formas.get(forma) || 0) + 1);
      // La mayúscula al inicio de una oración no cuenta como nombre propio.
      if (i > 0 && !esMayusculasTodo(original)) { c.conCaso++; if (esCapitalizada(original)) c.mayus++; }
    });
  }
  return [...conteo.values()]
    .sort((a, b) => b.veces - a.veces || a.n.localeCompare(b.n))
    .slice(0, max)
    .map((c) => {
      let palabra = [...c.formas.entries()].sort((a, b) => b[1] - a[1])[0][0];
      // Nombres propios: casi siempre escritos con mayúscula.
      if (c.conCaso >= 2 && c.mayus / c.conCaso > 0.7) palabra = palabra[0].toUpperCase() + palabra.slice(1);
      return { palabra, veces: c.veces };
    });
}

/** Frases de 2 a 3 palabras que se repiten. */
export function frasesRepetidas(textos, max = 8) {
  const conteo = new Map();
  for (const texto of textos) {
    for (const tramo of tramos(texto).flatMap((x) => x.split(","))) {
      const t = tokens(tramo);
      for (let len = 2; len <= 3; len++) {
        for (let i = 0; i + len <= t.length; i++) {
          const g = t.slice(i, i + len);
          if (NO_EMPIEZA.has(g[0].n)) continue;
          if (STOP.has(g[len - 1].n)) continue;
          if (!g.some((x) => !STOP.has(x.n) && x.n.length >= 4)) continue;
          const clave = g.map((x) => x.n).join(" ");
          let c = conteo.get(clave);
          if (!c) { c = { clave, len, veces: 0, forma: g.map((x) => x.original.toLowerCase()).join(" ") }; conteo.set(clave, c); }
          c.veces++;
        }
      }
    }
  }
  const candidatas = [...conteo.values()].filter((c) => c.veces >= (c.len >= 4 ? 3 : 2));
  // Quita las que solo aparecen dentro de una más larga.
  const finales = candidatas.filter((a) => !candidatas.some((b) =>
    b.len > a.len && (" " + b.clave + " ").includes(" " + a.clave + " ") && b.veces >= a.veces * 0.75));
  return finales
    .sort((a, b) => b.veces - a.veces || b.len - a.len)
    .slice(0, max)
    .map((c) => ({ frase: c.forma, veces: c.veces }));
}

// Cómo te hablas: patrones de lenguaje agrupados, sin juicio.
export const DIALOGO = [
  { clave: "exigencia", nombre: "Lo que te exiges", patrones: ["tengo que", "deberia", "debo", "hay que", "tendria que", "me toca"] },
  { clave: "deseo", nombre: "Lo que deseas", patrones: ["quiero", "me gustaria", "ojala", "sueno con", "me encantaria", "quisiera"] },
  { clave: "duda", nombre: "Lo que dudas", patrones: ["no se", "no puedo", "me da miedo", "tengo miedo", "no estoy segura", "me cuesta"] },
  { clave: "siento", nombre: "Lo que sientes", patrones: ["me siento", "siento que", "estoy cansada", "me duele", "me preocupa", "estoy feliz", "me frustra"] },
  { clave: "gratitud", nombre: "Lo que agradeces", patrones: ["gracias", "agradezco", "agradecida", "bendecida", "que bonito", "me encanto"] },
];

export function dialogoInterno(textos) {
  const todo = " " + textos.map((t) => normalizar(t).replace(/[^a-zñ\s]+/g, " ")).join(" \n ").replace(/\s+/g, " ") + " ";
  return DIALOGO.map((g) => {
    const detalle = g.patrones
      .map((p) => ({ patron: p, veces: (todo.match(new RegExp(`(?<=\\s)${p}(?=\\s)`, "g")) || []).length }))
      .filter((d) => d.veces > 0)
      .sort((a, b) => b.veces - a.veces);
    return { clave: g.clave, nombre: g.nombre, total: detalle.reduce((s, d) => s + d.veces, 0), detalle };
  });
}

// Formas con acento para mostrar los patrones.
const BONITO = {
  "deberia": "debería", "tendria que": "tendría que", "me gustaria": "me gustaría", "ojala": "ojalá", "sueno con": "sueño con",
  "me encantaria": "me encantaría", "no se": "no sé", "que bonito": "qué bonito", "me encanto": "me encantó",
};
export const patronBonito = (p) => BONITO[p] || p;

const DISPARADORES = [
  "me di cuenta", "aprendi", "entendi", "la verdad", "lo que mas", "merezco", "elijo", "decido", "siento que", "necesito",
  "a veces", "ya no", "me prometo", "estoy aprendiendo", "no tengo que", "quiero", "soy", "hoy", "gracias", "lo importante",
  "nadie", "me gustaria", "por fin", "confio", "me permito", "suelto",
];

function bonitaFrase(s) {
  let f = s.trim().replace(/^(y|pero|entonces|pues|bueno|o sea|osea)\s+/i, "").replace(/\s+(y|pero|que|porque|entonces)$/i, "");
  if (esMayusculasTodo(f.replace(/[^\p{L}]/gu, ""))) f = f.toLowerCase();
  return f.charAt(0).toUpperCase() + f.slice(1);
}

/** Frases tuyas que podrían brillar (para el libro o para citar). */
export function frasesBrillantes(entradas, max = 6, palabrasTop = []) {
  const top = new Set(palabrasTop.map((p) => normalizar(p)));
  const vistas = new Set();
  const out = [];
  for (const e of entradas) {
    let partes = tramos(e.texto).flatMap((t) => {
      const w = t.split(/\s+/);
      if (w.length <= 26) return [t];
      // Dictado sin puntos: corta en comas y conectores.
      return t.split(/,|\s(?=pero\s|porque\s|entonces\s|y luego\s|aunque\s)/i).map((x) => x.trim()).filter(Boolean);
    });
    for (const p of partes) {
      const palabras = p.split(/\s+/).filter(Boolean);
      if (palabras.length < 5 || palabras.length > 26) continue;
      const n = normalizar(p);
      if (/\d|https?:|www\./.test(n)) continue;
      let puntos = 0;
      if (DISPARADORES.some((d) => n.includes(d))) puntos += 3;
      if (/\b(yo|me|mi|mis|conmigo)\b/.test(n)) puntos += 1;
      if (palabras.length >= 7 && palabras.length <= 18) puntos += 2;
      const toks = tokens(p);
      const conSentido = toks.filter((t) => !STOP.has(t.n)).length;
      if (conSentido / Math.max(1, toks.length) < 0.3) puntos -= 2;
      puntos += Math.min(3, toks.filter((t) => top.has(t.n)).length);
      if (ES_TAREA.test(n)) puntos -= 4;
      const clave = n.replace(/[^a-zñ ]/g, "").replace(/\s+/g, " ").trim();
      if (puntos < 4 || vistas.has(clave)) continue;
      vistas.add(clave);
      out.push({ texto: bonitaFrase(p), puntos, entradaId: e.id, fecha: e.fecha });
    }
  }
  return out.sort((a, b) => b.puntos - a.puntos || (b.fecha > a.fecha ? 1 : -1)).slice(0, max);
}

// ---------- Fechas ----------
export const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "setiembre", "octubre", "noviembre", "diciembre"];
export const MESES_CORTOS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "set", "oct", "nov", "dic"];
export const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
export const DIAS_CORTOS = ["L", "M", "M", "J", "V", "S", "D"];

export function inicioDe(tipo, fecha) {
  const d = new Date(fecha);
  d.setHours(0, 0, 0, 0);
  if (tipo === "semana") d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  if (tipo === "mes") d.setDate(1);
  if (tipo === "anio") { d.setMonth(0); d.setDate(1); }
  return d;
}

export function mover(tipo, inicio, pasos) {
  const d = new Date(inicio);
  if (tipo === "dia") d.setDate(d.getDate() + pasos);
  if (tipo === "semana") d.setDate(d.getDate() + 7 * pasos);
  if (tipo === "mes") d.setMonth(d.getMonth() + pasos);
  if (tipo === "anio") d.setFullYear(d.getFullYear() + pasos);
  return d;
}

export function rango(tipo, fecha) {
  const desde = inicioDe(tipo, fecha);
  return { desde, hasta: mover(tipo, desde, 1) };
}

export function nombreDelRango(tipo, desde) {
  const d = new Date(desde);
  if (tipo === "dia") return `${DIAS[d.getDay()]} ${d.getDate()} de ${MESES[d.getMonth()]}`;
  if (tipo === "semana") {
    const h = new Date(d); h.setDate(h.getDate() + 6);
    return d.getMonth() === h.getMonth()
      ? `Semana del ${d.getDate()} al ${h.getDate()} de ${MESES_CORTOS[h.getMonth()]}`
      : `Semana del ${d.getDate()} ${MESES_CORTOS[d.getMonth()]} al ${h.getDate()} ${MESES_CORTOS[h.getMonth()]}`;
  }
  if (tipo === "mes") return `${MESES[d.getMonth()]} ${d.getFullYear()}`.replace(/^./, (c) => c.toUpperCase());
  return String(d.getFullYear());
}

export const claveDia = (f) => { const d = new Date(f); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

export const PALABRAS_POR_PAGINA = 250;

const FRANJAS = [
  { clave: "madrugada", nombre: "Madrugada", de: 0, a: 6 },
  { clave: "manana", nombre: "Mañana", de: 6, a: 12 },
  { clave: "tarde", nombre: "Tarde", de: 12, a: 19 },
  { clave: "noche", nombre: "Noche", de: 19, a: 24 },
];

/** Todo lo que la app muestra de un periodo. */
export function resumen(entradas, tipo, desde, hasta) {
  const lista = entradas.filter((e) => { const f = new Date(e.fecha); return f >= desde && f < hasta; })
    .sort((a, b) => (a.fecha < b.fecha ? -1 : 1));
  const textos = lista.map((e) => e.texto || "");
  const palabras = lista.reduce((s, e) => s + (e.palabras ?? contarPalabras(e.texto)), 0);
  const segundosVoz = lista.reduce((s, e) => s + (e.segundosVoz || 0), 0);
  const nube = nubeDePalabras(textos);

  // Ritmo: palabras por unidad del periodo.
  let barras = [];
  if (tipo === "semana") {
    barras = Array.from({ length: 7 }, (_, i) => ({ etiqueta: DIAS_CORTOS[i], valor: 0 }));
    for (const e of lista) barras[(new Date(e.fecha).getDay() + 6) % 7].valor += e.palabras || 0;
  } else if (tipo === "mes") {
    const dias = new Date(desde.getFullYear(), desde.getMonth() + 1, 0).getDate();
    barras = Array.from({ length: dias }, (_, i) => ({ etiqueta: String(i + 1), valor: 0 }));
    for (const e of lista) barras[new Date(e.fecha).getDate() - 1].valor += e.palabras || 0;
  } else if (tipo === "anio") {
    barras = MESES_CORTOS.map((m) => ({ etiqueta: m, valor: 0 }));
    for (const e of lista) barras[new Date(e.fecha).getMonth()].valor += e.palabras || 0;
  }

  const porDia = new Map();
  for (const e of lista) porDia.set(claveDia(e.fecha), (porDia.get(claveDia(e.fecha)) || 0) + (e.palabras || 0));
  let diaMasCargado = null;
  for (const [k, v] of porDia) if (!diaMasCargado || v > diaMasCargado.palabras) diaMasCargado = { clave: k, palabras: v };

  const franjas = FRANJAS.map((f) => ({ ...f, veces: 0 }));
  for (const e of lista) { const h = new Date(e.fecha).getHours(); franjas.find((f) => h >= f.de && h < f.a).veces++; }

  const animo = { ligera: 0, igual: 0, cargada: 0 };
  for (const e of lista) if (e.animo && animo[e.animo] !== undefined) animo[e.animo]++;

  return {
    tipo, desde, hasta, entradas: lista,
    descargas: lista.length,
    diasConDescarga: porDia.size,
    palabras,
    paginas: palabras / PALABRAS_POR_PAGINA,
    minutosVoz: Math.round(segundosVoz / 60),
    nube,
    repetidas: frasesRepetidas(textos),
    dialogo: dialogoInterno(textos),
    brillantes: frasesBrillantes(lista, 6, nube.slice(0, 10).map((p) => p.palabra)),
    barras, porDia, diaMasCargado, franjas, animo,
  };
}
