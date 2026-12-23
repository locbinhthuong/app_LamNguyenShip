import { Banknote, Gift, RefreshCw, Clock, Wallet, ArrowDownLeft, Inbox } from 'lucide-react';
import { TetBanner } from './DriverShell';
import { money } from '../utils/orderPresentation';

const vnDay = (value) => new Date(value).toLocaleDateString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' });

export default function DriverRewards({ wallet, stats, loading, error, onWithdraw, onRefresh }) {
  const transactions = wallet.transactions || [];
  const available = Number(wallet.availableBalance || 0);
  const completed = Number(stats.dailyOrders ?? stats.todayOrders ?? 0);
  // These are the existing daily KPI thresholds in orderController.completeOrder.
  const target = completed < 17 ? 17 : 25;
  const today = vnDay(new Date());
  const todayBonus = transactions.filter(tx => tx.status === 'SUCCESS' && ['BONUS', 'DEPOSIT'].includes(tx.type) && Number(tx.amount) > 0 && vnDay(tx.createdAt) === today).reduce((sum, tx) => sum + Number(tx.amount), 0);
  return <>
    <section className="driver-card driver-wallet-card">
      <div className="driver-section-heading"><h2>Số dư khả dụng</h2><span className={`driver-badge ${available >= 50000 && !error ? 'status-completed' : ''}`}>{error ? 'Chưa cập nhật' : available >= 50000 ? 'Sẵn sàng rút' : 'Điểm tích lũy'}</span></div>
      <p className="driver-wallet-balance">{loading ? 'Đang tải…' : error ? '—' : money(available)}</p>
      {!error && <p className="driver-help">Điểm cộng vào ví hôm nay: <strong className="driver-accent">+{money(todayBonus)}</strong></p>}
      {wallet.pendingAmount > 0 && <p className="driver-help">Đang chờ duyệt: {money(wallet.pendingAmount)}</p>}
      <button className="driver-primary" onClick={onWithdraw} disabled={loading || Boolean(error) || available < 50000}><Banknote size={18} />Rút tiền về ngân hàng</button>
      <p className="driver-help text-center">Tối thiểu 50.000 đ. Yêu cầu cần được duyệt.</p>
    </section>
    {error && <div className="driver-error" role="alert">{error} <button className="underline" onClick={onRefresh}>Thử lại</button></div>}
    <TetBanner compact><div className="driver-reward-progress"><div className="driver-section-heading"><h2 className="flex items-center gap-2"><Gift size={18} className="driver-accent" />Thưởng mốc đơn</h2><span className="driver-accent">{completed} / {target} đơn</span></div><div className="driver-progress-track" role="progressbar" aria-label="Tiến độ mốc đơn hôm nay" aria-valuemin={0} aria-valuemax={target} aria-valuenow={Math.min(completed, target)}><span style={{ width: `${Math.min(100, completed / target * 100)}%` }} /></div><div className="driver-reward-milestones"><div><small>Đơn thứ 17–24</small><strong>+1.000 đ / đơn</strong></div><div><small>Từ đơn thứ 25</small><strong>+2.000 đ / đơn</strong></div></div><p className="driver-help">Mốc tính theo đơn hoàn thành trong ngày, giờ Việt Nam.</p></div></TetBanner>
    <div className="driver-section-heading mt-5"><h2>Biến động ví</h2><button onClick={onRefresh} disabled={loading} className="driver-secondary" aria-label="Làm mới điểm thưởng"><RefreshCw size={15} />Làm mới</button></div>
    {loading ? <div role="status" aria-label="Đang tải điểm thưởng" className="driver-skeleton" /> : !error && transactions.length === 0 ? <div className="driver-card driver-empty"><span className="driver-empty-icon"><Inbox size={26} /></span><h2>Chưa có giao dịch</h2><p className="driver-help">Thưởng và yêu cầu rút tiền sẽ hiển thị tại đây.</p></div> : <div className="driver-card driver-wallet-transactions">{transactions.map(tx => {
      const pending = tx.status === 'PENDING';
      const rejected = tx.type === 'WITHDRAW_REJECT' || tx.status === 'REJECTED';
      const withdrawal = tx.type?.startsWith('WITHDRAW');
      const label = rejected ? 'Yêu cầu rút đã bị từ chối' : withdrawal ? (pending ? 'Yêu cầu rút tiền' : `Rút về ${tx.bankInfo?.bankName || 'ngân hàng'}`) : tx.description || 'Điểm thưởng';
      const Icon = pending ? Clock : withdrawal ? ArrowDownLeft : tx.type === 'BONUS' ? Gift : Wallet;
      return <article className="driver-wallet-transaction" key={tx._id}><span className="driver-success-icon"><Icon size={20} /></span><div><strong>{label}</strong><small>{new Date(tx.createdAt).toLocaleString('vi-VN')}{pending ? ' · Chờ duyệt' : rejected ? ' · Không trừ số dư' : ''}</small></div><b className={Number(tx.amount) > 0 ? 'driver-success-text' : ''}>{rejected ? 'Đã từ chối' : `${Number(tx.amount) > 0 ? '+' : ''}${money(tx.amount)}`}</b></article>;
    })}</div>}
  </>;
}
