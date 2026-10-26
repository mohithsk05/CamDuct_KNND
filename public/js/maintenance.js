/**
 * maintenance.js — CamDuct KNND Maintenance & Overheads Hub
 * Covers 100% of minute operating expenses across 6 dedicated subtabs
 */

let currentUser = null;
let currentBranch = 'maalur';
let activeSubtab = 'staff_welfare';
let activeStaffInnerTab = 'tea_coffee_snacks';
let activeMachineInnerTab = 'registry';

const STAFF_INNER_TABS = ['tea_coffee_snacks', 'meals', 'drinking_water', 'safety_gears', 'first_aid', 'rents'];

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
}

function setupEventListeners() {
  // Back button
  const backBtn = document.getElementById('back-btn');
  if (backBtn) {
    backBtn.addEventListener('click', () => {
      if (currentUser.role === 'admin') window.location.href = `/admin-dashboard.html?branch=${currentBranch}`;
      else if (currentUser.role === 'manager') window.location.href = `/manager-dashboard.html?branch=${currentBranch}`;
      else if (currentUser.role === 'accounts') window.location.href = `/accounts.html?branch=${currentBranch}`;
      else window.location.href = `/dept-dashboard.html?branch=${currentBranch}`;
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
        openCreateModal();
        const subtabSelect = document.getElementById('modal-subtab');
        if (subtabSelect) subtabSelect.value = 'staff_welfare';
        const titleInput = document.getElementById('modal-title');
        if (titleInput) titleInput.value = 'Factory Shed Lease / Rent Payment';
        const catInput = document.getElementById('modal-category');
        if (catInput) catInput.value = 'Factory Rent';
        const payeeInput = document.getElementById('modal-payee');
        if (payeeInput) payeeInput.value = 'Industrial Estate Landlord';
        activeStaffInnerTab = 'rents';
        return;
      }

      if (item === 'labour_quarters_rent') {
        openCreateModal();
        const subtabSelect = document.getElementById('modal-subtab');
        if (subtabSelect) subtabSelect.value = 'staff_welfare';
        const titleInput = document.getElementById('modal-title');
        if (titleInput) titleInput.value = 'Labour Quarters & Worker Residential Rooms Lease';
        const catInput = document.getElementById('modal-category');
        if (catInput) catInput.value = 'Labour Quarters Rent';
        const payeeInput = document.getElementById('modal-payee');
        if (payeeInput) payeeInput.value = 'Quarters Landlord';
        activeStaffInnerTab = 'rents';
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
  STAFF_INNER_TABS.forEach(tab => {
    const searchEl = document.getElementById(`maint-search-${tab}`);
    if (searchEl) {
      searchEl.addEventListener('input', () => renderStaffInnerTable(tab));
    }
  });

  // Configure rates button
  const configRatesBtn = document.getElementById('configure-rates-btn');
  if (configRatesBtn) {
    configRatesBtn.addEventListener('click', openRatesModal);
  }

  // Denomination inputs listener
  const denomContainer = document.getElementById('denomination-container');
  if (denomContainer) {
    denomContainer.addEventListener('input', calculateDenominationTotal);
  }

  // Reconcile Drawer Button
  const reconcileBtn = document.getElementById('submit-reconciliation-btn');
  if (reconcileBtn) {
    reconcileBtn.addEventListener('click', submitDrawerReconciliation);
  }

  // Search input
  const searchInput = document.getElementById('maint-search');
  if (searchInput) {
    searchInput.addEventListener('input', () => {
      renderActiveSubtabTable();
    });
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
  } catch (e) {}

  renderActiveSubtabTable();
}

function switchStaffInnerTab(tabKey) {
  activeStaffInnerTab = tabKey;

  // Toggle active class on inner tab buttons
  document.querySelectorAll('.staff-inner-tab').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.staffTab === tabKey);
  });

  // Show/hide inner panels
  document.querySelectorAll('.staff-inner-panel').forEach(panel => {
    panel.classList.toggle('hidden', panel.id !== `staff-panel-${tabKey}`);
  });

  renderStaffInnerTable(tabKey);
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
      if (elDrawer) elDrawer.innerHTML = formatCurrency(data.expected_balance);

      const elExpected = document.getElementById('drawer-expected-box');
      if (elExpected) elExpected.innerHTML = formatCurrency(data.expected_balance);

      const elFloat = document.getElementById('drawer-float-box');
      if (elFloat) elFloat.innerHTML = formatCurrency(data.opening_float);

      calculateDenominationTotal();
      renderDrawerRecentLogs(data.recent_logs);
    }
  } catch (err) {
    console.error('Error loading drawer data:', err);
  }
}

