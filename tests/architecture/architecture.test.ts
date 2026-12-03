import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ALLOWED_DEPS,
  PACKAGE_DIRS,
  ROOT,
  dependencyViolations,
  engineViolations,
  escapesRoot,
  findCycle,
  hasUseServer,
  importsOf,
  read,
  usesIntl,
  walk,
} from './rules';

const owners = [
  ...PACKAGE_DIRS.map((p) => ({ name: p as string, root: join(ROOT, 'packages', p) })),
  { name: 'web', root: join(ROOT, 'apps', 'web') },
  { name: 'worker', root: join(ROOT, 'apps', 'worker') },
];

describe('A1 - motor puro (ADR-003)', () => {
  it('el codigo real del motor cumple', () => {
    const files = walk(join(ROOT, 'packages', 'scheduling-engine', 'src')).filter(
      (f) => !f.endsWith('.test.ts'),
    );
    for (const file of files) {
      expect(engineViolations(read(file)), file).toEqual([]);
    }
  });
  it('detecta cada violacion (prueba negativa)', () => {
    expect(engineViolations("import fs from 'node:fs';")).not.toEqual([]);
    expect(engineViolations("import React from 'react';")).not.toEqual([]);
    expect(engineViolations("import x from '@asserta/contracts';")).not.toEqual([]);
    expect(engineViolations('const t = Temporal.Now.instant();')).not.toEqual([]);
    expect(engineViolations('const t = Date.now();')).not.toEqual([]);
    expect(engineViolations('const t = new Date();')).not.toEqual([]);
    expect(engineViolations('const t = Math.random();')).not.toEqual([]);
    expect(engineViolations('const e = process.env.X;')).not.toEqual([]);
    expect(engineViolations('process.exit(0);')).not.toEqual([]);
    expect(engineViolations('window.location.href;')).not.toEqual([]);
    expect(engineViolations('document.createElement(0);')).not.toEqual([]);
    expect(engineViolations("import { a } from './a'; const d = new Date(0);")).toEqual([]);
  });
});

describe('A1c - native Node TypeScript entry', () => {
  it('public engine entry loads without transpilation (performance/runtime compatibility)', () => {
    const result = spawnSync(
      process.execPath,
      ['--input-type=module', '-e', "await import('./packages/scheduling-engine/src/index.ts');"],
      { cwd: ROOT, encoding: 'utf8', timeout: 15000 },
    );
    expect(result.error).toBeUndefined();
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  }, 20000);
});

describe('A1b - Intl solo en todayIn (contrato §1.2)', () => {
  it('ningun fichero del motor usa Intl salvo calendar/today.ts', () => {
    const files = walk(join(ROOT, 'packages', 'scheduling-engine', 'src')).filter(
      (f) => !f.endsWith('.test.ts'),
    );
    const users = files
      .filter((f) => usesIntl(read(f)))
      .map((f) => relative(ROOT, f).split(sep).join('/'));
    expect(users).toEqual(['packages/scheduling-engine/src/calendar/today.ts']);
  });
  it('detecta el uso (prueba negativa)', () => {
    expect(usesIntl("new Intl.DateTimeFormat('en-CA')")).toBe(true);
    expect(usesIntl("const s = 'Intl';")).toBe(false);
    expect(usesIntl('const x = 1;')).toBe(false);
  });
});

describe('A2 - sin Server Actions (CH-10)', () => {
  it("apps/web no contiene 'use server' ni ficheros actions.*", () => {
    for (const file of walk(join(ROOT, 'apps', 'web'))) {
      expect(hasUseServer(read(file)), file).toBe(false);
      expect(/(^|[\\/])actions\.(ts|tsx)$/.test(file), file).toBe(false);
    }
  });
  it('detecta la directiva (prueba negativa)', () => {
    expect(hasUseServer("'use server';\nexport async function f() {}")).toBe(true);
    expect(hasUseServer("export async function f() { 'use server'; }")).toBe(true);
    expect(hasUseServer("const s = 'use client';")).toBe(false);
  });
});

