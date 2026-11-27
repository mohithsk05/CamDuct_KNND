/**
 * scrap.js — Real-Time Scrap Management, Generation Ledger & Sales Outflow
 */

let scrapCurrentData = null;
let scrapActiveSubtab = 'details'; // 'details' | 'sales'
let scrapCurrentPage = 1;
const SCRAP_PAGE_SIZE = 50;
let scrapSearchQuery = '';
let scrapMonthFilter = 'all';
let scrapYearFilter = 'all';

async function renderScrapPanel(container, role, user) {
  const scopedBranch = (currentBranch || (user && user.branch) || 'maalur').toLowerCase();

  container.innerHTML = `
    <!-- Top Header Bar -->
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:16px; flex-wrap:wrap; gap:12px;">
      <div>
        <div style="display:flex; align-items:center; gap:8px;">
          <span style="font-size:1.5rem;">♻️</span>
          <div>
            <h3 style="margin:0; font-size:1.25rem; color:var(--text-primary); font-weight:800; letter-spacing:-0.01em;">Scrap Management & Recovery Hub</h3>
            <p style="margin:1px 0 0; font-size:0.8rem; color:var(--text-second, #64748b); font-weight:500;">
              ${capitalize(scopedBranch)} Branch • Real-time scrap generated from consumption, scrap sales, stock balance & recovery ledger
            </p>
          </div>
        </div>
      </div>
      <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
        <button class="btn btn-sm" id="btn-record-scrap-sale" style="background:#059669; color:#ffffff; font-weight:700; border:none; padding:7px 14px; border-radius:6px; box-shadow:0 1px 3px rgba(5,150,105,0.25); display:inline-flex; align-items:center; gap:6px; cursor:pointer;">
          <span>💰</span> + Record Scrap Sale
        </button>
        <button class="btn btn-outline btn-sm" id="btn-export-scrap-excel" style="font-weight:600; padding:7px 12px; border-radius:6px; display:inline-flex; align-items:center; gap:6px; cursor:pointer; background:#ffffff;">
          <span>📥</span> Download Excel (.xlsx)
        </button>
      </div>
    </div>

    <!-- KPI Summary Cards -->
    <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(240px, 1fr)); gap:14px; margin-bottom:18px;">
      <!-- Total Scrap Generated -->
      <div class="card" style="padding:16px; border-left:4px solid #3b82f6; background:#ffffff; box-shadow:0 1px 3px rgba(0,0,0,0.05); border-radius:8px;">
        <div style="display:flex; justify-content:space-between; align-items:flex-start;">
          <div>
            <div style="font-size:0.75rem; font-weight:700; color:#64748b; text-transform:uppercase; letter-spacing:0.04em;">Total Scrap Generated</div>
            <div id="stat-scrap-generated" style="font-size:1.55rem; font-weight:800; color:#1e40af; margin-top:4px;">0.00 <span style="font-size:0.85rem; font-weight:600; color:#64748b;">Kg</span></div>
            <div style="font-size:0.75rem; color:#64748b; margin-top:4px;">Across production & raw material consumption</div>
          </div>
          <span style="font-size:1.6rem; opacity:0.85;">⚙️</span>
        </div>
      </div>

      <!-- Scrap Sold -->
      <div class="card" style="padding:16px; border-left:4px solid #10b981; background:#ffffff; box-shadow:0 1px 3px rgba(0,0,0,0.05); border-radius:8px;">
        <div style="display:flex; justify-content:space-between; align-items:flex-start;">
          <div>
            <div style="font-size:0.75rem; font-weight:700; color:#64748b; text-transform:uppercase; letter-spacing:0.04em;">Total Scrap Sold</div>
            <div id="stat-scrap-sold" style="font-size:1.55rem; font-weight:800; color:#065f46; margin-top:4px;">0.00 <span style="font-size:0.85rem; font-weight:600; color:#64748b;">Kg</span></div>
            <div id="stat-scrap-revenue" style="font-size:0.75rem; color:#047857; font-weight:600; margin-top:4px;">Total Sales Outflow</div>
          </div>
          <span style="font-size:1.6rem; opacity:0.85;">🚚</span>
        </div>
      </div>

      <!-- Scrap Balance in Stock -->
      <div class="card" style="padding:16px; border-left:4px solid #f59e0b; background:#ffffff; box-shadow:0 1px 3px rgba(0,0,0,0.05); border-radius:8px;">
        <div style="display:flex; justify-content:space-between; align-items:flex-start;">
          <div>
            <div style="font-size:0.75rem; font-weight:700; color:#64748b; text-transform:uppercase; letter-spacing:0.04em;">Current Scrap Balance</div>
            <div id="stat-scrap-balance" style="font-size:1.55rem; font-weight:800; color:#b45309; margin-top:4px;">0.00 <span style="font-size:0.85rem; font-weight:600; color:#64748b;">Kg</span></div>
            <div style="font-size:0.75rem; color:#64748b; margin-top:4px;">Physical stock remaining in factory yard</div>
          </div>
          <span style="font-size:1.6rem; opacity:0.85;">⚖️</span>
        </div>
      </div>

      <!-- Total Scrap Sqmt & Average % -->
      <div class="card" style="padding:16px; border-left:4px solid #8b5cf6; background:#ffffff; box-shadow:0 1px 3px rgba(0,0,0,0.05); border-radius:8px;">
        <div style="display:flex; justify-content:space-between; align-items:flex-start;">
          <div>
            <div style="font-size:0.75rem; font-weight:700; color:#64748b; text-transform:uppercase; letter-spacing:0.04em;">Total Scrap Area &amp; Rate</div>
            <div id="stat-scrap-sqmt" style="font-size:1.55rem; font-weight:800; color:#5b21b6; margin-top:4px;">0.00 <span style="font-size:0.85rem; font-weight:600; color:#64748b;">Sqmt</span></div>
            <div id="stat-scrap-avg-pct" style="font-size:0.75rem; color:#64748b; margin-top:4px;">Scrap: 14.9% • Fold: 16.6%</div>
          </div>
          <span style="font-size:1.6rem; opacity:0.85;">📐</span>
        </div>
      </div>
    </div>

    <!-- Filter & Toolbar Bar -->
    <div class="card" style="padding:12px 16px; margin-bottom:14px; background:#ffffff; border-radius:8px; box-shadow:0 1px 2px rgba(0,0,0,0.03);">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
        <!-- Navigation Sub-Tabs -->
        <div style="display:flex; gap:6px;">
          <button type="button" class="scrap-tab-btn" id="tab-btn-details" data-subtab="details" style="padding:7px 16px; font-size:0.82rem; font-weight:700; border-radius:6px; cursor:pointer; border:1px solid #cbd5e1; background:#1e293b; color:#ffffff; transition:all 0.15s ease;">
            📋 Scrap Details (From Consumption)
          </button>
          <button type="button" class="scrap-tab-btn" id="tab-btn-sales" data-subtab="sales" style="padding:7px 16px; font-size:0.82rem; font-weight:600; border-radius:6px; cursor:pointer; border:1px solid #cbd5e1; background:#f8fafc; color:#475569; transition:all 0.15s ease;">
            💰 Scrap Sold &amp; Outflow Ledger
          </button>
        </div>

        <!-- Filters: Search, Month, Year -->
        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
          <div style="position:relative;">
            <input type="text" id="scrap-search-input" placeholder="Search PO, Customer, Project, Raw Mat..." style="padding:6px 10px 6px 28px; font-size:0.8rem; border:1px solid #cbd5e1; border-radius:6px; width:220px; outline:none;" />
            <span style="position:absolute; left:8px; top:50%; transform:translateY(-50%); font-size:0.8rem; color:#94a3b8;">🔍</span>
          </div>

          <div style="display:flex; align-items:center; gap:4px;">
            <label for="scrap-month-filter" style="font-size:0.78rem; font-weight:700; color:#475569;">Month:</label>
            <select id="scrap-month-filter" style="font-size:0.8rem; font-weight:600; padding:5px 8px; border-radius:6px; border:1px solid #cbd5e1; background:#ffffff; cursor:pointer;">
              <option value="all">All Months</option>
              <option value="january">January</option>
              <option value="february">February</option>
              <option value="march">March</option>
              <option value="april">April</option>
              <option value="may">May</option>
              <option value="june">June</option>
              <option value="july">July</option>
              <option value="august">August</option>
              <option value="september">September</option>
              <option value="october">October</option>
              <option value="november">November</option>
              <option value="december">December</option>
            </select>
          </div>

          <div style="display:flex; align-items:center; gap:4px;">
            <label for="scrap-year-filter" style="font-size:0.78rem; font-weight:700; color:#475569;">Year:</label>
            <select id="scrap-year-filter" style="font-size:0.8rem; font-weight:600; padding:5px 8px; border-radius:6px; border:1px solid #cbd5e1; background:#ffffff; cursor:pointer;">
              <option value="all">All Years</option>
              <option value="2022">2022</option>
              <option value="2023">2023</option>
              <option value="2024">2024</option>
              <option value="2025">2025</option>
              <option value="2026">2026</option>
            </select>
          </div>
        </div>
      </div>
    </div>

    <!-- Main Content Container for Tab Views -->
    <div id="scrap-view-container">
      <div style="text-align:center; padding:48px 16px; color:#64748b;">
        <span class="spinner" style="display:inline-block; margin-right:8px;"></span> Loading real-time scrap data...
      </div>
    </div>

    <!-- Record Scrap Sale Modal -->
    <div id="modal-record-scrap-sale" class="modal-backdrop hidden">
      <div class="modal" style="max-width:540px; width:100%;">
        <div class="modal-header">
          <h3 style="margin:0; font-size:1.05rem; font-weight:700; color:#0f172a; display:flex; align-items:center; gap:6px;">
            <span>💰</span> Record Scrap Sale / Outflow
          </h3>
          <button type="button" class="modal-close" id="btn-close-scrap-sale-modal">&times;</button>
        </div>
        <form id="form-record-scrap-sale">
          <div class="modal-body" style="display:flex; flex-direction:column; gap:14px; padding:20px;">
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
              <div class="form-group">
                <label class="form-label" for="sale-date" style="font-size:0.78rem; font-weight:700;">Date of Sale *</label>
                <input type="date" id="sale-date" required class="form-input" style="padding:7px 10px; font-size:0.82rem;" />
              </div>
              <div class="form-group">
                <label class="form-label" for="sale-month" style="font-size:0.78rem; font-weight:700;">Month</label>
                <input type="text" id="sale-month" readonly class="form-input" style="padding:7px 10px; font-size:0.82rem; background:#f1f5f9;" />
              </div>
            </div>

            <div style="display:grid; grid-template-columns:1.5fr 1fr; gap:12px;">
              <div class="form-group">
                <label class="form-label" for="sale-sold-qty" style="font-size:0.78rem; font-weight:700; color:#065f46;">Sold Quantity (Kg) *</label>
                <input type="number" step="0.001" min="0.001" id="sale-sold-qty" placeholder="e.g. 1500" required class="form-input" style="padding:7px 10px; font-size:0.85rem; font-weight:700; color:#065f46; border-color:#a7f3d0;" />
              </div>
              <div class="form-group">
                <label class="form-label" for="sale-unit" style="font-size:0.78rem; font-weight:700;">Unit</label>
                <input type="text" id="sale-unit" value="Kg's" readonly class="form-input" style="padding:7px 10px; font-size:0.82rem; background:#f1f5f9;" />
              </div>
            </div>

            <div class="form-group">
              <label class="form-label" for="sale-buyer" style="font-size:0.78rem; font-weight:700;">Buyer / Merchant / Recycler Name *</label>
              <input type="text" id="sale-buyer" placeholder="e.g. Balaji Metal Scrap, R.K. Traders" required class="form-input" style="padding:7px 10px; font-size:0.82rem;" />
            </div>

            <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
              <div class="form-group">
                <label class="form-label" for="sale-rate" style="font-size:0.78rem; font-weight:700;">Rate per Kg (₹)</label>
                <input type="number" step="0.01" min="0" id="sale-rate" placeholder="e.g. 38.50" class="form-input" style="padding:7px 10px; font-size:0.82rem;" />
              </div>
              <div class="form-group">
                <label class="form-label" for="sale-amount" style="font-size:0.78rem; font-weight:700;">Total Sale Value (₹)</label>
                <input type="number" step="0.01" min="0" id="sale-amount" readonly class="form-input" style="padding:7px 10px; font-size:0.85rem; font-weight:700; background:#f8fafc;" />
              </div>
            </div>

            <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
              <div class="form-group">
                <label class="form-label" for="sale-vehicle" style="font-size:0.78rem; font-weight:700;">Vehicle / Gate Pass No.</label>
                <input type="text" id="sale-vehicle" placeholder="e.g. KA-01-AB-1234" class="form-input" style="padding:7px 10px; font-size:0.82rem;" />
              </div>
              <div class="form-group">
                <label class="form-label" for="sale-remarks" style="font-size:0.78rem; font-weight:700;">Remarks / Notes</label>
                <input type="text" id="sale-remarks" placeholder="Optional notes" class="form-input" style="padding:7px 10px; font-size:0.82rem;" />
              </div>
            </div>
          </div>
          <div class="modal-footer" style="padding:14px 20px;">
            <button type="button" class="btn btn-outline" id="btn-cancel-scrap-sale">Cancel</button>
            <button type="submit" class="btn btn-primary" id="btn-submit-scrap-sale" style="background:#059669; border-color:#059669; font-weight:700;">
              Confirm &amp; Record Sale
            </button>
          </div>
        </form>
      </div>
    </div>
  `;

  // Attach event handlers
  setupScrapEventHandlers(scopedBranch);

  // Load real-time data
  await loadScrapData(scopedBranch);
}

