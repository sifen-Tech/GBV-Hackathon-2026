import multer from "multer";
import { MAX_PAYMENT_PROOF_BYTES } from "../services/payment/paymentProofStorageService";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_PAYMENT_PROOF_BYTES,
    files: 1,
  },
});

export const uploadPaymentProofSingle = upload.single("proof");
