import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideFakeAuth } from '../../core/auth/testing';
import { SHELL_FIXTURE } from './shell-data.fixtures';
import { ShellDataService } from './shell-data.service';
import { TICKET_TOAST_MS, TicketToast } from './ticket-toast';

describe('TicketToast', () => {
  let backend: HttpTestingController;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideFakeAuth(),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    vi.useRealTimers();
    backend.verify();
  });

  function withNewTickets(codes: string[]) {
    TestBed.inject(ShellDataService).refresh();
    backend
      .expectOne((r) => r.url === '/api/shell')
      .flush({
        ...SHELL_FIXTURE,
        newTickets: codes.map((code) => ({ code, icon: 'flag' })),
      });
  }

  it('shows each new ticket once, marks them seen, then the next one', () => {
    const fixture = TestBed.createComponent(TicketToast);
    const el = fixture.nativeElement as HTMLElement;

    withNewTickets(['first-station', 'perfect-run']);
    fixture.detectChanges();

    const seen = backend.expectOne({ method: 'POST', url: '/api/achievements/me/tickets/seen' });
    expect(seen.request.body).toEqual({ codes: ['first-station', 'perfect-run'] });
    seen.flush(null);
    expect(el.textContent).toContain('New ticket!');
    expect(el.textContent).toContain('First station');

    // A refresh before "seen" arrived lists them again: they don't show twice.
    withNewTickets(['first-station', 'perfect-run']);
    fixture.detectChanges();
    backend.expectNone('/api/achievements/me/tickets/seen');

    vi.advanceTimersByTime(TICKET_TOAST_MS);
    fixture.detectChanges();
    expect(el.textContent).toContain('Perfect run');

    vi.advanceTimersByTime(TICKET_TOAST_MS);
    fixture.detectChanges();
    expect(el.querySelector('[data-ticket-toast]')).toBeNull();
  });
});
