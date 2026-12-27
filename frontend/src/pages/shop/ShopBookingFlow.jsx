import useVoucherBooking from '../../components/booking/useVoucherBooking';
import React, { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { api } from '../../services/api';
import DeliveryForm from '../../components/booking/DeliveryForm';
import BatchedDeliveryForm from '../../components/booking/BatchedDeliveryForm';
import { useToast } from '../../context/ToastContext';

export default function ShopBookingFlow() {
  const navigate = useNavigate();
  const voucherBooking = useVoucherBooking();
  const { serviceType } = useParams();
  const { showToast } = useToast();
  const [loading, setLoading] = useState(false);
  const isSubmittingRef = React.useRef(false);
  const [defaultLocation, setDefaultLocation] = useState(null);
  const [shopPhone, setShopPhone] = useState('');
  const [customerData, setCustomerData] = useState(null);

  useEffect(() => {
    // Tải dữ liệu Customer (Shop) từ LocalStorage
    const cData = JSON.parse(localStorage.getItem('customerData') || '{}');
    setCustomerData(cData);
    let loc = null;

    const savedLoc = localStorage.getItem('savedShopLocation');
    if (savedLoc) {
      loc = JSON.parse(savedLoc);
    } else if (cData.defaultLocation && cData.defaultLocation.lat) {
      loc = cData.defaultLocation;
    } else {
      const savedAddress = localStorage.getItem('shopAddress');
      if (savedAddress) {
        loc = { address: savedAddress, lat: null, lng: null };
      }
    }
    setDefaultLocation(loc);
    
    const phone = cData.phone || localStorage.getItem('shopPhone') || '';
    setShopPhone(phone);
  }, []);

  const handleBookingSubmit = async (payload) => {
    if (isSubmittingRef.current) return;
    
    // Xử lý tạo NHIỀU đơn độc lập (Nhiều tài xế giao)
    if (payload.isMultiple && payload.orders) {
      isSubmittingRef.current = true;
      setLoading(true);
      let successCount = 0;
      try {
        for (let order of payload.orders) {
          const res = await api.post('/orders/customer', order);
          if (res.data.success) successCount++;
        }
        showToast(`Đã tạo thành công ${successCount} đơn hàng độc lập!`, 'success');
        navigate('/shop/activity');
      } catch (error) {
        console.error(error);
        showToast('Có lỗi xảy ra khi tạo một số đơn. Vui lòng kiểm tra lại!', 'error');
      } finally {
        isSubmittingRef.current = false;
        setLoading(false);
      }
      return;
    }

    // Tự động gán thông tin Mặc định của Cửa hàng nếu người dùng để trống
    const cData = JSON.parse(localStorage.getItem('customerData') || '{}');
    
    // Nếu là Giao Hàng hoặc Đơn Ghép, pickupAddress mặc định là Shop.
    // Nếu là Lấy Hàng (Mua hộ), điểm đến (deliveryAddress) mặc định là Shop.
    if (serviceType === 'delivery' || serviceType === 'batched') {
      if (!payload.senderPhone) {
        payload.senderPhone = shopPhone || cData.phone || '';
      }
      if (!payload.pickupAddress) {
        const savedLoc = localStorage.getItem('savedShopLocation');
        if (savedLoc) {
          const loc = JSON.parse(savedLoc);
          payload.pickupAddress = loc.address;
          if (loc.lat) payload.pickupCoordinates = { lat: loc.lat, lng: loc.lng };
        } else if (cData.defaultLocation && cData.defaultLocation.lat) {
          payload.pickupAddress = cData.defaultLocation.address;
          payload.pickupCoordinates = { lat: cData.defaultLocation.lat, lng: cData.defaultLocation.lng };
        } else {
          payload.pickupAddress = localStorage.getItem('shopAddress') || '';
        }
      }

      if (!payload.pickupAddress || !payload.senderPhone) {
        showToast('Vui lòng cung cấp Địa chỉ và SĐT lấy hàng hoặc Cài đặt định vị gốc trong trang Thông tin.', 'warning');
        return;
      }
    } else if (serviceType === 'pickup') {
      // Logic cho Lấy hàng (Mang về shop)
      if (!payload.receiverPhone) {
        payload.receiverPhone = shopPhone || cData.phone || '';
      }
      if (!payload.deliveryAddress) {
        const savedLoc = localStorage.getItem('savedShopLocation');
        if (savedLoc) {
          const loc = JSON.parse(savedLoc);
          payload.deliveryAddress = loc.address;
          if (loc.lat) payload.deliveryCoordinates = { lat: loc.lat, lng: loc.lng };
        } else if (cData.defaultLocation && cData.defaultLocation.lat) {
          payload.deliveryAddress = cData.defaultLocation.address;
          payload.deliveryCoordinates = { lat: cData.defaultLocation.lat, lng: cData.defaultLocation.lng };
        } else {
          payload.deliveryAddress = localStorage.getItem('shopAddress') || '';
        }
      }

      if (!payload.deliveryAddress || !payload.receiverPhone) {
        showToast('Vui lòng cung cấp Địa chỉ và SĐT cửa hàng (Nơi nhận) hoặc cài đặt định vị mặc định.', 'warning');
        return;
      }
    }

    isSubmittingRef.current = true;
    setLoading(true);
    let isSuccess = false;
    
    try {
      // Ghi đè tên người gửi bằng tên Shop (Nếu là Giao Hàng hoặc Đơn Ghép)
      if (serviceType === 'delivery' || serviceType === 'batched') {
        payload.senderName = localStorage.getItem('shopName') || 'Cửa hàng';
      }

      // Xử lý nộp đơn
      const res = await api.post('/orders/customer', payload);
      let createdOrderId = null;
      if (res.data.success) {
        isSuccess = true;
        createdOrderId = res.data.data?._id;
        // Lưu lại làm mặc định nếu đây là lần đầu tiên tạo đơn
        if (serviceType === 'delivery') {
          if (!localStorage.getItem('shopAddress')) localStorage.setItem('shopAddress', payload.pickupAddress);
          if (!localStorage.getItem('shopPhone')) localStorage.setItem('shopPhone', payload.senderPhone);
        }
      }
      
      if (isSuccess) {
        showToast('Tạo đơn hàng thành công! Đang điều phối tài xế cho cửa hàng.', 'success');
        navigate(createdOrderId ? `/shop/order/${createdOrderId}` : '/shop/activity');
      }
    } catch (error) {
      console.error(error);
      showToast('Lỗi tạo đơn: ' + (error.response?.data?.message || 'Vui lòng thử lại.'), 'error');
    } finally {
      if (!isSuccess) {
        isSubmittingRef.current = false;
        setLoading(false);
      }
    }
  };

  const renderForm = () => {
    switch (serviceType) {
      case 'delivery':
        return (
          <DeliveryForm 
            voucher={voucherBooking}
            onBooking={payload => voucherBooking.run(payload, handleBookingSubmit)}
            loading={loading} 
            defaultLocation={defaultLocation} 
            defaultPhone={shopPhone} 
            mode="delivery"
          />
        );
      case 'pickup':
        return (
          <DeliveryForm 
            voucher={voucherBooking}
            onBooking={payload => voucherBooking.run(payload, handleBookingSubmit)}
            loading={loading} 
            defaultLocation={defaultLocation} 
            defaultPhone={shopPhone} 
            mode="pickup"
          />
        );
      case 'batched':
        return (
          <BatchedDeliveryForm 
            voucher={voucherBooking}
            onBooking={payload => voucherBooking.run(payload, handleBookingSubmit)}
            loading={loading} 
            defaultLocation={defaultLocation} 
            defaultPhone={shopPhone}
            shopName={localStorage.getItem('shopName') || 'Cửa hàng'}
          />
        );
      default:
        return <div className="p-4 text-center">Dịch vụ không hợp lệ.</div>;
    }
  };

  const getTitle = () => {
    switch (serviceType) {
      case 'delivery': return 'Giao Hàng (Shop)';
      case 'pickup': return 'Lấy Hàng (Mua Hộ)';
      case 'batched': return 'Tạo Đơn Ghép (Nhiều Điểm)';
      default: return 'Tạo Đơn';
    }
  };

  return (
    <div className="ui-page booking-page flex flex-col flex-1 w-full max-w-5xl mx-auto bg-gray-50 font-sans overflow-hidden md:border-x border-gray-100 md:shadow-none">
      {/* HEADER */}
      <div className="ui-page-header shrink-0 bg-white/90 backdrop-blur-md px-5 py-4 safe-pt z-40 flex items-center justify-between shadow-none border-b border-gray-100/50">
        <button onClick={() => navigate(-1)} className="p-2 -ml-2 text-gray-600 active:scale-90 transition-transform bg-gray-50 rounded-full hover:bg-gray-100">
          <ArrowLeft size={22} />
        </button>
        <span className="font-bold text-gray-800 flex-1 text-center pr-8 whitespace-nowrap overflow-hidden text-ellipsis text-lg">
          {getTitle()}
        </span>
      </div>

      {/* NỘI DUNG FORM */}
      <div className="booking-content flex-1 min-h-0 w-full overflow-y-auto p-4 animate-fadeIn pb-24">
        {voucherBooking.element}
        {renderForm()}
      </div>
    </div>
  );
}
