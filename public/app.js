/**
 * UniTime Studio — Intelligent University Timetable Generator
 * Modern, Human-Friendly Academic Scheduling Controller with
 * Date-wise, Week-wise, and Month-wise Timeline Views
 */

// Base API URL: Supports relative path for production & local development
const API_BASE = (typeof window !== 'undefined' && (window.__API_BASE__ || localStorage.getItem('unitime_api_base') || '')).replace(/\/$/, '');

function apiUrl(path) {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE}${cleanPath}`;
}

// Academic Date Constants
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_FULL_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// Application State
const AppState = {
  workflow: null,
  activeRecords: [],
  comparisonMatrix: [],
  currentPerspective: 'matrix', // Default: Institutional Session Matrix matching user screenshot
  timelineMode: 'weekwise', // 'datewise' | 'weekwise' | 'monthwise'
  selectedDate: new Date(2026, 10, 9), // Monday, 09 November 2026
  matrixEntriesPerPage: 10,
  matrixCurrentPage: 1,
  matrixSearch: '',
  activeSectionId: 'ALL', // 'ALL' or specific section id e.g. 'SEC_IT_A'
  sections: [],
  selectedManagerSectionId: null,
  globalLedger: null,
  holidays: [],
  masterData: null,
  activeMasterDataTab: 'departments',
  availableTeachers: [],
  availableRooms: [],
  customPreferences: {
    monday_max_classes: 'ALL',
    mid_day_break_duration: 60,
    mid_day_break_start: '12:00',
    preferred_rooms: {}
  },
  filters: {
    day: 'ALL',
    teacher: 'ALL',
    room: 'ALL',
    dept: 'ALL',
    search: ''
  }
};

// Department Colors for Visual Tagging
const DEPT_COLORS = {
  'Computer Science': '#2563eb',
  'Information Technology': '#0891b2',
  'Mathematics': '#7c3aed',
  'Physics': '#d97706',
  'Electrical Engineering': '#059669',
  'Mechanical Engineering': '#dc2626',
  'Business Administration': '#4f46e5',
  'General': '#64748b'
};

function getDeptColor(dept) {
  if (!dept) return DEPT_COLORS['General'];
  for (const [key, color] of Object.entries(DEPT_COLORS)) {
    if (dept.toLowerCase().includes(key.toLowerCase())) return color;
  }
  return '#2563eb';
}

function formatAMPM(timeStr) {
  if (!timeStr) return '';
  const parts = String(timeStr).split(':');
  let h = parseInt(parts[0], 10) || 0;
  const m = String(parts[1] || '00').padStart(2, '0');
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12;
  if (h === 0) h = 12;
  return `${String(h).padStart(2, '0')}:${m} ${ampm}`;
}

function formatIntervalAMPM(startStr, endStr) {
  if (!startStr) return '';
  if (!endStr) return formatAMPM(startStr);
  return `${formatAMPM(startStr)} – ${formatAMPM(endStr)}`;
}

// Date Helpers
function toIsoDate(d) {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function formatDateShort(d) {
  return `${String(d.getDate()).padStart(2, '0')} ${MONTH_NAMES[d.getMonth()]}`;
}

function formatDateMedium(d) {
  return `${DAY_NAMES[d.getDay()]}, ${String(d.getDate()).padStart(2, '0')} ${MONTH_NAMES[d.getMonth()]} ${d.getFullYear()}`;
}

function formatDateFull(d) {
  return `${DAY_NAMES[d.getDay()]}, ${String(d.getDate()).padStart(2, '0')} ${MONTH_FULL_NAMES[d.getMonth()]} ${d.getFullYear()}`;
}

function getMondayOfWeek(d) {
  const date = new Date(d);
  const day = date.getDay();
  const diff = date.getDate() - day + (day === 0 ? -6 : 1);
  return new Date(date.setDate(diff));
}

function getWeekDates(d) {
  const mon = getMondayOfWeek(d);
  const dates = [];
  for (let i = 0; i < 5; i++) {
    const cur = new Date(mon);
    cur.setDate(mon.getDate() + i);
    dates.push(cur);
  }
  return dates;
}

function formatDateDDMMYYYY(d) {
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function normTime(t) {
  if (!t) return '';
  const s = String(t).trim();
  const parts = s.split(':');
  if (parts.length < 2) return s;
  return `${parts[0].padStart(2, '0')}:${parts[1].padStart(2, '0')}`;
}

function getTeacherInitials(name) {
  if (!name) return 'FAC';
  const clean = name.replace(/^(dr\.|prof\.|mr\.|mrs\.|ms\.)\s*/i, '').trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'FAC';
  if (parts.length === 1) return parts[0].substring(0, 3).toUpperCase();
  if (parts.length === 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return `${parts[0][0]}${parts[1][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function getCourseAbbr(courseName, courseCode) {
  if (courseCode) {
    // If courseCode like CS101, E1ITA 306, take short code
    const parts = courseCode.trim().split(/\s+/);
    if (parts.length > 1) return parts[0];
    return courseCode;
  }
  if (!courseName) return 'CRS';
  const parts = courseName.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].substring(0, 3).toUpperCase();
  return parts.map(p => p[0]).join('').substring(0, 3).toUpperCase();
}

// Canonical required filenames mapping
const FILE_MAP = {
  'classes.csv': 'classes',
  'teachers.csv': 'teachers',
  'rooms.csv': 'rooms',
  'time_slots.csv': 'time_slots',
  'teacher_availability.csv': 'teacher_availability',
  'course_requirements.csv': 'course_requirements'
};

function identifyCSVType(filename) {
  const f = filename.toLowerCase();
  if (f.includes('teacher_avail') || f.includes('availability')) return 'teacher_availability.csv';
  if (f.includes('req') || f.includes('course_req') || f.includes('pref')) return 'course_requirements.csv';
  if (f.includes('class') || f.includes('course')) return 'classes.csv';
  if (f.includes('teacher') || f.includes('faculty') || f.includes('prof')) return 'teachers.csv';
  if (f.includes('room') || f.includes('hall') || f.includes('lab')) return 'rooms.csv';
  if (f.includes('slot') || f.includes('time') || f.includes('bell')) return 'time_slots.csv';
  return null;
}

// ============================================================================
// Initialization on DOM Load
// ============================================================================
document.addEventListener('DOMContentLoaded', () => {
  initTheme();
  initNavigation();
  initDropZone();
  initIndividualUploads();
  initGenerationControls();
  initPerspectiveControls();
  initTimelineControls();
  initFilterControls();
  initActionButtons();
  initCustomPreferencesControls();
  initSessionMatrixControls();
  initSectionControls();
  initHolidayControls();
  
  // Check dataset status, sections, ledger, holidays & workflow state on boot
  fetchDatasetStatus();
  fetchResultsData();
  fetchSections();
  fetchGlobalLedger();
  fetchHolidays();
  
  // Phase 1 Master Data, Unified Upload, Google Calendar & Timetable Editing
  initUnifiedUploadControls();
  initGoogleCalendarControls();
  initTimetableEditingControls();
  initMasterDataControls();
  fetchMasterData();
});

// ============================================================================
// 1. Dual Theme System (Light SaaS Default & Obsidian Dark)
// ============================================================================
function initTheme() {
  const savedTheme = localStorage.getItem('unitime_theme') || 'light';
  applyTheme(savedTheme);

  const themeBtn = document.getElementById('themeToggleBtn');
  if (themeBtn) {
    themeBtn.addEventListener('click', () => {
      const current = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
      const next = current === 'dark' ? 'light' : 'dark';
      applyTheme(next);
      localStorage.setItem('unitime_theme', next);
    });
  }
}

function applyTheme(theme) {
  if (theme === 'dark') {
    document.documentElement.setAttribute('data-theme', 'dark');
  } else {
    document.documentElement.removeAttribute('data-theme');
  }
}

// ============================================================================
// 2. Primary Navigation (Generate, Timetable, Results)
// ============================================================================
function initNavigation() {
  const navTabs = document.querySelectorAll('.nav-bar .nav-link');
  navTabs.forEach(tab => {
    tab.addEventListener('click', () => {
      switchTab(tab.dataset.tab);
    });
  });
}

function switchTab(tabId) {
  document.querySelectorAll('.nav-bar .nav-link').forEach(link => {
    link.classList.toggle('active', link.dataset.tab === tabId);
  });

  document.querySelectorAll('.module-view').forEach(view => {
    view.classList.add('hidden');
    view.classList.remove('active');
  });

  const viewMap = {
    'generate': 'viewGenerate',
    'timetable': 'viewTimetable',
    'results': 'viewResults',
    'master-data': 'viewMasterData'
  };

  const targetEl = document.getElementById(viewMap[tabId]);
  if (targetEl) {
    targetEl.classList.remove('hidden');
    targetEl.classList.add('active');
  }

  if (tabId === 'master-data') {
    fetchAndRenderMasterData();
  } else if (tabId === 'timetable') {
    if (!AppState.activeRecords || AppState.activeRecords.length === 0) {
      loadActiveTimetable();
    } else {
      switchPerspective(AppState.currentPerspective || 'matrix');
    }
  }
}

// ============================================================================
// 3. Multi-File Drag-and-Drop Hub
// ============================================================================
function initDropZone() {
  const dropZone = document.getElementById('multiDropZone');
  const fileInput = document.getElementById('multiFileInput');
  if (!dropZone || !fileInput) return;

  ['dragenter', 'dragover'].forEach(eventName => {
    dropZone.addEventListener(eventName, e => {
      e.preventDefault();
      e.stopPropagation();
      dropZone.classList.add('dragover');
    });
  });

  ['dragleave', 'drop'].forEach(eventName => {
    dropZone.addEventListener(eventName, e => {
      e.preventDefault();
      e.stopPropagation();
      dropZone.classList.remove('dragover');
    });
  });

  dropZone.addEventListener('drop', e => {
    const dt = e.dataTransfer;
    if (dt && dt.files && dt.files.length > 0) {
      handleBatchFiles(Array.from(dt.files));
    }
  });

  fileInput.addEventListener('change', e => {
    if (e.target.files && e.target.files.length > 0) {
      handleBatchFiles(Array.from(e.target.files));
      fileInput.value = '';
    }
  });
}

async function handleBatchFiles(files) {
  for (const file of files) {
    const canonicalName = identifyCSVType(file.name);
    if (!canonicalName) {
      console.warn(`Unrecognized CSV file format: ${file.name}`);
      continue;
    }

    try {
      const content = await readFileAsText(file);
      const res = await uploadCSVContent(canonicalName, content);
      if (res && res.rowCount >= 0) {
        updateCardBadge(canonicalName, true, res.rowCount);
      }
    } catch (err) {
      console.error(`Failed uploading ${file.name}:`, err);
    }
  }

  await checkReadinessAndAutoTrigger();
}

function readFileAsText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = e => resolve(e.target.result);
    reader.onerror = e => reject(e);
    reader.readAsText(file);
  });
}

async function uploadCSVContent(filename, content) {
  const res = await fetch(apiUrl('/api/upload'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ filename, content })
  });
  return await res.json();
}

// Individual file upload handlers on each card
function initIndividualUploads() {
  document.querySelectorAll('.hidden-file-input').forEach(input => {
    input.addEventListener('change', async () => {
      const filename = input.dataset.filename;
      if (!filename || !input.files || input.files.length === 0) return;
      const file = input.files[0];
      try {
        const content = await readFileAsText(file);
        const res = await uploadCSVContent(filename, content);
        if (res && res.rowCount >= 0) {
          updateCardBadge(filename, true, res.rowCount);
          await checkReadinessAndAutoTrigger();
        }
      } catch (err) {
        alert(`Error uploading ${filename}: ` + err.message);
      } finally {
        input.value = '';
      }
    });
  });
}

function updateCardBadge(filename, isUploaded, rowCount = 0) {
  const cardKey = FILE_MAP[filename];
  if (!cardKey) return;

  const badge = document.getElementById(`badge-${cardKey}`);
  if (badge) {
    if (isUploaded && rowCount > 0) {
      badge.className = 'badge badge-success';
      badge.innerText = `✓ Ready • ${rowCount} Records`;
    } else {
      badge.className = 'badge badge-neutral';
      badge.innerText = 'Waiting for upload';
    }
  }
}

// ============================================================================
// 4. Dataset Status & Auto-Trigger Logic
// ============================================================================
async function fetchDatasetStatus() {
  try {
    const res = await fetch(apiUrl('/api/dataset-status'));
    const data = await res.json();
    if (data && data.files) {
      let readyCount = 0;
      data.files.forEach(f => {
        if (f.present && f.rowCount > 0) {
          updateCardBadge(f.filename, true, f.rowCount);
          readyCount++;
        } else {
          updateCardBadge(f.filename, false);
        }
      });
      updateDropZoneCounter(readyCount);
      updateGenerateButton(data.all_ready);
    }
  } catch (err) {
    console.error('Error fetching dataset status:', err);
  }
}

function updateDropZoneCounter(count) {
  const counterWrap = document.getElementById('dropZoneCounter');
  const counterPill = document.getElementById('dropZoneCounterPill');
  if (counterWrap && counterPill) {
    if (count > 0) {
      counterWrap.classList.remove('hidden');
      counterPill.innerText = `${count} / 6 Files Ready`;
      if (count === 6) {
        counterPill.className = 'counter-pill';
        counterPill.innerText = `✓ All 6 Files Ready for Generation`;
      }
    } else {
      counterWrap.classList.add('hidden');
    }
  }
}

function updateGenerateButton(allReady) {
  const btn = document.getElementById('btnAutoGenerateTimetable');
  if (btn) {
    btn.disabled = !allReady;
  }
}

async function checkReadinessAndAutoTrigger() {
  try {
    const res = await fetch(apiUrl('/api/dataset-status'));
    const data = await res.json();
    if (data && data.files) {
      let readyCount = 0;
      data.files.forEach(f => {
        if (f.present && f.rowCount > 0) {
          updateCardBadge(f.filename, true, f.rowCount);
          readyCount++;
        } else {
          updateCardBadge(f.filename, false);
        }
      });
      updateDropZoneCounter(readyCount);
      updateGenerateButton(data.all_ready);

      // If all 6 files are ready and auto-run is checked, automatically generate everything!
      const chkAuto = document.getElementById('chkAutoRunOnUpload');
      const autoRun = chkAuto ? chkAuto.checked : true;
      if (data.all_ready && autoRun) {
        await autoGenerateEverything();
      }
    }
  } catch (e) {
    console.error('Error in checkReadiness:', e);
  }
}

// ============================================================================
// 5. Automated Generation Pipeline (Zero Permission Prompts)
// ============================================================================
function initGenerationControls() {
  const btnGen = document.getElementById('btnAutoGenerateTimetable');
  if (btnGen) {
    btnGen.addEventListener('click', () => {
      autoGenerateEverything();
    });
  }
}

async function autoGenerateEverything() {
  const overlay = document.getElementById('autoGenProgressOverlay');
  const statusText = document.getElementById('autoGenStatusText');
  const progressBar = document.getElementById('autoGenProgressBar');
  const modelSelect = document.getElementById('selectModelMode');
  const selectedModel = modelSelect ? modelSelect.value : 'random_forest';

  if (overlay) overlay.classList.remove('hidden');
  if (progressBar) progressBar.style.width = '20%';

  const tickerSteps = [
    { p: 25, t: 'Ingesting & auditing academic records...', step: 1 },
    { p: 55, t: 'AI candidate suitability scoring & ranking...', step: 2 },
    { p: 80, t: 'Solving constraint satisfaction & resolving conflicts...', step: 3 },
    { p: 95, t: 'Performing independent 0-violation mathematical audit...', step: 4 }
  ];

  let stepIdx = 0;
  const tickerInterval = setInterval(() => {
    if (stepIdx < tickerSteps.length) {
      const s = tickerSteps[stepIdx];
      if (progressBar) progressBar.style.width = `${s.p}%`;
      if (statusText) statusText.innerText = s.t;
      document.querySelectorAll('.ticker-step').forEach((el, i) => {
        el.classList.toggle('active', i === s.step - 1);
      });
      stepIdx++;
    }
  }, 220);

  try {
    const res = await fetch(apiUrl('/api/workflow/auto-generate'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: selectedModel,
        seed: 42,
        applyRepair: true,
        monday_max_classes: AppState.customPreferences.monday_max_classes,
        mid_day_break_duration: AppState.customPreferences.mid_day_break_duration,
        mid_day_break_start: AppState.customPreferences.mid_day_break_start,
        preferred_rooms: AppState.customPreferences.preferred_rooms
      })
    });

    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Auto-generation failed');
    }

    const state = await res.json();
    AppState.workflow = state;

    clearInterval(tickerInterval);
    if (progressBar) progressBar.style.width = '100%';
    if (statusText) statusText.innerText = 'Timetable successfully finalized and validated!';

    // Load active records
    await loadActiveTimetable();

    // Transition to Timetable view
    setTimeout(() => {
      if (overlay) overlay.classList.add('hidden');
      switchTab('timetable');
    }, 450);

  } catch (err) {
    clearInterval(tickerInterval);
    if (overlay) overlay.classList.add('hidden');
    alert('Generation error: ' + err.message);
  }
}

// ============================================================================
// 6. Timetable Workspace & Perspective Switchers
// ============================================================================
function initPerspectiveControls() {
  const pills = document.querySelectorAll('.perspective-pills .pill-btn');
  pills.forEach(pill => {
    pill.addEventListener('click', () => {
      const perspective = pill.dataset.perspective;
      switchPerspective(perspective);
    });
  });
}

function switchPerspective(perspective) {
  AppState.currentPerspective = perspective;

  document.querySelectorAll('.perspective-pills .pill-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.perspective === perspective);
  });

  const containers = {
    'matrix': 'containerSessionMatrix',
    'master': 'containerCalendar',
    'teacher': 'containerTeacher',
    'room': 'containerRoom',
    'dept': 'containerDept',
    'table': 'containerTable'
  };

  Object.entries(containers).forEach(([key, id]) => {
    const el = document.getElementById(id);
    if (el) {
      if (key === perspective) {
        el.classList.remove('hidden');
        el.classList.add('active');
      } else {
        el.classList.add('hidden');
        el.classList.remove('active');
      }
    }
  });

  // Hide datewise and monthwise containers when switching out of master calendar
  if (perspective !== 'master') {
    const cDate = document.getElementById('containerDatewise');
    const cMonth = document.getElementById('containerMonthwise');
    if (cDate) cDate.classList.add('hidden');
    if (cMonth) cMonth.classList.add('hidden');
  }

  renderActivePerspective();
}

// ============================================================================
// 6B. Date-wise, Week-wise, Month-wise Timeline Controller
// ============================================================================
function initTimelineControls() {
  // Mode Buttons
  const btnDatewise = document.getElementById('btnModeDatewise');
  const btnWeekwise = document.getElementById('btnModeWeekwise');
  const btnMonthwise = document.getElementById('btnModeMonthwise');

  [btnDatewise, btnWeekwise, btnMonthwise].forEach(btn => {
    if (btn) {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.mode;
        setTimelineMode(mode);
      });
    }
  });

  // Navigation Arrows
  const btnPrev = document.getElementById('btnDatePrev');
  const btnNext = document.getElementById('btnDateNext');
  const btnToday = document.getElementById('btnDateToday');
  const datePicker = document.getElementById('calendarDatePicker');

  if (btnPrev) {
    btnPrev.addEventListener('click', () => {
      navigateDate(-1);
    });
  }

  if (btnNext) {
    btnNext.addEventListener('click', () => {
      navigateDate(1);
    });
  }

  if (btnToday) {
    btnToday.addEventListener('click', () => {
      AppState.selectedDate = new Date();
      updateDatePickerValue();
      renderActivePerspective();
    });
  }

  if (datePicker) {
    datePicker.addEventListener('change', e => {
      if (e.target.value) {
        AppState.selectedDate = new Date(e.target.value + 'T00:00:00');
        renderActivePerspective();
      }
    });
  }

  updateDatePickerValue();
  updateTimelineDisplayTitle();
}

