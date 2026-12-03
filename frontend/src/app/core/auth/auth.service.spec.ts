import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { ApiError } from '../api/api-error';
import { apiInterceptor } from '../api/api.interceptor';
import { AuthService } from './auth.service';
import { TEST_USER } from './testing';

describe('AuthService', () => {
  let auth: AuthService;
  let backend: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([apiInterceptor])),
        provideHttpClientTesting(),
        { provide: LOCALE_ID, useValue: 'vi' },
      ],
    });
    auth = TestBed.inject(AuthService);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  it('starts unknown, then signed in when /me answers', async () => {
    expect(auth.status()).toBe('unknown');

    const known = auth.whenKnown();
    backend.expectOne('/api/auth/me').flush(TEST_USER);

    expect(await known).toBe('signed-in');
    expect(auth.user()).toEqual(TEST_USER);
  });

  it('is signed out when /me answers 401, and asks only once', async () => {
    const first = auth.whenKnown();
    const second = auth.whenKnown();
    backend.expectOne('/api/auth/me').flush(null, { status: 401, statusText: 'Unauthorized' });

    expect(await first).toBe('signed-out');
    expect(await second).toBe('signed-out');
    expect(auth.user()).toBeNull();
  });

  it('signs in with the CSRF header and keeps the user', async () => {
    const done = auth.login('long@example.com', 'secret12', false);
    const req = backend.expectOne('/api/auth/login');

    expect(req.request.method).toBe('POST');
    expect(req.request.headers.get('X-Glossodos-CSRF')).toBe('1');
    expect(req.request.body).toEqual({
      email: 'long@example.com',
      password: 'secret12',
      remember: false,
    });
    req.flush(TEST_USER);

    await done;
    expect(auth.status()).toBe('signed-in');
  });

  it('registers in the language the page is shown in', async () => {
    const done = auth.register({ name: 'Linh', email: 'l@example.com', password: 'secret12' });
    const req = backend.expectOne('/api/auth/register');

    expect(req.request.body).toMatchObject({
      displayName: 'Linh',
      uiLanguage: 'vi',
      nativeLanguage: 'vi',
    });
    req.flush(TEST_USER, { status: 201, statusText: 'Created' });
    await done;
  });

  it('passes server errors on as ApiError with their code', async () => {
    const done = auth.login('x@example.com', 'wrong pass', true).catch((e: unknown) => e);
    backend
      .expectOne('/api/auth/login')
      .flush(
        { code: 'invalid-credentials', status: 400 },
        { status: 400, statusText: 'Bad Request' },
      );

    const error = await done;
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ code: 'invalid-credentials' });
    expect(auth.status()).toBe('unknown');
  });

  it('signs out, forgets the user and goes to /auth, even if the call fails', async () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const done = auth.logout().catch(() => undefined);
    backend.expectOne('/api/auth/logout').flush(null, { status: 503, statusText: 'Unavailable' });

    await done;
    expect(auth.status()).toBe('signed-out');
    expect(navigate).toHaveBeenCalledWith('/auth');
  });
});
