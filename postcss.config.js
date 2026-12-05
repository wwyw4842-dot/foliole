import autoprefixer from "autoprefixer";
import tailwindcss from "tailwindcss";
// Define each dark rule once, then emit it at the original system and manual cascade positions.
const darkTheme = {
  postcssPlugin: "foliole-dark-theme",
  Once(root) {
    const groups = new Map();
    root.walkAtRules("foliole-dark", (block) => {
      if (!block.nodes) return; // This is a reference, expanded in the second pass.
      const name = block.params;
      if (!groups.has(name)) groups.set(name, []);
      const rules = groups.get(name);
      block.each((rule) => {
        if (rule.type === "comment") return;
        if (rule.type !== "rule") throw rule.error("Expected a CSS rule in the dark theme group.");
        rules.push(rule);
      });
      block.name = "media";
      block.params = "(prefers-color-scheme: dark)";
    });
    root.walkAtRules("foliole-dark", (ref) => {
      const [name, scope] = ref.params.split(/\s+/);
      const rules = groups.get(name);
      if (!rules || !scope) throw ref.error("Expected a defined dark group and a root selector.");
      const scoped = rules.map((rule) => {
        const selectors = rule.selectors.map((selector) =>
          selector === ":root" ? scope : `${scope} ${selector}`
        );
        return rule.clone({ selector: selectors.join(",\n") });
      });
      ref.replaceWith(...scoped);
    });
  },
};

export default { plugins: [darkTheme, tailwindcss(), autoprefixer()] };
