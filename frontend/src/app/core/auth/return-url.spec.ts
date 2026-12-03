import { safeReturnUrl } from './return-url';

describe('safeReturnUrl', () => {
  it.each([
    ['/lines', '/lines'],
    ['/practice/s1?mode=exam', '/practice/s1?mode=exam'],
    [null, '/home'],
    ['', '/home'],
    ['https://evil.example/x', '/home'],
    ['//evil.example/x', '/home'],
    ['/\\evil.example', '/home'],
    ['javascript:alert(1)', '/home'],
    ['/auth', '/home'],
    ['/auth?returnUrl=/lines', '/home'],
    ['/auth/forgot', '/home'],
  ])('%s → %s', (input, expected) => {
    expect(safeReturnUrl(input)).toBe(expected);
  });
});
