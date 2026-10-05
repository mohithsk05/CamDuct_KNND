/**
 * accounts.js — Accounts Department Logic, Tab Management & Planning Requests
 */

let currentUser = null;
let currentBranch = 'maalur';
let activeMainTab = 'ledger';
let activeSubTab = 'ap'; // 'ap' | 'ar' | 'billing' | 'paid' | 'received' | 'balance'
let balanceActiveType = 'paid'; // 'paid' (To be PAID) | 'received' (To be RECEIVED)

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];
const CURRENT_REALTIME_MONTH = MONTH_NAMES[new Date().getMonth()];
const CURRENT_REALTIME_YEAR = String(new Date().getFullYear());

// Filters state
const tabMonthFilters = {
  ledger_ap: CURRENT_REALTIME_MONTH,
  ledger_ar: CURRENT_REALTIME_MONTH,
  ledger_billing: CURRENT_REALTIME_MONTH,
  ledger_paid: CURRENT_REALTIME_MONTH,
  ledger_received: CURRENT_REALTIME_MONTH,
  ledger_balance: CURRENT_REALTIME_MONTH
};
const tabYearFilters = {
  ledger_ap: CURRENT_REALTIME_YEAR,
  ledger_ar: CURRENT_REALTIME_YEAR,
  ledger_billing: CURRENT_REALTIME_YEAR,
  ledger_paid: CURRENT_REALTIME_YEAR,
  ledger_received: CURRENT_REALTIME_YEAR,
  ledger_balance: CURRENT_REALTIME_YEAR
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

function syncAccountsURLState() {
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

    window.history.replaceState({}, '', url.toString());
  } catch (e) {}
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

  setupUI();
  setupNotifications();
  setupTabHandlers();
  setupAllSubtabHandlers();
  setupUploadedTallyModal();
  setupPlanningRequests();
  checkPlanningRequests();

  // Restore active tab and subtab from URL or storage
  const initialTab = urlParams.get('tab') || sessionStorage.getItem('accounts_active_tab') || localStorage.getItem('accounts_active_tab');
  const initialSubTab = urlParams.get('subtab') || sessionStorage.getItem('accounts_active_subtab') || localStorage.getItem('accounts_active_subtab');

  if (initialTab) {
    switchMainTab(initialTab);
    if (initialSubTab && initialTab === 'ledger') {
      switchSubTab(initialSubTab);
    } else {
      switchSubTab('ap');
    }
  } else {
    switchSubTab('ap');
    syncAccountsURLState();
  }
});

function setupUI() {
  const userAvatar = document.getElementById('user-avatar');
  const userName = document.getElementById('user-name');
  const branchPillText = document.getElementById('branch-pill-text');

  if (userAvatar) userAvatar.textContent = (currentUser.full_name || currentUser.username || 'A')[0].toUpperCase();
  if (userName) userName.textContent = currentUser.full_name || currentUser.username || 'Accounts';
  if (branchPillText) branchPillText.textContent = `${currentBranch.toUpperCase()} BRANCH`;

  // Back button
  const backBtn = document.getElementById('back-btn');
  if (backBtn) {
    backBtn.addEventListener('click', () => {
      if (currentUser.role === 'admin') {
        window.location.href = `/admin-dashboard.html?branch=${currentBranch}`;
      } else if (currentUser.role === 'manager') {
        window.location.href = `/manager-dashboard.html?branch=${currentBranch}`;
      } else {
        window.location.href = `/dept-dashboard.html?branch=${currentBranch}`;
      }
    });
  }

  // Refresh button
  const refreshBtn = document.getElementById('refresh-btn');
  if (refreshBtn) {
    refreshBtn.addEventListener('click', () => {
      window.location.reload();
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
      showToast(`Filtered by ${selectedMonth === 'all' ? 'All Months' : selectedMonth}`, 'info');
      refreshActiveSubtabData();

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
      switchMainTab(tab);
    });
  });

  const subTabBtns = document.querySelectorAll('.accounts-subtab-btn');
  subTabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const subtab = btn.dataset.subtab;
      switchSubTab(subtab);
    });
  });
}

function switchMainTab(tab) {
  activeMainTab = tab;
  document.querySelectorAll('.accounts-tab-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.tab === tab);
  });

  const ledgerSubtabsBar = document.getElementById('ledger-subtabs-bar');
  if (ledgerSubtabsBar) {
    ledgerSubtabsBar.classList.toggle('hidden', tab !== 'ledger');
  }

  syncFiltersWithActiveSubtab();
  syncAccountsURLState();
}

