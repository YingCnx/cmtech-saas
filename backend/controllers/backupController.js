import { exec } from "child_process";
import path from "path";
import fs from "fs";

export const handleDatabaseBackup = (req, res) => {
  const user = req.session?.user;
  if (!user || user.role !== "superadmin") {
    return res.status(403).json({ message: "เฉพาะ SuperAdmin เท่านั้น" });
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const filename = `backup-${timestamp}.sql`;
  const backupDir = path.resolve("backups");
  const filePath = path.join(backupDir, filename);

  if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true });

  const { DB_USER, DB_HOST, DB_NAME, DB_PASS, DB_PORT } = process.env;
  const port = DB_PORT || 5432;

  const env = { ...process.env, PGPASSWORD: DB_PASS };

  const cmd = `pg_dump -U ${DB_USER} -h ${DB_HOST} -p ${port} -d ${DB_NAME} -F p --no-owner --no-acl -f "${filePath}"`;

  exec(cmd, { env }, (error, stdout, stderr) => {
    if (error) {
      console.error("❌ Backup failed:", stderr);
      return res.status(500).json({ message: "Backup ล้มเหลว", detail: stderr });
    }

    res.download(filePath, filename, (err) => {
      fs.unlink(filePath, () => {});
      if (err) console.error("❌ Download error:", err);
    });
  });
};
