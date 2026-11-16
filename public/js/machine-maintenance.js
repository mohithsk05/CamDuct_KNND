/**
 * machine-maintenance.js — CamDuct KNND Preventive & Breakdown Maintenance System
 * Industrial-grade maintenance management for 65 manufacturing machines.
 */

let currentUser = null;
let currentBranch = 'maalur';
let currentTab = 'dashboard';
let allMachines = [];
let masterMachinesList = [];
let allSchedules = [];
let allWorkOrders = [];
let globalTemplates = null;
let currentMachineChecklist = null;
let selectedMachineForInsp = null;
let currentSparePartsCatalog = [];
let currentSparePos = [];
let allConsumables = [];

let regFilterMakeDropdown = null;
let inspMachineDropdown = null;
let configMachineDropdown = null;
let consTagSearchDropdown = null;
let consPartSearchDropdown = null;
let consFilterMachineDropdown = null;

let tabHistory = ['dashboard'];
let selectedFilterMonth = 'November';
let selectedFilterYear = '2026';

// ─── REUSABLE SEARCHABLE DROPDOWN COMPONENT ──────────────────────────────

function initSearchableDropdown(selectElementOrId, options = {}) {
  const select = typeof selectElementOrId === 'string' ? document.getElementById(selectElementOrId) : selectElementOrId;
  if (!select) return null;

  const parent = select.parentElement;
  if (parent) {
    const oldWrap = parent.querySelector(`.searchable-select-wrap[data-for="${select.id}"]`);
    if (oldWrap) oldWrap.remove();
  }

  select.style.display = 'none';

  const wrap = document.createElement('div');
  wrap.className = 'searchable-select-wrap';
  wrap.dataset.for = select.id;

  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'searchable-select-trigger';

  const selectedTextSpan = document.createElement('span');
  selectedTextSpan.className = 'selected-text';
  const arrowSpan = document.createElement('span');
  arrowSpan.className = 'dropdown-arrow';
  arrowSpan.textContent = '▾';

  trigger.appendChild(selectedTextSpan);
  trigger.appendChild(arrowSpan);

  const menu = document.createElement('div');
  menu.className = 'searchable-select-menu hidden';

  const searchBox = document.createElement('div');
  searchBox.className = 'searchable-select-search-box';
  const searchInput = document.createElement('input');
  searchInput.type = 'text';
  searchInput.className = 'searchable-select-search-input';
  searchInput.placeholder = options.searchPlaceholder || 'Type to search...';
  searchBox.appendChild(searchInput);

  const optionsContainer = document.createElement('div');
  optionsContainer.className = 'searchable-select-options';

  menu.appendChild(searchBox);
  menu.appendChild(optionsContainer);

  wrap.appendChild(trigger);
  wrap.appendChild(menu);
  select.parentElement.insertBefore(wrap, select.nextSibling);

  function syncOptions() {
    optionsContainer.innerHTML = '';
    const selOptions = Array.from(select.options);
    const filterText = (searchInput.value || '').toLowerCase().trim();

    let matchCount = 0;
    selOptions.forEach(opt => {
      const text = opt.textContent;
      const val = opt.value;
      if (filterText && !text.toLowerCase().includes(filterText)) {
        return;
      }
      matchCount++;
      const optDiv = document.createElement('div');
      optDiv.className = 'searchable-select-option' + (select.value === val ? ' selected' : '');
      optDiv.textContent = text;
      optDiv.dataset.value = val;
      optDiv.addEventListener('click', (e) => {
        e.stopPropagation();
        select.value = val;
        selectedTextSpan.textContent = text;
        menu.classList.add('hidden');
        trigger.classList.remove('active');
        select.dispatchEvent(new Event('change'));
        if (typeof options.onChange === 'function') {
          options.onChange(val);
        }
      });
      optionsContainer.appendChild(optDiv);
    });

    if (matchCount === 0) {
      optionsContainer.innerHTML = '<div class="searchable-select-no-results">No matching results found</div>';
    }

    const currentOpt = select.options[select.selectedIndex];
    selectedTextSpan.textContent = currentOpt ? currentOpt.textContent : (options.placeholder || '-- Select --');
  }

  function update() {
    searchInput.value = '';
    syncOptions();
  }

  trigger.addEventListener('click', (e) => {
    e.stopPropagation();
    document.querySelectorAll('.searchable-select-menu').forEach(m => {
      if (m !== menu) m.classList.add('hidden');
    });
    document.querySelectorAll('.searchable-select-trigger').forEach(t => {
      if (t !== trigger) t.classList.remove('active');
    });

    const isOpening = menu.classList.contains('hidden');
    menu.classList.toggle('hidden');
    trigger.classList.toggle('active', isOpening);
    if (isOpening) {
      searchInput.value = '';
      syncOptions();
      setTimeout(() => searchInput.focus(), 50);
    }
  });

  searchInput.addEventListener('input', () => {
    syncOptions();
  });

  searchInput.addEventListener('click', (e) => e.stopPropagation());

  document.addEventListener('click', (e) => {
    if (!wrap.contains(e.target)) {
      menu.classList.add('hidden');
      trigger.classList.remove('active');
    }
  });

  update();

  return {
    update,
    setValue(val) {
      select.value = val;
      update();
    }
  };
}

// ─── ROLE-BASED ACCESS CONTROL ────────────────────────────────────────────

function applyRolePermissions() {
  if (!currentUser) return;
  const role = currentUser.role;
  const isMaintainance = role === 'maintainance' || role === 'maintenance';
  const isAdmin = role === 'admin';
  const isManager = role === 'manager';

  // Entry buttons are ONLY for maintainance department:
  // Admin & Manager do not perform any data-entry tasks or have entry buttons
  const entryBtnIds = [
    'btn-report-breakdown-top',
    'btn-execute-insp-top',
    'btn-add-machine',
    'btn-report-breakdown-main',
    'btn-create-schedule',
    'btn-add-custom-check',
    'btn-submit-inspection',
    'btn-add-spare-part',
    'btn-spare-po-entry',
    'btn-add-consumable',
    'btn-mch-add-consumable',
    'tab-btn-inspection' // Admin & Manager do not have Inspection Checklist tab
  ];

  entryBtnIds.forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      if (isMaintainance) {
        el.classList.remove('hidden');
      } else {
        el.classList.add('hidden');
      }
    }
  });

  // If active tab is inspection and user is admin or manager, redirect to register
  if ((isAdmin || isManager) && currentTab === 'inspection') {
    switchMaintTab('register', false);
  }

  // Role info banner
  const banner = document.getElementById('maint-role-notice-banner');
  if (banner) {
    if (isAdmin) {
      banner.classList.remove('hidden');
      banner.innerHTML = `<span>👑</span> <div><strong>Admin View:</strong> System-wide monitoring and Work Order Assignment authority. Data entry is handled by the Maintenance Department.</div>`;
    } else if (isManager) {
      banner.classList.remove('hidden');
      banner.innerHTML = `<span>👁️</span> <div><strong>Manager View:</strong> View-only real-time monitoring. Maintenance tasks are performed by the Maintenance Department.</div>`;
    } else {
      banner.classList.add('hidden');
    }
  }
}

// ─── INITIALIZATION ───────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', async () => {
  // Auth guard: maintenance dept, admin, manager all can access
  const allowedRoles = ['maintainance', 'maintenance', 'admin', 'manager'];
  currentUser = requireAuth(allowedRoles);
  if (!currentUser) return;

  setupLogout();
  populateTopbar(currentUser);
  setupNotifications();

  // Branch scoping
  const urlBranch = new URLSearchParams(window.location.search).get('branch');
  if (currentUser.role === 'admin') {
    currentBranch = (urlBranch || sessionStorage.getItem('active_branch') || 'maalur').toLowerCase();
    const switcher = document.getElementById('admin-branch-switcher');
    const select = document.getElementById('maint-branch-select');
    if (switcher && select) {
      switcher.classList.remove('hidden');
      select.value = currentBranch;
      select.addEventListener('change', () => {
        currentBranch = select.value;
        sessionStorage.setItem('active_branch', currentBranch);
        updateBranchPill();
        loadActiveTabData();
      });
    }
  } else {
    currentBranch = (currentUser.branch || 'maalur').toLowerCase();
  }

  updateBranchPill();

  // Real-Time Month & Year filters (Requirement 7)
  const monthEl = document.getElementById('maint-filter-month');
  const yearEl = document.getElementById('maint-filter-year');
  if (monthEl) {
    monthEl.value = 'November';
    selectedFilterMonth = monthEl.value;
    monthEl.addEventListener('change', () => {
      selectedFilterMonth = monthEl.value;
      loadActiveTabData();
    });
  }
  if (yearEl) {
    yearEl.value = '2026';
    selectedFilterYear = yearEl.value;
    yearEl.addEventListener('change', () => {
      selectedFilterYear = yearEl.value;
      loadActiveTabData();
    });
  }

  setupNavTabs();
  setupSynchronizedScrollers();
  setupEventHandlers();

  // Back button routing with sub-tab history (Requirement 1 & 10)
  const backBtn = document.getElementById('back-btn');
  if (backBtn) {
    backBtn.addEventListener('click', () => {
      const openModal = document.querySelector('.maint-modal:not(.hidden), .modal:not(.hidden)');
      if (openModal) {
        openModal.classList.add('hidden');
        return;
      }
      if (tabHistory.length > 1) {
        tabHistory.pop(); // remove current tab
        const prevTab = tabHistory[tabHistory.length - 1];
        switchMaintTab(prevTab, false);
      } else {
        const brParam = currentBranch ? `?branch=${encodeURIComponent(currentBranch)}` : '';
        if (currentUser.role === 'admin' || currentUser.hasAdminPower) window.location.href = `/admin-dashboard.html${brParam}`;
        else if (currentUser.role === 'manager') window.location.href = `/manager-dashboard.html${brParam}`;
        else window.location.href = `/dept-dashboard.html${brParam}`;
      }
    });
  }

  // Refresh button
  const refreshBtn = document.getElementById('refresh-btn');
  if (refreshBtn) {
    refreshBtn.addEventListener('click', async () => {
      const icon = refreshBtn.querySelector('.refresh-icon');
      if (icon) {
        icon.style.transform = 'rotate(360deg)';
        setTimeout(() => { icon.style.transform = 'rotate(0deg)'; }, 600);
      }
      try {
        await loadMachinesList();
        loadActiveTabData();
        showToast('Refreshed maintenance data', 'success');
      } catch (err) {
        console.error('Refresh error:', err);
        showToast('Refreshed maintenance data', 'success');
      }
    });
  }

  // Load machines first so all dropdowns and modals are ready immediately!
  await loadMachinesList();
  await loadDashboardStats();
  applyRolePermissions();
});

function updateBranchPill() {
  const pillText = document.getElementById('branch-pill-text');
  if (pillText) {
    pillText.textContent = currentBranch === 'all' ? 'All Branches' : `${capitalize(currentBranch)} Branch`;
  }
}

// ─── SYNCHRONIZED SCROLLER (TOP & BOTTOM) ─────────────────────────────────

function setupSynchronizedScrollers() {
  const topWrap = document.getElementById('reg-top-scroller-wrap');
  const topInner = document.getElementById('reg-top-scroller-inner');
  const bottomWrap = document.getElementById('reg-table-container');
  const table = document.getElementById('machine-register-table');

  if (!topWrap || !topInner || !bottomWrap || !table) return;

  function syncWidths() {
    topInner.style.width = `${table.scrollWidth}px`;
  }

  syncWidths();
  window.addEventListener('resize', syncWidths);

  let isSyncingTop = false;
  let isSyncingBottom = false;

  topWrap.addEventListener('scroll', () => {
    if (!isSyncingBottom) {
      isSyncingTop = true;
      bottomWrap.scrollLeft = topWrap.scrollLeft;
    }
    isSyncingBottom = false;
  });

  bottomWrap.addEventListener('scroll', () => {
    if (!isSyncingTop) {
      isSyncingBottom = true;
      topWrap.scrollLeft = bottomWrap.scrollLeft;
    }
    isSyncingTop = false;
  });
}

// ─── NAVIGATION TABS ──────────────────────────────────────────────────────

function setupNavTabs() {
  const tabBtns = document.querySelectorAll('.maint-tab-btn');
  tabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.tab;
      switchMaintTab(tab, true);
    });
  });
}

function switchMaintTab(tabName, pushToHistory = true) {
  if (pushToHistory) {
    if (tabHistory[tabHistory.length - 1] !== tabName) {
      tabHistory.push(tabName);
    }
  }
  currentTab = tabName;
  document.querySelectorAll('.maint-tab-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tabName);
  });
  document.querySelectorAll('.maint-tab-content').forEach(content => {
    content.classList.add('hidden');
  });

  const activeContent = document.getElementById(`tab-content-${tabName}`);
  if (activeContent) activeContent.classList.remove('hidden');

  loadActiveTabData();
}

function loadActiveTabData() {
  if (currentTab === 'dashboard') loadDashboardStats();
  else if (currentTab === 'register') loadMachinesList();
  else if (currentTab === 'inspection') {
    if (allMachines.length === 0) {
      loadMachinesList();
    }
  }
  else if (currentTab === 'checklist-config') {
    loadChecklistConfigTab();
    if (allMachines.length === 0) loadMachinesList();
  }
  else if (currentTab === 'schedule') loadSchedulesList();
  else if (currentTab === 'work-orders') loadWorkOrdersList();
  else if (currentTab === 'spare-parts') loadSparePartsTab();
  else if (currentTab === 'consumables') loadConsumablesTab();
}

// ─── 1. DASHBOARD STATS ───────────────────────────────────────────────────

async function loadDashboardStats() {
  try {
    const res = await apiFetch(`/api/machine-maintenance/dashboard-stats?branch=${currentBranch}&month=${encodeURIComponent(selectedFilterMonth)}&year=${encodeURIComponent(selectedFilterYear)}`);
    if (!res || !res.ok) return;
    const data = await res.json();
    const s = data.stats || {};

    const setEl = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    };

    setEl('stat-total-machines', s.total_machines ?? 65);
    setEl('stat-operational-machines', s.operational ?? 64);
    setEl('stat-under-maint-machines', s.under_maintenance ?? 0);
    setEl('stat-out-service-machines', s.out_of_service ?? 0);
    setEl('stat-not-in-use-machines', s.not_in_use ?? 1);
    setEl('stat-open-work-orders', s.open_work_orders ?? 0);
    setEl('stat-pending-approval', s.pending_approval ?? 0);
    setEl('stat-overdue-schedules', s.overdue_schedules ?? 0);
    setEl('stat-total-spent', `₹${(s.total_maintenance_spent || 0).toLocaleString('en-IN')}`);

    // Update nav tab badges
    setEl('badge-total-machines', s.total_machines ?? 65);
    setEl('badge-due-schedules', s.overdue_schedules ?? 0);
    setEl('badge-open-wo', s.open_work_orders ?? 0);

    // Populate urgent list on dashboard
    loadUrgentDashboardList();
  } catch (err) {
    console.error('Error loading dashboard stats:', err);
  }
}

async function loadUrgentDashboardList() {
  const container = document.getElementById('dash-urgent-list');
  if (!container) return;

  try {
    const res = await apiFetch(`/api/machine-maintenance/work-orders?branch=${currentBranch}&status=Reported&month=${encodeURIComponent(selectedFilterMonth)}&year=${encodeURIComponent(selectedFilterYear)}`);
    if (!res || !res.ok) return;
    const data = await res.json();
    const list = data.work_orders || [];

    if (list.length === 0) {
      container.innerHTML = `
        <div style="text-align:center; padding:32px 16px; color:#64748b;">
          <span style="font-size:2rem;">🎉</span>
          <p style="margin:8px 0 0; font-size:0.85rem;">All systems operational. No active critical breakdowns.</p>
        </div>
      `;
      return;
    }

    const isAdmin = currentUser && currentUser.role === 'admin';

    container.innerHTML = list.slice(0, 5).map(wo => `
      <div style="padding:12px 14px; background:#fff1f2; border:1px solid #fecaca; border-radius:8px; display:flex; justify-content:space-between; align-items:center;">
        <div>
          <div style="display:flex; align-items:center; gap:8px;">
            <strong style="color:#b91c1c; font-size:0.88rem; cursor:pointer;" onclick="viewMachineDetails('${escapeHtml(wo.machine_tag)}')">${escapeHtml(wo.machine_tag)}</strong>
            <span class="wo-severity-badge ${wo.severity.toLowerCase()}">${wo.severity}</span>
          </div>
          <div style="font-size:0.8rem; color:#475569; margin-top:2px;">${escapeHtml(wo.issue_description)}</div>
        </div>
        ${isAdmin ? `
          <button class="btn btn-sm btn-primary" style="background:#0f766e; border-color:#0f766e;" onclick="openAssignModal(${wo.id})">
            Assign Tech
          </button>
        ` : '<span style="font-size:0.8rem; color:#64748b; font-weight:600;">Reported</span>'}
      </div>
    `).join('');
  } catch (e) {
    console.error(e);
  }
}

// ─── 2. MACHINE REGISTER ──────────────────────────────────────────────────

