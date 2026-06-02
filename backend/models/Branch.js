import pool from "../config/database.js";

class Branch {
  // 📌 ดึงข้อมูลทุกสาขา (สำหรับ Admin)
  static async getAll() {
    const result = await pool.query("SELECT * FROM branches ORDER BY name ASC");
    //console.log("📌 Debug: Branches from DB", result.rows);
    return result.rows;
  }

  // 📌 ดึงข้อมูลสาขาตาม ID
  static async getById(id) {
    const result = await pool.query("SELECT * FROM branches WHERE id = $1", [id]);
    return result.rows[0];
  }

  // 📌 สร้างสาขาใหม่
  static async create({ name, location, phone }) {
    await pool.query(
      `INSERT INTO branches (name, location, phone) VALUES ($1, $2, $3)`,
      [name, location, phone]
    );
  }

  // 📌 อัปเดตข้อมูลสาขา
  static async update(id, { name, location, phone }) {
    await pool.query(
      `UPDATE branches SET name = $1, location = $2, phone = $3 WHERE id = $4`,
      [name, location, phone, id]
    );
  }

  static async updateSettings(id, data) {
    const {
      name, location, phone,
      open_time, close_time, slot_interval_minutes, max_parallel_bookings,
      promptpay_phone, promptpay_account, merchant_id, qr_type,
    } = data;
    await pool.query(
      `UPDATE branches SET
         name = $1, location = $2, phone = $3,
         open_time = $4, close_time = $5,
         slot_interval_minutes = $6, max_parallel_bookings = $7,
         promptpay_phone = $8, promptpay_account = $9,
         merchant_id = $10, qr_type = $11
       WHERE id = $12`,
      [name, location, phone,
       open_time, close_time,
       slot_interval_minutes, max_parallel_bookings,
       promptpay_phone || null, promptpay_account || null,
       merchant_id || null, qr_type,
       id]
    );
  }

  // 📌 ลบสาขา
  static async delete(id) {
    await pool.query("DELETE FROM branches WHERE id = $1", [id]);
  }



}

export default Branch;
