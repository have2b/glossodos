import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { Router, TitleStrategy, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { App } from './app';
import { routes } from './app.routes';
import { PageTitleStrategy } from './core/title/page-title.strategy';
import { provideFakeAuth } from './core/auth/testing';
import { provideFakeOnboarding } from './core/onboarding/testing';

describe('App routing', () => {
  let harness: RouterTestingHarness;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        { provide: TitleStrategy, useExisting: PageTitleStrategy },
        provideFakeAuth(),
        provideFakeOnboarding(),
      ],
    });
    harness = await RouterTestingHarness.create();
  });

  const url = () => TestBed.inject(Router).url;

  it('creates the app', () => {
    expect(TestBed.createComponent(App).componentInstance).toBeTruthy();
  });

  it('redirects the root to home', async () => {
    await harness.navigateByUrl('/');
    expect(url()).toBe('/home');
  });

  it('redirects unknown paths to home', async () => {
    await harness.navigateByUrl('/does/not/exist');
    expect(url()).toBe('/home');
  });

  it.each([
    ['/home', 'app-home-page', 'Home'],
    ['/lines', 'app-lines-page', 'Lines'],
    ['/lines/a1', 'app-lines-page', 'Lines'],
    ['/review', 'app-review-page', 'Review'],
    ['/practice', 'app-practice-page', 'Practice'],
    ['/practice/s1', 'app-practice-page', 'Practice'],
    ['/progress', 'app-progress-page', 'Progress'],
    ['/profile', 'app-profile-page', 'Profile'],
  ])('renders %s inside the shell with its title', async (path, selector, title) => {
    await harness.navigateByUrl(path);
    harness.detectChanges();

    const el = harness.fixture.nativeElement as HTMLElement;
    expect(el.querySelector(`app-shell ${selector}`)).toBeTruthy();
    expect(el.querySelector('h1')?.textContent?.trim()).toBe(title);
    expect(TestBed.inject(PageTitleStrategy).pageTitle()).toBe(title);
    expect(TestBed.inject(Title).getTitle()).toBe(`${title} · Glossodos`);
  });
});

describe('App routing, signed out', () => {
  it('renders the authentication page outside the shell', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        { provide: TitleStrategy, useExisting: PageTitleStrategy },
        provideFakeAuth(null),
        provideFakeOnboarding(),
      ],
    });
    const harness = await RouterTestingHarness.create();

    await harness.navigateByUrl('/auth');

    const root = harness.routeNativeElement as HTMLElement;
    expect(root.querySelector('#auth')).toBeTruthy();
    expect(harness.fixture.nativeElement.querySelector('app-shell')).toBeNull();
  });
});