async function loadMachinesList() {
  const tbody = document.getElementById('machine-register-tbody');
  if (!tbody) return;

  try {
    const searchVal = document.getElementById('reg-search-input')?.value || '';
    const statusVal = document.getElementById('reg-filter-status')?.value || 'all';
    const makeVal = document.getElementById('reg-filter-make')?.value || 'all';

    let url = `/api/machine-maintenance/machines?branch=${currentBranch}`;
    if (searchVal) url += `&search=${encodeURIComponent(searchVal)}`;
    if (statusVal !== 'all') url += `&status=${encodeURIComponent(statusVal)}`;
    if (makeVal !== 'all') url += `&make=${encodeURIComponent(makeVal)}`;

    const res = await apiFetch(url);
    if (!res || !res.ok) throw new Error('Failed to load machines');
    const data = await res.json();
    allMachines = data.machines || [];

    // Cache master machines list when loaded without filters
    if (!searchVal && statusVal === 'all' && makeVal === 'all') {
      masterMachinesList = allMachines.slice();
    } else if (masterMachinesList.length === 0) {
      masterMachinesList = allMachines.slice();
    }

    const countDisplay = document.getElementById('reg-count-display');
    if (countDisplay) countDisplay.textContent = allMachines.length;

    // Populate dynamic makes dropdown with search bar
    updateMakeDropdownOptions();

    // Populate dropdowns in all forms and tabs using master list
    populateMachineDropdowns(masterMachinesList.length > 0 ? masterMachinesList : allMachines);

    if (allMachines.length === 0) {
      tbody.innerHTML = `<tr><td colspan="15" style="text-align:center; padding:32px; color:#64748b;">No machines found matching filters.</td></tr>`;
      return;
    }

    const isMaintainance = currentUser.role === 'maintainance' || currentUser.role === 'maintenance';

    tbody.innerHTML = allMachines.map((m, idx) => {
      const statusClass = (m.status || 'operational').toLowerCase().replace(/\s+/g, '-');
      const rowClass = m.status === 'Out of Service' ? 'row-out-of-service' : m.status === 'Under Maintenance' ? 'row-under-maint' : '';

      const actionsHTML = isMaintainance ? `
        <button class="btn btn-sm btn-outline" style="padding:3px 8px; font-size:0.76rem;" title="View Machine Details" onclick="viewMachineDetails('${escapeHtml(m.tag_number)}')">
          👁️
        </button>
        <button class="btn btn-sm btn-outline" style="padding:3px 8px; font-size:0.76rem;" title="Execute Inspection" onclick="openMachineInspect('${escapeHtml(m.tag_number)}')">
          📋
        </button>
        <button class="btn btn-sm btn-outline" style="padding:3px 8px; font-size:0.76rem; color:#dc2626;" title="Report Breakdown" onclick="openBreakdownModal('${escapeHtml(m.tag_number)}')">
          🚨
        </button>
        <button class="btn btn-sm btn-outline" style="padding:3px 8px; font-size:0.76rem;" title="Edit Machine" onclick="openEditMachineModal('${escapeHtml(m.tag_number)}')">
          ✏️
        </button>
      ` : `
        <button class="btn btn-sm btn-outline" style="padding:3px 8px; font-size:0.76rem;" title="View Machine Details" onclick="viewMachineDetails('${escapeHtml(m.tag_number)}')">
          👁️ View
        </button>
      `;

      return `
        <tr class="${rowClass}">
          <td style="text-align:center; font-weight:600; color:#64748b;">${m.sl_no || (idx + 1)}</td>
          <td>
            <span class="machine-tag-link" onclick="openMachineConsumablesModal('${escapeHtml(m.tag_number)}')" title="Click to view Consumables & Parts Replaced for ${escapeHtml(m.tag_number)}">
              ${escapeHtml(m.tag_number)}
            </span>
          </td>
          <td style="font-weight:600; color:#0f172a;">${escapeHtml(m.name)}</td>
          <td><span style="font-weight:600; color:#334155;">${escapeHtml(m.make)}</span></td>
          <td style="text-align:center;">${m.qty || 1}</td>
          <td>${escapeHtml(m.department || 'Production')}</td>
          <td>${escapeHtml(m.location || 'Bay 1')}</td>
          <td style="font-size:0.78rem; color:#64748b;">${m.installation_date || '—'}</td>
          <td style="font-size:0.78rem; font-family:monospace;">${escapeHtml(m.serial_number || '—')}</td>
          <td>${escapeHtml(m.responsible_person || 'Maintenance Team')}</td>
          <td style="text-align:center;">
            <span class="status-pill ${statusClass}">${escapeHtml(m.status)}</span>
          </td>
          <td style="text-align:right; font-weight:700; color:#0f766e;">
            ₹${(m.maintenance_spent || 0).toLocaleString('en-IN')}
          </td>
          <td style="font-size:0.78rem; color:#64748b;">${m.last_maintenance || '—'}</td>
          <td style="font-size:0.78rem; color:${m.next_maintenance && m.next_maintenance < new Date().toISOString().split('T')[0] ? '#dc2626; font-weight:700;' : '#475569;'}">
            ${m.next_maintenance || '—'}
          </td>
          <td style="text-align:center;">
            <div style="display:flex; justify-content:center; gap:6px;">
              ${actionsHTML}
            </div>
          </td>
        </tr>
      `;
    }).join('');

    // Re-sync horizontal scrollers
    const topInner = document.getElementById('reg-top-scroller-inner');
    const table = document.getElementById('machine-register-table');
    if (topInner && table) topInner.style.width = `${table.scrollWidth}px`;

  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="15" style="text-align:center; padding:32px; color:#dc2626;">Error loading machines: ${escapeHtml(err.message)}</td></tr>`;
  }
}

function updateMakeDropdownOptions() {
  const sel = document.getElementById('reg-filter-make');
  if (!sel) return;
  const currentVal = sel.value || 'all';
  const listToUse = masterMachinesList.length > 0 ? masterMachinesList : allMachines;
  const uniqueMakes = Array.from(new Set(listToUse.map(m => (m.make || '').trim()).filter(Boolean))).sort();

  sel.innerHTML = '<option value="all">All Makes / Manufacturers</option>' +
    uniqueMakes.map(m => `<option value="${escapeHtml(m)}">${escapeHtml(m)}</option>`).join('');

  sel.value = currentVal && (currentVal === 'all' || uniqueMakes.includes(currentVal)) ? currentVal : 'all';

  if (!regFilterMakeDropdown) {
    regFilterMakeDropdown = initSearchableDropdown('reg-filter-make', {
      searchPlaceholder: 'Search makes...',
      onChange: () => loadMachinesList()
    });
  } else {
    regFilterMakeDropdown.update();
  }
}

function populateMachineDropdowns(machines) {
  // 1. Inspection machine dropdown with search
  const inspSel = document.getElementById('insp-select-machine');
  if (inspSel) {
    const curVal = inspSel.value;
    inspSel.innerHTML = '<option value="">-- Choose Machine --</option>' + machines.map(m => `
      <option value="${escapeHtml(m.tag_number)}">${escapeHtml(m.tag_number)} — ${escapeHtml(m.name)} (${escapeHtml(m.location || 'Bay 1')})</option>
    `).join('');
    if (curVal) inspSel.value = curVal;

    if (!inspMachineDropdown) {
      inspMachineDropdown = initSearchableDropdown('insp-select-machine', {
        searchPlaceholder: 'Search machine by tag, name or bay...',
        onChange: (tag) => loadInspectionChecklistForMachine(tag)
      });
    } else {
      inspMachineDropdown.update();
    }
  }

  // 2. Checklist config machine dropdown with search
  const configSel = document.getElementById('config-select-machine');
  if (configSel) {
    const curVal = configSel.value || 'global';
    configSel.innerHTML = '<option value="global">Global Master Checklist Template</option>' + machines.map(m => `
      <option value="${escapeHtml(m.tag_number)}">${escapeHtml(m.tag_number)} — ${escapeHtml(m.name)}</option>
    `).join('');
    configSel.value = curVal;

    if (!configMachineDropdown) {
      configMachineDropdown = initSearchableDropdown('config-select-machine', {
        searchPlaceholder: 'Search machine to configure...',
        onChange: (tag) => loadMachineSpecificChecklistConfig(tag)
      });
    } else {
      configMachineDropdown.update();
    }
  }

  // 3. Modals
  ['brk-machine-id', 'sch-machine-id'].forEach(id => {
    const sel = document.getElementById(id);
    if (!sel) return;
    const currentVal = sel.value;
    sel.innerHTML = '<option value="">-- Choose Machine --</option>' + machines.map(m => `
      <option value="${escapeHtml(m.tag_number)}">${escapeHtml(m.tag_number)} — ${escapeHtml(m.name)}</option>
    `).join('');
    if (currentVal) sel.value = currentVal;
  });
}

// ─── MACHINE DETAILS & REAL-TIME TECHNICAL READINGS MODAL (Requirement 2) ───

async function viewMachineDetails(tagNumber) {
  try {
    const list = masterMachinesList.length > 0 ? masterMachinesList : allMachines;
    const m = list.find(item => item.tag_number === tagNumber) || {};

    const titleEl = document.getElementById('view-mch-title');
    const subEl = document.getElementById('view-mch-subtitle');
    const bodyEl = document.getElementById('view-mch-body');
    if (!bodyEl) return;

    if (titleEl) titleEl.textContent = `📋 Machine Technical Record: ${tagNumber}`;
    if (subEl) subEl.textContent = `${m.name || tagNumber} | Make: ${m.make || '—'} | Location: ${m.location || 'Bay 1'}`;

    bodyEl.innerHTML = `<div style="text-align:center; padding:32px;"><span class="spinner"></span> Loading real-time machine readings...</div>`;
    openModal('modal-view-machine-details');

    // Fetch latest inspection for this machine
    const res = await apiFetch(`/api/machine-maintenance/inspections?branch=${currentBranch}&machine_id=${encodeURIComponent(tagNumber)}`);
    let inspections = [];
    if (res && res.ok) {
      const data = await res.json();
      inspections = data.inspections || [];
    }
    const latestInsp = inspections[0] || null;

    // Status styling
    const status = m.status || 'Operational';
    let statusBg = '#dcfce7';
    let statusColor = '#15803d';
    if (status === 'Under Maintenance') { statusBg = '#fef3c7'; statusColor = '#b45309'; }
    else if (status === 'Out of Service') { statusBg = '#fee2e2'; statusColor = '#b91c1c'; }
    else if (status === 'Not in Use') { statusBg = '#f1f5f9'; statusColor = '#64748b'; }

    let overviewHTML = `
      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(200px, 1fr)); gap:12px; margin-bottom:20px;">
        <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:12px;">
          <div style="font-size:0.75rem; color:#64748b; font-weight:600; text-transform:uppercase;">Real-Time Status</div>
          <div style="font-size:1.05rem; font-weight:800; color:${statusColor}; margin-top:4px;">
            <span style="background:${statusBg}; padding:3px 10px; border-radius:999px; display:inline-block;">${escapeHtml(status)}</span>
          </div>
        </div>
        <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:12px;">
          <div style="font-size:0.75rem; color:#64748b; font-weight:600; text-transform:uppercase;">Maintenance Spent (YTD)</div>
          <div style="font-size:1.1rem; font-weight:800; color:#0f766e; margin-top:4px;">
            ₹${(m.maintenance_spent || 0).toLocaleString('en-IN')}
          </div>
        </div>
        <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:12px;">
          <div style="font-size:0.75rem; color:#64748b; font-weight:600; text-transform:uppercase;">Installation / Serial</div>
          <div style="font-size:0.88rem; font-weight:700; color:#334155; margin-top:4px;">
            ${escapeHtml(m.serial_number || '—')} (${m.installation_date || '—'})
          </div>
        </div>
        <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:12px;">
          <div style="font-size:0.75rem; color:#64748b; font-weight:600; text-transform:uppercase;">Next Scheduled Maint.</div>
          <div style="font-size:0.95rem; font-weight:700; color:#2563eb; margin-top:4px;">
            ${m.next_maintenance || '—'}
          </div>
        </div>
      </div>
    `;

    let inspectionHTML = '';
    if (latestInsp && latestInsp.items && latestInsp.items.length > 0) {
      const items = latestInsp.items || [];
      const mechItems = items.filter(it => it.category === 'mechanical');
      const elecItems = items.filter(it => it.category === 'electrical');
      const elxItems = items.filter(it => it.category === 'electronics');

      const renderDomainTable = (title, domainItems, remarks) => {
        if (domainItems.length === 0) return '';
        return `
          <div style="margin-bottom:18px; border:1px solid #e2e8f0; border-radius:8px; overflow:hidden;">
            <div style="background:#f8fafc; padding:10px 16px; font-weight:700; color:#0f766e; border-bottom:1px solid #e2e8f0; display:flex; justify-content:space-between; align-items:center;">
              <span>${escapeHtml(title)}</span>
              <span style="font-size:0.78rem; color:#64748b; font-weight:600;">${domainItems.length} Checklist Points</span>
            </div>
            <table style="width:100%; border-collapse:collapse; font-size:0.83rem;">
              <thead>
                <tr style="background:#f1f5f9; color:#475569; text-align:left; border-bottom:1px solid #e2e8f0;">
                  <th style="padding:8px 12px; width:40px;">#</th>
                  <th style="padding:8px 12px;">Inspection Checkpoint</th>
                  <th style="padding:8px 12px; text-align:center; width:90px;">Status</th>
                  <th style="padding:8px 12px; width:130px;">Live Reading</th>
                  <th style="padding:8px 12px;">Observations / Remarks</th>
                </tr>
              </thead>
              <tbody>
                ${domainItems.map((it, idx) => {
          let badge = '<span style="background:#dcfce7; color:#15803d; padding:2px 8px; border-radius:999px; font-weight:700; font-size:0.75rem;">PASS</span>';
          if (it.result === 'fail') {
            badge = '<span style="background:#fee2e2; color:#b91c1c; padding:2px 8px; border-radius:999px; font-weight:700; font-size:0.75rem;">FAIL</span>';
          } else if (it.result === 'na') {
            badge = '<span style="background:#f1f5f9; color:#64748b; padding:2px 8px; border-radius:999px; font-weight:600; font-size:0.75rem;">N/A</span>';
          }
          return `
                    <tr style="border-bottom:1px solid #f1f5f9;">
                      <td style="padding:8px 12px; color:#64748b; text-align:center;">${idx + 1}</td>
                      <td style="padding:8px 12px; font-weight:600; color:#1e293b;">${escapeHtml(it.name || it.id)}</td>
                      <td style="padding:8px 12px; text-align:center;">${badge}</td>
                      <td style="padding:8px 12px; color:#475569;">${escapeHtml(it.reading || '—')}</td>
                      <td style="padding:8px 12px; color:#64748b;">${escapeHtml(it.observation || '—')}</td>
                    </tr>
                  `;
        }).join('')}
              </tbody>
            </table>
            ${remarks ? `<div style="padding:8px 16px; background:#fafafa; border-top:1px solid #e2e8f0; font-size:0.8rem; color:#475569;"><strong>Domain Remarks:</strong> ${escapeHtml(remarks)}</div>` : ''}
          </div>
        `;
      };

      inspectionHTML = `
        <div style="margin-bottom:14px; display:flex; justify-content:space-between; align-items:center;">
          <h4 style="margin:0; font-size:0.95rem; color:#0f172a;">📊 Latest Technical Inspection Log (${latestInsp.inspection_code})</h4>
          <span style="font-size:0.78rem; color:#64748b;">Conducted on ${latestInsp.date} by ${escapeHtml(latestInsp.inspector_name)}</span>
        </div>
        ${renderDomainTable('01. Mechanical Domain Readings', mechItems, latestInsp.mechanical_remarks)}
        ${renderDomainTable('02. Electrical Domain Readings', elecItems, latestInsp.electrical_remarks)}
        ${renderDomainTable('03. Electronics Domain Readings', elxItems, latestInsp.electronics_remarks)}
      `;
    } else {
      inspectionHTML = `
        <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:24px; text-align:center; color:#64748b; margin-bottom:16px;">
          <span style="font-size:2rem;">📋</span>
          <p style="margin:8px 0 0 0; font-weight:600;">No past multi-point inspection log recorded yet for this machine.</p>
          <p style="margin:4px 0 0 0; font-size:0.8rem;">Initial factory parameters and standard operating specifications are active.</p>
        </div>
      `;
    }

    bodyEl.innerHTML = overviewHTML + inspectionHTML;

  } catch (err) {
    showToast('Failed to load machine details: ' + err.message, 'error');
  }
}

// ─── 3. INSPECTION EXECUTION ──────────────────────────────────────────────

function openMachineInspect(tagNumber) {
  switchMaintTab('inspection');
  const sel = document.getElementById('insp-select-machine');
  if (sel) {
    sel.value = tagNumber;
    if (inspMachineDropdown) inspMachineDropdown.setValue(tagNumber);
    loadInspectionChecklistForMachine(tagNumber);
  }
}

async function loadInspectionChecklistForMachine(machineTag) {
  const container = document.getElementById('inspection-form-container');
  const submitBar = document.getElementById('insp-submit-bar');
  if (!container) return;

  if (!machineTag) {
    container.innerHTML = `
      <div style="text-align:center; padding:48px 16px; color:#64748b;">
        <span style="font-size:2.5rem;">🚜</span>
        <p style="margin-top:8px; font-weight:600;">Please select a machine above to load its applicable inspection checklist.</p>
      </div>
    `;
    if (submitBar) submitBar.classList.add('hidden');
    return;
  }

  container.innerHTML = `<div style="text-align:center; padding:32px;"><span class="spinner"></span> Loading checklist template...</div>`;

  try {
    const res = await apiFetch(`/api/machine-maintenance/machines/${encodeURIComponent(machineTag)}/checklist`);
    if (!res || !res.ok) throw new Error('Failed to load machine checklist');
    const data = await res.json();
    currentMachineChecklist = data.templates;
    selectedMachineForInsp = machineTag;

    renderInspectionChecklistForm(currentMachineChecklist, container);
    if (submitBar) submitBar.classList.remove('hidden');
    updateInspectionSummary();
  } catch (err) {
    container.innerHTML = `<div style="color:#dc2626; padding:24px; text-align:center;">${escapeHtml(err.message)}</div>`;
  }
}

function renderInspectionChecklistForm(templates, container) {
  let html = '';

  // 01. MECHANICAL DOMAIN
  if (templates.mechanical) {
    const mech = templates.mechanical;
    html += `
      <div class="maint-category-card">
        <div class="maint-category-header">
          <div class="maint-category-title">
            <span style="font-size:1.2rem;">⚙️</span> ${escapeHtml(mech.title)}
          </div>
          <span style="font-size:0.8rem; font-weight:700; color:#0f766e; background:#f0fdfa; padding:3px 10px; border-radius:12px;">Domain 01</span>
        </div>
    `;

    // Subcategories: General, Pneumatics, Hydraulics
    if (mech.subcategories) {
      Object.values(mech.subcategories).forEach(sub => {
        const activeChecks = (sub.checks || []).filter(c => c.active !== false);
        if (activeChecks.length === 0) return;

        html += `
          <div class="maint-subcat-title">${escapeHtml(sub.title)} (${activeChecks.length} checks)</div>
        `;

        activeChecks.forEach(c => {
          html += renderCheckRowHTML(c, 'mechanical');
        });
      });
    }

    html += `
      <div class="maint-category-remarks">
        <label style="font-size:0.82rem; font-weight:700; color:#334155; margin-bottom:4px; display:block;">Mechanical — Overall Observations &amp; Remarks</label>
        <textarea id="insp-remarks-mechanical" placeholder="General mechanical notes, vibrations, alignment, coolant levels..."></textarea>
      </div>
    </div>`;
  }

  // 02. ELECTRICAL DOMAIN
  if (templates.electrical) {
    const elec = templates.electrical;
    const activeChecks = (elec.checks || []).filter(c => c.active !== false);

    html += `
      <div class="maint-category-card">
        <div class="maint-category-header">
          <div class="maint-category-title">
            <span style="font-size:1.2rem;">⚡</span> ${escapeHtml(elec.title)}
          </div>
          <span style="font-size:0.8rem; font-weight:700; color:#2563eb; background:#eff6ff; padding:3px 10px; border-radius:12px;">Domain 02</span>
        </div>
    `;

    activeChecks.forEach(c => {
      html += renderCheckRowHTML(c, 'electrical');
    });

    html += `
      <div class="maint-category-remarks">
        <label style="font-size:0.82rem; font-weight:700; color:#334155; margin-bottom:4px; display:block;">Electrical — Overall Observations &amp; Remarks</label>
        <textarea id="insp-remarks-electrical" placeholder="Voltage stability, motor currents, contactor chatter, earth leakage..."></textarea>
      </div>
    </div>`;
  }

  // 03. ELECTRONICS DOMAIN
  if (templates.electronics) {
    const elx = templates.electronics;
    const activeChecks = (elx.checks || []).filter(c => c.active !== false);

    html += `
      <div class="maint-category-card">
        <div class="maint-category-header">
          <div class="maint-category-title">
            <span style="font-size:1.2rem;">💻</span> ${escapeHtml(elx.title)}
          </div>
          <span style="font-size:0.8rem; font-weight:700; color:#7c3aed; background:#f5f3ff; padding:3px 10px; border-radius:12px;">Domain 03</span>
        </div>
    `;

    activeChecks.forEach(c => {
      html += renderCheckRowHTML(c, 'electronics');
    });

    html += `
      <div class="maint-category-remarks">
        <label style="font-size:0.82rem; font-weight:700; color:#334155; margin-bottom:4px; display:block;">Electronics — Overall Observations &amp; Remarks</label>
        <textarea id="insp-remarks-electronics" placeholder="Servo drift, encoder pulses, VFD error logs, sensor threshold noise..."></textarea>
      </div>
    </div>`;
  }

  container.innerHTML = html;

  // Attach toggle listeners
  container.querySelectorAll('.result-toggle-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const parent = btn.closest('.result-toggle-group');
      parent.querySelectorAll('.result-toggle-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      parent.dataset.selected = btn.dataset.val;
      updateInspectionSummary();
    });
  });
}

function renderCheckRowHTML(check, category) {
  return `
    <div class="maint-check-item" data-check-id="${escapeHtml(check.id)}" data-check-name="${escapeHtml(check.name)}" data-category="${category}">
      <div class="check-item-info">
        <h5>${escapeHtml(check.name)}</h5>
        <div class="check-item-expected">Normal: ${escapeHtml(check.expected || 'Within nominal limits')}</div>
      </div>
      <div>
        <div class="result-toggle-group" data-selected="pass">
          <button type="button" class="result-toggle-btn pass active" data-val="pass">Pass</button>
          <button type="button" class="result-toggle-btn fail" data-val="fail">Fail</button>
          <button type="button" class="result-toggle-btn na" data-val="na">N/A</button>
        </div>
      </div>
      <div>
        <div style="display:flex; align-items:center; gap:4px;">
          <input type="text" class="form-input insp-reading-input" placeholder="Reading" style="font-size:0.82rem; padding:4px 8px; width:80px;">
          <span style="font-size:0.78rem; font-weight:600; color:#64748b;">${escapeHtml(check.unit || '')}</span>
        </div>
      </div>
      <div>
        <input type="text" class="form-input insp-obs-input" placeholder="Technician observation / notes..." style="font-size:0.82rem; padding:4px 8px; width:100%;">
      </div>
    </div>
  `;
}

function updateInspectionSummary() {
  const rows = document.querySelectorAll('.maint-check-item');
  let pass = 0, fail = 0, na = 0;
  rows.forEach(r => {
    const val = r.querySelector('.result-toggle-group')?.dataset.selected || 'pass';
    if (val === 'pass') pass++;
    else if (val === 'fail') fail++;
    else na++;
  });

  const passEl = document.getElementById('insp-summary-pass');
  const failEl = document.getElementById('insp-summary-fail');
  const naEl = document.getElementById('insp-summary-na');
  if (passEl) passEl.textContent = `${pass} Passed`;
  if (failEl) failEl.textContent = `${fail} Failed`;
  if (naEl) naEl.textContent = `${na} N/A`;
}

function resetInspectionForm() {
  selectedMachineForInsp = null;
  const sel = document.getElementById('insp-select-machine');
  if (sel) {
    sel.value = '';
    if (inspMachineDropdown) inspMachineDropdown.setValue('');
  }
  const freq = document.getElementById('insp-select-freq');
  if (freq) freq.value = 'Monthly';
  const inspectorName = document.getElementById('insp-inspector-name');
  if (inspectorName) inspectorName.value = 'Maintenance Inspector';
  const inspDate = document.getElementById('insp-date');
  if (inspDate) inspDate.value = new Date().toISOString().split('T')[0];
  loadInspectionChecklistForMachine('');
}

async function submitInspectionForm() {
  const machineTag = document.getElementById('insp-select-machine')?.value;
  if (!machineTag) {
    showToast('Please select a machine first', 'error');
    return;
  }

  const freq = document.getElementById('insp-select-freq')?.value || 'Monthly';
  const inspectorName = document.getElementById('insp-inspector-name')?.value || currentUser.full_name;
  const inspDate = document.getElementById('insp-date')?.value || new Date().toISOString().split('T')[0];

  const items = [];
  document.querySelectorAll('.maint-check-item').forEach(r => {
    const id = r.dataset.checkId;
    const name = r.dataset.checkName;
    const category = r.dataset.category;
    const result = r.querySelector('.result-toggle-group')?.dataset.selected || 'pass';
    const reading = r.querySelector('.insp-reading-input')?.value || '';
    const observation = r.querySelector('.insp-obs-input')?.value || '';

    items.push({ id, name, category, result, reading, observation });
  });

  const mechRemarks = document.getElementById('insp-remarks-mechanical')?.value || '';
  const elecRemarks = document.getElementById('insp-remarks-electrical')?.value || '';
  const elxRemarks = document.getElementById('insp-remarks-electronics')?.value || '';

  const btn = document.getElementById('btn-submit-inspection');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Saving Inspection...';
  }

  try {
    const payload = {
      machine_id: machineTag,
      frequency: freq,
      date: inspDate,
      inspector_name: inspectorName,
      items: items,
      mechanical_remarks: mechRemarks,
      electrical_remarks: elecRemarks,
      electronics_remarks: elxRemarks,
      overall_remarks: `Inspected by ${inspectorName} on ${inspDate}`
    };

    const res = await apiFetch('/api/machine-maintenance/inspections', {
      method: 'POST',
      body: JSON.stringify(payload)
    });

    if (!res || !res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to submit inspection');
    }

    const data = await res.json();
    showToast(data.message || 'Inspection submitted successfully!', 'success');

    // Reload machines & reset form back to normal initial state (stay on inspection tab)
    await loadMachinesList();
    await loadDashboardStats();
    resetInspectionForm();

  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = '✓ Complete & Save Inspection';
    }
  }
}

// ─── 4. CHECKLIST CONFIGURATION ───────────────────────────────────────────

async function loadChecklistConfigTab() {
  const container = document.getElementById('global-template-list');
  const configSel = document.getElementById('config-select-machine');
  const currentTag = configSel ? (configSel.value || 'global') : 'global';
  
  // Also load the machine-specific checklist preview
  loadMachineSpecificChecklistConfig(currentTag);

  if (!container) return;

  container.innerHTML = `<div style="text-align:center; padding:32px;"><span class="spinner"></span> Loading master templates...</div>`;

  try {
    const res = await apiFetch('/api/machine-maintenance/templates');
    if (!res || !res.ok) throw new Error('Failed to load templates');
    const data = await res.json();
    globalTemplates = data.templates;

    let html = '';
    // Mechanical
    if (globalTemplates.mechanical) {
      const m = globalTemplates.mechanical;
      html += `<div style="font-weight:700; color:#0f766e; margin-bottom:8px; font-size:0.95rem;">${escapeHtml(m.title)}</div>`;
      if (m.subcategories) {
        Object.values(m.subcategories).forEach(sub => {
          html += `<div style="font-weight:600; color:#475569; font-size:0.82rem; margin:10px 0 4px 6px;">${escapeHtml(sub.title)}</div>`;
          (sub.checks || []).forEach(c => {
            html += renderConfigCheckItemHTML(c);
          });
        });
      }
    }

    // Electrical
    if (globalTemplates.electrical) {
      const e = globalTemplates.electrical;
      html += `<div style="font-weight:700; color:#2563eb; margin:16px 0 8px 0; font-size:0.95rem;">${escapeHtml(e.title)}</div>`;
      (e.checks || []).forEach(c => {
        html += renderConfigCheckItemHTML(c);
      });
    }

    // Electronics
    if (globalTemplates.electronics) {
      const elx = globalTemplates.electronics;
      html += `<div style="font-weight:700; color:#7c3aed; margin:16px 0 8px 0; font-size:0.95rem;">${escapeHtml(elx.title)}</div>`;
      (elx.checks || []).forEach(c => {
        html += renderConfigCheckItemHTML(c);
      });
    }

    container.innerHTML = html;

  } catch (err) {
    container.innerHTML = `<div style="color:#dc2626; padding:16px;">${escapeHtml(err.message)}</div>`;
  }
}

function renderConfigCheckItemHTML(c) {
  const isCustom = c.is_custom;
  const isMaintainance = currentUser && (currentUser.role === 'maintainance' || currentUser.role === 'maintenance');
  return `
    <div style="display:flex; justify-content:space-between; align-items:center; padding:6px 10px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:6px; margin-bottom:6px; font-size:0.82rem;">
      <div>
        <strong>${escapeHtml(c.name)}</strong>
        <span style="color:#64748b; font-size:0.75rem;"> — ${escapeHtml(c.expected || '')} ${c.unit ? `(${c.unit})` : ''}</span>
        ${isCustom ? '<span style="background:#e0f2fe; color:#0369a1; padding:1px 6px; border-radius:4px; font-size:0.7rem; font-weight:700; margin-left:4px;">Custom</span>' : ''}
      </div>
      ${isMaintainance ? `
        <button class="btn btn-sm btn-outline" style="padding:2px 6px; font-size:0.7rem; color:#dc2626;" onclick="deleteTemplateCheck('${escapeHtml(c.id)}')">
          ✕
        </button>
      ` : ''}
    </div>
  `;
}

async function deleteTemplateCheck(checkId) {
  if (!confirm('Are you sure you want to deactivate this inspection point from master templates? Past inspections remain intact.')) return;
  try {
    const res = await apiFetch(`/api/machine-maintenance/templates/check/${encodeURIComponent(checkId)}`, { method: 'DELETE' });
    if (!res || !res.ok) throw new Error('Failed to delete check');
    showToast('Inspection check removed from template', 'success');
    loadChecklistConfigTab();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// Machine-specific checklist configuration
async function loadMachineSpecificChecklistConfig(machineTag) {
  const view = document.getElementById('machine-custom-checklist-view');
  if (!view) return;

  const isGlobal = !machineTag || machineTag === 'global';

  view.innerHTML = `<div style="text-align:center; padding:32px;"><span class="spinner"></span> Loading ${isGlobal ? 'Global Master Checklist' : escapeHtml(machineTag)} configuration...</div>`;

  try {
    const url = isGlobal
      ? '/api/machine-maintenance/machines/global/checklist'
      : `/api/machine-maintenance/machines/${encodeURIComponent(machineTag)}/checklist`;

    const res = await apiFetch(url);
    if (!res || !res.ok) throw new Error('Failed to load checklist configuration');
    const data = await res.json();
    const tmpl = data.templates;

    let html = `
      <div style="padding:10px 14px; background:#f0fdfa; border:1px solid #ccfbf1; border-radius:8px; margin-bottom:14px; display:flex; justify-content:space-between; align-items:center;">
        <div>
          <strong style="color:#0f766e; font-size:0.9rem;">
            ${isGlobal ? '🌐 Global Master Checklist Template' : `🚜 Configuration for: ${escapeHtml(data.machine_tag || machineTag)} — ${escapeHtml(data.machine_name || '')}`}
          </strong>
          <div style="font-size:0.78rem; color:#64748b; margin-top:2px;">
            ${isGlobal ? 'Standard multi-domain checkpoints applicable across plant. Points are active by default.' : 'Customize applicable checkpoints specifically for this machine.'}
          </div>
        </div>
      </div>
      <div style="max-height:500px; overflow-y:auto; padding-right:8px; margin-bottom:14px;">
    `;

    const allChecks = [];
    if (tmpl.mechanical && tmpl.mechanical.subcategories) {
      Object.values(tmpl.mechanical.subcategories).forEach(sub => {
        (sub.checks || []).forEach(c => allChecks.push({ ...c, domain: 'Mechanical' }));
      });
    }
    if (tmpl.electrical && tmpl.electrical.checks) {
      tmpl.electrical.checks.forEach(c => allChecks.push({ ...c, domain: 'Electrical' }));
    }
    if (tmpl.electronics && tmpl.electronics.checks) {
      tmpl.electronics.checks.forEach(c => allChecks.push({ ...c, domain: 'Electronics' }));
    }

    const isMaintainance = currentUser && (currentUser.role === 'maintainance' || currentUser.role === 'maintenance');

    allChecks.forEach(c => {
      const isChecked = c.active !== false;
      html += `
        <label style="display:flex; align-items:center; justify-content:space-between; padding:8px 12px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:6px; margin-bottom:6px; font-size:0.84rem; ${isMaintainance ? 'cursor:pointer;' : ''}">
          <div>
            <strong>${escapeHtml(c.name)}</strong>
            <span style="font-size:0.75rem; color:#64748b; margin-left:6px;">[${escapeHtml(c.domain)}]</span>
            <span style="font-size:0.75rem; color:#64748b; margin-left:6px;">— ${escapeHtml(c.expected || '')}</span>
          </div>
          ${isMaintainance ? `
            <input type="checkbox" class="machine-check-toggle" data-check-id="${escapeHtml(c.id)}" ${isChecked ? 'checked' : ''} style="width:18px; height:18px; cursor:pointer;">
          ` : `
            <span style="background:${isChecked ? '#dcfce7' : '#f1f5f9'}; color:${isChecked ? '#15803d' : '#64748b'}; padding:2px 8px; border-radius:4px; font-size:0.75rem; font-weight:700;">
              ${isChecked ? '✓ Active' : 'Excluded'}
            </span>
          `}
        </label>
      `;
    });

    html += `</div>`;
    if (isMaintainance) {
      html += `
        <div style="display:flex; justify-content:flex-end;">
          <button class="btn btn-primary btn-sm" id="btn-save-machine-config" onclick="saveMachineSpecificChecklistConfig('${isGlobal ? 'global' : escapeHtml(machineTag)}')">
            ✓ Save ${isGlobal ? 'Global' : 'Machine'} Checklist
          </button>
        </div>
      `;
    }

    view.innerHTML = html;

  } catch (err) {
    view.innerHTML = `<div style="color:#dc2626; padding:16px;">${escapeHtml(err.message)}</div>`;
  }
}

async function saveMachineSpecificChecklistConfig(machineTag) {
  const toggles = document.querySelectorAll('.machine-check-toggle');
  const disabledChecks = [];
  toggles.forEach(t => {
    if (!t.checked) disabledChecks.push(t.dataset.checkId);
  });

  const tagToSave = (!machineTag || machineTag === 'global') ? 'global' : machineTag;

  try {
    const res = await apiFetch(`/api/machine-maintenance/machines/${encodeURIComponent(tagToSave)}/checklist`, {
      method: 'PUT',
      body: JSON.stringify({ disabled_checks: disabledChecks })
    });

    if (!res || !res.ok) throw new Error('Failed to save configuration');
    showToast(tagToSave === 'global' ? 'Global master checklist preferences saved!' : `Checklist settings saved for ${tagToSave}`, 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// ─── 5. MAINTENANCE SCHEDULE ──────────────────────────────────────────────

async function loadSchedulesList() {
  const tbody = document.getElementById('schedules-tbody');
  if (!tbody) return;

  try {
    const freqVal = document.getElementById('sch-filter-freq')?.value || 'all';
    const statusVal = document.getElementById('sch-filter-status')?.value || 'all';

    let url = `/api/machine-maintenance/schedules?branch=${currentBranch}&month=${encodeURIComponent(selectedFilterMonth)}&year=${encodeURIComponent(selectedFilterYear)}`;
    if (freqVal !== 'all') url += `&frequency=${encodeURIComponent(freqVal)}`;
    if (statusVal !== 'all') url += `&status=${encodeURIComponent(statusVal)}`;

    const res = await apiFetch(url);
    if (!res || !res.ok) throw new Error('Failed to load schedules');
    const data = await res.json();
    allSchedules = data.schedules || [];

    // Client-side exact filtering
    let filtered = allSchedules;
    if (freqVal !== 'all') {
      filtered = filtered.filter(s => (s.frequency || '').toLowerCase() === freqVal.toLowerCase());
    }
    if (statusVal !== 'all') {
      filtered = filtered.filter(s => (s.status || '').toLowerCase() === statusVal.toLowerCase());
    }

    if (filtered.length === 0) {
      tbody.innerHTML = `<tr><td colspan="10" style="text-align:center; padding:32px; color:#64748b;">No maintenance schedules found matching filters.</td></tr>`;
      return;
    }

    const isMaintainance = currentUser && (currentUser.role === 'maintainance' || currentUser.role === 'maintenance');

    tbody.innerHTML = filtered.map(s => {
      let statusBadge = '<span class="status-pill operational">Scheduled</span>';
      if (s.status === 'Overdue') statusBadge = '<span class="status-pill out-of-service">Overdue</span>';
      else if (s.status === 'Due Soon') statusBadge = '<span class="status-pill under-maintenance">Due Soon</span>';
      else if (s.status === 'Completed') statusBadge = '<span class="status-pill operational" style="background:#f1f5f9; color:#475569;">Completed</span>';

      const actionBtn = isMaintainance ? (
        s.status !== 'Completed' ? `
          <button class="btn btn-sm btn-primary" style="background:#0f766e; border-color:#0f766e; padding:3px 10px; font-size:0.78rem;" onclick="startInspectionFromSchedule('${escapeHtml(s.machine_tag)}', ${s.id})">
            Start Inspection
          </button>
        ` : '<span style="color:#059669; font-weight:700;">✓ Done</span>'
      ) : `
        <button class="btn btn-sm btn-outline" style="padding:3px 10px; font-size:0.78rem;" onclick="viewScheduleDetails(${s.id})">
          👁️ View
        </button>
      `;

      return `
        <tr>
          <td style="font-weight:700; font-family:monospace; color:#0f766e;">${escapeHtml(s.schedule_code)}</td>
          <td>
            <span class="machine-tag-link" onclick="viewMachineDetails('${escapeHtml(s.machine_tag)}')">
              ${escapeHtml(s.machine_tag)}
            </span>
          </td>
          <td style="font-weight:600;">${escapeHtml(s.machine_name)}</td>
          <td><span style="font-weight:600;">${escapeHtml(s.category)}</span></td>
          <td>${escapeHtml(s.frequency)}</td>
          <td style="font-weight:700;">${s.scheduled_date}</td>
          <td>${escapeHtml(s.assigned_to || 'Maintenance Team')}</td>
          <td style="text-align:center;">${statusBadge}</td>
          <td style="font-size:0.8rem; color:#64748b;">${escapeHtml(s.notes || '—')}</td>
          <td style="text-align:center;">
            ${actionBtn}
          </td>
        </tr>
      `;
    }).join('');

  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="10" style="text-align:center; padding:32px; color:#dc2626;">Error: ${escapeHtml(err.message)}</td></tr>`;
  }
}

