/* Agente pessoal: floating avatar bubble + chat. Talks to /api/agent/chat (SSE), keeps the conversation in
   sessionStorage, mirrors the last lines onto the work-section screens and lets the agent open a part of the
   site: the model ends an answer with [[abrir:ALVO]] and the page runs window.TedspSite.go(ALVO). */
(function () {
  'use strict';
  var KEY = 'tedsp-agent-chat', TIPKEY = 'tedsp-agent-tip';
  var root = document.documentElement;
  var cfg = window.TEDSP_AGENT || null;
  var AV = (window.TEDSP_AGENT_AVATAR || 'assets/agent/');
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var mqMobile = matchMedia('(max-width: 600px), (max-width: 900px) and (orientation: portrait)');
  var fine = matchMedia('(hover: hover) and (pointer: fine)');
  var msgs = [];
  try { msgs = JSON.parse(sessionStorage.getItem(KEY) || '[]').filter(function (m) { return m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string'; }).slice(-24); } catch (e) { msgs = []; }
  var busy = false, dlg, log, form, input, send, chips, note, lastFocus, fab, tip, pill;

  var T = {
    pt: { title: 'Agente do Thalyson', sub: 'IA treinada no perfil, na experiência e nos projetos dele.', ph: 'Escreva sua pergunta', send: 'Enviar', close: 'Fechar', clear: 'Nova conversa',
          ai: 'É um agente de IA: pode errar. Para assuntos sérios, fale direto com o Thalyson.', off: 'O agente está sendo configurado. Volte em breve.',
          fail: 'Não consegui responder agora. Tente de novo em instantes.', busy: 'Muitas mensagens seguidas. Espere alguns minutos e tente de novo.', src: 'Fontes', you: 'Você', bot: 'Agente', idle: 'Pergunte algo ao agente.',
          fab: 'Conversar com o agente de IA do Thalyson', pill: 'Fale com meu agente de IA', pills: 'Fale com meu agente', tip: 'Oi! Sou o agente de IA do Thalyson. Pergunte sobre os projetos, a experiência ou como ele trabalha.', tipx: 'Dispensar',
          showing: 'Mostrando', again: 'Mostrar de novo', online: 'online', soon: 'em configuração' },
    en: { title: "Thalyson's agent", sub: 'AI trained on his profile, experience and projects.', ph: 'Type your question', send: 'Send', close: 'Close', clear: 'New chat',
          ai: 'This is an AI agent and it can make mistakes. For anything serious, talk to Thalyson directly.', off: 'The agent is being set up. Check back soon.',
          fail: "I couldn't answer right now. Please try again in a moment.", busy: 'Too many messages in a row. Wait a few minutes and try again.', src: 'Sources', you: 'You', bot: 'Agent', idle: 'Ask the agent something.',
          fab: "Chat with Thalyson's AI agent", pill: 'Talk to my AI agent', pills: 'Talk to my agent', tip: "Hi! I'm Thalyson's AI agent. Ask about his projects, experience or how he works.", tipx: 'Dismiss',
          showing: 'Showing', again: 'Show again', online: 'online', soon: 'being set up' }
  };
  function L() { return root.lang === 'en' ? 'en' : 'pt'; }
  function t(k) { return T[L()][k]; }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function save() { try { sessionStorage.setItem(KEY, JSON.stringify(msgs.slice(-24))); } catch (e) {} }
  function on() { return !!(cfg && cfg.available); }
  function docked() { return !mqMobile.matches; }

  /* ---------- site actions ---------- */
  var ACT = /\[\[\s*abrir\s*:\s*([^\]\s]+?)\s*\]\]/gi;
  function visible(text) {           // what the visitor sees: no action tags, no half-streamed "[[..."
    var s = text.replace(ACT, '');
    var k = s.lastIndexOf('[[');
    if (k !== -1 && s.indexOf(']]', k) === -1) s = s.slice(0, k);
    return s.replace(/[ \t]+\n/g, '\n').replace(/\s+$/, '');
  }
  function lastAction(text) { var m, last = null; ACT.lastIndex = 0; while ((m = ACT.exec(text))) last = m[1]; return last; }
  function runAction(target) {
    var site = window.TedspSite;
    if (!site || !site.has(target)) return null;
    var label = site.label(target);
    if (!docked() && dlg && dlg.open) { close(); setTimeout(function () { site.go(target); }, 260); toast(label); }
    else site.go(target);
    return label;
  }

  /* text → DOM, with safe links (http/https only) and **bold**; never innerHTML */
  function rich(target, text) {
    target.textContent = '';
    var re = /(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"])|\*\*([^*]+)\*\*/g, last = 0, m;
    while ((m = re.exec(text))) {
      if (m.index > last) target.appendChild(document.createTextNode(text.slice(last, m.index)));
      if (m[1]) { var a = el('a', '', m[1].replace(/^https?:\/\//, '')); a.href = m[1]; a.target = '_blank'; a.rel = 'noopener nofollow'; target.appendChild(a); }
      else target.appendChild(el('strong', '', m[2]));
      last = re.lastIndex;
    }
    if (last < text.length) target.appendChild(document.createTextNode(text.slice(last)));
  }

  /* ---------- the floating avatar ---------- */
  function avatarImgs(parent) {
    var a = new Image(); a.className = 'agent-fab__img agent-fab__img--idle'; a.alt = ''; a.width = 480; a.height = 480; a.decoding = 'async'; a.src = AV + 'avatar-idle.webp';
    var b = new Image(); b.className = 'agent-fab__img agent-fab__img--wave'; b.alt = ''; b.width = 480; b.height = 480; b.decoding = 'async'; b.src = AV + 'avatar-wave.webp';
    a.onerror = function () { var w = parent.closest('.agent-fab'); if (w) w.classList.add('is-noavatar'); };
    parent.appendChild(a); parent.appendChild(b);
  }
  function buildFab() {
    var wrap = el('div', 'agent-fab');
    fab = el('button', 'agent-fab__btn'); fab.type = 'button'; fab.setAttribute('aria-haspopup', 'dialog'); fab.setAttribute('aria-expanded', 'false');
    var tilt = el('span', 'agent-fab__tilt');
    var disc = el('span', 'agent-fab__disc');
    disc.innerHTML = '<svg class="agent-fab__icon" viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.2 3.6c-.5.4-1.3.1-1.3-.6V16A2.5 2.5 0 0 1 4 13.5z" fill="currentColor"/></svg>';
    var fig = el('span', 'agent-fab__fig'); avatarImgs(fig);
    var dot = el('span', 'agent-fab__dot');
    tilt.appendChild(disc); tilt.appendChild(fig); tilt.appendChild(dot);
    fab.appendChild(tilt);
    pill = el('span', 'agent-fab__pill'); pill.setAttribute('aria-hidden', 'true');
    tip = el('div', 'agent-tip'); tip.hidden = true; tip.setAttribute('role', 'status');
    var tipText = el('p', 'agent-tip__text');
    var tipX = el('button', 'agent-tip__x'); tipX.type = 'button';
    tipX.innerHTML = '<svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
    tipX.addEventListener('click', function (e) { e.stopPropagation(); hideTip(); });
    tipText.addEventListener('click', function () { hideTip(); open(); });
    tip.appendChild(tipText); tip.appendChild(tipX);
    wrap.appendChild(tip); wrap.appendChild(pill); wrap.appendChild(fab);
    document.body.appendChild(wrap);
    fab.addEventListener('click', function () { hideTip(); if (dlg && dlg.open) close(); else open(); });
    fab.addEventListener('pointerenter', function () { if (fine.matches) wave(); });
    fab.addEventListener('focus', function () { wave(); });
    fabLabels();
    motion(wrap, tilt);
    setTimeout(function () { wave(); }, reduce ? 0 : 1300);
    var seen = false; try { seen = sessionStorage.getItem(TIPKEY) === '1'; } catch (e) {}
    if (!seen) setTimeout(function () { if (!(dlg && dlg.open)) showTip(); }, 3200);
    setInterval(function () { if (!document.hidden && !(dlg && dlg.open)) wave(); }, 21000);
  }
  function fabLabels() {
    if (!fab) return;
    fab.setAttribute('aria-label', t('fab') + ' (' + (on() ? t('online') : t('soon')) + ')');
    pill.textContent = '';
    pill.appendChild(el('span', 'agent-fab__pill-l', t('pill')));
    pill.appendChild(el('span', 'agent-fab__pill-s', t('pills')));
    tip.querySelector('.agent-tip__text').textContent = t('tip');
    tip.querySelector('.agent-tip__x').setAttribute('aria-label', t('tipx'));
    fab.parentNode.classList.toggle('is-off', !on());
  }
  var waving = 0;
  function wave() {
    if (!fab || Date.now() - waving < 3000) return;
    waving = Date.now();
    var w = fab.parentNode;
    w.classList.remove('is-waving'); void w.offsetWidth; w.classList.add('is-waving');
    setTimeout(function () { w.classList.remove('is-waving'); }, 2100);
  }
  function showTip() { if (!tip) return; tip.hidden = false; requestAnimationFrame(function () { tip.classList.add('is-in'); }); wave(); setTimeout(hideTip, 9000); }
  function hideTip() { if (!tip || tip.hidden) return; tip.classList.remove('is-in'); setTimeout(function () { tip.hidden = true; }, 250); try { sessionStorage.setItem(TIPKEY, '1'); } catch (e) {} }
  function toast(label) {
    if (!fab) return;
    var tt = el('div', 'agent-toast', t('showing') + ': ' + label);
    tt.setAttribute('role', 'status');
    fab.parentNode.appendChild(tt);
    requestAnimationFrame(function () { tt.classList.add('is-in'); });
    setTimeout(function () { tt.classList.remove('is-in'); setTimeout(function () { tt.remove(); }, 300); }, 2600);
    wave();
  }
  /* 3D: the bubble tilts toward the pointer; the figure sits on its own plane in front of the disc */
  function motion(wrap, tilt) {
    if (reduce || !fine.matches) return;
    var tx = 0, ty = 0, cx = 0, cy = 0, raf = 0;
    function frame() {
      cx += (tx - cx) * 0.12; cy += (ty - cy) * 0.12;
      tilt.style.setProperty('--rx', cy.toFixed(2) + 'deg');
      tilt.style.setProperty('--ry', cx.toFixed(2) + 'deg');
      raf = (Math.abs(tx - cx) > 0.05 || Math.abs(ty - cy) > 0.05) ? requestAnimationFrame(frame) : 0;
    }
    addEventListener('pointermove', function (e) {
      var r = fab.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      var dx = (e.clientX - x) / Math.max(innerWidth * 0.5, 1), dy = (e.clientY - y) / Math.max(innerHeight * 0.5, 1);
      tx = Math.max(-1, Math.min(1, dx)) * 16; ty = Math.max(-1, Math.min(1, -dy)) * 11;
      if (!raf) raf = requestAnimationFrame(frame);
    }, { passive: true });
  }

  /* ---------- the chat ---------- */
  function build() {
    if (dlg) return;
    dlg = el('dialog', 'chat');
    dlg.setAttribute('aria-labelledby', 'chat-title');
    var head = el('header', 'chat__head');
    var mark = el('span', 'chat__avatar'); mark.setAttribute('aria-hidden', 'true');
    var mi = new Image(); mi.alt = ''; mi.onerror = function () { mark.classList.add('is-empty'); mi.remove(); }; mi.src = AV + 'avatar-idle.webp'; mi.width = 480; mi.height = 480; mark.appendChild(mi);
    var hw = el('div', 'chat__hw');
    var h = el('h2', 'chat__title'); h.id = 'chat-title';
    var sub = el('p', 'chat__sub');
    hw.appendChild(h); hw.appendChild(sub);
    var clear = el('button', 'chat__clear'); clear.type = 'button';
    clear.innerHTML = '<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M4 10a6 6 0 1 0 1.8-4.3M4 3.5v3.2h3.2" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    clear.addEventListener('click', function () { if (busy) return; msgs = []; save(); paint(); mirror(); input.focus(); });
    var x = el('button', 'chat__x'); x.type = 'button'; x.innerHTML = '<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
    x.addEventListener('click', close);
    head.appendChild(mark); head.appendChild(hw); head.appendChild(clear); head.appendChild(x);
    log = el('div', 'chat__log'); log.setAttribute('role', 'log'); log.setAttribute('aria-live', 'polite');
    chips = el('div', 'chat__chips');
    form = el('form', 'chat__form');
    input = el('textarea', 'chat__input'); input.rows = 1; input.maxLength = 800; input.name = 'q'; input.autocomplete = 'off';
    send = el('button', 'chat__send btn btn--accent btn--sm'); send.type = 'submit';
    form.appendChild(input); form.appendChild(send);
    note = el('p', 'chat__note');
    dlg.appendChild(head); dlg.appendChild(log); dlg.appendChild(chips); dlg.appendChild(form); dlg.appendChild(note);
    document.body.appendChild(dlg);

    form.addEventListener('submit', function (e) { e.preventDefault(); ask(input.value); });
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); ask(input.value); } });
    input.addEventListener('input', grow);
    dlg.addEventListener('keydown', function (e) { if (e.key === 'Escape') { e.preventDefault(); close(); } });
    dlg.addEventListener('click', function (e) { if (e.target === dlg) close(); });
    dlg.addEventListener('close', function () {
      root.classList.remove('chat-open', 'chat-docked');
      if (fab) fab.setAttribute('aria-expanded', 'false');
      if (lastFocus && lastFocus.focus && document.contains(lastFocus)) lastFocus.focus({ preventScroll: true });
    });
    labels();
  }
  function grow() { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 140) + 'px'; }
  function labels() {
    fabLabels();
    if (!dlg) return;
    $('.chat__title').textContent = t('title');
    $('.chat__sub').textContent = t('sub');
    $('.chat__clear').setAttribute('aria-label', t('clear')); $('.chat__clear').title = t('clear');
    $('.chat__x').setAttribute('aria-label', t('close'));
    input.placeholder = t('ph'); input.setAttribute('aria-label', t('ph'));
    send.textContent = t('send');
    note.textContent = t('ai');
    paint();
  }
  function $(s) { return dlg.querySelector(s); }

  function bubble(m) {
    var row = el('div', 'chat__msg chat__msg--' + (m.role === 'user' ? 'me' : 'bot') + (m.error ? ' chat__msg--err' : ''));
    var who = el('span', 'chat__who', m.role === 'user' ? t('you') : t('bot'));
    var body = el('p', 'chat__text'); rich(body, m.content);
    row.appendChild(who); row.appendChild(body);
    if (m.action && window.TedspSite && window.TedspSite.has(m.action)) {
      var b = el('button', 'chat__act'); b.type = 'button';
      b.appendChild(el('span', 'chat__act-k', t('showing')));
      b.appendChild(document.createTextNode(window.TedspSite.label(m.action)));
      b.title = t('again');
      b.addEventListener('click', function () { runAction(m.action); });
      row.appendChild(b);
    }
    if (m.sources && m.sources.length) row.appendChild(el('span', 'chat__src', t('src') + ': ' + m.sources.join(' · ')));
    return row;
  }
  function paint() {
    if (!log) return;
    log.textContent = '';
    var welcome = cfg && cfg['welcome_' + L()];
    log.appendChild(bubble({ role: 'assistant', content: (cfg && cfg.available === false) ? t('off') : (welcome || t('idle')) }));
    msgs.forEach(function (m) { log.appendChild(bubble(m)); });
    chips.textContent = '';
    var sug = (cfg && cfg['suggestions_' + L()]) || [];
    if (!msgs.length && on()) sug.forEach(function (s) {
      var b = el('button', 'chat__chip', s); b.type = 'button';
      b.addEventListener('click', function () { ask(s); });
      chips.appendChild(b);
    });
    chips.hidden = !chips.childNodes.length;
    input.disabled = !on() || busy; send.disabled = !on() || busy;
    log.scrollTop = log.scrollHeight;
  }

  function ask(q) {
    q = (q || '').trim().slice(0, 800);
    if (!q || busy || !on()) return;
    busy = true; input.value = ''; grow();
    msgs.push({ role: 'user', content: q });
    var reply = { role: 'assistant', content: '' }, raw = '';
    msgs.push(reply);
    paint();
    var row = log.lastChild, body = row.querySelector('.chat__text');
    row.classList.add('is-typing');
    var history = msgs.slice(0, -1).filter(function (m) { return !m.error; }).slice(-12)
      .map(function (m) { return { role: m.role, content: m.content.slice(0, 1500) }; });
    var page = window.TedspSite ? window.TedspSite.where() : '';

    fetch('/api/agent/chat', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: JSON.stringify({ messages: history, lang: L(), page: page }) })
      .then(function (r) {
        if (r.status === 429) throw new Error('busy');
        if (!r.ok || !r.body) throw new Error('fail');
        var reader = r.body.getReader(), dec = new TextDecoder(), buf = '';
        function pump() {
          return reader.read().then(function (res) {
            if (res.done) return;
            buf += dec.decode(res.value, { stream: true });
            var parts = buf.split('\n\n'); buf = parts.pop();
            parts.forEach(function (p) {
              var line = p.split('\n').filter(function (x) { return x.indexOf('data:') === 0; }).map(function (x) { return x.slice(5).trim(); }).join('');
              if (!line) return;
              var ev; try { ev = JSON.parse(line); } catch (e) { return; }
              if (ev.error) throw new Error(ev.error === 'unavailable' ? 'off' : 'fail');
              if (ev.t) {
                raw += ev.t; reply.content = visible(raw);
                rich(body, reply.content);
                if (reply.content) row.classList.remove('is-typing');
                log.scrollTop = log.scrollHeight; mirror();
              }
              if (ev.done) { reply.sources = ev.sources || []; }
            });
            return pump();
          });
        }
        return pump();
      })
      .then(function () {
        if (!reply.content) throw new Error('fail');
        var target = lastAction(raw);
        if (target && window.TedspSite && window.TedspSite.has(target)) { reply.action = target; setTimeout(function () { runAction(target); }, 350); }
      })
      .catch(function (e) {
        reply.error = true;
        reply.content = e.message === 'busy' ? t('busy') : e.message === 'off' ? t('off') : t('fail');
        if (e.message === 'off' && cfg) { cfg.available = false; fabLabels(); }
      })
      .then(function () {
        busy = false;
        save(); paint(); mirror();
        if (dlg.open && !matchMedia('(pointer: coarse)').matches) input.focus({ preventScroll: true });
      });
  }

  /* the laptop and phone screens in the work section show the conversation */
  function mirror() {
    var logs = document.querySelectorAll('.agentscreen__log');
    if (!logs.length) return;
    var welcome = cfg && cfg['welcome_' + L()];
    var shown = msgs.filter(function (m) { return m.content; }).slice(-4);
    if (!shown.length) shown = [{ role: 'assistant', content: (cfg && cfg.available === false) ? t('off') : (welcome || t('idle')) }];
    Array.prototype.forEach.call(logs, function (lg) {
      lg.textContent = '';
      shown.forEach(function (m) {
        var p = el('p', 'agentscreen__msg agentscreen__msg--' + (m.role === 'user' ? 'me' : 'bot'));
        var c = m.content.replace(/\*\*/g, '');
        p.textContent = c.length > 220 ? c.slice(0, 217) + '…' : c;
        lg.appendChild(p);
      });
      if (on()) lg.appendChild(el('p', 'agentscreen__hint', L() === 'en' ? 'Type a question…' : 'Escreva uma pergunta…'));
    });
  }

  function open() {
    build();
    hideTip();
    lastFocus = document.activeElement;
    labels();
    if (!dlg.open) {
      if (docked()) { dlg.classList.add('chat--dock'); dlg.show(); root.classList.add('chat-docked'); }
      else { dlg.classList.remove('chat--dock'); if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', ''); }
    }
    root.classList.add('chat-open');
    log.scrollTop = log.scrollHeight;   // reopened with history: show the latest lines
    if (fab) fab.setAttribute('aria-expanded', 'true');
    if (!matchMedia('(pointer: coarse)').matches || !msgs.length) setTimeout(function () { if (!input.disabled) input.focus({ preventScroll: true }); }, 30);
  }
  function close() { if (dlg && dlg.open) { if (dlg.close) dlg.close(); else { dlg.removeAttribute('open'); root.classList.remove('chat-open', 'chat-docked'); } } }

  /* leaving for another page of the site: remember to reopen the docked chat there */
  function carry() { try { if (dlg && dlg.open && docked()) sessionStorage.setItem('tedsp-chat-reopen', '1'); } catch (e) {} }
  var reopen = false; try { reopen = sessionStorage.getItem('tedsp-chat-reopen') === '1'; sessionStorage.removeItem('tedsp-chat-reopen'); } catch (e) {}

  document.addEventListener('tedsp:agent', function (e) {
    cfg = e.detail || cfg; labels(); mirror();
    if (reopen && docked() && cfg && cfg.available) { reopen = false; open(); }
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', buildFab); else buildFab();
  window.TedspChat = { open: open, close: close, carry: carry, mirror: mirror, lang: function () { labels(); mirror(); } };
})();
