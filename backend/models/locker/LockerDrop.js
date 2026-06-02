import pool from '../../config/database.js';

class LockerDrop {
  /**
   * 📌 เพิ่มข้อมูลธุรกรรมการฝากของ (transactions)
   */
static async insertTransaction({
  phone,
  total_pairs,
  branch_id,
  locker_id,
  slot_id,
  slot_type,
  queue_id = null,
  status = 'dropped',
}) {
  const result = await pool.query(
  `INSERT INTO transactions (phone, branch_id, locker_id, slot_id, slot_type, status, queue_id, total_pairs)
   VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
  [phone, branch_id, locker_id, slot_id, slot_type, status, queue_id, total_pairs]
);
return result.rows[0];
}

  /**
   * 📌 เพิ่มรายการฝากของลงในตาราง locker_drop
   */
static async insertLockerDrop({
  customer_id,   
  transaction_id,
  locker_id,
  slot_id,
  drop_type,
  total_pairs
}) {
  await pool.query(
    `INSERT INTO locker_drop 
      (customer_id, transaction_id, locker_id, slot_id, status, drop_type, total_pairs)
     VALUES ($1, $2, $3, $4, 'pending_pickup', $5, $6)`,
    [customer_id, transaction_id, locker_id, slot_id, drop_type, total_pairs]
  );
}
  /**
   * 📌 ดึง transaction ที่ status = 'ready_pickup' ตามเบอร์โทร
   * ใช้สำหรับให้ลูกค้ารับรองเท้าคืน
   */
  static async getReadyPickupByPhone(phone) {
    const result = await pool.query(
      `SELECT
        t.id                                   AS transaction_id,
        t.phone,
        t.locker_id,
        t.status,
        t.created_at,
        l.name                                 AS locker_name,
        l.esp32_ip,
        l.esp32_port,
        COALESCE(q.return_slot_id, t.slot_id)  AS slot_id,
        s.slot_number,
        COALESCE(q.total_price, 0)             AS price,
        COALESCE(q.total_pairs, t.total_pairs) AS total_pairs
      FROM transactions t
      JOIN lockers l       ON t.locker_id = l.id
      LEFT JOIN locker_drop ld ON ld.transaction_id = t.id
      LEFT JOIN queue q        ON q.id = ld.queue_id
      JOIN locker_slots s  ON COALESCE(q.return_slot_id, t.slot_id) = s.id
      WHERE t.phone  = $1
        AND t.status = 'ready_pickup'
      ORDER BY t.created_at DESC
      LIMIT 1`,
      [phone]
    );
    return result.rows[0] || null;
  }

  /**
   * 📌 บันทึกการชำระเงิน + เปลี่ยน status เป็น 'paid'
   */
  static async confirmPayment(transaction_id, payment_method = 'promptpay') {
    const result = await pool.query(
      `UPDATE transactions
       SET status = 'paid', payment_method = $2, paid_at = NOW(), updated_at = NOW()
       WHERE id = $1 AND status = 'ready_pickup'
       RETURNING *`,
      [transaction_id, payment_method]
    );
    return result.rows[0] || null;
  }

  /**
   * 📌 เปลี่ยน status เป็น 'returned' หลังลูกค้ารับรองเท้าเรียบร้อย
   */
  static async markReturned(transaction_id) {
    const result = await pool.query(
      `UPDATE transactions
       SET status = 'returned', updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [transaction_id]
    );
    return result.rows[0] || null;
  }

    static async getQueueByTransactionId(transaction_id) {
      const result = await pool.query(
        `SELECT q.id, q.total_price
        FROM queue q
        JOIN locker_drop ld ON ld.queue_id = q.id
        WHERE ld.transaction_id = $1
        LIMIT 1`,
        [transaction_id]
      );
      return result.rows[0] || null;
  }


}

export default LockerDrop;
