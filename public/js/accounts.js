/**
 * accounts.js — Accounts Department Logic, Tab Management & Planning Requests
 */

let currentUser = null;
let currentBranch = 'maalur';
let activeMainTab = 'ledger';
let activeSubTab = 'ap'; // 'ap' | 'ar' | 'billing' | 'paid' | 'received' | 'balance' | 'commercial'
const VALID_LEDGER_SUBTABS = ['ap', 'ar', 'billing', 'paid', 'received', 'balance', 'commercial'];
let balanceActiveType = 'paid';
let accountsTabHistory = [];

function recordAccountsTabHistory(mTab, sTab) {
  const m = mTab || activeMainTab;
  const s = sTab || activeSubTab;
  const last = accountsTabHistory[accountsTabHistory.length - 1];
  if (!last || last.mainTab !== m || last.subTab !== s) {
    accountsTabHistory.push({ mainTab: m, subTab: s });
  }
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];
const CURRENT_REALTIME_MONTH = MONTH_NAMES[new Date().getMonth()];
const CURRENT_REALTIME_YEAR = String(new Date().getFullYear());

/**
 * Universal Indian Currency Formatter:
 * Formats a number with commas according to Indian numbering system and
 * pairs it with the rupee symbol (₹) via a non-breaking space (&nbsp;)
 * so the symbol NEVER wraps onto a line above or below the amount.
 */
function formatINR(val, decimals = 2) {
  const num = Number(val || 0);
  return num.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  });
}

function formatCurrency(val, decimals = 2) {
  return `₹ ${formatINR(val, decimals)}`;
}

// ═════════════════════════════════════════════════════════════════════════════
// Accounts Department Pagination Config & Widget
// ═════════════════════════════════════════════════════════════════════════════
const ACCOUNTS_PAGE_SIZE = 50;

let apCurrentPage = 1;
let arCurrentPage = 1;
let billingCurrentPage = 1;
let paidCurrentPage = 1;
let receivedCurrentPage = 1;
let balanceCurrentPage = 1;
let commercialCurrentPage = 1;

/**
 * Renders the standard pill pagination widget (matching Purchase, Consumption & Planning)
 * displays "start–end of totalItems < >" and updates given container IDs.
 */
function renderGenericPagination({
  containerIds = [],
  currentPage = 1,
  totalItems = 0,
  pageSize = ACCOUNTS_PAGE_SIZE,
  onPageChange = (newPage) => { }
}) {
  const totalPages = Math.ceil(totalItems / pageSize) || 1;
  let validPage = currentPage;
  if (validPage > totalPages) validPage = totalPages;
  if (validPage < 1) validPage = 1;

  const start = totalItems === 0 ? 0 : (validPage - 1) * pageSize + 1;
  const end = Math.min(validPage * pageSize, totalItems);
  const prevDisabled = (validPage <= 1);
  const nextDisabled = (validPage >= totalPages || totalItems === 0);

  const html = `
    <div class="pagination-pill-widget" style="display:inline-flex; align-items:center; gap:10px; font-size:0.83rem; color:#475569; font-weight:600; background:#f8fafc; padding:3px 8px 3px 12px; border-radius:8px; border:1px solid #cbd5e1; user-select:none; white-space:nowrap; box-shadow:0 1px 2px rgba(0,0,0,0.03);">
      <span style="font-variant-numeric:tabular-nums; color:#334155; letter-spacing:0.01em;">${start}–${end} of ${totalItems}</span>
      <div style="display:inline-flex; align-items:center; gap:4px;">
        <button type="button" class="btn-page-prev" ${prevDisabled ? 'disabled' : ''} style="width:26px; height:26px; display:inline-flex; align-items:center; justify-content:center; border:1px solid ${prevDisabled ? '#e2e8f0' : '#cbd5e1'}; background:${prevDisabled ? '#f1f5f9' : '#ffffff'}; color:${prevDisabled ? '#94a3b8' : '#1e293b'}; border-radius:5px; cursor:${prevDisabled ? 'not-allowed' : 'pointer'}; font-weight:bold; font-size:0.95rem; transition:all 0.15s ease;" title="Previous 50 items">‹</button>
        <button type="button" class="btn-page-next" ${nextDisabled ? 'disabled' : ''} style="width:26px; height:26px; display:inline-flex; align-items:center; justify-content:center; border:1px solid ${nextDisabled ? '#e2e8f0' : '#cbd5e1'}; background:${nextDisabled ? '#f1f5f9' : '#ffffff'}; color:${nextDisabled ? '#94a3b8' : '#1e293b'}; border-radius:5px; cursor:${nextDisabled ? 'not-allowed' : 'pointer'}; font-weight:bold; font-size:0.95rem; transition:all 0.15s ease;" title="Next 50 items">›</button>
      </div>
    </div>
  `;

  containerIds.forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    el.innerHTML = html;

    const prevBtn = el.querySelector('.btn-page-prev');
    if (prevBtn && !prevDisabled) {
      prevBtn.addEventListener('click', (e) => {
        e.preventDefault();
        onPageChange(validPage - 1);
      });
    }

    const nextBtn = el.querySelector('.btn-page-next');
    if (nextBtn && !nextDisabled) {
      nextBtn.addEventListener('click', (e) => {
        e.preventDefault();
        onPageChange(validPage + 1);
      });
    }
  });

  return validPage;
}

// Filters state
const tabMonthFilters = {
  ledger_ap: CURRENT_REALTIME_MONTH,
  ledger_ar: CURRENT_REALTIME_MONTH,
  ledger_billing: CURRENT_REALTIME_MONTH,
  ledger_paid: CURRENT_REALTIME_MONTH,
  ledger_received: CURRENT_REALTIME_MONTH,
  ledger_balance: CURRENT_REALTIME_MONTH,
  ledger_commercial: CURRENT_REALTIME_MONTH
};
const tabYearFilters = {
  ledger_ap: CURRENT_REALTIME_YEAR,
  ledger_ar: CURRENT_REALTIME_YEAR,
  ledger_billing: CURRENT_REALTIME_YEAR,
  ledger_paid: CURRENT_REALTIME_YEAR,
  ledger_received: CURRENT_REALTIME_YEAR,
  ledger_balance: CURRENT_REALTIME_YEAR,
  ledger_commercial: CURRENT_REALTIME_YEAR
};

function getActiveFilterKey() {
  return `${activeMainTab}_${activeSubTab}`;
}

function getActiveMonth() {
  const monthSelect = document.getElementById('month-filter-select');
  return (monthSelect ? monthSelect.value : null) || tabMonthFilters[getActiveFilterKey()] || CURRENT_REALTIME_MONTH;
}

function getActiveYear() {
  const yearSelect = document.getElementById('year-filter-select');
  return (yearSelect ? yearSelect.value : null) || tabYearFilters[getActiveFilterKey()] || CURRENT_REALTIME_YEAR;
}

function syncAccountsURLState(options = {}) {
  try {
    const url = new URL(window.location.href);
    if (currentBranch) {
      url.searchParams.set('branch', currentBranch);
    }
    url.searchParams.set('tab', activeMainTab);
    if (activeMainTab === 'ledger') {
      url.searchParams.set('subtab', activeSubTab);
    } else {
      url.searchParams.delete('subtab');
    }

    sessionStorage.setItem('accounts_active_tab', activeMainTab);
    sessionStorage.setItem('accounts_active_subtab', activeSubTab);
    sessionStorage.setItem('active_branch', currentBranch);

    localStorage.setItem('accounts_active_tab', activeMainTab);
    localStorage.setItem('accounts_active_subtab', activeSubTab);
    localStorage.setItem('active_branch', currentBranch);

    const targetUrl = url.toString();
    const shouldPush = options.pushHistory === true && targetUrl !== window.location.href;

    if (shouldPush) {
      window.history.pushState({ tab: activeMainTab, subtab: activeSubTab, branch: currentBranch }, '', targetUrl);
    } else {
      window.history.replaceState({ tab: activeMainTab, subtab: activeSubTab, branch: currentBranch }, '', targetUrl);
    }
  } catch (e) { }
}

document.addEventListener('DOMContentLoaded', async () => {
  currentUser = await refreshUser();
  if (!currentUser) {
    window.location.href = '/portal.html';
    return;
  }

  // Branch setup
  const urlParams = new URLSearchParams(window.location.search);
  const branchParam = urlParams.get('branch') || sessionStorage.getItem('active_branch') || localStorage.getItem('active_branch');
  if (branchParam) {
    currentBranch = branchParam.toLowerCase();
  } else if (currentUser.branch) {
    currentBranch = currentUser.branch.toLowerCase();
  }
  sessionStorage.setItem('active_branch', currentBranch);
  localStorage.setItem('active_branch', currentBranch);

  try { setupUI(); } catch (e) { console.error('setupUI error:', e); }
  try { setupNotifications(); } catch (e) { console.error('setupNotifications error:', e); }
  try { setupTabHandlers(); } catch (e) { console.error('setupTabHandlers error:', e); }
  try { setupAllSubtabHandlers(); } catch (e) { console.error('setupAllSubtabHandlers error:', e); }
  try { setupUploadedTallyModal(); } catch (e) { console.error('setupUploadedTallyModal error:', e); }
  try { setupPlanningRequests(); } catch (e) { console.error('setupPlanningRequests error:', e); }
  try { checkPlanningRequests(); } catch (e) { console.error('checkPlanningRequests error:', e); }
  try { setupExportFilters(); } catch (e) { console.error('setupExportFilters error:', e); }
  try { setupMaintenanceSummaryHandlers(); } catch (e) { console.error('setupMaintenanceSummaryHandlers error:', e); }
  try { setupAPPaymentModal(); } catch (e) { console.error('setupAPPaymentModal error:', e); }
  try { recordAccountsTabHistory(activeMainTab, activeSubTab); } catch (e) { }

  // Restore active tab and subtab from URL or storage
  const initialTab = urlParams.get('tab') || sessionStorage.getItem('accounts_active_tab') || localStorage.getItem('accounts_active_tab') || 'ledger';
  const initialSubTab = urlParams.get('subtab') || sessionStorage.getItem('accounts_active_subtab') || localStorage.getItem('accounts_active_subtab') || 'ap';

  if (initialTab) {
    switchMainTab(initialTab, { pushHistory: false, skipRefresh: initialTab === 'ledger' });
    if (initialTab === 'ledger') {
      const safeSubTab = VALID_LEDGER_SUBTABS.includes(initialSubTab) ? initialSubTab : 'ap';
      switchSubTab(safeSubTab, { pushHistory: false });
    }
  } else {
    switchSubTab('ap', { pushHistory: false });
    syncAccountsURLState({ pushHistory: false });
  }

  // Handle browser Back & Forward buttons
  window.addEventListener('popstate', () => {
    const params = new URLSearchParams(window.location.search);
    const targetBranch = params.get('branch');
    const targetTab = params.get('tab') || 'ledger';
    const rawSubTab = params.get('subtab') || 'ap';
    const targetSubTab = VALID_LEDGER_SUBTABS.includes(rawSubTab) ? rawSubTab : 'ap';

    if (targetBranch && targetBranch.toLowerCase() !== (currentBranch || '').toLowerCase()) {
      currentBranch = targetBranch.toLowerCase();
      sessionStorage.setItem('active_branch', currentBranch);
      localStorage.setItem('active_branch', currentBranch);
      const branchPillText = document.getElementById('branch-pill-text');
      if (branchPillText) branchPillText.textContent = `${currentBranch.toUpperCase()} BRANCH`;
    }

    if (targetTab !== activeMainTab) {
      switchMainTab(targetTab, { pushHistory: false });
    }
    if (targetSubTab !== activeSubTab || (document.getElementById(`subpanel-${targetSubTab}`) && document.getElementById(`subpanel-${targetSubTab}`).classList.contains('hidden'))) {
      switchSubTab(targetSubTab, { pushHistory: false });
    }
  });
});

function setupUI() {
  const userAvatar = document.getElementById('user-avatar');
  const userName = document.getElementById('user-name');
  const branchPillText = document.getElementById('branch-pill-text');

  if (userAvatar) userAvatar.textContent = (currentUser.full_name || currentUser.username || 'A')[0].toUpperCase();
  if (userName) userName.textContent = currentUser.full_name || currentUser.username || 'Accounts';
  if (branchPillText) branchPillText.textContent = `${currentBranch.toUpperCase()} BRANCH`;

  // Back button routing with sub-tab history
  const backBtn = document.getElementById('back-btn');
  if (backBtn) {
    backBtn.addEventListener('click', () => {
      // 1. If any modal is open, close it first
      const openModal = document.querySelector('.modal-backdrop:not(.hidden), .accounts-modal:not(.hidden)');
      if (openModal) {
        openModal.classList.add('hidden');
        return;
      }

      // 2. Sub-tab history navigation (Requirement 1 & 10)
      if (accountsTabHistory.length > 1) {
        accountsTabHistory.pop();
        const prev = accountsTabHistory[accountsTabHistory.length - 1];
        if (prev.mainTab !== activeMainTab) {
          switchMainTab(prev.mainTab, { pushHistory: false, fromHistory: true });
        }
        if (prev.mainTab === 'ledger' && prev.subTab) {
          switchSubTab(prev.subTab, { pushHistory: false, fromHistory: true });
        }
      } else {
        // 3. Return to role dashboard
        const brParam = currentBranch ? `?branch=${encodeURIComponent(currentBranch)}` : '';
        if (currentUser && (currentUser.role === 'admin' || currentUser.hasAdminPower)) {
          window.location.href = `/admin-dashboard.html${brParam}`;
        } else if (currentUser && currentUser.role === 'manager') {
          window.location.href = `/manager-dashboard.html${brParam}`;
        } else {
          window.location.href = `/dept-dashboard.html${brParam}`;
        }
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
        if (activeMainTab === 'maintenance') {
          await loadMaintenanceSummary();
        } else {
          refreshActiveSubtabData();
        }
        showToast('Accounts workspace refreshed', 'success');
      } catch (err) {
        console.error('Accounts refresh error:', err);
        showToast('Accounts workspace refreshed', 'success');
      }
    });
  }

  // Logout button
  const logoutBtn = document.getElementById('logout-btn');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      try {
        await apiFetch('/auth/logout', { method: 'POST' });
      } catch (e) { }
      sessionStorage.clear();
      window.location.href = '/';
    });
  }

  // Month filter select
  const monthFilterSelect = document.getElementById('month-filter-select');
  if (monthFilterSelect) {
    monthFilterSelect.value = tabMonthFilters[getActiveFilterKey()] || CURRENT_REALTIME_MONTH;
    monthFilterSelect.addEventListener('change', (e) => {
      const selectedMonth = e.target.value;
      tabMonthFilters[getActiveFilterKey()] = selectedMonth;
      apCurrentPage = 1;
      arCurrentPage = 1;
      billingCurrentPage = 1;
      paidCurrentPage = 1;
      receivedCurrentPage = 1;
      balanceCurrentPage = 1;
      commercialCurrentPage = 1;
      showToast(`Filtered by ${selectedMonth === 'all' ? 'All Months' : selectedMonth}`, 'info');
      refreshActiveSubtabData();
      if (typeof window.initAllTopScrollbars === "function") setTimeout(window.initAllTopScrollbars, 50); /* subtab top scrollbar */

      const tallyModal = document.getElementById('uploaded-tally-modal');
      if (tallyModal && !tallyModal.classList.contains('hidden')) {
        loadUploadedTallySheets(activeSubTab);
      }
    });
  }

  // Year filter select
  const yearFilterSelect = document.getElementById('year-filter-select');
  if (yearFilterSelect) {
    yearFilterSelect.value = tabYearFilters[getActiveFilterKey()] || CURRENT_REALTIME_YEAR;
    yearFilterSelect.addEventListener('change', (e) => {
      const selectedYear = e.target.value;
      tabYearFilters[getActiveFilterKey()] = selectedYear;
      apCurrentPage = 1;
      arCurrentPage = 1;
      billingCurrentPage = 1;
      paidCurrentPage = 1;
      receivedCurrentPage = 1;
      balanceCurrentPage = 1;
      commercialCurrentPage = 1;
      showToast(`Filtered by year ${selectedYear === 'all' ? 'All Years' : selectedYear}`, 'info');
      refreshActiveSubtabData();

      const tallyModal = document.getElementById('uploaded-tally-modal');
      if (tallyModal && !tallyModal.classList.contains('hidden')) {
        loadUploadedTallySheets(activeSubTab);
      }
    });
  }
}

function setupTabHandlers() {
  const mainTabBtns = document.querySelectorAll('.accounts-tab-btn');
  mainTabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.tab;
      switchMainTab(tab, { pushHistory: true });
    });
  });

  const subTabBtns = document.querySelectorAll('.accounts-subtab-btn');
  subTabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const subtab = btn.dataset.subtab;
      if (subtab && VALID_LEDGER_SUBTABS.includes(subtab)) {
        switchSubTab(subtab, { pushHistory: true });
      }
    });
  });
}

function switchMainTab(tab, options = {}) {
  const pushHistory = options.pushHistory === true;
  const changed = activeMainTab !== tab;
  activeMainTab = tab;
  document.querySelectorAll('.accounts-tab-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.tab === tab);
  });

  const ledgerSubtabsBar = document.getElementById('ledger-subtabs-bar');
  if (ledgerSubtabsBar) {
    ledgerSubtabsBar.classList.toggle('hidden', tab !== 'ledger');
  }

  const panelLedger = document.getElementById('panel-ledger');
  const panelMaintenance = document.getElementById('panel-maintenance');
  if (panelLedger && panelMaintenance) {
    if (tab === 'maintenance') {
      panelLedger.classList.add('hidden');
      panelMaintenance.classList.remove('hidden');
      loadMaintenanceSummary();
    } else {
      panelLedger.classList.remove('hidden');
      panelMaintenance.classList.add('hidden');
    }
  }

  syncFiltersWithActiveSubtab();
  syncAccountsURLState({ pushHistory: pushHistory && changed });
  if (tab !== 'maintenance' && !options.skipRefresh) {
    refreshActiveSubtabData();
  }
  if (typeof window.initAllTopScrollbars === "function") setTimeout(window.initAllTopScrollbars, 50); /* maintab top scrollbar */
}

function switchSubTab(subtab, options = {}) {
  if (!VALID_LEDGER_SUBTABS.includes(subtab)) {
    subtab = 'ap';
  }
  const pushHistory = options.pushHistory === true;
  const changed = activeSubTab !== subtab;
  activeSubTab = subtab;
  apCurrentPage = 1;
  arCurrentPage = 1;
  billingCurrentPage = 1;
  paidCurrentPage = 1;
  receivedCurrentPage = 1;
  balanceCurrentPage = 1;
  commercialCurrentPage = 1;
  document.querySelectorAll('.accounts-subtab-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.subtab === subtab);
  });

  document.querySelectorAll('.accounts-subpanel').forEach(p => {
    p.classList.add('hidden');
  });

  const activePanel = document.getElementById(`subpanel-${subtab}`);
  if (activePanel) {
    activePanel.classList.remove('hidden');
  }

  syncFiltersWithActiveSubtab();
  syncAccountsURLState({ pushHistory: pushHistory && changed });
  refreshActiveSubtabData();
}

function syncFiltersWithActiveSubtab() {
  const monthFilterContainer = document.getElementById('month-filter-container');
  const yearFilterContainer = document.getElementById('year-filter-container');

  // Month & Year filters are active and accessible across all tabs and subtabs
  if (monthFilterContainer) monthFilterContainer.style.display = 'flex';
  if (yearFilterContainer) yearFilterContainer.style.display = 'flex';

  const key = getActiveFilterKey();
  const monthFilterSelect = document.getElementById('month-filter-select');
  if (monthFilterSelect) {
    monthFilterSelect.value = tabMonthFilters[key] || CURRENT_REALTIME_MONTH;
  }
  const yearFilterSelect = document.getElementById('year-filter-select');
  if (yearFilterSelect) {
    yearFilterSelect.value = tabYearFilters[key] || CURRENT_REALTIME_YEAR;
  }
}

function refreshActiveSubtabData() {
  if (activeMainTab !== 'ledger') {
    if (activeMainTab === 'maintenance') {
      loadMaintenanceSummary();
    }
    return;
  }

  switch (activeSubTab) {
    case 'ap':
      loadPayableData();
      break;
    case 'ar':
      loadReceivableData();
      break;
    case 'billing':
      loadBillingData();
      break;
    case 'paid':
      loadPaidData();
      break;
    case 'received':
      loadReceivedData();
      break;
    case 'balance':
      loadBalanceData();
      break;
    case 'commercial':
      loadCommercialData();
      break;
  }
}

// ═════════════════════════════════════════════════════════════════════════════
// Generic Upload & Handlers Setup for All Subtabs
// ═════════════════════════════════════════════════════════════════════════════

function setupAllSubtabHandlers() {
  const isReadOnlyRole = currentUser && (currentUser.role === 'admin' || currentUser.role === 'manager');

  // Subtab configurations
  const configs = [
    {
      subtab: 'ap',
      fileInputId: 'ap-file-input',
      uploadBtnId: 'upload-ap-btn',
      viewTallyBtnId: 'view-uploaded-ap-btn',
      downloadBtnId: 'download-ap-btn',
      uploadUrl: '/api/accounts/upload-payable',
      downloadType: 'payable',
      refreshFn: loadPayableData
    },
    {
      subtab: 'ar',
      fileInputId: 'ar-file-input',
      uploadBtnId: 'upload-ar-btn',
      viewTallyBtnId: 'view-uploaded-ar-btn',
      downloadBtnId: 'download-ar-btn',
      uploadUrl: '/api/accounts/upload-receivable',
      downloadType: 'receivable',
      refreshFn: loadReceivableData
    },
    {
      subtab: 'billing',
      fileInputId: 'tally-file-input',
      uploadBtnId: 'upload-tally-btn',
      viewTallyBtnId: 'view-uploaded-tally-btn',
      downloadBtnId: 'download-billing-btn',
      uploadUrl: '/api/accounts/upload-tally-sheet',
      downloadType: 'billing',
      refreshFn: loadBillingData
    },
    {
      subtab: 'paid',
      fileInputId: 'paid-file-input',
      uploadBtnId: 'upload-paid-btn',
      viewTallyBtnId: 'view-uploaded-paid-btn',
      downloadBtnId: 'download-paid-btn',
      uploadUrl: '/api/accounts/upload-paid',
      downloadType: 'paid',
      refreshFn: loadPaidData
    },
    {
      subtab: 'received',
      fileInputId: 'received-file-input',
      uploadBtnId: 'upload-received-btn',
      viewTallyBtnId: 'view-uploaded-received-btn',
      downloadBtnId: 'download-received-btn',
      uploadUrl: '/api/accounts/upload-received',
      downloadType: 'received',
      refreshFn: loadReceivedData
    }
  ];

  configs.forEach(cfg => {
    const fileInput = document.getElementById(cfg.fileInputId);
    const uploadBtn = document.getElementById(cfg.uploadBtnId);
    const viewTallyBtn = document.getElementById(cfg.viewTallyBtnId);
    const downloadBtn = document.getElementById(cfg.downloadBtnId);

    // Hide upload for admin and manager
    if (isReadOnlyRole) {
      if (uploadBtn) uploadBtn.style.display = 'none';
      if (fileInput) fileInput.style.display = 'none';
    }

    if (uploadBtn && fileInput) {
      uploadBtn.addEventListener('click', () => {
        fileInput.value = '';
      });

      fileInput.addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (!file) return;

        const formData = new FormData();
        formData.append('tally_file', file);
        formData.append('branch', currentBranch);

        uploadBtn.style.pointerEvents = 'none';
        uploadBtn.style.opacity = '0.7';
        const originalText = uploadBtn.innerHTML;
        uploadBtn.innerHTML = '<span>⏳ Uploading & Parsing...</span>';

        try {
          const token = getToken();
          const res = await fetch(`${cfg.uploadUrl}?branch=${currentBranch}`, {
            method: 'POST',
            headers: token ? { 'Authorization': `Bearer ${token}` } : {},
            body: formData
          });

          const data = await res.json();
          if (res.ok && data.success) {
            showToast(`✅ ${data.message}`, 'success');

            if (cfg.subtab === 'ap') apCurrentPage = 1;
            if (cfg.subtab === 'ar') arCurrentPage = 1;
            if (cfg.subtab === 'billing') billingCurrentPage = 1;
            if (cfg.subtab === 'paid') paidCurrentPage = 1;
            if (cfg.subtab === 'received') receivedCurrentPage = 1;

            if (data.month) {
              const monthFilterSelect = document.getElementById('month-filter-select');
              if (monthFilterSelect) monthFilterSelect.value = data.month;
              tabMonthFilters[getActiveFilterKey()] = data.month;
            }
            if (data.year) {
              const yearFilterSelect = document.getElementById('year-filter-select');
              if (yearFilterSelect) yearFilterSelect.value = data.year;
              tabYearFilters[getActiveFilterKey()] = data.year;
            }

            await cfg.refreshFn();
          } else {
            showToast(`❌ ${data.error || 'Upload failed'}`, 'error');
          }
        } catch (err) {
          console.error(`Upload error for ${cfg.subtab}:`, err);
          showToast(`❌ Error: ${err.message}`, 'error');
        } finally {
          uploadBtn.style.pointerEvents = 'auto';
          uploadBtn.style.opacity = '1';
          uploadBtn.innerHTML = originalText;
          fileInput.value = '';
        }
      });
    }

    if (viewTallyBtn) {
      viewTallyBtn.addEventListener('click', () => {
        openUploadedTallyModal(cfg.subtab);
      });
    }

    if (downloadBtn) {
      downloadBtn.addEventListener('click', () => {
        downloadReportFile(cfg.downloadType, null, downloadBtn);
      });
    }
  });

  // Balance view toggles
  const togglePaid = document.getElementById('balance-toggle-paid');
  const toggleReceived = document.getElementById('balance-toggle-received');
  const headerDownloadOutstandingBtn = document.getElementById('header-download-outstanding-btn');
  if (headerDownloadOutstandingBtn) {
    headerDownloadOutstandingBtn.addEventListener('click', () => {
      downloadReportFile('outstanding', null, headerDownloadOutstandingBtn);
    });
  }

  const downloadBalanceBtn = document.getElementById('download-balance-btn');

  if (downloadBalanceBtn) {
    downloadBalanceBtn.addEventListener('click', () => {
      downloadReportFile('balance', balanceActiveType, downloadBalanceBtn);
    });
  }

  const downloadCommercialBtn = document.getElementById('download-commercial-btn');
  if (downloadCommercialBtn) {
    downloadCommercialBtn.addEventListener('click', () => {
      downloadReportFile('commercial', null, downloadCommercialBtn);
    });
  }

  if (togglePaid) {
    togglePaid.addEventListener('click', () => {
      balanceActiveType = 'paid';
      balanceCurrentPage = 1;
      togglePaid.style.background = '#2563eb';
      togglePaid.style.color = '#ffffff';
      togglePaid.style.boxShadow = '0 1px 3px rgba(37,99,235,0.25)';
      if (toggleReceived) {
        toggleReceived.style.background = 'transparent';
        toggleReceived.style.color = '#475569';
        toggleReceived.style.boxShadow = 'none';
      }
      loadBalanceData();
    });
  }

  if (toggleReceived) {
    toggleReceived.addEventListener('click', () => {
      balanceActiveType = 'received';
      balanceCurrentPage = 1;
      toggleReceived.style.background = '#2563eb';
      toggleReceived.style.color = '#ffffff';
      toggleReceived.style.boxShadow = '0 1px 3px rgba(37,99,235,0.25)';
      if (togglePaid) {
        togglePaid.style.background = 'transparent';
        togglePaid.style.color = '#475569';
        togglePaid.style.boxShadow = 'none';
      }
      loadBalanceData();
    });
  }
}

const subtabDataCounts = { ap: 0, ar: 0, billing: 0, paid: 0, received: 0, balance: 0, commercial: 0 };

function hasSubtabData(downloadType) {
  if (downloadType === 'outstanding' || downloadType === 'commercial') return true;
  const map = {
    'outstanding': 'ap',
    'payable': 'ap',
    'ap': 'ap',
    'receivable': 'ar',
    'ar': 'ar',
    'billing': 'billing',
    'paid': 'paid',
    'received': 'received',
    'balance': 'balance',
    'commercial': 'commercial'
  };
  const key = map[downloadType] || downloadType;

  // 1. Direct count check if already loaded
  if (subtabDataCounts[key] !== undefined && subtabDataCounts[key] === 0) {
    return false;
  }

  // 2. DOM table body check
  const tbodyMap = {
    'ap': 'ap-data-tbody',
    'ar': 'ar-data-tbody',
    'billing': 'billing-data-tbody',
    'paid': 'paid-data-tbody',
    'received': 'received-data-tbody',
    'balance': 'balance-data-tbody',
    'commercial': 'commercial-data-tbody'
  };
  const tbodyId = tbodyMap[key];
  if (tbodyId) {
    const tbody = document.getElementById(tbodyId);
    if (tbody) {
      const text = tbody.innerText || tbody.textContent || '';
      if (text.includes('No Accounts Payable') || text.includes('No Advanced Payments') || text.includes('No Pending Payments') || text.includes('No Overdue Payments') || text.includes('No Accounts Receivable') ||
        text.includes('No Billing Data') || text.includes('No Payment Entries') ||
        text.includes('No Receipt Entries') || text.includes('No balance entries') ||
        text.includes('No entries') || text.includes('No data')) {
        return false;
      }
      const trs = tbody.querySelectorAll('tr');
      if (trs.length === 1 && trs[0].querySelector('td[colspan]')) {
        return false;
      }
      if (trs.length === 0) return false;
    }
  }

  return true;
}

