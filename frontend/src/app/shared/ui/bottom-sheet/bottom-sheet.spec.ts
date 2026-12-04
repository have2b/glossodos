import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BottomSheet } from './bottom-sheet';

@Component({
  imports: [BottomSheet],
  template: `
    <button id="opener" type="button" (click)="open.set(true)">Open</button>
    <app-bottom-sheet label="Station details" [(open)]="open"><p>Am Bahnhof</p></app-bottom-sheet>
  `,
})
class Host {
  readonly open = signal(false);
}

describe('BottomSheet', () => {
  let matches: boolean;

  beforeEach(() => {
    matches = true;
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query) =>
        ({
          matches,
          media: query,
          addEventListener: () => {},
          removeEventListener: () => {},
        }) as unknown as MediaQueryList,
    );
  });

  afterEach(() => vi.restoreAllMocks());

  async function render() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return {
      fixture,
      el,
      panel: el.querySelector('aside')!,
      scrim: el.querySelector('app-bottom-sheet > div') as HTMLElement,
      close: el.querySelector('app-bottom-sheet button') as HTMLButtonElement,
    };
  }

  it('is off screen and inert while closed below lg', async () => {
    const { panel, scrim } = await render();

    expect(panel.textContent).toContain('Am Bahnhof');
    expect(panel.className).toContain('translate-y-[105%]');
    expect(panel.inert).toBe(true);
    expect(panel.getAttribute('role')).toBeNull();
    expect(scrim.classList).toContain('invisible');
  });

  it('opens as a modal dialog, focuses close, and returns focus on close', async () => {
    const { fixture, el, panel, scrim, close } = await render();
    const opener = el.querySelector<HTMLButtonElement>('#opener')!;
    opener.focus();

    opener.click();
    await fixture.whenStable();

    expect(panel.className).not.toContain('translate-y-[105%]');
    expect(panel.inert).toBe(false);
    expect(panel.getAttribute('role')).toBe('dialog');
    expect(panel.getAttribute('aria-modal')).toBe('true');
    expect(panel.getAttribute('aria-label')).toBe('Station details');
    expect(scrim.classList).not.toContain('invisible');
    expect(document.activeElement).toBe(close);

    close.click();
    await fixture.whenStable();

    expect(fixture.componentInstance.open()).toBe(false);
    expect(document.activeElement).toBe(opener);
  });

  it('closes on Escape and on the scrim', async () => {
    const { fixture, scrim } = await render();

    fixture.componentInstance.open.set(true);
    fixture.detectChanges();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(fixture.componentInstance.open()).toBe(false);

    fixture.componentInstance.open.set(true);
    fixture.detectChanges();
    scrim.click();
    expect(fixture.componentInstance.open()).toBe(false);
  });

  it('is a plain panel from lg', async () => {
    matches = false;
    const { panel } = await render();

    expect(panel.inert).toBe(false);
    expect(panel.getAttribute('role')).toBeNull();
    expect(panel.getAttribute('aria-label')).toBe('Station details');
  });
});
