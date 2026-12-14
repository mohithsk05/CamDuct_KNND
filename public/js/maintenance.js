/**
 * maintenance.js — CamDuct KNND Maintenance & Overheads Hub
 * Covers 100% of minute operating expenses across 6 dedicated subtabs
 */

let currentUser = null;
let currentBranch = 'maalur';
let activeSubtab = 'staff_welfare';
let maintSubtabHistory = ['staff_welfare'];
let activeStaffCategory = 'all'; // 'all' | 'tea_coffee_snacks' | 'meals' | 'drinking_water' | 'safety_gears' | 'first_aid' | 'rents'
let activeStaffItemFilter = 'all'; // item pill key ('all', 'chai', 'coffee', etc.)
let activeMachineInnerTab = 'registry';

const STAFF_CATEGORY_ITEM_PILLS = {
  all: [
    { key: 'all', label: 'All Items' },
    { key: 'chai', label: '🍵 Chai / Tea' },
    { key: 'coffee', label: '☕ Filter Coffee' },
    { key: 'snacks', label: '🍪 Biscuits & Snacks' },
    { key: 'lunch', label: '🍱 Lunch / Meals' },
    { key: 'ot_meal', label: '🌙 OT Dinner' },
    { key: 'water', label: '💧 Water Cans' },
    { key: 'safety_gears', label: '🦺 Safety PPE' },
    { key: 'first_aid', label: '🩹 First Aid' },
    { key: 'rents', label: '🏠 Rents' }
  ],
  tea_coffee_snacks: [
    { key: 'all', label: 'All Items' },
    { key: 'chai', label: '🍵 Chai / Tea' },
    { key: 'coffee', label: '☕ Filter Coffee' },
    { key: 'snacks', label: '🍪 Shift Biscuits' },
    { key: 'namkeen', label: '🥜 Namkeen / Mixture' }
  ],
  meals: [
    { key: 'all', label: 'All Meals' },
    { key: 'lunch', label: '🍱 Staff Lunch' },
    { key: 'ot_meal', label: '🌙 OT Dinners' }
  ],
  drinking_water: [
    { key: 'all', label: 'All Water' },
    { key: 'water', label: '💧 20L Water Cans' },
    { key: 'ro_service', label: '🔧 RO Purifier Service' }
  ],
  safety_gears: [
    { key: 'all', label: 'All Safety' },
    { key: 'helmet', label: '🪖 Safety Helmets' },
    { key: 'gloves', label: '🧤 Heavy Duty Gloves' },
    { key: 'safety_shoes', label: '👞 Safety Shoes' },
    { key: 'goggles', label: '🥽 Welding Goggles' }
  ],
  first_aid: [
    { key: 'all', label: 'All Medical' },
    { key: 'first_aid_box', label: '🩹 First Aid Box Refill' },
    { key: 'medicines', label: '💊 Daily Medicines & Pain Relief' },
    { key: 'burn_spray', label: '🧴 Burn Spray & Antiseptic' }
  ],
  rents: [
    { key: 'all', label: 'All Rents' },
    { key: 'factory_rent', label: '🏭 Factory Shed Lease' },
    { key: 'labour_quarters_rent', label: '🏡 Labour Quarters Rent' }
  ]
};

function matchesStaffItemFilter(record, filterKey) {
  if (!filterKey || filterKey === 'all') return true;

  if (record.item_key && record.item_key.toLowerCase() === filterKey.toLowerCase()) {
    return true;
  }

  const title = (record.title || '').toLowerCase();
  const category = (record.category || '').toLowerCase();
  const combined = `${title} ${category}`;

  switch (filterKey) {
    case 'chai':
      return combined.includes('chai') || combined.includes('tea');
    case 'coffee':
      return combined.includes('coffee');
    case 'snacks':
      return combined.includes('biscuit') || combined.includes('snack');
    case 'namkeen':
      return combined.includes('namkeen') || combined.includes('mixture');
    case 'ot_meal':
      return combined.includes('ot') || combined.includes('dinner') || combined.includes('overtime');
    case 'lunch':
      return combined.includes('lunch') || combined.includes('meal');
    case 'water':
      return combined.includes('water') || combined.includes('can') || combined.includes('bubble');
    case 'ro_service':
      return combined.includes('ro') || combined.includes('service') || combined.includes('purifier') || combined.includes('filter');
    case 'helmet':
      return combined.includes('helmet');
    case 'gloves':
      return combined.includes('glove');
    case 'safety_shoes':
      return combined.includes('shoe') || combined.includes('boot');
    case 'goggles':
      return combined.includes('goggle') || combined.includes('glasses');
    case 'first_aid_box':
      return combined.includes('first aid box') || combined.includes('box refill') || combined.includes('kit');
    case 'medicines':
      return combined.includes('medicine') || combined.includes('painkiller') || combined.includes('tablet');
    case 'burn_spray':
      return combined.includes('burn') || combined.includes('spray') || combined.includes('antiseptic') || combined.includes('ointment');
    case 'safety_gears':
      return record.staff_category === 'safety_gears' || categorizeStaffRecord(record) === 'safety_gears';
    case 'first_aid':
      return record.staff_category === 'first_aid' || categorizeStaffRecord(record) === 'first_aid';
    case 'rents':
      return record.staff_category === 'rents' || categorizeStaffRecord(record) === 'rents';
    case 'factory_rent':
      return category.includes('factory rent') || combined.includes('factory') || combined.includes('shed');
    case 'labour_quarters_rent':
      return category.includes('labour quarters') || combined.includes('quarter') || combined.includes('labour') || combined.includes('room');
    default:
      return true;
  }
}

// Maps quick-tap item keys to their staff inner category
const ITEM_TO_STAFF_CATEGORY = {
  chai: 'tea_coffee_snacks', coffee: 'tea_coffee_snacks',
  snacks: 'tea_coffee_snacks', namkeen: 'tea_coffee_snacks',
  ot_meal: 'meals', lunch: 'meals',
  water: 'drinking_water', ro_service: 'drinking_water',
  helmet: 'safety_gears', gloves: 'safety_gears', safety_shoes: 'safety_gears', goggles: 'safety_gears',
  first_aid_box: 'first_aid', medicines: 'first_aid', burn_spray: 'first_aid',
  factory_rent: 'rents', labour_quarters_rent: 'rents'
};

const SUBTAB_CATEGORIES = {
  staff_welfare: [
    { label: '🍵 Tea, Coffee & Snacks', value: 'Tea, Coffee & Snacks', staff_category: 'tea_coffee_snacks' },
    { label: '🍛 Meals (Staff Lunch & OT Dinners)', value: 'Meals', staff_category: 'meals' },
    { label: '💧 Drinking Water & Maintenance', value: 'Drinking Water & Maintenance', staff_category: 'drinking_water' },
    { label: '🦺 Safety Gears & PPE', value: 'Safety Gears', staff_category: 'safety_gears' },
    { label: '🩹 First Aid Kits & Medical Supplies', value: 'First Aid Kits', staff_category: 'first_aid' },
    { label: '🏭 Factory Rent', value: 'Factory Rent', staff_category: 'rents' },
    { label: '🏡 Labour Quarters Rent', value: 'Labour Quarters Rent', staff_category: 'rents' },
    { label: '✏️ Other / Custom Category...', value: '__custom__' }
  ],
  petty_vouchers: [
    { label: '🚗 Local Travel & Conveyance', value: 'Local Travel / Conveyance' },
    { label: '🔩 Emergency Spot Hardware & Spares', value: 'Emergency Site Purchase' },
    { label: '📄 Courier, Xerox, Printing & Stationary', value: 'Courier & Printing' },
    { label: '🏢 Site Incidentals & Employee Out-of-Pocket Claims', value: 'Site Incidentals' },
    { label: '✏️ Other / Custom Category...', value: '__custom__' }
  ],
  facility_utilities: [
    { label: '⚡ BESCOM / EB Factory Electricity Bill', value: 'Electricity / EB' },
    { label: '⛽ DG Generator Backup Fuel (Diesel)', value: 'DG Generator Fuel' },
    { label: '🌐 Internet Broadband & Landline', value: 'Broadband & Internet' },
    { label: '🧹 Factory Housekeeping & Waste Disposal', value: 'Housekeeping & Cleaning' },
    { label: '🏢 Infrastructure Maintenance & Civil Repairs', value: 'Facility Maintenance' },
    { label: '✏️ Other / Custom Category...', value: '__custom__' }
  ],
  logistics_site: [
    { label: '🚚 Urgent Porter / Local Mini-Truck Transit', value: 'Urgent Porter Delivery' },
    { label: '🚛 Heavy Vehicle Transport & Freight', value: 'Freight / Transport' },
    { label: '🛣️ Highway Tolls & FASTag Recharges', value: 'Tolls & FASTag' },
    { label: '🛞 Truck Maintenance & Servicing', value: 'Vehicle Upkeep' },
    { label: '👷 Site Installation Team Transit', value: 'Site Team Transit' },
    { label: '✏️ Other / Custom Category...', value: '__custom__' }
  ]
};

let currentMonth = 'all';
let currentYear = '2026';
let allRecords = [];
let allMachines = [];
let drawerData = null;

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

function formatINR(val, decimals = 2) {
  const num = Number(val || 0);
  return num.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  });
}

function formatCurrency(val, decimals = 2) {
  return `₹&nbsp;${formatINR(val, decimals)}`;
}

// ─── Initialize ─────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
  currentUser = await refreshUser();
  if (!currentUser) {
    window.location.href = '/portal.html';
    return;
  }

  // Branch parameter handling
  const urlParams = new URLSearchParams(window.location.search);
  const branchParam = urlParams.get('branch') || sessionStorage.getItem('active_branch') || localStorage.getItem('active_branch');
  if (branchParam) {
    currentBranch = branchParam.toLowerCase();
  } else if (currentUser.branch) {
    currentBranch = currentUser.branch.toLowerCase();
  }
  sessionStorage.setItem('active_branch', currentBranch);
  localStorage.setItem('active_branch', currentBranch);

  const subtabParam = urlParams.get('subtab');
  if (subtabParam) {
    activeSubtab = subtabParam;
  }

  // Set real-time month by default
  const now = new Date();
  currentMonth = MONTH_NAMES[now.getMonth()];
  currentYear = String(now.getFullYear());

  setupLogout();
  setupNotifications();
  setupUI();
  setupEventListeners();
  await loadRates();
  await loadMachines();
  await loadDrawer();
  await reloadAllData();
});

