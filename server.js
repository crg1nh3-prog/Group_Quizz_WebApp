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
const questions = [
const questions = [
  {
  question: 'Which statement about AI is most accurate?',
  options: [
    'AI understands everything exactly like humans',
    'AI always makes unbiased decisions',
    'AI can recognize patterns but does not necessarily understand them like humans',
    'AI can only perform tasks it has seen before'
  ],
  answer: 2,
  explanation: 'AI can identify patterns, generate responses, and make predictions. However, this does not mean it understands information or reasons exactly like a human.'
},
  {
    question: 'What makes an AI agent different from a standard chatbot?',
    options: [
      'It generates longer responses',
      'It can plan and take actions toward a goal using tools',
      'It always works without human supervision',
      'It provides faster answers'
    ],
    answer: 1,
    explanation: 'AI agents can work toward goals by planning steps, using tools, taking actions, and checking results. Unlike a basic chatbot that mainly responds to questions, an AI agent can perform multi-step tasks.'
  },
  {
    question: 'Which sequence best describes how an AI agent works?',
    options: [
      'Search → Copy → Paste → Finish',
      'Goal → Plan → Act → Check',
      'Ask → Wait → Repeat → Stop',
      'Input → Store → Delete → Exit'
    ],
    answer: 1,
    explanation: 'An AI agent typically receives a goal, plans the necessary steps, performs actions using available tools, and checks the results. It may repeat these steps until the goal is achieved.'
  },
  {
    question: 'Which option correctly matches AI, Generative AI, and Non-AI examples?',
    options: [
      'AI: Netflix Recommendations | GenAI: Claude | Non-AI: Basic Calculator',
      'AI: Claude | GenAI: Netflix Recommendations | Non-AI: ChatGPT',
      'AI: Copilot | GenAI: Google Maps Navigation | Non-AI: Claude',
      'AI: ChatGPT | GenAI: Google Gemini | Non-AI: Netflix Recommendations'
    ],
    answer: 0,
    explanation: 'Netflix uses AI to recommend content based on user preferences. Claude is a Generative AI tool that creates content such as text. A basic calculator follows predefined mathematical rules without AI. Generative AI is also a subset of AI.'
  },
  {
  question: 'What is the key difference between Automation and AI?',
  options: [
    'Automation learns from data, while AI follows fixed rules',
    'Automation follows predefined rules, while AI can learn patterns and make predictions',
    'Automation requires human intervention, while AI works independently',
    'Automation is used for repetitive tasks, while AI cannot automate tasks'
  ],
  answer: 1,
  explanation: 'Traditional automation follows predefined rules to perform tasks, such as sending scheduled emails. AI can learn patterns from data, make predictions, and handle complex tasks. AI can also be combined with automation.'
},
  {
    question: 'An AI confidently provides a fake research citation. What is this called?',
    options: [
      'Overfitting',
      'Hallucination',
      'Fine-tuning',
      'Tokenization'
    ],
    answer: 1,
    explanation: 'AI hallucination occurs when an AI generates incorrect or fabricated information that appears convincing. This can include fake references, incorrect facts, or invented details.'
  },
 {
  question: 'Which of these tasks requires agentic AI capabilities?',
  options: [
    'Generating an image from a prompt',
    'Summarizing a document',
    'Planning and executing a multi-step workflow using tools',
    'Translating text into German'
  ],
  answer: 2,
  explanation: 'Agentic AI can plan, make decisions, and use tools to execute multi-step tasks toward a goal. The other examples can be handled by standard Generative AI without agentic capabilities.'
}
  {
    question: 'What is the relationship between AI, Machine Learning, and Deep Learning?',
    options: [
      'All three are independent technologies',
      'AI is a subset of Machine Learning',
      'Deep Learning is a subset of Machine Learning, which is a subset of AI',
      'Machine Learning and Deep Learning are identical'
    ],
    answer: 2,
    explanation: 'AI is the broad field of creating intelligent systems. Machine Learning is a subset of AI, and Deep Learning is a subset of Machine Learning that uses multi-layered neural networks.'
  },
  {
    question: 'What does LLM stand for?',
    options: [
      'Large Learning Machine',
      'Logical Language Model',
      'Large Language Model',
      'Language Learning Mechanism'
    ],
    answer: 2,
    explanation: 'LLM stands for Large Language Model. It is an AI model trained on large amounts of data to understand and generate human-like text.'
  },
  {
    question: 'How does a Large Language Model (LLM) generate text?',
    options: [
      'By retrieving complete sentences from a database',
      'By predicting the next token based on context',
      'By understanding information exactly like humans',
      'By searching the internet for every response'
    ],
    answer: 1,
    explanation: 'LLMs generate text by predicting the next token based on the context and patterns learned during training. Tokens can be words, parts of words, or other text units.'
  },
  {
    question: 'What is the primary role of training data in Machine Learning?',
    options: [
      'To help models learn patterns and relationships',
      'To guarantee 100% accurate predictions',
      'To eliminate the need for algorithms',
      'To store the final answers to every question'
    ],
    answer: 0,
    explanation: 'Training data helps Machine Learning models identify patterns and relationships. These learned patterns allow models to make predictions or decisions when presented with new data.'
  },
  {
    question: 'What is the main purpose of prompt engineering?',
    options: [
      'To train an AI model from scratch',
      'To design better instructions for useful AI responses',
      'To increase internet speed',
      'To eliminate the need for human verification'
    ],
    answer: 1,
    explanation: 'Prompt engineering involves creating clear and structured instructions to guide AI toward more relevant and useful responses. Providing context, constraints, and an expected output format can improve results.'
  }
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

