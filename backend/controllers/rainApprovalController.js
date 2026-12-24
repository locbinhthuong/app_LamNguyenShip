const Order = require('../models/Order');
const RainReport = require('../models/RainReport');
const ACTIVE = ['ACCEPTED', 'PICKED_UP', 'DELIVERING'];

// Each order update is atomic and carries the report/driver identity. A crash
// between orders is recoverable by retrying the same approval without paying twice.
async function approve(req, res) {
  try {
    const amount = Number(req.body?.amount);
    if (!Number.isSafeInteger(amount) || amount <= 0 || amount > 1000000) {
      return res.status(400).json({ success: false, message: 'Phụ phí phải là số nguyên từ 1 đến 1.000.000đ.' });
    }
    let report = await RainReport.findById(req.params.reportId);
    if (!report) return res.status(404).json({ success: false, message: 'Không tìm thấy báo mưa.' });
    if (!report.approval?.approvedAt) {
      if (report.deletedAt || report.expiresAt <= new Date() || !report.photos.length) {
        return res.status(410).json({ success: false, message: 'Ảnh báo mưa đã hết hạn trong ngày, không thể duyệt mới.' });
      }
      const claimed = await RainReport.findOneAndUpdate({ _id: report._id, 'approval.approvedAt': { $exists: false }, expiresAt: { $gt: new Date() }, deletedAt: null }, {
        $set: { approval: { status: 'PROCESSING', amount, approvedBy: req.user.id, approvedAt: new Date(), appliedOrders: [], skippedOrders: [] } }
      }, { new: true });
      report = claimed || await RainReport.findById(report._id);
    }
    if (!report.approval?.approvedAt) return res.status(409).json({ success: false, message: 'Báo mưa đã thay đổi hoặc hết hạn. Vui lòng tải lại.' });
    if (report.approval.amount !== amount) return res.status(409).json({ success: false, message: 'Báo mưa đã được chốt mức phí khác. Không cộng thêm lần nữa.' });
    if (report.approval.status === 'APPROVED') return res.json({ success: true, data: report, message: 'Báo mưa đã được duyệt trước đó, không cộng lại.' });

    for (const orderId of report.orders) {
      // Retry a concurrent metadata change, but never overwrite a newer fee or owner.
      for (let attempt = 0; attempt < 4; attempt++) {
        const order = await Order.findOne({ _id: orderId, assignedTo: report.driverId, status: { $in: ACTIVE } }).lean();
        if (!order || order.isRainSurchargeApplied || Number(order.rainSurchargeAmount) > 0 || order.rainApproval?.reportId) break;
        const inc = { deliveryFee: amount };
        const allocations = [];
        if (order.serviceType === 'DON_GHEP' && order.batchedDeliveries?.length) {
          const stops = order.batchedDeliveries.map((stop, index) => ({ ...stop, index })).filter(stop => stop.status === 'PENDING');
          if (!stops.length) break;
          let remainder = amount;
          for (let index = 0; index < stops.length; index++) {
            const share = index === stops.length - 1 ? remainder : Math.floor(amount / stops.length);
            remainder -= share;
            inc[`batchedDeliveries.${stops[index].index}.fee`] = share;
            allocations.push({ stopId: stops[index]._id, amount: share });
          }
        }
        const note = `[PHÍ MƯA RIÊNG - Admin duyệt +${amount.toLocaleString('vi-VN')}đ cho ${report.driverCode || report.driverName}]`;
        const updated = await Order.findOneAndUpdate({
          _id: orderId, assignedTo: report.driverId, status: { $in: ACTIVE },
          updatedAt: order.updatedAt, deliveryFee: order.deliveryFee,
          isRainSurchargeApplied: { $ne: true }, 'rainApproval.reportId': { $exists: false },
          ...(order.serviceType === 'DON_GHEP' ? { batchedDeliveries: order.batchedDeliveries } : {}),
        }, { $inc: inc, $set: {
          isRainSurchargeApplied: true, rainSurchargeAmount: amount,
          rainApproval: { reportId: report._id, driverId: report.driverId, amount, approvedBy: report.approval.approvedBy, approvedAt: report.approval.approvedAt, allocations },
          driverReminder: [order.driverReminder, note].filter(Boolean).join('\n'),
        } }, { new: true });
        if (!updated) {
          if (attempt === 3) throw new Error('Order changed repeatedly; retry approval');
          continue;
        }
        if (req.io) {
          const payload = updated.toObject({ virtuals: true });
          req.io.to('admins').emit('order_updated', payload);
          req.io.to(`driver_${report.driverId}`).emit('order_updated', payload);
          req.io.to(`driver_${report.driverId}`).emit('refresh_orders_data');
        }
        break;
      }
    }
    const applied = await Order.find({ _id: { $in: report.orders }, 'rainApproval.reportId': report._id }).select('_id').lean();
    const appliedIds = new Set(applied.map(order => String(order._id)));
    report = await RainReport.findByIdAndUpdate(report._id, { $set: {
      'approval.status': 'APPROVED', 'approval.completedAt': new Date(),
      'approval.appliedOrders': applied.map(order => order._id),
      'approval.skippedOrders': report.orders.filter(id => !appliedIds.has(String(id))),
    } }, { new: true });
    req.io?.to('admins').emit('rain_report_approved', { reportId: String(report._id), driverId: String(report.driverId) });
    res.json({ success: true, data: report, message: `Đã duyệt phí mưa riêng cho ${report.driverName}: ${applied.length} đơn. Đơn đã kết thúc, đổi tài xế hoặc đã có phí mưa được bỏ qua.` });
  } catch (error) {
    console.error('[Rain approval]', error.message);
    res.status(error.name === 'CastError' ? 400 : 500).json({ success: false, message: 'Chưa xử lý hết báo mưa. Bấm duyệt lại cùng mức phí để tiếp tục; đơn đã cộng sẽ không cộng trùng.' });
  }
}
module.exports = { approve };
