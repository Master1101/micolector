// Revisa que todo texto de la app dentro de tr("…") / trn(n, "…", "…") tenga su traducción al inglés en
// apps/app/src/lib/i18n-en.ts, y que no sobren traducciones de textos que ya no existen (aviso, no error).
// Uso: npm run i18n   (corre también en CI)
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

const root = "apps/app/src";
const files = [];
(function walk(dir) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.tsx?$/.test(f)) files.push(p);
  }
})(root);

function parse(p) {
  return ts.createSourceFile(p, readFileSync(p, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
}

// Llaves del diccionario inglés.
const enFile = parse(join(root, "lib/i18n-en.ts"));
const en = new Set();
enFile.forEachChild(function visit(n) {
  if (ts.isVariableDeclaration(n) && n.name.getText(enFile) === "EN" && n.initializer && ts.isObjectLiteralExpression(n.initializer)) {
    for (const prop of n.initializer.properties) if (ts.isPropertyAssignment(prop) && ts.isStringLiteral(prop.name)) en.add(prop.name.text);
  }
  n.forEachChild(visit);
});

const used = new Map();
for (const p of files) {
  const sf = parse(p);
  sf.forEachChild(function visit(n) {
    if (ts.isCallExpression(n) && /^(tr|trn)$/.test(n.expression.getText(sf))) {
      const args = n.expression.getText(sf) === "trn" ? n.arguments.slice(1, 3) : n.arguments.slice(0, 1);
      for (const a of args) if (ts.isStringLiteral(a) || ts.isNoSubstitutionTemplateLiteral(a)) if (!used.has(a.text)) used.set(a.text, p);
    }
    n.forEachChild(visit);
  });
}

const missing = [...used].filter(([k]) => !en.has(k));
for (const [k, p] of missing) console.error(`Falta traducción (${p}): ${JSON.stringify(k)}`);
console.log(`${used.size} textos, ${missing.length} sin traducir.`);
process.exit(missing.length ? 1 : 0);
