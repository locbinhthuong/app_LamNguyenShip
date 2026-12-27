import { useVoucherForm } from './useVoucherBooking';
import ParcelSelector, { initialParcelQuote } from './ParcelSelector';
import React, { useState, useEffect, useRef } from 'react';
import { Navigation, Package, DollarSign, MapPin as MapPinIcon, Check, Map as MapOutlineIcon, X, Layers } from 'lucide-react';
import { MapContainer, TileLayer, Marker, Polyline, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import CurrencyInput from '../CurrencyInput';
import AddressAutocompleteInput from '../AddressAutocompleteInput';
import { estimateFee } from '../../services/api';

// --- CUSTOM ICONS ---
const pickupIcon = L.divIcon({
  html: `<div class="w-7 h-7 bg-blue-600 rounded-full border-[3px] border-white shadow-[0_2px_8px_rgba(0,0,0,0.3)] flex items-center justify-center"><div class="w-2 h-2 bg-white rounded-full"></div></div>`,
  className: '',
  iconSize: [28, 28],
  iconAnchor: [14, 14]
});

const deliveryIcon = L.divIcon({
  html: `<div class="w-7 h-7 bg-sky-500 rounded-full border-[3px] border-white shadow-[0_2px_8px_rgba(0,0,0,0.3)] flex items-center justify-center"><div class="w-2 h-2 bg-white rounded-full"></div></div>`,
  className: '',
  iconSize: [28, 28],
  iconAnchor: [14, 14]
});

// --- MAP HELPER COMPONENT ---
const MapUpdater = ({ pickup, delivery, routeLine, mapSelectMode }) => {
  const map = useMap();
  useEffect(() => {
    if (mapSelectMode) return; // Don't auto-fit bounds when user is manually selecting on map

    if (pickup && delivery) {
      const bounds = L.latLngBounds([pickup, delivery]);
      map.fitBounds(bounds, {
        paddingTopLeft: [30, 55],
        paddingBottomRight: [30, 30],
        animate: true,
        duration: 1.2
      });
    } else if (pickup) {
      map.flyTo(pickup, 16, { animate: true, duration: 1 });
    } else if (delivery) {
      map.flyTo(delivery, 16, { animate: true, duration: 1 });
    }
  }, [pickup, delivery, routeLine, map, mapSelectMode]);
  return null;
};

// --- MAP PICKER LISTENER ---
const MapPickerListener = ({ mode, onLocationChange }) => {
  const map = useMapEvents({
    moveend: () => {
      if (mode) {
        const center = map.getCenter();
        onLocationChange({ lat: center.lat, lng: center.lng });
      }
    }
  });
  return null;
};

export default function DeliveryForm({ onBooking, voucher, loading, defaultLocation, defaultPhone, mode = 'delivery' }) {
  const [form, setForm] = useState({
    senderName: '',
    customerPhone: defaultPhone || '',
    senderPhone: mode === 'delivery' ? (defaultPhone || '') : '',
    pickupAddress: mode === 'delivery' ? (defaultLocation?.address || '') : '',
    pickupCoordinates: mode === 'delivery' ? (defaultLocation && defaultLocation.lat ? { lat: defaultLocation.lat, lng: defaultLocation.lng } : null) : null,

    receiverName: '',
    receiverPhone: mode === 'pickup' ? (defaultPhone || '') : '',
    receiverPhone2: '',
    deliveryAddress: mode === 'pickup' ? (defaultLocation?.address || '') : '',
    deliveryCoordinates: mode === 'pickup' ? (defaultLocation && defaultLocation.lat ? { lat: defaultLocation.lat, lng: defaultLocation.lng } : null) : null,

    note: '',
    codAmount: '',
    extraSurcharge: '',
    feePaidBy: 'RECEIVER'
  });

  const [parcel, setParcel] = useState({ kind: 'NORMAL', dimensions: {} });
  const [parcelQuote, setParcelQuote] = useState(initialParcelQuote);
  const [mapConfig, setMapConfig] = useState(null);
  const [estimatedFee, setEstimatedFee] = useState(null);
  const [distanceKm, setDistanceKm] = useState(null);
  const [extraSurchargeAPI, setExtraSurchargeAPI] = useState(0);
  const [surchargeNote, setSurchargeNote] = useState('');
  const [isRaining, setIsRaining] = useState(false);
  const [rainFee, setRainFee] = useState(0);
  const [estimating, setEstimating] = useState(false);
  const [routeLine, setRouteLine] = useState([]);

  // MAP SELECTION STATE
  const [mapSelectMode, setMapSelectMode] = useState(null); // 'pickup' | 'delivery' | null
  const [tempLocation, setTempLocation] = useState({ lat: null, lng: null, address: '' });
  const [isFetchingAddress, setIsFetchingAddress] = useState(false);
  const [mapType, setMapType] = useState('m'); // m = roadmap, y = satellite
  const fetchAddressTimeout = useRef(null);

  useEffect(() => {
    if (defaultLocation?.address) {
      if (mode === 'delivery') {
        setForm(prev => ({
          ...prev,
          pickupAddress: defaultLocation.address,
          pickupCoordinates: defaultLocation.lat && defaultLocation.lng ? { lat: defaultLocation.lat, lng: defaultLocation.lng } : null
        }));
      } else {
        setForm(prev => ({
          ...prev,
          deliveryAddress: defaultLocation.address,
          deliveryCoordinates: defaultLocation.lat && defaultLocation.lng ? { lat: defaultLocation.lat, lng: defaultLocation.lng } : null
        }));
      }
    }
  }, [defaultLocation, mode]);

  useEffect(() => {
    const fetchEstimateAndRoute = async () => {
      if (form.pickupCoordinates && form.deliveryCoordinates && form.pickupCoordinates.lat && form.deliveryCoordinates.lat) {
        setEstimating(true);
        setRouteLine([]); // Xóa đường đi cũ ngay lập tức

        try {
          const res = await estimateFee({
            pickupCoordinates: form.pickupCoordinates,
            deliveryCoordinates: form.deliveryCoordinates,
            serviceType: mode === 'pickup' ? 'MUA_HO' : 'GIAO_HANG'
          });
          if (res && res.data && res.data.deliveryFee !== null) {
            setEstimatedFee(res.data.deliveryFee);
            setDistanceKm(res.data.distanceKm);
            setExtraSurchargeAPI(res.data.extraSurcharge || 0);
            setSurchargeNote(res.data.surchargeNote || '');
            setIsRaining(res.data.isRaining || false);
            setRainFee(res.data.rainFee || 0);
            if (res.data.routeLine) {
              setRouteLine(res.data.routeLine);
            } else {
              setRouteLine([[form.pickupCoordinates.lat, form.pickupCoordinates.lng], [form.deliveryCoordinates.lat, form.deliveryCoordinates.lng]]);
            }
          } else {
            setEstimatedFee(null);
            setDistanceKm(null);
            setExtraSurchargeAPI(0);
            setSurchargeNote('');
            setIsRaining(false);
            setRainFee(0);
            setRouteLine([[form.pickupCoordinates.lat, form.pickupCoordinates.lng], [form.deliveryCoordinates.lat, form.deliveryCoordinates.lng]]);
          }
        } catch (error) {
          setEstimatedFee(null);
          setDistanceKm(null);
          setExtraSurchargeAPI(0);
          setSurchargeNote('');
          setIsRaining(false);
          setRainFee(0);
        } finally {
          setEstimating(false);
        }
      } else {
        setEstimatedFee(null);
        setDistanceKm(null);
        setExtraSurchargeAPI(0);
        setSurchargeNote('');
        setIsRaining(false);
        setRainFee(0);
        setRouteLine([]);
      }
    };

    if (!mapSelectMode) {
      const timer = setTimeout(() => fetchEstimateAndRoute(), 800);
      return () => clearTimeout(timer);
    }
  }, [form.pickupCoordinates, form.deliveryCoordinates, mapSelectMode, mode]);

  const handleBookingClick = (e, receive = onBooking) => {
    e.preventDefault();

    if (!parcelQuote.valid || parcelQuote.packageDetails?.kind !== parcel.kind) return;
    const isPurchaseOrder = mode === 'pickup';
    return receive({
      serviceType: isPurchaseOrder ? 'MUA_HO' : 'GIAO_HANG',
      senderName: form.senderName.trim(),
      customerPhone: defaultPhone || 'Khách Vãng Lai',
      senderPhone: form.senderPhone.trim(),
      receiverName: form.receiverName.trim(),
      receiverPhone: form.receiverPhone.trim(),
      receiverPhone2: form.receiverPhone2.trim(),
      pickupAddress: form.pickupAddress.trim(),
      pickupCoordinates: form.pickupCoordinates || null,
      deliveryAddress: form.deliveryAddress.trim(),
      deliveryCoordinates: form.deliveryCoordinates || null,
      note: form.note.trim(),
      codAmount: form.codAmount ? parseInt(form.codAmount) : 0,
      extraSurcharge: (form.extraSurcharge ? parseInt(form.extraSurcharge) : 0) + (extraSurchargeAPI || 0),
      deliveryFee: estimatedFee !== null ? estimatedFee : (isPurchaseOrder ? 5000 : 0),
      purchaseFeeIncluded: isPurchaseOrder ? true : false,
      packageDetails: { ...parcelQuote.packageDetails, kind: parcel.kind, dimensions: parcel.dimensions },
      feePaidBy: form.feePaidBy
    });
  };
  useVoucherForm(voucher, receive => handleBookingClick({ preventDefault() {} }, receive), [form, parcel, parcelQuote, estimatedFee, extraSurchargeAPI, mode, defaultPhone]);


  const openMapSelect = (mode) => {
    setMapSelectMode(mode);
    let initialCoords = null;
    if (mode === 'pickup' && form.pickupCoordinates) initialCoords = form.pickupCoordinates;
    if (mode === 'delivery' && form.deliveryCoordinates) initialCoords = form.deliveryCoordinates;

    if (initialCoords) {
      setTempLocation({ ...initialCoords, address: mode === 'pickup' ? form.pickupAddress : form.deliveryAddress });
    } else {
      setTempLocation({ lat: 10.045162, lng: 105.746854, address: 'Đang tải...' }); // Mặc định Cần Thơ
    }
  };

  const handleMapLocationChange = (coords) => {
    setTempLocation(prev => ({ ...prev, lat: coords.lat, lng: coords.lng }));
    setIsFetchingAddress(true);

    if (fetchAddressTimeout.current) clearTimeout(fetchAddressTimeout.current);

    fetchAddressTimeout.current = setTimeout(async () => {
      try {
        let apiUrl = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
        if (apiUrl && !apiUrl.endsWith('/api')) apiUrl += '/api';
        const res = await fetch(`${apiUrl}/maps/geocode?latlng=${coords.lat},${coords.lng}`);
        const data = await res.json();
        if (data && data.results && data.results.length > 0) {
          setTempLocation(prev => ({ ...prev, address: data.results[0].formatted_address }));
        } else {
          setTempLocation(prev => ({ ...prev, address: "Không xác định được địa chỉ" }));
        }
      } catch (e) {
        setTempLocation(prev => ({ ...prev, address: "Lỗi kết nối khi tải địa chỉ" }));
      }
      setIsFetchingAddress(false);
    }, 1200); // delay 1200ms to avoid spamming API on drag
  };

  const confirmMapSelection = () => {
    if (mapSelectMode === 'pickup') {
      setForm(prev => ({
        ...prev,
        pickupAddress: tempLocation.address,
        pickupCoordinates: { lat: tempLocation.lat, lng: tempLocation.lng }
      }));
    } else if (mapSelectMode === 'delivery') {
      setForm(prev => ({
        ...prev,
        deliveryAddress: tempLocation.address,
        deliveryCoordinates: { lat: tempLocation.lat, lng: tempLocation.lng }
      }));
    }
    setMapSelectMode(null);
  };

  return (
    <form onSubmit={(e) => e.preventDefault()} className="delivery-form">

      {/* KHU VỰC BẢN ĐỒ INLINE (CỐ ĐỊNH PHÍA TRÊN) */}
      <div className={`delivery-map w-full z-0 shrink-0 ${mapSelectMode ? 'is-selecting' : ''}`}>
        <MapContainer
          center={
            mapSelectMode ? [tempLocation.lat || 10.045162, tempLocation.lng || 105.746854] :
            form.pickupCoordinates ? [form.pickupCoordinates.lat, form.pickupCoordinates.lng] :
            [10.045162, 105.746854]
          }
          zoom={15}
          zoomControl={false}
          className="w-full h-full z-0"
        >
          <TileLayer
            attribution='&copy; Google Maps'
            url={`https://mt0.google.com/vt/lyrs=${mapType}&hl=en&x={x}&y={y}&z={z}`}
          />

          {/* Markers when NOT in map select mode */}
          {!mapSelectMode && form.pickupCoordinates && <Marker position={[form.pickupCoordinates.lat, form.pickupCoordinates.lng]} icon={pickupIcon} />}
          {!mapSelectMode && form.deliveryCoordinates && <Marker position={[form.deliveryCoordinates.lat, form.deliveryCoordinates.lng]} icon={deliveryIcon} />}
          {!mapSelectMode && routeLine.length > 0 && <Polyline positions={routeLine} color="#2563EB" weight={5} opacity={0.8} className="animated-route-line" />}

          <MapUpdater
            pickup={form.pickupCoordinates ? [form.pickupCoordinates.lat, form.pickupCoordinates.lng] : null}
            delivery={form.deliveryCoordinates ? [form.deliveryCoordinates.lat, form.deliveryCoordinates.lng] : null}
            routeLine={routeLine}
            mapSelectMode={mapSelectMode}
          />

          {mapSelectMode && <MapPickerListener mode={mapSelectMode} onLocationChange={handleMapLocationChange} />}
        </MapContainer>

        {/* NÚT CHUYỂN ĐỔI BẢN ĐỒ VỆ TINH */}
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            setMapType(prev => prev === 'm' ? 'y' : 'm');
          }}
          className="delivery-map-layers absolute top-1/2 right-4 -translate-y-1/2 z-[2000] bg-white/90 backdrop-blur-sm px-3 py-2 rounded-xl shadow-none border border-gray-100 text-slate-700 active:scale-90 transition-transform flex items-center gap-2"
        >
          <Layers size={18} className={mapType === 'y' ? 'text-blue-600' : ''} />
          <span className="text-xs font-bold">{mapType === 'm' ? 'Vệ tinh' : 'Bản đồ'}</span>
        </button>

        {/* TRUNG TÂM BẢN ĐỒ (KHI CHỌN ĐIỂM) */}
        {mapSelectMode && (
          <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 z-[1000] pointer-events-none pb-10">
            <div className="relative flex flex-col items-center">
              <div className={`px-3 py-1.5 rounded-full text-[11px] font-bold text-white shadow-none mb-2 whitespace-nowrap animate-bounce ${mapSelectMode === 'pickup' ? 'bg-blue-600' : 'bg-sky-500'}`}>
                {isFetchingAddress ? 'Đang tải...' : (mapSelectMode === 'pickup' ? 'Lấy hàng tại đây' : 'Giao hàng tại đây')}
              </div>
              <MapPinIcon size={42} className={`drop-shadow-xl ${mapSelectMode === 'pickup' ? 'fill-blue-600' : 'fill-sky-500'} text-white`} />
              <div className="w-2 h-1 bg-black/30 rounded-[100%] absolute bottom-1 mt-1 blur-[1px]"></div>
            </div>
          </div>
        )}

        {/* BẢNG CHỌN ĐIỂM TRÊN BẢN ĐỒ */}
        {mapSelectMode && (
          <div className="absolute bottom-0 left-0 right-0 bg-white rounded-t-3xl shadow-none z-[2000] p-5 pb-8">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-gray-800 flex items-center gap-2">
                <MapOutlineIcon size={20} className={mapSelectMode === 'pickup' ? 'text-blue-600' : 'text-sky-500'} />
                Chọn {mapSelectMode === 'pickup' ? 'Điểm Lấy Hàng' : 'Điểm Giao Hàng'}
              </h3>
              <button onClick={() => setMapSelectMode(null)} className="p-2 bg-gray-100 rounded-full text-gray-500 active:scale-90 transition-transform">
                <X size={18} />
              </button>
            </div>

            <div className="bg-gray-50 p-4 rounded-2xl border border-gray-100 mb-5">
              <p className="text-sm font-medium text-gray-700 line-clamp-2">
                {isFetchingAddress ? (
                  <span className="flex items-center gap-2 text-gray-400">
                    <div className="w-4 h-4 border-2 border-gray-300 border-t-blue-600 rounded-full animate-spin"></div>
                    Đang tải địa chỉ...
                  </span>
                ) : (
                  tempLocation.address || "Di chuyển bản đồ để chọn vị trí"
                )}
              </p>
            </div>

            <button
              onClick={confirmMapSelection}
              disabled={isFetchingAddress || !tempLocation.address}
              className={`w-full py-4 rounded-2xl font-bold text-white flex items-center justify-center gap-2 transition-all shadow-none active:scale-[0.98]
                ${(isFetchingAddress || !tempLocation.address) ? 'bg-gray-300 shadow-none' : (mapSelectMode === 'pickup' ? 'bg-blue-600 shadow-none' : 'bg-sky-500 shadow-sky-500/30')}
              `}
            >
              <Check size={20} /> XÁC NHẬN VỊ TRÍ NÀY
            </button>
          </div>
        )}

      </div>

        {/* Ô NHẬP LIỆU NỔI BẬT NẰM TRÊN BẢN ĐỒ (ẨN KHI ĐANG CHỌN MAP) */}
        {!mapSelectMode && (
          <div className="delivery-addresses relative z-[110]">
            <div className="bg-white/95 backdrop-blur-md rounded-2xl p-3 shadow-none border border-gray-100/50 pointer-events-auto relative">
              <div className="flex items-center gap-3">
                <div className="flex flex-col items-center shrink-0">
                  <div className="w-3.5 h-3.5 rounded-full bg-blue-100 flex items-center justify-center">
                    <div className="w-1.5 h-1.5 rounded-full bg-blue-600"></div>
                  </div>
                  <div className="w-[1.5px] h-10 bg-gray-200 my-0.5 rounded-full"></div>
                  <div className="w-3.5 h-3.5 rounded-full bg-sky-100 flex items-center justify-center">
                    <div className="w-1.5 h-1.5 rounded-full bg-sky-500"></div>
                  </div>
                </div>

                <div className="flex-1 w-full flex flex-col justify-between space-y-1">
                  {/* Điểm lấy */}
                  <div className="flex flex-col justify-center">
                    <label className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block mb-0.5">
                      ĐIỂM LẤY HÀNG
                    </label>
                    <AddressAutocompleteInput
                      value={form.pickupAddress}
                      onChangeText={txt => setForm(prev => ({...prev, pickupAddress: txt}))}
                      onSelectCoordinates={coords => setForm(prev => ({...prev, pickupCoordinates: coords}))}
                      placeholder="Nhập địa chỉ lấy hàng..."
                      className="w-full text-[13px] font-bold text-gray-800 -ml-1.5 !w-[calc(100%+12px)]"
                      onClickMapIcon={() => openMapSelect('pickup')}
                    />
                  </div>

                  <div className="h-[1px] w-[calc(100%+12px)] bg-gray-100/80 -ml-3 my-0.5"></div>

                  {/* Điểm giao */}
                  <div className="flex flex-col justify-center mt-0.5">
                    <label className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block mb-0.5">
                      ĐIỂM GIAO HÀNG
                    </label>
                    <AddressAutocompleteInput
                      value={form.deliveryAddress}
                      onChangeText={txt => setForm(prev => ({...prev, deliveryAddress: txt}))}
                      onSelectCoordinates={coords => setForm(prev => ({...prev, deliveryCoordinates: coords}))}
                      placeholder="Nhập địa chỉ giao hoặc chừa trống..."
                      className="w-full text-[13px] font-bold text-gray-800 -ml-1.5 !w-[calc(100%+12px)]"
                      onClickMapIcon={() => openMapSelect('delivery')}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

      {/* KHU VỰC ĐIỀN THÔNG TIN BÊN DƯỚI (Ẩn khi đang chọn map) */}
      {!mapSelectMode && (
        <div className="delivery-fields relative z-[100]">


          <div className="delivery-fields-stack">

            {/* CƯỚC TẠM TÍNH (ĐƯỢC ĐƯA LÊN TRÊN CÙNG) */}
            <div className={`border p-4 rounded-2xl flex items-start gap-3 transition-colors duration-300 ${estimatedFee !== null ? 'bg-blue-50 border-blue-200' : 'bg-gray-50 border-gray-100'}`}>
              <div className={`mt-0.5 ${estimatedFee !== null ? 'text-blue-500' : 'text-gray-400'}`}>
                <Navigation size={20} />
              </div>
              <div className="flex-1">
                <div className={`text-[13px] leading-relaxed font-bold ${estimatedFee !== null ? 'text-blue-800' : 'text-gray-500'}`}>
                  {estimatedFee !== null ? (
                    <>Tổng cước tạm tính: <strong className="text-lg text-blue-600 block sm:inline sm:ml-1 mt-1 sm:mt-0">{(voucher?.settlement?.shippingFee ?? (estimatedFee + (parcelQuote.packageDetails?.bulkyFee || 0) + extraSurchargeAPI + (Number(form.extraSurcharge)||0))).toLocaleString('vi-VN')}đ</strong> {distanceKm ? <span className="text-blue-500 font-bold opacity-80 ml-1">({distanceKm.toFixed(1)}km)</span> : ''}
                      {mode === 'pickup' && (
                        <div className="text-emerald-700 text-xs mt-1 font-bold">
                          🛒 Đã cộng thêm 5.000đ phí mua hộ vào cước đơn hàng
                        </div>
                      )}
                      {isRaining && rainFee > 0 && (
                        <div className="text-amber-600 text-xs mt-1 font-bold">
                          🌧️ Đã bao gồm phụ phí mưa +{rainFee.toLocaleString('vi-VN')}đ
                        </div>
                      )}
                      {extraSurchargeAPI > 0 && (
                        <div className="text-red-500 text-xs mt-1">
                          <strong>+ {extraSurchargeAPI.toLocaleString('vi-VN')}đ</strong> {surchargeNote}
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      <div>Vui lòng chọn đầy đủ cả điểm lấy và điểm giao để xem giá.</div>
                      {mode === 'pickup' && (
                        <div className="text-emerald-700 text-xs mt-1 font-bold">
                          🛒 Phí mua hộ: +5.000đ / đơn (tự động cộng vào phí giao hàng)
                        </div>
                      )}
                    </>
                  )}
                </div>
                {estimatedFee !== null && (
                  <p className="text-xs font-semibold text-blue-500/80 mt-1">Đã cộng phụ phí loại hàng được chọn; COD tính riêng.</p>
                )}
              </div>
            </div>

            <ParcelSelector value={parcel} onChange={setParcel} quote={parcelQuote} onQuote={setParcelQuote} />

            {/* COD Section and Extra Surcharge */}
            <div className="delivery-money-fields">
              <div className="bg-white p-4 rounded-2xl border border-gray-100">
                <label className="text-xs font-bold text-gray-400 uppercase tracking-wider block mb-2">{mode === 'delivery' ? 'TIỀN THU HỘ (COD)' : 'TIỀN ỨNG (TÀI XẾ TRẢ TRƯỚC LÚC LẤY)'}</label>
                <div className="relative">
                  <div className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">
                    <DollarSign size={18} />
                  </div>
                  <CurrencyInput
                    value={form.codAmount}
                    onChange={e => setForm({...form, codAmount: e.target.value})}
                    placeholder={mode === 'delivery' ? "Tiền thu hộ (nếu có)..." : "Tài xế ứng trước..."}
                    className="w-full text-base font-bold text-gray-800 outline-none p-3 pl-10 bg-gray-50 border border-gray-100 rounded-xl focus:border-blue-300 transition-colors"
                  />
                </div>
              </div>

              <div className="bg-white p-4 rounded-2xl border border-gray-100">
                <label className="text-xs font-bold text-gray-400 uppercase tracking-wider block mb-2">PHỤ THU THÊM (NẾU CÓ)</label>
                <div className="relative">
                  <div className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">
                    <DollarSign size={18} />
                  </div>
                  <CurrencyInput
                    value={form.extraSurcharge}
                    onChange={e => setForm({...form, extraSurcharge: e.target.value})}
                    placeholder="Phụ phí bốc vác, chờ lâu..."
                    className="w-full text-base font-bold text-gray-800 outline-none p-3 pl-10 bg-gray-50 border border-gray-100 rounded-xl focus:border-blue-300 transition-colors"
                  />
                </div>
              </div>
            </div>

            {/* NGƯỜI TRẢ PHÍ SHIP */}
            <div className="flex-1 mt-4">
              <label className="text-xs font-bold text-gray-400 uppercase tracking-wider block mb-2">
                NGƯỜI TRẢ PHÍ SHIP
              </label>
              <div className="flex gap-3">
                <label className={`flex-1 flex items-center justify-center gap-2 p-3 rounded-xl border-2 cursor-pointer transition-colors ${form.feePaidBy === 'RECEIVER' ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-gray-100 bg-gray-50 text-gray-500'}`}>
                  <input
                    type="radio"
                    name="feePaidBy"
                    value="RECEIVER"
                    checked={form.feePaidBy === 'RECEIVER'}
                    onChange={() => setForm({...form, feePaidBy: 'RECEIVER'})}
                    className="sr-only"
                  />
                  <span className="font-bold text-[13px]">Khách nhận trả</span>
                </label>
                <label className={`flex-1 flex items-center justify-center gap-2 p-3 rounded-xl border-2 cursor-pointer transition-colors ${form.feePaidBy === 'SENDER' ? 'border-emerald-500 bg-emerald-50 text-emerald-700' : 'border-gray-100 bg-gray-50 text-gray-500'}`}>
                  <input
                    type="radio"
                    name="feePaidBy"
                    value="SENDER"
                    checked={form.feePaidBy === 'SENDER'}
                    onChange={() => setForm({...form, feePaidBy: 'SENDER'})}
                    className="sr-only"
                  />
                  <span className="font-bold text-[13px]">Shop trả</span>
                </label>
              </div>
            </div>

            {/* THÔNG TIN KHÁCH HÀNG */}
            <div className="flex-1">
              <label className="text-xs font-bold text-gray-400 uppercase tracking-wider block mb-2">
                {mode === 'delivery' ? 'THÔNG TIN NGƯỜI NHẬN' : 'THÔNG TIN NGƯỜI GỬI (NƠI LẤY)'}
              </label>
              <div className="flex gap-2 relative">
                <input
                  type="tel"
                  placeholder={mode === 'delivery' ? "SĐT Khách nhận" : "SĐT Nơi lấy hàng (Bắt buộc)"}
                  className="w-1/2 text-[13px] font-semibold text-blue-600 outline-none p-3.5 bg-gray-50 border border-gray-100 rounded-xl focus:border-blue-300 transition-colors"
                  value={mode === 'delivery' ? form.receiverPhone : form.senderPhone}
                  onChange={e => mode === 'delivery' ? setForm({...form, receiverPhone: e.target.value}) : setForm({...form, senderPhone: e.target.value})}
                />
                <input
                  type="text"
                  placeholder={mode === 'delivery' ? "Tên người nhận (Tuỳ chọn)" : "Tên người gửi (Tuỳ chọn)"}
                  className="w-1/2 text-[13px] outline-none p-3.5 bg-gray-50 border border-gray-100 rounded-xl focus:border-blue-300 transition-colors"
                  value={mode === 'delivery' ? form.receiverName : form.senderName}
                  onChange={e => mode === 'delivery' ? setForm({...form, receiverName: e.target.value}) : setForm({...form, senderName: e.target.value})}
                />
              </div>
            </div>

            {/* Ghi chú */}
            <div>
              <label className="text-xs font-bold text-gray-400 uppercase tracking-wider block mb-2 flex items-center gap-1">
                <Package size={14} className="text-blue-500" /> GHI CHÚ ĐƠN HÀNG
              </label>
              <textarea
                rows="2"
                placeholder="Lưu ý cho tài xế (mặt hàng dễ vỡ, giao hẻm...)"
                className="w-full text-[13px] text-gray-800 bg-gray-50/50 border border-gray-100 p-3.5 rounded-2xl outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-100/50 focus:bg-white transition-all duration-300 resize-none font-medium"
                value={form.note}
                onChange={e => setForm({...form, note: e.target.value})}
              ></textarea>
            </div>

            {/* BUTTON TẠO ĐƠN */}
            <div className="mt-4">
              <button

                onClick={handleBookingClick}
                disabled={loading || !parcelQuote.valid || parcelQuote.loading}
                type="button"
                className="ui-action w-full bg-blue-600 active:bg-blue-700 text-white font-bold text-[15px] sm:text-base py-4 rounded-2xl shadow-none active:scale-[0.98] transition-transform duration-300 ease-out disabled:opacity-50 disabled:active:scale-100 flex items-center justify-center gap-2 mt-2"
              >
                {loading ? (
                  <>
                    <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                    <span>ĐANG TÌM TÀI XẾ...</span>
                  </>
                ) : (
                  <>
                    <Check size={20} />
                    <span>{mode === 'delivery' ? 'TẠO ĐƠN GIAO HÀNG' : 'TẠO ĐƠN LẤY HÀNG (MANG VỀ)'}</span>
                  </>
                )}
              </button>
            </div>

          </div>
        </div>
      )}
    </form>
  );
}
