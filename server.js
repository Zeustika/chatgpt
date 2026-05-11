const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);

// ─────────────────────────────────────────
// Socket.IO Setup
// ─────────────────────────────────────────
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  },

  transports: ['polling', 'websocket'],

  path: '/live/socket.io',

  pingTimeout: 60000,
  pingInterval: 25000,
  cookie: false
});

// ─────────────────────────────────────────
// Express
// ─────────────────────────────────────────
app.set('trust proxy', 1);

// static files
app.use(express.static(__dirname));

// supaya file socket.io.js bisa diakses di /live/socket.io/socket.io.js
app.use(
  '/live/socket.io',
  express.static(
    path.join(__dirname, 'node_modules', 'socket.io', 'client-dist')
  )
);

// ─────────────────────────────────────────
// Routes
// ─────────────────────────────────────────
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'user.html'));
});

app.get('/user', (req, res) => {
  res.sendFile(path.join(__dirname, 'user.html'));
});

app.get('/admin', (req, res) => {
  res.sendFile(path.join(__dirname, 'admin.html'));
});

// favicon biar ga 404
app.get('/favicon.ico', (req, res) => {
  res.sendFile(path.join(__dirname, 'assets', 'logo.jpg'));
});

// ─────────────────────────────────────────
// In-Memory Storage
// ─────────────────────────────────────────
const rooms = {};

// ─────────────────────────────────────────
// Socket.io Logic
// ─────────────────────────────────────────
io.on('connection', (socket) => {

  console.log(`[CONNECTED] ${socket.id}`);

  // ─────────────────────
  // USER JOIN
  // ─────────────────────
  socket.on('user:join', ({ sessionId, username }) => {

    socket.sessionId = sessionId;
    socket.role = 'user';

    socket.join(sessionId);

    if (!rooms[sessionId]) {

      rooms[sessionId] = {
        username:
          username ||
          ('User #' + sessionId.slice(-6).toUpperCase()),

        messages: [],
        active: true,
        userSocketId: socket.id
      };

    } else {

      rooms[sessionId].active = true;
      rooms[sessionId].userSocketId = socket.id;
    }

    io.to('admin-room').emit('room:update', {
      sessionId,
      username: rooms[sessionId].username,
      messages: rooms[sessionId].messages,
      active: true
    });

    console.log(
      `[USER JOIN] ${rooms[sessionId].username} | ${sessionId}`
    );
  });

  // ─────────────────────
  // USER MESSAGE
  // ─────────────────────
  socket.on('user:message', ({ sessionId, text }) => {

    if (!rooms[sessionId]) return;

    const msg = {
      role: 'user',
      text,
      time: Date.now()
    };

    rooms[sessionId].messages.push(msg);

    io.to('admin-room').emit('room:message', {
      sessionId,
      message: msg
    });

    console.log(
      `[USER MSG] ${rooms[sessionId].username}: ${text}`
    );
  });

  // ─────────────────────
  // ADMIN JOIN
  // ─────────────────────
  socket.on('admin:join', () => {

    socket.role = 'admin';

    socket.join('admin-room');

    const roomList = Object.entries(rooms).map(
      ([sessionId, data]) => ({
        sessionId,
        username: data.username,
        messages: data.messages,
        active: data.active
      })
    );

    socket.emit('rooms:list', roomList);

    console.log(`[ADMIN JOIN] ${socket.id}`);
  });

  // ─────────────────────
  // ADMIN REPLY
  // ─────────────────────
  socket.on('admin:reply', ({ sessionId, text }) => {

    if (!rooms[sessionId]) return;

    const msg = {
      role: 'admin',
      text,
      time: Date.now()
    };

    rooms[sessionId].messages.push(msg);

    // kirim ke user
    io.to(sessionId).emit('admin:message', {
      text,
      time: msg.time
    });

    // update admin panel
    io.to('admin-room').emit('room:message', {
      sessionId,
      message: msg
    });

    console.log(
      `[ADMIN REPLY] → ${rooms[sessionId].username}: ${text}`
    );
  });

  // ─────────────────────
  // ADMIN TYPING
  // ─────────────────────
  socket.on('admin:typing', ({ sessionId }) => {
    io.to(sessionId).emit('admin:typing');
  });

  socket.on('admin:stop-typing', ({ sessionId }) => {
    io.to(sessionId).emit('admin:stop-typing');
  });

  // ─────────────────────
  // DISCONNECT
  // ─────────────────────
  socket.on('disconnect', () => {

    if (socket.role === 'user' && socket.sessionId) {

      const room = rooms[socket.sessionId];

      if (room) {

        room.active = false;
        room.userSocketId = null;

        io.to('admin-room').emit('room:offline', {
          sessionId: socket.sessionId
        });

        console.log(`[USER LEFT] ${room.username}`);
      }
    }

    if (socket.role === 'admin') {
      console.log(`[ADMIN LEFT] ${socket.id}`);
    }
  });
});

// ─────────────────────────────────────────
// Start Server
// ─────────────────────────────────────────
const PORT = process.env.PORT || 8080;

server.listen(PORT, '0.0.0.0', () => {

  console.log(`
🚀 Live Chat Server Running
PORT : ${PORT}
URL  : http://localhost:${PORT}
PATH : /live/socket.io
  `);
});