/**
 * dashboard.js — Dashboard logic: tile routing, power grants, users panel, overview
 */

const DEPT_LABELS = {
  planning: { label: 'Planning', icon: '📋', desc: 'Projects & drawings' },
  purchase: { label: 'Purchase', icon: '🛒', desc: 'PO & raw materials' },
  consumption: { label: 'Consumption', icon: '🔧', desc: 'Material & tools usage' },
  accounts: { label: 'Accounts', icon: '💼', desc: 'Billing & invoices' },
  dispatch: { label: 'Dispatch', icon: '🚚', desc: 'Shipment & delivery' },
  balance: { label: 'Balance', icon: '⚖️', desc: 'Financial overview' },
  scrap: { label: 'Scrap', icon: '♻️', desc: 'Scrap management' },
  operation_admin: { label: 'Operation and Administration', icon: '🏢', desc: 'Operational overheads & admin' },
  maintenance: { label: 'Maintainance', icon: '🛠️', desc: 'Equipment & facilities' },
  maintainance: { label: 'Maintainance', icon: '🛠️', desc: 'Equipment & facilities' },
  maintenance: { label: 'Maintainance', icon: '🛠️', desc: 'Equipment & facilities' },
  security: { label: 'Security', icon: '🛡️', desc: 'Gate & security logs' },
  turnover: { label: 'Turnover Data', icon: '💹', desc: 'Revenue, billing & collections analytics' },
  mis: { label: 'MIS', icon: '📊', desc: 'Management Information System (15-sheet P&L & Stock)' },
  ehs: { label: 'EH&S', icon: '🦺', desc: 'Environment, Health & Safety' },
  users: { label: 'Users', icon: '👥', desc: 'User management' },
  overview: { label: 'Overview', icon: '📊', desc: 'Reports & summary' },
  archive: { label: 'FY Archive & Backup', icon: '📦', desc: 'Annual ZIP export & cleanup' },
};

// Departments that can be power-granted
const GRANTABLE_DEPTS = ['planning', 'purchase', 'consumption', 'accounts', 'dispatch', 'balance', 'scrap', 'operation_admin', 'maintenance', 'maintainance', 'security', 'ehs'];

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];
const CURRENT_REALTIME_MONTH = MONTH_NAMES[new Date().getMonth()];
const CURRENT_REALTIME_YEAR = String(new Date().getFullYear());

let currentBranch = null;
let activePanelDept = null;
let currentRole = null;
let powerModalTargetDept = null;
let existingGrants = [];
let overviewActiveMonth = CURRENT_REALTIME_MONTH;
let overviewActiveYear = CURRENT_REALTIME_YEAR;
let activeOverviewDept = 'planning';
let reloadActiveOverviewTab = null;
let adminActivateBranch = null;
let adminDeactivateBranch = null;

async function initDashboard(role) {
  currentRole = role;

  // STEP 1: Check token + cached user exist (fast check, no server call)
  const token = getToken();
  const cachedUser = getUser();
  if (!token || !cachedUser) {
    window.location.href = '/portal.html';
    return;
  }

  // STEP 2: ALWAYS refresh from server first to get accurate role/hasAdminPower
  // This ensures routing decisions are never made on stale sessionStorage data.
  let user = await refreshUser();
  if (!user) {
    sessionStorage.removeItem('auth_token');
    sessionStorage.removeItem('auth_user');
    window.location.href = '/portal.html';
    return;
  }

  // STEP 3: Route on FRESH server data
  if (role === 'admin') {
    // admin-dashboard.html: requires role === 'admin'
    // Both true admins AND elevated managers (server sets role='admin') pass here.
    if (user.role !== 'admin') {
      if (user.role === 'manager') {
        window.location.href = '/manager-dashboard.html';
      } else {
        window.location.href = '/portal.html';
      }
      return;
    }
  } else if (role === 'manager') {
    // manager-dashboard.html: if manager now has admin power, redirect to admin dashboard
    if (user.hasAdminPower) {
      window.location.href = '/admin-dashboard.html';
      return;
    }
    if (user.role !== 'manager') {
      window.location.href = '/portal.html';
      return;
    }
  } else {
    // dept-dashboard.html
    const deptRoles = ['planning', 'purchase', 'consumption', 'accounts', 'dispatch', 'scrap', 'maintainance', 'maintenance', 'operation_admin', 'security', 'ehs'];
    if (!deptRoles.includes(user.role)) {
      window.location.href = '/portal.html';
      return;
    }
  }

  // STEP 4: Initialize UI
  setupLogout();
  populateTopbar(user);
  setupNotifications();

  const refreshBtn = document.getElementById('refresh-btn');
  if (refreshBtn) {
    refreshBtn.addEventListener('click', async () => {
      const icon = refreshBtn.querySelector('.refresh-icon');
      if (icon) {
        icon.style.transform = 'rotate(360deg)';
        setTimeout(() => { icon.style.transform = 'rotate(0deg)'; }, 600);
      }
      showToast('Refreshed successfully', 'success');

      const panel = document.getElementById('content-panel');
      const contentEl = document.getElementById('panel-content');
      if (panel && !panel.classList.contains('hidden') && contentEl && activePanelDept) {
        if (activePanelDept === 'overview') await renderOverviewPanel(contentEl, role, user);
        else if (activePanelDept === 'users') await renderUsersPanel(contentEl, role, user);
        else if (activePanelDept === 'ehs') await renderEhsPanel(contentEl, role, user);
        else if (activePanelDept === 'dispatch') await renderDispatchPanel(contentEl, role, user);
        else if (activePanelDept === 'balance') await renderBalancePanel(contentEl, role, user);
        else if (activePanelDept === 'security') await renderSecurityPanel(contentEl, role, user);
        else if (activePanelDept === 'archive') await renderArchivePanel(contentEl, role, user);
        else openDeptPanel(activePanelDept, role, user, { pushHistory: false });
      } else {
        if (role === 'admin') await setupAdminTiles(user);
        else if (role === 'manager') await setupManagerTiles(user);
        else setupDeptTiles(user);
      }
    });
  }

  if (role === 'admin') {
    const selector = document.getElementById('branch-selector');
    const mainDash = document.getElementById('main-dashboard');
    const switchBtn = document.getElementById('switch-branch-btn');
    const backBtn = document.getElementById('back-btn');

    // Check if branch stored in query param or sessionStorage
    const urlBranch = new URLSearchParams(window.location.search).get('branch');
    const storedBranch = sessionStorage.getItem('active_branch');
    const initialBranch = urlBranch || storedBranch;

    // Helper to activate branch dashboard
    const activateBranchDashboard = (branchName, options = {}) => {
      currentBranch = branchName.toLowerCase();
      sessionStorage.setItem('active_branch', currentBranch);
      try {
        const url = new URL(window.location.href);
        url.searchParams.set('branch', currentBranch);
        if (options.pushHistory === true && url.toString() !== window.location.href) {
          history.pushState({ branch: currentBranch }, '', url.toString());
        } else {
          history.replaceState({ branch: currentBranch }, '', url.toString());
        }
      } catch (e) { }

      if (selector) selector.classList.add('hidden');
      if (mainDash) mainDash.classList.remove('hidden');

      const pill = document.getElementById('branch-pill-text');
      if (pill) pill.textContent = capitalize(currentBranch);

      if (backBtn) backBtn.classList.remove('hidden');

      setupAdminTiles(user);
      window.currentBranch = currentBranch;
      if (typeof loadNotifications === 'function') loadNotifications();
    };

    const deactivateBranchDashboard = (options = {}) => {
      sessionStorage.removeItem('active_branch');
      currentBranch = null;
      try {
        if (options.pushHistory === true && window.location.search) {
          history.pushState({ branch: null }, '', window.location.pathname);
        } else {
          history.replaceState({ branch: null }, '', window.location.pathname);
        }
      } catch (e) { }
      if (mainDash) mainDash.classList.add('hidden');
      const panel = document.getElementById('content-panel');
      if (panel) panel.classList.add('hidden');
      if (selector) selector.classList.remove('hidden');
      if (backBtn) backBtn.classList.add('hidden');
      window.currentBranch = null;
      if (typeof loadNotifications === 'function') loadNotifications();
    };

    adminActivateBranch = activateBranchDashboard;
    adminDeactivateBranch = deactivateBranchDashboard;

    // Elevated Manager (hasAdminPower) - branch-locked admin view
    if (user.hasAdminPower && user.branch) {
      currentBranch = user.branch.toLowerCase();
      sessionStorage.setItem('active_branch', currentBranch);

      const topbarSub = document.querySelector('.topbar-subtitle');
      if (topbarSub) topbarSub.textContent = 'Admin Power - ' + capitalize(user.branch);

      if (selector) selector.classList.add('hidden');
      if (mainDash) mainDash.classList.remove('hidden');

      const pill = document.getElementById('branch-pill-text');
      if (pill) pill.textContent = capitalize(user.branch) + ' (Authority)';

      const dashTitle = mainDash ? mainDash.querySelector('h2') : null;
      if (dashTitle) dashTitle.textContent = 'Branch Admin Dashboard';
      const dashDesc = mainDash ? mainDash.querySelector('p') : null;
      if (dashDesc) dashDesc.textContent = 'Admin authority active - ' + capitalize(user.branch) + ' branch only';

      if (switchBtn) switchBtn.style.display = 'none';

      const revertBtn = document.getElementById('revert-power-btn');
      if (revertBtn) revertBtn.classList.remove('hidden');

      setupAdminTiles(user);

    } else if (initialBranch) {
      // True Admin — auto-restore active branch if previously selected
      activateBranchDashboard(initialBranch, { pushHistory: false });
    } else {
      // True Admin — normal branch selector flow
      if (selector) selector.classList.remove('hidden');
      if (mainDash) mainDash.classList.add('hidden');
      if (backBtn) backBtn.classList.add('hidden');
    }

    // Branch card click listeners
    document.querySelectorAll('.branch-card').forEach(function (card) {
      card.addEventListener('click', function () {
        activateBranchDashboard(card.dataset.branch, { pushHistory: true });
      });
    });

    if (switchBtn) {
      switchBtn.addEventListener('click', function () {
        deactivateBranchDashboard({ pushHistory: true });
      });
    }

    // Topbar Back button for Admin
    if (backBtn) {
      backBtn.addEventListener('click', function () {
        const panel = document.getElementById('content-panel');
        if (panel && !panel.classList.contains('hidden')) {
          if (handlePanelBackNavigation()) return;
          closeDeptPanel({ pushHistory: true });
        } else {
          // In grid view: return to branch selector
          deactivateBranchDashboard({ pushHistory: true });
        }
      });
    }

  } else if (role === 'manager') {
    currentBranch = user.branch.toLowerCase();
    sessionStorage.setItem('active_branch', currentBranch);
    var pill = document.getElementById('branch-pill-text');
    if (pill) pill.textContent = capitalize(user.branch);
    var sub = document.getElementById('mgr-branch-sub');
    if (sub) sub.textContent = 'Manager - ' + capitalize(user.branch);
    setupManagerTiles(user);

    const backBtn = document.getElementById('back-btn');
    if (backBtn) {
      backBtn.addEventListener('click', function () {
        const panel = document.getElementById('content-panel');
        if (panel && !panel.classList.contains('hidden')) {
          if (handlePanelBackNavigation()) return;
          closeDeptPanel({ pushHistory: true });
        }
      });
    }

  } else {
    currentBranch = user.branch.toLowerCase();
    sessionStorage.setItem('active_branch', currentBranch);
    var pill2 = document.getElementById('branch-pill-text');
    if (pill2) pill2.textContent = capitalize(user.branch);
    var deptInfo = DEPT_LABELS[user.role];
    var deptLabel = (deptInfo && deptInfo.label) ? deptInfo.label : capitalize(user.role);
    var sub2 = document.getElementById('dept-sub');
    if (sub2) sub2.textContent = deptLabel + ' - ' + capitalize(user.branch);
    var titleEl = document.getElementById('dept-title');
    if (titleEl) titleEl.textContent = deptLabel + ' Department';
    setupDeptTiles(user);

    const backBtn = document.getElementById('back-btn');
    if (backBtn) {
      backBtn.addEventListener('click', function () {
        const panel = document.getElementById('content-panel');
        if (panel && !panel.classList.contains('hidden')) {
          if (handlePanelBackNavigation()) return;
          closeDeptPanel({ pushHistory: true });
        }
      });
    }
  }

  // Restore dept panel if present in URL on load
  const initialDept = new URLSearchParams(window.location.search).get('dept');
  if (initialDept && ['overview', 'users', 'dispatch', 'balance', 'scrap', 'operation_admin', 'maintainance', 'maintenance', 'security', 'archive', 'ehs'].includes(initialDept)) {
    openDeptPanel(initialDept, role, user, { pushHistory: false });
  }

  // Handle browser Back & Forward navigation
  window.addEventListener('popstate', () => {
    const params = new URLSearchParams(window.location.search);
    const branchParam = params.get('branch');
    const deptParam = params.get('dept');

    if (role === 'admin') {
      if (branchParam) {
        if (branchParam.toLowerCase() !== (currentBranch || '').toLowerCase()) {
          adminActivateBranch && adminActivateBranch(branchParam, { pushHistory: false });
        }
      } else {
        adminDeactivateBranch && adminDeactivateBranch({ pushHistory: false });
        return;
      }
    }

    if (deptParam && ['overview', 'users', 'dispatch', 'balance', 'scrap', 'operation_admin', 'maintainance', 'maintenance', 'security', 'archive', 'ehs'].includes(deptParam)) {
      if (deptParam !== activePanelDept) {
        openDeptPanel(deptParam, role, user, { pushHistory: false });
      }
    } else {
      if (activePanelDept) {
        closeDeptPanel({ pushHistory: false });
      }
    }
  });

}

// ─── Admin Tiles Setup ──────────────────────────────────────────────────────
async function setupAdminTiles(user) {
  // Load existing power grants
  try {
    const res = await apiFetch('/users/power-grants');
    if (res && res.ok) existingGrants = await res.json();
  } catch (e) { }

  document.querySelectorAll('.dept-tile').forEach(tile => {
    const dept = tile.dataset.dept;

    tile.addEventListener('click', (e) => {
      // Don't trigger tile click when power button clicked
      if (e.target.closest('.tile-power-btn')) return;
      openDeptPanel(dept, 'admin', user, { pushHistory: true });
    });
  });

  // Power buttons
  document.querySelectorAll('.tile-power-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const dept = btn.dataset.dept;
      openPowerModal(dept, user);
    });
  });

  setupPowerModal(user);
}

// ─── Manager Tiles Setup ────────────────────────────────────────────────────
async function setupManagerTiles(user) {
  document.querySelectorAll('.dept-tile').forEach(tile => {
    const dept = tile.dataset.dept;
    tile.classList.remove('locked');
    const lockIcon = tile.querySelector('.tile-lock-icon');
    if (lockIcon) lockIcon.remove();

    tile.addEventListener('click', () => {
      openDeptPanel(dept, 'manager', user, { pushHistory: true });
    });
  });
}

// ─── Department Tiles Setup ─────────────────────────────────────────────────
function setupDeptTiles(user) {
  const ownRole = user.role;
  const granted = user.powerGrants || [];
  const accessible = [ownRole, ...granted];

  document.querySelectorAll('.dept-tile').forEach(tile => {
    const dept = tile.dataset.dept;
    let isAccessible = accessible.includes(dept) || dept === 'overview';

    // Purchase department has default access to Balance and Scrap
    // Consumption department has default access to Balance
    if (ownRole === 'purchase' && (dept === 'balance' || dept === 'scrap')) {
      isAccessible = true;
    }
    if (ownRole === 'consumption' && dept === 'balance') {
      isAccessible = true;
    }
    if ((ownRole === 'maintainance' || ownRole === 'maintenance') && (dept === 'maintenance' || dept === 'maintainance')) {
      isAccessible = true;
    }
    if (ownRole === 'operation_admin' && dept === 'operation_admin') {
      isAccessible = true;
    }
    if (ownRole === 'ehs' && dept === 'ehs') {
      isAccessible = true;
    }

    if (isAccessible) {
      tile.classList.remove('locked');
      tile.addEventListener('click', () => openDeptPanel(dept, 'department', user, { pushHistory: true }));
    } else {
      tile.classList.add('locked');
    }
  });
}

function handlePanelBackNavigation() {
  const modalRoot = document.getElementById('ehs-modal-root');
  if (modalRoot && modalRoot.innerHTML.trim() !== '') {
    modalRoot.innerHTML = '';
    return true;
  }
  if (typeof window._handlePanelBackBtn === 'function' && window._handlePanelBackBtn()) {
    return true;
  }
  return false;
}

function closeDeptPanel(options = {}) {
  activePanelDept = null;
  window.activePanelDept = null;
  if (typeof window._resetPanelNavHistory === 'function') {
    window._resetPanelNavHistory();
  }
  window._handlePanelBackBtn = null;
  const modalRoot = document.getElementById('ehs-modal-root');
  if (modalRoot) modalRoot.innerHTML = '';
  if (typeof loadNotifications === 'function') loadNotifications();
  const mainDash = document.getElementById('main-dashboard');
  const panel = document.getElementById('content-panel');
  if (panel) panel.classList.add('hidden');
  if (mainDash) mainDash.classList.remove('hidden');

  const backBtn = document.getElementById('back-btn');
  const user = getUser();
  if (backBtn && (!user || user.role !== 'admin')) {
    backBtn.classList.add('hidden');
  }

  try {
    const url = new URL(window.location.href);
    url.searchParams.delete('dept');
    if (currentBranch) url.searchParams.set('branch', currentBranch);
    if (options.pushHistory === true && url.toString() !== window.location.href) {
      history.pushState({ branch: currentBranch }, '', url.toString());
    } else {
      history.replaceState({ branch: currentBranch }, '', url.toString());
    }
  } catch (e) {}
}

function openDeptPanel(dept, role, user, options = {}) {
  activePanelDept = dept;
  window.activePanelDept = dept;
  if (typeof loadNotifications === 'function') loadNotifications();
  const mainDash = document.getElementById('main-dashboard');
  const panel = document.getElementById('content-panel');
  const titleEl = document.getElementById('panel-title');
  const contentEl = document.getElementById('panel-content');
  const monthFilterContainer = document.getElementById('panel-month-filter-container');
  const yearFilterContainer = document.getElementById('panel-year-filter-container');

  if (!panel || !contentEl) return;

  const inPageDepts = ['overview', 'users', 'dispatch', 'balance', 'scrap', 'operation_admin', 'maintainance', 'maintenance', 'security', 'archive', 'ehs'];
  if (inPageDepts.includes(dept)) {
    try {
      const url = new URL(window.location.href);
      if (currentBranch) url.searchParams.set('branch', currentBranch);
      url.searchParams.set('dept', dept);
      if (options.pushHistory === true && url.toString() !== window.location.href) {
        history.pushState({ branch: currentBranch, dept: dept }, '', url.toString());
      } else {
        history.replaceState({ branch: currentBranch, dept: dept }, '', url.toString());
      }
    } catch (e) {}
  }

  const info = DEPT_LABELS[dept] || { label: capitalize(dept), icon: '📁' };
  if (titleEl) titleEl.textContent = `${info.icon} ${info.label}`;

  mainDash && mainDash.classList.add('hidden');
  panel.classList.remove('hidden');

  const backBtn = document.getElementById('back-btn');
  if (backBtn) backBtn.classList.remove('hidden');

  if (dept === 'dispatch' || dept === 'overview' || dept === 'ehs') {
    if (monthFilterContainer) monthFilterContainer.style.display = 'flex';
    if (yearFilterContainer) yearFilterContainer.style.display = 'flex';

    const topMonthSelect = document.getElementById('panel-month-filter-select');
    const topYearSelect = document.getElementById('panel-year-filter-select');

    if (dept === 'overview') {
      if (topMonthSelect) {
        topMonthSelect.value = overviewActiveMonth;
        topMonthSelect.onchange = () => {
          overviewActiveMonth = topMonthSelect.value;
          if (activePanelDept === 'overview' && typeof reloadActiveOverviewTab === 'function') {
            reloadActiveOverviewTab();
          }
        };
      }
      if (topYearSelect) {
        topYearSelect.value = overviewActiveYear;
        topYearSelect.onchange = () => {
          overviewActiveYear = topYearSelect.value;
          if (activePanelDept === 'overview' && typeof reloadActiveOverviewTab === 'function') {
            reloadActiveOverviewTab();
          }
        };
      }
    } else if (dept === 'dispatch') {
      if (topMonthSelect) {
        topMonthSelect.value = activeDispatchMonth;
        topMonthSelect.onchange = () => {
          activeDispatchMonth = topMonthSelect.value;
          renderDispatchPanel(contentEl, role, user);
        };
      }
      if (topYearSelect) {
        topYearSelect.value = activeDispatchYear;
        topYearSelect.onchange = () => {
          activeDispatchYear = topYearSelect.value;
          renderDispatchPanel(contentEl, role, user);
        };
      }
    } else if (dept === 'ehs') {
      if (typeof ehsFilterMonth === 'undefined' || !ehsFilterMonth) {
        ehsFilterMonth = CURRENT_REALTIME_MONTH;
      }
      if (typeof ehsFilterYear === 'undefined' || !ehsFilterYear) {
        ehsFilterYear = CURRENT_REALTIME_YEAR;
      }
      if (topMonthSelect) {
        topMonthSelect.value = ehsFilterMonth;
        topMonthSelect.onchange = () => {
          ehsFilterMonth = topMonthSelect.value;
          if (activePanelDept === 'ehs' && typeof window._refreshEhsData === 'function') {
            window._refreshEhsData();
          }
        };
      }
      if (topYearSelect) {
        if (!Array.from(topYearSelect.options).some(o => o.value === ehsFilterYear)) {
          const opt = document.createElement('option');
          opt.value = ehsFilterYear;
          opt.textContent = ehsFilterYear;
          topYearSelect.appendChild(opt);
        }
        topYearSelect.value = ehsFilterYear;
        topYearSelect.onchange = () => {
          ehsFilterYear = topYearSelect.value;
          if (activePanelDept === 'ehs' && typeof window._refreshEhsData === 'function') {
            window._refreshEhsData();
          }
        };
      }
    }
  } else {
    if (monthFilterContainer) monthFilterContainer.style.display = 'none';
    if (yearFilterContainer) yearFilterContainer.style.display = 'none';
  }

  // Route to department-specific content
  switch (dept) {
    case 'planning':
      renderPlanningPanel(contentEl, role, user);
      break;
    case 'purchase':
      renderPurchasePanel(contentEl, role, user);
      break;
    case 'accounts':
      renderAccountsPanel(contentEl, role, user);
      break;
    case 'users':
      renderUsersPanel(contentEl, role, user);
      break;
    case 'overview':
      renderOverviewPanel(contentEl, role, user);
      break;
    case 'balance':
      renderBalancePanel(contentEl, role, user);
      break;
    case 'consumption':
      renderConsumptionRedirect(contentEl, role, user);
      break;
    case 'dispatch':
      renderDispatchPanel(contentEl, role, user);
      break;
    case 'archive':
      renderArchivePanel(contentEl, role, user);
      break;
    case 'operation_admin':
      renderMaintainancePanel(contentEl, role, user);
      break;
    case 'maintenance':
    case 'maintainance':
      renderNewMaintenancePanel(contentEl, role, user);
      break;
    case 'security':
      renderSecurityPanel(contentEl, role, user);
      break;
    case 'ehs':
      renderEhsPanel(contentEl, role, user);
      break;
    case 'scrap':
      if (typeof renderScrapPanel === 'function') {
        renderScrapPanel(contentEl, role, user);
      } else {
        renderComingSoon(contentEl, info);
      }
      break;
    default:
      renderComingSoon(contentEl, info);
  }
}

// ─── Planning Panel (inside dashboard) ─────────────────────────────────────────────
function renderPlanningPanel(container, role, user) {
  // STRICT BRANCH ISOLATION: always use currentBranch (admin-selected branch), never user.branch
  const br = (currentBranch || (user && user.branch) || 'maalur').toLowerCase();
  window.location.href = `/planning.html?branch=${br}`;
}

// ─── Purchase Panel (inside dashboard) ─────────────────────────────────────────────
function renderPurchasePanel(container, role, user) {
  // STRICT BRANCH ISOLATION: always use currentBranch (admin-selected branch), never user.branch
  const br = (currentBranch || (user && user.branch) || 'maalur').toLowerCase();
  window.location.href = `/purchase.html?branch=${br}`;
}

// ─── Accounts Panel (inside dashboard) ─────────────────────────────────────────────
function renderAccountsPanel(container, role, user) {
  // STRICT BRANCH ISOLATION: always use currentBranch (admin-selected branch), never user.branch
  const br = (currentBranch || (user && user.branch) || 'maalur').toLowerCase();
  window.location.href = `/accounts.html?branch=${br}`;
}

// ─── Consumption Panel (inside dashboard) ───────────────────────────────────────────
function renderConsumptionRedirect(container, role, user) {
  // STRICT BRANCH ISOLATION: always use currentBranch (admin-selected branch), never user.branch
  const br = (currentBranch || (user && user.branch) || 'maalur').toLowerCase();
  window.location.href = `/consumption.html?branch=${br}`;
}

// ─── Users Panel ──────────────────────────────────────────────────
async function renderUsersPanel(container, role, user) {
  const isAdmin = role === 'admin';
  const isTrueAdmin = role === 'admin' && !(user && user.hasAdminPower);
  // STRICT BRANCH ISOLATION: admin always sees only the currently-selected branch
  const scopedBranch = currentBranch ? currentBranch.toLowerCase() : null;

  container.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:20px; flex-wrap:wrap; gap:10px;">
      <div>
        <h3 style="margin-bottom:3px;">System Users</h3>
        <p style="font-size:0.8rem;">${isAdmin ? capitalize(scopedBranch || '') + ' Branch Users' : capitalize(user.branch) + ' Branch Users'}</p>
      </div>
      ${isAdmin ? `<button class="btn btn-primary btn-sm" id="add-user-btn">
        <svg width="13" height="13" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4"/></svg>
        Add User
      </button>` : ''}
    </div>
    <div class="users-panel" id="users-panel">
      <div style="text-align:center; padding:24px;"><span class="spinner"></span></div>
    </div>
  `;

  try {
    const res = await apiFetch('/users');
    if (!res || !res.ok) {
      const errData = await res.json().catch(() => ({}));
      if (!isAdmin) {
        document.getElementById('users-panel').innerHTML = `
          <div style="text-align:center; padding:48px 24px;">
            <div style="font-size:3rem; margin-bottom:12px;">🔒</div>
            <h4 style="margin-bottom:6px; color:var(--text-primary);">Access Restricted</h4>
            <p style="font-size:0.82rem; color:var(--text-muted);">${errData.error || 'Users view has not been permitted by Admin for your branch.'}</p>
          </div>
        `;
        return;
      }
      throw new Error(errData.error || 'Failed to load users');
    }
    const data = await res.json();

    const SYSTEM_USER_PASSWORDS = {
      'gate': 'camduct@2024',
      'admin': 'admin@2024',
      'manager_maalur': 'mgr_maalur@24',
      'manager_haryana': 'mgr_haryana@24',
      'plan_maalur': 'plan@24',
      'purchase_maalur': 'purchase@24',
      'consume_maalur': 'consume@24',
      'dispatch_maalur': 'dispatch@24',
      'accounts_maalur': 'accounts@24',
      'maintainance_maalur': 'maintainance@24',
      'security_maalur': 'security@24',
      'ehs_maalur': 'EHS@24',
      'opadmin_maalur': 'opadmin@24',
      'plan_haryana': 'plan@24h',
      'purchase_haryana': 'purchase@24h',
      'consume_haryana': 'consume@24h',
      'dispatch_haryana': 'dispatch@24h',
      'accounts_haryana': 'accounts@24h',
      'maintainance_haryana': 'maintainance@24h',
      'security_haryana': 'security@24h',
      'ehs_haryana': 'EHS@24h',
      'opadmin_haryana': 'opadmin@24h'
    };

    const renderTable = (users, label) => {
      if (!users || users.length === 0) return `<p style="font-size:0.82rem; color:var(--text-muted); padding:8px 0;">No users in this branch.</p>`;
      return `
        <div class="users-branch-section" style="margin-bottom:20px;">
          <h3>${label}</h3>
          <div class="card">
            <table class="users-table">
              <thead>
                <tr>
                  <th>Full Name</th>
                  <th>Username</th>
                  <th>Role</th>
                  <th>Joined</th>
                  <th>Passwords</th>
                  ${isAdmin ? '<th>Actions</th>' : ''}
                </tr>
              </thead>
              <tbody>
                ${users.map(u => {
                  const unameLower = (u.username || '').toLowerCase();
                  const rawPwd = u.plain_password || SYSTEM_USER_PASSWORDS[u.username] || SYSTEM_USER_PASSWORDS[unameLower] || '';
                  return `
                    <tr>
                      <td><strong>${escapeHtml(u.full_name)}</strong></td>
                      <td style="font-family:monospace; font-size:0.8rem; color:var(--text-second);">${escapeHtml(u.username)}</td>
                      <td><span class="role-badge">${capitalize(u.role)}</span></td>
                      <td style="color:var(--text-muted); font-size:0.78rem;">${formatDate(u.created_at)}</td>
                      <td>
                        <div class="user-pwd-container" style="display:inline-flex; align-items:center; gap:8px; background:#f8fafc; border:1px solid #e2e8f0; padding:4px 10px; border-radius:6px; min-width:145px; justify-content:space-between;">
                          <span class="user-pwd-text" data-username="${escapeHtml(u.username)}" data-password="${escapeHtml(rawPwd)}" data-masked="true" style="font-family:monospace; font-size:0.82rem; font-weight:700; color:#64748b; letter-spacing:1.5px; user-select:none;">••••••••</span>
                          <button type="button" class="btn-toggle-pwd" style="background:none; border:none; cursor:pointer; padding:0 2px; color:#64748b; font-size:0.95rem; display:flex; align-items:center; line-height:1;" title="Show Password">
                            <svg width="15" height="15" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/><path stroke-linecap="round" stroke-linejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/></svg>
                          </button>
                        </div>
                      </td>
                      ${isAdmin ? `<td>
                        <div style="display:inline-flex; align-items:center; gap:6px; flex-wrap:nowrap;">
                          ${isTrueAdmin ? `<button type="button" class="btn btn-outline btn-sm btn-reset-pwd" data-user-id="${u.id}" data-username="${escapeHtml(u.username)}" data-fullname="${escapeHtml(u.full_name)}" style="font-size:0.72rem; white-space:nowrap;">🔑 Reset Password</button>` : ''}
                          <button class="btn btn-danger btn-sm" onclick="deleteUser(${u.id})" style="font-size:0.72rem;">Remove</button>
                        </div>
                      </td>` : ''}
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;
    };

    if (isAdmin) {
      // STRICT BRANCH ISOLATION: show only the currently selected branch users
      const branchKey = scopedBranch || 'maalur';
      const branchLabel = branchKey === 'maalur' ? '🏗️ Maalur Branch Users' : '🏗️️ Haryana Branch Users';
      document.getElementById('users-panel').innerHTML = renderTable(data[branchKey] || [], branchLabel);
    } else {
      // Manager: only their branch
      const branchKey = (user.branch || '').toLowerCase();
      const rawBranchUsers = data[branchKey] || data[user.branch] || [];
      const ROLE_ORDER = ['manager', 'planning', 'purchase', 'consumption', 'dispatch', 'accounts', 'maintainance', 'maintenance', 'security'];
      const branchUsers = [...rawBranchUsers].sort((a, b) => {
        const idxA = ROLE_ORDER.indexOf((a.role || '').toLowerCase());
        const idxB = ROLE_ORDER.indexOf((b.role || '').toLowerCase());
        if (idxA !== -1 && idxB !== -1) return idxA - idxB;
        if (idxA !== -1) return -1;
        if (idxB !== -1) return 1;
        return (a.role || '').localeCompare(b.role || '');
      });
      const branchLabel = '🏗️ ' + capitalize(user.branch || branchKey) + ' Branch Users';
      document.getElementById('users-panel').innerHTML =
        renderTable(branchUsers, branchLabel);
    }

    const SVG_EYE_SHOW = `<svg width="15" height="15" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/><path stroke-linecap="round" stroke-linejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/></svg>`;
    const SVG_EYE_HIDE = `<svg width="15" height="15" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21"/></svg>`;

    // Attach eye toggle event listeners for passwords
    document.querySelectorAll('.btn-toggle-pwd').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        const wrapper = btn.closest('.user-pwd-container');
        if (!wrapper) return;
        const textSpan = wrapper.querySelector('.user-pwd-text');
        if (!textSpan) return;
        const isMasked = textSpan.getAttribute('data-masked') === 'true';
        let rawPwd = textSpan.getAttribute('data-password') || '';
        const uname = (textSpan.getAttribute('data-username') || '').toLowerCase();
        if (!rawPwd || rawPwd === '(empty)' || rawPwd === 'undefined' || rawPwd === 'null') {
          rawPwd = SYSTEM_USER_PASSWORDS[uname] || '';
        }
        if (isMasked) {
          textSpan.textContent = rawPwd || '••••••••';
          textSpan.style.letterSpacing = 'normal';
          textSpan.style.color = '#0f172a';
          textSpan.style.userSelect = 'text';
          textSpan.setAttribute('data-masked', 'false');
          btn.innerHTML = SVG_EYE_HIDE;
          btn.title = 'Hide Password';
        } else {
          textSpan.textContent = '••••••••';
          textSpan.style.letterSpacing = '1.5px';
          textSpan.style.color = '#64748b';
          textSpan.style.userSelect = 'none';
          textSpan.setAttribute('data-masked', 'true');
          btn.innerHTML = SVG_EYE_SHOW;
          btn.title = 'Show Password';
        }
      });
    });

    document.querySelectorAll('.btn-reset-pwd').forEach(btn => {
      btn.addEventListener('click', () => {
        showResetPasswordModal(
          btn.getAttribute('data-user-id'),
          btn.getAttribute('data-username'),
          btn.getAttribute('data-fullname')
        );
      });
    });

    const addBtn = document.getElementById('add-user-btn');
    if (addBtn) addBtn.addEventListener('click', () => showAddUserModal());
  } catch (err) {
    document.getElementById('users-panel').innerHTML = `<p style="color:var(--danger);">Error: ${err.message}</p>`;
  }
}

async function deleteUser(id) {
  if (!confirm('Remove this user? This cannot be undone.')) return;
  const res = await apiFetch(`/users/${id}`, { method: 'DELETE' });
  if (res && res.ok) {
    showToast('User removed successfully', 'success');
    // Re-render
    const user = getUser();
    renderUsersPanel(document.getElementById('panel-content'), 'admin', user);
  }
}

function showAddUserModal() {
  const existing = document.getElementById('add-user-modal');
  if (existing) existing.remove();

  const modal = document.createElement('div');
  modal.className = 'modal-backdrop';
  modal.id = 'add-user-modal';
  modal.innerHTML = `
    <div class="modal">
      <div class="modal-header">
        <h3>Add New User</h3>
        <button class="modal-close" onclick="document.getElementById('add-user-modal').remove()">✕</button>
      </div>
      <div class="modal-body" style="display:flex; flex-direction:column; gap:14px;">
        <div class="form-group">
          <label class="form-label">Full Name</label>
          <input class="form-input" id="nu-name" placeholder="e.g. John Doe">
        </div>
        <div class="form-group">
          <label class="form-label">Username</label>
          <input class="form-input" id="nu-username" placeholder="e.g. plan_maalur2" spellcheck="false">
        </div>
        <div class="form-group">
          <label class="form-label">Password</label>
          <input class="form-input" type="password" id="nu-password" placeholder="Set a password">
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
          <div class="form-group">
            <label class="form-label">Role</label>
            <select class="form-select" id="nu-role">
              <option value="planning">Planning</option>
              <option value="purchase">Purchase</option>
              <option value="consumption">Consumption</option>
              <option value="accounts">Accounts</option>
              <option value="dispatch">Dispatch</option>
              <option value="maintainance">Maintainance</option>
              <option value="security">Security</option>
              <option value="manager">Manager</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Branch</label>
            <select class="form-select" id="nu-branch">
              <option value="maalur">Maalur</option>
              <option value="haryana">Haryana</option>
            </select>
          </div>
        </div>
        <div id="nu-error" class="login-error hidden"><span id="nu-error-msg"></span></div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-outline" onclick="document.getElementById('add-user-modal').remove()">Cancel</button>
        <button class="btn btn-primary" id="nu-save-btn">Create User</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  document.getElementById('nu-save-btn').addEventListener('click', async () => {
    const full_name = document.getElementById('nu-name').value.trim();
    const username = document.getElementById('nu-username').value.trim();
    const password = document.getElementById('nu-password').value;
    const role = document.getElementById('nu-role').value;
    const branch = document.getElementById('nu-branch').value;
    const errEl = document.getElementById('nu-error');
    const errMsg = document.getElementById('nu-error-msg');

    if (!full_name || !username || !password) {
      errMsg.textContent = 'All fields are required.';
      errEl.classList.remove('hidden');
      return;
    }

    const res = await apiFetch('/users', {
      method: 'POST',
      body: JSON.stringify({ full_name, username, password, role, branch }),
    });
    const data = await res.json();
    if (!res.ok) {
      errMsg.textContent = data.error;
      errEl.classList.remove('hidden');
      return;
    }
    showToast('User created successfully', 'success');
    document.getElementById('add-user-modal').remove();
    const user = getUser();
    renderUsersPanel(document.getElementById('panel-content'), 'admin', user);
  });
}

function showResetPasswordModal(userId, username, fullName) {
  const existing = document.getElementById('reset-password-modal');
  if (existing) existing.remove();

  const modal = document.createElement('div');
  modal.className = 'modal-backdrop';
  modal.id = 'reset-password-modal';
  modal.innerHTML = `
    <div class="modal" style="max-width:440px;">
      <div class="modal-header">
        <h3>🔑 Reset User Password</h3>
        <button class="modal-close" onclick="document.getElementById('reset-password-modal').remove()">✕</button>
      </div>
      <div class="modal-body" style="display:flex; flex-direction:column; gap:14px;">
        <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:10px 14px; font-size:0.84rem;">
          <div style="font-weight:700; color:#0f172a;">${escapeHtml(fullName || username)}</div>
          <div style="font-family:monospace; color:#64748b; margin-top:2px;">Username: ${escapeHtml(username)}</div>
        </div>
        <div class="form-group">
          <label class="form-label">New Password</label>
          <div class="input-password-wrap" style="position:relative;">
            <input class="form-input" type="password" id="rp-new-password" placeholder="Enter new password (min 4 chars)" autocomplete="new-password" style="padding-right:38px;">
            <button type="button" id="rp-toggle-pw" style="position:absolute; right:10px; top:50%; transform:translateY(-50%); background:none; border:none; cursor:pointer; color:#64748b;" title="Show/Hide Password">👁️</button>
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">Confirm New Password</label>
          <input class="form-input" type="password" id="rp-confirm-password" placeholder="Re-enter new password" autocomplete="new-password">
        </div>
        <div id="rp-error" class="login-error hidden"><span id="rp-error-msg"></span></div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-outline" onclick="document.getElementById('reset-password-modal').remove()">Cancel</button>
        <button class="btn btn-primary" id="rp-save-btn">Update Password</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  const pwInput = document.getElementById('rp-new-password');
  const confirmInput = document.getElementById('rp-confirm-password');
  const toggleBtn = document.getElementById('rp-toggle-pw');
  if (toggleBtn && pwInput) {
    toggleBtn.addEventListener('click', () => {
      const nextType = pwInput.type === 'password' ? 'text' : 'password';
      pwInput.type = nextType;
      if (confirmInput) confirmInput.type = nextType;
    });
  }

  document.getElementById('rp-save-btn').addEventListener('click', async () => {
    const newPwd = (pwInput.value || '').trim();
    const confirmPwd = (confirmInput.value || '').trim();
    const errEl = document.getElementById('rp-error');
    const errMsg = document.getElementById('rp-error-msg');

    if (!newPwd || newPwd.length < 4) {
      errMsg.textContent = 'Password must be at least 4 characters.';
      errEl.classList.remove('hidden');
      return;
    }
    if (newPwd !== confirmPwd) {
      errMsg.textContent = 'Passwords do not match.';
      errEl.classList.remove('hidden');
      return;
    }

    const saveBtn = document.getElementById('rp-save-btn');
    saveBtn.disabled = true;
    saveBtn.textContent = 'Updating...';
    try {
      const res = await apiFetch(`/users/${encodeURIComponent(userId)}/password`, {
        method: 'PATCH',
        body: JSON.stringify({ password: newPwd })
      });
      const data = await res.json().catch(() => ({}));
      if (!res || !res.ok) {
        errMsg.textContent = data.error || 'Failed to reset password';
        errEl.classList.remove('hidden');
        saveBtn.disabled = false;
        saveBtn.textContent = 'Update Password';
        return;
      }
      showToast(`Password reset for ${username}`, 'success');
      document.getElementById('reset-password-modal').remove();
      const currentUser = getUser();
      renderUsersPanel(document.getElementById('panel-content'), 'admin', currentUser);
    } catch (err) {
      errMsg.textContent = err.message || 'Failed to reset password';
      errEl.classList.remove('hidden');
      saveBtn.disabled = false;
      saveBtn.textContent = 'Update Password';
    }
  });
}

// ─── Planning Panel (inside dashboard) ─────────────────────────────────────────────
function renderPlanningPanel(container, role, user) {
  // STRICT BRANCH ISOLATION: always use currentBranch (admin-selected branch), never user.branch
  const br = (currentBranch || (user && user.branch) || 'maalur').toLowerCase();
  window.location.href = `/planning.html?branch=${br}`;
}

// ─── Overview Panel ─────────────────────────────────────────────────────────
async function renderOverviewPanel(container, role, user) {
  const overviewBranch = (currentBranch || sessionStorage.getItem('active_branch') || (user && user.branch) || 'maalur').toLowerCase();
  const isAdminOrManager = (role === 'admin' || role === 'manager' || (user && user.hasAdminPower));
  const userRoleDept = (user && user.role) ? user.role.toLowerCase() : 'planning';

  if (!isAdminOrManager) {
    // Department User View: Only show overview related strictly to THEIR specific department
    const targetDept = (userRoleDept === 'security') ? 'dispatch' : userRoleDept;
    const deptInfo = DEPT_LABELS[targetDept] || { label: capitalize(targetDept), icon: '📊' };
    activeOverviewDept = targetDept;

    const topMonthCont = document.getElementById('panel-month-filter-container');
    const topYearCont = document.getElementById('panel-year-filter-container');
    if (targetDept === 'balance' || targetDept === 'scrap') {
      if (topMonthCont) topMonthCont.style.display = 'none';
      if (topYearCont) topYearCont.style.display = 'none';
    } else {
      if (topMonthCont) topMonthCont.style.display = 'flex';
      if (topYearCont) topYearCont.style.display = 'flex';
      const mSel = document.getElementById('panel-month-filter-select');
      const ySel = document.getElementById('panel-year-filter-select');
      if (mSel) {
        mSel.value = overviewActiveMonth;
        mSel.onchange = () => {
          overviewActiveMonth = mSel.value;
          if (activePanelDept === 'overview' && typeof reloadActiveOverviewTab === 'function') {
            reloadActiveOverviewTab();
          }
        };
      }
      if (ySel) {
        ySel.value = overviewActiveYear;
        ySel.onchange = () => {
          overviewActiveYear = ySel.value;
          if (activePanelDept === 'overview' && typeof reloadActiveOverviewTab === 'function') {
            reloadActiveOverviewTab();
          }
        };
      }
    }

    container.innerHTML = `
      <div style="margin-bottom:20px;">
        <h3 style="margin-bottom:3px;">Summary &amp; Reports — ${deptInfo.label} Department</h3>
        <p style="font-size:0.8rem;">Branch: <strong>${capitalize(overviewBranch)}</strong></p>
      </div>
      <div id="overview-dept-content"></div>
    `;

    const contentDiv = document.getElementById('overview-dept-content');
    reloadActiveOverviewTab = async () => {
      if (!contentDiv) return;
      if (targetDept === 'planning') {
        await renderPlanningOverview(contentDiv, overviewBranch);
      } else if (targetDept === 'purchase') {
        await renderPurchaseOverview(contentDiv, overviewBranch);
      } else if (targetDept === 'consumption') {
        await renderConsumptionOverview(contentDiv, overviewBranch);
      } else {
        renderGenericDeptOverview(contentDiv, targetDept, overviewBranch);
      }
    };
    await reloadActiveOverviewTab();
    return;
  }

  // Admin & Manager View: Show tabs for ALL departments
  container.innerHTML = `
    <div style="margin-bottom:16px;">
      <h3 style="margin-bottom:3px;">Summary &amp; Reports</h3>
      <p style="font-size:0.8rem;">Branch: <strong>${capitalize(overviewBranch)}</strong> (Admin &amp; Manager Overview)</p>
    </div>

    <!-- Department Sub-Tabs for Overview -->
    <div class="overview-dept-tabs" style="display:flex; gap:8px; border-bottom:2px solid var(--border, #e2e8f0); margin-bottom:24px; padding-bottom:8px; flex-wrap:wrap;">
      <button class="btn btn-sm overview-tab-btn active" data-overview-dept="planning" style="font-weight:600; padding:6px 14px; border-radius:6px; background:#4f46e5; color:#ffffff; border:1px solid #4f46e5; cursor:pointer;">📋 Planning</button>
      <button class="btn btn-sm overview-tab-btn" data-overview-dept="purchase" style="font-weight:600; padding:6px 14px; border-radius:6px; background:#ffffff; color:#334155; border:1px solid #cbd5e1; cursor:pointer;">🛒 Purchase</button>
      <button class="btn btn-sm overview-tab-btn" data-overview-dept="consumption" style="font-weight:600; padding:6px 14px; border-radius:6px; background:#ffffff; color:#334155; border:1px solid #cbd5e1; cursor:pointer;">🔧 Consumption</button>
      <button class="btn btn-sm overview-tab-btn" data-overview-dept="accounts" style="font-weight:600; padding:6px 14px; border-radius:6px; background:#ffffff; color:#334155; border:1px solid #cbd5e1; cursor:pointer;">💼 Accounts</button>
      <button class="btn btn-sm overview-tab-btn" data-overview-dept="dispatch" style="font-weight:600; padding:6px 14px; border-radius:6px; background:#ffffff; color:#334155; border:1px solid #cbd5e1; cursor:pointer;">🚚 Dispatch</button>
      <button class="btn btn-sm overview-tab-btn" data-overview-dept="balance" style="font-weight:600; padding:6px 14px; border-radius:6px; background:#ffffff; color:#334155; border:1px solid #cbd5e1; cursor:pointer;">⚖️ Balance</button>
      <button class="btn btn-sm overview-tab-btn" data-overview-dept="scrap" style="font-weight:600; padding:6px 14px; border-radius:6px; background:#ffffff; color:#334155; border:1px solid #cbd5e1; cursor:pointer;">♻️ Scrap</button>
      <button class="btn btn-sm overview-tab-btn" data-overview-dept="operation_admin" style="font-weight:600; padding:6px 14px; border-radius:6px; background:#ffffff; color:#334155; border:1px solid #cbd5e1; cursor:pointer;">🏢 Operation and Administration</button>
      <button class="btn btn-sm overview-tab-btn" data-overview-dept="maintenance" style="font-weight:600; padding:6px 14px; border-radius:6px; background:#ffffff; color:#334155; border:1px solid #cbd5e1; cursor:pointer;">🛠️ Maintainance</button>
      <button class="btn btn-sm overview-tab-btn" data-overview-dept="security" style="font-weight:600; padding:6px 14px; border-radius:6px; background:#ffffff; color:#334155; border:1px solid #cbd5e1; cursor:pointer;">🛡️ Security</button>
      <button class="btn btn-sm overview-tab-btn" data-overview-dept="turnover" style="font-weight:600; padding:6px 14px; border-radius:6px; background:#ffffff; color:#334155; border:1px solid #cbd5e1; cursor:pointer;">💹 Turnover Data</button>
      <button class="btn btn-sm overview-tab-btn" data-overview-dept="mis" style="font-weight:600; padding:6px 14px; border-radius:6px; background:#ffffff; color:#334155; border:1px solid #cbd5e1; cursor:pointer;">📊 MIS</button>
    </div>

    <!-- Department Overview View Container -->
    <div id="overview-dept-content"></div>
  `;

  const contentDiv = document.getElementById('overview-dept-content');
  const tabBtns = container.querySelectorAll('.overview-tab-btn');

  const updateTabStyles = (selectedDept) => {
    tabBtns.forEach(btn => {
      if (btn.dataset.overviewDept === selectedDept) {
        btn.classList.add('active');
        btn.style.background = '#4f46e5';
        btn.style.color = '#ffffff';
        btn.style.borderColor = '#4f46e5';
      } else {
        btn.classList.remove('active');
        btn.style.background = 'var(--bg-surface, #ffffff)';
        btn.style.color = 'var(--text-primary, #334155)';
        btn.style.borderColor = 'var(--border, #cbd5e1)';
      }
    });
  };

  const loadDeptOverview = async (dept) => {
    activeOverviewDept = dept;
    updateTabStyles(dept);
    if (!contentDiv) return;

    // Show or hide top month/year filters based on tab (exclude Balance)
    const topMonthCont = document.getElementById('panel-month-filter-container');
    const topYearCont = document.getElementById('panel-year-filter-container');
    if (dept === 'balance') {
      if (topMonthCont) topMonthCont.style.display = 'none';
      if (topYearCont) topYearCont.style.display = 'none';
    } else {
      if (topMonthCont) topMonthCont.style.display = 'flex';
      if (topYearCont) topYearCont.style.display = 'flex';
      const mSel = document.getElementById('panel-month-filter-select');
      const ySel = document.getElementById('panel-year-filter-select');
      if (mSel) {
        mSel.value = overviewActiveMonth;
        mSel.onchange = () => {
          overviewActiveMonth = mSel.value;
          if (activePanelDept === 'overview' && typeof reloadActiveOverviewTab === 'function') {
            reloadActiveOverviewTab();
          }
        };
      }
      if (ySel) {
        ySel.value = overviewActiveYear;
        ySel.onchange = () => {
          overviewActiveYear = ySel.value;
          if (activePanelDept === 'overview' && typeof reloadActiveOverviewTab === 'function') {
            reloadActiveOverviewTab();
          }
        };
      }
    }

    contentDiv.innerHTML = `<div style="text-align:center; padding:32px;"><span class="spinner"></span></div>`;

    if (dept === 'planning') {
      await renderPlanningOverview(contentDiv, overviewBranch);
    } else if (dept === 'purchase') {
      await renderPurchaseOverview(contentDiv, overviewBranch);
    } else if (dept === 'consumption') {
      await renderConsumptionOverview(contentDiv, overviewBranch);
    } else if (dept === 'accounts') {
      await renderAccountsOverview(contentDiv, overviewBranch);
    } else if (dept === 'dispatch') {
      await renderDispatchPanel(contentDiv, 'admin', { role: 'admin', branch: overviewBranch, hasAdminPower: true }, overviewBranch);
    } else if (dept === 'balance') {
      await renderBalancePanel(contentDiv, 'admin', { role: 'admin', branch: overviewBranch, hasAdminPower: true });
    } else if (dept === 'scrap') {
      await renderScrapOverview(contentDiv, overviewBranch);
    } else if (dept === 'operation_admin') {
      await renderOperationAdminOverview(contentDiv, overviewBranch);
    } else if (dept === 'maintenance') {
      await renderMaintenanceOverview(contentDiv, overviewBranch);
    } else if (dept === 'security') {
      renderSecurityPanel(contentDiv, 'admin', { role: 'admin', branch: overviewBranch, hasAdminPower: true });
    } else if (dept === 'turnover') {
      await renderTurnoverOverview(contentDiv, overviewBranch);
    } else if (dept === 'mis') {
      await renderMisOverview(contentDiv, overviewBranch);
    } else {
      renderGenericDeptOverview(contentDiv, dept, overviewBranch);
    }
  };

  reloadActiveOverviewTab = () => {
    loadDeptOverview(activeOverviewDept);
  };

  tabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      loadDeptOverview(btn.dataset.overviewDept);
    });
  });

  // Default initial view: Planning Department Overview
  await loadDeptOverview(activeOverviewDept || 'planning');
}

async function downloadAllPlanningDataExcel(overviewBranch, fromDate = '', toDate = '', monthFilter = 'all', yearFilter = 'all') {
  const filterParts = [];
  if (monthFilter && monthFilter !== 'all') filterParts.push(`Month: ${monthFilter}`);
  if (yearFilter && yearFilter !== 'all') filterParts.push(`Year: ${yearFilter}`);
  if (fromDate || toDate) filterParts.push(`${fromDate || 'Start'} to ${toDate || 'Present'}`);
  const dateMsg = filterParts.length > 0 ? ` for ${filterParts.join(', ')}` : '';
  showToast(`Preparing planning Excel report${dateMsg}...`, 'info');

  try {
    // 1. Load ExcelJS
    if (typeof ExcelJS === 'undefined') {
      showToast('Loading Excel engine...', 'info');
      await new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = 'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js';
        s.onload = resolve;
        s.onerror = () => reject(new Error('Failed to load ExcelJS'));
        document.head.appendChild(s);
      });
    }

    // 2. Load Chart.js
    if (typeof Chart === 'undefined') {
      await new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = 'https://cdn.jsdelivr.net/npm/chart.js@4.4.4/dist/chart.umd.min.js';
        s.onload = resolve;
        s.onerror = () => reject(new Error('Failed to load Chart.js'));
        document.head.appendChild(s);
      });
    }

    // 3. Fetch Planning Projects
    const res = await apiFetch(`/planning/projects?branch=${overviewBranch}`);
    const rawProjects = (res && res.ok) ? await res.json() : [];

    const MONTH_NAMES_LIST = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    function getProjMonth(p) {
      if (p.month && MONTH_NAMES_LIST.includes(p.month)) return p.month;
      const dateStr = p.created_at || p.date || p.updated_at;
      if (dateStr) {
        const d = new Date(dateStr);
        if (!isNaN(d.getTime())) return MONTH_NAMES_LIST[d.getMonth()];
      }
      return MONTH_NAMES_LIST[new Date().getMonth()];
    }
    function getProjYear(p) {
      if (p.year) return String(p.year);
      const dateStr = p.created_at || p.date || p.updated_at;
      if (dateStr) {
        const d = new Date(dateStr);
        if (!isNaN(d.getTime())) return String(d.getFullYear());
      }
      return String(new Date().getFullYear());
    }

    // Filter by calendar dates, month, and year against project
    function isDateInRange(p) {
      if (monthFilter && monthFilter !== 'all') {
        const m = getProjMonth(p);
        if (m.toLowerCase() !== monthFilter.toLowerCase()) return false;
      }
      if (yearFilter && yearFilter !== 'all') {
        const y = getProjYear(p);
        if (y !== String(yearFilter)) return false;
      }
      if (!fromDate && !toDate) return true;
      const dateStr = p.created_at || p.date;
      if (!dateStr) return true;
      const d = dateStr.split('T')[0];
      if (fromDate && d < fromDate) return false;
      if (toDate && d > toDate) return false;
      return true;
    }

    const projects = rawProjects.filter(p => isDateInRange(p));

    const totalProjects = projects.length;
    const approvedCount = projects.filter(p => p.status === 'approved').length;
    const pendingCount = projects.filter(p => p.status === 'pending').length;
    const rejectedCount = projects.filter(p => p.status === 'rejected').length;
    const revisedCount = projects.filter(p => p.status === 'revised').length;
    const totalPoQty = projects.reduce((acc, p) => acc + (parseFloat(p.po_quantity) || 0), 0);

    // 4. Style definitions for ExcelJS
    const headingFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E79' } };
    const headingFont = { bold: true, size: 12, color: { argb: 'FFFFFFFF' } };
    const subHeadFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2E75B6' } };
    const subHeadFont = { bold: true, size: 11, color: { argb: 'FFFFFFFF' } };
    const colHdrFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD6E4F0' } };
    const colHdrFont = { bold: true, size: 10, color: { argb: 'FF1F4E79' } };
    const colHdrBorder = { 
      top: { style: 'thin', color: { argb: 'FFB0C4DE' } },
      bottom: { style: 'medium', color: { argb: 'FF1F4E79' } },
      left: { style: 'thin', color: { argb: 'FFE0E8F0' } },
      right: { style: 'thin', color: { argb: 'FFE0E8F0' } }
    };
    const titleFont = { bold: true, size: 15, color: { argb: 'FF1F4E79' } };
    const dateFont = { italic: true, size: 10, color: { argb: 'FF666666' } };

    const bannerRows = new Set();
    const workbook = new ExcelJS.Workbook();

    // ═══════════════════════════════════════════════════
    // SHEET 1: ALL DATA
    // ═══════════════════════════════════════════════════
    const ws1 = workbook.addWorksheet('All Data', {
      views: [{ showGridLines: true }]
    });

    function addSectionBanner(title, colSpan = 13) {
      const row = ws1.addRow([title]);
      row.height = 28;
      const rowNum = row.number;
      bannerRows.add(rowNum);
      ws1.mergeCells(rowNum, 1, rowNum, colSpan);
      const cell = row.getCell(1);
      cell.font = headingFont;
      cell.fill = headingFill;
      cell.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
      return row;
    }

    function styleColHeaderRow(row) {
      row.height = 24;
      row.eachCell({ includeEmpty: false }, cell => {
        cell.font = colHdrFont;
        cell.fill = colHdrFill;
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
        cell.border = colHdrBorder;
      });
    }

    function styleDataRow(row) {
      row.height = 20;
      row.eachCell({ includeEmpty: false }, cell => {
        cell.alignment = { vertical: 'middle' };
      });
    }

    // Title
    const r1 = ws1.addRow([`PLANNING DEPARTMENT MASTER SUMMARY - ${overviewBranch.toUpperCase()} BRANCH`]);
    r1.height = 30;
    bannerRows.add(r1.number);
    ws1.mergeCells(r1.number, 1, r1.number, 13);
    r1.getCell(1).font = titleFont;
    r1.getCell(1).alignment = { horizontal: 'left', vertical: 'middle' };

    let genText = `Generated on: ${new Date().toLocaleDateString('en-IN')} ${new Date().toLocaleTimeString('en-IN')}`;
    if (fromDate || toDate) {
      genText += `  |  Filtered Date Range: ${fromDate || 'Beginning'} to ${toDate || 'Present'}`;
    }
    const r2 = ws1.addRow([genText]);
    r2.height = 18;
    bannerRows.add(r2.number);
    r2.getCell(1).font = dateFont;
    ws1.addRow([]);

    // --- SECTION 1: PROJECTS REGISTRY ---
    addSectionBanner('PROJECTS REGISTRY & DRAWING SUBMISSIONS', 13);
    const projHdrs = ['SL NO', 'DATE', 'JOB NO', 'CUSTOMER CATEGORY', 'CUSTOMER NAME', 'PROJECT NAME', 'PLACE', 'ZONE', 'LOCATION', 'PO QUANTITY', 'DRAWING FILE', 'STATUS', 'SUBMITTED BY'];
    styleColHeaderRow(ws1.addRow(projHdrs));

    if (projects.length > 0) {
      projects.forEach((p, idx) => {
        const row = ws1.addRow([
          idx + 1,
          p.created_at ? p.created_at.split('T')[0] : '',
          p.job_no || '',
          (p.customer_type || '').toUpperCase(),
          p.customer_name || '',
          p.project_name || '',
          p.place || '',
          p.zone || '',
          p.location || '',
          p.po_quantity || 0,
          p.drawing_name || 'No Drawing',
          (p.status || 'PENDING').toUpperCase(),
          p.submitted_by_name || 'System'
        ]);
        styleDataRow(row);
      });
    } else {
      const emptyRow = ws1.addRow(['No planning project records found for this period.']);
      emptyRow.height = 20;
    }
    ws1.addRow([]); ws1.addRow([]);

    // --- SECTION 2: STATUS SUMMARY TABLE ---
    addSectionBanner('PROJECT STATUS KPI SUMMARY', 6);
    styleColHeaderRow(ws1.addRow(['STATUS CATEGORY', 'PROJECT COUNT', 'PERCENTAGE (%)', 'TOTAL PO QTY', 'MODULE', 'BRANCH']));
    
    const statuses = [
      ['APPROVED', approvedCount, totalProjects > 0 ? parseFloat(((approvedCount / totalProjects) * 100).toFixed(1)) : 0],
      ['PENDING', pendingCount, totalProjects > 0 ? parseFloat(((pendingCount / totalProjects) * 100).toFixed(1)) : 0],
      ['REVISED', revisedCount, totalProjects > 0 ? parseFloat(((revisedCount / totalProjects) * 100).toFixed(1)) : 0],
      ['REJECTED', rejectedCount, totalProjects > 0 ? parseFloat(((rejectedCount / totalProjects) * 100).toFixed(1)) : 0]
    ];

    statuses.forEach(([st, cnt, pct]) => {
      const row = ws1.addRow([st, cnt, pct + '%', cnt === approvedCount ? totalPoQty : '-', 'Planning', capitalize(overviewBranch)]);
      styleDataRow(row);
    });

    const totalRow = ws1.addRow(['TOTAL PROJECTS', totalProjects, '100%', totalPoQty, 'Planning', capitalize(overviewBranch)]);
    totalRow.height = 22;
    totalRow.eachCell({ includeEmpty: false }, cell => {
      cell.font = { bold: true, size: 10, color: { argb: 'FF1F4E79' } };
      cell.fill = colHdrFill;
      cell.alignment = { vertical: 'middle' };
    });

    // Dynamic Auto-fit Column Widths across All Data Columns
    for (let c = 1; c <= 13; c++) {
      const col = ws1.getColumn(c);
      let maxLen = 0;
      col.eachCell({ includeEmpty: false }, (cell) => {
        if (!bannerRows.has(cell.row)) {
          const valStr = (cell.value !== undefined && cell.value !== null) ? cell.value.toString() : '';
          if (valStr.length > maxLen) {
            maxLen = valStr.length;
          }
        }
      });
      col.width = Math.max(maxLen + 5, 14);
    }

    // ═══════════════════════════════════════════════════
    // SHEET 2: CHARTS (visual chart images)
    // ═══════════════════════════════════════════════════
    const ws2 = workbook.addWorksheet('Charts', {
      views: [{ showGridLines: true }]
    });

    const bgPlugin = {
      id: 'bgWhite',
      beforeDraw: (chart) => {
        const ctx = chart.canvas.getContext('2d');
        ctx.save();
        ctx.globalCompositeOperation = 'destination-over';
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, chart.width, chart.height);
        ctx.restore();
      }
    };

    const chartBox = document.createElement('div');
    chartBox.style.cssText = 'position:fixed;left:-9999px;top:-9999px;';
    document.body.appendChild(chartBox);

    function renderChart(config, width = 800, height = 420) {
      return new Promise(resolve => {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        chartBox.appendChild(canvas);
        const ctx = canvas.getContext('2d');
        const chart = new Chart(ctx, {
          ...config,
          plugins: [bgPlugin, ...(config.plugins || [])],
          options: {
            ...config.options,
            animation: false,
            responsive: false,
            maintainAspectRatio: false
          }
        });
        const base64 = canvas.toDataURL('image/png').split(',')[1];
        chart.destroy();
        chartBox.removeChild(canvas);
        resolve(base64);
      });
    }

    // Chart 1: Project Status Distribution (Doughnut)
    const chart1 = await renderChart({
      type: 'doughnut',
      data: {
        labels: ['Approved', 'Pending', 'Revision Pending', 'Rejected'],
        datasets: [{
          data: [approvedCount, pendingCount, revisedCount, rejectedCount],
          backgroundColor: ['#4EA72E', '#FFC000', '#7030A0', '#C00000']
        }]
      },
      options: { plugins: { title: { display: true, text: 'PROJECT STATUS DISTRIBUTION', font: { size: 16, weight: 'bold' } }, legend: { position: 'right' } } }
    });

    // Chart 2: Top Customers by Projects (Horizontal Bar)
    const clientMap = {};
    projects.forEach(p => { const c = p.customer_name || 'Unknown'; clientMap[c] = (clientMap[c] || 0) + 1; });
    const topClients = Object.entries(clientMap).sort((a, b) => b[1] - a[1]).slice(0, 10);
    const chart2 = await renderChart({
      type: 'bar',
      data: {
        labels: topClients.length > 0 ? topClients.map(([c]) => c.length > 25 ? c.substring(0, 25) + '...' : c) : ['No Data'],
        datasets: [{ label: 'Number of Projects', data: topClients.length > 0 ? topClients.map(([, v]) => v) : [0], backgroundColor: '#1F4E79' }]
      },
      options: { indexAxis: 'y', plugins: { title: { display: true, text: 'TOP CUSTOMERS BY PROJECT VOLUME', font: { size: 16, weight: 'bold' } } }, scales: { x: { beginAtZero: true } } }
    });

    // Chart 3: Customer Category Breakdown (Pie)
    const knndCount = projects.filter(p => p.customer_type === 'knnd').length;
    const othersCount = projects.filter(p => p.customer_type !== 'knnd').length;
    const chart3 = await renderChart({
      type: 'pie',
      data: {
        labels: ['KNND Internal', 'External / Others'],
        datasets: [{ data: [knndCount, othersCount], backgroundColor: ['#1F4E79', '#ED7D31'] }]
      },
      options: { plugins: { title: { display: true, text: 'CUSTOMER CATEGORY BREAKDOWN', font: { size: 16, weight: 'bold' } }, legend: { position: 'right' } } }
    });

    // Chart 4: Monthly Submission Volume (Line)
    const monthMap = {};
    projects.forEach(p => {
      const m = p.created_at ? new Date(p.created_at).toLocaleString('en-IN', { month: 'short', year: 'numeric' }) : 'Unknown';
      monthMap[m] = (monthMap[m] || 0) + 1;
    });
    const months = Object.keys(monthMap);
    const chart4 = await renderChart({
      type: 'line',
      data: {
        labels: months.length > 0 ? months : ['No Data'],
        datasets: [{
          label: 'Projects Submitted',
          data: months.length > 0 ? months.map(m => monthMap[m]) : [0],
          borderColor: '#1F4E79',
          backgroundColor: 'rgba(31,78,121,0.15)',
          fill: true,
          tension: 0.3
        }]
      },
      options: { plugins: { title: { display: true, text: 'MONTHLY PROJECT INFLOW TRAJECTORY', font: { size: 16, weight: 'bold' } } }, scales: { y: { beginAtZero: true } } }
    });

    document.body.removeChild(chartBox);

    // Populate Sheet 2 with merged banners + chart images
    const t1 = ws2.addRow([`PLANNING DEPARTMENT CHARTS - ${overviewBranch.toUpperCase()} BRANCH`]);
    t1.height = 30;
    ws2.mergeCells(t1.number, 1, t1.number, 12);
    t1.getCell(1).font = titleFont;
    t1.getCell(1).alignment = { horizontal: 'left', vertical: 'middle' };

    const t2 = ws2.addRow([`Generated on: ${new Date().toLocaleDateString('en-IN')} ${new Date().toLocaleTimeString('en-IN')}`]);
    t2.height = 18;
    t2.getCell(1).font = dateFont;
    ws2.addRow([]);

    const allCharts = [
      { title: 'PROJECT STATUS DISTRIBUTION', base64: chart1 },
      { title: 'TOP CUSTOMERS BY PROJECT VOLUME', base64: chart2 },
      { title: 'CUSTOMER CATEGORY BREAKDOWN', base64: chart3 },
      { title: 'MONTHLY PROJECT INFLOW TRAJECTORY', base64: chart4 }
    ];

    let curRow = 4;
    for (const ch of allCharts) {
      const headRow = ws2.getRow(curRow);
      headRow.height = 28;
      ws2.mergeCells(curRow, 1, curRow, 12);
      const hCell = headRow.getCell(1);
      hCell.value = ch.title;
      hCell.font = headingFont;
      hCell.fill = headingFill;
      hCell.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
      headRow.commit();
      curRow++;

      const imgId = workbook.addImage({ base64: ch.base64, extension: 'png' });
      ws2.addImage(imgId, {
        tl: { col: 0, row: curRow - 1 },
        ext: { width: 780, height: 410 }
      });
      curRow += 23;
    }

    for (let c = 1; c <= 12; c++) ws2.getColumn(c).width = 16;

    // ═══════════════════════════════════════════════════
    // SHEET 3: SCORE (Planning Scorecard & Volume Analytics)
    // ═══════════════════════════════════════════════════
    const ws3 = workbook.addWorksheet('Score', {
      views: [{ showGridLines: true }]
    });

    const scoreBannerRows = new Set();

    function addScoreBanner(title, colSpan = 8) {
      const row = ws3.addRow([title]);
      row.height = 28;
      const rowNum = row.number;
      scoreBannerRows.add(rowNum);
      ws3.mergeCells(rowNum, 1, rowNum, colSpan);
      const cell = row.getCell(1);
      cell.font = headingFont;
      cell.fill = headingFill;
      cell.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
      return row;
    }

    function styleScoreHeaderRow(row) {
      row.height = 24;
      row.eachCell({ includeEmpty: false }, cell => {
        cell.font = colHdrFont;
        cell.fill = colHdrFill;
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
        cell.border = colHdrBorder;
      });
    }

    function styleScoreDataRow(row, isTotal = false, bgColor = null, fontColor = null) {
      row.height = 22;
      row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
        cell.alignment = { 
          vertical: 'middle', 
          horizontal: colNumber === 1 ? 'left' : (colNumber === 2 || colNumber === 7 ? 'center' : 'right') 
        };
        if (isTotal) {
          cell.font = { bold: true, size: 10.5, color: fontColor ? { argb: fontColor } : { argb: 'FF1F4E79' } };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgColor || 'FFD9E1F2' } };
          cell.border = {
            top: { style: 'thin', color: { argb: 'FF1F4E79' } },
            bottom: { style: 'double', color: { argb: 'FF1F4E79' } },
            left: { style: 'thin', color: { argb: 'FFE0E8F0' } },
            right: { style: 'thin', color: { argb: 'FFE0E8F0' } }
          };
        } else if (bgColor) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgColor } };
          cell.font = { bold: isTotal, size: 10, color: fontColor ? { argb: fontColor } : { argb: 'FF000000' } };
          cell.border = {
            top: { style: 'thin', color: { argb: 'FFE0E8F0' } },
            bottom: { style: 'thin', color: { argb: 'FFE0E8F0' } },
            left: { style: 'thin', color: { argb: 'FFE0E8F0' } },
            right: { style: 'thin', color: { argb: 'FFE0E8F0' } }
          };
        } else {
          cell.border = {
            top: { style: 'thin', color: { argb: 'FFE8EEF3' } },
            bottom: { style: 'thin', color: { argb: 'FFE8EEF3' } },
            left: { style: 'thin', color: { argb: 'FFE8EEF3' } },
            right: { style: 'thin', color: { argb: 'FFE8EEF3' } }
          };
        }
      });
    }

    // Title
    const s1 = ws3.addRow([`PLANNING DEPARTMENT PERFORMANCE & VOLUME SCORECARD - ${overviewBranch.toUpperCase()} BRANCH`]);
    s1.height = 30;
    scoreBannerRows.add(s1.number);
    ws3.mergeCells(s1.number, 1, s1.number, 8);
    s1.getCell(1).font = titleFont;
    s1.getCell(1).alignment = { horizontal: 'left', vertical: 'middle' };

    const s2 = ws3.addRow([genText]);
    s2.height = 18;
    scoreBannerRows.add(s2.number);
    s2.getCell(1).font = dateFont;
    ws3.addRow([]);

    // Planning Metrics Calculations
    let appPoQty = 0, rejPoQty = 0, penPoQty = 0, revPoQty = 0;
    projects.forEach(p => {
      const q = parseFloat(p.po_quantity) || 0;
      const st = (p.status || 'pending').toLowerCase();
      if (st === 'approved') appPoQty += q;
      else if (st === 'rejected') rejPoQty += q;
      else if (st === 'revised' || st === 'revise') revPoQty += q;
      else penPoQty += q;
    });

    const fmtNum = (v) => Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const fmtPct = (v, tot) => tot > 0 ? ((v / tot) * 100).toFixed(1) + '%' : '0.0%';

    // ─── 1. PLANNING PROJECTS STATUS & VOLUME COMPARISON ───
    addScoreBanner('1. PLANNING PROJECTS VOLUME SCORECARD & STATUS COMPARISON', 8);
    const scoreHdrs1 = ['PROJECT STATUS CATEGORY', 'PROJECT COUNT', 'PROJECT SHARE (%)', 'TOTAL PO QUANTITY', 'QUANTITY SHARE (%)', 'AVG QTY / PROJECT', 'EXECUTION STATUS', 'REMARKS'];
    styleScoreHeaderRow(ws3.addRow(scoreHdrs1));

    // Accepted / Approved
    const rPlanApp = ws3.addRow([
      'ACCEPTED / APPROVED PROJECTS',
      approvedCount,
      fmtPct(approvedCount, totalProjects),
      fmtNum(appPoQty),
      fmtPct(appPoQty, totalPoQty),
      fmtNum(approvedCount > 0 ? appPoQty / approvedCount : 0),
      'APPROVED',
      'Cleared for production sheet & fabrication'
    ]);
    styleScoreDataRow(rPlanApp, false, 'FFE2EFDA', 'FF276A3C');

    // Rejected
    const rPlanRej = ws3.addRow([
      'REJECTED PROJECTS',
      rejectedCount,
      fmtPct(rejectedCount, totalProjects),
      fmtNum(rejPoQty),
      fmtPct(rejPoQty, totalPoQty),
      fmtNum(rejectedCount > 0 ? rejPoQty / rejectedCount : 0),
      'REJECTED',
      'Disapproved or cancelled drawings'
    ]);
    styleScoreDataRow(rPlanRej, false, 'FFFCE4D6', 'FFC65911');

    // Pending
    const rPlanPen = ws3.addRow([
      'PENDING REVIEW PROJECTS',
      pendingCount,
      fmtPct(pendingCount, totalProjects),
      fmtNum(penPoQty),
      fmtPct(penPoQty, totalPoQty),
      fmtNum(pendingCount > 0 ? penPoQty / pendingCount : 0),
      'PENDING',
      'Awaiting drawing moderation and clearance'
    ]);
    styleScoreDataRow(rPlanPen, false, 'FFFFF2CC', 'FF806000');

    // Revised
    const rPlanRev = ws3.addRow([
      'REVISION REQUESTED PROJECTS',
      revisedCount,
      fmtPct(revisedCount, totalProjects),
      fmtNum(revPoQty),
      fmtPct(revPoQty, totalPoQty),
      fmtNum(revisedCount > 0 ? revPoQty / revisedCount : 0),
      'REVISE',
      'Sent back to planning for dimensional update'
    ]);
    styleScoreDataRow(rPlanRev, false, 'FFE8EEF3');

    // Total Row
    const rPlanTot = ws3.addRow([
      'TOTAL PLANNING PROJECTS (ALL)',
      totalProjects,
      '100.0%',
      fmtNum(totalPoQty),
      '100.0%',
      fmtNum(totalProjects > 0 ? totalPoQty / totalProjects : 0),
      'CONSOLIDATED',
      'Gross projects logged across current filter'
    ]);
    styleScoreDataRow(rPlanTot, true, 'FFD9E1F2', 'FF1F4E79');
    ws3.addRow([]);

    // ─── 2. CUSTOMER BIFURCATION (KNND vs OTHERS) SCORECARD ───
    addScoreBanner('2. CUSTOMER CATEGORY BIFURCATION SCORECARD (KNND INTERNAL vs EXTERNAL)', 8);
    const scoreHdrs2 = ['CUSTOMER CATEGORY', 'PROJECT COUNT', 'CATEGORY SHARE (%)', 'TOTAL PO QUANTITY', 'QUANTITY SHARE (%)', 'APPROVED QTY', 'REJECTED QTY', 'REMARKS'];
    styleScoreHeaderRow(ws3.addRow(scoreHdrs2));

    const knndProjects = projects.filter(p => (p.customer_type || '').toLowerCase() === 'knnd');
    const othersProjects = projects.filter(p => (p.customer_type || '').toLowerCase() !== 'knnd');

    const knndQty = knndProjects.reduce((a, x) => a + (parseFloat(x.po_quantity) || 0), 0);
    const othersQty = othersProjects.reduce((a, x) => a + (parseFloat(x.po_quantity) || 0), 0);
    const knndAppQty = knndProjects.filter(p => p.status === 'approved').reduce((a, x) => a + (parseFloat(x.po_quantity) || 0), 0);
    const othersAppQty = othersProjects.filter(p => p.status === 'approved').reduce((a, x) => a + (parseFloat(x.po_quantity) || 0), 0);
    const knndRejQty = knndProjects.filter(p => p.status === 'rejected').reduce((a, x) => a + (parseFloat(x.po_quantity) || 0), 0);
    const othersRejQty = othersProjects.filter(p => p.status === 'rejected').reduce((a, x) => a + (parseFloat(x.po_quantity) || 0), 0);

    const rBif1 = ws3.addRow([
      'KNND Internal Customer Projects',
      knndProjects.length,
      fmtPct(knndProjects.length, totalProjects),
      fmtNum(knndQty),
      fmtPct(knndQty, totalPoQty),
      fmtNum(knndAppQty),
      fmtNum(knndRejQty),
      'Internal branch fabrication transfers'
    ]);
    styleScoreDataRow(rBif1, false, 'FFE2EFDA');

    const rBif2 = ws3.addRow([
      'External / Other Client Projects',
      othersProjects.length,
      fmtPct(othersProjects.length, totalProjects),
      fmtNum(othersQty),
      fmtPct(othersQty, totalPoQty),
      fmtNum(othersAppQty),
      fmtNum(othersRejQty),
      'Commercial external client orders'
    ]);
    styleScoreDataRow(rBif2, false);

    const rBifTot = ws3.addRow([
      'TOTAL BIFURCATED ALLOCATION',
      totalProjects,
      '100.0%',
      fmtNum(totalPoQty),
      '100.0%',
      fmtNum(knndAppQty + othersAppQty),
      fmtNum(knndRejQty + othersRejQty),
      'Complete order portfolio distribution'
    ]);
    styleScoreDataRow(rBifTot, true, 'FFD9E1F2', 'FF1F4E79');
    ws3.addRow([]);

    // ─── 3. TOP CLIENT WORKLOAD & VOLUME SCORECARD ───
    addScoreBanner('3. TOP CLIENT WORKLOAD & ORDER COMMITMENT SCORECARD', 8);
    const scoreHdrs3 = ['CLIENT / CUSTOMER NAME', 'TOTAL PROJECTS', 'COMMITTED PO QTY', 'APPROVED QTY', 'REJECTED QTY', 'CONVERSION RATE (%)', 'CATEGORY', 'RELATIONSHIP'];
    styleScoreHeaderRow(ws3.addRow(scoreHdrs3));

    const custDetailMap = {};
    projects.forEach(p => {
      const c = p.customer_name || 'Unknown Client';
      if (!custDetailMap[c]) {
        custDetailMap[c] = { count: 0, qty: 0, appQty: 0, rejQty: 0, type: p.customer_type || 'others' };
      }
      const q = parseFloat(p.po_quantity) || 0;
      custDetailMap[c].count++;
      custDetailMap[c].qty += q;
      if (p.status === 'approved') custDetailMap[c].appQty += q;
      if (p.status === 'rejected') custDetailMap[c].rejQty += q;
    });

    const topCustList = Object.entries(custDetailMap).sort((a, b) => b[1].qty - a[1].qty).slice(0, 10);
    if (topCustList.length > 0) {
      topCustList.forEach(([custName, stats]) => {
        const row = ws3.addRow([
          custName,
          stats.count,
          fmtNum(stats.qty),
          fmtNum(stats.appQty),
          fmtNum(stats.rejQty),
          fmtPct(stats.appQty, stats.qty),
          stats.type.toUpperCase(),
          stats.appQty > 0 ? 'ACTIVE SUPPLIED' : 'IN PIPELINE'
        ]);
        styleScoreDataRow(row);
      });
    } else {
      const emptyRow = ws3.addRow(['No client records found.', '-', '-', '-', '-', '-', '-', '-']);
      styleScoreDataRow(emptyRow);
    }

    // Auto-fit Column Widths for Sheet 3
    for (let c = 1; c <= 8; c++) {
      const col = ws3.getColumn(c);
      let maxLen = 0;
      col.eachCell({ includeEmpty: false }, (cell) => {
        if (!scoreBannerRows.has(cell.row)) {
          const valStr = (cell.value !== undefined && cell.value !== null) ? cell.value.toString() : '';
          if (valStr.length > maxLen) {
            maxLen = valStr.length;
          }
        }
      });
      col.width = Math.max(maxLen + 4, 18);
    }

    // 6. Generate file and trigger download
    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.style.display = 'none';
    const dateSuffix = (fromDate || toDate) ? `_${fromDate || 'start'}_to_${toDate || 'present'}` : '';
    const filename = `planning_summary_${overviewBranch}${dateSuffix}_${new Date().toISOString().split('T')[0]}.xlsx`;
    document.body.appendChild(a);
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => {
      if (a.parentNode) document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 60000);

    showToast('Planning Summary downloaded successfully!', 'success');
  } catch (err) {
    console.error('Error generating planning Excel summary:', err);
    showToast('Failed to export planning Excel report: ' + err.message, 'error');
  }
}

async function renderPlanningOverview(container, overviewBranch) {
  let activeMonth = overviewActiveMonth || CURRENT_REALTIME_MONTH;
  let activeYear = overviewActiveYear || CURRENT_REALTIME_YEAR;
  let activeFrom = '';
  let activeTo = '';

  container.innerHTML = `
    <!-- Date & Month/Year Range Export -->
    <div class="card" style="margin-bottom:24px;">
      <div class="card-header"><h4>📥 Export Planning Data — ${capitalize(overviewBranch)} Branch</h4></div>
      <div class="card-body">
        <div class="download-controls" style="display:flex; align-items:flex-end; gap:16px; flex-wrap:wrap;">
          <div class="form-group" style="margin-bottom:0;">
            <label class="form-label" style="font-weight:600; font-size:0.82rem; margin-bottom:4px; display:block;">📅 Month</label>
            <select id="planning-overview-month" class="form-select" style="width:auto; min-width:140px; padding:6px 10px; font-size:0.85rem;">
              <option value="all">All Months</option>
              <option value="January">January</option>
              <option value="February">February</option>
              <option value="March">March</option>
              <option value="April">April</option>
              <option value="May">May</option>
              <option value="June">June</option>
              <option value="July">July</option>
              <option value="August">August</option>
              <option value="September">September</option>
              <option value="October">October</option>
              <option value="November">November</option>
              <option value="December">December</option>
            </select>
          </div>
          <div class="form-group" style="margin-bottom:0;">
            <label class="form-label" style="font-weight:600; font-size:0.82rem; margin-bottom:4px; display:block;">📅 Year</label>
            <select id="planning-overview-year" class="form-select" style="width:auto; min-width:120px; padding:6px 10px; font-size:0.85rem;">
              <option value="all">All Years</option>
              <option value="2024">2024</option>
              <option value="2025">2025</option>
              <option value="2026">2026</option>
              <option value="2027">2027</option>
              <option value="2028">2028</option>
              <option value="2029">2029</option>
              <option value="2030">2030</option>
              <option value="2031">2031</option>
              <option value="2032">2032</option>
              <option value="2033">2033</option>
              <option value="2034">2034</option>
              <option value="2035">2035</option>
              <option value="2036">2036</option>
              <option value="2037">2037</option>
              <option value="2038">2038</option>
              <option value="2039">2039</option>
              <option value="2040">2040</option>
              <option value="2041">2041</option>
              <option value="2042">2042</option>
              <option value="2043">2043</option>
              <option value="2044">2044</option>
              <option value="2045">2045</option>
              <option value="2046">2046</option>
              <option value="2047">2047</option>
              <option value="2048">2048</option>
              <option value="2049">2049</option>
              <option value="2050">2050</option>
              <option value="2051">2051</option>
              <option value="2052">2052</option>
              <option value="2053">2053</option>
              <option value="2054">2054</option>
              <option value="2055">2055</option>
              <option value="2056">2056</option>
              <option value="2057">2057</option>
              <option value="2058">2058</option>
              <option value="2059">2059</option>
              <option value="2060">2060</option>
              <option value="2061">2061</option>
              <option value="2062">2062</option>
              <option value="2063">2063</option>
              <option value="2064">2064</option>
              <option value="2065">2065</option>
              <option value="2066">2066</option>
              <option value="2067">2067</option>
              <option value="2068">2068</option>
              <option value="2069">2069</option>
              <option value="2070">2070</option>
              <option value="2071">2071</option>
              <option value="2072">2072</option>
              <option value="2073">2073</option>
              <option value="2074">2074</option>
              <option value="2075">2075</option>
            </select>
          </div>
          <div class="form-group" style="margin-bottom:0;">
            <label class="form-label" style="font-weight:600; font-size:0.82rem; margin-bottom:4px; display:block;">📅 From Date</label>
            <input type="date" id="planning-export-from" class="form-input" style="width:auto; min-width:140px; padding:6px 10px; font-size:0.85rem;">
          </div>
          <div class="form-group" style="margin-bottom:0;">
            <label class="form-label" style="font-weight:600; font-size:0.82rem; margin-bottom:4px; display:block;">📅 To Date</label>
            <input type="date" id="planning-export-to" class="form-input" style="width:auto; min-width:140px; padding:6px 10px; font-size:0.85rem;">
          </div>
          <div class="form-group" style="margin-bottom:0; display:flex; gap:8px;">
            <button class="btn btn-primary" id="planning-export-excel-btn" style="display:flex; align-items:center; gap:8px; padding:7px 16px;">
              <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"/></svg>
              Download Planning Summary (.xlsx)
            </button>
            <button class="btn btn-outline" id="planning-export-reset-btn" type="button" title="Reset date filters" style="padding:7px 12px; font-size:0.82rem;">
              Reset
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Stats & Live Charts Container -->
    <div id="planning-overview-content-container" style="display:flex; flex-direction:column; gap:24px;">
      <div style="text-align:center; padding:24px;"><span class="spinner"></span> Loading planning overview...</div>
    </div>
  `;

  const MONTH_NAMES_LIST = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function getProjMonth(p) {
    if (p.month && MONTH_NAMES_LIST.includes(p.month)) return p.month;
    const dateStr = p.created_at || p.date || p.updated_at;
    if (dateStr) {
      const d = new Date(dateStr);
      if (!isNaN(d.getTime())) return MONTH_NAMES_LIST[d.getMonth()];
    }
    return MONTH_NAMES_LIST[new Date().getMonth()];
  }
  function getProjYear(p) {
    if (p.year) return String(p.year);
    const dateStr = p.created_at || p.date || p.updated_at;
    if (dateStr) {
      const d = new Date(dateStr);
      if (!isNaN(d.getTime())) return String(d.getFullYear());
    }
    return String(new Date().getFullYear());
  }

  async function loadAndDisplayPlanning() {
    const contentBox = document.getElementById('planning-overview-content-container');
    if (!contentBox) return;
    contentBox.innerHTML = `<div style="text-align:center; padding:24px;"><span class="spinner"></span> Loading planning overview...</div>`;

    try {
      const res = await apiFetch(`/planning/projects?branch=${overviewBranch}`);
      if (!res || !res.ok) return;
      const rawProjects = await res.json();

      const projects = rawProjects.filter(p => {
        if (activeMonth !== 'all') {
          const m = getProjMonth(p);
          if (m.toLowerCase() !== activeMonth.toLowerCase()) return false;
        }
        if (activeYear !== 'all') {
          const y = getProjYear(p);
          if (y !== String(activeYear)) return false;
        }
        if (!activeFrom && !activeTo) return true;
        const dateStr = p.created_at || p.date;
        if (!dateStr) return true;
        const d = dateStr.split('T')[0];
        if (activeFrom && d < activeFrom) return false;
        if (activeTo && d > activeTo) return false;
        return true;
      });

      const pending = projects.filter(p => p.status === 'pending').length;
      const approved = projects.filter(p => p.status === 'approved').length;
      const rejected = projects.filter(p => p.status === 'rejected').length;
      const revised = projects.filter(p => p.status === 'revised').length;
      const totalPoQty = projects.reduce((acc, p) => acc + (parseFloat(p.po_quantity) || 0), 0);

      contentBox.innerHTML = `
        <!-- Section 1: KPI Stats -->
        <div class="overview-group">
          <h4 style="font-size:0.95rem; font-weight:700; color:var(--text-second); margin:0 0 12px 0; display:flex; align-items:center; gap:8px; border-bottom:1px solid var(--border-light); padding-bottom:6px;">
            <span>📐</span> Project Pipeline KPIs
          </h4>
          <div class="overview-stats">
            <div class="stat-card">
              <div class="stat-card-label">TOTAL PROJECTS</div>
              <div class="stat-card-value">${projects.length}</div>
            </div>
            <div class="stat-card">
              <div class="stat-card-label">APPROVED</div>
              <div class="stat-card-value" style="color:var(--success);">${approved}</div>
            </div>
            <div class="stat-card">
              <div class="stat-card-label">PENDING REVIEW</div>
              <div class="stat-card-value" style="color:var(--warning);">${pending}</div>
            </div>
            <div class="stat-card">
              <div class="stat-card-label">REVISION PENDING</div>
              <div class="stat-card-value" style="color:var(--revise);">${revised}</div>
            </div>
            <div class="stat-card">
              <div class="stat-card-label">REJECTED</div>
              <div class="stat-card-value" style="color:var(--danger);">${rejected}</div>
            </div>
            <div class="stat-card">
              <div class="stat-card-label">TOTAL PO QUANTITY</div>
              <div class="stat-card-value" style="color:var(--primary); font-size:1.15rem;">${totalPoQty.toLocaleString('en-IN')}</div>
            </div>
          </div>
        </div>

        <!-- Section 2: Real-time Live Charts -->
        <div class="overview-group" style="margin-top:8px;">
          <h4 style="font-size:0.95rem; font-weight:700; color:var(--text-second); margin:0 0 16px 0; display:flex; align-items:center; justify-content:space-between; border-bottom:1px solid var(--border-light); padding-bottom:6px;">
            <span style="display:flex; align-items:center; gap:8px;">📊 Real-time Visual Charts</span>
            <span style="font-size:0.75rem; color:var(--success); font-weight:600; background:rgba(34,197,94,0.1); padding:2px 8px; border-radius:12px;">● Live Synced</span>
          </h4>
          <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(360px, 1fr)); gap:20px;">
            <div class="card" style="padding:16px; min-height:280px;">
              <h5 style="font-size:0.85rem; font-weight:700; color:var(--text-primary); margin:0 0 12px 0;">🎯 Project Status Distribution</h5>
              <div style="position:relative; height:220px;"><canvas id="planning-chart-status"></canvas></div>
            </div>
            <div class="card" style="padding:16px; min-height:280px;">
              <h5 style="font-size:0.85rem; font-weight:700; color:var(--text-primary); margin:0 0 12px 0;">🏢 Top Customers by Project Volume</h5>
              <div style="position:relative; height:220px;"><canvas id="planning-chart-customers"></canvas></div>
            </div>
            <div class="card" style="padding:16px; min-height:280px;">
              <h5 style="font-size:0.85rem; font-weight:700; color:var(--text-primary); margin:0 0 12px 0;">🏷️ Customer Category Breakdown</h5>
              <div style="position:relative; height:220px;"><canvas id="planning-chart-category"></canvas></div>
            </div>
            <div class="card" style="padding:16px; min-height:280px;">
              <h5 style="font-size:0.85rem; font-weight:700; color:var(--text-primary); margin:0 0 12px 0;">📈 Monthly Inflow Trajectory</h5>
              <div style="position:relative; height:220px;"><canvas id="planning-chart-monthly"></canvas></div>
            </div>
          </div>
        </div>
      `;

      if (typeof Chart === 'undefined') {
        await new Promise((resolve, reject) => {
          const s = document.createElement('script');
          s.src = 'https://cdn.jsdelivr.net/npm/chart.js@4.4.4/dist/chart.umd.min.js';
          s.onload = resolve;
          s.onerror = reject;
          document.head.appendChild(s);
        });
      }

      // Chart 1: Status Distribution
      const ctxStatus = document.getElementById('planning-chart-status')?.getContext('2d');
      if (ctxStatus) {
        new Chart(ctxStatus, {
          type: 'doughnut',
          data: {
            labels: ['Approved', 'Pending', 'Revision Pending', 'Rejected'],
            datasets: [{
              data: [approved, pending, revised, rejected],
              backgroundColor: ['#4EA72E', '#FFC000', '#7030A0', '#C00000']
            }]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { position: 'right' } }
          }
        });
      }

      // Chart 2: Top Customers
      const ctxCust = document.getElementById('planning-chart-customers')?.getContext('2d');
      if (ctxCust) {
        const clientMap = {};
        projects.forEach(p => { const c = p.customer_name || 'Unknown'; clientMap[c] = (clientMap[c] || 0) + 1; });
        const topClients = Object.entries(clientMap).sort((a, b) => b[1] - a[1]).slice(0, 5);
        new Chart(ctxCust, {
          type: 'bar',
          data: {
            labels: topClients.length > 0 ? topClients.map(([c]) => c.length > 15 ? c.substring(0, 15) + '...' : c) : ['No Data'],
            datasets: [{
              label: 'Projects',
              data: topClients.length > 0 ? topClients.map(([, v]) => v) : [0],
              backgroundColor: '#1F4E79',
              borderRadius: 6
            }]
          },
          options: {
            indexAxis: 'y',
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: { x: { beginAtZero: true } }
          }
        });
      }

      // Chart 3: Customer Category
      const ctxCat = document.getElementById('planning-chart-category')?.getContext('2d');
      if (ctxCat) {
        const knndCount = projects.filter(p => p.customer_type === 'knnd').length;
        const othersCount = projects.filter(p => p.customer_type !== 'knnd').length;
        new Chart(ctxCat, {
          type: 'pie',
          data: {
            labels: ['KNND Internal', 'External / Others'],
            datasets: [{
              data: [knndCount, othersCount],
              backgroundColor: ['#1F4E79', '#ED7D31']
            }]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { position: 'right' } }
          }
        });
      }

      // Chart 4: Monthly Trajectory
      const ctxMon = document.getElementById('planning-chart-monthly')?.getContext('2d');
      if (ctxMon) {
        const monthMap = {};
        projects.forEach(p => {
          const m = p.created_at ? new Date(p.created_at).toLocaleString('en-IN', { month: 'short', year: 'numeric' }) : 'Unknown';
          monthMap[m] = (monthMap[m] || 0) + 1;
        });
        const months = Object.keys(monthMap);
        new Chart(ctxMon, {
          type: 'line',
          data: {
            labels: months.length > 0 ? months : ['No Data'],
            datasets: [{
              label: 'Submissions',
              data: months.length > 0 ? months.map(m => monthMap[m]) : [0],
              borderColor: '#1F4E79',
              backgroundColor: 'rgba(31,78,121,0.15)',
              fill: true,
              tension: 0.3
            }]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: { y: { beginAtZero: true } }
          }
        });
      }
    } catch (e) {
      console.error('Error rendering planning overview:', e);
    }
  }

  const mSelect = document.getElementById('planning-overview-month');
  const ySelect = document.getElementById('planning-overview-year');
  if (mSelect) mSelect.value = activeMonth;
  if (ySelect) ySelect.value = activeYear;

  mSelect?.addEventListener('change', (e) => {
    activeMonth = e.target.value;
    overviewActiveMonth = activeMonth;
    const topMonth = document.getElementById('panel-month-filter-select');
    if (topMonth) topMonth.value = activeMonth;
    loadAndDisplayPlanning();
  });
  ySelect?.addEventListener('change', (e) => {
    activeYear = e.target.value;
    overviewActiveYear = activeYear;
    const topYear = document.getElementById('panel-year-filter-select');
    if (topYear) topYear.value = activeYear;
    loadAndDisplayPlanning();
  });
  document.getElementById('planning-export-from')?.addEventListener('change', (e) => {
    activeFrom = e.target.value;
    loadAndDisplayPlanning();
  });
  document.getElementById('planning-export-to')?.addEventListener('change', (e) => {
    activeTo = e.target.value;
    loadAndDisplayPlanning();
  });

  document.getElementById('planning-export-excel-btn')?.addEventListener('click', () => {
    downloadAllPlanningDataExcel(overviewBranch, activeFrom, activeTo, activeMonth, activeYear);
  });

  document.getElementById('planning-export-reset-btn')?.addEventListener('click', () => {
    activeMonth = CURRENT_REALTIME_MONTH;
    activeYear = CURRENT_REALTIME_YEAR;
    overviewActiveMonth = activeMonth;
    overviewActiveYear = activeYear;
    activeFrom = '';
    activeTo = '';
    const mSel = document.getElementById('planning-overview-month');
    const ySel = document.getElementById('planning-overview-year');
    const topMonth = document.getElementById('panel-month-filter-select');
    const topYear = document.getElementById('panel-year-filter-select');
    const fromInput = document.getElementById('planning-export-from');
    const toInput = document.getElementById('planning-export-to');
    if (mSel) mSel.value = activeMonth;
    if (ySel) ySel.value = activeYear;
    if (topMonth) topMonth.value = activeMonth;
    if (topYear) topYear.value = activeYear;
    if (fromInput) fromInput.value = '';
    if (toInput) toInput.value = '';
    showToast(`Filters reset to current month (${activeMonth} ${activeYear})`, 'info');
    loadAndDisplayPlanning();
  });

  await loadAndDisplayPlanning();
}

async function downloadAllPurchaseDataExcel(overviewBranch, fromDate = '', toDate = '', monthFilter = 'all', yearFilter = 'all') {
  const filterParts = [];
  if (monthFilter && monthFilter !== 'all') filterParts.push(`Month: ${monthFilter}`);
  if (yearFilter && yearFilter !== 'all') filterParts.push(`Year: ${yearFilter}`);
  if (fromDate || toDate) filterParts.push(`${fromDate || 'Start'} to ${toDate || 'Present'}`);
  const dateMsg = filterParts.length > 0 ? ` for ${filterParts.join(', ')}` : '';
  showToast(`Preparing purchase Excel report${dateMsg}...`, 'info');

  try {
    // 1. Load ExcelJS (image embedding + styling support)
    if (typeof ExcelJS === 'undefined') {
      showToast('Loading Excel engine...', 'info');
      await new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = 'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js';
        s.onload = resolve;
        s.onerror = () => reject(new Error('Failed to load ExcelJS'));
        document.head.appendChild(s);
      });
    }

    // 2. Load Chart.js (renders charts on canvas for image export)
    if (typeof Chart === 'undefined') {
      await new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = 'https://cdn.jsdelivr.net/npm/chart.js@4.4.4/dist/chart.umd.min.js';
        s.onload = resolve;
        s.onerror = () => reject(new Error('Failed to load Chart.js'));
        document.head.appendChild(s);
      });
    }

    // 3. Fetch all tab data
    const [resPo, resIgr, resBpr, resMat] = await Promise.all([
      apiFetch(`/purchase/po?branch=${overviewBranch}`),
      apiFetch(`/purchase/igr?branch=${overviewBranch}`),
      apiFetch(`/purchase/bpr?branch=${overviewBranch}`),
      apiFetch(`/purchase/materials?branch=${overviewBranch}`)
    ]);

    const rawPoList = (resPo && resPo.ok) ? await resPo.json() : [];
    const rawIgrList = (resIgr && resIgr.ok) ? await resIgr.json() : [];
    const rawBprList = (resBpr && resBpr.ok) ? await resBpr.json() : [];
    const matData = (resMat && resMat.ok) ? await resMat.json() : { raw_materials: [], consumable_items: [], electric_materials: [], tools: [] };

    const MONTH_NAMES_LIST = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    function getEntryMonth(x) {
      if (x.month && MONTH_NAMES_LIST.includes(x.month)) return x.month;
      const dateStr = x.date || x.po_date || x.created_at;
      if (dateStr) {
        const d = new Date(dateStr);
        if (!isNaN(d.getTime())) return MONTH_NAMES_LIST[d.getMonth()];
      }
      return MONTH_NAMES_LIST[new Date().getMonth()];
    }
    function getEntryYear(x) {
      if (x.year) return String(x.year);
      const dateStr = x.date || x.po_date || x.created_at;
      if (dateStr) {
        const d = new Date(dateStr);
        if (!isNaN(d.getTime())) return String(d.getFullYear());
      }
      return String(new Date().getFullYear());
    }

    // Helper: Filter records by selected calendar date range, month and year
    function isDateInRange(x) {
      if (monthFilter && monthFilter !== 'all') {
        const m = getEntryMonth(x);
        if (m.toLowerCase() !== monthFilter.toLowerCase()) return false;
      }
      if (yearFilter && yearFilter !== 'all') {
        const y = getEntryYear(x);
        if (y !== String(yearFilter)) return false;
      }
      if (!fromDate && !toDate) return true;
      const dateStr = x.date || x.po_date || x.created_at;
      if (!dateStr) return true;
      const d = dateStr.split('T')[0];
      if (fromDate && d < fromDate) return false;
      if (toDate && d > toDate) return false;
      return true;
    }

    const poList = rawPoList.filter(x => isDateInRange(x));
    const igrList = rawIgrList.filter(x => isDateInRange(x));
    const bprList = rawBprList.filter(x => isDateInRange(x));

    const rawMats = matData.raw_materials || [];
    const consumables = matData.consumable_items || [];
    const electricMats = matData.electric_materials || [];
    const toolsMats = matData.tools || [];

    const totalPoVal = poList.reduce((a, x) => a + (parseFloat(x.total) || 0), 0);
    const totalIgrVal = igrList.reduce((a, x) => a + (parseFloat(x.invoice_value) || 0), 0);
    const totalBprVal = bprList.reduce((a, x) => a + (parseFloat(x.invoice_value) || 0), 0);
    const totalMaterials = rawMats.length + consumables.length + electricMats.length + toolsMats.length;

    // 4. Style definitions for ExcelJS
    const headingFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E79' } };
    const headingFont = { bold: true, size: 12, color: { argb: 'FFFFFFFF' } };
    const subHeadFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2E75B6' } };
    const subHeadFont = { bold: true, size: 11, color: { argb: 'FFFFFFFF' } };
    const colHdrFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD6E4F0' } };
    const colHdrFont = { bold: true, size: 10, color: { argb: 'FF1F4E79' } };
    const colHdrBorder = { 
      top: { style: 'thin', color: { argb: 'FFB0C4DE' } },
      bottom: { style: 'medium', color: { argb: 'FF1F4E79' } },
      left: { style: 'thin', color: { argb: 'FFE0E8F0' } },
      right: { style: 'thin', color: { argb: 'FFE0E8F0' } }
    };
    const titleFont = { bold: true, size: 15, color: { argb: 'FF1F4E79' } };
    const dateFont = { italic: true, size: 10, color: { argb: 'FF666666' } };

    // Set of row indices that are full-width banners (to exclude from column auto-fit)
    const bannerRows = new Set();

    // 5. Create Workbook
    const workbook = new ExcelJS.Workbook();

    // ═══════════════════════════════════════════════════
    // SHEET 1: ALL DATA
    // ═══════════════════════════════════════════════════
    const ws1 = workbook.addWorksheet('All Data', {
      views: [{ showGridLines: true }]
    });

    function addSectionBanner(title, colSpan = 21) {
      const row = ws1.addRow([title]);
      row.height = 28;
      const rowNum = row.number;
      bannerRows.add(rowNum);
      ws1.mergeCells(rowNum, 1, rowNum, colSpan);
      const cell = row.getCell(1);
      cell.font = headingFont;
      cell.fill = headingFill;
      cell.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
      return row;
    }

    function styleColHeaderRow(row) {
      row.height = 24;
      row.eachCell({ includeEmpty: false }, cell => {
        cell.font = colHdrFont;
        cell.fill = colHdrFill;
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
        cell.border = colHdrBorder;
      });
    }

    function styleDataRow(row) {
      row.height = 20;
      row.eachCell({ includeEmpty: false }, cell => {
        cell.alignment = { vertical: 'middle' };
      });
    }

    // Title
    const r1 = ws1.addRow([`PURCHASE DEPARTMENT MASTER SUMMARY - ${overviewBranch.toUpperCase()} BRANCH`]);
    r1.height = 30;
    bannerRows.add(r1.number);
    ws1.mergeCells(r1.number, 1, r1.number, 21);
    r1.getCell(1).font = titleFont;
    r1.getCell(1).alignment = { horizontal: 'left', vertical: 'middle' };

    let genText = `Generated on: ${new Date().toLocaleDateString('en-IN')} ${new Date().toLocaleTimeString('en-IN')}`;
    if (fromDate || toDate) {
      genText += `  |  Filtered Date Range: ${fromDate || 'Beginning'} to ${toDate || 'Present'}`;
    }
    const r2 = ws1.addRow([genText]);
    r2.height = 18;
    bannerRows.add(r2.number);
    r2.getCell(1).font = dateFont;
    ws1.addRow([]);

    // --- SECTION 1: PO ---
    addSectionBanner('PURCHASE ORDER (PO) WORKSPACE DATA', 21);
    const poHdrs = ['SL NO','MONTH','DATE','PO NO','PO DATE','PAYMENT TERMS','SUPPLIER','MAKE','INV NO','IGR NO','RAW MATERIAL','UNIT','QTY','RATE','BASIC (Rs)','CGST (Rs)','SGST (Rs)','IGST (Rs)','TRANS. AS INVOICE (Rs)','TRANS./UNIT (Rs)','TOTAL (Rs)'];
    styleColHeaderRow(ws1.addRow(poHdrs));
    if (poList.length > 0) {
      poList.forEach((item, idx) => {
        const row = ws1.addRow([
          idx+1, item.month||'', item.date?item.date.split('T')[0]:'', item.po_no||'', item.po_date?item.po_date.split('T')[0]:'', item.payment_terms||'', item.supplier||'', item.make||'', item.inv_no||'', item.igr_no||'', item.raw_material||'', item.unit||'', item.qty||0, item.rate||0, item.basic||0, item.cgst||0, item.sgst||0, item.igst||0, item.trans_as_invoice||0, item.trans_per_unit||0, item.total||0
        ]);
        styleDataRow(row);
      });
    } else { 
      const emptyRow = ws1.addRow(['No PO records found.']);
      emptyRow.height = 20;
    }
    ws1.addRow([]); ws1.addRow([]);

    // --- SECTION 2: WO ---
    addSectionBanner('WORK ORDER (WO) WORKSPACE DATA', 21);
    styleColHeaderRow(ws1.addRow(['SL NO','WORK ORDER NO','DATE','VENDOR NAME','JOB DESCRIPTION','STATUS']));
    const woEmpty = ws1.addRow(['No WO records found. (WO Module Placeholder)']);
    woEmpty.height = 20;
    ws1.addRow([]); ws1.addRow([]);

    // --- SECTION 3: IGR ---
    addSectionBanner('INWARD GOODS RECEIPT (IGR) WORKSPACE DATA', 21);
    const igrHdrs = ['SL NO','MONTH','DATE','IGR NO','INVOICE NO & DATE','SUPPLIER NAME','DESCRIPTION','MATERIAL VALUE (Rs)','TRANSPORT (Rs)','LABOUR CHARGES (Rs)','TAXABLE VALUE (Rs)','TAX RATE (%)','IGST (Rs)','CGST (Rs)','SGST (Rs)','INVOICE VALUE (Rs)'];
    styleColHeaderRow(ws1.addRow(igrHdrs));
    if (igrList.length > 0) {
      igrList.forEach((item, idx) => {
        const row = ws1.addRow([
          idx+1, item.month||'', item.date?item.date.split('T')[0]:'', item.igr_no||'', item.invoice_no_date||'', item.supplier_name||'', item.description||'', item.material_value||0, item.transport||0, item.labour_charges||0, item.taxable_value||0, ((item.taxable_rate||0)*100).toFixed(0)+'%', item.igst||0, item.cgst||0, item.sgst||0, item.invoice_value||0
        ]);
        styleDataRow(row);
      });
    } else { 
      const emptyRow = ws1.addRow(['No IGR records found.']);
      emptyRow.height = 20;
    }
    ws1.addRow([]); ws1.addRow([]);

    // --- SECTION 4: BPR ---
    addSectionBanner('BILL / PURCHASE RETURN (BPR) WORKSPACE DATA', 21);
    const bprHdrs = ['SL NO','MONTH','DATE','BPR NO','CONTRACTOR NAME','JOB WORK','SUPPLIER','INVOICE NO & DATE','PARTICULARS','DESCRIPTION','TAXABLE VALUE (Rs)','TAX RATE (%)','IGST (Rs)','CGST (Rs)','SGST (Rs)','INVOICE VALUE (Rs)','REMARKS'];
    styleColHeaderRow(ws1.addRow(bprHdrs));
    if (bprList.length > 0) {
      bprList.forEach((item, idx) => {
        const row = ws1.addRow([
          idx+1, item.month||'', item.date?item.date.split('T')[0]:'', item.bpr_no||'', item.contractor_name||'', item.job_work||'', item.supplier||'', item.invoice_no_date||'', item.particulars||'', item.description||'', item.taxable_value||0, ((item.taxable_rate||0)*100).toFixed(0)+'%', item.igst||0, item.cgst||0, item.sgst||0, item.invoice_value||0, item.remarks||''
        ]);
        styleDataRow(row);
      });
    } else { 
      const emptyRow = ws1.addRow(['No BPR records found.']);
      emptyRow.height = 20;
    }
    ws1.addRow([]); ws1.addRow([]);

    // --- SECTION 5: MATERIALS (side-by-side) ---
    addSectionBanner('MATERIALS REGISTRY WORKSPACE DATA', 21);
    
    // Sub-headings with proper merged banners
    const matSubRow = ws1.addRow([]);
    matSubRow.height = 25;
    const subRowNum = matSubRow.number;
    bannerRows.add(subRowNum);

    // Merge & format each category banner
    function formatSubBanner(startCol, endCol, text) {
      ws1.mergeCells(subRowNum, startCol, subRowNum, endCol);
      const cell = matSubRow.getCell(startCol);
      cell.value = text;
      cell.font = subHeadFont;
      cell.fill = subHeadFill;
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
    }
    formatSubBanner(1, 5, 'Raw Materials');
    formatSubBanner(6, 9, 'Consumable Items');
    formatSubBanner(10, 13, 'Electric Materials');
    formatSubBanner(14, 17, 'Tools');

    // Column headers
    const matHdrRow = ws1.addRow([]);
    // Raw Materials (Cols 1-5)
    matHdrRow.getCell(1).value='SL NO'; 
    matHdrRow.getCell(2).value='NAME'; 
    matHdrRow.getCell(3).value='PURCHASED UNIT'; 
    matHdrRow.getCell(4).value='CONSUMED UNIT'; 
    matHdrRow.getCell(5).value='DISPLAYED UNIT';
    // Consumables (Cols 6-9)
    matHdrRow.getCell(6).value='SL NO'; 
    matHdrRow.getCell(7).value='NAME'; 
    matHdrRow.getCell(8).value='QTY'; 
    matHdrRow.getCell(9).value='UOM';
    // Electric Materials (Cols 10-13)
    matHdrRow.getCell(10).value='SL NO'; 
    matHdrRow.getCell(11).value='NAME'; 
    matHdrRow.getCell(12).value='QTY'; 
    matHdrRow.getCell(13).value='UOM';
    // Tools (Cols 14-17)
    matHdrRow.getCell(14).value='SL NO'; 
    matHdrRow.getCell(15).value='NAME'; 
    matHdrRow.getCell(16).value='QTY'; 
    matHdrRow.getCell(17).value='UOM';
    styleColHeaderRow(matHdrRow);

    // Data rows
    const maxMatRows = Math.max(rawMats.length, consumables.length, electricMats.length, toolsMats.length, 1);
    for (let i = 0; i < maxMatRows; i++) {
      const row = ws1.addRow([]);
      // Raw Materials (1-5)
      if (i < rawMats.length) { 
        row.getCell(1).value = i + 1; 
        row.getCell(2).value = rawMats[i].name || ''; 
        row.getCell(3).value = rawMats[i].purchased_unit || ''; 
        row.getCell(4).value = rawMats[i].consumed_unit || ''; 
        row.getCell(5).value = rawMats[i].displayed_unit || ''; 
      }
      // Consumables (6-9)
      if (i < consumables.length) { 
        row.getCell(6).value = i + 1; 
        row.getCell(7).value = consumables[i].name || ''; 
        row.getCell(8).value = consumables[i].qty !== undefined ? consumables[i].qty : 0; 
        row.getCell(9).value = consumables[i].uom || ''; 
      }
      // Electric Materials (10-13)
      if (i < electricMats.length) { 
        row.getCell(10).value = i + 1; 
        row.getCell(11).value = electricMats[i].name || ''; 
        row.getCell(12).value = electricMats[i].qty !== undefined ? electricMats[i].qty : 0; 
        row.getCell(13).value = electricMats[i].uom || ''; 
      }
      // Tools (14-17)
      if (i < toolsMats.length) { 
        row.getCell(14).value = i + 1; 
        row.getCell(15).value = toolsMats[i].name || ''; 
        row.getCell(16).value = toolsMats[i].qty !== undefined ? toolsMats[i].qty : 0; 
        row.getCell(17).value = toolsMats[i].uom || ''; 
      }
      styleDataRow(row);
    }
    ws1.addRow([]); ws1.addRow([]);

    // --- SECTION 6: LOW STOCK ---
    addSectionBanner('LOW STOCK WORKSPACE DATA', 21);
    styleColHeaderRow(ws1.addRow(['SL NO','MATERIAL NAME','CURRENT QTY','ALERT LEVEL']));
    const lsEmpty = ws1.addRow(['No Low Stock alerts active. (Low Stock Tab Placeholder)']);
    lsEmpty.height = 20;
    ws1.addRow([]); ws1.addRow([]);

    // --- SECTION 7: ATTENDANCE ---
    addSectionBanner('ATTENDANCE WORKSPACE DATA', 21);
    styleColHeaderRow(ws1.addRow(['SL NO','STAFF NAME','DATE','CHECK-IN TIME','CHECK-OUT TIME','STATUS']));
    const attEmpty = ws1.addRow(['No attendance records found. (Attendance Tab Placeholder)']);
    attEmpty.height = 20;

    // Dynamic Auto-fit Column Widths across All Data Columns
    for (let c = 1; c <= 21; c++) {
      const col = ws1.getColumn(c);
      let maxLen = 0;
      col.eachCell({ includeEmpty: false }, (cell) => {
        if (!bannerRows.has(cell.row)) {
          const valStr = (cell.value !== undefined && cell.value !== null) ? cell.value.toString() : '';
          if (valStr.length > maxLen) {
            maxLen = valStr.length;
          }
        }
      });
      // Safety padding +5 characters, minimum column width of 14
      col.width = Math.max(maxLen + 5, 14);
    }

    // ═══════════════════════════════════════════════════
    // SHEET 2: CHARTS (actual chart images)
    // ═══════════════════════════════════════════════════
    const ws2 = workbook.addWorksheet('Charts', {
      views: [{ showGridLines: true }]
    });

    // Chart.js white background plugin
    const bgPlugin = {
      id: 'bgWhite',
      beforeDraw: (chart) => {
        const ctx = chart.canvas.getContext('2d');
        ctx.save();
        ctx.globalCompositeOperation = 'destination-over';
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, chart.width, chart.height);
        ctx.restore();
      }
    };

    // Hidden container for rendering charts
    const chartBox = document.createElement('div');
    chartBox.style.cssText = 'position:fixed;left:-9999px;top:-9999px;';
    document.body.appendChild(chartBox);

    // Helper: render a chart and return base64 PNG
    function renderChart(config, width = 800, height = 420) {
      return new Promise(resolve => {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        chartBox.appendChild(canvas);
        const ctx = canvas.getContext('2d');
        const chart = new Chart(ctx, {
          ...config,
          plugins: [bgPlugin, ...(config.plugins || [])],
          options: {
            ...config.options,
            animation: false,
            responsive: false,
            maintainAspectRatio: false
          }
        });
        const base64 = canvas.toDataURL('image/png').split(',')[1];
        chart.destroy();
        chartBox.removeChild(canvas);
        resolve(base64);
      });
    }

    // Build charts for each section heading
    // Chart 1: OVERALL SUMMARY — Bar chart
    const chart1 = await renderChart({
      type: 'bar',
      data: {
        labels: ['Purchase Orders (PO)', 'Work Orders (WO)', 'Inward Goods (IGR)', 'Bill/Purchase Return (BPR)'],
        datasets: [
          { label: 'Total Value (Rs)', data: [totalPoVal, 0, totalIgrVal, totalBprVal], backgroundColor: ['#1F4E79','#2E75B6','#4EA72E','#ED7D31'] },
          { label: 'Total Entries', data: [poList.length, 0, igrList.length, bprList.length], backgroundColor: ['#5B9BD5','#A5C8E1','#A5D68F','#F4B183'] }
        ]
      },
      options: { plugins: { title: { display: true, text: 'OVERALL DEPARTMENT SUMMARY', font: { size: 16, weight: 'bold' } } }, scales: { y: { beginAtZero: true } } }
    });

    // Chart 2: VALUE COMPARISON — Bar chart
    const chart2 = await renderChart({
      type: 'bar',
      data: {
        labels: ['PO Total', 'IGR Total', 'BPR Total', 'Combined Inventory'],
        datasets: [{ label: 'Value (Rs)', data: [totalPoVal, totalIgrVal, totalBprVal, totalIgrVal + totalBprVal], backgroundColor: ['#1F4E79','#4EA72E','#ED7D31','#2E75B6'] }]
      },
      options: { plugins: { title: { display: true, text: 'VALUE COMPARISON ACROSS SECTIONS', font: { size: 16, weight: 'bold' } } }, scales: { y: { beginAtZero: true } } }
    });

    // Chart 3: MATERIALS BREAKDOWN — Pie chart
    const chart3 = await renderChart({
      type: 'pie',
      data: {
        labels: ['Raw Materials', 'Consumable Items', 'Electric Materials', 'Tools'],
        datasets: [{ data: [rawMats.length, consumables.length, electricMats.length, toolsMats.length], backgroundColor: ['#1F4E79','#2E75B6','#4EA72E','#ED7D31'] }]
      },
      options: { plugins: { title: { display: true, text: 'MATERIALS REGISTRY BREAKDOWN', font: { size: 16, weight: 'bold' } }, legend: { position: 'right' } } }
    });

    // Chart 4: PO BY SUPPLIER — Horizontal bar chart
    const supplierMap = {};
    poList.forEach(po => { const s = po.supplier || 'Unknown'; supplierMap[s] = (supplierMap[s] || 0) + (parseFloat(po.total) || 0); });
    const topSuppliers = Object.entries(supplierMap).sort((a, b) => b[1] - a[1]).slice(0, 10);
    const chart4 = await renderChart({
      type: 'bar',
      data: {
        labels: topSuppliers.length > 0 ? topSuppliers.map(([s]) => s.length > 25 ? s.substring(0, 25) + '...' : s) : ['No Data'],
        datasets: [{ label: 'PO Value (Rs)', data: topSuppliers.length > 0 ? topSuppliers.map(([, v]) => v) : [0], backgroundColor: '#1F4E79' }]
      },
      options: { indexAxis: 'y', plugins: { title: { display: true, text: 'PURCHASE ORDER VALUE BY SUPPLIER', font: { size: 16, weight: 'bold' } } } }
    });

    // Chart 5: IGR BY SUPPLIER — Horizontal bar chart
    const igrSupMap = {};
    igrList.forEach(igr => { const s = igr.supplier_name || 'Unknown'; igrSupMap[s] = (igrSupMap[s] || 0) + (parseFloat(igr.invoice_value) || 0); });
    const topIgrSup = Object.entries(igrSupMap).sort((a, b) => b[1] - a[1]).slice(0, 10);
    const chart5 = await renderChart({
      type: 'bar',
      data: {
        labels: topIgrSup.length > 0 ? topIgrSup.map(([s]) => s.length > 25 ? s.substring(0, 25) + '...' : s) : ['No Data'],
        datasets: [{ label: 'IGR Invoice Value (Rs)', data: topIgrSup.length > 0 ? topIgrSup.map(([, v]) => v) : [0], backgroundColor: '#4EA72E' }]
      },
      options: { indexAxis: 'y', plugins: { title: { display: true, text: 'IGR VALUE BY SUPPLIER', font: { size: 16, weight: 'bold' } } } }
    });

    // Chart 6: MONTHLY TREND — Line chart
    const monthMap = {};
    poList.forEach(po => { const m = po.month || 'Unknown'; if (!monthMap[m]) monthMap[m] = { po: 0, igr: 0, bpr: 0 }; monthMap[m].po += parseFloat(po.total) || 0; });
    igrList.forEach(igr => { const m = igr.month || 'Unknown'; if (!monthMap[m]) monthMap[m] = { po: 0, igr: 0, bpr: 0 }; monthMap[m].igr += parseFloat(igr.invoice_value) || 0; });
    bprList.forEach(bpr => { const m = bpr.month || 'Unknown'; if (!monthMap[m]) monthMap[m] = { po: 0, igr: 0, bpr: 0 }; monthMap[m].bpr += parseFloat(bpr.invoice_value) || 0; });
    const months = Object.keys(monthMap);
    const chart6 = await renderChart({
      type: 'line',
      data: {
        labels: months.length > 0 ? months : ['No Data'],
        datasets: [
          { label: 'PO Value (Rs)', data: months.length > 0 ? months.map(m => monthMap[m].po) : [0], borderColor: '#1F4E79', backgroundColor: '#1F4E7933', fill: true, tension: 0.3 },
          { label: 'IGR Value (Rs)', data: months.length > 0 ? months.map(m => monthMap[m].igr) : [0], borderColor: '#4EA72E', backgroundColor: '#4EA72E33', fill: true, tension: 0.3 },
          { label: 'BPR Value (Rs)', data: months.length > 0 ? months.map(m => monthMap[m].bpr) : [0], borderColor: '#ED7D31', backgroundColor: '#ED7D3133', fill: true, tension: 0.3 }
        ]
      },
      options: { plugins: { title: { display: true, text: 'MONTHLY VALUE TREND', font: { size: 16, weight: 'bold' } } }, scales: { y: { beginAtZero: true } } }
    });

    // Clean up hidden container
    document.body.removeChild(chartBox);

    // Populate Sheet 2 with merged banners + chart images
    const t1 = ws2.addRow([`PURCHASE DEPARTMENT CHARTS - ${overviewBranch.toUpperCase()} BRANCH`]);
    t1.height = 30;
    ws2.mergeCells(t1.number, 1, t1.number, 12);
    t1.getCell(1).font = titleFont;
    t1.getCell(1).alignment = { horizontal: 'left', vertical: 'middle' };

    const t2 = ws2.addRow([`Generated on: ${new Date().toLocaleDateString('en-IN')} ${new Date().toLocaleTimeString('en-IN')}`]);
    t2.height = 18;
    t2.getCell(1).font = dateFont;
    ws2.addRow([]);

    const allCharts = [
      { title: 'OVERALL DEPARTMENT SUMMARY', base64: chart1 },
      { title: 'VALUE COMPARISON ACROSS SECTIONS', base64: chart2 },
      { title: 'MATERIALS REGISTRY BREAKDOWN', base64: chart3 },
      { title: 'PURCHASE ORDER VALUE BY SUPPLIER', base64: chart4 },
      { title: 'IGR VALUE BY SUPPLIER', base64: chart5 },
      { title: 'MONTHLY VALUE TREND', base64: chart6 }
    ];

    let curRow = 4;
    for (const ch of allCharts) {
      // Add merged highlighted heading banner
      const headRow = ws2.getRow(curRow);
      headRow.height = 28;
      ws2.mergeCells(curRow, 1, curRow, 12);
      const hCell = headRow.getCell(1);
      hCell.value = ch.title;
      hCell.font = headingFont;
      hCell.fill = headingFill;
      hCell.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
      headRow.commit();
      curRow++;

      // Embed chart image
      const imgId = workbook.addImage({ base64: ch.base64, extension: 'png' });
      ws2.addImage(imgId, {
        tl: { col: 0, row: curRow - 1 },
        ext: { width: 780, height: 410 }
      });
      curRow += 23; // Skip rows to space out next chart
    }

    // Set Sheet 2 column widths
    for (let c = 1; c <= 12; c++) ws2.getColumn(c).width = 16;

    // ═══════════════════════════════════════════════════
    // SHEET 3: SCORE (Financial Summary & Scorecard)
    // ═══════════════════════════════════════════════════
    const ws3 = workbook.addWorksheet('Score', {
      views: [{ showGridLines: true }]
    });

    const scoreBannerRows = new Set();

    function addScoreBanner(title, colSpan = 9) {
      const row = ws3.addRow([title]);
      row.height = 28;
      const rowNum = row.number;
      scoreBannerRows.add(rowNum);
      ws3.mergeCells(rowNum, 1, rowNum, colSpan);
      const cell = row.getCell(1);
      cell.font = headingFont;
      cell.fill = headingFill;
      cell.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
      return row;
    }

    function styleScoreHeaderRow(row) {
      row.height = 24;
      row.eachCell({ includeEmpty: false }, cell => {
        cell.font = colHdrFont;
        cell.fill = colHdrFill;
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
        cell.border = colHdrBorder;
      });
    }

    function styleScoreDataRow(row, isTotal = false, bgColor = null, fontColor = null) {
      row.height = 22;
      row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
        cell.alignment = { 
          vertical: 'middle', 
          horizontal: colNumber === 1 ? 'left' : (colNumber === 2 ? 'center' : 'right') 
        };
        if (isTotal) {
          cell.font = { bold: true, size: 10.5, color: fontColor ? { argb: fontColor } : { argb: 'FF1F4E79' } };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgColor || 'FFD9E1F2' } };
          cell.border = {
            top: { style: 'thin', color: { argb: 'FF1F4E79' } },
            bottom: { style: 'double', color: { argb: 'FF1F4E79' } },
            left: { style: 'thin', color: { argb: 'FFE0E8F0' } },
            right: { style: 'thin', color: { argb: 'FFE0E8F0' } }
          };
        } else if (bgColor) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgColor } };
          cell.font = { bold: isTotal, size: 10, color: fontColor ? { argb: fontColor } : { argb: 'FF000000' } };
          cell.border = {
            top: { style: 'thin', color: { argb: 'FFE0E8F0' } },
            bottom: { style: 'thin', color: { argb: 'FFE0E8F0' } },
            left: { style: 'thin', color: { argb: 'FFE0E8F0' } },
            right: { style: 'thin', color: { argb: 'FFE0E8F0' } }
          };
        } else {
          cell.border = {
            top: { style: 'thin', color: { argb: 'FFE8EEF3' } },
            bottom: { style: 'thin', color: { argb: 'FFE8EEF3' } },
            left: { style: 'thin', color: { argb: 'FFE8EEF3' } },
            right: { style: 'thin', color: { argb: 'FFE8EEF3' } }
          };
        }
      });
    }

    // Sheet 3 Title
    const s1 = ws3.addRow([`PURCHASE DEPARTMENT FINANCIAL SCORECARD - ${overviewBranch.toUpperCase()} BRANCH`]);
    s1.height = 30;
    scoreBannerRows.add(s1.number);
    ws3.mergeCells(s1.number, 1, s1.number, 9);
    s1.getCell(1).font = titleFont;
    s1.getCell(1).alignment = { horizontal: 'left', vertical: 'middle' };

    const s2 = ws3.addRow([genText]);
    s2.height = 18;
    scoreBannerRows.add(s2.number);
    s2.getCell(1).font = dateFont;
    ws3.addRow([]);

    // --- FINANCIAL METRICS CALCULATION ---
    // 1. PO Calculations
    let poTotalCount = poList.length;
    let poTotalBasic = 0, poTotalCgst = 0, poTotalSgst = 0, poTotalIgst = 0, poTotalTrans = 0, poTotalGrand = 0;

    let poAppCount = 0, poAppBasic = 0, poAppCgst = 0, poAppSgst = 0, poAppIgst = 0, poAppTrans = 0, poAppGrand = 0;
    let poRejCount = 0, poRejBasic = 0, poRejCgst = 0, poRejSgst = 0, poRejIgst = 0, poRejTrans = 0, poRejGrand = 0;
    let poPenCount = 0, poPenBasic = 0, poPenCgst = 0, poPenSgst = 0, poPenIgst = 0, poPenTrans = 0, poPenGrand = 0;

    poList.forEach(item => {
      const b = parseFloat(item.basic) || 0;
      const c = parseFloat(item.cgst) || 0;
      const s = parseFloat(item.sgst) || 0;
      const i = parseFloat(item.igst) || 0;
      const t = parseFloat(item.trans_as_invoice) || 0;
      const g = parseFloat(item.total) || (b + c + s + i + t);
      const st = (item.moderation_status || 'approved').toLowerCase();

      poTotalBasic += b; poTotalCgst += c; poTotalSgst += s; poTotalIgst += i; poTotalTrans += t; poTotalGrand += g;

      if (st === 'approved') {
        poAppCount++; poAppBasic += b; poAppCgst += c; poAppSgst += s; poAppIgst += i; poAppTrans += t; poAppGrand += g;
      } else if (st === 'rejected') {
        poRejCount++; poRejBasic += b; poRejCgst += c; poRejSgst += s; poRejIgst += i; poRejTrans += t; poRejGrand += g;
      } else {
        poPenCount++; poPenBasic += b; poPenCgst += c; poPenSgst += s; poPenIgst += i; poPenTrans += t; poPenGrand += g;
      }
    });

    const poTotalGst = poTotalCgst + poTotalSgst + poTotalIgst;
    const poAppGst = poAppCgst + poAppSgst + poAppIgst;
    const poRejGst = poRejCgst + poRejSgst + poRejIgst;
    const poPenGst = poPenCgst + poPenSgst + poPenIgst;

    // 2. IGR Calculations
    let igrCount = igrList.length;
    let igrMatVal = 0, igrTrans = 0, igrLabour = 0, igrTaxable = 0, igrCgst = 0, igrSgst = 0, igrIgst = 0, igrInvoiceVal = 0;
    igrList.forEach(item => {
      igrMatVal += (parseFloat(item.material_value) || 0);
      igrTrans += (parseFloat(item.transport) || 0);
      igrLabour += (parseFloat(item.labour_charges) || 0);
      igrTaxable += (parseFloat(item.taxable_value) || 0);
      igrCgst += (parseFloat(item.cgst) || 0);
      igrSgst += (parseFloat(item.sgst) || 0);
      igrIgst += (parseFloat(item.igst) || 0);
      igrInvoiceVal += (parseFloat(item.invoice_value) || 0);
    });
    const igrTotalGst = igrCgst + igrSgst + igrIgst;

    // 3. BPR Calculations
    let bprCount = bprList.length;
    let bprMatVal = 0, bprTrans = 0, bprLabour = 0, bprTaxable = 0, bprCgst = 0, bprSgst = 0, bprIgst = 0, bprInvoiceVal = 0;
    bprList.forEach(item => {
      bprMatVal += (parseFloat(item.material_value) || 0);
      bprTrans += (parseFloat(item.transport) || 0);
      bprLabour += (parseFloat(item.labour_charges) || 0);
      bprTaxable += (parseFloat(item.taxable_value) || 0);
      bprCgst += (parseFloat(item.cgst) || 0);
      bprSgst += (parseFloat(item.sgst) || 0);
      bprIgst += (parseFloat(item.igst) || 0);
      bprInvoiceVal += (parseFloat(item.invoice_value) || 0);
    });
    const bprTotalGst = bprCgst + bprSgst + bprIgst;

    // 4. Net Valuation Calculations
    const netMatVal = igrMatVal - bprMatVal;
    const netTaxableVal = igrTaxable - bprTaxable;
    const netGstVal = igrTotalGst - bprTotalGst;
    const netInvoiceVal = igrInvoiceVal - bprInvoiceVal;

    // Helper for formatting INR Currency strings
    const fmt = (v) => Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const pct = (v, tot) => tot > 0 ? ((v / tot) * 100).toFixed(1) + '%' : '0.0%';

    // ─── 1. PO TAB FINANCIAL SCORE & COMPARISON (TOTAL vs ACCEPTED vs REJECTED) ───
    addScoreBanner('1. PURCHASE ORDER (PO) FINANCIAL SCORE & STATUS COMPARISON', 9);
    const poScoreHeaders = ['PO STATUS CATEGORY', 'COUNT', 'BASIC VALUE (Rs)', 'CGST (Rs)', 'SGST (Rs)', 'IGST (Rs)', 'TOTAL GST (Rs)', 'TRANSPORT (Rs)', 'GRAND TOTAL (Rs)'];
    styleScoreHeaderRow(ws3.addRow(poScoreHeaders));

    // Accepted Row (Light Green highlight)
    const rApp = ws3.addRow([
      'ACCEPTED / APPROVED POs', poAppCount, fmt(poAppBasic), fmt(poAppCgst), fmt(poAppSgst), fmt(poAppIgst), fmt(poAppGst), fmt(poAppTrans), fmt(poAppGrand)
    ]);
    styleScoreDataRow(rApp, false, 'FFE2EFDA', 'FF276A3C');

    // Rejected Row (Light Red highlight)
    const rRej = ws3.addRow([
      'REJECTED POs', poRejCount, fmt(poRejBasic), fmt(poRejCgst), fmt(poRejSgst), fmt(poRejIgst), fmt(poRejGst), fmt(poRejTrans), fmt(poRejGrand)
    ]);
    styleScoreDataRow(rRej, false, 'FFFCE4D6', 'FFC65911');

    // Pending / Revision Row (Light Yellow highlight)
    const rPen = ws3.addRow([
      'PENDING / REVISION POs', poPenCount, fmt(poPenBasic), fmt(poPenCgst), fmt(poPenSgst), fmt(poPenIgst), fmt(poPenGst), fmt(poPenTrans), fmt(poPenGrand)
    ]);
    styleScoreDataRow(rPen, false, 'FFFFF2CC', 'FF806000');

    // Total PO Row (Bold Navy)
    const rPoTot = ws3.addRow([
      'TOTAL PURCHASE ORDERS (ALL)', poTotalCount, fmt(poTotalBasic), fmt(poTotalCgst), fmt(poTotalSgst), fmt(poTotalIgst), fmt(poTotalGst), fmt(poTotalTrans), fmt(poTotalGrand)
    ]);
    styleScoreDataRow(rPoTot, true, 'FFD9E1F2', 'FF1F4E79');

    // Percentage Share Row
    const rPoPct = ws3.addRow([
      'SHARE OF TOTAL PO VALUE (%)',
      '100%',
      pct(poTotalBasic, poTotalBasic),
      '-', '-', '-',
      pct(poTotalGst, poTotalGst),
      pct(poTotalTrans, poTotalTrans),
      `Approved: ${pct(poAppGrand, poTotalGrand)} | Rejected: ${pct(poRejGrand, poTotalGrand)}`
    ]);
    styleScoreDataRow(rPoPct, false, 'FFF2F2F2');
    ws3.addRow([]);

    // ─── 2. INVENTORY TAB FINANCIAL SCORES (IGR & BPR) ───
    addScoreBanner('2. INVENTORY INWARD (IGR) & BILL/RETURN (BPR) FINANCIAL SCORE', 9);
    const invScoreHeaders = ['INVENTORY MODULE', 'COUNT', 'MATERIAL VAL (Rs)', 'TRANSPORT (Rs)', 'LABOUR (Rs)', 'TAXABLE VAL (Rs)', 'TOTAL GST (Rs)', 'NET ADJUSTMENTS', 'INVOICE TOTAL (Rs)'];
    styleScoreHeaderRow(ws3.addRow(invScoreHeaders));

    const rIgr = ws3.addRow([
      'INWARD GOODS RECEIPT (IGR)', igrCount, fmt(igrMatVal), fmt(igrTrans), fmt(igrLabour), fmt(igrTaxable), fmt(igrTotalGst), `CGST: ${fmt(igrCgst)} | SGST: ${fmt(igrSgst)}`, fmt(igrInvoiceVal)
    ]);
    styleScoreDataRow(rIgr, false, 'FFE2EFDA');

    const rBpr = ws3.addRow([
      'BILL / PURCHASE RETURN (BPR)', bprCount, fmt(bprMatVal), fmt(bprTrans), fmt(bprLabour), fmt(bprTaxable), fmt(bprTotalGst), `CGST: ${fmt(bprCgst)} | SGST: ${fmt(bprSgst)}`, fmt(bprInvoiceVal)
    ]);
    styleScoreDataRow(rBpr, false, 'FFFCE4D6');

    const rNetInv = ws3.addRow([
      'NET INVENTORY INWARD (IGR - BPR)', igrCount - bprCount, fmt(netMatVal), fmt(igrTrans - bprTrans), fmt(igrLabour - bprLabour), fmt(netTaxableVal), fmt(netGstVal), `IGST: ${fmt(igrIgst - bprIgst)}`, fmt(netInvoiceVal)
    ]);
    styleScoreDataRow(rNetInv, true, 'FFD9E1F2', 'FF1F4E79');
    ws3.addRow([]);

    // ─── 3. EXECUTIVE FINANCIAL MASTER SCORECARD ───
    addScoreBanner('3. CONSOLIDATED DEPARTMENT FINANCIAL MASTER SCORECARD', 9);
    const execHeaders = ['DEPARTMENT TAB / WORKSPACE', 'RECORD COUNT', 'BASIC / TAXABLE VAL (Rs)', 'TOTAL TAXES / GST (Rs)', 'TRANSPORT / OTHER (Rs)', 'TOTAL FINANCIAL VALUE (Rs)', '% OF COMMITTED PO', 'FINANCIAL STATUS', 'REMARKS'];
    styleScoreHeaderRow(ws3.addRow(execHeaders));

    const rowEx1 = ws3.addRow([
      'PO Workspace — Total Ordered', poTotalCount, fmt(poTotalBasic), fmt(poTotalGst), fmt(poTotalTrans), fmt(poTotalGrand), '100.0%', 'ORDERED', 'Gross purchase orders issued'
    ]);
    styleScoreDataRow(rowEx1, false, 'FFF2F2F2');

    const rowEx2 = ws3.addRow([
      'PO Workspace — Accepted / Approved', poAppCount, fmt(poAppBasic), fmt(poAppGst), fmt(poAppTrans), fmt(poAppGrand), pct(poAppGrand, poTotalGrand), 'APPROVED', 'Active approved orders for delivery'
    ]);
    styleScoreDataRow(rowEx2, false, 'FFE2EFDA', 'FF276A3C');

    const rowEx3 = ws3.addRow([
      'PO Workspace — Rejected', poRejCount, fmt(poRejBasic), fmt(poRejGst), fmt(poRejTrans), fmt(poRejGrand), pct(poRejGrand, poTotalGrand), 'REJECTED', 'Cancelled or disapproved orders'
    ]);
    styleScoreDataRow(rowEx3, false, 'FFFCE4D6', 'FFC65911');

    const rowEx4 = ws3.addRow([
      'Inward Goods Receipt (IGR)', igrCount, fmt(igrTaxable), fmt(igrTotalGst), fmt(igrTrans + igrLabour), fmt(igrInvoiceVal), pct(igrInvoiceVal, poTotalGrand), 'RECEIVED', 'Materials received at warehouse'
    ]);
    styleScoreDataRow(rowEx4, false);

    const rowEx5 = ws3.addRow([
      'Bill / Purchase Return (BPR)', bprCount, fmt(bprTaxable), fmt(bprTotalGst), fmt(bprTrans + bprLabour), fmt(bprInvoiceVal), pct(bprInvoiceVal, poTotalGrand), 'RETURNED', 'Materials returned / contractor billing'
    ]);
    styleScoreDataRow(rowEx5, false);

    const rowEx6 = ws3.addRow([
      'Net Inward Inventory (IGR - BPR)', igrCount - bprCount, fmt(netTaxableVal), fmt(netGstVal), fmt((igrTrans + igrLabour) - (bprTrans + bprLabour)), fmt(netInvoiceVal), pct(netInvoiceVal, poTotalGrand), 'NET STORED', 'Real procurement addition to branch'
    ]);
    styleScoreDataRow(rowEx6, true, 'FFD9E1F2', 'FF1F4E79');
    ws3.addRow([]);

    // ─── 4. CATALOG & INVENTORY ITEMS COUNT SCORE ───
    addScoreBanner('4. MATERIALS CATALOG & REQUISITION COUNTS', 9);
    styleScoreHeaderRow(ws3.addRow(['MATERIAL CATEGORY', 'REGISTERED ITEMS', 'TOTAL QUANTITY ON HAND', 'STATUS', 'REMARKS', '', '', '', '']));

    const rMat1 = ws3.addRow(['Raw Materials Registry', rawMats.length, rawMats.reduce((a, x) => a + (parseFloat(x.qty) || 0), 0), 'ACTIVE', 'Standard raw materials catalog', '', '', '', '']);
    styleScoreDataRow(rMat1);
    const rMat2 = ws3.addRow(['Consumable Items Registry', consumables.length, consumables.reduce((a, x) => a + (parseFloat(x.qty) || 0), 0), 'ACTIVE', 'Factory consumable items', '', '', '', '']);
    styleScoreDataRow(rMat2);
    const rMat3 = ws3.addRow(['Electric Materials Registry', electricMats.length, electricMats.reduce((a, x) => a + (parseFloat(x.qty) || 0), 0), 'ACTIVE', 'Electrical parts and components', '', '', '', '']);
    styleScoreDataRow(rMat3);
    const rMat4 = ws3.addRow(['Tools Registry', toolsMats.length, toolsMats.reduce((a, x) => a + (parseFloat(x.qty) || 0), 0), 'ACTIVE', 'Plant and tooling inventory', '', '', '', '']);
    styleScoreDataRow(rMat4);
    const rMatTot = ws3.addRow(['TOTAL MATERIALS REGISTERED', totalMaterials, totalMaterials > 0 ? '-' : '0', 'STOCKED', 'Full item catalog across 4 categories', '', '', '', '']);
    styleScoreDataRow(rMatTot, true, 'FFD9E1F2', 'FF1F4E79');

    // Auto-fit Column Widths for Sheet 3
    for (let c = 1; c <= 9; c++) {
      const col = ws3.getColumn(c);
      let maxLen = 0;
      col.eachCell({ includeEmpty: false }, (cell) => {
        if (!scoreBannerRows.has(cell.row)) {
          const valStr = (cell.value !== undefined && cell.value !== null) ? cell.value.toString() : '';
          if (valStr.length > maxLen) {
            maxLen = valStr.length;
          }
        }
      });
      col.width = Math.max(maxLen + 4, 18);
    }

    // 6. Generate file and trigger download
    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.style.display = 'none';
    const dateSuffix = (fromDate || toDate) ? `_${fromDate || 'start'}_to_${toDate || 'present'}` : '';
    const filename = `purchase_summary_${overviewBranch}${dateSuffix}_${new Date().toISOString().split('T')[0]}.xlsx`;
    document.body.appendChild(a);
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => {
      if (a.parentNode) document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 60000);

    showToast('Summary downloaded successfully!', 'success');
  } catch (err) {
    console.error('Error generating Excel summary:', err);
    showToast('Failed to export purchase Excel report: ' + err.message, 'error');
  }
}

async function renderPurchaseOverview(container, overviewBranch) {
  let activeMonth = overviewActiveMonth || CURRENT_REALTIME_MONTH;
  let activeYear = overviewActiveYear || CURRENT_REALTIME_YEAR;
  let activeFrom = '';
  let activeTo = '';

  container.innerHTML = `
    <!-- Date Range & Month/Year Export -->
    <div class="card" style="margin-bottom:24px;">
      <div class="card-header"><h4>📥 Export Purchase Data — ${capitalize(overviewBranch)} Branch</h4></div>
      <div class="card-body">
        <div class="download-controls" style="display:flex; align-items:flex-end; gap:16px; flex-wrap:wrap;">
          <div class="form-group" style="margin-bottom:0;">
            <label class="form-label" style="font-weight:600; font-size:0.82rem; margin-bottom:4px; display:block;">📅 Month</label>
            <select id="purchase-overview-month" class="form-select" style="width:auto; min-width:140px; padding:6px 10px; font-size:0.85rem;">
              <option value="all">All Months</option>
              <option value="January">January</option>
              <option value="February">February</option>
              <option value="March">March</option>
              <option value="April">April</option>
              <option value="May">May</option>
              <option value="June">June</option>
              <option value="July">July</option>
              <option value="August">August</option>
              <option value="September">September</option>
              <option value="October">October</option>
              <option value="November">November</option>
              <option value="December">December</option>
            </select>
          </div>
          <div class="form-group" style="margin-bottom:0;">
            <label class="form-label" style="font-weight:600; font-size:0.82rem; margin-bottom:4px; display:block;">📅 Year</label>
            <select id="purchase-overview-year" class="form-select" style="width:auto; min-width:120px; padding:6px 10px; font-size:0.85rem;">
              <option value="all">All Years</option>
              <option value="2024">2024</option>
              <option value="2025">2025</option>
              <option value="2026">2026</option>
              <option value="2027">2027</option>
              <option value="2028">2028</option>
              <option value="2029">2029</option>
              <option value="2030">2030</option>
              <option value="2031">2031</option>
              <option value="2032">2032</option>
              <option value="2033">2033</option>
              <option value="2034">2034</option>
              <option value="2035">2035</option>
              <option value="2036">2036</option>
              <option value="2037">2037</option>
              <option value="2038">2038</option>
              <option value="2039">2039</option>
              <option value="2040">2040</option>
              <option value="2041">2041</option>
              <option value="2042">2042</option>
              <option value="2043">2043</option>
              <option value="2044">2044</option>
              <option value="2045">2045</option>
              <option value="2046">2046</option>
              <option value="2047">2047</option>
              <option value="2048">2048</option>
              <option value="2049">2049</option>
              <option value="2050">2050</option>
              <option value="2051">2051</option>
              <option value="2052">2052</option>
              <option value="2053">2053</option>
              <option value="2054">2054</option>
              <option value="2055">2055</option>
              <option value="2056">2056</option>
              <option value="2057">2057</option>
              <option value="2058">2058</option>
              <option value="2059">2059</option>
              <option value="2060">2060</option>
              <option value="2061">2061</option>
              <option value="2062">2062</option>
              <option value="2063">2063</option>
              <option value="2064">2064</option>
              <option value="2065">2065</option>
              <option value="2066">2066</option>
              <option value="2067">2067</option>
              <option value="2068">2068</option>
              <option value="2069">2069</option>
              <option value="2070">2070</option>
              <option value="2071">2071</option>
              <option value="2072">2072</option>
              <option value="2073">2073</option>
              <option value="2074">2074</option>
              <option value="2075">2075</option>
            </select>
          </div>
          <div class="form-group" style="margin-bottom:0;">
            <label class="form-label" style="font-weight:600; font-size:0.82rem; margin-bottom:4px; display:block;">📅 From Date</label>
            <input type="date" id="purchase-export-from" class="form-input" style="width:auto; min-width:140px; padding:6px 10px; font-size:0.85rem;">
          </div>
          <div class="form-group" style="margin-bottom:0;">
            <label class="form-label" style="font-weight:600; font-size:0.82rem; margin-bottom:4px; display:block;">📅 To Date</label>
            <input type="date" id="purchase-export-to" class="form-input" style="width:auto; min-width:140px; padding:6px 10px; font-size:0.85rem;">
          </div>
          <div class="form-group" style="margin-bottom:0; display:flex; gap:8px;">
            <button class="btn btn-primary" id="purchase-export-excel-btn" style="display:flex; align-items:center; gap:8px; padding:7px 16px;">
              <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"/></svg>
              Download Purchase Summary (.xlsx)
            </button>
            <button class="btn btn-outline" id="purchase-export-reset-btn" type="button" title="Reset date filters" style="padding:7px 12px; font-size:0.82rem;">
              Reset
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Stats Container -->
    <div id="purchase-overview-stats-container" style="display:flex; flex-direction:column; gap:24px;">
      <div style="text-align:center; padding:24px;"><span class="spinner"></span> Loading all tabs stats...</div>
    </div>
  `;

  const MONTH_NAMES_LIST = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function getEntryMonth(x) {
    if (x.month && MONTH_NAMES_LIST.includes(x.month)) return x.month;
    const dateStr = x.date || x.po_date || x.created_at;
    if (dateStr) {
      const d = new Date(dateStr);
      if (!isNaN(d.getTime())) return MONTH_NAMES_LIST[d.getMonth()];
    }
    return MONTH_NAMES_LIST[new Date().getMonth()];
  }
  function getEntryYear(x) {
    if (x.year) return String(x.year);
    const dateStr = x.date || x.po_date || x.created_at;
    if (dateStr) {
      const d = new Date(dateStr);
      if (!isNaN(d.getTime())) return String(d.getFullYear());
    }
    return String(new Date().getFullYear());
  }

  function filterEntry(x) {
    if (activeMonth !== 'all') {
      const m = getEntryMonth(x);
      if (m.toLowerCase() !== activeMonth.toLowerCase()) return false;
    }
    if (activeYear !== 'all') {
      const y = getEntryYear(x);
      if (y !== String(activeYear)) return false;
    }
    if (!activeFrom && !activeTo) return true;
    const dateStr = x.date || x.po_date || x.created_at;
    if (!dateStr) return true;
    const d = dateStr.split('T')[0];
    if (activeFrom && d < activeFrom) return false;
    if (activeTo && d > activeTo) return false;
    return true;
  }

  async function loadAndDisplayPurchase() {
    const statsContainer = document.getElementById('purchase-overview-stats-container');
    if (!statsContainer) return;
    statsContainer.innerHTML = `<div style="text-align:center; padding:24px;"><span class="spinner"></span> Loading all tabs stats...</div>`;

    try {
      const [resPo, resIgr, resBpr, resMat] = await Promise.all([
        apiFetch(`/purchase/po?branch=${overviewBranch}`),
        apiFetch(`/purchase/igr?branch=${overviewBranch}`),
        apiFetch(`/purchase/bpr?branch=${overviewBranch}`),
        apiFetch(`/purchase/materials?branch=${overviewBranch}`)
      ]);

      const rawPoData = (resPo && resPo.ok) ? await resPo.json() : [];
      const rawIgrData = (resIgr && resIgr.ok) ? await resIgr.json() : [];
      const rawBprData = (resBpr && resBpr.ok) ? await resBpr.json() : [];
      const matData = (resMat && resMat.ok) ? await resMat.json() : { raw_materials: [], consumable_items: [], electric_materials: [], tools: [] };

      const poData = rawPoData.filter(filterEntry);
      const igrData = rawIgrData.filter(filterEntry);
      const bprData = rawBprData.filter(filterEntry);

      const totalPoVal = poData.reduce((acc, x) => acc + (parseFloat(x.total) || 0), 0);
      const totalIgrVal = igrData.reduce((acc, x) => acc + (parseFloat(x.invoice_value) || 0), 0);
      const totalBprVal = bprData.reduce((acc, x) => acc + (parseFloat(x.invoice_value) || 0), 0);

      const totalMaterials = 
        (matData.raw_materials ? matData.raw_materials.length : 0) +
        (matData.consumable_items ? matData.consumable_items.length : 0) +
        (matData.electric_materials ? matData.electric_materials.length : 0) +
        (matData.tools ? matData.tools.length : 0);

      statsContainer.innerHTML = `
        <!-- Section 1: Orders (PO & WO) -->
        <div class="overview-group">
          <h4 style="font-size:0.95rem; font-weight:700; color:var(--text-second); margin:0 0 12px 0; display:flex; align-items:center; gap:8px; border-bottom:1px solid var(--border-light); padding-bottom:6px;">
            <span>📑</span> Orders (PO &amp; WO)
          </h4>
          <div class="overview-stats">
            <div class="stat-card">
              <div class="stat-card-label">📑 PO Total Entries</div>
              <div class="stat-card-value">${poData.length}</div>
            </div>
            <div class="stat-card">
              <div class="stat-card-label">📑 PO Total Value</div>
              <div class="stat-card-value" style="color:var(--primary); font-size:1.15rem;">₹${totalPoVal.toLocaleString('en-IN', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</div>
            </div>
            <div class="stat-card">
              <div class="stat-card-label">🛠️ WO Total Entries</div>
              <div class="stat-card-value" style="color:var(--text-muted);">0</div>
              <div class="stat-card-sub">(WO Tab Placeholder)</div>
            </div>
          </div>
        </div>

        <!-- Section 2: Inventory Workspace (IGR & BPR) -->
        <div class="overview-group" style="margin-top:8px;">
          <h4 style="font-size:0.95rem; font-weight:700; color:var(--text-second); margin:0 0 12px 0; display:flex; align-items:center; gap:8px; border-bottom:1px solid var(--border-light); padding-bottom:6px;">
            <span>📦</span> Inventory Workspace (IGR &amp; BPR)
          </h4>
          <div class="overview-stats">
            <div class="stat-card">
              <div class="stat-card-label">📥 IGR Total Entries</div>
              <div class="stat-card-value">${igrData.length}</div>
            </div>
            <div class="stat-card">
              <div class="stat-card-label">📥 IGR Total Value</div>
              <div class="stat-card-value" style="color:var(--primary); font-size:1.15rem;">₹${totalIgrVal.toLocaleString('en-IN', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</div>
            </div>
            <div class="stat-card">
              <div class="stat-card-label">🔄 BPR Total Entries</div>
              <div class="stat-card-value">${bprData.length}</div>
            </div>
            <div class="stat-card">
              <div class="stat-card-label">🔄 BPR Total Value</div>
              <div class="stat-card-value" style="color:var(--accent); font-size:1.15rem;">₹${totalBprVal.toLocaleString('en-IN', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</div>
            </div>
            <div class="stat-card">
              <div class="stat-card-label">📦 Combined Total</div>
              <div class="stat-card-value" style="color:var(--success); font-size:1.15rem;">₹${(totalIgrVal + totalBprVal).toLocaleString('en-IN', {minimumFractionDigits: 2, maximumFractionDigits: 2})}</div>
            </div>
          </div>
        </div>

        <!-- Section 3: Operations & Registries -->
        <div class="overview-group" style="margin-top:8px;">
          <h4 style="font-size:0.95rem; font-weight:700; color:var(--text-second); margin:0 0 12px 0; display:flex; align-items:center; gap:8px; border-bottom:1px solid var(--border-light); padding-bottom:6px;">
            <span>⚙️</span> Operations &amp; Registries
          </h4>
          <div class="overview-stats">
            <div class="stat-card">
              <div class="stat-card-label">🧱 Materials Registered</div>
              <div class="stat-card-value">${totalMaterials}</div>
              <div class="stat-card-sub">(Total Seeded Items)</div>
            </div>
            <div class="stat-card">
              <div class="stat-card-label">⚠️ Low Stock Alerts</div>
              <div class="stat-card-value" style="color:var(--text-muted);">0</div>
              <div class="stat-card-sub">(Low Stock Placeholder)</div>
            </div>
            <div class="stat-card">
              <div class="stat-card-label">🕒 Attendance Check-Ins</div>
              <div class="stat-card-value" style="color:var(--text-muted);">0</div>
              <div class="stat-card-sub">(Attendance Placeholder)</div>
            </div>
          </div>
        </div>

        <!-- Section 4: Live Interactive Charts -->
        <div class="overview-group" style="margin-top:16px;">
          <h4 style="font-size:0.95rem; font-weight:700; color:var(--text-second); margin:0 0 16px 0; display:flex; align-items:center; justify-content:space-between; border-bottom:1px solid var(--border-light); padding-bottom:6px;">
            <span style="display:flex; align-items:center; gap:8px;">📊 Real-time Visual Charts</span>
            <span style="font-size:0.75rem; color:var(--success); font-weight:600; background:rgba(34,197,94,0.1); padding:2px 8px; border-radius:12px;">● Live Synced</span>
          </h4>
          <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(360px, 1fr)); gap:20px;">
            <div class="card" style="padding:16px; min-height:280px;">
              <h5 style="font-size:0.85rem; font-weight:700; color:var(--text-primary); margin:0 0 12px 0;">💰 Module Value Distribution</h5>
              <div style="position:relative; height:220px;"><canvas id="live-chart-values"></canvas></div>
            </div>
            <div class="card" style="padding:16px; min-height:280px;">
              <h5 style="font-size:0.85rem; font-weight:700; color:var(--text-primary); margin:0 0 12px 0;">🧱 Materials Category Breakdown</h5>
              <div style="position:relative; height:220px;"><canvas id="live-chart-materials"></canvas></div>
            </div>
            <div class="card" style="padding:16px; min-height:280px;">
              <h5 style="font-size:0.85rem; font-weight:700; color:var(--text-primary); margin:0 0 12px 0;">🏢 PO Value by Top Suppliers</h5>
              <div style="position:relative; height:220px;"><canvas id="live-chart-suppliers"></canvas></div>
            </div>
            <div class="card" style="padding:16px; min-height:280px;">
              <h5 style="font-size:0.85rem; font-weight:700; color:var(--text-primary); margin:0 0 12px 0;">📈 Monthly Value Trajectory</h5>
              <div style="position:relative; height:220px;"><canvas id="live-chart-monthly"></canvas></div>
            </div>
          </div>
        </div>
      `;

      // Ensure Chart.js is loaded for real-time web rendering
      if (typeof Chart === 'undefined') {
        await new Promise((resolve, reject) => {
          const s = document.createElement('script');
          s.src = 'https://cdn.jsdelivr.net/npm/chart.js@4.4.4/dist/chart.umd.min.js';
          s.onload = resolve;
          s.onerror = reject;
          document.head.appendChild(s);
        });
      }

      // Chart 1: Value breakdown across modules (Bar)
      const ctxVal = document.getElementById('live-chart-values')?.getContext('2d');
      if (ctxVal) {
        new Chart(ctxVal, {
          type: 'bar',
          data: {
            labels: ['PO Orders', 'Work Orders', 'IGR Inward', 'BPR Returns'],
            datasets: [{
              label: 'Total Value (₹)',
              data: [totalPoVal, 0, totalIgrVal, totalBprVal],
              backgroundColor: ['#1F4E79', '#5B9BD5', '#4EA72E', '#ED7D31'],
              borderRadius: 6
            }]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: { y: { beginAtZero: true } }
          }
        });
      }

      // Chart 2: Materials count (Doughnut)
      const ctxMat = document.getElementById('live-chart-materials')?.getContext('2d');
      if (ctxMat) {
        new Chart(ctxMat, {
          type: 'doughnut',
          data: {
            labels: ['Raw Materials', 'Consumable Items', 'Electric Materials', 'Tools'],
            datasets: [{
              data: [
                matData.raw_materials?.length || 0,
                matData.consumable_items?.length || 0,
                matData.electric_materials?.length || 0,
                matData.tools?.length || 0
              ],
              backgroundColor: ['#1F4E79', '#2E75B6', '#4EA72E', '#ED7D31']
            }]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { position: 'right' } }
          }
        });
      }

      // Chart 3: Top Suppliers by PO Value (Horizontal Bar)
      const ctxSup = document.getElementById('live-chart-suppliers')?.getContext('2d');
      if (ctxSup) {
        const supMap = {};
        poData.forEach(po => {
          const s = po.supplier || 'Unknown';
          supMap[s] = (supMap[s] || 0) + (parseFloat(po.total) || 0);
        });
        const topSup = Object.entries(supMap).sort((a, b) => b[1] - a[1]).slice(0, 5);
        new Chart(ctxSup, {
          type: 'bar',
          data: {
            labels: topSup.length > 0 ? topSup.map(([s]) => s.length > 15 ? s.substring(0, 15) + '...' : s) : ['No Data'],
            datasets: [{
              label: 'PO Value (₹)',
              data: topSup.length > 0 ? topSup.map(([, v]) => v) : [0],
              backgroundColor: '#1F4E79',
              borderRadius: 6
            }]
          },
          options: {
            indexAxis: 'y',
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: { x: { beginAtZero: true } }
          }
        });
      }

      // Chart 4: Monthly PO Trends (Line)
      const ctxMon = document.getElementById('live-chart-monthly')?.getContext('2d');
      if (ctxMon) {
        const monthMap = {};
        poData.forEach(po => {
          const m = po.date ? new Date(po.date).toLocaleString('en-IN', { month: 'short', year: 'numeric' }) : 'Unknown';
          monthMap[m] = (monthMap[m] || 0) + (parseFloat(po.total) || 0);
        });
        const months = Object.keys(monthMap);
        new Chart(ctxMon, {
          type: 'line',
          data: {
            labels: months.length > 0 ? months : ['No Data'],
            datasets: [{
              label: 'PO Value (₹)',
              data: months.length > 0 ? months.map(m => monthMap[m]) : [0],
              borderColor: '#1F4E79',
              backgroundColor: 'rgba(31,78,121,0.1)',
              fill: true,
              tension: 0.3
            }]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: { y: { beginAtZero: true } }
          }
        });
      }
    } catch (e) {
      console.error('Error rendering purchase overview stats:', e);
    }
  }

  const mSelect = document.getElementById('purchase-overview-month');
  const ySelect = document.getElementById('purchase-overview-year');
  if (mSelect) mSelect.value = activeMonth;
  if (ySelect) ySelect.value = activeYear;

  mSelect?.addEventListener('change', (e) => {
    activeMonth = e.target.value;
    overviewActiveMonth = activeMonth;
    const topMonth = document.getElementById('panel-month-filter-select');
    if (topMonth) topMonth.value = activeMonth;
    loadAndDisplayPurchase();
  });
  ySelect?.addEventListener('change', (e) => {
    activeYear = e.target.value;
    overviewActiveYear = activeYear;
    const topYear = document.getElementById('panel-year-filter-select');
    if (topYear) topYear.value = activeYear;
    loadAndDisplayPurchase();
  });
  document.getElementById('purchase-export-from')?.addEventListener('change', (e) => {
    activeFrom = e.target.value;
    loadAndDisplayPurchase();
  });
  document.getElementById('purchase-export-to')?.addEventListener('change', (e) => {
    activeTo = e.target.value;
    loadAndDisplayPurchase();
  });

  document.getElementById('purchase-export-excel-btn')?.addEventListener('click', () => {
    downloadAllPurchaseDataExcel(overviewBranch, activeFrom, activeTo, activeMonth, activeYear);
  });

  document.getElementById('purchase-export-reset-btn')?.addEventListener('click', () => {
    activeMonth = CURRENT_REALTIME_MONTH;
    activeYear = CURRENT_REALTIME_YEAR;
    overviewActiveMonth = activeMonth;
    overviewActiveYear = activeYear;
    activeFrom = '';
    activeTo = '';
    const mSel = document.getElementById('purchase-overview-month');
    const ySel = document.getElementById('purchase-overview-year');
    const topMonth = document.getElementById('panel-month-filter-select');
    const topYear = document.getElementById('panel-year-filter-select');
    const fromInput = document.getElementById('purchase-export-from');
    const toInput = document.getElementById('purchase-export-to');
    if (mSel) mSel.value = activeMonth;
    if (ySel) ySel.value = activeYear;
    if (topMonth) topMonth.value = activeMonth;
    if (topYear) topYear.value = activeYear;
    if (fromInput) fromInput.value = '';
    if (toInput) toInput.value = '';
    showToast(`Filters reset to current month (${activeMonth} ${activeYear})`, 'info');
    loadAndDisplayPurchase();
  });

  await loadAndDisplayPurchase();
}

let isDownloadingConsumptionExcel = false;

async function downloadAllConsumptionDataExcel(overviewBranch, fromDate = '', toDate = '', monthFilter = 'all', yearFilter = 'all') {
  if (isDownloadingConsumptionExcel) {
    showToast('Download already in progress. Please wait...', 'info');
    return;
  }
  isDownloadingConsumptionExcel = true;

  const exportBtn = document.getElementById('consumption-export-excel-btn');
  const originalBtnHtml = exportBtn ? exportBtn.innerHTML : '';
  if (exportBtn) {
    exportBtn.disabled = true;
    exportBtn.style.pointerEvents = 'none';
    exportBtn.style.opacity = '0.7';
    exportBtn.innerHTML = `<span class="spinner" style="width:13px;height:13px;border-width:2px;display:inline-block;vertical-align:middle;margin-right:6px;"></span> Downloading...`;
  }

  const filterParts = [];
  if (monthFilter && monthFilter !== 'all') filterParts.push(`Month: ${monthFilter}`);
  if (yearFilter && yearFilter !== 'all') filterParts.push(`Year: ${yearFilter}`);
  if (fromDate || toDate) filterParts.push(`${fromDate || 'Start'} to ${toDate || 'Present'}`);
  const dateMsg = filterParts.length > 0 ? ` for ${filterParts.join(', ')}` : '';
  showToast(`Preparing consumption Excel report${dateMsg}...`, 'info');

  try {
    // 1. Load ExcelJS
    if (typeof ExcelJS === 'undefined') {
      showToast('Loading Excel engine...', 'info');
      await new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = 'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js';
        s.onload = resolve;
        s.onerror = () => reject(new Error('Failed to load ExcelJS'));
        document.head.appendChild(s);
      });
    }

    // 2. Fetch consumption entries and raw materials
    const [resEntries, resMats] = await Promise.all([
      apiFetch(`/consumption/entries?branch=${overviewBranch}`),
      apiFetch(`/purchase/materials?branch=${overviewBranch}`)
    ]);

    const entryData = (resEntries && resEntries.ok) ? await resEntries.json() : { entries: [] };
    const matData = (resMats && resMats.ok) ? await resMats.json() : { raw_materials: [] };
    const rawEntries = entryData.entries || [];
    const rawMaterials = matData.raw_materials || [];

    const MONTH_NAMES_LIST = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    function getConsEntryMonth(e) {
      if (e.month && MONTH_NAMES_LIST.includes(e.month)) return e.month;
      const dateStr = e.date || e.created_at;
      if (dateStr) {
        const d = new Date(dateStr);
        if (!isNaN(d.getTime())) return MONTH_NAMES_LIST[d.getMonth()];
      }
      return MONTH_NAMES_LIST[new Date().getMonth()];
    }
    function getConsEntryYear(e) {
      if (e.year) return String(e.year);
      const dateStr = e.date || e.created_at;
      if (dateStr) {
        const d = new Date(dateStr);
        if (!isNaN(d.getTime())) return String(d.getFullYear());
      }
      return String(new Date().getFullYear());
    }

    // Filter by calendar dates, month, and year
    function isDateInRange(e) {
      if (monthFilter && monthFilter !== 'all') {
        const m = getConsEntryMonth(e);
        if (m.toLowerCase() !== monthFilter.toLowerCase()) return false;
      }
      if (yearFilter && yearFilter !== 'all') {
        const y = getConsEntryYear(e);
        if (y !== String(yearFilter)) return false;
      }
      if (!fromDate && !toDate) return true;
      const dateStr = e.date || e.created_at;
      if (!dateStr) return true;
      const d = dateStr.split('T')[0];
      if (fromDate && d < fromDate) return false;
      if (toDate && d > toDate) return false;
      return true;
    }

    const entries = rawEntries.filter(e => isDateInRange(e));

    // Style definitions
    const headingFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E79' } };
    const headingFont = { bold: true, size: 12, color: { argb: 'FFFFFFFF' } };
    const subHeadFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2E75B6' } };
    const subHeadFont = { bold: true, size: 11, color: { argb: 'FFFFFFFF' } };
    const colHdrFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD6E4F0' } };
    const colHdrFont = { bold: true, size: 10, color: { argb: 'FF1F4E79' } };
    const colHdrBorder = {
      top: { style: 'thin', color: { argb: 'FFB0C4DE' } },
      bottom: { style: 'medium', color: { argb: 'FF1F4E79' } },
      left: { style: 'thin', color: { argb: 'FFE0E8F0' } },
      right: { style: 'thin', color: { argb: 'FFE0E8F0' } }
    };
    const titleFont = { bold: true, size: 15, color: { argb: 'FF1F4E79' } };
    const dateFont = { italic: true, size: 10, color: { argb: 'FF666666' } };

    const workbook = new ExcelJS.Workbook();

    // ═══════════════════════════════════════════════════
    // SHEET 1: CONSUMPTION REGISTRY
    // ═══════════════════════════════════════════════════
    const ws1 = workbook.addWorksheet('Consumption Registry', { views: [{ showGridLines: true }] });
    const bannerRows1 = new Set();

    function addBanner1(title, colSpan = 20) {
      const row = ws1.addRow([title]);
      row.height = 28;
      bannerRows1.add(row.number);
      ws1.mergeCells(row.number, 1, row.number, colSpan);
      const cell = row.getCell(1);
      cell.font = headingFont;
      cell.fill = headingFill;
      cell.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
      return row;
    }

    function styleHdrRow(row) {
      row.height = 24;
      row.eachCell({ includeEmpty: false }, cell => {
        cell.font = colHdrFont;
        cell.fill = colHdrFill;
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
        cell.border = colHdrBorder;
      });
    }

    function styleDataRow(row) {
      row.height = 20;
      row.eachCell({ includeEmpty: false }, cell => {
        cell.alignment = { vertical: 'middle' };
      });
    }

    function getUnitForMaterial(matName) {
      const m = (matName || '').toLowerCase().trim();
      if (m.includes('gsm')) return 'Sqmt';
      if (m.includes('tape')) return 'Roll';
      if (m.includes('thermal') || m.includes('acou') || m.includes('ss') || m.includes('alu') || m.includes('pir')) return 'Sqmt';
      if (m.includes('gasket') || m.includes('jtr')) return 'Rmt';
      if (m.includes('cleats') || m.includes('tube') || m.includes('bracket') || m.includes('corner') || m.includes('clamp')) return "No's";
      if (m.includes('ms') || m.includes('bucket') || m.includes('stretch')) return "Kg's";
      if (m.includes('bubble')) return 'Roll';
      return 'Sqmt';
    }

    function getUnitForMaterial(matName) {
      if (!matName) return 'Sqmt';
      const rawMat = matName.toLowerCase().trim();
      if (rawMat.includes('tape') || rawMat.includes('bubble')) return 'Roll';
      if (rawMat.includes('gasket') || rawMat.includes('jtr')) return 'Rmt';
      if (rawMat.includes('cleats') || rawMat.includes('tube') || rawMat.includes('bracket') || rawMat.includes('corner') || rawMat.includes('clamp')) return "No's";
      if (rawMat.includes('ms') || rawMat.includes('bucket') || rawMat.includes('stretch') || rawMat.includes('rod')) return "Kg's";
      return 'Sqmt';
    }

    function getConsumptionFactor(matName) {
      if (!matName) return null;
      const m = matName.toLowerCase().trim();

      // Exact sequential order matching Production Sheet Consumption (Col V) & Fold Kg (Col W) formula
      if (m.includes('26')) return 3.925;
      if (m.includes('24')) return 4.71;
      if (m.includes('22')) return 6.28;
      if (m.includes('20')) return 7.85;
      if (m.includes('18g')) return 9.42;
      if (m.includes('16g')) return 11.775;
      if (m.includes('thermal')) return 1;
      if (m.includes('acou')) return 1;
      if (m.includes('ss')) return 1;
      if (m.includes('0.8mm')) return 2.2;
      if (m.includes('1mm')) return 2.75;
      if (m.includes('1.2mm')) return 3.3;
      if (m.includes('gasket')) return 1;
      if (m.includes('cleats')) return 1;
      if (m.includes('sealant')) return 1;
      if (m.includes('bracket')) return 1;
      if (m.includes('corner')) return 1;
      if (m.includes('bubble')) return 1;

      return null;
    }

    function getScrapKgFactor(matName) {
      if (!matName) return null;
      const m = matName.toLowerCase().trim();

      // Exact sequential order matching Production Sheet Scrap Kg (Col X) formula
      if (m.includes('26')) return 3.925;
      if (m.includes('24')) return 4.71;
      if (m.includes('22')) return 6.28;
      if (m.includes('20')) return 7.85;
      if (m.includes('18')) return 9.42;
      if (m.includes('16')) return 11.775;
      if (m.includes('thermal')) return null;
      if (m.includes('acou')) return null;
      if (m.includes('ss')) return null;
      if (m.includes('0.8mm')) return 2.2;
      if (m.includes('1mm')) return 2.75;
      if (m.includes('1.2mm')) return 3.3;
      if (m.includes('gasket')) return null;
      if (m.includes('cleats')) return null;
      if (m.includes('sealant')) return null;
      if (m.includes('bracket')) return null;
      if (m.includes('corner')) return null;
      if (m.includes('bubble')) return null;

      return null;
    }

    function computeConsumptionValues(data) {
      if (!data) return {};
      const rawMat = (data.raw_material || '').trim();
      const rawMatLower = rawMat.toLowerCase();
      let units = (data.units || getUnitForMaterial(rawMat) || 'Sqmt').trim();
      if (!units) units = 'Sqmt';
      const isSqmt = (units.toLowerCase() === 'sqmt');

      const planning = parseFloat(data.planning_sqmt) || 0;
      const sline = parseFloat(data.sline_rmt) || 0;
      const vulcan = parseFloat(data.vulcan_rmt) || 0;
      const billQty = parseFloat(data.bill_qty_sqmt) || 0;
      const areaFold = parseFloat(data.area_fold) || 0;
      const usedScrKg = parseFloat(data.used_scr_kg) || 0;

      // 1. Feed Qty
      let feedQty = 0;
      if (sline > 0 || vulcan > 0 || rawMatLower.includes('gsm') || rawMatLower.includes('slit') || rawMatLower.includes('gi') || rawMatLower.includes('sheet') || rawMatLower.includes('coil')) {
        if (sline > 0 || vulcan > 0) {
          feedQty = (sline + vulcan) * 1.22;
        } else if (data.feed_qty !== undefined && data.feed_qty !== null && data.feed_qty !== '' && !isNaN(data.feed_qty) && parseFloat(data.feed_qty) > 0) {
          feedQty = parseFloat(data.feed_qty) || 0;
        } else {
          feedQty = planning;
        }
      } else if (data.feed_qty !== undefined && data.feed_qty !== null && data.feed_qty !== '' && !isNaN(data.feed_qty)) {
        feedQty = parseFloat(data.feed_qty) || 0;
      } else if (rawMatLower.includes('clamp')) {
        feedQty = 0;
      } else {
        feedQty = planning;
      }

      // 2. Scrap Sqmt (Column T in Production Sheet: Feed Qty - Area+Fold)
      let scrapSqmt = null;
      if (isSqmt) {
        if (areaFold > 0) {
          scrapSqmt = feedQty - areaFold;
        } else if (data.scrap_sqmt !== undefined && data.scrap_sqmt !== null && data.scrap_sqmt !== '' && !isNaN(data.scrap_sqmt)) {
          scrapSqmt = parseFloat(data.scrap_sqmt) || 0;
        } else if (feedQty > 0) {
          scrapSqmt = feedQty;
        } else {
          scrapSqmt = 0;
        }
      }

      // 3. Fold Sqmt (Column U in Production Sheet: (Feed Qty - Bill Qty) - Scrap Sqmt = Area+Fold - Bill Qty)
      let foldSqmt = null;
      if (isSqmt) {
        if (areaFold > 0) {
          foldSqmt = areaFold - billQty;
        } else {
          foldSqmt = (feedQty - billQty) - (scrapSqmt !== null ? scrapSqmt : 0);
        }
      }

      // 4. Consumption Factor & Value (Column V in Production Sheet: Feed Qty * Conversion Factor)
      const consFactor = getConsumptionFactor(rawMat);
      const consumption = (consFactor !== null)
        ? ((feedQty > 0) ? (feedQty * consFactor) : (feedQty === 0 ? 0 : null))
        : null;

      // 5. Fold Kg (Column W in Production Sheet: Fold Sqmt * Conversion Factor)
      let foldKg = null;
      if (isSqmt && foldSqmt !== null && consFactor !== null) {
        foldKg = foldSqmt * consFactor;
      }

      // 6. Scrap Kg (Column X in Production Sheet: Scrap Sqmt * Scrap Conversion Factor)
      let scrapKg = null;
      if (isSqmt && scrapSqmt !== null) {
        const scrapFactor = getScrapKgFactor(rawMat);
        if (scrapFactor !== null) {
          scrapKg = scrapSqmt * scrapFactor;
        }
      }

      // 7. Scrap % (Column Y in Production Sheet: (Scrap Sqmt / Feed Qty) * 100)
      let scrapPct = null;
      if (isSqmt && feedQty > 0 && scrapSqmt !== null) {
        scrapPct = (scrapSqmt / feedQty) * 100;
      }

      // 8. Fold % (Column Z in Production Sheet: (Fold Sqmt / Feed Qty) * 100)
      let foldPct = null;
      if (isSqmt && feedQty > 0 && foldSqmt !== null) {
        foldPct = (foldSqmt / feedQty) * 100;
      }

      // 9. Act Scrap Kg (Column AB in Production Sheet: Scrap Kg - Used Scr Kg)
      const actScrapKg = (scrapKg !== null && scrapKg !== undefined) ? (scrapKg - usedScrKg) : null;

      return {
        units,
        feed_qty: feedQty,
        scrap_sqmt: scrapSqmt,
        fold_sqmt: foldSqmt,
        consumption: consumption,
        fold_kg: foldKg,
        scrap_kg: scrapKg,
        scrap_pct: scrapPct,
        fold_pct: foldPct,
        used_scr_kg: usedScrKg,
        act_scrap_kg: actScrapKg,
        remarks: data.remarks || '',
        coil_number: data.coil_number || ''
      };
    }

    // Title
    const r1 = ws1.addRow([`CONSUMPTION DEPARTMENT PRODUCTION REGISTRY - ${overviewBranch.toUpperCase()} BRANCH`]);
    r1.height = 30;
    bannerRows1.add(r1.number);
    ws1.mergeCells(r1.number, 1, r1.number, 31);
    r1.getCell(1).font = titleFont;
    r1.getCell(1).alignment = { horizontal: 'left', vertical: 'middle' };

    let genText = `Generated on: ${new Date().toLocaleDateString('en-IN')} ${new Date().toLocaleTimeString('en-IN')}`;
    if (fromDate || toDate) genText += `  |  Filtered Date Range: ${fromDate || 'Beginning'} to ${toDate || 'Present'}`;
    const r2 = ws1.addRow([genText]);
    r2.height = 18;
    bannerRows1.add(r2.number);
    r2.getCell(1).font = dateFont;
    ws1.addRow([]);

    addBanner1('FABRICATION & MATERIAL CONSUMPTION ENTRIES', 31);
    const hdrs1 = [
      'SI NO', 'MONTH', 'DATE', 'CUST. PO NO.', 'KNND JOB NO', 'PO DATE', 'CUSTOMER NAME', 'PROJECT NAME',
      'LOCATION', 'PRODUCT', 'RAW MATERIAL', 'UNITS', 'PLANNING(Sqmt)', 'S.LINE (Rmt)', 'VULCAN (Rmt)',
      'FEED QTY', 'BILL Qty Sqmt', 'Area+Fold', 'Fitting (Straight)', 'Ratio (Fitting)', 'SCRAP Sqmt', 'FOLD Sqmt',
      'CONSUMPTION (Kg)', 'FOLD Kg', 'SCRAP Kg', 'SCRAP %', 'FOLD %', 'USED SCR Kg', 'Act SCRAP Kg',
      'Remarks', 'Coil Number'
    ];
    const hRow1 = ws1.addRow(hdrs1);
    styleHdrRow(hRow1);

    let sumPlanning = 0, sumSline = 0, sumVulcan = 0, sumFeed = 0, sumBillQty = 0;
    let sumAreaFold = 0, sumFitting = 0, sumScrapSqmt = 0, sumFoldSqmt = 0;
    let sumConsumption = 0, sumFoldKg = 0, sumScrapKg = 0, sumUsedScrKg = 0, sumActScrapKg = 0;
    let scrapPctEntries = 0, sumScrapPct = 0, foldPctEntries = 0, sumFoldPct = 0;

    if (entries.length > 0) {
      entries.forEach((e, idx) => {
        const c = computeConsumptionValues(e);
        const pSqmt = parseFloat(e.planning_sqmt) || 0;
        const sRmt = parseFloat(e.sline_rmt) || 0;
        const vRmt = parseFloat(e.vulcan_rmt) || 0;
        const bSqmt = parseFloat(e.bill_qty_sqmt) || 0;
        const af = parseFloat(e.area_fold) || 0;
        const fit = parseFloat(e.fitting) || 0;

        sumPlanning += pSqmt;
        sumSline += sRmt;
        sumVulcan += vRmt;
        sumFeed += c.feed_qty || 0;
        sumBillQty += bSqmt;
        sumAreaFold += af;
        sumFitting += fit;
        sumScrapSqmt += c.scrap_sqmt || 0;
        sumFoldSqmt += c.fold_sqmt || 0;
        if (c.consumption !== null) sumConsumption += c.consumption;
        if (c.fold_kg !== null) sumFoldKg += c.fold_kg;
        if (c.scrap_kg !== null) sumScrapKg += c.scrap_kg;
        if (c.used_scr_kg !== null) sumUsedScrKg += c.used_scr_kg;
        if (c.act_scrap_kg !== null) sumActScrapKg += c.act_scrap_kg;

        if (c.feed_qty > 0) {
          if (c.scrap_pct !== null) {
            sumScrapPct += c.scrap_pct;
            scrapPctEntries++;
          }
          if (c.fold_pct !== null) {
            sumFoldPct += c.fold_pct;
            foldPctEntries++;
          }
        }

        const row = ws1.addRow([
          idx + 1,
          e.month || '-',
          e.date || '-',
          e.cust_po_no || '-',
          e.job_no || '-',
          e.po_date || '-',
          e.customer_name || '-',
          e.project_name || '-',
          e.location || '-',
          e.product || '-',
          e.raw_material || '-',
          c.units || 'Sqmt',
          Number(pSqmt.toFixed(2)),
          Number(sRmt.toFixed(2)),
          Number(vRmt.toFixed(2)),
          Number(c.feed_qty.toFixed(2)),
          Number(bSqmt.toFixed(2)),
          Number(af.toFixed(2)),
          fit,
          e.ratio || '-',
          c.scrap_sqmt !== null && c.scrap_sqmt !== undefined ? Number(c.scrap_sqmt.toFixed(2)) : '-',
          c.fold_sqmt !== null && c.fold_sqmt !== undefined ? Number(c.fold_sqmt.toFixed(2)) : '-',
          c.consumption !== null && c.consumption !== undefined ? Number(c.consumption.toFixed(2)) : '-',
          c.fold_kg !== null && c.fold_kg !== undefined ? Number(c.fold_kg.toFixed(2)) : '-',
          c.scrap_kg !== null && c.scrap_kg !== undefined ? Number(c.scrap_kg.toFixed(2)) : '-',
          c.scrap_pct !== null && c.scrap_pct !== undefined ? Number(c.scrap_pct.toFixed(2)) : '-',
          c.fold_pct !== null && c.fold_pct !== undefined ? Number(c.fold_pct.toFixed(2)) : '-',
          c.used_scr_kg ? Number(c.used_scr_kg.toFixed(2)) : '-',
          c.act_scrap_kg !== null && c.act_scrap_kg !== undefined ? Number(c.act_scrap_kg.toFixed(2)) : '-',
          c.remarks || '-',
          c.coil_number || '-'
        ]);
        styleDataRow(row);
      });

      const avgScrapPct = scrapPctEntries > 0 ? (sumScrapPct / scrapPctEntries) : 0;
      const avgFoldPct = foldPctEntries > 0 ? (sumFoldPct / foldPctEntries) : 0;

      // Totals Row
      const totRow = ws1.addRow([
        'TOTALS', '', '', '', '', '', '', '', '', '', '', '',
        Number(sumPlanning.toFixed(2)), Number(sumSline.toFixed(2)), Number(sumVulcan.toFixed(2)),
        Number(sumFeed.toFixed(2)), Number(sumBillQty.toFixed(2)), Number(sumAreaFold.toFixed(2)),
        Number(sumFitting.toFixed(2)), '', Number(sumScrapSqmt.toFixed(2)), Number(sumFoldSqmt.toFixed(2)),
        Number(sumConsumption.toFixed(2)), Number(sumFoldKg.toFixed(2)), Number(sumScrapKg.toFixed(2)),
        Number(avgScrapPct.toFixed(2)), Number(avgFoldPct.toFixed(2)),
        Number(sumUsedScrKg.toFixed(2)), Number(sumActScrapKg.toFixed(2)), '', ''
      ]);
      totRow.height = 22;
      totRow.eachCell({ includeEmpty: false }, cell => {
        cell.font = { bold: true, color: { argb: 'FF1F4E79' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9E1F2' } };
        cell.border = colHdrBorder;
      });
    } else {
      const emptyRow = ws1.addRow(['No consumption entries found for the selected criteria.', ...Array(30).fill('')]);
      styleDataRow(emptyRow);
    }

    // Auto-fit column widths for Sheet 1
    for (let c = 1; c <= 31; c++) {
      const col = ws1.getColumn(c);
      let maxLen = 0;
      col.eachCell({ includeEmpty: false }, cell => {
        if (!bannerRows1.has(cell.row)) {
          const valStr = (cell.value !== undefined && cell.value !== null) ? cell.value.toString() : '';
          if (valStr.length > maxLen) maxLen = valStr.length;
        }
      });
      col.width = Math.max(maxLen + 4, 13);
    }

    // ═══════════════════════════════════════════════════
    // SHEET 2: RAW MATERIAL STOCK BALANCE
    // ═══════════════════════════════════════════════════
    const ws2 = workbook.addWorksheet('Raw Material Balance', { views: [{ showGridLines: true }] });
    const bannerRows2 = new Set();

    function addBanner2(title, colSpan = 10) {
      const row = ws2.addRow([title]);
      row.height = 28;
      bannerRows2.add(row.number);
      ws2.mergeCells(row.number, 1, row.number, colSpan);
      const cell = row.getCell(1);
      cell.font = headingFont;
      cell.fill = headingFill;
      cell.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
      return row;
    }

    const mTitle = ws2.addRow([`RAW MATERIAL STOCK BALANCE & PROCUREMENT AUDIT - ${overviewBranch.toUpperCase()} BRANCH`]);
    mTitle.height = 30;
    bannerRows2.add(mTitle.number);
    ws2.mergeCells(mTitle.number, 1, mTitle.number, 10);
    mTitle.getCell(1).font = titleFont;
    mTitle.getCell(1).alignment = { horizontal: 'left', vertical: 'middle' };

    const mSub = ws2.addRow([genText]);
    mSub.height = 18;
    bannerRows2.add(mSub.number);
    mSub.getCell(1).font = dateFont;
    ws2.addRow([]);

    addBanner2('RAW MATERIAL INVENTORY & PROCUREMENT BALANCE', 10);
    const hdrs2 = ['SL NO', 'RAW MATERIAL NAME', 'UNIT (UOM)', 'QTY ORDERED (PO)', 'QTY INWARD (IGR)', 'QTY YET TO ARRIVE', 'QTY IN STOCK (BALANCE)', 'MIN THRESHOLD', 'STOCK HEALTH STATUS', 'ACTION / REMARKS'];
    const hRow2 = ws2.addRow(hdrs2);
    styleHdrRow(hRow2);

    rawMaterials.forEach((m, idx) => {
      const curQty = (m.qty_instock !== undefined) ? parseFloat(m.qty_instock) : (parseFloat(m.qty) || 0);
      const minQty = parseFloat(m.min_qty) || 0;
      const uom = m.displayed_unit || m.purchased_unit || 'KG';
      const ordQty = parseFloat(m.qty_ordered) || 0;
      const inwQty = parseFloat(m.qty_inward) || 0;
      const yetQty = (m.qty_yet_to_arrive !== undefined) ? parseFloat(m.qty_yet_to_arrive) : Math.max(0, ordQty - inwQty);

      const isKg = uom.toLowerCase().includes('kg');
      const balanceMTVal = isKg ? (curQty / 1000) : curQty;
      const compVal = (isKg && minQty < 100) ? balanceMTVal : curQty;
      const isLowStock = (minQty > 0 && compVal < minQty) || (minQty === 0 && curQty <= 0);

      const statusText = isLowStock ? 'LOW STOCK - REORDER REQUIRED' : 'IN STOCK';
      const remarks = isLowStock ? 'Stock has breached minimum safety threshold' : 'Stock level healthy';

      const row = ws2.addRow([
        idx + 1,
        m.name || '-',
        uom,
        ordQty,
        inwQty,
        yetQty,
        curQty,
        minQty,
        statusText,
        remarks
      ]);
      styleDataRow(row);

      row.getCell(4).alignment = { horizontal: 'right' };
      row.getCell(5).alignment = { horizontal: 'right' };
      row.getCell(6).alignment = { horizontal: 'right' };
      row.getCell(7).alignment = { horizontal: 'right' };
      row.getCell(8).alignment = { horizontal: 'right' };

      if (isLowStock) {
        row.getCell(7).font = { bold: true, color: { argb: 'FFC00000' } };
        row.getCell(9).font = { bold: true, color: { argb: 'FFC00000' } };
        row.getCell(9).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF2CC' } };
      } else {
        row.getCell(7).font = { bold: true, color: { argb: 'FF276A3C' } };
        row.getCell(9).font = { bold: true, color: { argb: 'FF276A3C' } };
      }
    });

    for (let c = 1; c <= 10; c++) {
      const col = ws2.getColumn(c);
      let maxLen = 0;
      col.eachCell({ includeEmpty: false }, cell => {
        if (!bannerRows2.has(cell.row)) {
          const valStr = (cell.value !== undefined && cell.value !== null) ? cell.value.toString() : '';
          if (valStr.length > maxLen) maxLen = valStr.length;
        }
      });
      col.width = Math.max(maxLen + 4, 14);
    }

    // ═══════════════════════════════════════════════════
    // SHEET 3: EXECUTIVE SCORECARD
    // ═══════════════════════════════════════════════════
    const ws3 = workbook.addWorksheet('Executive Scorecard', { views: [{ showGridLines: true }] });
    const bannerRows3 = new Set();

    function addBanner3(title, colSpan = 6) {
      const row = ws3.addRow([title]);
      row.height = 28;
      bannerRows3.add(row.number);
      ws3.mergeCells(row.number, 1, row.number, colSpan);
      const cell = row.getCell(1);
      cell.font = headingFont;
      cell.fill = headingFill;
      cell.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
      return row;
    }

    const sTitle = ws3.addRow([`CONSUMPTION EXECUTIVE PRODUCTION SCORECARD - ${overviewBranch.toUpperCase()} BRANCH`]);
    sTitle.height = 30;
    bannerRows3.add(sTitle.number);
    ws3.mergeCells(sTitle.number, 1, sTitle.number, 6);
    sTitle.getCell(1).font = titleFont;
    sTitle.getCell(1).alignment = { horizontal: 'left', vertical: 'middle' };

    const sSub = ws3.addRow([genText]);
    sSub.height = 18;
    bannerRows3.add(sSub.number);
    sSub.getCell(1).font = dateFont;
    ws3.addRow([]);

    addBanner3('1. KEY PRODUCTION & CONSUMPTION PERFORMANCE INDICATORS', 6);
    const scoreHdrs = ['PERFORMANCE METRIC', 'RECORDED VALUE', 'UNIT', 'BENCHMARK / SHARE', 'OPERATIONAL STATUS', 'REMARKS'];
    const hRow3 = ws3.addRow(scoreHdrs);
    styleHdrRow(hRow3);

    const totalRmt = sumSline + sumVulcan;
    const slinePct = totalRmt > 0 ? ((sumSline / totalRmt) * 100).toFixed(1) + '%' : '0.0%';
    const vulcanPct = totalRmt > 0 ? ((sumVulcan / totalRmt) * 100).toFixed(1) + '%' : '0.0%';
    const scrapBase = sumBillQty > 0 ? sumBillQty : (sumFeed > 0 ? sumFeed : 1);
    const scrapPct = ((sumScrapSqmt / scrapBase) * 100).toFixed(1) + '%';
    const lowStockCount = rawMaterials.filter(m => {
      const curQty = parseFloat(m.qty) || 0;
      const minQty = parseFloat(m.min_qty) || 0;
      const isKg = (m.displayed_unit || m.purchased_unit || '').toLowerCase().includes('kg');
      const compVal = (isKg && minQty < 100) ? (curQty / 1000) : curQty;
      return (minQty > 0 && compVal < minQty) || (minQty === 0 && curQty <= 0);
    }).length;

    const kpiRows = [
      ['Total Production Entries Logged', entries.length, 'Entries', '100%', 'ACTIVE', 'Total consumption entries logged in period'],
      ['Total Material Feed Quantity', Number(sumFeed.toFixed(2)).toLocaleString('en-IN'), 'Units / Kg', '-', 'ACTIVE', 'Gross raw material fed into machines'],
      ['Total Finished Production Output (Bill Qty)', Number(sumBillQty.toFixed(2)).toLocaleString('en-IN'), 'Sqmt', '-', 'ACTIVE', 'Finished manufactured ducting area'],
      ['Total Planned Fabrication Area', Number(sumPlanning.toFixed(2)).toLocaleString('en-IN'), 'Sqmt', '-', 'ACTIVE', 'Initial engineering planned surface area'],
      ['Total Scrap Generated', Number(sumScrapSqmt.toFixed(2)).toLocaleString('en-IN'), 'Sqmt', scrapPct, sumScrapSqmt > 0 ? 'MONITORED' : 'OPTIMAL', 'Sheet metal & material offcut loss'],
      ['S-Line Machinery Output', Number(sumSline.toFixed(2)).toLocaleString('en-IN'), 'Run Meters (RMT)', slinePct, 'OPERATIONAL', 'Production output from Straight Line duct machine'],
      ['Vulcan Machinery Output', Number(sumVulcan.toFixed(2)).toLocaleString('en-IN'), 'Run Meters (RMT)', vulcanPct, 'OPERATIONAL', 'Production output from Vulcan plasma machine'],
      ['Total Combined Run Meters', Number(totalRmt.toFixed(2)).toLocaleString('en-IN'), 'Run Meters (RMT)', '100%', 'OPERATIONAL', 'Combined fabrication line run meters'],
      ['Fold & Area Produced', Number(sumAreaFold.toFixed(2)).toLocaleString('en-IN'), 'Sqmt / Units', '-', 'ACTIVE', 'Folded and profiled duct segments'],
      ['Fittings Produced', Number(sumFitting.toFixed(2)).toLocaleString('en-IN'), 'Nos', '-', 'ACTIVE', 'Duct accessories and specialized fittings'],
      ['Registered Raw Materials Catalog', rawMaterials.length, 'Items', '100%', 'ACTIVE', 'Total seeded raw materials in inventory'],
      ['Critical Low Stock Raw Materials', lowStockCount, 'Items', lowStockCount > 0 ? 'ALERT' : 'NORMAL', lowStockCount > 0 ? 'ACTION REQUIRED' : 'STABLE', 'Materials breaching minimum safety threshold']
    ];

    kpiRows.forEach(r => {
      const row = ws3.addRow(r);
      styleDataRow(row);
    });

    ws3.addRow([]);
    addBanner3('2. TOP CONSUMED RAW MATERIALS RANKING', 6);
    const topHdrs = ['RANK', 'RAW MATERIAL NAME', 'TOTAL FEED CONSUMED', 'UNIT', '% SHARE OF FEED', 'CURRENT IN-STOCK'];
    styleHdrRow(ws3.addRow(topHdrs));

    const matFeedMap = {};
    entries.forEach(e => {
      const mName = e.raw_material || 'Unspecified';
      const fQty = parseFloat(e.feed_qty) || 0;
      matFeedMap[mName] = (matFeedMap[mName] || 0) + fQty;
    });

    const sortedMats = Object.entries(matFeedMap).sort((a, b) => b[1] - a[1]);
    if (sortedMats.length > 0) {
      sortedMats.forEach(([name, feed], i) => {
        const matObj = rawMaterials.find(m => m.name.toLowerCase().trim() === name.toLowerCase().trim());
        const uom = matObj ? (matObj.displayed_unit || matObj.purchased_unit || 'KG') : 'Units';
        const curStock = matObj ? parseFloat(matObj.qty) || 0 : '-';
        const pctFeed = sumFeed > 0 ? ((feed / sumFeed) * 100).toFixed(1) + '%' : '0.0%';

        const row = ws3.addRow([
          i + 1,
          name,
          Number(feed.toFixed(2)).toLocaleString('en-IN'),
          uom,
          pctFeed,
          curStock
        ]);
        styleDataRow(row);
      });
    } else {
      const emptyRow = ws3.addRow(['No materials consumption data logged.', '-', '-', '-', '-', '-']);
      styleDataRow(emptyRow);
    }

    for (let c = 1; c <= 6; c++) {
      const col = ws3.getColumn(c);
      let maxLen = 0;
      col.eachCell({ includeEmpty: false }, cell => {
        if (!bannerRows3.has(cell.row)) {
          const valStr = (cell.value !== undefined && cell.value !== null) ? cell.value.toString() : '';
          if (valStr.length > maxLen) maxLen = valStr.length;
        }
      });
      col.width = Math.max(maxLen + 4, 18);
    }

    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.style.display = 'none';
    const dateSuffix = (fromDate || toDate) ? `_${fromDate || 'start'}_to_${toDate || 'present'}` : '';
    const filename = `consumption_summary_${overviewBranch}${dateSuffix}_${new Date().toISOString().split('T')[0]}.xlsx`;
    document.body.appendChild(a);
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => {
      if (a.parentNode) document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 60000);

    showToast('Consumption Summary downloaded successfully!', 'success');
  } catch (err) {
    console.error('Error generating consumption Excel summary:', err);
    showToast('Failed to export consumption Excel report: ' + err.message, 'error');
  } finally {
    if (exportBtn) {
      exportBtn.disabled = false;
      exportBtn.style.pointerEvents = 'auto';
      exportBtn.style.opacity = '1';
      exportBtn.innerHTML = originalBtnHtml || 'Download Consumption Summary (.xlsx)';
    }
    isDownloadingConsumptionExcel = false;
  }
}

async function renderConsumptionOverview(container, overviewBranch) {
  let activeMonth = overviewActiveMonth || CURRENT_REALTIME_MONTH;
  let activeYear = overviewActiveYear || CURRENT_REALTIME_YEAR;
  let activeFrom = '';
  let activeTo = '';

  container.innerHTML = `
    <!-- Date & Month/Year Range Export Card -->
    <div class="card" style="margin-bottom:24px;">
      <div class="card-header" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
        <h4 style="margin:0;">📥 Export Consumption Data — ${capitalize(overviewBranch)} Branch</h4>
      </div>
      <div class="card-body">
        <div class="download-controls" style="display:flex; align-items:flex-end; gap:16px; flex-wrap:wrap;">
          <div class="form-group" style="margin-bottom:0;">
            <label class="form-label" style="font-weight:600; font-size:0.82rem; margin-bottom:4px; display:block;">📅 Month</label>
            <select id="consumption-overview-month" class="form-select" style="width:auto; min-width:140px; padding:6px 10px; font-size:0.85rem;">
              <option value="all">All Months</option>
              <option value="January">January</option>
              <option value="February">February</option>
              <option value="March">March</option>
              <option value="April">April</option>
              <option value="May">May</option>
              <option value="June">June</option>
              <option value="July">July</option>
              <option value="August">August</option>
              <option value="September">September</option>
              <option value="October">October</option>
              <option value="November">November</option>
              <option value="December">December</option>
            </select>
          </div>
          <div class="form-group" style="margin-bottom:0;">
            <label class="form-label" style="font-weight:600; font-size:0.82rem; margin-bottom:4px; display:block;">📅 Year</label>
            <select id="consumption-overview-year" class="form-select" style="width:auto; min-width:120px; padding:6px 10px; font-size:0.85rem;">
              <option value="all">All Years</option>
              <option value="2024">2024</option>
              <option value="2025">2025</option>
              <option value="2026">2026</option>
              <option value="2027">2027</option>
              <option value="2028">2028</option>
              <option value="2029">2029</option>
              <option value="2030">2030</option>
              <option value="2031">2031</option>
              <option value="2032">2032</option>
              <option value="2033">2033</option>
              <option value="2034">2034</option>
              <option value="2035">2035</option>
              <option value="2036">2036</option>
              <option value="2037">2037</option>
              <option value="2038">2038</option>
              <option value="2039">2039</option>
              <option value="2040">2040</option>
              <option value="2041">2041</option>
              <option value="2042">2042</option>
              <option value="2043">2043</option>
              <option value="2044">2044</option>
              <option value="2045">2045</option>
              <option value="2046">2046</option>
              <option value="2047">2047</option>
              <option value="2048">2048</option>
              <option value="2049">2049</option>
              <option value="2050">2050</option>
              <option value="2051">2051</option>
              <option value="2052">2052</option>
              <option value="2053">2053</option>
              <option value="2054">2054</option>
              <option value="2055">2055</option>
              <option value="2056">2056</option>
              <option value="2057">2057</option>
              <option value="2058">2058</option>
              <option value="2059">2059</option>
              <option value="2060">2060</option>
              <option value="2061">2061</option>
              <option value="2062">2062</option>
              <option value="2063">2063</option>
              <option value="2064">2064</option>
              <option value="2065">2065</option>
              <option value="2066">2066</option>
              <option value="2067">2067</option>
              <option value="2068">2068</option>
              <option value="2069">2069</option>
              <option value="2070">2070</option>
              <option value="2071">2071</option>
              <option value="2072">2072</option>
              <option value="2073">2073</option>
              <option value="2074">2074</option>
              <option value="2075">2075</option>
            </select>
          </div>
          <div class="form-group" style="margin-bottom:0;">
            <label class="form-label" style="font-weight:600; font-size:0.82rem; margin-bottom:4px; display:block;">📅 From Date</label>
            <input type="date" id="consumption-export-from" class="form-input" style="width:auto; min-width:140px; padding:6px 10px; font-size:0.85rem;">
          </div>
          <div class="form-group" style="margin-bottom:0;">
            <label class="form-label" style="font-weight:600; font-size:0.82rem; margin-bottom:4px; display:block;">📅 To Date</label>
            <input type="date" id="consumption-export-to" class="form-input" style="width:auto; min-width:140px; padding:6px 10px; font-size:0.85rem;">
          </div>
          <div class="form-group" style="margin-bottom:0; display:flex; gap:8px;">
            <button class="btn btn-primary" id="consumption-export-excel-btn" style="display:flex; align-items:center; gap:8px; padding:7px 16px;">
              <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"/></svg>
              Download Consumption Summary (.xlsx)
            </button>
            <button class="btn btn-outline" id="consumption-export-reset-btn" type="button" title="Reset date filters" style="padding:7px 12px; font-size:0.82rem;">
              Reset
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Stats & Live Charts Container -->
    <div id="consumption-overview-content-container" style="display:flex; flex-direction:column; gap:24px;">
      <div style="text-align:center; padding:32px;"><span class="spinner"></span> Loading consumption overview...</div>
    </div>
  `;

  // Attach Excel Download listener with single-action onclick guard
  const exportBtnEl = document.getElementById('consumption-export-excel-btn');
  if (exportBtnEl) {
    exportBtnEl.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      downloadAllConsumptionDataExcel(overviewBranch, activeFrom, activeTo, activeMonth, activeYear);
    };
  }

  // Attach Reset listener
  const resetBtnEl = document.getElementById('consumption-export-reset-btn');
  if (resetBtnEl) {
    resetBtnEl.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      activeMonth = CURRENT_REALTIME_MONTH;
      activeYear = CURRENT_REALTIME_YEAR;
      overviewActiveMonth = activeMonth;
      overviewActiveYear = activeYear;
      activeFrom = '';
      activeTo = '';
      const mSel = document.getElementById('consumption-overview-month');
      const ySel = document.getElementById('consumption-overview-year');
      const topMonth = document.getElementById('panel-month-filter-select');
      const topYear = document.getElementById('panel-year-filter-select');
      const fromInput = document.getElementById('consumption-export-from');
      const toInput = document.getElementById('consumption-export-to');
      if (mSel) mSel.value = activeMonth;
      if (ySel) ySel.value = activeYear;
      if (topMonth) topMonth.value = activeMonth;
      if (topYear) topYear.value = activeYear;
      if (fromInput) fromInput.value = '';
      if (toInput) toInput.value = '';
      showToast(`Filters reset to current month (${activeMonth} ${activeYear})`, 'info');
      loadAndDisplayData();
    };
  }

  // Set initial dropdown values and attach Live Date & Month/Year Filter change listeners
  const consMonthSelect = document.getElementById('consumption-overview-month');
  const consYearSelect = document.getElementById('consumption-overview-year');
  if (consMonthSelect) consMonthSelect.value = activeMonth;
  if (consYearSelect) consYearSelect.value = activeYear;

  consMonthSelect?.addEventListener('change', (e) => {
    activeMonth = e.target.value;
    overviewActiveMonth = activeMonth;
    const topMonth = document.getElementById('panel-month-filter-select');
    if (topMonth) topMonth.value = activeMonth;
    loadAndDisplayData();
  });
  consYearSelect?.addEventListener('change', (e) => {
    activeYear = e.target.value;
    overviewActiveYear = activeYear;
    const topYear = document.getElementById('panel-year-filter-select');
    if (topYear) topYear.value = activeYear;
    loadAndDisplayData();
  });
  document.getElementById('consumption-export-from')?.addEventListener('change', (e) => {
    activeFrom = e.target.value;
    loadAndDisplayData();
  });
  document.getElementById('consumption-export-to')?.addEventListener('change', (e) => {
    activeTo = e.target.value;
    loadAndDisplayData();
  });

  let activeCharts = [];

  const MONTH_NAMES_LIST = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function getConsEntryMonth(e) {
    if (e.month && MONTH_NAMES_LIST.includes(e.month)) return e.month;
    const dateStr = e.date || e.created_at;
    if (dateStr) {
      const d = new Date(dateStr);
      if (!isNaN(d.getTime())) return MONTH_NAMES_LIST[d.getMonth()];
    }
    return MONTH_NAMES_LIST[new Date().getMonth()];
  }
  function getConsEntryYear(e) {
    if (e.year) return String(e.year);
    const dateStr = e.date || e.created_at;
    if (dateStr) {
      const d = new Date(dateStr);
      if (!isNaN(d.getTime())) return String(d.getFullYear());
    }
    return String(new Date().getFullYear());
  }

  async function loadAndDisplayData() {
    const statsContainer = document.getElementById('consumption-overview-content-container');
    if (!statsContainer) return;

    statsContainer.innerHTML = `<div style="text-align:center; padding:32px;"><span class="spinner"></span> Loading consumption metrics...</div>`;

    try {
      const [resEntries, resMats] = await Promise.all([
        apiFetch(`/consumption/entries?branch=${overviewBranch}`),
        apiFetch(`/purchase/materials?branch=${overviewBranch}`)
      ]);

      const entryData = (resEntries && resEntries.ok) ? await resEntries.json() : { entries: [] };
      const matData = (resMats && resMats.ok) ? await resMats.json() : { raw_materials: [] };
      const rawEntries = entryData.entries || [];
      const rawMaterials = matData.raw_materials || [];

      // Filter entries by date, month, and year
      const entries = rawEntries.filter(e => {
        if (activeMonth !== 'all') {
          const m = getConsEntryMonth(e);
          if (m.toLowerCase() !== activeMonth.toLowerCase()) return false;
        }
        if (activeYear !== 'all') {
          const y = getConsEntryYear(e);
          if (y !== String(activeYear)) return false;
        }
        if (!activeFrom && !activeTo) return true;
        const d = (e.date || (e.created_at ? e.created_at.split('T')[0] : ''));
        if (!d) return true;
        if (activeFrom && d < activeFrom) return false;
        if (activeTo && d > activeTo) return false;
        return true;
      });

      // Calculate KPI sums
      let sumPlanning = 0, sumSline = 0, sumVulcan = 0, sumBillQty = 0, sumAreaFold = 0, sumFitting = 0, sumFeed = 0, sumScrap = 0;
      const uniqueJobsSet = new Set();
      const uniqueCustSet = new Set();
      const uniqueMatSet = new Set();

      entries.forEach(e => {
        sumPlanning += parseFloat(e.planning_sqmt) || 0;
        sumSline += parseFloat(e.sline_rmt) || 0;
        sumVulcan += parseFloat(e.vulcan_rmt) || 0;
        sumBillQty += parseFloat(e.bill_qty_sqmt) || 0;
        sumAreaFold += parseFloat(e.area_fold) || 0;
        sumFitting += parseFloat(e.fitting) || 0;
        sumFeed += parseFloat(e.feed_qty) || 0;
        sumScrap += parseFloat(e.scrap_sqmt) || 0;

        if (e.job_no) uniqueJobsSet.add(e.job_no.trim());
        if (e.customer_name) uniqueCustSet.add(e.customer_name.trim());
        if (e.raw_material) uniqueMatSet.add(e.raw_material.trim());
      });

      const totalRmt = sumSline + sumVulcan;
      const slinePct = totalRmt > 0 ? ((sumSline / totalRmt) * 100).toFixed(1) : '0.0';
      const vulcanPct = totalRmt > 0 ? ((sumVulcan / totalRmt) * 100).toFixed(1) : '0.0';
      const baseArea = sumBillQty > 0 ? sumBillQty : (sumFeed > 0 ? sumFeed : 1);
      const scrapPct = ((sumScrap / baseArea) * 100).toFixed(1);

      // Low stock raw materials
      const lowStockMaterials = rawMaterials.filter(m => {
        const curQty = parseFloat(m.qty) || 0;
        const minQty = parseFloat(m.min_qty) || 0;
        const isKg = (m.displayed_unit || m.purchased_unit || '').toLowerCase().includes('kg');
        const compVal = (isKg && minQty < 100) ? (curQty / 1000) : curQty;
        return (minQty > 0 && compVal < minQty) || (minQty === 0 && curQty <= 0);
      });
      const lowStockCount = lowStockMaterials.length;

      const currentUserObj = (typeof getUser === 'function' ? getUser() : null) || {};
      const isConsRole = (currentUserObj.role === 'consumption');
      const reorderTargetUrl = isConsRole
        ? `/consumption.html?branch=${encodeURIComponent(overviewBranch)}&tab=balance`
        : `/purchase.html?branch=${encodeURIComponent(overviewBranch)}&tab=low_stock`;

      // Render Dashboard Content
      statsContainer.innerHTML = `
        <!-- Section 1: Executive KPI Overview -->
        <div class="overview-group">
          <h4 style="font-size:0.95rem; font-weight:700; color:var(--text-second); margin:0 0 12px 0; display:flex; align-items:center; gap:8px; border-bottom:1px solid var(--border-light); padding-bottom:6px;">
            <span>⚙️</span> Executive Production &amp; Material KPIs
          </h4>
          <div class="overview-stats">
            <div class="stat-card">
              <div class="stat-card-label">📑 Entries Logged</div>
              <div class="stat-card-value">${entries.length}</div>
              <div class="stat-card-sub">(Recorded runs)</div>
            </div>
            <div class="stat-card">
              <div class="stat-card-label">⚖️ Total Material Feed</div>
              <div class="stat-card-value" style="color:var(--primary); font-size:1.4rem;">${Number(sumFeed.toFixed(2)).toLocaleString('en-IN')}</div>
              <div class="stat-card-sub">(Raw material fed)</div>
            </div>
            <div class="stat-card">
              <div class="stat-card-label">📐 Finished Output Area</div>
              <div class="stat-card-value" style="color:var(--success); font-size:1.4rem;">${Number(sumBillQty.toFixed(2)).toLocaleString('en-IN')} <span style="font-size:0.85rem;">Sqmt</span></div>
              <div class="stat-card-sub">(Billed fabrication area)</div>
            </div>
            <div class="stat-card">
              <div class="stat-card-label">📋 Planned Fabrication Area</div>
              <div class="stat-card-value" style="font-size:1.4rem;">${Number(sumPlanning.toFixed(2)).toLocaleString('en-IN')} <span style="font-size:0.85rem;">Sqmt</span></div>
              <div class="stat-card-sub">(Engineering planned)</div>
            </div>
            <div class="stat-card">
              <div class="stat-card-label">♻️ Scrap Generated</div>
              <div class="stat-card-value" style="color:${sumScrap > 0 ? 'var(--danger, #dc2626)' : 'var(--text-primary)'}; font-size:1.4rem;">${Number(sumScrap.toFixed(2)).toLocaleString('en-IN')} <span style="font-size:0.85rem;">Sqmt</span></div>
              <div class="stat-card-sub">${scrapPct}% scrap rate</div>
            </div>
            <div class="stat-card">
              <div class="stat-card-label">🏗️ Active Jobs Processed</div>
              <div class="stat-card-value" style="font-size:1.4rem;">${uniqueJobsSet.size}</div>
              <div class="stat-card-sub">${uniqueCustSet.size} Client Projects</div>
            </div>
          </div>
        </div>

        <!-- Section 2: Machinery Lines & Material Stock Health -->
        <div class="overview-group" style="margin-top:8px;">
          <h4 style="font-size:0.95rem; font-weight:700; color:var(--text-second); margin:0 0 12px 0; display:flex; align-items:center; gap:8px; border-bottom:1px solid var(--border-light); padding-bottom:6px;">
            <span>🏭</span> Machinery Line Output &amp; Stock Health
          </h4>
          <div class="overview-stats">
            <div class="stat-card">
              <div class="stat-card-label">🏭 S-Line Output</div>
              <div class="stat-card-value" style="color:#1F4E79; font-size:1.4rem;">${Number(sumSline.toFixed(2)).toLocaleString('en-IN')} <span style="font-size:0.85rem;">RMT</span></div>
              <div class="stat-card-sub">${slinePct}% of total line run</div>
            </div>
            <div class="stat-card">
              <div class="stat-card-label">⚡ Vulcan Output</div>
              <div class="stat-card-value" style="color:#ED7D31; font-size:1.4rem;">${Number(sumVulcan.toFixed(2)).toLocaleString('en-IN')} <span style="font-size:0.85rem;">RMT</span></div>
              <div class="stat-card-sub">${vulcanPct}% of total line run</div>
            </div>
            <div class="stat-card">
              <div class="stat-card-label">🔩 Fittings &amp; Fold Output</div>
              <div class="stat-card-value" style="font-size:1.4rem;">${Number((sumAreaFold + sumFitting).toFixed(2)).toLocaleString('en-IN')} <span style="font-size:0.85rem;">Units</span></div>
              <div class="stat-card-sub">Fold: ${sumAreaFold} | Fitting: ${sumFitting}</div>
            </div>
            <div class="stat-card">
              <div class="stat-card-label">🚨 Raw Material Stock Health</div>
              ${lowStockCount > 0 ? `
                <div class="stat-card-value" style="color:#dc2626; font-size:1.4rem;">${lowStockCount} Low Stock</div>
                <div class="stat-card-sub" style="color:#dc2626; font-weight:600;"><a href="${reorderTargetUrl}" class="btn-reorder-link" style="color:#dc2626; text-decoration:underline; font-weight:700; cursor:pointer;">⚠️ Reorder Required →</a></div>
              ` : `
                <div class="stat-card-value" style="color:var(--success); font-size:1.4rem;">Optimal</div>
                <div class="stat-card-sub" style="color:var(--success);">All materials in stock (${rawMaterials.length} items)</div>
              `}
            </div>
          </div>
        </div>

        <!-- Section 3: Live Visual Charts -->
        <div class="overview-group" style="margin-top:16px;">
          <h4 style="font-size:0.95rem; font-weight:700; color:var(--text-second); margin:0 0 16px 0; display:flex; align-items:center; justify-content:space-between; border-bottom:1px solid var(--border-light); padding-bottom:6px;">
            <span style="display:flex; align-items:center; gap:8px;">📊 Real-time Visual Analytics</span>
            <span style="font-size:0.75rem; color:var(--success); font-weight:600; background:rgba(34,197,94,0.1); padding:2px 8px; border-radius:12px;">● Live Synced</span>
          </h4>
          <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(360px, 1fr)); gap:20px;">
            <div class="card" style="padding:16px; min-height:280px;">
              <h5 style="font-size:0.85rem; font-weight:700; color:var(--text-primary); margin:0 0 12px 0;">🥧 Top Materials Consumed (Feed Volume)</h5>
              <div style="position:relative; height:220px;"><canvas id="consumption-chart-materials"></canvas></div>
            </div>
            <div class="card" style="padding:16px; min-height:280px;">
              <h5 style="font-size:0.85rem; font-weight:700; color:var(--text-primary); margin:0 0 12px 0;">📊 Monthly Production vs Feed Volume</h5>
              <div style="position:relative; height:220px;"><canvas id="consumption-chart-monthly"></canvas></div>
            </div>
            <div class="card" style="padding:16px; min-height:280px;">
              <h5 style="font-size:0.85rem; font-weight:700; color:var(--text-primary); margin:0 0 12px 0;">⚙️ Fabrication Line Share (S-Line vs Vulcan)</h5>
              <div style="position:relative; height:220px;"><canvas id="consumption-chart-lines"></canvas></div>
            </div>
            <div class="card" style="padding:16px; min-height:280px;">
              <h5 style="font-size:0.85rem; font-weight:700; color:var(--text-primary); margin:0 0 12px 0;">📈 Finished Output vs Scrap Area</h5>
              <div style="position:relative; height:220px;"><canvas id="consumption-chart-scrap"></canvas></div>
            </div>
          </div>
        </div>

        <!-- Section 4: Recent Consumption Activity Log Table -->
        <div class="overview-group" style="margin-top:20px;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; border-bottom:1px solid var(--border-light); padding-bottom:6px;">
            <h4 style="font-size:0.95rem; font-weight:700; color:var(--text-second); margin:0; display:flex; align-items:center; gap:8px;">
              <span>📋</span> Recent Consumption Activity Log
            </h4>
            <a href="/consumption.html?branch=${encodeURIComponent(overviewBranch)}&tab=production" class="btn btn-sm btn-outline btn-nav-consumption-prod" style="font-size:0.8rem; color:var(--primary); font-weight:600; text-decoration:none; cursor:pointer; display:inline-flex; align-items:center; gap:4px; padding:4px 10px; border-radius:6px;">View All In Consumption Portal →</a>
          </div>
          <div class="card" style="padding:0; overflow:hidden;">
            <div style="overflow-x:auto;">
              <table class="users-table" style="width:100%; font-size:0.82rem; margin:0;">
                <thead>
                  <tr style="background:var(--bg, #f8fafc);">
                    <th style="padding:10px 12px;">DATE</th>
                    <th style="padding:10px 12px;">JOB NO</th>
                    <th style="padding:10px 12px;">CUSTOMER / PROJECT</th>
                    <th style="padding:10px 12px;">PRODUCT</th>
                    <th style="padding:10px 12px;">RAW MATERIAL</th>
                    <th style="padding:10px 12px; text-align:right;">FEED</th>
                    <th style="padding:10px 12px; text-align:right;">PLANNING</th>
                    <th style="padding:10px 12px; text-align:right;">S.LINE</th>
                    <th style="padding:10px 12px; text-align:right;">VULCAN</th>
                    <th style="padding:10px 12px; text-align:right;">OUTPUT (SQMT)</th>
                    <th style="padding:10px 12px; text-align:right;">SCRAP</th>
                    <th style="padding:10px 12px;">OPERATOR</th>
                  </tr>
                </thead>
                <tbody>
                  ${entries.length === 0 ? `
                    <tr><td colspan="12" style="text-align:center; padding:28px; color:var(--text-muted);">No consumption records found for this date range.</td></tr>
                  ` : entries.slice(0, 10).map((e, idx) => `
                    <tr style="border-bottom:1px solid var(--border-light);">
                      <td style="padding:8px 12px; font-weight:600;">${escapeHtml(e.date || '-')}</td>
                      <td style="padding:8px 12px; font-weight:700; color:var(--primary);">${escapeHtml(e.job_no || '-')}</td>
                      <td style="padding:8px 12px;">
                        <div style="font-weight:600; color:var(--text-primary);">${escapeHtml(e.customer_name || '-')}</div>
                        <div style="font-size:0.75rem; color:var(--text-muted);">${escapeHtml(e.project_name || '-')}</div>
                      </td>
                      <td style="padding:8px 12px;">${escapeHtml(e.product || '-')}</td>
                      <td style="padding:8px 12px; font-weight:600; color:#1F4E79;">${escapeHtml(e.raw_material || '-')}</td>
                      <td style="padding:8px 12px; text-align:right; font-weight:700;">${e.feed_qty || 0}</td>
                      <td style="padding:8px 12px; text-align:right;">${e.planning_sqmt || 0}</td>
                      <td style="padding:8px 12px; text-align:right; color:#1F4E79;">${e.sline_rmt || 0}</td>
                      <td style="padding:8px 12px; text-align:right; color:#ED7D31;">${e.vulcan_rmt || 0}</td>
                      <td style="padding:8px 12px; text-align:right; font-weight:700; color:var(--success);">${e.bill_qty_sqmt || 0}</td>
                      <td style="padding:8px 12px; text-align:right; color:${parseFloat(e.scrap_sqmt) > 0 ? '#dc2626' : 'var(--text-muted)'};">${e.scrap_sqmt || 0}</td>
                      <td style="padding:8px 12px; color:var(--text-muted);">${escapeHtml(e.created_by_name || '-')}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <!-- Section 5: Raw Material Inventory Health Table -->
        <div class="overview-group" style="margin-top:20px;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; border-bottom:1px solid var(--border-light); padding-bottom:6px;">
            <h4 style="font-size:0.95rem; font-weight:700; color:var(--text-second); margin:0; display:flex; align-items:center; gap:8px;">
              <span>🧱</span> Raw Material Stock Health &amp; Safety Thresholds
            </h4>
            <a href="/consumption.html?branch=${encodeURIComponent(overviewBranch)}&tab=balance" class="btn btn-sm btn-outline btn-nav-consumption-bal" style="font-size:0.8rem; color:var(--primary); font-weight:600; text-decoration:none; cursor:pointer; display:inline-flex; align-items:center; gap:4px; padding:4px 10px; border-radius:6px;">Open Full Inventory Balance →</a>
          </div>
          <div class="card" style="padding:0; overflow:hidden;">
            <div style="overflow-x:auto;">
              <table class="users-table" style="width:100%; font-size:0.82rem; margin:0;">
                <thead>
                  <tr style="background:var(--bg, #f8fafc);">
                    <th style="padding:10px 12px;">RAW MATERIAL NAME</th>
                    <th style="padding:10px 12px; text-align:right;">CURRENT STOCK</th>
                    <th style="padding:10px 12px; text-align:right;">MIN THRESHOLD</th>
                    <th style="padding:10px 12px; text-align:center;">UNIT</th>
                    <th style="padding:10px 12px; text-align:center;">STOCK STATUS</th>
                    <th style="padding:10px 12px; text-align:center;">ACTION</th>
                  </tr>
                </thead>
                <tbody>
                  ${rawMaterials.length === 0 ? `
                    <tr><td colspan="6" style="text-align:center; padding:28px; color:var(--text-muted);">No raw materials registered in this branch.</td></tr>
                  ` : rawMaterials.slice(0, 10).map(m => {
                    const curQty = parseFloat(m.qty) || 0;
                    const minQty = parseFloat(m.min_qty) || 0;
                    const uom = m.displayed_unit || m.purchased_unit || 'KG';
                    const isKg = uom.toLowerCase().includes('kg');
                    const compVal = (isKg && minQty < 100) ? (curQty / 1000) : curQty;
                    const isLow = (minQty > 0 && compVal < minQty) || (minQty === 0 && curQty <= 0);

                    return `
                      <tr style="border-bottom:1px solid var(--border-light); ${isLow ? 'background:#fff8f8;' : ''}">
                        <td style="padding:8px 12px; font-weight:600;">${escapeHtml(m.name || '-')}</td>
                        <td style="padding:8px 12px; text-align:right; font-weight:700; color:${isLow ? '#dc2626' : 'var(--text-primary)'};">${curQty.toLocaleString('en-IN', {minimumFractionDigits: 1, maximumFractionDigits: 2})}</td>
                        <td style="padding:8px 12px; text-align:right; color:var(--text-muted);">${minQty.toLocaleString('en-IN')}</td>
                        <td style="padding:8px 12px; text-align:center;"><span class="role-badge">${escapeHtml(uom)}</span></td>
                        <td style="padding:8px 12px; text-align:center;">
                          ${isLow ? `
                            <span style="display:inline-flex; align-items:center; gap:4px; padding:3px 8px; border-radius:999px; font-size:0.72rem; font-weight:700; background:#fee2e2; color:#b91c1c;">
                              🔴 Low Stock
                            </span>
                          ` : `
                            <span style="display:inline-flex; align-items:center; gap:4px; padding:3px 8px; border-radius:999px; font-size:0.72rem; font-weight:700; background:#dcfce7; color:#15803d;">
                              🟢 In Stock
                            </span>
                          `}
                        </td>
                        <td style="padding:8px 12px; text-align:center;">
                          <a href="/consumption.html?branch=${encodeURIComponent(overviewBranch)}&tab=balance" class="btn btn-outline btn-sm btn-nav-consumption-bal" style="padding:3px 8px; font-size:0.75rem; text-decoration:none; cursor:pointer;">View Balance</a>
                        </td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      `;

      // Attach navigation event handlers to ensure guaranteed redirect on click
      statsContainer.querySelectorAll('.btn-reorder-link').forEach(link => {
        link.onclick = (e) => {
          e.preventDefault();
          window.location.href = reorderTargetUrl;
        };
      });

      statsContainer.querySelectorAll('.btn-nav-consumption-prod').forEach(btn => {
        btn.onclick = (e) => {
          e.preventDefault();
          window.location.href = `/consumption.html?branch=${encodeURIComponent(overviewBranch)}&tab=production`;
        };
      });

      statsContainer.querySelectorAll('.btn-nav-consumption-bal').forEach(btn => {
        btn.onclick = (e) => {
          e.preventDefault();
          window.location.href = `/consumption.html?branch=${encodeURIComponent(overviewBranch)}&tab=balance`;
        };
      });

      // ─── Initialize Chart.js Charts ──────────────────────────────
      if (typeof Chart === 'undefined') {
        await new Promise((resolve, reject) => {
          const s = document.createElement('script');
          s.src = 'https://cdn.jsdelivr.net/npm/chart.js@4.4.4/dist/chart.umd.min.js';
          s.onload = resolve;
          s.onerror = reject;
          document.head.appendChild(s);
        });
      }

      // Cleanup existing charts
      activeCharts.forEach(c => { try { c.destroy(); } catch(e) {} });
      activeCharts = [];

      // 1. Chart: Top Materials Consumed (Doughnut)
      const ctxMat = document.getElementById('consumption-chart-materials')?.getContext('2d');
      if (ctxMat) {
        const matMap = {};
        entries.forEach(e => {
          const m = e.raw_material || 'Unspecified';
          matMap[m] = (matMap[m] || 0) + (parseFloat(e.feed_qty) || 0);
        });
        const sortedMatArr = Object.entries(matMap).sort((a, b) => b[1] - a[1]);
        const top5 = sortedMatArr.slice(0, 5);
        const otherSum = sortedMatArr.slice(5).reduce((acc, [, v]) => acc + v, 0);
        if (otherSum > 0) top5.push(['Others', otherSum]);

        const cMat = new Chart(ctxMat, {
          type: 'doughnut',
          data: {
            labels: top5.length > 0 ? top5.map(([n]) => n.length > 18 ? n.substring(0, 18) + '...' : n) : ['No Data'],
            datasets: [{
              data: top5.length > 0 ? top5.map(([, v]) => v) : [1],
              backgroundColor: ['#1F4E79', '#2E75B6', '#4EA72E', '#ED7D31', '#70AD47', '#A5A5A5']
            }]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { position: 'right' } }
          }
        });
        activeCharts.push(cMat);
      }

      // 2. Chart: Monthly Production vs Feed Volume (Bar)
      const ctxMon = document.getElementById('consumption-chart-monthly')?.getContext('2d');
      if (ctxMon) {
        const monthMap = {};
        entries.forEach(e => {
          const m = e.month || (e.date ? new Date(e.date).toLocaleString('en-IN', { month: 'short' }) : 'Unknown');
          if (!monthMap[m]) monthMap[m] = { feed: 0, prod: 0 };
          monthMap[m].feed += (parseFloat(e.feed_qty) || 0);
          monthMap[m].prod += (parseFloat(e.bill_qty_sqmt) || 0);
        });
        const months = Object.keys(monthMap);

        const cMon = new Chart(ctxMon, {
          type: 'bar',
          data: {
            labels: months.length > 0 ? months : ['No Data'],
            datasets: [
              {
                label: 'Material Feed (Units)',
                data: months.length > 0 ? months.map(m => monthMap[m].feed) : [0],
                backgroundColor: '#1F4E79',
                borderRadius: 4
              },
              {
                label: 'Output (Sqmt)',
                data: months.length > 0 ? months.map(m => monthMap[m].prod) : [0],
                backgroundColor: '#4EA72E',
                borderRadius: 4
              }
            ]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: { y: { beginAtZero: true } }
          }
        });
        activeCharts.push(cMon);
      }

      // 3. Chart: Machinery Fabrication Share (Doughnut)
      const ctxLine = document.getElementById('consumption-chart-lines')?.getContext('2d');
      if (ctxLine) {
        const cLine = new Chart(ctxLine, {
          type: 'doughnut',
          data: {
            labels: ['S-Line (RMT)', 'Vulcan (RMT)'],
            datasets: [{
              data: [sumSline, sumVulcan],
              backgroundColor: ['#1F4E79', '#ED7D31']
            }]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { position: 'right' } }
          }
        });
        activeCharts.push(cLine);
      }

      // 4. Chart: Finished Output vs Scrap Area (Bar)
      const ctxScr = document.getElementById('consumption-chart-scrap')?.getContext('2d');
      if (ctxScr) {
        const cScr = new Chart(ctxScr, {
          type: 'bar',
          data: {
            labels: ['Finished Area (Sqmt)', 'Planned Area (Sqmt)', 'Scrap Generated (Sqmt)'],
            datasets: [{
              label: 'Area (Sqmt)',
              data: [sumBillQty, sumPlanning, sumScrap],
              backgroundColor: ['#2E75B6', '#1F4E79', '#dc2626'],
              borderRadius: 4
            }]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: { y: { beginAtZero: true } }
          }
        });
        activeCharts.push(cScr);
      }

    } catch (e) {
      console.error('Error loading consumption overview content:', e);
      statsContainer.innerHTML = `
        <div class="card" style="padding:24px; text-align:center; color:#dc2626;">
          <p style="font-weight:600;">Failed to load consumption metrics.</p>
          <p style="font-size:0.8rem; color:var(--text-muted);">${escapeHtml(e.message)}</p>
        </div>
      `;
    }
  }

  // Initial load
  await loadAndDisplayData('', '');
}

async function renderTurnoverOverview(container, overviewBranch) {
  let activeMonth = overviewActiveMonth || 'all';
  let activeYear = overviewActiveYear || 'all';
  let activeFrom = '';
  let activeTo = '';

  const monthsList = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const yearsList = ['2024', '2025', '2026', '2027', '2028', '2029', '2030'];

  container.innerHTML = `
    <div class="card" style="margin-bottom:24px;">
      <div class="card-header"><h4>💹 Turnover Data &amp; Financial Summary — ${capitalize(overviewBranch)} Branch</h4></div>
      <div class="card-body">
        <div class="download-controls" style="display:flex; align-items:flex-end; gap:16px; flex-wrap:wrap;">
          <div class="form-group" style="margin-bottom:0;">
            <label class="form-label" style="font-weight:600; font-size:0.82rem; margin-bottom:4px; display:block;">📅 Month</label>
            <select id="turnover-overview-month" class="form-select" style="width:auto; min-width:140px; padding:6px 10px; font-size:0.85rem;">
              <option value="all">All Months</option>
              ${monthsList.map(m => `<option value="${m}" ${activeMonth === m ? 'selected' : ''}>${m}</option>`).join('')}
            </select>
          </div>
          <div class="form-group" style="margin-bottom:0;">
            <label class="form-label" style="font-weight:600; font-size:0.82rem; margin-bottom:4px; display:block;">📅 Year</label>
            <select id="turnover-overview-year" class="form-select" style="width:auto; min-width:120px; padding:6px 10px; font-size:0.85rem;">
              <option value="all">All Years</option>
              ${yearsList.map(y => `<option value="${y}" ${activeYear === y ? 'selected' : ''}>${y}</option>`).join('')}
            </select>
          </div>
          <div class="form-group" style="margin-bottom:0;">
            <label class="form-label" style="font-weight:600; font-size:0.82rem; margin-bottom:4px; display:block;">📅 From Date</label>
            <input type="date" id="turnover-overview-from" class="form-input" style="width:auto; padding:6px 10px; font-size:0.85rem;" />
          </div>
          <div class="form-group" style="margin-bottom:0;">
            <label class="form-label" style="font-weight:600; font-size:0.82rem; margin-bottom:4px; display:block;">📅 To Date</label>
            <input type="date" id="turnover-overview-to" class="form-input" style="width:auto; padding:6px 10px; font-size:0.85rem;" />
          </div>
          <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
            <button id="btn-download-turnover-excel" class="btn btn-primary" style="font-weight:600;">⬇ Download Turnover (.xlsx)</button>
            <button id="btn-download-mis-excel" class="btn btn-outline" style="font-weight:600;">📊 Download MIS (.xlsx)</button>
            <button id="btn-reset-turnover-filters" class="btn btn-outline" style="font-weight:600;">Reset</button>
          </div>
        </div>
      </div>
    </div>

    <div id="turnover-kpi-grid" class="overview-stats" style="display:grid; grid-template-columns:repeat(auto-fit, minmax(240px, 1fr)); gap:16px; margin-bottom:24px;">
      <div class="stat-card"><div class="stat-card-label">LOADING...</div><div class="stat-card-value">—</div></div>
    </div>

    <div class="card" style="margin-bottom:24px;">
      <div class="card-header"><h4>📊 Month-Wise Turnover Breakdown</h4></div>
      <div class="card-body" style="padding:0; overflow-x:auto;">
        <table class="table" style="width:100%; border-collapse:collapse; font-size:0.85rem;">
          <thead>
            <tr style="background:#f8fafc; border-bottom:1px solid #e2e8f0; text-align:left;">
              <th style="padding:10px 14px;">Month</th>
              <th style="padding:10px 14px; text-align:right;">Comm. Invoices</th>
              <th style="padding:10px 14px; text-align:right;">Comm. Taxable (₹)</th>
              <th style="padding:10px 14px; text-align:right;">Comm. GST (₹)</th>
              <th style="padding:10px 14px; text-align:right;">Comm. Grand Total (₹)</th>
              <th style="padding:10px 14px; text-align:right;">Billing Entries</th>
              <th style="padding:10px 14px; text-align:right;">Billing Turnover (₹)</th>
              <th style="padding:10px 14px; text-align:right;">Amount Received (₹)</th>
              <th style="padding:10px 14px; text-align:right;">Purchase/WO Spend (₹)</th>
            </tr>
          </thead>
          <tbody id="turnover-monthly-tbody">
            <tr><td colspan="9" style="text-align:center; padding:24px; color:#64748b;">Loading monthly breakdown...</td></tr>
          </tbody>
        </table>
      </div>
    </div>

    <div class="card">
      <div class="card-header"><h4>🏢 Party / Customer-Wise Turnover</h4></div>
      <div class="card-body" style="padding:0; overflow-x:auto;">
        <table class="table" style="width:100%; border-collapse:collapse; font-size:0.85rem;">
          <thead>
            <tr style="background:#f8fafc; border-bottom:1px solid #e2e8f0; text-align:left;">
              <th style="padding:10px 14px;">SI NO</th>
              <th style="padding:10px 14px;">Party / Customer Name</th>
              <th style="padding:10px 14px; text-align:right;">Comm. Invoices</th>
              <th style="padding:10px 14px; text-align:right;">Comm. Grand Total (₹)</th>
              <th style="padding:10px 14px; text-align:right;">Billing Entries</th>
              <th style="padding:10px 14px; text-align:right;">Billing Turnover (₹)</th>
              <th style="padding:10px 14px; text-align:right;">Combined Turnover (₹)</th>
            </tr>
          </thead>
          <tbody id="turnover-party-tbody">
            <tr><td colspan="7" style="text-align:center; padding:24px; color:#64748b;">Loading party breakdown...</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  `;

  const fmtINR = (val) => '₹' + Number(val || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const loadTurnoverData = async () => {
    const qs = new URLSearchParams({
      branch: overviewBranch || 'all',
      month: activeMonth || 'all',
      year: activeYear || 'all',
      from_date: activeFrom || '',
      to_date: activeTo || ''
    });

    try {
      const res = await apiFetch(`/accounts/turnover-data?${qs.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load turnover data');

      const s = data.summary || {};
      const kpiGrid = document.getElementById('turnover-kpi-grid');
      if (kpiGrid) {
        const valStyle = 'font-size:clamp(1.1rem, 1.5vw, 1.4rem); line-height:1.25; overflow-wrap:anywhere;';
        kpiGrid.innerHTML = `
          <div class="stat-card" style="min-width:0;">
            <div class="stat-card-label">COMMERCIAL TURNOVER (TAXABLE)</div>
            <div class="stat-card-value" style="color:#4f46e5; ${valStyle}">${fmtINR(s.commercial_taxable)}</div>
            <div style="font-size:0.75rem; color:#64748b; margin-top:4px;">${s.commercial_count || 0} commercial invoices</div>
          </div>
          <div class="stat-card" style="min-width:0;">
            <div class="stat-card-label">COMMERCIAL GRAND TOTAL (INCL. GST)</div>
            <div class="stat-card-value" style="color:#059669; ${valStyle}">${fmtINR(s.commercial_grand_total)}</div>
            <div style="font-size:0.75rem; color:#64748b; margin-top:4px;">GST: ${fmtINR(s.commercial_gst)}</div>
          </div>
          <div class="stat-card" style="min-width:0;">
            <div class="stat-card-label">BILLING DATA TURNOVER</div>
            <div class="stat-card-value" style="color:#0284c7; ${valStyle}">${fmtINR(s.billing_total)}</div>
            <div style="font-size:0.75rem; color:#64748b; margin-top:4px;">${s.billing_count || 0} billing entries</div>
          </div>
          <div class="stat-card" style="min-width:0;">
            <div class="stat-card-label">AMOUNT RECEIVED</div>
            <div class="stat-card-value" style="color:#16a34a; ${valStyle}">${fmtINR(s.received_total)}</div>
            <div style="font-size:0.75rem; color:#64748b; margin-top:4px;">Collections recorded</div>
          </div>
          <div class="stat-card" style="min-width:0;">
            <div class="stat-card-label">PURCHASE &amp; WO SPEND</div>
            <div class="stat-card-value" style="color:#d97706; ${valStyle}">${fmtINR(s.total_procurement)}</div>
            <div style="font-size:0.75rem; color:#64748b; margin-top:4px;">PO: ${fmtINR(s.po_spend)} • WO: ${fmtINR(s.wo_spend)}</div>
          </div>
          <div class="stat-card" style="min-width:0;">
            <div class="stat-card-label">AMOUNT PAID (OUTFLOW)</div>
            <div class="stat-card-value" style="color:#dc2626; ${valStyle}">${fmtINR(s.paid_total)}</div>
            <div style="font-size:0.75rem; color:#64748b; margin-top:4px;">Vendor payments made</div>
          </div>
        `;
      }

      const mBody = document.getElementById('turnover-monthly-tbody');
      if (mBody) {
        const rows = data.monthly_breakdown || [];
        if (rows.length === 0) {
          mBody.innerHTML = '<tr><td colspan="9" style="text-align:center; padding:24px; color:#64748b;">No turnover records found for the selected filters.</td></tr>';
        } else {
          mBody.innerHTML = rows.map(r => `
            <tr style="border-bottom:1px solid #f1f5f9;">
              <td style="padding:10px 14px; font-weight:600;">${escapeHtml(r.month)}</td>
              <td style="padding:10px 14px; text-align:right;">${r.commercial_count}</td>
              <td style="padding:10px 14px; text-align:right;">${fmtINR(r.commercial_taxable)}</td>
              <td style="padding:10px 14px; text-align:right;">${fmtINR(r.commercial_gst)}</td>
              <td style="padding:10px 14px; text-align:right; font-weight:600; color:#059669;">${fmtINR(r.commercial_grand_total)}</td>
              <td style="padding:10px 14px; text-align:right;">${r.billing_count}</td>
              <td style="padding:10px 14px; text-align:right; font-weight:600; color:#0284c7;">${fmtINR(r.billing_total)}</td>
              <td style="padding:10px 14px; text-align:right; color:#16a34a;">${fmtINR(r.received_total)}</td>
              <td style="padding:10px 14px; text-align:right; color:#d97706;">${fmtINR(r.procurement_total)}</td>
            </tr>
          `).join('') + `
            <tr style="background:#eff6ff; font-weight:700; border-top:2px solid #bfdbfe;">
              <td style="padding:10px 14px;">TOTAL</td>
              <td style="padding:10px 14px; text-align:right;">${s.commercial_count || 0}</td>
              <td style="padding:10px 14px; text-align:right;">${fmtINR(s.commercial_taxable)}</td>
              <td style="padding:10px 14px; text-align:right;">${fmtINR(s.commercial_gst)}</td>
              <td style="padding:10px 14px; text-align:right; color:#059669;">${fmtINR(s.commercial_grand_total)}</td>
              <td style="padding:10px 14px; text-align:right;">${s.billing_count || 0}</td>
              <td style="padding:10px 14px; text-align:right; color:#0284c7;">${fmtINR(s.billing_total)}</td>
              <td style="padding:10px 14px; text-align:right; color:#16a34a;">${fmtINR(s.received_total)}</td>
              <td style="padding:10px 14px; text-align:right; color:#d97706;">${fmtINR(s.total_procurement)}</td>
            </tr>
          `;
        }
      }

      const pBody = document.getElementById('turnover-party-tbody');
      if (pBody) {
        const pRows = data.party_breakdown || [];
        if (pRows.length === 0) {
          pBody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:24px; color:#64748b;">No party-wise turnover data found.</td></tr>';
        } else {
          pBody.innerHTML = pRows.map((p, idx) => `
            <tr style="border-bottom:1px solid #f1f5f9;">
              <td style="padding:10px 14px;">${idx + 1}</td>
              <td style="padding:10px 14px; font-weight:600;">${escapeHtml(p.party_name)}</td>
              <td style="padding:10px 14px; text-align:right;">${p.commercial_count}</td>
              <td style="padding:10px 14px; text-align:right;">${fmtINR(p.commercial_total)}</td>
              <td style="padding:10px 14px; text-align:right;">${p.billing_count}</td>
              <td style="padding:10px 14px; text-align:right;">${fmtINR(p.billing_total)}</td>
              <td style="padding:10px 14px; text-align:right; font-weight:700; color:#4f46e5;">${fmtINR(p.combined_total)}</td>
            </tr>
          `).join('');
        }
      }
    } catch (err) {
      const kpiGrid = document.getElementById('turnover-kpi-grid');
      if (kpiGrid) kpiGrid.innerHTML = `<div class="stat-card" style="grid-column:1/-1; color:#dc2626;">Error loading turnover data: ${escapeHtml(err.message)}</div>`;
    }
  };

  document.getElementById('turnover-overview-month')?.addEventListener('change', (e) => {
    activeMonth = e.target.value;
    loadTurnoverData();
  });
  document.getElementById('turnover-overview-year')?.addEventListener('change', (e) => {
    activeYear = e.target.value;
    loadTurnoverData();
  });
  document.getElementById('turnover-overview-from')?.addEventListener('change', (e) => {
    activeFrom = e.target.value;
    loadTurnoverData();
  });
  document.getElementById('turnover-overview-to')?.addEventListener('change', (e) => {
    activeTo = e.target.value;
    loadTurnoverData();
  });
  document.getElementById('btn-reset-turnover-filters')?.addEventListener('click', () => {
    activeMonth = 'all';
    activeYear = 'all';
    activeFrom = '';
    activeTo = '';
    const mEl = document.getElementById('turnover-overview-month');
    const yEl = document.getElementById('turnover-overview-year');
    const fEl = document.getElementById('turnover-overview-from');
    const tEl = document.getElementById('turnover-overview-to');
    if (mEl) mEl.value = 'all';
    if (yEl) yEl.value = 'all';
    if (fEl) fEl.value = '';
    if (tEl) tEl.value = '';
    loadTurnoverData();
  });
  document.getElementById('btn-download-turnover-excel')?.addEventListener('click', async () => {
    const qs = new URLSearchParams({
      branch: overviewBranch || 'all',
      month: activeMonth || 'all',
      year: activeYear || 'all',
      from_date: activeFrom || '',
      to_date: activeTo || ''
    });
    try {
      const res = await apiFetch(`/accounts/download-turnover?${qs.toString()}`);
      if (!res.ok) throw new Error('Download failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Turnover_Data_${overviewBranch || 'all'}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      if (typeof showToast === 'function') showToast('Failed to download turnover Excel: ' + err.message, 'error');
      else alert('Failed to download turnover Excel: ' + err.message);
    }
  });
  document.getElementById('btn-download-mis-excel')?.addEventListener('click', async () => {
    const qs = new URLSearchParams({
      branch: overviewBranch || 'all',
      year: activeYear || 'all'
    });
    try {
      const res = await apiFetch(`/accounts/download-mis?${qs.toString()}`);
      if (!res.ok) throw new Error('Download failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `MIS_Data_${overviewBranch || 'all'}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      if (typeof showToast === 'function') showToast('Failed to download MIS Excel: ' + err.message, 'error');
      else alert('Failed to download MIS Excel: ' + err.message);
    }
  });

  await loadTurnoverData();
}

async function renderMisOverview(container, overviewBranch) {
  const br = overviewBranch || 'all';
  const fmtINR = (v) => '₹' + Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const valStyle = 'font-size:clamp(1.05rem, 1.4vw, 1.35rem); line-height:1.25; overflow-wrap:anywhere;';
  let activeYear = overviewActiveYear || 'all';
  let currentManualInputs = {};
  const FY_MONTHS_FULL = ['April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December', 'January', 'February', 'March'];

  container.innerHTML = `
    <div class="card" style="margin-bottom:16px;">
      <div class="card-header" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
        <div>
          <h4 style="margin:0;">📊 Management MIS Dashboard — ${capitalize(br)} Branch</h4>
          <small style="color:#64748b;">15-sheet FY Management Information System workbook (P&amp;L, Sales, Purchase, Overheads, Stock &amp; CapEx)</small>
        </div>
        <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
          <select id="mis-overview-year" class="form-select" style="width:auto; min-width:130px; padding:6px 10px; font-size:0.85rem;">
            <option value="all" ${activeYear === 'all' ? 'selected' : ''}>FY 2026-27 (All)</option>
            <option value="2026" ${activeYear === '2026' ? 'selected' : ''}>2026</option>
            <option value="2025" ${activeYear === '2025' ? 'selected' : ''}>2025</option>
          </select>
          <button id="btn-mis-tab-download" class="btn btn-primary" style="font-weight:600;">⬇ Download MIS (.xlsx)</button>
        </div>
      </div>
      <div class="card-body" style="padding:12px 16px; background:#f8fafc; border-top:1px solid #e2e8f0; display:flex; flex-wrap:wrap; gap:8px; align-items:center;">
        <span style="font-size:0.82rem; font-weight:700; color:#334155; margin-right:4px;">Add / Edit MIS Inputs:</span>
        <button class="btn btn-outline btn-sm mis-input-trigger" data-mis-section="stock" style="font-weight:600;">📦 Opening &amp; Closing Stock</button>
        <button class="btn btn-outline btn-sm mis-input-trigger" data-mis-section="staff" style="font-weight:600;">👥 Staff Cost</button>
        <button class="btn btn-outline btn-sm mis-input-trigger" data-mis-section="provisions" style="font-weight:600;">📋 Monthly Provisions</button>
        <button class="btn btn-outline btn-sm mis-input-trigger" data-mis-section="factory" style="font-weight:600;">🏭 Factory Fixed Bills</button>
        <button class="btn btn-outline btn-sm mis-input-trigger" data-mis-section="capex" style="font-weight:600;">🏗️ Capital Expenditure</button>
      </div>
    </div>

    <div id="mis-kpi-grid" class="overview-stats" style="display:grid; grid-template-columns:repeat(auto-fit, minmax(200px, 1fr)); gap:16px; margin-bottom:24px;">
      <div class="stat-card"><div class="stat-card-label">Loading MIS summary...</div></div>
    </div>

    <div class="card" style="margin-bottom:24px;">
      <div class="card-header"><h4>📅 Month-Wise MIS Performance (FY Apr – Mar)</h4></div>
      <div class="card-body" style="padding:0; overflow-x:auto;">
        <table class="data-table" style="width:100%; border-collapse:collapse;">
          <thead>
            <tr style="background:#f8fafc; border-bottom:2px solid #e2e8f0;">
              <th style="padding:10px 12px; text-align:left;">Month</th>
              <th style="padding:10px 12px; text-align:right;">Sales (₹)</th>
              <th style="padding:10px 12px; text-align:right;">Purchase (₹)</th>
              <th style="padding:10px 12px; text-align:right;">Staff Cost (₹)</th>
              <th style="padding:10px 12px; text-align:right;">Overheads (₹)</th>
              <th style="padding:10px 12px; text-align:right;">Closing Stock (₹)</th>
              <th style="padding:10px 12px; text-align:right;">Gross Profit (₹)</th>
              <th style="padding:10px 12px; text-align:right;">Provisions (₹)</th>
              <th style="padding:10px 12px; text-align:right;">Net Profit (₹)</th>
            </tr>
          </thead>
          <tbody id="mis-monthly-tbody">
            <tr><td colspan="9" style="text-align:center; padding:24px; color:#64748b;">Loading...</td></tr>
          </tbody>
        </table>
      </div>
    </div>

    <div class="card">
      <div class="card-header"><h4>📑 Included Workbook Sheets (15 Sheets)</h4></div>
      <div class="card-body" id="mis-sheets-list" style="display:flex; flex-wrap:wrap; gap:8px;"></div>
    </div>

    <div id="mis-input-modal" style="display:none; position:fixed; inset:0; background:rgba(15,23,42,0.55); z-index:9999; align-items:center; justify-content:center; padding:16px;">
      <div style="background:#fff; border-radius:12px; max-width:980px; width:100%; max-height:90vh; display:flex; flex-direction:column; box-shadow:0 20px 50px rgba(0,0,0,0.25);">
        <div style="padding:14px 20px; border-bottom:1px solid #e2e8f0; display:flex; justify-content:space-between; align-items:center;">
          <h4 id="mis-modal-title" style="margin:0; font-size:1.05rem;">Edit MIS Inputs</h4>
          <button id="mis-modal-close" class="btn btn-outline btn-sm">✕ Close</button>
        </div>
        <div id="mis-modal-body" style="padding:16px 20px; overflow-y:auto; flex:1;"></div>
        <div style="padding:12px 20px; border-top:1px solid #e2e8f0; display:flex; justify-content:flex-end; gap:8px; background:#f8fafc; border-radius:0 0 12px 12px;">
          <button id="mis-modal-cancel" class="btn btn-outline">Cancel</button>
          <button id="mis-modal-save" class="btn btn-primary" style="font-weight:600;">💾 Save MIS Inputs</button>
        </div>
      </div>
    </div>
  `;

  const loadMisData = async () => {
    try {
      const qs = new URLSearchParams({ branch: br, year: activeYear || 'all' });
      const res = await apiFetch(`/accounts/mis-data?${qs.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load MIS data');

      currentManualInputs = data.manualInputs || {};
      const k = data.kpis || {};
      const kpiGrid = document.getElementById('mis-kpi-grid');
      if (kpiGrid) {
        kpiGrid.innerHTML = `
          <div class="stat-card" style="border-left:4px solid #1f4e78;">
            <div class="stat-card-label">TOTAL SALES</div>
            <div class="stat-card-value" style="${valStyle} color:#1f4e78;">${fmtINR(k.totalSales)}</div>
            <div class="stat-card-sub">Commercial &amp; Billing data</div>
          </div>
          <div class="stat-card" style="border-left:4px solid #0284c7;">
            <div class="stat-card-label">TOTAL PURCHASE</div>
            <div class="stat-card-value" style="${valStyle} color:#0284c7;">${fmtINR(k.totalPurchase)}</div>
            <div class="stat-card-sub">PO + WO basic value</div>
          </div>
          <div class="stat-card" style="border-left:4px solid #7c3aed;">
            <div class="stat-card-label">CLOSING STOCK (LATEST)</div>
            <div class="stat-card-value" style="${valStyle} color:#7c3aed;">${k.closingStock !== null && k.closingStock !== undefined ? fmtINR(k.closingStock) : '—'}</div>
            <div class="stat-card-sub">${k.closingStock ? 'Entered via Stock inputs' : 'Enter Closing Stock to unlock Profit'}</div>
          </div>
          <div class="stat-card" style="border-left:4px solid ${(k.grossProfit || 0) >= 0 ? '#059669' : '#dc2626'};">
            <div class="stat-card-label">GROSS PROFIT</div>
            <div class="stat-card-value" style="${valStyle} color:${(k.grossProfit || 0) >= 0 ? '#059669' : '#dc2626'};">${k.grossProfit !== null && k.grossProfit !== undefined ? fmtINR(k.grossProfit) : '—'}</div>
            <div class="stat-card-sub">Requires Closing Stock</div>
          </div>
          <div class="stat-card" style="border-left:4px solid ${(k.netProfit || 0) >= 0 ? '#16a34a' : '#dc2626'};">
            <div class="stat-card-label">NET PROFIT (MIS)</div>
            <div class="stat-card-value" style="${valStyle} color:${(k.netProfit || 0) >= 0 ? '#16a34a' : '#dc2626'};">${k.netProfit !== null && k.netProfit !== undefined ? fmtINR(k.netProfit) : '—'}</div>
            <div class="stat-card-sub">Gross Profit minus Overheads &amp; Provisions</div>
          </div>
        `;
      }

      const tbody = document.getElementById('mis-monthly-tbody');
      if (tbody) {
        const rows = data.monthly || [];
        tbody.innerHTML = rows.map((r) => `
          <tr style="border-bottom:1px solid #f1f5f9;">
            <td style="padding:10px 12px; font-weight:600;">${escapeHtml(r.month)}</td>
            <td style="padding:10px 12px; text-align:right;">${fmtINR(r.sales)}</td>
            <td style="padding:10px 12px; text-align:right;">${fmtINR(r.purchase)}</td>
            <td style="padding:10px 12px; text-align:right;">${fmtINR(r.staffCost)}</td>
            <td style="padding:10px 12px; text-align:right;">${fmtINR(r.overhead)}</td>
            <td style="padding:10px 12px; text-align:right;">${r.closingStock !== null && r.closingStock !== undefined ? fmtINR(r.closingStock) : '—'}</td>
            <td style="padding:10px 12px; text-align:right; font-weight:600; color:${(r.grossProfit || 0) >= 0 ? '#059669' : '#dc2626'};">${r.grossProfit !== null && r.grossProfit !== undefined ? fmtINR(r.grossProfit) : '—'}</td>
            <td style="padding:10px 12px; text-align:right;">${fmtINR(r.provisions)}</td>
            <td style="padding:10px 12px; text-align:right; font-weight:700; color:${(r.netProfit || 0) >= 0 ? '#16a34a' : '#dc2626'};">${r.netProfit !== null && r.netProfit !== undefined ? fmtINR(r.netProfit) : '—'}</td>
          </tr>
        `).join('');
      }

      const sheetsDiv = document.getElementById('mis-sheets-list');
      if (sheetsDiv) {
        sheetsDiv.innerHTML = (data.sheets || []).map((s, i) => `
          <span style="background:#eaf2f8; color:#17365d; border:1px solid #cbd5e1; padding:4px 10px; border-radius:999px; font-size:0.8rem; font-weight:600;">${i + 1}. ${escapeHtml(s)}</span>
        `).join('');
      }
    } catch (err) {
      const kpiGrid = document.getElementById('mis-kpi-grid');
      if (kpiGrid) kpiGrid.innerHTML = `<div class="stat-card" style="grid-column:1/-1; color:#dc2626;">Error loading MIS data: ${escapeHtml(err.message)}</div>`;
    }
  };

  const modalEl = document.getElementById('mis-input-modal');
  const modalTitle = document.getElementById('mis-modal-title');
  const modalBody = document.getElementById('mis-modal-body');
  let activeModalSection = null;

  const closeModal = () => {
    if (modalEl) modalEl.style.display = 'none';
    activeModalSection = null;
  };
  document.getElementById('mis-modal-close')?.addEventListener('click', closeModal);
  document.getElementById('mis-modal-cancel')?.addEventListener('click', closeModal);

  const renderGridModal = (title, mapKey, cols, extraHtml = '') => {
    const store = currentManualInputs[mapKey] || {};
    modalTitle.textContent = title;
    modalBody.innerHTML = `
      ${extraHtml}
      <div style="display:flex; justify-content:flex-end; margin-bottom:8px;">
        <button type="button" id="mis-copy-apr-btn" class="btn btn-outline btn-sm">📋 Copy April values to all months</button>
      </div>
      <div style="overflow-x:auto;">
        <table class="data-table" style="width:100%; border-collapse:collapse; font-size:0.85rem;">
          <thead>
            <tr style="background:#f8fafc; border-bottom:2px solid #e2e8f0;">
              <th style="padding:8px 10px; text-align:left;">Month</th>
              ${cols.map(c => `<th style="padding:8px 10px; text-align:right;">${escapeHtml(c.label)}</th>`).join('')}
            </tr>
          </thead>
          <tbody>
            ${FY_MONTHS_FULL.map(m => {
              const rowObj = store[m] || {};
              return `
                <tr style="border-bottom:1px solid #f1f5f9;">
                  <td style="padding:6px 10px; font-weight:600;">${m}</td>
                  ${cols.map(c => `
                    <td style="padding:6px 8px;">
                      <input type="number" step="0.01" min="0" class="form-input mis-grid-input" data-month="${m}" data-key="${c.key}" value="${Number(rowObj[c.key] || 0) || ''}" placeholder="0" style="width:120px; text-align:right; padding:4px 8px;" />
                    </td>
                  `).join('')}
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;
    document.getElementById('mis-copy-apr-btn')?.addEventListener('click', () => {
      cols.forEach(c => {
        const aprEl = modalBody.querySelector(`.mis-grid-input[data-month="April"][data-key="${c.key}"]`);
        const val = aprEl ? aprEl.value : '';
        modalBody.querySelectorAll(`.mis-grid-input[data-key="${c.key}"]`).forEach(el => {
          el.value = val;
        });
      });
    });
  };

  const renderCapExModal = () => {
    const items = Array.isArray(currentManualInputs.capitalExpenditure) ? [...currentManualInputs.capitalExpenditure] : [];
    modalTitle.textContent = '🏗️ Capital Expenditure (Excluded from P&L Net Profit)';
    const drawRows = () => {
      const tbody = document.getElementById('mis-capex-tbody');
      if (!tbody) return;
      if (items.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:16px; color:#64748b;">No capital expenditure entries yet. Click "+ Add CapEx Row" below.</td></tr>';
        return;
      }
      tbody.innerHTML = items.map((it, idx) => `
        <tr style="border-bottom:1px solid #f1f5f9;">
          <td style="padding:6px;"><input type="date" class="form-input mis-capex-field" data-idx="${idx}" data-f="date" value="${escapeHtml(it.date || '')}" style="padding:4px 6px;" /></td>
          <td style="padding:6px;"><input type="text" class="form-input mis-capex-field" data-idx="${idx}" data-f="particulars" value="${escapeHtml(it.particulars || '')}" placeholder="Vendor / Party" style="padding:4px 6px;" /></td>
          <td style="padding:6px;"><input type="text" class="form-input mis-capex-field" data-idx="${idx}" data-f="voucherType" value="${escapeHtml(it.voucherType || 'Plant & Machinery')}" style="padding:4px 6px;" /></td>
          <td style="padding:6px;"><input type="number" step="0.01" min="0" class="form-input mis-capex-field" data-idx="${idx}" data-f="amount" value="${Number(it.amount || 0) || ''}" placeholder="0" style="width:120px; text-align:right; padding:4px 6px;" /></td>
          <td style="padding:6px;"><input type="text" class="form-input mis-capex-field" data-idx="${idx}" data-f="narration" value="${escapeHtml(it.narration || '')}" placeholder="Description / Bill No" style="padding:4px 6px;" /></td>
          <td style="padding:6px;"><button type="button" class="btn btn-outline btn-sm mis-capex-del" data-idx="${idx}" style="color:#dc2626;">✕</button></td>
        </tr>
      `).join('');
      tbody.querySelectorAll('.mis-capex-field').forEach(el => {
        el.addEventListener('input', (e) => {
          const i = Number(e.target.dataset.idx);
          const f = e.target.dataset.f;
          items[i][f] = f === 'amount' ? Number(e.target.value || 0) : e.target.value;
        });
      });
      tbody.querySelectorAll('.mis-capex-del').forEach(btn => {
        btn.addEventListener('click', (e) => {
          items.splice(Number(e.target.dataset.idx), 1);
          drawRows();
        });
      });
    };
    modalBody.innerHTML = `
      <div style="margin-bottom:10px;">
        <button type="button" id="mis-capex-add" class="btn btn-outline btn-sm">+ Add CapEx Row</button>
      </div>
      <div style="overflow-x:auto;">
        <table class="data-table" style="width:100%; border-collapse:collapse; font-size:0.85rem;">
          <thead>
            <tr style="background:#f8fafc; border-bottom:2px solid #e2e8f0;">
              <th style="padding:8px;">Date</th>
              <th style="padding:8px;">Particulars</th>
              <th style="padding:8px;">Voucher Type</th>
              <th style="padding:8px; text-align:right;">Basic Value (₹)</th>
              <th style="padding:8px;">Narration</th>
              <th style="padding:8px;"></th>
            </tr>
          </thead>
          <tbody id="mis-capex-tbody"></tbody>
        </table>
      </div>
    `;
    modalBody._capexItems = items;
    drawRows();
    document.getElementById('mis-capex-add')?.addEventListener('click', () => {
      items.push({ date: '', particulars: '', voucherType: 'Plant & Machinery', amount: 0, narration: '' });
      drawRows();
    });
  };

  container.querySelectorAll('.mis-input-trigger').forEach(btn => {
    btn.addEventListener('click', () => {
      activeModalSection = btn.dataset.misSection;
      if (activeModalSection === 'stock') {
        renderGridModal(
          '📦 Opening Stock & Monthly Closing Stock (₹)',
          'closingStock',
          [
            { key: 'coilSpares', label: 'Coil, Spares & Scrap' },
            { key: 'insulation', label: 'Insulation' },
            { key: 'finishedGoods', label: 'Finished Goods' },
            { key: 'others', label: 'Others' },
          ],
          `
            <div style="background:#eaf2f8; padding:12px 14px; border-radius:8px; margin-bottom:12px; display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px;">
              <div>
                <strong>FY Opening Stock (April 1st, ₹)</strong>
                <div style="font-size:0.78rem; color:#475569;">Used in MIS Monthly Summary cell B3; subsequent months roll forward from previous Closing Stock.</div>
              </div>
              <input type="number" step="0.01" min="0" id="mis-opening-stock-input" class="form-input" value="${Number(currentManualInputs.openingStock || 0) || ''}" placeholder="0" style="width:180px; text-align:right; font-weight:700;" />
            </div>
          `
        );
      } else if (activeModalSection === 'staff') {
        renderGridModal('👥 Monthly Staff Cost (₹)', 'staffCost', [
          { key: 'salariesWages', label: 'Salaries & Wages' },
          { key: 'directorsRemuneration', label: 'Directors Remun.' },
          { key: 'directorsConveyance', label: 'Directors Conv.' },
          { key: 'pfEsi', label: 'PF / ESI' },
          { key: 'rentStaff', label: 'Staff Rent' },
          { key: 'otherStaffCost', label: 'Welfare / Other' },
        ]);
      } else if (activeModalSection === 'provisions') {
        renderGridModal('📋 Monthly Provisions (₹)', 'provisions', [
          { key: 'auditFees', label: 'Audit Fees' },
          { key: 'depreciation', label: 'Depreciation' },
          { key: 'gratuity', label: 'Gratuity' },
          { key: 'propertyTax', label: 'Property Tax' },
        ]);
      } else if (activeModalSection === 'factory') {
        renderGridModal('🏭 Factory Fixed Monthly Bills (₹)', 'factoryFixed', [
          { key: 'outsourceManpower', label: 'Outsource Manpower' },
          { key: 'outsourceOt', label: 'Outsource OT' },
          { key: 'securityCharges', label: 'Security Charges' },
          { key: 'electricityCharges', label: 'BESCOM Electricity' },
        ]);
      } else if (activeModalSection === 'capex') {
        renderCapExModal();
      }
      if (modalEl) modalEl.style.display = 'flex';
    });
  });

  document.getElementById('mis-modal-save')?.addEventListener('click', async () => {
    try {
      const payload = { ...currentManualInputs };
      const collectGrid = (mapKey) => {
        const out = {};
        modalBody.querySelectorAll('.mis-grid-input').forEach(el => {
          const m = el.dataset.month;
          const k = el.dataset.key;
          if (!out[m]) out[m] = {};
          out[m][k] = Number(el.value || 0);
        });
        payload[mapKey] = out;
      };
      if (activeModalSection === 'stock') {
        payload.openingStock = Number(document.getElementById('mis-opening-stock-input')?.value || 0);
        collectGrid('closingStock');
      } else if (activeModalSection === 'staff') {
        collectGrid('staffCost');
      } else if (activeModalSection === 'provisions') {
        collectGrid('provisions');
      } else if (activeModalSection === 'factory') {
        collectGrid('factoryFixed');
      } else if (activeModalSection === 'capex') {
        payload.capitalExpenditure = (modalBody._capexItems || []).filter(it => Number(it.amount) > 0 || (it.particulars && it.particulars.trim()));
      }

      const res = await apiFetch('/accounts/mis-inputs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ branch: br, year: activeYear || 'all', inputs: payload }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save MIS inputs');
      closeModal();
      if (typeof showToast === 'function') showToast('MIS inputs saved successfully!', 'success');
      await loadMisData();
    } catch (err) {
      if (typeof showToast === 'function') showToast('Failed to save MIS inputs: ' + err.message, 'error');
      else alert('Failed to save MIS inputs: ' + err.message);
    }
  });

  document.getElementById('mis-overview-year')?.addEventListener('change', (e) => {
    activeYear = e.target.value;
    loadMisData();
  });

  document.getElementById('btn-mis-tab-download')?.addEventListener('click', async () => {
    const qs = new URLSearchParams({ branch: br, year: activeYear || 'all' });
    try {
      const res = await apiFetch(`/accounts/download-mis?${qs.toString()}`);
      if (!res.ok) throw new Error('Download failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `MIS_Data_${br}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      if (typeof showToast === 'function') showToast('Failed to download MIS Excel: ' + err.message, 'error');
      else alert('Failed to download MIS Excel: ' + err.message);
    }
  });

  await loadMisData();
}

async function renderAccountsOverview(container, overviewBranch) {
  const m = overviewActiveMonth || 'all';
  const y = overviewActiveYear || 'all';
  const br = (overviewBranch || 'maalur').toLowerCase();
  const fmtINR = (v) => '₹' + Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const valStyle = 'font-size:clamp(1.05rem, 1.4vw, 1.35rem); line-height:1.25; overflow-wrap:anywhere;';
  const periodLabel = (m !== 'all' || y !== 'all') ? `${m !== 'all' ? m : 'All Months'} ${y !== 'all' ? y : 'All Years'}` : 'All Periods';

  try {
    const qs = `branch=${encodeURIComponent(br)}&month=${encodeURIComponent(m)}&year=${encodeURIComponent(y)}`;
    const [billRes, commRes, recRes, payRes] = await Promise.all([
      apiFetch(`/accounts/billing-data?${qs}`),
      apiFetch(`/accounts/commercial-data?${qs}`),
      apiFetch(`/accounts/receivable-data?${qs}`),
      apiFetch(`/accounts/payable-data?${qs}`)
    ]);
    const extractList = (p) => (Array.isArray(p) ? p : (p && Array.isArray(p.data) ? p.data : []));
    const billJson = billRes.ok ? await billRes.json() : {};
    const commJson = commRes.ok ? await commRes.json() : {};
    const recJson = recRes.ok ? await recRes.json() : {};
    const payJson = payRes.ok ? await payRes.json() : {};

    const billing = extractList(billJson);
    const commercial = extractList(commJson);
    const receivables = extractList(recJson);
    const payables = extractList(payJson);

    const commTotal = Number(commJson.total_grand_total ?? commercial.reduce((s, r) => s + (Number(r.grand_total) || 0), 0)) || 0;
    const billTotal = Number(billJson.total_revenue ?? billing.reduce((s, r) => s + (Number(r.total) || 0), 0)) || 0;
    const recOpening = receivables.reduce((s, r) => s + (Number(r.opening_amount ?? r.total_amount ?? r.amount ?? r.total) || 0), 0);
    const recPending = Number(recJson.total_receivable ?? receivables.reduce((s, r) => s + (Number(r.balance_remaining ?? r.pending_amount ?? r.amount ?? r.total) || 0), 0)) || 0;
    const payOpening = payables.reduce((s, r) => s + (Number(r.opening_amount ?? r.total_amount) || 0), 0);
    const payPending = Number(payJson.total_payable ?? payables.reduce((s, r) => s + (Number(r.balance_remaining ?? r.pending_amount ?? r.opening_amount) || 0), 0)) || 0;

    container.innerHTML = `
      <div class="card" style="margin-bottom:20px;">
        <div class="card-header" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
          <div>
            <h4 style="margin:0;">💼 Accounts Department Overview — ${capitalize(br)} Branch</h4>
            <div style="font-size:0.8rem; color:#64748b; margin-top:2px;">Filtered for <strong>${escapeHtml(periodLabel)}</strong></div>
          </div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button id="btn-download-accounts-mis-excel" class="btn btn-outline btn-sm" style="font-weight:600;">📊 Download MIS (.xlsx)</button>
            <a href="/accounts.html?branch=${encodeURIComponent(br)}" class="btn btn-primary btn-sm">Open Full Accounts Workspace</a>
          </div>
        </div>
      </div>

      <div class="overview-stats" style="display:grid; grid-template-columns:repeat(auto-fit, minmax(230px, 1fr)); gap:16px; margin-bottom:24px;">
        <div class="stat-card" style="min-width:0;">
          <div class="stat-card-label">COMMERCIAL GRAND TOTAL</div>
          <div class="stat-card-value" style="color:#059669; ${valStyle}">${fmtINR(commTotal)}</div>
          <div style="font-size:0.75rem; color:#64748b; margin-top:4px;">${commercial.length} commercial invoices</div>
        </div>
        <div class="stat-card" style="min-width:0;">
          <div class="stat-card-label">BILLING DATA TURNOVER</div>
          <div class="stat-card-value" style="color:#0284c7; ${valStyle}">${fmtINR(billTotal)}</div>
          <div style="font-size:0.75rem; color:#64748b; margin-top:4px;">${billing.length} billing entries</div>
        </div>
        <div class="stat-card" style="min-width:0;">
          <div class="stat-card-label">PENDING RECEIVABLE</div>
          <div class="stat-card-value" style="color:#16a34a; ${valStyle}">${fmtINR(recPending)}</div>
          <div style="font-size:0.75rem; color:#64748b; margin-top:4px;">Total Billed: ${fmtINR(recOpening)} (${receivables.length} bills)</div>
        </div>
        <div class="stat-card" style="min-width:0;">
          <div class="stat-card-label">BALANCE PAYABLE</div>
          <div class="stat-card-value" style="color:#dc2626; ${valStyle}">${fmtINR(payPending)}</div>
          <div style="font-size:0.75rem; color:#64748b; margin-top:4px;">Total Opening: ${fmtINR(payOpening)} (${payables.length} bills)</div>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h4>🧾 Recent Accounts Payable &amp; Receivable Summary</h4></div>
        <div class="card-body" style="padding:0; overflow-x:auto;">
          <table class="table" style="width:100%; border-collapse:collapse; font-size:0.85rem;">
            <thead>
              <tr style="background:#f8fafc; border-bottom:1px solid #e2e8f0; text-align:left;">
                <th style="padding:10px 14px;">Type</th>
                <th style="padding:10px 14px;">Party / Supplier</th>
                <th style="padding:10px 14px;">Ref / Invoice / PO</th>
                <th style="padding:10px 14px;">Date</th>
                <th style="padding:10px 14px; text-align:right;">Opening (₹)</th>
                <th style="padding:10px 14px; text-align:right;">Pending (₹)</th>
              </tr>
            </thead>
            <tbody>
              ${[
                ...receivables.slice(0, 6).map(r => `
                  <tr style="border-bottom:1px solid #f1f5f9;">
                    <td style="padding:10px 14px;"><span style="background:#dcfce7; color:#166534; padding:2px 8px; border-radius:999px; font-size:0.75rem; font-weight:600;">Receivable</span></td>
                    <td style="padding:10px 14px; font-weight:600;">${escapeHtml(r.party_name || r.customer_name || '—')}</td>
                    <td style="padding:10px 14px;">${escapeHtml(r.invoice_no || r.otf_no || '—')}</td>
                    <td style="padding:10px 14px;">${escapeHtml(r.date || r.invoice_date || '—')}</td>
                    <td style="padding:10px 14px; text-align:right;">${fmtINR(r.opening_amount ?? r.total_amount)}</td>
                    <td style="padding:10px 14px; text-align:right; font-weight:600; color:#16a34a;">${fmtINR(r.balance_remaining ?? r.pending_amount)}</td>
                  </tr>`),
                ...payables.slice(0, 6).map(p => `
                  <tr style="border-bottom:1px solid #f1f5f9;">
                    <td style="padding:10px 14px;"><span style="background:#fee2e2; color:#991b1b; padding:2px 8px; border-radius:999px; font-size:0.75rem; font-weight:600;">Payable</span></td>
                    <td style="padding:10px 14px; font-weight:600;">${escapeHtml(p.supplier_name || p.vendor_name || '—')}</td>
                    <td style="padding:10px 14px;">${escapeHtml(p.po_no || p.wo_no || p.ref_no || '—')}</td>
                    <td style="padding:10px 14px;">${escapeHtml(p.date || p.invoice_date || '—')}</td>
                    <td style="padding:10px 14px; text-align:right;">${fmtINR(p.opening_amount ?? p.total_amount)}</td>
                    <td style="padding:10px 14px; text-align:right; font-weight:600; color:#dc2626;">${fmtINR(p.balance_remaining ?? p.pending_amount)}</td>
                  </tr>`)
              ].join('') || '<tr><td colspan="6" style="text-align:center; padding:24px; color:#64748b;">No payable or receivable records for this period.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    `;
    document.getElementById('btn-download-accounts-mis-excel')?.addEventListener('click', async () => {
      const qs = new URLSearchParams({
        branch: overviewBranch || 'all',
        year: y || 'all'
      });
      try {
        const res = await apiFetch(`/accounts/download-mis?${qs.toString()}`);
        if (!res.ok) throw new Error('Download failed');
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `MIS_Data_${overviewBranch || 'all'}.xlsx`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
      } catch (err) {
        if (typeof showToast === 'function') showToast('Failed to download MIS Excel: ' + err.message, 'error');
      }
    });
  } catch (err) {
    container.innerHTML = `<div class="card"><div class="card-body" style="color:#dc2626;">Failed to load Accounts overview: ${escapeHtml(err.message)}</div></div>`;
  }
}

async function renderOperationAdminOverview(container, overviewBranch) {
  const m = overviewActiveMonth || 'all';
  const y = overviewActiveYear || 'all';
  const br = (overviewBranch || 'maalur').toLowerCase();
  const fmtINR = (v) => '₹' + Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const valStyle = 'font-size:clamp(1.05rem, 1.4vw, 1.35rem); line-height:1.25; overflow-wrap:anywhere;';
  const periodLabel = (m !== 'all' || y !== 'all') ? `${m !== 'all' ? m : 'All Months'} ${y !== 'all' ? y : 'All Years'}` : 'All Periods';

  try {
    const [sumRes, drawerRes] = await Promise.all([
      apiFetch(`/maintenance/summary?branch=${encodeURIComponent(br)}&month=${encodeURIComponent(m)}&year=${encodeURIComponent(y)}`),
      apiFetch(`/maintenance/drawer?branch=${encodeURIComponent(br)}`)
    ]);
    const sumData = sumRes.ok ? await sumRes.json() : {};
    const drawerData = drawerRes.ok ? await drawerRes.json() : {};
    const records = sumData.records || [];
    const kpis = sumData.kpis || {};
    const totalOverheads = kpis.total_spent ?? sumData.totalOverheads ?? 0;
    const cashSpent = kpis.cash_spent ?? sumData.totalCashSpent ?? 0;
    const bankSpent = kpis.bank_spent ?? sumData.totalBankSpent ?? 0;
    const latestPhysical = drawerData.last_reconcile?.counted_balance ?? drawerData.latest_reconciliation?.total_physical ?? 0;

    container.innerHTML = `
      <div class="card" style="margin-bottom:20px;">
        <div class="card-header" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
          <div>
            <h4 style="margin:0;">🏢 Operation &amp; Administration Overview — ${capitalize(br)} Branch</h4>
            <div style="font-size:0.8rem; color:#64748b; margin-top:2px;">Petty cash, staff welfare &amp; operational overheads • <strong>${escapeHtml(periodLabel)}</strong></div>
          </div>
          <a href="/api/maintenance/export-summary?branch=${encodeURIComponent(br)}&month=${encodeURIComponent(m)}&year=${encodeURIComponent(y)}" target="_blank" class="btn btn-primary btn-sm">⬇ Export Operations Excel</a>
        </div>
      </div>

      <div class="overview-stats" style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:16px; margin-bottom:24px;">
        <div class="stat-card" style="min-width:0;">
          <div class="stat-card-label">TOTAL OVERHEADS</div>
          <div class="stat-card-value" style="color:#4f46e5; ${valStyle}">${fmtINR(totalOverheads)}</div>
          <div style="font-size:0.75rem; color:#64748b; margin-top:4px;">${records.length} vouchers recorded</div>
        </div>
        <div class="stat-card" style="min-width:0;">
          <div class="stat-card-label">CASH SPENT</div>
          <div class="stat-card-value" style="color:#d97706; ${valStyle}">${fmtINR(cashSpent)}</div>
          <div style="font-size:0.75rem; color:#64748b; margin-top:4px;">Petty cash disbursements</div>
        </div>
        <div class="stat-card" style="min-width:0;">
          <div class="stat-card-label">BANK / UPI SPENT</div>
          <div class="stat-card-value" style="color:#0284c7; ${valStyle}">${fmtINR(bankSpent)}</div>
          <div style="font-size:0.75rem; color:#64748b; margin-top:4px;">Non-cash operational spend</div>
        </div>
        <div class="stat-card" style="min-width:0;">
          <div class="stat-card-label">LATEST PETTY CASH IN BOX</div>
          <div class="stat-card-value" style="color:#16a34a; ${valStyle}">${fmtINR(latestPhysical)}</div>
          <div style="font-size:0.75rem; color:#64748b; margin-top:4px;">Last signed physical count</div>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h4>🧾 Recent Operational &amp; Welfare Vouchers</h4></div>
        <div class="card-body" style="padding:0; overflow-x:auto;">
          <table class="table" style="width:100%; border-collapse:collapse; font-size:0.85rem;">
            <thead>
              <tr style="background:#f8fafc; border-bottom:1px solid #e2e8f0; text-align:left;">
                <th style="padding:10px 14px;">Date</th>
                <th style="padding:10px 14px;">Category</th>
                <th style="padding:10px 14px;">Title / Particulars</th>
                <th style="padding:10px 14px;">Payee</th>
                <th style="padding:10px 14px;">Mode</th>
                <th style="padding:10px 14px; text-align:right;">Amount (₹)</th>
              </tr>
            </thead>
            <tbody>
              ${records.slice(0, 15).map(r => `
                <tr style="border-bottom:1px solid #f1f5f9;">
                  <td style="padding:10px 14px;">${escapeHtml(r.date || '—')}</td>
                  <td style="padding:10px 14px; font-weight:600;">${escapeHtml(r.category || '—')}</td>
                  <td style="padding:10px 14px;">${escapeHtml(r.title || '—')}</td>
                  <td style="padding:10px 14px;">${escapeHtml(r.payee || '—')}</td>
                  <td style="padding:10px 14px;">${escapeHtml(r.payment_mode || '—')}</td>
                  <td style="padding:10px 14px; text-align:right; font-weight:600;">${fmtINR(r.amount)}</td>
                </tr>
              `).join('') || '<tr><td colspan="6" style="text-align:center; padding:24px; color:#64748b;">No operational overhead records found for this period.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    `;
    document.getElementById('btn-download-accounts-mis-excel')?.addEventListener('click', async () => {
      const qs = new URLSearchParams({
        branch: overviewBranch || 'all',
        year: y || 'all'
      });
      try {
        const res = await apiFetch(`/accounts/download-mis?${qs.toString()}`);
        if (!res.ok) throw new Error('Download failed');
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `MIS_Data_${overviewBranch || 'all'}.xlsx`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
      } catch (err) {
        if (typeof showToast === 'function') showToast('Failed to download MIS Excel: ' + err.message, 'error');
      }
    });
  } catch (err) {
    container.innerHTML = `<div class="card"><div class="card-body" style="color:#dc2626;">Failed to load Operations overview: ${escapeHtml(err.message)}</div></div>`;
  }
}

async function renderMaintenanceOverview(container, overviewBranch) {
  const m = overviewActiveMonth || 'all';
  const y = overviewActiveYear || 'all';
  const br = (overviewBranch || 'maalur').toLowerCase();
  const fmtINR = (v) => '₹' + Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const valStyle = 'font-size:clamp(1.05rem, 1.4vw, 1.35rem); line-height:1.25; overflow-wrap:anywhere;';
  const periodLabel = (m !== 'all' || y !== 'all') ? `${m !== 'all' ? m : 'All Months'} ${y !== 'all' ? y : 'All Years'}` : 'All Periods';

  try {
    const monthParam = m !== 'all' ? `&month=${encodeURIComponent(m)}` : '';
    const yearParam = y !== 'all' ? `&year=${encodeURIComponent(y)}` : '';
    const [statsRes, machRes] = await Promise.all([
      apiFetch(`/machine-maintenance/dashboard-stats?branch=${encodeURIComponent(br)}${monthParam}${yearParam}`),
      apiFetch(`/machine-maintenance/machines?branch=${encodeURIComponent(br)}`)
    ]);
    const statsJson = statsRes.ok ? await statsRes.json() : {};
    const stats = statsJson.stats || {};
    const machJson = machRes.ok ? await machRes.json() : {};
    const machines = Array.isArray(machJson) ? machJson : (machJson.machines || []);

    container.innerHTML = `
      <div class="card" style="margin-bottom:20px;">
        <div class="card-header" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
          <div>
            <h4 style="margin:0;">🛠️ Maintenance Department Overview — ${capitalize(br)} Branch</h4>
            <div style="font-size:0.8rem; color:#64748b; margin-top:2px;">Machine registry, preventive schedules &amp; work orders • <strong>${escapeHtml(periodLabel)}</strong></div>
          </div>
          <a href="/maintenance.html?branch=${encodeURIComponent(br)}" class="btn btn-primary btn-sm">Open Full Maintenance Workspace</a>
        </div>
      </div>

      <div class="overview-stats" style="display:grid; grid-template-columns:repeat(auto-fit, minmax(210px, 1fr)); gap:16px; margin-bottom:24px;">
        <div class="stat-card" style="min-width:0;">
          <div class="stat-card-label">TOTAL MACHINES</div>
          <div class="stat-card-value" style="color:#4f46e5; ${valStyle}">${stats.total_machines ?? machines.length}</div>
          <div style="font-size:0.75rem; color:#64748b; margin-top:4px;">Operational: ${stats.operational ?? 0}</div>
        </div>
        <div class="stat-card" style="min-width:0;">
          <div class="stat-card-label">UNDER MAINTENANCE</div>
          <div class="stat-card-value" style="color:#d97706; ${valStyle}">${stats.under_maintenance ?? 0}</div>
          <div style="font-size:0.75rem; color:#64748b; margin-top:4px;">Out of Service: ${stats.out_of_service ?? 0}</div>
        </div>
        <div class="stat-card" style="min-width:0;">
          <div class="stat-card-label">OPEN WORK ORDERS</div>
          <div class="stat-card-value" style="color:#0284c7; ${valStyle}">${stats.open_work_orders ?? 0}</div>
          <div style="font-size:0.75rem; color:#64748b; margin-top:4px;">Pending Approval: ${stats.pending_approval ?? 0}</div>
        </div>
        <div class="stat-card" style="min-width:0;">
          <div class="stat-card-label">OVERDUE SCHEDULES</div>
          <div class="stat-card-value" style="color:#dc2626; ${valStyle}">${stats.overdue_schedules ?? 0}</div>
          <div style="font-size:0.75rem; color:#64748b; margin-top:4px;">Active Inspections: ${stats.total_inspections_count ?? 0}</div>
        </div>
        <div class="stat-card" style="min-width:0;">
          <div class="stat-card-label">MAINTENANCE SPEND</div>
          <div class="stat-card-value" style="color:#059669; ${valStyle}">${fmtINR(stats.total_maintenance_spent)}</div>
          <div style="font-size:0.75rem; color:#64748b; margin-top:4px;">Approved/fixed work orders</div>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h4>⚙️ Machine Registry Status</h4></div>
        <div class="card-body" style="padding:0; overflow-x:auto;">
          <table class="table" style="width:100%; border-collapse:collapse; font-size:0.85rem;">
            <thead>
              <tr style="background:#f8fafc; border-bottom:1px solid #e2e8f0; text-align:left;">
                <th style="padding:10px 14px;">Tag No</th>
                <th style="padding:10px 14px;">Machine Name</th>
                <th style="padding:10px 14px;">Category / Type</th>
                <th style="padding:10px 14px;">Location</th>
                <th style="padding:10px 14px;">Status</th>
              </tr>
            </thead>
            <tbody>
              ${machines.slice(0, 15).map(mc => `
                <tr style="border-bottom:1px solid #f1f5f9;">
                  <td style="padding:10px 14px; font-weight:600;">${escapeHtml(mc.tag_number || mc.machine_id || '—')}</td>
                  <td style="padding:10px 14px;">${escapeHtml(mc.name || mc.machine_name || '—')}</td>
                  <td style="padding:10px 14px;">${escapeHtml(mc.category || mc.type || '—')}</td>
                  <td style="padding:10px 14px;">${escapeHtml(mc.location || '—')}</td>
                  <td style="padding:10px 14px;"><span style="font-weight:600; color:${mc.status === 'Operational' ? '#16a34a' : '#d97706'};">${escapeHtml(mc.status || '—')}</span></td>
                </tr>
              `).join('') || '<tr><td colspan="5" style="text-align:center; padding:24px; color:#64748b;">No machines registered for this branch.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    `;
    document.getElementById('btn-download-accounts-mis-excel')?.addEventListener('click', async () => {
      const qs = new URLSearchParams({
        branch: overviewBranch || 'all',
        year: y || 'all'
      });
      try {
        const res = await apiFetch(`/accounts/download-mis?${qs.toString()}`);
        if (!res.ok) throw new Error('Download failed');
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `MIS_Data_${overviewBranch || 'all'}.xlsx`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
      } catch (err) {
        if (typeof showToast === 'function') showToast('Failed to download MIS Excel: ' + err.message, 'error');
      }
    });
  } catch (err) {
    container.innerHTML = `<div class="card"><div class="card-body" style="color:#dc2626;">Failed to load Maintenance overview: ${escapeHtml(err.message)}</div></div>`;
  }
}

async function renderScrapOverview(container, overviewBranch) {
  const m = overviewActiveMonth || 'all';
  const y = overviewActiveYear || 'all';
  const br = (overviewBranch || 'maalur').toLowerCase();
  const fmtINR = (v) => '₹' + Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtKg = (v) => Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' Kg';
  const valStyle = 'font-size:clamp(1.05rem, 1.4vw, 1.35rem); line-height:1.25; overflow-wrap:anywhere;';
  const periodLabel = (m !== 'all' || y !== 'all') ? `${m !== 'all' ? m : 'All Months'} ${y !== 'all' ? y : 'All Years'}` : 'All Periods';

  try {
    const res = await apiFetch(`/scrap/data?branch=${encodeURIComponent(br)}&month=${encodeURIComponent(m)}&year=${encodeURIComponent(y)}`);
    const data = res.ok ? await res.json() : {};
    const s = data.summary || {};
    const details = data.scrap_details || [];
    const sales = data.scrap_sales || [];

    container.innerHTML = `
      <div class="card" style="margin-bottom:20px;">
        <div class="card-header" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
          <div>
            <h4 style="margin:0;">♻️ Scrap Overview — ${capitalize(br)} Branch</h4>
            <div style="font-size:0.8rem; color:#64748b; margin-top:2px;">Scrap generation from consumption &amp; sales outflow • <strong>${escapeHtml(periodLabel)}</strong></div>
          </div>
          <a href="/api/scrap/export-excel?branch=${encodeURIComponent(br)}&month=${encodeURIComponent(m)}&year=${encodeURIComponent(y)}" target="_blank" class="btn btn-primary btn-sm">⬇ Export Scrap Excel</a>
        </div>
      </div>

      <div class="overview-stats" style="display:grid; grid-template-columns:repeat(auto-fit, minmax(210px, 1fr)); gap:16px; margin-bottom:24px;">
        <div class="stat-card" style="min-width:0;">
          <div class="stat-card-label">TOTAL SCRAP GENERATED</div>
          <div class="stat-card-value" style="color:#4f46e5; ${valStyle}">${fmtKg(s.total_generated_kg)}</div>
          <div style="font-size:0.75rem; color:#64748b; margin-top:4px;">${s.total_records || 0} consumption entries • ${Number(s.total_scrap_sqmt || 0).toFixed(2)} Sqmt</div>
        </div>
        <div class="stat-card" style="min-width:0;">
          <div class="stat-card-label">TOTAL SCRAP SOLD</div>
          <div class="stat-card-value" style="color:#d97706; ${valStyle}">${fmtKg(s.total_sold_kg)}</div>
          <div style="font-size:0.75rem; color:#64748b; margin-top:4px;">${s.total_sales_records || 0} sales entries</div>
        </div>
        <div class="stat-card" style="min-width:0;">
          <div class="stat-card-label">AVAILABLE SCRAP BALANCE</div>
          <div class="stat-card-value" style="color:#0284c7; ${valStyle}">${fmtKg(s.balance_kg)}</div>
          <div style="font-size:0.75rem; color:#64748b; margin-top:4px;">Avg Scrap %: ${Number(s.avg_scrap_pct || 0).toFixed(1)}%</div>
        </div>
        <div class="stat-card" style="min-width:0;">
          <div class="stat-card-label">SCRAP SALES REVENUE</div>
          <div class="stat-card-value" style="color:#16a34a; ${valStyle}">${fmtINR(s.total_sold_revenue)}</div>
          <div style="font-size:0.75rem; color:#64748b; margin-top:4px;">Total recovery value</div>
        </div>
      </div>

      <div class="card" style="margin-bottom:20px;">
        <div class="card-header"><h4>📊 Recent Scrap Generation (From Consumption)</h4></div>
        <div class="card-body" style="padding:0; overflow-x:auto;">
          <table class="table" style="width:100%; border-collapse:collapse; font-size:0.85rem;">
            <thead>
              <tr style="background:#f8fafc; border-bottom:1px solid #e2e8f0; text-align:left;">
                <th style="padding:10px 14px;">PO Date</th>
                <th style="padding:10px 14px;">Customer</th>
                <th style="padding:10px 14px;">Project</th>
                <th style="padding:10px 14px;">Raw Material</th>
                <th style="padding:10px 14px; text-align:right;">Scrap Sqmt</th>
                <th style="padding:10px 14px; text-align:right;">Scrap Kg</th>
                <th style="padding:10px 14px; text-align:right;">Scrap %</th>
              </tr>
            </thead>
            <tbody>
              ${details.slice(0, 12).map(r => `
                <tr style="border-bottom:1px solid #f1f5f9;">
                  <td style="padding:10px 14px;">${escapeHtml(r.po_date || r.date || '—')}</td>
                  <td style="padding:10px 14px; font-weight:600;">${escapeHtml(r.customer_name || '—')}</td>
                  <td style="padding:10px 14px;">${escapeHtml(r.project_name || '—')}</td>
                  <td style="padding:10px 14px;">${escapeHtml(r.raw_material || '—')}</td>
                  <td style="padding:10px 14px; text-align:right;">${Number(r.scrap_sqmt || 0).toFixed(2)}</td>
                  <td style="padding:10px 14px; text-align:right; font-weight:600; color:#4f46e5;">${Number(r.act_scrap_kg ?? r.scrap_kg ?? 0).toFixed(2)}</td>
                  <td style="padding:10px 14px; text-align:right;">${Number(r.scrap_pct || 0).toFixed(1)}%</td>
                </tr>
              `).join('') || '<tr><td colspan="7" style="text-align:center; padding:24px; color:#64748b;">No scrap generation records found for this period.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h4>💸 Scrap Sales Outflow</h4></div>
        <div class="card-body" style="padding:0; overflow-x:auto;">
          <table class="table" style="width:100%; border-collapse:collapse; font-size:0.85rem;">
            <thead>
              <tr style="background:#f8fafc; border-bottom:1px solid #e2e8f0; text-align:left;">
                <th style="padding:10px 14px;">Date</th>
                <th style="padding:10px 14px;">Buyer / Party</th>
                <th style="padding:10px 14px; text-align:right;">Sold Qty (Kg)</th>
                <th style="padding:10px 14px; text-align:right;">Rate (₹/Kg)</th>
                <th style="padding:10px 14px; text-align:right;">Total Amount (₹)</th>
                <th style="padding:10px 14px; text-align:right;">Balance (Kg)</th>
              </tr>
            </thead>
            <tbody>
              ${sales.slice(0, 10).map(sl => `
                <tr style="border-bottom:1px solid #f1f5f9;">
                  <td style="padding:10px 14px;">${escapeHtml(sl.date || '—')}</td>
                  <td style="padding:10px 14px; font-weight:600;">${escapeHtml(sl.buyer_name || sl.party_name || '—')}</td>
                  <td style="padding:10px 14px; text-align:right;">${Number(sl.sold_qty || 0).toFixed(2)}</td>
                  <td style="padding:10px 14px; text-align:right;">${fmtINR(sl.rate_per_kg || sl.rate)}</td>
                  <td style="padding:10px 14px; text-align:right; font-weight:600; color:#16a34a;">${fmtINR(sl.total_amount)}</td>
                  <td style="padding:10px 14px; text-align:right;">${Number(sl.balance_qty || 0).toFixed(2)}</td>
                </tr>
              `).join('') || '<tr><td colspan="6" style="text-align:center; padding:24px; color:#64748b;">No scrap sales recorded for this period.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    `;
    document.getElementById('btn-download-accounts-mis-excel')?.addEventListener('click', async () => {
      const qs = new URLSearchParams({
        branch: overviewBranch || 'all',
        year: y || 'all'
      });
      try {
        const res = await apiFetch(`/accounts/download-mis?${qs.toString()}`);
        if (!res.ok) throw new Error('Download failed');
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `MIS_Data_${overviewBranch || 'all'}.xlsx`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
      } catch (err) {
        if (typeof showToast === 'function') showToast('Failed to download MIS Excel: ' + err.message, 'error');
      }
    });
  } catch (err) {
    container.innerHTML = `<div class="card"><div class="card-body" style="color:#dc2626;">Failed to load Scrap overview: ${escapeHtml(err.message)}</div></div>`;
  }
}

function renderGenericDeptOverview(container, dept, overviewBranch) {
  const deptInfo = DEPT_LABELS[dept] || { label: capitalize(dept), icon: '📁', desc: 'Department module' };
  const filterDesc = (overviewActiveMonth !== 'all' || overviewActiveYear !== 'all')
    ? `Filtered for <strong>${overviewActiveMonth !== 'all' ? overviewActiveMonth : 'All Months'} ${overviewActiveYear !== 'all' ? overviewActiveYear : 'All Years'}</strong>`
    : 'Viewing All Records';

  container.innerHTML = `
    <div class="card" style="margin-bottom:24px; padding:28px; text-align:center;">
      <div style="font-size:2.5rem; margin-bottom:12px;">${deptInfo.icon}</div>
      <h3 style="margin-bottom:6px; color:var(--text-primary);">${deptInfo.label} Department Overview</h3>
      <p style="font-size:0.85rem; color:var(--text-muted);">${deptInfo.desc} for <strong>${capitalize(overviewBranch)} Branch</strong> • ${filterDesc}</p>
      
      <div class="overview-stats" style="margin-top:24px; display:grid; grid-template-columns:repeat(auto-fit, minmax(160px, 1fr)); gap:16px;">
        <div class="stat-card"><div class="stat-card-label">MODULE STATUS</div><div class="stat-card-value" style="font-size:1rem; color:var(--success);">Active</div></div>
        <div class="stat-card"><div class="stat-card-label">ACTIVE BRANCH</div><div class="stat-card-value" style="font-size:1rem;">${capitalize(overviewBranch)}</div></div>
        <div class="stat-card"><div class="stat-card-label">ACTIVE PERIOD</div><div class="stat-card-value" style="font-size:1.1rem; color:var(--primary);">${overviewActiveMonth !== 'all' ? overviewActiveMonth : 'All'} ${overviewActiveYear !== 'all' ? overviewActiveYear : ''}</div></div>
      </div>
    </div>
  `;
}


// ─── Dispatch Panel (Planning-Linked Section-Wise Batch Dispatch) ────────────
let activeDispatchMonth = 'all';
let activeDispatchYear = 'all';
let activeDispatchStatusFilter = 'all';
let activeDispatchSearch = '';
let cachedDispatchProjects = [];

function getDispatchBatchBadgeStyle(batchCode) {
  const palette = [
    { bg: '#dbeafe', fg: '#1d4ed8', bd: '#93c5fd' }, // A
    { bg: '#dcfce7', fg: '#15803d', bd: '#86efac' }, // B
    { bg: '#fef3c7', fg: '#b45309', bd: '#fcd34d' }, // C
    { bg: '#f3e8ff', fg: '#7e22ce', bd: '#d8b4fe' }, // D
    { bg: '#fce7f3', fg: '#be185d', bd: '#f9a8d4' }, // E
    { bg: '#ccfbf1', fg: '#0f766e', bd: '#5eead4' }  // F
  ];
  const idx = Math.max(0, (String(batchCode || 'A').charCodeAt(0) - 65)) % palette.length;
  return palette[idx];
}

function getCleanUploadFilename(rawPath) {
  if (!rawPath) return '';
  return String(rawPath).replace(/\\/g, '/').split('/').pop();
}

async function openDispatchPoViewer(rawFilePath, displayName) {
  const cleanFilename = getCleanUploadFilename(rawFilePath);
  if (!cleanFilename) return;
  let modal = document.getElementById('modal-dispatch-file-viewer');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'modal-dispatch-file-viewer';
    modal.className = 'modal-backdrop hidden';
    modal.innerHTML = `
      <div class="modal" style="max-width:920px; width:95%; max-height:92vh; display:flex; flex-direction:column; background:#ffffff; border-radius:10px; padding:20px; box-shadow:0 12px 30px rgba(0,0,0,0.2);">
        <div class="modal-header" style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid #e2e8f0; padding-bottom:10px; margin-bottom:12px;">
          <h3 id="dispatch-fv-title" style="margin:0; font-size:1.05rem;">Document Viewer</h3>
          <div style="display:flex; align-items:center; gap:8px;">
            <a id="dispatch-fv-download" class="btn btn-sm btn-outline" style="text-decoration:none; font-weight:700;" download>⬇ Download</a>
            <button id="dispatch-fv-close" class="modal-close" style="background:none; border:none; font-size:1.5rem; cursor:pointer;">&times;</button>
          </div>
        </div>
        <div id="dispatch-fv-body" style="flex:1; min-height:420px; max-height:74vh; overflow:auto; display:flex; align-items:center; justify-content:center; background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px;"></div>
      </div>
    `;
    document.body.appendChild(modal);
    document.getElementById('dispatch-fv-close').onclick = () => {
      modal.classList.add('hidden');
      document.getElementById('dispatch-fv-body').innerHTML = '';
    };
  }

  document.getElementById('dispatch-fv-title').textContent = `📄 ${displayName || cleanFilename}`;
  const bodyEl = document.getElementById('dispatch-fv-body');
  const dlEl = document.getElementById('dispatch-fv-download');
  bodyEl.innerHTML = '<div style="padding:32px; color:#64748b;">Loading document...</div>';
  modal.classList.remove('hidden');

  try {
    const res = await apiFetch(`/planning/drawing/${encodeURIComponent(cleanFilename)}`);
    if (!res.ok) throw new Error('File not found');
    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    dlEl.href = objectUrl;
    dlEl.download = displayName || cleanFilename;

    const ext = cleanFilename.split('.').pop().toLowerCase();
    if (['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(ext)) {
      bodyEl.innerHTML = `<img src="${objectUrl}" alt="${escapeHtml(displayName || cleanFilename)}" style="max-width:100%; max-height:70vh; object-fit:contain; border-radius:6px;" />`;
    } else if (ext === 'pdf') {
      bodyEl.innerHTML = `<iframe src="${objectUrl}" style="width:100%; height:70vh; border:none; border-radius:6px;"></iframe>`;
    } else {
      bodyEl.innerHTML = `<div style="padding:32px; text-align:center;"><p style="color:#475569; margin-bottom:12px;">Preview not available in-browser for .${escapeHtml(ext)} files.</p><a href="${objectUrl}" download="${escapeHtml(displayName || cleanFilename)}" class="btn btn-primary">Download File</a></div>`;
    }
  } catch (err) {
    bodyEl.innerHTML = `<div style="padding:32px; color:#dc2626;">Failed to load document: ${escapeHtml(err.message)}</div>`;
  }
}

async function downloadOriginalAreaListFile(rawFilePath, displayName) {
  const cleanFilename = getCleanUploadFilename(rawFilePath);
  if (!cleanFilename) return showToast('No Area List file uploaded.', 'error');
  try {
    const res = await apiFetch(`/planning/drawing/${encodeURIComponent(cleanFilename)}`);
    if (!res.ok) throw new Error('Area List file not found');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = displayName || cleanFilename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  } catch (err) {
    showToast(err.message || 'Failed to download Area List', 'error');
  }
}

function downloadCumulativeReportExcel(jobNo, branch, locationId, locationName) {
  const token = typeof getToken === 'function' ? getToken() : localStorage.getItem('token');
  const params = new URLSearchParams();
  if (branch) params.set('branch', branch);
  if (locationId !== undefined && locationId !== null) params.set('locationId', locationId);
  const qs = params.toString() ? `?${params.toString()}` : '';
  const url = `/api/dispatch/projects/${encodeURIComponent(jobNo)}/report/excel${qs}`;
  fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
    .then(res => {
      if (!res.ok) throw new Error('Failed to generate Excel report');
      return res.blob();
    })
    .then(blob => {
      const dlUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = dlUrl;
      const safeJob = String(jobNo).replace(/[^a-zA-Z0-9_-]/g, '_');
      const safeLoc = String(locationName || 'block').replace(/[^a-zA-Z0-9_-]/g, '_');
      a.download = `Cumulative_Dispatch_${safeJob}_${safeLoc}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(dlUrl), 10000);
    })
    .catch(err => showToast(err.message || 'Download failed', 'error'));
}

async function renderDispatchPanel(container, role, user, branchOverride) {
  const rawUserRole = String((user && user.role) || '').toLowerCase();
  const passedRole = String(role || '').toLowerCase();
  const isAdminOrMgrView = (passedRole === 'admin' || passedRole === 'manager' || rawUserRole === 'admin' || rawUserRole === 'manager' || (user && user.hasAdminPower));
  const isDispatchDept = !isAdminOrMgrView && (rawUserRole === 'dispatch' || passedRole === 'dispatch');
  const scopedBranch = (branchOverride || currentBranch || (user && user.branch) || 'maalur').toLowerCase();

  const monthSelect = document.getElementById('panel-month-filter-select');
  const yearSelect = document.getElementById('panel-year-filter-select');
  if (monthSelect) {
    monthSelect.value = activePanelDept === 'overview' ? overviewActiveMonth : activeDispatchMonth;
    monthSelect.onchange = () => {
      if (activePanelDept === 'overview') {
        overviewActiveMonth = monthSelect.value;
        activeDispatchMonth = monthSelect.value;
        if (activeOverviewDept !== 'dispatch' && typeof reloadActiveOverviewTab === 'function') {
          reloadActiveOverviewTab();
          return;
        }
      } else {
        activeDispatchMonth = monthSelect.value;
      }
      loadAndRenderDispatches();
    };
  }
  if (yearSelect) {
    yearSelect.value = activePanelDept === 'overview' ? overviewActiveYear : activeDispatchYear;
    yearSelect.onchange = () => {
      if (activePanelDept === 'overview') {
        overviewActiveYear = yearSelect.value;
        activeDispatchYear = yearSelect.value;
        if (activeOverviewDept !== 'dispatch' && typeof reloadActiveOverviewTab === 'function') {
          reloadActiveOverviewTab();
          return;
        }
      } else {
        activeDispatchYear = yearSelect.value;
      }
      loadAndRenderDispatches();
    };
  }

  async function loadAndRenderDispatches() {
    container.innerHTML = '<div style="text-align:center; padding:40px; color:var(--text-muted);"><span class="spinner"></span> Loading Planning projects for Dispatch...</div>';

    try {
      const res = await apiFetch(`/dispatch/projects?branch=${encodeURIComponent(scopedBranch)}`);
      const payload = res.ok ? await res.json() : { projects: [] };
      let allProjects = Array.isArray(payload.projects) ? payload.projects : [];
      cachedDispatchProjects = allProjects;

      // Apply header Month / Year filter if set
      let dateFilteredProjects = allProjects;
      if (activeDispatchMonth !== 'all' || activeDispatchYear !== 'all') {
        const monthIdx = activeDispatchMonth !== 'all' ? MONTH_NAMES.indexOf(activeDispatchMonth) : -1;
        dateFilteredProjects = dateFilteredProjects.filter(p => {
          const dt = new Date(p.created_at || Date.now());
          const mOk = monthIdx === -1 || dt.getMonth() === monthIdx;
          const yOk = activeDispatchYear === 'all' || String(dt.getFullYear()) === String(activeDispatchYear);
          return mOk && yOk;
        });
      }

      // Compute counters across date-filtered set
      const countAll = dateFilteredProjects.length;
      const countCompleted = dateFilteredProjects.filter(p => p.is_project_completed).length;
      const countInProgress = countAll - countCompleted;

      // Apply status filter: 'all' | 'in_progress' | 'completed'
      let displayProjects = dateFilteredProjects;
      if (activeDispatchStatusFilter === 'completed') {
        displayProjects = displayProjects.filter(p => p.is_project_completed);
      } else if (activeDispatchStatusFilter === 'in_progress') {
        displayProjects = displayProjects.filter(p => !p.is_project_completed);
      }

      // Apply search query
      if (activeDispatchSearch) {
        const q = activeDispatchSearch.toLowerCase().trim();
        displayProjects = displayProjects.filter(p =>
          (p.job_no && p.job_no.toLowerCase().includes(q)) ||
          (p.customer_name && p.customer_name.toLowerCase().includes(q)) ||
          (p.project_name && p.project_name.toLowerCase().includes(q)) ||
          (p.place && p.place.toLowerCase().includes(q))
        );
      }

      const cardsHtml = displayProjects.length === 0
        ? `
          <div class="empty-state" style="padding:48px 16px; text-align:center;">
            <div style="font-size:2.4rem; margin-bottom:10px;">🚚</div>
            <h4 style="margin:0 0 6px 0; color:var(--text-primary);">No Projects Found</h4>
            <p style="font-size:0.85rem; color:var(--text-muted); margin:0;">
              No Planning projects match the active filter (${activeDispatchStatusFilter !== 'all' ? activeDispatchStatusFilter.replace('_', ' ').toUpperCase() : 'ALL'}${activeDispatchSearch ? ` • Search: "${escapeHtml(activeDispatchSearch)}"` : ''}).
            </p>
          </div>
        `
        : displayProjects.map((proj, idx) => {
            const serialNo = idx + 1;
            const dateStr = proj.created_at ? new Date(proj.created_at).toLocaleDateString('en-IN') : '-';
            const isConverted = proj.conversion_status === 'converted';

            let conversionWidget = '';
            if (isConverted) {
              const poBtn = proj.po_file_path
                ? `<button type="button" class="btn-view-dispatch-po" data-path="${escapeHtml(proj.po_file_path)}" data-name="${escapeHtml(proj.po_file_name || 'PO Document')}" style="background:#ffffff; color:#15803d; border:1px solid #86efac; padding:1px 7px; border-radius:4px; font-weight:700; font-size:0.7rem; cursor:pointer; display:inline-flex; align-items:center; gap:4px; margin-left:4px;">📄 PO DOC</button>`
                : '';
              conversionWidget = `<span style="display:inline-flex; align-items:center; gap:4px; background:#dcfce7; color:#15803d; border:1px solid #86efac; padding:2px 8px; border-radius:6px; font-weight:800; font-size:0.72rem;">✅ CONVERTED${poBtn}</span>`;
            } else {
              conversionWidget = `<span style="display:inline-flex; align-items:center; gap:4px; background:#fef3c7; color:#b45309; border:1px solid #fde68a; padding:2px 8px; border-radius:6px; font-weight:800; font-size:0.72rem;">⏳ Not Converted</span>`;
            }

            const locationsHtml = (proj.locations || []).map((loc, locIdx) => {
              const locBatches = loc.batches || [];
              const isSubsequent = locBatches.length > 0;

              let locActionsHtml = `
                <button type="button" class="btn btn-sm btn-outline btn-dispatch-view-area" data-job="${escapeHtml(proj.job_no)}" data-loc="${escapeHtml(loc.id)}" style="display:inline-flex; align-items:center; gap:5px; font-weight:700; font-size:0.77rem; padding:6px 12px; border-radius:6px; border:1px solid #cbd5e1; background:#ffffff; color:#1e293b; cursor:pointer;">
                  👁️ View Area List
                </button>
              `;

              if (locBatches.length > 0) {
                locActionsHtml += `
                  <button type="button" class="btn btn-sm btn-dispatch-view-report" data-job="${escapeHtml(proj.job_no)}" data-loc="${escapeHtml(loc.id)}" style="display:inline-flex; align-items:center; gap:5px; font-weight:700; font-size:0.77rem; padding:6px 12px; border-radius:6px; border:1px solid ${loc.is_fully_dispatched ? '#86efac' : '#c7d2fe'}; background:${loc.is_fully_dispatched ? '#dcfce7' : '#eef2ff'}; color:${loc.is_fully_dispatched ? '#15803d' : '#4338ca'}; cursor:pointer;">
                    ${loc.is_fully_dispatched ? '✅ Final Cumulative Report' : '📊 Dispatch Report'}
                  </button>
                `;
              }

              if (isDispatchDept && loc.area_exists && !loc.is_fully_dispatched) {
                locActionsHtml += `
                  <button type="button" class="btn btn-sm btn-primary btn-dispatch-update" data-job="${escapeHtml(proj.job_no)}" data-loc="${escapeHtml(loc.id)}" style="display:inline-flex; align-items:center; gap:5px; font-weight:700; font-size:0.77rem; padding:6px 14px; border-radius:6px; cursor:pointer; background:${isSubsequent ? '#0284c7' : '#4f46e5'}; color:#ffffff; border:none;">
                    ${isSubsequent ? '🔄 Update' : '🚚 Update Dispatch'}
                  </button>
                `;
              }

              const locStatusMeta = !loc.area_exists
                ? `<span style="color:#94a3b8; font-size:0.75rem; font-weight:600;">No Area List Uploaded</span>`
                : `<span style="font-size:0.77rem; color:#475569;"><strong>${loc.dispatched_parts}/${loc.total_parts}</strong> parts • <strong>${loc.dispatched_qty}/${loc.total_qty} ${escapeHtml(loc.unit)}</strong> dispatched${locBatches.length > 0 ? ` • Sets: <strong>${locBatches.map(b => b.batch_code).join(', ')}</strong>` : ''} • ${loc.is_fully_dispatched ? '<span style="color:#15803d; font-weight:800; background:#dcfce7; border:1px solid #86efac; padding:2px 7px; border-radius:4px; font-size:0.72rem;">✅ 100% Dispatched</span>' : `<span style="color:#b45309; font-weight:800; background:#fef3c7; border:1px solid #fde68a; padding:2px 7px; border-radius:4px; font-size:0.72rem;">⏳ ${loc.remaining_parts} parts pending</span>`}</span>`;

              return `
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; padding:10px 14px; border:1px solid ${loc.is_fully_dispatched ? '#86efac' : '#e2e8f0'}; border-radius:8px; background:${loc.is_fully_dispatched ? '#f0fdf4' : '#f8fafc'};">
                  <div style="display:flex; align-items:center; flex-wrap:wrap; gap:10px;">
                    <span style="font-weight:800; font-size:0.74rem; color:#4338ca; background:#e0e7ff; padding:2px 8px; border-radius:5px;">Block ${locIdx + 1}</span>
                    <span style="font-weight:700; color:#0f172a; font-size:0.86rem;">📍 ${escapeHtml(loc.location)}</span>
                    ${loc.zone ? `<span style="font-size:0.75rem; color:#64748b;">(${escapeHtml(loc.zone)})</span>` : ''}
                    ${locStatusMeta}
                  </div>
                  <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin-left:auto;">
                    ${locActionsHtml}
                  </div>
                </div>
              `;
            }).join('');

            const projectCompletionBadge = proj.is_project_completed
              ? `<span class="badge" style="background:#dcfce7; color:#15803d; border:1px solid #86efac; font-weight:800; font-size:0.75rem; padding:3px 9px; border-radius:6px; display:inline-flex; align-items:center; gap:4px;" title="All ${proj.total_locations} locations/blocks and all parts are 100% dispatched">✅ Project Completed</span>`
              : `<span class="badge" style="background:#fef3c7; color:#b45309; border:1px solid #fde68a; font-weight:800; font-size:0.75rem; padding:3px 9px; border-radius:6px; display:inline-flex; align-items:center; gap:4px;" title="Project is incomplete until all locations and parts are 100% dispatched">⏳ In-Progress (${proj.completed_locations || 0}/${proj.total_locations || 0} Locations • ${proj.dispatched_project_parts || 0}/${proj.total_project_parts || 0} Parts Dispatched)</span>`;

            return `
              <div class="card dispatch-project-row" style="margin-bottom:14px; padding:14px 18px; border:1px solid #cbd5e1; border-radius:10px; background:#ffffff;">
                <div style="display:flex; align-items:center; flex-wrap:wrap; gap:10px; padding-bottom:12px; border-bottom:1px solid #e2e8f0; margin-bottom:10px;">
                  <span style="font-weight:800; background:#e2e8f0; color:#475569; padding:3px 9px; border-radius:5px; font-size:0.76rem;">S.No ${serialNo}</span>
                  <span style="font-family:monospace; font-weight:700; color:var(--accent, #2563eb); letter-spacing:0.3px; font-size:0.88rem;">#${escapeHtml(proj.job_no)}</span>
                  <span style="font-weight:700; color:#0f172a; font-size:0.86rem;">🏢 ${escapeHtml(proj.customer_name)}</span>
                  <span style="color:#475569; font-size:0.83rem;">📅 ${escapeHtml(dateStr)}</span>
                  <span class="badge" style="background:#e0e7ff; color:#4338ca; text-transform:uppercase; font-size:0.7rem; font-weight:700; padding:3px 8px; border-radius:12px;">${escapeHtml((proj.branch || '').toUpperCase())}</span>
                  <span style="font-weight:600; color:#334155; font-size:0.86rem;">📁 ${escapeHtml(proj.project_name)}</span>
                  <span style="color:#64748b; font-size:0.83rem;">📍 ${escapeHtml(proj.place)}</span>
                  ${conversionWidget}
                  ${projectCompletionBadge}
                </div>
                <div style="display:flex; flex-direction:column; gap:8px;">
                  ${locationsHtml}
                </div>
              </div>
            `;
          }).join('');

      container.innerHTML = `
        <div class="card" style="margin-bottom:24px; padding:22px;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; margin-bottom:18px; border-bottom:1px solid #e2e8f0; padding-bottom:14px;">
            <div>
              <h3 style="margin:0 0 4px 0; color:var(--text-primary);">🚚 Dispatch Department</h3>
              <p style="font-size:0.84rem; color:var(--text-muted); margin:0;">
                Branch: <strong>${capitalize(scopedBranch)}</strong> • Planning Projects (${countAll})${!isDispatchDept ? ' • <span style="color:#4338ca; font-weight:700;">View-Only Mode</span>' : ''}
              </p>
            </div>
            <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
              <!-- Status Filter Tabs -->
              <div style="display:inline-flex; background:#f1f5f9; padding:3px; border-radius:8px; border:1px solid #e2e8f0;">
                <button type="button" class="btn-dispatch-filter-tab" data-status="all" style="padding:4px 12px; font-size:0.78rem; font-weight:700; border:none; border-radius:6px; cursor:pointer; background:${activeDispatchStatusFilter === 'all' ? '#ffffff' : 'transparent'}; color:${activeDispatchStatusFilter === 'all' ? '#0f172a' : '#64748b'}; box-shadow:${activeDispatchStatusFilter === 'all' ? '0 1px 2px rgba(0,0,0,0.08)' : 'none'};">
                  All (${countAll})
                </button>
                <button type="button" class="btn-dispatch-filter-tab" data-status="in_progress" style="padding:4px 12px; font-size:0.78rem; font-weight:700; border:none; border-radius:6px; cursor:pointer; background:${activeDispatchStatusFilter === 'in_progress' ? '#ffffff' : 'transparent'}; color:${activeDispatchStatusFilter === 'in_progress' ? '#b45309' : '#64748b'}; box-shadow:${activeDispatchStatusFilter === 'in_progress' ? '0 1px 2px rgba(0,0,0,0.08)' : 'none'};">
                  ⏳ Incomplete / In-Progress (${countInProgress})
                </button>
                <button type="button" class="btn-dispatch-filter-tab" data-status="completed" style="padding:4px 12px; font-size:0.78rem; font-weight:700; border:none; border-radius:6px; cursor:pointer; background:${activeDispatchStatusFilter === 'completed' ? '#ffffff' : 'transparent'}; color:${activeDispatchStatusFilter === 'completed' ? '#15803d' : '#64748b'}; box-shadow:${activeDispatchStatusFilter === 'completed' ? '0 1px 2px rgba(0,0,0,0.08)' : 'none'};">
                  ✅ Completed (${countCompleted})
                </button>
              </div>
              <!-- Search box -->
              <input type="text" id="dispatch-search-input" placeholder="🔍 Search Job, Customer..." value="${escapeHtml(activeDispatchSearch)}" style="padding:5px 10px; font-size:0.8rem; border:1px solid #cbd5e1; border-radius:6px; outline:none; min-width:180px;">
            </div>
          </div>
          <div id="dispatch-projects-list">
            ${cardsHtml}
          </div>
        </div>
      `;

      // Wire events per location block
      container.querySelectorAll('.btn-view-dispatch-po').forEach(btn => {
        btn.onclick = () => openDispatchPoViewer(btn.dataset.path, btn.dataset.name);
      });

      const findProjAndLoc = (jobNo, locId) => {
        const p = (cachedDispatchProjects || []).find(x => x.job_no === jobNo);
        const l = p ? (p.locations || []).find(y => String(y.id) === String(locId)) : null;
        return { p, l };
      };

      container.querySelectorAll('.btn-dispatch-view-area').forEach(btn => {
        btn.onclick = () => {
          const { p, l } = findProjAndLoc(btn.dataset.job, btn.dataset.loc);
          if (p && l) openDispatchAreaListModal(p, l, isDispatchDept, loadAndRenderDispatches);
        };
      });

      container.querySelectorAll('.btn-dispatch-view-report').forEach(btn => {
        btn.onclick = () => {
          const { p, l } = findProjAndLoc(btn.dataset.job, btn.dataset.loc);
          if (p && l) openCumulativeDispatchReportModal(p, l);
        };
      });

      container.querySelectorAll('.btn-dispatch-update').forEach(btn => {
        btn.onclick = () => {
          const { p, l } = findProjAndLoc(btn.dataset.job, btn.dataset.loc);
          if (p && l) openDispatchUpdateModal(p, l, loadAndRenderDispatches);
        };
      });

      container.querySelectorAll('.btn-dispatch-filter-tab').forEach(btn => {
        btn.onclick = () => {
          activeDispatchStatusFilter = btn.dataset.status;
          loadAndRenderDispatches();
        };
      });

      const searchInput = container.querySelector('#dispatch-search-input');
      if (searchInput) {
        searchInput.oninput = (e) => {
          activeDispatchSearch = e.target.value;
          clearTimeout(window.__dispatchSearchTimer);
          window.__dispatchSearchTimer = setTimeout(() => {
            loadAndRenderDispatches();
          }, 300);
        };
      }
    } catch (err) {
      console.error('Error loading dispatches:', err);
      container.innerHTML = `<div style="padding:24px; color:#dc2626;">Error loading dispatch projects: ${escapeHtml(err.message)}</div>`;
    }
  }

  await loadAndRenderDispatches();
}

function openDispatchAreaListModal(project, loc, isDispatchDept, onSavedCallback) {
  let modal = document.getElementById('modal-dispatch-area-viewer');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'modal-dispatch-area-viewer';
    modal.className = 'modal-backdrop hidden';
    document.body.appendChild(modal);
  }

  const rows = loc.rows || [];
  const isSubsequent = loc.batches && loc.batches.length > 0;

  const updateBtnHtml = (isDispatchDept && loc.area_exists && !loc.is_fully_dispatched)
    ? `<button type="button" id="dispatch-area-open-update" class="btn btn-sm btn-primary" style="font-weight:700; font-size:0.78rem; padding:5px 12px; cursor:pointer; background:${isSubsequent ? '#0284c7' : '#4f46e5'}; color:#ffffff; border:none;">${isSubsequent ? '🔄 Update' : '🚚 Update Dispatch'}</button>`
    : '';

  const tableHtml = !loc.area_exists
    ? `<div style="padding:36px; text-align:center; color:#64748b; background:#f8fafc; border-radius:8px; border:1px dashed #cbd5e1;">${escapeHtml(loc.area_error || 'No Area List uploaded in Planning for this floor/location.')}</div>`
    : `
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:10px;">
        <div style="display:flex; gap:12px; flex-wrap:wrap; font-size:0.8rem;">
          <span><strong>Location:</strong> ${escapeHtml(loc.location)}</span>
          <span><strong>File:</strong> ${escapeHtml(loc.area_list_name || 'Area Sheet')}</span>
          <span><strong>Total Parts:</strong> ${loc.total_parts}</span>
          <span style="color:#15803d;"><strong>Dispatched:</strong> ${loc.dispatched_parts} (${loc.dispatched_qty} ${escapeHtml(loc.unit)})</span>
          <span style="color:#b45309;"><strong>Pending:</strong> ${loc.remaining_parts} (${loc.remaining_qty} ${escapeHtml(loc.unit)})</span>
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <input type="text" id="dispatch-area-search" class="form-input" placeholder="Search Duct No..." style="font-size:0.8rem; padding:4px 10px; width:170px;" />
          ${loc.area_list_path ? `<button type="button" id="dispatch-dl-orig-area" class="btn btn-sm btn-outline" style="font-weight:700; font-size:0.76rem; cursor:pointer;">⬇ Download Original (.xlsx)</button>` : ''}
          ${updateBtnHtml}
        </div>
      </div>
      <div style="max-height:58vh; overflow:auto; border:1px solid #e2e8f0; border-radius:8px;">
        <table class="table" style="width:100%; border-collapse:collapse; font-size:0.8rem;">
          <thead style="position:sticky; top:0; background:#f8fafc; z-index:2; border-bottom:2px solid #cbd5e1;">
            <tr>
              <th style="padding:8px 10px; text-align:left;">Status</th>
              <th style="padding:8px 10px; text-align:left;">Duct No.</th>
              <th style="padding:8px 10px; text-align:left;">Size (mm)</th>
              <th style="padding:8px 10px; text-align:right;">Length (mm)</th>
              <th style="padding:8px 10px; text-align:left;">Item / Gauge Spec</th>
              <th style="padding:8px 10px; text-align:right;">Qty</th>
              <th style="padding:8px 10px; text-align:left;">Unit</th>
              <th style="padding:8px 10px; text-align:left;">DC / Date</th>
            </tr>
          </thead>
          <tbody id="dispatch-area-tbody">
            ${rows.map(r => {
              const st = r.status ? getDispatchBatchBadgeStyle(r.status) : null;
              const badge = st
                ? `<span style="background:${st.bg}; color:${st.fg}; border:1px solid ${st.bd}; font-weight:800; padding:2px 9px; border-radius:12px; font-size:0.74rem;">${escapeHtml(r.status)}</span>`
                : `<span style="color:#94a3b8; font-size:0.74rem; font-weight:600;">Pending</span>`;
              return `
                <tr class="dispatch-area-row" data-duct="${escapeHtml(String(r.duct_no).toLowerCase())}" style="border-bottom:1px solid #f1f5f9; background:${r.status ? '#f8fafc' : '#ffffff'};">
                  <td style="padding:7px 10px;">${badge}</td>
                  <td style="padding:7px 10px; font-weight:700; color:#0f172a;">${escapeHtml(r.duct_no)}</td>
                  <td style="padding:7px 10px; color:#475569;">${escapeHtml(r.size || '-')}</td>
                  <td style="padding:7px 10px; text-align:right; color:#475569;">${escapeHtml(r.length_mm || '-')}</td>
                  <td style="padding:7px 10px; color:#334155;">${escapeHtml(r.item_label)}</td>
                  <td style="padding:7px 10px; text-align:right; font-weight:700;">${r.qty}</td>
                  <td style="padding:7px 10px; color:#64748b;">${escapeHtml(r.unit)}</td>
                  <td style="padding:7px 10px; color:#475569; font-size:0.74rem;">${r.dc_no ? `${escapeHtml(r.dc_no)} (${escapeHtml(r.dispatch_date)})` : '-'}</td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;

  modal.innerHTML = `
    <div class="modal" style="max-width:1050px; width:96%; max-height:92vh; overflow-y:auto; background:#ffffff; border-radius:10px; padding:22px; box-shadow:0 12px 30px rgba(0,0,0,0.2);">
      <div class="modal-header" style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid #e2e8f0; padding-bottom:12px; margin-bottom:14px;">
        <div>
          <h3 style="margin:0; font-size:1.1rem; color:#0f172a;">📋 Area List — #${escapeHtml(project.job_no)} (${escapeHtml(project.project_name)}) • 📍 ${escapeHtml(loc.location)}</h3>
          <div style="font-size:0.8rem; color:#64748b; margin-top:2px;">Customer: <strong>${escapeHtml(project.customer_name)}</strong> • Place: ${escapeHtml(project.place)} • Parts: <strong>${loc.dispatched_parts}/${loc.total_parts}</strong> dispatched</div>
        </div>
        <button type="button" id="dispatch-area-close" style="background:none; border:none; font-size:1.5rem; cursor:pointer;">&times;</button>
      </div>
      ${tableHtml}
    </div>
  `;

  document.getElementById('dispatch-area-close').onclick = () => modal.classList.add('hidden');
  const dlOrigBtn = document.getElementById('dispatch-dl-orig-area');
  if (dlOrigBtn) {
    dlOrigBtn.onclick = () => downloadOriginalAreaListFile(loc.area_list_path, loc.area_list_name);
  }
  const openUpdBtn = document.getElementById('dispatch-area-open-update');
  if (openUpdBtn) {
    openUpdBtn.onclick = () => {
      modal.classList.add('hidden');
      openDispatchUpdateModal(project, loc, onSavedCallback);
    };
  }
  const searchInput = document.getElementById('dispatch-area-search');
  if (searchInput) {
    searchInput.oninput = () => {
      const q = searchInput.value.trim().toLowerCase();
      modal.querySelectorAll('.dispatch-area-row').forEach(tr => {
        tr.style.display = !q || tr.dataset.duct.includes(q) ? '' : 'none';
      });
    };
  }

  modal.classList.remove('hidden');
}

async function openDispatchUpdateModal(project, loc, onSavedCallback) {
  let modal = document.getElementById('modal-dispatch-update');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'modal-dispatch-update';
    modal.className = 'modal-backdrop hidden';
    document.body.appendChild(modal);
  }

  const rows = loc.rows || [];
  const selectedKeys = new Set();
  const batchCode = loc.next_batch_code || 'A';
  const prevBatches = loc.batches || [];
  const prevCumQty = Number(loc.dispatched_qty || 0);
  const prevCumUnit = loc.unit || 'SQMT';

  const prevBatchesHtml = prevBatches.length > 0
    ? `
      <div style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px; padding:12px 14px; margin-bottom:16px;">
        <div style="font-weight:800; font-size:0.82rem; color:#1e293b; margin-bottom:8px;">
          📦 Previous Dispatch Sets Saved for 📍 ${escapeHtml(loc.location)} (Cumulative so far: ${prevCumQty} ${escapeHtml(prevCumUnit)} across ${loc.dispatched_parts}/${loc.total_parts} parts)
        </div>
        <div style="overflow-x:auto;">
          <table style="width:100%; border-collapse:collapse; font-size:0.76rem; background:#ffffff; border-radius:6px;">
            <thead>
              <tr style="background:#e2e8f0; color:#334155; text-align:left;">
                <th style="padding:6px 8px;">Status</th>
                <th style="padding:6px 8px;">Date</th>
                <th style="padding:6px 8px;">DC No</th>
                <th style="padding:6px 8px;">Vehicle No</th>
                <th style="padding:6px 8px;">Driver / Transporter</th>
                <th style="padding:6px 8px; text-align:right;">Parts</th>
                <th style="padding:6px 8px; text-align:right;">Set Qty</th>
                <th style="padding:6px 8px; text-align:right;">Cumulative Qty</th>
              </tr>
            </thead>
            <tbody>
              ${prevBatches.map(b => {
                const st = getDispatchBatchBadgeStyle(b.batch_code);
                return `
                  <tr style="border-bottom:1px solid #f1f5f9;">
                    <td style="padding:6px 8px;"><span style="background:${st.bg}; color:${st.fg}; border:1px solid ${st.bd}; font-weight:800; padding:1px 8px; border-radius:10px;">${escapeHtml(b.batch_code)}</span></td>
                    <td style="padding:6px 8px;">${escapeHtml(b.dispatch_date)}</td>
                    <td style="padding:6px 8px; font-weight:700;">${escapeHtml(b.dc_no)}</td>
                    <td style="padding:6px 8px;">${escapeHtml(b.vehicle_no)}</td>
                    <td style="padding:6px 8px;">${escapeHtml(b.driver_name || '-')}</td>
                    <td style="padding:6px 8px; text-align:right; font-weight:700;">${b.parts_count}</td>
                    <td style="padding:6px 8px; text-align:right; font-weight:700;">${b.batch_qty} ${escapeHtml(b.unit)}</td>
                    <td style="padding:6px 8px; text-align:right; font-weight:800; color:#4f46e5;">${b.cumulative_qty} ${escapeHtml(b.unit)}</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `
    : '';

  const todayStr = new Date().toISOString().split('T')[0];

  modal.innerHTML = `
    <div class="modal" style="max-width:1120px; width:96%; max-height:94vh; overflow-y:auto; background:#ffffff; border-radius:10px; padding:22px; box-shadow:0 12px 32px rgba(0,0,0,0.22);">
      <div class="modal-header" style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid #e2e8f0; padding-bottom:12px; margin-bottom:16px;">
        <div>
          <h3 style="margin:0; font-size:1.15rem; display:flex; align-items:center; gap:8px; color:#0f172a;">
            🚚 Update Dispatch — 📍 ${escapeHtml(loc.location)} • Set Status:
            <span style="background:#dbeafe; color:#1d4ed8; border:1px solid #93c5fd; padding:2px 10px; border-radius:14px; font-size:0.9rem;">${escapeHtml(batchCode)}</span>
          </h3>
          <p style="margin:3px 0 0 0; font-size:0.8rem; color:#64748b;">Select Duct Nos from <strong>${escapeHtml(loc.location)}</strong> Area List to mark status <strong>"${escapeHtml(batchCode)}"</strong> for this dispatch.</p>
        </div>
        <button type="button" id="dispatch-upd-close" style="background:none; border:none; font-size:1.5rem; cursor:pointer;">&times;</button>
      </div>

      <!-- Auto-populated Planning Details -->
      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(170px, 1fr)); gap:10px; background:#eff6ff; border:1px solid #bfdbfe; border-radius:8px; padding:12px 14px; margin-bottom:16px;">
        <div><div style="font-size:0.68rem; font-weight:800; color:#475569; text-transform:uppercase;">JOB NO.</div><div style="font-weight:800; color:#1e3a8a; font-family:monospace;">#${escapeHtml(project.job_no)}</div></div>
        <div><div style="font-size:0.68rem; font-weight:800; color:#475569; text-transform:uppercase;">CUSTOMER NAME</div><div style="font-weight:700; color:#0f172a;">${escapeHtml(project.customer_name)}</div></div>
        <div><div style="font-size:0.68rem; font-weight:800; color:#475569; text-transform:uppercase;">PROJECT NAME</div><div style="font-weight:700; color:#0f172a;">${escapeHtml(project.project_name)}</div></div>
        <div><div style="font-size:0.68rem; font-weight:800; color:#475569; text-transform:uppercase;">LOCATION / BLOCK</div><div style="font-weight:800; color:#4338ca;">📍 ${escapeHtml(loc.location)}</div></div>
        <div><div style="font-size:0.68rem; font-weight:800; color:#475569; text-transform:uppercase;">BLOCK PARTS</div><div style="font-weight:800; color:#0f766e;">${loc.dispatched_parts} / ${loc.total_parts} Dispatched</div></div>
      </div>

      ${prevBatchesHtml}

      <form id="form-dispatch-batch">
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:14px; margin-bottom:12px;">
          <div class="form-group">
            <label class="form-label" style="font-weight:800; font-size:0.76rem; color:#334155; text-transform:uppercase;">DISPATCH DATE *</label>
            <input type="date" id="du-input-date" class="form-input" value="${todayStr}" required style="width:100%;">
          </div>
          <div class="form-group">
            <label class="form-label" style="font-weight:800; font-size:0.76rem; color:#334155; text-transform:uppercase;">DELIVERY CHALLAN (DC) NO *</label>
            <input type="text" id="du-input-dc" class="form-input" placeholder="e.g. DC-0012/26" required style="width:100%;">
          </div>
        </div>

        <div style="display:grid; grid-template-columns:1fr 1fr; gap:14px; margin-bottom:16px;">
          <div class="form-group">
            <label class="form-label" style="font-weight:800; font-size:0.76rem; color:#334155; text-transform:uppercase;">VEHICLE NO *</label>
            <input type="text" id="du-input-vehicle" class="form-input" placeholder="e.g. KA-01-AB-1234" required style="width:100%;">
          </div>
          <div class="form-group">
            <label class="form-label" style="font-weight:800; font-size:0.76rem; color:#334155; text-transform:uppercase;">DRIVER / TRANSPORTER NAME</label>
            <input type="text" id="du-input-driver" class="form-input" placeholder="e.g. Ramesh / VRL Logistics" style="width:100%;">
          </div>
        </div>

        <div style="border:1px solid #cbd5e1; border-radius:8px; padding:12px; margin-bottom:16px;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:10px;">
            <div style="font-weight:800; font-size:0.86rem; color:#0f172a;">
              📋 Area List — ${escapeHtml(loc.location)} (${loc.remaining_parts || 0} Pending Parts)
            </div>
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <input type="text" id="du-search-duct" class="form-input" placeholder="Filter Duct No..." style="font-size:0.78rem; padding:4px 10px; width:160px;">
              <button type="button" id="du-select-visible" class="btn btn-sm btn-outline" style="font-size:0.75rem; font-weight:700; cursor:pointer;">☑️ Select All Visible Pending</button>
              <button type="button" id="du-clear-sel" class="btn btn-sm btn-outline" style="font-size:0.75rem; font-weight:700; cursor:pointer;">Clear</button>
            </div>
          </div>

          <div style="max-height:280px; overflow:auto; border:1px solid #e2e8f0; border-radius:6px;">
            <table class="table" style="width:100%; border-collapse:collapse; font-size:0.79rem;">
              <thead style="position:sticky; top:0; background:#f1f5f9; z-index:2; border-bottom:2px solid #cbd5e1;">
                <tr>
                  <th style="padding:7px 8px; width:40px; text-align:center;">Mark</th>
                  <th style="padding:7px 8px; text-align:left;">Status</th>
                  <th style="padding:7px 8px; text-align:left;">Duct No.</th>
                  <th style="padding:7px 8px; text-align:left;">Size (mm)</th>
                  <th style="padding:7px 8px; text-align:right;">Length</th>
                  <th style="padding:7px 8px; text-align:left;">Item / Specification</th>
                  <th style="padding:7px 8px; text-align:right;">Qty</th>
                  <th style="padding:7px 8px; text-align:left;">Unit</th>
                </tr>
              </thead>
              <tbody id="du-area-tbody" style="user-select:none;">
                ${rows.map(r => {
                  const isAlready = !!r.status;
                  const st = isAlready ? getDispatchBatchBadgeStyle(r.status) : null;
                  return `
                    <tr class="du-part-row" data-duct="${escapeHtml(String(r.duct_no).toLowerCase())}" style="border-bottom:1px solid #f1f5f9; background:${isAlready ? '#f8fafc' : '#ffffff'}; opacity:${isAlready ? '0.78' : '1'};">
                      <td style="padding:6px 8px; text-align:center;">
                        ${isAlready
                          ? '<span title="Already dispatched">🔒</span>'
                          : `<input type="checkbox" class="du-row-chk" data-key="${escapeHtml(r.row_key)}" style="width:16px; height:16px; cursor:pointer; accent-color:#4f46e5;">`
                        }
                      </td>
                      <td style="padding:6px 8px;">
                        ${isAlready
                          ? `<span style="background:${st.bg}; color:${st.fg}; border:1px solid ${st.bd}; font-weight:800; padding:1px 8px; border-radius:10px; font-size:0.72rem;">${escapeHtml(r.status)}</span>`
                          : `<span class="du-pending-badge" data-key="${escapeHtml(r.row_key)}" style="color:#94a3b8; font-weight:800; font-size:0.72rem;">Pending</span>`
                        }
                      </td>
                      <td style="padding:6px 8px; font-weight:700; color:#0f172a;">${escapeHtml(r.duct_no)}</td>
                      <td style="padding:6px 8px; color:#475569;">${escapeHtml(r.size || '-')}</td>
                      <td style="padding:6px 8px; text-align:right; color:#475569;">${escapeHtml(r.length_mm || '-')}</td>
                      <td style="padding:6px 8px; color:#334155;">${escapeHtml(r.item_label)}</td>
                      <td style="padding:6px 8px; text-align:right; font-weight:700;">${r.qty}</td>
                      <td style="padding:6px 8px; color:#64748b;">${escapeHtml(r.unit)}</td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>

        <div id="du-summary-box" style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px; padding:14px; margin-bottom:16px;"></div>

        <div class="modal-footer" style="display:flex; justify-content:flex-end; gap:10px; border-top:1px solid #e2e8f0; padding-top:14px;">
          <button type="button" class="btn btn-outline" id="du-btn-cancel">Cancel</button>
          <button type="submit" class="btn btn-primary" id="du-btn-save" style="font-weight:800; padding:8px 22px;">💾 Save Dispatch Set ${escapeHtml(batchCode)}</button>
        </div>
      </form>
    </div>
  `;

  const refreshSummaryBox = () => {
    const box = document.getElementById('du-summary-box');
    if (!box) return;
    const selRows = rows.filter(r => !r.status && selectedKeys.has(r.row_key));
    const grouped = new Map();
    let currentBatchQty = 0;
    selRows.forEach(r => {
      currentBatchQty += Number(r.qty || 0);
      const k = `${r.item_label}||${r.unit}`;
      if (!grouped.has(k)) grouped.set(k, { item_label: r.item_label, unit: r.unit, count: 0, qty: 0 });
      const g = grouped.get(k);
      g.count += 1;
      g.qty = Math.round((g.qty + Number(r.qty || 0)) * 1000) / 1000;
    });
    currentBatchQty = Math.round(currentBatchQty * 1000) / 1000;
    const newCumulative = Math.round((prevCumQty + currentBatchQty) * 1000) / 1000;
    const totalLocQty = Number(loc.total_qty || 0);
    const pendingAfter = Math.max(0, Math.round((totalLocQty - newCumulative) * 1000) / 1000);

    const summaryRowsHtml = grouped.size === 0
      ? `<tr><td colspan="4" style="padding:10px; text-align:center; color:#64748b;">Select Duct Nos above to preview Set <strong>${escapeHtml(batchCode)}</strong> Dispatched Item Summary &amp; Cumulative Totals for <strong>${escapeHtml(loc.location)}</strong>.</td></tr>`
      : Array.from(grouped.values()).map(g => `
          <tr style="border-bottom:1px solid #e2e8f0;">
            <td style="padding:6px 10px; font-weight:600; color:#1e293b;">${escapeHtml(g.item_label)}</td>
            <td style="padding:6px 10px; text-align:right; font-weight:700;">${g.count}</td>
            <td style="padding:6px 10px; text-align:right; font-weight:700;">${g.qty}</td>
            <td style="padding:6px 10px;">${escapeHtml(g.unit)}</td>
          </tr>
        `).join('');

    let narrativeHtml = '';
    if (grouped.size > 0) {
      const breakdown = Array.from(grouped.values()).map(g => {
        const countStr = g.count === 1 ? '1 part is' : `${g.count} parts are`;
        return `<strong>${countStr} ${escapeHtml(g.item_label)}</strong> (${g.qty} ${escapeHtml(g.unit)})`;
      }).join(', and ');
      narrativeHtml = `
        <div style="background:#eff6ff; border:1px solid #bfdbfe; border-radius:6px; padding:8px 12px; font-size:0.8rem; color:#1e40af; margin-bottom:10px; line-height:1.45;">
          📢 In <strong>Status ${escapeHtml(batchCode)}</strong>: <strong>${selRows.length} items</strong> will be dispatched, and in that ${breakdown}. <strong>Consolidated Set Qty: ${currentBatchQty} ${escapeHtml(prevCumUnit)}</strong>.
        </div>
      `;
    }

    box.innerHTML = `
      <div style="font-weight:800; font-size:0.84rem; color:#0f172a; margin-bottom:8px;">
        📊 Dispatched Item Summary — ${escapeHtml(loc.location)} (Set ${escapeHtml(batchCode)} • ${selRows.length} parts selected)
      </div>
      ${narrativeHtml}
      <table style="width:100%; border-collapse:collapse; font-size:0.78rem; background:#ffffff; border:1px solid #e2e8f0; border-radius:6px; margin-bottom:10px;">
        <thead>
          <tr style="background:#e2e8f0; color:#334155;">
            <th style="padding:6px 10px; text-align:left;">Dispatched Item / Gauge Spec</th>
            <th style="padding:6px 10px; text-align:right;">Parts Count</th>
            <th style="padding:6px 10px; text-align:right;">Total Qty</th>
            <th style="padding:6px 10px; text-align:left;">Unit</th>
          </tr>
        </thead>
        <tbody>
          ${summaryRowsHtml}
        </tbody>
      </table>
      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(180px, 1fr)); gap:10px;">
        <div style="background:#dbeafe; border:1px solid #93c5fd; border-radius:6px; padding:8px 12px;">
          <div style="font-size:0.7rem; font-weight:800; color:#1e40af;">CURRENT SET (${escapeHtml(batchCode)}) TOTAL</div>
          <div style="font-size:1.05rem; font-weight:800; color:#1e3a8a;">${currentBatchQty} ${escapeHtml(prevCumUnit)} (${selRows.length} parts)</div>
        </div>
        <div style="background:#dcfce7; border:1px solid #86efac; border-radius:6px; padding:8px 12px;">
          <div style="font-size:0.7rem; font-weight:800; color:#166534;">CUMULATIVE (${escapeHtml(loc.location)})</div>
          <div style="font-size:1.05rem; font-weight:800; color:#15803d;">${newCumulative} ${escapeHtml(prevCumUnit)} (${loc.dispatched_parts + selRows.length}/${loc.total_parts} parts)</div>
        </div>
        <div style="background:#fef3c7; border:1px solid #fcd34d; border-radius:6px; padding:8px 12px;">
          <div style="font-size:0.7rem; font-weight:800; color:#92400e;">REMAINING AFTER SAVE</div>
          <div style="font-size:1.05rem; font-weight:800; color:#b45309;">${pendingAfter} ${escapeHtml(prevCumUnit)} (${Math.max(0, loc.remaining_parts - selRows.length)} parts)</div>
        </div>
      </div>
    `;
  };

  refreshSummaryBox();

  document.getElementById('dispatch-upd-close').onclick = () => modal.classList.add('hidden');
  document.getElementById('du-btn-cancel').onclick = () => modal.classList.add('hidden');

  const syncRowVisual = (chk, skipSummary = false) => {
    const k = chk.dataset.key;
    const tr = chk.closest('tr');
    const badge = tr ? tr.querySelector('.du-pending-badge') : null;
    if (chk.checked) {
      selectedKeys.add(k);
      if (tr) tr.style.background = '#eff6ff';
      if (badge) { badge.textContent = batchCode; badge.style.color = '#1d4ed8'; }
    } else {
      selectedKeys.delete(k);
      if (tr) tr.style.background = '#ffffff';
      if (badge) { badge.textContent = 'Pending'; badge.style.color = '#94a3b8'; }
    }
    if (!skipSummary) refreshSummaryBox();
  };

  modal.querySelectorAll('.du-row-chk').forEach(chk => {
    chk.addEventListener('click', (e) => {
      if (chk.dataset.dragHandled === '1') {
        e.preventDefault();
        delete chk.dataset.dragHandled;
      }
    });
    chk.onchange = () => syncRowVisual(chk);
  });

  // Hold-and-drag box selection across pending duct rows (stops on mouseup)
  const duTbody = document.getElementById('du-area-tbody');
  let isDragSelecting = false;
  let dragTargetState = true;
  let dragStartIdx = -1;
  const allDuRows = Array.from(modal.querySelectorAll('.du-part-row'));

  const applyDragRange = (endIdx) => {
    if (dragStartIdx < 0 || endIdx < 0) return;
    const lo = Math.min(dragStartIdx, endIdx);
    const hi = Math.max(dragStartIdx, endIdx);
    for (let i = lo; i <= hi; i++) {
      const tr = allDuRows[i];
      if (!tr || tr.style.display === 'none') continue;
      const chk = tr.querySelector('.du-row-chk');
      if (chk && chk.checked !== dragTargetState) {
        chk.checked = dragTargetState;
        syncRowVisual(chk, true);
      }
    }
    refreshSummaryBox();
  };

  if (duTbody) {
    allDuRows.forEach((tr, idx) => {
      tr.style.cursor = tr.querySelector('.du-row-chk') ? 'pointer' : 'default';
      tr.addEventListener('mousedown', (e) => {
        if (e.button !== 0) return;
        const chk = tr.querySelector('.du-row-chk');
        if (!chk) return;
        isDragSelecting = true;
        dragTargetState = !chk.checked;
        dragStartIdx = idx;
        if (e.target === chk) {
          chk.dataset.dragHandled = '1';
        } else {
          e.preventDefault();
        }
        if (chk.checked !== dragTargetState) {
          chk.checked = dragTargetState;
          syncRowVisual(chk);
        }
      });
      tr.addEventListener('mouseenter', () => {
        if (!isDragSelecting) return;
        applyDragRange(idx);
      });
    });
  }

  const stopDragSelection = () => {
    isDragSelecting = false;
    dragStartIdx = -1;
  };
  if (window._duStopDragHandler) {
    window.removeEventListener('mouseup', window._duStopDragHandler);
  }
  window._duStopDragHandler = stopDragSelection;
  window.addEventListener('mouseup', stopDragSelection);

  const searchEl = document.getElementById('du-search-duct');
  if (searchEl) {
    searchEl.oninput = () => {
      const q = searchEl.value.trim().toLowerCase();
      modal.querySelectorAll('.du-part-row').forEach(tr => {
        tr.style.display = !q || tr.dataset.duct.includes(q) ? '' : 'none';
      });
    };
  }

  const selVisBtn = document.getElementById('du-select-visible');
  if (selVisBtn) {
    selVisBtn.onclick = () => {
      modal.querySelectorAll('.du-part-row').forEach(tr => {
        if (tr.style.display === 'none') return;
        const chk = tr.querySelector('.du-row-chk');
        if (chk && !chk.checked) {
          chk.checked = true;
          syncRowVisual(chk);
        }
      });
    };
  }

  const clearBtn = document.getElementById('du-clear-sel');
  if (clearBtn) {
    clearBtn.onclick = () => {
      modal.querySelectorAll('.du-row-chk').forEach(chk => {
        if (chk.checked) {
          chk.checked = false;
          syncRowVisual(chk);
        }
      });
    };
  }

  document.getElementById('form-dispatch-batch').onsubmit = async (e) => {
    e.preventDefault();
    if (selectedKeys.size === 0) {
      return showToast('Please select at least one Duct No. from the Area List.', 'error');
    }

    const saveBtn = document.getElementById('du-btn-save');
    if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = 'Saving...'; }

    const payload = {
      branch: project.branch,
      dispatch_date: document.getElementById('du-input-date').value,
      dc_no: document.getElementById('du-input-dc').value.trim(),
      vehicle_no: document.getElementById('du-input-vehicle').value.trim(),
      driver_name: document.getElementById('du-input-driver').value.trim(),
      location_id: loc.id,
      row_keys: Array.from(selectedKeys)
    };

    try {
      const res = await apiFetch(`/dispatch/projects/${encodeURIComponent(project.job_no)}/batch`, {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (res.ok) {
        modal.classList.add('hidden');
        showToast(data.message || 'Dispatch saved successfully!');
        if (typeof onSavedCallback === 'function') await onSavedCallback();
        const refreshedP = (cachedDispatchProjects || []).find(x => x.job_no === project.job_no) || data.project;
        const refreshedL = refreshedP ? (refreshedP.locations || []).find(y => String(y.id) === String(loc.id)) : (data.location || loc);
        if (refreshedP && refreshedL) {
          openCumulativeDispatchReportModal(refreshedP, refreshedL);
        }
      } else {
        showToast(data.error || 'Failed to save dispatch set', 'error');
        if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = `💾 Save Dispatch Set ${batchCode}`; }
      }
    } catch (err) {
      showToast('Network error saving dispatch', 'error');
      if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = `💾 Save Dispatch Set ${batchCode}`; }
    }
  };

  modal.classList.remove('hidden');
}

function openCumulativeDispatchReportModal(project, loc) {
  let modal = document.getElementById('modal-dispatch-cumulative-report');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'modal-dispatch-cumulative-report';
    modal.className = 'modal-backdrop hidden';
    document.body.appendChild(modal);
  }

  const allRows = loc.rows || [];
  const batches = loc.batches || [];

  const getBatchItems = (b) => {
    if (Array.isArray(b.items_summary) && b.items_summary.length > 0) return b.items_summary;
    const map = new Map();
    (b.parts || []).forEach(p => {
      const label = p.item_label || 'Duct Item';
      const u = p.unit || loc.unit || 'SQMT';
      const k = `${label}||${u}`;
      if (!map.has(k)) map.set(k, { item_label: label, unit: u, parts_count: 0, qty: 0 });
      const entry = map.get(k);
      entry.parts_count += 1;
      entry.qty = Math.round((entry.qty + (Number(p.qty) || 0)) * 1000) / 1000;
    });
    return Array.from(map.values());
  };

  const batchesHtml = batches.length === 0
    ? `<tr><td colspan="9" style="text-align:center; padding:18px; color:#64748b;">No dispatch sets recorded yet.</td></tr>`
    : batches.map(b => {
        const st = getDispatchBatchBadgeStyle(b.batch_code);
        const bItems = getBatchItems(b);
        const itemsFormatted = bItems.length > 0
          ? bItems.map(it => `
              <div style="margin-bottom:2px; line-height:1.35;">
                • <strong style="color:#0f172a;">${escapeHtml(it.item_label)}</strong>: 
                <span style="color:#0284c7; font-weight:700;">${it.parts_count} ${it.parts_count === 1 ? 'part' : 'parts'}</span> 
                <span style="color:#15803d; font-weight:700;">(${it.qty} ${escapeHtml(it.unit)})</span>
              </div>
            `).join('')
          : '<span style="color:#94a3b8;">-</span>';

        return `
          <tr style="border-bottom:1px solid #e2e8f0; vertical-align:top;">
            <td style="padding:8px 10px;"><span style="background:${st.bg}; color:${st.fg}; border:1px solid ${st.bd}; font-weight:800; padding:2px 9px; border-radius:12px;">${escapeHtml(b.batch_code)}</span></td>
            <td style="padding:8px 10px; white-space:nowrap;">${escapeHtml(b.dispatch_date)}</td>
            <td style="padding:8px 10px; font-weight:700; white-space:nowrap;">${escapeHtml(b.dc_no)}</td>
            <td style="padding:8px 10px; white-space:nowrap;">${escapeHtml(b.vehicle_no)}</td>
            <td style="padding:8px 10px;">${escapeHtml(b.driver_name || '-')}</td>
            <td style="padding:8px 10px; font-size:0.75rem; color:#334155;">${itemsFormatted}</td>
            <td style="padding:8px 10px; text-align:right; font-weight:700;">${b.parts_count}</td>
            <td style="padding:8px 10px; text-align:right; font-weight:700;">${b.batch_qty} ${escapeHtml(b.unit)}</td>
            <td style="padding:8px 10px; text-align:right; font-weight:800; color:#4f46e5;">${b.cumulative_qty} ${escapeHtml(b.unit)}</td>
          </tr>
        `;
      }).join('');

  const batchDifferentiationCardsHtml = batches.length === 0
    ? `
      <div style="background:#f8fafc; border:1px dashed #cbd5e1; border-radius:8px; padding:16px; text-align:center; color:#64748b; font-size:0.82rem; margin-bottom:18px;">
        No dispatch batches have been recorded yet for 📍 <strong>${escapeHtml(loc.location)}</strong>.
      </div>
    `
    : batches.map(b => {
        const st = getDispatchBatchBadgeStyle(b.batch_code);
        const bItems = getBatchItems(b);
        const totalParts = b.parts_count || bItems.reduce((s, it) => s + (it.parts_count || 0), 0);
        const totalBatchQty = b.batch_qty || bItems.reduce((s, it) => s + (it.qty || 0), 0);
        const unit = b.unit || loc.unit || 'SQMT';

        let narrative = '';
        if (bItems.length > 0) {
          const breakdownList = bItems.map(it => {
            const countLabel = it.parts_count === 1 ? '1 part' : `${it.parts_count} parts`;
            return `<strong>${countLabel}</strong> are <strong>${escapeHtml(it.item_label)}</strong> (<span style="color:#15803d; font-weight:700;">${it.qty} ${escapeHtml(it.unit)}</span>)`;
          }).join(', and ');
          narrative = `In <strong style="color:${st.fg};">Status ${escapeHtml(b.batch_code)}</strong>: <strong>${totalParts} items</strong> are dispatched, and in that ${breakdownList}.`;
        } else {
          narrative = `In <strong style="color:${st.fg};">Status ${escapeHtml(b.batch_code)}</strong>: <strong>${totalParts} items</strong> are dispatched.`;
        }

        const itemRowsHtml = bItems.map((it, itIdx) => {
          return `
            <tr style="border-bottom:1px solid #f1f5f9;">
              <td style="padding:7px 10px; color:#64748b; font-weight:600; text-align:center;">${itIdx + 1}</td>
              <td style="padding:7px 10px; font-weight:700; color:#0f172a;">${escapeHtml(it.item_label)}</td>
              <td style="padding:7px 10px; text-align:right; font-weight:700; color:#0284c7;">${it.parts_count}</td>
              <td style="padding:7px 10px; text-align:right; font-weight:800; color:#15803d;">${it.qty}</td>
              <td style="padding:7px 10px; color:#475569; font-weight:600;">${escapeHtml(it.unit)}</td>
            </tr>
          `;
        }).join('');

        return `
          <div style="background:#ffffff; border:1px solid #cbd5e1; border-radius:8px; margin-bottom:14px; overflow:hidden; box-shadow:0 1px 2px rgba(0,0,0,0.04);">
            <div style="background:#f8fafc; border-bottom:1px solid #e2e8f0; padding:10px 14px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
              <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                <span style="background:${st.bg}; color:${st.fg}; border:1px solid ${st.bd}; font-weight:800; padding:3px 12px; border-radius:12px; font-size:0.82rem;">Status ${escapeHtml(b.batch_code)}</span>
                <span style="font-weight:700; color:#0f172a; font-size:0.83rem;">DC No: ${escapeHtml(b.dc_no)}</span>
                <span style="color:#64748b; font-size:0.78rem;">📅 Date: <strong>${escapeHtml(b.dispatch_date)}</strong></span>
                <span style="color:#64748b; font-size:0.78rem;">🚛 Vehicle: <strong>${escapeHtml(b.vehicle_no)}</strong></span>
                ${b.driver_name ? `<span style="color:#64748b; font-size:0.78rem;">👤 Driver: <strong>${escapeHtml(b.driver_name)}</strong></span>` : ''}
              </div>
              <div style="font-size:0.82rem; font-weight:800; color:#1e40af; background:#eff6ff; border:1px solid #bfdbfe; padding:3px 10px; border-radius:6px;">
                Batch Set Qty: ${totalBatchQty} ${escapeHtml(unit)} • ${totalParts} parts
              </div>
            </div>

            <div style="background:#f0f9ff; border-bottom:1px solid #e0f2fe; padding:8px 14px; font-size:0.81rem; color:#0369a1; line-height:1.45;">
              📢 ${narrative} <span style="font-weight:800; color:#0c4a6e; margin-left:6px;">Consolidated Batch Total: ${totalBatchQty} ${escapeHtml(unit)}</span>
            </div>

            <div style="overflow-x:auto;">
              <table class="table" style="width:100%; border-collapse:collapse; font-size:0.79rem;">
                <thead>
                  <tr style="background:#f8fafc; color:#475569; text-align:left; border-bottom:1px solid #cbd5e1;">
                    <th style="padding:6px 10px; width:40px; text-align:center;">SI No</th>
                    <th style="padding:6px 10px;">Dispatched Item / Gauge Specification</th>
                    <th style="padding:6px 10px; text-align:right;">Dispatched Parts</th>
                    <th style="padding:6px 10px; text-align:right;">Consolidated Qty</th>
                    <th style="padding:6px 10px;">Unit</th>
                  </tr>
                </thead>
                <tbody>
                  ${itemRowsHtml}
                  <tr style="background:#f8fafc; border-top:2px solid #cbd5e1; font-weight:800; color:#0f172a;">
                    <td style="padding:8px 10px; text-align:center;">∑</td>
                    <td style="padding:8px 10px;">TOTAL FOR STATUS ${escapeHtml(b.batch_code)} (${bItems.length} Item Types Differentiated)</td>
                    <td style="padding:8px 10px; text-align:right; color:#0284c7;">${totalParts} parts</td>
                    <td style="padding:8px 10px; text-align:right; color:#15803d;">${totalBatchQty}</td>
                    <td style="padding:8px 10px;">${escapeHtml(unit)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        `;
      }).join('');

  const itemSummaryHtml = (loc.cumulative_item_summary || []).map(it => `
    <tr style="border-bottom:1px solid #f1f5f9;">
      <td style="padding:7px 10px; font-weight:600; color:#0f172a;">${escapeHtml(it.item_label)}</td>
      <td style="padding:7px 10px; text-align:right; font-weight:700;">${it.parts_count}</td>
      <td style="padding:7px 10px; text-align:right; font-weight:700;">${it.qty}</td>
      <td style="padding:7px 10px;">${escapeHtml(it.unit)}</td>
    </tr>
  `).join('');

  const unifiedRowsHtml = allRows.map(r => {
    const st = r.status ? getDispatchBatchBadgeStyle(r.status) : null;
    const statusPill = st
      ? `<span style="background:${st.bg}; color:${st.fg}; border:1px solid ${st.bd}; font-weight:800; padding:2px 9px; border-radius:12px; font-size:0.74rem;">${escapeHtml(r.status)}</span>`
      : `<span style="color:#94a3b8; font-size:0.74rem; font-weight:600;">Pending</span>`;
    return `
      <tr class="cum-area-row" data-status="${escapeHtml((r.status || 'PENDING').toLowerCase())}" data-duct="${escapeHtml(String(r.duct_no).toLowerCase())}" style="border-bottom:1px solid #f1f5f9;">
        <td style="padding:6px 10px;">${statusPill}</td>
        <td style="padding:6px 10px; font-weight:700; color:#0f172a;">${escapeHtml(r.duct_no)}</td>
        <td style="padding:6px 10px; color:#475569;">${escapeHtml(r.size || '-')}</td>
        <td style="padding:6px 10px; color:#334155;">${escapeHtml(r.item_label)}</td>
        <td style="padding:6px 10px; text-align:right; font-weight:700;">${r.qty}</td>
        <td style="padding:6px 10px; color:#64748b;">${escapeHtml(r.unit)}</td>
        <td style="padding:6px 10px; font-size:0.75rem; color:#475569;">${r.dc_no ? `${escapeHtml(r.dc_no)} • ${escapeHtml(r.dispatch_date)} • ${escapeHtml(r.vehicle_no)}` : '-'}</td>
      </tr>
    `;
  }).join('');

  modal.innerHTML = `
    <div class="modal" style="max-width:1160px; width:96%; max-height:94vh; overflow-y:auto; background:#ffffff; border-radius:10px; padding:24px; box-shadow:0 12px 32px rgba(0,0,0,0.22);">
      <div class="modal-header" style="display:flex; justify-content:space-between; align-items:center; border-bottom:2px solid #e2e8f0; padding-bottom:12px; margin-bottom:16px;">
        <div>
          <h3 style="margin:0; font-size:1.18rem; color:#0f172a;">
            ${loc.is_fully_dispatched ? '✅ Final Cumulative Dispatch Report' : '📊 Cumulative Dispatch Report (In-Progress)'} — #${escapeHtml(project.job_no)} • 📍 ${escapeHtml(loc.location)}
          </h3>
          <div style="font-size:0.82rem; color:#64748b; margin-top:3px;">
            Customer: <strong>${escapeHtml(project.customer_name)}</strong> • Project: <strong>${escapeHtml(project.project_name)}</strong> • Place: ${escapeHtml(project.place)} • Branch: <strong>${escapeHtml((project.branch || '').toUpperCase())}</strong>
          </div>
        </div>
        <div style="display:flex; align-items:center; gap:8px;">
          <button type="button" id="cum-btn-dl-xlsx" class="btn btn-sm btn-primary" style="font-weight:700; cursor:pointer;">📊 Download Cumulative Excel (.xlsx)</button>
          <button type="button" id="cum-btn-close" style="background:none; border:none; font-size:1.5rem; cursor:pointer;">&times;</button>
        </div>
      </div>

      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(170px, 1fr)); gap:12px; margin-bottom:18px;">
        <div style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px; padding:10px 14px;">
          <div style="font-size:0.7rem; font-weight:800; color:#475569;">AREA LIST PARTS (${escapeHtml(loc.location)})</div>
          <div style="font-size:1.25rem; font-weight:800; color:#0f172a;">${loc.total_parts}</div>
        </div>
        <div style="background:#dcfce7; border:1px solid #86efac; border-radius:8px; padding:10px 14px;">
          <div style="font-size:0.7rem; font-weight:800; color:#166534;">CUMULATIVE DISPATCHED</div>
          <div style="font-size:1.25rem; font-weight:800; color:#15803d;">${loc.dispatched_parts} parts (${loc.dispatched_qty} ${escapeHtml(loc.unit)})</div>
        </div>
        <div style="background:#fef3c7; border:1px solid #fcd34d; border-radius:8px; padding:10px 14px;">
          <div style="font-size:0.7rem; font-weight:800; color:#92400e;">PENDING PARTS / QTY</div>
          <div style="font-size:1.25rem; font-weight:800; color:#b45309;">${loc.remaining_parts} parts (${loc.remaining_qty} ${escapeHtml(loc.unit)})</div>
        </div>
        <div style="background:#eef2ff; border:1px solid #c7d2fe; border-radius:8px; padding:10px 14px;">
          <div style="font-size:0.7rem; font-weight:800; color:#3730a3;">TOTAL DISPATCH SETS</div>
          <div style="font-size:1.25rem; font-weight:800; color:#4338ca;">${batches.length} Sets (${batches.map(b => b.batch_code).join(', ')})</div>
        </div>
      </div>

      <h4 style="margin:0 0 8px 0; font-size:0.9rem; color:#1e293b;">1. Section-Wise Dispatch Batches (Status A, B, C...)</h4>
      <div style="overflow-x:auto; border:1px solid #e2e8f0; border-radius:8px; margin-bottom:18px;">
        <table class="table" style="width:100%; border-collapse:collapse; font-size:0.79rem;">
          <thead>
            <tr style="background:#f1f5f9; color:#334155; text-align:left; border-bottom:2px solid #cbd5e1;">
              <th style="padding:8px 10px;">Status</th>
              <th style="padding:8px 10px;">Dispatch Date</th>
              <th style="padding:8px 10px;">DC No</th>
              <th style="padding:8px 10px;">Vehicle No</th>
              <th style="padding:8px 10px;">Driver / Transporter</th>
              <th style="padding:8px 10px;">Dispatched Item Summary</th>
              <th style="padding:8px 10px; text-align:right;">Parts</th>
              <th style="padding:8px 10px; text-align:right;">Set Qty</th>
              <th style="padding:8px 10px; text-align:right;">Cumulative Qty</th>
            </tr>
          </thead>
          <tbody>${batchesHtml}</tbody>
        </table>
      </div>

      <h4 style="margin:0 0 8px 0; font-size:0.9rem; color:#1e293b;">2. Batch-Wise Item Differentiation &amp; Consolidated Summary (Per Status)</h4>
      <div style="margin-bottom:18px;">
        ${batchDifferentiationCardsHtml}
      </div>

      <h4 style="margin:0 0 8px 0; font-size:0.9rem; color:#1e293b;">3. Cumulative Dispatched Item Summary &amp; Grand Total (Across All Statuses)</h4>
      <div style="overflow-x:auto; border:1px solid #e2e8f0; border-radius:8px; margin-bottom:18px;">
        <table class="table" style="width:100%; border-collapse:collapse; font-size:0.8rem;">
          <thead>
            <tr style="background:#f1f5f9; color:#334155; text-align:left; border-bottom:2px solid #cbd5e1;">
              <th style="padding:8px 10px;">Item / Gauge Specification</th>
              <th style="padding:8px 10px; text-align:right;">Total Parts</th>
              <th style="padding:8px 10px; text-align:right;">Total Dispatched Qty</th>
              <th style="padding:8px 10px;">Unit</th>
            </tr>
          </thead>
          <tbody>
            ${itemSummaryHtml}
            <tr style="background:#ecfdf5; border-top:2px solid #86efac; font-weight:800; color:#15803d;">
              <td style="padding:9px 10px;">GRAND CUMULATIVE TOTAL (${escapeHtml(loc.location)})</td>
              <td style="padding:9px 10px; text-align:right;">${loc.dispatched_parts}</td>
              <td style="padding:9px 10px; text-align:right;">${loc.dispatched_qty}</td>
              <td style="padding:9px 10px;">${escapeHtml(loc.unit)}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:8px;">
        <h4 style="margin:0; font-size:0.9rem; color:#1e293b;">4. Area List — ${escapeHtml(loc.location)} (All Dispatched Statuses A, B, C...)</h4>
        <div style="display:flex; gap:8px;">
          <input type="text" id="cum-search-duct" class="form-input" placeholder="Search Duct No..." style="font-size:0.78rem; padding:4px 10px; width:160px;">
          <select id="cum-filter-status" class="form-select" style="font-size:0.78rem; padding:4px 10px;">
            <option value="all">All Statuses</option>
            ${batches.map(b => `<option value="${escapeHtml(b.batch_code.toLowerCase())}">Status ${escapeHtml(b.batch_code)}</option>`).join('')}
            ${loc.remaining_parts > 0 ? '<option value="pending">Pending</option>' : ''}
          </select>
        </div>
      </div>
      <div style="max-height:300px; overflow:auto; border:1px solid #e2e8f0; border-radius:8px;">
        <table class="table" style="width:100%; border-collapse:collapse; font-size:0.78rem;">
          <thead style="position:sticky; top:0; background:#f1f5f9; z-index:2; border-bottom:2px solid #cbd5e1;">
            <tr>
              <th style="padding:7px 10px;">Status</th>
              <th style="padding:7px 10px;">Duct No.</th>
              <th style="padding:7px 10px;">Size (mm)</th>
              <th style="padding:7px 10px;">Specification</th>
              <th style="padding:7px 10px; text-align:right;">Qty</th>
              <th style="padding:7px 10px;">Unit</th>
              <th style="padding:7px 10px;">DC / Date / Vehicle</th>
            </tr>
          </thead>
          <tbody>${unifiedRowsHtml}</tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById('cum-btn-close').onclick = () => modal.classList.add('hidden');
  document.getElementById('cum-btn-dl-xlsx').onclick = () => downloadCumulativeReportExcel(project.job_no, project.branch, loc.id, loc.location);

  const applyCumFilter = () => {
    const q = (document.getElementById('cum-search-duct').value || '').trim().toLowerCase();
    const st = (document.getElementById('cum-filter-status').value || 'all').toLowerCase();
    modal.querySelectorAll('.cum-area-row').forEach(tr => {
      const mDuct = !q || tr.dataset.duct.includes(q);
      const mSt = st === 'all' || tr.dataset.status === st;
      tr.style.display = mDuct && mSt ? '' : 'none';
    });
  };
  document.getElementById('cum-search-duct').oninput = applyCumFilter;
  document.getElementById('cum-filter-status').onchange = applyCumFilter;

  modal.classList.remove('hidden');
}

// ─── Annual Financial Year Archive & Backup Panel ─────────────────────────────
async function renderArchivePanel(container, role, user) {
  const isAdmin = (role === 'admin' || (user && user.hasAdminPower));
  if (!isAdmin) {
    container.innerHTML = `
      <div class="card" style="padding:32px; text-align:center;">
        <h4 style="color:#b91c1c;">Access Restricted</h4>
        <p style="color:var(--text-muted); font-size:0.9rem;">Only System Administrators are authorized to access Annual Financial Year Archival and Data Management.</p>
      </div>
    `;
    return;
  }

  const scopedBranch = (currentBranch || (user && user.branch) || 'maalur').toLowerCase();

  container.innerHTML = `
    <div class="card" style="margin-bottom:24px; padding:24px;">
      <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:16px; margin-bottom:20px; border-bottom:1px solid #e2e8f0; padding-bottom:16px;">
        <div>
          <h3 style="margin:0 0 4px 0; color:var(--text-primary); display:flex; align-items:center; gap:8px;">
            <span>📦</span> Annual Financial Year Archive &amp; Storage Optimization — ${capitalize(scopedBranch)} Branch
          </h3>
          <p style="font-size:0.85rem; color:var(--text-muted); margin:0;">
            Download all files across departments for the Financial Year (1st April – 1st April of next year) as a ZIP, and safely clean completed project storage.
          </p>
        </div>
        <div style="display:flex; align-items:center; gap:10px; background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px; padding:6px 14px;">
          <label style="font-weight:700; font-size:0.85rem; color:#334155;">Select Financial Year:</label>
          <select id="archive-fy-select" class="form-select" style="font-weight:700; font-size:0.88rem; padding:4px 12px; border-radius:6px; cursor:pointer;">
            <option value="">Loading FYs...</option>
          </select>
        </div>
      </div>

      <div id="archive-fy-content" style="min-height:220px; display:flex; align-items:center; justify-content:center;">
        <p style="color:var(--text-muted);">Loading financial year statistics...</p>
      </div>
    </div>
  `;

  const fySelect = document.getElementById('archive-fy-select');
  const fyContent = document.getElementById('archive-fy-content');

  try {
    const res = await apiFetch('/archive/financial-years');
    const data = res.ok ? await res.json() : {};
    let availableFYs = data.financial_years || [];
    const now = new Date();
    const nowCalYear = now.getFullYear();
    const nowCalMonth = now.getMonth();
    const autoStartYear = nowCalMonth >= 3 ? nowCalYear : nowCalYear - 1;
    const autoCurrentFY = `${autoStartYear}-${String(autoStartYear + 1).slice(-2)}`;
    const currentFY = data.current_fy || autoCurrentFY;
    if (!availableFYs || availableFYs.length === 0) {
      availableFYs = [
        currentFY,
        `${autoStartYear - 1}-${String(autoStartYear).slice(-2)}`,
        `${autoStartYear - 2}-${String(autoStartYear - 1).slice(-2)}`
      ];
    }

    fySelect.innerHTML = availableFYs.map(fy => {
      const sY = parseInt(fy.split('-')[0], 10);
      const eY = sY + 1;
      return `<option value="${fy}" ${fy === currentFY ? 'selected' : ''}>FY ${fy} (1 Apr ${sY} – 1 Apr ${eY})</option>`;
    }).join('');

    fySelect.onchange = () => {
      loadFYStats(fySelect.value);
    };

    loadFYStats(fySelect.value || currentFY);
  } catch(e) {
    fyContent.innerHTML = '<p style="color:#dc2626;">Failed to load financial years.</p>';
  }

  async function loadFYStats(fy) {
    fyContent.innerHTML = `<div style="text-align:center; padding:32px; color:var(--text-muted);">Calculating statistics for FY ${fy}...</div>`;
    try {
      const res = await apiFetch(`/archive/summary?fy=${encodeURIComponent(fy)}&branch=${encodeURIComponent(scopedBranch)}`);
      const summary = res.ok ? await res.json() : null;
      if (!summary) throw new Error('Could not load summary');

      const startY = fy.split('-')[0];
      const endY = parseInt(startY, 10) + 1;

      fyContent.innerHTML = `
        <div style="width:100%;">
          <!-- Period Banner + Primary Actions -->
          <div style="background:#f0fdf4; border:1px solid #bbf7d0; border-radius:8px; padding:12px 18px; margin-bottom:20px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
            <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
              <span style="font-weight:700; color:#15803d; font-size:0.95rem;">📅 Active Financial Year Window:</span>
              <span style="font-weight:600; color:#1e293b; font-size:0.9rem;">1st April ${startY} to 1st April ${endY}</span>
              <span style="font-size:0.75rem; background:#ffffff; border:1px solid #86efac; color:#15803d; padding:3px 10px; border-radius:12px; font-weight:700;">Zero Data Loss Guarantee</span>
            </div>
            <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
              <button class="btn btn-primary btn-sm" id="btn-dl-fy-zip" style="display:inline-flex; align-items:center; gap:6px; font-weight:700; padding:8px 16px; border-radius:6px; cursor:pointer;">
                <span>📥</span> Download All Files as ZIP
              </button>
              <button class="btn btn-outline btn-sm" id="btn-dl-live-db" style="display:inline-flex; align-items:center; gap:6px; font-weight:700; padding:8px 14px; color:#1d4ed8; border-color:#93c5fd; background:#fff; border-radius:6px; cursor:pointer;">
                <span>💾</span> Download Live data.json
              </button>
              <button class="btn btn-outline btn-sm" id="btn-clean-fy-files" style="display:inline-flex; align-items:center; gap:6px; font-weight:700; padding:8px 14px; color:#dc2626; border-color:#fca5a5; background:#fff; border-radius:6px; cursor:pointer;">
                <span>🧹</span> Clean Completed Files (${summary.projects.completed_files_size_formatted})
              </button>
            </div>
          </div>

          <!-- Stats Grid -->
          <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(180px, 1fr)); gap:14px; margin-bottom:24px;">
            <div class="stat-card" style="border-top:4px solid #4f46e5;">
              <div class="stat-card-label">TOTAL PROJECTS</div>
              <div class="stat-card-value" style="font-size:1.4rem; color:#4f46e5;">${summary.projects.total}</div>
              <small style="color:#64748b; font-size:0.75rem;">Created during this FY</small>
            </div>
            <div class="stat-card" style="border-top:4px solid #16a34a;">
              <div class="stat-card-label">COMPLETED PROJECTS</div>
              <div class="stat-card-value" style="font-size:1.4rem; color:#16a34a;">${summary.projects.completed}</div>
              <small style="color:#15803d; font-size:0.75rem;">Eligible for server file cleanup</small>
            </div>
            <div class="stat-card" style="border-top:4px solid #d97706;">
              <div class="stat-card-label">IN-PROGRESS PROJECTS</div>
              <div class="stat-card-value" style="font-size:1.4rem; color:#d97706;">${summary.projects.in_progress}</div>
              <small style="color:#b45309; font-size:0.75rem;">🛡️ Permanently protected</small>
            </div>
            <div class="stat-card" style="border-top:4px solid #0284c7;">
              <div class="stat-card-label">COMPLETED FILES SIZE</div>
              <div class="stat-card-value" style="font-size:1.4rem; color:#0284c7;">${summary.projects.completed_files_size_formatted}</div>
              <small style="color:#64748b; font-size:0.75rem;">${summary.projects.completed_files_count} files on disk</small>
            </div>
            <div class="stat-card" style="border-top:4px solid #8b5cf6;">
              <div class="stat-card-label">PURCHASE ORDERS (PO)</div>
              <div class="stat-card-value" style="font-size:1.4rem; color:#8b5cf6;">${summary.purchase.total_pos}</div>
              <small style="color:#6d28d9; font-size:0.75rem;">🛡️ ${summary.purchase.pending_or_partial_pos} Pending/Partial</small>
            </div>
            <div class="stat-card" style="border-top:4px solid #0d9488;">
              <div class="stat-card-label">INWARD RECEIPTS (IGR)</div>
              <div class="stat-card-value" style="font-size:1.4rem; color:#0d9488;">${summary.purchase.total_igrs || 0}</div>
              <small style="color:#0f766e; font-size:0.75rem;">Goods receipts inwarded</small>
            </div>
            <div class="stat-card" style="border-top:4px solid #ea580c;">
              <div class="stat-card-label">STOCK &amp; BALANCES</div>
              <div class="stat-card-value" style="font-size:1.4rem; color:#ea580c;">${summary.balance ? summary.balance.total_materials_tracked : 0}</div>
              <small style="color:#c2410c; font-size:0.75rem;">🛡️ ${summary.balance ? summary.balance.low_stock_items : 0} Low Stock Alerts</small>
            </div>
            <div class="stat-card" style="border-top:4px solid #64748b;">
              <div class="stat-card-label">SCRAP GENERATION</div>
              <div class="stat-card-value" style="font-size:1.4rem; color:#334155;">${summary.scrap ? summary.scrap.total_scrap_kg : 0} <span style="font-size:0.85rem; font-weight:normal;">Kg</span></div>
              <small style="color:#475569; font-size:0.75rem;">🛡️ ${summary.scrap ? summary.scrap.net_scrap_kg : 0} Kg Net Balance</small>
            </div>
          </div>

          <!-- Strict Protection Rules Notice -->
          <div style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px; padding:16px 20px; margin-bottom:24px;">
            <h4 style="margin:0 0 10px 0; font-size:0.9rem; color:#1e293b; display:flex; align-items:center; gap:6px;">
              🛡️ System Data Protection &amp; Year-End Restart Rules:
            </h4>
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; font-size:0.82rem; color:#334155;">
              <div>✅ <strong>All-Dept ZIP Backup:</strong> Downloads Planning, Accounts (Turnover, Commercial, Payable, Outstanding), Purchase (PO, WO, IGR, BPR), Consumption, Stock, Scrap, Operations, Attendance &amp; EHS in one ZIP.</div>
              <div>✅ <strong>Completed Records &amp; Uploads Cleanup:</strong> Deletes completed projects, fulfilled/settled PO/WO/IGR/BPR/consumables, settled accounts &amp; disk uploads after backup.</div>
              <div>🛡️ <strong>Incomplete Projects &amp; Transactions:</strong> Never deleted. In-progress projects, pending/partial POs, and unpaid payables/receivables stay active.</div>
              <div>🛡️ <strong>Stock Balances &amp; Master Lists:</strong> Never deleted. Material balances, suppliers, customers, machines, and users carry forward.</div>
            </div>
          </div>
        </div>
      `;

      document.getElementById('btn-dl-live-db').onclick = async () => {
        try {
          showToast('Downloading live data.json...');
          const token = (typeof getToken === 'function' ? getToken() : null) || sessionStorage.getItem('auth_token') || localStorage.getItem('auth_token') || '';
          const r = await fetch('/api/archive/download-db', {
            headers: token ? { 'Authorization': `Bearer ${token}` } : {}
          });
          if (!r.ok) throw new Error('Failed to download data.json');
          const blob = await r.blob();
          const url = window.URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.style.display = 'none';
          a.href = url;
          a.download = 'data.json';
          document.body.appendChild(a);
          a.click();
          window.URL.revokeObjectURL(url);
          a.remove();
          showToast('Downloaded live data.json! Replace server/data.json & git push to save demo entries.', 'success');
        } catch (err) {
          showToast('Error downloading data.json: ' + err.message, 'error');
        }
      };

      document.getElementById('btn-dl-fy-zip').onclick = () => {
        showToast('Preparing complete FY ZIP archive... download will begin shortly.');
        const token = (typeof getToken === 'function' ? getToken() : null) || sessionStorage.getItem('auth_token') || localStorage.getItem('auth_token') || '';
        const downloadUrl = `/api/archive/download-fy-zip?fy=${encodeURIComponent(fy)}&branch=${encodeURIComponent(scopedBranch)}&token=${encodeURIComponent(token)}`;
        fetch(downloadUrl, {
          headers: token ? { 'Authorization': `Bearer ${token}` } : {}
        })
        .then(response => {
          if (!response.ok) throw new Error('Failed to generate ZIP');
          return response.blob();
        })
        .then(blob => {
          const url = window.URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.style.display = 'none';
          a.href = url;
          a.download = `CamDuct_Archive_FY_${fy}.zip`;
          document.body.appendChild(a);
          a.click();
          window.URL.revokeObjectURL(url);
          showToast('✅ Archive ZIP downloaded to your local computer!');
        })
        .catch(err => {
          console.error(err);
          showToast('Failed to download ZIP archive', 'error');
        });
      };

      document.getElementById('btn-clean-fy-files').onclick = async () => {
        const confirmMsg = `Are you sure you want to run Year-End Restart Cleanup for FY ${fy} (${capitalize(scopedBranch)} Branch)?\n\n` +
          `• Completed projects (${summary.projects.completed}), fulfilled & settled PO/WO/IGR/BPR, completed consumption/dispatches, and their server upload files will be deleted.\n` +
          `• All incomplete projects (${summary.projects.in_progress}), pending/partial POs, unpaid payables/receivables, stock balances, and master lists will stay 100% intact.\n\n` +
          `Did you already download the FY ZIP archive?`;

        if (!confirm(confirmMsg)) return;

        try {
          showToast('Cleaning completed records and server upload files...');
          const cRes = await apiFetch('/archive/clean-fy-data', {
            method: 'POST',
            body: JSON.stringify({ fy, branch: scopedBranch, confirm: true })
          });
          const cData = await cRes.json();
          if (cRes.ok) {
            alert(`✅ ${cData.message}\n\nServer disk storage has been optimized.`);
            loadFYStats(fy);
          } else {
            alert(`Error: ${cData.error || 'Failed to clean files'}`);
          }
        } catch(e) {
          showToast('Network error during cleanup', 'error');
        }
      };

    } catch(err) {
      fyContent.innerHTML = `<div style="padding:24px; color:#dc2626;">Error loading FY summary: ${escapeHtml(err.message)}</div>`;
    }
  }
}


// ─── Maintainance Panel ──────────────────────────────────────────────────────
function renderMaintainancePanel(container, role, user) {
  const scopedBranch = (currentBranch || (user && user.branch) || 'maalur').toLowerCase();
  window.location.href = `/maintenance.html?branch=${scopedBranch}`;
}

// ─── Security Panel ──────────────────────────────────────────────────────────
function renderSecurityPanel(container, role, user) {
  const scopedBranch = (currentBranch || (user && user.branch) || 'maalur').toLowerCase();
  container.innerHTML = `
    <div class="card" style="margin-bottom:24px; padding:24px;">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:16px; margin-bottom:16px;">
        <div>
          <h3 style="margin:0 0 4px 0; color:var(--text-primary);">🛡️ Security Department</h3>
          <p style="font-size:0.85rem; color:var(--text-muted); margin:0;">
            Branch: <strong>${capitalize(scopedBranch)}</strong> • Premise security, gate entry &amp; visitor tracking
          </p>
        </div>
      </div>

      <div class="overview-stats" style="margin-top:16px; display:grid; grid-template-columns:repeat(auto-fit, minmax(180px, 1fr)); gap:16px;">
        <div class="stat-card">
          <div class="stat-card-label">MODULE STATUS</div>
          <div class="stat-card-value" style="font-size:1.2rem; color:var(--success);">Active</div>
        </div>
        <div class="stat-card">
          <div class="stat-card-label">GATE LOGS TODAY</div>
          <div class="stat-card-value" style="font-size:1.4rem; color:var(--primary);">0</div>
        </div>
        <div class="stat-card">
          <div class="stat-card-label">VISITOR PASSES ACTIVE</div>
          <div class="stat-card-value" style="font-size:1.4rem; color:var(--success);">0</div>
        </div>
        <div class="stat-card">
          <div class="stat-card-label">ACTIVE BRANCH</div>
          <div class="stat-card-value" style="font-size:1.1rem;">${capitalize(scopedBranch)}</div>
        </div>
      </div>

      <div style="margin-top:24px; border-top:1px solid var(--border-light, #e2e8f0); padding-top:20px;">
        <div class="empty-state" style="padding:48px 16px; text-align:center;">
          <div class="empty-state-icon" style="font-size:2.4rem; margin-bottom:12px;">🛡️</div>
          <h4 style="margin:0 0 6px 0; color:var(--text-primary);">Security Department Workspace</h4>
          <p style="font-size:0.85rem; color:var(--text-muted); margin:0; max-width:540px; margin:0 auto;">
            Administrative and managerial authority active. Department-oriented operational features and workflows will be configured in the next phase.
          </p>
        </div>
      </div>
    </div>
  `;
}

// ─── EH&S Department Panel (Safety & Compliance Records & HSE Compliance) ───
let ehsActiveMainTab = 'safety_records'; // 'safety_records' | 'hse_compliance' | 'pending_actions'
let ehsActiveSubTab = 'induction'; // 'induction' | 'screening' | 'near_miss' | 'incident' | 'ppe' | 'first_aid'
let ehsSelectedHseChecklist = ''; // e.g. 'hse_grinding', etc.
let ehsPendingSearchQuery = '';
let ehsFilterMonth = MONTH_NAMES[new Date().getMonth()];
let ehsFilterYear = String(new Date().getFullYear());
let ehsSearchQuery = '';
let ehsNavHistory = [];

// Exact subtab definitions mapped to Documents/EH&S/
const EHS_SAFETY_SUBTABS = [
  { id: 'induction', label: '1-Induct Training Attendance Format', docNo: '1-Induct Training Attendance Format.docx', icon: '🎓' },
  { id: 'screening', label: '2-Screening of Worker Format', docNo: '2-Screening of Worker Format.docx', icon: '📝' },
  { id: 'near_miss', label: '3-F11 - Near Miss Reporting Form_V0', docNo: '3-F11 - Near Miss Reporting Form_V0.docx', icon: '⚠️' },
  { id: 'incident', label: '4-Occupational Incident reporting Form', docNo: '4-Occupational Incident reporting Form.docx', icon: '🚨' },
  { id: 'ppe', label: '5-F03 - PPE Request & Issue Form_V0', docNo: '5-F03 - PPE Request & Issue Form_V0.docx', icon: '🦺' },
  { id: 'first_aid', label: '6-First-Aid-Kit-Checklist', docNo: '6-First-Aid-Kit-Checklist.png', icon: '🩹' }
];

// Dropdown definitions for HSE Compliance
const EHS_HSE_CHECKLISTS = [
  { id: 'hse_grinding', label: '1. Grinding Machine Inspection (F06)', docNo: 'F06, Version 0', period: 'Monthly', periodicity: 'monthly' },
  { id: 'hse_drilling', label: '2. Drilling Machine Inspection (F07)', docNo: 'F07, Version 0', period: 'Monthly', periodicity: 'monthly' },
  { id: 'hse_cutting', label: '3. Cutting Machine Inspection (F08)', docNo: 'F08, Version 0', period: 'Monthly', periodicity: 'monthly' },
  { id: 'hse_gss', label: '4. Gas Suppression System Pre-start (F13)', docNo: 'F13, Version 0', period: 'Daily (Weekly Sheet)', periodicity: 'daily_weekly' },
  { id: 'hse_toolbox', label: '5. Toolbox Talk Form (F27)', docNo: 'F27, Version 0', period: 'Weekly', periodicity: 'weekly' },
  { id: 'hse_fire_extinguisher', label: '6. Fire Extinguisher Inspection Checklist', docNo: 'Standard Plant Checklist', period: 'Monthly', periodicity: 'monthly' },
  { id: 'hse_harness', label: '7. Full Body Harness Inspection Checklist', docNo: 'FBH Standard', period: 'Monthly', periodicity: 'monthly' },
  { id: 'hse_gas_cutting', label: '8. Gas Cutting Equipment Set Checklist', docNo: 'Standard Plant Checklist', period: 'Weekly', periodicity: 'weekly' },
  { id: 'hse_ladder', label: '9. Ladder Inspection Checklist', docNo: 'Standard Plant Checklist', period: 'Monthly', periodicity: 'monthly' },
  { id: 'hse_db', label: '10. Distribution Box (DB) Inspection Checklist', docNo: 'PW-HS-FLT-02', period: 'Weekly', periodicity: 'weekly' },
  { id: 'hse_chemical', label: '11. Chemical Storage Inspection Checklist', docNo: 'Chemical Storage Standard', period: 'Monthly', periodicity: 'monthly' }
];

// Statutory constants matching exact official documents
const EHS_INDUCTION_TOPICS = [
  '1 EHS rules at project site',
  '2 Housekeeping',
  '3 Reporting of Hazards',
  '4 Electrical safety',
  '5 Safety while work at height',
  '6 Ladder & scaffold safety',
  '7 Importance of PPE & its use',
  '8 First Aid & Fire prevention',
  '9 Welding & Gas cutting',
  '10. CV-19 Precautions'
];

const EHS_PPE_ITEMS_LIST = [
  'Safety Helmet', 'Safety Glasses', 'Ear Plugs', 'Reflective Jacket',
  'Allen Key Set', 'Cut Resistance Glove', 'Wire Stripper', 'Dust Mask',
  'Safety Shoes', 'Electrical Insulated Gloves', 'Electrical Insulated Tools', 'LOTO Kit',
  'Safety Kit Bag', 'Tool Pouch', 'Multi Meter 600 V CAT IV', 'First Aid Kit',
  'Head Lamp', 'Voltage Proximity Sensor (50-1000V)', 'Riding jacket', 'Crash Helmet',
  'Ground Fault Circuit Interrupter (GFCI)-10mA'
];

const EHS_BOCW_FIRST_AID_ITEMS = [
  { sno: 1, item: 'A sufficient number of eye wash bottles filled with distilled water or suitable liquid clearly indicated by a distinctive sign which shall be visible at all times.', qty: '01' },
  { sno: 2, item: '4% xylocaine eye drops, and boric acid eye drops and soda by carbonate eye drops.', qty: '01' },
  { sno: 3, item: 'Small sterilized dressings.', qty: '24' },
  { sno: 4, item: 'Medium size sterilized dressings.', qty: '12' },
  { sno: 5, item: 'Large size sterilized dressings', qty: '12' },
  { sno: 6, item: 'Large size sterilized burn dressings', qty: '12' },
  { sno: 7, item: 'Sterilized cotton wool. (15 cm.)', qty: '12' },
  { sno: 8, item: '(Two hundred ml.) bottle of cetrimide solution (1%) or suitable antiseptic solution', qty: '01' },
  { sno: 9, item: '(Two hundred ml.) bottle of mercurochrome (2%) solution in water.', qty: '01' },
  { sno: 10, item: '(One hundred twenty ml.) bottle of salvolatile having the doses and mode of administration indicated on the label.', qty: '01' },
  { sno: 11, item: 'Pair of scissors.', qty: '01' },
  { sno: 12, item: 'Roll of adhesive plaster (six cm. x one mtr)', qty: '01' },
  { sno: 13, item: 'Rolls of adhesive plaster (two cms. x one mtr)', qty: '02' },
  { sno: 14, item: 'Sterilized eye pads in separate sealed packets.', qty: '12' },
  { sno: 15, item: 'Bottle containing hundred tablets (each of three hundred twenty five mg) of aspirin or any other analgesic', qty: '01' },
  { sno: 16, item: 'Roller bandages ten cms. Wide', qty: '12' },
  { sno: 17, item: 'Roller bandages five cms. Wide', qty: '12' },
  { sno: 18, item: 'Tourniquet', qty: '01' },
  { sno: 19, item: 'Splints', qty: '01' },
  { sno: 20, item: 'Safety pins', qty: '03 pkt' },
  { sno: 21, item: 'Kidney tray', qty: '01' },
  { sno: 22, item: 'Snake bite lancet', qty: '01' },
  { sno: 23, item: '(Thirty ml.) bottle containing potassium permanganate crystals.', qty: '01' },
  { sno: 24, item: 'First-aid leaflet issued by the Directorate General.', qty: '01' },
  { sno: 25, item: 'Triangular bandages', qty: '06' },
  { sno: 26, item: 'pairs of suitable, sterilized, latex hand gloves.', qty: '02' }
];

const EHS_INCIDENT_SEVERITIES = [
  'Near Miss', 'First Aid', 'Medical Treatment', 'Lost Time',
  'Serious', 'Potential Serious', 'Fatality', 'Public incident'
];

const EHS_INCIDENT_TASKS = [
  'Handling Materials', 'Installation of field device, equipment', 'Maintenance / Service',
  'Office or Sales task', 'Operating vehicle, Driving, Riding', 'Passenger in vehicle',
  'Testing of field device, equipment', 'Repair', 'Not performing task', 'Other'
];

const EHS_INCIDENT_INJURIES = [
  'Asphyxiation', 'Amputation (total or partial)', 'Burn/Frostbite', 'Burn (Chemical)',
  'Concussion/Unconscious', 'Contusion, Bruise - Intact Skin', 'Crushing Injury',
  'Pain, Numbness, Tingling Sensation', 'Cumulative Trauma Disorder',
  'Cut, Laceration, Puncture, Abrasion', 'Electric Shock', 'Eye Injury/Irritation',
  'Fracture/Dislocation', 'Hearing Loss', 'Multiple Injuries', 'None/Near Miss',
  'Sprain/Strain', 'Other'
];

const EHS_INCIDENT_BODY_PARTS = [
  'Head, Face, Neck, Ear, Mouth, Eye', 'Trunk', 'Back (Upper, Lower)',
  'Arm, Elbow, Shoulder', 'Hand, Wrist Fingers', 'Leg, Hip, Knee', 'Ankle, Foot',
  'Toes', 'Internal Organs', 'Nervous System', 'Hearing', 'Respiratory System',
  'Skin', 'Circulatory System', 'Multiple Body Parts', 'Other'
];

const EHS_INCIDENT_SOURCES = [
  'Struck Against (Not Including Falls)', 'Struck By', 'Fell From (A Higher Elevation)',
  'Slipped, Tripped, Fell (Same Level)', 'Foreign Matter Entered Eye',
  'Contacted Electrical Energy', 'Animal or Insect Bite',
  'Contact With/Exposure To noise, heat', 'Inhalation', 'Ingestion', 'Skin',
  'Motor Vehicle Accident 2 wheeler', 'Vehicle, Other than Automobile/Truck',
  'Caught In, Under, Or Between', 'Repetitive Motion/Stress/Vibration',
  'Vehicle, 3rd Party', 'Defective Tool/Equipment/Structure', 'Inadequate Lighting',
  'Sharp Objects', 'Other'
];

const EHS_INCIDENT_DIRECT_CAUSES = [
  'Unsafe Driving Condition', 'Personal/Medical Condition', 'Improper Design Of Equipment',
  'Poor Housekeeping/Congestion', 'Unguarded/Inadequate Guarding', 'Awkward Position',
  'Repetitive Motion/Vibration', 'Failure To De-Energize/Secure', 'Defeating Safety Devices',
  'Operating Without Authorization', 'Using Improper/Unsafe Equipment',
  'Failure To Follow Established Rules', 'Failure To Communicate Hazard',
  'Horseplay/Distraction', 'Other'
];

const EHS_INCIDENT_ROOT_CAUSES = [
  'Hazard Not Recognized/Perceived', 'Hazard Known & Perceived To Be Low Risk',
  'Control Measures - Not Prescribed', 'Control Measures - Do Not Adequately Address The Hazard',
  'Control Measures - Not Fully Or Inadequately Implemented',
  'Training - Not Performed', 'Training - Not Understood', 'Training - Not Consistent with the hazard',
  'Communication - Hazard Not Communicated', 'Communication - Hazard Not Understood',
  'Rules & Procedure - Not Established', 'Rules & Procedure - Not Enforced',
  'Rules & Procedure - Inspections not performed', 'Rules & Procedure - Shortcuts seen as necessary',
  'Other'
];

function ehsFormatDisplayDate(val) {
  if (!val) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(String(val))) {
    return formatDate(val);
  }
  return String(val);
}

async function renderEhsPanel(container, role, user) {
  const scopedBranch = (currentBranch || (user && user.branch) || 'maalur').toLowerCase();
  // STRICT ROLE PERMISSION: Only EH&S department user can add, upload, delete, or re-perform entries.
  // Admin can additionally authorize corrective action (CAPA clearance) on Action Required HSE checklists.
  // Regular Manager remains strict View & Download Access Only.
  const isEhsDept = Boolean(user && (user.role || '').toLowerCase() === 'ehs' && role !== 'admin' && role !== 'manager');
  const isAdminUser = Boolean(role === 'admin' || (user && ((user.role || '').toLowerCase() === 'admin' || user.hasAdminPower)));
  const isManagerUser = Boolean(role === 'manager' || (user && (user.role || '').toLowerCase() === 'manager'));
  const isAdminOrManager = Boolean((isAdminUser || isManagerUser) && !isEhsDept);
  if (!isAdminOrManager && ehsActiveMainTab === 'pending_actions') {
    ehsActiveMainTab = 'safety_records';
  }
  let hsePeriodicityStatusMap = {};

  // Initialize internal nav history cleanly on first open
  if (ehsNavHistory.length === 0) {
    ehsNavHistory = [{
      mainTab: ehsActiveMainTab,
      subTab: ehsActiveSubTab,
      checklist: ehsSelectedHseChecklist
    }];
  }

  const pushEhsNavState = () => {
    const top = ehsNavHistory[ehsNavHistory.length - 1];
    if (
      !top ||
      top.mainTab !== ehsActiveMainTab ||
      top.subTab !== ehsActiveSubTab ||
      top.checklist !== ehsSelectedHseChecklist
    ) {
      ehsNavHistory.push({
        mainTab: ehsActiveMainTab,
        subTab: ehsActiveSubTab,
        checklist: ehsSelectedHseChecklist
      });
    }
  };

  window._resetPanelNavHistory = () => {
    ehsNavHistory = [];
  };

  window._handlePanelBackBtn = () => {
    if (activePanelDept !== 'ehs') return false;
    if (ehsNavHistory.length > 1) {
      ehsNavHistory.pop();
      const prev = ehsNavHistory[ehsNavHistory.length - 1];
      ehsActiveMainTab = prev.mainTab || 'safety_records';
      ehsActiveSubTab = prev.subTab || 'induction';
      ehsSelectedHseChecklist = prev.checklist || '';
      switchMainEhsTab(ehsActiveMainTab, false);
      return true;
    }
    return false;
  };

  window._refreshEhsData = () => {
    loadEhsMetrics();
    if (ehsActiveMainTab === 'safety_records') {
      loadSafetyRecordsTable();
    } else if (ehsActiveMainTab === 'pending_actions' && isAdminOrManager) {
      loadHsePendingTable();
    } else {
      loadHseChecklistTable();
    }
  };

  container.innerHTML = `
    <div class="card" style="margin-bottom:24px; padding:24px; background:#ffffff; border-radius:12px; border:1px solid #e2e8f0; box-shadow:0 1px 3px rgba(0,0,0,0.05);">
      <!-- Header -->
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:16px; margin-bottom:20px; padding-bottom:16px; border-bottom:1px solid #e2e8f0;">
        <div style="display:flex; align-items:center; gap:10px;">
          <div style="width:36px; height:36px; border-radius:8px; background:#ecfdf5; display:flex; align-items:center; justify-content:center; font-size:1.3rem;">🦺</div>
          <div>
            <h3 style="margin:0; color:#0f172a; font-size:1.25rem; font-weight:700;">Environment, Health &amp; Safety (EH&amp;S)</h3>
            <p style="font-size:0.83rem; color:#64748b; margin:2px 0 0 0;">
              Branch: <strong>${capitalize(scopedBranch)}</strong> • Safety &amp; Compliance Records &amp; HSE Statutory Audits
            </p>
          </div>
        </div>
        <div>
          ${!isEhsDept ? `<span style="font-size:0.76rem; background:#f8fafc; color:#475569; padding:5px 12px; border-radius:20px; font-weight:600; border:1px solid #cbd5e1;">👁️ View &amp; Download Access Only</span>` : ''}
        </div>
      </div>

      <!-- KPI Summary Cards -->
      <div id="ehs-kpi-bar" style="display:grid; grid-template-columns:repeat(auto-fit, minmax(200px, 1fr)); gap:14px; margin-bottom:22px;">
        <div class="stat-card" style="border-left:4px solid #10b981; padding:14px 16px; background:#f8fafc; border-radius:8px; border:1px solid #e2e8f0;">
          <div style="font-size:0.75rem; font-weight:700; color:#475569; text-transform:uppercase; letter-spacing:0.04em;">SAFE WORK DAYS (ZERO LTI)</div>
          <div id="ehs-kpi-safe-days" style="font-size:1.6rem; font-weight:800; color:#059669; margin:4px 0;">210</div>
          <div style="font-size:0.75rem; color:#64748b;">Consecutive Safe Operating Days</div>
        </div>
        <div class="stat-card" style="border-left:4px solid #3b82f6; padding:14px 16px; background:#f8fafc; border-radius:8px; border:1px solid #e2e8f0;">
          <div style="font-size:0.75rem; font-weight:700; color:#475569; text-transform:uppercase; letter-spacing:0.04em;">SAFETY &amp; COMPLIANCE LOGS</div>
          <div id="ehs-kpi-total-records" style="font-size:1.6rem; font-weight:800; color:#2563eb; margin:4px 0;">—</div>
          <div style="font-size:0.75rem; color:#64748b;">Statutory Form Entries</div>
        </div>
        <div class="stat-card" style="border-left:4px solid #f59e0b; padding:14px 16px; background:#f8fafc; border-radius:8px; border:1px solid #e2e8f0;">
          <div style="font-size:0.75rem; font-weight:700; color:#475569; text-transform:uppercase; letter-spacing:0.04em;">HSE AUDITS LOGGED</div>
          <div id="ehs-kpi-checklists" style="font-size:1.6rem; font-weight:800; color:#d97706; margin:4px 0;">—</div>
          <div style="font-size:0.75rem; color:#64748b;">Machine &amp; Plant Checklists</div>
        </div>
        <div class="stat-card" style="border-left:4px solid #8b5cf6; padding:14px 16px; background:#f8fafc; border-radius:8px; border:1px solid #e2e8f0;">
          <div style="font-size:0.75rem; font-weight:700; color:#475569; text-transform:uppercase; letter-spacing:0.04em;">INDUCED WORKMEN</div>
          <div id="ehs-kpi-inductions" style="font-size:1.6rem; font-weight:800; color:#7c3aed; margin:4px 0;">—</div>
          <div style="font-size:0.75rem; color:#64748b;">Safety Training Register</div>
        </div>
      </div>

      <!-- Main Department Navigation Tabs -->
      <div style="display:flex; gap:10px; border-bottom:2px solid #e2e8f0; margin-bottom:20px; flex-wrap:wrap;">
        <button id="ehs-main-tab-safety" class="ehs-main-nav-btn ${ehsActiveMainTab === 'safety_records' ? 'active' : ''}" style="padding:10px 18px; border:none; background:transparent; font-size:0.95rem; font-weight:700; cursor:pointer; display:flex; align-items:center; gap:8px; border-bottom:3px solid ${ehsActiveMainTab === 'safety_records' ? '#4f46e5' : 'transparent'}; color:${ehsActiveMainTab === 'safety_records' ? '#4f46e5' : '#64748b'}; transition:all 0.15s ease;">
          <span>🛡️</span> Safety &amp; Compliance Records
        </button>
        <button id="ehs-main-tab-hse" class="ehs-main-nav-btn ${ehsActiveMainTab === 'hse_compliance' ? 'active' : ''}" style="padding:10px 18px; border:none; background:transparent; font-size:0.95rem; font-weight:700; cursor:pointer; display:flex; align-items:center; gap:8px; border-bottom:3px solid ${ehsActiveMainTab === 'hse_compliance' ? '#4f46e5' : 'transparent'}; color:${ehsActiveMainTab === 'hse_compliance' ? '#4f46e5' : '#64748b'}; transition:all 0.15s ease;">
          <span>📋</span> HSE Compliance
        </button>
        ${isAdminOrManager ? `
          <button id="ehs-main-tab-pending" class="ehs-main-nav-btn ${ehsActiveMainTab === 'pending_actions' ? 'active' : ''}" style="padding:10px 18px; border:none; background:transparent; font-size:0.95rem; font-weight:700; cursor:pointer; display:flex; align-items:center; gap:8px; border-bottom:3px solid ${ehsActiveMainTab === 'pending_actions' ? '#d97706' : 'transparent'}; color:${ehsActiveMainTab === 'pending_actions' ? '#b45309' : '#64748b'}; transition:all 0.15s ease;">
            <span>⏳</span> Pending
            <span id="ehs-pending-count-badge" style="font-size:0.72rem; font-weight:800; padding:1px 7px; border-radius:999px; background:#fef3c7; color:#92400e; border:1px solid #f59e0b;">0</span>
          </button>
        ` : ''}
      </div>

      <!-- Main Tab Body Container -->
      <div id="ehs-main-tab-content"></div>
    </div>

    <!-- Hidden File Input for Document Upload -->
    <input type="file" id="ehs-hidden-file-input" style="display:none;" accept=".docx,.pdf,.xlsx,.xls,.png,.jpg,.jpeg" />

    <!-- Modal Root for Forms & Viewers -->
    <div id="ehs-modal-root"></div>
  `;

  document.getElementById('ehs-main-tab-safety')?.addEventListener('click', () => switchMainEhsTab('safety_records', true));
  document.getElementById('ehs-main-tab-hse')?.addEventListener('click', () => switchMainEhsTab('hse_compliance', true));
  document.getElementById('ehs-main-tab-pending')?.addEventListener('click', () => switchMainEhsTab('pending_actions', true));

  function switchMainEhsTab(tabKey, recordHistory = true) {
    if (tabKey === 'pending_actions' && !isAdminOrManager) tabKey = 'safety_records';
    ehsActiveMainTab = tabKey;
    if (recordHistory) pushEhsNavState();

    const btnSafety = document.getElementById('ehs-main-tab-safety');
    const btnHse = document.getElementById('ehs-main-tab-hse');
    const btnPending = document.getElementById('ehs-main-tab-pending');
    if (btnSafety) {
      btnSafety.style.borderBottom = tabKey === 'safety_records' ? '3px solid #4f46e5' : '3px solid transparent';
      btnSafety.style.color = tabKey === 'safety_records' ? '#4f46e5' : '#64748b';
    }
    if (btnHse) {
      btnHse.style.borderBottom = tabKey === 'hse_compliance' ? '3px solid #4f46e5' : '3px solid transparent';
      btnHse.style.color = tabKey === 'hse_compliance' ? '#4f46e5' : '#64748b';
    }
    if (btnPending) {
      btnPending.style.borderBottom = tabKey === 'pending_actions' ? '3px solid #d97706' : '3px solid transparent';
      btnPending.style.color = tabKey === 'pending_actions' ? '#b45309' : '#64748b';
    }

    const contentDiv = document.getElementById('ehs-main-tab-content');
    if (!contentDiv) return;

    if (tabKey === 'safety_records') {
      renderSafetyRecordsView(contentDiv);
    } else if (tabKey === 'pending_actions') {
      renderHsePendingView(contentDiv);
    } else {
      renderHseComplianceView(contentDiv);
    }
  }

  // Load KPI metrics filtered dynamically by header real-time Month & Year
  async function loadEhsMetrics() {
    try {
      const res = await apiFetch(`/ehs/metrics?branch=${scopedBranch}&month=${encodeURIComponent(ehsFilterMonth)}&year=${encodeURIComponent(ehsFilterYear)}`);
      if (res && res.ok) {
        const m = await res.json();
        const sd = document.getElementById('ehs-kpi-safe-days');
        const tr = document.getElementById('ehs-kpi-total-records');
        const ck = document.getElementById('ehs-kpi-checklists');
        const ind = document.getElementById('ehs-kpi-inductions');
        const pendBadge = document.getElementById('ehs-pending-count-badge');
        if (sd) sd.textContent = m.safe_days ?? 210;
        if (tr) tr.textContent = m.total_records ?? 0;
        if (ck) ck.textContent = m.total_checklists ?? 0;
        if (ind) ind.textContent = m.inductions ?? 0;
        if (pendBadge) {
          const pCount = Number(m.pending_actions_count ?? 0);
          pendBadge.textContent = String(pCount);
          pendBadge.style.background = pCount > 0 ? '#fef3c7' : '#f1f5f9';
          pendBadge.style.color = pCount > 0 ? '#92400e' : '#64748b';
          pendBadge.style.borderColor = pCount > 0 ? '#f59e0b' : '#cbd5e1';
        }
      }
    } catch (e) {
      console.warn('Failed loading EHS metrics:', e);
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // VIEW 1: SAFETY & COMPLIANCE RECORDS (6 SUB-TABS)
  // ═══════════════════════════════════════════════════════════════════════════
  function renderSafetyRecordsView(parentDiv) {
    parentDiv.innerHTML = `
      <!-- 6 Sub-Tabs Bar -->
      <div style="display:flex; flex-wrap:wrap; gap:8px; margin-bottom:20px; padding:10px; background:#f8fafc; border-radius:10px; border:1px solid #e2e8f0;">
        ${EHS_SAFETY_SUBTABS.map(st => `
          <button class="ehs-safety-subtab-btn ${ehsActiveSubTab === st.id ? 'active' : ''}" data-subtab="${st.id}"
            style="padding:8px 14px; border-radius:7px; border:1px solid ${ehsActiveSubTab === st.id ? '#4f46e5' : '#cbd5e1'}; background:${ehsActiveSubTab === st.id ? '#4f46e5' : '#ffffff'}; color:${ehsActiveSubTab === st.id ? '#ffffff' : '#334155'}; font-size:0.82rem; font-weight:600; cursor:pointer; display:flex; align-items:center; gap:6px; transition:all 0.15s ease;">
            <span>${st.icon}</span> ${st.label}
          </button>
        `).join('')}
      </div>

      <!-- Toolbar: Big Unique View Button + Half-Sized Add/Upload Below (EHS Dept Only) + Parallel Right Download Excel -->
      <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:16px; margin-bottom:18px;">
        <!-- Left Action Block -->
        <div style="width:400px; max-width:100%; display:flex; flex-direction:column; gap:8px;">
          <button id="btn-view-format" type="button"
            style="width:100%; padding:13px 20px; border-radius:9px; border:1.5px solid #3730a3; background:linear-gradient(135deg, #4f46e5 0%, #3730a3 100%); color:#ffffff; font-size:0.96rem; font-weight:700; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:9px; box-shadow:0 4px 12px rgba(79,70,229,0.22); transition:transform 0.12s ease, box-shadow 0.12s ease;">
            <span style="font-size:1.15rem;">👁️</span>
            <span>View Format</span>
          </button>

          ${isEhsDept ? `
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:0; width:100%; border-radius:8px; overflow:hidden; border:1px solid #cbd5e1; box-shadow:0 1px 2px rgba(0,0,0,0.05);">
              <button id="btn-add-record" type="button"
                style="width:100%; padding:9px 10px; border:none; border-right:1px solid rgba(255,255,255,0.25); background:#059669; color:#ffffff; font-size:0.82rem; font-weight:600; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:6px;">
                <span>➕</span> Add Entry
              </button>
              <button id="btn-upload-record" type="button"
                style="width:100%; padding:9px 10px; border:none; background:#eff6ff; color:#1d4ed8; font-size:0.82rem; font-weight:600; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:6px;">
                <span>📤</span> Upload Filled Form
              </button>
            </div>
          ` : ''}
        </div>

        <!-- Right End Action Block (Opposite to View Format) -->
        <div style="display:flex; flex-direction:column; align-items:flex-end; gap:10px;">
          <button id="btn-export-excel" type="button"
            style="padding:13px 22px; border-radius:9px; border:1.5px solid #059669; background:#ecfdf5; color:#047857; font-size:0.92rem; font-weight:700; cursor:pointer; display:inline-flex; align-items:center; gap:8px; box-shadow:0 2px 6px rgba(5,150,105,0.12);">
            <span>📊</span> Download Excel (.xlsx)
          </button>
          <input type="text" id="ehs-records-search" class="form-input" placeholder="Search entries..." value="${escapeHtml(ehsSearchQuery)}"
            style="width:230px; font-size:0.82rem; padding:6px 10px; border-radius:6px; border:1px solid #cbd5e1;" />
        </div>
      </div>

      <!-- Current Subtab Banner -->
      <div id="ehs-subtab-banner" style="background:#f1f5f9; padding:9px 14px; border-radius:7px; margin-bottom:14px; font-size:0.82rem; color:#475569; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
        <div>
          Current Format: <strong id="ehs-banner-title"></strong> • <span id="ehs-banner-doc" style="color:#64748b;"></span>
        </div>
        <div id="ehs-records-count" style="font-weight:700; color:#334155;">0 Records</div>
      </div>

      <!-- Table Container -->
      <div id="ehs-records-table-container">
        <div style="text-align:center; padding:32px; color:#64748b;">Loading records...</div>
      </div>
    `;

    // Subtab switcher
    parentDiv.querySelectorAll('.ehs-safety-subtab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        if (ehsActiveSubTab !== btn.dataset.subtab) {
          ehsActiveSubTab = btn.dataset.subtab;
          pushEhsNavState();
        }
        parentDiv.querySelectorAll('.ehs-safety-subtab-btn').forEach(b => {
          const isActive = b.dataset.subtab === ehsActiveSubTab;
          b.style.background = isActive ? '#4f46e5' : '#ffffff';
          b.style.color = isActive ? '#ffffff' : '#334155';
          b.style.borderColor = isActive ? '#4f46e5' : '#cbd5e1';
        });
        updateSafetyBanner();
        loadSafetyRecordsTable();
      });
    });

    function updateSafetyBanner() {
      const cur = EHS_SAFETY_SUBTABS.find(s => s.id === ehsActiveSubTab) || EHS_SAFETY_SUBTABS[0];
      const titleEl = document.getElementById('ehs-banner-title');
      const docEl = document.getElementById('ehs-banner-doc');
      if (titleEl) titleEl.textContent = cur.label;
      if (docEl) docEl.textContent = cur.docNo;
    }
    updateSafetyBanner();

    // View Official Format Modal Trigger
    document.getElementById('btn-view-format')?.addEventListener('click', () => {
      openViewOfficialFormatModal(ehsActiveSubTab);
    });

    // Add Entry Trigger (EHS Dept Only)
    document.getElementById('btn-add-record')?.addEventListener('click', () => {
      if (!isEhsDept) return;
      openAddSafetyModal(ehsActiveSubTab);
    });

    // Upload Filled Form Trigger (EHS Dept Only)
    document.getElementById('btn-upload-record')?.addEventListener('click', () => {
      if (!isEhsDept) return;
      const fileInput = document.getElementById('ehs-hidden-file-input');
      if (fileInput) {
        fileInput.value = '';
        fileInput.onchange = (e) => {
          if (e.target.files && e.target.files[0]) {
            handleSafetyDocumentUpload(e.target.files[0], ehsActiveSubTab);
          }
        };
        fileInput.click();
      }
    });

    // Download Excel Trigger (Exports ALL data for this subtab)
    document.getElementById('btn-export-excel')?.addEventListener('click', () => {
      exportSafetyRecordsToExcel(ehsActiveSubTab);
    });

    // Search filter
    document.getElementById('ehs-records-search')?.addEventListener('input', (e) => {
      ehsSearchQuery = e.target.value;
      loadSafetyRecordsTable();
    });

    loadSafetyRecordsTable();
  }

  // Load and render records table for active safety subtab
  async function loadSafetyRecordsTable() {
    const tableDiv = document.getElementById('ehs-records-table-container');
    if (!tableDiv) return;

    try {
      const url = `/ehs/records?branch=${scopedBranch}&subtab=${ehsActiveSubTab}&month=${encodeURIComponent(ehsFilterMonth)}&year=${encodeURIComponent(ehsFilterYear)}&search=${encodeURIComponent(ehsSearchQuery)}`;
      const res = await apiFetch(url);
      const records = res && res.ok ? await res.json() : [];

      const countEl = document.getElementById('ehs-records-count');
      if (countEl) countEl.textContent = `${records.length} ${records.length === 1 ? 'Record' : 'Records'}`;

      if (records.length === 0) {
        // Clean Empty State WITHOUT duplicate Add/Upload buttons
        const subMeta = EHS_SAFETY_SUBTABS.find(s => s.id === ehsActiveSubTab);
        tableDiv.innerHTML = `
          <div class="empty-state" style="padding:48px 16px; text-align:center; background:#fafafa; border-radius:8px; border:1px dashed #cbd5e1;">
            <div style="font-size:2.4rem; margin-bottom:8px;">📁</div>
            <h4 style="margin:0 0 6px 0; color:#1e293b; font-size:1rem;">No Records Logged Yet</h4>
            <p style="font-size:0.83rem; color:#64748b; margin:0;">
              No entries found for <strong>${escapeHtml(subMeta ? subMeta.label : ehsActiveSubTab)}</strong>
              (${ehsFilterMonth === 'all' ? 'All Months' : escapeHtml(ehsFilterMonth)} ${ehsFilterYear === 'all' ? '' : escapeHtml(ehsFilterYear)}).
            </p>
          </div>
        `;
        return;
      }

      let tableHtml = `
        <div class="table-responsive" style="overflow-x:auto; border:1px solid #cbd5e1; border-radius:8px;">
          <table class="table" style="width:100%; border-collapse:collapse; font-size:0.83rem;">
            <thead>
              <tr style="background:#f8fafc; border-bottom:1.5px solid #cbd5e1; color:#334155; text-align:left;">
                <th style="padding:10px 12px; font-weight:700; width:50px;">S.NO</th>
                <th style="padding:10px 12px; font-weight:700;">DATE</th>
                <th style="padding:10px 12px; font-weight:700;">REF / ID NO</th>
                <th style="padding:10px 12px; font-weight:700;">RECORD DETAILS</th>
                <th style="padding:10px 12px; font-weight:700;">ENTRY MODE</th>
                <th style="padding:10px 12px; font-weight:700;">LOGGED BY</th>
                <th style="padding:10px 12px; font-weight:700; text-align:center;">ACTIONS</th>
              </tr>
            </thead>
            <tbody>
      `;

      records.forEach((rec, idx) => {
        let details = '';
        if (ehsActiveSubTab === 'induction') {
          const attCount = Array.isArray(rec.attendees) ? rec.attendees.filter(a => a && a.name).length : 0;
          details = `Project: <strong>${escapeHtml(rec.project_name || '—')}</strong> • Inducted: <strong>${escapeHtml(rec.total_inducted || attCount || '—')}</strong> • Conducted by: ${escapeHtml(rec.conducted_by_name || rec.conducted_by || '—')}`;
        } else if (ehsActiveSubTab === 'screening') {
          details = `Worker: <strong>${escapeHtml(rec.worker_name || '—')}</strong> (ID: ${escapeHtml(rec.worker_id || '—')}) • Suitable As: ${escapeHtml(rec.suitability || '—')}`;
        } else if (ehsActiveSubTab === 'near_miss') {
          details = `Location: <strong>${escapeHtml(rec.location || rec.near_miss_location || '—')}</strong> • Employee: ${escapeHtml(rec.employee_name || '—')} • ${escapeHtml((rec.incident_description || '').slice(0, 55))}`;
        } else if (ehsActiveSubTab === 'incident') {
          const sevText = Array.isArray(rec.severity_list) && rec.severity_list.length ? rec.severity_list.join(', ') : (rec.severity || '—');
          details = `Injured: <strong>${escapeHtml(rec.injured_person_name || '—')}</strong> • Loc: ${escapeHtml(rec.location || '—')} • Sev: <span style="font-weight:700; color:#dc2626;">${escapeHtml(sevText)}</span>`;
        } else if (ehsActiveSubTab === 'ppe') {
          const ppeList = Array.isArray(rec.ppe_items) ? rec.ppe_items : [];
          details = `Employee: <strong>${escapeHtml(rec.employee_name || rec.certifies_name || '—')}</strong> • Items (${ppeList.length}): ${escapeHtml(ppeList.slice(0, 3).join(', '))}${ppeList.length > 3 ? '...' : ''}`;
        } else if (ehsActiveSubTab === 'first_aid') {
          details = `Location: <strong>${escapeHtml(rec.box_location || '—')}</strong> • Inspector: ${escapeHtml(rec.inspector_name || '—')} • Status: <strong>${escapeHtml(rec.compliance_status || '—')}</strong>`;
        }

        const modeBadge = rec.entry_mode === 'upload'
          ? `<span style="font-size:0.75rem; background:#eff6ff; color:#1d4ed8; border:1px solid #bfdbfe; padding:2px 7px; border-radius:4px; font-weight:600;">📤 Uploaded</span>`
          : `<span style="font-size:0.75rem; background:#ecfdf5; color:#047857; border:1px solid #a7f3d0; padding:2px 7px; border-radius:4px; font-weight:600;">✍️ Software</span>`;

        tableHtml += `
          <tr style="border-bottom:1px solid #e2e8f0;">
            <td style="padding:10px 12px; color:#64748b;">${idx + 1}</td>
            <td style="padding:10px 12px; font-weight:600; color:#1e293b;">${escapeHtml(ehsFormatDisplayDate(rec.record_date) || '—')}</td>
            <td style="padding:10px 12px; font-family:monospace; font-size:0.78rem; color:#4f46e5; font-weight:700;">${escapeHtml(rec.record_no || '—')}</td>
            <td style="padding:10px 12px; color:#334155;">${details}</td>
            <td style="padding:10px 12px;">${modeBadge}</td>
            <td style="padding:10px 12px; color:#64748b;">${escapeHtml(rec.created_by || '—')}</td>
            <td style="padding:10px 12px; text-align:center; white-space:nowrap;">
              <button class="btn btn-outline btn-sm btn-view-safety-rec" data-rec-id="${rec.id}" style="padding:4px 10px; font-size:0.76rem; border-color:#cbd5e1; color:#0f172a; margin-right:4px;">
                👁️ View
              </button>
              ${isEhsDept ? `
                <button class="btn btn-outline btn-sm btn-del-safety-rec" data-rec-id="${rec.id}" style="padding:4px 8px; font-size:0.76rem; border-color:#fca5a5; color:#dc2626;" title="Delete Entry">
                  🗑️ Delete
                </button>
              ` : ''}
            </td>
          </tr>
        `;
      });

      tableHtml += `</tbody></table></div>`;
      tableDiv.innerHTML = tableHtml;

      tableDiv.querySelectorAll('.btn-view-safety-rec').forEach(btn => {
        btn.addEventListener('click', () => {
          const rId = Number(btn.dataset.recId);
          const r = records.find(item => item.id === rId);
          if (r) openViewSafetyModal(r);
        });
      });

      tableDiv.querySelectorAll('.btn-del-safety-rec').forEach(btn => {
        btn.addEventListener('click', async () => {
          const rId = Number(btn.dataset.recId);
          if (confirm('Are you sure you want to permanently delete this compliance record?')) {
            try {
              const dRes = await apiFetch(`/ehs/records/${rId}`, { method: 'DELETE' });
              if (dRes && dRes.ok) {
                showToast('Record deleted successfully', 'success');
                loadSafetyRecordsTable();
                loadEhsMetrics();
              } else {
                const err = await dRes.json().catch(() => ({}));
                showToast(err.error || 'Failed to delete record', 'error');
              }
            } catch (err) {
              showToast(err.message, 'error');
            }
          }
        });
      });
    } catch (e) {
      tableDiv.innerHTML = `<div style="text-align:center; padding:24px; color:#dc2626;">Failed to load records: ${escapeHtml(e.message)}</div>`;
    }
  }

  // Handle Document Upload with strict parsing validation
  async function handleSafetyDocumentUpload(file, subtab) {
    if (!file || !isEhsDept) return;

    showToast(`Reading and verifying "${file.name}"...`, 'info', 3500);

    const formData = new FormData();
    formData.append('document_file', file);
    formData.append('subtab', subtab);
    formData.append('branch', scopedBranch);

    try {
      const res = await apiFetch('/ehs/upload-record', {
        method: 'POST',
        body: formData
      });

      if (!res || !res.ok) {
        const errData = await res.json().catch(() => ({}));
        const errMsg = errData.error || 'Unable to read data from the uploaded file. Please re-upload.';
        alert(`❌ Unable to Read Data\n\n${errMsg}\n\nPlease verify the uploaded format and re-upload.`);
        return;
      }

      await res.json();
      showToast('Form uploaded and data updated in the system!', 'success');
      loadSafetyRecordsTable();
      loadEhsMetrics();
    } catch (err) {
      alert('❌ Unable to Read Data\n\nUnable to read data from the uploaded file. Please verify the document format and re-upload.');
    }
  }

  // Export ALL Safety Records of the current subtab to Excel
  async function exportSafetyRecordsToExcel(subtab) {
    try {
      const res = await apiFetch(`/ehs/records?branch=${scopedBranch}&subtab=${subtab}`);
      if (!res || !res.ok) throw new Error('Failed to fetch records');
      const records = await res.json();
      if (records.length === 0) {
        showToast('No records available to export in this subtab', 'info');
        return;
      }

      const sheetData = records.map((r, i) => {
        const row = {
          'SI No': i + 1,
          'Reference No': r.record_no || '',
          'Date': r.record_date || '',
          'Branch': capitalize(r.branch || scopedBranch),
          'Entry Mode': r.entry_mode === 'upload' ? 'Uploaded Form' : 'Direct Entry',
          'Logged By': r.created_by || ''
        };

        if (subtab === 'induction') {
          const attNames = Array.isArray(r.attendees)
            ? r.attendees.filter(a => a && a.name).map(a => `${a.name} (${a.designation || ''})`).join('; ')
            : '';
          row['Project'] = r.project_name || '';
          row['Time'] = r.training_time || '';
          row['Topics Covered'] = Array.isArray(r.topics_covered) ? r.topics_covered.join('; ') : '';
          row['Attendees'] = attNames;
          row['Total Inducted Workmen'] = r.total_inducted || '';
          row['Cumulative Inducted Workmen'] = r.cumulative_inducted || '';
          row['Conducted By'] = r.conducted_by_name || r.conducted_by || '';
        } else if (subtab === 'screening') {
          row['Worker ID No'] = r.worker_id || '';
          row['Contractor / Sub-Contractor'] = r.contractor_name || '';
          row['Full Name of Workmen'] = r.worker_name || '';
          row['Father / Husband Name'] = r.father_husband_name || '';
          row['Permanent Address'] = r.permanent_address || '';
          row['Present Address'] = r.present_address || '';
          row['Date of Birth'] = r.dob || '';
          row['Sex'] = r.sex || '';
          row['Age'] = r.age || '';
          row['Marital Status'] = r.marital_status || '';
          row['Children'] = r.num_children || '';
          row['Mother Tongue'] = r.mother_tongue || '';
          row['Other Languages'] = r.other_languages || '';
          row['Emergency Contact'] = r.emergency_contact || '';
          row['Identification Mark'] = r.id_mark || '';
          row['Vision'] = r.vision || '';
          row['Health'] = r.health || '';
          row['Weight (KG)'] = r.weight_kg || '';
          row['Height (Cms)'] = r.height_cm || '';
          row['Blood Group'] = r.blood_group || '';
          row['Suitable For Employment As'] = r.suitability || '';
          row['Verification Status'] = r.verification_status || '';
          row['Site In-Charge'] = r.site_in_charge || '';
          row['Safety Officer'] = r.safety_officer || '';
        } else if (subtab === 'near_miss') {
          row['Incident Description'] = r.incident_description || '';
          row['Near Miss Place / Site / Floor / Location'] = r.near_miss_location || r.location || '';
          row['Root Cause'] = r.root_cause || '';
          row['Corrective Measure'] = r.corrective_measure || '';
          row['Name of Employee'] = r.employee_name || '';
          row['Employee Location'] = r.location || '';
          row['Supervisors Name'] = r.supervisor_name || '';
          row['Email / Phone'] = r.contact_info || '';
        } else if (subtab === 'incident') {
          row['Type of Incident'] = Array.isArray(r.incident_types) ? r.incident_types.join('; ') : (r.type_of_incident || '');
          row['Severity'] = Array.isArray(r.severity_list) ? r.severity_list.join('; ') : (r.severity || '');
          row['Injured Person'] = r.injured_person_name || '';
          row['Injured Department'] = r.injured_department || '';
          row['Injured Job Title'] = r.injured_job_title || '';
          row['Injured Supervisor'] = r.injured_supervisor || '';
          row['Witness Name'] = r.witness_name || '';
          row['Incident Time'] = r.incident_time || '';
          row['Location of Incident'] = r.location || '';
          row['Onsite Investigation'] = r.onsite_investigation || '';
          row['Date Investigated'] = r.date_investigated || '';
          row['Incident Description'] = r.incident_description || '';
          row['First Aid Details'] = r.first_aid_details || '';
          row['Date Reported'] = r.date_reported || '';
          row['Reported By'] = r.reported_by || '';
          row['Phone No'] = r.reported_phone || '';
          row['Returned to Work'] = r.returned_to_work || '';
          row['Expected Return Date'] = r.expected_return_date || '';
          row['Lost Work Days'] = r.lost_work_days || '';
          row['Tasks'] = Array.isArray(r.inv_tasks) ? r.inv_tasks.join('; ') : '';
          row['Injuries'] = Array.isArray(r.inv_injuries) ? r.inv_injuries.join('; ') : '';
          row['Body Parts'] = Array.isArray(r.inv_body_parts) ? r.inv_body_parts.join('; ') : '';
          row['Sources'] = Array.isArray(r.inv_sources) ? r.inv_sources.join('; ') : '';
          row['Direct Causes'] = Array.isArray(r.inv_direct_causes) ? r.inv_direct_causes.join('; ') : '';
          row['Root Causes'] = Array.isArray(r.inv_root_causes) ? r.inv_root_causes.join('; ') : '';
        } else if (subtab === 'ppe') {
          row['Certifies Employee Name'] = r.certifies_name || r.employee_name || '';
          row['Company / Dept / Contractor'] = r.department_contractor || '';
          row['PPE Items Issued'] = Array.isArray(r.ppe_items) ? r.ppe_items.join('; ') : '';
          row['Any Other'] = r.any_other || '';
          row['Condition Acknowledged'] = r.condition_acknowledged ? 'Yes' : 'No';
          row['Employees Name'] = r.employee_name || '';
          row['Signature'] = r.employee_signature || '';
        } else if (subtab === 'first_aid') {
          const itemList = Array.isArray(r.first_aid_items) ? r.first_aid_items : [];
          const okCount = itemList.filter(it => it.status === 'OK').length;
          const refillItems = itemList.filter(it => it.status && it.status !== 'OK').map(it => `#${it.sno} (${it.status})`).join(', ');
          row['Box Location'] = r.box_location || '';
          row['Inspected By'] = r.inspector_name || '';
          row['Compliance Status'] = r.compliance_status || '';
          row['Items OK Count'] = itemList.length ? `${okCount} / ${itemList.length}` : '';
          row['Refill / Issues'] = refillItems;
          row['Remarks'] = r.remarks || '';
        }
        return row;
      });

      const ws = XLSX.utils.json_to_sheet(sheetData);
      const wb = XLSX.utils.book_new();
      const subObj = EHS_SAFETY_SUBTABS.find(s => s.id === subtab);
      XLSX.utils.book_append_sheet(wb, ws, (subObj ? subObj.label : subtab).slice(0, 30));
      const filename = `EHS_${subtab.toUpperCase()}_${scopedBranch}_${new Date().toISOString().split('T')[0]}.xlsx`;
      XLSX.writeFile(wb, filename);
      showToast(`Exported ${records.length} records from ${subObj ? subObj.label : subtab}`, 'success');
    } catch (e) {
      showToast(e.message, 'error');
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // EXACT OFFICIAL FORMAT HTML DOCUMENT RENDERER (BLANK FORMAT & FILLED ENTRY)
  // ═══════════════════════════════════════════════════════════════════════════
  function buildOfficialFormatHtml(subtab, rec) {
    const val = (v) => (rec && v !== undefined && v !== null && String(v).trim() !== '') ? `<span style="color:#0f172a; font-weight:700;">${escapeHtml(String(v))}</span>` : `<span style="color:#94a3b8;">________________</span>`;
    const cellVal = (v) => (rec && v !== undefined && v !== null && String(v).trim() !== '') ? `<span style="color:#0f172a; font-weight:600;">${escapeHtml(String(v))}</span>` : '&nbsp;';
    const chkBox = (checked, label) => `
      <span style="display:inline-flex; align-items:center; gap:5px; margin-right:10px; margin-bottom:4px; font-size:0.78rem;">
        <span style="display:inline-block; width:14px; height:14px; line-height:13px; text-align:center; border:1.5px solid #334155; border-radius:2px; font-size:11px; font-weight:700; background:${checked ? '#eef2ff' : '#ffffff'}; color:${checked ? '#4338ca' : 'transparent'};">${checked ? '✓' : ''}</span>
        <span style="color:#1e293b; font-weight:${checked ? '700' : '400'};">${escapeHtml(label)}</span>
      </span>`;

    if (subtab === 'induction') {
      const topics = (rec && Array.isArray(rec.topics_covered)) ? rec.topics_covered : [];
      const attendees = (rec && Array.isArray(rec.attendees) && rec.attendees.length > 0)
        ? rec.attendees
        : Array.from({ length: 12 }, (_, i) => ({ s_no: i + 1, name: '', age_sex: '', designation: '', organization: '', signature: '' }));

      return `
        <div style="background:#ffffff; border:1.5px solid #1e293b; padding:22px; border-radius:6px; font-family:'Segoe UI', sans-serif; color:#0f172a;">
          <h3 style="text-align:center; margin:0 0 14px 0; font-size:1.15rem; font-weight:800; text-decoration:underline; text-transform:uppercase;">
            Induction Training Attendance Sheet
          </h3>
          <div style="font-size:0.84rem; line-height:1.8; margin-bottom:10px;">
            <div><strong>Project:</strong> ${val(rec && rec.project_name)}</div>
            <div style="display:flex; gap:40px; flex-wrap:wrap;">
              <div><strong>Date:</strong> ${val(rec && ehsFormatDisplayDate(rec.record_date))}</div>
              <div><strong>Time:</strong> ${val(rec && rec.training_time)}</div>
            </div>
          </div>
          <p style="font-size:0.82rem; font-style:italic; margin:8px 0;">
            The following safety topics have been made understood by us in respect of Safety at project
          </p>
          <table style="width:100%; border-collapse:collapse; margin-bottom:14px; font-size:0.8rem;">
            ${[0, 1, 2, 3, 4].map(i => `
              <tr>
                <td style="border:1px solid #334155; padding:5px 8px; width:50%;">
                  ${chkBox(topics.includes(EHS_INDUCTION_TOPICS[i]), EHS_INDUCTION_TOPICS[i])}
                </td>
                <td style="border:1px solid #334155; padding:5px 8px; width:50%;">
                  ${chkBox(topics.includes(EHS_INDUCTION_TOPICS[i + 5]), EHS_INDUCTION_TOPICS[i + 5])}
                </td>
              </tr>
            `).join('')}
          </table>

          <table style="width:100%; border-collapse:collapse; margin-bottom:14px; font-size:0.79rem;">
            <thead>
              <tr style="background:#f1f5f9;">
                <th style="border:1px solid #334155; padding:6px; width:50px;">S. No.</th>
                <th style="border:1px solid #334155; padding:6px;">Name</th>
                <th style="border:1px solid #334155; padding:6px; width:85px;">Age/Sex</th>
                <th style="border:1px solid #334155; padding:6px;">Designation</th>
                <th style="border:1px solid #334155; padding:6px;">Organization</th>
                <th style="border:1px solid #334155; padding:6px; width:110px;">Signature</th>
              </tr>
            </thead>
            <tbody>
              ${attendees.map((row, idx) => `
                <tr>
                  <td style="border:1px solid #334155; padding:5px 6px; text-align:center;">${rec ? escapeHtml(row.s_no || (idx + 1)) : (idx + 1)}</td>
                  <td style="border:1px solid #334155; padding:5px 6px;">${cellVal(row.name)}</td>
                  <td style="border:1px solid #334155; padding:5px 6px;">${cellVal(row.age_sex)}</td>
                  <td style="border:1px solid #334155; padding:5px 6px;">${cellVal(row.designation)}</td>
                  <td style="border:1px solid #334155; padding:5px 6px;">${cellVal(row.organization)}</td>
                  <td style="border:1px solid #334155; padding:5px 6px;">${cellVal(row.signature)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>

          <div style="font-size:0.83rem; line-height:1.9;">
            <div><strong>Total number of inducted workmen:</strong> ${val(rec && rec.total_inducted)}</div>
            <div><strong>Cumulative number of inducted workmen:</strong> ${val(rec && rec.cumulative_inducted)}</div>
            <div><strong>Conducted by: Name &amp; Signature:</strong> ${val(rec && ([rec.conducted_by_name, rec.conducted_by_signature].filter(Boolean).join(' / ') || rec.conducted_by))}</div>
          </div>
        </div>
      `;
    }

    if (subtab === 'screening') {
      const edu = (rec && Array.isArray(rec.education) && rec.education.length > 0)
        ? rec.education
        : [{ exam: '', year: '', board: '' }, { exam: '', year: '', board: '' }];
      const exp = (rec && Array.isArray(rec.experience) && rec.experience.length > 0)
        ? rec.experience
        : [{ sno: '', org: '', site: '', category: '', period: '', salary: '' }, { sno: '', org: '', site: '', category: '', period: '', salary: '' }];

      return `
        <div style="background:#ffffff; border:1.5px solid #1e293b; padding:18px; border-radius:6px; font-family:'Segoe UI', sans-serif; color:#0f172a; font-size:0.8rem;">
          <table style="width:100%; border-collapse:collapse;">
            <tr>
              <td colspan="6" style="border:1px solid #334155; padding:8px; text-align:center; font-size:1.1rem; font-weight:800; background:#f8fafc;">
                Screening Of Worker
              </td>
            </tr>
            <tr>
              <td colspan="5" style="border:1px solid #334155; padding:8px; line-height:1.8;">
                <div><strong>Worker ID No:</strong> ${val(rec && rec.worker_id)} &nbsp;&nbsp;&nbsp; <strong>Date:</strong> ${val(rec && ehsFormatDisplayDate(rec.record_date))}</div>
                <div><strong>Name of the Contractor / Sub – Contractor:</strong> ${val(rec && rec.contractor_name)}</div>
                <div><strong>Full Name of the workmen:</strong> ${val(rec && rec.worker_name)}</div>
                <div><strong>Father / Husband's Name:</strong> ${val(rec && rec.father_husband_name)}</div>
                <div><strong>Permanent Address:</strong> ${val(rec && rec.permanent_address)}</div>
                <div><strong>Present Address:</strong> ${val(rec && rec.present_address)}</div>
              </td>
              <td style="border:1px solid #334155; padding:8px; width:110px; text-align:center; vertical-align:middle; background:#fafafa; font-weight:700; color:#64748b;">
                Photo
              </td>
            </tr>
            <tr>
              <td colspan="6" style="border:1px solid #334155; padding:8px; line-height:1.8;">
                <div><strong>Date of birth:</strong> ${val(rec && ehsFormatDisplayDate(rec.dob))} &nbsp;&nbsp; <strong>Sex:</strong> ${val(rec && rec.sex)} &nbsp;&nbsp; <strong>Age:</strong> ${val(rec && rec.age)} Years</div>
                <div><strong>Marital status:</strong> ${val(rec && rec.marital_status)} &nbsp;&nbsp; <strong>Number of Children:</strong> ${val(rec && rec.num_children)}</div>
                <div><strong>Mother Tongue:</strong> ${val(rec && rec.mother_tongue)} &nbsp;&nbsp; <strong>Other Languages Known:</strong> ${val(rec && rec.other_languages)}</div>
                <div><strong>In case of emergency person to be contacted (With address and Telephone Number if any):</strong> ${val(rec && rec.emergency_contact)}</div>
                <div><strong>Any other identification mark:</strong> ${val(rec && rec.id_mark)}</div>
              </td>
            </tr>
            <tr>
              <td style="border:1px solid #334155; padding:6px; font-weight:700;">Vision</td>
              <td style="border:1px solid #334155; padding:6px;">${cellVal(rec && rec.vision)}</td>
              <td colspan="2" style="border:1px solid #334155; padding:6px;">If not Normal specify the problem:</td>
              <td colspan="2" style="border:1px solid #334155; padding:6px;">${cellVal(rec && rec.vision_problem)}</td>
            </tr>
            <tr>
              <td style="border:1px solid #334155; padding:6px; font-weight:700;">Health</td>
              <td colspan="5" style="border:1px solid #334155; padding:6px;">${cellVal(rec && rec.health)}</td>
            </tr>
            <tr>
              <td style="border:1px solid #334155; padding:6px; font-weight:700;">Weight</td>
              <td style="border:1px solid #334155; padding:6px;">${rec && rec.weight_kg ? escapeHtml(rec.weight_kg) + ' KG' : 'KG'}</td>
              <td style="border:1px solid #334155; padding:6px; font-weight:700;">Height</td>
              <td style="border:1px solid #334155; padding:6px;">${rec && rec.height_cm ? escapeHtml(rec.height_cm) + ' Cms' : 'Cms'}</td>
              <td style="border:1px solid #334155; padding:6px; font-weight:700;">Blood group</td>
              <td style="border:1px solid #334155; padding:6px;">${cellVal(rec && rec.blood_group)}</td>
            </tr>
            <tr>
              <td colspan="6" style="border:1px solid #334155; padding:6px; font-weight:700; background:#f8fafc;">Education details</td>
            </tr>
            <tr style="background:#f1f5f9; font-weight:700;">
              <td colspan="2" style="border:1px solid #334155; padding:5px;">Examination Passed</td>
              <td style="border:1px solid #334155; padding:5px;">Year</td>
              <td colspan="3" style="border:1px solid #334155; padding:5px;">School / Board</td>
            </tr>
            ${edu.map(e => `
              <tr>
                <td colspan="2" style="border:1px solid #334155; padding:5px;">${cellVal(e.exam)}</td>
                <td style="border:1px solid #334155; padding:5px;">${cellVal(e.year)}</td>
                <td colspan="3" style="border:1px solid #334155; padding:5px;">${cellVal(e.board)}</td>
              </tr>
            `).join('')}
            <tr>
              <td colspan="6" style="border:1px solid #334155; padding:6px; font-size:0.75rem; font-style:italic;">
                Please obtain photocopy of birth certificate issued by School or Gram Panchayat as required under Workmen’s Compensation Act, 1923
              </td>
            </tr>
            <tr>
              <td colspan="6" style="border:1px solid #334155; padding:6px; font-weight:700; background:#f8fafc;">Previous work experience</td>
            </tr>
            <tr style="background:#f1f5f9; font-weight:700;">
              <td style="border:1px solid #334155; padding:5px;">SI. No.</td>
              <td style="border:1px solid #334155; padding:5px;">Organization Name</td>
              <td style="border:1px solid #334155; padding:5px;">Project Site</td>
              <td style="border:1px solid #334155; padding:5px;">Category</td>
              <td style="border:1px solid #334155; padding:5px;">Period</td>
              <td style="border:1px solid #334155; padding:5px;">Salary/ Wage</td>
            </tr>
            ${exp.map((x, i) => `
              <tr>
                <td style="border:1px solid #334155; padding:5px;">${rec ? escapeHtml(x.sno || (i + 1)) : cellVal(x.sno)}</td>
                <td style="border:1px solid #334155; padding:5px;">${cellVal(x.org)}</td>
                <td style="border:1px solid #334155; padding:5px;">${cellVal(x.site)}</td>
                <td style="border:1px solid #334155; padding:5px;">${cellVal(x.category)}</td>
                <td style="border:1px solid #334155; padding:5px;">${cellVal(x.period)}</td>
                <td style="border:1px solid #334155; padding:5px;">${cellVal(x.salary)}</td>
              </tr>
            `).join('')}
            <tr>
              <td colspan="6" style="border:1px solid #334155; padding:6px; font-weight:700; background:#f8fafc;">Declaration by the Worker</td>
            </tr>
            <tr>
              <td colspan="6" style="border:1px solid #334155; padding:8px;">
                <div>The above information given by me is correct to the best of my knowledge.</div>
                <div style="margin-top:8px; text-align:right;"><strong>Signature / Left Hand Thumb impression of the worker:</strong> ${val(rec && rec.worker_signature)}</div>
              </td>
            </tr>
            <tr>
              <td colspan="6" style="border:1px solid #334155; padding:6px; font-weight:700; background:#f8fafc;">Declaration by the Subcontractor / Contractor</td>
            </tr>
            <tr>
              <td colspan="6" style="border:1px solid #334155; padding:8px;">
                <div>We declare that this employee will be working for us in this site. He / She shall follow the entire site safety requirement. We take responsibility for his/her safety in the site.</div>
                <div style="margin-top:8px; text-align:right;"><strong>Signature of the Contractor:</strong> ${val(rec && rec.contractor_signature)}</div>
              </td>
            </tr>
            <tr>
              <td colspan="6" style="border:1px solid #334155; padding:8px; line-height:1.8;">
                <div><strong>Screened by me:</strong> Certificates / Details: ${val(rec && rec.verification_status)}</div>
                <div><strong>Suitable for employment as:</strong> ${val(rec && rec.suitability)} &nbsp;&nbsp;&nbsp; <strong>Site in charge / Site Engineer:</strong> ${val(rec && rec.site_in_charge)}</div>
              </td>
            </tr>
            <tr>
              <td colspan="6" style="border:1px solid #334155; padding:8px;">
                <strong>TRIAL REPORT:</strong> Seen and briefed the EHS rules of the Site &nbsp;&nbsp;&nbsp; <strong>Safety Officer:</strong> ${val(rec && rec.safety_officer)}
              </td>
            </tr>
          </table>
        </div>
      `;
    }

    if (subtab === 'near_miss') {
      return `
        <div style="background:#ffffff; border:1.5px solid #1e293b; padding:22px; border-radius:6px; font-family:'Segoe UI', sans-serif; color:#0f172a; font-size:0.84rem;">
          <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:2px solid #0f172a; padding-bottom:8px; margin-bottom:14px;">
            <span style="font-size:0.78rem; font-weight:700; color:#475569;">Doc. No. F11 Version 0</span>
            <h3 style="margin:0; font-size:1.1rem; font-weight:800; text-transform:uppercase;">NEAR MISS INCIDENT REPORTING FORM</h3>
            <span></span>
          </div>

          <div style="margin-bottom:12px;">
            <div style="font-weight:700; margin-bottom:4px;">Near Miss Incident Description:</div>
            <div style="border:1px solid #334155; min-height:60px; padding:8px; border-radius:4px;">${cellVal(rec && rec.incident_description)}</div>
          </div>

          <div style="margin-bottom:12px;">
            <div style="font-weight:700; margin-bottom:4px;">Photograph:</div>
            <div style="border:1px dashed #64748b; min-height:70px; padding:10px; border-radius:4px; text-align:center; background:#fafafa;">
              ${rec && rec.photograph_data_url
                ? `<img src="${rec.photograph_data_url}" alt="Near Miss Photo" style="max-height:200px; max-width:100%; border-radius:4px;" />`
                : `<span style="color:#64748b;">${rec && rec.photograph_note ? escapeHtml(rec.photograph_note) : 'Photograph Box'}</span>`}
            </div>
          </div>

          <div style="margin-bottom:12px;">
            <div style="font-weight:700; margin-bottom:4px;">Near Miss incident place / site / floor / location:</div>
            <div style="border:1px solid #334155; padding:7px 8px; border-radius:4px;">${cellVal(rec && (rec.near_miss_location || rec.location))}</div>
          </div>

          <div style="margin-bottom:12px;">
            <div style="font-weight:700; margin-bottom:4px;">Root Cause for Incident: <span style="font-weight:400; font-size:0.75rem;">(Optional)</span></div>
            <div style="border:1px solid #334155; min-height:42px; padding:7px 8px; border-radius:4px;">${cellVal(rec && rec.root_cause)}</div>
          </div>

          <div style="margin-bottom:14px;">
            <div style="font-weight:700; margin-bottom:4px;">Corrective measure to stop incident: <span style="font-weight:400; font-size:0.75rem;">(Taken/Suggested for corrective measure)</span></div>
            <div style="border:1px solid #334155; min-height:48px; padding:7px 8px; border-radius:4px;">${cellVal(rec && rec.corrective_measure)}</div>
          </div>

          <table style="width:100%; border-collapse:collapse; font-size:0.8rem;">
            <tr>
              <td style="border:1px solid #334155; padding:7px;"><strong>Name of Employee:</strong> ${val(rec && rec.employee_name)}</td>
              <td style="border:1px solid #334155; padding:7px;"><strong>Location:</strong> ${val(rec && rec.location)}</td>
              <td style="border:1px solid #334155; padding:7px;"><strong>Date:</strong> ${val(rec && ehsFormatDisplayDate(rec.record_date))}</td>
            </tr>
            <tr>
              <td colspan="2" style="border:1px solid #334155; padding:7px;"><strong>Supervisors Name:</strong> ${val(rec && rec.supervisor_name)}</td>
              <td style="border:1px solid #334155; padding:7px;"><strong>e-mail/phone:</strong> ${val(rec && rec.contact_info)}</td>
            </tr>
          </table>
        </div>
      `;
    }

    if (subtab === 'incident') {
      const types = (rec && Array.isArray(rec.incident_types)) ? rec.incident_types : [];
      const sevs = (rec && Array.isArray(rec.severity_list)) ? rec.severity_list : [];
      const tasks = (rec && Array.isArray(rec.inv_tasks)) ? rec.inv_tasks : [];
      const inj = (rec && Array.isArray(rec.inv_injuries)) ? rec.inv_injuries : [];
      const bp = (rec && Array.isArray(rec.inv_body_parts)) ? rec.inv_body_parts : [];
      const src = (rec && Array.isArray(rec.inv_sources)) ? rec.inv_sources : [];
      const dc = (rec && Array.isArray(rec.inv_direct_causes)) ? rec.inv_direct_causes : [];
      const rc = (rec && Array.isArray(rec.inv_root_causes)) ? rec.inv_root_causes : [];

      return `
        <div style="background:#ffffff; border:1.5px solid #1e293b; padding:18px; border-radius:6px; font-family:'Segoe UI', sans-serif; color:#0f172a; font-size:0.78rem;">
          <table style="width:100%; border-collapse:collapse; margin-bottom:10px;">
            <tr>
              <td colspan="6" style="border:1px solid #334155; padding:8px; text-align:center; font-size:1.05rem; font-weight:800; background:#f8fafc;">
                REPORT OF OCCUPATIONAL INCIDENT FORM
              </td>
            </tr>
            <tr>
              <td colspan="2" style="border:1px solid #334155; padding:6px; font-weight:700;">Type of Incident</td>
              <td colspan="4" style="border:1px solid #334155; padding:6px;">
                ${chkBox(types.includes('Occupational Injury'), 'Occupational Injury')}
                ${chkBox(types.includes('Occupational Illness'), 'Occupational Illness')}
              </td>
            </tr>
            <tr>
              <td colspan="2" style="border:1px solid #334155; padding:6px; font-weight:700;">Severity of Injury / Illness</td>
              <td colspan="4" style="border:1px solid #334155; padding:6px;">
                ${EHS_INCIDENT_SEVERITIES.map(s => chkBox(sevs.includes(s), s)).join('')}
              </td>
            </tr>
            <tr style="background:#f1f5f9; font-weight:700;">
              <td colspan="3" style="border:1px solid #334155; padding:5px;">Injured Person</td>
              <td colspan="3" style="border:1px solid #334155; padding:5px;">Witness</td>
            </tr>
            <tr>
              <td style="border:1px solid #334155; padding:5px; width:12%;">Name</td>
              <td colspan="2" style="border:1px solid #334155; padding:5px; width:38%;">${cellVal(rec && rec.injured_person_name)}</td>
              <td style="border:1px solid #334155; padding:5px; width:12%;">Name</td>
              <td colspan="2" style="border:1px solid #334155; padding:5px; width:38%;">${cellVal(rec && rec.witness_name)}</td>
            </tr>
            <tr>
              <td style="border:1px solid #334155; padding:5px;">Department</td>
              <td colspan="2" style="border:1px solid #334155; padding:5px;">${cellVal(rec && rec.injured_department)}</td>
              <td style="border:1px solid #334155; padding:5px;">Department</td>
              <td colspan="2" style="border:1px solid #334155; padding:5px;">${cellVal(rec && rec.witness_department)}</td>
            </tr>
            <tr>
              <td style="border:1px solid #334155; padding:5px;">Job Title</td>
              <td colspan="2" style="border:1px solid #334155; padding:5px;">${cellVal(rec && rec.injured_job_title)}</td>
              <td style="border:1px solid #334155; padding:5px;">Job Title</td>
              <td colspan="2" style="border:1px solid #334155; padding:5px;">${cellVal(rec && rec.witness_job_title)}</td>
            </tr>
            <tr>
              <td style="border:1px solid #334155; padding:5px;">Supervisor</td>
              <td colspan="2" style="border:1px solid #334155; padding:5px;">${cellVal(rec && rec.injured_supervisor)}</td>
              <td style="border:1px solid #334155; padding:5px;">Supervisor</td>
              <td colspan="2" style="border:1px solid #334155; padding:5px;">${cellVal(rec && rec.witness_supervisor)}</td>
            </tr>
            <tr>
              <td style="border:1px solid #334155; padding:5px;">Incident Date &amp; Time</td>
              <td colspan="2" style="border:1px solid #334155; padding:5px;">${cellVal(rec && [ehsFormatDisplayDate(rec.record_date), rec.incident_time].filter(Boolean).join(' '))}</td>
              <td colspan="2" style="border:1px solid #334155; padding:5px;">Onsite Investigation performed</td>
              <td style="border:1px solid #334155; padding:5px;">
                ${chkBox(rec && rec.onsite_investigation === 'Yes', 'Yes')}
                ${chkBox(rec && rec.onsite_investigation === 'No', 'No')}
              </td>
            </tr>
            <tr>
              <td style="border:1px solid #334155; padding:5px;">Location of Incident</td>
              <td colspan="2" style="border:1px solid #334155; padding:5px;">${cellVal(rec && rec.location)}</td>
              <td colspan="2" style="border:1px solid #334155; padding:5px;">Date Investigated</td>
              <td style="border:1px solid #334155; padding:5px;">${cellVal(rec && ehsFormatDisplayDate(rec.date_investigated))}</td>
            </tr>
            <tr>
              <td colspan="6" style="border:1px solid #334155; padding:7px;">
                <strong>Incident Description:</strong>
                <div style="min-height:36px; margin-top:4px;">${cellVal(rec && rec.incident_description)}</div>
              </td>
            </tr>
            <tr>
              <td colspan="6" style="border:1px solid #334155; padding:7px;">
                <strong>First Aid Details:</strong>
                <div style="min-height:30px; margin-top:4px;">${cellVal(rec && rec.first_aid_details)}</div>
              </td>
            </tr>
            <tr>
              <td style="border:1px solid #334155; padding:5px;">Date Reported</td>
              <td colspan="2" style="border:1px solid #334155; padding:5px;">${cellVal(rec && ehsFormatDisplayDate(rec.date_reported))}</td>
              <td colspan="2" style="border:1px solid #334155; padding:5px;">Has employee returned to work</td>
              <td style="border:1px solid #334155; padding:5px;">
                ${chkBox(rec && rec.returned_to_work === 'Yes', 'Yes')}
                ${chkBox(rec && rec.returned_to_work === 'No', 'No')}
              </td>
            </tr>
            <tr>
              <td style="border:1px solid #334155; padding:5px;">Reported by</td>
              <td colspan="2" style="border:1px solid #334155; padding:5px;">${cellVal(rec && rec.reported_by)}</td>
              <td colspan="2" style="border:1px solid #334155; padding:5px;">Return to (Expected) work date</td>
              <td style="border:1px solid #334155; padding:5px;">${cellVal(rec && ehsFormatDisplayDate(rec.expected_return_date))}</td>
            </tr>
            <tr>
              <td style="border:1px solid #334155; padding:5px;">Phone No</td>
              <td colspan="2" style="border:1px solid #334155; padding:5px;">${cellVal(rec && rec.reported_phone)}</td>
              <td colspan="2" style="border:1px solid #334155; padding:5px;">No. of (Expected) lost work day</td>
              <td style="border:1px solid #334155; padding:5px;">${cellVal(rec && rec.lost_work_days)}</td>
            </tr>
          </table>

          <div style="font-weight:800; background:#f8fafc; border:1px solid #334155; padding:6px; margin-bottom:0;">Investigation details</div>
          <table style="width:100%; border-collapse:collapse;">
            <tr>
              <td style="border:1px solid #334155; padding:6px; vertical-align:top; width:33%;">
                <div style="font-weight:700; margin-bottom:4px;">Incident Happened when completing:</div>
                ${EHS_INCIDENT_TASKS.map(t => chkBox(tasks.includes(t), t)).join('')}
              </td>
              <td style="border:1px solid #334155; padding:6px; vertical-align:top; width:34%;">
                <div style="font-weight:700; margin-bottom:4px;">Following Injury Occurred:</div>
                ${EHS_INCIDENT_INJURIES.map(t => chkBox(inj.includes(t), t)).join('')}
              </td>
              <td style="border:1px solid #334155; padding:6px; vertical-align:top; width:33%;">
                <div style="font-weight:700; margin-bottom:4px;">To the following Body Part:</div>
                ${EHS_INCIDENT_BODY_PARTS.map(t => chkBox(bp.includes(t), t)).join('')}
              </td>
            </tr>
            <tr>
              <td style="border:1px solid #334155; padding:6px; vertical-align:top;">
                <div style="font-weight:700; margin-bottom:4px;">Incident Happened from Source:</div>
                ${EHS_INCIDENT_SOURCES.map(t => chkBox(src.includes(t), t)).join('')}
              </td>
              <td style="border:1px solid #334155; padding:6px; vertical-align:top;">
                <div style="font-weight:700; margin-bottom:4px;">Direct Cause:</div>
                ${EHS_INCIDENT_DIRECT_CAUSES.map(t => chkBox(dc.includes(t), t)).join('')}
              </td>
              <td style="border:1px solid #334155; padding:6px; vertical-align:top;">
                <div style="font-weight:700; margin-bottom:4px;">Root Cause:</div>
                ${EHS_INCIDENT_ROOT_CAUSES.map(t => chkBox(rc.includes(t), t)).join('')}
              </td>
            </tr>
          </table>
        </div>
      `;
    }

    if (subtab === 'ppe') {
      const ppeItems = (rec && Array.isArray(rec.ppe_items)) ? rec.ppe_items : [];
      return `
        <div style="background:#ffffff; border:1.5px solid #1e293b; padding:22px; border-radius:6px; font-family:'Segoe UI', sans-serif; color:#0f172a; font-size:0.83rem;">
          <table style="width:100%; border-collapse:collapse; margin-bottom:14px;">
            <tr>
              <td style="border:1px solid #334155; padding:8px; width:15%; font-weight:800; text-align:center;">KNND</td>
              <td style="border:1px solid #334155; padding:8px; text-align:center;">
                <div style="font-weight:800;">ENVIRONMENT, HEALTH &amp; SAFETY</div>
                <div style="font-size:0.75rem; color:#475569;">KNND India • Doc. No. F03, Version 0</div>
              </td>
              <td style="border:1px solid #334155; padding:8px; width:20%; text-align:center; font-size:0.75rem;">Page 1 of 1</td>
            </tr>
          </table>

          <h3 style="text-align:center; margin:0 0 12px 0; font-size:1.1rem; font-weight:800; text-decoration:underline;">
            PPE REQUEST / ISSUE FORM
          </h3>

          <p style="margin:0 0 12px 0; line-height:1.7;">
            This form certifies that I ${val(rec && (rec.certifies_name || rec.employee_name))} of ${val(rec && rec.department_contractor)} need the following Personal Protective Equipment: -
          </p>

          <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(195px, 1fr)); gap:6px; background:#f8fafc; border:1px solid #cbd5e1; padding:12px; border-radius:6px; margin-bottom:12px;">
            ${EHS_PPE_ITEMS_LIST.map(it => chkBox(ppeItems.includes(it), it)).join('')}
          </div>

          <div style="margin-bottom:14px;">
            <strong>Any other:</strong> ${val(rec && rec.any_other)}
          </div>

          <div style="background:#f8fafc; border:1px solid #334155; padding:10px 12px; border-radius:4px; margin-bottom:14px; font-size:0.79rem; line-height:1.6;">
            <div style="font-weight:800; margin-bottom:4px; text-decoration:underline;">PPE REQUIREMENTS</div>
            <div>• PPE such as safety footwear, hearing protection, hard hats, safety glasses, etc. must be worn in all designated areas when otherwise instructed by your supervisor.</div>
            <div>• PPE is provided by the Company, but it is your responsibility to keep it clean and in good repair.</div>
            <div>• Worn, broken or faulty PPE should be reported immediately to your supervisor so that new equipment can be issued.</div>
            <div style="margin-top:8px;">
              ${chkBox(Boolean(rec && rec.condition_acknowledged), 'I acknowledge the above requirements and confirm that I have been trained in how to use and maintain this PPE. I understand when the PPE should be used. The PPE received is in good working order.')}
            </div>
          </div>

          <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:10px; font-size:0.82rem; margin-bottom:10px;">
            <div><strong>Employees Name:</strong> ${val(rec && (rec.employee_name || rec.certifies_name))}</div>
            <div><strong>Signature:</strong> ${val(rec && rec.employee_signature)}</div>
            <div><strong>Date:</strong> ${val(rec && ehsFormatDisplayDate(rec.record_date))}</div>
          </div>
          <div style="font-size:0.74rem; color:#475569; font-weight:700; text-align:center; border-top:1px solid #cbd5e1; padding-top:8px;">
            NOTE: THIS FORM IS TO BE RETAINED AT THE BRANCH. Copy to be shared with EHS
          </div>
        </div>
      `;
    }

    if (subtab === 'first_aid') {
      const savedItems = (rec && Array.isArray(rec.first_aid_items)) ? rec.first_aid_items : [];
      return `
        <div style="background:#ffffff; border:1.5px solid #1e293b; padding:18px; border-radius:6px; font-family:'Segoe UI', sans-serif; color:#0f172a; font-size:0.79rem;">
          <div style="text-align:right; color:#dc2626; font-weight:800; font-size:0.95rem; margin-bottom:6px;">✚ MediHelp <span style="font-size:0.7rem; color:#64748b; display:block;">Focus on Wellness!</span></div>
          <div style="font-weight:800; font-size:0.86rem; text-decoration:underline; margin-bottom:6px;">
            First Aid requirement under THE BUILDING AND OTHER CONSTRUCTION WORKERS' (REGULATION OF EMPLOYMENT AND CONDITIONS OF SERVICE) ACT 1998 (CHAPTER XXIV, S.NO. 223, 224, 225, 226, 227, 228, 229, 230, 231 &amp; 32)
          </div>
          <div style="font-weight:700; margin-bottom:10px;">Requirement of First Aid Box as per the <span style="text-decoration:underline;">BOCW Act.</span></div>

          ${rec ? `
            <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:8px; background:#f8fafc; border:1px solid #cbd5e1; padding:8px 10px; border-radius:4px; margin-bottom:10px; font-size:0.8rem;">
              <div><strong>Box Location:</strong> ${val(rec.box_location)}</div>
              <div><strong>Inspected By:</strong> ${val(rec.inspector_name)}</div>
              <div><strong>Date:</strong> ${val(ehsFormatDisplayDate(rec.record_date))}</div>
            </div>
          ` : ''}

          <table style="width:100%; border-collapse:collapse; margin-bottom:12px;">
            <thead>
              <tr style="background:#e2e8f0; color:#0f172a;">
                <th style="border:1px solid #334155; padding:5px; width:42px; text-align:center;">S.No</th>
                <th style="border:1px solid #334155; padding:5px; text-align:left;">Items</th>
                <th style="border:1px solid #334155; padding:5px; width:65px; text-align:center;">Req Qty</th>
                ${rec ? `
                  <th style="border:1px solid #334155; padding:5px; width:75px; text-align:center;">Avail Qty</th>
                  <th style="border:1px solid #334155; padding:5px; width:85px; text-align:center;">Status</th>
                  <th style="border:1px solid #334155; padding:5px; width:130px; text-align:left;">Remarks</th>
                ` : ''}
              </tr>
            </thead>
            <tbody>
              ${EHS_BOCW_FIRST_AID_ITEMS.map(item => {
                const match = savedItems.find(s => Number(s.sno) === item.sno) || {};
                const statusColor = match.status === 'OK' ? '#059669' : (match.status ? '#dc2626' : '#64748b');
                return `
                  <tr>
                    <td style="border:1px solid #334155; padding:4px 6px; text-align:center;">${item.sno}.</td>
                    <td style="border:1px solid #334155; padding:4px 6px;">${escapeHtml(item.item)}</td>
                    <td style="border:1px solid #334155; padding:4px 6px; text-align:center;">${escapeHtml(item.qty)}</td>
                    ${rec ? `
                      <td style="border:1px solid #334155; padding:4px 6px; text-align:center; font-weight:700;">${cellVal(match.avail_qty)}</td>
                      <td style="border:1px solid #334155; padding:4px 6px; text-align:center; font-weight:700; color:${statusColor};">${cellVal(match.status)}</td>
                      <td style="border:1px solid #334155; padding:4px 6px;">${cellVal(match.remarks)}</td>
                    ` : ''}
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>

          ${rec ? `
            <div style="border:1px solid #334155; padding:8px 10px; border-radius:4px; margin-bottom:8px;">
              <div><strong>Overall Compliance Status:</strong> ${val(rec.compliance_status)}</div>
              <div style="margin-top:4px;"><strong>Observations / Remarks:</strong> ${val(rec.remarks)}</div>
            </div>
          ` : ''}
          <div style="text-align:center; font-weight:700; color:#475569; font-size:0.75rem;">MediHelp Healthcare Pvt. Ltd.</div>
        </div>
      `;
    }

    return '';
  }

  // Modal: View Blank Official Format (with Download Format button INSIDE!)
  function openViewOfficialFormatModal(subtab) {
    const root = document.getElementById('ehs-modal-root');
    if (!root) return;
    const subMeta = EHS_SAFETY_SUBTABS.find(s => s.id === subtab) || EHS_SAFETY_SUBTABS[0];

    root.innerHTML = `
      <div class="modal-backdrop" id="ehs-format-view-modal" style="position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(15,23,42,0.65); display:flex; align-items:center; justify-content:center; z-index:9999; padding:16px;">
        <div class="modal-content" style="background:#ffffff; border-radius:12px; width:100%; max-width:900px; max-height:92vh; overflow-y:auto; box-shadow:0 20px 25px -5px rgba(0,0,0,0.25);">
          <div style="padding:14px 20px; border-bottom:1px solid #e2e8f0; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; position:sticky; top:0; background:#ffffff; z-index:2;">
            <div>
              <h4 style="margin:0; font-size:1.05rem; color:#0f172a; font-weight:700;">${subMeta.icon} ${escapeHtml(subMeta.label)}</h4>
              <div style="font-size:0.75rem; color:#64748b;">Official Document Template: ${escapeHtml(subMeta.docNo)}</div>
            </div>
            <div style="display:flex; align-items:center; gap:8px;">
              <button id="format-modal-download-btn" type="button" class="btn btn-primary btn-sm" style="background:#4f46e5; border-color:#4f46e5; display:inline-flex; align-items:center; gap:6px; font-weight:600;">
                <span>📥</span> Download Blank Format
              </button>
              <button id="format-view-close" type="button" style="border:none; background:transparent; font-size:1.3rem; color:#64748b; cursor:pointer;">✕</button>
            </div>
          </div>
          <div style="padding:20px; background:#f1f5f9;">
            ${buildOfficialFormatHtml(subtab, null)}
          </div>
        </div>
      </div>
    `;

    const close = () => { root.innerHTML = ''; };
    document.getElementById('format-view-close')?.addEventListener('click', close);
    document.getElementById('format-modal-download-btn')?.addEventListener('click', () => {
      window.location.href = `/api/ehs/template-download?type=${encodeURIComponent(subtab)}`;
      showToast(`Downloading ${subMeta.docNo}...`, 'info');
    });
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // MODALS: ADD ENTRY (ZERO PRE-FILLED VALUES, UNCHECKED BOXES, NO DEFAULT DATES)
  // ═══════════════════════════════════════════════════════════════════════════
  function openAddSafetyModal(subtab) {
    if (!isEhsDept) return;
    const root = document.getElementById('ehs-modal-root');
    if (!root) return;

    let modalTitle = '';
    let formFieldsHtml = '';

    if (subtab === 'induction') {
      modalTitle = '🎓 1-Induct Training Attendance Format';
      formFieldsHtml = `
        <div style="display:grid; grid-template-columns:2fr 1fr 1fr; gap:12px; margin-bottom:14px;">
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Project *</label>
            <input type="text" id="modal-ind-proj" class="form-input" style="width:100%; font-size:0.85rem;" value="" required />
          </div>
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Date *</label>
            <input type="date" id="modal-ind-date" class="form-input" style="width:100%; font-size:0.85rem;" value="" required />
          </div>
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Time</label>
            <input type="time" id="modal-ind-time" class="form-input" style="width:100%; font-size:0.85rem;" value="" />
          </div>
        </div>

        <div style="margin-bottom:14px;">
          <label style="font-size:0.8rem; font-weight:700; color:#334155; margin-bottom:6px; display:block;">
            The following safety topics have been made understood by us in respect of Safety at project
          </label>
          <div id="modal-ind-topics" style="display:grid; grid-template-columns:1fr 1fr; gap:6px; font-size:0.79rem; background:#f8fafc; padding:10px; border-radius:6px; border:1px solid #e2e8f0;">
            ${EHS_INDUCTION_TOPICS.map(t => `<label style="display:flex; align-items:center; gap:6px; cursor:pointer;"><input type="checkbox" value="${escapeHtml(t)}" /> ${escapeHtml(t)}</label>`).join('')}
          </div>
        </div>

        <div style="margin-bottom:14px;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Attendance Sheet</label>
            <button type="button" id="btn-ind-add-row" class="btn btn-outline btn-sm" style="font-size:0.74rem; padding:3px 9px;">➕ Add Row</button>
          </div>
          <div style="overflow-x:auto; border:1px solid #cbd5e1; border-radius:6px;">
            <table style="width:100%; border-collapse:collapse; font-size:0.78rem;">
              <thead style="background:#f1f5f9;">
                <tr>
                  <th style="padding:6px; border-bottom:1px solid #cbd5e1; width:45px;">S. No.</th>
                  <th style="padding:6px; border-bottom:1px solid #cbd5e1;">Name</th>
                  <th style="padding:6px; border-bottom:1px solid #cbd5e1; width:90px;">Age/Sex</th>
                  <th style="padding:6px; border-bottom:1px solid #cbd5e1;">Designation</th>
                  <th style="padding:6px; border-bottom:1px solid #cbd5e1;">Organization</th>
                  <th style="padding:6px; border-bottom:1px solid #cbd5e1;">Signature</th>
                  <th style="padding:6px; border-bottom:1px solid #cbd5e1; width:36px;"></th>
                </tr>
              </thead>
              <tbody id="modal-ind-att-body">
                ${[1, 2, 3].map(n => `
                  <tr class="ind-att-row">
                    <td style="padding:4px; text-align:center;">${n}</td>
                    <td style="padding:4px;"><input type="text" class="form-input ind-name" style="width:100%; padding:4px 6px; font-size:0.78rem;" value="" /></td>
                    <td style="padding:4px;"><input type="text" class="form-input ind-agesex" style="width:100%; padding:4px 6px; font-size:0.78rem;" value="" /></td>
                    <td style="padding:4px;"><input type="text" class="form-input ind-desig" style="width:100%; padding:4px 6px; font-size:0.78rem;" value="" /></td>
                    <td style="padding:4px;"><input type="text" class="form-input ind-org" style="width:100%; padding:4px 6px; font-size:0.78rem;" value="" /></td>
                    <td style="padding:4px;"><input type="text" class="form-input ind-sig" style="width:100%; padding:4px 6px; font-size:0.78rem;" value="" /></td>
                    <td style="padding:4px; text-align:center;"><button type="button" class="btn-rm-row" style="border:none; background:transparent; color:#dc2626; cursor:pointer;">✕</button></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>

        <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px; margin-bottom:12px;">
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Total number of inducted workmen</label>
            <input type="number" id="modal-ind-total" class="form-input" style="width:100%; font-size:0.85rem;" min="0" value="" />
          </div>
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Cumulative number of inducted workmen</label>
            <input type="number" id="modal-ind-cumul" class="form-input" style="width:100%; font-size:0.85rem;" min="0" value="" />
          </div>
        </div>

        <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Conducted by: Name *</label>
            <input type="text" id="modal-ind-by" class="form-input" style="width:100%; font-size:0.85rem;" value="" required />
          </div>
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Conducted by: Signature</label>
            <input type="text" id="modal-ind-sig" class="form-input" style="width:100%; font-size:0.85rem;" value="" />
          </div>
        </div>
      `;
    } else if (subtab === 'screening') {
      modalTitle = '📝 2-Screening of Worker Format';
      formFieldsHtml = `
        <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:10px; margin-bottom:10px;">
          <div>
            <label style="font-size:0.78rem; font-weight:700; color:#334155;">Worker ID No *</label>
            <input type="text" id="modal-scr-id" class="form-input" style="width:100%; font-size:0.83rem;" value="" required />
          </div>
          <div>
            <label style="font-size:0.78rem; font-weight:700; color:#334155;">Date *</label>
            <input type="date" id="modal-scr-date" class="form-input" style="width:100%; font-size:0.83rem;" value="" required />
          </div>
          <div>
            <label style="font-size:0.78rem; font-weight:700; color:#334155;">Contractor / Sub-Contractor *</label>
            <input type="text" id="modal-scr-contractor" class="form-input" style="width:100%; font-size:0.83rem;" value="" required />
          </div>
        </div>

        <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; margin-bottom:10px;">
          <div>
            <label style="font-size:0.78rem; font-weight:700; color:#334155;">Full Name of the workmen *</label>
            <input type="text" id="modal-scr-name" class="form-input" style="width:100%; font-size:0.83rem;" value="" required />
          </div>
          <div>
            <label style="font-size:0.78rem; font-weight:700; color:#334155;">Father / Husband's Name</label>
            <input type="text" id="modal-scr-father" class="form-input" style="width:100%; font-size:0.83rem;" value="" />
          </div>
        </div>

        <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; margin-bottom:10px;">
          <div>
            <label style="font-size:0.78rem; font-weight:700; color:#334155;">Permanent Address</label>
            <textarea id="modal-scr-perm-addr" class="form-input" rows="2" style="width:100%; font-size:0.82rem;"></textarea>
          </div>
          <div>
            <label style="font-size:0.78rem; font-weight:700; color:#334155;">Present Address</label>
            <textarea id="modal-scr-pres-addr" class="form-input" rows="2" style="width:100%; font-size:0.82rem;"></textarea>
          </div>
        </div>

        <div style="display:grid; grid-template-columns:1fr 1fr 1fr 1fr; gap:10px; margin-bottom:10px;">
          <div>
            <label style="font-size:0.78rem; font-weight:700; color:#334155;">Date of birth</label>
            <input type="date" id="modal-scr-dob" class="form-input" style="width:100%; font-size:0.82rem;" value="" />
          </div>
          <div>
            <label style="font-size:0.78rem; font-weight:700; color:#334155;">Sex</label>
            <select id="modal-scr-sex" class="form-select" style="width:100%; font-size:0.82rem;">
              <option value="">-- Select --</option>
              <option value="Male">Male</option>
              <option value="Female">Female</option>
              <option value="Other">Other</option>
            </select>
          </div>
          <div>
            <label style="font-size:0.78rem; font-weight:700; color:#334155;">Age (Years)</label>
            <input type="number" id="modal-scr-age" class="form-input" style="width:100%; font-size:0.82rem;" min="14" max="80" value="" />
          </div>
          <div>
            <label style="font-size:0.78rem; font-weight:700; color:#334155;">Marital status</label>
            <select id="modal-scr-marital" class="form-select" style="width:100%; font-size:0.82rem;">
              <option value="">-- Select --</option>
              <option value="Married">Married</option>
              <option value="Single">Single</option>
              <option value="Widow">Widow</option>
              <option value="Widower">Widower</option>
            </select>
          </div>
        </div>

        <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:10px; margin-bottom:10px;">
          <div>
            <label style="font-size:0.78rem; font-weight:700; color:#334155;">Number of Children</label>
            <input type="number" id="modal-scr-children" class="form-input" style="width:100%; font-size:0.82rem;" min="0" value="" />
          </div>
          <div>
            <label style="font-size:0.78rem; font-weight:700; color:#334155;">Mother Tongue</label>
            <input type="text" id="modal-scr-tongue" class="form-input" style="width:100%; font-size:0.82rem;" value="" />
          </div>
          <div>
            <label style="font-size:0.78rem; font-weight:700; color:#334155;">Other Languages Known</label>
            <input type="text" id="modal-scr-langs" class="form-input" style="width:100%; font-size:0.82rem;" value="" />
          </div>
        </div>

        <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; margin-bottom:10px;">
          <div>
            <label style="font-size:0.78rem; font-weight:700; color:#334155;">Emergency Contact Person (Address &amp; Tel)</label>
            <input type="text" id="modal-scr-contact" class="form-input" style="width:100%; font-size:0.82rem;" value="" />
          </div>
          <div>
            <label style="font-size:0.78rem; font-weight:700; color:#334155;">Any other identification mark</label>
            <input type="text" id="modal-scr-idmark" class="form-input" style="width:100%; font-size:0.82rem;" value="" />
          </div>
        </div>

        <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:10px; margin-bottom:10px; background:#f8fafc; padding:10px; border-radius:6px; border:1px solid #e2e8f0;">
          <div>
            <label style="font-size:0.78rem; font-weight:700; color:#334155;">Vision</label>
            <select id="modal-scr-vision" class="form-select" style="width:100%; font-size:0.82rem;">
              <option value="">-- Select --</option>
              <option value="Normal">Normal</option>
              <option value="Not Normal">Not Normal</option>
            </select>
          </div>
          <div>
            <label style="font-size:0.78rem; font-weight:700; color:#334155;">If not Normal, specify problem</label>
            <input type="text" id="modal-scr-vision-prob" class="form-input" style="width:100%; font-size:0.82rem;" value="" />
          </div>
          <div>
            <label style="font-size:0.78rem; font-weight:700; color:#334155;">Health</label>
            <select id="modal-scr-health" class="form-select" style="width:100%; font-size:0.82rem;">
              <option value="">-- Select --</option>
              <option value="Normal">Normal</option>
              <option value="Requires Attention">Requires Attention</option>
            </select>
          </div>
          <div>
            <label style="font-size:0.78rem; font-weight:700; color:#334155;">Weight (KG)</label>
            <input type="number" id="modal-scr-weight" class="form-input" style="width:100%; font-size:0.82rem;" value="" />
          </div>
          <div>
            <label style="font-size:0.78rem; font-weight:700; color:#334155;">Height (Cms)</label>
            <input type="number" id="modal-scr-height" class="form-input" style="width:100%; font-size:0.82rem;" value="" />
          </div>
          <div>
            <label style="font-size:0.78rem; font-weight:700; color:#334155;">Blood group</label>
            <input type="text" id="modal-scr-blood" class="form-input" style="width:100%; font-size:0.82rem;" value="" />
          </div>
        </div>

        <div style="margin-bottom:10px;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
            <label style="font-size:0.78rem; font-weight:700; color:#334155;">Education details</label>
            <button type="button" id="btn-scr-add-edu" class="btn btn-outline btn-sm" style="font-size:0.72rem; padding:2px 8px;">➕ Add Row</button>
          </div>
          <table style="width:100%; border-collapse:collapse; font-size:0.76rem; border:1px solid #cbd5e1;">
            <thead style="background:#f1f5f9;">
              <tr>
                <th style="padding:5px;">Examination Passed</th>
                <th style="padding:5px; width:80px;">Year</th>
                <th style="padding:5px;">School / Board</th>
              </tr>
            </thead>
            <tbody id="modal-scr-edu-body">
              <tr class="scr-edu-row">
                <td style="padding:3px;"><input type="text" class="form-input edu-exam" style="width:100%; padding:3px 6px; font-size:0.76rem;" value="" /></td>
                <td style="padding:3px;"><input type="text" class="form-input edu-year" style="width:100%; padding:3px 6px; font-size:0.76rem;" value="" /></td>
                <td style="padding:3px;"><input type="text" class="form-input edu-board" style="width:100%; padding:3px 6px; font-size:0.76rem;" value="" /></td>
              </tr>
            </tbody>
          </table>
        </div>

        <div style="margin-bottom:10px;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
            <label style="font-size:0.78rem; font-weight:700; color:#334155;">Previous work experience</label>
            <button type="button" id="btn-scr-add-exp" class="btn btn-outline btn-sm" style="font-size:0.72rem; padding:2px 8px;">➕ Add Row</button>
          </div>
          <table style="width:100%; border-collapse:collapse; font-size:0.76rem; border:1px solid #cbd5e1;">
            <thead style="background:#f1f5f9;">
              <tr>
                <th style="padding:5px;">Organization Name</th>
                <th style="padding:5px;">Project Site</th>
                <th style="padding:5px;">Category</th>
                <th style="padding:5px;">Period</th>
                <th style="padding:5px;">Salary/Wage</th>
              </tr>
            </thead>
            <tbody id="modal-scr-exp-body">
              <tr class="scr-exp-row">
                <td style="padding:3px;"><input type="text" class="form-input exp-org" style="width:100%; padding:3px 6px; font-size:0.76rem;" value="" /></td>
                <td style="padding:3px;"><input type="text" class="form-input exp-site" style="width:100%; padding:3px 6px; font-size:0.76rem;" value="" /></td>
                <td style="padding:3px;"><input type="text" class="form-input exp-cat" style="width:100%; padding:3px 6px; font-size:0.76rem;" value="" /></td>
                <td style="padding:3px;"><input type="text" class="form-input exp-period" style="width:100%; padding:3px 6px; font-size:0.76rem;" value="" /></td>
                <td style="padding:3px;"><input type="text" class="form-input exp-salary" style="width:100%; padding:3px 6px; font-size:0.76rem;" value="" /></td>
              </tr>
            </tbody>
          </table>
        </div>

        <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; margin-bottom:10px;">
          <div>
            <label style="font-size:0.78rem; font-weight:700; color:#334155;">Worker Declaration Signature / Thumb Mark</label>
            <input type="text" id="modal-scr-w-sig" class="form-input" style="width:100%; font-size:0.82rem;" value="" />
          </div>
          <div>
            <label style="font-size:0.78rem; font-weight:700; color:#334155;">Contractor Signature</label>
            <input type="text" id="modal-scr-c-sig" class="form-input" style="width:100%; font-size:0.82rem;" value="" />
          </div>
        </div>

        <div style="display:grid; grid-template-columns:1fr 1fr 1fr 1fr; gap:10px;">
          <div>
            <label style="font-size:0.78rem; font-weight:700; color:#334155;">Certificates / Details</label>
            <select id="modal-scr-verif" class="form-select" style="width:100%; font-size:0.82rem;">
              <option value="">-- Select --</option>
              <option value="Verified">Verified</option>
              <option value="Not Verified">Not Verified</option>
            </select>
          </div>
          <div>
            <label style="font-size:0.78rem; font-weight:700; color:#334155;">Suitable for employment as</label>
            <input type="text" id="modal-scr-role" class="form-input" style="width:100%; font-size:0.82rem;" value="" />
          </div>
          <div>
            <label style="font-size:0.78rem; font-weight:700; color:#334155;">Site In-charge / Site Engineer</label>
            <input type="text" id="modal-scr-site-eng" class="form-input" style="width:100%; font-size:0.82rem;" value="" />
          </div>
          <div>
            <label style="font-size:0.78rem; font-weight:700; color:#334155;">Safety Officer</label>
            <input type="text" id="modal-scr-safety-off" class="form-input" style="width:100%; font-size:0.82rem;" value="" />
          </div>
        </div>
      `;
    } else if (subtab === 'near_miss') {
      modalTitle = '⚠️ 3-F11 - Near Miss Reporting Form_V0';
      formFieldsHtml = `
        <div style="margin-bottom:12px;">
          <label style="font-size:0.8rem; font-weight:700; color:#334155;">Near Miss Incident Description *</label>
          <textarea id="modal-nm-desc" class="form-input" rows="3" style="width:100%; font-size:0.85rem;" required></textarea>
        </div>

        <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px; margin-bottom:12px;">
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Photograph (Optional Upload)</label>
            <input type="file" id="modal-nm-photo" accept="image/*" class="form-input" style="width:100%; font-size:0.8rem; padding:5px;" />
          </div>
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Near Miss incident place / site / floor / location *</label>
            <input type="text" id="modal-nm-loc" class="form-input" style="width:100%; font-size:0.85rem;" value="" required />
          </div>
        </div>

        <div style="margin-bottom:12px;">
          <label style="font-size:0.8rem; font-weight:700; color:#334155;">Root Cause for Incident (Optional)</label>
          <textarea id="modal-nm-root" class="form-input" rows="2" style="width:100%; font-size:0.85rem;"></textarea>
        </div>

        <div style="margin-bottom:12px;">
          <label style="font-size:0.8rem; font-weight:700; color:#334155;">Corrective measure to stop incident (Taken/Suggested) *</label>
          <textarea id="modal-nm-action" class="form-input" rows="2" style="width:100%; font-size:0.85rem;" required></textarea>
        </div>

        <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:12px; margin-bottom:12px;">
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Name of Employee *</label>
            <input type="text" id="modal-nm-emp" class="form-input" style="width:100%; font-size:0.85rem;" value="" required />
          </div>
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Location</label>
            <input type="text" id="modal-nm-emp-loc" class="form-input" style="width:100%; font-size:0.85rem;" value="" />
          </div>
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Date *</label>
            <input type="date" id="modal-nm-date" class="form-input" style="width:100%; font-size:0.85rem;" value="" required />
          </div>
        </div>

        <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Supervisors Name</label>
            <input type="text" id="modal-nm-sup" class="form-input" style="width:100%; font-size:0.85rem;" value="" />
          </div>
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">e-mail/phone</label>
            <input type="text" id="modal-nm-contact" class="form-input" style="width:100%; font-size:0.85rem;" value="" />
          </div>
        </div>
      `;
    } else if (subtab === 'incident') {
      modalTitle = '🚨 4-Occupational Incident reporting Form';
      formFieldsHtml = `
        <div style="margin-bottom:10px; background:#f8fafc; padding:10px; border-radius:6px; border:1px solid #e2e8f0;">
          <label style="font-size:0.78rem; font-weight:700; color:#334155; display:block; margin-bottom:4px;">Type of Incident</label>
          <div id="modal-inc-types" style="display:flex; gap:16px; font-size:0.8rem;">
            <label><input type="checkbox" value="Occupational Injury" /> Occupational Injury</label>
            <label><input type="checkbox" value="Occupational Illness" /> Occupational Illness</label>
          </div>
        </div>

        <div style="margin-bottom:10px; background:#f8fafc; padding:10px; border-radius:6px; border:1px solid #e2e8f0;">
          <label style="font-size:0.78rem; font-weight:700; color:#334155; display:block; margin-bottom:4px;">Severity of Injury / Illness</label>
          <div id="modal-inc-sevs" style="display:grid; grid-template-columns:repeat(4, 1fr); gap:6px; font-size:0.78rem;">
            ${EHS_INCIDENT_SEVERITIES.map(s => `<label><input type="checkbox" value="${escapeHtml(s)}" /> ${escapeHtml(s)}</label>`).join('')}
          </div>
        </div>

        <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px; margin-bottom:10px;">
          <div style="border:1px solid #cbd5e1; border-radius:6px; padding:10px;">
            <div style="font-weight:700; font-size:0.8rem; margin-bottom:6px;">Injured Person</div>
            <input type="text" id="modal-inc-inj-name" class="form-input" placeholder="Name" style="width:100%; font-size:0.8rem; margin-bottom:5px;" value="" required />
            <input type="text" id="modal-inc-inj-dept" class="form-input" placeholder="Department" style="width:100%; font-size:0.8rem; margin-bottom:5px;" value="" />
            <input type="text" id="modal-inc-inj-job" class="form-input" placeholder="Job Title" style="width:100%; font-size:0.8rem; margin-bottom:5px;" value="" />
            <input type="text" id="modal-inc-inj-sup" class="form-input" placeholder="Supervisor" style="width:100%; font-size:0.8rem;" value="" />
          </div>
          <div style="border:1px solid #cbd5e1; border-radius:6px; padding:10px;">
            <div style="font-weight:700; font-size:0.8rem; margin-bottom:6px;">Witness</div>
            <input type="text" id="modal-inc-wit-name" class="form-input" placeholder="Name" style="width:100%; font-size:0.8rem; margin-bottom:5px;" value="" />
            <input type="text" id="modal-inc-wit-dept" class="form-input" placeholder="Department" style="width:100%; font-size:0.8rem; margin-bottom:5px;" value="" />
            <input type="text" id="modal-inc-wit-job" class="form-input" placeholder="Job Title" style="width:100%; font-size:0.8rem; margin-bottom:5px;" value="" />
            <input type="text" id="modal-inc-wit-sup" class="form-input" placeholder="Supervisor" style="width:100%; font-size:0.8rem;" value="" />
          </div>
        </div>

        <div style="display:grid; grid-template-columns:1fr 1fr 1fr 1fr; gap:10px; margin-bottom:10px;">
          <div>
            <label style="font-size:0.76rem; font-weight:700;">Incident Date *</label>
            <input type="date" id="modal-inc-date" class="form-input" style="width:100%; font-size:0.8rem;" value="" required />
          </div>
          <div>
            <label style="font-size:0.76rem; font-weight:700;">Incident Time</label>
            <input type="time" id="modal-inc-time" class="form-input" style="width:100%; font-size:0.8rem;" value="" />
          </div>
          <div>
            <label style="font-size:0.76rem; font-weight:700;">Location of Incident *</label>
            <input type="text" id="modal-inc-loc" class="form-input" style="width:100%; font-size:0.8rem;" value="" required />
          </div>
          <div>
            <label style="font-size:0.76rem; font-weight:700;">Onsite Investigation</label>
            <select id="modal-inc-onsite" class="form-select" style="width:100%; font-size:0.8rem;">
              <option value="">-- Select --</option>
              <option value="Yes">Yes</option>
              <option value="No">No</option>
            </select>
          </div>
        </div>

        <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; margin-bottom:10px;">
          <div>
            <label style="font-size:0.76rem; font-weight:700;">Incident Description *</label>
            <textarea id="modal-inc-desc" class="form-input" rows="2" style="width:100%; font-size:0.8rem;" required></textarea>
          </div>
          <div>
            <label style="font-size:0.76rem; font-weight:700;">First Aid Details</label>
            <textarea id="modal-inc-fa" class="form-input" rows="2" style="width:100%; font-size:0.8rem;"></textarea>
          </div>
        </div>

        <div style="display:grid; grid-template-columns:repeat(3, 1fr); gap:10px; margin-bottom:10px;">
          <div><label style="font-size:0.75rem; font-weight:700;">Date Investigated</label><input type="date" id="modal-inc-inv-date" class="form-input" style="width:100%; font-size:0.8rem;" value="" /></div>
          <div><label style="font-size:0.75rem; font-weight:700;">Date Reported</label><input type="date" id="modal-inc-rep-date" class="form-input" style="width:100%; font-size:0.8rem;" value="" /></div>
          <div><label style="font-size:0.75rem; font-weight:700;">Reported by</label><input type="text" id="modal-inc-rep-by" class="form-input" style="width:100%; font-size:0.8rem;" value="" /></div>
          <div><label style="font-size:0.75rem; font-weight:700;">Phone No</label><input type="text" id="modal-inc-phone" class="form-input" style="width:100%; font-size:0.8rem;" value="" /></div>
          <div>
            <label style="font-size:0.75rem; font-weight:700;">Has employee returned to work</label>
            <select id="modal-inc-ret" class="form-select" style="width:100%; font-size:0.8rem;">
              <option value="">-- Select --</option>
              <option value="Yes">Yes</option>
              <option value="No">No</option>
            </select>
          </div>
          <div><label style="font-size:0.75rem; font-weight:700;">Return (Expected) Date</label><input type="date" id="modal-inc-ret-date" class="form-input" style="width:100%; font-size:0.8rem;" value="" /></div>
          <div><label style="font-size:0.75rem; font-weight:700;">No. of (Expected) lost work day</label><input type="number" id="modal-inc-days" class="form-input" style="width:100%; font-size:0.8rem;" min="0" value="" /></div>
        </div>

        <details style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:6px; padding:10px; margin-bottom:6px;">
          <summary style="font-weight:700; font-size:0.82rem; cursor:pointer; color:#1e293b;">📋 Investigation Details (Click to Select Applicable Factors)</summary>
          <div style="margin-top:10px; display:flex; flex-direction:column; gap:10px; font-size:0.75rem;">
            <div>
              <strong>Incident Happened when completing the following:</strong>
              <div id="modal-inc-inv-tasks" style="display:grid; grid-template-columns:1fr 1fr; gap:4px; margin-top:4px;">
                ${EHS_INCIDENT_TASKS.map(x => `<label><input type="checkbox" value="${escapeHtml(x)}" /> ${escapeHtml(x)}</label>`).join('')}
              </div>
            </div>
            <div>
              <strong>Following Injury Occurred:</strong>
              <div id="modal-inc-inv-injuries" style="display:grid; grid-template-columns:1fr 1fr; gap:4px; margin-top:4px;">
                ${EHS_INCIDENT_INJURIES.map(x => `<label><input type="checkbox" value="${escapeHtml(x)}" /> ${escapeHtml(x)}</label>`).join('')}
              </div>
            </div>
            <div>
              <strong>To the following Body Part:</strong>
              <div id="modal-inc-inv-body" style="display:grid; grid-template-columns:1fr 1fr; gap:4px; margin-top:4px;">
                ${EHS_INCIDENT_BODY_PARTS.map(x => `<label><input type="checkbox" value="${escapeHtml(x)}" /> ${escapeHtml(x)}</label>`).join('')}
              </div>
            </div>
            <div>
              <strong>Incident Happened from Source:</strong>
              <div id="modal-inc-inv-sources" style="display:grid; grid-template-columns:1fr 1fr; gap:4px; margin-top:4px;">
                ${EHS_INCIDENT_SOURCES.map(x => `<label><input type="checkbox" value="${escapeHtml(x)}" /> ${escapeHtml(x)}</label>`).join('')}
              </div>
            </div>
            <div>
              <strong>Direct Cause:</strong>
              <div id="modal-inc-inv-direct" style="display:grid; grid-template-columns:1fr 1fr; gap:4px; margin-top:4px;">
                ${EHS_INCIDENT_DIRECT_CAUSES.map(x => `<label><input type="checkbox" value="${escapeHtml(x)}" /> ${escapeHtml(x)}</label>`).join('')}
              </div>
            </div>
            <div>
              <strong>Root Cause:</strong>
              <div id="modal-inc-inv-root" style="display:grid; grid-template-columns:1fr 1fr; gap:4px; margin-top:4px;">
                ${EHS_INCIDENT_ROOT_CAUSES.map(x => `<label><input type="checkbox" value="${escapeHtml(x)}" /> ${escapeHtml(x)}</label>`).join('')}
              </div>
            </div>
          </div>
        </details>
      `;
    } else if (subtab === 'ppe') {
      modalTitle = '🦺 5-F03 - PPE Request & Issue Form_V0';
      formFieldsHtml = `
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px; margin-bottom:12px;">
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">This form certifies that I (Employee Name) *</label>
            <input type="text" id="modal-ppe-certname" class="form-input" style="width:100%; font-size:0.85rem;" value="" required />
          </div>
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">of (Department / Company / Contractor) *</label>
            <input type="text" id="modal-ppe-dept" class="form-input" style="width:100%; font-size:0.85rem;" value="" required />
          </div>
        </div>

        <div style="margin-bottom:12px;">
          <label style="font-size:0.8rem; font-weight:700; color:#334155; margin-bottom:6px; display:block;">Need the following Personal Protective Equipment:</label>
          <div id="modal-ppe-checks" style="display:grid; grid-template-columns:repeat(3, 1fr); gap:6px; font-size:0.78rem; background:#f8fafc; padding:10px; border-radius:6px; border:1px solid #e2e8f0;">
            ${EHS_PPE_ITEMS_LIST.map(it => `<label style="display:flex; align-items:center; gap:5px; cursor:pointer;"><input type="checkbox" value="${escapeHtml(it)}" /> ${escapeHtml(it)}</label>`).join('')}
          </div>
        </div>

        <div style="margin-bottom:12px;">
          <label style="font-size:0.8rem; font-weight:700; color:#334155;">Any other</label>
          <input type="text" id="modal-ppe-other" class="form-input" style="width:100%; font-size:0.85rem;" value="" />
        </div>

        <div style="margin-bottom:12px; background:#f8fafc; border:1px solid #cbd5e1; padding:10px; border-radius:6px; font-size:0.79rem;">
          <label style="display:flex; align-items:flex-start; gap:8px; cursor:pointer;">
            <input type="checkbox" id="modal-ppe-ack" style="margin-top:3px;" />
            <span>I acknowledge the PPE requirements and confirm that I have been trained in how to use and maintain this PPE. The PPE received is in good working order.</span>
          </label>
        </div>

        <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:12px;">
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Employees Name</label>
            <input type="text" id="modal-ppe-empname" class="form-input" style="width:100%; font-size:0.85rem;" value="" />
          </div>
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Signature</label>
            <input type="text" id="modal-ppe-sig" class="form-input" style="width:100%; font-size:0.85rem;" value="" />
          </div>
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Date *</label>
            <input type="date" id="modal-ppe-date" class="form-input" style="width:100%; font-size:0.85rem;" value="" required />
          </div>
        </div>
      `;
    } else if (subtab === 'first_aid') {
      modalTitle = '🩹 6-First-Aid-Kit-Checklist';
      formFieldsHtml = `
        <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:12px; margin-bottom:12px;">
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Inspection Date *</label>
            <input type="date" id="modal-fa-date" class="form-input" style="width:100%; font-size:0.85rem;" value="" required />
          </div>
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Box Location / Station *</label>
            <input type="text" id="modal-fa-loc" class="form-input" style="width:100%; font-size:0.85rem;" value="" required />
          </div>
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Inspected By *</label>
            <input type="text" id="modal-fa-by" class="form-input" style="width:100%; font-size:0.85rem;" value="" required />
          </div>
        </div>

        <div style="margin-bottom:12px;">
          <label style="font-size:0.8rem; font-weight:700; color:#334155; margin-bottom:6px; display:block;">
            Requirement of First Aid Box as per BOCW Act (Enter quantities &amp; status per item)
          </label>
          <div style="max-height:270px; overflow-y:auto; border:1px solid #cbd5e1; border-radius:6px;">
            <table style="width:100%; border-collapse:collapse; font-size:0.76rem;">
              <thead style="position:sticky; top:0; background:#f1f5f9; z-index:1;">
                <tr>
                  <th style="padding:6px; border-bottom:1px solid #cbd5e1; width:36px;">S.No</th>
                  <th style="padding:6px; border-bottom:1px solid #cbd5e1; text-align:left;">Items</th>
                  <th style="padding:6px; border-bottom:1px solid #cbd5e1; width:55px;">Req Qty</th>
                  <th style="padding:6px; border-bottom:1px solid #cbd5e1; width:75px;">Avail Qty</th>
                  <th style="padding:6px; border-bottom:1px solid #cbd5e1; width:105px;">Status</th>
                  <th style="padding:6px; border-bottom:1px solid #cbd5e1; width:120px;">Remarks</th>
                </tr>
              </thead>
              <tbody id="modal-fa-items-body">
                ${EHS_BOCW_FIRST_AID_ITEMS.map(item => `
                  <tr class="fa-item-row" data-sno="${item.sno}">
                    <td style="padding:4px 6px; text-align:center; border-bottom:1px solid #e2e8f0;">${item.sno}</td>
                    <td style="padding:4px 6px; border-bottom:1px solid #e2e8f0;">${escapeHtml(item.item)}</td>
                    <td style="padding:4px 6px; text-align:center; font-weight:600; border-bottom:1px solid #e2e8f0;">${escapeHtml(item.qty)}</td>
                    <td style="padding:4px; border-bottom:1px solid #e2e8f0;"><input type="text" class="form-input fa-avail" style="width:100%; padding:3px 5px; font-size:0.75rem;" value="" /></td>
                    <td style="padding:4px; border-bottom:1px solid #e2e8f0;">
                      <select class="form-select fa-status" style="width:100%; padding:3px 4px; font-size:0.75rem;">
                        <option value="">-- Select --</option>
                        <option value="OK">OK</option>
                        <option value="Refill Required">Refill Required</option>
                        <option value="Expired">Expired</option>
                      </select>
                    </td>
                    <td style="padding:4px; border-bottom:1px solid #e2e8f0;"><input type="text" class="form-input fa-rem" style="width:100%; padding:3px 5px; font-size:0.75rem;" value="" /></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>

        <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Compliance Status *</label>
            <select id="modal-fa-status" class="form-select" style="width:100%; font-size:0.85rem;" required>
              <option value="">-- Select --</option>
              <option value="Compliant">Compliant</option>
              <option value="Refill Required">Refill Required</option>
            </select>
          </div>
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Inspection Remarks</label>
            <input type="text" id="modal-fa-rem" class="form-input" style="width:100%; font-size:0.85rem;" value="" />
          </div>
        </div>
      `;
    }

    root.innerHTML = `
      <div class="modal-backdrop" id="ehs-active-modal" style="position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(15,23,42,0.65); display:flex; align-items:center; justify-content:center; z-index:9999; padding:16px;">
        <div class="modal-content" style="background:#ffffff; border-radius:12px; width:100%; max-width:860px; max-height:92vh; overflow-y:auto; box-shadow:0 20px 25px -5px rgba(0,0,0,0.25);">
          <div style="padding:14px 20px; border-bottom:1px solid #e2e8f0; display:flex; justify-content:space-between; align-items:center; position:sticky; top:0; background:#ffffff; z-index:2;">
            <h4 style="margin:0; font-size:1.05rem; color:#0f172a; font-weight:700;">${modalTitle}</h4>
            <button id="modal-close-btn" type="button" style="border:none; background:transparent; font-size:1.3rem; color:#64748b; cursor:pointer; line-height:1;">✕</button>
          </div>
          <form id="ehs-entry-form" style="padding:20px;">
            ${formFieldsHtml}
            <div style="display:flex; justify-content:flex-end; gap:10px; margin-top:20px; padding-top:14px; border-top:1px solid #e2e8f0;">
              <button type="button" id="modal-cancel-btn" class="btn btn-outline" style="font-size:0.85rem;">Cancel</button>
              <button type="submit" class="btn btn-primary" style="background:#059669; border-color:#059669; font-size:0.85rem; font-weight:700;">
                ✓ Save Entry
              </button>
            </div>
          </form>
        </div>
      </div>
    `;

    const close = () => { root.innerHTML = ''; };
    document.getElementById('modal-close-btn')?.addEventListener('click', close);
    document.getElementById('modal-cancel-btn')?.addEventListener('click', close);

    // Dynamic row handlers for Induction & Screening
    if (subtab === 'induction') {
      const attBody = document.getElementById('modal-ind-att-body');
      const renumber = () => {
        attBody?.querySelectorAll('.ind-att-row').forEach((tr, i) => {
          if (tr.firstElementChild) tr.firstElementChild.textContent = String(i + 1);
        });
      };
      attBody?.addEventListener('click', (e) => {
        if (e.target.classList.contains('btn-rm-row')) {
          e.target.closest('tr')?.remove();
          renumber();
        }
      });
      document.getElementById('btn-ind-add-row')?.addEventListener('click', () => {
        if (!attBody) return;
        const nextNo = attBody.querySelectorAll('.ind-att-row').length + 1;
        const tr = document.createElement('tr');
        tr.className = 'ind-att-row';
        tr.innerHTML = `
          <td style="padding:4px; text-align:center;">${nextNo}</td>
          <td style="padding:4px;"><input type="text" class="form-input ind-name" style="width:100%; padding:4px 6px; font-size:0.78rem;" value="" /></td>
          <td style="padding:4px;"><input type="text" class="form-input ind-agesex" style="width:100%; padding:4px 6px; font-size:0.78rem;" value="" /></td>
          <td style="padding:4px;"><input type="text" class="form-input ind-desig" style="width:100%; padding:4px 6px; font-size:0.78rem;" value="" /></td>
          <td style="padding:4px;"><input type="text" class="form-input ind-org" style="width:100%; padding:4px 6px; font-size:0.78rem;" value="" /></td>
          <td style="padding:4px;"><input type="text" class="form-input ind-sig" style="width:100%; padding:4px 6px; font-size:0.78rem;" value="" /></td>
          <td style="padding:4px; text-align:center;"><button type="button" class="btn-rm-row" style="border:none; background:transparent; color:#dc2626; cursor:pointer;">✕</button></td>
        `;
        attBody.appendChild(tr);
      });
    } else if (subtab === 'screening') {
      document.getElementById('btn-scr-add-edu')?.addEventListener('click', () => {
        const tb = document.getElementById('modal-scr-edu-body');
        if (!tb) return;
        const tr = document.createElement('tr');
        tr.className = 'scr-edu-row';
        tr.innerHTML = `
          <td style="padding:3px;"><input type="text" class="form-input edu-exam" style="width:100%; padding:3px 6px; font-size:0.76rem;" value="" /></td>
          <td style="padding:3px;"><input type="text" class="form-input edu-year" style="width:100%; padding:3px 6px; font-size:0.76rem;" value="" /></td>
          <td style="padding:3px;"><input type="text" class="form-input edu-board" style="width:100%; padding:3px 6px; font-size:0.76rem;" value="" /></td>
        `;
        tb.appendChild(tr);
      });
      document.getElementById('btn-scr-add-exp')?.addEventListener('click', () => {
        const tb = document.getElementById('modal-scr-exp-body');
        if (!tb) return;
        const tr = document.createElement('tr');
        tr.className = 'scr-exp-row';
        tr.innerHTML = `
          <td style="padding:3px;"><input type="text" class="form-input exp-org" style="width:100%; padding:3px 6px; font-size:0.76rem;" value="" /></td>
          <td style="padding:3px;"><input type="text" class="form-input exp-site" style="width:100%; padding:3px 6px; font-size:0.76rem;" value="" /></td>
          <td style="padding:3px;"><input type="text" class="form-input exp-cat" style="width:100%; padding:3px 6px; font-size:0.76rem;" value="" /></td>
          <td style="padding:3px;"><input type="text" class="form-input exp-period" style="width:100%; padding:3px 6px; font-size:0.76rem;" value="" /></td>
          <td style="padding:3px;"><input type="text" class="form-input exp-salary" style="width:100%; padding:3px 6px; font-size:0.76rem;" value="" /></td>
        `;
        tb.appendChild(tr);
      });
    }

    // Handle optional near miss photo file reading
    let nearMissPhotoDataUrl = '';
    if (subtab === 'near_miss') {
      document.getElementById('modal-nm-photo')?.addEventListener('change', (e) => {
        const f = e.target.files && e.target.files[0];
        if (!f) { nearMissPhotoDataUrl = ''; return; }
        const reader = new FileReader();
        reader.onload = () => { nearMissPhotoDataUrl = reader.result || ''; };
        reader.readAsDataURL(f);
      });
    }

    // Form Submit
    document.getElementById('ehs-entry-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      let payload = { subtab, branch: scopedBranch };

      const getChecked = (sel) => Array.from(document.querySelectorAll(`${sel} input[type="checkbox"]:checked`)).map(c => c.value);

      if (subtab === 'induction') {
        const attendees = Array.from(document.querySelectorAll('#modal-ind-att-body .ind-att-row')).map((tr, i) => ({
          s_no: i + 1,
          name: tr.querySelector('.ind-name')?.value?.trim() || '',
          age_sex: tr.querySelector('.ind-agesex')?.value?.trim() || '',
          designation: tr.querySelector('.ind-desig')?.value?.trim() || '',
          organization: tr.querySelector('.ind-org')?.value?.trim() || '',
          signature: tr.querySelector('.ind-sig')?.value?.trim() || ''
        })).filter(a => a.name || a.age_sex || a.designation || a.organization || a.signature);

        payload.project_name = document.getElementById('modal-ind-proj')?.value?.trim() || '';
        payload.record_date = document.getElementById('modal-ind-date')?.value || '';
        payload.training_time = document.getElementById('modal-ind-time')?.value || '';
        payload.topics_covered = getChecked('#modal-ind-topics');
        payload.attendees = attendees;
        payload.total_inducted = document.getElementById('modal-ind-total')?.value || '';
        payload.cumulative_inducted = document.getElementById('modal-ind-cumul')?.value || '';
        payload.conducted_by_name = document.getElementById('modal-ind-by')?.value?.trim() || '';
        payload.conducted_by_signature = document.getElementById('modal-ind-sig')?.value?.trim() || '';
      } else if (subtab === 'screening') {
        const education = Array.from(document.querySelectorAll('#modal-scr-edu-body .scr-edu-row')).map(tr => ({
          exam: tr.querySelector('.edu-exam')?.value?.trim() || '',
          year: tr.querySelector('.edu-year')?.value?.trim() || '',
          board: tr.querySelector('.edu-board')?.value?.trim() || ''
        })).filter(x => x.exam || x.year || x.board);

        const experience = Array.from(document.querySelectorAll('#modal-scr-exp-body .scr-exp-row')).map((tr, i) => ({
          sno: i + 1,
          org: tr.querySelector('.exp-org')?.value?.trim() || '',
          site: tr.querySelector('.exp-site')?.value?.trim() || '',
          category: tr.querySelector('.exp-cat')?.value?.trim() || '',
          period: tr.querySelector('.exp-period')?.value?.trim() || '',
          salary: tr.querySelector('.exp-salary')?.value?.trim() || ''
        })).filter(x => x.org || x.site || x.category || x.period || x.salary);

        payload.worker_id = document.getElementById('modal-scr-id')?.value?.trim() || '';
        payload.record_date = document.getElementById('modal-scr-date')?.value || '';
        payload.contractor_name = document.getElementById('modal-scr-contractor')?.value?.trim() || '';
        payload.worker_name = document.getElementById('modal-scr-name')?.value?.trim() || '';
        payload.father_husband_name = document.getElementById('modal-scr-father')?.value?.trim() || '';
        payload.permanent_address = document.getElementById('modal-scr-perm-addr')?.value?.trim() || '';
        payload.present_address = document.getElementById('modal-scr-pres-addr')?.value?.trim() || '';
        payload.dob = document.getElementById('modal-scr-dob')?.value || '';
        payload.sex = document.getElementById('modal-scr-sex')?.value || '';
        payload.age = document.getElementById('modal-scr-age')?.value || '';
        payload.marital_status = document.getElementById('modal-scr-marital')?.value || '';
        payload.num_children = document.getElementById('modal-scr-children')?.value || '';
        payload.mother_tongue = document.getElementById('modal-scr-tongue')?.value?.trim() || '';
        payload.other_languages = document.getElementById('modal-scr-langs')?.value?.trim() || '';
        payload.emergency_contact = document.getElementById('modal-scr-contact')?.value?.trim() || '';
        payload.id_mark = document.getElementById('modal-scr-idmark')?.value?.trim() || '';
        payload.vision = document.getElementById('modal-scr-vision')?.value || '';
        payload.vision_problem = document.getElementById('modal-scr-vision-prob')?.value?.trim() || '';
        payload.health = document.getElementById('modal-scr-health')?.value || '';
        payload.weight_kg = document.getElementById('modal-scr-weight')?.value || '';
        payload.height_cm = document.getElementById('modal-scr-height')?.value || '';
        payload.blood_group = document.getElementById('modal-scr-blood')?.value?.trim() || '';
        payload.education = education;
        payload.experience = experience;
        payload.worker_signature = document.getElementById('modal-scr-w-sig')?.value?.trim() || '';
        payload.contractor_signature = document.getElementById('modal-scr-c-sig')?.value?.trim() || '';
        payload.verification_status = document.getElementById('modal-scr-verif')?.value || '';
        payload.suitability = document.getElementById('modal-scr-role')?.value?.trim() || '';
        payload.site_in_charge = document.getElementById('modal-scr-site-eng')?.value?.trim() || '';
        payload.safety_officer = document.getElementById('modal-scr-safety-off')?.value?.trim() || '';
      } else if (subtab === 'near_miss') {
        payload.incident_description = document.getElementById('modal-nm-desc')?.value?.trim() || '';
        payload.photograph_data_url = nearMissPhotoDataUrl;
        payload.near_miss_location = document.getElementById('modal-nm-loc')?.value?.trim() || '';
        payload.root_cause = document.getElementById('modal-nm-root')?.value?.trim() || '';
        payload.corrective_measure = document.getElementById('modal-nm-action')?.value?.trim() || '';
        payload.employee_name = document.getElementById('modal-nm-emp')?.value?.trim() || '';
        payload.location = document.getElementById('modal-nm-emp-loc')?.value?.trim() || payload.near_miss_location;
        payload.record_date = document.getElementById('modal-nm-date')?.value || '';
        payload.supervisor_name = document.getElementById('modal-nm-sup')?.value?.trim() || '';
        payload.contact_info = document.getElementById('modal-nm-contact')?.value?.trim() || '';
      } else if (subtab === 'incident') {
        payload.incident_types = getChecked('#modal-inc-types');
        payload.severity_list = getChecked('#modal-inc-sevs');
        payload.severity = payload.severity_list[0] || '';
        payload.injured_person_name = document.getElementById('modal-inc-inj-name')?.value?.trim() || '';
        payload.injured_department = document.getElementById('modal-inc-inj-dept')?.value?.trim() || '';
        payload.injured_job_title = document.getElementById('modal-inc-inj-job')?.value?.trim() || '';
        payload.injured_supervisor = document.getElementById('modal-inc-inj-sup')?.value?.trim() || '';
        payload.witness_name = document.getElementById('modal-inc-wit-name')?.value?.trim() || '';
        payload.witness_department = document.getElementById('modal-inc-wit-dept')?.value?.trim() || '';
        payload.witness_job_title = document.getElementById('modal-inc-wit-job')?.value?.trim() || '';
        payload.witness_supervisor = document.getElementById('modal-inc-wit-sup')?.value?.trim() || '';
        payload.record_date = document.getElementById('modal-inc-date')?.value || '';
        payload.incident_time = document.getElementById('modal-inc-time')?.value || '';
        payload.location = document.getElementById('modal-inc-loc')?.value?.trim() || '';
        payload.onsite_investigation = document.getElementById('modal-inc-onsite')?.value || '';
        payload.date_investigated = document.getElementById('modal-inc-inv-date')?.value || '';
        payload.incident_description = document.getElementById('modal-inc-desc')?.value?.trim() || '';
        payload.first_aid_details = document.getElementById('modal-inc-fa')?.value?.trim() || '';
        payload.date_reported = document.getElementById('modal-inc-rep-date')?.value || '';
        payload.reported_by = document.getElementById('modal-inc-rep-by')?.value?.trim() || '';
        payload.reported_phone = document.getElementById('modal-inc-phone')?.value?.trim() || '';
        payload.returned_to_work = document.getElementById('modal-inc-ret')?.value || '';
        payload.expected_return_date = document.getElementById('modal-inc-ret-date')?.value || '';
        payload.lost_work_days = document.getElementById('modal-inc-days')?.value || '';
        payload.inv_tasks = getChecked('#modal-inc-inv-tasks');
        payload.inv_injuries = getChecked('#modal-inc-inv-injuries');
        payload.inv_body_parts = getChecked('#modal-inc-inv-body');
        payload.inv_sources = getChecked('#modal-inc-inv-sources');
        payload.inv_direct_causes = getChecked('#modal-inc-inv-direct');
        payload.inv_root_causes = getChecked('#modal-inc-inv-root');
      } else if (subtab === 'ppe') {
        payload.certifies_name = document.getElementById('modal-ppe-certname')?.value?.trim() || '';
        payload.department_contractor = document.getElementById('modal-ppe-dept')?.value?.trim() || '';
        payload.ppe_items = getChecked('#modal-ppe-checks');
        payload.any_other = document.getElementById('modal-ppe-other')?.value?.trim() || '';
        payload.condition_acknowledged = Boolean(document.getElementById('modal-ppe-ack')?.checked);
        payload.employee_name = document.getElementById('modal-ppe-empname')?.value?.trim() || payload.certifies_name;
        payload.employee_signature = document.getElementById('modal-ppe-sig')?.value?.trim() || '';
        payload.record_date = document.getElementById('modal-ppe-date')?.value || '';
      } else if (subtab === 'first_aid') {
        const itemsData = Array.from(document.querySelectorAll('#modal-fa-items-body .fa-item-row')).map(tr => ({
          sno: Number(tr.dataset.sno),
          avail_qty: tr.querySelector('.fa-avail')?.value?.trim() || '',
          status: tr.querySelector('.fa-status')?.value || '',
          remarks: tr.querySelector('.fa-rem')?.value?.trim() || ''
        }));
        payload.record_date = document.getElementById('modal-fa-date')?.value || '';
        payload.box_location = document.getElementById('modal-fa-loc')?.value?.trim() || '';
        payload.inspector_name = document.getElementById('modal-fa-by')?.value?.trim() || '';
        payload.first_aid_items = itemsData;
        payload.compliance_status = document.getElementById('modal-fa-status')?.value || '';
        payload.remarks = document.getElementById('modal-fa-rem')?.value?.trim() || '';
      }

      try {
        const sRes = await apiFetch('/ehs/records', {
          method: 'POST',
          body: JSON.stringify(payload)
        });
        if (sRes && sRes.ok) {
          showToast('Compliance record saved successfully!', 'success');
          close();
          loadSafetyRecordsTable();
          loadEhsMetrics();
        } else {
          const err = await sRes.json().catch(() => ({}));
          showToast(err.error || 'Failed to save record', 'error');
        }
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  // View Modal for Saved Safety Records (uses exact official format template populated with entered data)
  /** Export a viewed EH&S formatted sheet as PDF (via html2pdf) with standalone HTML fallback if offline. */
  async function downloadEhsFormattedSheet(containerEl, filenameBase, title, orientation = 'portrait') {
    if (!containerEl) return;
    const safeName = String(filenameBase || 'ehs-record').replace(/[^a-zA-Z0-9._-]+/g, '_');

    if (typeof html2pdf === 'function') {
      try {
        showToast(`Preparing PDF for ${title || safeName}...`, 'info');
        await html2pdf()
          .set({
            margin: 8,
            filename: `${safeName}.pdf`,
            image: { type: 'jpeg', quality: 0.98 },
            html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff', windowWidth: containerEl.scrollWidth || 900 },
            jsPDF: { unit: 'mm', format: 'a4', orientation }
          })
          .from(containerEl)
          .save();
        return;
      } catch (err) {
        console.warn('html2pdf export fallback:', err);
      }
    }

    const htmlDoc = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>${escapeHtml(title || safeName)}</title>
  <style>
    @page { size: A4 ${orientation}; margin: 10mm; }
    body { margin: 0; padding: 16px; font-family: Arial, sans-serif; background: #ffffff; color: #0f172a; }
    @media print { body { padding: 0; } }
  </style>
</head>
<body>${containerEl.innerHTML}</body>
</html>`;
    const blob = new Blob([htmlDoc], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${safeName}.html`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(`Downloaded ${safeName}.html`, 'success');
  }

  function openViewSafetyModal(rec) {
    const root = document.getElementById('ehs-modal-root');
    if (!root) return;

    const subMeta = EHS_SAFETY_SUBTABS.find(s => s.id === rec.subtab) || { label: rec.subtab, docNo: '' };

    root.innerHTML = `
      <div class="modal-backdrop" id="ehs-view-modal" style="position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(15,23,42,0.65); display:flex; align-items:center; justify-content:center; z-index:9999; padding:16px;">
        <div class="modal-content" style="background:#ffffff; border-radius:12px; width:100%; max-width:900px; max-height:92vh; overflow-y:auto; box-shadow:0 20px 25px -5px rgba(0,0,0,0.25);">
          <div style="padding:14px 20px; border-bottom:1px solid #e2e8f0; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; position:sticky; top:0; background:#ffffff; z-index:2;">
            <div>
              <h4 style="margin:0; font-size:1.05rem; color:#0f172a; font-weight:700;">${escapeHtml(rec.record_no || 'Record Details')} • ${escapeHtml(subMeta.label)}</h4>
              <div style="font-size:0.75rem; color:#64748b;">Logged by: ${escapeHtml(rec.created_by || '—')} • Mode: ${rec.entry_mode === 'upload' ? 'Uploaded Document' : 'Software Entry'}</div>
            </div>
            <div style="display:flex; align-items:center; gap:8px;">
              <button id="safety-view-download-btn" type="button" class="btn btn-primary btn-sm" style="background:#4f46e5; border-color:#4f46e5; display:inline-flex; align-items:center; gap:6px; font-weight:600;">
                <span>📥</span> Download
              </button>
              <button id="view-close-btn" type="button" style="border:none; background:transparent; font-size:1.3rem; color:#64748b; cursor:pointer;">✕</button>
            </div>
          </div>

          <div style="padding:20px; background:#f1f5f9;">
            <div id="ehs-safety-view-preview">
              ${buildOfficialFormatHtml(rec.subtab, rec)}
            </div>

            ${rec.attachment_url ? `
              <div style="margin-top:16px; padding:12px; background:#eff6ff; border:1px solid #bfdbfe; border-radius:8px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
                <div style="display:flex; align-items:center; gap:8px;">
                  <span style="font-size:1.2rem;">📎</span>
                  <div>
                    <strong style="font-size:0.83rem; color:#1e40af;">Uploaded Original Document:</strong>
                    <div style="font-size:0.75rem; color:#64748b;">${escapeHtml(rec.original_filename || 'Uploaded Document')}</div>
                  </div>
                </div>
                <a href="${rec.attachment_url}" target="_blank" download="${escapeHtml(rec.original_filename || 'Attachment')}" class="btn btn-primary btn-sm" style="font-size:0.78rem; text-decoration:none; background:#2563eb; border-color:#2563eb;">
                  📥 Download Attachment
                </a>
              </div>
            ` : ''}

            <div style="display:flex; justify-content:flex-end; margin-top:16px;">
              <button id="view-dismiss-btn" type="button" class="btn btn-outline" style="font-size:0.85rem; background:#ffffff;">Close</button>
            </div>
          </div>
        </div>
      </div>
    `;

    const close = () => { root.innerHTML = ''; };
    document.getElementById('view-close-btn')?.addEventListener('click', close);
    document.getElementById('view-dismiss-btn')?.addEventListener('click', close);
    document.getElementById('safety-view-download-btn')?.addEventListener('click', () => {
      downloadEhsFormattedSheet(
        document.getElementById('ehs-safety-view-preview'),
        `${rec.record_no || 'safety-record'}_${rec.subtab || ''}`,
        `${rec.record_no || 'Record'} - ${subMeta.label}`,
        'portrait'
      );
    });
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // VIEW 2: HSE COMPLIANCE (CHECKLIST DROPDOWN VIEW — ALL 11 OFFICIAL FORMATS)
  // ═══════════════════════════════════════════════════════════════════════════
  const HSE_MONTH_COLS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  const HSE_WEEK_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

  const HSE_CHECKLIST_SCHEMAS = {
    hse_grinding: {
      mode: 'monthly_grid',
      title: 'INSPECTION CHECKLIST — PORTABLE GRINDING MACHINE',
      docNo: 'Doc. No. F06, Version 0',
      periodicity: 'MONTHLY / QUARTERLY',
      serialLabel: 'TOOL SERIAL NUMBER',
      footerMode: 'inspected_and_sig',
      note: 'NOTE: * I hereby declare that above tool is certified after verifying all the inspection check points. Note: ☑ = Ok, ☒ = Action Needed, Any points on the above come under the category of "Action needed" to be removed from service Immediately.',
      points: [
        'Fore handle without damage.',
        'Wheel guard (covering 3/4th area).',
        'Grinding wheel without any crack & test certificates.',
        'Rears handle without any damage.',
        'Presence of Cord strain reliever (glands).',
        'Trigger switch without damage.',
        'Presence of Switch lock.',
        'Electric wire without cuts and joints.'
      ]
    },
    hse_drilling: {
      mode: 'monthly_grid',
      title: 'INSPECTION CHECKLIST — PORTABLE DRILLING MACHINE',
      docNo: 'Doc. No. F07, Version 0',
      periodicity: 'MONTHLY / QUARTERLY',
      serialLabel: 'TOOL SERIAL NUMBER',
      footerMode: 'sig_only',
      note: 'NOTE: * I hereby declare that above tool is certified after verifying all the inspection check points. (Page 1 of 2)',
      points: [
        'Equipment should be double insulated. (written in the machine body)',
        'Equipment should be free from any defect like broken Handel, broken parts etc.',
        'Wire should be free from any defect.',
        'Industrial plug top should be present.',
        'Drilling Bit should be in good condition.',
        'Presence of drilling bit holder',
        'Condition and presence of the switch'
      ]
    },
    hse_cutting: {
      mode: 'monthly_grid',
      title: 'INSPECTION CHECKLIST — CUTTING MACHINE',
      docNo: 'Doc. No. F08, Version 0',
      periodicity: 'MONTHLY / QUARTERLY',
      serialLabel: 'TOOL SERIAL NUMBER',
      footerMode: 'sig_only',
      note: 'NOTE: * I hereby declare that above tool is certified after verifying all the inspection check points. (Page 1 of 2)',
      points: [
        'ON/OFF switch functional without defects',
        'Transport safety lock without damage',
        'Wire without cuts & No taped joints',
        'Retracting blade Guard moving freely',
        'Screw lock for angle stop working',
        'Quick release button without damage',
        'Damage free transport Handle',
        'Presence of Blade Guard',
        'Damage free spindle Handle',
        'Damage free tool arm',
        'Cutting wheel matching to specifications'
      ]
    },
    hse_harness: {
      mode: 'monthly_grid',
      title: 'INSPECTION CHECKLIST — FULL BODY HARNESS',
      docNo: 'FBH Standard',
      periodicity: 'MONTHLY',
      serialLabel: 'FBH SERIAL NUMBER',
      footerMode: 'sig_only',
      note: 'NOTE: * I hereby declare that above PPE is certified after verifying all the inspection check points. Note: ☑ = Ok, ☒ = Action Needed, Any points on the above come under the category of "Action needed" to be removed from service Immediately. (Page 1 of 2)',
      points: [
        'Leg Straps, Chest Straps & Back straps are free from defect like cuts, broken fibers, frayed edges etc.',
        'D Ring is free of excessive wear, pits, cracks and pivot freely',
        'Self-locking snap hook is in good condition',
        'Shock absorber is in good condition',
        'Lanyard is free from defect like cuts, broken fibers, frayed edges etc.'
      ]
    },
    hse_gss: {
      mode: 'gss_weekly',
      title: 'GAS SUPPRESSION SYSTEM — PRESTART INSPECTION CHECKLIST',
      docNo: 'Doc. No. F13, Version 0',
      sections: [
        {
          heading: 'A. Work Activities (Cylinder)',
          items: [
            '1. Employees shall never transport cylinders without approved valve assembly protection (i.e. protective caps, transport cap, discharge and actuation port cap, locking pins, metal sleeving)',
            '2. Employees shall never remove the protection cap(s) or locking pin before a cylinder is secured',
            '3. Cylinders should never be unsecured',
            '4. No work is undertaken on suppression system unless the means for activation has been rendered safe, and any stored hazardous pressure in the manifold or distribution and or actuation pipe-work has been safely discharged.',
            '5. There are no cylinders which have signs of damage, corrosion and or have exceeded there next required hydrostatic test date',
            '6. Employees have a permit to work on systems and or clear detailed safety control method in place.',
            '7. Employees working with valves or regulators are suitable trained and competent / licensed to do so and a permit to work and or risk assessment for the task is in place',
            '8. Employees store cylinders in a defined ventilated compressed gas cylinder storage area.',
            '9. Transportation of cylinders are undertaken with the cylinder(s) appropriately secured and fitted with approved valve assembly protection.',
            '10. Vehicles used for transportation of cylinders are suitable for the load and possess sufficient means of securing the cylinders',
            '11. Personnel transporting cylinders are suitably trained in the safe handling and transportation of compressed gas and have the appropriate mechanical aids to transport them safely.'
          ]
        },
        {
          heading: '2. Working at Height',
          items: [
            '1. Scaffolding/ Ladders available as per standard / suitable to work',
            '2. Safety harness available as per standard'
          ]
        },
        {
          heading: '3. Electrical / Control of Haz Energy',
          items: [
            '1. GFCI available for each portable tools (10 mA trip level or less)',
            '2. All portable tools (Powered / Non-Powered) inspected & in good condition',
            '3. All extension / other electrical cables with plug top / No Taped Joints'
          ]
        },
        {
          heading: '4. General / PPE / Tools',
          items: [
            '1. PPE / Tool Kit available as per standard & in good condition',
            '2. First Aid box available with necessary contents',
            '3. (ICE) In case of emergency contact details known to all'
          ]
        },
        {
          heading: '5. Communication / Training',
          items: [
            '1. Trained personnel performing activity / Tool box carried out daily',
            '2. Recent EH&S Communication / Incident Awareness'
          ]
        }
      ]
    },
    hse_toolbox: {
      mode: 'toolbox',
      title: 'EH&S Toolbox Talk',
      docNo: 'Doc. No. F27, Version 0'
    },
    hse_fire_extinguisher: {
      mode: 'fire_extinguisher',
      title: 'CHECK LIST FOR FIRE EXTINGUISHER',
      docNo: 'Standard Plant Checklist',
      items: [
        'Condition of the extinguisher (Clean and Tidy)',
        'Is the extinguisher corroded',
        'Safety pin is in locking position',
        'Condition of discharge nozzle (any blockage / damage)',
        'Condition of hose (any leakage / broken)',
        'Weight of the extinguisher (Should be match with actual weight written in the body)',
        'Availability of visual board.',
        'All the indicator gauges (where fitted) in green segment (not to be red)',
        'Extinguisher is expired or refilled before refilled date',
        'Others'
      ]
    },
    hse_gas_cutting: {
      mode: 'gas_cutting',
      title: 'Inspection Checklist for Gas Cutting Equipment Set',
      docNo: 'Standard Plant Checklist',
      items: [
        'Cylinder should be kept in trolley.',
        'Always keep in upright position.',
        'Properly secured.',
        'Valve protection cap.',
        'Regulator should be free from any defect.',
        'Pressure gauge should be in proper condition.',
        'Provide flash back arrestor.',
        'Provide industrial clip.',
        'Hose condition should be good with colour coded.',
        'Joint should be firm and free from defect, e.g., oily, rust & leakage, etc.',
        'Torch should be in good condition.',
        'Use proper PPEs for the Job, e.g., Leather hand gloves & safety goggles, etc.',
        'Keep fire extinguisher at working place.',
        'Provide booth, made by fire retardant material (if required).',
        'Work carried out by competent person.'
      ]
    },
    hse_ladder: {
      mode: 'ladder',
      title: 'Ladder inspection checklist',
      docNo: 'Standard Plant Checklist',
      sections: [
        {
          heading: 'General',
          items: [
            'Loose steps or rungs (considered loose if they can be moved at all with the hand)?',
            'Loose nails, screws, bolts, or other metal parts?',
            'Cracked, spilt, or broken uprights, braces, or rungs?',
            'Slivers on uprights, rungs, or steps?',
            'Damaged or worn non-slip bases?'
          ]
        },
        {
          heading: 'Step ladders',
          items: [
            'Wobbly (from side strain)?',
            'Loose or bent hinge spreaders?',
            'Stop on hinge spreaders broken?',
            'Loose hinges?',
            'Broken, split, or worn steps?'
          ]
        },
        {
          heading: 'Extension ladders',
          items: [
            'Loose, broken, or missing extension locks?',
            'Defective locks that do not seat properly while extended?'
          ]
        }
      ]
    },
    hse_db: {
      mode: 'db_box',
      title: 'CHECKLIST FOR INSPECTION OF DISTRIBUTION BOX',
      docNo: 'FORMAT, LEAFLET & TAG • PW-HS-FLT-02',
      leftItems: [
        { sn: 'a.', label: 'Is Double Earth Conductor is Continued up to DB / SDB?' },
        { sn: 'b.', label: "Whether DB's and Extension Boards are Protected from Rain / Water.?" },
        { sn: 'c.', label: 'Is there any Over Loading of DB / SDB?' },
        { sn: 'd.', label: 'Are Correct CB , MCB and Fuses are Given to Main DB and SDB?' },
        { sn: 'e.', label: 'Are All Connection being Made with Glanding System?' },
        { sn: 'f.', label: "Whether all DB's and SDB's are with Door and under LOTO.?" },
        { sn: 'g.', label: 'Good housekeeping is maintained in and around the area of DB.?' },
        { sn: 'h.', label: "Whether All DB's are kept on Dry and Clean Floor with Rubber Mat In Front.?" },
        { sn: 'i.', label: "Clear Access and Egress available for ALL DB's.?" }
      ],
      rightItems: [
        { sn: 'j.', label: 'Fire Extinguisher is Present Beside Every DB and They are Marked with Caution, Danger, Voltage Etc. Signs.?' },
        { sn: 'k.', label: 'Whether DB is Marked with Identification Number and All Details are Available with DB?' },
        { sn: 'l.', label: 'Name of Authorized Electrician with Contact Number is Mentioned In DB?' },
        { sn: 'm.', label: 'All The inlet and Outlet for Connection from DB is Intact and in Good Condition.?' },
        { sn: 'n.', label: 'Adequate lighting provided for night work around DB?' },
        { sn: 'o.', label: 'All Electrical Connections are Routed Through RCCB or ELCB.?' },
        { sn: 'p.', label: 'No Loose Electrical Wire or Cable Connection?' },
        { sn: 'q.', label: 'Other……?' }
      ]
    },
    hse_chemical: {
      mode: 'chemical',
      title: 'CHEMICAL STORAGE INSPECTION CHECKLIST',
      docNo: 'Chemical Storage Standard',
      items: [
        'Are the storage area in safe order?',
        'Is the storage area clean and orderly?',
        'Are all storage area entrances and exits clear and free of obstructions?',
        'Is the storage area free of roof leaks and storm water run-on?',
        'Is there a binder with an MSDS for every hazardous chemical stored in the room on or near the door of the room?',
        'Is the storage area free of any unauthorized signs, labels, stickers, or other markings?',
        'Is the room free of tools, personal items, and combustible materials?',
        'Are those chemicals placed in front which are about to expire (self-life expiration)?',
        'Are drip pans located under dispensing faucets and valves?',
        'Are the contents of each container in the storage area clearly marked on the container?',
        'Provision of sufficient ventilations in the area provided?',
        'Are the provision of adequate fire-fighting equipment available near storage area?'
      ]
    }
  };

  // Build Exact Official Format HTML for any of the 11 HSE Checklists (blank when chk===null, filled when chk!=null)
  function buildOfficialHseFormatHtml(chkType, chk) {
    const schema = HSE_CHECKLIST_SCHEMAS[chkType];
    if (!schema) return '';

    const isNpSnapshot = Boolean(chk && (chk._viewPeriodStatus === 'NP' || chk.compliance_status === 'NP'));
    const npBannerReason = chk && (chk._viewNpReason || chk.np_reason || '');
    const npBannerHtml = isNpSnapshot ? `
      <div style="background:#fef2f2; border:1.5px solid #ef4444; border-radius:6px; padding:9px 12px; margin-bottom:12px; color:#991b1b; font-size:0.79rem;">
        <div style="font-weight:800;">🚫 MARKED NP (NOT PERFORMED) — All Checkpoints Marked NP${chk._viewPeriodLabel ? ` (${escapeHtml(chk._viewPeriodLabel)})` : ''}</div>
        ${npBannerReason ? `<div style="margin-top:3px;"><strong>Reason:</strong> ${escapeHtml(npBannerReason)}${chk._viewNpBy ? ` • Logged by ${escapeHtml(chk._viewNpBy)}` : ''}</div>` : ''}
      </div>
    ` : '';

    const val = (v) => (chk && v !== undefined && v !== null && String(v).trim() !== '')
      ? `<span style="color:#0f172a; font-weight:700;">${escapeHtml(String(v))}</span>`
      : `<span style="color:#94a3b8;">________________</span>`;
    const cellVal = (v) => (chk && v !== undefined && v !== null && String(v).trim() !== '')
      ? `<span style="color:#0f172a; font-weight:600;">${escapeHtml(String(v))}</span>`
      : '&nbsp;';
    const markBox = (symbol, active, color = '#059669') => `
      <span style="display:inline-flex; align-items:center; justify-content:center; width:16px; height:16px; border:1.5px solid #334155; border-radius:2px; font-size:11px; font-weight:800; background:${active ? '#ecfdf5' : '#ffffff'}; color:${active ? color : 'transparent'};">${active ? symbol : ''}</span>`;
    const chkInline = (checked, label) => `
      <span style="display:inline-flex; align-items:center; gap:5px; margin-right:14px; font-size:0.79rem;">
        <span style="display:inline-block; width:14px; height:14px; line-height:13px; text-align:center; border:1.5px solid #334155; border-radius:2px; font-size:11px; font-weight:700; background:${checked ? '#eef2ff' : '#ffffff'}; color:${checked ? '#4338ca' : 'transparent'};">${checked ? '✓' : ''}</span>
        <span style="color:#0f172a; font-weight:${checked ? '700' : '500'};">${escapeHtml(label)}</span>
      </span>`;

    // Mode 1: Monthly Grid (Grinding F06, Drilling F07, Cutting F08, Full Body Harness)
    if (schema.mode === 'monthly_grid') {
      const gridMarks = (chk && chk.grid_marks && typeof chk.grid_marks === 'object') ? chk.grid_marks : {};
      const monthLogged = chk && chk.month_inspected ? chk.month_inspected : '';
      const responses = (chk && Array.isArray(chk.point_responses)) ? chk.point_responses : [];
      const npPeriodsObj = (chk && chk.np_periods && typeof chk.np_periods === 'object') ? chk.np_periods : {};
      const npEntries = Object.values(npPeriodsObj);

      return `
        <div style="background:#ffffff; border:1.5px solid #1e293b; padding:18px; border-radius:6px; font-family:'Segoe UI', sans-serif; color:#0f172a; font-size:0.78rem;">
          <table style="width:100%; border-collapse:collapse; margin-bottom:10px;">
            <tr>
              <td colspan="14" style="border:1px solid #334155; padding:8px; text-align:center; background:#f8fafc;">
                <div style="font-size:0.72rem; font-weight:700; color:#475569;">${escapeHtml(schema.docNo)}</div>
                <div style="font-size:1.02rem; font-weight:800; text-transform:uppercase;">${escapeHtml(schema.title)}${chk && chk.cycle_year ? ` (${escapeHtml(chk.cycle_year)})` : ''}</div>
              </td>
            </tr>
            <tr>
              <td colspan="7" style="border:1px solid #334155; padding:6px;">
                <strong>${escapeHtml(schema.serialLabel)}:</strong> ${val(chk && chk.tool_serial)}
              </td>
              <td colspan="7" style="border:1px solid #334155; padding:6px;">
                <strong>PROJECT NAME:</strong> ${val(chk && (chk.project_name || chk.location))}
              </td>
            </tr>
            <tr>
              <td colspan="7" style="border:1px solid #334155; padding:6px;">
                <strong>DATE OF INSPECTION:</strong> ${val(chk && ehsFormatDisplayDate(chk.inspection_date))}
              </td>
              <td colspan="7" style="border:1px solid #334155; padding:6px;">
                <strong>PERIODICITY:</strong> ${escapeHtml(schema.periodicity)}
              </td>
            </tr>
            <tr style="background:#f1f5f9; font-weight:800; text-align:center;">
              <th style="border:1px solid #334155; padding:5px; width:36px;">S.NO</th>
              <th style="border:1px solid #334155; padding:5px; text-align:left; min-width:210px;">CHECK POINTS</th>
              ${HSE_MONTH_COLS.map(m => `<th style="border:1px solid #334155; padding:4px; width:30px; font-size:0.7rem;">${m}</th>`).join('')}
            </tr>
            ${schema.points.map((pt, idx) => `
              <tr>
                <td style="border:1px solid #334155; padding:5px; text-align:center; font-weight:700;">${idx + 1}</td>
                <td style="border:1px solid #334155; padding:5px;">${escapeHtml(pt)}</td>
                ${HSE_MONTH_COLS.map(m => {
                  const rowMap = gridMarks[idx] || {};
                  const status = rowMap[m] || (monthLogged === m ? (responses[idx] || '') : '');
                  let cellHtml = '&nbsp;';
                  if (status === 'OK') cellHtml = `<span style="color:#059669; font-weight:800; font-size:0.95rem;" title="OK">☑</span>`;
                  else if (status === 'Action Needed') cellHtml = `<span style="color:#dc2626; font-weight:800; font-size:0.95rem;" title="Action Needed">☒</span>`;
                  else if (status === 'NP') cellHtml = `<span style="display:inline-block; background:#fee2e2; color:#991b1b; border:1px solid #fca5a5; border-radius:3px; padding:0 3px; font-weight:800; font-size:0.65rem;" title="Not Performed (NP)">NP</span>`;
                  return `<td style="border:1px solid #334155; padding:4px; text-align:center;">${cellHtml}</td>`;
                }).join('')}
              </tr>
            `).join('')}
            ${schema.footerMode === 'inspected_and_sig' ? `
              <tr>
                <td colspan="2" style="border:1px solid #334155; padding:6px; font-weight:700;">INSPECTED BY</td>
                <td colspan="12" style="border:1px solid #334155; padding:6px;">${cellVal(chk && chk.inspector_name)}</td>
              </tr>
              <tr>
                <td colspan="2" style="border:1px solid #334155; padding:6px; font-weight:700;">INSPECTOR SIGNATURE</td>
                <td colspan="12" style="border:1px solid #334155; padding:6px;">${cellVal(chk && (chk.inspector_signature || chk.inspector_name))}</td>
              </tr>
            ` : `
              <tr>
                <td colspan="2" style="border:1px solid #334155; padding:6px; font-weight:700;">Signature of Inspector</td>
                <td colspan="12" style="border:1px solid #334155; padding:6px;">${cellVal(chk && (chk.inspector_signature || chk.inspector_name))}</td>
              </tr>
            `}
            ${npEntries.length > 0 ? `
              <tr>
                <td colspan="14" style="border:1px solid #334155; padding:7px; background:#fef2f2; color:#991b1b; font-size:0.74rem; line-height:1.5;">
                  <strong>🚫 Not Performed (NP) Periods:</strong>
                  ${npEntries.map(np => `${escapeHtml(np.period_label || np.month_col || '')}: "${escapeHtml(np.reason || '')}"`).join(' &nbsp;|&nbsp; ')}
                </td>
              </tr>
            ` : ''}
            <tr>
              <td colspan="14" style="border:1px solid #334155; padding:7px; background:#f8fafc; font-size:0.73rem; line-height:1.5;">
                ${escapeHtml(schema.note)}
              </td>
            </tr>
          </table>
        </div>
      `;
    }

    // Mode 2: GSS Weekly Pre-start (F13) — Daily columns (Monday..Sunday) accumulated in one weekly sheet
    if (schema.mode === 'gss_weekly') {
      const respMap = (chk && chk.point_responses && typeof chk.point_responses === 'object') ? chk.point_responses : {};
      const dayResponses = (chk && chk.day_responses && typeof chk.day_responses === 'object') ? chk.day_responses : {};
      const selDay = chk && chk.day_of_week ? chk.day_of_week : '';
      const npPeriodsObj = (chk && chk.np_periods && typeof chk.np_periods === 'object') ? chk.np_periods : {};
      const npEntries = Object.values(npPeriodsObj);
      let globalIdx = 0;

      return `
        <div style="background:#ffffff; border:1.5px solid #1e293b; padding:16px; border-radius:6px; font-family:'Segoe UI', sans-serif; color:#0f172a; font-size:0.72rem; overflow-x:auto;">
          <table style="width:100%; border-collapse:collapse; min-width:740px;">
            <tr>
              <td colspan="22" style="border:1px solid #334155; padding:8px; text-align:center; background:#f8fafc;">
                <div style="font-size:0.95rem; font-weight:800;">${escapeHtml(schema.title)}${chk && chk.cycle_week ? ` (${escapeHtml(chk.cycle_week)})` : ''}</div>
                <div style="font-size:0.72rem; font-weight:700; color:#475569;">${escapeHtml(schema.docNo)}</div>
              </td>
            </tr>
            <tr>
              <td style="border:1px solid #334155; padding:5px;"><strong>Jobsite Name:</strong> ${val(chk && (chk.jobsite_name || chk.location))}</td>
              <td colspan="21" style="border:1px solid #334155; padding:5px;">
                <strong>Date:</strong> ${val(chk && ehsFormatDisplayDate(chk.inspection_date))} &nbsp;&nbsp;
                <strong>Day:</strong> ${val(chk && chk.day_of_week)} &nbsp;&nbsp;
                <strong>Activity On-going:</strong> ${val(chk && chk.activity_ongoing)} &nbsp;&nbsp;
                <strong>Inspected By:</strong> ${val(chk && chk.inspector_name)}
              </td>
            </tr>
            <tr style="background:#f1f5f9; font-weight:800; text-align:center;">
              <th rowspan="2" style="border:1px solid #334155; padding:5px; text-align:left; min-width:250px;">To be checked</th>
              ${HSE_WEEK_DAYS.map(d => `<th colspan="3" style="border:1px solid #334155; padding:3px; font-size:0.68rem;">${d}</th>`).join('')}
            </tr>
            <tr style="background:#f8fafc; font-weight:700; text-align:center; font-size:0.65rem;">
              ${HSE_WEEK_DAYS.map(() => `<th style="border:1px solid #334155; padding:2px;">Y</th><th style="border:1px solid #334155; padding:2px;">N</th><th style="border:1px solid #334155; padding:2px;">NA</th>`).join('')}
            </tr>
            ${schema.sections.map(sec => `
              <tr style="background:#e2e8f0; font-weight:800;">
                <td colspan="22" style="border:1px solid #334155; padding:5px;">${escapeHtml(sec.heading)}</td>
              </tr>
              ${sec.items.map(item => {
                const idx = globalIdx++;
                return `
                  <tr>
                    <td style="border:1px solid #334155; padding:4px 6px;">${escapeHtml(item)}</td>
                    ${HSE_WEEK_DAYS.map(d => {
                      const dRec = dayResponses[d] || null;
                      const dAns = dRec && dRec.point_responses
                        ? (dRec.point_responses[idx] || '')
                        : (selDay === d ? (respMap[idx] || '') : '');
                      const dayIsNp = Boolean(
                        (dRec && dRec.status === 'NP') ||
                        dAns === 'NP' ||
                        (!dRec && isNpSnapshot && (!selDay || selDay === d))
                      );
                      if (dayIsNp) {
                        return `<td colspan="3" style="border:1px solid #334155; padding:2px; text-align:center; font-weight:800; color:#991b1b; background:#fee2e2; font-size:0.7rem;">NP</td>`;
                      }
                      return `
                        <td style="border:1px solid #334155; padding:2px; text-align:center; font-weight:800; color:#059669;">${dAns === 'Y' ? '✓' : ''}</td>
                        <td style="border:1px solid #334155; padding:2px; text-align:center; font-weight:800; color:#dc2626;">${dAns === 'N' ? '✓' : ''}</td>
                        <td style="border:1px solid #334155; padding:2px; text-align:center; font-weight:800; color:#475569;">${dAns === 'NA' ? '✓' : ''}</td>
                      `;
                    }).join('')}
                  </tr>
                `;
              }).join('')}
            `).join('')}
            <tr>
              <td style="border:1px solid #334155; padding:6px; font-weight:700;">Signature</td>
              <td colspan="21" style="border:1px solid #334155; padding:6px;">${cellVal(chk && (chk.inspector_signature || chk.inspector_name))}</td>
            </tr>
            ${npEntries.length > 0 ? `
              <tr>
                <td colspan="22" style="border:1px solid #334155; padding:7px; background:#fef2f2; color:#991b1b; font-size:0.73rem; line-height:1.5;">
                  <strong>🚫 Not Performed (NP) Days:</strong>
                  ${npEntries.map(np => `${escapeHtml(np.period_label || np.day_name || '')}: "${escapeHtml(np.reason || '')}"`).join(' &nbsp;|&nbsp; ')}
                </td>
              </tr>
            ` : ''}
          </table>
        </div>
      `;
    }

    // Mode 3: Toolbox Talk (F27)
    if (schema.mode === 'toolbox') {
      const att = (chk && Array.isArray(chk.attendees) && chk.attendees.length > 0)
        ? chk.attendees
        : Array.from({ length: 15 }, (_, i) => ({ sno: i + 1, name: '', signature: '' }));

      return `
        <div style="background:#ffffff; border:1.5px solid #1e293b; padding:22px; border-radius:6px; font-family:'Segoe UI', sans-serif; color:#0f172a; font-size:0.84rem;">
          ${npBannerHtml}
          <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:2px solid #0f172a; padding-bottom:8px; margin-bottom:14px;">
            <span style="font-size:0.76rem; font-weight:700; color:#475569;">${escapeHtml(schema.docNo)}</span>
            <h3 style="margin:0; font-size:1.15rem; font-weight:800; text-transform:uppercase;">EH&amp;S Toolbox Talk</h3>
            <span></span>
          </div>
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; line-height:1.7; margin-bottom:14px;">
            <div><strong>Project Site Name:</strong> ${val(chk && (chk.project_name || chk.location))}</div>
            <div><strong>Date / Time:</strong> ${val(chk && [ehsFormatDisplayDate(chk.inspection_date), chk.training_time].filter(Boolean).join(' '))}</div>
            <div><strong>Topic:</strong> ${val(chk && chk.topic)}</div>
            <div><strong>Site Incharge / Safety Supervisor:</strong> ${val(chk && chk.inspector_name)}</div>
          </div>
          <table style="width:100%; border-collapse:collapse; font-size:0.82rem;">
            <thead>
              <tr style="background:#f1f5f9; font-weight:700;">
                <th style="border:1px solid #334155; padding:6px; width:70px;">Sl. / No.</th>
                <th style="border:1px solid #334155; padding:6px;">Name</th>
                <th style="border:1px solid #334155; padding:6px; width:200px;">Signature</th>
              </tr>
            </thead>
            <tbody>
              ${isNpSnapshot ? `
                <tr>
                  <td colspan="3" style="border:1px solid #334155; padding:10px; text-align:center; background:#fee2e2; color:#991b1b; font-weight:800;">
                    NP — Toolbox Talk Not Performed${npBannerReason ? ` (${escapeHtml(npBannerReason)})` : ''}
                  </td>
                </tr>
              ` : att.map((a, idx) => `
                <tr>
                  <td style="border:1px solid #334155; padding:5px; text-align:center;">${chk ? escapeHtml(a.sno || (idx + 1)) : (idx + 1)}</td>
                  <td style="border:1px solid #334155; padding:5px;">${cellVal(a.name)}</td>
                  <td style="border:1px solid #334155; padding:5px;">${cellVal(a.signature)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `;
    }

    // Mode 4: Fire Extinguisher (10 points x 1..15 units + dual signoff)
    if (schema.mode === 'fire_extinguisher') {
      const unitGrid = (chk && chk.unit_grid && typeof chk.unit_grid === 'object') ? chk.unit_grid : {};
      const unitsCount = Array.from({ length: 15 }, (_, i) => i + 1);

      return `
        <div style="background:#ffffff; border:1.5px solid #1e293b; padding:18px; border-radius:6px; font-family:'Segoe UI', sans-serif; color:#0f172a; font-size:0.78rem; overflow-x:auto;">
          ${npBannerHtml}
          <h3 style="text-align:center; margin:0 0 12px 0; font-size:1.05rem; font-weight:800; text-transform:uppercase;">CHECK LIST FOR FIRE EXTINGUISHER</h3>
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-bottom:12px; border:1px solid #334155; padding:8px; border-radius:4px;">
            <div><strong>Project Name:</strong> ${val(chk && chk.project_name)}</div>
            <div><strong>Floor:</strong> ${val(chk && chk.floor)}</div>
            <div><strong>Contractor Name:</strong> ${val(chk && chk.contractor_name)}</div>
            <div><strong>Fire Extinguisher type:</strong> ${val(chk && (chk.extinguisher_type || chk.tool_serial))}</div>
            <div><strong>Inspection Date:</strong> ${val(chk && ehsFormatDisplayDate(chk.inspection_date))}</div>
          </div>
          <table style="width:100%; border-collapse:collapse; min-width:740px;">
            <thead>
              <tr style="background:#f1f5f9; font-weight:800; text-align:center;">
                <th style="border:1px solid #334155; padding:5px; width:45px;">SL NO</th>
                <th style="border:1px solid #334155; padding:5px; text-align:left; min-width:230px;">DESCRIPTION</th>
                ${unitsCount.map(n => `<th style="border:1px solid #334155; padding:4px; width:24px;">${n}</th>`).join('')}
              </tr>
            </thead>
            <tbody>
              ${schema.items.map((desc, idx) => `
                <tr>
                  <td style="border:1px solid #334155; padding:5px; text-align:center; font-weight:700;">${idx + 1}</td>
                  <td style="border:1px solid #334155; padding:5px;">${escapeHtml(desc)}</td>
                  ${unitsCount.map(n => {
                    const rowMap = unitGrid[idx] || {};
                    const st = rowMap[n] || '';
                    let mark = '&nbsp;';
                    if (st === 'NP' || (isNpSnapshot && !st)) mark = `<span style="color:#991b1b; background:#fee2e2; font-weight:800; font-size:0.62rem; padding:0 2px; border-radius:2px;">NP</span>`;
                    else if (st === 'OK') mark = `<span style="color:#059669; font-weight:800;">✓</span>`;
                    else if (st === 'Not OK') mark = `<span style="color:#dc2626; font-weight:800;">✗</span>`;
                    else if (st === 'NA') mark = `<span style="color:#64748b; font-weight:700;">-</span>`;
                    return `<td style="border:1px solid #334155; padding:3px; text-align:center;">${mark}</td>`;
                  }).join('')}
                </tr>
              `).join('')}
            </tbody>
          </table>
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:14px; margin-top:14px;">
            <div style="border:1px solid #334155; padding:10px; border-radius:4px;">
              <div style="font-weight:800; margin-bottom:6px;">Checked by Contractor Safety Officer</div>
              <div><strong>Name:</strong> ${val(chk && (chk.contractor_officer_name || chk.inspector_name))}</div>
              <div><strong>Signature:</strong> ${val(chk && chk.contractor_officer_sig)}</div>
              <div><strong>Date:</strong> ${val(chk && ehsFormatDisplayDate(chk.contractor_officer_date))}</div>
            </div>
            <div style="border:1px solid #334155; padding:10px; border-radius:4px;">
              <div style="font-weight:800; margin-bottom:6px;">Checked by PMC / Client</div>
              <div><strong>Name:</strong> ${val(chk && chk.pmc_name)}</div>
              <div><strong>Signature:</strong> ${val(chk && chk.pmc_sig)}</div>
              <div><strong>Date:</strong> ${val(chk && ehsFormatDisplayDate(chk.pmc_date))}</div>
            </div>
          </div>
        </div>
      `;
    }

    // Mode 5: Gas Cutting Equipment Set
    if (schema.mode === 'gas_cutting') {
      const rowsData = (chk && Array.isArray(chk.point_rows)) ? chk.point_rows : [];
      const fitState = chk && chk.equipment_fit_status ? chk.equipment_fit_status : '';

      return `
        <div style="background:#ffffff; border:1.5px solid #1e293b; padding:20px; border-radius:6px; font-family:'Segoe UI', sans-serif; color:#0f172a; font-size:0.8rem;">
          ${npBannerHtml}
          <h3 style="text-align:center; margin:0 0 10px 0; font-size:1.05rem; font-weight:800; text-transform:uppercase;">Inspection Checklist for Gas Cutting Equipment Set</h3>
          <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:10px; margin-bottom:8px;">
            <div><strong>Project Name:</strong> ${val(chk && chk.project_name)}</div>
            <div><strong>Address:</strong> ${val(chk && chk.address)}</div>
            <div><strong>Date:</strong> ${val(chk && ehsFormatDisplayDate(chk.inspection_date))}</div>
          </div>
          <div style="border:1px solid #334155; padding:6px 10px; font-weight:700; background:#f8fafc; margin-bottom:0;">
            Equipment Name &amp; Number: GAS CUTTING SET &amp; ${val(chk && chk.tool_serial)}
          </div>
          <table style="width:100%; border-collapse:collapse;">
            <thead>
              <tr style="background:#f1f5f9; font-weight:800;">
                <th style="border:1px solid #334155; padding:5px; width:38px;">#</th>
                <th style="border:1px solid #334155; padding:5px; text-align:left;">Description</th>
                <th style="border:1px solid #334155; padding:5px; width:48px; text-align:center;">Yes</th>
                <th style="border:1px solid #334155; padding:5px; width:48px; text-align:center;">No</th>
                <th style="border:1px solid #334155; padding:5px; width:170px;">Remarks</th>
              </tr>
            </thead>
            <tbody>
              ${schema.items.map((desc, idx) => {
                const row = rowsData[idx] || {};
                const rowNp = isNpSnapshot || row.status === 'NP';
                return `
                  <tr>
                    <td style="border:1px solid #334155; padding:5px; text-align:center;">${idx + 1}.</td>
                    <td style="border:1px solid #334155; padding:5px;">${escapeHtml(desc)}</td>
                    ${rowNp ? `
                      <td colspan="2" style="border:1px solid #334155; padding:5px; text-align:center; background:#fee2e2; color:#991b1b; font-weight:800;">NP</td>
                    ` : `
                      <td style="border:1px solid #334155; padding:5px; text-align:center;">${markBox('✓', row.status === 'Yes')}</td>
                      <td style="border:1px solid #334155; padding:5px; text-align:center;">${markBox('✗', row.status === 'No', '#dc2626')}</td>
                    `}
                    <td style="border:1px solid #334155; padding:5px;">${cellVal(row.remark || (rowNp ? npBannerReason : ''))}</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
          <div style="border:1px solid #334155; border-top:none; padding:8px 10px; background:#f8fafc;">
            ${chkInline(fitState === 'FIT', 'FIT')}
            ${chkInline(fitState === 'PARTIALLY FIT', 'PARTIALLY FIT')}
            ${chkInline(fitState === 'UNFIT', 'UNFIT')}
          </div>
          <table style="width:100%; border-collapse:collapse;">
            <tr style="background:#f1f5f9; font-weight:700;">
              <td style="border:1px solid #334155; border-top:none; padding:6px; width:50%;">Inspected By</td>
              <td style="border:1px solid #334155; border-top:none; padding:6px; width:50%;">Reviewed By</td>
            </tr>
            <tr>
              <td style="border:1px solid #334155; padding:6px;">
                <div><strong>Name:</strong> ${val(chk && chk.inspector_name)}</div>
                <div style="margin-top:4px;"><strong>Signature with date:</strong> ${val(chk && chk.inspected_sig_date)}</div>
              </td>
              <td style="border:1px solid #334155; padding:6px;">
                <div><strong>Name:</strong> ${val(chk && chk.reviewed_by_name)}</div>
                <div style="margin-top:4px;"><strong>Signature with date:</strong> ${val(chk && chk.reviewed_sig_date)}</div>
              </td>
            </tr>
          </table>
        </div>
      `;
    }

    // Mode 6: Ladder Inspection Checklist
    if (schema.mode === 'ladder') {
      const respMap = (chk && chk.point_responses && typeof chk.point_responses === 'object') ? chk.point_responses : {};
      let gIdx = 0;

      return `
        <div style="background:#ffffff; border:1.5px solid #1e293b; padding:20px; border-radius:6px; font-family:'Segoe UI', sans-serif; color:#0f172a; font-size:0.82rem;">
          ${npBannerHtml}
          <h3 style="text-align:center; margin:0 0 12px 0; font-size:1.1rem; font-weight:800; text-transform:uppercase;">Ladder inspection checklist</h3>
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-bottom:12px;">
            <div><strong>Project Site:</strong> ${val(chk && chk.project_name)}</div>
            <div><strong>Date:</strong> ${val(chk && ehsFormatDisplayDate(chk.inspection_date))}</div>
            <div style="grid-column:span 2;"><strong>Job Location:</strong> ${val(chk && chk.location)}</div>
          </div>
          <table style="width:100%; border-collapse:collapse;">
            ${schema.sections.map(sec => `
              <thead>
                <tr style="background:#f1f5f9; font-weight:800;">
                  <th style="border:1px solid #334155; padding:6px; text-align:left;">${escapeHtml(sec.heading)}</th>
                  <th style="border:1px solid #334155; padding:6px; width:75px; text-align:center;">O.K.</th>
                  <th style="border:1px solid #334155; padding:6px; width:75px; text-align:center;">Not O.K.</th>
                </tr>
              </thead>
              <tbody>
                ${sec.items.map(pt => {
                  const i = gIdx++;
                  const ans = respMap[i] || '';
                  const rowNp = isNpSnapshot || ans === 'NP';
                  return `
                    <tr>
                      <td style="border:1px solid #334155; padding:6px;">${escapeHtml(pt)}</td>
                      ${rowNp ? `
                        <td colspan="2" style="border:1px solid #334155; padding:6px; text-align:center; background:#fee2e2; color:#991b1b; font-weight:800;">NP</td>
                      ` : `
                        <td style="border:1px solid #334155; padding:6px; text-align:center;">${markBox('✓', ans === 'O.K.')}</td>
                        <td style="border:1px solid #334155; padding:6px; text-align:center;">${markBox('✗', ans === 'Not O.K.', '#dc2626')}</td>
                      `}
                    </tr>
                  `;
                }).join('')}
              </tbody>
            `).join('')}
          </table>
          <div style="margin-top:12px; font-size:0.78rem; line-height:1.7;">
            <div>**(Any deviation to be corrected before the start of job)</div>
            <div><strong>Inspected by (Site Supervisor / Safety Officer):</strong> ${val(chk && chk.inspector_name)}</div>
            <div style="margin-top:6px; font-weight:700; color:#b91c1c;">
              NOTE: If any "Not OK" observed in the above points, work should be stopped, rectified &amp; then only start the job.
            </div>
          </div>
        </div>
      `;
    }

    // Mode 7: Distribution Box (DB) Inspection Checklist (PW-HS-FLT-02)
    if (schema.mode === 'db_box') {
      const ansMap = (chk && chk.point_responses && typeof chk.point_responses === 'object') ? chk.point_responses : {};
      const maxRows = Math.max(schema.leftItems.length, schema.rightItems.length);

      return `
        <div style="background:#ffffff; border:1.5px solid #1e293b; padding:18px; border-radius:6px; font-family:'Segoe UI', sans-serif; color:#0f172a; font-size:0.77rem;">
          ${npBannerHtml}
          <table style="width:100%; border-collapse:collapse; margin-bottom:10px;">
            <tr>
              <td colspan="4" style="border:1px solid #334155; padding:6px; font-weight:700; text-align:center; background:#f8fafc;">FORMAT, LEAFLET &amp; TAG</td>
              <td style="border:1px solid #334155; padding:6px; font-weight:800; text-align:center;">PW-HS-FLT-02</td>
            </tr>
            <tr>
              <td colspan="5" style="border:1px solid #334155; padding:8px; font-weight:800; text-align:center; font-size:0.95rem; background:#f1f5f9;">
                CHECKLIST FOR INSPECTION OF DISTRIBUTION BOX<br/>
                <span style="font-size:0.72rem; font-weight:600;">(CHECK LIST TO BE FILLED BEFORE STARTING THE ACTIVITY)</span>
              </td>
            </tr>
            <tr style="font-weight:700; background:#f8fafc; text-align:center;">
              <td style="border:1px solid #334155; padding:4px;">Issued By</td>
              <td style="border:1px solid #334155; padding:4px;">Checked By</td>
              <td style="border:1px solid #334155; padding:4px;">Approved By</td>
              <td style="border:1px solid #334155; padding:4px;">Date of Issue</td>
              <td style="border:1px solid #334155; padding:4px;">Revision</td>
            </tr>
            <tr style="text-align:center;">
              <td style="border:1px solid #334155; padding:5px;">${cellVal(chk && chk.issued_by)}</td>
              <td style="border:1px solid #334155; padding:5px;">${cellVal(chk && (chk.checked_by || chk.inspector_name))}</td>
              <td style="border:1px solid #334155; padding:5px;">${cellVal(chk && chk.approved_by)}</td>
              <td style="border:1px solid #334155; padding:5px;">${cellVal(chk && ehsFormatDisplayDate(chk.date_of_issue))}</td>
              <td style="border:1px solid #334155; padding:5px;">${cellVal(chk && chk.revision)}</td>
            </tr>
          </table>
          <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:10px; margin-bottom:10px;">
            <div><strong>Frequency:</strong> Weekly</div>
            <div><strong>Location:</strong> ${val(chk && chk.location)}</div>
            <div><strong>Date:</strong> ${val(chk && ehsFormatDisplayDate(chk.inspection_date))}</div>
          </div>
          <table style="width:100%; border-collapse:collapse;">
            <thead>
              <tr style="background:#f1f5f9; font-weight:800;">
                <th style="border:1px solid #334155; padding:4px; width:28px;">S.N</th>
                <th style="border:1px solid #334155; padding:4px;">Item</th>
                <th style="border:1px solid #334155; padding:4px; width:34px; text-align:center;">Yes</th>
                <th style="border:1px solid #334155; padding:4px; width:34px; text-align:center;">No</th>
                <th style="border:1px solid #334155; padding:4px; width:28px;">S.N</th>
                <th style="border:1px solid #334155; padding:4px;">Item</th>
                <th style="border:1px solid #334155; padding:4px; width:34px; text-align:center;">Yes</th>
                <th style="border:1px solid #334155; padding:4px; width:34px; text-align:center;">No</th>
              </tr>
            </thead>
            <tbody>
              ${Array.from({ length: maxRows }, (_, idx) => {
                const l = schema.leftItems[idx];
                const r = schema.rightItems[idx];
                const lAns = l ? (ansMap[l.sn] || '') : '';
                const rAns = r ? (ansMap[r.sn] || '') : '';
                const lNp = l && (isNpSnapshot || lAns === 'NP');
                const rNp = r && (isNpSnapshot || rAns === 'NP');
                return `
                  <tr>
                    <td style="border:1px solid #334155; padding:4px; text-align:center; font-weight:700;">${l ? l.sn : ''}</td>
                    <td style="border:1px solid #334155; padding:4px;">${l ? escapeHtml(l.label) : ''}</td>
                    ${lNp ? `
                      <td colspan="2" style="border:1px solid #334155; padding:4px; text-align:center; background:#fee2e2; color:#991b1b; font-weight:800;">NP</td>
                    ` : `
                      <td style="border:1px solid #334155; padding:4px; text-align:center;">${l ? markBox('✓', lAns === 'Yes') : ''}</td>
                      <td style="border:1px solid #334155; padding:4px; text-align:center;">${l ? markBox('✗', lAns === 'No', '#dc2626') : ''}</td>
                    `}
                    <td style="border:1px solid #334155; padding:4px; text-align:center; font-weight:700;">${r ? r.sn : ''}</td>
                    <td style="border:1px solid #334155; padding:4px;">${r ? escapeHtml(r.label) : ''}</td>
                    ${rNp ? `
                      <td colspan="2" style="border:1px solid #334155; padding:4px; text-align:center; background:#fee2e2; color:#991b1b; font-weight:800;">NP</td>
                    ` : `
                      <td style="border:1px solid #334155; padding:4px; text-align:center;">${r ? markBox('✓', rAns === 'Yes') : ''}</td>
                      <td style="border:1px solid #334155; padding:4px; text-align:center;">${r ? markBox('✗', rAns === 'No', '#dc2626') : ''}</td>
                    `}
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px; margin-top:12px;">
            <div><strong>Signature of the Concern Engineer:</strong> ${val(chk && chk.concern_engineer_sig)}</div>
            <div><strong>Signature of the Safety Manager/Engineer/Officer:</strong> ${val(chk && (chk.safety_officer_sig || chk.inspector_name))}</div>
          </div>
        </div>
      `;
    }

    // Mode 8: Chemical Storage Inspection Checklist
    if (schema.mode === 'chemical') {
      const respMap = (chk && chk.point_responses && typeof chk.point_responses === 'object') ? chk.point_responses : {};

      return `
        <div style="background:#ffffff; border:1.5px solid #1e293b; padding:20px; border-radius:6px; font-family:'Segoe UI', sans-serif; color:#0f172a; font-size:0.81rem;">
          ${npBannerHtml}
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; border-bottom:2px solid #0f172a; padding-bottom:6px;">
            <span style="font-size:0.74rem; color:#64748b;">Page 1 of 1</span>
            <h3 style="margin:0; font-size:1.05rem; font-weight:800;">CHEMICAL STORAGE INSPECTION CHECKLIST</h3>
            <span></span>
          </div>
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-bottom:12px;">
            <div><strong>Project Name:</strong> ${val(chk && chk.project_name)}</div>
            <div><strong>Location:</strong> ${val(chk && chk.location)}</div>
            <div><strong>Frequency of checking:</strong> Weekly</div>
            <div><strong>Date:</strong> ${val(chk && ehsFormatDisplayDate(chk.inspection_date))}</div>
            <div style="grid-column:span 2;"><strong>Permit No.:</strong> ${val(chk && chk.permit_no)}</div>
          </div>
          <table style="width:100%; border-collapse:collapse;">
            <thead>
              <tr style="background:#f1f5f9; font-weight:800;">
                <th style="border:1px solid #334155; padding:5px; width:45px; text-align:center;">S. No</th>
                <th style="border:1px solid #334155; padding:5px; text-align:left;">Description</th>
                <th style="border:1px solid #334155; padding:5px; width:48px; text-align:center;">Yes</th>
                <th style="border:1px solid #334155; padding:5px; width:48px; text-align:center;">No</th>
                <th style="border:1px solid #334155; padding:5px; width:48px; text-align:center;">N/A</th>
              </tr>
            </thead>
            <tbody>
              ${schema.items.map((desc, idx) => {
                const ans = respMap[idx] || '';
                const rowNp = isNpSnapshot || ans === 'NP';
                return `
                  <tr>
                    <td style="border:1px solid #334155; padding:5px; text-align:center; font-weight:700;">${idx + 1}</td>
                    <td style="border:1px solid #334155; padding:5px;">${escapeHtml(desc)}</td>
                    ${rowNp ? `
                      <td colspan="3" style="border:1px solid #334155; padding:5px; text-align:center; background:#fee2e2; color:#991b1b; font-weight:800;">NP</td>
                    ` : `
                      <td style="border:1px solid #334155; padding:5px; text-align:center;">${markBox('✓', ans === 'Yes')}</td>
                      <td style="border:1px solid #334155; padding:5px; text-align:center;">${markBox('✗', ans === 'No', '#dc2626')}</td>
                      <td style="border:1px solid #334155; padding:5px; text-align:center;">${markBox('—', ans === 'N/A', '#475569')}</td>
                    `}
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
          <div style="margin-top:12px;">
            <div style="font-weight:700; margin-bottom:4px;">IF NO IS ANSWERED FOR ANY QUESTION, PROVIDE COMMENTS BELOW:</div>
            <div style="border:1px solid #334155; min-height:46px; padding:7px; border-radius:4px;">${cellVal(chk && chk.remarks)}</div>
          </div>
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px; margin-top:12px;">
            <div><strong>Signature of Store In-Charge:</strong> ${val(chk && chk.store_incharge_sig)}</div>
            <div><strong>Verified by HSE Officer:</strong> ${val(chk && (chk.hse_officer_sig || chk.inspector_name))}</div>
          </div>
        </div>
      `;
    }

    return '';
  }

  function openHseViewFormatModal(chkType) {
    const root = document.getElementById('ehs-modal-root');
    if (!root) return;
    const chkMeta = EHS_HSE_CHECKLISTS.find(c => c.id === chkType) || EHS_HSE_CHECKLISTS[0];

    root.innerHTML = `
      <div class="modal-backdrop" id="hse-format-view-modal" style="position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(15,23,42,0.65); display:flex; align-items:center; justify-content:center; z-index:9999; padding:16px;">
        <div class="modal-content" style="background:#ffffff; border-radius:12px; width:100%; max-width:940px; max-height:92vh; overflow-y:auto; box-shadow:0 20px 25px -5px rgba(0,0,0,0.25);">
          <div style="padding:14px 20px; border-bottom:1px solid #e2e8f0; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; position:sticky; top:0; background:#ffffff; z-index:2;">
            <div>
              <h4 style="margin:0; font-size:1.05rem; color:#0f172a; font-weight:700;">📋 ${escapeHtml(chkMeta.label)}</h4>
              <div style="font-size:0.75rem; color:#64748b;">Official Document Template: ${escapeHtml(chkMeta.docNo)} • Periodicity: ${escapeHtml(chkMeta.period)}</div>
            </div>
            <div style="display:flex; align-items:center; gap:8px;">
              <button id="hse-format-download-btn" type="button" class="btn btn-primary btn-sm" style="background:#4f46e5; border-color:#4f46e5; display:inline-flex; align-items:center; gap:6px; font-weight:600;">
                <span>📥</span> Download Blank Format
              </button>
              <button id="hse-format-close" type="button" style="border:none; background:transparent; font-size:1.3rem; color:#64748b; cursor:pointer;">✕</button>
            </div>
          </div>
          <div style="padding:20px; background:#f1f5f9;">
            ${buildOfficialHseFormatHtml(chkType, null)}
          </div>
        </div>
      </div>
    `;

    const close = () => { root.innerHTML = ''; };
    document.getElementById('hse-format-close')?.addEventListener('click', close);
    document.getElementById('hse-format-download-btn')?.addEventListener('click', () => {
      window.location.href = `/api/ehs/template-download?type=${encodeURIComponent(chkType)}`;
      showToast(`Downloading ${chkMeta.label} format...`, 'info');
    });
  }

  function isHseActionRequired(chk) {
    const st = String((chk && chk.compliance_status) || '').trim().toLowerCase();
    return Boolean(st && (st.includes('action') || st.includes('unfit') || st.includes('fail') || st.includes('partial')));
  }

  function updateHseSelectLabels() {
    const selectEl = document.getElementById('ehs-hse-select');
    if (!selectEl) return;
    Array.from(selectEl.options).forEach(opt => {
      if (!opt.value) return;
      const baseChk = EHS_HSE_CHECKLISTS.find(c => c.id === opt.value);
      if (!baseChk) return;
      const pInfo = hsePeriodicityStatusMap[opt.value];
      let suffix = `[${baseChk.period}]`;
      if (pInfo) {
        const flags = [];
        if (pInfo.isOverdue) flags.push('⏰ Due');
        if (pInfo.actionRequiredCount > 0) flags.push(`⚠️ ${pInfo.actionRequiredCount} Action Req`);
        suffix = flags.length ? `[${pInfo.cadenceLabel} • ${flags.join(' | ')}]` : `[${pInfo.cadenceLabel} • ✅ On Schedule]`;
      }
      opt.textContent = `${baseChk.label} ${suffix}`;
    });
  }

  function updateHsePeriodicityBanner() {
    const pillEl = document.getElementById('ehs-hse-periodicity-pill');
    if (!pillEl || !ehsSelectedHseChecklist) return;
    const pInfo = hsePeriodicityStatusMap[ehsSelectedHseChecklist];
    if (!pInfo) {
      pillEl.innerHTML = '';
      return;
    }
    if (pInfo.isOverdue) {
      const lastTxt = pInfo.lastPerformedDate ? `Last: ${ehsFormatDisplayDate(pInfo.lastPerformedDate)}` : 'Not performed yet';
      pillEl.innerHTML = `<span style="display:inline-flex; align-items:center; gap:5px; background:#fef3c7; color:#92400e; border:1px solid #f59e0b; padding:3px 9px; border-radius:6px; font-size:0.75rem; font-weight:700;" title="Advisory schedule alert: performing on schedule is non-compulsory; Admin, Manager & EH&S Dept receive a reminder notification.">⏰ ${escapeHtml(pInfo.cadenceLabel)} Schedule Due (${escapeHtml(lastTxt)} — Admin, Manager &amp; EH&amp;S Notified)</span>`;
    } else {
      const lastTxt = pInfo.lastPerformedDate ? ehsFormatDisplayDate(pInfo.lastPerformedDate) : 'Current Period';
      pillEl.innerHTML = `<span style="display:inline-flex; align-items:center; gap:5px; background:#ecfdf5; color:#047857; border:1px solid #a7f3d0; padding:3px 9px; border-radius:6px; font-size:0.75rem; font-weight:700;">✅ ${escapeHtml(pInfo.cadenceLabel)} Schedule Up to Date (Last: ${escapeHtml(lastTxt)})</span>`;
    }
  }

  async function loadHsePeriodicityStatus() {
    try {
      const res = await apiFetch(`/ehs/checklists/periodicity-status?branch=${scopedBranch}`);
      if (res && res.ok) {
        const data = await res.json();
        hsePeriodicityStatusMap = data.items || {};
        updateHseSelectLabels();
        updateHsePeriodicityBanner();
        if (typeof loadNotifications === 'function') loadNotifications();
      }
    } catch (e) {
      console.error('Error loading HSE periodicity status:', e);
    }
  }

  function openAdminCapaClearanceModal(chk) {
    if (!isAdminUser || !chk) return;
    const root = document.getElementById('ehs-modal-root');
    if (!root) return;

    const meta = EHS_HSE_CHECKLISTS.find(c => c.id === chk.checklist_type) || { label: 'HSE Checklist', docNo: '-' };
    const targetLabel = chk.tool_serial || chk.project_name || chk.location || chk.jobsite_name || chk.topic || '—';

    root.innerHTML = `
      <div class="modal-backdrop" id="ehs-hse-capa-modal" style="position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(15,23,42,0.65); display:flex; align-items:center; justify-content:center; z-index:9999; padding:16px;">
        <div class="modal-content" style="background:#ffffff; border-radius:12px; width:100%; max-width:560px; box-shadow:0 20px 25px -5px rgba(0,0,0,0.25); overflow:hidden;">
          <div style="padding:14px 20px; border-bottom:1px solid #e2e8f0; background:#fffbeb; display:flex; justify-content:space-between; align-items:center;">
            <div>
              <h4 style="margin:0; font-size:1.02rem; color:#92400e; font-weight:700;">🛡️ Authorize Corrective Action (CAPA Clearance)</h4>
              <div style="font-size:0.75rem; color:#b45309;">${escapeHtml(chk.checklist_no || '')} • ${escapeHtml(meta.label)}</div>
            </div>
            <button id="hse-capa-close" type="button" style="border:none; background:transparent; font-size:1.3rem; color:#64748b; cursor:pointer;">✕</button>
          </div>
          <form id="ehs-capa-form" style="padding:20px;">
            <div style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px; padding:12px; margin-bottom:14px; font-size:0.82rem; color:#334155;">
              <div><strong>Target / Location:</strong> ${escapeHtml(targetLabel)}</div>
              <div><strong>Inspection Date:</strong> ${ehsFormatDisplayDate(chk.inspection_date) || '—'} • <strong>Inspector:</strong> ${escapeHtml(chk.inspector_name || '—')}</div>
              <div><strong>Audit Result:</strong> <span style="color:#b45309; font-weight:700;">⚠️ ${escapeHtml(chk.compliance_status || 'Action Required')}</span></div>
            </div>
            <p style="font-size:0.82rem; color:#475569; margin:0 0 10px 0;">
              Granting clearance notifies the <strong>EH&amp;S Department</strong> and unlocks the <strong>Re-Perform Checklist</strong> action beside this audit row so they can re-verify and mark it Passed.
            </p>
            <div style="margin-bottom:14px;">
              <label for="hse-capa-remarks" style="display:block; font-size:0.8rem; font-weight:700; color:#334155; margin-bottom:6px;">
                Corrective Action Directives / Clearance Notes (Optional)
              </label>
              <textarea id="hse-capa-remarks" class="form-input" rows="3" style="width:100%; font-size:0.84rem;" placeholder="Enter instructions or clearance notes for EH&amp;S team..."></textarea>
            </div>
            <div style="display:flex; justify-content:flex-end; gap:10px; padding-top:12px; border-top:1px solid #e2e8f0;">
              <button type="button" id="hse-capa-cancel" class="btn btn-outline" style="font-size:0.84rem;">Cancel</button>
              <button type="submit" class="btn btn-primary" style="background:#d97706; border-color:#b45309; font-size:0.84rem; font-weight:700;">
                ✓ Authorize Corrective Action &amp; Notify EH&amp;S
              </button>
            </div>
          </form>
        </div>
      </div>
    `;

    const close = () => { root.innerHTML = ''; };
    document.getElementById('hse-capa-close')?.addEventListener('click', close);
    document.getElementById('hse-capa-cancel')?.addEventListener('click', close);

    document.getElementById('ehs-capa-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const remarks = document.getElementById('hse-capa-remarks')?.value?.trim() || '';
      try {
        const res = await apiFetch(`/ehs/checklists/${chk.id}/authorize-action`, {
          method: 'POST',
          body: JSON.stringify({ capa_remarks: remarks })
        });
        if (res && res.ok) {
          showToast('Corrective action clearance issued & EH&S notified!', 'success');
          close();
          if (ehsActiveMainTab === 'pending_actions') {
            loadHsePendingTable();
          } else {
            loadHseChecklistTable();
          }
          loadHsePeriodicityStatus();
          loadEhsMetrics();
          if (typeof loadNotifications === 'function') loadNotifications();
        } else {
          const err = await res.json().catch(() => ({}));
          showToast(err.error || 'Failed to authorize corrective action', 'error');
        }
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  function buildHseActionRequiredCellParts(chk) {
    const stLower = (chk.compliance_status || '').toLowerCase();
    const isCleared = chk.capa_status === 'clearance_granted';
    const isUnfit = stLower.includes('unfit');
    const mainLabel = isUnfit ? '❌ UNFIT' : `⚠️ ${escapeHtml((chk.compliance_status || 'ACTION REQUIRED').toUpperCase())}`;
    const mainStyle = isUnfit
      ? 'background:#fef2f2; color:#b91c1c; border:1px solid #fca5a5;'
      : 'background:#fef3c7; color:#92400e; border:1px solid #f59e0b;';
    const capaCaption = isCleared
      ? `<div style="font-size:0.7rem; color:#047857; font-weight:700; margin-top:4px;">✅ CAPA Cleared by Admin — Ready to Re-Perform</div>`
      : `<div style="font-size:0.7rem; color:#92400e; font-weight:700; margin-top:4px;">⏳ Awaiting Admin Corrective Action Clearance</div>`;
    const statusBadge = `<span style="font-size:0.75rem; ${mainStyle} padding:2px 8px; border-radius:4px; font-weight:700; display:inline-block;">${mainLabel}</span>${capaCaption}`;
    const adminActionHtml = isAdminUser
      ? (!isCleared
        ? `<button class="btn btn-sm btn-admin-capa-clear" data-rec-id="${chk.id}" style="padding:4px 10px; font-size:0.75rem; background:#d97706; border:1px solid #b45309; color:#ffffff; font-weight:700; border-radius:5px; cursor:pointer;" title="Grant Corrective &amp; Preventive Action (CAPA) Clearance to EH&amp;S Dept">🛡️ Authorize Corrective Action</button>`
        : `<span style="display:inline-block; padding:3px 8px; font-size:0.72rem; background:#ecfdf5; color:#047857; border:1px solid #a7f3d0; border-radius:4px; font-weight:700;">✓ Clearance Issued</span>`)
      : '';
    return { isCleared, statusBadge, adminActionHtml };
  }

  function renderHsePendingView(parentDiv) {
    if (!isAdminOrManager) {
      renderSafetyRecordsView(parentDiv);
      return;
    }

    parentDiv.innerHTML = `
      <div style="background:#fffbeb; padding:14px 18px; border-radius:10px; border:1px solid #fcd34d; margin-bottom:16px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
        <div>
          <h4 style="margin:0; font-size:1rem; color:#92400e; font-weight:800;">⏳ Pending Corrective Action Checklists (Action Required)</h4>
          <p style="margin:4px 0 0 0; font-size:0.8rem; color:#78350f;">
            All yellow <strong>Action Required / Unfit</strong> checklists across every HSE Compliance checklist type appear here and sync live with their dropdown views.
            ${isAdminUser ? 'Click <strong>🛡️ Authorize Corrective Action</strong> directly from here or from the checklist dropdown.' : 'Manager View: Review pending CAPA clearances across all checklists.'}
          </p>
        </div>
        <div id="ehs-pending-summary-pill" style="font-size:0.82rem; font-weight:800; background:#ffffff; color:#92400e; border:1px solid #f59e0b; padding:6px 14px; border-radius:20px;">
          Loading...
        </div>
      </div>

      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; margin-bottom:16px;">
        <input type="text" id="ehs-pending-search" class="form-input" placeholder="Search pending entries..." value="${escapeHtml(ehsPendingSearchQuery)}"
          style="width:260px; font-size:0.82rem; padding:7px 10px; border-radius:6px; border:1px solid #cbd5e1;" />
        <button id="btn-hse-pending-export" type="button"
          style="padding:9px 16px; border-radius:8px; border:1.5px solid #059669; background:#ecfdf5; color:#047857; font-size:0.84rem; font-weight:700; cursor:pointer; display:inline-flex; align-items:center; gap:7px;">
          <span>📊</span> Download Pending Excel (.xlsx)
        </button>
      </div>

      <div id="ehs-pending-table-container">
        <div style="text-align:center; padding:32px; color:#64748b;">Loading pending corrective action checklists...</div>
      </div>
    `;

    let pSearchTimer = null;
    document.getElementById('ehs-pending-search')?.addEventListener('input', (ev) => {
      ehsPendingSearchQuery = ev.target.value;
      clearTimeout(pSearchTimer);
      pSearchTimer = setTimeout(() => loadHsePendingTable(), 250);
    });

    document.getElementById('btn-hse-pending-export')?.addEventListener('click', exportPendingHseToExcel);
    loadHsePendingTable();
  }

  async function loadHsePendingTable() {
    const tableDiv = document.getElementById('ehs-pending-table-container');
    const summaryPill = document.getElementById('ehs-pending-summary-pill');
    if (!tableDiv || !isAdminOrManager) return;

    try {
      const params = new URLSearchParams({
        branch: scopedBranch,
        pending_only: '1'
      });
      if (ehsPendingSearchQuery && ehsPendingSearchQuery.trim()) {
        params.append('search', ehsPendingSearchQuery.trim());
      }

      const res = await apiFetch(`/ehs/checklists?${params.toString()}`);
      if (!res || !res.ok) throw new Error('Failed to load pending checklists');
      const pendingItems = (await res.json()).filter(isHseActionRequired);

      if (summaryPill) {
        const awaitingCount = pendingItems.filter(r => r.capa_status !== 'clearance_granted').length;
        const clearedCount = pendingItems.filter(r => r.capa_status === 'clearance_granted').length;
        summaryPill.textContent = `${pendingItems.length} Pending (${awaitingCount} Awaiting Clearance${clearedCount > 0 ? ` • ${clearedCount} Cleared` : ''})`;
      }

      if (pendingItems.length === 0) {
        tableDiv.innerHTML = `
          <div style="text-align:center; padding:48px 20px; background:#f8fafc; border:1px dashed #cbd5e1; border-radius:8px;">
            <div style="font-size:2.4rem; margin-bottom:8px;">✅</div>
            <div style="font-weight:700; color:#1e293b; font-size:1rem;">No Pending Corrective Action Checklists</div>
            <div style="font-size:0.83rem; color:#64748b; margin-top:4px;">All HSE Compliance audits are currently clear without pending Action Required flags.</div>
          </div>
        `;
        return;
      }

      let html = `
        <div class="table-responsive" style="overflow-x:auto; border:1px solid #cbd5e1; border-radius:8px;">
          <table class="table" style="width:100%; border-collapse:collapse; font-size:0.83rem;">
            <thead>
              <tr style="background:#f8fafc; border-bottom:1.5px solid #cbd5e1; color:#334155; text-align:left;">
                <th style="padding:10px 12px; font-weight:700; width:50px;">S.NO</th>
                <th style="padding:10px 12px; font-weight:700;">INSPECTION DATE</th>
                <th style="padding:10px 12px; font-weight:700;">CHECKLIST TYPE</th>
                <th style="padding:10px 12px; font-weight:700;">CHECKLIST NO</th>
                <th style="padding:10px 12px; font-weight:700;">INSPECTOR</th>
                <th style="padding:10px 12px; font-weight:700;">TOOL / MACHINE / LOCATION</th>
                <th style="padding:10px 12px; font-weight:700;">RESULT / STATUS</th>
                <th style="padding:10px 12px; font-weight:700; text-align:center;">ACTIONS</th>
              </tr>
            </thead>
            <tbody>
      `;

      pendingItems.forEach((chk, idx) => {
        const meta = EHS_HSE_CHECKLISTS.find(c => c.id === chk.checklist_type) || { label: chk.checklist_type, docNo: '' };
        const targetLabel = chk.tool_serial || chk.project_name || chk.location || chk.jobsite_name || chk.topic || '—';
        const { statusBadge, adminActionHtml } = buildHseActionRequiredCellParts(chk);

        html += `
          <tr style="background:#fef9c3; border-bottom:1.5px solid #facc15;">
            <td style="padding:10px 12px; color:#64748b; border-left:4px solid #eab308;">${idx + 1}</td>
            <td style="padding:10px 12px; font-weight:600; color:#1e293b;">${ehsFormatDisplayDate(chk.inspection_date) || '—'}</td>
            <td style="padding:10px 12px;">
              <div style="font-weight:700; color:#0f172a;">${escapeHtml(meta.label)}</div>
              ${meta.docNo ? `<div style="font-size:0.71rem; color:#64748b;">${escapeHtml(meta.docNo)}</div>` : ''}
            </td>
            <td style="padding:10px 12px; font-family:monospace; font-size:0.78rem; color:#4f46e5; font-weight:700;">${escapeHtml(chk.checklist_no || '-')}</td>
            <td style="padding:10px 12px; font-weight:600; color:#334155;">${escapeHtml(chk.inspector_name || '—')}</td>
            <td style="padding:10px 12px; color:#475569;">${escapeHtml(targetLabel)}</td>
            <td style="padding:10px 12px;">${statusBadge}</td>
            <td style="padding:10px 12px; text-align:center;">
              <div style="display:flex; flex-wrap:wrap; gap:4px; justify-content:center; align-items:center;">
                <button class="btn btn-outline btn-sm btn-view-pending-rec" data-rec-id="${chk.id}" style="padding:4px 10px; font-size:0.75rem; border-color:#cbd5e1; color:#0f172a; background:#ffffff;">
                  👁️ View
                </button>
                ${adminActionHtml}
              </div>
            </td>
          </tr>
        `;
      });

      html += `</tbody></table></div>`;
      tableDiv.innerHTML = html;

      tableDiv.querySelectorAll('.btn-view-pending-rec').forEach(btn => {
        btn.addEventListener('click', () => {
          const r = pendingItems.find(item => item.id === Number(btn.dataset.recId));
          if (r) openViewHseModal(r);
        });
      });

      tableDiv.querySelectorAll('.btn-admin-capa-clear').forEach(btn => {
        btn.addEventListener('click', () => {
          const r = pendingItems.find(item => item.id === Number(btn.dataset.recId));
          if (r) openAdminCapaClearanceModal(r);
        });
      });
    } catch (e) {
      tableDiv.innerHTML = `<div style="text-align:center; padding:24px; color:#dc2626;">Failed to load pending checklists: ${escapeHtml(e.message)}</div>`;
    }
  }

  async function exportPendingHseToExcel() {
    try {
      const res = await apiFetch(`/ehs/checklists?branch=${scopedBranch}&pending_only=1`);
      if (!res || !res.ok) throw new Error('Failed to fetch pending records');
      const items = (await res.json()).filter(isHseActionRequired);
      if (items.length === 0) {
        showToast('No pending Action Required records to export', 'info');
        return;
      }
      const sheetData = items.map((r, i) => {
        const meta = EHS_HSE_CHECKLISTS.find(c => c.id === r.checklist_type) || { label: r.checklist_type, docNo: '' };
        return {
          'SI No': i + 1,
          'Checklist Category': meta.label,
          'Doc No': meta.docNo || '',
          'Checklist No': r.checklist_no || '',
          'Inspection Date': r.inspection_date || '',
          'Inspector': r.inspector_name || '',
          'Tool / Machine / Location': r.tool_serial || r.project_name || r.location || r.jobsite_name || r.topic || '',
          'Audit Result': r.compliance_status || 'Action Required',
          'CAPA Status': r.capa_status === 'clearance_granted' ? 'Cleared by Admin (Ready for EH&S Re-Perform)' : 'Awaiting Admin Clearance',
          'Admin Clearance Notes': r.capa_remarks || '',
          'Branch': capitalize(r.branch || scopedBranch)
        };
      });
      const ws = XLSX.utils.json_to_sheet(sheetData);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Pending HSE CAPA');
      XLSX.writeFile(wb, `HSE_PENDING_CAPA_${scopedBranch}_${new Date().toISOString().split('T')[0]}.xlsx`);
      showToast(`Exported ${items.length} pending CAPA items to Excel`, 'success');
    } catch (e) {
      showToast(e.message, 'error');
    }
  }

  function renderHseComplianceView(parentDiv) {
    parentDiv.innerHTML = `
      <div style="background:#f8fafc; padding:16px; border-radius:10px; border:1px solid #e2e8f0; margin-bottom:20px;">
        <label for="ehs-hse-select" style="display:block; font-size:0.88rem; font-weight:700; color:#1e293b; margin-bottom:8px;">
          SELECT CHECKLIST / INSPECTION TEMPLATE:
        </label>
        <select id="ehs-hse-select" class="form-select" style="width:100%; max-width:580px; font-size:0.9rem; padding:8px 12px; border-radius:8px; border:1.5px solid #cbd5e1; font-weight:600; background:#ffffff;">
          <option value="">-- Select an HSE Checklist Template --</option>
          ${EHS_HSE_CHECKLISTS.map(chk => `
            <option value="${chk.id}" ${ehsSelectedHseChecklist === chk.id ? 'selected' : ''}>
              ${chk.label} [${chk.period}]
            </option>
          `).join('')}
        </select>
        <p style="font-size:0.78rem; color:#64748b; margin:6px 0 0 0;">
          Select any checklist from the dropdown above to view official format, log inspection audits, or export Excel reports. Advisory schedule reminders (Weekly / Monthly / Yearly) notify Admin, Manager &amp; EH&amp;S if overdue.
        </p>
      </div>

      <div id="ehs-hse-body"></div>
    `;

    const selectEl = document.getElementById('ehs-hse-select');
    selectEl?.addEventListener('change', (e) => {
      if (ehsSelectedHseChecklist !== e.target.value) {
        ehsSelectedHseChecklist = e.target.value;
        pushEhsNavState();
      }
      renderSelectedHseChecklist();
    });

    loadHsePeriodicityStatus();
    renderSelectedHseChecklist();
  }

  function renderSelectedHseChecklist() {
    const bodyDiv = document.getElementById('ehs-hse-body');
    if (!bodyDiv) return;

    if (!ehsSelectedHseChecklist) {
      bodyDiv.innerHTML = `
        <div class="empty-state" style="padding:60px 20px; text-align:center; background:#ffffff; border-radius:8px; border:1px dashed #cbd5e1;">
          <div style="font-size:3rem; margin-bottom:12px;">📋</div>
          <h4 style="margin:0 0 6px 0; color:#1e293b; font-size:1.1rem;">No Checklist Selected</h4>
          <p style="font-size:0.85rem; color:#64748b; max-width:440px; margin:0 auto;">
            Please select an inspection checklist from the dropdown above to view the official format, log audits, or export reports.
          </p>
        </div>
      `;
      return;
    }

    const chk = EHS_HSE_CHECKLISTS.find(c => c.id === ehsSelectedHseChecklist);

    bodyDiv.innerHTML = `
      <!-- Toolbar: Screenshot 1 (View Format + Add Checklist Entry below, excluding Upload Filled Form) & Screenshot 2 (Download Excel (.xlsx) + Search entries...) -->
      <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:16px; margin-bottom:18px;">
        <!-- Left Action Block -->
        <div style="width:400px; max-width:100%; display:flex; flex-direction:column; gap:8px;">
          <button id="btn-hse-view-format" type="button"
            style="width:100%; padding:13px 20px; border-radius:9px; border:1.5px solid #3730a3; background:linear-gradient(135deg, #4f46e5 0%, #3730a3 100%); color:#ffffff; font-size:0.96rem; font-weight:700; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:9px; box-shadow:0 4px 12px rgba(79,70,229,0.22); transition:transform 0.12s ease, box-shadow 0.12s ease;">
            <span style="font-size:1.15rem;">👁️</span>
            <span>View Format</span>
          </button>

          ${isEhsDept ? `
            <button id="btn-hse-add-entry" type="button"
              style="width:100%; padding:9px 14px; border-radius:8px; border:1px solid #047857; background:#059669; color:#ffffff; font-size:0.84rem; font-weight:600; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:6px; box-shadow:0 1px 2px rgba(0,0,0,0.06);">
              <span>➕</span> Add Checklist Entry
            </button>
          ` : ''}
        </div>

        <!-- Right End Action Block (Opposite to View Format) -->
        <div style="display:flex; flex-direction:column; align-items:flex-end; gap:10px;">
          <button id="btn-hse-export-excel" type="button"
            style="padding:13px 22px; border-radius:9px; border:1.5px solid #059669; background:#ecfdf5; color:#047857; font-size:0.92rem; font-weight:700; cursor:pointer; display:inline-flex; align-items:center; gap:8px; box-shadow:0 2px 6px rgba(5,150,105,0.12);">
            <span>📊</span> Download Excel (.xlsx)
          </button>
          <input type="text" id="ehs-hse-search" class="form-input" placeholder="Search entries..." value="${escapeHtml(ehsSearchQuery)}"
            style="width:230px; font-size:0.82rem; padding:6px 10px; border-radius:6px; border:1px solid #cbd5e1;" />
        </div>
      </div>

      <div style="background:#f1f5f9; padding:9px 14px; border-radius:7px; margin-bottom:14px; font-size:0.82rem; color:#475569; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
        <div style="display:flex; align-items:center; flex-wrap:wrap; gap:10px;">
          <span>Active Checklist: <strong style="color:#0f172a;">${escapeHtml(chk.label)}</strong> • Periodicity: <strong>${escapeHtml(chk.period)}</strong> • Doc: <span>${escapeHtml(chk.docNo)}</span></span>
          <span id="ehs-hse-periodicity-pill"></span>
        </div>
        <div id="ehs-hse-count" style="font-weight:700; color:#334155;">0 Entries</div>
      </div>

      <div id="ehs-hse-table-container">
        <div style="text-align:center; padding:32px; color:#64748b;">Loading checklist audits...</div>
      </div>
    `;

    updateHsePeriodicityBanner();

    document.getElementById('btn-hse-view-format')?.addEventListener('click', () => {
      openHseViewFormatModal(ehsSelectedHseChecklist);
    });

    document.getElementById('btn-hse-add-entry')?.addEventListener('click', () => {
      if (!isEhsDept) return;
      openAddHseChecklistModal(ehsSelectedHseChecklist);
    });

    document.getElementById('btn-hse-export-excel')?.addEventListener('click', () => {
      exportHseChecklistsToExcel(ehsSelectedHseChecklist);
    });

    document.getElementById('ehs-hse-search')?.addEventListener('input', (e) => {
      ehsSearchQuery = e.target.value;
      loadHseChecklistTable();
    });

    loadHseChecklistTable();
  }

  async function loadHseChecklistTable() {
    const tableDiv = document.getElementById('ehs-hse-table-container');
    if (!tableDiv || !ehsSelectedHseChecklist) return;

    try {
      const url = `/ehs/checklists?branch=${scopedBranch}&checklist_type=${ehsSelectedHseChecklist}&month=${encodeURIComponent(ehsFilterMonth)}&year=${encodeURIComponent(ehsFilterYear)}&search=${encodeURIComponent(ehsSearchQuery)}`;
      const res = await apiFetch(url);
      const checklists = res && res.ok ? await res.json() : [];

      loadHsePeriodicityStatus();

      const countEl = document.getElementById('ehs-hse-count');
      if (countEl) countEl.textContent = `${checklists.length} ${checklists.length === 1 ? 'Audit' : 'Audits'}`;

      if (checklists.length === 0) {
        tableDiv.innerHTML = `
          <div class="empty-state" style="padding:48px 16px; text-align:center; background:#fafafa; border-radius:8px; border:1px dashed #cbd5e1;">
            <div style="font-size:2.4rem; margin-bottom:8px;">📋</div>
            <h4 style="margin:0 0 6px 0; color:#1e293b; font-size:1rem;">No Inspections Recorded</h4>
            <p style="font-size:0.83rem; color:#64748b; margin:0;">
              No audit entries found for this checklist template (${ehsFilterMonth === 'all' ? 'All Months' : escapeHtml(ehsFilterMonth)} ${ehsFilterYear === 'all' ? '' : escapeHtml(ehsFilterYear)}).
            </p>
          </div>
        `;
        return;
      }

      let tableHtml = `
        <div class="table-responsive" style="overflow-x:auto; border:1px solid #cbd5e1; border-radius:8px;">
          <table class="table" style="width:100%; border-collapse:collapse; font-size:0.83rem;">
            <thead>
              <tr style="background:#f8fafc; border-bottom:1.5px solid #cbd5e1; color:#334155; text-align:left;">
                <th style="padding:10px 12px; font-weight:700; width:50px;">S.NO</th>
                <th style="padding:10px 12px; font-weight:700;">INSPECTION DATE</th>
                <th style="padding:10px 12px; font-weight:700;">CHECKLIST NO</th>
                <th style="padding:10px 12px; font-weight:700;">INSPECTOR</th>
                <th style="padding:10px 12px; font-weight:700;">TOOL / MACHINE / LOCATION</th>
                <th style="padding:10px 12px; font-weight:700;">RESULT / STATUS</th>
                <th style="padding:10px 12px; font-weight:700; text-align:center;">ACTIONS</th>
              </tr>
            </thead>
            <tbody>
      `;

      checklists.forEach((chk, idx) => {
        const needsAction = isHseActionRequired(chk);
        const actionParts = needsAction ? buildHseActionRequiredCellParts(chk) : null;
        const isCleared = actionParts ? actionParts.isCleared : false;
        const isNpLatest = chk.compliance_status === 'NP';
        const npCount = (chk.np_periods && typeof chk.np_periods === 'object') ? Object.keys(chk.np_periods).length : 0;
        const periodLogsCount = Array.isArray(chk.period_logs)
          ? chk.period_logs.length
          : (chk.period_logs && typeof chk.period_logs === 'object' ? Object.keys(chk.period_logs).length : 1);

        let statusBadge = '';
        if (needsAction) {
          statusBadge = actionParts.statusBadge;
        } else if (isNpLatest) {
          statusBadge = `<span style="font-size:0.75rem; background:#fee2e2; color:#991b1b; border:1px solid #fca5a5; padding:2px 8px; border-radius:4px; font-weight:700; display:inline-block;">🚫 NP (NOT PERFORMED)</span>`;
        } else {
          const closedCaption = chk.capa_status === 'closed_passed'
            ? `<div style="font-size:0.7rem; color:#047857; font-weight:600; margin-top:3px;">🔄 Re-Performed &amp; Passed After CAPA</div>`
            : '';
          statusBadge = `<span style="font-size:0.75rem; background:#ecfdf5; color:#047857; border:1px solid #a7f3d0; padding:2px 8px; border-radius:4px; font-weight:700; display:inline-block;">✅ ${escapeHtml((chk.compliance_status || 'PASSED').toUpperCase())}</span>${closedCaption}`;
        }

        const isDailyWeekly = chk.checklist_type === 'hse_gss';
        const cycleMetaParts = [];
        if (isDailyWeekly && chk.cycle_week) {
          const wkRange = (chk.week_start_date && chk.week_end_date)
            ? ` (${ehsFormatDisplayDate(chk.week_start_date)} – ${ehsFormatDisplayDate(chk.week_end_date)})`
            : '';
          cycleMetaParts.push(`Week ${escapeHtml(chk.cycle_week)}${wkRange} (${periodLogsCount} day${periodLogsCount === 1 ? '' : 's'} logged${npCount > 0 ? `, ${npCount} NP` : ''})`);
        } else if (chk.cycle_year) {
          cycleMetaParts.push(`Cycle ${escapeHtml(chk.cycle_year)} (${periodLogsCount} logged${npCount > 0 ? `, ${npCount} NP` : ''})`);
        }
        if (chk.cycle_completed) {
          cycleMetaParts.push(`<span style="color:#047857; font-weight:700;">${isDailyWeekly ? '🏁 Week Complete' : '🏁 Year Complete'}</span>`);
        } else if (chk.next_due_date) {
          const dueColor = chk.is_period_due ? '#b45309' : '#475569';
          const dueIcon = chk.is_period_due ? '⏰ Due' : '📅 Next';
          cycleMetaParts.push(`<span style="color:${dueColor}; font-weight:${chk.is_period_due ? '700' : '600'};">${dueIcon}: ${escapeHtml(chk.next_day_name || chk.next_period_label || chk.next_month_col || '')} (${ehsFormatDisplayDate(chk.next_due_date)})</span>`);
        }
        const cycleCaption = cycleMetaParts.length > 0
          ? `<div style="font-size:0.69rem; color:#475569; margin-top:4px; line-height:1.35;">${cycleMetaParts.join(' • ')}</div>`
          : '';
        statusBadge += cycleCaption;

        const rowBgStyle = needsAction
          ? 'background:#fef9c3; border-bottom:1.5px solid #facc15;'
          : (chk.is_period_due && !chk.cycle_completed
            ? 'background:#fffbeb; border-bottom:1px solid #fde68a;'
            : 'border-bottom:1px solid #e2e8f0;');
        const firstCellBorder = needsAction ? 'border-left:4px solid #eab308;' : '';
        const targetLabel = chk.tool_serial || chk.project_name || chk.location || chk.jobsite_name || chk.topic || '—';

        const adminActionHtml = actionParts ? actionParts.adminActionHtml : '';

        const ehsReperformHtml = (isEhsDept && needsAction && isCleared)
          ? `<button class="btn btn-sm btn-ehs-reperform" data-rec-id="${chk.id}" style="padding:4px 10px; font-size:0.75rem; background:#059669; border:1px solid #047857; color:#ffffff; font-weight:700; border-radius:5px; cursor:pointer;" title="Re-perform inspection after corrective action clearance to update status to Passed">🔄 Re-Perform Checklist</button>`
          : '';

        const canActOnDuePeriod = Boolean(isEhsDept && !chk.cycle_completed && chk.is_period_due === true && chk.next_due_date);
        const nextBtnLabel = chk.next_day_name || chk.next_month_col || chk.next_period_label || 'Next';
        const ehsLogNextHtml = (canActOnDuePeriod && !needsAction)
          ? `<button class="btn btn-sm btn-ehs-log-next" data-rec-id="${chk.id}" style="padding:4px 10px; font-size:0.75rem; background:#2563eb; border:1px solid #1d4ed8; color:#ffffff; font-weight:700; border-radius:5px; cursor:pointer;" title="Log ${escapeHtml(chk.next_period_label || 'next period')} in the same sheet">📅 Log Next (${escapeHtml(nextBtnLabel)})</button>`
          : '';

        const ehsWillNotPerformHtml = canActOnDuePeriod
          ? `<button class="btn btn-sm btn-ehs-np" data-rec-id="${chk.id}" style="padding:4px 10px; font-size:0.75rem; background:#fff1f2; border:1px solid #fda4af; color:#be123c; font-weight:700; border-radius:5px; cursor:pointer;" title="Mark every checkpoint in ${escapeHtml(chk.next_period_label || 'next period')} as NP (Not Performed) with a reason">🚫 Will Not Perform</button>`
          : '';

        tableHtml += `
          <tr style="${rowBgStyle}">
            <td style="padding:10px 12px; color:#64748b; ${firstCellBorder}">${idx + 1}</td>
            <td style="padding:10px 12px; font-weight:600; color:#1e293b;">${ehsFormatDisplayDate(chk.inspection_date) || '—'}</td>
            <td style="padding:10px 12px; font-family:monospace; font-size:0.78rem; color:#4f46e5; font-weight:700;">${escapeHtml(chk.checklist_no || '-')}</td>
            <td style="padding:10px 12px; font-weight:600; color:#334155;">${escapeHtml(chk.inspector_name || '—')}</td>
            <td style="padding:10px 12px; color:#475569;">${escapeHtml(targetLabel)}</td>
            <td style="padding:10px 12px;">${statusBadge}</td>
            <td style="padding:10px 12px; text-align:center;">
              <div style="display:flex; flex-wrap:wrap; gap:4px; justify-content:center; align-items:center;">
                <button class="btn btn-outline btn-sm btn-view-hse-rec" data-rec-id="${chk.id}" style="padding:4px 10px; font-size:0.75rem; border-color:#cbd5e1; color:#0f172a; background:#ffffff;">
                  👁️ View
                </button>
                ${ehsLogNextHtml}
                ${ehsWillNotPerformHtml}
                ${adminActionHtml}
                ${ehsReperformHtml}
                ${isEhsDept ? `
                  <button class="btn btn-outline btn-sm btn-del-hse-rec" data-rec-id="${chk.id}" style="padding:4px 8px; font-size:0.75rem; border-color:#fca5a5; color:#dc2626; background:#ffffff;" title="Delete Entry">
                    🗑️ Delete
                  </button>
                ` : ''}
              </div>
            </td>
          </tr>
        `;
      });

      tableHtml += `</tbody></table></div>`;
      tableDiv.innerHTML = tableHtml;

      tableDiv.querySelectorAll('.btn-view-hse-rec').forEach(btn => {
        btn.addEventListener('click', () => {
          const rId = Number(btn.dataset.recId);
          const r = checklists.find(item => item.id === rId);
          if (r) openViewHseModal(r);
        });
      });

      tableDiv.querySelectorAll('.btn-ehs-log-next').forEach(btn => {
        btn.addEventListener('click', () => {
          const rId = Number(btn.dataset.recId);
          const r = checklists.find(item => item.id === rId);
          if (r) openAddHseChecklistModal(ehsSelectedHseChecklist, null, r);
        });
      });

      tableDiv.querySelectorAll('.btn-ehs-np').forEach(btn => {
        btn.addEventListener('click', () => {
          const rId = Number(btn.dataset.recId);
          const r = checklists.find(item => item.id === rId);
          if (r) openWillNotPerformModal(r);
        });
      });

      tableDiv.querySelectorAll('.btn-admin-capa-clear').forEach(btn => {
        btn.addEventListener('click', () => {
          const rId = Number(btn.dataset.recId);
          const r = checklists.find(item => item.id === rId);
          if (r) openAdminCapaClearanceModal(r);
        });
      });

      tableDiv.querySelectorAll('.btn-ehs-reperform').forEach(btn => {
        btn.addEventListener('click', () => {
          const rId = Number(btn.dataset.recId);
          const r = checklists.find(item => item.id === rId);
          if (r) openAddHseChecklistModal(ehsSelectedHseChecklist, r);
        });
      });

      tableDiv.querySelectorAll('.btn-del-hse-rec').forEach(btn => {
        btn.addEventListener('click', async () => {
          const rId = Number(btn.dataset.recId);
          if (confirm('Are you sure you want to permanently delete this inspection record?')) {
            try {
              const dRes = await apiFetch(`/ehs/checklists/${rId}`, { method: 'DELETE' });
              if (dRes && dRes.ok) {
                showToast('Checklist deleted successfully', 'success');
                loadHseChecklistTable();
                loadEhsMetrics();
                if (typeof loadNotifications === 'function') loadNotifications();
              } else {
                const err = await dRes.json().catch(() => ({}));
                showToast(err.error || 'Failed to delete checklist', 'error');
              }
            } catch (err) {
              showToast(err.message, 'error');
            }
          }
        });
      });
    } catch (e) {
      tableDiv.innerHTML = `<div style="text-align:center; padding:24px; color:#dc2626;">Failed to load checklist audits: ${escapeHtml(e.message)}</div>`;
    }
  }

  function openWillNotPerformModal(chk) {
    if (!isEhsDept) return;
    const root = document.getElementById('ehs-modal-root');
    if (!root) return;

    const meta = EHS_HSE_CHECKLISTS.find(c => c.id === chk.checklist_type) || { label: 'HSE Checklist', docNo: '-' };
    const targetLabel = chk.tool_serial || chk.project_name || chk.location || chk.jobsite_name || chk.topic || '—';
    const periodLabel = chk.next_period_label || chk.next_month_col || 'Current Pending Period';

    root.innerHTML = `
      <div class="modal-backdrop" id="ehs-hse-np-modal" style="position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(15,23,42,0.65); display:flex; align-items:center; justify-content:center; z-index:9999; padding:16px;">
        <div class="modal-content" style="background:#ffffff; border-radius:12px; width:100%; max-width:560px; box-shadow:0 20px 25px -5px rgba(0,0,0,0.25); overflow:hidden;">
          <div style="padding:14px 20px; border-bottom:1px solid #fecdd3; background:#fff1f2; display:flex; justify-content:space-between; align-items:center;">
            <div>
              <h4 style="margin:0; font-size:1.05rem; color:#9f1239; font-weight:800;">🚫 Will Not Perform — Mark Period NP</h4>
              <div style="font-size:0.76rem; color:#be123c; margin-top:2px;">${escapeHtml(chk.checklist_no || '')} • ${escapeHtml(meta.label)}</div>
            </div>
            <button id="np-modal-close" type="button" style="border:none; background:transparent; font-size:1.25rem; color:#9f1239; cursor:pointer;">✕</button>
          </div>
          <form id="ehs-hse-np-form" style="padding:20px;">
            <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:12px; margin-bottom:14px; font-size:0.82rem; color:#334155; line-height:1.55;">
              <div><strong>Tool / Machine / Location:</strong> ${escapeHtml(targetLabel)}</div>
              <div><strong>Target Period to Skip (NP):</strong> <span style="color:#be123c; font-weight:700;">${escapeHtml(periodLabel)}</span>${chk.next_due_date ? ` (Due: ${ehsFormatDisplayDate(chk.next_due_date)})` : ''}</div>
              <div style="margin-top:6px; font-size:0.78rem; color:#991b1b;">
                Saving this will mark <strong>every checkpoint row</strong> as <strong>NP (Not Performed)</strong> for <strong>${escapeHtml(periodLabel)}</strong>, advance the sheet schedule to the following period, and clear any pending overdue alert.
              </div>
            </div>

            <label for="hse-np-reason" style="display:block; font-size:0.82rem; font-weight:700; color:#0f172a; margin-bottom:6px;">
              Reason for Will Not Perform *
            </label>
            <textarea id="hse-np-reason" rows="3" class="form-input" style="width:100%; font-size:0.86rem; padding:10px;" placeholder="Enter exact operational reason (e.g., Equipment under breakdown / shutdown / not deployed this period)..." required></textarea>

            <div style="display:flex; justify-content:flex-end; gap:10px; margin-top:16px;">
              <button type="button" id="np-modal-cancel" class="btn btn-outline" style="font-size:0.85rem;">Cancel</button>
              <button type="submit" class="btn btn-primary" style="background:#be123c; border-color:#9f1239; font-size:0.85rem; font-weight:700;">✓ Save &amp; Mark All Points NP</button>
            </div>
          </form>
        </div>
      </div>
    `;

    const close = () => { root.innerHTML = ''; };
    document.getElementById('np-modal-close')?.addEventListener('click', close);
    document.getElementById('np-modal-cancel')?.addEventListener('click', close);

    document.getElementById('ehs-hse-np-form')?.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const reason = document.getElementById('hse-np-reason')?.value?.trim() || '';
      if (!reason) {
        showToast('Reason is required to mark Not Performed (NP)', 'warning');
        return;
      }
      try {
        const res = await apiFetch(`/ehs/checklists/${chk.id}/will-not-perform`, {
          method: 'POST',
          body: JSON.stringify({ reason })
        });
        if (res && res.ok) {
          showToast(`Marked ${periodLabel} as NP (Not Performed)`, 'success');
          close();
          loadHseChecklistTable();
          loadEhsMetrics();
          loadHsePeriodicityStatus();
          if (typeof loadNotifications === 'function') loadNotifications();
        } else {
          const err = await res.json().catch(() => ({}));
          showToast(err.error || 'Failed to mark Not Performed (NP)', 'error');
        }
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  async function exportHseChecklistsToExcel(chkType) {
    try {
      const res = await apiFetch(`/ehs/checklists?branch=${scopedBranch}&checklist_type=${chkType}`);
      if (!res || !res.ok) throw new Error('Failed to fetch checklist records');
      const records = await res.json();
      if (records.length === 0) {
        showToast('No checklist audits available to export', 'info');
        return;
      }

      const schema = HSE_CHECKLIST_SCHEMAS[chkType];
      const sheetData = records.map((r, i) => {
        const npMap = (r.np_periods && typeof r.np_periods === 'object') ? r.np_periods : {};
        const npSummary = Object.values(npMap).map(np => `${np.period_label || np.month_col || ''}: ${np.reason || ''}`).join(' | ');
        const base = {
          'SI No': i + 1,
          'Checklist No': r.checklist_no || '',
          'Cycle Year': r.cycle_year || '',
          'Last / Inspection Date': r.inspection_date || '',
          'Next Due Date': r.cycle_completed ? 'Cycle Complete' : (r.next_due_date || ''),
          'Inspector / Supervisor': r.inspector_name || '',
          'Status': r.compliance_status || ''
        };

        if (schema && schema.mode === 'monthly_grid') {
          base[schema.serialLabel] = r.tool_serial || '';
          base['Project Name'] = r.project_name || '';
          base['Latest Month Logged'] = r.month_inspected || '';
          const gMarks = (r.grid_marks && typeof r.grid_marks === 'object') ? r.grid_marks : {};
          HSE_MONTH_COLS.forEach(m => {
            const vals = schema.points.map((_, idx) => (gMarks[idx] && gMarks[idx][m]) || '').filter(Boolean);
            if (vals.length === 0) base[m] = '';
            else if (vals.every(v => v === 'NP')) base[m] = 'NP';
            else if (vals.some(v => v === 'Action Needed')) base[m] = 'Action Needed';
            else base[m] = 'OK';
          });
          if (Array.isArray(r.point_responses)) {
            schema.points.forEach((pt, idx) => {
              base[`Q${idx + 1}: ${pt.slice(0, 35)}`] = r.point_responses[idx] || '';
            });
          }
        } else if (schema && schema.mode === 'gss_weekly') {
          base['Jobsite Name'] = r.jobsite_name || '';
          base['Day'] = r.day_of_week || '';
          base['Activity On-going'] = r.activity_ongoing || '';
        } else if (schema && schema.mode === 'toolbox') {
          base['Project Site Name'] = r.project_name || '';
          base['Time'] = r.training_time || '';
          base['Topic'] = r.topic || '';
          base['Attendees Count'] = Array.isArray(r.attendees) ? r.attendees.length : 0;
          base['Attendees'] = Array.isArray(r.attendees) ? r.attendees.map(a => a.name).filter(Boolean).join(', ') : '';
        } else if (schema && schema.mode === 'fire_extinguisher') {
          base['Project Name'] = r.project_name || '';
          base['Floor'] = r.floor || '';
          base['Contractor Name'] = r.contractor_name || '';
          base['Extinguisher Type'] = r.extinguisher_type || '';
          base['PMC / Client Checker'] = r.pmc_name || '';
        } else if (schema && schema.mode === 'gas_cutting') {
          base['Project Name'] = r.project_name || '';
          base['Address'] = r.address || '';
          base['Equipment No'] = r.tool_serial || '';
          base['Fit Status'] = r.equipment_fit_status || '';
          base['Reviewed By'] = r.reviewed_by_name || '';
        } else if (schema && schema.mode === 'ladder') {
          base['Project Site'] = r.project_name || '';
          base['Job Location'] = r.location || '';
        } else if (schema && schema.mode === 'db_box') {
          base['Location'] = r.location || '';
          base['Issued By'] = r.issued_by || '';
          base['Checked By'] = r.checked_by || '';
          base['Approved By'] = r.approved_by || '';
          base['Revision'] = r.revision || '';
        } else if (schema && schema.mode === 'chemical') {
          base['Project Name'] = r.project_name || '';
          base['Location'] = r.location || '';
          base['Permit No'] = r.permit_no || '';
        }

        base['NP Periods & Reasons'] = npSummary;
        base['Remarks'] = r.remarks || '';
        base['Logged By'] = r.created_by || '';
        base['Branch'] = capitalize(r.branch || scopedBranch);
        return base;
      });

      const ws = XLSX.utils.json_to_sheet(sheetData);
      const wb = XLSX.utils.book_new();
      const chkMeta = EHS_HSE_CHECKLISTS.find(c => c.id === chkType);
      XLSX.utils.book_append_sheet(wb, ws, (chkMeta ? chkMeta.label : 'HSE Audits').slice(0, 30));
      const filename = `HSE_${chkType.toUpperCase()}_${scopedBranch}_${new Date().toISOString().split('T')[0]}.xlsx`;
      XLSX.writeFile(wb, filename);
      showToast(`Exported ${records.length} checklist audits to Excel`, 'success');
    } catch (e) {
      showToast(e.message, 'error');
    }
  }

  // Modal: Add, Log Next Period (Annual Sheet), or Re-Perform Checklist Entry
  // Note: New entry (no reperformRecord & no logNextRecord) keeps ALL inputs/dates/radios strictly blank.
  function openAddHseChecklistModal(chkType, reperformRecord = null, logNextRecord = null) {
    if (!isEhsDept) return;
    const root = document.getElementById('ehs-modal-root');
    if (!root) return;

    const chk = EHS_HSE_CHECKLISTS.find(c => c.id === chkType) || EHS_HSE_CHECKLISTS[0];
    const schema = HSE_CHECKLIST_SCHEMAS[chkType];
    if (!schema) return;

    let bodyHtml = '';

    if (schema.mode === 'monthly_grid') {
      bodyHtml = `
        <div style="background:#f8fafc; padding:10px 14px; border:1px solid #cbd5e1; border-radius:6px; margin-bottom:14px; font-size:0.8rem;">
          <strong>${escapeHtml(schema.docNo)}</strong> • Periodicity: <strong>${escapeHtml(schema.periodicity)}</strong>
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px; margin-bottom:12px;">
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">${escapeHtml(schema.serialLabel)} *</label>
            <input type="text" id="hse-add-serial" class="form-input" style="width:100%; font-size:0.85rem;" value="" required />
          </div>
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">PROJECT NAME *</label>
            <input type="text" id="hse-add-project" class="form-input" style="width:100%; font-size:0.85rem;" value="" required />
          </div>
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">DATE OF INSPECTION *</label>
            <input type="date" id="hse-add-date" class="form-input" style="width:100%; font-size:0.85rem;" value="" required />
          </div>
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">MONTH COLUMN (JAN–DEC) *</label>
            <select id="hse-add-month-col" class="form-select" style="width:100%; font-size:0.85rem;" required>
              <option value="">-- Select --</option>
              ${HSE_MONTH_COLS.map(m => `<option value="${m}">${m}</option>`).join('')}
            </select>
          </div>
        </div>

        <label style="font-size:0.8rem; font-weight:700; color:#334155; display:block; margin-bottom:6px;">Check Points (☑ = OK, ☒ = Action Needed)</label>
        <table style="width:100%; border-collapse:collapse; font-size:0.8rem; margin-bottom:14px;">
          <thead>
            <tr style="background:#f1f5f9;">
              <th style="border:1px solid #cbd5e1; padding:6px; width:44px;">S.NO</th>
              <th style="border:1px solid #cbd5e1; padding:6px; text-align:left;">CHECK POINTS</th>
              <th style="border:1px solid #cbd5e1; padding:6px; width:175px;">Status (OK / Action Needed)</th>
            </tr>
          </thead>
          <tbody>
            ${schema.points.map((pt, idx) => `
              <tr>
                <td style="border:1px solid #cbd5e1; padding:6px; text-align:center;">${idx + 1}</td>
                <td style="border:1px solid #cbd5e1; padding:6px;">${escapeHtml(pt)}</td>
                <td style="border:1px solid #cbd5e1; padding:6px;">
                  <label style="margin-right:10px; cursor:pointer;"><input type="radio" name="hse-pt-${idx}" value="OK" required /> ☑ OK</label>
                  <label style="cursor:pointer;"><input type="radio" name="hse-pt-${idx}" value="Action Needed" /> ☒ Action</label>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>

        <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:12px; margin-bottom:12px;">
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">INSPECTED BY *</label>
            <input type="text" id="hse-add-inspector" class="form-input" style="width:100%; font-size:0.85rem;" value="" required />
          </div>
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">INSPECTOR SIGNATURE</label>
            <input type="text" id="hse-add-sig" class="form-input" style="width:100%; font-size:0.85rem;" value="" />
          </div>
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Overall Audit Result *</label>
            <select id="hse-add-status" class="form-select" style="width:100%; font-size:0.85rem;" required>
              <option value="">-- Select --</option>
              <option value="Passed">✅ Passed</option>
              <option value="Action Required">⚠️ Action Needed</option>
            </select>
          </div>
        </div>
      `;
    } else if (schema.mode === 'gss_weekly') {
      let gIdx = 0;
      bodyHtml = `
        <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:12px; margin-bottom:12px;">
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Jobsite Name *</label>
            <input type="text" id="hse-add-jobsite" class="form-input" style="width:100%; font-size:0.85rem;" value="" required />
          </div>
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Date *</label>
            <input type="date" id="hse-add-date" class="form-input" style="width:100%; font-size:0.85rem;" value="" required />
          </div>
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Day *</label>
            <select id="hse-add-day" class="form-select" style="width:100%; font-size:0.85rem;" required>
              <option value="">-- Select --</option>
              ${HSE_WEEK_DAYS.map(d => `<option value="${d}">${d}</option>`).join('')}
            </select>
          </div>
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:12px; margin-bottom:14px;">
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Activity On-going *</label>
            <input type="text" id="hse-add-activity" class="form-input" style="width:100%; font-size:0.85rem;" value="" required />
          </div>
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Inspected By *</label>
            <input type="text" id="hse-add-inspector" class="form-input" style="width:100%; font-size:0.85rem;" value="" required />
          </div>
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Signature</label>
            <input type="text" id="hse-add-sig" class="form-input" style="width:100%; font-size:0.85rem;" value="" />
          </div>
        </div>
        <div style="max-height:310px; overflow-y:auto; border:1px solid #cbd5e1; border-radius:6px; margin-bottom:12px;">
          <table style="width:100%; border-collapse:collapse; font-size:0.78rem;">
            ${schema.sections.map(sec => `
              <tr style="background:#e2e8f0; font-weight:800;">
                <td style="padding:6px 8px;">${escapeHtml(sec.heading)}</td>
                <td style="padding:6px 8px; width:165px; text-align:center;">Y / N / NA</td>
              </tr>
              ${sec.items.map(pt => {
                const i = gIdx++;
                return `
                  <tr style="border-top:1px solid #e2e8f0;">
                    <td style="padding:5px 8px;">${escapeHtml(pt)}</td>
                    <td style="padding:5px 8px; text-align:center; white-space:nowrap;">
                      <label style="margin-right:6px;"><input type="radio" name="hse-gss-${i}" value="Y" required /> Y</label>
                      <label style="margin-right:6px;"><input type="radio" name="hse-gss-${i}" value="N" /> N</label>
                      <label><input type="radio" name="hse-gss-${i}" value="NA" /> NA</label>
                    </td>
                  </tr>
                `;
              }).join('')}
            `).join('')}
          </table>
        </div>
        <div style="margin-bottom:12px;">
          <label style="font-size:0.8rem; font-weight:700; color:#334155;">Overall Audit Result *</label>
          <select id="hse-add-status" class="form-select" style="width:100%; font-size:0.85rem;" required>
            <option value="">-- Select --</option>
            <option value="Passed">✅ Passed</option>
            <option value="Action Required">⚠️ Action Required</option>
          </select>
        </div>
      `;
    } else if (schema.mode === 'toolbox') {
      bodyHtml = `
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px; margin-bottom:12px;">
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Project Site Name *</label>
            <input type="text" id="hse-add-project" class="form-input" style="width:100%; font-size:0.85rem;" value="" required />
          </div>
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Site Incharge / Safety Supervisor *</label>
            <input type="text" id="hse-add-inspector" class="form-input" style="width:100%; font-size:0.85rem;" value="" required />
          </div>
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Date *</label>
            <input type="date" id="hse-add-date" class="form-input" style="width:100%; font-size:0.85rem;" value="" required />
          </div>
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Time</label>
            <input type="time" id="hse-add-time" class="form-input" style="width:100%; font-size:0.85rem;" value="" />
          </div>
        </div>
        <div style="margin-bottom:14px;">
          <label style="font-size:0.8rem; font-weight:700; color:#334155;">Topic *</label>
          <input type="text" id="hse-add-topic" class="form-input" style="width:100%; font-size:0.85rem;" value="" required />
        </div>
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
          <label style="font-size:0.8rem; font-weight:700; color:#334155;">Attendance Sheet (Sl. No., Name, Signature)</label>
          <button type="button" id="hse-tbt-add-row" class="btn btn-outline btn-sm" style="font-size:0.75rem; padding:3px 10px;">➕ Add Row</button>
        </div>
        <table style="width:100%; border-collapse:collapse; font-size:0.8rem; margin-bottom:12px;">
          <thead>
            <tr style="background:#f1f5f9;">
              <th style="border:1px solid #cbd5e1; padding:5px; width:55px;">Sl. No.</th>
              <th style="border:1px solid #cbd5e1; padding:5px;">Name</th>
              <th style="border:1px solid #cbd5e1; padding:5px;">Signature</th>
              <th style="border:1px solid #cbd5e1; padding:5px; width:40px;"></th>
            </tr>
          </thead>
          <tbody id="hse-tbt-rows">
            ${[1, 2, 3].map(n => `
              <tr>
                <td style="border:1px solid #cbd5e1; padding:4px; text-align:center;">${n}</td>
                <td style="border:1px solid #cbd5e1; padding:4px;"><input type="text" class="form-input tbt-name" style="width:100%; font-size:0.8rem; padding:4px 6px;" value="" /></td>
                <td style="border:1px solid #cbd5e1; padding:4px;"><input type="text" class="form-input tbt-sig" style="width:100%; font-size:0.8rem; padding:4px 6px;" value="" /></td>
                <td style="border:1px solid #cbd5e1; padding:4px; text-align:center;"><button type="button" class="tbt-rem" style="border:none; background:none; color:#dc2626; cursor:pointer;">✕</button></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      `;
    } else if (schema.mode === 'fire_extinguisher') {
      const units = Array.from({ length: 15 }, (_, i) => i + 1);
      bodyHtml = `
        <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:12px; margin-bottom:12px;">
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Project Name *</label>
            <input type="text" id="hse-add-project" class="form-input" style="width:100%; font-size:0.85rem;" value="" required />
          </div>
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Floor</label>
            <input type="text" id="hse-add-floor" class="form-input" style="width:100%; font-size:0.85rem;" value="" />
          </div>
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Inspection Date *</label>
            <input type="date" id="hse-add-date" class="form-input" style="width:100%; font-size:0.85rem;" value="" required />
          </div>
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Contractor Name</label>
            <input type="text" id="hse-add-contractor" class="form-input" style="width:100%; font-size:0.85rem;" value="" />
          </div>
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Fire Extinguisher Type *</label>
            <input type="text" id="hse-add-exttype" class="form-input" style="width:100%; font-size:0.85rem;" value="" required />
          </div>
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Overall Audit Result *</label>
            <select id="hse-add-status" class="form-select" style="width:100%; font-size:0.85rem;" required>
              <option value="">-- Select --</option>
              <option value="Passed">✅ Passed</option>
              <option value="Action Required">⚠️ Action Required</option>
            </select>
          </div>
        </div>

        <label style="font-size:0.8rem; font-weight:700; color:#334155; display:block; margin-bottom:6px;">Checklist Descriptions Across Extinguisher Units (1–15)</label>
        <div style="overflow-x:auto; border:1px solid #cbd5e1; border-radius:6px; margin-bottom:14px;">
          <table style="width:100%; border-collapse:collapse; font-size:0.74rem; min-width:780px;">
            <thead>
              <tr style="background:#f1f5f9;">
                <th style="border:1px solid #cbd5e1; padding:4px; width:40px;">SL NO</th>
                <th style="border:1px solid #cbd5e1; padding:4px; text-align:left; min-width:210px;">DESCRIPTION</th>
                ${units.map(n => `<th style="border:1px solid #cbd5e1; padding:3px; text-align:center; width:36px;">${n}</th>`).join('')}
              </tr>
            </thead>
            <tbody>
              ${schema.items.map((desc, idx) => `
                <tr>
                  <td style="border:1px solid #cbd5e1; padding:4px; text-align:center;">${idx + 1}</td>
                  <td style="border:1px solid #cbd5e1; padding:4px;">${escapeHtml(desc)}</td>
                  ${units.map(n => `
                    <td style="border:1px solid #cbd5e1; padding:2px; text-align:center;">
                      <select class="fe-cell" data-row="${idx}" data-unit="${n}" style="width:36px; font-size:0.68rem; padding:1px; border:1px solid #cbd5e1; border-radius:3px;">
                        <option value=""></option>
                        <option value="OK">✓</option>
                        <option value="Not OK">✗</option>
                        <option value="NA">-</option>
                      </select>
                    </td>
                  `).join('')}
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>

        <div style="display:grid; grid-template-columns:1fr 1fr; gap:14px; margin-bottom:12px;">
          <div style="background:#f8fafc; padding:10px; border:1px solid #cbd5e1; border-radius:6px;">
            <div style="font-size:0.8rem; font-weight:700; margin-bottom:8px;">Checked by Contractor Safety Officer</div>
            <div style="display:grid; gap:6px;">
              <input type="text" id="hse-add-inspector" class="form-input" placeholder="Name *" style="width:100%; font-size:0.82rem;" value="" required />
              <input type="text" id="hse-add-co-sig" class="form-input" placeholder="Signature" style="width:100%; font-size:0.82rem;" value="" />
              <input type="date" id="hse-add-co-date" class="form-input" style="width:100%; font-size:0.82rem;" value="" />
            </div>
          </div>
          <div style="background:#f8fafc; padding:10px; border:1px solid #cbd5e1; border-radius:6px;">
            <div style="font-size:0.8rem; font-weight:700; margin-bottom:8px;">Checked by PMC / Client</div>
            <div style="display:grid; gap:6px;">
              <input type="text" id="hse-add-pmc-name" class="form-input" placeholder="Name" style="width:100%; font-size:0.82rem;" value="" />
              <input type="text" id="hse-add-pmc-sig" class="form-input" placeholder="Signature" style="width:100%; font-size:0.82rem;" value="" />
              <input type="date" id="hse-add-pmc-date" class="form-input" style="width:100%; font-size:0.82rem;" value="" />
            </div>
          </div>
        </div>
      `;
    } else if (schema.mode === 'gas_cutting') {
      bodyHtml = `
        <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:12px; margin-bottom:12px;">
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Project Name *</label>
            <input type="text" id="hse-add-project" class="form-input" style="width:100%; font-size:0.85rem;" value="" required />
          </div>
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Address</label>
            <input type="text" id="hse-add-address" class="form-input" style="width:100%; font-size:0.85rem;" value="" />
          </div>
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Date *</label>
            <input type="date" id="hse-add-date" class="form-input" style="width:100%; font-size:0.85rem;" value="" required />
          </div>
        </div>
        <div style="margin-bottom:12px;">
          <label style="font-size:0.8rem; font-weight:700; color:#334155;">Equipment Name &amp; Number: GAS CUTTING SET &amp; *</label>
          <input type="text" id="hse-add-serial" class="form-input" style="width:100%; font-size:0.85rem;" value="" required />
        </div>
        <div style="max-height:280px; overflow-y:auto; border:1px solid #cbd5e1; border-radius:6px; margin-bottom:12px;">
          <table style="width:100%; border-collapse:collapse; font-size:0.78rem;">
            <thead>
              <tr style="background:#f1f5f9;">
                <th style="border:1px solid #cbd5e1; padding:5px; width:36px;">#</th>
                <th style="border:1px solid #cbd5e1; padding:5px; text-align:left;">Description</th>
                <th style="border:1px solid #cbd5e1; padding:5px; width:115px;">Yes / No</th>
                <th style="border:1px solid #cbd5e1; padding:5px; width:160px;">Remarks</th>
              </tr>
            </thead>
            <tbody>
              ${schema.items.map((desc, idx) => `
                <tr>
                  <td style="border:1px solid #cbd5e1; padding:5px; text-align:center;">${idx + 1}.</td>
                  <td style="border:1px solid #cbd5e1; padding:5px;">${escapeHtml(desc)}</td>
                  <td style="border:1px solid #cbd5e1; padding:5px; white-space:nowrap;">
                    <label style="margin-right:8px;"><input type="radio" name="hse-gc-${idx}" value="Yes" required /> Yes</label>
                    <label><input type="radio" name="hse-gc-${idx}" value="No" /> No</label>
                  </td>
                  <td style="border:1px solid #cbd5e1; padding:4px;">
                    <input type="text" id="hse-gc-rem-${idx}" class="form-input" style="width:100%; font-size:0.76rem; padding:3px 6px;" value="" />
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
        <div style="margin-bottom:12px; background:#f8fafc; padding:10px; border:1px solid #cbd5e1; border-radius:6px;">
          <label style="font-size:0.8rem; font-weight:700; color:#334155; display:block; margin-bottom:6px;">Equipment Fitness Verdict *</label>
          <label style="margin-right:18px; cursor:pointer;"><input type="radio" name="hse-gc-fit" value="FIT" required /> FIT</label>
          <label style="margin-right:18px; cursor:pointer;"><input type="radio" name="hse-gc-fit" value="PARTIALLY FIT" /> PARTIALLY FIT</label>
          <label style="cursor:pointer;"><input type="radio" name="hse-gc-fit" value="UNFIT" /> UNFIT</label>
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px; margin-bottom:12px;">
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Inspected By (Name) *</label>
            <input type="text" id="hse-add-inspector" class="form-input" style="width:100%; font-size:0.85rem; margin-bottom:6px;" value="" required />
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Signature with Date</label>
            <input type="text" id="hse-add-insp-sig" class="form-input" style="width:100%; font-size:0.85rem;" value="" />
          </div>
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Reviewed By (Name)</label>
            <input type="text" id="hse-add-rev-name" class="form-input" style="width:100%; font-size:0.85rem; margin-bottom:6px;" value="" />
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Signature with Date</label>
            <input type="text" id="hse-add-rev-sig" class="form-input" style="width:100%; font-size:0.85rem;" value="" />
          </div>
        </div>
      `;
    } else if (schema.mode === 'ladder') {
      let gIdx = 0;
      bodyHtml = `
        <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:12px; margin-bottom:12px;">
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Project Site *</label>
            <input type="text" id="hse-add-project" class="form-input" style="width:100%; font-size:0.85rem;" value="" required />
          </div>
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Date *</label>
            <input type="date" id="hse-add-date" class="form-input" style="width:100%; font-size:0.85rem;" value="" required />
          </div>
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Job Location *</label>
            <input type="text" id="hse-add-loc" class="form-input" style="width:100%; font-size:0.85rem;" value="" required />
          </div>
        </div>
        <div style="max-height:300px; overflow-y:auto; border:1px solid #cbd5e1; border-radius:6px; margin-bottom:12px;">
          <table style="width:100%; border-collapse:collapse; font-size:0.79rem;">
            ${schema.sections.map(sec => `
              <tr style="background:#f1f5f9; font-weight:800;">
                <td style="padding:6px 8px;">${escapeHtml(sec.heading)}</td>
                <td style="padding:6px 8px; width:145px; text-align:center;">O.K. / Not O.K.</td>
              </tr>
              ${sec.items.map(pt => {
                const i = gIdx++;
                return `
                  <tr style="border-top:1px solid #e2e8f0;">
                    <td style="padding:5px 8px;">${escapeHtml(pt)}</td>
                    <td style="padding:5px 8px; text-align:center; white-space:nowrap;">
                      <label style="margin-right:10px;"><input type="radio" name="hse-lad-${i}" value="O.K." required /> O.K.</label>
                      <label><input type="radio" name="hse-lad-${i}" value="Not O.K." /> Not O.K.</label>
                    </td>
                  </tr>
                `;
              }).join('')}
            `).join('')}
          </table>
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px; margin-bottom:12px;">
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Inspected by (Site Supervisor / Safety Officer) *</label>
            <input type="text" id="hse-add-inspector" class="form-input" style="width:100%; font-size:0.85rem;" value="" required />
          </div>
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Overall Audit Result *</label>
            <select id="hse-add-status" class="form-select" style="width:100%; font-size:0.85rem;" required>
              <option value="">-- Select --</option>
              <option value="Passed">✅ Passed</option>
              <option value="Action Required">⚠️ Action Required</option>
            </select>
          </div>
        </div>
      `;
    } else if (schema.mode === 'db_box') {
      const allDb = [...schema.leftItems, ...schema.rightItems];
      bodyHtml = `
        <div style="display:grid; grid-template-columns:repeat(5, 1fr); gap:8px; margin-bottom:12px;">
          <div>
            <label style="font-size:0.75rem; font-weight:700; color:#334155;">Issued By</label>
            <input type="text" id="hse-add-issued" class="form-input" style="width:100%; font-size:0.8rem;" value="" />
          </div>
          <div>
            <label style="font-size:0.75rem; font-weight:700; color:#334155;">Checked By *</label>
            <input type="text" id="hse-add-inspector" class="form-input" style="width:100%; font-size:0.8rem;" value="" required />
          </div>
          <div>
            <label style="font-size:0.75rem; font-weight:700; color:#334155;">Approved By</label>
            <input type="text" id="hse-add-approved" class="form-input" style="width:100%; font-size:0.8rem;" value="" />
          </div>
          <div>
            <label style="font-size:0.75rem; font-weight:700; color:#334155;">Date of Issue</label>
            <input type="date" id="hse-add-issue-date" class="form-input" style="width:100%; font-size:0.8rem;" value="" />
          </div>
          <div>
            <label style="font-size:0.75rem; font-weight:700; color:#334155;">Revision</label>
            <input type="text" id="hse-add-revision" class="form-input" style="width:100%; font-size:0.8rem;" value="" />
          </div>
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:12px; margin-bottom:12px;">
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Location *</label>
            <input type="text" id="hse-add-loc" class="form-input" style="width:100%; font-size:0.85rem;" value="" required />
          </div>
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Date *</label>
            <input type="date" id="hse-add-date" class="form-input" style="width:100%; font-size:0.85rem;" value="" required />
          </div>
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Overall Result *</label>
            <select id="hse-add-status" class="form-select" style="width:100%; font-size:0.85rem;" required>
              <option value="">-- Select --</option>
              <option value="Passed">✅ Passed</option>
              <option value="Action Required">⚠️ Action Required</option>
            </select>
          </div>
        </div>
        <div style="max-height:270px; overflow-y:auto; border:1px solid #cbd5e1; border-radius:6px; margin-bottom:12px;">
          <table style="width:100%; border-collapse:collapse; font-size:0.78rem;">
            <thead>
              <tr style="background:#f1f5f9;">
                <th style="border:1px solid #cbd5e1; padding:5px; width:40px;">S.N</th>
                <th style="border:1px solid #cbd5e1; padding:5px; text-align:left;">Item</th>
                <th style="border:1px solid #cbd5e1; padding:5px; width:120px; text-align:center;">Yes / No</th>
              </tr>
            </thead>
            <tbody>
              ${allDb.map((it, idx) => `
                <tr>
                  <td style="border:1px solid #cbd5e1; padding:5px; text-align:center; font-weight:700;">${it.sn}</td>
                  <td style="border:1px solid #cbd5e1; padding:5px;">${escapeHtml(it.label)}</td>
                  <td style="border:1px solid #cbd5e1; padding:5px; text-align:center; white-space:nowrap;">
                    <label style="margin-right:10px;"><input type="radio" name="hse-db-${idx}" value="Yes" required /> Yes</label>
                    <label><input type="radio" name="hse-db-${idx}" value="No" /> No</label>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px; margin-bottom:12px;">
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Signature of Concern Engineer</label>
            <input type="text" id="hse-add-eng-sig" class="form-input" style="width:100%; font-size:0.85rem;" value="" />
          </div>
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Signature of Safety Manager/Engineer/Officer</label>
            <input type="text" id="hse-add-safety-sig" class="form-input" style="width:100%; font-size:0.85rem;" value="" />
          </div>
        </div>
      `;
    } else if (schema.mode === 'chemical') {
      bodyHtml = `
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px; margin-bottom:12px;">
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Project Name *</label>
            <input type="text" id="hse-add-project" class="form-input" style="width:100%; font-size:0.85rem;" value="" required />
          </div>
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Location *</label>
            <input type="text" id="hse-add-loc" class="form-input" style="width:100%; font-size:0.85rem;" value="" required />
          </div>
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Date *</label>
            <input type="date" id="hse-add-date" class="form-input" style="width:100%; font-size:0.85rem;" value="" required />
          </div>
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Permit No.</label>
            <input type="text" id="hse-add-permit" class="form-input" style="width:100%; font-size:0.85rem;" value="" />
          </div>
        </div>
        <div style="max-height:270px; overflow-y:auto; border:1px solid #cbd5e1; border-radius:6px; margin-bottom:12px;">
          <table style="width:100%; border-collapse:collapse; font-size:0.78rem;">
            <thead>
              <tr style="background:#f1f5f9;">
                <th style="border:1px solid #cbd5e1; padding:5px; width:40px;">S. No</th>
                <th style="border:1px solid #cbd5e1; padding:5px; text-align:left;">Description</th>
                <th style="border:1px solid #cbd5e1; padding:5px; width:165px; text-align:center;">Yes / No / N/A</th>
              </tr>
            </thead>
            <tbody>
              ${schema.items.map((desc, idx) => `
                <tr>
                  <td style="border:1px solid #cbd5e1; padding:5px; text-align:center;">${idx + 1}</td>
                  <td style="border:1px solid #cbd5e1; padding:5px;">${escapeHtml(desc)}</td>
                  <td style="border:1px solid #cbd5e1; padding:5px; text-align:center; white-space:nowrap;">
                    <label style="margin-right:6px;"><input type="radio" name="hse-chem-${idx}" value="Yes" required /> Yes</label>
                    <label style="margin-right:6px;"><input type="radio" name="hse-chem-${idx}" value="No" /> No</label>
                    <label><input type="radio" name="hse-chem-${idx}" value="N/A" /> N/A</label>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
        <div style="margin-bottom:12px;">
          <label style="font-size:0.8rem; font-weight:700; color:#334155;">IF NO IS ANSWERED FOR ANY QUESTION, PROVIDE COMMENTS BELOW:</label>
          <textarea id="hse-add-remarks" class="form-input" rows="2" style="width:100%; font-size:0.85rem;"></textarea>
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:12px; margin-bottom:12px;">
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Signature of Store In-Charge</label>
            <input type="text" id="hse-add-store-sig" class="form-input" style="width:100%; font-size:0.85rem;" value="" />
          </div>
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Verified by HSE Officer *</label>
            <input type="text" id="hse-add-inspector" class="form-input" style="width:100%; font-size:0.85rem;" value="" required />
          </div>
          <div>
            <label style="font-size:0.8rem; font-weight:700; color:#334155;">Audit Result *</label>
            <select id="hse-add-status" class="form-select" style="width:100%; font-size:0.85rem;" required>
              <option value="">-- Select --</option>
              <option value="Passed">✅ Passed</option>
              <option value="Action Required">⚠️ Action Required</option>
            </select>
          </div>
        </div>
      `;
    }

    const reperformTarget = reperformRecord
      ? (reperformRecord.tool_serial || reperformRecord.project_name || reperformRecord.location || reperformRecord.jobsite_name || '')
      : '';
    const reperformBannerHtml = reperformRecord ? `
      <div style="background:#fef9c3; border:1.5px solid #eab308; border-radius:8px; padding:12px 14px; margin-bottom:14px; font-size:0.82rem; color:#713f12;">
        <div style="font-weight:800; color:#854d0e; margin-bottom:4px;">🔄 Re-Performing Checklist After Admin CAPA Clearance (${escapeHtml(reperformRecord.checklist_no || '')})</div>
        <div>Authorized by: <strong>${escapeHtml(reperformRecord.capa_cleared_by || 'Admin')}</strong>${reperformRecord.capa_remarks ? ` • Directive: <em>"${escapeHtml(reperformRecord.capa_remarks)}"</em>` : ''}</div>
        ${reperformTarget ? `<div>Previous Target / Location: <strong>${escapeHtml(reperformTarget)}</strong> • Previous Status: <strong>${escapeHtml(reperformRecord.compliance_status || '')}</strong></div>` : ''}
      </div>
    ` : (logNextRecord ? `
      <div style="background:#eff6ff; border:1.5px solid #3b82f6; border-radius:8px; padding:12px 14px; margin-bottom:14px; font-size:0.82rem; color:#1e3a8a;">
        <div style="font-weight:800; color:#1d4ed8; margin-bottom:4px;">📅 Continuing Annual Logbook Sheet (${escapeHtml(logNextRecord.checklist_no || '')} • Cycle ${escapeHtml(logNextRecord.cycle_year || '')})</div>
        <div>Next Period Auto-Selected: <strong>${escapeHtml(logNextRecord.next_period_label || logNextRecord.next_month_col || 'Next Period')}</strong>${logNextRecord.next_due_date ? ` (Due: ${ehsFormatDisplayDate(logNextRecord.next_due_date)})` : ''}. Enter this period's readings below — earlier periods remain preserved in the same sheet.</div>
      </div>
    ` : '');

    const modalTitlePrefix = reperformRecord ? '🔄 Re-Perform' : (logNextRecord ? `📅 Log ${escapeHtml(logNextRecord.next_day_name || logNextRecord.next_month_col || logNextRecord.next_period_label || 'Next')}` : '➕ Log');
    const modalBtnLabel = reperformRecord
      ? '✓ Submit Re-Inspection & Update Result'
      : (logNextRecord ? `✓ Save ${escapeHtml(logNextRecord.next_day_name || logNextRecord.next_month_col || logNextRecord.next_period_label || 'Next Period')} into Sheet` : '✓ Save Checklist Entry');

    root.innerHTML = `
      <div class="modal-backdrop" id="ehs-hse-add-modal" style="position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(15,23,42,0.65); display:flex; align-items:center; justify-content:center; z-index:9999; padding:16px;">
        <div class="modal-content" style="background:#ffffff; border-radius:12px; width:100%; max-width:920px; max-height:92vh; overflow-y:auto; box-shadow:0 20px 25px -5px rgba(0,0,0,0.25);">
          <div style="padding:14px 20px; border-bottom:1px solid #e2e8f0; display:flex; justify-content:space-between; align-items:center; position:sticky; top:0; background:#ffffff; z-index:2;">
            <div>
              <h4 style="margin:0; font-size:1.05rem; color:#0f172a; font-weight:700;">${modalTitlePrefix} ${escapeHtml(chk.label)}</h4>
              <div style="font-size:0.75rem; color:#64748b;">${escapeHtml(chk.docNo)} • Branch: ${capitalize(scopedBranch)}${(reperformRecord || logNextRecord) ? ` • Ref: ${escapeHtml((reperformRecord || logNextRecord).checklist_no || '')}` : ''}</div>
            </div>
            <button id="hse-modal-close" type="button" style="border:none; background:transparent; font-size:1.3rem; color:#64748b; cursor:pointer;">✕</button>
          </div>
          <form id="ehs-hse-entry-form" style="padding:20px;">
            ${reperformBannerHtml}
            ${bodyHtml}
            <div style="display:flex; justify-content:flex-end; gap:10px; margin-top:16px; padding-top:14px; border-top:1px solid #e2e8f0;">
              <button type="button" id="hse-modal-cancel" class="btn btn-outline" style="font-size:0.85rem;">Cancel</button>
              <button type="submit" class="btn btn-primary" style="background:#059669; border-color:#059669; font-size:0.85rem; font-weight:700;">
                ${modalBtnLabel}
              </button>
            </div>
          </form>
        </div>
      </div>
    `;

    // When continuing an existing weekly/annual sheet (logNextRecord), auto-select the next period and retain sheet identifiers
    // (Fresh + Add Checklist Entry leaves every single input, select, date, and radio strictly blank.)
    const seedRecord = logNextRecord || reperformRecord;
    if (seedRecord) {
      const setVal = (id, v) => {
        const el = document.getElementById(id);
        if (el && v !== undefined && v !== null && String(v) !== '') el.value = String(v);
      };
      setVal('hse-add-serial', seedRecord.tool_serial);
      setVal('hse-add-project', seedRecord.project_name);
      setVal('hse-add-jobsite', seedRecord.jobsite_name);
      setVal('hse-add-activity', seedRecord.activity_ongoing);
      setVal('hse-add-floor', seedRecord.floor);
      setVal('hse-add-contractor', seedRecord.contractor_name);
      setVal('hse-add-exttype', seedRecord.extinguisher_type);
      setVal('hse-add-address', seedRecord.address);
      setVal('hse-add-loc', seedRecord.location);
      setVal('hse-add-permit', seedRecord.permit_no);
      setVal('hse-add-issued', seedRecord.issued_by);
      setVal('hse-add-revision', seedRecord.revision);
      if (logNextRecord && logNextRecord.next_month_col) {
        setVal('hse-add-month-col', logNextRecord.next_month_col);
      } else if (reperformRecord && reperformRecord.month_inspected) {
        setVal('hse-add-month-col', reperformRecord.month_inspected);
      }
      if (schema.mode === 'gss_weekly') {
        if (logNextRecord && logNextRecord.next_due_date) setVal('hse-add-date', logNextRecord.next_due_date);
        if (logNextRecord && logNextRecord.next_day_name) setVal('hse-add-day', logNextRecord.next_day_name);
        else if (reperformRecord && reperformRecord.day_of_week) setVal('hse-add-day', reperformRecord.day_of_week);
      }
    }

    // Auto-sync weekday dropdown when user picks an inspection date on F13 GSS modal
    if (schema.mode === 'gss_weekly') {
      document.getElementById('hse-add-date')?.addEventListener('change', (ev) => {
        const valStr = ev.target && ev.target.value ? ev.target.value : '';
        const m = valStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
        const daySel = document.getElementById('hse-add-day');
        if (m && daySel) {
          const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
          const names = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
          daySel.value = names[dt.getDay()];
        }
      });
    }

    const close = () => { root.innerHTML = ''; };
    document.getElementById('hse-modal-close')?.addEventListener('click', close);
    document.getElementById('hse-modal-cancel')?.addEventListener('click', close);

    // Dynamic row add/remove for Toolbox Talk
    if (schema.mode === 'toolbox') {
      const tbody = document.getElementById('hse-tbt-rows');
      const reindexTbt = () => {
        if (!tbody) return;
        tbody.querySelectorAll('tr').forEach((tr, idx) => {
          const td0 = tr.querySelector('td');
          if (td0) td0.textContent = String(idx + 1);
        });
      };
      tbody?.addEventListener('click', (ev) => {
        if (ev.target && ev.target.classList.contains('tbt-rem')) {
          if (tbody.querySelectorAll('tr').length > 1) {
            ev.target.closest('tr')?.remove();
            reindexTbt();
          }
        }
      });
      document.getElementById('hse-tbt-add-row')?.addEventListener('click', () => {
        if (!tbody) return;
        const n = tbody.querySelectorAll('tr').length + 1;
        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td style="border:1px solid #cbd5e1; padding:4px; text-align:center;">${n}</td>
          <td style="border:1px solid #cbd5e1; padding:4px;"><input type="text" class="form-input tbt-name" style="width:100%; font-size:0.8rem; padding:4px 6px;" value="" /></td>
          <td style="border:1px solid #cbd5e1; padding:4px;"><input type="text" class="form-input tbt-sig" style="width:100%; font-size:0.8rem; padding:4px 6px;" value="" /></td>
          <td style="border:1px solid #cbd5e1; padding:4px; text-align:center;"><button type="button" class="tbt-rem" style="border:none; background:none; color:#dc2626; cursor:pointer;">✕</button></td>
        `;
        tbody.appendChild(tr);
      });
    }

    document.getElementById('ehs-hse-entry-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const getRadioVal = (name) => document.querySelector(`input[name="${name}"]:checked`)?.value || '';

      const payload = {
        checklist_type: chkType,
        branch: scopedBranch,
        inspection_date: document.getElementById('hse-add-date')?.value || '',
        inspector_name: document.getElementById('hse-add-inspector')?.value?.trim() || '',
        compliance_status: document.getElementById('hse-add-status')?.value || ''
      };

      if (schema.mode === 'monthly_grid') {
        const monthCol = document.getElementById('hse-add-month-col')?.value || '';
        const responses = schema.points.map((_, idx) => getRadioVal(`hse-pt-${idx}`));
        const grid_marks = {};
        responses.forEach((ans, idx) => {
          if (monthCol && ans) grid_marks[idx] = { [monthCol]: ans };
        });
        payload.tool_serial = document.getElementById('hse-add-serial')?.value?.trim() || '';
        payload.project_name = document.getElementById('hse-add-project')?.value?.trim() || '';
        payload.location = payload.project_name;
        payload.month_inspected = monthCol;
        payload.point_responses = responses;
        payload.grid_marks = grid_marks;
        payload.inspector_signature = document.getElementById('hse-add-sig')?.value?.trim() || '';
      } else if (schema.mode === 'gss_weekly') {
        const totalPts = schema.sections.reduce((acc, s) => acc + s.items.length, 0);
        const point_responses = {};
        for (let i = 0; i < totalPts; i++) point_responses[i] = getRadioVal(`hse-gss-${i}`);
        payload.jobsite_name = document.getElementById('hse-add-jobsite')?.value?.trim() || '';
        payload.location = payload.jobsite_name;
        payload.day_of_week = document.getElementById('hse-add-day')?.value || '';
        payload.activity_ongoing = document.getElementById('hse-add-activity')?.value?.trim() || '';
        payload.inspector_signature = document.getElementById('hse-add-sig')?.value?.trim() || '';
        payload.point_responses = point_responses;
      } else if (schema.mode === 'toolbox') {
        const attendees = [];
        document.querySelectorAll('#hse-tbt-rows tr').forEach((tr, idx) => {
          const nm = tr.querySelector('.tbt-name')?.value?.trim() || '';
          const sg = tr.querySelector('.tbt-sig')?.value?.trim() || '';
          if (nm || sg) attendees.push({ sno: idx + 1, name: nm, signature: sg });
        });
        payload.project_name = document.getElementById('hse-add-project')?.value?.trim() || '';
        payload.location = payload.project_name;
        payload.training_time = document.getElementById('hse-add-time')?.value || '';
        payload.topic = document.getElementById('hse-add-topic')?.value?.trim() || '';
        payload.attendees = attendees;
        payload.compliance_status = 'Passed';
      } else if (schema.mode === 'fire_extinguisher') {
        const unit_grid = {};
        document.querySelectorAll('.fe-cell').forEach(sel => {
          if (sel.value) {
            const r = sel.dataset.row;
            const u = sel.dataset.unit;
            if (!unit_grid[r]) unit_grid[r] = {};
            unit_grid[r][u] = sel.value;
          }
        });
        payload.project_name = document.getElementById('hse-add-project')?.value?.trim() || '';
        payload.floor = document.getElementById('hse-add-floor')?.value?.trim() || '';
        payload.contractor_name = document.getElementById('hse-add-contractor')?.value?.trim() || '';
        payload.extinguisher_type = document.getElementById('hse-add-exttype')?.value?.trim() || '';
        payload.tool_serial = payload.extinguisher_type;
        payload.location = [payload.project_name, payload.floor].filter(Boolean).join(' - ');
        payload.unit_grid = unit_grid;
        payload.contractor_officer_name = payload.inspector_name;
        payload.contractor_officer_sig = document.getElementById('hse-add-co-sig')?.value?.trim() || '';
        payload.contractor_officer_date = document.getElementById('hse-add-co-date')?.value || '';
        payload.pmc_name = document.getElementById('hse-add-pmc-name')?.value?.trim() || '';
        payload.pmc_sig = document.getElementById('hse-add-pmc-sig')?.value?.trim() || '';
        payload.pmc_date = document.getElementById('hse-add-pmc-date')?.value || '';
      } else if (schema.mode === 'gas_cutting') {
        const point_rows = schema.items.map((_, idx) => ({
          status: getRadioVal(`hse-gc-${idx}`),
          remark: document.getElementById(`hse-gc-rem-${idx}`)?.value?.trim() || ''
        }));
        const fit = getRadioVal('hse-gc-fit');
        payload.project_name = document.getElementById('hse-add-project')?.value?.trim() || '';
        payload.address = document.getElementById('hse-add-address')?.value?.trim() || '';
        payload.tool_serial = document.getElementById('hse-add-serial')?.value?.trim() || '';
        payload.location = payload.project_name;
        payload.point_rows = point_rows;
        payload.equipment_fit_status = fit;
        payload.compliance_status = fit || 'Passed';
        payload.inspected_sig_date = document.getElementById('hse-add-insp-sig')?.value?.trim() || '';
        payload.reviewed_by_name = document.getElementById('hse-add-rev-name')?.value?.trim() || '';
        payload.reviewed_sig_date = document.getElementById('hse-add-rev-sig')?.value?.trim() || '';
      } else if (schema.mode === 'ladder') {
        const totalPts = schema.sections.reduce((acc, s) => acc + s.items.length, 0);
        const point_responses = {};
        for (let i = 0; i < totalPts; i++) point_responses[i] = getRadioVal(`hse-lad-${i}`);
        payload.project_name = document.getElementById('hse-add-project')?.value?.trim() || '';
        payload.location = document.getElementById('hse-add-loc')?.value?.trim() || '';
        payload.point_responses = point_responses;
      } else if (schema.mode === 'db_box') {
        const allDb = [...schema.leftItems, ...schema.rightItems];
        const point_responses = {};
        allDb.forEach((it, idx) => { point_responses[it.sn] = getRadioVal(`hse-db-${idx}`); });
        payload.issued_by = document.getElementById('hse-add-issued')?.value?.trim() || '';
        payload.checked_by = payload.inspector_name;
        payload.approved_by = document.getElementById('hse-add-approved')?.value?.trim() || '';
        payload.date_of_issue = document.getElementById('hse-add-issue-date')?.value || '';
        payload.revision = document.getElementById('hse-add-revision')?.value?.trim() || '';
        payload.location = document.getElementById('hse-add-loc')?.value?.trim() || '';
        payload.concern_engineer_sig = document.getElementById('hse-add-eng-sig')?.value?.trim() || '';
        payload.safety_officer_sig = document.getElementById('hse-add-safety-sig')?.value?.trim() || '';
        payload.point_responses = point_responses;
      } else if (schema.mode === 'chemical') {
        const point_responses = {};
        schema.items.forEach((_, idx) => { point_responses[idx] = getRadioVal(`hse-chem-${idx}`); });
        payload.project_name = document.getElementById('hse-add-project')?.value?.trim() || '';
        payload.location = document.getElementById('hse-add-loc')?.value?.trim() || '';
        payload.permit_no = document.getElementById('hse-add-permit')?.value?.trim() || '';
        payload.remarks = document.getElementById('hse-add-remarks')?.value?.trim() || '';
        payload.store_incharge_sig = document.getElementById('hse-add-store-sig')?.value?.trim() || '';
        payload.hse_officer_sig = payload.inspector_name;
        payload.point_responses = point_responses;
      }

      try {
        let endpoint = '/ehs/checklists';
        let method = 'POST';
        let successMsg = 'Checklist entry logged successfully!';
        if (reperformRecord) {
          endpoint = `/ehs/checklists/${reperformRecord.id}/reperform`;
          method = 'PUT';
          successMsg = 'Checklist re-performed and updated successfully!';
        } else if (logNextRecord) {
          endpoint = `/ehs/checklists/${logNextRecord.id}/log-period`;
          method = 'PUT';
          successMsg = `${logNextRecord.next_period_label || 'Next period'} logged into annual sheet!`;
        }
        const res = await apiFetch(endpoint, {
          method,
          body: JSON.stringify(payload)
        });
        if (res && res.ok) {
          showToast(successMsg, 'success');
          close();
          loadHseChecklistTable();
          loadEhsMetrics();
          loadHsePeriodicityStatus();
          if (typeof loadNotifications === 'function') loadNotifications();
        } else {
          const err = await res.json().catch(() => ({}));
          showToast(err.error || 'Failed to save checklist entry', 'error');
        }
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  // Modal: View Saved HSE Checklist Record in Exact Official Document Format
  function openViewHseModal(chk) {
    const root = document.getElementById('ehs-modal-root');
    if (!root) return;

    const meta = EHS_HSE_CHECKLISTS.find(c => c.id === chk.checklist_type) || { label: 'HSE Checklist', docNo: '-' };
    const periodLogsList = Array.isArray(chk.period_logs)
      ? chk.period_logs
      : (chk.period_logs && typeof chk.period_logs === 'object' ? Object.values(chk.period_logs) : []);
    const isDailyWeekly = chk.checklist_type === 'hse_gss';
    const hasCycleLog = periodLogsList.length > 0 || chk.cycle_year || chk.cycle_week;

    const cycleLogHtml = hasCycleLog ? `
      <div style="margin-top:14px; background:#ffffff; border:1px solid #cbd5e1; border-radius:8px; padding:12px 16px; font-size:0.8rem; color:#334155;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:8px;">
          <div style="font-weight:800; color:#0f172a;">📅 ${isDailyWeekly ? `Weekly Log (${escapeHtml(chk.cycle_week || '')}) • ${periodLogsList.length} Day(s) Recorded` : `Annual Cycle Log (${escapeHtml(chk.cycle_year || '')}) • ${periodLogsList.length} Period(s) Recorded`}</div>
          <span style="font-size:0.74rem; color:#475569;">
            ${chk.cycle_completed ? (isDailyWeekly ? '🏁 Week Complete' : '🏁 Cycle Complete') : (chk.next_due_date ? `Next Due: <strong>${escapeHtml(chk.next_period_label || '')}</strong> (${ehsFormatDisplayDate(chk.next_due_date)})` : '')}
          </span>
        </div>
        ${periodLogsList.length > 0 ? `
          <div style="overflow-x:auto;">
            <table style="width:100%; border-collapse:collapse; font-size:0.76rem;">
              <thead>
                <tr style="background:#f8fafc; border-bottom:1px solid #cbd5e1; text-align:left;">
                  <th style="padding:5px 8px;">Period</th>
                  <th style="padding:5px 8px;">Date</th>
                  <th style="padding:5px 8px;">Inspector / By</th>
                  <th style="padding:5px 8px;">Result / NP Reason</th>
                </tr>
              </thead>
              <tbody>
                ${periodLogsList.map((pl, pIdx) => {
                  const isNpEntry = pl.status === 'NP';
                  const badgeHtml = isNpEntry
                    ? `<span style="background:#fee2e2; color:#991b1b; padding:1px 6px; border-radius:4px; font-weight:800; font-size:0.7rem;">🚫 NP</span>`
                    : `<span style="background:#ecfdf5; color:#047857; padding:1px 6px; border-radius:4px; font-weight:700; font-size:0.7rem;">${escapeHtml(pl.compliance_status || 'Passed')}</span>`;
                  return `
                    <tr style="border-bottom:1px solid #f1f5f9;">
                      <td style="padding:5px 8px; font-weight:700; color:#1e293b;">${escapeHtml(pl.period_label || pl.month_col || pl.period_key || `Period ${pIdx + 1}`)}</td>
                      <td style="padding:5px 8px;">${ehsFormatDisplayDate(pl.inspection_date) || '—'}</td>
                      <td style="padding:5px 8px;">${escapeHtml(pl.inspector_name || pl.logged_by || '—')}</td>
                      <td style="padding:5px 8px;">${badgeHtml}${pl.reason ? ` — <span style="color:#991b1b; font-style:italic;">"${escapeHtml(pl.reason)}"</span>` : ''}</td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        ` : ''}
      </div>
    ` : '';

    const hasCapaTrail = Boolean(chk.capa_cleared_by || chk.reperformed_at || (Array.isArray(chk.reperform_history) && chk.reperform_history.length > 0));
    const capaTrailHtml = hasCapaTrail ? `
      <div style="margin-top:14px; background:#ffffff; border:1px solid #cbd5e1; border-radius:8px; padding:12px 16px; font-size:0.8rem; color:#334155;">
        <div style="font-weight:800; color:#0f172a; margin-bottom:6px;">🛡️ Corrective Action &amp; Re-Inspection Audit Trail</div>
        ${chk.capa_cleared_by ? `<div><strong>Admin CAPA Clearance:</strong> ${escapeHtml(chk.capa_cleared_by)} (${ehsFormatDisplayDate((chk.capa_cleared_at || '').split('T')[0])})${chk.capa_remarks ? ` — <em>"${escapeHtml(chk.capa_remarks)}"</em>` : ''}</div>` : ''}
        ${chk.reperformed_at ? `<div style="margin-top:3px;"><strong>Re-Performed By:</strong> ${escapeHtml(chk.reperformed_by || 'EH&S Dept')} (${ehsFormatDisplayDate((chk.reperformed_at || '').split('T')[0])}) → <strong>${escapeHtml(chk.compliance_status || '')}</strong></div>` : ''}
        ${Array.isArray(chk.reperform_history) && chk.reperform_history.length > 0 ? `
          <div style="margin-top:4px; color:#64748b; font-size:0.75rem;">
            Prior Audit: ${chk.reperform_history.map(h => `${ehsFormatDisplayDate(h.inspection_date) || '—'} by ${escapeHtml(h.inspector_name || '—')} (${escapeHtml(h.compliance_status || 'Action Required')})`).join(' → ')}
          </div>
        ` : ''}
      </div>
    ` : '';

    root.innerHTML = `
      <div class="modal-backdrop" id="ehs-hse-view-modal" style="position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(15,23,42,0.65); display:flex; align-items:center; justify-content:center; z-index:9999; padding:16px;">
        <div class="modal-content" style="background:#ffffff; border-radius:12px; width:100%; max-width:940px; max-height:92vh; overflow-y:auto; box-shadow:0 20px 25px -5px rgba(0,0,0,0.25);">
          <div style="padding:14px 20px; border-bottom:1px solid #e2e8f0; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; position:sticky; top:0; background:#ffffff; z-index:2;">
            <div>
              <h4 style="margin:0; font-size:1.05rem; color:#0f172a; font-weight:700;">${escapeHtml(chk.checklist_no || 'Checklist Record')} • ${escapeHtml(meta.label)}</h4>
              <div style="font-size:0.75rem; color:#64748b;">Branch: ${capitalize(chk.branch || scopedBranch)} • Logged by: ${escapeHtml(chk.created_by || '—')}</div>
            </div>
            <div style="display:flex; align-items:center; gap:8px;">
              <button id="hse-view-download-btn" type="button" class="btn btn-primary btn-sm" style="background:#4f46e5; border-color:#4f46e5; display:inline-flex; align-items:center; gap:6px; font-weight:600;">
                <span>📥</span> Download
              </button>
              <button id="hse-view-close" type="button" style="border:none; background:transparent; font-size:1.3rem; color:#64748b; cursor:pointer;">✕</button>
            </div>
          </div>
          <div style="padding:20px; background:#f1f5f9;">
            <div id="hse-view-download-area">
              <div id="hse-view-format-preview">
                ${buildOfficialHseFormatHtml(chk.checklist_type, chk)}
              </div>
              ${cycleLogHtml}
              ${capaTrailHtml}
            </div>
            <div style="display:flex; justify-content:flex-end; margin-top:16px;">
              <button id="hse-view-dismiss" type="button" class="btn btn-outline" style="font-size:0.85rem; background:#ffffff;">Close</button>
            </div>
          </div>
        </div>
      </div>
    `;

    const close = () => { root.innerHTML = ''; };
    document.getElementById('hse-view-close')?.addEventListener('click', close);
    document.getElementById('hse-view-dismiss')?.addEventListener('click', close);
    document.getElementById('hse-view-download-btn')?.addEventListener('click', () => {
      downloadEhsFormattedSheet(
        document.getElementById('hse-view-download-area'),
        `${chk.checklist_no || 'hse-checklist'}_${chk.checklist_type || ''}`,
        `${chk.checklist_no || 'Checklist'} - ${meta.label}`,
        'landscape'
      );
    });
  }

  switchMainEhsTab(ehsActiveMainTab, false);
  loadEhsMetrics();

  // Real-time monitor: automatically refresh HSE periodicity, notifications, and due/completed states across day/month boundaries
  if (window.__ehsRealtimeMonitorInterval) {
    clearInterval(window.__ehsRealtimeMonitorInterval);
    window.__ehsRealtimeMonitorInterval = null;
  }
  const getLocalYmdNow = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  let lastCheckedYmd = getLocalYmdNow();
  window.__ehsRealtimeMonitorInterval = setInterval(async () => {
    const stillMounted = Boolean(document.getElementById('ehs-hse-table-container') || document.getElementById('ehs-pending-table-container') || document.getElementById('ehs-records-table-container'));
    if (!stillMounted) {
      clearInterval(window.__ehsRealtimeMonitorInterval);
      window.__ehsRealtimeMonitorInterval = null;
      return;
    }
    const curYmd = getLocalYmdNow();
    const prevOverdue = hsePeriodicityStatusMap && ehsSelectedHseChecklist && hsePeriodicityStatusMap[ehsSelectedHseChecklist]
      ? Boolean(hsePeriodicityStatusMap[ehsSelectedHseChecklist].isOverdue)
      : null;
    await loadHsePeriodicityStatus();
    const curOverdue = hsePeriodicityStatusMap && ehsSelectedHseChecklist && hsePeriodicityStatusMap[ehsSelectedHseChecklist]
      ? Boolean(hsePeriodicityStatusMap[ehsSelectedHseChecklist].isOverdue)
      : null;
    const modalOpen = Boolean(document.querySelector('#ehs-modal-root .modal-backdrop'));
    if (!modalOpen && (curYmd !== lastCheckedYmd || prevOverdue !== curOverdue)) {
      lastCheckedYmd = curYmd;
      if (ehsActiveMainTab === 'hse' && ehsSelectedHseChecklist) loadHseChecklistTable();
      if (ehsActiveMainTab === 'pending') loadHsePendingTable();
      loadEhsMetrics();
    } else {
      lastCheckedYmd = curYmd;
    }
  }, 30000);
}


// ─── Coming Soon Panel ──────────────────────────────────────────────────────
function renderComingSoon(container, info) {
  container.innerHTML = `
    <div class="empty-state" style="padding:64px 24px;">
      <div class="empty-state-icon" style="font-size:3rem;">${info.icon}</div>
      <h3 style="margin-bottom:6px; color:var(--text-primary);">${info.label} Department</h3>
      <p>${info.desc}</p>
      <p style="margin-top:8px; font-size:0.78rem; color:var(--text-muted);">This module will be available in the next phase.</p>
    </div>
  `;
}

// ─── Power Modal ─────────────────────────────────────────────────────────────
let isPowerModalSetup = false;

function setupPowerModal(user) {
  const modal = document.getElementById('power-modal');
  const closeBtn = document.getElementById('power-modal-close');
  const cancelBtn = document.getElementById('power-modal-cancel');
  const saveBtn = document.getElementById('power-modal-save');

  if (!modal || isPowerModalSetup) return;
  isPowerModalSetup = true;

  [closeBtn, cancelBtn].forEach(b => b && b.addEventListener('click', () => modal.classList.add('hidden')));
  modal.addEventListener('click', (e) => { if (e.target === modal) modal.classList.add('hidden'); });

  if (saveBtn) {
    saveBtn.addEventListener('click', async () => {
      saveBtn.disabled = true;
      const checkboxes = document.querySelectorAll('#power-dept-list input[type="checkbox"]');
      const requests = [];

      for (const cb of checkboxes) {
        const checkedDept = cb.dataset.dept;
        let roleToGrant, deptToAccess;

        if (powerModalTargetDept === 'users') {
          roleToGrant = 'manager';
          deptToAccess = 'users';
        } else {
          roleToGrant = powerModalTargetDept;
          deptToAccess = checkedDept;
        }

        const existing = existingGrants.find(g =>
          (g.granted_to_role || '').toLowerCase() === (roleToGrant || '').toLowerCase() &&
          (g.granted_branch || '').toLowerCase() === (currentBranch || '').toLowerCase() &&
          (g.granted_dept || '').toLowerCase() === (deptToAccess || '').toLowerCase()
        );

        if (cb.checked) {
          if (!existing) {
            requests.push(apiFetch('/users/power-grants', {
              method: 'POST',
              body: JSON.stringify({
                granted_to_role: roleToGrant,
                granted_branch: currentBranch,
                granted_dept: deptToAccess,
              }),
            }));
          }
        } else {
          if (existing) {
            requests.push(apiFetch(`/users/power-grants/${existing.id}`, { method: 'DELETE' }));
          }
        }
      }

      try {
        await Promise.all(requests);

        // Refresh grants
        const res = await apiFetch('/users/power-grants');
        if (res && res.ok) existingGrants = await res.json();

        showToast('Power settings saved', 'success');
        modal.classList.add('hidden');
      } catch (err) {
        showToast('Failed to save power settings', 'error');
      } finally {
        saveBtn.disabled = false;
      }
    });
  }
}

async function openPowerModal(targetDept, user) {
  powerModalTargetDept = targetDept;
  const modal = document.getElementById('power-modal');
  const titleEl = document.getElementById('power-modal-title');
  const descEl = document.getElementById('power-modal-desc');

  if (!modal) return;

  // Always load latest power grants when opening modal
  try {
    const res = await apiFetch('/users/power-grants');
    if (res && res.ok) existingGrants = await res.json();
  } catch (e) { }

  const info = DEPT_LABELS[targetDept] || { label: capitalize(targetDept), icon: '⚡' };
  if (titleEl) titleEl.textContent = `${info.icon} Power Settings — ${info.label}`;

  if (descEl) {
    if (targetDept === 'users') {
      descEl.innerHTML = `Select which roles can access <strong id="power-target-dept">${info.label}</strong> department:`;
    } else {
      descEl.innerHTML = `Select which departments <strong id="power-target-dept">${info.label}</strong> department can access:`;
    }
  }

  renderPowerModalList(targetDept);
  modal.classList.remove('hidden');
}

function renderPowerModalList(targetDept) {
  const listEl = document.getElementById('power-dept-list');
  if (!listEl) return;

  if (targetDept === 'users') {
    const existing = existingGrants.find(g =>
      (g.granted_to_role || '').toLowerCase() === 'manager' &&
      (g.granted_branch || '').toLowerCase() === (currentBranch || '').toLowerCase() &&
      (g.granted_dept || '').toLowerCase() === 'users'
    );
    const hasGrant = !!existing;
    listEl.innerHTML = `
      <div class="power-dept-item ${hasGrant ? 'active-grant' : ''}">
        <label>
          <input type="checkbox" data-dept="manager" ${hasGrant ? 'checked' : ''}>
          👔 ${capitalize(currentBranch || '')} Branch Manager
        </label>
        <div style="display:flex; align-items:center; gap:8px;">
          ${hasGrant ? `
            <span class="badge-grant-active">Active</span>
            <button class="btn-revert-dept-power" data-dept="manager" data-grant-id="${existing.id}" title="Revert Manager Access">🔄 Revert</button>
          ` : `
            <span style="font-size:0.72rem; color:var(--text-muted);">View-only</span>
          `}
        </div>
      </div>
    `;
  } else {
    const otherDepts = GRANTABLE_DEPTS.filter(d => d !== targetDept && d !== 'maintainance');
    listEl.innerHTML = otherDepts.map(dept => {
      const existing = existingGrants.find(g =>
        (g.granted_to_role || '').toLowerCase() === (targetDept || '').toLowerCase() &&
        (g.granted_branch || '').toLowerCase() === (currentBranch || '').toLowerCase() &&
        (g.granted_dept || '').toLowerCase() === (dept || '').toLowerCase()
      );
      const hasGrant = !!existing;
      const deptInfo = DEPT_LABELS[dept] || { label: capitalize(dept), icon: '📁' };
      return `
        <div class="power-dept-item ${hasGrant ? 'active-grant' : ''}">
          <label>
            <input type="checkbox" data-dept="${dept}" ${hasGrant ? 'checked' : ''}>
            ${deptInfo.icon} ${deptInfo.label}
          </label>
          <div style="display:flex; align-items:center; gap:8px;">
            ${hasGrant ? `
              <span class="badge-grant-active">Granted</span>
              <button class="btn-revert-dept-power" data-dept="${dept}" data-grant-id="${existing.id}" title="Revert power for ${deptInfo.label}">🔄 Revert</button>
            ` : `
              <span style="font-size:0.72rem; color:var(--text-muted);">${capitalize(currentBranch || '')}</span>
            `}
          </div>
        </div>
      `;
    }).join('');
  }

  // Attach Revert button listeners
  listEl.querySelectorAll('.btn-revert-dept-power').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const grantId = btn.dataset.grantId;
      const dept = btn.dataset.dept;
      const deptName = (DEPT_LABELS[dept] || {}).label || capitalize(dept);

      btn.disabled = true;
      btn.textContent = 'Reverting...';

      try {
        const res = await apiFetch(`/users/power-grants/${grantId}`, { method: 'DELETE' });
        if (res && res.ok) {
          showToast(`Power access for ${deptName} reverted`, 'success');
          // Refresh existingGrants and re-render list
          const fetchRes = await apiFetch('/users/power-grants');
          if (fetchRes && fetchRes.ok) existingGrants = await fetchRes.json();
          renderPowerModalList(targetDept);
        } else {
          showToast('Failed to revert power', 'error');
          btn.disabled = false;
          btn.textContent = '🔄 Revert';
        }
      } catch (err) {
        showToast('Error reverting power', 'error');
        btn.disabled = false;
        btn.textContent = '🔄 Revert';
      }
    });
  });
}

// ─── Balance Panel ──────────────────────────────────────────────────
let activeBalanceCategoryTab = 'raw_materials';

const BALANCE_CATEGORIES = [
  { id: 'raw_materials', label: 'Raw Materials', icon: '📥', colName: 'RAW MATERIAL NAME', singular: 'Raw Material' },
  { id: 'consumable_items', label: 'Consumable Materials', icon: '🧰', colName: 'CONSUMABLE MATERIAL NAME', singular: 'Consumable Material' },
  { id: 'electric_materials', label: 'Electric Materials', icon: '⚡', colName: 'ELECTRIC MATERIAL NAME', singular: 'Electric Material' },
  { id: 'tools', label: 'Tools', icon: '🛠️', colName: 'TOOL NAME', singular: 'Tool' }
];

async function renderBalancePanel(container, role, user) {
  const scopedBranch = (currentBranch || user.branch || 'maalur').toLowerCase();
  const isPurchase = (user && user.role === 'purchase');
  const isConsumption = (user && user.role === 'consumption');
  const showOrderReqCol = !isConsumption;
  const tableColspan = showOrderReqCol ? 9 : 8;

  let allMaterialsData = {
    raw_materials: [],
    consumable_items: [],
    electric_materials: [],
    tools: []
  };

  const currentTabConfig = BALANCE_CATEGORIES.find(c => c.id === activeBalanceCategoryTab) || BALANCE_CATEGORIES[0];
  const PAGE_SIZE = 50;
  let balanceCurrentPage = 1;
  let currentFilteredList = [];
  let fromDateVal = '';
  let toDateVal = '';

  container.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:14px; flex-wrap:wrap; gap:12px;">
      <div>
        <div style="display:flex; align-items:center; gap:8px;">
          <span style="font-size:1.4rem;">⚖️</span>
          <div>
            <h3 style="margin:0; font-size:1.25rem; color:var(--text-primary); font-weight:800; letter-spacing:-0.01em;">Materials Balance & Procurement Stock</h3>
            <p style="margin:1px 0 0; font-size:0.8rem; color:var(--text-second); font-weight:500;">
              ${capitalize(scopedBranch)} Branch • Real-time tracking of PO Orders, Inward Receipts, Consumption & Stock
            </p>
          </div>
        </div>
      </div>
      <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin-left:auto;">
        <div style="position:relative;">
          <input type="text" id="balance-search-input" placeholder="🔍 Search ${escapeHtml(currentTabConfig.singular)}..." style="width:165px; height:30px; padding:3px 10px; font-size:0.8rem; border:1px solid #cbd5e1; border-radius:6px; background:#ffffff; color:#1e293b;" />
        </div>
        
        <!-- Open Calendar & Combined 4-Subtabs Excel Download Group (Rightmost End) -->
        <div class="balance-download-group" id="balance-download-group" style="margin:0; padding:2px 8px; border-radius:6px; height:30px; display:inline-flex; align-items:center; gap:6px;">
          <div class="export-date-field">
            <label for="balance-from-date" style="font-size:0.75rem;">📅 From:</label>
            <input type="date" id="balance-from-date" title="Select From Date" style="height:24px; font-size:0.75rem; padding:1px 4px;">
          </div>
          <div class="export-date-field">
            <label for="balance-to-date" style="font-size:0.75rem;">To:</label>
            <input type="date" id="balance-to-date" title="Select To Date" style="height:24px; font-size:0.75rem; padding:1px 4px;">
          </div>
          <button id="export-all-balance-excel-btn" class="btn btn-outline btn-sm" style="padding:2px 8px; font-size:0.76rem; font-weight:700; color:#0f766e; border-color:#99f6e4; background:#f0fdfa; height:24px; display:inline-flex; align-items:center; gap:4px; cursor:pointer;" title="Download All 4 Subtabs in One Excel Workbook">
            📥 Export All Excel
          </button>
        </div>

        <button id="refresh-balance-btn" class="btn btn-sm" style="padding:2px 8px; height:30px; font-size:0.78rem; font-weight:600; color:#475569; background:#f8fafc; border:1px solid #cbd5e1; border-radius:6px; cursor:pointer; display:inline-flex; align-items:center; gap:4px;" title="Refresh balance data">
          🔄
        </button>
      </div>
    </div>

    <!-- 4 Material Subtabs Bar with Active Tab Export & Pagination Controls -->
    <div class="balance-subtabs-bar" style="display:flex; justify-content:space-between; align-items:center; margin-bottom:14px; flex-wrap:wrap; gap:10px; border-bottom:1px solid #e2e8f0; padding-bottom:8px;">
      <div style="display:flex; gap:6px; flex-wrap:wrap;">
        ${BALANCE_CATEGORIES.map(cat => {
          const isActive = (cat.id === activeBalanceCategoryTab);
          const activeStyle = isActive
            ? 'background:#2563eb; color:#ffffff; font-weight:700; border:1px solid #1d4ed8; box-shadow:0 2px 4px rgba(37,99,235,0.25);'
            : 'background:#ffffff; color:#475569; font-weight:600; border:1px solid #cbd5e1;';
          return `
            <button type="button" class="balance-cat-tab-btn" data-category="${cat.id}" style="padding:5px 12px; border-radius:6px; font-size:0.8rem; cursor:pointer; display:inline-flex; align-items:center; gap:5px; transition:all 0.15s ease; ${activeStyle}">
              <span>${cat.icon}</span>
              <span>${escapeHtml(cat.label)}</span>
              <span class="badge balance-tab-count" id="count-badge-${cat.id}" style="font-size:0.7rem; padding:1px 5px; border-radius:10px; ${isActive ? 'background:rgba(255,255,255,0.25); color:#ffffff;' : 'background:#f1f5f9; color:#64748b;'}">...</span>
            </button>
          `;
        }).join('')}
      </div>

      <div style="display:inline-flex; align-items:center; gap:8px; margin-left:auto;">
        <button id="export-balance-active-tab-btn" class="btn btn-outline btn-sm" style="padding:4px 10px; font-size:0.76rem; font-weight:700; color:#1d4ed8; border-color:#bfdbfe; background:#eff6ff; display:inline-flex; align-items:center; gap:4px; cursor:pointer; border-radius:6px;" title="Download Excel for current active sub-tab">
          📥 <span id="export-active-btn-label">Export ${escapeHtml(currentTabConfig.label)}</span>
        </button>
        <div id="balance-pagination-top" style="display:inline-flex; align-items:center;"></div>
      </div>
    </div>

    <!-- Data Table Container -->
    <div style="background:#fff; border-radius:8px; border:1px solid var(--border); box-shadow:var(--shadow-sm); overflow:hidden;">
      <div class="table-responsive" style="overflow-x:auto;">
        <table class="data-table" style="width:100%; min-width:960px; border-collapse:collapse;">
          <thead style="background:#f1f5f9; border-bottom:2px solid #cbd5e1;">
            <tr>
              <th style="padding:11px 12px; text-align:center; font-weight:700; color:#334155; width:55px; font-size:0.8rem; text-transform:uppercase;">Sl No</th>
              <th id="balance-col-header-name" style="padding:11px 12px; text-align:left; font-weight:700; color:#334155; font-size:0.8rem; text-transform:uppercase;">${escapeHtml(currentTabConfig.colName)}</th>
              <th style="padding:11px 12px; text-align:center; font-weight:700; color:#334155; width:75px; font-size:0.8rem; text-transform:uppercase;">Unit</th>
              <th style="padding:11px 12px; text-align:right; font-weight:700; color:#1e40af; width:120px; font-size:0.8rem; text-transform:uppercase; background:#eff6ff;">Qty Ordered</th>
              <th style="padding:11px 12px; text-align:right; font-weight:700; color:#065f46; width:115px; font-size:0.8rem; text-transform:uppercase; background:#ecfdf5;">Qty Inward</th>
              <th style="padding:11px 12px; text-align:right; font-weight:700; color:#92400e; width:130px; font-size:0.8rem; text-transform:uppercase; background:#fffbeb;">Qty Yet to Arrive</th>
              <th style="padding:11px 12px; text-align:right; font-weight:700; color:#0f172a; width:165px; font-size:0.8rem; text-transform:uppercase;">Qty In Stock</th>
              <th style="padding:11px 12px; text-align:right; font-weight:700; color:#334155; width:115px; font-size:0.8rem; text-transform:uppercase;">Min Qty</th>
              ${showOrderReqCol ? '<th style="padding:11px 12px; text-align:center; font-weight:700; color:#334155; width:130px; font-size:0.8rem; text-transform:uppercase;">Order Req</th>' : ''}
            </tr>
          </thead>
          <tbody id="balance-tbody">
            <tr><td colspan="${tableColspan}" style="text-align:center; padding:32px; color:#64748b;"><span class="spinner"></span> Loading balance...</td></tr>
          </tbody>
        </table>
      </div>

      <!-- Bottom Pagination & Info Bar -->
      <div style="display:flex; justify-content:space-between; align-items:center; padding:10px 16px; background:#f8fafc; border-top:1px solid #e2e8f0; flex-wrap:wrap; gap:10px;">
        <div style="font-size:0.8rem; color:#64748b; font-weight:500;">
          Showing 50 items per page
        </div>
        <div id="balance-pagination-bottom"></div>
      </div>
    </div>
  `;

  function updateTabBadges() {
    BALANCE_CATEGORIES.forEach(cat => {
      const badge = document.getElementById(`count-badge-${cat.id}`);
      if (badge) {
        const count = (allMaterialsData[cat.id] || []).length;
        badge.textContent = count;
      }
    });
  }

  function renderPaginationControls(totalItems) {
    const totalPages = Math.ceil(totalItems / PAGE_SIZE) || 1;
    const start = totalItems === 0 ? 0 : (balanceCurrentPage - 1) * PAGE_SIZE + 1;
    const end = Math.min(balanceCurrentPage * PAGE_SIZE, totalItems);
    const prevDisabled = (balanceCurrentPage <= 1);
    const nextDisabled = (balanceCurrentPage >= totalPages || totalItems === 0);

    const paginationHtml = `
      <div class="pagination-pill-widget" style="display:inline-flex; align-items:center; gap:10px; font-size:0.83rem; color:#475569; font-weight:600; background:#f8fafc; padding:3px 8px 3px 12px; border-radius:8px; border:1px solid #cbd5e1; user-select:none; white-space:nowrap; box-shadow:0 1px 2px rgba(0,0,0,0.03);">
        <span style="font-variant-numeric:tabular-nums; color:#334155; letter-spacing:0.01em;">
          ${start}–${end} of ${totalItems}
        </span>
        <div style="display:inline-flex; align-items:center; gap:4px;">
          <button type="button" class="btn-balance-page-prev" ${prevDisabled ? 'disabled' : ''} style="display:inline-flex; align-items:center; justify-content:center; width:26px; height:26px; border-radius:5px; border:1px solid ${prevDisabled ? '#e2e8f0' : '#cbd5e1'}; background:${prevDisabled ? '#f1f5f9' : '#ffffff'}; color:${prevDisabled ? '#94a3b8' : '#1e293b'}; cursor:${prevDisabled ? 'not-allowed' : 'pointer'}; font-size:0.95rem; font-weight:bold; transition:all 0.15s ease;" title="Previous 50 items">
            ‹
          </button>
          <button type="button" class="btn-balance-page-next" ${nextDisabled ? 'disabled' : ''} style="display:inline-flex; align-items:center; justify-content:center; width:26px; height:26px; border-radius:5px; border:1px solid ${nextDisabled ? '#e2e8f0' : '#cbd5e1'}; background:${nextDisabled ? '#f1f5f9' : '#ffffff'}; color:${nextDisabled ? '#94a3b8' : '#1e293b'}; cursor:${nextDisabled ? 'not-allowed' : 'pointer'}; font-size:0.95rem; font-weight:bold; transition:all 0.15s ease;" title="Next 50 items">
            ›
          </button>
        </div>
      </div>
    `;

    const topEl = document.getElementById('balance-pagination-top');
    const bottomEl = document.getElementById('balance-pagination-bottom');
    if (topEl) topEl.innerHTML = paginationHtml;
    if (bottomEl) bottomEl.innerHTML = paginationHtml;

    container.querySelectorAll('.btn-balance-page-prev').forEach(btn => {
      btn.onclick = (e) => {
        e.preventDefault();
        if (balanceCurrentPage > 1) {
          balanceCurrentPage--;
          renderTableRows(currentFilteredList);
        }
      };
    });

    container.querySelectorAll('.btn-balance-page-next').forEach(btn => {
      btn.onclick = (e) => {
        e.preventDefault();
        if (balanceCurrentPage < totalPages) {
          balanceCurrentPage++;
          renderTableRows(currentFilteredList);
        }
      };
    });
  }

  function renderTableRows(list) {
    currentFilteredList = list || [];
    const tbody = document.getElementById('balance-tbody');
    if (!tbody) return;

    const totalItems = currentFilteredList.length;
    const totalPages = Math.ceil(totalItems / PAGE_SIZE) || 1;
    if (balanceCurrentPage > totalPages) balanceCurrentPage = totalPages;
    if (balanceCurrentPage < 1) balanceCurrentPage = 1;

    renderPaginationControls(totalItems);

    const activeCatConfig = BALANCE_CATEGORIES.find(c => c.id === activeBalanceCategoryTab) || BALANCE_CATEGORIES[0];
    const colHeaderName = document.getElementById('balance-col-header-name');
    if (colHeaderName) {
      colHeaderName.textContent = activeCatConfig.colName;
    }

    if (totalItems === 0) {
      tbody.innerHTML = `<tr><td colspan="${tableColspan}" style="text-align:center; padding:28px; color:#64748b; font-size:0.9rem;">No matching ${escapeHtml(activeCatConfig.label.toLowerCase())} found.</td></tr>`;
      return;
    }

    const startIndex = (balanceCurrentPage - 1) * PAGE_SIZE;
    const endIndex = Math.min(startIndex + PAGE_SIZE, totalItems);
    const pagedList = currentFilteredList.slice(startIndex, endIndex);

    const btnStyle = `background:#fef2f2; color:#dc2626; border:1px solid #fca5a5; padding:4px 10px; font-weight:700; font-size:0.75rem; cursor:pointer; border-radius:4px; display:inline-flex; align-items:center; gap:4px; box-shadow:0 1px 2px rgba(220,38,38,0.1);`;

    tbody.innerHTML = pagedList.map((mat, index) => {
      const slNo = startIndex + index + 1;
      const unitStr = mat.displayed_unit || mat.purchased_unit || mat.uom || 'NOS';
      const qtyOrdered = parseFloat(mat.qty_ordered) || 0;
      const qtyInward = parseFloat(mat.qty_inward) || 0;
      const qtyYetToArrive = (mat.qty_yet_to_arrive !== undefined) ? parseFloat(mat.qty_yet_to_arrive) : Math.max(0, qtyOrdered - qtyInward);
      const qtyInstock = (mat.qty_instock !== undefined) ? parseFloat(mat.qty_instock) : (parseFloat(mat.qty) || 0);
      const minQty = parseFloat(mat.min_qty) || 0;

      const isKg = (mat.displayed_unit || mat.purchased_unit || mat.uom || '').toLowerCase().includes('kg');
      const balanceMTVal = isKg ? (qtyInstock / 1000) : qtyInstock;
      let isLowStock = false;
      if (minQty > 0) {
        isLowStock = (isKg && minQty < 100) ? (balanceMTVal < minQty || qtyInstock < minQty) : (qtyInstock < minQty);
      } else {
        isLowStock = (qtyInstock <= 0);
      }

      const orderedDisplay = qtyOrdered > 0 ? qtyOrdered.toLocaleString('en-IN', { maximumFractionDigits: 2 }) : '<span style="color:#94a3b8;">0</span>';
      const inwardDisplay = qtyInward > 0 ? qtyInward.toLocaleString('en-IN', { maximumFractionDigits: 2 }) : '<span style="color:#94a3b8;">0</span>';
      const yetToArriveDisplay = qtyYetToArrive > 0 ? `<strong style="color:#d97706;">${qtyYetToArrive.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</strong>` : '<span style="color:#94a3b8;">0</span>';
      let instockDisplay = isLowStock
        ? `<strong style="color:#dc2626; font-size:0.92rem;">${qtyInstock.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</strong>`
        : `<strong style="color:#16a34a; font-size:0.92rem;">${qtyInstock.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</strong>`;

      if (user.role === 'consumption' || user.role === 'purchase') {
        const stockColor = isLowStock ? '#dc2626' : '#16a34a';
        instockDisplay = `
          <div style="display:flex; align-items:center; justify-content:flex-end; gap:6px;">
            <input type="number" step="0.01" class="form-control" style="width:88px; text-align:right; padding:4px 6px; font-size:0.82rem; font-weight:700; background:#ffffff; color:${stockColor}; color-scheme:light !important;" value="${Number(qtyInstock.toFixed(2))}" id="stockqty-${activeBalanceCategoryTab}-${mat.id}" />
            <button class="btn btn-primary btn-sm update-stockqty-btn" data-category="${activeBalanceCategoryTab}" data-id="${mat.id}" style="padding:4px 8px; font-size:0.75rem;">Save</button>
          </div>
        `;
      }

      let minQtyInputHtml = `<span style="color:#334155; font-weight:600;">${minQty > 0 ? minQty.toLocaleString('en-IN') : '<span style="color:#94a3b8;">0</span>'}</span>`;
      if (user.role === 'consumption') {
        minQtyInputHtml = `
          <div style="display:flex; align-items:center; justify-content:flex-end; gap:6px;">
            <input type="number" step="0.1" class="form-control" style="width:70px; text-align:right; padding:4px; font-size:0.8rem; background:#ffffff; color:#1e293b; color-scheme:light !important;" value="${minQty || 0}" id="minqty-${activeBalanceCategoryTab}-${mat.id}" />
            <button class="btn btn-primary btn-sm update-minqty-btn" data-category="${activeBalanceCategoryTab}" data-id="${mat.id}" style="padding:4px 8px; font-size:0.75rem;">Save</button>
          </div>
        `;
      }

      let orderReqHtml = '';
      if (isPurchase) {
        if (isLowStock) {
          orderReqHtml = `<button type="button" class="btn btn-sm btn-place-order" data-branch="${escapeHtml(scopedBranch)}" data-material="${escapeHtml(mat.name)}" data-unit="${escapeHtml(unitStr)}" style="${btnStyle}" title="Place Purchase Order for ${escapeHtml(mat.name)}">🛒 Place Order</button>`;
        } else {
          orderReqHtml = `<span style="display:inline-block; font-size:0.75rem; color:#10b981; font-weight:600; padding:2px 8px; background:#ecfdf5; border-radius:4px; border:1px solid #a7f3d0;">✓ In Stock</span>`;
        }
      } else {
        if (isLowStock) {
          orderReqHtml = `<span style="display:inline-block; font-size:0.75rem; color:#dc2626; font-weight:700; padding:2px 8px; background:#fef2f2; border-radius:4px; border:1px solid #fecaca;">⚠️ Low Stock</span>`;
        } else {
          orderReqHtml = `<span style="display:inline-block; font-size:0.75rem; color:#10b981; font-weight:600; padding:2px 8px; background:#ecfdf5; border-radius:4px; border:1px solid #a7f3d0;">✓ Healthy</span>`;
        }
      }

      return `
        <tr style="border-bottom:1px solid #e2e8f0; ${index % 2 === 0 ? 'background:#fcfcfd;' : 'background:#ffffff;'}; ${isLowStock ? 'border-left:3px solid #ef4444;' : ''}">
          <td style="padding:10px 12px; text-align:center; font-size:0.83rem; color:#64748b; font-weight:600;">${slNo}</td>
          <td style="padding:10px 12px; font-size:0.85rem; font-weight:700; color:#1e293b;">${escapeHtml(mat.name)}</td>
          <td style="padding:10px 12px; text-align:center; font-size:0.8rem; color:#64748b; font-weight:600;">${escapeHtml(unitStr)}</td>
          <td style="padding:10px 12px; text-align:right; font-size:0.85rem; color:#1e40af; font-weight:600; background:#f8fbff;">${orderedDisplay}</td>
          <td style="padding:10px 12px; text-align:right; font-size:0.85rem; color:#065f46; font-weight:600; background:#f7fefb;">${inwardDisplay}</td>
          <td style="padding:10px 12px; text-align:right; font-size:0.85rem; background:#fffdf5;">${yetToArriveDisplay}</td>
          <td style="padding:10px 12px; text-align:right; font-size:0.85rem;">${instockDisplay}</td>
          <td style="padding:10px 12px; text-align:right;">${minQtyInputHtml}</td>
          ${showOrderReqCol ? `<td style="padding:10px 12px; text-align:center;">${orderReqHtml}</td>` : ''}
        </tr>
      `;
    }).join('');

    // Wire Place Order buttons
    if (isPurchase) {
      tbody.querySelectorAll('.btn-place-order').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.preventDefault();
          const branch = btn.getAttribute('data-branch') || scopedBranch;
          const rawMaterial = btn.getAttribute('data-material') || '';
          const unit = btn.getAttribute('data-unit') || '';
          window.location.href = `/purchase.html?branch=${encodeURIComponent(branch)}&action=newPO&rawMaterial=${encodeURIComponent(rawMaterial)}&unit=${encodeURIComponent(unit)}`;
        });
      });
    }

    // Wire Qty In Stock save buttons (Consumption & Purchase)
    if (user.role === 'consumption' || user.role === 'purchase') {
      tbody.querySelectorAll('.update-stockqty-btn').forEach(btn => {
        btn.addEventListener('click', async (e) => {
          const id = e.target.getAttribute('data-id');
          const cat = e.target.getAttribute('data-category') || activeBalanceCategoryTab;
          const input = document.getElementById(`stockqty-${cat}-${id}`);
          if (!input) return;
          const newStockQty = parseFloat(input.value);
          if (isNaN(newStockQty)) {
            showToast('Please enter a valid number for Qty In Stock', 'error');
            return;
          }

          btn.textContent = '...';
          btn.disabled = true;

          try {
            const upRes = await apiFetch(`/purchase/materials/${cat}/${id}?branch=${scopedBranch}`, {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ qty: newStockQty, branch: scopedBranch })
            });

            if (!upRes || !upRes.ok) {
              const err = upRes ? await upRes.json().catch(() => ({})) : {};
              throw new Error(err.error || 'Failed to update Qty In Stock');
            }

            showToast('Qty In Stock updated successfully', 'success');
            renderBalancePanel(container, role, user);
          } catch (err) {
            showToast(err.message, 'error');
            btn.textContent = 'Save';
            btn.disabled = false;
          }
        });
      });
    }

    // Wire Min Qty save buttons (Consumption)
    if (user.role === 'consumption') {

      tbody.querySelectorAll('.update-minqty-btn').forEach(btn => {
        btn.addEventListener('click', async (e) => {
          const id = e.target.getAttribute('data-id');
          const cat = e.target.getAttribute('data-category') || activeBalanceCategoryTab;
          const input = document.getElementById(`minqty-${cat}-${id}`);
          if (!input) return;
          const newMinQty = parseFloat(input.value) || 0;

          btn.textContent = '...';
          btn.disabled = true;

          try {
            const upRes = await apiFetch(`/purchase/materials/${cat}/${id}?branch=${scopedBranch}`, {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ min_qty: newMinQty, branch: scopedBranch })
            });

            if (!upRes || !upRes.ok) {
              const err = upRes ? await upRes.json().catch(()=>({})) : {};
              throw new Error(err.error || 'Failed to update Min Qty');
            }

            showToast('Min Qty updated successfully', 'success');
            renderBalancePanel(container, role, user);
          } catch (err) {
            showToast(err.message, 'error');
            btn.textContent = 'Save';
            btn.disabled = false;
          }
        });
      });
    }
  }

  function getActiveTabItems() {
    const list = allMaterialsData[activeBalanceCategoryTab] || [];
    return [...list].sort((a, b) => parseInt(a.id) - parseInt(b.id));
  }

  function applyActiveFilter(resetPage = true) {
    if (resetPage) balanceCurrentPage = 1;
    const searchInput = document.getElementById('balance-search-input');
    const q = (searchInput ? searchInput.value : '').toLowerCase().trim();
    const activeItems = getActiveTabItems();
    const filtered = q
      ? activeItems.filter(m => (m.name || '').toLowerCase().includes(q))
      : activeItems;
    renderTableRows(filtered);
  }

  async function loadBalanceData() {
    let url = `/purchase/materials?branch=${scopedBranch}`;
    if (fromDateVal) url += `&from=${encodeURIComponent(fromDateVal)}`;
    if (toDateVal) url += `&to=${encodeURIComponent(toDateVal)}`;

    const res = await apiFetch(url);
    if (!res || !res.ok) throw new Error('Failed to load materials data');
    let data = await res.json();
    allMaterialsData = {
      raw_materials: data.raw_materials || [],
      consumable_items: data.consumable_items || [],
      electric_materials: data.electric_materials || [],
      tools: data.tools || []
    };

    updateTabBadges();
    applyActiveFilter(false);
  }

  try {
    await loadBalanceData();

    // Wire Tab Switching Buttons
    const tabBtns = container.querySelectorAll('.balance-cat-tab-btn');
    tabBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        const catId = btn.getAttribute('data-category');
        if (catId && catId !== activeBalanceCategoryTab) {
          activeBalanceCategoryTab = catId;
          balanceCurrentPage = 1;
          
          // Update button styles
          tabBtns.forEach(b => {
            const isCur = (b.getAttribute('data-category') === activeBalanceCategoryTab);
            if (isCur) {
              b.style.background = '#2563eb';
              b.style.color = '#ffffff';
              b.style.fontWeight = '700';
              b.style.borderColor = '#1d4ed8';
              b.style.boxShadow = '0 2px 4px rgba(37,99,235,0.25)';
              const badge = b.querySelector('.balance-tab-count');
              if (badge) { badge.style.background = 'rgba(255,255,255,0.25)'; badge.style.color = '#ffffff'; }
            } else {
              b.style.background = '#ffffff';
              b.style.color = '#475569';
              b.style.fontWeight = '600';
              b.style.borderColor = '#cbd5e1';
              b.style.boxShadow = 'none';
              const badge = b.querySelector('.balance-tab-count');
              if (badge) { badge.style.background = '#f1f5f9'; badge.style.color = '#64748b'; }
            }
          });

          // Update search input placeholder
          const searchIn = document.getElementById('balance-search-input');
          const curConf = BALANCE_CATEGORIES.find(c => c.id === activeBalanceCategoryTab) || BALANCE_CATEGORIES[0];
          if (searchIn) {
            searchIn.placeholder = `🔍 Search ${curConf.singular}...`;
          }

          // Update active subtab export button label & title
          const activeBtnLabel = document.getElementById('export-active-btn-label');
          const activeBtn = document.getElementById('export-balance-active-tab-btn');
          if (activeBtnLabel) activeBtnLabel.textContent = `Export ${curConf.label}`;
          if (activeBtn) activeBtn.title = `Download Excel (.xlsx) for ${curConf.label}`;

          applyActiveFilter(true);
        }
      });
    });

    const searchInput = document.getElementById('balance-search-input');
    if (searchInput) {
      searchInput.addEventListener('input', () => applyActiveFilter(true));
    }

    // Wire Calendar Date Inputs (From - To)
    const fromInput = document.getElementById('balance-from-date');
    const toInput = document.getElementById('balance-to-date');

    [fromInput, toInput].forEach(inp => {
      if (inp) {
        inp.addEventListener('change', async () => {
          fromDateVal = fromInput ? fromInput.value : '';
          toDateVal = toInput ? toInput.value : '';

          try {
            const tbody = document.getElementById('balance-tbody');
            if (tbody) {
              tbody.innerHTML = `<tr><td colspan="${tableColspan}" style="text-align:center; padding:32px; color:#64748b;"><span class="spinner"></span> Filtering balance for date range...</td></tr>`;
            }
            await loadBalanceData();
          } catch (e) {
            showToast(e.message, 'error');
          }
        });
      }
    });

    const refreshBtn = document.getElementById('refresh-balance-btn');
    if (refreshBtn) {
      refreshBtn.addEventListener('click', async () => {
        try {
          const tbody = document.getElementById('balance-tbody');
          if (tbody) {
            tbody.innerHTML = `<tr><td colspan="${tableColspan}" style="text-align:center; padding:32px; color:#64748b;"><span class="spinner"></span> Refreshing balance data...</td></tr>`;
          }
          await loadBalanceData();
          showToast('Balance data refreshed successfully', 'success');
        } catch (e) {
          showToast(e.message, 'error');
        }
      });
    }

    // Wire Active Sub-tab Export Button
    const exportActiveBtn = document.getElementById('export-balance-active-tab-btn');
    if (exportActiveBtn) {
      exportActiveBtn.addEventListener('click', () => {
        const activeCatConfig = BALANCE_CATEGORIES.find(c => c.id === activeBalanceCategoryTab) || BALANCE_CATEGORIES[0];
        const items = getActiveTabItems();
        exportBalanceCategoryToExcel(activeCatConfig, items, scopedBranch, fromDateVal, toDateVal);
      });
    }

    // Wire All 4 Subtabs Combined Export Button (Rightmost End)
    const exportAllBtn = document.getElementById('export-all-balance-excel-btn');
    if (exportAllBtn) {
      exportAllBtn.addEventListener('click', () => {
        exportAllBalanceToExcel(allMaterialsData, scopedBranch, fromDateVal, toDateVal);
      });
    }

  } catch (err) {
    container.innerHTML = `<div style="padding:20px; color:#ef4444; font-weight:600;">Failed to load balance: ${err.message}</div>`;
  }
}

async function exportAllBalanceToExcel(allData, branch, fromDate, toDate) {
  try {
    showToast('Preparing combined 4-subtabs Balance Excel workbook...', 'info');

    if (typeof ExcelJS === 'undefined') {
      try {
        await new Promise((resolve, reject) => {
          const s = document.createElement('script');
          s.src = 'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js';
          s.onload = resolve;
          s.onerror = () => reject(new Error('Failed to load ExcelJS'));
          document.head.appendChild(s);
        });
      } catch (err) {
        console.warn('ExcelJS could not be loaded, falling back to local XLSX engine:', err);
      }
    }

    const branchName = (branch || 'maalur').toUpperCase();
    const dateStr = new Date().toISOString().split('T')[0];

    // Format date range text
    let dateRangeText = 'All Dates';
    let fileDateSuffix = dateStr;
    if (fromDate && toDate) {
      dateRangeText = `${fromDate} to ${toDate}`;
      fileDateSuffix = `${fromDate}_to_${toDate}`;
    } else if (fromDate) {
      dateRangeText = `From ${fromDate}`;
      fileDateSuffix = `from_${fromDate}`;
    } else if (toDate) {
      dateRangeText = `Up to ${toDate}`;
      fileDateSuffix = `upto_${toDate}`;
    }

    // Path A: ExcelJS
    if (typeof ExcelJS !== 'undefined') {
      const workbook = new ExcelJS.Workbook();

      BALANCE_CATEGORIES.forEach(cat => {
        const items = (allData && allData[cat.id]) ? allData[cat.id] : [];
        const ws = workbook.addWorksheet(cat.label, { views: [{ showGridLines: true }] });

        const titleRow = ws.addRow([`${cat.label.toUpperCase()} BALANCE & PROCUREMENT STOCK - ${branchName} BRANCH`]);
        titleRow.height = 28;
        ws.mergeCells(1, 1, 1, 9);
        titleRow.getCell(1).font = { bold: true, size: 13, color: { argb: 'FFFFFFFF' } };
        titleRow.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
        titleRow.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };

        const subRow = ws.addRow([`Date Range: ${dateRangeText}  •  Generated on: ${new Date().toLocaleString('en-IN')}`]);
        subRow.height = 18;
        ws.mergeCells(2, 1, 2, 9);
        subRow.getCell(1).font = { italic: true, size: 9, color: { argb: 'FF64748B' } };
        subRow.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };
        ws.addRow([]);

        const headers = ['SL NO', cat.colName, 'UNIT', 'QTY ORDERED (PO)', 'QTY INWARD (IGR)', 'QTY YET TO ARRIVE', 'QTY IN STOCK (BALANCE)', 'MIN QTY', 'STATUS'];
        const hRow = ws.addRow(headers);
        hRow.height = 24;
        hRow.eachCell(cell => {
          cell.font = { bold: true, size: 9.5, color: { argb: 'FFFFFFFF' } };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF334155' } };
          cell.alignment = { horizontal: 'center', vertical: 'middle' };
          cell.border = { top: { style: 'thin' }, left: { style: 'thin' }, bottom: { style: 'medium' }, right: { style: 'thin' } };
        });

        items.forEach((m, idx) => {
          const uom = m.displayed_unit || m.purchased_unit || m.uom || 'NOS';
          const ord = parseFloat(m.qty_ordered) || 0;
          const inw = parseFloat(m.qty_inward) || 0;
          const pen = (m.qty_yet_to_arrive !== undefined) ? parseFloat(m.qty_yet_to_arrive) : Math.max(0, ord - inw);
          const stk = (m.qty_instock !== undefined) ? parseFloat(m.qty_instock) : (parseFloat(m.qty) || 0);
          const min = parseFloat(m.min_qty) || 0;

          const isKg = uom.toLowerCase().includes('kg');
          const balanceMTVal = isKg ? (stk / 1000) : stk;
          let isLowStock = false;
          if (min > 0) {
            isLowStock = (isKg && min < 100) ? (balanceMTVal < min || stk < min) : (stk < min);
          } else {
            isLowStock = (stk <= 0);
          }
          const status = isLowStock ? 'LOW STOCK' : 'HEALTHY';

          const row = ws.addRow([
            idx + 1,
            m.name || '—',
            uom,
            ord,
            inw,
            pen,
            stk,
            min,
            status
          ]);
          row.height = 20;
          row.getCell(1).alignment = { horizontal: 'center' };
          row.getCell(2).alignment = { horizontal: 'left' };
          row.getCell(3).alignment = { horizontal: 'center' };
          row.getCell(4).alignment = { horizontal: 'right' };
          row.getCell(5).alignment = { horizontal: 'right' };
          row.getCell(6).alignment = { horizontal: 'right' };
          row.getCell(7).alignment = { horizontal: 'right' };
          row.getCell(8).alignment = { horizontal: 'right' };
          row.getCell(9).alignment = { horizontal: 'center' };

          if (isLowStock) {
            row.getCell(7).font = { bold: true, color: { argb: 'FFDC2626' } };
            row.getCell(9).font = { bold: true, color: { argb: 'FFDC2626' } };
            row.getCell(9).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEE2E2' } };
          } else {
            row.getCell(7).font = { bold: true, color: { argb: 'FF16A34A' } };
            row.getCell(9).font = { bold: true, color: { argb: 'FF16A34A' } };
            row.getCell(9).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCFCE7' } };
          }
        });

        for (let c = 1; c <= 9; c++) {
          const col = ws.getColumn(c);
          let maxLen = 0;
          col.eachCell({ includeEmpty: false }, cell => {
            const valStr = cell.value ? cell.value.toString() : '';
            if (valStr.length > maxLen) maxLen = valStr.length;
          });
          col.width = Math.max(maxLen + 4, 13);
        }
      });

      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Materials_Balance_All_Tabs_${branch}_${fileDateSuffix}.xlsx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast('All 4 Subtabs Balance Excel exported successfully', 'success');
      return;
    }

    // Path B: Fallback using local SheetJS (XLSX)
    if (typeof XLSX !== 'undefined') {
      const wb = XLSX.utils.book_new();
      BALANCE_CATEGORIES.forEach(cat => {
        const items = (allData && allData[cat.id]) ? allData[cat.id] : [];
        const rows = [
          [`${cat.label.toUpperCase()} BALANCE & PROCUREMENT STOCK - ${branchName} BRANCH`],
          [`Date Range: ${dateRangeText}  •  Generated on: ${new Date().toLocaleString('en-IN')}`],
          [],
          ['SL NO', cat.colName, 'UNIT', 'QTY ORDERED (PO)', 'QTY INWARD (IGR)', 'QTY YET TO ARRIVE', 'QTY IN STOCK (BALANCE)', 'MIN QTY', 'STATUS']
        ];
        items.forEach((m, idx) => {
          const uom = m.displayed_unit || m.purchased_unit || m.uom || 'NOS';
          const ord = parseFloat(m.qty_ordered) || 0;
          const inw = parseFloat(m.qty_inward) || 0;
          const pen = (m.qty_yet_to_arrive !== undefined) ? parseFloat(m.qty_yet_to_arrive) : Math.max(0, ord - inw);
          const stk = (m.qty_instock !== undefined) ? parseFloat(m.qty_instock) : (parseFloat(m.qty) || 0);
          const min = parseFloat(m.min_qty) || 0;
          const isKg = uom.toLowerCase().includes('kg');
          const balanceMTVal = isKg ? (stk / 1000) : stk;
          let isLowStock = false;
          if (min > 0) {
            isLowStock = (isKg && min < 100) ? (balanceMTVal < min || stk < min) : (stk < min);
          } else {
            isLowStock = (stk <= 0);
          }
          const status = isLowStock ? 'LOW STOCK' : 'HEALTHY';
          rows.push([
            idx + 1,
            m.name || '—',
            uom,
            ord,
            inw,
            pen,
            stk,
            min,
            status
          ]);
        });
        const ws = XLSX.utils.aoa_to_sheet(rows);
        ws['!cols'] = [{ wch: 8 }, { wch: 35 }, { wch: 10 }, { wch: 18 }, { wch: 18 }, { wch: 18 }, { wch: 22 }, { wch: 12 }, { wch: 15 }];
        XLSX.utils.book_append_sheet(wb, ws, cat.label);
      });
      XLSX.writeFile(wb, `Materials_Balance_All_Tabs_${branch}_${fileDateSuffix}.xlsx`);
      showToast('All 4 Subtabs Balance Excel exported successfully', 'success');
      return;
    }

    throw new Error('Neither ExcelJS nor SheetJS library is available to generate export.');
  } catch (err) {
    console.error('Failed to export all balance tables:', err);
    showToast('Failed to export Balance table: ' + err.message, 'error');
  }
}

async function exportBalanceCategoryToExcel(catConfig, items, branch, fromDate, toDate) {
  try {
    showToast(`Preparing ${catConfig.label} Balance Excel export...`, 'info');

    if (typeof ExcelJS === 'undefined') {
      try {
        await new Promise((resolve, reject) => {
          const s = document.createElement('script');
          s.src = 'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js';
          s.onload = resolve;
          s.onerror = () => reject(new Error('Failed to load ExcelJS'));
          document.head.appendChild(s);
        });
      } catch (err) {
        console.warn('ExcelJS could not be loaded, falling back to local XLSX engine:', err);
      }
    }

    const branchName = (branch || 'maalur').toUpperCase();
    const dateStr = new Date().toISOString().split('T')[0];

    // Format date range text
    let dateRangeText = 'All Dates';
    let fileDateSuffix = dateStr;
    if (fromDate && toDate) {
      dateRangeText = `${fromDate} to ${toDate}`;
      fileDateSuffix = `${fromDate}_to_${toDate}`;
    } else if (fromDate) {
      dateRangeText = `From ${fromDate}`;
      fileDateSuffix = `from_${fromDate}`;
    } else if (toDate) {
      dateRangeText = `Up to ${toDate}`;
      fileDateSuffix = `upto_${toDate}`;
    }

    const list = items || [];

    // Path A: Use ExcelJS
    if (typeof ExcelJS !== 'undefined') {
      const workbook = new ExcelJS.Workbook();
      const ws = workbook.addWorksheet(catConfig.label, { views: [{ showGridLines: true }] });

      const titleRow = ws.addRow([`${catConfig.label.toUpperCase()} BALANCE & PROCUREMENT STOCK - ${branchName} BRANCH`]);
      titleRow.height = 28;
      ws.mergeCells(1, 1, 1, 9);
      titleRow.getCell(1).font = { bold: true, size: 13, color: { argb: 'FFFFFFFF' } };
      titleRow.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
      titleRow.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };

      const subRow = ws.addRow([`Date Range: ${dateRangeText}  •  Generated on: ${new Date().toLocaleString('en-IN')}`]);
      subRow.height = 18;
      ws.mergeCells(2, 1, 2, 9);
      subRow.getCell(1).font = { italic: true, size: 9, color: { argb: 'FF64748B' } };
      subRow.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };
      ws.addRow([]);

      const headers = ['SL NO', catConfig.colName, 'UNIT', 'QTY ORDERED (PO)', 'QTY INWARD (IGR)', 'QTY YET TO ARRIVE', 'QTY IN STOCK (BALANCE)', 'MIN QTY', 'STATUS'];
      const hRow = ws.addRow(headers);
      hRow.height = 24;
      hRow.eachCell(cell => {
        cell.font = { bold: true, size: 9.5, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF334155' } };
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
        cell.border = { top: { style: 'thin' }, left: { style: 'thin' }, bottom: { style: 'medium' }, right: { style: 'thin' } };
      });

      list.forEach((m, idx) => {
        const uom = m.displayed_unit || m.purchased_unit || m.uom || 'NOS';
        const ord = parseFloat(m.qty_ordered) || 0;
        const inw = parseFloat(m.qty_inward) || 0;
        const pen = (m.qty_yet_to_arrive !== undefined) ? parseFloat(m.qty_yet_to_arrive) : Math.max(0, ord - inw);
        const stk = (m.qty_instock !== undefined) ? parseFloat(m.qty_instock) : (parseFloat(m.qty) || 0);
        const min = parseFloat(m.min_qty) || 0;

        const isKg = uom.toLowerCase().includes('kg');
        const balanceMTVal = isKg ? (stk / 1000) : stk;
        let isLowStock = false;
        if (min > 0) {
          isLowStock = (isKg && min < 100) ? (balanceMTVal < min || stk < min) : (stk < min);
        } else {
          isLowStock = (stk <= 0);
        }
        const status = isLowStock ? 'LOW STOCK' : 'HEALTHY';

        const row = ws.addRow([
          idx + 1,
          m.name || '—',
          uom,
          ord,
          inw,
          pen,
          stk,
          min,
          status
        ]);
        row.height = 20;
        row.getCell(1).alignment = { horizontal: 'center' };
        row.getCell(2).alignment = { horizontal: 'left' };
        row.getCell(3).alignment = { horizontal: 'center' };
        row.getCell(4).alignment = { horizontal: 'right' };
        row.getCell(5).alignment = { horizontal: 'right' };
        row.getCell(6).alignment = { horizontal: 'right' };
        row.getCell(7).alignment = { horizontal: 'right' };
        row.getCell(8).alignment = { horizontal: 'right' };
        row.getCell(9).alignment = { horizontal: 'center' };

        if (isLowStock) {
          row.getCell(7).font = { bold: true, color: { argb: 'FFDC2626' } };
          row.getCell(9).font = { bold: true, color: { argb: 'FFDC2626' } };
          row.getCell(9).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEE2E2' } };
        } else {
          row.getCell(7).font = { bold: true, color: { argb: 'FF16A34A' } };
          row.getCell(9).font = { bold: true, color: { argb: 'FF16A34A' } };
          row.getCell(9).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCFCE7' } };
        }
      });

      for (let c = 1; c <= 9; c++) {
        const col = ws.getColumn(c);
        let maxLen = 0;
        col.eachCell({ includeEmpty: false }, cell => {
          const valStr = cell.value ? cell.value.toString() : '';
          if (valStr.length > maxLen) maxLen = valStr.length;
        });
        col.width = Math.max(maxLen + 4, 13);
      }

      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const cleanCatName = catConfig.label.replace(/\s+/g, '_');
      a.download = `${cleanCatName}_Balance_${branch}_${fileDateSuffix}.xlsx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast(`${catConfig.label} Balance Excel exported successfully`, 'success');
      return;
    }

    // Path B: Fallback using local SheetJS (XLSX)
    if (typeof XLSX !== 'undefined') {
      const wb = XLSX.utils.book_new();
      const rows = [
        [`${catConfig.label.toUpperCase()} BALANCE & PROCUREMENT STOCK - ${branchName} BRANCH`],
        [`Date Range: ${dateRangeText}  •  Generated on: ${new Date().toLocaleString('en-IN')}`],
        [],
        ['SL NO', catConfig.colName, 'UNIT', 'QTY ORDERED (PO)', 'QTY INWARD (IGR)', 'QTY YET TO ARRIVE', 'QTY IN STOCK (BALANCE)', 'MIN QTY', 'STATUS']
      ];
      list.forEach((m, idx) => {
        const uom = m.displayed_unit || m.purchased_unit || m.uom || 'NOS';
        const ord = parseFloat(m.qty_ordered) || 0;
        const inw = parseFloat(m.qty_inward) || 0;
        const pen = (m.qty_yet_to_arrive !== undefined) ? parseFloat(m.qty_yet_to_arrive) : Math.max(0, ord - inw);
        const stk = (m.qty_instock !== undefined) ? parseFloat(m.qty_instock) : (parseFloat(m.qty) || 0);
        const min = parseFloat(m.min_qty) || 0;
        const isKg = uom.toLowerCase().includes('kg');
        const balanceMTVal = isKg ? (stk / 1000) : stk;
        let isLowStock = false;
        if (min > 0) {
          isLowStock = (isKg && min < 100) ? (balanceMTVal < min || stk < min) : (stk < min);
        } else {
          isLowStock = (stk <= 0);
        }
        const status = isLowStock ? 'LOW STOCK' : 'HEALTHY';
        rows.push([
          idx + 1,
          m.name || '—',
          uom,
          ord,
          inw,
          pen,
          stk,
          min,
          status
        ]);
      });
      const ws = XLSX.utils.aoa_to_sheet(rows);
      ws['!cols'] = [{ wch: 8 }, { wch: 35 }, { wch: 10 }, { wch: 18 }, { wch: 18 }, { wch: 18 }, { wch: 22 }, { wch: 12 }, { wch: 15 }];
      XLSX.utils.book_append_sheet(wb, ws, catConfig.label);
      const cleanCatName = catConfig.label.replace(/\s+/g, '_');
      XLSX.writeFile(wb, `${cleanCatName}_Balance_${branch}_${fileDateSuffix}.xlsx`);
      showToast(`${catConfig.label} Balance Excel exported successfully`, 'success');
      return;
    }

    throw new Error('Neither ExcelJS nor SheetJS library is available to generate export.');
  } catch (err) {
    console.error('Failed to export balance table:', err);
    showToast('Failed to export Balance table: ' + err.message, 'error');
  }
}

// ─── Consumption Panel ────────────────────────────────────────────────
async function renderConsumptionPanel(container, role, user) {
  const scopedBranch = (currentBranch || user.branch || 'maalur').toLowerCase();

  container.innerHTML = `
    <div class="consumption-container" style="padding:20px 0;">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:20px; flex-wrap:wrap; gap:12px;">
        <div style="display:flex; align-items:center; gap:12px;">
          <div style="font-size:2rem; line-height:1;">📋</div>
          <div>
            <h3 style="margin:0; color:var(--text-primary);">Consumption Workspace — Production Sheet Format</h3>
            <p style="margin:4px 0 0 0; font-size:0.83rem; color:var(--text-muted);">
              Log and track raw material consumption, feed quantities, and scrap for ${capitalize(scopedBranch)} Branch
            </p>
          </div>
        </div>
        <div>
          ${user.role === 'consumption' ? `
          <button id="btn-new-consumption" class="btn btn-primary btn-sm" style="display:inline-flex; align-items:center; gap:6px;">
            <span style="font-size:1rem; line-height:1;">➕</span>
            New Consumption Entry
          </button>
          ` : ''}
        </div>
      </div>

      <!-- Main Consumption Table Container -->
      <div id="consumption-list-container">
        <div style="padding:40px; text-align:center; color:#64748b;">
          <span class="spinner"></span> Loading consumption records...
        </div>
      </div>
    </div>
  `;

  // Fetch and display consumption entries
  try {
    const res = await apiFetch(`/consumption/entries?branch=${scopedBranch}`);
    const data = await res.json();
    if (!res.ok) {
      throw new Error((data && data.error) || 'Failed to load consumption records');
    }

    const entries = data.entries || [];
    const listContainer = document.getElementById('consumption-list-container');

    if (entries.length === 0) {
      listContainer.innerHTML = `
        <div style="text-align:center; padding:50px 20px; background:#fff; border-radius:8px; border:1px dashed #cbd5e1; color:#64748b;">
          <div style="font-size:2.5rem; margin-bottom:10px;">📋</div>
          <p style="margin:0; font-size:1.1rem;">No Consumption Records Found</p>
          <p style="margin-top:10px; font-size:0.9rem;">Click the 'New Consumption Entry' button to add one.</p>
        </div>
      `;
    } else {
      let totalPlanning = 0;
      let totalFeed = 0;
      let totalScrap = 0;

      let tableHtml = `
        <!-- Quick Stats Cards -->
        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(180px, 1fr)); gap:12px; margin-bottom:20px;">
          <div style="background:#ffffff; border:1px solid #e2e8f0; border-radius:8px; padding:12px 16px; box-shadow:0 1px 3px rgba(0,0,0,0.05);">
            <div style="font-size:0.75rem; font-weight:700; color:#64748b; text-transform:uppercase;">Total Entries</div>
            <div style="font-size:1.4rem; font-weight:800; color:var(--accent); margin-top:4px;">${entries.length}</div>
          </div>
          <div style="background:#ffffff; border:1px solid #e2e8f0; border-radius:8px; padding:12px 16px; box-shadow:0 1px 3px rgba(0,0,0,0.05);">
            <div style="font-size:0.75rem; font-weight:700; color:#64748b; text-transform:uppercase;">Total Feed Qty</div>
            <div style="font-size:1.4rem; font-weight:800; color:#1e293b; margin-top:4px;" id="stat-total-feed">0.00</div>
          </div>
          <div style="background:#ffffff; border:1px solid #e2e8f0; border-radius:8px; padding:12px 16px; box-shadow:0 1px 3px rgba(0,0,0,0.05);">
            <div style="font-size:0.75rem; font-weight:700; color:#64748b; text-transform:uppercase;">Total Scrap (Sqmt)</div>
            <div style="font-size:1.4rem; font-weight:800; color:#ef4444; margin-top:4px;" id="stat-total-scrap">0.00</div>
          </div>
          <div style="background:#ffffff; border:1px solid #e2e8f0; border-radius:8px; padding:12px 16px; box-shadow:0 1px 3px rgba(0,0,0,0.05);">
            <div style="font-size:0.75rem; font-weight:700; color:#64748b; text-transform:uppercase;">Total Planning</div>
            <div style="font-size:1.4rem; font-weight:800; color:#3b82f6; margin-top:4px;" id="stat-total-planning">0.00</div>
          </div>
        </div>

        <div class="table-responsive" style="background:#fff; border-radius:8px; border:1px solid var(--border); box-shadow:var(--shadow-sm); overflow-x:auto;">
          <table class="data-table" style="width:100%; min-width:1400px; border-collapse:collapse; font-size:0.83rem;">
            <thead style="background:#f1f5f9; border-bottom:2px solid #e2e8f0;">
              <tr>
                <th style="padding:10px 12px; text-align:center; font-weight:700; color:#475569;">SI No</th>
                <th style="padding:10px 12px; text-align:left; font-weight:700; color:#475569;">Month</th>
                <th style="padding:10px 12px; text-align:left; font-weight:700; color:#475569;">Date</th>
                <th style="padding:10px 12px; text-align:left; font-weight:700; color:#475569;">Cust. PO No</th>
                <th style="padding:10px 12px; text-align:left; font-weight:700; color:#475569;">Job No</th>
                <th style="padding:10px 12px; text-align:left; font-weight:700; color:#475569;">Customer Name</th>
                <th style="padding:10px 12px; text-align:left; font-weight:700; color:#475569;">Project Name</th>
                <th style="padding:10px 12px; text-align:left; font-weight:700; color:#475569;">Raw Material</th>
                <th style="padding:10px 12px; text-align:right; font-weight:700; color:#475569;">Planning</th>
                <th style="padding:10px 12px; text-align:right; font-weight:700; color:#475569;">S.Line</th>
                <th style="padding:10px 12px; text-align:right; font-weight:700; color:#475569;">Vulcan</th>
                <th style="padding:10px 12px; text-align:right; font-weight:700; color:#475569;">Bill Qty</th>
                <th style="padding:10px 12px; text-align:right; font-weight:700; color:#475569;">Area+Fold</th>
                <th style="padding:10px 12px; text-align:right; font-weight:700; color:#475569;">Fitting</th>
                <th style="padding:10px 12px; text-align:right; font-weight:700; color:#475569;">Ratio</th>
                <th style="padding:10px 12px; text-align:right; font-weight:700; color:#475569;">Feed Qty</th>
                <th style="padding:10px 12px; text-align:right; font-weight:700; color:#475569;">Scrap</th>
                <th style="padding:10px 12px; text-align:left; font-weight:700; color:#475569;">Created By</th>
              </tr>
            </thead>
            <tbody>
      `;

      entries.forEach((e, idx) => {
        totalPlanning += parseFloat(e.planning_sqmt) || 0;
        totalFeed += parseFloat(e.feed_qty) || 0;
        totalScrap += parseFloat(e.scrap_sqmt) || 0;

        tableHtml += `
          <tr style="border-bottom:1px solid #e2e8f0; ${idx % 2 === 0 ? 'background:#fafaf9;' : 'background:#ffffff;'}">
            <td style="padding:8px 12px; text-align:center; color:#64748b;">${idx + 1}</td>
            <td style="padding:8px 12px; font-weight:600; color:#334155;">${escapeHtml(e.month || '-')}</td>
            <td style="padding:8px 12px; color:#334155;">${escapeHtml(e.date || '-')}</td>
            <td style="padding:8px 12px; color:#334155;">${escapeHtml(e.cust_po_no || '-')}</td>
            <td style="padding:8px 12px; font-weight:600; color:var(--accent);">${escapeHtml(e.job_no || '-')}</td>
            <td style="padding:8px 12px; color:#334155;">${escapeHtml(e.customer_name || '-')}</td>
            <td style="padding:8px 12px; color:#334155;">${escapeHtml(e.project_name || '-')}</td>
            <td style="padding:8px 12px; font-weight:600; color:#0f766e;">${escapeHtml(e.raw_material || '-')}</td>
            <td style="padding:8px 12px; text-align:right; color:#334155;">${e.planning_sqmt || '0'}</td>
            <td style="padding:8px 12px; text-align:right; color:#334155;">${e.sline_rmt || '0'}</td>
            <td style="padding:8px 12px; text-align:right; color:#334155;">${e.vulcan_rmt || '0'}</td>
            <td style="padding:8px 12px; text-align:right; color:#334155;">${e.bill_qty_sqmt || '0'}</td>
            <td style="padding:8px 12px; text-align:right; color:#334155;">${e.area_fold || '0'}</td>
            <td style="padding:8px 12px; text-align:right; color:#334155;">${e.fitting || '0'}</td>
            <td style="padding:8px 12px; text-align:right; color:#334155;">${e.ratio || '0'}</td>
            <td style="padding:8px 12px; text-align:right; font-weight:700; color:#1e293b;">${e.feed_qty || '0'}</td>
            <td style="padding:8px 12px; text-align:right; font-weight:600; color:#ef4444;">${e.scrap_sqmt || '0'}</td>
            <td style="padding:8px 12px; font-size:0.78rem; color:#64748b;">${escapeHtml(e.created_by_name || '-')}</td>
          </tr>
        `;
      });

      tableHtml += `
            </tbody>
          </table>
        </div>
      `;

      listContainer.innerHTML = tableHtml;

      // Update stat counters
      const statFeed = document.getElementById('stat-total-feed');
      if (statFeed) statFeed.textContent = totalFeed.toFixed(2);
      const statScrap = document.getElementById('stat-total-scrap');
      if (statScrap) statScrap.textContent = totalScrap.toFixed(2);
      const statPlan = document.getElementById('stat-total-planning');
      if (statPlan) statPlan.textContent = totalPlanning.toFixed(2);
    }
  } catch (err) {
    document.getElementById('consumption-list-container').innerHTML = `
      <div style="padding:20px; color:#ef4444; font-weight:600;">${err.message}</div>
    `;
  }

  // Hook up button
  if (user.role === 'consumption') {
    const btnNew = document.getElementById('btn-new-consumption');
    if (btnNew) {
      btnNew.onclick = async () => {
        try {
          // Fetch raw materials and planning projects concurrently
          const [matRes, planRes] = await Promise.all([
            apiFetch(`/purchase/materials?branch=${scopedBranch}`),
            apiFetch(`/planning/projects?branch=${scopedBranch}`).catch(() => null)
          ]);
          
          let materials = [];
          if (matRes && matRes.ok) {
            const matData = await matRes.json();
            materials = matData.raw_materials || [];
          }

          let planningProjects = [];
          if (planRes && planRes.ok) {
            const planData = await planRes.json();
            planningProjects = planData.projects || planData.planningProjects || [];
          }
          
          openConsumptionModal(materials, scopedBranch, planningProjects);
        } catch (e) {
          showToast('Failed to load form dependencies: ' + e.message, 'error');
        }
      };
    }
  }
}

// Product list for consumption
const CONSUMPTION_PRODUCT_LIST = [
  'Box Duct with TDF', 'Box Duct with Angle Flange', 'Box Duct with S&C',
  'Spigot Damper Ø150', 'Spigot Damper Ø200', 'Spigot Damper Ø250', 'Spigot Damper Ø300',
  'Spigot Damper Ø350', 'Spigot Damper Ø400', 'Spigot Damper Ø450', 'Spigot Damper Ø500',
  'Box Duct with TDF with Paint', 'Spiral Oval Duct', 'Spiral Round Duct', 'H Bracket',
  'Gasket', 'Cleats', 'Corners', 'Alu. Duct', 'SS Duct', 'VCD', 'Spigot Damper',
  'Mixing Box', 'Spigot Damper with Paint', 'Mixing Box with Paint',
  'Box Duct with TDF with Powdercoat', 'Spiral Oval Duct with Paint',
  'Spiral Round Duct with Paint', 'SS Duct with Powdercoat',
  'Spigot Damper with Powdercoat', 'Mixing Box with Powdercoat', 'Box Duct with Plain end',
  'Spiral Oval Duct with Powdercoat', 'Spiral Round Duct with Powdercoat', 'Sealant',
  'C Cleat', 'S Cleat', 'C Clamp', 'VAV', 'Spiral Coupling', 'Collar',
  'Plain Round Duct', 'Plain Round Duct with Paint', 'Plain Sheet', 'Insulation',
  'Threaded Rod', 'Round Flange', 'CTS', 'Flange Insulation', 'Round Coupling',
  'Oval VCD', 'PIR Duct', 'PIR Sheet', 'Bright Rod Square', 'Bright Rod Round'
];

function getCustomConsumptionProducts() {
  try {
    const raw = localStorage.getItem('custom_consumption_products');
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    return [];
  }
}

function saveCustomConsumptionProduct(name) {
  const custom = getCustomConsumptionProducts();
  if (!custom.includes(name)) {
    custom.push(name);
    localStorage.setItem('custom_consumption_products', JSON.stringify(custom));
  }
}

function getAllConsumptionProducts() {
  const base = [...CONSUMPTION_PRODUCT_LIST];
  const custom = getCustomConsumptionProducts();
  custom.forEach(item => {
    if (!base.includes(item)) {
      base.push(item);
    }
  });
  return base;
}

// ─── Consumption Modal Logic ──────────────────────────────────────────
function openConsumptionModal(materials, branch, planningProjects = []) {
  let modal = document.getElementById('modal-consumption-entry');
  if (modal) {
    modal.remove();
  }
  modal = document.createElement('div');
  modal.id = 'modal-consumption-entry';
  modal.className = 'modal-backdrop';
  modal.style.display = 'none';
  
  // Build options for Job No dropdown
  let jobOptionsHtml = '<option value="">Select Job No...</option>';
  const seenJobs = new Set();
  if (Array.isArray(planningProjects)) {
    planningProjects.forEach(p => {
      if (p.job_no && !seenJobs.has(p.job_no.trim())) {
        seenJobs.add(p.job_no.trim());
        const label = p.project_name ? `${p.job_no.trim()} — ${p.project_name}${p.customer_name ? ' (' + p.customer_name + ')' : ''}` : p.job_no.trim();
        jobOptionsHtml += `<option value="${escapeHtml(p.job_no.trim())}" style="background-color:#ffffff; color:#1e293b;">${escapeHtml(label)}</option>`;
      }
    });
  }

  // Build options for Raw Material dropdown
  let rawMaterialOptionsHtml = '<option value="">Select Raw Material...</option>';
  materials.forEach(m => {
    rawMaterialOptionsHtml += `<option value="${escapeHtml(m.name)}" style="background-color:#ffffff; color:#1e293b;">${escapeHtml(m.name)}</option>`;
  });

  const allProducts = getAllConsumptionProducts();

  modal.innerHTML = `
    <div class="modal" style="max-width:920px; color-scheme:light !important; background:#ffffff !important;">
      <div class="modal-header">
        <div style="display:flex; align-items:center; gap:8px;">
          <span style="font-size:1.3rem;">📋</span>
          <h3 style="margin:0;" id="consumption-modal-title">New Consumption Entry</h3>
        </div>
        <button type="button" class="modal-close" onclick="document.getElementById('modal-consumption-entry').style.display='none'">✕</button>
      </div>
      <div class="modal-body" style="max-height:78vh; overflow-y:auto; padding: 18px 24px; color-scheme:light !important;">
        <p style="font-size:0.83rem; color:var(--text-muted); margin-bottom:16px;">
          Enter complete consumption details below. Calculated fields will update automatically.
        </p>

        <form id="form-consumption-entry">
          
          <!-- Section 1: Basic Info -->
          <div style="background:#f8fafc; border:1px solid #e2e8f0; padding:12px 16px; border-radius:8px; margin-bottom:16px;">
            <div style="font-size:0.8rem; font-weight:700; color:var(--accent); text-transform:uppercase; margin-bottom:10px;">📌 1. Basic Entry Information</div>
            <div style="display:grid; grid-template-columns:1fr 1fr 1fr 1fr 1fr; gap:12px;">
              <div class="form-group"><label class="form-label">Date *</label><input type="date" id="cons-date" required class="form-input" style="color-scheme:light !important; background-color:#fff !important; color:#1e293b !important;" /></div>
              <div class="form-group"><label class="form-label">Month</label><input type="text" id="cons-month" readonly class="form-input" style="background-color:#f1f5f9; cursor:not-allowed;" /></div>
              <div class="form-group"><label class="form-label">PO Date</label><input type="date" id="cons-po-date" class="form-input" style="color-scheme:light !important; background-color:#fff !important; color:#1e293b !important;" /></div>
              <div class="form-group"><label class="form-label">Cust. PO No</label><input type="text" id="cons-cust-po" class="form-input" style="color-scheme:light !important; background-color:#fff !important; color:#1e293b !important;" /></div>
              <div class="form-group">
                <label class="form-label">Job No</label>
                <select id="cons-job-no" class="form-select form-input" style="color-scheme:light !important; background-color:#ffffff !important; color:#1e293b !important;">
                  ${jobOptionsHtml}
                </select>
              </div>
            </div>
          </div>

          <!-- Section 2: Project Info -->
          <div style="background:#f8fafc; border:1px solid #e2e8f0; padding:12px 16px; border-radius:8px; margin-bottom:16px;">
            <div style="font-size:0.8rem; font-weight:700; color:var(--accent); text-transform:uppercase; margin-bottom:10px;">🏢 2. Project Information</div>
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px; margin-bottom:12px;">
              <div class="form-group"><label class="form-label">Customer Name</label><input type="text" id="cons-customer" class="form-input" style="color-scheme:light !important; background-color:#fff !important; color:#1e293b !important;" /></div>
              <div class="form-group"><label class="form-label">Project Name</label><input type="text" id="cons-project" class="form-input" style="color-scheme:light !important; background-color:#fff !important; color:#1e293b !important;" /></div>
            </div>
            <div style="display:grid; grid-template-columns:1.2fr 1.4fr 0.8fr; gap:12px;">
              <div class="form-group">
                <label class="form-label">Product</label>
                <select id="cons-product" class="form-select form-input" style="color-scheme:light !important; background-color:#ffffff !important; color:#1e293b !important;">
                  <option value="">Select Product...</option>
                  <option value="__ADD_NEW__" style="font-weight:700; color:#4f46e5; background:#f5f3ff;">➕ [Add New Product Name...]</option>
                  ${allProducts.map(p => `<option value="${escapeHtml(p)}" style="background-color:#ffffff; color:#1e293b;">${escapeHtml(p)}</option>`).join('')}
                </select>
              </div>
              <div class="form-group">
                <label class="form-label">Raw Material *</label>
                <select id="cons-raw-material" required class="form-select form-input" style="color-scheme:light !important; background-color:#ffffff !important; color:#1e293b !important;">
                  ${rawMaterialOptionsHtml}
                </select>
              </div>
              <div class="form-group">
                <label class="form-label">Units</label>
                <input type="text" id="cons-units" placeholder="e.g. Sqmt, Roll" class="form-input" style="color-scheme:light !important; background-color:#ffffff !important; color:#1e293b !important;" />
              </div>
            </div>
          </div>

          <!-- Section 3: Consumption Details -->
          <div style="background:#f8fafc; border:1px solid #e2e8f0; padding:12px 16px; border-radius:8px; margin-bottom:16px;">
            <div style="font-size:0.8rem; font-weight:700; color:var(--accent); text-transform:uppercase; margin-bottom:10px;">📍 3. Consumption Details</div>
            <div style="display:grid; grid-template-columns:1fr 1fr 1fr 1fr; gap:12px; margin-bottom:12px;">
              <div class="form-group"><label class="form-label">Planning (Sqmt) *</label><input type="number" step="0.001" id="cons-planning" required class="form-input" style="color-scheme:light !important; background-color:#fff !important; color:#1e293b !important;" /></div>
              <div class="form-group"><label class="form-label">S.LINE (Rmt)</label><input type="number" step="0.001" id="cons-sline" class="form-input" style="color-scheme:light !important; background-color:#fff !important; color:#1e293b !important;" /></div>
              <div class="form-group"><label class="form-label">VULCAN (Rmt)</label><input type="number" step="0.001" id="cons-vulcan" class="form-input" style="color-scheme:light !important; background-color:#fff !important; color:#1e293b !important;" /></div>
              <div class="form-group"><label class="form-label">BILL Qty Sqmt</label><input type="number" step="0.001" id="cons-billqty" class="form-input" style="color-scheme:light !important; background-color:#fff !important; color:#1e293b !important;" /></div>
            </div>
            <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:12px;">
              <div class="form-group"><label class="form-label">Area+Fold</label><input type="number" step="0.001" id="cons-area-fold" class="form-input" style="color-scheme:light !important; background-color:#fff !important; color:#1e293b !important;" /></div>
              <div class="form-group"><label class="form-label">Fitting (Straight)</label><input type="number" step="0.001" id="cons-fitting" class="form-input" style="color-scheme:light !important; background-color:#fff !important; color:#1e293b !important;" /></div>
              <div class="form-group"><label class="form-label">Ratio (Fitting)</label><input type="number" step="0.001" id="cons-ratio" class="form-input" style="color-scheme:light !important; background-color:#fff !important; color:#1e293b !important;" /></div>
            </div>
          </div>

          <!-- Section 4: Calculated -->
          <div style="background:#fffbeb; border:1px solid #fde68a; padding:12px 16px; border-radius:8px; margin-bottom:16px;">
            <div style="font-size:0.8rem; font-weight:700; color:#b45309; text-transform:uppercase; margin-bottom:10px;">⚙️ 4. Calculated Outputs (Auto-Calculated by Formula)</div>
            <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:12px; margin-bottom:12px;">
              <div class="form-group"><label class="form-label" style="color:#92400e;">Feed Qty</label><input type="number" step="0.001" id="cons-feedqty" readonly class="form-input" style="background-color:#fef3c7; font-weight:700;" /></div>
              <div class="form-group"><label class="form-label" style="color:#92400e;">Scrap Sqmt</label><input type="number" step="0.001" id="cons-scrap" readonly class="form-input" style="background-color:#fef3c7;" /></div>
              <div class="form-group"><label class="form-label" style="color:#92400e;">Fold Sqmt</label><input type="number" step="0.001" id="cons-fold-sqmt" readonly class="form-input" style="background-color:#fef3c7;" /></div>
            </div>
            <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:12px; margin-bottom:12px;">
              <div class="form-group"><label class="form-label" style="color:#92400e;">Consumption (Kg)</label><input type="number" step="0.001" id="cons-consumption" readonly class="form-input" style="background-color:#fef3c7; font-weight:700;" /></div>
              <div class="form-group"><label class="form-label" style="color:#92400e;">Fold Kg</label><input type="number" step="0.001" id="cons-fold-kg" readonly class="form-input" style="background-color:#fef3c7;" /></div>
              <div class="form-group"><label class="form-label" style="color:#92400e;">Scrap Kg</label><input type="number" step="0.001" id="cons-scrap-kg" readonly class="form-input" style="background-color:#fef3c7;" /></div>
            </div>
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
              <div class="form-group"><label class="form-label" style="color:#92400e;">Scrap %</label><input type="number" step="0.01" id="cons-scrap-pct" readonly class="form-input" style="background-color:#fef3c7;" /></div>
              <div class="form-group"><label class="form-label" style="color:#92400e;">Fold %</label><input type="number" step="0.01" id="cons-fold-pct" readonly class="form-input" style="background-color:#fef3c7;" /></div>
            </div>
          </div>

          <div style="display:flex; justify-content:flex-end; gap:10px; margin-top:20px;">
            <button type="button" class="btn btn-secondary" onclick="document.getElementById('modal-consumption-entry').style.display='none'">Cancel</button>
            <button type="submit" class="btn btn-primary" id="btn-cons-submit">Save Entry</button>
          </div>
        </form>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  const form = document.getElementById('form-consumption-entry');

  // Add Product Name handler
  const productSelect = document.getElementById('cons-product');

  const populateProductDropdown = (selectVal = '') => {
    const list = getAllConsumptionProducts();
    let opts = '<option value="">Select Product...</option>';
    opts += '<option value="__ADD_NEW__" style="font-weight:700; color:#4f46e5; background:#f5f3ff;">➕ [Add New Product Name...]</option>';
    list.forEach(p => {
      const isSel = (selectVal && p.toLowerCase() === selectVal.toLowerCase()) ? 'selected' : '';
      opts += `<option value="${escapeHtml(p)}" ${isSel} style="background-color:#ffffff; color:#1e293b;">${escapeHtml(p)}</option>`;
    });
    productSelect.innerHTML = opts;
  };
  populateProductDropdown();

  productSelect.addEventListener('change', () => {
    if (productSelect.value === '__ADD_NEW__') {
      const newName = prompt('Enter new Product Name:');
      if (newName && newName.trim()) {
        const trimmed = newName.trim();
        saveCustomConsumptionProduct(trimmed);
        populateProductDropdown(trimmed);
        productSelect.value = trimmed;
      } else {
        productSelect.value = '';
      }
    }
  });

  // Job No auto-fill logic from planning projects
  const jobInput = document.getElementById('cons-job-no');
  const custInput = document.getElementById('cons-customer');
  const projInput = document.getElementById('cons-project');

  const handleJobLookup = () => {
    const val = (jobInput.value || '').trim().toLowerCase();
    if (!val || !Array.isArray(planningProjects)) return;
    const matched = planningProjects.find(p => p.job_no && p.job_no.trim().toLowerCase() === val);
    if (matched) {
      if (matched.customer_name) custInput.value = matched.customer_name;
      if (matched.project_name) projInput.value = matched.project_name;
    }
  };

  jobInput.addEventListener('input', handleJobLookup);
  jobInput.addEventListener('change', handleJobLookup);

  // When raw material is selected, automatically update unit (user can also manually type/change it)
  const rawMatSelect = document.getElementById('cons-raw-material');
  const unitsInput = document.getElementById('cons-units');
  if (rawMatSelect && unitsInput) {
    rawMatSelect.addEventListener('change', () => {
      const autoUnit = getUnitForMaterial(rawMatSelect.value);
      if (autoUnit) {
        unitsInput.value = autoUnit;
      }
      calcFields();
    });
  }

  // Auto-calculate logic
  const calcFields = () => {
    const dateVal = document.getElementById('cons-date').value;
    if (dateVal) {
      const d = new Date(dateVal);
      document.getElementById('cons-month').value = d.toLocaleString('default', { month: 'long' });
    } else {
      document.getElementById('cons-month').value = '';
    }

    const units = (document.getElementById('cons-units').value || '').trim();
    const rawMat = (document.getElementById('cons-raw-material').value || '').toLowerCase();

    const planning = parseFloat(document.getElementById('cons-planning').value) || 0;
    const sline = parseFloat(document.getElementById('cons-sline').value) || 0;
    const vulcan = parseFloat(document.getElementById('cons-vulcan').value) || 0;
    const areaFold = parseFloat(document.getElementById('cons-area-fold').value) || 0;

    let feedQty = 0;
    if (rawMat.includes('gsm')) {
      feedQty = (sline + vulcan) * 1.22;
    } else if (rawMat.includes('clamp')) {
      feedQty = 0; // Handled specially in excel, default 0 unless manually overridden
    } else {
      feedQty = planning;
    }
    document.getElementById('cons-feedqty').value = feedQty ? feedQty.toFixed(3) : '';

    if (units.toLowerCase() === 'sqmt') {
      document.getElementById('cons-scrap').value = (feedQty - areaFold).toFixed(3);
    } else {
      document.getElementById('cons-scrap').value = '';
    }
  };

  const inputs = form.querySelectorAll('input, select');
  inputs.forEach(input => {
    input.addEventListener('input', calcFields);
    input.addEventListener('change', calcFields);
  });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      
      const payload = {
        date: document.getElementById('cons-date').value,
        po_date: document.getElementById('cons-po-date').value,
        cust_po_no: document.getElementById('cons-cust-po').value,
        job_no: document.getElementById('cons-job-no').value,
        customer_name: document.getElementById('cons-customer').value,
        project_name: document.getElementById('cons-project').value,
        product: document.getElementById('cons-product').value,
        raw_material: document.getElementById('cons-raw-material').value,
        planning_sqmt: parseFloat(document.getElementById('cons-planning').value) || 0,
        sline_rmt: parseFloat(document.getElementById('cons-sline').value) || 0,
        vulcan_rmt: parseFloat(document.getElementById('cons-vulcan').value) || 0,
        bill_qty_sqmt: parseFloat(document.getElementById('cons-billqty').value) || 0,
        area_fold: parseFloat(document.getElementById('cons-area-fold').value) || 0,
        fitting: parseFloat(document.getElementById('cons-fitting').value) || 0,
        ratio: parseFloat(document.getElementById('cons-ratio').value) || 0,
        month: document.getElementById('cons-month').value,
        units: document.getElementById('cons-units').value,
        feed_qty: parseFloat(document.getElementById('cons-feedqty').value) || 0,
        scrap_sqmt: parseFloat(document.getElementById('cons-scrap').value) || 0
      };

      const btn = document.getElementById('btn-cons-submit');
      btn.textContent = 'Saving...';
      btn.disabled = true;

      try {
        const res = await apiFetch(`/consumption/entry?branch=${branch}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });

        if (!res || !res.ok) {
          const err = res ? await res.json().catch(()=>({})) : {};
          throw new Error(err.error || 'Failed to save consumption entry');
        }

        showToast('Consumption entry saved successfully!', 'success');
        modal.style.display = 'none';
        
        // Refresh panels if active
        const activeTile = document.querySelector('.dept-tile.active');
        const userStr = localStorage.getItem('user');
        if (userStr && activeTile) {
          const u = JSON.parse(userStr);
          if (activeTile.dataset.dept === 'balance') {
            renderBalancePanel(document.getElementById('dept-panel'), u.role, u);
          } else if (activeTile.dataset.dept === 'consumption') {
            renderConsumptionPanel(document.getElementById('dept-panel'), u.role, u);
          }
        }
      } catch (err) {
        showToast(err.message, 'error');
        btn.textContent = 'Save Entry';
        btn.disabled = false;
      }
    });

  // Set default date to today
  document.getElementById('cons-date').value = new Date().toISOString().split('T')[0];
  // Reset fields
  document.getElementById('form-consumption-entry').reset();
  document.getElementById('cons-date').value = new Date().toISOString().split('T')[0];
  // Re-trigger calc
  const ev = new Event('input');
  document.getElementById('cons-date').dispatchEvent(ev);

  modal.style.display = 'flex';
}


// ─── New Maintenance Department Panel ─────────────────────────
function renderNewMaintenancePanel(container, role, user) {
  const scopedBranch = (currentBranch || (user && user.branch) || 'maalur').toLowerCase();
  window.location.href = `/machine-maintenance.html?branch=${scopedBranch}`;
}
