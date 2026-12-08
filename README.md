# n8n WhatsApp Templates Brasil

Workflows `.json` prontos para importar no **n8n**, feitos para a operação real de WhatsApp no Brasil: filtro anti-loop (`fromMe`), idempotência por `message_id`, debounce de mensagens quebradas no Redis, transcrição de áudio PT-BR com Groq Whisper, cobrança Pix via Asaas, agendamento de clínica e transbordo humano no Chatwoot.

Todas as chaves ficam em variáveis de ambiente (`$env.*`) — zero token hardcoded nos JSONs.

## Arquitetura do atendimento

```mermaid
flowchart LR
  W["WhatsApp (Evolution / Cloud API)"] --> F["01 Triagem + Anti-Loop + Redis Debounce"]
  W --> A["02 Áudio -> Groq Whisper PT-BR"]
  A --> F
  F -->|"Pedido humano / reclamação"| C["03 Transbordo Chatwoot + Trava Redis 4h"]
  F -->|"Fechar pedido"| P["04 Pix Asaas + Confirmação Webhook"]
  F -->|"Marcar consulta"| G["05 Agendamento Cal.com + Lembrete D-1"]
```

## Workflows incluídos

| Arquivo | O que resolve | Integrações |
| --- | --- | --- |
| [`01-triagem-debounce-redis-evolution.json`](workflows/01-triagem-debounce-redis-evolution.json) | Descarta `fromMe` e grupos, evita duplicação por `message_id`, respeita trava humana do Chatwoot e junta mensagens seguidas em janela de 8s no Redis | Evolution API v2, Redis |
| [`02-transcricao-audio-groq-whisper.json`](workflows/02-transcricao-audio-groq-whisper.json) | Filtra áudios de até 5 min, baixa o binário OGG da Evolution API e transcreve em português com `whisper-large-v3-turbo` | Evolution API v2, Groq Whisper |
| [`03-transbordo-humano-chatwoot.json`](workflows/03-transbordo-humano-chatwoot.json) | Pausa o bot por 4h no Redis (`chatwoot:lock:<telefone>`), cria nota interna privada com resumo e aplica etiqueta no Chatwoot | Redis, Chatwoot |
| [`04-cobranca-pix-asaas-webhook.json`](workflows/04-cobranca-pix-asaas-webhook.json) | Gera cliente e cobrança Pix no Asaas, envia o copia e cola no WhatsApp e confirma pagamento validando `asaas-access-token` no webhook | Asaas v3, Evolution API v2 |
| [`05-agendamento-clinica-lembrete.json`](workflows/05-agendamento-clinica-lembrete.json) | Confirma agendamento no fuso `America/Sao_Paulo` e dispara lembrete D-1 às 18h usando template `UTILITY` na Meta Cloud API | Cal.com v2, Evolution API, WhatsApp Cloud API |

## Como importar no n8n

1. Copie [`.env.example`](.env.example) para o seu ambiente do n8n (Docker Compose / Coolify / EasyPanel) e preencha suas credenciais.
2. No n8n, abra **Workflows → Import from File** e selecione o arquivo desejado dentro de `workflows/`.
3. Vincule a credencial do Redis nos nós Redis (nos workflows 01 e 03) e teste primeiro com o Asaas Sandbox (`https://api-sandbox.asaas.com/v3`).
4. Ative o workflow apenas após validar o recebimento do webhook de teste.

## Validação automática

Rode o validador em Node.js puro para conferir schema, IDs únicos, integridade das conexões entre nós e ausência de credenciais expostas:

```bash
node scripts/validar-workflows.mjs
# Para verificar também todos os links externos (HTTP 200):
node scripts/validar-workflows.mjs --check-urls
```

## Guias passo a passo em português

- [Automação de WhatsApp com n8n](https://blog.mazyos.com.br/n8n/whatsapp)
- [Como instalar a Evolution API em VPS](https://blog.mazyos.com.br/evolution-api/instalar)
- [Integração n8n + Chatwoot + Evolution API](https://blog.mazyos.com.br/integracoes/n8n-chatwoot-evolution-api)
- [Integração n8n + Asaas + WhatsApp (Pix)](https://blog.mazyos.com.br/integracoes/n8n-asaas-whatsapp)
- [Integração n8n + Cal.com + WhatsApp](https://blog.mazyos.com.br/integracoes/n8n-cal-com-whatsapp)
- [Transcrever áudio do WhatsApp com Groq Whisper](https://blog.mazyos.com.br/groq-whisper-audio)
- [Debounce com Redis no atendimento por WhatsApp](https://blog.mazyos.com.br/glossario/debounce-redis)
- [Preço e janela de 24h na API oficial do WhatsApp](https://blog.mazyos.com.br/automacao-de-whatsapp/api-oficial-preco)
- [Chatwoot no atendimento com IA](https://blog.mazyos.com.br/chatwoot)

## Outros repositórios desta série

- [`claude-md-brasil`](https://github.com/Mazzeo-Marketing/claude-md-brasil) — kits PT-BR de `CLAUDE.md`, `AGENTS.md` e `.cursor/rules`
- [`supabase-rls-kit-br`](https://github.com/Mazzeo-Marketing/supabase-rls-kit-br) — políticas multi-tenant RLS, auditoria SQL e testes em PostgreSQL 16
- [`awesome-mcp-ptbr`](https://github.com/Mazzeo-Marketing/awesome-mcp-ptbr) — catálogo curado em PT-BR de servidores MCP testados

## Licença

MIT — consulte [`LICENSE`](LICENSE).
