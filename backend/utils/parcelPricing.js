const Config = require('../models/Config');
const PARCEL_LABELS = { NORMAL: 'Hàng thông thường', CAKE: 'Bánh kem', FLOWERS: 'Bó hoa', BULKY: 'Hàng cồng kềnh' };
const DIMENSIONS = ['lengthCm', 'widthCm', 'heightCm', 'weightKg'];
function invalid(message, status = 400) { const error = new Error(message); error.status = status; return error; }
function positive(value, name, max = 10000) {
  if (value === '' || value == null || typeof value === 'boolean' || !Number.isFinite(Number(value)) || Number(value) <= 0 || Number(value) > max) throw invalid(`${name} phải lớn hơn 0 và không vượt quá ${max}.`);
  return Number(value);
}
function validateParcelConfig(value) {
  if (!value || !Array.isArray(value.rules) || value.rules.length > 40) throw invalid('Bảng phụ phí cần danh sách tối đa 40 mức.');
  const ids = new Set();
  return { rules: value.rules.map((rule, index) => {
    if (!rule || typeof rule !== 'object' || Array.isArray(rule)) throw invalid('Mức phụ phí không hợp lệ.');
    const id = String(rule.id || `parcel-${index + 1}`);
    if (!/^[\w-]{1,80}$/.test(id) || ids.has(id)) throw invalid('Mã mức phí bị trùng hoặc không hợp lệ.');
    ids.add(id);
    const label = String(rule.label || '').trim();
    if (!label || label.length > 80) throw invalid('Nhập tên mức phí (tối đa 80 ký tự).');
    if (typeof rule.fee === 'boolean' || rule.fee === '' || rule.fee == null || !Number.isSafeInteger(Number(rule.fee)) || Number(rule.fee) < 0 || Number(rule.fee) > 10000000) throw invalid('Phụ phí phải là số nguyên từ 0 đến 10.000.000đ.');
    const result = { id, label, fee: Number(rule.fee) };
    for (const key of DIMENSIONS) result[key] = positive(rule[key], `Giới hạn ${key}`);
    return result;
  }) };
}
function calculateParcel(input = {}, config = { rules: [] }) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw invalid('Mỗi đơn chỉ chọn một loại hàng.');
  const kind = input.kind ?? 'NORMAL';
  if (typeof kind !== 'string' || !Object.hasOwn(PARCEL_LABELS, kind)) throw invalid('Mỗi đơn chỉ chọn một loại: thông thường, bánh kem, bó hoa hoặc cồng kềnh.');
  const result = { kind, description: kind === 'NORMAL' ? String(input.description || '') : PARCEL_LABELS[kind], isFragile: ['CAKE', 'FLOWERS'].includes(kind), bulkyFee: ['CAKE', 'FLOWERS'].includes(kind) ? 5000 : 0, weight: '', dimensions: undefined, pricingRuleId: undefined, pricingRuleLabel: undefined };
  if (kind !== 'BULKY') return result;
  const dimensions = {};
  for (const key of DIMENSIONS) dimensions[key] = positive(input.dimensions?.[key], key === 'weightKg' ? 'Trọng lượng (kg)' : 'Kích thước (cm)');
  const rules = validateParcelConfig(config).rules;
  const match = rules.find(rule => DIMENSIONS.every(key => dimensions[key] <= rule[key]));
  if (!match) throw invalid('Kích thước/trọng lượng chưa có mức phí phù hợp. Vui lòng liên hệ tổng đài để được báo giá.', 422);
  return { ...result, dimensions, weight: String(dimensions.weightKg), bulkyFee: match.fee, pricingRuleId: match.id, pricingRuleLabel: match.label };
}
async function quoteParcel(input) {
  const config = input?.kind === 'BULKY' ? await Config.findOne({ key: 'PARCEL_PRICING_CONFIG' }).lean() : null;
  return calculateParcel(input, config?.value || { rules: [] });
}
exports.PARCEL_LABELS = PARCEL_LABELS;
exports.validateParcelConfig = validateParcelConfig;
exports.calculateParcel = calculateParcel;
exports.quoteParcel = quoteParcel;
exports.quoteEndpoint = async (req, res) => {
  try { res.json({ success: true, data: await quoteParcel(req.body?.packageDetails || {}) }); }
  catch (error) { res.status(error.status || 500).json({ success: false, message: error.status ? error.message : 'Không tính được phụ phí hàng hóa.' }); }
};
