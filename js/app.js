// Descarga · mi diario de descarga
import * as datos from "./datos.js";
import * as A from "./analisis.js";
import * as gh from "./github.js";
import * as voz from "./voz.js";
import * as fotoUtil from "./foto.js";
import * as qr from "./qr.js";
import { sincronizar, foto as traerFoto } from "./sincronizar.js";
import { entradasDemo, frasesDemo } from "./demo.js";

const VERSION = "1.1.3";
const params = new URLSearchParams(location.search);
const DEMO = params.has("demo");
const API = params.get("api") || "https://api.github.com";
const CLAVE = DEMO ? "descarga-demo." : "descarga.";

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = (n) => Math.round(n).toLocaleString("es-MX");
const fmt1 = (n) => (n < 10 ? n.toFixed(1).replace(".0", "") : fmt(n));
const paginasTxt = (p) => (p < 0.3 ? "un párrafo de libro" : p < 0.75 ? "media página de libro" : p < 1.5 ? "una página de libro" : `${fmt1(p)} páginas de libro`);
const leerLS = (k, d) => { try { return JSON.parse(localStorage.getItem(CLAVE + k)) ?? d; } catch { return d; } };
const guardarLS = (k, v) => { try { localStorage.setItem(CLAVE + k, JSON.stringify(v)); } catch { /* sin almacenamiento */ } };
const quitarLS = (k) => { try { localStorage.removeItem(CLAVE + k); } catch { /* nada */ } };
const hash = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const pad = (n) => String(n).padStart(2, "0");
const hora = (iso) => { const d = new Date(iso); return `${d.getHours()}:${pad(d.getMinutes())}`; };

let entradas = [];
let frases = [];
let config = null;
let ajustes = { nombre: "", idioma: "es-MX" };
let estadoNube = "local";
let errorNube = "";
let errorNubeLargo = "";
let historiaFrase = null;
let periodo = { tipo: "semana", desde: A.inicioDe("semana", new Date()) };
let pestanaCosecha = "frases";
let busqueda = "";
let mostrarHasta = 120;
let fotoActual = null;
let dictado = null;
let segundosVoz = 0;
let huboVoz = false;
let relojVoz = null;
let ultimaGuardada = null;
let ultimaChispa = "";
let entradaAbierta = null;
let sugeridas = [];
let historia = null;
let ultimaSync = 0;

const CHISPAS = [
  "Lo que más me ocupa la cabeza ahorita es…",
  "Hoy me sentí…",
  "Algo que no le he dicho a nadie es…",
  "Me cansa…",
  "Si pudiera soltar una sola cosa hoy, sería…",
  "Lo que sí salió bien hoy fue…",
  "Me da miedo…",
  "Me hace ilusión…",
  "Le diría a la que era yo hace un año…",
  "Necesito…",
  "Lo que estoy evitando es…",
  "Hoy agradezco…",
  "Lo que no depende de mí es…",
  "Me di cuenta de que…",
  "Mi cuerpo me está diciendo…",
  "Una idea que no quiero perder…",
  "Una frase que me gustaría que estuviera en mi próximo libro…",
  "¿Qué haría hoy si no tuviera miedo?",
];

// ---------- Inicio ----------
async function iniciar() {
  const delEnlace = DEMO ? null : tomarEnlaceDeConexion();
  await datos.abrir(DEMO ? "descarga-demo" : "descarga");
  ajustes = { ...ajustes, ...leerLS("ajustes", {}) };
  config = DEMO ? null : leerLS("github", null);
  if (DEMO) {
    $("#aviso-demo").hidden = false;
    $("#aviso-demo").innerHTML = 'Modo demostración · datos inventados · no se guarda en GitHub · <a href="./">Salir</a>';
    if (!(await datos.todas("entradas")).length) {
      for (const e of entradasDemo()) await datos.poner("entradas", e);
      for (const f of frasesDemo()) await datos.poner("frases", f);
    }
    if (!ajustes.nombre) ajustes.nombre = "Ana";
  }
  await recargar();
  const borrador = leerLS("borrador", "");
  if (borrador) $("#texto").value = borrador;
  alEscribir();
  enlazar();
  pintarSoltar();
  pintarNube();
  if (!DEMO && !leerLS("bienvenida", false)) mostrarBienvenida();
  sincronizarAhora();
  if (delEnlace !== null) conectarConCodigo(delEnlace);
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
}

// Si la app se abrió desde el código QR, saca la conexión del enlace y la borra de la barra de direcciones.
function tomarEnlaceDeConexion() {
  if (!location.hash.startsWith("#conectar=")) return null;
  const d = qr.leerEnlace(location.hash);
  history.replaceState(null, "", location.pathname + location.search);
  return d;
}

async function recargar() {
  entradas = await datos.todas("entradas");
  frases = (await datos.todas("frases")).filter((f) => !f.quitada);
}

function isoLocal(d) {
  const off = -d.getTimezoneOffset();
  const s = off >= 0 ? "+" : "-";
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}${s}${pad(Math.floor(Math.abs(off) / 60))}:${pad(Math.abs(off) % 60)}`;
}
const nuevoId = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}-${Math.random().toString(36).slice(2, 6)}`;

// Pregunta dentro de la app y responde true o false. No se usa confirm(): el panel de Claude
// lo bloquea sin mostrar nada y el botón parece roto (ver «protocolo para crear apps»).
function preguntar({ titulo, texto = "", si = "Sí", no = "Cancelar", peligro = false }) {
  const d = $("#d-preguntar");
  if (d.open) d.close();
  $("#pr-titulo").textContent = titulo;
  $("#pr-texto").textContent = texto;
  $("#pr-texto").hidden = !texto;
  $("#pr-si").textContent = si;
  $("#pr-no").textContent = no;
  $("#pr-si").classList.toggle("rojo", peligro);
  d.returnValue = "";
  return new Promise((ok) => {
    d.addEventListener("close", () => ok(d.returnValue === "si"), { once: true });
    d.showModal();
    (peligro ? $("#pr-no") : $("#pr-si")).focus();
  });
}

function aviso(txt, ms = 2600) {
  const a = $("#aviso");
  a.textContent = txt;
  a.classList.add("ver");
  clearTimeout(aviso.t);
  aviso.t = setTimeout(() => a.classList.remove("ver"), ms);
}

// ---------- Vistas ----------
function mostrarVista(v) {
  $$(".vista").forEach((s) => s.classList.toggle("activa", s.id === `v-${v}`));
  $$(".pestanas button").forEach((b) => b.classList.toggle("activo", b.dataset.vista === v));
  if (v === "soltar") pintarSoltar();
  if (v === "mente") pintarMente();
  if (v === "cosecha") pintarCosecha();
  window.scrollTo({ top: 0 });
}
const vistaActual = () => $(".vista.activa").id.slice(2);
function repintar() {
  const v = vistaActual();
  if (v === "mente") pintarMente();
  else if (v === "cosecha") pintarCosecha();
  else pintarSoltar();
  pintarNube();
}

// ---------- Soltar ----------
function saludo() {
  const h = new Date().getHours();
  const base = h < 5 ? "Buenas noches" : h < 12 ? "Buenos días" : h < 19 ? "Buenas tardes" : "Buenas noches";
  return ajustes.nombre ? `${base}, ${ajustes.nombre}.` : `${base}.`;
}