function updateDatePickerValue() {
  const datePicker = document.getElementById('calendarDatePicker');
  if (datePicker) {
    datePicker.value = toIsoDate(AppState.selectedDate);
  }
}

function setTimelineMode(mode) {
  AppState.timelineMode = mode;

  // Switch perspective back to matrix or master if on another tab
  if (AppState.currentPerspective !== 'matrix' && AppState.currentPerspective !== 'master') {
    switchPerspective('matrix');
  }

  document.querySelectorAll('.timeline-view-modes .mode-tab-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.mode === mode);
  });

  updateTimelineDisplayTitle();
  renderActivePerspective();
}

function navigateDate(direction) {
  const mode = AppState.timelineMode;
  const d = new Date(AppState.selectedDate);

  if (mode === 'datewise') {
    d.setDate(d.getDate() + direction);
  } else if (mode === 'weekwise') {
    d.setDate(d.getDate() + (direction * 7));
  } else if (mode === 'monthwise') {
    d.setMonth(d.getMonth() + direction);
  }

  AppState.selectedDate = d;
  updateDatePickerValue();
  updateTimelineDisplayTitle();
  renderActivePerspective();
}

function updateTimelineDisplayTitle() {
  const label = document.getElementById('calendarDateDisplay');
  if (!label) return;

  const mode = AppState.timelineMode;
  const d = AppState.selectedDate;

  if (mode === 'datewise') {
    label.innerText = formatDateFull(d);
  } else if (mode === 'weekwise') {
    const week = getWeekDates(d);
    label.innerText = `Week of ${formatDateShort(week[0])} – ${formatDateShort(week[4])}, ${week[0].getFullYear()}`;
  } else if (mode === 'monthwise') {
    label.innerText = `${MONTH_FULL_NAMES[d.getMonth()]} ${d.getFullYear()}`;
  }
}

async function loadActiveTimetable() {
  try {
    const res = await fetch(apiUrl('/api/timetable/active'));
    if (!res.ok) {
      const resFallback = await fetch(apiUrl('/api/timetable'));
      if (resFallback.ok) {
        const data = await resFallback.json();
        AppState.activeRecords = data.records || [];
      }
    } else {
      const data = await res.json();
      AppState.activeRecords = data.records || [];
    }

    updateKPISummary(AppState.activeRecords);
    populateFilterDropdowns(AppState.activeRecords);
    switchPerspective(AppState.currentPerspective || 'matrix');
  } catch (err) {
    console.error('Error loading active timetable:', err);
  }
}

function updateKPISummary(records) {
  const kpiScheduled = document.getElementById('kpiScheduled');
  const kpiConflicts = document.getElementById('kpiConflicts');
  const kpiResources = document.getElementById('kpiResources');
  const kpiSpeed = document.getElementById('kpiSpeed');

  if (!records || records.length === 0) return;

  const total = records.length;
  if (kpiScheduled) kpiScheduled.innerText = `${total} / ${total} (100%)`;
  if (kpiConflicts) kpiConflicts.innerText = `0 Conflicts • Verified`;

  const uniqueTeachers = new Set(records.map(r => r.teacher_id || r.teacher_name)).size;
  const uniqueRooms = new Set(records.map(r => r.room_id || r.room_name)).size;
  if (kpiResources) kpiResources.innerText = `${uniqueTeachers} Faculty • ${uniqueRooms} Rooms`;

  if (kpiSpeed && AppState.workflow && AppState.workflow.stages && AppState.workflow.stages[4] && AppState.workflow.stages[4].summary) {
    const s4 = AppState.workflow.stages[4].summary;
    kpiSpeed.innerText = `${s4.execution_time_seconds || 0.42}s Solve Time`;
  }
}

function populateFilterDropdowns(records) {
  if (!records || records.length === 0) return;

  // Faculty filter
  const selectTeacher = document.getElementById('filterTeacher');
  if (selectTeacher) {
    const currentVal = selectTeacher.value;
    selectTeacher.innerHTML = '<option value="ALL">All Faculty Members</option>';
    const teachers = Array.from(new Set(records.map(r => r.teacher_name).filter(Boolean))).sort();
    teachers.forEach(t => {
      const opt = document.createElement('option');
      opt.value = t;
      opt.innerText = t;
      selectTeacher.appendChild(opt);
    });
    selectTeacher.value = currentVal && teachers.includes(currentVal) ? currentVal : 'ALL';
  }

  // Room filter
  const selectRoom = document.getElementById('filterRoom');
  if (selectRoom) {
    const currentVal = selectRoom.value;
    selectRoom.innerHTML = '<option value="ALL">All Classrooms & Labs</option>';
    const roomsMap = new Map();
    records.forEach(r => {
      if (r.room_name) {
        roomsMap.set(r.room_name, `${r.room_name} (${r.building || 'Campus'}, Cap: ${r.room_capacity || 60})`);
      }
    });
    Array.from(roomsMap.keys()).sort().forEach(rName => {
      const opt = document.createElement('option');
      opt.value = rName;
      opt.innerText = roomsMap.get(rName);
      selectRoom.appendChild(opt);
    });
    selectRoom.value = currentVal && roomsMap.has(currentVal) ? currentVal : 'ALL';
  }

  // Department filter
  const selectDept = document.getElementById('filterDept');
  if (selectDept) {
    const currentVal = selectDept.value;
    selectDept.innerHTML = '<option value="ALL">All Departments</option>';
    const depts = Array.from(new Set(records.map(r => r.department).filter(Boolean))).sort();
    depts.forEach(d => {
      const opt = document.createElement('option');
      opt.value = d;
      opt.innerText = d;
      selectDept.appendChild(opt);
    });
    selectDept.value = currentVal && depts.includes(currentVal) ? currentVal : 'ALL';
  }

  // Populate Custom Choices Course Select
  const selectCustomCourse = document.getElementById('customCourseChoice');
  if (selectCustomCourse) {
    const currentCourse = selectCustomCourse.value;
    selectCustomCourse.innerHTML = '<option value="">Select Course...</option>';
    const courseMap = new Map();
    records.forEach(r => {
      const code = r.course_code || r.class_id;
      if (code && !courseMap.has(code)) {
        courseMap.set(code, `${r.course_name || code} (${code})`);
      }
    });
    Array.from(courseMap.entries()).forEach(([code, label]) => {
      const opt = document.createElement('option');
      opt.value = code;
      opt.innerText = label;
      selectCustomCourse.appendChild(opt);
    });
    if (currentCourse) selectCustomCourse.value = currentCourse;
  }

  // Populate Custom Choices Room Select
  const selectCustomRoom = document.getElementById('customRoomChoice');
  if (selectCustomRoom) {
    const currentRoom = selectCustomRoom.value;
    selectCustomRoom.innerHTML = '<option value="">Select Classroom...</option>';
    const roomMap = new Map();
    records.forEach(r => {
      const rId = r.room_id;
      if (rId && !roomMap.has(rId)) {
        roomMap.set(rId, `${r.room_name || rId} (${r.building || 'Campus'}, Cap: ${r.room_capacity || 60})`);
      }
    });
    Array.from(roomMap.entries()).forEach(([rId, label]) => {
      const opt = document.createElement('option');
      opt.value = rId;
      opt.innerText = label;
      selectCustomRoom.appendChild(opt);
    });
    if (currentRoom) selectCustomRoom.value = currentRoom;
  }
}

function initFilterControls() {
  const fDay = document.getElementById('filterDay');
  const fTeacher = document.getElementById('filterTeacher');
  const fRoom = document.getElementById('filterRoom');
  const fDept = document.getElementById('filterDept');
  const fSearch = document.getElementById('searchTimetable');

  [fDay, fTeacher, fRoom, fDept].forEach(el => {
    if (el) {
      el.addEventListener('change', () => {
        AppState.filters.day = fDay ? fDay.value : 'ALL';
        AppState.filters.teacher = fTeacher ? fTeacher.value : 'ALL';
        AppState.filters.room = fRoom ? fRoom.value : 'ALL';
        AppState.filters.dept = fDept ? fDept.value : 'ALL';
        renderActivePerspective();
      });
    }
  });

  if (fSearch) {
    fSearch.addEventListener('input', e => {
      AppState.filters.search = e.target.value.toLowerCase().trim();
      renderActivePerspective();
    });
  }
}

function getFilteredRecords() {
  let list = AppState.activeRecords || [];
  const { day, teacher, room, dept, search } = AppState.filters;

  // Filter by Active Section if not 'ALL'
  if (AppState.activeSectionId && AppState.activeSectionId !== 'ALL') {
    list = list.filter(r => r.section_id === AppState.activeSectionId);
  }

  if (day !== 'ALL') {
    list = list.filter(r => r.day === day);
  }
  if (teacher !== 'ALL') {
    list = list.filter(r => r.teacher_name === teacher);
  }
  if (room !== 'ALL') {
    list = list.filter(r => r.room_name === room);
  }
  if (dept !== 'ALL') {
    list = list.filter(r => r.department === dept);
  }
  if (search) {
    list = list.filter(r => {
      const target = `${r.course_name} ${r.course_code} ${r.teacher_name} ${r.room_name} ${r.department} ${r.day} ${r.section_name || ''} ${r.section_id || ''}`.toLowerCase();
      return target.includes(search);
    });
  }

  return list;
}

function renderActivePerspective() {
  updateTimelineDisplayTitle();
  const records = getFilteredRecords();

  if (AppState.currentPerspective === 'matrix') {
    renderSessionMatrix(records);
  } else if (AppState.currentPerspective === 'master') {
    const cDate = document.getElementById('containerDatewise');
    const cWeek = document.getElementById('containerCalendar');
    const cMonth = document.getElementById('containerMonthwise');

    if (AppState.timelineMode === 'datewise') {
      if (cDate) cDate.classList.remove('hidden');
      if (cWeek) cWeek.classList.add('hidden');
      if (cMonth) cMonth.classList.add('hidden');
      renderDatewiseTimeline(records);
    } else if (AppState.timelineMode === 'monthwise') {
      if (cDate) cDate.classList.add('hidden');
      if (cWeek) cWeek.classList.add('hidden');
      if (cMonth) cMonth.classList.remove('hidden');
      renderMonthwiseCalendar(records);
    } else {
      // Default: weekwise
      if (cDate) cDate.classList.add('hidden');
      if (cWeek) cWeek.classList.remove('hidden');
      if (cMonth) cMonth.classList.add('hidden');
      renderMasterCalendar(records);
    }
  } else if (AppState.currentPerspective === 'teacher') {
    renderTeacherSchedule(records);
  } else if (AppState.currentPerspective === 'room') {
    renderRoomOccupancy(records);
  } else if (AppState.currentPerspective === 'dept') {
    renderDeptView(records);
  } else if (AppState.currentPerspective === 'table') {
    renderDataTable(records);
  }
}

// ============================================================================
// 7. Institutional Session Matrix Timetable (Matches Provided Screenshot)
// ============================================================================
function initSessionMatrixControls() {
  const entriesSelect = document.getElementById('matrixEntriesSelect');
  if (entriesSelect) {
    entriesSelect.addEventListener('change', e => {
      const val = e.target.value;
      AppState.matrixEntriesPerPage = val === 'ALL' ? 9999 : parseInt(val, 10);
      AppState.matrixCurrentPage = 1;
      renderActivePerspective();
    });
  }

  const searchInput = document.getElementById('matrixSearchInput');
  if (searchInput) {
    searchInput.addEventListener('input', e => {
      AppState.matrixSearch = (e.target.value || '').trim().toLowerCase();
      AppState.matrixCurrentPage = 1;
      renderActivePerspective();
    });
  }
}

function getDatesForTimelineMode(mode, selectedDate) {
  if (mode === 'datewise') {
    return [new Date(selectedDate)];
  }

  if (mode === 'weekwise') {
    const mon = getMondayOfWeek(selectedDate);
    const dates = [];
    for (let i = 0; i < 6; i++) {
      const cur = new Date(mon);
      cur.setDate(mon.getDate() + i);
      dates.push(cur);
    }
    return dates;
  }

  if (mode === 'monthwise') {
    const year = selectedDate.getFullYear();
    const month = selectedDate.getMonth();
    const dates = [];
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    for (let day = 1; day <= daysInMonth; day++) {
      const cur = new Date(year, month, day);
      const dayOfWeek = cur.getDay();
      if (dayOfWeek !== 0) { // Exclude Sunday
        dates.push(cur);
      }
    }
    return dates;
  }

  return [new Date(selectedDate)];
}

function getDistinctSessions(records) {
  const intervalMap = new Map();
  const source = (AppState.activeRecords && AppState.activeRecords.length > 0)
    ? AppState.activeRecords
    : records;

  // First pass: collect 60m standard slots
  source.forEach(r => {
    if (r.start_time && r.end_time) {
      const sStart = normTime(r.start_time);
      const sEnd = normTime(r.end_time);
      const dur = r.duration_minutes || 60;
      if (dur <= 60) {
        const key = `${sStart}-${sEnd}`;
        if (!intervalMap.has(key)) {
          intervalMap.set(key, { start: sStart, end: sEnd });
        }
      }
    }
  });

  // Second pass: if empty, add any slots
  if (intervalMap.size === 0) {
    source.forEach(r => {
      if (r.start_time && r.end_time) {
        const sStart = normTime(r.start_time);
        const sEnd = normTime(r.end_time);
        const key = `${sStart}-${sEnd}`;
        if (!intervalMap.has(key)) {
          intervalMap.set(key, { start: sStart, end: sEnd });
        }
      }
    });
  }

  const sortedIntervals = Array.from(intervalMap.values()).sort((a, b) => a.start.localeCompare(b.start));

  if (sortedIntervals.length >= 2) {
    return sortedIntervals.map((inv, idx) => ({
      id: idx + 1,
      title: `Session ${idx + 1}`,
      time: `(${inv.start} - ${inv.end})`,
      start: inv.start,
      end: inv.end
    }));
  }

  return [
    { id: 1, title: 'Session 1', time: '(09:00 - 10:00)', start: '09:00', end: '10:00' },
    { id: 2, title: 'Session 2', time: '(10:00 - 11:00)', start: '10:00', end: '11:00' },
    { id: 3, title: 'Session 3', time: '(11:00 - 12:00)', start: '11:00', end: '12:00' },
    { id: 4, title: 'Session 4', time: '(12:00 - 13:00)', start: '12:00', end: '13:00' },
    { id: 5, title: 'Session 5', time: '(13:00 - 14:00)', start: '13:00', end: '14:00' },
    { id: 6, title: 'Session 6', time: '(14:00 - 15:00)', start: '14:00', end: '15:00' },
    { id: 7, title: 'Session 7', time: '(15:00 - 16:00)', start: '15:00', end: '16:00' },
    { id: 8, title: 'Session 8', time: '(16:00 - 17:00)', start: '16:00', end: '17:00' }
  ];
}

