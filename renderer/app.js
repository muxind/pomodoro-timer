// ========== 番茄钟核心逻辑 ==========

// --- 常量与配置 ---
const MODES = {
  work:      { label: '专注',   icon: '🍅', minutes: 25, color: 'mode-work' },
  shortBreak: { label: '短休息', icon: '☕', minutes: 5,  color: 'mode-shortBreak' },
  longBreak:  { label: '长休息', icon: '🌿', minutes: 15, color: 'mode-longBreak' }
};

const LONG_BREAK_INTERVAL = 4;

// --- DOM 元素 ---
const elTimerDisplay = document.getElementById('timerDisplay');
const elTimerLabel   = document.getElementById('timerLabel');
const elProgressRing = document.getElementById('progressRing');
const elBtnStart     = document.getElementById('btnStart');
const elBtnReset     = document.getElementById('btnReset');
const elSessionCount = document.getElementById('sessionCount');
const elTotalFocus   = document.getElementById('totalFocus');
const elOverlay      = document.getElementById('overlay');
const elModalTitle   = document.getElementById('modalTitle');
const elModalMessage = document.getElementById('modalMessage');
const elBtnPin       = document.getElementById('btnPin');

// 缓存子元素（避免重复 querySelector）
let elBtnStartIcon = null;
let elBtnStartText = null;
let modeTabMap = {};  // mode → DOM element

// --- 状态 ---
let currentMode = 'work';
let timeLeft = MODES[currentMode].minutes * 60; // 秒
let totalSeconds = timeLeft;
let timerInterval = null;
let isRunning = false;
let isPinned = true;
let workSessionCount = 0;     // 当前周期的番茄数
let todaySessions = 0;        // 今日完成的番茄数
let todayFocusMinutes = 0;    // 今日专注分钟数
let audioCtx = null;

// SVG 进度环周长（从元素属性计算）
let ringCircumference = 0;

// --- 初始化 ---
function init() {
  // 缓存子元素
  elBtnStartIcon = elBtnStart.querySelector('.btn-icon');
  elBtnStartText = elBtnStart.querySelector('.btn-text');

  // 缓存模式标签
  document.querySelectorAll('.mode-tab').forEach(tab => {
    modeTabMap[tab.dataset.mode] = tab;
  });

  // 从 SVG 元素计算周长
  const r = parseFloat(elProgressRing.getAttribute('r'));
  ringCircumference = 2 * Math.PI * r;
  elProgressRing.style.strokeDasharray = ringCircumference;

  // 初始 pin 状态
  elBtnPin.classList.add('active');

  loadTodayStats();
  setupEventListeners();
  updateDisplay();
  updateProgressRing();
  renderStats();
}

// --- 从 localStorage 加载今日统计 ---
function loadTodayStats() {
  const today = new Date().toDateString();
  const stored = JSON.parse(localStorage.getItem('pomodoro-stats') || '{}');

  if (stored.date === today) {
    todaySessions = stored.sessions || 0;
    todayFocusMinutes = stored.focusMinutes || 0;
  } else {
    todaySessions = 0;
    todayFocusMinutes = 0;
    saveTodayStats();
  }
}

function saveTodayStats() {
  const today = new Date().toDateString();
  localStorage.setItem('pomodoro-stats', JSON.stringify({
    date: today,
    sessions: todaySessions,
    focusMinutes: todayFocusMinutes
  }));
}

// --- 辅助函数 ---
function getNextBreakMode() {
  return workSessionCount % LONG_BREAK_INTERVAL === 0 ? 'longBreak' : 'shortBreak';
}

function updateAllUI() {
  updateDisplay();
  updateProgressRing();
  updateStartButton();
  updateTimerLabel();
}

// --- 事件监听 ---
function setupEventListeners() {
  // 模式切换
  document.querySelectorAll('.mode-tab').forEach(tab => {
    tab.addEventListener('click', () => switchMode(tab.dataset.mode));
  });

  // 开始/暂停按钮
  elBtnStart.addEventListener('click', toggleTimer);

  // 重置按钮
  elBtnReset.addEventListener('click', resetTimer);

  // 弹窗关闭
  document.getElementById('btnModalClose').addEventListener('click', closeModal);

  // 窗口控制
  document.getElementById('btnMin').addEventListener('click', () => {
    window.electronAPI?.minimizeWindow();
  });

  document.getElementById('btnClose').addEventListener('click', () => {
    window.electronAPI?.closeWindow();
  });

  elBtnPin.addEventListener('click', togglePin);

  // 键盘快捷键
  document.addEventListener('keydown', (e) => {
    if (e.code === 'Space') {
      e.preventDefault();
      toggleTimer();
    } else if (e.code === 'KeyR') {
      e.preventDefault();
      resetTimer();
    } else if (e.code === 'Digit1') {
      switchMode('work');
    } else if (e.code === 'Digit2') {
      switchMode('shortBreak');
    } else if (e.code === 'Digit3') {
      switchMode('longBreak');
    }
  });
}

// --- 模式切换 ---
function switchMode(mode) {
  if (isRunning) {
    if (!confirm('切换模式将重置当前计时，确定吗？')) return;
    stopTimer();
  }

  currentMode = mode;
  timeLeft = MODES[mode].minutes * 60;
  totalSeconds = timeLeft;

  // 更新 tab 样式
  Object.values(modeTabMap).forEach(t => t.classList.remove('active'));
  modeTabMap[mode].classList.add('active');

  // 更新进度环颜色
  elProgressRing.className = 'ring-progress ' + MODES[mode].color;

  updateAllUI();
}

