import { useState } from "react";
import { PolyProse } from "@shared/PolyProse";
import { useStreamPort } from "../hooks/useStreamPort";
import { sideUi } from "./ui";

export function useWritingReport() {
  const [streaming, setStreaming] = useState(false);
  const [output, setOutput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const port = useStreamPort();

  const request = (system: string, user: string) => {
    setStreaming(true);
    setError(null);
    setOutput("");
    port.startPrompt(
      [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      {
        onChunk: (chunk) => {
          if (chunk.translatedText) setOutput(chunk.translatedText);
        },
        onDone: () => setStreaming(false),
        onError: (message) => {
          setError(message);
          setStreaming(false);
        },
      }
    );
  };

  const stop = () => {
    port.abort();
    setStreaming(false);
  };

  return { request, stop, streaming, error, output };
}

interface ReportProps {
  title: string;
  output: string;
  streaming: boolean;
  error: string | null;
}

export function WritingReport({ title, output, streaming, error }: ReportProps) {
  if (!output && !streaming && !error) return null;
  return (
    <section className={sideUi.accentCard}>
      <div className={sideUi.composeHeader}>
        <span className={sideUi.composeTitle}>
          {title} · {streaming ? sideUi.stateStreaming : error ? sideUi.stateFailed : sideUi.stateDone}
        </span>
        {output && !streaming && (
          <button
            type="button"
            onClick={() => navigator.clipboard.writeText(output).catch(() => undefined)}
            className={sideUi.ghostButton}
          >
            复制报告
          </button>
        )}
      </div>
      {error ? (
        <p className={sideUi.dangerText}>{error}</p>
      ) : (
        <PolyProse
          content={output || "正在请求模型..."}
          className={sideUi.prosePanelTall}
        />
      )}
    </section>
  );
}
