/**
 * The sound of his room: a ceiling fan that runs softly, and birds, a clock and a street far away that come and go, with
 * quiet in between. Real recordings, cut small by apps/web/room-sound.mjs; where they come from stands in art/CREDITS.md.
 * Loaded only after a press. If they do not come, the room stays silent, and nothing else changes.
 */
import { chance, type HappeningKind, happening, KINDS } from './life.ts';
import { type Sound, soundAt } from './sound.ts';

const FILES = {
  fan: [new URL('../assets/sound/fan.wav', import.meta.url).href],
  birds: [
    new URL('../assets/sound/birds-1.wav', import.meta.url).href,
    new URL('../assets/sound/birds-2.wav', import.meta.url).href,
    new URL('../assets/sound/birds-3.wav', import.meta.url).href,
  ],
  clock: [new URL('../assets/sound/clock.wav', import.meta.url).href],
  street: [new URL('../assets/sound/street.wav', import.meta.url).href],
} satisfies Record<Sound, string[]>;
/** What comes and goes. The fan runs all the time. */
const COMES: readonly (Sound & HappeningKind)[] = ['birds', 'clock', 'street'];

/** The files are 22 dB louder than the room should be. Together they are then as loud as Tanuj chose: -46 dB. */
const ROOM = 10 ** (-22 / 20);
/** 12 decibels less while somebody speaks (design system, Sound). */
const HUSHED = 0.25;
/** Work this far ahead, in seconds, because a browser wakes a busy page late. */
const AHEAD = 1.5;

export class RoomSound {
  private readonly audio: BaseAudioContext;
  private readonly all: GainNode;
  private readonly parts: Record<Sound, GainNode>;
  /** Where on the clock of the page the sound's own clock began, in ms. */
  private readonly began: number;
  private readonly pieces = new Map<Sound, AudioBuffer[]>();
  private timer: ReturnType<typeof setInterval> | undefined;
  private done: number;
  private speaking = false;
  private stopped = false;

  /** Only after a press: a browser plays nothing before. "now" is the clock that the picture uses too. */
  constructor(audio: BaseAudioContext, now: number, warmth: number) {
    this.audio = audio;
    this.began = now - audio.currentTime * 1000;
    this.done = audio.currentTime;
    this.all = this.gain(0, audio.destination);
    this.all.gain.setTargetAtTime(ROOM, audio.currentTime, 0.6);
    const levels = soundAt(warmth);
    this.parts = {
      fan: this.gain(levels.fan, this.all),
      birds: this.gain(levels.birds, this.all),
      clock: this.gain(levels.clock, this.all),
      street: this.gain(levels.street, this.all),
    };
    for (const name of Object.keys(FILES) as Sound[]) void this.load(name);
    this.timer = setInterval(() => this.ahead(), 400);
  }

  /** The room follows his trust over the same time as the light. */
  follow(warmth: number) {
    const levels = soundAt(warmth);
    for (const name of Object.keys(this.parts) as Sound[])
      this.parts[name].gain.setTargetAtTime(levels[name], this.audio.currentTime, 0.5);
  }

  /** While somebody speaks the room is quieter, and nothing new begins in it. */
  hush(speaking: boolean) {
    this.speaking = speaking;
    this.all.gain.setTargetAtTime(ROOM * (speaking ? HUSHED : 1), this.audio.currentTime, speaking ? 0.06 : 0.5);
  }

  stop() {
    this.stopped = true;
    clearInterval(this.timer);
    this.all.gain.cancelScheduledValues(this.audio.currentTime);
    this.all.gain.setTargetAtTime(0, this.audio.currentTime, 0.1);
  }

  private gain(value: number, to: AudioNode) {
    const node = this.audio.createGain();
    node.gain.value = value;
    node.connect(to);
    return node;
  }

  private async load(name: Sound) {
    try {
      const pieces = await Promise.all(
        FILES[name].map(async (url) => {
          const answer = await fetch(url);
          if (!answer.ok) throw new Error(`${answer.status}`);
          return this.audio.decodeAudioData(await answer.arrayBuffer());
        }),
      );
      if (this.stopped) return;
      this.pieces.set(name, pieces);
      const [fan] = pieces;
      if (name === 'fan' && fan) this.play('fan', fan, this.audio.currentTime, true);
    } catch {
      // A room without this sound is still a room. The switch can be pressed again.
    }
  }

  private play(name: Sound, piece: AudioBuffer, at: number, loop = false) {
    const node = this.audio.createBufferSource();
    node.buffer = piece;
    node.loop = loop;
    node.connect(this.parts[name]);
    node.start(at);
  }

  /** Prepares what begins within the next moments. */
  private ahead() {
    const until = this.audio.currentTime + AHEAD;
    const from = this.done;
    if (until <= from) return;
    this.done = until;
    if (this.speaking) return;
    const page = (t: number) => t * 1000 + this.began;
    for (const name of COMES) {
      const { stretch, id } = KINDS[name];
      for (let n = Math.floor(page(from) / stretch); n * stretch < page(until); n++) {
        const h = happening(name, n);
        const pieces = this.pieces.get(name);
        const piece = pieces?.[Math.floor(chance(n, id + 40) * pieces.length)];
        if (h && piece && h.at >= page(from) && h.at < page(until)) this.play(name, piece, (h.at - this.began) / 1000);
      }
    }
  }
}
