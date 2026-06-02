import express from 'express';
import dropRoutes from './dropRoutes.js';
import otpRoutes from './otpRoutes.js';
import { checkClosed, startDeposit, findAvailableSlot } from '../../controllers/locker/SlotController.js';
import {
  getPickupInfo,
  confirmPaymentAndOpenLocker,
  confirmPickupClosed,
} from '../../controllers/locker/PickupController.js';
import { verifyLocker } from '../../middleware/verifyLocker.js';
import Locker from '../../models/locker/Locker.js';
import LockerSlot from '../../models/locker/LockerSlot.js';

const router = express.Router();

// ✅ รวม subroutes ทั้งหมด
router.use('/drop', dropRoutes);
router.use('/otp', otpRoutes);

// ✅ Deposit flow
router.get('/slot/checkClosed/:slotId', verifyLocker, checkClosed);
router.post('/deposit/start', verifyLocker, startDeposit);
router.get('/slot/hasAvailable', verifyLocker, async (req, res) => {
  try {
   
    const lockerCode = req.headers['x-locker-id'];
    const lockerInfo = await Locker.getLockerByCode(lockerCode);
    console.log('lockerInfo:', lockerInfo); // ✅ ดูว่าได้อะไร
    
    if (!lockerInfo) return res.status(404).json({ available: false });
    const available = await LockerSlot.hasAvailableSlot(lockerInfo.locker_id);
    return res.json({ available });
  } catch (err) {
    console.error('hasAvailable error:', err.message);
    return res.status(500).json({ available: false });
  }
});
router.get('/slot/findAvailableSlot/:total_pairs', verifyLocker, findAvailableSlot);

// ✅ Pickup + Payment flow (1.3 + 1.4)
router.get('/pickup/info', verifyLocker, getPickupInfo);
router.post('/payment/confirm', verifyLocker, confirmPaymentAndOpenLocker);
router.post('/pickup/confirm-closed', verifyLocker, confirmPickupClosed);


router.get('/payment/promptpay', verifyLocker, async (req, res) => {
  try {
    const lockerCode = req.headers['x-locker-id'];
    const data = await Locker.getPromptPayByLockerCode(lockerCode);
    if (!data) return res.status(404).json({ message: 'ไม่พบข้อมูล PromptPay' });
    return res.json(data);
  } catch (err) {
    console.error('getPromptPay error:', err.message);
    return res.status(500).json({ message: 'เกิดข้อผิดพลาด' });
  }
});
export default router;