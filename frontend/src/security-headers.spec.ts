import { createHash } from 'node:crypto';
import { contentSecurityPolicy, inlineScriptHashes, origins } from './security-headers';

const sha = (s: string) => `'sha256-${createHash('sha256').update(s, 'utf8').digest('base64')}'`;

describe('inlineScriptHashes', () => {
  it('hashes inline scripts exactly as written', () => {
    const theme = "\n  try { localStorage.getItem('x'); } catch (e) {}\n";
    const html = `<head><script>${theme}</script></head><body><script type="module">go()</script></body>`;

    expect(inlineScriptHashes(html)).toEqual([sha(theme), sha('go()')]);
  });

  it('skips external and data scripts', () => {
    const html =
      '<script src="main.js" type="module"></script>' +
      '<script id="ng-state" type="application/json">{"a":1}</script>' +
      '<script type="application/ld+json">{}</script>';

    expect(inlineScriptHashes(html)).toEqual([]);
  });

  it('lists a repeated script once', () => {
    expect(inlineScriptHashes('<script>a()</script><script>a()</script>')).toEqual([sha('a()')]);
  });
});

describe('contentSecurityPolicy', () => {
  it('allows only same-origin and hashed scripts', () => {
    const csp = contentSecurityPolicy('<script>a()</script>');

    expect(csp).toContain(`script-src 'self' ${sha('a()')}`);
    expect(csp).not.toMatch(/script-src[^;]*unsafe-inline/);
    expect(csp).toContain(`frame-ancestors 'none'`);
    expect(csp).toContain(`object-src 'none'`);
    expect(csp).toContain(`connect-src 'self';`);
  });

  it('adds the audio origin to media and connect sources', () => {
    const csp = contentSecurityPolicy('', ['https://audio.example']);

    expect(csp).toContain(`media-src 'self' blob: https://audio.example`);
    expect(csp).toContain(`connect-src 'self' https://audio.example`);
  });
});

describe('origins', () => {
  it('keeps only the origin of valid urls', () => {
    expect(origins('https://a.example/audio/', undefined, 'not a url', 'http://localhost:9000/b')).toEqual([
      'https://a.example',
      'http://localhost:9000',
    ]);
  });
});
