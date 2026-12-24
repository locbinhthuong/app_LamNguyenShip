const express = require('express');
const { body } = require('express-validator');
const router = express.Router();
const authController = require('../controllers/authController');
const { verifyToken, onlyDriver, onlyAdmin, onlyCustomer } = require('../middleware/auth');

// ==================== DRIVER AUTH ====================

// POST /api/auth/driver/register
router.post('/driver/register', [
  body('name').trim().notEmpty().withMessage('Tên là bắt buộc'),
  body('phone').trim().notEmpty().withMessage('Số điện thoại là bắt buộc'),
  body('password').isLength({ min: 6 }).withMessage('Mật khẩu phải ít nhất 6 ký tự')
], authController.registerDriver);

// POST /api/auth/driver/login
router.post('/driver/login', [
  body('phone').trim().notEmpty().withMessage('Số điện thoại là bắt buộc'),
  body('password').notEmpty().withMessage('Mật khẩu là bắt buộc')
], authController.loginDriver);

// GET /api/auth/driver/me
router.get('/driver/me', verifyToken, onlyDriver, authController.getDriverProfile);

// PUT /api/auth/driver/me
router.put('/driver/me', verifyToken, onlyDriver, authController.updateOwnProfile);

// DELETE /api/auth/driver/me
router.delete('/driver/me', verifyToken, onlyDriver, authController.deleteDriverAccount);

// PUT /api/auth/driver/location - Cập nhật vị trí GPS bằng API
router.put('/driver/location', verifyToken, onlyDriver, authController.updateDriverLocation);

// PUT /api/auth/driver/status
router.put('/driver/status', verifyToken, onlyDriver, authController.updateDriverStatus);

// POST /api/auth/driver/confirm-active - Xác nhận còn hoạt động khi có cảnh báo treo app
router.post('/driver/confirm-active', verifyToken, onlyDriver, authController.confirmDriverActive);

// POST /api/auth/zalo/login
router.post('/zalo/login', authController.zaloLogin);

// ==================== ADMIN AUTH ====================

// POST /api/auth/admin/login
router.post('/admin/login', [
  body('phone').trim().notEmpty().withMessage('Số điện thoại là bắt buộc'),
  body('password').notEmpty().withMessage('Mật khẩu là bắt buộc')
], authController.loginAdmin);

// GET /api/auth/admin/me
router.get('/admin/me', verifyToken, onlyAdmin, authController.getAdminProfile);

// POST /api/auth/admin/reset-sessions
router.post('/admin/reset-sessions', verifyToken, onlyAdmin, authController.resetAdminSessions);

// PUT /api/auth/admin/me
router.put('/admin/me', verifyToken, onlyAdmin, authController.updateAdminProfile);

// ==================== CUSTOMER/SHOP AUTH ====================

// POST /api/auth/customer/register
router.post('/customer/register', [
  body('name').trim().notEmpty().withMessage('Tên là bắt buộc'),
  body('phone').trim().notEmpty().withMessage('Số điện thoại là bắt buộc'),
  body('password').isLength({ min: 6 }).withMessage('Mật khẩu phải ít nhất 6 ký tự')
], authController.registerCustomer);

// POST /api/auth/customer/login
router.post('/customer/login', [
  body('phone').trim().notEmpty().withMessage('Số điện thoại là bắt buộc'),
  body('password').notEmpty().withMessage('Mật khẩu là bắt buộc')
], authController.loginCustomer);

// GET /api/auth/customer/me
router.get('/customer/me', verifyToken, onlyCustomer, authController.getCustomerProfile);

// PUT /api/auth/customer/me
router.put('/customer/me', verifyToken, onlyCustomer, authController.updateOwnCustomerProfile);

// DELETE /api/auth/customer/me
router.delete('/customer/me', verifyToken, onlyCustomer, authController.deleteCustomerAccount);

// POST /api/auth/fcm-token
router.post('/fcm-token', verifyToken, authController.updateFcmToken);

module.exports = router;

router.delete('/fcm-token', verifyToken, async(req,res)=>{
 try {
  const token=req.body.token;
  if(typeof token!=='string'||!token)return res.status(400).json({success:false});
  await require('../models/PushDevice').deleteOne({token,userId:req.user.id});
  await require('../models/User').updateOne({_id:req.user.id,fcmToken:token},{$set:{fcmToken:''}});
  res.json({success:true});
 }catch(e){res.status(500).json({success:false,message:'Chưa ngắt được thông báo thiết bị.'})}
});
