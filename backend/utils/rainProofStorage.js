const path = require('node:path');
const { createPhotoStore } = require('./deliveryProofStorage');
const DAY = 86400000;
const VN_OFFSET = 7 * 3600000;
function nextVietnamMidnight(now) {
  return new Date((Math.floor((now.getTime() + VN_OFFSET) / DAY) + 1) * DAY - VN_OFFSET);
}
const store = createPhotoStore({
  root: process.env.RAIN_PROOF_DIR || path.join(__dirname, '../private/rain-proofs'),
  expiresAt: nextVietnamMidnight,
  missingMessage: 'Vui lòng chụp từ 1 đến 2 ảnh trước khi báo mưa.',
});
module.exports = { ...store, nextVietnamMidnight };
