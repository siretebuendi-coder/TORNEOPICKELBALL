// Zona del organizador (ORGANIZER_PASSWORD): ver inscripciones, mover parejas en el cuadro y borrar datos.
const crypto = require('crypto');
const { configured, sb, same, body, wait, nameOf } = require('./_util');

const KO = ['QF1', 'QF2', 'QF3', 'QF4', 'SF1', 'SF2', 'F'];

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido' });
  if (!configured()) return res.status(503).json({ error: 'El servidor aún no está configurado.' });
  const b = body(req);
  if (!same(b.password, process.env.ORGANIZER_PASSWORD)) {
    await wait(500);
    return res.status(401).json({ error: 'Contraseña incorrecta.' });
  }
  const regsAll = () => sb('registrations?select=*&order=created_at.asc,id.asc');
  const teamsAll = () => sb('teams?select=id,name,grp,pos,registration_id&order=grp,pos');
  // Borra los resultados que dejan de ser válidos al cambiar parejas (grupos afectados + eliminatorias).
  async function clearScores(groups) {
    const ids = new Set(groups.flatMap(g => [1, 2, 3].map(n => 'G' + g + n)).concat(KO));
    const have = (await sb('matches?select=id')).map(m => m.id).filter(id => ids.has(id));
    if (have.length) await sb('matches?id=in.(' + have.join(',') + ')', { method: 'DELETE' });
    return have.length;
  }
  try {
    if (b.action === 'registrations') {
      return res.status(200).json({ registrations: await regsAll(), teams: await teamsAll() });
    }

    if (b.action === 'assign') { // poner (o intercambiar, mover o quitar) una pareja en una plaza
      const g = String(b.grp), p = Number(b.pos);
      if (!/^[ABCD]$/.test(g) || ![0, 1, 2].includes(p)) return res.status(400).json({ error: 'Plaza no válida.' });
      const teams = await teamsAll();
      const T = teams.find(t => t.grp === g && t.pos === p);
      const touched = new Set([g]);
      if (b.registration_id == null || b.registration_id === '') {
        if (T) await sb('teams?id=eq.' + T.id, { method: 'DELETE' });
      } else {
        const rid = Number(b.registration_id);
        if (!Number.isInteger(rid)) return res.status(400).json({ error: 'Pareja no válida.' });
        const found = await sb('registrations?select=id,player1,player2&id=eq.' + rid);
        if (!found.length) return res.status(404).json({ error: 'No existe esa inscripción.' });
        const name = nameOf(found[0]);
        const S = teams.find(t => t.registration_id === rid);
        if (S && T && S.id === T.id) return res.status(200).json({ ok: true, cleared: 0 });
        if (T && S) { // intercambio entre dos plazas
          await sb('teams?id=eq.' + T.id, { method: 'PATCH', body: { name, registration_id: rid } });
          await sb('teams?id=eq.' + S.id, { method: 'PATCH', body: { name: T.name, registration_id: T.registration_id } });
          touched.add(S.grp);
        } else if (T) { // sustituye a quien estuviera (pasa a lista de espera)
          await sb('teams?id=eq.' + T.id, { method: 'PATCH', body: { name, registration_id: rid } });
        } else if (S) { // la mueve a una plaza libre
          await sb('teams?id=eq.' + S.id, { method: 'PATCH', body: { grp: g, pos: p } });
          touched.add(S.grp);
        } else {
          await sb('teams', { method: 'POST', body: { name, grp: g, pos: p, registration_id: rid }, prefer: 'return=minimal' });
        }
      }
      return res.status(200).json({ ok: true, cleared: await clearScores([...touched]) });
    }

    if (b.action === 'fill') { // mete en plazas libres a quien esté en lista de espera, por orden de inscripción
      const [regs, teams] = await Promise.all([regsAll(), teamsAll()]);
      const placed = new Set(teams.map(t => t.registration_id)), used = new Set(teams.map(t => t.grp + t.pos));
      const free = [];
      for (const g of 'ABCD') for (let p = 0; p < 3; p++) if (!used.has(g + p)) free.push({ grp: g, pos: p });
      const rows = regs.filter(r => !placed.has(r.id)).slice(0, free.length)
        .map((r, i) => ({ name: nameOf(r), grp: free[i].grp, pos: free[i].pos, registration_id: r.id }));
      if (rows.length) await sb('teams', { method: 'POST', body: rows, prefer: 'return=minimal' });
      return res.status(200).json({ ok: true });
    }

    if (b.action === 'draw') { // sorteo al azar: rehace todo el cuadro con las primeras 12 inscripciones mezcladas
      const regs = await regsAll();
      for (let i = regs.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [regs[i], regs[j]] = [regs[j], regs[i]]; }
      await sb('matches?id=not.is.null', { method: 'DELETE' });
      await sb('teams?id=gt.0', { method: 'DELETE' });
      const rows = regs.slice(0, 12).map((r, i) => ({ name: nameOf(r), grp: 'ABCD'[Math.floor(i / 3)], pos: i % 3, registration_id: r.id }));
      if (rows.length) await sb('teams', { method: 'POST', body: rows, prefer: 'return=minimal' });
      return res.status(200).json({ ok: true });
    }
    if (b.action === 'reset_results') {
      await sb('matches?id=not.is.null', { method: 'DELETE' });
      return res.status(200).json({ ok: true });
    }
    if (b.action === 'reset_bracket') { // vacía el cuadro (las inscripciones se mantienen)
      await sb('matches?id=not.is.null', { method: 'DELETE' });
      await sb('teams?id=gt.0', { method: 'DELETE' });
      return res.status(200).json({ ok: true });
    }
    return res.status(400).json({ error: 'Acción desconocida.' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Error del servidor.' });
  }
};
