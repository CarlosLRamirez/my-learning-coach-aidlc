// Generates web/public/sounds/phase.ogg, the short tone of a Pomodoro phase change (BR9.3, Q2,
// NFR1.21). Everything is computed here, so the app ships no third-party audio and no licence.
//
// Format: Ogg FLAC (the FLAC-to-Ogg mapping 1.0) with VERBATIM subframes: 16 kHz, 16-bit mono,
// 4,096 samples (0.256 s) of a 880 Hz sine with a soft attack and release. Writing Vorbis or Opus
// needs a full encoder; FLAC inside Ogg is a plain container plus checksums, and browsers decode
// it with Web Audio. The result is about 9 KB, under the 20 KB limit of NFR5.13.
//
// Usage: node scripts/make-phase-sound.mjs [output-path]
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SAMPLE_RATE = 16000;
export const BLOCK_SIZE = 1024;
export const BLOCKS = 4;
export const TONE_HZ = 880;
const TOTAL_SAMPLES = BLOCK_SIZE * BLOCKS;
const SERIAL = 0x6d6c6331; // "mlc1"

// ---- checksums ---------------------------------------------------------------------------

/** Ogg page CRC: polynomial 0x04c11db7, not reflected, initial value 0. */
const OGG_CRC_TABLE = Array.from({ length: 256 }, (_, index) => {
  let crc = index << 24;
  for (let bit = 0; bit < 8; bit += 1) {
    crc = crc & 0x80000000 ? (crc << 1) ^ 0x04c11db7 : crc << 1;
  }
  return crc >>> 0;
});

function oggCrc(bytes) {
  let crc = 0;
  for (const byte of bytes) crc = ((crc << 8) ^ OGG_CRC_TABLE[((crc >>> 24) ^ byte) & 0xff]) >>> 0;
  return crc;
}

/** FLAC frame header CRC-8: polynomial 0x07, initial value 0. */
function crc8(bytes) {
  let crc = 0;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1)
      crc = crc & 0x80 ? ((crc << 1) ^ 0x07) & 0xff : (crc << 1) & 0xff;
  }
  return crc;
}

/** FLAC frame CRC-16: polynomial 0x8005, initial value 0. */
function crc16(bytes) {
  let crc = 0;
  for (const byte of bytes) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x8005) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc;
}

// ---- the tone ----------------------------------------------------------------------------

/** 16-bit samples of the tone, with 20 ms attack and 120 ms release so it never clicks. */
export function toneSamples() {
  const attack = 0.02 * SAMPLE_RATE;
  const release = 0.12 * SAMPLE_RATE;
  return Array.from({ length: TOTAL_SAMPLES }, (_, index) => {
    const envelope = Math.min(1, index / attack, (TOTAL_SAMPLES - 1 - index) / release);
    const value = 0.4 * envelope * Math.sin((2 * Math.PI * TONE_HZ * index) / SAMPLE_RATE);
    return Math.round(value * 32767);
  });
}

// ---- FLAC packets ------------------------------------------------------------------------

function streamInfo() {
  const block = Buffer.alloc(34);
  block.writeUInt16BE(BLOCK_SIZE, 0); // minimum block size
  block.writeUInt16BE(BLOCK_SIZE, 2); // maximum block size
  // bytes 4-9: minimum and maximum frame size, 0 = unknown
  // 20 bits sample rate, 3 bits channels-1, 5 bits bits-per-sample-1, 36 bits total samples
  const packed = (BigInt(SAMPLE_RATE) << 44n) | (0n << 41n) | (15n << 36n) | BigInt(TOTAL_SAMPLES);
  block.writeBigUInt64BE(packed, 10);
  // bytes 18-33: MD5 of the audio, all zeros = not computed (allowed by the format)
  return block;
}

function metadataHeader(isLast, type, length) {
  const header = Buffer.alloc(4);
  header[0] = (isLast ? 0x80 : 0) | type;
  header.writeUIntBE(length, 1, 3);
  return header;
}

