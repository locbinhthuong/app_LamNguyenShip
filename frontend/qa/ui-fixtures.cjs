const fs = require('fs');
const pathModule = require('path');
const profile = {
  _id: 'qa-user', name: 'Nguyễn Minh An', phone: '0900000000', role: 'CUSTOMER',
  verificationStatus: 'VERIFIED', isApprovedShop: true, shopName: 'Bếp nhà Minh An',
  shopAddress: 'Đầm Dơi, Cà Mau', defaultLocation: { lat: 8.989, lng: 105.195, address: 'Chợ Đầm Dơi, Cà Mau' },
  address: 'Đầm Dơi, Cà Mau', balance: 150000, isOpen: true,
};
const restaurant = { ...profile, _id: 'qa-shop', isOpen: true, rating: 4.8, shopCategory: 'Cơm', shopDescription: 'Món ăn gia đình', deliveryTime: 20 };
const items = [{ _id: 'qa-item', name: 'Cơm sườn', price: 35000, category: 'Cơm', isAvailable: true, isActive: true, soldCount: 12, description: 'Cơm, sườn và rau', images: [], shopId: restaurant }];
const order = {
  _id: 'qa-order', orderCode: 'QA123456', serviceType: 'GIAO_HANG', status: 'ACCEPTED', createdAt: new Date().toISOString(),
  customerName: profile.name, customerPhone: profile.phone, senderPhone: profile.phone, receiverPhone: '0900000001', receiverName: 'Khách nhận',
  pickupAddress: 'Chợ Đầm Dơi, Cà Mau', deliveryAddress: 'Đường Trần Hưng Đạo, Đầm Dơi, Cà Mau',
  pickupCoordinates: {lat:8.989,lng:105.195}, deliveryCoordinates: {lat:8.995,lng:105.198},
  deliveryFee: 20000, codAmount: 100000, extraSurcharge: 0, feePaidBy: 'RECEIVER', note: 'Gọi trước khi giao',
  assignedTo: {_id:'qa-driver',name:'Tài xế kiểm thử',phone:'0900000002',vehicleType:'MOTORCYCLE'},
  packageDetails: {description:'Đồ dùng',itemsToBuy:[]}, timeline: [],
};
const merchantOrder = { ...order, _id: 'qa-food-order', status: 'WAITING_SHOP', serviceType:'ALOFOOD', shopId: restaurant,
  alofoodDetails: { items: [{...items[0],quantity:1}], foodTotal:35000, totalAmount:55000 }, items:[{...items[0],quantity:1}] };

async function setup(context, {shop=false, guest=false, empty=false}={}) {
  const requests = [], unexpected = [];
  const user = {...profile,role:shop?'SHOP':'CUSTOMER'};
  await context.addInitScript(({user, guest}) => {
    if (!guest) { localStorage.setItem('customerToken','qa-only'); localStorage.setItem('customerRole',user.role); localStorage.setItem('activeMode',user.role); localStorage.setItem('customerData',JSON.stringify(user)); }
    sessionStorage.setItem('savedLocation',JSON.stringify(user.defaultLocation));
    sessionStorage.setItem('alofood_cart_qa-shop',JSON.stringify({'qa-item':1}));
  }, {user,guest});
  await context.route('**/*', async route => {
    const req=route.request(), url=new URL(req.url());
    if (url.hostname==='customer-ui.test') {
      const dist=pathModule.resolve(__dirname,'../dist');
      let file=pathModule.resolve(dist,'.'+decodeURIComponent(url.pathname));
      if (!file.startsWith(dist+pathModule.sep) && file!==dist) return route.abort();
      if (!pathModule.extname(file)) file=pathModule.join(dist,'index.html');
      if (!fs.existsSync(file)) return route.fulfill({status:404,body:'Not found'});
      const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.svg':'image/svg+xml','.json':'application/json'};
      return route.fulfill({body:fs.readFileSync(file),contentType:types[pathModule.extname(file)]||'application/octet-stream'});
    }
    if ((url.hostname==='127.0.0.1' || url.hostname==='localhost') && !url.pathname.startsWith('/api/')) return route.continue();
    if (url.hostname.includes('google.com') && url.pathname.startsWith('/vt')) return route.continue();
    if (url.hostname.includes('nominatim')) return route.fulfill({json: url.pathname.includes('search') ? [{lat:'8.995',lon:'105.198',display_name:'Đường Trần Hưng Đạo, Đầm Dơi, Cà Mau'}] : {display_name:profile.defaultLocation.address,address:{town:'Đầm Dơi',state:'Cà Mau'}}});
    if (url.pathname.includes('/socket.io')) return route.abort();
    if (!url.pathname.startsWith('/api/')) return route.abort();
    const path=url.pathname.slice(4); requests.push({method:req.method(),path,body:req.postDataJSON()});
    if (path==='/maps/direction') return route.fulfill({json:{success:true,coordinates:[[8.989,105.195],[8.995,105.198]]}});
    if (path==='/maps/geocode') return route.fulfill({json:{results:[{formatted_address:profile.defaultLocation.address,geometry:{location:profile.defaultLocation}}]}});
    if (path==='/maps/autocomplete') return route.fulfill({json:{predictions:[]}});
    let data=[];
    if (path==='/auth/customer/me') data=user;
    else if (path==='/vouchers/mine') data={points:1200,tier:'SILVER',vouchers:[]};
    else if (path==='/vouchers/quote') {const o=req.postDataJSON().order;data={voucher:{code:'SHIP10'},settlement:{grossShippingFee:20000,shippingDiscount:10000,shippingFee:10000,goodsAmount:o.codAmount||o.foodTotal||0,feePaidBy:o.feePaidBy||'RECEIVER'}};}
    else if (path==='/orders/customer/notifications') data=[];
    else if (path==='/orders/customer/my') data=empty?[]:[order];
    else if (path==='/orders/package-quote') {
      const parcel=req.postDataJSON().packageDetails;
      data={...parcel,bulkyFee:parcel.kind==='BULKY'?12000:['CAKE','FLOWERS'].includes(parcel.kind)?5000:0};
    }
    else if (path==='/orders/estimate-fee') data={deliveryFee:20000,distanceKm:2.5,extraSurcharge:0,isRaining:false,rainFee:0,routeLine:[[8.989,105.195],[8.995,105.198]]};
    else if (path==='/orders/customer' || path==='/alofood/order') data={...order,...req.postDataJSON()};
    else if (path.startsWith('/orders/')) data=order;
    else if (path==='/alofood/restaurants') data=empty?[]:[restaurant];
    else if (path.endsWith('/menu') && path.includes('/alofood/')) data={restaurant,menuItems:empty?[]:items};
    else if (path.endsWith('/reviews')) data=[];
    else if (path==='/alofood/popular-items') data=empty?[]:items;
    else if (path==='/merchant/orders') data=empty?[]:[merchantOrder];
    else if (path==='/merchant/menu') data=empty?[]:items;
    else if (path.startsWith('/merchant/menu/')) data=items[0];
    else if (path.startsWith('/merchant/orders/')) data=merchantOrder;
    else if (path==='/announcements') data=[{_id:'qa-notice',type:'NOTIFICATION',isActive:true,title:'Thông báo kiểm thử giao diện',content:'Đây là dữ liệu kiểm thử, không phải đơn thật.',createdAt:new Date().toISOString()}];
    else if (path.startsWith('/config/')) data={value:{}};
    else if (path==='/auth/fcm-token') data={};
    else unexpected.push(path);
    return route.fulfill({json:{success:true,data}});
  });
  return {requests,unexpected};
}
module.exports={setup,profile,restaurant,items,order};
