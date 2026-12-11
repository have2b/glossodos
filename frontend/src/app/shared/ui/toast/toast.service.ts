import { Injectable, signal } from '@angular/core';

export type ToastTone = 'info' | 'good' | 'bad';

export interface Toast {
  id: number;
  text: string;
  tone: ToastTone;
}

/** How long a toast stays: errors a little longer, so there is time to read them. */
export const TOAST_MS: Record<ToastTone, number> = { info: 4000, good: 4000, bad: 7000 };

/** At most this many at once; the oldest goes first. */
const MAX_TOASTS = 3;

/**
 * Short messages that come and go on their own: "Saved", "Couldn't save your settings". The app
 * shell draws them (`app-toasts`) in a polite live region, so screen readers announce them too.
 */
@Injectable({ providedIn: 'root' })
export class ToastService {
  private nextId = 1;
  private readonly timers = new Map<number, ReturnType<typeof setTimeout>>();
  private readonly _toasts = signal<Toast[]>([]);
  readonly toasts = this._toasts.asReadonly();

  show(text: string, tone: ToastTone = 'info'): number {
    const toast: Toast = { id: this.nextId++, text, tone };
    this._toasts.update((list) => {
      const kept = [...list, toast];
      for (const dropped of kept.slice(0, Math.max(0, kept.length - MAX_TOASTS)))
        this.clear(dropped.id);
      return kept.slice(-MAX_TOASTS);
    });
    this.timers.set(
      toast.id,
      setTimeout(() => this.dismiss(toast.id), TOAST_MS[tone]),
    );
    return toast.id;
  }

  dismiss(id: number): void {
    this.clear(id);
    this._toasts.update((list) => list.filter((t) => t.id !== id));
  }

  private clear(id: number): void {
    clearTimeout(this.timers.get(id));
    this.timers.delete(id);
  }
}