async function downloadReportFile(downloadType, balanceType = null, btnElement = null) {
  // Check if there is data present for the selected month/year
  if (downloadType !== 'outstanding' && downloadType !== 'commercial' && !hasSubtabData(downloadType)) {
    showToast('no entry download not possible', 'error');
    return;
  }

  const m = getActiveMonth();
  const y = getActiveYear();
  const token = getToken();
  let originalHtml = '';

  if (btnElement) {
    btnElement.style.pointerEvents = 'none';
    btnElement.style.opacity = '0.7';
    originalHtml = btnElement.innerHTML;
    btnElement.innerHTML = '<span>⏳ Preparing Download...</span>';
  }

  try {
    const subtabPrefixMap = {
      'outstanding': 'ap',
      'payable': 'ap',
      'ap': 'ap',
      'receivable': 'ar',
      'ar': 'ar',
      'billing': 'billing',
      'paid': 'paid',
      'received': 'received',
      'balance': 'balance',
      'commercial': 'commercial'
    };
    const prefix = subtabPrefixMap[downloadType] || downloadType;
    const fromEl = document.getElementById(`${prefix}-export-from-date`);
    const toEl = document.getElementById(`${prefix}-export-to-date`);
    const partyEl = document.getElementById(`${prefix}-export-party-select`);

    const fromDate = fromEl ? fromEl.value : '';
    const toDate = toEl ? toEl.value : '';
    const partyVal = partyEl ? partyEl.value : '';

    let url = `/accounts/download-report?type=${encodeURIComponent(downloadType)}&branch=${encodeURIComponent(currentBranch)}`;
    if (downloadType === 'outstanding' || downloadType === 'commercial') {
      url += `&month=all&year=all`;
      if (fromDate) url += `&from_date=${encodeURIComponent(fromDate)}`;
      if (toDate) url += `&to_date=${encodeURIComponent(toDate)}`;
    } else if (fromDate || toDate) {
      url += `&month=all&year=all`;
      if (fromDate) url += `&from_date=${encodeURIComponent(fromDate)}`;
      if (toDate) url += `&to_date=${encodeURIComponent(toDate)}`;
    } else {
      url += `&month=${encodeURIComponent(m)}&year=${encodeURIComponent(y)}`;
    }

    if (downloadType === 'payable') {
      url += `&subtab=${encodeURIComponent(currentAPSubtab || 'pending')}`;
    }
    if (downloadType === 'balance' && balanceType) {
      url += `&balance_type=${encodeURIComponent(balanceType)}`;
    }
    if (partyVal && partyVal !== 'all') url += `&party=${encodeURIComponent(partyVal)}`;

    if (token) {
      url += `&token=${encodeURIComponent(token)}`;
    }

    const res = await apiFetch(url);
    if (!res || !res.ok) {
      let errMsg = 'no entry download not possible';
      try {
        const errJson = await res.json();
        if (errJson && errJson.error) errMsg = errJson.error;
      } catch (e) { }
      showToast(errMsg, 'error');
      return;
    }

    const blob = await res.blob();
    const disposition = res.headers ? res.headers.get('Content-Disposition') : null;
    let fileName = `${m || 'All'}_${capitalize(downloadType)}_Report.xlsx`;
    if (fromDate || toDate) {
      const dateLabel = (fromDate && toDate) ? `${fromDate}_to_${toDate}` : (fromDate ? `from_${fromDate}` : `upto_${toDate}`);
      if (downloadType === 'outstanding') {
        fileName = `${dateLabel}_Outstanding_Statement.xlsx`;
      } else if (downloadType === 'payable' && currentAPSubtab) {
        if (currentAPSubtab === 'overdue') {
          fileName = `${dateLabel}_Overdue_Payables_Report.xlsx`;
        } else if (currentAPSubtab === 'advanced') {
          fileName = `${dateLabel}_Advanced_Payment_Report.xlsx`;
        } else {
          fileName = `${dateLabel}_Pending_Payables_Report.xlsx`;
        }
      } else {
        fileName = `${dateLabel}_${capitalize(downloadType)}_Report.xlsx`;
      }
    } else {
      if (downloadType === 'outstanding') {
        fileName = `${m || 'All'}_Outstanding_Statement.xlsx`;
      } else if (downloadType === 'payable' && currentAPSubtab) {
        if (currentAPSubtab === 'overdue') {
          fileName = `${m || 'All'}_Overdue_Payables_Report.xlsx`;
        } else if (currentAPSubtab === 'advanced') {
          fileName = `${m || 'All'}_Advanced_Payment_Report.xlsx`;
        } else {
          fileName = `${m || 'All'}_Pending_Payables_Report.xlsx`;
        }
      }
    }
    if (disposition && disposition.includes('filename=')) {
      const match = disposition.match(/filename="?([^";]+)"?/);
      if (match && match[1]) fileName = match[1];
    }

    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => { try { URL.revokeObjectURL(objectUrl); } catch (e) { } }, 60000);

    showToast(`✅ ${fileName} downloaded successfully!`, 'success');
  } catch (err) {
    console.error('Download error:', err);
    showToast(err.message || 'no entry download not possible', 'error');
  } finally {
    if (btnElement) {
      btnElement.style.pointerEvents = 'auto';
      btnElement.style.opacity = '1';
      btnElement.innerHTML = originalHtml;
    }
  }
}

// ═════════════════════════════════════════════════════════════════════════════
// 1. ACCOUNTS PAYABLE (AP) DATA LOADER & SUBTABS
// ═════════════════════════════════════════════════════════════════════════════

let allPayableList = [];
let allReceivableList = [];
let allBillingList = [];
let allPaidList = [];
let allReceivedList = [];
let allBalanceList = [];
let currentAPSubtab = 'pending'; // 'pending' | 'overdue' | 'advanced'

function parseItemDate(dStr, rowItem = null) {
  if (dStr) {
    const s = String(dStr).trim();
    if (s) {
      const isoMatch = s.match(/^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})/);
      if (isoMatch) {
        return new Date(parseInt(isoMatch[1], 10), parseInt(isoMatch[2], 10) - 1, parseInt(isoMatch[3], 10)).getTime();
      }
      const dmyMatch = s.match(/^(\d{1,2})[-\/](\d{1,2})[-\/](\d{4})/);
      if (dmyMatch) {
        return new Date(parseInt(dmyMatch[3], 10), parseInt(dmyMatch[2], 10) - 1, parseInt(dmyMatch[1], 10)).getTime();
      }
      const d = new Date(s).getTime();
      if (!isNaN(d)) return d;
    }
  }

  if (rowItem && rowItem.month) {
    const monthMap = {
      'january': 1, 'february': 2, 'march': 3, 'april': 4, 'may': 5, 'june': 6,
      'july': 7, 'august': 8, 'september': 9, 'october': 10, 'november': 11, 'december': 12
    };
    const mNum = monthMap[String(rowItem.month).trim().toLowerCase()];
    if (mNum) {
      const y = parseInt(rowItem.year, 10) || new Date().getFullYear();
      return new Date(y, mNum - 1, 1).getTime();
    }
  }

  return null;
}

function isRowInDateRange(rowDateStr, fromDateVal, toDateVal, rowItem = null) {
  if (!fromDateVal && !toDateVal) return true;

  // Carried forward unpaid record continues to be active unless created after toDate
  if (rowItem && rowItem.is_carried_forward && (Number(rowItem.pending_amount) > 0 || Number(rowItem.balance_amount) > 0 || (rowItem.payment_records && rowItem.payment_records.length > 0))) {
    if (toDateVal) {
      const tTime = parseItemDate(toDateVal);
      const itemTime = parseItemDate(rowDateStr, rowItem);
      if (tTime !== null && itemTime !== null && itemTime > (tTime + 86400000 - 1)) return false;
    }
    return true;
  }

  const itemTime = parseItemDate(rowDateStr, rowItem);
  if (itemTime === null) return true;

  if (fromDateVal) {
    const fTime = parseItemDate(fromDateVal);
    if (fTime !== null && itemTime < fTime) return false;
  }
  if (toDateVal) {
    const tTime = parseItemDate(toDateVal);
    if (tTime !== null && itemTime > (tTime + 86400000 - 1)) return false;
  }
  return true;
}

function isRowMatchingParty(rowPartyStr, selectedPartyVal) {
  if (!selectedPartyVal || selectedPartyVal === 'all') return true;
  const rowP = (rowPartyStr || '').toLowerCase().trim();
  const selP = selectedPartyVal.toLowerCase().trim();
  return rowP === selP || rowP.includes(selP);
}

function populatePartyDropdown(subtab, list) {
  const selectEl = document.getElementById(`${subtab}-export-party-select`);
  if (!selectEl) return;
  const currentVal = selectEl.value;

  const partyKeyMap = {
    'ap': 'supplier_name',
    'ar': 'party_name',
    'billing': 'party_name',
    'paid': 'supplier_name',
    'received': 'customer_name',
    'balance': 'party_name'
  };
  const key = partyKeyMap[subtab] || 'party_name';

  const defaultLabelMap = {
    'ap': 'All Contractors / Suppliers',
    'ar': 'All Clients / Customers',
    'billing': 'All Clients / Parties',
    'paid': 'All Contractors / Suppliers',
    'received': 'All Clients / Customers',
    'balance': 'All Parties'
  };
  const defaultLabel = defaultLabelMap[subtab] || 'All Parties';

  const uniqueParties = Array.from(new Set(
    (list || []).map(r => (r[key] || r.party_name || r.supplier_name || r.customer_name || '').trim()).filter(Boolean)
  )).sort((a, b) => a.localeCompare(b));

  let html = `<option value="all">${defaultLabel}</option>`;
  uniqueParties.forEach(p => {
    html += `<option value="${escapeHtml(p)}">${escapeHtml(p)}</option>`;
  });
  selectEl.innerHTML = html;

  if (currentVal && (currentVal === 'all' || uniqueParties.includes(currentVal))) {
    selectEl.value = currentVal;
  } else {
    selectEl.value = 'all';
  }
}

function setAPSubtab(subtab, e) {
  if (e && e.stopPropagation) {
    e.stopPropagation();
    e.preventDefault();
  }
  currentAPSubtab = ['advanced', 'pending', 'overdue', 'wo_advanced', 'wo_pending', 'wo_overdue'].includes(subtab) ? subtab : 'pending';
  apCurrentPage = 1;
  renderAPTable();
}
window.setAPSubtab = setAPSubtab;

function renderAPTable() {
  const tbody = document.getElementById('ap-data-tbody');
  const statAmount = document.getElementById('stat-ap-amount');
  const statBills = document.getElementById('stat-ap-bills');
  const statSuppliers = document.getElementById('stat-ap-suppliers');
  const statOverdue = document.getElementById('stat-ap-overdue');
  const month = getActiveMonth();
  const year = getActiveYear();

  const fromEl = document.getElementById('ap-export-from-date');
  const toEl = document.getElementById('ap-export-to-date');
  const partyEl = document.getElementById('ap-export-party-select');
  const fromDate = fromEl ? fromEl.value : '';
  const toDate = toEl ? toEl.value : '';
  const partyVal = partyEl ? partyEl.value : '';

  const listToFilter = allPayableList.filter(r => {
    if (!isRowInDateRange(r.date, fromDate, toDate, r)) return false;
    if (!isRowMatchingParty(r.supplier_name, partyVal)) return false;
    return true;
  });

  // 1. Overdue: payment is not done after due date is over
  const isOverdueItem = r => Boolean((r.is_overdue || (typeof r.due_days === 'number' && r.due_days < 0)) && Number(r.pending_amount) > 0);

  // 2. Advance: advance payment was done, and NOT overdue
  const isAdvItem = r => !isOverdueItem(r) && Boolean(
    r.is_advance ||
    (r.payment_terms && /advance/i.test(r.payment_terms)) ||
    (r.advance_paid > 0) ||
    (r.advance_amount && parseFloat(String(r.advance_amount).replace(/[^0-9.]/g, '')) > 0)
  );

  // 3. Pending: normal IGR/PO linked payment within credit deadline
  const isPendingItem = r => !isOverdueItem(r) && !isAdvItem(r);

  const poListFiltered = listToFilter.filter(r => !r.is_wo_linked && r.source !== 'wo');
  const woListFiltered = listToFilter.filter(r => r.is_wo_linked || r.source === 'wo');

  const overdueList = poListFiltered.filter(isOverdueItem);
  const advancedList = poListFiltered.filter(isAdvItem);
  const pendingList = poListFiltered.filter(isPendingItem);

  const woOverdueList = woListFiltered.filter(isOverdueItem);
  const woAdvancedList = woListFiltered.filter(isAdvItem);
  const woPendingList = woListFiltered.filter(isPendingItem);

  // Auto-switch subtab on initial load if pending is empty but overdue has records
  if (currentAPSubtab === 'pending' && pendingList.length === 0 && overdueList.length > 0 && advancedList.length === 0) {
    currentAPSubtab = 'overdue';
  }

  // Update badges on subtab buttons
  const badgeAdv = document.getElementById('badge-ap-advanced');
  if (badgeAdv) badgeAdv.textContent = String(advancedList.length);
  const badgePending = document.getElementById('badge-ap-pending');
  if (badgePending) badgePending.textContent = String(pendingList.length);
  const badgeOverdue = document.getElementById('badge-ap-overdue');
  if (badgeOverdue) badgeOverdue.textContent = String(overdueList.length);

  const badgeWoAdv = document.getElementById('badge-ap-wo-advanced');
  if (badgeWoAdv) badgeWoAdv.textContent = String(woAdvancedList.length);
  const badgeWoPending = document.getElementById('badge-ap-wo-pending');
  if (badgeWoPending) badgeWoPending.textContent = String(woPendingList.length);
  const badgeWoOverdue = document.getElementById('badge-ap-wo-overdue');
  if (badgeWoOverdue) badgeWoOverdue.textContent = String(woOverdueList.length);

  // Update button active states and description
  const btnAdv = document.getElementById('ap-subtab-advanced-btn');
  const btnPending = document.getElementById('ap-subtab-pending-btn');
  const btnOverdue = document.getElementById('ap-subtab-overdue-btn');
  const btnWoAdv = document.getElementById('ap-subtab-wo-advanced-btn');
  const btnWoPending = document.getElementById('ap-subtab-wo-pending-btn');
  const btnWoOverdue = document.getElementById('ap-subtab-wo-overdue-btn');
  const descEl = document.getElementById('ap-subtab-desc');

  if (btnAdv) btnAdv.classList.toggle('active', currentAPSubtab === 'advanced');
  if (btnPending) btnPending.classList.toggle('active', currentAPSubtab === 'pending');
  if (btnOverdue) btnOverdue.classList.toggle('active', currentAPSubtab === 'overdue');
  if (btnWoAdv) btnWoAdv.classList.toggle('active', currentAPSubtab === 'wo_advanced');
  if (btnWoPending) btnWoPending.classList.toggle('active', currentAPSubtab === 'wo_pending');
  if (btnWoOverdue) btnWoOverdue.classList.toggle('active', currentAPSubtab === 'wo_overdue');

  const isWOSubtab = currentAPSubtab.startsWith('wo_');
  const thRef = document.getElementById('ap-th-ref');
  const thPo = document.getElementById('ap-th-po');
  const thOrdered = document.getElementById('ap-th-ordered');
  const thReceived = document.getElementById('ap-th-received');
  const thPending = document.getElementById('ap-th-pending');
  if (thRef) thRef.style.display = isWOSubtab ? 'none' : '';
  if (thPo) thPo.textContent = isWOSubtab ? 'WO. No.' : 'PO. No.';
  if (thOrdered) thOrdered.textContent = isWOSubtab ? 'QTY' : 'Ordered';
  if (thReceived) thReceived.style.display = isWOSubtab ? 'none' : '';
  if (thPending) thPending.style.display = isWOSubtab ? 'none' : '';

  if (currentAPSubtab === 'advanced') {
    if (descEl) descEl.textContent = 'Showing payments with advance paid during PO or IGR';
  } else if (currentAPSubtab === 'pending') {
    if (descEl) descEl.textContent = 'Showing normal PO & IGR linked payments within credit period';
  } else if (currentAPSubtab === 'overdue') {
    if (descEl) descEl.textContent = 'Showing bills & payments overdue past payment deadline';
  } else if (currentAPSubtab === 'wo_advanced') {
    if (descEl) descEl.textContent = 'Showing Work Orders with advance payment';
  } else if (currentAPSubtab === 'wo_pending') {
    if (descEl) descEl.textContent = 'Showing Work Order linked payments within credit period';
  } else if (currentAPSubtab === 'wo_overdue') {
    if (descEl) descEl.textContent = 'Showing Work Orders overdue past payment deadline';
  }

  let activeList = [];
  if (currentAPSubtab === 'advanced') {
    activeList = advancedList;
  } else if (currentAPSubtab === 'pending') {
    activeList = pendingList;
  } else if (currentAPSubtab === 'overdue') {
    activeList = overdueList;
  } else if (currentAPSubtab === 'wo_advanced') {
    activeList = woAdvancedList;
  } else if (currentAPSubtab === 'wo_pending') {
    activeList = woPendingList;
  } else if (currentAPSubtab === 'wo_overdue') {
    activeList = woOverdueList;
  }

  // Compute KPIs across all filtered payables for the period
  const totalPayable = listToFilter.reduce((sum, item) => {
    const p = (item.pending_amount !== undefined && item.pending_amount !== null && !isNaN(item.pending_amount))
      ? parseFloat(item.pending_amount)
      : (parseFloat(item.opening_amount) || 0);
    return sum + p;
  }, 0);
  const totalBills = listToFilter.length;
  const uniqueSuppliers = new Set(listToFilter.map(i => i.supplier_name).filter(Boolean)).size;
  const overdueCount = overdueList.length;

  if (statAmount) statAmount.innerHTML = formatCurrency(totalPayable);
  if (statBills) statBills.textContent = String(totalBills);
  if (statSuppliers) statSuppliers.textContent = String(uniqueSuppliers);
  if (statOverdue) statOverdue.textContent = String(overdueCount);

  apCurrentPage = renderGenericPagination({
    containerIds: ['ap-pagination-top', 'ap-pagination-bottom'],
    currentPage: apCurrentPage,
    totalItems: activeList.length,
    pageSize: ACCOUNTS_PAGE_SIZE,
    onPageChange: (newPage) => {
      apCurrentPage = newPage;
      renderAPTable();
    }
  });

  if (activeList.length === 0) {
    let emptySubtabTitle = 'No Payments';
    let emptySubtabDesc = '';
    let emptyIcon = '📄';

    if (currentAPSubtab === 'advanced' || currentAPSubtab === 'wo_advanced') {
      emptySubtabTitle = currentAPSubtab === 'wo_advanced' ? 'No WO Advanced Payments' : 'No Advanced Payments';
      emptySubtabDesc = 'When a payment is marked as Advanced during PO, WO, or IGR entry in Purchase, it will be reflected here.';
      emptyIcon = '💳';
    } else if (currentAPSubtab === 'pending' || currentAPSubtab === 'wo_pending') {
      emptySubtabTitle = currentAPSubtab === 'wo_pending' ? 'No WO Pending Payments' : 'No Pending Payments';
      emptySubtabDesc = currentAPSubtab === 'wo_pending' ? 'Work Order linked payments within credit deadline will appear here.' : 'Normal PO &amp; IGR linked payments within credit deadline will appear here.';
      emptyIcon = '⏳';
    } else if (currentAPSubtab === 'overdue' || currentAPSubtab === 'wo_overdue') {
      emptySubtabTitle = currentAPSubtab === 'wo_overdue' ? 'No WO Overdue Payments' : 'No Overdue Payments';
      emptySubtabDesc = 'Great job! No bills or vouchers are currently overdue past their payment deadline.';
      emptyIcon = '🎉';
    }

    const periodText = (fromDate && toDate) ? `${fromDate} to ${toDate}` : (fromDate ? `From ${fromDate}` : `Up to ${toDate}`);
    const timeLabel = (fromDate || toDate) ? periodText : `${month === 'all' ? 'Any Month' : month} ${year === 'all' ? '' : year}`;

    if (tbody) tbody.innerHTML = `
      <tr>
        <td colspan="${isWOSubtab ? 10 : 13}" style="text-align:center; padding:48px 24px; color:#64748b;">
          <div style="font-size:2.4rem; margin-bottom:8px;">${emptyIcon}</div>
          <div style="font-weight:700; color:#0f172a; font-size:1rem;">${emptySubtabTitle} for ${timeLabel}</div>
          <p style="margin:4px 0 0; font-size:0.85rem;">${emptySubtabDesc}</p>
        </td>
      </tr>
    `;
    return;
  }

  const startIdx = (apCurrentPage - 1) * ACCOUNTS_PAGE_SIZE;
  const pagedList = activeList.slice(startIdx, startIdx + ACCOUNTS_PAGE_SIZE);

  window.apItemCache = window.apItemCache || new Map();

  if (tbody) {
    tbody.innerHTML = pagedList.map((r, idx) => {
      const globalIdx = startIdx + idx;
      if (!r.id) {
        r.id = r.igr_id ? `igr_${r.igr_id}` : (r.po_no ? `po_${String(r.po_no).replace(/[^a-zA-Z0-9]/g, '_')}_${globalIdx}` : `ap_${globalIdx}`);
      }
      window.apItemCache.set(String(r.id), r);
      if (r.po_no && r.po_no !== '—') {
        window.apItemCache.set(String(r.po_no).trim(), r);
        window.apItemCache.set(`po_${String(r.po_no).trim().toLowerCase()}`, r);
      }
      if (r.ref_no && r.ref_no !== '—') {
        window.apItemCache.set(String(r.ref_no).trim(), r);
        window.apItemCache.set(`ref_${String(r.ref_no).trim().toLowerCase()}`, r);
      }
      window.apItemCache.set(`row_${globalIdx}`, r);
      // Linked PO Number cell
      const poNo = (r.po_no || '').trim();
      let poCellHtml = '<span style="color:#94a3b8; font-weight:600;">—</span>';
      if (poNo && poNo !== '—' && poNo !== '-') {
        poCellHtml = `
          <button type="button" class="btn-po-link" onclick="window.viewPurchaseOrder('${escapeHtml(poNo)}')"
            style="background:#eff6ff; color:#1d4ed8; border:1px solid #bfdbfe; padding:4px 10px; border-radius:6px; font-size:0.78rem; font-weight:700; cursor:pointer; display:inline-flex; align-items:center; gap:5px; transition:all 0.15s;"
            onmouseover="this.style.background='#dbeafe'; this.style.borderColor='#93c5fd';"
            onmouseout="this.style.background='#eff6ff'; this.style.borderColor='#bfdbfe';"
            title="Click to view Purchase Order ${escapeHtml(poNo)}">
            <span>📋</span>
            <span>${escapeHtml(poNo)}</span>
          </button>
        `;
      }

      // Realtime calculation of due date and due days
      let dueDays = r.due_days;
      let isOverdue = r.is_overdue || false;
      let overdueDays = r.overdue_days || 0;
      let dueDateStr = r.due_date_str || '';

      if (r.date) {
        const invDate = new Date(String(r.date).split(' ')[0]);
        if (!isNaN(invDate.getTime())) {
          invDate.setHours(0, 0, 0, 0);
          const today = new Date();
          today.setHours(0, 0, 0, 0);

          let creditDays = 30;
          if (r.payment_terms) {
            const m = String(r.payment_terms).match(/\d+/);
            if (m) creditDays = parseInt(m[0], 10);
          } else if (r.credit_days && r.credit_days > 0) {
            creditDays = r.credit_days;
          } else if (r.original_due_days && r.original_due_days > 0) {
            creditDays = r.original_due_days;
          } else if (typeof r.due_days === 'number' && r.due_days > 0 && !r.is_overdue) {
            creditDays = r.due_days;
          }

          const deadline = new Date(invDate.getTime() + creditDays * 24 * 60 * 60 * 1000);
          dueDateStr = deadline.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
          const diffMs = deadline.getTime() - today.getTime();
          dueDays = Math.ceil(diffMs / (24 * 60 * 60 * 1000));
          isOverdue = (dueDays < 0 && (Number(r.pending_amount) > 0));
          overdueDays = isOverdue ? Math.abs(dueDays) : 0;
        }
      }

      let dueDaysHtml = '—';
      if (Number(r.pending_amount) <= 0) {
        dueDaysHtml = `<span style="color:#16a34a; font-weight:700;">Settled</span>`;
      } else if (isOverdue) {
        dueDaysHtml = `
          <div style="font-weight:800; color:#dc2626; font-size:0.86rem; display:inline-flex; align-items:center; gap:4px;">
            <span>⚠️</span>
            <span>${overdueDays}d overdue</span>
          </div>
          <div style="font-size:0.72rem; color:#ef4444; margin-top:2px;">Deadline: ${dueDateStr}</div>
        `;
      } else if (dueDays === 0) {
        dueDaysHtml = `
          <div style="font-weight:800; color:#d97706; font-size:0.86rem;">Due Today</div>
          <div style="font-size:0.72rem; color:#64748b; margin-top:2px;">Deadline: ${dueDateStr}</div>
        `;
      } else {
        dueDaysHtml = `
          <div style="font-weight:700; color:#2563eb; font-size:0.86rem;">${dueDays}d</div>
          <div style="font-size:0.72rem; color:#64748b; margin-top:2px;">Deadline: ${dueDateStr}</div>
        `;
      }

      // Item quantities: Ordered, Received, Pending
      let orderedHtml = '<span style="color:#94a3b8; font-weight:600;">—</span>';
      let receivedHtml = '<span style="color:#94a3b8; font-weight:600;">—</span>';
      let pendingHtml = '<span style="color:#94a3b8; font-weight:600;">—</span>';

      if (r.ordered_qty && r.ordered_qty > 0) {
        const unitLabel = r.item_unit ? ` <span style="font-size:0.72rem; font-weight:500; color:#64748b;">${escapeHtml(r.item_unit)}</span>` : '';
        const rawUnitStr = r.item_unit ? ` ${escapeHtml(r.item_unit)}` : '';

        orderedHtml = `<span style="font-weight:700; color:#0f172a; font-size:0.84rem;">${Number(r.ordered_qty).toLocaleString('en-IN')}${unitLabel}</span>`;
        receivedHtml = `<span style="font-weight:700; color:#15803d; font-size:0.84rem;">${Number(r.received_qty || 0).toLocaleString('en-IN')}${unitLabel}</span>`;

        if (r.pending_item_balance > 0) {
          pendingHtml = `
            <div style="font-weight:800; color:#b45309; font-size:0.83rem; display:inline-flex; align-items:center; justify-content:center; gap:4px;">
              <span>📦</span>
              <span>${Number(r.pending_item_balance).toLocaleString('en-IN')}${rawUnitStr}</span>
            </div>
          `;
        } else {
          pendingHtml = `
            <div style="font-weight:700; color:#15803d; font-size:0.81rem; display:inline-flex; align-items:center; justify-content:center; gap:4px;">
              <span>✓</span>
              <span>All Received</span>
            </div>
          `;
        }
      }

      // Editable Status dropdown: Paid or Not Paid (with popup for Full, Half, and Remaining)
      const isFullyPaid = Number(r.pending_amount) <= 0 && Number(r.opening_amount) > 0;
      const isPartiallyPaid = Number(r.total_paid) > 0 && Number(r.pending_amount) > 0;

      const openingAmtVal = parseFloat(r.opening_amount || r.total_amount || 0);
      const balanceAmtVal = parseFloat(r.pending_amount !== undefined ? r.pending_amount : (r.balance_amount || 0));
      const paidAmtVal = parseFloat(r.total_paid || r.advance_paid || 0);
      const safeId = escapeHtml(r.id);
      const safePo = escapeHtml(r.po_no || '');
      const safeRef = escapeHtml(r.ref_no || '');
      const safeSup = escapeHtml(r.supplier_name || '');
      const safeUnit = escapeHtml(r.item_unit || '');

      const selectDataAttrs = `data-id="${safeId}" data-po="${safePo}" data-ref="${safeRef}" data-supplier="${safeSup}" data-opening="${openingAmtVal}" data-balance="${balanceAmtVal}" data-paid="${paidAmtVal}" data-ordered="${parseFloat(r.ordered_qty || 0)}" data-received="${parseFloat(r.received_qty || 0)}" data-pending="${parseFloat(r.pending_item_balance || 0)}" data-unit="${safeUnit}" data-igr="${r.igr_id || ''}" data-idx="${globalIdx}"`;

      let statusDropdownHtml = '';
      if (isFullyPaid) {
        statusDropdownHtml = `
          <div style="display:inline-flex; flex-direction:column; align-items:center; gap:3px;">
            <select class="ap-status-select ap-status-paid" ${selectDataAttrs} onchange="window.handleAPStatusChange('${safeId}', this.value, this)" title="Status: Paid (Click to change)">
              <option value="paid" selected>✓ Paid</option>
              <option value="not_paid">Not Paid (Reset)</option>
            </select>
            <span style="font-size:0.71rem; font-weight:700; color:#15803d;">Fully Settled</span>
          </div>
        `;
      } else if (isPartiallyPaid) {
        statusDropdownHtml = `
          <div style="display:inline-flex; flex-direction:column; align-items:center; gap:3px;">
            <select class="ap-status-select ap-status-partial" ${selectDataAttrs} onchange="window.handleAPStatusChange('${safeId}', this.value, this)" title="Partially paid. Click to pay remaining or reset">
              <option value="not_paid" selected>• Pending (Partial)</option>
              <option value="paid">💸 Paid (Remaining)</option>
              <option value="reset">↺ Reset Payments</option>
            </select>
            <div style="font-size:0.70rem; font-weight:700; color:#b45309; line-height:1.2; text-align:center;">
              Paid: ${formatCurrency(r.total_paid)}<br>Bal: ${formatCurrency(r.pending_amount)}
            </div>
          </div>
        `;
      } else {
        statusDropdownHtml = `
          <div style="display:inline-flex; flex-direction:column; align-items:center; gap:3px;">
            <select class="ap-status-select ap-status-pending" ${selectDataAttrs} onchange="window.handleAPStatusChange('${safeId}', this.value, this)" title="Click to record payment">
              <option value="not_paid" selected>• Not Paid</option>
              <option value="paid">💸 Paid</option>
            </select>
            ${isOverdue ? `<span style="font-size:0.70rem; font-weight:700; color:#dc2626;">Overdue</span>` : ''}
          </div>
        `;
      }

      // Amount cells reflecting total, advance paid in PO / IGR, and balance to pay
      let openingAmtHtml = `<span style="font-weight:700; color:#0f172a;">${formatCurrency(r.opening_amount)}</span>`;
      if (r.is_advance && r.advance_paid > 0) {
        const paidLabel = r.is_po_only ? 'PO Advance Paid' : (r.is_wo_linked ? 'WO Advance Paid' : 'Advance Paid');
        openingAmtHtml = `
          <div style="display:flex; flex-direction:column; align-items:flex-end; gap:2px;">
            <span style="font-weight:800; color:#0f172a; font-size:0.92rem;">${formatCurrency(r.opening_amount)}</span>
            <span style="font-size:0.70rem; color:#64748b; font-weight:700; text-transform:uppercase; letter-spacing:0.3px;">Total to be Paid</span>
            <div style="font-size:0.71rem; color:#6d28d9; font-weight:800; background:#f5f3ff; border:1px solid #ddd6fe; border-radius:5px; padding:2px 7px; margin-top:2px; display:inline-flex; align-items:center; gap:4px; box-shadow:0 1px 2px rgba(109,40,217,0.06);" title="Amount paid as advance">
              <span>💳</span>
              <span>${paidLabel}: ${formatCurrency(r.advance_paid)}</span>
            </div>
          </div>
        `;
      }

      let pendingPayableHtml = `<span style="font-weight:800; color:#1d4ed8;">${formatCurrency(r.pending_amount)}</span>`;
      if (r.is_advance && r.advance_paid > 0) {
        const isZero = Number(r.pending_amount) <= 0;
        pendingPayableHtml = `
          <div style="display:flex; flex-direction:column; align-items:flex-end; gap:2px;">
            <span style="font-weight:800; color:${isZero ? '#16a34a' : '#1d4ed8'}; font-size:0.95rem;">
              ${formatCurrency(r.pending_amount)}
            </span>
            <span style="font-size:0.71rem; color:${isZero ? '#16a34a' : '#2563eb'}; font-weight:700; margin-top:1px;">
              ${isZero ? '✓ Fully Settled by Advance' : 'Balance to be Paid'}
            </span>
          </div>
        `;
      }

      let poBadgeExtra = '';
      if (r.is_po_only) {
        poBadgeExtra = '<span style="margin-left:6px; font-size:0.68rem; background:#f5f3ff; color:#7c3aed; border:1px solid #ddd6fe; border-radius:4px; padding:1px 5px; font-weight:700;" title="Advance Paid during PO (Awaiting IGR)">PO Advance</span>';
      } else if (r.is_igr_linked) {
        poBadgeExtra = '<span style="margin-left:6px; font-size:0.68rem; background:#eff6ff; color:#2563eb; border:1px solid #bfdbfe; border-radius:4px; padding:1px 5px; font-weight:700;" title="Linked with IGR Invoice">IGR Linked</span>';
      } else if (r.is_wo_linked) {
        poBadgeExtra = '<span style="margin-left:6px; font-size:0.68rem; background:#ecfeff; color:#0e7490; border:1px solid #a5f3fc; border-radius:4px; padding:1px 5px; font-weight:700;" title="Linked with Work Order">WO Linked</span>';
      }

      const qtyCellHtml = isWOSubtab
        ? `<strong style="color:#0f172a;">${Number(r.ordered_qty || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}</strong> <span style="font-size:0.75rem; color:#64748b;">${escapeHtml(r.item_unit || r.unit || '')}</span>`
        : orderedHtml;

      return `
        <tr style="border-bottom: 1px solid #f1f5f9; transition: background 0.15s;" onmouseover="this.style.background='#f8fafc'" onmouseout="this.style.background='transparent'">
          <td style="padding:11px 14px; font-weight:700; color:#475569;">${startIdx + idx + 1}</td>
          <td style="padding:11px 14px; white-space:nowrap; color:#334155;">
            ${escapeHtml(r.date ? r.date.split(' ')[0] : '—')}
            ${r.is_carried_forward ? `<span style="margin-left:6px; font-size:0.68rem; background:#fef3c7; color:#92400e; border:1px solid #fde68a; border-radius:4px; padding:1px 5px; font-weight:700;" title="Carried forward from ${escapeHtml(r.origin_month || '')} ${escapeHtml(r.origin_year || '')}">B/F</span>` : ''}
          </td>
          ${isWOSubtab ? '' : `<td style="padding:11px 14px; font-weight:700; color:#2563eb;">${escapeHtml(r.ref_no || '—')}</td>`}
          <td style="padding:11px 14px; white-space:nowrap;">${poCellHtml}</td>
          <td style="padding:11px 14px; font-weight:700; color:#0f172a;">
            ${escapeHtml(r.supplier_name || '—')}
            ${poBadgeExtra}
          </td>
          <td style="padding:11px 14px; color:#64748b;"><span class="badge" style="background:#f1f5f9; color:#475569; padding:2px 8px; border-radius:6px; font-size:0.75rem;">${escapeHtml(r.category || 'Suppliers')}</span></td>
          <td style="padding:11px 14px; text-align:right; white-space:nowrap;">${qtyCellHtml}</td>
          ${isWOSubtab ? '' : `<td style="padding:11px 14px; text-align:right; white-space:nowrap;">${receivedHtml}</td>`}
          ${isWOSubtab ? '' : `<td style="padding:11px 14px; text-align:center; white-space:nowrap;">${pendingHtml}</td>`}
          <td style="padding:11px 14px; text-align:right; white-space:nowrap;">${openingAmtHtml}</td>
          <td style="padding:11px 14px; text-align:right; white-space:nowrap;">${pendingPayableHtml}</td>
          <td style="padding:11px 14px; text-align:center;">${dueDaysHtml}</td>
          <td style="padding:11px 14px; text-align:center;">${statusDropdownHtml}</td>
        </tr>
      `;
    }).join('');
  }
  if (typeof window.initAllTopScrollbars === "function") window.initAllTopScrollbars(); /* renderAPTable top scrollbar */
}

