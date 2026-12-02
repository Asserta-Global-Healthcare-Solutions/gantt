// Control de licencias (ADR-001, RNF-12). Bloquea GPL/AGPL/comerciales y exige entrada documentada
// en THIRD_PARTY_NOTICES.md para cualquier licencia con obligaciones (LGPL, MPL).
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const ALLOWED = new Set([
  'MIT',
  'ISC',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'Apache-2.0',
  '0BSD',
  'BlueOak-1.0.0',
  'CC0-1.0',
  'CC-BY-4.0',
  'Python-2.0',
  'OFL-1.1',
]);
const NEEDS_NOTICE = /LGPL|MPL/;
const BLOCKED = /(^|[^L])GPL|AGPL|SSPL|BUSL|Commercial|UNLICENSED/i;

const raw = execFileSync(
  'pnpm',
  ['licenses', 'list', '--recursive', '--include-workspace-root', '--json'],
  {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    shell: process.platform === 'win32',
  },
);
const byLicense = JSON.parse(raw);
const notices = readFileSync(new URL('../THIRD_PARTY_NOTICES.md', import.meta.url), 'utf8');

const problems = [];
let total = 0;
for (const [license, pkgs] of Object.entries(byLicense)) {
  for (const pkg of pkgs) {
    total += 1;
    // Expresiones SPDX: cada término debe ser aceptable; LGPL/MPL exigen aviso documentado.
    const terms = license
      .split(/\s+(?:AND|OR)\s+|[()]/)
      .map((t) => t.trim())
      .filter(Boolean);
    for (const term of terms) {
      if (BLOCKED.test(term) && !NEEDS_NOTICE.test(term)) {
        problems.push(`${pkg.name}@${pkg.versions.join(',')}: licencia bloqueada (${license})`);
      } else if (NEEDS_NOTICE.test(term)) {
        // Los binarios por plataforma (p. ej. lightningcss-win32-x64-msvc) se documentan con el paquete base.
        const base = pkg.name.replace(/-(win32|linux|darwin|freebsd|android)-.*$/, '');
        if (!notices.includes(pkg.name) && !notices.includes(base)) {
          problems.push(`${pkg.name}: ${term} sin entrada en THIRD_PARTY_NOTICES.md`);
        }
      } else if (!ALLOWED.has(term)) {
        problems.push(`${pkg.name}@${pkg.versions.join(',')}: licencia no permitida (${license})`);
      }
    }
  }
}

if (problems.length) {
  if (process.env.GITHUB_ACTIONS === 'true') {
    for (const problem of [...new Set(problems)]) {
      const message = problem
        .replaceAll('%', '%25')
        .replaceAll('\r', '%0D')
        .replaceAll('\n', '%0A');
      console.error(`::error::${message}`);
    }
  }
  console.error(
    `license:check FALLO (${problems.length}):\n- ${[...new Set(problems)].join('\n- ')}`,
  );
  process.exit(1);
}
console.log(
  `license:check OK: ${total} paquetes revisados, ${Object.keys(byLicense).length} licencias.`,
);
