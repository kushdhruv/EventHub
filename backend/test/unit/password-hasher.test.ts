import { describe, expect, it } from 'vitest';
import { BcryptPasswordHasher } from '../../src/modules/identity/password-hasher';

describe('BcryptPasswordHasher', () => {
  it('hashes password securely and verifies matching/non-matching passwords', async () => {
    const hasher = new BcryptPasswordHasher(4);
    const hash = await hasher.hash('StrongPass123!');

    expect(hash).not.toBe('StrongPass123!');
    expect(hash.startsWith('$2')).toBe(true);
    expect(await hasher.verify('StrongPass123!', hash)).toBe(true);
    expect(await hasher.verify('WrongPass123!', hash)).toBe(false);
  });
});
