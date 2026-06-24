import pdfParse from "pdf-parse";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 60;

const AI_BASE_URL = trimTrailingSlash(process.env.AI_BASE_URL ?? "");
const AI_PROVIDER = normalizeProvider(process.env.AI_PROVIDER, AI_BASE_URL);
const AI_MODEL = process.env.AI_MODEL ?? "";
const AI_FALLBACK_MODEL = process.env.AI_FALLBACK_MODEL ?? "";
const AI_API_KEY = process.env.AI_API_KEY ?? "";
const DEBUG_AI = process.env.DEBUG_AI === "true";

const MAX_FILE_MB = Number(process.env.MAX_FILE_MB ?? "8");
const MAX_FILE_BYTES = MAX_FILE_MB * 1024 * 1024;
const MIN_TEXT_CHARS = 80;
const SHORT_TEXT_CHARS = 14000;
const CHUNK_SIZE_CHARS = 7500;
const MAX_CHUNKS = 6;
const FINAL_INPUT_CHARS = 18000;

type AnalysisResult = {
  summary: string;
  keyPoints: string[];
  insights: string[];
  concepts: string[];
  quotes: string[];
};

type Provider = "ollama" | "openai-compatible";

type OllamaResponse = {
  response?: string;
  error?: string;
};

type ChatCompletionResponse = {
  choices?: Array<{
    message?: {
      content?: string;
    };
  }>;
  error?: {
    message?: string;
  };
};

export async function POST(request: Request) {
  const startedAt = Date.now();

  try {
    validateAiConfig();

    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return errorResponse("Envie um arquivo PDF.", 400);
    }

    if (!isPdf(file)) {
      return errorResponse("Selecione um arquivo PDF valido.", 400);
    }

    if (file.size > MAX_FILE_BYTES) {
      return errorResponse(`O PDF deve ter no maximo ${MAX_FILE_MB} MB neste ambiente.`, 400);
    }

    console.log("[PDF Insight AI] Processing PDF", {
      name: file.name,
      sizeBytes: file.size,
      provider: AI_PROVIDER,
      model: AI_MODEL,
      baseUrl: redactUrl(AI_BASE_URL)
    });

    const buffer = Buffer.from(await file.arrayBuffer());
    const parsed = await pdfParse(buffer);
    const text = normalizeText(parsed.text);

    console.log("[PDF Insight AI] Extracted text", {
      pages: parsed.numpages,
      chars: text.length
    });

    if (text.length < MIN_TEXT_CHARS) {
      return errorResponse("Nao foi possivel extrair texto suficiente deste PDF.", 422, {
        extractedChars: text.length,
        pages: parsed.numpages
      });
    }

    const result = await analyzeDocument(text);

    console.log("[PDF Insight AI] Analysis finished", {
      durationMs: Date.now() - startedAt,
      summaryChars: result.summary.length,
      keyPoints: result.keyPoints.length,
      insights: result.insights.length
    });

    return NextResponse.json(result);
  } catch (error) {
    console.error("[PDF Insight AI] Failed to process PDF", error);

    return errorResponse(
      "Falha ao processar o PDF. Tente novamente em alguns instantes.",
      500,
      publicErrorDetails(error)
    );
  }
}

function validateAiConfig() {
  if (!AI_BASE_URL) {
    throw new Error("AI_BASE_URL nao configurada.");
  }

  if (!AI_MODEL) {
    throw new Error("AI_MODEL nao configurado.");
  }

  if (AI_PROVIDER === "openai-compatible" && !AI_API_KEY) {
    throw new Error("AI_API_KEY nao configurada para provider openai-compatible.");
  }
}

function normalizeProvider(value: string | undefined, baseUrl: string): Provider {
  if (value === "ollama" || value === "openai-compatible") {
    return value;
  }

  return baseUrl.includes("/v1") ? "openai-compatible" : "ollama";
}

function isPdf(file: File) {
  return file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
}

