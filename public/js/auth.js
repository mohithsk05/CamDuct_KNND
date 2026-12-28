/**
 * auth.js — Shared authentication utilities for all pages
 */
const API = '/api';

/** Get stored auth token */
function getToken() {
  return sessionStorage.getItem('auth_token') || localStorage.getItem('auth_token');
}

/** Set stored auth credentials in both sessionStorage and localStorage for refresh resilience */
function setAuthSession(token, user) {
  try {
    if (token) {
      sessionStorage.setItem('auth_token', token);
      localStorage.setItem('auth_token', token);
    }
    if (user) {
      const userStr = typeof user === 'string' ? user : JSON.stringify(user);
      sessionStorage.setItem('auth_user', userStr);
      localStorage.setItem('auth_user', userStr);
    }
  } catch (e) {
    console.warn('Failed saving auth session to storage:', e);
  }
}

/** Clear all auth credentials from storage */
function clearAuthSession() {
  try {
    sessionStorage.removeItem('auth_token');
    sessionStorage.removeItem('auth_user');
    localStorage.removeItem('auth_token');
    localStorage.removeItem('auth_user');
    sessionStorage.removeItem('active_branch');
    localStorage.removeItem('active_branch');
  } catch (e) {
    console.warn('Failed clearing auth session:', e);
  }
}

/** Escape HTML special characters */
function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// ─── Globally prevent mouse wheel from changing values on number inputs ───────
document.addEventListener('wheel', function(e) {
  if (document.activeElement && document.activeElement.type === 'number') {
    document.activeElement.blur();
  }
}, { passive: true });

document.addEventListener('focusin', function(e) {
  if (e.target && (e.target.type === 'number' || (e.target.tagName === 'INPUT' && !e.target.readOnly))) {
    if (e.target.type === 'number' && !e.target.__wheelPreventAttached) {
      e.target.__wheelPreventAttached = true;
      e.target.addEventListener('wheel', function(we) {
        we.preventDefault();
      }, { passive: false });
    }
    const val = (e.target.value || '').trim();
    if (val === '0' || val === '0.00' || val === '0.0' || val === '0.0000') {
      e.target.value = '';
    } else if (val && e.target.type === 'number') {
      setTimeout(() => {
        try { e.target.select(); } catch (_) {}
      }, 10);
    }
  }
});

/** Get current user object */
function getUser() {
  const raw = sessionStorage.getItem('auth_user') || localStorage.getItem('auth_user');
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}
function getAuthUser() {
  return getUser();
}

/** Refresh current user object from server (/api/auth/me) */
async function refreshUser() {
  const token = getToken();
  if (!token) return null;
  try {
    const res = await apiFetch('/auth/me');
    if (res && res.ok) {
      const freshUser = await res.json();
      // Always save fresh server data (includes updated role and hasAdminPower)
      setAuthSession(token, freshUser);
      return freshUser;
    }
    // 401 = token expired/invalid - clear storage
    if (res && res.status === 401) {
      clearAuthSession();
    }
    return null;
  } catch (e) {
    // Network error - return cached user as fallback so page does not break offline
    return getUser();
  }
}

/** Authenticated fetch helper */
async function apiFetch(path, options = {}) {
  const token = getToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  // If sending FormData, remove Content-Type so browser sets it with boundary
  if (options.body instanceof FormData) {
    delete headers['Content-Type'];
  }

  // Normalize path to prevent double '/api/api' if path already has '/api/'
  const normalizedPath = path.startsWith('/api/') ? path.substring(4) : (path === '/api' ? '' : path);
  const res = await fetch(`${API}${normalizedPath}`, { ...options, headers });
  if (res.status === 401) {
    // Token expired — redirect to portal
    clearAuthSession();
    window.location.href = '/portal.html';
    return;
  }
  return res;
}

/** Guard: ensure user is logged in and has the correct role */
function requireAuth(allowedRoles) {
  const token = getToken();
  const user = getUser();
  if (!token || !user) {
    clearAuthSession();
    window.location.href = '/portal.html';
    return null;
  }
  if (allowedRoles) {
    const userRole = user.role;
    const powerGrants = user.powerGrants || [];
    const isRoleAllowed = allowedRoles.includes(userRole);
    const isAdminHolder = allowedRoles.includes('admin') && user.hasAdminPower;
    const isPowerGranted = powerGrants.some(g => allowedRoles.includes(g));
    const isPurchaseDefaultUnlocked = userRole === 'purchase' && (allowedRoles.includes('balance') || allowedRoles.includes('scrap'));
    const isConsumptionDefaultUnlocked = userRole === 'consumption' && allowedRoles.includes('balance');

    if (!isRoleAllowed && !isAdminHolder && !isPowerGranted && !isPurchaseDefaultUnlocked && !isConsumptionDefaultUnlocked) {
      window.location.href = '/portal.html';
      return null;
    }
  }
  return user;
}

/** Toast notification system */
function showToast(message, type = 'info', duration = 3500) {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const icons = {
    success: '✅',
    error: '❌',
    info: 'ℹ️',
  };

  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.innerHTML = `<span>${icons[type] || 'ℹ️'}</span><span>${message}</span>`;
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(40px)';
    toast.style.transition = 'all 0.25s ease';
    setTimeout(() => toast.remove(), 300);
  }, duration);
}

