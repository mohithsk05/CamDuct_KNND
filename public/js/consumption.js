/**
 * consumption.js — Consumption Department Logic (Standalone Page)
 * Uniform with accounts.js / planning.js / purchase.js pattern
 */

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];
const CURRENT_REALTIME_MONTH = MONTH_NAMES[new Date().getMonth()];
const CURRENT_REALTIME_YEAR = String(new Date().getFullYear());

let currentUser = null;
let currentBranch = 'maalur';
let activeMonthFilter = CURRENT_REALTIME_MONTH;
let activeYearFilter = CURRENT_REALTIME_YEAR;

function getConsumptionEntryMonth(e) {
  if (e.month && MONTH_NAMES.includes(e.month)) return e.month;
  const d = e.date || e.created_at;
  if (d) {
    const dt = new Date(d);
    if (!isNaN(dt.getTime())) return MONTH_NAMES[dt.getMonth()];
  }
  return MONTH_NAMES[new Date().getMonth()];
}

function getConsumptionEntryYear(e) {
  if (e.year) return String(e.year);
  const d = e.date || e.created_at;
  if (d) {
    const dt = new Date(d);
    if (!isNaN(dt.getTime())) return String(dt.getFullYear());
  }
  return String(new Date().getFullYear());
}

const PRODUCT_LIST = [
  'Box Duct with TDF',
  'Box Duct with Angle Flange',
  'Box Duct with S&C',
  'Spigot Damper Ø150',
  'Spigot Damper Ø200',
  'Spigot Damper Ø250',
  'Spigot Damper Ø300',
  'Spigot Damper Ø350',
  'Spigot Damper Ø400',
  'Spigot Damper Ø450',
  'Spigot Damper Ø500',
  'Box Duct with TDF with Paint',
  'Spiral Oval Duct',
  'Spiral Round Duct',
  'H Bracket',
  'Gasket',
  'Cleats',
  'Corners',
  'Alu. Duct',
  'SS Duct',
  'VCD',
  'Spigot Damper',
  'Mixing Box',
  'Spigot Damper with Paint',
  'Mixing Box with Paint',
  'Box Duct with TDF with Powdercoat',
  'Spiral Oval Duct with Paint',
  'Spiral Round Duct with Paint',
  'SS Duct with Powdercoat',
  'Spigot Damper with Powdercoat',
  'Mixing Box with Powdercoat',
  'Box Duct with Plain end',
  'Spiral Oval Duct with Powdercoat',
  'Spiral Round Duct with Powdercoat',
  'Sealant',
  'C Cleat',
  'S Cleat',
  'C Clamp',
  'VAV',
  'Spiral Coupling',
  'Collar',
  'Plain Round Duct',
  'Plain Round Duct with Paint',
  'Plain Sheet',
  'Insulation',
  'Threaded Rod',
  'Round Flange',
  'CTS',
  'Flange Insulation',
  'Round Coupling',
  'Oval VCD',
  'PIR Duct',
  'PIR Sheet',
  'Bright Rod Square',
  'Bright Rod Round'
];

function getCustomProducts() {
  try {
    const raw = localStorage.getItem('custom_consumption_products');
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    return [];
  }
}

function saveCustomProduct(name) {
  const custom = getCustomProducts();
  if (!custom.includes(name)) {
    custom.push(name);
    localStorage.setItem('custom_consumption_products', JSON.stringify(custom));
  }
}

function getAllProducts() {
  const base = [...PRODUCT_LIST];
  const custom = getCustomProducts();
  custom.forEach(item => {
    if (!base.includes(item)) {
      base.push(item);
    }
  });
  return base;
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

  try {
    const url = new URL(window.location.href);
    if (currentBranch) url.searchParams.set('branch', currentBranch);
    window.history.replaceState({}, '', url.toString());
  } catch (e) {}

  setupUI();
  loadConsumptionEntries();

  // Handle browser Back & Forward navigation
  window.addEventListener('popstate', () => {
    const branchParam = new URLSearchParams(window.location.search).get('branch');
    if (branchParam && branchParam.toLowerCase() !== currentBranch) {
      currentBranch = branchParam.toLowerCase();
      sessionStorage.setItem('active_branch', currentBranch);
      localStorage.setItem('active_branch', currentBranch);
      const branchPillText = document.getElementById('branch-pill-text');
      if (branchPillText) branchPillText.textContent = `${currentBranch.toUpperCase()} BRANCH`;
      loadConsumptionEntries();
    }
  });
});

