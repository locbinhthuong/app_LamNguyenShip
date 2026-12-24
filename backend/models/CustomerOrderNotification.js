const mongoose = require('mongoose');

const schema = new mongoose.Schema({
  pushPending: {type:Boolean,default:true,select:false},
  orderId: { type: mongoose.Schema.Types.ObjectId, required: true },
  recipients: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  status: String,
  kind: String,
  title: String,
  message: String,
  createdAt: { type: Date, required: true }
}, { versionKey: false });
schema.index({ recipients: 1, _id: -1 });
schema.index({ orderId: 1 });
schema.index({ pushPending: 1 });
module.exports = mongoose.model('CustomerOrderNotification', schema);
