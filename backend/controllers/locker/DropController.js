import LockerDrop from '../../models/locker/LockerDrop.js';
import LockerSlot from '../../models/locker/LockerSlot.js';
import Customer from '../../models/Customer.js';  // ← เพิ่ม import

export const createLockerDrop = async (req, res) => {
  try {
     console.log('📦 body:', req.body); // ← เพิ่ม
    const {
      phone,
      branch_id,
      locker_id,
      slot_id,
      slot_type = 'standard',
      drop_type,
      total_pairs = 1,
    } = req.body;

    // ✅ หา customer หรือสร้างใหม่ถ้ายังไม่มี
    let customer = await Customer.findCustomerByPhone(phone);
    if (!customer) {
      customer = await Customer.createFromLocker({
        phone,
        branch_id,
        locker_name: null
      });
    }

    if (!customer?.id) {
      return res.status(500).json({ error: 'ไม่สามารถระบุตัวตนลูกค้าได้' });
    }

    const transaction = await LockerDrop.insertTransaction({
      phone,
      branch_id,
      locker_id,
      slot_id,
      slot_type,
      total_pairs,
    });

    await LockerDrop.insertLockerDrop({
      customer_id: customer.id,  // ← เพิ่ม
      transaction_id: transaction.id,
      locker_id,
      slot_id,
      drop_type,
      total_pairs,
    });

    await LockerSlot.updateSlotStatus(slot_id, 'using');

    res.status(201).json({ message: 'ฝากรองเท้าสำเร็จ', transaction });
  } catch (err) {
    console.error(err);
    console.error('🔴 createLockerDrop error:', err.message); // ← แก้ให้เห็น message
    console.error('🔴 stack:', err.stack);                    // ← เพิ่ม stack
    res.status(500).json({ error: 'ไม่สามารถฝากรองเท้าได้' });
  }
};