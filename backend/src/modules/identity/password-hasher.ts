import argon2 from 'argon2';
import bcrypt from 'bcryptjs';

export interface PasswordHasher {
  hash(plainText: string): Promise<string>;
  verify(plainText: string, hash: string): Promise<boolean>;
}

export class BcryptPasswordHasher implements PasswordHasher {
  constructor(private readonly rounds = 10) {}

  async hash(plainText: string): Promise<string> {
    return bcrypt.hash(plainText, this.rounds);
  }

  async verify(plainText: string, hash: string): Promise<boolean> {
    return bcrypt.compare(plainText, hash);
  }
}

/**
 * Non-blocking Argon2id password hasher (executes in C++ on libuv worker threads)
 * with transparent verification fallback for legacy bcrypt hashes.
 */
export class Argon2PasswordHasher implements PasswordHasher {
  async hash(plainText: string): Promise<string> {
    return argon2.hash(plainText, {
      type: argon2.argon2id,
      memoryCost: 19_456,
      timeCost: 2,
      parallelism: 1,
    });
  }

  async verify(plainText: string, hash: string): Promise<boolean> {
    if (hash.startsWith('$2')) {
      return bcrypt.compare(plainText, hash);
    }
    try {
      return await argon2.verify(hash, plainText);
    } catch {
      return false;
    }
  }
}