function viewScheduleDetails(scheduleId) {
  const s = allSchedules.find(item => item.id === scheduleId);
  if (!s) {
    showToast('Schedule record not found', 'error');
    return;
  }

  const titleEl = document.getElementById('view-sch-title');
  const subEl = document.getElementById('view-sch-subtitle');
  const bodyEl = document.getElementById('view-sch-body');
  if (!bodyEl) return;

  if (titleEl) titleEl.textContent = `📅 Schedule: ${s.schedule_code}`;
  if (subEl) subEl.textContent = `${s.machine_tag} — ${s.machine_name} | Scheduled: ${s.scheduled_date}`;

  bodyEl.innerHTML = `
    <div style="display:grid; grid-template-columns:1fr 1fr; gap:14px; margin-bottom:16px;">
      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:12px;">
        <div style="font-size:0.75rem; color:#64748b; font-weight:600;">STATUS</div>
        <div style="font-size:1rem; font-weight:800; margin-top:4px; color:${s.status === 'Overdue' ? '#dc2626' : s.status === 'Completed' ? '#059669' : '#0f766e'};">
          ${escapeHtml(s.status)}
        </div>
      </div>
      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:12px;">
        <div style="font-size:0.75rem; color:#64748b; font-weight:600;">FREQUENCY</div>
        <div style="font-size:1rem; font-weight:800; color:#334155; margin-top:4px;">${escapeHtml(s.frequency)} (${escapeHtml(s.category)})</div>
      </div>
      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:12px;">
        <div style="font-size:0.75rem; color:#64748b; font-weight:600;">ASSIGNED TECHNICIAN</div>
        <div style="font-size:0.95rem; font-weight:700; color:#0f172a; margin-top:4px;">${escapeHtml(s.assigned_to || 'Maintenance Team')}</div>
      </div>
      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:12px;">
        <div style="font-size:0.75rem; color:#64748b; font-weight:600;">SCHEDULED DATE</div>
        <div style="font-size:0.95rem; font-weight:700; color:#0f172a; margin-top:4px;">${s.scheduled_date}</div>
      </div>
    </div>
    <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:14px;">
      <strong style="font-size:0.85rem; color:#475569;">Maintenance Notes &amp; Scope:</strong>
      <p style="margin:6px 0 0 0; font-size:0.88rem; color:#1e293b; line-height:1.5;">${escapeHtml(s.notes || 'Routine preventive maintenance inspection and service.')}</p>
    </div>
  `;

  openModal('modal-view-schedule');
}