function pintarSoltar() {
  const hoy = new Date();
  $("#hoy-fecha").textContent = `${A.DIAS[hoy.getDay()]} ${hoy.getDate()} de ${A.MESES[hoy.getMonth()]}`;
  $("#hoy-saludo").textContent = `${saludo()} ¿Qué traes en la cabeza?`;

  // Tarjeta de la semana pasada.
  const semanaPasada = A.mover("semana", A.inicioDe("semana", hoy), -1);
  const rs = A.resumen(entradas, "semana", semanaPasada, A.mover("semana", semanaPasada, 1));
  const vista = leerLS("historiaVista", "");
  const t = $("#tarjeta-semana");
  t.hidden = !(rs.descargas > 0 && vista !== A.claveDia(semanaPasada));
  t.dataset.desde = semanaPasada.toISOString();
  $("#tarjeta-semana-txt").textContent = `${A.nombreDelRango("semana", semanaPasada)} · ${fmt(rs.palabras)} palabras`;

  // Hoy y este mes.
  const rh = A.resumen(entradas, "dia", A.inicioDe("dia", hoy), A.mover("dia", A.inicioDe("dia", hoy), 1));
  const rm = A.resumen(entradas, "mes", A.inicioDe("mes", hoy), A.mover("mes", A.inicioDe("mes", hoy), 1));
  const partes = [];
  partes.push(rh.descargas ? `Hoy soltaste ${rh.descargas === 1 ? "una vez" : `${rh.descargas} veces`} · ${fmt(rh.palabras)} palabras` : "Hoy todavía no sueltas nada. Aquí no hay prisa.");
  if (rm.diasConDescarga > 1) partes.push(`Este mes te escuchaste ${rm.diasConDescarga} días`);
  $("#hoy-resumen").innerHTML = partes.map(esc).join("<br>");

  // Eco: una frase guardada, distinta cada día.
  const eco = $("#eco");
  if (frases.length) {
    const f = frases[hash(A.claveDia(hoy)) % frases.length];
    eco.innerHTML = `<small>Una frase tuya</small><p>${esc(f.texto)}</p>`;
    eco.hidden = false;
  } else eco.hidden = true;
}

function alEscribir() {
  const tx = $("#texto");
  const n = A.contarPalabras(tx.value);
  $("#contador").textContent = `${fmt(n)} ${n === 1 ? "palabra" : "palabras"}`;
  $("#btn-soltar").disabled = !tx.value.trim() && !fotoActual;
  tx.style.height = "auto";
  tx.style.height = Math.max(tx.scrollHeight, Math.min(220, Math.max(110, window.innerHeight * 0.2))) + "px";
  if (!DEMO) guardarLS("borrador", tx.value);
  if (tx.value.trim()) $("#despues").hidden = true;
}

function chispa() {
  const tx = $("#texto");
  const opciones = CHISPAS.filter((c) => c !== ultimaChispa);
  const c = opciones[Math.floor(Math.random() * opciones.length)];
  if (!tx.value.trim() || tx.value.trim() === ultimaChispa) tx.value = c + " ";
  else tx.value = tx.value.trimEnd() + "\n\n" + c + " ";
  ultimaChispa = c;
  alEscribir();
  tx.focus();
  tx.setSelectionRange(tx.value.length, tx.value.length);
}

function alternarVoz() {
  if (dictado) { dictado.parar(); return; }
  if (!voz.vozDisponible()) { aviso("Este navegador no tiene dictado. Usa el micrófono de tu teclado.", 4000); return; }
  const tx = $("#texto");
  const inicio = Date.now();
  huboVoz = true;
  dictado = voz.empezar({
    inicial: tx.value,
    idioma: ajustes.idioma,
    alTexto: (t) => { tx.value = t; alEscribir(); },
    alEscuchar: (on, seg) => {
      $("#btn-voz").classList.toggle("escuchando", on);
      $("#btn-voz").setAttribute("aria-label", on ? "Dejar de hablar" : "Hablar");
      clearInterval(relojVoz);
      if (on) {
        const pintar = () => { const s = Math.round((Date.now() - inicio) / 1000); if (!$("#voz-estado").dataset.msg) $("#voz-estado").textContent = `Te escucho… ${Math.floor(s / 60)}:${pad(s % 60)} · toca para pausar`; };
        pintar();
        relojVoz = setInterval(pintar, 1000);
      } else {
        segundosVoz += seg;
        dictado = null;
        if (!$("#voz-estado").dataset.msg) $("#voz-estado").textContent = "";
      }
    },
    alMensaje: (m) => {
      const el = $("#voz-estado");
      el.dataset.msg = m ? "1" : "";
      if (m) el.textContent = m;
    },
  });
}

async function elegirFoto(archivo) {
  if (!archivo) return;
  try {
    fotoActual = await fotoUtil.achicar(archivo);
    $("#foto-img").src = URL.createObjectURL(fotoActual);
    $("#foto-previa").hidden = false;
    alEscribir();
  } catch {
    aviso("No pude abrir esa foto.");
  }
}

async function leerLetra() {
  if (!fotoActual) return;
  const el = $("#voz-estado");
  el.textContent = "Leyendo la letra… (la primera vez tarda un poco)";
  try {
    const texto = await fotoUtil.leerLetra(fotoActual, (p) => { el.textContent = `Leyendo la letra… ${p}%`; });
    if (!texto) { el.textContent = "No encontré letra clara en la foto. Puedes contarla con tu voz."; return; }
    const tx = $("#texto");
    tx.value = (tx.value.trim() ? tx.value.trimEnd() + "\n\n" : "") + texto;
    alEscribir();
    el.textContent = "Listo. Revisa el texto: la letra a mano a veces sale con errores.";
  } catch {
    el.textContent = "No pude leer la foto ahora (necesita internet la primera vez). La foto igual se guarda.";
  }
}

function quitarFoto() {
  fotoActual = null;
  $("#foto-previa").hidden = true;
  $("#in-foto").value = "";
  alEscribir();
}

function volarPalabras(texto) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return Promise.resolve();
  const capa = $("#volando");
  const lienzo = $("#lienzo");
  const palabras = texto.split(/\s+/).filter((w) => w.length > 2).slice(0, 24);
  capa.innerHTML = "";
  palabras.forEach((w, i) => {
    const s = document.createElement("span");
    s.textContent = w.replace(/[.,;:!?¡¿]/g, "");
    s.style.left = `${6 + Math.random() * 64}%`;
    s.style.top = `${18 + Math.random() * 55}%`;
    s.style.fontSize = `${14 + Math.random() * 10}px`;
    s.style.setProperty("--dx", `${Math.round(Math.random() * 80 - 40)}px`);
    s.style.animationDelay = `${i * 40}ms`;
    capa.appendChild(s);
  });
  lienzo.classList.add("soltando");
  return new Promise((ok) => setTimeout(() => {
    ok();
    setTimeout(() => { capa.innerHTML = ""; lienzo.classList.remove("soltando"); }, 1400);
  }, 450));
}

