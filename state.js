// Público: parejas del cuadro y resultados. NO incluye teléfonos ni correos.
const { configured, sb } = require('./_util');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!configured()) return res.status(503).json({ error: 'config' });
  try {
    const [teams, rows] = await Promise.all([
      sb('teams?select=id,name,grp,pos&order=grp,pos'),
      sb('matches?select=id,score_a,score_b'),
    ]);
    const scores = {};
    rows.forEach(r => { scores[r.id] = { a: r.score_a, b: r.score_b }; });
    res.status(200).json({ teams, scores });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'db' });
  }
};
