const User = require('../models/User');
const MenuItem = require('../models/MenuItem');
const Order = require('../models/Order');
const Review = require('../models/Review');

// Lấy 6 món ăn phổ biến nhất (dành cho Customer)
exports.getPopularItems = async (req, res) => {
  try {
    const popularItemsRaw = await MenuItem.find({ isAvailable: true })
      .sort({ soldCount: -1, createdAt: -1 })
      .limit(20)
      .populate('shopId', 'shopName coverImage isApprovedShop')
      .lean();
      
    const popularItems = popularItemsRaw.filter(item => item.shopId != null && item.shopId.isApprovedShop).slice(0, 6);
      
    res.json({ success: true, data: popularItems });
  } catch (error) {
    console.error('Error getting popular items:', error);
    res.status(500).json({ success: false, message: 'Lỗi server' });
  }
};

// Lấy danh sách quán ăn (dành cho Customer)
exports.getRestaurants = async (req, res) => {
  try {
    const { search, category, limit = 20, page = 1 } = req.query;
    const query = { role: 'SHOP', isActive: { $ne: false }, isOpen: { $ne: false }, isApprovedShop: true };
    
    // Lấy shopId từ MenuItem nếu có filter
    let categoryShopIds = null;
    if (category) {
       categoryShopIds = await MenuItem.distinct('shopId', { category });
    }
    
    let searchShopIds = null;
    if (search) {
       searchShopIds = await MenuItem.distinct('shopId', { name: { $regex: search, $options: 'i' } });
    }

    if (category) {
      query.$or = [
        { categories: category },
        { _id: { $in: categoryShopIds } }
      ];
    }

    if (search) {
      const searchOr = [
        { shopName: { $regex: search, $options: 'i' } },
        { name: { $regex: search, $options: 'i' } },
        { _id: { $in: searchShopIds } }
      ];
      
      if (query.$or) {
        query.$and = [
          { $or: query.$or },
          { $or: searchOr }
        ];
        delete query.$or;
      } else {
        query.$or = searchOr;
      }
    }

    const skip = (page - 1) * limit;
    
    const restaurants = await User.find(query)
      .select('shopName shopAddress coverImage rating ratingCount defaultLocation isOpen isApprovedShop')
      .skip(skip)
      .limit(parseInt(limit))
      .sort({ rating: -1, createdAt: -1 })
      .lean();
      
    res.json({ success: true, data: restaurants });
  } catch (error) {
    console.error('Error getting restaurants:', error);
    res.status(500).json({ success: false, message: 'Lỗi server' });
  }
};

// Lấy thông tin chi tiết và menu của 1 quán
exports.getRestaurantMenu = async (req, res) => {
  try {
    const { id } = req.params;
    const restaurant = await User.findOne({ _id: id, role: 'SHOP' })
      .select('shopName shopAddress coverImage rating ratingCount defaultLocation isOpen')
      .lean();
      
    if (!restaurant) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy quán ăn' });
    }
    
    const menuItems = await MenuItem.find({ shopId: id }).lean();
    
    res.json({ success: true, data: { restaurant, menuItems } });
  } catch (error) {
    console.error('Error getting menu:', error);
    res.status(500).json({ success: false, message: 'Lỗi server' });
  }
};