/** Format date string */
function formatDate(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

/** Format datetime string */
function formatDateTime(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/** Capitalise first letter */
function capitalize(str) {
  if (!str) return '';
  return str.charAt(0).toUpperCase() + str.slice(1);
}

/** Setup logout button */
function setupLogout() {
  const btn = document.getElementById('logout-btn');
  if (btn) {
    btn.addEventListener('click', () => {
      clearAuthSession();
      window.location.href = '/portal.html';
    });
  }
}

/** Setup navigation on user chip (Admin / Owner, Manager, or Dept name) to return directly to Dashboard */
function setupUserChipNavigation(user) {
  const chips = document.querySelectorAll('.user-chip, #user-chip');
  if (!chips || chips.length === 0) return;

  const urlParams = new URLSearchParams(window.location.search);
  const branch = urlParams.get('branch') || sessionStorage.getItem('active_branch') || localStorage.getItem('active_branch') || (user && user.branch) || 'maalur';

  chips.forEach(chip => {
    chip.style.cursor = 'pointer';
    chip.setAttribute('title', 'Return to Dashboard');

    if (chip.__dashNavAttached) return;
    chip.__dashNavAttached = true;

    chip.addEventListener('click', (e) => {
      e.preventDefault();
      const u = getUser() || user;
      const role = u ? (u.role || '').toLowerCase() : '';
      const isAdminHolder = u && (role === 'admin' || u.hasAdminPower || (u.powerGrants && u.powerGrants.includes('admin')));

      const curPath = window.location.pathname.toLowerCase();
      const panelEl = document.getElementById('content-panel');
      const isPanelOpen = panelEl && !panelEl.classList.contains('hidden');
      const returnToTilesIfOpen = () => {
        if (isPanelOpen && typeof closeDeptPanel === 'function') {
          const modalRoot = document.getElementById('ehs-modal-root');
          if (modalRoot) modalRoot.innerHTML = '';
          if (typeof window._resetPanelNavHistory === 'function') window._resetPanelNavHistory();
          closeDeptPanel({ pushHistory: true });
          window.scrollTo({ top: 0, behavior: 'smooth' });
          return true;
        }
        return false;
      };

      if (isAdminHolder) {
        if (curPath.endsWith('admin-dashboard.html')) {
          if (!returnToTilesIfOpen()) {
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }
        } else {
          window.location.href = `/admin-dashboard.html?branch=${encodeURIComponent(branch)}`;
        }
      } else if (role === 'manager') {
        if (curPath.endsWith('manager-dashboard.html')) {
          if (!returnToTilesIfOpen()) {
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }
        } else {
          window.location.href = `/manager-dashboard.html?branch=${encodeURIComponent(branch)}`;
        }
      } else {
        if (curPath.endsWith('dept-dashboard.html')) {
          if (!returnToTilesIfOpen()) {
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }
        } else {
          window.location.href = `/dept-dashboard.html?branch=${encodeURIComponent(branch)}`;
        }
      }
    });
  });
}

/** Populate user info in topbar */
function populateTopbar(user) {
  const nameEl = document.getElementById('user-name');
  const avatarEl = document.getElementById('user-avatar');
  if (nameEl) nameEl.textContent = user.full_name;
  if (avatarEl) avatarEl.textContent = user.full_name.charAt(0).toUpperCase();
  setupUserChipNavigation(user);
}

/** Helper to check if a notification is unread */
function isNotifUnread(n) {
  if (!n) return false;
  return n.is_read === 0 || n.is_read === '0' || n.is_read === false || n.is_read === null || n.is_read === undefined;
}

/** Helper to format validity display text */
function formatValidityLabel(validity) {
  if (!validity) return '';
  if (typeof validity === 'string' && validity.includes('T')) {
    const expTime = new Date(validity).getTime();
    if (!isNaN(expTime)) {
      const diffMs = expTime - Date.now();
      if (diffMs <= 0) return 'Expired';
      const hours = Math.ceil(diffMs / (1000 * 60 * 60));
      if (hours <= 24) return `${hours} Hours`;
      const days = Math.ceil(hours / 24);
      return `${days} Days`;
    }
    return '1 Day';
  }
  const map = {
    '1day': '1 Day',
    '3day': '3 Days',
    '5day': '5 Days',
    '1week': '1 Week',
    '1month': '1 Month',
    '1year': '1 Year'
  };
  return map[validity] || validity || '1 Day';
}

/** Helper to extract real message text from notification object */
function getNotifMessage(n) {
  if (!n) return 'System Notification';
  const valKeys = ['1day', '3day', '5day', '1week', '1month', '1year'];

  if (n.message && valKeys.includes(String(n.message).toLowerCase()) && n.type && !['custom', 'system', 'review', 'planning'].includes(String(n.type).toLowerCase())) {
    return n.type;
  }
  if (n.message && n.message !== 'undefined') return n.message;
  if (n.type && !['custom', 'system', 'review', 'planning'].includes(n.type)) return n.type;
  if (n.role && !['admin', 'manager', 'planning', 'purchase', 'dispatch', 'accounts'].includes(n.role)) return n.role;
  return 'System Notification';
}

/** Helper to extract validity display text from notification object */
function getNotifValidity(n) {
  if (!n) return '';
  const valKeys = ['1day', '3day', '5day', '1week', '1month', '1year'];
  if (n.validity && valKeys.includes(String(n.validity).toLowerCase())) {
    return formatValidityLabel(n.validity);
  }
  if (n.message && valKeys.includes(String(n.message).toLowerCase())) {
    return formatValidityLabel(n.message);
  }
  if (n.validity) {
    return formatValidityLabel(n.validity);
  }
  return '';
}

/** Inject Send Notification modal dynamically into body if missing */
function getNotifIconSvg(name, size) {
  if (typeof window !== 'undefined' && window.ErpIcons && typeof window.ErpIcons.svg === 'function') {
    return window.ErpIcons.svg(name, size || 14);
  }
  return '';
}

let activeReplyContext = null;
let activeReplyRecipients = null;

function inferNotifSourceRole(notif) {
  if (!notif) return '';
  const sName = (notif.sender_name || '').toLowerCase();
  const d = (notif.dept || '').toLowerCase();
  const t = (notif.type || '').toLowerCase();
  const combined = `${d} ${t} ${sName}`;
  if (sName.includes('admin / owner') || sName === 'admin') return 'admin';
  if (combined.includes('ehs') || combined.includes('eh&s') || combined.includes('safety')) return 'ehs';
  if (combined.includes('maintainance') || combined.includes('maintenance') || combined.includes('maint')) return 'maintainance';
  if (combined.includes('account')) return 'accounts';
  if (combined.includes('planning') || t === 'review') return 'planning';
  if (combined.includes('purchase')) return 'purchase';
  if (combined.includes('consumption')) return 'consumption';
  if (combined.includes('dispatch')) return 'dispatch';
  if (combined.includes('security')) return 'security';
  if (combined.includes('operation')) return 'operation_admin';
  if (combined.includes('manager')) return 'manager';
  return '';
}

function resolveReplyRecipients(notif, allUsers) {
  const users = Array.isArray(allUsers) ? allUsers : [];
  const me = getUser();
  const myId = me && me.id !== undefined ? String(me.id) : '';
  const myRole = ((me && me.role) || '').toLowerCase();
  const nBranch = (notif.branch || window.currentBranch || (me && me.branch) || '').toLowerCase();
  const formatUserLabel = (u) => {
    if (!u) return '';
    return u.full_name || (u.branch ? `${(u.role || u.username || '').toUpperCase()} - ${u.branch.toUpperCase()}` : (u.username || 'User'));
  };

  const out = [];
  const addUnique = (u) => {
    if (!u || !u.id) return;
    if (String(u.id) === myId) return;
    if (!out.some(x => String(x.id) === String(u.id))) {
      out.push({ id: String(u.id), label: formatUserLabel(u) });
    }
  };

  const isSelfSent = currentNotifTab === 'sent' || (myId && notif.sender_id && String(notif.sender_id) === myId);
  if (isSelfSent) {
    if (notif.target_user_id === 'all' || notif.role === 'all') {
      return { ids: ['all'], labels: ['ALL USERS (Broadcast)'] };
    }
    if (notif.target_user_id) {
      const target = users.find(u => String(u.id) === String(notif.target_user_id));
      if (target) addUnique(target);
      else if (notif.target_user_name) {
        return { ids: [String(notif.target_user_id)], labels: [notif.target_user_name] };
      }
    }
    if (out.length === 0 && notif.role) {
      users.filter(u => (u.role || '').toLowerCase() === notif.role.toLowerCase() && (u.role === 'admin' || !nBranch || (u.branch || '').toLowerCase() === nBranch)).forEach(addUnique);
    }
  } else {
    // 1. Direct sender ID from a real user
    if (notif.sender_id && String(notif.sender_id) !== '0') {
      const senderUser = users.find(u => String(u.id) === String(notif.sender_id));
      if (senderUser) addUnique(senderUser);
    }

    // 2. Department / System-generated alerts (sender_id === 0 or missing)
    if (out.length === 0) {
      const sourceRole = inferNotifSourceRole(notif);
      if (sourceRole === 'admin') {
        users.filter(u => (u.role || '').toLowerCase() === 'admin').forEach(addUnique);
      } else if (sourceRole && myRole !== sourceRole) {
        // Admin, Manager, or another department replying to a department/monitor alert -> target that branch's department user
        users.filter(u => {
          const r = (u.role || '').toLowerCase();
          const b = (u.branch || '').toLowerCase();
          return r === sourceRole && (!nBranch || b === nBranch);
        }).forEach(addUnique);
        if (out.length === 0) {
          users.filter(u => (u.role || '').toLowerCase() === sourceRole).forEach(addUnique);
        }
      } else if (sourceRole && myRole === sourceRole) {
        // Same department replying to its own module alert -> escalate reply to branch Manager + Admin
        users.filter(u => (u.role || '').toLowerCase() === 'manager' && (!nBranch || (u.branch || '').toLowerCase() === nBranch)).forEach(addUnique);
        users.filter(u => (u.role || '').toLowerCase() === 'admin').forEach(addUnique);
      }

      // 3. Name fallback
      if (out.length === 0 && notif.sender_name) {
        const sName = notif.sender_name.toLowerCase();
        users.filter(u => {
          const fn = (u.full_name || '').toLowerCase();
          const un = (u.username || '').toLowerCase();
          return (fn && (fn.includes(sName) || sName.includes(fn))) || (un && sName.includes(un));
        }).forEach(addUnique);
      }

      // 4. Final fallback: Manager / Admin depending on logged-in user role
      if (out.length === 0) {
        if (myRole === 'admin' && nBranch) {
          users.filter(u => (u.role || '').toLowerCase() === 'manager' && (u.branch || '').toLowerCase() === nBranch).forEach(addUnique);
        } else {
          users.filter(u => (u.role || '').toLowerCase() === 'admin').forEach(addUnique);
          if (myRole !== 'manager' && nBranch) {
            users.filter(u => (u.role || '').toLowerCase() === 'manager' && (u.branch || '').toLowerCase() === nBranch).forEach(addUnique);
          }
        }
      }
    }
  }

  return {
    ids: out.map(x => x.id),
    labels: out.map(x => x.label)
  };
}

function setSendNotifReplyContext(notif, resolvedRecipients) {
  if (!notif) {
    clearSendNotifReplyContext();
    return;
  }
  const msgText = getNotifMessage(notif);
  const senderLabel = notif.sender_name || (notif.role ? notif.role.toUpperCase() : 'System Notification');
  activeReplyContext = {
    id: notif.id || null,
    sender_id: notif.sender_id,
    sender_name: senderLabel,
    role: notif.role || null,
    branch: notif.branch || null,
    target_user_id: notif.target_user_id || null,
    target_user_name: notif.target_user_name || null,
    message: msgText,
    created_at: notif.created_at || null
  };

  const banner = document.getElementById('send-notif-reply-banner');
  const senderEl = document.getElementById('send-notif-reply-sender');
  const timeEl = document.getElementById('send-notif-reply-time');
  const msgEl = document.getElementById('send-notif-reply-msg');
  const titleEl = document.getElementById('send-notif-modal-title');
  const recipientsGroup = document.getElementById('send-notif-recipients-group');
  const autoRow = document.getElementById('send-notif-auto-recipient-row');
  const autoPills = document.getElementById('send-notif-auto-recipient-pills');
  const submitBtn = document.getElementById('send-notif-submit');

  if (senderEl) senderEl.textContent = `Replying to ${senderLabel}`;
  if (timeEl) timeEl.textContent = notif.created_at ? formatDateTime(notif.created_at) : '';
  if (msgEl) msgEl.textContent = msgText;
  if (banner) banner.classList.remove('hidden');
  if (titleEl) {
    titleEl.innerHTML = `${getNotifIconSvg('reply', 16) || '↩'} <span>Reply to Notification</span>`;
  }

  if (resolvedRecipients && Array.isArray(resolvedRecipients.ids) && resolvedRecipients.ids.length > 0) {
    activeReplyRecipients = resolvedRecipients;
    if (recipientsGroup) recipientsGroup.classList.add('hidden');
    if (autoPills) {
      autoPills.innerHTML = resolvedRecipients.labels
        .map(lbl => `<span class="notif-auto-recipient-pill">${escapeHtml(lbl)}</span>`)
        .join('');
    }
    if (autoRow) autoRow.classList.remove('hidden');
  } else {
    activeReplyRecipients = null;
    if (recipientsGroup) recipientsGroup.classList.remove('hidden');
    if (autoRow) autoRow.classList.add('hidden');
  }

  if (submitBtn) submitBtn.textContent = 'Send Reply';
}

function clearSendNotifReplyContext() {
  activeReplyContext = null;
  activeReplyRecipients = null;
  const banner = document.getElementById('send-notif-reply-banner');
  const titleEl = document.getElementById('send-notif-modal-title');
  const recipientsGroup = document.getElementById('send-notif-recipients-group');
  const autoRow = document.getElementById('send-notif-auto-recipient-row');
  const autoPills = document.getElementById('send-notif-auto-recipient-pills');
  const submitBtn = document.getElementById('send-notif-submit');

  if (banner) banner.classList.add('hidden');
  if (recipientsGroup) recipientsGroup.classList.remove('hidden');
  if (autoRow) autoRow.classList.add('hidden');
  if (autoPills) autoPills.innerHTML = '';
  if (titleEl) {
    titleEl.innerHTML = `${getNotifIconSvg('send', 16) || '📤'} <span>Send Notification</span>`;
  }
  if (submitBtn) submitBtn.textContent = 'Send Notification';
}

function formatNotifQuoteHtml(n) {
  if (!n || !n.reply_to_message) return '';
  const qSender = n.reply_to_sender || 'Notification';
  const qTime = n.reply_to_time ? ` • ${formatDateTime(n.reply_to_time)}` : '';
  return `
    <div class="notif-quote-block">
      <div class="notif-quote-header">
        ${getNotifIconSvg('reply', 11)}
        <span class="notif-quote-sender">${escapeHtml(qSender)}</span>
        <span class="notif-quote-time">${escapeHtml(qTime)}</span>
      </div>
      <div class="notif-quote-text">${escapeHtml(n.reply_to_message)}</div>
    </div>
  `;
}

async function openReplyNotifModal(notif) {
  if (!notif) return;
  injectSendNotifModal();

  const panel = document.getElementById('notif-panel');
  if (panel) panel.classList.add('hidden');
  const detailModal = document.getElementById('notif-detail-modal');
  if (detailModal) detailModal.classList.add('hidden');

  const modal = document.getElementById('send-notif-modal');
  const form = document.getElementById('send-notif-form');
  const userPickerEl = document.getElementById('send-notif-user-picker');
  if (!modal) return;

  if (form) form.reset();

  const allUsers = await populateRecipientUserPicker(userPickerEl);
  const resolved = resolveReplyRecipients(notif, allUsers || []);
  setSendNotifReplyContext(notif, resolved);

  // Sync checkboxes in background in case user toggles out of reply mode
  if (userPickerEl && resolved.ids.length > 0) {
    const cbs = Array.from(userPickerEl.querySelectorAll('.notif-user-cb'));
    const selectAllCb = userPickerEl.querySelector('#notif-select-all');
    if (resolved.ids.includes('all') && selectAllCb) {
      selectAllCb.checked = true;
      selectAllCb.dispatchEvent(new Event('change'));
    } else {
      resolved.ids.forEach(rid => {
        const matchCb = cbs.find(cb => String(cb.value) === String(rid));
        if (matchCb) {
          matchCb.checked = true;
          matchCb.dispatchEvent(new Event('change'));
        }
      });
    }
  }

  modal.classList.remove('hidden');
  const msgInput = document.getElementById('send-notif-message');
  if (msgInput) setTimeout(() => msgInput.focus(), 50);
}

function injectSendNotifModal() {
  if (document.getElementById('send-notif-modal')) return;

  const modalHtml = `
    <div class="modal-backdrop hidden" id="send-notif-modal" style="z-index: 1000;">
      <div class="modal" style="max-width: 500px; width: 92%;">
        <div class="modal-header">
          <h3 id="send-notif-modal-title" style="font-size:1rem; font-weight:600; display:flex; align-items:center; gap:8px; margin:0;">
            ${getNotifIconSvg('send', 16) || '📤'} <span>Send Notification</span>
          </h3>
          <button class="modal-close" id="send-notif-close">✕</button>
        </div>
        <form id="send-notif-form">
          <div class="modal-body" style="display:flex; flex-direction:column; gap:14px; padding:16px 20px;">
            <div id="send-notif-reply-banner" class="notif-reply-banner hidden">
              <div class="notif-reply-banner-content">
                <div class="notif-reply-banner-header">
                  <span class="notif-reply-banner-label" id="send-notif-reply-sender"></span>
                  <span class="notif-reply-banner-time" id="send-notif-reply-time"></span>
                </div>
                <div class="notif-reply-banner-msg" id="send-notif-reply-msg"></div>
              </div>
              <button type="button" class="notif-reply-banner-close" id="send-notif-reply-clear" title="Clear quoted message">✕</button>
            </div>
            <div id="send-notif-auto-recipient-row" class="notif-auto-recipient-row hidden">
              <span class="notif-auto-recipient-prefix">To:</span>
              <div id="send-notif-auto-recipient-pills" class="notif-auto-recipient-pills"></div>
            </div>
            <div class="form-group" id="send-notif-recipients-group">
              <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:6px;">
                <label class="form-label" style="font-weight:600; font-size:0.82rem; color:var(--text-primary); margin:0;">Recipients (Select One or Multiple)</label>
                <span id="send-notif-selected-count" style="font-size:0.75rem; color:var(--brand-primary-text, #6366f1); font-weight:600;">(0 Selected)</span>
              </div>
              <div id="send-notif-user-picker" class="notif-user-picker-box" style="max-height: 170px; overflow-y: auto; border: 1px solid var(--border-default, var(--border)); border-radius: 8px; padding: 6px 10px; background: var(--surface-card, #ffffff); display: flex; flex-direction: column; gap: 4px;">
                <div style="font-size:0.8rem; color:var(--text-second); padding:4px;">Loading users…</div>
              </div>
            </div>
            <div class="form-group">
              <label class="form-label" style="font-weight:600; font-size:0.82rem; margin-bottom:6px; display:block; color:var(--text-primary);">Notification Message</label>
              <textarea id="send-notif-message" class="form-control" rows="3" style="width:100%; padding:8px 12px; border-radius:6px; border:1px solid var(--border-default, var(--border)); font-size:0.85rem; resize:vertical;" placeholder="Enter message to send..." required></textarea>
            </div>
            <div class="form-group">
              <label class="form-label" style="font-weight:600; font-size:0.82rem; margin-bottom:6px; display:block; color:var(--text-primary);">Notification Validity</label>
              <select id="send-notif-validity" class="form-control" style="width:100%; padding:8px 12px; border-radius:6px; border:1px solid var(--border-default, var(--border)); font-size:0.85rem;" required>
                <option value="1day">1 Day (24 Hours)</option>
                <option value="3day">3 Days</option>
                <option value="5day">5 Days</option>
                <option value="1week">1 Week</option>
                <option value="1month">1 Month</option>
                <option value="1year">1 Year</option>
              </select>
            </div>
          </div>
          <div class="modal-footer" style="padding:12px 20px; border-top:1px solid var(--border-subtle, var(--border-light)); display:flex; justify-content:flex-end; gap:8px; background:var(--surface-subtle, var(--bg-surface,#f9fafb));">
            <button type="button" class="btn btn-outline btn-sm" id="send-notif-cancel">Cancel</button>
            <button type="submit" class="btn btn-primary btn-sm" id="send-notif-submit">Send Notification</button>
          </div>
        </form>
      </div>
    </div>
  `;

  document.body.insertAdjacentHTML('beforeend', modalHtml);

  const clearReplyBtn = document.getElementById('send-notif-reply-clear');
  if (clearReplyBtn) {
    clearReplyBtn.addEventListener('click', (e) => {
      e.preventDefault();
      clearSendNotifReplyContext();
    });
  }
}

let currentNotifTab = 'received';

/** Ensure Received & Sent tabs bar is present in notification panel */
function ensureNotifTabsInPanel() {
  const panel = document.getElementById('notif-panel');
  if (!panel) return;
  if (panel.querySelector('.notif-tabs-bar')) return;

  const header = panel.querySelector('.notif-panel-header');
  const tabsHtml = `
    <div class="notif-tabs-bar">
      <button type="button" class="notif-tab-btn ${currentNotifTab === 'received' ? 'active' : ''}" data-tab="received">
        <span>📥</span> Received
      </button>
      <button type="button" class="notif-tab-btn ${currentNotifTab === 'sent' ? 'active' : ''}" data-tab="sent">
        <span>📤</span> Sent
      </button>
    </div>
  `;
  if (header) {
    header.insertAdjacentHTML('afterend', tabsHtml);
  } else {
    panel.insertAdjacentHTML('afterbegin', tabsHtml);
  }

  panel.querySelectorAll('.notif-tab-btn').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const tab = btn.dataset.tab;
      if (!tab) return;
      currentNotifTab = tab;
      panel.querySelectorAll('.notif-tab-btn').forEach(b => {
        if (b.dataset.tab === tab) b.classList.add('active');
        else b.classList.remove('active');
      });
      await loadNotifications();
    });
  });
}

