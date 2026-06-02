import Branch from '../models/Branch.js';
import Queue from "../models/Queue.js";
import Expense from "../models/expense.js";

import fs from 'fs';
import path from 'path';
import { createCanvas } from 'canvas';

import generatePayload from 'promptpay-qr';
import QRCode from 'qrcode';
import puppeteer from 'puppeteer';


// ✅ 1️⃣ เพิ่มคิวใหม่
export const createQueue = async (req, res) => {
  try {
      const {customer_id, customer_name, phone, location, total_pairs, received_date, delivery_date, branch_id, source,locker_id, slot_id } = req.body;


      if (!customer_id || !customer_name || !phone || !total_pairs|| !received_date || !delivery_date || !branch_id) {
          return res.status(400).json({ message: "❌ กรุณากรอกข้อมูลให้ครบถ้วน" });
      }

      const queue_id = await Queue.create({
          customer_id,
          customer_name,
          phone,
          location,
          total_pairs,
          total_price: 0, // ✅ ให้ default เป็น 0
          received_date,
          delivery_date,
          branch_id,
          source,
          locker_id,
          slot_id
      });

      res.status(201).json({ message: "✅ คิวถูกสร้างเรียบร้อย", queue_id });
  } catch (error) {
      console.error("🔴 Error adding to queue:", error.message);
      res.status(500).json({ message: error.message });
  }
};

// ✅ 2️⃣ ดึงคิวทั้งหมด
export const getAllQueues = async (req, res) => {
   console.log("✅ Session:", req.session); // 👈 สำคัญมาก
  try {
    const { branch_id } = req.query; // ✅ รับค่า branch_id จาก Query Params
    const user = req.session.user;

    //console.log("📌 Debug: User Data:", user);
    //console.log("📌 Debug: branch_id =", branch_id);

    let queues;
    if (user.isSuperAdmin) {
      queues = branch_id ? await Queue.getByBranch(branch_id) : await Queue.getAll();
    } else {
      queues = await Queue.getByBranch(user.branch_id);
    }

    ///console.log("✅ Queues Fetched:", queues);
    res.json(queues);
  } catch (error) {
    console.error("🔴 Error fetching queues:", error.message);
    res.status(500).json({ message: "❌ ไม่สามารถดึงข้อมูลคิวได้" });
  }
};


// ✅ 3️⃣ ดึงคิวตาม ID
export const getQueueById = async (req, res) => {
  try {
    const queue = await Queue.getById(req.params.id);
    if (!queue) return res.status(404).json({ message: "Queue not found" });
    res.json(queue);
  } catch (error) {
    console.error("🔴 Error fetching queue by ID:", error.message);
    res.status(500).json({ message: error.message });
  }
};

export const updateQueue = async (req, res) => {
  const { id } = req.params;
  const { location, total_pairs, received_date, delivery_date, source } = req.body;
    // ✅ เพิ่ม debug ชัด ๆ
  console.log("📥 id:", id);
  console.log("📥 body:", req.body);

  if (!location || !received_date || !delivery_date || total_pairs === undefined) {
    return res.status(400).json({ error: "ข้อมูลไม่ครบ" }); // 🔥 <-- มาจากตรงนี้แน่
  }

  try {
    const result = await Queue.updateQueue(id, location, total_pairs, received_date, delivery_date, source);

    
    // ✅ ดึงข้อมูลล่าสุดจาก DB (ต้องใช้สำหรับ sync)
    const updatedQueue = await Queue.getById(id);

    res.json(result);
  } catch (error) {
    console.error("🔴 Error updating queue:", error.message);
    res.status(500).json({ message: error.message });
  } 
};

// ✅ 4️⃣ อัปเดตสถานะคิว พร้อมช่องทางจัดส่ง
export const updateQueueStatus = async (req, res) => {
  const { status, total_price, deliveryMethod } = req.body; // ✅ รับเพิ่ม deliveryMethod
  const queueId = parseInt(req.params.id, 10);

  console.log("new status :", status);
  if (isNaN(queueId)) {
    return res.status(400).json({ message: "Invalid queue ID" });
  }

  try {
    const result = await Queue.updateStatus(queueId, status, total_price, deliveryMethod); // ✅ ส่งต่อ

    res.json(result);
  } catch (error) {
    console.error("🔴 Error updating queue status:", error.message);
    res.status(500).json({ message: error.message });
  }
};



