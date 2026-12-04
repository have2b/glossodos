import { isPlatformBrowser } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { DOCUMENT, DestroyRef, Injectable, PLATFORM_ID, inject } from '@angular/core';
import { API_BASE_URL } from '../api/api-base-url';

/** Render's free plan puts a service to sleep after 15 idle minutes; ping well before that. */
export const WAKE_INTERVAL_MS = 10 * 60_000;
const TICK_MS = 60_000;

/**
 * Keeps the backend awake while someone is using the app. On start, and every 10 minutes while the
 * tab is visible, it asks the gateway to wake every service (`POST /api/wake`, see
 * Gateway/Wake/Waker.cs). They then wake together while the user is still on the first page, rather
 * than one at a time, each with a long wait, when a page first needs it. Once every tab is hidden or
 * closed, the pings stop and the services sleep again.
 */
@Injectable({ providedIn: 'root' })
export class KeepAwake {
  private readonly http = inject(HttpClient);
  private readonly base = inject(API_BASE_URL);
  private readonly document = inject(DOCUMENT);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly destroyRef = inject(DestroyRef);

  private lastPing = Number.NEGATIVE_INFINITY;
  private started = false;

  start(): void {
    if (!this.isBrowser || this.started) return;
    this.started = true;

    const check = () => this.pingIfDue();
    const timer = setInterval(check, TICK_MS);
    this.document.addEventListener('visibilitychange', check);
    this.destroyRef.onDestroy(() => {
      clearInterval(timer);
      this.document.removeEventListener('visibilitychange', check);
    });
    check();
  }

  private pingIfDue(): void {
    if (this.document.visibilityState !== 'visible') return;
    const now = Date.now();
    if (now - this.lastPing < WAKE_INTERVAL_MS) return;
    this.lastPing = now;
    // Best effort: a failed ping changes nothing for the page.
    this.http.post(`${this.base}/wake`, null).subscribe({ error: () => undefined });
  }
}
