/**
 * planning.js — Planning Department page logic
 */

const API_PLANNING = '/api/planning';

let currentUser = null;
let currentBranch = 'maalur';
let planningTabHistory = [];

function recordPlanningTabHistory() {
  const activeBifBtn = document.querySelector('#project-bifurcation-tabs .bifurcation-tab-btn.active');
  const activeStatusBtn = document.querySelector('#project-status-tabs .status-tab-btn.active');
  const activeConvBtn = document.querySelector('#project-conversion-tabs .conversion-tab-btn.active');
  const state = {
    bifurcation: activeBifBtn ? activeBifBtn.dataset.bifurcation : 'all',
    status: activeStatusBtn ? activeStatusBtn.dataset.status : 'all',
    conversion: activeConvBtn ? activeConvBtn.dataset.conversion : 'all'
  };
  const last = planningTabHistory[planningTabHistory.length - 1];
  if (!last || last.bifurcation !== state.bifurcation || last.status !== state.status || last.conversion !== state.conversion) {
    planningTabHistory.push(state);
  }
}
let currentProjectId = null; // for quantity modals
let selectedFile = null;
let allProjects = [];
let currentBranchProjects = [];
let currentBifurcation = 'all';
let currentStatusFilter = 'all';
let currentConversionFilter = 'all';
const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];
const CURRENT_REALTIME_MONTH = MONTH_NAMES[new Date().getMonth()];
const CURRENT_REALTIME_YEAR = String(new Date().getFullYear());
let currentMonthFilter = CURRENT_REALTIME_MONTH;
let currentYearFilter = CURRENT_REALTIME_YEAR;
let revisingProject = null; // target project object when revising

function getProjectMonthName(p) {
  if (p.month && MONTH_NAMES.includes(p.month)) {
    return p.month;
  }
  const dateStr = p.created_at || p.date || p.updated_at;
  if (dateStr) {
    const d = new Date(dateStr);
    if (!isNaN(d.getTime())) {
      return MONTH_NAMES[d.getMonth()];
    }
  }
  return MONTH_NAMES[new Date().getMonth()];
}

function getProjectYear(p) {
  if (p.year) {
    return String(p.year);
  }
  const dateStr = p.created_at || p.date || p.updated_at;
  if (dateStr) {
    const d = new Date(dateStr);
    if (!isNaN(d.getTime())) {
      return String(d.getFullYear());
    }
  }
  return String(new Date().getFullYear());
}

function filterProjectsByMonthAndYear(projects, selectedMonth, selectedYear) {
  let filtered = projects;

  if (selectedMonth && selectedMonth.toLowerCase() !== 'all') {
    filtered = filtered.filter(p => {
      const m = getProjectMonthName(p);
      return m.toLowerCase() === selectedMonth.toLowerCase();
    });
  }

  if (selectedYear && selectedYear.toLowerCase() !== 'all') {
    filtered = filtered.filter(p => {
      const y = getProjectYear(p);
      return y === selectedYear;
    });
  }

  return filtered;
}

const LOCK_DURATION_MS = 10 * 60 * 60 * 1000; // 10 hours in milliseconds

function getLocationLockInfo(p) {
  if (!p) return { isLocked: false, hoursLeft: 0, minsLeft: 0, remaining: 0 };
  const refTime = p.location_unlocked_at
    ? new Date(p.location_unlocked_at).getTime()
    : (p.created_at ? new Date(p.created_at).getTime() : Date.now());
  const elapsed = Date.now() - refTime;
  const remaining = LOCK_DURATION_MS - elapsed;
  const isLocked = remaining <= 0;
  
  let hoursLeft = 0;
  let minsLeft = 0;
  if (!isLocked) {
    hoursLeft = Math.floor(remaining / (1000 * 60 * 60));
    minsLeft = Math.floor((remaining % (1000 * 60 * 60)) / (1000 * 60));
  }
  return { isLocked, hoursLeft, minsLeft, remaining };
}

function populateYearFilter(projects) {
  const yearSelect = document.getElementById('year-filter-select');
  if (!yearSelect) return;

  const previousSelection = currentYearFilter || CURRENT_REALTIME_YEAR;

  const yearsSet = new Set();
  // Include all years from 2024 to 2075
  for (let y = 2024; y <= 2075; y++) {
    yearsSet.add(y);
  }

  // Also include any other year found in the projects, just in case
  projects.forEach(p => {
    const yr = getProjectYear(p);
    if (yr) {
      yearsSet.add(Number(yr));
    }
  });

  const sortedYears = Array.from(yearsSet).sort((a, b) => a - b);

  let optionsHtml = '<option value="all">All Years</option>';
  sortedYears.forEach(yr => {
    optionsHtml += `<option value="${yr}">${yr}</option>`;
  });

  yearSelect.innerHTML = optionsHtml;

  if (Array.from(yearSelect.options).some(opt => opt.value === previousSelection)) {
    yearSelect.value = previousSelection;
    currentYearFilter = previousSelection;
  } else if (Array.from(yearSelect.options).some(opt => opt.value === CURRENT_REALTIME_YEAR)) {
    yearSelect.value = CURRENT_REALTIME_YEAR;
    currentYearFilter = CURRENT_REALTIME_YEAR;
  } else {
    yearSelect.value = 'all';
    currentYearFilter = 'all';
  }
}

function getProjectConversionStatus(p) {
  if (!p) return 'not_converted';
  if (p.conversion_status === 'converted') {
    return 'converted';
  }
  if (p.conversion_status === 'not_converted') {
    return 'not_converted';
  }
  // Real-time 15-day check: if no conversion status assigned within 15 days, it is automatically considered Not Converted
  const createdAt = p.created_at ? new Date(p.created_at).getTime() : Date.now();
  const ageInDays = (Date.now() - createdAt) / (1000 * 60 * 60 * 24);
  return 'not_converted';
}

// ─── Product List ──────────────────────────────────────────────────────────────
const PRODUCT_LIST = [
  'Box Duct with TDF',
  'Box Duct with Angle Flange',
  'Box Duct with S&C',
  'Spigot Damper Ø150',
  'Spigot Damper Ø200',
  'Spigot Damper Ø250',
  'Spigot Damper Ø300',
  'Spigot Damper Ø350',
  'Spigot Damper Ø400',
  'Spigot Damper Ø450',
  'Spigot Damper Ø500',
  'Box Duct with TDF with Paint',
  'Spiral Oval Duct',
  'Spiral Round Duct',
  'H Bracket',
  'Gasket',
  'Cleats',
  'Corners',
  'Alu. Duct',
  'SS Duct',
  'VCD',
  'Spigot Damper',
  'Mixing Box',
  'Spigot Damper with Paint',
  'Mixing Box with Paint',
  'Box Duct with TDF with Powdercoat',
  'Spiral Oval Duct with Paint',
  'Spiral Round Duct with Paint',
  'SS Duct with Powdercoat',
  'Spigot Damper with Powdercoat',
  'Mixing Box with Powdercoat',
  'Box Duct with Plain end',
  'Spiral Oval Duct with Powdercoat',
  'Spiral Round Duct with Powdercoat',
  'Sealant',
  'C Cleat',
  'S Cleat',
  'C Clamp',
  'VAV',
  'Spiral Coupling',
  'Collar',
  'Plain Round Duct',
  'Plain Round Duct with Paint',
  'Plain Sheet',
  'Insulation',
  'Threaded Rod',
  'Round Flange',
  'CTS',
  'Flange Insulation',
  'Round Coupling',
  'Oval VCD',
  'PIR Duct',
  'PIR Sheet',
  'Bright Rod Square',
  'Bright Rod Round'
];

const RAW_MATERIALS_LIST = [
  "10 mm JTR",
  "12 mm JTR",
  "120gsm 16G",
  "120gsm 16G 1220 Coil mm",
  "120gsm 16G 1250 Coil mm",
  "120gsm 16G 1500 Coil mm",
  "120gsm 18G",
  "120gsm 18G 1220 Coil mm",
  "120gsm 18G 1250 Coil mm",
  "120gsm 18G 1500 Coil mm",
  "120gsm 20G",
  "120gsm 20G 1220 Coil mm",
  "120gsm 20G 1250 Coil mm",
  "120gsm 20G 1500 Coil mm",
  "120gsm 22G",
  "120gsm 22G 1220 Coil mm",
  "120gsm 22G 1250 Coil mm",
  "120gsm 22G 1500 Coil mm",
  "120gsm 24G",
  "120gsm 24G 1220 Coil mm",
  "120gsm 24G 1250 Coil mm",
  "120gsm 24G 1500 Coil mm",
  "120gsm 26G",
  "120gsm 26G 1220 Coil mm",
  "120gsm 26G 1250 Coil mm",
  "120gsm 26G 1500 Coil mm",
  "120gsm Slit 16G",
  "120gsm Slit 16G 100 Slit mm",
  "120gsm Slit 16G 100mm",
  "120gsm Slit 16G 120 Slit mm",
  "120gsm Slit 16G 120mm",
  "120gsm Slit 16G 137 Slit mm",
  "120gsm Slit 16G 137mm",
  "120gsm Slit 16G 300 Slit mm",
  "120gsm Slit 16G 300mm",
  "120gsm Slit 16G 600 Slit mm",
  "120gsm Slit 16G 600mm",
  "120gsm Slit 18G",
  "120gsm Slit 18G 100 Slit mm",
  "120gsm Slit 18G 100mm",
  "120gsm Slit 18G 120 Slit mm",
  "120gsm Slit 18G 120mm",
  "120gsm Slit 18G 137 Slit mm",
  "120gsm Slit 18G 137mm",
  "120gsm Slit 18G 300 Slit mm",
  "120gsm Slit 18G 300mm",
  "120gsm Slit 18G 600 Slit mm",
  "120gsm Slit 18G 600mm",
  "120gsm Slit 20G",
  "120gsm Slit 20G 100 Slit mm",
  "120gsm Slit 20G 100mm",
  "120gsm Slit 20G 120 Slit mm",
  "120gsm Slit 20G 120mm",
  "120gsm Slit 20G 137 Slit mm",
  "120gsm Slit 20G 137mm",
  "120gsm Slit 20G 300 Slit mm",
  "120gsm Slit 20G 300mm",
  "120gsm Slit 20G 600 Slit mm",
  "120gsm Slit 20G 600mm",
  "120gsm Slit 22G",
  "120gsm Slit 22G 100 Slit mm",
  "120gsm Slit 22G 100mm",
  "120gsm Slit 22G 120 Slit mm",
  "120gsm Slit 22G 120mm",
  "120gsm Slit 22G 137 Slit mm",
  "120gsm Slit 22G 137mm",
  "120gsm Slit 22G 300 Slit mm",
  "120gsm Slit 22G 300mm",
  "120gsm Slit 22G 600 Slit mm",
  "120gsm Slit 22G 600mm",
  "120gsm Slit 24G",
  "120gsm Slit 24G 100 Slit mm",
  "120gsm Slit 24G 100mm",
  "120gsm Slit 24G 120 Slit mm",
  "120gsm Slit 24G 120mm",
  "120gsm Slit 24G 137 Slit mm",
  "120gsm Slit 24G 137mm",
  "120gsm Slit 24G 300 Slit mm",
  "120gsm Slit 24G 300mm",
  "120gsm Slit 24G 600 Slit mm",
  "120gsm Slit 24G 600mm",
  "120gsm Slit 26G",
  "120gsm Slit 26G 100 Slit mm",
  "120gsm Slit 26G 100mm",
  "120gsm Slit 26G 120 Slit mm",
  "120gsm Slit 26G 120mm",
  "120gsm Slit 26G 137 Slit mm",
  "120gsm Slit 26G 137mm",
  "120gsm Slit 26G 300 Slit mm",
  "120gsm Slit 26G 300mm",
  "120gsm Slit 26G 600 Slit mm",
  "120gsm Slit 26G 600mm",
  "180gsm 16G",
  "180gsm 16G 1220 Coil mm",
  "180gsm 16G 1250 Coil mm",
  "180gsm 16G 1500 Coil mm",
  "180gsm 18G",
  "180gsm 18G 1220 Coil mm",
  "180gsm 18G 1250 Coil mm",
  "180gsm 18G 1500 Coil mm",
  "180gsm 20G",
  "180gsm 20G 1220 Coil mm",
  "180gsm 20G 1250 Coil mm",
  "180gsm 20G 1500 Coil mm",
  "180gsm 22G",
  "180gsm 22G 1220 Coil mm",
  "180gsm 22G 1250 Coil mm",
  "180gsm 22G 1500 Coil mm",
  "180gsm 24G",
  "180gsm 24G 1220 Coil mm",
  "180gsm 24G 1250 Coil mm",
  "180gsm 24G 1500 Coil mm",
  "180gsm 26G",
  "180gsm 26G 1220 Coil mm",
  "180gsm 26G 1250 Coil mm",
  "180gsm 26G 1500 Coil mm",
  "180gsm Slit 16G",
  "180gsm Slit 16G 100 Slit mm",
  "180gsm Slit 16G 100mm",
  "180gsm Slit 16G 120 Slit mm",
  "180gsm Slit 16G 120mm",
  "180gsm Slit 16G 137 Slit mm",
  "180gsm Slit 16G 137mm",
  "180gsm Slit 16G 300 Slit mm",
  "180gsm Slit 16G 300mm",
  "180gsm Slit 16G 600 Slit mm",
  "180gsm Slit 16G 600mm",
  "180gsm Slit 18G",
  "180gsm Slit 18G 100 Slit mm",
  "180gsm Slit 18G 100mm",
  "180gsm Slit 18G 120 Slit mm",
  "180gsm Slit 18G 120mm",
  "180gsm Slit 18G 137 Slit mm",
  "180gsm Slit 18G 137mm",
  "180gsm Slit 18G 300 Slit mm",
  "180gsm Slit 18G 300mm",
  "180gsm Slit 18G 600 Slit mm",
  "180gsm Slit 18G 600mm",
  "180gsm Slit 20G",
  "180gsm Slit 20G 100 Slit mm",
  "180gsm Slit 20G 100mm",
  "180gsm Slit 20G 120 Slit mm",
  "180gsm Slit 20G 120mm",
  "180gsm Slit 20G 137 Slit mm",
  "180gsm Slit 20G 137mm",
  "180gsm Slit 20G 300 Slit mm",
  "180gsm Slit 20G 300mm",
  "180gsm Slit 20G 600 Slit mm",
  "180gsm Slit 20G 600mm",
  "180gsm Slit 22G",
  "180gsm Slit 22G 100 Slit mm",
  "180gsm Slit 22G 100mm",
  "180gsm Slit 22G 120 Slit mm",
  "180gsm Slit 22G 120mm",
  "180gsm Slit 22G 137 Slit mm",
  "180gsm Slit 22G 137mm",
  "180gsm Slit 22G 300 Slit mm",
  "180gsm Slit 22G 300mm",
  "180gsm Slit 22G 600 Slit mm",
  "180gsm Slit 22G 600mm",
  "180gsm Slit 24G",
  "180gsm Slit 24G 100 Slit mm",
  "180gsm Slit 24G 100mm",
  "180gsm Slit 24G 120 Slit mm",
  "180gsm Slit 24G 120mm",
  "180gsm Slit 24G 137 Slit mm",
  "180gsm Slit 24G 137mm",
  "180gsm Slit 24G 300 Slit mm",
  "180gsm Slit 24G 300mm",
  "180gsm Slit 24G 600 Slit mm",
  "180gsm Slit 24G 600mm",
  "180gsm Slit 26G",
  "180gsm Slit 26G 100 Slit mm",
  "180gsm Slit 26G 100mm",
  "180gsm Slit 26G 120 Slit mm",
  "180gsm Slit 26G 120mm",
  "180gsm Slit 26G 137 Slit mm",
  "180gsm Slit 26G 137mm",
  "180gsm Slit 26G 300 Slit mm",
  "180gsm Slit 26G 300mm",
  "180gsm Slit 26G 600 Slit mm",
  "180gsm Slit 26G 600mm",
  "275gsm 16G",
  "275gsm 16G 1220 Coil mm",
  "275gsm 16G 1250 Coil mm",
  "275gsm 16G 1500 Coil mm",
  "275gsm 18G",
  "275gsm 18G 1220 Coil mm",
  "275gsm 18G 1250 Coil mm",
  "275gsm 18G 1500 Coil mm",
  "275gsm 20G",
  "275gsm 20G 1220 Coil mm",
  "275gsm 20G 1250 Coil mm",
  "275gsm 20G 1500 Coil mm",
  "275gsm 22G",
  "275gsm 22G 1220 Coil mm",
  "275gsm 22G 1250 Coil mm",
  "275gsm 22G 1500 Coil mm",
  "275gsm 24G",
  "275gsm 24G 1220 Coil mm",
  "275gsm 24G 1250 Coil mm",
  "275gsm 24G 1500 Coil mm",
  "275gsm 26G",
  "275gsm 26G 1220 Coil mm",
  "275gsm 26G 1250 Coil mm",
  "275gsm 26G 1500 Coil mm",
  "275gsm Slit 16G",
  "275gsm Slit 16G 100 Slit mm",
  "275gsm Slit 16G 100mm",
  "275gsm Slit 16G 120 Slit mm",
  "275gsm Slit 16G 120mm",
  "275gsm Slit 16G 137 Slit mm",
  "275gsm Slit 16G 137mm",
  "275gsm Slit 16G 300 Slit mm",
  "275gsm Slit 16G 300mm",
  "275gsm Slit 16G 600 Slit mm",
  "275gsm Slit 16G 600mm",
  "275gsm Slit 18G",
  "275gsm Slit 18G 100 Slit mm",
  "275gsm Slit 18G 100mm",
  "275gsm Slit 18G 120 Slit mm",
  "275gsm Slit 18G 120mm",
  "275gsm Slit 18G 137 Slit mm",
  "275gsm Slit 18G 137mm",
  "275gsm Slit 18G 300 Slit mm",
  "275gsm Slit 18G 300mm",
  "275gsm Slit 18G 600 Slit mm",
  "275gsm Slit 18G 600mm",
  "275gsm Slit 20G",
  "275gsm Slit 20G 100 Slit mm",
  "275gsm Slit 20G 100mm",
  "275gsm Slit 20G 120 Slit mm",
  "275gsm Slit 20G 120mm",
  "275gsm Slit 20G 137 Slit mm",
  "275gsm Slit 20G 137mm",
  "275gsm Slit 20G 300 Slit mm",
  "275gsm Slit 20G 300mm",
  "275gsm Slit 20G 600 Slit mm",
  "275gsm Slit 20G 600mm",
  "275gsm Slit 22G",
  "275gsm Slit 22G 100 Slit mm",
  "275gsm Slit 22G 100mm",
  "275gsm Slit 22G 120 Slit mm",
  "275gsm Slit 22G 120mm",
  "275gsm Slit 22G 137 Slit mm",
  "275gsm Slit 22G 137mm",
  "275gsm Slit 22G 300 Slit mm",
  "275gsm Slit 22G 300mm",
  "275gsm Slit 22G 600 Slit mm",
  "275gsm Slit 22G 600mm",
  "275gsm Slit 24G",
  "275gsm Slit 24G 100 Slit mm",
  "275gsm Slit 24G 100mm",
  "275gsm Slit 24G 120 Slit mm",
  "275gsm Slit 24G 120mm",
  "275gsm Slit 24G 137 Slit mm",
  "275gsm Slit 24G 137mm",
  "275gsm Slit 24G 300 Slit mm",
  "275gsm Slit 24G 300mm",
  "275gsm Slit 24G 600 Slit mm",
  "275gsm Slit 24G 600mm",
  "275gsm Slit 26G",
  "275gsm Slit 26G 100 Slit mm",
  "275gsm Slit 26G 100mm",
  "275gsm Slit 26G 120 Slit mm",
  "275gsm Slit 26G 120mm",
  "275gsm Slit 26G 137 Slit mm",
  "275gsm Slit 26G 137mm",
  "275gsm Slit 26G 300 Slit mm",
  "275gsm Slit 26G 300mm",
  "275gsm Slit 26G 600 Slit mm",
  "275gsm Slit 26G 600mm",
  "8 mm JTR",
  "Alu. 0.8mm",
  "Alu. 1.2mm",
  "Alu. 1mm",
  "Alu. Rod 10mm",
  "Alu. Tape",
  "Bright Rod 10mm",
  "Bright Rod 8mm",
  "Bubble Wrap",
  "C Clamp",
  "Cleats",
  "Corner 25mm",
  "Corner 32mm",
  "Gasket XLPE 10mm",
  "Gear 150 Dia",
  "H Bracket",
  "Inner Bush",
  "Insu Aerocell Acou. 10mm",
  "Insu Aerocell Acou. 15mm",
  "Insu Aerocell Thermal 13mm",
  "Insu Aerocell Thermal 13mm (GC-CLOTH)",
  "Insu Aerocell Thermal 16mm",
  "Insu Aerocell Thermal 19mm",
  "Insu Aerocell Thermal 32mm (GC-CLOTH)",
  "Insu Aerocell Thermal 9mm",
  "Insu Airofoam Thermal 13mm Al. Foil",
  "Insu Airofoam Thermal 16mm Al. Foil",
  "Insu Airofoam Thermal 19mm Al. Foil",
  "Insu Armaflex Thermal 13mm",
  "Insu Armaflex Thermal 13mm Al. Foil",
  "Insu Armaflex Thermal 19mm Al. Foil",
  "Insu Armaflex Thermal 25mm",
  "Insu Armaflex Thermal 25mm Al. Foil",
  "Insu Armaflex Thermal 6mm",
  "Insu Armaflex Thermal 6mm Al. Foil",
  "Insu Armaflex Thermal 9mm",
  "Insu Armaflex Thermal 9mm Al. Foil",
  "Insu Armasound Acou. 10mm",
  "Insu Armasound Acou. 15mm",
  "Insu Armasound Acou. 25mm",
  "Insu Kflex 10mm Acou.",
  "Insu Kflex 15mm Acou.",
  "Insu Kflex 6mm Acou.",
  "Insu Kflex Thermal 13mm",
  "Insu Kflex Thermal 13mm (Clad Grey)",
  "Insu Kflex Thermal 13mm (IC-Clad Black)",
  "Insu Kflex Thermal 13mm Al. Foil",
  "Insu Kflex Thermal 16mm",
  "Insu Kflex Thermal 16mm (Clad Grey)",
  "Insu Kflex Thermal 16mm (IC-Clad Black)",
  "Insu Kflex Thermal 16mm Al. Foil",
  "Insu Kflex Thermal 19mm",
  "Insu Kflex Thermal 19mm (Clad Grey)",
  "Insu Kflex Thermal 19mm (IC-Clad Black)",
  "Insu Kflex Thermal 19mm Al. Foil",
  "Insu Kflex Thermal 25mm",
  "Insu Kflex Thermal 25mm (Clad Grey)",
  "Insu Kflex Thermal 25mm (IC-Clad Black)",
  "Insu Kflex Thermal 25mm Acou.",
  "Insu Kflex Thermal 25mm Al. Foil",
  "Insu Kflex Thermal 32mm",
  "Insu Kflex Thermal 32mm (Clad Grey)",
  "Insu Kflex Thermal 32mm (IC-Clad Black)",
  "Insu Kflex Thermal 32mm Al. Foil",
  "Insu Kflex Thermal 6mm",
  "Insu Kflex Thermal 6mm (Clad Grey)",
  "Insu Kflex Thermal 6mm (IC-Clad Black)",
  "Insu Kflex Thermal 6mm Al. Foil",
  "Insu Kflex Thermal 9mm",
  "Insu Kflex Thermal 9mm (Clad Grey)",
  "Insu Kflex Thermal 9mm (IC-Clad Black)",
  "Insu Kflex Thermal 9mm Al. Foil",
  "Insu Paramount Acou 10mm Al. Foil",
  "Insu Paramount Thermal 13mm Al. Foil",
  "Insu Superlon Acou. 16mm",
  "Insu Superlon Acou. 19mm",
  "Insu Superlon Thermal 13mm",
  "Insu Superlon Thermal 13mm Al. Foil",
  "Insu Superlon Thermal 16mm",
  "Insu Superlon Thermal 16mm Al. Foil",
  "Insu Superlon Thermal 19mm",
  "Insu Superlon Thermal 19mm Al. Foil",
  "Insu Superlon Thermal 25mm",
  "Insu Superlon Thermal 25mm Al. Foil",
  "Insu Superlon Thermal 32mm",
  "Insu Superlon Thermal 32mm Al. Foil",
  "Insu Superlon Thermal 6mm",
  "Insu Superlon Thermal 6mm Al. Foil",
  "Insu Superlon Thermal 9mm",
  "Insu Superlon Thermal 9mm Al. Foil",
  "Insu Supreme 10mm Acou.",
  "Insu Supreme 15mm Acou.",
  "Insu Supreme Thermal 13mm",
  "Insu Supreme Thermal 13mm Al. Foil",
  "Insu Supreme Thermal 16mm",
  "Insu Supreme Thermal 19mm",
  "Insu Supreme Thermal 19mm Al. Foil",
  "Insu Supreme Thermal 25mm",
  "Insu Supreme Thermal 25mm Al. Foil",
  "Insu Supreme Thermal 9mm",
  "Insu TB Acou 10mm Al. Foil",
  "Insu TB Acou 15mm Al. Foil",
  "Insu TB Acou 24mm Al. Foil",
  "Insu TB Thermal 13mm Al. Foil",
  "Insu TB Thermal 19mm Al. Foil",
  "Insu TB Thermal 25mm Al. Foil",
  "Insu TB Thermal 30mm Al. Foil",
  "Insu TB Thermal 9mm Al. Foil",
  "Insu Thermal IC Clad Tape",
  "Insu Thermal Tape",
  "MS Angle 25x25x3mm",
  "MS Angle 25x25x5mm",
  "MS Angle 30x30x3mm",
  "MS Angle 32x32x3mm",
  "MS Angle 35x35x5mm",
  "MS Angle 37x37x3mm",
  "MS Angle 40x40x5mm",
  "Neoprene Gasket",
  "Outer Bush",
  "PIR 20mm",
  "PIR 30mm",
  "Plain Corner",
  "Sealant Bucket",
  "Sealant Tube",
  "Silicon Tube",
  "SS 16G",
  "SS 18G",
  "SS 20G",
  "SS 22G",
  "Stretch Film",
  "Tape THBR 50mm x 50Mtr Alumn",
  "VCD Handle 20g",
  "XLPE Gasket"
];

