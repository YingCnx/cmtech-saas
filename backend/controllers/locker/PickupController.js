import LockerDrop from '../../models/locker/LockerDrop.js';
import LockerSlot from '../../models/locker/LockerSlot.js';
import Locker from '../../models/locker/Locker.js';
import Notification from '../../models/Notification.js';
import { openLockerSlot } from '../../services/hardware.js';
import Payment from '../../models/Payment.js';
import Queue from '../../models/Queue.js';

/**
 * GET /pickup/info
 * ดึงข้อมูล transaction ที่พร้อมรับคืน (status = ready_pickup) ตามเบอร์
 * query: ?phone=0812345678
 */
export const getPickupInfo = async (req, res) => {
  const { phone } = req.query;

  if (!phone) {
    return res.status(400).json({ message: 'กรุณาระบุเบอร์โทร' });
  }

  try {
    const tx = await LockerDrop.getReadyPickupByPhone(phone);

    if (!tx) {
      return res.status(404).json({
        message: 'ไม่พบรายการที่พร้อมรับคืน กรุณาตรวจสอบเบอร์โทรหรือติดต่อพนักงาน',
      });
    }

    return res.json({
      transaction_id: tx.transaction_id,
      phone:          tx.phone,
      total_pairs:    tx.total_pairs,
      locker_name:    tx.locker_name,
      slot_id:        tx.slot_id,
      slot_number:    tx.slot_number,
      price:          parseFloat(tx.price) || 0,
    });
  } catch (err) {
    console.error('❌ getPickupInfo error:', err);
    return res.status(500).json({ message: 'เกิดข้อผิดพลาดในการดึงข้อมูล' });
  }
};

/**
 * POST /payment/confirm
 * ยืนยันการชำระเงิน → เปิดตู้ให้ลูกค้ารับรองเท้า
 * body: { transaction_id, payment_method? }
 */
export const confirmPaymentAndOpenLocker = async (req, res) => {
  const { transaction_id, payment_method = 'เงินโอน' } = req.body;
  const lockerCode = req.headers['x-locker-id'];

  if (!transaction_id) {
    return res.status(400).json({ message: 'กรุณาระบุ transaction_id' });
  }

  try {
    // 1. บันทึกการชำระเงิน
    const tx = await LockerDrop.confirmPayment(transaction_id, payment_method);
    if (!tx) {
      return res.status(400).json({
        message: 'ไม่พบรายการหรือรายการนี้ไม่อยู่ในสถานะรอชำระเงิน',
      });
    }

    // 2. ดึงข้อมูลตู้และช่อง
    const lockerInfo = await Locker.getLockerByCode(lockerCode);
    if (!lockerInfo) {
      return res.status(404).json({ message: 'ไม่พบข้อมูลตู้' });
    }

    const slot = await LockerSlot.getById(tx.slot_id);
    if (!slot) {
      return res.status(404).json({ message: 'ไม่พบข้อมูลช่องตู้' });
    }

    // 3. สั่งเปิดตู้
    await openLockerSlot(slot.slot_number, lockerInfo.esp32_ip, lockerInfo.esp32_port);
    await LockerSlot.updateSlotIsClosed(slot.id, false);

    // บันทึกการชำระเงินและอัปเดต queue เหมือน flow ปกติ
    const queueData = await LockerDrop.getQueueByTransactionId(transaction_id);
    if (queueData) {
      await Payment.create({
        queue_id:       queueData.id,
        discount:       0,
        total_amount:   parseFloat(queueData.total_price) || 0,
        payment_method: payment_method,
        payment_status: 'ชำระเงินแล้ว',
      });
      await Queue.updatePaymentStatus(queueData.id, 'ชำระเงินแล้ว');
      await Queue.updateStatus(queueData.id, 'จัดส่งสำเร็จ', parseFloat(queueData.total_price));
    }


    // 4. แจ้งเตือนพนักงาน
    const io = req.app.get('io');
    const now = new Date().toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' });
    await Notification.insert({
      type: 'locker',
      message: `ลูกค้ารับรองเท้าคืนแล้ว | Locker ${lockerInfo.locker_name} ช่อง${slot.slot_number} | ${tx.phone} วันที่ ${now}`,
      branch_id: lockerInfo.branch_id,
      io,
    });

    return res.json({
      message: 'ชำระเงินสำเร็จ กรุณารับรองเท้าที่ตู้',
      slot_number: slot.slot_number,
      locker_name: lockerInfo.locker_name,
      transaction_id: tx.id,
    });
  } catch (err) {
    console.error('❌ confirmPaymentAndOpenLocker error:', err);
    return res.status(500).json({ message: 'เกิดข้อผิดพลาด กรุณาลองใหม่', error: err.message });
  }
};

/**
 * POST /pickup/confirm-closed
 * ยืนยันว่าลูกค้าปิดตู้แล้ว → เปลี่ยน status เป็น 'returned' + คืน slot
 * body: { transaction_id, slot_id }
 */
export const confirmPickupClosed = async (req, res) => {
  const { transaction_id, slot_id } = req.body;

  if (!transaction_id || !slot_id) {
    return res.status(400).json({ message: 'ข้อมูลไม่ครบ' });
  }

  try {
    await LockerDrop.markReturned(transaction_id);
    await LockerSlot.updateSlotStatus(slot_id, 'available');
    await LockerSlot.updateSlotIsClosed(slot_id, true);

    return res.json({ message: 'รับรองเท้าเรียบร้อย ขอบคุณที่ใช้บริการ' });
  } catch (err) {
    console.error('❌ confirmPickupClosed error:', err);
    return res.status(500).json({ message: 'เกิดข้อผิดพลาด', error: err.message });
  }
};
