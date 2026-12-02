import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { PracticeService } from './practice.service';

describe('PracticeService (fixtures)', () => {
  let service: PracticeService;

  beforeEach(() => (service = TestBed.inject(PracticeService)));

  it('sends questions without their answers', async () => {
    const session = await firstValueFrom(service.start('de-a1-am-bahnhof'));

    expect(session.questions.length).toBe(5);
    expect(JSON.stringify(session)).not.toMatch(/"(answer|note)"/);
  });

  it('checks choice and build answers, then counts them in the result', async () => {
    const { id } = await firstValueFrom(service.start());

    const right = await firstValueFrom(service.answer(id, 0, { choice: 0 }));
    const wrong = await firstValueFrom(service.answer(id, 1, { choice: 2 }));
    // tokens: fährt der Wann ab Zug ? → Wann fährt der Zug ab ?
    const built = await firstValueFrom(service.answer(id, 2, { tokens: [2, 0, 1, 4, 3, 5] }));
    await firstValueFrom(service.skip(id, 3));

    expect(right).toEqual({
      correct: true,
      correctAnswer: 'die Fahrkarte',
      note: 'die Fahrkarte · Fahr (ride) + Karte (card)',
    });
    expect(wrong).toMatchObject({ correct: false, correctAnswer: 'möchte' });
    expect(built).toMatchObject({ correct: true, correctAnswer: 'Wann fährt der Zug ab?' });

    const result = await firstValueFrom(service.finish(id));
    expect(result).toMatchObject({
      correct: 2,
      total: 5,
      xp: 20,
      nextStationId: 'de-a1-einkaufen',
    });
  });

  it('starts each session from zero', async () => {
    const first = await firstValueFrom(service.start());
    await firstValueFrom(service.answer(first.id, 0, { choice: 0 }));
    const second = await firstValueFrom(service.start());

    expect((await firstValueFrom(service.finish(second.id))).correct).toBe(0);
  });

  it('rejects an answer that does not fit the question', async () => {
    const { id } = await firstValueFrom(service.start());

    await expect(firstValueFrom(service.answer(id, 2, { choice: 0 }))).rejects.toMatchObject({
      kind: 'validation',
    });
    await expect(firstValueFrom(service.answer(id, 99, { choice: 0 }))).rejects.toMatchObject({
      kind: 'not-found',
    });
  });
});
