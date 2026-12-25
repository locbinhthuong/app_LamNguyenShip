import {MEMBER_LABELS} from '../../../shared/membership.mjs';
import useMyVouchers from '../hooks/useMyVouchers';
import './membership-benefits.css';

export default function MembershipBenefits(){
 const {data,error}=useMyVouchers();
 return <section className="membership-benefits" data-tier={data?.tier||'BRONZE'} aria-label="Điểm và ưu đãi thành viên">
  <h2 className="membership-heading">Thành viên AloShipp{data&&<span className="membership-tier">Hạng {MEMBER_LABELS[data.tier]}</span>}</h2>
  {error?<p role="status">{error}</p>:!data?<p>Đang tải điểm…</p>:<>
   <p><strong className="membership-points">{data.points.toLocaleString('vi-VN')} điểm</strong></p>
   <p>Mỗi đơn hoàn thành +10 điểm</p>
   <p className="membership-thresholds">Đồng: dưới 1.000 · Bạc: 1.000–dưới 5.000 · Vàng: 5.000–10.000 · VIP: trên 10.000 điểm.</p>
  </>}
 </section>
}