function setupUI() {
  // User chip & branch pill
  const userAvatar = document.getElementById('user-avatar');
  const userName = document.getElementById('user-name');
  const branchPillText = document.getElementById('branch-pill-text');

  if (userAvatar) userAvatar.textContent = (currentUser.full_name || currentUser.username || 'C')[0].toUpperCase();
  if (userName) userName.textContent = currentUser.full_name || currentUser.username || 'Consumption';
  if (branchPillText) branchPillText.textContent = `${currentBranch.toUpperCase()} BRANCH`;

  // Show "New Consumption Entry" button only for consumption role users
  const newEntryBtn = document.getElementById('btn-new-consumption');
  if (newEntryBtn && currentUser.role === 'consumption') {
    newEntryBtn.style.display = '';
  }

  // View Scrap Hub button navigation
  const viewScrapBtn = document.getElementById('btn-view-scrap-hub');
  if (viewScrapBtn) {
    viewScrapBtn.addEventListener('click', () => {
      const br = (currentBranch || (currentUser && currentUser.branch) || 'maalur').toLowerCase();
      const role = currentUser ? currentUser.role : 'consumption';
      if (role === 'admin' || (currentUser && currentUser.hasAdminPower)) {
        window.location.href = `/admin-dashboard.html?branch=${br}&dept=scrap`;
      } else if (role === 'manager') {
        window.location.href = `/manager-dashboard.html?branch=${br}&dept=scrap`;
      } else {
        window.location.href = `/dept-dashboard.html?branch=${br}&dept=scrap`;
      }
    });
  }

  // Back button
  const backBtn = document.getElementById('back-btn');
  if (backBtn) {
    backBtn.addEventListener('click', () => {
      const openModal = document.querySelector('.modal-backdrop:not(.hidden)');
      if (openModal) {
        openModal.classList.add('hidden');
        return;
      }
      const brParam = currentBranch ? `?branch=${encodeURIComponent(currentBranch)}` : '';
      if (currentUser && (currentUser.role === 'admin' || currentUser.hasAdminPower)) {
        window.location.href = `/admin-dashboard.html${brParam}`;
      } else if (currentUser && currentUser.role === 'manager') {
        window.location.href = `/manager-dashboard.html${brParam}`;
      } else {
        window.location.href = `/dept-dashboard.html${brParam}`;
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
        await loadConsumptionEntries();
        showToast('Consumption data refreshed', 'success');
      } catch (err) {
        console.error('Consumption refresh error:', err);
        showToast('Consumption data refreshed', 'success');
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
    monthFilterSelect.value = CURRENT_REALTIME_MONTH;
    monthFilterSelect.addEventListener('change', (e) => {
      activeMonthFilter = e.target.value;
      renderConsumptionTable();
    });
  }

  // Year filter select
  const yearFilterSelect = document.getElementById('year-filter-select');
  if (yearFilterSelect) {
    yearFilterSelect.value = CURRENT_REALTIME_YEAR;
    yearFilterSelect.addEventListener('change', (e) => {
      activeYearFilter = e.target.value;
      renderConsumptionTable();
    });
  }

  // Searchable Job No combobox setup (real-time workspace filter + Excel download filter)
  setupToolbarJobCombobox();

  // Date range filters (real-time workspace table filter)
  const consFromDate = document.getElementById('cons-export-from-date');
  if (consFromDate) {
    consFromDate.addEventListener('change', () => {
      renderConsumptionTable();
    });
  }

  const consToDate = document.getElementById('cons-export-to-date');
  if (consToDate) {
    consToDate.addEventListener('change', () => {
      renderConsumptionTable();
    });
  }

  // Excel Download button
  const consExportBtn = document.getElementById('cons-export-excel-btn');
  if (consExportBtn) {
    consExportBtn.addEventListener('click', exportConsumptionToExcel);
  }

  // New Consumption Entry button
  const btnNew = document.getElementById('btn-new-consumption');
  if (btnNew) {
    btnNew.addEventListener('click', async () => {
      const oBtnText = btnNew.innerHTML;
      btnNew.textContent = 'Loading...';
      btnNew.disabled = true;

      try {
        // Fetch materials and planning projects concurrently
        const [res, pRes] = await Promise.all([
          apiFetch(`/purchase/materials?branch=${currentBranch}`),
          apiFetch(`/planning/projects?branch=${currentBranch}`).catch(() => null)
        ]);
        if (!res || !res.ok) throw new Error('Failed to load raw materials');
        const data = await res.json();
        const materials = data.raw_materials || [];
        materials.sort((a, b) => parseInt(a.id) - parseInt(b.id));

        let planningProjects = [];
        if (pRes && pRes.ok) {
          planningProjects = await pRes.json().catch(() => []);
        }

        openConsumptionModal(materials, currentBranch, planningProjects);
      } catch (err) {
        showToast(err.message, 'error');
      } finally {
        btnNew.innerHTML = oBtnText;
        btnNew.disabled = false;
      }
    });
  }
}


// ─── Helpers for string normalization & billing parsing ───────────────────
const LOCK_DURATION_MS = 48 * 60 * 60 * 1000; // 48 hours

function getConsumptionLockInfo(entry) {
  if (!entry) return { isLocked: false, remainingHours: 48, status: 'editable' };
  const refTime = entry.is_unlocked && entry.unlocked_at
    ? new Date(entry.unlocked_at).getTime()
    : new Date(entry.created_at || entry.date).getTime();

  if (isNaN(refTime)) return { isLocked: false, remainingHours: 48, status: 'editable' };

  const elapsed = Date.now() - refTime;
  const isLocked = elapsed >= LOCK_DURATION_MS;
  const remainingMs = Math.max(0, LOCK_DURATION_MS - elapsed);
  const remainingHours = Math.ceil(remainingMs / (1000 * 60 * 60));

  return {
    isLocked,
    remainingHours,
    status: isLocked ? 'locked' : 'editable',
    refTime
  };
}

// ─── Production Sheet Calculation Helpers (Matching Excel Formulas) ─────────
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
  if (!matName) return 1;
  const m = matName.toLowerCase().trim();

  // If a custom conversion rate exists in master raw materials for this exact item
  if (typeof cachedRawMaterials !== 'undefined' && Array.isArray(cachedRawMaterials)) {
    const masterMat = cachedRawMaterials.find(x => (x.name || '').toLowerCase().trim() === m);
    if (masterMat && masterMat.conversion_rate && parseFloat(masterMat.conversion_rate) > 0 && parseFloat(masterMat.conversion_rate) !== 1) {
      return parseFloat(masterMat.conversion_rate);
    }
  }

  // 1. Insulation & Non-metal consumables (Multiplier = 1)
  if (m.includes('thermal') || m.includes('acou') || m.includes('insu') || 
      m.includes('superlon') || m.includes('kflex') || m.includes('supreme') || 
      m.includes('armaflex') || m.includes('aerocell') || m.includes('foil') ||
      m.includes('gasket') || m.includes('cleats') || m.includes('sealant') ||
      m.includes('bracket') || m.includes('corner') || m.includes('bubble') ||
      m.includes('tape') || m.includes('jtr') || m.includes('clamp') ||
      m.includes('bucket') || m.includes('stretch') || m.includes('ms') || m.includes('rod')) {
    return 1;
  }

  // 2. Aluminium
  if (m.includes('alu') || m.includes('aluminium')) {
    if (m.includes('0.8')) return 2.2;
    if (m.includes('1.2')) return 3.3;
    if (m.includes('1') || m.includes('1.0')) return 2.75;
    return 2.75;
  }

  // 3. GI & SS Gauges / Thicknesses (Kg per Sqmt)
  if (/\b26\s*g\b/i.test(m) || m.includes('26g') || m.includes('26 gauge') || m.includes('0.55') || m.includes('0.50')) return 3.925;
  if (/\b24\s*g\b/i.test(m) || m.includes('24g') || m.includes('24 gauge') || m.includes('0.63')) return 4.71;
  if (/\b22\s*g\b/i.test(m) || m.includes('22g') || m.includes('22 gauge') || m.includes('0.80') || m.includes('0.8 mm') || m.includes('0.8mm')) return 6.28;
  if (/\b20\s*g\b/i.test(m) || m.includes('20g') || m.includes('20 gauge') || m.includes('1.00') || m.includes('1.0 mm') || m.includes('1.0mm')) return 7.85;
  if (/\b18\s*g\b/i.test(m) || m.includes('18g') || m.includes('18 gauge') || m.includes('1.20') || m.includes('1.2 mm') || m.includes('1.2mm')) return 9.42;
  if (/\b16\s*g\b/i.test(m) || m.includes('16g') || m.includes('16 gauge') || m.includes('1.60') || m.includes('1.6 mm') || m.includes('1.6mm')) return 11.775;

  // Fallback for simple gauge numbers
  if (m.includes('26')) return 3.925;
  if (m.includes('24')) return 4.71;
  if (m.includes('22')) return 6.28;
  if (m.includes('20')) return 7.85;
  if (m.includes('18')) return 9.42;
  if (m.includes('16')) return 11.775;

  return 1;
}

function getScrapKgFactor(matName) {
  if (!matName) return null;
  const m = matName.toLowerCase().trim();

  // Insulation and consumables have NO Scrap Kg in production data
  if (m.includes('thermal') || m.includes('acou') || m.includes('insu') || 
      m.includes('superlon') || m.includes('kflex') || m.includes('supreme') || 
      m.includes('armaflex') || m.includes('aerocell') || m.includes('foil') ||
      m.includes('gasket') || m.includes('cleats') || m.includes('sealant') ||
      m.includes('bracket') || m.includes('corner') || m.includes('bubble') ||
      m.includes('tape') || m.includes('jtr') || m.includes('clamp') ||
      m.includes('bucket') || m.includes('stretch') || m.includes('ms') || m.includes('rod')) {
    return null;
  }

  // Aluminium
  if (m.includes('alu') || m.includes('aluminium')) {
    if (m.includes('0.8')) return 2.2;
    if (m.includes('1.2')) return 3.3;
    if (m.includes('1') || m.includes('1.0')) return 2.75;
    return 2.75;
  }

  // GI & SS Gauges
  if (/\b26\s*g\b/i.test(m) || m.includes('26g') || m.includes('26 gauge') || m.includes('0.55') || m.includes('0.50')) return 3.925;
  if (/\b24\s*g\b/i.test(m) || m.includes('24g') || m.includes('24 gauge') || m.includes('0.63')) return 4.71;
  if (/\b22\s*g\b/i.test(m) || m.includes('22g') || m.includes('22 gauge') || m.includes('0.80') || m.includes('0.8 mm') || m.includes('0.8mm')) return 6.28;
  if (/\b20\s*g\b/i.test(m) || m.includes('20g') || m.includes('20 gauge') || m.includes('1.00') || m.includes('1.0 mm') || m.includes('1.0mm')) return 7.85;
  if (/\b18\s*g\b/i.test(m) || m.includes('18g') || m.includes('18 gauge') || m.includes('1.20') || m.includes('1.2 mm') || m.includes('1.2mm')) return 9.42;
  if (/\b16\s*g\b/i.test(m) || m.includes('16g') || m.includes('16 gauge') || m.includes('1.60') || m.includes('1.6 mm') || m.includes('1.6mm')) return 11.775;

  if (m.includes('26')) return 3.925;
  if (m.includes('24')) return 4.71;
  if (m.includes('22')) return 6.28;
  if (m.includes('20')) return 7.85;
  if (m.includes('18')) return 9.42;
  if (m.includes('16')) return 11.775;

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

  // 1. Feed Qty (Sqmt for coils/sheet metal = (sline + vulcan) * 1.22, else planning)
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

  // 3. Fold Sqmt (Column U in Production Sheet: (Feed Qty - Bill Qty) - Scrap Sqmt  = Area+Fold - Bill Qty)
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
  const consumption = (feedQty > 0) ? (feedQty * consFactor) : (feedQty === 0 ? 0 : null);

  // 5. Fold Kg (Column W in Production Sheet: Fold Sqmt * Conversion Factor)
  let foldKg = null;
  if (isSqmt && foldSqmt !== null) {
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

// ─── Load and Render Consumption Entries ──────────────────────────────────
let cachedRawMaterials = [];
let cachedPlanningProjects = [];
let allConsumptionEntries = [];
let isConsumptionActionsOpen = false;

function toggleConsumptionActionsCol(e) {
  if (e) e.stopPropagation();
  isConsumptionActionsOpen = !isConsumptionActionsOpen;
  const table = document.querySelector('.consumption-table');
  if (table) {
    if (isConsumptionActionsOpen) {
      table.classList.remove('actions-col-closed');
    } else {
      table.classList.add('actions-col-closed');
    }
    if (typeof window.initAllTopScrollbars === 'function') {
      setTimeout(window.initAllTopScrollbars, 50);
    }
  }
}
window.toggleConsumptionActionsCol = toggleConsumptionActionsCol;

async function loadConsumptionEntries() {
  const listContainer = document.getElementById('consumption-list-container');
  if (!listContainer) return;

  listContainer.innerHTML = `
    <div style="padding:40px; text-align:center; color:#64748b;">
      <span class="spinner"></span> Loading consumption records...
    </div>
  `;

  try {
    const [res, matRes, planRes] = await Promise.all([
      apiFetch(`/consumption/entries?branch=${currentBranch}`),
      apiFetch(`/purchase/materials?branch=${currentBranch}`).catch(() => null),
      apiFetch(`/planning/projects?branch=${currentBranch}`).catch(() => null)
    ]);

    const data = res ? await res.json() : null;

    if (!data || !data.success) {
      throw new Error((data && data.error) || 'Failed to load consumption records');
    }

    if (matRes && matRes.ok) {
      const mData = await matRes.json();
      cachedRawMaterials = mData.raw_materials || [];
      cachedRawMaterials.sort((a, b) => parseInt(a.id) - parseInt(b.id));
    }
    if (planRes && planRes.ok) {
      cachedPlanningProjects = await planRes.json().catch(() => []);
    }

    allConsumptionEntries = data.entries || [];
    populateConsumptionJobFilter(allConsumptionEntries, cachedPlanningProjects);
    renderConsumptionTable();
  } catch (err) {
    listContainer.innerHTML = `
      <div class="consumption-error-state">
        ${err.message}
      </div>
    `;
  }
}

let consumptionCurrentPage = 1;
const CONSUMPTION_PAGE_SIZE = 50;

function renderConsumptionPagination(totalItems) {
  const totalPages = Math.ceil(totalItems / CONSUMPTION_PAGE_SIZE) || 1;
  if (consumptionCurrentPage > totalPages) consumptionCurrentPage = totalPages;
  if (consumptionCurrentPage < 1) consumptionCurrentPage = 1;

  const start = totalItems === 0 ? 0 : (consumptionCurrentPage - 1) * CONSUMPTION_PAGE_SIZE + 1;
  const end = Math.min(consumptionCurrentPage * CONSUMPTION_PAGE_SIZE, totalItems);
  const prevDisabled = (consumptionCurrentPage <= 1);
  const nextDisabled = (consumptionCurrentPage >= totalPages || totalItems === 0);

  const paginationHtml = `
    <div class="pagination-pill-widget" style="display:inline-flex; align-items:center; gap:10px; font-size:0.83rem; color:#475569; font-weight:600; background:#f8fafc; padding:3px 8px 3px 12px; border-radius:8px; border:1px solid #cbd5e1; user-select:none; white-space:nowrap; box-shadow:0 1px 2px rgba(0,0,0,0.03);">
      <span style="font-variant-numeric:tabular-nums; color:#334155; letter-spacing:0.01em;">
        ${start}–${end} of ${totalItems}
      </span>
      <div style="display:inline-flex; align-items:center; gap:4px;">
        <button type="button" class="btn-cons-page-prev" ${prevDisabled ? 'disabled' : ''} style="display:inline-flex; align-items:center; justify-content:center; width:26px; height:26px; border-radius:5px; border:1px solid ${prevDisabled ? '#e2e8f0' : '#cbd5e1'}; background:${prevDisabled ? '#f1f5f9' : '#ffffff'}; color:${prevDisabled ? '#94a3b8' : '#1e293b'}; cursor:${prevDisabled ? 'not-allowed' : 'pointer'}; font-size:0.95rem; font-weight:bold; transition:all 0.15s ease;" title="Previous 50 records">
          ‹
        </button>
        <button type="button" class="btn-cons-page-next" ${nextDisabled ? 'disabled' : ''} style="display:inline-flex; align-items:center; justify-content:center; width:26px; height:26px; border-radius:5px; border:1px solid ${nextDisabled ? '#e2e8f0' : '#cbd5e1'}; background:${nextDisabled ? '#f1f5f9' : '#ffffff'}; color:${nextDisabled ? '#94a3b8' : '#1e293b'}; cursor:${nextDisabled ? 'not-allowed' : 'pointer'}; font-size:0.95rem; font-weight:bold; transition:all 0.15s ease;" title="Next 50 records">
          ›
        </button>
      </div>
    </div>
  `;

  const topEl = document.getElementById('consumption-pagination-top');
  const bottomEl = document.getElementById('consumption-pagination-bottom');
  if (topEl) topEl.innerHTML = paginationHtml;
  if (bottomEl) bottomEl.innerHTML = paginationHtml;

  document.querySelectorAll('.btn-cons-page-prev').forEach(btn => {
    btn.onclick = (e) => {
      e.preventDefault();
      if (consumptionCurrentPage > 1) {
        consumptionCurrentPage--;
        renderConsumptionTable(false);
      }
    };
  });

  document.querySelectorAll('.btn-cons-page-next').forEach(btn => {
    btn.onclick = (e) => {
      e.preventDefault();
      if (consumptionCurrentPage < totalPages) {
        consumptionCurrentPage++;
        renderConsumptionTable(false);
      }
    };
  });
}

function renderConsumptionTable(resetPage = false) {
  if (resetPage) consumptionCurrentPage = 1;
  const listContainer = document.getElementById('consumption-list-container');
  if (!listContainer) return;

  let entries = [...allConsumptionEntries];

  // 1. Month filter
  if (activeMonthFilter !== 'all') {
    entries = entries.filter(e => {
      const m = getConsumptionEntryMonth(e);
      return m && m.toLowerCase() === activeMonthFilter.toLowerCase();
    });
  }

  // 2. Year filter
  if (activeYearFilter !== 'all') {
    entries = entries.filter(e => {
      const y = getConsumptionEntryYear(e);
      return y === activeYearFilter;
    });
  }

  // 3. Job Number filter (real-time filter from Job No dropdown)
  const jobSelect = document.getElementById('cons-export-job-select');
  const selectedJob = jobSelect ? jobSelect.value.trim() : 'all';
  if (selectedJob && selectedJob !== 'all') {
    entries = entries.filter(e => (e.job_no || '').trim().toLowerCase() === selectedJob.toLowerCase());
  }

  // 4. Date range filter (real-time filter from From / To date pickers)
  const fromInput = document.getElementById('cons-export-from-date');
  const toInput = document.getElementById('cons-export-to-date');
  const fromDate = fromInput ? fromInput.value.trim() : '';
  const toDate = toInput ? toInput.value.trim() : '';
  if (fromDate || toDate) {
    entries = entries.filter(e => {
      const d = (e.date || e.created_at || '').split('T')[0];
      if (!d) return false;
      if (fromDate && d < fromDate) return false;
      if (toDate && d > toDate) return false;
      return true;
    });
  }

  const totalItems = entries.length;

  if (totalItems === 0) {
    renderConsumptionPagination(0);
    let emptyMsg = "Click the 'New Consumption Entry' button to add one.";
    if (selectedJob !== 'all' || fromDate || toDate || activeMonthFilter !== 'all' || activeYearFilter !== 'all') {
      emptyMsg = "No consumption records match the selected month, year, job number or date criteria.";
    }
    listContainer.innerHTML = `
      <div class="consumption-empty-state">
        <div class="consumption-empty-state-icon">📋</div>
        <h4>No Consumption Records Found</h4>
        <p>${emptyMsg}</p>
      </div>
    `;
    return;
  }

  let totalFeed = 0, totalScrap = 0, totalPlanning = 0, totalActScrap = 0;
  entries.forEach(e => {
    const c = computeConsumptionValues(e);
    totalFeed += (c.feed_qty || 0);
    totalScrap += (c.scrap_sqmt || 0);
    totalPlanning += (parseFloat(e.planning_sqmt) || 0);
    if (c.act_scrap_kg !== null && c.act_scrap_kg !== undefined) {
      totalActScrap += c.act_scrap_kg;
    }
  });

  const totalPages = Math.ceil(totalItems / CONSUMPTION_PAGE_SIZE) || 1;
  if (consumptionCurrentPage > totalPages) consumptionCurrentPage = totalPages;
  if (consumptionCurrentPage < 1) consumptionCurrentPage = 1;

  const startIndex = (consumptionCurrentPage - 1) * CONSUMPTION_PAGE_SIZE;
  const endIndex = Math.min(startIndex + CONSUMPTION_PAGE_SIZE, totalItems);
  const pagedEntries = entries.slice(startIndex, endIndex);

  let tableHtml = `
    <!-- Stats Row -->
    <div class="consumption-stats-row">
      <div class="consumption-stat-card">
        <div class="consumption-stat-label">Total Entries</div>
        <div class="consumption-stat-value accent">${totalItems}</div>
      </div>
      <div class="consumption-stat-card">
        <div class="consumption-stat-label">Total Feed Qty</div>
        <div class="consumption-stat-value">${totalFeed.toFixed(2)}</div>
      </div>
      <div class="consumption-stat-card">
        <div class="consumption-stat-label">Total Scrap (Sqmt)</div>
        <div class="consumption-stat-value">${totalScrap.toFixed(2)}</div>
      </div>
      <div class="consumption-stat-card">
        <div class="consumption-stat-label">Total Planning (Sqmt)</div>
        <div class="consumption-stat-value">${totalPlanning.toFixed(2)}</div>
      </div>
      <div class="consumption-stat-card">
        <div class="consumption-stat-label">Total Act Scrap (Kg)</div>
        <div class="consumption-stat-value" style="color:#b45309;">${totalActScrap.toFixed(2)}</div>
      </div>
    </div>

    <div class="top-scrollbar-wrap"><div class="top-scrollbar-inner"></div></div>
    <div class="consumption-table-responsive">
      <table class="consumption-table ${isConsumptionActionsOpen ? '' : 'actions-col-closed'}">
        <thead>
          <tr>
            <th>SI No</th>
            <th>Month</th>
            <th>Date</th>
            <th>Cust. PO No</th>
            <th>Job No</th>
            <th>PO Date</th>
            <th>Customer Name</th>
            <th>Project Name</th>
            <th>Location</th>
            <th>Product</th>
            <th>Raw Material</th>
            <th>Units</th>
            <th>Planning</th>
            <th>S.Line</th>
            <th>Vulcan</th>
            <th>Feed Qty</th>
            <th>Bill Qty</th>
            <th>Area+Fold</th>
            <th>Fitting</th>
            <th>Ratio</th>
            <th>Scrap (Sqmt)</th>
            <th>Fold (Sqmt)</th>
            <th>Consumption (Kg)</th>
            <th>Fold (Kg)</th>
            <th>Scrap (Kg)</th>
            <th>Scrap %</th>
            <th>Fold %</th>
            <th>Used Scrap (Kg)</th>
            <th>Act Scrap (Kg)</th>
            <th>Remarks</th>
            <th>Coil No</th>
            <th class="cell-actions-sticky" style="text-align:center;">
              <div class="actions-col-collapsed" style="display:none; align-items:center; justify-content:center;">
                <button type="button" class="btn-toggle-actions-col" onclick="toggleConsumptionActionsCol(event)" title="Click to show Actions &amp; Lock column" style="background:#e2e8f0; border:1px solid #cbd5e1; border-radius:4px; padding:3px 6px; cursor:pointer; font-size:0.8rem; font-weight:700; color:#334155; display:inline-flex; align-items:center; gap:2px;">
                  <span>◀</span>
                </button>
              </div>
              <div class="actions-col-full" style="display:flex; align-items:center; justify-content:space-between; gap:6px; width:100%;">
                <span>Actions &amp; Lock</span>
                <button type="button" class="btn-toggle-actions-col" onclick="toggleConsumptionActionsCol(event)" title="Click to hide Actions &amp; Lock column" style="background:#e2e8f0; border:1px solid #cbd5e1; border-radius:4px; padding:2px 5px; cursor:pointer; font-size:0.75rem; font-weight:700; color:#334155;">
                  <span>▶</span>
                </button>
              </div>
            </th>
          </tr>
        </thead>
        <tbody>
  `;

  pagedEntries.forEach((e, idx) => {
    const slNo = startIndex + idx + 1;
    const lock = getConsumptionLockInfo(e);
    const c = computeConsumptionValues(e);
    let actionsHtml = '';

    if (!lock.isLocked) {
      // Within 48 hours — Editable by Consumption department only
      let editBtn = '';
      if (currentUser.role === 'consumption') {
        editBtn = `<button class="btn btn-outline btn-sm edit-consumption-btn" data-id="${e.id}" style="padding:2px 8px; font-size:0.75rem; font-weight:600; cursor:pointer;">✏️ Edit</button>`;
      }
      actionsHtml = `
        <div style="display:flex; align-items:center; justify-content:center; gap:6px; flex-wrap:wrap;">
          <span style="font-size:0.75rem; font-weight:600; padding:2px 6px; border-radius:4px; background:#ecfdf5; color:#047857; border:1px solid #a7f3d0;" title="Editable for next ${lock.remainingHours} hours">🔓 ${lock.remainingHours}h left</span>
          ${editBtn}
        </div>
      `;
    } else {
      // Locked (> 48 hours)
      let actionBtn = '';
      if (e.edit_requested) {
        if (currentUser.role === 'admin' || currentUser.hasAdminPower) {
          // Admin can unlock for 48h only after Consumption department sends request
          actionBtn = `<button class="btn btn-sm unlock-consumption-btn" data-id="${e.id}" style="padding:2px 8px; font-size:0.75rem; font-weight:600; background:#10b981; color:#fff; border:none; border-radius:4px; cursor:pointer;">🔓 Unlock (48h)</button>`;
        } else {
          // Manager & Consumption only see Request Sent (Manager cannot unlock)
          actionBtn = `<span style="font-size:0.72rem; font-weight:600; padding:2px 6px; border-radius:4px; background:#fef3c7; color:#b45309; border:1px solid #fde68a;">⏳ Request Sent</span>`;
        }
      } else {
        if (currentUser.role === 'consumption') {
          // Consumption role can send Request Edit to Admin
          actionBtn = `<button class="btn btn-sm request-edit-consumption-btn" data-id="${e.id}" style="padding:2px 8px; font-size:0.75rem; font-weight:600; background:#f59e0b; color:#fff; border:none; border-radius:4px; cursor:pointer;">📩 Request Edit</button>`;
        }
      }

      actionsHtml = `
        <div style="display:flex; align-items:center; justify-content:center; gap:6px; flex-wrap:wrap;">
          <span style="font-size:0.75rem; font-weight:600; padding:2px 6px; border-radius:4px; background:#fef2f2; color:#b91c1c; border:1px solid #fecaca;">🔒 Locked</span>
          ${actionBtn}
        </div>
      `;
    }

    tableHtml += `
      <tr>
        <td>${slNo}</td>
        <td>${escapeHtml(e.month || '-')}</td>
        <td>${escapeHtml(e.date || '-')}</td>
        <td>${escapeHtml(e.cust_po_no || '-')}</td>
        <td><strong>${escapeHtml(e.job_no || '-')}</strong></td>
        <td>${escapeHtml(e.po_date || '-')}</td>
        <td>${escapeHtml(e.customer_name || '-')}</td>
        <td>${escapeHtml(e.project_name || '-')}</td>
        <td><span style="font-size:0.78rem; font-weight:600; padding:3px 8px; border-radius:6px; background:#eff6ff; color:#1d4ed8; border:1px solid #bfdbfe;">📍 ${escapeHtml(e.location || '-')}</span></td>
        <td>${escapeHtml(e.product || '-')}</td>
        <td class="cell-material">${escapeHtml(e.raw_material || '-')}</td>
        <td><span class="cell-badge-unit">${escapeHtml(c.units || '-')}</span></td>
        <td>${Number(e.planning_sqmt || 0).toFixed(2)}</td>
        <td>${Number(e.sline_rmt || 0).toFixed(2)}</td>
        <td>${Number(e.vulcan_rmt || 0).toFixed(2)}</td>
        <td class="cell-feed">${c.feed_qty !== null && c.feed_qty !== undefined ? c.feed_qty.toFixed(2) : '-'}</td>
        <td><strong>${Number(e.bill_qty_sqmt || 0).toFixed(2)}</strong></td>
        <td>${Number(e.area_fold || 0).toFixed(2)}</td>
        <td>${e.fitting || '0'}</td>
        <td>${e.ratio || '0'}</td>
        <td class="cell-scrap">${c.scrap_sqmt !== null && c.scrap_sqmt !== undefined ? c.scrap_sqmt.toFixed(2) : '-'}</td>
        <td class="cell-calc-orange">${c.fold_sqmt !== null && c.fold_sqmt !== undefined ? c.fold_sqmt.toFixed(2) : '-'}</td>
        <td class="cell-calc-orange"><strong>${c.consumption !== null && c.consumption !== undefined ? c.consumption.toFixed(2) : '-'}</strong></td>
        <td class="cell-calc-orange">${c.fold_kg !== null && c.fold_kg !== undefined ? c.fold_kg.toFixed(2) : '-'}</td>
        <td class="cell-calc-orange">${c.scrap_kg !== null && c.scrap_kg !== undefined ? c.scrap_kg.toFixed(2) : '-'}</td>
        <td class="cell-calc-orange">${c.scrap_pct !== null && c.scrap_pct !== undefined ? c.scrap_pct.toFixed(2) + '%' : '-'}</td>
        <td class="cell-calc-orange">${c.fold_pct !== null && c.fold_pct !== undefined ? c.fold_pct.toFixed(2) + '%' : '-'}</td>
        <td>${c.used_scr_kg !== null && c.used_scr_kg !== undefined && c.used_scr_kg > 0 ? c.used_scr_kg.toFixed(2) : '-'}</td>
        <td class="cell-calc-orange"><strong>${c.act_scrap_kg !== null && c.act_scrap_kg !== undefined ? c.act_scrap_kg.toFixed(2) : '-'}</strong></td>
        <td>${escapeHtml(c.remarks || '-')}</td>
        <td>${escapeHtml(c.coil_number || '-')}</td>
        <td class="cell-actions-sticky">
          <div class="actions-cell-collapsed" style="display:none; text-align:center;" title="Actions column closed. Click ◀ in header to view">
            <span style="opacity:0.4; font-size:0.8rem;">🔒</span>
          </div>
          <div class="actions-cell-full">
            ${actionsHtml}
          </div>
        </td>
      </tr>
    `;
  });

  tableHtml += `</tbody></table></div>
    <!-- Bottom Pagination Bar -->
    <div style="display:flex; justify-content:space-between; align-items:center; padding:12px 16px; background:#f8fafc; border:1px solid #cbd5e1; border-top:none; border-radius:0 0 8px 8px; flex-wrap:wrap; gap:10px;">
      <div style="font-size:0.82rem; color:#64748b; font-weight:500;">Showing 50 records per page</div>
      <div id="consumption-pagination-bottom"></div>
    </div>
  `;
  listContainer.innerHTML = tableHtml;

  if (typeof window.initAllTopScrollbars === "function") { window.initAllTopScrollbars(); }
  renderConsumptionPagination(totalItems);

  // Attach Actions event listeners
  attachConsumptionActionListeners(entries);
}

function attachConsumptionActionListeners(entries) {
  // Edit button
  document.querySelectorAll('.edit-consumption-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-id');
      const entry = entries.find(x => String(x.id) === String(id));
      if (!entry) return;

      const lock = getConsumptionLockInfo(entry);
      if (currentUser.role === 'consumption' && lock.isLocked) {
        showToast('🔒 This entry is locked (48-hour edit window expired). Request unlock from Admin to edit.', 'error');
        return;
      }

      openConsumptionModal(cachedRawMaterials, currentBranch, cachedPlanningProjects, entry);
    });
  });

  // Request Edit button (Consumption)
  document.querySelectorAll('.request-edit-consumption-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (btn.disabled) return;
      const id = btn.getAttribute('data-id');
      btn.disabled = true;
      btn.textContent = 'Sending...';

      try {
        const res = await apiFetch(`/consumption/entries/${id}/request-edit?branch=${currentBranch}`, {
          method: 'POST'
        });
        if (!res || !res.ok) {
          const err = res ? await res.json().catch(() => ({})) : {};
          throw new Error(err.error || 'Failed to send edit request');
        }
        showToast('📩 Edit request sent to Admin in real time', 'success');
        loadConsumptionEntries();
      } catch (err) {
        showToast(err.message, 'error');
        btn.disabled = false;
        btn.textContent = '📩 Request Edit';
      }
    });
  });

  // Unlock button (Admin only)
  document.querySelectorAll('.unlock-consumption-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (currentUser.role !== 'admin' && !currentUser.hasAdminPower) {
        showToast('Only Admin can unlock consumption entries', 'error');
        return;
      }
      const id = btn.getAttribute('data-id');
      if (!confirm(`Unlock Consumption Entry #${id} for a 48-hour editing window?`)) return;

      btn.disabled = true;
      btn.textContent = 'Unlocking...';

      try {
        const res = await apiFetch(`/consumption/entries/${id}/unlock?branch=${currentBranch}`, {
          method: 'POST'
        });
        if (!res || !res.ok) {
          const err = res ? await res.json().catch(() => ({})) : {};
          throw new Error(err.error || 'Failed to unlock entry');
        }
        showToast('🔓 Consumption entry unlocked for 48 hours', 'success');
        loadConsumptionEntries();
      } catch (err) {
        showToast(err.message, 'error');
        btn.disabled = false;
        btn.textContent = '🔓 Unlock';
      }
    });
  });
}