function setupScrapEventHandlers(branch) {
  // Sub-tab switching
  document.querySelectorAll('.scrap-tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.subtab;
      scrapActiveSubtab = target;
      scrapCurrentPage = 1;

      document.querySelectorAll('.scrap-tab-btn').forEach(b => {
        if (b.dataset.subtab === target) {
          b.style.background = '#1e293b';
          b.style.color = '#ffffff';
          b.style.fontWeight = '700';
        } else {
          b.style.background = '#f8fafc';
          b.style.color = '#475569';
          b.style.fontWeight = '600';
        }
      });

      renderActiveScrapView();
    });
  });

  // Search input
  const searchInput = document.getElementById('scrap-search-input');
  if (searchInput) {
    searchInput.addEventListener('input', () => {
      scrapSearchQuery = searchInput.value.trim().toLowerCase();
      scrapCurrentPage = 1;
      renderActiveScrapView();
    });
  }

  // Month and Year filters
  const monthFilter = document.getElementById('scrap-month-filter');
  const yearFilter = document.getElementById('scrap-year-filter');
  if (monthFilter) {
    monthFilter.addEventListener('change', () => {
      scrapMonthFilter = monthFilter.value;
      scrapCurrentPage = 1;
      loadScrapData(branch);
    });
  }
  if (yearFilter) {
    yearFilter.addEventListener('change', () => {
      scrapYearFilter = yearFilter.value;
      scrapCurrentPage = 1;
      loadScrapData(branch);
    });
  }

  // Export Excel button
  const exportBtn = document.getElementById('btn-export-scrap-excel');
  if (exportBtn) {
    exportBtn.addEventListener('click', () => {
      const m = scrapMonthFilter;
      const y = scrapYearFilter;
      window.location.href = `/api/scrap/export-excel?branch=${encodeURIComponent(branch)}&month=${encodeURIComponent(m)}&year=${encodeURIComponent(y)}`;
    });
  }

  // Modal open & close
  const recordSaleBtn = document.getElementById('btn-record-scrap-sale');
  const modal = document.getElementById('modal-record-scrap-sale');
  const closeBtn = document.getElementById('btn-close-scrap-sale-modal');
  const cancelBtn = document.getElementById('btn-cancel-scrap-sale');
  const form = document.getElementById('form-record-scrap-sale');

  if (recordSaleBtn && modal) {
    recordSaleBtn.addEventListener('click', () => {
      const today = new Date().toISOString().split('T')[0];
      const dateInput = document.getElementById('sale-date');
      const monthInput = document.getElementById('sale-month');
      if (dateInput) {
        dateInput.value = today;
        const monthName = new Date().toLocaleString('default', { month: 'long' });
        if (monthInput) monthInput.value = monthName;
      }
      modal.classList.remove('hidden');
    });
  }

  [closeBtn, cancelBtn].forEach(b => {
    if (b && modal) {
      b.addEventListener('click', () => modal.classList.add('hidden'));
    }
  });

  // Date change updates Month field in modal
  const dateInput = document.getElementById('sale-date');
  if (dateInput) {
    dateInput.addEventListener('change', () => {
      const d = new Date(dateInput.value);
      if (!isNaN(d.getTime())) {
        document.getElementById('sale-month').value = d.toLocaleString('default', { month: 'long' });
      }
    });
  }

  // Auto-calculate total sale amount in modal
  const soldQtyInput = document.getElementById('sale-sold-qty');
  const rateInput = document.getElementById('sale-rate');
  const amountInput = document.getElementById('sale-amount');
  const calcSaleAmount = () => {
    const q = parseFloat(soldQtyInput.value) || 0;
    const r = parseFloat(rateInput.value) || 0;
    if (q > 0 && r > 0) {
      amountInput.value = (q * r).toFixed(2);
    } else {
      amountInput.value = '';
    }
  };
  if (soldQtyInput && rateInput) {
    soldQtyInput.addEventListener('input', calcSaleAmount);
    rateInput.addEventListener('input', calcSaleAmount);
  }

  // Submit scrap sale
  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const submitBtn = document.getElementById('btn-submit-scrap-sale');
      submitBtn.disabled = true;
      submitBtn.textContent = 'Recording...';

      try {
        const payload = {
          date: document.getElementById('sale-date').value,
          month: document.getElementById('sale-month').value,
          sold_qty: parseFloat(document.getElementById('sale-sold-qty').value),
          unit: document.getElementById('sale-unit').value,
          buyer_name: document.getElementById('sale-buyer').value,
          rate_per_kg: parseFloat(document.getElementById('sale-rate').value) || 0,
          total_amount: parseFloat(document.getElementById('sale-amount').value) || 0,
          vehicle_no: document.getElementById('sale-vehicle').value,
          remarks: document.getElementById('sale-remarks').value,
          branch: branch
        };

        const res = await apiFetch('/scrap/sale', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });

        if (!res || !res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.error || 'Failed to record scrap sale');
        }

        showToast(`Scrap sale of ${payload.sold_qty} Kg recorded successfully!`, 'success');
        modal.classList.add('hidden');
        form.reset();

        // Switch to sales tab and refresh
        scrapActiveSubtab = 'sales';
        document.querySelectorAll('.scrap-tab-btn').forEach(b => {
          if (b.dataset.subtab === 'sales') {
            b.style.background = '#1e293b';
            b.style.color = '#ffffff';
            b.style.fontWeight = '700';
          } else {
            b.style.background = '#f8fafc';
            b.style.color = '#475569';
            b.style.fontWeight = '600';
          }
        });

        await loadScrapData(branch);
      } catch (err) {
        showToast(err.message, 'error');
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Confirm & Record Sale';
      }
    });
  }
}