const INSULATION_PRODUCT_LIST = [
  'Insu Kflex Thermal 6mm',
  'Insu Kflex Thermal 9mm',
  'Insu Kflex Thermal 13mm',
  'Insu Kflex Vidoflex 6mm',
  'Insu Kflex Vidoflex 9mm',
  'Insu Kflex Vidoflex 13mm',
  'Insu Kflex Vidoflex 19mm',
  'Insu Kflex Vidoflex 25mm',
  'Insu TF 6mm',
  'Insu TF 9mm',
  'Insu TF 13mm',
  'Insu TF 19mm',
  'Insu TF 25mm',
  'Insu XLPE Thermal 6mm',
  'Insu XLPE Thermal 8mm',
  'Insu XLPE Thermal 9mm',
  'Insu XLPE Thermal 12mm',
  'Insu XLPE Thermal 13mm',
  'Insu XLPE Thermal 15mm',
  'Insu XLPE Thermal 19mm',
  'Insu XLPE Thermal 20mm',
  'Insu XLPE Thermal 25mm',
  'Insu XLPE Acou. 10mm',
  'Insu XLPE Acou. 15mm',
  'Insu XLPE Acou. 25mm',
  'Insu Armasound Acou. 10mm',
  'Insu Armasound Acou. 15mm',
  'Insu Armasound Acou. 25mm',
  'Insu Aerocell Thermal 13mm'
];

const MAKE_LIST = ['Paramount', 'Vidoflex', 'Acoustic', 'Thermal', 'Supreme', 'Trocellen', 'Kflex', 'Armasound', 'Aerocell'];

const UNIT_LIST = ['sqft', 'sqmt', 'nos', 'rmt', 'kg', 'ltr', 'set', 'pcs', 'mtr'];

// ─── All Indian States & UTs for Zone Dropdown ──────────────────────────────
const INDIA_STATES = [
  { code: 'KA', name: 'Karnataka' },
  { code: 'HR', name: 'Haryana' },
  { code: 'TN', name: 'Tamil Nadu' },
  { code: 'KL', name: 'Kerala' },
  { code: 'AP', name: 'Andhra Pradesh' },
  { code: 'TS', name: 'Telangana' },
  { code: 'MH', name: 'Maharashtra' },
  { code: 'DL', name: 'Delhi' },
  { code: 'GJ', name: 'Gujarat' },
  { code: 'RJ', name: 'Rajasthan' },
  { code: 'UP', name: 'Uttar Pradesh' },
  { code: 'WB', name: 'West Bengal' },
  { code: 'PB', name: 'Punjab' },
  { code: 'MP', name: 'Madhya Pradesh' },
  { code: 'BR', name: 'Bihar' },
  { code: 'OD', name: 'Odisha' },
  { code: 'AS', name: 'Assam' },
  { code: 'JH', name: 'Jharkhand' },
  { code: 'CG', name: 'Chhattisgarh' },
  { code: 'UK', name: 'Uttarakhand' },
  { code: 'HP', name: 'Himachal Pradesh' },
  { code: 'GA', name: 'Goa' },
  { code: 'JK', name: 'Jammu and Kashmir' },
  { code: 'LA', name: 'Ladakh' },
  { code: 'CH', name: 'Chandigarh' },
  { code: 'PY', name: 'Puducherry' },
  { code: 'TR', name: 'Tripura' },
  { code: 'ML', name: 'Meghalaya' },
  { code: 'MN', name: 'Manipur' },
  { code: 'NL', name: 'Nagaland' },
  { code: 'GA', name: 'Goa' },
  { code: 'AR', name: 'Arunachal Pradesh' },
  { code: 'MZ', name: 'Mizoram' },
  { code: 'SK', name: 'Sikkim' },
  { code: 'AN', name: 'Andaman and Nicobar Islands' },
  { code: 'DN', name: 'Dadra and Nagar Haveli and Daman and Diu' },
  { code: 'LD', name: 'Lakshadweep' }
];

// Build a product item row for PO / Billing / Insulation modals (with searchable Product & Material)
function buildProductItemRow(containerId, idx, existing = {}) {
  const unitOptions = UNIT_LIST.map(u =>
    `<option value="${u}" ${existing.unit === u ? 'selected' : ''}>${u}</option>`
  ).join('');
  const safeProd = escapeHtml(existing.product || '');
  const safeMat = escapeHtml(existing.material || '');

  return `
    <div class="product-item-row" data-row-idx="${idx}" style="display:grid; grid-template-columns: 2fr 1.5fr 1fr 1fr 32px; gap:6px; align-items:center; background:#f8fafc; border:1px solid var(--border); border-radius:8px; padding:8px 10px;">
      <div class="pi-combobox" style="position:relative;">
        <input class="form-input pi-product-search" type="text" placeholder="🔍 Search product..." autocomplete="off" value="${safeProd}" style="font-size:0.85rem; width:100%; box-sizing:border-box;">
        <input class="pi-product-value" type="hidden" value="${safeProd}">
      </div>
      <div class="pi-combobox" style="position:relative;">
        <input class="form-input pi-material-search" type="text" placeholder="🔍 Search material..." autocomplete="off" value="${safeMat}" style="font-size:0.85rem; width:100%; box-sizing:border-box;">
        <input class="pi-material-value" type="hidden" value="${safeMat}">
      </div>
      <select class="form-input pi-unit" style="font-size:0.85rem;">
        <option value="">Unit</option>
        ${unitOptions}
      </select>
      <input class="form-input pi-qty" type="number" placeholder="Qty" min="0" step="0.01" value="${existing.qty || ''}" style="font-size:0.85rem;">
      <button type="button" class="btn btn-ghost btn-sm pi-remove-btn" style="color:var(--danger); font-size:1.1rem; padding:2px 6px; min-width:28px;" title="Remove">✕</button>
    </div>
  `;
}

// Singleton portal dropdown — one shared dropdown on body
let _portalDropdown = null;
let _portalActiveInput = null;
let _portalHiddenInput = null;
let _portalHighlighted = -1;
let _portalMode = 'product'; // 'product' | 'material'

function getPortalDropdown() {
  if (_portalDropdown) return _portalDropdown;

  _portalDropdown = document.createElement('div');
  _portalDropdown.id = 'pi-portal-dropdown';
  _portalDropdown.style.cssText = `
    display: none;
    position: fixed;
    z-index: 99999;
    background: #ffffff;
    border: 2px solid #4f46e5;
    border-radius: 10px;
    max-height: 240px;
    overflow-y: auto;
    box-shadow: 0 12px 40px rgba(79,70,229,0.18), 0 2px 8px rgba(0,0,0,0.12);
    min-width: 240px;
    padding: 4px 0;
  `;

  // Click on an item
  _portalDropdown.addEventListener('mousedown', (e) => {
    const item = e.target.closest('.pi-combo-item');
    if (item) {
      e.preventDefault();
      if (item.classList.contains('add-new-product-option')) {
        const label = _portalMode === 'material' ? 'material' : 'product';
        const name = prompt(`Enter new ${label} name:`);
        if (name && name.trim()) {
          const trimmed = name.trim();
          let targetList;
          if (_portalMode === 'material') {
            targetList = RAW_MATERIALS_LIST;
          } else {
            const isInsulation = _portalActiveInput && _portalActiveInput.closest('#insulation-items-container');
            targetList = isInsulation ? INSULATION_PRODUCT_LIST : PRODUCT_LIST;
          }
          if (!targetList.includes(trimmed)) {
            targetList.unshift(trimmed);
          }
          _selectPortalProduct(trimmed);
        }
      } else {
        _selectPortalProduct(item.dataset.value);
      }
    }
  });

  document.body.appendChild(_portalDropdown);
  return _portalDropdown;
}

function _positionPortalDropdown(inputEl) {
  const dd = getPortalDropdown();
  const rect = inputEl.getBoundingClientRect();
  dd.style.top = (rect.bottom + 4) + 'px';
  dd.style.left = rect.left + 'px';
  dd.style.width = Math.max(rect.width, 260) + 'px';
}

function _renderPortalDropdown(query) {
  const dd = getPortalDropdown();
  const q = (query || '').toLowerCase().trim();
  const isInsulation = _portalActiveInput && _portalActiveInput.closest('#insulation-items-container');
  const sourceList = _portalMode === 'material'
    ? RAW_MATERIALS_LIST
    : (isInsulation ? INSULATION_PRODUCT_LIST : PRODUCT_LIST);

  const filtered = q
    ? sourceList.filter(p => p.toLowerCase().includes(q))
    : sourceList;

  let html = `
    <div class="pi-combo-item add-new-product-option"
      style="padding:9px 14px; font-size:0.84rem; cursor:pointer; font-weight:700; color:#4f46e5; border-bottom:2px solid #e0e7ff; background:#f5f3ff;"
      onmouseenter="this.style.background='#ede9fe';"
      onmouseleave="this.style.background='#f5f3ff';">
      ${_portalMode === 'material' ? '➕ Add New Material Name' : '➕ Add New Product Name'}
    </div>
  `;

  if (!filtered.length) {
    dd.innerHTML = html + `<div style="padding:10px 14px; font-size:0.83rem; color:#9ca3af;">No ${_portalMode === 'material' ? 'materials' : 'products'} found</div>`;
  } else {
    dd.innerHTML = html + filtered.map((p, i) => {
      const escaped = p.replace(/"/g, '&quot;');
      const hl = q
        ? p.replace(
          new RegExp(`(${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi'),
          '<mark style="background:#ede9fe; color:#4f46e5; font-weight:700; border-radius:3px; padding:0 2px;">$1</mark>'
        )
        : p;
      return `<div class="pi-combo-item"
        data-value="${escaped}"
        style="padding:9px 14px; font-size:0.84rem; cursor:pointer; border-bottom:1px solid #f3f4f6; transition:background 0.12s; display:flex; align-items:center; gap:8px;"
        onmouseenter="this.style.background='#f5f3ff'; this.style.color='#4f46e5';"
        onmouseleave="this.style.background=''; this.style.color='';">
        ${hl}
      </div>`;
    }).join('');
  }

  _portalHighlighted = -1;
  _positionPortalDropdown(_portalActiveInput);
  dd.style.display = 'block';
}

function _selectPortalProduct(value) {
  if (_portalActiveInput) _portalActiveInput.value = value;
  if (_portalHiddenInput) _portalHiddenInput.value = value;
  _closePortalDropdown();
}

function _closePortalDropdown() {
  const dd = getPortalDropdown();
  dd.style.display = 'none';
  if (_portalHiddenInput && _portalActiveInput) {
    _portalHiddenInput.value = _portalActiveInput.value.trim();
  }
  _portalActiveInput = null;
  _portalHiddenInput = null;
  _portalHighlighted = -1;
}

// Close portal dropdown when clicking outside
document.addEventListener('mousedown', (e) => {
  const dd = getPortalDropdown();
  if (dd.style.display === 'none') return;
  if (!dd.contains(e.target) && e.target !== _portalActiveInput) {
    _closePortalDropdown();
  }
}, true);

// Reposition on scroll / resize
window.addEventListener('scroll', () => {
  if (_portalActiveInput && getPortalDropdown().style.display !== 'none') {
    _positionPortalDropdown(_portalActiveInput);
  }
}, true);

window.addEventListener('resize', () => {
  if (_portalActiveInput && getPortalDropdown().style.display !== 'none') {
    _positionPortalDropdown(_portalActiveInput);
  }
});

function wireSearchInput(searchInput, hiddenInput, mode) {
  if (!searchInput) return;

  searchInput.addEventListener('focus', () => {
    _portalMode = mode;
    _portalActiveInput = searchInput;
    _portalHiddenInput = hiddenInput;
    _renderPortalDropdown(searchInput.value);
  });

  searchInput.addEventListener('input', () => {
    _portalMode = mode;
    _portalActiveInput = searchInput;
    _portalHiddenInput = hiddenInput;
    if (hiddenInput) hiddenInput.value = searchInput.value;
    _renderPortalDropdown(searchInput.value);
  });

  searchInput.addEventListener('keydown', (e) => {
    const dd = getPortalDropdown();
    if (dd.style.display === 'none') return;
    const items = dd.querySelectorAll('.pi-combo-item');
    if (!items.length) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      _portalHighlighted = Math.min(_portalHighlighted + 1, items.length - 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      _portalHighlighted = Math.max(_portalHighlighted - 1, 0);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (_portalHighlighted >= 0 && items[_portalHighlighted]) {
        _selectPortalProduct(items[_portalHighlighted].dataset.value);
      } else {
        _closePortalDropdown();
      }
      return;
    } else if (e.key === 'Escape') {
      _closePortalDropdown();
      return;
    } else {
      return;
    }

    items.forEach((item, i) => {
      if (i === _portalHighlighted) {
        item.style.background = '#f5f3ff';
        item.style.color = '#4f46e5';
        item.scrollIntoView({ block: 'nearest' });
      } else {
        item.style.background = '';
        item.style.color = '';
      }
    });
  });
}

function attachComboboxBehavior(row) {
  const prodSearch = row.querySelector('.pi-product-search');
  const prodHidden = row.querySelector('.pi-product-value');
  const matSearch = row.querySelector('.pi-material-search');
  const matHidden = row.querySelector('.pi-material-value');

  wireSearchInput(prodSearch, prodHidden, 'product');
  wireSearchInput(matSearch, matHidden, 'material');

  // When row is removed, close dropdown if it belongs to this row's inputs
  row.querySelector('.pi-remove-btn').addEventListener('click', () => {
    if (_portalActiveInput === prodSearch || _portalActiveInput === matSearch) _closePortalDropdown();
    row.remove();
  });
}

function addProductItemRow(containerId, existing = {}) {
  const container = document.getElementById(containerId);
  if (!container) return;
  const idx = container.children.length;
  const tmp = document.createElement('div');
  tmp.innerHTML = buildProductItemRow(containerId, idx, existing);
  const row = tmp.firstElementChild;
  attachComboboxBehavior(row);
  container.appendChild(row);
}

function collectProductItems(containerId) {
  const container = document.getElementById(containerId);
  if (!container) return [];
  const items = [];
  container.querySelectorAll('.product-item-row').forEach(row => {
    const searchInput = row.querySelector('.pi-product-search');
    const hiddenInput = row.querySelector('.pi-product-value');
    const product = ((searchInput ? searchInput.value : '') || (hiddenInput ? hiddenInput.value : '')).trim();
    const qtyInput = row.querySelector('.pi-qty');
    const qty = (qtyInput && qtyInput.value !== '') ? parseFloat(qtyInput.value) : null;
    const unitEl = row.querySelector('.pi-unit');
    const unit = unitEl ? unitEl.value.trim() : '';
    const rateEl = row.querySelector('.pi-rate');
    const rate = (rateEl && rateEl.value !== '') ? parseFloat(rateEl.value) : null;
    const matSearchEl = row.querySelector('.pi-material-search');
    const matHiddenEl = row.querySelector('.pi-material-value');
    const materialEl = row.querySelector('.pi-material');
    const material = (
      (matSearchEl ? matSearchEl.value : '') ||
      (matHiddenEl ? matHiddenEl.value : '') ||
      (materialEl ? materialEl.value : '')
    ).trim() || undefined;
    const makeEl = row.querySelector('.pi-make');
    const make = makeEl ? makeEl.value.trim() : undefined;

    if (product) {
      items.push({ product, qty, unit, rate, material, make });
    }
  });
  return items;
}

function populateProductItems(containerId, items) {
  const container = document.getElementById(containerId);
  if (!container) return;
  container.innerHTML = '';
  (items || []).forEach(item => addProductItemRow(containerId, item));
}

// ─── Init ────────────────────────────────────────────────────────────────────
async function initPlanning() {
  // Auth guard: planning dept, admin, manager all can access
  const allowedRoles = ['planning', 'admin', 'manager'];
  currentUser = requireAuth(allowedRoles);
  if (!currentUser) return;

  setupLogout();
  populateTopbar(currentUser);
  setupNotifications();

  // Branch pill
  const branchFromQuery = new URLSearchParams(window.location.search).get('branch');
  const storedBranch = sessionStorage.getItem('active_branch') || localStorage.getItem('active_branch');
  currentBranch = (branchFromQuery || storedBranch || currentUser.branch || 'maalur').toLowerCase();
  sessionStorage.setItem('active_branch', currentBranch);
  localStorage.setItem('active_branch', currentBranch);

  try {
    const url = new URL(window.location.href);
    if (currentBranch) url.searchParams.set('branch', currentBranch);
    window.history.replaceState({}, '', url.toString());
  } catch (e) {}

  const pillText = document.getElementById('branch-pill-text');
  if (pillText) pillText.textContent = capitalize(currentBranch || '—');

  // Handle browser Back & Forward navigation
  window.addEventListener('popstate', async () => {
    const branchFromQuery = new URLSearchParams(window.location.search).get('branch');
    if (branchFromQuery && branchFromQuery.toLowerCase() !== currentBranch) {
      currentBranch = branchFromQuery.toLowerCase();
      sessionStorage.setItem('active_branch', currentBranch);
      localStorage.setItem('active_branch', currentBranch);
      if (pillText) pillText.textContent = capitalize(currentBranch || '—');
      if (typeof loadAllData === 'function') await loadAllData();
      else if (typeof fetchPlanningData === 'function') await fetchPlanningData();
    }
  });

  // Back button routing with sub-tab & modal history
  const backBtn = document.getElementById('back-btn');
  if (backBtn) {
    backBtn.addEventListener('click', () => {
      // 1. If any modal is open, close it first
      const openModal = document.querySelector('.modal-backdrop:not(.hidden)');
      if (openModal) {
        openModal.classList.add('hidden');
        return;
      }

      // 2. Sub-tab filter history
      if (planningTabHistory.length > 1) {
        planningTabHistory.pop();
        const prev = planningTabHistory[planningTabHistory.length - 1];
        if (prev) {
          const bifBtn = document.querySelector(`#project-bifurcation-tabs .bifurcation-tab-btn[data-bifurcation="${prev.bifurcation}"]`);
          if (bifBtn) bifBtn.click();
          const statBtn = document.querySelector(`#project-status-tabs .status-tab-btn[data-status="${prev.status}"]`);
          if (statBtn) statBtn.click();
          const convBtn = document.querySelector(`#project-conversion-tabs .conversion-tab-btn[data-conversion="${prev.conversion}"]`);
          if (convBtn) convBtn.click();
        }
        return;
      }

      // 3. Return to role dashboard
      const brParam = currentBranch ? `?branch=${encodeURIComponent(currentBranch)}` : '';
      if (currentUser && (currentUser.role === 'admin' || currentUser.hasAdminPower)) window.location.href = `/admin-dashboard.html${brParam}`;
      else if (currentUser && currentUser.role === 'manager') window.location.href = `/manager-dashboard.html${brParam}`;
      else window.location.href = `/dept-dashboard.html${brParam}`;
    });
  }

  // Refresh button — animate spin icon & refresh workspace data
  const refreshBtn = document.getElementById('refresh-btn');
  if (refreshBtn) {
    refreshBtn.addEventListener('click', async () => {
      const icon = refreshBtn.querySelector('.refresh-icon');
      if (icon) {
        icon.style.transform = 'rotate(360deg)';
        setTimeout(() => { icon.style.transform = 'rotate(0deg)'; }, 600);
      }
      try {
        await loadProjects();
        showToast('Planning workspace refreshed', 'success');
      } catch (err) {
        console.error('Planning refresh error:', err);
        showToast('Planning workspace refreshed', 'success');
      }
    });
  }

  // Show/hide upload section and admin download bar
  const uploadSection = document.getElementById('upload-section');
  const adminBar = document.getElementById('admin-download-bar');

  // Only Planning department users can upload drawings
  if (['manager', 'admin'].includes(currentUser.role)) {
    if (uploadSection) uploadSection.classList.add('hidden');
  }
  if (['admin', 'manager', 'planning'].includes(currentUser.role)) {
    if (adminBar) adminBar.classList.remove('hidden');
    setupDownloadBar();
  }

  setupUploadZone();
  setupSubmitModal();
  setupZoneCombobox();
  setupPoUpdateModal();
  setupBillingModal();
  setupProjectConversionModal();
  setupInsulationModal();
  setupReviewModal();
  setupDetailModal();
  setupCalendarExportModal();

  const searchInput = document.getElementById('project-search-input');
  if (searchInput) {
    searchInput.addEventListener('input', () => {
      renderFilteredList(currentBranchProjects);
    });
  }

  const monthSelect = document.getElementById('month-filter-select');
  if (monthSelect) {
    monthSelect.value = CURRENT_REALTIME_MONTH;
    monthSelect.addEventListener('change', () => {
      currentMonthFilter = monthSelect.value;
      updateBifurcationCounts();
      updateStatusCounts();
      updateConversionCounts();
      renderFilteredList(currentBranchProjects);
      const monthLabel = currentMonthFilter === 'all' ? 'All Months' : currentMonthFilter;
      showToast(`Filtered projects by ${monthLabel}`, 'info');
    });
  }

  const yearSelect = document.getElementById('year-filter-select');
  if (yearSelect) {
    yearSelect.value = CURRENT_REALTIME_YEAR;
    yearSelect.addEventListener('change', () => {
      currentYearFilter = yearSelect.value;
      updateBifurcationCounts();
      updateStatusCounts();
      updateConversionCounts();
      renderFilteredList(currentBranchProjects);
      const yearLabel = currentYearFilter === 'all' ? 'All Years' : currentYearFilter;
      showToast(`Filtered projects by year ${yearLabel}`, 'info');
    });
  }

  await loadProjects();
}

// ─── Upload Zone ─────────────────────────────────────────────────────────────
function setupUploadZone() {
  const zone = document.getElementById('upload-zone');
  const fileInput = document.getElementById('file-input');
  if (!zone || !fileInput) return;

  zone.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', (e) => {
    if (e.target.files[0]) handleFileSelected(e.target.files[0]);
  });

  zone.addEventListener('dragover', (e) => {
    e.preventDefault();
    zone.classList.add('drag-over');
  });
  zone.addEventListener('dragleave', () => zone.classList.remove('drag-over'));
  zone.addEventListener('drop', (e) => {
    e.preventDefault();
    zone.classList.remove('drag-over');
    const file = e.dataTransfer.files[0];
    if (file) handleFileSelected(file);
  });
}

