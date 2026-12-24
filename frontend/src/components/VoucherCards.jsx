import { useState } from 'react';

const services = { GIAO_HANG:'Giao hàng', DAT_XE:'Đặt xe', MUA_HO:'Mua hộ', DIEU_PHOI:'Điều phối', DON_GHEP:'Đơn ghép', ALOFOOD:'AloFood' };
const money = value => Number(value||0).toLocaleString('vi-VN')+'đ';
export default function VoucherCards({ vouchers }) {
  const [copied,setCopied] = useState(''), [error,setError] = useState('');
  return <div className="voucher-cards">
    {vouchers.map(v=><article className="voucher-offer" key={v._id}>
      <div className="voucher-offer-heading"><strong className="select-text">{v.code}</strong><button type="button" onClick={async()=>{try{await navigator.clipboard.writeText(v.code);setCopied(v.code);setError('')}catch{setError('Chưa sao chép được. Nhấn giữ mã để sao chép thủ công.')}}}>{copied===v.code?'Đã sao chép':'Sao chép mã'}</button></div>
      <p>{v.title} · Giảm <strong>{v.kind==='PERCENT'?`${v.value}%`:money(v.value)}</strong> phí ship{v.maxDiscount>0?`, tối đa ${money(v.maxDiscount)}`:''}.</p>
      {v.minShipping>0&&<p>Cước ship từ {money(v.minShipping)}.</p>}
      <p className="voucher-offer-terms">{(v.services||[]).map(s=>services[s]||s).join(' · ')}<br/>Hết hạn {new Date(v.endsAt).toLocaleString('vi-VN')}. Mỗi tài khoản một lần. Không giảm tiền hàng, COD hoặc phụ thu.</p>
    </article>)}
    {error&&<p role="status">{error}</p>}
    {copied&&<span className="sr-only" role="status">Đã sao chép mã {copied}</span>}
  </div>;
}
