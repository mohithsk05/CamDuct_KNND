/**
 * accounts.js — Accounts Department Logic, Tab Management & Planning Requests
 */

let currentUser = null;
let currentBranch = 'maalur';
let activeMainTab = 'ledger';
let activeSubTab = 'ap';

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

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];
const CURRENT_REALTIME_MONTH = MONTH_NAMES[new Date().getMonth()];
const CURRENT_REALTIME_YEAR = String(new Date().getFullYear());

// Month & Year filters
const tabMonthFilters = {
  ledger_ap: CURRENT_REALTIME_MONTH,
  ledger_ar: CURRENT_REALTIME_MONTH
};
const tabYearFilters = {
  ledger_ap: CURRENT_REALTIME_YEAR,
  ledger_ar: CURRENT_REALTIME_YEAR
};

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
  setupPlanningRequests();
  checkPlanningRequests();

  // Restore active tab and subtab from URL or storage
  const initialTab = urlParams.get('tab') || sessionStorage.getItem('accounts_active_tab') || localStorage.getItem('accounts_active_tab');
  const initialSubTab = urlParams.get('subtab') || sessionStorage.getItem('accounts_active_subtab') || localStorage.getItem('accounts_active_subtab');

  if (initialTab) {
    switchMainTab(initialTab);
    if (initialSubTab && initialTab === 'ledger') {
      switchSubTab(initialSubTab);
    }
  } else {
    syncAccountsURLState();
  }
});

function setupUI() {
  // User chip & branch pill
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
    const key = `${activeMainTab}_${activeSubTab}`;
    monthFilterSelect.value = tabMonthFilters[key] || CURRENT_REALTIME_MONTH;
    monthFilterSelect.addEventListener('change', (e) => {
      const selectedMonth = e.target.value;
      const k = `${activeMainTab}_${activeSubTab}`;
      tabMonthFilters[k] = selectedMonth;
      showToast(`Filtered by ${selectedMonth === 'all' ? 'All Months' : selectedMonth}`, 'info');
    });
  }

  // Year filter select
  const yearFilterSelect = document.getElementById('year-filter-select');
  if (yearFilterSelect) {
    const key = `${activeMainTab}_${activeSubTab}`;
    yearFilterSelect.value = tabYearFilters[key] || CURRENT_REALTIME_YEAR;
    yearFilterSelect.addEventListener('change', (e) => {
      const selectedYear = e.target.value;
      const k = `${activeMainTab}_${activeSubTab}`;
      tabYearFilters[k] = selectedYear;
      showToast(`Filtered by year ${selectedYear === 'all' ? 'All Years' : selectedYear}`, 'info');
    });
  }
}

function setupTabHandlers() {
  // Main tabs
  const mainTabBtns = document.querySelectorAll('.accounts-tab-btn');
  mainTabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.tab;
      switchMainTab(tab);
    });
  });

  // Ledger Subtabs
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

  // Show/hide subtabs bar
  const ledgerSubtabsBar = document.getElementById('ledger-subtabs-bar');
  if (ledgerSubtabsBar) {
    ledgerSubtabsBar.classList.toggle('hidden', tab !== 'ledger');
  }

  // Sync Month & Year Filters
  const key = `${activeMainTab}_${activeSubTab}`;
  const monthFilterSelect = document.getElementById('month-filter-select');
  if (monthFilterSelect) {
    monthFilterSelect.value = tabMonthFilters[key] || CURRENT_REALTIME_MONTH;
  }
  const yearFilterSelect = document.getElementById('year-filter-select');
  if (yearFilterSelect) {
    yearFilterSelect.value = tabYearFilters[key] || CURRENT_REALTIME_YEAR;
  }

  syncAccountsURLState();
}

function switchSubTab(subtab) {
  activeSubTab = subtab;

  // Toggle button active classes
  document.querySelectorAll('.accounts-subtab-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.subtab === subtab);
  });

  // Toggle subpanels
  const subpanelAp = document.getElementById('subpanel-ap');
  const subpanelAr = document.getElementById('subpanel-ar');

  if (subpanelAp) subpanelAp.classList.toggle('hidden', subtab !== 'ap');
  if (subpanelAr) subpanelAr.classList.toggle('hidden', subtab !== 'ar');

  // Sync Month & Year Filters
  const key = `${activeMainTab}_${activeSubTab}`;
  const monthFilterSelect = document.getElementById('month-filter-select');
  if (monthFilterSelect) {
    monthFilterSelect.value = tabMonthFilters[key] || CURRENT_REALTIME_MONTH;
  }
  const yearFilterSelect = document.getElementById('year-filter-select');
  if (yearFilterSelect) {
    yearFilterSelect.value = tabYearFilters[key] || CURRENT_REALTIME_YEAR;
  }

  syncAccountsURLState();
}

// ─── Planning Requests Handling ─────────────────────────────────────────────