async function loadPayableData() {
  const tbody = document.getElementById('ap-data-tbody');
  if (tbody) tbody.innerHTML = `<tr><td colspan="13" style="text-align:center; padding:36px; color:#64748b;">Loading Accounts Payable...</td></tr>`;

  try {
    const month = getActiveMonth();
    const year = getActiveYear();

    const fromEl = document.getElementById('ap-export-from-date');
    const toEl = document.getElementById('ap-export-to-date');
    const fromDate = fromEl ? fromEl.value : '';
    const toDate = toEl ? toEl.value : '';

    let url = `/accounts/payable-data?branch=${encodeURIComponent(currentBranch)}`;
    if (fromDate || toDate) {
      url += `&month=all&year=all`;
      if (fromDate) url += `&from_date=${encodeURIComponent(fromDate)}`;
      if (toDate) url += `&to_date=${encodeURIComponent(toDate)}`;
    } else {
      url += `&month=${encodeURIComponent(month)}&year=${encodeURIComponent(year)}`;
    }

    const res = await apiFetch(url);
    if (!res || !res.ok) {
      if (tbody) tbody.innerHTML = `<tr><td colspan="11" style="text-align:center; padding:36px; color:#ef4444;">Failed to load Accounts Payable data</td></tr>`;
      return;
    }

    const payload = await res.json();
    const list = payload.data || [];

    // Ensure every record has a unique, deterministic ID
    list.forEach((r, idx) => {
      if (!r.id) {
        if (r.igr_id) r.id = `igr_${r.igr_id}`;
        else if (r.po_no && r.po_no !== '—') r.id = `po_${String(r.po_no).replace(/[^a-zA-Z0-9]/g, '_')}`;
        else if (r.ref_no && r.ref_no !== '—') r.id = `ref_${String(r.ref_no).replace(/[^a-zA-Z0-9]/g, '_')}`;
        else r.id = `ap_row_${idx}`;
      }
    });

    subtabDataCounts.ap = list.length;
    allPayableList = list;

    // Client-side fallback enrichment if backend data was cached or not yet enriched
    const hasUnenriched = list.some(r => r.ordered_qty === undefined);
    if (hasUnenriched) {
      try {
        const [poRes, igrRes] = await Promise.all([
          apiFetch(`/purchase/po?branch=${encodeURIComponent(currentBranch)}&month=all&year=all&_t=${Date.now()}`),
          apiFetch(`/purchase/igr?branch=${encodeURIComponent(currentBranch)}&month=all&year=all&_t=${Date.now()}`)
        ]);
        const poList = (poRes && poRes.ok) ? await poRes.json() : [];
        const igrList = (igrRes && igrRes.ok) ? await igrRes.json() : [];

        list.forEach(r => {
          if (r.ordered_qty !== undefined && r.pending_item_balance !== undefined) return;
          const targetPo = (r.po_no || '').trim().toLowerCase();
          const matchedPO = poList.find(p => (p.po_no || '').trim().toLowerCase() === targetPo);
          const matchedIgr = r.igr_id ? igrList.find(g => String(g.id) === String(r.igr_id)) : null;

          if (matchedPO) {
            const poOrdered = (Array.isArray(matchedPO.items) && matchedPO.items.length > 0)
              ? matchedPO.items.reduce((sum, it) => sum + (parseFloat(it.qty) || 0), 0)
              : (parseFloat(matchedPO.qty) || 0);
            const poUnit = (matchedPO.items && matchedPO.items[0] && matchedPO.items[0].unit) || matchedPO.unit || '';

            let igrRec = 0;
            if (matchedIgr) {
              igrRec = (Array.isArray(matchedIgr.items) && matchedIgr.items.length > 0)
                ? matchedIgr.items.reduce((sum, it) => sum + (parseFloat(it.qty) || 0), 0)
                : (parseFloat(matchedIgr.qty) || 0);
            }

            const allIgrs = igrList.filter(g => (g.po_no || '').trim().toLowerCase() === targetPo);
            const totalRec = allIgrs.length > 0
              ? allIgrs.reduce((sum, g) => sum + ((Array.isArray(g.items) && g.items.length > 0) ? g.items.reduce((s, it) => s + (parseFloat(it.qty) || 0), 0) : (parseFloat(g.qty) || 0)), 0)
              : igrRec;

            r.ordered_qty = poOrdered;
            r.received_qty = igrRec || totalRec;
            r.total_received_qty = totalRec;
            r.pending_item_balance = Math.max(0, poOrdered - totalRec);
            r.item_unit = r.item_unit || poUnit;

            if (matchedPO.advance_amount || (matchedPO.payment_terms && /advance/i.test(matchedPO.payment_terms))) {
              r.is_advance = true;
              let advStr = matchedPO.advance_amount || '';
              if (!advStr && matchedPO.payment_terms) {
                const m = matchedPO.payment_terms.match(/Paid:\s*([^)]+)/i) || matchedPO.payment_terms.match(/Advanced\s*[:\-\(]?\s*(?:Paid:\s*)?([0-9.,]+)/i);
                if (m && m[1]) advStr = m[1].trim();
              }
              r.advance_amount = advStr;
              const advNum = parseFloat(String(advStr).replace(/[^0-9.]/g, '')) || 0;
              r.advance_paid = advNum;
              const totalToPay = Number(r.opening_amount) || 0;
              r.total_amount = totalToPay;
              if (advNum > 0) {
                r.balance_amount = Math.max(0, totalToPay - advNum);
                r.pending_amount = r.balance_amount;
              }
            }
          }

          if (matchedIgr && (matchedIgr.advance_amount || (matchedIgr.payment_terms && /advance/i.test(matchedIgr.payment_terms)))) {
            r.is_advance = true;
            let advStr = r.advance_amount || matchedIgr.advance_amount || '';
            if (!advStr && matchedIgr.payment_terms) {
              const m = matchedIgr.payment_terms.match(/Paid:\s*([^)]+)/i) || matchedIgr.payment_terms.match(/Advanced\s*[:\-\(]?\s*(?:Paid:\s*)?([0-9.,]+)/i);
              if (m && m[1]) advStr = m[1].trim();
            }
            r.advance_amount = advStr;
            const advNum = parseFloat(String(advStr).replace(/[^0-9.]/g, '')) || 0;
            r.advance_paid = advNum;
            const totalToPay = Number(r.opening_amount) || Number(matchedIgr.invoice_value) || 0;
            r.total_amount = totalToPay;
            if (advNum > 0) {
              r.balance_amount = Math.max(0, totalToPay - advNum);
              r.pending_amount = r.balance_amount;
            }
          }

          if (r.payment_terms && /advance/i.test(r.payment_terms)) {
            r.is_advance = true;
            let advStr = r.advance_amount || '';
            if (!advStr) {
              const m = r.payment_terms.match(/Paid:\s*([^)]+)/i) || r.payment_terms.match(/Advanced\s*[:\-\(]?\s*(?:Paid:\s*)?([0-9.,]+)/i);
              if (m && m[1]) advStr = m[1].trim();
            }
            r.advance_amount = advStr;
            const advNum = parseFloat(String(advStr).replace(/[^0-9.]/g, '')) || 0;
            r.advance_paid = advNum;
            const totalToPay = Number(r.opening_amount) || 0;
            r.total_amount = totalToPay;
            if (advNum > 0) {
              r.balance_amount = Math.max(0, totalToPay - advNum);
              r.pending_amount = r.balance_amount;
            }
          }
        });
      } catch (err) {
        console.warn('Fallback enrichment error:', err);
      }
    }

    // Keep valid payable records (and if po_no is present, ensure positive quantity)
    allPayableList = allPayableList.filter(r => {
      if (!r) return false;
      if (r.po_no && r.po_no !== '—' && r.ordered_qty !== undefined) {
        return Number(r.ordered_qty) > 0;
      }
      return Boolean(r.po_no || r.igr_id || r.ref_no || r.supplier_name);
    });
    subtabDataCounts.ap = allPayableList.length;

    // Build and sync global lookup cache
    window.apItemCache = window.apItemCache || new Map();
    allPayableList.forEach((r, idx) => {
      if (!r.id) {
        r.id = r.igr_id ? `igr_${r.igr_id}` : (r.po_no ? `po_${String(r.po_no).replace(/[^a-zA-Z0-9]/g, '_')}_${idx}` : `ap_${idx}`);
      }
      window.apItemCache.set(String(r.id), r);
      if (r.po_no && r.po_no !== '—') window.apItemCache.set(`po_${r.po_no.trim().toLowerCase()}`, r);
      if (r.ref_no && r.ref_no !== '—') window.apItemCache.set(`ref_${r.ref_no.trim().toLowerCase()}`, r);
    });

    populatePartyDropdown('ap', allPayableList);
    renderAPTable();
  } catch (e) {
    console.error('Error loading payable data:', e);
    if (tbody) tbody.innerHTML = `<tr><td colspan="11" style="text-align:center; padding:36px; color:#ef4444;">Error loading Accounts Payable</td></tr>`;
  }
}

// ═════════════════════════════════════════════════════════════════════════════
// 2. ACCOUNTS RECEIVABLE (AR) DATA LOADER
// ═════════════════════════════════════════════════════════════════════════════

async function loadReceivableData() {
  const tbody = document.getElementById('ar-data-tbody');
  if (tbody) tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:36px; color:#64748b;">Loading Accounts Receivable...</td></tr>`;

  try {
    const month = getActiveMonth();
    const year = getActiveYear();

    const fromEl = document.getElementById('ar-export-from-date');
    const toEl = document.getElementById('ar-export-to-date');
    const fromDate = fromEl ? fromEl.value : '';
    const toDate = toEl ? toEl.value : '';

    let url = `/accounts/receivable-data?branch=${encodeURIComponent(currentBranch)}`;
    if (fromDate || toDate) {
      url += `&month=all&year=all`;
      if (fromDate) url += `&from_date=${encodeURIComponent(fromDate)}`;
      if (toDate) url += `&to_date=${encodeURIComponent(toDate)}`;
    } else {
      url += `&month=${encodeURIComponent(month)}&year=${encodeURIComponent(year)}`;
    }

    const res = await apiFetch(url);
    if (!res || !res.ok) {
      if (tbody) tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:36px; color:#ef4444;">Failed to load Accounts Receivable data</td></tr>`;
      return;
    }

    const payload = await res.json();
    const list = payload.data || [];
    subtabDataCounts.ar = list.length;
    allReceivableList = list;

    // Cache items for interactive status dropdown and receipt modal
    window.arItemCache = new Map();
    list.forEach((r, idx) => {
      if (!r.id) r.id = `ar_row_${idx}`;
      window.arItemCache.set(String(r.id), r);
    });

    populatePartyDropdown('ar', allReceivableList);
    renderARTable();
  } catch (e) {
    console.error('Error loading receivable data:', e);
    if (tbody) tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:36px; color:#ef4444;">Error loading Accounts Receivable</td></tr>`;
  }
}

function renderARTable() {
  const tbody = document.getElementById('ar-data-tbody');
  const statAmount = document.getElementById('stat-ar-rec-amount');
  const statBills = document.getElementById('stat-ar-rec-bills');
  const statClients = document.getElementById('stat-ar-rec-clients');
  const month = getActiveMonth();
  const year = getActiveYear();

  const fromEl = document.getElementById('ar-export-from-date');
  const toEl = document.getElementById('ar-export-to-date');
  const partyEl = document.getElementById('ar-export-party-select');
  const fromDate = fromEl ? fromEl.value : '';
  const toDate = toEl ? toEl.value : '';
  const partyVal = partyEl ? partyEl.value : '';

  const list = allReceivableList.filter(r => {
    if (!isRowInDateRange(r.date, fromDate, toDate, r)) return false;
    if (!isRowMatchingParty(r.party_name || r.customer_name, partyVal)) return false;
    return true;
  });

  const totalReceivable = list.reduce((sum, r) => sum + (parseFloat(r.pending_amount !== undefined ? r.pending_amount : (r.amount || r.total || 0)) || 0), 0);
  const totalInvoices = list.reduce((sum, r) => sum + (r.invoices_count || 1), 0);
  const totalClients = new Set(list.map(r => (r.party_name || r.customer_name || '').trim()).filter(Boolean)).size;

  if (statAmount) statAmount.innerHTML = formatCurrency(totalReceivable);
  if (statBills) {
    statBills.textContent = String(totalInvoices);
    statBills.title = `${totalInvoices} Invoices across ${list.length} site allocations`;
  }
  if (statClients) statClients.textContent = String(totalClients);

  arCurrentPage = renderGenericPagination({
    containerIds: ['ar-pagination-top', 'ar-pagination-bottom'],
    currentPage: arCurrentPage,
    totalItems: list.length,
    pageSize: ACCOUNTS_PAGE_SIZE,
    onPageChange: (newPage) => {
      arCurrentPage = newPage;
      renderARTable();
    }
  });

  if (list.length === 0) {
    const periodText = (fromDate && toDate) ? `${fromDate} to ${toDate}` : (fromDate ? `From ${fromDate}` : `Up to ${toDate}`);
    const timeLabel = (fromDate || toDate) ? periodText : `${month === 'all' ? 'Any Month' : month} ${year === 'all' ? '' : year}`;

    if (tbody) tbody.innerHTML = `
      <tr>
        <td colspan="7" style="text-align:center; padding:48px 24px; color:#64748b;">
          <div style="font-size:2.4rem; margin-bottom:8px;">📥</div>
          <div style="font-weight:700; color:#0f172a; font-size:1rem;">No Accounts Receivable for ${timeLabel}</div>
          <p style="margin:4px 0 0; font-size:0.85rem;">No receivable invoices found in billing data for this period.</p>
        </td>
      </tr>
    `;
    return;
  }

  const startIdx = (arCurrentPage - 1) * ACCOUNTS_PAGE_SIZE;
  const pagedList = list.slice(startIdx, startIdx + ACCOUNTS_PAGE_SIZE);

  if (tbody) {
    tbody.innerHTML = pagedList.map((r, idx) => {
      const globalIdx = startIdx + idx;
      const isFullyReceived = Number(r.pending_amount) <= 0 && Number(r.opening_amount || r.total_amount || r.amount) > 0;
      const isPartiallyReceived = Number(r.total_received) > 0 && Number(r.pending_amount) > 0;

      const openingAmtVal = parseFloat(r.opening_amount || r.total_amount || r.amount || 0);
      const balanceAmtVal = parseFloat(r.pending_amount !== undefined ? r.pending_amount : openingAmtVal);
      const receivedAmtVal = parseFloat(r.total_received || 0);
      const safeId = escapeHtml(r.id || `ar_row_${globalIdx}`);
      const safeParty = escapeHtml(r.party_name || r.customer_name || '');
      const safeSite = escapeHtml(r.site || '');
      const safeInv = escapeHtml(r.invoice_no || r.invoice || r.ref_no || '');
      const safeOtf = escapeHtml(r.otf_no || r.otf || '');

      const selectDataAttrs = `data-id="${safeId}" data-party="${safeParty}" data-site="${safeSite}" data-invoice="${safeInv}" data-otf="${safeOtf}" data-opening="${openingAmtVal}" data-balance="${balanceAmtVal}" data-received="${receivedAmtVal}" data-idx="${globalIdx}"`;

      let statusDropdownHtml = '';
      if (isFullyReceived) {
        statusDropdownHtml = `
          <div style="display:inline-flex; flex-direction:column; align-items:center; gap:3px;">
            <select class="ar-status-select ap-status-paid" ${selectDataAttrs} onchange="window.handleARStatusChange('${safeId}', this.value, this)" title="Status: Received (Click to change)">
              <option value="received" selected>✓ Received</option>
              <option value="not_received">Not Received (Reset)</option>
            </select>
            <span style="font-size:0.71rem; font-weight:700; color:#15803d;">Fully Received</span>
          </div>
        `;
      } else if (isPartiallyReceived) {
        statusDropdownHtml = `
          <div style="display:inline-flex; flex-direction:column; align-items:center; gap:3px;">
            <select class="ar-status-select ap-status-partial" ${selectDataAttrs} onchange="window.handleARStatusChange('${safeId}', this.value, this)" title="Partially received. Click to receive remaining or reset">
              <option value="not_received" selected>• Partial Received</option>
              <option value="received">💰 Received (Remaining)</option>
              <option value="half_received">🌓 Half Received</option>
              <option value="reset">↺ Reset Receipts</option>
            </select>
            <div style="font-size:0.70rem; font-weight:700; color:#b45309; line-height:1.2; text-align:center;">
              Recvd: ${formatCurrency(r.total_received)}<br>Bal: ${formatCurrency(r.pending_amount)}
            </div>
          </div>
        `;
      } else {
        statusDropdownHtml = `
          <div style="display:inline-flex; flex-direction:column; align-items:center; gap:3px;">
            <select class="ar-status-select ap-status-pending" ${selectDataAttrs} onchange="window.handleARStatusChange('${safeId}', this.value, this)" title="Click to record receipt">
              <option value="not_received" selected>• Not Received</option>
              <option value="received">💰 Received</option>
              <option value="half_received">🌓 Half Received</option>
            </select>
          </div>
        `;
      }

      let amountHtml = '';
      if (r.total_received > 0) {
        const isSettled = Number(r.pending_amount) <= 0;
        amountHtml = `
          <div style="display:flex; flex-direction:column; align-items:flex-end; gap:2px;">
            <span style="font-weight:800; color:${isSettled ? '#16a34a' : '#1d4ed8'}; font-size:0.92rem;">
              ${formatCurrency(r.pending_amount)}
            </span>
            <span style="font-size:0.70rem; color:#64748b; font-weight:700;">
              Total: ${formatCurrency(openingAmtVal)}
            </span>
            <div style="font-size:0.68rem; color:#059669; font-weight:800; background:#f0fdf4; border:1px solid #bbf7d0; border-radius:4px; padding:1px 6px; margin-top:1px;">
              <span>✓ Recvd: ${formatCurrency(r.total_received)}</span>
            </div>
          </div>
        `;
      } else {
        amountHtml = `
          <span style="font-weight:800; color:#1d4ed8; font-size:0.92rem;">
            ${formatCurrency(openingAmtVal)}
          </span>
        `;
      }

      return `
        <tr style="border-bottom: 1px solid #f1f5f9; transition: background 0.15s;" onmouseover="this.style.background='#f8fafc'" onmouseout="this.style.background='transparent'">
          <td style="padding:11px 14px; font-weight:700; color:#475569;">${globalIdx + 1}</td>
          <td style="padding:11px 14px; font-weight:700; color:#2563eb;">${escapeHtml(r.otf_no || r.otf || '—')}</td>
          <td style="padding:11px 14px; font-weight:700; color:#0f172a;">
            ${escapeHtml(r.invoice_no || r.invoice || r.ref_no || '—')}
            ${r.invoices_count > 1 ? `<span style="margin-left:6px; font-size:0.68rem; background:#eff6ff; color:#2563eb; border:1px solid #bfdbfe; border-radius:4px; padding:1px 5px; font-weight:600;" title="${r.invoices_count} invoices consolidated for this site">${r.invoices_count} inv</span>` : ''}
          </td>
          <td style="padding:11px 14px; font-weight:700; color:#0f172a;">${escapeHtml(r.party_name || r.customer_name || '—')}</td>
          <td style="padding:11px 14px; color:#334155;">
            <span style="display:inline-flex; align-items:center; gap:5px; font-weight:600; color:#0f172a; background:#f8fafc; border:1px solid #e2e8f0; padding:2px 8px; border-radius:6px; font-size:0.80rem;">
              <span>📍</span>
              <span>${escapeHtml(r.site || '—')}</span>
            </span>
          </td>
          <td style="padding:11px 14px; text-align:right; font-weight:800; color:#1d4ed8; white-space:nowrap; font-size:0.92rem;">
            ${amountHtml}
          </td>
          <td style="padding:11px 14px; text-align:center;">
            ${statusDropdownHtml}
          </td>
        </tr>
      `;
    }).join('');
  }
  if (typeof window.initAllTopScrollbars === "function") window.initAllTopScrollbars(); /* renderARTable top scrollbar */
}

// ═════════════════════════════════════════════════════════════════════════════
// 3. BILLING DATA LOADER
// ═════════════════════════════════════════════════════════════════════════════

async function loadBillingData() {
  const tbody = document.getElementById('billing-data-tbody');
  if (tbody) tbody.innerHTML = `<tr><td colspan="13" style="text-align:center; padding:36px; color:#64748b;">Loading Billing Data...</td></tr>`;

  try {
    const month = getActiveMonth();
    const year = getActiveYear();

    const fromEl = document.getElementById('billing-export-from-date');
    const toEl = document.getElementById('billing-export-to-date');
    const fromDate = fromEl ? fromEl.value : '';
    const toDate = toEl ? toEl.value : '';

    let url = `/accounts/billing-data?branch=${encodeURIComponent(currentBranch)}`;
    if (fromDate || toDate) {
      url += `&month=all&year=all`;
      if (fromDate) url += `&from_date=${encodeURIComponent(fromDate)}`;
      if (toDate) url += `&to_date=${encodeURIComponent(toDate)}`;
    } else {
      url += `&month=${encodeURIComponent(month)}&year=${encodeURIComponent(year)}`;
    }

    const res = await apiFetch(url);
    if (!res || !res.ok) {
      if (tbody) tbody.innerHTML = `<tr><td colspan="13" style="text-align:center; padding:36px; color:#ef4444;">Failed to load billing data</td></tr>`;
      return;
    }

    const payload = await res.json();
    const list = payload.data || [];
    subtabDataCounts.billing = list.length;
    allBillingList = list;

    populatePartyDropdown('billing', allBillingList);
    renderBillingTable();
  } catch (e) {
    console.error('Error loading billing data:', e);
    if (tbody) tbody.innerHTML = `<tr><td colspan="13" style="text-align:center; padding:36px; color:#ef4444;">Error loading Billing Data</td></tr>`;
  }
}

