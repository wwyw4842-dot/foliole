import { useState } from "react";
import { providerOptions } from "./provider-options";
import { optionUi } from "./ui";
import "./FallbackOrder.css";

interface Props {
  primary: string;
  order: string[];
  onChange: (order: string[]) => void | Promise<void>;
}

export function FallbackOrder({ primary, order, onChange }: Props) {
  const [saving, setSaving] = useState(false);
  const visible = [...new Set(order)].filter((id) => id !== primary && id !== "ollama");
  const choices = providerOptions.filter(
    ({ id }) => id !== primary && id !== "ollama" && !visible.includes(id)
  );

  async function save(next: string[]) {
    // Retain the current primary's former position if it was also configured as a fallback.
    const primaryIndex = order.indexOf(primary);
    if (primary !== "ollama" && primaryIndex >= 0) next.splice(primaryIndex, 0, primary);
    setSaving(true);
    try {
      await onChange(next);
    } finally {
      setSaving(false);
    }
  }

  function move(index: number, direction: number) {
    const next = [...visible];
    const target = index + direction;
    [next[target], next[index]] = [next[index], next[target]];
    return save(next);
  }

  return (
    <section className={optionUi.card}>
      <fieldset className="foliole-fallback" disabled={saving} aria-label="在线备用服务顺序">
        <legend className={optionUi.cardTitle}>在线备用服务顺序</legend>
        <ol>
          {visible.map((id, index) => {
            const name = providerOptions.find((option) => option.id === id)?.name ?? id;
            return (
              <li key={id}>
                <span>{name}</span>
                <div className="foliole-fallback-actions">
                  <button
                    type="button"
                    aria-label={`上移 ${name}`}
                    disabled={index === 0}
                    onClick={() => move(index, -1)}
                  >
                    上移
                  </button>
                  <button
                    type="button"
                    aria-label={`下移 ${name}`}
                    disabled={index === visible.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    下移
                  </button>
                  <button
                    type="button"
                    aria-label={`移除 ${name}`}
                    onClick={() => save(visible.filter((item) => item !== id))}
                  >
                    移除
                  </button>
                </div>
              </li>
            );
          })}
        </ol>
        {choices.length > 0 && (
          <select
            className={optionUi.inputMax320}
            aria-label="添加备用服务"
            value=""
            onChange={(event) => save([...visible, event.target.value])}
          >
            <option value="" disabled>
              添加备用服务…
            </option>
            {choices.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        )}
        {primary !== "ollama" && (
          <p className={optionUi.cardTextMuted}>在线服务都失败后尝试本机 Ollama。</p>
        )}
      </fieldset>
    </section>
  );
}
