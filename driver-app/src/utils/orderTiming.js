import { useEffect, useState } from 'react';

export const calcOrderCooldown = (ord) => {
  if (!ord) return 0;
  // Chỉ khi đơn đang ở trạng thái ĐƠN ƯU TIÊN (gán riêng trong pendingAssignTo / isVipAssigning) mới bỏ đếm 10s.
  // Khi đơn đã chuyển thành ĐƠN TREO (pendingAssignTo rỗng) thì bắt buộc đếm 10s đồng đều cho TẤT CẢ tài xế (cả Fulltime & Part-time)!
  if (
    ord.isVipAssigning ||
    (ord.pendingAssignTo && ord.pendingAssignTo.length > 0)
  ) {
    return 0;
  }
  const orderTime = new Date(ord.updatedAt || ord.createdAt).getTime();
  let elapsedMs;
  if (typeof ord.serverTime === 'number' && typeof ord._receivedPerfNow === 'number') {
    const serverElapsedAtReceive = Math.max(0, ord.serverTime - orderTime);
    const localElapsedSinceReceive = Math.max(0, performance.now() - ord._receivedPerfNow);
    elapsedMs = serverElapsedAtReceive + localElapsedSinceReceive;
  } else {
    const currentServerTime = Date.now() + (window.serverTimeOffset || 0);
    elapsedMs = Math.max(0, currentServerTime - orderTime);
  }
  const remainingMs = 10000 - elapsedMs;
  if (remainingMs <= 0) return 0;
  const secs = Math.ceil(remainingMs / 1000);
  return secs > 10 ? 10 : secs;
};


// Shared by the list and map so switching views never skips the reading countdown.
export function useOrderCooldown(order) {
  const [cooldown, setCooldown] = useState(() => calcOrderCooldown(order));
  useEffect(() => {
    const update = () => {
      const next = calcOrderCooldown(order);
      setCooldown(previous => previous !== next ? next : previous);
      return next;
    };
    if (update() <= 0) return;
    const timer = setInterval(() => { if (update() <= 0) clearInterval(timer); }, 100);
    return () => clearInterval(timer);
  }, [order?._id, order?.updatedAt, order?.createdAt, order?.serverTime, order?._receivedPerfNow, order?.isVipAssigning, order?.pendingAssignTo]);
  return cooldown;
}
