import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { PROFILE_FIXTURE } from './profile.fixtures';
import { ProfileService } from './profile.service';

describe('ProfileService', () => {
  let service: ProfileService;
  let backend: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(ProfileService);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  it('reads the profile with the browser time zone', async () => {
    const profile = firstValueFrom(service.profile());
    const request = backend.expectOne((r) => r.url === '/api/profile');
    expect(request.request.params.get('timezone')).toBeTruthy();
    request.flush(PROFILE_FIXTURE);
    expect(await profile).toEqual(PROFILE_FIXTURE);
  });

  it('changes sign-in methods and deletes the account through the auth routes', async () => {
    const calls = [
      service.renamePasskey('a/b', 'Phone'),
      service.removePasskey('abc'),
      service.setPassword('new one', 'old one'),
      service.removePassword(),
      service.deleteAccount(),
      service.ticketsSeen(['first-station']),
    ];
    const expected: [string, string, unknown][] = [
      ['PATCH', '/api/auth/methods/passkeys/a%2Fb', { name: 'Phone' }],
      ['DELETE', '/api/auth/methods/passkeys/abc', null],
      ['PUT', '/api/auth/methods/password', { currentPassword: 'old one', newPassword: 'new one' }],
      ['DELETE', '/api/auth/methods/password', null],
      ['DELETE', '/api/auth/account', null],
      ['POST', '/api/achievements/me/tickets/seen', { codes: ['first-station'] }],
    ];
    for (const [method, url, body] of expected) {
      const request = backend.expectOne({ method, url });
      expect(request.request.body).toEqual(body);
      request.flush(null, { status: 204, statusText: 'No Content' });
    }
    await Promise.all(calls);
  });
});
