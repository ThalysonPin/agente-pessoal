# Portfólio pessoal com agente de IA (TEDSP)

O meu portfólio pessoal, com um agente de IA que responde perguntas sobre a minha
experiência, os meus projetos e o meu jeito de trabalhar.

- **Site:** HTML, CSS e JavaScript puro, sem framework.
- **Agente:** **Python (FastAPI)**, com **RAG na Pinecone** e o LLM via **OpenRouter** ou pela **API do Claude** (SDK oficial da Anthropic), escolhido no painel.
- **Servidor:** o mesmo servidor entrega o site e tem um painel protegido por login, onde configuro o agente, a base de conhecimento e os projetos que aparecem no portfólio.

## O site: uma mesa de trabalho vista de cima

A página é uma mesa com objetos de verdade (notebook, celular, caderno, pasta, cartão). Cada seção usa o scroll de
um jeito diferente:

1. **Mesa:** apresentação. Os objetos se acomodam ao carregar e saem da mesa conforme o scroll.
2. **Na tela, no ar:** os projetos aparecem no notebook e no celular, um por vez, enquanto a lista avança.
   Cada projeto mostra as tecnologias usadas, com Python destacado. Os estudos de caso apontam para as issues do repositório
   [tedsp-portfolio](https://github.com/ThalysonPin/tedsp-portfolio/issues).
   O botão **Ver todos os projetos** abre [/projetos/](projetos/), com todos os projetos, o GitHub e o LinkedIn.
3. **Caderno:** como eu penso um projeto, em três passos.
   - A primeira página se escreve sozinha.
   - Um scroll vira para a segunda, que desenha o fluxo sozinha.
   - O próximo scroll sai da seção.
4. **Pasta:** experiência e formação, em folhas que se empilham.
5. **Cartão:** contato e currículo. O cartão vira com um clique.

Detalhes:

- **Navegação:**
  - no computador, uma régua de corte na lateral mostra a seção atual;
  - no celular, ela vira uma faixa de progresso sob o topo.
- **Idiomas:** português para quem está no Brasil e inglês para o resto do mundo, pelo fuso horário do navegador (sem consultar IP). A escolha feita no topo vale nas próximas visitas, e `?lang=pt|en` força o idioma.
- **Movimento reduzido:** com `prefers-reduced-motion`, nada fica preso ao scroll e todo o conteúdo aparece resolvido.
- **Lista de projetos:** vem de `/api/projects`, gerenciada no painel. Sem o servidor, a página mostra a lista que está no HTML.
- **Motor das animações:** [scrollcraft.js](scrollcraft.js) e [scrollcraft.css](scrollcraft.css) formam o motor genérico. As animações desta página estão em [site.js](site.js).

**O que não está aqui:** a pasta `assets/` (fotos, avatar do agente, currículos e capturas de tela) é pessoal e fica
fora do repositório. O site roda sem ela, só sem as imagens.

## Como o agente funciona

```
visitante ──► site ──► POST /api/agent/chat (SSE)
                           │
                           ├─ 1. busca na Pinecone (embeddings integrados, multilingual-e5-large)
                           │      com a pergunta atual e a anterior, para não perder o assunto
                           ├─ 2. monta o prompt: instruções + CONTEXTO recuperado + conversa
                           └─ 3. OpenRouter ou Claude em streaming ──► o texto chega ao navegador enquanto é gerado
```

- **Base de conhecimento.**
  - São documentos em texto ou Markdown, editados no painel.
  - Cada documento é cortado em trechos de cerca de 900 caracteres, com 150 de sobreposição, e enviado com `upsert_records`.
  - A Pinecone gera os embeddings sozinha, então não é preciso outra chave de embeddings.
- **Respostas.**
  - O agente responde só com o que está no CONTEXTO. Se não sabe, diz que não sabe e indica um canal de contato.
  - As regras ficam nas instruções do sistema, editáveis no painel: falar na terceira pessoa, no máximo 120 palavras, não inventar números nem empresas, nunca informar o e-mail.
- **Falhas.** Se a busca falhar, o agente responde sem contexto (ou seja, diz que não sabe) em vez de quebrar. Erros da OpenRouter e da Pinecone ficam só no log do servidor.
- **No site** ([agent-chat.js](agent-chat.js) e [agent-chat.css](agent-chat.css)):
  - um `<dialog>` acessível, em tela cheia no celular;
  - sugestões de perguntas, respostas em streaming e links seguros, sem `innerHTML`;
  - conversa guardada no `sessionStorage`;
  - aviso de que é uma IA.

  No portfólio, as telas do notebook e do celular mostram a conversa ao vivo.

## Ações no site

O agente pode abrir uma parte da página quando isso ajuda na conversa. Se o visitante pergunta de um projeto, da
experiência ou de como entrar em contato, a página rola até lá e mostra o item.

1. O servidor acrescenta ao prompt a lista de alvos: as seções fixas (`inicio`, `trabalhos`, `caderno`, `pasta`,
   `cartao`), a página com todos os projetos (`projetos`) e cada projeto visível (`projeto:<id>`), além do que o
   visitante está vendo naquele momento.
   A lista fica no código, e não nas instruções editáveis, para nunca sair de sincronia com a página.
2. Quando faz sentido, o modelo termina a resposta com uma marcação `[[abrir:ALVO]]`.
3. O navegador esconde a marcação (inclusive enquanto ela ainda está chegando no streaming), confere se o alvo
   existe e chama `window.TedspSite.go(ALVO)`. Embaixo da resposta aparece um botão "Mostrando: …" para abrir de novo.

Quando o alvo fica em outra página do site, a navegação espera um pouco para o visitante ler a resposta. A conversa
fica guardada na sessão do navegador, e no computador o chat abre de novo na página nova.

No computador, o chat abre como painel lateral, sem cobrir a página, para que o visitante veja a navegação.
No celular, o chat ocupa a tela; ele fecha antes de navegar e mostra um aviso.

## Balão do agente

[agent-chat.js](agent-chat.js) cria um botão fixo no canto inferior direito:

- **Personagem 3D:** recortado e colocado à frente de um círculo, com a cabeça saindo da borda.
- **Movimento:**
  - flutua e "respira" o tempo todo;
  - no computador, inclina em 3D na direção do cursor, com o personagem num plano à frente do círculo;
  - acena ao carregar, ao passar o mouse e de tempos em tempos.
- **Primeira visita:** mostra um balão de fala uma vez por sessão.
- **Movimento reduzido:** respeita `prefers-reduced-motion`.
- **Imagens:** são lidas de `assets/agent/avatar-idle.webp` e `assets/agent/avatar-wave.webp`. Para usar outra pasta, defina `window.TEDSP_AGENT_AVATAR` antes de carregar o script. As imagens do personagem não estão neste repositório. Sem elas, o balão mostra um ícone de chat.

## Estrutura

```
index.html        página principal (a mesa)
site.css          tema e layout de cada seção
site.js           animações de scroll, lista de projetos, idiomas e window.TedspSite (ações do agente)
projetos/         página com todos os projetos, o GitHub e o LinkedIn
scrollcraft.*     motor genérico das animações
lab/build.sh      gera dist/, a pasta que o servidor entrega
server/app/
  main.py         rotas, limites de uso, cabeçalhos de segurança
  agent.py        RAG + streaming da OpenRouter ou da API do Claude
  rag.py          índice, chunking, reindexação e busca na Pinecone
  store.py        SQLite: configurações, projetos, documentos
  auth.py         hash scrypt da senha e cookie de sessão assinado (HMAC)
  seed.py         conteúdo da primeira execução
  hashpw.py       gera o hash da senha do painel
server/admin/     painel (HTML, CSS e JS, sem scripts inline, com CSP rígida)
server/knowledge/ documentos da primeira execução (*.md)
agent-chat.js     chat do site
agent-chat.css    estilos do chat (usa os tokens da página, com valores padrão)
example/          página mínima para testar o agente
```

## Rodar localmente

```bash
cd server
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
cp ../.env.example ../.env
.venv/bin/python -m app.hashpw      # digite a senha; cole o hash em ADMIN_PASSWORD_HASH
SITE_DIR=../example .venv/bin/uvicorn app.main:app --port 8000
```

Para rodar o portfólio inteiro, gere `dist/` e aponte o servidor para ela:

```bash
bash lab/build.sh
cd server && SITE_DIR=../dist .venv/bin/uvicorn app.main:app --port 8000
```

Para testar só o chat, copie `agent-chat.js` e `agent-chat.css` para `example/`. Depois abra
`http://localhost:8000` (o site) e `http://localhost:8000/<ADMIN_PATH>` (o painel).

## Variáveis de ambiente

| Variável | Para quê |
|---|---|
| `ADMIN_PATH` | caminho do painel, sem barras. Escolha algo difícil de adivinhar. O padrão é `admin` |
| `ADMIN_EMAIL` | e-mail de login do painel |
| `ADMIN_PASSWORD_HASH` | hash scrypt da senha (`python -m app.hashpw`). A senha em texto nunca é guardada |
| `SESSION_SECRET` | segredo aleatório que assina o cookie de sessão |
| `COOKIE_SECURE` | `1` em produção (HTTPS) |
| `TRUST_PROXY` | quantos proxies há na frente do app: `0` nenhum, `1` um Traefik, `2` um gateway mais o Traefik. Assim os limites usam o IP real do visitante |
| `PUBLIC_URL` | URL pública, enviada à OpenRouter como `HTTP-Referer` |
| `OPENROUTER_API_KEY`, `PINECONE_API_KEY` | opcionais: as chaves também podem ser salvas no painel. Se existirem no ambiente, têm prioridade |
| `SITE_DIR`, `DATA_DIR` | onde está o site e onde ficam o SQLite e os uploads |
| `SEED_PROJECTS`, `KNOWLEDGE_DIR` | conteúdo da primeira execução: um JSON com a lista de projetos e uma pasta com os `.md` |

> O hash tem vários `$` (`scrypt$16384$8$1$...`). No Docker Compose, no Coolify ou num shell, `$` pode virar
> variável. Use aspas simples (ou `$$` no Compose) e confira se o login funciona.

## Painel

- **Agente:**
  - liga e desliga o agente no site;
  - provedor do LLM: OpenRouter ou Claude (API da Anthropic);
  - chaves da OpenRouter, do Claude e da Pinecone, salvas no servidor e exibidas só pelos 4 últimos caracteres (ou `OPENROUTER_API_KEY`, `ANTHROPIC_API_KEY` e `PINECONE_API_KEY` no ambiente);
  - modelo da OpenRouter (com a lista), temperatura e máximo de tokens; modelo do Claude (padrão `claude-opus-5-5`) e esforço; top_k;
  - índice, namespace e região da Pinecone;
  - instruções do sistema, boas-vindas e sugestões em PT e EN;
  - limites para visitantes;
  - um chat de teste.
- **Base de conhecimento:** cria, edita e exclui documentos. **Reindexar no Pinecone** apaga o namespace e envia tudo de novo. O índice é criado na primeira vez.
- **Projetos:** controla a lista de trabalhos do portfólio:
  - o que aparece e em que ordem;
  - nome, status e descrição em PT e EN;
  - link (abrir site, ver o código, ler o estudo de caso…) e link da documentação;
  - tecnologias, separadas por vírgula;
  - telas do notebook e do celular (upload de JPG, PNG ou WebP, até 3 MB).

  Os projetos saem em `GET /api/projects`, e o tipo "Agente" abre o chat.

## Segurança

- **Senha:** guardada só como hash scrypt.
- **Cookie de sessão:** `HttpOnly`, `SameSite=Strict` e `Secure` em produção, válido por 12 horas.
- **CSRF:** login e rotas do painel que alteram algo exigem o cabeçalho `X-Admin: 1`, além do SameSite.
- **Login:** 8 tentativas a cada 15 minutos por IP.
- **Gasto com o LLM:**
  - limite de mensagens por IP a cada 10 minutos;
  - teto diário total;
  - mensagens de até 800 caracteres e histórico limitado.
- **Painel:** CSP rígida, `noindex`, `no-store` e `X-Frame-Options: DENY`.
- **Arquivos servidos:** só a pasta do site fica pública. `.env`, banco e código não ficam acessíveis.
- **Uploads:** conferidos pelos bytes do arquivo, não pela extensão.

## Deploy (Docker)

```bash
docker build -t agente-pessoal .                          # usa example/ como site
docker build -t agente-pessoal --build-arg SITE_SRC=dist .  # ou o portfólio (rode lab/build.sh antes)
docker run -p 8000:8000 -v agente-data:/data --env-file .env agente-pessoal
```

O volume `/data` guarda o SQLite (configurações, projetos, documentos e chaves salvas no painel) e as imagens
enviadas. Faça backup dele.

## Primeiros passos

1. Entre no painel em `/<ADMIN_PATH>`.
2. Na aba Agente, cole as chaves da OpenRouter e da Pinecone e salve.
3. Na Base de conhecimento, escreva os documentos e clique em **Reindexar no Pinecone**.
4. Teste no chat do painel e depois no site.