function renderBillingTable() {
  const tbody = document.getElementById('billing-data-tbody');
  const statRev = document.getElementById('stat-ar-revenue');
  const statItems = document.getElementById('stat-ar-items');
  const statQty = document.getElementById('stat-ar-qty');
  const statInvoices = document.getElementById('stat-ar-invoices');
  const month = getActiveMonth();
  const year = getActiveYear();

  const fromEl = document.getElementById('billing-export-from-date');
  const toEl = document.getElementById('billing-export-to-date');
  const partyEl = document.getElementById('billing-export-party-select');
  const fromDate = fromEl ? fromEl.value : '';
  const toDate = toEl ? toEl.value : '';
  const partyVal = partyEl ? partyEl.value : '';

  const list = allBillingList.filter(r => {
    if (!isRowInDateRange(r.date, fromDate, toDate, r)) return false;
    if (!isRowMatchingParty(r.party_name, partyVal)) return false;
    return true;
  });

  const totalRev = list.reduce((sum, r) => sum + (parseFloat(r.total) || 0), 0);
  const totalQty = list.reduce((sum, r) => sum + (parseFloat(r.qty) || 0), 0);
  const totalInvoices = new Set(list.map(r => r.invoice_no).filter(Boolean)).size;

  if (statRev) statRev.innerHTML = formatCurrency(totalRev);
  if (statItems) statItems.textContent = String(list.length);
  if (statQty) statQty.textContent = totalQty.toLocaleString('en-IN', { maximumFractionDigits: 2 });
  if (statInvoices) statInvoices.textContent = String(totalInvoices);

  billingCurrentPage = renderGenericPagination({
    containerIds: ['billing-pagination-top', 'billing-pagination-bottom'],
    currentPage: billingCurrentPage,
    totalItems: list.length,
    pageSize: ACCOUNTS_PAGE_SIZE,
    onPageChange: (newPage) => {
      billingCurrentPage = newPage;
      renderBillingTable();
    }
  });

  if (list.length === 0) {
    const periodText = (fromDate && toDate) ? `${fromDate} to ${toDate}` : (fromDate ? `From ${fromDate}` : `Up to ${toDate}`);
    const timeLabel = (fromDate || toDate) ? periodText : `${month === 'all' ? 'Any Month' : month} ${year === 'all' ? '' : year}`;

    if (tbody) tbody.innerHTML = `
      <tr>
        <td colspan="13" style="text-align:center; padding:48px 24px; color:#64748b;">
          <div style="font-size:2.4rem; margin-bottom:8px;">📊</div>
          <div style="font-weight:700; color:#0f172a; font-size:1rem;">No Billing Data for ${timeLabel}</div>
          <p style="margin:4px 0 0; font-size:0.85rem;">Adjust your From/To date filters or party selection, or upload a Tally Sales Register sheet.</p>
        </td>
      </tr>
    `;
    return;
  }

  const startIdx = (billingCurrentPage - 1) * ACCOUNTS_PAGE_SIZE;
  const pagedList = list.slice(startIdx, startIdx + ACCOUNTS_PAGE_SIZE);

  if (tbody) {
    tbody.innerHTML = pagedList.map((r, idx) => `
      <tr style="border-bottom: 1px solid #f1f5f9; transition: background 0.15s;" onmouseover="this.style.background='#f8fafc'" onmouseout="this.style.background='transparent'">
        <td style="padding:10px 12px; font-weight:700; color:#475569;">${startIdx + idx + 1}</td>
        <td style="padding:10px 12px; color:#334155;">${escapeHtml(r.month || '')}</td>
        <td style="padding:10px 12px; white-space:nowrap; color:#334155;">${escapeHtml(r.date ? r.date.split(' ')[0] : '')}</td>
        <td style="padding:10px 12px; font-weight:600; color:#2563eb;">${escapeHtml(r.otf || '')}</td>
        <td style="padding:10px 12px; font-weight:700; color:#0f172a;">${escapeHtml(r.invoice_no || '')}</td>
        <td style="padding:10px 12px; font-weight:600; color:#1e293b; max-width:220px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${escapeHtml(r.party_name || '')}">${escapeHtml(r.party_name || '')}</td>
        <td style="padding:10px 12px; color:#475569; max-width:180px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${escapeHtml(r.site || '')}">${escapeHtml(r.site || '')}</td>
        <td style="padding:10px 12px; font-weight:600; color:#0f172a;">${escapeHtml(r.product || '')}</td>
        <td style="padding:10px 12px; color:#475569;">${escapeHtml(r.raw_material || '')}</td>
        <td style="padding:10px 12px; color:#64748b;">${escapeHtml(r.units || '')}</td>
        <td style="padding:10px 12px; text-align:right; font-weight:600; color:#0f172a; white-space:nowrap;">${Number(r.qty || 0).toLocaleString('en-IN')}</td>
        <td style="padding:10px 12px; text-align:right; color:#475569; white-space:nowrap;">${formatCurrency(r.price, 2)}</td>
        <td style="padding:10px 12px; text-align:right; font-weight:800; color:#0f172a; white-space:nowrap;">${formatCurrency(r.total, 2)}</td>
      </tr>
    `).join('');
  }
  if (typeof window.initAllTopScrollbars === "function") window.initAllTopScrollbars(); /* renderBillingTable top scrollbar */
}

// ═════════════════════════════════════════════════════════════════════════════
// 4. AMOUNT PAID DATA LOADER
// ═════════════════════════════════════════════════════════════════════════════

async function loadPaidData() {
  const tbody = document.getElementById('paid-data-tbody');
  if (tbody) tbody.innerHTML = `<tr><td colspan="12" style="text-align:center; padding:36px; color:#64748b;">Loading Amount Paid Data...</td></tr>`;

  try {
    const month = getActiveMonth();
    const year = getActiveYear();

    const fromEl = document.getElementById('paid-export-from-date');
    const toEl = document.getElementById('paid-export-to-date');
    const fromDate = fromEl ? fromEl.value : '';
    const toDate = toEl ? toEl.value : '';

    let url = `/accounts/paid-data?branch=${encodeURIComponent(currentBranch)}`;
    if (fromDate || toDate) {
      url += `&month=all&year=all`;
      if (fromDate) url += `&from_date=${encodeURIComponent(fromDate)}`;
      if (toDate) url += `&to_date=${encodeURIComponent(toDate)}`;
    } else {
      url += `&month=${encodeURIComponent(month)}&year=${encodeURIComponent(year)}`;
    }

    const res = await apiFetch(url);
    if (!res || !res.ok) {
      if (tbody) tbody.innerHTML = `<tr><td colspan="12" style="text-align:center; padding:36px; color:#ef4444;">Failed to load Amount Paid data</td></tr>`;
      return;
    }

    const payload = await res.json();
    const list = payload.data || [];
    subtabDataCounts.paid = list.length;
    allPaidList = list;

    populatePartyDropdown('paid', allPaidList);
    renderPaidTable();
  } catch (e) {
    console.error('Error loading paid data:', e);
    if (tbody) tbody.innerHTML = `<tr><td colspan="12" style="text-align:center; padding:36px; color:#ef4444;">Error loading Amount Paid</td></tr>`;
  }
}

function renderPaidTable() {
  const tbody = document.getElementById('paid-data-tbody');
  const statAmount = document.getElementById('stat-paid-amount');
  const statCount = document.getElementById('stat-paid-count');
  const statSuppliers = document.getElementById('stat-paid-suppliers');
  const month = getActiveMonth();
  const year = getActiveYear();

  const fromEl = document.getElementById('paid-export-from-date');
  const toEl = document.getElementById('paid-export-to-date');
  const partyEl = document.getElementById('paid-export-party-select');
  const fromDate = fromEl ? fromEl.value : '';
  const toDate = toEl ? toEl.value : '';
  const partyVal = partyEl ? partyEl.value : '';

  const list = allPaidList.filter(r => {
    if (!isRowInDateRange(r.payment_date || r.date, fromDate, toDate, r)) return false;
    if (!isRowMatchingParty(r.supplier_name, partyVal)) return false;
    return true;
  });

  const totalPaid = list.reduce((sum, r) => sum + (parseFloat(r.amount_paid !== undefined ? r.amount_paid : r.amount) || 0), 0);
  const totalSuppliers = new Set(list.map(r => r.supplier_name).filter(Boolean)).size;

  if (statAmount) statAmount.innerHTML = formatCurrency(totalPaid);
  if (statCount) statCount.textContent = String(list.length);
  if (statSuppliers) statSuppliers.textContent = String(totalSuppliers);

  paidCurrentPage = renderGenericPagination({
    containerIds: ['paid-pagination-top', 'paid-pagination-bottom'],
    currentPage: paidCurrentPage,
    totalItems: list.length,
    pageSize: ACCOUNTS_PAGE_SIZE,
    onPageChange: (newPage) => {
      paidCurrentPage = newPage;
      renderPaidTable();
    }
  });

  if (list.length === 0) {
    const periodText = (fromDate && toDate) ? `${fromDate} to ${toDate}` : (fromDate ? `From ${fromDate}` : `Up to ${toDate}`);
    const timeLabel = (fromDate || toDate) ? periodText : `${month === 'all' ? 'Any Month' : month} ${year === 'all' ? '' : year}`;

    if (tbody) tbody.innerHTML = `
      <tr>
        <td colspan="12" style="text-align:center; padding:48px 24px; color:#64748b;">
          <div style="font-size:2.4rem; margin-bottom:8px;">💸</div>
          <div style="font-weight:700; color:#0f172a; font-size:1rem;">No Payment Entries for ${timeLabel}</div>
          <p style="margin:4px 0 0; font-size:0.85rem;">Recorded payments from Accounts Payable and uploaded Tally sheets will appear here.</p>
        </td>
      </tr>
    `;
    return;
  }

  const startIdx = (paidCurrentPage - 1) * ACCOUNTS_PAGE_SIZE;
  const pagedList = list.slice(startIdx, startIdx + ACCOUNTS_PAGE_SIZE);

  if (tbody) {
    tbody.innerHTML = pagedList.map((r, idx) => {
      // Linked PO
      const poNo = (r.po_no || '').trim();
      let poCellHtml = '<span style="color:#94a3b8; font-weight:600;">—</span>';
      if (poNo && poNo !== '—' && poNo !== '-') {
        poCellHtml = `
          <button type="button" class="btn-po-link" onclick="window.viewPurchaseOrder('${escapeHtml(poNo)}')"
            style="background:#eff6ff; color:#1d4ed8; border:1px solid #bfdbfe; padding:4px 10px; border-radius:6px; font-size:0.78rem; font-weight:700; cursor:pointer; display:inline-flex; align-items:center; gap:5px; transition:all 0.15s;"
            onmouseover="this.style.background='#dbeafe'; this.style.borderColor='#93c5fd';"
            onmouseout="this.style.background='#eff6ff'; this.style.borderColor='#bfdbfe';"
            title="Click to view Purchase Order ${escapeHtml(poNo)}">
            <span>📋</span>
            <span>${escapeHtml(poNo)}</span>
          </button>
        `;
      }

      // Item quantities: Ordered, Received, Pending
      let orderedHtml = '<span style="color:#94a3b8; font-weight:600;">—</span>';
      let receivedHtml = '<span style="color:#94a3b8; font-weight:600;">—</span>';
      let pendingHtml = '<span style="color:#94a3b8; font-weight:600;">—</span>';

      if (r.ordered_qty && r.ordered_qty > 0) {
        const unitLabel = r.item_unit ? ` <span style="font-size:0.72rem; font-weight:500; color:#64748b;">${escapeHtml(r.item_unit)}</span>` : '';
        const rawUnitStr = r.item_unit ? ` ${escapeHtml(r.item_unit)}` : '';
        orderedHtml = `<span style="font-weight:700; color:#0f172a; font-size:0.84rem;">${Number(r.ordered_qty).toLocaleString('en-IN')}${unitLabel}</span>`;
        receivedHtml = `<span style="font-weight:700; color:#15803d; font-size:0.84rem;">${Number(r.received_qty || 0).toLocaleString('en-IN')}${unitLabel}</span>`;
        if (r.pending_item_balance > 0) {
          pendingHtml = `
            <div style="font-weight:800; color:#b45309; font-size:0.83rem; display:inline-flex; align-items:center; justify-content:center; gap:4px;">
              <span>📦</span>
              <span>${Number(r.pending_item_balance).toLocaleString('en-IN')}${rawUnitStr}</span>
            </div>
          `;
        } else {
          pendingHtml = `
            <div style="font-weight:700; color:#15803d; font-size:0.81rem; display:inline-flex; align-items:center; justify-content:center; gap:4px;">
              <span>✓</span>
              <span>All Received</span>
            </div>
          `;
        }
      }

      const payDate = r.payment_date || (r.date ? r.date.split(' ')[0] : '—');
      const totPay = r.total_amount || r.opening_amount || 0;
      const amtPaid = (r.amount_paid !== undefined && r.amount_paid !== null) ? r.amount_paid : (r.amount || 0);
      const balRem = (r.balance_remaining !== undefined && r.balance_remaining !== null)
        ? r.balance_remaining
        : Math.max(0, totPay - amtPaid);

      let paymentBadge = '';
      if (r.payment_type === 'full') {
        paymentBadge = '<span style="margin-left:6px; font-size:0.68rem; background:#f0fdf4; color:#16a34a; border:1px solid #bbf7d0; border-radius:4px; padding:1px 5px; font-weight:700;">Full</span>';
      } else if (r.payment_type === 'half') {
        paymentBadge = '<span style="margin-left:6px; font-size:0.68rem; background:#fffbeb; color:#b45309; border:1px solid #fde68a; border-radius:4px; padding:1px 5px; font-weight:700;">Half / Partial</span>';
      } else if (r.payment_type === 'remaining') {
        paymentBadge = '<span style="margin-left:6px; font-size:0.68rem; background:#eff6ff; color:#2563eb; border:1px solid #bfdbfe; border-radius:4px; padding:1px 5px; font-weight:700;">Remaining</span>';
      }

      return `
        <tr style="border-bottom: 1px solid #f1f5f9; transition: background 0.15s;" onmouseover="this.style.background='#f8fafc'" onmouseout="this.style.background='transparent'">
          <td style="padding:11px 14px; font-weight:700; color:#475569;">${startIdx + idx + 1}</td>
          <td style="padding:11px 14px; white-space:nowrap; color:#0f172a; font-weight:600;">
            <span>📅 ${escapeHtml(payDate)}</span>
          </td>
          <td style="padding:11px 14px; font-weight:700; color:#2563eb;">${escapeHtml(r.ref_no || r.voucher_no || '—')}</td>
          <td style="padding:11px 14px; white-space:nowrap;">${poCellHtml}</td>
          <td style="padding:11px 14px; font-weight:700; color:#0f172a;">
            ${escapeHtml(r.supplier_name || '—')}
            ${paymentBadge}
          </td>
          <td style="padding:11px 14px; color:#64748b;"><span class="badge" style="background:#f1f5f9; color:#475569; padding:2px 8px; border-radius:6px; font-size:0.75rem;">${escapeHtml(r.category || 'Suppliers')}</span></td>
          <td style="padding:11px 14px; text-align:right; white-space:nowrap;">${orderedHtml}</td>
          <td style="padding:11px 14px; text-align:right; white-space:nowrap;">${receivedHtml}</td>
          <td style="padding:11px 14px; text-align:center; white-space:nowrap;">${pendingHtml}</td>
          <td style="padding:11px 14px; text-align:right; font-weight:700; color:#0f172a; white-space:nowrap;">${formatCurrency(totPay)}</td>
          <td style="padding:11px 14px; text-align:right; font-weight:800; color:#15803d; white-space:nowrap;">${formatCurrency(amtPaid)}</td>
          <td style="padding:11px 14px; text-align:right; font-weight:800; color:${balRem <= 0 ? '#16a34a' : '#b45309'}; white-space:nowrap;">
            ${balRem <= 0 ? '<span style="color:#16a34a;">₹ 0.00 <span style="font-size:0.72rem; font-weight:600;">(Settled)</span></span>' : formatCurrency(balRem)}
          </td>
        </tr>
      `;
    }).join('');
  }
  if (typeof window.initAllTopScrollbars === "function") window.initAllTopScrollbars(); /* renderPaidTable top scrollbar */
}

// ═════════════════════════════════════════════════════════════════════════════
// 5. AMOUNT RECEIVED DATA LOADER
// ═════════════════════════════════════════════════════════════════════════════

async function loadReceivedData() {
  const tbody = document.getElementById('received-data-tbody');
  if (tbody) tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:36px; color:#64748b;">Loading Amount Received Data...</td></tr>`;

  try {
    const month = getActiveMonth();
    const year = getActiveYear();

    const fromEl = document.getElementById('received-export-from-date');
    const toEl = document.getElementById('received-export-to-date');
    const fromDate = fromEl ? fromEl.value : '';
    const toDate = toEl ? toEl.value : '';

    let url = `/accounts/received-data?branch=${encodeURIComponent(currentBranch)}`;
    if (fromDate || toDate) {
      url += `&month=all&year=all`;
      if (fromDate) url += `&from_date=${encodeURIComponent(fromDate)}`;
      if (toDate) url += `&to_date=${encodeURIComponent(toDate)}`;
    } else {
      url += `&month=${encodeURIComponent(month)}&year=${encodeURIComponent(year)}`;
    }

    const res = await apiFetch(url);
    if (!res || !res.ok) {
      if (tbody) tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:36px; color:#ef4444;">Failed to load Amount Received data</td></tr>`;
      return;
    }

    const payload = await res.json();
    const list = payload.data || [];
    subtabDataCounts.received = list.length;
    allReceivedList = list;

    populatePartyDropdown('received', allReceivedList);
    renderReceivedTable();
  } catch (e) {
    console.error('Error loading received data:', e);
    if (tbody) tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:36px; color:#ef4444;">Error loading Amount Received</td></tr>`;
  }
}

function renderReceivedTable() {
  const tbody = document.getElementById('received-data-tbody');
  const statAmount = document.getElementById('stat-received-amount');
  const statCount = document.getElementById('stat-received-count');
  const statClients = document.getElementById('stat-received-clients');
  const month = getActiveMonth();
  const year = getActiveYear();

  const fromEl = document.getElementById('received-export-from-date');
  const toEl = document.getElementById('received-export-to-date');
  const partyEl = document.getElementById('received-export-party-select');
  const fromDate = fromEl ? fromEl.value : '';
  const toDate = toEl ? toEl.value : '';
  const partyVal = partyEl ? partyEl.value : '';

  const list = allReceivedList.filter(r => {
    if (!isRowInDateRange(r.date, fromDate, toDate, r)) return false;
    if (!isRowMatchingParty(r.customer_name, partyVal)) return false;
    return true;
  });

  const totalReceived = list.reduce((sum, r) => sum + (parseFloat(r.amount) || 0), 0);
  const totalClients = new Set(list.map(r => r.customer_name).filter(Boolean)).size;

  if (statAmount) statAmount.innerHTML = formatCurrency(totalReceived);
  if (statCount) statCount.textContent = String(list.length);
  if (statClients) statClients.textContent = String(totalClients);

  receivedCurrentPage = renderGenericPagination({
    containerIds: ['received-pagination-top', 'received-pagination-bottom'],
    currentPage: receivedCurrentPage,
    totalItems: list.length,
    pageSize: ACCOUNTS_PAGE_SIZE,
    onPageChange: (newPage) => {
      receivedCurrentPage = newPage;
      renderReceivedTable();
    }
  });

  if (list.length === 0) {
    const periodText = (fromDate && toDate) ? `${fromDate} to ${toDate}` : (fromDate ? `From ${fromDate}` : `Up to ${toDate}`);
    const timeLabel = (fromDate || toDate) ? periodText : `${month === 'all' ? 'Any Month' : month} ${year === 'all' ? '' : year}`;

    if (tbody) tbody.innerHTML = `
      <tr>
        <td colspan="8" style="text-align:center; padding:48px 24px; color:#64748b;">
          <div style="font-size:2.4rem; margin-bottom:8px;">💰</div>
          <div style="font-weight:700; color:#0f172a; font-size:1rem;">No Receipt Entries for ${timeLabel}</div>
          <p style="margin:4px 0 0; font-size:0.85rem;">Adjust your From/To date filters or client selection, or upload an Amount Received Tally sheet.</p>
        </td>
      </tr>
    `;
    return;
  }

  const startIdx = (receivedCurrentPage - 1) * ACCOUNTS_PAGE_SIZE;
  const pagedList = list.slice(startIdx, startIdx + ACCOUNTS_PAGE_SIZE);

  if (tbody) {
    tbody.innerHTML = pagedList.map((r, idx) => `
      <tr style="border-bottom: 1px solid #f1f5f9; transition: background 0.15s;" onmouseover="this.style.background='#f8fafc'" onmouseout="this.style.background='transparent'">
        <td style="padding:11px 14px; font-weight:700; color:#475569;">${startIdx + idx + 1}</td>
        <td style="padding:11px 14px; white-space:nowrap; color:#334155;">${escapeHtml(r.date ? r.date.split(' ')[0] : '—')}</td>
        <td style="padding:11px 14px; font-weight:700; color:#2563eb;">${escapeHtml(r.voucher_no || '—')}</td>
        <td style="padding:11px 14px; font-weight:700; color:#0f172a;">${escapeHtml(r.customer_name || '—')}</td>
        <td style="padding:11px 14px; color:#64748b;"><span class="badge" style="background:#eff6ff; color:#1d4ed8; padding:2px 8px; border-radius:6px; font-size:0.75rem; border:1px solid #bfdbfe;">${escapeHtml(r.voucher_type || 'Receipt')}</span></td>
        <td style="padding:11px 14px; color:#475569; font-size:0.8rem;">${escapeHtml(r.ref_no || '—')}</td>
        <td style="padding:11px 14px; text-align:right; font-weight:800; color:#0f172a; white-space:nowrap;">${formatCurrency(r.amount)}</td>
        <td style="padding:11px 14px; text-align:center; color:#64748b; font-size:0.8rem;">${escapeHtml(r.payment_mode || 'Bank/Cash')}</td>
      </tr>
    `).join('');
  }
  if (typeof window.initAllTopScrollbars === "function") window.initAllTopScrollbars(); /* renderReceivedTable top scrollbar */
}

// ═════════════════════════════════════════════════════════════════════════════
// 6. BALANCE DATA LOADER (To be PAID vs To Be RECEIVED)
// ═════════════════════════════════════════════════════════════════════════════

async function loadBalanceData() {
  const tbody = document.getElementById('balance-data-tbody');
  const statInvoicedTitle = document.getElementById('stat-balance-invoiced-title');
  const statSettledTitle = document.getElementById('stat-balance-settled-title');
  const statRemainingTitle = document.getElementById('stat-balance-remaining-title');
  const statInvoiced = document.getElementById('stat-balance-invoiced');
  const statSettled = document.getElementById('stat-balance-settled');
  const statRemaining = document.getElementById('stat-balance-remaining');
  const statCount = document.getElementById('stat-balance-count');

  const colPartyTitle = document.getElementById('balance-col-party-title');
  const colDueTitle = document.getElementById('balance-col-due-title');
  const colPaidTitle = document.getElementById('balance-col-paid-title');
  const colRemTitle = document.getElementById('balance-col-rem-title');

  if (balanceActiveType === 'paid') {
    if (statInvoicedTitle) statInvoicedTitle.textContent = 'Total Amount Payable';
    if (statSettledTitle) statSettledTitle.textContent = 'Total Amount Paid';
    if (statRemainingTitle) statRemainingTitle.textContent = 'Balance To be PAID';
    if (colPartyTitle) colPartyTitle.textContent = 'Supplier / Vendor Name';
    if (colDueTitle) colDueTitle.textContent = 'Total Payable (₹)';
    if (colPaidTitle) colPaidTitle.textContent = 'Total Paid (₹)';
    if (colRemTitle) colRemTitle.textContent = 'Balance To be Paid (₹)';
  } else {
    if (statInvoicedTitle) statInvoicedTitle.textContent = 'Total Amount Receivable';
    if (statSettledTitle) statSettledTitle.textContent = 'Total Amount Received';
    if (statRemainingTitle) statRemainingTitle.textContent = 'Balance To Be RECEIVED';
    if (colPartyTitle) colPartyTitle.textContent = 'Client / Customer Name';
    if (colDueTitle) colDueTitle.textContent = 'Total Receivable (₹)';
    if (colPaidTitle) colPaidTitle.textContent = 'Total Received (₹)';
    if (colRemTitle) colRemTitle.textContent = 'Balance To Be Received (₹)';
  }

  if (tbody) tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:36px; color:#64748b;">Computing real-time balance calculations...</td></tr>`;

  try {
    const month = getActiveMonth();
    const year = getActiveYear();

    const fromEl = document.getElementById('balance-export-from-date');
    const toEl = document.getElementById('balance-export-to-date');
    const fromDate = fromEl ? fromEl.value : '';
    const toDate = toEl ? toEl.value : '';

    let url = `/accounts/balance-data?type=${encodeURIComponent(balanceActiveType)}&branch=${encodeURIComponent(currentBranch)}`;
    if (fromDate || toDate) {
      url += `&month=all&year=all`;
      if (fromDate) url += `&from_date=${encodeURIComponent(fromDate)}`;
      if (toDate) url += `&to_date=${encodeURIComponent(toDate)}`;
    } else {
      url += `&month=${encodeURIComponent(month)}&year=${encodeURIComponent(year)}`;
    }

    const res = await apiFetch(url);
    if (!res || !res.ok) {
      if (tbody) tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:36px; color:#ef4444;">Failed to calculate balance statements</td></tr>`;
      return;
    }

    const payload = await res.json();
    const list = payload.data || [];
    subtabDataCounts.balance = list.length;
    allBalanceList = list;

    populatePartyDropdown('balance', allBalanceList);
    renderBalanceTable();
  } catch (e) {
    console.error('Error loading balance data:', e);
    if (tbody) tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:36px; color:#ef4444;">Error calculating Balance</td></tr>`;
  }
}

function renderBalanceTable() {
  const tbody = document.getElementById('balance-data-tbody');
  const statInvoiced = document.getElementById('stat-balance-invoiced');
  const statSettled = document.getElementById('stat-balance-settled');
  const statRemaining = document.getElementById('stat-balance-remaining');
  const statCount = document.getElementById('stat-balance-count');
  const month = getActiveMonth();
  const year = getActiveYear();

  const partyEl = document.getElementById('balance-export-party-select');
  const partyVal = partyEl ? partyEl.value : '';

  const list = allBalanceList.filter(r => {
    if (!isRowMatchingParty(r.party_name, partyVal)) return false;
    return true;
  });

  const totalInvoiced = list.reduce((sum, r) => sum + (parseFloat(r.total_invoiced) || 0), 0);
  const totalSettled = list.reduce((sum, r) => sum + (parseFloat(r.total_settled) || 0), 0);
  const totalBalance = list.reduce((sum, r) => sum + (parseFloat(r.balance) || 0), 0);

  if (statInvoiced) statInvoiced.innerHTML = formatCurrency(totalInvoiced);
  if (statSettled) statSettled.innerHTML = formatCurrency(totalSettled);
  if (statRemaining) statRemaining.innerHTML = formatCurrency(totalBalance);
  if (statCount) statCount.textContent = String(list.length);

  balanceCurrentPage = renderGenericPagination({
    containerIds: ['balance-pagination-top', 'balance-pagination-bottom'],
    currentPage: balanceCurrentPage,
    totalItems: list.length,
    pageSize: ACCOUNTS_PAGE_SIZE,
    onPageChange: (newPage) => {
      balanceCurrentPage = newPage;
      renderBalanceTable();
    }
  });

  if (list.length === 0) {
    const fromEl = document.getElementById('balance-export-from-date');
    const toEl = document.getElementById('balance-export-to-date');
    const fromDate = fromEl ? fromEl.value : '';
    const toDate = toEl ? toEl.value : '';
    const periodText = (fromDate && toDate) ? `${fromDate} to ${toDate}` : (fromDate ? `From ${fromDate}` : `Up to ${toDate}`);
    const timeLabel = (fromDate || toDate) ? periodText : `${month === 'all' ? 'Any Month' : month} ${year === 'all' ? '' : year}`;

    if (tbody) tbody.innerHTML = `
      <tr>
        <td colspan="6" style="text-align:center; padding:48px 24px; color:#64748b;">
          <div style="font-size:2.4rem; margin-bottom:8px;">⚖️</div>
          <div style="font-weight:700; color:#0f172a; font-size:1rem;">No balance entries for ${timeLabel}</div>
          <p style="margin:4px 0 0; font-size:0.85rem;">Adjust your From/To date filters or party selection, or upload the corresponding Tally sheets.</p>
        </td>
      </tr>
    `;
    return;
  }

  const startIdx = (balanceCurrentPage - 1) * ACCOUNTS_PAGE_SIZE;
  const pagedList = list.slice(startIdx, startIdx + ACCOUNTS_PAGE_SIZE);

  if (tbody) {
    tbody.innerHTML = pagedList.map((r, idx) => {
      const isSettled = r.balance <= 0;
      const isPartial = !isSettled && r.total_settled > 0;
      const statusColor = isSettled ? '#15803d' : (isPartial ? '#d97706' : '#dc2626');
      const statusBg = isSettled ? '#f0fdf4' : (isPartial ? '#fffbeb' : '#fef2f2');
      const statusBorder = isSettled ? '#bbf7d0' : (isPartial ? '#fde68a' : '#fecaca');

      return `
        <tr style="border-bottom: 1px solid #f1f5f9; transition: background 0.15s;" onmouseover="this.style.background='#f8fafc'" onmouseout="this.style.background='transparent'">
          <td style="padding:12px 14px; font-weight:700; color:#475569;">${startIdx + idx + 1}</td>
          <td style="padding:12px 14px; font-weight:700; color:#0f172a;">${escapeHtml(r.party_name)}</td>
          <td style="padding:12px 14px; text-align:right; font-weight:600; color:#334155; white-space:nowrap;">${formatCurrency(r.total_invoiced)}</td>
          <td style="padding:12px 14px; text-align:right; font-weight:600; color:#16a34a; white-space:nowrap;">${formatCurrency(r.total_settled)}</td>
          <td style="padding:12px 14px; text-align:right; font-weight:800; color:${r.balance > 0 ? '#dc2626' : '#15803d'}; white-space:nowrap;">${formatCurrency(r.balance)}</td>
          <td style="padding:12px 14px; text-align:center;">
            <span style="font-size:0.75rem; font-weight:800; padding:3px 10px; border-radius:12px; background:${statusBg}; color:${statusColor}; border:1px solid ${statusBorder};">
              ${escapeHtml(r.status)}
            </span>
          </td>
        </tr>
      `;
    }).join('');
  }
  if (typeof window.initAllTopScrollbars === "function") window.initAllTopScrollbars(); /* renderBalanceTable top scrollbar */
}