// ✅ 5️⃣ ลบคิว
export const deleteQueue = async (req, res) => {
  try {
     const queue_id = req.params.id;

    //เปลี่ยนจากลบข้อมูลเป็นอัพเดทสถานะเป็น ยกเลิก
    //const result = await Queue.delete(req.params.id);
    const result = await Queue.cancel(queue_id);

    res.json(result);
  } catch (error) {
    console.error("🔴 Error deleting queue:", error.message);
    res.status(500).json({ message: error.message });
  }
};

const formatDate = (date) => {
  const d = new Date(date);
  const day = d.getDate().toString().padStart(2, '0'); // ✅ เติม 0 ถ้าจำนวนน้อยกว่า 10
  const month = (d.getMonth() + 1).toString().padStart(2, '0'); // ✅ เดือนเริ่มจาก 0 ต้อง +1
  const year = d.getFullYear();
  return `${day}/${month}/${year}`;
};


// ✅ Reuse browser
let browserInstance = null;
const getBrowser = async () => {
    if (!browserInstance) {
        browserInstance = await puppeteer.launch({
            args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu']
        });
    }
    return browserInstance;
};

export const generateInvoice = async (req, res) => {
    try {
        const queue_id = req.params.queue_id;
        const discount = parseFloat(req.body.discount) || 0;

        const queue = await Queue.getById(queue_id);
        const expenses = await Expense.getById(queue_id);
        const branch = await Branch.getById(queue.branch_id);

        if (!queue) {
            return res.status(404).json({ message: "ไม่พบคิวนี้ในระบบ" });
        }

        const totalPrice = parseFloat(queue.total_price) || 0;
        const totalAfterDiscount = Math.max(0, totalPrice - discount);

        // ✅ โหลดฟอนต์ local
        const fontRegular = fs.readFileSync(path.join('fonts', 'Sarabun-Regular.ttf')).toString('base64');
        const fontSemiBold = fs.readFileSync(path.join('fonts', 'Sarabun-SemiBold.ttf')).toString('base64');

        // ✅ Group รายการตามประเภทบริการ
        const serviceMap = {};
        queue.queue_items.forEach(item => {
            const key = item.service_type || item.service_name || 'บริการทั่วไป';
            if (!serviceMap[key]) {
                serviceMap[key] = { service_name: key, count: 0, total_price: 0 };
            }
            serviceMap[key].count += 1;
            serviceMap[key].total_price += parseFloat(item.price_per_pair) || 0;
        });
        const serviceSummary = Object.values(serviceMap);

        // ✅ สร้าง QR Code
        let qrDataUrl = '';
        let qrLabel = '';

        if (branch?.qr_type === 'image' && branch?.qr_image) {
            const imageBuffer = fs.readFileSync(path.join('uploads', branch.qr_image));
            qrDataUrl = `data:image/jpeg;base64,${imageBuffer.toString('base64')}`;
            qrLabel = 'สแกนชำระเงิน';

        } else if (branch?.qr_type === 'promptpay_account' && branch?.promptpay_account) {
            const payload = generatePayload(branch.promptpay_account, { amount: undefined });
            qrDataUrl = await QRCode.toDataURL(payload, { width: 160, margin: 1 });
            qrLabel = `บัญชีพร้อมเพย์: ${branch.promptpay_account}`;

        } else if (branch?.qr_type === 'promptpay_phone' && branch?.promptpay_phone) {
            const payload = generatePayload(branch.promptpay_phone, { amount: undefined });
            qrDataUrl = await QRCode.toDataURL(payload, { width: 160, margin: 1 });
            qrLabel = `เบอร์พร้อมเพย์: ${branch.promptpay_phone}`;
        }

        // ✅ สร้าง HTML
        const html = `
<!DOCTYPE html>
<html lang="th">
<head>
<meta charset="UTF-8">
<style>
  @font-face {
    font-family: 'Sarabun';
    src: url('data:font/truetype;base64,${fontRegular}') format('truetype');
    font-weight: 400;
  }
  @font-face {
    font-family: 'Sarabun';
    src: url('data:font/truetype;base64,${fontSemiBold}') format('truetype');
    font-weight: 600;
  }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    font-family: 'Sarabun', Arial, sans-serif;
    font-size: 13px;
    color: #111;
    background: #fff;
    width: 300px;
  }
  .receipt { width: 300px; padding: 16px 14px; }
  .header { text-align: center; border-bottom: 1px dashed #999; padding-bottom: 10px; margin-bottom: 10px; }
  .shop-name { font-size: 16px; font-weight: 600; letter-spacing: 0.3px; }
  .branch { font-size: 11px; color: #555; margin-top: 2px; }
  .doc-title { font-size: 13px; font-weight: 600; margin-top: 6px; letter-spacing: 1px; }
  .meta-table { width: 100%; font-size: 12px; margin-bottom: 8px; }
  .meta-table td { padding: 2px 0; }
  .meta-table .label { color: #555; width: 85px; }
  .meta-table .value { font-weight: 600; }
  .section-title {
    font-size: 11px; font-weight: 600; letter-spacing: 0.5px;
    color: #555; border-top: 1px dashed #999;
    padding-top: 8px; margin: 8px 0 6px;
  }
  .service-table { width: 100%; border-collapse: collapse; font-size: 12px; }
  .service-table th {
    background: #f5f5f5; font-weight: 600; padding: 4px 5px;
    border: 0.5px solid #ddd; text-align: center; font-size: 11px;
  }
  .service-table td { padding: 4px 5px; border: 0.5px solid #ddd; }
  .service-table td:nth-child(2) { text-align: center; }
  .service-table td:nth-child(3) { text-align: right; }
  .expense-row { display: flex; justify-content: space-between; font-size: 12px; padding: 2px 0; }
  .total-section { border-top: 1px solid #aaa; margin-top: 8px; padding-top: 8px; }
  .total-row { display: flex; justify-content: space-between; font-size: 14px; font-weight: 600; }
  .total-sub { display: flex; justify-content: space-between; font-size: 12px; color: #555; margin-bottom: 4px; }
  .total-discount { display: flex; justify-content: space-between; font-size: 12px; color: #e74c3c; margin-bottom: 4px; }
  .qr-section { border-top: 1px dashed #999; margin-top: 12px; padding-top: 10px; text-align: center; }
  .qr-label { font-size: 12px; font-weight: 600; margin-bottom: 6px; }
  .qr-section img { width: 140px; height: 140px; display: block; margin: 0 auto 4px; }
  .account-number { font-size: 11px; color: #555; }
  .pay-amount { font-size: 13px; font-weight: 600; margin-top: 2px; }
  .footer { border-top: 1px dashed #999; margin-top: 12px; padding-top: 8px; text-align: center; font-size: 11px; color: #555; }
  .footer .thank-you { font-size: 13px; font-weight: 600; color: #111; margin-top: 4px; }
</style>
</head>
<body>
<div class="receipt">

  <div class="header">
    <div class="shop-name">${branch?.name || 'ร้านซักเกิบแอนด์สปา'}</div>
    <div class="branch">${branch?.phone || ''}</div>
    <div class="doc-title">ใบแจ้งราคา</div>
  </div>

  <table class="meta-table">
    <tr><td class="label">เลขที่คิว</td><td class="value">#${queue.queue_code}</td></tr>
    <tr><td class="label">ลูกค้า</td><td class="value">คุณ${queue.customer_name}</td></tr>
    <tr><td class="label">เบอร์โทร</td><td class="value">${queue.phone}</td></tr>
    <tr><td class="label">วันที่</td><td>${formatDate(new Date())}</td></tr>
  </table>

  <div class="section-title">รายการบริการ</div>
  <table class="service-table">
    <thead>
      <tr>
        <th style="text-align:left">ประเภท</th>
        <th>จำนวน</th>
        <th style="text-align:right">ราคา</th>
      </tr>
    </thead>
    <tbody>
      ${serviceSummary.map(s => `
        <tr>
          <td>${s.service_name}</td>
          <td style="text-align:center">${s.count}</td>
          <td style="text-align:right">${s.total_price.toFixed(2)}</td>
        </tr>
      `).join('')}
    </tbody>
  </table>

  ${expenses.length > 0 ? `
  <div class="section-title">ค่าใช้จ่ายเพิ่มเติม</div>
  ${expenses.map(e => `
    <div class="expense-row">
      <span>${e.description}</span>
      <span>${parseFloat(e.amount).toFixed(2)} ฿</span>
    </div>
  `).join('')}
  ` : ''}

  <div class="total-section">
    ${discount > 0 ? `
    <div class="total-sub">
      <span>ราคาเต็ม</span>
      <span>${totalPrice.toFixed(2)} ฿</span>
    </div>
    <div class="total-discount">
      <span>ส่วนลด</span>
      <span>- ${discount.toFixed(2)} ฿</span>
    </div>
    ` : ''}
    <div class="total-row">
      <span>รวมทั้งหมด</span>
      <span>${totalAfterDiscount.toFixed(2)} ฿</span>
    </div>
  </div>

  ${qrDataUrl ? `
  <div class="qr-section">
    <div class="qr-label">ชำระเงินผ่านพร้อมเพย์</div>
    <img src="${qrDataUrl}" alt="QR PromptPay" />
    <div class="account-number">${qrLabel}</div>
    <div class="pay-amount">ยอดชำระ ${totalAfterDiscount.toFixed(2)} ฿</div>
  </div>
  ` : ''}

  <div class="footer">
    <div>กรุณาชำระเงินก่อนรับสินค้า</div>
    <div class="thank-you">ขอบคุณที่ใช้บริการ</div>
  </div>

</div>
</body>
</html>`;

        // ✅ แปลง HTML เป็นรูปภาพด้วย Puppeteer (reuse browser)
        const browser = await getBrowser();
        const page = await browser.newPage();
        await page.setContent(html, { waitUntil: 'domcontentloaded' });
        await page.setViewport({ width: 300, height: 1 });

        const bodyHeight = await page.evaluate(() => document.body.scrollHeight);
        await page.setViewport({ width: 300, height: bodyHeight });

        const imageBuffer = await page.screenshot({ type: 'png', fullPage: true });
        await page.close(); // ✅ ปิดแค่ page ไม่ปิด browser

        const base64Image = imageBuffer.toString('base64');
        res.json({ image_base64: `data:image/png;base64,${base64Image}` });

    } catch (error) {
        console.error("🔴 Error generating invoice:", error);
        res.status(500).json({ message: "เกิดข้อผิดพลาดในการสร้างใบแจ้งราคา" });
    }
};



