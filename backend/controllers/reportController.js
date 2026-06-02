import Report from "../models/Report.js";

export const getReports = async (req, res) => {
    try {
        const { report_type, start_date, end_date, branch_id } = req.query;
        let reportData;

        switch (report_type) {
            case "income":
                // รายงานรายรับปกติ
                reportData = await Report.getIncomeReport(start_date, end_date, branch_id);
                break;
            case "income_method":
                // รายงานรายรับแยกตามวิธีชำระเงิน (เงินสด/โอน)
                reportData = await Report.getIncomeByMethodReport(start_date, end_date, branch_id);
                break;
            case "payout":
                // รายงานรายจ่าย
                reportData = await Report.getPayoutsReport(start_date, end_date, branch_id);
                break;
            case "profitloss":
                // รายงานสรุปกำไร-ขาดทุน
                reportData = await Report.getProfitLossReport(start_date, end_date, branch_id);
                break;
            case "aging_inventory":
                // รายงานรองเท้าค้างส่ง (Aging)
                reportData = await Report.getAgingInventoryReport(start_date, end_date, branch_id);
                break;
            case "topservices":
                // รายงานบริการยอดนิยม
                reportData = await Report.getTopServicesReport(start_date, end_date, branch_id);
                break;
            case "customer":
                // รายงานพฤติกรรมลูกค้า
                reportData = await Report.getCustomerReport(start_date, end_date, branch_id);
                break;
            case "daily_income":
                reportData = await Report.getDailyIncomeReport(start_date, end_date, branch_id);
                break;
            case "monthly_summary":
                reportData = await Report.getMonthlySummaryReport(start_date, end_date, branch_id);
                break;
            default:
                return res.status(400).json({ message: "Invalid report type" });
        }

        res.json(reportData);
    } catch (error) {
        console.error("🔴 Error fetching reports:", error);
        res.status(500).json({ message: "Error fetching reports" });
    }
};