// ─── Rendering Methods ──────────────────────────────────────────────────────
function renderActiveSubtabTable() {
  // For staff_welfare, use inner tab rendering
  if (activeSubtab === 'staff_welfare') {
    renderAllStaffInnerBadges();
    renderStaffInnerTable(activeStaffInnerTab);
    return;
  }

  // For machine_upkeep, use inner tab rendering (Registry & Ledger)
  if (activeSubtab === 'machine_upkeep') {
    renderMachineBadges();
    if (activeMachineInnerTab === 'registry') {
      renderMachineRegistryTable();
    } else {
      renderMachineLedgerTable();
    }
    return;
  }

  const tbody = document.getElementById(`tbody-${activeSubtab}`);
  if (!tbody) return;

  const searchQuery = (document.getElementById('maint-search')?.value || '').toLowerCase().trim();

  let filtered = allRecords.filter(r => r.subtab === activeSubtab);

  if (searchQuery) {
    filtered = filtered.filter(r => 
      (r.title && r.title.toLowerCase().includes(searchQuery)) ||
      (r.payee && r.payee.toLowerCase().includes(searchQuery)) ||
      (r.category && r.category.toLowerCase().includes(searchQuery)) ||
      (r.job_tag && r.job_tag.toLowerCase().includes(searchQuery)) ||
      (r.voucher_ref && r.voucher_ref.toLowerCase().includes(searchQuery))
    );
  }

  // Update badge counter for active tab
  const badge = document.querySelector(`.maint-subtab-btn[data-subtab="${activeSubtab}"] .subtab-badge`);
  if (badge) badge.textContent = filtered.length;

  renderTableRows(tbody, filtered, activeSubtab);
}

function renderAllStaffInnerBadges() {
  const staffRecords = allRecords.filter(r => r.subtab === 'staff_welfare');
  let totalStaffCount = 0;

  STAFF_INNER_TABS.forEach(tab => {
    const count = staffRecords.filter(r => (r.staff_category || categorizeStaffRecord(r)) === tab).length;
    const badge = document.getElementById(`badge-inner-${tab}`);
    if (badge) badge.textContent = count;
    totalStaffCount += count;
  });

  // Update main Staff & Workers badge
  const mainBadge = document.querySelector('.maint-subtab-btn[data-subtab="staff_welfare"] .subtab-badge');
  if (mainBadge) mainBadge.textContent = totalStaffCount;
}

