import { TestBed } from '@angular/core/testing';
import { LucideBookA } from '@lucide/angular';
import { StatTile } from './stat-tile';

describe('StatTile', () => {
  function render(inputs: Record<string, unknown>) {
    const fixture = TestBed.createComponent(StatTile);
    for (const [k, v] of Object.entries(inputs)) fixture.componentRef.setInput(k, v);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('shows label, icon, value and caption', () => {
    const el = render({
      label: 'Words',
      value: 486,
      icon: LucideBookA,
      caption: '+38 this week',
      up: true,
    });

    expect(el.querySelector('p')?.textContent).toContain('Words');
    expect(el.querySelector('p svg')).toBeTruthy();
    expect(el.querySelector('b')?.textContent).toBe('486');
    expect(el.querySelector('small')?.textContent).toBe('+38 this week');
    expect(el.querySelector('small')?.classList).toContain('text-good');
  });

  it('uses the muted color for a plain caption, and has no icon or caption when left out', () => {
    expect(
      render({ label: 'Time', value: '14h', caption: 'Since March' }).querySelector('small')
        ?.classList,
    ).toContain('text-muted');

    const bare = render({ label: 'Time', value: '14h' });
    expect(bare.querySelector('svg')).toBeNull();
    expect(bare.querySelector('small')).toBeNull();
  });
});
