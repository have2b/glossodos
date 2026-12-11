import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { provideFakeAuth } from '../../core/auth/testing';
import { ShellDataService } from '../../layout/app-shell/shell-data.service';
import { LinesService } from '../lines/data/lines.service';
import { CATALOG_COURSES_FIXTURE } from '../lines/data/lines.fixtures';
import { REVIEW_QUEUE_FIXTURE, REVIEW_SUMMARY_FIXTURE } from './data/review.fixtures';
import { ReviewService } from './data/review.service';
import { ReviewPage } from './review-page';

describe('ReviewPage', () => {
  const ratings: [string, number][] = [];

  async function render() {
    ratings.length = 0;
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideFakeAuth(),
        {
          provide: ReviewService,
          useValue: {
            queue: () => of(REVIEW_QUEUE_FIXTURE.slice(0, 2)),
            summary: () => of(REVIEW_SUMMARY_FIXTURE),
            rate: (id: string, rating: number) => {
              ratings.push([id, rating]);
              return of({ id, state: 'review', due: '2026-12-12T00:00:00Z', scheduledDays: 1 });
            },
          },
        },
        { provide: LinesService, useValue: { courses: () => of(CATALOG_COURSES_FIXTURE) } },
        { provide: ShellDataService, useValue: { refreshAfterEvents: () => undefined } },
      ],
    });
    const fixture = TestBed.createComponent(ReviewPage);
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  function key(k: string) {
    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }),
    );
  }

  it('shows the course, the position and a face-down card', async () => {
    const fixture = await render();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('Deutsch A1');
    expect(el.textContent).toContain('1 / 2');
    expect(el.querySelector('[role="button"]')?.getAttribute('aria-pressed')).toBe('false');
    const buttons = el.querySelectorAll<HTMLButtonElement>('app-rating-bar button');
    expect(buttons).toHaveLength(4);
    expect([...buttons].every((b) => b.disabled)).toBe(true);
  });

  it('turns with Space and rates with the number keys', async () => {
    const fixture = await render();
    key('2');
    expect(ratings).toEqual([]);

    key(' ');
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('[role="button"]')?.getAttribute('aria-pressed')).toBe('true');

    key('3');
    fixture.detectChanges();
    expect(ratings).toEqual([['card-bahnhof', 3]]);
    expect(el.textContent).toContain('2 / 2');
  });

  it('shows the interval each rating schedules', async () => {
    const fixture = await render();
    const labels = [...fixture.nativeElement.querySelectorAll('app-rating-bar .meta')].map(
      (e: Element) => e.textContent?.trim(),
    );
    expect(labels).toEqual(['< 1 min', '6 min', '1 day', '4 days']);
  });

  it('ends on the all-caught-up moment', async () => {
    const fixture = await render();
    for (let i = 0; i < 2; i++) {
      key(' ');
      key('4');
    }
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('All caught up');
  });
});