async function soltar() {
  if (dictado) dictado.parar();
  const tx = $("#texto");
  const texto = tx.value.trim();
  if (!texto && !fotoActual) return;
  const ahora = new Date();
  const id = nuevoId(ahora);
  const e = {
    id, fecha: isoLocal(ahora),
    tipo: fotoActual ? "foto" : huboVoz && segundosVoz > 0 ? "voz" : "texto",
    texto, palabras: A.contarPalabras(texto), segundosVoz,
    animo: null, foto: fotoActual ? gh.rutaFoto(id) : null, estado: "pendiente",
  };
  if (fotoActual) await datos.poner("fotos", { id, blob: fotoActual, subida: false });
  await datos.poner("entradas", e);
  await volarPalabras(texto);
  tx.value = "";
  quitarLS("borrador");
  quitarFoto();
  segundosVoz = 0; huboVoz = false; ultimaChispa = "";
  ultimaGuardada = id;
  await recargar();
  alEscribir();
  pintarSoltar();
  const hoy = new Date();
  const rs = A.resumen(entradas, "semana", A.inicioDe("semana", hoy), A.mover("semana", A.inicioDe("semana", hoy), 1));
  $("#despues-cifra").textContent = `Esta semana llevas ${fmt(rs.palabras)} palabras · como ${paginasTxt(rs.paginas)}`;
  $$("#animos button").forEach((b) => b.classList.remove("activo"));
  $("#despues").hidden = false;
  $("#despues").scrollIntoView({ behavior: "smooth", block: "center" });
  $("#voz-estado").textContent = "";
  pintarNube();
  sincronizarAhora();
}

async function ponerAnimo(id, animo) {
  const e = entradas.find((x) => x.id === id);
  if (!e) return;
  await datos.poner("entradas", { ...e, animo, estado: "pendiente" });
  await recargar();
  pintarNube();
  sincronizarAhora();
}

// ---------- GitHub ----------
function pintarNube() {
  const b = $("#btn-nube");
  const pend = entradas.filter((e) => e.estado === "pendiente").length;
  let cls = "", txt;
  if (DEMO) txt = "Demostración";
  else if (!config) txt = "Solo aquí";
  else if (estadoNube === "subiendo") { cls = "subiendo"; txt = "Guardando…"; }
  else if (estadoNube === "error") { cls = "error"; txt = errorNube; }
  else if (pend) { cls = "pendiente"; txt = `${pend} por subir`; }
  else { cls = "ok"; txt = "En GitHub"; }
  b.className = `estado-nube ${cls}`;
  $("#txt-nube").textContent = txt;
  b.setAttribute("aria-label", `Guardado: ${txt}`);
}

function mensajeError(err) {
  if (err.estado === 0) return ["Sin conexión", "Sin internet: lo tuyo está guardado aquí y se sube solo cuando vuelva la conexión."];
  if (err.estado === 401) return ["Revisa la llave", "GitHub no aceptó la llave: puede que haya vencido. Crea una nueva en Ajustes."];
  if (err.estado === 403) return ["Sin permiso", "La llave no puede escribir. En GitHub, en Permissions → Contents, elige «Read and write»."];
  if (err.estado === 404) return ["No encuentro el repo", "No encuentro el repositorio con esa llave. Revisa el usuario y el nombre en Ajustes."];
  return ["No se pudo guardar", `GitHub respondió: ${err.message}`];
}

async function sincronizarAhora(manual = false) {
  if (DEMO || !config) { pintarNube(); if (manual) abrirAjustes(); return; }
  estadoNube = "subiendo";
  pintarNube();
  try {
    const r = await sincronizar(config, () => {});
    estadoNube = "ok";
    ultimaSync = Date.now();
    await recargar();
    if (r.cambiosLocales) repintar();
    if (manual) aviso("Todo está guardado en tu GitHub ✓");
  } catch (err) {
    estadoNube = "error";
    const [corto, largo] = mensajeError(err);
    errorNube = corto;
    errorNubeLargo = largo;
    if (manual || err.estado === 401 || err.estado === 403) aviso(largo, 5000);
  }
  pintarNube();
}

// ---------- Mi mente ----------
function nubeHTML(nube, max = 40, min = 14) {
  if (!nube.length) return "";
  const alto = nube[0].veces, bajo = nube[nube.length - 1].veces;
  const orden = [];
  nube.forEach((w, i) => (i % 2 ? orden.push(w) : orden.unshift(w)));
  return `<div class="nube">${orden.map((w) => {
    const t = alto === bajo ? 0.6 : Math.sqrt((w.veces - bajo) / (alto - bajo));
    return `<span data-c="${1 + (hash(w.palabra) % 5)}" style="font-size:${Math.round(min + t * (max - min))}px" title="${w.veces} veces">${esc(w.palabra)}</span>`;
  }).join("")}</div>`;
}

function barrasSVG(barras, etiquetaCada = 1) {
  const W = 320, H = 132, base = 106, n = barras.length, gap = n > 20 ? 2 : 6;
  const max = Math.max(1, ...barras.map((b) => b.valor));
  const iMax = barras.findIndex((b) => b.valor === max);
  const bw = (W - gap * (n - 1)) / n;
  let s = `<svg class="grafica" viewBox="0 0 ${W} ${H}" role="img" aria-label="Palabras soltadas en el periodo"><defs><linearGradient id="gb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#C25A7C"/><stop offset="1" stop-color="#E7966F"/></linearGradient></defs>`;
  barras.forEach((b, i) => {
    const h = b.valor ? Math.max(4, (b.valor / max) * (base - 20)) : 2;
    const x = i * (bw + gap);
    s += `<rect x="${x.toFixed(1)}" y="${(base - h).toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="${Math.min(4, bw / 2).toFixed(1)}" ${b.valor ? 'fill="url(#gb)"' : 'style="fill:var(--linea)"'}><title>${esc(b.etiqueta)}: ${fmt(b.valor)} palabras</title></rect>`;
    if (n <= 12 || i % etiquetaCada === 0) s += `<text x="${(x + bw / 2).toFixed(1)}" y="${H - 8}" text-anchor="middle">${esc(b.etiqueta)}</text>`;
    if (i === iMax && b.valor) s += `<text x="${(x + bw / 2).toFixed(1)}" y="${(base - h - 5).toFixed(1)}" text-anchor="middle" style="fill:var(--tinta);font-weight:600">${fmt(b.valor)}</text>`;
  });
  return s + "</svg>";
}

const nivel = (v, max) => (v ? Math.min(5, Math.max(1, Math.ceil((v / max) * 5))) : 0);
const leyenda = () => `<div class="leyenda">menos ${[0, 1, 2, 3, 4, 5].map((n) => `<i data-calor="${n}"></i>`).join("")} más</div>`;

function calendarioHTML(r) {
  const d0 = r.desde;
  const dias = new Date(d0.getFullYear(), d0.getMonth() + 1, 0).getDate();
  const offset = (d0.getDay() + 6) % 7;
  const max = Math.max(1, ...r.barras.map((b) => b.valor));
  let h = `<div class="calendario">${A.DIAS_CORTOS.map((d) => `<span class="dsem">${d}</span>`).join("")}`;
  for (let i = 0; i < offset; i++) h += `<i class="vacio-dia"></i>`;
  for (let d = 1; d <= dias; d++) { const v = r.barras[d - 1].valor; h += `<i data-calor="${nivel(v, max)}" title="${d}: ${fmt(v)} palabras">${d}</i>`; }
  return h + `</div>${leyenda()}`;
}

