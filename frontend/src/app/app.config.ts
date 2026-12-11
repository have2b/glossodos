import { provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideClientHydration } from '@angular/platform-browser';
import { TitleStrategy, provideRouter } from '@angular/router';
import { routes } from './app.routes';
import { apiInterceptor } from './core/api/api.interceptor';
import { wakingInterceptor } from './core/wake/waking';
import { AuthService } from './core/auth/auth.service';
import { withPageTransitions } from './core/motion/view-transitions';
import { PageTitleStrategy } from './core/title/page-title.strategy';
import { KeepAwake } from './core/wake/keep-awake.service';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withPageTransitions()),
    { provide: TitleStrategy, useExisting: PageTitleStrategy },
    provideClientHydration(),
    provideHttpClient(withInterceptors([apiInterceptor, wakingInterceptor])),
    // Ask who is signed in as soon as the app starts (browser only), without holding up the first
    // render; the guards wait for the answer.
    provideAppInitializer(() => {
      void inject(AuthService).load();
    }),
    // Wake the whole backend while the first page loads (Render's free plan sleeps it).
    provideAppInitializer(() => inject(KeepAwake).start()),
  ],
};
