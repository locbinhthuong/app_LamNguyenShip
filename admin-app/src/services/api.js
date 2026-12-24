import axios from 'axios';

/**
 * Mặc định trỏ về VPS API
 */
const DEFAULT_PRODUCTION_API = 'https://api.aloshipp.com';

function resolveApiBaseUrl() {
  const raw = import.meta.env.VITE_API_URL;
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (trimmed !== '') return trimmed;
  if (import.meta.env.PROD) return DEFAULT_PRODUCTION_API;
  return '';
}

/** Base URL API (dev có thể '' để dùng proxy Vite → /api) */
export const API_BASE_URL = resolveApiBaseUrl();

export const getFullImageUrl = (path) => {
  if (!path) return '';
  if (path.startsWith('http')) return path;
  if (path.startsWith('blob:')) return path;
  return `${API_BASE_URL}${path}`;
};

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 60000,
});

api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('admin_token');
    if (token) config.headers.Authorization = `Bearer ${token}`;
    return config;
  },
  (error) => Promise.reject(error)
);

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('admin_token');
      localStorage.removeItem('admin_info');
      window.location.href = '/login';
    }
    return Promise.reject(error);
  }
);

export const getOrderDeliveryPhotos = async id => (await api.get(`/api/orders/${id}/delivery-photos`)).data.data;
export const getOrderDeliveryPhoto = async (id, photoId) => (await api.get(`/api/orders/${id}/delivery-photos/${photoId}`, { responseType: 'blob' })).data;

// ==================== AUTH ====================
export const loginAdmin = async (phone, password) => {
  const response = await api.post('/api/auth/admin/login', { phone, password });
  return response.data;
};

export const getAdminProfile = async () => {
  const response = await api.get('/api/auth/admin/me');
  return response.data;
};

export const resetAdminSessions = async () => {
  const response = await api.post('/api/auth/admin/reset-sessions');
  return response.data;
};

export const updateAdminProfile = async (data) => {
  const response = await api.put('/api/auth/admin/me', data);
  return response.data;
};

export const updateFcmToken = async (token) => {
  const response = await api.post('/api/auth/fcm-token', { token });
  return response.data;
};

// ==================== ORDERS ====================
/** Trả về { orders, pagination } — cùng kiểu unwrap như getDashboardStats, tránh nhầm cấp .data */
export const getOrders = async (params) => {
  const response = await api.get('/api/orders', { params });
  const body = response.data;
  if (body?.success && Array.isArray(body.data)) {
    return { orders: body.data, pagination: body.pagination || {} };
  }
  throw new Error(body?.message || 'Không tải danh sách đơn');
};

export const getDashboardStats = async (options = {}) => {
  const { date, weekOffset } = options;
  const params = new URLSearchParams();
  if (date) params.append('date', date);
  if (weekOffset !== undefined) params.append('weekOffset', weekOffset);

  const response = await api.get(`/api/orders/stats/dashboard?${params.toString()}`);
  const body = response.data;
  if (body?.success && body?.data != null) return body.data;
  throw new Error(body?.message || 'Không tải được thống kê');
};

export const createOrder = async (data) => {
  const response = await api.post('/api/orders', data);
  return response.data;
};

export const updateOrder = async (id, data) => {
  const response = await api.put(`/api/orders/${id}`, data);
  return response.data;
};

export const cancelOrder = async (id, reason) => {
  const response = await api.post(`/api/orders/${id}/cancel`, { reason });
  return response.data;
};

export const cleanupOldOrders = async (startDate, endDate) => {
  const response = await api.delete('/api/orders/cleanup', { data: { startDate, endDate } });
  return response.data;
};

export const deleteOrder = async (id) => {
  const response = await api.delete(`/api/orders/${id}`);
  return response.data;
};

export const bulkDeleteOrders = async (orderIds) => {
  const response = await api.post('/api/orders/bulk-delete', { orderIds });
  return response.data;
};

// ==================== DRIVERS ====================
export const getDrivers = async (params) => {
  const response = await api.get('/api/drivers', { params });
  return response.data;
};

