import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ArticleWord } from './article-word';

@Component({
  imports: [ArticleWord],
  template: `
    <app-article-word article="der">Bahnhof</app-article-word>
    <app-article-word article="die">Fahrkarte</app-article-word>
    <app-article-word article="das">Gleis</app-article-word>
  `,
})
class Host {}

describe('ArticleWord', () => {
  it('colors each article by gender and marks the text as German', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const words = Array.from(
      fixture.nativeElement.querySelectorAll('app-article-word') as NodeListOf<HTMLElement>,
    );

    expect(words.map((w) => w.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
      'der Bahnhof',
      'die Fahrkarte',
      'das Gleis',
    ]);
    expect(words.map((w) => w.querySelector('span')!.className)).toEqual([
      expect.stringContaining('text-der'),
      expect.stringContaining('text-die'),
      expect.stringContaining('text-das'),
    ]);
    expect(words.every((w) => w.lang === 'de')).toBe(true);
  });
});
