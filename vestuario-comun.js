// Funciones que comparten index.html y vestuario.html
const HORAS_VOTACION = 48;

// Clave de un jugador dentro de "vestuario" (con letra delante para que Firebase no lo convierta en lista)
const jid = id => "j" + id;
const valores = v => Object.values(v || {}).filter(Boolean);

// Quién jugó: titulares + los que entraron
function quienJugo(p) {
  const ids = new Set(valores(p.titulares));
  valores(p.eventos).forEach(e => { if (e.tipo === "CAMBIO" && e.entraId) ids.add(e.entraId); });
  return [...ids].map(jid);
}

// "La Motilla B 2 - 1 Rival", con el equipo local primero
function tituloResultado(p) {
  const rival = p.rival || "Rival", favor = p.golesFavor || 0, contra = p.golesRival || 0;
  return p.condicion === "Visitante" ? `${rival} ${contra} - ${favor} La Motilla B` : `La Motilla B ${favor} - ${contra} ${rival}`;
}

// Los amistosos no cuentan en las estadísticas de la temporada ni en los puntos del Vestuario
const esAmistoso = p => !!p && p.amistoso === true;
const sumaPuntos = porPartido => Object.values(porPartido || {}).reduce((a, x) => a + (x.amistoso ? 0 : x.total), 0);

// "2026-10-03" -> "03/10"
const diaMes = f => String(f || "").split("-").slice(1, 3).reverse().join("/");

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
      rival: partido.rival || "Rival", titulo: tituloResultado(partido), amistoso: esAmistoso(partido), fecha: partido.fecha, estado: "votacion", histId: partido.id,
      abierta: ahora, cierra: ahora + HORAS_VOTACION * 3600000,
      jugaron: Object.fromEntries(jugaron.map(i => [i, true]))
    }
  });
  return true;
}

// Borra una votación y descuenta los puntos que dio
async function borrarVotacion(db, mid){
  const cambios = {["partidos/" + mid]: null, ["votos/" + mid]: null, ["onces/" + mid]: null};
  for (const [u, s] of Object.entries((await db.ref("vestuario/puntos").get()).val() || {})) {
    if (!s.porPartido?.[mid]) continue;
    const {[mid]: _, ...porPartido} = s.porPartido;
    const quedan = Object.keys(porPartido), total = sumaPuntos(porPartido);
    cambios["puntos/" + u] = quedan.length ? {nombre: s.nombre, porPartido, total} : null;
    cambios["ranking/" + u] = quedan.length ? {nombre: s.nombre, total} : null;
  }
  await db.ref("vestuario").update(cambios);
}

// Borra la votación de un partido del historial, si la tiene
async function borrarVotacionDePartido(db, histId) {
  const partidos = (await db.ref("vestuario/partidos").get()).val() || {};
  for (const mid in partidos) if (partidos[mid].histId === histId) await borrarVotacion(db, mid);
}

// Al cambiar un partido entre temporada y amistoso, sus puntos dejan de contar o vuelven a contar
async function marcarVotacionAmistosa(db, histId, amistoso) {
  const partidos = (await db.ref("vestuario/partidos").get()).val() || {};
  const mids = Object.keys(partidos).filter(m => partidos[m].histId === histId);
  if (!mids.length) return;
  const cambios = {};
  mids.forEach(m => { cambios["partidos/" + m + "/amistoso"] = amistoso; });
  for (const [u, s] of Object.entries((await db.ref("vestuario/puntos").get()).val() || {})) {
    const suyos = mids.filter(m => s.porPartido?.[m]);
    if (!suyos.length) continue;
    suyos.forEach(m => { s.porPartido[m].amistoso = amistoso; });
    s.total = sumaPuntos(s.porPartido);
    cambios["puntos/" + u] = s;
    cambios["ranking/" + u] = {nombre: s.nombre, total: s.total};
  }
  await db.ref("vestuario").update(cambios);
}
