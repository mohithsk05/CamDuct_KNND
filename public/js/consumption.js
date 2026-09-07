/**
 * consumption.js — Consumption Department Logic (Standalone Page)
 * Uniform with accounts.js / planning.js / purchase.js pattern
 */

let currentUser = null;
let currentBranch = 'maalur';
let activeMonthFilter = 'all';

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

  // URL tab support (production vs balance)
  const tabParam = urlParams.get('tab');
  if (tabParam === 'balance') {
    const balBtn = document.getElementById('tab-btn-balance');
    if (balBtn) {
      balBtn.click();
    } else {
      loadConsumptionBalance();
    }
  } else {
    loadConsumptionEntries();
  }
});

function setupUI() {
  // User chip & branch pill
  const userAvatar = document.getElementById('user-avatar');
  const userName = document.getElementById('user-name');
  const branchPillText = document.getElementById('branch-pill-text');

  if (userAvatar) userAvatar.textContent = (currentUser.full_name || currentUser.username || 'C')[0].toUpperCase();
  if (userName) userName.textContent = currentUser.full_name || currentUser.username || 'Consumption';
  if (branchPillText) branchPillText.textContent = `${currentBranch.toUpperCase()} BRANCH`;

  // Tab switching (Production vs Balance)
  const tabBtns = document.querySelectorAll('.consumption-tab-btn');
  const panelProd = document.getElementById('panel-production');
  const panelBal = document.getElementById('panel-balance');

  tabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.tab;
      tabBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');

      if (tab === 'production') {
        if (panelProd) {
          panelProd.classList.remove('hidden');
          panelProd.style.display = 'block';
        }
        if (panelBal) {
          panelBal.classList.add('hidden');
          panelBal.style.display = 'none';
        }
        loadConsumptionEntries();
      } else if (tab === 'balance') {
        if (panelProd) {
          panelProd.classList.add('hidden');
          panelProd.style.display = 'none';
        }
        if (panelBal) {
          panelBal.classList.remove('hidden');
          panelBal.style.display = 'block';
        }
        loadConsumptionBalance();
      }
    });
  });

  // Show "New Consumption Entry" button only for consumption role users
  const newEntryBtn = document.getElementById('btn-new-consumption');
  if (newEntryBtn && currentUser.role === 'consumption') {
    newEntryBtn.style.display = '';
  }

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
      activeMonthFilter = e.target.value;
      loadConsumptionEntries();
    });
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

// ─── Load and Render Consumption Entries ──────────────────────────────────
async function loadConsumptionEntries() {
  const listContainer = document.getElementById('consumption-list-container');
  if (!listContainer) return;

  listContainer.innerHTML = `
    <div style="padding:40px; text-align:center; color:#64748b;">
      <span class="spinner"></span> Loading consumption records...
    </div>
  `;

  try {
    const res = await apiFetch(`/consumption/entries?branch=${currentBranch}`);
    const data = res ? await res.json() : null;

    if (!data || !data.success) {
      throw new Error((data && data.error) || 'Failed to load consumption records');
    }

    let entries = data.entries || [];

    // Apply month filter
    if (activeMonthFilter !== 'all') {
      entries = entries.filter(e => e.month === activeMonthFilter);
    }

    if (entries.length === 0) {
      listContainer.innerHTML = `
        <div class="consumption-empty-state">
          <div class="consumption-empty-state-icon">📋</div>
          <h4>No Consumption Records Found</h4>
          <p>Click the 'New Consumption Entry' button to add one.</p>
        </div>
      `;
    } else {
      let totalFeed = 0, totalScrap = 0, totalPlanning = 0;
      entries.forEach(e => {
        totalFeed += parseFloat(e.feed_qty) || 0;
        totalScrap += parseFloat(e.scrap_sqmt) || 0;
        totalPlanning += parseFloat(e.planning_sqmt) || 0;
      });

      let tableHtml = `
        <!-- Stats Row -->
        <div class="consumption-stats-row">
          <div class="consumption-stat-card">
            <div class="consumption-stat-label">Total Entries</div>
            <div class="consumption-stat-value accent">${entries.length}</div>
          </div>
          <div class="consumption-stat-card">
            <div class="consumption-stat-label">Total Feed Qty</div>
            <div class="consumption-stat-value">${totalFeed.toFixed(2)}</div>
          </div>
          <div class="consumption-stat-card">
            <div class="consumption-stat-label">Total Scrap</div>
            <div class="consumption-stat-value">${totalScrap.toFixed(2)}</div>
          </div>
          <div class="consumption-stat-card">
            <div class="consumption-stat-label">Total Planning</div>
            <div class="consumption-stat-value">${totalPlanning.toFixed(2)}</div>
          </div>
        </div>

        <div class="consumption-table-responsive">
          <table class="consumption-table">
            <thead>
              <tr>
                <th>SI No</th>
                <th>Month</th>
                <th>Date</th>
                <th>Cust. PO No</th>
                <th>Job No</th>
                <th>Customer Name</th>
                <th>Project Name</th>
                <th>Raw Material</th>
                <th>Planning</th>
                <th>S.Line</th>
                <th>Vulcan</th>
                <th>Bill Qty</th>
                <th>Area+Fold</th>
                <th>Fitting</th>
                <th>Ratio</th>
                <th>Feed Qty</th>
                <th>Scrap</th>
                <th>Created By</th>
              </tr>
            </thead>
            <tbody>
      `;

      entries.forEach((e, idx) => {
        tableHtml += `
          <tr>
            <td>${idx + 1}</td>
            <td>${escapeHtml(e.month || '-')}</td>
            <td>${escapeHtml(e.date || '-')}</td>
            <td>${escapeHtml(e.cust_po_no || '-')}</td>
            <td>${escapeHtml(e.job_no || '-')}</td>
            <td>${escapeHtml(e.customer_name || '-')}</td>
            <td>${escapeHtml(e.project_name || '-')}</td>
            <td class="cell-material">${escapeHtml(e.raw_material || '-')}</td>
            <td>${e.planning_sqmt || '0'}</td>
            <td>${e.sline_rmt || '0'}</td>
            <td>${e.vulcan_rmt || '0'}</td>
            <td>${e.bill_qty_sqmt || '0'}</td>
            <td>${e.area_fold || '0'}</td>
            <td>${e.fitting || '0'}</td>
            <td>${e.ratio || '0'}</td>
            <td class="cell-feed">${e.feed_qty || '0'}</td>
            <td class="cell-scrap">${e.scrap_sqmt || '0'}</td>
            <td class="cell-muted">${escapeHtml(e.created_by_name || '-')}</td>
          </tr>
        `;
      });

      tableHtml += `</tbody></table></div>`;
      listContainer.innerHTML = tableHtml;
    }
  } catch (err) {
    listContainer.innerHTML = `
      <div class="consumption-error-state">
        ${err.message}
      </div>
    `;
  }
}

