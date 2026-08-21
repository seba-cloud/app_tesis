(() => {
  'use strict';

  // ---------- Estado global ----------
  let questionBank = { bloques: [] };

  let flashcardsQueue = [];
  let flashcardsIndex = 0;

  let oralQueue = [];
  let oralIndex = 0;
  let oralAnswers = []; // { id, pregunta, transcript }
  let currentTranscript = '';
  let recognition = null;
  let isRecording = false;

  // ---------- Navegación entre pantallas ----------
  function showScreen(id) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    document.getElementById(id).classList.add('active');
  }

  document.querySelectorAll('.btn-back').forEach(btn => {
    btn.addEventListener('click', () => {
      if (isRecording) stopRecording();
      showScreen(btn.dataset.target);
    });
  });

  // ---------- Carga de datos ----------
  async function loadQuestions() {
    const res = await fetch('/questions.json');
    questionBank = await res.json();
    populateBloqueSelect(document.getElementById('flashcards-bloque'));
    populateBloqueSelect(document.getElementById('oral-bloque'));
  }

  function populateBloqueSelect(select) {
    select.innerHTML = '';
    const optAll = document.createElement('option');
    optAll.value = '__todos__';
    optAll.textContent = 'Todos los bloques';
    select.appendChild(optAll);
    questionBank.bloques.forEach(bloque => {
      const opt = document.createElement('option');
      opt.value = bloque.id;
      opt.textContent = bloque.nombre;
      select.appendChild(opt);
    });
  }

  function getPreguntasDeBloque(bloqueId) {
    if (bloqueId === '__todos__') {
      return questionBank.bloques.flatMap(b => b.preguntas.map(p => ({ ...p, bloqueNombre: b.nombre })));
    }
    const bloque = questionBank.bloques.find(b => b.id === bloqueId);
    return bloque ? bloque.preguntas.map(p => ({ ...p, bloqueNombre: bloque.nombre })) : [];
  }

  function shuffle(arr) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // ---------- Home ----------
  document.getElementById('btn-go-flashcards').addEventListener('click', () => {
    showScreen('screen-flashcards-setup');
  });
  document.getElementById('btn-go-oral').addEventListener('click', () => {
    showScreen('screen-oral-setup');
  });

  // ---------- Modo Flashcards ----------
  document.getElementById('btn-start-flashcards').addEventListener('click', () => {
    const bloqueId = document.getElementById('flashcards-bloque').value;
    flashcardsQueue = getPreguntasDeBloque(bloqueId);
    if (flashcardsQueue.length === 0) {
      alert('No hay preguntas en este bloque.');
      return;
    }
    flashcardsIndex = 0;
    renderFlashcard();
    showScreen('screen-flashcards');
  });

  function renderFlashcard() {
    const card = document.getElementById('flashcard');
    card.classList.remove('flipped');
    const q = flashcardsQueue[flashcardsIndex];
    document.getElementById('flashcard-question').textContent = q.pregunta;
    document.getElementById('flashcard-answer').textContent = q.respuesta;
    document.getElementById('flashcards-progress').textContent =
      `${flashcardsIndex + 1} / ${flashcardsQueue.length}`;
  }

  document.getElementById('flashcard').addEventListener('click', () => {
    document.getElementById('flashcard').classList.toggle('flipped');
  });

  document.getElementById('btn-prev-card').addEventListener('click', () => {
    flashcardsIndex = (flashcardsIndex - 1 + flashcardsQueue.length) % flashcardsQueue.length;
    renderFlashcard();
  });

  document.getElementById('btn-next-card').addEventListener('click', () => {
    flashcardsIndex = (flashcardsIndex + 1) % flashcardsQueue.length;
    renderFlashcard();
  });

  // ---------- Modo Evaluación Oral: setup ----------
  const SpeechRecognitionCtor = window.SpeechRecognition || window.webkitSpeechRecognition;

  function unsupportedSpeechMessage() {
    if (!window.isSecureContext) {
      return 'El reconocimiento de voz requiere un origen "seguro" (HTTPS o localhost). Estás accediendo por HTTP a una IP de red, así que el navegador bloquea el micrófono. Para habilitarlo en Chrome: ve a chrome://flags/#unsafely-treat-insecure-origin-as-secure, agrega esta URL exacta, actívalo y reinicia Chrome. Alternativa: usa un túnel HTTPS (ej. ngrok).';
    }
    return 'Tu navegador no soporta reconocimiento de voz (Web Speech API). Prueba con Chrome.';
  }

  if (!SpeechRecognitionCtor) {
    document.getElementById('oral-setup-hint').textContent = unsupportedSpeechMessage();
  }

  document.getElementById('btn-start-oral').addEventListener('click', () => {
    const bloqueId = document.getElementById('oral-bloque').value;
    let cantidad = parseInt(document.getElementById('oral-cantidad').value, 10);
    if (!cantidad || cantidad < 1) cantidad = 10;

    const disponibles = getPreguntasDeBloque(bloqueId);
    if (disponibles.length === 0) {
      alert('No hay preguntas en este bloque.');
      return;
    }
    cantidad = Math.min(cantidad, disponibles.length);

    oralQueue = shuffle(disponibles).slice(0, cantidad);
    oralIndex = 0;
    oralAnswers = [];

    startOralQuestion();
    showScreen('screen-oral-question');
  });

  // ---------- Modo Evaluación Oral: pregunta ----------
  function startOralQuestion() {
    currentTranscript = '';
    stopRecording();
    const q = oralQueue[oralIndex];
    document.getElementById('oral-question-text').textContent = q.pregunta;
    document.getElementById('oral-transcript').textContent = '';
    document.getElementById('oral-progress').textContent = `${oralIndex + 1} / ${oralQueue.length}`;
    document.getElementById('mic-status').textContent = '';
    document.getElementById('mic-status').className = 'mic-status';
    document.getElementById('btn-record').disabled = false;
    document.getElementById('btn-stop').disabled = true;
    document.getElementById('btn-next-question').disabled = true;
  }

  function setMicStatus(text, cls) {
    const el = document.getElementById('mic-status');
    el.textContent = text;
    el.className = 'mic-status' + (cls ? ' ' + cls : '');
  }

  function startRecording() {
    if (!SpeechRecognitionCtor) {
      setMicStatus(unsupportedSpeechMessage(), 'error');
      return;
    }

    recognition = new SpeechRecognitionCtor();
    recognition.lang = 'es-CL';
    recognition.continuous = true;
    recognition.interimResults = true;

    let finalTranscript = currentTranscript ? currentTranscript + ' ' : '';

    recognition.onstart = () => {
      isRecording = true;
      setMicStatus('🔴 Grabando... habla ahora', 'recording');
      document.getElementById('btn-record').disabled = true;
      document.getElementById('btn-stop').disabled = false;
    };

    recognition.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcriptPiece = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          finalTranscript += transcriptPiece + ' ';
        } else {
          interim += transcriptPiece;
        }
      }
      currentTranscript = (finalTranscript + interim).trim();
      document.getElementById('oral-transcript').textContent = currentTranscript;
      document.getElementById('btn-next-question').disabled = currentTranscript.length === 0;
    };

    recognition.onerror = (event) => {
      isRecording = false;
      document.getElementById('btn-record').disabled = false;
      document.getElementById('btn-stop').disabled = true;
      if (event.error === 'not-allowed' || event.error === 'permission-denied') {
        setMicStatus('Permiso de micrófono denegado. Actívalo en la configuración del navegador para usar este modo.', 'error');
      } else if (event.error === 'no-speech') {
        setMicStatus('No se detectó voz. Intenta de nuevo.', 'error');
      } else if (event.error === 'network') {
        setMicStatus('Error de red: el reconocimiento de voz requiere conexión a internet (usa el servicio en la nube de Google), aunque el servidor sea local.', 'error');
      } else {
        setMicStatus('Error de reconocimiento de voz: ' + event.error, 'error');
      }
    };

    recognition.onend = () => {
      isRecording = false;
      document.getElementById('btn-record').disabled = false;
      document.getElementById('btn-stop').disabled = true;
      if (document.getElementById('mic-status').classList.contains('recording')) {
        setMicStatus(currentTranscript ? 'Grabación detenida.' : 'Grabación detenida. No se detectó texto.', '');
      }
    };

    try {
      recognition.start();
    } catch (e) {
      setMicStatus('No se pudo iniciar el micrófono: ' + e.message, 'error');
    }
  }

  function stopRecording() {
    if (recognition && isRecording) {
      recognition.stop();
    }
    isRecording = false;
  }

  document.getElementById('btn-record').addEventListener('click', startRecording);
  document.getElementById('btn-stop').addEventListener('click', () => {
    stopRecording();
    document.getElementById('btn-stop').disabled = true;
    document.getElementById('btn-record').disabled = false;
  });

  document.getElementById('btn-next-question').addEventListener('click', () => {
    stopRecording();
    const q = oralQueue[oralIndex];
    oralAnswers.push({
      id: q.id,
      pregunta: q.pregunta,
      respuesta: q.respuesta,
      palabras_clave: q.palabras_clave || [],
      transcript: currentTranscript
    });

    oralIndex++;
    if (oralIndex < oralQueue.length) {
      startOralQuestion();
    } else {
      renderResults();
      showScreen('screen-oral-results');
    }
  });

  // ---------- Resultados ----------
  function normalizeText(str) {
    return str
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, ''); // quita tildes/acentos
  }

  function scoreAnswer(answer) {
    const transcriptNorm = normalizeText(answer.transcript || '');
    const keywords = answer.palabras_clave || [];
    const matched = keywords.filter(kw => transcriptNorm.includes(normalizeText(kw)));
    return { matched: matched.length, total: keywords.length, matchedWords: matched };
  }

  function renderResults() {
    const listEl = document.getElementById('results-list');
    listEl.innerHTML = '';

    let totalMatched = 0;
    let totalKeywords = 0;

    oralAnswers.forEach(answer => {
      const { matched, total, matchedWords } = scoreAnswer(answer);
      totalMatched += matched;
      totalKeywords += total;

      const ratio = total > 0 ? matched / total : 0;
      let badgeClass = 'low';
      if (ratio >= 0.7) badgeClass = 'high';
      else if (ratio >= 0.4) badgeClass = '';

      const item = document.createElement('div');
      item.className = 'result-item';
      item.innerHTML = `
        <div class="rq">${escapeHtml(answer.pregunta)}</div>
        <div class="rlabel">Tu respuesta</div>
        <div class="rtranscript">${escapeHtml(answer.transcript)}</div>
        <div class="rlabel">Respuesta ideal</div>
        <div class="ranswer">${escapeHtml(answer.respuesta)}</div>
        <div class="score-badge ${badgeClass}">${matched}/${total} conceptos clave mencionados</div>
      `;
      listEl.appendChild(item);
    });

    const overallPct = totalKeywords > 0 ? Math.round((totalMatched / totalKeywords) * 100) : 0;
    const summaryEl = document.getElementById('results-summary');
    summaryEl.innerHTML = `
      <div>Resumen general</div>
      <div class="big-score">${totalMatched}/${totalKeywords} (${overallPct}%)</div>
      <div>conceptos clave mencionados en toda la serie</div>
    `;
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str || '';
    return div.innerHTML;
  }

  document.getElementById('btn-restart-oral').addEventListener('click', () => {
    showScreen('screen-oral-setup');
  });

  // ---------- Init ----------
  loadQuestions();
})();