function setupExportFilters() {
  const filterConfigs = [
    { prefix: 'ap', reload: () => { apCurrentPage = 1; loadPayableData(); }, render: () => { apCurrentPage = 1; renderAPTable(); } },
    { prefix: 'ar', reload: () => { arCurrentPage = 1; loadReceivableData(); }, render: () => { arCurrentPage = 1; renderARTable(); } },
    { prefix: 'billing', reload: () => { billingCurrentPage = 1; loadBillingData(); }, render: () => { billingCurrentPage = 1; renderBillingTable(); } },
    { prefix: 'paid', reload: () => { paidCurrentPage = 1; loadPaidData(); }, render: () => { paidCurrentPage = 1; renderPaidTable(); } },
    { prefix: 'received', reload: () => { receivedCurrentPage = 1; loadReceivedData(); }, render: () => { receivedCurrentPage = 1; renderReceivedTable(); } },
    { prefix: 'balance', reload: () => { balanceCurrentPage = 1; loadBalanceData(); }, render: () => { balanceCurrentPage = 1; renderBalanceTable(); } },
    { prefix: 'commercial', reload: () => { commercialCurrentPage = 1; loadCommercialData(); }, render: () => { commercialCurrentPage = 1; renderCommercialTable(); } }
  ];

  filterConfigs.forEach(cfg => {
    const fromEl = document.getElementById(`${cfg.prefix}-export-from-date`);
    const toEl = document.getElementById(`${cfg.prefix}-export-to-date`);
    const partyEl = document.getElementById(`${cfg.prefix}-export-party-select`);

    let debounceTimer = null;
    const triggerReload = () => {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        cfg.reload();
      }, 250);
    };

    if (fromEl) {
      fromEl.addEventListener('change', () => cfg.reload());
      fromEl.addEventListener('input', triggerReload);
    }
    if (toEl) {
      toEl.addEventListener('change', () => cfg.reload());
      toEl.addEventListener('input', triggerReload);
    }
    if (partyEl) {
      partyEl.addEventListener('change', () => cfg.render());
    }
  });
}

// ═════════════════════════════════════════════════════════════════════════════
// 7. UPLOADED TALLY SHEETS MODAL & INSPECTOR
// ═════════════════════════════════════════════════════════════════════════════

let currentModalCategory = 'billing';

function setupUploadedTallyModal() {
  const modal = document.getElementById('uploaded-tally-modal');
  const closeBtn = document.getElementById('close-uploaded-tally-modal');
  const footerCloseBtn = document.getElementById('uploaded-tally-close-btn');

  const viewerModal = document.getElementById('tally-sheet-viewer-modal');
  const closeViewerBtn = document.getElementById('close-sheet-viewer-modal');

  const closeModal = () => {
    if (modal) modal.classList.add('hidden');
  };

  if (closeBtn) closeBtn.addEventListener('click', closeModal);
  if (footerCloseBtn) footerCloseBtn.addEventListener('click', closeModal);

  if (modal) {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeModal();
    });
  }

  const closeViewer = () => {
    if (viewerModal) viewerModal.classList.add('hidden');
  };

  if (closeViewerBtn) closeViewerBtn.addEventListener('click', closeViewer);
  if (viewerModal) {
    viewerModal.addEventListener('click', (e) => {
      if (e.target === viewerModal) closeViewer();
    });
  }
}

async function openUploadedTallyModal(category = 'billing') {
  currentModalCategory = category || activeSubTab || 'billing';
  const modal = document.getElementById('uploaded-tally-modal');
  const titleEl = document.getElementById('uploaded-tally-modal-title');
  const subtitleEl = document.getElementById('uploaded-tally-modal-subtitle');

  const categoryLabels = {
    ap: 'Accounts Payable',
    ar: 'Accounts Receivable',
    billing: 'Billing Data',
    paid: 'Amount Paid',
    received: 'Amount Received'
  };

  const label = categoryLabels[currentModalCategory] || 'Tally Sales Register';
  if (titleEl) titleEl.textContent = `Uploaded Tally Sheets — ${label}`;
  if (subtitleEl) subtitleEl.textContent = `View and inspect uploaded ${label} workbooks`;

  if (modal) modal.classList.remove('hidden');
  await loadUploadedTallySheets(currentModalCategory);
}

async function loadUploadedTallySheets(category) {
  const cat = category || currentModalCategory || activeSubTab || 'billing';
  const tbody = document.getElementById('uploaded-tally-tbody');
  const emptyState = document.getElementById('uploaded-tally-empty');
  const tableWrapper = document.getElementById('uploaded-tally-table-wrapper');
  const countLabel = document.getElementById('uploaded-tally-count-label');

  if (tbody) {
    tbody.innerHTML = `<tr><td colspan="3" style="text-align:center; padding:28px; color:#64748b;">Loading uploaded tally sheets...</td></tr>`;
  }

  try {
    const month = getActiveMonth();
    const year = getActiveYear();

    const res = await apiFetch(`/accounts/uploaded-tally-sheets?category=${encodeURIComponent(cat)}&month=${encodeURIComponent(month)}&year=${encodeURIComponent(year)}&branch=${encodeURIComponent(currentBranch)}`);
    if (!res || !res.ok) {
      if (tbody) tbody.innerHTML = `<tr><td colspan="3" style="text-align:center; padding:28px; color:#ef4444;">Failed to load uploaded sheets</td></tr>`;
      return;
    }

    const payload = await res.json();
    const sheets = payload.data || [];

    const monthText = month === 'all' ? 'All Months' : month;
    const yearText = year === 'all' ? 'All Years' : year;

    if (countLabel) {
      countLabel.textContent = `${sheets.length} sheet${sheets.length === 1 ? '' : 's'} (${monthText} ${year === 'all' ? '' : year})`;
    }

    if (sheets.length === 0) {
      if (tableWrapper) tableWrapper.classList.add('hidden');
      if (emptyState) {
        emptyState.innerHTML = `
          <div style="font-size:2.8rem; margin-bottom:8px;">📄</div>
          <h4 style="font-size:1.05rem; color:#0f172a; font-weight:700; margin:0 0 4px;">No Uploaded Tally Sheets</h4>
          <p style="font-size:0.85rem; margin:0; color:#64748b;">No Tally sheets found for <strong>${escapeHtml(monthText)} ${escapeHtml(year === 'all' ? '' : year)}</strong>.<br>Upload a sheet using the "Upload Tally Sheet" button.</p>
        `;
        emptyState.classList.remove('hidden');
      }
      return;
    }

    if (tableWrapper) tableWrapper.classList.remove('hidden');
    if (emptyState) emptyState.classList.add('hidden');

    if (tbody) {
      const TALLY_DELETE_WINDOW_MS = 10 * 60 * 60 * 1000;
      const isTrueAdmin = currentUser && currentUser.role === 'admin' && !currentUser.hasAdminPower;

      tbody.innerHTML = sheets.map((s, idx) => {
        const uploadedTime = s.uploaded_at ? new Date(s.uploaded_at).getTime() : 0;
        const unlockedTime = s.delete_unlocked_at ? new Date(s.delete_unlocked_at).getTime() : 0;
        const refTime = Math.max(uploadedTime, unlockedTime);
        const remainingMs = refTime ? (TALLY_DELETE_WINDOW_MS - (Date.now() - refTime)) : 0;
        const canDelete = isTrueAdmin || remainingMs > 0;
        const hrsLeft = remainingMs > 0 ? Math.floor(remainingMs / (1000 * 60 * 60)) : 0;
        const minsLeft = remainingMs > 0 ? Math.floor((remainingMs % (1000 * 60 * 60)) / (1000 * 60)) : 0;

        let deleteActionHtml = '';
        if (isTrueAdmin) {
          const approveBtn = s.delete_requested
            ? `<button type="button" class="btn btn-outline btn-sm btn-approve-tally-delete" data-id="${s.id}" data-name="${escapeHtml(s.original_filename)}"
                style="font-size:0.78rem; font-weight:700; padding:4px 10px; border-radius:6px; border-color:#6ee7b7; color:#047857; background:#ecfdf5; cursor:pointer;">
                🔓 Approve Delete
              </button>`
            : '';
          deleteActionHtml = `${approveBtn}
            <button type="button" class="btn btn-outline btn-sm btn-delete-tally-sheet" data-id="${s.id}" data-name="${escapeHtml(s.original_filename)}"
              style="font-size:0.78rem; font-weight:700; padding:4px 10px; border-radius:6px; border-color:#fca5a5; color:#dc2626; background:#fef2f2; cursor:pointer;">
              🗑️ Delete
            </button>`;
        } else if (canDelete) {
          deleteActionHtml = `
            <button type="button" class="btn btn-outline btn-sm btn-delete-tally-sheet" data-id="${s.id}" data-name="${escapeHtml(s.original_filename)}"
              title="Editable/Deletable (${hrsLeft}h ${minsLeft}m left)"
              style="font-size:0.78rem; font-weight:700; padding:4px 10px; border-radius:6px; border-color:#fca5a5; color:#dc2626; background:#fef2f2; cursor:pointer;">
              🗑️ Delete (${hrsLeft}h ${minsLeft}m)
            </button>`;
        } else if (s.delete_requested) {
          deleteActionHtml = `
            <span style="font-size:0.76rem; font-weight:700; padding:4px 10px; border-radius:6px; border:1px solid #fde68a; color:#b45309; background:#fffbeb; white-space:nowrap;">
              ⏳ Delete Requested
            </span>`;
        } else {
          deleteActionHtml = `
            <button type="button" class="btn btn-outline btn-sm btn-request-tally-delete" data-id="${s.id}" data-name="${escapeHtml(s.original_filename)}"
              title="10-hour delete window expired. Request Admin approval to delete."
              style="font-size:0.78rem; font-weight:700; padding:4px 10px; border-radius:6px; border-color:#fca5a5; color:#b91c1c; background:#ffffff; cursor:pointer;">
              🔒 Request Delete
            </button>`;
        }

        return `
        <tr style="border-bottom: 1px solid #f1f5f9; transition: background 0.15s;" onmouseover="this.style.background='#f8fafc'" onmouseout="this.style.background='transparent'">
          <td style="padding: 12px 16px; font-weight: 700; color: #475569;">${idx + 1}</td>
          <td style="padding: 12px 16px; color: #334155; font-weight: 600; white-space:nowrap;">
            📅 ${escapeHtml(s.date_str || new Date(s.uploaded_at).toLocaleString('en-IN'))}
          </td>
          <td style="padding: 12px 16px;">
            <div style="display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap;">
              <button type="button" class="btn-open-sheet-viewer" data-id="${s.id}"
                style="background:none; border:none; color:#1d4ed8; font-weight:700; font-size:0.88rem; cursor:pointer; text-decoration:none; display:inline-flex; align-items:center; gap:6px; text-align:left;">
                <span>📊 ${escapeHtml(s.original_filename)}</span>
              </button>
              <div style="display:inline-flex; align-items:center; gap:8px; flex-wrap:wrap;">
                <button type="button" class="btn btn-outline btn-sm btn-open-sheet-viewer" data-id="${s.id}"
                  style="font-size:0.78rem; font-weight:700; padding:4px 10px; border-radius:6px; border-color:#2563eb; color:#1d4ed8; background:#eff6ff; cursor:pointer;">
                  👁️ View Sheet
                </button>
                <a href="/api/accounts/uploaded-tally-sheets/${s.id}/download" class="btn btn-outline btn-sm"
                  style="font-size:0.78rem; font-weight:700; padding:4px 10px; border-radius:6px; border-color:#16a34a; color:#15803d; background:#f0fdf4; text-decoration:none; display:inline-flex; align-items:center; gap:4px;">
                  ⬇️ Download
                </a>
                ${deleteActionHtml}
              </div>
            </div>
          </td>
        </tr>
      `;
      }).join('');

      tbody.querySelectorAll('.btn-open-sheet-viewer').forEach(btn => {
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-id');
          viewTallySheetRaw(id);
        });
      });

      tbody.querySelectorAll('.btn-delete-tally-sheet').forEach(btn => {
        btn.addEventListener('click', async () => {
          const id = btn.getAttribute('data-id');
          const name = btn.getAttribute('data-name') || 'this Tally sheet';
          if (!confirm(`Delete "${name}"? All data imported from this sheet will be removed and reverted to the original data before upload.`)) return;
          const res = await apiFetch(`/accounts/uploaded-tally-sheets/${id}`, { method: 'DELETE' });
          const data = res ? await res.json().catch(() => ({})) : {};
          if (res && res.ok) {
            showToast(data.message || 'Tally sheet deleted and original data restored', 'success');
            await loadUploadedTallySheets(currentModalCategory);
            refreshActiveSubtabData();
          } else {
            showToast(data.error || 'Failed to delete Tally sheet', 'error');
          }
        });
      });

      tbody.querySelectorAll('.btn-request-tally-delete').forEach(btn => {
        btn.addEventListener('click', async () => {
          const id = btn.getAttribute('data-id');
          const res = await apiFetch(`/accounts/uploaded-tally-sheets/${id}/request-delete`, { method: 'POST' });
          const data = res ? await res.json().catch(() => ({})) : {};
          if (res && res.ok) {
            showToast('Delete request sent to Admin ✉️', 'info');
            await loadUploadedTallySheets(currentModalCategory);
          } else {
            showToast(data.error || 'Failed to send delete request', 'error');
          }
        });
      });

      tbody.querySelectorAll('.btn-approve-tally-delete').forEach(btn => {
        btn.addEventListener('click', async () => {
          const id = btn.getAttribute('data-id');
          if (!confirm('Approve delete permission for this Tally sheet (10-hour window)?')) return;
          const res = await apiFetch(`/accounts/uploaded-tally-sheets/${id}/approve-delete`, { method: 'POST' });
          const data = res ? await res.json().catch(() => ({})) : {};
          if (res && res.ok) {
            showToast('🔓 Delete approved for 10 hours', 'success');
            await loadUploadedTallySheets(currentModalCategory);
          } else {
            showToast(data.error || 'Failed to approve delete', 'error');
          }
        });
      });
    }

  } catch (err) {
    console.error('Error loading uploaded tally sheets:', err);
    if (tbody) tbody.innerHTML = `<tr><td colspan="3" style="text-align:center; padding:28px; color:#ef4444;">Error loading uploaded sheets</td></tr>`;
  }
}

async function viewTallySheetRaw(id) {
  const viewerModal = document.getElementById('tally-sheet-viewer-modal');
  const titleEl = document.getElementById('sheet-viewer-title');
  const subtitleEl = document.getElementById('sheet-viewer-subtitle');
  const tabsBar = document.getElementById('sheet-viewer-tabs-bar');
  const contentEl = document.getElementById('sheet-viewer-content');
  const downloadBtn = document.getElementById('sheet-viewer-download-btn');

  if (viewerModal) viewerModal.classList.remove('hidden');

  if (contentEl) {
    contentEl.innerHTML = `<div style="text-align:center; padding:60px 20px; color:#64748b;">Loading workbook contents...</div>`;
  }
  if (tabsBar) tabsBar.innerHTML = '';

  try {
    const res = await apiFetch(`/accounts/uploaded-tally-sheets/${id}/raw`);
    if (!res || !res.ok) {
      if (contentEl) contentEl.innerHTML = `<div style="text-align:center; padding:60px 20px; color:#ef4444;">Failed to load workbook on server</div>`;
      return;
    }

    const payload = await res.json();
    if (titleEl) titleEl.textContent = payload.original_filename;
    if (subtitleEl) subtitleEl.textContent = `Uploaded on: ${payload.date_str}`;
    if (downloadBtn) downloadBtn.href = `/api/accounts/uploaded-tally-sheets/${id}/download`;

    const sheetNames = payload.sheet_names || [];
    const sheetsData = payload.sheets || {};

    if (sheetNames.length === 0) {
      if (contentEl) contentEl.innerHTML = `<div style="text-align:center; padding:60px 20px; color:#64748b;">No sheets found in workbook</div>`;
      return;
    }

    if (tabsBar) {
      tabsBar.innerHTML = sheetNames.map((name, i) => `
        <button type="button" class="sheet-tab-btn ${i === 0 ? 'active' : ''}" data-sheet="${escapeHtml(name)}"
          style="padding:6px 14px; font-size:0.8rem; font-weight:700; border-radius:6px; border:none; cursor:pointer; background:${i === 0 ? '#2563eb' : '#334155'}; color:#ffffff; white-space:nowrap;">
          📄 ${escapeHtml(name)}
        </button>
      `).join('');

      tabsBar.querySelectorAll('.sheet-tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          tabsBar.querySelectorAll('.sheet-tab-btn').forEach(b => {
            b.style.background = '#334155';
          });
          btn.style.background = '#2563eb';
          const name = btn.dataset.sheet;
          renderSheetGrid(sheetsData[name] || []);
        });
      });
    }

    renderSheetGrid(sheetsData[sheetNames[0]] || []);

  } catch (err) {
    console.error('Error viewing raw sheet:', err);
    if (contentEl) contentEl.innerHTML = `<div style="text-align:center; padding:60px 20px; color:#ef4444;">Error viewing sheet: ${err.message}</div>`;
  }
}

function renderSheetGrid(rows) {
  const contentEl = document.getElementById('sheet-viewer-content');
  if (!contentEl) return;

  if (!rows || rows.length === 0) {
    contentEl.innerHTML = `<div style="text-align:center; padding:60px 20px; color:#64748b;">This sheet is empty</div>`;
    return;
  }

  const maxCols = rows.reduce((max, r) => Math.max(max, (r || []).length), 0);

  let html = `<div style="overflow:auto; max-height:calc(90vh - 120px);"><table style="width:100%; border-collapse:collapse; font-size:0.82rem; text-align:left;">`;

  const headerRow = rows[0] || [];
  html += `<thead style="position:sticky; top:0; background:#f1f5f9; z-index:10; box-shadow:0 1px 2px rgba(0,0,0,0.08);"><tr style="border-bottom:2px solid #cbd5e1;">`;
  html += `<th style="padding:8px 10px; background:#e2e8f0; font-weight:800; color:#475569; width:45px; text-align:center;">#</th>`;

  for (let c = 0; c < maxCols; c++) {
    const val = headerRow[c] !== undefined ? String(headerRow[c]) : '';
    html += `<th style="padding:8px 12px; font-weight:700; color:#334155; border-right:1px solid #e2e8f0; white-space:nowrap;">${escapeHtml(val || `Col ${c + 1}`)}</th>`;
  }
  html += `</tr></thead><tbody>`;

  for (let r = 1; r < rows.length; r++) {
    const row = rows[r] || [];
    const isOdd = r % 2 === 1;
    html += `<tr style="background:${isOdd ? '#ffffff' : '#f8fafc'}; border-bottom:1px solid #f1f5f9;">`;
    html += `<td style="padding:6px 10px; background:#f1f5f9; font-weight:600; color:#64748b; text-align:center; border-right:1px solid #e2e8f0;">${r}</td>`;

    for (let c = 0; c < maxCols; c++) {
      const cellVal = row[c] !== undefined ? String(row[c]) : '';
      const isNum = !isNaN(parseFloat(cellVal)) && isFinite(cellVal) && cellVal.trim() !== '';
      html += `<td style="padding:6px 12px; border-right:1px solid #f1f5f9; white-space:nowrap; ${isNum ? 'text-align:right; font-variant-numeric:tabular-nums;' : ''}">${escapeHtml(cellVal)}</td>`;
    }
    html += `</tr>`;
  }

  html += `</tbody></table></div>`;
  contentEl.innerHTML = html;
}

// ═════════════════════════════════════════════════════════════════════════════
// 8. PLANNING LOCATION UNLOCK REQUESTS
// ═════════════════════════════════════════════════════════════════════════════

function setupPlanningRequests() {
  const btn = document.getElementById('planning-requests-btn');
  const modal = document.getElementById('planning-requests-modal');
  const closeBtn = document.getElementById('close-planning-requests-modal');
  const footerCloseBtn = document.getElementById('planning-requests-close-btn');

  if (btn) {
    btn.addEventListener('click', () => {
      openPlanningRequestsModal();
    });
  }

  const closeModal = () => {
    if (modal) modal.classList.add('hidden');
  };

  if (closeBtn) closeBtn.addEventListener('click', closeModal);
  if (footerCloseBtn) footerCloseBtn.addEventListener('click', closeModal);

  if (modal) {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeModal();
    });
  }
}

async function checkPlanningRequests() {
  try {
    const res = await apiFetch(`/planning/location-requests?branch=${currentBranch}`);
    if (!res || !res.ok) return;

    const requests = await res.json();
    const btn = document.getElementById('planning-requests-btn');
    const badge = document.getElementById('planning-req-badge');

    if (requests && requests.length > 0) {
      if (btn) btn.style.display = 'inline-flex';
      if (badge) {
        badge.style.display = 'inline-block';
        badge.textContent = requests.length;
      }
    } else {
      if (btn) btn.style.display = 'none';
      if (badge) badge.style.display = 'none';
    }
  } catch (err) {
    console.error('Error checking planning requests:', err);
  }
}

async function openPlanningRequestsModal() {
  const modal = document.getElementById('planning-requests-modal');
  const tbody = document.getElementById('planning-requests-tbody');
  const emptyState = document.getElementById('planning-requests-empty');
  const tableWrapper = document.getElementById('planning-requests-table-wrapper');
  const countLabel = document.getElementById('planning-requests-count-label');

  if (modal) modal.classList.remove('hidden');

  if (tbody) {
    tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:24px; color:#64748b;">Loading pending requests...</td></tr>`;
  }

  try {
    const res = await apiFetch(`/planning/location-requests?branch=${currentBranch}`);
    if (!res || !res.ok) {
      if (tbody) tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:24px; color:#ef4444;">Failed to load requests</td></tr>`;
      return;
    }

    const requests = await res.json();

    if (countLabel) {
      countLabel.textContent = `${requests.length} pending request${requests.length === 1 ? '' : 's'}`;
    }

    if (!requests || requests.length === 0) {
      if (tableWrapper) tableWrapper.classList.add('hidden');
      if (emptyState) emptyState.classList.remove('hidden');
      return;
    }

    if (tableWrapper) tableWrapper.classList.remove('hidden');
    if (emptyState) emptyState.classList.add('hidden');

    if (tbody) {
      tbody.innerHTML = requests.map((req, idx) => `
        <tr style="border-bottom: 1px solid #e2e8f0;">
          <td style="padding: 10px 14px; font-weight: 600;">${idx + 1}</td>
          <td style="padding: 10px 14px; font-weight: 700; color: #1e40af;">${escapeHtml(req.job_no || '—')}</td>
          <td style="padding: 10px 14px;">${escapeHtml(req.customer || '—')}</td>
          <td style="padding: 10px 14px; font-size: 0.8rem; color: #64748b;">${escapeHtml(req.date || '—')}</td>
          <td style="padding: 10px 14px;"><span class="badge badge-branch">${escapeHtml((req.branch || currentBranch).toUpperCase())}</span></td>
          <td style="padding: 10px 14px;">${escapeHtml(req.project_name || req.place || '—')}</td>
          <td style="padding: 10px 14px; font-weight: 600;">${escapeHtml(req.location || '—')}</td>
          <td style="padding: 10px 14px; text-align: center;">
            <button class="btn btn-sm btn-primary btn-unlock-loc" data-id="${req.id}" style="padding: 5px 12px; font-size: 0.78rem; background: #16a34a; border-color: #16a34a;">
              🔓 Unlock for Edit
            </button>
          </td>
        </tr>
      `).join('');

      tbody.querySelectorAll('.btn-unlock-loc').forEach(btn => {
        btn.addEventListener('click', async () => {
          const id = btn.getAttribute('data-id');
          await unlockLocationRequest(id);
        });
      });
    }

  } catch (err) {
    console.error('Error loading planning requests modal:', err);
    if (tbody) tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:24px; color:#ef4444;">Error: ${err.message}</td></tr>`;
  }
}

async function unlockLocationRequest(projectId) {
  try {
    const res = await apiFetch(`/planning/projects/${projectId}/unlock-location`, {
      method: 'POST',
      body: JSON.stringify({ branch: currentBranch })
    });

    if (!res || !res.ok) {
      showToast('❌ Failed to unlock location', 'error');
      return;
    }

    showToast('✅ Project location unlocked for Planning edit!', 'success');
    await openPlanningRequestsModal();
    await checkPlanningRequests();
  } catch (err) {
    console.error('Error unlocking location:', err);
    showToast('❌ Error: ' + err.message, 'error');
  }
}

// ═════════════════════════════════════════════════════════════════════════════
// 8. PURCHASE ORDER (PO) VIEWER MODAL MODULE
// ═════════════════════════════════════════════════════════════════════════════

let currentViewedPO = null;

function numberToIndianWords(num) {
  num = Math.round(Number(num) || 0);
  if (num === 0) return 'Zero Rupees Only';

  const a = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
    'Seventeen', 'Eighteen', 'Nineteen'
  ];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  function convertHundreds(n) {
    let str = '';
    if (n > 99) {
      str += a[Math.floor(n / 100)] + ' Hundred ';
      n %= 100;
    }
    if (n > 19) {
      str += b[Math.floor(n / 10)] + ' ' + a[n % 10];
    } else if (n > 0) {
      str += a[n];
    }
    return str.trim();
  }

  let crore = Math.floor(num / 10000000);
  num %= 10000000;
  let lakh = Math.floor(num / 100000);
  num %= 100000;
  let thousand = Math.floor(num / 1000);
  num %= 1000;
  let hundreds = num;

  let res = '';
  if (crore > 0) res += convertHundreds(crore) + ' Crore ';
  if (lakh > 0) res += convertHundreds(lakh) + ' Lakh ';
  if (thousand > 0) res += convertHundreds(thousand) + ' Thousand ';
  if (hundreds > 0) res += convertHundreds(hundreds) + ' ';

  return (res.trim() + ' Rupees Only').replace(/\s+/g, ' ');
}

async function viewPurchaseOrder(poNo) {
  if (!poNo) return;
  const modal = document.getElementById('modal-po-viewer');
  const titleEl = document.getElementById('po-viewer-title');
  const subtitleEl = document.getElementById('po-viewer-subtitle');
  const bodyEl = document.getElementById('po-viewer-body');

  if (titleEl) titleEl.textContent = `Purchase Order — ${poNo}`;
  if (subtitleEl) subtitleEl.textContent = 'Fetching order details...';
  if (bodyEl) {
    bodyEl.innerHTML = `
      <div style="text-align:center; padding:60px 20px; color:#64748b;">
        <div class="spinner" style="margin:0 auto 12px; width:32px; height:32px; border:3px solid #e2e8f0; border-top-color:#2563eb; border-radius:50%; animation:spin 0.8s linear infinite;"></div>
        <div style="font-weight:700; color:#0f172a; margin-top:8px;">Loading Purchase Order <strong>${escapeHtml(poNo)}</strong>...</div>
      </div>
    `;
  }
  if (modal) modal.classList.remove('hidden');

  try {
    const res = await apiFetch(`/accounts/po-details/${encodeURIComponent(poNo)}`);
    if (!res || !res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `Failed to fetch PO details (${res.status})`);
    }

    const data = await res.json();
    const po = data.po;
    currentViewedPO = po;

    if (titleEl) titleEl.textContent = `Purchase Order — ${po.po_no || poNo}`;
    if (subtitleEl) subtitleEl.innerHTML = `Supplier: ${escapeHtml(po.supplier || 'N/A')} • Total Value: <span style="white-space:nowrap;">${formatCurrency(po.total)}</span>`;

    renderPODocument(po);
  } catch (err) {
    console.error('viewPurchaseOrder error:', err);
    if (bodyEl) {
      bodyEl.innerHTML = `
        <div style="text-align:center; padding:48px 24px; color:#ef4444;">
          <div style="font-size:2.4rem; margin-bottom:8px;">⚠️</div>
          <div style="font-weight:700; font-size:1.1rem; color:#991b1b;">Could not load Purchase Order</div>
          <p style="margin:6px 0 0; color:#b91c1c; font-size:0.88rem;">${escapeHtml(err.message)}</p>
        </div>
      `;
    }
    showToast(err.message, 'error');
  }
}
window.viewPurchaseOrder = viewPurchaseOrder;