function setupUI() {
  const userAvatar = document.getElementById('user-avatar');
  const userName = document.getElementById('user-name');
  const branchPillText = document.getElementById('branch-pill-text');
  const monthSelect = document.getElementById('month-filter-select');
  const yearSelect = document.getElementById('year-filter-select');

  if (userAvatar) userAvatar.textContent = (currentUser.full_name || currentUser.username || 'M')[0].toUpperCase();
  if (userName) userName.textContent = currentUser.full_name || currentUser.username || 'Maintenance';
  if (branchPillText) branchPillText.textContent = `${currentBranch.toUpperCase()} BRANCH`;

  if (monthSelect) monthSelect.value = currentMonth;
  if (yearSelect) yearSelect.value = currentYear;

  // Active subtab visual
  document.querySelectorAll('.maint-subtab-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.subtab === activeSubtab);
  });

  populateStaffItemSelect();
}

function setupEventListeners() {
  // Category dropdown filter
  const staffCatSelect = document.getElementById('staff-cat-filter-select');
  if (staffCatSelect) {
    staffCatSelect.addEventListener('change', (e) => {
      if (e.target.value === '__add_new__') {
        e.target.value = activeStaffCategory;
        openStaffAddModal();
        return;
      }
      activeStaffCategory = e.target.value;
      activeStaffItemFilter = 'all';
      populateStaffItemSelect();
      renderStaffWelfareTable();
    });
  }

  // Item dropdown filter
  const staffItemSelect = document.getElementById('staff-item-filter-select');
  if (staffItemSelect) {
    staffItemSelect.addEventListener('change', (e) => {
      if (e.target.value === '__add_new__') {
        e.target.value = activeStaffItemFilter;
        openStaffAddModal();
        return;
      }
      activeStaffItemFilter = e.target.value;
      renderStaffWelfareTable();
    });
  }

  // Reset filters button
  const staffResetBtn = document.getElementById('staff-reset-filters-btn');
  if (staffResetBtn) {
    staffResetBtn.addEventListener('click', () => {
      activeStaffCategory = 'all';
      activeStaffItemFilter = 'all';
      const catSelect = document.getElementById('staff-cat-filter-select');
      if (catSelect) catSelect.value = 'all';
      populateStaffItemSelect();
      renderStaffWelfareTable();
    });
  }

  // Search input for staff welfare table
  const searchStaff = document.getElementById('maint-search-staff_welfare');
  if (searchStaff) {
    searchStaff.addEventListener('input', () => renderStaffWelfareTable());
  }

  // Back button routing with sub-tab history
  const backBtn = document.getElementById('back-btn');
  if (backBtn) {
    backBtn.addEventListener('click', () => {
      const openModal = document.querySelector('.maint-modal-overlay:not(.hidden), .modal:not(.hidden)');
      if (openModal) {
        openModal.classList.add('hidden');
        return;
      }
      if (maintSubtabHistory.length > 1) {
        maintSubtabHistory.pop();
        const prev = maintSubtabHistory[maintSubtabHistory.length - 1];
        const btn = document.querySelector(`.maint-subtab-btn[data-subtab="${prev}"]`);
        if (btn) btn.click();
        return;
      }
      const brParam = currentBranch ? `?branch=${encodeURIComponent(currentBranch)}` : '';
      if (currentUser.role === 'admin' || currentUser.hasAdminPower) window.location.href = `/admin-dashboard.html${brParam}`;
      else if (currentUser.role === 'manager') window.location.href = `/manager-dashboard.html${brParam}`;
      else if (currentUser.role === 'accounts') window.location.href = `/accounts.html${brParam}`;
      else window.location.href = `/dept-dashboard.html${brParam}`;
    });
  }

  // Refresh
  const refreshBtn = document.getElementById('refresh-btn');
  if (refreshBtn) {
    refreshBtn.addEventListener('click', async () => {
      await reloadAllData();
      showToast('Data refreshed successfully', 'success');
    });
  }

  // Logout
  const logoutBtn = document.getElementById('logout-btn');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', () => {
      sessionStorage.clear();
      localStorage.clear();
      window.location.href = '/portal.html';
    });
  }

  // Filters
  const monthSelect = document.getElementById('month-filter-select');
  if (monthSelect) {
    monthSelect.addEventListener('change', (e) => {
      currentMonth = e.target.value;
      reloadAllData();
    });
  }

  const yearSelect = document.getElementById('year-filter-select');
  if (yearSelect) {
    yearSelect.addEventListener('change', (e) => {
      currentYear = e.target.value;
      reloadAllData();
    });
  }

  // Subtab navigation buttons
  document.querySelectorAll('.maint-subtab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const targetSubtab = btn.dataset.subtab;
      switchSubtab(targetSubtab);
    });
  });

  // Export buttons
  const exportBtn = document.getElementById('export-maint-btn');
  if (exportBtn) {
    exportBtn.addEventListener('click', exportToExcel);
  }

  // Quick record button
  const openRecordModalBtn = document.getElementById('open-record-modal-btn');
  if (openRecordModalBtn) {
    openRecordModalBtn.addEventListener('click', () => openCreateModal());
  }

  // Quick Action / Tap Tally Buttons
  document.querySelectorAll('.staff-action-btn, .quick-tap-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const item = btn.dataset.item;
      const staffCategory = btn.dataset.staffCategory || ITEM_TO_STAFF_CATEGORY[item] || null;

      if (item === 'factory_rent') {
        openCreateModal({ subtab: 'staff_welfare', category: 'Factory Rent' });
        const titleInput = document.getElementById('modal-title');
        if (titleInput) titleInput.value = 'Factory Shed Lease / Rent Payment';
        const payeeInput = document.getElementById('modal-payee');
        if (payeeInput) payeeInput.value = 'Industrial Estate Landlord';
        activeStaffCategory = 'rents';
        return;
      }

      if (item === 'labour_quarters_rent') {
        openCreateModal({ subtab: 'staff_welfare', category: 'Labour Quarters Rent' });
        const titleInput = document.getElementById('modal-title');
        if (titleInput) titleInput.value = 'Labour Quarters & Worker Residential Rooms Lease';
        const payeeInput = document.getElementById('modal-payee');
        if (payeeInput) payeeInput.value = 'Quarters Landlord';
        activeStaffCategory = 'rents';
        return;
      }

      await handleQuickTap(item, staffCategory);
    });
  });

  // Staff & Workers Inner Subtab Navigation
  document.querySelectorAll('.staff-inner-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      const targetTab = btn.dataset.staffTab;
      switchStaffInnerTab(targetTab);
    });
  });

  // Machine & Tooling Inner Subtab Navigation
  document.querySelectorAll('.machine-inner-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      const targetTab = btn.dataset.machineTab;
      switchMachineInnerTab(targetTab);
    });
  });

  // Search input for machine registry
  const searchMachines = document.getElementById('maint-search-machines');
  if (searchMachines) {
    searchMachines.addEventListener('input', () => renderMachineRegistryTable());
  }

  // Search input for machine upkeep ledger
  const searchMachineUpkeep = document.getElementById('maint-search-machine_upkeep');
  if (searchMachineUpkeep) {
    searchMachineUpkeep.addEventListener('input', () => renderMachineLedgerTable());
  }

  // Search inputs for inner staff tabs
  const staffInnerTabs = (typeof STAFF_INNER_TABS !== 'undefined' && Array.isArray(STAFF_INNER_TABS))
    ? STAFF_INNER_TABS
    : Object.keys(STAFF_CATEGORY_ITEM_PILLS).filter(k => k !== 'all');
  staffInnerTabs.forEach(tab => {
    const searchEl = document.getElementById(`maint-search-${tab}`);
    if (searchEl) {
      searchEl.addEventListener('input', () => renderStaffInnerTable(tab));
    }
  });

  // Search inputs for dedicated main subpanels (Petty Vouchers, Utilities, Logistics)
  ['petty_vouchers', 'facility_utilities', 'logistics_site'].forEach(subtab => {
    const searchEl = document.getElementById(`maint-search-${subtab}`);
    if (searchEl) {
      searchEl.addEventListener('input', () => renderActiveSubtabTable());
    }
  });

  // Modal machine quick search filter
  const modalMachineSearch = document.getElementById('modal-machine-search');
  if (modalMachineSearch) {
    modalMachineSearch.addEventListener('input', (e) => {
      populateMachineSelect(e.target.value);
    });
  }

  // Configure rates button
  const configRatesBtn = document.getElementById('configure-rates-btn');
  if (configRatesBtn) {
    configRatesBtn.addEventListener('click', openRatesModal);
  }

  // Denomination inputs listener
  const denomContainer = document.getElementById('denomination-container');
  if (denomContainer) {
    denomContainer.addEventListener('input', calculateDenominationTotal);
    denomContainer.addEventListener('change', calculateDenominationTotal);
    denomContainer.querySelectorAll('input').forEach(inp => {
      inp.addEventListener('input', calculateDenominationTotal);
      inp.addEventListener('change', calculateDenominationTotal);
      inp.addEventListener('keyup', calculateDenominationTotal);
    });
  }

  // Reconcile Drawer Button
  const reconcileBtn = document.getElementById('submit-reconciliation-btn');
  if (reconcileBtn) {
    reconcileBtn.addEventListener('click', submitDrawerReconciliation);
  }

  // Generic Search input fallback
  const searchInput = document.getElementById('maint-search');
  if (searchInput) {
    searchInput.addEventListener('input', () => {
      renderActiveSubtabTable();
    });
  }

  // Staff filter tabs navigation inside subtabs
  document.querySelectorAll('.staff-filter-tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const category = btn.dataset.staffCategory;
      const filter = btn.dataset.filter;
      if (!category) return;
      activeStaffFilters[category] = filter;

      // Update active state among siblings in the same group
      btn.closest('.filter-tabs-group')?.querySelectorAll('.staff-filter-tab-btn').forEach(b => {
        b.classList.toggle('active', b === btn);
      });

      renderStaffInnerTable(category);
    });
  });

  // Add Machine modal button
  const openAddMachineBtn = document.getElementById('open-add-machine-modal-btn');
  if (openAddMachineBtn) {
    openAddMachineBtn.addEventListener('click', openAddMachineModal);
  }
}

