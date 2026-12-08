# Escritório 3D de bots: guia para o agente

Este arquivo é para você, agente (Claude Code ou outro), que vai adaptar este projeto à equipe de bots de uma pessoa.
Leia inteiro antes de mexer. O `README.md` é a versão curta para pessoas.

## O que é

Uma página local (http://127.0.0.1:4317) que mostra uma sede em 3D, vista de frente, com um boneco por bot. Cada boneco
fica no lugar que corresponde ao que o bot faz agora:

| Situação do bot | Lugar na planta |
|---|---|
| trabalhando | sentado na própria mesa, tela acesa |
| na fila (tem mensagem esperando) | de pé ao lado da mesa |
| esperando a pessoa (pergunta, aprovação, login) | sala de espera, em frente à sala principal, com um balão |
| livre, com pendência urgente aberta para a pessoa | sala de espera também (até `waitingRoomMaxIdle` bots) |
| livre | café, jogos ou lounge; troca de lugar andando de tempos em tempos |
| "trabalhando" sem sinal de vida há mais de `stuckMinutes` | sala de Incidentes, com giroflex |

A pessoa responsável aparece sentada na sala principal (o "CEO"; o título é configurável, por exemplo "Autora").
O projeto veio de um escritório feito para uma equipe de 20 bots de uma empresa. Este repositório é a versão
genérica, com uma **editora de exemplo** (15 bots de mentira) em `team.json` e `config.json`.

## Primeira conversa: o que fazer

1. **Rode como está**, antes de mudar qualquer coisa:
   ```
   npm install
   npm run smoke      # teste sem navegador: sobe numa porta de teste e confere rotas e arquivos
   npm start          # http://127.0.0.1:4317  (no Windows também: .\start-office.ps1)
   ```
   Peça para a pessoa abrir a página e clicar em **Simular**: ela vê o escritório cheio, com estados de mentira.
2. **Pergunte à pessoa** (uma pergunta de cada vez, em linguagem simples):
   - Quais são os bots dela? Nome de cada um e o que faz.
   - Onde eles rodam? OpenBot, Claude Code (subagentes, sessões), outra ferramenta, ou ainda não rodam.
   - Como ela agruparia os bots em áreas (3 a 6 áreas)? Existe um bot que coordena os outros?
   - Nome do projeto (aparece no topo e no totem) e como ela quer ser chamada na sala principal.
3. **Preencha `team.json` e `config.json`** (formato abaixo). Apague os bots de exemplo.
4. **Escolha a fonte de status** (seção "Fontes"). Se os bots ainda não informam estado, deixe `"source": "none"`: o
   escritório mostra todos livres e o botão Simular continua funcionando.
5. **Confira**: `npm run smoke` de novo (ele avisa de bot sem área e de arquivo inválido), abra a página, veja se cada
   bot tem mesa na área certa, e rode `window.__office.check()` no console (seção "Como conferir").
6. Apague `equipe/pendencias/exemplo.json` quando a pessoa não precisar mais do exemplo.

Não invente bots nem áreas: use o que a pessoa disser. Se ela ainda não tem os bots definidos, ajude a definir primeiro.

## Regras

- O servidor escuta **só em 127.0.0.1** e recusa outro `Host`. Não abra para a rede nem publique a página.
- O escritório **só lê**. O único arquivo que ele grava é `equipe/pendencias/_resolvidos.json`. Ele não manda mensagem
  a bot e não muda a configuração de nenhuma ferramenta. Com o OpenBot, o banco é aberto só para leitura.
- Não coloque no git: senhas, tokens, texto de conversas, nem os arquivos de `status/` (já estão no `.gitignore`).
- A página tem CSP sem script inline. Código novo vai em arquivo `.js`, nunca em `<script>` dentro do HTML.
- Os modelos 3D têm licença (veja `CREDITS.md`). Quatro deles são CC-BY: mantenha o `CREDITS.md`.

## Mapa dos arquivos

| Arquivo | O que faz |
|---|---|
| `config.json` | porta, fonte de status, marca, nomes das salas, limites |
| `team.json` | organograma: áreas e bots |
| `server.js` | servidor local: junta fonte + organograma e responde `/api/state`, `/api/pendencias` |
| `lib/status-files.js` | fonte `file`: lê `status/<id>.json` |
| `lib/source.js` | fonte `openbot`: consultas (só leitura) no banco do OpenBot |
| `lib/claude.js` | sessões e subagentes do Claude Code (lê só horários e nomes, nunca o texto das conversas) |
| `lib/pendencias.js` | lê `equipe/pendencias/*.json` |
| `web/app.js` | câmera, regras de lugar (`computePlaces`), etiquetas, painéis, botão Simular (`demoBots`) |
| `web/lib/world.js` | a planta: salas (`ROOMS`), paredes, móveis, mesas por área, pontos de lazer (`spots`) |
| `web/lib/people.js` | os bonecos: cor da camisa, colete do líder, andar, sentar, passear |
| `web/lib/nav.js`, `web/lib/assets.js` | caminho entre os móveis; carga dos modelos |
| `assets/build/*.glb` | modelos prontos. `assets/src` + `tools/build-assets.mjs` refazem os pacotes |
| `tools/smoke.mjs` | teste sem navegador. `tools/shot.mjs` tira fotos da página (opcional) |
| `equipe/` | pasta da equipe: entregas de cada bot e `pendencias/` |
| `status/` | um arquivo de estado por bot (fonte `file`) |

## config.json

```json
{
  "port": 4317,
  "source": "file",
  "statusDir": "status",
  "stuckMinutes": 20,
  "refreshSeconds": 12,
  "fps": 60,
  "waitingRoomMaxIdle": 6,
  "brand": { "name": "Editora Exemplo", "ceoTitle": "Autora", "ceoName": "Seu Nome", "managerName": "Editora-chefe" },
  "labels": { "diretoria": "Direção editorial" },
  "claude": { "enabled": false, "projects": [], "folder": "", "sessionHours": 10, "waitingMinutes": 90, "subagentMinutes": 8, "maxSessions": 2 }
}
```

- `source`: `file`, `openbot`, `api` ou `none` (seção "Fontes").
- `brand.name`: nome no topo, no corredor e no totem. `brand.ceoTitle` + `brand.ceoName`: letreiro da sala principal e
  etiqueta do boneco da pessoa ("Autora · Ana"). `brand.managerName`: nome do bot que coordena (usado nos textos de
  pedido de login, só com OpenBot).
- `labels`: troca o nome de uma sala. Chaves: `lounge`, `diretoria`, `claude`, `espera`, `waitSign` (painel da sala de
  espera), `incidentes`, `copa`, `jogos`, `corredor`, `totem`, `claudeWaiting`. O que faltar usa o padrão.
- `stuckMinutes`: depois de quantos minutos sem sinal de vida um bot "trabalhando" vira incidente.
- `waitingRoomMaxIdle`: quantos bots livres com pendência urgente vão para a sala de espera.
- O servidor lê o `config.json` ao subir: **reinicie depois de mudar**. O `team.json` é relido a cada ciclo, mas a
  planta só é refeita quando a página recarrega (ela recarrega sozinha quando a lista de bots muda).
- Variáveis de ambiente que valem mais que o arquivo: `OFFICE_PORT`, `OFFICE_SOURCE`, `OFFICE_STUCK_MINUTES`,
  `OFFICE_REFRESH_SECONDS`, `OFFICE_FPS`.

## team.json

```json
{
  "sharedRoot": "equipe",
  "departments": [
    { "id": "diretoria", "name": "Direção editorial", "hue": 222, "sign": "#2E4C8F", "rug": "#C3CDE6" },
    { "id": "escrita", "name": "Escrita & Enredo", "hue": 262, "sign": "#6D5BD6", "rug": "#D3CEF2" }
  ],
  "rows": [["diretoria"], ["escrita", "edicao", "producao"]],
  "bots": [
    { "id": "revisora", "name": "Revisora", "title": "Ortografia e gramática", "dept": "edicao", "level": 3,
      "reportsTo": "Editora de Texto", "leader": false, "folder": ["revisora", ""], "prop": "magnifier" }
  ]
}
```

- **Bot**: `id` (letras, números, `-`, `_`, `.`; é o nome do arquivo em `status/` e, com OpenBot, o agentId),
  `name` (aparece na etiqueta; as pendências ligam ao bot pelo nome), `title`, `dept`, `level` (1 coordena, 2 lidera
  uma área, 3 executa), `reportsTo` (texto), `leader` (ganha colete escuro e a mesa de madeira no fundo da área),
  `folder` (pastas dentro de `sharedRoot`; vale a primeira que existir), `prop` (objeto na mesa), `hue` (opcional, cor
  da camisa de 0 a 360; sem ele sai do `id`).
- **`prop`** aceitos: `code`, `servers`, `rack`, `checklist`, `magnifier`, `scale`, `megaphone`, `palette`, `social`,
  `clapper`, `trophy`, `headset`, `calculator`, `charts`, `target`, `network`, `roadmap`, `board`, `shield`, `plain`.
- **Área**: `id`, `name` (pintado no chão), `sign` (cor do nome e da faixa), `rug` (cor do piso), `hue`.
- **Três ids de área têm lugar fixo**: `diretoria` (a sala ao lado da sala principal: ponha ali o bot que coordena),
  `claude` (sala do Claude Code) e `sem-area` (bot que não está no `team.json`). Mantenha os três na lista.
- **`rows`**: a primeira lista é a sala da diretoria; a segunda é a faixa de baixo, da esquerda para a direita.
- Cada área recebe largura proporcional ao número de bots, e uma mesa por bot. Foi testado com 15 e com 20 bots em
  5 áreas. Com muito mais que isso, ou com mais de 6 áreas, confira na tela se as mesas e os nomes ainda cabem.

## Fontes de status

**`file` (qualquer plataforma).** Cada bot, ou um gancho da ferramenta onde ele roda, grava `status/<id>.json`:

```json
{ "status": "working", "since": "2026-01-31T12:00:00Z", "lastActivityAt": "2026-01-31T12:03:00Z", "title": "Capítulo 7" }
```

`status`: `working`, `queued` ou `ready`. `waitingFor` (`answer`, `approval`, `browser`) manda o bot para a sala de
espera. Sem `lastActivityAt`, vale a hora de gravação do arquivo. Detalhes em `status/README.md`. Cuidado: quem grava
`working` precisa regravar enquanto trabalha e gravar `ready` no fim; senão o bot vira incidente depois de
`stuckMinutes`. Bot sem arquivo aparece livre.

**`openbot`.** Lê o banco do OpenBot deste PC, só leitura (`%APPDATA%\OpenBot\openbot.db`). A lista de bots vem da
seção `section` do `team.json` (nome da seção na barra lateral do OpenBot); o `id` de cada bot no `team.json` é o
agentId dele (o nome serve de reserva). Com o OpenBot fechado, todos aparecem livres e o topo avisa. Precisa do pacote
opcional `better-sqlite3` (o `npm install` tenta instalar; se falhar, as outras fontes continuam funcionando). O esquema
do banco é interno do OpenBot e pode mudar: se uma consulta falhar, a página mostra "fonte de dados mudou" e o conserto
é só em `lib/source.js`. `api` usa a API local do OpenBot, que só responde para agentes com "Local scripts" ligado.

**Claude Code (soma com qualquer fonte).** Com `claude.enabled: true` e `claude.projects: ["trecho"]`, o escritório
mostra, na sala "Claude Code", as sessões recentes cujo nome de pasta em `~/.claude/projects` contém o trecho (a pasta
tem o caminho do projeto com os separadores trocados por `-`). Cada sessão é um "Orquestrador"; cada subagente que ela
dispara entra pela porta, senta numa mesa rotativa e sai alguns minutos depois de terminar. `claude.folder` é a pasta
que o botão "Abrir pasta" abre.

**`none`.** Só o organograma: todos livres. Serve para começar e para usar o Simular.

**Se os bots dela são subagentes do Claude Code** (arquivos em `.claude/agents`): hoje eles aparecem como subagentes de
passagem, nas mesas rotativas, com o nome da tarefa. Para cada um ter mesa fixa na área dele, o caminho é a fonte
`file`: um gancho do Claude Code grava `status/<id>.json` quando o subagente começa (`working`) e quando termina
(`ready`). Isso **não está pronto nem testado** neste repositório: se a pessoa quiser, escreva o gancho, teste e
documente aqui.

## Pendências

O botão **Pendências** lista o que os bots esperam da pessoa. Cada bot grava `equipe/pendencias/<bot>.json`:

```json
{
  "bot": "Capista",
  "atualizadoEm": "2026-01-31T12:00:00Z",
  "itens": [
    { "id": "aprovar-capa", "tipo": "aprovacao", "urgencia": "alta", "titulo": "Aprovar a capa",
      "bots": ["Capista"], "arquivo": "capista/opcoes-de-capa.md",
      "acao": { "url": "https://exemplo.com", "passos": "Veja as três opções e diga qual prefere." }, "status": "aberto" }
  ]
}
```

`tipo`: `login`, `aprovacao`, `decisao`, `pergunta` ou `acao`. `urgencia`: `alta`, `media` ou `baixa`. `bots` usa o
**nome** do bot. `arquivo` é um caminho dentro de `sharedRoot`. `status: "feito"` tira o item da lista. Um bot livre
com item `alta` aberto vai sentar na sala de espera.

## Mudar a planta

- **Salas**: `ROOMS` no topo de `web/lib/world.js` (retângulos `[x0, z0, x1, z1]`; norte é `-z`, o fundo da tela). Cada
  sala tem um bloco próprio em `buildWorld` com os móveis (`place("modelo", x, z, rotação, opções)`).
- **Onde os bonecos ficam**: os `spots` (`waiting`, `waitingStand`, `incident`, `copa`, `jogos`, `lounge`,
  `claudeStand`) e as mesas (`makeStation`). Um ponto é `{ x, z, rot, pose, zone, group }`; bonecos do mesmo `group`
  ficam em dupla.
- **Regras de lugar**: `computePlaces` em `web/app.js`. **Passeio dos livres**: `wander` em `web/lib/people.js`.
- **Nomes dos modelos**: as chaves dos pacotes em `assets/build` (móveis Kenney). A frente de todo modelo aponta
  para `+z` com rotação 0.
- Depois de mexer na planta, confira na tela: móvel atravessando parede, boneco sentado no ar, nome escondido.

## Como conferir

- `npm run smoke`: rotas, arquivos, fonte e avisos, sem navegador.
- No console da página:
  - `window.__office.check()` → `{ total, ok, bad }`: cada bot parado na sala que a regra manda (quem está andando
    aparece em `bad` até chegar).
  - `window.__office.positions()` → posição, sala, pose e lugar de cada bot.
  - `window.__office.go("geral" | "ceo" | "espera" | "departamentos" | "diretoria" | "claude" | "copa" | "jogos" | "lounge" | "incidentes")`.
  - `window.__office.look(x, z, zoom, giro)` e `window.__office.fps`.
- Botão **Simular** (ou `?demo=1` no endereço): estados de mentira para ver tudo em movimento.
- Fotos automáticas: `tools/shot.mjs` (precisa de `npm i -D puppeteer-core` e do Chrome instalado; uso no topo do
  arquivo).

## Armadilhas conhecidas

- `node --check` não aceita os arquivos de `web/` com extensão `.js` (são módulos): copie para um `.mjs` e confira.
- O colete do líder e o crachá são medidos no osso do tronco, que tem escala diferente da malha. Se trocar os modelos
  dos personagens, confira o tamanho deles de perto.
- Luz não respeita parede: luz forte numa sala tinge a vizinha. O giroflex usa luz curta de propósito.
- O limite de quadros fica no seletor do topo (padrão 60). Não crie "modo econômico" que baixe o limite sozinho com a
  câmera parada: parece travamento.
- A sombra é calculada uma vez (`shadowMap.autoUpdate = false`). Móvel novo que se mexe não projeta sombra.
- Windows: `start-office.ps1` sobe o servidor em segundo plano e guarda o PID em `office.pid`. Em outro sistema, use
  `npm start`.
