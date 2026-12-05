import { useRef, useState } from "react";
import { LLM_CREDENTIAL_ALIASES, mergeLlmCredentials } from "@shared/llm-credentials";
import { send } from "@shared/messaging-client";
import type { Settings } from "@shared/types";
import { optionUi } from "./ui";
import { providerOptions, type ConnectionField } from "./provider-options";
import type { ConfigureProvider } from "./ProvidersSection";

type Draft = Partial<Record<ConnectionField, string>>;
type Feedback = { kind: "success" | "error"; message: string; tested?: boolean };

interface Props {
  settings: Settings;
  onConfigure: ConfigureProvider;
  onUseForQuick: (id: string) => void | Promise<void>;
}

export function ProviderConnection({ settings, onConfigure, onUseForQuick }: Props) {
  const [selected, setSelected] = useState(settings.primaryProvider);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [pending, setPending] = useState<Record<string, "save" | "test">>({});
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [reveal, setReveal] = useState(false);
  const revision = useRef(0);
  const provider = providerOptions.find((item) => item.id === selected) ?? providerOptions[0];
  const id = provider.id;
  const parent = providerOptions.find((item) => item.id === LLM_CREDENTIAL_ALIASES[id]);
  const saved = settings.credentials[id];
  const patch = drafts[id] ?? {};
  const edited = Object.keys(patch).length > 0;
  const effective = mergeLlmCredentials(id, {
    ...settings.credentials, [id]: { ...saved, ...patch },
  });
  const needsKey = provider.keyRequired && !effective.apiKey?.trim();
  const busy = pending[id];

  function selectProvider(next: string) {
    revision.current++;
    setFeedback(null);
    setReveal(false);
    setSelected(next);
  }

  function edit(field: ConnectionField, value: string) {
    revision.current++;
    setFeedback(null);
    setDrafts((before) => {
      const next = { ...before[id], [field]: value };
      if (value === (saved?.[field] ?? "")) delete next[field];
      return { ...before, [id]: next };
    });
  }

  async function submit(test: boolean) {
    if (busy || (test && needsKey)) return;
    const request = ++revision.current;
    setFeedback(null);
    setPending((all) => ({ ...all, [id]: test ? "test" : "save" }));
    let didSave = false;
    try {
      if (edited) {
        await onConfigure(id, patch);
        didSave = true;
        setDrafts((all) => {
          const next = { ...all };
          delete next[id];
          return next;
        });
      }
      const result = test ? await send("provider:test", { providerId: id }) : null;
      if (request === revision.current) {
        setFeedback({
          kind: result && !result.ok ? "error" : "success",
          tested: result?.ok,
          message: result ? (didSave ? "配置已保存。" : "") + result.message : "配置已保存。",
        });
      }
    } catch (error) {
      if (request === revision.current) {
        setFeedback({ kind: "error", message: (didSave ? "配置已保存。" : "") +
          (error instanceof Error ? error.message : "操作失败，请重试。") });
      }
    } finally {
      setPending((all) => {
        const next = { ...all };
        delete next[id];
        return next;
      });
    }
  }

  return (
    <section className={optionUi.card} aria-labelledby="provider-heading">
      <h2 id="provider-heading" className={optionUi.cardTitle}>连接服务</h2>
      <div className={optionUi.fieldRow}>
        <label htmlFor="provider-select" className={optionUi.fieldLabel}>配置服务</label>
        <select id="provider-select" className={optionUi.input} value={id} onChange={(e) => selectProvider(e.target.value)}>
          {providerOptions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </div>
      {parent && (
        <div className="foliole-provider-share">
          <span>密钥和服务地址留空时，沿用 {parent.name} 的配置。</span>
          <button type="button" onClick={() => selectProvider(parent.id)}>配置共享密钥</button>
        </div>
      )}
      <form onSubmit={(event) => {
        event.preventDefault();
        const button = (event.nativeEvent as SubmitEvent).submitter;
        void submit(!(button instanceof HTMLButtonElement && button.value === "save"));
      }}>
        {provider.fields.length > 0 && (
          <div className={optionUi.credentialsGrid}>
            {provider.fields.map((field) => {
              const fieldId = "foliole-provider-" + field.key;
              const secret = field.key === "apiKey";
              const inherited = parent && (field.key === "apiKey" || field.key === "apiBase");
              const placeholder = inherited && settings.credentials[parent.id]?.[field.key]?.trim()
                ? (secret ? "使用共享密钥" : settings.credentials[parent.id]?.apiBase)
                : field.placeholder;
              return (
                <div key={field.key} className={optionUi.fieldColumn}>
                  <label htmlFor={fieldId}>{field.label}</label>
                  <div className="foliole-provider-input">
                    <input id={fieldId} className={optionUi.inputMono}
                      disabled={!!busy} spellCheck={false} autoCapitalize="none" autoComplete="off"
                      type={secret && !reveal ? "password" : field.key === "apiUser" ? "email" : field.key === "apiBase" ? "url" : "text"}
                      value={patch[field.key] ?? saved?.[field.key] ?? ""} placeholder={placeholder}
                      onChange={(event) => edit(field.key, event.target.value)} />
                    {secret && <button type="button" className={optionUi.subtleButtonSm}
                      aria-label={reveal ? "隐藏密钥" : "显示密钥"}
                      onClick={() => setReveal((v) => !v)}>{reveal ? "隐藏" : "显示"}</button>}
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <div className="foliole-provider-note">
          {provider.note && <span>{provider.note}</span>}
          {provider.consoleUrl && <a href={provider.consoleUrl} target="_blank" rel="noreferrer">打开服务控制台 ↗</a>}
          {provider.fields.some((field) => field.key === "apiKey") && <span>密钥在本机加密保存。</span>}
        </div>
        <div className="foliole-provider-actions">
          <button type="submit" className={optionUi.subtleButton} disabled={!!busy || needsKey}>
            {busy === "test" ? "正在测试…" : edited ? "保存并测试" : "测试连接"}
          </button>
          {edited && <button type="submit" value="save" className={optionUi.subtleButton} disabled={!!busy}>
            {busy === "save" ? "正在保存…" : "仅保存"}
          </button>}
          {feedback?.tested && settings.primaryProvider !== id && (
            <button type="button" className={optionUi.subtleButton} onClick={() => onUseForQuick(id)}>
              用于快速翻译
            </button>
          )}
          <span role="status" aria-live="polite" data-kind={feedback?.kind}>
            {feedback?.message ?? (needsKey ? "请先填写 API Key。" : edited ? "有未保存的修改" : "")}
          </span>
        </div>
      </form>
    </section>
  );
}
