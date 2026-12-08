# Escritório 3D de bots

Uma página local que mostra a sua equipe de bots numa sede em 3D: quem está trabalhando (na mesa), quem espera você
(sala de espera), quem parou de responder (sala de Incidentes) e quem está livre (café, jogos, lounge).

![Visão geral](docs/visao-geral.png)

O repositório vem com uma **editora de exemplo** (15 bots de mentira). Troque pelos seus em `team.json` e `config.json`.

## Rodar

Precisa do [Node.js](https://nodejs.org) 18 ou mais novo.

```
npm install
npm start
```

Abra **http://127.0.0.1:4317**. No Windows também dá para usar `.\start-office.ps1` (sobe em segundo plano e abre o
navegador; `.\start-office.ps1 -Stop` para).

- Arraste para andar pela planta, roda do mouse para zoom, botão direito para girar.
- Clique num bot para ver o cartão dele. Os botões embaixo levam a cada sala.
- **Simular** mostra o escritório cheio com estados de mentira, só na tela. Os bots de verdade não mudam.

![Simulando](docs/simulando.png)

## Adaptar para a sua equipe

O caminho mais fácil é pedir a um agente (Claude Code, por exemplo) para fazer com você. Abra esta pasta nele e diga:

> Leia o CLAUDE.md deste projeto e me ajude a adaptar o escritório para os meus bots. Comece pela "Primeira conversa".

O [`CLAUDE.md`](CLAUDE.md) explica tudo: o formato do `team.json` e do `config.json`, de onde vem o estado dos bots
(arquivos em `status/`, OpenBot ou Claude Code), as pendências e como mudar a planta.

## O que ele faz e o que não faz

- Roda só no seu computador (127.0.0.1) e não envia nada para fora.
- Só lê o estado dos bots. Não manda mensagem a bot e não muda a configuração de nenhuma ferramenta.
- Teste rápido sem navegador: `npm run smoke`.

## Créditos

Modelos 3D de Kenney (CC0) e de autores do poly.pizza (CC-BY 3.0); fontes Space Grotesk e Plus Jakarta Sans (OFL);
three.js (MIT). Detalhes em [`CREDITS.md`](CREDITS.md).