/** Ensure Maximize / Minimize and Cancel buttons are present in notification panel header */
function ensureResizeBtnInHeader(panel) {
  if (!panel) panel = document.getElementById('notif-panel');
  if (!panel) return;
  const header = panel.querySelector('.notif-panel-header');
  if (!header) return;

  let actionsWrap = header.querySelector('.notif-header-actions');
  const markBtn = header.querySelector('#mark-all-read, .mark-all-read-box-btn');

  if (!actionsWrap && markBtn) {
    actionsWrap = document.createElement('div');
    actionsWrap.className = 'notif-header-actions';
    markBtn.parentNode.insertBefore(actionsWrap, markBtn);
    actionsWrap.appendChild(markBtn);
  }

  let resizeBtn = header.querySelector('#notif-resize-btn');
  if (!resizeBtn && actionsWrap) {
    resizeBtn = document.createElement('button');
    resizeBtn.className = 'notif-resize-btn';
    resizeBtn.id = 'notif-resize-btn';
    resizeBtn.type = 'button';
    resizeBtn.title = 'Maximize';
    resizeBtn.innerHTML = `
      <svg class="notif-resize-icon-max" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
        <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>
      </svg>
      <svg class="notif-resize-icon-min hidden" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
        <path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7"/>
      </svg>
    `;
    actionsWrap.appendChild(resizeBtn);
  }

  let closeBtn = header.querySelector('#notif-close-btn');
  if (!closeBtn && actionsWrap) {
    closeBtn = document.createElement('button');
    closeBtn.className = 'notif-close-btn';
    closeBtn.id = 'notif-close-btn';
    closeBtn.type = 'button';
    closeBtn.title = 'Cancel / Close';
    closeBtn.innerHTML = `
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
        <line x1="18" y1="6" x2="6" y2="18"></line>
        <line x1="6" y1="6" x2="18" y2="18"></line>
      </svg>
    `;
    actionsWrap.appendChild(closeBtn);
  }

  if (resizeBtn && !resizeBtn.dataset.bound) {
    resizeBtn.dataset.bound = 'true';
    resizeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      e.preventDefault();
      const isMax = panel.classList.toggle('maximized');
      const iconMax = resizeBtn.querySelector('.notif-resize-icon-max');
      const iconMin = resizeBtn.querySelector('.notif-resize-icon-min');
      if (isMax) {
        resizeBtn.title = 'Minimize';
        if (iconMax) iconMax.classList.add('hidden');
        if (iconMin) iconMin.classList.remove('hidden');
      } else {
        resizeBtn.title = 'Maximize';
        if (iconMax) iconMax.classList.remove('hidden');
        if (iconMin) iconMin.classList.add('hidden');
      }
    });
  }

  if (closeBtn && !closeBtn.dataset.bound) {
    closeBtn.dataset.bound = 'true';
    closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      e.preventDefault();
      panel.classList.add('hidden');
      panel.classList.remove('maximized');
      if (resizeBtn) {
        resizeBtn.title = 'Maximize';
        const iconMax = resizeBtn.querySelector('.notif-resize-icon-max');
        const iconMin = resizeBtn.querySelector('.notif-resize-icon-min');
        if (iconMax) iconMax.classList.remove('hidden');
        if (iconMin) iconMin.classList.add('hidden');
      }
    });
  }
}