function switchSubTab(subtab) {
  activeSubTab = subtab;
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
  syncAccountsURLState();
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
  if (activeMainTab !== 'ledger') return;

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
        const m = getActiveMonth();
        const y = getActiveYear();
        window.location.href = `/api/accounts/download-report?type=${cfg.downloadType}&month=${encodeURIComponent(m)}&year=${encodeURIComponent(y)}&branch=${encodeURIComponent(currentBranch)}`;
      });
    }
  });

  // Balance view toggles
  const togglePaid = document.getElementById('balance-toggle-paid');
  const toggleReceived = document.getElementById('balance-toggle-received');

  if (togglePaid) {
    togglePaid.addEventListener('click', () => {
      balanceActiveType = 'paid';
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

// ═════════════════════════════════════════════════════════════════════════════
// 1. ACCOUNTS PAYABLE (AP) DATA LOADER
// ═════════════════════════════════════════════════════════════════════════════

async function loadPayableData() {
  const tbody = document.getElementById('ap-data-tbody');
  const statAmount = document.getElementById('stat-ap-amount');
  const statBills = document.getElementById('stat-ap-bills');
  const statSuppliers = document.getElementById('stat-ap-suppliers');

  if (tbody) tbody.innerHTML = `<tr><td colspan="9" style="text-align:center; padding:36px; color:#64748b;">Loading Accounts Payable...</td></tr>`;

  try {
    const month = getActiveMonth();
    const year = getActiveYear();

    const res = await apiFetch(`/accounts/payable-data?month=${encodeURIComponent(month)}&year=${encodeURIComponent(year)}&branch=${encodeURIComponent(currentBranch)}`);
    if (!res || !res.ok) {
      if (tbody) tbody.innerHTML = `<tr><td colspan="9" style="text-align:center; padding:36px; color:#ef4444;">Failed to load Accounts Payable data</td></tr>`;
      return;
    }

    const payload = await res.json();
    const list = payload.data || [];

    if (statAmount) statAmount.textContent = `₹ ${Number(payload.total_payable || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
    if (statBills) statBills.textContent = String(payload.total_bills || 0);
    if (statSuppliers) statSuppliers.textContent = String(payload.total_suppliers || 0);

    if (list.length === 0) {
      if (tbody) tbody.innerHTML = `
        <tr>
          <td colspan="9" style="text-align:center; padding:48px 24px; color:#64748b;">
            <div style="font-size:2.4rem; margin-bottom:8px;">📤</div>
            <div style="font-weight:700; color:#0f172a; font-size:1rem;">No Accounts Payable for ${month === 'all' ? 'Any Month' : month} ${year === 'all' ? '' : year}</div>
            <p style="margin:4px 0 0; font-size:0.85rem;">Upload a Payable Tally sheet using the "Upload Tally Sheet" button.</p>
          </td>
        </tr>
      `;
      return;
    }

    if (tbody) {
      tbody.innerHTML = list.map((r, idx) => `
        <tr style="border-bottom: 1px solid #f1f5f9; transition: background 0.15s;" onmouseover="this.style.background='#f8fafc'" onmouseout="this.style.background='transparent'">
          <td style="padding:11px 14px; font-weight:700; color:#475569;">${idx + 1}</td>
          <td style="padding:11px 14px; white-space:nowrap; color:#334155;">${escapeHtml(r.date ? r.date.split(' ')[0] : '—')}</td>
          <td style="padding:11px 14px; font-weight:700; color:#2563eb;">${escapeHtml(r.ref_no || '—')}</td>
          <td style="padding:11px 14px; font-weight:700; color:#0f172a;">${escapeHtml(r.supplier_name || '—')}</td>
          <td style="padding:11px 14px; color:#64748b;"><span class="badge" style="background:#f1f5f9; color:#475569; padding:2px 8px; border-radius:6px; font-size:0.75rem;">${escapeHtml(r.category || 'Suppliers')}</span></td>
          <td style="padding:11px 14px; text-align:right; color:#64748b;">₹ ${Number(r.opening_amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
          <td style="padding:11px 14px; text-align:right; font-weight:800; color:#1d4ed8;">₹ ${Number(r.pending_amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
          <td style="padding:11px 14px; text-align:center; color:#2563eb; font-weight:700;">${r.due_days ? `${r.due_days}d` : '—'}</td>
          <td style="padding:11px 14px; text-align:center;">
            <span style="font-size:0.75rem; font-weight:800; padding:3px 10px; border-radius:12px; background:${r.pending_amount > 0 ? '#eff6ff' : '#f0fdf4'}; color:${r.pending_amount > 0 ? '#1d4ed8' : '#15803d'}; border:1px solid ${r.pending_amount > 0 ? '#bfdbfe' : '#bbf7d0'};">
              ${escapeHtml(r.status || 'Pending')}
            </span>
          </td>
        </tr>
      `).join('');
    }
  } catch (e) {
    console.error('Error loading payable data:', e);
    if (tbody) tbody.innerHTML = `<tr><td colspan="9" style="text-align:center; padding:36px; color:#ef4444;">Error loading Accounts Payable</td></tr>`;
  }
}

// ═════════════════════════════════════════════════════════════════════════════
// 2. ACCOUNTS RECEIVABLE (AR) DATA LOADER
// ═════════════════════════════════════════════════════════════════════════════

async function loadReceivableData() {
  const tbody = document.getElementById('ar-data-tbody');
  const statAmount = document.getElementById('stat-ar-rec-amount');
  const statBills = document.getElementById('stat-ar-rec-bills');
  const statClients = document.getElementById('stat-ar-rec-clients');

  if (tbody) tbody.innerHTML = `<tr><td colspan="9" style="text-align:center; padding:36px; color:#64748b;">Loading Accounts Receivable...</td></tr>`;

  try {
    const month = getActiveMonth();
    const year = getActiveYear();

    const res = await apiFetch(`/accounts/receivable-data?month=${encodeURIComponent(month)}&year=${encodeURIComponent(year)}&branch=${encodeURIComponent(currentBranch)}`);
    if (!res || !res.ok) {
      if (tbody) tbody.innerHTML = `<tr><td colspan="9" style="text-align:center; padding:36px; color:#ef4444;">Failed to load Accounts Receivable data</td></tr>`;
      return;
    }

    const payload = await res.json();
    const list = payload.data || [];

    if (statAmount) statAmount.textContent = `₹ ${Number(payload.total_receivable || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
    if (statBills) statBills.textContent = String(payload.total_bills || 0);
    if (statClients) statClients.textContent = String(payload.total_clients || 0);

    if (list.length === 0) {
      if (tbody) tbody.innerHTML = `
        <tr>
          <td colspan="9" style="text-align:center; padding:48px 24px; color:#64748b;">
            <div style="font-size:2.4rem; margin-bottom:8px;">📥</div>
            <div style="font-weight:700; color:#0f172a; font-size:1rem;">No Accounts Receivable for ${month === 'all' ? 'Any Month' : month} ${year === 'all' ? '' : year}</div>
            <p style="margin:4px 0 0; font-size:0.85rem;">Upload a Receivable Tally sheet using the "Upload Tally Sheet" button.</p>
          </td>
        </tr>
      `;
      return;
    }

    if (tbody) {
      tbody.innerHTML = list.map((r, idx) => `
        <tr style="border-bottom: 1px solid #f1f5f9; transition: background 0.15s;" onmouseover="this.style.background='#f8fafc'" onmouseout="this.style.background='transparent'">
          <td style="padding:11px 14px; font-weight:700; color:#475569;">${idx + 1}</td>
          <td style="padding:11px 14px; white-space:nowrap; color:#334155;">${escapeHtml(r.date ? r.date.split(' ')[0] : '—')}</td>
          <td style="padding:11px 14px; font-weight:700; color:#2563eb;">${escapeHtml(r.ref_no || '—')}</td>
          <td style="padding:11px 14px; font-weight:700; color:#0f172a;">${escapeHtml(r.customer_name || '—')}</td>
          <td style="padding:11px 14px; color:#64748b;"><span class="badge" style="background:#f1f5f9; color:#475569; padding:2px 8px; border-radius:6px; font-size:0.75rem;">${escapeHtml(r.category || 'Customers')}</span></td>
          <td style="padding:11px 14px; text-align:right; color:#64748b;">₹ ${Number(r.opening_amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
          <td style="padding:11px 14px; text-align:right; font-weight:800; color:#1d4ed8;">₹ ${Number(r.pending_amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
          <td style="padding:11px 14px; text-align:center; color:#2563eb; font-weight:700;">${r.due_days ? `${r.due_days}d` : '—'}</td>
          <td style="padding:11px 14px; text-align:center;">
            <span style="font-size:0.75rem; font-weight:800; padding:3px 10px; border-radius:12px; background:${r.pending_amount > 0 ? '#eff6ff' : '#f0fdf4'}; color:${r.pending_amount > 0 ? '#1d4ed8' : '#15803d'}; border:1px solid ${r.pending_amount > 0 ? '#bfdbfe' : '#bbf7d0'};">
              ${escapeHtml(r.status || 'Pending')}
            </span>
          </td>
        </tr>
      `).join('');
    }
  } catch (e) {
    console.error('Error loading receivable data:', e);
    if (tbody) tbody.innerHTML = `<tr><td colspan="9" style="text-align:center; padding:36px; color:#ef4444;">Error loading Accounts Receivable</td></tr>`;
  }
}

// ═════════════════════════════════════════════════════════════════════════════
// 3. BILLING DATA LOADER
// ═════════════════════════════════════════════════════════════════════════════

async function loadBillingData() {
  const tbody = document.getElementById('billing-data-tbody');
  const statRev = document.getElementById('stat-ar-revenue');
  const statItems = document.getElementById('stat-ar-items');
  const statQty = document.getElementById('stat-ar-qty');
  const statInvoices = document.getElementById('stat-ar-invoices');

  if (tbody) tbody.innerHTML = `<tr><td colspan="13" style="text-align:center; padding:36px; color:#64748b;">Loading Billing Data...</td></tr>`;

  try {
    const month = getActiveMonth();
    const year = getActiveYear();

    const res = await apiFetch(`/accounts/billing-data?month=${encodeURIComponent(month)}&year=${encodeURIComponent(year)}&branch=${encodeURIComponent(currentBranch)}`);
    if (!res || !res.ok) {
      if (tbody) tbody.innerHTML = `<tr><td colspan="13" style="text-align:center; padding:36px; color:#ef4444;">Failed to load billing data</td></tr>`;
      return;
    }

    const payload = await res.json();
    const list = payload.data || [];

    if (statRev) statRev.textContent = `₹ ${Number(payload.total_revenue || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
    if (statItems) statItems.textContent = String(payload.count || 0);
    if (statQty) statQty.textContent = Number(payload.total_qty || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
    if (statInvoices) statInvoices.textContent = String(payload.total_invoices || 0);

    if (list.length === 0) {
      if (tbody) tbody.innerHTML = `
        <tr>
          <td colspan="13" style="text-align:center; padding:48px 24px; color:#64748b;">
            <div style="font-size:2.4rem; margin-bottom:8px;">📊</div>
            <div style="font-weight:700; color:#0f172a; font-size:1rem;">No Billing Data for ${month === 'all' ? 'Any Month' : month} ${year === 'all' ? '' : year}</div>
            <p style="margin:4px 0 0; font-size:0.85rem;">Upload a Tally Sales Register sheet using the "Upload Tally Sheet" button.</p>
          </td>
        </tr>
      `;
      return;
    }

    if (tbody) {
      tbody.innerHTML = list.map((r, idx) => `
        <tr style="border-bottom: 1px solid #f1f5f9; transition: background 0.15s;" onmouseover="this.style.background='#f8fafc'" onmouseout="this.style.background='transparent'">
          <td style="padding:10px 12px; font-weight:700; color:#475569;">${idx + 1}</td>
          <td style="padding:10px 12px; color:#334155;">${escapeHtml(r.month || '')}</td>
          <td style="padding:10px 12px; white-space:nowrap; color:#334155;">${escapeHtml(r.date ? r.date.split(' ')[0] : '')}</td>
          <td style="padding:10px 12px; font-weight:600; color:#2563eb;">${escapeHtml(r.otf || '')}</td>
          <td style="padding:10px 12px; font-weight:700; color:#0f172a;">${escapeHtml(r.invoice_no || '')}</td>
          <td style="padding:10px 12px; font-weight:600; color:#1e293b; max-width:220px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${escapeHtml(r.party_name || '')}">${escapeHtml(r.party_name || '')}</td>
          <td style="padding:10px 12px; color:#475569; max-width:180px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${escapeHtml(r.site || '')}">${escapeHtml(r.site || '')}</td>
          <td style="padding:10px 12px; font-weight:600; color:#0f172a;">${escapeHtml(r.product || '')}</td>
          <td style="padding:10px 12px; color:#475569;">${escapeHtml(r.raw_material || '')}</td>
          <td style="padding:10px 12px; color:#64748b;">${escapeHtml(r.units || '')}</td>
          <td style="padding:10px 12px; text-align:right; font-weight:600; color:#0f172a;">${Number(r.qty || 0).toLocaleString('en-IN')}</td>
          <td style="padding:10px 12px; text-align:right; color:#475569;">₹ ${Number(r.price || 0).toLocaleString('en-IN')}</td>
          <td style="padding:10px 12px; text-align:right; font-weight:800; color:#0f172a;">₹ ${Number(r.total || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
        </tr>
      `).join('');
    }
  } catch (e) {
    console.error('Error loading billing data:', e);
    if (tbody) tbody.innerHTML = `<tr><td colspan="13" style="text-align:center; padding:36px; color:#ef4444;">Error loading Billing Data</td></tr>`;
  }
}

// ═════════════════════════════════════════════════════════════════════════════
// 4. AMOUNT PAID DATA LOADER
// ═════════════════════════════════════════════════════════════════════════════

async function loadPaidData() {
  const tbody = document.getElementById('paid-data-tbody');
  const statAmount = document.getElementById('stat-paid-amount');
  const statCount = document.getElementById('stat-paid-count');
  const statSuppliers = document.getElementById('stat-paid-suppliers');

  if (tbody) tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:36px; color:#64748b;">Loading Amount Paid Data...</td></tr>`;

  try {
    const month = getActiveMonth();
    const year = getActiveYear();

    const res = await apiFetch(`/accounts/paid-data?month=${encodeURIComponent(month)}&year=${encodeURIComponent(year)}&branch=${encodeURIComponent(currentBranch)}`);
    if (!res || !res.ok) {
      if (tbody) tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:36px; color:#ef4444;">Failed to load Amount Paid data</td></tr>`;
      return;
    }

    const payload = await res.json();
    const list = payload.data || [];

    if (statAmount) statAmount.textContent = `₹ ${Number(payload.total_paid || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
    if (statCount) statCount.textContent = String(payload.total_transactions || 0);
    if (statSuppliers) statSuppliers.textContent = String(payload.total_suppliers || 0);

    if (list.length === 0) {
      if (tbody) tbody.innerHTML = `
        <tr>
          <td colspan="8" style="text-align:center; padding:48px 24px; color:#64748b;">
            <div style="font-size:2.4rem; margin-bottom:8px;">💸</div>
            <div style="font-weight:700; color:#0f172a; font-size:1rem;">No Payment Entries for ${month === 'all' ? 'Any Month' : month} ${year === 'all' ? '' : year}</div>
            <p style="margin:4px 0 0; font-size:0.85rem;">Upload an Amount Paid Tally sheet using the "Upload Tally Sheet" button.</p>
          </td>
        </tr>
      `;
      return;
    }

    if (tbody) {
      tbody.innerHTML = list.map((r, idx) => `
        <tr style="border-bottom: 1px solid #f1f5f9; transition: background 0.15s;" onmouseover="this.style.background='#f8fafc'" onmouseout="this.style.background='transparent'">
          <td style="padding:11px 14px; font-weight:700; color:#475569;">${idx + 1}</td>
          <td style="padding:11px 14px; white-space:nowrap; color:#334155;">${escapeHtml(r.date ? r.date.split(' ')[0] : '—')}</td>
          <td style="padding:11px 14px; font-weight:700; color:#2563eb;">${escapeHtml(r.voucher_no || '—')}</td>
          <td style="padding:11px 14px; font-weight:700; color:#0f172a;">${escapeHtml(r.supplier_name || '—')}</td>
          <td style="padding:11px 14px; color:#64748b;"><span class="badge" style="background:#eff6ff; color:#1d4ed8; padding:2px 8px; border-radius:6px; font-size:0.75rem; border:1px solid #bfdbfe;">${escapeHtml(r.voucher_type || 'Payment')}</span></td>
          <td style="padding:11px 14px; color:#475569; font-size:0.8rem;">${escapeHtml(r.ref_no || '—')}</td>
          <td style="padding:11px 14px; text-align:right; font-weight:800; color:#0f172a;">₹ ${Number(r.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
          <td style="padding:11px 14px; text-align:center; color:#64748b; font-size:0.8rem;">${escapeHtml(r.payment_mode || 'Bank/Cash')}</td>
        </tr>
      `).join('');
    }
  } catch (e) {
    console.error('Error loading paid data:', e);
    if (tbody) tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:36px; color:#ef4444;">Error loading Amount Paid</td></tr>`;
  }
}

// ═════════════════════════════════════════════════════════════════════════════
// 5. AMOUNT RECEIVED DATA LOADER
// ═════════════════════════════════════════════════════════════════════════════

async function loadReceivedData() {
  const tbody = document.getElementById('received-data-tbody');
  const statAmount = document.getElementById('stat-received-amount');
  const statCount = document.getElementById('stat-received-count');
  const statClients = document.getElementById('stat-received-clients');

  if (tbody) tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:36px; color:#64748b;">Loading Amount Received Data...</td></tr>`;

  try {
    const month = getActiveMonth();
    const year = getActiveYear();

    const res = await apiFetch(`/accounts/received-data?month=${encodeURIComponent(month)}&year=${encodeURIComponent(year)}&branch=${encodeURIComponent(currentBranch)}`);
    if (!res || !res.ok) {
      if (tbody) tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:36px; color:#ef4444;">Failed to load Amount Received data</td></tr>`;
      return;
    }

    const payload = await res.json();
    const list = payload.data || [];

    if (statAmount) statAmount.textContent = `₹ ${Number(payload.total_received || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
    if (statCount) statCount.textContent = String(payload.total_transactions || 0);
    if (statClients) statClients.textContent = String(payload.total_clients || 0);

    if (list.length === 0) {
      if (tbody) tbody.innerHTML = `
        <tr>
          <td colspan="8" style="text-align:center; padding:48px 24px; color:#64748b;">
            <div style="font-size:2.4rem; margin-bottom:8px;">💰</div>
            <div style="font-weight:700; color:#0f172a; font-size:1rem;">No Receipt Entries for ${month === 'all' ? 'Any Month' : month} ${year === 'all' ? '' : year}</div>
            <p style="margin:4px 0 0; font-size:0.85rem;">Upload an Amount Received Tally sheet using the "Upload Tally Sheet" button.</p>
          </td>
        </tr>
      `;
      return;
    }

    if (tbody) {
      tbody.innerHTML = list.map((r, idx) => `
        <tr style="border-bottom: 1px solid #f1f5f9; transition: background 0.15s;" onmouseover="this.style.background='#f8fafc'" onmouseout="this.style.background='transparent'">
          <td style="padding:11px 14px; font-weight:700; color:#475569;">${idx + 1}</td>
          <td style="padding:11px 14px; white-space:nowrap; color:#334155;">${escapeHtml(r.date ? r.date.split(' ')[0] : '—')}</td>
          <td style="padding:11px 14px; font-weight:700; color:#2563eb;">${escapeHtml(r.voucher_no || '—')}</td>
          <td style="padding:11px 14px; font-weight:700; color:#0f172a;">${escapeHtml(r.customer_name || '—')}</td>
          <td style="padding:11px 14px; color:#64748b;"><span class="badge" style="background:#eff6ff; color:#1d4ed8; padding:2px 8px; border-radius:6px; font-size:0.75rem; border:1px solid #bfdbfe;">${escapeHtml(r.voucher_type || 'Receipt')}</span></td>
          <td style="padding:11px 14px; color:#475569; font-size:0.8rem;">${escapeHtml(r.ref_no || '—')}</td>
          <td style="padding:11px 14px; text-align:right; font-weight:800; color:#0f172a;">₹ ${Number(r.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
          <td style="padding:11px 14px; text-align:center; color:#64748b; font-size:0.8rem;">${escapeHtml(r.payment_mode || 'Bank/Cash')}</td>
        </tr>
      `).join('');
    }
  } catch (e) {
    console.error('Error loading received data:', e);
    if (tbody) tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:36px; color:#ef4444;">Error loading Amount Received</td></tr>`;
  }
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

    const res = await apiFetch(`/accounts/balance-data?type=${encodeURIComponent(balanceActiveType)}&month=${encodeURIComponent(month)}&year=${encodeURIComponent(year)}&branch=${encodeURIComponent(currentBranch)}`);
    if (!res || !res.ok) {
      if (tbody) tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:36px; color:#ef4444;">Failed to calculate balance statements</td></tr>`;
      return;
    }

    const payload = await res.json();
    const list = payload.data || [];

    if (statInvoiced) statInvoiced.textContent = `₹ ${Number(payload.total_invoiced || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
    if (statSettled) statSettled.textContent = `₹ ${Number(payload.total_settled || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
    if (statRemaining) statRemaining.textContent = `₹ ${Number(payload.total_balance || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
    if (statCount) statCount.textContent = String(payload.count || 0);

    if (list.length === 0) {
      if (tbody) tbody.innerHTML = `
        <tr>
          <td colspan="6" style="text-align:center; padding:48px 24px; color:#64748b;">
            <div style="font-size:2.4rem; margin-bottom:8px;">⚖️</div>
            <div style="font-weight:700; color:#0f172a; font-size:1rem;">No balance entries for ${month === 'all' ? 'Any Month' : month} ${year === 'all' ? '' : year}</div>
            <p style="margin:4px 0 0; font-size:0.85rem;">Upload the corresponding Payable &amp; Paid (or Receivable &amp; Received) Tally sheets to compute balances.</p>
          </td>
        </tr>
      `;
      return;
    }

    if (tbody) {
      tbody.innerHTML = list.map((r, idx) => {
        const isSettled = r.balance <= 0;
        const isPartial = !isSettled && r.total_settled > 0;
        const statusColor = isSettled ? '#15803d' : (isPartial ? '#d97706' : '#dc2626');
        const statusBg = isSettled ? '#f0fdf4' : (isPartial ? '#fffbeb' : '#fef2f2');
        const statusBorder = isSettled ? '#bbf7d0' : (isPartial ? '#fde68a' : '#fecaca');

        return `
          <tr style="border-bottom: 1px solid #f1f5f9; transition: background 0.15s;" onmouseover="this.style.background='#f8fafc'" onmouseout="this.style.background='transparent'">
            <td style="padding:12px 14px; font-weight:700; color:#475569;">${idx + 1}</td>
            <td style="padding:12px 14px; font-weight:700; color:#0f172a;">${escapeHtml(r.party_name)}</td>
            <td style="padding:12px 14px; text-align:right; font-weight:600; color:#334155;">₹ ${Number(r.total_invoiced || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
            <td style="padding:12px 14px; text-align:right; font-weight:600; color:#16a34a;">₹ ${Number(r.total_settled || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
            <td style="padding:12px 14px; text-align:right; font-weight:800; color:${r.balance > 0 ? '#dc2626' : '#15803d'};">₹ ${Number(r.balance || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
            <td style="padding:12px 14px; text-align:center;">
              <span style="font-size:0.75rem; font-weight:800; padding:3px 10px; border-radius:12px; background:${statusBg}; color:${statusColor}; border:1px solid ${statusBorder};">
                ${escapeHtml(r.status)}
              </span>
            </td>
          </tr>
        `;
      }).join('');
    }
  } catch (e) {
    console.error('Error loading balance data:', e);
    if (tbody) tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:36px; color:#ef4444;">Error calculating Balance</td></tr>`;
  }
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
      tbody.innerHTML = sheets.map((s, idx) => `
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
              <div style="display:inline-flex; align-items:center; gap:8px;">
                <button type="button" class="btn btn-outline btn-sm btn-open-sheet-viewer" data-id="${s.id}"
                  style="font-size:0.78rem; font-weight:700; padding:4px 10px; border-radius:6px; border-color:#2563eb; color:#1d4ed8; background:#eff6ff; cursor:pointer;">
                  👁️ View Sheet
                </button>
                <a href="/api/accounts/uploaded-tally-sheets/${s.id}/download" class="btn btn-outline btn-sm"
                  style="font-size:0.78rem; font-weight:700; padding:4px 10px; border-radius:6px; border-color:#16a34a; color:#15803d; background:#f0fdf4; text-decoration:none; display:inline-flex; align-items:center; gap:4px;">
                  ⬇️ Download
                </a>
              </div>
            </div>
          </td>
        </tr>
      `).join('');

      tbody.querySelectorAll('.btn-open-sheet-viewer').forEach(btn => {
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-id');
          viewTallySheetRaw(id);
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
