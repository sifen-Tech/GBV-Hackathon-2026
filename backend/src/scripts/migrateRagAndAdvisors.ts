import dotenv from "dotenv";
import dns from "node:dns";
import mongoose from "mongoose";
import connectDB from "../config/db";
import Advisor from "../models/Advisor";
import Conversation from "../models/Conversation";
import RagChunk from "../models/RagChunk";
import RagConversation from "../models/RagConversation";
import RagDocument from "../models/RagDocument";

dotenv.config();
dns.setServers(["8.8.8.8"]);

async function runMigration() {
  await connectDB();

  // 1. Ensure RAG collection indexes exist
  await Promise.all([
    RagDocument.syncIndexes(),
    RagChunk.syncIndexes(),
    RagConversation.syncIndexes(),
  ]);

  // 2. Deactivate any legacy "general" human advisor accounts (replaced by RAG)
  const legacyGeneralAdvisors = await Advisor.updateMany(
    { type: "general" as any },
    { $set: { active: false } },
  );

  // 3. Remove "general" from suggested_advisor_types in any historical conversations
  const cleanedSuggestions = await Conversation.updateMany(
    { suggested_advisor_types: "general" as any },
    { $pull: { suggested_advisor_types: "general" as any } },
  );

  console.log("SafePath RAG & Advisor Migration completed:", {
    legacyGeneralAdvisorsDeactivated: legacyGeneralAdvisors.modifiedCount,
    conversationsCleaned: cleanedSuggestions.modifiedCount,
    ragDocumentsCount: await RagDocument.countDocuments(),
    ragChunksCount: await RagChunk.countDocuments(),
  });

  await mongoose.disconnect();
}

runMigration().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
