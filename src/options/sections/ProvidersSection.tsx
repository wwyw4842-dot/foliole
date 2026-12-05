import type { ProviderCredentials } from "@shared/types";
import { FallbackOrder } from "./FallbackOrder";
import { ProviderConnection } from "./ProviderConnection";
import { providerOptions } from "./provider-options";
import { optionUi, type SettingsSectionProps } from "./ui";

export type ConfigureProvider = (providerId: string, patch: Partial<ProviderCredentials[string]>) => Promise<void>;

const llmOptions = providerOptions.filter((provider) => provider.llm);
const uses = [
  { key: "primaryProvider", label: "快速翻译", choices: providerOptions },
  { key: "deepProvider", label: "深度解读", choices: llmOptions },
  { key: "llmProProvider", label: "学习与写作", choices: llmOptions },
  { key: "vocabExampleProvider", label: "例句生成", choices: llmOptions },
] as const;

export function ProvidersSection({ settings, onUpdate, onConfigure }: SettingsSectionProps & {
  onConfigure: ConfigureProvider;
}) {
  return (
    <div className={optionUi.pageStack}>
      <ProviderConnection settings={settings} onConfigure={onConfigure}
        onUseForQuick={(id) => onUpdate({ primaryProvider: id })} />
      <section className={optionUi.card}>
        <h2 className={optionUi.cardTitle}>各项功能使用哪个服务</h2>
        <div className={optionUi.cardBody}>
          {uses.map(({ key, label, choices }) => (
            <div key={key} className={optionUi.fieldRow}>
              <label htmlFor={key} className={optionUi.fieldLabel}>{label}</label>
              <select id={key} value={settings[key]} className={optionUi.input}
                onChange={(event) => onUpdate({ [key]: event.target.value })}>
                {choices.map((provider) => (
                  <option key={provider.id} value={provider.id}>{provider.name}</option>
                ))}
              </select>
            </div>
          ))}
        </div>
      </section>
      <FallbackOrder primary={settings.primaryProvider} order={settings.fallbackChain}
        onChange={(fallbackChain) => onUpdate({ fallbackChain })} />
    </div>
  );
}
