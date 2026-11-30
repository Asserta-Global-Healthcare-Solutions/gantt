import { describe, expect, it } from 'vitest';
import { ENGINE_CONTRACT_VERSION } from './index';

describe('scheduling-engine', () => {
  it('expone la version del contrato normativo', () => {
    expect(ENGINE_CONTRACT_VERSION).toBe('1.1.1');
  });
});
