// Keep two uploads below the common 1 MB proxy limit, without storing originals.
export async function compressDeliveryPhoto(blob) {
  if (!blob) throw new Error('Không chụp được ảnh. Vui lòng thử lại.');
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    let size = Math.min(1600, Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    for (let attempt = 0; attempt < 5; attempt++) {
      const scale = size / Math.max(image.naturalWidth, image.naturalHeight);
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
      const result = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', attempt === 0 ? 0.8 : 0.7));
      if (result && result.size <= 450 * 1024) return result;
      size = Math.round(size * 0.8);
    }
    throw new Error('Ảnh quá lớn, vui lòng chụp lại gần kiện hàng hơn.');
  } finally { URL.revokeObjectURL(url); }
}
