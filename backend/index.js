import express from "express";
import http from "http";
import { Server } from "socket.io";
import cors from "cors";
import dotenv from "dotenv";
import { AccessToken, RoomServiceClient } from "livekit-server-sdk";
import path from "path";
import { fileURLToPath } from "url";
import fs from "fs";
import crypto from "crypto";





dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);


const app = express();
app.use(cors());
app.use(express.json());

const roomService = new RoomServiceClient(
  process.env.LIVEKIT_URL,
  process.env.LIVEKIT_API_KEY,
  process.env.LIVEKIT_API_SECRET
);


// 建立一個測試 API（之後會讓前端拿 token）
app.post("/rooms/:id/join", async (req, res) => {
  const { userId, displayName, isHost } = req.body;
  const roomName = req.params.id;
  
  let isAllowedToHost = isHost;
  let finalIdentity = userId;
  let finalName = displayName;

  if (isHost) {
    try {
      const participants = await roomService.listParticipants(roomName);
      // 檢查是否已有 identity 為 'host' 的參與者
      const hostExists = participants.some((p) => p.identity === "host");
      if (hostExists) {
        console.log(`[Auth] Room '${roomName}' already has a host. Downgrading user to viewer.`);
        isAllowedToHost= false; // 強制設為 Viewer
        // 被降級後，給予一個獨特的 viewer ID
        finalIdentity = `viewer-${crypto.randomUUID()}`;
        finalName = `Viewer`;
        // 向聊天室發送系統訊息
        io.to(roomName).emit("sys", "There is already a host in the room.");
      }
    } catch (e) {
      // 如果房間不存在 (listParticipants 會報錯)，這是正常情況，代表可以成為第一位 Host
      console.log(`[Auth] Room '${roomName}' is new or empty. Allowing host join.`);
    }
  }


  const at = new AccessToken(
    process.env.LIVEKIT_API_KEY,
    process.env.LIVEKIT_API_SECRET,
    {
      identity: finalIdentity,
      name: finalName || finalIdentity,
    }
  );

  at.addGrant({
    roomJoin: true,
    room: roomName,
    canPublish: isAllowedToHost,
    canSubscribe: true,
  });

  const token = await at.toJwt();
  res.json({ token, url: process.env.LIVEKIT_URL });
});

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

// Socket.IO 聊天 / 愛心
// ...existing code...
io.on("connection", (socket) => {
  console.log(`[Socket.IO] A user connected: ${socket.id}`);

  socket.on("joinRoom", ({ roomId, userId, displayName  }) => {
    console.log(`[Socket.IO] User ${userId} (${socket.id}) is joining room: ${roomId}`);
    socket.join(roomId);
    const nameToShow = displayName || (userId === 'host' ? 'Host' : 'Viewer');
    io.to(roomId).emit("sys", `${nameToShow} joined`);
  });

  socket.on("chat", ({ roomId, user, text }) => {
    console.log(`[Socket.IO] Chat in room ${roomId} from ${user?.name || user}: ${text}`);
    io.to(roomId).emit("chat", { user, text, ts: Date.now() });
  });

  // heart: accept left and broadcast to room
  socket.on("heart", ({ roomId, left }) => {
    console.log(`[Socket.IO] Received heart for room: ${roomId} left=${left}`);
    if (roomId) {
      io.to(roomId).emit("heart", { left });
      console.log(`[Socket.IO] Broadcasted heart to room: ${roomId}`);
    } else {
      console.error('[Socket.IO] Error: Received heart event without a roomId!');
    }
  });

  // emoji: new handler to broadcast emoji type and left position
  socket.on("emoji", ({ roomId, type, left }) => {
    if (roomId && type) {
      io.to(roomId).emit("emoji", { type, left });
      console.log(`[Socket.IO] Broadcasted emoji ${type} to room: ${roomId} left=${left}`);
    } else {
      console.error('[Socket.IO] Error: Received emoji event missing roomId or type', { roomId, type });
    }
  });

  socket.on("disconnect", () => {
    console.log(`[Socket.IO] User disconnected: ${socket.id}`);
  });
});
// ...existing code...

// serve frontend build
const distPath = path.join(__dirname, "..", "frontend", "dist");
console.log("DEBUG: distPath =", distPath, "exists =", fs.existsSync(distPath));
app.use(express.static(distPath));

// catch-all for SPA (use middleware instead of app.get with wildcard)
app.use((req, res, next) => {
  if (req.method !== "GET") return next();
  const indexFile = path.join(distPath, "index.html");
  if (fs.existsSync(indexFile)) {
    return res.sendFile(indexFile);
  }
  return res.status(404).send("index.html not found");
});

// use a default port if env not set
const PORT = process.env.PORT || 8080;
server.listen(PORT, () => {
  console.log(`✅ Server running on port ${PORT}`);
});