function switchSubtab(subtabKey) {
  activeSubtab = subtabKey;
  document.querySelectorAll('.maint-subtab-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.subtab === subtabKey);
  });

  // Show/hide subpanel sections
  document.querySelectorAll('.maint-subpanel').forEach(panel => {
    panel.classList.toggle('hidden', panel.id !== `subpanel-${subtabKey}`);
  });

  // Sync URL
  try {
    const url = new URL(window.location.href);
    url.searchParams.set('subtab', subtabKey);
    window.history.replaceState({ subtab: subtabKey }, '', url.toString());
  } catch (e) { }

  renderActiveSubtabTable();
}

function switchStaffInnerTab(tabKey) {
  activeStaffCategory = tabKey;
  activeStaffItemFilter = 'all';
  const sel = document.getElementById('staff-cat-filter-select');
  if (sel) sel.value = tabKey;
  populateStaffItemSelect();
  renderStaffWelfareTable();
}

function switchMachineInnerTab(tabKey) {
  activeMachineInnerTab = tabKey;

  // Toggle active class on inner tab buttons
  document.querySelectorAll('.machine-inner-tab').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.machineTab === tabKey);
  });

  // Show/hide inner panels
  document.querySelectorAll('.machine-inner-panel').forEach(panel => {
    panel.classList.toggle('hidden', panel.id !== `machine-panel-${tabKey}`);
  });

  if (tabKey === 'registry') {
    renderMachineRegistryTable();
  } else {
    renderMachineLedgerTable();
  }
}

// ─── API Data Loaders ───────────────────────────────────────────────────────
async function reloadAllData() {
  await Promise.all([
    loadRecords(),
    loadStats(),
    loadDrawer()
  ]);
  renderActiveSubtabTable();
}

