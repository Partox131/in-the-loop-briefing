#!/usr/bin/env node
// Plays a finished social video faster: picture and sound together, the voice
// keeping its pitch (ffmpeg atempo). Every video we post goes through it as
// the last step, so one number sets the pace of all of them (18 Dec 2026: the
// editor asked for all social videos 20% faster; 19 Dec 2026: 10% instead).
//
//   node tools/speed-video.cjs clip.mp4 [factor]     (rewrites clip.mp4 in place)
//
// The factor is the second argument, else VIDEO_SPEED, else 1.1. 1 leaves the
// file alone.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');

const DEFAULT_SPEED = 1.1;

/** The speed to use: a number from 1 to 2 (atempo takes 0.5-2 in one step). */
function speedOf(arg, env = process.env) {
  const raw = arg ?? env.VIDEO_SPEED;
  const n = raw === undefined || raw === '' ? DEFAULT_SPEED : Number(raw);
  if (!Number.isFinite(n) || n < 1 || n > 2) throw new Error(`speed must be between 1 and 2, got ${raw}`);
  return n;
}

/** The ffmpeg arguments that write `inp` sped up by `speed` to `out`. */
function speedArgs(inp, out, speed, hasAudio = true) {
  const s = String(speed);
  return ['-y', '-loglevel', 'error', '-i', inp,
    '-filter:v', `setpts=PTS/${s}`, ...(hasAudio ? ['-filter:a', `atempo=${s}`] : ['-an']),
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p',
    ...(hasAudio ? ['-c:a', 'aac', '-b:a', '160k', '-ar', '48000'] : []),
    '-movflags', '+faststart', out];
}

function main() {
  const [file, arg] = process.argv.slice(2);
  if (!file) throw new Error('usage: speed-video.cjs clip.mp4 [factor]');
  const speed = speedOf(arg);
  if (speed === 1) return;
  const audio = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index', '-of', 'csv=p=0', file]).toString().trim() !== '';
  const tmp = file.replace(/\.mp4$/i, '') + '.speed.mp4';
  execFileSync('ffmpeg', speedArgs(file, tmp, speed, audio), { stdio: 'inherit' });
  fs.renameSync(tmp, file);
  console.log(`${file}: ${speed}x`);
}

if (require.main === module) main();
module.exports = { speedOf, speedArgs, DEFAULT_SPEED };
