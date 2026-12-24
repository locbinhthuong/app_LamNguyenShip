const mongoose = require('mongoose');

const announcementSchema = new mongoose.Schema({
  pushPending: {type:Boolean,select:false},
  voucherCodes: {type:[String],default:[]},
  type: {
    type: String,
    enum: ['PROMO', 'NEWS', 'NOTIFICATION', 'TERMS_DRIVER', 'TERMS_CUSTOMER', 'BANNER', 'TERMS_DRIVER_USAGE', 'TERMS_DRIVER_PRIVACY', 'TERMS_CUSTOMER_USAGE', 'TERMS_CUSTOMER_PRIVACY', 'SUPPORT_CONTACT', 'PAYMENT_QR'],
    default: 'NOTIFICATION'
  },
  title: {
    type: String,
    required: function() { return this.type !== 'BANNER'; },
    trim: true
  },
  content: {
    type: String,
    required: function() { return this.type !== 'BANNER'; }
  },
  imageUrl: {
    type: String,
    default: ''
  },
  videoUrl: {
    type: String,
    default: ''
  },
  isActive: {
    type: Boolean,
    default: true
  },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Admin'
  }
}, { timestamps: true });

announcementSchema.index({ type: 1, createdAt: 1 });
announcementSchema.index({pushPending:1});
announcementSchema.pre('save',function(){if(this.isNew || ['title','content','imageUrl','isActive','type','voucherCodes'].some(k=>this.isModified(k)))this.pushPending=true});
announcementSchema.pre('findOneAndUpdate',function(){const u=this.getUpdate()||{};this.setUpdate({...u,$set:{...u.$set,pushPending:true}})});


module.exports = mongoose.model('Announcement', announcementSchema);
