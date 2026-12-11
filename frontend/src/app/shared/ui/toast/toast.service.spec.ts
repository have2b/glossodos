import { TestBed } from '@angular/core/testing';
import { TOAST_MS, ToastService } from './toast.service';

describe('ToastService', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('shows a toast until its time is up', () => {
    const toasts = TestBed.inject(ToastService);
    toasts.show('Saved', 'good');
    expect(toasts.toasts().map((t) => t.text)).toEqual(['Saved']);

    vi.advanceTimersByTime(TOAST_MS.good - 1);
    expect(toasts.toasts()).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(toasts.toasts()).toHaveLength(0);
  });

  it('keeps errors longer, and the newest three at most', () => {
    const toasts = TestBed.inject(ToastService);
    toasts.show('Failed', 'bad');
    for (const text of ['a', 'b', 'c']) toasts.show(text);
    expect(toasts.toasts().map((t) => t.text)).toEqual(['a', 'b', 'c']);
    expect(TOAST_MS.bad).toBeGreaterThan(TOAST_MS.info);
  });

  it('can be dismissed early', () => {
    const toasts = TestBed.inject(ToastService);
    const id = toasts.show('Hello');
    toasts.dismiss(id);
    expect(toasts.toasts()).toHaveLength(0);
  });
});