function normalizeText(text: string) {
  return text
    .replace(/\u0000/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function analyzeDocument(text: string): Promise<AnalysisResult> {
  if (text.length <= SHORT_TEXT_CHARS) {
    const content = await generateWithAi(buildFinalPrompt(text));
    return parseAnalysisResult(content);
  }

  const chunks = selectRepresentativeChunks(text);
  console.log("[PDF Insight AI] Large PDF chunking", {
    originalChars: text.length,
    chunks: chunks.length,
    chunkSizeChars: CHUNK_SIZE_CHARS
  });

  const partialResults: AnalysisResult[] = [];

  for (let index = 0; index < chunks.length; index += 1) {
    const chunk = chunks[index];

    console.log("[PDF Insight AI] Summarizing chunk", {
      chunk: index + 1,
      total: chunks.length,
      chars: chunk.length
    });

    const content = await generateWithAi(buildChunkPrompt(chunk, index + 1, chunks.length));
    partialResults.push(parseAnalysisResult(content));
  }

  const combinedInput = partialResults
    .map((result, index) => {
      return [
        `Trecho ${index + 1}`,
        `Resumo: ${result.summary}`,
        `Pontos: ${result.keyPoints.join("; ")}`,
        `Insights: ${result.insights.join("; ")}`,
        `Conceitos: ${result.concepts.join("; ")}`,
        `Frases: ${result.quotes.join("; ")}`
      ].join("\n");
    })
    .join("\n\n")
    .slice(0, FINAL_INPUT_CHARS);

  const finalContent = await generateWithAi(buildFinalPrompt(combinedInput));
  return parseAnalysisResult(finalContent);
}

function selectRepresentativeChunks(text: string) {
  const fullChunks = splitIntoChunks(text, CHUNK_SIZE_CHARS);

  if (fullChunks.length <= MAX_CHUNKS) {
    return fullChunks;
  }

  const selected: string[] = [];
  const lastIndex = fullChunks.length - 1;

  for (let i = 0; i < MAX_CHUNKS; i += 1) {
    const index = Math.round((i * lastIndex) / (MAX_CHUNKS - 1));
    const chunk = fullChunks[index];

    if (chunk && !selected.includes(chunk)) {
      selected.push(chunk);
    }
  }

  return selected;
}

function splitIntoChunks(text: string, chunkSize: number) {
  const paragraphs = text.split(/\n{2,}/);
  const chunks: string[] = [];
  let current = "";

  for (const paragraph of paragraphs) {
    if (!paragraph.trim()) continue;

    if (paragraph.length > chunkSize) {
      if (current.trim()) {
        chunks.push(current.trim());
        current = "";
      }

      for (let start = 0; start < paragraph.length; start += chunkSize) {
        chunks.push(paragraph.slice(start, start + chunkSize).trim());
      }

      continue;
    }

    if ((current + "\n\n" + paragraph).length > chunkSize) {
      chunks.push(current.trim());
      current = paragraph;
    } else {
      current = current ? `${current}\n\n${paragraph}` : paragraph;
    }
  }

  if (current.trim()) {
    chunks.push(current.trim());
  }

  return chunks;
}

async function generateWithAi(prompt: string) {
  const errors: unknown[] = [];
  const models = [AI_MODEL, AI_FALLBACK_MODEL].filter(
    (model, index, list) => model && list.indexOf(model) === index
  );

  for (const model of models) {
    try {
      if (AI_PROVIDER === "openai-compatible") {
        return await callOpenAiCompatible(model, prompt);
      }

      return await callOllama(model, prompt);
    } catch (error) {
      errors.push({ model, error: publicErrorDetails(error) });
      console.error("[PDF Insight AI] AI request failed", {
        provider: AI_PROVIDER,
        model,
        error
      });
    }
  }

  throw new Error(`AI provider failed for all configured models: ${JSON.stringify(errors)}`);
}

async function callOllama(model: string, prompt: string) {
  const response = await fetch(`${AI_BASE_URL}/api/generate`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model,
      prompt,
      stream: false,
      format: "json",
      options: {
        temperature: 0,
        num_ctx: 8192
      }
    })
  });

  const rawBody = await response.text();
  const data = parseProviderBody<OllamaResponse>(rawBody, "Ollama");

  if (!response.ok || data.error) {
    throw new Error(data.error ?? `Ollama HTTP ${response.status}: ${rawBody.slice(0, 500)}`);
  }

  if (!data.response) {
    throw new Error(`Ollama nao retornou conteudo. Resposta: ${rawBody.slice(0, 500)}`);
  }

  return data.response;
}

async function callOpenAiCompatible(model: string, prompt: string) {
  const response = await fetch(`${AI_BASE_URL}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${AI_API_KEY}`
    },
    body: JSON.stringify({
      model,
      temperature: 0,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content:
            "Voce analisa PDFs em portugues do Brasil. Responda somente JSON valido, sem markdown."
        },
        {
          role: "user",
          content: prompt
        }
      ]
    })
  });

  const rawBody = await response.text();
  const data = parseProviderBody<ChatCompletionResponse>(rawBody, "AI provider");

  if (!response.ok || data.error?.message) {
    throw new Error(data.error?.message ?? `AI provider HTTP ${response.status}`);
  }

  const content = data.choices?.[0]?.message?.content;

  if (!content) {
    throw new Error(`AI provider nao retornou conteudo. Resposta: ${rawBody.slice(0, 500)}`);
  }

  return content;
}

function parseProviderBody<T>(rawBody: string, providerName: string): T {
  try {
    return rawBody ? (JSON.parse(rawBody) as T) : ({} as T);
  } catch {
    throw new Error(`${providerName} retornou resposta HTTP nao-JSON: ${rawBody.slice(0, 500)}`);
  }
}

