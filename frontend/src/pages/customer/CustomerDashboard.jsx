import HomeIdentity from '../../components/HomeIdentity';
import useAnnouncements from '../../hooks/useAnnouncements';
import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { MapPin, Clock, Package, CarFront, ShoppingBag, Headset, ChevronRight, Newspaper, Gift, Utensils, Truck, AlertCircle, X } from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import LocationPicker from '../../components/LocationPicker';
import AccountVerificationModal from '../../components/AccountVerificationModal';
import { ShieldAlert } from 'lucide-react';
import { getMyOrders, api, getFullImageUrl } from '../../services/api';

const CustomerDashboard = () => {
  const navigate = useNavigate();
  const [address, setAddress] = useState('Đang tìm vị trí...');
  const [locationDetails, setLocationDetails] = useState(null); // {lat, lng, address}
  const [showLocationPicker, setShowLocationPicker] = useState(false);
  const { items: announcements } = useAnnouncements();
  const [currentSlide, setCurrentSlide] = useState(0);
  const [activeOrders, setActiveOrders] = useState([]);
  const [showVerificationModal, setShowVerificationModal] = useState(false);
  const [customerData, setCustomerData] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('customerData') || '{}');
    } catch (e) {
      return {};
    }
  });
  const [customerName, setCustomerName] = useState(() => {
    try {
      const savedUser = JSON.parse(localStorage.getItem('customerData') || '{}');
      return savedUser.name || '';
    } catch (e) {
      return '';
    }
  });
  const isAuthenticated = !!localStorage.getItem('customerToken');

  useEffect(() => { setCurrentSlide(0); }, [announcements.length]);
  const banners = announcements.filter(a => a.type === 'BANNER');

  useEffect(() => {
    // Ưu tiên đọc từ sessionStorage (vị trí tạm thời trong phiên làm việc)
    const saved = sessionStorage.getItem('savedLocation');
    if (saved) {
      try {
        const loc = JSON.parse(saved);
        if (loc && loc.lat && loc.lng) {
          setLocationDetails(loc);
          const shortAddress = (loc.address || '').split(',').slice(0, 3).join(', ');
          setAddress(shortAddress || 'Vị trí đã chọn');
          return;
        }
      } catch (e) {}
    }

    const detectLocation = async () => {
      try {
        let lat, lng;
        if (Capacitor.isNativePlatform()) {
          const perm = await Geolocation.checkPermissions();
          if (perm.location !== 'granted') {
            await Geolocation.requestPermissions();
          }
          const pos = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 7000 });
          lat = pos.coords.latitude;
          lng = pos.coords.longitude;
        } else if ('geolocation' in navigator) {
          const pos = await new Promise((resolve, reject) => {
            navigator.geolocation.getCurrentPosition(resolve, reject, {
              enableHighAccuracy: true,
              timeout: 10000,
              maximumAge: 30000
            });
          });
          lat = pos.coords.latitude;
          lng = pos.coords.longitude;
        } else {
          setAddress('Trình duyệt không hỗ trợ GPS');
          return;
        }

        try {
          const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&accept-language=vi`);
          const data = await res.json();
          if (data && data.display_name) {
            const shortAddress = data.display_name.split(',').slice(0, 3).join(', ');
            setAddress(shortAddress);
            const locData = { lat, lng, address: data.display_name };
            setLocationDetails(locData);
            sessionStorage.setItem('savedLocation', JSON.stringify(locData));
          } else {
            const fallbackAddr = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
            setAddress('Vị trí hiện tại của bạn');
            const locData = { lat, lng, address: fallbackAddr };
            setLocationDetails(locData);
            sessionStorage.setItem('savedLocation', JSON.stringify(locData));
          }
        } catch (error) {
          const locData = { lat, lng, address: 'Vị trí hiện tại của bạn' };
          setAddress('Vị trí hiện tại của bạn');
          setLocationDetails(locData);
          sessionStorage.setItem('savedLocation', JSON.stringify(locData));
        }
      } catch (err) {
        setAddress('Chưa cấp quyền GPS. Bấm để chọn vị trí.');
      }
    };

    detectLocation();
  }, []);

  // Lấy đơn hàng đang diễn ra để hiển thị thanh theo dõi nhanh trên Trang chủ
  useEffect(() => {
    if (!isAuthenticated) {
      setActiveOrders([]);
      return;
    }

    const fetchOngoingOrders = async () => {
      try {
        const res = await getMyOrders();
        if (res && res.success && Array.isArray(res.data)) {
          const ongoing = res.data.filter(o =>
            ['DRAFT', 'WAITING_SHOP', 'PENDING', 'ACCEPTED', 'PICKED_UP', 'DELIVERING'].includes(o.status)
          );
          setActiveOrders(ongoing);
        }
      } catch (err) {
        console.error('Lỗi lấy đơn đang chạy:', err);
      }
    };

    fetchOngoingOrders();

    const handleRefreshOrders = () => fetchOngoingOrders();
    window.addEventListener('refresh_orders_data', handleRefreshOrders);
    window.addEventListener('order_deleted_event', handleRefreshOrders);
    return () => {
      window.removeEventListener('refresh_orders_data', handleRefreshOrders);
      window.removeEventListener('order_deleted_event', handleRefreshOrders);
    };
  }, [isAuthenticated]);

  // Tự động trượt Slider mỗi 3 giây
  useEffect(() => {
    if (banners.length <= 1) return;
    const interval = setInterval(() => {
      setCurrentSlide(prev => (prev + 1) % banners.length);
    }, 3000);
    return () => clearInterval(interval);
  }, [banners.length]);

  const handleLocationSelect = (loc) => {
    setLocationDetails(loc);
    sessionStorage.setItem('savedLocation', JSON.stringify(loc));
    const shortAddress = (loc.address || '').split(',').slice(0, 3).join(', ');
    setAddress(shortAddress || 'Vị trí đã chọn');
  };

  useEffect(() => {
    const fetchProfile = async () => {
      if (isAuthenticated) {
        try {
          const res = await api.get('/auth/customer/me');
          if (res.data && res.data.success) {
            setCustomerName(res.data.data.name);
            localStorage.setItem('customerData', JSON.stringify(res.data.data));
          }
        } catch (error) {
          console.error(error);
        }
      }
    };
    fetchProfile();
  }, [isAuthenticated]);

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour >= 5 && hour < 12) return 'Chào buổi sáng';
    if (hour >= 12 && hour < 14) return 'Chào buổi trưa';
    if (hour >= 14 && hour < 18) return 'Chào buổi chiều';
    return 'Chào buổi tối';
  };

  const handleServiceClick = (serviceType) => {
    if (!isAuthenticated) {
      localStorage.setItem('intendedService', serviceType);
      navigate('/login');
      return;
    }

    const currentCust = JSON.parse(localStorage.getItem('customerData') || '{}');
    if (currentCust.verificationStatus && currentCust.verificationStatus !== 'VERIFIED') {
      setShowVerificationModal(true);
      return;
    }

    if (serviceType === 'ALOFOOD') {
      navigate('/alofood');
    } else {
      navigate(`/customer/book/${serviceType}`);
    }
  };

  const getActiveOrderLabel = (order) => {
    if (order.status === 'DRAFT') {
      if (order.adminReviewed && order.deliveryFee > 0) {
        return {
          title: `💰 Đã có báo giá: ${order.deliveryFee.toLocaleString('vi-VN')}đ`,
          subtitle: 'Bấm vào đây để xác nhận đặt đơn ngay!',
          urgent: true
        };
      }
      return {
        title: '⏳ Tổng đài đang tính phí cho đơn của bạn',
        subtitle: `Mã đơn #${order.orderCode || order._id.slice(-6).toUpperCase()}`,
        urgent: false
      };
    }
    if (order.status === 'WAITING_SHOP') {
      return {
        title: '🍲 Đang chờ quán xác nhận đơn đồ ăn',
        subtitle: order.pickupAddress || 'AloFood',
        urgent: false
      };
    }
    if (order.status === 'PENDING') {
      return {
        title: '🔍 Hệ thống đang tìm tài xế gần bạn...',
        subtitle: order.deliveryAddress || order.pickupAddress,
        urgent: false
      };
    }
    if (order.status === 'ACCEPTED') {
      const driverName = order.assignedTo?.name || 'Tài xế';
      const plate = order.assignedTo?.licensePlate || order.assignedTo?.vehiclePlate || '';
      return {
        title: order.serviceType === 'DAT_XE' ? `🛵 ${driverName} đang đến đón bạn` : `🛵 ${driverName} đang đi lấy hàng`,
        subtitle: plate ? `Biển số: ${plate} • Bấm để xem bản đồ` : 'Bấm để theo dõi vị trí tài xế',
        urgent: false
      };
    }
    return {
      title: order.serviceType === 'DAT_XE' ? '🚀 Đang trong hành trình di chuyển' : '🚀 Tài xế đang giao hàng đến bạn',
      subtitle: order.assignedTo?.name ? `Tài xế: ${order.assignedTo.name} • Xem bản đồ trực tiếp` : 'Bấm để xem lộ trình trực tiếp',
      urgent: false
    };
  };

  const primaryActiveOrder = activeOrders[0] || null;
  const activeOrderInfo = primaryActiveOrder ? getActiveOrderLabel(primaryActiveOrder) : null;

  return (
    <motion.div 
      initial={{ opacity: 0, x: -20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 20 }}
      transition={{ duration: 0.3 }}
      className="home-page"
    >
      <HomeIdentity address={address} name={customerName} phone={customerData.phone} avatar={customerData.avatar}
        shop={false} onLocation={() => setShowLocationPicker(true)} onNotifications={() => navigate('/customer/notifications')}  />

      {/* THANH NỔI ĐƠN HÀNG ĐANG DIỄN RA (LIVE ACTIVE ORDER BAR) */}
      <AnimatePresence>
        {primaryActiveOrder && activeOrderInfo && (
          <motion.div
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            onClick={() => navigate(`/customer/order/${primaryActiveOrder._id}`)}
            className={`home-live-order mb-5 p-4 rounded-2xl cursor-pointer shadow-none border transition-all active:scale-[0.99] flex items-center justify-between gap-3 ${
              activeOrderInfo.urgent
                ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-white border-amber-400 animate-pulse'
                : 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white border-blue-500'
            }`}
          >
            <div className="flex items-center gap-3.5 min-w-0 flex-1">
              <div className="w-11 h-11 rounded-xl bg-white/20 backdrop-blur-sm flex items-center justify-center shrink-0">
                {activeOrderInfo.urgent ? <AlertCircle size={22} className="text-white" /> : <Truck size={22} className="text-white" />}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider bg-white/20 px-2 py-0.5 rounded-full">
                    Đơn đang chạy {activeOrders.length > 1 ? `(+${activeOrders.length - 1})` : ''}
                  </span>
                </div>
                <h4 className="font-bold text-sm md:text-[15px] truncate mt-1">{activeOrderInfo.title}</h4>
                <p className="text-xs text-white/85 truncate mt-0.5">{activeOrderInfo.subtitle}</p>
              </div>
            </div>
            <div className="bg-white text-blue-600 px-3 py-2 rounded-xl text-xs font-bold shrink-0 flex items-center gap-1 shadow-none">
              <span>Theo dõi</span>
              <ChevronRight size={14} />
            </div>

    </motion.div>
        )}
      </AnimatePresence>

      {/* BANNER CẢNH BÁO XÁC MINH TÀI KHOẢN (CHỐNG BOM HÀNG) */}
      {customerData.verificationStatus && customerData.verificationStatus !== 'VERIFIED' && (
        <div 
          onClick={() => setShowVerificationModal(true)}
          className={`mb-6 p-4 rounded-2xl cursor-pointer border flex items-center justify-between gap-3 transition-all active:scale-[0.99] ${
            customerData.verificationStatus === 'PENDING'
              ? 'bg-amber-50 border-amber-300 text-amber-900'
              : customerData.verificationStatus === 'REJECTED'
              ? 'bg-red-50 border-red-300 text-red-900'
              : 'bg-blue-50 border-blue-300 text-blue-900'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              customerData.verificationStatus === 'PENDING' ? 'bg-amber-500 text-white animate-pulse' : 'bg-blue-600 text-white'
            }`}>
              <ShieldAlert size={20} />
            </div>
            <div className="min-w-0 flex-1">
              <h4 className="font-bold text-sm truncate">
                {customerData.verificationStatus === 'PENDING' 
                  ? '⏳ Đang chờ Admin xác minh SĐT/Zalo'
                  : customerData.verificationStatus === 'REJECTED'
                  ? '⚠️ Yêu cầu xác minh bị từ chối'
                  : '🛡️ Tài khoản chưa xác minh SĐT'}
              </h4>
              <p className="text-xs opacity-85 truncate mt-0.5">
                {customerData.verificationStatus === 'PENDING'
                  ? 'Nhấn vào đây để xem chi tiết hoặc liên hệ Admin duyệt ngay'
                  : 'Bấm để xác nhận số chính chủ và mở khóa đặt đơn'}
              </p>
            </div>
          </div>
          <div className="px-3 py-1.5 bg-white text-blue-600 rounded-xl text-xs font-bold shadow-none shrink-0 border border-blue-200">
            Chi tiết
          </div>
        </div>
      )}

      <section className="home-services">
        <h2>Dịch vụ nổi bật</h2>
        <div className="home-service-grid">
          <button type="button" onClick={() => handleServiceClick('GIAO_HANG')} className="home-service home-service-large home-service-primary"><span className="ui-icon-disc"><Package size={24} /></span><strong>Giao hàng</strong><small>Giao nhanh, tận nơi</small></button>
          <button type="button" onClick={() => handleServiceClick('ALOFOOD')} className="home-service home-service-large home-service-food"><span className="ui-icon-disc"><Utensils size={24} /></span><strong>AloFood</strong><small>Đặt món yêu thích</small></button>
          <button type="button" onClick={() => handleServiceClick('DAT_XE')} className="home-service"><span className="ui-icon-disc"><CarFront size={22} /></span><strong>Đặt xe</strong></button>
          <button type="button" onClick={() => handleServiceClick('MUA_HO')} className="home-service"><span className="ui-icon-disc"><ShoppingBag size={22} /></span><strong>Mua hộ</strong></button>
          <button type="button" onClick={() => handleServiceClick('DIEU_PHOI')} className="home-service"><span className="ui-icon-disc"><Headset size={22} /></span><strong>Điều phối</strong></button>
        </div>
      </section>

      {/* SLIDER BANNER TỪ ADMIN */}
      {banners.length > 0 && (
        <div className="home-announcements">
          <div className="relative w-full h-48 sm:h-[320px] md:h-[400px] lg:h-[460px] rounded-2xl overflow-hidden shadow-none bg-slate-50 group flex items-center justify-center">
            <div 
              className="flex w-full h-full transition-transform duration-500 ease-out items-center"
              style={{ transform: `translateX(-${currentSlide * 100}%)` }}
            >
              {banners.map(banner => (
                <div key={banner._id} className="w-full h-full flex-shrink-0 relative flex items-center justify-center p-0">
                  {banner.imageUrl && (
                    <img src={getFullImageUrl(banner.imageUrl)} alt="Banner" className="w-full h-full object-cover object-center" />
                  )}
                  {banner.videoUrl && (
                    <video src={getFullImageUrl(banner.videoUrl)} className="w-full h-full object-cover object-center" autoPlay muted loop playsInline />
                  )}
                </div>
              ))}
            </div>
            {/* Nút điều hướng Slider */}
            {banners.length > 1 && (
              <div className="absolute bottom-4 left-0 right-0 flex justify-center gap-2 z-10">
                {banners.map((_, index) => (
                  <button 
                    key={index} 
                    onClick={() => setCurrentSlide(index)}
                    className={`h-2 rounded-full transition-all ${currentSlide === index ? 'w-6 bg-white shadow' : 'w-2 bg-white/50'}`}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* FULLSCREEN MAP LOCATION PICKER OVERLAY */}
      {showLocationPicker && (
        <LocationPicker 
          isOpen={showLocationPicker}
          onClose={() => setShowLocationPicker(false)}
          onSelect={handleLocationSelect}
          initialLocation={locationDetails}
        />
      )}

      {/* Modal Xác Minh Tài Khoản (Độc lập tại Root) */}
      <AccountVerificationModal 
        isOpen={showVerificationModal}
        onClose={() => setShowVerificationModal(false)}
        user={customerData}
        onVerifiedSuccess={(updated) => {
          setCustomerData(prev => ({ ...prev, ...updated }));
        }}
      />
    </motion.div>
  );
};

export default CustomerDashboard;
