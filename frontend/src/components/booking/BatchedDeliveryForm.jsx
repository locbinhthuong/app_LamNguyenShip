import { useVoucherForm } from './useVoucherBooking';
import React, { useState, useEffect } from 'react';
import { MapPin, Plus, Trash2, Package, Check, DollarSign, Navigation } from 'lucide-react';
import LocationPicker from '../LocationPicker';
import AddressAutocompleteInput from '../AddressAutocompleteInput';
import CurrencyInput from '../CurrencyInput';
import { estimateFee } from '../../services/api';
import { useToast } from '../../context/ToastContext';

export default function BatchedDeliveryForm({ onBooking, voucher, loading, defaultLocation, defaultPhone, shopName }) {
  const [voucherMode, setVoucherMode] = useState('SINGLE_DRIVER');
  const { showToast } = useToast();
  const [pickup, setPickup] = useState({
    address: defaultLocation?.address || '',
    coordinates: defaultLocation && defaultLocation.lat ? { lat: defaultLocation.lat, lng: defaultLocation.lng } : null,
    phone: defaultPhone || ''
  });

  const [deliveries, setDeliveries] = useState([
    { id: 1, address: '', coordinates: null, receiverName: '', receiverPhone: '', codAmount: '', note: '', fee: 0, distanceKm: 0, feePaidBy: 'RECEIVER', extraSurcharge: '', extraSurchargeAPI: 0, surchargeNote: '', isRaining: false, rainFee: 0 }
  ]);

  const [mapConfig, setMapConfig] = useState(null); // { type: 'pickup' | 'delivery', id?: number, pos: any, query: string }

  useEffect(() => {
    setPickup(prev => ({ 
      ...prev, 
      address: defaultLocation?.address || prev.address, 
      coordinates: (defaultLocation && defaultLocation.lat) ? { lat: defaultLocation.lat, lng: defaultLocation.lng } : prev.coordinates,
      phone: defaultPhone || prev.phone
    }));
  }, [defaultLocation, defaultPhone]);

  // Calculate fee automatically when address changes
  useEffect(() => {
    const fetchFee = async (index, point) => {
      if (pickup.coordinates?.lat && point.coordinates?.lat) {
        try {
          const res = await estimateFee({
            pickupCoordinates: pickup.coordinates,
            deliveryCoordinates: point.coordinates,
            serviceType: 'GIAO_HANG'
          });
          if (res && res.data && res.data.deliveryFee !== null) {
            setDeliveries(prev => {
              const newD = [...prev];
              if (newD[index]) {
                newD[index].fee = res.data.deliveryFee;
                newD[index].distanceKm = res.data.distanceKm;
                newD[index].extraSurchargeAPI = res.data.extraSurcharge || 0;
                newD[index].surchargeNote = res.data.surchargeNote || '';
                newD[index].isRaining = res.data.isRaining || false;
                newD[index].rainFee = res.data.rainFee || 0;
              }
              return newD;
            });
          }
        } catch (e) {
          console.error(e);
        }
      } else {
        setDeliveries(prev => {
          const newD = [...prev];
          if (newD[index]) {
            newD[index].fee = 0;
            newD[index].distanceKm = 0;
            newD[index].extraSurchargeAPI = 0;
            newD[index].surchargeNote = '';
            newD[index].isRaining = false;
            newD[index].rainFee = 0;
          }
          return newD;
        });
      }
    };

    deliveries.forEach((d, index) => {
      fetchFee(index, d);
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pickup.coordinates, deliveries.map(d => `${d.coordinates?.lat},${d.coordinates?.lng}`).join(';')]);

  const handleAddDelivery = () => {
    setDeliveries(prev => [
      ...prev,
      { id: Date.now(), address: '', coordinates: null, receiverName: '', receiverPhone: '', codAmount: '', note: '', fee: 0, distanceKm: 0, feePaidBy: 'RECEIVER', extraSurcharge: '', extraSurchargeAPI: 0, surchargeNote: '', isRaining: false, rainFee: 0 }
    ]);
  };

  const handleRemoveDelivery = (index) => {
    if (deliveries.length <= 1) return;
    setDeliveries(prev => prev.filter((_, i) => i !== index));
  };

  const updateDelivery = (index, field, value) => {
    setDeliveries(prev => {
      const newD = [...prev];
      newD[index][field] = value;
      return newD;
    });
  };

  const handleSubmit = (e, mode, receive = onBooking) => {
    e.preventDefault();

    if (!pickup.address || !pickup.phone) {
      showToast("Vui lòng nhập đầy đủ thông tin điểm lấy hàng!", "warning");
      return;
    }

    // Validate all deliveries
    for (let i = 0; i < deliveries.length; i++) {
      const d = deliveries[i];
      if (!d.address || !d.receiverName || !d.receiverPhone) {
        showToast(`Vui lòng nhập đầy đủ Tên, SĐT và Địa chỉ ở Điểm giao thứ ${i + 1}`, "warning");
        return;
      }
    }

    const totalFee = deliveries.reduce((sum, d) => sum + (d.fee || 0), 0);
    const totalCod = deliveries.reduce((sum, d) => sum + (d.codAmount ? parseInt(d.codAmount) : 0), 0);

    if (mode === 'SINGLE_DRIVER') {
      const payload = {
        serviceType: 'DON_GHEP',
        senderName: shopName || 'Cửa hàng',
        customerPhone: pickup.phone,
        senderPhone: pickup.phone,
        pickupAddress: pickup.address.trim(),
        pickupCoordinates: pickup.coordinates || null,
        note: `Đơn ghép ${deliveries.length} điểm`,
        codAmount: totalCod,
        deliveryFee: totalFee,
        extraSurcharge: deliveries.reduce((sum, d) => sum + (d.extraSurcharge ? parseInt(d.extraSurcharge) : 0) + (d.extraSurchargeAPI || 0), 0),
        packageDetails: {
          description: `Giao hàng hóa (Đơn ghép ${deliveries.length} điểm)`,
          weight: '',
          isFragile: false,
          bulkyFee: 0
        },
        batchedDeliveries: deliveries.map(d => ({
          receiverName: d.receiverName.trim(),
          receiverPhone: d.receiverPhone.trim(),
          deliveryAddress: d.address.trim(),
          deliveryCoordinates: d.coordinates || null,
          codAmount: d.codAmount ? parseInt(d.codAmount) : 0,
          fee: d.fee || 0,
          extraSurcharge: (d.extraSurcharge ? parseInt(d.extraSurcharge) : 0) + (d.extraSurchargeAPI || 0),
          feePaidBy: d.feePaidBy || 'RECEIVER',
          distanceKm: d.distanceKm || 0,
          note: d.note.trim()
        })),
      };

      return receive(payload);
    } else {
      // MULTI_DRIVER
      const payloads = deliveries.map((d, index) => ({
        serviceType: 'GIAO_HANG',
        senderName: shopName || 'Cửa hàng',
        customerPhone: pickup.phone,
        senderPhone: pickup.phone,
        pickupAddress: pickup.address.trim(),
        pickupCoordinates: pickup.coordinates || null,
        note: d.note.trim(),
        codAmount: d.codAmount ? parseInt(d.codAmount) : 0,
        deliveryFee: d.fee || 0,
        extraSurcharge: (d.extraSurcharge ? parseInt(d.extraSurcharge) : 0) + (d.extraSurchargeAPI || 0),
        feePaidBy: d.feePaidBy || 'RECEIVER',
        receiverName: d.receiverName.trim(),
        receiverPhone: d.receiverPhone.trim(),
        receiverPhone2: '',
        deliveryAddress: d.address.trim(),
        deliveryCoordinates: d.coordinates || null,
        packageDetails: {
          description: `Giao hàng hóa (Tách từ đơn ghép - điểm ${index + 1})`,
          weight: '',
          isFragile: false,
          bulkyFee: 0
        }
      }));

      return receive({ isMultiple: true, orders: payloads });
    }
  };
  useVoucherForm(voucher, receive => handleSubmit({ preventDefault() {} }, voucherMode, receive), [pickup, deliveries, shopName, voucherMode]);


  const totalFee = deliveries.reduce((sum, d) => sum + (d.fee || 0), 0);
  const totalSurcharge = deliveries.reduce((sum, d) => sum + (d.extraSurcharge ? parseInt(d.extraSurcharge) : 0) + (d.extraSurchargeAPI || 0), 0);
  const totalCod = deliveries.reduce((sum, d) => sum + (d.codAmount ? parseInt(d.codAmount) : 0), 0);

  return (
    <form onSubmit={(e) => e.preventDefault()} className="space-y-6 pb-12">

      {/* THÔNG TIN LẤY HÀNG (SHOP) */}
      <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-none relative overflow-hidden">
        <div className="absolute top-0 left-0 w-1 h-full bg-blue-500"></div>
        <h4 className="text-xs font-bold text-gray-800 uppercase tracking-widest mb-4 flex items-center gap-1.5">
          <MapPin size={16} className="text-blue-500" /> ĐIỂM LẤY HÀNG CHUNG
        </h4>
        <div className="space-y-4">
          <div>
            <label className="text-xs font-bold text-gray-400 uppercase tracking-wider block mb-1">ĐỊA CHỈ LẤY HÀNG</label>
            <AddressAutocompleteInput 
              value={pickup.address}
              onChangeText={txt => setPickup(prev => ({...prev, address: txt}))}
              onSelectCoordinates={coords => setPickup(prev => ({...prev, coordinates: coords}))}
              placeholder="VD: Nhập địa chỉ cửa hàng..."
              onClickMapIcon={(query) => setMapConfig({ type: 'pickup', pos: pickup.coordinates ? [pickup.coordinates.lat, pickup.coordinates.lng] : null, query })}
              className="bg-gray-50 border text-[13px] font-bold border-gray-100 rounded-xl focus-within:border-blue-300"
            />
          </div>
          <div>
            <label className="text-xs font-bold text-gray-400 uppercase tracking-wider block mb-1">SĐT LIÊN HỆ LẤY HÀNG</label>
            <input 
              type="tel"
              placeholder="SĐT Cửa Hàng"
              className="w-full text-[13px] font-bold text-blue-600 outline-none p-3.5 bg-gray-50 border border-gray-100 rounded-xl focus:border-blue-300 transition-colors"
              value={pickup.phone}
              onChange={e => setPickup({...pickup, phone: e.target.value})}
            />
          </div>
        </div>
      </div>

      {/* DANH SÁCH ĐIỂM GIAO */}
      <div className="space-y-4">
        {deliveries.map((delivery, index) => (
          <div key={delivery.id} className="bg-white p-5 rounded-2xl border border-gray-100 shadow-none relative">
            <div className="flex items-center justify-between mb-4 border-b border-gray-50 pb-3">
              <h4 className="text-xs font-bold text-gray-800 uppercase tracking-widest flex items-center gap-1.5">
                <div className="w-5 h-5 rounded-full bg-sky-100 text-sky-600 flex items-center justify-center text-xs">{index + 1}</div>
                ĐIỂM GIAO SỐ {index + 1}
              </h4>
              {deliveries.length > 1 && (
                <button 
                  type="button" 
                  onClick={() => handleRemoveDelivery(index)}
                  className="text-red-500 hover:bg-red-50 p-1.5 rounded-lg transition-colors flex items-center gap-1 text-[11px] font-bold"
                >
                  <Trash2 size={14} /> Xóa
                </button>
              )}
            </div>

            <div className="space-y-4">
              {/* Người nhận */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <input 
                    type="text"
                    placeholder="Tên khách nhận"
                    className="w-full text-[13px] font-semibold text-slate-800 p-3 bg-gray-50 border border-gray-100 rounded-xl outline-none focus:border-sky-300"
                    value={delivery.receiverName}
                    onChange={e => updateDelivery(index, 'receiverName', e.target.value)}
                  />
                </div>
                <div>
                  <input 
                    type="tel"
                    placeholder="SĐT khách nhận"
                    className="w-full text-[13px] font-semibold text-sky-600 p-3 bg-gray-50 border border-gray-100 rounded-xl outline-none focus:border-sky-300"
                    value={delivery.receiverPhone}
                    onChange={e => updateDelivery(index, 'receiverPhone', e.target.value)}
                  />
                </div>
              </div>

              {/* Địa chỉ */}
              <div>
                <AddressAutocompleteInput 
                  value={delivery.address}
                  onChangeText={txt => updateDelivery(index, 'address', txt)}
                  onSelectCoordinates={coords => updateDelivery(index, 'coordinates', coords)}
                  placeholder="Nhập địa chỉ điểm giao..."
                  onClickMapIcon={(query) => setMapConfig({ type: 'delivery', id: delivery.id, pos: delivery.coordinates ? [delivery.coordinates.lat, delivery.coordinates.lng] : null, query })}
                  className="bg-gray-50 border text-[13px] font-semibold border-gray-100 rounded-xl focus-within:border-sky-300"
                />
              </div>

              {/* Phí dự kiến */}
              {delivery.fee > 0 && (
                <div className="bg-sky-50 text-sky-700 text-[11px] font-bold px-3 py-2 rounded-lg flex flex-col justify-center">
                  <div className="flex items-center justify-between">
                    <span>Dự kiến phí ship:</span>
                    <span>{delivery.fee.toLocaleString('vi-VN')}đ {delivery.distanceKm ? `(${delivery.distanceKm.toFixed(1)}km)` : ''}</span>
                  </div>
                  {delivery.isRaining && delivery.rainFee > 0 && (
                    <div className="flex items-center justify-between text-amber-600 mt-1">
                      <span>🌧️ Phụ phí mưa (đã cộng):</span>
                      <span>+{delivery.rainFee.toLocaleString('vi-VN')}đ</span>
                    </div>
                  )}
                  {delivery.extraSurchargeAPI > 0 && (
                    <div className="flex items-center justify-between text-red-500 mt-1">
                      <span>{delivery.surchargeNote}</span>
                      <span>+{delivery.extraSurchargeAPI.toLocaleString('vi-VN')}đ</span>
                    </div>
                  )}
                </div>
              )}

              {/* Thu hộ và Ghi chú */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block mb-1 flex items-center gap-1">
                    <DollarSign size={12} className="text-yellow-500" /> THU HỘ (COD)
                  </label>
                  <CurrencyInput 
                    name={`codAmount_${index}`}
                    placeholder="VD: 250.000"
                    className="w-full text-[13px] font-bold text-slate-800 p-3 bg-gray-50 border border-gray-100 rounded-xl outline-none focus:border-yellow-400"
                    value={delivery.codAmount}
                    onChange={e => updateDelivery(index, 'codAmount', e.target.value)}
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block mb-1 flex items-center gap-1">
                    <DollarSign size={12} className="text-red-500" /> PHỤ THU
                  </label>
                  <CurrencyInput 
                    name={`extraSurcharge_${index}`}
                    placeholder="VD: 5.000"
                    className="w-full text-[13px] font-bold text-slate-800 p-3 bg-gray-50 border border-gray-100 rounded-xl outline-none focus:border-red-400"
                    value={delivery.extraSurcharge}
                    onChange={e => updateDelivery(index, 'extraSurcharge', e.target.value)}
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block mb-1 flex items-center gap-1">
                    <Package size={12} className="text-blue-500" /> GHI CHÚ
                  </label>
                  <input 
                    type="text"
                    placeholder="Lưu ý: Dễ vỡ, gọi trước..."
                    className="w-full text-[13px] text-slate-800 p-3 bg-gray-50 border border-gray-100 rounded-xl outline-none focus:border-blue-300"
                    value={delivery.note}
                    onChange={e => updateDelivery(index, 'note', e.target.value)}
                  />
                </div>
              </div>

              {/* NGƯỜI TRẢ PHÍ SHIP */}
              <div className="mt-2">
                <label className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block mb-1">
                  NGƯỜI TRẢ PHÍ SHIP
                </label>
                <div className="flex gap-2">
                  <label className={`flex-1 flex items-center justify-center gap-2 p-2 rounded-xl border-2 cursor-pointer transition-colors ${delivery.feePaidBy === 'RECEIVER' ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-gray-100 bg-gray-50 text-gray-500'}`}>
                    <input 
                      type="radio" 
                      value="RECEIVER" 
                      checked={delivery.feePaidBy === 'RECEIVER'}
                      onChange={() => updateDelivery(index, 'feePaidBy', 'RECEIVER')}
                      className="hidden" 
                    />
                    <span className="font-bold text-[12px]">Khách nhận trả</span>
                  </label>
                  <label className={`flex-1 flex items-center justify-center gap-2 p-2 rounded-xl border-2 cursor-pointer transition-colors ${delivery.feePaidBy === 'SENDER' ? 'border-emerald-500 bg-emerald-50 text-emerald-700' : 'border-gray-100 bg-gray-50 text-gray-500'}`}>
                    <input 
                      type="radio" 
                      value="SENDER" 
                      checked={delivery.feePaidBy === 'SENDER'}
                      onChange={() => updateDelivery(index, 'feePaidBy', 'SENDER')}
                      className="hidden" 
                    />
                    <span className="font-bold text-[12px]">Shop trả</span>
                  </label>
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* THÊM ĐIỂM GIAO */}
      <button 
        type="button"
        onClick={handleAddDelivery}
        className="w-full border-2 border-dashed border-sky-200 text-sky-600 bg-sky-50 font-bold text-sm py-4 rounded-2xl flex items-center justify-center gap-2 hover:bg-sky-100 transition-colors active:scale-95"
      >
        <Plus size={18} /> THÊM ĐIỂM GIAO HÀNG
      </button>

      {/* TỔNG KẾT & SUBMIT BUTTON */}
      <div className="mt-8 bg-blue-50 border border-blue-100 p-4 rounded-2xl">
        <div className="flex justify-between items-center mb-1">
          <span className="text-xs font-bold text-blue-800">Tổng điểm giao:</span>
          <span className="text-sm font-bold text-blue-900">{deliveries.length} điểm</span>
        </div>
        <div className="flex justify-between items-center mb-1">
          <span className="text-xs font-bold text-blue-800">Tổng phí dự kiến:</span>
          <span className="text-sm font-bold text-blue-900">{(voucher?.settlement?.shippingFee ?? (totalFee + totalSurcharge)).toLocaleString('vi-VN')}đ</span>
        </div>
        {totalSurcharge > 0 && (
          <div className="flex justify-between items-center mb-1">
            <span className="text-[11px] font-bold text-red-500">Trong đó phụ phí:</span>
            <span className="text-xs font-bold text-red-600">+{totalSurcharge.toLocaleString('vi-VN')}đ</span>
          </div>
        )}
        <div className="flex justify-between items-center mb-4 pb-4 border-b border-blue-200/50">
          <span className="text-xs font-bold text-blue-800">Tổng tiền thu hộ (COD):</span>
          <span className="text-sm font-bold text-yellow-600">{totalCod.toLocaleString('vi-VN')}đ</span>
        </div>

        <div className="flex flex-col gap-3">
          {voucher?.hasCode && <label className="text-sm">Dùng mã cho hình thức giao
            <select aria-label="Hình thức giao dùng voucher" value={voucherMode} onChange={e => setVoucherMode(e.target.value)} className="w-full border rounded-lg p-2">
              <option value="SINGLE_DRIVER">Một tài xế giao nhiều điểm</option>
              <option value="MULTI_DRIVER">Tạo đơn riêng từng điểm</option>
            </select>
          </label>}
          <button 

            type="button"
            disabled={loading}
            onClick={(e) => handleSubmit(e, 'SINGLE_DRIVER')}
            className="ui-action w-full bg-blue-600 active:bg-blue-700 text-white font-bold text-[15px] sm:text-base py-4 rounded-xl shadow-none active:scale-[0.98] transition-transform duration-300 ease-out disabled:opacity-50 disabled:active:scale-100 flex items-center justify-center gap-2"
          >
            {loading ? (
              <>
                <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                <span>ĐANG XỬ LÝ...</span>
              </>
            ) : (
              <>
                <Check size={20} />
                <span>1 TÀI XẾ GIAO NHIỀU ĐƠN ({deliveries.length} ĐIỂM)</span>
              </>
            )}
          </button>

          <button 
            type="button"
            disabled={loading}
            onClick={(e) => handleSubmit(e, 'MULTI_DRIVER')}
            className="w-full bg-sky-50 border-2 border-sky-200 active:bg-sky-100 text-sky-700 font-bold text-[15px] sm:text-base py-4 rounded-xl active:scale-[0.98] transition-transform duration-300 ease-out disabled:opacity-50 disabled:active:scale-100 flex items-center justify-center gap-2"
          >
            {loading ? (
              <>
                <div className="w-5 h-5 border-2 border-sky-400 border-t-sky-700 rounded-full animate-spin"></div>
                <span>ĐANG XỬ LÝ...</span>
              </>
            ) : (
              <>
                <Package size={20} />
                <span>NHIỀU TÀI XẾ GIAO TỪNG ĐƠN ({deliveries.length} ĐƠN)</span>
              </>
            )}
          </button>
        </div>
      </div>

      <LocationPicker 
        isOpen={mapConfig !== null}
        onClose={() => setMapConfig(null)}
        initialLocation={mapConfig?.pos ? { lat: mapConfig.pos[0], lng: mapConfig.pos[1] } : defaultLocation}
        initialSearchQuery={mapConfig?.query}
        onSelect={(loc) => {
          if (mapConfig?.type === 'pickup') {
            setPickup({ ...pickup, address: loc.address, coordinates: { lat: loc.lat, lng: loc.lng } });
          } else if (mapConfig?.type === 'delivery') {
            const index = deliveries.findIndex(d => d.id === mapConfig.id);
            if (index !== -1) {
              updateDelivery(index, 'address', loc.address);
              updateDelivery(index, 'coordinates', { lat: loc.lat, lng: loc.lng });
            }
          }
        }}
      />
    </form>
  );
}
