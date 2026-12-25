const jwt = require('jsonwebtoken');
const Driver = require('../models/Driver');
const Admin = require('../models/Admin');
const User = require('../models/User'); // Thêm model User

// Verify JWT token
const verifyToken = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        success: false,
        message: 'Token không hợp lệ'
      });
    }

    const token = authHeader.split(' ')[1];

    try {
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      req.user = decoded;
      next();
    } catch (error) {
      return res.status(401).json({
        success: false,
        message: 'Token đã hết hạn hoặc không hợp lệ'
      });
    }
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Lỗi xác thực'
    });
  }
};

// Chỉ cho phép Driver
const onlyDriver = async (req, res, next) => {
  if (req.user.role !== 'driver') {
    return res.status(403).json({
      success: false,
      message: 'Chỉ tài xế mới được thực hiện thao tác này'
    });
  }

  // Load driver data
  const driver = await Driver.findById(req.user.id);
  if (!driver) {
    return res.status(404).json({
      success: false,
      message: 'Tài xế không tồn tại'
    });
  }

  if (driver.status === 'banned') {
    return res.status(403).json({
      success: false,
      message: 'Tài khoản đã bị khóa'
    });
  }

  // Single Session Verification
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const currentToken = authHeader.split(' ')[1];
    if (driver.sessionToken && driver.sessionToken !== currentToken) {
      return res.status(401).json({
        success: false,
        message: 'Tài khoản của bạn đã được đăng nhập ở thiết bị khác'
      });
    }
  }

  // App version check
  const Config = require('../models/Config');
  const conf = await Config.findOne({ key: 'APP_VERSION_CONFIG' });
  if (conf && conf.value && conf.value.driverApp) {
    const minVersion = conf.value.driverApp.minVersion;
    const currentVersion = req.headers['x-app-version'];
    
    const compareVersions = (v1, v2) => {
      if (!v1 || !v2) return 0;
      const p1 = v1.split('.').map(Number);
      const p2 = v2.split('.').map(Number);
      for (let i = 0; i < Math.max(p1.length, p2.length); i++) {
        const n1 = p1[i] || 0;
        const n2 = p2[i] || 0;
        if (n1 > n2) return 1;
        if (n1 < n2) return -1;
      }
      return 0;
    };

    let isOutdated = false;
    
    // Bỏ qua check version nếu là bản Web
    const origin = req.headers['origin'] || req.headers['referer'] || '';
    const isWeb = origin.includes('driver.aloshipp.com') || origin.includes('vercel.app') || req.headers['x-device-platform'] === 'web';
    
    if (!isWeb) {
      if (currentVersion) {
        if (compareVersions(currentVersion, minVersion) < 0) {
          isOutdated = true;
        }
      } else {
        if (compareVersions("1.8.25", minVersion) < 0) {
          isOutdated = true;
        }
      }
    }
    
    if (isOutdated) {
      return res.status(426).json({
        success: false,
        message: 'Vui lòng cập nhật phiên bản ứng dụng mới nhất.',
        config: conf.value.driverApp
      });
    }
  }

  req.driver = driver;
  next();
};

// Chỉ cho phép Admin
const onlyAdmin = async (req, res, next) => {
  if (req.user.role !== 'admin' && req.user.role !== 'manager' && req.user.role !== 'staff') {
    return res.status(403).json({
      success: false,
      message: 'Chỉ admin mới được thực hiện thao tác này'
    });
  }

  // Load admin data
  const admin = await Admin.findById(req.user.id);
  if (!admin) {
    return res.status(404).json({
      success: false,
      message: 'Admin không tồn tại'
    });
  }

  if (admin.status === 'inactive') {
    return res.status(403).json({
      success: false,
      message: 'Tài khoản đã bị vô hiệu hóa'
    });
  }

  // Token version check
  if (req.user.tokenVersion !== admin.tokenVersion) {
    return res.status(401).json({
      success: false,
      message: 'Phiên đăng nhập đã bị vô hiệu hóa. Vui lòng đăng nhập lại.'
    });
  }

  req.admin = admin;
  next();
};

