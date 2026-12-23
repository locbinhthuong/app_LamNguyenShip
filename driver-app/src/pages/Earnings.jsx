import { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { DriverHeader, DriverNav } from '../components/DriverShell';
import DriverRewards from '../components/DriverRewards';
import { getDriverRevenue, requestDebtPayment, requestPayOSLink, getMyDebtDetail, getMyWalletDetail, requestWithdraw, getActiveAnnouncements, getFullImageUrl } from '../services/api';
import { useAuth } from '../context/AuthContext';
import CurrencyInput from '../components/CurrencyInput';
import { Browser } from '@capacitor/browser';
import { BarChart3, Building2, Receipt, Clock, Smartphone, RefreshCw, CheckCircle2, XCircle, TrendingDown, Rocket, Inbox, Wallet, Home as HomeIcon, ClipboardList, AlertCircle, HandCoins, User } from 'lucide-react';

// CẤU HÌNH HIỂN THỊ CẤP HẠNG TUẦN TRÊN APP TÀI XẾ
const SHOW_TIER_FEATURE = true;

const formatCurrency = (amount) => {
  return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(amount || 0);
};

export default function Earnings() {
  const { driver, loadProfile } = useAuth();
  const [stats, setStats] = useState({
    totalFee: 0,
    dailyFee: 0,
    weeklyFee: 0,
    monthlyFee: 0,
    totalDebt: 0,
    totalWalletBonus: 0,
    recentOrders: []
  });
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get('tab') === 'wallet' ? 'wallet' : 'revenue';
  const setActiveTab = tab => setSearchParams({ tab }, { replace: true });
  const [walletError, setWalletError] = useState(''); // 'revenue' | 'wallet' | 'rank'
  const [showBalance, setShowBalance] = useState(false);
  const [timeLeft, setTimeLeft] = useState({ days: 0, hours: 0, minutes: 0 });

  // Đếm ngược thời gian còn lại đến hết tuần (23:59:59 Chủ Nhật VN)
  useEffect(() => {
    const calculateTimeLeft = () => {
      const now = new Date();
      const vnNow = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Ho_Chi_Minh' }));
      const day = vnNow.getDay(); // 0 là Chủ Nhật, 1 là Thứ 2
      const daysUntilSunday = (7 - day) % 7;
      const endOfWeek = new Date(vnNow);
      endOfWeek.setDate(vnNow.getDate() + daysUntilSunday);
      endOfWeek.setHours(23, 59, 59, 999);
      const diff = Math.max(0, endOfWeek.getTime() - vnNow.getTime());

      const d = Math.floor(diff / (1000 * 60 * 60 * 24));
      const h = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
      const m = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
      setTimeLeft({ days: d, hours: h, minutes: m });
    };

    calculateTimeLeft();
    const timer = setInterval(calculateTimeLeft, 60000);
    return () => clearInterval(timer);
  }, []);
  
  // States cho Công Nợ Chi Tiết
  const [debtTransactions, setDebtTransactions] = useState([]);
  const [unpaidDays, setUnpaidDays] = useState([]);
  const [pendingDays, setPendingDays] = useState([]);
  const [selectedDebt, setSelectedDebt] = useState(null);
  
  // States cho Ví Rút / Nạp
  const [walletDetail, setWalletDetail] = useState({ availableBalance: 0, paddingAmount: 0, transactions: [] });
  const [showWithdrawModal, setShowWithdrawModal] = useState(false);
  const [withdrawForm, setWithdrawForm] = useState({ amount: '', bankName: '', accountNumber: '', accountName: '' });
  
  const [loading, setLoading] = useState(true);
  const [showQRModal, setShowQRModal] = useState(false);
  const [isRequesting, setIsRequesting] = useState(false);
  const [paymentQRData, setPaymentQRData] = useState(null);
  const [qrLoading, setQrLoading] = useState(false);
  const [qrError, setQrError] = useState(false);
  const [qrImageLoaded, setQrImageLoaded] = useState(false);
  const [isPayOSError, setIsPayOSError] = useState(false);

  useEffect(() => {
    if (paymentQRData?.url && selectedDebt) {
      // Preload image
      requestAnimationFrame(() => {
        const url = getFullImageUrl(paymentQRData.url);
        const img = new Image();
        img.src = url;
      });
    }
    // Reset error state when modal opens for a new debt
    setIsPayOSError(false);
  }, [paymentQRData, selectedDebt]);

  const handleRequestPayment = async () => {
    if (!selectedDebt || isRequesting) return;
    try {
      setIsRequesting(true);
      const res = await requestPayOSLink(selectedDebt.amount, selectedDebt.date);
      if (res.success && res.checkoutUrl) {
        await Browser.open({ url: res.checkoutUrl, presentationStyle: 'fullscreen' });
        Browser.addListener('browserFinished', () => {
          fetchEarnings();
        });
      }
    } catch (error) {
      if (error?.response?.data?.fallbackAllowed === true) {
         setIsPayOSError(true);
      }
      const msg = error?.response?.data?.message || 'PayOS hiện đang bảo trì. Vui lòng thử lại sau!';
      
      // Delay alert 100ms để React kịp render màn hình QR thủ công trước khi bị alert chặn
      setTimeout(() => {
        alert('❌ ' + msg);
      }, 100);
    } finally {
      setIsRequesting(false);
    }
  };

  const handleManualRequestPayment = async () => {
    if (!selectedDebt || isRequesting) return;
    try {
      setIsRequesting(true);
      const res = await requestDebtPayment(selectedDebt.amount, selectedDebt.date);
      if (res.success) {
        alert('✅ Đã gửi yêu cầu bù điểm. Vui lòng chờ Kế toán duyệt!');
        setShowQRModal(false);
        fetchEarnings();
      }
    } catch (error) {
      alert('❌ ' + (error.response?.data?.message || 'Lỗi gửi yêu cầu bù điểm'));
    } finally {
      setIsRequesting(false);
    }
  };

  const fetchEarnings = useCallback(async () => {
    try {
      setLoading(true);
      setWalletError('');
      
      const [resRev, resDebt, resWallet, resTerms] = await Promise.all([
        getDriverRevenue(),
        getMyDebtDetail().catch(() => ({ success: false })),
        getMyWalletDetail().catch(() => ({ success: false })),
        getActiveAnnouncements().catch(() => ({ success: false, data: [] }))
      ]);

      if (resRev.success && resRev.data) {
        setStats(resRev.data);
      }
      if (resDebt.success && resDebt.data) {
        setDebtTransactions(resDebt.data.transactions || []);
        setUnpaidDays(resDebt.data.unpaidDays || []);
        setPendingDays(resDebt.data.pendingDays || []);
      }
      if (resWallet.success && resWallet.data) {
        setWalletDetail(resWallet.data);
      } else {
        setWalletError('Không thể tải số dư ví. Vui lòng thử lại.');
      }
      if (resTerms.success && resTerms.data) {
        const qrInfo = resTerms.data.find(item => item.type === 'PAYMENT_QR');
        if (qrInfo) setPaymentQRData(qrInfo);
      }
    } catch (error) {
      setWalletError('Không thể tải dữ liệu điểm thưởng. Vui lòng thử lại.');
      console.error('Lỗi lấy dữ liệu thu nhập:', error);
    } finally {
      setLoading(false);
    }
  }, []);

  const handleWithdrawSubmit = async (e) => {
    e.preventDefault();
    if (isRequesting) return;
    const amount = Number(withdrawForm.amount);
    if (!Number.isFinite(amount) || amount < 50000 || amount > Number(walletDetail.availableBalance || 0)) {
      alert('Số tiền phải từ 50.000 đ và không vượt quá số dư khả dụng.');
      return;
    }
    try {
      setIsRequesting(true);
      const res = await requestWithdraw(withdrawForm.amount, withdrawForm.bankName, withdrawForm.accountNumber, withdrawForm.accountName);
      if (res.success) {
        alert('Đã gửi Yêu Cầu Đổi Điểm thành công! Vui lòng chờ Admin duyệt vào sáng mai.');
        setShowWithdrawModal(false);
        setWithdrawForm({ amount: '', bankName: '', accountNumber: '', accountName: '' });
        fetchEarnings(); // Refresh
      }
    } catch (error) {
      alert(error.response?.data?.message || 'Lỗi gửi yêu cầu đổi điểm');
    } finally {
      setIsRequesting(false);
    }
  };

  useEffect(() => {
    fetchEarnings();
    loadProfile();
    const handleRefresh = () => {
      fetchEarnings();
      loadProfile();
    };
    window.addEventListener('refresh_data', handleRefresh);
    return () => window.removeEventListener('refresh_data', handleRefresh);
  }, [fetchEarnings, loadProfile]);

  useEffect(() => {
    const handleWalletUpdated = () => fetchEarnings();
    const handleDebtUpdated = () => {
      alert('⚠️ Sổ Đen Của Bạn Vừa Được Admin Điều Chỉnh!');
      fetchEarnings();
    };
    const handleTierUpdated = () => {
      loadProfile();
      fetchEarnings();
    };

    window.addEventListener('driver_wallet_updated', handleWalletUpdated);
    window.addEventListener('driver_debt_updated', handleDebtUpdated);
    window.addEventListener('driver_tier_upgraded_event', handleTierUpdated);
    window.addEventListener('driver_weekly_reset_event', handleTierUpdated);
    window.addEventListener('driver_updated', handleTierUpdated);
    return () => {
      window.removeEventListener('driver_wallet_updated', handleWalletUpdated);
      window.removeEventListener('driver_debt_updated', handleDebtUpdated);
      window.removeEventListener('driver_tier_upgraded_event', handleTierUpdated);
      window.removeEventListener('driver_weekly_reset_event', handleTierUpdated);
      window.removeEventListener('driver_updated', handleTierUpdated);
    };
  }, [fetchEarnings, loadProfile]);

  return (
    <div className="driver-redesign min-h-screen">
      <DriverHeader />
      <div className="driver-content pb-0">
        <h1 className="driver-page-title">{activeTab === 'revenue' ? 'THỐNG KÊ DOANH THU' : 'Tài khoản · Điểm thưởng'}</h1>
        <div className="driver-tabs" role="tablist" aria-label="Doanh thu và tài khoản">
          <button role="tab" aria-selected={activeTab === 'revenue'} onClick={() => setActiveTab('revenue')}><BarChart3 size={16} />Doanh thu</button>
          <button role="tab" aria-selected={activeTab === 'wallet'} onClick={() => setActiveTab('wallet')}><Wallet size={16} />Tài khoản</button>
        </div>
        {activeTab === 'revenue' && <section className="driver-card driver-revenue-today" aria-label="Doanh thu hôm nay">
          <span>Doanh thu hôm nay</span>
          <strong>{formatCurrency(stats.dailyFee)}</strong>
        </section>}
      </div>
      <main className="driver-content">
        {/* ===================== TAB 1: BÁO CÁO DOANH THU & NỢ ===================== */}
        {activeTab === 'revenue' && (
          <div className="animate-in fade-in slide-in-from-left-4 duration-300">
            {/* Lịch Sử Cuốc Xe Mới Nhất chuyển lên Tab ví hoặc giữ ở đây? Giữ ở đây hoặc dưới list Nợ */}
            {/* Biểu Đồ Cột 7 Ngày (Chuyển lên trên cùng) */}
        {stats.chartData && stats.chartData.length > 0 && (
          <div className="rounded-2xl bg-surface-50/80 border border-surface-200 p-4 mb-4 mt-3">
            <h2 className="text-surface-800 font-bold mb-4 text-sm">Thống Kê Điểm Thưởng Tuần</h2>
            <div className="flex items-end justify-between h-48 gap-1 px-1">
              {stats.chartData.map((d, idx) => {
                const maxFee = Math.max(...stats.chartData.map(c => c.fee));
                const heightPercent = maxFee > 0 ? (d.fee / maxFee) * 100 : 0;
                // Nếu có cước thì min cao là 12%, nếu không có cước thì cao 2% để làm nền xám
                const finalHeight = d.fee > 0 ? Math.max(12, heightPercent) : 2;
                
                // Format text hiển thị đẹp mắt (Bỏ số lẻ)
                const feeText = d.fee >= 1000000 
                  ? (d.fee / 1000000).toFixed(1).replace('.0', '') + 'M' 
                  : d.fee > 0 ? Math.round(d.fee / 1000) + 'k' : '';

                return (
                  <div key={idx} className="flex flex-col items-center flex-1 h-full justify-end relative group">
                    
                    {/* Chữ hiển thị Tiền Mọc lên trên Cột */}
                    {d.fee > 0 && (
                      <div className="flex flex-col items-center mb-1 ">
                        <span className="text-[10px] text-brand-600 font-bold whitespace-nowrap">{feeText}</span>
                      </div>
                    )}

                    {/* Cái Cột Phép Thuật */}
                    <div 
                      className={`w-full max-w-[28px] sm:max-w-[40px] rounded-[4px] transition-all duration-1000 ${
                        d.fee > 0 ? 'bg-brand-600 group-hover:bg-brand-700' : 'bg-surface-100'
                      }`}
                      style={{ height: `${finalHeight}%` }}
                    ></div>

                    {/* Tên Ngày ở Dưới Cùng */}
                    <div className="text-[10px] font-medium text-surface-500 mt-2 text-center w-full">
                      {d.label}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Thống kê 2 cột */}
        <div className="grid grid-cols-2 gap-4 mb-4">
          <div className="rounded-2xl bg-surface-50/80 border border-surface-200 p-4">
            <p className="text-xs text-brand-600 mb-1 font-semibold">Tuần này</p>
            <p className="text-lg font-bold text-green-700 break-words">{formatCurrency(stats.weeklyFee)}</p>
          </div>
          <div className="rounded-2xl bg-surface-50/80 border border-surface-200 p-4">
            <p className="text-xs text-brand-600 mb-1 font-semibold">Tháng này</p>
            <p className="text-lg font-bold text-green-700 break-words">{formatCurrency(stats.monthlyFee)}</p>
          </div>
        </div>
        
        {/* Thu Nhập Cả Tháng */}
        <div className="rounded-2xl bg-surface-100 border border-surface-200 p-4 mb-8 text-center shadow-sm">
          <p className="text-xs text-brand-600 font-semibold mb-1">Tổng Điểm Tích Lũy Từ Trước Đến Nay</p>
          <p className="text-2xl font-black text-green-700 ">{formatCurrency(stats.totalFee)}</p>
        </div>


            {/* Vùng Thanh Toán Nợ Chi Tiết (Nằm Dưới Cùng) */}
            <h2 className="text-surface-800 font-bold mb-3 px-1 text-sm uppercase tracking-wide">ĐIỂM TRỪ CẦN BÙ</h2>
            {unpaidDays.length === 0 ? (
               <div className="bg-surface-50 border border-surface-200 p-4 rounded-xl text-center text-brand-700 font-semibold mb-6 flex items-center justify-center gap-2">
                  <CheckCircle2 size={20} /> Bạn không có điểm trừ cũ nào cần bù!
               </div>
            ) : (
               unpaidDays.map((debt, i) => {
                 const isPending = pendingDays.includes(debt.date);
                 return (
                 <div key={i} className="rounded-2xl bg-surface-50/80 border border-surface-200 p-4 mb-4 flex flex-col">
                   <div className="flex items-center justify-between mb-3">
                     <div>
                       <p className="text-xs text-surface-500 mb-1 font-semibold flex items-center gap-1">
                         <span>Điểm Trừ Ngày: {new Date(debt.date).toLocaleDateString('vi-VN')}</span>
                       </p>
                       <p className="text-xl font-black text-red-600 ">{formatCurrency(debt.amount)}</p>
                     </div>
                     <div className="h-10 w-10 bg-red-50 text-red-600 rounded-xl flex items-center justify-center text-lg">
                       <Receipt size={20} />
                     </div>
                   </div>
                   
                   <button
                     onClick={() => {
                        setSelectedDebt(debt);
                        setQrImageLoaded(false);
                        setQrError(false);
                        setShowQRModal(true);
                     }}
                     className={`w-full font-bold py-3 px-4 rounded-xl flex items-center justify-center gap-2 transition-all shadow-sm active:scale-[0.98] ${isPending ? 'bg-amber-500 hover:bg-amber-600 text-white' : 'bg-brand-600 hover:bg-brand-700 text-white'}`}
                   >
                     {isPending ? <><Clock size={18} /> Thanh toán dở dang - Tiếp tục thanh toán</> : <><Smartphone size={18} /> Chọn Bù Điểm Khung Này</>}
                   </button>
                 </div>
               )})
            )}

            {/* Chi tiết từng ngày - Lịch sử cấn nợ (Công nợ theo dòng thời gian) */}
            <div className="flex justify-between items-center mt-6 mb-3 px-1">
              <h2 className="text-surface-800 font-bold">Lịch Sử Bù Điểm</h2>
              <button
                onClick={fetchEarnings} 
                className="text-xs bg-surface-100 text-brand-700 hover:bg-brand-200 px-3 py-1.5 rounded-lg font-bold flex items-center gap-1 transition-colors"
              >
                <RefreshCw size={14} /> Tải Lại Mới
              </button>
            </div>
            {loading ? (
                <div className="flex justify-center p-4">
                  <div className="w-6 h-6 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
                </div>
            ) : debtTransactions.length === 0 ? (
                <div className="bg-surface-50 p-4 rounded-xl text-center text-surface-500 text-sm">Chưa có lịch sử phát sinh điểm trừ</div>
            ) : (
                <div className="space-y-3 mb-6 max-h-80 overflow-y-auto pr-1">
                  {debtTransactions.map((dtx) => {
                     let icon = <CheckCircle2 size={16} />;
                     let title = 'Cộng Vào Ví Điểm';
                     let colorClass = 'text-emerald-600';
                     let amountClass = dtx.amount > 0 ? 'text-red-500' : 'text-emerald-500';
                     let bgClass = 'bg-white';

                     if (dtx.type === 'PENALTY') {
                        icon = <AlertCircle size={16} />;
                        title = 'Trừ Điểm Hệ Thống';
                        colorClass = 'text-red-600';
                     } else if (dtx.type === 'FEE_DEDUCTION') {
                        icon = <Receipt size={16} />;
                        title = 'Phí Chiết Khấu Đơn Hàng';
                        colorClass = 'text-red-600';
                        amountClass = 'text-red-500';
                     } else if (dtx.status === 'REJECTED') {
                        icon = <XCircle size={16} />;
                        title = 'Admin Từ Chối Nhận';
                        colorClass = 'text-red-600';
                        amountClass = 'text-surface-400 line-through';
                        bgClass = 'bg-red-50/70 border-red-200';
                     } else if (dtx.status === 'PENDING') {
                        icon = <Clock size={16} />;
                        title = dtx.payosOrderCode ? 'Đang Chờ Bank Xác Nhận (Tự Động)' : 'Đang Chờ Kế Toán Duyệt';
                        colorClass = 'text-amber-600';
                        amountClass = 'text-amber-600';
                     }

                     return (
                     <div key={dtx._id} className={`${bgClass} border text-sm border-surface-200 p-3 rounded-xl flex justify-between items-center`}>
                       <div>
                          <p className={`font-semibold flex items-center gap-1.5 ${colorClass}`}>
                             <span>{icon}</span> {title}
                          </p>
                          <p className="text-surface-500 text-xs mt-0.5 pr-2" style={{ maxWidth: '200px', wordBreak: 'break-word' }}>{dtx.description}</p>
                          <p className="text-surface-400 text-[10px] mt-0.5">{new Date(dtx.createdAt).toLocaleString('vi-VN')}</p>
                       </div>
                       <div className="text-right">
                          <p className={`font-black ${amountClass}`}>
                            {dtx.amount > 0 && dtx.status !== 'REJECTED' ? '+' : ''}{formatCurrency(dtx.amount)}
                          </p>
                       </div>
                     </div>
                  )})}
                </div>
            )}

        </div>
        )}

      {/* ===================== TAB 2: QUỸ ĐỐI TÁC (WALLET) ===================== */}
      {activeTab === 'wallet' && <DriverRewards wallet={walletDetail} stats={stats} loading={loading} error={walletError} onWithdraw={() => setShowWithdrawModal(true)} onRefresh={fetchEarnings} />}
      </main>
      <DriverNav />

      {/* Modal QR Code Thanh Toán Động VietQR */}
      {showQRModal && activeTab === 'revenue' && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl w-full max-w-sm shadow-sm max-h-[90dvh] overflow-y-auto animate-in zoom-in-95 duration-200 flex flex-col">
            <div className="driver-modal-heading p-4 flex justify-between items-center">
              <div>
                 <h3 className="font-bold text-lg">Mã QR Bù Điểm</h3>
                 <p className="text-surface-600 text-xs mt-1 truncate">Bank: {paymentQRData?.title || 'MB'} • {paymentQRData?.videoUrl || 'NGUYEN LAM NGUYEN'}</p>
              </div>
              <button onClick={() => setShowQRModal(false)} className="w-8 h-8 flex items-center justify-center rounded-full bg-black/20 hover:bg-black/30 transition-colors">
                ✕
              </button>
            </div>
            
            <div className="p-6 flex flex-col items-center justify-center bg-surface-50 relative">
              <div className="mb-4 text-center">
                <p className="text-sm font-semibold text-surface-500 mb-1">Bù Điểm Khung {new Date(selectedDebt?.date).toLocaleDateString('vi-VN')}</p>
                <div className="text-3xl font-black text-brand-600 tabular-nums tracking-tight bg-surface-100 px-4 py-2 rounded-2xl border-2 border-surface-200 border-dashed inline-block">
                  {formatCurrency(selectedDebt?.amount)}
                </div>
              </div>

              {!isPayOSError ? (
                <>
                  <div className="bg-surface-50 border border-surface-200 rounded-xl p-3 w-full space-y-2 mb-4">
                     <div className="flex justify-between text-xs font-semibold">
                        <span className="text-surface-500">Mã giao dịch:</span>
                        <span className="text-brand-700 bg-surface-100 px-2 py-0.5 rounded uppercase">{driver?.driverCode || 'N/A'}</span>
                     </div>
                     <div className="flex justify-between text-[11px] font-medium text-surface-500">
                        <p className="text-center w-full">Hệ thống sẽ chuyển hướng bạn sang trang thanh toán tự động của PayOS.</p>
                     </div>
                  </div>

                  <button
                    onClick={handleRequestPayment}
                    disabled={isRequesting}
                    className="w-full bg-brand-600 hover:bg-brand-700 text-white font-bold py-3.5 px-4 rounded-xl flex items-center justify-center gap-2 transition-all shadow-sm active:scale-[0.98] disabled:opacity-70 disabled:active:scale-100"
                  >
                    {isRequesting ? (
                      <span className="animate-spin text-xl"><RefreshCw size={20}/></span>
                    ) : (
                      <>
                        <HandCoins size={20} /> THANH TOÁN QUA PAYOS
                      </>
                    )}
                  </button>
                </>
              ) : (
                <>
                  <div className="relative w-full max-w-[200px] aspect-square bg-white rounded-2xl p-2 shadow-inner border-2 border-surface-100 flex items-center justify-center mb-4">
                    {qrLoading && !qrImageLoaded && (
                      <div className="absolute inset-0 flex items-center justify-center bg-white rounded-xl z-10">
                         <div className="animate-spin text-brand-500"><RefreshCw size={24}/></div>
                      </div>
                    )}
                    {qrError ? (
                       <div className="absolute inset-0 flex flex-col items-center justify-center bg-surface-50 rounded-xl z-10 text-surface-400">
                          <AlertCircle size={32} className="mb-2 text-rose-400"/>
                          <p className="text-xs text-center px-4">Không thể tải QR.<br/>Vui lòng nhập tay.</p>
                       </div>
                    ) : (
                      <img 
                        src={`https://img.vietqr.io/image/${paymentQRData?.title || 'MB'}-${paymentQRData?.content || '0857986911'}-compact2.jpg?amount=${Math.round(selectedDebt?.amount || 0)}&addInfo=${encodeURIComponent('THANHTOANNO ' + (driver?.driverCode || '') + ' ' + (selectedDebt?.date || ''))}&accountName=${encodeURIComponent(paymentQRData?.videoUrl || 'NGUYEN LAM NGUYEN')}`} 
                        alt="QR Code" 
                        className={`w-full h-full object-contain rounded-xl transition-opacity duration-300 ${qrImageLoaded ? 'opacity-100' : 'opacity-0'}`}
                        onLoad={() => { setQrLoading(false); setQrImageLoaded(true); }}
                        onError={() => { setQrLoading(false); setQrError(true); }}
                      />
                    )}
                  </div>
                  
                  <div className="bg-amber-50 border border-amber-100 rounded-xl p-3 w-full space-y-2 mb-4">
                     <p className="text-[11px] font-medium text-amber-700 text-center leading-relaxed">
                        Hệ thống tự động đang bảo trì. Bạn vui lòng quét mã QR trên và bấm nút xác nhận bên dưới sau khi đã chuyển khoản thành công.
                     </p>
                  </div>

                  <button
                    onClick={handleManualRequestPayment}
                    disabled={isRequesting}
                    className="w-full bg-brand-600 hover:bg-brand-700 text-white font-bold py-3.5 px-4 rounded-xl flex items-center justify-center gap-2 transition-all shadow-sm active:scale-[0.98] disabled:opacity-70 disabled:active:scale-100"
                  >
                    {isRequesting ? (
                      <span className="animate-spin text-xl"><RefreshCw size={20}/></span>
                    ) : (
                      <>
                        <CheckCircle2 size={20} /> ĐÃ CHUYỂN KHOẢN - GỬI YÊU CẦU
                      </>
                    )}
                  </button>
                </>
              )}

            </div>
          </div>
        </div>
      )}

      {/* Modal Form Nhập Rút Tiền Ví */}
      {showWithdrawModal && activeTab === 'wallet' && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 animate-in fade-in duration-200">
           <form onSubmit={handleWithdrawSubmit} className="bg-white rounded-2xl w-full max-w-sm shadow-sm max-h-[90dvh] overflow-y-auto animate-in zoom-in-95 duration-200">
              <div className="driver-modal-heading p-4 flex justify-between items-center">
                  <h3 className="font-bold text-lg">Yêu Cầu Đổi Điểm</h3>
                  <button type="button" onClick={() => setShowWithdrawModal(false)} className="w-8 h-8 rounded-full bg-black/20 hover:bg-black/30">✕</button>
              </div>
              <div className="p-6 space-y-4">
                  <div>
                    <label className="text-xs font-bold text-surface-500 block mb-1">Số lượng quy đổi (Tối đa {formatCurrency(walletDetail.availableBalance)})</label>
                    <CurrencyInput 
                      name="amount"
                      required
                      placeholder="VD: 100.000"
                      className="w-full border-2 border-surface-200 focus:border-emerald-500 rounded-xl px-4 py-3 text-lg font-bold outline-none transition-colors"
                      value={withdrawForm.amount} onChange={e => setWithdrawForm({...withdrawForm, amount: e.target.value})}
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-surface-500 block mb-1">Ngân hàng (Tên NGÂN HÀNG)</label>
                    <input 
                      type="text" required placeholder="VD: MBBank, Vietcombank..."
                      className="w-full border-2 border-surface-200 focus:border-emerald-500 rounded-xl px-4 py-2.5 outline-none font-medium uppercase"
                      value={withdrawForm.bankName} onChange={e => setWithdrawForm({...withdrawForm, bankName: e.target.value.toUpperCase()})}
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-surface-500 block mb-1">Số Tài Khoản</label>
                    <input 
                      type="text" required placeholder="Chỉ nhập số" inputMode="numeric"
                      className="w-full border-2 border-surface-200 focus:border-emerald-500 rounded-xl px-4 py-2.5 outline-none font-medium text-lg"
                      value={withdrawForm.accountNumber} onChange={e => setWithdrawForm({...withdrawForm, accountNumber: e.target.value.replace(/\D/g, '')})}
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-surface-500 block mb-1">Tên Người Thụ Hưởng</label>
                    <input 
                      type="text" required placeholder="TÊN KHÔNG DẤU"
                      className="w-full border-2 border-surface-200 focus:border-emerald-500 rounded-xl px-4 py-2.5 outline-none uppercase font-bold"
                      value={withdrawForm.accountName} onChange={e => setWithdrawForm({...withdrawForm, accountName: e.target.value.toUpperCase()})}
                    />
                  </div>
                  
                  <button
                    type="submit"
                    disabled={isRequesting}
                    className="w-full bg-brand-600 hover:bg-brand-700 text-white font-black text-lg py-4 px-4 rounded-xl shadow-sm mt-2 disabled:opacity-50"
                  >
                    {isRequesting ? 'Đang gửi...' : 'Xác Nhận Đặt Lệnh'}
                  </button>
              </div>
           </form>
        </div>
      )}
    </div>
  );
}