async function loadScrapData(branch) {
  try {
    const res = await apiFetch(`/scrap/data?branch=${encodeURIComponent(branch)}&month=${encodeURIComponent(scrapMonthFilter)}&year=${encodeURIComponent(scrapYearFilter)}`);
    if (!res || !res.ok) throw new Error('Failed to load scrap data');

    scrapCurrentData = await res.json();
    updateScrapStatCards(scrapCurrentData.summary);
    renderActiveScrapView();
  } catch (err) {
    console.error('Error loading scrap data:', err);
    const container = document.getElementById('scrap-view-container');
    if (container) {
      container.innerHTML = `
        <div class="empty-state" style="padding:48px 16px;">
          <div class="empty-state-icon" style="font-size:2rem; color:#ef4444;">⚠️</div>
          <p style="color:#ef4444; font-weight:600;">Failed to load scrap data</p>
          <p style="font-size:0.8rem; color:#64748b;">${err.message}</p>
        </div>
      `;
    }
  }
}

function updateScrapStatCards(summary) {
  if (!summary) return;

  const elGen = document.getElementById('stat-scrap-generated');
  const elSold = document.getElementById('stat-scrap-sold');
  const elRev = document.getElementById('stat-scrap-revenue');
  const elBal = document.getElementById('stat-scrap-balance');
  const elSqmt = document.getElementById('stat-scrap-sqmt');
  const elAvg = document.getElementById('stat-scrap-avg-pct');

  if (elGen) elGen.innerHTML = `${formatNumberWithCommas(summary.total_generated_kg)} <span style="font-size:0.85rem; font-weight:600; color:#64748b;">Kg</span>`;
  if (elSold) elSold.innerHTML = `${formatNumberWithCommas(summary.total_sold_kg)} <span style="font-size:0.85rem; font-weight:600; color:#64748b;">Kg</span>`;
  if (elRev && summary.total_sold_revenue > 0) elRev.textContent = `₹ ${formatNumberWithCommas(summary.total_sold_revenue)} Total Outflow`;
  if (elBal) elBal.innerHTML = `${formatNumberWithCommas(summary.balance_kg)} <span style="font-size:0.85rem; font-weight:600; color:#64748b;">Kg</span>`;
  if (elSqmt) elSqmt.innerHTML = `${formatNumberWithCommas(summary.total_scrap_sqmt)} <span style="font-size:0.85rem; font-weight:600; color:#64748b;">Sqmt</span>`;
  if (elAvg) elAvg.textContent = `Scrap: ${summary.avg_scrap_pct}% • Fold: ${summary.avg_fold_pct}%`;
}