// --- 计时器控制 ---
function toggleTimer() {
  if (isRunning) {
    stopTimer();
    updateStartButton();
    updateTimerLabel();
  } else {
    startTimer();
  }
}

function startTimer() {
  if (timeLeft <= 0) {
    resetTimer();
  }

  isRunning = true;

  timerInterval = setInterval(() => {
    timeLeft--;
    updateDisplay();
    updateProgressRing();

    if (timeLeft <= 0) {
      completeTimer();
    }
  }, 1000);

  updateStartButton();
  updateTimerLabel();
}

function stopTimer() {
  isRunning = false;
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
}

function resetTimer() {
  stopTimer();
  timeLeft = MODES[currentMode].minutes * 60;
  totalSeconds = timeLeft;
  updateAllUI();
}

// --- 计时完成 ---
function completeTimer() {
  stopTimer();
  timeLeft = 0;
  updateDisplay();
  updateProgressRing();
  playSound();
  showNotification();

  if (currentMode === 'work') {
    workSessionCount++;
    todaySessions++;
    todayFocusMinutes += MODES.work.minutes;
    saveTodayStats();
    renderStats();

    showCompletionModal('work', getNextBreakMode());
  } else {
    showCompletionModal('break', null);
  }

  updateStartButton();
}

// --- 完成弹窗 ---
function showCompletionModal(type, nextMode) {
  if (type === 'work') {
    elModalTitle.textContent = '太棒了！🎉';
    const nextLabel = nextMode === 'longBreak' ? '长休息' : '短休息';
    elModalMessage.textContent = `一个番茄钟完成！\n休息一下吧，进入${nextLabel}~`;
  } else {
    elModalTitle.textContent = '休息结束！☀️';
    elModalMessage.textContent = '准备好开始新的番茄钟了吗？';
  }

  elOverlay.classList.add('show');
}

function closeModal() {
  elOverlay.classList.remove('show');

  // 如果刚完成工作番茄，自动切换到休息模式
  if (currentMode === 'work' && timeLeft === 0) {
    switchMode(getNextBreakMode());
  } else if (currentMode !== 'work' && timeLeft === 0) {
    switchMode('work');
  }
}

// --- 通知 ---
function showNotification() {
  const title = currentMode === 'work' ? '番茄钟完成！🍅' : '休息结束！☀️';
  const body = currentMode === 'work'
    ? '太棒了，休息一下吧~'
    : '准备好开始新的番茄钟了吗？';

  // Electron 原生通知
  window.electronAPI?.showNotification({ title, body });

  // 浏览器通知（fallback）
  if (!window.electronAPI && 'Notification' in window && Notification.permission === 'granted') {
    new Notification(title, { body });
  }
}

// 请求浏览器通知权限
if ('Notification' in window && Notification.permission === 'default') {
  Notification.requestPermission();
}

// --- 音效（Web Audio API 生成） ---
function playSound() {
  try {
    if (!audioCtx) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }

    const now = audioCtx.currentTime;

    // 播放一段轻快的三音符旋律 (C5, E5, G5)
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, i) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.15);

      gain.gain.setValueAtTime(0, now + i * 0.15);
      gain.gain.linearRampToValueAtTime(0.3, now + i * 0.15 + 0.05);
      gain.gain.linearRampToValueAtTime(0, now + i * 0.15 + 0.3);

      osc.connect(gain);
      gain.connect(audioCtx.destination);

      osc.start(now + i * 0.15);
      osc.stop(now + i * 0.15 + 0.3);
    });
  } catch (e) {
    // 静默处理音频错误
  }
}

// --- 更新 UI ---
function updateDisplay() {
  const mins = Math.floor(timeLeft / 60);
  const secs = timeLeft % 60;
  elTimerDisplay.textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function updateProgressRing() {
  const progress = 1 - (timeLeft / totalSeconds);
  elProgressRing.style.strokeDashoffset = ringCircumference * progress;
}

function updateStartButton() {
  elBtnStart.classList.toggle('paused', isRunning);
  elBtnStartIcon.textContent = isRunning ? '⏸' : '▶';
  elBtnStartText.textContent = isRunning ? '暂停' : '开始';
}

function updateTimerLabel() {
  if (isRunning) {
    elTimerLabel.textContent = `${MODES[currentMode].icon} 正在${MODES[currentMode].label}中...`;
  } else if (timeLeft < totalSeconds) {
    elTimerLabel.textContent = '⏸ 已暂停';
  } else {
    elTimerLabel.textContent = `准备好开始${MODES[currentMode].label}了吗？`;
  }
}

function renderStats() {
  elSessionCount.textContent = todaySessions;
  elTotalFocus.textContent = todayFocusMinutes + ' 分钟';
}

// --- 窗口置顶 ---
function togglePin() {
  isPinned = !isPinned;
  elBtnPin.classList.toggle('active', isPinned);

  if (window.electronAPI) {
    window.electronAPI.setAlwaysOnTop(isPinned);
  }
}

// --- 启动 ---
init();
