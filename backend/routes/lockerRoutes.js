import express from "express";
import {
  getAllLockers,
  createLocker,
  updateLocker,
  deleteLocker,
  getLockerSlots,
  updateSlotStatus,
  updateLockerStatus,
  getPendingLockerDrops,
  getAllLockerDrops,
  getLockerDropById,
  updateLockerDropStatus,
  updateStatusWithImage,
  updateLockerDropQueueId,
  // ✅ เพิ่มใหม่
  updateSlotState,
  openSlotByAdmin,
  resetLockerSlots,
  pingLocker,
} from "../controllers/lockerController.js";

import { openLockerForStaffPickup, returnShoesToLocker, setSlotAvailable } from '../controllers/staffLockerController.js';
import upload from '../middleware/upload.js';
import authMiddleware from "../middleware/authMiddleware.js";
import StaffLocker from '../models/adminLocker/StaffLocker.js';
import { checkSlotClosed } from '../services/hardware.js';

const router = express.Router();

// 🔐 ต้อง login ทุก route
router.use(authMiddleware);

// ========== Locker ========== //
router.get("/", getAllLockers);
router.post("/", createLocker);
router.put("/:id", updateLocker);
router.put("/:id/status", updateLockerStatus);
router.delete("/:id", deleteLocker);

// ========== Slots ========== //
router.get("/:lockerId/slots", getLockerSlots);
router.put("/slots/:slotId", updateSlotStatus);          // อัพเดท status
router.put("/slots/:slotId/state", updateSlotState);     // อัพเดท status + is_closed
router.post("/slots/:slotId/open", openSlotByAdmin);     // สั่งเปิดผ่าน ESP32

// ========== Emergency ========== //
router.post("/lockers/:lockerId/reset", resetLockerSlots); // รีเซ็ต slot ทั้งหมด
router.get("/lockers/:lockerId/ping", pingLocker);         // ตรวจสอบ ESP32

// ========== Locker Drop ========== //
router.get("/locker-drop/pending", getPendingLockerDrops);
router.get("/locker-drop", getAllLockerDrops);
router.get("/locker-drop/:id(\\d+)", getLockerDropById);
router.put("/locker-drop/:id/status", updateLockerDropStatus);
router.put('/locker-drop/:id/status-with-image', upload.single("proof_image"), updateStatusWithImage);
router.put('/locker-drop/:id/queue-id', updateLockerDropQueueId);

// ========== Staff Locker ========== //
router.post('/open-for-staff', openLockerForStaffPickup);
router.post('/return-to-locker', returnShoesToLocker);
router.post('/slot-available', setSlotAvailable);

router.get('/check-closed/:slotId', async (req, res) => {
  try {
    const slot = await StaffLocker.getSlotById(req.params.slotId);
    if (!slot) return res.status(404).json({ message: 'ไม่พบ slot' });

    const isClosed = await checkSlotClosed(slot.slot_number, slot.esp32_ip, slot.esp32_port);

    if (isClosed) {
      await StaffLocker.setSlotClosed(slot.id, true);
      console.log(`✅ DB updated slot ${slot.id} is_closed=true`);
    }

    return res.json({ isClosed });
  } catch (err) {
    console.error('check-closed error:', err.message);
    return res.status(500).json({ message: 'เกิดข้อผิดพลาด', error: err.message });
  }
});

router.post('/slot-closed', async (req, res) => {
  try {
    const { slot_id } = req.body;
    if (!slot_id) return res.status(400).json({ message: 'กรุณาระบุ slot_id' });
    await StaffLocker.setSlotClosed(slot_id, true);
    return res.json({ message: 'อัปเดต slot สำเร็จ' });
  } catch (err) {
    return res.status(500).json({ message: 'เกิดข้อผิดพลาด', error: err.message });
  }
});

export default router;