import { expect, it } from "vitest";
import { collectBlocks } from "./scanner";

it("keeps detached-text semantics, exclusions and length limits without mutating source DOM", () => {
  document.body.innerHTML = '<article><h1> A   title </h1><p>one<em>two</em> <br> three <span hidden>four</span><noscript>omit</noscript><script>omit</script><style>omit</style></p><p>a</p><div data-polyglot-translation-host><p>skip me</p></div><p class="polyglot-immersive-ignore">skip me</p><p>' + "x".repeat(4000) + '</p><p>' + "x".repeat(4001) + '</p></article>';
  const source = document.body.innerHTML;
  expect(collectBlocks().map(b => b.text)).toEqual(["A title", "onetwo three four", "x".repeat(4000)]);
  expect(document.body.innerHTML).toBe(source);
});
