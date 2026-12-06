/* Interfaz de la web del torneo. Todo el texto de usuarios se pinta con textContent (sin innerHTML)
   para que nadie pueda inyectar código con su nombre. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const h = (tag, attrs, ...kids) => {
    const e = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([k, v]) => {
      if (k === 'class') e.className = v;
      else if (k.slice(0, 2) === 'on') e[k] = v;
      else if (v !== false && v != null) e.setAttribute(k, v);
    });
    e.append(...kids.flat().filter(x => x != null && x !== false));
    return e;
  };
  const store = {
    get(k, s) { try { return (s ? sessionStorage : localStorage).getItem(k); } catch (e) { return null; } },
    set(k, v, s) { try { (s ? sessionStorage : localStorage).setItem(k, v); } catch (e) {} },
    del(k, s) { try { (s ? sessionStorage : localStorage).removeItem(k); } catch (e) {} },
  };
  const post = async (url, data) => {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
    const d = await r.json().catch(() => ({}));
    return { ok: r.ok, status: r.status, d };
  };

  // ---------- Datos de ejemplo (modo demo) ----------
  function demoState() {
    let sc = {}, tm = [];
    try { sc = JSON.parse(store.get('pk_demo')) || {}; } catch (e) {}
    try { tm = JSON.parse(store.get('pk_demo_t')) || []; } catch (e) {}
    return { teams: tm, scores: sc, demo: true };
  }
  function demoPlace(name) {
    const used = new Set(S.teams.map(t => t.grp + t.pos));
    for (const g of TN.GROUPS) for (let p = 0; p < 3; p++) if (!used.has(g + p)) {
      S.teams.push({ id: Math.max(0, ...S.teams.map(t => t.id)) + 1, name, grp: g, pos: p });
      store.set('pk_demo_t', JSON.stringify(S.teams));
      return { grp: g, pos: p };
    }
    return null;
  }

  let S = { teams: [], scores: {}, demo: false };
  let view = 'grupos', mineId = null, cur = null, admPwd = '';

  async function load() {
    const force = /[?&]demo=1/.test(location.search);
    if (!force && location.protocol !== 'file:') {
      try {
        const r = await fetch('/api/state', { cache: 'no-store' });
        if (r.ok) {
          const d = await r.json();
          if (Array.isArray(d.teams)) { S = { teams: d.teams, scores: d.scores || {}, demo: false }; render(); return; }
        }
      } catch (e) { /* sin servidor: modo demo */ }
    }
    S = demoState();
    render();
  }

  // ---------- Pintar cuadros ----------
  const opp = (m, id) => {
    const o = m.a && m.a.id === id ? { t: m.b, l: m.labelB } : { t: m.a, l: m.labelA };
    return o.t ? o.t.name : o.l + ' (por determinar)';
  };

  function matchCard(m) {
    const row = (team, label, win, pts) => h('div', { class: 'tm' + (win ? ' w' : '') + (team ? '' : ' tbd') },
      h('span', {}, team ? team.name : label), h('b', {}, pts == null ? '' : String(pts)));
    return h('div', { class: 'mc' },
      h('div', { class: 'mh' }, h('span', {}, m.title), h('span', {}, TN.fmt(m.min) + ' · Pista ' + m.court)),
      row(m.a, m.labelA, m.done && m.winner === m.a, m.score ? m.score.a : null),
      row(m.b, m.labelB, m.done && m.winner === m.b, m.score ? m.score.b : null),
      m.a && m.b
        ? h('button', { class: 'edit', type: 'button', onclick: () => openScore(m) }, m.done ? 'Corregir resultado' : 'Poner resultado')
        : h('div', { class: 'hint' }, m.phase === 'group' ? 'Esperando a que se inscriban las parejas' : 'Se definirá cuando terminen los partidos previos'));
  }

  function viewGroups(T) {
    return h('div', { class: 'gg' }, TN.GROUPS.map(g => h('div', { class: 'gc' },
      h('h3', {}, 'Grupo ' + g),
      h('table', { class: 'st' },
        h('tr', {}, ['Pareja', 'PJ', 'G', 'P', '+/−'].map(t => h('th', {}, t))),
        T.standings[g].map((r, i) => h('tr', { class: T.groupDone[g] && i < 2 ? 'q' : '' },
          h('td', {}, r.team.name), h('td', {}, String(r.pj)), h('td', {}, String(r.g)), h('td', {}, String(r.p)),
          h('td', {}, (r.pf - r.pc > 0 ? '+' : '') + (r.pf - r.pc)))),
        Array.from({ length: 3 - T.standings[g].length }, () => h('tr', { class: 'free' },
          h('td', {}, 'Plaza libre'), h('td', {}, '–'), h('td', {}, '–'), h('td', {}, '–'), h('td', {}, '–')))),
      T.groupDone[g] ? h('p', { class: 'hint' }, 'Clasificadas a cuartos: 1º y 2º.') : h('p', { class: 'hint' }, 'Pasan a cuartos las 2 primeras.'),
      T.matches.filter(m => m.group === g).map(matchCard))));
  }

  function viewKnockout(T) {
    const col = (title, phase) => h('div', {}, h('h3', {}, title), T.matches.filter(m => m.phase === phase).map(matchCard));
    return h('div', { class: 'ko' }, col('Cuartos de final', 'qf'), col('Semifinales', 'sf'), col('Final', 'final'));
  }

  function statusBox(T, t) {
    const st = TN.teamStatus(T, t), box = h('div', { class: 'msg' });
    box.append(h('h3', {}, t.name), h('p', { class: 'hint' }, 'Grupo ' + t.grp));
    if (st.kind === 'champion') box.append(h('p', {}, '🏆 ¡Campeones del torneo!'));
    else if (st.kind === 'runnerup') box.append(h('p', {}, '🥈 Subcampeones. ¡Gran torneo!'));
    else if (st.kind === 'out') box.append(h('p', {}, 'Eliminados. ¡Gracias por jugar!'));
    else if (st.kind === 'wait') box.append(h('p', {}, 'Habéis terminado vuestros partidos del grupo. Esperad a que acaben los demás para conocer el cruce.'));
    else {
      const m = st.match;
      box.append(h('p', {}, h('b', {}, 'Próximo partido: '), m.title), h('p', {}, '🕒 ' + TN.fmt(m.min) + ' · Pista ' + m.court),
        h('p', {}, 'Rival: ' + opp(m, t.id)));
    }
    const mine = T.matches.filter(m => m.done && (m.a.id === t.id || m.b.id === t.id));
    if (mine.length) box.append(h('p', { class: 'hint', style: 'margin-top:10px' }, 'Vuestros resultados'),
      ...mine.map(m => h('p', {}, m.title + ': ' + m.a.name + ' ' + m.score.a + '–' + m.score.b + ' ' + m.b.name)));
    return box;
  }

  function viewMine(T) {
    const sorted = S.teams.slice().sort((a, b) => a.name.localeCompare(b.name));
    if (!S.teams.length) return h('div', { class: 'msg' }, 'Todavía no hay parejas inscritas.');
    const sel = h('select', { class: 'pick', 'aria-label': 'Elige tu pareja' }, h('option', { value: '' }, 'Elige tu pareja…'),
      sorted.map(t => h('option', { value: String(t.id) }, t.name)));
    const out = h('div');
    const show = () => {
      mineId = sel.value ? Number(sel.value) : null;
      out.textContent = '';
      const t = S.teams.find(x => x.id === mineId);
      if (t) out.append(statusBox(T, t));
    };
    if (mineId) sel.value = String(mineId);
    sel.onchange = show; show();
    return h('div', {}, sel, out);
  }

  function render() {
    const bar = $('demoBar');
    if (S.demo) {
      bar.hidden = false;
      bar.textContent = 'MODO DEMOSTRACIÓN · Datos de ejemplo guardados solo en este navegador · No se envían inscripciones reales' +
        (location.protocol === 'file:' ? ' · Contraseña de resultados de prueba: 1234' : '');
      bar.append(' · ', h('a', { href: '#', style: 'color:inherit', onclick: e => { e.preventDefault(); store.del('pk_demo'); store.del('pk_demo_t'); S = demoState(); render(); } }, 'Reiniciar demo'));
    } else bar.hidden = true;

    // Programa (horarios calculados)
    const T0 = TN.compute([], {});
    const at = f => T0.matches.filter(f).map(m => m.min);
    const g = at(m => m.phase === 'group'), ts = [...new Set(g)].sort((a, b) => a - b);
    $('tl').textContent = '';
    $('tl').append(
      h('div', {}, h('b', {}, TN.fmt(ts[0])), 'Fase de grupos (3 rondas: ' + ts.map(TN.fmt).join(' · ') + ')'),
      h('div', {}, h('b', {}, TN.fmt(at(m => m.phase === 'qf')[0])), 'Cuartos de final'),
      h('div', {}, h('b', {}, TN.fmt(at(m => m.phase === 'sf')[0])), 'Semifinales'),
      h('div', {}, h('b', {}, TN.fmt(at(m => m.phase === 'final')[0])), 'Final'));
    $('tlNote').textContent = 'Horario orientativo con ' + TN.CFG.courts + ' pistas. La organización confirmará la fecha y los horarios definitivos.';

    const v = $('view');
    v.textContent = '';
    const T = TN.compute(S.teams, S.scores);
    if (view === 'grupos') v.append(h('p', { class: 'hint', style: 'margin-bottom:14px' }, S.teams.length + ' de 12 parejas inscritas. Las parejas aparecen aquí según se inscriben.'));
    v.append(view === 'grupos' ? viewGroups(T) : view === 'elim' ? viewKnockout(T) : viewMine(T));
  }

  document.querySelectorAll('#tabs button').forEach(b => {
    b.onclick = () => {
      view = b.dataset.v;
      document.querySelectorAll('#tabs button').forEach(x => x.classList.toggle('on', x === b));
      render();
    };
  });

  // ---------- Anotar resultados ----------
  function openScore(m) {
    cur = m;
    $('sTitle').textContent = m.title;
    $('sSub').textContent = TN.fmt(m.min) + ' · Pista ' + m.court;
    $('sa').textContent = m.a.name; $('sb').textContent = m.b.name;
    $('inA').value = m.score ? m.score.a : ''; $('inB').value = m.score ? m.score.b : '';
    $('pw').value = store.get('rp', true) || '';
    $('sErr').textContent = '';
    $('dScore').showModal();
  }
  $('sCancel').onclick = () => $('dScore').close();

  $('sSave').onclick = async () => {
    const err = t => { $('sErr').textContent = t; };
    if ($('inA').value === '' || $('inB').value === '') return err('Escribe los dos marcadores.');
    const a = Number($('inA').value), b = Number($('inB').value), pw = $('pw').value;
    const r = TN.applyScore(S.teams, S.scores, cur.id, a, b);
    if (r.error) return err(r.error);
    $('sSave').disabled = true;
    try {
      if (S.demo) {
        if (pw !== '1234') return err('Contraseña incorrecta.');
        S.scores = r.scores; store.set('pk_demo', JSON.stringify(S.scores));
      } else {
        const res = await post('/api/score', { password: pw, matchId: cur.id, a, b });
        if (res.status === 401) { store.del('rp', true); return err('Contraseña incorrecta.'); }
        if (!res.ok) return err(res.d.error || 'No se pudo guardar. Inténtalo de nuevo.');
        S.scores = res.d.scores; store.set('rp', pw, true);
      }
    } catch (e) { return err('Sin conexión. Inténtalo de nuevo.'); }
    finally { $('sSave').disabled = false; }
    $('dScore').close();
    render();
    showResult(cur.id, r.cleared);
  };

  function showResult(id, cleared) {
    const T = TN.compute(S.teams, S.scores), m = T.byId[id], body = $('rBody');
    body.textContent = '';
    body.append(h('p', {}, m.title + ': ' + m.a.name + ' ' + m.score.a + '–' + m.score.b + ' ' + m.b.name));
    [m.winner, m.winner === m.a ? m.b : m.a].forEach((t, i) => {
      const st = TN.teamStatus(T, t);
      const txt = st.kind === 'champion' ? '🏆 ¡Campeones del torneo!'
        : st.kind === 'runnerup' ? '🥈 Subcampeones.'
        : st.kind === 'out' ? 'Eliminados. ¡Gracias por jugar!'
        : st.kind === 'wait' ? 'Esperad a que terminen los demás partidos del grupo para conocer el cruce.'
        : 'Siguiente: ' + st.match.title + ' a las ' + TN.fmt(st.match.min) + ' en la Pista ' + st.match.court + ' · Rival: ' + opp(st.match, t.id);
      body.append(h('p', {}, h('b', {}, (i === 0 ? '🎉 Ganan ' : 'Pierden ') + t.name + '. '), txt));
    });
    if (cleared.length) body.append(h('p', { class: 'hint' }, 'Se han borrado resultados posteriores que dependían de este: ' + cleared.join(', ') + '.'));
    $('dRes').showModal();
  }
  $('rOk').onclick = () => $('dRes').close();

  // ---------- Inscripción ----------
  const txt = ['Sin marcar', '✓ Nos va bien', '✕ Nos va mal'], steps = document.querySelectorAll('.step');
  for (let i = 9; i < 21; i++) {
    const p = n => String(n).padStart(2, '0'), b = h('button', { type: 'button', class: 'slot' });
    b.dataset.s = 0; b.dataset.h = p(i) + ':00–' + p(i + 1) + ':00';
    const draw = () => { b.textContent = ''; b.append(b.dataset.h, h('small', {}, txt[b.dataset.s])); };
    b.onclick = () => { b.dataset.s = (+b.dataset.s + 1) % 3; draw(); };
    draw(); $('slots').append(b);
  }
  const go = n => { steps.forEach((s, i) => s.classList.toggle('on', i === n)); $('bar').style.width = (n + 1) * 33.4 + '%'; $('err').textContent = ''; };
  const pick = s => [...document.querySelectorAll('.slot[data-s="' + s + '"]')].map(b => b.dataset.h);
  $('b1').onclick = () => {
    if (['n1', 'n2', 't1', 'e1'].some(i => !$(i).value.trim())) return ($('err').textContent = 'Rellenad los dos nombres, el teléfono y el correo.');
    if (!$('e1').checkValidity()) return ($('err').textContent = 'Revisad el correo.');
    go(1);
  };
  $('back1').onclick = () => go(0);
  $('b2').onclick = () => {
    if (!pick(1).length) return ($('err').textContent = 'Marcad al menos una franja que os vaya bien.');
    const box = $('sum'); box.textContent = '';
    [['Pareja', $('n1').value + ' y ' + $('n2').value], ['Categoría', $('cat').value + ' · ' + $('niv').value],
      ['Contacto', $('t1').value + ' · ' + $('e1').value], ['Nos va bien', pick(1).join(', ')], ['Nos va mal', pick(2).join(', ') || 'Ninguna']]
      .forEach(([k, v]) => box.append(h('p', {}, h('b', {}, k + ': '), v)));
    go(2);
  };
  $('bk').onclick = () => go(1);
  $('ok').onclick = async () => {
    if (!$('cons').checked) return ($('err').textContent = 'Marca la casilla para poder inscribiros.');
    const data = {
      player1: $('n1').value, player2: $('n2').value, phone: $('t1').value, email: $('e1').value,
      category: $('cat').value, level: $('niv').value, good: pick(1), bad: pick(2), consent: true, website: $('web').value,
    };
    $('ok').disabled = true;
    try {
      let placed;
      if (S.demo) placed = demoPlace($('n1').value.trim() + ' / ' + $('n2').value.trim());
      else {
        const r = await post('/api/register', data);
        if (!r.ok) return ($('err').textContent = r.d.error || 'No se pudo enviar. Inténtalo de nuevo.');
        placed = r.d.placed;
      }
      $('ht').textContent = (S.demo ? '¡Pareja apuntada! (simulación) 🎉 ' : '¡Pareja inscrita! 🎉 ') +
        (placed ? 'Ya estáis en el Grupo ' + placed.grp + '.' : 'El cuadro está completo: estáis en lista de espera.');
      if (S.demo) render(); else load();
      $('sum').hidden = true; $('consRow').hidden = true; $('ok').hidden = true; $('bk').hidden = true; $('err').textContent = '';
    } catch (e) { $('err').textContent = 'Sin conexión. Inténtalo de nuevo.'; }
    finally { $('ok').disabled = false; }
  };

  // ---------- Zona organizador ----------
  const admErr = t => { $('aErr').textContent = t; $('aMsg').textContent = t; };
  async function adm(action) {
    const r = await post('/api/admin', { password: admPwd, action });
    if (!r.ok) throw Object.assign(new Error(r.d.error || 'Error'), { status: r.status });
    return r.d;
  }
  let regs = [];
  async function assign(g, p, v) {
    try {
      const r = await post('/api/admin', { password: admPwd, action: 'assign', grp: g, pos: p, registration_id: v ? Number(v) : null });
      if (!r.ok) throw new Error(r.d.error || 'Error');
      await load(); await loadRegs();
      $('aMsg').textContent = r.d.cleared ? 'Hecho. Se han borrado los resultados de los grupos afectados y de las eliminatorias.' : 'Hecho.';
    } catch (e) { $('aMsg').textContent = e.message; try { await loadRegs(); } catch (x) {} }
  }
  async function loadRegs() {
    const d = await adm('registrations'); regs = d.registrations;
    const tms = d.teams, placed = new Set(tms.map(t => t.registration_id));
    $('aInfo').textContent = regs.length + ' parejas inscritas · ' + tms.length + '/12 en el cuadro · ' + regs.filter(r => !placed.has(r.id)).length + ' en lista de espera';
    const box = $('aSlots'); box.textContent = '';
    TN.GROUPS.forEach(g => {
      const col = h('div', {}, h('h4', {}, 'Grupo ' + g));
      for (let p = 0; p < 3; p++) {
        const t = tms.find(x => x.grp === g && x.pos === p);
        const sel = h('select', { 'aria-label': 'Grupo ' + g + ' plaza ' + (p + 1) }, h('option', { value: '' }, '— Libre —'),
          regs.map(r => h('option', { value: String(r.id) }, r.player1 + ' / ' + r.player2 + (placed.has(r.id) && !(t && t.registration_id === r.id) ? ' (ya colocada)' : ''))));
        sel.value = t && t.registration_id ? String(t.registration_id) : '';
        sel.onchange = () => assign(g, p, sel.value);
        col.append(sel);
      }
      box.append(col);
    });
    const hrs = a => (a || []).map(x => parseInt(x, 10)).join(', ');
    const t = $('aTable'); t.textContent = '';
    t.append(h('tr', {}, ['#', 'Fecha', 'Pareja', 'Teléfono', 'Correo', 'Categoría', 'Nivel', 'Les va bien (hora inicio)', 'Les va mal'].map(x => h('th', {}, x))),
      ...regs.map((r, i) => h('tr', {}, h('td', {}, String(i + 1)), h('td', {}, new Date(r.created_at).toLocaleString('es-ES')),
        h('td', {}, r.player1 + ' / ' + r.player2), h('td', {}, r.phone), h('td', {}, r.email), h('td', {}, r.category), h('td', {}, r.level),
        h('td', {}, hrs(r.good)), h('td', {}, hrs(r.bad)))));
  }
  $('admLink').onclick = e => {
    e.preventDefault();
    if (S.demo) { alert('La zona organizador solo funciona con la base de datos conectada (no en la demo).'); return; }
    $('admLogin').hidden = false; $('admMain').hidden = true; $('apw').value = ''; $('aErr').textContent = ''; $('dAdmin').showModal();
  };
  $('aGo').onclick = async () => {
    admPwd = $('apw').value;
    try { await loadRegs(); $('admLogin').hidden = true; $('admMain').hidden = false; $('aMsg').textContent = ''; }
    catch (e) { admErr(e.status === 401 ? 'Contraseña incorrecta.' : e.message); }
  };
  const close = () => { admPwd = ''; $('dAdmin').close(); };
  $('aClose1').onclick = close; $('aClose2').onclick = close;
  const act = (id, action, ask) => {
    $(id).onclick = async () => {
      if (ask && !confirm(ask)) return;
      try { await adm(action); await load(); await loadRegs(); $('aMsg').textContent = 'Hecho.'; }
      catch (e) { $('aMsg').textContent = e.message; }
    };
  };
  act('aFill', 'fill'); act('aDraw', 'draw', '¿Rehacer TODO el cuadro al azar con las 12 primeras inscripciones? Se borrarán los resultados.');
  act('aRes', 'reset_results', '¿Borrar TODOS los resultados? Las parejas y grupos se mantienen.');
  act('aBr', 'reset_bracket', '¿Vaciar el cuadro y borrar todos los resultados? Las inscripciones se mantienen.');
  $('aCsv').onclick = () => {
    const q = v => { let s = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    const rows = [['Fecha', 'Jugador 1', 'Jugador 2', 'Teléfono', 'Correo', 'Categoría', 'Nivel', 'Les va bien', 'Les va mal']]
      .concat(regs.map(r => [r.created_at, r.player1, r.player2, r.phone, r.email, r.category, r.level, (r.good || []).join(' | '), (r.bad || []).join(' | ')]));
    const blob = new Blob(['﻿' + rows.map(r => r.map(q).join(';')).join('\n')], { type: 'text/csv;charset=utf-8' });
    const a = h('a', { href: URL.createObjectURL(blob), download: 'inscripciones-torneo.csv' });
    document.body.append(a); a.click(); a.remove();
  };

  load();
})();
