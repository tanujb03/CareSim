/**
 * The sound of his room, made while it plays: nothing is downloaded, nothing belongs to anybody else, and nothing comes
 * back in a loop. The radio is silent until a person has listened to one and likes it: S3-05.
 */
import { chance, type HappeningKind, happening, KINDS } from './life.ts';
import { type Sound, soundAt } from './sound.ts';

/** 12 decibels less while somebody speaks (design system, Sound). */
const HUSHED = 0.25;
/** How loud each part is at its fullest. The room stays behind the words. */
type Heard = Exclude<Sound, 'radio'>;
const LOUD: Record<Heard, number> = { clock: 0.05, traffic: 0.1, birds: 0.035, fan: 0.09 };
const LOUDNESS = 2.4;
/** Work this far ahead, in seconds, because a browser wakes a busy page late. */
const AHEAD = 1.5;

export class RoomSound {
  private readonly audio: BaseAudioContext;
  private readonly all: GainNode;
  private readonly parts: Record<Heard, GainNode>;
  private readonly noise: AudioBuffer;
  private readonly timer: ReturnType<typeof setInterval>;
  /** Where on the clock of the page the sound's own clock began, in ms. */
  private readonly began: number;
  private done: number;
  private speaking = false;

  /** Only after a press: a browser plays nothing before. "now" is the clock that the picture uses too. */
  constructor(audio: BaseAudioContext, now: number, warmth: number) {
    this.audio = audio;
    this.began = now - audio.currentTime * 1000;
    this.done = audio.currentTime;
    this.all = this.gain(0, audio.destination);
    this.all.gain.setTargetAtTime(LOUDNESS, audio.currentTime, 0.6);
    const levels = soundAt(warmth);
    const part = (name: Heard) => this.gain(levels[name] * LOUD[name], this.all);
    this.parts = {
      clock: part('clock'),
      traffic: part('traffic'),
      birds: part('birds'),
      fan: part('fan'),
    };
    this.noise = audio.createBuffer(1, audio.sampleRate * 7, audio.sampleRate);
    const samples = this.noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    this.steady();
    this.ahead();
    this.timer = setInterval(() => this.ahead(), 400);
  }

  /** The room follows his trust over the same time as the light. */
  follow(warmth: number) {
    const levels = soundAt(warmth);
    for (const name of Object.keys(this.parts) as Heard[])
      this.parts[name].gain.setTargetAtTime(levels[name] * LOUD[name], this.audio.currentTime, 0.5);
  }

  /** While somebody speaks the room is quieter, and nothing new begins in it. */
  hush(speaking: boolean) {
    this.speaking = speaking;
    this.all.gain.setTargetAtTime(LOUDNESS * (speaking ? HUSHED : 1), this.audio.currentTime, speaking ? 0.06 : 0.5);
  }