function pixelesHTML(r) {
  const anio = r.desde.getFullYear();
  const max = Math.max(1, ...r.porDia.values());
  let h = `<div class="pixeles">`;
  for (let m = 0; m < 12; m++) {
    const dim = new Date(anio, m + 1, 0).getDate();
    h += `<span class="mes">${A.MESES_CORTOS[m]}</span>`;
    for (let d = 1; d <= 31; d++) {
      if (d > dim) { h += `<i class="no"></i>`; continue; }
      const v = r.porDia.get(`${anio}-${pad(m + 1)}-${pad(d)}`) || 0;
      h += `<i data-calor="${nivel(v, max)}" title="${d} ${A.MESES_CORTOS[m]}: ${fmt(v)} palabras"></i>`;
    }
  }
  return h + `</div>${leyenda()}`;
}

const COLORES_DIALOGO = { exigencia: "#C25A7C", deseo: "#E9B95E", duda: "#6C4F9C", siento: "#E7966F", gratitud: "#4FA27A" };

function notaDialogo(dialogo) {
  const g = Object.fromEntries(dialogo.map((d) => [d.clave, d]));
  const ex = g.exigencia, de = g.deseo;
  if (ex.total >= 3 && ex.total >= de.total * 2) return `Te dijiste «${A.patronBonito(ex.detalle[0].patron)}» más del doble de veces que lo que deseas. Solo es una observación.`;
  if (de.total >= 3 && de.total > ex.total) return "Hablaste más de lo que deseas que de lo que te exiges.";
  if (g.gratitud.total >= 3) return `La gratitud apareció ${g.gratitud.total} veces.`;
  return "";
}

function dialogoHTML(dialogo) {
  const max = Math.max(1, ...dialogo.map((d) => d.total));
  if (!dialogo.some((d) => d.total)) return "";
  const nota = notaDialogo(dialogo);
  return `<div class="tarjeta dialogo"><h3>Cómo te hablas</h3><p class="sub">Las expresiones que más usas cuando sueltas.</p>${dialogo.map((d) => `
    <div class="fila"><strong>${esc(d.nombre)}</strong><span class="num">${d.total}</span>
      <span class="barra"><i style="width:${(d.total / max) * 100}%;background:${COLORES_DIALOGO[d.clave]}"></i></span>
      <span class="ejemplos">${d.detalle.slice(0, 3).map((x) => `«${esc(A.patronBonito(x.patron))}» ×${x.veces}`).join(" · ") || "—"}</span></div>`).join("")}
    ${nota ? `<p class="nota">${esc(nota)}</p>` : ""}</div>`;
}

const ICONO_TIPO = { voz: "🎙️", texto: "✍️", foto: "📷" };
const ICONO_ANIMO = { ligera: "🌬️", igual: "🌤️", cargada: "🌧️" };

function itemEntrada(e, conFecha = false) {
  const d = new Date(e.fecha);
  const cuando = conFecha ? `${A.DIAS[d.getDay()]} ${d.getDate()} · ${hora(e.fecha)}` : hora(e.fecha);
  return `<button type="button" class="item-archivo" data-abrir="${esc(e.id)}">
    <span class="meta">${ICONO_TIPO[e.tipo] || "✍️"} ${esc(cuando)} · ${fmt(e.palabras || 0)} palabras ${e.animo ? ICONO_ANIMO[e.animo] : ""}
      ${e.estado === "pendiente" && config ? '<span class="derecha pend">por subir</span>' : ""}</span>
    <p>${esc(e.texto || (e.foto ? "(foto)" : ""))}</p></button>`;
}

function pintarMente() {
  const { tipo, desde } = periodo;
  const hasta = A.mover(tipo, desde, 1);
  $$("#seg-periodo button").forEach((b) => b.classList.toggle("activo", b.dataset.periodo === tipo));
  $("#nombre-periodo").textContent = A.nombreDelRango(tipo, desde);
  $("#btn-despues").disabled = hasta > new Date();
  const r = A.resumen(entradas, tipo, desde, hasta);
  const cuando = { dia: "este día", semana: "esta semana", mes: "este mes", anio: "este año" }[tipo];
  if (!r.descargas) {
    $("#mente").innerHTML = `<div class="vacio"><h3>Nada por aquí todavía</h3><p>Cuando sueltes algo ${esc(cuando)}, aquí vas a ver lo que tu mente repite.</p></div>`;
    return;
  }
  const paginas = `como ${paginasTxt(r.paginas)}`;
  let h = `<div class="cifras">
    <div class="cifra grande"><b>${fmt(r.palabras)}</b><span>palabras que salieron de tu cabeza · ${paginas}</span></div>
    <div class="cifra"><b>${r.descargas}</b><span>${r.descargas === 1 ? "descarga" : "descargas"}</span></div>
    ${tipo === "dia" ? `<div class="cifra"><b>${r.minutosVoz}</b><span>minutos hablando</span></div>` : `<div class="cifra"><b>${r.diasConDescarga}</b><span>${r.diasConDescarga === 1 ? "día te escuchaste" : "días te escuchaste"}</span></div>`}
  </div>`;
  if (tipo === "semana") h += `<button type="button" class="btn-historia" data-historia="${desde.toISOString()}"><svg><use href="#i-play"/></svg>Ver mi semana como historia</button>`;
  if (tipo === "dia") h += `<h3 class="titulo-seccion">Lo que soltaste</h3>${r.entradas.map((e) => itemEntrada(e)).join("")}`;
  if (tipo === "anio") h += `<div class="tarjeta"><h3>Tu año, día por día</h3><p class="sub">Cada cuadrito es un día. Entre más color, más soltaste.</p>${pixelesHTML(r)}</div>`;
  if (tipo === "mes") h += `<div class="tarjeta"><h3>Tu mes, día por día</h3><p class="sub">Entre más color, más palabras soltaste ese día.</p>${calendarioHTML(r)}</div>`;
  if (r.nube.length >= 3) h += `<div class="tarjeta"><h3>Lo que más ocupó tu cabeza</h3><p class="sub">Entre más grande, más veces lo dijiste ${esc(cuando)}.</p>${nubeHTML(r.nube.slice(0, tipo === "dia" ? 18 : 30))}</div>`;
  if (r.repetidas.length) h += `<div class="tarjeta"><h3>Frases que repites</h3><p class="sub">Tal cual las dices.</p><ul class="repetidas">${r.repetidas.map((x) => `<li><span class="frase">«${esc(x.frase)}»</span><span class="veces">${x.veces} veces</span></li>`).join("")}</ul></div>`;
  h += dialogoHTML(r.dialogo);
  if (tipo === "semana" || tipo === "anio") h += `<div class="tarjeta"><h3>Tu ritmo</h3><p class="sub">Palabras por ${tipo === "semana" ? "día" : "mes"}.</p>${barrasSVG(r.barras)}</div>`;
  if (tipo !== "dia") {
    const topF = Math.max(...r.franjas.map((f) => f.veces));
    h += `<div class="tarjeta"><h3>Cuándo sueltas</h3><p class="sub">Tu momento del día para vaciar la cabeza.</p><div class="franjas">${r.franjas.map((f) => `<div class="${f.veces === topF && f.veces ? "top" : ""}"><b>${f.veces}</b><span>${f.nombre}</span></div>`).join("")}</div></div>`;
  }
  const totalAnimo = r.animo.ligera + r.animo.igual + r.animo.cargada;
  if (totalAnimo) h += `<div class="tarjeta"><h3>Cómo quedaste después</h3><p class="sub">${r.animo.ligera ? `Saliste más ligera ${r.animo.ligera} de ${totalAnimo} veces.` : "Solo cuenta las veces que respondiste."}</p><div class="animo-barras"><div><b>${r.animo.ligera}</b><span>🌬️ Más ligera</span></div><div><b>${r.animo.igual}</b><span>🌤️ Igual</span></div><div><b>${r.animo.cargada}</b><span>🌧️ Cargada</span></div></div></div>`;
  $("#mente").innerHTML = h;
}

