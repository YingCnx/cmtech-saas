import pool from '../../config/database.js';

class Locker {
  static async getLockerByCode(lockerCode) {
    const result = await pool.query(
      `
      SELECT
        id AS locker_id,
        name AS locker_name,
        branch_id,
        secret_key,
        esp32_ip,
        esp32_port
      FROM lockers
      WHERE code = $1
      `,
      [lockerCode]
    );

    if (result.rowCount === 0) return null;

    return result.rows[0]; // { locker_id, branch_id, secret_key }
  }

  static async getPromptPayByLockerCode(lockerCode) {
  const result = await pool.query(
    `SELECT b.promptpay_phone, b.promptpay_account
     FROM lockers l
     JOIN branches b ON l.branch_id = b.id
     WHERE l.code = $1`,
    [lockerCode]
  );
  return result.rows[0] || null;
}

}


export default Locker;