/** Helper to resolve current active branch & department context for notifications */
function getActiveNotifContext() {
  const me = getUser();
  const urlParams = new URLSearchParams(window.location.search);
  const branchFromUrl = urlParams.get('branch');
  const storedBranch = sessionStorage.getItem('active_branch');
  const branch = (window.currentBranch || branchFromUrl || storedBranch || (me && me.branch) || '').toLowerCase();

  let dept = '';
  const path = window.location.pathname.toLowerCase();

  if (path.includes('admin-dashboard') || path.includes('manager-dashboard')) {
    if (window.activePanelDept && window.activePanelDept !== 'overview') {
      dept = window.activePanelDept.toLowerCase();
    } else {
      const deptParam = urlParams.get('dept');
      if (deptParam && deptParam !== 'overview') {
        dept = deptParam.toLowerCase();
      } else {
        dept = '';
      }
    }
  } else if (path.includes('planning')) {
    dept = 'planning';
  } else if (path.includes('purchase')) {
    dept = 'purchase';
  } else if (path.includes('accounts')) {
    dept = 'accounts';
  } else if (path.includes('consumption')) {
    dept = 'consumption';
  } else if (path.includes('dept-dashboard')) {
    const deptParam = urlParams.get('dept');
    if (deptParam) {
      dept = deptParam.toLowerCase();
    } else if (me && me.role && !['admin', 'manager'].includes(me.role)) {
      dept = me.role.toLowerCase();
    }
  } else if (window.activePanelDept && window.activePanelDept !== 'overview') {
    dept = window.activePanelDept.toLowerCase();
  } else if (me && me.role && !['admin', 'manager'].includes(me.role)) {
    dept = me.role.toLowerCase();
  }

  return { branch, dept };
}

