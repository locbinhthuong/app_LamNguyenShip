const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const sharp = require('sharp');

const RETENTION_MS = 72 * 60 * 60 * 1000;
const MAX_PHOTOS = 2;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
function createPhotoStore({ root, expiresAt = now => new Date(now.getTime() + RETENTION_MS), missingMessage = 'Vui lòng chụp từ 1 đến 2 ảnh trước khi hoàn thành đơn.' }) {
  const ROOT = path.resolve(root);
  const ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

  function proofPath(id) {
    if (!ID_PATTERN.test(id || '')) throw new Error('Mã ảnh không hợp lệ');
    const resolved = path.resolve(ROOT, `${id}.jpg`);
    if (path.dirname(resolved) !== ROOT) throw new Error('Đường dẫn ảnh không hợp lệ');
    return resolved;
  }

  async function removePhotos(photos = []) {
    for (const photo of photos) {
      try { await fs.unlink(proofPath(photo.id)); }
      catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
  }

  function invalid(message) { return Object.assign(new Error(message), { status: 400 }); }

  async function storePhotos(files, now = new Date()) {
    if (!Array.isArray(files) || files.length < 1 || files.length > MAX_PHOTOS) throw invalid(missingMessage);
    // Decode and re-encode: MIME/extensions alone cannot validate image content.
    const buffers = [];
    for (const file of files) {
      if (!file.buffer?.length || file.buffer.length > MAX_FILE_BYTES) throw invalid('Mỗi ảnh tối đa 5 MB.');
      try {
        const input = sharp(file.buffer, { limitInputPixels: 40000000, failOn: 'warning' });
        const metadata = await input.metadata();
        if (!['jpeg', 'png', 'webp'].includes(metadata.format) || (metadata.pages || 1) > 1) throw new Error('Unsupported image');
        buffers.push(await input.rotate().resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer());
      } catch { throw invalid('Ảnh không hợp lệ. Vui lòng chụp lại ảnh JPG, PNG hoặc WebP.'); }
    }
    await fs.mkdir(ROOT, { recursive: true });
    const photos = [];
    try {
      for (const buffer of buffers) {
        const photo = { id: randomUUID(), bytes: buffer.length };
        photos.push(photo);
        await fs.writeFile(proofPath(photo.id), buffer, { flag: 'wx', mode: 0o600 });
      }
      return { photos, count: photos.length, uploadedAt: now, expiresAt: expiresAt(now) };
    } catch (error) {
      await removePhotos(photos).catch(cleanupError => console.error('[Delivery proof] Cleanup failed:', cleanupError.message));
      throw error;
    }
  }

  return { ROOT, RETENTION_MS, MAX_PHOTOS, MAX_FILE_BYTES, ID_PATTERN, proofPath, storePhotos, removePhotos };
}
module.exports = { createPhotoStore, ...createPhotoStore({ root: process.env.ORDER_PROOF_DIR || path.join(__dirname, '../private/order-proofs') }) };
