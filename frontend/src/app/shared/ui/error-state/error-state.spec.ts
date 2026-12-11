import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ApiError } from '../../../core/api/api-error';
import { ErrorState } from './error-state';

@Component({
  imports: [ErrorState],
  template: `
    <app-error-state
      message="Home couldn't be loaded."
      [error]="error()"
      (retry)="retries = retries + 1"
    >
      <a href="/lines">See your lines</a>
    </app-error-state>
  `,
})
class Host {
  readonly error = signal<unknown>(null);
  retries = 0;
}

describe('ErrorState', () => {
  afterEach(() => vi.useRealTimers());

  function render(error: unknown) {
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.error.set(error);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    const button = () => el.querySelector('button')!;
    return { fixture, el, button };
  }

  it('says what failed, offers a retry and the extra actions', () => {
    const { fixture, el, button } = render(new Error('boom'));

    expect(el.querySelector('[role=alert]')?.textContent).toContain("Home couldn't be loaded.");
    expect(el.querySelector('a')?.textContent).toBe('See your lines');
    expect(el.querySelectorAll('p')).toHaveLength(1);
    button().click();
    expect(fixture.componentInstance.retries).toBe(1);
  });

  it('explains network and server failures', () => {
    expect(render(new ApiError('network', 0, 'x')).el.textContent).toContain('offline');
    expect(render(new ApiError('server', 503, 'x')).el.textContent).toContain('on our side');
    expect(render(new ApiError('not-found', 404, 'x')).el.querySelectorAll('p')).toHaveLength(1);
  });

  it('waits out Retry-After before allowing a retry', () => {
    vi.useFakeTimers();
    const { fixture, button } = render(new ApiError('rate-limited', 429, 'x', null, {}, 2));

    expect(button().disabled).toBe(true);
    expect(button().textContent).toContain('Try again in 2 s');

    vi.advanceTimersByTime(1000);
    fixture.detectChanges();
    expect(button().textContent).toContain('Try again in 1 s');

    vi.advanceTimersByTime(1000);
    fixture.detectChanges();
    expect(button().disabled).toBe(false);
    expect(button().textContent?.trim()).toBe('Try again');
  });
});