export const getDriverById = async (id) => {
  const response = await api.get(`/api/drivers/${id}`);
  return response.data;
};

export const createDriver = async (data) => {
  const response = await api.post('/api/drivers', data);
  return response.data;
};

export const updateDriver = async (id, data) => {
  const response = await api.put(`/api/drivers/${id}`, data);
  return response.data;
};

export const uploadDriverAvatar = async (file) => {
  const formData = new FormData();
  formData.append('image', file);
  
  const response = await api.post('/api/upload/avatar', formData);
  return response.data;
};

export const resetDriverPassword = async (id, newPassword) => {
  const response = await api.put(`/api/drivers/${id}/reset-password`, { newPassword });
  return response.data;
};

export const resetDriverBalances = async (id) => {
  const response = await api.put(`/api/drivers/${id}/reset-balances`);
  return response.data;
};

export const forceOfflineDriver = async (id) => {
  const response = await api.put(`/api/drivers/${id}/force-offline`);
  return response.data;
};

export const deleteDriver = async (id) => {
  const response = await api.delete(`/api/drivers/${id}`);
  return response.data;
};

// ==================== REVENUE ====================
export const getRevenueStats = async (date) => {
  const params = {};
  if (date) params.date = date;
  const response = await api.get('/api/revenue/stats', { params });
  return response.data;
};

export const getDriverStatsAdmin = async (id) => {
  const response = await api.get(`/api/revenue/driver-stats/${id}`);
  return response.data;
};

// ==================== ANNOUNCEMENTS ====================
export const getAnnouncements = async () => {
  const response = await api.get('/api/announcements/all');
  return response.data;
};

export const createAnnouncement = async (data) => {
  const response = await api.post('/api/announcements', data);
  return response.data;
};

export const updateAnnouncement = async (id, data) => {
  const response = await api.put(`/api/announcements/${id}`, data);
  return response.data;
};

export const deleteAnnouncement = async (id) => {
  const response = await api.delete(`/api/announcements/${id}`);
  return response.data;
};

export const uploadMedia = async (file) => {
  const formData = new FormData();
  formData.append('media', file);
  const response = await api.post('/api/upload/media', formData);
  return response.data;
};

// ==================== DEBTS ====================
export const getDriverDebtDetail = async (driverId) => {
  const response = await api.get(`/api/debts/driver/${driverId}`);
  return response.data;
};

export const addDriverPenalty = async (driverId, amount, description, targetDate = null) => {
  const response = await api.post(`/api/debts/driver/${driverId}/penalty`, { amount, description, targetDate });
  return response.data;
};

export const adjustDailyDebt = async (driverId, targetDate, newAmount) => {
  const response = await api.put(`/api/debts/driver/${driverId}/daily-debt`, { targetDate, newAmount });
  return response.data;
};

export const addDriverPayment = async (driverId, amount, description, targetDate) => {
  const response = await api.post(`/api/debts/driver/${driverId}/payment`, { amount, description, targetDate });
  return response.data;
};

export const resetDriverDebt = async (driverId) => {
  const response = await api.post(`/api/debts/driver/${driverId}/reset`);
  return response.data;
};

export const deleteDriverDebt = async (txId) => {
  const response = await api.delete(`/api/debts/tx/${txId}`);
  return response.data;
};

export const bulkDeleteDriverDebt = async (txIds) => {
  const response = await api.post('/api/debts/tx/bulk-delete', { txIds });
  return response.data;
};

export const updateDriverDebt = async (txId, amount, description) => {
  const response = await api.put(`/api/debts/tx/${txId}`, { amount, description });
  return response.data;
};

// ==================== FINANCE ====================
export const getFinanceStats = async (date) => {
  const params = {};
  if (date) params.date = date;
  const response = await api.get('/api/finance/stats', { params });
  return response.data;
};

export const approveDebtAdmin = async (txId) => {
  const response = await api.post(`/api/finance/debts/${txId}/approve`);
  return response.data;
};

export const rejectDebtAdmin = async (txId, reason) => {
  const response = await api.post(`/api/finance/debts/${txId}/reject`, { reason });
  return response.data;
};

