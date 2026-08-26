/**
 * accounts.js — Accounts Department Logic & Tab Management
 */

let currentUser = null;
let currentBranch = 'maalur';
let activeMainTab = 'ledger';
let activeSubTab = 'ap';

// Month filters
const tabMonthFilters = {
  ledger_ap: 'all',
  ledger_ar: 'all'
};

document.addEventListener('DOMContentLoaded', async () => {
  currentUser = await refreshUser();
  if (!currentUser) {
    window.location.href = '/';
    return;
  }

  // Branch setup
  const urlParams = new URLSearchParams(window.location.search);
  const branchParam = urlParams.get('branch');
  if (branchParam) {
    currentBranch = branchParam.toLowerCase();
  } else if (currentUser.branch) {
    currentBranch = currentUser.branch.toLowerCase();
  }

  setupUI();
  setupTabHandlers();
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
    monthFilterSelect.addEventListener('change', (e) => {
      const selectedMonth = e.target.value;
      const key = `${activeMainTab}_${activeSubTab}`;
      tabMonthFilters[key] = selectedMonth;
      console.log(`Month filter changed to: ${selectedMonth} for ${key}`);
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

  // Sync Month Filter
  const monthFilterSelect = document.getElementById('month-filter-select');
  if (monthFilterSelect) {
    const key = `${activeMainTab}_${activeSubTab}`;
    monthFilterSelect.value = tabMonthFilters[key] || 'all';
  }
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

  // Sync Month Filter
  const monthFilterSelect = document.getElementById('month-filter-select');
  if (monthFilterSelect) {
    const key = `${activeMainTab}_${activeSubTab}`;
    monthFilterSelect.value = tabMonthFilters[key] || 'all';
  }
}