async function loadRecords() {
  try {
    const token = sessionStorage.getItem('auth_token') || localStorage.getItem('auth_token');
    const res = await fetch(`/api/maintenance/records?branch=${currentBranch}&month=${currentMonth}&year=${currentYear}`, {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    const data = await res.json();
    if (data.success) {
      allRecords = data.records || [];
    }
  } catch (err) {
    console.error('Error loading records:', err);
  }
}

async function loadMachines() {
  try {
    const token = sessionStorage.getItem('auth_token') || localStorage.getItem('auth_token');
    const res = await fetch(`/api/maintenance/machines?branch=${currentBranch}`, {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    const data = await res.json();
    if (data.success) {
      allMachines = data.machines || [];
      renderMachineBadges();
      renderMachineRegistryTable();
      populateMachineSelect();
    }
  } catch (err) {
    console.error('Error loading machines:', err);
  }
}

async function loadStats() {
  try {
    const token = sessionStorage.getItem('auth_token') || localStorage.getItem('auth_token');
    const res = await fetch(`/api/maintenance/stats?branch=${currentBranch}&month=${currentMonth}&year=${currentYear}`, {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    const data = await res.json();
    if (data.success) {
      const elTotal = document.getElementById('kpi-total-val');
      const elMachine = document.getElementById('kpi-machine-val');
      const elClaims = document.getElementById('kpi-claims-val');
      const elClaimsCount = document.getElementById('kpi-claims-count');

      if (elTotal) elTotal.innerHTML = formatCurrency(data.total_overheads);
      if (elMachine) elMachine.innerHTML = formatCurrency(data.by_subtab.machine_upkeep);
      if (elClaims) elClaims.innerHTML = formatCurrency(data.pending_claims.amount);
      if (elClaimsCount) elClaimsCount.textContent = `${data.pending_claims.count} claims pending`;
    }
  } catch (err) {
    console.error('Error loading stats:', err);
  }
}

async function loadDrawer() {
  try {
    const token = sessionStorage.getItem('auth_token') || localStorage.getItem('auth_token');
    const res = await fetch(`/api/maintenance/drawer?branch=${currentBranch}`, {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    const data = await res.json();
    if (data.success) {
      drawerData = data;
      const elDrawer = document.getElementById('kpi-drawer-val');
      const latestCounted = data.last_reconcile ? (parseFloat(data.last_reconcile.counted_balance) || 0) : 0;
      if (elDrawer) elDrawer.innerHTML = formatCurrency(latestCounted);

      calculateDenominationTotal();
      renderDrawerRecentLogs(data.recent_logs);
    }
  } catch (err) {
    console.error('Error loading drawer data:', err);
  }
}

// ─── Rendering Methods ──────────────────────────────────────────────────────
function renderActiveSubtabTable() {
  // For staff_welfare, use consolidated filter and table rendering
  if (activeSubtab === 'staff_welfare') {
    renderStaffWelfareTable();
    return;
  }

  const tbody = document.getElementById(`tbody-${activeSubtab}`);
  if (!tbody) return;

  const searchInput = document.getElementById(`maint-search-${activeSubtab}`) || document.getElementById('maint-search');
  const searchQuery = (searchInput?.value || '').toLowerCase().trim();

  let filtered = allRecords.filter(r => r.subtab === activeSubtab);

  if (searchQuery) {
    filtered = filtered.filter(r =>
      (r.title && r.title.toLowerCase().includes(searchQuery)) ||
      (r.payee && r.payee.toLowerCase().includes(searchQuery)) ||
      (r.category && r.category.toLowerCase().includes(searchQuery)) ||
      (r.job_tag && r.job_tag.toLowerCase().includes(searchQuery)) ||
      (r.voucher_ref && r.voucher_ref.toLowerCase().includes(searchQuery)) ||
      (r.remarks && r.remarks.toLowerCase().includes(searchQuery)) ||
      (r.description && r.description.toLowerCase().includes(searchQuery)) ||
      (r.payment_mode && r.payment_mode.toLowerCase().includes(searchQuery)) ||
      (r.status && r.status.toLowerCase().includes(searchQuery))
    );
  }

  // Update badge counter for active tab
  const badge = document.querySelector(`.maint-subtab-btn[data-subtab="${activeSubtab}"] .subtab-badge`);
  if (badge) badge.textContent = filtered.length;

  renderTableRows(tbody, filtered, activeSubtab);
}

function openStaffAddModal() {
  const catMap = {
    all: 'Tea, Coffee & Snacks',
    tea_coffee_snacks: 'Tea, Coffee & Snacks',
    meals: 'Meals',
    drinking_water: 'Drinking Water & Maintenance',
    safety_gears: 'Safety Gears',
    first_aid: 'First Aid Kits',
    rents: 'Factory Rent'
  };
  const preCategory = catMap[activeStaffCategory] || 'Tea, Coffee & Snacks';
  openCreateModal({
    subtab: 'staff_welfare',
    category: preCategory
  });
}
window.openStaffAddModal = openStaffAddModal;

function populateStaffCatSelect(catCounts = {}) {
  const select = document.getElementById('staff-cat-filter-select');
  if (!select) return;

  const currentVal = activeStaffCategory;
  const categories = [
    { value: 'all', label: `🌟 All Categories (${catCounts.all || 0})` },
    { value: 'tea_coffee_snacks', label: `🍵 Tea, Coffee & Snacks (${catCounts.tea_coffee_snacks || 0})` },
    { value: 'meals', label: `🍛 Meals (${catCounts.meals || 0})` },
    { value: 'drinking_water', label: `💧 Drinking Water & Maint. (${catCounts.drinking_water || 0})` },
    { value: 'safety_gears', label: `🦺 Safety Gears (${catCounts.safety_gears || 0})` },
    { value: 'first_aid', label: `🩹 First Aid Kits (${catCounts.first_aid || 0})` },
    { value: 'rents', label: `🏠 Rents (${catCounts.rents || 0})` }
  ];

  select.innerHTML = categories.map(c =>
    `<option value="${c.value}" ${c.value === currentVal ? 'selected' : ''}>${c.label}</option>`
  ).join('') + `
    <option value="__add_new__" style="font-weight:700; color:#1d4ed8;">➕ + Add New Expense / Claim...</option>
  `;
}

function populateStaffItemSelect() {
  const select = document.getElementById('staff-item-filter-select');
  if (!select) return;

  if (activeStaffCategory === 'all') {
    select.innerHTML = `
      <option value="all" ${activeStaffItemFilter === 'all' ? 'selected' : ''}>🌟 All Items</option>
      <optgroup label="🍵 Tea, Coffee &amp; Snacks">
        <option value="chai" ${activeStaffItemFilter === 'chai' ? 'selected' : ''}>🍵 Chai / Tea</option>
        <option value="coffee" ${activeStaffItemFilter === 'coffee' ? 'selected' : ''}>☕ Filter Coffee</option>
        <option value="snacks" ${activeStaffItemFilter === 'snacks' ? 'selected' : ''}>🍪 Shift Biscuits</option>
        <option value="namkeen" ${activeStaffItemFilter === 'namkeen' ? 'selected' : ''}>🥜 Namkeen / Mixture</option>
      </optgroup>
      <optgroup label="🍛 Meals">
        <option value="lunch" ${activeStaffItemFilter === 'lunch' ? 'selected' : ''}>🍱 Staff Lunch</option>
        <option value="ot_meal" ${activeStaffItemFilter === 'ot_meal' ? 'selected' : ''}>🌙 OT Dinners</option>
      </optgroup>
      <optgroup label="💧 Drinking Water &amp; Maintenance">
        <option value="water" ${activeStaffItemFilter === 'water' ? 'selected' : ''}>💧 20L Water Cans</option>
        <option value="ro_service" ${activeStaffItemFilter === 'ro_service' ? 'selected' : ''}>🔧 RO Purifier Service</option>
      </optgroup>
      <optgroup label="🦺 Safety Gears">
        <option value="helmet" ${activeStaffItemFilter === 'helmet' ? 'selected' : ''}>🪖 Safety Helmets</option>
        <option value="gloves" ${activeStaffItemFilter === 'gloves' ? 'selected' : ''}>🧤 Heavy Duty Gloves</option>
        <option value="safety_shoes" ${activeStaffItemFilter === 'safety_shoes' ? 'selected' : ''}>👞 Safety Shoes</option>
        <option value="goggles" ${activeStaffItemFilter === 'goggles' ? 'selected' : ''}>🥽 Welding Goggles</option>
      </optgroup>
      <optgroup label="🩹 First Aid Kits">
        <option value="first_aid_box" ${activeStaffItemFilter === 'first_aid_box' ? 'selected' : ''}>🩹 First Aid Box Refill</option>
        <option value="medicines" ${activeStaffItemFilter === 'medicines' ? 'selected' : ''}>💊 Daily Medicines</option>
        <option value="burn_spray" ${activeStaffItemFilter === 'burn_spray' ? 'selected' : ''}>🧴 Burn Spray</option>
      </optgroup>
      <optgroup label="🏠 Rents">
        <option value="factory_rent" ${activeStaffItemFilter === 'factory_rent' ? 'selected' : ''}>🏭 Factory Shed Lease</option>
        <option value="labour_quarters_rent" ${activeStaffItemFilter === 'labour_quarters_rent' ? 'selected' : ''}>🏡 Labour Quarters Rent</option>
      </optgroup>
      <option value="__add_new__" style="font-weight:700; color:#1d4ed8;">➕ + Add New Item / Expense...</option>
    `;
  } else {
    const pills = STAFF_CATEGORY_ITEM_PILLS[activeStaffCategory] || STAFF_CATEGORY_ITEM_PILLS.all;
    select.innerHTML = pills.map(p => `
      <option value="${p.key}" ${p.key === activeStaffItemFilter ? 'selected' : ''}>${p.label}</option>
    `).join('') + `
      <option value="__add_new__" style="font-weight:700; color:#1d4ed8;">➕ + Add New Item / Expense...</option>
    `;
  }
}

function renderStaffWelfareTable() {
  const tbody = document.getElementById('tbody-staff_welfare');
  if (!tbody) return;

  const searchInput = document.getElementById('maint-search-staff_welfare');
  const searchQuery = (searchInput?.value || '').toLowerCase().trim();

  // All records for staff_welfare
  const staffRecords = allRecords.filter(r => r.subtab === 'staff_welfare');

  // Update category badge counts
  const catCounts = {
    all: staffRecords.length,
    tea_coffee_snacks: 0,
    meals: 0,
    drinking_water: 0,
    safety_gears: 0,
    first_aid: 0,
    rents: 0
  };

  staffRecords.forEach(r => {
    const cat = r.staff_category || categorizeStaffRecord(r);
    if (catCounts[cat] !== undefined) {
      catCounts[cat]++;
    }
  });

  // Update category select dropdown option labels with live counts
  populateStaffCatSelect(catCounts);

  // Update main tab badge
  const mainBadge = document.querySelector('.maint-subtab-btn[data-subtab="staff_welfare"] .subtab-badge');
  if (mainBadge) mainBadge.textContent = staffRecords.length;

  // Filter records by category and item pill
  let filtered = staffRecords.filter(r => {
    const cat = r.staff_category || categorizeStaffRecord(r);
    if (activeStaffCategory !== 'all' && cat !== activeStaffCategory) {
      return false;
    }
    return matchesStaffItemFilter(r, activeStaffItemFilter);
  });

  // Filter by search query
  if (searchQuery) {
    filtered = filtered.filter(r =>
      (r.title && r.title.toLowerCase().includes(searchQuery)) ||
      (r.payee && r.payee.toLowerCase().includes(searchQuery)) ||
      (r.category && r.category.toLowerCase().includes(searchQuery)) ||
      (r.job_tag && r.job_tag.toLowerCase().includes(searchQuery)) ||
      (r.voucher_ref && r.voucher_ref.toLowerCase().includes(searchQuery)) ||
      (r.payment_mode && r.payment_mode.toLowerCase().includes(searchQuery))
    );
  }

  // Update count label and summary badge
  const countLabel = document.getElementById('staff-table-count-label');
  if (countLabel) {
    countLabel.textContent = `Showing ${filtered.length} of ${staffRecords.length} records`;
  }

  const summaryBadge = document.getElementById('staff-filter-summary-badge');
  if (summaryBadge) {
    const catNameMap = {
      all: 'All Categories',
      tea_coffee_snacks: 'Tea, Coffee & Snacks',
      meals: 'Meals',
      drinking_water: 'Drinking Water & Maint.',
      safety_gears: 'Safety Gears',
      first_aid: 'First Aid Kits',
      rents: 'Rents'
    };
    const catText = catNameMap[activeStaffCategory] || 'All Categories';
    const itemText = activeStaffItemFilter !== 'all' ? ` • ${activeStaffItemFilter.replace(/_/g, ' ')}` : '';
    summaryBadge.textContent = `${catText}${itemText} (${filtered.length})`;
  }

  // Render rows
  if (filtered.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="10" style="text-align:center; padding:36px; color:var(--text-muted);">
          <div style="font-size:1.8rem; margin-bottom:8px;">📁</div>
          No staff expense records found matching current filters in ${currentMonth} ${currentYear}.
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = filtered.map(r => {
    const isCash = (r.payment_mode || '').toLowerCase().includes('cash');
    const modeBadge = `<span style="display:inline-flex; align-items:center; gap:4px; padding:2px 8px; border-radius:4px; background:${isCash ? '#f0fdf4' : '#eff6ff'}; color:${isCash ? '#15803d' : '#1e40af'}; font-size:0.78rem; font-weight:700;">${isCash ? '💵 Cash' : '🏦 ' + escapeHTML(r.payment_mode || 'Bank')}</span>`;

    const catKey = r.staff_category || categorizeStaffRecord(r);
    const catLabelMap = {
      tea_coffee_snacks: '🍵 Tea & Snacks',
      meals: '🍛 Meals',
      drinking_water: '💧 Water',
      safety_gears: '🦺 Safety',
      first_aid: '🩹 First Aid',
      rents: '🏠 Rents'
    };
    const displayCat = catLabelMap[catKey] || escapeHTML(r.category || 'Staff Welfare');

    return `
      <tr>
        <td style="font-weight:600; font-size:0.82rem; white-space:nowrap;">${r.date}</td>
        <td>
          <span style="font-weight:700; color:var(--text-primary); display:block;">${escapeHTML(r.title)}</span>
          <span style="font-size:0.75rem; color:var(--text-muted);">${escapeHTML(r.category)}</span>
        </td>
        <td>
          <span style="font-size:0.75rem; font-weight:700; padding:2px 8px; border-radius:6px; background:#f1f5f9; color:#334155;">
            ${displayCat}
          </span>
        </td>
        <td style="font-weight:600;">${escapeHTML(r.payee || '—')}</td>
        <td>
          <span class="job-pill">${escapeHTML(r.job_tag || 'Staff General')}</span>
        </td>
        <td>${modeBadge}</td>
        <td style="font-weight:800; color:var(--text-primary); font-size:0.92rem; white-space:nowrap; text-align:right;">
          ${formatCurrency(r.amount)}
        </td>
        <td style="text-align:center;">
          ${r.proof_file ? `
            <a href="${r.proof_file}" target="_blank" class="btn btn-outline btn-xs" style="font-size:0.72rem; padding:2px 8px; font-weight:700; border-color:#93c5fd; color:#1d4ed8;" title="View Attached Receipt">
              📄 Proof
            </a>
          ` : '<span style="color:#cbd5e1; font-size:0.75rem;">—</span>'}
        </td>
        <td style="text-align:center;">
          <span style="display:inline-flex; align-items:center; font-size:0.76rem; font-weight:700; color:#475569; background:#f8fafc; border:1px solid #e2e8f0; padding:2px 8px; border-radius:6px; letter-spacing:0.3px;">
            ${escapeHTML(r.voucher_ref || '—')}
          </span>
        </td>
        <td style="white-space:nowrap; text-align:right;">
          ${isRecordEditable(r)
            ? `<button class="btn btn-outline btn-xs" onclick="editRecord(${r.id})" style="padding:3px 8px; font-size:0.72rem; color:#2563eb; border-color:#93c5fd; font-weight:600; margin-right:4px;" title="Edit Record (24h window)">✏️ Edit</button>`
            : `<button class="btn btn-outline btn-xs" disabled style="padding:3px 8px; font-size:0.72rem; color:#94a3b8; border-color:#e2e8f0; font-weight:600; margin-right:4px; cursor:not-allowed;" title="24-hour edit window expired">🔒 Locked</button>`
          }
          <button class="btn btn-outline btn-xs" onclick="deleteRecord(${r.id})" style="padding:3px 8px; font-size:0.72rem; color:#ef4444; border-color:#fca5a5; font-weight:600;" title="Delete Record">✕ Delete</button>
        </td>
      </tr>
    `;
  }).join('');
}

function categorizeStaffRecord(r) {
  const staffCat = r.staff_category;
  if (staffCat === 'tea_coffee' || staffCat === 'snacks' || staffCat === 'tea_coffee_snacks') return 'tea_coffee_snacks';
  if (staffCat === 'rents') return 'rents';
  if (staffCat === 'meals' || staffCat === 'drinking_water' || staffCat === 'safety_gears' || staffCat === 'first_aid') return staffCat;

  // Infer staff_category from item key or category text if not set
  const item = (r.item_key || '').toLowerCase();
  if (ITEM_TO_STAFF_CATEGORY[item]) return ITEM_TO_STAFF_CATEGORY[item];

  const cat = (r.category || r.title || '').toLowerCase();
  if (cat.includes('rent') || cat.includes('quarter') || cat.includes('lease') || cat.includes('shed') || cat.includes('room')) return 'rents';
  if (cat.includes('tea') || cat.includes('chai') || cat.includes('coffee') || cat.includes('biscuit') || cat.includes('snack') || cat.includes('namkeen')) return 'tea_coffee_snacks';
  if (cat.includes('meal') || cat.includes('lunch') || cat.includes('dinner') || cat.includes('food')) return 'meals';
  if (cat.includes('water') || cat.includes('ro ') || cat.includes('purifier')) return 'drinking_water';
  if (cat.includes('helmet') || cat.includes('glove') || cat.includes('shoe') || cat.includes('goggle') || cat.includes('safety')) return 'safety_gears';
  if (cat.includes('first aid') || cat.includes('medicine') || cat.includes('bandage') || cat.includes('burn') || cat.includes('antiseptic')) return 'first_aid';
  return 'tea_coffee_snacks'; // default fallback
}

function renderTableRows(tbody, filtered, label) {
  if (filtered.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="9" style="text-align:center; padding:36px; color:var(--text-muted);">
          <div style="font-size:1.8rem; margin-bottom:8px;">📁</div>
          No expense records found for ${label.replace(/_/g, ' ')} in ${currentMonth} ${currentYear}.
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = filtered.map(r => {
    const isCash = (r.payment_mode || '').toLowerCase().includes('cash');
    const modeBadge = `<span style="display:inline-flex; align-items:center; gap:4px; padding:2px 8px; border-radius:4px; background:${isCash ? '#f0fdf4' : '#eff6ff'}; color:${isCash ? '#15803d' : '#1e40af'}; font-size:0.78rem; font-weight:700;">${isCash ? '💵 Cash' : '🏦 ' + escapeHTML(r.payment_mode || 'Bank')}</span>`;

    return `
      <tr>
        <td style="font-weight:600; font-size:0.82rem; white-space:nowrap;">${r.date}</td>
        <td>
          <span style="font-weight:700; color:var(--text-primary); display:block;">${escapeHTML(r.title)}</span>
          <span style="font-size:0.75rem; color:var(--text-muted);">${escapeHTML(r.category)}</span>
        </td>
        <td style="font-weight:600;">${escapeHTML(r.payee || '—')}</td>
        <td>
          <span class="job-pill">${escapeHTML(r.job_tag || 'Factory General')}</span>
          ${r.machine_name ? `<br><span style="font-size:0.72rem; color:#6b7280;">⚙️ ${escapeHTML(r.machine_name)}</span>` : ''}
          ${r.cost_per_hour ? `<br><span style="font-size:0.72rem; color:#d97706; font-weight:700;">⚡ ₹${r.cost_per_hour}/hr (${r.dg_run_hours} hrs)</span>` : ''}
        </td>
        <td>${modeBadge}</td>
        <td style="font-weight:800; color:var(--text-primary); font-size:0.92rem; white-space:nowrap;">
          ${formatCurrency(r.amount)}
        </td>
        <td style="text-align:center;">
          ${r.proof_file ? `
            <a href="${r.proof_file}" target="_blank" class="btn btn-outline btn-xs" style="font-size:0.72rem; padding:2px 8px; font-weight:700; border-color:#93c5fd; color:#1d4ed8;" title="View Attached Receipt">
              📄 Proof
            </a>
          ` : '<span style="color:#cbd5e1; font-size:0.75rem;">—</span>'}
        </td>
        <td>
          <span style="display:inline-flex; align-items:center; font-size:0.76rem; font-weight:700; color:#475569; background:#f8fafc; border:1px solid #e2e8f0; padding:2px 8px; border-radius:6px; letter-spacing:0.3px;">
            ${escapeHTML(r.voucher_ref || '—')}
          </span>
        </td>
        <td style="white-space:nowrap; text-align:right;">
          ${isRecordEditable(r)
            ? `<button class="btn btn-outline btn-xs" onclick="editRecord(${r.id})" style="padding:3px 8px; font-size:0.72rem; color:#2563eb; border-color:#93c5fd; font-weight:600; margin-right:4px;" title="Edit Record (24h window)">✏️ Edit</button>`
            : `<button class="btn btn-outline btn-xs" disabled style="padding:3px 8px; font-size:0.72rem; color:#94a3b8; border-color:#e2e8f0; font-weight:600; margin-right:4px; cursor:not-allowed;" title="24-hour edit window expired">🔒 Locked</button>`
          }
          <button class="btn btn-outline btn-xs" onclick="deleteRecord(${r.id})" style="padding:3px 8px; font-size:0.72rem; color:#ef4444; border-color:#fca5a5; font-weight:600;" title="Delete Record">✕ Delete</button>
        </td>
      </tr>
    `;
  }).join('');
}

function renderMachineBadges() {
  const regBadge = document.getElementById('badge-machine-registry');
  if (regBadge) regBadge.textContent = allMachines.length;

  const ledgerRecords = allRecords.filter(r => r.subtab === 'machine_upkeep');
  const ledBadge = document.getElementById('badge-machine-ledger');
  if (ledBadge) ledBadge.textContent = ledgerRecords.length;

  const mainBadge = document.querySelector('.maint-subtab-btn[data-subtab="machine_upkeep"] .subtab-badge');
  if (mainBadge) mainBadge.textContent = allMachines.length;
}

function renderMachineRegistryTable() {
  const tbody = document.getElementById('tbody-machine-registry');
  if (!tbody) return;

  const search = (document.getElementById('maint-search-machines')?.value || '').toLowerCase().trim();

  // Compute maintenance spend per machine from records
  const spendByMachine = {};
  allRecords.filter(r => r.subtab === 'machine_upkeep').forEach(r => {
    const key = r.machine_id || r.machine_name;
    if (key) {
      spendByMachine[key] = (spendByMachine[key] || 0) + (r.amount || 0);
    }
  });

  let filtered = allMachines;
  if (search) {
    filtered = filtered.filter(m =>
      (m.name && m.name.toLowerCase().includes(search)) ||
      (m.tag && m.tag.toLowerCase().includes(search)) ||
      (m.make && m.make.toLowerCase().includes(search)) ||
      (m.id && m.id.toLowerCase().includes(search))
    );
  }

  const countLabel = document.getElementById('machine-registry-count-label');
  if (countLabel) {
    countLabel.textContent = `Showing ${filtered.length} of ${allMachines.length} Machines`;
  }

  if (filtered.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="6" style="text-align:center; padding:36px; color:var(--text-muted);">
          <div style="font-size:1.8rem; margin-bottom:8px;">🔍</div>
          No machinery assets found matching "${escapeHTML(search)}".
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = filtered.map(m => {
    const tag = m.tag || m.id || '—';
    const spend = spendByMachine[tag] || spendByMachine[m.id] || spendByMachine[m.name] || 0;
    return `
      <tr>
        <td style="color:var(--text-muted); font-weight:600; text-align:center;">${m.sl_no || '—'}</td>
        <td><span class="machine-tag-badge">${escapeHTML(tag)}</span></td>
        <td style="font-weight:700; color:var(--text-primary);">${escapeHTML(m.name)}</td>
        <td class="machine-make-badge">${escapeHTML(m.make || '—')}</td>
        <td style="text-align:center; font-weight:600;">${m.qty || 1}</td>
        <td style="text-align:right; font-weight:700; color:${spend > 0 ? '#1d4ed8' : 'var(--text-muted)'};">
          ${spend > 0 ? formatCurrency(spend) : '—'}
        </td>
      </tr>
    `;
  }).join('');
}

function renderMachineLedgerTable() {
  const tbody = document.getElementById('tbody-machine_upkeep');
  if (!tbody) return;

  const searchQuery = (document.getElementById('maint-search-machine_upkeep')?.value || '').toLowerCase().trim();

  let filtered = allRecords.filter(r => r.subtab === 'machine_upkeep');

  if (searchQuery) {
    filtered = filtered.filter(r =>
      (r.title && r.title.toLowerCase().includes(searchQuery)) ||
      (r.payee && r.payee.toLowerCase().includes(searchQuery)) ||
      (r.category && r.category.toLowerCase().includes(searchQuery)) ||
      (r.machine_name && r.machine_name.toLowerCase().includes(searchQuery)) ||
      (r.machine_id && r.machine_id.toLowerCase().includes(searchQuery)) ||
      (r.voucher_ref && r.voucher_ref.toLowerCase().includes(searchQuery))
    );
  }

  const ledBadge = document.getElementById('badge-machine-ledger');
  if (ledBadge) ledBadge.textContent = filtered.length;

  renderTableRows(tbody, filtered, 'Machine Maintenance & Tooling');
}

function populateMachineSelect(filterQuery = '') {
  const sel = document.getElementById('modal-machine-id');
  if (!sel) return;
  const q = (filterQuery || '').toLowerCase().trim();
  let list = allMachines;
  if (q) {
    list = allMachines.filter(m =>
      (m.name && m.name.toLowerCase().includes(q)) ||
      (m.tag && m.tag.toLowerCase().includes(q)) ||
      (m.make && m.make.toLowerCase().includes(q)) ||
      (m.id && m.id.toLowerCase().includes(q))
    );
  }
  sel.innerHTML = '<option value="">-- None / General Maintenance --</option>' +
    list.map(m => {
      const tag = m.tag || m.id;
      const make = m.make && m.make !== '—' ? ` [${m.make}]` : '';
      return `<option value="${tag}" data-name="${escapeHTML(m.name)}">${tag} - ${escapeHTML(m.name)}${make}</option>`;
    }).join('');
}

// ─── Contracted Rates Management ───────────────────────────────────────────
let currentTallyRates = {};

async function loadRates() {
  try {
    const token = sessionStorage.getItem('auth_token') || localStorage.getItem('auth_token');
    const res = await fetch('/api/maintenance/tally-rates', {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    const data = await res.json();
    if (data.success && data.rates) {
      currentTallyRates = data.rates;
      updateQuickTapButtonLabels();
    }
  } catch (e) {
    console.error('Error loading rates:', e);
  }
}

function updateQuickTapButtonLabels() {
  for (const [key, val] of Object.entries(currentTallyRates)) {
    const btn = document.querySelector(`.quick-tap-btn[data-item="${key}"]`);
    if (btn) {
      const rateEl = btn.querySelector('.quick-tap-rate');
      if (rateEl) rateEl.textContent = `₹ ${val.rate} / ${val.unit || 'unit'}`;
    }
  }
}

function openRatesModal() {
  const modal = document.getElementById('rates-modal');
  if (!modal) return;
  for (const [key, val] of Object.entries(currentTallyRates)) {
    const input = document.getElementById(`rate-${key}`);
    if (input) input.value = val.rate;
  }
  modal.classList.remove('hidden');
}

function closeRatesModal() {
  const modal = document.getElementById('rates-modal');
  if (modal) modal.classList.add('hidden');
}

async function submitRatesUpdate(e) {
  e.preventDefault();
  const btn = document.getElementById('save-rates-btn');
  btn.disabled = true;
  btn.textContent = 'Saving...';
  try {
    const token = sessionStorage.getItem('auth_token') || localStorage.getItem('auth_token');
    const updatedRates = {};
    for (const key of ['chai', 'coffee', 'water', 'snacks', 'ot_meal']) {
      const val = parseFloat(document.getElementById(`rate-${key}`)?.value);
      if (!isNaN(val) && val > 0 && currentTallyRates[key]) {
        updatedRates[key] = { ...currentTallyRates[key], rate: val };
      }
    }
    const res = await fetch('/api/maintenance/tally-rates', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify({ rates: updatedRates })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to update rates');
    currentTallyRates = data.rates;
    updateQuickTapButtonLabels();
    closeRatesModal();
    showToast('Contracted unit rates updated successfully', 'success');
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Save Contracted Rates';
  }
}

// ─── Machine Asset Registry Modal Functions ────────────────────────────────
function openAddMachineModal() {
  const modal = document.getElementById('add-machine-modal');
  const branchSelect = document.getElementById('new-machine-branch');
  if (branchSelect) branchSelect.value = currentBranch || 'maalur';
  const tagInput = document.getElementById('new-machine-tag');
  if (tagInput) tagInput.value = '';
  const nameInput = document.getElementById('new-machine-name');
  if (nameInput) nameInput.value = '';
  const makeInput = document.getElementById('new-machine-make');
  if (makeInput) makeInput.value = '';
  const qtyInput = document.getElementById('new-machine-qty');
  if (qtyInput) qtyInput.value = '1';

  if (modal) modal.classList.remove('hidden');
}

function closeAddMachineModal() {
  const modal = document.getElementById('add-machine-modal');
  if (modal) modal.classList.add('hidden');
}

async function submitAddMachine(e) {
  if (e && e.preventDefault) e.preventDefault();
  const btn = document.getElementById('save-new-machine-btn');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Saving Machine...';
  }

  const tag = (document.getElementById('new-machine-tag')?.value || '').trim();
  const name = (document.getElementById('new-machine-name')?.value || '').trim();
  const make = (document.getElementById('new-machine-make')?.value || '').trim();
  const qty = parseInt(document.getElementById('new-machine-qty')?.value, 10) || 1;
  const branch = document.getElementById('new-machine-branch')?.value || currentBranch;

  if (!tag || !name) {
    showToast('Please provide both Machine Tag and Machine Name', 'error');
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Save Machine';
    }
    return;
  }

  try {
    const token = sessionStorage.getItem('auth_token') || localStorage.getItem('auth_token');
    const res = await fetch('/api/maintenance/machines', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({ tag, name, make, qty, branch })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to add machine');

    showToast(`Machine ${data.machine.tag} added successfully!`, 'success');
    closeAddMachineModal();
    await loadMachines();
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Save Machine';
    }
  }
}

window.openAddMachineModal = openAddMachineModal;
window.closeAddMachineModal = closeAddMachineModal;
window.submitAddMachine = submitAddMachine;

// ─── Quick Tap Counter Action ───────────────────────────────────────────────
async function handleQuickTap(itemKey, staffCategory) {
  try {
    const token = sessionStorage.getItem('auth_token') || localStorage.getItem('auth_token');
    const res = await fetch('/api/maintenance/tally-tap', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({
        branch: currentBranch,
        item: itemKey,
        qty: 1,
        staff_category: staffCategory || ITEM_TO_STAFF_CATEGORY[itemKey] || null
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to log quick tap');

    showToast(`⚡ Logged 1x ${data.item} (₹${data.totalAmount}) as Pending Payable`, 'info');
    await reloadAllData();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// ─── Denomination Calculator & Drawer Reconciliation ───────────────────────
function calculateDenominationTotal() {
  const container = document.getElementById('denomination-container');
  if (!container) return;

  const notes500 = parseInt(document.getElementById('denom-500')?.value, 10) || 0;
  const notes200 = parseInt(document.getElementById('denom-200')?.value, 10) || 0;
  const notes100 = parseInt(document.getElementById('denom-100')?.value, 10) || 0;
  const notes50 = parseInt(document.getElementById('denom-50')?.value, 10) || 0;
  const notes20 = parseInt(document.getElementById('denom-20')?.value, 10) || 0;
  const notes10 = parseInt(document.getElementById('denom-10')?.value, 10) || 0;
  const coins = parseFloat(document.getElementById('denom-coins')?.value) || 0;

  // Subtotals
  if (document.getElementById('subtotal-500')) document.getElementById('subtotal-500').textContent = `₹ ${notes500 * 500}`;
  if (document.getElementById('subtotal-200')) document.getElementById('subtotal-200').textContent = `₹ ${notes200 * 200}`;
  if (document.getElementById('subtotal-100')) document.getElementById('subtotal-100').textContent = `₹ ${notes100 * 100}`;
  if (document.getElementById('subtotal-50')) document.getElementById('subtotal-50').textContent = `₹ ${notes50 * 50}`;
  if (document.getElementById('subtotal-20')) document.getElementById('subtotal-20').textContent = `₹ ${notes20 * 20}`;
  if (document.getElementById('subtotal-10')) document.getElementById('subtotal-10').textContent = `₹ ${notes10 * 10}`;

  const totalCounted = (notes500 * 500) + (notes200 * 200) + (notes100 * 100) + (notes50 * 50) + (notes20 * 20) + (notes10 * 10) + coins;

  const elCounted = document.getElementById('drawer-counted-box');
  if (elCounted) elCounted.innerHTML = formatCurrency(totalCounted);
  return totalCounted;
}

async function submitDrawerReconciliation() {
  try {
    const totalCounted = calculateDenominationTotal() || 0;
    const token = sessionStorage.getItem('auth_token') || localStorage.getItem('auth_token');
    const denominations = {
      '500': parseInt(document.getElementById('denom-500')?.value, 10) || 0,
      '200': parseInt(document.getElementById('denom-200')?.value, 10) || 0,
      '100': parseInt(document.getElementById('denom-100')?.value, 10) || 0,
      '50': parseInt(document.getElementById('denom-50')?.value, 10) || 0,
      '20': parseInt(document.getElementById('denom-20')?.value, 10) || 0,
      '10': parseInt(document.getElementById('denom-10')?.value, 10) || 0,
      coins: parseFloat(document.getElementById('denom-coins')?.value) || 0
    };
    const notes = document.getElementById('drawer-notes')?.value || '';

    const res = await fetch('/api/maintenance/drawer/reconcile', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({
        branch: currentBranch,
        denominations,
        notes
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to submit reconciliation');

    const savedCount = (data.log && data.log.counted_balance !== undefined)
      ? (parseFloat(data.log.counted_balance) || 0)
      : totalCounted;
    const elCounted = document.getElementById('drawer-counted-box');
    if (elCounted) elCounted.innerHTML = formatCurrency(savedCount);
    const elDrawer = document.getElementById('kpi-drawer-val');
    if (elDrawer) elDrawer.innerHTML = formatCurrency(savedCount);

    showToast('Daily Cash Drawer Count Saved Successfully', 'success');
    await loadDrawer();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

let currentDrawerLogs = [];

function renderDrawerRecentLogs(logs) {
  if (logs !== undefined) {
    currentDrawerLogs = logs || [];
  }
  const container = document.getElementById('drawer-recent-logs');
  if (!container) return;

  if (!document.getElementById('maint-search-drawer_logs')) {
    container.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-top:22px; margin-bottom:10px; gap:12px; flex-wrap:wrap;">
        <h4 style="font-size:0.88rem; margin:0; color:var(--text-primary); font-weight:700;">
          Recent Drawer Reconciliation Audits <span id="drawer-logs-count-badge" style="font-size:0.75rem; color:var(--text-muted); font-weight:500;"></span>
        </h4>
        <input type="text" class="maint-search-input" id="maint-search-drawer_logs"
          placeholder="🔍 Search audits by cashier, date, status, notes..."
          style="max-width:320px; font-size:0.8rem; padding:6px 12px;">
      </div>
      <div class="maint-table-container">
        <table class="maint-table">
          <thead>
            <tr>
              <th>Date / Time</th>
              <th>Cashier</th>
              <th>Counted Cash</th>
              <th>Notes</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody id="tbody-drawer-recent-logs"></tbody>
        </table>
      </div>
    `;

    const searchInput = document.getElementById('maint-search-drawer_logs');
    if (searchInput) {
      searchInput.addEventListener('input', () => updateDrawerLogsTable());
    }
  }

  updateDrawerLogsTable();
}

function updateDrawerLogsTable() {
  const tbody = document.getElementById('tbody-drawer-recent-logs');
  if (!tbody) return;

  const searchQuery = (document.getElementById('maint-search-drawer_logs')?.value || '').toLowerCase().trim();
  let filtered = currentDrawerLogs;
  if (searchQuery) {
    filtered = filtered.filter(l =>
      (l.cashier && l.cashier.toLowerCase().includes(searchQuery)) ||
      (l.date && l.date.toLowerCase().includes(searchQuery)) ||
      (l.notes && l.notes.toLowerCase().includes(searchQuery)) ||
      (l.difference === 0 ? 'matched zero' : 'flagged discrepancy deficit surplus').includes(searchQuery)
    );
  }

  const countBadge = document.getElementById('drawer-logs-count-badge');
  if (countBadge) {
    countBadge.textContent = `(${filtered.length} of ${currentDrawerLogs.length})`;
  }

  if (filtered.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="5" style="text-align:center; padding:24px; color:var(--text-muted);">
          <div style="font-size:1.6rem; margin-bottom:6px;">🔍</div>
          No cash count logs found matching "${escapeHTML(searchQuery)}".
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = filtered.map(l => `
    <tr>
      <td style="font-weight:600;">${l.date} ${new Date(l.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</td>
      <td>${escapeHTML(l.cashier)}</td>
      <td style="font-weight:700;">${formatCurrency(l.counted_balance)}</td>
      <td style="color:var(--text-muted);">${escapeHTML(l.notes || '—')}</td>
      <td>
        <span class="status-pill status-settled">
          Recorded
        </span>
      </td>
    </tr>
  `).join('');
}

// ─── Create Expense Modal ──────────────────────────────────────────────────
let editingRecordId = null;

function isRecordEditable(r) {
  if (currentUser && (currentUser.role === 'admin' || currentUser.hasAdminPower)) return true;
  if (r && r.is_unlocked === true) return true;
  const refTime = r && (r.created_at || r.date);
  if (!refTime) return false;
  const createdMs = new Date(refTime).getTime();
  if (isNaN(createdMs)) return false;
  return (Date.now() - createdMs) <= 24 * 60 * 60 * 1000;
}

function openCreateModal(preset = {}) {
  const modal = document.getElementById('create-record-modal');
  if (!modal) return;

  editingRecordId = null;
  const headerTitle = modal.querySelector('.maint-modal-header h3');
  if (headerTitle) headerTitle.textContent = '+ Record Maintenance Expense / Claim';
  const submitBtn = document.getElementById('modal-submit-btn');
  if (submitBtn) submitBtn.textContent = 'Save Expense Record';
  const form = document.getElementById('create-record-form');
  if (form) form.reset();

  // Pre-select active subtab
  const subtabSelect = document.getElementById('modal-subtab');
  if (subtabSelect) {
    if (preset.subtab) {
      subtabSelect.value = preset.subtab;
    } else if (activeSubtab === 'petty_cash_drawer') {
      subtabSelect.value = 'petty_vouchers';
    } else {
      subtabSelect.value = activeSubtab;
    }
  }

  // Pre-fill date with today
  const dateInput = document.getElementById('modal-date');
  if (dateInput) dateInput.value = new Date().toISOString().split('T')[0];

  handleModalSubtabChange(preset.category);

  // Clear machine search filter
  const machineSearch = document.getElementById('modal-machine-search');
  if (machineSearch) machineSearch.value = '';
  populateMachineSelect();

  // Populate job tags autocomplete
  populateJobTagsDatalist();

  modal.classList.remove('hidden');
}

function closeCreateModal() {
  const modal = document.getElementById('create-record-modal');
  if (modal) modal.classList.add('hidden');
}

function handleModalCategorySelectChange() {
  const select = document.getElementById('modal-category-select');
  const customInput = document.getElementById('modal-category');
  if (!select || !customInput) return;

  if (select.value === '__custom__') {
    customInput.classList.remove('hidden');
    customInput.value = '';
    customInput.focus();
  } else {
    customInput.classList.add('hidden');
    customInput.value = select.value;
  }
}

function handleModalSubtabChange(presetCategory) {
  const subtab = document.getElementById('modal-subtab')?.value || 'staff_welfare';
  const machineGroup = document.getElementById('modal-machine-group');
  const dgGroup = document.getElementById('modal-dg-group');

  if (machineGroup) machineGroup.classList.toggle('hidden', subtab !== 'machine_upkeep');
  if (dgGroup) dgGroup.classList.toggle('hidden', subtab !== 'facility_utilities');

  const catSelect = document.getElementById('modal-category-select');
  const customInput = document.getElementById('modal-category');
  if (!catSelect || !customInput) return;

  const categories = SUBTAB_CATEGORIES[subtab] || [];
  catSelect.innerHTML = '<option value="">-- Select Expense Category --</option>' +
    categories.map(c => `<option value="${escapeHTML(c.value)}">${escapeHTML(c.label)}</option>`).join('');

  // Determine what to pre-select
  let selectedValue = '';
  if (presetCategory) {
    const match = categories.find(c => c.value.toLowerCase() === presetCategory.toLowerCase());
    if (match) {
      selectedValue = match.value;
    } else {
      selectedValue = '__custom__';
      customInput.value = presetCategory;
    }
  } else if (subtab === 'staff_welfare') {
    // If on staff tab, preselect matching subtab category!
    const staffMap = {
      all: 'Tea, Coffee & Snacks',
      tea_coffee_snacks: 'Tea, Coffee & Snacks',
      meals: 'Meals',
      drinking_water: 'Drinking Water & Maintenance',
      safety_gears: 'Safety Gears',
      first_aid: 'First Aid Kits',
      rents: 'Factory Rent'
    };
    selectedValue = staffMap[activeStaffCategory] || (categories[0] ? categories[0].value : '');
  } else if (categories.length > 0) {
    selectedValue = categories[0].value;
  }

  catSelect.value = selectedValue;

  if (selectedValue === '__custom__') {
    customInput.classList.remove('hidden');
  } else {
    customInput.classList.add('hidden');
    customInput.value = selectedValue;
  }
}

function populateJobTagsDatalist() {
  const datalist = document.getElementById('job-tags-datalist');
  if (!datalist) return;
  const tags = new Set();
  allRecords.forEach(r => {
    if (r.job_tag && r.job_tag.trim()) tags.add(r.job_tag.trim());
  });
  ['General Maintenance', 'Factory Overheads', 'Plant Operations', 'Shopfloor Welfare'].forEach(t => tags.add(t));
  datalist.innerHTML = Array.from(tags).sort().map(t => `<option value="${escapeHTML(t)}">`).join('');
}

async function submitCreateRecord(e) {
  e.preventDefault();
  const btn = document.getElementById('modal-submit-btn');
  btn.disabled = true;
  btn.textContent = 'Saving...';

  try {
    const token = sessionStorage.getItem('auth_token') || localStorage.getItem('auth_token');
    const form = document.getElementById('create-record-form');
    const formData = new FormData(form);
    formData.append('branch', currentBranch);

    // Resolve category from select or custom text input
    const catSelect = document.getElementById('modal-category-select');
    const customInput = document.getElementById('modal-category');
    let finalCategory = '';
    if (catSelect && catSelect.value && catSelect.value !== '__custom__') {
      finalCategory = catSelect.value;
    } else if (customInput && customInput.value) {
      finalCategory = customInput.value.trim();
    }
    if (finalCategory) {
      formData.set('category', finalCategory);
    }

    // If subtab is staff_welfare, map to appropriate staff_category
    const subtabVal = formData.get('subtab');
    if (subtabVal === 'staff_welfare') {
      const chosenOpt = (SUBTAB_CATEGORIES.staff_welfare || []).find(o => o.value === finalCategory);
      if (chosenOpt && chosenOpt.staff_category) {
        formData.set('staff_category', chosenOpt.staff_category);
      } else {
        const catVal = (finalCategory || formData.get('title') || '').toLowerCase();
        if (catVal.includes('rent') || catVal.includes('quarter')) {
          formData.set('staff_category', 'rents');
        } else if (catVal.includes('meal') || catVal.includes('lunch') || catVal.includes('dinner')) {
          formData.set('staff_category', 'meals');
        } else if (catVal.includes('water')) {
          formData.set('staff_category', 'drinking_water');
        } else if (catVal.includes('safety') || catVal.includes('shoe') || catVal.includes('helmet') || catVal.includes('glove')) {
          formData.set('staff_category', 'safety_gears');
        } else if (catVal.includes('first aid') || catVal.includes('bandage') || catVal.includes('medicine')) {
          formData.set('staff_category', 'first_aid');
        } else if (catVal.includes('tea') || catVal.includes('coffee') || catVal.includes('snack')) {
          formData.set('staff_category', 'tea_coffee_snacks');
        } else if (activeStaffCategory && activeStaffCategory !== 'all') {
          formData.set('staff_category', activeStaffCategory);
        } else {
          formData.set('staff_category', 'tea_coffee_snacks');
        }
      }
    }

    // If machine selected, attach name
    const machineSel = document.getElementById('modal-machine-id');
    if (machineSel && machineSel.selectedIndex > 0) {
      const selectedOpt = machineSel.options[machineSel.selectedIndex];
      formData.set('machine_name', selectedOpt.dataset.name || '');
    }

    const isEdit = editingRecordId !== null;
    const url = isEdit ? `/api/maintenance/records/${editingRecordId}` : '/api/maintenance/records';
    const method = isEdit ? 'PUT' : 'POST';

    const res = await fetch(url, {
      method,
      headers: {
        'Authorization': `Bearer ${token}`
      },
      body: formData
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to save expense');

    showToast(isEdit ? 'Expense updated successfully' : 'Expense recorded successfully', 'success');
    editingRecordId = null;
    closeCreateModal();
    form.reset();
    await reloadAllData();
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = editingRecordId !== null ? 'Update Expense Record' : 'Save Expense Record';
  }
}

function editRecord(id) {
  const r = allRecords.find(x => x.id === id);
  if (!r) return;
  if (!isRecordEditable(r)) {
    showToast('Entry is locked (24-hour edit window has expired).', 'error');
    return;
  }

  const modal = document.getElementById('create-record-modal');
  if (!modal) return;

  editingRecordId = r.id;
  const headerTitle = modal.querySelector('.maint-modal-header h3');
  if (headerTitle) headerTitle.textContent = '✏️ Edit Maintenance Expense / Claim';
  const submitBtn = document.getElementById('modal-submit-btn');
  if (submitBtn) submitBtn.textContent = 'Update Expense Record';

  const subtabEl = document.getElementById('modal-subtab');
  if (subtabEl && r.subtab) subtabEl.value = r.subtab;
  const dateEl = document.getElementById('modal-date');
  if (dateEl && r.date) dateEl.value = r.date.split('T')[0];

  handleModalSubtabChange(r.category);

  const titleEl = document.getElementById('modal-title');
  if (titleEl) titleEl.value = r.title || '';
  const payeeEl = document.getElementById('modal-payee');
  if (payeeEl) payeeEl.value = r.payee || '';
  const amtEl = document.getElementById('modal-amount');
  if (amtEl) amtEl.value = r.amount || '';
  const modeEl = document.getElementById('modal-payment-mode');
  if (modeEl && r.payment_mode) modeEl.value = r.payment_mode;
  const jobEl = document.getElementById('modal-job-tag');
  if (jobEl) jobEl.value = r.job_tag || '';
  const vchEl = document.getElementById('modal-voucher-ref');
  if (vchEl) vchEl.value = r.voucher_ref || '';
  const notesEl = document.getElementById('modal-notes');
  if (notesEl) notesEl.value = r.notes || '';

  populateMachineSelect();
  populateJobTagsDatalist();
  modal.classList.remove('hidden');
}

// Window attachments for inline event handlers
window.openCreateModal = openCreateModal;
window.editRecord = editRecord;
window.deleteRecord = deleteRecord;
window.closeCreateModal = closeCreateModal;
window.handleModalSubtabChange = handleModalSubtabChange;
window.handleModalCategorySelectChange = handleModalCategorySelectChange;
window.submitCreateRecord = submitCreateRecord;

async function updateRecordStatus(id, newStatus) {
  try {
    const token = sessionStorage.getItem('auth_token') || localStorage.getItem('auth_token');
    const res = await fetch(`/api/maintenance/records/${id}/status`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({ status: newStatus })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to update status');

    showToast(`Status updated to ${newStatus}`, 'success');
    await reloadAllData();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function deleteRecord(id) {
  if (!confirm('Are you sure you want to delete this expense record?')) return;
  try {
    const token = sessionStorage.getItem('auth_token') || localStorage.getItem('auth_token');
    const res = await fetch(`/api/maintenance/records/${id}`, {
      method: 'DELETE',
      headers: { 'Authorization': `Bearer ${token}` }
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to delete record');

    showToast('Record deleted', 'success');
    await reloadAllData();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// ─── Export to Excel ────────────────────────────────────────────────────────
function exportToExcel() {
  if (!window.XLSX) {
    alert('Excel export library is loading, please try again.');
    return;
  }

  const staffRecs = allRecords.filter(r => r.subtab === 'staff_welfare');
  const pettyRecs = allRecords.filter(r => r.subtab === 'petty_vouchers');
  const facilityRecs = allRecords.filter(r => r.subtab === 'facility_utilities');
  const logisticsRecs = allRecords.filter(r => r.subtab === 'logistics_site');

  const sumAmt = arr => arr.reduce((s, r) => s + (parseFloat(r.amount) || 0), 0);
  const staffSpent = sumAmt(staffRecs);
  const pettySpent = sumAmt(pettyRecs);
  const facilitySpent = sumAmt(facilityRecs);
  const logisticsSpent = sumAmt(logisticsRecs);
  const totalSpent = staffSpent + pettySpent + facilitySpent + logisticsSpent;

  const recentLogs = (drawerData && Array.isArray(drawerData.recent_logs)) ? drawerData.recent_logs : [];
  const closingAmt = (drawerData && drawerData.last_reconcile) ? (parseFloat(drawerData.last_reconcile.counted_balance) || 0) : 0;
  const openingAmt = recentLogs.length > 1
    ? (parseFloat(recentLogs[recentLogs.length - 1].counted_balance) || 0)
    : closingAmt;

  const pct = val => totalSpent > 0 ? Number(((val / totalSpent) * 100).toFixed(2)) : 0;
  const deptBreakdown = [
    ['Staff and Workers', Number(staffSpent.toFixed(2)), pct(staffSpent)],
    ['petty vouchers', Number(pettySpent.toFixed(2)), pct(pettySpent)],
    ['Facility, Utility and power', Number(facilitySpent.toFixed(2)), pct(facilitySpent)],
    ['Logistics', Number(logisticsSpent.toFixed(2)), pct(logisticsSpent)]
  ];
  const topDept = [...deptBreakdown].sort((a, b) => b[1] - a[1])[0];

  const wb = XLSX.utils.book_new();

  // Sheet 1: overview
  const overviewAoa = [
    ['opening amount', 'Closing amount', 'All together spent'],
    [Number(openingAmt.toFixed(2)), Number(closingAmt.toFixed(2)), Number(totalSpent.toFixed(2))],
    [],
    ['Department Spend Summary (Pie Chart Data)', 'Amount Spent (₹)', 'Share (%)'],
    ...deptBreakdown,
    ['Total', Number(totalSpent.toFixed(2)), totalSpent > 0 ? 100 : 0],
    [],
    ['Highest Spending Dept', topDept && topDept[1] > 0 ? `${topDept[0]} (₹${topDept[1].toLocaleString('en-IN')}, ${topDept[2]}%)` : 'No expenses recorded']
  ];
  const wsOverview = XLSX.utils.aoa_to_sheet(overviewAoa);
  wsOverview['!cols'] = [{ wch: 38 }, { wch: 20 }, { wch: 20 }];
  XLSX.utils.book_append_sheet(wb, wsOverview, 'overview');

  // Sheet 2: Staff and Workers
  const staffAoa = [
    ['Date', 'Expense / Item', 'Category', 'Payee / Vendor', 'Allocation', 'Mode', 'Amount (₹)', 'Proof', 'Voucher Ref'],
    ...staffRecs.map(r => [
      r.date || '',
      r.title || '',
      r.category || '',
      r.payee || '',
      r.job_tag || 'Factory General Overhead',
      r.payment_mode || '',
      Number(r.amount) || 0,
      r.proof_file ? 'Yes' : '—',
      r.voucher_ref || ''
    ])
  ];
  const wsStaff = XLSX.utils.aoa_to_sheet(staffAoa);
  wsStaff['!cols'] = [{ wch: 13 }, { wch: 28 }, { wch: 22 }, { wch: 22 }, { wch: 24 }, { wch: 15 }, { wch: 14 }, { wch: 10 }, { wch: 18 }];
  XLSX.utils.book_append_sheet(wb, wsStaff, 'Staff and Workers');

  // Sheet 3: petty vouchers
  const pettyAoa = [
    ['Date', 'Claim Purpose', 'Claimant / Staff', 'Linked Job', 'Mode', 'Claimed Amount', 'Receipt', 'Voucher Ref'],
    ...pettyRecs.map(r => [
      r.date || '',
      r.title || '',
      r.payee || '',
      r.job_tag || 'General Overhead',
      r.payment_mode || '',
      Number(r.amount) || 0,
      r.proof_file ? 'Yes' : '—',
      r.voucher_ref || ''
    ])
  ];
  const wsPetty = XLSX.utils.aoa_to_sheet(pettyAoa);
  wsPetty['!cols'] = [{ wch: 13 }, { wch: 28 }, { wch: 22 }, { wch: 22 }, { wch: 15 }, { wch: 16 }, { wch: 10 }, { wch: 18 }];
  XLSX.utils.book_append_sheet(wb, wsPetty, 'petty vouchers');

  // Sheet 4: Facility, Utility and power
  const facilityAoa = [
    ['Date', 'Utility / Facility Item', 'Utility Provider', 'Allocation', 'Mode', 'Bill Amount', 'Receipt', 'Voucher Ref'],
    ...facilityRecs.map(r => [
      r.date || '',
      r.title || '',
      r.payee || '',
      r.job_tag || 'Plant Infrastructure',
      r.payment_mode || '',
      Number(r.amount) || 0,
      r.proof_file ? 'Yes' : '—',
      r.voucher_ref || ''
    ])
  ];
  const wsFacility = XLSX.utils.aoa_to_sheet(facilityAoa);
  wsFacility['!cols'] = [{ wch: 13 }, { wch: 28 }, { wch: 22 }, { wch: 22 }, { wch: 15 }, { wch: 14 }, { wch: 10 }, { wch: 18 }];
  XLSX.utils.book_append_sheet(wb, wsFacility, 'Facility, Utility and power');

  // Sheet 5: Logistics
  const logisticsAoa = [
    ['Date', 'Delivery / Service', 'Transporter', 'Charged to Job', 'Mode', 'Freight Amount', 'Waybill', 'Voucher Ref'],
    ...logisticsRecs.map(r => [
      r.date || '',
      r.title || '',
      r.payee || '',
      r.job_tag || 'General Transit',
      r.payment_mode || '',
      Number(r.amount) || 0,
      r.proof_file ? 'Yes' : '—',
      r.voucher_ref || ''
    ])
  ];
  const wsLogistics = XLSX.utils.aoa_to_sheet(logisticsAoa);
  wsLogistics['!cols'] = [{ wch: 13 }, { wch: 28 }, { wch: 22 }, { wch: 22 }, { wch: 15 }, { wch: 16 }, { wch: 10 }, { wch: 18 }];
  XLSX.utils.book_append_sheet(wb, wsLogistics, 'Logistics');

  XLSX.writeFile(wb, `CamDuct_${currentBranch}_Operations_Overheads_${currentMonth}_${currentYear}.xlsx`);
}

// ─── Helper Functions ───────────────────────────────────────────────────────
function escapeHTML(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function showToast(msg, type = 'info') {
  let toastContainer = document.getElementById('toast-container');
  if (!toastContainer) {
    toastContainer = document.createElement('div');
    toastContainer.id = 'toast-container';
    toastContainer.className = 'toast-container';
    document.body.appendChild(toastContainer);
  }

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.innerHTML = `<span>${type === 'success' ? '✓' : (type === 'error' ? '⚠' : 'ℹ')}</span> ${escapeHTML(msg)}`;
  toastContainer.appendChild(toast);

  setTimeout(() => {
    toast.classList.add('fade-out');
    setTimeout(() => toast.remove(), 400);
  }, 3500);
}
