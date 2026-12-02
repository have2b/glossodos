import { TestBed } from '@angular/core/testing';
import { Pill, PillTone } from './pill';

describe('Pill', () => {
  it.each<[PillTone, string]>([
    ['neutral', 'bg-soft'],
    ['orange', 'bg-orange-soft'],
    ['good', 'bg-good-soft'],
  ])('%s tone uses %s', (tone, cls) => {
    const fixture = TestBed.createComponent(Pill);
    fixture.componentRef.setInput('tone', tone);
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).classList).toContain(cls);
  });
});
