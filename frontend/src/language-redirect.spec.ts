import { savedLanguage } from './language-redirect';

describe('savedLanguage', () => {
  it('reads the glossodos.lang cookie among others', () => {
    expect(savedLanguage('a=1; glossodos.lang=de; b=2')).toBe('de');
    expect(savedLanguage('glossodos.lang=vi')).toBe('vi');
  });

  it('ignores a missing cookie or a language the app does not ship in', () => {
    expect(savedLanguage(undefined)).toBeNull();
    expect(savedLanguage('other=de')).toBeNull();
    expect(savedLanguage('glossodos.lang=fr')).toBeNull();
    expect(savedLanguage('glossodos.lang=..%2F')).toBeNull();
  });
});
