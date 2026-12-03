import { ApiError } from '../api/api-error';
import { authErrorMessage } from './auth-errors';

describe('authErrorMessage', () => {
  const error = (code: string | null, retryAfter: number | null = null, kind = 'validation') =>
    new ApiError(kind as ApiError['kind'], 400, 'server says no', code, {}, retryAfter);

  it('names wrong credentials', () => {
    expect(authErrorMessage(error('invalid-credentials'))).toBe('Email or password is wrong.');
  });

  it('says how many minutes a lockout or rate limit lasts, at least one', () => {
    expect(authErrorMessage(error('locked-out', 840, 'forbidden'))).toContain('14 min');
    expect(authErrorMessage(error('rate-limited', 5, 'rate-limited'))).toContain('1 min');
  });

  it('joins field errors from the server', () => {
    const e = new ApiError('validation', 400, 'x', null, {
      password: ['Too short.', 'Too common.'],
    });
    expect(authErrorMessage(e)).toBe('Too short. Too common.');
  });

  it("falls back to the error's own message, and to a generic one for non-API errors", () => {
    expect(authErrorMessage(error(null, null, 'server'))).toBe('server says no');
    expect(authErrorMessage(new Error('boom'))).toContain('Try again');
  });
});
