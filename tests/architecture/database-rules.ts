import ts from 'typescript';

const banned = /\b(real|double\s+precision|float\d*|doublePrecision|money)\b/i;

/** A6: comprueba constructores Drizzle incluso con alias/namespace y tipos SQL personalizados. */
export function databaseTypeViolations(source: string): string[] {
  const file = ts.createSourceFile('schema.ts', source, ts.ScriptTarget.Latest, true);
  const aliases = new Set<string>();
  const namespaces = new Set<string>();
  const found: string[] = [];
  for (const statement of file.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier))
      continue;
    if (statement.moduleSpecifier.text !== 'drizzle-orm/pg-core') continue;
    const bindings = statement.importClause?.namedBindings;
    if (bindings && ts.isNamespaceImport(bindings)) namespaces.add(bindings.name.text);
    if (bindings && ts.isNamedImports(bindings)) {
      for (const item of bindings.elements) {
        if (banned.test(item.propertyName?.text ?? item.name.text)) aliases.add(item.name.text);
      }
    }
  }
  function visit(node: ts.Node): void {
    if (ts.isCallExpression(node)) {
      const callee = node.expression;
      if (ts.isIdentifier(callee) && aliases.has(callee.text)) found.push(callee.text);
      if (
        ts.isPropertyAccessExpression(callee) &&
        ts.isIdentifier(callee.expression) &&
        namespaces.has(callee.expression.text) &&
        banned.test(callee.name.text)
      )
        found.push(callee.getText());
    }
    if (
      ts.isReturnStatement(node) &&
      node.expression &&
      ts.isStringLiteral(node.expression) &&
      banned.test(node.expression.text)
    )
      found.push(node.expression.text);
    ts.forEachChild(node, visit);
  }
  visit(file);
  return found;
}

/** Tipos SQL prohibidos en DDL; ignora comentarios y literales de datos (panelMode='float' es valido). */
export function sqlTypeViolations(source: string): string[] {
  const ddl = source.replace(/--[^\n]*|\/\*[\s\S]*?\*\//g, '').replace(/'(?:''|[^'])*'/g, "''");
  return [...ddl.matchAll(/\b(?:real|double\s+precision|float\d*|money)\b/gi)].map((m) => m[0]);
}
