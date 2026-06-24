"use client";

import { useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  Copy,
  Download,
  FileText,
  Lightbulb,
  ShieldCheck,
  Sparkles,
  Upload,
  Zap
} from "lucide-react";

type AnalysisResult = {
  summary: string;
  keyPoints: string[];
  insights: string[];
  concepts: string[];
  quotes: string[];
};

type ApiError = {
  error?: string;
  details?: unknown;
};

const MAX_FILE_MB = Number(process.env.NEXT_PUBLIC_MAX_FILE_MB ?? "8");

export default function Home() {
  const [file, setFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const resultAsText = useMemo(() => {
    if (!result) return "";

    return [
      "Resumo do documento",
      result.summary,
      "",
      "Pontos principais",
      ...result.keyPoints.map((item) => `- ${item}`),
      "",
      "Insights importantes",
      ...result.insights.map((item) => `- ${item}`),
      "",
      "Conceitos e frases-chave",
      ...[...result.concepts, ...result.quotes].map((item) => `- ${item}`)
    ].join("\n");
  }, [result]);

  function selectFile(candidate: File | null) {
    setError("");
    setResult(null);

    if (!candidate) return;

    if (candidate.type !== "application/pdf" && !candidate.name.toLowerCase().endsWith(".pdf")) {
      setError("Selecione um arquivo PDF valido.");
      return;
    }

    if (candidate.size > MAX_FILE_MB * 1024 * 1024) {
      setError(`O PDF deve ter no maximo ${MAX_FILE_MB} MB neste ambiente.`);
      return;
    }

    setFile(candidate);
  }

  async function analyzePdf() {
    if (!file) {
      setError("Escolha um PDF antes de analisar.");
      return;
    }

    setIsLoading(true);
    setError("");
    setResult(null);

    try {
      const body = new FormData();
      body.append("file", file);

      const response = await fetch("/api/analyze", {
        method: "POST",
        body
      });

      const data = await readApiResponse(response);

      if (!response.ok) {
        throw new Error(formatApiError(data));
      }

      setResult(data as AnalysisResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro inesperado ao processar o PDF.");
    } finally {
      setIsLoading(false);
    }
  }

  async function copySummary() {
    if (!resultAsText) return;
    await navigator.clipboard.writeText(resultAsText);
  }

  function exportSummary() {
    if (!resultAsText) return;

    const blob = new Blob([resultAsText], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "pdf-insight-ai-resumo.txt";
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <main className="page">
      <div className="shell">
        <header className="topbar">
          <div className="brand">
            <span className="brand-mark">
              <FileText size={22} aria-hidden />
            </span>
            PDF Insight AI
          </div>
          <span className="model-pill">Pronto para deploy na Vercel</span>
        </header>

        <section className="hero">
          <div className="intro">
            <p className="eyebrow">Upload, leitura e analise com IA</p>
            <h1>Transforme PDFs em resumos claros.</h1>
            <p className="lead">
              Envie um documento e receba um resumo geral, pontos principais, insights e
              conceitos importantes em uma interface simples.
            </p>
            <div className="feature-row" aria-label="Diferenciais">
              <span>
                <ShieldCheck size={17} aria-hidden />
                Sem cadastro
              </span>
              <span>
                <Zap size={17} aria-hidden />
                Resposta estruturada
              </span>
              <span>
                <FileText size={17} aria-hidden />
                PDFs ate {MAX_FILE_MB} MB
              </span>
            </div>
          </div>

          <div className="upload-panel">
            <div
              className={`dropzone ${isDragging ? "is-dragging" : ""}`}
              onDragOver={(event) => {
                event.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(event) => {
                event.preventDefault();
                setIsDragging(false);
                selectFile(event.dataTransfer.files.item(0));
              }}
            >
              <div>
                <span className="drop-icon">
                  <Upload size={28} aria-hidden />
                </span>
                <h2>Envie seu PDF</h2>
                <p>Arraste o arquivo para ca ou selecione no computador.</p>
                <button
                  className="primary-button"
                  type="button"
                  onClick={() => inputRef.current?.click()}
                >
                  <Upload size={18} aria-hidden />
                  Selecionar PDF
                </button>
                <input
                  ref={inputRef}
                  className="hidden-input"
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={(event) => selectFile(event.target.files?.item(0) ?? null)}
                />
              </div>
            </div>

            {file ? (
              <div className="file-row">
                <div className="file-name">
                  <strong>{file.name}</strong>
                  <span>{(file.size / 1024 / 1024).toFixed(2)} MB</span>
                </div>
                <button
                  className="primary-button"
                  type="button"
                  onClick={analyzePdf}
                  disabled={isLoading}
                >
                  <Sparkles size={18} aria-hidden />
                  {isLoading ? "Analisando" : "Analisar PDF"}
                </button>
              </div>
            ) : null}

            {isLoading ? (
              <div className="status" role="status">
                <span className="spinner" />
                Extraindo texto e consultando a IA...
              </div>
            ) : null}

            {error ? <div className="error-panel">{error}</div> : null}
          </div>
        </section>

        {result ? (
          <section className="results" aria-label="Resultado da analise">
            <article className="result-panel">
              <div className="panel-heading">
                <h2>Resumo do documento</h2>
                <div className="button-group">
                  <button
                    className="icon-button"
                    type="button"
                    onClick={copySummary}
                    title="Copiar resumo"
                    aria-label="Copiar resumo"
                  >
                    <Copy size={18} aria-hidden />
                  </button>
                  <button
                    className="icon-button"
                    type="button"
                    onClick={exportSummary}
                    title="Exportar em texto"
                    aria-label="Exportar em texto"
                  >
                    <Download size={18} aria-hidden />
                  </button>
                </div>
              </div>
              <p className="summary-text">{result.summary}</p>
            </article>

            <ResultList title="Pontos principais" items={result.keyPoints} icon="check" />
            <ResultList title="Insights importantes" items={result.insights} icon="light" />

            <article className="result-panel">
              <div className="panel-heading">
                <h2>Conceitos e frases-chave</h2>
              </div>
              <div className="phrase-grid">
                {[...result.concepts, ...result.quotes].map((item) => (
                  <span className="phrase" key={item}>
                    {item}
                  </span>
                ))}
              </div>
            </article>
          </section>
        ) : null}
      </div>
    </main>
  );
}

function ResultList({
  title,
  items,
  icon
}: {
  title: string;
  items: string[];
  icon: "check" | "light";
}) {
  return (
    <article className="result-panel">
      <div className="panel-heading">
        <h2>{title}</h2>
      </div>
      <ul className="list">
        {items.map((item) => (
          <li key={item}>
            {icon === "check" ? (
              <CheckCircle2 size={20} aria-hidden />
            ) : (
              <Lightbulb size={20} aria-hidden />
            )}
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </article>
  );
}

async function readApiResponse(response: Response): Promise<ApiError | AnalysisResult> {
  try {
    return await response.json();
  } catch {
    return {
      error: response.ok
        ? "A API retornou uma resposta inesperada."
        : "Nao foi possivel analisar o PDF."
    };
  }
}

function formatApiError(data: ApiError | AnalysisResult) {
  if ("error" in data && data.error) {
    const details = data.details ? `\n\nDetalhes: ${JSON.stringify(data.details)}` : "";
    return `${data.error}${details}`;
  }

  return "Nao foi possivel analisar o PDF.";
}
