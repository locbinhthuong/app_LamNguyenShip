const fs = require('node:fs/promises');
const path = require('node:path');
const Announcement = require('../models/Announcement');
const MediaCleanup = require('../models/AnnouncementMediaCleanup');
const LIFETIME = 3 * 24 * 60 * 60 * 1000;
const EPHEMERAL = ['PROMO', 'NEWS'];
const cutoff = (now = new Date()) => new Date(now.getTime() - LIFETIME);
const activeFilter = (now = new Date()) => ({
  isActive: true,
  $or: [{ type: { $nin: EPHEMERAL } }, { createdAt: { $gt: cutoff(now) } }]
});
const serialize = item => ({ ...item, expiresAt: EPHEMERAL.includes(item.type) ? new Date(new Date(item.createdAt).getTime() + LIFETIME) : null });
function broadcast(io, action, item) {
  // Invalidation only: no private/inactive content is broadcast publicly.
  io?.emit('announcements_changed', { action, id: String(item._id), type: item.type, revision: +new Date(item.updatedAt), active: item.isActive === true });
}

async function queueMediaCleanup(item) {
  for (const url of [item.imageUrl, item.videoUrl].filter(Boolean)) {
    if (/^\/uploads\/(?:media\/)?media-[\w.-]+$/.test(url)) await MediaCleanup.updateOne({ _id: url }, { $setOnInsert: { createdAt: new Date() } }, { upsert: true });
  }
}

async function drainMediaCleanup() {
  for await (const task of MediaCleanup.find().lean().cursor()) {
    try { await deleteUnusedMedia(task._id); await MediaCleanup.deleteOne({ _id: task._id }); }
    catch (error) { console.error('[Announcement media cleanup] Retry later:', error.message); }
  }
}

async function deleteUnusedMedia(url) {
  // Only files issued by the announcement uploader; never external media,
  // avatars, order proof, traversal paths or symlinks outside uploads.
  if (!/^\/uploads\/(?:media\/)?media-[\w.-]+$/.test(url || '')) return;
  if (await Announcement.exists({ $or: [{ imageUrl: url }, { videoUrl: url }] })) return;
  const root = path.resolve(__dirname, '../uploads');
  const target = path.resolve(root, url.slice('/uploads/'.length));
  try {
    const [realRoot, realTarget] = await Promise.all([fs.realpath(root), fs.realpath(target)]);
    if (!realTarget.startsWith(realRoot + path.sep) || (await fs.lstat(target)).isSymbolicLink()) return;
    await fs.unlink(target);
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
}

async function cleanupAnnouncements(io, now = new Date()) {
  const cursor = Announcement.find({ type: { $in: EPHEMERAL }, createdAt: { $lte: cutoff(now) } }).lean().cursor();
  let count = 0;
  for await (const item of cursor) {
    await queueMediaCleanup(item);
    // Recheck type/age in the atomic delete, in case an admin edits concurrently.
    const removed = await Announcement.findOneAndDelete({ _id: item._id, type: { $in: EPHEMERAL }, createdAt: { $lte: cutoff(now) } }).lean();
    if (!removed) continue;
    broadcast(io, 'expired', removed);
    // Queue the actual removed document too if media was changed concurrently.
    await queueMediaCleanup(removed);
    count++;
  }
  await drainMediaCleanup();
  return count;
}
function startAnnouncementCleanup(io) {
  let running = false;
  const sweep = async () => {
    if (running) return;
    running = true;
    try { await cleanupAnnouncements(io); }
    catch (error) { console.error('[Announcements cleanup]', error.message); }
    finally { running = false; }
  };
  sweep();
  const timer = setInterval(sweep, 60000); timer.unref();
  return () => clearInterval(timer);
}
module.exports = { LIFETIME, EPHEMERAL, activeFilter, serialize, broadcast, deleteUnusedMedia, cleanupAnnouncements, startAnnouncementCleanup, queueMediaCleanup, drainMediaCleanup };