// ---------- Historia de la semana ----------
const FONDOS = [
  "linear-gradient(170deg,#2E2A5A,#6C4F9C)",
  "linear-gradient(170deg,#6C4F9C,#C25A7C)",
  "linear-gradient(170deg,#3B2F6B,#2E2A5A 40%,#C25A7C)",
  "linear-gradient(170deg,#C25A7C,#B8613D)",
  "linear-gradient(170deg,#2E2A5A,#C25A7C 70%,#E7966F)",
  "linear-gradient(170deg,#4B3E8A,#9D6AB0)",
  "linear-gradient(170deg,#6C4F9C,#B8613D)",
  "linear-gradient(170deg,#2E2A5A 0%,#6C4F9C 45%,#C25A7C 75%,#B8613D 100%)",
];

function abrirHistoria(desdeISO) {
  const desde = new Date(desdeISO);
  const r = A.resumen(entradas, "semana", desde, A.mover("semana", desde, 1));
  if (!r.descargas) return;
  const L = [];
  L.push(`<p class="antes">${esc(A.nombreDelRango("semana", desde))}</p><p class="enorme">${fmt(r.palabras)}</p>
    <p class="despues-txt">palabras salieron de tu cabeza en ${r.descargas} ${r.descargas === 1 ? "descarga" : "descargas"}. Es como ${paginasTxt(r.paginas)}.</p>`);
  if (r.nube[0]) L.push(`<p class="antes">Tu palabra de la semana</p><p class="enorme">${esc(r.nube[0].palabra)}</p><p class="despues-txt">La dijiste ${r.nube[0].veces} ${r.nube[0].veces === 1 ? "vez" : "veces"}.</p>`);
  if (r.nube.length >= 5) L.push(`<p class="antes">Lo que más ocupó tu cabeza</p>${nubeHTML(r.nube.slice(0, 16), 46, 18)}`);
  const top = [...r.dialogo].sort((a, b) => b.total - a.total)[0];
  if (top?.total) {
    L.push(`<p class="antes">Así te hablaste</p><p class="medio">«${esc(A.patronBonito(top.detalle[0].patron))}»</p><p class="despues-txt">Lo dijiste ${top.detalle[0].veces} ${top.detalle[0].veces === 1 ? "vez" : "veces"}. Está en «${esc(top.nombre.toLowerCase())}».</p>`);
  }
  if (r.repetidas[0]) L.push(`<p class="antes">La frase que más repetiste</p><p class="medio">«${esc(r.repetidas[0].frase)}»</p><p class="despues-txt">${r.repetidas[0].veces} veces.</p>`);
  if (r.diaMasCargado) {
    const d = new Date(r.diaMasCargado.clave + "T12:00:00");
    const f = [...r.franjas].sort((a, b) => b.veces - a.veces)[0];
    L.push(`<p class="antes">Tu momento</p><p class="medio">El ${A.DIAS[d.getDay()]} fue tu día más cargado</p><p class="despues-txt">Soltaste ${fmt(r.diaMasCargado.palabras)} palabras. Y donde más sueltas es en la ${esc(f.nombre.toLowerCase())}.</p>`);
  }
  const brillante = r.brillantes.find((b) => !yaGuardada(b.texto));
  if (brillante) {
    historiaFrase = brillante;
    L.push(`<p class="antes">Una frase tuya</p><blockquote>«${esc(brillante.texto)}»</blockquote><div><button type="button" class="btn-estrella" data-historia-frase="1"><svg><use href="#i-estrella"/></svg>Guardar para mi libro</button></div>`);
  }
  const ta = r.animo.ligera + r.animo.igual + r.animo.cargada;
  L.push(`<p class="antes">Para cerrar</p><p class="medio">${ta && r.animo.ligera ? `Saliste más ligera ${r.animo.ligera} de ${ta} veces.` : "Gracias por escucharte esta semana."}</p><p class="despues-txt">Lo que soltaste ya no tiene que dar vueltas en tu cabeza. Nos vemos la próxima semana.</p>`);
  historia = { laminas: L, i: 0 };
  guardarLS("historiaVista", A.claveDia(desde));
  $("#historia").hidden = false;
  document.body.style.overflow = "hidden";
  pintarLamina();
}

function pintarLamina() {
  const { laminas, i } = historia;
  $("#historia").style.background = FONDOS[i % FONDOS.length];
  $("#historia-barras").innerHTML = laminas.map((_, k) => `<i class="${k <= i ? "hecha" : ""}"></i>`).join("");
  const l = $("#historia-lamina");
  l.innerHTML = laminas[i];
  l.style.animation = "none"; void l.offsetWidth; l.style.animation = "";
}
function pasarLamina(d) {
  if (!historia) return;
  const n = historia.i + d;
  if (n < 0) return;
  if (n >= historia.laminas.length) { cerrarHistoria(); return; }
  historia.i = n;
  pintarLamina();
}
function cerrarHistoria() {
  historia = null;
  $("#historia").hidden = true;
  document.body.style.overflow = "";
  pintarSoltar();
}

// ---------- Cosecha ----------
const yaGuardada = (texto) => frases.some((f) => A.normalizar(f.texto).replace(/[^a-zñ ]/g, "") === A.normalizar(texto).replace(/[^a-zñ ]/g, ""));

async function guardarFrase(texto, entradaId = null) {
  texto = texto.replace(/\s+/g, " ").trim().replace(/^[«"“]+|[»"”]+$/g, "");
  texto = texto.charAt(0).toUpperCase() + texto.slice(1);
  if (yaGuardada(texto)) { aviso("Esa frase ya está en tu cosecha."); return false; }
  await datos.poner("frases", { id: `f-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`, texto, fecha: isoLocal(new Date()), entradaId });
  await recargar();
  aviso("Guardada en Cosecha ⭐");
  sincronizarAhora();
  return true;
}

async function quitarFrase(id) {
  const f = frases.find((x) => x.id === id);
  if (!f) return;
  if (config && !DEMO) await datos.poner("frases", { ...f, quitada: true });
  else await datos.quitar("frases", id);
  await recargar();
  pintarCosecha();
  sincronizarAhora();
}

