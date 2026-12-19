// Runs the video checker (src/video-check.js) while a video is drawn, and writes
// <video>.check.json beside it for Studio. Used by tools/news-video.cjs and
// tools/story-video.cjs:
//   const check = await require('./check-video.cjs').start();
//   ...per frame: if (check.due(t)) await check.read(page, '#f', t);
//   ...after encoding: check.finish(out, total);
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

async function start() {
  const mod = await import(path.join(__dirname, '..', 'src', 'video-check.js'));
  const frames = [];
  let next = 0;
  return {
    /** Is frame time t one to check (every STEP seconds)? */
    due: (t) => t + 1e-6 >= next,
    /** Read the page's text boxes at time t. */
    async read(page, rootSel, t) {
      next = t + mod.STEP;
      try { frames.push({ t: Math.round(t * 100) / 100, items: await page.evaluate(mod.readText, rootSel) }); } catch (e) { console.error('check: could not read the page:', e.message); }
    },
    /** Check the frames and the finished video; write <video>.check.json; returns the report. */
    finish(video, total) {
      const issues = mod.checkFrames(frames, { total });
      const ff = spawnSync('ffmpeg', ['-hide_banner', '-i', video, '-vf', 'scale=108:-2,freezedetect=n=0.01:d=3', '-an', '-f', 'null', '-'], { encoding: 'utf8' });
      issues.push(...mod.freezes(ff.stderr, total));
      const report = mod.checkReport(issues, { video: path.basename(video), total });
      fs.writeFileSync(video.replace(/\.mp4$/, '') + '.check.json', JSON.stringify(report, null, 1) + '\n');
      console.log(`Video check: ${mod.checkLine(report)}`);
      for (const i of report.issues.filter((x) => x.level !== 'note')) console.log(`  ${i.level} ${i.code} ${i.from}-${i.to} s: ${i.msg}`);
      return report;
    },
  };
}

module.exports = { start };