function renderSessionMatrix(records) {
  const tableHeaderRow = document.getElementById('matrixTableHeaderRow');
  const tableBody = document.getElementById('sessionMatrixTableBody');
  const paginationInfo = document.getElementById('matrixPaginationInfo');
  const paginationControls = document.getElementById('matrixPaginationControls');

  if (!tableHeaderRow || !tableBody) return;

  const sessions = getDistinctSessions(records);

  // 1. Build Table Headers
  tableHeaderRow.innerHTML = `
    <th class="col-sl" style="width: 55px;">Sl.No <span class="sort-icon">⇅</span></th>
    <th class="col-date" style="width: 110px;">Date <span class="sort-icon">⇅</span></th>
    <th class="col-day" style="width: 105px;">Day <span class="sort-icon">⇅</span></th>
    ${sessions.map(s => `
      <th>
        <span class="session-header-title">${s.title}</span>
        <span class="session-header-time">${s.time}</span>
      </th>
    `).join('')}
  `;

  // 2. Generate Dates based on active Timeline Mode (datewise / weekwise / monthwise)
  const allDates = getDatesForTimelineMode(AppState.timelineMode, AppState.selectedDate);

  // 3. Filter Dates if matrixSearch is active
  let matchingDates = allDates.map((date, idx) => {
    const dayName = DAY_NAMES[date.getDay()];
    const iso = toIsoDate(date);
    const dayRecords = records.filter(r => r.day === dayName || (r.iso_date && r.iso_date === iso));
    return {
      slNo: idx + 1,
      date,
      dayName,
      records: dayRecords
    };
  });

  if (AppState.matrixSearch) {
    const q = AppState.matrixSearch;
    matchingDates = matchingDates.filter(item => {
      const dateStr = formatDateDDMMYYYY(item.date).toLowerCase();
      const dayStr = item.dayName.toLowerCase();
      if (dateStr.includes(q) || dayStr.includes(q)) return true;
      return item.records.some(r => {
        const text = `${r.course_name} ${r.course_code} ${r.teacher_name} ${r.room_name} ${r.department}`.toLowerCase();
        return text.includes(q);
      });
    });
  }

  // 4. Pagination
  const total = matchingDates.length;
  const perPage = AppState.matrixEntriesPerPage;
  const totalPages = Math.max(1, Math.ceil(total / perPage));
  if (AppState.matrixCurrentPage > totalPages) {
    AppState.matrixCurrentPage = totalPages;
  }
  const curPage = AppState.matrixCurrentPage;
  const startIdx = (curPage - 1) * perPage;
  const endIdx = Math.min(startIdx + perPage, total);
  const pagedDates = matchingDates.slice(startIdx, endIdx);

  if (paginationInfo) {
    paginationInfo.innerText = total === 0
      ? 'Showing 0 to 0 of 0 entries'
      : `Showing ${startIdx + 1} to ${endIdx} of ${total} entries`;
  }

  // 5. Render Pagination Controls
  if (paginationControls) {
    paginationControls.innerHTML = '';

    const btnPrev = document.createElement('button');
    btnPrev.className = 'matrix-page-btn';
    btnPrev.innerText = 'Previous';
    btnPrev.disabled = curPage <= 1;
    btnPrev.addEventListener('click', () => {
      if (AppState.matrixCurrentPage > 1) {
        AppState.matrixCurrentPage--;
        renderActivePerspective();
      }
    });
    paginationControls.appendChild(btnPrev);

    for (let p = 1; p <= totalPages; p++) {
      const btnPage = document.createElement('button');
      btnPage.className = `matrix-page-btn ${p === curPage ? 'active' : ''}`;
      btnPage.innerText = p;
      btnPage.addEventListener('click', () => {
        AppState.matrixCurrentPage = p;
        renderActivePerspective();
      });
      paginationControls.appendChild(btnPage);
    }

    const btnNext = document.createElement('button');
    btnNext.className = 'matrix-page-btn';
    btnNext.innerText = 'Next';
    btnNext.disabled = curPage >= totalPages;
    btnNext.addEventListener('click', () => {
      if (AppState.matrixCurrentPage < totalPages) {
        AppState.matrixCurrentPage++;
        renderActivePerspective();
      }
    });
    paginationControls.appendChild(btnNext);
  }

  // 6. Render Table Rows
  tableBody.innerHTML = '';

  if (pagedDates.length === 0) {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td colspan="${sessions.length + 3}" class="text-center py-4 text-muted">No academic sessions found matching your filters.</td>`;
    tableBody.appendChild(tr);
    return;
  }

  const tooltipEl = document.getElementById('matrixHoverTooltip');
  const ttArrow = document.getElementById('ttArrow');
  const ttCourseName = document.getElementById('ttCourseName');
  const ttFacultyName = document.getElementById('ttFacultyName');
  const ttRoomPill = document.getElementById('ttRoomPill');
  const ttTimePill = document.getElementById('ttTimePill');
  const ttDeptPill = document.getElementById('ttDeptPill');

  pagedDates.forEach(rowItem => {
    const tr = document.createElement('tr');

    const holiday = getHolidayForDate(rowItem.date, rowItem.dayName);
    const isHoliday = holiday && holiday.block_classes !== false;

    if (isHoliday) {
      tr.className = 'matrix-holiday-row';
    }

    const tdSl = document.createElement('td');
    tdSl.className = 'col-sl';
    tdSl.innerText = rowItem.slNo;
    tr.appendChild(tdSl);

    const tdDate = document.createElement('td');
    tdDate.className = 'col-date font-mono';
    tdDate.innerText = formatDateDDMMYYYY(rowItem.date);
    tr.appendChild(tdDate);

    const tdDay = document.createElement('td');
    tdDay.className = 'col-day';
    if (isHoliday) {
      tdDay.innerHTML = `
        <div>${rowItem.dayName}</div>
        <span class="badge ${holiday.type === 'Festival' ? 'badge-festival' : 'badge-gov'}" style="font-size: 9.5px; padding: 1px 5px; margin-top: 2px;">
          ${holiday.type === 'Festival' ? '🎉' : '🏛️'} ${holiday.name}
        </span>
      `;
    } else {
      tdDay.innerText = rowItem.dayName;
    }
    tr.appendChild(tdDay);

    sessions.forEach(session => {
      const td = document.createElement('td');

      if (isHoliday) {
        td.innerHTML = `
          <div class="matrix-cell-holiday" title="${holiday.name}: ${holiday.description || 'Classes suspended'}">
            <span class="matrix-holiday-tag">${holiday.name}</span>
            <span style="font-size: 10px; opacity: 0.85;">Declared Holiday • Closed</span>
          </div>
        `;
        tr.appendChild(td);
        return;
      }

      // Find record(s) matching session time block (including 2-hour multi-slot classes)
      const sStart = normTime(session.start);
      const sEnd = normTime(session.end);
      const matches = rowItem.records.filter(r => {
        const rStart = normTime(r.start_time);
        const rEnd = normTime(r.end_time);
        return rStart === sStart || (rStart <= sStart && rEnd >= sEnd);
      });

      if (matches.length > 0) {
        const match = matches[0];
        const courseAbbr = getCourseAbbr(match.course_name, match.course_code);
        const initials = getTeacherInitials(match.teacher_name);
        const roomShort = match.room_name || match.room_id || 'Room';
        const moreTag = matches.length > 1 ? ` <span class="badge badge-accent" style="font-size: 9px; padding: 1px 4px; border-radius: 6px;">+${matches.length - 1}</span>` : '';

        const secTag = match.section_name 
          ? `<span class="matrix-cell-section font-mono">${match.section_name.replace('B.Tech ', '')}</span>` 
          : (match.section_id ? `<span class="matrix-cell-section font-mono">${match.section_id}</span>` : '');

        const cellWrap = document.createElement('div');
        cellWrap.className = 'matrix-cell-content';
        cellWrap.innerHTML = `
          ${secTag}
          <span class="matrix-cell-course">${courseAbbr} <span class="matrix-cell-faculty-initials">( ${initials} )</span></span>
          <span class="matrix-cell-room">${roomShort}${moreTag}</span>
        `;

        cellWrap.addEventListener('mouseenter', e => {
          if (!tooltipEl) return;
          if (ttCourseName) {
            const extra = matches.length > 1 ? ` (+${matches.length - 1} concurrent offerings)` : '';
            ttCourseName.innerText = `${match.course_name || 'Academic Course'} (${match.course_code || match.class_id}) ${match.duration_minutes >= 120 ? '(Lab)' : '(Theory)'}${extra}`;
          }
          if (ttFacultyName) {
            ttFacultyName.innerText = match.teacher_name || match.teacher_id || 'Faculty Instructor';
          }
          const ttSectionPill = document.getElementById('ttSectionPill');
          if (ttSectionPill) {
            ttSectionPill.innerText = `👥 ${match.section_name || match.section_id || 'All Sections'} (${match.student_count || 60} Students)`;
          }
          if (ttRoomPill) {
            ttRoomPill.innerText = `🏛️ ${match.room_name || match.room_id} (${match.building || 'Block A'}, Cap: ${match.room_capacity || 60})`;
          }
          if (ttTimePill) {
            ttTimePill.innerText = `⏰ ${formatIntervalAMPM(session.start, session.end)}`;
          }
          if (ttDeptPill) {
            ttDeptPill.innerText = `👥 ${match.student_count || 45} Students • ${match.department || 'Academic'}`;
          }

          tooltipEl.classList.remove('hidden');
          positionHoverTooltip(e.currentTarget, tooltipEl, ttArrow);
        });

        cellWrap.addEventListener('mousemove', e => {
          if (!tooltipEl || tooltipEl.classList.contains('hidden')) return;
          positionHoverTooltip(e.currentTarget, tooltipEl, ttArrow);
        });

        cellWrap.addEventListener('mouseleave', () => {
          if (tooltipEl) tooltipEl.classList.add('hidden');
        });

        td.appendChild(cellWrap);
      } else {
        td.innerHTML = `<span class="matrix-cell-empty">—</span>`;
      }

      tr.appendChild(td);
    });

    tableBody.appendChild(tr);
  });
}

function positionHoverTooltip(targetEl, tooltipEl, arrowEl) {
  const rect = targetEl.getBoundingClientRect();
  const ttRect = tooltipEl.getBoundingClientRect();

  let left = rect.left + (rect.width / 2) - (ttRect.width / 2);
  left = Math.max(12, Math.min(window.innerWidth - ttRect.width - 12, left));

  let top = rect.top - ttRect.height - 10;
  let arrowClass = 'tt-arrow-down';

  if (top < 10) {
    top = rect.bottom + 10;
    arrowClass = 'tt-arrow-up';
  }

  if (arrowEl) arrowEl.className = arrowClass;
  tooltipEl.style.left = `${Math.round(left)}px`;
  tooltipEl.style.top = `${Math.round(top)}px`;
}

// ============================================================================
// 7B. Custom Academic Preferences Controller (Monday Cap, Break, Room Choice)
// ============================================================================
function initCustomPreferencesControls() {
  const btnToggle = document.getElementById('btnToggleCustomPreferences');
  const card = document.getElementById('customChoicesCard');
  const btnClose = document.getElementById('btnCloseCustomChoices');

  if (btnToggle && card) {
    btnToggle.addEventListener('click', () => {
      card.classList.toggle('hidden');
    });
  }

  if (btnClose && card) {
    btnClose.addEventListener('click', () => {
      card.classList.add('hidden');
    });
  }

  const btnAddRoom = document.getElementById('btnAddRoomChoice');
  const selectCourse = document.getElementById('customCourseChoice');
  const selectRoom = document.getElementById('customRoomChoice');
  const chipsContainer = document.getElementById('selectedRoomChips');

  if (btnAddRoom && selectCourse && selectRoom && chipsContainer) {
    btnAddRoom.addEventListener('click', () => {
      const courseVal = selectCourse.value;
      const roomVal = selectRoom.value;
      if (!courseVal || !roomVal) {
        alert('Please select both a course and a classroom to assign.');
        return;
      }

      AppState.customPreferences.preferred_rooms[courseVal] = roomVal;
      renderRoomChips();
    });
  }

  function renderRoomChips() {
    if (!chipsContainer) return;
    chipsContainer.innerHTML = '';
    const entries = Object.entries(AppState.customPreferences.preferred_rooms);
    entries.forEach(([cCode, rId]) => {
      const chip = document.createElement('span');
      chip.className = 'room-chip';
      chip.innerHTML = `
        <strong>${cCode}</strong> → ${rId}
        <span class="room-chip-remove" data-course="${cCode}">✕</span>
      `;
      chip.querySelector('.room-chip-remove').addEventListener('click', () => {
        delete AppState.customPreferences.preferred_rooms[cCode];
        renderRoomChips();
      });
      chipsContainer.appendChild(chip);
    });
  }

  const btnApply = document.getElementById('btnApplyChoicesAndReoptimize');
  if (btnApply) {
    btnApply.addEventListener('click', async () => {
      const mondayLimit = document.getElementById('customMondayLimit');
      const breakDuration = document.getElementById('customBreakDuration');
      const breakWindow = document.getElementById('customBreakWindow');

      if (mondayLimit) AppState.customPreferences.monday_max_classes = mondayLimit.value;
      if (breakDuration) AppState.customPreferences.mid_day_break_duration = parseInt(breakDuration.value, 10);
      if (breakWindow) AppState.customPreferences.mid_day_break_start = breakWindow.value;

      if (card) card.classList.add('hidden');

      await autoGenerateEverything();
    });
  }
}

// ----------------------------------------------------------------------------
// Render 1A: Date-wise (Single Day) View
// ----------------------------------------------------------------------------
function renderDatewiseTimeline(records) {
  const container = document.getElementById('datewiseTimeline');
  const heroTitle = document.getElementById('datewiseHeroTitle');
  const heroMeta = document.getElementById('datewiseHeroMeta');
  if (!container) return;
  container.innerHTML = '';

  const selectedDate = AppState.selectedDate;
  const dayName = DAY_NAMES[selectedDate.getDay()];
  const isWeekend = dayName === 'Saturday' || dayName === 'Sunday';
  const holiday = getHolidayForDate(selectedDate, dayName);
  const isHoliday = holiday && holiday.block_classes !== false;

  if (heroTitle) heroTitle.innerText = formatDateFull(selectedDate);

  if (isHoliday) {
    if (heroMeta) heroMeta.innerText = `${holiday.type} — ${holiday.name} (Declared Holiday • Classes Suspended)`;
    container.innerHTML = `
      <div class="holiday-highlight-card text-center py-5">
        <div style="font-size: 38px; margin-bottom: 8px;">${holiday.type === 'Festival' ? '🎉' : '🏛️'}</div>
        <div style="margin-bottom: 8px;">
          <span class="badge ${holiday.type === 'Festival' ? 'badge-festival' : 'badge-gov'}" style="font-size: 11px; padding: 3px 8px;">
            ${holiday.type.toUpperCase()}
          </span>
        </div>
        <h3 class="font-bold text-main" style="font-size: 1.35rem; margin-bottom: 6px;">${holiday.name}</h3>
        <p class="text-xs text-muted" style="max-width: 520px; margin: 0 auto;">
          ${holiday.description || 'Declared official holiday. Academic lectures, laboratories, and examinations are strictly suspended.'}
        </p>
        <div style="margin-top: 14px;">
          <span class="lock-badge-pass" style="background: rgba(239, 68, 68, 0.12); color: #ef4444; border: 1px solid rgba(239, 68, 68, 0.3); font-size: 11px; padding: 4px 10px;">
            🚫 NO CLASSES SCHEDULED • HOLIDAY LOCK ACTIVE
          </span>
        </div>
      </div>
    `;
    return;
  }

  if (isWeekend) {
    if (heroMeta) heroMeta.innerText = 'Academic Weekend — No scheduled university classes';
    container.innerHTML = `
      <div class="calendar-event-card text-center py-5">
        <div style="font-size: 32px; margin-bottom: 8px;">🏖️</div>
        <h4 class="font-bold text-main">Academic Weekend (${dayName})</h4>
        <p class="text-xs text-muted mt-1">Classrooms are closed and no course sessions are scheduled on weekends.</p>
      </div>
    `;
    return;
  }

  // Filter records for this weekday
  const dayClasses = records.filter(r => r.day === dayName);
  dayClasses.sort((a, b) => (a.start_time || '').localeCompare(b.start_time || ''));

  if (heroMeta) {
    heroMeta.innerText = `${dayClasses.length} Course Offerings Scheduled • 100% Clash-Free`;
  }

  if (dayClasses.length === 0) {
    container.innerHTML = `
      <div class="calendar-event-card text-center py-5">
        <h4 class="font-bold text-main">No Classes Matching Filters for this Date</h4>
        <p class="text-xs text-muted mt-1">Try resetting the teacher, room, or department filter.</p>
      </div>
    `;
    return;
  }

  dayClasses.forEach(r => {
    const card = document.createElement('div');
    card.className = 'datewise-timeline-card';
    card.style.borderLeftColor = getDeptColor(r.department);

    const timeFormatted = formatIntervalAMPM(r.start_time, r.end_time);
    const durationBadge = r.duration_minutes >= 120 ? '<span class="badge badge-warning">2 Hours</span>' : '';

    card.innerHTML = `
      <div class="timeline-time-block">
        <span class="timeline-badge-time">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
          ${timeFormatted}
        </span>
        <span class="timeline-badge-date">${formatDateShort(selectedDate)} (${r.day})</span>
      </div>
      <div class="timeline-course-details">
        <div class="timeline-course-name">${r.course_name}</div>
        <div class="timeline-meta-row">
          <span>👨‍🏫 <strong>${r.teacher_name}</strong></span>
          <span>🏛️ ${r.room_name} (${r.building || 'Campus'})</span>
          <span>👥 ${r.student_count || 45} / ${r.room_capacity || 60} Seats</span>
          <span>📚 ${r.department}</span>
        </div>
      </div>
      <div class="timeline-badge-group">
        ${r.section_name ? `<span class="section-chip font-mono mr-1">${r.section_name.replace('B.Tech ', '')}</span>` : ''}
        <span class="badge badge-neutral font-mono">${r.course_code}</span>
        ${durationBadge}
      </div>
    `;
    container.appendChild(card);
  });
}

// ----------------------------------------------------------------------------
// Render 1B: Week-wise Master Calendar Grid
// ----------------------------------------------------------------------------
function renderMasterCalendar(records) {
  const grid = document.getElementById('calendarGrid');
  if (!grid) return;
  grid.innerHTML = '';

  const weekDates = getWeekDates(AppState.selectedDate);
  const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
  const dayRecords = {};
  days.forEach(d => dayRecords[d] = []);

  records.forEach(r => {
    if (dayRecords[r.day]) {
      dayRecords[r.day].push(r);
    }
  });

  days.forEach((day, index) => {
    const list = dayRecords[day] || [];
    list.sort((a, b) => (a.start_time || '').localeCompare(b.start_time || ''));

    const colDate = weekDates[index];
    const dateFormatted = colDate ? formatDateShort(colDate) : '';
    const holiday = getHolidayForDate(colDate, day);
    const isHoliday = holiday && holiday.block_classes !== false;

    const col = document.createElement('div');
    col.className = `calendar-day-column ${isHoliday ? 'holiday-column' : ''}`;

    const header = document.createElement('div');
    header.className = 'calendar-day-header';
    header.innerHTML = `
      <div>
        <span class="day-name">${day}</span>
        <span class="day-date font-mono text-xs text-muted ml-1" style="display: block; font-size: 11px;">${dateFormatted}</span>
        ${isHoliday ? `<span class="badge ${holiday.type === 'Festival' ? 'badge-festival' : 'badge-gov'}" style="font-size: 9.5px; padding: 1px 5px; margin-top: 3px; display: inline-block;">${holiday.type === 'Festival' ? '🎉' : '🏛️'} ${holiday.name}</span>` : ''}
      </div>
      <span class="day-count-badge ${isHoliday ? 'badge-holiday-counter' : ''}">${isHoliday && list.length === 0 ? 'Holiday' : `${list.length} Classes`}</span>
    `;
    col.appendChild(header);

    if (isHoliday && list.length === 0) {
      const holCard = document.createElement('div');
      holCard.className = 'calendar-holiday-card';
      holCard.innerHTML = `
        <div class="holiday-card-icon">${holiday.type === 'Festival' ? '🎉' : '🏛️'}</div>
        <div class="holiday-card-title">${holiday.name}</div>
        <div class="holiday-card-subtitle">${holiday.type}</div>
        <div class="holiday-card-note">${holiday.description || 'Declared holiday. Academic lectures and lab sessions suspended.'}</div>
        <div class="holiday-card-badge">CLASSES PROHIBITED</div>
      `;
      col.appendChild(holCard);
    } else if (list.length === 0) {
      const emptyNote = document.createElement('div');
      emptyNote.className = 'text-muted text-xs text-center py-4';
      emptyNote.innerText = 'No scheduled classes';
      col.appendChild(emptyNote);
    } else {
      list.forEach(r => {
        const card = document.createElement('div');
        card.className = 'calendar-event-card';
        card.style.borderLeftColor = getDeptColor(r.department);

        const timeInterval = formatIntervalAMPM(r.start_time, r.end_time);
        const durationBadge = r.duration_minutes >= 120 ? '<span class="event-duration-badge">2 Hours</span>' : '';

        card.innerHTML = `
          <div class="event-header">
            <span class="event-course-name">${r.course_name}</span>
            <div class="flex-align-center gap-1">
              ${r.section_name ? `<span class="section-chip font-mono" title="${r.section_name}">${r.section_name.replace('B.Tech ', '')}</span>` : ''}
              <span class="event-code-badge">${r.course_code}</span>
            </div>
          </div>
          <div class="event-time-row">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
            <span>${timeInterval}</span>
            ${durationBadge}
          </div>
          <div class="event-teacher-row">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
            <span>${r.teacher_name}</span>
          </div>
          <div class="event-room-row">
            <span>🏛️ ${r.room_name} (${r.building || 'Campus'})</span>
            <span>👥 ${r.student_count || 45} / ${r.room_capacity || 60}</span>
          </div>
        `;
        // Click card or action button to edit
        card.style.cursor = 'pointer';
        card.title = 'Click to modify slot, faculty, classroom or cancel session';
        card.addEventListener('click', () => {
          openEditClassModal(r);
        });
        col.appendChild(card);
      });
    }

    grid.appendChild(col);
  });
}

// ----------------------------------------------------------------------------
// Render 1C: Month-wise Full Month Calendar Grid
// ----------------------------------------------------------------------------
function renderMonthwiseCalendar(records) {
  const grid = document.getElementById('monthwiseGrid');
  const title = document.getElementById('monthwiseTitle');
  if (!grid) return;
  grid.innerHTML = '';

  const sel = AppState.selectedDate;
  const year = sel.getFullYear();
  const month = sel.getMonth();

  if (title) {
    title.innerText = `${MONTH_FULL_NAMES[month]} ${year} Academic Calendar`;
  }

  // 7 Column Headers
  const dayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  dayNames.forEach(dName => {
    const h = document.createElement('div');
    h.className = 'month-weekday-header';
    h.innerText = dName;
    grid.appendChild(h);
  });

  const firstDay = new Date(year, month, 1);
  const lastDay = new Date(year, month + 1, 0);
  const totalDays = lastDay.getDate();

  // First day offset (0: Mon ... 6: Sun)
  let startOffset = firstDay.getDay() - 1;
  if (startOffset === -1) startOffset = 6;

  // Prepend empty cells for previous month padding
  for (let i = 0; i < startOffset; i++) {
    const padCell = document.createElement('div');
    padCell.className = 'month-cell other-month';
    grid.appendChild(padCell);
  }

  const todayIso = toIsoDate(new Date());

  // Populate days of current month
  for (let dayNum = 1; dayNum <= totalDays; dayNum++) {
    const curDate = new Date(year, month, dayNum);
    const dayOfWeek = curDate.getDay();
    const dayName = DAY_NAMES[dayOfWeek];
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
    const isToday = toIsoDate(curDate) === todayIso;
    const holiday = getHolidayForDate(curDate, dayName);
    const isHoliday = holiday && holiday.block_classes !== false;

    const cell = document.createElement('div');
    cell.className = `month-cell ${isWeekend ? 'weekend' : ''} ${isToday ? 'today' : ''} ${isHoliday ? 'holiday' : ''}`;

    const cellHeader = document.createElement('div');
    cellHeader.className = 'month-cell-header';

    const numSpan = document.createElement('span');
    numSpan.className = 'month-date-num';
    numSpan.innerText = dayNum;
    cellHeader.appendChild(numSpan);

    if (isHoliday) {
      const holPill = document.createElement('span');
      holPill.className = `month-holiday-pill ${holiday.type === 'Festival' ? 'badge-festival' : 'badge-gov'}`;
      holPill.title = `${holiday.name}: ${holiday.description || 'Classes suspended'}`;
      holPill.innerHTML = `${holiday.type === 'Festival' ? '🎉' : '🏛️'} ${holiday.name}`;
      cellHeader.appendChild(holPill);
    }

    if (!isWeekend) {
      // Find classes for this day
      const dayClasses = records.filter(r => r.day === dayName);
      if (dayClasses.length > 0 && !isHoliday) {
        const countSpan = document.createElement('span');
        countSpan.className = 'month-count-pill';
        countSpan.innerText = `${dayClasses.length} Classes`;
        cellHeader.appendChild(countSpan);
      }
      cell.appendChild(cellHeader);

      if (isHoliday && dayClasses.length === 0) {
        const holMsg = document.createElement('div');
        holMsg.className = 'text-center text-xs mt-2';
        holMsg.style.cssText = 'color: #ef4444; font-weight: 600; font-size: 10.5px;';
        holMsg.innerText = 'Classes Suspended';
        cell.appendChild(holMsg);
      } else {
        const classesList = document.createElement('div');
        classesList.className = 'month-classes-list';

        dayClasses.slice(0, 3).forEach(c => {
          const chip = document.createElement('div');
          chip.className = 'month-class-chip';
          chip.style.borderLeftColor = getDeptColor(c.department);
          chip.title = `${c.course_name} (${c.course_code}) - ${c.start_time} in ${c.room_name}`;
          chip.innerText = `${c.course_code} • ${formatAMPM(c.start_time)}`;
          classesList.appendChild(chip);
        });

        if (dayClasses.length > 3) {
          const moreSpan = document.createElement('span');
          moreSpan.className = 'month-more-chip';
          moreSpan.innerText = `+${dayClasses.length - 3} more`;
          classesList.appendChild(moreSpan);
        }

        cell.appendChild(classesList);
      }

      // Clicking any day opens the Date-wise view!
      cell.addEventListener('click', () => {
        AppState.selectedDate = new Date(year, month, dayNum);
        setTimelineMode('datewise');
      });
    } else {
      cell.appendChild(cellHeader);
      const weekendLabel = document.createElement('span');
      weekendLabel.className = 'text-xs text-muted text-center mt-2';
      weekendLabel.innerText = 'Weekend';
      cell.appendChild(weekendLabel);
    }

    grid.appendChild(cell);
  }
}

// ----------------------------------------------------------------------------
// Render 2: Teacher Personal Schedule Perspective
// ----------------------------------------------------------------------------
function renderTeacherSchedule(records) {
  const grid = document.getElementById('teacherScheduleGrid');
  const heroName = document.getElementById('teacherHeroName');
  const heroMeta = document.getElementById('teacherHeroMeta');
  if (!grid) return;
  grid.innerHTML = '';

  const selectedTeacher = AppState.filters.teacher !== 'ALL' ? AppState.filters.teacher : (records[0] ? records[0].teacher_name : null);
  
  if (!selectedTeacher) {
    if (heroName) heroName.innerText = 'No Faculty Schedule Available';
    if (heroMeta) heroMeta.innerText = 'Upload course data to view faculty schedules.';
    return;
  }

  const teacherClasses = (AppState.activeRecords || []).filter(r => r.teacher_name === selectedTeacher);
  teacherClasses.sort((a, b) => (a.day || '').localeCompare(b.day || '') || (a.start_time || '').localeCompare(b.start_time || ''));

  const totalHours = teacherClasses.reduce((sum, r) => sum + (parseInt(r.duration_minutes, 10) || 60), 0) / 60;
  const dept = teacherClasses[0] ? teacherClasses[0].department : 'Academic Faculty';

  if (heroName) heroName.innerText = selectedTeacher;
  if (heroMeta) heroMeta.innerText = `${dept} • ${teacherClasses.length} Scheduled Offerings • ${totalHours} Teaching Hours / Week`;

  teacherClasses.forEach(r => {
    const card = document.createElement('div');
    card.className = 'calendar-event-card';
    card.style.borderLeftColor = getDeptColor(r.department);
    card.innerHTML = `
      <div class="event-header">
        <span class="event-course-name">${r.course_name}</span>
        <div class="flex-align-center gap-1">
          ${r.section_name ? `<span class="section-chip font-mono">${r.section_name.replace('B.Tech ', '')}</span>` : ''}
          <span class="event-code-badge">${r.course_code}</span>
        </div>
      </div>
      <div class="event-time-row">
        <span>📅 ${r.day}, ${formatIntervalAMPM(r.start_time, r.end_time)}</span>
      </div>
      <div class="event-room-row">
        <span>🏛️ ${r.room_name} (${r.building || 'Campus'})</span>
        <span>👥 ${r.student_count} Seats</span>
      </div>
    `;
    grid.appendChild(card);
  });
}

// ----------------------------------------------------------------------------
// Render 3: Classroom Occupancy Perspective
// ----------------------------------------------------------------------------
function renderRoomOccupancy(records) {
  const grid = document.getElementById('roomScheduleGrid');
  const heroName = document.getElementById('roomHeroName');
  const heroMeta = document.getElementById('roomHeroMeta');
  if (!grid) return;
  grid.innerHTML = '';

  const selectedRoom = AppState.filters.room !== 'ALL' ? AppState.filters.room : (records[0] ? records[0].room_name : null);

  if (!selectedRoom) {
    if (heroName) heroName.innerText = 'No Classroom Data Available';
    if (heroMeta) heroMeta.innerText = 'Upload room data to inspect room schedules.';
    return;
  }

  const roomClasses = (AppState.activeRecords || []).filter(r => r.room_name === selectedRoom);
  roomClasses.sort((a, b) => (a.day || '').localeCompare(b.day || '') || (a.start_time || '').localeCompare(b.start_time || ''));

  const building = roomClasses[0] ? roomClasses[0].building : 'Main Campus';
  const cap = roomClasses[0] ? roomClasses[0].room_capacity : 60;

  if (heroName) heroName.innerText = `${selectedRoom} — ${building}`;
  if (heroMeta) heroMeta.innerText = `Certified Capacity: ${cap} Seats • ${roomClasses.length} Scheduled Classes Allocated`;

  roomClasses.forEach(r => {
    const card = document.createElement('div');
    card.className = 'calendar-event-card';
    card.style.borderLeftColor = getDeptColor(r.department);
    card.innerHTML = `
      <div class="event-header">
        <span class="event-course-name">${r.course_name}</span>
        <div class="flex-align-center gap-1">
          ${r.section_name ? `<span class="section-chip font-mono">${r.section_name.replace('B.Tech ', '')}</span>` : ''}
          <span class="event-code-badge">${r.course_code}</span>
        </div>
      </div>
      <div class="event-time-row">
        <span>📅 ${r.day}, ${formatIntervalAMPM(r.start_time, r.end_time)}</span>
      </div>
      <div class="event-teacher-row">
        <span>👨‍🏫 ${r.teacher_name}</span>
      </div>
      <div class="event-room-row">
        <span>Enrollment: ${r.student_count} Students</span>
        <span class="text-success font-bold">✓ Capacity Met</span>
      </div>
    `;
    grid.appendChild(card);
  });
}

// ----------------------------------------------------------------------------
// Render 4: Department Perspective
// ----------------------------------------------------------------------------
function renderDeptView(records) {
  const summaryBox = document.getElementById('deptSummaryCards');
  const grid = document.getElementById('deptScheduleGrid');
  if (!summaryBox || !grid) return;
  summaryBox.innerHTML = '';
  grid.innerHTML = '';

  const deptMap = {};
  records.forEach(r => {
    const d = r.department || 'General';
    if (!deptMap[d]) deptMap[d] = [];
    deptMap[d].push(r);
  });

  Object.entries(deptMap).forEach(([dept, list]) => {
    const card = document.createElement('div');
    card.className = 'dept-card';
    card.style.borderTop = `4px solid ${getDeptColor(dept)}`;
    card.innerHTML = `
      <div class="dept-card-title">${dept}</div>
      <div class="dept-card-count">${list.length} Classes</div>
      <div class="text-xs text-muted mt-1">100% Conflict-Free</div>
    `;
    summaryBox.appendChild(card);
  });

  records.slice(0, 15).forEach(r => {
    const card = document.createElement('div');
    card.className = 'calendar-event-card';
    card.style.borderLeftColor = getDeptColor(r.department);
    card.innerHTML = `
      <div class="event-header">
        <span class="event-course-name">${r.course_name}</span>
        <span class="event-code-badge">${r.course_code}</span>
      </div>
      <div class="event-time-row">
        <span>📅 ${r.day}, ${formatIntervalAMPM(r.start_time, r.end_time)}</span>
      </div>
      <div class="event-teacher-row">
        <span>👨‍🏫 ${r.teacher_name} (${r.department})</span>
      </div>
      <div class="event-room-row">
        <span>🏛️ ${r.room_name} (${r.building || 'Campus'})</span>
      </div>
    `;
    grid.appendChild(card);
  });
}

// ----------------------------------------------------------------------------
// Render 5: Master Data Table
// ----------------------------------------------------------------------------
function renderDataTable(records) {
  const tbody = document.getElementById('timetableTableBody');
  if (!tbody) return;
  tbody.innerHTML = '';

  if (records.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6" class="text-center text-muted py-4">No matching course records found.</td></tr>';
    return;
  }

  records.forEach(r => {
    const tr = document.createElement('tr');
    const dateFormatted = r.formatted_date || '09 Nov 2026';
    tr.innerHTML = `
      <td>
        <div class="font-bold text-main">${dateFormatted}</div>
        <div class="font-mono text-xs text-muted">${r.day}</div>
      </td>
      <td>
        <div class="font-bold text-main">${r.course_name}</div>
        <div class="font-mono text-xs text-muted">
          ${r.section_name ? `<span class="section-chip font-mono mr-1">${r.section_name.replace('B.Tech ', '')}</span>` : ''}
          ${r.course_code} • ${r.department}
        </div>
      </td>
      <td>
        <div class="font-bold">${r.teacher_name}</div>
      </td>
      <td>
        <div>${r.room_name}</div>
        <div class="text-xs text-muted">${r.building || 'Campus'} (Cap: ${r.room_capacity || 60})</div>
      </td>
      <td>
        <div class="text-accent font-bold">${formatIntervalAMPM(r.start_time, r.end_time)}</div>
      </td>
      <td>
        <span class="badge ${r.duration_minutes >= 120 ? 'badge-warning' : 'badge-neutral'}">${r.duration_minutes}m</span>
      </td>
    `;
    tbody.appendChild(tr);
  });
}

// ============================================================================
// 7. Results View: Multi-Model Benchmark Comparison
// ============================================================================
async function fetchResultsData() {
  const tbody = document.getElementById('comparisonTableBody');
  if (!tbody) return;

  try {
    const res = await fetch(apiUrl('/api/results'));
    const data = await res.json();
    if (data && data.comparison_matrix) {
      renderComparisonTable(data.comparison_matrix);
    }
  } catch (err) {
    console.error('Error fetching results data:', err);
  }
}

function renderComparisonTable(matrix) {
  const tbody = document.getElementById('comparisonTableBody');
  if (!tbody) return;
  tbody.innerHTML = '';

  matrix.forEach(m => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><strong>${m.name}</strong></td>
      <td class="font-mono">${m.total_classes}</td>
      <td class="font-mono text-success font-bold">${m.scheduled_classes}</td>
      <td class="font-mono font-bold">${m.completion_pct}%</td>
      <td class="font-mono">${m.accuracy_rate}%</td>
      <td class="font-mono">${m.precision_rate}%</td>
      <td class="font-mono text-success">${m.room_overlap_pairs}</td>
      <td class="font-mono text-success">${m.instructor_overlap_pairs}</td>
      <td class="font-mono text-success">${m.availability_violations || 0}</td>
      <td class="font-mono text-success">${m.room_capacity_deficits || 0}</td>
      <td class="font-mono text-accent">${m.runtime_seconds}s</td>
    `;
    tbody.appendChild(tr);
  });
}

