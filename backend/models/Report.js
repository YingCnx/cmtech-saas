import pool from "../config/database.js";

class Report {
    // ✅ 1. รายงานรายรับ (Income Report)
    static async getIncomeReport(startDate, endDate, branch_id) {
        try {
            const result = await pool.query(
                `SELECT 
                    p.id, p.queue_id, q.customer_name, q.phone, -- ✅ เพิ่ม q.phone ตรงนี้
                    p.discount, p.total_amount, p.payment_method, 
                    p.payment_date, p.created_at, p.payment_status
                FROM payments p
                JOIN queue q ON p.queue_id = q.id  
                WHERE p.payment_status = 'ชำระเงินแล้ว'
                AND p.payment_date BETWEEN $1 AND $2
                ${branch_id ? "AND q.branch_id = $3" : ""}`,  
                branch_id ? [startDate, endDate, branch_id] : [startDate, endDate]
            );
            return result.rows;  
        } catch (error) {
            throw new Error(`🔴 Error fetching income report: ${error.message}`);
        }
    }

    // ✅ 2. รายงานรายจ่าย (Payout Report)
    static async getPayoutsReport(startDate, endDate, branch_id) {
        try {
            const result = await pool.query(
                `SELECT id, payout_type, description, amount, branch_id, employee_id, notes, payout_date, created_at
                FROM payouts
                WHERE payout_date BETWEEN $1 AND $2 
                ${branch_id ? "AND branch_id = $3" : ""}`,
                branch_id ? [startDate, endDate, branch_id] : [startDate, endDate]
            );
            return result.rows;  
        } catch (error) {
            throw new Error(`🔴 Error fetching payouts report: ${error.message}`);
        }
    }

    // ✅ 3. รายงานกำไร-ขาดทุน (Profit & Loss)
    static async getProfitLossReport(startDate, endDate, branch_id) {
        try {
            const income = await this.getAllIncomeReport(startDate, endDate, branch_id);
            const payout = await this.getAllPayoutsReport(startDate, endDate, branch_id);

            const total_income = parseFloat(income.total_income) || 0;
            const total_payout = parseFloat(payout.total_payout) || 0;
            const net_profit = total_income - total_payout;

            return [{
                total_income,
                total_payout,
                net_profit
            }];
        } catch (error) {
            throw new Error(`🔴 Error calculating profit/loss: ${error.message}`);
        }
    }

    // ✅ 4. รายงานบริการยอดนิยม (Top Services)
    static async getTopServicesReport(startDate, endDate, branch_id) {
        try {
            const result = await pool.query(
                `SELECT 
                    RANK() OVER (ORDER BY SUM(qi.price_per_pair) DESC) AS rank,
                    s.service_name, 
                    COUNT(qi.service_id) AS usage_count, 
                    SUM(qi.price_per_pair) AS total_revenue
                FROM queue_items qi
                JOIN services s ON qi.service_id = s.id
                JOIN queue q ON qi.queue_id = q.id
                WHERE q.received_date BETWEEN $1 AND $2 
                ${branch_id ? "AND q.branch_id = $3" : ""}
                GROUP BY s.service_name
                ORDER BY total_revenue DESC
                LIMIT 10`,
                branch_id ? [startDate, endDate, branch_id] : [startDate, endDate]
            );
            return result.rows;  
        } catch (error) {
            throw new Error(`🔴 Error fetching top services: ${error.message}`);
        }
    }

    // ✅ 5. รายงานลูกค้า (Customer Report)
    static async getCustomerReport(startDate, endDate, branch_id) {
        try {
            const result = await pool.query(
                `WITH ranked_customers AS (
                    SELECT 
                        COALESCE(q.phone, '-') AS phone,
                        ARRAY_AGG(DISTINCT COALESCE(q.customer_name, 'ลูกค้าไม่ระบุชื่อ')) AS customer_names,
                        COUNT(q.id) AS total_orders,  
                        COALESCE(SUM(q.total_price), 0) AS total_spent  
                    FROM queue q
                    WHERE q.received_date BETWEEN $1 AND $2 
                    ${branch_id ? "AND q.branch_id = $3" : ""}
                    GROUP BY q.phone
                )
                SELECT 
                    RANK() OVER (ORDER BY total_spent DESC) AS rank,
                    phone, customer_names, total_orders, total_spent
                FROM ranked_customers
                LIMIT 10`, 
                branch_id ? [startDate, endDate, branch_id] : [startDate, endDate]
            );
            return result.rows.map(row => ({
                ...row,
                customer_names: row.customer_names.join(', ')
            }));
        } catch (error) {
            throw new Error(`🔴 Error fetching customer report: ${error.message}`);
        }
    }

    // ✅ 6. รายงานรายรับแยกตามวิธีชำระเงิน (เพิ่มใหม่ตามคำแนะนำ)
    static async getIncomeByMethodReport(startDate, endDate, branch_id) {
        try {
            const result = await pool.query(
                `SELECT 
                    payment_method, 
                    COUNT(id) as transaction_count,
                    SUM(total_amount) as total_revenue
                FROM payments p
                WHERE p.payment_status = 'ชำระเงินแล้ว'
                AND p.payment_date BETWEEN $1 AND $2
                ${branch_id ? "AND queue_id IN (SELECT id FROM queue WHERE branch_id = $3)" : ""}
                GROUP BY payment_method
                ORDER BY total_revenue DESC`,
                branch_id ? [startDate, endDate, branch_id] : [startDate, endDate]
            );
            return result.rows;
        } catch (error) {
            throw new Error(`🔴 Error fetching income by method: ${error.message}`);
        }
    }

