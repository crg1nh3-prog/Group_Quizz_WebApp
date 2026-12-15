const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const QRCode = require('qrcode');

const app = express();
const server = http.createServer(app);

// Optimized Socket.io configuration for hosting on Render's free tier
const io = new Server(server, {
  cors: {
    origin: "*", // Fix: Wildcard origin for trouble-free CORS connections
    methods: ["GET", "POST"],
    credentials: true
  },
  transports: ['polling', 'websocket'], // Fix: Starts with polling to let the Render container wake up, then upgrades
  allowEIO3: true,
  pingTimeout: 60000, // Fix: Increased timeout to 60 seconds to allow Render's cold-start process
  pingInterval: 25000
});

const PORT = process.env.PORT || 3000;

app.use(express.static('public'));
app.get('/health', (_, res) => res.send('OK'));

const defaultQuestions = [
{
  question: 'Was ist der Hauptunterschied zwischen generativer KI und traditioneller KI?',
  options: [
    'Traditionelle KI verwendet maschinelles Lernen, generative KI nicht',
    'Traditionelle KI benötigt Daten, generative KI nicht',
    'Traditionelle KI trifft häufig Vorhersagen oder klassifiziert Daten, während generative KI neue Inhalte erstellt',
    'Traditionelle KI funktioniert nur offline'
  ],
  answer: 2,
  explanation: 'Traditionelle KI klassifiziert häufig Informationen oder trifft Vorhersagen. Generative KI kann neue Inhalte wie Texte, Bilder, Code und Audio erstellen.'
},
{
  question: 'Welche Aussage beschreibt das Verhältnis zwischen KI und maschinellem Lernen (ML) am besten?',
  options: [
    'KI und ML sind genau dasselbe',
    'KI ist ein Teilbereich von ML',
    'ML ist ein Teilbereich der KI',
    'KI und ML haben nichts miteinander zu tun'
  ],
  answer: 2,
  explanation: 'Maschinelles Lernen ist ein Teilbereich der künstlichen Intelligenz. KI ist das übergeordnete Gebiet, während ML ein Ansatz ist, der es Systemen ermöglicht, aus Daten zu lernen.'
},
{
  question: 'Welcher Prompt führt wahrscheinlich zum besten Ergebnis?',
  options: [
    'Schreibe eine E-Mail mit gutem Inhalt',
    'Hilf mir damit',
    'Erstelle eine professionelle E-Mail, um Führungskräfte zu einem KI-Workshop am nächsten Freitag um 10 Uhr einzuladen',
    'Generiere einen Text'
  ],
  answer: 2,
  explanation: 'Ein klarer Prompt beschreibt die Aufgabe, die Zielgruppe, den Ton und relevante Details. Das hilft der KI, eine nützlichere Antwort zu erstellen und Missverständnisse zu reduzieren.'
},
{
  question: 'Welche Aussage über KI ist RICHTIG?',
  options: [
    'KI liegt immer richtig',
    'KI kann halluzinieren und Informationen erzeugen, die korrekt klingen, aber falsch sind. Deshalb sollten Menschen ihre Ergebnisse überprüfen',
    'KI macht kritisches Denken überflüssig',
    'KI versteht Informationen genauso wie Menschen'
  ],
  answer: 1,
  explanation: 'Eine KI-Halluzination ist eine falsche oder unbelegte Information, die überzeugend klingen kann. Wichtige KI-generierte Informationen sollten überprüft werden.'
},
{
  question: 'Welche Maßnahme macht KI-Ergebnisse zuverlässiger?',
  options: [
    'Relevanten Kontext angeben und das Ergebnis überprüfen',
    'Weniger Wörter verwenden',
    'Keine Fragen stellen',
    'Alles in Großbuchstaben schreiben'
  ],
  answer: 0,
  explanation: 'Relevanter Kontext hilft der KI, die Aufgabe zu verstehen. Eine Überprüfung durch Menschen bleibt notwendig, da KI falsche oder unbelegte Informationen erzeugen kann.'
},
{
  question: 'Sie müssen eine Excel-Datei mit 50.000 Zeilen analysieren und Trends und Ausreißer direkt in der Arbeitsmappe erkennen. Welches KI-Tool ist dafür in Excel vorgesehen?',
  options: [
    'ChatGPT',
    'Gemini',
    'Copilot',
    'Perplexity'
  ],
  answer: 2,
  explanation: 'Copilot ist in Excel integriert und kann bei der Datenanalyse helfen, Trends erkennen und Erkenntnisse aus der Arbeitsmappe liefern. Eine Microsoft-365-Copilot-Lizenz bietet Zugriff auf Copilot in unterstützten Microsoft-365-Apps, abhängig von der Verfügbarkeit und den Einstellungen Ihrer Organisation.'
},
{
  question: 'Wofür steht die Abkürzung GPT?',
  options: [
    'Generative Pre-trained Transformer',
    'General Processing Technology',
    'Generative Predictive Technology',
    'General Pre-trained Transformer'
  ],
  answer: 0,
  explanation: 'GPT steht für Generative Pre-trained Transformer. Es handelt sich um eine Art von KI-Modell, das darauf trainiert wurde, Inhalte zu erzeugen.'
},
];

