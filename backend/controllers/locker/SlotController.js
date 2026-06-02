import Locker from '../../models/locker/Locker.js';
import LockerSlot from '../../models/locker/LockerSlot.js';
import LockerDrop from '../../models/locker/LockerDrop.js';
import { openLockerSlot, checkSlotClosed } from '../../services/hardware.js';
import Notification from '../../models/Notification.js';


export const checkClosed = async (req, res) => {
  const { slotId } = req.params;
  const lockerCode = req.headers['x-locker-id'];
  try {
    const lockerInfo = await Locker.getLockerByCode(lockerCode);
    if (!lockerInfo) return res.status(404).json({ message: 'ไม่พบตู้' });

    const result = await LockerSlot.checkSlotClosed(slotId);
    if (result.rowCount === 0) {
      return res.status(404).json({ message: 'ไม่พบช่องตู้ที่ระบุ' });
    }

    const slotNumber = result.rows[0].slot_number;
    const isClosed = await checkSlotClosed(slotNumber, lockerInfo.esp32_ip, lockerInfo.esp32_port);

    // ✅ sync is_closed กลับ DB
    if (isClosed) {
      await LockerSlot.updateSlotIsClosed(slotId, true); // ← เพิ่มบรรทัดนี้
    }

    res.json({ isClosed });
  } catch (err) {
    console.error('❌ ตรวจสอบตู้ล้มเหลว:', err);
    res.status(500).json({ message: 'เกิดข้อผิดพลาดในการตรวจสอบสถานะตู้' });
  }
};


export const startDeposit = async (req, res) => {
  try {
    console.log('📦 body:', req.body);
    console.log('🔑 lockerCode:', req.headers['x-locker-id']);

    const { phone, total_pairs, slot_id } = req.body;
    const lockerCode = req.headers['x-locker-id'];

    const lockerInfo = await Locker.getLockerByCode(lockerCode);
    console.log('🏠 lockerInfo:', lockerInfo);
    if (!lockerInfo) return res.status(404).json({ message: 'ไม่พบตู้' });

    const slot = await LockerSlot.getById(slot_id);
    console.log('📦 slot:', slot);
    if (!slot) return res.status(404).json({ message: 'ไม่พบช่อง' });

    const isClosed = await checkSlotClosed(slot.slot_number, lockerInfo.esp32_ip, lockerInfo.esp32_port);
    console.log('🚪 isClosed from ESP32:', isClosed);
    if (!isClosed) {
      return res.status(400).json({ message: 'ยังไม่พบว่าตู้ถูกปิด กรุณาปิดตู้ก่อน' });
    }

    const now = new Date().toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' });

    const transaction = await LockerDrop.insertTransaction({
      phone,
      total_pairs,
      branch_id: lockerInfo.branch_id,
      locker_id: lockerInfo.locker_id,
      slot_id: slot.id,
      slot_type: 'normal',
    });

    await LockerSlot.updateSlotStatus(slot.id, 'using');

    const io = req.app.get('io');
    await Notification.insert({
      type: 'locker',
      message: `ส่งรองเท้า ${total_pairs} คู่ | Locker ${lockerInfo.locker_name} ช่อง${slot.slot_number} วันที่ ${now}`,
      branch_id: lockerInfo.branch_id,
      io,
    });

    return res.json({
      message: 'บันทึกข้อมูลเรียบร้อย',
      transactionId: transaction.id,
    });
  } catch (err) {
    console.error('❌ startDeposit error:', err);
    return res.status(500).json({ message: 'เกิดข้อผิดพลาดภายในระบบ', error: err.message });
  }
};


export const findAvailableSlot = async (req, res) => {
  const { total_pairs } = req.params;
  const lockerCode = req.headers['x-locker-id'];
  console.log("🔍 lockerCode:", lockerCode);

  const pairCount = parseInt(total_pairs);
  if (!pairCount || isNaN(pairCount) || pairCount <= 0) {
    return res.status(400).json({ available: false, message: 'จำนวนรองเท้าไม่ถูกต้อง' });
  }

  const lockerInfo = await Locker.getLockerByCode(lockerCode);
  if (!lockerInfo) {
    return res.status(400).json({ message: 'ไม่พบ locker ดังกล่าว' });
  }

  const { locker_id, name: lockerName, esp32_ip, esp32_port } = lockerInfo;

  const slot = await LockerSlot.findAvailableSlot(locker_id);
  if (!slot) {
    return res.status(200).json({ available: false, message: 'ไม่มีช่องว่างในตู้' });
  }

  try {
    await openLockerSlot(slot.slot_number, esp32_ip, esp32_port);
    await LockerSlot.updateSlotIsClosed(slot.id, false);

    return res.status(200).json({
      available: true,
      slot: {
        id: slot.id,
        lockerId: locker_id,
        number: slot.slot_number,
        lockerName: lockerName,
      },
    });
  } catch (error) {
    console.error('🔴 ไม่สามารถเปิดตู้ได้:', error);
    return res.status(500).json({ available: false, message: 'ไม่สามารถเปิดตู้ได้ กรุณาลองใหม่' });
  }
};