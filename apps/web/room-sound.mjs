// Cuts the small pieces of sound for Mr. Joshi's room out of the long recordings listed in art/CREDITS.md.
// node apps/web/room-sound.mjs <folder with the recordings>      Writes packages/scene/assets/sound/.
// Tanuj chose this mix by ear on Day 4. The numbers below are that mix: change none without somebody listening again.
// It runs in the browser that the tests use, because that one can read the recordings. Nothing is sent anywhere.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

const from = process.argv[2];
if (!from) throw new Error('Name the folder with the recordings: art/CREDITS.md says where they come from');
const OUT = join(import.meta.dirname, '../../packages/scene/assets/sound');
const LIMIT = 600_000;
/** The files are this much louder than the room should be, in dB, to use their 16 bits. packages/scene/src/hear.ts undoes it. */
const LOUDER = 22;
/** Blades a second, in the recording of the fan. A loop of whole beats cannot stumble. */
const BLADES = 3.35;

// "from" and "long" in seconds, "loud" in dB, "low" and "high" in Hz: what lies outside is taken away.
const PIECES = {
  fan: { file: 'fan-3', from: 0.2, long: 45 / BLADES, loud: -46, low: 170, high: 480, loop: 2 },
  'birds-1': { file: 'birds-bengal', from: 25, long: 3.5, loud: -47, low: 900, high: 4000, up: 0.5, down: 1.2 },
  'birds-2': { file: 'birds-bengal', from: 55, long: 2.5, loud: -48, low: 900, high: 4000, up: 0.5, down: 1.2 },
  'birds-3': { file: 'birds-bengal', from: 73, long: 3, loud: -48, low: 900, high: 4000, up: 0.5, down: 1.2 },
  clock: { file: 'clock', from: 60, long: 7, loud: -52, low: 400, high: 4000, up: 2, down: 3 },
  street: { file: 'street-bangalore', from: 59, long: 7, loud: -47, low: 150, high: 700, up: 2.5, down: 3 },
};

/** Runs in the page: cuts one piece and gives it back at 8,000 samples a second. */
async function cut({ data, piece, louder }) {
  const RATE = 48_000;
  const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
  const whole = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(bytes.buffer);
  const { from, loud, low, high, up = 0, down = 0, loop = 0 } = piece;
  const long = piece.long + loop;
  const room = new OfflineAudioContext(1, Math.ceil(long * RATE), RATE);
  const source = room.createBufferSource();
  source.buffer = whole;
  let last = source;
  for (const [type, frequency] of [
    ['highpass', low],
    ['highpass', low],
    ['lowpass', high],
    ['lowpass', high],
  ]) {
    const filter = new BiquadFilterNode(room, { type, frequency });
    last.connect(filter);
    last = filter;
  }
  last.connect(room.destination);
  source.start(0, from, long);
  let sound = (await room.startRendering()).getChannelData(0);
  const mean = (list, wide) => {
    // The mean around each place, not only before it.
    const out = new Float32Array(list.length);
    let sum = 0;
    for (let i = 0; i < list.length + (wide >> 1); i++) {
      if (i < list.length) sum += list[i];
      if (i >= wide) sum -= list[i - wide];
      if (i >= wide >> 1) out[i - (wide >> 1)] = Math.max(0, sum) / Math.min(i + 1, wide);
    }
    return out;
  };
  if (loop) {
    // Brings out the beat of the blades that is in the recording: louder where it is loud, softer where it is soft.
    const now = mean(
      sound.map((v) => v * v),
      RATE * 0.05,
    ).map(Math.sqrt);
    const usual = mean(now, RATE * 0.6);
    sound = sound.map((v, i) => v * Math.min(2.5, (now[i] / (usual[i] || 1)) ** 2.2));
    // Its end flows into its beginning.
    const end = Math.round(piece.long * RATE);
    const over = Math.round(loop * RATE);
    const closed = sound.slice(0, end);
    for (let i = 0; i < over; i++) {
      const part = i / over;
      closed[i] = sound[i] * Math.sqrt(part) + (sound[end + i] ?? 0) * Math.sqrt(1 - part);
    }
    sound = closed;
  }
  const [a, b] = [Math.floor(up * RATE), Math.floor(sound.length - down * RATE)];
  const own = Math.sqrt(sound.slice(a, b).reduce((sum, v) => sum + v * v, 0) / (b - a));
  const gain = 10 ** ((loud + louder) / 20) / own;
  sound = sound.map((v, i) => {
    const comes = up ? Math.min(1, i / (up * RATE)) : 1;
    const goes = down ? Math.min(1, (sound.length - 1 - i) / (down * RATE)) : 1;
    return v * gain * comes * goes;
  });
  // Every sixth sample is enough, once everything above 3,700 Hz is gone.
  const WIDE = 60;
  const sieve = Array.from({ length: 2 * WIDE + 1 }, (_, i) => {
    const x = i - WIDE;
    const f = (2 * 3700) / RATE;
    return (x === 0 ? f : Math.sin(Math.PI * f * x) / (Math.PI * x)) * (0.54 + 0.46 * Math.cos((Math.PI * x) / WIDE));
  });
  const small = new Int16Array(Math.floor(sound.length / 6));
  let most = 0;
  for (let i = 0; i < small.length; i++) {
    let sum = 0;
    for (let k = 0; k < sieve.length; k++) {
      const at = i * 6 + k - WIDE;
      // A loop goes on at its other end.
      sum += (sound[loop ? (at + sound.length) % sound.length : at] ?? 0) * sieve[k];
    }
    most = Math.max(most, Math.abs(sum));
    small[i] = Math.round(Math.max(-1, Math.min(1, sum)) * 32_767);
  }
  return { samples: Array.from(small), most };
}

/** A plain WAV file: every browser reads it. */
function wav(samples) {
  const file = Buffer.alloc(44 + samples.length * 2);
  file.write('RIFF', 0);
  file.writeUInt32LE(36 + samples.length * 2, 4);
  file.write('WAVEfmt ', 8);
  file.writeUInt32LE(16, 16);
  file.writeUInt16LE(1, 20);
  file.writeUInt16LE(1, 22);
  file.writeUInt32LE(8000, 24);
  file.writeUInt32LE(16_000, 28);
  file.writeUInt16LE(2, 32);
  file.writeUInt16LE(16, 34);
  file.write('data', 36);
  file.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((v, i) => {
    file.writeInt16LE(v, 44 + i * 2);
  });
  return file;
}

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage();
let sum = 0;
for (const [name, piece] of Object.entries(PIECES)) {
  const data = readFileSync(join(from, `${piece.file}.ogg`)).toString('base64');
  const { samples, most } = await page.evaluate(cut, { data, piece, louder: LOUDER });
  if (most > 1) throw new Error(`${name} is too loud for its file. Make LOUDER smaller, here and in hear.ts`);
  const file = wav(samples);
  writeFileSync(join(OUT, `${name}.wav`), file);
  sum += file.length;
  console.log(`${name}: ${(samples.length / 8000).toFixed(1)} s, ${Math.round(file.length / 1000)} KB`);
}
await browser.close();
console.log(`Together ${Math.round(sum / 1000)} KB of ${LIMIT / 1000}`);
if (sum > LIMIT) process.exit(1);
