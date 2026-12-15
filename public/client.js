// Clean and secure Socket.io connection configured for Render's free tier
const socket = io({
  transports: ['polling', 'websocket'], // Starts with polling for instant connection while Render wakes up, then upgrades
  upgrade: true,
  reconnection: true,
  reconnectionDelay: 1000,
  reconnectionAttempts: 10
});

const $ = id => document.getElementById(id);
const qs = new URLSearchParams(location.search);

// Clean cache reset: If landing directly on the homepage, completely flush older stale sessions
if (!qs.has('room')) {
  sessionStorage.clear();
}

let roomId = (sessionStorage.getItem('quiz_roomId') || qs.get('room') || '').toUpperCase();
let role = sessionStorage.getItem('quiz_role') || qs.get('role') || '';
let savedName = sessionStorage.getItem('quiz_playerName') || '';
let selected = null;
let latest = null;
let hostQuestions = JSON.parse(
  localStorage.getItem('quizQuestions') || '[]'
);
let editingIndex = null;

// Immediately prevent showing home screen on page refresh if we are already a player or host
if (roomId && role === 'player') {
  if (savedName) {
    // We already have a name, go straight to player panel
    show('playerPanel');
  } else {
    // Go to player name input screen
    show('player-join-screen');
  }
} else if (roomId && role === 'host') {
  show('lobby-screen');
} else {
  show('home');
}

socket.on('connect', () => {
  console.log('Connected to server successfully!');
  const errEl = $('joinError');
  if (errEl) errEl.textContent = '';

  // Re-establish session states smoothly on connection/refresh
  if (roomId && role === 'player' && savedName) {
    joinPlayer(savedName);
  } else if (roomId && role === 'host') {
    socket.emit('host:loadQuestions', { roomId: roomId, questions: hostQuestions }, res => {
      if (res && res.ok) render(res.summary);
    });
  }
});

socket.on('connect_error', (err) => {
  console.error('Connection error:', err);
  const errEl = $('joinError');
  if (errEl) {
    errEl.textContent = '🔌 Connecting to server... (Please wait ~45s for Render to wake up)';
  }
});

function saveQuestionsLocally() {
  localStorage.setItem(
    'quizQuestions',
    JSON.stringify(hostQuestions)
  );
}

function show(id) {
  const screens = ['home', 'lobby-screen', 'player-join-screen', 'hostPanel', 'playerPanel'];
  screens.forEach(x => {
    const el = $(x);
    if (el) {
      el.classList.add('hidden');
      el.style.display = 'none';
    }
  });
  const target = $(id);
  if (target) {
    target.classList.remove('hidden');
    target.style.display = 'block';
  }
}

