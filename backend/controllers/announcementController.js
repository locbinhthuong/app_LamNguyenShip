const Announcement = require('../models/Announcement');
const { activeFilter, serialize, broadcast, queueMediaCleanup, drainMediaCleanup } = require('../utils/announcementLifecycle');

async function linkedCodes(value, type) {
  if(type!=='PROMO')return [];
  if(value===undefined)return [];
  const fail=message=>Object.assign(new Error(message),{status:400});
  if(!Array.isArray(value)||value.length>50||value.some(c=>typeof c!=='string'))throw fail('Chọn tối đa 50 mã voucher cho bài khuyến mãi.');
  const codes=[...new Set(value.map(c=>c.trim().toUpperCase()))];
  const found=await require('../models/Voucher').countDocuments({code:{$in:codes}});
  if(found!==codes.length)throw fail('Một số mã chưa được tạo. Hãy tạo mã trước khi đăng bài.');
  return codes;
}

const announcementController = {
  // Public App Khách & Tài xế
  getActiveAnnouncements: async (req, res) => {
    try {
      const list = await Announcement.find(activeFilter())
        .sort({ createdAt: -1 })
        .lean();
      res.status(200).json({ success: true, data: list.map(serialize) });
    } catch (e) {
      res.status(500).json({ success: false, message: 'Lỗi lấy bảng tin' });
    }
  },

  // Admin
  getAllAnnouncements: async (req, res) => {
    try {
      const list = await Announcement.find()
        .sort({ createdAt: -1 })
        .lean();
      res.status(200).json({ success: true, data: list.map(serialize) });
    } catch (e) {
      res.status(500).json({ success: false, message: 'Lỗi server' });
    }
  },

  createAnnouncement: async (req, res) => {
    try {
      const { title, content, type, imageUrl, videoUrl, isActive, voucherCodes } = req.body;
      const adminId = req.admin?._id || req.user?.id;

      const ann = new Announcement({
        title,
        content,
        type: type || 'NEWS',
        voucherCodes: await linkedCodes(voucherCodes,type || 'NEWS'),
        imageUrl,
        videoUrl,
        isActive: isActive !== undefined ? isActive : true,
        createdBy: adminId
      });

      await ann.save();
      broadcast(req.io, 'created', ann);
      res.status(201).json({ success: true, message: 'Tạo bảng tin thành công', data: ann });
    } catch (e) {
      res.status(e.status||500).json({ success: false, message: e.status?e.message:'Lỗi tạo bảng tin' });
    }
  },

  updateAnnouncement: async (req, res) => {
    try {
      const { id } = req.params;
      const { title, content, type, imageUrl, videoUrl, isActive, voucherCodes } = req.body;

      const oldAnn = await Announcement.findById(id);
      if (!oldAnn) return res.status(404).json({ success: false, message: 'Không tìm thấy tin' });

      const updateData = {};
      if(voucherCodes!==undefined || type!==undefined)updateData.voucherCodes=await linkedCodes(voucherCodes ?? oldAnn.voucherCodes,type || oldAnn.type);
      if (title) updateData.title = title;
      if (content) updateData.content = content;
      if (type) updateData.type = type;
      if (imageUrl !== undefined) updateData.imageUrl = imageUrl;
      if (videoUrl !== undefined) updateData.videoUrl = videoUrl;
      if (isActive !== undefined) updateData.isActive = isActive;

      await queueMediaCleanup(oldAnn);
      const newAnn = await Announcement.findByIdAndUpdate(id, updateData, { new: true, runValidators: true });
      if (!newAnn) return res.status(404).json({ success: false, message: 'Bản tin đã hết hạn hoặc bị xóa' });
      broadcast(req.io, 'updated', newAnn);
      await drainMediaCleanup();
      res.status(200).json({ success: true, message: 'Đã cập nhật', data: newAnn });
    } catch (e) {
      res.status(e.status||500).json({ success: false, message: e.status?e.message:'Lỗi cập nhật' });
    }
  },

  deleteAnnouncement: async (req, res) => {
    try {
      const { id } = req.params;
      const ann = await Announcement.findById(id);
      
      if (!ann) return res.status(404).json({ success: false, message: 'Không tìm thấy' });

      await queueMediaCleanup(ann);
      await Announcement.findByIdAndDelete(id);
      broadcast(req.io, 'deleted', ann);
      await drainMediaCleanup();

      res.status(200).json({ success: true, message: 'Đã xóa tận gốc Bài viết và File đính kèm' });
    } catch (e) {
      res.status(500).json({ success: false, message: 'Lỗi xóa bảng tin' });
    }
  }
};

module.exports = announcementController;
