import StaffLocker from '../models/adminLocker/StaffLocker.js';
import Notification from '../models/Notification.js';
import { openLockerSlot } from '../services/hardware.js';
import Queue from '../models/Queue.js';

// ─────────────────────────────────────────────────────────────
// POST /api/adminLocker/open-for-staff
// พนักงานสั่งเปิดตู้เพื่อไปรับรองเท้าจากตู้
// body: { transaction_id }
// ─────────────────────────────────────────────────────────────
export const openLockerForStaffPickup = async (req, res) => {
  const { transaction_id } = req.body;

  if (!transaction_id) {
    return res.status(400).json({ message: 'กรุณาระบุ transaction_id' });
  }

  try {
    // 1. ดึงข้อมูลจาก Model
    const info = await StaffLocker.getTransactionWithLockerInfo(transaction_id);
    if (!info) {
      return res.status(404).json({ message: 'ไม่พบรายการ transaction' });
    }

    if (info.status !== 'dropped') {
      return res.status(400).json({
        message: `ไม่สามารถเปิดตู้ได้ สถานะปัจจุบัน: ${info.status} (ต้องเป็น dropped)`,
      });
    }

    // 2. สั่งเปิดตู้ผ่าน hardware service
    await openLockerSlot(info.slot_number, info.esp32_ip, info.esp32_port);

    // 3. อัปเดต slot ว่าตู้เปิดแล้ว
    await StaffLocker.setSlotClosed(info.slot_id, false);

    return res.json({
      message: 'เปิดตู้สำเร็จ กรุณาไปรับรองเท้า',
      slot_number: info.slot_number,
      locker_name: info.locker_name,
    });
  } catch (err) {
    console.error('❌ openLockerForStaffPickup error:', err);
    return res.status(500).json({ message: 'เกิดข้อผิดพลาดในการเปิดตู้', error: err.message });
  }
};

// ─────────────────────────────────────────────────────────────
// POST /api/adminLocker/return-to-locker
// พนักงานซักเสร็จ ใส่รองเท้ากลับตู้ (ราคาดึงจาก queue.total_price)
// body: { queue_id }
// ─────────────────────────────────────────────────────────────

export const returnShoesToLocker = async (req, res) => {
  const { queue_id } = req.body;

  if (!queue_id) {
    return res.status(400).json({ message: 'กรุณาระบุ queue_id' });
  }

  try {
    // 1. ดึงข้อมูลจาก Model
    const info = await StaffLocker.getQueueWithLockerInfo(queue_id);
    if (!info) {
      return res.status(404).json({ message: 'ไม่พบคิว' });
    }

    if (info.source !== 'locker') {
      return res.status(400).json({ message: 'คิวนี้ไม่ได้มาจาก locker' });
    }

    if (info.status !== 'เตรียมส่ง') {
      return res.status(400).json({
        message: `สถานะคิวต้องเป็น "เตรียมส่ง" ก่อนคืนเข้าตู้ (ปัจจุบัน: ${info.status})`,
      });
    }

    // 2. หา slot ว่างของ locker สาขาเดิม
    const availableSlot = await StaffLocker.findAvailableSlotByLocker(info.locker_id);
    if (!availableSlot) {
      return res.status(400).json({
        message: `ไม่มีช่องว่างใน ${info.locker_name} กรุณาตรวจสอบตู้`,
      });
    }

    // 3. สั่งเปิดตู้ผ่าน hardware service
    await openLockerSlot(availableSlot.slot_number, info.esp32_ip, info.esp32_port);

    // 4. อัปเดต slot ใหม่: status = 'using', is_closed = false
    await StaffLocker.setSlotStatusAndClosed(availableSlot.id, 'using', false);

    // 5. บันทึก return_slot_id ลงใน queue
    await StaffLocker.setReturnSlotId(queue_id, availableSlot.id);

    // 6. อัปเดต transactions.status = 'ready_pickup'
    await StaffLocker.setTransactionReadyPickup(queue_id);

    // 7. อัปเดต queue.status = 'รอรับ'
    await Queue.updateStatus(queue_id, 'กำลังจัดส่ง', parseFloat(info.total_price));


    // 8. แจ้งเตือน (socket)
    const io = req.app.get('io');
    const price = parseFloat(info.total_price) || 0;
    const now = new Date().toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' });
    await Notification.insert({
      type: 'locker',
      message: `ใส่รองเท้ากลับตู้แล้ว | ${info.locker_name} ช่อง${availableSlot.slot_number} | ${info.phone} ราคา ${price.toLocaleString('th-TH')} บาท วันที่ ${now}`,
      branch_id: info.branch_id,
      io,
    });

    return res.json({
      message: 'เปิดตู้สำเร็จ กรุณาใส่รองเท้าและปิดตู้',
      slot_number: availableSlot.slot_number,
      slot_id: availableSlot.id, 
      locker_name: info.locker_name,
      price,
    });
  } catch (err) {
    console.error('❌ returnShoesToLocker error:', err);
    return res.status(500).json({ message: 'เกิดข้อผิดพลาด', error: err.message });
  }
};

/////////////
export const setSlotAvailable = async (req, res) => {
    const { slot_id } = req.body;
    console.log('setSlotAvailable slot_id:', slot_id); // ← เพิ่ม
    if (!slot_id) return res.status(400).json({ message: 'กรุณาระบุ slot_id' });

    try {
        await StaffLocker.setSlotStatusAndClosed(slot_id, 'available', true);
        console.log('✅ slot updated to available:', slot_id); // ← เพิ่ม
        return res.json({ message: 'อัปเดต slot สำเร็จ' });
    } catch (err) {
        console.error('❌ setSlotAvailable error:', err);
        return res.status(500).json({ message: 'เกิดข้อผิดพลาด', error: err.message });
    }
};

