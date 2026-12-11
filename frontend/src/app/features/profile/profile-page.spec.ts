import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { apiInterceptor } from '../../core/api/api.interceptor';
import type { Profile } from '../../core/api/models';
import { AuthService } from '../../core/auth/auth.service';
import { provideFakeAuth } from '../../core/auth/testing';
import { DELETE_WORD } from './components/delete-account-dialog';
import { PROFILE_FIXTURE } from './data/profile.fixtures';
import { ProfilePage } from './profile-page';

@Component({ template: '' })
class AuthStub {}

describe('ProfilePage', () => {
  let backend: HttpTestingController;
  let harness: RouterTestingHarness;

  beforeEach(async () => {
    // happy-dom's <dialog> has no showModal everywhere; open it as a plain dialog.
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'profile', component: ProfilePage },
          { path: 'auth', component: AuthStub },
        ]),
        provideFakeAuth(),
        provideHttpClient(withInterceptors([apiInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    backend = TestBed.inject(HttpTestingController);
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => backend.verify());

  const el = () => harness.routeNativeElement as HTMLElement;
  const text = () => el().textContent ?? '';
  const button = (label: string) =>
    [...el().querySelectorAll('button')].find(
      (b) => b.textContent?.replace(/\s+/g, ' ').trim() === label,
    )!;

  async function settle() {
    await harness.fixture.whenStable();
    harness.detectChanges();
  }

  async function open(profile: Profile = PROFILE_FIXTURE) {
    await harness.navigateByUrl('/profile');
    backend.expectOne((r) => r.url === '/api/profile').flush(profile);
    await settle();
    // The page hands the settings to the store, which brings the time zone in step with the device.
    for (const sync of backend.match({ method: 'PATCH', url: '/api/learner/me/settings' })) {
      sync.flush({ ...profile.settings, ...(sync.request.body as object) });
    }
    await settle();
  }

  it('shows the pass: number, name, email, native language, lines and facts', async () => {
    await open();
    const pass = el().querySelector('app-pass-card')!;

    expect(pass.querySelector('[data-pass-number]')!.textContent).toContain('0412-2026');
    expect(pass.textContent).toContain('Long Vu Thanh');
    expect(pass.textContent).toContain('long@example.com');
    expect(pass.textContent).toContain('Tiếng Việt');
    expect(pass.textContent).toContain('Deutsch · A1');
    expect(pass.textContent).toContain('2,140');
  });

  it('lists earned tickets first, newest first, and says what earns a locked one', async () => {
    await open();
    const card = el().querySelector('app-tickets-card')!;
    const tickets = [...card.querySelectorAll('li')];

    expect(card.querySelector('[data-count]')!.textContent).toContain('7 / 12');
    expect(tickets.filter((t) => t.dataset['earned'] === 'true')).toHaveLength(7);
    expect(tickets[0].textContent).toContain('Three interchanges');
    expect(tickets[7].dataset['earned']).toBe('false');
    expect(tickets[7].textContent).toContain('Reach the end of a line.');
  });

  it('shows when the next reminder goes until its time is changed', async () => {
    await open();
    expect(text()).toContain('Next email: Fri, Dec 11, 19:30');

    const time = el().querySelector<HTMLInputElement>('input[type=time]')!;
    time.value = '07:00';
    time.dispatchEvent(new Event('change'));
    await settle();
    const patch = backend.expectOne({ method: 'PATCH', url: '/api/learner/me/settings' });
    expect(patch.request.body).toEqual({ reminderTime: '07:00' });
    patch.flush({ ...PROFILE_FIXTURE.settings, reminderTime: '07:00' });
    await settle();
    expect(text()).not.toContain('Next email');
  });

  it('saves a setting as soon as it changes', async () => {
    await open();

    button('Intense 80 XP').click();
    await settle();

    const patch = backend.expectOne({ method: 'PATCH', url: '/api/learner/me/settings' });
    expect(patch.request.body).toEqual({ dailyGoalXp: 80 });
    patch.flush({ ...PROFILE_FIXTURE.settings, dailyGoalXp: 80 });
    await settle();
    expect(button('Intense 80 XP').getAttribute('aria-pressed')).toBe('true');
  });

  it('summarizes the sign-in methods', async () => {
    await open();
    expect(el().querySelector('[data-methods]')!.textContent).toContain('Password · 1 passkey');
  });

  it('says which part is missing and still shows the rest', async () => {
    await open({ ...PROFILE_FIXTURE, tickets: null, missing: ['achievements'] });

    expect(el().querySelector('app-tickets-card')).toBeNull();
    expect(el().querySelector('app-missing-part')).not.toBeNull();
    expect(text()).toContain('Long Vu Thanh');
  });

  it('deletes the account after the word is typed and the user confirms it is them', async () => {
    await open();
    button('Delete account…').click();
    await settle();

    const dialog = el().querySelector('app-delete-account-dialog dialog') as HTMLDialogElement;
    const confirm = [...dialog.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Delete account',
    )!;
    expect(confirm.disabled).toBe(true);

    const input = dialog.querySelector('input[name="confirm"]') as HTMLInputElement;
    input.value = DELETE_WORD;
    input.dispatchEvent(new Event('input'));
    await settle();
    confirm.click();
    await settle();

    // An old sign-in: identity wants the user to confirm it's them first.
    backend
      .expectOne({ method: 'DELETE', url: '/api/auth/account' })
      .flush({ code: 'reauth-required' }, { status: 403, statusText: 'Forbidden' });
    await settle();
    expect(dialog.textContent).toContain('Confirm it’s you');

    const auth = TestBed.inject(AuthService);
    auth.login = vi.fn().mockResolvedValue(PROFILE_FIXTURE);
    const password = dialog.querySelector('#reauth-password') as HTMLInputElement;
    password.value = 'my password';
    password.dispatchEvent(new Event('input'));
    await settle();
    dialog.querySelector('app-reauth-form form')!.dispatchEvent(new Event('submit'));
    await settle();
    expect(auth.login).toHaveBeenCalledWith('long@example.com', 'my password', true);

    backend
      .expectOne({ method: 'DELETE', url: '/api/auth/account' })
      .flush(null, { status: 204, statusText: 'No Content' });
    await settle();
    await settle();

    expect(TestBed.inject(Router).url).toBe('/auth');
    expect(auth.status()).toBe('signed-out');
  });
});