/** Update notification badge icon unconditionally */
async function updateNotifBadge() {
  const badgeEl = document.getElementById('notif-badge');
  if (!badgeEl) return;
  try {
    const ctx = getActiveNotifContext();
    const queryParams = ['tab=received'];
    if (ctx.branch) queryParams.push(`branch=${encodeURIComponent(ctx.branch)}`);
    if (ctx.dept) queryParams.push(`dept=${encodeURIComponent(ctx.dept)}`);

    const res = await apiFetch(`/users/notifications?${queryParams.join('&')}`);
    if (!res || !res.ok) return;
    const receivedNotifs = await res.json();
    const unread = Array.isArray(receivedNotifs) ? receivedNotifs.filter(isNotifUnread) : [];
    if (unread.length > 0) {
      badgeEl.textContent = unread.length > 9 ? '9+' : unread.length;
      badgeEl.classList.remove('hidden');
      badgeEl.style.display = 'flex';
    } else {
      badgeEl.textContent = '0';
      badgeEl.classList.add('hidden');
      badgeEl.style.display = 'none';
    }
  } catch (e) {
    console.error('Error updating badge:', e);
  }
}

/** Load and display notifications */
async function loadNotifications() {
  ensureNotifTabsInPanel();
  const pEl = document.getElementById('notif-panel');
  if (pEl) ensureResizeBtnInHeader(pEl);
  try {
    updateNotifBadge();

    const ctx = getActiveNotifContext();
    const queryParams = [`tab=${currentNotifTab}`];
    if (ctx.branch) queryParams.push(`branch=${encodeURIComponent(ctx.branch)}`);
    if (ctx.dept) queryParams.push(`dept=${encodeURIComponent(ctx.dept)}`);

    const res = await apiFetch(`/users/notifications?${queryParams.join('&')}`);
    if (!res || !res.ok) return;
    const notifs = await res.json();

    const listEl = document.getElementById('notif-list');
    if (!listEl) return;

    if (!Array.isArray(notifs) || notifs.length === 0) {
      const emptyMsg = currentNotifTab === 'sent' ? 'No sent notifications' : 'No received notifications';
      listEl.innerHTML = `<div class="empty-state" style="padding:24px 16px;"><div class="empty-state-icon" style="font-size:1.5rem;">${currentNotifTab === 'sent' ? '📤' : '🔔'}</div><p>${emptyMsg}</p></div>`;
      return;
    }

    listEl.innerHTML = notifs.map(n => {
      const isSent = currentNotifTab === 'sent';
      const icon = isSent ? '📤' : (n.type === 'custom' || n.sender_name ? '📩' : (n.type === 'review' ? '📋' : '🔔'));
      const iconClass = isSent ? 'notif-icon-custom' : (n.type === 'custom' || n.sender_name ? 'notif-icon-custom' : (n.type === 'review' ? 'notif-icon-review' : 'notif-icon-planning'));

      let partyText = '';
      if (isSent) {
        const target = n.target_user_name || (n.role === 'all' ? '🌐 ALL USERS (Broadcast)' : (n.role ? n.role.toUpperCase() : 'All Recipients'));
        partyText = `<span class="notif-item-sender" style="color:#6366f1;">To: ${target}</span>`;
      } else {
        partyText = n.sender_name ? `<span class="notif-item-sender">From: ${n.sender_name}</span>` : '';
      }

      const validityText = getNotifValidity(n);
      const validityBadge = validityText ? `<span class="notif-validity-tag">${getNotifIconSvg('clock', 11) || '⏱️'} ${validityText}</span>` : '';
      const msgText = getNotifMessage(n);
      const quoteHtml = formatNotifQuoteHtml(n);
      const unreadClass = (!isSent && isNotifUnread(n)) ? 'unread' : '';

      return `
        <div class="notif-item ${unreadClass}" data-id="${n.id}">
          <div class="notif-item-icon ${iconClass}">
            ${icon}
          </div>
          <div class="notif-item-body">
            ${quoteHtml}
            <div class="notif-item-msg">${escapeHtml(msgText)}</div>
            <div class="notif-item-time">
              <span class="notif-item-meta-left">${partyText ? partyText + ' • ' : ''}${formatDateTime(n.created_at)}</span>
              <span class="notif-item-meta-actions">
                ${validityBadge}
                <button type="button" class="notif-reply-btn" data-id="${n.id}" title="Reply to this notification">
                  ${getNotifIconSvg('reply', 12)}
                  <span>Reply</span>
                </button>
              </span>
            </div>
          </div>
        </div>
      `;
    }).join('');

    // Attach click handlers for Reply buttons & notification detail modal
    listEl.querySelectorAll('.notif-item').forEach(item => {
      const replyBtn = item.querySelector('.notif-reply-btn');
      if (replyBtn) {
        replyBtn.addEventListener('click', async (e) => {
          e.stopPropagation();
          e.preventDefault();
          const id = item.dataset.id;
          const n = notifs.find(x => x.id == id);
          if (!n) return;
          if (currentNotifTab === 'received' && isNotifUnread(n)) {
            item.classList.remove('unread');
            apiFetch(`/users/notifications/${id}/read`, { method: 'PATCH' }).then(() => updateNotifBadge()).catch(() => {});
          }
          await openReplyNotifModal(n);
        });
      }

      item.addEventListener('click', async (e) => {
        if (e.target.closest('.notif-reply-btn')) return;
        e.stopPropagation();
        const id = item.dataset.id;
        if (!id) return;

        const panel = document.getElementById('notif-panel');
        if (panel) panel.classList.add('hidden');

        if (currentNotifTab === 'received') {
          item.classList.remove('unread');
          await apiFetch(`/users/notifications/${id}/read`, { method: 'PATCH' });
        }

        const n = notifs.find(x => x.id == id);
        if (n) {
          showNotifDetailModal(n);
        }

        await loadNotifications();
      });
    });
  } catch (err) {
    console.error('Error loading notifications:', err);
  }
}

let currentDetailNotif = null;

/** Inject Notification Detail Modal into body */
function injectNotifDetailModal() {
  if (document.getElementById('notif-detail-modal')) return;

  const modalHtml = `
    <div class="modal-backdrop hidden" id="notif-detail-modal" style="z-index: 1100;">
      <div class="modal" style="max-width: 480px; width: 92%;">
        <div class="modal-header" style="background: var(--surface-subtle, #f8fafc); border-bottom: 1px solid var(--border-default, var(--border)); padding: 14px 20px;">
          <h3 id="notif-detail-title" style="font-size:0.95rem; font-weight:600; display:flex; align-items:center; gap:8px; margin:0; color:var(--text-primary);">
            <span>📩</span> Notification Details
          </h3>
          <button class="modal-close" id="notif-detail-close">✕</button>
        </div>
        <div class="modal-body" style="padding: 20px; display: flex; flex-direction: column; gap: 12px;">
          <div style="display: flex; align-items: center; justify-content: space-between; font-size: 0.82rem; color: var(--text-second);">
            <span id="notif-detail-sender" style="font-weight: 600; color: var(--brand-primary-text, var(--accent));"></span>
            <span id="notif-detail-time" style="color: var(--text-second);"></span>
          </div>
          <div id="notif-detail-validity" style="font-size: 0.78rem; font-weight:600; color: var(--brand-primary-text, #4338ca);"></div>
          <div id="notif-detail-quote" class="hidden"></div>
          <div style="margin-top: 4px; padding: 14px 16px; background: var(--surface-subtle, #f8fafc); border: 1px solid var(--border-default, var(--border)); border-radius: 8px; font-size: 0.9rem; line-height: 1.5; color: var(--text-primary); max-height: 260px; overflow-y: auto; white-space: pre-wrap; word-break: break-word;" id="notif-detail-message">
          </div>
        </div>
        <div class="modal-footer" style="padding: 12px 20px; border-top: 1px solid var(--border-subtle, var(--border-light)); display: flex; justify-content: flex-end; gap: 8px; background: var(--surface-subtle, #f9fafb);">
          <button type="button" class="btn btn-outline btn-sm" id="notif-detail-reply" style="display:inline-flex; align-items:center; gap:6px;">
            ${getNotifIconSvg('reply', 14)} <span>Reply</span>
          </button>
          <button type="button" class="btn btn-primary btn-sm" id="notif-detail-ok">Close</button>
        </div>
      </div>
    </div>
  `;

  document.body.insertAdjacentHTML('beforeend', modalHtml);

  const modal = document.getElementById('notif-detail-modal');
  const closeBtn = document.getElementById('notif-detail-close');
  const okBtn = document.getElementById('notif-detail-ok');
  const replyBtn = document.getElementById('notif-detail-reply');
  const closeModal = () => {
    if (modal) modal.classList.add('hidden');
  };

  if (closeBtn) closeBtn.addEventListener('click', closeModal);
  if (okBtn) okBtn.addEventListener('click', closeModal);
  if (replyBtn) {
    replyBtn.addEventListener('click', async () => {
      if (currentDetailNotif) {
        await openReplyNotifModal(currentDetailNotif);
      }
    });
  }
  if (modal) {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeModal();
    });
  }
}

