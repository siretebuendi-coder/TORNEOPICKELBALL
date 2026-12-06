// Público: recibe una inscripción y la guarda en Supabase.
const { configured, sb, body, place } = require('./_util');

const CATS = ['Dobles masculino', 'Dobles femenino', 'Dobles mixto'];
const LEVELS = ['Iniciación', 'Intermedio', 'Avanzado'];
const clean = (s, n) => String(s == null ? '' : s).trim().slice(0, n);
const list = x => (Array.isArray(x) ? x.slice(0, 24).map(s => clean(s, 20)).filter(Boolean) : []);

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido' });
  if (!configured()) return res.status(503).json({ error: 'El servidor aún no está configurado.' });
  const b = body(req);
  if (b.website) return res.status(200).json({ ok: true }); // campo trampa para bots

  const row = {
    player1: clean(b.player1, 80), player2: clean(b.player2, 80),
    phone: clean(b.phone, 30), email: clean(b.email, 120),
    category: clean(b.category, 40), level: clean(b.level, 40),
    good: list(b.good), bad: list(b.bad),
  };
  let err = '';
  if (!row.player1 || !row.player2) err = 'Faltan los nombres de la pareja.';
  else if (row.phone.replace(/\D/g, '').length < 9) err = 'Revisa el teléfono.';
  else if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(row.email)) err = 'Revisa el correo.';
  else if (!CATS.includes(row.category) || !LEVELS.includes(row.level)) err = 'Categoría o nivel no válidos.';
  else if (!row.good.length) err = 'Marca al menos un horario que os vaya bien.';
  else if (b.consent !== true) err = 'Hay que aceptar el uso de los datos para organizar el torneo.';
  if (err) return res.status(400).json({ error: err });

  try {
    const saved = await sb('registrations', { method: 'POST', body: row, prefer: 'return=representation' });
    let placed = null;
    try { placed = await place({ id: saved[0].id, player1: row.player1, player2: row.player2 }); } catch (e) { console.error(e); }
    res.status(200).json({ ok: true, placed }); // placed = {grp,pos} o null (lista de espera)
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'No se pudo guardar la inscripción. Inténtalo de nuevo.' });
  }
};