/** First Ogg packet of the mapping: 0x7F "FLAC", version 1.0, 1 header packet more, STREAMINFO. */
function firstPacket() {
  const prefix = Buffer.from([0x7f, 0x46, 0x4c, 0x41, 0x43, 1, 0, 0, 1]);
  const marker = Buffer.from('fLaC', 'ascii');
  const info = streamInfo();
  return Buffer.concat([prefix, marker, metadataHeader(false, 0, info.length), info]);
}

/** VORBIS_COMMENT metadata block (the last one): vendor string, no comments. */
function commentPacket() {
  const vendor = Buffer.from('my-learning-coach make-phase-sound', 'utf8');
  const body = Buffer.alloc(8 + vendor.length);
  body.writeUInt32LE(vendor.length, 0);
  vendor.copy(body, 4);
  body.writeUInt32LE(0, 4 + vendor.length);
  return Buffer.concat([metadataHeader(true, 4, body.length), body]);
}

/** One FLAC frame of BLOCK_SIZE samples: fixed blocking, 1024 samples, 16 kHz, mono, 16 bits. */
function framePacket(frameNumber, samples) {
  const header = Buffer.from([
    0xff,
    0xf8, // sync code, fixed block size
    0xa5, // block size 1024 (1010), sample rate 16 kHz (0101)
    0x08, // mono (0000), 16 bits per sample (100), reserved 0
    frameNumber, // frame number in UTF-8 coding (always < 128 here)
  ]);
  const withCrc8 = Buffer.concat([header, Buffer.from([crc8(header)])]);
  const subframe = Buffer.alloc(1 + samples.length * 2);
  subframe[0] = 0x02; // VERBATIM subframe, no wasted bits
  samples.forEach((sample, index) => subframe.writeInt16BE(sample, 1 + index * 2));
  const frame = Buffer.concat([withCrc8, subframe]);
  const crc = Buffer.alloc(2);
  crc.writeUInt16BE(crc16(frame), 0);
  return Buffer.concat([frame, crc]);
}

// ---- Ogg pages ---------------------------------------------------------------------------

function oggPage(packet, { sequence, granule, flags }) {
  const lacing = [];
  let rest = packet.length;
  while (rest >= 255) {
    lacing.push(255);
    rest -= 255;
  }
  lacing.push(rest);
  if (lacing.length > 255) throw new Error('packet too large for one Ogg page');
  const header = Buffer.alloc(27 + lacing.length);
  header.write('OggS', 0, 'ascii');
  header[4] = 0; // stream structure version
  header[5] = flags;
  header.writeBigInt64LE(BigInt(granule), 6);
  header.writeUInt32LE(SERIAL, 14);
  header.writeUInt32LE(sequence, 18);
  header.writeUInt32LE(0, 22); // CRC, filled below
  header[26] = lacing.length;
  Buffer.from(lacing).copy(header, 27);
  const page = Buffer.concat([header, packet]);
  page.writeUInt32LE(oggCrc(page), 22);
  return page;
}

export function buildPhaseSound() {
  const samples = toneSamples();
  const pages = [
    oggPage(firstPacket(), { sequence: 0, granule: 0, flags: 0x02 }), // beginning of stream
    oggPage(commentPacket(), { sequence: 1, granule: 0, flags: 0 }),
  ];
  for (let block = 0; block < BLOCKS; block += 1) {
    const slice = samples.slice(block * BLOCK_SIZE, (block + 1) * BLOCK_SIZE);
    pages.push(
      oggPage(framePacket(block, slice), {
        sequence: 2 + block,
        granule: (block + 1) * BLOCK_SIZE,
        flags: block === BLOCKS - 1 ? 0x04 : 0, // end of stream on the last page
      }),
    );
  }
  return Buffer.concat(pages);
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const output =
    process.argv[2] ?? fileURLToPath(new URL('../web/public/sounds/phase.ogg', import.meta.url));
  try {
    const sound = buildPhaseSound();
    mkdirSync(dirname(output), { recursive: true });
    writeFileSync(output, sound);
    console.log(`Wrote ${output} (${sound.length} bytes)`);
  } catch (error) {
    console.error(`Could not write the phase sound: ${error.message}`);
    process.exit(1);
  }
}