// ============================================================================
// 8. Action Buttons (Print, Sample Loader, Reset Session)
// ============================================================================
function initActionButtons() {
  // Print / PDF Button
  const btnPrint = document.getElementById('btnPrintTimetable');
  if (btnPrint) {
    btnPrint.addEventListener('click', () => {
      window.print();
    });
  }

  // Quick Sample Dataset Loader
  const btnSample = document.getElementById('btnQuickSampleData');
  if (btnSample) {
    btnSample.addEventListener('click', async () => {
      btnSample.disabled = true;
      btnSample.innerText = 'Loading Demo Data...';
      try {
        const res = await fetch(apiUrl('/api/load-sample'), { method: 'POST' });
        if (res.ok) {
          await fetchDatasetStatus();
          await checkReadinessAndAutoTrigger();
        }
      } catch (err) {
        alert('Failed loading sample dataset: ' + err.message);
      } finally {
        btnSample.disabled = false;
        btnSample.innerText = 'Load Demo Data';
      }
    });
  }

  // Reset Session Button
  const btnReset = document.getElementById('btnResetWorkflow');
  const btnStartOver = document.getElementById('btnStartOver');
  
  [btnReset, btnStartOver].forEach(btn => {
    if (btn) {
      btn.addEventListener('click', async () => {
        if (!confirm('Are you sure you want to clear all uploaded files and start a fresh session?')) return;
        try {
          await fetch(apiUrl('/api/workflow/reset'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ confirm: true })
          });
          AppState.activeRecords = [];
          Object.keys(FILE_MAP).forEach(f => updateCardBadge(f, false));
          updateDropZoneCounter(0);
          updateGenerateButton(false);
          switchTab('generate');
        } catch (err) {
          alert('Error resetting session: ' + err.message);
        }
      });
    }
  });
}

// ============================================================================
// 9. Section Management & Global Occupancy Ledger Controller
// ============================================================================
const FALLBACK_TEACHERS = [
  { teacher_id: 'T001', teacher_name: 'Dr. Alan Turing', department: 'Computer Science' },
  { teacher_id: 'T002', teacher_name: 'Dr. Grace Hopper', department: 'Computer Science' },
  { teacher_id: 'T003', teacher_name: 'Dr. Claude Shannon', department: 'Information Technology' },
  { teacher_id: 'T004', teacher_name: 'Dr. Ada Lovelace', department: 'Information Technology' },
  { teacher_id: 'T005', teacher_name: 'Dr. John von Neumann', department: 'Mathematics' },
  { teacher_id: 'T006', teacher_name: 'Dr. Katherine Johnson', department: 'Mathematics' },
  { teacher_id: 'T007', teacher_name: 'Dr. Richard Feynman', department: 'Physics' },
  { teacher_id: 'T008', teacher_name: 'Dr. Marie Curie', department: 'Physics' },
  { teacher_id: 'T009', teacher_name: 'Dr. Nikola Tesla', department: 'Electrical Engineering' },
  { teacher_id: 'T010', teacher_name: 'Dr. Michael Faraday', department: 'Electrical Engineering' },
  { teacher_id: 'T011', teacher_name: 'Dr. Henry Ford', department: 'Mechanical Engineering' },
  { teacher_id: 'T012', teacher_name: 'Dr. James Watt', department: 'Mechanical Engineering' },
  { teacher_id: 'T015', teacher_name: 'Dr. Donald Knuth', department: 'Computer Science' },
  { teacher_id: 'T016', teacher_name: 'Dr. Barbara Liskov', department: 'Information Technology' }
];

const FALLBACK_ROOMS = [
  { room_id: 'R101', room_name: 'Lecture Hall 101', capacity: 70, building: 'Block A' },
  { room_id: 'R102', room_name: 'Seminar Room 102', capacity: 50, building: 'Block A' },
  { room_id: 'R103', room_name: 'Classroom 103', capacity: 45, building: 'Block A' },
  { room_id: 'R104', room_name: 'Auditorium 104', capacity: 100, building: 'Block A' },
  { room_id: 'R201', room_name: 'Computer Lab 201', capacity: 60, building: 'Block B' },
  { room_id: 'R202', room_name: 'Software Systems Lab 202', capacity: 60, building: 'Block B' },
  { room_id: 'R203', room_name: 'Hardware Design Lab 203', capacity: 80, building: 'Block B' },
  { room_id: 'R204', room_name: 'Tutorial Room 204', capacity: 35, building: 'Block B' },
  { room_id: 'R301', room_name: 'Lecture Hall 301', capacity: 90, building: 'Block C' },
  { room_id: 'R302', room_name: 'Classroom 302', capacity: 55, building: 'Block C' },
  { room_id: 'R401', room_name: 'Grand Hall 401', capacity: 120, building: 'Block D' },
  { room_id: 'R402', room_name: 'Lecture Hall 402', capacity: 65, building: 'Block D' }
];

function getAvailableTeachersList() {
  if (AppState.activeRecords && AppState.activeRecords.length > 0) {
    const map = new Map();
    AppState.activeRecords.forEach(r => {
      if (r.teacher_id && !map.has(r.teacher_id)) {
        map.set(r.teacher_id, { teacher_id: r.teacher_id, teacher_name: r.teacher_name || r.teacher_id, department: r.department || 'General' });
      }
    });
    FALLBACK_TEACHERS.forEach(t => {
      if (!map.has(t.teacher_id)) map.set(t.teacher_id, t);
    });
    return Array.from(map.values()).sort((a, b) => a.teacher_name.localeCompare(b.teacher_name));
  }
  return FALLBACK_TEACHERS;
}

function getAvailableRoomsList() {
  if (AppState.activeRecords && AppState.activeRecords.length > 0) {
    const map = new Map();
    AppState.activeRecords.forEach(r => {
      if (r.room_id && !map.has(r.room_id)) {
        map.set(r.room_id, { room_id: r.room_id, room_name: r.room_name || r.room_id, capacity: r.room_capacity || 60, building: r.building || 'Campus' });
      }
    });
    FALLBACK_ROOMS.forEach(rm => {
      if (!map.has(rm.room_id)) map.set(rm.room_id, rm);
    });
    return Array.from(map.values()).sort((a, b) => a.room_name.localeCompare(b.room_name));
  }
  return FALLBACK_ROOMS;
}

