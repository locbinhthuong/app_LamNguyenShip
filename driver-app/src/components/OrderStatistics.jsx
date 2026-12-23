import { useMemo } from 'react';

// Preserve the order statistics shown before the screenshot redesign.
export default function OrderStatistics({ orders, serverStats, loading }) {
  const stats = useMemo(() => {
    const now = new Date();
    const todayStr = now.toDateString();

    // Tính đầu tuần (Thứ 2)
    const currentDay = now.getDay() || 7;
    const weekStart = new Date(now);
    weekStart.setDate(now.getDate() - currentDay + 1);
    weekStart.setHours(0,0,0,0);

    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();

    // Chart Data (7 Days)
    const chartMap = {};
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      let label = d.toLocaleDateString('vi-VN', { weekday: 'short' });
      label = label === 'CN' ? 'CN' : label.replace(/^T/, 'Thứ ');
      chartMap[d.toDateString()] = { label, orders: 0 };
    }

    let dCount = 0, wCount = 0, mCount = 0, yCount = 0;

    orders.forEach(o => {
      if (o.status !== 'COMPLETED') return;
      const oDate = new Date(o.deliveredAt || o.updatedAt || o.createdAt);
      const oDateStr = oDate.toDateString();

      if (chartMap[oDateStr]) chartMap[oDateStr].orders += 1;
      if (oDateStr === todayStr) dCount += 1;
      if (oDate >= weekStart) wCount += 1;
      if (oDate.getMonth() === currentMonth && oDate.getFullYear() === currentYear) mCount += 1;
      if (oDate.getFullYear() === currentYear) yCount += 1;
    });

    return {
      day: serverStats?.dailyOrders != null ? serverStats.dailyOrders : (serverStats?.todayOrders != null ? serverStats.todayOrders : dCount),
      week: serverStats?.weeklyOrders != null ? serverStats.weeklyOrders : wCount,
      month: serverStats?.monthlyOrders != null ? serverStats.monthlyOrders : mCount,
      year: serverStats?.yearlyOrders != null ? serverStats.yearlyOrders : yCount,
      chartData: serverStats?.chartData?.length ? serverStats.chartData.map(c => ({
        label: c.label === 'CN' ? 'CN' : (c.label.startsWith('Thứ') ? c.label : c.label.replace(/^T/, 'Thứ ')),
        orders: c.orders || 0
      })) : Object.values(chartMap)
    };
  }, [orders, serverStats]);

  return <section className="driver-order-statistics" aria-label="Thống kê đơn hàng">
    <h2 className="text-lg font-bold text-slate-800 mb-3">Thống kê đơn hàng</h2>
    {loading ? <p role="status" className="text-sm text-slate-500 py-4">Đang tải thống kê…</p> : <>
        {/* Biểu Đồ Cột 7 Ngày Mới */}
        <div className="bg-white rounded-2xl p-4 border border-slate-200 mb-4 overflow-hidden">
          <h2 className="text-slate-800 font-black mb-4 text-sm tracking-tight text-center">Hoạt Động 7 Ngày Qua</h2>
          <div className="flex items-end justify-between h-32 gap-1 px-1">
             {stats.chartData.map((d, idx) => {
                const maxOrders = Math.max(...stats.chartData.map(c => c.orders), 1);
                const heightPercent = (d.orders / maxOrders) * 100;
                const finalHeight = d.orders > 0 ? Math.max(12, heightPercent) : 2;
                return (
                  <div key={idx} className="flex flex-col items-center flex-1 h-full justify-end relative group">
                    {d.orders > 0 && (
                      <span className="text-[10px] text-blue-600 font-bold whitespace-nowrap mb-1 ">{d.orders}</span>
                    )}
                    <div
                      className={`w-full max-w-[28px] sm:max-w-[40px] rounded-[4px] transition-all duration-500 ${
                        d.orders > 0 ? 'bg-gradient-to-t from-blue-500 to-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.3)]' : 'bg-slate-100'
                      }`}
                      style={{ height: `${finalHeight}%` }}
                    ></div>
                    <div className="text-[10px] font-medium text-slate-500 mt-2 text-center w-full">
                      {d.label}
                    </div>
                  </div>
                );
             })}
          </div>
        </div>

        {/* Khung Thống Kê Nhập Liền / Gạch Ngang Mới */}
        <div className="bg-white rounded-2xl border border-slate-200 flex flex-col mb-4 overflow-hidden divide-y divide-slate-100">
          <div className="flex justify-between items-center p-4 hover:bg-slate-50 transition-colors">
             <span className="text-sm font-bold text-slate-500">Hôm Nay</span>
             <span className="text-lg font-black text-blue-600">{stats.day} Đơn</span>
          </div>
          <div className="flex justify-between items-center p-4 hover:bg-slate-50 transition-colors">
             <span className="text-sm font-bold text-slate-500">Tuần Này</span>
             <span className="text-lg font-black text-blue-600">{stats.week} Đơn</span>
          </div>
          <div className="flex justify-between items-center p-4 hover:bg-slate-50 transition-colors">
             <span className="text-sm font-bold text-slate-500">Tháng Này</span>
             <span className="text-lg font-black text-blue-600">{stats.month} Đơn</span>
          </div>
          <div className="flex justify-between items-center p-4 hover:bg-slate-50 transition-colors">
             <span className="text-sm font-bold text-slate-500">Năm Nay</span>
             <span className="text-lg font-black text-blue-600">{stats.year} Đơn</span>
          </div>
        </div>

    </>}
  </section>;
}
