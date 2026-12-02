import { Injectable, inject, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterStateSnapshot, TitleStrategy } from '@angular/router';

const APP_NAME = 'Glossodos';

/**
 * Turns each route's `title` into the browser tab title ("Home · Glossodos") and exposes it
 * as `pageTitle` for the top bar, so both always show the same, localized text.
 */
@Injectable({ providedIn: 'root' })
export class PageTitleStrategy extends TitleStrategy {
  private readonly title = inject(Title);

  private readonly _pageTitle = signal('');
  /** The current route's title, or '' when it has none. */
  readonly pageTitle = this._pageTitle.asReadonly();

  override updateTitle(snapshot: RouterStateSnapshot): void {
    const pageTitle = this.buildTitle(snapshot) ?? '';
    this._pageTitle.set(pageTitle);
    this.title.setTitle(pageTitle ? `${pageTitle} · ${APP_NAME}` : APP_NAME);
  }
}
