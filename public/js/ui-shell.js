/**
 * ui-shell.js — Shared Enterprise Shell, Role-Tier Theme Engine & Uniform UI Helpers
 * Preserves 100% of existing IDs, event handlers, API calls, routes, and RBAC logic.
 */
(function (global) {
  'use strict';

  const THEME_KEY = 'erp_theme';
  const SIDEBAR_KEY = 'erp_sidebar_collapsed';

  // ── 1. Immediate Pre-Paint Role Tier & Theme Detection ──────────────────
  function readStoredUser() {
    try {
      const raw = sessionStorage.getItem('auth_user') || localStorage.getItem('auth_user');
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function resolveRoleTier(user) {
    if (!user) return 'department';
    const role = String(user.role || '').toLowerCase();
    if (role === 'admin' || user.hasAdminPower) return 'admin';
    if (role === 'manager') return 'manager';
    return 'department';
  }

  function getSavedTheme() {
    try {
      const t = localStorage.getItem(THEME_KEY);
      return t === 'dark' ? 'dark' : 'light';
    } catch (e) {
      return 'light';
    }
  }

  function applyTheme(theme) {
    const clean = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', clean);
    document.documentElement.style.colorScheme = clean;
    const metaScheme = document.querySelector('meta[name="color-scheme"]');
    if (metaScheme) metaScheme.setAttribute('content', clean);
    try { localStorage.setItem(THEME_KEY, clean); } catch (e) {}
    const btn = document.getElementById('erp-theme-toggle');
    if (btn && global.ErpIcons) {
      btn.innerHTML = clean === 'dark' ? global.ErpIcons.svg('sun', 16) : global.ErpIcons.svg('moon', 16);
      btn.setAttribute('title', clean === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode');
      btn.setAttribute('aria-label', clean === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode');
    }
  }

  function applyRoleTier(user) {
    const tier = resolveRoleTier(user || readStoredUser());
    document.documentElement.setAttribute('data-role-tier', tier);
    return tier;
  }

  // Apply synchronously right away before DOM paint
  const initialTier = applyRoleTier();
  applyTheme(getSavedTheme());

  // ── 2. Module Registry (Matches dashboard.js RBAC & routes identically) ─
  const MODULES = [
    { id: 'home', label: 'Dashboard', icon: 'layoutGrid', type: 'home', group: 'Workspace' },
    { id: 'overview', label: 'Overview', icon: 'barChart3', type: 'panel', group: 'Workspace' },
    { id: 'planning', label: 'Planning', icon: 'clipboardList', type: 'page', path: '/planning.html', group: 'Operations' },
    { id: 'purchase', label: 'Purchase', icon: 'shoppingCart', type: 'page', path: '/purchase.html', group: 'Operations' },
    { id: 'consumption', label: 'Consumption', icon: 'wrench', type: 'page', path: '/consumption.html', group: 'Operations' },
    { id: 'dispatch', label: 'Dispatch', icon: 'truck', type: 'panel', group: 'Operations' },
    { id: 'accounts', label: 'Accounts', icon: 'briefcase', type: 'page', path: '/accounts.html', group: 'Finance & Control' },
    { id: 'balance', label: 'Balance', icon: 'scale', type: 'panel', group: 'Finance & Control' },
    { id: 'scrap', label: 'Scrap', icon: 'recycle', type: 'panel', group: 'Finance & Control' },
    { id: 'operation_admin', label: 'Operation & Admin', icon: 'building2', type: 'page', path: '/maintenance.html', group: 'Plant & Compliance' },
    { id: 'maintenance', label: 'Maintainance', icon: 'settings', type: 'page', path: '/machine-maintenance.html', group: 'Plant & Compliance' },
    { id: 'security', label: 'Security', icon: 'shield', type: 'panel', group: 'Plant & Compliance' },
    { id: 'ehs', label: 'EH&S', icon: 'hardHat', type: 'panel', group: 'Plant & Compliance' },
    { id: 'archive', label: 'FY Archive & Backup', icon: 'archive', type: 'panel', group: 'System' },
    { id: 'users', label: 'Users', icon: 'users', type: 'panel', group: 'System' }
  ];

  function getActiveBranch(user) {
    const params = new URLSearchParams(window.location.search);
    return (
      params.get('branch') ||
      sessionStorage.getItem('active_branch') ||
      localStorage.getItem('active_branch') ||
      (user && user.branch) ||
      'maalur'
    ).toLowerCase();
  }

  function getDashboardHomeUrl(tier, branch) {
    const base = tier === 'admin'
      ? '/admin-dashboard.html'
      : tier === 'manager'
        ? '/manager-dashboard.html'
        : '/dept-dashboard.html';
    return branch ? `${base}?branch=${encodeURIComponent(branch)}` : base;
  }

  function isModulePermitted(mod, user, tier) {
    if (mod.id === 'home') return true;
    if (tier === 'admin') return true;
    if (tier === 'manager') {
      return mod.id !== 'archive';
    }
    if (!user) return false;
    if (mod.id === 'archive' || mod.id === 'users' || mod.id === 'overview') {
      const grants = Array.isArray(user.powerGrants) ? user.powerGrants : [];
      return grants.includes(mod.id);
    }
    const role = String(user.role || '').toLowerCase();
    const grants = Array.isArray(user.powerGrants) ? user.powerGrants : [];
    if (role === mod.id) return true;
    if ((role === 'maintainance' || role === 'maintenance') && mod.id === 'maintenance') return true;
    if (grants.includes(mod.id)) return true;
    if (mod.id === 'maintenance' && grants.includes('maintainance')) return true;
    if (role === 'purchase' && (mod.id === 'balance' || mod.id === 'scrap')) return true;
    if (role === 'consumption' && mod.id === 'balance') return true;
    return false;
  }

  function getCurrentModuleId() {
    const path = window.location.pathname.toLowerCase();
    const deptParam = new URLSearchParams(window.location.search).get('dept');
    if (deptParam) {
      return deptParam === 'maintainance' ? 'maintenance' : deptParam;
    }
    if (path.includes('planning.html')) return 'planning';
    if (path.includes('purchase.html')) return 'purchase';
    if (path.includes('consumption.html')) return 'consumption';
    if (path.includes('accounts.html')) return 'accounts';
    if (path.includes('machine-maintenance.html')) return 'maintenance';
    if (path.includes('maintenance.html')) return 'operation_admin';
    return 'home';
  }

  function navigateToModule(mod, user, tier) {
    const branch = getActiveBranch(user);
    const onDashboardPage = /-(dashboard)\.html$/i.test(window.location.pathname);

    if (mod.type === 'home') {
      if (onDashboardPage) {
        const panelEl = document.getElementById('content-panel');
        if (panelEl && !panelEl.classList.contains('hidden') && typeof global.closeDeptPanel === 'function') {
          global.closeDeptPanel({ pushHistory: true });
          updateBreadcrumbs();
          setActiveSidebarItem('home');
          return;
        }
      }
      window.location.href = getDashboardHomeUrl(tier, branch);
      return;
    }

    if (mod.type === 'page') {
      window.location.href = `${mod.path}?branch=${encodeURIComponent(branch)}`;
      return;
    }

    // Embedded panel
    if (onDashboardPage && typeof global.openDeptPanel === 'function') {
      // Ensure Admin has selected a branch first if still on branch selector
      const selectorEl = document.getElementById('branch-selector');
      if (selectorEl && !selectorEl.classList.contains('hidden')) {
        if (typeof global.showToast === 'function') {
          global.showToast('Please select a branch first.', 'info');
        }
        return;
      }
      global.openDeptPanel(mod.id, tier === 'department' ? 'department' : tier, user, { pushHistory: true });
      updateBreadcrumbs(mod.label);
      setActiveSidebarItem(mod.id);
      closeMobileSidebar();
      return;
    }

    window.location.href = `${getDashboardHomeUrl(tier, branch)}&dept=${encodeURIComponent(mod.id)}`;
  }

  function setActiveSidebarItem(modId) {
    document.querySelectorAll('.erp-sidebar-item[data-mod]').forEach(el => {
      el.classList.toggle('active', el.dataset.mod === modId);
    });
  }

  function closeMobileSidebar() {
    const sb = document.getElementById('erp-sidebar');
    const bd = document.getElementById('erp-sidebar-backdrop');
    if (sb) sb.classList.remove('mobile-open');
    if (bd) bd.classList.remove('open');
  }

  function formatBranchLabel(br) {
    if (!br) return 'Branch';
    return br.charAt(0).toUpperCase() + br.slice(1);
  }

  function updateBreadcrumbs(overrideModuleLabel) {
    const bc = document.getElementById('erp-breadcrumbs');
    if (!bc) return;
    const user = readStoredUser();
    const tier = applyRoleTier(user);
    const branch = getActiveBranch(user);
    const activeModId = getCurrentModuleId();
    const activeMod = MODULES.find(m => m.id === activeModId) || MODULES[0];
    const modLabel = overrideModuleLabel || activeMod.label;
    const chevron = global.ErpIcons ? global.ErpIcons.svg('chevronRight', 13) : '›';

    const homeUrl = getDashboardHomeUrl(tier, branch);
    bc.innerHTML = `
      <a class="erp-breadcrumb-item" href="${homeUrl}">CamDuct KNND</a>
      <span aria-hidden="true">${chevron}</span>
      <span class="erp-breadcrumb-item">${formatBranchLabel(branch)}</span>
      <span aria-hidden="true">${chevron}</span>
      <span class="erp-breadcrumb-current">${modLabel}</span>
    `;
  }

  // ── 3. Upgrade Topbar & Icons Non-Destructively ─────────────────────────
  function upgradeTopbarControls(topbar, user, tier) {
    const icons = global.ErpIcons;
    if (!topbar || !icons) return;

    // Replace old .topbar-logo block with left controls (mobile hamburger + breadcrumbs + tier badge)
    const oldLogo = topbar.querySelector('.topbar-logo');
    let leftSlot = topbar.querySelector('.erp-topbar-left');
    if (!leftSlot) {
      leftSlot = document.createElement('div');
      leftSlot.className = 'erp-topbar-left';
      if (oldLogo) {
        oldLogo.replaceWith(leftSlot);
      } else {
        topbar.prepend(leftSlot);
      }
    }

    const tierLabel = tier === 'admin' ? 'Admin Tier' : tier === 'manager' ? 'Manager Tier' : 'Department Portal';
    leftSlot.innerHTML = `
      <button type="button" class="erp-mobile-menu-btn" id="erp-mobile-menu-btn" aria-label="Open navigation menu">
        ${icons.svg('menu', 18)}
      </button>
      <nav class="erp-breadcrumbs" id="erp-breadcrumbs" aria-label="Breadcrumb"></nav>
      <span class="erp-tier-badge" id="erp-tier-badge" title="Active Role Visual Tier">${tierLabel}</span>
    `;
    updateBreadcrumbs();

    const rightSlot = topbar.querySelector('.topbar-right');
    if (rightSlot) {
      // Inject Global Search & Theme Toggle before Notification Bell
      if (!document.getElementById('erp-global-search')) {
        const searchWrap = document.createElement('div');
        searchWrap.className = 'erp-global-search';
        searchWrap.id = 'erp-global-search';
        searchWrap.innerHTML = `
          <span class="erp-global-search-icon">${icons.svg('search', 14)}</span>
          <input type="text" class="erp-global-search-input" id="erp-global-search-input" placeholder="Quick jump to module..." aria-label="Quick jump to module" autocomplete="off" />
          <span class="erp-global-search-kbd">Ctrl K</span>
          <div class="erp-global-search-results hidden" id="erp-global-search-results" role="listbox"></div>
        `;
        rightSlot.prepend(searchWrap);
      }

      if (!document.getElementById('erp-theme-toggle')) {
        const themeBtn = document.createElement('button');
        themeBtn.type = 'button';
        themeBtn.id = 'erp-theme-toggle';
        themeBtn.className = 'erp-theme-btn';
        const curTheme = getSavedTheme();
        themeBtn.innerHTML = curTheme === 'dark' ? icons.svg('sun', 16) : icons.svg('moon', 16);
        themeBtn.title = curTheme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode';
        themeBtn.setAttribute('aria-label', themeBtn.title);
        themeBtn.addEventListener('click', () => {
          const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
          applyTheme(next);
        });
        const notifContainer = rightSlot.querySelector('#notif-btn')?.parentElement;
        if (notifContainer) {
          rightSlot.insertBefore(themeBtn, notifContainer);
        } else {
          rightSlot.prepend(themeBtn);
        }
      }

      // Normalize Notification Bell icon & title cleanly
      const notifBtn = document.getElementById('notif-btn');
      if (notifBtn) {
        const badge = notifBtn.querySelector('#notif-badge');
        notifBtn.innerHTML = icons.svg('bell', 16);
        if (badge) notifBtn.appendChild(badge);
        notifBtn.setAttribute('aria-label', 'Notifications');
      }
      const notifHeaderTitle = document.querySelector('#notif-panel .notif-panel-header h4');
      if (notifHeaderTitle) {
        notifHeaderTitle.textContent = 'Notifications';
      }
      const markAllBtn = document.getElementById('mark-all-read');
      if (markAllBtn) {
        markAllBtn.innerHTML = `${icons.svg('checkCheck', 13)}<span>Mark all read</span>`;
      }

      // Normalize standard action buttons (keep exact IDs & classes)
      const backBtn = document.getElementById('back-btn');
      if (backBtn) {
        backBtn.innerHTML = `${icons.svg('arrowLeft', 14)}<span>Back</span>`;
      }
      const refreshBtn = document.getElementById('refresh-btn');
      if (refreshBtn) {
        refreshBtn.innerHTML = `<span class="refresh-icon" style="display:inline-flex; transition:transform 0.5s ease-in-out;">${icons.svg('refresh', 14)}</span><span>Refresh</span>`;
      }
      const logoutBtn = document.getElementById('logout-btn');
      if (logoutBtn) {
        logoutBtn.innerHTML = `${icons.svg('logOut', 14)}<span>Logout</span>`;
      }
      const revertBtn = document.getElementById('revert-power-btn');
      if (revertBtn) {
        revertBtn.innerHTML = `${icons.svg('rotateCcw', 14)}<span style="font-size:0.72rem; font-weight:700; letter-spacing:0.03em;">REVERT POWER</span>`;
      }
    }
  }

  // ── 4. Build Collapsible Sidebar Shell ──────────────────────────────────
  function buildAppShell() {
    const path = window.location.pathname.toLowerCase();
    // Skip login/gate/portal & standalone style guide (handles own preview)
    if (
      path === '/' ||
      path.endsWith('/index.html') ||
      path.endsWith('/portal.html') ||
      path.endsWith('/style-guide.html')
    ) {
      return;
    }

    const topbar = document.querySelector('header.topbar');
    if (!topbar || document.getElementById('erp-sidebar')) return;

    const user = readStoredUser();
    const tier = applyRoleTier(user);
    const icons = global.ErpIcons;
    const isCollapsed = localStorage.getItem(SIDEBAR_KEY) === 'true';

    document.body.classList.add('erp-shell-enabled');
    if (isCollapsed) document.body.classList.add('erp-sidebar-collapsed');

    const layout = document.createElement('div');
    layout.className = 'erp-app-layout';

    const sidebar = document.createElement('aside');
    sidebar.id = 'erp-sidebar';
    sidebar.className = 'erp-sidebar' + (isCollapsed ? ' collapsed' : '');
    sidebar.setAttribute('aria-label', 'Primary ERP Navigation');

    const tierSubtitle = tier === 'admin' ? 'Admin Console' : tier === 'manager' ? 'Manager Suite' : 'Operations Portal';
    const currentModId = getCurrentModuleId();
    const visibleMods = MODULES.filter(m => isModulePermitted(m, user, tier));

    const groups = [];
    visibleMods.forEach(m => {
      let g = groups.find(x => x.name === m.group);
      if (!g) {
        g = { name: m.group, items: [] };
        groups.push(g);
      }
      g.items.push(m);
    });

    const navHtml = groups.map(g => `
      <div class="erp-sidebar-group-label">${g.name}</div>
      ${g.items.map(m => `
        <button type="button"
          class="erp-sidebar-item${m.id === currentModId ? ' active' : ''}"
          data-mod="${m.id}"
          title="${m.label}">
          ${icons ? icons.svg(m.icon, 16) : ''}
          <span class="erp-sidebar-item-label">${m.label}</span>
        </button>
      `).join('')}
    `).join('');

    sidebar.innerHTML = `
      <div class="erp-sidebar-brand">
        <a class="erp-sidebar-brand-link" href="${getDashboardHomeUrl(tier, getActiveBranch(user))}">
          <div class="erp-sidebar-logo-wrap">
            <img src="/images/camduct_cd_logo.png" alt="CamDuct Logo" />
          </div>
          <div class="erp-sidebar-brand-text">
            <span class="erp-sidebar-title">CamDuct KNND</span>
            <span class="erp-sidebar-tier-pill">${tierSubtitle}</span>
          </div>
        </a>
        <button type="button" class="erp-sidebar-collapse-btn" id="erp-sidebar-collapse-btn" title="Collapse / Expand sidebar" aria-label="Toggle sidebar">
          ${icons ? icons.svg(isCollapsed ? 'panelLeftOpen' : 'panelLeftClose', 15) : '☰'}
        </button>
      </div>
      <div class="erp-sidebar-search-box">
        <div class="erp-sidebar-search-input-wrap">
          ${icons ? icons.svg('search', 13) : ''}
          <input type="text" class="erp-sidebar-search-input" id="erp-sidebar-filter" placeholder="Filter modules..." aria-label="Filter navigation modules" />
        </div>
      </div>
      <nav class="erp-sidebar-nav" id="erp-sidebar-nav">
        ${navHtml}
      </nav>
      <div class="erp-sidebar-footer">
        <a class="erp-sidebar-item" href="/style-guide.html" title="Design System &amp; Style Guide">
          ${icons ? icons.svg('palette', 16) : ''}
          <span class="erp-sidebar-item-label">Design System Guide</span>
        </a>
      </div>
    `;

    const backdrop = document.createElement('div');
    backdrop.id = 'erp-sidebar-backdrop';
    backdrop.className = 'erp-sidebar-backdrop';

    const mainWrap = document.createElement('div');
    mainWrap.id = 'erp-main-wrapper';
    mainWrap.className = 'erp-main-wrapper';

    // Collect children to move into mainWrap (keep modals, toast-container, and scripts at body root)
    const nodesToMove = [];
    Array.from(document.body.children).forEach(child => {
      if (
        child.tagName === 'SCRIPT' ||
        child.classList.contains('modal-backdrop') ||
        child.classList.contains('toast-container')
      ) {
        return;
      }
      nodesToMove.push(child);
    });

    document.body.insertBefore(layout, document.body.firstChild);
    layout.appendChild(sidebar);
    layout.appendChild(backdrop);
    layout.appendChild(mainWrap);
    nodesToMove.forEach(node => mainWrap.appendChild(node));

    upgradeTopbarControls(topbar, user, tier);
    upgradeDashboardTileIcons();

    // Event bindings for sidebar & global search
    const collapseBtn = document.getElementById('erp-sidebar-collapse-btn');
    if (collapseBtn) {
      collapseBtn.addEventListener('click', () => {
        const nextCollapsed = !sidebar.classList.contains('collapsed');
        sidebar.classList.toggle('collapsed', nextCollapsed);
        document.body.classList.toggle('erp-sidebar-collapsed', nextCollapsed);
        try { localStorage.setItem(SIDEBAR_KEY, String(nextCollapsed)); } catch (e) {}
        if (icons) {
          collapseBtn.innerHTML = icons.svg(nextCollapsed ? 'panelLeftOpen' : 'panelLeftClose', 15);
        }
      });
    }

    const mobileBtn = document.getElementById('erp-mobile-menu-btn');
    if (mobileBtn) {
      mobileBtn.addEventListener('click', () => {
        sidebar.classList.add('mobile-open');
        backdrop.classList.add('open');
      });
    }
    backdrop.addEventListener('click', closeMobileSidebar);

    sidebar.querySelectorAll('.erp-sidebar-item[data-mod]').forEach(btn => {
      btn.addEventListener('click', () => {
        const mod = MODULES.find(m => m.id === btn.dataset.mod);
        if (mod) navigateToModule(mod, readStoredUser() || user, tier);
      });
    });

    const sidebarFilter = document.getElementById('erp-sidebar-filter');
    if (sidebarFilter) {
      sidebarFilter.addEventListener('input', () => {
        const q = sidebarFilter.value.trim().toLowerCase();
        sidebar.querySelectorAll('.erp-sidebar-item[data-mod]').forEach(btn => {
          const txt = btn.textContent.toLowerCase();
          btn.style.display = (!q || txt.includes(q)) ? '' : 'none';
        });
      });
    }

    setupGlobalSearch(visibleMods, user, tier);
  }

  function setupGlobalSearch(visibleMods, user, tier) {
    const input = document.getElementById('erp-global-search-input');
    const results = document.getElementById('erp-global-search-results');
    if (!input || !results) return;

    function renderHits(q) {
      const clean = (q || '').trim().toLowerCase();
      const hits = visibleMods.filter(m => !clean || m.label.toLowerCase().includes(clean) || m.group.toLowerCase().includes(clean));
      if (hits.length === 0) {
        results.innerHTML = `<div style="padding:12px; text-align:center; font-size:12px; color:var(--text-muted);">No matching modules</div>`;
      } else {
        results.innerHTML = hits.map(m => `
          <button type="button" class="erp-global-search-hit" data-mod="${m.id}">
            <span style="display:inline-flex; align-items:center; gap:8px; font-weight:600;">
              ${global.ErpIcons ? global.ErpIcons.svg(m.icon, 14) : ''}
              <span>${m.label}</span>
            </span>
            <span style="font-size:11px; color:var(--text-muted);">${m.group}</span>
          </button>
        `).join('');
        results.querySelectorAll('.erp-global-search-hit').forEach(hitBtn => {
          hitBtn.addEventListener('click', () => {
            const mod = MODULES.find(x => x.id === hitBtn.dataset.mod);
            results.classList.add('hidden');
            input.value = '';
            if (mod) navigateToModule(mod, readStoredUser() || user, tier);
          });
        });
      }
      results.classList.remove('hidden');
    }

    input.addEventListener('focus', () => renderHits(input.value));
    input.addEventListener('input', () => renderHits(input.value));
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        results.classList.add('hidden');
        input.blur();
      } else if (e.key === 'Enter') {
        const firstHit = results.querySelector('.erp-global-search-hit');
        if (firstHit) firstHit.click();
      }
    });

    document.addEventListener('click', (e) => {
      if (!e.target.closest('#erp-global-search')) {
        results.classList.add('hidden');
      }
    });

    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        input.focus();
      }
    });
  }

  function upgradeDashboardTileIcons() {
    const icons = global.ErpIcons;
    if (!icons) return;
    document.querySelectorAll('.dept-tile[data-dept]').forEach(tile => {
      const dept = tile.dataset.dept === 'maintainance' ? 'maintenance' : tile.dataset.dept;
      const mod = MODULES.find(m => m.id === dept);
      const iconBox = tile.querySelector('.dept-tile-icon');
      if (mod && iconBox) {
        iconBox.innerHTML = icons.svg(mod.icon, 22);
      }
    });
    document.querySelectorAll('.branch-card[data-branch] .branch-card-icon').forEach(el => {
      el.innerHTML = icons.svg('factory', 30);
    });
  }

  // Unified Stroke Icon hydration across static & dynamically rendered DOM
  function attachEmojiHydrator() {
    const icons = global.ErpIcons;
    if (!icons || typeof icons.hydrateEmojis !== 'function') return;

    let isHydrating = false;
    let pendingRoots = new Set();
    let flushScheduled = false;

    const flush = () => {
      flushScheduled = false;
      if (isHydrating) return;
      isHydrating = true;
      try {
        pendingRoots.forEach(node => {
          if (node && node.isConnected) {
            icons.hydrateEmojis(node);
          }
        });
        pendingRoots.clear();
      } finally {
        isHydrating = false;
      }
    };

    const runInitial = () => {
      if (isHydrating) return;
      isHydrating = true;
      try {
        icons.hydrateEmojis(document.body);
      } finally {
        isHydrating = false;
      }
    };

    runInitial();

    if (global.MutationObserver && document.body) {
      const mo = new MutationObserver((mutations) => {
        if (isHydrating) return;
        for (const m of mutations) {
          if (m.type === 'childList') {
            m.addedNodes.forEach(n => {
              if (n.nodeType === 1 && !n.classList.contains('erp-inline-icon')) {
                pendingRoots.add(n);
              } else if (n.nodeType === 3 && n.parentElement && !n.parentElement.closest('.erp-inline-icon')) {
                pendingRoots.add(n.parentElement);
              }
            });
          } else if (m.type === 'characterData' && m.target && m.target.parentElement) {
            if (!m.target.parentElement.closest('.erp-inline-icon')) {
              pendingRoots.add(m.target.parentElement);
            }
          }
        }
        if (pendingRoots.size > 0 && !flushScheduled) {
          flushScheduled = true;
          Promise.resolve().then(flush);
        }
      });
      mo.observe(document.body, { childList: true, subtree: true, characterData: true });
    }
  }

  // Listen to history navigation & panel title / branch mutations so breadcrumbs/sidebar stay synced
  function attachDashboardSyncObservers() {
    const sync = () => {
      const freshUser = readStoredUser();
      applyRoleTier(freshUser);
      updateBreadcrumbs();
      setActiveSidebarItem(getCurrentModuleId());
    };
    window.addEventListener('popstate', () => setTimeout(sync, 40));

    const targets = [
      document.getElementById('panel-title'),
      document.getElementById('branch-pill-text'),
      document.getElementById('content-panel')
    ].filter(Boolean);

    if (targets.length && global.MutationObserver) {
      const mo = new MutationObserver(() => sync());
      targets.forEach(t => mo.observe(t, { childList: true, characterData: true, attributes: true, attributeFilter: ['class'] }));
    }
    setTimeout(sync, 450);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      buildAppShell();
      attachEmojiHydrator();
      attachDashboardSyncObservers();
    });
  } else {
    buildAppShell();
    attachEmojiHydrator();
    attachDashboardSyncObservers();
  }

  global.ErpShell = {
    applyTheme,
    applyRoleTier,
    resolveRoleTier,
    updateBreadcrumbs,
    setActiveSidebarItem,
    MODULES
  };
})(window);
