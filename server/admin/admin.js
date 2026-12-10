(function () {
  'use strict';
  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };

  function api(method, url, body, isForm) {
    var opt = { method: method, credentials: 'same-origin', headers: { 'X-Admin': '1' } };
    if (body !== undefined) {
      if (isForm) opt.body = body;
      else { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
    }
    return fetch(url, opt).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (r.status === 401 && url !== '/api/admin/login') { showLogin(); }
        if (!r.ok) throw new Error(j.error || ('Erro ' + r.status));
        return j;
      });
    });
  }
  function say(el, text, ok) { el.textContent = text; el.classList.toggle('ok', !!ok); if (ok) setTimeout(function () { if (el.textContent === text) el.textContent = ''; }, 3500); }

  /* ---------------- auth ---------------- */
  function showLogin() { $('#app').hidden = true; $('#login').hidden = false; $('[name=email]', $('#login-form')).focus(); }
  function showApp() { $('#login').hidden = true; $('#app').hidden = false; loadSettings(); loadStatus(); loadDocs(); loadProjects(); }
  $('#login-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target, btn = $('button', f); btn.disabled = true;
    api('POST', '/api/admin/login', { email: f.email.value, password: f.password.value })
      .then(function () { f.password.value = ''; showApp(); })
      .catch(function (err) { say($('#login-msg'), err.message); })
      .finally(function () { btn.disabled = false; });
  });
  $('#logout').addEventListener('click', function () { api('POST', '/api/admin/logout', {}).then(showLogin); });
  fetch('/api/admin/me', { credentials: 'same-origin' }).then(function (r) { return r.json(); }).then(function (j) { j.admin ? showApp() : showLogin(); });

  /* ---------------- tabs ---------------- */
  $$('[data-tab]').forEach(function (b) {
    b.addEventListener('click', function () {
      $$('[data-tab]').forEach(function (x) { x.setAttribute('aria-selected', x === b); });
      $$('[data-panel]').forEach(function (p) { p.hidden = p.dataset.panel !== b.dataset.tab; });
    });
  });

  /* ---------------- settings ---------------- */
  var sf = $('#settings-form');
  function loadSettings() {
    api('GET', '/api/admin/settings').then(function (s) {
      Array.prototype.forEach.call(sf.elements, function (el) {
        if (!el.name || !(el.name in s)) return;
        if (el.type === 'checkbox') el.checked = !!s[el.name];
        else if (Array.isArray(s[el.name])) el.value = s[el.name].join('\n');
        else { el.value = s[el.name]; if (el.tagName === 'SELECT' && el.value === '' && el.options.length) el.selectedIndex = 0; }
      });
      sf.openrouter_api_key.value = ''; sf.anthropic_api_key.value = ''; sf.pinecone_api_key.value = '';
      $('#or-hint').textContent = s.openrouter_from_env ? 'Usando a chave do ambiente (.env).' : (s.openrouter_api_key_set ? 'Chave salva ' + s.openrouter_api_key_hint : 'Nenhuma chave salva.');
      $('#an-hint').textContent = s.anthropic_from_env ? 'Usando a chave do ambiente (.env).' : (s.anthropic_api_key_set ? 'Chave salva ' + s.anthropic_api_key_hint : 'Nenhuma chave salva.');
      $('#pc-hint').textContent = s.pinecone_from_env ? 'Usando a chave do ambiente (.env).' : (s.pinecone_api_key_set ? 'Chave salva ' + s.pinecone_api_key_hint : 'Nenhuma chave salva.');
    });
  }
  function loadStatus() {
    api('GET', '/api/admin/status').then(function (st) {
      var p = st.pinecone || {}, html = [];
      if (st.provider === 'anthropic') html.push(pill(st.anthropic_key, st.anthropic_key ? 'Claude: chave ok' : 'Claude: falta a chave'));
      else html.push(pill(st.openrouter_key, st.openrouter_key ? 'OpenRouter: chave ok' : 'OpenRouter: falta a chave'));
      if (!p.ok) html.push(pill(false, 'Pinecone: ' + (p.error || 'erro')));
      else if (!p.index_exists) html.push(pill(false, 'Pinecone: índice ainda não criado (reindexe a base)'));
      else html.push(pill(true, 'Pinecone: ' + p.vectors + ' trechos indexados'));
      html.push(pill(true, st.docs + ' documentos na base'));
      $('#status').innerHTML = html.join('');
    });
  }
  function pill(ok, text) { var s = document.createElement('span'); s.className = 'pill ' + (ok ? 'ok' : 'bad'); s.textContent = text; return s.outerHTML; }
  sf.addEventListener('submit', function (e) {
    e.preventDefault();
    var out = {};
    Array.prototype.forEach.call(sf.elements, function (el) {
      if (!el.name) return;
      if (el.type === 'checkbox') out[el.name] = el.checked;
      else if (/^suggestions_/.test(el.name)) out[el.name] = el.value.split('\n').map(function (x) { return x.trim(); }).filter(Boolean);
      else if (el.type === 'number') out[el.name] = el.value === '' ? undefined : Number(el.value);
      else out[el.name] = el.value;
    });
    api('PUT', '/api/admin/settings', out).then(function () { say($('#settings-msg'), 'Salvo.', true); loadSettings(); loadStatus(); })
      .catch(function (err) { say($('#settings-msg'), err.message); });
  });
  $$('[data-clear]').forEach(function (b) {
    b.addEventListener('click', function () {
      var o = {}; o[b.dataset.clear] = '__clear__';
      api('PUT', '/api/admin/settings', o).then(function () { loadSettings(); loadStatus(); say($('#settings-msg'), 'Chave removida.', true); });
    });
  });
  $('#load-models').addEventListener('click', function () {
    var b = this; b.textContent = 'Carregando…';
    api('GET', '/api/admin/models').then(function (list) {
      var dl = $('#models'); dl.innerHTML = '';
      list.forEach(function (m) { var o = document.createElement('option'); o.value = m.id; o.label = m.name; dl.appendChild(o); });
      b.textContent = list.length + ' modelos carregados (digite para filtrar)';
    }).catch(function (err) { b.textContent = err.message; });
  });

  /* test chat (admin is exempt from visitor limits) */
  var hist = [];
  function addLine(text, me) { var p = document.createElement('p'); if (me) p.className = 'me'; p.textContent = text; $('#testchat').appendChild(p); $('#testchat').scrollTop = 1e6; return p; }
  function sendTest() {
    var q = $('#test-input').value.trim(); if (!q) return;
    $('#test-input').value = ''; addLine(q, true); hist.push({ role: 'user', content: q });
    var out = addLine('…'), acc = '';
    fetch('/api/agent/chat', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages: hist, lang: 'pt' }) })
      .then(function (r) {
        if (!r.ok) return r.json().then(function (j) { throw new Error(j.error || r.status); });
        var rd = r.body.getReader(), dec = new TextDecoder(), buf = '';
        function pump() {
          return rd.read().then(function (x) {
            if (x.done) { hist.push({ role: 'assistant', content: acc }); return; }
            buf += dec.decode(x.value, { stream: true });
            var parts = buf.split('\n\n'); buf = parts.pop();
            parts.forEach(function (ln) {
              if (ln.indexOf('data: ') !== 0) return;
              var ev = JSON.parse(ln.slice(6));
              if (ev.t) { acc += ev.t; out.textContent = acc.replace(/\[\[\s*abrir\s*:\s*([^\]\s]+?)\s*\]\]/gi, '\n→ abre no site: $1'); }
              if (ev.error) out.textContent = 'Agente indisponível (' + ev.error + '). Confira as chaves e o modelo; o log do servidor tem o detalhe.';
              if (ev.done && ev.sources && ev.sources.length) out.textContent = acc + '\n\nFontes: ' + ev.sources.join(', ');
            });
            return pump();
          });
        }
        return pump();
      }).catch(function (err) { out.textContent = 'Erro: ' + err.message; });
  }
  $('#test-send').addEventListener('click', sendTest);
  $('#test-input').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); sendTest(); } });

  /* ---------------- knowledge base ---------------- */
  var docs = [], curDoc = null, df = $('#doc-form');
  function loadDocs() {
    api('GET', '/api/admin/docs').then(function (d) { docs = d; renderDocs(); if (!curDoc && docs[0]) pickDoc(docs[0].id); });
  }
  function renderDocs() {
    var ul = $('#doc-list'); ul.innerHTML = '';
    docs.forEach(function (d) {
      var li = document.createElement('li'); if (curDoc === d.id) li.className = 'on';
      var b = document.createElement('button'); b.type = 'button'; b.className = 'pick'; b.textContent = d.title;
      var sub = document.createElement('span'); sub.className = 'sub';
      sub.textContent = !d.indexed_at ? 'não indexado' : (d.updated_at > d.indexed_at ? 'alterado, reindexe' : 'indexado');
      b.appendChild(sub); b.addEventListener('click', function () { pickDoc(d.id); });
      li.appendChild(b); ul.appendChild(li);
    });
  }
  function pickDoc(id) { curDoc = id; var d = docs.find(function (x) { return x.id === id; }) || { title: '', body: '' }; df.title.value = d.title; df.body.value = d.body; renderDocs(); }
  $('#doc-new').addEventListener('click', function () { curDoc = null; df.title.value = ''; df.body.value = ''; renderDocs(); df.title.focus(); });
  df.addEventListener('submit', function (e) {
    e.preventDefault();
    var body = { title: df.title.value, body: df.body.value };
    (curDoc ? api('PUT', '/api/admin/docs/' + curDoc, body) : api('POST', '/api/admin/docs', body))
      .then(function (r) { curDoc = r.id; say($('#doc-msg'), 'Salvo. Reindexe para o agente usar.', true); loadDocs(); })
      .catch(function (err) { say($('#doc-msg'), err.message); });
  });
  $('#doc-del').addEventListener('click', function () {
    if (!curDoc || !confirm('Excluir este documento da base? (Reindexe depois para tirar do Pinecone.)')) return;
    api('DELETE', '/api/admin/docs/' + curDoc).then(function () { curDoc = null; loadDocs(); df.reset(); });
  });
  $('#reindex').addEventListener('click', function () {
    var b = this; b.disabled = true; say($('#kb-msg'), 'Indexando…', true);
    api('POST', '/api/admin/reindex', {}).then(function (r) { say($('#kb-msg'), r.docs + ' documentos, ' + r.chunks + ' trechos em ' + r.index + '/' + r.namespace + '.', true); loadDocs(); loadStatus(); })
      .catch(function (err) { say($('#kb-msg'), err.message); }).finally(function () { b.disabled = false; });
  });

  /* ---------------- projects ---------------- */
  var projects = [], curProj = null, pf = $('#proj-form');
  function loadProjects() { api('GET', '/api/admin/projects').then(function (p) { projects = p; renderProjects(); if (!curProj && projects[0]) pickProj(projects[0].id); }); }
  function renderProjects() {
    var ol = $('#proj-list'); ol.innerHTML = '';
    projects.forEach(function (p, i) {
      var li = document.createElement('li'); li.className = (curProj === p.id ? 'on ' : '') + (p.visible ? '' : 'off');
      var cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = p.visible; cb.title = 'Aparece no site';
      cb.setAttribute('aria-label', 'Mostrar ' + p.name_pt);
      cb.addEventListener('change', function () { api('PUT', '/api/admin/projects/' + p.id, Object.assign({}, p, { visible: cb.checked })).then(loadProjects); });
      var b = document.createElement('button'); b.type = 'button'; b.className = 'pick'; b.textContent = p.name_pt;
      var sub = document.createElement('span'); sub.className = 'sub'; sub.textContent = p.kind === 'agent' ? 'agente' : (p.status_pt || ''); b.appendChild(sub);
      b.addEventListener('click', function () { pickProj(p.id); });
      var up = document.createElement('button'); up.type = 'button'; up.className = 'mv'; up.textContent = '↑'; up.disabled = i === 0; up.setAttribute('aria-label', 'Subir');
      var dn = document.createElement('button'); dn.type = 'button'; dn.className = 'mv'; dn.textContent = '↓'; dn.disabled = i === projects.length - 1; dn.setAttribute('aria-label', 'Descer');
      up.addEventListener('click', function () { move(i, -1); }); dn.addEventListener('click', function () { move(i, 1); });
      li.append(cb, b, up, dn); ol.appendChild(li);
    });
  }
  function move(i, d) {
    var j = i + d; if (j < 0 || j >= projects.length) return;
    var t = projects[i]; projects[i] = projects[j]; projects[j] = t; renderProjects();
    api('POST', '/api/admin/projects/order', projects.map(function (p) { return p.id; }));
  }
  function setShot(name, path) { pf[name].value = path || ''; var img = $('#' + name + '_img'); if (path) img.src = path.charAt(0) === '/' ? path : '/' + path; else img.removeAttribute('src'); }
  function pickProj(id) {
    curProj = id; var p = projects.find(function (x) { return x.id === id; }) || { kind: 'site', visible: true, link_kind: 'open' };
    ['kind', 'name_pt', 'name_en', 'status_pt', 'status_en', 'desc_pt', 'desc_en', 'url', 'link_kind', 'docs_url', 'tech'].forEach(function (k) { pf[k].value = p[k] || (k === 'link_kind' ? 'open' : k === 'kind' ? 'site' : ''); });
    pf.visible.checked = p.visible !== false; setShot('shot_d', p.shot_d); setShot('shot_m', p.shot_m); renderProjects();
  }
  $('#proj-new').addEventListener('click', function () { curProj = null; pickProj(null); curProj = null; renderProjects(); pf.name_pt.focus(); });
  $$('[data-shot]').forEach(function (inp) {
    inp.addEventListener('change', function () {
      if (!inp.files[0]) return; var fd = new FormData(); fd.append('file', inp.files[0]);
      api('POST', '/api/admin/upload', fd, true).then(function (r) { setShot(inp.dataset.shot, r.path); say($('#proj-msg'), 'Imagem enviada. Salve o projeto.', true); })
        .catch(function (err) { say($('#proj-msg'), err.message); }).finally(function () { inp.value = ''; });
    });
  });
  pf.addEventListener('submit', function (e) {
    e.preventDefault();
    var body = { visible: pf.visible.checked };
    ['kind', 'name_pt', 'name_en', 'status_pt', 'status_en', 'desc_pt', 'desc_en', 'url', 'link_kind', 'docs_url', 'tech', 'shot_d', 'shot_m'].forEach(function (k) { body[k] = pf[k].value; });
    (curProj ? api('PUT', '/api/admin/projects/' + curProj, body) : api('POST', '/api/admin/projects', body))
      .then(function (r) { curProj = r.id; say($('#proj-msg'), 'Salvo. Já aparece no site.', true); loadProjects(); })
      .catch(function (err) { say($('#proj-msg'), err.message); });
  });
  $('#proj-del').addEventListener('click', function () {
    if (!curProj || !confirm('Excluir este projeto da segunda seção?')) return;
    api('DELETE', '/api/admin/projects/' + curProj).then(function () { curProj = null; loadProjects(); });
  });
})();