function normalizeStr(s) {
  return (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function parseProjectBillingItems(p) {
  if (!p) return [];
  if (p.billing_items) {
    try {
      const parsed = typeof p.billing_items === 'string' ? JSON.parse(p.billing_items) : p.billing_items;
      if (Array.isArray(parsed)) return parsed;
    } catch (e) { }
  }
  if (p.billing_qty !== null && p.billing_qty !== undefined && p.billing_qty !== '') {
    return [{ product: 'Billing Item', qty: Number(p.billing_qty), unit: p.billing_unit || '', material: '' }];
  }
  return [];
}

function findMatchingRawMaterialOption(selectEl, matString) {
  if (!selectEl || !matString) return '';
  const normTarget = normalizeStr(matString);
  for (let i = 0; i < selectEl.options.length; i++) {
    const val = selectEl.options[i].value;
    if (val && normalizeStr(val) === normTarget) return val;
  }
  for (let i = 0; i < selectEl.options.length; i++) {
    const val = selectEl.options[i].value;
    if (val) {
      const normVal = normalizeStr(val);
      if (normVal.includes(normTarget) || normTarget.includes(normVal)) return val;
    }
  }
  return '';
}

// ─── Consumption Modal Logic (Create & Edit) ──────────────────────────────
function openConsumptionModal(materials, branch, planningProjects = [], editEntry = null) {
  let modal = document.getElementById('modal-consumption-entry');
  if (modal) {
    modal.remove();
  }

  modal = document.createElement('div');
  modal.id = 'modal-consumption-entry';
  modal.className = 'modal-backdrop';
  modal.style.display = 'none';

  const isEditing = !!editEntry;
  const modalTitle = isEditing ? `✏️ Edit Consumption Entry (#${editEntry.id})` : 'New Consumption Entry';
  const submitBtnText = isEditing ? 'Save Changes' : 'Save Entry';

  // Prepare sorted unique Job list from planningProjects
  const uniqueJobsMap = new Map();
  if (Array.isArray(planningProjects)) {
    planningProjects.forEach(p => {
      if (p.job_no && p.job_no.trim()) {
        const jn = p.job_no.trim();
        const key = jn.toLowerCase();
        if (!uniqueJobsMap.has(key)) {
          uniqueJobsMap.set(key, {
            job_no: jn,
            project_name: (p.project_name || '').trim(),
            customer_name: (p.customer_name || '').trim()
          });
        }
      }
    });
  }

  // Sort jobs in clean, natural alphanumeric order (e.g. CD-KNND-26-001, CD-KNND-26-002, ...)
  const sortedJobsList = Array.from(uniqueJobsMap.values()).sort((a, b) => {
    return a.job_no.localeCompare(b.job_no, undefined, { numeric: true, sensitivity: 'base' });
  });

  // Build options for Raw Material dropdown
  let rawMaterialOptionsHtml = '<option value="">Select Raw Material...</option>';
  materials.forEach(m => {
    rawMaterialOptionsHtml += `<option value="${escapeHtml(m.name)}" style="background-color:#ffffff; color:#1e293b;">${escapeHtml(m.name)}</option>`;
  });

  const allProducts = getAllProducts();

  modal.innerHTML = `
    <div class="modal" style="max-width:920px; color-scheme:light !important; background:#ffffff !important;">
      <div class="modal-header">
        <div style="display:flex; align-items:center; gap:8px;">
          <span style="font-size:1.3rem;">${isEditing ? '✏️' : '📋'}</span>
          <h3 style="margin:0;" id="consumption-modal-title">${escapeHtml(modalTitle)}</h3>
        </div>
        <button type="button" class="modal-close" onclick="document.getElementById('modal-consumption-entry').style.display='none'">✕</button>
      </div>
      <div class="modal-body" style="max-height:78vh; overflow-y:auto; padding: 18px 24px; color-scheme:light !important;">
        <p style="font-size:0.83rem; color:var(--text-muted); margin-bottom:16px;">
          ${isEditing ? 'Modify consumption entry details below.' : 'Enter complete consumption details below. Selecting a floor filters products &amp; auto-fills planning billing quantities.'}
        </p>

        <form id="form-consumption-entry">

          <!-- Section 1: Basic Info -->
          <div style="background:#f8fafc; border:1px solid #e2e8f0; padding:12px 16px; border-radius:8px; margin-bottom:16px;">
            <div style="font-size:0.8rem; font-weight:700; color:var(--accent); text-transform:uppercase; margin-bottom:10px;">📌 1. Basic Entry Information</div>
            <div style="display:grid; grid-template-columns:1fr 1fr 1fr 1fr 1.3fr; gap:12px;">
              <div class="form-group"><label class="form-label">Date *</label><input type="date" id="cons-date" required class="form-input" style="color-scheme:light !important; background-color:#fff !important; color:#1e293b !important;" /></div>
              <div class="form-group"><label class="form-label">Month</label><input type="text" id="cons-month" readonly class="form-input" style="background-color:#f1f5f9; cursor:not-allowed;" /></div>
              <div class="form-group"><label class="form-label">PO Date</label><input type="date" id="cons-po-date" class="form-input" style="color-scheme:light !important; background-color:#fff !important; color:#1e293b !important;" /></div>
              <div class="form-group"><label class="form-label">Cust. PO No</label><input type="text" id="cons-cust-po" class="form-input" style="color-scheme:light !important; background-color:#fff !important; color:#1e293b !important;" /></div>
              <div class="form-group" style="position:relative;">
                <label class="form-label">Job No *</label>
                <input type="hidden" id="cons-job-no" required value="" />
                <div class="searchable-select-container" id="job-searchable-container">
                  <button type="button" class="form-select form-input searchable-select-btn" id="job-select-btn" style="text-align:left; display:flex; justify-content:space-between; align-items:center; background:#ffffff !important; color:#1e293b !important; cursor:pointer; width:100%; font-weight:600;">
                    <span id="job-select-label" style="color:#64748b; font-weight:normal; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">Select Job No...</span>
                    <span style="font-size:0.75rem; color:#64748b; margin-left:6px;">▼</span>
                  </button>
                  <div class="searchable-dropdown-panel" id="job-dropdown-panel" style="display:none;">
                    <div class="searchable-search-wrapper">
                      <span style="font-size:0.85rem; color:#64748b;">🔍</span>
                      <input type="text" class="searchable-search-input" id="job-search-input" placeholder="Type Job No, Project or Customer..." autocomplete="off" />
                      <button type="button" id="job-search-clear-btn" style="background:none; border:none; color:#94a3b8; cursor:pointer; font-size:0.85rem; padding:0 4px; display:none;">✕</button>
                    </div>
                    <div class="searchable-options-list" id="job-options-list" role="listbox">
                      <!-- Populated via JS -->
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- Section 2: Project Info & Cascading Location Mapping -->
          <div style="background:#f8fafc; border:1px solid #e2e8f0; padding:12px 16px; border-radius:8px; margin-bottom:16px;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
              <div style="font-size:0.8rem; font-weight:700; color:var(--accent); text-transform:uppercase;">🏢 2. Project &amp; Location Information</div>
              <span id="mapping-indicator" style="font-size:0.75rem; font-weight:600; color:#64748b; background:#e2e8f0; padding:2px 8px; border-radius:12px;">Select Job No to view Floors</span>
            </div>
            <div style="display:grid; grid-template-columns:1fr 1fr 1.2fr; gap:12px; margin-bottom:12px;">
              <div class="form-group"><label class="form-label">Customer Name</label><input type="text" id="cons-customer" class="form-input" style="color-scheme:light !important; background-color:#fff !important; color:#1e293b !important;" /></div>
              <div class="form-group"><label class="form-label">Project Name</label><input type="text" id="cons-project" class="form-input" style="color-scheme:light !important; background-color:#fff !important; color:#1e293b !important;" /></div>
              <div class="form-group">
                <label class="form-label">Floor / Location *</label>
                <select id="cons-location" required class="form-select form-input" style="color-scheme:light !important; background-color:#ffffff !important; color:#1e293b !important; font-weight:600;">
                  <option value="">Select Floor / Location...</option>
                </select>
              </div>
            </div>
            <div style="display:grid; grid-template-columns:1.3fr 1.3fr 0.8fr; gap:12px;">
              <div class="form-group">
                <label class="form-label" style="display:flex; justify-content:space-between;">
                  <span>Product *</span>
                  <span id="product-filter-tag" style="font-size:0.68rem; color:#4338ca; font-weight:600;"></span>
                </label>
                <select id="cons-product" required class="form-select form-input" style="color-scheme:light !important; background-color:#ffffff !important; color:#1e293b !important; font-weight:600;">
                  <option value="">Select Floor first...</option>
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

          <!-- Section 3: Consumption Details & Inputs (Green Columns) -->
          <div style="background:#f8fafc; border:1px solid #e2e8f0; padding:12px 16px; border-radius:8px; margin-bottom:16px;">
            <div style="font-size:0.8rem; font-weight:700; color:var(--accent); text-transform:uppercase; margin-bottom:10px;">📍 3. Consumption Details &amp; Scrap Inputs (From Production)</div>
            <div style="display:grid; grid-template-columns:1fr 1fr 1fr 1fr; gap:12px; margin-bottom:12px;">
              <div class="form-group"><label class="form-label">Planning (Sqmt) *</label><input type="number" step="0.001" id="cons-planning" required class="form-input" style="color-scheme:light !important; background-color:#fff !important; color:#1e293b !important;" /></div>
              <div class="form-group"><label class="form-label">S.LINE (Rmt)</label><input type="number" step="0.001" id="cons-sline" class="form-input" style="color-scheme:light !important; background-color:#fff !important; color:#1e293b !important;" /></div>
              <div class="form-group"><label class="form-label">VULCAN (Rmt)</label><input type="number" step="0.001" id="cons-vulcan" class="form-input" style="color-scheme:light !important; background-color:#fff !important; color:#1e293b !important;" /></div>
              <div class="form-group">
                <label class="form-label">BILL Qty Sqmt</label>
                <input type="number" step="0.001" id="cons-billqty" class="form-input" style="color-scheme:light !important; background-color:#fff !important; color:#1e293b !important; font-weight:700;" />
              </div>
            </div>
            <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:12px; margin-bottom:12px;">
              <div class="form-group"><label class="form-label">Area+Fold</label><input type="number" step="0.001" id="cons-area-fold" class="form-input" style="color-scheme:light !important; background-color:#fff !important; color:#1e293b !important;" /></div>
              <div class="form-group"><label class="form-label">Fitting (Straight)</label><input type="number" step="0.001" id="cons-fitting" class="form-input" style="color-scheme:light !important; background-color:#fff !important; color:#1e293b !important;" /></div>
              <div class="form-group"><label class="form-label">Ratio (Fitting)</label><input type="number" step="0.001" id="cons-ratio" class="form-input" style="color-scheme:light !important; background-color:#fff !important; color:#1e293b !important;" /></div>
            </div>
            <div style="display:grid; grid-template-columns:1fr 1fr 1.5fr; gap:12px;">
              <div class="form-group"><label class="form-label">USED SCR Kg</label><input type="number" step="0.001" id="cons-used-scr-kg" placeholder="0.00" class="form-input" style="color-scheme:light !important; background-color:#fff !important; color:#1e293b !important;" /></div>
              <div class="form-group"><label class="form-label">Coil Number</label><input type="text" id="cons-coil-number" placeholder="Coil No." class="form-input" style="color-scheme:light !important; background-color:#fff !important; color:#1e293b !important;" /></div>
              <div class="form-group"><label class="form-label">Remarks</label><input type="text" id="cons-remarks" placeholder="Optional notes / remarks" class="form-input" style="color-scheme:light !important; background-color:#fff !important; color:#1e293b !important;" /></div>
            </div>
          </div>

          <!-- Section 4: Auto-Calculated Outputs (Orange Columns) -->
          <div style="background:#fffbeb; border:1px solid #fde68a; padding:12px 16px; border-radius:8px; margin-bottom:16px;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
              <div style="font-size:0.8rem; font-weight:700; color:#b45309; text-transform:uppercase;">⚙️ 4. Calculated Outputs (Auto-Calculated by Formula)</div>
              <span style="font-size:0.72rem; font-weight:700; background:#fef3c7; color:#b45309; padding:2px 8px; border-radius:10px; border:1px solid #fde68a;">ORANGE FORMULAS</span>
            </div>
            <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:12px; margin-bottom:12px;">
              <div class="form-group"><label class="form-label" style="color:#92400e;">Feed Qty <span class="field-badge-orange">AUTO</span></label><input type="number" step="0.001" id="cons-feedqty" readonly class="form-input form-input-calc-orange" /></div>
              <div class="form-group"><label class="form-label" style="color:#92400e;">Scrap Sqmt <span class="field-badge-orange">AUTO</span></label><input type="number" step="0.001" id="cons-scrap" readonly class="form-input form-input-calc-orange" /></div>
              <div class="form-group"><label class="form-label" style="color:#92400e;">Fold Sqmt <span class="field-badge-orange">AUTO</span></label><input type="number" step="0.001" id="cons-fold-sqmt" readonly class="form-input form-input-calc-orange" /></div>
            </div>
            <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:12px; margin-bottom:12px;">
              <div class="form-group"><label class="form-label" style="color:#92400e;">Consumption (Kg) <span class="field-badge-orange">AUTO</span></label><input type="number" step="0.001" id="cons-consumption" readonly class="form-input form-input-calc-orange" /></div>
              <div class="form-group"><label class="form-label" style="color:#92400e;">Fold Kg <span class="field-badge-orange">AUTO</span></label><input type="number" step="0.001" id="cons-fold-kg" readonly class="form-input form-input-calc-orange" /></div>
              <div class="form-group"><label class="form-label" style="color:#92400e;">Scrap Kg <span class="field-badge-orange">AUTO</span></label><input type="number" step="0.001" id="cons-scrap-kg" readonly class="form-input form-input-calc-orange" /></div>
            </div>
            <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:12px;">
              <div class="form-group"><label class="form-label" style="color:#92400e;">Scrap % <span class="field-badge-orange">AUTO</span></label><input type="number" step="0.01" id="cons-scrap-pct" readonly class="form-input form-input-calc-orange" /></div>
              <div class="form-group"><label class="form-label" style="color:#92400e;">Fold % <span class="field-badge-orange">AUTO</span></label><input type="number" step="0.01" id="cons-fold-pct" readonly class="form-input form-input-calc-orange" /></div>
              <div class="form-group"><label class="form-label" style="color:#92400e;">Act Scrap Kg <span class="field-badge-orange">AUTO</span></label><input type="number" step="0.001" id="cons-act-scrap-kg" readonly class="form-input form-input-calc-orange" style="font-weight:700;" /></div>
            </div>
          </div>

          <div style="display:flex; justify-content:flex-end; gap:10px; margin-top:20px;">
            <button type="button" class="btn btn-secondary" onclick="document.getElementById('modal-consumption-entry').style.display='none'">Cancel</button>
            <button type="submit" class="btn btn-primary" id="btn-cons-submit">${escapeHtml(submitBtnText)}</button>
          </div>
        </form>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  const form = document.getElementById('form-consumption-entry');

  // ─── Elements ─────────────────────────────────────────────────────────────
  const jobInput = document.getElementById('cons-job-no');
  const custInput = document.getElementById('cons-customer');
  const projInput = document.getElementById('cons-project');
  const locSelect = document.getElementById('cons-location');
  const productSelect = document.getElementById('cons-product');
  const productFilterTag = document.getElementById('product-filter-tag');
  const rawMatSelect = document.getElementById('cons-raw-material');
  const unitsInput = document.getElementById('cons-units');
  const billQtyInput = document.getElementById('cons-billqty');
  const mappingIndicator = document.getElementById('mapping-indicator');

  // Material to default Unit mapping helper
  const getUnitForMaterial = (matName) => {
    const rawMat = (matName || '').toLowerCase();
    if (rawMat.includes('gsm')) return 'Sqmt';
    if (rawMat.includes('tape')) return 'Roll';
    if (rawMat.includes('thermal') || rawMat.includes('acou') || rawMat.includes('ss') || rawMat.includes('alu') || rawMat.includes('pir')) return 'Sqmt';
    if (rawMat.includes('gasket') || rawMat.includes('jtr')) return 'Rmt';
    if (rawMat.includes('cleats') || rawMat.includes('tube') || rawMat.includes('bracket') || rawMat.includes('corner') || rawMat.includes('clamp')) return "No's";
    if (rawMat.includes('ms') || rawMat.includes('bucket') || rawMat.includes('stretch')) return "Kg's";
    if (rawMat.includes('bubble')) return 'Roll';
    return '';
  };

  // ─── Step 1: Update Product Dropdown based on Selected Floor ─────────────
  const updateProductDropdownForSelectedFloor = () => {
    const selectedProjectId = locSelect.value;
    const targetProject = (planningProjects || []).find(p => String(p.id) === String(selectedProjectId));

    const floorBillingItems = targetProject ? parseProjectBillingItems(targetProject) : [];
    const floorProducts = [];
    const seen = new Set();

    floorBillingItems.forEach(it => {
      const prodName = (it.product || '').trim();
      if (prodName && !seen.has(prodName.toLowerCase())) {
        seen.add(prodName.toLowerCase());
        floorProducts.push(prodName);
      }
    });

    if (floorProducts.length > 0) {
      if (productFilterTag) {
        productFilterTag.textContent = `(${floorProducts.length} from Planning)`;
      }
      let opts = '<option value="">Select Product from this floor...</option>';
      floorProducts.forEach(p => {
        opts += `<option value="${escapeHtml(p)}" style="background-color:#ffffff; color:#1e293b; font-weight:600;">📦 ${escapeHtml(p)}</option>`;
      });
      productSelect.innerHTML = opts;

      // If exactly 1 product exists in planning for this floor, pre-select it automatically!
      if (floorProducts.length === 1 && !isEditing) {
        productSelect.value = floorProducts[0];
      }
    } else {
      if (productFilterTag) {
        productFilterTag.textContent = `(All Products)`;
      }
      let opts = '<option value="">Select Product...</option>';
      opts += '<option value="__ADD_NEW__" style="font-weight:700; color:#4f46e5; background:#f5f3ff;">➕ [Add New Product Name...]</option>';
      getAllProducts().forEach(p => {
        opts += `<option value="${escapeHtml(p)}" style="background-color:#ffffff; color:#1e293b;">${escapeHtml(p)}</option>`;
      });
      productSelect.innerHTML = opts;
    }

    if (!isEditing) {
      resolveBillingMapping();
    }
  };

  // ─── Step 2: Resolve Billing Mapping (Product + Material -> Bill Qty) ─────
  const resolveBillingMapping = () => {
    const selectedProjectId = locSelect.value;
    const targetProject = (planningProjects || []).find(p => String(p.id) === String(selectedProjectId));

    if (!targetProject) return;

    const billingItems = parseProjectBillingItems(targetProject);
    if (!billingItems || billingItems.length === 0) return;

    const selectedProd = (productSelect.value || '').trim();
    const selectedMat = (rawMatSelect.value || '').trim();
    const normProd = normalizeStr(selectedProd);
    const normMat = normalizeStr(selectedMat);

    // 1. Try exact Product and Material match
    let matchedItem = billingItems.find(it => normalizeStr(it.product) === normProd && normalizeStr(it.material) === normMat);

    // 2. If Product is selected, find the item for this product
    if (!matchedItem && normProd) {
      matchedItem = billingItems.find(it => normalizeStr(it.product) === normProd);
    }

    // 3. If Material is selected without product
    if (!matchedItem && normMat) {
      matchedItem = billingItems.find(it => normalizeStr(it.material) === normMat);
    }

    // 4. Fallback if single billing item exists in this floor
    if (!matchedItem && billingItems.length === 1) {
      matchedItem = billingItems[0];
    }

    if (matchedItem) {
      // If the matched item has a raw material and raw material isn't selected or needs matching
      if (matchedItem.material && !isEditing) {
        const matchingMatOption = findMatchingRawMaterialOption(rawMatSelect, matchedItem.material);
        if (matchingMatOption && (!selectedMat || normMat !== normalizeStr(matchedItem.material))) {
          rawMatSelect.value = matchingMatOption;
        }
      }

      // Auto-fill Bill Qty
      if (matchedItem.qty !== null && matchedItem.qty !== undefined && matchedItem.qty !== '' && !isEditing) {
        billQtyInput.value = matchedItem.qty;
        // Flash subtle green feedback
        billQtyInput.style.transition = 'all 0.3s ease';
        billQtyInput.style.borderColor = '#10b981';
        billQtyInput.style.backgroundColor = '#ecfdf5';
        setTimeout(() => {
          billQtyInput.style.borderColor = '';
          billQtyInput.style.backgroundColor = '#ffffff';
        }, 1200);
      }

      if (matchedItem.unit && (!unitsInput.value || unitsInput.value === '') && !isEditing) {
        unitsInput.value = matchedItem.unit;
      }

      calcFields();
    }
  };

  // ─── Step 3: Handle Job No Selection & Populate All Floors ───────────────
  const handleJobLookup = (targetLocationId = null, targetLocationText = null) => {
    const val = (jobInput.value || '').trim().toLowerCase();
    if (!val || !Array.isArray(planningProjects)) {
      custInput.value = '';
      projInput.value = '';
      locSelect.innerHTML = '<option value="">Select Floor / Location...</option>';
      productSelect.innerHTML = '<option value="">Select Floor first...</option>';
      if (mappingIndicator) {
        mappingIndicator.textContent = 'Select Job No to view Floors';
        mappingIndicator.style.background = '#e2e8f0';
        mappingIndicator.style.color = '#64748b';
      }
      return;
    }

    const matched = planningProjects.filter(p => p.job_no && p.job_no.trim().toLowerCase() === val);
    if (matched.length > 0) {
      if (matched[0].customer_name) custInput.value = matched[0].customer_name;
      if (matched[0].project_name) projInput.value = matched[0].project_name;

      // Count duplicate location names
      const locNameCounts = {};
      matched.forEach(p => {
        const name = (p.location || 'Location').trim().toLowerCase();
        locNameCounts[name] = (locNameCounts[name] || 0) + 1;
      });

      let locOptionsHtml = '<option value="">Select Floor / Location...</option>';
      let defaultSelectId = '';
      const matchIndices = {};

      matched.forEach(p => {
        const locName = (p.location || 'Location').trim();
        const key = locName.toLowerCase();
        matchIndices[key] = (matchIndices[key] || 0) + 1;
        const isDuplicate = locNameCounts[key] > 1;

        const bi = parseProjectBillingItems(p);
        const biCount = bi.length;
        const biSummary = biCount > 0 ? ` (${biCount} planning product${biCount > 1 ? 's' : ''})` : '';

        let displayLabel = locName;
        if (isDuplicate) {
          displayLabel = `${locName} (Floor Entry #${matchIndices[key]}${p.zone ? ' — ' + p.zone : ''})${biSummary}`;
        } else {
          displayLabel = `${locName}${p.zone ? ' — ' + p.zone : ''}${biSummary}`;
        }

        locOptionsHtml += `<option value="${p.id}" data-location-name="${escapeHtml(locName)}" style="background-color:#ffffff; color:#1e293b;">📍 ${escapeHtml(displayLabel)}</option>`;

        if (targetLocationId && String(p.id) === String(targetLocationId)) {
          defaultSelectId = p.id;
        } else if (targetLocationText && normalizeStr(locName) === normalizeStr(targetLocationText)) {
          defaultSelectId = p.id;
        } else if (!defaultSelectId && biCount > 0) {
          defaultSelectId = p.id;
        }
      });

      locSelect.innerHTML = locOptionsHtml;

      if (matched.length > 0) {
        if (defaultSelectId) {
          locSelect.value = defaultSelectId;
        } else if (matched.length === 1) {
          locSelect.value = matched[0].id;
        }

        if (mappingIndicator) {
          mappingIndicator.textContent = `✅ ${matched.length} Floor(s) Available`;
          mappingIndicator.style.background = '#dcfce7';
          mappingIndicator.style.color = '#15803d';
        }

        updateProductDropdownForSelectedFloor();
      }
    } else {
      locSelect.innerHTML = '<option value="">Select Floor / Location...</option>';
      productSelect.innerHTML = '<option value="">Select Floor first...</option>';
      if (mappingIndicator) {
        mappingIndicator.textContent = 'Job No not found in Planning';
        mappingIndicator.style.background = '#fee2e2';
        mappingIndicator.style.color = '#b91c1c';
      }
    }
  };

  // ─── Searchable Job No Dropdown Interaction ───────────────────────────────
  const jobSelectBtn = document.getElementById('job-select-btn');
  const jobSelectLabel = document.getElementById('job-select-label');
  const jobDropdownPanel = document.getElementById('job-dropdown-panel');
  const jobSearchInput = document.getElementById('job-search-input');
  const jobSearchClearBtn = document.getElementById('job-search-clear-btn');
  const jobOptionsList = document.getElementById('job-options-list');

  const setJobSelection = (jobNo, triggerLookup = true) => {
    jobInput.value = jobNo || '';
    if (jobNo) {
      jobSelectLabel.textContent = jobNo;
      jobSelectLabel.style.color = '#1e293b';
      jobSelectLabel.style.fontWeight = '700';
    } else {
      jobSelectLabel.textContent = 'Select Job No...';
      jobSelectLabel.style.color = '#64748b';
      jobSelectLabel.style.fontWeight = 'normal';
    }
    closeJobDropdown();
    if (triggerLookup) {
      handleJobLookup();
    }
  };

  const renderJobOptions = (query = '') => {
    const q = (query || '').toLowerCase().trim();
    const filtered = sortedJobsList.filter(item => {
      if (!q) return true;
      return item.job_no.toLowerCase().includes(q) ||
             item.project_name.toLowerCase().includes(q) ||
             item.customer_name.toLowerCase().includes(q);
    });

    if (filtered.length === 0) {
      jobOptionsList.innerHTML = `
        <div style="padding:14px 12px; text-align:center; color:#94a3b8; font-size:0.82rem;">
          No Job Number found matching "<strong>${escapeHtml(query)}</strong>"
        </div>
      `;
      return;
    }

    let html = '';
    filtered.forEach(item => {
      const isSelected = (jobInput.value || '').toLowerCase() === item.job_no.toLowerCase();
      const meta = [item.project_name, item.customer_name].filter(Boolean).join(' • ');
      html += `
        <div class="job-option-item ${isSelected ? 'selected' : ''}" data-job-no="${escapeHtml(item.job_no)}">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <span style="font-weight:700; color:${isSelected ? '#4338ca' : '#1e293b'}; font-size:0.83rem;">${escapeHtml(item.job_no)}</span>
            ${isSelected ? '<span style="font-size:0.75rem; color:#4f46e5; font-weight:700;">✓</span>' : ''}
          </div>
          ${meta ? `<div style="font-size:0.72rem; color:#64748b; margin-top:1px;">${escapeHtml(meta)}</div>` : ''}
        </div>
      `;
    });

    jobOptionsList.innerHTML = html;

    jobOptionsList.querySelectorAll('.job-option-item').forEach(el => {
      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const chosenJobNo = el.getAttribute('data-job-no');
        setJobSelection(chosenJobNo, true);
      });
    });
  };

  const openJobDropdown = () => {
    jobDropdownPanel.style.display = 'block';
    jobSelectBtn.classList.add('active');
    jobSearchInput.value = '';
    if (jobSearchClearBtn) jobSearchClearBtn.style.display = 'none';
    renderJobOptions('');
    setTimeout(() => jobSearchInput.focus(), 60);
  };

  const closeJobDropdown = () => {
    jobDropdownPanel.style.display = 'none';
    jobSelectBtn.classList.remove('active');
  };

  jobSelectBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (jobDropdownPanel.style.display === 'none' || !jobDropdownPanel.style.display) {
      openJobDropdown();
    } else {
      closeJobDropdown();
    }
  });

  jobSearchInput.addEventListener('input', () => {
    const q = jobSearchInput.value;
    if (jobSearchClearBtn) {
      jobSearchClearBtn.style.display = q ? 'block' : 'none';
    }
    renderJobOptions(q);
  });

  jobSearchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeJobDropdown();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const firstItem = jobOptionsList.querySelector('.job-option-item');
      if (firstItem) {
        const chosenJobNo = firstItem.getAttribute('data-job-no');
        setJobSelection(chosenJobNo, true);
      }
    }
  });

  if (jobSearchClearBtn) {
    jobSearchClearBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      jobSearchInput.value = '';
      jobSearchClearBtn.style.display = 'none';
      renderJobOptions('');
      jobSearchInput.focus();
    });
  }

  // Close dropdown when clicking outside
  const handleOutsideClick = (e) => {
    const container = document.getElementById('job-searchable-container');
    if (container && !container.contains(e.target)) {
      closeJobDropdown();
    }
  };
  document.addEventListener('click', handleOutsideClick);

  jobInput.addEventListener('input', () => handleJobLookup());
  jobInput.addEventListener('change', () => handleJobLookup());

  locSelect.addEventListener('change', () => {
    updateProductDropdownForSelectedFloor();
  });

  if (productSelect) {
    productSelect.addEventListener('change', () => {
      if (productSelect.value === '__ADD_NEW__') {
        const newName = prompt('Enter new product name:');
        if (newName && newName.trim()) {
          const cleanName = newName.trim();
          saveCustomProduct(cleanName);
          const opt = document.createElement('option');
          opt.value = cleanName;
          opt.textContent = cleanName;
          opt.selected = true;
          productSelect.appendChild(opt);
          showToast(`Product "${cleanName}" added!`, 'success');
        } else {
          productSelect.value = '';
        }
      }
      resolveBillingMapping();
    });
  }

  if (rawMatSelect) {
    rawMatSelect.addEventListener('change', () => {
      const autoUnit = getUnitForMaterial(rawMatSelect.value);
      if (autoUnit) {
        unitsInput.value = autoUnit;
      }
      resolveBillingMapping();
      calcFields();
    });
  }

  // Auto-calculate logic (Real-Time Reactive Calculation)
  const calcFields = () => {
    const dateVal = document.getElementById('cons-date').value;
    if (dateVal) {
      const d = new Date(dateVal);
      document.getElementById('cons-month').value = d.toLocaleString('default', { month: 'long' });
    } else {
      document.getElementById('cons-month').value = '';
    }

    const rawMat = (document.getElementById('cons-raw-material').value || '').trim();
    let units = (document.getElementById('cons-units').value || '').trim();
    if (!units && rawMat) {
      units = getUnitForMaterial(rawMat);
      document.getElementById('cons-units').value = units;
    }

    const planning = parseFloat(document.getElementById('cons-planning').value) || 0;
    const sline = parseFloat(document.getElementById('cons-sline').value) || 0;
    const vulcan = parseFloat(document.getElementById('cons-vulcan').value) || 0;
    const billQty = parseFloat(document.getElementById('cons-billqty').value) || 0;
    const areaFold = parseFloat(document.getElementById('cons-area-fold').value) || 0;
    const usedScrKg = parseFloat(document.getElementById('cons-used-scr-kg').value) || 0;

    const calc = computeConsumptionValues({
      raw_material: rawMat,
      units: units,
      planning_sqmt: planning,
      sline_rmt: sline,
      vulcan_rmt: vulcan,
      bill_qty_sqmt: billQty,
      area_fold: areaFold,
      used_scr_kg: usedScrKg
    });

    document.getElementById('cons-feedqty').value = calc.feed_qty !== null && calc.feed_qty !== undefined ? calc.feed_qty.toFixed(3) : '';
    document.getElementById('cons-scrap').value = calc.scrap_sqmt !== null && calc.scrap_sqmt !== undefined ? calc.scrap_sqmt.toFixed(3) : '';
    document.getElementById('cons-fold-sqmt').value = calc.fold_sqmt !== null && calc.fold_sqmt !== undefined ? calc.fold_sqmt.toFixed(3) : '';
    document.getElementById('cons-consumption').value = calc.consumption !== null && calc.consumption !== undefined ? calc.consumption.toFixed(3) : '';
    document.getElementById('cons-fold-kg').value = calc.fold_kg !== null && calc.fold_kg !== undefined ? calc.fold_kg.toFixed(3) : '';
    document.getElementById('cons-scrap-kg').value = calc.scrap_kg !== null && calc.scrap_kg !== undefined ? calc.scrap_kg.toFixed(3) : '';
    document.getElementById('cons-scrap-pct').value = calc.scrap_pct !== null && calc.scrap_pct !== undefined ? calc.scrap_pct.toFixed(2) : '';
    document.getElementById('cons-fold-pct').value = calc.fold_pct !== null && calc.fold_pct !== undefined ? calc.fold_pct.toFixed(2) : '';
    document.getElementById('cons-act-scrap-kg').value = calc.act_scrap_kg !== null && calc.act_scrap_kg !== undefined ? calc.act_scrap_kg.toFixed(3) : '';
  };

  const inputs = form.querySelectorAll('input, select');
  inputs.forEach(input => {
    input.addEventListener('input', calcFields);
    input.addEventListener('change', calcFields);
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();

    const selectedProjectId = locSelect.value;
    const targetProject = (planningProjects || []).find(p => String(p.id) === String(selectedProjectId));
    const locationVal = targetProject ? targetProject.location : (locSelect.options[locSelect.selectedIndex]?.getAttribute('data-location-name') || locSelect.value || '').trim();

    if (!locationVal) {
      showToast('Please select a Floor / Location for this consumption entry', 'error');
      locSelect.focus();
      return;
    }

    const rawMat = document.getElementById('cons-raw-material').value;
    let units = (document.getElementById('cons-units').value || '').trim();
    if (!units && rawMat) {
      units = getUnitForMaterial(rawMat);
    }

    const planning = parseFloat(document.getElementById('cons-planning').value) || 0;
    const sline = parseFloat(document.getElementById('cons-sline').value) || 0;
    const vulcan = parseFloat(document.getElementById('cons-vulcan').value) || 0;
    const billQty = parseFloat(document.getElementById('cons-billqty').value) || 0;
    const areaFold = parseFloat(document.getElementById('cons-area-fold').value) || 0;
    const usedScrKg = parseFloat(document.getElementById('cons-used-scr-kg').value) || 0;

    const calc = computeConsumptionValues({
      raw_material: rawMat,
      units: units,
      planning_sqmt: planning,
      sline_rmt: sline,
      vulcan_rmt: vulcan,
      bill_qty_sqmt: billQty,
      area_fold: areaFold,
      used_scr_kg: usedScrKg
    });

    const payload = {
      date: document.getElementById('cons-date').value,
      po_date: document.getElementById('cons-po-date').value,
      cust_po_no: document.getElementById('cons-cust-po').value,
      job_no: document.getElementById('cons-job-no').value,
      customer_name: document.getElementById('cons-customer').value,
      project_name: document.getElementById('cons-project').value,
      location: locationVal,
      project_id: targetProject ? targetProject.id : null,
      product: document.getElementById('cons-product').value,
      raw_material: rawMat,
      planning_sqmt: planning,
      sline_rmt: sline,
      vulcan_rmt: vulcan,
      bill_qty_sqmt: billQty,
      area_fold: areaFold,
      fitting: parseFloat(document.getElementById('cons-fitting').value) || 0,
      ratio: parseFloat(document.getElementById('cons-ratio').value) || 0,
      month: document.getElementById('cons-month').value,
      units: calc.units,
      feed_qty: calc.feed_qty !== null ? Number(calc.feed_qty.toFixed(3)) : 0,
      scrap_sqmt: calc.scrap_sqmt !== null ? Number(calc.scrap_sqmt.toFixed(3)) : 0,
      fold_sqmt: calc.fold_sqmt !== null ? Number(calc.fold_sqmt.toFixed(3)) : 0,
      consumption: calc.consumption !== null ? Number(calc.consumption.toFixed(3)) : null,
      fold_kg: calc.fold_kg !== null ? Number(calc.fold_kg.toFixed(3)) : null,
      scrap_kg: calc.scrap_kg !== null ? Number(calc.scrap_kg.toFixed(3)) : null,
      scrap_pct: calc.scrap_pct !== null ? Number(calc.scrap_pct.toFixed(2)) : null,
      fold_pct: calc.fold_pct !== null ? Number(calc.fold_pct.toFixed(2)) : null,
      used_scr_kg: calc.used_scr_kg !== null ? Number(calc.used_scr_kg.toFixed(3)) : 0,
      act_scrap_kg: calc.act_scrap_kg !== null ? Number(calc.act_scrap_kg.toFixed(3)) : (calc.scrap_kg !== null ? Number((calc.scrap_kg - (calc.used_scr_kg || 0)).toFixed(3)) : 0),
      remarks: (document.getElementById('cons-remarks').value || '').trim(),
      coil_number: (document.getElementById('cons-coil-number').value || '').trim()
    };

    const btn = document.getElementById('btn-cons-submit');
    const origText = btn.textContent;
    btn.textContent = isEditing ? 'Updating...' : 'Saving...';
    btn.disabled = true;

    try {
      let res;
      if (isEditing) {
        res = await apiFetch(`/consumption/entries/${editEntry.id}?branch=${branch}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
      } else {
        res = await apiFetch(`/consumption/entry?branch=${branch}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
      }

      if (!res || !res.ok) {
        const err = res ? await res.json().catch(() => ({})) : {};
        throw new Error(err.error || `Failed to ${isEditing ? 'update' : 'save'} consumption entry`);
      }

      showToast(`Consumption entry ${isEditing ? 'updated' : 'saved'} successfully!`, 'success');
      modal.style.display = 'none';

      // Refresh the entries list
      loadConsumptionEntries();
    } catch (err) {
      showToast(err.message, 'error');
      btn.textContent = origText;
      btn.disabled = false;
    }
  });

  // Pre-fill fields if in Edit mode
  if (isEditing) {
    document.getElementById('cons-date').value = editEntry.date || (editEntry.created_at ? editEntry.created_at.split('T')[0] : '');
    document.getElementById('cons-po-date').value = editEntry.po_date || '';
    document.getElementById('cons-cust-po').value = editEntry.cust_po_no || '';
    setJobSelection(editEntry.job_no || '', false);
    document.getElementById('cons-customer').value = editEntry.customer_name || '';
    document.getElementById('cons-project').value = editEntry.project_name || '';

    handleJobLookup(editEntry.project_id, editEntry.location);

    if (editEntry.product) {
      productSelect.value = editEntry.product;
    }
    if (editEntry.raw_material) {
      rawMatSelect.value = editEntry.raw_material;
    }
    document.getElementById('cons-units').value = editEntry.units || '';
    document.getElementById('cons-planning').value = editEntry.planning_sqmt ?? '';
    document.getElementById('cons-sline').value = editEntry.sline_rmt ?? '';
    document.getElementById('cons-vulcan').value = editEntry.vulcan_rmt ?? '';
    document.getElementById('cons-billqty').value = editEntry.bill_qty_sqmt ?? '';
    document.getElementById('cons-area-fold').value = editEntry.area_fold ?? '';
    document.getElementById('cons-fitting').value = editEntry.fitting ?? '';
    document.getElementById('cons-ratio').value = editEntry.ratio ?? '';
    document.getElementById('cons-used-scr-kg').value = editEntry.used_scr_kg ?? '';
    document.getElementById('cons-coil-number').value = editEntry.coil_number || '';
    document.getElementById('cons-remarks').value = editEntry.remarks || '';

    calcFields();
  } else {
    // Set default date to today for new entry
    document.getElementById('cons-date').value = new Date().toISOString().split('T')[0];
    document.getElementById('form-consumption-entry').reset();
    setJobSelection('', false);
    document.getElementById('cons-date').value = new Date().toISOString().split('T')[0];
    const ev = new Event('input');
    document.getElementById('cons-date').dispatchEvent(ev);
  }

  modal.style.display = 'flex';
}

