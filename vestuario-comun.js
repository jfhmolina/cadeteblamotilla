// Funciones que comparten index.html y vestuario.html
const HORAS_VOTACION = 24;

// Clave de un jugador dentro de "vestuario" (con letra delante para que Firebase no lo convierta en lista)
const jid = id => "j" + id;
const valores = v => Object.values(v || {}).filter(Boolean);

// Quién jugó: titulares + los que entraron
function quienJugo(p) {
  const ids = new Set(valores(p.titulares));
  valores(p.eventos).forEach(e => { if (e.tipo === "CAMBIO" && e.entraId) ids.add(e.entraId); });
  return [...ids].map(jid);
}

// Solo nombre y dorsal: es lo único de la plantilla que ven los jugadores
function plantillaVestuario(plantilla) {
  const res = {};
  valores(plantilla).filter(j => j.activo !== false)
    .forEach(j => { res[jid(j.id)] = {nombre: j.nombre, dorsal: j.dorsal}; });
  return res;
}

// Abre la votación de un partido ya finalizado. Si ya tenía, no la toca. Devuelve false si no hay a quién votar.
async function abrirVotacion(db, partido, plantilla) {
  const jugaron = quienJugo(partido);
  if (jugaron.length < 2) return false;
  const partidos = (await db.ref("vestuario/partidos").get()).val() || {};
  if (Object.values(partidos).some(x => x.histId === partido.id)) return true;
  const previo = partidos[partido.fecha];
  const mid = !previo || previo.estado === "previo" ? partido.fecha : `${partido.fecha}-${partido.id}`;
  const ahora = Date.now();
  await db.ref("vestuario").update({
    plantilla: plantillaVestuario(plantilla),
    ["partidos/" + mid]: {
      rival: partido.rival || "Rival", fecha: partido.fecha, estado: "votacion", histId: partido.id,
      abierta: ahora, cierra: ahora + HORAS_VOTACION * 3600000,
      jugaron: Object.fromEntries(jugaron.map(i => [i, true]))
    }
  });
  return true;
}