    // ✅ 7. รายงานรองเท้าค้างส่ง (Aging Inventory)
    static async getAgingInventoryReport(startDate, endDate, branch_id) {
        try {
            const result = await pool.query(
                `SELECT q.id, q.customer_name, q.phone, q.delivery_date, q.total_pairs,
                (CURRENT_DATE - q.delivery_date) as days_late
                FROM queue q
                WHERE q.status = 'เตรียมส่ง' 
                AND q.delivery_date BETWEEN $1 AND $2
                ${branch_id ? "AND q.branch_id = $3" : ""}
                ORDER BY days_late DESC`,
                branch_id ? [startDate, endDate, branch_id] : [startDate, endDate]
            );
            return result.rows;
        } catch (error) {
            throw new Error(`🔴 Error fetching aging inventory: ${error.message}`);
        }
    }

    // --- Helper Functions สำหรับสรุปยอดรวม ---
    static async getAllIncomeReport(startDate, endDate, branch_id) {
        const result = await pool.query(
            `SELECT COALESCE(SUM(p.total_amount), 0) AS total_income 
             FROM payments p
             JOIN queue q ON p.queue_id = q.id  
             WHERE p.payment_status = 'ชำระเงินแล้ว'
             AND p.payment_date BETWEEN $1 AND $2
             ${branch_id ? "AND q.branch_id = $3" : ""}`, 
            branch_id ? [startDate, endDate, branch_id] : [startDate, endDate]
        );
        return { total_income: result.rows[0].total_income };
    }

    static async getAllPayoutsReport(startDate, endDate, branch_id) {
        const result = await pool.query(
            `SELECT COALESCE(SUM(amount), 0) AS total_payout
             FROM payouts
             WHERE payout_date BETWEEN $1 AND $2
             ${branch_id ? "AND branch_id = $3" : ""}`,
            branch_id ? [startDate, endDate, branch_id] : [startDate, endDate]
        );
        return { total_payout: result.rows[0].total_payout };
    }

    // ✅ 8. รายงานรายรับรายวัน (Daily Income)
    static async getDailyIncomeReport(startDate, endDate, branch_id) {
        try {
            const result = await pool.query(
                `SELECT
                    DATE(p.payment_date) AS day,
                    TO_CHAR(DATE(p.payment_date), 'DD Mon YYYY') AS day_label,
                    COALESCE(SUM(p.total_amount), 0) AS total_income,
                    COALESCE(SUM(p.discount), 0) AS total_discount,
                    COUNT(p.id) AS transaction_count
                FROM payments p
                JOIN queue q ON p.queue_id = q.id
                WHERE p.payment_status = 'ชำระเงินแล้ว'
                AND p.payment_date BETWEEN $1 AND $2
                ${branch_id ? "AND q.branch_id = $3" : ""}
                GROUP BY DATE(p.payment_date)
                ORDER BY DATE(p.payment_date)`,
                branch_id ? [startDate, endDate, branch_id] : [startDate, endDate]
            );
            return result.rows.map(r => ({
                day: r.day,
                day_label: r.day_label,
                total_income: parseFloat(r.total_income),
                total_discount: parseFloat(r.total_discount),
                transaction_count: parseInt(r.transaction_count),
            }));
        } catch (error) {
            throw new Error(`🔴 Error fetching daily income: ${error.message}`);
        }
    }

    // ✅ 9. รายงานสรุปรายเดือน (Monthly Summary)
    static async getMonthlySummaryReport(startDate, endDate, branch_id) {
        try {
            const result = await pool.query(
                `SELECT
                    TO_CHAR(DATE_TRUNC('month', p.payment_date), 'YYYY-MM') AS month,
                    TO_CHAR(DATE_TRUNC('month', p.payment_date), 'Mon YYYY') AS month_label,
                    COALESCE(SUM(p.total_amount), 0) AS total_income,
                    COALESCE(SUM(p.discount), 0) AS total_discount,
                    COALESCE(COUNT(p.id), 0) AS transaction_count
                FROM payments p
                JOIN queue q ON p.queue_id = q.id
                WHERE p.payment_status = 'ชำระเงินแล้ว'
                AND p.payment_date BETWEEN $1 AND $2
                ${branch_id ? "AND q.branch_id = $3" : ""}
                GROUP BY DATE_TRUNC('month', p.payment_date)
                ORDER BY DATE_TRUNC('month', p.payment_date)`,
                branch_id ? [startDate, endDate, branch_id] : [startDate, endDate]
            );

            // ดึงรายจ่ายรายเดือนแยก
            const payoutResult = await pool.query(
                `SELECT
                    TO_CHAR(DATE_TRUNC('month', payout_date), 'YYYY-MM') AS month,
                    COALESCE(SUM(amount), 0) AS total_payout
                FROM payouts
                WHERE payout_date BETWEEN $1 AND $2
                ${branch_id ? "AND branch_id = $3" : ""}
                GROUP BY DATE_TRUNC('month', payout_date)
                ORDER BY DATE_TRUNC('month', payout_date)`,
                branch_id ? [startDate, endDate, branch_id] : [startDate, endDate]
            );

            const payoutMap = {};
            payoutResult.rows.forEach(r => { payoutMap[r.month] = parseFloat(r.total_payout); });

            return result.rows.map(r => {
                const income = parseFloat(r.total_income);
                const payout = payoutMap[r.month] || 0;
                return {
                    month: r.month,
                    month_label: r.month_label,
                    total_income: income,
                    total_payout: payout,
                    net_profit: income - payout,
                    total_discount: parseFloat(r.total_discount),
                    transaction_count: parseInt(r.transaction_count),
                };
            });
        } catch (error) {
            throw new Error(`🔴 Error fetching monthly summary: ${error.message}`);
        }
    }
}

export default Report;