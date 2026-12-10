/* Portfólio pessoal · "Mesa vista de cima".
   Signature: a mesa se arruma. Each scene lifts its object in (shadow grows),
   sets it down, and puts it away at the edge when the scene ends. */
(function () {
  'use strict';
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  var root = document.documentElement;
  var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  var lin = function (a, b, v) { return clamp((v - a) / (b - a), 0, 1); };
  var ss = function (a, b, v) { var t = lin(a, b, v); return t * t * (3 - 2 * t); };
  var easeOut = function (t) { return 1 - Math.pow(1 - t, 3); };
  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };
  var mq = matchMedia('(max-width: 600px), (max-width: 900px) and (orientation: portrait)');
  var vw = innerWidth, vh = innerHeight, mobile = mq.matches;

  /* ---------------- objects ---------------- */
  function Obj(el) {
    this.el = el; this.h = parseFloat(el.dataset.h || '1');
    this.shadow = el.querySelector('.obj__shadow');
    this.r = getComputedStyle(el).getPropertyValue('--r').trim() || '0deg';
    var ex = (el.dataset.exit || '0 0').split(' ');
    this.ex = [parseFloat(ex[0]), parseFloat(ex[1])];
    this.last = '';
    if (this.shadow) this.shadow.style.setProperty('--blur', (3 + this.h * 3.2).toFixed(1) + 'px');
  }
  Obj.prototype.set = function (dx, dy, lift, extraRot, mx, my) {
    var h = this.h, l = lift || 0;
    var px = (mx || 0) * h * 5, py = (my || 0) * h * 5;
    var s = 1 + l * 0.035 * (0.6 + h * 0.25);
    var t = 'translate3d(' + (dx + px).toFixed(1) + 'px,' + (dy + py).toFixed(1) + 'px,0) rotate(calc(' + this.r + ' + ' + (extraRot || 0).toFixed(2) + 'deg)) scale(' + s.toFixed(4) + ')';
    if (t !== this.last) { this.el.style.transform = t; this.last = t; }
    if (this.shadow) {
      var sx = 2 + h * 2.6 + l * 16 - (mx || 0) * h * 2.2;
      var sy = 3 + h * 3.6 + l * 22 - (my || 0) * h * 2.2;
      this.shadow.style.transform = 'translate(' + sx.toFixed(1) + 'px,' + sy.toFixed(1) + 'px)';
      this.shadow.style.opacity = (0.3 - l * 0.1).toFixed(3);
    }
  };

  /* ---------------- pointer (fine pointers only) ---------------- */
  var mx = 0, my = 0, tmx = 0, tmy = 0;
  if (fine && !reduce) {
    addEventListener('pointermove', function (e) {
      tmx = (e.clientX / vw - 0.5) * 2; tmy = (e.clientY / vh - 0.5) * 2;
      kick();
    }, { passive: true });
  }

  /* ---------------- scenes ---------------- */
  var hero = $('[data-scene="hero"]'), work = $('[data-scene="work"]'), nbS = $('[data-scene="notebook"]'), folder = $('[data-scene="folder"]');
  var heroObjs = $$('.obj', hero).map(function (e) { return new Obj(e); });
  var heroCopy = $('.hero__copy');
  var laptopW = new Obj($('.obj--laptop-w')), phoneW = new Obj($('.obj--phone-w'));
  var nbObj = new Obj($('.obj--notebook')), nbPan = $('.nb__pan');
  var mugF = new Obj($('.obj--mug-f'));
  var sheets = $$('.sheet');

  function pin(sec) { // pinned progress, entry and exit fractions
    var r = sec.getBoundingClientRect();
    var travel = Math.max(1, r.height - vh);
    return { p: clamp(-r.top / travel, 0, 1), enter: clamp(1 - r.top / vh, 0, 1), exit: clamp((vh - r.bottom) / vh * -1 + 1, 0, 1), r: r, travel: travel };
  }
  // exit: 0 while the stage is still fully pinned, 1 when its bottom has left the top.
  function exitOf(r) { return clamp(1 - r.bottom / vh, 0, 1); }

  /* --- work: the list and the screens. The list comes from /api/projects (managed in /admin-secret);
         when there is no backend the static list in the HTML stays. --- */
  var list = $('.work__list');
  var scrD = $('[data-screens="d"]'), scrM = $('[data-screens="m"]');
  var items = [], layersD = [], layersM = [], active = -1, projects = null, agentCfg = null;
  var L = function () { return root.lang === 'en' ? 'en' : 'pt'; };
  var LINK = {
    pt: { open: 'Abrir site', prev: 'Abrir prévia', demo: 'Abrir demo', code: 'Ver o código', case: 'Ler o estudo de caso', docs: 'Documentação no GitHub', tech: 'Tecnologias', talk: 'Conversar com o agente', soon: 'O agente está sendo configurado. Volte em breve.' },
    en: { open: 'Open site', prev: 'Open preview', demo: 'Open demo', code: 'See the code', case: 'Read the case study', docs: 'Docs on GitHub', tech: 'Technologies', talk: 'Talk to the agent', soon: 'The agent is being set up. Check back soon.' }
  };
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function techList(tech, label) {   // "Python, FastAPI" -> chips; Python gets the accent
    var ul = el('ul', 'tech'); ul.setAttribute('aria-label', label);
    String(tech || '').split(',').forEach(function (t) {
      t = t.trim(); if (!t) return;
      ul.appendChild(el('li', 'tech__i' + (/^python\b/i.test(t) ? ' tech__i--py' : ''), t));
    });
    return ul.childNodes.length ? ul : null;
  }
  function shotLayer(src, w, h) { var a = new Image(); a.alt = ''; a.decoding = 'async'; a.loading = 'lazy'; a.width = w; a.height = h; a.src = src; return a; }
  function agentLayer(small) {
    var d = el('div', 'agentscreen' + (small ? ' agentscreen--m' : ''));
    var head = el('div', 'agentscreen__head');
    head.appendChild(el('span', 'agentscreen__mark', 't.'));
    head.appendChild(el('span', 'agentscreen__title', L() === 'en' ? 'Personal agent' : 'Agente pessoal'));
    d.appendChild(head);
    d.appendChild(el('div', 'agentscreen__log'));
    var b = el('button', 'agentscreen__open'); b.type = 'button'; b.tabIndex = -1;
    b.setAttribute('aria-hidden', 'true');
    b.addEventListener('click', function () { if (window.TedspChat) window.TedspChat.open(); });
    d.appendChild(b);
    return d;
  }
  function bindItems() {
    items = $$('.work__item', list);
    var n = items.length;
    work.style.setProperty('--n', n);
    items.forEach(function (li, i) {
      li.querySelector('.work__name').addEventListener('click', function () {
        if (reduce) { setActive(i, true); return; }
        var r = work.getBoundingClientRect(), travel = r.height - vh;
        scrollTo({ top: scrollY + r.top + travel * (0.04 + 0.92 * (i + 0.5) / n), behavior: 'smooth' });
      });
    });
  }
  function buildStaticScreens() {
    $$('.work__item', list).forEach(function (li) {
      var a = shotLayer(li.dataset.d, 1200, 783), b = shotLayer(li.dataset.m, 428, 900);
      scrD.appendChild(a); scrM.appendChild(b); layersD.push(a); layersM.push(b);
    });
  }
  function renderWork() {
    if (!projects) return;
    var l = L(), keep = active < 0 ? 0 : Math.min(active, projects.length - 1);
    list.textContent = ''; scrD.textContent = ''; scrM.textContent = ''; layersD = []; layersM = [];
    projects.forEach(function (p) {
      var li = el('li', 'work__item' + (p.kind === 'agent' ? ' work__item--agent' : ''));
      var name = el('button', 'work__name', p['name_' + l] || p.name_pt); name.type = 'button'; li.appendChild(name);
      var det = el('div', 'work__detail');
      if (p['status_' + l] || p.status_pt) det.appendChild(el('p', 'work__status', p['status_' + l] || p.status_pt));
      det.appendChild(el('p', '', p['desc_' + l] || p.desc_pt));
      var tl = techList(p.tech, LINK[l].tech); if (tl) det.appendChild(tl);
      var acts = el('div', 'work__acts');
      if (p.kind === 'agent') {
        if (agentCfg && agentCfg.available) {
          var t = el('button', 'btn btn--accent btn--sm work__talk', LINK[l].talk); t.type = 'button';
          t.addEventListener('click', function () { if (window.TedspChat) window.TedspChat.open(); });
          acts.appendChild(t);
        } else det.appendChild(el('p', 'work__soon', LINK[l].soon));
      }
      if (p.url && p.link_kind !== 'none') { var a = el('a', '', LINK[l][p.link_kind] || LINK[l].open); a.href = p.url; a.target = '_blank'; a.rel = 'noopener'; acts.appendChild(a); }
      if (p.docs_url) { var dl0 = el('a', '', LINK[l].docs); dl0.href = p.docs_url; dl0.target = '_blank'; dl0.rel = 'noopener'; acts.appendChild(dl0); }
      if (acts.childNodes.length) det.appendChild(acts);
      li.appendChild(det); list.appendChild(li);
      var dl, ml;
      if (p.kind === 'agent' && !p.shot_d) { dl = agentLayer(false); ml = agentLayer(true); }
      else { dl = shotLayer(p.shot_d, 1200, 783); ml = shotLayer(p.shot_m || p.shot_d, 428, 900); }
      scrD.appendChild(dl); scrM.appendChild(ml); layersD.push(dl); layersM.push(ml);
    });
    bindItems(); active = -1; setActive(keep);
    if (window.TedspChat) window.TedspChat.mirror();
    requestAnimationFrame(function () { layoutRuler(); kick(); });
  }
  function setActive(i, force) {
    if (i === active && !force) return; active = i;
    items.forEach(function (li, j) { li.classList.toggle('is-on', j === i); li.querySelector('.work__name').setAttribute('aria-expanded', j === i ? 'true' : 'false'); });
    layersD.forEach(function (im, j) { im.style.opacity = j === i ? 1 : 0; im.style.pointerEvents = j === i ? 'auto' : 'none'; });
    layersM.forEach(function (im, j) { im.style.opacity = j === i ? 1 : 0; im.style.pointerEvents = j === i ? 'auto' : 'none'; });
  }
  buildStaticScreens(); bindItems(); setActive(0);
  fetch('/api/projects', { headers: { Accept: 'application/json' } })
    .then(function (r) { if (!r.ok) throw new Error('no api'); return r.json(); })
    .then(function (j) {
      if (!j.projects || !j.projects.length) return;
      projects = j.projects; agentCfg = j.agent; window.TEDSP_AGENT = j.agent;
      renderWork();
      var n = document.querySelector('[data-all-n]'); if (n) n.textContent = projects.length;
      document.dispatchEvent(new CustomEvent('tedsp:agent', { detail: j.agent }));
    })
    .catch(function () { /* static hosting: keep the HTML list */ });

  /* --- the agent can open a part of the page: window.TedspSite.go('caderno' | 'projeto:<id>' …) --- */
  var SECTIONS = {
    inicio:    { pt: 'Início',               en: 'Top',                el: function () { return hero; },    at: function () { return 0; } },
    trabalhos: { pt: 'Trabalhos',            en: 'Work',               el: function () { return work; },    at: function () { return workAt(0); } },
    caderno:   { pt: 'Caderno: como penso um projeto', en: 'Notebook: how I plan a project', el: function () { return nbS; },
                 at: function () { return reduce ? nbS.offsetTop : nbS.offsetTop + Math.max(0, nbS.offsetHeight - vh) * 0.55; } },
    pasta:     { pt: 'Pasta: experiência',   en: 'Folder: experience', el: function () { return folder; },  at: function () { return folder.offsetTop + (reduce ? 0 : vh * 0.08); } },
    cartao:    { pt: 'Cartão: contato e currículo', en: 'Card: contact and CV', el: function () { return $('[data-scene="card"]'); },
                 at: function () { var c = $('[data-scene="card"]'); return c.offsetTop + Math.max(0, c.offsetHeight - vh); } },
    projetos:  { pt: 'Todos os projetos', en: 'All projects', page: 'projetos/', el: function () { return null; } }
  };
  function workAt(i) {
    var n = Math.max(items.length, 1), travel = Math.max(0, work.offsetHeight - vh);
    return work.offsetTop + (reduce ? 0 : travel * (0.04 + 0.92 * (i + 0.5) / n));
  }
  function projectIndex(target) {
    if (!projects || target.indexOf('projeto:') !== 0) return -1;
    var id = target.slice(8);
    for (var i = 0; i < projects.length; i++) if (projects[i].id === id) return i;
    return -1;
  }
  window.TedspSite = {
    has: function (target) { return !!SECTIONS[target] || projectIndex(target) !== -1; },
    label: function (target) {
      var l = L(), i = projectIndex(target);
      return i !== -1 ? (projects[i]['name_' + l] || projects[i].name_pt) : SECTIONS[target][l];
    },
    go: function (target) {
      var i = projectIndex(target), top;
      if (SECTIONS[target] && SECTIONS[target].page) {   // another page: let the answer be read first
        if (window.TedspChat && window.TedspChat.carry) window.TedspChat.carry();
        setTimeout(function () { location.href = SECTIONS[target].page; }, 1100);
        return true;
      }
      if (i !== -1) { top = workAt(i); if (reduce) setActive(i, true); }
      else if (SECTIONS[target]) top = SECTIONS[target].at();
      else return false;
      if (Math.abs(top - scrollY) > 3) nbAuto = true;   // keep the notebook paging out of this move
      scrollTo({ top: Math.max(0, Math.round(top)), behavior: reduce ? 'auto' : 'smooth' });
      return true;
    },
    where: function () {   // tells the agent what the visitor is looking at
      var mid = scrollY + vh / 2, here = 'inicio';
      Object.keys(SECTIONS).forEach(function (k) { var e = SECTIONS[k].el(); if (e && e.offsetTop <= mid) here = k; });
      if (here === 'trabalhos' && projects && projects[active]) here += ':' + projects[active].id;
      return here;
    }
  };

  /* arriving with #cartao, #pasta… (e.g. sent back by the agent from /projetos): land where the agent would */
  var HASH = { mesa: 'inicio', trabalhos: 'trabalhos', caderno: 'caderno', pasta: 'pasta', cartao: 'cartao' };
  if (HASH[location.hash.slice(1)] && location.hash !== '#mesa') {
    var hashGo = function () { setTimeout(function () { window.TedspSite.go(HASH[location.hash.slice(1)]); }, 250); };
    if (document.readyState === 'complete') hashGo(); else addEventListener('load', hashGo, { once: true });
  }

  /* --- notebook: ink and strokes --- */
  var inks = $$('.page--left .ink');
  // page 1 lines, as fractions of the page-1 writing (question in 3 lines, then 4 notes)
  var inkWin = [[0, .2], [.17, .37], [.34, .54], [.58, .68], [.68, .78], [.79, .89], [.89, 1]];
  var paths = $$('.flow .d');
  paths.forEach(function (p) { var L = p.getTotalLength(); p._L = L; p.style.strokeDasharray = L + ' ' + L; p.style.strokeDashoffset = reduce ? 0 : L; });
  // order of drawing: as authored, fail X inserted after the agenda box.
  var order = [0, 1, 2, 3, 4, 5, 6, 12, 7, 8, 9, 10, 11];
  /* the notebook plays in three steps. step 1: page 1 writes itself when the section arrives.
     step 2 (one scroll): page 2 comes into view and draws itself, 0 to 100%. step 3: the next scroll leaves. */
  var NB_STEP2 = 0.42;                       // pinned progress where step 2 begins (snap point at 0.55)
  var NB_T1 = 1400, NB_T2 = 1800, NB_PAN = 420;  // ms: page 1 writing, page 2 drawing, phone pan to page 2
  var nbStage = 0, nbK1 = 0, nbK2 = 0, nbPanK = 0, nbLast = 0;
  var texts = $$('.flow .t');
  // text i appears when path index reaches: map by node
  var textAt = [0, 2, 4, 6, 7, 8, 9, 10, 12]; // a,b,c,e,fail,retry,key,once,ok -> step in order[]
  var nbEnd = $('.nb__end');

  /* step paging: when a scroll comes to rest inside the notebook, finish the move to the next (or previous) step.
     points: 0 = page 1 (pin starts), 1 = page 2, 2 = section left (the folder starts). */
  var nbAuto = false, nbRest = scrollY, nbTimer = 0, touching = false;
  function nbPoints() { var t = nbS.offsetTop, tr = Math.max(0, nbS.offsetHeight - vh); return [t, t + tr * 0.55, t + nbS.offsetHeight]; }
  function nbSettle() {
    var y = scrollY;
    if (reduce || nbAuto) { nbAuto = false; nbRest = y; return; }
    var P = nbPoints(), target = null, i;
    if (y < P[0] - vh * 0.6 || y > P[2] + 2) { nbRest = y; return; }   // outside the notebook: free scrolling
    if (y > nbRest + 8) {        // moving down: the next step after where we were
      for (i = 0; i < P.length; i++) if (P[i] > nbRest + 8) { target = P[i]; break; }
    } else if (y < nbRest - 8) { // moving up: the previous step
      for (i = P.length - 1; i >= 0; i--) if (P[i] < nbRest - 8) { target = P[i]; break; }
    }
    if (target === null) { nbRest = y; return; }
    var down = y > nbRest;
    if ((down && y > target + vh * 0.5) || (!down && y < target - vh * 0.5)) {   // a long fling ran past it: take the step nearest to where it landed
      target = P.reduce(function (a, b) { return Math.abs(b - y) < Math.abs(a - y) ? b : a; });
    }
    nbRest = target;
    if (Math.abs(target - y) > 3) { nbAuto = true; scrollTo({ top: Math.round(target), behavior: 'smooth' }); }
  }
  function nbQueue() { clearTimeout(nbTimer); if (!touching) nbTimer = setTimeout(nbSettle, 'onscrollend' in window ? 400 : 160); }
  if ('onscrollend' in window) addEventListener('scrollend', function () { clearTimeout(nbTimer); if (!touching) nbSettle(); });
  addEventListener('scroll', nbQueue, { passive: true });   // fallback where scrollend is missing (and a safety net)
  addEventListener('touchstart', function () { touching = true; clearTimeout(nbTimer); }, { passive: true });
  addEventListener('touchend', function () { touching = false; nbQueue(); }, { passive: true });

  /* --- ruler --- */
  var marks = $$('.ruler__marks a'), secs = marks.map(function (a) { return document.getElementById(a.getAttribute('href').slice(1)); });
  var ruler = $('.ruler'), here = $('.bar__here');
  function layoutSheets() {
    var m = 0; sheets.forEach(function (s) { s.style.minHeight = '0px'; });
    root.style.removeProperty('--sheet-h');
    sheets.forEach(function (s) { m = Math.max(m, s.offsetHeight); });
    sheets.forEach(function (s) { s.style.minHeight = ''; });
    if (!mobile) root.style.setProperty('--sheet-h', m + 'px');
  }
  function layoutRuler() {
    layoutSheets();
    var docH = document.documentElement.scrollHeight - vh;
    marks.forEach(function (a, i) {
      var top = secs[i].getBoundingClientRect().top + scrollY;
      a.parentNode.style.setProperty('--at', (clamp(top / docH, 0, 1) * 100 * 0.9 + 4) + '%');
      a.parentNode.style.setProperty('--p', clamp(top / docH, 0, 1).toFixed(4));   // raw position, for the mobile strip
    });
  }
  var curMark = -1;

  /* --- intro: objects settle on load --- */
  var t0 = performance.now(), intro = reduce ? 1 : 0;

  /* ---------------- frame ---------------- */
  var raf = 0;
  function kick() { if (!raf) raf = requestAnimationFrame(frame); }
  function frame(now) {
    raf = 0;
    var again = false;
    if (intro < 1) { intro = clamp((now - t0) / 1100, 0, 1); again = true; }
    mx += (tmx - mx) * 0.12; my += (tmy - my) * 0.12;
    if (Math.abs(tmx - mx) > 0.002 || Math.abs(tmy - my) > 0.002) again = true;

    var docH = document.documentElement.scrollHeight - vh;
    ruler.style.setProperty('--rp', clamp(scrollY / Math.max(1, docH), 0, 1).toFixed(4));
    var cm = 0;
    secs.forEach(function (s, i) { if (s.getBoundingClientRect().top <= vh * 0.45) cm = i; });
    if (cm !== curMark) { curMark = cm; marks.forEach(function (a, i) { a.setAttribute('aria-current', i === cm ? 'true' : 'false'); }); here.textContent = marks[cm].textContent; }

    if (!reduce) {
      /* HERO */
      var H = pin(hero);
      if (H.r.bottom > -10) {
        var settle = 1 - easeOut(intro);
        var lift = Math.max(settle, ss(0, 0.18, H.p) * (1 - ss(0.8, 1, H.p)));
        var E = ss(0.12, 1, H.p);
        heroObjs.forEach(function (o, i) {
          var d = E * (1 + o.h * 0.08);
          var dx = o.ex[0] * d * vw * 0.75, dy = o.ex[1] * d * vh * 0.9 - settle * (8 + o.h * 6);
          o.set(dx, dy, lift, E * o.ex[0] * 6, mx, my);
        });
        heroCopy.style.opacity = (1 - ss(0.5, 0.9, H.p)).toFixed(3);
        heroCopy.style.translate = '0 ' + (-H.p * 40).toFixed(1) + 'px';
      }

      /* WORK */
      var W = pin(work);
      if (!(W.r.top < vh && W.r.bottom > 0)) root.classList.remove('fab-quiet');
      if (W.r.top < vh && W.r.bottom > 0) {
        var inE = easeOut(W.enter), out = exitOf(W.r);
        var liftW = Math.max(1 - ss(0.55, 1, W.enter), ss(0, 0.5, out));
        var dxIn = (1 - inE) * vw * 0.8, dxOut = -ss(0, 1, out) * vw * 0.9;
        laptopW.set(dxIn + dxOut, (1 - inE) * 40, liftW, (1 - inE) * 5, mx, my);
        phoneW.set((dxIn + dxOut) * 1.12, (1 - inE) * 70, liftW, (1 - inE) * 9, mx, my);
        root.classList.toggle('fab-quiet', mobile && W.r.top < vh * 0.5 && W.r.bottom > vh * 0.5);   // the pinned list's button sits beside the agent bubble
        var q = (W.p - 0.04) / 0.92;
        setActive(clamp(Math.floor(q * items.length), 0, items.length - 1));
      }

      /* NOTEBOOK */
      var N = pin(nbS);
      if (N.r.top < vh && N.r.bottom > 0) {
        var e = easeOut(N.enter), o2 = exitOf(N.r);
        var liftN = Math.max(1 - ss(0.5, 1, N.enter), ss(0, 0.5, o2));
        var nbw = nbObj.el.getBoundingClientRect().width / (1 + liftN * 0.05) || 1;
        if (nbStage < 1 && N.enter > 0.6) nbStage = 1;
        if (nbStage < 2 && N.p >= NB_STEP2) nbStage = 2;
        var dt = nbLast ? Math.min(50, now - nbLast) : 16; nbLast = now;
        if (nbStage >= 1 && nbK1 < 1) { nbK1 = Math.min(1, nbK1 + dt / (nbStage >= 2 ? 450 : NB_T1)); again = true; }
        if (nbStage >= 2 && nbK1 >= 1) {
          if (nbPanK < 1) { nbPanK = Math.min(1, nbPanK + dt / NB_PAN); again = true; }
          else if (nbK2 < 1) { nbK2 = Math.min(1, nbK2 + dt / NB_T2); again = true; }
        }
        var panX = 0;
        if (mobile) {
          var cx = nbObj.el.offsetWidth * (0.265 + ss(0, 1, nbPanK) * 0.475);
          panX = vw / 2 - cx;
        }
        nbPan.style.transform = 'translate3d(' + panX.toFixed(1) + 'px,0,0)';
        nbObj.set((1 - e) * -vw * 0.45 + o2 * -vw * 0.2, (1 - e) * -vh * 0.5 + ss(0, 1, o2) * vh * 0.9, liftN, (1 - e) * 10, mobile ? 0 : mx * 0.4, mobile ? 0 : my * 0.4);
        inks.forEach(function (el, i) { el.style.setProperty('--k', lin(inkWin[i][0], inkWin[i][1], nbK1).toFixed(3)); });
        var step = nbK2 * order.length; // fractional stroke index
        order.forEach(function (pi, k) {
          var f = clamp(step - k, 0, 1), p = paths[pi];
          p.style.strokeDashoffset = (p._L * (1 - f)).toFixed(1);
        });
        texts.forEach(function (t, i) { t.style.setProperty('--o', step >= textAt[i] + 0.7 ? 1 : 0); });
        nbEnd.classList.toggle('is-on', nbK2 >= 1);
      }

      /* FOLDER: mug and the sheets' lift */
      var fr = folder.getBoundingClientRect();
      if (fr.top < vh && fr.bottom > 0) {
        var fe = easeOut(clamp(1 - (fr.top + vh * 0.1) / vh, 0, 1));
        mugF.set((1 - fe) * vw * 0.4, (1 - fe) * -60, 1 - fe, (1 - fe) * -20, mx, my);
        var stickTop = parseFloat(getComputedStyle(root).getPropertyValue('--bar')) + 30;
        sheets.forEach(function (s, i) {
          var t = s.getBoundingClientRect().top - (stickTop + i * (mobile ? 8 : 12));
          s.style.setProperty('--lift', clamp(t / (vh * 0.5), 0, 1).toFixed(3));
        });
      }
    }
    if (again) kick();
  }

  addEventListener('scroll', kick, { passive: true });
  addEventListener('resize', function () {
    vw = innerWidth; vh = innerHeight; mobile = mq.matches;
    [].concat(heroObjs, [laptopW, phoneW, nbObj, mugF]).forEach(function (o) { o.r = getComputedStyle(o.el).getPropertyValue('--r').trim() || '0deg'; o.last = ''; });
    layoutRuler(); kick();
  });
  addEventListener('load', function () { layoutRuler(); kick(); });
  if (document.fonts) document.fonts.ready.then(function () { layoutRuler(); kick(); });
  layoutRuler(); kick();

  /* ---------------- notebook page turn (reduced motion, phones) ---------------- */
  var turn = $('.nb__turn'), onRight = false;
  function placeStatic() {
    if (!reduce) return;
    turn.hidden = !mobile;
    var cx = nbObj.el.offsetWidth * (mobile ? (onRight ? 0.74 : 0.265) : 0.5);
    nbPan.style.transform = mobile ? 'translate3d(' + (vw / 2 - cx).toFixed(1) + 'px,0,0)' : '';
  }
  turn.addEventListener('click', function () {
    onRight = !onRight; placeStatic();
    turn.firstElementChild.textContent = (root.lang === 'en' ? EN : PT2)[onRight ? 'c.back' : 'c.turn'];
  });
  addEventListener('resize', placeStatic); placeStatic();

  /* ---------------- business card ---------------- */
  var card = $('.card'), flip = $('.card__flip');
  function toggleCard() {
    var f = card.dataset.flipped !== 'true';
    card.dataset.flipped = f; flip.setAttribute('aria-pressed', f);
  }
  flip.addEventListener('click', toggleCard);
  $('.card__back').addEventListener('focusin', function () { if (card.dataset.flipped !== 'true') toggleCard(); });
  $('.card__front').addEventListener('click', toggleCard);

  /* ---------------- language ---------------- */
  var EN = {
    'skip': 'Skip to the work', 'cv': 'Download CV', 'cv.s': 'CV',
    'n.mesa': 'Desk', 'n.tela': 'On screen', 'n.caderno': 'Notebook', 'n.pasta': 'Folder', 'n.cartao': 'Card',
    'a.portrait': 'Thalyson Emanuel, portrait',
    'h.meta': 'Dourados, Brazil · remote · English C1', 'h.role': 'AI Engineer & Full-cycle Dev',
    'h.lede': '400+ automations, 100+ AI agents, 8 successful SaaS and digital products of my own, and 50+ systems and websites delivered. 8 years turning technology into results, with attention to every detail.',
    'h.work': 'See the work',
    'w.title': 'On screen, live.',
    's.open': 'Open source', 'w.repo': 'Answers 24/7, runs the sales funnel, follows up, and generates and publishes websites with the Claude Agent SDK. Web panel with costs in US$ and R$, tests and CI.', 'l.code': 'See the code',
    'w.tedspn': 'TEDSP résumé and portfolio', 's.tedsp': 'Open source · my previous résumé site', 'w.tedsp': 'My résumé site in Portuguese and English, previously at tedsptech.com, with case studies synced from GitHub issues and its own panel for publishing content.', 'l.open': 'Open site',
    's.live': 'Live · my own product', 'w.vaga': 'An AI resume funnel: quiz, PDF or Word upload, ATS score, protected preview and payment via Pix.',
    'w.clinicn': 'Conversation intelligence for clinics', 's.clinic': 'Case study · healthtech, 2026', 'w.clinic': 'Turns WhatsApp conversations between front desks and patients into metrics, a CRM with an automatic Kanban board and AI reports. Used by more than 30 clinics.', 'l.case': 'Read the case study',
    'w.central': 'An AI job board: imports posts from Instagram, writes the text and artwork, and publishes now or on a schedule to many WhatsApp groups.',
    'w.all': 'See all projects',     'w.foot': 'The live websites on this list run on my own server: Docker Swarm, Traefik and Coolify, with automatic HTTPS.',
    'c.title': 'Before the code, a question.',
    'c.lede': 'I start with the process, not the tool. A system is done when nobody has to remember anything, not even when the API goes down.',
    'c.end': 'One appointment on the calendar. Exactly one, even with a failure halfway through.',
    'c.q1': 'Which step still', 'c.q2': 'depends on someone', 'c.q3': 'remembering to do it?',
    'c.n1': 'understand how the business works', 'c.n2': 'design the solution with the people who do the work', 'c.n3': 'build with queues, retries, logs and alerts', 'c.n4': 'document it so the team can carry on',
    'f.t': 'How an appointment request reaches the calendar',
    'f.d': 'A patient asks for a time slot on WhatsApp. The message is classified and queued. The agent, with RAG and MCP, picks the slot. The calendar API does not respond. The queue keeps the request and retries. A unique key makes sure the slot is booked only once. Result: one appointment on the calendar. If it fails again, a supervisor is notified.',
    'f.a': 'asks for a slot on WhatsApp', 'f.b': 'classify and queue it', 'f.c': 'agent (RAG + MCP) picks', 'f.e': 'clinic calendar', 'f.fail': 'the API timed out', 'f.retry': 'queue keeps it, retries', 'f.key': 'unique key', 'f.once': 'booked exactly once', 'f.ok': '1 appointment booked',
    'p.title': 'The folder.', 'p.lede': 'For recruiters: roles, dates and what I did at each place.',
    'p.f1': 'Remote work', 'p.f2': 'UTC−4, overlaps US business hours', 'p.f3': 'English C1 (EF SET)', 'p.f4': 'Native Portuguese', 'p.f5': 'Basic Spanish',
    'm.oct': 'Oct', 'm.now': 'present', 'm.mar': 'Mar', 'm.jan': 'Jan', 'm.aug': 'Aug', 'm.feb': 'Feb',
    'p.us': '(USA)', 'p.remote': 'remote',
    'p.df': 'AI systems and automations for a marketing agency in the United States.',
    'p.foltzr': 'AI & Automation Consultant',
    'p.foltz': 'Consulting for more than 20 clients: I learn how their teams work, design the solution and build agents and integrations for customer service, lead qualification and sales. I document everything so the team can carry on.',
    'p.b2r': 'Automation & AI Solutions · led the technology team',
    'p.b2': 'More than 300 workflows with n8n, Python and JavaScript. AI presales agents for more than 50 clinics, CRM and calendar integrations, and a content tool that brought a three-day process down to minutes.',
    'p.niur': 'Software Developer', 'p.niu': 'Registration platform for beach tennis tournaments, with checkout and Pix payments. More than 100 registrations sold.',
    'p.paxr': 'Junior Software Developer', 'p.pax': 'Internal HR CRM with React interfaces, dashboards and reusable components. From wireframes to the design system in Figma.',
    'p.edw': 'Education and projects without a public screen', 'p.ed': 'Systems Analysis and Development, UNIGRAN', 'p.edr': 'in progress · before that, Discord bots in Python (2021)',
    'p.x1': 'Customer service system with 10 modules, agents, MCP and integrations with clinic systems',
    'p.x2': 'WhatsApp conversation intelligence: more than 30 clinics and more than 100,000 conversations analyzed',
    'p.x3': 'Recruitment management with Kanban in React, Go and PostgreSQL',
    'k.title': 'The desk is clear.<br>All that’s left is to talk.', 'k.flip': 'Click here to flip the card', 'k.where': 'Dourados, Brazil · remote',
    'k.cvk': 'CV', 'k.cvt': 'One page, with everything on this desk.',
    'c.turn': 'See the drawing', 'c.back': 'Back to the question'
  };
  var META = {
    pt: { title: document.title, desc: $('meta[name="description"]').content },
    en: { title: 'Thalyson Emanuel · AI & Automation Developer', desc: 'Thalyson Emanuel (TEDSP): AI agents, automations and websites for customer service, marketing and sales. Remote, English C1. CV in English and Portuguese.' }
  };
  var PT2 = { 'c.turn': 'Ver o desenho', 'c.back': 'Voltar à pergunta' };
  var PT = {}, PTalt = {};
  var nodes = $$('[data-i18n]'), altNodes = $$('[data-i18n-alt]');
  nodes.forEach(function (n) { PT[n.dataset.i18n] = n instanceof SVGElement ? n.textContent : n.innerHTML; });
  altNodes.forEach(function (n) { PTalt[n.dataset.i18nAlt] = n.alt; });
  function setLang(l) {
    nodes.forEach(function (n) {
      var k = n.dataset.i18n, v = l === 'en' ? EN[k] : PT[k];
      if (v == null) return;
      if (n instanceof SVGElement) n.textContent = v; else n.innerHTML = v;
    });
    altNodes.forEach(function (n) { var k = n.dataset.i18nAlt; n.alt = l === 'en' ? EN[k] : PTalt[k]; });
    $$('[data-cv]').forEach(function (a) { a.href = 'assets/thalyson-emanuel-cv-' + l + '.pdf'; });
    $$('[data-lang]').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.lang === l); });
    root.lang = l === 'en' ? 'en' : 'pt-BR';
    document.title = META[l].title; $('meta[name="description"]').content = META[l].desc;
    if (curMark >= 0) here.textContent = marks[curMark].textContent;
    renderWork(); if (window.TedspChat) window.TedspChat.lang();
    requestAnimationFrame(layoutRuler);
  }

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
  $$('[data-lang]').forEach(function (b) { b.addEventListener('click', function () { rememberLang(b.dataset.lang); setLang(b.dataset.lang); }); });
  if (detectLang() === 'en') setLang('en');
})();
