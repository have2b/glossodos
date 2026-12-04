import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { Station, Zone } from '../../../core/api/models';
import { LINES_FIXTURE } from '../data/lines.fixtures';
import { RouteMap } from './route-map';

@Component({
  imports: [RouteMap],
  template: `<app-route-map
    [zones]="zones()"
    color="var(--color-accent)"
    lang="de"
    [selectedId]="selected()"
    (select)="picked.push($event)"
  />`,
})
class Host {
  readonly zones = signal<Zone[]>(LINES_FIXTURE['de-a1'].zones);
  readonly selected = signal<string | null>('de-a1-am-bahnhof');
  readonly picked: string[] = [];
}

describe('RouteMap', () => {
  async function render() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const row = (id: string) =>
      el.querySelector(`button[data-station="${id}"]`) as HTMLButtonElement;
    return { fixture, el, row, buttons: Array.from(el.querySelectorAll('button')) };
  }

  it('draws every zone and station in order', async () => {
    const { el, buttons } = await render();

    expect(Array.from(el.querySelectorAll('h3')).map((h) => h.textContent?.trim())).toEqual([
      'Erste Schritte',
      'Unterwegs',
      'Zu Hause',
    ]);
    expect(buttons.length).toBe(11);
    expect(el.querySelector('h3')?.getAttribute('lang')).toBe('de');
  });

  it('shows done, now and locked stations differently', async () => {
    const { row } = await render();

    const done = row('de-a1-hallo');
    expect(done.textContent).toContain('Done');
    expect(done.querySelector('svg')).not.toBeNull();

    const now = row('de-a1-am-bahnhof');
    expect(now.textContent).toContain('You are here');
    expect(now.className).toContain('border-accent');

    const locked = row('de-a1-einkaufen');
    expect(locked.textContent).toContain('7 min');
    expect(locked.textContent).toContain('Locked');
    expect(locked.querySelector('b')?.className).toContain('text-muted');
  });

  it('marks interchanges and draws them as squares', async () => {
    const { row } = await render();

    const exam = row('de-a1-pruefung-1');
    expect(exam.textContent).toContain('Interchange · Zone 1 test');
    const node = exam.parentElement!.querySelector('i')!;
    expect(node.className).toContain('rounded-md');
    expect(node.className).not.toContain('rounded-full');
  });

  it('shows stations without a state when progress is missing', async () => {
    const { fixture, row } = await render();
    const zones = LINES_FIXTURE['de-a1'].zones.map((z) => ({
      ...z,
      stations: z.stations.map((s): Station => ({ ...s, state: null })),
    }));
    fixture.componentInstance.zones.set(zones);
    fixture.detectChanges();

    const station = row('de-a1-am-bahnhof');
    expect(station.textContent).toContain('6 min');
    expect(station.textContent).not.toContain('You are here');
    expect(station.textContent).not.toContain('Locked');
  });

  it('marks the selected station and emits a click', async () => {
    const { fixture, row } = await render();

    expect(row('de-a1-am-bahnhof').getAttribute('aria-current')).toBe('true');
    expect(row('de-a1-hallo').getAttribute('aria-current')).toBeNull();

    row('de-a1-zahlen').click();
    expect(fixture.componentInstance.picked).toEqual(['de-a1-zahlen']);
  });

  it('keeps one station in the tab order and moves it with the arrow keys', async () => {
    const { fixture, buttons, row } = await render();
    const tabbable = () => buttons.filter((b) => b.tabIndex === 0);
    expect(tabbable()).toEqual([row('de-a1-am-bahnhof')]);

    const now = row('de-a1-am-bahnhof');
    now.focus();
    now.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    fixture.detectChanges();
    expect(document.activeElement).toBe(row('de-a1-einkaufen'));
    expect(tabbable()).toEqual([row('de-a1-einkaufen')]);

    row('de-a1-einkaufen').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Home', bubbles: true }),
    );
    fixture.detectChanges();
    expect(document.activeElement).toBe(row('de-a1-hallo'));

    row('de-a1-hallo').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }),
    );
    fixture.detectChanges();
    expect(document.activeElement).toBe(row('de-a1-hallo'));

    row('de-a1-hallo').dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    fixture.detectChanges();
    expect(document.activeElement).toBe(row('de-a1-pruefung-3'));
  });
});
