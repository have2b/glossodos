import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type {
  Station,
  StationDetail as Detail,
  StationState,
  Zone,
} from '../../../core/api/models';
import { LINES_FIXTURE, stationDetailFixture } from '../data/lines.fixtures';
import { StationDetail } from './station-detail';

const zones = LINES_FIXTURE['de-a1'].zones;

function find(id: string): { station: Station; zone: Zone } {
  for (const zone of zones) {
    const station = zone.stations.find((s) => s.id === id);
    if (station) return { station, zone };
  }
  throw new Error(id);
}

@Component({
  imports: [StationDetail],
  template: `<app-station-detail
    [station]="station()"
    [zone]="zone()"
    [detail]="detail()"
    previous="Im Café"
    lang="de"
  />`,
})
class Host {
  readonly station = signal(find('de-a1-am-bahnhof').station);
  readonly zone = signal(find('de-a1-am-bahnhof').zone);
  readonly detail = signal<Detail | undefined>(stationDetailFixture('de-a1-am-bahnhof'));

  show(id: string, state?: StationState): void {
    const { station, zone } = find(id);
    this.station.set(state ? { ...station, state } : station);
    this.zone.set(zone);
    this.detail.set(stationDetailFixture(id));
  }
}

describe('StationDetail', () => {
  async function render(id = 'de-a1-am-bahnhof', state?: StationState) {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.show(id, state);
    fixture.detectChanges();
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, el, cta: el.querySelector('a, button') as HTMLElement };
  }

  it('shows the zone, name, facts, description and words', async () => {
    const { el } = await render();

    expect(el.querySelector('p')?.textContent).toContain('Zone 2 · Station 6');
    expect(el.querySelector('h2')?.textContent).toBe('Am Bahnhof');
    expect(el.querySelector('h2')?.getAttribute('lang')).toBe('de');
    expect(el.textContent).toContain('6 min');
    expect(el.textContent).toContain('New words');
    expect(el.textContent).toContain('Buy a ticket');
    const words = Array.from(el.querySelectorAll('li')).map((li) => li.textContent?.trim());
    expect(words).toContain('die Fahrkarte');
    expect(words).toContain('umsteigen');
  });

  it('starts the lesson at the now station', async () => {
    const { cta } = await render('de-a1-am-bahnhof');

    expect(cta.tagName).toBe('A');
    expect(cta.textContent).toContain('Start lesson');
    expect(cta.getAttribute('href')).toBe('/practice/de-a1-am-bahnhof');
  });

  it('offers practice again at a done station', async () => {
    const { cta } = await render('de-a1-zahlen');

    expect(cta.textContent).toContain('Practise again');
    expect(cta.getAttribute('href')).toBe('/practice/de-a1-zahlen');
  });

  it('names the station to reach first at a locked one', async () => {
    const { cta } = await render('de-a1-einkaufen');

    expect(cta.tagName).toBe('BUTTON');
    expect((cta as HTMLButtonElement).disabled).toBe(true);
    expect(cta.textContent).toContain('Unlocks after Im Café');
  });

  it('shows an interchange with its question count and no words', async () => {
    const { el, cta } = await render('de-a1-pruefung-2');

    expect(el.querySelector('p')?.textContent).toContain('Zone 2 · Interchange');
    expect(el.textContent).toContain('20');
    expect(el.textContent).toContain('Questions');
    expect(el.querySelector('ul')).toBeNull();
    expect(cta.textContent).toContain('Reach this interchange first');
  });

  it('has no action when the state is unknown', async () => {
    const { fixture, el } = await render();
    fixture.componentInstance.station.update((s) => ({ ...s, state: null }));
    fixture.detectChanges();

    expect(el.querySelector('a, button')).toBeNull();
  });
});
