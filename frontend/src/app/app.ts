import { Component, DOCUMENT, LOCALE_ID, afterNextRender, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { rememberLanguage } from './core/i18n/language-cookie';
import { WakingBanner } from './core/wake/waking-banner';
import { Toasts } from './shared/ui/toast/toasts';

@Component({
  imports: [RouterOutlet, Toasts, WakingBanner],
  selector: 'app-root',
  host: { class: 'block h-full' },
  templateUrl: './app.html',
})
export class App {
  constructor() {
    const document = inject(DOCUMENT);
    const language = inject(LOCALE_ID).split('-')[0];
    // Each language is its own build, so the build in use is the language to come back to.
    afterNextRender(() => rememberLanguage(document, language));
  }
}
