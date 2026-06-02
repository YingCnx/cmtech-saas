import express from "express";
import { handleDatabaseBackup } from "../controllers/backupController.js";
import authMiddleware from "../middleware/authMiddleware.js";

const router = express.Router();

router.get("/", authMiddleware, handleDatabaseBackup);

export default router;