// Khách hàng đặt món
exports.createFoodOrder = async (req, res) => {
  try {
    const customerId = req.user.id;
    if (req.body.voucherCode) {
      const store = await User.findById(req.body.shopId).lean();
      if (!store) return res.status(404).json({success:false,message:'Không tìm thấy quán ăn'});
      req.body = await require('../utils/vouchers').authoritativeVoucherPrice({...req.body,serviceType:'ALOFOOD',pickupCoordinates:store.defaultLocation});
    }
    const { 
      shopId, 
      cartItems, 
      foodTotal, 
      deliveryFee, 
      totalAmount,
      distance,
      deliveryAddress,
      deliveryCoordinates,
      customerName,
      customerPhone,
      note,
      scheduledTime,
      extraSurcharge,
      rainFeeIncluded
    } = req.body;

    const shop = await User.findOne({ _id: shopId, role: 'SHOP' });
    if (!shop) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy quán ăn' });
    }

    if (!shop.isOpen) {
      return res.status(400).json({ success: false, message: 'Quán ăn hiện đang đóng cửa' });
    }

    const orderController = require('./orderController');
    const surchargeReminder = await orderController.getLateNightSurchargeDriverReminder();
    const rainReminder = await orderController.getRainSurchargeDriverReminder();
    const combinedReminders = [surchargeReminder, rainReminder].filter(Boolean).join('\n');
    const rainConfig = await orderController.getRainSurchargeConfig();
    
    let finalDeliveryFee = Number(deliveryFee) || 0;
    let calculatedSurcharge = await orderController.getLateNightSurchargeAmount();
    let finalExtraSurcharge = extraSurcharge !== undefined ? Number(extraSurcharge) : calculatedSurcharge;
    
    let isRainSurchargeApplied = false;
    let rainSurchargeAmount = 0;
    if (rainConfig && rainConfig.isEnabled && rainConfig.amount > 0) {
      const rainFee = Number(rainConfig.amount) || 5000;
      if (!rainFeeIncluded) {
        finalDeliveryFee += rainFee;
      }
      isRainSurchargeApplied = true;
      rainSurchargeAmount = rainFee;
    }

    // Prepare order data
    const newOrder = new Order({
      serviceType: 'ALOFOOD',
      customerId,
      customerName,
      customerPhone,
      pickupAddress: shop.shopAddress || shop.defaultLocation?.address || '',
      pickupCoordinates: shop.defaultLocation || { lat: null, lng: null },
      deliveryAddress,
      deliveryCoordinates,
      note,
      driverReminder: combinedReminders || '',
      scheduledTime: scheduledTime ? new Date(scheduledTime) : null,
      alofoodDetails: {
        shopId,
        foodTotal,
        cartItems: cartItems.map(item => ({
          menuItemId: item._id,
          name: item.name,
          quantity: item.quantity,
          price: item.price,
          note: item.note || ''
        }))
      },
      // Tài xế đến lấy đồ ăn chỉ phải trả tiền cho quán (foodTotal)
      // Khi giao cho khách, hệ thống sẽ tự động cộng (codAmount + deliveryFee + extraSurcharge)
      codAmount: foodTotal, 
      deliveryFee: finalDeliveryFee,
      extraSurcharge: finalExtraSurcharge,
      isRainSurchargeApplied,
      rainSurchargeAmount,
      distanceKm: distance || 0,
      feePaidBy: 'RECEIVER',
      status: 'WAITING_SHOP'
    });

    await require('../utils/vouchers').attachVoucher(newOrder, req.body.voucherCode, await User.findById(customerId));
    await newOrder.save();
    
    // Customer/shop pushes are delivered by the durable notification worker.
    // Gửi sự kiện qua socket cho Cửa hàng và Admin
    if (req.io) {
      req.io.to(`shop_${shopId.toString()}`).emit('order_status_updated', newOrder);
      req.io.to('admins').emit('new_order', newOrder);
    }

    res.json({ success: true, data: newOrder });
  } catch (error) {
    if(error.status) return res.status(error.status).json({success:false,message:error.message});
    console.error('Error creating food order:', error);
    res.status(500).json({ success: false, message: 'Lỗi khi tạo đơn' });
  }
};

// Lấy 5 đánh giá mới nhất của quán
exports.getReviews = async (req, res) => {
  try {
    const { id } = req.params;
    const reviews = await Review.find({ shopId: id })
      .sort({ createdAt: -1 })
      .limit(5)
      .lean();
      
    res.json({ success: true, data: reviews });
  } catch (error) {
    console.error('Error getting reviews:', error);
    res.status(500).json({ success: false, message: 'Lỗi server' });
  }
};

// Khách hàng gửi đánh giá
exports.addReview = async (req, res) => {
  try {
    const customerId = req.user.id;
    const { id: shopId } = req.params;
    const { rating, comment, customerName } = req.body;

    if (!rating || rating < 1 || rating > 5) {
      return res.status(400).json({ success: false, message: 'Điểm đánh giá không hợp lệ (1-5)' });
    }

    const review = new Review({
      shopId,
      customerId,
      customerName: customerName || 'Khách hàng',
      rating,
      comment
    });

    await review.save();

    // Cập nhật lại rating trung bình cho quán
    const mongoose = require('mongoose');
    const stats = await Review.aggregate([
      { $match: { shopId: new mongoose.Types.ObjectId(shopId) } },
      { $group: { _id: null, avgRating: { $avg: '$rating' }, count: { $sum: 1 } } }
    ]);

    if (stats.length > 0) {
      await User.findByIdAndUpdate(shopId, {
        rating: Math.round(stats[0].avgRating * 10) / 10,
        ratingCount: stats[0].count
      });
    }

    res.json({ success: true, data: review, message: 'Đánh giá thành công' });
  } catch (error) {
    console.error('Error adding review:', error);
    res.status(500).json({ success: false, message: 'Lỗi server' });
  }
};
