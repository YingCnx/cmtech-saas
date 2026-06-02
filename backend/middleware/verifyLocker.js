// middleware/verifyLocker.js
const ALLOWED_LOCKERS = {
  'BR02-L002': 'abc123XYZ',
};

export const verifyLocker = (req, res, next) => {
  const lockerId = req.headers['x-locker-id']?.trim();
  const lockerSecret = req.headers['x-locker-secret']?.trim();

  if (!lockerId || !lockerSecret) {
    return res.status(401).json({ error: 'ไม่พบข้อมูลตู้' });
  }

  const expectedSecret = ALLOWED_LOCKERS[lockerId];

  if (!expectedSecret) {
    return res.status(401).json({ error: 'locker id ไม่ถูกต้อง' });
  }

  if (lockerSecret !== expectedSecret) {
    return res.status(401).json({ error: 'secret ไม่ถูกต้อง' });
  }

  req.locker_id = lockerId;
  next();
};