function handleFileSelected(file) {
  // Block OTF files
  if (file.name.toLowerCase().endsWith('.otf')) {
    showToast('OTF files are not accepted', 'error');
    return;
  }

  selectedFile = file;

  // Show submit modal with file preview
  const nameEl = document.getElementById('submit-file-name');
  const sizeEl = document.getElementById('submit-file-size');
  const iconEl = document.getElementById('submit-file-icon');

  if (nameEl) nameEl.textContent = file.name;
  if (sizeEl) sizeEl.textContent = formatFileSize(file.size);
  if (iconEl) iconEl.textContent = getFileIcon(file.name);

  const reviseIdEl = document.getElementById('s-revise-project-id');
  const titleEl = document.getElementById('submit-modal-title');
  const confirmBtn = document.getElementById('submit-modal-confirm');

  if (revisingProject) {
    if (reviseIdEl) reviseIdEl.value = revisingProject.id;
    if (titleEl) titleEl.textContent = `🔄 Revise Project #${revisingProject.job_no}`;
    if (confirmBtn) confirmBtn.innerHTML = `<svg width="13" height="13" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"/></svg> Submit Project`;

    document.getElementById('s-job-no').value = revisingProject.job_no || '';
    document.getElementById('s-job-no').readOnly = true;
    if (document.getElementById('s-otf')) document.getElementById('s-otf').value = revisingProject.otf || '';

    document.getElementById('s-customer').value = revisingProject.customer_name || '';
    document.getElementById('s-project-name').value = revisingProject.project_name || '';
    document.getElementById('s-place').value = revisingProject.place || '';
    document.getElementById('s-location').value = revisingProject.location || '';

    const zoneSearch = document.getElementById('s-zone-search');
    const zoneHidden = document.getElementById('s-zone');
    if (zoneSearch && zoneHidden) {
      zoneSearch.value = revisingProject.zone || '';
      zoneHidden.value = revisingProject.zone || '';
    }

    if ((revisingProject.customer_type || '').toLowerCase() === 'knnd') {
      const knndRadio = document.getElementById('ctype-knnd');
      if (knndRadio) knndRadio.checked = true;
      document.getElementById('s-customer').readOnly = true;
      document.getElementById('s-customer').style.background = '#f8fafc';
    } else {
      const othersRadio = document.getElementById('ctype-others');
      if (othersRadio) othersRadio.checked = true;
      document.getElementById('s-customer').readOnly = false;
      document.getElementById('s-customer').style.background = '#ffffff';
    }

    const existingPo = safeParseItems(revisingProject.po_items, revisingProject.po_quantity, null, null, 'PO Item');
    populateProductItems('po-items-container', existingPo);
  } else {
    if (reviseIdEl) reviseIdEl.value = '';
    if (titleEl) titleEl.textContent = '📋 New Project Details';
    if (confirmBtn) confirmBtn.innerHTML = `<svg width="13" height="13" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"/></svg> Submit Project`;
    document.getElementById('s-job-no').readOnly = false;
    const knndRadio = document.getElementById('ctype-knnd');
    const custInput = document.getElementById('s-customer');
    if (knndRadio) knndRadio.checked = true;
    if (custInput) {
      custInput.value = 'KNND';
      custInput.readOnly = true;
      custInput.style.background = '#f8fafc';
    }
    if (document.getElementById('s-project-name')) document.getElementById('s-project-name').value = '';
    if (document.getElementById('s-place')) document.getElementById('s-place').value = '';
    if (document.getElementById('s-location')) document.getElementById('s-location').value = '';
    if (document.getElementById('s-zone')) document.getElementById('s-zone').value = '';
    if (document.getElementById('s-zone-search')) document.getElementById('s-zone-search').value = '';
    if (document.getElementById('s-otf')) {
      document.getElementById('s-otf').value = '';
      delete document.getElementById('s-otf').dataset.manualEdit;
    }
    if (document.getElementById('po-items-container')) document.getElementById('po-items-container').innerHTML = '';
    fetchNextJobNo();
  }

  document.getElementById('submit-modal').classList.remove('hidden');
}

function formatFileSize(bytes) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

function getFileIcon(filename) {
  const ext = filename.split('.').pop().toLowerCase();
  const icons = { png: '🖼️', jpg: '🖼️', jpeg: '🖼️', pdf: '📕', dwg: '📐', dxf: '📐', xlsx: '📊', xls: '📊', doc: '📄', docx: '📄' };
  return icons[ext] || '📄';
}

async function fetchNextJobNo() {
  if (revisingProject || document.getElementById('s-revise-project-id').value) return;

  const custEl = document.getElementById('s-customer');
  const projNameEl = document.getElementById('s-project-name');
  const placeEl = document.getElementById('s-place');
  const jobNoEl = document.getElementById('s-job-no');
  const statusEl = document.getElementById('s-job-no-status');
  if (!jobNoEl) return;

  const custName = custEl ? custEl.value.trim() : '';
  const projName = projNameEl ? projNameEl.value.trim() : '';
  const place = placeEl ? placeEl.value.trim() : '';
  const urlBranch = new URLSearchParams(window.location.search).get('branch');
  const storedBranch = sessionStorage.getItem('active_branch');
  const branch = (urlBranch || storedBranch || currentBranch || (currentUser && currentUser.branch) || 'maalur').toLowerCase();

  try {
    const res = await apiFetch(`/planning/next-job-no?branch=${branch}&customer_name=${encodeURIComponent(custName)}&project_name=${encodeURIComponent(projName)}&place=${encodeURIComponent(place)}`);
    if (res && res.ok) {
      const data = await res.json();
      jobNoEl.value = data.next_job_no;
      const otfEl = document.getElementById('s-otf');
      if (otfEl && !otfEl.dataset.manualEdit) {
        otfEl.value = (data.is_existing && data.otf) ? data.otf : '';
      }
      if (statusEl) {
        statusEl.textContent = '';
      }
    }
  } catch (err) {
    console.error('Error fetching job number:', err);
  }
}

// ─── Submit Modal ─────────────────────────────────────────────────────────────
function setupSubmitModal() {
  const modal = document.getElementById('submit-modal');
  const closeBtn = document.getElementById('submit-modal-close');
  const cancelBtn = document.getElementById('submit-modal-cancel');
  const confirmBtn = document.getElementById('submit-modal-confirm');
  const addPoBtn = document.getElementById('add-po-item-btn');
  if (!modal) return;

  // Customer type change listener
  const knndRadio = document.getElementById('ctype-knnd');
  const othersRadio = document.getElementById('ctype-others');
  const customerInput = document.getElementById('s-customer');

  if (knndRadio && othersRadio && customerInput) {
    knndRadio.addEventListener('change', () => {
      if (knndRadio.checked) {
        customerInput.value = 'KNND';
        customerInput.readOnly = true;
        customerInput.style.background = '#f8fafc';
        fetchNextJobNo();
      }
    });
    othersRadio.addEventListener('change', () => {
      if (othersRadio.checked) {
        customerInput.value = '';
        customerInput.readOnly = false;
        customerInput.style.background = '#ffffff';
        customerInput.focus();
        fetchNextJobNo();
      }
    });
    customerInput.addEventListener('input', fetchNextJobNo);
  }

  // Next job no generators listeners
  const projNameEl = document.getElementById('s-project-name');
  const placeEl = document.getElementById('s-place');
  if (projNameEl) projNameEl.addEventListener('input', fetchNextJobNo);
  if (placeEl) placeEl.addEventListener('input', fetchNextJobNo);
  const otfEl = document.getElementById('s-otf');
  if (otfEl) {
    otfEl.addEventListener('input', () => {
      otfEl.dataset.manualEdit = otfEl.value.trim() ? '1' : '';
    });
  }

  // Add PO item row button
  if (addPoBtn) addPoBtn.addEventListener('click', () => addProductItemRow('po-items-container'));

  [closeBtn, cancelBtn].forEach(b => b && b.addEventListener('click', () => {
    modal.classList.add('hidden');
    selectedFile = null;
    revisingProject = null;
    document.getElementById('s-revise-project-id').value = '';
    document.getElementById('file-input').value = '';
  }));

  modal.addEventListener('click', (e) => {
    if (e.target === modal) {
      modal.classList.add('hidden');
      selectedFile = null;
      revisingProject = null;
      document.getElementById('s-revise-project-id').value = '';
    }
  });

  if (confirmBtn) {
    confirmBtn.addEventListener('click', async () => {
      const jobNo = document.getElementById('s-job-no').value.trim();
      const selectedType = (document.querySelector('input[name="customer_type"]:checked')?.value || 'knnd').toLowerCase();
      let customer = document.getElementById('s-customer').value.trim();
      if (selectedType === 'knnd' && !customer) customer = 'KNND';
      const projName = document.getElementById('s-project-name').value.trim();
      const place = document.getElementById('s-place').value.trim();
      const zoneSearch = document.getElementById('s-zone-search');
      const zoneHidden = document.getElementById('s-zone');
      const zone = (zoneSearch?.value || zoneHidden?.value || '').trim();
      if (zoneHidden) zoneHidden.value = zone;

      const location = document.getElementById('s-location').value.trim();
      const customerType = document.querySelector('input[name="customer_type"]:checked').value;

      const errEl = document.getElementById('submit-error');
      const errMsg = document.getElementById('submit-error-msg');

      if (!jobNo || !customer || !projName || !place || !location || !zone) {
        errMsg.textContent = 'Job No, Customer, Project Name, Place, Zone and Location are all required.';
        errEl.classList.remove('hidden');
        return;
      }

      // Collect PO product items
      const poItems = collectProductItems('po-items-container');

      errEl.classList.add('hidden');
      confirmBtn.disabled = true;
      confirmBtn.innerHTML = '<span class="spinner"></span> Submitting...';

      try {
        const otfVal = document.getElementById('s-otf') ? document.getElementById('s-otf').value.trim() : '';
        const formData = new FormData();
        formData.append('job_no', jobNo);
        formData.append('otf', otfVal);
        formData.append('customer_name', customer);
        formData.append('customer_type', customerType);
        formData.append('project_name', projName);
        formData.append('place', place);
        formData.append('zone', zone);
        formData.append('location', location);
        formData.append('po_quantity', poItems.length || 0);
        formData.append('po_items', JSON.stringify(poItems));
        formData.append('branch', currentBranch || currentUser.branch || 'maalur');
        if (selectedFile) formData.append('drawing', selectedFile);

        const token = getToken();
        const reviseId = document.getElementById('s-revise-project-id').value;
        const endpoint = reviseId ? `${API_PLANNING}/projects/${reviseId}/revise` : `${API_PLANNING}/submit`;
        const method = reviseId ? 'PATCH' : 'POST';

        const res = await fetch(endpoint, {
          method: method,
          headers: { 'Authorization': `Bearer ${token}` },
          body: formData,
        });

        let data;
        const contentType = res.headers.get('content-type');
        if (contentType && contentType.includes('application/json')) {
          data = await res.json();
        } else {
          const rawText = await res.text();
          throw new Error(rawText || `Server error (${res.status})`);
        }

        if (!res.ok) throw new Error(data.error || 'Submission failed');

        showToast(reviseId ? `Project #${jobNo} revised & resubmitted for approval 🔄` : `Project ${jobNo} created successfully ✅`, 'success');
        modal.classList.add('hidden');
        selectedFile = null;
        revisingProject = null;
        document.getElementById('s-revise-project-id').value = '';
        document.getElementById('file-input').value = '';
        document.getElementById('s-job-no').value = '';
        document.getElementById('s-job-no').readOnly = false;
        if (document.getElementById('ctype-knnd')) document.getElementById('ctype-knnd').checked = true;
        document.getElementById('s-customer').value = 'KNND';
        document.getElementById('s-customer').readOnly = true;
        document.getElementById('s-customer').style.background = '#f8fafc';
        document.getElementById('s-project-name').value = '';
        document.getElementById('s-place').value = '';
        document.getElementById('s-zone').value = '';
        document.getElementById('s-zone-search').value = '';
        document.getElementById('s-location').value = '';
        document.getElementById('po-items-container').innerHTML = '';
        const titleEl = document.getElementById('submit-modal-title');
        if (titleEl) titleEl.textContent = '📋 New Project Details';
        await loadProjects();
      } catch (err) {
        errMsg.textContent = err.message;
        errEl.classList.remove('hidden');
      } finally {
        confirmBtn.disabled = false;
        confirmBtn.innerHTML = `<svg width="13" height="13" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"/></svg> Submit Project`;
      }
    });
  }
}

// ─── Setup Zone Combobox ──────────────────────────────────────────────────
function setupZoneCombobox() {
  const searchInput = document.getElementById('s-zone-search');
  const hiddenInput = document.getElementById('s-zone');
  if (!searchInput || !hiddenInput) return;

  let dd = document.getElementById('zone-portal-dropdown');
  if (!dd) {
    dd = document.createElement('div');
    dd.id = 'zone-portal-dropdown';
    dd.style.cssText = `
      display: none; position: fixed; z-index: 99999; background: #ffffff;
      border: 2px solid #4f46e5; border-radius: 10px; max-height: 240px; overflow-y: auto;
      box-shadow: 0 12px 40px rgba(79,70,229,0.18), 0 2px 8px rgba(0,0,0,0.12);
      min-width: 240px; padding: 4px 0;
    `;
    document.body.appendChild(dd);
  }

  const renderZoneDropdown = (q) => {
    const query = (q || '').toLowerCase().trim();
    const filtered = query
      ? INDIA_STATES.filter(s => s.code.toLowerCase().includes(query) || s.name.toLowerCase().includes(query))
      : INDIA_STATES;

    if (!filtered.length) {
      dd.innerHTML = `<div style="padding:10px 14px; font-size:0.83rem; color:#9ca3af;">No state/zone found</div>`;
    } else {
      dd.innerHTML = filtered.map(s => {
        const val = `${s.code} (${s.name})`;
        return `<div class="zone-combo-item" data-value="${val}"
          style="padding:9px 14px; font-size:0.84rem; cursor:pointer; border-bottom:1px solid #f3f4f6; transition:background 0.12s;"
          onmouseenter="this.style.background='#f5f3ff'; this.style.color='#4f46e5';"
          onmouseleave="this.style.background=''; this.style.color='';">
          <strong>${s.code}</strong> — ${s.name}
        </div>`;
      }).join('');
    }

    const rect = searchInput.getBoundingClientRect();
    dd.style.top = (rect.bottom + 4) + 'px';
    dd.style.left = rect.left + 'px';
    dd.style.width = Math.max(rect.width, 240) + 'px';
    dd.style.display = 'block';
  };

  dd.onmousedown = (e) => {
    const item = e.target.closest('.zone-combo-item');
    if (item) {
      e.preventDefault();
      const val = item.dataset.value;
      searchInput.value = val;
      hiddenInput.value = val;
      dd.style.display = 'none';
    }
  };

  searchInput.addEventListener('focus', () => renderZoneDropdown(searchInput.value));
  searchInput.addEventListener('input', () => {
    hiddenInput.value = searchInput.value;
    renderZoneDropdown(searchInput.value);
  });
  searchInput.addEventListener('blur', () => {
    setTimeout(() => { dd.style.display = 'none'; }, 200);
  });
}