function renderActiveScrapView() {
  const container = document.getElementById('scrap-view-container');
  if (!container || !scrapCurrentData) return;

  if (scrapActiveSubtab === 'details') {
    renderScrapDetailsView(container);
  } else {
    renderScrapSalesView(container);
  }
}

// ─── 1. Scrap Details Table (Matching Image 1 & Image 2) ────────────────────────
function renderScrapDetailsView(container) {
  let list = scrapCurrentData.scrap_details || [];

  // Filter by search query
  if (scrapSearchQuery) {
    list = list.filter(item => {
      const q = scrapSearchQuery;
      return (item.customer_name || '').toLowerCase().includes(q) ||
        (item.project_name || '').toLowerCase().includes(q) ||
        (item.product || '').toLowerCase().includes(q) ||
        (item.raw_material || '').toLowerCase().includes(q) ||
        (item.cust_po_no || '').toLowerCase().includes(q) ||
        (item.po_date || '').toLowerCase().includes(q);
    });
  }

  const totalItems = list.length;
  const totalPages = Math.ceil(totalItems / SCRAP_PAGE_SIZE) || 1;
  if (scrapCurrentPage > totalPages) scrapCurrentPage = totalPages;
  if (scrapCurrentPage < 1) scrapCurrentPage = 1;

  const startIdx = (scrapCurrentPage - 1) * SCRAP_PAGE_SIZE;
  const endIdx = Math.min(startIdx + SCRAP_PAGE_SIZE, totalItems);
  const pagedList = list.slice(startIdx, endIdx);

  const sum = scrapCurrentData.summary;

  let html = `
    <!-- Top Summary Banner exactly matching Image 1 -->
    <div style="background:#f0fdf4; border:1px solid #bbf7d0; border-radius:8px; padding:12px 18px; margin-bottom:14px; box-shadow:0 1px 3px rgba(0,0,0,0.03); display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
      <div style="display:flex; align-items:center; gap:8px;">
        <span style="font-size:1.1rem; color:#15803d;">📊</span>
        <div>
          <span style="font-size:0.85rem; font-weight:700; color:#166534;">Consumption &amp; Scrap Recovery Totals</span>
          <span style="font-size:0.75rem; color:#4b5563; margin-left:6px;">(${totalItems} total records)</span>
        </div>
      </div>
      <div style="display:flex; align-items:center; gap:16px; flex-wrap:wrap; font-size:0.8rem;">
        <div><span style="color:#64748b;">SCRAP Sqmt:</span> <strong style="color:#0f172a;">${formatNumberWithCommas(sum.total_scrap_sqmt)}</strong></div>
        <div><span style="color:#64748b;">FOLD Sqmt:</span> <strong style="color:#0f172a;">${formatNumberWithCommas(sum.total_fold_sqmt)}</strong></div>
        <div><span style="color:#64748b;">FOLD Kg:</span> <strong style="color:#0f172a;">${formatNumberWithCommas(sum.total_fold_kg)}</strong></div>
        <div><span style="color:#64748b;">SCRAP Kg:</span> <strong style="color:#1e40af;">${formatNumberWithCommas(sum.total_generated_kg)}</strong></div>
        <div><span style="color:#64748b;">Act SCRAP Kg:</span> <strong style="color:#b45309; font-size:0.9rem;">${formatNumberWithCommas(sum.total_generated_kg)}</strong></div>
      </div>
    </div>

    <!-- Table Container -->
    <div class="table-container" style="background:#ffffff; border:1px solid #e2e8f0; border-radius:8px; overflow-x:auto; box-shadow:0 1px 3px rgba(0,0,0,0.04);">
      <table class="data-table" style="width:100%; border-collapse:collapse; font-size:0.8rem; text-align:left;">
        <thead>
          <!-- Top Row: Column Headers (Orange & Green Headers matching Image 1 & 2) -->
          <tr style="background:#1e293b; color:#ffffff; font-size:0.75rem; text-transform:uppercase; letter-spacing:0.04em;">
            <th style="padding:10px 12px; font-weight:700; width:46px; text-align:center;">SI NO</th>
            <th style="padding:10px 12px; font-weight:700; min-width:96px;">PO DATE</th>
            <th style="padding:10px 12px; font-weight:700; min-width:180px;">CUSTOMER NAME</th>
            <th style="padding:10px 12px; font-weight:700; min-width:240px;">PROJECT NAME</th>
            <th style="padding:10px 12px; font-weight:700; min-width:150px;">PRODUCT</th>
            <th style="padding:10px 12px; font-weight:700; min-width:130px;">RAW MATERIAL</th>
            <th style="padding:10px 12px; font-weight:700; text-align:right; min-width:90px; background:#f97316; color:#ffffff;">SCRAP Sqmt</th>
            <th style="padding:10px 12px; font-weight:700; text-align:right; min-width:90px; background:#ea580c; color:#ffffff;">FOLD Sqmt</th>
            <th style="padding:10px 12px; font-weight:700; text-align:right; min-width:110px; background:#c2410c; color:#ffffff;">CONSUMPTION</th>
            <th style="padding:10px 12px; font-weight:700; text-align:right; min-width:90px; background:#f97316; color:#ffffff;">FOLD Kg</th>
            <th style="padding:10px 12px; font-weight:700; text-align:right; min-width:90px; background:#ea580c; color:#ffffff;">SCRAP Kg</th>
            <th style="padding:10px 12px; font-weight:700; text-align:right; min-width:80px; background:#f97316; color:#ffffff;">SCRAP %</th>
            <th style="padding:10px 12px; font-weight:700; text-align:right; min-width:80px; background:#ea580c; color:#ffffff;">FOLD %</th>
            <th style="padding:10px 12px; font-weight:700; text-align:right; min-width:96px; background:#16a34a; color:#ffffff;">USED SCR Kg</th>
            <th style="padding:10px 12px; font-weight:700; text-align:right; min-width:105px; background:#ea580c; color:#ffffff;">Act SCRAP Kg</th>
          </tr>

          <!-- Summary Values Row (Directly Below Headers matching Image 1) -->
          <tr style="background:#e0f2fe; color:#0369a1; font-weight:800; font-size:0.82rem; border-bottom:2px solid #93c5fd;">
            <td colspan="6" style="padding:8px 12px; text-align:right; text-transform:uppercase; font-size:0.75rem; letter-spacing:0.04em;">Summary Totals</td>
            <td style="padding:8px 12px; text-align:right;">${formatNumberWithCommas(sum.total_scrap_sqmt, 1)}</td>
            <td style="padding:8px 12px; text-align:right;">${formatNumberWithCommas(sum.total_fold_sqmt, 1)}</td>
            <td style="padding:8px 12px; text-align:right;">—</td>
            <td style="padding:8px 12px; text-align:right;">${formatNumberWithCommas(sum.total_fold_kg, 1)}</td>
            <td style="padding:8px 12px; text-align:right;">${formatNumberWithCommas(sum.total_generated_kg, 1)}</td>
            <td style="padding:8px 12px; text-align:right;">${sum.avg_scrap_pct}%</td>
            <td style="padding:8px 12px; text-align:right;">${sum.avg_fold_pct}%</td>
            <td style="padding:8px 12px; text-align:right;">0</td>
            <td style="padding:8px 12px; text-align:right; color:#b45309; font-size:0.9rem;">${formatNumberWithCommas(sum.total_generated_kg, 1)}</td>
          </tr>
        </thead>
        <tbody>
  `;

  if (pagedList.length === 0) {
    html += `
      <tr>
        <td colspan="15" style="text-align:center; padding:36px; color:#64748b;">
          <div style="font-size:1.5rem; margin-bottom:6px;">📦</div>
          No scrap consumption records found matching the current search / filters.
        </td>
      </tr>
    `;
  } else {
    pagedList.forEach((row, i) => {
      const idx = startIdx + i + 1;
      const isAlt = (i % 2 === 1);
      const bg = isAlt ? '#f8fafc' : '#ffffff';

      html += `
        <tr style="background:${bg}; border-bottom:1px solid #f1f5f9; transition:background 0.15s ease;" onmouseover="this.style.background='#f1f5f9'" onmouseout="this.style.background='${bg}'">
          <td style="padding:8px 12px; text-align:center; color:#64748b; font-weight:600;">${idx}</td>
          <td style="padding:8px 12px; white-space:nowrap; color:#475569;">${formatDisplayDate(row.po_date || row.date)}</td>
          <td style="padding:8px 12px; font-weight:600; color:#0f172a;">${escapeHtml(row.customer_name || '—')}</td>
          <td style="padding:8px 12px; color:#1e293b; font-weight:500;">${escapeHtml(row.project_name || '—')}</td>
          <td style="padding:8px 12px; color:#475569;">${escapeHtml(row.product || '—')}</td>
          <td style="padding:8px 12px;"><span class="badge" style="background:#e0e7ff; color:#3730a3; font-size:0.72rem;">${escapeHtml(row.raw_material || '—')}</span></td>
          <td style="padding:8px 12px; text-align:right; font-weight:600; color:#ea580c;">${row.scrap_sqmt !== null && row.scrap_sqmt !== undefined ? Number(row.scrap_sqmt).toFixed(1) : '—'}</td>
          <td style="padding:8px 12px; text-align:right; color:#475569;">${row.fold_sqmt !== null && row.fold_sqmt !== undefined ? Number(row.fold_sqmt).toFixed(1) : '—'}</td>
          <td style="padding:8px 12px; text-align:right; color:#475569; font-weight:500;">${row.consumption !== null && row.consumption !== undefined ? Number(row.consumption).toFixed(1) : '—'}</td>
          <td style="padding:8px 12px; text-align:right; color:#475569;">${row.fold_kg !== null && row.fold_kg !== undefined ? Number(row.fold_kg).toFixed(1) : '—'}</td>
          <td style="padding:8px 12px; text-align:right; font-weight:700; color:#1e40af;">${row.scrap_kg !== null && row.scrap_kg !== undefined ? Number(row.scrap_kg).toFixed(1) : '—'}</td>
          <td style="padding:8px 12px; text-align:right; color:#475569;">${row.scrap_pct !== null && row.scrap_pct !== undefined ? Number(row.scrap_pct).toFixed(1) : '—'}</td>
          <td style="padding:8px 12px; text-align:right; color:#475569;">${row.fold_pct !== null && row.fold_pct !== undefined ? Number(row.fold_pct).toFixed(1) : '—'}</td>
          <td style="padding:8px 12px; text-align:right; color:#15803d; font-weight:600;">${row.used_scr_kg ? Number(row.used_scr_kg).toFixed(1) : '—'}</td>
          <td style="padding:8px 12px; text-align:right; font-weight:800; color:#b45309; background:rgba(245,158,11,0.06);">${row.act_scrap_kg !== null && row.act_scrap_kg !== undefined ? Number(row.act_scrap_kg).toFixed(1) : '—'}</td>
        </tr>
      `;
    });
  }

  html += `
        </tbody>
      </table>
    </div>

    <!-- Pagination Footer -->
    <div style="display:flex; justify-content:space-between; align-items:center; margin-top:14px; flex-wrap:wrap; gap:10px; font-size:0.8rem; color:#64748b;">
      <div>Showing ${totalItems > 0 ? startIdx + 1 : 0} to ${endIdx} of ${totalItems} records</div>
      <div style="display:flex; align-items:center; gap:6px;">
        <button class="btn btn-outline btn-sm" id="btn-scrap-prev" ${scrapCurrentPage <= 1 ? 'disabled' : ''} style="padding:4px 10px; cursor:pointer;">&larr; Prev</button>
        <span style="font-weight:700; color:#0f172a; padding:0 8px;">Page ${scrapCurrentPage} of ${totalPages}</span>
        <button class="btn btn-outline btn-sm" id="btn-scrap-next" ${scrapCurrentPage >= totalPages ? 'disabled' : ''} style="padding:4px 10px; cursor:pointer;">Next &rarr;</button>
      </div>
    </div>
  `;

  container.innerHTML = html;

  // Pagination click handlers
  const prevBtn = document.getElementById('btn-scrap-prev');
  const nextBtn = document.getElementById('btn-scrap-next');
  if (prevBtn) {
    prevBtn.addEventListener('click', () => {
      if (scrapCurrentPage > 1) {
        scrapCurrentPage--;
        renderScrapDetailsView(container);
      }
    });
  }
  if (nextBtn) {
    nextBtn.addEventListener('click', () => {
      if (scrapCurrentPage < totalPages) {
        scrapCurrentPage++;
        renderScrapDetailsView(container);
      }
    });
  }
}

