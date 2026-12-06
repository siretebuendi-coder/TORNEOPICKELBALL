// Guarda un resultado. Exige la contraseña de resultados (RESULTS_PASSWORD) o la del organizador.
const { configured, sb, same, body, wait } = require('./_util');
const TN = require('../public/tournament.js');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido' });
  if (!configured()) return res.status(503).json({ error: 'El servidor aún no está configurado.' });
  const b = body(req);
  if (!same(b.password, process.env.RESULTS_PASSWORD) && !same(b.password, process.env.ORGANIZER_PASSWORD)) {
    await wait(500);
    return res.status(401).json({ error: 'Contraseña incorrecta.' });
  }
  const a = Number(b.a), s = Number(b.b), id = String(b.matchId || '');
  try {
    const [teams, rows] = await Promise.all([sb('teams?select=id,name,grp,pos'), sb('matches?select=id,score_a,score_b')]);
    const old = {};
    rows.forEach(r => { old[r.id] = { a: r.score_a, b: r.score_b }; });
    const r = TN.applyScore(teams, old, id, a, s);
    if (r.error) return res.status(409).json({ error: r.error });
    await sb('matches?on_conflict=id', {
      method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal',
      body: { id, score_a: a, score_b: s, updated_at: new Date().toISOString() },
    });
    if (r.cleared.length) await sb('matches?id=in.(' + r.cleared.join(',') + ')', { method: 'DELETE' });
    res.status(200).json({ ok: true, scores: r.scores, cleared: r.cleared });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'No se pudo guardar el resultado.' });
  }
};
