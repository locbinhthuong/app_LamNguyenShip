const mongoose = require('mongoose');
const Notification = require('../models/CustomerOrderNotification');

exports.list = async (req, res) => {
  try {
    const filter = { recipients: req.user.id };
    if (req.query.before) {
      if (!/^[a-f\d]{24}$/i.test(req.query.before)) return res.status(400).json({ success: false, message: 'Mốc thông báo không hợp lệ' });
      filter._id = { $lt: new mongoose.Types.ObjectId(req.query.before) };
    }
    const rows = await Notification.find(filter).sort({ _id: -1 }).limit(31).select('-recipients').lean();
    const data = rows.slice(0, 30);
    res.json({ success: true, data, nextCursor: rows.length > 30 ? String(data.at(-1)._id) : null });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Không tải được thông báo đơn hàng' });
  }
};