// ─── 2. Scrap Sales / Outflow Ledger Table ──────────────────────────────────────
function renderScrapSalesView(container) {
  let list = scrapCurrentData.scrap_sales || [];

  if (scrapSearchQuery) {
    list = list.filter(item => {
      const q = scrapSearchQuery;
      return (item.buyer_name || '').toLowerCase().includes(q) ||
        (item.month || '').toLowerCase().includes(q) ||
        (item.date || '').toLowerCase().includes(q) ||
        (item.vehicle_no || '').toLowerCase().includes(q);
    });
  }

  const sum = scrapCurrentData.summary;

  let html = `
    <!-- Top Sales Summary Banner -->
    <div style="background:#ecfdf5; border:1px solid #a7f3d0; border-radius:8px; padding:12px 18px; margin-bottom:14px; box-shadow:0 1px 3px rgba(0,0,0,0.03); display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
      <div style="display:flex; align-items:center; gap:8px;">
        <span style="font-size:1.1rem; color:#059669;">💰</span>
        <div>
          <span style="font-size:0.85rem; font-weight:700; color:#065f46;">Scrap Sales Outflow &amp; Dispatches</span>
          <span style="font-size:0.75rem; color:#4b5563; margin-left:6px;">(${list.length} sale transactions recorded)</span>
        </div>
      </div>
      <div style="display:flex; align-items:center; gap:16px; flex-wrap:wrap; font-size:0.8rem;">
        <div><span style="color:#64748b;">Total Sold Qty:</span> <strong style="color:#059669; font-size:0.92rem;">${formatNumberWithCommas(sum.total_sold_kg)} Kg</strong></div>
        <div><span style="color:#64748b;">Current Stock Balance:</span> <strong style="color:#b45309; font-size:0.92rem;">${formatNumberWithCommas(sum.balance_kg)} Kg</strong></div>
      </div>
    </div>

    <!-- Sales Table -->
    <div class="table-container" style="background:#ffffff; border:1px solid #e2e8f0; border-radius:8px; overflow-x:auto; box-shadow:0 1px 3px rgba(0,0,0,0.04);">
      <table class="data-table" style="width:100%; border-collapse:collapse; font-size:0.8rem; text-align:left;">
        <thead>
          <tr style="background:#1e293b; color:#ffffff; font-size:0.75rem; text-transform:uppercase; letter-spacing:0.04em;">
            <th style="padding:10px 12px; font-weight:700; width:50px; text-align:center;">SI NO</th>
            <th style="padding:10px 12px; font-weight:700; min-width:100px;">DATE</th>
            <th style="padding:10px 12px; font-weight:700; min-width:90px;">MONTH</th>
            <th style="padding:10px 12px; font-weight:700; text-align:right; min-width:120px; background:#059669; color:#ffffff;">SOLD QTY</th>
            <th style="padding:10px 12px; font-weight:700; min-width:70px; text-align:center;">UNIT</th>
            <th style="padding:10px 12px; font-weight:700; min-width:180px;">BUYER / MERCHANT</th>
            <th style="padding:10px 12px; font-weight:700; text-align:right; min-width:100px;">RATE (₹/Kg)</th>
            <th style="padding:10px 12px; font-weight:700; text-align:right; min-width:120px;">TOTAL AMOUNT (₹)</th>
            <th style="padding:10px 12px; font-weight:700; text-align:right; min-width:130px; background:#d97706; color:#ffffff;">BALANCE (Kg)</th>
            <th style="padding:10px 12px; font-weight:700; text-align:center; width:90px;">ACTIONS</th>
          </tr>
        </thead>
        <tbody>
  `;

  if (list.length === 0) {
    html += `
      <tr>
        <td colspan="10" style="text-align:center; padding:36px; color:#64748b;">
          <div style="font-size:1.5rem; margin-bottom:6px;">🚚</div>
          No scrap sales recorded for the selected period.
        </td>
      </tr>
    `;
  } else {
    list.forEach((sale, i) => {
      const idx = i + 1;
      const isAlt = (i % 2 === 1);
      const bg = isAlt ? '#f8fafc' : '#ffffff';

      html += `
        <tr style="background:${bg}; border-bottom:1px solid #f1f5f9; transition:background 0.15s ease;" onmouseover="this.style.background='#f1f5f9'" onmouseout="this.style.background='${bg}'">
          <td style="padding:10px 12px; text-align:center; color:#64748b; font-weight:600;">${idx}</td>
          <td style="padding:10px 12px; white-space:nowrap; font-weight:600; color:#0f172a;">${formatDisplayDate(sale.date)}</td>
          <td style="padding:10px 12px; color:#475569;">${escapeHtml(sale.month || '—')}</td>
          <td style="padding:10px 12px; text-align:right; font-weight:800; color:#059669; font-size:0.88rem;">
            ${formatNumberWithCommas(sale.sold_qty)}
          </td>
          <td style="padding:10px 12px; text-align:center;"><span class="badge" style="background:#ecfdf5; color:#065f46; font-size:0.72rem;">${sale.unit || "Kg's"}</span></td>
          <td style="padding:10px 12px; font-weight:600; color:#1e293b;">
            ${escapeHtml(sale.buyer_name || '—')}
            ${sale.vehicle_no ? `<div style="font-size:0.72rem; color:#64748b; font-weight:400;">🚛 ${escapeHtml(sale.vehicle_no)}</div>` : ''}
          </td>
          <td style="padding:10px 12px; text-align:right; color:#475569;">${sale.rate_per_kg ? `₹ ${sale.rate_per_kg}` : '—'}</td>
          <td style="padding:10px 12px; text-align:right; font-weight:700; color:#0f172a;">${sale.total_amount ? `₹ ${formatNumberWithCommas(sale.total_amount)}` : '—'}</td>
          <td style="padding:10px 12px; text-align:right; font-weight:800; color:#b45309; background:rgba(245,158,11,0.06); font-size:0.88rem;">
            ${sale.balance_qty !== null && sale.balance_qty !== undefined ? formatNumberWithCommas(sale.balance_qty) : '—'}
          </td>
          <td style="padding:10px 12px; text-align:center;">
            ${sale.source !== 'initial_sheet' ? `
              <button class="btn btn-outline btn-sm delete-scrap-sale-btn" data-id="${sale.id}" title="Delete Sale Record" style="padding:2px 8px; font-size:0.72rem; color:#ef4444; border-color:#fca5a5; cursor:pointer;">
                🗑️
              </button>
            ` : `<span style="font-size:0.7rem; color:#94a3b8;">Initial</span>`}
          </td>
        </tr>
      `;
    });
  }

  html += `
        </tbody>
      </table>
    </div>
  `;

  container.innerHTML = html;

  // Delete sale handlers
  container.querySelectorAll('.delete-scrap-sale-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.id;
      if (!confirm('Are you sure you want to delete this scrap sale entry?')) return;

      try {
        const res = await apiFetch(`/scrap/sale/${id}`, { method: 'DELETE' });
        if (!res || !res.ok) throw new Error('Failed to delete scrap sale');
        showToast('Scrap sale entry deleted', 'success');
        const branch = (currentBranch || 'maalur').toLowerCase();
        await loadScrapData(branch);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function formatNumberWithCommas(val, decimals = 2) {
  if (val === null || val === undefined || isNaN(val)) return '0.00';
  const num = Number(val);
  return num.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  });
}

function formatDisplayDate(dateStr) {
  if (!dateStr) return '—';
  if (typeof dateStr === 'string' && dateStr.includes('-')) {
    const parts = dateStr.split('-');
    if (parts.length === 3) {
      return `${parts[2]}/${parts[1]}/${parts[0]}`;
    }
  }
  return dateStr;
}