// ─── Searchable Job Number Filter for Toolbar ──────────────────────────────
let toolbarAvailableJobs = [];

function populateConsumptionJobFilter(entries, planningProjects) {
  const jobSet = new Set();
  (entries || []).forEach(e => {
    if (e.job_no && e.job_no.trim()) jobSet.add(e.job_no.trim());
  });
  (planningProjects || []).forEach(p => {
    if (p.job_no && p.job_no.trim()) jobSet.add(p.job_no.trim());
  });

  toolbarAvailableJobs = Array.from(jobSet).sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
  );

  const hiddenInput = document.getElementById('cons-export-job-select');
  const labelSpan = document.getElementById('cons-export-job-label');
  const currentVal = hiddenInput ? hiddenInput.value : 'all';

  if (currentVal !== 'all' && !toolbarAvailableJobs.includes(currentVal)) {
    if (hiddenInput) hiddenInput.value = 'all';
    if (labelSpan) labelSpan.textContent = 'All Job Numbers';
  } else if (labelSpan) {
    labelSpan.textContent = currentVal === 'all' ? 'All Job Numbers' : currentVal;
  }

  renderToolbarJobOptions('');
}

function setupToolbarJobCombobox() {
  const container = document.getElementById('toolbar-job-container');
  const btn = document.getElementById('cons-export-job-btn');
  const dropdown = document.getElementById('toolbar-job-dropdown');
  const searchInput = document.getElementById('toolbar-job-search');
  const clearBtn = document.getElementById('toolbar-job-clear');

  if (!container || !btn || !dropdown) return;

  const toggleDropdown = (show) => {
    const isVisible = dropdown.style.display !== 'none';
    const nextState = show !== undefined ? show : !isVisible;
    if (nextState) {
      dropdown.style.display = 'block';
      btn.classList.add('active');
      if (searchInput) {
        searchInput.value = '';
        if (clearBtn) clearBtn.style.display = 'none';
        renderToolbarJobOptions('');
        setTimeout(() => searchInput.focus(), 60);
      }
    } else {
      dropdown.style.display = 'none';
      btn.classList.remove('active');
    }
  };

  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleDropdown();
  });

  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      const q = e.target.value.trim();
      if (clearBtn) clearBtn.style.display = q ? 'inline-block' : 'none';
      renderToolbarJobOptions(q);
    });

    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        toggleDropdown(false);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const firstItem = dropdown.querySelector('.toolbar-job-item');
        if (firstItem) {
          selectToolbarJob(firstItem.dataset.value);
          toggleDropdown(false);
        }
      }
    });
  }

  if (clearBtn) {
    clearBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      searchInput.value = '';
      clearBtn.style.display = 'none';
      renderToolbarJobOptions('');
      searchInput.focus();
    });
  }

  // Close when clicking outside
  document.addEventListener('click', (e) => {
    if (!container.contains(e.target)) {
      toggleDropdown(false);
    }
  });
}

