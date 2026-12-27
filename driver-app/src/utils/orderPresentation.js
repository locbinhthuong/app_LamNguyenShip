import { orderSettlement } from '../../../shared/orderSettlement.mjs';
export const money = (value) => `${Number(value || 0).toLocaleString('vi-VN')} đ`;
export const orderCode = (order) => order.orderCode || order._id?.slice(-8).toUpperCase() || '';
export const orderFee = (order) => orderSettlement(order).grossShippingFee;
export const orderBonus = (order) => Number(order.adminBonus || 0) + Number(order.kpiBonus || 0);
export const orderStatus = {
  PENDING: 'Chờ nhận', ACCEPTED: 'Đang đến điểm lấy', PICKED_UP: 'Đang giao hàng',
  DELIVERING: 'Đang giao hàng', COMPLETED: 'Đã hoàn thành', CANCELLED: 'Đã hủy',
};
export const serviceLabel = (order) => {
  if (order.serviceType === 'DAT_XE') return ({ XE_OM: 'Chở khách xe máy', LAI_HO_XE_MAY: 'Lái hộ xe máy', LAI_HO_OTO: 'Lái hộ ô tô' }[order.subServiceType] || 'Đặt xe');
  if (order.serviceType === 'DIEU_PHOI') return ({ NAP_TIEN: 'Nạp tiền', RUT_TIEN: 'Rút tiền' }[order.subServiceType] || 'Điều phối');
  return ({ MUA_HO: 'Mua hộ', DON_GHEP: 'Đơn ghép', ALOFOOD: 'AloFood', GIAO_HANG: 'Giao hàng' }[order.serviceType] || 'Giao hàng');
};
export const orderSource = (order) => order.createdBy && !order.customerId ? 'Đơn điều phối' : 'Khách đặt app · Liên hệ xác nhận đơn';
export const mapsUrl = (address, coordinates) => {
  const lat = Number(coordinates?.lat), lng = Number(coordinates?.lng);
  const valid = Number.isFinite(lat) && Number.isFinite(lng) && lat !== 0 && lng !== 0 && lat !== 10.045 && lat !== 10.050;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(valid ? `${lat},${lng}` : address || '')}`;
};

export const parcelFeeLabel = order => ({ CAKE: 'bánh kem', FLOWERS: 'bó hoa', BULKY: 'cồng kềnh' }[order.packageDetails?.kind] || 'loại hàng');
export const voucherCreditLabel = order => order.status === 'CANCELLED' ? 'Đơn hủy · không bù ví' : order.voucherCreditSettled ? 'Đã bù vào ví' : order.status === 'COMPLETED' ? 'Đang chờ bù vào ví' : 'AloShipp bù ví khi hoàn thành';
