export const MEMBER_TIERS = ['BRONZE', 'SILVER', 'GOLD', 'VIP'];
export const MEMBER_LABELS = {BRONZE:'Đồng', SILVER:'Bạc', GOLD:'Vàng', VIP:'VIP'};
export function memberTier(points = 0) {
  return points > 10000 ? 'VIP' : points >= 5000 ? 'GOLD' : points >= 1000 ? 'SILVER' : 'BRONZE';
}