// ─── Load and Render Consumption Balance (Raw Materials) ──────────────────
async function loadConsumptionBalance() {
  const container = document.getElementById('consumption-balance-container');
  const subTitle = document.getElementById('consumption-balance-branch-subtitle');
  if (subTitle) {
    subTitle.textContent = `${capitalize(currentBranch)} Branch — Raw Materials Balance & Min Qty Thresholds`;
  }
  if (!container) return;

  container.innerHTML = `
    <div style="padding:40px; text-align:center; color:#64748b;">
      <span class="spinner"></span> Loading balance records...
    </div>
  `;

  try {
    const res = await apiFetch(`/purchase/materials?branch=${currentBranch}`);
    if (!res || !res.ok) throw new Error('Failed to load raw materials');
    const data = await res.json();
    let materials = data.raw_materials || [];
    materials.sort((a, b) => parseInt(a.id) - parseInt(b.id));

    if (materials.length === 0) {
      container.innerHTML = `
        <div class="consumption-empty-state">
          <div class="consumption-empty-state-icon">⚖️</div>
          <h4>No Raw Materials Found</h4>
          <p>No materials available for ${capitalize(currentBranch)} branch.</p>
        </div>
      `;
      return;
    }

    let tableHtml = `
      <div class="consumption-table-responsive">
        <table class="consumption-table">
          <thead>
            <tr>
              <th>SI No</th>
              <th style="text-align:left;">Raw Material</th>
              <th style="text-align:center;">Unit</th>
              <th style="text-align:right;">Qty</th>
              <th style="text-align:right;">Balance MT</th>
              <th style="text-align:right;">Min Qty</th>
            </tr>
          </thead>
          <tbody id="cons-balance-tbody">
    `;

    materials.forEach((mat, index) => {
      const isKg = (mat.displayed_unit || mat.purchased_unit || '').toLowerCase().includes('kg');
      const qty = parseFloat(mat.qty) || 0;
      const hasMinQty = mat.min_qty !== undefined && mat.min_qty !== null && mat.min_qty !== '' && !isNaN(parseFloat(mat.min_qty)) && parseFloat(mat.min_qty) > 0;
      const minQty = hasMinQty ? parseFloat(mat.min_qty) : 0;

      let balanceMTDisplay = '';
      if (isKg) {
        const balanceMTVal = qty / 1000;
        balanceMTDisplay = balanceMTVal.toFixed(2);
      }

      const slNo = index + 1;
      let minQtyInputHtml = `<span style="font-weight:600; color:var(--text-primary);">${minQty || 0}</span>`;
      if (currentUser.role === 'consumption') {
        minQtyInputHtml = `
          <div style="display:flex; align-items:center; justify-content:flex-end; gap:6px;">
            <input type="number" step="0.1" class="form-input" style="width:70px; text-align:right; padding:4px 6px; font-size:0.8rem; background:#ffffff !important; color:#1e293b !important; color-scheme:light !important;" value="${minQty || 0}" id="cons-minqty-${mat.id}" />
            <button class="btn btn-primary btn-sm update-cons-minqty-btn" data-id="${mat.id}" style="padding:4px 8px; font-size:0.75rem;">Save</button>
          </div>
        `;
      }

      tableHtml += `
        <tr>
          <td style="text-align:center;">${slNo}</td>
          <td style="font-weight:600; text-align:left;" class="cell-material">${escapeHtml(mat.name)}</td>
          <td style="text-align:center;" class="cell-muted">${escapeHtml(mat.displayed_unit || mat.purchased_unit || '')}</td>
          <td style="text-align:right; font-weight:700;" class="cell-feed">${qty.toLocaleString('en-IN')}</td>
          <td style="text-align:right; font-weight:600;">${balanceMTDisplay}</td>
          <td style="text-align:right;">${minQtyInputHtml}</td>
        </tr>
      `;
    });

    tableHtml += `
          </tbody>
        </table>
      </div>
    `;

    container.innerHTML = tableHtml;

    if (currentUser.role === 'consumption') {
      container.querySelectorAll('.update-cons-minqty-btn').forEach(btn => {
        btn.addEventListener('click', async (e) => {
          const id = e.target.getAttribute('data-id');
          const input = document.getElementById(`cons-minqty-${id}`);
          if (!input) return;
          const newMinQty = parseFloat(input.value) || 0;

          btn.textContent = '...';
          btn.disabled = true;

          try {
            const upRes = await apiFetch(`/purchase/materials/raw_materials/${id}?branch=${currentBranch}`, {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ min_qty: newMinQty, branch: currentBranch })
            });

            if (!upRes || !upRes.ok) {
              const err = upRes ? await upRes.json().catch(() => ({})) : {};
              throw new Error(err.error || 'Failed to update Min Qty');
            }

            showToast('Min Qty updated successfully', 'success');
            loadConsumptionBalance();
          } catch (err) {
            showToast(err.message, 'error');
            btn.textContent = 'Save';
            btn.disabled = false;
          }
        });
      });
    }
  } catch (err) {
    container.innerHTML = `
      <div class="consumption-error-state">
        ${err.message}
      </div>
    `;
  }
}

