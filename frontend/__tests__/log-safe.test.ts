import { describe, it, expect } from 'vitest';
import { describeErrorForLog, redactEmails } from '@/lib/email/log-safe';

describe('log-safe', () => {
  it('replaces every address in a string', () => {
    expect(redactEmails('to a.b+c@example.org and X@Y.CO failed')).toBe('to [email] and [email] failed');
  });

  it('keeps only name, code, status and a redacted message', () => {
    const safe = describeErrorForLog({
      name: 'validation_error',
      code: '22P02',
      statusCode: 422,
      message: 'bad recipient someone@example.org',
      details: 'Failing row contains (someone@example.org)',
      hint: 'someone@example.org',
    });
    expect(safe).toEqual({ name: 'validation_error', code: '22P02', statusCode: 422, message: 'bad recipient [email]' });
  });

  it('handles Error instances, strings and empty values', () => {
    expect(describeErrorForLog(new Error('boom for a@b.io'))).toEqual({ name: 'Error', message: 'boom for [email]' });
    expect(describeErrorForLog('plain a@b.io')).toEqual({ message: 'plain [email]' });
    expect(describeErrorForLog(undefined)).toEqual({ message: 'Unknown error' });
    expect(describeErrorForLog({})).toEqual({ message: 'Unknown error' });
  });
});
