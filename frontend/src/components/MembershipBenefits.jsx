import {MEMBER_LABELS} from '../../../shared/membership.mjs';
import useMyVouchers from '../hooks/useMyVouchers';
import VoucherCards from './VoucherCards';
import './membership-benefits.css';

export default function MembershipBenefits(){
 const {data,error}=useMyVouchers();
 return <section className="membership-benefits" data-tier={data?.tier||'BRONZE'} aria-label="Điểm và ưu đãi thành viên">
  <h2 className="membership-heading">Thành viên AloShipp{data&&<span className="membership-tier">Hạng {MEMBER_LABELS[data.tier]}</span>}</h2>
  {error?<p role="status">{error}</p>:!data?<p>Đang tải điểm…</p>:<>
   <p><strong className="membership-points">{data.points.toLocaleString('vi-VN')} điểm</strong></p>
   <p>Mỗi đơn hoàn thành +10 điểm</p>
   <p className="membership-thresholds">Đồng: dưới 1.000 · Bạc: 1.000–dưới 5.000 · Vàng: 5.000–10.000 · VIP: trên 10.000 điểm.</p>
   <h3 className="font-semibold">Voucher dành cho bạn</h3>
   {!data.vouchers.length?<p>Chưa có mã còn lượt dùng phù hợp với hạng của bạn.</p>:<VoucherCards vouchers={data.vouchers} />}
  </>}
 </section>
}
