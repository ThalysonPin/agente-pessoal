/* Agente pessoal: the chat dialog. Talks to /api/agent/chat (SSE), keeps the conversation in
   sessionStorage and mirrors the last lines onto the laptop and phone screens in the work section. */
(function () {
  'use strict';
  var KEY = 'tedsp-agent-chat';
  var root = document.documentElement;
  var cfg = window.TEDSP_AGENT || null;
  var msgs = [];
  try { msgs = JSON.parse(sessionStorage.getItem(KEY) || '[]').filter(function (m) { return m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string'; }).slice(-24); } catch (e) { msgs = []; }
  var busy = false, dlg, log, form, input, send, chips, note, lastFocus;

  var T = {
    pt: { title: 'Agente pessoal do Thalyson', sub: 'Responde com base no perfil, na experiência e nos projetos dele.', ph: 'Escreva sua pergunta', send: 'Enviar', close: 'Fechar', clear: 'Nova conversa',
          ai: 'É um agente de IA: pode errar. Para assuntos sérios, fale direto com o Thalyson.', off: 'O agente está sendo configurado. Volte em breve.',
          fail: 'Não consegui responder agora. Tente de novo em instantes.', busy: 'Muitas mensagens seguidas. Espere alguns minutos e tente de novo.', src: 'Fontes', you: 'Você', bot: 'Agente', idle: 'Pergunte algo ao agente.' },
    en: { title: "Thalyson's personal agent", sub: 'Answers from his profile, experience and projects.', ph: 'Type your question', send: 'Send', close: 'Close', clear: 'New chat',
          ai: 'This is an AI agent and it can make mistakes. For anything serious, talk to Thalyson directly.', off: 'The agent is being set up. Check back soon.',
          fail: "I couldn't answer right now. Please try again in a moment.", busy: 'Too many messages in a row. Wait a few minutes and try again.', src: 'Sources', you: 'You', bot: 'Agent', idle: 'Ask the agent something.' }
  };
  function L() { return root.lang === 'en' ? 'en' : 'pt'; }
  function t(k) { return T[L()][k]; }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function save() { try { sessionStorage.setItem(KEY, JSON.stringify(msgs.slice(-24))); } catch (e) {} }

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

  function build() {
    if (dlg) return;
    dlg = el('dialog', 'chat');
    dlg.setAttribute('aria-labelledby', 'chat-title');
    var head = el('header', 'chat__head');
    var mark = el('span', 'chat__mark', 't.'); mark.setAttribute('aria-hidden', 'true');
    var hw = el('div', 'chat__hw');
    var h = el('h2', 'chat__title'); h.id = 'chat-title';
    var sub = el('p', 'chat__sub');
    hw.appendChild(h); hw.appendChild(sub);
    var clear = el('button', 'chat__clear'); clear.type = 'button';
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
    dlg.addEventListener('click', function (e) { if (e.target === dlg) close(); });
    dlg.addEventListener('close', function () { root.classList.remove('chat-open'); if (lastFocus && lastFocus.focus) lastFocus.focus(); });
    labels();
  }
  function grow() { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 140) + 'px'; }
  function labels() {
    if (!dlg) return;
    $('.chat__title').textContent = t('title');
    $('.chat__sub').textContent = t('sub');
    $('.chat__clear').textContent = t('clear');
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
    if (!msgs.length && cfg && cfg.available) sug.forEach(function (s) {
      var b = el('button', 'chat__chip', s); b.type = 'button';
      b.addEventListener('click', function () { ask(s); });
      chips.appendChild(b);
    });
    chips.hidden = !chips.childNodes.length;
    var on = !!(cfg && cfg.available);
    input.disabled = !on || busy; send.disabled = !on || busy;
    log.scrollTop = log.scrollHeight;
  }

  function ask(q) {
    q = (q || '').trim().slice(0, 800);
    if (!q || busy || !(cfg && cfg.available)) return;
    busy = true; input.value = ''; grow();
    msgs.push({ role: 'user', content: q });
    var reply = { role: 'assistant', content: '' };
    msgs.push(reply);
    paint();
    var row = log.lastChild, body = row.querySelector('.chat__text');
    row.classList.add('is-typing');
    var history = msgs.slice(0, -1).filter(function (m) { return !m.error; }).slice(-12)
      .map(function (m) { return { role: m.role, content: m.content.slice(0, 1500) }; });

    fetch('/api/agent/chat', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: JSON.stringify({ messages: history, lang: L() }) })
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
              if (ev.t) { reply.content += ev.t; rich(body, reply.content); row.classList.remove('is-typing'); log.scrollTop = log.scrollHeight; mirror(); }
              if (ev.done) { reply.sources = ev.sources || []; }
            });
            return pump();
          });
        }
        return pump();
      })
      .then(function () { if (!reply.content) throw new Error('fail'); })
      .catch(function (e) {
        reply.error = true;
        reply.content = e.message === 'busy' ? t('busy') : e.message === 'off' ? t('off') : t('fail');
        if (e.message === 'off' && cfg) cfg.available = false;
      })
      .then(function () {
        busy = false;
        save(); paint(); mirror();
        if (!matchMedia('(pointer: coarse)').matches) input.focus();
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
      var hint = el('p', 'agentscreen__hint', (cfg && cfg.available) ? (L() === 'en' ? 'Type a question…' : 'Escreva uma pergunta…') : '');
      if (cfg && cfg.available) lg.appendChild(hint);
    });
  }

  function open() {
    build();
    lastFocus = document.activeElement;
    labels();
    if (!dlg.open) { if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', ''); }
    root.classList.add('chat-open');
    if (!matchMedia('(pointer: coarse)').matches || !msgs.length) setTimeout(function () { if (!input.disabled) input.focus(); }, 30);
  }
  function close() { if (dlg && dlg.open) { if (dlg.close) dlg.close(); else { dlg.removeAttribute('open'); root.classList.remove('chat-open'); } } }

  document.addEventListener('tedsp:agent', function (e) { cfg = e.detail || cfg; labels(); mirror(); });
  window.TedspChat = { open: open, close: close, mirror: mirror, lang: function () { labels(); mirror(); } };
})();