// ─── Load Projects ─────────────────────────────────────────────────────────────
async function loadProjects() {
  const listEl = document.getElementById('projects-list');
  if (!listEl) return;

  listEl.innerHTML = `<div style="text-align:center; padding:32px;"><span class="spinner"></span></div>`;

  try {
    const branchFromQuery = new URLSearchParams(window.location.search).get('branch');
    const targetBranch = (branchFromQuery || currentUser.branch || 'maalur').toLowerCase();

    const res = await apiFetch(`/planning/projects?branch=${targetBranch}`);
    if (!res || !res.ok) throw new Error('Failed to load projects');
    allProjects = await res.json();

    // Filter by branch
    let branchProjects = allProjects.filter(p => p.branch && p.branch.toLowerCase() === targetBranch);
    currentBranchProjects = branchProjects;

    // Populate year filter based on branch projects
    populateYearFilter(currentBranchProjects);

    // Update bifurcation counts based on unique projects (not locations)
    updateBifurcationCounts();

    // Attach bifurcation tab listeners if not attached
    const tabsContainer = document.getElementById('project-bifurcation-tabs');
    if (tabsContainer) {
      tabsContainer.querySelectorAll('.bifurcation-tab-btn').forEach(btn => {
        btn.onclick = () => {
          tabsContainer.querySelectorAll('.bifurcation-tab-btn').forEach(b => {
            b.classList.remove('active');
            b.style.background = 'transparent';
            b.style.color = '#64748b';
            b.style.boxShadow = 'none';
          });
          btn.classList.add('active');
          btn.style.background = '#ffffff';
          btn.style.color = '#4f46e5';
          btn.style.boxShadow = '0 1px 3px rgba(0,0,0,0.1)';
          currentBifurcation = btn.dataset.bifurcation || 'all';
          updateStatusCounts();
          renderFilteredList(currentBranchProjects);
        };
      });
    }

    // Attach status tab listeners (All Status, Accepted, Rejected)
    const statusTabsContainer = document.getElementById('project-status-tabs');
    if (statusTabsContainer) {
      statusTabsContainer.querySelectorAll('.status-tab-btn').forEach(btn => {
        btn.onclick = () => {
          statusTabsContainer.querySelectorAll('.status-tab-btn').forEach(b => {
            b.classList.remove('active');
            b.style.background = 'transparent';
            b.style.color = '#64748b';
            b.style.boxShadow = 'none';
          });
          btn.classList.add('active');
          btn.style.background = '#ffffff';
          btn.style.color = '#4f46e5';
          btn.style.boxShadow = '0 1px 3px rgba(0,0,0,0.1)';
          currentStatusFilter = btn.dataset.status || 'all';
          updateConversionCounts();
          renderFilteredList(currentBranchProjects);
        };
      });
    }

    // Attach conversion tab listeners (All Conversion, Converted, Not Converted)
    const conversionTabsContainer = document.getElementById('project-conversion-tabs');
    if (conversionTabsContainer) {
      conversionTabsContainer.querySelectorAll('.conversion-tab-btn').forEach(btn => {
        btn.onclick = () => {
          conversionTabsContainer.querySelectorAll('.conversion-tab-btn').forEach(b => {
            b.classList.remove('active');
            b.style.background = 'transparent';
            b.style.color = '#64748b';
            b.style.boxShadow = 'none';
          });
          btn.classList.add('active');
          btn.style.background = '#ffffff';
          btn.style.color = '#4f46e5';
          btn.style.boxShadow = '0 1px 3px rgba(0,0,0,0.1)';
          currentConversionFilter = btn.dataset.conversion || 'all';
          renderFilteredList(currentBranchProjects);
        };
      });
    }

    const searchInput = document.getElementById('project-search-input');
    if (searchInput) {
      searchInput.oninput = () => renderFilteredList(currentBranchProjects, true);
    }

    updateBifurcationCounts();
    updateStatusCounts();
    updateConversionCounts();
    renderFilteredList(currentBranchProjects, true);
  } catch (err) {
    listEl.innerHTML = `<p style="color:var(--danger); padding:16px;">Error: ${err.message}</p>`;
  }
}

function updateBifurcationCounts() {
  const filtered = filterProjectsByMonthAndYear(currentBranchProjects, currentMonthFilter, currentYearFilter);

  // Group by unique project identifier (job_no, or project_name if no job_no)
  // This considers ONLY the project and NOT the individual location entries
  const jobMap = {};
  filtered.forEach(p => {
    const key = p.job_no || p.project_name || String(p.id);
    if (!jobMap[key]) {
      jobMap[key] = (p.customer_type || 'others').toLowerCase();
    }
  });

  const uniqueList = Object.values(jobMap);
  const cntAll = uniqueList.length;
  const cntKnnd = uniqueList.filter(ct => ct === 'knnd').length;
  const cntOthers = uniqueList.filter(ct => ct !== 'knnd').length;

  const elAll = document.getElementById('cnt-all');
  const elKnnd = document.getElementById('cnt-knnd');
  const elOthers = document.getElementById('cnt-others');
  if (elAll) elAll.textContent = cntAll;
  if (elKnnd) elKnnd.textContent = cntKnnd;
  if (elOthers) elOthers.textContent = cntOthers;
}

function updateStatusCounts() {
  let catProjects = filterProjectsByMonthAndYear(currentBranchProjects, currentMonthFilter, currentYearFilter);
  if (currentBifurcation === 'knnd') {
    catProjects = catProjects.filter(p => (p.customer_type || 'others').toLowerCase() === 'knnd');
  } else if (currentBifurcation === 'others') {
    catProjects = catProjects.filter(p => (p.customer_type || 'others').toLowerCase() === 'others');
  }

  // Count unique job groups status
  const jobStatusMap = {};
  catProjects.forEach(p => {
    const key = p.job_no || p.project_name || String(p.id);
    if (!jobStatusMap[key]) {
      jobStatusMap[key] = (p.status || '').toLowerCase();
    }
  });

  const statuses = Object.values(jobStatusMap);
  const cntAll = statuses.length;
  const cntAccepted = statuses.filter(s => s === 'approved').length;
  const cntRejected = statuses.filter(s => s !== 'approved').length;

  const elStatusAll = document.getElementById('cnt-status-all');
  const elAccepted = document.getElementById('cnt-accepted');
  const elRejected = document.getElementById('cnt-rejected');
  if (elStatusAll) elStatusAll.textContent = cntAll;
  if (elAccepted) elAccepted.textContent = cntAccepted;
  if (elRejected) elRejected.textContent = cntRejected;
}

function updateConversionCounts() {
  let catProjects = filterProjectsByMonthAndYear(currentBranchProjects, currentMonthFilter, currentYearFilter);
  if (currentBifurcation === 'knnd') {
    catProjects = catProjects.filter(p => (p.customer_type || 'others').toLowerCase() === 'knnd');
  } else if (currentBifurcation === 'others') {
    catProjects = catProjects.filter(p => (p.customer_type || 'others').toLowerCase() === 'others');
  }

  if (currentStatusFilter === 'accepted') {
    catProjects = catProjects.filter(p => (p.status || '').toLowerCase() === 'approved');
  } else if (currentStatusFilter === 'rejected') {
    catProjects = catProjects.filter(p => (p.status || '').toLowerCase() !== 'approved');
  }

  const jobConvMap = {};
  catProjects.forEach(p => {
    const key = p.job_no || p.project_name || String(p.id);
    if (!jobConvMap[key]) {
      jobConvMap[key] = getProjectConversionStatus(p);
    }
  });

  const convStatuses = Object.values(jobConvMap);
  const cntConvAll = convStatuses.length;
  const cntConvConverted = convStatuses.filter(s => s === 'converted').length;
  const cntConvNotConverted = convStatuses.filter(s => s === 'not_converted').length;

  const elConvAll = document.getElementById('cnt-conv-all');
  const elConvConverted = document.getElementById('cnt-conv-converted');
  const elConvNotConverted = document.getElementById('cnt-conv-not-converted');
  if (elConvAll) elConvAll.textContent = cntConvAll;
  if (elConvConverted) elConvConverted.textContent = cntConvConverted;
  if (elConvNotConverted) elConvNotConverted.textContent = cntConvNotConverted;
}

let planningCurrentPage = 1;
const PLANNING_PAGE_SIZE = 50;
let currentPlanningGroups = [];

function renderPlanningPagination(totalItems) {
  const totalPages = Math.ceil(totalItems / PLANNING_PAGE_SIZE) || 1;
  if (planningCurrentPage > totalPages) planningCurrentPage = totalPages;
  if (planningCurrentPage < 1) planningCurrentPage = 1;

  const start = totalItems === 0 ? 0 : (planningCurrentPage - 1) * PLANNING_PAGE_SIZE + 1;
  const end = Math.min(planningCurrentPage * PLANNING_PAGE_SIZE, totalItems);
  const prevDisabled = (planningCurrentPage <= 1);
  const nextDisabled = (planningCurrentPage >= totalPages || totalItems === 0);

  const paginationHtml = `
    <div class="pagination-pill-widget" style="display:inline-flex; align-items:center; gap:10px; font-size:0.83rem; color:#475569; font-weight:600; background:#f8fafc; padding:3px 8px 3px 12px; border-radius:8px; border:1px solid #cbd5e1; user-select:none; white-space:nowrap; box-shadow:0 1px 2px rgba(0,0,0,0.03);">
      <span style="font-variant-numeric:tabular-nums; color:#334155; letter-spacing:0.01em;">
        ${start}–${end} of ${totalItems}
      </span>
      <div style="display:inline-flex; align-items:center; gap:4px;">
        <button type="button" class="btn-planning-page-prev" ${prevDisabled ? 'disabled' : ''} style="display:inline-flex; align-items:center; justify-content:center; width:26px; height:26px; border-radius:5px; border:1px solid ${prevDisabled ? '#e2e8f0' : '#cbd5e1'}; background:${prevDisabled ? '#f1f5f9' : '#ffffff'}; color:${prevDisabled ? '#94a3b8' : '#1e293b'}; cursor:${prevDisabled ? 'not-allowed' : 'pointer'}; font-size:0.95rem; font-weight:bold; transition:all 0.15s ease;" title="Previous 50 projects">
          ‹
        </button>
        <button type="button" class="btn-planning-page-next" ${nextDisabled ? 'disabled' : ''} style="display:inline-flex; align-items:center; justify-content:center; width:26px; height:26px; border-radius:5px; border:1px solid ${nextDisabled ? '#e2e8f0' : '#cbd5e1'}; background:${nextDisabled ? '#f1f5f9' : '#ffffff'}; color:${nextDisabled ? '#94a3b8' : '#1e293b'}; cursor:${nextDisabled ? 'not-allowed' : 'pointer'}; font-size:0.95rem; font-weight:bold; transition:all 0.15s ease;" title="Next 50 projects">
          ›
        </button>
      </div>
    </div>
  `;

  const topEl = document.getElementById('planning-pagination-top');
  const bottomEl = document.getElementById('planning-pagination-bottom');
  const bottomWrap = document.getElementById('planning-pagination-bottom-wrap');
  if (topEl) topEl.innerHTML = paginationHtml;
  if (bottomEl) bottomEl.innerHTML = paginationHtml;
  if (bottomWrap) bottomWrap.style.display = totalItems > 0 ? 'flex' : 'none';

  document.querySelectorAll('.btn-planning-page-prev').forEach(btn => {
    btn.onclick = (e) => {
      e.preventDefault();
      if (planningCurrentPage > 1) {
        planningCurrentPage--;
        renderCurrentPlanningPage();
      }
    };
  });

  document.querySelectorAll('.btn-planning-page-next').forEach(btn => {
    btn.onclick = (e) => {
      e.preventDefault();
      if (planningCurrentPage < totalPages) {
        planningCurrentPage++;
        renderCurrentPlanningPage();
      }
    };
  });
}

function renderCurrentPlanningPage() {
  const listEl = document.getElementById('projects-list');
  if (!listEl) return;
  const totalItems = currentPlanningGroups.length;
  renderPlanningPagination(totalItems);

  if (totalItems === 0) {
    listEl.innerHTML = `
      <div class="no-projects" style="text-align:center; padding:32px; color:var(--text-muted);">
        <div style="font-size:2rem; margin-bottom:10px; opacity:0.4;">🔍</div>
        <p>No projects match your search.</p>
      </div>
    `;
    return;
  }

  const startIndex = (planningCurrentPage - 1) * PLANNING_PAGE_SIZE;
  const endIndex = Math.min(startIndex + PLANNING_PAGE_SIZE, totalItems);
  const pagedGroups = currentPlanningGroups.slice(startIndex, endIndex);

  listEl.innerHTML = pagedGroups.map((g) => renderProjectCardGroup(g, g.serial_no)).join('');
  attachProjectCardEvents();
}

function renderFilteredList(branchProjects, resetPage = true) {
  if (resetPage) planningCurrentPage = 1;
  const listEl = document.getElementById('projects-list');
  if (!listEl) return;

  const searchInput = document.getElementById('project-search-input');
  const query = searchInput ? searchInput.value.trim().toLowerCase() : '';

  // When searching, bypass the month filter so projects from any month appear when searched
  let filtered = filterProjectsByMonthAndYear(
    branchProjects,
    query ? 'all' : currentMonthFilter,
    query ? 'all' : currentYearFilter
  );
  if (currentBifurcation === 'knnd') {
    filtered = filtered.filter(p => (p.customer_type || 'others').toLowerCase() === 'knnd');
  } else if (currentBifurcation === 'others') {
    filtered = filtered.filter(p => (p.customer_type || 'others').toLowerCase() === 'others');
  }

  if (currentStatusFilter === 'accepted') {
    filtered = filtered.filter(p => (p.status || '').toLowerCase() === 'approved');
  } else if (currentStatusFilter === 'rejected') {
    filtered = filtered.filter(p => (p.status || '').toLowerCase() !== 'approved');
  }

  if (currentConversionFilter === 'converted') {
    filtered = filtered.filter(p => getProjectConversionStatus(p) === 'converted');
  } else if (currentConversionFilter === 'not_converted') {
    filtered = filtered.filter(p => getProjectConversionStatus(p) === 'not_converted');
  }

  if (filtered.length === 0) {
    currentPlanningGroups = [];
    renderPlanningPagination(0);
    const statusLabel = currentStatusFilter === 'all' ? '' : ` ${currentStatusFilter.toUpperCase()}`;
    const convLabel = currentConversionFilter === 'all' ? '' : ` (${currentConversionFilter.replace('_', ' ').toUpperCase()})`;
    const notFoundMsg = query
      ? `No projects matching "${escapeHtml(query)}" found.`
      : `No${statusLabel} projects${convLabel} found under "${currentBifurcation.toUpperCase()}" category.`;
    listEl.innerHTML = `
      <div class="no-projects" style="text-align:center; padding:32px; color:var(--text-muted);">
        <div style="font-size:2rem; margin-bottom:10px; opacity:0.4;">${query ? '🔍' : '📋'}</div>
        <p>${notFoundMsg}</p>
      </div>
    `;
    return;
  }

  // Group projects by job_no (Job Number)
  const groups = [];
  const groupsMap = {};
  filtered.forEach(p => {
    if (!groupsMap[p.job_no]) {
      groupsMap[p.job_no] = {
        job_no: p.job_no,
        otf: p.otf || '',
        customer_name: p.customer_name,
        customer_type: p.customer_type,
        created_at: p.created_at,
        branch: p.branch,
        project_name: p.project_name,
        place: p.place,
        status: p.status, // representative status
        uploads: []
      };
      groups.push(groupsMap[p.job_no]);
    }
    groupsMap[p.job_no].uploads.push(p);
  });

  // Assign serial numbers directly according to Job Number (e.g. CD-001 -> Sl.No 1)
  groups.forEach((g) => {
    const parts = (g.job_no || '').split('-');
    const seqNum = parseInt(parts[parts.length - 1], 10);
    g.serial_no = !isNaN(seqNum) ? seqNum : 1;
  });

  // Keep display order newest (highest serial number) first
  groups.sort((a, b) => (b.serial_no || 0) - (a.serial_no || 0));

  // Filter groups by search query
  let displayedGroups = groups;
  if (query) {
    const isPureNumber = /^\d+$/.test(query);
    const numVal = isPureNumber ? parseInt(query, 10) : null;
    displayedGroups = groups.filter(g => {
      if (isPureNumber && (String(g.serial_no) === query || (!isNaN(numVal) && g.serial_no === numVal))) {
        return true;
      }
      if (`s.no ${g.serial_no}`.includes(query) || `s.no. ${g.serial_no}`.includes(query)) {
        return true;
      }
      return (g.job_no || '').toLowerCase().includes(query) ||
        (g.project_name || '').toLowerCase().includes(query) ||
        (g.place || '').toLowerCase().includes(query) ||
        (g.customer_name || '').toLowerCase().includes(query);
    });
  }

  if (displayedGroups.length === 0) {
    currentPlanningGroups = [];
    renderPlanningPagination(0);
    listEl.innerHTML = `
      <div class="no-projects" style="text-align:center; padding:32px; color:var(--text-muted);">
        <div style="font-size:2rem; margin-bottom:10px; opacity:0.4;">🔍</div>
        <p>No projects matching "${escapeHtml(query)}" found.</p>
      </div>
    `;
    return;
  }

  currentPlanningGroups = displayedGroups;
  renderCurrentPlanningPage();
}

