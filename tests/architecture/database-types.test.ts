import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROOT, read, walk } from './rules';
import { databaseTypeViolations, sqlTypeViolations } from './database-rules';

describe('A6 - tipos exactos en base de datos (RNF-11)', () => {
  it('el esquema Drizzle y las migraciones no usan real/double/float/money', () => {
    for (const file of walk(join(ROOT, 'packages/database/src/schema'))) {
      expect(databaseTypeViolations(read(file)), file).toEqual([]);
    }
    for (const file of walk(join(ROOT, 'packages/database/migrations'), ['.sql'])) {
      expect(sqlTypeViolations(read(file)), file).toEqual([]);
    }
  });
  it.each(['real', 'doublePrecision', 'money', 'float'])('detecta %s con alias', (name) => {
    expect(
      databaseTypeViolations(
        `import { ${name} as alias } from 'drizzle-orm/pg-core'; alias('amount')`,
      ),
    ).not.toEqual([]);
    expect(
      databaseTypeViolations(`import * as pg from 'drizzle-orm/pg-core'; pg.${name}('amount')`),
    ).not.toEqual([]);
  });
  it.each(['real', 'double precision', 'float', 'float4', 'float8', 'money'])(
    'detecta SQL y customType %s',
    (type) => {
      expect(sqlTypeViolations(`CREATE TABLE t (amount ${type});`)).not.toEqual([]);
      expect(
        databaseTypeViolations(`const t = customType({ dataType() { return '${type}'; } });`),
      ).not.toEqual([]);
    },
  );
  it('acepta numeric exacto y el valor de preferencia float', () => {
    expect(
      databaseTypeViolations(
        "import { numeric } from 'drizzle-orm/pg-core'; numeric('amount', { precision: 14, scale: 4 })",
      ),
    ).toEqual([]);
    expect(
      sqlTypeViolations(
        "CREATE TABLE t(amount numeric(14,4), panel text CHECK(panel IN ('float'))); -- money",
      ),
    ).toEqual([]);
  });
});