/** Show Notification Details Modal */
function showNotifDetailModal(n) {
  injectNotifDetailModal();
  currentDetailNotif = n;
  const modal = document.getElementById('notif-detail-modal');
  const titleEl = document.getElementById('notif-detail-title');
  const senderEl = document.getElementById('notif-detail-sender');
  const timeEl = document.getElementById('notif-detail-time');
  const validityEl = document.getElementById('notif-detail-validity');
  const quoteEl = document.getElementById('notif-detail-quote');
  const messageEl = document.getElementById('notif-detail-message');

  if (!modal) return;

  const me = getUser();
  const isSent = (n.sender_id && me && String(n.sender_id) === String(me.id)) || currentNotifTab === 'sent';
  const msgText = getNotifMessage(n);
  const valText = getNotifValidity(n);

  if (titleEl) {
    titleEl.innerHTML = isSent
      ? `${getNotifIconSvg('send', 16) || '📤'} <span>Sent Notification Details</span>`
      : `${getNotifIconSvg('bell', 16) || '📩'} <span>Notification Details</span>`;
  }

  if (senderEl) {
    if (isSent) {
      const target = n.target_user_name || (n.role === 'all' ? 'ALL USERS (Broadcast)' : (n.role ? n.role.toUpperCase() : 'All Recipients'));
      senderEl.textContent = `To: ${target}`;
      senderEl.style.color = 'var(--brand-primary-text, #6366f1)';
    } else {
      senderEl.textContent = n.sender_name ? `From: ${n.sender_name}` : 'System Notification';
      senderEl.style.color = 'var(--brand-primary-text, var(--accent))';
    }
  }

  if (timeEl) timeEl.textContent = formatDateTime(n.created_at);
  if (validityEl) {
    validityEl.textContent = valText ? `Validity: ${valText}` : '';
  }
  if (quoteEl) {
    const qHtml = formatNotifQuoteHtml(n);
    if (qHtml) {
      quoteEl.innerHTML = qHtml;
      quoteEl.classList.remove('hidden');
    } else {
      quoteEl.innerHTML = '';
      quoteEl.classList.add('hidden');
    }
  }
  if (messageEl) messageEl.textContent = msgText;

  modal.classList.remove('hidden');
}

/** Populate recipient user picker checkboxes */
async function populateRecipientUserPicker(pickerEl) {
  if (!pickerEl || !(pickerEl instanceof HTMLElement)) {
    pickerEl = document.getElementById('send-notif-user-picker');
  }
  if (!pickerEl) return;

  try {
    let users = [];
    let res = await apiFetch('/users/recipients');
    if (res && res.ok) {
      const data = await res.json();
      if (Array.isArray(data)) {
        users = data;
      } else if (data && typeof data === 'object') {
        users = Object.values(data).flat().filter(u => u && u.id);
      }
    }

    // Fallback to GET /users if recipients endpoint returned empty or non-ok
    if (!users || users.length === 0) {
      const fallbackRes = await apiFetch('/users');
      if (fallbackRes && fallbackRes.ok) {
        const fallbackData = await fallbackRes.json();
        if (Array.isArray(fallbackData)) {
          users = fallbackData;
        } else if (fallbackData && typeof fallbackData === 'object') {
          users = Object.values(fallbackData).flat().filter(u => u && u.id);
        }
      }
    }

    if (!Array.isArray(users) || users.length === 0) {
      pickerEl.innerHTML = `
        <div style="padding:8px 12px; font-size:0.82rem; color:var(--text-second); text-align:center;">
          No eligible recipients found.
        </div>
      `;
      return;
    }

    const me = getUser();
    const activeBranch = (window.currentBranch ? window.currentBranch : (me && me.branch ? me.branch : '')).toLowerCase();

    const filteredUsers = users.filter(u => {
      if (!u || !u.id) return false;
      if (me && String(u.id) === String(me.id)) return false;
      if (u.role === 'admin') return true;
      if (activeBranch) {
        return (u.branch || '').toLowerCase() === activeBranch;
      }
      return true;
    });

    if (filteredUsers.length === 0) {
      users.forEach(u => {
        if (u && u.id && (!me || String(u.id) !== String(me.id))) {
          filteredUsers.push(u);
        }
      });
    }

    filteredUsers.sort((a, b) => {
      if (a.role === 'admin') return -1;
      if (b.role === 'admin') return 1;
      return (a.full_name || a.username || '').localeCompare(b.full_name || b.username || '');
    });

    let html = `
      <label class="notif-user-picker-item notif-user-picker-all" style="display:flex; align-items:center; gap:8px; padding:6px 8px; border-radius:6px; cursor:pointer; background:var(--surface-subtle, #f8fafc); font-weight:700; color:var(--brand-primary-text, #4338ca); border-bottom:1px solid var(--border-subtle, #e2e8f0); margin-bottom:4px;">
        <input type="checkbox" id="notif-select-all" value="all" style="width:16px; height:16px; cursor:pointer;" />
        <span>ALL USERS (Broadcast)</span>
      </label>
    `;

    html += filteredUsers.map(u => {
      const branchTag = u.branch ? ` (${u.branch.toUpperCase()})` : '';
      const roleTag = u.role ? ` • ${u.role.toUpperCase()}` : '';
      return `
        <label class="notif-user-picker-item" style="display:flex; align-items:center; gap:8px; padding:6px 8px; border-radius:6px; cursor:pointer; font-size:0.83rem;">
          <input type="checkbox" class="notif-user-cb" value="${u.id}" style="width:15px; height:15px; cursor:pointer;" />
          <span><strong>${escapeHtml(u.full_name || u.username)}</strong>${branchTag}<span style="color:var(--text-second); font-size:0.75rem;">${roleTag}</span></span>
        </label>
      `;
    }).join('');

    pickerEl.innerHTML = html;

    const selectAllCb = pickerEl.querySelector('#notif-select-all');
    const userCbs = pickerEl.querySelectorAll('.notif-user-cb');
    const countBadge = document.getElementById('send-notif-selected-count');

    function updateSelectedCount() {
      if (selectAllCb && selectAllCb.checked) {
        if (countBadge) countBadge.textContent = `(ALL Users Selected)`;
      } else {
        const checkedCount = pickerEl.querySelectorAll('.notif-user-cb:checked').length;
        if (countBadge) countBadge.textContent = `(${checkedCount} Selected)`;
      }
    }

    if (selectAllCb) {
      selectAllCb.addEventListener('change', () => {
        const isChecked = selectAllCb.checked;
        userCbs.forEach(cb => cb.checked = isChecked);
        updateSelectedCount();
      });
    }

    userCbs.forEach(cb => {
      cb.addEventListener('change', () => {
        if (!cb.checked && selectAllCb) selectAllCb.checked = false;
        if (selectAllCb && Array.from(userCbs).every(c => c.checked)) selectAllCb.checked = true;
        updateSelectedCount();
      });
    });

    updateSelectedCount();
    return users;
  } catch (err) {
    console.error('Error loading recipient options:', err);
    if (pickerEl) {
      pickerEl.innerHTML = `<div style="padding:8px 12px; font-size:0.82rem; color:var(--danger); text-align:center;">Failed to load users list. Please try again.</div>`;
    }
    return [];
  }
}

