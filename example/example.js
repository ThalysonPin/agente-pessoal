// The chat reads its settings (welcome text, suggestions, on/off) from the `tedsp:agent` event.
fetch('/api/projects', { headers: { Accept: 'application/json' } })
  .then(function (r) { return r.json(); })
  .then(function (j) {
    window.TEDSP_AGENT = j.agent;
    document.dispatchEvent(new CustomEvent('tedsp:agent', { detail: j.agent }));
    var b = document.getElementById('talk');
    b.disabled = false;
    b.addEventListener('click', function () { window.TedspChat.open(); });
    if (!j.agent.available) document.getElementById('state').textContent = 'O agente ainda não tem a chave da OpenRouter. Configure no painel.';
  })
  .catch(function () { document.getElementById('state').textContent = 'A API não respondeu.'; });