function pintarCosecha() {
  $$("#seg-cosecha button").forEach((b) => b.classList.toggle("activo", b.dataset.cosecha === pestanaCosecha));
  const c = $("#cosecha");
  if (pestanaCosecha === "frases") {
    const guardadas = [...frases].sort((a, b) => (a.fecha < b.fecha ? 1 : -1));
    const hace = new Date(); hace.setDate(hace.getDate() - 60);
    const recientes = entradas.filter((e) => new Date(e.fecha) >= hace);
    const top = A.nubeDePalabras(recientes.map((e) => e.texto), 10).map((p) => p.palabra);
    sugeridas = A.frasesBrillantes(recientes, 14, top).filter((b) => !yaGuardada(b.texto)).slice(0, 8);
    let h = `<h3 class="titulo-seccion">Para mi libro</h3><p class="sub-seccion">Frases tuyas que marcaste con ⭐.${guardadas.length ? ` Llevas ${guardadas.length}.` : ""}</p>`;
    if (!guardadas.length) h += `<div class="tarjeta"><p class="sub" style="margin:0">Cuando una frase tuya te guste, márcala con ⭐ y aquí se va juntando. Es material para tu próximo libro.</p></div>`;
    h += guardadas.map((f) => `<div class="frase-guardada"><blockquote>${esc(f.texto)}</blockquote><div class="meta">${esc(fechaBonita(f.fecha))}
      <span class="derecha"><button type="button" class="icono-btn" data-copiar-frase="${esc(f.id)}" aria-label="Copiar"><svg><use href="#i-copiar"/></svg></button>
      <button type="button" class="icono-btn" data-quitar-frase="${esc(f.id)}" aria-label="Quitar"><svg><use href="#i-borrar"/></svg></button></span></div></div>`).join("");
    if (guardadas.length > 1) h += `<button type="button" class="btn-secundario" style="width:100%" data-copiar-todas="1"><svg><use href="#i-copiar"/></svg>Copiar todas</button>`;
    h += `<h3 class="titulo-seccion">Frases tuyas que podrían brillar</h3><p class="sub-seccion">Las encontré en lo que soltaste los últimos dos meses. Toca ⭐ para guardarlas.</p>`;
    h += sugeridas.length
      ? `<div class="tarjeta">${sugeridas.map((s, i) => `<div class="sugerida"><p>«${esc(s.texto)}»</p><button type="button" class="btn-estrella" data-estrella="${i}" aria-label="Guardar frase"><svg><use href="#i-estrella"/></svg></button></div>`).join("")}</div>`
      : `<div class="tarjeta"><p class="sub" style="margin:0">Mientras más sueltes, más frases tuyas voy a encontrar aquí.</p></div>`;
    c.innerHTML = h;
  } else {
    const q = A.normalizar(busqueda.trim());
    const lista = [...entradas].filter((e) => !q || A.normalizar(e.texto).includes(q)).sort((a, b) => (a.fecha < b.fecha ? 1 : -1));
    let h = `<label class="buscador"><svg><use href="#i-buscar"/></svg><input id="buscar" type="search" placeholder="Buscar en lo que soltaste" value="${esc(busqueda)}"></label>`;
    if (!lista.length) h += `<div class="vacio"><p>${q ? "No encontré esa palabra." : "Aquí va a quedar todo lo que sueltes."}</p></div>`;
    let mesActual = "";
    for (const e of lista.slice(0, mostrarHasta)) {
      const d = new Date(e.fecha);
      const m = `${A.MESES[d.getMonth()]} ${d.getFullYear()}`;
      if (m !== mesActual) { h += `<h3 class="grupo-mes">${esc(m)}</h3>`; mesActual = m; }
      h += itemEntrada(e, true);
    }
    if (lista.length > mostrarHasta) h += `<button type="button" class="btn-secundario" style="width:100%" data-mas="1">Mostrar más</button>`;
    c.innerHTML = h;
    const inp = $("#buscar");
    if (busqueda) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
  }
}

const fechaBonita = (iso) => { const d = new Date(iso); return `${d.getDate()} de ${A.MESES[d.getMonth()]} de ${d.getFullYear()}`; };

// ---------- Una descarga ----------
async function abrirEntrada(id) {
  const e = entradas.find((x) => x.id === id);
  if (!e) return;
  entradaAbierta = e;
  const d = new Date(e.fecha);
  $("#entrada-fecha").textContent = `${A.DIAS[d.getDay()]} ${d.getDate()} de ${A.MESES[d.getMonth()]} · ${hora(e.fecha)}`;
  $("#entrada-texto").value = e.texto || "";
  $$("#entrada-animos button").forEach((b) => b.classList.toggle("activo", b.dataset.animo === e.animo));
  const img = $("#entrada-foto");
  img.hidden = true;
  if (e.foto) {
    traerFoto(config, e).then((blob) => { if (blob && entradaAbierta?.id === e.id) { img.src = URL.createObjectURL(blob); img.hidden = false; } }).catch(() => {});
  }
  $("#d-entrada").showModal();
}

async function guardarEntrada() {
  const e = entradaAbierta;
  if (!e) return;
  const texto = $("#entrada-texto").value.trim();
  const animo = $("#entrada-animos button.activo")?.dataset.animo || null;
  if (texto !== (e.texto || "") || animo !== (e.animo || null)) {
    await datos.poner("entradas", { ...e, texto, palabras: A.contarPalabras(texto), animo, estado: "pendiente" });
    await recargar();
    aviso("Cambios guardados");
    sincronizarAhora();
  }
  $("#d-entrada").close();
  repintar();
}

async function borrarEntrada() {
  const e = entradaAbierta;
  if (!e) return;
  const borrar = await preguntar({
    titulo: "¿Borrar esta descarga?",
    texto: "Se quita de la app" + (config ? " y de tu repositorio de GitHub." : "."),
    si: "Sí, borrar",
    peligro: true,
  });
  if (!borrar) return;
  if (e.sha) {
    const borradas = await datos.leerMeta("borradas", []);
    borradas.push({ id: e.id, sha: e.sha, foto: e.foto, shaFoto: e.shaFoto });
    await datos.guardarMeta("borradas", borradas);
  }
  await datos.quitar("entradas", e.id);
  await datos.quitar("fotos", e.id);
  await recargar();
  $("#d-entrada").close();
  aviso("Descarga borrada");
  repintar();
  sincronizarAhora();
}

async function estrellaDesdeEntrada() {
  const t = $("#entrada-texto");
  const sel = t.value.slice(t.selectionStart, t.selectionEnd).trim();
  if (A.contarPalabras(sel) < 3) { aviso("Primero selecciona la frase: mantén el dedo sobre una palabra y arrastra.", 4000); return; }
  await guardarFrase(sel, entradaAbierta?.id);
}

// ---------- Ajustes ----------
function abrirAjustes() {
  llenarAjustes();
  if (!$("#d-ajustes").open) $("#d-ajustes").showModal();
}

function llenarAjustes() {
  $("#aj-nombre").value = ajustes.nombre || "";
  $("#aj-idioma").value = ajustes.idioma || "es-MX";
  $("#aj-owner").value = config?.owner || "";
  $("#aj-repo").value = config?.repo || "diario-de-descarga";
  $("#aj-token").value = config?.token || "";
  pintarEstadoGitHub();
  pintarOtroDispositivo();
  $("#aj-version").textContent = `Versión ${VERSION} · ${entradas.length} ${entradas.length === 1 ? "descarga" : "descargas"} en este dispositivo`;
}

// Conectada: puede mostrar su código a otro dispositivo. Sin conectar: puede escanear el de otro.
function pintarOtroDispositivo() {
  $("#aj-qr-bloque").hidden = DEMO || !config;
  $("#aj-escanear-bloque").hidden = DEMO || !!config;
}

