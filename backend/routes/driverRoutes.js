const express = require('express');
const { body } = require('express-validator');
const router = express.Router();
const driverController = require('../controllers/driverController');
const rain = require('../controllers/rainReportController');
const { verifyToken, onlyAdmin, onlyDriver } = require('../middleware/auth');

// POST /api/drivers/report-rain - Tài xế bấm nút báo mưa
router.post('/rain-reports', verifyToken, onlyDriver, rain.reportRain);
router.post('/report-rain', verifyToken, onlyDriver, rain.reportRain);

// Tất cả routes bên dưới đều cần admin
router.use(verifyToken, onlyAdmin);
router.get('/rain-reports/today', rain.listToday);
router.get('/rain-reports/:reportId', rain.getReport);
router.post('/rain-reports/:reportId/approve', require('../controllers/rainApprovalController').approve);
router.get('/rain-reports/:reportId/photos/:photoId', rain.getPhoto);

// GET /api/drivers - Danh sách tài xế
router.get('/', driverController.getAllDrivers);

// GET /api/drivers/:id - Chi tiết tài xế
router.get('/:id', driverController.getDriverById);

// POST /api/drivers - Tạo tài xế mới
router.post('/', [
  body('name').trim().notEmpty().withMessage('Tên là bắt buộc'),
  body('phone').trim().notEmpty().withMessage('Số điện thoại là bắt buộc'),
  body('password').isLength({ min: 6 }).withMessage('Mật khẩu phải ít nhất 6 ký tự')
], driverController.createDriver);

// PUT /api/drivers/:id - Cập nhật tài xế
router.put('/:id', driverController.updateDriver);

// PUT /api/drivers/:id/reset-password - Reset mật khẩu
router.put('/:id/reset-password', driverController.resetPassword);

// PUT /api/drivers/:id/reset-balances - Reset ví và nợ
router.put('/:id/reset-balances', driverController.resetBalances);

// PUT /api/drivers/:id/force-offline - Tắt định vị tài xế
router.put('/:id/force-offline', driverController.forceOffline);

// DELETE /api/drivers/:id - Xóa tài xế
router.delete('/:id', driverController.deleteDriver);

module.exports = router;
