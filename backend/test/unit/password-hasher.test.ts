import { describe, expect, it } from 'vitest';
import {
  Argon2PasswordHasher,
  BcryptPasswordHasher,
} from '../../src/modules/identity/password-hasher';

describe('PasswordHashers (Argon2id + Bcrypt backward compatibility)', () => {
  it('BcryptPasswordHasher hashes and verifies passwords', async () => {
    const hasher = new BcryptPasswordHasher(4);
    const hash = await hasher.hash('StrongPass123!');

    expect(hash).not.toBe('StrongPass123!');
    expect(hash.startsWith('$2')).toBe(true);
    expect(await hasher.verify('StrongPass123!', hash)).toBe(true);
    expect(await hasher.verify('WrongPass123!', hash)).toBe(false);
  });

  it('Argon2PasswordHasher hashes with Argon2id and verifies both Argon2id and legacy bcrypt hashes', async () => {
    const argon = new Argon2PasswordHasher();
    const bcrypt = new BcryptPasswordHasher(4);

    const argonHash = await argon.hash('StrongPass123!');
    expect(argonHash.startsWith('$argon2id$')).toBe(true);
    expect(await argon.verify('StrongPass123!', argonHash)).toBe(true);
    expect(await argon.verify('WrongPass123!', argonHash)).toBe(false);

    const legacyHash = await bcrypt.hash('LegacyPass123!');
    expect(await argon.verify('LegacyPass123!', legacyHash)).toBe(true);
    expect(await argon.verify('WrongLegacy!', legacyHash)).toBe(false);
  });
});