export const generateCoverSheet = async (req, res) => {
  const fitText = (ctx, text, maxWidth, baseSize, fontFamily = '"Noto Sans Thai"') => {
    let size = baseSize;
    do {
      ctx.font = `700 ${size}px ${fontFamily}`;
      if (ctx.measureText(text).width <= maxWidth) break;
      size -= 1;
    } while (size > 8);
    return size;
  };

  const drawRoundedRect = (ctx, x, y, w, h, r = 8) => {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  };

  const formatThaiDate = (dInput) => {
    if (!dInput) return '-';
    const d = new Date(dInput);
    if (isNaN(d.getTime())) return '-';
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
  };

  const drawLabelValueBox = (ctx, { x, y, w, h, label, value, labelSize = 28, valueBase = 48, pad = 6 }) => {
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 1.2;
    drawRoundedRect(ctx, x, y, w, h, 6);
    ctx.stroke();

    ctx.fillStyle = '#000000';
    ctx.font = `600 ${labelSize}px "Noto Sans Thai"`;
    ctx.fillText(label, x + pad, y + labelSize + pad);

    const valueMaxWidth = w - pad * 2;
    const raw = String(value ?? '-');
    const fitted = fitText(ctx, raw, valueMaxWidth, valueBase);
    ctx.font = `700 ${fitted}px "Noto Sans Thai"`;

    let display = raw;
    if (ctx.measureText(display).width > valueMaxWidth) {
      while (ctx.measureText(display + '…').width > valueMaxWidth && display.length > 0) {
        display = display.slice(0, -1);
      }
      display += '…';
    }
    ctx.fillText(display, x + pad, y + h - pad);
  };

  try {
    const queue_id = req.params.queue_id;
    const queue = await Queue.getById(queue_id);

    if (!queue) {
      return res.status(404).json({ message: "ไม่พบคิวนี้ในระบบ" });
    }

    const customerName = queue.customer_name || '-';
    const phone = queue.phone || '-';
    const location = queue.location || '-';
    const totalPairs = (queue.total_pairs ?? '-') + '';
    const receivedDate = formatThaiDate(queue.received_date);
    const deliveryDate = formatThaiDate(queue.delivery_date);

    const canvas = createCanvas(900, 1000);
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = '#000000';
    ctx.font = '700 50px "Noto Sans Thai"';
    ctx.fillText('ร้านซักเกิบแอนด์สปา', 40, 70);

    ctx.font = '600 34px "Noto Sans Thai"';
    ctx.fillText('ใบปะหน้า', 40, 120);

    ctx.textAlign = 'right';
    ctx.font = '700 38px "Noto Sans Thai"';
    ctx.fillText(`คิว #${queue.queue_code}`, canvas.width - 40, 70);
    ctx.textAlign = 'left';

    const margin = 20; // ลด margin ให้ใช้พื้นที่กว้างขึ้น
    const colGap = 20;
    const rowGap = 20;
    const colW = (canvas.width - margin * 2 - colGap) / 2;
    const rowH = 140;

    let xL = margin;
    let xR = margin + colW + colGap;
    let y = 140;

    drawLabelValueBox(ctx, { x: xL, y, w: colW, h: rowH, label: 'ชื่อลูกค้า', value: customerName });
    drawLabelValueBox(ctx, { x: xR, y, w: colW, h: rowH, label: 'เบอร์โทร', value: phone });

    y += rowH + rowGap;
    drawLabelValueBox(ctx, { x: xL, y, w: colW, h: rowH, label: 'สถานที่', value: location });
    drawLabelValueBox(ctx, { x: xR, y, w: colW, h: rowH, label: 'จำนวน (คู่)', value: totalPairs });

    y += rowH + rowGap;
    drawLabelValueBox(ctx, { x: xL, y, w: colW, h: rowH, label: 'วันที่รับ', value: receivedDate });
    drawLabelValueBox(ctx, { x: xR, y, w: colW, h: rowH, label: 'กำหนดส่ง', value: deliveryDate });

    // แสดงเฉพาะถ้ามีรายการรองเท้า
    if (Array.isArray(queue.queue_items) && queue.queue_items.length > 0) {
      y += rowH + 30;
      ctx.beginPath();
      ctx.moveTo(margin, y);
      ctx.lineTo(canvas.width - margin, y);
      ctx.stroke();

      y += 36;
      ctx.font = '700 32px "Noto Sans Thai"';
      ctx.fillText('รายการรองเท้า', margin, y);

      y += 10;
      ctx.font = '500 28px "Noto Sans Thai"';
      let startY = y + 28;
      const lineHeight = 40;
      const maxWidth = canvas.width - margin * 2;

      queue.queue_items.forEach((item, index) => {
        let line = `${index + 1}. ${item.brand || ''} ${item.model || ''} ${item.color || ''}`.trim();
        if (ctx.measureText(line).width > maxWidth) {
          while (ctx.measureText(line + '…').width > maxWidth && line.length > 0) {
            line = line.slice(0, -1);
          }
          line += '…';
        }
        ctx.fillText(line, margin, startY);
        startY += lineHeight;
      });
    }

    const buffer = canvas.toBuffer('image/png');
    res.json({ image_base64: `data:image/png;base64,${buffer.toString('base64')}` });

  } catch (error) {
    console.error("🔴 Error generating cover sheet:", error);
    res.status(500).json({ message: "เกิดข้อผิดพลาดในการสร้างใบปะหน้า" });
  }
};
