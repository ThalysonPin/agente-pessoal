/* /projetos: every visible project from /api/projects (managed in the admin panel), PT/EN. */
(function () {
  'use strict';
  var root = document.documentElement;
  var grid = document.querySelector('[data-grid]'), empty = document.querySelector('[data-empty]');
  var projects = null, agentCfg = null;

  var T = {
    pt: { skip: 'Pular para os projetos', back: 'Voltar à mesa', kicker: 'Projetos', title: 'Tudo o que está na mesa.',
          lede: 'Agentes de IA, sistemas e automações que construí, do código aberto aos estudos de caso. Cada um com as tecnologias usadas e o link para ver funcionando ou ler como foi feito.',
          gh: 'Ver o código', li: 'Ver a trajetória',
          empty: 'Não consegui carregar a lista agora. Veja os projetos na <a href="/#trabalhos">página inicial</a>.',
          open: 'Abrir site', prev: 'Abrir prévia', demo: 'Abrir demo', code: 'Ver o código', case: 'Ler o estudo de caso', docs: 'Documentação no GitHub', tech: 'Tecnologias',
          talk: 'Conversar com o agente', soon: 'O agente está sendo configurado. Volte em breve.', agent: 'Agente pessoal', ask: 'Pergunte sobre os projetos, a experiência ou como ele trabalha.' },
    en: { skip: 'Skip to the projects', back: 'Back to the desk', kicker: 'Projects', title: 'Everything on the desk.',
          lede: 'AI agents, systems and automations I built, from open source to case studies. Each one with the technologies used and a link to see it working or read how it was built.',
          gh: 'See the code', li: 'See my career',
          empty: 'I couldn’t load the list right now. See the projects on the <a href="/#trabalhos">home page</a>.',
          open: 'Open site', prev: 'Open preview', demo: 'Open demo', code: 'See the code', case: 'Read the case study', docs: 'Docs on GitHub', tech: 'Technologies',
          talk: 'Talk to the agent', soon: 'The agent is being set up. Check back soon.', agent: 'Personal agent', ask: 'Ask about his projects, experience or how he works.' }
  };
  function L() { return root.lang === 'en' ? 'en' : 'pt'; }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function src(p) { return !p ? '' : /^(https?:)?\//.test(p) ? p : '/' + p; }

  function applyLang(l) {
    root.lang = l === 'en' ? 'en' : 'pt-BR';
    document.querySelectorAll('[data-i18n]').forEach(function (n) {
      var v = T[L()][n.dataset.i18n]; if (v == null) return;
      if (v.indexOf('<a ') !== -1) n.innerHTML = v; else n.textContent = v;   // only our own static strings
    });
    document.querySelectorAll('.lang button').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.lang === L() ? 'true' : 'false'); });
    document.title = (L() === 'en' ? 'Projects' : 'Projetos') + ' · Thalyson Emanuel';
    render();
    if (window.TedspChat) window.TedspChat.lang();
  }

  function render() {
    if (!projects) return;
    var l = L(), t = T[l];
    grid.textContent = '';
    document.querySelector('[data-count]').textContent = projects.length;
    projects.forEach(function (p, i) {
      var li = el('li', 'card' + (p.kind === 'agent' ? ' card--agent' : ''));
      li.id = 'p-' + p.id; li.style.setProperty('--i', i);
      var screen = el('div', 'card__screen');
      if (p.kind === 'agent' && !p.shot_d) {
        var a = el('div', 'agentmini');
        var av = new Image(); av.src = '/assets/agent/avatar-idle.webp'; av.alt = ''; av.width = 480; av.height = 480; av.className = 'agentmini__av';
        av.onerror = function () { av.remove(); };
        a.appendChild(av);
        var bubble = el('p', 'agentmini__msg', (agentCfg && agentCfg['welcome_' + l]) || t.ask);
        a.appendChild(bubble);
        screen.appendChild(a);
      } else if (p.shot_d) {
        var img = new Image(); img.src = src(p.shot_d); img.alt = ''; img.loading = i > 1 ? 'lazy' : 'eager'; img.decoding = 'async'; img.width = 1200; img.height = 783;
        screen.appendChild(img);
      }
      li.appendChild(screen);
      var body = el('div', 'card__body');
      var st = p['status_' + l] || p.status_pt; if (st) body.appendChild(el('p', 'card__status', st));
      body.appendChild(el('h2', 'card__name', p['name_' + l] || p.name_pt));
      body.appendChild(el('p', 'card__desc', p['desc_' + l] || p.desc_pt));
      var techs = String(p.tech || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean);
      if (techs.length) {
        var tu = el('ul', 'tech'); tu.setAttribute('aria-label', t.tech);
        techs.forEach(function (x) { tu.appendChild(el('li', 'tech__i' + (/^python\b/i.test(x) ? ' tech__i--py' : ''), x)); });
        body.appendChild(tu);
      }
      var acts = el('div', 'card__acts');
      if (p.kind === 'agent') {
        if (agentCfg && agentCfg.available) {
          var b = el('button', 'btn btn--accent btn--sm', t.talk); b.type = 'button';
          b.addEventListener('click', function () { if (window.TedspChat) window.TedspChat.open(); });
          acts.appendChild(b);
        } else body.appendChild(el('p', 'card__soon', t.soon));
      }
      if (p.url && p.link_kind !== 'none') {
        var lk = el('a', 'btn btn--ghost btn--sm', t[p.link_kind] || t.open); lk.href = p.url; lk.target = '_blank'; lk.rel = 'noopener';
        lk.appendChild(el('span', 'arr', '↗')); acts.appendChild(lk);
      }
      if (p.docs_url) {
        var dl = el('a', 'card__docs', t.docs); dl.href = p.docs_url; dl.target = '_blank'; dl.rel = 'noopener'; acts.appendChild(dl);
      }
      if (acts.childNodes.length) body.appendChild(acts);
      li.appendChild(body);
      grid.appendChild(li);
    });
    reveal();
  }

  var io = null;
  function reveal() {
    var cards = grid.querySelectorAll('.card');
    if (!('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches) { cards.forEach(function (c) { c.classList.add('is-in'); }); return; }
    if (io) io.disconnect();
    io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); } }); }, { rootMargin: '0px 0px -8% 0px' });
    cards.forEach(function (c) { io.observe(c); });
  }

  /* the agent can point at a card here, or send the visitor back to a section of the home page */
  var HOME = { inicio: 'mesa', trabalhos: 'trabalhos', caderno: 'caderno', pasta: 'pasta', cartao: 'cartao' };
  var HOME_LABEL = { inicio: ['Início', 'Top'], trabalhos: ['Trabalhos', 'Work'], caderno: ['Caderno', 'Notebook'], pasta: ['Pasta: experiência', 'Folder: experience'], cartao: ['Cartão: contato', 'Card: contact'] };
  function find(target) { if (!projects || target.indexOf('projeto:') !== 0) return null; var id = target.slice(8); for (var i = 0; i < projects.length; i++) if (projects[i].id === id) return projects[i]; return null; }
  window.TedspSite = {
    has: function (t) { return t === 'projetos' || !!HOME[t] || !!find(t); },
    label: function (t) { var p = find(t); if (p) return p['name_' + L()] || p.name_pt; if (t === 'projetos') return L() === 'en' ? 'All projects' : 'Todos os projetos'; return HOME_LABEL[t][L() === 'en' ? 1 : 0]; },
    go: function (t) {
      var p = find(t);
      if (p) {
        var c = document.getElementById('p-' + p.id); if (!c) return false;
        c.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
        c.classList.remove('is-pointed'); void c.offsetWidth; c.classList.add('is-pointed');
        return true;
      }
      if (t === 'projetos') { scrollTo({ top: 0, behavior: 'smooth' }); return true; }
      if (HOME[t]) {
        if (window.TedspChat && window.TedspChat.carry) window.TedspChat.carry();
        setTimeout(function () { location.href = '/#' + HOME[t]; }, 1100);
        return true;
      }
      return false;
    },
    where: function () { return 'projetos'; }
  };


  /* language: an explicit choice (?lang= or the PT/EN buttons) wins; otherwise the visitor's location, read from
     the browser's time zone (no IP lookup, nothing sent anywhere): Brazil -> pt, anywhere else -> en */
  var BR_TZ = /^(America\/(Sao_Paulo|Noronha|Belem|Fortaleza|Recife|Araguaina|Maceio|Bahia|Campo_Grande|Cuiaba|Santarem|Porto_Velho|Boa_Vista|Manaus|Eirunepe|Rio_Branco)|Brazil\/)/;
  function detectLang() {
    var q = null, saved = null, tz = '';
    try { q = new URLSearchParams(location.search).get('lang'); } catch (e) {}
    if (q === 'en' || q === 'pt') return q;
    try { saved = localStorage.getItem('tedsp-lang-choice'); } catch (e) {}
    if (saved === 'en' || saved === 'pt') return saved;
    try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) {}
    if (tz) return BR_TZ.test(tz) ? 'pt' : 'en';
    return /^pt-BR/i.test(navigator.language || '') ? 'pt' : 'en';
  }
  function rememberLang(l) { try { localStorage.setItem('tedsp-lang-choice', l); } catch (e) {} }
  document.querySelectorAll('.lang button').forEach(function (b) { b.addEventListener('click', function () { rememberLang(b.dataset.lang); applyLang(b.dataset.lang); }); });
  applyLang(detectLang());

  fetch('/api/projects', { headers: { Accept: 'application/json' } })
    .then(function (r) { if (!r.ok) throw new Error('api'); return r.json(); })
    .then(function (j) {
      projects = j.projects || []; agentCfg = j.agent; window.TEDSP_AGENT = j.agent;
      if (!projects.length) throw new Error('empty');
      render();
      document.dispatchEvent(new CustomEvent('tedsp:agent', { detail: j.agent }));
      if (location.hash.indexOf('#p-') === 0) { var c = document.getElementById(location.hash.slice(1)); if (c) c.scrollIntoView({ block: 'center' }); }
    })
    .catch(function () { empty.hidden = false; });
})();
