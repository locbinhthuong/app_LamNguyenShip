const mongoose = require('mongoose');

const schema = new mongoose.Schema({
  driverId: { type: mongoose.Schema.Types.ObjectId, ref: 'Driver', required: true },
  requestId: { type: String, required: true },
  driverName: String,
  driverPhone: String,
  driverCode: String,
  orders: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Order' }],
  orderCodes: [String],
  photos: [{ _id: false, id: String, bytes: Number }],
  count: Number,
  uploadedAt: { type: Date, required: true },
  expiresAt: { type: Date, required: true },
  deletedAt: Date,
  approval: {
    status: { type: String, enum: ['PROCESSING', 'APPROVED'] },
    amount: Number,
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },
    approvedAt: Date,
    completedAt: Date,
    appliedOrders: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Order' }],
    skippedOrders: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Order' }],
  },
}, { timestamps: true });
schema.index({ driverId: 1, requestId: 1 }, { unique: true });
schema.index({ orders: 1, uploadedAt: -1 });
schema.index({ expiresAt: 1 }); // Deliberately NOT TTL: retain report/order history.
schema.index({ 'photos.id': 1 });
module.exports = mongoose.model('RainReport', schema);
