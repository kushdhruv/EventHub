import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { clearQueryCache } from '../lib/query-cache';

afterEach(() => {
  clearQueryCache();
});