// ==================== WALLET (ADMIN) ====================
export const getDriverWalletAdmin = async (driverId) => {
  const response = await api.get(`/api/wallets/admin/${driverId}`);
  return response.data;
};

export const adjustDriverWalletAdmin = async (driverId, amount, description, type) => {
  const response = await api.post(`/api/wallets/admin/${driverId}/adjust`, { amount, description, type });
  return response.data;
};

export const processWithdrawAdmin = async (txId, action, rejectReason) => {
  const response = await api.post(`/api/wallets/admin/tx/${txId}/process`, { action, rejectReason });
  return response.data;
};

export const deleteWalletTxAdmin = async (txId) => {
  const response = await api.delete(`/api/wallets/admin/tx/${txId}`);
  return response.data;
};

export const bulkDeleteWalletTxAdmin = async (txIds) => {
  const response = await api.post('/api/wallets/admin/tx/bulk-delete', { txIds });
  return response.data;
};

// ==================== USERS (CUSTOMERS) ====================
export const getCustomers = async (params = {}) => {
  const response = await api.get('/api/users', { params });
  return response.data;
};

export const verifyCustomer = async (id, status, rejectReason = '') => {
  const response = await api.put(`/api/users/${id}/verify`, { status, rejectReason });
  return response.data;
};

export const createCustomer = async (data) => {
  const response = await api.post('/api/users', data);
  return response.data;
};

export const updateCustomer = async (id, data) => {
  const response = await api.put(`/api/users/${id}`, data);
  return response.data;
};

export const deleteCustomer = async (id) => {
  const response = await api.delete(`/api/users/${id}`);
  return response.data;
};

// ==================== STAFF (ADMIN_USERS) ====================
export const getStaffs = async () => {
  const response = await api.get('/api/staffs');
  return response.data;
};

export const createStaff = async (data) => {
  const response = await api.post('/api/staffs', data);
  return response.data;
};

export const updateStaff = async (id, data) => {
  const response = await api.put(`/api/staffs/${id}`, data);
  return response.data;
};

export const deleteStaff = async (id) => {
  const response = await api.delete(`/api/staffs/${id}`);
  return response.data;
};

// ==================== SAVED PLACES (SỔ ĐỊA CHỈ ĐIỂM LẤY / QUÁN) ====================
export const searchSavedPlaces = async (query) => {
  const response = await api.get('/api/saved-places/search', { params: { q: query } });
  return response.data;
};

export const matchSavedPlace = async (params) => {
  const response = await api.get('/api/saved-places/match', { params });
  return response.data;
};

export const getSavedPlaces = async (page = 1, limit = 20) => {
  const response = await api.get('/api/saved-places', { params: { page, limit } });
  return response.data;
};

export const upsertSavedPlace = async (data) => {
  const response = await api.post('/api/saved-places', data);
  return response.data;
};

export const deleteSavedPlace = async (id) => {
  const response = await api.delete(`/api/saved-places/${id}`);
  return response.data;
};

// ==================== QUẢN LÝ LỊCH CA TUẦN (ADMIN) ====================
export const adminUpdateDriverShift = async (data) => {
  const response = await api.put('/api/schedules/admin/update-shift', data);
  return response.data;
};

export const getAdminWeeklySchedules = async (weekKey = '') => {
  const response = await api.get('/api/schedules/admin', { params: { weekKey } });
  return response.data;
};

export default api;

export const getOrderRainReports = async id => (await api.get(`/api/orders/${id}/rain-reports`)).data.data;
export const getRainReportsToday = async () => (await api.get('/api/drivers/rain-reports/today')).data.data;
export const getRainReport = async id => (await api.get(`/api/drivers/rain-reports/${id}`)).data.data;
export const getRainPhoto = async (id, photoId) => (await api.get(`/api/drivers/rain-reports/${id}/photos/${photoId}`, { responseType: 'blob' })).data;
export const approveRainReport = async (id, amount) => (await api.post(`/api/drivers/rain-reports/${id}/approve`, { amount })).data;