// ─── Render Grouped Project Card ────────────────────────────────────────────
function renderProjectCardGroup(group, serialNo) {
  const latestProj = group.uploads[0];
  const isRevisedPending = (group.status === 'pending' && latestProj.is_revised);
  const statusBadge = isRevisedPending
    ? `<span class="badge badge-revised" style="background:#fff7ed; color:#c2410c; border:1.5px solid #fdba74; font-weight:700;">🔄 Revised (Pending Approval)</span>`
    : ({
      pending: `<span class="badge badge-pending">⏳ Pending Review</span>`,
      approved: `<span class="badge badge-approved">✅ Approved</span>`,
      rejected: `<span class="badge badge-rejected">❌ Rejected</span>`,
      revised: `<span class="badge badge-revised">🔄 Revision Requested</span>`,
    }[group.status] || `<span class="badge">${group.status}</span>`);

  const getRomanNumeral = (num) => {
    const roman = { M: 1000, CM: 900, D: 500, CD: 400, C: 100, XC: 90, L: 50, XL: 40, X: 10, IX: 9, V: 5, IV: 4, I: 1 };
    let str = '';
    for (let i in roman) {
      while (num >= roman[i]) {
        str += i;
        num -= roman[i];
      }
    }
    return str;
  };

  // Generate HTML for each upload location under this job number
  const uploadsHtml = group.uploads.map((p, uIdx) => {
    const isAdminHolder = currentUser.role === 'admin' || currentUser.hasAdminPower;
    const showAdminDecisionButtons = isAdminHolder && (p.status === 'pending' || p.status === 'revised');

    const adminDecisionBar = showAdminDecisionButtons ? `
      <div class="admin-review-bar" style="display:flex; align-items:center; gap:10px; padding:12px 18px; background:#f8fafc; border-top:1.5px solid var(--border); flex-wrap:wrap; border-radius: 8px; margin-top: 8px;">
        <span style="font-size:0.85rem; font-weight:700; color:var(--text-second); text-transform:uppercase; letter-spacing:0.04em;">Admin Action:</span>
        <button class="btn btn-success btn-sm" data-id="${p.id}" data-action="quick-approve">
          ✅ Approve
        </button>
        <button class="btn btn-revise btn-sm" data-id="${p.id}" data-job="${p.job_no}" data-action="quick-revise">
          🔄 Revise
        </button>
        <button class="btn btn-danger btn-sm" data-id="${p.id}" data-action="quick-reject">
          ❌ Reject
        </button>
      </div>
    ` : '';

    const reviseBanner = (p.status === 'revised' && p.revise_remark)
      ? `<div class="revise-remark-banner" style="border-radius: 8px; margin-top: 6px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
          <div>
            <div class="revise-remark-banner-icon">🔄</div>
            <div class="revise-remark-banner-text"><strong>Revision note:</strong> ${escapeHtml(p.revise_remark)}</div>
          </div>
          ${(currentUser.role === 'planning' || currentUser.role === 'admin') ? `
            <button class="btn btn-warning btn-sm" data-id="${p.id}" data-action="reupload-revise" style="font-size:0.8rem; font-weight:700; white-space:nowrap; background:#f59e0b; color:#fff; border:none; padding:4px 12px; border-radius:6px; cursor:pointer;">
              ✏️ Re-upload &amp; Revise
            </button>
          ` : ''}
        </div>` : '';

    const drawingPill = p.drawing_name
      ? `<span class="drawing-pill" data-file="${p.drawing_path}" data-name="${escapeHtml(p.drawing_name)}">
          ${getFileIcon(p.drawing_name)} ${escapeHtml(p.drawing_name)}
        </span>` : `<span style="font-size:0.78rem; color:var(--text-muted);">No file attached</span>`;

    let qtyBar = '';
    if (p.status === 'approved') {
      const billingItems = safeParseItems(p.billing_items, p.billing_qty, p.billing_unit, p.billing_rate, 'Billing Item');
      const insulationItems = safeParseItems(p.insulation_items, p.insulation_qty, p.insulation_unit, p.insulation_rate, 'Insulation Item');
      const billingDoneItems = billingItems.length > 0;
      const insulationDoneItems = insulationItems.length > 0;

      // ─── Shared helpers ──────────────────────────────────────────────────
      const buildItemsRows = (items, type) =>
        items.map(it => {
          const matTag = (type === 'billing' && it.material)
            ? `<span style="background:#f1f5f9; color:#475569; font-size:0.75rem; font-weight:600; padding:2px 8px; border-radius:12px; margin-left:6px;">${escapeHtml(it.material)}</span>`
            : '';
          return `<div style="display:flex; justify-content:space-between; align-items:center; padding:8px 0; border-bottom:1px dashed #e2e8f0; font-size:0.9rem;">
            <span style="font-weight:600; color:#334155; display:flex; align-items:center;">${escapeHtml(it.product)} ${matTag}</span>
            <span style="font-weight:700; color:#0f172a; white-space:nowrap;">${it.qty ?? '—'} <span style="font-weight:400; color:#64748b; font-size:0.85rem;">${escapeHtml(it.unit || '')}</span></span>
          </div>`;
        }).join('');

      const filePillsRow = (items) => {
        const pills = items.filter(Boolean);
        if (!pills.length) return '';
        return `<div style="display:flex; flex-wrap:wrap; gap:6px; margin-top:10px;">${pills.join('')}</div>`;
      };

      const areaListPill = p.area_list_name
        ? `<span class="drawing-pill" data-file="${p.area_list_path}" data-name="${escapeHtml(p.area_list_name)}" style="font-size:0.8rem; background:#f8fafc; border:1px solid #cbd5e1; color:#334155; padding:3px 10px; border-radius:4px; cursor:pointer; white-space:nowrap;">📄 Area List</span>` : '';
      const numberingPill = p.numbering_drawing_name
        ? `<span class="drawing-pill" data-file="${p.numbering_drawing_path}" data-name="${escapeHtml(p.numbering_drawing_name)}" style="font-size:0.8rem; background:#f8fafc; border:1px solid #cbd5e1; color:#334155; padding:3px 10px; border-radius:4px; cursor:pointer; white-space:nowrap;">📄 Numbering</span>` : '';

      const billingContent = billingDoneItems
        ? `<div style="border:1px solid #e2e8f0; border-radius:8px; overflow:hidden; background:#fff; display:flex; flex-direction:column; height:100%;">
             <div style="background:#f8fafc; padding:8px 14px; font-size:0.95rem; font-weight:700; color:#334155; border-bottom:1px solid #e2e8f0; display:flex; justify-content:space-between; align-items:center;">
               <span>💼 Billing Quantity</span>
               ${currentUser.role === 'planning' ? `
                 <button class="btn btn-outline btn-sm" data-id="${p.id}" data-job="${p.job_no}" data-action="billing" style="font-size:0.75rem; padding:2px 8px; font-weight:600; cursor:pointer;" title="Edit Billing Quantities">
                   ✏️ Edit
                 </button>
               ` : ''}
             </div>
             <div style="padding:12px 14px; display:flex; flex-direction:column; flex:1;">
               ${buildItemsRows(billingItems, 'billing')}
               <div style="margin-top:auto;">
                 ${filePillsRow([areaListPill, numberingPill])}
               </div>
             </div>
           </div>`
        : (currentUser.role === 'planning'
            ? `<div style="border:1px dashed #cbd5e1; border-radius:8px; padding:20px; display:flex; align-items:center; justify-content:center; background:#f8fafc; height:100%;">
                 <button class="btn btn-outline" data-id="${p.id}" data-job="${p.job_no}" data-action="billing" style="font-size:0.9rem;">💼 Enter Billing Qty</button>
               </div>`
            : `<div style="border:1px dashed #cbd5e1; border-radius:8px; padding:20px; display:flex; align-items:center; justify-content:center; background:#f8fafc; height:100%;">
                 <span style="font-size:0.9rem; color:#64748b;">💼 Billing qty — <em>pending</em></span>
               </div>`
          );

      const insulationContent = insulationDoneItems
        ? `<div style="border:1px solid #e2e8f0; border-radius:8px; overflow:hidden; background:#fff; display:flex; flex-direction:column; height:100%;">
             <div style="background:#f8fafc; padding:8px 14px; font-size:0.95rem; font-weight:700; color:#334155; border-bottom:1px solid #e2e8f0; display:flex; justify-content:space-between; align-items:center;">
               <span>🧱 Insulation Quantity</span>
               ${currentUser.role === 'planning' ? `
                 <button class="btn btn-outline btn-sm" data-id="${p.id}" data-job="${p.job_no}" data-action="insulation" style="font-size:0.75rem; padding:2px 8px; font-weight:600; cursor:pointer;" title="Edit Insulation Quantities">
                   ✏️ Edit
                 </button>
               ` : ''}
             </div>
             <div style="padding:12px 14px; display:flex; flex-direction:column; flex:1;">
               ${buildItemsRows(insulationItems, 'insulation')}
             </div>
           </div>`
        : (currentUser.role === 'planning'
            ? `<div style="border:1px dashed #cbd5e1; border-radius:8px; padding:20px; display:flex; align-items:center; justify-content:center; background:#f8fafc; height:100%;">
                 <button class="btn btn-outline" data-id="${p.id}" data-job="${p.job_no}" data-action="insulation" style="font-size:0.9rem;">🧱 Enter Insulation Qty</button>
               </div>`
            : `<div style="border:1px dashed #cbd5e1; border-radius:8px; padding:20px; display:flex; align-items:center; justify-content:center; background:#f8fafc; height:100%;">
                 <span style="font-size:0.9rem; color:#64748b;">🧱 Insulation qty — <em>pending</em></span>
               </div>`
          );

      qtyBar = `
        <div class="qty-actions-bar" style="padding:16px 20px; background:#f1f5f9; border:1px solid #e2e8f0; border-radius:8px; margin-top:12px;">
          <div style="font-size:0.85rem; font-weight:800; color:#475569; text-transform:uppercase; letter-spacing:0.08em; margin-bottom:12px;">Quantities</div>
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:16px;">
            <div style="display:flex; flex-direction:column; min-width:0;">
              ${billingContent}
            </div>
            <div style="display:flex; flex-direction:column; min-width:0;">
              ${insulationContent}
            </div>
          </div>
        </div>
      `;
    }

    const lockInfo = getLocationLockInfo(p);
    const isLocked = lockInfo.isLocked;

    let lockBadge = '';
    let lockActionBtn = '';

    const isJobRejected = (p.status === 'rejected' || group.status === 'rejected');

    if (!isJobRejected) {
      if (!isLocked) {
        lockBadge = `<span style="font-size:0.75rem; font-weight:600; padding:3px 8px; border-radius:4px; background:#ecfdf5; color:#065f46; border:1px solid #a7f3d0; display:inline-flex; align-items:center; gap:4px;" title="10-hour editable window from creation/unlock">✏️ Editable (${lockInfo.hoursLeft}h ${lockInfo.minsLeft}m left)</span>`;
      } else {
        lockBadge = `<span style="font-size:0.75rem; font-weight:600; padding:3px 8px; border-radius:4px; background:#fef2f2; color:#991b1b; border:1px solid #fecaca; display:inline-flex; align-items:center; gap:4px;">🔒 Locked</span>`;
        
        if (currentUser.role === 'planning') {
          if (p.location_edit_requested) {
            lockActionBtn = `<span style="font-size:0.75rem; padding:3px 10px; color:#15803d; border:1px solid #86efac; border-radius:6px; background:#f0fdf4; white-space:nowrap; font-weight:600;">✅ Request Sent</span>`;
          } else {
            lockActionBtn = `<button class="btn btn-outline btn-sm" data-id="${p.id}" data-action="request-location-edit" style="font-size:0.75rem; padding:3px 10px; color:#b91c1c; border-color:#fca5a5; background:#fff; font-weight:600; cursor:pointer; white-space:nowrap;">🔒 Request for Edit</button>`;
          }
        } else if (currentUser.role === 'admin' || currentUser.role === 'manager' || currentUser.hasAdminPower) {
          if (p.location_edit_requested) {
            lockActionBtn = `<button class="btn btn-outline btn-sm" data-id="${p.id}" data-action="unlock-location" style="font-size:0.75rem; padding:3px 12px; color:#047857; border-color:#6ee7b7; background:#ecfdf5; font-weight:700; cursor:pointer; white-space:nowrap;">🔓 Unlock</button>`;
          }
        }
      }
    }

    const poItems = safeParseItems(p.po_items, p.po_quantity, null, null, 'PO Item');
    const poItemsSummary = poItems.map(it => `<div style="font-size:0.82rem; color:var(--text-primary);"><strong style="font-weight:600;">${escapeHtml(it.product)}:</strong> ${it.qty ?? '—'} ${escapeHtml(it.unit || '')}</div>`).join('');
    const poDisplay = poItems.length > 0
      ? `<div style="display:flex; flex-direction:column; gap:3px;">${poItemsSummary}</div>`
      : `<span style="font-size:0.8rem; color:var(--text-muted);">No PO items entered yet</span>`;

    const showPoUpdateBtn = (p.status === 'approved') && (
      currentUser.role === 'admin' || currentUser.role === 'manager' || currentUser.hasAdminPower ||
      (currentUser.role === 'planning' && !isLocked)
    );
    const poUpdateBtn = showPoUpdateBtn
      ? `<button class="btn btn-outline btn-sm" data-id="${p.id}" data-job="${p.job_no}" data-action="po-update" style="font-size:0.7rem; padding:2px 6px;">📝 Update</button>`
      : '';

    return `
      <div class="floor-card" style="padding: 14px 16px; border: 1.5px solid var(--border); border-radius: 8px; background: #ffffff; margin-bottom: 12px; box-shadow: var(--shadow-sm);">
        <div class="floor-card-header floor-toggle-trigger" data-floor-id="${p.id}" style="display: flex; align-items: center; justify-content: space-between; cursor: pointer; user-select: none; flex-wrap: wrap; gap: 8px;">
          <h4 style="margin: 0; color: var(--accent); font-weight: 700; font-size: 0.92rem; display: flex; align-items: center; gap: 6px;">
            📍 ${getRomanNumeral(uIdx + 1)}. ${escapeHtml(p.location || 'Location')}
          </h4>
          <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
            ${lockBadge}
            ${lockActionBtn}
            ${(() => {
              const isTrueAdmin = currentUser.role === 'admin' && !currentUser.hasAdminPower;
              const delUnlocked = p.delete_unlocked_at && (Date.now() - new Date(p.delete_unlocked_at).getTime()) < LOCK_DURATION_MS;
              if (isTrueAdmin) {
                const reqApproveBtn = p.delete_requested
                  ? `<button type="button" class="btn btn-outline btn-sm" data-id="${p.id}" data-action="approve-floor-delete" style="font-size:0.74rem; padding:3px 10px; color:#047857; border-color:#6ee7b7; background:#ecfdf5; font-weight:700; cursor:pointer; white-space:nowrap;">🔓 Approve Delete</button>`
                  : '';
                return `${reqApproveBtn}<button type="button" class="btn btn-danger btn-sm" data-id="${p.id}" data-location="${escapeHtml(p.location || 'Floor')}" data-action="delete-floor" style="font-size:0.74rem; padding:3px 10px; white-space:nowrap;">🗑️ Delete</button>`;
              }
              if (currentUser.role === 'planning') {
                if (!isLocked || delUnlocked) {
                  return `<button type="button" class="btn btn-danger btn-sm" data-id="${p.id}" data-location="${escapeHtml(p.location || 'Floor')}" data-action="delete-floor" style="font-size:0.74rem; padding:3px 10px; white-space:nowrap;">🗑️ Delete</button>`;
                }
                if (p.delete_requested) {
                  return `<span style="font-size:0.74rem; padding:3px 10px; color:#b45309; border:1px solid #fde68a; border-radius:6px; background:#fffbeb; white-space:nowrap; font-weight:600;">⏳ Delete Requested</span>`;
                }
                return `<button type="button" class="btn btn-outline btn-sm" data-id="${p.id}" data-location="${escapeHtml(p.location || 'Floor')}" data-action="request-floor-delete" style="font-size:0.74rem; padding:3px 10px; color:#b91c1c; border-color:#fca5a5; background:#fff; font-weight:600; cursor:pointer; white-space:nowrap;">🔒 Request Delete</button>`;
              }
              return '';
            })()}
            <span class="floor-toggle-indicator" style="font-size: 0.8rem; color: var(--text-second); transition: transform 0.2s; padding: 2px 4px; display: inline-block;" title="Toggle Floor Details">▼</span>
          </div>
        </div>
        <div class="floor-card-body hidden" id="floor-body-${p.id}" style="margin-top: 14px; border-top: 1px dashed var(--border); padding-top: 14px;">
          <div class="project-detail-grid" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 12px;">
            <div class="project-detail-item">
              <div class="project-detail-label" style="display:flex; justify-content:flex-start; align-items:center; gap:8px;">
                <span>PO Quantity</span>
                ${poUpdateBtn}
              </div>
              <div class="project-detail-value">${poDisplay}</div>
            </div>
            <div class="project-detail-item">
              <div class="project-detail-label">Drawing File</div>
              <div class="project-detail-value">${drawingPill}</div>
            </div>
            <div class="project-detail-item">
              <div class="project-detail-label">Submitted By</div>
              <div class="project-detail-value" style="font-size:0.78rem;">${escapeHtml(p.submitted_by_name || '—')}</div>
            </div>
          </div>
          ${reviseBanner}
          ${qtyBar}
          ${adminDecisionBar}
        </div>
      </div>
    `;
  }).join('');

  const isProjectConverted = group.uploads.some(u => u.conversion_status === 'converted');
  const latestWithPo = group.uploads.find(u => u.conversion_status === 'converted' && u.po_file_path) || group.uploads.find(u => u.conversion_status === 'converted') || group.uploads[0];

  const conversionWidget = isProjectConverted
    ? `<span class="badge project-conv-badge" style="display:inline-flex; align-items:center; gap:6px; background:#ecfdf5; border:1.5px solid #a7f3d0; color:#047857; font-size:0.75rem; font-weight:700; padding:2px 8px; border-radius:6px; user-select:none; cursor:pointer;" onclick="event.stopPropagation(); openProjectConversionModal('${escapeHtml(group.job_no)}');" title="Click to view/change Conversion Status">
         <span>✅ Converted</span>
         ${latestWithPo.po_file_path ? `<span class="drawing-pill" data-file="${latestWithPo.po_file_path}" data-name="${escapeHtml(latestWithPo.po_file_name || 'PO Document')}" style="padding:1px 6px; font-size:0.7rem; background:#dcfce7; border:1px solid #86efac; color:#15803d; border-radius:4px; font-weight:600;" onclick="event.stopPropagation();" title="View Customer PO Document">📄 PO Doc</span>` : ''}
       </span>`
    : `<button type="button" class="btn btn-sm project-conv-btn" onclick="event.stopPropagation(); openProjectConversionModal('${escapeHtml(group.job_no)}');" style="font-size:0.75rem; color:#9a3412; font-weight:700; padding:2px 9px; background:#fffbeb; border:1.5px solid #fde68a; border-radius:6px; cursor:pointer; display:inline-flex; align-items:center; gap:4px; transition:all 0.15s ease;" onmouseenter="this.style.background='#fef3c7'; this.style.borderColor='#f59e0b';" onmouseleave="this.style.background='#fffbeb'; this.style.borderColor='#fde68a';" title="Click to update Project Conversion Status & attach Customer PO">
         ⏳ Not Converted
       </button>`;

  return `
    <div class="project-card" style="margin-bottom: 18px; border-left: 5px solid ${group.status === 'approved' ? '#10b981' : '#f59e0b'}; padding: 0;">
      <!-- Single Line Header -->
      <div class="project-card-header card-toggle-trigger" data-job="${group.job_no}" style="display: flex; align-items: center; justify-content: space-between; padding: 14px 20px; cursor: pointer; user-select: none; background: #f8fafc; border-bottom: 1px solid var(--border);">
        <div style="display: flex; align-items: center; gap: 12px; flex-wrap: wrap; font-size: 0.85rem; color: var(--text-primary);">
          <span style="font-weight: 800; background: #e2e8f0; color: #475569; padding: 2px 8px; border-radius: 4px; font-size: 0.75rem;">S.No ${serialNo}</span>
          <span style="font-family: monospace; font-weight: 700; color: var(--accent); letter-spacing: 0.3px;">#${escapeHtml(group.job_no)}</span>
          ${(group.otf || latestProj.otf) ? `<span style="background:#fff7ed; color:#c2410c; border:1px solid #ffedd5; font-weight:700; padding:2px 8px; border-radius:4px; font-size:0.75rem;">OTF: ${escapeHtml(group.otf || latestProj.otf)}</span>` : ''}
          <span style="font-weight: 700;">🏢 ${escapeHtml(group.customer_name)}</span>
          <span style="color: var(--text-second);">📅 ${new Date(group.created_at).toLocaleDateString('en-IN')}</span>
          <span class="badge" style="background:#e0e7ff; color:#4338ca; text-transform:uppercase; font-size:0.7rem; font-weight:700;">${(group.branch || '').toUpperCase()}</span>
          <span style="font-weight: 600; color: var(--text-second);">📁 ${escapeHtml(group.project_name)}</span>
          <span style="color: var(--text-muted);">📍 ${escapeHtml(group.place)}</span>
          ${conversionWidget}
        </div>
        <div style="display: flex; align-items: center; gap: 10px;">
          ${(() => {
            const isCompleted = group.uploads.length > 0 && group.uploads.every(u => Boolean(u.is_completed || u.completion_status === 'completed'));
            return isCompleted
              ? `<span class="badge" style="background:#dcfce7; color:#15803d; border:1px solid #86efac; font-weight:700; font-size:0.75rem; padding:2px 8px; border-radius:6px; cursor:pointer;" onclick="event.stopPropagation(); toggleProjectCompletion('${latestProj.id}', '${escapeHtml(group.job_no)}', false);" title="Project is COMPLETED (All locations dispatched). Click to mark In-Progress">✅ Completed</span>`
              : `<span class="badge" style="background:#fef3c7; color:#b45309; border:1px solid #fde68a; font-weight:700; font-size:0.75rem; padding:2px 8px; border-radius:6px; cursor:pointer;" onclick="event.stopPropagation(); toggleProjectCompletion('${latestProj.id}', '${escapeHtml(group.job_no)}', true);" title="Project is IN-PROGRESS (Pending parts/locations). Click to mark Completed">⏳ In-Progress</span>`;
          })()}
          ${statusBadge}
          <button class="btn btn-outline btn-sm excel-dl-btn" data-id="${latestProj.id}" style="font-size: 0.75rem; padding: 3px 8px;">📊 Download Excel</button>
          <span class="toggle-icon-indicator" style="font-size: 0.8rem; color: var(--text-second); transition: transform 0.2s;">▼</span>
        </div>
      </div>

      <!-- Collapsible Body -->
      <div class="project-card-body-collapsible hidden" id="body-job-${group.job_no}" style="padding: 16px 20px; background: #ffffff; border-top: 1px solid var(--border);">
        ${uploadsHtml}
      </div>
    </div>
  `;
}