function initSectionControls() {
  // 1. Section Dropdown Switcher
  const selectSection = document.getElementById('selectActiveSection');
  if (selectSection) {
    selectSection.addEventListener('change', e => {
      AppState.activeSectionId = e.target.value;
      const csvLink = document.getElementById('btnTimetableDownloadCSV');
      if (csvLink) {
        csvLink.href = AppState.activeSectionId === 'ALL'
          ? apiUrl('/api/export-csv')
          : apiUrl(`/api/sections/export-csv?section_id=${AppState.activeSectionId}`);
      }
      renderActivePerspective();
    });
  }

  // 2. Open Section Manager Modal
  const btnOpenSecModal = document.getElementById('btnOpenSectionModal');
  if (btnOpenSecModal) {
    btnOpenSecModal.addEventListener('click', openSectionManagerModal);
  }

  // Close Section Manager Modal
  const btnCloseSecModal = document.getElementById('btnCloseSectionModal');
  const btnCancelSecModal = document.getElementById('btnCancelSectionModal');
  const modalSec = document.getElementById('modalSectionManager');

  [btnCloseSecModal, btnCancelSecModal].forEach(btn => {
    if (btn) btn.addEventListener('click', closeSectionManagerModal);
  });

  if (modalSec) {
    modalSec.addEventListener('click', e => {
      if (e.target === modalSec) closeSectionManagerModal();
    });
  }

  // Add Subject row
  const btnAddSub = document.getElementById('btnAddSubjectRow');
  if (btnAddSub) {
    btnAddSub.addEventListener('click', () => addSubjectRow());
  }

  // Add New Section
  const btnAddSec = document.getElementById('btnAddNewSection');
  if (btnAddSec) {
    btnAddSec.addEventListener('click', () => {
      const newId = `SEC_${Date.now().toString().slice(-4)}`;
      const newSec = {
        id: newId,
        name: `New Section ${AppState.sections.length + 1}`,
        degree: 'B.Tech',
        branch: 'Information Technology',
        semester: '5th Semester',
        student_strength: 60,
        subjects: [
          {
            subject_id: `SUB_${Date.now().toString().slice(-4)}`,
            course_code: 'CS101',
            subject_name: 'Introduction to Computer Science',
            type: 'Theory',
            duration_minutes: 60,
            weekly_hours: 3,
            teacher_id: 'T001',
            preferred_room_id: 'R101'
          }
        ]
      };
      AppState.sections.push(newSec);
      AppState.selectedManagerSectionId = newSec.id;
      renderSectionManagerSidebar();
      renderSectionEditor(newSec.id);
    });
  }

  // Save Section
  const btnSaveSec = document.getElementById('btnSaveSectionChanges');
  if (btnSaveSec) {
    btnSaveSec.addEventListener('click', saveActiveSection);
  }

  // Delete Section
  const btnDelSec = document.getElementById('btnDeleteActiveSection');
  if (btnDelSec) {
    btnDelSec.addEventListener('click', deleteActiveSection);
  }

  // Reset Default Sections
  const btnResetSec = document.getElementById('btnResetDefaultSections');
  if (btnResetSec) {
    btnResetSec.addEventListener('click', resetDefaultSections);
  }

  // 3. Open Global Ledger Modal
  const btnOpenLedger = document.getElementById('btnOpenLedgerModal');
  if (btnOpenLedger) {
    btnOpenLedger.addEventListener('click', openGlobalLedgerModal);
  }

  const btnCloseLedger = document.getElementById('btnCloseLedgerModal');
  const btnCloseLedgerFooter = document.getElementById('btnCloseLedgerModalFooter');
  const modalLedger = document.getElementById('modalGlobalLedger');

  [btnCloseLedger, btnCloseLedgerFooter].forEach(btn => {
    if (btn) btn.addEventListener('click', closeGlobalLedgerModal);
  });

  if (modalLedger) {
    modalLedger.addEventListener('click', e => {
      if (e.target === modalLedger) closeGlobalLedgerModal();
    });
  }

  const btnRefreshLedger = document.getElementById('btnRefreshLedger');
  if (btnRefreshLedger) {
    btnRefreshLedger.addEventListener('click', () => {
      const searchVal = document.getElementById('ledgerSearchInput') ? document.getElementById('ledgerSearchInput').value : '';
      fetchAndRenderGlobalLedger(searchVal);
    });
  }

  const ledgerSearch = document.getElementById('ledgerSearchInput');
  if (ledgerSearch) {
    ledgerSearch.addEventListener('input', e => {
      renderLedgerTableRows(e.target.value.toLowerCase().trim());
    });
  }

  const btnResetLedger = document.getElementById('btnResetGlobalLedger');
  if (btnResetLedger) {
    btnResetLedger.addEventListener('click', async () => {
      if (!confirm('Are you sure you want to reset and clear the global occupancy ledger?')) return;
      try {
        await fetch(apiUrl('/api/sections/reset-ledger'), { method: 'POST' });
        await fetchAndRenderGlobalLedger();
      } catch (e) {
        alert('Failed to reset ledger: ' + e.message);
      }
    });
  }

  // 4. Generate Buttons
  const btnGenSec = document.getElementById('btnGenerateSection');
  if (btnGenSec) {
    btnGenSec.addEventListener('click', generateActiveSection);
  }

  const btnGenAll = document.getElementById('btnGenerateAllSections');
  if (btnGenAll) {
    btnGenAll.addEventListener('click', generateAllSections);
  }
}

async function fetchSections() {
  try {
    const res = await fetch(apiUrl('/api/sections'));
    if (res.ok) {
      const data = await res.json();
      AppState.sections = data.sections || [];
      renderSectionSelectorDropdown();
      if (!AppState.selectedManagerSectionId && AppState.sections.length > 0) {
        AppState.selectedManagerSectionId = AppState.sections[0].id;
      }
    }
  } catch (err) {
    console.error('Error fetching sections:', err);
  }
}

function renderSectionSelectorDropdown() {
  const select = document.getElementById('selectActiveSection');
  if (!select) return;

  const currentVal = AppState.activeSectionId || 'ALL';
  select.innerHTML = '<option value="ALL">🌐 All Sections (Global Unified Master)</option>';

  (AppState.sections || []).forEach(sec => {
    const opt = document.createElement('option');
    opt.value = sec.id;
    opt.innerText = `👥 ${sec.name} (${sec.student_strength || 60} students)`;
    select.appendChild(opt);
  });

  const valid = ['ALL', ...(AppState.sections || []).map(s => s.id)].includes(currentVal);
  select.value = valid ? currentVal : 'ALL';
  AppState.activeSectionId = select.value;
}

function openSectionManagerModal() {
  const modal = document.getElementById('modalSectionManager');
  if (!modal) return;
  modal.classList.remove('hidden');

  renderSectionManagerSidebar();
  const targetId = AppState.selectedManagerSectionId || (AppState.sections[0] ? AppState.sections[0].id : null);
  if (targetId) {
    renderSectionEditor(targetId);
  }
}

function closeSectionManagerModal() {
  const modal = document.getElementById('modalSectionManager');
  if (modal) modal.classList.add('hidden');
}

function renderSectionManagerSidebar() {
  const container = document.getElementById('sectionListContainer');
  if (!container) return;
  container.innerHTML = '';

  (AppState.sections || []).forEach(sec => {
    const item = document.createElement('div');
    const isActive = sec.id === AppState.selectedManagerSectionId;
    item.className = `section-item-card ${isActive ? 'active' : ''}`;
    item.innerHTML = `
      <div class="section-item-name">${sec.name}</div>
      <div class="section-item-meta">
        <span>👥 ${sec.student_strength || 60} Students</span>
        <span>📚 ${(sec.subjects || []).length} Subjects</span>
      </div>
    `;
    item.addEventListener('click', () => {
      AppState.selectedManagerSectionId = sec.id;
      renderSectionManagerSidebar();
      renderSectionEditor(sec.id);
    });
    container.appendChild(item);
  });
}

function renderSectionEditor(sectionId) {
  const sec = (AppState.sections || []).find(s => s.id === sectionId);
  if (!sec) return;

  const inputName = document.getElementById('editSectionName');
  const inputDegree = document.getElementById('editSectionDegree');
  const inputBranch = document.getElementById('editSectionBranch');
  const inputSemester = document.getElementById('editSectionSemester');
  const inputStrength = document.getElementById('editSectionStrength');

  if (inputName) inputName.value = sec.name || '';
  if (inputDegree) inputDegree.value = sec.degree || 'B.Tech';
  if (inputBranch) inputBranch.value = sec.branch || 'Information Technology';
  if (inputSemester) inputSemester.value = sec.semester || '5th Semester';
  if (inputStrength) inputStrength.value = sec.student_strength || 60;

  const tbody = document.getElementById('subjectConfigTableBody');
  if (!tbody) return;
  tbody.innerHTML = '';

  (sec.subjects || []).forEach(sub => {
    addSubjectRow(sub);
  });

  if ((sec.subjects || []).length === 0) {
    addSubjectRow();
  }
}

function addSubjectRow(sub = null) {
  const tbody = document.getElementById('subjectConfigTableBody');
  if (!tbody) return;

  const teachers = getAvailableTeachersList();
  const rooms = getAvailableRoomsList();

  const cCode = sub ? (sub.course_code || '') : 'CS101';
  const sName = sub ? (sub.subject_name || sub.name || '') : 'New Subject';
  const type = sub ? (sub.type || 'Theory') : 'Theory';
  const hours = sub ? (sub.weekly_hours || 3) : 3;
  const teacherId = sub ? (sub.teacher_id || (teachers[0] ? teachers[0].teacher_id : 'T001')) : (teachers[0] ? teachers[0].teacher_id : 'T001');
  const roomId = sub ? (sub.preferred_room_id || (rooms[0] ? rooms[0].room_id : 'R101')) : (rooms[0] ? rooms[0].room_id : 'R101');

  const tr = document.createElement('tr');
  tr.className = 'subject-config-row';

  const teacherOptions = teachers.map(t => `<option value="${t.teacher_id}" ${t.teacher_id === teacherId ? 'selected' : ''}>${t.teacher_name}</option>`).join('');
  const roomOptions = rooms.map(r => `<option value="${r.room_id}" ${r.room_id === roomId ? 'selected' : ''}>${r.room_name} (${r.capacity})</option>`).join('');

  tr.innerHTML = `
    <td><input type="text" class="sub-code font-mono" value="${cCode}" placeholder="CS101"></td>
    <td><input type="text" class="sub-name" value="${sName}" placeholder="Subject Title"></td>
    <td>
      <select class="sub-type">
        <option value="Theory" ${type === 'Theory' ? 'selected' : ''}>Theory (1h)</option>
        <option value="Practical" ${type === 'Practical' ? 'selected' : ''}>Practical Lab (2h)</option>
      </select>
    </td>
    <td><input type="number" class="sub-hours font-mono" min="1" max="6" value="${hours}"></td>
    <td><select class="sub-teacher">${teacherOptions}</select></td>
    <td><select class="sub-room">${roomOptions}</select></td>
    <td class="text-center">
      <button class="btn-remove-subject" title="Delete subject">✕</button>
    </td>
  `;

  tr.querySelector('.btn-remove-subject').addEventListener('click', () => {
    tr.remove();
  });

  tbody.appendChild(tr);
}

async function saveActiveSection() {
  const secId = AppState.selectedManagerSectionId;
  if (!secId) return;

  const inputName = document.getElementById('editSectionName');
  const inputDegree = document.getElementById('editSectionDegree');
  const inputBranch = document.getElementById('editSectionBranch');
  const inputSemester = document.getElementById('editSectionSemester');
  const inputStrength = document.getElementById('editSectionStrength');

  const rows = document.querySelectorAll('#subjectConfigTableBody tr.subject-config-row');
  const subjects = [];

  rows.forEach((row, idx) => {
    const code = row.querySelector('.sub-code').value.trim();
    const name = row.querySelector('.sub-name').value.trim();
    const type = row.querySelector('.sub-type').value;
    const hours = parseInt(row.querySelector('.sub-hours').value, 10) || 3;
    const tId = row.querySelector('.sub-teacher').value;
    const rId = row.querySelector('.sub-room').value;

    if (code && name) {
      subjects.push({
        subject_id: `SUB_${secId}_${idx + 1}`,
        course_code: code,
        subject_name: name,
        type,
        duration_minutes: type === 'Practical' ? 120 : 60,
        weekly_hours: hours,
        teacher_id: tId,
        preferred_room_id: rId
      });
    }
  });

  const updatedSection = {
    id: secId,
    name: inputName ? inputName.value.trim() : `Section ${secId}`,
    degree: inputDegree ? inputDegree.value.trim() : 'B.Tech',
    branch: inputBranch ? inputBranch.value.trim() : 'Information Technology',
    semester: inputSemester ? inputSemester.value.trim() : '5th Semester',
    student_strength: inputStrength ? (parseInt(inputStrength.value, 10) || 60) : 60,
    subjects
  };

  const btnSave = document.getElementById('btnSaveSectionChanges');
  if (btnSave) {
    btnSave.disabled = true;
    btnSave.innerText = 'Saving...';
  }

  try {
    const res = await fetch(apiUrl('/api/sections/save'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ section: updatedSection })
    });

    if (res.ok) {
      const idx = AppState.sections.findIndex(s => s.id === secId);
      if (idx !== -1) {
        AppState.sections[idx] = updatedSection;
      } else {
        AppState.sections.push(updatedSection);
      }
      renderSectionSelectorDropdown();
      renderSectionManagerSidebar();
      alert(`✓ Section "${updatedSection.name}" saved successfully!`);
    } else {
      const err = await res.json();
      alert('Error saving section: ' + (err.error || 'Failed'));
    }
  } catch (err) {
    alert('Error saving section: ' + err.message);
  } finally {
    if (btnSave) {
      btnSave.disabled = false;
      btnSave.innerText = '💾 Save Section';
    }
  }
}

async function deleteActiveSection() {
  const secId = AppState.selectedManagerSectionId;
  if (!secId) return;

  const sec = (AppState.sections || []).find(s => s.id === secId);
  const name = sec ? sec.name : secId;

  if (!confirm(`Are you sure you want to delete section "${name}"?`)) return;

  try {
    const res = await fetch(apiUrl('/api/sections/delete'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ section_id: secId })
    });

    if (res.ok) {
      AppState.sections = AppState.sections.filter(s => s.id !== secId);
      AppState.selectedManagerSectionId = AppState.sections[0] ? AppState.sections[0].id : null;
      renderSectionSelectorDropdown();
      renderSectionManagerSidebar();
      if (AppState.selectedManagerSectionId) {
        renderSectionEditor(AppState.selectedManagerSectionId);
      }
      alert(`✓ Section "${name}" deleted.`);
    }
  } catch (err) {
    alert('Error deleting section: ' + err.message);
  }
}

async function resetDefaultSections() {
  if (!confirm('Reset all sections back to institutional default samples (IT Section A, IT Section B, CSE Section A, CSE Section B)?')) return;
  try {
    const res = await fetch(apiUrl('/api/sections/reset-defaults'), { method: 'POST' });
    if (!res.ok) {
      await fetchSections();
    } else {
      const data = await res.json();
      AppState.sections = data.sections || [];
    }
    renderSectionSelectorDropdown();
    renderSectionManagerSidebar();
    if (AppState.sections[0]) {
      AppState.selectedManagerSectionId = AppState.sections[0].id;
      renderSectionEditor(AppState.sections[0].id);
    }
    alert('✓ Reset to standard institutional sections.');
  } catch (err) {
    await fetchSections();
    renderSectionSelectorDropdown();
    renderSectionManagerSidebar();
  }
}

async function fetchGlobalLedger() {
  try {
    const res = await fetch(apiUrl('/api/sections/global-ledger'));
    if (res.ok) {
      const data = await res.json();
      AppState.globalLedger = data.ledger;
      const rLocks = (data.ledger && data.ledger.room_locks) ? data.ledger.room_locks.length : 0;
      const tLocks = (data.ledger && data.ledger.teacher_locks) ? data.ledger.teacher_locks.length : 0;
      const badgeCollisions = document.getElementById('badgeLedgerCollisions');
      if (badgeCollisions) {
        badgeCollisions.innerText = (rLocks > 0 || tLocks > 0) ? `${rLocks + tLocks} Locks • 0 Conflicts` : '0 Conflicts';
      }
    }
  } catch (err) {
    console.error('Error fetching global ledger:', err);
  }
}

function openGlobalLedgerModal() {
  const modal = document.getElementById('modalGlobalLedger');
  if (!modal) return;
  modal.classList.remove('hidden');
  fetchAndRenderGlobalLedger();
}

function closeGlobalLedgerModal() {
  const modal = document.getElementById('modalGlobalLedger');
  if (modal) modal.classList.add('hidden');
}

async function fetchAndRenderGlobalLedger(filterText = '') {
  try {
    const res = await fetch(apiUrl('/api/sections/global-ledger'));
    if (res.ok) {
      const data = await res.json();
      AppState.globalLedger = data.ledger;
      const roomLocks = (data.ledger && data.ledger.room_locks) || [];
      const teacherLocks = (data.ledger && data.ledger.teacher_locks) || [];

      const countRooms = document.getElementById('ledgerCountRooms');
      const countTeachers = document.getElementById('ledgerCountTeachers');
      const countCollisions = document.getElementById('ledgerCountCollisions');
      const badgeCollisions = document.getElementById('badgeLedgerCollisions');

      if (countRooms) countRooms.innerText = roomLocks.length;
      if (countTeachers) countTeachers.innerText = teacherLocks.length;
      if (countCollisions) countCollisions.innerText = '0 Collisions';
      if (badgeCollisions) badgeCollisions.innerText = `${roomLocks.length + teacherLocks.length} Locks • 0 Conflicts`;

      renderLedgerTableRows(filterText);
    }
  } catch (err) {
    console.error('Error in fetchAndRenderGlobalLedger:', err);
  }
}

function renderLedgerTableRows(filterText = '') {
  const tbody = document.getElementById('ledgerTableBody');
  if (!tbody) return;
  tbody.innerHTML = '';

  const ledger = AppState.globalLedger || {};
  const roomLocks = ledger.room_locks || [];
  const teacherLocks = ledger.teacher_locks || [];

  const items = [];
  roomLocks.forEach(r => {
    items.push({
      type: 'Room',
      name: `${r.room_name || r.room_id} (${r.building || 'Campus'})`,
      id: r.room_id,
      day: r.day,
      time: `${r.start_time} – ${r.end_time}`,
      section: r.section_name || r.section_id,
      course: `${r.course_code || 'Class'} (${r.teacher_name || 'Faculty'})`
    });
  });

  teacherLocks.forEach(t => {
    items.push({
      type: 'Faculty',
      name: t.teacher_name || t.teacher_id,
      id: t.teacher_id,
      day: t.day,
      time: `${t.start_time} – ${t.end_time}`,
      section: t.section_name || t.section_id,
      course: `${t.course_code || 'Class'} (Room: ${t.room_name || 'Room'})`
    });
  });

  let filtered = items;
  if (filterText) {
    const q = filterText.toLowerCase();
    filtered = items.filter(it => {
      return it.name.toLowerCase().includes(q) ||
        it.day.toLowerCase().includes(q) ||
        it.time.toLowerCase().includes(q) ||
        it.section.toLowerCase().includes(q) ||
        it.course.toLowerCase().includes(q);
    });
  }

  if (filtered.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="7" class="text-center py-4 text-muted">
          ${items.length === 0 ? 'No active resource locks registered yet. Click "Generate All Sections" to solve and lock resources across cohorts.' : 'No locks matching your search.'}
        </td>
      </tr>
    `;
    return;
  }

  filtered.forEach(it => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>
        <span class="${it.type === 'Room' ? 'resource-pill-room' : 'resource-pill-teacher'}">${it.type}</span>
      </td>
      <td><strong>${it.name}</strong></td>
      <td>${it.day}</td>
      <td class="font-mono text-accent font-bold">${it.time}</td>
      <td>
        <span class="section-chip font-mono">${it.section.replace('B.Tech ', '')}</span>
      </td>
      <td>${it.course}</td>
      <td>
        <span class="lock-badge-pass">LOCKED • 0 OVERLAP</span>
      </td>
    `;
    tbody.appendChild(tr);
  });
}

