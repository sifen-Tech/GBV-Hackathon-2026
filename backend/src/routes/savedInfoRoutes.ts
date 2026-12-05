import { Router } from "express";
import {
  createSavedInformation,
  deleteSavedInformation,
  getSmartSuggestions,
  listSavedInformation,
  listSharedInformationHistory,
  shareSavedInformationWithAdvisor,
  updateSavedInformation,
} from "../controllers/savedInfoController";
import { userConversationAuth } from "../middleware/conversationAuthMiddleware";

const router = Router();

// Strictly authenticated survivor/user access only
router.use(userConversationAuth);

router.get("/", listSavedInformation);
router.post("/", createSavedInformation);
router.get("/suggestions", getSmartSuggestions);
router.get("/shared-history", listSharedInformationHistory);
router.post("/share", shareSavedInformationWithAdvisor);
router.patch("/:savedInfoId", updateSavedInformation);
router.delete("/:savedInfoId", deleteSavedInformation);

export default router;