// ─── File Viewer Modal Helper ───────────────────────────────────────────────
function triggerDownload(url, filename) {
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
function openFileViewerModal(rawFilePath, displayName) {
  if (!rawFilePath) {
    showToast('File path missing', 'error');
    return;
  }
  const cleanFilename = String(rawFilePath || '').split('/').pop().split('\\').pop();
  if (!cleanFilename) {
    showToast('Invalid file name', 'error');
    return;
  }
  const safeDisplayName = displayName || cleanFilename;

  showToast('Loading file...', 'info');

  apiFetch(`/planning/drawing/${encodeURIComponent(cleanFilename)}`).then(r => {
    if (!r || !r.ok) {
      showToast('File not found or access denied', 'error');
      return null;
    }
    return r.blob();
  }).then(async (blob) => {
    if (!blob) return;
    const blobUrl = URL.createObjectURL(blob);
    const lowerName = safeDisplayName.toLowerCase();

    const modal = document.getElementById('file-viewer-modal');
    if (!modal) {
      triggerDownload(blobUrl, safeDisplayName);
      return;
    }

    const title = document.getElementById('file-viewer-title');
    const body = document.getElementById('file-viewer-body');
    const info = document.getElementById('file-viewer-info');
    const dlBtn = document.getElementById('file-viewer-download-btn');

    const fileExt = safeDisplayName.includes('.') ? safeDisplayName.split('.').pop().toUpperCase() : 'FILE';
    const formatBadge = `<span style="background:#e0f2fe; color:#0369a1; font-size:0.75rem; font-weight:700; padding:2px 8px; border-radius:4px; border:1px solid #bae6fd; margin-left:8px; text-transform:uppercase;">${escapeHtml(fileExt)}</span>`;

    if (title) title.innerHTML = `📄 ${escapeHtml(safeDisplayName)} ${formatBadge}`;
    if (info) info.textContent = `Size: ${Math.round(blob.size / 1024)} KB | Format: ${fileExt}`;

    if (body) body.innerHTML = '';

    if (lowerName.endsWith('.png') || lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg') || lowerName.endsWith('.webp') || lowerName.endsWith('.gif') || lowerName.endsWith('.svg')) {
      body.innerHTML = `
        <div style="width:100%; height:100%; display:flex; justify-content:center; align-items:center; background:#0f172a; padding:16px; border-radius:8px; overflow:hidden;">
          <img src="${blobUrl}" alt="${escapeHtml(safeDisplayName)}" style="max-width:100%; max-height:65vh; object-fit:contain; border-radius:6px; box-shadow:0 10px 25px rgba(0,0,0,0.5);">
        </div>
      `;
    } else if (lowerName.endsWith('.pdf')) {
      body.innerHTML = `<iframe src="${blobUrl}" style="width:100%; height:65vh; border:none; border-radius:8px; background:#fff;"></iframe>`;
    } else if (lowerName.endsWith('.xlsx') || lowerName.endsWith('.xls') || lowerName.endsWith('.csv')) {
      let renderedTable = false;
      if (window.XLSX) {
        try {
          const buffer = await blob.arrayBuffer();
          const workbook = XLSX.read(buffer, { type: 'array' });
          if (workbook && workbook.SheetNames && workbook.SheetNames.length > 0) {
            const sheets = workbook.SheetNames;
            let currentSheetName = sheets[0];
            let currentZoom = 1.0;

            // Show duct search ONLY for Area Sheet files, not for Numbering Drawings / OTF / PO files
            const showDuctSearch = lowerName.includes('area');

            const renderExactDocumentView = (activeSheetName) => {
              const worksheet = workbook.Sheets[activeSheetName];
              let htmlContent = XLSX.utils.sheet_to_html(worksheet, { editable: false });
              htmlContent = htmlContent.replace('<table>', '<table id="xlsx-main-table" class="exact-excel-rendered-table">');

              return `
                <div style="width:100%; height:100%; display:flex; flex-direction:column; gap:8px;">
                  <!-- Toolbar row -->
                  <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; padding:8px 12px; background:#ffffff; border:1px solid #cbd5e1; border-radius:8px; flex-shrink:0;">
                    <!-- Sheet tabs -->
                    <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
                      <span style="font-size:0.78rem; font-weight:700; color:#475569; margin-right:4px;">Sheets (${sheets.length}):</span>
                      ${sheets.map((sName, sIdx) => `
                        <button type="button" class="sheet-tab-btn ${sName === activeSheetName ? 'active' : ''}" data-sheet-index="${sIdx}"
                          style="font-size:0.8rem; font-weight:700; padding:4px 12px; border-radius:6px; border:1px solid ${sName === activeSheetName ? '#2563eb' : '#cbd5e1'}; background:${sName === activeSheetName ? '#eff6ff' : '#ffffff'}; color:${sName === activeSheetName ? '#1d4ed8' : '#475569'}; cursor:pointer; transition:all 0.15s;">
                          📊 ${escapeHtml(sName)}
                        </button>
                      `).join('')}
                    </div>
                    <!-- Controls: Fit Width + Duct Search + Zoom -->
                    <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                      <button type="button" class="btn btn-outline btn-sm zoom-action-btn" data-zoom="fit" style="font-size:0.78rem; padding:3px 10px; font-weight:700; background:#f0fdf4; color:#15803d; border-color:#86efac;">🔍 Fit Width</button>
                      ${showDuctSearch ? `
                      <!-- Duct Number Search -->
                      <div id="duct-search-wrapper" style="display:flex; align-items:center; background:#ffffff; border:2px solid #cbd5e1; border-radius:7px; overflow:hidden; height:30px; transition:border-color 0.15s, box-shadow 0.15s;">
                        <span style="padding:0 8px; font-size:0.78rem; color:#475569; font-weight:700; white-space:nowrap; border-right:2px solid #e2e8f0; height:100%; display:flex; align-items:center; background:#f8fafc; user-select:none;">🔢 Duct No.</span>
                        <input type="text" id="duct-search-input" placeholder="e.g. P-12" autocomplete="off"
                          style="border:none; outline:none; background:transparent; padding:0 8px; font-size:0.85rem; font-weight:600; color:#1e293b; width:90px; height:100%; letter-spacing:0.02em;">
                        <button type="button" id="duct-search-clear" title="Clear search (Esc)"
                          style="border:none; background:transparent; cursor:pointer; padding:0 10px; color:#94a3b8; font-size:1rem; height:100%; font-weight:700; transition:color 0.15s, background 0.15s; display:flex; align-items:center;">✕</button>
                      </div>
                      <span id="duct-match-count" style="font-size:0.78rem; font-weight:700; display:none; padding:3px 10px; border-radius:5px; border:1px solid #86efac; align-items:center; gap:4px;"></span>
                      ` : ''}
                      <!-- Zoom -->
                      <button type="button" class="btn btn-outline btn-sm zoom-action-btn" data-zoom="out" style="font-size:0.78rem; padding:3px 8px; font-weight:700;">➖ Zoom Out</button>
                      <span id="zoom-level-indicator" style="font-size:0.78rem; font-weight:700; color:#334155; min-width:45px; text-align:center;">100%</span>
                      <button type="button" class="btn btn-outline btn-sm zoom-action-btn" data-zoom="in" style="font-size:0.78rem; padding:3px 8px; font-weight:700;">➕ Zoom In</button>
                      <button type="button" class="btn btn-outline btn-sm zoom-action-btn" data-zoom="reset" style="font-size:0.78rem; padding:3px 8px; color:#64748b;">Reset</button>
                    </div>
                  </div>
                  <!-- Document content -->
                  <div id="xlsx-exact-container" style="flex:1; width:100%; height:62vh; overflow:auto; background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px; padding:16px; display:flex; justify-content:center; align-items:flex-start;">
                    <div id="xlsx-zoom-target" style="transform-origin: top center; transition: transform 0.15s ease-out; background:#ffffff; border:1px solid #cbd5e1; border-radius:6px; box-shadow:0 4px 16px rgba(0,0,0,0.06); padding:16px; width:fit-content; min-width:80%;">
                      <style>
                        .exact-excel-rendered-table { border-collapse: collapse !important; width: 100% !important; font-family: Calibri, Arial, sans-serif !important; font-size: 13px !important; color: #1e293b !important; }
                        .exact-excel-rendered-table td, .exact-excel-rendered-table th { border: 1px solid #cbd5e1 !important; padding: 6px 10px !important; min-width: 60px !important; text-align: left !important; vertical-align: middle !important; background: #ffffff !important; }
                        .exact-excel-rendered-table tr:first-child td, .exact-excel-rendered-table tr:first-child th { background: #f1f5f9 !important; font-weight: bold !important; color: #0f172a !important; }
                        .duct-row-hidden { display: none !important; }
                      </style>
                      ${htmlContent}
                    </div>
                  </div>
                </div>
              `;
            };

            body.innerHTML = renderExactDocumentView(currentSheetName);
            renderedTable = true;

            const applyZoom = (newZoom) => {
              currentZoom = Math.min(2.5, Math.max(0.3, newZoom));
              const target = body.querySelector('#xlsx-zoom-target');
              const indicator = body.querySelector('#zoom-level-indicator');
              if (target) target.style.transform = `scale(${currentZoom})`;
              if (indicator) indicator.textContent = `${Math.round(currentZoom * 100)}%`;
            };

            // ── Duct number search logic ──────────────────────────────────
            const runDuctSearch = (query) => {
              const table = body.querySelector('#xlsx-main-table');
              const matchCount = body.querySelector('#duct-match-count');
              const clearBtn = body.querySelector('#duct-search-clear');
              if (!table) return;

              const trimmed = (query || '').trim();

              // ── UI feedback ──────────────────────────────────────────────
              if (clearBtn) {
                clearBtn.style.color = trimmed ? '#ef4444' : '#94a3b8';
              }
              const wrapper = body.querySelector('#duct-search-wrapper');
              if (wrapper) {
                wrapper.style.borderColor = trimmed ? '#2563eb' : '#cbd5e1';
                wrapper.style.boxShadow = trimmed ? '0 0 0 3px rgba(37,99,235,0.15)' : 'none';
              }

              const allRows = Array.from(table.querySelectorAll('tr'));

              // ── Find Duct No. column (scan first 10 rows) ───────────────
              let ductColIdx = -1;
              let headerRowIdx = -1;

              for (let ri = 0; ri < Math.min(10, allRows.length); ri++) {
                const cells = Array.from(allRows[ri].querySelectorAll('td, th'));
                const idx2 = cells.findIndex(c => {
                  const t = c.textContent.trim().toUpperCase().replace(/\s+/g, ' ');
                  return t === 'DUCT NO.' || t === 'DUCT NO' || t === 'DUCT NO:' ||
                         t === 'DUCT NUMBER' || (t.startsWith('DUCT') && t.includes('NO'));
                });
                if (idx2 >= 0) { ductColIdx = idx2; headerRowIdx = ri; break; }
              }

              // ── Filter rows ──────────────────────────────────────────────
              let count = 0;
              allRows.forEach((row, ri) => {
                // Always remove previous state first
                row.classList.remove('duct-row-hidden', 'duct-row-highlight');

                // Keep ALL rows visible when query is empty
                if (!trimmed) return;

                // Skip header rows (row 0 always; also the detected header row)
                if (ri === 0) return;
                if (headerRowIdx > 0 && ri <= headerRowIdx) return;

                // Get the duct cell text
                const cells = Array.from(row.querySelectorAll('td, th'));
                let cellText = '';

                if (ductColIdx >= 0 && cells[ductColIdx]) {
                  cellText = cells[ductColIdx].textContent.trim();
                } else {
                  // Fallback: scan every cell looking for a duct-like value (e.g. P-1, P-12, 113)
                  for (const c of cells) {
                    const t = c.textContent.trim();
                    if (/^[A-Za-z]{0,3}-?\d+$/.test(t) && t.length <= 10) {
                      cellText = t;
                      break;
                    }
                  }
                }

                if (!cellText) {
                  row.classList.add('duct-row-hidden');
                  return;
                }

                // ── Matching ─────────────────────────────────────────────
                const upper = cellText.toUpperCase();
                const queryUp = trimmed.toUpperCase();

                const numSuffix = cellText.replace(/^[A-Za-z]+-?/, '');

                const isMatch =
                  upper === queryUp ||                        // exact full match
                  numSuffix === trimmed ||                    // pure number matches suffix
                  upper.startsWith(queryUp);                  // prefix match

                if (isMatch) {
                  row.classList.add('duct-row-highlight');
                  count++;
                } else {
                  row.classList.add('duct-row-hidden');
                }
              });

              // ── Badge ────────────────────────────────────────────────────
              if (trimmed && matchCount) {
                if (count > 0) {
                  matchCount.textContent = `✓ ${count} match${count > 1 ? 'es' : ''}`;
                  matchCount.style.cssText = 'display:inline-flex; align-items:center; font-size:0.78rem; font-weight:700; padding:3px 10px; border-radius:5px; color:#15803d; background:#f0fdf4; border:1px solid #86efac;';
                  const first = table.querySelector('.duct-row-highlight');
                  if (first) setTimeout(() => first.scrollIntoView({ behavior: 'smooth', block: 'center' }), 60);
                } else {
                  matchCount.textContent = '0 matches';
                  matchCount.style.cssText = 'display:inline-flex; align-items:center; font-size:0.78rem; font-weight:700; padding:3px 10px; border-radius:5px; color:#64748b; background:#f1f5f9; border:1px solid #cbd5e1;';
                }
              } else if (matchCount) {
                matchCount.style.display = 'none';
              }
            };

            const wireSearchAndFullscreen = () => {
              const inp = body.querySelector('#duct-search-input');
              if (inp) {
                inp.oninput = () => runDuctSearch(inp.value);
                inp.onkeydown = (e) => { if (e.key === 'Escape') { inp.value = ''; runDuctSearch(''); } };
              }
            };
            wireSearchAndFullscreen();

            // ── Event delegation ──────────────────────────────────────────
            body.onclick = (e) => {
              const tabBtn = e.target.closest('.sheet-tab-btn');
              if (tabBtn) {
                const sIdxStr = tabBtn.dataset.sheetIndex;
                if (sIdxStr !== undefined && sIdxStr !== null) {
                  const sIdx = parseInt(sIdxStr, 10);
                  const targetSheet = sheets[sIdx];
                  if (targetSheet && targetSheet !== currentSheetName) {
                    currentSheetName = targetSheet;
                    body.innerHTML = renderExactDocumentView(currentSheetName);
                    applyZoom(currentZoom);
                    wireSearchAndFullscreen();
                  }
                }
                return;
              }
              const zoomBtn = e.target.closest('.zoom-action-btn');
              if (zoomBtn) {
                const action = zoomBtn.dataset.zoom;
                if (action === 'in') applyZoom(currentZoom + 0.15);
                else if (action === 'out') applyZoom(currentZoom - 0.15);
                else if (action === 'reset') applyZoom(1.0);
                else if (action === 'fit') {
                  const cont = body.querySelector('#xlsx-exact-container');
                  const tgt = body.querySelector('#xlsx-zoom-target');
                  if (cont && tgt) {
                    const cW = cont.clientWidth - 40;
                    const tW = tgt.scrollWidth || tgt.clientWidth;
                    if (tW > 0) applyZoom(Math.min(1.2, Math.max(0.35, cW / tW)));
                  }
                }
                return;
              }
              // Inline fullscreen button
              if (e.target.id === 'inline-fullscreen-btn' || e.target.closest('#inline-fullscreen-btn')) {
                toggleFullscreen();
                return;
              }
              // Clear search button
              if (e.target.id === 'duct-search-clear' || e.target.closest('#duct-search-clear')) {
                const inp = body.querySelector('#duct-search-input');
                if (inp) { inp.value = ''; inp.focus(); runDuctSearch(''); }
                return;
              }
            };
          }
        } catch(err) {
          console.warn('XLSX rendering fallback:', err);
        }
      }

      if (!renderedTable) {
        body.innerHTML = `
          <div style="text-align:center; padding:36px 24px; background:#ffffff; border:1px dashed #bfdbfe; border-radius:12px; width:100%; max-width:480px;">
            <div style="font-size:3.5rem; margin-bottom:12px; line-height:1;">📊</div>
            <h4 style="font-size:1.1rem; margin:0 0 6px 0; color:#0f172a; font-weight:700;">${escapeHtml(safeDisplayName)}</h4>
            <p style="font-size:0.88rem; color:#64748b; margin:0 0 18px 0;">Excel Spreadsheet Document</p>
            <button class="btn btn-primary direct-modal-dl-btn" style="padding:9px 22px; font-size:0.92rem; font-weight:600; display:inline-flex; align-items:center; gap:6px;">
              <span>⬇ Download &amp; View Excel</span>
            </button>
          </div>
        `;
        const directBtn = body.querySelector('.direct-modal-dl-btn');
        if (directBtn) {
          directBtn.onclick = () => triggerDownload(blobUrl, safeDisplayName);
        }
      }
    } else {
      body.innerHTML = `
        <div style="text-align:center; padding:36px 24px; background:#ffffff; border:1px dashed #cbd5e1; border-radius:12px; width:100%; max-width:480px;">
          <div style="font-size:3.5rem; margin-bottom:12px; line-height:1;">📦</div>
          <h4 style="font-size:1.1rem; margin:0 0 6px 0; color:#0f172a; font-weight:700;">${escapeHtml(safeDisplayName)}</h4>
          <p style="font-size:0.88rem; color:#64748b; margin:0 0 18px 0;">Binary File Document</p>
          <button class="btn btn-primary direct-modal-dl-btn" style="padding:9px 22px; font-size:0.92rem; font-weight:600; display:inline-flex; align-items:center; gap:6px;">
            <span>⬇ Download File</span>
          </button>
        </div>
      `;
      const directBtn = body.querySelector('.direct-modal-dl-btn');
      if (directBtn) {
        directBtn.onclick = () => triggerDownload(blobUrl, safeDisplayName);
      }
    }

    if (dlBtn) {
      dlBtn.onclick = () => triggerDownload(blobUrl, safeDisplayName);
    }

    // Wire the header fullscreen button — works for ALL file types (images, PDF, xlsx)
    const fsBtn = document.getElementById('file-viewer-fullscreen-btn');
    if (fsBtn) {
      fsBtn.onclick = () => {
        const container = document.getElementById('file-viewer-modal-container');
        if (!container) return;
        const isFs = container.classList.toggle('fullscreen-modal');
        container.style.cssText = isFs
          ? 'width:100vw; height:100vh; max-width:100vw; max-height:100vh; border-radius:0; display:flex; flex-direction:column; padding:0; overflow:hidden; transition:all 0.2s;'
          : 'width:95vw; height:92vh; max-width:1320px; max-height:92vh; border-radius:12px; display:flex; flex-direction:column; padding:0; overflow:hidden; transition:all 0.2s;';
        fsBtn.textContent = isFs ? '🗗 Exit Fullscreen' : '⛶ Fullscreen';
      };
    }

    modal.classList.remove('hidden');
  }).catch(err => {
    console.error('File viewer error:', err);
    showToast('Error opening file preview', 'error');
  });
}

// Global click event delegation for drawing pills
document.addEventListener('click', (e) => {
  const pill = e.target.closest('.drawing-pill');
  if (pill) {
    e.stopPropagation();
    const rawFile = pill.dataset.file;
    const name = pill.dataset.name || rawFile;
    if (rawFile) openFileViewerModal(rawFile, name);
  }
});

// ─── Attach Project Card Events ─────────────────────────────────────────────
function attachProjectCardEvents() {
  // Toggle collapse logic for projects
  document.querySelectorAll('.card-toggle-trigger').forEach(trigger => {
    trigger.addEventListener('click', (e) => {
      // Prevent toggle if Excel button clicked
      if (e.target.closest('.excel-dl-btn')) return;

      const jobNo = trigger.dataset.job;
      const body = document.getElementById(`body-job-${jobNo}`);
      const indicator = trigger.querySelector('.toggle-icon-indicator');
      if (body) {
        const isHidden = body.classList.contains('hidden');
        if (isHidden) {
          body.classList.remove('hidden');
          if (indicator) indicator.style.transform = 'rotate(180deg)';
        } else {
          body.classList.add('hidden');
          if (indicator) indicator.style.transform = 'rotate(0deg)';
        }
      }
    });
  });

  // Toggle collapse logic for floors within projects
  document.querySelectorAll('.floor-toggle-trigger').forEach(trigger => {
    trigger.addEventListener('click', (e) => {
      // Prevent toggle if clicking on buttons, badges, or pills
      if (e.target.closest('button, .btn, .drawing-pill')) return;

      const floorId = trigger.dataset.floorId;
      const body = document.getElementById(`floor-body-${floorId}`);
      const indicator = trigger.querySelector('.floor-toggle-indicator');
      if (body) {
        const isHidden = body.classList.contains('hidden');
        if (isHidden) {
          body.classList.remove('hidden');
          if (indicator) indicator.style.transform = 'rotate(180deg)';
        } else {
          body.classList.add('hidden');
          if (indicator) indicator.style.transform = 'rotate(0deg)';
        }
      }
    });
  });

  // Excel download button
  document.querySelectorAll('.excel-dl-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = btn.dataset.id;
      const p = allProjects.find(x => String(x.id) === String(id));
      if (p) downloadProjectExcel(p);
    });
  });

  // Drawing pill → view/download
  document.querySelectorAll('.drawing-pill').forEach(pill => {
    pill.addEventListener('click', (e) => {
      e.stopPropagation();
      openFileViewerModal(pill.dataset.file, pill.dataset.name);
    });
  });

  // Billing quantity button
  document.querySelectorAll('[data-action="billing"]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const el = e.currentTarget;
      const pid = el.getAttribute('data-id');
      const p = allProjects.find(x => String(x.id) === String(pid));
      if (p) openBillingModalForProject(p);
    });
  });

  // Add Billing item button
  const addBillingBtn = document.getElementById('add-billing-item-btn');
  if (addBillingBtn) {
    addBillingBtn.replaceWith(addBillingBtn.cloneNode(true));
    document.getElementById('add-billing-item-btn').addEventListener('click', () => addProductItemRow('billing-items-container'));
  }

  // Insulation quantity button
  document.querySelectorAll('[data-action="insulation"]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const el = e.currentTarget;
      currentProjectId = el.getAttribute('data-id');
      const p = allProjects.find(x => String(x.id) === String(currentProjectId));
      if (currentUser.role === 'planning' && p) {
        const lockInfo = getLocationLockInfo(p);
        if (lockInfo.isLocked) {
          showToast('🔒 Location is locked (10-hour edit window expired). Please request unlock.', 'error');
          return;
        }
      }
      document.getElementById('insulation-job-no').textContent = '#' + el.getAttribute('data-job');
      const existing = safeParseItems(p && p.insulation_items, p && p.insulation_qty, p && p.insulation_unit, p && p.insulation_rate, 'Insulation Item');
      populateProductItems('insulation-items-container', existing);
      if (existing.length === 0) addProductItemRow('insulation-items-container');
      document.getElementById('insulation-modal').classList.remove('hidden');
    });
  });

  // Add Insulation item button
  const addInsulationBtn = document.getElementById('add-insulation-item-btn');
  if (addInsulationBtn) {
    addInsulationBtn.replaceWith(addInsulationBtn.cloneNode(true));
    document.getElementById('add-insulation-item-btn').addEventListener('click', () => addProductItemRow('insulation-items-container'));
  }

  // PO Update button
  document.querySelectorAll('[data-action="po-update"]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const el = e.currentTarget;
      currentProjectId = el.getAttribute('data-id');
      const p = allProjects.find(x => String(x.id) === String(currentProjectId));
      if (currentUser.role === 'planning' && p) {
        const lockInfo = getLocationLockInfo(p);
        if (lockInfo.isLocked) {
          showToast('🔒 Location is locked (10-hour edit window expired). Please request unlock.', 'error');
          return;
        }
      }
      document.getElementById('po-update-job-no').textContent = '#' + el.getAttribute('data-job');
      const existing = safeParseItems(p && p.po_items, p && p.po_quantity, null, null, 'PO Item');
      populateProductItems('po-update-items-container', existing);
      if (existing.length === 0) addProductItemRow('po-update-items-container');
      document.getElementById('po-update-modal').classList.remove('hidden');
    });
  });

  // Add PO Update item button
  const addPoUpdateBtn = document.getElementById('add-po-update-item-btn');
  if (addPoUpdateBtn) {
    addPoUpdateBtn.replaceWith(addPoUpdateBtn.cloneNode(true));
    document.getElementById('add-po-update-item-btn').addEventListener('click', () => addProductItemRow('po-update-items-container'));
  }

  // Admin Quick Approve
  document.querySelectorAll('[data-action="quick-approve"]').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      const id = e.currentTarget.getAttribute('data-id');
      const res = await apiFetch(`/planning/projects/${id}/review`, {
        method: 'PATCH',
        body: JSON.stringify({ action: 'approved' }),
      });
      if (res && res.ok) {
        showToast('Project approved ✅', 'success');
        await loadProjects();
      }
    });
  });

  // Admin Quick Revise
  document.querySelectorAll('[data-action="quick-revise"]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      currentProjectId = e.currentTarget.getAttribute('data-id');
      document.getElementById('review-job-no').textContent = '#' + e.currentTarget.getAttribute('data-job');
      document.getElementById('review-remark').value = '';
      document.getElementById('review-modal').classList.remove('hidden');
    });
  });

  // Admin Quick Reject
  document.querySelectorAll('[data-action="quick-reject"]').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      if (!confirm('Reject this project drawing?')) return;
      const id = e.currentTarget.getAttribute('data-id');
      const res = await apiFetch(`/planning/projects/${id}/review`, {
        method: 'PATCH',
        body: JSON.stringify({ action: 'rejected' }),
      });
      if (res && res.ok) {
        showToast('Project rejected ❌', 'error');
        await loadProjects();
      }
    });
  });

  // Request location edit — visual feedback after click
  document.querySelectorAll('[data-action="request-location-edit"]').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      const el = e.currentTarget;
      // Prevent double-click
      if (el.disabled) return;
      const id = el.getAttribute('data-id');
      const res = await apiFetch(`/planning/projects/${id}/request-location-edit`, {
        method: 'POST',
      });
      if (res && res.ok) {
        // Visual confirmation — button turns green and shows "Request Sent"
        el.disabled = true;
        el.textContent = '✅ Request Sent';
        el.style.cssText = 'font-size:0.75rem; padding:3px 10px; color:#15803d; border:1px solid #86efac; border-radius:6px; background:#f0fdf4; white-space:nowrap; font-weight:600; cursor:default;';
        showToast('Location edit request sent to Admin, Manager & Accounts ✉️', 'info');
      }
    });
  });

  // Admin/Manager/Accounts Unlock Location button
  document.querySelectorAll('[data-action="unlock-location"]').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      const id = e.currentTarget.getAttribute('data-id');
      if (!confirm('Unlock this location for a 10-hour editing window?')) return;
      const res = await apiFetch(`/planning/projects/${id}/unlock-location`, {
        method: 'POST',
      });
      if (res && res.ok) {
        showToast('🔓 Location unlocked for 10 hours', 'success');
        await loadProjects();
      }
    });
  });

  // Delete floor/project (within 10h or Admin/approved)
  document.querySelectorAll('[data-action="delete-floor"]').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const id = e.currentTarget.getAttribute('data-id');
      const loc = e.currentTarget.getAttribute('data-location') || 'this floor';
      if (!confirm(`Delete "${loc}"? This action cannot be undone.`)) return;
      const res = await apiFetch(`/planning/projects/${id}`, { method: 'DELETE' });
      const data = res ? await res.json().catch(() => ({})) : {};
      if (res && res.ok) {
        showToast(data.message || 'Deleted successfully', 'success');
        await loadProjects();
      } else {
        showToast(data.error || 'Failed to delete', 'error');
      }
    });
  });

  // Planning requests Admin approval to delete a locked floor/project
  document.querySelectorAll('[data-action="request-floor-delete"]').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const el = e.currentTarget;
      if (el.disabled) return;
      const id = el.getAttribute('data-id');
      const res = await apiFetch(`/planning/projects/${id}/request-delete`, { method: 'POST' });
      if (res && res.ok) {
        el.disabled = true;
        el.textContent = '⏳ Delete Requested';
        el.style.cssText = 'font-size:0.74rem; padding:3px 10px; color:#b45309; border:1px solid #fde68a; border-radius:6px; background:#fffbeb; white-space:nowrap; font-weight:600; cursor:default;';
        showToast('Delete request sent to Admin ✉️', 'info');
      } else {
        const data = res ? await res.json().catch(() => ({})) : {};
        showToast(data.error || 'Failed to send delete request', 'error');
      }
    });
  });

  // Admin approves delete request (unlocks delete for 10h)
  document.querySelectorAll('[data-action="approve-floor-delete"]').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const id = e.currentTarget.getAttribute('data-id');
      if (!confirm('Approve delete permission for this floor (10-hour window)?')) return;
      const res = await apiFetch(`/planning/projects/${id}/approve-delete`, { method: 'POST' });
      if (res && res.ok) {
        showToast('🔓 Delete approved for 10 hours', 'success');
        await loadProjects();
      } else {
        const data = res ? await res.json().catch(() => ({})) : {};
        showToast(data.error || 'Failed to approve delete', 'error');
      }
    });
  });

  // Re-upload & Revise button
  document.querySelectorAll('[data-action="reupload-revise"]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const id = e.currentTarget.getAttribute('data-id');
      revisingProject = allProjects.find(x => String(x.id) === String(id));
      if (!revisingProject) return;

      // Start from drawing file upload: open native file picker!
      const fileInput = document.getElementById('file-input');
      if (fileInput) {
        fileInput.value = '';
        fileInput.click();
      }
    });
  });

  // View detail button
  document.querySelectorAll('[data-action="view-detail"]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const target = e.currentTarget;
      const id = target.getAttribute('data-id');
      const p = allProjects.find(x => String(x.id) === String(id));
      if (p) {
        openDetailModal(p);
      }
    });
  });
}

