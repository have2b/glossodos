import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { apiInterceptor } from '../../../core/api/api.interceptor';
import { provideFakeAuth } from '../../../core/auth/testing';
import { CATALOG_COURSES_FIXTURE, ENROLLMENTS_FIXTURE } from '../data/lines.fixtures';
import { EnrollDialog } from './enroll-dialog';

@Component({
  imports: [EnrollDialog],
  template: `
    <button id="opener" type="button" (click)="dialog().open()">New line</button>
    <app-enroll-dialog [enrolled]="enrolled()" (enrolled)="picked.push($event)" />
  `,
})
class Host {
  readonly dialog = viewChild.required(EnrollDialog);
  readonly enrolled = signal<string[]>(['de-a1']);
  readonly picked: string[] = [];
}

describe('EnrollDialog', () => {
  let backend: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'auth', children: [] }]),
        provideFakeAuth(),
        provideHttpClient(withInterceptors([apiInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  async function open() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const opener = el.querySelector('#opener') as HTMLButtonElement;
    opener.focus();
    opener.click();
    fixture.detectChanges();
    backend.expectOne('/api/catalog/courses').flush(CATALOG_COURSES_FIXTURE);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const dialog = el.querySelector('dialog')!;
    return { fixture, el, opener, dialog };
  }

  it('lists only the courses the learner does not follow', async () => {
    const { dialog } = await open();

    expect(dialog.open).toBe(true);
    const courses = Array.from(dialog.querySelectorAll('li button'));
    expect(courses.map((b) => b.querySelector('b')?.textContent?.trim())).toEqual(['English B1']);
    expect(courses[0].textContent).toContain('8 stations · 2 zones');
  });

  it('says so when every line is followed already', async () => {
    const { fixture, dialog } = await open();
    fixture.componentInstance.enrolled.set(['de-a1', 'en-b1']);
    fixture.detectChanges();

    expect(dialog.querySelector('li')).toBeNull();
    expect(dialog.textContent).toContain('You already follow every line there is.');
  });

  it('enrolls, closes and reports the course', async () => {
    const { fixture, dialog } = await open();

    (dialog.querySelector('li button') as HTMLButtonElement).click();
    const req = backend.expectOne('/api/learner/me/enrollments');
    expect(req.request.body).toEqual({ courseId: 'en-b1' });
    req.flush(ENROLLMENTS_FIXTURE[1], { status: 201, statusText: 'Created' });
    await fixture.whenStable();

    expect(dialog.open).toBe(false);
    expect(fixture.componentInstance.picked).toEqual(['en-b1']);
  });

  it('stays open with a message when enrolling fails', async () => {
    const { fixture, dialog } = await open();

    (dialog.querySelector('li button') as HTMLButtonElement).click();
    backend
      .expectOne('/api/learner/me/enrollments')
      .flush(null, { status: 500, statusText: 'Server Error' });
    await fixture.whenStable();
    fixture.detectChanges();

    expect(dialog.open).toBe(true);
    expect(dialog.querySelector('[role="alert"]')?.textContent).toContain("That didn't work");
    expect(fixture.componentInstance.picked).toEqual([]);
  });

  it('returns focus to the opener when cancelled', async () => {
    const { dialog, opener } = await open();

    (Array.from(dialog.querySelectorAll('button')).at(-1) as HTMLButtonElement).click();
    dialog.dispatchEvent(new Event('close'));

    expect(dialog.open).toBe(false);
    expect(document.activeElement).toBe(opener);
  });
});
