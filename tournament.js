/* Lógica del torneo: la usan la web (navegador) y las funciones de /api (servidor).
   12 parejas -> 4 grupos de 3 (todos contra todos) -> cuartos -> semifinales -> final.
   Solo se guardan las parejas y los marcadores; todo lo demás (clasificaciones, cruces,
   rivales, horarios) se calcula aquí a partir de eso. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TN = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  // ---- AJUSTES QUE PUEDES CAMBIAR ----
  const CFG = {
    start: '10:00',      // hora del primer partido
    matchMinutes: 35,    // minutos por partido (incluye cambio de pareja)
    breakMinutes: 45,    // descanso entre fase de grupos y cuartos
    courts: 4,           // pistas disponibles a la vez
  };
  const GROUPS = ['A', 'B', 'C', 'D'];
  const PAIRS = [[0, 1], [0, 2], [1, 2]]; // partidos de un grupo de 3, por rondas
  // Cuartos: [grupo, puesto, grupo, puesto]
  const QF = [['A', 1, 'B', 2], ['C', 1, 'D', 2], ['B', 1, 'A', 2], ['D', 1, 'C', 2]];

  const toMin = s => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
  const fmt = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  const validScore = (a, b) =>
    Number.isInteger(a) && Number.isInteger(b) && a >= 0 && b >= 0 && a <= 99 && b <= 99 && a !== b;

  function fixtures() {
    const f = [];
    PAIRS.forEach((p, r) => GROUPS.forEach(g => f.push({
      id: 'G' + g + (r + 1), phase: 'group', group: g, round: r + 1,
      a: { t: 'pos', g, p: p[0] }, b: { t: 'pos', g, p: p[1] }, title: 'Grupo ' + g + ' · Ronda ' + (r + 1),
    })));
    QF.forEach((q, i) => f.push({
      id: 'QF' + (i + 1), phase: 'qf', a: { t: 'rank', g: q[0], r: q[1] }, b: { t: 'rank', g: q[2], r: q[3] },
      title: 'Cuartos ' + (i + 1),
    }));
    f.push(
      { id: 'SF1', phase: 'sf', a: { t: 'win', of: 'QF1' }, b: { t: 'win', of: 'QF2' }, title: 'Semifinal 1' },
      { id: 'SF2', phase: 'sf', a: { t: 'win', of: 'QF3' }, b: { t: 'win', of: 'QF4' }, title: 'Semifinal 2' },
      { id: 'F', phase: 'final', a: { t: 'win', of: 'SF1' }, b: { t: 'win', of: 'SF2' }, title: 'Final' }
    );
    return f;
  }

  // Reparte los partidos en horarios y pistas. Cada ronda va en su propio turno,
  // así una pareja nunca juega dos partidos a la vez.
  function schedule(defs) {
    const out = {};
    let slot = 0, extra = 0;
    const batches = [1, 2, 3].map(r => defs.filter(d => d.round === r));
    batches.push(defs.filter(d => d.phase === 'qf'), defs.filter(d => d.phase === 'sf'), defs.filter(d => d.phase === 'final'));
    batches.forEach((b, bi) => {
      if (bi === 3) extra = CFG.breakMinutes;
      for (let i = 0; i < b.length; i += CFG.courts) {
        b.slice(i, i + CFG.courts).forEach((d, j) => {
          out[d.id] = { court: j + 1, min: toMin(CFG.start) + slot * CFG.matchMinutes + extra };
        });
        slot++;
      }
    });
    return out;
  }

  function compute(teams, scores) {
    scores = scores || {};
    const byPos = {};
    teams.forEach(t => { byPos[t.grp + t.pos] = t; });
    const defs = fixtures();
    const sched = schedule(defs);
    const standings = {}, groupDone = {};

    GROUPS.forEach(g => {
      const ts = teams.filter(t => t.grp === g);
      const rows = ts.map(t => ({ team: t, pj: 0, g: 0, p: 0, pf: 0, pc: 0 }));
      let done = 0;
      defs.filter(d => d.group === g).forEach(d => {
        const ta = byPos[g + d.a.p], tb = byPos[g + d.b.p], s = scores[d.id];
        if (!ta || !tb || !s || !validScore(s.a, s.b)) return;
        done++;
        const ra = rows.find(r => r.team.id === ta.id), rb = rows.find(r => r.team.id === tb.id);
        ra.pj++; rb.pj++; ra.pf += s.a; ra.pc += s.b; rb.pf += s.b; rb.pc += s.a;
        if (s.a > s.b) { ra.g++; rb.p++; } else { rb.g++; ra.p++; }
      });
      // Orden: victorias, diferencia de puntos, puntos a favor, nombre
      rows.sort((x, y) => y.g - x.g || (y.pf - y.pc) - (x.pf - x.pc) || y.pf - x.pf || x.team.name.localeCompare(y.team.name));
      standings[g] = rows;
      groupDone[g] = ts.length === 3 && done === 3;
    });

    const res = {}, list = [];
    function resolve(s) {
      if (s.t === 'pos') { const t = byPos[s.g + s.p] || null; return { team: t, label: t ? t.name : 'Plaza libre' }; }
      if (s.t === 'rank') {
        return { team: groupDone[s.g] ? standings[s.g][s.r - 1].team : null, label: s.r + 'º Grupo ' + s.g };
      }
      const r = res[s.of];
      return { team: (r && r.winner) || null, label: 'Ganador ' + (r ? r.title : s.of) };
    }
    defs.forEach(d => {
      const A = resolve(d.a), B = resolve(d.b), sc = scores[d.id];
      const ok = A.team && B.team && sc && validScore(sc.a, sc.b);
      const m = {
        id: d.id, phase: d.phase, group: d.group || null, round: d.round || null, title: d.title,
        a: A.team, b: B.team, labelA: A.label, labelB: B.label,
        score: ok ? { a: sc.a, b: sc.b } : null, done: !!ok,
        winner: ok ? (sc.a > sc.b ? A.team : B.team) : null,
        min: sched[d.id].min, court: sched[d.id].court,
      };
      res[d.id] = m; list.push(m);
    });
    return { matches: list, byId: res, standings, groupDone };
  }

  // Guarda un resultado. Si cambia quién juega un partido posterior, borra ese resultado
  // (por ejemplo, si corriges unos cuartos ya jugados).
  function applyScore(teams, scores, id, a, b) {
    if (!validScore(a, b)) return { error: 'Resultado no válido: números enteros y sin empate.' };
    const before = compute(teams, scores), m = before.byId[id];
    if (!m) return { error: 'Partido desconocido.' };
    if (!m.a || !m.b) return { error: 'Este partido aún no tiene las dos parejas definidas.' };
    const next = Object.assign({}, scores, { [id]: { a, b } });
    const key = x => (x.a ? x.a.id : 0) + '-' + (x.b ? x.b.id : 0);
    const cleared = [];
    for (let guard = 0, changed = true; changed && guard < 10; guard++) {
      changed = false;
      compute(teams, next).matches.forEach(x => {
        if (x.id !== id && next[x.id] && key(x) !== key(before.byId[x.id])) {
          delete next[x.id]; cleared.push(x.id); changed = true;
        }
      });
    }
    return { scores: next, cleared };
  }

  function nextFor(T, teamId) {
    return T.matches
      .filter(m => !m.done && ((m.a && m.a.id === teamId) || (m.b && m.b.id === teamId)))
      .sort((x, y) => x.min - y.min || x.court - y.court)[0] || null;
  }

  function teamStatus(T, t) {
    const f = T.byId.F;
    if (f.done) {
      if (f.winner.id === t.id) return { kind: 'champion' };
      const loser = f.winner === f.a ? f.b : f.a;
      if (loser.id === t.id) return { kind: 'runnerup' };
    }
    const n = nextFor(T, t.id);
    if (n) return { kind: 'next', match: n };
    if (!T.groupDone[t.grp]) return { kind: 'wait' };
    return { kind: 'out' };
  }

  return { CFG, GROUPS, fixtures, compute, applyScore, nextFor, teamStatus, validScore, fmt };
});