async function pintarEstadoGitHub(msg, ok) {
  const el = $("#aj-estado");
  if (msg) { el.className = `estado-github ${ok ? "ok" : "mal"}`; el.textContent = msg; return; }
  if (DEMO) { el.className = "estado-github mal"; el.textContent = "En modo demostración no se guarda nada en GitHub."; return; }
  if (!config) { el.className = "estado-github"; el.textContent = ""; return; }
  const ultima = await datos.leerMeta("ultimaSincronizacion");
  el.className = "estado-github ok";
  el.textContent = `✓ Conectada a ${config.owner}/${config.repo}${ultima ? ` · última vez ${hora(ultima)} del ${new Date(ultima).getDate()} ${A.MESES_CORTOS[new Date(ultima).getMonth()]}` : ""}`;
}

// Prueba la llave, revisa que el repositorio sea privado, guarda la conexión y sube lo pendiente.
async function probarYGuardar(owner, repo, token, api = API) {
  try {
    const info = await gh.cliente({ owner, repo, token, api }).probar();
    if (!info.privado) return { ok: false, mensaje: "Ese repositorio es PÚBLICO: cualquiera podría leerlo. Hazlo privado en GitHub antes de guardar tu diario ahí." };
    config = { owner, repo, token, rama: info.rama, api };
    guardarLS("github", config);
    await sincronizarAhora();
    return estadoNube === "ok" ? { ok: true, nombre: info.nombre } : { ok: false, mensaje: errorNubeLargo };
  } catch (err) {
    return {
      ok: false,
      mensaje: err.estado === 401 ? "GitHub no aceptó la llave. ¿La copiaste completa? ¿Ya venció?"
        : err.estado === 404 ? "No encuentro ese repositorio con esa llave. Revisa el usuario, el nombre y que la llave tenga acceso a ese repositorio."
        : err.estado === 0 ? "Sin conexión a internet." : `GitHub respondió: ${err.message}`,
    };
  }
}

async function conectar() {
  if (DEMO) return;
  const owner = $("#aj-owner").value.trim().replace(/^@/, "");
  const repo = $("#aj-repo").value.trim() || "diario-de-descarga";
  const token = $("#aj-token").value.trim();
  if (!owner || !token) { pintarEstadoGitHub("Falta tu usuario o la llave.", false); return; }
  pintarEstadoGitHub("Probando la conexión…", true);
  const r = await probarYGuardar(owner, repo, token);
  pintarOtroDispositivo();
  pintarEstadoGitHub(r.ok ? `✓ Conectada a ${r.nombre} (privado). Todo está guardado.` : r.mensaje, r.ok);
}

async function desconectar() {
  if (!config) return;
  const seguir = await preguntar({
    titulo: "¿Desconectar GitHub aquí?",
    texto: "Tus descargas siguen aquí y en GitHub; solo dejan de subirse desde este dispositivo.",
    si: "Desconectar",
    peligro: true,
  });
  if (!seguir || !config) return;
  config = null;
  quitarLS("github");
  $("#aj-token").value = "";
  pintarEstadoGitHub();
  pintarOtroDispositivo();
  pintarNube();
}

// ---------- Pasar la conexión a otro dispositivo (código QR) ----------
async function mostrarQR() {
  if (!config) return;
  const caja = $("#qr-caja");
  caja.innerHTML = '<p class="pista">Preparando tu código…</p>';
  $("#d-qr").showModal();
  try {
    const datosQR = { o: config.owner, r: config.repo, t: config.token };
    if (config.api && config.api !== "https://api.github.com") datosQR.a = config.api;
    const svg = await qr.qrSVG(qr.enlaceConexion(location.origin + location.pathname, datosQR));
    if ($("#d-qr").open) caja.innerHTML = svg;
  } catch {
    caja.innerHTML = '<p class="pista">No pude dibujar el código. Revisa tu internet y vuelve a intentarlo.</p>';
  }
}

let apagarCamara = null;
async function abrirEscaner() {
  const estado = $("#esc-estado");
  estado.textContent = "Abriendo la cámara…";
  $("#d-escanear").showModal();
  try {
    const apagar = await qr.escanear($("#esc-video"), (texto) => {
      const d = qr.leerEnlace(texto);
      if (d === null) { estado.textContent = "Ese código no es de Descarga. Apunta al que muestra tu otro dispositivo."; return true; }
      $("#d-escanear").close();
      conectarConCodigo(d);
      return false;
    });
    if (!$("#d-escanear").open) { apagar(); return; }
    apagarCamara = apagar;
    estado.textContent = "Apunta al código. Se lee solo.";
  } catch (err) {
    estado.textContent = err?.name === "NotAllowedError"
      ? "Necesito permiso para usar la cámara. Cierra, vuelve a tocar «Escanear código» y, cuando te pregunte, toca «Permitir»."
      : "No pude abrir la cámara en este dispositivo.";
  }
}

async function conectarConCodigo(d) {
  if (DEMO) return;
  if (!d) { aviso("No pude leer ese código. Vuelve a mostrarlo en tu otro dispositivo y escanéalo otra vez.", 5000); return; }
  if (config && config.owner === d.o && config.repo === d.r && config.token === d.t) { aviso("Este dispositivo ya estaba conectado ✓", 4000); return; }
  const conectarlo = await preguntar({
    titulo: "¿Conectar este dispositivo?",
    texto: `Va a guardar tus descargas en tu repositorio ${d.o}/${d.r}.`,
    si: "Sí, conectar",
  });
  if (!conectarlo) return;
  // Solo en pruebas locales se acepta otra dirección de GitHub dentro del código.
  const api = d.a && /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? d.a : API;
  aviso("Conectando con tu GitHub…", 15000);
  const r = await probarYGuardar(d.o, d.r, d.t, api);
  aviso(r.ok ? "✓ Listo: este dispositivo ya guarda en tu GitHub." : r.mensaje, 6000);
  if ($("#d-ajustes").open) llenarAjustes();
}

function exportar() {
  const lista = [...entradas].sort((a, b) => (a.fecha < b.fecha ? -1 : 1));
  let md = `# Mi diario de descarga\n\nExportado el ${fechaBonita(new Date().toISOString())} · ${lista.length} descargas\n\n`;
  for (const e of lista) {
    const d = new Date(e.fecha);
    md += `## ${A.DIAS[d.getDay()]} ${d.getDate()} de ${A.MESES[d.getMonth()]} de ${d.getFullYear()} · ${hora(e.fecha)}\n\n${e.texto || "(foto)"}\n\n`;
  }
  if (frases.length) md += `# Frases para mi libro\n\n${frases.map((f) => `- ${f.texto}`).join("\n")}\n`;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([md], { type: "text/markdown;charset=utf-8" }));
  a.download = `mi-diario-de-descarga-${A.claveDia(new Date())}.md`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function mostrarBienvenida() {
  const b = document.createElement("div");
  b.className = "bienvenida";
  b.innerHTML = `<div><img src="iconos/icono.svg" alt=""><h1>Tu diario de descarga</h1>
    <ul><li>🎙️ Habla, escribe o toma una foto de lo que traes en la cabeza.</li><li>☁️ Se guarda en tu GitHub privado: lo ves en la compu y en el celular.</li><li>✨ Cada semana te muestro lo que tu mente repite.</li></ul>
    <input id="bv-nombre" placeholder="¿Cómo te llamo?" autocomplete="given-name"><button type="button" id="bv-empezar">Empezar</button></div>`;
  document.body.appendChild(b);
  $("#bv-empezar").onclick = () => {
    ajustes.nombre = $("#bv-nombre").value.trim();
    guardarLS("ajustes", ajustes);
    guardarLS("bienvenida", true);
    b.remove();
    pintarSoltar();
  };
}

