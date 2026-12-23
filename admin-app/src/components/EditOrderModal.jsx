import { batchTotals, orderSettlement } from '../../../shared/orderSettlement.mjs';
import { useState, useEffect } from 'react';
import CurrencyInput from './CurrencyInput';
import api from '../services/api';

export default function EditOrderModal({ isOpen, onClose, order, onSave }) {
  const [drivers, setDrivers] = useState([]);
  const [formData, setFormData] = useState({
    customerName: '',
    customerPhone: '',
    pickupPhone: '',
    senderPhone: '',
    senderName: '',
    receiverName: '',
    receiverPhone: '',
    receiverPhone2: '',
    pickupAddress: '',
    deliveryAddress: '',
    codAmount: 0,
    deliveryFee: 0,
    extraSurcharge: 0,
    bankName: '',
    bankAccount: '',
    bankAccountName: '',
    transactionAmount: 0,
    note: '',
    driverReminder: '',
    packageDescription: '',
    adminBonus: 0,
    forceAssignDriverId: '',
    commissionRate: null,
    items: '',
    scheduledPublishAt: '',
    batchedDeliveries: [],
    feePaidBy: 'RECEIVER',
    autoAssignNearest: true
  });

  useEffect(() => {
    if (isOpen) {
      api.get('/api/drivers?status=active')
        .then(res => {
          if (res.data?.success) {
            setDrivers(res.data.data);
          }
        })
        .catch(console.error);
    }
  }, [isOpen]);

  useEffect(() => {
    if (order) {
      setFormData({
        customerName: order.customerName || '',
        customerPhone: order.customerPhone || '',
        pickupPhone: order.pickupPhone || order.senderPhone || '',
        senderPhone: order.senderPhone || '',
        senderName: order.senderName || '',
        receiverName: order.receiverName || '',
        receiverPhone: order.receiverPhone || order.customerPhone || '',
        receiverPhone2: order.receiverPhone2 || '',
        pickupAddress: order.pickupAddress || '',
        deliveryAddress: order.deliveryAddress || '',
        codAmount: order.codAmount || 0,
        deliveryFee: order.deliveryFee || 0,
        extraSurcharge: order.extraSurcharge || 0,
        bulkyFee: order.packageDetails?.bulkyFee || 0,
        surcharge: order.rideDetails?.surcharge || 0,
        vehicleClass: order.rideDetails?.vehicleClass || '',
        bankName: order.financialDetails?.bankName || '',
        bankAccount: order.financialDetails?.bankAccount || '',
        bankAccountName: order.financialDetails?.bankAccountName || '',
        transactionAmount: order.financialDetails?.transactionAmount || 0,
        note: order.note || '',
        driverReminder: order.driverReminder || '',
        packageDescription: order.packageDetails?.description || '',
        adminBonus: order.adminBonus || 0,
        forceAssignDriverId: order.assignedTo?._id || order.assignedTo || '',
        commissionRate: order.commissionRate || null,
        items: order.items ? order.items.join('\n') : '',
        scheduledPublishAt: order.scheduledPublishAt ? new Date(new Date(order.scheduledPublishAt).getTime() - (new Date().getTimezoneOffset() * 60000)).toISOString().slice(0, 16) : '',
        batchedDeliveries: order.batchedDeliveries || [],
        feePaidBy: order.feePaidBy || 'RECEIVER',
        autoAssignNearest: order.autoAssignNearest !== undefined ? Boolean(order.autoAssignNearest) : true
      });
    }
  }, [order]);

  if (!isOpen || !order) return null;

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: ['codAmount', 'deliveryFee', 'adminBonus', 'bulkyFee', 'surcharge', 'extraSurcharge', 'transactionAmount'].includes(name) ? Number(value) : value
    }));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (formData.scheduledPublishAt && formData.deliveryFee === 0) {
       const confirmSchedule = window.confirm('Thông tin đơn có vẻ chưa đầy đủ (Cước xe đang là 0đ). Bạn có chắc chắn muốn Hẹn Giờ Lên Đơn không? \n\n(Bạn có thể sửa lại thông tin trước hoặc sau khi đơn được treo lên)');
       if (!confirmSchedule) return;
    }
    const payload = {
      ...formData,
      items: formData.items ? formData.items.split('\n').filter(i => i.trim()) : [],
      autoAssignNearest: formData.forceAssignDriverId ? false : formData.autoAssignNearest
    };
    onSave(order._id, payload);
  };

  const pickupLink = order.pickupCoordinates?.lat 
    ? `https://www.google.com/maps/search/?api=1&query=${order.pickupCoordinates.lat},${order.pickupCoordinates.lng}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(formData.pickupAddress)}`;

  const deliveryLink = order.deliveryCoordinates?.lat
    ? `https://www.google.com/maps/search/?api=1&query=${order.deliveryCoordinates.lat},${order.deliveryCoordinates.lng}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(formData.deliveryAddress)}`;

  const handleBatchedChange = (index, field, value) => {
    setFormData(prev => {
      const updated = [...prev.batchedDeliveries];
      updated[index] = { ...updated[index], [field]: value };
      
      return { ...prev, batchedDeliveries: updated, ...batchTotals(updated) };
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
      <div className="bg-white w-full max-w-xl rounded-2xl shadow-2xl p-6 overflow-y-auto max-h-[90vh]">
        <div className="flex justify-between items-center mb-6">
          <h2 className="text-xl font-bold text-slate-800 flex items-center gap-2">
            Cập nhật Đơn #{order.orderCode || order._id.slice(-8)}
            {order.serviceType === 'DAT_XE' && (
               <span className="text-xs font-bold bg-emerald-100 text-emerald-700 px-2 py-1 rounded-full whitespace-nowrap">
                 {order.subServiceType === 'XE_OM' ? '🛵 XE ÔM' : order.subServiceType === 'LAI_HO_XE_MAY' ? '🔑 LÁI HỘ (MÁY)' : order.subServiceType === 'LAI_HO_OTO' ? '🚗 LÁI HỘ (Ô TÔ)' : '🛵 ĐẶT XE'}
               </span>
            )}
            {order.serviceType === 'DIEU_PHOI' && (
               <span className="text-xs font-bold bg-blue-100 text-blue-700 px-2 py-1 rounded-full whitespace-nowrap">
                 {order.subServiceType === 'NAP_TIEN' ? '🏦 NẠP TIỀN' : order.subServiceType === 'RUT_TIEN' ? '💵 RÚT TIỀN' : 'ĐIỀU PHỐI'}
               </span>
            )}
            {order.serviceType === 'DON_GHEP' && (
               <span className="text-xs font-bold bg-purple-100 text-purple-700 px-2 py-1 rounded-full whitespace-nowrap">📦 ĐƠN GHÉP</span>
            )}
          </h2>
          <button onClick={onClose} className="text-slate-400 hover:text-red-500 rounded-lg p-2 bg-slate-100 font-bold">✕ Đóng</button>
        </div>
        
        <form onSubmit={handleSubmit} className="space-y-4">
          
          {/* KHỐI 0: ĐIỀU PHỐI TÀI XẾ */}
          <div className="bg-purple-50 p-3 rounded-xl border border-purple-200 relative overflow-hidden">
             <div className="absolute -right-2 -top-2 text-6xl opacity-5">🎯</div>
             <label className="block text-xs font-bold text-purple-700 uppercase mb-2 tracking-wider relative z-10">
               👨‍✈️ ĐIỀU PHỐI / GÁN TÀI XẾ MỚI
             </label>
             <select 
                  name="assignOption" 
                  value={formData.forceAssignDriverId ? `${formData.forceAssignDriverId}|` : `|${formData.commissionRate == null ? '' : formData.commissionRate}`}
                  onChange={(e) => {
                     const [driverId, rate] = e.target.value.split('|');
                     setFormData(prev => ({
                       ...prev, 
                       forceAssignDriverId: driverId, 
                       commissionRate: rate ? Number(rate) : null
                     }));
                  }} 
                  className="w-full rounded-lg border border-purple-300 p-2.5 text-sm bg-white focus:border-purple-500 focus:ring-2 focus:ring-purple-200 focus:outline-none font-medium relative z-10 appearance-none"
               >
                  <option value="|">-- Đơn tự do (Mặc định - Tất cả tài xế) --</option>
                  <option value="|15">-- Đơn tự do (Chỉ dành cho Tài xế 15%) --</option>
                  <option value="|20">-- Đơn tự do (Chỉ dành cho Tài xế 20%) --</option>
                  {drivers.sort((a,b) => (b.isOnline ? 1 : 0) - (a.isOnline ? 1 : 0)).map(d => (
                    <option key={d._id} value={`${d._id}|`}>
                      {d.isOnline ? '🟢 [ONLINE]' : '🔴 [OFFLINE]'} - {d.name} ({d.phone})
                    </option>
                  ))}
               </select>
               
               {!formData.forceAssignDriverId && (
                 <div className={`mt-3 p-3.5 rounded-2xl border transition-all relative z-10 ${
                   formData.autoAssignNearest
                     ? 'bg-gradient-to-r from-emerald-50 to-teal-50 border-emerald-300 shadow-xs'
                     : 'bg-slate-50 border-slate-300'
                 }`}>
                   <div className="flex items-center justify-between gap-3">
                     <div className="flex items-center gap-2.5">
                       <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-base font-bold ${
                         formData.autoAssignNearest ? 'bg-emerald-600 text-white shadow-md' : 'bg-slate-300 text-slate-600'
                       }`}>
                         {formData.autoAssignNearest ? '⚡' : '🛑'}
                       </div>
                       <div>
                         <h4 className={`text-xs sm:text-sm font-black ${
                           formData.autoAssignNearest ? 'text-emerald-900' : 'text-slate-700'
                         }`}>
                           {formData.autoAssignNearest 
                             ? 'ĐANG BẬT: GÁN ĐƠN TỰ ĐỘNG (FULLTIME 1KM)' 
                             : 'ĐANG TẮT: LÊN ĐƠN TREO THỦ CÔNG'}
                         </h4>
                         <p className="text-[10px] text-slate-500 mt-0.5 leading-tight">
                           {formData.autoAssignNearest
                             ? 'Hệ thống tự quét tài xế Fulltime trong 1km, chia đều đơn rảnh (popup đếm 30s). Nếu không ai nhận mới treo lên.'
                             : 'Đơn sẽ treo thẳng lên cho TOÀN BỘ tài xế nhận tự do như cũ (không qua vòng gán Fulltime 1km).'}
                         </p>
                       </div>
                     </div>

                     <button
                       type="button"
                       onClick={() => setFormData(prev => ({ ...prev, autoAssignNearest: !prev.autoAssignNearest }))}
                       className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                         formData.autoAssignNearest ? 'bg-emerald-600' : 'bg-slate-300'
                       }`}
                     >
                       <span
                         className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                           formData.autoAssignNearest ? 'translate-x-5' : 'translate-x-0'
                         }`}
                       />
                     </button>
                   </div>
                 </div>
               )}
               
               <p className="text-[10px] text-purple-600 mt-1.5 font-medium italic relative z-10">
                 * Hệ thống sẽ đánh giá công nợ của tài xế trước khi chốt gán đơn.
               </p>
          </div>

          {/* KHỐI ĐÁNH GIÁ TỪ KHÁCH HÀNG / CỬA HÀNG */}
          {order.driverRating?.stars && (
            <div className="bg-amber-50/90 border-2 border-amber-300 rounded-2xl p-4 shadow-sm">
              <div className="flex items-center justify-between mb-2 pb-2 border-b border-amber-200">
                <div className="flex items-center gap-2">
                  <span className="text-xl">⭐</span>
                  <div>
                    <h3 className="text-sm font-extrabold text-amber-900 uppercase tracking-wide">
                      Đánh Giá Dịch Vụ Từ Khách Hàng
                    </h3>
                    <p className="text-[11px] text-amber-700">
                      Khách: <b>{order.customerName || 'Khách vãng lai'}</b> (📞 {order.customerPhone || '—'})
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <span className="text-lg font-black text-amber-600 mr-2">
                    {order.driverRating.stars} ★
                  </span>
                  <span className={`text-xs font-bold px-2.5 py-1 rounded-full ${
                    order.driverRating.satisfaction === 'SATISFIED' 
                      ? 'bg-green-100 text-green-700 border border-green-300' 
                      : 'bg-red-100 text-red-700 border border-red-300'
                  }`}>
                    {order.driverRating.satisfaction === 'SATISFIED' ? '😊 Hài lòng' : '😡 Không hài lòng'}
                  </span>
                </div>
              </div>

              {/* Tài xế được đánh giá */}
              <div className="text-xs text-slate-700 mb-2 flex items-center gap-2">
                <span className="font-semibold text-slate-500">Tài xế thực hiện:</span>
                <span className="font-bold text-slate-900 bg-white px-2 py-0.5 rounded border border-amber-200">
                  🛵 {order.assignedTo?.name || 'Chưa rõ'} {order.assignedTo?.licensePlate ? `(${order.assignedTo.licensePlate})` : ''}
                </span>
              </div>

              {/* Tags phản hồi */}
              {order.driverRating.tags?.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {order.driverRating.tags.map((tag, idx) => (
                    <span key={idx} className="text-xs bg-white text-amber-900 px-2.5 py-1 rounded-full border border-amber-200 font-semibold shadow-xs">
                      {tag}
                    </span>
                  ))}
                </div>
              )}

              {/* Lời nhận xét chi tiết */}
              {order.driverRating.comment && (
                <div className="bg-white/90 p-2.5 rounded-xl border border-amber-200 text-xs text-slate-800 italic">
                  "{order.driverRating.comment}"
                </div>
              )}
            </div>
          )}

          {/* KHỐI 1: KHÁCH ĐẶT */}
          <div className="bg-slate-50 px-4 py-2.5 rounded-xl border border-slate-200 flex justify-between items-center">
            <h3 className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Khách Đặt Tự Động:</h3>
            <div className="text-xs font-bold text-slate-700">👤 {formData.customerName} <span className="text-slate-400 mx-1">|</span> 📞 {formData.customerPhone}</div>
          </div>
          
          {/* KHỐI 2: ĐIỂM ĐÓN / LẤY HÀNG */}
          <div className="bg-orange-50/30 p-3 rounded-xl border border-orange-100">
            <h3 className="text-xs font-bold text-orange-600 uppercase mb-3 tracking-wider">
              {order.serviceType === 'DAT_XE' ? 'ĐIỂM ĐÓN KHÁCH' : 'ĐIỂM LẤY HÀNG / NƠI ĐÓN'}
            </h3>
            <div className="grid grid-cols-1 gap-4">
              <div>
                <label className="text-[10px] font-semibold text-slate-600 mb-1 flex justify-between items-center">
                  <span>{order.serviceType === 'DAT_XE' ? 'Điểm Đón Khách' : (order.serviceType === 'DIEU_PHOI' ? 'Nơi Gặp Mặt / Lấy Tiền' : 'Địa chỉ lấy hàng')}</span>
                  {formData.pickupAddress && (
                    <a href={pickupLink} target="_blank" rel="noopener noreferrer" className="bg-orange-100 text-orange-700 px-2 py-0.5 rounded text-[10px] font-bold uppercase hover:bg-orange-200 transition-colors flex items-center gap-1">
                      🗺️ XEM BẢN ĐỒ
                    </a>
                  )}
                </label>
                <input type="text" name="pickupAddress" value={formData.pickupAddress} onChange={handleChange} className="w-full rounded-lg border border-orange-200 p-2 text-sm bg-white focus:border-orange-500 focus:outline-none" />
              </div>
              

              {order.serviceType !== 'MUA_HO' && (
                <div>
                  <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                    {order.serviceType === 'DAT_XE' ? 'SĐT Khách Lên Xe' : 'SĐT Nơi Lấy / Điểm Đón'}
                  </label>
                  <input type="text" name="pickupPhone" value={formData.pickupPhone} onChange={handleChange} className="w-full rounded-lg border border-orange-200 p-2 text-sm bg-white font-bold text-orange-700 focus:border-orange-500 focus:outline-none" placeholder="Nhập SĐT nơi lấy..." />
                </div>
              )}
            </div>
          </div>
          
          {/* KHỐI THƯỞNG KPI NĂNG SUẤT (READ-ONLY) */}
          {order.kpiBonus > 0 && (
             <div className="bg-gradient-to-r from-orange-50 to-amber-50 p-3 rounded-xl border border-orange-200 flex justify-between items-center">
               <div className="flex items-center gap-2">
                 <span className="text-2xl">🏆</span>
                 <div className="flex flex-col">
                   <span className="text-[10px] font-bold text-orange-600 uppercase tracking-wider">Phần Thưởng KPI (Hệ thống tự cấp)</span>
                   <span className="text-xs text-orange-500 font-medium tracking-tight">Thưởng tự động cho Tài xế này!</span>
                 </div>
               </div>
               <div className="text-lg font-black text-orange-600  px-3 py-1 bg-white rounded-lg border border-orange-100">
                 +{order.kpiBonus.toLocaleString()}đ
               </div>
             </div>
          )}

          {/* KHỐI 3: ĐIỂM GIAO / TRẢ KHÁCH (ko cho Điều Phối và DON_GHEP) */}
          {order.serviceType !== 'DIEU_PHOI' && order.serviceType !== 'DON_GHEP' && (
            <div className="bg-sky-50 p-3 rounded-xl border border-sky-100">
              <h3 className="text-xs font-bold text-sky-600 uppercase mb-3 tracking-wider">
                {order.serviceType === 'DAT_XE' ? 'ĐIỂM TRẢ KHÁCH' : 'ĐIỂM GIAO HÀNG / TRẢ KHÁCH'}
              </h3>
              <div className="space-y-4">
                <div>
                   <label className="text-[10px] font-semibold text-slate-600 mb-1 flex justify-between items-center">
                     <span>{order.serviceType === 'DAT_XE' ? 'Điểm Đến / Trả Khách' : 'Địa chỉ giao/nhận'}</span>
                     {formData.deliveryAddress && (
                        <a href={deliveryLink} target="_blank" rel="noopener noreferrer" className="bg-sky-100 text-sky-700 px-2 py-0.5 rounded text-[10px] font-bold uppercase hover:bg-sky-200 transition-colors flex items-center gap-1">
                          🗺️ XEM BẢN ĐỒ
                        </a>
                     )}
                   </label>
                   <input type="text" name="deliveryAddress" value={formData.deliveryAddress} onChange={handleChange} className="w-full rounded-lg border border-sky-200 p-2 text-sm bg-white focus:border-sky-500 focus:outline-none" />
                </div>
                

                {order.serviceType !== 'DAT_XE' && (
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                      {order.serviceType === 'MUA_HO' ? 'SĐT Khách Đặt Mua' : 'SĐT Nhận Hàng'}
                    </label>
                    <input type="text" name="receiverPhone" value={formData.receiverPhone} onChange={handleChange} className="w-full rounded-lg border border-sky-200 p-2 text-sm bg-white font-bold text-sky-700 focus:border-sky-500 focus:outline-none" placeholder={order.serviceType === 'MUA_HO' ? 'SĐT Khách Đặt...' : 'SĐT khách nhận...'} />
                  </div>
                )}
              </div>
            </div>
          )}

          {/* KHỐI 3B: DANH SÁCH ĐIỂM GIAO (CHỈ CHO DON_GHEP) */}
          {order.serviceType === 'DON_GHEP' && (
            <div className="bg-purple-50 p-3 rounded-xl border border-purple-100 space-y-4">
              <h3 className="text-xs font-bold text-purple-600 uppercase mb-2 tracking-wider flex items-center justify-between">
                <span>DANH SÁCH CÁC ĐIỂM GIAO GHÉP</span>
                <span className="bg-purple-200 text-purple-800 px-2 py-0.5 rounded-full text-[10px]">{formData.batchedDeliveries.length} ĐIỂM</span>
              </h3>
              
              {formData.batchedDeliveries.map((delivery, index) => (
                 <div key={index} className="bg-white p-3 rounded-xl border border-purple-100 shadow-sm relative">
                   <div className="absolute top-0 left-0 w-1 h-full bg-purple-400 rounded-l-xl"></div>
                   <div className="flex justify-between items-center mb-2 pb-2 border-b border-slate-100">
                     <span className="text-[10px] font-extrabold text-purple-500">ĐIỂM SỐ {index + 1}</span>
                   </div>
                   
                   <div className="space-y-3">
                     <div className="grid grid-cols-2 gap-3">
                        <div>
                           <label className="block text-[10px] font-semibold text-slate-500 mb-1">Người nhận</label>
                           <input type="text" value={delivery.receiverName} onChange={e => handleBatchedChange(index, 'receiverName', e.target.value)} className="w-full rounded-lg border border-slate-200 p-2 text-xs bg-slate-50 focus:border-purple-400 focus:outline-none" />
                        </div>
                        <div>
                           <label className="block text-[10px] font-semibold text-slate-500 mb-1">SĐT Nhận</label>
                           <input type="text" value={delivery.receiverPhone} onChange={e => handleBatchedChange(index, 'receiverPhone', e.target.value)} className="w-full rounded-lg border border-slate-200 p-2 text-xs font-bold text-sky-600 bg-slate-50 focus:border-purple-400 focus:outline-none" />
                        </div>
                     </div>
                     <div>
                        <label className="block text-[10px] font-semibold text-slate-500 mb-1">Địa chỉ giao</label>
                        <input type="text" value={delivery.deliveryAddress} onChange={e => handleBatchedChange(index, 'deliveryAddress', e.target.value)} className="w-full rounded-lg border border-slate-200 p-2 text-xs bg-slate-50 focus:border-purple-400 focus:outline-none" />
                     </div>
                     <div className="grid grid-cols-2 gap-3">
                        <div>
                           <label className="block text-[10px] font-semibold text-slate-500 mb-1">Tiền thu hộ (COD)</label>
                           <CurrencyInput name={`cod_${index}`} value={delivery.codAmount} onChange={e => handleBatchedChange(index, 'codAmount', Number(e.target.value))} min="0" className="w-full rounded-lg border border-slate-200 p-2 text-xs font-bold bg-slate-50 focus:border-purple-400 focus:outline-none" />
                        </div>
                        <div>
                           <label className="block text-[10px] font-semibold text-slate-500 mb-1">Ghi chú riêng</label>
                           <input type="text" value={delivery.note} onChange={e => handleBatchedChange(index, 'note', e.target.value)} className="w-full rounded-lg border border-slate-200 p-2 text-xs bg-slate-50 focus:border-purple-400 focus:outline-none" placeholder="Lưu ý..." />
                        </div>
                     </div>
                     <div className="grid grid-cols-2 gap-3">
                        <div>
                           <label className="block text-[10px] font-semibold text-slate-500 mb-1">Phí Ship</label>
                           <CurrencyInput name={`fee_${index}`} value={delivery.fee} onChange={e => handleBatchedChange(index, 'fee', Number(e.target.value))} min="0" className="w-full rounded-lg border border-slate-200 p-2 text-xs font-bold text-green-600 bg-slate-50 focus:border-purple-400 focus:outline-none" />
                        </div>
                        <div>
                           <label className="block text-[10px] font-semibold text-slate-500 mb-1">Phụ thu điểm giao</label>
                           <CurrencyInput name={`extra_${index}`} value={delivery.extraSurcharge || 0} onChange={e => handleBatchedChange(index, 'extraSurcharge', Number(e.target.value))} min="0" className="w-full rounded-lg border border-slate-200 p-2 text-xs font-bold bg-slate-50" />
                        </div>
                        <div>
                           <label className="block text-[10px] font-semibold text-slate-500 mb-1">Người trả ship</label>
                           <select value={delivery.feePaidBy || 'RECEIVER'} onChange={e => handleBatchedChange(index, 'feePaidBy', e.target.value)} className="w-full rounded-lg border border-slate-200 p-2 text-xs font-bold text-sky-600 bg-slate-50 focus:border-purple-400 focus:outline-none">
                              <option value="RECEIVER">Khách nhận trả</option>
                              <option value="SENDER">Shop trả</option>
                           </select>
                        </div>
                     </div>
                   </div>
                 </div>
              ))}
            </div>
          )}

          {/* Dành riêng cho Đơn Lái Hộ (Nạp / Rút) */}
          {(order.serviceType === 'DIEU_PHOI' && (order.subServiceType === 'NAP_TIEN' || order.subServiceType === 'RUT_TIEN')) && (
            <div className="bg-blue-50 p-3 rounded-xl border border-blue-100 space-y-3">
              <label className="block text-xs font-bold text-blue-600 tracking-wider">THÔNG TIN GIAO DỊCH TÀI CHÍNH</label>
              <div className="grid grid-cols-2 gap-4">
                <div>
                   <label className="block text-xs font-semibold text-slate-600 mb-1">Ngân Hàng</label>
                   <input type="text" name="bankName" value={formData.bankName} onChange={handleChange} className="w-full rounded-lg border border-blue-200 p-2 text-sm bg-white focus:border-blue-500 focus:outline-none" />
                </div>
                <div>
                   <label className="block text-xs font-semibold text-slate-600 mb-1">Số Tài Khoản</label>
                   <input type="text" name="bankAccount" value={formData.bankAccount} onChange={handleChange} className="w-full rounded-lg border border-blue-200 p-2 text-sm bg-white font-bold text-blue-700 focus:border-blue-500 focus:outline-none" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                   <label className="block text-xs font-semibold text-slate-600 mb-1">Tên Chủ Tài Khoản</label>
                   <input type="text" name="bankAccountName" value={formData.bankAccountName} onChange={handleChange} className="w-full rounded-lg border border-blue-200 p-2 text-sm bg-white uppercase font-bold focus:border-blue-500 focus:outline-none" />
                </div>
                <div>
                   <label className="block text-xs font-semibold text-orange-600 mb-1">Số Tiền Nạp / Rút</label>
                   <CurrencyInput name="transactionAmount" value={formData.transactionAmount} onChange={handleChange} min="0" className="w-full rounded-lg border border-orange-200 p-2 text-sm bg-orange-50 font-bold focus:border-orange-500 focus:outline-none" />
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-4">
            {order.serviceType !== 'DAT_XE' && order.serviceType !== 'DIEU_PHOI' && (
               <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Tiền thu hộ (COD) {order.serviceType === 'DON_GHEP' ? '(Tổng)' : ''}</label>
                  <CurrencyInput name="codAmount" value={formData.codAmount} onChange={handleChange} min="0" className={`w-full rounded-lg border border-slate-300 p-2 text-sm bg-slate-50 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-100 ${order.serviceType === 'DON_GHEP' ? 'cursor-not-allowed opacity-70' : ''}`} readOnly={order.serviceType === 'DON_GHEP'} />
               </div>
            )}
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                 {order.serviceType === 'DAT_XE' ? 'Cước xe' : 'Phí giao hàng (Ship)'}
              </label>
              <div className="flex gap-2">
                 <CurrencyInput name="deliveryFee" readOnly={order.serviceType === 'DON_GHEP'} value={formData.deliveryFee} onChange={handleChange} min="0" className="w-full rounded-lg border border-slate-300 p-2 text-sm bg-slate-50 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-100" />
                 {order.serviceType !== 'DAT_XE' && order.serviceType !== 'DIEU_PHOI' && order.serviceType !== 'DON_GHEP' && (
                   <select name="feePaidBy" value={formData.feePaidBy} onChange={handleChange} className="rounded-lg border border-slate-300 p-2 text-sm bg-slate-50 font-bold focus:border-blue-500 focus:outline-none">
                     <option value="RECEIVER">Khách trả</option>
                     <option value="SENDER">Shop trả</option>
                   </select>
                 )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-red-600 mb-1">Nhắc nhở Tài xế (Ghim đầu Đơn)</label>
              <textarea name="driverReminder" value={formData.driverReminder} onChange={handleChange} rows="2" className="w-full rounded-lg border border-red-200 p-2 text-sm bg-red-50 text-red-700 focus:border-red-500 focus:bg-white focus:outline-none placeholder-red-300" placeholder="Thu đủ tiền nhé..."></textarea>
            </div>
          </div>

          {order.serviceType === 'DON_GHEP' && <p className="text-xs text-slate-500">Tổng COD, phí ship và phụ thu được cộng từ từng điểm giao. Sửa phí và người trả ship tại điểm tương ứng.</p>}
          {!['DAT_XE', 'DIEU_PHOI'].includes(order.serviceType) && (() => {
            const settlement = orderSettlement({ ...order, ...formData, packageDetails: { bulkyFee: formData.bulkyFee }, rideDetails: { surcharge: formData.surcharge } });
            return <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm space-y-2" aria-label="Đối soát tiền đơn">
              <p>{settlement.shopAmount < 0 ? 'Tài xế thu từ shop' : 'Tài xế ứng cho shop'}: <strong>{Math.abs(settlement.shopAmount).toLocaleString('vi-VN')}đ</strong></p>
              <p>Tổng thu của khách: <strong>{settlement.customerAmount.toLocaleString('vi-VN')}đ</strong></p>
            </div>;
          })()}
          {/* Dòng Bonus riêng biệt */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-emerald-600 mb-1">Ví Tài Xế (Admin Bonus)</label>
              <CurrencyInput name="adminBonus" value={formData.adminBonus} onChange={handleChange} min="0" className="w-full rounded-lg border border-emerald-300 p-2 text-sm bg-emerald-50 font-bold text-emerald-700 focus:border-emerald-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-100" placeholder="Thưởng thêm cho tài xế gốc..." />
            </div>
            
            {order.kpiBonus > 0 && (
              <div className="bg-gradient-to-r from-orange-100 to-yellow-50 border-l-4 border-orange-400 p-2 rounded-lg rounded-l-none flex flex-col justify-center">
                 <span className="text-[10px] uppercase font-bold text-orange-600 tracking-wider">Hệ Thống Thưởng KPI</span>
                 <span className="font-black text-lg text-orange-600">+{order.kpiBonus.toLocaleString()}đ</span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className={(order.serviceType !== 'GIAO_HANG') ? 'hidden' : ''}>
              <label className="block text-xs font-semibold text-orange-500 mb-1">Phí Cồng Kềnh</label>
              <CurrencyInput name="bulkyFee" value={formData.bulkyFee} onChange={handleChange} min="0" className="w-full rounded-lg border border-slate-300 p-2 text-sm bg-slate-50 focus:border-orange-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-100" />
            </div>
            <div className={(order.serviceType !== 'DAT_XE') ? 'hidden' : ''}>
              <label className="block text-xs font-semibold text-teal-600 mb-1">Phụ Phí Lái Hộ / Gọi Xe</label>
              <CurrencyInput name="surcharge" value={formData.surcharge} onChange={handleChange} min="0" className="w-full rounded-lg border border-slate-300 p-2 text-sm bg-slate-50 focus:border-teal-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-100" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-blue-500 mb-1">Phụ thu thêm (Tùy chọn)</label>
              <CurrencyInput name="extraSurcharge" readOnly={order.serviceType === 'DON_GHEP'} value={formData.extraSurcharge} onChange={handleChange} min="0" className="w-full rounded-lg border border-slate-300 p-2 text-sm bg-slate-50 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-100" />
            </div>
          </div>

          {order.serviceType === 'DAT_XE' && (
            <div>
              <label className="block text-xs font-semibold text-purple-600 mb-1">Dòng Xe / Loại Xe Khách Cung Cấp</label>
              <input type="text" name="vehicleClass" value={formData.vehicleClass || ''} onChange={handleChange} className="w-full rounded-lg border border-slate-300 p-2 text-sm bg-slate-50 font-bold focus:border-purple-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-purple-100" placeholder="Chỉ áp dụng Xe ôm hoặc Lái hộ" />
            </div>
          )}

          <div className="bg-indigo-50/50 p-3 rounded-xl border border-indigo-200">
            <label className="block text-xs font-bold text-indigo-700 mb-1 flex items-center gap-1">⏰ HẸN GIỜ TREO ĐƠN TỰ ĐỘNG</label>
            <input 
              type="datetime-local" 
              name="scheduledPublishAt" 
              value={formData.scheduledPublishAt} 
              onChange={handleChange} 
              className="w-full rounded-lg border border-indigo-300 p-2 text-sm bg-white font-bold text-indigo-800 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100" 
            />
            <p className="text-[10px] text-indigo-500 mt-1 font-medium italic">
              * Hệ thống sẽ ngầm đếm ngược và tự động đẩy đơn cho Tài xế khi đến đúng giờ hẹn. Đơn này không bị dính cảnh báo "5 phút chưa xử lý".
            </p>
          </div>

          {order.serviceType !== 'DAT_XE' && order.serviceType !== 'DIEU_PHOI' && (
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Hàng hóa (mỗi dòng 1 món)</label>
              <textarea name="items" value={formData.items} onChange={handleChange} rows="3" className="w-full rounded-lg border border-slate-300 p-2 text-sm bg-slate-50 focus:border-blue-500 focus:bg-white focus:outline-none" placeholder={"2x Bánh mì thịt\n1x Trà sữa"}></textarea>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Ghi chú (Nội bộ / Khách)</label>
            <textarea name="note" value={formData.note} onChange={handleChange} rows="2" className="w-full rounded-lg border border-slate-300 p-2 text-sm bg-slate-50 focus:border-blue-500 focus:bg-white focus:outline-none" placeholder="Lưu ý khi giao..."></textarea>
          </div>

          <div className="pt-4 flex flex-wrap justify-end gap-3">
            <button type="button" onClick={onClose} className="px-5 py-2.5 rounded-xl font-bold text-slate-600 bg-slate-200 hover:bg-slate-300 transition-colors">Hủy</button>
            
            {order.status === 'DRAFT' ? (
              <>
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    const payload = {
                      ...formData,
                      items: formData.items ? formData.items.split('\n').filter(i => i.trim()) : [],
                      status: 'DRAFT',
                      autoAssignNearest: formData.forceAssignDriverId ? false : formData.autoAssignNearest
                    };
                    onSave(order._id, payload);
                  }}
                  className="px-5 py-2.5 rounded-xl font-bold text-blue-600 bg-blue-100 hover:bg-blue-200 transition-colors"
                >
                  Chỉ Lưu Nháp
                </button>
                <button 
                  type="button" 
                  onClick={(e) => {
                    e.preventDefault();
                    if (formData.scheduledPublishAt && formData.deliveryFee === 0) {
                       const confirmSchedule = window.confirm('Thông tin đơn có vẻ chưa đầy đủ (Cước xe đang là 0đ). Bạn có chắc chắn muốn Hẹn Giờ Lên Đơn không? \n\n(Bạn có thể sửa lại thông tin trước hoặc sau khi đơn được treo lên)');
                       if (!confirmSchedule) return;
                    }
                    const payload = {
                      ...formData,
                      items: formData.items ? formData.items.split('\n').filter(i => i.trim()) : [],
                      status: 'PENDING',
                      autoAssignNearest: formData.forceAssignDriverId ? false : formData.autoAssignNearest
                    };
                    onSave(order._id, payload);
                  }}
                  className={`px-5 py-2.5 rounded-xl font-bold text-white transition-colors shadow-lg ${
                    formData.autoAssignNearest && !formData.forceAssignDriverId
                      ? 'bg-emerald-600 hover:bg-emerald-700 shadow-emerald-500/30'
                      : 'bg-blue-600 hover:bg-blue-700 shadow-blue-500/30'
                  }`}
                >
                  {formData.forceAssignDriverId
                    ? 'Lưu & Gán Tài Xế Ngay'
                    : formData.autoAssignNearest
                    ? 'Lưu & Gán Tự Động 🚀'
                    : 'Lưu & Treo Đơn Lên'}
                </button>
              </>
            ) : (
              <button
                type="submit"
                className={`px-5 py-2.5 rounded-xl font-bold text-white transition-colors shadow-lg ${
                  !formData.forceAssignDriverId && formData.autoAssignNearest
                    ? 'bg-emerald-600 hover:bg-emerald-700 shadow-emerald-500/30'
                    : 'bg-blue-600 hover:bg-blue-700 shadow-blue-500/30'
                }`}
              >
                {formData.forceAssignDriverId
                  ? 'Lưu thay đổi'
                  : formData.autoAssignNearest
                  ? 'Lưu & Gán Tự Động 🚀'
                  : 'Lưu & Treo Đơn Lên'}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