describe('A3 - matriz de dependencias', () => {
  it('las importaciones reales respetan la matriz y no salen de su directorio', () => {
    for (const { name, root } of owners) {
      for (const file of walk(root)) {
        const specs = importsOf(read(file));
        expect(dependencyViolations(name, specs), file).toEqual([]);
        for (const spec of specs) {
          expect(escapesRoot(file, spec, root), `${file}: ${spec}`).toBe(false);
        }
      }
    }
  });
  it('los package.json solo declaran dependencias permitidas y no hay ciclos', () => {
    const graph: Record<string, readonly string[]> = {};
    for (const { name, root } of owners) {
      const pkg = JSON.parse(read(join(root, 'package.json'))) as {
        dependencies?: Record<string, string>;
      };
      const deps = Object.keys(pkg.dependencies ?? {})
        .filter((d) => d.startsWith('@asserta/'))
        .map((d) => d.slice('@asserta/'.length));
      expect(
        deps.filter((d) => !(ALLOWED_DEPS[name] ?? []).includes(d)),
        name,
      ).toEqual([]);
      graph[name] = deps;
    }
    expect(findCycle(graph)).toBeNull();
  });
  it('detecta violaciones y ciclos (prueba negativa)', () => {
    expect(dependencyViolations('domain', ['@asserta/database'])).toEqual(['domain -> database']);
    expect(dependencyViolations('ui', ['@asserta/scheduling-engine'])).not.toEqual([]);
    expect(dependencyViolations('database', ['@asserta/contracts'])).toEqual([]);
    const file = join(ROOT, 'packages/domain/src/a.ts');
    expect(escapesRoot(file, '../../database/src/x', join(ROOT, 'packages/domain'))).toBe(true);
    expect(findCycle({ a: ['b'], b: ['a'] })).not.toBeNull();
  });
});

describe('A4 - aislamiento de poc/', () => {
  it('poc/ no forma parte del workspace ni de ninguna herramienta raiz', () => {
    expect(read(join(ROOT, 'pnpm-workspace.yaml'))).not.toMatch(/poc/);
    const tsconfig = JSON.parse(read(join(ROOT, 'tsconfig.json'))) as {
      include: string[];
      exclude: string[];
    };
    expect(tsconfig.include.join(' ')).not.toMatch(/poc/);
    expect(tsconfig.exclude).toContain('poc');
    expect(read(join(ROOT, 'eslint.config.mjs'))).toMatch(/'poc\/\*\*'/);
    expect(read(join(ROOT, '.prettierignore'))).toMatch(/^poc\/$/m);
    expect(read(join(ROOT, 'vitest.config.ts'))).toMatch(/'poc\/\*\*'/);
    expect(existsSync(join(ROOT, 'poc', 'README.md'))).toBe(true);
  });
  it('produccion no importa de poc/ y poc/ no importa de produccion', () => {
    for (const dir of ['apps', 'packages', 'scripts']) {
      for (const file of walk(join(ROOT, dir))) {
        const bad = importsOf(read(file)).filter((s) => /(^|\/)poc(\/|$)/.test(s));
        expect(bad, file).toEqual([]);
      }
    }
    for (const file of walk(join(ROOT, 'poc'))) {
      const bad = importsOf(read(file)).filter((s) => /@asserta\/|(apps|packages)\//.test(s));
      expect(bad, file).toEqual([]);
    }
  });
  it('la CI no ejecuta nada de poc/', () => {
    expect(read(join(ROOT, '.github', 'workflows', 'ci.yml'))).not.toMatch(/\bpoc\b/);
  });
});

describe('A5 - configuracion y nombres', () => {
  it('next.config desactiva poweredByHeader y la optimizacion de imagenes (ADR-001)', () => {
    const cfg = read(join(ROOT, 'apps', 'web', 'next.config.ts'));
    expect(cfg).toMatch(/poweredByHeader:\s*false/);
    expect(cfg).toMatch(/unoptimized:\s*true/);
  });
  it('los paquetes tienen los nombres normativos @asserta/* y son privados', () => {
    for (const { name, root } of owners) {
      const pkg = JSON.parse(read(join(root, 'package.json'))) as {
        name: string;
        private?: boolean;
      };
      expect(pkg.name).toBe(`@asserta/${name}`);
      expect(pkg.private).toBe(true);
    }
  });
});

describe('comandos de fases futuras', () => {
  it('fallan con codigo distinto de 0 en lugar de dar un verde falso', { timeout: 30_000 }, () => {
    const script = join(ROOT, 'scripts', 'not-implemented.mjs');
    const r = spawnSync(process.execPath, [script, 'test:security:authorization', 'AP-011b']);
    expect(r.status).toBe(1);
    expect(r.stderr.toString()).toMatch(/no esta implementado/);
  });
});