function setupPlanningRequests() {
  const reqBtn = document.getElementById('planning-requests-btn');
  const modal = document.getElementById('planning-requests-modal');
  const closeBtn = document.getElementById('close-planning-requests-modal');
  const footerCloseBtn = document.getElementById('planning-requests-close-btn');

  // STRICT ACCESS: Only present in the Accounts department login!
  const isAccountsUser = (currentUser && currentUser.role === 'accounts');
  if (!isAccountsUser) {
    if (reqBtn) reqBtn.style.display = 'none';
    if (modal) modal.remove();
    return;
  }

  if (reqBtn) {
    reqBtn.style.display = 'inline-flex';
    if (modal) {
      reqBtn.addEventListener('click', () => {
        openPlanningRequestsModal();
      });
    }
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
  if (!currentUser || currentUser.role !== 'accounts') return;
  try {
    const res = await apiFetch(`/planning/location-edit-requests?branch=${currentBranch}`);
    if (res && res.ok) {
      const requests = await res.json();
      updatePlanningBadge(requests.length);
    }
  } catch (err) {
    console.error('Error checking planning requests:', err);
  }
}

function updatePlanningBadge(count) {
  const badge = document.getElementById('planning-req-badge');
  if (badge) {
    if (count > 0) {
      badge.textContent = count;
      badge.style.display = 'inline-block';
    } else {
      badge.style.display = 'none';
    }
  }
}

async function openPlanningRequestsModal() {
  const modal = document.getElementById('planning-requests-modal');
  if (modal) modal.classList.remove('hidden');
  await loadPlanningRequests();
}

async function loadPlanningRequests() {
  const tbody = document.getElementById('planning-requests-tbody');
  const emptyState = document.getElementById('planning-requests-empty');
  const tableWrapper = document.getElementById('planning-requests-table-wrapper');
  const countLabel = document.getElementById('planning-requests-count-label');

  if (tbody) {
    tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:24px; color:#64748b;">Loading planning requests...</td></tr>`;
  }

  try {
    const res = await apiFetch(`/planning/location-edit-requests?branch=${currentBranch}`);
    if (!res || !res.ok) {
      if (tbody) tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:24px; color:#ef4444;">Failed to load planning requests</td></tr>`;
      return;
    }

    const requests = await res.json();
    updatePlanningBadge(requests.length);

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
        <tr style="border-bottom: 1px solid #e2e8f0; transition: background 0.15s;" onmouseover="this.style.background='#f8fafc'" onmouseout="this.style.background='transparent'">
          <td style="padding: 12px 14px; font-weight: 700; color: #475569;">${idx + 1}</td>
          <td style="padding: 12px 14px; font-family: monospace; font-weight: 700; color: var(--accent, #2563eb);">#${escapeHtml(req.job_no)}</td>
          <td style="padding: 12px 14px; font-weight: 600;">🏢 ${escapeHtml(req.customer_name)}</td>
          <td style="padding: 12px 14px; color: #64748b;">📅 ${new Date(req.created_at).toLocaleDateString('en-IN')}</td>
          <td style="padding: 12px 14px;"><span class="badge" style="background:#e0e7ff; color:#4338ca; font-weight:700; text-transform:uppercase; font-size:0.75rem; padding:3px 8px; border-radius:4px;">${escapeHtml((req.branch || '').toUpperCase())}</span></td>
          <td style="padding: 12px 14px; color: #334155;">📁 ${escapeHtml(req.project_name || '—')}<br><small style="color:#64748b;">📍 ${escapeHtml(req.place || '—')}</small></td>
          <td style="padding: 12px 14px; font-weight: 600; color: #0f172a;">📍 ${escapeHtml(req.location || 'Location')}</td>
          <td style="padding: 12px 14px; text-align: center;">
            <button class="btn btn-outline btn-sm unlock-loc-btn" data-id="${req.id}" data-job="${req.job_no}" data-loc="${escapeHtml(req.location || 'Location')}"
              style="color:#047857; border-color:#6ee7b7; background:#ecfdf5; font-weight:700; padding:5px 12px; border-radius:6px; cursor:pointer;">
              🔓 Unlock
            </button>
          </td>
        </tr>
      `).join('');

      // Wire unlock button click handlers
      tbody.querySelectorAll('.unlock-loc-btn').forEach(btn => {
        btn.addEventListener('click', async (e) => {
          const id = btn.getAttribute('data-id');
          const job = btn.getAttribute('data-job');
          const loc = btn.getAttribute('data-loc');
          if (!confirm(`Unlock location "${loc}" for Job #${job} (grants 48h editing)?`)) return;

          btn.disabled = true;
          btn.textContent = 'Unlocking...';

          try {
            const res = await apiFetch(`/planning/projects/${id}/unlock-location`, { method: 'POST' });
            if (res && res.ok) {
              showToast(`🔓 Location "${loc}" unlocked for 48 hours`, 'success');
              await loadPlanningRequests();
            } else {
              showToast('Failed to unlock location', 'error');
              btn.disabled = false;
              btn.textContent = '🔓 Unlock';
            }
          } catch (err) {
            console.error('Unlock error:', err);
            showToast('Error unlocking location', 'error');
            btn.disabled = false;
            btn.textContent = '🔓 Unlock';
          }
        });
      });
    }
  } catch (err) {
    console.error('Error loading planning requests:', err);
    if (tbody) tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:24px; color:#ef4444;">Error loading planning requests</td></tr>`;
  }
}
