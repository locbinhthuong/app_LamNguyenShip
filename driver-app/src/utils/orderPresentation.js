export const money = (value) => `${Number(value || 0).toLocaleString('vi-VN')} đ`;
export const orderCode = (order) => order.orderCode || order._id?.slice(-8).toUpperCase() || '';
export const orderFee = (order) => Number(order.deliveryFee || 0) + Number(order.packageDetails?.bulkyFee || 0) + Number(order.rideDetails?.surcharge || 0) + Number(order.extraSurcharge || 0);
export const orderBonus = (order) => Number(order.adminBonus || 0) + Number(order.kpiBonus || 0);
export const orderStatus = {
  PENDING: 'Chờ nhận', ACCEPTED: 'Đang đến điểm lấy', PICKED_UP: 'Đang giao hàng',
  DELIVERING: 'Đang giao hàng', COMPLETED: 'Đã hoàn thành', CANCELLED: 'Đã hủy',
};
export const serviceLabel = (order) => ({ DAT_XE: 'Chở khách', DIEU_PHOI: 'Điều phối', MUA_HO: 'Mua hộ', DON_GHEP: 'Đơn ghép', ALOFOOD: 'AloFood', GIAO_HANG: 'Giao hàng' }[order.serviceType] || 'Giao hàng');
export const orderSource = (order) => order.createdBy && !order.customerId ? 'Đơn điều phối' : 'Khách đặt app';
export const mapsUrl = (address, coordinates) => {
  const lat = Number(coordinates?.lat), lng = Number(coordinates?.lng);
  const valid = Number.isFinite(lat) && Number.isFinite(lng) && lat !== 0 && lng !== 0 && lat !== 10.045 && lat !== 10.050;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(valid ? `${lat},${lng}` : address || '')}`;
};
