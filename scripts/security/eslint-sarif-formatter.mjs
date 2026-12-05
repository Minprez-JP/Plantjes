import { pathToFileURL } from "node:url";

/**
 * ESLint formatter that outputs SARIF v2.1.0.
 * Usage: eslint -f ./eslint-sarif-formatter.mjs .
 *    or: (await eslint.loadFormatter("./eslint-sarif-formatter.mjs")).format(results)
 *
 * @param {import("eslint").ESLint.LintResult[]} results
 * @param {{ rulesMeta?: Record<string, import("eslint").Rule.RuleMetaData> }} [data]
 * @returns {string}
 */
export default function formatter(results, data = {}) {
  const rulesMeta = data.rulesMeta ?? {};
  const rules = [];
  const ruleIndex = new Map();
  const sarifResults = [];

  for (const file of results) {
    const uri = pathToFileURL(file.filePath).href;

    for (const msg of file.messages) {
      const result = {
        level: msg.severity === 2 ? "error" : "warning",
        message: { text: msg.message },
        locations: [
          {
            physicalLocation: {
              artifactLocation: { uri },
              region: {
                startLine: msg.line ?? 1,
                startColumn: msg.column ?? 1,
                endLine: msg.endLine ?? msg.line ?? 1,
                endColumn: msg.endColumn ?? msg.column ?? 1,
              },
            },
          },
        ],
      };

      if (msg.ruleId) {
        if (!ruleIndex.has(msg.ruleId)) {
          const docs = rulesMeta[msg.ruleId]?.docs;
          ruleIndex.set(msg.ruleId, rules.length);
          rules.push({
            id: msg.ruleId,
            ...(docs?.description && { shortDescription: { text: docs.description } }),
            ...(docs?.url && { helpUri: docs.url }),
          });
        }
        result.ruleId = msg.ruleId;
        result.ruleIndex = ruleIndex.get(msg.ruleId);
      }

      sarifResults.push(result);
    }
  }

  return JSON.stringify(
    {
      $schema: "https://json.schemastore.org/sarif-2.1.0.json",
      version: "2.1.0",
      runs: [
        {
          tool: {
            driver: {
              name: "ESLint",
              informationUri: "https://eslint.org",
              rules,
            },
          },
          results: sarifResults,
        },
      ],
    },
    null,
    2,
  );
}