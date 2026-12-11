import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { browserTimeZone } from '../../../core/time/time-zone';
import { HOME_FIXTURE } from './home.fixtures';
import { HomeService } from './home.service';

describe('HomeService', () => {
  it('reads the Home aggregate with the browser time zone', () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const backend = TestBed.inject(HttpTestingController);
    let greeting: string | undefined;

    TestBed.inject(HomeService)
      .home()
      .subscribe((h) => (greeting = h.greeting.salutation));
    const request = backend.expectOne((r) => r.url === '/api/home');
    request.flush(HOME_FIXTURE);

    expect(request.request.params.get('timezone')).toBe(browserTimeZone());
    expect(greeting).toBe('Guten Morgen');
    backend.verify();
  });
});