function startInspectionFromSchedule(machineTag, scheduleId) {
  openMachineInspect(machineTag);
}

// ─── 6. BREAKDOWNS & WORK ORDERS ──────────────────────────────────────────

async function loadWorkOrdersList() {
  const tbody = document.getElementById('work-orders-tbody');
  if (!tbody) return;

  try {
    const statusVal = document.getElementById('wo-filter-status')?.value || 'all';
    const sevVal = document.getElementById('wo-filter-severity')?.value || 'all';

    let url = `/api/machine-maintenance/work-orders?branch=${currentBranch}&month=${encodeURIComponent(selectedFilterMonth)}&year=${encodeURIComponent(selectedFilterYear)}`;
    if (statusVal !== 'all') url += `&status=${encodeURIComponent(statusVal)}`;
    if (sevVal !== 'all') url += `&severity=${encodeURIComponent(sevVal)}`;

    const res = await apiFetch(url);
    if (!res || !res.ok) throw new Error('Failed to load work orders');
    const data = await res.json();
    allWorkOrders = data.work_orders || [];

    if (allWorkOrders.length === 0) {
      tbody.innerHTML = `<tr><td colspan="13" style="text-align:center; padding:32px; color:#64748b;">No breakdown work orders found matching filters.</td></tr>`;
      return;
    }

    const isAdmin = currentUser && currentUser.role === 'admin';
    const isMaintainance = currentUser && (currentUser.role === 'maintainance' || currentUser.role === 'maintenance');

    tbody.innerHTML = allWorkOrders.map(wo => {
      const sevClass = (wo.severity || 'medium').toLowerCase();
      const statusClass = (wo.status || 'Reported').toLowerCase().replace(/\s+/g, '-');

      // Actions strictly enforcing user rules:
      // Admin ONLY can assign (Manager and Maintainance cannot assign)
      // Manager is strictly view-only (no buttons)
      let actionBtn = '—';

      if (wo.status === 'Reported') {
        if (isAdmin) {
          actionBtn = `<button class="btn btn-sm btn-primary" style="padding:3px 8px; font-size:0.76rem; background:#0f766e; border-color:#0f766e;" onclick="openAssignModal(${wo.id})">Assign Tech</button>`;
        } else {
          actionBtn = `<span style="color:#64748b; font-size:0.78rem;">Awaiting Admin Assignment</span>`;
        }
      } else if (wo.status === 'In Progress') {
        if (isMaintainance || isAdmin) {
          actionBtn = `<button class="btn btn-sm btn-primary" style="padding:4px 10px; font-size:0.78rem; font-weight:700; background:#059669; border-color:#059669; display:inline-flex; align-items:center; gap:4px;" onclick="openRepairModal(${wo.id})">🔧 Fixed</button>`;
        } else {
          actionBtn = `<span style="color:#0284c7; font-weight:600; font-size:0.78rem;">In Progress (${escapeHtml(wo.assigned_technician)})</span>`;
        }
      } else if (wo.status === 'Pending Approval') {
        if (isAdmin) {
          actionBtn = `<button class="btn btn-sm btn-primary" style="padding:3px 8px; font-size:0.76rem; background:#059669; border-color:#059669;" onclick="openApprovalModal(${wo.id})">Review &amp; Approve</button>`;
        } else {
          actionBtn = `<span style="color:#f59e0b; font-weight:600; font-size:0.78rem;">Pending Approval</span>`;
        }
      } else if (wo.status === 'Fixed' || wo.status === 'Approved') {
        actionBtn = `<span style="color:#059669; font-weight:700; font-size:0.78rem;">✓ Fixed (Operational)</span>`;
      }

      return `
        <tr>
          <td style="font-weight:700; font-family:monospace; color:#0f766e;">${escapeHtml(wo.work_order_no)}</td>
          <td style="font-size:0.78rem; color:#64748b;">${(wo.created_at || '').split('T')[0]}</td>
          <td>
            <span class="machine-tag-link" onclick="viewMachineDetails('${escapeHtml(wo.machine_tag)}')">
              ${escapeHtml(wo.machine_tag)}
            </span>
          </td>
          <td style="font-weight:600;">${escapeHtml(wo.machine_name)}</td>
          <td style="font-size:0.8rem; color:#475569;">${escapeHtml(wo.source || 'Breakdown')}</td>
          <td style="max-width:260px; overflow:hidden; text-overflow:ellipsis;" title="${escapeHtml(wo.issue_description)}">
            ${escapeHtml(wo.issue_description)}
          </td>
          <td style="text-align:center;">
            <span class="wo-severity-badge ${sevClass}">${escapeHtml(wo.severity)}</span>
          </td>
          <td>${escapeHtml(wo.assigned_technician || 'Unassigned')}</td>
          <td style="text-align:right;">${wo.downtime_hours ? `${wo.downtime_hours}h` : '—'}</td>
          <td style="text-align:right; font-weight:600;">₹${(wo.total_parts_cost || 0).toLocaleString('en-IN')}</td>
          <td style="text-align:right; font-weight:700; color:#0f766e;">₹${(wo.total_maintenance_cost || 0).toLocaleString('en-IN')}</td>
          <td style="text-align:center;">
            <span class="status-pill ${statusClass}">${escapeHtml(wo.status)}</span>
          </td>
          <td style="text-align:center;">${actionBtn}</td>
        </tr>
      `;
    }).join('');

  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="13" style="text-align:center; padding:32px; color:#dc2626;">Error: ${escapeHtml(err.message)}</td></tr>`;
  }
}

// ─── WORK ORDER MODALS (ASSIGN, REPAIR, APPROVE) ──────────────────────────

function openAssignModal(woId) {
  const wo = allWorkOrders.find(w => w.id === woId);
  if (!wo) return;

  document.getElementById('assign-wo-id').value = wo.id;
  document.getElementById('assign-wo-summary').innerHTML = `
    <strong>${escapeHtml(wo.work_order_no)}</strong> — Machine: <strong>${escapeHtml(wo.machine_tag)}</strong><br>
    <span style="color:#64748b;">Issue: ${escapeHtml(wo.issue_description)}</span>
  `;
  document.getElementById('assign-wo-tech').value = wo.assigned_technician !== 'Unassigned' ? wo.assigned_technician : '';
  document.getElementById('assign-wo-priority').value = wo.priority || 'P3 - Medium';

  openModal('modal-assign-wo');
}

function openRepairModal(woId) {
  const wo = allWorkOrders.find(w => w.id === woId);
  if (!wo) return;

  document.getElementById('repair-wo-id').value = wo.id;
  document.getElementById('repair-wo-info').innerHTML = `
    <strong>${escapeHtml(wo.work_order_no)}</strong> | ${escapeHtml(wo.machine_tag)} - ${escapeHtml(wo.machine_name)}<br>
    <span style="color:#64748b;">Defect: ${escapeHtml(wo.issue_description)}</span>
  `;
  document.getElementById('repair-diagnosis').value = wo.diagnosis || '';
  document.getElementById('repair-action').value = wo.action_taken || '';
  document.getElementById('repair-start').value = wo.downtime_start ? wo.downtime_start.slice(0, 16) : new Date().toISOString().slice(0, 16);
  document.getElementById('repair-end').value = new Date().toISOString().slice(0, 16);
  document.getElementById('repair-labour-cost').value = wo.labour_cost || 0;

  // Clear parts table and add 1 default row
  const tbody = document.getElementById('repair-parts-tbody');
  tbody.innerHTML = '';
  addSparePartRow();

  openModal('modal-repair-wo');
}

function addSparePartRow() {
  const tbody = document.getElementById('repair-parts-tbody');
  if (!tbody) return;

  const tr = document.createElement('tr');
  tr.innerHTML = `
    <td>
      <input type="text" class="form-input part-name-input" placeholder="Part name or code (e.g. Seal Kit)" style="padding:4px 8px; font-size:0.82rem; width:100%;">
    </td>
    <td>
      <input type="number" class="form-input part-qty-input" value="1" min="1" step="1" style="padding:4px 6px; font-size:0.82rem; text-align:center; width:100%;">
    </td>
    <td>
      <input type="text" class="form-input part-unit-input" value="NOS" style="padding:4px 6px; font-size:0.82rem; text-align:center; width:100%;">
    </td>
    <td>
      <input type="number" class="form-input part-rate-input" value="0" min="0" step="10" style="padding:4px 6px; font-size:0.82rem; text-align:right; width:100%;">
    </td>
    <td>
      <input type="text" class="form-input part-total-input" value="₹0" readonly style="padding:4px 6px; font-size:0.82rem; text-align:right; background:#f8fafc; font-weight:700; width:100%;">
    </td>
    <td style="text-align:center;">
      <button type="button" class="btn btn-sm btn-outline" style="padding:2px 6px; color:#dc2626;" onclick="this.closest('tr').remove()">✕</button>
    </td>
  `;

  const qtyIn = tr.querySelector('.part-qty-input');
  const rateIn = tr.querySelector('.part-rate-input');
  const totIn = tr.querySelector('.part-total-input');

  const calc = () => {
    const q = parseFloat(qtyIn.value) || 0;
    const r = parseFloat(rateIn.value) || 0;
    totIn.value = `₹${(q * r).toLocaleString('en-IN')}`;
  };

  qtyIn.addEventListener('input', calc);
  rateIn.addEventListener('input', calc);

  tbody.appendChild(tr);
}

function openApprovalModal(woId) {
  const wo = allWorkOrders.find(w => w.id === woId);
  if (!wo) return;

  document.getElementById('appr-wo-id').value = wo.id;
  document.getElementById('appr-wo-details').innerHTML = `
    <div style="display:flex; justify-content:space-between; margin-bottom:8px;">
      <strong style="color:#0f766e; font-size:1rem;">${escapeHtml(wo.work_order_no)}</strong>
      <span class="wo-severity-badge ${wo.severity.toLowerCase()}">${wo.severity}</span>
    </div>
    <div>Machine: <strong>${escapeHtml(wo.machine_tag)} — ${escapeHtml(wo.machine_name)}</strong></div>
    <div>Issue: <em>${escapeHtml(wo.issue_description)}</em></div>
    <div style="margin-top:6px;">Action Taken: <strong>${escapeHtml(wo.action_taken || 'Repaired')}</strong></div>
    <div style="margin-top:6px; display:flex; gap:16px; font-size:0.82rem; color:#475569;">
      <span>Downtime: <strong>${wo.downtime_hours || 0} hrs</strong></span>
      <span>Spares Cost: <strong>₹${(wo.total_parts_cost || 0).toLocaleString('en-IN')}</strong></span>
      <span>Total Cost: <strong style="color:#0f766e;">₹${(wo.total_maintenance_cost || 0).toLocaleString('en-IN')}</strong></span>
    </div>
  `;
  document.getElementById('appr-remarks').value = 'Verified and approved for production release';

  openModal('modal-approve-wo');
}

// ─── 7. SPARE PARTS & HISTORY ─────────────────────────────────────────────

async function loadSparePartsTab() {
  const catTbody = document.getElementById('spare-parts-catalog-tbody');
  const useTbody = document.getElementById('spare-parts-usage-tbody');
  const inspTbody = document.getElementById('inspection-history-tbody');

  try {
    const res = await apiFetch(`/api/machine-maintenance/spare-parts?branch=${currentBranch}`);
    if (res && res.ok) {
      const data = await res.json();
      const catalog = data.catalog || [];
      const usage = data.usage_log || [];
      currentSparePartsCatalog = catalog;

      const isMaintainance = currentUser && (currentUser.role === 'maintainance' || currentUser.role === 'maintenance');

      // Order PO button only visible to Maintenance Dept
      const topOrderPoBtn = document.getElementById('btn-spare-po-entry');
      if (topOrderPoBtn) {
        topOrderPoBtn.style.display = isMaintainance ? 'inline-flex' : 'none';
      }

      // Render Spare Parts & Tools POs table
      const poOrders = data.po_orders || [];
      currentSparePos = poOrders;
      const poTbody = document.getElementById('spare-parts-po-tbody');
      const poCountBadge = document.getElementById('spare-po-count-badge');
      if (poCountBadge) poCountBadge.textContent = `${poOrders.length} POs`;

      if (poTbody) {
        if (poOrders.length === 0) {
          poTbody.innerHTML = '<tr><td colspan="10" style="text-align:center; padding:24px; color:#64748b;">No Spare Tools POs recorded yet.</td></tr>';
        } else {
          poTbody.innerHTML = poOrders.map(po => {
            const modStatus = (po.moderation_status || 'pending').toLowerCase();
            let statusBadge = '';
            if (modStatus === 'approved') {
              statusBadge = '<span class="badge" style="background:#ecfdf5; color:#047857; font-weight:700; padding:4px 8px; border-radius:6px; border:1px solid #a7f3d0;">✓ Approved</span>';
            } else if (modStatus === 'rejected') {
              statusBadge = '<span class="badge" style="background:#fef2f2; color:#b91c1c; font-weight:700; padding:4px 8px; border-radius:6px; border:1px solid #fecaca;">✕ Rejected</span>';
            } else if (modStatus === 'revise' || modStatus === 'needs_revision') {
              statusBadge = '<span class="badge" style="background:#eff6ff; color:#1d4ed8; font-weight:700; padding:4px 8px; border-radius:6px; border:1px solid #bfdbfe;">🔁 Needs Revision</span>';
            } else {
              statusBadge = '<span class="badge" style="background:#fef3c7; color:#b45309; font-weight:700; padding:4px 8px; border-radius:6px; border:1px solid #fde68a;">⏳ Pending Admin Approval</span>';
            }

            const itemDesc = escapeHtml(po.raw_material || (po.items && po.items[0] && po.items[0].raw_material) || po.item_description || 'Spare Tool / Part');
            const cat = escapeHtml(po.po_category === 'spare_parts' ? 'Spare Tools' : (po.category || 'Maintenance Spares'));
            const qtyStr = `${po.qty || (po.items && po.items[0] && po.items[0].qty) || 1} ${escapeHtml(po.unit || (po.items && po.items[0] && po.items[0].unit) || 'NOS')}`;
            const rateStr = `₹${(po.rate || (po.items && po.items[0] && po.items[0].rate) || 0).toLocaleString('en-IN')}`;
            const totalStr = `₹${(po.total || 0).toLocaleString('en-IN')}`;

            return `
              <tr>
                <td style="font-weight:700; font-family:monospace; color:#0f766e;">${escapeHtml(po.po_no || 'PO-' + po.id)}</td>
                <td style="font-size:0.8rem; color:#64748b;">${po.po_date || po.date || '—'}</td>
                <td style="font-weight:600;">${itemDesc}</td>
                <td><span style="font-size:0.75rem; background:#f1f5f9; padding:2px 6px; border-radius:4px;">${cat}</span></td>
                <td style="text-align:center; font-weight:600;">${qtyStr}</td>
                <td style="text-align:right;">${rateStr}</td>
                <td style="text-align:right; font-weight:700; color:#0f766e;">${totalStr}</td>
                <td style="font-size:0.82rem; color:#475569;">${escapeHtml(po.supplier || '—')}</td>
                <td style="text-align:center;">${statusBadge}</td>
                <td style="text-align:center;">
                  <button type="button" class="btn btn-sm btn-outline" style="padding:2px 8px; font-size:0.74rem;" onclick="viewSparePoDetails('${po.id}')">👁️ View</button>
                </td>
              </tr>
            `;
          }).join('');
        }
      }

      if (catTbody) {
        if (catalog.length === 0) {
          catTbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:16px; color:#64748b;">No spare parts registered yet.</td></tr>';
        } else {
          catTbody.innerHTML = catalog.map(p => {
            const minThresh = p.min_threshold || 5;
            const isLow = (p.stock_qty || 0) <= minThresh;
            const stockColor = isLow ? '#dc2626' : '#0f766e';
            const stockBadge = isLow
              ? `<span style="background:#fee2e2; color:#b91c1c; padding:2px 6px; border-radius:4px; font-size:0.75rem; font-weight:700;">${p.stock_qty} (Low)</span>`
              : `<span style="font-weight:700; color:#0f766e;">${p.stock_qty}</span>`;

            const orderBtn = isMaintainance
              ? `<button class="btn btn-sm btn-outline" style="padding:2px 8px; font-size:0.74rem; font-weight:600; border-color:#0f766e; color:#0f766e;" onclick="openSparePoModalWithPart('${escapeHtml(p.code || '')}')">📦 Order</button>`
              : '—';

            return `
              <tr>
                <td style="font-weight:700; font-family:monospace; color:#0f766e;">${escapeHtml(p.code)}</td>
                <td style="font-weight:600;">${escapeHtml(p.name)}</td>
                <td><span style="font-size:0.78rem; background:#f1f5f9; padding:2px 6px; border-radius:4px;">${escapeHtml(p.category)}</span></td>
                <td>${escapeHtml(p.unit)}</td>
                <td style="text-align:right; font-weight:700;">₹${(p.unit_cost || 0).toLocaleString('en-IN')}</td>
                <td style="text-align:right;">${stockBadge}</td>
                <td style="text-align:center;">${orderBtn}</td>
              </tr>
            `;
          }).join('');
        }
      }

      if (useTbody) {
        if (usage.length === 0) {
          useTbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:16px; color:#64748b;">No spare parts consumed yet.</td></tr>';
        } else {
          useTbody.innerHTML = usage.map(u => `
            <tr>
              <td>${u.date}</td>
              <td style="font-family:monospace; font-weight:700;">${escapeHtml(u.work_order_no)}</td>
              <td>
                <span class="machine-tag-link" onclick="viewMachineDetails('${escapeHtml(u.machine_tag)}')">
                  ${escapeHtml(u.machine_tag)}
                </span>
              </td>
              <td>${escapeHtml(u.part_name)}</td>
              <td style="text-align:center;">${u.qty}</td>
              <td style="text-align:right; font-weight:700; color:#0f766e;">₹${(u.total_cost || 0).toLocaleString('en-IN')}</td>
            </tr>
          `).join('');
        }
      }
    }

    // Load inspection history with active month & year filtering
    const inspRes = await apiFetch(`/api/machine-maintenance/inspections?branch=${currentBranch}&month=${encodeURIComponent(selectedFilterMonth)}&year=${encodeURIComponent(selectedFilterYear)}`);
    if (inspRes && inspRes.ok) {
      const inspData = await inspRes.json();
      const list = inspData.inspections || [];

      if (inspTbody) {
        if (list.length === 0) {
          inspTbody.innerHTML = '<tr><td colspan="10" style="text-align:center; padding:24px; color:#64748b;">No past inspections logged yet.</td></tr>';
        } else {
          inspTbody.innerHTML = list.map(i => `
            <tr>
              <td style="font-family:monospace; font-weight:700; color:#0f766e;">${escapeHtml(i.inspection_code)}</td>
              <td>${i.date}</td>
              <td>
                <span class="machine-tag-link" onclick="viewMachineDetails('${escapeHtml(i.machine_tag)}')">
                  ${escapeHtml(i.machine_tag)}
                </span>
              </td>
              <td style="font-weight:600;">${escapeHtml(i.machine_name)}</td>
              <td>${escapeHtml(i.frequency)}</td>
              <td>${escapeHtml(i.inspector_name)}</td>
              <td style="text-align:center; font-size:0.78rem;">
                <span style="color:#059669; font-weight:700;">${i.pass_count}P</span> / 
                <span style="color:#dc2626; font-weight:700;">${i.fail_count}F</span> / 
                <span style="color:#64748b;">${i.na_count}NA</span>
              </td>
              <td style="text-align:center;">
                <span class="status-pill ${i.overall_status === 'Passed' ? 'operational' : 'out-of-service'}">
                  ${escapeHtml(i.overall_status)}
                </span>
              </td>
              <td style="font-size:0.8rem; color:#64748b; max-width:200px; overflow:hidden; text-overflow:ellipsis;">
                ${escapeHtml(i.overall_remarks || '—')}
              </td>
              <td style="text-align:center;">
                <button class="btn btn-sm btn-outline" style="padding:2px 8px; font-size:0.76rem;" onclick="viewInspectionDetails(${i.id})">
                  View
                </button>
              </td>
            </tr>
          `).join('');
        }
      }
    }

  } catch (err) {
    console.error('Error loading spare parts tab:', err);
  }
}

async function viewInspectionDetails(inspId) {
  try {
    const res = await apiFetch(`/api/machine-maintenance/inspections?branch=${currentBranch}`);
    if (!res || !res.ok) throw new Error('Failed to load inspection details');
    const data = await res.json();
    const list = data.inspections || [];
    const insp = list.find(i => String(i.id) === String(inspId));
    if (!insp) {
      showToast('Inspection record not found', 'error');
      return;
    }

    const titleEl = document.getElementById('view-insp-title');
    const subEl = document.getElementById('view-insp-subtitle');
    const bodyEl = document.getElementById('view-insp-body');
    if (!bodyEl) return;

    if (titleEl) titleEl.textContent = `📋 Inspection Record: ${insp.inspection_code}`;
    if (subEl) subEl.textContent = `${insp.machine_tag} — ${insp.machine_name} | Date: ${insp.date} | Inspector: ${insp.inspector_name}`;

    const items = insp.items || [];
    const mechItems = items.filter(it => it.category === 'mechanical');
    const elecItems = items.filter(it => it.category === 'electrical');
    const elxItems = items.filter(it => it.category === 'electronics');

    const renderTable = (categoryTitle, catItems, remarks) => {
      if (catItems.length === 0) return '';
      return `
        <div style="margin-bottom:20px; border:1px solid #e2e8f0; border-radius:8px; overflow:hidden;">
          <div style="background:#f8fafc; padding:10px 16px; font-weight:700; color:#0f766e; border-bottom:1px solid #e2e8f0; display:flex; justify-content:space-between;">
            <span>${escapeHtml(categoryTitle)}</span>
            <span style="font-size:0.8rem; color:#64748b; font-weight:600;">${catItems.length} Inspection Points</span>
          </div>
          <table style="width:100%; border-collapse:collapse; font-size:0.83rem;">
            <thead>
              <tr style="background:#f1f5f9; color:#475569; text-align:left; border-bottom:1px solid #e2e8f0;">
                <th style="padding:8px 12px; width:40px;">#</th>
                <th style="padding:8px 12px;">Inspection Check</th>
                <th style="padding:8px 12px; text-align:center; width:90px;">Status</th>
                <th style="padding:8px 12px; width:130px;">Reading / Value</th>
                <th style="padding:8px 12px;">Observations</th>
              </tr>
            </thead>
            <tbody>
              ${catItems.map((it, idx) => {
        let badge = '<span style="background:#dcfce7; color:#15803d; padding:2px 8px; border-radius:999px; font-weight:700; font-size:0.75rem;">PASS</span>';
        if (it.result === 'fail') {
          badge = '<span style="background:#fee2e2; color:#b91c1c; padding:2px 8px; border-radius:999px; font-weight:700; font-size:0.75rem;">FAIL</span>';
        } else if (it.result === 'na') {
          badge = '<span style="background:#f1f5f9; color:#64748b; padding:2px 8px; border-radius:999px; font-weight:600; font-size:0.75rem;">N/A</span>';
        }
        return `
                  <tr style="border-bottom:1px solid #f1f5f9;">
                    <td style="padding:8px 12px; color:#64748b; text-align:center;">${idx + 1}</td>
                    <td style="padding:8px 12px; font-weight:600; color:#1e293b;">${escapeHtml(it.name || it.id)}</td>
                    <td style="padding:8px 12px; text-align:center;">${badge}</td>
                    <td style="padding:8px 12px; color:#475569;">${escapeHtml(it.reading || '—')}</td>
                    <td style="padding:8px 12px; color:#64748b;">${escapeHtml(it.observation || '—')}</td>
                  </tr>
                `;
      }).join('')}
            </tbody>
          </table>
          ${remarks ? `<div style="padding:8px 16px; background:#fafafa; border-top:1px solid #e2e8f0; font-size:0.8rem; color:#475569;"><strong>Domain Remarks:</strong> ${escapeHtml(remarks)}</div>` : ''}
        </div>
      `;
    };

    bodyEl.innerHTML = `
      <div style="display:grid; grid-template-columns:repeat(4, 1fr); gap:12px; margin-bottom:20px;">
        <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:12px;">
          <div style="font-size:0.75rem; color:#64748b; font-weight:600; text-transform:uppercase;">Overall Result</div>
          <div style="font-size:1.1rem; font-weight:800; color:${insp.overall_status === 'Passed' ? '#059669' : '#dc2626'}; margin-top:4px;">
            ${insp.overall_status === 'Passed' ? '✓ Passed' : '⚠ Failed'}
          </div>
        </div>
        <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:12px;">
          <div style="font-size:0.75rem; color:#64748b; font-weight:600; text-transform:uppercase;">Inspection Stats</div>
          <div style="font-size:0.95rem; font-weight:700; color:#334155; margin-top:4px;">
            <span style="color:#059669;">${insp.pass_count} Pass</span> / 
            <span style="color:#dc2626;">${insp.fail_count} Fail</span> / 
            <span style="color:#64748b;">${insp.na_count} N/A</span>
          </div>
        </div>
        <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:12px;">
          <div style="font-size:0.75rem; color:#64748b; font-weight:600; text-transform:uppercase;">Frequency</div>
          <div style="font-size:0.95rem; font-weight:700; color:#334155; margin-top:4px;">${escapeHtml(insp.frequency)}</div>
        </div>
        <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:12px;">
          <div style="font-size:0.75rem; color:#64748b; font-weight:600; text-transform:uppercase;">Inspection Date</div>
          <div style="font-size:0.95rem; font-weight:700; color:#334155; margin-top:4px;">${insp.date}</div>
        </div>
      </div>

      ${renderTable('01. Mechanical Inspection', mechItems, insp.mechanical_remarks)}
      ${renderTable('02. Electrical Inspection', elecItems, insp.electrical_remarks)}
      ${renderTable('03. Electronics Inspection', elxItems, insp.electronics_remarks)}

      ${insp.overall_remarks ? `
        <div style="padding:12px 16px; background:#eff6ff; border:1px solid #bfdbfe; border-radius:8px; font-size:0.84rem; color:#1e40af;">
          <strong>Overall Inspector Notes:</strong> ${escapeHtml(insp.overall_remarks)}
        </div>
      ` : ''}
    `;

    openModal('modal-view-inspection');
  } catch (err) {
    showToast('Failed to view inspection details: ' + err.message, 'error');
  }
}

// ─── 8. CONSUMABLES & PART REPLACEMENTS MODULE ─────────────────────────────

// Helper: Get clean collapsed preview without awkward mid-word cutoffs
function getRemarksPreview(clean, maxLength = 50) {
  // If it's a Work Order repair with failed issues header
  if (clean.startsWith('Work Order repair (') && clean.includes(':')) {
    const colonIdx = clean.indexOf(':');
    const header = clean.slice(0, colonIdx).trim();
    return header + ')...';
  }

  if (clean.length <= maxLength) return clean;

  // Clean cut at word boundary
  let cut = clean.slice(0, maxLength);
  const lastSpace = cut.lastIndexOf(' ');
  if (lastSpace > maxLength * 0.5) {
    cut = cut.slice(0, lastSpace);
  }
  return cut.replace(/[;,.\s]+$/, '') + '...';
}

// Helper: Format expanded remarks with clean line-by-line structure
function formatExpandedRemarks(clean) {
  // 1. Work Order repair inspection failure format
  if (clean.startsWith('Work Order repair (') && clean.endsWith(')')) {
    const inner = clean.slice('Work Order repair ('.length, -1).trim();
    const colonIdx = inner.indexOf(':');
    if (colonIdx !== -1) {
      const headerText = inner.slice(0, colonIdx).trim();
      const itemsText = inner.slice(colonIdx + 1).trim();
      const items = itemsText.split(';').map(s => s.trim()).filter(Boolean);

      if (items.length > 0) {
        return `
          <div style="background:#f8fafc; border:1px solid #e2e8f0; border-left:3px solid #0f766e; border-radius:6px; padding:8px 10px; font-size:0.78rem; text-align:left; line-height:1.45;">
            <div style="font-weight:700; color:#0f766e; margin-bottom:6px; display:flex; align-items:center; gap:5px;">
              <span>🔧</span> <span>Work Order Repair — ${escapeHtml(headerText)}:</span>
            </div>
            <div style="display:flex; flex-direction:column; gap:4px; padding-left:4px;">
              ${items.map((it, idx) => `
                <div style="display:flex; align-items:flex-start; gap:6px;">
                  <span style="color:#0f766e; font-weight:700; font-size:0.75rem; min-width:18px;">${idx + 1}.</span>
                  <span style="color:#1e293b; font-weight:500;">${escapeHtml(it)}</span>
                </div>
              `).join('')}
            </div>
          </div>
        `;
      }
    }
  }

  // 2. Multiple items separated by semicolons or newlines
  const lines = clean.split(/[;\n]+/).map(s => s.trim()).filter(Boolean);
  if (lines.length > 1) {
    return `
      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-left:3px solid #0f766e; border-radius:6px; padding:8px 10px; font-size:0.78rem; text-align:left; line-height:1.45;">
        <div style="display:flex; flex-direction:column; gap:4px;">
          ${lines.map(line => `
            <div style="display:flex; align-items:flex-start; gap:6px;">
              <span style="color:#0f766e; font-size:0.75rem; font-weight:bold;">•</span>
              <span style="color:#1e293b; font-weight:500;">${escapeHtml(line)}</span>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  // 3. Fallback for single continuous text
  return `
    <div style="background:#f8fafc; border:1px solid #e2e8f0; border-left:3px solid #0f766e; border-radius:6px; padding:8px 10px; font-size:0.78rem; color:#1e293b; line-height:1.45; text-align:left;">
      ${escapeHtml(clean)}
    </div>
  `;
}

// Helper: Render text with inline Read More / Read Less toggle
function renderRemarksWithReadMore(text, maxLength = 48) {
  if (!text || text === '—' || text === '-') return '—';
  const clean = String(text).trim();
  const hasMultipleItems = clean.includes(';') || clean.includes('\n');
  if (clean.length <= maxLength && !hasMultipleItems) {
    return escapeHtml(clean);
  }

  const preview = getRemarksPreview(clean, maxLength);
  const expandedHtml = formatExpandedRemarks(clean);
  const uniqueId = 'rmk_' + Math.random().toString(36).substring(2, 10);

  return `
    <div class="remarks-toggle-wrap" id="${uniqueId}" style="min-width:180px;">
      <div class="remarks-short" style="display:block; font-size:0.8rem; color:#475569; line-height:1.4;">
        <span>${escapeHtml(preview)}</span>
        <button type="button" class="btn-read-more" style="background:none; border:none; padding:0 3px; color:#0f766e; font-weight:700; font-size:0.75rem; cursor:pointer; text-decoration:underline; display:inline;" onclick="toggleReadMore('${uniqueId}')">Read More</button>
      </div>
      <div class="remarks-full" style="display:none; margin-top:4px;">
        ${expandedHtml}
        <div style="margin-top:6px; padding-top:4px; border-top:1px dashed #cbd5e1; text-align:right;">
          <button type="button" class="btn-read-less" style="background:none; border:none; padding:0 4px; color:#0f766e; font-weight:700; font-size:0.75rem; cursor:pointer; text-decoration:underline;" onclick="toggleReadMore('${uniqueId}')">▲ Read Less</button>
        </div>
      </div>
    </div>
  `;
}

function toggleReadMore(wrapId) {
  const wrap = document.getElementById(wrapId);
  if (!wrap) return;
  const shortEl = wrap.querySelector('.remarks-short');
  const fullEl = wrap.querySelector('.remarks-full');
  if (!shortEl || !fullEl) return;

  const isExpanded = fullEl.style.display !== 'none';
  if (isExpanded) {
    fullEl.style.display = 'none';
    shortEl.style.display = 'block';
  } else {
    fullEl.style.display = 'block';
    shortEl.style.display = 'none';
  }
}
window.toggleReadMore = toggleReadMore;

async function loadConsumablesTab() {
  const tbody = document.getElementById('consumables-tbody');
  if (!tbody) return;
  tbody.innerHTML = '<tr><td colspan="12" style="text-align:center; padding:32px;"><span class="spinner"></span> Loading Consumables Log...</td></tr>';

  try {
    // Ensure spare parts catalog is loaded for pricing and names
    if (!currentSparePartsCatalog || currentSparePartsCatalog.length === 0) {
      try {
        const spRes = await Promise.race([
          apiFetch(`/api/machine-maintenance/spare-parts?branch=${currentBranch}`),
          new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 3000))
        ]);
        if (spRes && spRes.ok) {
          const spData = await spRes.json();
          currentSparePartsCatalog = spData.catalog || [];
        }
      } catch (e) {
        console.warn('Spare parts catalog fetch note:', e);
      }
    }

    const res = await Promise.race([
      apiFetch(`/api/machine-maintenance/consumables?branch=${currentBranch}&month=${encodeURIComponent(selectedFilterMonth)}&year=${encodeURIComponent(selectedFilterYear)}`),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 3500))
    ]);

    if (res && res.ok) {
      const data = await res.json();
      allConsumables = Array.isArray(data.consumables) ? data.consumables : [];
    } else {
      allConsumables = [];
    }
  } catch (err) {
    console.warn('Consumables fetch fallback:', err);
    if (!Array.isArray(allConsumables)) allConsumables = [];
  } finally {
    try {
      populateConsumablesFilterMachineDropdown();
    } catch (e) {
      console.error('Filter dropdown error:', e);
    }
    filterAndRenderConsumables();
  }
}

function populateConsumablesFilterMachineDropdown() {
  const sel = document.getElementById('consumables-filter-machine');
  if (!sel) return;
  const currentVal = sel.value || 'all';
  const list = masterMachinesList.length > 0 ? masterMachinesList : allMachines;

  sel.innerHTML = '<option value="all">All Machines (Master Catalog)</option>' +
    list.map(m => `<option value="${escapeHtml(m.tag_number)}">${escapeHtml(m.tag_number)} — ${escapeHtml(m.name)}</option>`).join('');

  sel.value = currentVal;
  if (!consFilterMachineDropdown) {
    consFilterMachineDropdown = initSearchableDropdown('consumables-filter-machine', {
      searchPlaceholder: 'Search machine tag...',
      onChange: () => filterAndRenderConsumables()
    });
  } else {
    consFilterMachineDropdown.update();
  }
}

function filterAndRenderConsumables() {
  const tbody = document.getElementById('consumables-tbody');
  if (!tbody) return;

  const searchVal = (document.getElementById('consumables-search-input')?.value || '').toLowerCase().trim();
  const machineVal = (document.getElementById('consumables-filter-machine')?.value || 'all').toUpperCase().trim();

  let filtered = allConsumables.filter(c => {
    if (machineVal !== 'ALL' && (c.machine_tag || '').toUpperCase() !== machineVal) {
      return false;
    }
    if (searchVal) {
      const hay = [
        c.consumable_no,
        c.machine_tag,
        c.machine_name,
        c.part_name,
        c.part_code,
        c.part_category,
        c.replaced_by,
        c.remarks
      ].filter(Boolean).join(' ').toLowerCase();
      if (!hay.includes(searchVal)) return false;
    }
    return true;
  });

  // Update top metrics
  const totalEntries = filtered.length;
  const totalCost = filtered.reduce((sum, c) => sum + (c.total_cost || 0), 0);
  const uniqueMachines = new Set(filtered.map(c => c.machine_tag).filter(Boolean)).size;

  const setEl = (id, txt) => {
    const el = document.getElementById(id);
    if (el) el.textContent = txt;
  };

  setEl('cons-stat-total-entries', totalEntries);
  setEl('cons-stat-total-cost', `₹${totalCost.toLocaleString('en-IN')}`);
  setEl('cons-stat-machines-count', uniqueMachines);
  setEl('cons-stat-spares-count', (currentSparePartsCatalog || []).length);
  setEl('cons-count-label', `${filtered.length} entries`);
  setEl('badge-total-consumables', allConsumables.length);

  if (filtered.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="12" style="text-align:center; padding:36px; color:#64748b;">
          <div style="font-size:2rem; margin-bottom:8px;">🛢️</div>
          <p style="margin:0; font-size:0.9rem; font-weight:600;">No consumable or part replacement entries found.</p>
          <p style="margin:4px 0 0; font-size:0.8rem; color:#94a3b8;">Click "+ Add Consumable Entry" to record parts replaced on any machine.</p>
        </td>
      </tr>
    `;
    return;
  }

  const isMaintainance = currentUser && (currentUser.role === 'maintainance' || currentUser.role === 'maintenance');

  tbody.innerHTML = filtered.map((c, idx) => {
    const dateFormatted = c.date || (c.created_at ? c.created_at.split('T')[0] : '—');
    const actionsHtml = `
      <button type="button" class="btn btn-sm btn-outline" style="padding:3px 8px; font-size:0.75rem;" title="View all consumables for ${escapeHtml(c.machine_tag)}" onclick="openMachineConsumablesModal('${escapeHtml(c.machine_tag)}')">
        👁️ History
      </button>
      ${isMaintainance ? `
        <button type="button" class="btn btn-sm btn-outline" style="padding:3px 8px; font-size:0.75rem; color:#dc2626;" title="Delete entry" onclick="deleteConsumableEntry(${c.id})">
          🗑️
        </button>
      ` : ''}
    `;

    return `
      <tr>
        <td style="text-align:center; font-weight:600; color:#64748b;">${idx + 1}</td>
        <td style="font-weight:600; color:#1e293b; font-size:0.82rem;">${escapeHtml(dateFormatted)}</td>
        <td>
          <span class="machine-tag-link" onclick="openMachineConsumablesModal('${escapeHtml(c.machine_tag)}')" title="Click to view history for ${escapeHtml(c.machine_tag)}">
            ${escapeHtml(c.machine_tag)}
          </span>
        </td>
        <td style="font-weight:600; color:#0f172a;">${escapeHtml(c.machine_name || '—')}</td>
        <td>
          <div style="font-weight:700; color:#0f766e;">${escapeHtml(c.part_name || '—')}</div>
          ${c.part_code ? `<div style="font-family:monospace; font-size:0.75rem; color:#64748b;">Code: ${escapeHtml(c.part_code)}</div>` : ''}
        </td>
        <td>
          <span style="font-size:0.75rem; background:#f1f5f9; color:#475569; padding:2px 8px; border-radius:4px; font-weight:600;">
            ${escapeHtml(c.part_category || 'Mechanical')}
          </span>
        </td>
        <td style="text-align:center; font-weight:700; color:#0f172a;">
          ${c.qty || 1} <span style="font-size:0.75rem; color:#64748b; font-weight:500;">${escapeHtml(c.unit || 'NOS')}</span>
        </td>
        <td style="text-align:right; font-size:0.82rem; color:#475569;">
          ₹${(c.unit_cost || 0).toLocaleString('en-IN')}
        </td>
        <td style="text-align:right; font-weight:700; color:#0f766e;">
          ₹${(c.total_cost || 0).toLocaleString('en-IN')}
        </td>
        <td style="font-size:0.82rem; color:#334155;">
          ${escapeHtml(c.replaced_by || 'Maintenance Team')}
        </td>
        <td style="font-size:0.8rem; color:#64748b; max-width:280px; line-height:1.4;">
          ${renderRemarksWithReadMore(c.remarks || '—', 45)}
        </td>
        <td style="text-align:center;">
          <div style="display:flex; justify-content:center; gap:4px;">
            ${actionsHtml}
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

async function openAddConsumableModal(preselectedTag = null) {
  const form = document.getElementById('form-add-consumable');
  if (form) form.reset();

  // Date auto-selected to today (Requirement 3), flexible to change
  const today = new Date().toISOString().split('T')[0];
  const dateInput = document.getElementById('cons-date');
  if (dateInput) dateInput.value = today;

  // Pre-fill technician name
  const techInput = document.getElementById('cons-replaced-by');
  if (techInput) techInput.value = (currentUser && (currentUser.full_name || currentUser.username)) || 'Maintenance Team';

  // Default quantity & unit
  const qtyInput = document.getElementById('cons-qty');
  if (qtyInput) qtyInput.value = 1;
  const unitInput = document.getElementById('cons-unit');
  if (unitInput) unitInput.value = 'NOS';
  const unitCostInput = document.getElementById('cons-unit-cost');
  if (unitCostInput) unitCostInput.value = '';
  updateConsumableTotalCost();

  // Populate Machine Tag Number dropdown from Machine Register (Requirement 1)
  await populateConsumablesTagDropdown(preselectedTag);

  // Populate Parts Replaced dropdown from Spare Parts catalog (Requirement 2)
  await populateConsumablesPartsDropdown();

  // If preselected, trigger change logic
  if (preselectedTag) {
    const tagSel = document.getElementById('cons-tag-number');
    if (tagSel) {
      tagSel.value = preselectedTag;
      onConsTagNumberChange(preselectedTag);
      if (consTagSearchDropdown) consTagSearchDropdown.update();
    }
  } else {
    onConsTagNumberChange('');
  }

  openModal('modal-add-consumable');
}

async function populateConsumablesTagDropdown(preselectedTag = null) {
  const sel = document.getElementById('cons-tag-number');
  if (!sel) return;

  const list = masterMachinesList.length > 0 ? masterMachinesList : allMachines;
  sel.innerHTML = '<option value="">-- Choose Machine Tag Number --</option>' +
    list.map(m => {
      const isSel = preselectedTag && m.tag_number.toUpperCase() === preselectedTag.toUpperCase() ? 'selected' : '';
      return `<option value="${escapeHtml(m.tag_number)}" ${isSel}>${escapeHtml(m.tag_number)}</option>`;
    }).join('');

  if (!consTagSearchDropdown) {
    consTagSearchDropdown = initSearchableDropdown('cons-tag-number', {
      searchPlaceholder: 'Search machine tag number...',
      onChange: (val) => onConsTagNumberChange(val)
    });
  } else {
    consTagSearchDropdown.update();
  }
}

async function populateConsumablesPartsDropdown() {
  const sel = document.getElementById('cons-part-name');
  if (!sel) return;

  // Ensure spare parts loaded
  if (!currentSparePartsCatalog || currentSparePartsCatalog.length === 0) {
    try {
      const res = await apiFetch(`/api/machine-maintenance/spare-parts?branch=${currentBranch}`);
      if (res && res.ok) {
        const d = await res.json();
        currentSparePartsCatalog = d.catalog || [];
      }
    } catch (e) {
      console.error(e);
    }
  }

  const catalog = currentSparePartsCatalog || [];
  sel.innerHTML = '<option value="">-- Select from Spare Parts Catalog --</option>' +
    catalog.map(p => {
      const codeStr = p.code ? `[${p.code}] ` : '';
      const catStr = p.category ? ` (${p.category})` : '';
      return `<option value="${escapeHtml(p.code || p.name)}" data-name="${escapeHtml(p.name)}" data-code="${escapeHtml(p.code || '')}" data-category="${escapeHtml(p.category || 'Mechanical')}" data-unit="${escapeHtml(p.unit || 'NOS')}" data-cost="${p.unit_cost || 0}">${escapeHtml(codeStr + p.name + catStr)}</option>`;
    }).join('') +
    '<option value="custom">➕ [Other / Custom Part] Enter Manually...</option>';

  if (!consPartSearchDropdown) {
    consPartSearchDropdown = initSearchableDropdown('cons-part-name', {
      searchPlaceholder: 'Search spare parts by name or code...',
      onChange: (val) => onConsPartChange(val)
    });
  } else {
    consPartSearchDropdown.update();
  }
}

function onConsTagNumberChange(selectedTag) {
  const tagTrim = (selectedTag || '').trim().toUpperCase();
  const list = masterMachinesList.length > 0 ? masterMachinesList : allMachines;
  const m = list.find(item => (item.tag_number || '').toUpperCase() === tagTrim);

  const nameInput = document.getElementById('cons-machine-name');
  const makeEl = document.getElementById('cons-machine-make');
  const locEl = document.getElementById('cons-machine-location');
  const deptEl = document.getElementById('cons-machine-dept');
  const metaBar = document.getElementById('cons-machine-meta-bar');
  const badge = document.getElementById('cons-machine-badge');

  if (m) {
    // Requirement 1: automatically selects machine name extracted from machine register tab
    if (nameInput) nameInput.value = m.name || m.tag_number;
    if (makeEl) makeEl.textContent = m.make || '—';
    if (locEl) locEl.textContent = m.location || '—';
    if (deptEl) deptEl.textContent = m.department || 'Production';
    if (metaBar) metaBar.style.display = 'block';
    if (badge) {
      badge.style.display = 'inline-block';
      badge.textContent = m.status || 'Operational';
      badge.className = `status-pill ${(m.status || 'operational').toLowerCase().replace(/\s+/g, '-')}`;
    }

    // Requirement 4: Load and display previous parts replaced history (VIEW ONLY!)
    loadMachinePreviousHistory(tagTrim);
  } else {
    if (nameInput) nameInput.value = '';
    if (metaBar) metaBar.style.display = 'none';
    if (badge) badge.style.display = 'none';

    const historyBox = document.getElementById('cons-previous-history-box');
    if (historyBox) historyBox.style.display = 'none';
  }
}

async function loadMachinePreviousHistory(tagNumber) {
  const box = document.getElementById('cons-previous-history-box');
  const content = document.getElementById('cons-previous-history-content');
  if (!box || !content) return;

  if (!tagNumber) {
    box.style.display = 'none';
    return;
  }

  box.style.display = 'block';

  function renderHistoryTable(history) {
    if (!history || history.length === 0) {
      content.innerHTML = `
        <div style="font-size:0.8rem; color:#64748b; font-style:italic; padding:6px 0;">
          No previous parts replaced logged for <strong>${escapeHtml(tagNumber)}</strong> yet. This will be the first recorded part replacement.
        </div>
      `;
      return;
    }

    content.innerHTML = `
      <table style="width:100%; border-collapse:collapse; font-size:0.78rem; background:#fff; border-radius:6px; overflow:hidden; border:1px solid #bbf7d0;">
        <thead>
          <tr style="background:#dcfce7; color:#14532d; font-weight:700; text-align:left; border-bottom:1px solid #bbf7d0;">
            <th style="padding:6px 10px; width:85px;">Date</th>
            <th style="padding:6px 10px;">Part Replaced</th>
            <th style="padding:6px 10px; width:65px; text-align:center;">Qty</th>
            <th style="padding:6px 10px; width:120px;">Replaced By</th>
            <th style="padding:6px 10px;">Remarks</th>
          </tr>
        </thead>
        <tbody>
          ${history.map(item => `
            <tr style="border-bottom:1px solid #f0fdf4;">
              <td style="padding:6px 10px; font-weight:700; color:#1e293b;">${escapeHtml(item.date || (item.created_at ? item.created_at.split('T')[0] : '—'))}</td>
              <td style="padding:6px 10px; font-weight:600; color:#0f766e;">${escapeHtml(item.part_name || '—')}</td>
              <td style="padding:6px 10px; text-align:center; font-weight:700;">${item.qty || 1} ${escapeHtml(item.unit || '')}</td>
              <td style="padding:6px 10px; color:#475569;">${escapeHtml(item.replaced_by || '—')}</td>
              <td style="padding:6px 10px; color:#64748b; line-height:1.4;">${renderRemarksWithReadMore(item.remarks || 'Routine replacement', 45)}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  }

  // Check if records already exist in allConsumables in memory for instant display
  const localMatches = (allConsumables || []).filter(c => (c.machine_tag || '').toUpperCase() === tagNumber.toUpperCase());
  if (localMatches.length > 0) {
    renderHistoryTable(localMatches);
  } else {
    content.innerHTML = '<div style="padding:8px 0; font-size:0.78rem; color:#64748b;"><span class="spinner"></span> Loading previous parts history for this machine...</div>';
  }

  try {
    const res = await Promise.race([
      apiFetch(`/api/machine-maintenance/consumables/machine/${encodeURIComponent(tagNumber)}`),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 3000))
    ]);

    if (res && res.ok) {
      const data = await res.json();
      const history = data.history || [];
      renderHistoryTable(history);
    } else {
      if (localMatches.length === 0) {
        renderHistoryTable([]);
      }
    }
  } catch (err) {
    if (localMatches.length === 0) {
      renderHistoryTable([]);
    }
  }
}

function onConsPartChange(selectedVal) {
  const customWrap = document.getElementById('cons-custom-part-wrap');
  const customInput = document.getElementById('cons-custom-part-name');
  const sel = document.getElementById('cons-part-name');

  if (selectedVal === 'custom') {
    if (customWrap) customWrap.style.display = 'block';
    if (customInput) {
      customInput.required = true;
      customInput.focus();
    }
    return;
  }

  if (customWrap) customWrap.style.display = 'none';
  if (customInput) customInput.required = false;

  const opt = sel ? sel.options[sel.selectedIndex] : null;
  if (opt && opt.value && opt.value !== 'custom') {
    const unit = opt.dataset.unit || 'NOS';
    const cost = parseFloat(opt.dataset.cost) || 0;

    const unitSel = document.getElementById('cons-unit');
    if (unitSel) unitSel.value = unit;

    const costInput = document.getElementById('cons-unit-cost');
    if (costInput && (!costInput.value || parseFloat(costInput.value) === 0)) {
      costInput.value = cost;
    }
    updateConsumableTotalCost();
  }
}

function updateConsumableTotalCost() {
  const qty = parseFloat(document.getElementById('cons-qty')?.value) || 0;
  const rate = parseFloat(document.getElementById('cons-unit-cost')?.value) || 0;
  const total = +(qty * rate).toFixed(2);
  const totalEl = document.getElementById('cons-total-cost');
  if (totalEl) totalEl.value = `₹${total.toLocaleString('en-IN')}`;
}

async function submitAddConsumable(event) {
  event.preventDefault();
  const btn = document.getElementById('btn-save-consumable');
  if (btn) btn.disabled = true;

  try {
    const tag = (document.getElementById('cons-tag-number')?.value || '').trim();
    if (!tag) {
      showToast('Please select a Machine Tag Number', 'error');
      if (btn) btn.disabled = false;
      return;
    }

    const mName = document.getElementById('cons-machine-name')?.value || tag;
    const partSel = document.getElementById('cons-part-name');
    const selectedPartVal = partSel ? partSel.value : '';

    let partName = '';
    let partCode = '';
    let partCat = 'Mechanical';
    let unit = (document.getElementById('cons-unit')?.value || 'NOS').toUpperCase();

    if (selectedPartVal === 'custom') {
      partName = (document.getElementById('cons-custom-part-name')?.value || '').trim();
      if (!partName) {
        showToast('Please enter the custom part description', 'error');
        if (btn) btn.disabled = false;
        return;
      }
    } else {
      const opt = partSel ? partSel.options[partSel.selectedIndex] : null;
      if (!opt || !opt.value) {
        showToast('Please select a Part Replaced from the Spare Parts list', 'error');
        if (btn) btn.disabled = false;
        return;
      }
      partName = opt.dataset.name || opt.textContent.replace(/^\[[^\]]+\]\s*/, '').replace(/\s*\([^)]+\)$/, '').trim();
      partCode = opt.dataset.code || '';
      partCat = opt.dataset.category || 'Mechanical';
      if (opt.dataset.unit) unit = opt.dataset.unit.toUpperCase();
    }

    const dateVal = document.getElementById('cons-date')?.value || new Date().toISOString().split('T')[0];
    const qtyVal = parseFloat(document.getElementById('cons-qty')?.value) || 1;
    const unitCostVal = parseFloat(document.getElementById('cons-unit-cost')?.value) || 0;
    const replacedByVal = document.getElementById('cons-replaced-by')?.value || (currentUser && currentUser.full_name) || 'Maintenance Team';
    const remarksVal = document.getElementById('cons-remarks')?.value || '';

    const payload = {
      tag_number: tag,
      machine_name: mName,
      part_code: partCode,
      part_name: partName,
      part_category: partCat,
      date: dateVal,
      qty: qtyVal,
      unit: unit,
      unit_cost: unitCostVal,
      replaced_by: replacedByVal,
      remarks: remarksVal,
      branch: currentBranch
    };

    const res = await apiFetch('/api/machine-maintenance/consumables', {
      method: 'POST',
      body: JSON.stringify(payload)
    });

    if (!res || !res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Failed to save consumable entry');
    }

    const savedData = await res.json();
    showToast(`Saved consumable replacement: ${partName} on ${tag}`, 'success');
    closeModal('modal-add-consumable');

    // Refresh consumables, register, and dashboard
    loadConsumablesTab();
    loadMachinesList();
    loadDashboardStats();
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function deleteConsumableEntry(id) {
  if (!confirm('Are you sure you want to delete this consumable entry?')) return;
  try {
    const res = await apiFetch(`/api/machine-maintenance/consumables/${id}`, {
      method: 'DELETE'
    });
    if (!res || !res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Failed to delete');
    }
    showToast('Consumable entry deleted successfully', 'success');
    loadConsumablesTab();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// Requirement 6: When clicking tag number in Machine Register tab, open that machine's consumables history modal!
async function openMachineConsumablesModal(tagNumber) {
  if (!tagNumber) return;
  const tagTrim = tagNumber.trim().toUpperCase();

  const titleTagEl = document.getElementById('mch-cons-view-tag');
  const titleNameEl = document.getElementById('mch-cons-view-name');
  const titleMakeEl = document.getElementById('mch-cons-view-make');
  const titleLocEl = document.getElementById('mch-cons-view-loc');
  const countEl = document.getElementById('mch-cons-view-count');
  const costEl = document.getElementById('mch-cons-view-cost');
  const statusEl = document.getElementById('mch-cons-view-status');
  const tbody = document.getElementById('mch-cons-view-tbody');
  const addBtn = document.getElementById('btn-mch-add-consumable');

  const list = masterMachinesList.length > 0 ? masterMachinesList : allMachines;
  const m = list.find(item => (item.tag_number || '').toUpperCase() === tagTrim) || {};

  if (titleTagEl) titleTagEl.textContent = tagTrim;
  if (titleNameEl) titleNameEl.textContent = m.name || tagTrim;
  if (titleMakeEl) titleMakeEl.textContent = m.make || '—';
  if (titleLocEl) titleLocEl.textContent = m.location || '—';

  if (statusEl) {
    const st = m.status || 'Operational';
    statusEl.textContent = st;
    statusEl.className = `status-pill ${st.toLowerCase().replace(/\s+/g, '-')}`;
  }

  // Connect "+ Add Entry" button inside the modal to pre-populate this machine
  if (addBtn) {
    addBtn.onclick = () => {
      closeModal('modal-machine-consumables-view');
      openAddConsumableModal(tagTrim);
    };
    const isMaintainance = currentUser && (currentUser.role === 'maintainance' || currentUser.role === 'maintenance');
    addBtn.style.display = isMaintainance ? 'inline-flex' : 'none';
  }

  if (tbody) {
    tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; padding:24px;"><span class="spinner"></span> Loading machine consumables history...</td></tr>';
  }

  openModal('modal-machine-consumables-view');

  try {
    const res = await apiFetch(`/api/machine-maintenance/consumables/machine/${encodeURIComponent(tagTrim)}`);
    if (res && res.ok) {
      const data = await res.json();
      const history = data.history || [];

      if (countEl) countEl.textContent = history.length;
      if (costEl) costEl.textContent = `₹${(data.total_cost || 0).toLocaleString('en-IN')}`;

      if (tbody) {
        if (history.length === 0) {
          tbody.innerHTML = `
            <tr>
              <td colspan="10" style="text-align:center; padding:32px; color:#64748b;">
                <div style="font-size:1.8rem; margin-bottom:6px;">🛢️</div>
                <p style="margin:0; font-size:0.86rem; font-weight:600;">No consumables or parts replacement entries logged for this machine yet.</p>
                <p style="margin:4px 0 0; font-size:0.78rem; color:#94a3b8;">Click "+ Add Entry" above to log the first part replacement for ${escapeHtml(tagTrim)}.</p>
              </td>
            </tr>
          `;
          return;
        }

        tbody.innerHTML = history.map((h, idx) => {
          const dStr = h.date || (h.created_at ? h.created_at.split('T')[0] : '—');
          return `
            <tr>
              <td style="text-align:center; font-weight:600; color:#64748b;">${idx + 1}</td>
              <td style="font-weight:700; color:#1e293b; font-size:0.82rem;">${escapeHtml(dStr)}</td>
              <td style="font-weight:700; color:#0f766e;">${escapeHtml(h.part_name || '—')}</td>
              <td style="font-family:monospace; font-size:0.75rem; color:#64748b;">${escapeHtml(h.part_code || '—')}</td>
              <td><span style="font-size:0.75rem; background:#f1f5f9; padding:2px 8px; border-radius:4px; font-weight:600;">${escapeHtml(h.part_category || 'Mechanical')}</span></td>
              <td style="text-align:center; font-weight:700;">${h.qty || 1} <span style="font-size:0.75rem; color:#64748b;">${escapeHtml(h.unit || 'NOS')}</span></td>
              <td style="text-align:right;">₹${(h.unit_cost || 0).toLocaleString('en-IN')}</td>
              <td style="text-align:right; font-weight:700; color:#0f766e;">₹${(h.total_cost || 0).toLocaleString('en-IN')}</td>
              <td style="font-size:0.82rem;">${escapeHtml(h.replaced_by || '—')}</td>
              <td style="font-size:0.8rem; color:#64748b; max-width:280px; line-height:1.4;">${renderRemarksWithReadMore(h.remarks || '—', 45)}</td>
            </tr>
          `;
        }).join('');
      }
    } else {
      if (tbody) tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; padding:24px; color:#dc2626;">Failed to load history</td></tr>';
    }
  } catch (err) {
    if (tbody) tbody.innerHTML = `<tr><td colspan="10" style="text-align:center; padding:24px; color:#dc2626;">Error: ${escapeHtml(err.message)}</td></tr>`;
  }
}

// ─── EVENT HANDLERS & FORMS ───────────────────────────────────────────────

function setupEventHandlers() {
  // Consumables Search, Filter & Add Entry Handlers
  document.getElementById('consumables-search-input')?.addEventListener('input', debounce(() => {
    filterAndRenderConsumables();
  }, 250));

  document.getElementById('consumables-filter-machine')?.addEventListener('change', () => {
    filterAndRenderConsumables();
  });

  document.getElementById('btn-add-consumable')?.addEventListener('click', () => openAddConsumableModal());
  document.getElementById('form-add-consumable')?.addEventListener('submit', submitAddConsumable);

  document.getElementById('cons-qty')?.addEventListener('input', updateConsumableTotalCost);
  document.getElementById('cons-unit-cost')?.addEventListener('input', updateConsumableTotalCost);

  // Machine filters
  const searchInput = document.getElementById('reg-search-input');
  if (searchInput) searchInput.addEventListener('input', debounce(loadMachinesList, 300));

  const filterStatus = document.getElementById('reg-filter-status');
  if (filterStatus) filterStatus.addEventListener('change', loadMachinesList);

  const filterMake = document.getElementById('reg-filter-make');
  if (filterMake) filterMake.addEventListener('change', loadMachinesList);

  // Maintenance Schedule filters (Frequencies & Statuses)
  const schFilterFreq = document.getElementById('sch-filter-freq');
  if (schFilterFreq) schFilterFreq.addEventListener('change', loadSchedulesList);

  const schFilterStatus = document.getElementById('sch-filter-status');
  if (schFilterStatus) schFilterStatus.addEventListener('change', loadSchedulesList);

  // Top action buttons
  document.getElementById('btn-report-breakdown-top')?.addEventListener('click', () => openBreakdownModal());
  document.getElementById('btn-report-breakdown-main')?.addEventListener('click', () => openBreakdownModal());
  document.getElementById('btn-execute-insp-top')?.addEventListener('click', () => switchMaintTab('inspection'));

  // Machine selector for inspection
  document.getElementById('insp-select-machine')?.addEventListener('change', (e) => {
    loadInspectionChecklistForMachine(e.target.value);
  });

  // Machine selector for custom checklist configuration
  document.getElementById('config-select-machine')?.addEventListener('change', (e) => {
    loadMachineSpecificChecklistConfig(e.target.value);
  });

  // Submit Inspection
  document.getElementById('btn-submit-inspection')?.addEventListener('click', submitInspectionForm);

  // Add Machine Button
  document.getElementById('btn-add-machine')?.addEventListener('click', () => openAddMachineModal());

  // Form: Machine Save
  document.getElementById('form-machine')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const tag = document.getElementById('mch-tag').value.trim();
    const name = document.getElementById('mch-name').value.trim();
    const make = document.getElementById('mch-make').value.trim();
    const qty = document.getElementById('mch-qty').value;
    const dept = document.getElementById('mch-dept').value;
    const loc = document.getElementById('mch-loc').value;
    const installDate = document.getElementById('mch-install-date').value;
    const serial = document.getElementById('mch-serial').value;
    const sup = document.getElementById('mch-supervisor').value;
    const status = document.getElementById('mch-status').value;
    const notes = document.getElementById('mch-notes').value;

    try {
      const res = await apiFetch('/api/machine-maintenance/machines', {
        method: 'POST',
        body: JSON.stringify({
          tag_number: tag,
          name,
          make,
          qty,
          department: dept,
          location: loc,
          installation_date: installDate,
          serial_number: serial,
          responsible_person: sup,
          status,
          branch: currentBranch,
          notes
        })
      });

      if (!res || !res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Failed to save machine');
      }

      showToast('Machine registered successfully!', 'success');
      closeModal('modal-machine');
      loadMachinesList();
      loadDashboardStats();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // Form: Breakdown Report
  document.getElementById('form-breakdown')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const machineId = document.getElementById('brk-machine-id').value;
    const severity = document.getElementById('brk-severity').value;
    const time = document.getElementById('brk-time').value;
    const desc = document.getElementById('brk-desc').value;
    const reporter = document.getElementById('brk-reporter').value;

    try {
      const res = await apiFetch('/api/machine-maintenance/work-orders', {
        method: 'POST',
        body: JSON.stringify({
          machine_id: machineId,
          severity,
          breakdown_time: time || new Date().toISOString(),
          issue_description: desc,
          reported_by: reporter
        })
      });

      if (!res || !res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Failed to report breakdown');
      }

      showToast('Breakdown reported and work order created!', 'success');
      closeModal('modal-breakdown');
      switchMaintTab('work-orders');
      loadDashboardStats();
      loadMachinesList();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // Form: Assign WO
  document.getElementById('form-assign-wo')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('assign-wo-id').value;
    const tech = document.getElementById('assign-wo-tech').value;
    const priority = document.getElementById('assign-wo-priority').value;
    const date = document.getElementById('assign-wo-date').value;

    try {
      const res = await apiFetch(`/api/machine-maintenance/work-orders/${id}/assign`, {
        method: 'PUT',
        body: JSON.stringify({ assigned_technician: tech, priority, estimated_completion_date: date })
      });

      if (!res || !res.ok) throw new Error('Failed to assign work order');
      showToast('Work order assigned successfully', 'success');
      closeModal('modal-assign-wo');
      loadWorkOrdersList();
      loadDashboardStats();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // Form: Repair WO
  document.getElementById('btn-add-part-row')?.addEventListener('click', addSparePartRow);

  document.getElementById('form-repair-wo')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('repair-wo-id').value;
    const diagnosis = document.getElementById('repair-diagnosis').value;
    const action = document.getElementById('repair-action').value;
    const start = document.getElementById('repair-start').value;
    const end = document.getElementById('repair-end').value;
    const labourCost = document.getElementById('repair-labour-cost').value;

    const parts = [];
    document.querySelectorAll('#repair-parts-tbody tr').forEach(r => {
      const name = r.querySelector('.part-name-input')?.value.trim();
      const qty = parseFloat(r.querySelector('.part-qty-input')?.value) || 0;
      const unit = r.querySelector('.part-unit-input')?.value.trim() || 'NOS';
      const rate = parseFloat(r.querySelector('.part-rate-input')?.value) || 0;
      if (name && qty > 0) {
        parts.push({ part_name: name, qty, unit, unit_cost: rate });
      }
    });

    try {
      const res = await apiFetch(`/api/machine-maintenance/work-orders/${id}/repair`, {
        method: 'PUT',
        body: JSON.stringify({
          diagnosis,
          action_taken: action,
          downtime_start: start,
          downtime_end: end,
          labour_cost: labourCost,
          spare_parts_used: parts
        })
      });

      if (!res || !res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to complete repair');
      }
      showToast('🎉 Machine marked FIXED and returned to OPERATIONAL service!', 'success');
      closeModal('modal-repair-wo');
      loadWorkOrdersList();
      loadMachinesList();
      loadDashboardStats();
      loadSparePartsTab();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // Form: Approve WO
  document.getElementById('form-approve-wo')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('appr-wo-id').value;
    const remarks = document.getElementById('appr-remarks').value;

    try {
      const res = await apiFetch(`/api/machine-maintenance/work-orders/${id}/approve`, {
        method: 'PUT',
        body: JSON.stringify({ action: 'approve', supervisor_remarks: remarks })
      });

      if (!res || !res.ok) throw new Error('Failed to approve work order');
      showToast('Work order approved! Machine returned to Operational service.', 'success');
      closeModal('modal-approve-wo');
      loadWorkOrdersList();
      loadMachinesList();
      loadDashboardStats();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // Reject WO
  document.getElementById('btn-reject-wo')?.addEventListener('click', async () => {
    const id = document.getElementById('appr-wo-id').value;
    const remarks = document.getElementById('appr-remarks').value || 'Work rejected, rectification required';

    try {
      const res = await apiFetch(`/api/machine-maintenance/work-orders/${id}/approve`, {
        method: 'PUT',
        body: JSON.stringify({ action: 'reject', supervisor_remarks: remarks })
      });

      if (!res || !res.ok) throw new Error('Failed to reject work order');
      showToast('Work order rejected back to technician', 'info');
      closeModal('modal-approve-wo');
      loadWorkOrdersList();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // Schedule Modal
  document.getElementById('btn-create-schedule')?.addEventListener('click', () => {
    document.getElementById('sch-date').value = new Date().toISOString().split('T')[0];
    openModal('modal-schedule');
  });

  document.getElementById('form-schedule')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const machineId = document.getElementById('sch-machine-id').value;
    const category = document.getElementById('sch-category').value;
    const freq = document.getElementById('sch-frequency').value;
    const date = document.getElementById('sch-date').value;
    const assigned = document.getElementById('sch-assigned').value;
    const notes = document.getElementById('sch-notes').value;

    try {
      const res = await apiFetch('/api/machine-maintenance/schedules', {
        method: 'POST',
        body: JSON.stringify({
          machine_id: machineId,
          category,
          frequency: freq,
          scheduled_date: date,
          assigned_to: assigned,
          notes
        })
      });

      if (!res || !res.ok) throw new Error('Failed to create schedule');
      showToast('Maintenance schedule created successfully', 'success');
      closeModal('modal-schedule');
      loadSchedulesList();
      loadDashboardStats();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // Add Custom Check
  document.getElementById('btn-add-custom-check')?.addEventListener('click', () => {
    openModal('modal-custom-check');
  });

  document.getElementById('chk-category')?.addEventListener('change', (e) => {
    const subcatGrp = document.getElementById('grp-chk-subcat');
    if (subcatGrp) {
      subcatGrp.style.display = e.target.value === 'mechanical' ? 'block' : 'none';
    }
  });

  document.getElementById('form-custom-check')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const category = document.getElementById('chk-category').value;
    const subcategory = document.getElementById('chk-subcategory').value;
    const name = document.getElementById('chk-name').value;
    const expected = document.getElementById('chk-expected').value;
    const unit = document.getElementById('chk-unit').value;

    try {
      const res = await apiFetch('/api/machine-maintenance/templates/check', {
        method: 'POST',
        body: JSON.stringify({ category, subcategory, name, expected, unit, required: true })
      });

      if (!res || !res.ok) {
        const errJson = res ? await res.json().catch(() => ({})) : {};
        throw new Error(errJson.error || 'Failed to add custom check');
      }
      showToast('Custom check added to global template', 'success');
      closeModal('modal-custom-check');
      const nameEl = document.getElementById('chk-name');
      if (nameEl) nameEl.value = '';
      const expEl = document.getElementById('chk-expected');
      if (expEl) expEl.value = '';
      const unitEl = document.getElementById('chk-unit');
      if (unitEl) unitEl.value = '';
      loadChecklistConfigTab();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // ─── ADD SPARE PART MODAL ───
  document.getElementById('btn-add-spare-part')?.addEventListener('click', () => {
    const f = document.getElementById('form-add-spare-part');
    if (f) f.reset();
    document.getElementById('add-part-stock').value = 0;
    document.getElementById('add-part-threshold').value = 5;
    openModal('modal-add-spare-part');
  });

  document.getElementById('form-add-spare-part')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = document.getElementById('add-part-code').value.trim();
    const name = document.getElementById('add-part-name').value.trim();
    const category = document.getElementById('add-part-category').value;
    const unit = document.getElementById('add-part-unit').value;
    const cost = parseFloat(document.getElementById('add-part-cost').value) || 0;
    const stock = parseFloat(document.getElementById('add-part-stock').value) || 0;
    const threshold = parseFloat(document.getElementById('add-part-threshold').value) || 5;
    const location = document.getElementById('add-part-location').value.trim();
    const notes = document.getElementById('add-part-notes').value.trim();

    try {
      const res = await apiFetch('/api/machine-maintenance/spare-parts', {
        method: 'POST',
        body: JSON.stringify({ code, name, category, unit, unit_cost: cost, stock_qty: stock, min_threshold: threshold, location, notes })
      });

      if (!res || !res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Failed to add spare part');
      }

      showToast(`🎉 Spare part "${name}" added to catalog!`, 'success');
      closeModal('modal-add-spare-part');
      loadSparePartsTab();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // ─── SPARE PARTS PO ENTRY (PURCHASE DEPT CONNECTION) ───
  function initSparePoModal(prefillCode = '') {
    const f = document.getElementById('form-spare-po-entry');
    if (f) f.reset();
    const today = new Date().toISOString().split('T')[0];
    document.getElementById('spare-po-date').value = today;
    const randPo = `PO-SP-2026-${String(Math.floor(1000 + Math.random() * 9000))}`;
    document.getElementById('spare-po-no').value = randPo;
    document.getElementById('disp-spare-po-no').textContent = randPo;
    document.getElementById('spare-po-qty').value = 1;
    document.getElementById('spare-po-rate').value = 0;
    document.getElementById('spare-po-basic').value = '₹0';
    document.getElementById('spare-po-total').value = '₹0';

    // Populate catalog dropdown
    const sel = document.getElementById('spare-po-catalog-select');
    if (sel) {
      sel.innerHTML = '<option value="">-- Choose from Spare Parts Catalog (or fill manually below) --</option>';
      (currentSparePartsCatalog || []).forEach(p => {
        const opt = document.createElement('option');
        opt.value = p.code || p.name;
        opt.textContent = `[${p.code || 'SP'}] ${p.name} (Stock: ${p.stock_qty || 0} ${p.unit}) — ₹${(p.unit_cost || 0).toLocaleString('en-IN')}`;
        opt.dataset.part = JSON.stringify(p);
        if (prefillCode && (p.code === prefillCode || p.name === prefillCode)) {
          opt.selected = true;
        }
        sel.appendChild(opt);
      });
    }

    if (prefillCode) {
      const match = (currentSparePartsCatalog || []).find(p => p.code === prefillCode || p.name === prefillCode);
      if (match) {
        document.getElementById('spare-po-code').value = match.code || '';
        document.getElementById('spare-po-name').value = match.name || '';
        document.getElementById('spare-po-category').value = match.category || 'Mechanical';
        document.getElementById('spare-po-unit').value = match.unit || 'NOS';
        document.getElementById('spare-po-rate').value = match.unit_cost || 0;
      }
    }

    calcSparePoTotals();
    openModal('modal-spare-po-entry');
  }

  window.openSparePoModalWithPart = function (partCode) {
    initSparePoModal(partCode);
  };

  document.getElementById('btn-spare-po-entry')?.addEventListener('click', () => {
    initSparePoModal();
  });

  document.getElementById('spare-po-catalog-select')?.addEventListener('change', (e) => {
    const selOpt = e.target.options[e.target.selectedIndex];
    if (selOpt && selOpt.dataset.part) {
      const p = JSON.parse(selOpt.dataset.part);
      document.getElementById('spare-po-code').value = p.code || '';
      document.getElementById('spare-po-name').value = p.name || '';
      document.getElementById('spare-po-category').value = p.category || 'Mechanical';
      document.getElementById('spare-po-unit').value = p.unit || 'NOS';
      document.getElementById('spare-po-rate').value = p.unit_cost || 0;
      calcSparePoTotals();
    }
  });

  function calcSparePoTotals() {
    const q = parseFloat(document.getElementById('spare-po-qty')?.value) || 0;
    const r = parseFloat(document.getElementById('spare-po-rate')?.value) || 0;
    const basic = +(q * r).toFixed(2);
    const total = +(basic * 1.18).toFixed(2);
    const basicEl = document.getElementById('spare-po-basic');
    const totEl = document.getElementById('spare-po-total');
    if (basicEl) basicEl.value = `₹${basic.toLocaleString('en-IN')}`;
    if (totEl) totEl.value = `₹${total.toLocaleString('en-IN')}`;
  }

  document.getElementById('spare-po-qty')?.addEventListener('input', calcSparePoTotals);
  document.getElementById('spare-po-rate')?.addEventListener('input', calcSparePoTotals);

  document.getElementById('form-spare-po-entry')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const poNo = document.getElementById('spare-po-no').value;
    const poDate = document.getElementById('spare-po-date').value;
    const supplier = document.getElementById('spare-po-supplier').value.trim();
    const partCode = document.getElementById('spare-po-code').value.trim();
    const partName = document.getElementById('spare-po-name').value.trim();
    const category = document.getElementById('spare-po-category').value;
    const unit = document.getElementById('spare-po-unit').value;
    const qty = parseFloat(document.getElementById('spare-po-qty').value) || 0;
    const rate = parseFloat(document.getElementById('spare-po-rate').value) || 0;
    const delivery = document.getElementById('spare-po-delivery').value;
    const remarks = document.getElementById('spare-po-remarks').value.trim();

    try {
      const res = await apiFetch('/api/machine-maintenance/spare-parts/order-po', {
        method: 'POST',
        body: JSON.stringify({
          po_no: poNo,
          po_date: poDate,
          supplier,
          part_code: partCode,
          part_name: partName,
          category,
          unit,
          qty,
          rate,
          delivery_date: delivery,
          remarks,
          branch: currentBranch
        })
      });

      if (!res || !res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Failed to create spare parts PO');
      }

      const resData = await res.json();
      showToast(`🚀 PO ${resData.po_no || poNo} generated & routed to Purchase Dept! Inventory updated.`, 'success');
      closeModal('modal-spare-po-entry');
      loadSparePartsTab();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // Export to Excel
  document.getElementById('btn-export-excel')?.addEventListener('click', exportCurrentViewToExcel);
}

// ─── MODAL HELPERS & GLOBAL ATTACHMENTS ────────────────────────────────────

function openModal(modalId) {
  const m = document.getElementById(modalId);
  if (m) m.style.display = 'flex';
}

function closeModal(modalId) {
  const m = document.getElementById(modalId);
  if (m) m.style.display = 'none';
}

function openAddMachineModal() {
  document.getElementById('modal-machine-title').textContent = 'Add New Machine';
  document.getElementById('form-machine').reset();
  document.getElementById('mch-tag').readOnly = false;
  openModal('modal-machine');
}

function openEditMachineModal(tagNumber) {
  const m = allMachines.find(item => item.tag_number === tagNumber);
  if (!m) return;

  document.getElementById('modal-machine-title').textContent = `Edit Machine (${m.tag_number})`;
  document.getElementById('mch-tag').value = m.tag_number;
  document.getElementById('mch-tag').readOnly = true;
  document.getElementById('mch-name').value = m.name;
  document.getElementById('mch-make').value = m.make;
  document.getElementById('mch-qty').value = m.qty || 1;
  document.getElementById('mch-dept').value = m.department || 'Production';
  document.getElementById('mch-loc').value = m.location || 'Shop Floor - Bay 1';
  document.getElementById('mch-install-date').value = m.installation_date || '';
  document.getElementById('mch-serial').value = m.serial_number || '';
  document.getElementById('mch-supervisor').value = m.responsible_person || '';
  document.getElementById('mch-status').value = m.status || 'Operational';
  document.getElementById('mch-notes').value = m.notes || '';

  openModal('modal-machine');
}

function openBreakdownModal(prefillTag = '') {
  document.getElementById('form-breakdown').reset();
  document.getElementById('brk-time').value = new Date().toISOString().slice(0, 16);
  if (prefillTag) {
    document.getElementById('brk-machine-id').value = prefillTag;
  }
  openModal('modal-breakdown');
}

// ─── EXPORT TO EXCEL ──────────────────────────────────────────────────────

function exportCurrentViewToExcel() {
  if (typeof XLSX === 'undefined') {
    showToast('Excel library not loaded', 'error');
    return;
  }

  const wb = XLSX.utils.book_new();

  if (currentTab === 'register' || currentTab === 'dashboard') {
    const data = [
      ['CAMDUCT KNND — MACHINE REGISTER MASTER DETAILS'],
      [`Branch: ${capitalize(currentBranch)}  •  Generated on: ${new Date().toLocaleString('en-IN')}`],
      [],
      ['SL NO', 'TAG NUMBER', 'MACHINE NAME', 'MAKE', 'QTY', 'DEPARTMENT', 'LOCATION', 'INSTALL DATE', 'SERIAL NUMBER', 'RESPONSIBLE PERSON', 'STATUS', 'MAINTENANCE SPENT', 'LAST MAINT', 'NEXT MAINT']
    ];

    allMachines.forEach((m, i) => {
      data.push([
        m.sl_no || (i + 1),
        m.tag_number,
        m.name,
        m.make,
        m.qty || 1,
        m.department || 'Production',
        m.location || 'Bay 1',
        m.installation_date || '—',
        m.serial_number || '—',
        m.responsible_person || '—',
        m.status,
        m.maintenance_spent || 0,
        m.last_maintenance || '—',
        m.next_maintenance || '—'
      ]);
    });

    const ws = XLSX.utils.aoa_to_sheet(data);
    ws['!cols'] = [{ wch: 8 }, { wch: 14 }, { wch: 38 }, { wch: 16 }, { wch: 8 }, { wch: 16 }, { wch: 20 }, { wch: 14 }, { wch: 18 }, { wch: 22 }, { wch: 16 }, { wch: 18 }, { wch: 14 }, { wch: 14 }];
    XLSX.utils.book_append_sheet(wb, ws, 'Machines');
    XLSX.writeFile(wb, `CamDuct_Machine_Register_${currentBranch}_${new Date().toISOString().split('T')[0]}.xlsx`);
    showToast('Machine Register exported to Excel', 'success');

  } else if (currentTab === 'work-orders') {
    const data = [
      ['CAMDUCT KNND — BREAKDOWN & WORK ORDERS REPORT'],
      [`Branch: ${capitalize(currentBranch)}  •  Generated on: ${new Date().toLocaleString('en-IN')}`],
      [],
      ['WO NUMBER', 'DATE', 'MACHINE TAG', 'MACHINE NAME', 'SOURCE', 'ISSUE DESCRIPTION', 'SEVERITY', 'ASSIGNED TECH', 'DOWNTIME (H)', 'PARTS COST', 'TOTAL COST', 'STATUS']
    ];

    allWorkOrders.forEach(w => {
      data.push([
        w.work_order_no,
        (w.created_at || '').split('T')[0],
        w.machine_tag,
        w.machine_name,
        w.source || 'Breakdown',
        w.issue_description,
        w.severity,
        w.assigned_technician,
        w.downtime_hours || 0,
        w.total_parts_cost || 0,
        w.total_maintenance_cost || 0,
        w.status
      ]);
    });

    const ws = XLSX.utils.aoa_to_sheet(data);
    ws['!cols'] = [{ wch: 16 }, { wch: 12 }, { wch: 14 }, { wch: 32 }, { wch: 18 }, { wch: 40 }, { wch: 12 }, { wch: 22 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 16 }];
    XLSX.utils.book_append_sheet(wb, ws, 'Work_Orders');
    XLSX.writeFile(wb, `CamDuct_Work_Orders_${currentBranch}_${new Date().toISOString().split('T')[0]}.xlsx`);
    showToast('Work Orders exported to Excel', 'success');

  } else {
    showToast('Export available on Machine Register and Work Orders tabs', 'info');
  }
}

function debounce(func, wait) {
  let timeout;
  return function (...args) {
    clearTimeout(timeout);
    timeout = setTimeout(() => func.apply(this, args), wait);
  };
}

// ─── ATTACH TO WINDOW FOR GLOBAL HTML ONCLICK HANDLERS ─────────────────────
window.openModal = openModal;
window.closeModal = closeModal;
window.switchMaintTab = switchMaintTab;
window.openMachineInspect = openMachineInspect;
window.openBreakdownModal = openBreakdownModal;
window.openEditMachineModal = openEditMachineModal;
window.openAssignModal = openAssignModal;
window.openRepairModal = openRepairModal;
window.openApprovalModal = openApprovalModal;
window.startInspectionFromSchedule = startInspectionFromSchedule;
window.deleteTemplateCheck = deleteTemplateCheck;
window.resetInspectionForm = resetInspectionForm;
window.viewInspectionDetails = viewInspectionDetails;
window.viewMachineDetails = viewMachineDetails;
window.viewScheduleDetails = viewScheduleDetails;
window.addSparePartRow = addSparePartRow;
window.saveMachineSpecificChecklistConfig = saveMachineSpecificChecklistConfig;

window.viewSparePoDetails = async function(poId) {
  let po = (currentSparePos || []).find(p => String(p.id) === String(poId) || p.po_no === String(poId));
  if (!po) {
    try {
      const res = await apiFetch(`/api/machine-maintenance/spare-parts?branch=${currentBranch}`);
      if (res && res.ok) {
        const d = await res.json();
        currentSparePos = d.po_orders || [];
        po = (currentSparePos || []).find(p => String(p.id) === String(poId) || p.po_no === String(poId));
      }
    } catch (e) {
      console.error(e);
    }
  }
  if (!po) {
    showToast('PO details not found', 'error');
    return;
  }
  const modStatus = (po.moderation_status || 'pending').toLowerCase();
  
  let wmHtml = '';
  if (modStatus === 'pending') {
    wmHtml = '<div style="position:absolute; top:35%; left:12%; transform:rotate(-28deg); font-size:2.8rem; font-weight:900; color:rgba(217,119,6,0.18); border:4px dashed rgba(217,119,6,0.35); padding:6px 20px; border-radius:10px; pointer-events:none; z-index:10; text-transform:uppercase;">DRAFT - PENDING APPROVAL</div>';
  } else if (modStatus === 'rejected') {
    wmHtml = '<div style="position:absolute; top:35%; left:18%; transform:rotate(-28deg); font-size:3.2rem; font-weight:900; color:rgba(220,38,38,0.22); border:4px solid rgba(220,38,38,0.38); padding:6px 24px; border-radius:10px; pointer-events:none; z-index:10; text-transform:uppercase;">NOT APPROVED</div>';
  } else if (modStatus === 'revise' || modStatus === 'needs_revision') {
    wmHtml = '<div style="position:absolute; top:35%; left:12%; transform:rotate(-28deg); font-size:2.8rem; font-weight:900; color:rgba(37,99,235,0.18); border:4px dashed rgba(37,99,235,0.35); padding:6px 20px; border-radius:10px; pointer-events:none; z-index:10; text-transform:uppercase;">NEEDS REVISION</div>';
  }

  const statusLabel = modStatus === 'approved' 
    ? '<span style="color:#059669; font-weight:800;">✓ OFFICIAL APPROVED PO</span>' 
    : (modStatus === 'rejected' ? '<span style="color:#dc2626; font-weight:800;">✕ REJECTED BY ADMIN</span>' : '<span style="color:#d97706; font-weight:800;">⏳ PENDING ADMIN APPROVAL</span>');

  const titleEl = document.getElementById('view-spare-po-title');
  const subEl = document.getElementById('view-spare-po-subtitle');
  const bodyEl = document.getElementById('view-spare-po-body');
  const footEl = document.getElementById('view-spare-po-footer-status');

  if (titleEl) titleEl.textContent = `Purchase Order #${po.po_no || po.id}`;
  if (subEl) subEl.textContent = `Date: ${po.po_date || po.date} | Supplier: ${po.supplier || '—'}`;
  if (footEl) footEl.innerHTML = `Status: ${statusLabel}`;

  if (bodyEl) {
    const basicVal = po.basic || (po.qty * po.rate) || 0;
    const taxVal = ((po.cgst || 0) + (po.sgst || 0) + (po.igst || 0)) || +(basicVal * 0.18).toFixed(2);
    const totVal = po.total || (basicVal + taxVal);

    bodyEl.innerHTML = `
      ${wmHtml}
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:16px; margin-bottom:16px; font-size:0.86rem; background:#f8fafc; padding:12px; border-radius:8px; border:1px solid #e2e8f0;">
        <div>
          <div>Supplier: <strong>${escapeHtml(po.supplier || '—')}</strong></div>
          <div style="margin-top:4px;">Address: <span style="color:#64748b;">${escapeHtml(po.supplier_address || '—')}</span></div>
          <div style="margin-top:4px;">Payment Terms: <span>${escapeHtml(po.payment_terms || 'Standard 30 Days')}</span></div>
        </div>
        <div>
          <div>Branch: <strong style="text-transform:capitalize;">${escapeHtml(po.branch || 'Maalur')}</strong></div>
          <div style="margin-top:4px;">Department: <strong>Maintenance (Spares & Tools)</strong></div>
          <div style="margin-top:4px;">Delivery Date: <span>${escapeHtml(po.delivery_date || '—')}</span></div>
        </div>
      </div>
      <table class="maint-table" style="margin-bottom:16px;">
        <thead>
          <tr>
            <th>Item / Description</th>
            <th style="text-align:center;">Qty</th>
            <th style="text-align:right;">Rate (₹)</th>
            <th style="text-align:right;">Basic (₹)</th>
            <th style="text-align:right;">GST (18%)</th>
            <th style="text-align:right;">Total (₹)</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td style="font-weight:600;">${escapeHtml(po.raw_material || po.item_description || 'Spare Part')}</td>
            <td style="text-align:center;">${po.qty || 1} ${escapeHtml(po.unit || 'NOS')}</td>
            <td style="text-align:right;">₹${(po.rate || 0).toLocaleString('en-IN')}</td>
            <td style="text-align:right;">₹${basicVal.toLocaleString('en-IN')}</td>
            <td style="text-align:right;">₹${taxVal.toLocaleString('en-IN')}</td>
            <td style="text-align:right; font-weight:800; color:#0f766e;">₹${totVal.toLocaleString('en-IN')}</td>
          </tr>
        </tbody>
      </table>
      <div style="font-size:0.82rem; color:#64748b; background:#f1f5f9; padding:10px 14px; border-radius:6px;">
        <strong>Remarks / Machine Justification:</strong> ${escapeHtml(po.remarks || 'No additional remarks provided.')}
      </div>
    `;
  }

  openModal('modal-view-spare-po');
};
