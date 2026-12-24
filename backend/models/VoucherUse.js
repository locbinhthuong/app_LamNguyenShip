const mongoose = require('mongoose');

// The deterministic primary key enforces one use per account/code even before
// background indexes finish building. No TTL: successful uses never reset.
const schema = new mongoose.Schema({
  _id: String,
  customerId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  code: { type: String, required: true },
  orderId: { type: mongoose.Schema.Types.ObjectId, required: true },
  state: { type: String, enum: ['PENDING', 'USED'], default: 'PENDING' }
}, { timestamps: true });

module.exports = mongoose.model('VoucherUse', schema);