const rooms = new Map();

function cloneQuestions(qs) {
  return JSON.parse(JSON.stringify(qs));
}

function createRoomId() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let id = '';
  for (let i = 0; i < 6; i++) {
    id += chars[Math.floor(Math.random() * chars.length)]; // Fix: Removed escape character before asterisk
  }
  return id;
}

function sanitizeQuestions(questions) {
  if (!Array.isArray(questions)) return [];
  return questions
    .map(q => {
      const options = Array.isArray(q.options)
        ? q.options.map(x => String(x || '').trim()).filter(Boolean)
        : [];
      return {
        question: String(q.question || '').trim(),
        options,
        answer: Number(q.answer),
        explanation: String(q.explanation || '').trim()
      };
    })
    .filter(q => {
      return (
        q.question &&
        q.options.length >= 2 &&
        Number.isInteger(q.answer) &&
        q.answer >= 0 &&
        q.answer < q.options.length
      );
    });
}

function newRoom(hostSocketId) {
  let roomId = createRoomId();
  while (rooms.has(roomId)) {
    roomId = createRoomId();
  }
  rooms.set(roomId, {
    roomId,
    hostSocketId,
    questions: cloneQuestions(defaultQuestions),
    currentIndex: 0,
    started: false,
    revealed: false,
    quizEnded: false,
    participants: {},
    responses: {},
    scores: {},
    historicalResponses: []
  });
  return rooms.get(roomId);
}

function roomSummary(room) {
  const q = room.questions[room.currentIndex] || {
    question: 'No question available',
    options: [],
    answer: 0,
    explanation: ''
  };
  const counts = q.options.map((_, i) =>
    Object.values(room.responses).filter(v => v === i).length
  );
  const leaderboard = Object.entries(room.scores)
    .map(([playerId, score]) => ({
      playerId,
      name: room.participants[playerId]?.name || 'Unknown',
      score
    }))
    .sort((a, b) => b.score - a.score);
  const winner = room.quizEnded && leaderboard.length > 0 ? leaderboard[0] : null;
  return {
    roomId: room.roomId,
    currentIndex: room.currentIndex,
    totalQuestions: room.questions.length,
    questions: room.questions,
    started: room.started,
    revealed: room.revealed,
    quizEnded: room.quizEnded,
    scores: room.scores,
    leaderboard: room.quizEnded ? leaderboard : [],
    winner,
    question: q,
    responses: room.responses,
    counts,
    historicalResponses: room.historicalResponses,
    participants: Object.values(room.participants)
  };
}

async function qrForRoom(req, roomId) {
  const baseUrl = `${req.protocol}://${req.get('host')}`;
  const joinUrl = `${baseUrl}/?room=${roomId}&role=player`;
  const dataUrl = await QRCode.toDataURL(joinUrl, {
    margin: 1,
    width: 320
  });
  return { joinUrl, dataUrl };
}

app.get('/api/room/:roomId/qr', async (req, res) => {
  try {
    const room = rooms.get(String(req.params.roomId || '').toUpperCase());
    if (!room) {
      return res.status(404).json({ error: 'Room not found' });
    }
    const qr = await qrForRoom(req, room.roomId);
    res.json(qr);
  } catch (err) {
    res.status(500).json({ error: 'QR generation failed' });
  }
});

