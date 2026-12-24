const mongoose = require('mongoose');
// Durable cleanup queue: a restart/unlink error must not leave expired uploads.
module.exports = mongoose.model('AnnouncementMediaCleanup', new mongoose.Schema({
  _id: String,
  createdAt: { type: Date, default: Date.now }
}, { versionKey: false }));