// ---------- Eventos ----------
function enlazar() {
  const tx = $("#texto");
  tx.addEventListener("input", alEscribir);
  tx.addEventListener("keydown", (ev) => { if (ev.key === "Enter" && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); soltar(); } });
  $("#btn-chispa").onclick = chispa;
  $("#btn-voz").onclick = alternarVoz;
  $("#btn-soltar").onclick = soltar;
  $("#btn-foto").onclick = () => $("#in-foto").click();
  $("#in-foto").onchange = (ev) => elegirFoto(ev.target.files[0]);
  $("#btn-quitar-foto").onclick = quitarFoto;
  $("#btn-leer-letra").onclick = leerLetra;
  $("#animos").onclick = (ev) => {
    const b = ev.target.closest("[data-animo]");
    if (!b || !ultimaGuardada) return;
    $$("#animos button").forEach((x) => x.classList.toggle("activo", x === b));
    ponerAnimo(ultimaGuardada, b.dataset.animo);
    aviso(b.dataset.animo === "cargada" ? "Gracias por decírtelo. Puedes volver a soltar cuando quieras." : "Anotado 💛");
  };
  $("#tarjeta-semana").onclick = (ev) => abrirHistoria(ev.currentTarget.dataset.desde);
  $("#btn-nube").onclick = () => sincronizarAhora(true);
  $("#btn-ajustes").onclick = abrirAjustes;

  $$(".pestanas button").forEach((b) => (b.onclick = () => mostrarVista(b.dataset.vista)));
  $("#seg-periodo").onclick = (ev) => {
    const b = ev.target.closest("[data-periodo]");
    if (!b) return;
    periodo = { tipo: b.dataset.periodo, desde: A.inicioDe(b.dataset.periodo, new Date()) };
    pintarMente();
  };
  $("#btn-antes").onclick = () => { periodo.desde = A.mover(periodo.tipo, periodo.desde, -1); pintarMente(); };
  $("#btn-despues").onclick = () => { periodo.desde = A.mover(periodo.tipo, periodo.desde, 1); pintarMente(); };
  $("#seg-cosecha").onclick = (ev) => {
    const b = ev.target.closest("[data-cosecha]");
    if (!b) return;
    pestanaCosecha = b.dataset.cosecha;
    pintarCosecha();
  };
  $("#cosecha").addEventListener("input", (ev) => {
    if (ev.target.id !== "buscar") return;
    busqueda = ev.target.value;
    mostrarHasta = 120;
    clearTimeout(enlazar.t);
    enlazar.t = setTimeout(pintarCosecha, 180);
  });

  document.addEventListener("click", async (ev) => {
    const t = ev.target.closest("[data-abrir],[data-historia],[data-estrella],[data-quitar-frase],[data-copiar-frase],[data-copiar-todas],[data-mas],[data-historia-frase]");
    if (!t) return;
    if (t.dataset.abrir) abrirEntrada(t.dataset.abrir);
    else if (t.dataset.historia) abrirHistoria(t.dataset.historia);
    else if (t.dataset.estrella) {
      const s = sugeridas[Number(t.dataset.estrella)];
      if (s && (await guardarFrase(s.texto, s.entradaId))) { t.classList.add("lista"); setTimeout(pintarCosecha, 500); }
    } else if (t.dataset.quitarFrase) quitarFrase(t.dataset.quitarFrase);
    else if (t.dataset.copiarFrase) {
      const f = frases.find((x) => x.id === t.dataset.copiarFrase);
      if (f) { await navigator.clipboard?.writeText(f.texto).catch(() => {}); aviso("Copiada"); }
    } else if (t.dataset.copiarTodas) {
      await navigator.clipboard?.writeText(frases.map((f) => `«${f.texto}»`).join("\n\n")).catch(() => {});
      aviso(`Copiaste ${frases.length} frases`);
    } else if (t.dataset.mas) { mostrarHasta += 120; pintarCosecha(); }
    else if (t.dataset.historiaFrase && historiaFrase) {
      if (await guardarFrase(historiaFrase.texto, historiaFrase.entradaId)) { t.innerHTML = '<svg><use href="#i-estrella"/></svg>Guardada'; t.disabled = true; }
    }
  });

  $("#historia-der").onclick = () => pasarLamina(1);
  $("#historia-izq").onclick = () => pasarLamina(-1);
  $("#historia-cerrar").onclick = cerrarHistoria;
  document.addEventListener("keydown", (ev) => {
    if (!historia) return;
    if (ev.key === "ArrowRight" || ev.key === " ") pasarLamina(1);
    if (ev.key === "ArrowLeft") pasarLamina(-1);
    if (ev.key === "Escape") cerrarHistoria();
  });

  $("#entrada-guardar").onclick = guardarEntrada;
  $("#entrada-borrar").onclick = borrarEntrada;
  $("#entrada-estrella").onclick = estrellaDesdeEntrada;
  $("#entrada-animos").onclick = (ev) => {
    const b = ev.target.closest("[data-animo]");
    if (!b) return;
    const ya = b.classList.contains("activo");
    $$("#entrada-animos button").forEach((x) => x.classList.remove("activo"));
    if (!ya) b.classList.add("activo");
  };
  $("#d-entrada").addEventListener("close", () => { entradaAbierta = null; });

  $("#aj-nombre").oninput = (ev) => { ajustes.nombre = ev.target.value.trim(); guardarLS("ajustes", ajustes); pintarSoltar(); };
  $("#aj-idioma").onchange = (ev) => { ajustes.idioma = ev.target.value; guardarLS("ajustes", ajustes); };
  $("#aj-conectar").onclick = conectar;
  $("#aj-desconectar").onclick = desconectar;
  $("#aj-exportar").onclick = exportar;
  $("#aj-mostrar-qr").onclick = mostrarQR;
  $("#aj-escanear").onclick = abrirEscaner;
  $("#d-qr").addEventListener("close", () => { $("#qr-caja").innerHTML = ""; });
  $("#d-escanear").addEventListener("close", () => { apagarCamara?.(); apagarCamara = null; });

  window.addEventListener("online", () => sincronizarAhora());
  // Si el código se abre con la app ya abierta en esa pestaña, solo cambia el #: no se recarga la página.
  window.addEventListener("hashchange", () => {
    if (DEMO) return;
    const d = tomarEnlaceDeConexion();
    if (d !== null) conectarConCodigo(d);
  });
  document.addEventListener("visibilitychange", () => {
    // Con la app en segundo plano el dictado no funciona: se pausa y el texto se queda.
    if (document.visibilityState === "hidden" && dictado) dictado.parar("Pausé el micrófono porque saliste de la app. Tócalo para seguir: tu texto está aquí.");
    if (document.visibilityState === "visible" && Date.now() - ultimaSync > 30_000) sincronizarAhora();
    if (document.visibilityState === "visible") pintarSoltar();
  });
}

iniciar();