function selectToolbarJob(val) {
  const hiddenInput = document.getElementById('cons-export-job-select');
  const labelSpan = document.getElementById('cons-export-job-label');
  if (hiddenInput) {
    hiddenInput.value = val;
  }
  if (labelSpan) {
    labelSpan.textContent = val === 'all' ? 'All Job Numbers' : val;
  }
  renderToolbarJobOptions(document.getElementById('toolbar-job-search')?.value || '');
  renderConsumptionTable();
}

function renderToolbarJobOptions(filterText = '') {
  const listEl = document.getElementById('toolbar-job-list');
  const hiddenInput = document.getElementById('cons-export-job-select');
  if (!listEl) return;

  const currentVal = hiddenInput ? hiddenInput.value : 'all';
  const q = (filterText || '').toLowerCase().trim();

  let html = '';

  // "All Job Numbers" option
  if (!q || 'all job numbers'.includes(q) || 'all'.includes(q)) {
    const isSel = currentVal === 'all';
    html += `
      <div class="toolbar-job-item ${isSel ? 'selected' : ''}" data-value="all">
        <span>All Job Numbers</span>
        ${isSel ? '<span style="font-size:0.75rem; color:#4338ca;">✓</span>' : ''}
      </div>
    `;
  }

  // Filtered Job Numbers
  const filtered = toolbarAvailableJobs.filter(j => !q || j.toLowerCase().includes(q));
  filtered.forEach(j => {
    const isSel = currentVal.toLowerCase() === j.toLowerCase();
    html += `
      <div class="toolbar-job-item ${isSel ? 'selected' : ''}" data-value="${escapeHtml(j)}">
        <span>${escapeHtml(j)}</span>
        ${isSel ? '<span style="font-size:0.75rem; color:#4338ca;">✓</span>' : ''}
      </div>
    `;
  });

  if (!html) {
    html = `<div class="toolbar-job-item-empty">No matching job numbers</div>`;
  }

  listEl.innerHTML = html;

  listEl.querySelectorAll('.toolbar-job-item').forEach(item => {
    item.addEventListener('click', (e) => {
      e.stopPropagation();
      const val = item.dataset.value;
      selectToolbarJob(val);
      const dropdown = document.getElementById('toolbar-job-dropdown');
      const btn = document.getElementById('cons-export-job-btn');
      if (dropdown) dropdown.style.display = 'none';
      if (btn) btn.classList.remove('active');
    });
  });
}


