const IS_DEV = process.env.NODE_ENV !== 'production';

/**
 * 🔓 สั่งเปิดล็อคช่องที่ระบุ
 * @param {number} slotNumber - หมายเลขช่อง 1-10
 * @param {string} esp32Ip - IP ของ ESP32 ดึงจาก DB
 * @param {number} esp32Port - Port ของ ESP32 (default 80)
 */
export const openLockerSlot = async (slotNumber, esp32Ip, esp32Port = 80) => {
  if (IS_DEV) {
    console.log(`🔓 [MOCK] เปิดช่อง ${slotNumber}`);
    return { status: 'mock_opened', slot: slotNumber };
  }

  const url = `http://${esp32Ip}:${esp32Port}/open`;
  console.log(`🌐 openLockerSlot → ${url} slot=${slotNumber}`);

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slot: slotNumber }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw new Error(`ESP32 ตอบกลับ ${res.status}`);
    return res.json();
  } catch (err) {
    console.error(`🔴 เปิดช่อง ${slotNumber} ล้มเหลว:`, err.message);
    throw err;
  }
};

/**
 * 🚪 ตรวจสอบว่าประตูช่องนั้นปิดแล้วหรือยัง
 * @param {number} slotNumber - หมายเลขช่อง 1-10
 * @param {string} esp32Ip - IP ของ ESP32 ดึงจาก DB
 * @param {number} esp32Port - Port ของ ESP32 (default 80)
 * @returns {boolean}
 */
export const checkSlotClosed = async (slotNumber, esp32Ip, esp32Port = 80) => {
  if (IS_DEV) {
    console.log(`🚪 [MOCK] ตรวจสอบช่อง ${slotNumber} — คืนค่า true`);
    return true;
  }

  const url = `http://${esp32Ip}:${esp32Port}/check-closed?slot=${slotNumber}`;
  console.log(`🌐 checkSlotClosed → ${url}`);

  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw new Error(`ESP32 ตอบกลับ ${res.status}`);
    const data = await res.json();
    return data.isClosed === true;
  } catch (err) {
    console.error(`🔴 ตรวจสอบช่อง ${slotNumber} ล้มเหลว:`, err.message);
    throw err;
  }
};

/**
 * 🏓 ตรวจสอบว่า ESP32 ออนไลน์อยู่ไหม
 * @param {string} esp32Ip - IP ของ ESP32 ดึงจาก DB
 * @param {number} esp32Port - Port ของ ESP32 (default 80)
 * @returns {boolean}
 */
export const pingESP32 = async (esp32Ip, esp32Port = 80) => {
  if (IS_DEV) {
    console.log('🏓 [MOCK] ESP32 ping — online');
    return true;
  }

  try {
    const res = await fetch(`http://${esp32Ip}:${esp32Port}/ping`, {
      signal: AbortSignal.timeout(3000),
    });
    return res.ok;
  } catch {
    return false;
  }
};