// ─── Consumption Modal Logic ──────────────────────────────────────────────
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

  const allProducts = getAllProducts();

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
          <div style="background:#f8fafc; border:1px solid #e2e8f0; padding:12px 16px; border-radius:8px; margin-bottom:16px;">
            <div style="font-size:0.8rem; font-weight:700; color:var(--accent); text-transform:uppercase; margin-bottom:10px;">⚙️ 4. Calculated Outputs</div>
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
              <div class="form-group"><label class="form-label">Feed Qty</label><input type="number" step="0.001" id="cons-feedqty" readonly class="form-input" style="background-color:#f1f5f9; cursor:not-allowed;" /></div>
              <div class="form-group"><label class="form-label">Scrap Sqmt</label><input type="number" step="0.001" id="cons-scrap" readonly class="form-input" style="background-color:#f1f5f9; cursor:not-allowed;" /></div>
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
    const list = getAllProducts();
    let opts = '<option value="">Select Product...</option>';
    opts += '<option value="__ADD_NEW__" style="font-weight:700; color:#4f46e5; background:#f5f3ff;">➕ [Add New Product Name...]</option>';
    list.forEach(p => {
      const isSel = (selectVal && p.toLowerCase() === selectVal.toLowerCase()) ? 'selected' : '';
      opts += `<option value="${escapeHtml(p)}" ${isSel} style="background-color:#ffffff; color:#1e293b;">${escapeHtml(p)}</option>`;
    });
    productSelect.innerHTML = opts;
    if (selectVal) productSelect.value = selectVal;
  };

  const promptAddProduct = () => {
    const newName = prompt('Enter new product name:');
    if (!newName || !newName.trim()) {
      if (productSelect.value === '__ADD_NEW__') productSelect.value = '';
      return;
    }
    const cleanName = newName.trim();
    saveCustomProduct(cleanName);
    populateProductDropdown(cleanName);
    showToast(`Product "${cleanName}" added successfully!`, 'success');
  };

  if (productSelect) {
    productSelect.addEventListener('change', () => {
      if (productSelect.value === '__ADD_NEW__') {
        promptAddProduct();
      }
    });
  }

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

      // Refresh the entries list
      loadConsumptionEntries();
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