io.on('connection', socket => {
  socket.on('host:create', async (_, cb) => {
    const room = newRoom(socket.id);
    socket.join(room.roomId);
    cb?.({ ok: true, summary: roomSummary(room) });
    io.to(room.roomId).emit('room:update', roomSummary(room));
  });

  socket.on('host:loadQuestions', ({ roomId, questions }, cb) => {
    const room = rooms.get(String(roomId || '').toUpperCase());
    if (!room || room.hostSocketId !== socket.id) {
      return cb?.({ ok: false, error: 'Host room not found' });
    }
    const cleanQuestions = sanitizeQuestions(questions);
    if (!cleanQuestions.length) {
      return cb?.({
        ok: false,
        error: 'Please add at least one valid question.'
      });
    }
    room.questions = cleanQuestions;
    room.currentIndex = 0;
    room.started = false;
    room.revealed = false;
    room.quizEnded = false;
    room.responses = {};
    room.scores = {};
    room.historicalResponses = [];
    cb?.({ ok: true, summary: roomSummary(room) });
    io.to(room.roomId).emit('room:update', roomSummary(room));
  });

  socket.on('player:join', ({ roomId, name }, cb) => {
    const rId = String(roomId || '').toUpperCase();
    const room = rooms.get(rId);
    if (!room) {
      return cb?.({
        ok: false,
        error: 'Quiz room not found.'
      });
    }
    socket.join(room.roomId);
    let existingPlayerId = Object.keys(room.participants).find(
      id => room.participants[id].name.toLowerCase() === String(name).toLowerCase()
    );
    if (existingPlayerId) {
      if (room.scores[existingPlayerId] !== undefined) {
        room.scores[socket.id] = room.scores[existingPlayerId];
        delete room.scores[existingPlayerId];
      }
      if (room.responses[existingPlayerId] !== undefined) {
        room.responses[socket.id] = room.responses[existingPlayerId];
        delete room.responses[existingPlayerId];
      }
      room.historicalResponses.forEach(step => {
        if (step.responses[existingPlayerId] !== undefined) {
          step.responses[socket.id] = step.responses[existingPlayerId];
          delete step.responses[existingPlayerId];
        }
      });
      delete room.participants[existingPlayerId];
    }
    room.participants[socket.id] = {
      id: socket.id,
      name: String(name || 'Guest').slice(0, 30)
    };
    cb?.({
      ok: true,
      participantId: socket.id,
      summary: roomSummary(room)
    });
    io.to(room.roomId).emit('room:update', roomSummary(room));
  });

  socket.on('player:answer', ({ roomId, optionIndex }, cb) => {
    const room = rooms.get(String(roomId || '').toUpperCase());
    if (!room || !room.started || room.revealed || room.quizEnded) {
      return cb?.({ ok: false });
    }
    const q = room.questions[room.currentIndex];
    const selected = Number(optionIndex);
    if (!q || selected < 0 || selected >= q.options.length) {
      return cb?.({ ok: false });
    }
    room.responses[socket.id] = selected;
    cb?.({ ok: true });
    io.to(room.roomId).emit('room:update', roomSummary(room));
  });

  socket.on('host:start', ({ roomId }, cb) => {
    const room = rooms.get(String(roomId || '').toUpperCase());
    if (!room || room.hostSocketId !== socket.id) {
      return cb?.({ ok: false });
    }
    room.currentIndex = 0;
    room.started = true;
    room.revealed = false;
    room.quizEnded = false;
    room.responses = {};
    room.scores = {};
    room.historicalResponses = [];
    cb?.({ ok: true });
    io.to(room.roomId).emit('room:update', roomSummary(room));
  });

  socket.on('host:reveal', ({ roomId }, cb) => {
    const room = rooms.get(String(roomId || '').toUpperCase());
    if (!room || room.hostSocketId !== socket.id) {
      return cb?.({ ok: false });
    }
    room.revealed = true;
    cb?.({ ok: true });
    io.to(room.roomId).emit('room:update', roomSummary(room));
  });

  socket.on('host:next', ({ roomId }, cb) => {
    const room = rooms.get(String(roomId || '').toUpperCase());
    if (!room || room.hostSocketId !== socket.id) {
      return cb?.({ ok: false });
    }
    if (room.quizEnded) {
      return cb?.({ ok: false });
    }
    const q = room.questions[room.currentIndex];
    if (!q) {
      return cb?.({ ok: false });
    }
    room.historicalResponses.push({
      questionIndex: room.currentIndex,
      responses: { ...room.responses }
    });
    Object.entries(room.responses).forEach(([playerId, selectedAnswer]) => {
      if (selectedAnswer === q.answer) {
        room.scores[playerId] = (room.scores[playerId] || 0) + 1;
      }
    });
    const isLastQuestion = room.currentIndex === room.questions.length - 1;
    if (isLastQuestion) {
      room.quizEnded = true;
      room.started = false;
      room.revealed = false;
    } else {
      room.currentIndex += 1;
      room.started = true;
      room.revealed = false;
      room.responses = {};
    }
    cb?.({ ok: true });
    io.to(room.roomId).emit('room:update', roomSummary(room));
  });

  socket.on('player:retake', ({ roomId }, cb) => {
    const room = rooms.get(String(roomId || '').toUpperCase());
    if (!room) {
      return cb?.({ ok: false });
    }
    room.currentIndex = 0;
    room.started = true;
    room.quizEnded = false;
    room.revealed = false;
    room.responses = {};
    room.scores = {};
    room.historicalResponses = [];
    cb?.({ ok: true });
    io.to(room.roomId).emit('room:update', roomSummary(room));
  });

  socket.on('disconnect', () => {
    for (const room of rooms.values()) {
      if (room.participants[socket.id]) {
        delete room.responses[socket.id];
        io.to(room.roomId).emit('room:update', roomSummary(room));
      }
      if (room.hostSocketId === socket.id) {
        room.hostSocketId = null;
      }
    }
  });
});

server.listen(PORT, () => {
  console.log('Quiz app running on port ' + PORT);
});

