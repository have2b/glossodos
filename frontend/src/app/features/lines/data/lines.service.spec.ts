import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { ApiError } from '../../../core/api/api-error';
import { HOME_FIXTURE } from '../../home/data/home.fixtures';
import { LinesService } from './lines.service';

describe('LinesService (fixtures)', () => {
  let service: LinesService;

  beforeEach(() => (service = TestBed.inject(LinesService)));

  it('opens the most recent course without an id', async () => {
    const map = await firstValueFrom(service.line());

    expect(map.course.name).toBe('Deutsch');
    expect(map.zones.map((z) => z.title)).toEqual(['Erste Schritte', 'Unterwegs', 'Zu Hause']);
  });

  it('marks stations before the current one done and after it locked', async () => {
    const stations = (await firstValueFrom(service.line('de-a1'))).zones.flatMap((z) => z.stations);
    const now = stations.findIndex((s) => s.state === 'now');

    expect(stations[now].name).toBe('Am Bahnhof');
    expect(stations.filter((s) => s.state === 'now').length).toBe(1);
    expect(stations.slice(0, now).every((s) => s.state === 'done')).toBe(true);
    expect(stations.slice(now + 1).every((s) => s.state === 'locked')).toBe(true);
  });

  it('gives stations readable ids that the Home fixture uses too', async () => {
    const ids = (await firstValueFrom(service.line('de-a1'))).zones.flatMap((z) =>
      z.stations.map((s) => s.id),
    );

    expect(ids).toContain('de-a1-ich-heisse');
    expect(ids).toContain('de-a1-im-cafe');
    for (const stop of HOME_FIXTURE.nextStation!.track) expect(ids).toContain(stop.id);
  });

  it('returns station details: words for lessons, questions for exams', async () => {
    const lesson = await firstValueFrom(service.station('de-a1-am-bahnhof'));
    const exam = await firstValueFrom(service.station('de-a1-pruefung-2'));

    expect(lesson.words.length).toBe(6);
    expect(lesson.questions).toBeNull();
    expect(exam).toMatchObject({ questions: 20, xp: 50, words: [] });
  });

  it('fails with not-found for unknown ids', async () => {
    await expect(firstValueFrom(service.line('xx'))).rejects.toMatchObject({ kind: 'not-found' });
    await expect(firstValueFrom(service.station('xx'))).rejects.toBeInstanceOf(ApiError);
  });
});