// ─── Update PO Modal ──────────────────────────────────────────────────────────
function setupPoUpdateModal() {
  const saveBtn = document.getElementById('po-update-save-btn');
  if (!saveBtn) return;
  saveBtn.addEventListener('click', async () => {
    const errEl = document.getElementById('po-update-error');
    const errMsg = document.getElementById('po-update-error-msg');

    const items = collectProductItems('po-update-items-container');
    if (items.length === 0) {
      errMsg.textContent = 'Please select/enter at least one product name.';
      errEl.classList.remove('hidden');
      return;
    }
    errEl.classList.add('hidden');

    try {
      const res = await apiFetch(`/planning/projects/${currentProjectId}/po`, {
        method: 'PATCH',
        body: JSON.stringify({ po_items: items }),
      });
      const data = res ? await res.json() : null;

      if (res && res.ok) {
        showToast('PO Details updated successfully ✅', 'success');
        document.getElementById('po-update-modal').classList.add('hidden');
        await loadProjects();
      } else {
        errMsg.textContent = (data && data.error) || 'Failed to update PO details.';
        errEl.classList.remove('hidden');
      }
    } catch (err) {
      errMsg.textContent = err.message || 'Error updating PO details.';
      errEl.classList.remove('hidden');
    }
  });
}

function openBillingModalForProject(p) {
  if (!p) return;
  currentProjectId = p.id;
  if (currentUser && currentUser.role === 'planning') {
    const lockInfo = getLocationLockInfo(p);
    if (lockInfo.isLocked) {
      showToast('🔒 Location is locked (10-hour edit window expired). Please request unlock.', 'error');
      return;
    }
  }
  const jobEl = document.getElementById('billing-job-no');
  if (jobEl) jobEl.textContent = '#' + (p.job_no || '');

  const existing = safeParseItems(p.billing_items, p.billing_qty, p.billing_unit, p.billing_rate, 'Billing Item');
  populateProductItems('billing-items-container', existing);
  if (existing.length === 0) addProductItemRow('billing-items-container');

  // Clear file inputs names
  const areaNameEl = document.getElementById('area-list-name');
  const numNameEl = document.getElementById('numbering-drawing-name');
  if (areaNameEl) areaNameEl.textContent = p.area_list_name ? p.area_list_name : 'No file chosen';
  if (numNameEl) numNameEl.textContent = p.numbering_drawing_name ? p.numbering_drawing_name : 'No file chosen';

  const modal = document.getElementById('billing-modal');
  if (modal) modal.classList.remove('hidden');
}

// ─── Billing Modal ────────────────────────────────────────────────────────────
function setupBillingModal() {
  const saveBtn = document.getElementById('billing-save-btn');
  if (!saveBtn) return;
  saveBtn.addEventListener('click', async () => {
    const errEl = document.getElementById('billing-error');
    const errMsg = document.getElementById('billing-error-msg');

    const items = collectProductItems('billing-items-container');
    if (items.length === 0) {
      errMsg.textContent = 'Please select/enter at least one product name.';
      errEl.classList.remove('hidden');
      return;
    }

    const areaListInput = document.getElementById('billing-area-list');
    const numberingInput = document.getElementById('billing-numbering-drawing');

    const project = allProjects.find(x => String(x.id) === String(currentProjectId));
    const hasExistingFiles = project && project.area_list_path && project.numbering_drawing_path;

    const areaFile = areaListInput && areaListInput.files ? areaListInput.files[0] : null;
    const numberingFile = numberingInput && numberingInput.files ? numberingInput.files[0] : null;

    if (!hasExistingFiles) {
      if (!areaFile) {
        errMsg.textContent = 'Area List xlsx file is mandatory.';
        errEl.classList.remove('hidden');
        return;
      }
      if (!numberingFile) {
        errMsg.textContent = 'Numbering Drawing xlsx file is mandatory.';
        errEl.classList.remove('hidden');
        return;
      }
    }

    errEl.classList.add('hidden');

    try {
      const formData = new FormData();
      formData.append('billing_items', JSON.stringify(items));
      if (areaFile) formData.append('area_list', areaFile);
      if (numberingFile) formData.append('numbering_drawing', numberingFile);

      const token = getToken();
      const res = await fetch(`/api/planning/projects/${currentProjectId}/quantities`, {
        method: 'PATCH',
        headers: { 'Authorization': `Bearer ${token}` },
        body: formData,
      });
      const data = res ? await res.json() : null;

      if (res && res.ok) {
        showToast('Billing details saved successfully ✅', 'success');
        document.getElementById('billing-modal').classList.add('hidden');
        // Clear file inputs
        if (areaListInput) areaListInput.value = '';
        if (numberingInput) numberingInput.value = '';
        const aName = document.getElementById('area-list-name');
        const nName = document.getElementById('numbering-drawing-name');
        if (aName) aName.textContent = 'No file chosen';
        if (nName) nName.textContent = 'No file chosen';
        await loadProjects();
      } else {
        errMsg.textContent = (data && data.error) || 'Failed to save billing details.';
        errEl.classList.remove('hidden');
      }
    } catch (err) {
      errMsg.textContent = err.message || 'Error saving quantities.';
      errEl.classList.remove('hidden');
    }
  });
}

// ─── Project Conversion Modal (Project-Wide) ──────────────────────────────────
function setupProjectConversionModal() {
  const modal = document.getElementById('project-conversion-modal');
  if (!modal) return;
  modal.addEventListener('click', (e) => { if (e.target === modal) modal.classList.add('hidden'); });
}

window.openProjectConversionModal = function(jobNo) {
  const projectGroup = currentBranchProjects.filter(p => p.job_no === jobNo);
  if (!projectGroup.length) return;

  const project = projectGroup.find(p => p.conversion_status === 'converted' && p.po_file_path) || projectGroup.find(p => p.conversion_status === 'converted') || projectGroup[0];
  const modal = document.getElementById('project-conversion-modal');
  if (!modal) return;

  document.getElementById('proj-conv-job-no').textContent = `#${jobNo}`;
  const statusSelect = document.getElementById('proj-conv-status');
  const poContainer = document.getElementById('proj-conv-po-container');
  const poFileInput = document.getElementById('proj-conv-po-file');
  const poFileName = document.getElementById('proj-conv-po-file-name');
  const existingPoDisplay = document.getElementById('proj-conv-existing-po');
  const errEl = document.getElementById('proj-conv-error');

  if (errEl) errEl.classList.add('hidden');
  if (poFileInput) poFileInput.value = '';
  if (poFileName) poFileName.textContent = 'No file chosen';

  const isConv = project.conversion_status === 'converted';
  if (statusSelect) {
    statusSelect.value = isConv ? 'converted' : 'not_converted';
  }
  if (poContainer) {
    poContainer.classList.toggle('hidden', !isConv);
  }
  if (existingPoDisplay) {
    existingPoDisplay.innerHTML = project.po_file_name
      ? `📄 Current PO Document: <span class="drawing-pill" data-file="${project.po_file_path}" data-name="${escapeHtml(project.po_file_name)}" style="font-size:0.8rem; cursor:pointer; text-decoration:underline;">${escapeHtml(project.po_file_name)}</span>`
      : '';
  }

  if (statusSelect && poContainer) {
    statusSelect.onchange = () => {
      poContainer.classList.toggle('hidden', statusSelect.value !== 'converted');
    };
  }

  const saveBtn = document.getElementById('proj-conv-save-btn');
  if (saveBtn) {
    saveBtn.onclick = async () => {
      const convStatus = statusSelect.value;
      const poFile = poFileInput && poFileInput.files ? poFileInput.files[0] : null;

      errEl.classList.add('hidden');
      saveBtn.disabled = true;
      saveBtn.textContent = 'Saving...';

      try {
        const otfVal = document.getElementById('s-otf') ? document.getElementById('s-otf').value.trim() : '';
        const formData = new FormData();
        formData.append('job_no', jobNo);
        formData.append('otf', otfVal);
        formData.append('conversion_status', convStatus);
        if (poFile) formData.append('po_file', poFile);

        const token = getToken();
        const res = await fetch('/api/planning/projects/conversion-by-job', {
          method: 'PATCH',
          headers: { 'Authorization': `Bearer ${token}` },
          body: formData
        });

        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to update conversion status');

        showToast(`Project #${jobNo} conversion status updated successfully ✅`, 'success');
        modal.classList.add('hidden');
        await loadProjects();
      } catch (err) {
        document.getElementById('proj-conv-error-msg').textContent = err.message;
        errEl.classList.remove('hidden');
      } finally {
        saveBtn.disabled = false;
        saveBtn.innerHTML = `<svg width="13" height="13" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"/></svg> Save Conversion Status`;
      }
    };
  }

  modal.classList.remove('hidden');
};

// ─── Insulation Modal ──────────────────────────────────────────────────────────
function setupInsulationModal() {
  const saveBtn = document.getElementById('insulation-save-btn');
  if (!saveBtn) return;
  saveBtn.addEventListener('click', async () => {
    const errEl = document.getElementById('insulation-error');
    const errMsg = document.getElementById('insulation-error-msg');

    const items = collectProductItems('insulation-items-container');
    if (items.length === 0) {
      errMsg.textContent = 'Please select/enter at least one product name.';
      errEl.classList.remove('hidden');
      return;
    }
    errEl.classList.add('hidden');

    try {
      const res = await apiFetch(`/planning/projects/${currentProjectId}/quantities`, {
        method: 'PATCH',
        body: JSON.stringify({ insulation_items: items }),
      });
      const data = res ? await res.json() : null;

      if (res && res.ok) {
        showToast('Insulation quantities saved ✅', 'success');
        document.getElementById('insulation-modal').classList.add('hidden');
        await loadProjects();
      } else {
        errMsg.textContent = (data && data.error) || 'Failed to save insulation quantities.';
        errEl.classList.remove('hidden');
      }
    } catch (err) {
      errMsg.textContent = err.message || 'Error saving quantities.';
      errEl.classList.remove('hidden');
    }
  });
}

// ─── Review Modal ──────────────────────────────────────────────────────────────
function setupReviewModal() {
  const modal = document.getElementById('review-modal');
  if (!modal) return;

  modal.addEventListener('click', (e) => { if (e.target === modal) modal.classList.add('hidden'); });

  const actions = [
    { id: 'review-approve-btn', action: 'approved' },
    { id: 'review-revise-btn', action: 'revised' },
    { id: 'review-reject-btn', action: 'rejected' },
  ];

  actions.forEach(({ id, action }) => {
    const btn = document.getElementById(id);
    if (btn) {
      btn.addEventListener('click', async () => {
        const remark = document.getElementById('review-remark').value.trim();
        const res = await apiFetch(`/planning/projects/${currentProjectId}/review`, {
          method: 'PATCH',
          body: JSON.stringify({ action, remark }),
        });
        if (res && res.ok) {
          const msgs = { approved: 'Project approved ✅', revised: 'Revision requested 🔄', rejected: 'Project rejected ❌' };
          showToast(msgs[action], action === 'approved' ? 'success' : action === 'rejected' ? 'error' : 'info');
          modal.classList.add('hidden');
          await loadProjects();
        }
      });
    }
  });
}

// ─── Detail Modal ──────────────────────────────────────────────────────────────
function setupDetailModal() {
  const modal = document.getElementById('detail-modal');
  if (!modal) return;
  modal.addEventListener('click', (e) => { if (e.target === modal) modal.classList.add('hidden'); });
}

