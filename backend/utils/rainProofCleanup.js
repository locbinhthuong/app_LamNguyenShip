const fs = require('node:fs/promises');
const RainReport = require('../models/RainReport');
const { ROOT, ID_PATTERN, proofPath, removePhotos, nextVietnamMidnight } = require('./rainProofStorage');
let running = false;

async function cleanupRainProofs(now = new Date()) {
  if (running) return;
  running = true;
  let deleted = 0;
  try {
    for await (const report of RainReport.find({ expiresAt: { $lte: now }, deletedAt: null }).cursor()) {
      try {
        await removePhotos(report.photos);
        await RainReport.updateOne({ _id: report._id, deletedAt: null }, { $set: { photos: [], deletedAt: now } });
        deleted++;
      } catch (error) { console.error('[Rain photos] Retry expired report:', String(report._id), error.message); }
    }
    let entries;
    try { entries = await fs.readdir(ROOT, { withFileTypes: true }); }
    catch (error) { if (error.code !== 'ENOENT') throw error; entries = []; }
    for (const entry of entries) {
      const id = entry.name.replace(/\.jpg$/, '');
      if (!entry.isFile() || !entry.name.endsWith('.jpg') || !ID_PATTERN.test(id)) continue;
      try {
        const stat = await fs.stat(proofPath(id));
        if (now.getTime() - stat.mtimeMs < 3600000) continue;
        if (!(await RainReport.exists({ 'photos.id': id }))) await removePhotos([{ id }]);
      } catch (error) { if (error.code !== 'ENOENT') console.error('[Rain photos] Retry orphan:', error.message); }
    }
    return { deleted };
  } finally { running = false; }
}
function startRainProofCleanup() {
  const run = () => cleanupRainProofs().catch(error => console.error('[Rain photos]', error.message));
  run();
  const retryTimer = setInterval(run, 60000);
  retryTimer.unref();
  // Also run precisely at the next Vietnam day boundary, not just every minute.
  const schedule = () => {
    const timer = setTimeout(() => { run(); schedule(); }, Math.max(1, nextVietnamMidnight(new Date()).getTime() - Date.now()));
    timer.unref();
  };
  schedule();
  return retryTimer;
}
module.exports = { cleanupRainProofs, startRainProofCleanup };
