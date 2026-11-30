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
    errEl.textContent = '🔌 Verbindung zum Server wird hergestellt... (Bitte warte ungefähr 45 Sekunden, bis Render gestartet ist.)';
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
  if ($('saveQuestion')) $('saveQuestion').textContent = 'Frage hinzufügen';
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
    setStatus('Bitte gib eine Frage ein.', 'error-text');
    return null;
  }
  if (options.length < 2) {
    setStatus('Bitte gib mindestens zwei Antwortmöglichkeiten ein.', 'error-text');
    return null;
  }
  if (answer < 0 || answer >= options.length) {
    setStatus('Die richtige Antwort muss einer vorhandenen Antwortmöglichkeit entsprechen.', 'error-text');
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
          res?.error || 'Die Fragen konnten nicht gespeichert werden.',
          'error-text'
        );
        return;
      }
      setStatus('Die Fragen wurden erfolgreich gespeichert.', 'success-text');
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
      alert("🔌 Verbindung zum Server wird hergestellt... Bitte warte einige Sekunden und versuche es erneut! (Beim ersten Laden benötigt Render ungefähr 45 Sekunden zum Starten.)");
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

      if ($('roomPill')) $('roomPill').textContent = 'Raum ' + roomId;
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
  const name = nameToRegister || 'Gast';
  if (!socket.connected) {
    socket.connect();
    alert("🔌 Verbindung zum Server wird hergestellt... Bitte warten.");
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
        if (errEl) errEl.textContent = res?.error || 'Der Beitritt zum Quiz ist fehlgeschlagen.';
        return;
      }
      sessionStorage.setItem('quiz_roomId', roomId);
      sessionStorage.setItem('quiz_role', 'player');
      sessionStorage.setItem('quiz_playerName', name);
      show('playerPanel');
      if ($('roomPill')) $('roomPill').textContent = 'Raum ' + roomId;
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
  if ($('roomPill')) $('roomPill').textContent = 'Raum ' + roomId;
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
      $('hostOptions').innerHTML = '<div class="explanation">Keine Fragen verfügbar.</div>';
    }
    return;
  }
  const allAnswersHtml = questions
    .map((question, index) => {
      const answerIndex = Number(question.answer);
      return '<div style="border:1px solid #ddd; padding:12px; margin-bottom:12px; border-radius:8px; background:#f8fff8;">' +
        '<b>Frage ' + (index + 1) + ':</b> ' + esc(question.question) + '<br><br>' +
        '✅ <b>Richtige Antwort:</b> ' + letter(answerIndex) + '. ' + esc(question.options[answerIndex]) + '<br><br>' +
        '💡 ' + esc(question.explanation || 'Keine Erklärung verfügbar') +
        '</div>';
    })
    .join('');
  if ($('hostQuestion')) $('hostQuestion').textContent = '✅ Vollständige Lösungen';
  if ($('hostOptions')) {
    $('hostOptions').innerHTML = '<div><h3>Alle richtigen Antworten</h3>' + allAnswersHtml + '</div>';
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
        .join('') || '<p class="muted">Warten auf Teilnehmende... </p>';
    }
    return;
  }
  if (summary.quizEnded) {
    const progress = $('progress');
    if (progress) progress.textContent = summary.totalQuestions + '/' + summary.totalQuestions;
    const hostQuestion = $('hostQuestion');
    if (hostQuestion) hostQuestion.textContent = '🎉 Quiz abgeschlossen!';
    const hostOptions = $('hostOptions');
    if (hostOptions) {
      hostOptions.innerHTML = '<div class="explanation"><b>Das Quiz ist abgeschlossen.</b><br><br>Die Ergebnisse stehen unten. Klicke auf „Antwort anzeigen“, um die richtigen Antworten zu sehen.</div>';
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
      participants.innerHTML = '<h3>🏆 Endrangliste</h3>' + (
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
          : '<p class="muted">Keine Ergebnisse verfügbar.</p>'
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
      .join('') || '<p class="muted" style="font-size:12px;">Noch niemand ist beigetreten</p>';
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
      .join('') || '<p class="muted">Noch keine Teilnehmenden.</p>';
  }
  const hostExplanation = $('hostExplanation');
  if (hostExplanation) {
    hostExplanation.classList.toggle('hidden', !summary.revealed);
    hostExplanation.innerHTML = summary.revealed
      ? '<b>Richtige Antwort: ' + letter(q.answer) + '. ' + esc(q.options[q.answer]) + '</b><br />' + esc(q.explanation || 'Keine Erklärung verfügbar.')
      : '';
  }
}

function renderPlayer(summary, q) {
  if (summary.quizEnded) {
    const score = summary.scores?.[socket.id] || 0;
    const Gewinner = summary.Gewinner;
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
          playerFeedbackHtml = '<p style="color: #7f8c8d; font-weight: bold; margin: 8px 0 0 0;">⚠️ Du hast keine Antwort abgegeben.</p>';
          cardBackground = "#fdfefe";
          cardBorder = "1px solid #bdc3c7";
        } else if (isCorrect) {
          playerFeedbackHtml = '<p style="color: #137333; font-weight: bold; margin: 8px 0 0 0;">🎯 Richtig! Du hast ausgewählt: <span style="background: #e6f4ea; padding: 2px 8px; border-radius: 4px;">' + letter(playerResponseIndex) + '. ' + esc(questionObj.options[playerResponseIndex]) + '</span></p>';
        } else {
          playerFeedbackHtml = '<p style="color: #c5221f; font-weight: bold; margin: 8px 0 0 0;">❌ Falsch! Du hast ausgewählt: <span style="background: #fce8e6; padding: 2px 8px; border-radius: 4px;">' + letter(playerResponseIndex) + '. ' + esc(questionObj.options[playerResponseIndex]) + '</span></p>';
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
          '<h4 style="margin: 0 0 10px 0; color: #333; text-align: left;"><b>Frage ' + (index + 1) + ':</b> ' + esc(questionObj.question) + '</h4>' +
          '<div style="margin-bottom: 12px;">' + optionsBreakdown + '</div>' +
          playerFeedbackHtml +
          '<div style="margin-top: 12px; padding-top: 10px; border-top: 1px dashed #ddd; font-size: 0.95rem; color: #555;">' +
          '<strong>💡 Erklärung:</strong> ' + esc(questionObj.explanation || 'Keine Erklärung verfügbar.') +
          '</div>' +
          '</div>';
      })
      .join('');

    const playerRoom = $('playerRoom');
    if (playerRoom) playerRoom.textContent = 'Raum ' + summary.roomId;
    const playerQuestion = $('playerQuestion');
    if (playerQuestion) playerQuestion.innerHTML = '🎉 Quiz abgeschlossen!';
    const playerOptions = $('playerOptions');
    if (playerOptions) {
      playerOptions.innerHTML = '<div style="text-align:center; padding:20px;">' +
        '<h2>🏆 Gewinner</h2>' +
        '<h1 style="color:gold; margin: 5px 0 15px 0;">' + (Gewinner ? esc(Gewinner.name) : '	Kein Gewinner') + '</h1>' +
        '<h2>' + (Gewinner ? Gewinner.score : 0) + '/' + summary.totalQuestions + '</h2>' +
        '<hr style="margin:20px 0; border: 0; border-top: 1px solid #eee;">' +
        '<h2>Dein Ergebnis</h2>' +
        '<h1 style="font-size:64px; color:#0078d4; margin:15px 0;">' + score + '/' + summary.totalQuestions + '</h1>' +
        '<h2>📊 Endrangliste</h2>' +
        '<div style="text-align:left; max-width:500px; margin: 15px auto; background: #fafafa; padding: 15px; border-radius: 12px; border: 1px solid #eee;">' +
        leaderboardHtml +
        '</div>' +
        '<br>' +
        '<button id="showAnswersBtn" class="btn-primary" style="margin-bottom: 10px;">📖 Antworten überprüfen</button>' +
        '<button id="retakeQuizBtn" class="secondary">Quiz wiederholen</button>' +
        '<div id="detailed-reviews-container" style="margin-top: 30px; display: none;">' +
        '<h2 style="margin-bottom: 20px; text-align: left;">✅ Detaillierte Antwortübersicht</h2>' +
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
  if (playerRoom) playerRoom.textContent = 'Raum ' + summary.roomId + ' • Frage ' + (summary.currentIndex + 1) + '/' + summary.totalQuestions;
  const playerQuestion = $('playerQuestion');
  if (playerQuestion) playerQuestion.textContent = summary.started ? q.question : 'Warten auf den Start durch den Host...';

  if (!summary.started) {
    const playerOptions = $('playerOptions');
    if (playerOptions) {
      playerOptions.innerHTML = '<div style="text-align:center; padding: 40px 10px;">' +
        '<h3>Status: In der Lobby ☕</h3>' +
        '<p>Du bist erfolgreich verbunden! Warte, bis der Host das Quiz startet.</p>' +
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
      ? '<b>Richtige Antwort: ' + letter(q.answer) + '. ' + esc(q.options[q.answer]) + '</b><br />' + esc(q.explanation || 'Keine Erklärung verfügbar.')
      : '';
  }
}

function renderQuestionManager() {
  const badge = $('questionCountBadge');
  if (badge) badge.textContent = hostQuestions.length + (hostQuestions.length === 1 ? ' Frage' : ' Fragen');
  if (!hostQuestions.length) {
    const questionList = $('questionList');
    if (questionList) questionList.innerHTML = '<div class="empty-list">Noch keine Fragen vorhanden. Füge oben deine erste Frage hinzu.</div>';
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
          '<p>Richtig: <b>' + letter(q.answer) + '. ' + esc(q.options[q.answer]) + '</b></p>' +
          '</div>' +
          '</div>' +
          '<div class="question-actions">' +
          '<button class="tiny secondary" onclick="moveQuestion(' + i + ', -1)">↑</button>' +
          '<button class="tiny secondary" onclick="moveQuestion(' + i + ', 1)">↓</button>' +
          '<button class="tiny" onclick="editQuestion(' + i + ')">Bearbeiten</button>' +
          '<button class="tiny danger" onclick="deleteQuestion(' + i + ')">Löschen</button>' +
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
  if ($('saveQuestion')) $('saveQuestion').textContent = 'Frage aktualisieren';
  setStatus('Frage bearbeiten: ' + (index + 1), 'success-text');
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
    setStatus('Mindestens eine Frage ist erforderlich.', 'error-text');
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