function buildFinalPrompt(text: string) {
  return `${basePrompt()}

Analise o documento abaixo e responda o JSON final.

TEXTO:
${text}`;
}

function buildChunkPrompt(text: string, index: number, total: number) {
  return `${basePrompt()}

Analise apenas o trecho ${index} de ${total}. Extraia somente o essencial deste trecho.

TEXTO:
${text}`;
}

function basePrompt() {
  return `Responda somente JSON valido. Nao use markdown. Nao escreva explicacoes fora do JSON.

Formato exato:
{
  "summary": "resumo objetivo em ate 2 paragrafos",
  "keyPoints": ["ponto principal"],
  "insights": ["insight importante"],
  "concepts": ["conceito"],
  "quotes": ["frase-chave curta"]
}

Regras:
- Use portugues do Brasil.
- Todos os campos sao obrigatorios.
- Cada lista deve ter no maximo 8 itens.
- Nao coloque comentarios, prefixos ou sufixos fora do JSON.`;
}

function parseAnalysisResult(rawText: string): AnalysisResult {
  const parsed = parseJsonSafely(rawText);

  if (!parsed) {
    console.error("[PDF Insight AI] Invalid model JSON", rawText.slice(0, 1000));
    return fallbackAnalysis(rawText);
  }

  return coerceAnalysis(parsed, rawText);
}

function parseJsonSafely(rawText: string): unknown | null {
  const cleaned = stripCodeFence(rawText).trim();

  for (const candidate of [cleaned, extractBalancedJson(cleaned), extractGreedyJson(cleaned)]) {
    if (!candidate) continue;

    try {
      return JSON.parse(candidate);
    } catch {
      const repaired = repairCommonJsonIssues(candidate);

      try {
        return JSON.parse(repaired);
      } catch {
        continue;
      }
    }
  }

  return null;
}

function stripCodeFence(text: string) {
  return text
    .replace(/^```(?:json)?/i, "")
    .replace(/```$/i, "")
    .trim();
}

function extractGreedyJson(text: string) {
  const first = text.indexOf("{");
  const last = text.lastIndexOf("}");

  if (first === -1 || last === -1 || last <= first) {
    return null;
  }

  return text.slice(first, last + 1);
}

function extractBalancedJson(text: string) {
  const start = text.indexOf("{");

  if (start === -1) {
    return null;
  }

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let index = start; index < text.length; index += 1) {
    const char = text[index];

    if (escaped) {
      escaped = false;
      continue;
    }

    if (char === "\\") {
      escaped = true;
      continue;
    }

    if (char === '"') {
      inString = !inString;
      continue;
    }

    if (inString) continue;

    if (char === "{") depth += 1;
    if (char === "}") depth -= 1;

    if (depth === 0) {
      return text.slice(start, index + 1);
    }
  }

  return null;
}

function repairCommonJsonIssues(text: string) {
  return text
    .replace(/,\s*([}\]])/g, "$1")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'");
}

function coerceAnalysis(value: unknown, rawText: string): AnalysisResult {
  const object = value && typeof value === "object" ? (value as Record<string, unknown>) : {};

  const result = {
    summary: asString(object.summary, ""),
    keyPoints: asStringArray(object.keyPoints),
    insights: asStringArray(object.insights),
    concepts: asStringArray(object.concepts),
    quotes: asStringArray(object.quotes)
  };

  if (!result.summary) {
    result.summary = fallbackSummary(rawText);
  }

  return result;
}

function fallbackAnalysis(rawText: string): AnalysisResult {
  return {
    summary: fallbackSummary(rawText),
    keyPoints: [],
    insights: ["A IA respondeu, mas o JSON retornado nao estava valido."],
    concepts: [],
    quotes: []
  };
}

function fallbackSummary(rawText: string) {
  const text = stripCodeFence(rawText).replace(/\s+/g, " ").trim();
  return text
    ? text.slice(0, 1200)
    : "Nao foi possivel gerar um resumo estruturado para este documento.";
}

function asString(value: unknown, fallback: string) {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

function asStringArray(value: unknown) {
  if (!Array.isArray(value)) return [];

  return value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 8);
}

function errorResponse(message: string, status: number, details?: unknown) {
  return NextResponse.json(
    {
      error: message,
      ...(DEBUG_AI && details ? { details } : {})
    },
    { status }
  );
}

function publicErrorDetails(error: unknown) {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message
    };
  }

  return { message: String(error) };
}

function trimTrailingSlash(value: string) {
  return value.replace(/\/+$/, "");
}

function redactUrl(value: string) {
  try {
    const url = new URL(value);
    return `${url.protocol}//${url.host}`;
  } catch {
    return "invalid-url";
  }
}