// Cho phép cả Driver và Admin
const driverOrAdmin = async (req, res, next) => {
  if (req.user.role === 'driver') {
    const driver = await Driver.findById(req.user.id);
    if (!driver) {
      return res.status(404).json({
        success: false,
        message: 'Tài xế không tồn tại'
      });
    }
    if (driver.status === 'banned') {
      return res.status(403).json({
        success: false,
        message: 'Tài khoản đã bị khóa'
      });
    }
    
    // Single Session Verification
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const currentToken = authHeader.split(' ')[1];
      if (driver.sessionToken && driver.sessionToken !== currentToken) {
        return res.status(401).json({
          success: false,
          message: 'Tài khoản của bạn đã được đăng nhập ở thiết bị khác'
        });
      }
    }
    
    // App version check
    const Config = require('../models/Config');
    const conf = await Config.findOne({ key: 'APP_VERSION_CONFIG' });
    if (conf && conf.value && conf.value.driverApp) {
      const minVersion = conf.value.driverApp.minVersion;
      const currentVersion = req.headers['x-app-version'];
      
      const compareVersions = (v1, v2) => {
        if (!v1 || !v2) return 0;
        const p1 = v1.split('.').map(Number);
        const p2 = v2.split('.').map(Number);
        for (let i = 0; i < Math.max(p1.length, p2.length); i++) {
          const n1 = p1[i] || 0;
          const n2 = p2[i] || 0;
          if (n1 > n2) return 1;
          if (n1 < n2) return -1;
        }
        return 0;
      };
  
      let isOutdated = false;
      const origin = req.headers['origin'] || req.headers['referer'] || '';
      const isWeb = origin.includes('aloshipp.com') || origin.includes('vercel.app') || req.headers['x-device-platform'] === 'web';
      
      if (!isWeb) {
        if (currentVersion) {
          if (compareVersions(currentVersion, minVersion) < 0) {
            isOutdated = true;
          }
        } else {
          // Old apps (<= 1.8.25) don't send X-App-Version.
          // We assume they are at 1.8.25. If admin requires > 1.8.25, block them.
          if (compareVersions("1.8.25", minVersion) < 0) {
            isOutdated = true;
          }
        }
      }
      
      if (isOutdated) {
        return res.status(426).json({
          success: false,
          message: 'Vui lòng cập nhật phiên bản ứng dụng mới nhất.',
          config: conf.value.driverApp
        });
      }
    }

    req.driver = driver;
  } else if (['admin', 'manager', 'staff'].includes(req.user.role)) {
    const admin = await Admin.findById(req.user.id);
    if (!admin) {
      return res.status(404).json({
        success: false,
        message: 'Admin không tồn tại'
      });
    }
    
    // Token version check
    if (req.user.tokenVersion !== admin.tokenVersion) {
      return res.status(401).json({
        success: false,
        message: 'Phiên đăng nhập đã bị vô hiệu hóa. Vui lòng đăng nhập lại.'
      });
    }
    
    req.admin = admin;
  } else {
    return res.status(403).json({
      success: false,
      message: 'Không có quyền truy cập'
    });
  }
  next();
};

// Chỉ cho phép Khách hàng (Cá nhân hoặc Shop)
const onlyCustomer = async (req, res, next) => {
  if (req.user.role !== 'CUSTOMER' && req.user.role !== 'SHOP') {
    return res.status(403).json({
      success: false,
      message: 'Chỉ khách hàng mới được thực hiện thao tác này'
    });
  }

  // Load customer data
  const customer = await User.findById(req.user.id);
  if (!customer) {
    return res.status(404).json({
      success: false,
      message: 'Tài khoản không tồn tại'
    });
  }

  if (!customer.isActive) {
    return res.status(403).json({
      success: false,
      message: 'Tài khoản đã bị khóa'
    });
  }

  req.customer = customer;
  next();
};

