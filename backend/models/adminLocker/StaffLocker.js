import pool from "../../config/database.js";

class StaffLocker {

  // ดึง transaction + locker + slot สำหรับพนักงานเปิดตู้รับรองเท้า
  static async getTransactionWithLockerInfo(transaction_id) {
    const result = await pool.query(`
      SELECT
        t.id          AS transaction_id,
        t.phone,
        t.status,
        t.locker_id,
        t.slot_id,
        l.name        AS locker_name,
        l.esp32_ip,
        l.esp32_port,
        l.branch_id,
        s.slot_number,
        s.is_closed
      FROM transactions t
      JOIN lockers l      ON t.locker_id = l.id
      JOIN locker_slots s ON t.slot_id   = s.id
      WHERE t.id = $1
    `, [transaction_id]);

    return result.rows[0] || null;
  }

  // ดึง queue + locker + slot สำหรับพนักงานคืนรองเท้ากลับตู้
  static async getQueueWithLockerInfo(queue_id) {
    const result = await pool.query(`
      SELECT
        q.id           AS queue_id,
        q.phone,
        q.status,
        q.source,
        q.total_price,
        q.branch_id,
        q.locker_id,
        q.slot_id,
        q.return_slot_id,
        l.name         AS locker_name,
        l.esp32_ip,
        l.esp32_port,
        s.slot_number,
        s.id           AS slot_db_id
      FROM queue q
      JOIN lockers l      ON q.locker_id = l.id
      JOIN locker_slots s ON COALESCE(q.return_slot_id, q.slot_id) = s.id
      WHERE q.id = $1
    `, [queue_id]);

    return result.rows[0] || null;
  }

  // อัปเดต locker_slots.is_closed
  static async setSlotClosed(slot_id, is_closed) {
    const result = await pool.query(`
      UPDATE locker_slots
      SET is_closed = $1, updated_at = NOW()
      WHERE id = $2
      RETURNING id, slot_number, is_closed
    `, [is_closed, slot_id]);

    return result.rows[0] || null;
  }

  // อัปเดต locker_slots.status และ is_closed พร้อมกัน
  static async setSlotStatusAndClosed(slot_id, status, is_closed) {
    const result = await pool.query(`
      UPDATE locker_slots
      SET status = $1, is_closed = $2, updated_at = NOW()
      WHERE id = $3
      RETURNING id, slot_number, status, is_closed
    `, [status, is_closed, slot_id]);

    return result.rows[0] || null;
  }

  // อัปเดต transactions.status = 'ready_pickup' โดยหาจาก locker_drop.queue_id
  static async setTransactionReadyPickup(queue_id) {
    const result = await pool.query(`
      UPDATE transactions t
      SET status = 'ready_pickup', updated_at = NOW()
      FROM locker_drop ld
      WHERE ld.transaction_id = t.id
        AND ld.queue_id = $1
        AND t.status IN ('dropped', 'received')
      RETURNING t.id
    `, [queue_id]);

    return result.rowCount;
  }

  // หา slot ว่างของ locker สาขาเดิม
  static async findAvailableSlotByLocker(locker_id) {
    const result = await pool.query(`
      SELECT id, slot_number
      FROM locker_slots
      WHERE locker_id = $1
        AND status = 'available'
        AND is_closed = true
      ORDER BY slot_number ASC
      LIMIT 1
    `, [locker_id]);

    return result.rows[0] || null;
  }

    static async getSlotById(slot_id) {
        const result = await pool.query(`
            SELECT s.id, s.slot_number, s.status, s.is_closed,
                  l.esp32_ip, l.esp32_port
            FROM locker_slots s
            JOIN lockers l ON s.locker_id = l.id
            WHERE s.id = $1
        `, [slot_id]);
        return result.rows[0] || null;
    }

  static async setReturnSlotId(queue_id, slot_id) {
    const result = await pool.query(`
        UPDATE queue
        SET return_slot_id = $1
        WHERE id = $2
        RETURNING id, return_slot_id
    `, [slot_id, queue_id]);

    return result.rows[0] || null;
  }

}

export default StaffLocker;
