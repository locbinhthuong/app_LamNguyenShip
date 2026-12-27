import { useVoucherForm } from './useVoucherBooking';
import React, { useState, useEffect } from 'react';
import { MapPin, ShoppingBag, Navigation } from 'lucide-react';
import LocationPicker from '../LocationPicker';
import AddressAutocompleteInput from '../AddressAutocompleteInput';
import { estimateFee } from '../../services/api';

export default function PurchaseForm({ onBooking, voucher, loading, defaultLocation, defaultPhone, customerData }) {
  const [form, setForm] = useState({
    customerName: customerData?.name || '',
    customerPhone: defaultPhone || '',
    pickupAddress: '', // Tiệm/Quán
    pickupCoordinates: null,
    senderPhone: defaultPhone || '', // SĐT tiệm quán
    deliveryAddress: defaultLocation?.address || '', // Giao cho khách
    deliveryCoordinates: defaultLocation && defaultLocation.lat ? { lat: defaultLocation.lat, lng: defaultLocation.lng } : null,
    receiverPhone: '', // SĐT người nhận (không bắt buộc)
    receiverPhone2: '', // SĐT người nhận phụ
    itemsToBuy: '',
    note: ''
  });

  const [mapConfig, setMapConfig] = useState(null);
  const [estimatedFee, setEstimatedFee] = useState(null);
  const [distanceKm, setDistanceKm] = useState(null);
  const [extraSurcharge, setExtraSurcharge] = useState(0);
  const [surchargeNote, setSurchargeNote] = useState('');
  const [isRaining, setIsRaining] = useState(false);
  const [rainFee, setRainFee] = useState(0);
  const [estimating, setEstimating] = useState(false);

  useEffect(() => {
    if (defaultLocation?.address) {
      setForm(prev => ({ 
        ...prev, 
        deliveryAddress: defaultLocation.address, 
        deliveryCoordinates: defaultLocation.lat && defaultLocation.lng ? { lat: defaultLocation.lat, lng: defaultLocation.lng } : null 
      }));
    }
  }, [defaultLocation]);

  useEffect(() => {
    const fetchEstimate = async () => {
      if (form.pickupCoordinates && form.deliveryCoordinates && form.pickupCoordinates.lat && form.deliveryCoordinates.lat) {
        setEstimating(true);
        try {
          const res = await estimateFee({
            pickupCoordinates: form.pickupCoordinates,
            deliveryCoordinates: form.deliveryCoordinates,
            serviceType: 'MUA_HO'
          });
          if (res && res.data && res.data.deliveryFee !== null) {
            setEstimatedFee(res.data.deliveryFee);
            setDistanceKm(res.data.distanceKm);
            setExtraSurcharge(res.data.extraSurcharge || 0);
            setSurchargeNote(res.data.surchargeNote || '');
            setIsRaining(res.data.isRaining || false);
            setRainFee(res.data.rainFee || 0);
          } else {
            setEstimatedFee(null);
            setDistanceKm(null);
            setExtraSurcharge(0);
            setSurchargeNote('');
            setIsRaining(false);
            setRainFee(0);
          }
        } catch (error) {
          console.error('Lỗi tính phí:', error);
          setEstimatedFee(null);
          setDistanceKm(null);
          setExtraSurcharge(0);
          setSurchargeNote('');
          setIsRaining(false);
          setRainFee(0);
        } finally {
          setEstimating(false);
        }
      } else {
        setEstimatedFee(null);
        setDistanceKm(null);
        setIsRaining(false);
        setRainFee(0);
      }
    };

    const timer = setTimeout(() => {
      fetchEstimate();
    }, 500);

    return () => clearTimeout(timer);
  }, [form.pickupCoordinates, form.deliveryCoordinates]);

  const handleSubmit = (e, receive = onBooking) => {
    e.preventDefault();
    // Không cần bắt buộc điểm lấy hoặc điểm giao, để trống cũng được
    // Không cần validate tên/SĐT nữa vì Backend/App đã tự móc ra từ phiên Đăng nhập
    // if (!form.customerName.trim() || !form.customerPhone.trim()) { ... }

    return receive({
      serviceType: 'MUA_HO',
      customerName: customerData?.name || 'Khách Vãng Lai',
      customerPhone: defaultPhone || 'Chưa rõ',
      pickupAddress: form.pickupAddress.trim(),
      pickupCoordinates: form.pickupCoordinates || null,
      deliveryAddress: form.deliveryAddress.trim(),
      deliveryCoordinates: form.deliveryCoordinates || null,
      note: form.note.trim(),
      senderPhone: form.senderPhone.trim() || defaultPhone,
      receiverPhone: form.receiverPhone.trim() || '',
      receiverPhone2: '',
      deliveryFee: estimatedFee !== null ? estimatedFee : 5000,
      purchaseFeeIncluded: true,
      extraSurcharge: extraSurcharge || 0,
      packageDetails: {
        description: 'MUA HỘ',
        itemsToBuy: []
      }
    });
  };
  useVoucherForm(voucher, receive => handleSubmit({ preventDefault() {} }, receive), [form, estimatedFee, extraSurcharge, defaultPhone, customerData]);


  return (
    <form onSubmit={handleSubmit} className="booking-form space-y-4">

      {/* THÔNG TIN HÀNH TRÌNH */}
      <div className="bg-white p-4 rounded-2xl border border-gray-100 flex flex-col gap-4">

        {/* ĐIỂM MUA HÀNG (QUÁN) */}
        <div className="flex items-start gap-4">
          <div className="flex flex-col items-center mt-1">
            <div className="w-4 h-4 rounded-full bg-blue-100 flex items-center justify-center">
              <div className="w-1.5 h-1.5 rounded-full bg-blue-600"></div>
            </div>
            <div className="w-0.5 h-10 bg-gray-200 mt-1"></div>
          </div>
          <div className="flex-1 border-b border-gray-100 pb-3">
            <label className="text-xs font-bold text-gray-400 uppercase tracking-wider block mb-1">
              MUA Ở ĐÂU (ĐỂ TRỐNG NẾU MUA NHIỀU NƠI)
            </label>
            <div className="flex flex-col gap-2 relative">
              <AddressAutocompleteInput 
                value={form.pickupAddress}
                onChangeText={txt => setForm(prev => ({...prev, pickupAddress: txt}))}
                onSelectCoordinates={coords => setForm(prev => ({...prev, pickupCoordinates: coords}))}
                placeholder="VD: Để trống nếu mua nhiều nơi..."
                onClickMapIcon={(query) => setMapConfig({ type: 'pickup', pos: form.pickupCoordinates ? [form.pickupCoordinates.lat, form.pickupCoordinates.lng] : null, query })}
                className="bg-white border text-sm font-semibold border-gray-100 rounded-xl focus-within:border-blue-300"
              />
            </div>
          </div>
        </div>

        {/* ĐIỂM GIAO ĐẾN */}
        <div className="flex items-start gap-4 -mt-1">
          <div className="flex flex-col items-center mt-1">
            <div className="w-4 h-4 rounded-full bg-blue-100 flex items-center justify-center">
              <div className="w-1.5 h-1.5 rounded-full bg-blue-600"></div>
            </div>
          </div>
          <div className="flex-1">
            <label className="text-xs font-bold text-gray-400 uppercase tracking-wider block mb-1">
              GIAO ĐẾN ĐÂU (CÓ THỂ ĐỂ TRỐNG)
            </label>
            <div className="flex flex-col gap-2 relative mt-1">
                <AddressAutocompleteInput 
                  value={form.deliveryAddress}
                  onChangeText={txt => setForm(prev => ({...prev, deliveryAddress: txt}))}
                  onSelectCoordinates={coords => setForm(prev => ({...prev, deliveryCoordinates: coords}))}
                  placeholder="Nhập địa chỉ nhận hoặc để trống..."
                  onClickMapIcon={(query) => setMapConfig({ type: 'delivery', pos: form.deliveryCoordinates ? [form.deliveryCoordinates.lat, form.deliveryCoordinates.lng] : null, query })}
                  className="bg-white border text-sm font-semibold border-gray-100 rounded-xl focus-within:border-sky-300"
                />
                <input 
                  type="tel"
                  placeholder="SĐT Khách Đặt (Tại Điểm Giao)"
                  className="w-full text-xs font-semibold text-blue-600 outline-none p-3 mt-2 bg-gray-50 border border-gray-100 rounded-xl focus:border-blue-300 transition-colors"
                  value={form.receiverPhone}
                  onChange={e => setForm({...form, receiverPhone: e.target.value})}
                />
            </div>
          </div>
        </div>

      </div>



      {/* GHI CHÚ MUA HỘ MÓN GÌ */}
      <div className="bg-white p-4 rounded-2xl border border-gray-100 space-y-3">
        <label className="text-xs font-bold text-gray-400 uppercase tracking-wider block">GHI CHÚ / MUA MÓN GÌ?</label>
        <div>
          <textarea 
            rows="3"
            placeholder="VD: Mua 1 ly trà sữa truyền thống (ít đá, nhiều ngọt)..."
            className="w-full text-sm text-gray-800 bg-gray-50 border border-gray-100 p-3 rounded-xl outline-none focus:border-blue-200 focus:bg-white transition-colors resize-none"
            value={form.note}
            onChange={e => setForm({...form, note: e.target.value})}
          ></textarea>
        </div>
      </div>

      {/* THÔNG TIN KHÁCH HÀNG */}
      {/* ĐÃ ẨN KHỐI THÔNG TIN KHÁCH HÀNG - LẤY TỰ ĐỘNG TỪ ACCOUNT */}

      {/* KHUYẾN CÁO */}
      <div className="bg-blue-50 border border-blue-100 p-3 rounded-xl flex items-start gap-2">
        <div className="text-blue-500 mt-0.5"><Navigation size={18} /></div>
        <div className="text-xs text-blue-800 leading-relaxed font-medium flex-1">
          {estimatedFee !== null ? (
            <>
              <div>
                Cước tạm tính: <strong className="text-lg text-blue-600">{(voucher?.settlement?.shippingFee ?? (estimatedFee + extraSurcharge)).toLocaleString('vi-VN')}đ</strong> {distanceKm ? `(~${distanceKm.toFixed(1)}km)` : ''}.
              </div>
              <div className="text-emerald-700 font-bold text-xs mt-1">
                🛒 Đã cộng thêm 5.000đ phí mua hộ vào cước đơn hàng.
              </div>
              {isRaining && rainFee > 0 && (
                <div className="text-amber-600 font-bold text-xs mt-1">
                  🌧️ Đã bao gồm phụ phí mưa +{rainFee.toLocaleString('vi-VN')}đ
                </div>
              )}
              {extraSurcharge > 0 && (
                <div className="text-red-500 text-xs mt-1">
                  <strong>+ {extraSurcharge.toLocaleString('vi-VN')}đ</strong> {surchargeNote}
                </div>
              )}
              <div className="mt-1">Giá món đồ sẽ được Tổng đài báo qua số điện thoại để bạn xác nhận.</div>
            </>
          ) : (
            <>
              <div className="text-emerald-700 font-bold mb-1">
                🛒 Phí mua hộ: +5.000đ / đơn (tự động cộng vào phí giao hàng).
              </div>
              <div>
                Bạn chỉ trả tiền sau khi nhận được hàng. Giá món đồ và Phí đi lấy sẽ được Tổng đài báo qua số điện thoại để bạn xác nhận.
              </div>
            </>
          )}
        </div>
      </div>

      {/* SUBMIT BUTTON */}
      <div className="mt-6">
        <button 

          disabled={loading}
          type="submit"
          className="ui-action w-full bg-blue-600 active:bg-blue-700 text-white font-bold text-sm sm:text-base py-3 sm:py-4 rounded-xl sm:rounded-2xl shadow-none active:scale-[0.98] transition-all disabled:opacity-50 disabled:active:scale-100 flex items-center justify-center gap-2"
        >
          {loading ? (
            <>
              <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
              <span>ĐANG XỬ LÝ...</span>
            </>
          ) : (
            <div className="flex items-center gap-2">
              <ShoppingBag size={20} />
              <span>GỞI ĐƠN MUA HỘ</span>
            </div>
          )}
        </button>
      </div>

      <LocationPicker 
        isOpen={mapConfig !== null}
        onClose={() => setMapConfig(null)}
        initialLocation={mapConfig?.pos ? { lat: mapConfig.pos[0], lng: mapConfig.pos[1] } : defaultLocation}
        initialSearchQuery={mapConfig?.query}
        onSelect={(loc) => {
          if (mapConfig?.type === 'pickup') {
            setForm({ ...form, pickupAddress: loc.address, pickupCoordinates: { lat: loc.lat, lng: loc.lng } });
          } else if (mapConfig?.type === 'delivery') {
            setForm({ ...form, deliveryAddress: loc.address, deliveryCoordinates: { lat: loc.lat, lng: loc.lng } });
          }
        }}
      />
    </form>
  );
}
