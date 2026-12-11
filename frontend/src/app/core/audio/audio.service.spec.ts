import { PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AudioService } from './audio.service';

describe('AudioService', () => {
  const created: {
    src: string;
    play: ReturnType<typeof vi.fn>;
    pause: ReturnType<typeof vi.fn>;
  }[] = [];
  let fail = false;

  beforeEach(() => {
    created.length = 0;
    fail = false;
    vi.stubGlobal(
      'Audio',
      class {
        preload = '';
        playbackRate = 1;
        currentTime = 0;
        play = vi.fn(() => (fail ? Promise.reject(new Error('blocked')) : Promise.resolve()));
        pause = vi.fn();
        constructor(public src: string) {
          created.push(this);
        }
      },
    );
    vi.stubGlobal('speechSynthesis', { cancel: vi.fn(), speak: vi.fn(), getVoices: () => [] });
    vi.stubGlobal(
      'SpeechSynthesisUtterance',
      class {
        lang = '';
        rate = 1;
        constructor(public text: string) {}
      },
    );
  });

  afterEach(() => vi.unstubAllGlobals());

  const service = (platform = 'browser') => {
    TestBed.configureTestingModule({ providers: [{ provide: PLATFORM_ID, useValue: platform }] });
    return TestBed.inject(AudioService);
  };

  it('plays a clip, loading it once', () => {
    const audio = service();

    audio.say({ url: '/a.mp3', text: 'der Zug', language: 'de' });
    audio.say({ url: '/a.mp3', text: 'der Zug', language: 'de' }, true);

    expect(created).toHaveLength(1);
    expect(created[0].play).toHaveBeenCalledTimes(2);
    expect((created[0] as unknown as HTMLAudioElement).playbackRate).toBe(0.75);
    expect(speechSynthesis.speak).not.toHaveBeenCalled();
  });

  it('speaks the text without a clip, or when the clip fails', async () => {
    const audio = service();

    audio.say({ text: 'der Zug', language: 'de' });
    expect(speechSynthesis.speak).toHaveBeenCalledTimes(1);

    fail = true;
    audio.say({ url: '/b.mp3', text: 'der Bahnhof', language: 'de' });
    await vi.waitFor(() => expect(speechSynthesis.speak).toHaveBeenCalledTimes(2));
    const said = vi.mocked(speechSynthesis.speak).mock.calls[1][0] as SpeechSynthesisUtterance;
    expect(said.text).toBe('der Bahnhof');
    expect(said.lang).toBe('de-DE');
  });

  it('keeps the most recently used 40 clips', () => {
    const audio = service();
    audio.preload(Array.from({ length: 41 }, (_, i) => `/${i}.mp3`));
    audio.preload(['/1.mp3', '/0.mp3']);

    // /0.mp3 was the oldest and dropped, so it loads again; /1.mp3 was still cached.
    expect(created.map((c) => c.src).filter((s) => s === '/0.mp3')).toHaveLength(2);
    expect(created.map((c) => c.src).filter((s) => s === '/1.mp3')).toHaveLength(1);
  });

  it('knows what it can say, and stays silent on the server', () => {
    expect(service().canSay({ url: null, text: 'hallo' })).toBe(true);
    TestBed.resetTestingModule();
    const server = service('server');
    expect(server.canSay({ url: '/a.mp3' })).toBe(false);
    server.say({ url: '/a.mp3', language: 'de' });
    expect(created).toHaveLength(0);
  });
});
