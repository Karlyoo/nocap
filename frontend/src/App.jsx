import { useEffect, useRef, useState } from "react";
import io from "socket.io-client";
import { RoomEvent } from "livekit-client"; // ✨ 1. 將 RoomEvent 提到最上方

const API = "";

export default function App() {
  const [roomId, setRoomId] = useState("demo");
  const [isHost, setIsHost] = useState(false);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState("");
  const [socket, setSocket] = useState(null);
  const [hearts, setHearts] = useState([]);
  const [emojis, setEmojis] = useState([]); // 新增 emoji state
  const [err, setErr] = useState("");
  const [debugLogs, setDebugLogs] = useState([]);
  const [showEnableAudio, setShowEnableAudio] = useState(false);
  const [participantCount, setParticipantCount] = useState(0); // 1. 新增人數 state
  const [floatingMessages, setFloatingMessages] = useState([]); // 1. 新增 state
  const [roomConnected, setRoomConnected] = useState(false); // ✨ 1. 補上這個 state


  const videoRef = useRef(null);
  const audioRef = useRef(null);
  const lkRoomRef = useRef(null);
  const reconnectTimerRef = useRef(null);
  const userIdRef = useRef(""); // 1. 新增一個 ref 來儲存使用者 ID
  const displayNameRef = useRef(""); // 2. 新增顯示名稱 ref

  const addFloatingMessage = (msg) => {
    const id = crypto.randomUUID();
    // 讓新訊息從下方堆疊
    setFloatingMessages(prev => [...prev, { ...msg, id }]);
    // 5 秒後自動移除該訊息
    setTimeout(() => {
      setFloatingMessages(prev => prev.filter(m => m.id !== id));
    }, 5000);
  };

  const log = (message) => {
    const timestamp = new Date().toLocaleTimeString();
    setDebugLogs((prev) => [...prev, `[${new Date().toLocaleTimeString()}] ${message}`]);
  };

  useEffect(() => {
    log("Attempting to connect Socket.IO...");
    // 自動連線到當前網域 (ngrok 的 URL 或 localhost)
    const s = io();

    // --- 連線狀態監聽 ---
    s.on("connect", () => {
      log("✅ Socket.IO connected successfully!");
      setSocket(s); // 連線成功後，更新 state
    });

    s.on("disconnect", () => {
      log("❌ Socket.IO disconnected.");
      setSocket(null); // 斷線後，清除 state
    });

    s.on("connect_error", (error) => {
      log(`❌ Socket.IO connection error: ${error.message}`);
    });

    // --- 應用程式事件監聽 ---
    const onSys = (msg) => {
      const sysMsg = { user: "system", text: msg, ts: Date.now() };
      setMessages((prev) => [...prev, sysMsg]);
      addFloatingMessage(sysMsg);
    };
    const onChat = (msg) => {
      setMessages((prev) => [...prev, msg]);
      addFloatingMessage(msg);
    };
    const onHeartEvent = ({ left }) => spawnHeart(left);
    const onEmojiEvent = ({ type, left }) => spawnEmoji(type, left);

    s.on("sys", onSys);
    s.on("chat", onChat);
    s.on("heart", onHeartEvent);
    s.on("emoji", onEmojiEvent);

    // --- 清理函式 ---
    return () => {
      log("Cleaning up Socket.IO connection...");
      s.off("connect");
      s.off("disconnect");
      s.off("connect_error");
      s.off("sys", onSys);
      s.off("chat", onChat);
      s.off("heart", onHeartEvent);
      s.off("emoji", onEmojiEvent);
      s.disconnect();
      if (lkRoomRef.current) {
        lkRoomRef.current.disconnect();
      }
    };
  }, []); // 這個 effect 只在元件掛載時執行一次

useEffect(() => {
    const room = lkRoomRef.current;
    if (roomConnected && room) {
      const onParticipantChange = () => {
        // +1 是為了把自己也算進去
        setParticipantCount(room.remoteParticipants.size + 1);
      };

      // 首次連線成功時，立刻更新一次人數
      onParticipantChange();

      // 附加監聽器
      room.on(RoomEvent.ParticipantConnected, onParticipantChange);
      room.on(RoomEvent.ParticipantDisconnected, onParticipantChange);

      // ✨ 關鍵的清理函式！
      // 當 roomConnected 變為 false 或元件卸載時，此函式會被呼叫
      return () => {
        room.off(RoomEvent.ParticipantConnected, onParticipantChange);
        room.off(RoomEvent.ParticipantDisconnected, onParticipantChange);
      };
    }
  }, [roomConnected]); // 這個 effect 會在 roomConnected 狀態改變時執行








  const spawnHeart = (left) => {
    const id = (crypto && crypto.randomUUID) ? crypto.randomUUID() : String(Math.random()).slice(2);
    setHearts((prev) => [...prev, { id: Date.now() + Math.random(), left }]);
    setTimeout(() => setHearts((h) => h.filter((x) => x.id !== id)), 1600);
  };

  // type: "fire" | "person" | "laugh" | "heart"
  const spawnEmoji = (type = "fire", providedLeft) => {
    const id = (crypto && crypto.randomUUID) ? crypto.randomUUID() : String(Math.random()).slice(2);
    // 分散位置範圍設定，讓不同 emoji 出現在不同區域
    const ranges = {
      heart: [10, 90],
      fire: [5, 40],
      person: [30, 70],
      laugh: [60, 95],
    };
    const rng = ranges[type] || ranges.heart;
    const left = typeof providedLeft === "number"
      ? providedLeft
      : Math.random() * (rng[1] - rng[0]) + rng[0];
    setEmojis((e) => [...e, { id, left, type }]);
    setTimeout(() => setEmojis((e) => e.filter((x) => x.id !== id)), 1600);
  };

 const join = async () => {
    setErr("");
    try {
      let customName = "Viewer";
      if (!isHost) {
        const name = prompt("請輸入您的暱稱：", "觀眾");
        if (!name) return;
        customName = name;
      }
      displayNameRef.current = isHost ? "Host" : customName;

      if (!socket) throw new Error("Socket 尚未連線");
      if (lkRoomRef.current) {
        await lkRoomRef.current.disconnect();
        lkRoomRef.current = null;
      }
      
      if (videoRef.current) videoRef.current.srcObject = null;
      if (audioRef?.current) audioRef.current.srcObject = null;

      const currentUserId = isHost ? "host" : `viewer-${crypto.randomUUID()}`;
      userIdRef.current = currentUserId;

      socket.emit("joinRoom", { roomId, userId: currentUserId, displayName: displayNameRef.current });

      const res = await fetch(`${API}/rooms/${roomId}/join`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: currentUserId,
          displayName: displayNameRef.current,
          isHost,
        }),
      });
      const textRes = await res.text();
      let json;
      try {
        json = JSON.parse(textRes);
      } catch (e) {
        throw new Error("Join 失敗：伺服器回傳非 JSON，請檢查後端 (/rooms/:id/join)");
      }
      const { token, url } = json;
      const { Room, createLocalTracks } = await import("livekit-client");
      
      const room = new Room();
      lkRoomRef.current = room;

      // 在連線前後，更新連線狀態
      setRoomConnected(false);
      // 只有一次 connect！
      await room.connect(url, token);
      setRoomConnected(true); // 連線成功！

      room.on("disconnected", () => {
        setRoomConnected(false); // 斷線時更新狀態
        if (videoRef.current) videoRef.current.srcObject = null;
        if (audioRef?.current) audioRef.current.srcObject = null;
      });

      if (isHost) {
        let tracks = [];
        try {
          tracks = await createLocalTracks({ audio: true, video: true });
        } catch (e) {
          console.warn("video+audio 失敗，改為 audio-only：", e);
          tracks = await createLocalTracks({ audio: true, video: false });
          setErr("找不到攝影機或無權限，已以『僅音訊』開播。");
        }
        for (const t of tracks) await room.localParticipant.publishTrack(t);
        const vTrack = tracks.find((t) => t.kind === "video");
        if (vTrack && videoRef.current) {
          const ms = new MediaStream([vTrack.mediaStreamTrack]);
          videoRef.current.srcObject = ms;
        }
      } else {
        // Viewer 的邏輯不變，是正確的
        room.on(RoomEvent.TrackSubscribed, (track, publication, participant) => {
          if (participant.identity === 'host') {
            if (track.kind === 'video' && videoRef.current) {
              track.attach(videoRef.current);
            }
            if (track.kind === 'audio' && audioRef.current) {
              track.attach(audioRef.current);
              audioRef.current.muted = false;
              audioRef.current.play().catch((err) => {
                console.warn("audio play blocked:", err);
                setShowEnableAudio(true);
              });
            }
          }
        });

        room.on(RoomEvent.TrackUnsubscribed, (track, publication, participant) => {
          if (participant.identity === 'host') {
            if (track.kind === 'video' && videoRef.current) {
              track.detach(videoRef.current);
            }
            if (track.kind === 'audio' && audioRef.current) {
              track.detach(audioRef.current);
            }
          }
        });

        room.remoteParticipants.forEach((participant) => {
          if (participant.identity === 'host') {
            participant.trackPublications.forEach((publication) => {
              if (publication.track && publication.kind === 'video' && videoRef.current) {
                publication.track.attach(videoRef.current);
              }
              if (publication.track && publication.kind === 'audio' && audioRef.current) {
                publication.track.attach(audioRef.current);
                audioRef.current.muted = false;
                audioRef.current.play().catch(/* ... */);
              }
            });
          }
        });
      }
    } catch (e) {
      console.error(e);
      setErr("Join 失敗：" + (e?.message || e));
    }
  };

  const send = () => {
    if (!text.trim() || !socket) return;
    socket.emit("chat", { roomId, user: displayNameRef.current, text });
    setText("");
  };

  const onHeart = () => {
    log("❤️ Heart button clicked!");
    if (socket && socket.connected) {
      const left = Math.random() * 80 + 10;
      socket.emit("heart", { roomId, left });
      spawnHeart(left);
    } else {
      log(`❌ Socket not ready. Connected: ${socket?.connected}`);
    }
  };

  const sendEmoji = (type) => {
    log(`${type} emoji clicked`);
    if (socket && socket.connected) {
      const left = Math.random() * 80 + 10;
      socket.emit("emoji", { roomId, type, left });
      spawnEmoji(type, left);
    } else {
      log(`❌ Socket not ready. Connected: ${socket?.connected}`);
    }
  };

   return (
    <div style={{ position: "relative", padding: 16, minHeight: "100vh", boxSizing: "border-box" }}>
      <div className="watermark" aria-hidden="true">❤️</div>

      <div className="layout">
        <div className="left">
          <div className="video-header">
            <h3>Live X</h3>
            <div className="room-stats">
              <span className="live-badge">LIVE</span>
              <span>👤 {participantCount}</span>
            </div>
          </div>
          {err && <div className="err">{err}</div>}
          <div className="controls">
            <input value={roomId} onChange={(e) => setRoomId(e.target.value)} placeholder="roomId" />
            <label><input type="checkbox" checked={isHost} onChange={(e) => setIsHost(e.target.checked)} /> Host</label>
            <button onClick={join}>Join</button>
          </div>

          <div className="video-wrapper">
            <video ref={videoRef} autoPlay playsInline muted={isHost} className="video" />
            
            <div className="floating-messages-container">
              {floatingMessages.map((msg) => (
                <div key={msg.id} className={`floating-message ${msg.user === 'system' ? 'system-message' : ''}`}>
                  <b>{msg.user}:</b> {msg.text}
                </div>
              ))}
            </div>
          </div>

          <div className="actions">
            <input value={text} onChange={(e) => setText(e.target.value)} placeholder="message..." />
            <button onClick={send}>Send</button>
            <button onClick={onHeart}>❤️</button>
            <button onClick={() => sendEmoji("fire")}>🔥</button>
            <button onClick={() => sendEmoji("person")}>🧑🏿‍🦱</button>
            <button onClick={() => sendEmoji("laugh")}>😂</button>
          </div>

          {/* ✨ 1. 移除了下方的 message-list */}
        </div>

        {/* ✨ 2. 移除了整個右側的 aside 區塊 */}
      </div>

      <audio ref={audioRef} autoPlay playsInline controls style={{ display: showEnableAudio ? "block" : "none" }} />

      {/* hearts */}
      {hearts.map((h) => (
        <div key={h.id} className="heart" style={{ left: `${h.left}%` }}>❤️</div>
      ))}

      {/* emojis */}
      {emojis.map((e) => {
        const char = e.type === "fire" ? "🔥" : e.type === "person" ? "🧑🏿‍🦱" : "😂";
        return (
          <div key={e.id} className={`emoji emoji-${e.type}`} style={{ left: `${e.left}%` }}>
            {char}
          </div>
        );
      })}

      {showEnableAudio && (
        <div style={{ position: "fixed", right: 20, bottom: 20, zIndex: 999 }}>
          <button onClick={async () => {
            try {
              if (audioRef.current) {
                audioRef.current.muted = false;
                await audioRef.current.play();
                setShowEnableAudio(false);
              }
            } catch (e) {
              console.error("enable audio failed:", e);
              alert("無法啟用音訊，請確認瀏覽器允許播放音訊後再試。");
            }
          }}>
            點我開啟聲音 🔊
          </button>
        </div>
      )}

      <style>{`
        .layout { 
          display:flex; 
          flex-direction: column;
          align-items: center;
          gap:20px; 
          z-index:1; 
          position:relative; 
        }
        .left { 
          width: 100%;
          max-width: 420px; /* 手機寬度 */
          margin: 0 auto;
        }
        /* ✨ 3. 移除了 .right 的樣式 */
        .video { 
          width:100%; 
          height: 640px;
          background:#000; 
          border-radius:8px; 
          display:block; 
          object-fit: cover;
        }

        .video-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 8px;
        }
        .room-stats {
          display: flex;
          align-items: center;
          gap: 8px;
          background-color: rgba(0,0,0,0.1);
          padding: 4px 8px;
          border-radius: 12px;
        }
        .live-badge {
          background-color: #ff2d55;
          color: white;
          padding: 2px 6px;
          border-radius: 4px;
          font-size: 12px;
          font-weight: bold;
        }

        .video-wrapper {
          position: relative;
          width: 100%;
        }

        .floating-messages-container {
          position: absolute;
          bottom: 70px;
          left: 10px;
          right: 10px;
          display: flex;
          flex-direction: column;
          align-items: flex-start;
          gap: 8px;
          z-index: 10;
          pointer-events: none;
        }

        .floating-message {
          background: rgba(0, 0, 0, 0.5);
          color: white;
          padding: 6px 12px;
          border-radius: 16px;
          font-size: 14px;
          max-width: 80%;
          animation: floatAndFade 5s ease-out forwards;
        }
        
        .floating-message.system-message {
          background: rgba(100, 100, 100, 0.5);
          font-style: italic;
        }

        @keyframes floatAndFade {
          0% {
            opacity: 0;
            transform: translateY(20px);
          }
          10% {
            opacity: 1;
            transform: translateY(0);
          }
          80% {
            opacity: 1;
            transform: translateY(0);
          }
          100% {
            opacity: 0;
            transform: translateY(-20px);
          }
        }

        .controls { display:flex; gap:8px; align-items:center; margin-bottom:8px; }
        .actions { margin-top:8px; display:flex; gap:8px; align-items:center; flex-wrap:wrap; }
        /* ✨ 4. 移除了 .message-list, .chat-box, .debug-box 的樣式 */
        .err { color:#fff; background:#d33; padding:8px; margin-bottom:8px; border-radius:6px; }

        .watermark {
          position: absolute;
          inset: 0;
          display:flex;
          justify-content:center;
          align-items:center;
          font-size:220px;
          color: #ff2d55;
          opacity: 0.06;
          transform: rotate(-8deg);
          pointer-events: none;
          z-index:0;
          filter: blur(1px);
        }

        .heart {
          position: absolute;
          bottom: 90px;
          font-size: 26px;
          animation: floatUp 1.6s ease-out forwards;
          z-index: 3;
          pointer-events: none;
          transform: translateY(0);
          text-shadow: 0 2px 6px rgba(0,0,0,0.15);
        }

        .emoji {
          position: absolute;
          bottom: 100px;
          font-size: 30px;
          animation: floatUp 1.6s ease-out forwards;
          z-index: 3;
          pointer-events: none;
          text-shadow: 0 2px 6px rgba(0,0,0,0.12);
        }
        .emoji-fire { color: #ff6a00; font-size: 34px; bottom: 90px; }
        .emoji-person { font-size: 36px; bottom: 110px; transform-origin: center; }
        .emoji-laugh { color: #ffcc00; font-size: 34px; bottom: 95px; }

        @keyframes floatUp {
          0% { transform: translateY(0) scale(1); opacity: 1; }
          50% { transform: translateY(-110px) scale(1.05); opacity: 0.95; }
          100% { transform: translateY(-220px) scale(1.2); opacity: 0; }
        }

        .chat-box::-webkit-scrollbar, .message-list::-webkit-scrollbar, .debug-box::-webkit-scrollbar { height:8px; width:8px; }
        .chat-box::-webkit-scrollbar-thumb, .message-list::-webkit-scrollbar-thumb, .debug-box::-webkit-scrollbar-thumb { background:rgba(0,0,0,0.1); border-radius:4px; }
      `}</style>
    </div>
  );
}