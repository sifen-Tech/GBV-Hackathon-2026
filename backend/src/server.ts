import "dotenv/config";
import dns from "node:dns";
import http from "http";
import { Server } from "socket.io";

import app from "./app";
import connectDB from "./config/db";
import { isAllowedFrontendOrigin } from "./config/allowedOrigins";
import facilitiesRouter from "./routes/facilities";
import { registerSocketHandlers } from "./socketHandlers";
import { setIO } from "./socket/ioInstance";
import { assertEncryptionConfigured } from "./services/crypto/encryptionService";

dns.setServers(["8.8.8.8"]);

const PORT = process.env.PORT || 5000;

app.use("/api/facilities", facilitiesRouter);

const httpServer = http.createServer(app);

const io = new Server(httpServer, {
  cors: {
    origin: (origin, callback) => {
      if (!origin) {
        callback(null, true);
        return;
      }
      if (
        isAllowedFrontendOrigin(origin) ||
        (!process.env.FRONTEND_ORIGINS && process.env.NODE_ENV !== "production")
      ) {
        callback(null, true);
        return;
      }
      callback(new Error("Socket origin is not allowed."));
    },
    credentials: true,
    methods: ["GET", "POST", "PATCH", "DELETE"],
  },
});

setIO(io);
registerSocketHandlers(io);

const startServer = async () => {
  try {
    if (!process.env.JWT_SECRET?.trim()) {
      throw new Error("JWT_SECRET is not configured. Set JWT_SECRET in .env.");
    }
    assertEncryptionConfigured();

    await connectDB();

    httpServer.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
      console.log("Socket.IO server is ready");
    });
  } catch (error) {
    console.error("Failed to start server:", error);
    process.exit(1);
  }
};

startServer();
