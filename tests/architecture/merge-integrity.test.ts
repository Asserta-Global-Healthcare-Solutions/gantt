import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { ROOT } from './rules';
function duplicates(source: string): string[] {
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isObjectLiteralExpression(node)) {
      const keys = new Set<string>();
      for (const property of node.properties)
        if (ts.isPropertyAssignment(property)) {
          const key =
            ts.isStringLiteral(property.name) || ts.isIdentifier(property.name)
              ? property.name.text
              : property.name.getText();
          if (keys.has(key)) found.push(key);
          keys.add(key);
        }
    }
    ts.forEachChild(node, visit);
  };
  visit(ts.parseJsonText('input.json', source));
  return found;
}
describe('integridad tras merges: JSON y trazabilidad', () => {
  for (const path of [
    'package.json',
    'packages/database/package.json',
    'packages/database/migrations/meta/_journal.json',
    'tsconfig.base.json',
  ])
    it(path + ' es JSON valido sin claves duplicadas', () => {
      const text = readFileSync(join(ROOT, path), 'utf8');
      expect(() => JSON.parse(text)).not.toThrow();
      expect(duplicates(text)).toEqual([]);
    });
  it('el detector rechaza duplicados incluso anidados, aunque JSON.parse los acepte', () => {
    const text = '{"scripts":{"test":"real","test":"placeholder"},"items":[{"id":1,"id":2}]}';
    expect(() => JSON.parse(text)).not.toThrow();
    expect(duplicates(text)).toEqual(['test', 'id']);
  });
  it('backlog conserva BOM y una unica fila por ticket', () => {
    const bytes = readFileSync(join(ROOT, 'docs/backlog.csv'));
    expect([...bytes.subarray(0, 3)]).toEqual([239, 187, 191]);
    const ids = bytes
      .toString('utf8')
      .split(/\r?\n/)
      .filter((line) => line.startsWith('AP-'))
      .map((line) => line.split(',')[0]);
    expect(ids.length).toBe(61);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('journal mantiene indices consecutivos, tags unicos y SQL existentes', () => {
    const journal = JSON.parse(
      readFileSync(join(ROOT, 'packages/database/migrations/meta/_journal.json'), 'utf8'),
    ) as { entries: { idx: number; tag: string }[] };
    expect(journal.entries.map((entry) => entry.idx)).toEqual(
      journal.entries.map((_, index) => index),
    );
    expect(new Set(journal.entries.map((entry) => entry.tag)).size).toBe(journal.entries.length);
    for (const entry of journal.entries)
      expect(existsSync(join(ROOT, 'packages/database/migrations', entry.tag + '.sql'))).toBe(true);
  });
});
