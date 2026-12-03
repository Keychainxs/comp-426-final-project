import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import ts from "typescript";

test("the header parses as TSX", () => {
  const source = readFileSync(
    new URL("../components/header.tsx", import.meta.url),
    "utf8",
  );
  const { diagnostics } = ts.transpileModule(source, {
    fileName: "header.tsx",
    compilerOptions: { jsx: ts.JsxEmit.Preserve },
    reportDiagnostics: true,
  });

  assert.deepEqual(
    diagnostics.map(({ messageText }) =>
      ts.flattenDiagnosticMessageText(messageText, "\n"),
    ),
    [],
  );
});