// Chỉ cho phép tài khoản cửa hàng thực hiện thao tác quản lý AloFood.
const onlyShop = async (req, res, next) => {
  if (String(req.user?.role || '').toUpperCase() !== 'SHOP') {
    return res.status(403).json({
      success: false,
      message: 'Chỉ cửa hàng mới được thực hiện thao tác này'
    });
  }

  try {
    const shop = await User.findById(req.user.id);
    if (!shop) {
      return res.status(404).json({ success: false, message: 'Tài khoản cửa hàng không tồn tại' });
    }
    if (!shop.isActive) {
      return res.status(403).json({ success: false, message: 'Tài khoản cửa hàng đã bị khóa' });
    }

    req.shop = shop;
    next();
  } catch (error) {
    console.error('Error checking shop access:', error);
    return res.status(500).json({ success: false, message: 'Lỗi xác thực tài khoản cửa hàng' });
  }
};

// Cho phép tất cả user đăng nhập (Customer, Shop, Driver, Admin)
const anyAuthenticatedUser = async (req, res, next) => {
  // Có token là ok, jwt middleware đã parse req.user
  if (!req.user || !req.user.role) {
     return res.status(401).json({ success: false, message: 'Yêu cầu xác thực' });
  }

  const role = req.user.role.toUpperCase();

  // Tùy theo role, gán thông tin vào req để controller truy cập
  if (role === 'CUSTOMER' || role === 'SHOP') {
    const customer = await User.findById(req.user.id);
    if (!customer) return res.status(404).json({ success: false, message: 'Tài khoản không tồn tại' });
    req.customer = customer;
  } else if (role === 'DRIVER') {
    const driver = await Driver.findById(req.user.id);
    if (!driver) return res.status(404).json({ success: false, message: 'Tài xế không tồn tại' });
    
    // Single Session Verification
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const currentToken = authHeader.split(' ')[1];
      if (driver.sessionToken && driver.sessionToken !== currentToken) {
        return res.status(401).json({
          success: false,
          message: 'Tài khoản của bạn đã được đăng nhập ở thiết bị khác'
        });
      }
    }
    
    // App version check
    const Config = require('../models/Config');
    const conf = await Config.findOne({ key: 'APP_VERSION_CONFIG' });
    if (conf && conf.value && conf.value.driverApp) {
      const minVersion = conf.value.driverApp.minVersion;
      const currentVersion = req.headers['x-app-version'];
      
      const compareVersions = (v1, v2) => {
        if (!v1 || !v2) return 0;
        const p1 = v1.split('.').map(Number);
        const p2 = v2.split('.').map(Number);
        for (let i = 0; i < Math.max(p1.length, p2.length); i++) {
          const n1 = p1[i] || 0;
          const n2 = p2[i] || 0;
          if (n1 > n2) return 1;
          if (n1 < n2) return -1;
        }
        return 0;
      };
  
      let isOutdated = false;
      const origin = req.headers['origin'] || req.headers['referer'] || '';
      const isWeb = origin.includes('aloshipp.com') || origin.includes('vercel.app') || req.headers['x-device-platform'] === 'web';
      
      if (!isWeb) {
        if (currentVersion) {
          if (compareVersions(currentVersion, minVersion) < 0) {
            isOutdated = true;
          }
        } else {
          // Old apps (<= 1.8.25) don't send X-App-Version.
          // We assume they are at 1.8.25. If admin requires > 1.8.25, block them.
          if (compareVersions("1.8.25", minVersion) < 0) {
            isOutdated = true;
          }
        }
      }
      
      if (isOutdated) {
        return res.status(426).json({
          success: false,
          message: 'Vui lòng cập nhật phiên bản ứng dụng mới nhất.',
          config: conf.value.driverApp
        });
      }
    }

    req.driver = driver;
  } else if (['ADMIN', 'MANAGER', 'STAFF'].includes(role)) {
    const admin = await Admin.findById(req.user.id);
    if (!admin) return res.status(404).json({ success: false, message: 'Admin không tồn tại' });
    
    // Token version check
    if (req.user.tokenVersion !== admin.tokenVersion) {
      return res.status(401).json({
        success: false,
        message: 'Phiên đăng nhập đã bị vô hiệu hóa. Vui lòng đăng nhập lại.'
      });
    }

    req.admin = admin;
  } else {
    return res.status(403).json({ success: false, message: 'Không có quyền truy cập' });
  }

  next();
};

module.exports = {
  verifyToken,
  onlyDriver,
  onlyAdmin,
  driverOrAdmin,
  onlyCustomer,
  onlyShop,
  anyAuthenticatedUser
};
