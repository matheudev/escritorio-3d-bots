# Status dos bots (fonte "file")

Com `"source": "file"` no `config.json`, o escritório lê um arquivo por bot nesta pasta: `<id>.json`, onde `<id>` é o
`id` do bot no `team.json`. Quem grava é o próprio bot, ou um gancho da plataforma onde ele roda. O escritório só lê.

```json
{ "status": "working", "since": "2026-01-31T12:00:00Z", "lastActivityAt": "2026-01-31T12:03:00Z", "title": "Capítulo 7" }
```

| Campo | Valores | Efeito |
|---|---|---|
| `status` | `working`, `queued`, `ready` | mesa, de pé ao lado da mesa, descanso |
| `waitingFor` | `answer`, `approval`, `browser` | o bot vai para a sala de espera com um balão |
| `since` | data ISO | "desde quando"; sem ela vale a hora do arquivo |
| `lastActivityAt` | data ISO | último sinal de vida; sem ela vale a hora do arquivo |
| `queuedMessages` | número | fila |
| `title` | texto curto | o que o bot faz agora |

Um bot `working` sem sinal de vida há mais de `stuckMinutes` (padrão 20) vai para a sala de Incidentes. Quem grava
`working` precisa regravar o arquivo enquanto trabalha, e gravar `ready` ao terminar. Bot sem arquivo aparece livre.

Os arquivos `*.json` desta pasta não entram no git (`.gitignore`).