function categorizeStaffRecord(r) {
  const staffCat = r.staff_category;
  if (staffCat === 'tea_coffee' || staffCat === 'snacks' || staffCat === 'tea_coffee_snacks') return 'tea_coffee_snacks';
  if (staffCat === 'rents') return 'rents';
  if (STAFF_INNER_TABS.includes(staffCat)) return staffCat;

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

function renderStaffInnerTable(tabKey) {
  const tbody = document.getElementById(`tbody-staff-${tabKey}`);
  if (!tbody) return;

  const searchQuery = (document.getElementById(`maint-search-${tabKey}`)?.value || '').toLowerCase().trim();

  let filtered = allRecords.filter(r => {
    if (r.subtab !== 'staff_welfare') return false;
    const cat = r.staff_category || categorizeStaffRecord(r);
    return cat === tabKey;
  });

  if (searchQuery) {
    filtered = filtered.filter(r => 
      (r.title && r.title.toLowerCase().includes(searchQuery)) ||
      (r.payee && r.payee.toLowerCase().includes(searchQuery)) ||
      (r.category && r.category.toLowerCase().includes(searchQuery)) ||
      (r.voucher_ref && r.voucher_ref.toLowerCase().includes(searchQuery))
    );
  }

  // Update inner badge
  const badge = document.getElementById(`badge-inner-${tabKey}`);
  if (badge) badge.textContent = filtered.length;

  const tabLabel = tabKey.replace(/_/g, ' ');
  renderTableRows(tbody, filtered, tabLabel);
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
    const isPending = r.status === 'Pending' || r.status === 'Submitted';
    const canApprove = (currentUser.role === 'admin' || currentUser.role === 'manager' || currentUser.role === 'accounts') && isPending;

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
        <td style="font-weight:600; color:#475569;">${escapeHTML(r.payment_mode)}</td>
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
          <span class="status-pill status-${(r.status || 'pending').toLowerCase()}">
            ${r.status || 'Pending'}
          </span>
        </td>
        <td style="white-space:nowrap; text-align:right;">
          ${canApprove ? `
            <button class="btn btn-primary btn-xs" onclick="updateRecordStatus(${r.id}, 'Approved')" style="padding:2px 8px; font-size:0.72rem; background:#16a34a; border-color:#16a34a;">Approve</button>
            <button class="btn btn-outline btn-xs" onclick="updateRecordStatus(${r.id}, 'Settled')" style="padding:2px 8px; font-size:0.72rem; color:#2563eb; border-color:#2563eb;">Settle</button>
          ` : ''}
          <button class="btn btn-outline btn-xs" onclick="deleteRecord(${r.id})" style="padding:2px 6px; font-size:0.72rem; color:#ef4444; border-color:#fca5a5;" title="Delete Record">✕</button>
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

function populateMachineSelect() {
  const sel = document.getElementById('modal-machine-id');
  if (!sel) return;
  sel.innerHTML = '<option value="">-- None / General Maintenance --</option>' +
    allMachines.map(m => {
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

  const expected = drawerData ? drawerData.expected_balance : 15000;
  const diff = totalCounted - expected;

  const pill = document.getElementById('reconcile-status-pill');
  if (pill) {
    if (diff === 0) {
      pill.className = 'reconcile-pill reconcile-matched';
      pill.innerHTML = `✓ Balanced: Zero Discrepancy (₹ 0.00)`;
    } else if (diff < 0) {
      pill.className = 'reconcile-pill reconcile-discrepancy';
      pill.innerHTML = `⚠ Deficit: Short by ₹ ${Math.abs(diff).toFixed(2)}`;
    } else {
      pill.className = 'reconcile-pill reconcile-discrepancy';
      pill.innerHTML = `⚠ Surplus: Excess by ₹ ${diff.toFixed(2)}`;
    }
  }
}

async function submitDrawerReconciliation() {
  try {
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

    showToast('Daily Cash Drawer Reconciled & Signed Successfully', 'success');
    await loadDrawer();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function renderDrawerRecentLogs(logs) {
  const container = document.getElementById('drawer-recent-logs');
  if (!container || !logs || logs.length === 0) return;

  container.innerHTML = `
    <h4 style="font-size:0.85rem; margin-bottom:8px; color:var(--text-primary);">Recent Drawer Reconciliation Audits</h4>
    <table class="maint-table">
      <thead>
        <tr>
          <th>Date / Time</th>
          <th>Cashier</th>
          <th>Expected</th>
          <th>Counted</th>
          <th>Discrepancy</th>
          <th>Status</th>
        </tr>
      </thead>
      <tbody>
        ${logs.map(l => `
          <tr>
            <td style="font-weight:600;">${l.date} ${new Date(l.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</td>
            <td>${escapeHTML(l.cashier)}</td>
            <td>${formatCurrency(l.expected_balance)}</td>
            <td style="font-weight:700;">${formatCurrency(l.counted_balance)}</td>
            <td style="color:${l.difference === 0 ? '#16a34a' : '#dc2626'}; font-weight:700;">
              ${l.difference === 0 ? '₹ 0.00' : `₹ ${l.difference.toFixed(2)}`}
            </td>
            <td>
              <span class="status-pill status-${l.difference === 0 ? 'settled' : 'rejected'}">
                ${l.difference === 0 ? 'Matched' : 'Flagged'}
              </span>
            </td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;
}

// ─── Create Expense Modal ──────────────────────────────────────────────────
function openCreateModal() {
  const modal = document.getElementById('create-record-modal');
  if (!modal) return;

  // Pre-select active subtab
  const subtabSelect = document.getElementById('modal-subtab');
  if (subtabSelect) subtabSelect.value = activeSubtab;

  // Pre-fill date with today
  const dateInput = document.getElementById('modal-date');
  if (dateInput) dateInput.value = new Date().toISOString().split('T')[0];

  handleModalSubtabChange();
  modal.classList.remove('hidden');
}

function closeCreateModal() {
  const modal = document.getElementById('create-record-modal');
  if (modal) modal.classList.add('hidden');
}

function handleModalSubtabChange() {
  const subtab = document.getElementById('modal-subtab')?.value;
  const machineGroup = document.getElementById('modal-machine-group');
  const dgGroup = document.getElementById('modal-dg-group');

  if (machineGroup) machineGroup.classList.toggle('hidden', subtab !== 'machine_upkeep');
  if (dgGroup) dgGroup.classList.toggle('hidden', subtab !== 'facility_utilities');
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

    // If subtab is staff_welfare, attach the active inner tab as staff_category
    const subtabVal = formData.get('subtab');
    if (subtabVal === 'staff_welfare') {
      const catVal = (formData.get('category') || formData.get('title') || '').toLowerCase();
      if (catVal.includes('rent') || catVal.includes('quarter')) {
        formData.set('staff_category', 'rents');
      } else if (activeStaffInnerTab) {
        formData.set('staff_category', activeStaffInnerTab);
      }
    }

    // If machine selected, attach name
    const machineSel = document.getElementById('modal-machine-id');
    if (machineSel && machineSel.selectedIndex > 0) {
      const selectedOpt = machineSel.options[machineSel.selectedIndex];
      formData.set('machine_name', selectedOpt.dataset.name || '');
    }

    const res = await fetch('/api/maintenance/records', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`
      },
      body: formData
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to save expense');

    showToast('Expense recorded successfully', 'success');
    closeCreateModal();
    form.reset();
    await reloadAllData();
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Save Expense Record';
  }
}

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

  const rows = allRecords.map((r, i) => ({
    'Sl No': i + 1,
    'Branch': r.branch.toUpperCase(),
    'Date': r.date,
    'Subtab / Hub': r.subtab,
    'Category': r.category,
    'Title / Description': r.title,
    'Payee / Vendor': r.payee,
    'Linked Job / Project': r.job_tag,
    'Machine Link': r.machine_name || '—',
    'Payment Mode': r.payment_mode,
    'Amount (₹)': r.amount,
    'Status': r.status,
    'Voucher Ref': r.voucher_ref || '—',
    'Created By': r.created_by
  }));

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Maintenance & Overheads');
  XLSX.writeFile(wb, `CamDuct_${currentBranch}_Maintenance_Overheads_${currentMonth}_${currentYear}.xlsx`);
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