  stop() {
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
  private filter(type: BiquadFilterType, frequency: number, q: number, to: AudioNode) {
    const node = this.audio.createBiquadFilter();
    Object.assign(node, { type });
    node.frequency.value = frequency;
    node.Q.value = q;
    node.connect(to);
    return node;
  }
  private rush(to: AudioNode, rate = 1, at = 0, long?: number) {
    const node = this.audio.createBufferSource();
    node.buffer = this.noise;
    node.loop = true;
    node.playbackRate.value = rate;
    node.connect(to);
    node.start(at, Math.random() * 6);
    if (long !== undefined) node.stop(at + long);
  }
  private tone(type: OscillatorType, frequency: number, to: AudioNode, at = 0, long?: number) {
    const node = this.audio.createOscillator();
    node.type = type;
    node.frequency.value = frequency;
    node.connect(to);
    node.start(at);
    if (long !== undefined) node.stop(at + long);
    return node;
  }
  /** Swells and fades: up, a while, and away. */
  private swell(to: AudioNode, at: number, up: number, long: number, value: number) {
    const node = this.gain(0, to);
    node.gain.setValueAtTime(0, at);
    node.gain.linearRampToValueAtTime(value, at + up);
    node.gain.setValueAtTime(value, at + Math.max(up, long * 0.6));
    node.gain.linearRampToValueAtTime(0, at + long);
    return node;
  }

  /** What never stops: air of the fan with its blades, and a street far away. */
  private steady() {
    const blades = this.gain(0.75, this.parts.fan);
    this.rush(this.filter('lowpass', 420, 0.3, blades), 0.8);
    const depth = this.audio.createGain();
    depth.gain.value = 0.16;
    depth.connect(blades.gain);
    this.tone('sine', 2.9, depth);
    this.tone('sine', 97, this.gain(0.05, this.parts.fan));

    const street = this.gain(0.7, this.parts.traffic);
    // Not only the deepest part: the small speaker of a phone cannot play that.
    this.rush(this.filter('lowpass', 210, 0.4, street), 0.6);
    this.rush(this.filter('bandpass', 480, 0.6, this.gain(0.35, street)), 0.9);
    for (const slow of [0.043, 0.071]) {
      const wave = this.audio.createGain();
      wave.gain.value = 0.25;
      wave.connect(street.gain);
      this.tone('sine', slow, wave);
    }
  }

  /** Prepares what begins within the next moments. */
  private ahead() {
    const until = this.audio.currentTime + AHEAD;
    const from = this.done;
    if (until <= from) return;
    this.done = until;
    for (let s = Math.ceil(from); s < until; s++) this.tick(s);
    if (this.speaking) return;
    const page = (t: number) => t * 1000 + this.began;
    const play: Partial<Record<HappeningKind, (at: number, long: number, strong: number) => void>> = {
      bird: (at, long, strong) => this.bird(at, long, strong),
      whistle: (at, long, strong) => this.whistle(at, long, strong),
      horn: (at, long, strong) => this.horn(at, long, strong),
    };
    for (const [kind, sing] of Object.entries(play)) {
      const { stretch } = KINDS[kind as HappeningKind];
      for (let n = Math.floor(page(from) / stretch); n * stretch < page(until); n++) {
        const h = happening(kind as HappeningKind, n);
        if (h && h.at >= page(from) && h.at < page(until)) sing((h.at - this.began) / 1000, h.lasts / 1000, h.strong);
      }
    }
  }

  private tick(at: number) {
    const click = this.gain(0, this.filter('bandpass', at % 2 ? 2300 : 1900, 4, this.parts.clock));
    click.gain.setValueAtTime(at % 2 ? 1 : 0.8, at);
    click.gain.exponentialRampToValueAtTime(0.001, at + 0.05);
    this.rush(click, 1, at, 0.06);
  }

  private bird(at: number, long: number, strong: number) {
    const calls = 2 + Math.floor(strong * 4);
    const high = 2700 + 1500 * chance(Math.round(at * 10), 60);
    for (let i = 0; i < calls; i++) {
      const start = at + (long * i) / calls;
      const voice = this.swell(this.parts.birds, start, 0.015, 0.11, strong);
      const call = this.tone('sine', high, voice, start, 0.12);
      call.frequency.setValueAtTime(high, start);
      call.frequency.exponentialRampToValueAtTime(high * (i % 2 ? 0.8 : 1.25), start + 0.1);
    }
  }

  /** Steam behind two walls. Heard at every level of trust, so it goes past the parts of the room. */
  private whistle(at: number, long: number, strong: number) {
    const far = this.filter('lowpass', 2600, 0.5, this.gain(0.025 * strong, this.all));
    const steam = this.swell(far, at, long * 0.35, long, 1);
    this.rush(this.filter('bandpass', 1900, 5, steam), 1, at, long);
    const pipe = this.tone('triangle', 1500, this.gain(0.35, steam), at, long);
    pipe.frequency.setValueAtTime(1450, at);
    pipe.frequency.linearRampToValueAtTime(1780, at + long * 0.4);
    pipe.frequency.linearRampToValueAtTime(1600, at + long);
  }

  private horn(at: number, long: number, strong: number) {
    const far = this.swell(this.filter('lowpass', 800, 0.5, this.parts.traffic), at, 0.04, long, 0.16 * strong);
    for (const f of [415, 520]) this.tone('square', f, far, at, long);
  }
}
