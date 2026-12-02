import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import ts from 'typescript';

export const ROOT = resolve(import.meta.dirname, '..', '..');

/** Nombres normativos de paquetes (docs/03-ARQUITECTURA.md §2). */
export const PACKAGE_DIRS = [
  'domain',
  'scheduling-engine',
  'database',
  'contracts',
  'authorization',
  'integrations',
  'ui',
  'gantt-adapter',
] as const;

/** Dependencias permitidas entre paquetes (docs/03-ARQUITECTURA.md §2, ADR-003). */
export const ALLOWED_DEPS: Record<string, readonly string[]> = {
  'scheduling-engine': [],
  contracts: [],
  domain: ['contracts', 'scheduling-engine'],
  authorization: ['contracts', 'domain'],
  database: ['contracts'],
  integrations: ['contracts'],
  'gantt-adapter': ['contracts', 'scheduling-engine'],
  ui: ['contracts', 'gantt-adapter'],
  web: [...PACKAGE_DIRS],
  worker: ['contracts', 'domain', 'database', 'integrations', 'scheduling-engine', 'authorization'],
};

const SKIP_DIRS = new Set(['node_modules', '.next', 'coverage', 'dist']);

export function walk(dir: string, exts = ['.ts', '.tsx', '.mjs']): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walk(full, exts));
    else if (exts.some((e) => name.endsWith(e))) out.push(full);
  }
  return out;
}

export function read(path: string): string {
  return readFileSync(path, 'utf8');
}

function parse(source: string, fileName = 'x.ts'): ts.SourceFile {
  return ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
}

/** Especificadores importados (import, export from, import() y require). */
export function importsOf(source: string): string[] {
  return ts.preProcessFile(source, true, true).importedFiles.map((f) => f.fileName);
}

/** A1: usos prohibidos en el motor puro (ADR-003). */
export function engineViolations(source: string): string[] {
  const found: string[] = [];
  for (const spec of importsOf(source)) {
    if (!spec.startsWith('./') && !spec.startsWith('../')) found.push(`import externo: ${spec}`);
  }
  const visit = (node: ts.Node): void => {
    if (
      ts.isIdentifier(node) &&
      ['Temporal', 'process', 'window', 'document'].includes(node.text)
    ) {
      found.push(`identificador prohibido: ${node.text}`);
    }
    if (ts.isPropertyAccessExpression(node)) {
      const text = node.getText();
      if (text === 'Date.now' || text === 'Math.random') found.push(`uso prohibido: ${text}`);
    }
    if (
      ts.isNewExpression(node) &&
      node.expression.getText() === 'Date' &&
      !node.arguments?.length
    ) {
      found.push('uso prohibido: new Date() sin argumentos');
    }
    ts.forEachChild(node, visit);
  };
  visit(parse(source));
  return found;
}

/** A1b: `Intl` solo se permite en `todayIn` (contrato §1.2, ADR-003). */
export function usesIntl(source: string): boolean {
  let found = false;
  const visit = (node: ts.Node): void => {
    if (ts.isIdentifier(node) && node.text === 'Intl') found = true;
    ts.forEachChild(node, visit);
  };
  visit(parse(source));
  return found;
}

/** A2: directiva 'use server' (prohibido mutar mediante Server Actions, CH-10). */
export function hasUseServer(source: string): boolean {
  let found = false;
  const visit = (node: ts.Node): void => {
    if (
      ts.isExpressionStatement(node) &&
      ts.isStringLiteral(node.expression) &&
      node.expression.text === 'use server'
    ) {
      found = true;
    }
    ts.forEachChild(node, visit);
  };
  visit(parse(source));
  return found;
}

/** A3: violaciones de la matriz de dependencias para un paquete/app. */
export function dependencyViolations(owner: string, specifiers: string[]): string[] {
  const allowed = ALLOWED_DEPS[owner] ?? [];
  const out: string[] = [];
  for (const spec of specifiers) {
    const m = /^@asserta\/([^/]+)/.exec(spec);
    if (m?.[1] && m[1] !== owner && !allowed.includes(m[1])) out.push(`${owner} -> ${m[1]}`);
  }
  return out;
}

/** Un import relativo no puede salir del directorio del paquete o app. */
export function escapesRoot(file: string, spec: string, ownerRoot: string): boolean {
  if (!spec.startsWith('.')) return false;
  const target = resolve(file, '..', spec);
  const rel = relative(ownerRoot, target);
  return rel.split(sep)[0] === '..';
}

/** Detecta ciclos en un grafo de dependencias entre paquetes. */
export function findCycle(graph: Record<string, readonly string[]>): string[] | null {
  const state = new Map<string, 1 | 2>();
  const stack: string[] = [];
  const dfs = (n: string): string[] | null => {
    state.set(n, 1);
    stack.push(n);
    for (const m of graph[n] ?? []) {
      if (state.get(m) === 1) return [...stack.slice(stack.indexOf(m)), m];
      if (!state.get(m)) {
        const c = dfs(m);
        if (c) return c;
      }
    }
    stack.pop();
    state.set(n, 2);
    return null;
  };
  for (const n of Object.keys(graph)) {
    if (!state.get(n)) {
      const c = dfs(n);
      if (c) return c;
    }
  }
  return null;
}
