import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { TitleStrategy, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../../app.routes';
import { PageTitleStrategy } from '../../core/title/page-title.strategy';
import { SHELL_FIXTURE } from './shell-data.fixtures';
import { EVENT_LAG_MS, ShellDataService, type ShellData, initials } from './shell-data.service';
import { provideFakeAuth } from '../../core/auth/testing';
import { provideFakeOnboarding } from '../../core/onboarding/testing';

describe('AppShell', () => {
  let harness: RouterTestingHarness;
  let el: HTMLElement;

  async function open(url: string) {
    await harness.navigateByUrl(url);
    harness.detectChanges();
    el = harness.fixture.nativeElement as HTMLElement;
  }

  /** hrefs of the links marked aria-current="page" inside a part of the shell. */
  const current = (selector: string) =>
    Array.from(el.querySelectorAll(`${selector} a[aria-current="page"]`)).map((a) =>
      a.getAttribute('href'),
    );

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        { provide: TitleStrategy, useExisting: PageTitleStrategy },
        provideFakeAuth(),
        provideFakeOnboarding(),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    harness = await RouterTestingHarness.create();
  });

  it('renders the side nav, top bar, main and tab bar', async () => {
    await open('/home');

    expect(el.querySelector('app-side-nav nav')).toBeTruthy();
    expect(el.querySelector('app-top-bar header')).toBeTruthy();
    expect(el.querySelector('main app-home-page')).toBeTruthy();
    expect(el.querySelectorAll('app-tab-bar nav a').length).toBe(5);
  });

  it('marks the current page in the side nav and the tab bar', async () => {
    await open('/review');

    expect(current('app-side-nav nav')).toEqual(['/review']);
    expect(current('app-tab-bar')).toEqual(['/review']);
  });

  it('keeps a section active on its child routes', async () => {
    await open('/lines/a1');

    expect(current('app-side-nav nav')).toEqual(['/lines']);
    expect(current('app-tab-bar')).toEqual(['/lines']);
  });

  it('marks the "me" card on the profile page, and no main nav item', async () => {
    await open('/profile');

    expect(current('app-side-nav nav')).toEqual([]);
    expect(current('app-side-nav')).toEqual(['/profile']);
  });

  it('shows the page title in the top bar', async () => {
    await open('/progress');

    expect(el.querySelector('app-top-bar header')?.textContent).toContain('Progress');
  });

  it('shows the signed-in user, the review badge, the streak and the next level', async () => {
    await open('/home');
    flushShell(SHELL_FIXTURE);
    const side = el.querySelector('app-side-nav')!.textContent!;
    const top = el.querySelector('app-top-bar')!.textContent!;

    expect(el.querySelector('app-side-nav a[href="/review"]')?.textContent).toContain('24');
    expect(side).toContain('Long Vu Thanh');
    expect(side).toContain('A2 in 16 stops');
    expect(side).toContain('Deutsch · A1');
    expect(side).toContain('12-day streak');
    expect(top).toContain('12-day streak');
    expect(el.querySelector('app-top-bar a[href="/profile"]')?.textContent?.trim()).toBe('LT');
  });

  it('keeps the last counts of a service that did not answer, and drops what is gone', async () => {
    await open('/home');
    flushShell(SHELL_FIXTURE);
    await open('/review');
    flushShell({
      ...SHELL_FIXTURE,
      streakDays: null,
      reviewDue: 3,
      nextLevel: null,
      missing: ['progress'],
    });
    const side = el.querySelector('app-side-nav')!.textContent!;

    expect(side).toContain('12-day streak');
    expect(el.querySelector('app-side-nav a[href="/review"]')?.textContent).toContain('3');
    expect(side).not.toContain('Next level ticket');
  });

  it('shows zeros and no ticket before the shell has loaded', async () => {
    await open('/home');
    const side = el.querySelector('app-side-nav')!.textContent!;

    expect(side).toContain('Long Vu Thanh');
    expect(side).toContain('0-day streak');
    expect(side).not.toContain('Next level ticket');
  });

  it('skips to the main content', async () => {
    await open('/home');
    const skip = el.querySelector<HTMLAnchorElement>('a[href="#main"]')!;

    expect(skip.textContent?.trim()).toBe('Skip to content');
    skip.click();
    expect(document.activeElement).toBe(el.querySelector('main'));
  });

  it('puts focus on the new page heading after moving to another page, not on the first one', async () => {
    await open('/home');
    expect(document.activeElement?.tagName).not.toBe('H1');

    await open('/review');
    await harness.fixture.whenStable();
    const heading = el.querySelector('main h1') as HTMLElement;
    expect(document.activeElement).toBe(heading);
    expect(heading.tabIndex).toBe(-1);

    (document.activeElement as HTMLElement).blur();
    await open('/review?card=2');
    await harness.fixture.whenStable();
    expect(document.activeElement).not.toBe(heading);
  });

  it('reads the counts again while the services catch up after a session', async () => {
    await open('/home');
    const backend = TestBed.inject(HttpTestingController);
    const shellCalls = () => backend.match((r) => r.url === '/api/shell').length;
    shellCalls();
    vi.useFakeTimers();
    try {
      TestBed.inject(ShellDataService).refreshAfterEvents();
      expect(shellCalls()).toBe(1);
      vi.advanceTimersByTime(EVENT_LAG_MS[0]);
      expect(shellCalls()).toBe(1);
      vi.advanceTimersByTime(EVENT_LAG_MS[1] - EVENT_LAG_MS[0]);
      expect(shellCalls()).toBe(1);
      vi.advanceTimersByTime(60_000);
      expect(shellCalls()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  /** Answers the pending `GET /api/shell` calls. */
  function flushShell(shell: ShellData) {
    TestBed.inject(HttpTestingController)
      .match((r) => r.url === '/api/shell')
      .forEach((r) => r.flush(shell));
    harness.detectChanges();
  }
});

describe('initials', () => {
  it.each([
    ['Linh Trần', 'LT'],
    ['  đức   anh  minh ', 'ĐM'],
    ['Cher', 'C'],
    ['', ''],
  ])('%j → %j', (name, expected) => {
    expect(initials(name)).toBe(expected);
  });
});