/** Setup notification bell toggle */
function setupNotifications() {
  const btn = document.getElementById('notif-btn');
  const panel = document.getElementById('notif-panel');
  const markAllBtn = document.getElementById('mark-all-read');

  if (!btn || !panel) return;

  // Add footer button inside notif-panel if not already present
  if (!panel.querySelector('.notif-panel-footer')) {
    const footerEl = document.createElement('div');
    footerEl.className = 'notif-panel-footer';
    footerEl.innerHTML = `
      <button class="btn btn-primary btn-sm" id="open-send-notif-btn">
        <span>📤</span> Send Notification
      </button>
    `;
    panel.appendChild(footerEl);
  }

  // Inject modal into DOM if not present
  injectSendNotifModal();

  // Load notification badge immediately on initialization
  loadNotifications();

  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    panel.classList.toggle('hidden');
    if (!panel.classList.contains('hidden')) {
      // Instantly remove red badge number on bell icon when bell is clicked
      const badgeEl = document.getElementById('notif-badge');
      if (badgeEl) {
        badgeEl.textContent = '0';
        badgeEl.classList.add('hidden');
        badgeEl.style.display = 'none';
      }
      loadNotifications();
    }
  });

  ensureResizeBtnInHeader(panel);

  document.addEventListener('click', (e) => {
    if (!panel.contains(e.target) && !btn.contains(e.target)) {
      panel.classList.add('hidden');
    }
  });

  panel.addEventListener('click', async (e) => {
    const markBtn = e.target.closest('#mark-all-read, .mark-all-read-box-btn');
    if (markBtn) {
      e.stopPropagation();
      e.preventDefault();

      // Immediately clear UI badge & unread indicators optimistically
      const badgeEl = document.getElementById('notif-badge');
      if (badgeEl) {
        badgeEl.textContent = '0';
        badgeEl.classList.add('hidden');
        badgeEl.style.display = 'none';
      }
      const listEl = document.getElementById('notif-list');
      if (listEl) {
        listEl.querySelectorAll('.notif-item').forEach(item => item.classList.remove('unread'));
      }

      const ctx = getActiveNotifContext();
      const queryParams = [];
      if (ctx.branch) queryParams.push(`branch=${encodeURIComponent(ctx.branch)}`);
      if (ctx.dept) queryParams.push(`dept=${encodeURIComponent(ctx.dept)}`);
      const qs = queryParams.length ? `?${queryParams.join('&')}` : '';

      await apiFetch(`/users/notifications/read-all${qs}`, { method: 'PATCH' });
      await loadNotifications();
      if (typeof showToast === 'function') {
        showToast('✓ All notifications marked as read', 'success');
      }
      return;
    }
    e.stopPropagation();
  });

  // Setup Send Notification button handler
  const openSendBtn = document.getElementById('open-send-notif-btn');
  const modal = document.getElementById('send-notif-modal');
  const closeBtn = document.getElementById('send-notif-close');
  const cancelBtn = document.getElementById('send-notif-cancel');
  const form = document.getElementById('send-notif-form');
  const userPickerEl = document.getElementById('send-notif-user-picker');

  if (openSendBtn && modal) {
    populateRecipientUserPicker(userPickerEl);

    openSendBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      panel.classList.add('hidden'); // hide notification dropdown
      clearSendNotifReplyContext();
      await populateRecipientUserPicker(userPickerEl);
      modal.classList.remove('hidden');
    });

    const closeModal = () => {
      modal.classList.add('hidden');
      if (form) form.reset();
      clearSendNotifReplyContext();
      const submitBtn = document.getElementById('send-notif-submit');
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Send Notification';
      }
    };
    if (closeBtn) closeBtn.addEventListener('click', closeModal);
    if (cancelBtn) cancelBtn.addEventListener('click', closeModal);
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeModal();
    });

    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const pickerEl = document.getElementById('send-notif-user-picker');
        const selectAllCb = pickerEl ? pickerEl.querySelector('#notif-select-all') : null;
        let selectedRecipients = [];

        if (activeReplyRecipients && Array.isArray(activeReplyRecipients.ids) && activeReplyRecipients.ids.length > 0) {
          selectedRecipients = activeReplyRecipients.ids;
        } else if (selectAllCb && selectAllCb.checked) {
          selectedRecipients = ['all'];
        } else if (pickerEl) {
          selectedRecipients = Array.from(pickerEl.querySelectorAll('.notif-user-cb:checked')).map(cb => cb.value);
        }

        const message = document.getElementById('send-notif-message').value.trim();
        const validity = document.getElementById('send-notif-validity').value;
        const me = getUser();
        const activeBranch = (window.currentBranch ? window.currentBranch : (me && me.branch ? me.branch : '')).toLowerCase();

        if (selectedRecipients.length === 0) {
          showToast('Please select at least one recipient user', 'error');
          return;
        }

        if (!message) {
          showToast('Please enter a notification message', 'error');
          return;
        }

        const submitBtn = document.getElementById('send-notif-submit');
        submitBtn.disabled = true;
        submitBtn.textContent = 'Sending...';

        try {
          const payload = { recipients: selectedRecipients, message, validity, branch: activeBranch };
          if (activeReplyContext && activeReplyContext.message) {
            payload.reply_to = {
              id: activeReplyContext.id || null,
              sender_name: activeReplyContext.sender_name || 'Notification',
              message: activeReplyContext.message,
              created_at: activeReplyContext.created_at || null
            };
          }

          const res = await apiFetch('/users/send-notification', {
            method: 'POST',
            body: JSON.stringify(payload)
          });

          if (res && res.ok) {
            showToast('Notification sent successfully!', 'success');
            closeModal();
            loadNotifications();
          } else {
            const err = await res.json();
            showToast(err.error || 'Failed to send notification', 'error');
          }
        } catch (err) {
          showToast('Error sending notification', 'error');
        } finally {
          submitBtn.disabled = false;
          submitBtn.textContent = activeReplyContext ? 'Send Reply' : 'Send Notification';
        }
      });
    }
  }

  // Auto-load on init
  loadNotifications();
  // Refresh every 30 seconds
  setInterval(loadNotifications, 30000);

  // Setup authority feature
  setupAuthorityFeature();
}

