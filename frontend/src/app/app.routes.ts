import { Routes } from '@angular/router';
import { authGuard, guestGuard } from './core/auth/auth.guards';
import { onboardedGuard } from './core/onboarding/onboarding.guard';

// Titles show in the browser tab and the top bar (see PageTitleStrategy).
const titles = {
  auth: $localize`:@@route.title.auth:Sign in`,
  forgot: $localize`:@@route.title.forgot:Forgot password`,
  reset: $localize`:@@route.title.reset:New password`,
  home: $localize`:@@route.title.home:Home`,
  lines: $localize`:@@route.title.lines:Lines`,
  review: $localize`:@@route.title.review:Review`,
  practice: $localize`:@@route.title.practice:Practice`,
  progress: $localize`:@@route.title.progress:Progress`,
  profile: $localize`:@@route.title.profile:Profile`,
  welcome: $localize`:@@route.title.welcome:Welcome aboard`,
};

const linesPage = () => import('./features/lines/lines-page').then((m) => m.LinesPage);
const practicePage = () => import('./features/practice/practice-page').then((m) => m.PracticePage);

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'home' },
  {
    path: 'auth',
    title: titles.auth,
    canActivate: [guestGuard],
    loadComponent: () =>
      import('./features/authentication/authentication').then((m) => m.Authentication),
  },
  {
    path: 'auth/forgot',
    title: titles.forgot,
    loadComponent: () =>
      import('./features/authentication/forgot-password/forgot-password').then(
        (m) => m.ForgotPassword,
      ),
  },
  {
    path: 'auth/reset',
    title: titles.reset,
    loadComponent: () =>
      import('./features/authentication/reset-password/reset-password').then(
        (m) => m.ResetPassword,
      ),
  },
  // The first-run flow, full screen like sign-in: language, line, goal and where to start.
  {
    path: 'welcome',
    title: titles.welcome,
    canMatch: [authGuard],
    loadComponent: () => import('./features/welcome/welcome-page').then((m) => m.WelcomePage),
  },
  {
    path: '',
    canMatch: [authGuard],
    canActivate: [onboardedGuard],
    loadComponent: () => import('./layout/app-shell/app-shell').then((m) => m.AppShell),
    children: [
      {
        path: 'home',
        title: titles.home,
        loadComponent: () => import('./features/home/home-page').then((m) => m.HomePage),
      },
      // Without an id, the page opens the learner's last active course.
      { path: 'lines', title: titles.lines, loadComponent: linesPage },
      { path: 'lines/:courseId', title: titles.lines, loadComponent: linesPage },
      {
        path: 'review',
        title: titles.review,
        loadComponent: () => import('./features/review/review-page').then((m) => m.ReviewPage),
      },
      // Without an id (the Practice tab), the page starts the learner's next station.
      { path: 'practice', title: titles.practice, loadComponent: practicePage },
      { path: 'practice/:stationId', title: titles.practice, loadComponent: practicePage },
      {
        path: 'progress',
        title: titles.progress,
        loadComponent: () =>
          import('./features/progress/progress-page').then((m) => m.ProgressPage),
      },
      {
        path: 'profile',
        title: titles.profile,
        loadComponent: () => import('./features/profile/profile-page').then((m) => m.ProfilePage),
      },
    ],
  },
  { path: '**', redirectTo: 'home' },
];
