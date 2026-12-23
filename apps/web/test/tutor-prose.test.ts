import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { Prose } from "@/components/companion/answer";

it("renders emphasis and citations without interpreting arithmetic, raw HTML or unmatched stars", () => {
  const text = "*steady rise* **rose** [R1] 2 * 3 * 4 and 2*3*4 /θ/ <script> **unfinished";
  const html = renderToStaticMarkup(createElement(Prose, { text, message: "m" }));
  expect(html).toContain("<em>steady rise</em> <strong>rose</strong>");
  expect(html).toContain('href="#src-m-R1"');
  expect(html).toContain("2 * 3 * 4 and 2*3*4 /θ/ &lt;script&gt; **unfinished");
});