// ─── Excel (.xlsx) Download Functionality ──────────────────────────────────
async function exportConsumptionToExcel() {
  if (typeof XLSX === 'undefined') {
    try {
      showToast('Loading Excel export engine...', 'info');
      await new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
        s.onload = resolve;
        s.onerror = () => reject(new Error('Failed to load SheetJS library'));
        document.head.appendChild(s);
      });
    } catch (e) {
      showToast('Unable to load Excel engine. Please check your internet connection.', 'error');
      return;
    }
  }

  const fromDate = (document.getElementById('cons-export-from-date')?.value || '').trim();
  const toDate = (document.getElementById('cons-export-to-date')?.value || '').trim();
  const selectedJob = (document.getElementById('cons-export-job-select')?.value || 'all').trim();

  let entriesToExport = [...allConsumptionEntries];

  // 1. Filter by Date Range (or active month/year if no dates selected)
  if (fromDate || toDate) {
    entriesToExport = entriesToExport.filter(e => {
      const d = (e.date || e.created_at || '').split('T')[0];
      if (!d) return false;
      if (fromDate && d < fromDate) return false;
      if (toDate && d > toDate) return false;
      return true;
    });
  } else {
    if (activeMonthFilter && activeMonthFilter !== 'all') {
      entriesToExport = entriesToExport.filter(e => {
        const m = getConsumptionEntryMonth(e);
        return m && m.toLowerCase() === activeMonthFilter.toLowerCase();
      });
    }
    if (activeYearFilter && activeYearFilter !== 'all') {
      entriesToExport = entriesToExport.filter(e => {
        const y = getConsumptionEntryYear(e);
        return y === activeYearFilter;
      });
    }
  }

  // 2. Filter by Job Number
  if (selectedJob !== 'all') {
    entriesToExport = entriesToExport.filter(e =>
      (e.job_no || '').trim().toLowerCase() === selectedJob.toLowerCase()
    );
  }

  if (entriesToExport.length === 0) {
    showToast('No consumption entries found for the selected criteria.', 'warning');
    return;
  }

  const headers = [
    'SI NO',
    'MONTH',
    'DATE',
    'CUST. PO NO.',
    'KNND JOB NO',
    'PO DATE',
    'CUSTOMER NAME',
    'PROJECT NAME',
    'LOCATION',
    'PRODUCT',
    'RAW MATERIAL',
    'UNITS',
    'PLANNING(Sqmt)',
    'S.LINE (Rmt)',
    'VULCAN (Rmt)',
    'FEED QTY',
    'BILL Qty Sqmt',
    'Area+Fold',
    'Fitting (Straight)',
    'Ratio (Fitting)',
    'SCRAP Sqmt',
    'FOLD Sqmt',
    'CONSUMPTION (Kg)',
    'FOLD Kg',
    'SCRAP Kg',
    'SCRAP %',
    'FOLD %',
    'USED SCR Kg',
    'Act SCRAP Kg',
    'Remarks',
    'Coil Number'
  ];

  let sumPlanning = 0, sumSline = 0, sumVulcan = 0, sumFeed = 0, sumBillQty = 0;
  let sumAreaFold = 0, sumFitting = 0, sumScrapSqmt = 0, sumFoldSqmt = 0;
  let sumConsumption = 0, sumFoldKg = 0, sumScrapKg = 0, sumUsedScrKg = 0, sumActScrapKg = 0;
  let scrapPctEntries = 0, sumScrapPct = 0, foldPctEntries = 0, sumFoldPct = 0;

  const dataRows = entriesToExport.map((e, idx) => {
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
    sumFeed += (c.feed_qty || 0);
    sumBillQty += bSqmt;
    sumAreaFold += af;
    sumFitting += fit;
    sumScrapSqmt += (c.scrap_sqmt || 0);
    sumFoldSqmt += (c.fold_sqmt || 0);
    if (c.consumption !== null && c.consumption !== undefined) sumConsumption += c.consumption;
    if (c.fold_kg !== null && c.fold_kg !== undefined) sumFoldKg += c.fold_kg;
    if (c.scrap_kg !== null && c.scrap_kg !== undefined) sumScrapKg += c.scrap_kg;
    if (c.used_scr_kg !== null && c.used_scr_kg !== undefined) sumUsedScrKg += c.used_scr_kg;
    if (c.act_scrap_kg !== null && c.act_scrap_kg !== undefined) sumActScrapKg += c.act_scrap_kg;

    if (c.feed_qty > 0) {
      if (c.scrap_pct !== null && c.scrap_pct !== undefined) {
        sumScrapPct += c.scrap_pct;
        scrapPctEntries++;
      }
      if (c.fold_pct !== null && c.fold_pct !== undefined) {
        sumFoldPct += c.fold_pct;
        foldPctEntries++;
      }
    }

    return [
      idx + 1,
      e.month || '',
      e.date || '',
      e.cust_po_no || '',
      e.job_no || '',
      e.po_date || '',
      e.customer_name || '',
      e.project_name || '',
      e.location || '',
      e.product || '',
      e.raw_material || '',
      c.units || 'Sqmt',
      Number(pSqmt.toFixed(2)),
      Number(sRmt.toFixed(2)),
      Number(vRmt.toFixed(2)),
      c.feed_qty !== null && c.feed_qty !== undefined ? Number(c.feed_qty.toFixed(2)) : '',
      Number(bSqmt.toFixed(2)),
      Number(af.toFixed(2)),
      fit,
      e.ratio || '',
      c.scrap_sqmt !== null && c.scrap_sqmt !== undefined ? Number(c.scrap_sqmt.toFixed(2)) : '',
      c.fold_sqmt !== null && c.fold_sqmt !== undefined ? Number(c.fold_sqmt.toFixed(2)) : '',
      c.consumption !== null && c.consumption !== undefined ? Number(c.consumption.toFixed(2)) : '',
      c.fold_kg !== null && c.fold_kg !== undefined ? Number(c.fold_kg.toFixed(2)) : '',
      c.scrap_kg !== null && c.scrap_kg !== undefined ? Number(c.scrap_kg.toFixed(2)) : '',
      c.scrap_pct !== null && c.scrap_pct !== undefined ? Number(c.scrap_pct.toFixed(2)) : '',
      c.fold_pct !== null && c.fold_pct !== undefined ? Number(c.fold_pct.toFixed(2)) : '',
      c.used_scr_kg ? Number(c.used_scr_kg.toFixed(2)) : '',
      c.act_scrap_kg !== null && c.act_scrap_kg !== undefined ? Number(c.act_scrap_kg.toFixed(2)) : '',
      c.remarks || '',
      c.coil_number || ''
    ];
  });

  const avgScrapPct = scrapPctEntries > 0 ? (sumScrapPct / scrapPctEntries) : 0;
  const avgFoldPct = foldPctEntries > 0 ? (sumFoldPct / foldPctEntries) : 0;

  const totalsRow = [
    'TOTALS',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    Number(sumPlanning.toFixed(2)),
    Number(sumSline.toFixed(2)),
    Number(sumVulcan.toFixed(2)),
    Number(sumFeed.toFixed(2)),
    Number(sumBillQty.toFixed(2)),
    Number(sumAreaFold.toFixed(2)),
    Number(sumFitting.toFixed(2)),
    '',
    Number(sumScrapSqmt.toFixed(2)),
    Number(sumFoldSqmt.toFixed(2)),
    Number(sumConsumption.toFixed(2)),
    Number(sumFoldKg.toFixed(2)),
    Number(sumScrapKg.toFixed(2)),
    Number(avgScrapPct.toFixed(2)),
    Number(avgFoldPct.toFixed(2)),
    Number(sumUsedScrKg.toFixed(2)),
    Number(sumActScrapKg.toFixed(2)),
    '',
    ''
  ];

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([headers, ...dataRows, totalsRow]);

  ws['!cols'] = [
    { wch: 8 },  // SI NO
    { wch: 12 }, // MONTH
    { wch: 13 }, // DATE
    { wch: 16 }, // CUST. PO NO.
    { wch: 15 }, // KNND JOB NO
    { wch: 13 }, // PO DATE
    { wch: 22 }, // CUSTOMER NAME
    { wch: 24 }, // PROJECT NAME
    { wch: 16 }, // LOCATION
    { wch: 24 }, // PRODUCT
    { wch: 20 }, // RAW MATERIAL
    { wch: 10 }, // UNITS
    { wch: 14 }, // PLANNING(Sqmt)
    { wch: 13 }, // S.LINE (Rmt)
    { wch: 13 }, // VULCAN (Rmt)
    { wch: 12 }, // FEED QTY
    { wch: 14 }, // BILL Qty Sqmt
    { wch: 12 }, // Area+Fold
    { wch: 15 }, // Fitting (Straight)
    { wch: 14 }, // Ratio (Fitting)
    { wch: 13 }, // SCRAP Sqmt
    { wch: 13 }, // FOLD Sqmt
    { wch: 17 }, // CONSUMPTION (Kg)
    { wch: 12 }, // FOLD Kg
    { wch: 12 }, // SCRAP Kg
    { wch: 11 }, // SCRAP %
    { wch: 11 }, // FOLD %
    { wch: 13 }, // USED SCR Kg
    { wch: 14 }, // Act SCRAP Kg
    { wch: 20 }, // Remarks
    { wch: 15 }  // Coil Number
  ];

  XLSX.utils.book_append_sheet(wb, ws, 'Consumption Registry');

  function capitalizeStr(str) {
    if (!str) return '';
    return str.charAt(0).toUpperCase() + str.slice(1);
  }

  const parts = ['Consumption_Report', capitalizeStr(currentBranch)];
  if (selectedJob !== 'all') {
    parts.push(selectedJob.replace(/[^a-zA-Z0-9_-]/g, '_'));
  } else {
    parts.push('All_Jobs');
  }

  if (fromDate || toDate) {
    parts.push(`${fromDate || 'Start'}_to_${toDate || 'End'}`);
  } else if (activeMonthFilter && activeMonthFilter !== 'all') {
    parts.push(activeMonthFilter);
  }
  parts.push(new Date().toISOString().split('T')[0]);

  const filename = `${parts.join('_')}.xlsx`;
  XLSX.writeFile(wb, filename);

  showToast(`Downloaded ${entriesToExport.length} records as ${filename}`, 'success');
}