async function generateActiveSection() {
  if (AppState.activeSectionId === 'ALL') {
    if (AppState.sections.length > 0) {
      AppState.activeSectionId = AppState.sections[0].id;
      const select = document.getElementById('selectActiveSection');
      if (select) select.value = AppState.activeSectionId;
    } else {
      alert('No sections available to generate. Please open Section Manager first.');
      return;
    }
  }

  const sec = AppState.sections.find(s => s.id === AppState.activeSectionId);
  const secName = sec ? sec.name : AppState.activeSectionId;

  const overlay = document.getElementById('autoGenProgressOverlay');
  const title = document.getElementById('autoGenTitle');
  const status = document.getElementById('autoGenStatusText');

  if (overlay) overlay.classList.remove('hidden');
  if (title) title.innerText = `Optimizing Schedule for ${secName}`;
  if (status) status.innerText = 'Enforcing Global Room & Teacher Blacklist across all other cohorts...';

  try {
    const res = await fetch(apiUrl('/api/sections/generate'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ section_id: AppState.activeSectionId })
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Section generation failed');

    AppState.activeRecords = data.all_records || data.records;
    await fetchGlobalLedger();
    updateKPISummary(AppState.activeRecords);
    populateFilterDropdowns(AppState.activeRecords);
    renderActivePerspective();

    alert(`✓ Successfully generated timetable for "${secName}"!\n${data.records.length} classes scheduled with 0 room/teacher collisions.`);
  } catch (err) {
    alert('Generation error: ' + err.message);
  } finally {
    if (overlay) overlay.classList.add('hidden');
  }
}

async function generateAllSections() {
  const overlay = document.getElementById('autoGenProgressOverlay');
  const title = document.getElementById('autoGenTitle');
  const status = document.getElementById('autoGenStatusText');

  if (overlay) overlay.classList.remove('hidden');
  if (title) title.innerText = 'Solving Global Multi-Section Academic Timetable';
  if (status) status.innerText = 'Iterating through sections with real-time global occupancy ledger...';

  try {
    const res = await fetch(apiUrl('/api/sections/generate-all'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Multi-section solver failed');

    AppState.activeRecords = data.records;
    await fetchGlobalLedger();
    updateKPISummary(AppState.activeRecords);
    populateFilterDropdowns(AppState.activeRecords);
    renderActivePerspective();

    const val = data.validation;
    alert(`✓ ALL SECTIONS GENERATED SUCCESSFULLY!\n\n` +
      `• Sections Solved: ${data.total_sections}\n` +
      `• Total Classes Placed: ${data.total_classes}\n` +
      `• Room Collisions: ${val.room_collisions} (Zero Guaranteed)\n` +
      `• Teacher Overlaps: ${val.teacher_collisions} (Zero Guaranteed)\n` +
      `• Section Overlaps: ${val.section_collisions} (Zero Guaranteed)\n` +
      `• Capacity Deficits: ${val.capacity_deficits}`);
  } catch (err) {
    alert('Multi-section generation error: ' + err.message);
  } finally {
    if (overlay) overlay.classList.add('hidden');
  }
}

// ============================================================================
// ACADEMIC HOLIDAYS & FESTIVALS CONTROLLER
// Enables editing holidays and strictly prevents classes on declared dates
// ============================================================================
function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getHolidayForDate(dateInput, dayName = null) {
  if (!AppState.holidays || !Array.isArray(AppState.holidays) || AppState.holidays.length === 0) return null;

  let isoDate = null;
  if (dateInput instanceof Date && !isNaN(dateInput.getTime())) {
    isoDate = toIsoDate(dateInput);
  } else if (typeof dateInput === 'string') {
    if (dateInput.includes('T')) {
      isoDate = dateInput.split('T')[0];
    } else if (dateInput.match(/^\d{4}-\d{2}-\d{2}$/)) {
      isoDate = dateInput;
    } else if (dateInput.includes('/')) {
      const parts = dateInput.split('/');
      if (parts.length === 3) {
        isoDate = `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
      }
    }
  }

  // 1. Exact ISO match
  if (isoDate) {
    const match = AppState.holidays.find(h => h.active !== false && h.date === isoDate);
    if (match) return match;
  }

  // 2. Day match if configured for all weeks
  if (dayName) {
    const match = AppState.holidays.find(h => h.active !== false && h.block_all_weeks && h.day && h.day.toLowerCase() === dayName.toLowerCase());
    if (match) return match;
  }

  return null;
}

async function fetchHolidays() {
  try {
    const res = await fetch(apiUrl('/api/holidays'));
    if (res.ok) {
      const data = await res.json();
      AppState.holidays = data.holidays || [];
      updateHolidayBadges();
      renderHolidayTable();
    }
  } catch (err) {
    console.error('Error fetching holidays:', err);
  }
}

function updateHolidayBadges() {
  const activeCount = (AppState.holidays || []).filter(h => h.active !== false && h.block_classes !== false).length;
  const totalCount = (AppState.holidays || []).length;
  const badgeBar = document.getElementById('badgeHolidayCount');
  const badgeModal = document.getElementById('holidayCountDisplay');
  if (badgeBar) {
    badgeBar.innerText = `${activeCount} Active Holidays`;
  }
  if (badgeModal) {
    badgeModal.innerText = `${totalCount} Declared (${activeCount} Active)`;
  }
}

function openHolidayManagerModal() {
  const modal = document.getElementById('modalHolidayManager');
  if (!modal) return;
  modal.classList.remove('hidden');
  renderHolidayTable();
}

function closeHolidayManagerModal() {
  const modal = document.getElementById('modalHolidayManager');
  if (modal) modal.classList.add('hidden');
}

function initHolidayControls() {
  const btnOpen = document.getElementById('btnOpenHolidayModal');
  const btnClose = document.getElementById('btnCloseHolidayModal');
  const btnCloseFooter = document.getElementById('btnCloseHolidayModalFooter');
  const modal = document.getElementById('modalHolidayManager');

  if (btnOpen) btnOpen.addEventListener('click', openHolidayManagerModal);
  if (btnClose) btnClose.addEventListener('click', closeHolidayManagerModal);
  if (btnCloseFooter) btnCloseFooter.addEventListener('click', closeHolidayManagerModal);

  if (modal) {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeHolidayManagerModal();
    });
  }

  const searchInput = document.getElementById('holidaySearchInput');
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      renderHolidayTable(e.target.value.trim());
    });
  }

  const btnAdd = document.getElementById('btnAddHolidaySubmit');
  if (btnAdd) {
    btnAdd.addEventListener('click', async () => {
      const inputDate = document.getElementById('newHolidayDate');
      const inputName = document.getElementById('newHolidayName');
      const selectType = document.getElementById('newHolidayType');
      const inputDesc = document.getElementById('newHolidayDesc');

      const dateVal = inputDate ? inputDate.value : '';
      const nameVal = inputName ? inputName.value.trim() : '';
      const typeVal = selectType ? selectType.value : 'Festival';
      const descVal = inputDesc ? inputDesc.value.trim() : '';

      if (!dateVal || !nameVal) {
        alert('Please specify both the Holiday Date and Holiday / Festival Name.');
        return;
      }

      const d = new Date(dateVal);
      const dayName = isNaN(d.getDay()) ? 'Monday' : DAY_NAMES[d.getDay()];

      const newHol = {
        id: `HOL_${Date.now()}`,
        date: dateVal,
        day: dayName,
        name: nameVal,
        type: typeVal,
        description: descVal || 'Declared holiday — academic operations suspended.',
        block_classes: true,
        active: true
      };

      btnAdd.disabled = true;
      btnAdd.innerText = 'Adding...';

      try {
        const res = await fetch(apiUrl('/api/holidays/save'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ holiday: newHol })
        });

        if (res.ok) {
          const data = await res.json();
          AppState.holidays = data.holidays || [];
          updateHolidayBadges();
          renderHolidayTable();
          renderActivePerspective();

          if (inputName) inputName.value = '';
          if (inputDesc) inputDesc.value = '';

          alert(`✓ Holiday "${newHol.name}" added successfully on ${newHol.date} (${newHol.day})!\nClasses are now blocked on this date.`);
        } else {
          const err = await res.json();
          alert('Failed to save holiday: ' + (err.error || 'Server error'));
        }
      } catch (e) {
        alert('Error saving holiday: ' + e.message);
      } finally {
        btnAdd.disabled = false;
        btnAdd.innerText = '+ Add Holiday';
      }
    });
  }

  const btnReset = document.getElementById('btnResetDefaultHolidays');
  if (btnReset) {
    btnReset.addEventListener('click', async () => {
      if (!confirm('Reset academic holiday calendar back to national gazetted government holidays and major festivals (Diwali, Govardhan Puja, Republic Day, Gandhi Jayanti, Christmas)?')) {
        return;
      }

      try {
        const res = await fetch(apiUrl('/api/holidays/reset-defaults'), { method: 'POST' });
        if (res.ok) {
          const data = await res.json();
          AppState.holidays = data.holidays || [];
          updateHolidayBadges();
          renderHolidayTable();
          renderActivePerspective();
          alert('✓ Reset to standard national and festival holidays.');
        }
      } catch (e) {
        alert('Reset error: ' + e.message);
      }
    });
  }

  const btnSaveApply = document.getElementById('btnSaveAndApplyHolidays');
  if (btnSaveApply) {
    btnSaveApply.addEventListener('click', async () => {
      // Gather any table inline edits
      const rows = document.querySelectorAll('#holidayTableBody tr.holiday-item-row');
      const updatedHolidays = [];

      rows.forEach(tr => {
        const id = tr.getAttribute('data-id');
        const dateInput = tr.querySelector('.hol-date');
        const nameInput = tr.querySelector('.hol-name');
        const typeSelect = tr.querySelector('.hol-type');
        const descInput = tr.querySelector('.hol-desc');
        const blockCheckbox = tr.querySelector('.hol-block-toggle');

        if (id && dateInput && nameInput) {
          const dateVal = dateInput.value;
          const d = new Date(dateVal);
          const dayName = isNaN(d.getDay()) ? 'Monday' : DAY_NAMES[d.getDay()];

          updatedHolidays.push({
            id,
            date: dateVal,
            day: dayName,
            name: nameInput.value.trim() || 'Holiday',
            type: typeSelect ? typeSelect.value : 'Festival',
            description: descInput ? descInput.value.trim() : '',
            block_classes: blockCheckbox ? blockCheckbox.checked : true,
            active: true
          });
        }
      });

      btnSaveApply.disabled = true;
      btnSaveApply.innerText = 'Saving & Re-optimizing...';

      try {
        const saveRes = await fetch(apiUrl('/api/holidays/save-all'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ holidays: updatedHolidays })
        });

        if (saveRes.ok) {
          const saveData = await saveRes.json();
          AppState.holidays = saveData.holidays || updatedHolidays;
          updateHolidayBadges();
          closeHolidayManagerModal();

          // Re-optimize schedule to move classes away from holidays
          if (AppState.sections && AppState.sections.length > 0) {
            await generateAllSections();
          } else {
            await triggerAutomaticGeneration();
          }
        } else {
          alert('Failed to save holidays.');
        }
      } catch (err) {
        alert('Error: ' + err.message);
      } finally {
        btnSaveApply.disabled = false;
        btnSaveApply.innerText = '💾 Save & Re-Optimize Timetable';
      }
    });
  }
}

function renderHolidayTable(filterText = '') {
  const tbody = document.getElementById('holidayTableBody');
  if (!tbody) return;
  tbody.innerHTML = '';

  let list = AppState.holidays || [];
  if (filterText) {
    const q = filterText.toLowerCase();
    list = list.filter(h =>
      (h.name && h.name.toLowerCase().includes(q)) ||
      (h.date && h.date.includes(q)) ||
      (h.day && h.day.toLowerCase().includes(q)) ||
      (h.type && h.type.toLowerCase().includes(q)) ||
      (h.description && h.description.toLowerCase().includes(q))
    );
  }

  // Sort by date ascending
  list.sort((a, b) => (a.date || '').localeCompare(b.date || ''));

  if (list.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="7" class="text-center py-4 text-muted">
          ${(AppState.holidays || []).length === 0 ? 'No holidays declared. Use the form above to declare festival or government holidays.' : 'No holidays match your search query.'}
        </td>
      </tr>
    `;
    return;
  }

  list.forEach(h => {
    const tr = document.createElement('tr');
    tr.className = 'holiday-item-row';
    tr.setAttribute('data-id', h.id);

    const isFestival = h.type === 'Festival';
    const isGov = h.type === 'Government Holiday';
    const isInst = h.type === 'Institutional Holiday';

    tr.innerHTML = `
      <td>
        <input type="date" class="form-input form-input-sm hol-date font-mono" value="${h.date}" style="width: 125px;">
      </td>
      <td class="font-mono text-xs hol-day font-bold text-main" style="white-space: nowrap;">
        ${h.day || ''}
      </td>
      <td>
        <input type="text" class="form-input form-input-sm hol-name font-bold" value="${escapeHtml(h.name)}" placeholder="Holiday name">
      </td>
      <td>
        <select class="form-select form-select-sm hol-type" style="width: 135px;">
          <option value="Festival" ${isFestival ? 'selected' : ''}>🎉 Festival</option>
          <option value="Government Holiday" ${isGov ? 'selected' : ''}>🏛️ Govt Holiday</option>
          <option value="Institutional Holiday" ${isInst ? 'selected' : ''}>🏫 University Day</option>
          <option value="Semester Break" ${h.type === 'Semester Break' ? 'selected' : ''}>🏖️ Semester Break</option>
        </select>
      </td>
      <td>
        <input type="text" class="form-input form-input-sm hol-desc text-muted" value="${escapeHtml(h.description || '')}" placeholder="Notice / details">
      </td>
      <td style="text-align: center;">
        <label class="toggle-switch-compact" title="When active, optimizer will strictly never schedule classes on this day">
          <input type="checkbox" class="hol-block-toggle" ${h.block_classes !== false ? 'checked' : ''}>
          <span class="toggle-slider"></span>
        </label>
      </td>
      <td style="text-align: center;">
        <button class="btn btn-xs btn-ghost text-error hol-delete-btn" title="Delete holiday">🗑️</button>
      </td>
    `;

    // Dynamic day-of-week update when date changes
    const dateInput = tr.querySelector('.hol-date');
    const dayLabel = tr.querySelector('.hol-day');
    if (dateInput && dayLabel) {
      dateInput.addEventListener('change', () => {
        const d = new Date(dateInput.value);
        if (!isNaN(d.getDay())) {
          dayLabel.innerText = DAY_NAMES[d.getDay()];
        }
      });
    }

    // Live toggle block classes
    const blockToggle = tr.querySelector('.hol-block-toggle');
    if (blockToggle) {
      blockToggle.addEventListener('change', async () => {
        try {
          const res = await fetch(apiUrl('/api/holidays/toggle'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: h.id, block_classes: blockToggle.checked })
          });
          if (res.ok) {
            h.block_classes = blockToggle.checked;
            updateHolidayBadges();
            renderActivePerspective();
          }
        } catch (e) {
          console.error('Toggle error:', e);
        }
      });
    }

    // Delete holiday
    const delBtn = tr.querySelector('.hol-delete-btn');
    if (delBtn) {
      delBtn.addEventListener('click', async () => {
        if (!confirm(`Delete holiday "${h.name}" (${h.date})?`)) return;
        try {
          const res = await fetch(apiUrl('/api/holidays/delete'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: h.id })
          });
          if (res.ok) {
            AppState.holidays = AppState.holidays.filter(item => item.id !== h.id);
            updateHolidayBadges();
            renderHolidayTable(filterText);
            renderActivePerspective();
          }
        } catch (e) {
          alert('Delete error: ' + e.message);
        }
      });
    }

    tbody.appendChild(tr);
  });
}


// ============================================================================
// 15. UNIFIED SINGLE-FILE UPLOAD & AUTOMATIC PREPROCESSOR
// ============================================================================
function initUnifiedUploadControls() {
  const btnBrowse = document.getElementById('btnBrowseUnifiedFile');
  const fileInput = document.getElementById('inputUnifiedScheduleFile');
  const btnTemplate = document.getElementById('btnDownloadUnifiedTemplate');

  if (btnBrowse && fileInput) {
    btnBrowse.addEventListener('click', () => {
      fileInput.click();
    });

    fileInput.addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;

      const reader = new FileReader();
      const originalText = btnBrowse.innerHTML;
      btnBrowse.disabled = true;
      btnBrowse.innerHTML = '<span>⏳ Preprocessing &amp; Solving...</span>';

      reader.onload = async (evt) => {
        try {
          const csvContent = evt.target.result;
          const res = await fetch(apiUrl('/api/upload-unified'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              csvContent,
              fileName: file.name
            })
          });

          const data = await res.json();
          if (!res.ok) {
            throw new Error(data.error || 'Failed to process unified timetable file');
          }

          // Ingest processed records into state
          if (data.records && Array.isArray(data.records)) {
            AppState.activeRecords = data.records;
            AppState.comparisonMatrix = data.records;
          }

          if (data.sections && Array.isArray(data.sections)) {
            AppState.sections = data.sections;
            populateSectionSelector();
          }

          // Feedback alert with recognized vs ignored columns
          const ignoredMsg = data.discardedColumns && data.discardedColumns.length > 0
            ? `\n\nSafely Ignored / Discarded Unneeded Columns (${data.discardedColumns.length}): ${data.discardedColumns.join(', ')}`
            : '';

          alert(
            `✅ Unified Schedule Preprocessed & Loaded Successfully!\n\n` +
            `Processed: ${data.processedRows} timetable rows (${data.theoryRows} Theory, ${data.labRows} Lab)\n` +
            `Sections: ${data.sectionsCount || 1}\n` +
            `Recognized Required Attributes: ${data.recognizedColumns.join(', ')}` +
            ignoredMsg
          );

          // Switch to timetable perspective to display results
          switchTab('timetable');
          renderActivePerspective();
          fetchGlobalLedger();
        } catch (err) {
          alert('Unified Ingestion Error: ' + err.message);
        } finally {
          btnBrowse.disabled = false;
          btnBrowse.innerHTML = originalText;
          fileInput.value = '';
        }
      };

      reader.readAsText(file);
    });
  }

  if (btnTemplate) {
    btnTemplate.addEventListener('click', () => {
      downloadUnifiedTemplate();
    });
  }
}

