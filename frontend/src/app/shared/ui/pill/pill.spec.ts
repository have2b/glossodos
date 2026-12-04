import { TestBed } from '@angular/core/testing';
import { Pill, PillTone } from './pill';

describe('Pill', () => {
  function render(tone: PillTone, dot = false) {
    const fixture = TestBed.createComponent(Pill);
    fixture.componentRef.setInput('tone', tone);
    fixture.componentRef.setInput('dot', dot);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it.each<[PillTone, string]>([
    ['neutral', 'bg-soft'],
    ['accent', 'bg-accent-soft'],
    ['good', 'bg-good-soft'],
    ['bad', 'bg-bad-soft'],
  ])('%s tone uses %s', (tone, cls) => {
    expect(render(tone).classList).toContain(cls);
  });

  it('shows a hidden status dot only with dot', () => {
    expect(render('good').querySelector('span')).toBeNull();

    const dot = render('good', true).querySelector('span');
    expect(dot?.getAttribute('aria-hidden')).toBe('true');
  });
});
