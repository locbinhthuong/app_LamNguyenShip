import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Camera as CameraIcon, X, Trash2 } from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { compressDeliveryPhoto } from '../utils/deliveryPhoto';

export default function DeliveryProofDialog({ orderCode, onClose, onSubmit, purpose = 'delivery' }) {
  const rain = purpose === 'rain';
  const [photos, setPhotos] = useState([]);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const stream = useRef(null);
  const video = useRef(null);
  const dialog = useRef(null);
  const urls = useRef(new Set());
  const mounted = useRef(true);
  const lock = useRef(false);
  const stopCamera = () => {
    stream.current?.getTracks().forEach(track => track.stop());
    stream.current = null;
    if (mounted.current) setCameraOpen(false);
  };

  useEffect(() => {
    mounted.current = true;
    const previousFocus = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog.current?.focus();
    return () => {
      mounted.current = false;
      stream.current?.getTracks().forEach(track => track.stop());
      urls.current.forEach(url => URL.revokeObjectURL(url));
      document.body.style.overflow = overflow;
      previousFocus?.focus?.();
    };
  }, []);

  useEffect(() => { if (cameraOpen && video.current) video.current.srcObject = stream.current; }, [cameraOpen]);

  const addPhoto = async original => {
    const blob = await compressDeliveryPhoto(original);
    if (!mounted.current) return;
    if (!blob || blob.size > 5 * 1024 * 1024) throw new Error('Ảnh quá lớn. Vui lòng chụp lại.');
    const url = URL.createObjectURL(blob);
    urls.current.add(url);
    setPhotos(previous => [...previous, { blob, url }].slice(0, 2));
  };

  const openCamera = async () => {
    if (lock.current || photos.length >= 2) return;
    lock.current = true;
    setCapturing(true);
    setError('');
    try {
      if (Capacitor.isNativePlatform()) {
        // Base64 result stays in memory; do not save evidence to the photo library.
        const photo = await Camera.getPhoto({ source: CameraSource.Camera, resultType: CameraResultType.Base64, saveToGallery: false, allowEditing: false, quality: 80, width: 1600, height: 1600, correctOrientation: true });
        if (photo.base64String) {
          const bytes = Uint8Array.from(atob(photo.base64String), char => char.charCodeAt(0));
          await addPhoto(new Blob([bytes], { type: `image/${photo.format || 'jpeg'}` }));
        }
      } else {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera cần trình duyệt hỗ trợ và kết nối HTTPS.');
        const media = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1600 }, height: { ideal: 1200 } }, audio: false });
        if (!mounted.current) { media.getTracks().forEach(track => track.stop()); return; }
        stream.current = media;
        setCameraOpen(true);
      }
    } catch (failure) {
      if (mounted.current && !/cancel/i.test(failure.message || '')) setError(failure.name === 'NotAllowedError' || /permission/i.test(failure.message || '') ? 'Chưa được cấp quyền camera. Hãy cho phép camera trong cài đặt rồi thử lại.' : failure.message || 'Không mở được camera. Vui lòng thử lại.');
    } finally { lock.current = false; if (mounted.current) setCapturing(false); }
  };

  const capture = async () => {
    if (lock.current) return;
    if (!video.current?.videoWidth) { setError('Camera chưa sẵn sàng, vui lòng đợi một chút.'); return; }
    lock.current = true;
    setCapturing(true);
    try {
      const scale = Math.min(1, 1600 / Math.max(video.current.videoWidth, video.current.videoHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(video.current.videoWidth * scale);
      canvas.height = Math.round(video.current.videoHeight * scale);
      canvas.getContext('2d').drawImage(video.current, 0, 0, canvas.width, canvas.height);
      await addPhoto(await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.8)));
      stopCamera();
      setError('');
    } catch (failure) { setError(failure.message || 'Không chụp được ảnh. Vui lòng thử lại.'); }
    finally { lock.current = false; setCapturing(false); }
  };

  const submit = async () => {
    if (lock.current || !photos.length) return;
    lock.current = true;
    setBusy(true);
    setError('');
    stopCamera();
    try { await onSubmit(photos.map(photo => photo.blob)); }
    catch (failure) { if (mounted.current) setError(failure.response?.data?.message || 'Chưa gửi được ảnh. Ảnh vẫn còn ở đây, hãy kiểm tra mạng và thử lại.'); }
    finally { lock.current = false; if (mounted.current) setBusy(false); }
  };

  const onKeyDown = event => {
    if (event.key === 'Escape' && !busy && !capturing) { event.stopPropagation(); onClose(); }
    if (event.key !== 'Tab') return;
    const nodes = [...dialog.current.querySelectorAll('button:not(:disabled)')];
    if (!nodes.length) return;
    const first = nodes[0], last = nodes[nodes.length - 1];
    if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  };

  return createPortal(<div className="driver-proof-backdrop driver-redesign">
    <section className="driver-proof-dialog" role="dialog" aria-modal="true" aria-labelledby="proof-title" tabIndex={-1} ref={dialog} onKeyDown={onKeyDown}>
      <header><div><h2 id="proof-title">{rain ? 'Chụp ảnh báo mưa' : 'Ảnh xác nhận giao hàng'}</h2><small>{rain ? 'Gắn với các đơn bạn đang chạy' : `Đơn #${orderCode}`}</small></div><button className="driver-icon-button" aria-label="Đóng chụp ảnh" disabled={busy || capturing} onClick={onClose}><X size={20} /></button></header>
      <div className="driver-proof-body">
        <p>{rain ? 'Chụp rõ tình trạng mưa tại nơi đang giao hàng. Cần 1–2 ảnh để gửi báo mưa cho admin.' : 'Chụp rõ hàng đã giao. Cần ít nhất 1 ảnh, tối đa 2 ảnh để hoàn thành đơn.'}</p>
        <div className="driver-proof-photos">{photos.map((photo, index) => <figure key={photo.url}><img src={photo.url} alt={`${rain ? 'Ảnh báo mưa' : 'Ảnh giao hàng'} ${index + 1}`} /><button className="driver-secondary" disabled={busy || capturing} aria-label={`Xóa ảnh ${index + 1}`} onClick={() => { URL.revokeObjectURL(photo.url); urls.current.delete(photo.url); setPhotos(current => current.filter(item => item !== photo)); }}><Trash2 size={15} />Chụp lại</button></figure>)}</div>
        {cameraOpen ? <div className="driver-proof-camera"><video ref={video} autoPlay playsInline muted aria-label={rain ? 'Camera chụp báo mưa' : 'Camera chụp giao hàng'} /><div><button className="driver-primary" onClick={capture} disabled={capturing}>Chụp ảnh</button><button className="driver-secondary" onClick={stopCamera} disabled={capturing}>Đóng camera</button></div></div> : <button className="driver-secondary w-full" onClick={openCamera} disabled={busy || capturing || photos.length >= 2}><CameraIcon size={18} />{capturing ? 'Đang mở camera…' : `Chụp ảnh (${photos.length}/2)`}</button>}
        {error && <p role="alert" className="driver-proof-error">{error}</p>}
        <p className="driver-help">{rain ? 'Ảnh lưu cùng các đơn đang chạy và tự xóa lúc sang ngày mới (00:00 giờ Việt Nam). Báo mưa không tự thay đổi phí đơn hàng.' : 'Ảnh được lưu cùng đơn để đối soát và tự xóa sau 3 ngày. Đơn chỉ hoàn thành khi ảnh gửi thành công.'}</p>
      </div>
      <footer><button className="driver-primary w-full" disabled={!photos.length || busy || capturing || cameraOpen} onClick={submit}>{busy ? 'Đang gửi ảnh…' : rain ? 'Gửi ảnh & báo mưa' : 'Gửi ảnh & hoàn thành đơn'}</button></footer>
    </section>
  </div>, document.body);
}
