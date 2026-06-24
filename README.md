# PDF Insight AI

MVP publico em Next.js para upload de PDF, extracao de texto e analise com IA.

## Funcionalidades

- Upload de PDF pela interface web.
- Extracao de texto no backend com `pdf-parse`.
- Analise por IA via endpoint configuravel.
- Suporte local com Ollama e producao com API OpenAI-compatible.
- Resultado formatado com resumo, pontos principais, insights, conceitos e frases-chave.
- Copia e exportacao do resumo em `.txt`.
- Vercel Analytics integrado para tracking basico de paginas.

## Rodar localmente com Ollama

1. Instale as dependencias:

```bash
pnpm install
```

2. Configure o ambiente:

```bash
cp .env.example .env
```

3. Use estas variaveis no `.env`:

```bash
AI_PROVIDER=ollama
AI_BASE_URL=http://localhost:11434
AI_MODEL=gemma4:e4b
AI_FALLBACK_MODEL=gemma4:26b
MAX_FILE_MB=8
NEXT_PUBLIC_MAX_FILE_MB=8
DEBUG_AI=true
```

4. Garanta que o Ollama esteja rodando e que o modelo exista:

```bash
ollama pull gemma4:e4b
```

5. Inicie o servidor:

```bash
pnpm dev
```

## Deploy na Vercel

O projeto esta pronto para deploy direto na Vercel. Em producao, nao use `localhost`; configure uma API externa compativel com o formato OpenAI Chat Completions.

Variaveis recomendadas na Vercel:

```bash
AI_PROVIDER=openai-compatible
AI_BASE_URL=https://api.seu-provedor.com/v1
AI_MODEL=seu-modelo
AI_API_KEY=sua-chave
MAX_FILE_MB=8
NEXT_PUBLIC_MAX_FILE_MB=8
DEBUG_AI=false
```

Exemplos de provedores compativeis costumam expor uma rota `/chat/completions` sob uma base `/v1`. Ajuste `AI_BASE_URL`, `AI_MODEL` e `AI_API_KEY` conforme o provedor escolhido.

## Variaveis de ambiente

- `AI_PROVIDER`: `ollama` ou `openai-compatible`.
- `AI_BASE_URL`: URL base do provedor de IA. Obrigatoria.
- `AI_MODEL`: modelo principal. Obrigatorio.
- `AI_FALLBACK_MODEL`: modelo alternativo opcional.
- `AI_API_KEY`: obrigatoria quando `AI_PROVIDER=openai-compatible`.
- `MAX_FILE_MB`: limite aceito pelo backend.
- `NEXT_PUBLIC_MAX_FILE_MB`: limite mostrado e aplicado no frontend.
- `DEBUG_AI`: quando `true`, inclui detalhes tecnicos no response de erro. Use `false` em producao.

## Observacoes de producao

- Vercel nao acessa servicos locais da sua maquina, entao `AI_BASE_URL` precisa apontar para uma API publica.
- PDFs longos sao divididos em trechos representativos para reduzir risco de timeout e excesso de contexto.
- PDFs escaneados sem OCR podem nao ter texto suficiente para extracao.
- Para uploads maiores em producao, considere adicionar storage direto no cliente, como Vercel Blob ou S3, e processar por job assincrono.
