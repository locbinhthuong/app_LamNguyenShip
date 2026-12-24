const express = require('express');
const { body } = require('express-validator');
const router = express.Router();
const orderController = require('../controllers/orderController');
const deliveryProof = require('../controllers/deliveryProofController');
const { verifyToken, onlyDriver, onlyAdmin, driverOrAdmin, onlyCustomer, anyAuthenticatedUser } = require('../middleware/auth');

// ==================== PUBLIC (Driver - Đăng nhập rồi) ====================

// GET /api/orders/available - Đơn có sẵn cho driver nhận
router.get('/available', verifyToken, onlyDriver, orderController.getAvailableOrders);

// GET /api/orders/my - Đơn của tài xế
router.get('/my', verifyToken, onlyDriver, orderController.getMyOrders);

// POST /api/orders/:id/accept - Nhận đơn
router.post('/:id/accept', verifyToken, onlyDriver, orderController.acceptOrder);

// POST /api/orders/:id/nearest-reject - Từ chối đơn gần nhất
router.post('/:id/nearest-reject', verifyToken, onlyDriver, orderController.rejectNearestAssignment);

// POST /api/orders/:id/pickup - Đã lấy hàng
router.post('/:id/pickup', verifyToken, onlyDriver, orderController.pickedUpOrder);

// POST /api/orders/:id/deliver - Đang giao
router.post('/:id/deliver', verifyToken, onlyDriver, orderController.deliveringOrder);

// POST /api/orders/:id/complete - Hoàn thành
router.post('/:id/complete', verifyToken, onlyDriver, deliveryProof.completeWithPhotos(orderController.completeOrder));
router.get('/:id/rain-reports', verifyToken, driverOrAdmin, require('../controllers/rainReportController').listForOrder);
router.get('/:id/delivery-photos', verifyToken, driverOrAdmin, deliveryProof.listPhotos);
router.get('/:id/delivery-photos/:photoId', verifyToken, driverOrAdmin, deliveryProof.getPhoto);

// POST /api/orders/:id/rate-driver - Đánh giá tài xế
router.post('/:id/rate-driver', verifyToken, orderController.rateDriver);

// PUT /api/orders/:id/late-reason - Tài xế báo lý do giao đơn trễ (>35p)
router.put('/:id/late-reason', verifyToken, onlyDriver, orderController.updateOrderLateReason);

// ==================== ADMIN ====================

// GET /api/orders - Danh sách đơn hàng (Admin)
router.get('/', verifyToken, onlyAdmin, orderController.getAllOrders);

// GET /api/orders/stats/dashboard - Dashboard stats (Admin)
router.get('/stats/dashboard', verifyToken, onlyAdmin, orderController.getDashboardStats);

// POST /api/orders - Tạo đơn hàng mới (Admin)
router.post('/', verifyToken, onlyAdmin, [
  body('customerName').trim().notEmpty().withMessage('Tên khách hàng là bắt buộc'),
  body('customerPhone').trim().notEmpty().withMessage('Số điện thoại là bắt buộc'),
  body('pickupAddress').trim().notEmpty().withMessage('Địa chỉ lấy hàng là bắt buộc')
], orderController.createOrder);

// PUT /api/orders/:id - Sửa thông tin đơn hàng / Thu hồi đơn (Admin)
router.put('/:id', verifyToken, onlyAdmin, orderController.updateOrder);

// POST /api/orders/:id/cancel - Hủy đơn
router.post('/:id/cancel', verifyToken, anyAuthenticatedUser, orderController.cancelOrder);

// DELETE /api/orders/cleanup - Xóa đơn hàng cũ (Admin)
router.delete('/cleanup', verifyToken, onlyAdmin, orderController.deleteOldOrders);

// POST /api/orders/bulk-delete - Xóa nhiều đơn hàng cùng lúc (Admin)
router.post('/bulk-delete', verifyToken, onlyAdmin, orderController.bulkDeleteOrders);

// DELETE /api/orders/:id - Xóa đơn hàng (Admin)
router.delete('/:id', verifyToken, onlyAdmin, orderController.deleteOrder);

// ==================== COMMON ====================

router.get('/customer/notifications', verifyToken, onlyCustomer, require('../controllers/customerNotificationController').list);

// GET /api/orders/:id - Chi tiết đơn hàng (Admin, Driver, Customer, Shop)
router.get('/:id', verifyToken, anyAuthenticatedUser, orderController.getOrderById);

// ==================== CUSTOMER / SHOP / INTEGRATION ====================

// POST /api/orders/estimate-fee - Tính phí ship cho app khách hàng
router.post('/package-quote', require('../utils/parcelPricing').quoteEndpoint);
router.post('/estimate-fee', orderController.estimateCustomerFee);

// POST /api/orders/integration - Mở API cho App Bán Bánh gọi sang (Tự động tính tiền bằng OSRM Map)
router.post('/integration', orderController.createIntegrationOrder);

// POST /api/orders/integration/:id/cancel - Bán Bánh gọi sang để xin hủy đơn
router.post('/integration/:id/cancel', orderController.cancelIntegrationOrder);

// POST /api/orders/customer - Tạo đơn hàng (Customer/Shop)
router.post('/customer', verifyToken, onlyCustomer, orderController.createCustomerOrder);

// POST /api/orders/:id/confirm - Xác nhận đơn hàng (Customer/Shop)
router.post('/:id/confirm', verifyToken, onlyCustomer, orderController.confirmCustomerOrder);

// GET /api/orders/customer/my - Lấy đơn hàng của chính mình (Customer/Shop)
router.get('/customer/my', verifyToken, onlyCustomer, orderController.getCustomerOrders);

module.exports = router;
