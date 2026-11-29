// Datos INVENTADOS para probar la app (modo demostración). No son de nadie.
import { contarPalabras } from "./analisis.js";

const TEXTOS = [
  "Hoy me levanté cansada. Tengo que terminar el curso y siento que no me alcanza el tiempo. Quiero hacerlo bonito, no rápido. Me di cuenta de que cuando me apuro dejo de disfrutar lo que más amo.",
  "No sé por qué me cuesta tanto pedir ayuda. Tengo que aprender a delegar. La verdad es que quiero un negocio que me deje respirar, no uno que me coma la vida.",
  "Gracias por la llamada con mi clienta de hoy. Me dijo que el proceso le cambió la forma de verse. Eso es lo que quiero sembrar: personas que se vean con otros ojos.",
  "me siento abrumada con tantas ideas tengo que escribir el libro tengo que grabar los videos tengo que contestar mensajes y al final del día no hice nada de lo que quería entonces me frustro conmigo misma pero también sé que estoy aprendiendo",
  "Hoy caminé sin el celular. El silencio me ordena la cabeza. Necesito más mañanas así, con café y sin pantallas.",
  "Me da miedo que el lanzamiento no funcione. Y si nadie compra. Y si estoy perdiendo el tiempo. Respiro. Ya no quiero decidir desde el miedo, quiero decidir desde lo que sé que vale.",
  "Una idea para el libro: el cansancio no siempre se cura con descanso, a veces se cura con sentido. Quiero escribir un capítulo sobre eso.",
  "Agradezco a mi familia, a mi casa, a este cuerpo que aguanta tanto. Merezco descansar sin culpa.",
  "Tengo que pagar cuentas, revisar los anuncios y preparar la sesión del jueves. Me preocupa el dinero este mes pero confío en que va a salir.",
  "Hoy entendí que no tengo que tener todo resuelto para empezar. El curso puede salir imperfecto y aun así ayudar a alguien.",
  "Siento que estoy en una etapa de soltar. Soltar el control, soltar la prisa, soltar la idea de que tengo que poder con todo sola.",
  "Me encantó la sesión de hoy. Lloramos, nos reímos y al final ella dijo que se sentía más ligera. Para eso hago esto.",
  "Quiero que el próximo año sea más tranquilo. Menos proyectos, más profundidad. Un libro, un curso, mi familia.",
  "Estoy cansada de compararme en redes. Cada quien va a su ritmo. Mi ritmo también es válido.",
  "me gustaría tener más tiempo para leer y escribir siento que escribir es lo que me devuelve a mí cuando escribo me escucho y cuando me escucho sé qué sigue",
  "Hoy no tengo mucho que decir. Solo que estoy agradecida y un poco cansada. Mañana sigo.",
];

const FRASES_GUARDADAS = [
  "El cansancio no siempre se cura con descanso, a veces se cura con sentido.",
  "Ya no quiero decidir desde el miedo, quiero decidir desde lo que sé que vale.",
];

function rnd(semilla) { let s = semilla; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

export function entradasDemo() {
  const azar = rnd(42);
  const hoy = new Date();
  const out = [];
  for (let dia = 75; dia >= 0; dia--) {
    if (azar() < 0.38) continue;
    const veces = azar() < 0.25 ? 2 : 1;
    for (let v = 0; v < veces; v++) {
      const f = new Date(hoy);
      f.setDate(f.getDate() - dia);
      const hora = [6, 7, 13, 21, 22, 23][Math.floor(azar() * 6)];
      f.setHours(hora, Math.floor(azar() * 60), 0, 0);
      if (f > hoy) continue;
      const texto = TEXTOS[Math.floor(azar() * TEXTOS.length)];
      const tipo = azar() < 0.55 ? "voz" : "texto";
      const id = `demo-${dia}-${v}`;
      out.push({
        id, fecha: f.toISOString(), tipo, texto, palabras: contarPalabras(texto),
        segundosVoz: tipo === "voz" ? Math.round(contarPalabras(texto) / 2.2) : 0,
        animo: ["ligera", "ligera", "igual", "cargada", null][Math.floor(azar() * 5)],
        estado: "local",
      });
    }
  }
  return out;
}

export function frasesDemo() {
  return FRASES_GUARDADAS.map((texto, i) => ({ id: `fdemo-${i}`, texto, fecha: new Date().toISOString(), entradaId: null }));
}

export { TEXTOS };
