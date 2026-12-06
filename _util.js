// Utilidades comunes de las funciones del servidor.
const crypto = require('crypto');

function configured() {
  return !!(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

// Llama a la API REST de Supabase con la clave secreta (solo existe en el servidor).
async function sb(path, { method = 'GET', body, prefer } = {}) {
  const base = process.env.SUPABASE_URL.replace(/\/+$/, '');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const headers = { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' };
  if (prefer) headers.Prefer = prefer;
  const r = await fetch(base + '/rest/v1/' + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text();
  if (!r.ok) throw new Error('Supabase ' + r.status + ': ' + t);
  return t ? JSON.parse(t) : null;
}

// Comparación de contraseñas en tiempo constante. Si la variable no está definida, nunca coincide.
function same(given, expected) {
  if (!expected) return false;
  const h = s => crypto.createHash('sha256').update(String(s || '')).digest();
  return crypto.timingSafeEqual(h(given), h(expected));
}

function body(req) {
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
  return b && typeof b === 'object' ? b : {};
}

const nameOf = r => (r.player1 + ' / ' + r.player2).slice(0, 170);

// Mete una inscripción en la primera plaza libre del cuadro (A1, A2, A3, B1...). Devuelve la plaza o null si está lleno.
async function place(reg) {
  for (let i = 0; i < 4; i++) {
    const used = new Set((await sb('teams?select=grp,pos')).map(t => t.grp + t.pos));
    let slot = null;
    for (const g of 'ABCD') for (let p = 0; p < 3 && !slot; p++) if (!used.has(g + p)) slot = { grp: g, pos: p };
    if (!slot) return null;
    try {
      await sb('teams', { method: 'POST', body: { name: nameOf(reg), grp: slot.grp, pos: slot.pos, registration_id: reg.id }, prefer: 'return=minimal' });
      return slot;
    } catch (e) { /* otra inscripción cogió la plaza a la vez: reintenta */ }
  }
  return null;
}

const wait = ms => new Promise(r => setTimeout(r, ms));

module.exports = { configured, sb, same, body, wait, place, nameOf };
