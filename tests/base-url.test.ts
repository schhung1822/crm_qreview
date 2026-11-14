import { describe, expect, it } from 'vitest';
import { isLocalRequest } from '../src/lib/base-url';

describe('isLocalRequest', () => {
  it('nhận ra request từ máy dev', () => {
    expect(isLocalRequest(new Request('http://localhost:3000/api/social-publish'))).toBe(true);
    expect(
      isLocalRequest(new Request('http://x/api', { headers: { host: '127.0.0.1:3000' } })),
    ).toBe(true);
  });

  it('không coi request qua domain thật (kể cả sau proxy) là local', () => {
    expect(isLocalRequest(new Request('https://crm.qreview.asia/api/social-publish'))).toBe(false);
    expect(
      isLocalRequest(
        new Request('http://0.0.0.0:3000/api', { headers: { 'x-forwarded-host': 'crm.qreview.asia' } }),
      ),
    ).toBe(false);
  });
});