function esc(s) {
  return String(s || '').replace(/[&<>"']/g, m => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[m]));
}

function letter(i) {
  return String.fromCharCode(65 + i);
}

function setStatus(message, type = '') {
  const el = $('qmStatus');
  if (!el) return;
  el.textContent = message;
  el.className = 'small-status ' + type;
}

function cleanForm() {
  if ($('qmQuestion')) $('qmQuestion').value = '';
  if ($('qmOption0')) $('qmOption0').value = '';
  if ($('qmOption1')) $('qmOption1').value = '';
  if ($('qmOption2')) $('qmOption2').value = '';
  if ($('qmOption3')) $('qmOption3').value = '';
  if ($('qmAnswer')) $('qmAnswer').value = '0';
  if ($('qmExplanation')) $('qmExplanation').value = '';
  editingIndex = null;
  if ($('saveQuestion')) $('saveQuestion').textContent = 'Add Question';
  setStatus('');
}

function getFormQuestion() {
  const question = $('qmQuestion') ? $('qmQuestion').value.trim() : '';
  const options = [
    $('qmOption0') ? $('qmOption0').value.trim() : '',
    $('qmOption1') ? $('qmOption1').value.trim() : '',
    $('qmOption2') ? $('qmOption2').value.trim() : '',
    $('qmOption3') ? $('qmOption3').value.trim() : ''
  ].filter(Boolean);
  const answer = $('qmAnswer') ? Number($('qmAnswer').value) : 0;
  const explanation = $('qmExplanation') ? $('qmExplanation').value.trim() : '';

  if (!question) {
    setStatus('Please enter a question.', 'error-text');
    return null;
  }
  if (options.length < 2) {
    setStatus('Please enter at least two options.', 'error-text');
    return null;
  }
  if (answer < 0 || answer >= options.length) {
    setStatus('Correct answer must match an available option.', 'error-text');
    return null;
  }
  return {
    question: question,
    options: options,
    answer: answer,
    explanation: explanation
  };
}

function syncQuestionsToServer() {
  socket.emit(
    'host:loadQuestions',
    {
      roomId: roomId,
      questions: hostQuestions
    },
    res => {
      if (!res || !res.ok) {
        setStatus(
          res?.error || 'Unable to save questions.',
          'error-text'
        );
        return;
      }
      setStatus('Questions saved successfully.', 'success-text');
      hostQuestions = res.summary.questions || hostQuestions;
      saveQuestionsLocally();
      renderQuestionManager();
      render(res.summary);
    }
  );
}

// Host Button Click
const hostBtn = $('createRoomBtn') || $('createHost');
if (hostBtn) {
  hostBtn.onclick = () => {
    if (!socket.connected) {
      socket.connect();
      alert("🔌 Connecting to server... Please wait a few seconds and try clicking again! (Render takes ~45 seconds to spin up on first load)");
      return;
    }
    socket.emit('host:create', {}, async res => {
      if (!res || !res.ok) return;
      roomId = res.summary.roomId;
      role = 'host';
      sessionStorage.setItem('quiz_roomId', roomId);
      sessionStorage.setItem('quiz_role', role);
      history.replaceState(null, '', '/?room=' + roomId + '&role=host');
      show('lobby-screen');

      if ($('roomPill')) $('roomPill').textContent = 'Room ' + roomId;
      if ($('lobby-room-code')) $('lobby-room-code').textContent = roomId;
      const qr = await fetch('/api/room/' + roomId + '/qr').then(r => r.json());
      if ($('lobby-qr-img')) $('lobby-qr-img').src = qr.dataUrl;
      if ($('lobby-join-link')) {
        $('lobby-join-link').href = qr.joinUrl;
        $('lobby-join-link').textContent = qr.joinUrl;
      }
      if ($('host-controls')) $('host-controls').style.display = 'block';

      if (hostQuestions.length > 0) {
        syncQuestionsToServer();
      } else {
        hostQuestions = res.summary.questions || [];
        saveQuestionsLocally();
        render(res.summary);
        renderQuestionManager();
      }
    });
  };
}

const joinManualBtn = $('joinManual');
if (joinManualBtn) {
  joinManualBtn.onclick = () => {
    const manualInput = $('manualRoom');
    if (manualInput) {
      roomId = manualInput.value.trim().toUpperCase();
      if (roomId) {
        role = 'player';
        sessionStorage.setItem('quiz_roomId', roomId);
        sessionStorage.setItem('quiz_role', role);
        history.replaceState(null, '', '/?room=' + roomId + '&role=player');
        show('player-join-screen');
      }
    }
  };
}

const joinLobbyBtn = $('join-lobby-btn') || $('confirmJoin');
if (joinLobbyBtn) {
  joinLobbyBtn.onclick = () => {
    const nameInput = $('player-name-input') || $('playerName');
    if (nameInput) {
      const nameVal = nameInput.value.trim();
      if (nameVal) {
        joinPlayer(nameVal);
      }
    }
  };
}

function joinPlayer(nameToRegister) {
  const name = nameToRegister || 'Guest';
  if (!socket.connected) {
    socket.connect();
    alert("🔌 Connecting to server... Please wait.");
    return;
  }
  socket.emit(
    'player:join',
    {
      roomId: roomId,
      name: name
    },
    res => {
      if (!res || !res.ok) {
        const errEl = $('joinError');
        if (errEl) errEl.textContent = res?.error || 'Unable to join quiz.';
        return;
      }
      sessionStorage.setItem('quiz_roomId', roomId);
      sessionStorage.setItem('quiz_role', 'player');
      sessionStorage.setItem('quiz_playerName', name);
      show('playerPanel');
      if ($('roomPill')) $('roomPill').textContent = 'Room ' + roomId;
      render(res.summary);
    }
  );
}

if (roomId && role === 'player') {
  if (savedName) {
    joinPlayer(savedName);
  } else {
    show('player-join-screen');
  }
} else if (roomId && role === 'host') {
  show('lobby-screen');
  if ($('roomPill')) $('roomPill').textContent = 'Room ' + roomId;
  if ($('lobby-room-code')) $('lobby-room-code').textContent = roomId;
  if ($('host-controls')) $('host-controls').style.display = 'block';
  fetch('/api/room/' + roomId + '/qr').then(r => r.json()).then(qr => {
    if ($('lobby-qr-img')) $('lobby-qr-img').src = qr.dataUrl;
    if ($('lobby-join-link')) {
      $('lobby-join-link').href = qr.joinUrl;
      $('lobby-join-link').textContent = qr.joinUrl;
    }
  });
}

const startGameBtn = $('start-game-btn') || $('startQuiz');
if (startGameBtn) {
  startGameBtn.onclick = () => {
    socket.emit('host:start', { roomId: roomId });
  };
}

const startQuizBtn = $('startQuiz');
if (startQuizBtn) {
  startQuizBtn.onclick = () => {
    socket.emit('host:start', { roomId: roomId });
  };
}

const revealAnswerBtn = $('revealAnswer');
if (revealAnswerBtn) {
  revealAnswerBtn.onclick = () => {
    if (latest?.quizEnded) {
      showAllCorrectAnswers();
      return;
    }
    socket.emit('host:reveal', { roomId: roomId });
  };
}

function showAllCorrectAnswers() {
  const questions = latest?.questions?.length > 0 ? latest.questions : hostQuestions;
  if (!questions || questions.length === 0) {
    if ($('hostOptions')) {
      $('hostOptions').innerHTML = '<div class="explanation">No questions available.</div>';
    }
    return;
  }
  const allAnswersHtml = questions
    .map((question, index) => {
      const answerIndex = Number(question.answer);
      return '<div style="border:1px solid #ddd; padding:12px; margin-bottom:12px; border-radius:8px; background:#f8fff8;">' +
        '<b>Q' + (index + 1) + ':</b> ' + esc(question.question) + '<br><br>' +
        '✅ <b>Correct Answer:</b> ' + letter(answerIndex) + '. ' + esc(question.options[answerIndex]) + '<br><br>' +
        '💡 ' + esc(question.explanation || 'No explanation available') +
        '</div>';
    })
    .join('');
  if ($('hostQuestion')) $('hostQuestion').textContent = '✅ Complete Answer Key';
  if ($('hostOptions')) {
    $('hostOptions').innerHTML = '<div><h3>All Correct Answers</h3>' + allAnswersHtml + '</div>';
  }
  if ($('bars')) $('bars').innerHTML = '';
  if ($('hostExplanation')) {
    $('hostExplanation').classList.add('hidden');
    $('hostExplanation').innerHTML = '';
  }
}

const nextQuestionBtn = $('nextQuestion');
if (nextQuestionBtn) {
  nextQuestionBtn.onclick = () => {
    socket.emit('host:next', { roomId: roomId });
  };
}

const clearFormBtn = $('clearForm');
if (clearFormBtn) {
  clearFormBtn.onclick = cleanForm;
}

const saveQuestionBtn = $('saveQuestion');
if (saveQuestionBtn) {
  saveQuestionBtn.onclick = () => {
    const q = getFormQuestion();
    if (!q) return;
    if (editingIndex === null) {
      hostQuestions.push(q);
    } else {
      hostQuestions[editingIndex] = q;
    }
    saveQuestionsLocally();
    cleanForm();
    syncQuestionsToServer();
  };
}

socket.on('room:update', summary => {
  latest = summary;
  if (role === 'host') {
    hostQuestions = summary.questions || hostQuestions;
    saveQuestionsLocally();
    renderQuestionManager();
  }
  render(summary);
});

function render(summary) {
  if (!summary) return;
  const q = summary.question;
  selected = summary.responses?.[socket.id] !== undefined ? summary.responses[socket.id] : null;
  if (role === 'host') {
    if (summary.started && !summary.quizEnded) {
      show('hostPanel');
    }
    renderHost(summary, q);
  } else {
    if (summary.started) {
      show('playerPanel');
    }
    renderPlayer(summary, q);
  }
}

function renderHost(summary, q) {
  if (!summary.started && !summary.quizEnded) {
    const lobbyPlayerCount = $('lobby-player-count');
    if (lobbyPlayerCount) lobbyPlayerCount.textContent = summary.participants.length;
    const lobbyPlayersList = $('lobby-players-list');
    if (lobbyPlayersList) {
      lobbyPlayersList.innerHTML = summary.participants
        .map(p => '<span class="player-badge">' + esc(p.name) + '</span>')
        .join('') || '<p class="muted">Waiting for participants... </p>';
    }
    return;
  }
  if (summary.quizEnded) {
    const progress = $('progress');
    if (progress) progress.textContent = summary.totalQuestions + '/' + summary.totalQuestions;
    const hostQuestion = $('hostQuestion');
    if (hostQuestion) hostQuestion.textContent = '🎉 Quiz Completed!';
    const hostOptions = $('hostOptions');
    if (hostOptions) {
      hostOptions.innerHTML = '<div class="explanation"><b>The quiz is completed.</b><br><br>Scores are shown below. Click Show Answer to display correct answers.</div>';
    }
    const bars = $('bars');
    if (bars) bars.innerHTML = '';
    const hostExplanation = $('hostExplanation');
    if (hostExplanation) {
      hostExplanation.classList.add('hidden');
      hostExplanation.innerHTML = '';
    }
    const leaderboard = summary.leaderboard || [];
    const participants = $('participants');
    if (participants) {
      participants.innerHTML = '<h3>🏆 Final Leaderboard</h3>' + (
        leaderboard.length > 0
          ? leaderboard
              .map((player, index) => {
                const medal = index === 0 ? '🥇' : index === 1 ? '🥈' : index === 2 ? '🥉' : '🏅';
                return '<div style="display:flex; justify-content:space-between; align-items:center; padding:10px; margin:5px 0; border:1px solid #ddd; border-radius:8px;">' +
                  '<span>' + medal + ' ' + esc(player.name) + '</span>' +
                  '<b>' + player.score + '/' + summary.totalQuestions + '</b>' +
                  '</div>';
              })
              .join('')
          : '<p class="muted">No scores available.</p>'
      );
    }
    return;
  }
  const progress = $('progress');
  if (progress) progress.textContent = (summary.currentIndex + 1) + '/' + summary.totalQuestions;
  const hostQuestion = $('hostQuestion');
  if (hostQuestion) hostQuestion.textContent = q.question;
  const participantCount = $('participantCount');
  if (participantCount) participantCount.textContent = '(' + summary.participants.length + ')';

  const sidebarParticipantsList = $('sidebar-participants-list');
  if (sidebarParticipantsList) {
    sidebarParticipantsList.innerHTML = summary.participants
      .map(p => '<span class="sidebar-name">' + esc(p.name) + '</span>')
      .join('') || '<p class="muted" style="font-size:12px;">No one joined yet</p>';
  }
  const hostOptions = $('hostOptions');
  if (hostOptions) {
    hostOptions.innerHTML = q.options
      .map((o, i) => {
        const correctClass = summary.revealed && i === q.answer ? 'correct' : '';
        return '<div class="option ' + correctClass + '">' +
          '<span class="option-letter">' + letter(i) + '</span>' +
          '<span>' + esc(o) + '</span>' +
          '</div>';
      })
      .join('');
  }
  const total = Math.max(1, Object.keys(summary.responses).length);
  const bars = $('bars');
  if (bars) {
    bars.innerHTML = q.options
      .map((o, i) => {
        const count = summary.counts[i] || 0;
        const pct = Math.round((count / total) * 100);
        return '<div class="barRow">' +
          '<div class="barLabel">' +
          '<span>' + letter(i) + '. ' + esc(o) + '</span>' +
          '<b>' + count + ' (' + pct + '%)</b>' +
          '</div>' +
          '<div class="bar">' +
          '<div class="barFill" style="width:' + pct + '%"></div>' +
          '</div>' +
          '</div>';
      })
      .join('');
  }
  const participants = $('participants');
  if (participants) {
    participants.innerHTML = summary.participants
      .map(p => {
        const answered = summary.responses[p.id] !== undefined ? ' ✓' : '';
        return '<span class="chip">' + esc(p.name) + answered + '</span>';
      })
      .join('') || '<p class="muted">No participants yet.</p>';
  }
  const hostExplanation = $('hostExplanation');
  if (hostExplanation) {
    hostExplanation.classList.toggle('hidden', !summary.revealed);
    hostExplanation.innerHTML = summary.revealed
      ? '<b>Correct answer: ' + letter(q.answer) + '. ' + esc(q.options[q.answer]) + '</b><br />' + esc(q.explanation || 'No explanation added.')
      : '';
  }
}

function renderPlayer(summary, q) {
  if (summary.quizEnded) {
    const score = summary.scores?.[socket.id] || 0;
    const winner = summary.winner;
    const leaderboardHtml = summary.leaderboard
      .map((player, index) => {
        const medal = index === 0 ? '🥇' : index === 1 ? '🥈' : index === 2 ? '🥉' : '🏅';
        return '<div style="display:flex; justify-content:space-between; padding:8px; border-bottom:1px solid #ddd;">' +
          '<span>' + medal + ' ' + esc(player.name) + '</span>' +
          '<b>' + player.score + '</b>' +
          '</div>';
      })
      .join('');
    const questions = summary.questions || [];
    const history = summary.historicalResponses || [];
    const detailedReviewCardsHtml = questions
      .map((questionObj, index) => {
        const questionHistory = history.find(item => item.questionIndex === index);
        const playerResponseIndex = questionHistory ? questionHistory.responses[socket.id] : undefined;
        const isCorrect = playerResponseIndex === questionObj.answer;
        let playerFeedbackHtml = "";
        let cardBackground = "#f8fff8";
        let cardBorder = "2px solid #34a853";

        if (playerResponseIndex === undefined) {
          playerFeedbackHtml = '<p style="color: #7f8c8d; font-weight: bold; margin: 8px 0 0 0;">⚠️ You didn\'t submit an answer.</p>';
          cardBackground = "#fdfefe";
          cardBorder = "1px solid #bdc3c7";
        } else if (isCorrect) {
          playerFeedbackHtml = '<p style="color: #137333; font-weight: bold; margin: 8px 0 0 0;">🎯 Correct! You selected: <span style="background: #e6f4ea; padding: 2px 8px; border-radius: 4px;">' + letter(playerResponseIndex) + '. ' + esc(questionObj.options[playerResponseIndex]) + '</span></p>';
        } else {
          playerFeedbackHtml = '<p style="color: #c5221f; font-weight: bold; margin: 8px 0 0 0;">❌ Incorrect! You selected: <span style="background: #fce8e6; padding: 2px 8px; border-radius: 4px;">' + letter(playerResponseIndex) + '. ' + esc(questionObj.options[playerResponseIndex]) + '</span></p>';
          cardBackground = "#fffbfb";
          cardBorder = "2px solid #ea4335";
        }

        const optionsBreakdown = questionObj.options.map((opt, optIndex) => {
          const isThisOptionCorrect = optIndex === questionObj.answer;
          const isThisOptionSelected = optIndex === playerResponseIndex;
          let optStyle = "padding: 8px 12px; margin: 6px 0; border-radius: 6px; border: 1px solid #eee; text-align: left;";
          if (isThisOptionCorrect) {
            optStyle += " background-color: #e6f4ea; border-color: #34a853; font-weight: bold; color: #137333;";
          } else if (isThisOptionSelected && !isCorrect) {
            optStyle += " background-color: #fce8e6; border-color: #ea4335; text-decoration: line-through; color: #c5221f;";
          }
          return '<div style="' + optStyle + '">' + letter(optIndex) + '. ' + esc(opt) + '</div>';
        }).join('');

        return '<div style="border: ' + cardBorder + '; padding: 16px; margin-bottom: 16px; border-radius: 12px; background: ' + cardBackground + '; text-align: left; box-shadow: 0 2px 8px rgba(0,0,0,0.02);">' +
          '<h4 style="margin: 0 0 10px 0; color: #333; text-align: left;"><b>Q' + (index + 1) + ':</b> ' + esc(questionObj.question) + '</h4>' +
          '<div style="margin-bottom: 12px;">' + optionsBreakdown + '</div>' +
          playerFeedbackHtml +
          '<div style="margin-top: 12px; padding-top: 10px; border-top: 1px dashed #ddd; font-size: 0.95rem; color: #555;">' +
          '<strong>💡 Explanation:</strong> ' + esc(questionObj.explanation || 'No explanation available.') +
          '</div>' +
          '</div>';
      })
      .join('');

    const playerRoom = $('playerRoom');
    if (playerRoom) playerRoom.textContent = 'Room ' + summary.roomId;
    const playerQuestion = $('playerQuestion');
    if (playerQuestion) playerQuestion.innerHTML = '🎉 Quiz Completed!';
    const playerOptions = $('playerOptions');
    if (playerOptions) {
      playerOptions.innerHTML = '<div style="text-align:center; padding:20px;">' +
        '<h2>🏆 Winner</h2>' +
        '<h1 style="color:gold; margin: 5px 0 15px 0;">' + (winner ? esc(winner.name) : 'No Winner') + '</h1>' +
        '<h2>' + (winner ? winner.score : 0) + '/' + summary.totalQuestions + '</h2>' +
        '<hr style="margin:20px 0; border: 0; border-top: 1px solid #eee;">' +
        '<h2>Your Score</h2>' +
        '<h1 style="font-size:64px; color:#0078d4; margin:15px 0;">' + score + '/' + summary.totalQuestions + '</h1>' +
        '<h2>📊 Final Leaderboard</h2>' +
        '<div style="text-align:left; max-width:500px; margin: 15px auto; background: #fafafa; padding: 15px; border-radius: 12px; border: 1px solid #eee;">' +
        leaderboardHtml +
        '</div>' +
        '<br>' +
        '<button id="showAnswersBtn" class="btn-primary" style="margin-bottom: 10px;">📖 Review Answers</button>' +
        '<button id="retakeQuizBtn" class="secondary">Retake Quiz</button>' +
        '<div id="detailed-reviews-container" style="margin-top: 30px; display: none;">' +
        '<h2 style="margin-bottom: 20px; text-align: left;">✅ Detailed Answer Review</h2>' +
        '<div style="max-height: 600px; overflow-y: auto; padding-right: 5px;">' + detailedReviewCardsHtml + '</div>' +
        '</div>' +
        '</div>';
    }
    const playerExplanation = $('playerExplanation');
    if (playerExplanation) {
      playerExplanation.classList.add('hidden');
      playerExplanation.innerHTML = '';
    }

    const retakeBtn = document.getElementById('retakeQuizBtn');
    if (retakeBtn) {
      retakeBtn.addEventListener('click', () => {
        selected = null;
        socket.emit('player:retake', { roomId: roomId });
      });
    }

    const showAnsBtn = document.getElementById('showAnswersBtn');
    if (showAnsBtn) {
      showAnsBtn.addEventListener('click', () => {
        const reviewBox = document.getElementById('detailed-reviews-container');
        if (reviewBox) {
          if (reviewBox.style.display === 'none') {
            reviewBox.style.display = 'block';
            reviewBox.scrollIntoView({ behavior: 'smooth' });
          } else {
            reviewBox.style.display = 'none';
          }
        }
      });
    }
    return;
  }

  const playerRoom = $('playerRoom');
  if (playerRoom) playerRoom.textContent = 'Room ' + summary.roomId + ' • Question ' + (summary.currentIndex + 1) + '/' + summary.totalQuestions;
  const playerQuestion = $('playerQuestion');
  if (playerQuestion) playerQuestion.textContent = summary.started ? q.question : 'Waiting for host to start...';

  if (!summary.started) {
    const playerOptions = $('playerOptions');
    if (playerOptions) {
      playerOptions.innerHTML = '<div style="text-align:center; padding: 40px 10px;">' +
        '<h3>Status: In Lobby ☕</h3>' +
        '<p>You have successfully connected! Wait for the host to click Start.</p>' +
        '</div>';
    }
    const playerExplanation = $('playerExplanation');
    if (playerExplanation) playerExplanation.classList.add('hidden');
    return;
  }

  const playerOptions = $('playerOptions');
  if (playerOptions) {
    playerOptions.innerHTML = q.options
      .map((o, i) => {
        const isSelected = selected === i;
        const isCorrectOption = i === q.answer;
        let optionStateClass = "";

        if (isSelected) {
          optionStateClass = "selected";
        }
        if (summary.revealed) {
          if (isCorrectOption) {
            optionStateClass = "correct";
          } else if (isSelected) {
            optionStateClass = "incorrect";
          }
        }
        return '<button class="playerOption ' + optionStateClass + '" data-i="' + i + '" ' + (summary.revealed ? 'disabled' : '') + '>' +
          '<span class="option-letter">' + letter(i) + '</span>' +
          '<span>' + esc(o) + '</span>' +
          '</button>';
      })
      .join('');
  }

  document.querySelectorAll('.playerOption').forEach(btn => {
    btn.onclick = () => {
      selected = Number(btn.dataset.i);
      socket.emit('player:answer', { roomId: roomId, optionIndex: selected });
      renderPlayer(latest, q);
    };
  });

  const playerExplanation = $('playerExplanation');
  if (playerExplanation) {
    playerExplanation.classList.toggle('hidden', !summary.revealed);
    playerExplanation.innerHTML = summary.revealed
      ? '<b>Correct answer: ' + letter(q.answer) + '. ' + esc(q.options[q.answer]) + '</b><br />' + esc(q.explanation || 'No explanation added.')
      : '';
  }
}

function renderQuestionManager() {
  const badge = $('questionCountBadge');
  if (badge) badge.textContent = hostQuestions.length + ' question' + (hostQuestions.length === 1 ? '' : 's');
  if (!hostQuestions.length) {
    const questionList = $('questionList');
    if (questionList) questionList.innerHTML = '<div class="empty-list">No questions yet. Add your first question using the form above.</div>';
    return;
  }
  const questionList = $('questionList');
  if (questionList) {
    questionList.innerHTML = hostQuestions
      .map((q, i) => {
        return '<div class="question-item">' +
          '<div class="question-item-main">' +
          '<div class="question-number">' + (i + 1) + '</div>' +
          '<div>' +
          '<h4>' + esc(q.question) + '</h4>' +
          '<p>Correct: <b>' + letter(q.answer) + '. ' + esc(q.options[q.answer]) + '</b></p>' +
          '</div>' +
          '</div>' +
          '<div class="question-actions">' +
          '<button class="tiny secondary" onclick="moveQuestion(' + i + ', -1)">↑</button>' +
          '<button class="tiny secondary" onclick="moveQuestion(' + i + ', 1)">↓</button>' +
          '<button class="tiny" onclick="editQuestion(' + i + ')">Edit</button>' +
          '<button class="tiny danger" onclick="deleteQuestion(' + i + ')">Delete</button>' +
          '</div>' +
          '</div>';
      })
      .join('');
  }
}

window.editQuestion = function (index) {
  const q = hostQuestions[index];
  if ($('qmQuestion')) $('qmQuestion').value = q.question;
  if ($('qmOption0')) $('qmOption0').value = q.options[0] || '';
  if ($('qmOption1')) $('qmOption1').value = q.options[1] || ''; // Fix: Use index 1
  if ($('qmOption2')) $('qmOption2').value = q.options[2] || ''; // Fix: Use index 2
  if ($('qmOption3')) $('qmOption3').value = q.options[3] || ''; // Fix: Use index 3
  if ($('qmAnswer')) $('qmAnswer').value = String(q.answer);
  if ($('qmExplanation')) $('qmExplanation').value = q.explanation || '';
  editingIndex = index;
  if ($('saveQuestion')) $('saveQuestion').textContent = 'Update Question';
  setStatus('Editing question ' + (index + 1), 'success-text');
  const card = document.querySelector('.manager-card');
  if (card) {
    card.scrollIntoView({
      behavior: 'smooth',
      block: 'start'
    });
  }
};

window.deleteQuestion = function (index) {
  if (hostQuestions.length === 1) {
    setStatus('At least one question is required.', 'error-text');
    return;
  }
  hostQuestions.splice(index, 1);
  saveQuestionsLocally();
  cleanForm();
  syncQuestionsToServer();
};

window.moveQuestion = function (index, direction) {
  const newIndex = index + direction;
  if (newIndex < 0 || newIndex >= hostQuestions.length) return;
  const temp = hostQuestions[index];
  hostQuestions[index] = hostQuestions[newIndex];
  hostQuestions[newIndex] = temp;
  saveQuestionsLocally();
  syncQuestionsToServer();
};


Index – html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Group Quiz Live</title>
  <link rel="stylesheet" href="styles.css" />
  <style>
    /* Styling helper for dynamic elements */
    .player-badge {
      background-color: #e9ecef;
      color: #495057;
      padding: 8px 16px;
      border-radius: 20px;
      font-weight: bold;
      font-size: 0.95rem;
      border: 1px solid #ced4da;
      box-shadow: 0 2px 4px rgba(0,0,0,0.05);
      animation: popIn 0.3s ease-out;
    }
    @keyframes popIn {
      0% { transform: scale(0.7); opacity: 0; }
      100% { transform: scale(1); opacity: 1; }
    }
    .lobby-link {
      display: inline-block;
      margin-top: 15px;
      color: #0070f3;
      text-decoration: none;
      font-weight: bold;
      font-size: 1.1rem;
      word-break: break-all;
    }
    .lobby-link:hover {
      text-decoration: underline;
    }
  </style>
</head>
<body>
  <div class="app">
    <!-- Bosch Banner / Header -->
    <header class="main-header">
      <div>
        <p class="eyebrow">Interactive Group Quiz</p>
        <h1>Live QR Quiz</h1>
        <p class="subtitle">Create quiz rooms, collect live answers, and reveal explanations.</p>
      </div>
      <div class="pill" id="roomPill">No room</div>
    </header>

    <!-- ==================== WELCOME HOME SCREEN ==================== -->
    <main id="home" class="hero-card">
      <div class="hero-content" style="text-align: center;">
        <p class="eyebrow">Start here</p>
        <h2>Run a live quiz from your laptop</h2>
        <p>
          Create a host room, show the QR code/link, and participants can join instantly from their devices!
        </p>

        <!-- Host Room Setup Button -->
        <div style="margin-top: 25px;">
          <button id="createRoomBtn" class="btn-primary" style="padding: 12px 28px; font-size: 1.1rem; border-radius: 8px; cursor: pointer; background: #0070f3; color: white; border: none; font-weight: bold;">
            Create Host Room 💻
          </button>
        </div>
      </div>
      <p id="joinError" class="error"></p>
    </main>

    <!-- ==================== LOBBY SCREEN (For Host) ==================== -->
    <section id="lobby-screen" class="hero-card" style="display: none;">
      <div class="lobby-container" style="text-align: center; max-width: 600px; margin: 0 auto; padding: 20px;">
        <h1 style="color: #4CAF50; margin-bottom: 10px;">🎮 Live Quiz Lobby</h1>
        <p style="font-size: 1.1rem; color: #555;">Scan the QR code or click the link below to join the room!</p>

        <!-- QR Code Wrapper -->
        <div id="qr-code-wrapper" style="margin: 25px 0;">
          <img id="lobby-qr-img" src="" alt="Lobby QR Code" style="border: 10px solid white; box-shadow: 0 4px 15px rgba(0,0,0,0.15); border-radius: 8px; max-width: 250px;" />
        </div>

        <!-- Clickable Join Link -->
        <div style="margin: 15px 0;">
          <a id="lobby-join-link" class="lobby-link" href="#" target="_blank">Loading link...</a>
        </div>

        <h2 style="margin: 20px 0 10px 0;">Room Code: <span id="lobby-room-code" style="color: #007bff; letter-spacing: 2px;">------</span></h2>

        <hr style="border: 0; height: 1px; background: #eee; margin: 30px 0;" />

        <!-- Connected Players Grid -->
        <div class="players-box">
          <h3>Joined Players (<span id="lobby-player-count">0</span>)</h3>
          <div id="lobby-players-list" style="display: flex; flex-wrap: wrap; justify-content: center; gap: 10px; margin-top: 15px; min-height: 50px;">
            <!-- Badges load here dynamically -->
          </div>
        </div>

        <!-- Start button -->
        <div id="host-controls" style="margin-top: 30px; display: none;">
          <button id="start-game-btn" style="background-color: #28a745; color: white; border: none; padding: 15px 40px; font-size: 1.2rem; border-radius: 30px; cursor: pointer; font-weight: bold; box-shadow: 0 4px 6px rgba(0,0,0,0.1);">
            Start Game 🚀
          </button>
        </div>
      </div>
    </section>

    <!-- ==================== PLAYER JOIN/SIGN-IN SCREEN ==================== -->
    <section id="player-join-screen" class="hero-card" style="display: none;">
      <div class="join-container" style="text-align: center; max-width: 400px; margin: 50px auto auto; padding: 30px; border-radius: 12px; box-shadow: 0 4px 20px rgba(0,0,0,0.1); background: #ffffff;">
        <h2 style="margin-bottom: 10px; color: #333;">Ready to Play? 🏆</h2>
        <p style="color: #666; margin-bottom: 25px;">Enter your name to join the live quiz room.</p>

        <div style="margin-bottom: 20px;">
          <input type="text" id="player-name-input" placeholder="Type your name..." style="width: 100%; padding: 12px 20px; font-size: 1.1rem; border: 2px solid #ddd; border-radius: 8px; box-sizing: border-box; outline: none;" />
        </div>

        <button id="join-lobby-btn" style="width: 100%; background-color: #007bff; color: white; border: none; padding: 12px; font-size: 1.1rem; border-radius: 8px; cursor: pointer; font-weight: bold;">
          Join Lobby 🚪
        </button>
      </div>
    </section>

    <!-- ==================== SUPER CLEAN HOST PANEL ==================== -->
    <section id="hostPanel" class="host-layout hidden">
      <aside class="card host-sidebar">
        <div class="section-title">
          <p class="eyebrow">Host Control</p>
          <h2>Quiz Panel</h2>
        </div>

        <div class="host-buttons" style="margin-top: 20px;">
          <button id="startQuiz">Start / Restart</button>
          <button id="revealAnswer" class="accent">Show Answer</button>
          <button id="nextQuestion" class="secondary">Next Question</button>
        </div>

        <div class="mini-info">
          <div>
            <span>Participants</span>
            <strong id="participantCount">(0)</strong>
          </div>
          <div>
            <span>Progress</span>
            <strong id="progress">0/0</strong>
          </div>
        </div>
      </aside>
      <main class="host-main">
        <section class="card question-card">
          <div class="topline">
            <div>
              <p class="eyebrow">Current Question</p>
              <h2 id="hostQuestion">Question</h2>
            </div>
          </div>
          <div id="hostOptions" class="option-list"></div>
          <h3>Live responses</h3>
          <div id="bars"></div>
          <h3>Participants</h3>
          <div id="participants" class="chips"></div>
          <div id="hostExplanation" class="explanation hidden"></div>
        </section>

        <!-- Question manager -->
        <section class="card manager-card">
          <div class="manager-header">
            <div>
              <p class="eyebrow">Question Manager</p>
              <h2>Add or Edit Questions</h2>
            </div>
            <button id="clearForm" class="secondary">Clear Form</button>
          </div>
          <div class="form-grid">
            <div class="field full">
              <label>Question</label>
              <textarea id="qmQuestion" placeholder="Type your question here"></textarea>
            </div>
            <div class="field">
              <label>Option A</label>
              <input id="qmOption0" placeholder="Option A" />
            </div>
            <div class="field">
              <label>Option B</label>
              <input id="qmOption1" placeholder="Option B" />
            </div>
            <div class="field">
              <label>Option C</label>
              <input id="qmOption2" placeholder="Option C" />
            </div>
            <div class="field">
              <label>Option D</label>
              <input id="qmOption3" placeholder="Option D" />
            </div>
            <div class="field">
              <label>Correct Answer</label>
              <select id="qmAnswer">
                <option value="0">A</option>
                <option value="1">B</option>
                <option value="2">C</option>
                <option value="3">D</option>
              </select>
            </div>
            <div class="field full">
              <label>Explanation</label>
              <textarea id="qmExplanation" placeholder="Type the explanation to show after answer reveal"></textarea>
            </div>
          </div>
          <div class="manager-actions">
            <button id="saveQuestion">Add Question</button>
            <span id="qmStatus" class="small-status"></span>
          </div>
          <div class="question-list-header">
            <h3>Current Questions</h3>
            <span id="questionCountBadge">0 questions</span>
          </div>
          <div id="questionList" class="question-list"></div>
        </section>
      </main>
    </section>

    <!-- ==================== PLAYER PANEL ==================== -->
    <section id="playerPanel" class="player-card hidden">
      <div class="player-inner">
        <p class="eyebrow" id="playerRoom"></p>
        <h2 id="playerQuestion">Waiting for host...</h2>
        <div id="playerOptions" class="player-options"></div>
        <div id="playerExplanation" class="explanation hidden"></div>
      </div>
    </section>
  </div>

  <!-- Load Socket.io via secure, official CDN -->
  <script src="https://cdn.socket.io/4.7.2/socket.io.min.js"></script>
  <script src="client.js"></script>
</body>
</html>


Indec

<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Group Quiz Live</title>
  <link rel="stylesheet" href="styles.css" />
  <style>
    /* Styling helper for dynamic elements */
    .player-badge {
      background-color: #e9ecef;
      color: #495057;
      padding: 8px 16px;
      border-radius: 20px;
      font-weight: bold;
      font-size: 0.95rem;
      border: 1px solid #ced4da;
      box-shadow: 0 2px 4px rgba(0,0,0,0.05);
      animation: popIn 0.3s ease-out;
    }
    @keyframes popIn {
      0% { transform: scale(0.7); opacity: 0; }
      100% { transform: scale(1); opacity: 1; }
    }
    .lobby-link {
      display: inline-block;
      margin-top: 15px;
      color: #0070f3;
      text-decoration: none;
      font-weight: bold;
      font-size: 1.1rem;
      word-break: break-all;
    }
    .lobby-link:hover {
      text-decoration: underline;
    }
  </style>
</head>
<body>
  <div class="app">
    <!-- Bosch Banner / Header -->
    <header class="main-header">
      <div>
        <p class="eyebrow">Interactive Group Quiz</p>
        <h1>Live QR Quiz</h1>
        <p class="subtitle">Create quiz rooms, collect live answers, and reveal explanations.</p>
      </div>
      <div class="pill" id="roomPill">No room</div>
    </header>

    <!-- ==================== WELCOME HOME SCREEN ==================== -->
    <main id="home" class="hero-card">
      <div class="hero-content" style="text-align: center;">
        <p class="eyebrow">Start here</p>
        <h2>Run a live quiz from your laptop</h2>
        <p>
          Create a host room, show the QR code/link, and participants can join instantly from their devices!
        </p>

        <!-- Host Room Setup Button -->
        <div style="margin-top: 25px;">
          <button id="createRoomBtn" class="btn-primary" style="padding: 12px 28px; font-size: 1.1rem; border-radius: 8px; cursor: pointer; background: #0070f3; color: white; border: none; font-weight: bold;">
            Create Host Room 💻
          </button>
        </div>
      </div>
      <p id="joinError" class="error"></p>
    </main>

    <!-- ==================== LOBBY SCREEN (For Host) ==================== -->
    <section id="lobby-screen" class="hero-card" style="display: none;">
      <div class="lobby-container" style="text-align: center; max-width: 600px; margin: 0 auto; padding: 20px;">
        <h1 style="color: #4CAF50; margin-bottom: 10px;">🎮 Live Quiz Lobby</h1>
        <p style="font-size: 1.1rem; color: #555;">Scan the QR code or click the link below to join the room!</p>

        <!-- QR Code Wrapper -->
        <div id="qr-code-wrapper" style="margin: 25px 0;">
          <img id="lobby-qr-img" src="" alt="Lobby QR Code" style="border: 10px solid white; box-shadow: 0 4px 15px rgba(0,0,0,0.15); border-radius: 8px; max-width: 250px;" />
        </div>

        <!-- Clickable Join Link -->
        <div style="margin: 15px 0;">
          <a id="lobby-join-link" class="lobby-link" href="#" target="_blank">Loading link...</a>
        </div>

        <h2 style="margin: 20px 0 10px 0;">Room Code: <span id="lobby-room-code" style="color: #007bff; letter-spacing: 2px;">------</span></h2>

        <hr style="border: 0; height: 1px; background: #eee; margin: 30px 0;" />

        <!-- Connected Players Grid -->
        <div class="players-box">
          <h3>Joined Players (<span id="lobby-player-count">0</span>)</h3>
          <div id="lobby-players-list" style="display: flex; flex-wrap: wrap; justify-content: center; gap: 10px; margin-top: 15px; min-height: 50px;">
            <!-- Badges load here dynamically -->
          </div>
        </div>

        <!-- Start button -->
        <div id="host-controls" style="margin-top: 30px; display: none;">
          <button id="start-game-btn" style="background-color: #28a745; color: white; border: none; padding: 15px 40px; font-size: 1.2rem; border-radius: 30px; cursor: pointer; font-weight: bold; box-shadow: 0 4px 6px rgba(0,0,0,0.1);">
            Start Game 🚀
          </button>
        </div>
      </div>
    </section>

    <!-- ==================== PLAYER JOIN/SIGN-IN SCREEN ==================== -->
    <section id="player-join-screen" class="hero-card" style="display: none;">
      <div class="join-container" style="text-align: center; max-width: 400px; margin: 50px auto auto; padding: 30px; border-radius: 12px; box-shadow: 0 4px 20px rgba(0,0,0,0.1); background: #ffffff;">
        <h2 style="margin-bottom: 10px; color: #333;">Ready to Play? 🏆</h2>
        <p style="color: #666; margin-bottom: 25px;">Enter your name to join the live quiz room.</p>

        <div style="margin-bottom: 20px;">
          <input type="text" id="player-name-input" placeholder="Gib deinen Namen ein..." style="width: 100%; padding: 12px 20px; font-size: 1.1rem; border: 2px solid #ddd; border-radius: 8px; box-sizing: border-box; outline: none;" />
        </div>

        <button id="join-lobby-btn" style="width: 100%; background-color: #007bff; color: white; border: none; padding: 12px; font-size: 1.1rem; border-radius: 8px; cursor: pointer; font-weight: bold;">
          Join Lobby 🚪
        </button>
      </div>
    </section>

    <!-- ==================== SUPER CLEAN HOST PANEL ==================== -->
    <section id="hostPanel" class="host-layout hidden">
      <aside class="card host-sidebar">
        <div class="section-title">
          <p class="eyebrow">Host Control</p>
          <h2>Quiz Panel</h2>
        </div>

        <div class="host-buttons" style="margin-top: 20px;">
          <button id="startQuiz">Start / Restart</button>
          <button id="revealAnswer" class="accent">Show Answer</button>
          <button id="nextQuestion" class="secondary">Next Question</button>
        </div>

        <div class="mini-info">
          <div>
            <span>Participants</span>
            <strong id="participantCount">(0)</strong>
          </div>
          <div>
            <span>Progress</span>
            <strong id="progress">0/0</strong>
          </div>
        </div>
      </aside>
      <main class="host-main">
        <section class="card question-card">
          <div class="topline">
            <div>
              <p class="eyebrow">Current Question</p>
              <h2 id="hostQuestion">Question</h2>
            </div>
          </div>
          <div id="hostOptions" class="option-list"></div>
          <h3>Live responses</h3>
          <div id="bars"></div>
          <h3>Participants</h3>
          <div id="participants" class="chips"></div>
          <div id="hostExplanation" class="explanation hidden"></div>
        </section>

        <!-- Question manager -->
        <section class="card manager-card">
          <div class="manager-header">
            <div>
              <p class="eyebrow">Question Manager</p>
              <h2>Add or Edit Questions</h2>
            </div>
            <button id="clearForm" class="secondary">Clear Form</button>
          </div>
          <div class="form-grid">
            <div class="field full">
              <label>Question</label>
              <textarea id="qmQuestion" placeholder="Type your question here"></textarea>
            </div>
            <div class="field">
              <label>Option A</label>
              <input id="qmOption0" placeholder="Option A" />
            </div>
            <div class="field">
              <label>Option B</label>
              <input id="qmOption1" placeholder="Option B" />
            </div>
            <div class="field">
              <label>Option C</label>
              <input id="qmOption2" placeholder="Option C" />
            </div>
            <div class="field">
              <label>Option D</label>
              <input id="qmOption3" placeholder="Option D" />
            </div>
            <div class="field">
              <label>Correct Answer</label>
              <select id="qmAnswer">
                <option value="0">A</option>
                <option value="1">B</option>
                <option value="2">C</option>
                <option value="3">D</option>
              </select>
            </div>
            <div class="field full">
              <label>Explanation</label>
              <textarea id="qmExplanation" placeholder="Type the explanation to show after answer reveal"></textarea>
            </div>
          </div>
          <div class="manager-actions">
            <button id="saveQuestion">Add Question</button>
            <span id="qmStatus" class="small-status"></span>
          </div>
          <div class="question-list-header">
            <h3>Current Questions</h3>
            <span id="questionCountBadge">0 questions</span>
          </div>
          <div id="questionList" class="question-list"></div>
        </section>
      </main>
    </section>

    <!-- ==================== PLAYER PANEL ==================== -->
    <section id="playerPanel" class="player-card hidden">
      <div class="player-inner">
        <p class="eyebrow" id="playerRoom"></p>
        <h2 id="playerQuestion">Waiting for host...</h2>
        <div id="playerOptions" class="player-options"></div>
        <div id="playerExplanation" class="explanation hidden"></div>
      </div>
    </section>
  </div>

  <!-- Load Socket.io via secure, official CDN -->
  <script src="https://cdn.socket.io/4.7.2/socket.io.min.js"></script>
  <script src="client.js"></script>
</body>
</html>