/* ─── Admin Authority Feature ────────────────────────────────────────────── */
async function setupAuthorityFeature() {
  const me = getUser();
  if (!me) return;

  // ── ADMIN SIDE: Branch Selection Card Authority buttons ───────────────────
  if (me.role === 'admin') {
    /** Refresh authority state on branch cards */
    async function refreshAuthorityUI() {
      try {
        const res = await apiFetch('/users/authority');
        if (!res || !res.ok) return;
        const { authority } = await res.json();

        // Update branch selector cards
        document.querySelectorAll('.branch-card-authority-btn').forEach(btn => {
          const b = btn.dataset.branch;
          const isHolder = authority && (authority.branch || '').toLowerCase() === (b || '').toLowerCase();
          if (isHolder) {
            btn.innerHTML = '⚡ Authority Active (Revoke)';
            btn.classList.add('active-authority');
          } else {
            btn.innerHTML = '<span>👑</span> <span>Transfer Admin Power</span>';
            btn.classList.remove('active-authority');
          }
        });
      } catch (e) {}
    }

    // Attach Branch Card Authority buttons listeners (only for true admin, not elevated manager)
    if (!me.hasAdminPower) {
      document.querySelectorAll('.branch-card-authority-btn').forEach(btn => {
        btn.addEventListener('click', async (e) => {
          e.stopPropagation();
          const targetBranch = btn.dataset.branch;
          const res = await apiFetch('/users/authority');
          const { authority } = res ? await res.json() : {};

          if (authority && (authority.branch || '').toLowerCase() === targetBranch.toLowerCase()) {
            if (!confirm(`Revoke Admin Authority from ${authority.manager_name}? Full power will return to Admin.`)) return;
            btn.disabled = true;
            try {
              const r = await apiFetch('/users/authority/revert', { method: 'POST' });
              const d = await r.json();
              if (d.success) {
                showToast('✅ Admin authority revoked', 'success');
                await refreshAuthorityUI();
              } else {
                showToast(d.error || 'Failed to revoke authority', 'error');
              }
            } catch (err) {
              showToast('Error revoking authority', 'error');
            } finally {
              btn.disabled = false;
            }
          } else {
            if (!confirm(`Transfer FULL ADMIN POWER to ${capitalize(targetBranch)} Branch Manager while Admin is on leave?`)) return;
            btn.disabled = true;
            try {
              // Find manager_id for target branch
              let managerId = null;
              try {
                const uRes = await apiFetch('/users');
                if (uRes && uRes.ok) {
                  const uData = await uRes.json();
                  const branchUsers = uData[targetBranch.toLowerCase()] || [];
                  const mgr = branchUsers.find(u => u.role === 'manager');
                  if (mgr) managerId = mgr.id;
                }
              } catch (e) {}

              const r = await apiFetch('/users/authority/grant', {
                method: 'POST',
                body: JSON.stringify({ branch: targetBranch, manager_id: managerId })
              });
              const d = await r.json();
              if (d.success) {
                showToast(`✅ Full Admin Power transferred to ${capitalize(targetBranch)} Manager`, 'success');
                await refreshAuthorityUI();
              } else {
                showToast(d.error || 'Failed to grant authority', 'error');
              }
            } catch (err) {
              showToast('Failed to grant authority', 'error');
            } finally {
              btn.disabled = false;
            }
          }
        });
      });
    }

    // Initial refresh
    refreshAuthorityUI();
  }

  // ── REVERT POWER button: shown when a manager (now elevated to admin) holds authority ──
  // This handles the revert button on BOTH manager-dashboard and admin-dashboard pages
  const revertBtn = document.getElementById('revert-power-btn');
  if (revertBtn) {
    try {
      const res = await apiFetch('/users/authority');
      if (res && res.ok) {
        const { authority } = await res.json();
        // Show revert button if this user is the authority holder (hasAdminPower)
        if (authority && me.hasAdminPower) {
          revertBtn.classList.remove('hidden');
          revertBtn.addEventListener('click', async () => {
            if (!confirm('Return Admin Authority back to Admin / Owner?')) return;
            revertBtn.disabled = true;
            try {
              const r = await apiFetch('/users/authority/revert', { method: 'POST' });
              const d = await r.json();
              if (d.success) {
                showToast('✅ Admin authority returned to Admin', 'success');
                revertBtn.classList.add('hidden');
                // Clear session and redirect to manager dashboard
                await refreshUser();
                // Brief delay then redirect to manager dashboard
                setTimeout(() => {
                  window.location.href = '/manager-dashboard.html';
                }, 1200);
              } else {
                showToast(d.error || 'Failed to revert authority', 'danger');
                revertBtn.disabled = false;
              }
            } catch { revertBtn.disabled = false; }
          });
        }
      }
    } catch (e) {}
  }
}

// ═════════════════════════════════════════════════════════════════════════════
// Synchronized Top Horizontal Scrollbar (Dual Scrollbar) Manager
// ═════════════════════════════════════════════════════════════════════════════

/**
 * Attaches a synchronized top horizontal scrollbar to a table container.
 * @param {HTMLElement|string} target - The scrollable table container or selector
 */
function initTopScrollbar(target) {
  const container = typeof target === 'string' ? document.querySelector(target) : target;
  if (!container || !(container instanceof HTMLElement)) return null;

  // If already initialized on this container, trigger an update
  if (container.dataset.topScrollbarInit === 'true') {
    if (typeof container._updateTopScrollbar === 'function') {
      container._updateTopScrollbar();
    }
    return container._updateTopScrollbar;
  }

  // Find or create top scrollbar wrapper immediately preceding container
  let prevEl = container.previousElementSibling;
  let topWrap = null;
  if (prevEl && prevEl.classList.contains('top-scrollbar-wrap')) {
    topWrap = prevEl;
  } else {
    topWrap = document.createElement('div');
    topWrap.className = 'top-scrollbar-wrap';
    topWrap.innerHTML = '<div class="top-scrollbar-inner"></div>';
    container.parentNode.insertBefore(topWrap, container);
  }

  const topInner = topWrap.querySelector('.top-scrollbar-inner');
  if (!topInner) return null;

  let isSyncingTop = false;
  let isSyncingBottom = false;

  topWrap.addEventListener('scroll', () => {
    if (!isSyncingTop) {
      isSyncingBottom = true;
      container.scrollLeft = topWrap.scrollLeft;
    }
    isSyncingTop = false;
  }, { passive: true });

  container.addEventListener('scroll', () => {
    if (!isSyncingBottom) {
      isSyncingTop = true;
      topWrap.scrollLeft = container.scrollLeft;
    }
    isSyncingBottom = false;
  }, { passive: true });

  const update = () => {
    if (!container.isConnected) return;
    const table = container.querySelector('table');
    const scrollWidth = table ? Math.max(table.scrollWidth, table.offsetWidth, container.scrollWidth) : container.scrollWidth;
    const clientWidth = container.clientWidth;

    if (scrollWidth > clientWidth && clientWidth > 0) {
      topWrap.style.display = 'block';
      topInner.style.width = scrollWidth + 'px';
      topWrap.scrollLeft = container.scrollLeft;
    } else {
      topWrap.style.display = 'none';
    }
  };

  container._updateTopScrollbar = update;
  container.dataset.topScrollbarInit = 'true';

  update();
  setTimeout(update, 50);
  setTimeout(update, 200);
  setTimeout(update, 600);

  if (window.ResizeObserver) {
    const ro = new ResizeObserver(() => {
      update();
    });
    ro.observe(container);
    const table = container.querySelector('table');
    if (table) ro.observe(table);
  }

  if (window.MutationObserver) {
    const mo = new MutationObserver(() => {
      update();
    });
    mo.observe(container, { childList: true, subtree: true });
  }

  window.addEventListener('resize', update);

  return update;
}

/**
 * Scans page and initializes top scrollbars on table containers across
 * Purchase (PO, WO, IGR, BPR), Consumption, and Accounts.
 */
function initAllTopScrollbars() {
  const selectors = [
    '.table-responsive',
    '.consumption-table-responsive',
    '.acc-maint-table-wrap',
    '#uploaded-tally-table-wrapper',
    '#planning-requests-table-wrapper',
    'div[style*="overflow-x:auto"]',
    'div[style*="overflow-x: auto"]'
  ];

  const containers = document.querySelectorAll(selectors.join(', '));

  containers.forEach(c => {
    if (
      c.classList.contains('top-scrollbar-wrap') ||
      c.classList.contains('topbar') ||
      c.closest('#notif-panel') ||
      c.closest('.notif-list') ||
      c.closest('.toolbar-job-dropdown')
    ) {
      return;
    }
    if (c.querySelector('table')) {
      initTopScrollbar(c);
    }
  });
}

window.initTopScrollbar = initTopScrollbar;
window.initAllTopScrollbars = initAllTopScrollbars;

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    const curU = getUser();
    if (curU) setupUserChipNavigation(curU);
    initAllTopScrollbars();
    setTimeout(initAllTopScrollbars, 300);
    setTimeout(initAllTopScrollbars, 1000);
  });
} else {
  initAllTopScrollbars();
  setTimeout(initAllTopScrollbars, 300);
  setTimeout(initAllTopScrollbars, 1000);
}

// Periodic check to capture dynamically rendered tables or tab changes
setInterval(() => {
  initAllTopScrollbars();
}, 1500);