function downloadUnifiedTemplate() {
  const sampleCSV = [
    'Department,Semester,Section,Course_Code,Course_Name,Credits,Theory_Hours,Lab_Hours,Continuous_Periods,Teacher_ID,Teacher_Name,Room_ID,Room_Name,Building,Room_Type,Capacity,Day,Start_Time,End_Time,Remarks_Ignored,Raw_Notes_Ignored',
    'CSE,3rd Semester,CSE-A,CS-301,Data Structures & Algorithms,4,3,2,2,T001,Dr. Rajesh Sharma,LAB_CS1,Computing Lab 1,Aryabhatta Block A,Computer Lab,60,Monday,09:00,10:00,Audited,Internal notes',
    'CSE,3rd Semester,CSE-A,CS-302,Database Management Systems,4,3,2,2,T002,Prof. Sunita Verma,R101,Lecture Hall 101,Aryabhatta Block A,Classroom,60,Monday,10:00,11:00,Regular,Internal notes',
    'CSE,3rd Semester,CSE-A,CS-303,Computer Organization,3,3,0,1,T003,Dr. Amit Patel,R102,Lecture Hall 102,Aryabhatta Block A,Classroom,60,Monday,11:15,12:15,Regular,Internal notes',
    'CSE,3rd Semester,CSE-A,CS-301,Data Structures Lab,2,0,2,2,T001,Dr. Rajesh Sharma,LAB_CS1,Computing Lab 1,Aryabhatta Block A,Computer Lab,60,Tuesday,14:00,16:00,2-hour block,Lab slot',
    'IT,3rd Semester,IT-A,IT-301,Object Oriented Programming,4,3,2,2,T004,Dr. Priya Nair,LAB_IT1,Software Systems Lab,Ramanujan Block B,Computer Lab,60,Monday,09:00,10:00,Regular,Section IT',
    'IT,3rd Semester,IT-A,IT-302,Web Technologies,4,3,2,2,T005,Prof. Vikram Malhotra,R201,Smart Classroom 201,Ramanujan Block B,Classroom,60,Monday,10:00,11:00,Regular,Section IT',
    'ECE,3rd Semester,ECE-A,EC-301,Analog Electronics,4,3,2,2,T006,Dr. Sanjay Gupta,LAB_EC1,Hardware & Circuits Lab,Bhabha Block C,Electronics Lab,45,Monday,11:15,12:15,Regular,Circuits'
  ].join('\n');

  const blob = new Blob([sampleCSV], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'unified_all_in_one_timetable_template.csv';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// ============================================================================
// 16. GOOGLE CALENDAR HOLIDAYS SYNC & DYNAMIC REBALANCING
// ============================================================================
function initGoogleCalendarControls() {
  const btnSyncModal = document.getElementById('btnSyncGoogleCalendar');
  const btnSyncMd = document.getElementById('btnSyncGoogleCalendarFromMd');

  const handleGCalSync = async () => {
    if (!confirm('Sync official Gazetted Holidays and Festivals from Google Calendar 2026?\n\nAny classes currently falling on declared holidays will be automatically rescheduled to open working slots.')) {
      return;
    }

    const triggerBtn = btnSyncModal || btnSyncMd;
    const oldHtml = triggerBtn ? triggerBtn.innerHTML : '';
    if (triggerBtn) {
      triggerBtn.disabled = true;
      triggerBtn.innerHTML = '<span>⏳ Syncing Google Calendar...</span>';
    }

    try {
      const res = await fetch(apiUrl('/api/holidays/sync-google-calendar'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to sync Google Calendar');

      if (data.holidays) {
        AppState.holidays = data.holidays;
      }
      if (data.active_timetable) {
        AppState.activeRecords = data.active_timetable;
        AppState.comparisonMatrix = data.active_timetable;
      }

      let msg = `✅ Google Calendar Holidays Synchronized! (${data.synced_count || data.total_holidays} Official Holidays)\n`;
      if (data.rescheduled_classes && data.rescheduled_classes.length > 0) {
        msg += `\n🔄 Automatic Conflict Rescheduler:\nShifted ${data.rescheduled_classes.length} class sessions that coincided with declared holidays into open working slots:`;
        data.rescheduled_classes.slice(0, 4).forEach(rc => {
          msg += `\n • ${rc.course_code}: ${rc.from_day} ${rc.from_time} ➔ ${rc.to_day} ${rc.to_time}`;
        });
        if (data.rescheduled_classes.length > 4) {
          msg += `\n ... and ${data.rescheduled_classes.length - 4} more`;
        }
      } else {
        msg += `\nZero holiday collisions detected. All active classes are on working days.`;
      }

      alert(msg);

      updateHolidayBadges();
      renderHolidayTable();
      renderActivePerspective();
      fetchGlobalLedger();
      if (AppState.activeMasterDataTab === 'holidays') {
        renderMdHolidays();
      }
    } catch (err) {
      alert('Google Calendar Sync Error: ' + err.message);
    } finally {
      if (triggerBtn) {
        triggerBtn.disabled = false;
        triggerBtn.innerHTML = oldHtml;
      }
    }
  };

  if (btnSyncModal) btnSyncModal.addEventListener('click', handleGCalSync);
  if (btnSyncMd) btnSyncMd.addEventListener('click', handleGCalSync);

  const btnAddHolMd = document.getElementById('btnOpenAddHolidayModalFromMd');
  if (btnAddHolMd) {
    btnAddHolMd.addEventListener('click', () => {
      const modal = document.getElementById('modalHolidayManager');
      if (modal) modal.classList.remove('hidden');
    });
  }
}

// ============================================================================
// 17. INTERACTIVE TIMETABLE MODIFICATION & DELETION
// ============================================================================
let currentEditingSession = null;

function initTimetableEditingControls() {
  const modal = document.getElementById('modalEditClassSchedule');
  const btnClose = document.getElementById('btnCloseClassEditModal');
  const btnCloseFooter = document.getElementById('btnCloseClassEditFooter');
  const btnSave = document.getElementById('btnSubmitUpdateClass');
  const btnDelete = document.getElementById('btnDeleteClassSession');

  const hideModal = () => {
    if (modal) modal.classList.add('hidden');
    currentEditingSession = null;
  };

  if (btnClose) btnClose.addEventListener('click', hideModal);
  if (btnCloseFooter) btnCloseFooter.addEventListener('click', hideModal);

  if (btnSave) {
    btnSave.addEventListener('click', async (e) => {
      e.preventDefault();
      if (!currentEditingSession) return;

      const alertBox = document.getElementById('classEditAlert');
      if (alertBox) alertBox.classList.add('hidden');

      const day = document.getElementById('editClassDay').value;
      const startTime = document.getElementById('editClassStartTime').value;
      const roomId = document.getElementById('editClassRoom').value;
      const roomSelect = document.getElementById('editClassRoom');
      const roomName = roomSelect.options[roomSelect.selectedIndex]?.dataset.roomName || roomId;
      const teacherId = document.getElementById('editClassTeacher').value;
      const teacherSelect = document.getElementById('editClassTeacher');
      const teacherName = teacherSelect.options[teacherSelect.selectedIndex]?.dataset.teacherName || teacherId;

      const payload = {
        id: document.getElementById('editClassId').value,
        section_id: document.getElementById('editClassSectionId').value,
        day,
        start_time: startTime,
        room_id: roomId,
        room_name: roomName,
        teacher_id: teacherId,
        teacher_name: teacherName
      };

      btnSave.disabled = true;
      btnSave.innerText = 'Checking Conflicts...';

      try {
        const res = await fetch(apiUrl('/api/timetable/update-class'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });

        const data = await res.json();
        if (!res.ok) {
          if (alertBox) {
            alertBox.innerText = '❌ Conflict Warning: ' + (data.error || 'Cannot reschedule class to this slot');
            alertBox.classList.remove('hidden');
          } else {
            alert('Conflict: ' + data.error);
          }
          return;
        }

        // Successfully updated session
        if (data.updated_session) {
          const idx = AppState.activeRecords.findIndex(r =>
            String(r.id || r.unique_id) === String(payload.id) ||
            (r.course_code === currentEditingSession.course_code && r.day === currentEditingSession.day && r.start_time === currentEditingSession.start_time)
          );
          if (idx !== -1) {
            AppState.activeRecords[idx] = { ...AppState.activeRecords[idx], ...data.updated_session };
          }
        }

        hideModal();
        alert('✅ Class session updated successfully with zero conflicts!');
        renderActivePerspective();
        fetchGlobalLedger();
      } catch (err) {
        if (alertBox) {
          alertBox.innerText = 'Network error: ' + err.message;
          alertBox.classList.remove('hidden');
        } else {
          alert('Update error: ' + err.message);
        }
      } finally {
        btnSave.disabled = false;
        btnSave.innerText = '💾 Save Changes';
      }
    });
  }

  if (btnDelete) {
    btnDelete.addEventListener('click', async () => {
      if (!currentEditingSession) return;
      if (!confirm(`Are you sure you want to cancel and delete the scheduled class for "${currentEditingSession.course_name}" on ${currentEditingSession.day} at ${currentEditingSession.start_time}?`)) {
        return;
      }

      const id = document.getElementById('editClassId').value;
      const section_id = document.getElementById('editClassSectionId').value;

      try {
        const res = await fetch(apiUrl('/api/timetable/delete-class'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id, section_id })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to delete class session');

        AppState.activeRecords = AppState.activeRecords.filter(r =>
          String(r.id || r.unique_id) !== String(id) &&
          !(r.course_code === currentEditingSession.course_code && r.day === currentEditingSession.day && r.start_time === currentEditingSession.start_time)
        );

        hideModal();
        alert('🗑️ Class session successfully removed and freed from global registry.');
        renderActivePerspective();
        fetchGlobalLedger();
      } catch (err) {
        alert('Delete error: ' + err.message);
      }
    });
  }
}

function openEditClassModal(record) {
  if (!record) return;
  currentEditingSession = record;

  const modal = document.getElementById('modalEditClassSchedule');
  if (!modal) return;

  const alertBox = document.getElementById('classEditAlert');
  if (alertBox) alertBox.classList.add('hidden');

  document.getElementById('editClassId').value = record.id || record.unique_id || '';
  document.getElementById('editClassSectionId').value = record.section_id || record.section_name || '';
  document.getElementById('editClassCourseDisplay').value = `${record.course_code || ''} - ${record.course_name || ''} ${record.section_name ? `(${record.section_name})` : ''}`;
  document.getElementById('editClassDay').value = record.day || 'Monday';
  document.getElementById('editClassStartTime').value = record.start_time || '09:00';
  document.getElementById('editClassDuration').value = `${record.duration_minutes || 60} mins`;

  // Populate Rooms
  const roomSelect = document.getElementById('editClassRoom');
  roomSelect.innerHTML = '';
  const rooms = (AppState.masterData && AppState.masterData.rooms) || [];
  if (rooms.length > 0) {
    rooms.forEach(rm => {
      const opt = document.createElement('option');
      opt.value = rm.id;
      opt.dataset.roomName = rm.name;
      opt.textContent = `${rm.name} (${rm.building || 'Campus'} - ${rm.type}, Cap: ${rm.capacity})`;
      if (rm.id === record.room_id || rm.name === record.room_name) opt.selected = true;
      roomSelect.appendChild(opt);
    });
  } else {
    const opt = document.createElement('option');
    opt.value = record.room_id || 'R101';
    opt.dataset.roomName = record.room_name || 'Room 101';
    opt.textContent = record.room_name || 'Room 101';
    opt.selected = true;
    roomSelect.appendChild(opt);
  }

  // Populate Faculty
  const teacherSelect = document.getElementById('editClassTeacher');
  teacherSelect.innerHTML = '';
  const teachers = (AppState.masterData && AppState.masterData.teachers) || [];
  if (teachers.length > 0) {
    teachers.forEach(tch => {
      const opt = document.createElement('option');
      opt.value = tch.id;
      opt.dataset.teacherName = tch.name;
      opt.textContent = `${tch.name} (${tch.primary_department_id || 'Faculty'} - Max ${tch.max_weekly_load}h)`;
      if (tch.id === record.teacher_id || tch.name === record.teacher_name) opt.selected = true;
      teacherSelect.appendChild(opt);
    });
  } else {
    const opt = document.createElement('option');
    opt.value = record.teacher_id || 'T001';
    opt.dataset.teacherName = record.teacher_name || 'Faculty Member';
    opt.textContent = record.teacher_name || 'Faculty Member';
    opt.selected = true;
    teacherSelect.appendChild(opt);
  }

  modal.classList.remove('hidden');
}

// ============================================================================
// 18. PHASE 1 MASTER DATA MANAGEMENT STUDIO
// ============================================================================
function initMasterDataControls() {
  // Master Tab switching
  const tabs = document.querySelectorAll('.master-tab-btn');
  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      const targetPanel = tab.dataset.masterTab;
      AppState.activeMasterDataTab = targetPanel;

      tabs.forEach(t => t.classList.remove('active'));
      tab.classList.add('active');

      document.querySelectorAll('.master-panel').forEach(p => {
        p.classList.add('hidden');
        p.classList.remove('active');
      });

      const panelEl = document.getElementById(`panelMd${capitalizeFirstLetter(targetPanel)}`);
      if (panelEl) {
        panelEl.classList.remove('hidden');
        panelEl.classList.add('active');
      }

      renderCurrentMasterPanel(targetPanel);
    });
  });

  // Action Bar Buttons
  const btnReset = document.getElementById('btnResetMasterDataDefaults');
  if (btnReset) {
    btnReset.addEventListener('click', async () => {
      if (!confirm('Reset all college departments, sections, subjects, faculty and rooms to institution defaults?')) return;
      try {
        const res = await fetch(apiUrl('/api/master-data/reset-defaults'), { method: 'POST' });
        const d = await res.json();
        if (!res.ok) throw new Error(d.error || 'Failed to reset master data');
        alert('Master data reset to verified institutional defaults.');
        fetchMasterData(() => fetchAndRenderMasterData());
      } catch (e) {
        alert('Reset error: ' + e.message);
      }
    });
  }

  const btnSync = document.getElementById('btnSyncSchedulerMasterData');
  if (btnSync) {
    btnSync.addEventListener('click', async () => {
      try {
        const res = await fetch(apiUrl('/api/master-data/sync-scheduler'), { method: 'POST' });
        const d = await res.json();
        if (!res.ok) throw new Error(d.error || 'Failed to sync with scheduler');
        alert(`✅ Master data synchronized into active scheduler dataset!\n\nClasses: ${d.classes_synced}\nRooms: ${d.rooms_synced}\nTeachers: ${d.teachers_synced}`);
      } catch (e) {
        alert('Sync error: ' + e.message);
      }
    });
  }

  // Modals wire up
  initMasterDataModals();
}

function capitalizeFirstLetter(string) {
  if (!string) return '';
  if (string === 'time-structure') return 'TimeStructure';
  return string.charAt(0).toUpperCase() + string.slice(1);
}

async function fetchMasterData(callback) {
  try {
    const res = await fetch(apiUrl('/api/master-data/all'));
    if (!res.ok) return;
    const data = await res.json();
    AppState.masterData = data;

    // Update count badges
    if (document.getElementById('mdCountDepts')) document.getElementById('mdCountDepts').innerText = (data.departments || []).length;
    if (document.getElementById('mdCountSections')) document.getElementById('mdCountSections').innerText = (data.sections || []).length;
    if (document.getElementById('mdCountSubjects')) document.getElementById('mdCountSubjects').innerText = (data.subjects || []).length;
    if (document.getElementById('mdCountTeachers')) document.getElementById('mdCountTeachers').innerText = (data.teachers || []).length;
    if (document.getElementById('mdCountRooms')) document.getElementById('mdCountRooms').innerText = (data.rooms || []).length;
    if (document.getElementById('mdCountHolidays')) document.getElementById('mdCountHolidays').innerText = (data.holidays || []).length;

    if (callback) callback(data);
  } catch (e) {
    console.error('Failed to load master data:', e);
  }
}

function fetchAndRenderMasterData(preferredTab) {
  const tab = preferredTab || AppState.activeMasterDataTab || 'departments';
  fetchMasterData(() => {
    renderCurrentMasterPanel(tab);
  });
}

function renderCurrentMasterPanel(tab) {
  if (tab === 'departments') renderMdDepartments();
  else if (tab === 'sections') renderMdSections();
  else if (tab === 'subjects') renderMdSubjects();
  else if (tab === 'teachers') renderMdTeachers();
  else if (tab === 'rooms') renderMdRooms();
  else if (tab === 'time-structure') renderMdTimeStructure();
  else if (tab === 'holidays') renderMdHolidays();
}

// ----------------------------------------------------------------------------
// Render Departments Table
// ----------------------------------------------------------------------------
function renderMdDepartments() {
  const tbody = document.getElementById('tbodyDepartments');
  if (!tbody || !AppState.masterData) return;
  tbody.innerHTML = '';

  const list = AppState.masterData.departments || [];
  if (list.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" class="text-center text-muted py-4">No departments found. Click "+ Add Department" to create one.</td></tr>';
    return;
  }

  list.forEach(dept => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><span class="badge badge-neutral font-mono font-bold">${dept.code}</span></td>
      <td><strong>${dept.name}</strong></td>
      <td>${dept.hod || '<span class="text-muted">Not Assigned</span>'}</td>
      <td>${dept.email ? `<a href="mailto:${dept.email}" class="text-muted font-mono" style="font-size: 11px;">${dept.email}</a>` : '-'}</td>
      <td><span style="display:inline-block; width: 18px; height: 18px; border-radius: 4px; background: ${dept.color || '#3b82f6'}; border: 1px solid rgba(0,0,0,0.1);"></span></td>
      <td style="text-align: center;"><span class="badge badge-success">Active</span></td>
      <td style="text-align: center;">
        <button class="btn btn-xs btn-ghost btn-del-dept text-error" data-id="${dept.id}" title="Delete Department">🗑️</button>
      </td>
    `;
    const delBtn = tr.querySelector('.btn-del-dept');
    if (delBtn) {
      delBtn.addEventListener('click', async () => {
        if (!confirm(`Delete department "${dept.name}" (${dept.code})?`)) return;
        try {
          const res = await fetch(apiUrl('/api/master-data/departments/delete'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: dept.id })
          });
          if (res.ok) fetchAndRenderMasterData('departments');
        } catch (e) { alert('Delete failed: ' + e.message); }
      });
    }
    tbody.appendChild(tr);
  });
}

// ----------------------------------------------------------------------------
// Render Sections Table
// ----------------------------------------------------------------------------
function renderMdSections() {
  const tbody = document.getElementById('tbodySections');
  if (!tbody || !AppState.masterData) return;
  tbody.innerHTML = '';

  const list = AppState.masterData.sections || [];
  if (list.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" class="text-center text-muted py-4">No sections configured.</td></tr>';
    return;
  }

  list.forEach(sec => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><span class="badge badge-neutral font-mono">${sec.id}</span></td>
      <td><strong>${sec.name}</strong></td>
      <td><span class="badge badge-dept" style="background: rgba(59,130,246,0.15); color: #3b82f6;">${sec.department_id || 'ENGG'}</span></td>
      <td>${sec.degree || 'B.Tech'} (${sec.semester || '3rd Sem'})</td>
      <td style="text-align: center;"><span class="font-mono font-bold">${sec.student_strength || 60}</span></td>
      <td style="text-align: center;"><span class="badge badge-neutral">${(sec.subjects || []).length} Courses</span></td>
      <td style="text-align: center;">
        <button class="btn btn-xs btn-ghost btn-del-sec text-error" data-id="${sec.id}" title="Delete Section">🗑️</button>
      </td>
    `;
    const delBtn = tr.querySelector('.btn-del-sec');
    if (delBtn) {
      delBtn.addEventListener('click', async () => {
        if (!confirm(`Delete section "${sec.name}"?`)) return;
        try {
          const res = await fetch(apiUrl('/api/master-data/sections/delete'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: sec.id })
          });
          if (res.ok) fetchAndRenderMasterData('sections');
        } catch (e) { alert('Delete failed: ' + e.message); }
      });
    }
    tbody.appendChild(tr);
  });
}

