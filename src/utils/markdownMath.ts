import { marked } from "marked";
import katex from "katex";

// Configure marked for inline parsing (no <p> wrapper)
marked.use({
  renderer: {
    paragraph(token) {
      return this.parser.parseInline(token.tokens || []);
    },
  },
});

/** Render inline Markdown and LaTeX ($...$ / $$...$$) to HTML via KaTeX. */
export function parseMarkdownWithMath(text: string): string {
  if (!text) return "";

  const formulas: string[] = [];
  const textWithPlaceholders = text.replace(
    /(?<!\\)\$\$([\s\S]+?)(?<!\\)\$\$|(?<!\\)\$([^\n$]+?)(?<!\\)\$/g,
    (_match, displayFormula: string | undefined, inlineFormula: string | undefined) => {
      const placeholder = `KATEXPLACEHOLDER${formulas.length}END`;
      formulas.push(
        katex.renderToString(displayFormula ?? inlineFormula ?? "", {
          displayMode: displayFormula !== undefined,
          throwOnError: false,
        }),
      );
      return placeholder;
    },
  );
  let result = marked.parse(textWithPlaceholders, { async: false }) as string;
  formulas.forEach((formula, index) => {
    result = result.replace(`KATEXPLACEHOLDER${index}END`, formula);
  });
  return result;
}