function openDetailModal(p) {
  const body = document.getElementById('detail-modal-body');
  if (!body) return;

  const statusColors = { pending: 'var(--warning)', approved: 'var(--success)', rejected: 'var(--danger)', revised: 'var(--revise)' };
  const statusColor = statusColors[p.status] || 'var(--text-second)';

  const areaListPill = p.area_list_name
    ? `<div style="margin-top: 6px;"><span class="drawing-pill" data-file="${p.area_list_path}" data-name="${escapeHtml(p.area_list_name)}" style="font-size:0.8rem; background:#eff6ff; border:1px solid #bfdbfe; color:#1e40af; padding:3px 8px; border-radius:4px; cursor:pointer;">📄 Area List File: ${escapeHtml(p.area_list_name)}</span></div>` : '';
  const numberingPill = p.numbering_drawing_name
    ? `<div style="margin-top: 6px;"><span class="drawing-pill" data-file="${p.numbering_drawing_path}" data-name="${escapeHtml(p.numbering_drawing_name)}" style="font-size:0.8rem; background:#eff6ff; border:1px solid #bfdbfe; color:#1e40af; padding:3px 8px; border-radius:4px; cursor:pointer;">📄 Numbering Drawing File: ${escapeHtml(p.numbering_drawing_name)}</span></div>` : '';
  const poFilePill = (p.conversion_status === 'converted' && p.po_file_path)
    ? `<div style="margin-top: 6px;"><span class="drawing-pill" data-file="${p.po_file_path}" data-name="${escapeHtml(p.po_file_name)}" style="font-size:0.8rem; background:#ecfdf5; border:1px solid #6ee7b7; color:#047857; padding:3px 8px; border-radius:4px; cursor:pointer;">📄 PO Document: ${escapeHtml(p.po_file_name || 'View PO')}</span></div>`
    : (currentUser.role === 'planning'
        ? `<div style="margin-top: 6px;"><button type="button" class="btn btn-sm" data-id="${p.id}" data-job="${p.job_no}" data-action="billing" style="font-size:0.8rem; color:#9a3412; font-weight:700; padding:3px 10px; background:#fffbeb; border:1.5px solid #fde68a; border-radius:4px; cursor:pointer;" onclick="document.getElementById('detail-modal').classList.add('hidden');">⏳ Not Converted (Click to Convert)</button></div>`
        : `<div style="margin-top: 6px; font-size:0.8rem; color:#b45309; font-weight:600;">⏳ Conversion Status: Not Converted</div>`
      );

  body.innerHTML = `
    <div class="detail-section">
      <div class="detail-section-title">Project Information</div>
      <div class="detail-grid">
        <div><div class="detail-item-label">Job Number</div><div class="detail-item-value" style="font-family:monospace; color:var(--accent);">${escapeHtml(p.job_no)}</div></div>
        <div><div class="detail-item-label">Branch</div><div class="detail-item-value">${capitalize(p.branch)}</div></div>
        <div><div class="detail-item-label">Customer</div><div class="detail-item-value">${escapeHtml(p.customer_name)}</div></div>
        <div><div class="detail-item-label">PO Quantity</div><div class="detail-item-value">${p.po_quantity}</div></div>
        <div><div class="detail-item-label">Status</div><div class="detail-item-value" style="color:${statusColor}; font-weight:600;">${capitalize(p.status)}</div></div>
        <div><div class="detail-item-label">Created</div><div class="detail-item-value">${formatDate(p.created_at)}</div></div>
        <div><div class="detail-item-label">Submitted By</div><div class="detail-item-value">${escapeHtml(p.submitted_by_name || '—')}</div></div>
        <div><div class="detail-item-label">Drawing</div><div class="detail-item-value">${p.drawing_name ? escapeHtml(p.drawing_name) : '—'}</div></div>
      </div>
      ${p.revise_remark ? `<div style="margin-top:12px; padding:10px 12px; background:var(--revise-bg); border-radius:var(--radius-sm); font-size:0.82rem; color:var(--revise);">🔄 <strong>Revision note:</strong> ${escapeHtml(p.revise_remark)}</div>` : ''}
    </div>

    ${p.status === 'approved' ? `
    <div class="detail-section">
      <div class="detail-section-title">Billing Quantity</div>
      ${(() => {
        const bi = safeParseItems(p.billing_items, p.billing_qty, p.billing_unit, p.billing_rate, 'Billing Item');
        if (!bi.length) return `<div style="font-size:0.82rem; color:var(--text-muted); padding:8px 0;">No billing quantities entered yet.</div>${areaListPill}${numberingPill}${poFilePill}`;
        return `<table style="width:100%; border-collapse:collapse; font-size:0.82rem;">
          <tr style="background:var(--bg);"><th style="text-align:left; padding:5px 8px; border:1px solid var(--border);">Product</th><th style="padding:5px 8px; border:1px solid var(--border);">Qty</th><th style="padding:5px 8px; border:1px solid var(--border);">Unit</th></tr>
          ${bi.map(it => `<tr><td style="padding:5px 8px; border:1px solid var(--border);">${escapeHtml(it.product)}</td><td style="padding:5px 8px; border:1px solid var(--border); text-align:center;">${it.qty ?? '—'}</td><td style="padding:5px 8px; border:1px solid var(--border); text-align:center;">${it.unit || '—'}</td></tr>`).join('')}
        </table>
        <div style="margin-top:8px;">
          ${areaListPill}
          ${numberingPill}
          ${poFilePill}
        </div>`;
      })()}
    </div>
    <div class="detail-section">
      <div class="detail-section-title">Insulation Quantity</div>
      ${(() => {
        const ii = safeParseItems(p.insulation_items, p.insulation_qty, p.insulation_unit, p.insulation_rate, 'Insulation Item');
        if (!ii.length) return '<div style="font-size:0.82rem; color:var(--text-muted); padding:8px 0;">No insulation quantities entered yet.</div>';
        return `<table style="width:100%; border-collapse:collapse; font-size:0.82rem;">
          <tr style="background:var(--bg);"><th style="text-align:left; padding:5px 8px; border:1px solid var(--border);">Product</th><th style="padding:5px 8px; border:1px solid var(--border);">Qty</th><th style="padding:5px 8px; border:1px solid var(--border);">Unit</th></tr>
          ${ii.map(it => `<tr><td style="padding:5px 8px; border:1px solid var(--border);">${escapeHtml(it.product)}</td><td style="padding:5px 8px; border:1px solid var(--border); text-align:center;">${it.qty ?? '—'}</td><td style="padding:5px 8px; border:1px solid var(--border); text-align:center;">${it.unit || '—'}</td></tr>`).join('')}
        </table>`;
      })()}
    </div>` : ''}
  `;

  // Wire up billing button if clicked inside detail modal
  body.querySelectorAll('[data-action="billing"]').forEach(btn => {
    btn.onclick = () => {
      document.getElementById('detail-modal').classList.add('hidden');
      openBillingModalForProject(p);
    };
  });

  // Download buttons
  const dlPdf = document.getElementById('detail-dl-pdf');
  const dlExcel = document.getElementById('detail-dl-excel');

  if (dlPdf) dlPdf.onclick = () => downloadProjectPDF(p);
  if (dlExcel) dlExcel.onclick = () => downloadProjectExcel(p);

  document.getElementById('detail-modal').classList.remove('hidden');
}

// ─── Download: PDF (client-side print) ────────────────────────────────────────
function downloadProjectPDF(p) {
  const win = window.open('', '_blank');
  win.document.write(`
    <html><head><title>Project ${p.job_no}</title>
    <style>
      body { font-family: Arial, sans-serif; padding: 30px; color: #111; }
      h1 { font-size: 18px; margin-bottom: 4px; }
      .sub { font-size: 12px; color: #666; margin-bottom: 24px; }
      table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
      th { background: #f5f5f5; text-align: left; padding: 8px 12px; font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; border-bottom: 2px solid #e0e0e0; }
      td { padding: 8px 12px; border-bottom: 1px solid #eee; font-size: 13px; }
      .section-title { font-size: 12px; font-weight: bold; text-transform: uppercase; letter-spacing: 0.06em; color: #666; margin: 20px 0 8px; border-bottom: 1px solid #ddd; padding-bottom: 4px; }
    </style>
    </head><body>
    <h1>CamDuct KNND — Planning Report</h1>
    <div class="sub">Generated on ${new Date().toLocaleDateString('en-IN')}</div>

    <div class="section-title">Project Details</div>
    <table>
      <tr><th>Field</th><th>Value</th></tr>
      <tr><td>Job Number</td><td>${p.job_no}</td></tr>
      <tr><td>Branch</td><td>${capitalize(p.branch)}</td></tr>
      <tr><td>Customer</td><td>${p.customer_name}</td></tr>
      <tr><td>PO Quantity</td><td>${p.po_quantity}</td></tr>
      <tr><td>Status</td><td>${capitalize(p.status)}</td></tr>
      <tr><td>Created</td><td>${formatDate(p.created_at)}</td></tr>
      <tr><td>Submitted By</td><td>${p.submitted_by_name || '—'}</td></tr>
      ${p.revise_remark ? `<tr><td>Revision Note</td><td>${p.revise_remark}</td></tr>` : ''}
    </table>

    ${p.status === 'approved' ? `
    <div class="section-title">Billing Quantity</div>
    <table>
      <tr><th>Product</th><th>Qty</th><th>Unit</th></tr>
      ${(() => { const bi = safeParseItems(p.billing_items, p.billing_qty, p.billing_unit, p.billing_rate, 'Billing Item'); return bi.length ? bi.map(it => `<tr><td>${it.product || '—'}</td><td>${it.qty ?? '—'}</td><td>${it.unit || '—'}</td></tr>`).join('') : '<tr><td colspan="3">No billing quantities entered yet</td></tr>'; })()}
    </table>
    <div class="section-title">Insulation Quantity</div>
    <table>
      <tr><th>Product</th><th>Qty</th><th>Unit</th></tr>
      ${(() => { const ii = safeParseItems(p.insulation_items, p.insulation_qty, p.insulation_unit, p.insulation_rate, 'Insulation Item'); return ii.length ? ii.map(it => `<tr><td>${it.product || '—'}</td><td>${it.qty ?? '—'}</td><td>${it.unit || '—'}</td></tr>`).join('') : '<tr><td colspan="3">No insulation quantities entered yet</td></tr>'; })()}
    </table>` : ''}

    <script>window.print(); window.onafterprint = () => window.close();<\/script>
    </body></html>
  `);
  win.document.close();
}

// ─── Download: Single Project Excel / CSV ─────────────────────────────────────
async function downloadProjectExcel(p) {
  const headers = [
    'Sl.No',
    'Job.No',
    'Date uploaded',
    'Date bill qty was uploaded',
    'Customer name',
    'Project Name',
    'Place',
    'Location',
    'Zone',
    'Product name',
    'material',
    'unit',
    'qty',
    'status'
  ];

  const poItems = safeParseItems(p.po_items, p.po_quantity, null, null, 'PO Item');
  const bi = safeParseItems(p.billing_items, p.billing_qty, p.billing_unit, p.billing_rate, 'Billing Item');
  const ii = safeParseItems(p.insulation_items, p.insulation_qty, p.insulation_unit, p.insulation_rate, 'Insulation Item');

  const allItems = [];

  // PO Items
  if (poItems && poItems.length > 0) {
    poItems.forEach(it => {
      if (it.product) {
        allItems.push({
          product: it.product,
          material: '',
          unit: it.unit || '',
          qty: it.qty
        });
      }
    });
  }

  // Billing Items
  if (bi && bi.length > 0) {
    bi.forEach(it => {
      if (it.product) {
        allItems.push({
          product: it.product,
          material: it.material || '',
          unit: it.unit || '',
          qty: it.qty
        });
      }
    });
  }

  // Insulation Items
  if (ii && ii.length > 0) {
    ii.forEach(it => {
      if (it.product) {
        allItems.push({
          product: it.product,
          material: '',
          unit: it.unit || '',
          qty: it.qty
        });
      }
    });
  }

  const hasBilling = Array.isArray(bi) && bi.length > 0;
  const dateBillQtyUploaded = hasBilling ? formatDate(p.updated_at || p.created_at) : '';

  const rows = [];
  allItems.forEach((item, idx) => {
    rows.push([
      idx + 1, // Sl.No
      p.job_no || '',
      formatDate(p.created_at),
      dateBillQtyUploaded,
      p.customer_name || '',
      p.project_name || '',
      p.place || '',
      p.location || '',
      p.zone || '',
      item.product || '',
      item.material || '',
      item.unit || '',
      item.qty !== null && item.qty !== undefined ? item.qty : '',
      capitalize(p.status || '')
    ]);
  });

  // Helper to escape cells for CSV
  const csvCell = (val) => {
    if (val === null || val === undefined) return '""';
    const clean = String(val).replace(/"/g, '""');
    return `"${clean}"`;
  };

  const csvContent = [
    headers.map(csvCell).join(','),
    ...rows.map(row => row.map(csvCell).join(','))
  ].join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `project_${p.job_no || 'export'}_${p.branch || 'maalur'}.csv`;
  link.click();
  showToast('Project data downloaded', 'success');
}

// ─── Calendar Export Modal ───────────────────────────────────────────────────
function setupCalendarExportModal() {
  const modal = document.getElementById('calendar-export-modal');
  const openBtn = document.getElementById('open-calendar-dl-btn');
  const closeBtn = document.getElementById('calendar-export-modal-close');
  const cancelBtn = document.getElementById('calendar-export-modal-cancel');
  const confirmBtn = document.getElementById('calendar-export-modal-confirm');
  const categorySelect = document.getElementById('cal-export-category');
  const statusSelect = document.getElementById('cal-export-status');
  const fromInput = document.getElementById('cal-export-from');
  const toInput = document.getElementById('cal-export-to');

  if (!modal || !openBtn) return;

  const closeModal = () => modal.classList.add('hidden');
  const openModal = () => {
    if (categorySelect) categorySelect.value = currentBifurcation;
    if (statusSelect) statusSelect.value = currentStatusFilter;
    modal.classList.remove('hidden');
  };

  openBtn.addEventListener('click', openModal);
  if (closeBtn) closeBtn.addEventListener('click', closeModal);
  if (cancelBtn) cancelBtn.addEventListener('click', closeModal);

  // Preset buttons
  document.querySelectorAll('.cal-preset-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const preset = btn.dataset.preset;
      const today = new Date().toISOString().split('T')[0];
      if (preset === 'today') {
        fromInput.value = today;
        toInput.value = today;
      } else if (preset === 'this-week') {
        const d = new Date();
        const day = d.getDay();
        const diff = d.getDate() - day + (day === 0 ? -6 : 1);
        const monday = new Date(d.setDate(diff)).toISOString().split('T')[0];
        fromInput.value = monday;
        toInput.value = today;
      } else if (preset === 'this-month') {
        const d = new Date();
        const firstDay = new Date(d.getFullYear(), d.getMonth(), 1).toISOString().split('T')[0];
        fromInput.value = firstDay;
        toInput.value = today;
      } else if (preset === 'all-time') {
        fromInput.value = '';
        toInput.value = '';
      }
    });
  });

  if (confirmBtn) {
    confirmBtn.addEventListener('click', async () => {
      const cat = categorySelect ? categorySelect.value : currentBifurcation;
      const st = statusSelect ? statusSelect.value : currentStatusFilter;
      const from = fromInput ? fromInput.value : '';
      const to = toInput ? toInput.value : '';
      const branchParam = new URLSearchParams(window.location.search).get('branch') || (currentUser ? currentUser.branch : '') || 'maalur';

      const queryParams = new URLSearchParams();
      if (branchParam) queryParams.set('branch', branchParam);
      if (cat && cat !== 'all') queryParams.set('customer_type', cat);
      if (st && st !== 'all') queryParams.set('status', st);
      if (from) queryParams.set('from', from);
      if (to) queryParams.set('to', to);
      if (currentConversionFilter && currentConversionFilter !== 'all') queryParams.set('conversion_status', currentConversionFilter);
      if (currentMonthFilter && currentMonthFilter !== 'all') queryParams.set('month', currentMonthFilter);
      if (currentYearFilter && currentYearFilter !== 'all') queryParams.set('year', currentYearFilter);

      try {
        confirmBtn.disabled = true;
        confirmBtn.innerHTML = '⏳ Exporting...';
        const res = await apiFetch(`/planning/export?${queryParams.toString()}`);
        if (!res || !res.ok) throw new Error('Failed to export report');
        const blob = await res.blob();
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        const fileName = `projects_export_${cat}_${st}_${new Date().toISOString().split('T')[0]}.xlsx`;
        link.download = fileName;
        link.click();
        URL.revokeObjectURL(link.href);
        showToast('Excel report downloaded successfully!', 'success');
        closeModal();
      } catch (err) {
        showToast(`Export error: ${err.message}`, 'error');
      } finally {
        confirmBtn.disabled = false;
        confirmBtn.innerHTML = '📊 Export Excel';
      }
    });
  }
}

// ─── Planning Excel Download Bar ──────────────────────────────────────────────
function setupDownloadBar() {
  const excelBtn = document.getElementById('dl-excel-btn');
  if (!excelBtn) return;

  if (excelBtn.dataset.bound) return;
  excelBtn.dataset.bound = 'true';

  excelBtn.addEventListener('click', async () => {
    const from = document.getElementById('dl-from')?.value || '';
    const to = document.getElementById('dl-to')?.value || '';
    const searchVal = document.getElementById('project-search-input')?.value?.trim() || '';
    const branchParam = new URLSearchParams(window.location.search).get('branch') || currentBranch || '';

    // Directly inspect active tab states from DOM at click time
    const activeBifBtn = document.querySelector('#project-bifurcation-tabs .bifurcation-tab-btn.active');
    const selectedBifurcation = activeBifBtn?.dataset?.bifurcation || currentBifurcation || 'all';

    const activeStatusBtn = document.querySelector('#project-status-tabs .status-tab-btn.active');
    const selectedStatus = activeStatusBtn?.dataset?.status || currentStatusFilter || 'all';

    const activeConvBtn = document.querySelector('#project-conversion-tabs .conversion-tab-btn.active');
    const selectedConversion = activeConvBtn?.dataset?.conversion || currentConversionFilter || 'all';

    const selectedMonth = document.getElementById('month-filter-select')?.value || currentMonthFilter || 'all';
    const selectedYear = document.getElementById('year-filter-select')?.value || currentYearFilter || 'all';

    const queryParams = new URLSearchParams();
    if (from) queryParams.set('from', from);
    if (to) queryParams.set('to', to);
    if (branchParam) queryParams.set('branch', branchParam);
    if (searchVal) queryParams.set('search', searchVal);
    if (selectedBifurcation && selectedBifurcation !== 'all') queryParams.set('customer_type', selectedBifurcation);
    if (selectedStatus && selectedStatus !== 'all') queryParams.set('status', selectedStatus);
    if (selectedConversion && selectedConversion !== 'all') queryParams.set('conversion_status', selectedConversion);
    if (selectedMonth && selectedMonth !== 'all') queryParams.set('month', selectedMonth);
    if (selectedYear && selectedYear !== 'all') queryParams.set('year', selectedYear);

    const originalHtml = excelBtn.innerHTML;
    excelBtn.disabled = true;
    excelBtn.innerHTML = `
      <svg width="15" height="15" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.2" class="spin">
        <path stroke-linecap="round" stroke-linejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
      </svg>
      <span>Downloading...</span>
    `;

    try {
      const res = await apiFetch(`/planning/export?${queryParams.toString()}`);
      if (!res || !res.ok) throw new Error('Failed to generate Excel export');
      const blob = await res.blob();
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      const bifTag = (selectedBifurcation && selectedBifurcation !== 'all') ? `_${selectedBifurcation}` : '';
      const statusTag = (selectedStatus && selectedStatus !== 'all') ? `_${selectedStatus}` : '';
      const convTag = (selectedConversion && selectedConversion !== 'all') ? `_${selectedConversion}` : '';
      link.download = `planning_export${bifTag}${statusTag}${convTag}_${new Date().toISOString().split('T')[0]}.xlsx`;
      link.click();
      URL.revokeObjectURL(link.href);
      showToast('Excel exported successfully 📥', 'success');
    } catch (err) {
      showToast(`Export error: ${err.message}`, 'error');
    } finally {
      excelBtn.disabled = false;
      excelBtn.innerHTML = originalHtml;
    }
  });
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function safeParseItems(raw, legacyQty, legacyUnit, legacyRate, defaultLabel = 'Quantity') {
  if (raw) {
    try {
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    } catch { }
  }
  if (legacyQty != null && legacyQty !== '') {
    return [{ product: defaultLabel, qty: Number(legacyQty), unit: legacyUnit || '', rate: legacyRate ? Number(legacyRate) : null }];
  }
  return [];
}

// ─── Start ────────────────────────────────────────────────────────────────────
window.toggleProjectCompletion = async function(projectId, jobNo, targetStatus) {
  try {
    const res = await apiFetch(`/api/planning/projects/${projectId}/completion`, {
      method: 'PATCH',
      body: JSON.stringify({ is_completed: targetStatus })
    });
    if (res.ok) {
      showToast(`Job #${jobNo} marked as ${targetStatus ? 'COMPLETED' : 'IN-PROGRESS'}`);
      loadProjects();
    } else {
      const err = await res.json();
      showToast(err.error || 'Failed to update project completion status', 'error');
    }
  } catch (err) {
    console.error('Error toggling project completion:', err);
    showToast('Failed to update project completion status', 'error');
  }
};

initPlanning();
