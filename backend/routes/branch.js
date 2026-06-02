import express from "express";
import multer from "multer";
import crypto from "crypto";
import {
  getBranches,
  getAllBranchesPublic,
  getBranchById,
  createBranch,
  updateBranch,
  deleteBranch,
  updateBranchSettings,
  uploadQrImage,
} from "../controllers/branchController.js";
import authMiddleware, { verifySuperAdmin } from "../middleware/authMiddleware.js";

const router = express.Router();

const qrStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, "uploads/"),
  filename: (req, file, cb) => {
    const unique = Date.now() + "-" + crypto.randomBytes(4).toString("hex");
    const ext = file.originalname.split(".").pop();
    cb(null, `qr_${unique}.${ext}`);
  },
});
const uploadQr = multer({ storage: qrStorage, limits: { fileSize: 2 * 1024 * 1024 } });

router.get("/", authMiddleware, getBranches);
router.get("/public", getAllBranchesPublic);
router.get("/:id", authMiddleware, getBranchById);
router.post("/", authMiddleware, verifySuperAdmin, createBranch);
router.put("/:id", authMiddleware, verifySuperAdmin, updateBranch);
router.put("/:id/settings", authMiddleware, updateBranchSettings);
router.post("/:id/qr-image", authMiddleware, uploadQr.single("qr_image"), uploadQrImage);
router.delete("/:id", authMiddleware, verifySuperAdmin, deleteBranch);

export default router;
