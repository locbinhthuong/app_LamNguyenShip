import useVoucherBooking, { useVoucherForm } from '../../components/booking/useVoucherBooking';
import React, { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, MapPin, CheckCircle, Loader2 } from 'lucide-react';
import { Geolocation } from '@capacitor/geolocation';
import { api, getCustomerProfile } from '../../services/api';
import LocationPicker from '../../components/LocationPicker';
import { useToast } from '../../context/ToastContext';

const AloFoodCheckout = () => {
  const navigate = useNavigate();
  const voucherBooking = useVoucherBooking();
  const { id } = useParams();
  const { showToast } = useToast();
  
  const [restaurant, setRestaurant] = useState(null);
  const [cartItems, setCartItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingFee, setLoadingFee] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  
  const [deliveryAddress, setDeliveryAddress] = useState('Đang lấy vị trí...');
  const [deliveryCoordinates, setDeliveryCoordinates] = useState(null);
  const [showLocationPicker, setShowLocationPicker] = useState(false);
  
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [note, setNote] = useState('');
  
  const [showEditInfo, setShowEditInfo] = useState(false);
  const [tempName, setTempName] = useState('');
  const [tempPhone, setTempPhone] = useState('');
  const [tempDeliveryAddress, setTempDeliveryAddress] = useState('');
  const [tempDeliveryCoordinates, setTempDeliveryCoordinates] = useState(null);
  
  const [scheduledTime, setScheduledTime] = useState('');

  const [distance, setDistance] = useState(0);
  const [deliveryFee, setDeliveryFee] = useState(15000); // Base fee
  const [extraSurcharge, setExtraSurcharge] = useState(0);
  const [surchargeNote, setSurchargeNote] = useState('');
  const [isRaining, setIsRaining] = useState(false);
  const [rainFee, setRainFee] = useState(0);
  const [feeEstimated, setFeeEstimated] = useState(false);
  
  const foodTotal = cartItems.reduce((sum, item) => sum + (item.price * item.quantity), 0);
  const totalAmount = foodTotal + deliveryFee + extraSurcharge;

  useEffect(() => {
    const fetchDistanceAndFee = async () => {
      if (!restaurant?.defaultLocation || !deliveryCoordinates) return;
      
      setLoadingFee(true);
      try {
        const res = await api.post('/orders/estimate-fee', {
          pickupCoordinates: restaurant.defaultLocation,
          deliveryCoordinates: deliveryCoordinates,
          serviceType: 'GIAO_HANG',
          subServiceType: 'GIAO_DO_AN'
        });
        
        if (res.data?.success && res.data?.data) {
          setDistance(res.data.data.distanceKm || 0);
          setDeliveryFee(res.data.data.deliveryFee || 15000);
          setExtraSurcharge(res.data.data.extraSurcharge || 0);
          setSurchargeNote(res.data.data.surchargeNote || '');
          setIsRaining(Boolean(res.data.data.isRaining));
          setRainFee(res.data.data.rainFee || 0);
          setFeeEstimated(true);
        } else {
          setDeliveryFee(15000); // Fallback
          setExtraSurcharge(0);
          setSurchargeNote('');
          setIsRaining(false);
          setRainFee(0);
          setFeeEstimated(false);
        }
      } catch (err) {
        console.error('Lỗi tính phí ship:', err);
        setDeliveryFee(15000); // Fallback
        setExtraSurcharge(0);
        setSurchargeNote('');
        setIsRaining(false);
        setRainFee(0);
        setFeeEstimated(false);
      } finally {
        setLoadingFee(false);
      }
    };
    
    fetchDistanceAndFee();
  }, [restaurant, deliveryCoordinates]);

  useEffect(() => {
    fetchData();
  }, [id]);

  const fetchData = async () => {
    try {
      // 1. Fetch user profile
      const userRes = await getCustomerProfile();
      if (userRes.data) {
        setCustomerName(userRes.data.name);
        setCustomerPhone(userRes.data.phone);
        
        // Ưu tiên vị trí đã ghim trên Trang chủ (sessionStorage), sau đó tới defaultLocation trong hồ sơ
        let resolvedLoc = null;
        try {
          const savedLocStr = sessionStorage.getItem('savedLocation');
          if (savedLocStr) {
            const parsed = JSON.parse(savedLocStr);
            if (parsed.lat && parsed.lng && parsed.address && !parsed.address.includes('Chưa xác định')) {
              resolvedLoc = parsed;
            }
          }
        } catch (e) {}

        if (resolvedLoc) {
          setDeliveryCoordinates(resolvedLoc);
          setDeliveryAddress(resolvedLoc.address);
        } else if (userRes.data.defaultLocation?.lat) {
          setDeliveryCoordinates(userRes.data.defaultLocation);
          setDeliveryAddress(userRes.data.defaultLocation.address);
        } else {
          getLocationFromDevice();
        }
      }

      // 2. Fetch Restaurant & Menu
      const res = await api.get(`/alofood/restaurants/${id}/menu`);
      if (res.data.success) {
        setRestaurant(res.data.data.restaurant);
        const menuItems = res.data.data.menuItems;
        
        // 3. Build cart from session
        const savedCart = JSON.parse(sessionStorage.getItem(`alofood_cart_${id}`) || '{}');
        const items = [];
        for (const [itemId, qty] of Object.entries(savedCart)) {
          const m = menuItems.find(x => x._id === itemId);
          if (m) {
            items.push({
              _id: m._id,
              name: m.name,
              price: m.price,
              quantity: qty,
              image: m.image,
              note: ''
            });
          }
        }
        
        if (items.length === 0) {
          showToast('Giỏ hàng trống!', 'warning');
          navigate(-1);
          return;
        }
        setCartItems(items);
      }
    } catch (error) {
      console.error('Lỗi lấy thông tin:', error);
    } finally {
      setLoading(false);
    }
  };

  const getLocationFromDevice = async () => {
    try {
      let coords = null;
      try {
        const pos = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 7000 });
        coords = pos.coords;
      } catch (capErr) {
        if ('geolocation' in navigator) {
          coords = await new Promise((resolve, reject) => {
            navigator.geolocation.getCurrentPosition(p => resolve(p.coords), reject, { enableHighAccuracy: true, timeout: 5000 });
          });
        }
      }
      if (coords) {
        const lat = coords.latitude;
        const lng = coords.longitude;
        const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}`);
        const data = await res.json();
        if (data && data.display_name) {
          setDeliveryCoordinates({ lat, lng, address: data.display_name });
          setDeliveryAddress(data.display_name);
          return;
        }
      }
      setDeliveryAddress('Chưa xác định toạ độ. Bấm để chọn.');
    } catch (err) {
      setDeliveryAddress('Chưa xác định toạ độ. Bấm để chọn.');
    }
  };

  const updateItemNote = (itemId, itemNote) => {
    setCartItems(prev => prev.map(item => item._id === itemId ? { ...item, note: itemNote } : item));
  };

  const openEditInfo = () => {
    setTempName(customerName);
    setTempPhone(customerPhone);
    setTempDeliveryAddress(deliveryAddress);
    setTempDeliveryCoordinates(deliveryCoordinates);
    setShowEditInfo(true);
  };

  const prepareOrder = receive => {
    if (loading || loadingFee || !deliveryCoordinates?.lat) {
      showToast('Vui lòng chọn địa chỉ và đợi tính phí giao hàng.', 'warning');
      return;
    }
      const payload = {
        shopId: id,
        cartItems,
        foodTotal,
        deliveryFee,
        distance: distance ? parseFloat(distance.toFixed(1)) : 0,
        totalAmount,
        deliveryAddress: deliveryCoordinates.address || deliveryAddress,
        deliveryCoordinates,
        customerName,
        customerPhone,
        note,
        scheduledTime: scheduledTime ? new Date(scheduledTime).toISOString() : null,
        extraSurcharge,
        rainFeeIncluded: feeEstimated
      };

    return receive({ ...payload, serviceType: 'ALOFOOD' });
  };
  useVoucherForm(voucherBooking, prepareOrder, [id, cartItems, foodTotal, deliveryFee, distance, totalAmount, deliveryAddress, deliveryCoordinates, customerName, customerPhone, note, scheduledTime, extraSurcharge, feeEstimated, loading, loadingFee]);
  const handlePlaceOrder = async () => {
    setSubmitting(true);
    try {
      await prepareOrder(payload => voucherBooking.run(payload, async finalPayload => {
      const res = await api.post('/alofood/order', finalPayload);
      if (res.data.success) {
        // Clear cart
        sessionStorage.removeItem(`alofood_cart_${id}`);
        showToast('Đặt món thành công! Đang chờ quán xác nhận đơn.', 'success');
        const createdOrderId = res.data.data?._id;
        navigate(createdOrderId ? `/customer/order/${createdOrderId}` : '/customer/activity');
      }
      }));
    } catch (error) {
      showToast('Lỗi đặt đơn: ' + (error.response?.data?.message || 'Vui lòng thử lại sau.'), 'error');
    } finally { setSubmitting(false); }
  };
  const payableTotal = foodTotal + (voucherBooking.settlement?.shippingFee ?? (deliveryFee + extraSurcharge));

  if (loading) return <div className="p-10 text-center">Đang chuẩn bị...</div>;

  return (
    <div className="food-detail-page flex flex-col flex-1 w-full max-w-5xl mx-auto bg-gray-50 font-sans min-h-screen">
      {/* HEADER */}
      <div className="ui-page-header shrink-0 bg-white px-5 py-4 safe-pt sticky top-0 z-40 flex items-center justify-between shadow-none border-b border-gray-100">
        <button onClick={() => navigate(-1)} className="p-2 -ml-2 text-gray-600 active:scale-[0.85] transition-transform duration-300 bg-gray-50 rounded-full">
          <ArrowLeft size={22} />
        </button>
        <span className="font-bold text-gray-800 flex-1 text-center pr-8 text-lg">Xác Nhận Đơn</span>
      </div>

      <div className="flex-1 overflow-y-auto pb-32">
        {voucherBooking.element}
        {/* Địa chỉ giao */}
        <div className="bg-white p-4 mb-2 shadow-none">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2 text-sm font-bold text-gray-800">
              <MapPin size={18} className="text-blue-500" /> Giao đến
            </div>
            <button 
              onClick={() => setShowLocationPicker(true)} 
              className="text-blue-600 font-bold text-xs flex items-center gap-1 active:scale-95 transition-transform bg-blue-50 px-2 py-1 rounded"
            >
              <MapPin size={14} /> Ghim bản đồ
            </button>
          </div>
          <div 
            onClick={openEditInfo}
            className="flex items-center justify-between bg-gray-50 p-3 rounded-xl border border-gray-200 cursor-pointer hover:bg-gray-100 transition-colors"
          >
            <div className="flex-1 pr-3">
              <p className="font-bold text-gray-800 text-sm mb-1">{customerName} - {customerPhone}</p>
              <p className="text-gray-500 text-xs line-clamp-2">{deliveryAddress}</p>
            </div>
            <span className="text-blue-600 text-xs font-bold whitespace-nowrap">Thay đổi</span>
          </div>
        </div>

        {/* Hẹn giờ nhận đơn */}
        <div className="bg-white p-4 mb-2 shadow-none">
          <div className="flex items-center gap-2 mb-2 text-sm font-bold text-gray-800">
             Hẹn giờ nhận đơn (Tùy chọn)
          </div>
          <input 
            type="datetime-local" 
            value={scheduledTime}
            onChange={e => setScheduledTime(e.target.value)}
            className="w-full bg-gray-50 border border-gray-200 rounded-lg p-2.5 text-sm outline-none focus:border-blue-500"
          />
          <p className="text-xs text-gray-500 mt-1">Bỏ trống nếu bạn muốn tài xế giao ngay bây giờ.</p>
        </div>

        {/* Danh sách món */}
        <div className="bg-white p-4 mb-2 shadow-none">
          <div className="font-bold text-gray-800 mb-3 border-b border-gray-100 pb-2">{restaurant?.shopName}</div>
          <div className="space-y-4">
            {cartItems.map(item => (
              <div key={item._id} className="flex flex-col gap-1.5 border-b border-gray-50 pb-3 last:border-0 last:pb-0">
                <div className="flex justify-between items-start">
                  <div className="flex gap-2">
                    <div className="font-bold text-blue-600 text-sm">{item.quantity}x</div>
                    <div>
                      <p className="text-sm font-bold text-gray-800">{item.name}</p>
                    </div>
                  </div>
                  <div className="font-medium text-sm text-gray-800">
                    {(item.price * item.quantity).toLocaleString('vi-VN')}đ
                  </div>
                </div>
                <input
                  type="text"
                  placeholder="Ghi chú món này (VD: ít đá, không hành...)"
                  value={item.note || ''}
                  onChange={e => updateItemNote(item._id, e.target.value)}
                  className="ml-6 bg-gray-50 border border-gray-100 rounded-lg px-2.5 py-1.5 text-xs text-gray-700 outline-none focus:border-blue-400"
                />
              </div>
            ))}
          </div>
          <div className="mt-4 pt-3 border-t border-gray-100 border-dashed">
            <input 
              type="text" 
              placeholder="Ghi chú chung cho quán / tài xế (Vd: lấy thêm đũa muỗng...)"
              value={note}
              onChange={e => setNote(e.target.value)}
              className="w-full bg-gray-50 border border-gray-200 rounded-lg p-2.5 text-sm outline-none focus:border-blue-500"
            />
          </div>
        </div>

        {/* Tổng kết tiền */}
        <div className="bg-white p-4 mb-2 shadow-none">
          <h3 className="font-bold text-gray-800 mb-3">Chi tiết thanh toán</h3>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between text-gray-600">
              <span>Tổng tiền món</span>
              <span>{foodTotal.toLocaleString('vi-VN')}đ</span>
            </div>
            <div className="flex justify-between text-gray-600">
              <span>
                Phí giao hàng 
                {distance > 0 && <span className="text-xs text-blue-600 ml-1">({distance.toFixed(1)} km)</span>}
              </span>
              <span>
                {loadingFee ? <Loader2 size={16} className="animate-spin text-gray-400" /> : `${deliveryFee.toLocaleString('vi-VN')}đ`}
              </span>
            </div>
            {isRaining && rainFee > 0 && (
              <div className="flex justify-between text-amber-600 text-xs font-semibold">
                <span>🌧️ Phụ phí trời mưa (đã cộng vào phí ship)</span>
                <span>+{rainFee.toLocaleString('vi-VN')}đ</span>
              </div>
            )}
            {extraSurcharge > 0 && (
              <div className="flex justify-between text-red-500 mt-1">
                <span className="text-xs">{surchargeNote}</span>
                <span className="text-sm font-bold">+{extraSurcharge.toLocaleString('vi-VN')}đ</span>
              </div>
            )}
            <div className="flex justify-between font-bold text-gray-900 pt-2 border-t border-gray-100">
              <span>Tổng thanh toán</span>
              <span className="text-red-500 text-lg">{payableTotal.toLocaleString('vi-VN')}đ</span>
            </div>
          </div>
        </div>
        
        <div className="p-4 flex items-start gap-3 bg-blue-50/50 m-4 rounded-xl border border-blue-100">
          <CheckCircle className="text-blue-500 shrink-0 mt-0.5" size={18} />
          <p className="text-xs text-blue-800 font-medium">
            Thanh toán tiền mặt cho tài xế khi nhận hàng (Bao gồm tiền món ăn và phí ship).
          </p>
        </div>
      </div>

      {/* FOOTER */}
      <div className="food-action-bar fixed bottom-0 left-0 right-0 bg-white border-t border-gray-100 p-4 safe-pb z-40">
        <button 
          onClick={handlePlaceOrder}
          disabled={submitting || loadingFee}
          className={`w-full text-white font-bold py-3.5 rounded-xl shadow-none flex items-center justify-between px-5 transition-all ${submitting || loadingFee ? 'bg-gray-400 shadow-none' : 'bg-orange-500 shadow-none'}`}
        >
          <span className="text-sm">{loadingFee ? 'Đang tính phí giao hàng...' : 'Đặt món (Tiền mặt)'}</span>
          <span className="text-lg flex items-center gap-2">
            {loadingFee ? <Loader2 className="animate-spin" size={20} /> : `${payableTotal.toLocaleString('vi-VN')}đ`}
            <ArrowLeft className="rotate-180" size={18} />
          </span>
        </button>
      </div>

      {/* LOCATION MODAL */}
      {showLocationPicker && (
        <LocationPicker 
          isOpen={showLocationPicker}
          onClose={() => setShowLocationPicker(false)}
          onSelect={(loc) => {
            if (showEditInfo) {
              setTempDeliveryCoordinates(loc);
              setTempDeliveryAddress(loc.address);
            } else {
              setDeliveryCoordinates(loc);
              setDeliveryAddress(loc.address);
            }
            setShowLocationPicker(false);
          }}
          initialLocation={showEditInfo ? tempDeliveryCoordinates : deliveryCoordinates}
        />
      )}

      {/* EDIT DELIVERY INFO MODAL */}
      {showEditInfo && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md p-5">
            <h3 className="font-bold text-lg mb-4 text-gray-800">Thông tin nhận hàng</h3>
            <div className="space-y-4">
              <div>
                <label className="text-sm font-medium text-gray-700 block mb-1">Tên người nhận</label>
                <input 
                  type="text" 
                  value={tempName} 
                  onChange={e => setTempName(e.target.value)} 
                  className="w-full border border-gray-200 rounded-xl p-3 outline-none focus:border-blue-500 bg-gray-50 text-sm" 
                  placeholder="Nhập tên người nhận"
                />
              </div>
              <div>
                <label className="text-sm font-medium text-gray-700 block mb-1">Số điện thoại</label>
                <input 
                  type="tel" 
                  value={tempPhone} 
                  onChange={e => setTempPhone(e.target.value)} 
                  className="w-full border border-gray-200 rounded-xl p-3 outline-none focus:border-blue-500 bg-gray-50 text-sm" 
                  placeholder="Nhập số điện thoại"
                />
              </div>
              <div>
                <label className="text-sm font-medium text-gray-700 block mb-1">Địa chỉ giao hàng</label>
                <div 
                  onClick={() => setShowLocationPicker(true)} 
                  className="p-3 border border-gray-200 rounded-xl bg-gray-50 text-sm text-gray-600 cursor-pointer hover:bg-gray-100 flex justify-between items-center"
                >
                  <span className="line-clamp-2 flex-1 pr-2">{tempDeliveryAddress}</span>
                  <span className="text-blue-500 font-bold whitespace-nowrap text-xs">Sửa</span>
                </div>
              </div>
            </div>
            <div className="flex gap-3 mt-6">
              <button 
                onClick={() => setShowEditInfo(false)} 
                className="flex-1 py-3 rounded-xl bg-gray-100 font-bold text-gray-700 active:scale-95 transition-transform"
              >
                Hủy
              </button>
              <button 
                onClick={() => { 
                  if (!tempName || !tempPhone) {
                    showToast('Vui lòng nhập tên và số điện thoại!', 'warning');
                    return;
                  }
                  setCustomerName(tempName); 
                  setCustomerPhone(tempPhone); 
                  if (tempDeliveryCoordinates) {
                    setDeliveryCoordinates(tempDeliveryCoordinates);
                    setDeliveryAddress(tempDeliveryAddress);
                  }
                  setShowEditInfo(false); 
                }} 
                className="flex-1 py-3 rounded-xl bg-blue-600 font-bold text-white active:scale-95 transition-transform shadow-none"
              >
                Xác nhận
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AloFoodCheckout;