function renderPODocument(item) {
  const bodyEl = document.getElementById('po-viewer-body');
  if (!bodyEl) return;

  const formatINR = (val) => Number(val || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const poDateFormatted = item.po_date ? item.po_date.split('T')[0] : (item.date ? item.date.split('T')[0] : '—');
  const deliveryDateFormatted = item.delivery_date ? item.delivery_date.split('T')[0] : poDateFormatted;

  const basicAmt = Number(item.basic || 0);
  const transAmt = Number(item.trans_as_invoice || 0);
  const taxableVal = basicAmt + transAmt;
  const cgstAmt = Number(item.cgst || 0);
  const sgstAmt = Number(item.sgst || 0);
  const igstAmt = Number(item.igst || 0);
  const roundOffAmt = Number(item.round_off || 0);
  const grandTotal = Number(item.total || (taxableVal + cgstAmt + sgstAmt + igstAmt + roundOffAmt));
  const words = numberToIndianWords(grandTotal);

  const poItems = Array.isArray(item.items) && item.items.length > 0
    ? item.items
    : [{
      item_index: 1,
      make: item.make || 'Standard',
      raw_material: item.raw_material || item.item_description || 'Material',
      hsn_code: item.hsn_code || '-',
      item_description: item.item_description || item.raw_material || '',
      qty: item.qty || 1,
      unit: item.unit || 'NOS',
      rate: item.rate || basicAmt,
      basic: item.basic || basicAmt
    }];

  const totalTaxAmt = cgstAmt + sgstAmt + igstAmt;
  const totalTaxPct = taxableVal > 0 && totalTaxAmt > 0 ? Math.round((totalTaxAmt / taxableVal) * 100) : 18;

  const poTableRowsHtml = poItems.map((pItem, pIdx) => {
    const rmName = (pItem.raw_material && pItem.raw_material !== '—') ? pItem.raw_material.trim() : '';
    let descText = (pItem.item_description || '').trim();
    const makeText = (pItem.make && pItem.make !== '—') ? pItem.make.trim() : '';
    const lQty = Number(pItem.qty || 0);
    const lRate = Number(pItem.rate || 0);
    const lBasic = Number(pItem.basic || (lQty * lRate));
    const lUnit = pItem.unit || 'NOS';
    const lHsn = pItem.hsn_code || '-';

    return `
      <tr style="border-bottom: 1px solid #e2e8f0;">
        <td style="text-align:center; padding:10px 8px; font-size:12px; vertical-align:top; color:#475569;">${pIdx + 1}</td>
        <td style="padding:10px 10px; font-size:12px; line-height:1.45; vertical-align:top;">
          ${rmName ? `<div style="font-weight:700; color:#0f172a; margin-bottom:2px;">${escapeHtml(rmName)}</div>` : ''}
          ${descText && descText.toLowerCase() !== rmName.toLowerCase() ? `<div style="color:#334155;">${escapeHtml(descText)}</div>` : ''}
          ${makeText ? `<div style="color:#64748b; font-size:11px; margin-top:3px;">Make: <strong>${escapeHtml(makeText)}</strong></div>` : ''}
        </td>
        <td style="text-align:center; padding:10px 8px; font-size:12px; vertical-align:top; color:#64748b;">${escapeHtml(lHsn)}</td>
        <td style="text-align:center; padding:10px 8px; font-size:12px; line-height:1.3; vertical-align:top;">
          <div style="font-weight:700; color:#0f172a;">${lQty.toLocaleString('en-IN')}</div>
          <div style="color:#64748b; font-size:11px;">${escapeHtml(lUnit)}</div>
        </td>
        <td style="text-align:right; padding:10px 10px; font-size:12px; vertical-align:top; color:#334155; white-space:nowrap;">${formatCurrency(lRate)}</td>
        <td style="text-align:center; padding:10px 8px; font-size:12px; vertical-align:top; color:#64748b;">GST @ ${totalTaxPct}%</td>
        <td style="text-align:right; padding:10px 10px; font-size:12px; font-weight:700; color:#0f172a; vertical-align:top; white-space:nowrap;">${formatCurrency(lBasic)}</td>
      </tr>
    `;
  }).join('');

  bodyEl.innerHTML = `
    <div id="po-printable-doc" style="max-width:820px; margin:0 auto; background:#ffffff; padding:28px 32px; border-radius:10px; box-shadow:0 2px 10px rgba(0,0,0,0.06); font-family:Arial, Helvetica, sans-serif; color:#0f172a; line-height:1.4;">
      
      <!-- Document Header -->
      <table style="width:100%; border-collapse:collapse; margin-bottom:18px;">
        <tr>
          <td style="vertical-align:top; width:50%;">
            <div style="font-size:26px; font-weight:800; color:#0f172a; line-height:1.1; margin-bottom:8px;">PURCHASE ORDER</div>
            <div style="background:#f1f5f9; border-left:4px solid #2563eb; padding:8px 12px; border-radius:0 6px 6px 0; display:inline-block; min-width:230px;">
              <div style="font-size:14px; font-weight:800; color:#1e293b;">${escapeHtml(item.po_no || 'PO-001')}</div>
              <div style="font-size:12px; color:#64748b; margin-top:2px;">Date: <strong>${escapeHtml(poDateFormatted)}</strong></div>
            </div>
          </td>
          <td style="vertical-align:top; text-align:right; width:50%;">
            <img src="/images/camduct_logo_official.jpg" style="height:72px; max-width:380px; display:inline-block; object-fit:contain;" alt="CAMDUCT Logo" onerror="this.style.display='none'" />
            <div style="font-size:11px; color:#64748b; margin-top:4px;">Camduct Ducting Solutions</div>
          </td>
        </tr>
      </table>

      <!-- 3 Info Box Section -->
      <table style="width:100%; border-collapse:collapse; table-layout:fixed; margin-bottom:16px;">
        <tr>
          <td style="width:33.33%; vertical-align:top; padding:0 8px 0 0;">
            <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:6px; padding:10px 12px; height:100%; box-sizing:border-box;">
              <div style="font-size:11px; font-weight:800; color:#2563eb; text-transform:uppercase; margin-bottom:6px; letter-spacing:0.5px;">📦 ORDER TO</div>
              <div style="font-size:13px; font-weight:800; color:#0f172a; margin-bottom:4px;">${escapeHtml(item.supplier || '—')}</div>
              <div style="font-size:11.5px; color:#475569; line-height:1.4;">${escapeHtml(item.supplier_address || '—').replace(/\n/g, '<br>')}</div>
              <div style="font-size:11px; color:#334155; margin-top:8px;">
                <strong>Payment Terms:</strong> ${escapeHtml(item.payment_terms || '—')}<br>
                <strong>Warehouse:</strong> ${escapeHtml(item.warehouse || 'Camduct Warehouse')}
              </div>
            </div>
          </td>
          <td style="width:33.33%; vertical-align:top; padding:0 4px;">
            <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:6px; padding:10px 12px; height:100%; box-sizing:border-box;">
              <div style="font-size:11px; font-weight:800; color:#2563eb; text-transform:uppercase; margin-bottom:6px; letter-spacing:0.5px;">🏢 BILLING DETAILS</div>
              <div style="font-size:11.5px; color:#475569; line-height:1.4;">
                ${escapeHtml(item.billing_address || 'Plot No. 94, KIADB Industrial Area, Malur, 3rd phase, Sy No. 72, Nosigere village Kasaba Hobli, MALUR, Karnataka, 563130, India').replace(/\n/g, '<br>')}
              </div>
              <div style="font-size:11px; color:#334155; margin-top:8px;">
                <strong>Contact Name:</strong> ${escapeHtml(item.billing_name || 'Deepak KV')}<br>
                <strong>Mobile:</strong> ${escapeHtml(item.billing_mobile || '9845013267')}
              </div>
            </div>
          </td>
          <td style="width:33.33%; vertical-align:top; padding:0 0 0 8px;">
            <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:6px; padding:10px 12px; height:100%; box-sizing:border-box;">
              <div style="font-size:11px; font-weight:800; color:#2563eb; text-transform:uppercase; margin-bottom:6px; letter-spacing:0.5px;">🚚 DELIVERY DETAILS</div>
              <div style="font-size:11.5px; color:#475569; line-height:1.4;">
                ${escapeHtml(item.delivery_address || 'Plot No. 94, KIADB Industrial Area, Malur, 3rd phase, Sy No. 72, Nosigere village Kasaba Hobli, MALUR, Karnataka, 563130, India').replace(/\n/g, '<br>')}
              </div>
              <div style="font-size:11px; color:#334155; margin-top:8px;">
                <strong>Contact Name:</strong> ${escapeHtml(item.delivery_name || 'NAVEEN KUMAR S')}<br>
                <strong>Mobile:</strong> ${escapeHtml(item.delivery_mobile || '9845595113')}<br>
                <strong>Delivery Date:</strong> ${escapeHtml(deliveryDateFormatted)}
              </div>
            </div>
          </td>
        </tr>
      </table>

      <!-- Kind Attn -->
      <div style="background:#eff6ff; border:1px solid #bfdbfe; border-radius:6px; padding:8px 14px; font-size:12px; color:#1e40af; margin-bottom:16px;">
        <strong>Kind Attn:</strong> ${escapeHtml(item.kind_attn || 'Purchase Department')}
      </div>

      <!-- Line Items Table -->
      <div style="border:1px solid #cbd5e1; border-radius:8px; overflow:hidden; margin-bottom:16px;">
        <table style="width:100%; border-collapse:collapse; font-size:12px;">
          <thead>
            <tr style="background:#f1f5f9; border-bottom:2px solid #cbd5e1; color:#334155; font-weight:700; text-transform:uppercase; font-size:11px;">
              <th style="padding:10px 8px; width:7%; text-align:center;">#</th>
              <th style="padding:10px 10px; width:39%; text-align:left;">Description</th>
              <th style="padding:10px 8px; width:11%; text-align:center;">HSN</th>
              <th style="padding:10px 8px; width:11%; text-align:center;">Qty</th>
              <th style="padding:10px 10px; width:11%; text-align:right;">Rate</th>
              <th style="padding:10px 8px; width:10%; text-align:center;">Tax</th>
              <th style="padding:10px 10px; width:11%; text-align:right;">Amount</th>
            </tr>
          </thead>
          <tbody>
            ${poTableRowsHtml}
          </tbody>
        </table>
      </div>

      <!-- Financial Summary Table -->
      <div style="display:flex; justify-content:flex-end; margin-bottom:14px;">
        <table style="width:380px; border-collapse:collapse; font-size:12px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; overflow:hidden;">
          <tr>
            <td style="padding:7px 12px; color:#475569; white-space:nowrap;">Total Amount (Basic)</td>
            <td style="padding:7px 12px; font-weight:700; text-align:right; color:#0f172a; white-space:nowrap;">${formatCurrency(basicAmt)}</td>
          </tr>
          ${transAmt > 0 ? `
          <tr>
            <td style="padding:7px 12px; color:#475569; white-space:nowrap;">Transportation Charges</td>
            <td style="padding:7px 12px; font-weight:700; text-align:right; color:#0f172a; white-space:nowrap;">${formatCurrency(transAmt)}</td>
          </tr>` : ''}
          ${sgstAmt > 0 ? `
          <tr>
            <td style="padding:7px 12px; color:#475569; white-space:nowrap;">Input State Tax (SGST)</td>
            <td style="padding:7px 12px; font-weight:700; text-align:right; color:#0f172a; white-space:nowrap;">${formatCurrency(sgstAmt)}</td>
          </tr>` : ''}
          ${cgstAmt > 0 ? `
          <tr>
            <td style="padding:7px 12px; color:#475569; white-space:nowrap;">Input Central Tax (CGST)</td>
            <td style="padding:7px 12px; font-weight:700; text-align:right; color:#0f172a; white-space:nowrap;">${formatCurrency(cgstAmt)}</td>
          </tr>` : ''}
          ${igstAmt > 0 ? `
          <tr>
            <td style="padding:7px 12px; color:#475569; white-space:nowrap;">Input Integrated Tax (IGST)</td>
            <td style="padding:7px 12px; font-weight:700; text-align:right; color:#0f172a; white-space:nowrap;">${formatCurrency(igstAmt)}</td>
          </tr>` : ''}
          ${roundOffAmt !== 0 ? `
          <tr>
            <td style="padding:7px 12px; color:#475569; white-space:nowrap;">Round Off</td>
            <td style="padding:7px 12px; font-weight:700; text-align:right; color:#0f172a; white-space:nowrap;">${formatCurrency(roundOffAmt)}</td>
          </tr>` : ''}
          <tr style="background:#e2e8f0; border-top:1.5px solid #cbd5e1;">
            <td style="padding:10px 12px; font-weight:800; font-size:13px; color:#0f172a; white-space:nowrap;">GRAND TOTAL</td>
            <td style="padding:10px 12px; font-weight:800; font-size:14px; text-align:right; color:#1d4ed8; white-space:nowrap;">${formatCurrency(grandTotal)}</td>
          </tr>
        </table>
      </div>

      <!-- Amount in Words -->
      <div style="background:#f1f5f9; border-left:4px solid #10b981; padding:9px 14px; border-radius:0 6px 6px 0; font-size:12px; font-weight:700; color:#0f172a; margin-bottom:14px;">
        Final Total in Words : <span style="color:#047857;">${words}</span>
      </div>

      ${item.remarks ? `
      <div style="font-size:12px; margin-bottom:14px; color:#334155;">
        <strong>Notes / Remarks:</strong> ${escapeHtml(item.remarks)}
      </div>` : ''}

      <!-- Terms and Conditions -->
      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:6px; padding:12px 14px; margin-bottom:16px;">
        <div style="font-size:12px; font-weight:800; color:#0f172a; margin-bottom:6px;">Terms and Conditions</div>
        <ol style="font-size:11px; line-height:1.55; color:#475569; padding-left:18px; margin:0;">
          <li style="margin-bottom:4px;">Please submit 3 copies of invoice to our office along with dispatch documents.</li>
          <li style="margin-bottom:4px;">While dispatching material ordered, our Purchase Order Number must be visibly marked on packages.</li>
          <li style="margin-bottom:4px;">All test certificates and inspection reports must be sent along with supply.</li>
          <li style="margin-bottom:4px;">Payment will be effected as per agreed payment terms from receipt and inspection of supplies.</li>
        </ol>
      </div>

      <div style="border-top:1px dashed #cbd5e1; padding-top:10px; text-align:center; font-size:11px; color:#64748b;">
        This is a system generated document from Camduct ERP, signature not required.
      </div>

    </div>
  `;
}

// ─── Modal close & Print / PDF listeners ──────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  const modal = document.getElementById('modal-po-viewer');
  const closeBtn = document.getElementById('close-po-viewer-btn');
  const printBtn = document.getElementById('po-viewer-print-btn');
  const downloadBtn = document.getElementById('po-viewer-download-btn');

  if (closeBtn && modal) {
    closeBtn.addEventListener('click', () => modal.classList.add('hidden'));
  }

  if (modal) {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) modal.classList.add('hidden');
    });
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modal && !modal.classList.contains('hidden')) {
      modal.classList.add('hidden');
    }
  });

  if (printBtn) {
    printBtn.addEventListener('click', () => {
      const doc = document.getElementById('po-printable-doc');
      if (!doc) {
        showToast('No PO content to print', 'error');
        return;
      }
      const printWin = window.open('', '_blank', 'width=900,height=800');
      if (!printWin) {
        window.print();
        return;
      }
      printWin.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
          <title>${currentViewedPO ? currentViewedPO.po_no : 'Purchase Order'}</title>
          <style>
            body { font-family: Arial, sans-serif; margin: 20px; color: #000; }
            table { border-collapse: collapse; width: 100%; }
            @media print {
              body { margin: 0; }
              @page { margin: 15mm; size: portrait; }
            }
          </style>
        </head>
        <body>
          ${doc.outerHTML}
          <script>
            window.onload = function() {
              window.focus();
              window.print();
              setTimeout(function(){ window.close(); }, 500);
            };
          </script>
        </body>
        </html>
      `);
      printWin.document.close();
    });
  }

  if (downloadBtn) {
    downloadBtn.addEventListener('click', () => {
      const doc = document.getElementById('po-printable-doc');
      if (!doc) {
        showToast('No PO content to export', 'error');
        return;
      }

      const poNo = currentViewedPO ? (currentViewedPO.po_no || 'PO') : 'PO';
      const cleanName = poNo.replace(/[^a-zA-Z0-9_-]/g, '_');

      if (window.html2pdf) {
        showToast('Generating PO PDF document...', 'info');
        const opt = {
          margin: [8, 8, 8, 8],
          filename: `${cleanName}.pdf`,
          image: { type: 'jpeg', quality: 0.98 },
          html2canvas: { scale: 2, useCORS: true, logging: false },
          jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
        };
        window.html2pdf().set(opt).from(doc).save().then(() => {
          showToast('✅ Purchase Order PDF downloaded successfully!', 'success');
        }).catch(err => {
          console.error('html2pdf error:', err);
          showToast('Failed to generate PDF, trying print dialog', 'warning');
          window.print();
        });
      } else {
        window.print();
      }
    });
  }
});

// ═════════════════════════════════════════════════════════════════════════════
// 7B. MAINTENANCE & OVERHEADS SUMMARY MODULE (FOR ACCOUNTS)
// ═════════════════════════════════════════════════════════════════════════════

let currentMaintenanceSummaryData = null;

function setupMaintenanceSummaryHandlers() {
  const exportBtn = document.getElementById('acc-maint-export-btn');
  if (exportBtn) {
    exportBtn.addEventListener('click', async () => {
      const month = getActiveMonth();
      const year = getActiveYear();
      const origHtml = exportBtn.innerHTML;
      exportBtn.disabled = true;
      exportBtn.innerHTML = '<span>⏳ Downloading...</span>';
      try {
        const res = await apiFetch(`/maintenance/export-summary?branch=${encodeURIComponent(currentBranch)}&month=${encodeURIComponent(month)}&year=${encodeURIComponent(year)}`);
        if (!res || !res.ok) {
          const err = res ? await res.json().catch(() => ({})) : {};
          throw new Error(err.error || 'Failed to export Maintenance Summary');
        }
        const blob = await res.blob();
        const dlUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = dlUrl;
        a.download = `CamDuct_${currentBranch}_Operations_Overheads_${month || 'All'}_${year || '2026'}.xlsx`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(dlUrl);
        if (typeof showToast === 'function') showToast('Maintenance Summary exported successfully', 'success');
      } catch (err) {
        console.error('Export maintenance summary error:', err);
        if (typeof showToast === 'function') showToast(err.message || 'Export failed', 'error');
      } finally {
        exportBtn.disabled = false;
        exportBtn.innerHTML = origHtml;
      }
    });
  }

  const portalBtn = document.getElementById('acc-maint-portal-btn');
  if (portalBtn) {
    portalBtn.addEventListener('click', () => {
      window.location.href = `/maintenance.html?branch=${encodeURIComponent(currentBranch)}`;
    });
  }

  const searchInput = document.getElementById('acc-maint-search');
  const subtabFilter = document.getElementById('acc-maint-subtab-filter');
  const modeFilter = document.getElementById('acc-maint-mode-filter');

  const filterHandler = () => {
    renderMaintenanceRegister();
  };

  if (searchInput) searchInput.addEventListener('input', filterHandler);
  if (subtabFilter) subtabFilter.addEventListener('change', filterHandler);
  if (modeFilter) modeFilter.addEventListener('change', filterHandler);
}

async function loadMaintenanceSummary() {
  const month = getActiveMonth();
  const year = getActiveYear();
  const periodPill = document.getElementById('acc-maint-period-pill');
  if (periodPill) {
    periodPill.textContent = `${month === 'all' ? 'All Months' : month} ${year === 'all' ? 'All Years' : year}`;
  }

  try {
    const res = await apiFetch(`/maintenance/summary?branch=${encodeURIComponent(currentBranch)}&month=${encodeURIComponent(month)}&year=${encodeURIComponent(year)}`);
    if (!res || !res.ok) return;
    const data = await res.json();
    currentMaintenanceSummaryData = data;

    // Update KPI cards
    const totalVal = document.getElementById('acc-maint-total-val');
    const cashVal = document.getElementById('acc-maint-cash-val');
    const bankVal = document.getElementById('acc-maint-bank-val');
    const vouchersVal = document.getElementById('acc-maint-vouchers-val');

    if (totalVal) totalVal.innerHTML = formatCurrency(data.kpis?.total_spent || 0);
    if (cashVal) cashVal.innerHTML = formatCurrency(data.kpis?.cash_spent || 0);
    if (bankVal) bankVal.innerHTML = formatCurrency(data.kpis?.bank_spent || 0);
    if (vouchersVal) vouchersVal.textContent = String(data.kpis?.total_vouchers || 0);

    // Render Subtabs Summary table
    const summaryTbody = document.getElementById('acc-maint-summary-tbody');
    const summaryTfoot = document.getElementById('acc-maint-summary-tfoot');
    if (summaryTbody && Array.isArray(data.subtabs_summary)) {
      summaryTbody.innerHTML = data.subtabs_summary.map((sub, idx) => `
        <tr>
          <td style="text-align:center; font-weight:700; color:#64748b;">${idx + 1}</td>
          <td>
            <div style="font-weight:700; color:#0f172a; display:flex; align-items:center; gap:6px;">
              <span>${sub.icon || '🛠️'}</span>
              <span>${escapeHtml(sub.name)}</span>
            </div>
            <div style="font-size:0.75rem; color:#64748b; margin-top:2px;">${escapeHtml(sub.description || '')}</div>
          </td>
          <td style="text-align:center; font-weight:700;">${sub.entries_count || 0}</td>
          <td style="font-size:0.80rem; color:#475569;">${(sub.categories || []).map(escapeHtml).join(', ') || '—'}</td>
          <td style="text-align:right; font-weight:600; color:#15803d;">${formatCurrency(sub.cash_amount || 0)}</td>
          <td style="text-align:right; font-weight:600; color:#0369a1;">${formatCurrency(sub.bank_amount || 0)}</td>
          <td style="text-align:right; font-weight:800; color:#0f172a;">${formatCurrency(sub.total_amount || 0)}</td>
          <td style="text-align:center;"><span class="badge" style="background:#f1f5f9; color:#475569; font-weight:700;">${(sub.share_pct || 0).toFixed(1)}%</span></td>
        </tr>
      `).join('');

      if (summaryTfoot) {
        summaryTfoot.innerHTML = `
          <tr style="font-weight:800; background:#f8fafc; border-top:2px solid #cbd5e1;">
            <td colspan="2" style="padding:10px 14px;">Total Operational Overheads</td>
            <td style="text-align:center; padding:10px 14px;">${data.kpis?.total_vouchers || 0}</td>
            <td style="padding:10px 14px;">—</td>
            <td style="text-align:right; padding:10px 14px; color:#15803d;">${formatCurrency(data.kpis?.cash_spent || 0)}</td>
            <td style="text-align:right; padding:10px 14px; color:#0369a1;">${formatCurrency(data.kpis?.bank_spent || 0)}</td>
            <td style="text-align:right; padding:10px 14px; color:#0f172a;">${formatCurrency(data.kpis?.total_spent || 0)}</td>
            <td style="text-align:center; padding:10px 14px;">100.0%</td>
          </tr>
        `;
      }
    }

    renderMaintenanceRegister();
  } catch (err) {
    console.error('loadMaintenanceSummary error:', err);
  }
}

function renderMaintenanceRegister() {
  if (!currentMaintenanceSummaryData || !Array.isArray(currentMaintenanceSummaryData.records)) return;

  const searchVal = (document.getElementById('acc-maint-search')?.value || '').toLowerCase().trim();
  const subtabVal = document.getElementById('acc-maint-subtab-filter')?.value || 'all';
  const modeVal = document.getElementById('acc-maint-mode-filter')?.value || 'all';

  let list = currentMaintenanceSummaryData.records;
  if (subtabVal !== 'all') {
    list = list.filter(r => (r.subtab || r.module_key) === subtabVal);
  }
  if (modeVal !== 'all') {
    list = list.filter(r => (r.payment_mode || '').toLowerCase() === modeVal.toLowerCase());
  }
  if (searchVal) {
    list = list.filter(r => {
      const str = `${r.description || ''} ${r.vendor || ''} ${r.payee || ''} ${r.job_no || ''} ${r.voucher_no || ''} ${r.category || ''}`.toLowerCase();
      return str.includes(searchVal);
    });
  }

  const tbody = document.getElementById('acc-maint-register-tbody');
  const countEl = document.getElementById('acc-maint-register-count');
  if (countEl) countEl.textContent = `Showing ${list.length} expense record${list.length === 1 ? '' : 's'}`;

  if (!tbody) return;
  if (list.length === 0) {
    tbody.innerHTML = `<tr><td colspan="10" style="text-align:center; padding:30px; color:#94a3b8;">No maintenance expense records match the selected filters.</td></tr>`;
    return;
  }

  tbody.innerHTML = list.map((r) => `
    <tr>
      <td style="white-space:nowrap; font-size:0.82rem; color:#475569;">${escapeHtml(r.date || '—')}</td>
      <td><span class="badge" style="background:#f1f5f9; color:#334155; font-size:0.75rem;">${escapeHtml(r.subtab_name || r.subtab || '—')}</span></td>
      <td style="font-weight:600; color:#0f172a;">${escapeHtml(r.description || '—')}</td>
      <td style="color:#64748b; font-size:0.80rem;">${escapeHtml(r.category || '—')}</td>
      <td style="font-weight:600; color:#334155;">${escapeHtml(r.vendor || r.payee || '—')}</td>
      <td style="color:#64748b; font-size:0.80rem;">${escapeHtml(r.job_no || r.allocation || '—')}</td>
      <td><span class="badge" style="background:${(r.payment_mode || '').toLowerCase().includes('cash') ? '#dcfce7; color:#15803d;' : '#e0f2fe; color:#0369a1;'} font-weight:700;">${escapeHtml(r.payment_mode || 'Cash')}</span></td>
      <td style="text-align:right; font-weight:800; color:#0f172a;">${formatCurrency(r.amount || 0)}</td>
      <td style="text-align:center; font-family:monospace; font-weight:700; color:#475569;">${escapeHtml(r.voucher_no || '—')}</td>
      <td style="text-align:center;">
        ${r.receipt_url || r.file_url ? `<a href="${escapeHtml(r.receipt_url || r.file_url)}" target="_blank" style="color:#2563eb; text-decoration:none; font-size:0.85rem;" title="View Receipt">📎 Proof</a>` : '<span style="color:#cbd5e1;">—</span>'}
      </td>
    </tr>
  `).join('');
}

// ═════════════════════════════════════════════════════════════════════════════
// 8. ACCOUNTS PAYABLE: RECORD PAYMENT MODAL & STATUS DROPDOWN HANDLER
// ═════════════════════════════════════════════════════════════════════════════

let currentPayableItem = null;
let currentSelectEl = null;
let currentPaymentType = 'full'; // 'full', 'half', 'remaining'

function setupAPPaymentModal() {
  const modal = document.getElementById('modal-ap-payment');
  const closeBtn = document.getElementById('close-ap-payment-modal');
  const cancelBtn = document.getElementById('cancel-ap-payment-btn');
  const confirmBtn = document.getElementById('confirm-ap-payment-btn');
  const amountInput = document.getElementById('ap-pay-amount-input');
  const quickHalfBtn = document.getElementById('btn-quick-half');
  const quickFullBtn = document.getElementById('btn-quick-full');

  if (closeBtn) closeBtn.onclick = closeAPPaymentModal;
  if (cancelBtn) cancelBtn.onclick = closeAPPaymentModal;

  if (modal) {
    modal.onclick = (e) => {
      if (e.target === modal) closeAPPaymentModal();
    };
  }

  ['full', 'half', 'remaining'].forEach(type => {
    const btn = document.getElementById(`btn-pay-type-${type}`);
    if (btn) {
      btn.onclick = () => window.selectPaymentType(type);
    }
  });

  if (quickHalfBtn) {
    quickHalfBtn.onclick = () => window.quickAPPayment(0.5);
  }

  if (quickFullBtn) {
    quickFullBtn.onclick = () => window.quickAPPayment(1.0);
  }

  if (amountInput) {
    amountInput.oninput = recalculatePaymentPreview;
    amountInput.onchange = recalculatePaymentPreview;
  }

  if (confirmBtn) {
    confirmBtn.onclick = submitAPPayment;
  }
}

function selectPaymentType(type, updateInput = true) {
  currentPaymentType = type;

  const btnFull = document.getElementById('btn-pay-type-full');
  const btnHalf = document.getElementById('btn-pay-type-half');
  const btnRem = document.getElementById('btn-pay-type-remaining');
  const amountInput = document.getElementById('ap-pay-amount-input');
  const hintEl = document.getElementById('ap-pay-type-hint');

  const btnList = [
    { el: btnFull, key: 'full' },
    { el: btnHalf, key: 'half' },
    { el: btnRem, key: 'remaining' }
  ];

  btnList.forEach(({ el, key }) => {
    if (!el) return;
    const isAct = (key === type);
    el.classList.toggle('active', isAct);
    if (isAct) {
      el.style.setProperty('border', '2px solid #2563eb', 'important');
      el.style.setProperty('background', '#eff6ff', 'important');
      el.style.setProperty('color', '#1d4ed8', 'important');
      el.style.setProperty('box-shadow', '0 0 0 3px rgba(37,99,235,0.25)', 'important');
    } else {
      el.style.setProperty('border', '1.5px solid #cbd5e1', 'important');
      el.style.setProperty('background', '#ffffff', 'important');
      el.style.setProperty('color', '#475569', 'important');
      el.style.setProperty('box-shadow', 'none', 'important');
    }
  });

  if (!currentPayableItem || !amountInput) return;

  const currentBal = parseFloat(currentPayableItem.pending_amount !== undefined ? currentPayableItem.pending_amount : currentPayableItem.balance_amount) || 0;

  if (type === 'full') {
    if (updateInput) amountInput.value = currentBal;
    amountInput.readOnly = false;
    if (hintEl) hintEl.textContent = 'Settling full remaining balance. Status will become Paid.';
  } else if (type === 'half') {
    if (updateInput) amountInput.value = Math.round((currentBal * 0.5) * 100) / 100;
    amountInput.readOnly = false;
    amountInput.focus();
    amountInput.select();
    if (hintEl) hintEl.textContent = 'Enter half or partial amount. Remaining balance will stay Pending.';
  } else if (type === 'remaining') {
    if (updateInput) amountInput.value = currentBal;
    amountInput.readOnly = false;
    amountInput.focus();
    amountInput.select();
    if (hintEl) hintEl.textContent = 'Enter remaining amount or half of remaining. Can keep updating until settled.';
  }

  recalculatePaymentPreview();
}

function quickAPPayment(fraction) {
  if (!currentPayableItem) return;
  const bal = parseFloat(currentPayableItem.pending_amount !== undefined ? currentPayableItem.pending_amount : currentPayableItem.balance_amount) || 0;
  const amountInput = document.getElementById('ap-pay-amount-input');
  if (amountInput) {
    const val = fraction === 1 ? bal : Math.round((bal * fraction) * 100) / 100;
    amountInput.value = val;
    selectPaymentType(fraction === 1 ? 'full' : (currentPayableItem.total_paid > 0 ? 'remaining' : 'half'), false);
    recalculatePaymentPreview();
  }
}

function recalculatePaymentPreview() {
  const amountInput = document.getElementById('ap-pay-amount-input');
  const previewBalance = document.getElementById('ap-pay-preview-balance');
  const previewBox = document.getElementById('ap-pay-preview-box');
  const errorBox = document.getElementById('ap-pay-error-box');
  const confirmBtn = document.getElementById('confirm-ap-payment-btn');

  if (!currentPayableItem || !amountInput) return;

  const currentBal = parseFloat(currentPayableItem.pending_amount !== undefined ? currentPayableItem.pending_amount : currentPayableItem.balance_amount) || 0;
  const enteredVal = parseFloat(amountInput.value);

  if (isNaN(enteredVal) || enteredVal <= 0) {
    if (errorBox) {
      errorBox.textContent = 'Please enter a valid payment amount greater than ₹ 0.';
      errorBox.classList.remove('hidden');
    }
    if (previewBox) previewBox.style.display = 'none';
    if (confirmBtn) confirmBtn.disabled = true;
    return;
  }

  if (enteredVal > currentBal + 0.01) {
    if (errorBox) {
      errorBox.textContent = `Amount cannot exceed current balance of ₹ ${formatINR(currentBal, 2)}.`;
      errorBox.classList.remove('hidden');
    }
    if (previewBox) previewBox.style.display = 'none';
    if (confirmBtn) confirmBtn.disabled = true;
    return;
  }

  // Valid
  if (errorBox) errorBox.classList.add('hidden');
  if (confirmBtn) confirmBtn.disabled = false;

  const newBal = Math.max(0, currentBal - enteredVal);
  if (previewBalance) {
    if (newBal <= 0) {
      previewBalance.innerHTML = `<span style="color:#15803d;">₹ 0.00 (✓ Fully Settled — Status: Paid)</span>`;
    } else {
      previewBalance.innerHTML = `<span style="color:#b45309;">₹ ${formatINR(newBal, 2)} (⏳ Status: Pending)</span>`;
    }
  }
  if (previewBox) previewBox.style.display = 'flex';
}

function openAPPaymentModal(item, selectEl) {
  currentPayableItem = item;
  currentSelectEl = selectEl;

  setupAPPaymentModal();

  const modal = document.getElementById('modal-ap-payment');
  if (!modal) return;

  const supNameEl = document.getElementById('ap-pay-supplier-name');
  const refNoEl = document.getElementById('ap-pay-ref-no');
  const totalAmtEl = document.getElementById('ap-pay-total-amount');
  const alreadyPaidEl = document.getElementById('ap-pay-already-paid');
  const balanceAmtEl = document.getElementById('ap-pay-balance-amount');
  const dateInput = document.getElementById('ap-pay-date-input');
  const notesInput = document.getElementById('ap-pay-notes-input');

  const totAmt = parseFloat(item.total_amount || item.opening_amount || 0);
  const paidAmt = parseFloat(item.total_paid || item.advance_paid || 0);
  const balAmt = parseFloat(item.pending_amount !== undefined ? item.pending_amount : item.balance_amount) || 0;

  if (supNameEl) supNameEl.textContent = item.supplier_name || '—';
  if (refNoEl) refNoEl.textContent = item.po_no || item.ref_no || '—';
  if (totalAmtEl) totalAmtEl.textContent = `₹ ${formatINR(totAmt, 2)}`;
  if (alreadyPaidEl) alreadyPaidEl.textContent = `₹ ${formatINR(paidAmt, 2)}`;
  if (balanceAmtEl) balanceAmtEl.textContent = `₹ ${formatINR(balAmt, 2)}`;

  if (dateInput) {
    dateInput.value = new Date().toISOString().split('T')[0];
  }
  if (notesInput) {
    notesInput.value = '';
  }

  // If already partially paid, default to 'remaining'; otherwise default to 'full'
  const defaultType = paidAmt > 0 ? 'remaining' : 'full';
  selectPaymentType(defaultType, true);

  modal.classList.remove('hidden');
}

// Expose handlers globally on window
window.setupAPPaymentModal = setupAPPaymentModal;
window.selectPaymentType = selectPaymentType;
window.quickAPPayment = quickAPPayment;
window.openAPPaymentModal = openAPPaymentModal;
window.closeAPPaymentModal = closeAPPaymentModal;
window.submitAPPayment = submitAPPayment;

function closeAPPaymentModal() {
  const modal = document.getElementById('modal-ap-payment');
  if (modal) modal.classList.add('hidden');

  if (currentSelectEl && currentPayableItem) {
    const isFullyPaid = Number(currentPayableItem.pending_amount) <= 0;
    currentSelectEl.value = isFullyPaid ? 'paid' : 'not_paid';
  }

  currentPayableItem = null;
  currentSelectEl = null;
}

async function submitAPPayment() {
  if (!currentPayableItem) return;

  const amountInput = document.getElementById('ap-pay-amount-input');
  const dateInput = document.getElementById('ap-pay-date-input');
  const modeSelect = document.getElementById('ap-pay-mode-select');
  const notesInput = document.getElementById('ap-pay-notes-input');
  const confirmBtn = document.getElementById('confirm-ap-payment-btn');

  const amt = parseFloat(amountInput ? amountInput.value : '');
  const currentBal = parseFloat(currentPayableItem.pending_amount !== undefined ? currentPayableItem.pending_amount : currentPayableItem.balance_amount) || 0;

  if (isNaN(amt) || amt <= 0) {
    showToast('Please enter a valid payment amount > 0', 'warning');
    return;
  }
  if (amt > currentBal + 0.01) {
    showToast(`Amount cannot exceed current balance of ${formatCurrency(currentBal)}`, 'error');
    return;
  }

  const payDate = (dateInput && dateInput.value) ? dateInput.value : new Date().toISOString().split('T')[0];
  const payMode = modeSelect ? modeSelect.value : 'Bank Transfer (NEFT/RTGS)';
  const payNotes = notesInput ? notesInput.value.trim() : '';

  if (confirmBtn) {
    confirmBtn.disabled = true;
    confirmBtn.innerHTML = '<span>Saving...</span>';
  }

  try {
    const payload = {
      payable_id: currentPayableItem.id,
      po_no: currentPayableItem.po_no || '',
      igr_id: currentPayableItem.igr_id || null,
      ref_no: currentPayableItem.ref_no || '',
      supplier_name: currentPayableItem.supplier_name || '',
      category: currentPayableItem.category || 'Suppliers',
      ordered_qty: currentPayableItem.ordered_qty || 0,
      received_qty: currentPayableItem.received_qty || 0,
      pending_item_balance: currentPayableItem.pending_item_balance || 0,
      item_unit: currentPayableItem.item_unit || '',
      total_amount: currentPayableItem.total_amount || currentPayableItem.opening_amount || 0,
      payment_type: currentPaymentType,
      payment_amount: amt,
      payment_date: payDate,
      payment_mode: payMode,
      payment_notes: payNotes,
      branch: currentBranch
    };

    const res = await apiFetch('/accounts/record-payment', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    if (!res || !res.ok) {
      let errMsg = '';
      try {
        const errData = await res.json();
        errMsg = errData.error || errData.message;
      } catch (_) {
        try {
          const txt = await res.text();
          if (txt && !txt.includes('<!DOCTYPE') && !txt.includes('<html')) errMsg = txt;
        } catch (__) { }
      }
      if (!errMsg && res) {
        if (res.status === 404) {
          errMsg = 'Backend payment route not loaded (404). Please restart your Node server in your terminal (press Ctrl+C then run node server/app.js).';
        } else {
          errMsg = `Server error (${res.status}: ${res.statusText || 'Failed'})`;
        }
      }
      throw new Error(errMsg || 'Failed to record payment');
    }

    const data = await res.json();
    showToast(data.message || `Payment of ${formatCurrency(amt)} recorded successfully!`, 'success');

    closeAPPaymentModal();

    // Reload both Accounts Payable and Amount Paid tables
    await loadPayableData();
    await loadPaidData();
  } catch (err) {
    console.error('Submit payment error:', err);
    showToast(err.message || 'Error recording payment', 'error');
    if (confirmBtn) {
      confirmBtn.disabled = false;
      confirmBtn.innerHTML = '<span>✓ Confirm Payment</span>';
    }
  }
}

window.handleAPStatusChange = async function (payableId, newStatus, selectEl) {
  let item = null;

  // 1. By ID from window.apItemCache
  if (window.apItemCache && payableId) {
    item = window.apItemCache.get(String(payableId));
  }

  // 2. By ID in allPayableList
  if (!item && payableId && Array.isArray(allPayableList)) {
    item = allPayableList.find(r => r.id && String(r.id) === String(payableId));
  }

  // 3. By select element data-id
  if (!item && selectEl && selectEl.dataset.id) {
    const dId = String(selectEl.dataset.id);
    item = (window.apItemCache && window.apItemCache.get(dId)) ||
      (Array.isArray(allPayableList) && allPayableList.find(r => r.id && String(r.id) === dId));
  }

  // 4. By PO number
  const poNo = selectEl ? (selectEl.dataset.po || '').trim() : '';
  if (!item && poNo && poNo !== '—' && poNo !== '-') {
    const cleanPo = poNo.toLowerCase();
    item = (window.apItemCache && window.apItemCache.get(`po_${cleanPo}`)) ||
      (window.apItemCache && window.apItemCache.get(poNo)) ||
      (Array.isArray(allPayableList) && allPayableList.find(r => (r.po_no || '').trim().toLowerCase() === cleanPo));
  }

  // 5. By Ref & Supplier
  const refNo = selectEl ? (selectEl.dataset.ref || '').trim() : '';
  const supName = selectEl ? (selectEl.dataset.supplier || '').trim() : '';
  if (!item && refNo && refNo !== '—') {
    const cleanRef = refNo.toLowerCase();
    item = (window.apItemCache && window.apItemCache.get(`ref_${cleanRef}`)) ||
      (window.apItemCache && window.apItemCache.get(refNo)) ||
      (Array.isArray(allPayableList) && allPayableList.find(r => (r.ref_no || '').trim().toLowerCase() === cleanRef));
  }
  if (!item && supName) {
    const cleanSup = supName.toLowerCase();
    item = Array.isArray(allPayableList) && allPayableList.find(r => (r.supplier_name || '').trim().toLowerCase() === cleanSup);
  }

  // 6. By Index
  if (!item && selectEl && selectEl.dataset.idx !== undefined) {
    const idx = parseInt(selectEl.dataset.idx, 10);
    if (!isNaN(idx)) {
      item = (window.apItemCache && window.apItemCache.get(`row_${idx}`)) ||
        (Array.isArray(allPayableList) && allPayableList[idx]);
    }
  }

  // 7. Bulletproof Fallback: Synthesize item directly from select element datasets so popup ALWAYS opens
  if (!item && selectEl) {
    const balVal = parseFloat(selectEl.dataset.balance || 0);
    const totVal = parseFloat(selectEl.dataset.opening || balVal);
    const paidVal = parseFloat(selectEl.dataset.paid || Math.max(0, totVal - balVal));
    item = {
      id: selectEl.dataset.id || payableId || `ap_synth_${Date.now()}`,
      po_no: selectEl.dataset.po || '',
      ref_no: selectEl.dataset.ref || '',
      supplier_name: selectEl.dataset.supplier || 'Supplier',
      category: 'Suppliers',
      opening_amount: totVal,
      total_amount: totVal,
      balance_amount: balVal,
      pending_amount: balVal,
      total_paid: paidVal,
      advance_paid: 0,
      ordered_qty: parseFloat(selectEl.dataset.ordered || 0),
      received_qty: parseFloat(selectEl.dataset.received || 0),
      pending_item_balance: parseFloat(selectEl.dataset.pending || 0),
      item_unit: selectEl.dataset.unit || '',
      igr_id: selectEl.dataset.igr || null
    };
    if (window.apItemCache) window.apItemCache.set(String(item.id), item);
  }

  if (!item) {
    showToast('Payable record not found', 'error');
    if (selectEl) selectEl.value = 'not_paid';
    return;
  }

  if (newStatus === 'paid') {
    openAPPaymentModal(item, selectEl);
  } else if (newStatus === 'not_paid' || newStatus === 'reset') {
    if (Number(item.total_paid) > 0) {
      const confirmReset = confirm(`Are you sure you want to reset payments for ${item.supplier_name || 'this supplier'} (${item.po_no || item.ref_no || ''})?\n\nThis will remove recorded payments from Accounts Paid and restore the original balance.`);
      if (!confirmReset) {
        if (selectEl) selectEl.value = Number(item.pending_amount) <= 0 ? 'paid' : 'not_paid';
        return;
      }
      try {
        const res = await apiFetch('/accounts/reset-payment', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            payable_id: item.id,
            po_no: item.po_no || '',
            igr_id: item.igr_id || null,
            ref_no: item.ref_no || '',
            supplier_name: item.supplier_name || '',
            branch: currentBranch
          })
        });
        if (!res || !res.ok) throw new Error('Failed to reset payments');
        showToast(`Payments reset successfully for ${item.supplier_name}`, 'success');
        await loadPayableData();
        await loadPaidData();
      } catch (err) {
        console.error('Reset payment error:', err);
        showToast(err.message || 'Error resetting payments', 'error');
        if (selectEl) selectEl.value = Number(item.pending_amount) <= 0 ? 'paid' : 'not_paid';
      }
    } else {
      if (selectEl) selectEl.value = 'not_paid';
    }
  }
};

// ═════════════════════════════════════════════════════════════════════════════
// ACCOUNTS RECEIVABLE: RECEIPT MODAL & STATUS CHANGE HANDLER
// ═════════════════════════════════════════════════════════════════════════════

let currentReceivableItem = null;
let currentARSelectEl = null;
let currentReceiptType = 'full'; // 'full' | 'half' | 'remaining'
if (!window.arItemCache) window.arItemCache = new Map();

function setupARReceiptModal() {
  const modal = document.getElementById('modal-ar-receipt');
  const amountInput = document.getElementById('ar-rec-amount-input');

  if (amountInput && !amountInput.dataset.arBound) {
    amountInput.dataset.arBound = 'true';
    amountInput.addEventListener('input', () => {
      recalculateReceiptPreview();
    });
  }

  if (modal && !modal.dataset.arBound) {
    modal.dataset.arBound = 'true';
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeARReceiptModal();
    });
  }
}

function selectReceiptType(type, updateInput = true) {
  currentReceiptType = type;

  // Update UI active states
  const group = document.getElementById('ar-rec-type-group');
  if (group) {
    group.querySelectorAll('.btn-pay-type-option').forEach(btn => {
      if (btn.getAttribute('data-type') === type) {
        btn.classList.add('active');
      } else {
        btn.classList.remove('active');
      }
    });
  }

  const hintEl = document.getElementById('ar-rec-type-hint');
  if (hintEl) {
    if (type === 'full') hintEl.textContent = 'Receiving full balance';
    else if (type === 'half') hintEl.textContent = 'Receiving 50% / custom partial amount';
    else if (type === 'remaining') hintEl.textContent = 'Receiving remaining balance';
  }

  if (!updateInput || !currentReceivableItem) return;

  const currentBal = parseFloat(currentReceivableItem.pending_amount !== undefined ? currentReceivableItem.pending_amount : (currentReceivableItem.balance_amount || currentReceivableItem.amount)) || 0;
  const amountInput = document.getElementById('ar-rec-amount-input');
  if (!amountInput) return;

  if (type === 'full') {
    amountInput.value = currentBal > 0 ? currentBal : '';
  } else if (type === 'half') {
    const half = Math.round((currentBal * 0.5) * 100) / 100;
    amountInput.value = half > 0 ? half : '';
  } else if (type === 'remaining') {
    amountInput.value = currentBal > 0 ? currentBal : '';
  }

  recalculateReceiptPreview();
}

function quickARReceipt(fraction) {
  if (!currentReceivableItem) return;
  const bal = parseFloat(currentReceivableItem.pending_amount !== undefined ? currentReceivableItem.pending_amount : (currentReceivableItem.balance_amount || currentReceivableItem.amount)) || 0;
  const amountInput = document.getElementById('ar-rec-amount-input');
  if (amountInput) {
    const val = fraction === 1 ? bal : Math.round((bal * fraction) * 100) / 100;
    amountInput.value = val;
    selectReceiptType(fraction === 1 ? 'full' : (currentReceivableItem.total_received > 0 ? 'remaining' : 'half'), false);
    recalculateReceiptPreview();
  }
}

function recalculateReceiptPreview() {
  const amountInput = document.getElementById('ar-rec-amount-input');
  const previewBalance = document.getElementById('ar-rec-preview-balance');
  const previewBox = document.getElementById('ar-rec-preview-box');
  const errorBox = document.getElementById('ar-rec-error-box');
  const confirmBtn = document.getElementById('confirm-ar-receipt-btn');

  if (!currentReceivableItem || !amountInput) return;

  const currentBal = parseFloat(currentReceivableItem.pending_amount !== undefined ? currentReceivableItem.pending_amount : (currentReceivableItem.balance_amount || currentReceivableItem.amount)) || 0;
  const enteredVal = parseFloat(amountInput.value);

  if (isNaN(enteredVal) || enteredVal <= 0) {
    if (errorBox) {
      errorBox.textContent = 'Please enter a valid receipt amount greater than ₹ 0.';
      errorBox.classList.remove('hidden');
    }
    if (previewBox) previewBox.style.display = 'none';
    if (confirmBtn) confirmBtn.disabled = true;
    return;
  }

  if (enteredVal > currentBal + 0.01) {
    if (errorBox) {
      errorBox.textContent = `Amount cannot exceed current balance of ₹ ${formatINR(currentBal, 2)}.`;
      errorBox.classList.remove('hidden');
    }
    if (previewBox) previewBox.style.display = 'none';
    if (confirmBtn) confirmBtn.disabled = true;
    return;
  }

  // Valid
  if (errorBox) errorBox.classList.add('hidden');
  if (confirmBtn) confirmBtn.disabled = false;

  const newBal = Math.max(0, currentBal - enteredVal);
  if (previewBalance) {
    if (newBal <= 0) {
      previewBalance.innerHTML = `<span style="color:#15803d;">₹ 0.00 (✓ Fully Received — Status: Received)</span>`;
    } else {
      previewBalance.innerHTML = `<span style="color:#b45309;">₹ ${formatINR(newBal, 2)} (⏳ Status: Pending)</span>`;
    }
  }
  if (previewBox) previewBox.style.display = 'flex';
}

function openARReceiptModal(item, selectEl, preferredType = 'full') {
  currentReceivableItem = item;
  currentARSelectEl = selectEl;

  setupARReceiptModal();

  const modal = document.getElementById('modal-ar-receipt');
  if (!modal) return;

  const partyNameEl = document.getElementById('ar-rec-party-name');
  const siteBadgeEl = document.getElementById('ar-rec-site-badge');
  const invoiceNoEl = document.getElementById('ar-rec-invoice-no');
  const totalAmtEl = document.getElementById('ar-rec-total-amount');
  const alreadyRecEl = document.getElementById('ar-rec-already-received');
  const balanceAmtEl = document.getElementById('ar-rec-balance-amount');
  const dateInput = document.getElementById('ar-rec-date-input');
  const notesInput = document.getElementById('ar-rec-notes-input');

  const totAmt = parseFloat(item.opening_amount || item.total_amount || item.amount || 0);
  const recvdAmt = parseFloat(item.total_received || 0);
  const balAmt = parseFloat(item.pending_amount !== undefined ? item.pending_amount : (item.balance_amount || item.amount)) || 0;

  if (partyNameEl) partyNameEl.textContent = item.party_name || item.customer_name || '—';
  if (siteBadgeEl) siteBadgeEl.textContent = `📍 Site: ${item.site || '—'}`;
  if (invoiceNoEl) invoiceNoEl.textContent = item.invoice_no || item.invoice || item.otf_no || '—';
  if (totalAmtEl) totalAmtEl.textContent = `₹ ${formatINR(totAmt, 2)}`;
  if (alreadyRecEl) alreadyRecEl.textContent = `₹ ${formatINR(recvdAmt, 2)}`;
  if (balanceAmtEl) balanceAmtEl.textContent = `₹ ${formatINR(balAmt, 2)}`;

  if (dateInput) {
    dateInput.value = new Date().toISOString().split('T')[0];
  }
  if (notesInput) {
    notesInput.value = '';
  }

  // Pre-select type based on trigger ('half' or 'full')
  selectReceiptType(preferredType, true);

  modal.classList.remove('hidden');
}

function closeARReceiptModal() {
  const modal = document.getElementById('modal-ar-receipt');
  if (modal) modal.classList.add('hidden');

  if (currentARSelectEl && currentReceivableItem) {
    const isFullyReceived = Number(currentReceivableItem.pending_amount) <= 0;
    currentARSelectEl.value = isFullyReceived ? 'received' : 'not_received';
  }

  currentReceivableItem = null;
  currentARSelectEl = null;
}

async function submitARReceipt() {
  if (!currentReceivableItem) return;

  const amountInput = document.getElementById('ar-rec-amount-input');
  const dateInput = document.getElementById('ar-rec-date-input');
  const modeSelect = document.getElementById('ar-rec-mode-select');
  const notesInput = document.getElementById('ar-rec-notes-input');
  const confirmBtn = document.getElementById('confirm-ar-receipt-btn');

  const amt = parseFloat(amountInput ? amountInput.value : '');
  const currentBal = parseFloat(currentReceivableItem.pending_amount !== undefined ? currentReceivableItem.pending_amount : (currentReceivableItem.balance_amount || currentReceivableItem.amount)) || 0;

  if (isNaN(amt) || amt <= 0) {
    showToast('Please enter a valid receipt amount > 0', 'warning');
    return;
  }
  if (amt > currentBal + 0.01) {
    showToast(`Amount cannot exceed current balance of ${formatCurrency(currentBal)}`, 'error');
    return;
  }

  const recDate = (dateInput && dateInput.value) ? dateInput.value : new Date().toISOString().split('T')[0];
  const recMode = modeSelect ? modeSelect.value : 'Bank Transfer (NEFT/RTGS)';
  const recNotes = notesInput ? notesInput.value.trim() : '';

  if (confirmBtn) {
    confirmBtn.disabled = true;
    confirmBtn.innerHTML = '<span>Saving...</span>';
  }

  try {
    const payload = {
      receivable_id: currentReceivableItem.id,
      party_name: currentReceivableItem.party_name || currentReceivableItem.customer_name || '',
      site: currentReceivableItem.site || '—',
      invoice_no: currentReceivableItem.invoice_no || currentReceivableItem.invoice || '',
      otf_no: currentReceivableItem.otf_no || currentReceivableItem.otf || '',
      total_amount: currentReceivableItem.opening_amount || currentReceivableItem.total_amount || currentReceivableItem.amount || 0,
      receipt_type: currentReceiptType,
      receipt_amount: amt,
      receipt_date: recDate,
      payment_mode: recMode,
      payment_notes: recNotes,
      branch: currentBranch
    };

    const res = await apiFetch('/accounts/record-receipt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    if (!res || !res.ok) {
      let errMsg = '';
      try {
        const errData = await res.json();
        errMsg = errData.error || errData.message;
      } catch (_) {
        try {
          const txt = await res.text();
          if (txt && !txt.includes('<!DOCTYPE') && !txt.includes('<html')) errMsg = txt;
        } catch (__) { }
      }
      throw new Error(errMsg || 'Failed to record receipt');
    }

    const data = await res.json();
    showToast(data.message || `Receipt of ${formatCurrency(amt)} recorded successfully!`, 'success');

    closeARReceiptModal();

    // Reload both Accounts Receivable and Amount Received tables
    await loadReceivableData();
    await loadReceivedData();
  } catch (err) {
    console.error('Submit receipt error:', err);
    showToast(err.message || 'Error recording receipt', 'error');
    if (confirmBtn) {
      confirmBtn.disabled = false;
      confirmBtn.innerHTML = '<span>✓ Confirm Receipt</span>';
    }
  }
}

window.handleARStatusChange = async function (receivableId, newStatus, selectEl) {
  let item = null;

  // 1. By ID from window.arItemCache
  if (window.arItemCache && receivableId) {
    item = window.arItemCache.get(String(receivableId));
  }

  // 2. By ID in allReceivableList
  if (!item && receivableId && Array.isArray(allReceivableList)) {
    item = allReceivableList.find(r => r.id && String(r.id) === String(receivableId));
  }

  // 3. By select element data-id
  if (!item && selectEl && selectEl.dataset.id) {
    const dId = String(selectEl.dataset.id);
    item = (window.arItemCache && window.arItemCache.get(dId)) ||
      (Array.isArray(allReceivableList) && allReceivableList.find(r => r.id && String(r.id) === dId));
  }

  // 4. By Party and Site
  const partyName = selectEl ? (selectEl.dataset.party || '').trim().toLowerCase() : '';
  const siteName = selectEl ? (selectEl.dataset.site || '').trim().toLowerCase() : '';
  if (!item && partyName) {
    item = Array.isArray(allReceivableList) && allReceivableList.find(r => {
      const p = (r.party_name || r.customer_name || '').trim().toLowerCase();
      const s = (r.site || '').trim().toLowerCase();
      return p === partyName && (siteName === '' || siteName === '—' || s === siteName);
    });
  }

  // 5. Fallback Synthesize
  if (!item && selectEl) {
    const balVal = parseFloat(selectEl.dataset.balance || 0);
    const totVal = parseFloat(selectEl.dataset.opening || balVal);
    const recVal = parseFloat(selectEl.dataset.received || Math.max(0, totVal - balVal));
    item = {
      id: selectEl.dataset.id || receivableId || `ar_synth_${Date.now()}`,
      party_name: selectEl.dataset.party || 'Customer',
      customer_name: selectEl.dataset.party || 'Customer',
      site: selectEl.dataset.site || '—',
      invoice_no: selectEl.dataset.invoice || '—',
      otf_no: selectEl.dataset.otf || '—',
      opening_amount: totVal,
      total_amount: totVal,
      balance_amount: balVal,
      pending_amount: balVal,
      total_received: recVal
    };
    if (window.arItemCache) window.arItemCache.set(String(item.id), item);
  }

  if (!item) {
    showToast('Receivable record not found', 'error');
    if (selectEl) selectEl.value = 'not_received';
    return;
  }

  if (newStatus === 'received') {
    openARReceiptModal(item, selectEl, 'full');
  } else if (newStatus === 'half_received') {
    openARReceiptModal(item, selectEl, 'half');
  } else if (newStatus === 'not_received' || newStatus === 'reset') {
    if (Number(item.total_received) > 0) {
      const confirmReset = confirm(`Are you sure you want to reset recorded receipts for ${item.party_name || 'this customer'} (${item.site || ''})?\n\nThis will remove recorded receipts from Amount Received and restore the original balance.`);
      if (!confirmReset) {
        if (selectEl) selectEl.value = Number(item.pending_amount) <= 0 ? 'received' : 'not_received';
        return;
      }
      try {
        const res = await apiFetch('/accounts/reset-receipt', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            receivable_id: item.id,
            party_name: item.party_name || '',
            site: item.site || '',
            branch: currentBranch
          })
        });
        if (!res || !res.ok) throw new Error('Failed to reset receipts');
        showToast(`Receipts reset successfully for ${item.party_name}`, 'success');
        await loadReceivableData();
        await loadReceivedData();
      } catch (err) {
        console.error('Reset receipt error:', err);
        showToast(err.message || 'Error resetting receipts', 'error');
        if (selectEl) selectEl.value = Number(item.pending_amount) <= 0 ? 'received' : 'not_received';
      }
    } else {
      if (selectEl) selectEl.value = 'not_received';
    }
  }
};

window.setupARReceiptModal = setupARReceiptModal;
window.selectReceiptType = selectReceiptType;
window.quickARReceipt = quickARReceipt;
window.openARReceiptModal = openARReceiptModal;
window.closeARReceiptModal = closeARReceiptModal;
window.submitARReceipt = submitARReceipt;

// ═════════════════════════════════════════════════════════════════════════════
// 8. COMMERCIAL DATA SHEET LOGIC
// ═════════════════════════════════════════════════════════════════════════════

let allCommercialList = [];
let commercialLookupData = { projects: [], sites: [], vouchers: [] };
let commercialLookupLoaded = false;

async function loadCommercialLookupData() {
  try {
    const res = await apiFetch(`/accounts/commercial-lookup?branch=${encodeURIComponent(currentBranch)}`);
    if (!res || !res.ok) return;
    const data = await res.json();
    commercialLookupData = {
      projects: data.projects || [],
      sites: data.sites || [],
      vouchers: data.vouchers || []
    };
    commercialLookupLoaded = true;

    // Populate Project datalist
    const projDatalist = document.getElementById('comm-project-datalist');
    if (projDatalist) {
      projDatalist.innerHTML = (data.projects || []).map(p => {
        const display = p.project_name ? `${p.project_name}${p.place ? ' (' + p.place + ')' : ''}` : (p.place || '');
        return `<option value="${escapeHtml(p.project_name || '')}">${escapeHtml(display)}</option>`;
      }).join('');
    }

    // Populate Site datalist
    const siteDatalist = document.getElementById('comm-site-datalist');
    if (siteDatalist) {
      siteDatalist.innerHTML = (data.sites || []).map(s => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('');
    }
  } catch (err) {
    console.warn('loadCommercialLookupData error:', err);
  }
}

async function loadCommercialData() {
  const tbody = document.getElementById('commercial-data-tbody');
  if (tbody) tbody.innerHTML = `<tr><td colspan="19" style="text-align:center; padding:36px; color:#64748b;">Loading Commercial Data Sheet...</td></tr>`;

  if (!commercialLookupLoaded) {
    loadCommercialLookupData();
  }

  try {
    const month = getActiveMonth();
    const year = getActiveYear();

    const fromEl = document.getElementById('commercial-export-from-date');
    const toEl = document.getElementById('commercial-export-to-date');
    const searchEl = document.getElementById('commercial-search-input');

    const fromDate = fromEl ? fromEl.value : '';
    const toDate = toEl ? toEl.value : '';
    const searchVal = searchEl ? searchEl.value.trim() : '';

    let url = `/accounts/commercial-data?branch=${encodeURIComponent(currentBranch)}`;
    if (fromDate || toDate) {
      url += `&month=all&year=all`;
      if (fromDate) url += `&from_date=${encodeURIComponent(fromDate)}`;
      if (toDate) url += `&to_date=${encodeURIComponent(toDate)}`;
    } else {
      url += `&month=${encodeURIComponent(month)}&year=${encodeURIComponent(year)}`;
    }
    if (searchVal) {
      url += `&search=${encodeURIComponent(searchVal)}`;
    }

    const res = await apiFetch(url);
    if (!res || !res.ok) {
      if (tbody) tbody.innerHTML = `<tr><td colspan="19" style="text-align:center; padding:36px; color:#ef4444;">Failed to load Commercial Data Sheet</td></tr>`;
      return;
    }

    const payload = await res.json();
    const list = payload.data || [];
    allCommercialList = list;
    subtabDataCounts.commercial = list.length;

    // Update KPI stats
    const statCount = document.getElementById('stat-commercial-count');
    const statGrandTotal = document.getElementById('stat-commercial-grand-total');
    const statBasic = document.getElementById('stat-commercial-basic');
    const statTransport = document.getElementById('stat-commercial-transport');

    if (statCount) statCount.textContent = list.length.toLocaleString('en-IN');
    if (statGrandTotal) statGrandTotal.textContent = formatCurrency(payload.total_grand_total || 0);
    if (statBasic) statBasic.textContent = formatCurrency(payload.total_basic || 0);
    if (statTransport) statTransport.textContent = formatCurrency(payload.total_transport || 0);

    renderCommercialTable();
  } catch (err) {
    console.error('loadCommercialData error:', err);
    if (tbody) tbody.innerHTML = `<tr><td colspan="19" style="text-align:center; padding:36px; color:#ef4444;">Error loading Commercial Data Sheet</td></tr>`;
  }
}

function renderCommercialTable() {
  const tbody = document.getElementById('commercial-data-tbody');
  if (!tbody) return;

  const searchEl = document.getElementById('commercial-search-input');
  const searchVal = searchEl ? searchEl.value.trim().toLowerCase() : '';

  let filteredList = allCommercialList;
  if (searchVal) {
    filteredList = filteredList.filter(item => {
      const full = `${item.customer_po_no || ''} ${item.project_name || ''} ${item.site || ''} ${item.invoice_no || ''} ${item.otf_no || ''} ${item.transporter_name || ''} ${item.category || ''} ${item.payment_terms || ''}`.toLowerCase();
      return full.includes(searchVal);
    });
  }

  const totalItems = filteredList.length;
  commercialCurrentPage = renderGenericPagination({
    containerIds: ['commercial-pagination-top', 'commercial-pagination-bottom'],
    currentPage: commercialCurrentPage,
    totalItems: totalItems,
    pageSize: ACCOUNTS_PAGE_SIZE,
    onPageChange: (newPage) => {
      commercialCurrentPage = newPage;
      renderCommercialTable();
    }
  });

  if (totalItems === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="19" style="text-align:center; padding:36px; color:#64748b;">
          No Commercial Data Sheet records found. Click <strong>+ Add Entry</strong> above to create one.
        </td>
      </tr>
    `;
    return;
  }

  const startIdx = (commercialCurrentPage - 1) * ACCOUNTS_PAGE_SIZE;
  const pageItems = filteredList.slice(startIdx, startIdx + ACCOUNTS_PAGE_SIZE);

  tbody.innerHTML = pageItems.map((r, i) => {
    const si = startIdx + i + 1;
    const poDateFormatted = r.customer_po_date ? `<div style="font-size:0.73rem; color:#64748b; margin-top:2px;">dt. ${escapeHtml(r.customer_po_date)}</div>` : '';
    const poCell = r.customer_po_no ? `<div style="font-weight:700; color:#0f172a;">${escapeHtml(r.customer_po_no)}</div>${poDateFormatted}` : '<span style="color:#94a3b8;">—</span>';

    // Payment terms badge
    let paymentBadgeClass = 'background:#f1f5f9; color:#475569; border:1px solid #cbd5e1;';
    if (r.payment_terms === 'Advanced') {
      paymentBadgeClass = 'background:#eff6ff; color:#1d4ed8; border:1px solid #bfdbfe; font-weight:700;';
    } else if (r.payment_terms === 'Credit Period') {
      paymentBadgeClass = 'background:#fff7ed; color:#c2410c; border:1px solid #fed7aa; font-weight:700;';
    } else {
      paymentBadgeClass = 'background:#f0fdf4; color:#15803d; border:1px solid #bbf7d0; font-weight:700;';
    }

    const creditDetail = (r.payment_terms === 'Credit Period' && r.credit_period) ? `<div style="font-size:0.72rem; color:#9a3412; margin-top:2px; font-weight:600;">⏳ ${escapeHtml(r.credit_period)}</div>` : '';
    const notesDetail = r.payment_notes ? `<div style="font-size:0.71rem; color:#64748b; margin-top:2px; font-style:italic;" title="${escapeHtml(r.payment_notes)}">📝 ${escapeHtml(r.payment_notes.length > 25 ? r.payment_notes.slice(0, 25) + '…' : r.payment_notes)}</div>` : '';

    return `
      <tr style="border-bottom:1px solid #f1f5f9; transition:background 0.15s ease;" onmouseover="this.style.background='#f8fafc'" onmouseout="this.style.background=''">
        <td style="padding:11px 14px; text-align:center; font-weight:600; color:#64748b;">${si}</td>
        <td style="padding:11px 14px; white-space:nowrap;">${poCell}</td>
        <td style="padding:11px 14px; white-space:nowrap; font-weight:600; color:#334155;">${escapeHtml(r.entry_date || '—')}</td>
        <td style="padding:11px 14px; font-weight:700; color:#0f172a; max-width:180px;">${escapeHtml(r.project_name || '—')}</td>
        <td style="padding:11px 14px; color:#1e40af; font-weight:600;">${escapeHtml(r.site || '—')}</td>
        <td style="padding:11px 14px; color:#64748b;">${escapeHtml(r.zone || '—')}</td>
        <td style="padding:11px 14px;"><span class="badge" style="background:#f1f5f9; color:#475569; padding:2px 8px; border-radius:6px; font-size:0.74rem;">${escapeHtml(r.category || 'Ducting')}</span></td>
        <td style="padding:11px 14px; font-weight:700; color:#475569; white-space:nowrap;">${escapeHtml(r.otf_no || '—')}</td>
        <td style="padding:11px 14px; font-weight:700; color:#2563eb; white-space:nowrap;">${escapeHtml(r.invoice_no || '—')}</td>
        <td style="padding:11px 14px; text-align:right; font-weight:600; color:#0f172a; white-space:nowrap;">${formatCurrency(r.basic_amount || 0)}</td>
        <td style="padding:11px 14px; text-align:right; font-weight:600; color:#475569; white-space:nowrap;">${formatCurrency(r.with_gst || 0)}</td>
        <td style="padding:11px 14px; text-align:right; font-weight:700; color:#0f172a; white-space:nowrap;">${formatCurrency(r.total || 0)}</td>
        <td style="padding:11px 14px; text-align:right; color:#64748b; white-space:nowrap;">${formatCurrency(r.round_off || 0)}</td>
        <td style="padding:11px 14px; text-align:right; font-weight:800; color:#1d4ed8; white-space:nowrap; background:#eff6ff;">${formatCurrency(r.grand_total || 0)}</td>
        <td style="padding:11px 14px; text-align:right; font-weight:600; color:#d97706; white-space:nowrap;">${formatCurrency(r.transport_bill || 0)}</td>
        <td style="padding:11px 14px; color:#334155; font-size:0.80rem;">${escapeHtml(r.transporter_name || '—')}</td>
        <td style="padding:11px 14px; color:#64748b; font-size:0.80rem; max-width:140px;">${escapeHtml(r.contact_details || '—')}</td>
        <td style="padding:11px 14px; white-space:nowrap;">
          <span style="display:inline-block; padding:3px 9px; border-radius:6px; font-size:0.75rem; ${paymentBadgeClass}">
            ${escapeHtml(r.payment_terms || 'Against Invoice')}
          </span>
          ${creditDetail}
          ${notesDetail}
        </td>
        <td style="padding:11px 14px; text-align:center; white-space:nowrap;">
          <button type="button" onclick="window.editCommercialEntry('${escapeHtml(r.id)}')"
            style="background:#f1f5f9; border:1px solid #cbd5e1; border-radius:6px; padding:4px 8px; font-size:0.78rem; font-weight:700; color:#1e40af; cursor:pointer; margin-right:4px;" title="Edit entry">
            ✏️
          </button>
          <button type="button" onclick="window.deleteCommercialEntry('${escapeHtml(r.id)}')"
            style="background:#fef2f2; border:1px solid #fca5a5; border-radius:6px; padding:4px 8px; font-size:0.78rem; font-weight:700; color:#dc2626; cursor:pointer;" title="Delete entry">
            🗑️
          </button>
        </td>
      </tr>
    `;
  }).join('');

  if (typeof window.initAllTopScrollbars === "function") window.initAllTopScrollbars();
}

function openCommercialEntryModal(entry = null) {
  const modal = document.getElementById('modal-commercial-entry');
  if (!modal) return;

  const titleEl = document.getElementById('comm-modal-title');
  const errEl = document.getElementById('comm-form-error');
  if (errEl) { errEl.classList.add('hidden'); errEl.textContent = ''; }

  const todayStr = new Date().toISOString().split('T')[0];

  if (entry) {
    if (titleEl) titleEl.textContent = 'Commercial Data Sheet — Edit Entry';
    document.getElementById('comm-entry-id').value = entry.id || '';
    document.getElementById('comm-customer-name').value = entry.customer_name || entry.party_name || '';
    document.getElementById('comm-cust-po-no').value = entry.customer_po_no || '';
    document.getElementById('comm-cust-po-date').value = entry.customer_po_date || '';
    document.getElementById('comm-entry-date').value = entry.entry_date || todayStr;
    document.getElementById('comm-project-name').value = entry.project_name || '';
    document.getElementById('comm-site-input').value = entry.site || '';
    document.getElementById('comm-zone-input').value = entry.zone || '';
    document.getElementById('comm-category-select').value = entry.category || 'Ducting';

    document.getElementById('comm-otf-no').value = entry.otf_no || '';
    document.getElementById('comm-invoice-no').value = entry.invoice_no || '';
    document.getElementById('comm-basic-amount').value = entry.basic_amount || '';
    document.getElementById('comm-transport-bill').value = entry.transport_bill || '';
    document.getElementById('comm-transport-exp').value = entry.transport_exp || '';
    document.getElementById('comm-total').value = entry.total || '';
    document.getElementById('comm-cgst').value = entry.cgst || '';
    document.getElementById('comm-sgst').value = entry.sgst || '';
    document.getElementById('comm-round-off').value = entry.round_off || '';
    document.getElementById('comm-grand-total').value = entry.grand_total || '';
    document.getElementById('comm-transporter-name').value = entry.transporter_name || '';
    document.getElementById('comm-contact-details').value = entry.contact_details || '';

    // Payment terms
    const pTerm = entry.payment_terms || 'Against Invoice';
    const radios = document.querySelectorAll('input[name="comm_payment_terms"]');
    radios.forEach(r => { r.checked = (r.value === pTerm); });
    onPaymentTermsChange(pTerm);
    document.getElementById('comm-credit-period-input').value = entry.credit_period || '';
    document.getElementById('comm-payment-notes').value = entry.payment_notes || '';
  } else {
    if (titleEl) titleEl.textContent = 'Commercial Data Sheet — Add Entry';
    document.getElementById('comm-entry-id').value = '';
    document.getElementById('comm-customer-name').value = '';
    document.getElementById('comm-cust-po-no').value = '';
    document.getElementById('comm-cust-po-date').value = '';
    document.getElementById('comm-entry-date').value = todayStr;
    document.getElementById('comm-project-name').value = '';
    document.getElementById('comm-site-input').value = '';
    document.getElementById('comm-zone-input').value = '';
    document.getElementById('comm-category-select').value = 'Ducting';

    document.getElementById('comm-otf-no').value = '';
    document.getElementById('comm-invoice-no').value = '';
    document.getElementById('comm-basic-amount').value = '';
    document.getElementById('comm-transport-bill').value = '';
    document.getElementById('comm-transport-exp').value = '';
    document.getElementById('comm-total').value = '';
    document.getElementById('comm-cgst').value = '';
    document.getElementById('comm-sgst').value = '';
    document.getElementById('comm-round-off').value = '';
    document.getElementById('comm-grand-total').value = '';
    document.getElementById('comm-transporter-name').value = '';
    document.getElementById('comm-contact-details').value = '';

    const radios = document.querySelectorAll('input[name="comm_payment_terms"]');
    radios.forEach(r => { r.checked = (r.value === 'Against Invoice'); });
    onPaymentTermsChange('Against Invoice');
    document.getElementById('comm-credit-period-input').value = '';
    document.getElementById('comm-payment-notes').value = '';
  }

  // Reset voucher matching indicator & picker
  const autofillIndicator = document.getElementById('comm-autofill-indicator');
  if (autofillIndicator) autofillIndicator.style.display = 'none';
  const voucherGroup = document.getElementById('comm-matching-voucher-group');
  if (voucherGroup) voucherGroup.style.display = 'none';

  modal.classList.remove('hidden');

  if (!commercialLookupLoaded) {
    loadCommercialLookupData();
  }
}

function closeCommercialEntryModal() {
  const modal = document.getElementById('modal-commercial-entry');
  if (modal) modal.classList.add('hidden');
}

function onCommercialProjectOrSiteChange() {
  const projInput = (document.getElementById('comm-project-name')?.value || '').trim();
  const siteInput = (document.getElementById('comm-site-input')?.value || '').trim();
  const zoneInput = document.getElementById('comm-zone-input');

  const pLower = projInput.toLowerCase();
  const sLower = siteInput.toLowerCase();

  // 1. Try to auto-populate Site & Zone from selected Project if available
  if (projInput && commercialLookupData.projects) {
    const matchedProj = commercialLookupData.projects.find(p => {
      const pName = (p.project_name || '').toLowerCase();
      return pName === pLower || (pLower.length >= 3 && pName.includes(pLower));
    });

    if (matchedProj) {
      if (!siteInput && matchedProj.place) {
        document.getElementById('comm-site-input').value = matchedProj.place;
      }
      if (zoneInput && (!zoneInput.value || zoneInput.value === '') && matchedProj.zone) {
        zoneInput.value = matchedProj.zone;
      }
    }
  }

  // 2. Search for matching Billing Tally Vouchers
  const effectiveSite = (document.getElementById('comm-site-input')?.value || siteInput).trim().toLowerCase();
  const effectiveProj = projInput.toLowerCase();

  if (!effectiveSite && !effectiveProj) {
    const vg = document.getElementById('comm-matching-voucher-group');
    if (vg) vg.style.display = 'none';
    const ind = document.getElementById('comm-autofill-indicator');
    if (ind) ind.style.display = 'none';
    return;
  }

  const vouchers = commercialLookupData.vouchers || [];
  const matches = vouchers.filter(v => {
    const vSite = (v.site || '').toLowerCase();
    const vParty = (v.party_name || '').toLowerCase();
    const vOtf = (v.otf_no || '').toLowerCase();

    // Check site match
    const siteMatches = effectiveSite && (
      vSite === effectiveSite ||
      vSite.includes(effectiveSite) ||
      effectiveSite.includes(vSite)
    );

    // Check project name match
    const projMatches = effectiveProj && (
      vSite.includes(effectiveProj) ||
      effectiveProj.includes(vSite) ||
      vParty.includes(effectiveProj) ||
      effectiveProj.includes(vParty) ||
      vOtf === effectiveProj
    );

    return siteMatches || projMatches;
  });

  const voucherGroup = document.getElementById('comm-matching-voucher-group');
  const voucherSelect = document.getElementById('comm-matched-voucher-select');
  const indicator = document.getElementById('comm-autofill-indicator');

  if (matches.length === 1) {
    // Exactly 1 match: automatically populate!
    applyCommercialVoucher(matches[0]);
    if (voucherGroup) voucherGroup.style.display = 'none';
    if (indicator) {
      indicator.style.display = 'inline-block';
      indicator.textContent = `✓ Auto-filled from Voucher #${matches[0].invoice_no} (${matches[0].party_name || ''})`;
    }
  } else if (matches.length > 1) {
    // Multiple matches: show dropdown picker so user can choose
    if (voucherGroup && voucherSelect) {
      voucherGroup.style.display = 'block';
      let html = `<option value="">-- Choose one of ${matches.length} matching Tally Vouchers --</option>`;
      matches.forEach((v, idx) => {
        const label = `Inv #${v.invoice_no} | OTF: ${v.otf_no} | ${v.party_name || 'Client'} | Total: ₹${formatINR(v.grand_total || v.total || 0)}`;
        html += `<option value="${idx}">${escapeHtml(label)}</option>`;
      });
      voucherSelect.innerHTML = html;
      voucherSelect._currentMatches = matches;
    }
    if (indicator) {
      indicator.style.display = 'inline-block';
      indicator.textContent = `⚡ ${matches.length} matching billing vouchers found`;
    }
  } else {
    if (voucherGroup) voucherGroup.style.display = 'none';
    if (indicator) indicator.style.display = 'none';
  }
}

function onCommercialSelectMatchedVoucher(val) {
  const select = document.getElementById('comm-matched-voucher-select');
  if (!select || val === '' || !select._currentMatches) return;
  const idx = parseInt(val, 10);
  const v = select._currentMatches[idx];
  if (v) {
    applyCommercialVoucher(v);
    const indicator = document.getElementById('comm-autofill-indicator');
    if (indicator) {
      indicator.style.display = 'inline-block';
      indicator.textContent = `✓ Auto-filled from Voucher #${v.invoice_no}`;
    }
  }
}

function applyCommercialVoucher(v) {
  if (!v) return;

  if (v.otf_no && v.otf_no !== '—') document.getElementById('comm-otf-no').value = v.otf_no;
  if (v.invoice_no && v.invoice_no !== '—') document.getElementById('comm-invoice-no').value = v.invoice_no;

  if (v.basic_amount) document.getElementById('comm-basic-amount').value = v.basic_amount;
  if (v.transport_bill) document.getElementById('comm-transport-bill').value = v.transport_bill;
  if (v.transport_exp) document.getElementById('comm-transport-exp').value = v.transport_exp;
  if (v.round_off !== undefined) document.getElementById('comm-round-off').value = v.round_off;

  if (v.transporter_name) document.getElementById('comm-transporter-name').value = v.transporter_name;
  if (v.contact_details) document.getElementById('comm-contact-details').value = v.contact_details;

  // Auto-fill Customer Name and PO info if available in voucher and empty in form
  const custInput = document.getElementById('comm-customer-name');
  if (custInput && !custInput.value && (v.party_name || v.customer_name)) {
    custInput.value = v.party_name || v.customer_name;
  }
  const poInput = document.getElementById('comm-cust-po-no');
  if (poInput && !poInput.value && v.customer_po_no) {
    poInput.value = v.customer_po_no;
  }
  const poDateInput = document.getElementById('comm-cust-po-date');
  if (poDateInput && !poDateInput.value && v.customer_po_date) {
    poDateInput.value = v.customer_po_date;
  }

  calcCommercialTotals();
}

function calcCommercialTotals() {
  const basic = parseFloat(document.getElementById('comm-basic-amount')?.value) || 0;
  const transportBilled = parseFloat(document.getElementById('comm-transport-bill')?.value) || 0;
  const total = Math.round((basic + transportBilled) * 100) / 100;

  const totalEl = document.getElementById('comm-total');
  if (totalEl) totalEl.value = total.toFixed(2);

  const cgst = Math.round(total * 0.09 * 100) / 100;
  const sgst = Math.round(total * 0.09 * 100) / 100;

  const cgstEl = document.getElementById('comm-cgst');
  if (cgstEl) cgstEl.value = cgst.toFixed(2);

  const sgstEl = document.getElementById('comm-sgst');
  if (sgstEl) sgstEl.value = sgst.toFixed(2);

  const roundOff = parseFloat(document.getElementById('comm-round-off')?.value) || 0;
  const grandTotal = Math.round((total + cgst + sgst + roundOff) * 100) / 100;

  const grandEl = document.getElementById('comm-grand-total');
  if (grandEl) {
    grandEl.value = grandTotal.toFixed(2);
  }
}

function onPaymentTermsChange(term) {
  const container = document.getElementById('comm-credit-period-container');
  if (container) {
    container.style.display = (term === 'Credit Period') ? 'block' : 'none';
  }
}

async function submitCommercialEntry(e) {
  if (e && e.preventDefault) e.preventDefault();

  const errEl = document.getElementById('comm-form-error');
  if (errEl) { errEl.classList.add('hidden'); errEl.textContent = ''; }

  const id = document.getElementById('comm-entry-id')?.value;
  const customer_name = document.getElementById('comm-customer-name')?.value.trim();
  const customer_po_no = document.getElementById('comm-cust-po-no')?.value.trim();
  const customer_po_date = document.getElementById('comm-cust-po-date')?.value;
  const entry_date = document.getElementById('comm-entry-date')?.value;
  const project_name = document.getElementById('comm-project-name')?.value.trim();
  const site = document.getElementById('comm-site-input')?.value.trim();
  const zone = document.getElementById('comm-zone-input')?.value.trim();
  const category = document.getElementById('comm-category-select')?.value;

  const otf_no = document.getElementById('comm-otf-no')?.value.trim();
  const invoice_no = document.getElementById('comm-invoice-no')?.value.trim();
  const basic_amount = parseFloat(document.getElementById('comm-basic-amount')?.value) || 0;
  const transport_bill = parseFloat(document.getElementById('comm-transport-bill')?.value) || 0;
  const transport_exp = parseFloat(document.getElementById('comm-transport-exp')?.value) || 0;
  const transport_margin = Math.round((transport_bill - transport_exp) * 100) / 100;
  const total = Math.round((basic_amount + transport_bill) * 100) / 100;
  const cgst = Math.round(total * 0.09 * 100) / 100;
  const sgst = Math.round(total * 0.09 * 100) / 100;
  const tax_amount = Math.round((cgst + sgst) * 100) / 100;
  const with_gst = Math.round((total + tax_amount) * 100) / 100;
  const round_off = parseFloat(document.getElementById('comm-round-off')?.value) || 0;
  const grand_total = Math.round((with_gst + round_off) * 100) / 100;
  const transporter_name = document.getElementById('comm-transporter-name')?.value.trim();
  const contact_details = document.getElementById('comm-contact-details')?.value.trim();

  const paymentTermsRadio = document.querySelector('input[name="comm_payment_terms"]:checked');
  const payment_terms = paymentTermsRadio ? paymentTermsRadio.value : 'Against Invoice';
  const credit_period = document.getElementById('comm-credit-period-input')?.value.trim();
  const payment_notes = document.getElementById('comm-payment-notes')?.value.trim();

  if (!project_name && !site) {
    if (errEl) {
      errEl.classList.remove('hidden');
      errEl.textContent = 'Please provide a Project Name or Site.';
    }
    return;
  }

  const payload = {
    customer_name,
    customer_po_no,
    customer_po_date,
    entry_date,
    project_name,
    site,
    zone,
    category,
    otf_no,
    invoice_no,
    basic_amount,
    transport_bill,
    transport_exp,
    transport_margin,
    total,
    cgst,
    sgst,
    tax_amount,
    with_gst,
    round_off,
    grand_total,
    transporter_name,
    contact_details,
    payment_terms,
    credit_period,
    payment_notes,
    branch: currentBranch
  };

  const saveBtn = document.getElementById('comm-save-btn');
  const origHtml = saveBtn ? saveBtn.innerHTML : '';
  if (saveBtn) {
    saveBtn.disabled = true;
    saveBtn.innerHTML = '<span>⏳ Saving...</span>';
  }

  try {
    const isEdit = Boolean(id);
    const url = isEdit ? `/accounts/commercial-entry/${encodeURIComponent(id)}` : '/accounts/commercial-entry';
    const method = isEdit ? 'PUT' : 'POST';

    const res = await apiFetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.error || 'Failed to save Commercial Entry');
    }

    showToast(`✅ ${isEdit ? 'Entry updated' : 'Commercial Entry added'} successfully!`, 'success');
    closeCommercialEntryModal();
    await loadCommercialData();
  } catch (err) {
    console.error('submitCommercialEntry error:', err);
    if (errEl) {
      errEl.classList.remove('hidden');
      errEl.textContent = err.message || 'Error saving commercial entry';
    }
  } finally {
    if (saveBtn) {
      saveBtn.disabled = false;
      saveBtn.innerHTML = origHtml;
    }
  }
}

