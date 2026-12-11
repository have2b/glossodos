import { formatInterval } from './interval';

describe('formatInterval', () => {
  it('rounds to the biggest sensible unit', () => {
    expect(formatInterval(30, 'en')).toBe('< 1 min');
    expect(formatInterval(6 * 60, 'en')).toBe('6 min');
    expect(formatInterval(3 * 3600, 'en')).toBe('3 hr');
    expect(formatInterval(86_400, 'en')).toBe('1 day');
    expect(formatInterval(4 * 86_400, 'en')).toBe('4 days');
    expect(formatInterval(90 * 86_400, 'en')).toBe('3 mths');
  });

  it('speaks the UI language', () => {
    expect(formatInterval(4 * 86_400, 'de')).toBe('4 Tg.');
    expect(formatInterval(4 * 86_400, 'vi')).toBe('4 ngày');
  });
});