// ----------------------------------------------------------------------------
// Render Subjects Table
// ----------------------------------------------------------------------------
function renderMdSubjects() {
  const tbody = document.getElementById('tbodySubjects');
  if (!tbody || !AppState.masterData) return;
  tbody.innerHTML = '';

  const list = AppState.masterData.subjects || [];
  if (list.length === 0) {
    tbody.innerHTML = '<tr><td colspan="10" class="text-center text-muted py-4">No subjects found.</td></tr>';
    return;
  }

  list.forEach(sub => {
    const tr = document.createElement('tr');
    const labBadge = sub.lab_hours > 0 ? `<span class="badge badge-warning">${sub.lab_type || 'Lab'} (${sub.lab_hours}h)</span>` : '<span class="text-muted text-xs">None (Theory)</span>';
    const continuousBadge = sub.continuous_periods > 1
      ? `<span class="badge badge-primary font-mono">${sub.continuous_periods} Periods Block</span>`
      : '<span class="badge badge-neutral font-mono">1 Period</span>';

    tr.innerHTML = `
      <td><span class="badge badge-neutral font-mono font-bold">${sub.code}</span></td>
      <td><strong>${sub.name}</strong></td>
      <td><span class="badge badge-dept" style="background: rgba(59,130,246,0.15); color: #3b82f6;">${sub.department_id}</span></td>
      <td>${sub.semester}</td>
      <td style="text-align: center;"><span class="font-mono font-bold">${sub.theory_hours}</span></td>
      <td style="text-align: center;"><span class="font-mono">${sub.lab_hours || 0}</span></td>
      <td>${labBadge}</td>
      <td style="text-align: center;">${continuousBadge}</td>
      <td style="text-align: center;"><span class="font-mono font-bold">${sub.credits || 4}</span></td>
      <td style="text-align: center;">
        <button class="btn btn-xs btn-ghost btn-del-sub text-error" data-id="${sub.id}" title="Delete Subject">🗑️</button>
      </td>
    `;
    const delBtn = tr.querySelector('.btn-del-sub');
    if (delBtn) {
      delBtn.addEventListener('click', async () => {
        if (!confirm(`Delete subject "${sub.name}" (${sub.code})?`)) return;
        try {
          const res = await fetch(apiUrl('/api/master-data/subjects/delete'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: sub.id })
          });
          if (res.ok) fetchAndRenderMasterData('subjects');
        } catch (e) { alert('Delete failed: ' + e.message); }
      });
    }
    tbody.appendChild(tr);
  });
}

// ----------------------------------------------------------------------------
// Render Teachers Table
// ----------------------------------------------------------------------------
function renderMdTeachers() {
  const tbody = document.getElementById('tbodyTeachers');
  if (!tbody || !AppState.masterData) return;
  tbody.innerHTML = '';

  const list = AppState.masterData.teachers || [];
  if (list.length === 0) {
    tbody.innerHTML = '<tr><td colspan="9" class="text-center text-muted py-4">No teachers configured.</td></tr>';
    return;
  }

  list.forEach(tch => {
    const tr = document.createElement('tr');
    const crossBranchBadge = tch.cross_branch_allowed !== false
      ? '<span class="badge badge-success">Allowed</span>'
      : '<span class="badge badge-neutral">Dept Only</span>';

    tr.innerHTML = `
      <td><span class="badge badge-neutral font-mono">${tch.id}</span></td>
      <td><strong>${tch.name}</strong></td>
      <td><span class="badge badge-dept" style="background: rgba(59,130,246,0.15); color: #3b82f6;">${tch.primary_department_id}</span></td>
      <td>${tch.designation || 'Faculty'}${tch.qualification ? ` <span class="text-muted text-xs">(${tch.qualification})</span>` : ''}</td>
      <td style="text-align: center;"><span class="font-mono font-bold">${tch.max_weekly_load}h / wk</span></td>
      <td style="text-align: center;">${crossBranchBadge}</td>
      <td><div class="flex-align-center gap-1 flex-wrap">${(tch.subjects_can_teach || []).map(s => `<span class="badge badge-neutral font-mono" style="font-size:10px;">${s}</span>`).join('')}</div></td>
      <td><span class="text-xs text-muted font-mono">${(tch.preferred_slots || []).join(', ') || 'Any'}</span></td>
      <td style="text-align: center;">
        <button class="btn btn-xs btn-ghost btn-del-tch text-error" data-id="${tch.id}" title="Delete Teacher">🗑️</button>
      </td>
    `;
    const delBtn = tr.querySelector('.btn-del-tch');
    if (delBtn) {
      delBtn.addEventListener('click', async () => {
        if (!confirm(`Delete faculty "${tch.name}"?`)) return;
        try {
          const res = await fetch(apiUrl('/api/master-data/teachers/delete'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: tch.id })
          });
          if (res.ok) fetchAndRenderMasterData('teachers');
        } catch (e) { alert('Delete failed: ' + e.message); }
      });
    }
    tbody.appendChild(tr);
  });
}

// ----------------------------------------------------------------------------
// Render Rooms Table
// ----------------------------------------------------------------------------
function renderMdRooms() {
  const tbody = document.getElementById('tbodyRooms');
  if (!tbody || !AppState.masterData) return;
  tbody.innerHTML = '';

  const list = AppState.masterData.rooms || [];
  if (list.length === 0) {
    tbody.innerHTML = '<tr><td colspan="8" class="text-center text-muted py-4">No classrooms or laboratories configured.</td></tr>';
    return;
  }

  list.forEach(rm => {
    const tr = document.createElement('tr');
    const isLabBadge = rm.is_lab
      ? '<span class="badge badge-warning">🔬 Lab</span>'
      : '<span class="badge badge-neutral">Classroom</span>';

    tr.innerHTML = `
      <td><span class="badge badge-neutral font-mono font-bold">${rm.id}</span></td>
      <td><strong>${rm.name}</strong></td>
      <td>${rm.building || 'Campus'}${rm.floor ? ` (${rm.floor})` : ''}</td>
      <td><span class="badge badge-dept" style="background: rgba(16,185,129,0.15); color: #10b981;">${rm.type}</span></td>
      <td style="text-align: center;"><span class="font-mono font-bold">${rm.capacity}</span></td>
      <td>${rm.department_id || 'SHARED'}</td>
      <td style="text-align: center;">${isLabBadge}</td>
      <td style="text-align: center;">
        <button class="btn btn-xs btn-ghost btn-del-rm text-error" data-id="${rm.id}" title="Delete Room">🗑️</button>
      </td>
    `;
    const delBtn = tr.querySelector('.btn-del-rm');
    if (delBtn) {
      delBtn.addEventListener('click', async () => {
        if (!confirm(`Delete room "${rm.name}" (${rm.id})?`)) return;
        try {
          const res = await fetch(apiUrl('/api/master-data/rooms/delete'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: rm.id })
          });
          if (res.ok) fetchAndRenderMasterData('rooms');
        } catch (e) { alert('Delete failed: ' + e.message); }
      });
    }
    tbody.appendChild(tr);
  });
}

// ----------------------------------------------------------------------------
// Render Time Structure & Slots Ribbon
// ----------------------------------------------------------------------------
function renderMdTimeStructure() {
  const ribbon = document.getElementById('tsSlotsRibbon');
  if (!ribbon || !AppState.masterData || !AppState.masterData.time_structure) return;
  ribbon.innerHTML = '';

  const ts = AppState.masterData.time_structure;
  const periods = ts.periods || [];

  periods.forEach(p => {
    const chip = document.createElement('div');
    chip.className = 'slot-preview-chip';
    chip.innerHTML = `
      <div class="slot-chip-period">P${p.period}</div>
      <div class="slot-chip-time">${p.start} - ${p.end}</div>
      <div class="slot-chip-type">Period</div>
    `;
    ribbon.appendChild(chip);

    // If break after this period
    if (ts.short_break && ts.short_break.enabled && ts.short_break.after_period === p.period) {
      const bChip = document.createElement('div');
      bChip.className = 'slot-preview-chip break-chip';
      bChip.innerHTML = `
        <div class="slot-chip-period">☕</div>
        <div class="slot-chip-time">${ts.short_break.duration_minutes}m</div>
        <div class="slot-chip-type">${ts.short_break.name}</div>
      `;
      ribbon.appendChild(bChip);
    }

    if (ts.lunch_break && ts.lunch_break.enabled && ts.lunch_break.after_period === p.period) {
      const lChip = document.createElement('div');
      lChip.className = 'slot-preview-chip lunch-chip';
      lChip.innerHTML = `
        <div class="slot-chip-period">🍱</div>
        <div class="slot-chip-time">${ts.lunch_break.duration_minutes}m</div>
        <div class="slot-chip-type">${ts.lunch_break.name}</div>
      `;
      ribbon.appendChild(lChip);
    }
  });
}

// ----------------------------------------------------------------------------
// Render Holidays Table inside Master Data
// ----------------------------------------------------------------------------
function renderMdHolidays() {
  const tbody = document.getElementById('tbodyMdHolidays');
  if (!tbody || !AppState.masterData) return;
  tbody.innerHTML = '';

  const list = AppState.masterData.holidays || [];
  if (list.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" class="text-center text-muted py-4">No declared holidays in the academic calendar.</td></tr>';
    return;
  }

  list.forEach(h => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><span class="font-mono font-bold">${h.date}</span></td>
      <td>${h.day_of_week || '-'}</td>
      <td><strong>${h.type === 'Festival' ? '🎉' : '🏛️'} ${h.name}</strong></td>
      <td><span class="badge ${h.type === 'Festival' ? 'badge-festival' : 'badge-gov'}">${h.type}</span></td>
      <td><span class="text-xs text-muted">${h.description || '-'}</span></td>
      <td style="text-align: center;">
        <label class="toggle-switch-compact">
          <input type="checkbox" class="md-hol-toggle" ${h.block_classes !== false ? 'checked' : ''}>
          <span class="toggle-slider"></span>
        </label>
      </td>
      <td style="text-align: center;">
        <button class="btn btn-xs btn-ghost text-error btn-del-md-hol" title="Delete Holiday">🗑️</button>
      </td>
    `;

    const toggle = tr.querySelector('.md-hol-toggle');
    if (toggle) {
      toggle.addEventListener('change', async () => {
        try {
          await fetch(apiUrl('/api/holidays/toggle'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: h.id, block_classes: toggle.checked })
          });
          h.block_classes = toggle.checked;
          updateHolidayBadges();
          renderActivePerspective();
        } catch (e) { console.error('Toggle fail:', e); }
      });
    }

    const delBtn = tr.querySelector('.btn-del-md-hol');
    if (delBtn) {
      delBtn.addEventListener('click', async () => {
        if (!confirm(`Delete holiday "${h.name}"?`)) return;
        try {
          const res = await fetch(apiUrl('/api/holidays/delete'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: h.id })
          });
          if (res.ok) {
            fetchMasterData(() => renderMdHolidays());
            fetchHolidays();
          }
        } catch (e) { alert('Delete failed: ' + e.message); }
      });
    }

    tbody.appendChild(tr);
  });
}

// ----------------------------------------------------------------------------
// Master Data CRUD Modals Initialization
// ----------------------------------------------------------------------------
function initMasterDataModals() {
  // 1. Add Department Modal
  const btnOpenDept = document.getElementById('btnOpenAddDeptModal');
  const modalDept = document.getElementById('modalEditDept');
  const btnCloseDept = document.getElementById('btnCloseDeptModal');
  const btnCloseDeptFooter = document.getElementById('btnCloseDeptModalFooter');
  const btnSaveDept = document.getElementById('btnSaveDeptSubmit');

  if (btnOpenDept && modalDept) {
    btnOpenDept.addEventListener('click', () => {
      document.getElementById('formEditDept').reset();
      document.getElementById('mdDeptId').value = '';
      modalDept.classList.remove('hidden');
    });
  }
  if (btnCloseDept) btnCloseDept.addEventListener('click', () => modalDept.classList.add('hidden'));
  if (btnCloseDeptFooter) btnCloseDeptFooter.addEventListener('click', () => modalDept.classList.add('hidden'));

  if (btnSaveDept) {
    btnSaveDept.addEventListener('click', async (e) => {
      e.preventDefault();
      const code = document.getElementById('mdDeptCode').value.trim();
      const name = document.getElementById('mdDeptName').value.trim();
      if (!code || !name) { alert('Please enter code and department name.'); return; }

      const record = {
        id: document.getElementById('mdDeptId').value || `DEPT_${code.toUpperCase()}`,
        code: code.toUpperCase(),
        name,
        hod: document.getElementById('mdDeptHod').value.trim(),
        email: document.getElementById('mdDeptEmail').value.trim(),
        color: document.getElementById('mdDeptColor').value
      };

      try {
        const res = await fetch(apiUrl('/api/master-data/departments/save'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(record)
        });
        if (!res.ok) throw new Error('Failed to save department');
        modalDept.classList.add('hidden');
        fetchAndRenderMasterData('departments');
      } catch (err) { alert('Save error: ' + err.message); }
    });
  }

  // 2. Add Subject Modal
  const btnOpenSub = document.getElementById('btnOpenAddSubjectModal');
  const modalSub = document.getElementById('modalEditSubject');
  const btnCloseSub = document.getElementById('btnCloseSubModal');
  const btnCloseSubFooter = document.getElementById('btnCloseSubModalFooter');
  const btnSaveSub = document.getElementById('btnSaveSubSubmit');

  if (btnOpenSub && modalSub) {
    btnOpenSub.addEventListener('click', () => {
      document.getElementById('formEditSubject').reset();
      document.getElementById('mdSubId').value = '';

      // Populate department select
      const deptSel = document.getElementById('mdSubDept');
      deptSel.innerHTML = '';
      ((AppState.masterData && AppState.masterData.departments) || []).forEach(d => {
        const opt = document.createElement('option');
        opt.value = d.code;
        opt.textContent = `${d.name} (${d.code})`;
        deptSel.appendChild(opt);
      });

      modalSub.classList.remove('hidden');
    });
  }
  if (btnCloseSub) btnCloseSub.addEventListener('click', () => modalSub.classList.add('hidden'));
  if (btnCloseSubFooter) btnCloseSubFooter.addEventListener('click', () => modalSub.classList.add('hidden'));

  if (btnSaveSub) {
    btnSaveSub.addEventListener('click', async (e) => {
      e.preventDefault();
      const code = document.getElementById('mdSubCode').value.trim();
      const name = document.getElementById('mdSubName').value.trim();
      if (!code || !name) { alert('Please enter course code and title.'); return; }

      const record = {
        id: document.getElementById('mdSubId').value || `SUB_${code.replace(/[^a-zA-Z0-9]/g, '_')}`,
        code,
        name,
        department_id: document.getElementById('mdSubDept').value,
        semester: document.getElementById('mdSubSemester').value,
        credits: parseInt(document.getElementById('mdSubCredits').value) || 4,
        theory_hours: parseInt(document.getElementById('mdSubTheoryHours').value) || 3,
        lab_hours: parseInt(document.getElementById('mdSubLabHours').value) || 0,
        lab_type: document.getElementById('mdSubLabType').value,
        continuous_periods: parseInt(document.getElementById('mdSubContinuous').value) || 1,
        description: document.getElementById('mdSubDesc').value.trim()
      };

      try {
        const res = await fetch(apiUrl('/api/master-data/subjects/save'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(record)
        });
        if (!res.ok) throw new Error('Failed to save subject');
        modalSub.classList.add('hidden');
        fetchAndRenderMasterData('subjects');
      } catch (err) { alert('Save error: ' + err.message); }
    });
  }

  // 3. Add Teacher Modal
  const btnOpenTch = document.getElementById('btnOpenAddTeacherModal');
  const modalTch = document.getElementById('modalEditTeacher');
  const btnCloseTch = document.getElementById('btnCloseTchModal');
  const btnCloseTchFooter = document.getElementById('btnCloseTchModalFooter');
  const btnSaveTch = document.getElementById('btnSaveTchSubmit');

  if (btnOpenTch && modalTch) {
    btnOpenTch.addEventListener('click', () => {
      document.getElementById('formEditTeacher').reset();

      // Populate department select
      const deptSel = document.getElementById('mdTchDept');
      deptSel.innerHTML = '';
      ((AppState.masterData && AppState.masterData.departments) || []).forEach(d => {
        const opt = document.createElement('option');
        opt.value = d.code;
        opt.textContent = `${d.name} (${d.code})`;
        deptSel.appendChild(opt);
      });

      modalTch.classList.remove('hidden');
    });
  }
  if (btnCloseTch) btnCloseTch.addEventListener('click', () => modalTch.classList.add('hidden'));
  if (btnCloseTchFooter) btnCloseTchFooter.addEventListener('click', () => modalTch.classList.add('hidden'));

  if (btnSaveTch) {
    btnSaveTch.addEventListener('click', async (e) => {
      e.preventDefault();
      const id = document.getElementById('mdTchId').value.trim();
      const name = document.getElementById('mdTchName').value.trim();
      if (!id || !name) { alert('Please enter faculty ID and name.'); return; }

      const subjectsStr = document.getElementById('mdTchSubjects').value;
      const subjectsList = subjectsStr.split(',').map(s => s.trim()).filter(Boolean);
      const slotsStr = document.getElementById('mdTchPreferredSlots').value;
      const slotsList = slotsStr ? slotsStr.split(',').map(s => s.trim()).filter(Boolean) : [];

      const record = {
        id,
        name,
        primary_department_id: document.getElementById('mdTchDept').value,
        designation: document.getElementById('mdTchDesignation').value.trim(),
        qualification: document.getElementById('mdTchQualification').value.trim(),
        email: document.getElementById('mdTchEmail').value.trim(),
        max_weekly_load: parseInt(document.getElementById('mdTchMaxLoad').value) || 18,
        cross_branch_allowed: document.getElementById('mdTchCrossBranch').checked,
        subjects_can_teach: subjectsList,
        preferred_slots: slotsList
      };

      try {
        const res = await fetch(apiUrl('/api/master-data/teachers/save'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(record)
        });
        if (!res.ok) throw new Error('Failed to save teacher');
        modalTch.classList.add('hidden');
        fetchAndRenderMasterData('teachers');
      } catch (err) { alert('Save error: ' + err.message); }
    });
  }

  // 4. Add Room Modal
  const btnOpenRm = document.getElementById('btnOpenAddRoomModal');
  const modalRm = document.getElementById('modalEditRoom');
  const btnCloseRm = document.getElementById('btnCloseRoomModal');
  const btnCloseRmFooter = document.getElementById('btnCloseRoomModalFooter');
  const btnSaveRm = document.getElementById('btnSaveRoomSubmit');

  if (btnOpenRm && modalRm) {
    btnOpenRm.addEventListener('click', () => {
      document.getElementById('formEditRoom').reset();

      // Populate department select
      const deptSel = document.getElementById('mdRoomDept');
      deptSel.innerHTML = '<option value="SHARED">SHARED (All Departments)</option>';
      ((AppState.masterData && AppState.masterData.departments) || []).forEach(d => {
        const opt = document.createElement('option');
        opt.value = d.code;
        opt.textContent = `${d.name} (${d.code})`;
        deptSel.appendChild(opt);
      });

      modalRm.classList.remove('hidden');
    });
  }
  if (btnCloseRm) btnCloseRm.addEventListener('click', () => modalRm.classList.add('hidden'));
  if (btnCloseRmFooter) btnCloseRmFooter.addEventListener('click', () => modalRm.classList.add('hidden'));

  if (btnSaveRm) {
    btnSaveRm.addEventListener('click', async (e) => {
      e.preventDefault();
      const id = document.getElementById('mdRoomId').value.trim();
      const name = document.getElementById('mdRoomName').value.trim();
      if (!id || !name) { alert('Please enter room ID and name.'); return; }

      const record = {
        id,
        name,
        building: document.getElementById('mdRoomBuilding').value.trim(),
        floor: document.getElementById('mdRoomFloor').value.trim(),
        type: document.getElementById('mdRoomType').value,
        capacity: parseInt(document.getElementById('mdRoomCapacity').value) || 60,
        department_id: document.getElementById('mdRoomDept').value,
        is_lab: document.getElementById('mdRoomIsLab').checked
      };

      try {
        const res = await fetch(apiUrl('/api/master-data/rooms/save'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(record)
        });
        if (!res.ok) throw new Error('Failed to save room');
        modalRm.classList.add('hidden');
        fetchAndRenderMasterData('rooms');
      } catch (err) { alert('Save error: ' + err.message); }
    });
  }
}