function editCommercialEntry(id) {
  const item = allCommercialList.find(e => String(e.id) === String(id));
  if (!item) {
    showToast('Commercial entry not found', 'error');
    return;
  }
  openCommercialEntryModal(item);
}

async function deleteCommercialEntry(id) {
  const item = allCommercialList.find(e => String(e.id) === String(id));
  const desc = item ? `${item.project_name || item.site || ''} (${item.invoice_no || item.customer_po_no || 'Entry'})` : 'this commercial entry';
  if (!confirm(`Are you sure you want to delete ${desc}?\n\nThis action cannot be undone.`)) {
    return;
  }

  try {
    const res = await apiFetch(`/accounts/commercial-entry/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.error || 'Failed to delete entry');
    }
    showToast('Commercial entry deleted successfully', 'success');
    await loadCommercialData();
  } catch (err) {
    console.error('deleteCommercialEntry error:', err);
    showToast(err.message || 'Error deleting commercial entry', 'error');
  }
}

// Search input event listener
document.addEventListener('DOMContentLoaded', () => {
  const searchInput = document.getElementById('commercial-search-input');
  if (searchInput) {
    let timer = null;
    searchInput.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        commercialCurrentPage = 1;
        renderCommercialTable();
      }, 200);
    });
  }
});

// Window bindings
window.openCommercialEntryModal = openCommercialEntryModal;
window.closeCommercialEntryModal = closeCommercialEntryModal;
window.onCommercialProjectOrSiteChange = onCommercialProjectOrSiteChange;
window.onCommercialSelectMatchedVoucher = onCommercialSelectMatchedVoucher;
window.calcCommercialTotals = calcCommercialTotals;
window.onPaymentTermsChange = onPaymentTermsChange;
window.submitCommercialEntry = submitCommercialEntry;
window.editCommercialEntry = editCommercialEntry;
window.deleteCommercialEntry = deleteCommercialEntry;
window.loadCommercialData = loadCommercialData;
window.renderCommercialTable = renderCommercialTable;


