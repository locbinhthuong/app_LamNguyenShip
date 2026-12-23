import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapPin, Navigation, RefreshCw, X, Package, ShoppingCart, Bike, ChevronLeft, ChevronRight, ShieldAlert, CheckCircle, Flame } from 'lucide-react';

function getDistanceKm(lat1, lon1, lat2, lon2) {
  if (!lat1 || !lon1 || !lat2 || !lon2) return null;
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = 
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * 
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const dist = R * c;
  if (dist < 1) {
    return `${Math.round(dist * 1000)}m`;
  }
  return `${dist.toFixed(1)}km`;
}

export default function DriverOrderMap({ 
  orders = [], 
  orderCooldowns = {},
  driverCoords = null, 
  onAcceptOrder = null, 
  onRefresh = null,
  onClose = null 
}) {
  const navigate = useNavigate();
  const mapRef = useRef(null);
  const mapInstance = useRef(null);
  const markersRef = useRef({});
  const driverMarkerRef = useRef(null);

  // Cụm điểm lấy đang được chọn & chỉ số đơn đang xem trong cụm
  const [selectedCluster, setSelectedCluster] = useState(null);
  const [activeOrderIdx, setActiveOrderIdx] = useState(0);
  const [acceptingId, setAcceptingId] = useState(null);

  // Lọc chỉ những đơn có toạ độ điểm lấy hợp lệ
  const validOrders = useMemo(() => {
    return orders.filter(
      o => o?.pickupCoordinates?.lat != null && o?.pickupCoordinates?.lng != null
    );
  }, [orders]);

  // Gom các đơn có cùng hoặc rất gần toạ độ điểm lấy (~25m) thành 1 Cụm Điểm Lấy
  const clusters = useMemo(() => {
    const list = [];
    validOrders.forEach(order => {
      const lat = Number(order.pickupCoordinates.lat);
      const lng = Number(order.pickupCoordinates.lng);

      // Tìm xem đã có cụm nào gần toạ độ này chưa (< 25 mét, delta ~ 0.00025)
      let found = list.find(c => {
        const dLat = Math.abs(c.lat - lat);
        const dLng = Math.abs(c.lng - lng);
        return dLat < 0.0003 && dLng < 0.0003;
      });

      if (found) {
        found.orders.push(order);
      } else {
        list.push({
          id: `${lat.toFixed(5)}_${lng.toFixed(5)}`,
          lat,
          lng,
          address: order.pickupAddress,
          orders: [order]
        });
      }
    });
    return list;
  }, [validOrders]);

  // Tạo / Cập nhật marker vị trí của tài xế
  const updateDriverMarker = useCallback((coords) => {
    if (!mapInstance.current || !coords?.lat || !coords?.lng) return;

    const latLng = [coords.lat, coords.lng];

    if (!driverMarkerRef.current) {
      const driverHtml = `
        <div style="position: relative; width: 44px; height: 44px; display: flex; align-items: center; justify-content: center;">
          <div style="position: absolute; inset: 0; background: rgba(59, 130, 246, 0.35); border-radius: 50%; animation: ping 1.8s cubic-bezier(0, 0, 0.2, 1) infinite;"></div>
          <div style="position: relative; width: 34px; height: 34px; background: #2563eb; border: 3px solid #ffffff; border-radius: 50%; display: flex; align-items: center; justify-content: center; box-shadow: 0 4px 10px rgba(0,0,0,0.35);">
            <span style="font-size: 16px;">🛵</span>
          </div>
          <div style="position: absolute; bottom: -18px; left: 50%; transform: translateX(-50%); background: #1e293b; color: white; font-size: 9px; font-weight: 800; padding: 1px 6px; border-radius: 9999px; white-space: nowrap; box-shadow: 0 2px 4px rgba(0,0,0,0.25);">
            Bạn ở đây
          </div>
        </div>
      `;

      const icon = L.divIcon({
        className: 'driver-location-marker',
        html: driverHtml,
        iconSize: [44, 44],
        iconAnchor: [22, 22]
      });

      driverMarkerRef.current = L.marker(latLng, { icon, zIndexOffset: 1000 }).addTo(mapInstance.current);
    } else {
      driverMarkerRef.current.setLatLng(latLng);
    }
  }, []);

  // Cập nhật các pins đơn hàng trên bản đồ
  const updateOrderMarkers = useCallback(() => {
    if (!mapInstance.current) return;

    // Xoá các marker cũ không còn trong danh sách cụm
    const currentClusterIds = new Set(clusters.map(c => c.id));
    Object.keys(markersRef.current).forEach(id => {
      if (!currentClusterIds.has(id)) {
        markersRef.current[id].remove();
        delete markersRef.current[id];
      }
    });

    // Vẽ hoặc cập nhật marker cho từng cụm điểm lấy
    clusters.forEach(cluster => {
      const lat = cluster.lat;
      const lng = cluster.lng;
      const orderCount = cluster.orders.length;
      const isSelected = selectedCluster?.id === cluster.id;
      const firstOrder = cluster.orders[0];

      let pinHtml = '';

      if (orderCount > 1) {
        // CỤM CÓ NHIỀU ĐƠN: Nổi bật với huy hiệu số lượng đơn
        pinHtml = `
          <div style="position: relative; display: flex; flex-direction: column; align-items: center; cursor: pointer; transition: transform 0.2s;" onmouseover="this.style.transform='scale(1.15)'" onmouseout="this.style.transform='scale(1)'">
            <!-- Badge số lượng nhấp nháy -->
            <div style="position: absolute; top: -10px; right: -8px; background: #ef4444; color: white; border: 2px solid white; border-radius: 9999px; font-size: 10px; font-weight: 900; padding: 1px 6px; box-shadow: 0 2px 6px rgba(0,0,0,0.35); z-index: 10;">
              ${orderCount} đơn
            </div>
            <div style="background: linear-gradient(135deg, #f97316, #ea580c); color: white; padding: 4px 10px; border-radius: 14px; font-size: 11px; font-weight: 900; border: 2px solid #ffffff; box-shadow: 0 4px 12px rgba(234, 88, 12, 0.45); display: flex; align-items: center; gap: 4px; white-space: nowrap; ${isSelected ? 'outline: 3px solid #facc15; transform: scale(1.1);' : ''}">
              <span>🔥</span>
              <span>${orderCount} ĐƠN TẠI ĐÂY</span>
            </div>
            <div style="width: 0; height: 0; border-left: 6px solid transparent; border-right: 6px solid transparent; border-top: 6px solid #ea580c; margin-top: -1px;"></div>
          </div>
        `;
      } else {
        // ĐƠN LẺ: Màu sắc theo loại dịch vụ
        let serviceBg = '#2563eb';
        let serviceIcon = '📦';
        if (firstOrder.serviceType === 'ALOFOOD') {
          serviceBg = '#d97706';
          serviceIcon = '🍲';
        } else if (firstOrder.serviceType === 'MUA_HO') {
          serviceBg = '#059669';
          serviceIcon = '🛒';
        } else if (firstOrder.serviceType === 'DAT_XE') {
          serviceBg = '#7c3aed';
          serviceIcon = '🛵';
        }

        const fee = firstOrder.deliveryFee ? `${Math.round(firstOrder.deliveryFee / 1000)}k` : 'Ship';

        pinHtml = `
          <div style="position: relative; display: flex; flex-direction: column; align-items: center; cursor: pointer; transition: transform 0.2s;" onmouseover="this.style.transform='scale(1.15)'" onmouseout="this.style.transform='scale(1)'">
            <div style="background: ${serviceBg}; color: white; padding: 3px 8px; border-radius: 12px; font-size: 11px; font-weight: 900; border: 2px solid #ffffff; box-shadow: 0 4px 10px rgba(0,0,0,0.35); display: flex; align-items: center; gap: 4px; white-space: nowrap; ${isSelected ? 'outline: 3px solid #facc15; transform: scale(1.1);' : ''}">
              <span>${serviceIcon}</span>
              <span>${fee}</span>
            </div>
            <div style="width: 0; height: 0; border-left: 6px solid transparent; border-right: 6px solid transparent; border-top: 6px solid ${serviceBg}; margin-top: -1px;"></div>
          </div>
        `;
      }

      const customIcon = L.divIcon({
        className: `cluster-pin-${cluster.id}`,
        html: pinHtml,
        iconSize: [orderCount > 1 ? 95 : 60, 36],
        iconAnchor: [orderCount > 1 ? 47 : 30, 36]
      });

      if (!markersRef.current[cluster.id]) {
        const marker = L.marker([lat, lng], { icon: customIcon, zIndexOffset: isSelected ? 500 : 100 })
          .addTo(mapInstance.current)
          .on('click', () => {
            setSelectedCluster(cluster);
            setActiveOrderIdx(0);
            if (mapInstance.current) {
              mapInstance.current.panTo([lat, lng], { animate: true, duration: 0.4 });
            }
          });
        markersRef.current[cluster.id] = marker;
      } else {
        markersRef.current[cluster.id].setIcon(customIcon);
        markersRef.current[cluster.id].setLatLng([lat, lng]);
        markersRef.current[cluster.id].setZIndexOffset(isSelected ? 500 : 100);
      }
    });
  }, [clusters, selectedCluster]);

  // Khởi tạo Leaflet Map
  useEffect(() => {
    if (!mapRef.current || mapInstance.current) return;

    // Chọn toạ độ khởi đầu
    const defaultLat = driverCoords?.lat || (validOrders[0]?.pickupCoordinates?.lat) || 10.762622;
    const defaultLng = driverCoords?.lng || (validOrders[0]?.pickupCoordinates?.lng) || 106.660172;

    const map = L.map(mapRef.current, {
      center: [defaultLat, defaultLng],
      zoom: 15,
      zoomControl: false, // TẮT NÚT ZOOM CỦA LEAFLET ĐỂ KHÔNG BỊ ĐÈ LÊN CÁC NÚT KHÁC
      preferCanvas: true
    });

    // Google Maps Tile Layer
    const subdomains = ['mt0', 'mt1', 'mt2', 'mt3'];
    L.tileLayer('https://{s}.google.com/vt/lyrs=m&hl=vi&x={x}&y={y}&z={z}', {
      subdomains,
      attribution: '&copy; Google Maps',
      maxZoom: 21,
      maxNativeZoom: 20
    }).addTo(map);

    mapInstance.current = map;

    // Resize observer để map luôn khớp kích thước container
    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize();
    });
    resizeObserver.observe(mapRef.current);

    return () => {
      resizeObserver.disconnect();
      if (mapInstance.current) {
        mapInstance.current.remove();
        mapInstance.current = null;
      }
    };
  }, []);

  // Cập nhật marker khi dữ liệu thay đổi
  useEffect(() => {
    if (driverCoords) {
      updateDriverMarker(driverCoords);
    }
    updateOrderMarkers();
  }, [driverCoords, clusters, updateDriverMarker, updateOrderMarkers]);

  // Nút về vị trí của tôi
  const handlePanToDriver = () => {
    if (mapInstance.current && driverCoords?.lat && driverCoords?.lng) {
      mapInstance.current.setView([driverCoords.lat, driverCoords.lng], 16, { animate: true });
    }
  };

  // Nhận đơn ngay từ Mini Card
  const handleAcceptMini = async (orderId) => {
    if (acceptingId) return;
    setAcceptingId(orderId);
    try {
      if (onAcceptOrder) {
        await onAcceptOrder(orderId);
      }
      setSelectedCluster(null);
    } catch (e) {
      console.error(e);
    } finally {
      setAcceptingId(null);
    }
  };

  // Đơn hiện tại đang xem trong cụm
  const currentOrder = selectedCluster?.orders?.[activeOrderIdx] || selectedCluster?.orders?.[0] || null;

  return (
    <div className="relative w-full h-full flex flex-col overflow-hidden bg-surface-100 select-none">
      {/* HEADER BẢN ĐỒ (BỐ CỤC THOÁNG ĐÃNG, KHÔNG BỊ ĐÈ NHAU) */}
      <div className="absolute top-2 left-2 right-2 z-[400] flex items-center justify-between pointer-events-none">
        {/* Bên trái: Nút đóng & Badge tổng số đơn */}
        <div className="flex items-center gap-1.5 pointer-events-auto">
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-full bg-white text-surface-700 w-9 h-9 shadow-sm border border-surface-200 flex items-center justify-center hover:bg-surface-50 active:scale-95 transition"
              title="Quay lại danh sách"
            >
              <X size={16} />
            </button>
          )}
          <div className="rounded-2xl bg-white/95 backdrop-blur-md px-3 py-1.5 shadow-sm border border-surface-200 flex items-center gap-1.5">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
            </span>
            <span className="text-[11px] font-black text-surface-800">
              {validOrders.length} ĐƠN QUANH BẠN
            </span>
          </div>
        </div>

        {/* Bên phải: Nút Làm mới & Nút Vị trí GPS (tách biệt rõ ràng, không bị đè) */}
        <div className="flex items-center gap-1.5 pointer-events-auto">
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              className="rounded-full bg-white text-surface-700 w-9 h-9 shadow-sm border border-surface-200 flex items-center justify-center hover:bg-surface-50 active:scale-95 transition"
              title="Làm mới đơn"
            >
              <RefreshCw size={15} />
            </button>
          )}
          <button
            type="button"
            onClick={handlePanToDriver}
            disabled={!driverCoords}
            className={`rounded-full w-9 h-9 shadow-sm border flex items-center justify-center transition active:scale-95 ${
              driverCoords 
                ? 'bg-brand-600 text-white border-brand-500 hover:bg-brand-700'
                : 'bg-white text-surface-400 border-surface-200 cursor-not-allowed'
            }`}
            title="Vị trí của bạn"
          >
            <Navigation size={15} />
          </button>
        </div>
      </div>

      {/* CONTAINER BẢN ĐỒ LEAFLET */}
      <div ref={mapRef} className="w-full h-full z-0" />

      {/* MODAL CHI TIẾT ĐƠN HÀNG NẰM CHÍNH GIỮA MÀN HÌNH (KHÔNG BỊ CHE KHUẤT BỞI MENU ĐÁY) */}
      {selectedCluster && currentOrder && (
        <div 
          className="absolute inset-0 z-[600] flex items-center justify-center p-4 bg-surface-900/40 backdrop-blur-[2px] animate-in fade-in duration-150"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedCluster(null);
          }}
        >
          <div className="bg-white rounded-2xl p-4 shadow-sm border border-surface-100 w-full max-w-sm space-y-3 relative animate-in zoom-in-95 duration-150 mx-auto">
            {/* Nút đóng mini card */}
            <button
              type="button"
              onClick={() => setSelectedCluster(null)}
              className="absolute top-3 right-3 w-8 h-8 rounded-full bg-surface-100 hover:bg-surface-200 active:bg-surface-300 text-surface-500 flex items-center justify-center text-sm font-bold transition shadow-xs"
            >
              ✕
            </button>

            {/* Dòng 1: Tag Dịch vụ & Điều hướng nếu điểm này có NHIỀU ĐƠN */}
            <div className="flex items-center justify-between pr-9">
              <div className="flex items-center gap-1.5">
                <span className={`px-2.5 py-1 rounded-xl text-[11px] font-black uppercase text-white shadow-xs ${
                  currentOrder.serviceType === 'ALOFOOD' ? 'bg-amber-600' :
                  currentOrder.serviceType === 'MUA_HO' ? 'bg-emerald-600' :
                  currentOrder.serviceType === 'DAT_XE' ? 'bg-brand-600' : 'bg-brand-600'
                }`}>
                  {currentOrder.serviceType === 'ALOFOOD' ? '🍜 AloFood' :
                   currentOrder.serviceType === 'MUA_HO' ? '🛒 Mua Hộ' :
                   currentOrder.serviceType === 'DAT_XE' ? '🛵 Đặt Xe' : '📦 Giao Hàng'}
                </span>
                <span className="text-xs font-mono font-bold text-surface-600">
                  #{currentOrder.orderCode || currentOrder._id?.slice(-6).toUpperCase()}
                </span>
              </div>

              {/* NẾU ĐIỂM NÀY CÓ NHIỀU ĐƠN: Cho phép bấm chuyển qua lại xem từng đơn */}
              {selectedCluster.orders.length > 1 && (
                <div className="flex items-center gap-1.5 bg-amber-50 border border-amber-200 px-2 py-1 rounded-xl">
                  <button
                    type="button"
                    disabled={activeOrderIdx === 0}
                    onClick={() => setActiveOrderIdx(prev => Math.max(0, prev - 1))}
                    className="w-6 h-6 rounded-lg bg-amber-100 hover:bg-amber-200 flex items-center justify-center text-amber-900 disabled:opacity-30 active:scale-95 transition"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <span className="text-[11px] font-black text-amber-900 font-mono">
                    Đơn {activeOrderIdx + 1}/{selectedCluster.orders.length}
                  </span>
                  <button
                    type="button"
                    disabled={activeOrderIdx === selectedCluster.orders.length - 1}
                    onClick={() => setActiveOrderIdx(prev => Math.min(selectedCluster.orders.length - 1, prev + 1))}
                    className="w-6 h-6 rounded-lg bg-amber-100 hover:bg-amber-200 flex items-center justify-center text-amber-900 disabled:opacity-30 active:scale-95 transition"
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>
              )}
            </div>

            {/* Dòng 2: ĐIỂM LẤY HÀNG (CHỈ HIỂN THỊ ĐIỂM LẤY - TUYỆT ĐỐI ẨN ĐIỂM GIAO THEO QUY ĐỊNH) */}
            <div className="space-y-1.5 bg-surface-50 p-3 rounded-2xl border border-surface-200/80">
              <div className="flex items-start gap-2">
                <span className="mt-0.5 text-base">📍</span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-1 mb-0.5">
                    <span className="text-[10px] font-black uppercase tracking-wider text-brand-600">
                      ĐIỂM LẤY HÀNG {selectedCluster.orders.length > 1 ? `(CÓ ${selectedCluster.orders.length} ĐƠN)` : ''}
                    </span>
                    {driverCoords && selectedCluster.lat && (
                      <span className="text-[10px] font-bold text-surface-600 bg-white px-2 py-0.5 rounded-lg border border-surface-200 shadow-2xs">
                        {getDistanceKm(driverCoords.lat, driverCoords.lng, selectedCluster.lat, selectedCluster.lng)} từ bạn
                      </span>
                    )}
                  </div>
                  <p className="text-xs font-bold text-surface-800 leading-snug">
                    {selectedCluster.address}
                  </p>
                </div>
              </div>

              {/* Thông báo bảo mật: Điểm giao không hiển thị trước */}
              <div className="flex items-center gap-1.5 pt-1 text-[10px] text-surface-400 font-medium">
                <ShieldAlert size={12} className="text-surface-400 shrink-0" />
                <span>Điểm giao hàng sẽ hiển thị sau khi bạn nhận đơn</span>
              </div>
            </div>

            {/* Dòng 3: Cước Ship & COD */}
            <div className="flex items-center justify-between px-1.5 py-1 bg-surface-50/60 rounded-xl border border-surface-100">
              <div>
                <span className="text-[10px] uppercase font-bold text-surface-400 block">Thu hộ (COD)</span>
                <span className="text-xs font-black text-surface-700">
                  {currentOrder.codAmount > 0 
                    ? `${currentOrder.codAmount.toLocaleString('vi-VN')}đ` 
                    : 'Không thu'}
                </span>
              </div>
              <div className="text-right">
                <span className="text-[10px] uppercase font-bold text-surface-400 block">Tiền ship nhận</span>
                <span className="text-base font-black text-emerald-600">
                  {currentOrder.deliveryFee > 0 
                    ? `${currentOrder.deliveryFee.toLocaleString('vi-VN')}đ` 
                    : 'Thỏa thuận'}
                </span>
              </div>
            </div>

            {/* Dòng 4: Các nút hành động - CĂN CHỈNH TO ĐẸP, RÕ RÀNG */}
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => navigate(`/order/${currentOrder._id}`)}
                className="flex-1 rounded-2xl bg-surface-100 hover:bg-surface-200 active:bg-surface-300 py-3 text-xs font-bold text-surface-700 transition active:scale-95 shadow-xs"
              >
                Chi tiết
              </button>
              {(() => {
                const cd = orderCooldowns[currentOrder._id] !== undefined ? orderCooldowns[currentOrder._id] : 0;
                const isCoolingDown = cd > 0;
                return (
                  <button
                    type="button"
                    disabled={acceptingId === currentOrder._id || isCoolingDown}
                    onClick={() => handleAcceptMini(currentOrder._id)}
                    className={`flex-[2] rounded-2xl py-3 text-xs font-black transition flex items-center justify-center gap-1.5 ${
                      isCoolingDown
                        ? 'bg-surface-200 text-surface-600 border border-surface-300 cursor-not-allowed'
                        : 'bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white shadow-sm active:scale-95'
                    }`}
                  >
                    {acceptingId === currentOrder._id ? 'Đang nhận...' : isCoolingDown ? `ĐỌC ĐƠN HÀNG (${cd}s)` : '✅ NHẬN ĐƠN NÀY'}
                  </button>
                );
              })()}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
