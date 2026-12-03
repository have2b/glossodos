import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { provideFakeAuth } from '../auth/testing';
import { ApiError } from './api-error';
import { apiInterceptor } from './api.interceptor';

describe('apiInterceptor', () => {
  let http: HttpClient;
  let backend: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        // A 401 navigates to /auth; give it somewhere to land.
        provideRouter([{ path: 'auth', children: [] }]),
        provideFakeAuth(),
        provideHttpClient(withInterceptors([apiInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  /** Sends a GET, answers it with `flush`, and returns what the caller got (value or error). */
  async function call(
    url: string,
    flush: (req: ReturnType<HttpTestingController['expectOne']>) => void,
  ) {
    const result = firstValueFrom(http.get(url)).catch((e: unknown) => e);
    flush(backend.expectOne(url));
    return result;
  }

  it('asks the API for text in the build language', async () => {
    await call('/api/home', (req) => {
      expect(req.request.headers.get('Accept-Language')).toBe('en');
      req.flush({});
    });
    await call('/assets/x.json', (req) => {
      expect(req.request.headers.has('Accept-Language')).toBe(false);
      req.flush({});
    });
  });

  it('sends credentials to the API only', async () => {
    await call('/api/home', (req) => {
      expect(req.request.withCredentials).toBe(true);
      req.flush({});
    });
    await call('/api-docs', (req) => {
      expect(req.request.withCredentials).toBe(false);
      req.flush({});
    });
  });

  it('maps problem details to an ApiError', async () => {
    const error = await call('/api/auth/register', (req) =>
      req.flush(
        {
          title: 'Validation failed',
          detail: 'Email is already used.',
          code: 'email-taken',
          errors: { email: ['Already used.'] },
        },
        { status: 409, statusText: 'Conflict' },
      ),
    );

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      kind: 'conflict',
      status: 409,
      message: 'Email is already used.',
      code: 'email-taken',
      fieldErrors: { email: ['Already used.'] },
    });
  });

  it.each([
    [401, 'unauthorized'],
    [403, 'forbidden'],
    [404, 'not-found'],
    [400, 'validation'],
    [422, 'validation'],
    [503, 'server'],
    [418, 'unknown'],
  ])('maps status %d to %s', async (status, kind) => {
    const error = await call('/api/x', (req) => req.flush(null, { status, statusText: 'x' }));

    expect(error).toMatchObject({ kind, status });
    expect((error as ApiError).message).not.toBe('');
  });

  it('reads Retry-After on 429', async () => {
    const error = await call('/api/auth/login', (req) =>
      req.flush(null, { status: 429, statusText: 'Too Many', headers: { 'Retry-After': '120' } }),
    );

    expect(error).toMatchObject({ kind: 'rate-limited', retryAfter: 120 });
  });

  it('reports a network failure with a readable message', async () => {
    const error = await call('/api/home', (req) => req.error(new ProgressEvent('error')));

    expect(error).toMatchObject({ kind: 'network', status: 0 });
    expect((error as ApiError).message).toContain('connection');
  });

  it('leaves errors from other hosts alone', async () => {
    const error = await call('https://example.com/x', (req) =>
      req.flush(null, { status: 500, statusText: 'x' }),
    );

    expect(error).not.toBeInstanceOf(ApiError);
  });

  it('adds the CSRF header to state-changing API requests only', async () => {
    const post = firstValueFrom(http.post('/api/auth/logout', {}));
    const postReq = backend.expectOne('/api/auth/logout');
    expect(postReq.request.headers.get('X-Glossodos-CSRF')).toBe('1');
    postReq.flush(null);
    await post;

    await call('/api/home', (req) => {
      expect(req.request.headers.has('X-Glossodos-CSRF')).toBe(false);
      req.flush({});
    });
  });

  it('on 401 from a service, ends the session and goes to sign-in with a return URL', async () => {
    const router = TestBed.inject(Router);
    vi.spyOn(router, 'url', 'get').mockReturnValue('/lines/a1');
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    await call('/api/learner/me', (req) => req.flush(null, { status: 401, statusText: 'x' }));

    expect(TestBed.inject(AuthService).status()).toBe('signed-out');
    expect(navigate).toHaveBeenCalledWith(['/auth'], { queryParams: { returnUrl: '/lines/a1' } });
  });

  it('leaves 401 from /api/auth alone (it means "not signed in", not "session ended")', async () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate');

    await call('/api/auth/me', (req) => req.flush(null, { status: 401, statusText: 'x' }));

    expect(TestBed.inject(AuthService).status()).toBe('signed-in');
    expect(navigate).not.toHaveBeenCalled();
  });
});
