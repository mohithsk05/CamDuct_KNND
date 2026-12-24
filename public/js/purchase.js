/**
 * purchase.js — Purchase Department logic (Tab switching, IGR, BPR & Abstract modules)
 * Includes 48-hour edit window control, locked entries handling, Admin unlock requests, and real-time sync.
 */

let currentUser = null;
let currentBranch = 'maalur';
let activeMainTab = 'po';
let activePOSubTab = 'raw_materials';
let currentAddPOCategory = 'raw_materials';
let activeSubTab = 'igr';
let activeMaterialsSubTab = 'raw_materials';
let activeAttendanceSubTab = 'staff';
let currentAttendanceRecords = [];
let purchaseTabHistory = [];

function recordPurchaseTabHistory(mTab, pSub, iSub, matSub) {
  const m = mTab || activeMainTab;
  const p = pSub || activePOSubTab;
  const i = iSub || activeSubTab;
  const mat = matSub || activeMaterialsSubTab;
  const last = purchaseTabHistory[purchaseTabHistory.length - 1];
  if (!last || last.mainTab !== m || last.poSub !== p || last.invSub !== i || last.matSub !== mat) {
    purchaseTabHistory.push({ mainTab: m, poSub: p, invSub: i, matSub: mat });
  }
}

function syncPurchaseURLState(options = {}) {
  try {
    const url = new URL(window.location.href);
    if (currentBranch) {
      url.searchParams.set('branch', currentBranch);
    }
    url.searchParams.set('tab', activeMainTab);
    if (activeMainTab === 'po') {
      url.searchParams.set('subtab', activePOSubTab);
    } else if (activeMainTab === 'inventory') {
      url.searchParams.set('subtab', activeSubTab);
    } else if (activeMainTab === 'materials') {
      url.searchParams.set('subtab', activeMaterialsSubTab);
    } else {
      url.searchParams.delete('subtab');
    }

    sessionStorage.setItem('purchase_active_tab', activeMainTab);
    sessionStorage.setItem('purchase_active_po_subtab', activePOSubTab);
    sessionStorage.setItem('purchase_active_inventory_subtab', activeSubTab);
    sessionStorage.setItem('purchase_active_materials_subtab', activeMaterialsSubTab);
    sessionStorage.setItem('active_branch', currentBranch);

    localStorage.setItem('purchase_active_tab', activeMainTab);
    localStorage.setItem('purchase_active_po_subtab', activePOSubTab);
    localStorage.setItem('purchase_active_inventory_subtab', activeSubTab);
    localStorage.setItem('purchase_active_materials_subtab', activeMaterialsSubTab);
    localStorage.setItem('active_branch', currentBranch);

    const targetUrl = url.toString();
    const shouldPush = options.pushHistory === true && targetUrl !== window.location.href;

    const currentSubTab = activeMainTab === 'po' ? activePOSubTab : (activeMainTab === 'materials' ? activeMaterialsSubTab : activeSubTab);
    if (shouldPush) {
      window.history.pushState({
        tab: activeMainTab,
        subtab: currentSubTab,
        branch: currentBranch
      }, '', targetUrl);
    } else {
      window.history.replaceState({
        tab: activeMainTab,
        subtab: currentSubTab,
        branch: currentBranch
      }, '', targetUrl);
    }
  } catch (e) {
    // ignore
  }
}

let currentPOEntries = [];
let currentWOEntries = [];
let currentIGREntries = [];
let currentBPREntries = [];
let currentPOStatusFilter = 'all'; // all, approved, rejected
let currentWOStatusFilter = 'all'; // all, approved, rejected
let editingPOId = null;
let editingWOId = null;
let editingIGRId = null;
let editingBPRId = null;

const PURCHASE_PAGE_SIZE = 50;
let poCurrentPage = 1;
let woCurrentPage = 1;
let igrCurrentPage = 1;
let bprCurrentPage = 1;
let lowStockCurrentPage = 1;
let rawMaterialsCurrentPage = 1;
let consumablesCurrentPage = 1;
let electricCurrentPage = 1;
let toolsCurrentPage = 1;
let enquiriesCurrentPage = 1;

function renderGenericPagination({
  containerIds = [],
  currentPage = 1,
  totalItems = 0,
  pageSize = PURCHASE_PAGE_SIZE,
  onPageChange = (newPage) => {}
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

const EDIT_WINDOW_MS = 48 * 60 * 60 * 1000; // 48 hours in milliseconds

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

const PREDEFINED_MAKES = [
  "JSW", "AMNS", "Uttam", "TATA", "XLPE", "Neoprene", "Urja", "K Flex",
  "Thermobreak", "Supreme", "Airofoam", "Armaflex", "Armasound", "Aerocell",
  "Superlon", "Boss GP 122", "Sealant Tube", "Paramount"
];

const PREDEFINED_RAW_MATERIALS = [
  "120gsm 26G",
  "120gsm 24G",
  "120gsm 22G",
  "120gsm 20G",
  "120gsm 18G",
  "120gsm 16G",
  "180gsm 26G",
  "180gsm 24G",
  "180gsm 22G",
  "180gsm 20G",
  "180gsm 18G",
  "180gsm 16G",
  "275gsm 26G",
  "275gsm 24G",
  "275gsm 22G",
  "275gsm 20G",
  "275gsm 18G",
  "275gsm 16G",
  "120gsm Slit 26G",
  "120gsm Slit 24G",
  "120gsm Slit 22G",
  "120gsm Slit 20G",
  "120gsm Slit 18G",
  "H Bracket",
  "Neoprene Gasket",
  "XLPE Gasket",
  "Cleats",
  "Corner 32mm",
  "Sealant Tube",
  "Silicon Tube",
  "Alu. 0.8mm",
  "Alu. 1mm",
  "Alu. 1.2mm",
  "SS 22G",
  "SS 20G",
  "SS 18G",
  "SS 16G",
  "Insu Kflex Thermal 6mm",
  "Insu Kflex Thermal 9mm",
  "Insu Kflex Thermal 13mm",
  "Insu Kflex Thermal 16mm",
  "Insu Kflex Thermal 19mm",
  "Insu Kflex Thermal 25mm",
  "Insu Kflex Thermal 32mm",
  "Insu Kflex Thermal 6mm Al. Foil",
  "Insu Kflex Thermal 9mm Al. Foil",
  "Insu Kflex Thermal 13mm Al. Foil",
  "Insu Kflex Thermal 16mm Al. Foil",
  "Insu Kflex Thermal 19mm Al. Foil",
  "Insu Kflex Thermal 25mm Al. Foil",
  "Insu Kflex Thermal 32mm Al. Foil",
  "Insu Kflex Thermal 6mm (Clad Grey)",
  "Insu Kflex Thermal 9mm (Clad Grey)",
  "Insu Kflex Thermal 13mm (Clad Grey)",
  "Insu Kflex Thermal 16mm (Clad Grey)",
  "Insu Kflex Thermal 19mm (Clad Grey)",
  "Insu Kflex Thermal 25mm (Clad Grey)",
  "Insu Kflex Thermal 32mm (Clad Grey)",
  "Insu Kflex Thermal 6mm (IC-Clad Black)",
  "Insu Kflex Thermal 9mm (IC-Clad Black)",
  "Insu Kflex Thermal 13mm (IC-Clad Black)",
  "Insu Kflex Thermal 16mm (IC-Clad Black)",
  "Insu Kflex Thermal 19mm (IC-Clad Black)",
  "Insu Kflex Thermal 25mm (IC-Clad Black)",
  "Insu Kflex Thermal 32mm (IC-Clad Black)",
  "Insu Kflex 6mm Acou.",
  "Insu Kflex 10mm Acou.",
  "Insu Kflex 15mm Acou.",
  "Insu Kflex Thermal 25mm Acou.",
  "Insu Superlon Thermal 6mm",
  "Insu Superlon Thermal 9mm",
  "Insu Superlon Thermal 13mm",
  "Insu Superlon Thermal 16mm",
  "Insu Superlon Thermal 19mm",
  "Insu Superlon Thermal 25mm",
  "Insu Superlon Thermal 32mm",
  "Insu Superlon Thermal 6mm Al. Foil",
  "Insu Superlon Thermal 9mm Al. Foil",
  "Insu Superlon Thermal 13mm Al. Foil",
  "Insu Superlon Thermal 16mm Al. Foil",
  "Insu Superlon Thermal 19mm Al. Foil",
  "Insu Superlon Thermal 25mm Al. Foil",
  "Insu Superlon Thermal 32mm Al. Foil",
  "Insu Supreme Thermal 9mm",
  "Insu Supreme Thermal 13mm",
  "Insu Supreme Thermal 16mm",
  "Insu Supreme Thermal 19mm",
  "Insu Supreme Thermal 25mm",
  "Insu Supreme Thermal 13mm Al. Foil",
  "Insu Supreme Thermal 19mm Al. Foil",
  "Insu Supreme Thermal 25mm Al. Foil",
  "Insu Supreme 15mm Acou.",
  "Insu TB Thermal 9mm Al. Foil",
  "Insu TB Acou 10mm Al. Foil",
  "Insu TB Thermal 13mm Al. Foil",
  "Insu TB Acou 15mm Al. Foil",
  "Insu TB Thermal 19mm Al. Foil",
  "Insu TB Thermal 25mm Al. Foil",
  "Insu TB Thermal 30mm Al. Foil",
  "Insu Airofoam Thermal 13mm Al. Foil",
  "Insu Airofoam Thermal 16mm Al. Foil",
  "Insu Airofoam Thermal 19mm Al. Foil",
  "Insu Armaflex Thermal 6mm",
  "Insu Armaflex Thermal 9mm",
  "Insu Armaflex Thermal 13mm",
  "Insu Armaflex Thermal 6mm Al. Foil",
  "Insu Armaflex Thermal 9mm Al. Foil",
  "Insu Armaflex Thermal 19mm Al. Foil",
  "Insu Armasound Acou. 10mm",
  "Insu Armasound Acou. 15mm",
  "Insu Armasound Acou. 25mm",
  "Insu Aerocell Thermal 9mm",
  "Insu Aerocell Thermal 13mm",
  "Insu Aerocell Thermal 19mm",
  "Insu Aerocell Thermal 13mm (GC-CLOTH)",
  "Insu Aerocell Acou. 10mm",
  "Insu Aerocell Acou. 15mm",
  "MS Angle 25x25x5mm",
  "MS Angle 30x30x3mm",
  "MS Angle 32x32x3mm",
  "MS Angle 35x35x5mm",
  "MS Angle 40x40x5mm",
  "MS Angle 25x25x3mm",
  "MS Angle 37x37x3mm",
  "Corner 25mm",
  "Insu Armaflex Thermal 13mm Al. Foil",
  "Insu Superlon Acou. 16mm",
  "Insu Superlon Acou. 19mm",
  "Sealant Bucket",
  "Tape THBR 50mm x 50Mtr Alumn",
  "Stretch Film",
  "Bubble Wrap",
  "Gasket XLPE 10mm",
  "Insu Aerocell Thermal 32mm (GC-CLOTH)",
  "12 mm JTR",
  "10 mm JTR",
  "8 mm JTR",
  "Insu Paramount Thermal 13mm Al. Foil",
  "Insu Paramount Acou 10mm Al. Foil",
  "C Clamp",
  "Insu Armaflex Thermal 25mm",
  "Insu Armaflex Thermal 25mm Al. Foil",
  "Insu Thermal Tape",
  "Insu Thermal IC Clad Tape",
  "Insu TB Acou 24mm Al. Foil",
  "Plain Corner",
  "Insu Supreme 10mm Acou.",
  "PIR 20mm",
  "PIR 30mm",
  "Bright Rod 10mm",
  "Bright Rod 8mm",
  "VCD Handle 20g",
  "Gear 150 Dia",
  "Inner Bush",
  "Outer Bush",
  "Insu Aerocell Thermal 16mm",
  "Alu. Rod 10mm",
  "Alu. Tape",
  "120gsm Slit 16G",
  "180gsm Slit 26G",
  "180gsm Slit 24G",
  "180gsm Slit 22G",
  "180gsm Slit 20G",
  "180gsm Slit 18G",
  "180gsm Slit 16G",
  "275gsm Slit 26G",
  "275gsm Slit 24G",
  "275gsm Slit 22G",
  "275gsm Slit 20G",
  "275gsm Slit 18G",
  "275gsm Slit 16G",
  "120gsm 26G 1220 Coil mm",
  "120gsm 26G 1250 Coil mm",
  "120gsm 26G 1500 Coil mm",
  "120gsm 24G 1220 Coil mm",
  "120gsm 24G 1250 Coil mm",
  "120gsm 24G 1500 Coil mm",
  "120gsm 22G 1220 Coil mm",
  "120gsm 22G 1250 Coil mm",
  "120gsm 22G 1500 Coil mm",
  "120gsm 20G 1220 Coil mm",
  "120gsm 20G 1250 Coil mm",
  "120gsm 20G 1500 Coil mm",
  "120gsm 18G 1220 Coil mm",
  "120gsm 18G 1250 Coil mm",
  "120gsm 18G 1500 Coil mm",
  "120gsm 16G 1220 Coil mm",
  "120gsm 16G 1250 Coil mm",
  "120gsm 16G 1500 Coil mm",
  "180gsm 26G 1220 Coil mm",
  "180gsm 26G 1250 Coil mm",
  "180gsm 26G 1500 Coil mm",
  "180gsm 24G 1220 Coil mm",
  "180gsm 24G 1250 Coil mm",
  "180gsm 24G 1500 Coil mm",
  "180gsm 22G 1220 Coil mm",
  "180gsm 22G 1250 Coil mm",
  "180gsm 22G 1500 Coil mm",
  "180gsm 20G 1220 Coil mm",
  "180gsm 20G 1250 Coil mm",
  "180gsm 20G 1500 Coil mm",
  "180gsm 18G 1220 Coil mm",
  "180gsm 18G 1250 Coil mm",
  "180gsm 18G 1500 Coil mm",
  "180gsm 16G 1220 Coil mm",
  "180gsm 16G 1250 Coil mm",
  "180gsm 16G 1500 Coil mm",
  "275gsm 26G 1220 Coil mm",
  "275gsm 26G 1250 Coil mm",
  "275gsm 26G 1500 Coil mm",
  "275gsm 24G 1220 Coil mm",
  "275gsm 24G 1250 Coil mm",
  "275gsm 24G 1500 Coil mm",
  "275gsm 22G 1220 Coil mm",
  "275gsm 22G 1250 Coil mm",
  "275gsm 22G 1500 Coil mm",
  "275gsm 20G 1220 Coil mm",
  "275gsm 20G 1250 Coil mm",
  "275gsm 20G 1500 Coil mm",
  "275gsm 18G 1220 Coil mm",
  "275gsm 18G 1250 Coil mm",
  "275gsm 18G 1500 Coil mm",
  "275gsm 16G 1220 Coil mm",
  "275gsm 16G 1250 Coil mm",
  "275gsm 16G 1500 Coil mm",
  "120gsm Slit 26G 100 Slit mm",
  "120gsm Slit 26G 100mm",
  "120gsm Slit 26G 120 Slit mm",
  "120gsm Slit 26G 120mm",
  "120gsm Slit 26G 137 Slit mm",
  "120gsm Slit 26G 137mm",
  "120gsm Slit 26G 300 Slit mm",
  "120gsm Slit 26G 300mm",
  "120gsm Slit 26G 600 Slit mm",
  "120gsm Slit 26G 600mm",
  "120gsm Slit 24G 100 Slit mm",
  "120gsm Slit 24G 100mm",
  "120gsm Slit 24G 120 Slit mm",
  "120gsm Slit 24G 120mm",
  "120gsm Slit 24G 137 Slit mm",
  "120gsm Slit 24G 137mm",
  "120gsm Slit 24G 300 Slit mm",
  "120gsm Slit 24G 300mm",
  "120gsm Slit 24G 600 Slit mm",
  "120gsm Slit 24G 600mm",
  "120gsm Slit 22G 100 Slit mm",
  "120gsm Slit 22G 100mm",
  "120gsm Slit 22G 120 Slit mm",
  "120gsm Slit 22G 120mm",
  "120gsm Slit 22G 137 Slit mm",
  "120gsm Slit 22G 137mm",
  "120gsm Slit 22G 300 Slit mm",
  "120gsm Slit 22G 300mm",
  "120gsm Slit 22G 600 Slit mm",
  "120gsm Slit 22G 600mm",
  "120gsm Slit 20G 100 Slit mm",
  "120gsm Slit 20G 100mm",
  "120gsm Slit 20G 120 Slit mm",
  "120gsm Slit 20G 120mm",
  "120gsm Slit 20G 137 Slit mm",
  "120gsm Slit 20G 137mm",
  "120gsm Slit 20G 300 Slit mm",
  "120gsm Slit 20G 300mm",
  "120gsm Slit 20G 600 Slit mm",
  "120gsm Slit 20G 600mm",
  "120gsm Slit 18G 100 Slit mm",
  "120gsm Slit 18G 100mm",
  "120gsm Slit 18G 120 Slit mm",
  "120gsm Slit 18G 120mm",
  "120gsm Slit 18G 137 Slit mm",
  "120gsm Slit 18G 137mm",
  "120gsm Slit 18G 300 Slit mm",
  "120gsm Slit 18G 300mm",
  "120gsm Slit 18G 600 Slit mm",
  "120gsm Slit 18G 600mm",
  "120gsm Slit 16G 100 Slit mm",
  "120gsm Slit 16G 100mm",
  "120gsm Slit 16G 120 Slit mm",
  "120gsm Slit 16G 120mm",
  "120gsm Slit 16G 137 Slit mm",
  "120gsm Slit 16G 137mm",
  "120gsm Slit 16G 300 Slit mm",
  "120gsm Slit 16G 300mm",
  "120gsm Slit 16G 600 Slit mm",
  "120gsm Slit 16G 600mm",
  "180gsm Slit 26G 100 Slit mm",
  "180gsm Slit 26G 100mm",
  "180gsm Slit 26G 120 Slit mm",
  "180gsm Slit 26G 120mm",
  "180gsm Slit 26G 137 Slit mm",
  "180gsm Slit 26G 137mm",
  "180gsm Slit 26G 300 Slit mm",
  "180gsm Slit 26G 300mm",
  "180gsm Slit 26G 600 Slit mm",
  "180gsm Slit 26G 600mm",
  "180gsm Slit 24G 100 Slit mm",
  "180gsm Slit 24G 100mm",
  "180gsm Slit 24G 120 Slit mm",
  "180gsm Slit 24G 120mm",
  "180gsm Slit 24G 137 Slit mm",
  "180gsm Slit 24G 137mm",
  "180gsm Slit 24G 300 Slit mm",
  "180gsm Slit 24G 300mm",
  "180gsm Slit 24G 600 Slit mm",
  "180gsm Slit 24G 600mm",
  "180gsm Slit 22G 100 Slit mm",
  "180gsm Slit 22G 100mm",
  "180gsm Slit 22G 120 Slit mm",
  "180gsm Slit 22G 120mm",
  "180gsm Slit 22G 137 Slit mm",
  "180gsm Slit 22G 137mm",
  "180gsm Slit 22G 300 Slit mm",
  "180gsm Slit 22G 300mm",
  "180gsm Slit 22G 600 Slit mm",
  "180gsm Slit 22G 600mm",
  "180gsm Slit 20G 100 Slit mm",
  "180gsm Slit 20G 100mm",
  "180gsm Slit 20G 120 Slit mm",
  "180gsm Slit 20G 120mm",
  "180gsm Slit 20G 137 Slit mm",
  "180gsm Slit 20G 137mm",
  "180gsm Slit 20G 300 Slit mm",
  "180gsm Slit 20G 300mm",
  "180gsm Slit 20G 600 Slit mm",
  "180gsm Slit 20G 600mm",
  "180gsm Slit 18G 100 Slit mm",
  "180gsm Slit 18G 100mm",
  "180gsm Slit 18G 120 Slit mm",
  "180gsm Slit 18G 120mm",
  "180gsm Slit 18G 137 Slit mm",
  "180gsm Slit 18G 137mm",
  "180gsm Slit 18G 300 Slit mm",
  "180gsm Slit 18G 300mm",
  "180gsm Slit 18G 600 Slit mm",
  "180gsm Slit 18G 600mm",
  "180gsm Slit 16G 100 Slit mm",
  "180gsm Slit 16G 100mm",
  "180gsm Slit 16G 120 Slit mm",
  "180gsm Slit 16G 120mm",
  "180gsm Slit 16G 137 Slit mm",
  "180gsm Slit 16G 137mm",
  "180gsm Slit 16G 300 Slit mm",
  "180gsm Slit 16G 300mm",
  "180gsm Slit 16G 600 Slit mm",
  "180gsm Slit 16G 600mm",
  "275gsm Slit 26G 100 Slit mm",
  "275gsm Slit 26G 100mm",
  "275gsm Slit 26G 120 Slit mm",
  "275gsm Slit 26G 120mm",
  "275gsm Slit 26G 137 Slit mm",
  "275gsm Slit 26G 137mm",
  "275gsm Slit 26G 300 Slit mm",
  "275gsm Slit 26G 300mm",
  "275gsm Slit 26G 600 Slit mm",
  "275gsm Slit 26G 600mm",
  "275gsm Slit 24G 100 Slit mm",
  "275gsm Slit 24G 100mm",
  "275gsm Slit 24G 120 Slit mm",
  "275gsm Slit 24G 120mm",
  "275gsm Slit 24G 137 Slit mm",
  "275gsm Slit 24G 137mm",
  "275gsm Slit 24G 300 Slit mm",
  "275gsm Slit 24G 300mm",
  "275gsm Slit 24G 600 Slit mm",
  "275gsm Slit 24G 600mm",
  "275gsm Slit 22G 100 Slit mm",
  "275gsm Slit 22G 100mm",
  "275gsm Slit 22G 120 Slit mm",
  "275gsm Slit 22G 120mm",
  "275gsm Slit 22G 137 Slit mm",
  "275gsm Slit 22G 137mm",
  "275gsm Slit 22G 300 Slit mm",
  "275gsm Slit 22G 300mm",
  "275gsm Slit 22G 600 Slit mm",
  "275gsm Slit 22G 600mm",
  "275gsm Slit 20G 100 Slit mm",
  "275gsm Slit 20G 100mm",
  "275gsm Slit 20G 120 Slit mm",
  "275gsm Slit 20G 120mm",
  "275gsm Slit 20G 137 Slit mm",
  "275gsm Slit 20G 137mm",
  "275gsm Slit 20G 300 Slit mm",
  "275gsm Slit 20G 300mm",
  "275gsm Slit 20G 600 Slit mm",
  "275gsm Slit 20G 600mm",
  "275gsm Slit 18G 100 Slit mm",
  "275gsm Slit 18G 100mm",
  "275gsm Slit 18G 120 Slit mm",
  "275gsm Slit 18G 120mm",
  "275gsm Slit 18G 137 Slit mm",
  "275gsm Slit 18G 137mm",
  "275gsm Slit 18G 300 Slit mm",
  "275gsm Slit 18G 300mm",
  "275gsm Slit 18G 600 Slit mm",
  "275gsm Slit 18G 600mm",
  "275gsm Slit 16G 100 Slit mm",
  "275gsm Slit 16G 100mm",
  "275gsm Slit 16G 120 Slit mm",
  "275gsm Slit 16G 120mm",
  "275gsm Slit 16G 137 Slit mm",
  "275gsm Slit 16G 137mm",
  "275gsm Slit 16G 300 Slit mm",
  "275gsm Slit 16G 300mm",
  "275gsm Slit 16G 600 Slit mm",
  "275gsm Slit 16G 600mm"
];

const PREDEFINED_SUPPLIERS = [
  "AD-ART & Press Fabs",
  "Aloukik Agencies",
  "Amba Aluminium Pvt Ltd",
  "Ananth Technodes",
  "Asta Engineering Solutions",
  "AVK Industrial Supplies",
  "BIG C Technologies Pvt Ltd",
  "Blue Volt Services",
  "Cauvery Petrochemicals Pvt. Ltd",
  "D G Faabs (P) Ltd",
  "HAFA Hoists Pvt Ltd",
  "Hardware Junction",
  "Harsh Enterprises",
  "HR PRECISIONS",
  "Hydro Ion Pure Systems",
  "Industrial Marketing",
  "Izzy Agencies",
  "J.R & Co.,",
  "Jindal Aluminium Limited",
  "JK Powder Coating",
  "JR & Co",
  "Kothari Metals",
  "LR Multi Speciality Products",
  "Mandot Inc",
  "Meenakshi Steel Corporation",
  "Mulrich Fabrics",
  "Munot Agencies",
  "Neha Graphics",
  "NEW Mataji Electricals",
  "NS Industrial Hardware",
  "Orient Eco Systems Pvt Ltd",
  "PSI Global",
  "SG Engineering",
  "Shree Jashraj Insulation",
  "Shri Rupana Industrial Suppliers",
  "Siddhi Kabel Corporation Pvt Ltd",
  "Slider Bags Bengaluru Pvt Ltd",
  "Sneha Enterprise Self Adhesive Tapes",
  "Sri Arihant Industries",
  "Sri Vasavi Adhesive Tapes Pvt Ltd",
  "Superin",
  "Thanu Enterprises",
  "Truecon Enterprises",
  "Urja Sealant Pvt Ltd",
  "Weld Phile Technology",
  "Steel Center",
  "Cresco Industrial Products Pvt Ltd",
  "Tooling Ocean",
  "The Supreme Industries Limited"
];

let customMakes = JSON.parse(localStorage.getItem('custom_makes_list') || '[]');
let customRawMaterials = JSON.parse(localStorage.getItem('custom_raw_materials_list') || '[]');
let customSuppliers = JSON.parse(localStorage.getItem('custom_suppliers_list') || '[]');
let materialsData = { raw_materials: [], consumable_items: [], electric_materials: [], tools: [], spare_parts: [] };

function saveCustomMake(name, syncServer = true) {
  if (!name || !name.trim()) return;
  const trimmed = name.trim();
  if (trimmed === '—' || trimmed === '-') return;
  if (!customMakes.some(m => m.toLowerCase() === trimmed.toLowerCase()) && 
      !PREDEFINED_MAKES.some(m => m.toLowerCase() === trimmed.toLowerCase())) {
    customMakes.push(trimmed);
    localStorage.setItem('custom_makes_list', JSON.stringify(customMakes));
    if (syncServer) {
      apiFetch('/purchase/custom-options', {
        method: 'POST',
        body: JSON.stringify({ type: 'make', name: trimmed })
      }).catch(e => console.warn('Background make sync error:', e));
    }
  }
}

function saveCustomRawMaterial(name, syncServer = true) {
  if (!name || !name.trim()) return;
  const trimmed = name.trim();
  if (trimmed === '—' || trimmed === '-') return;
  if (!customRawMaterials.some(r => r.toLowerCase() === trimmed.toLowerCase()) && 
      !PREDEFINED_RAW_MATERIALS.some(r => r.toLowerCase() === trimmed.toLowerCase())) {
    customRawMaterials.push(trimmed);
    localStorage.setItem('custom_raw_materials_list', JSON.stringify(customRawMaterials));
    if (syncServer) {
      apiFetch('/purchase/custom-options', {
        method: 'POST',
        body: JSON.stringify({ type: 'raw_material', name: trimmed })
      }).catch(e => console.warn('Background raw material sync error:', e));
    }
  }
}

function saveCustomSupplier(name, syncServer = true) {
  if (!name || !name.trim()) return;
  const trimmed = name.trim();
  if (trimmed === '—' || trimmed === '-') return;
  if (!customSuppliers.some(s => s.toLowerCase() === trimmed.toLowerCase()) && 
      !PREDEFINED_SUPPLIERS.some(s => s.toLowerCase() === trimmed.toLowerCase())) {
    customSuppliers.push(trimmed);
    localStorage.setItem('custom_suppliers_list', JSON.stringify(customSuppliers));
    if (syncServer) {
      apiFetch('/purchase/custom-options', {
        method: 'POST',
        body: JSON.stringify({ type: 'supplier', name: trimmed })
      }).catch(e => console.warn('Background supplier sync error:', e));
    }
  }
}

const PO_UNIT_OPTIONS = [
  'Kgs', 'NOS', 'Pcs', 'Mtr', 'Meter', 'Sqmt', 'Sqm', 'Rmt',
  'Box', 'Set', 'Ltr', 'Pair', 'Pocket', 'Can', 'Tin', 'Roll', 'MT', 'Lumpsum'
];

function getUnitForRawMaterial(rawMaterialName) {
  if (!rawMaterialName) return "NOS";
  const name = rawMaterialName.toString();
  if (/gsm|ss|alu|ms|bucket|stretch|rod/i.test(name)) return "Kgs";
  if (/thermal|acou/i.test(name)) return "Sqmt";
  if (/tape|bubble/i.test(name)) return "Roll";
  if (/gasket|jtr/i.test(name)) return "Rmt";
  if (/cleats|tube|bracket|corner|handle|gear|bush/i.test(name)) return "NOS";
  return "NOS";
}

function normalizePOUnit(u) {
  if (!u) return 'NOS';
  const s = u.toString().trim();
  const lower = s.toLowerCase();
  if (lower === "kg's" || lower === 'kgs' || lower === 'kg') return 'Kgs';
  if (lower === "no's" || lower === 'nos' || lower === 'no') return 'NOS';
  if (lower === 'sqmt' || lower === 'sqm') return 'Sqmt';
  if (lower === 'box' || lower === 'boxes') return 'Box';
  if (lower === 'set' || lower === 'sets') return 'Set';
  if (lower === 'meter' || lower === 'meters' || lower === 'mtr') return 'Meter';
  if (lower === 'ltr' || lower === 'liters' || lower === 'litre') return 'Ltr';
  if (lower === 'roll' || lower === 'rolls') return 'Roll';
  if (lower === 'can' || lower === 'cans') return 'Can';
  if (lower === 'tin' || lower === 'tins') return 'Tin';
  if (lower === 'pair' || lower === 'pairs') return 'Pair';
  if (lower === 'pocket' || lower === 'pkt' || lower === 'packets') return 'Pocket';
  if (lower === 'coil' || lower === 'coils') return 'Coil';
  if (lower === 'mt') return 'MT';
  if (lower === 'rmt') return 'Rmt';
  if (lower === 'pcs' || lower === 'piece' || lower === 'pieces') return 'Pcs';
  return s;
}

function getPOCategory(item) {
  if (!item) return 'raw_materials';
  if (item.po_category) {
    const pc = String(item.po_category).toLowerCase().trim();
    if (pc === 'spare_parts' || pc === 'spare parts' || pc.includes('spare') || pc.includes('maintenance')) return 'spare_parts';
    if (pc === 'consumable_items' || pc === 'consumables' || pc.includes('consumable')) return 'consumable_items';
    if (pc === 'electric_materials' || pc === 'electric' || pc.includes('electric')) return 'electric_materials';
    if (pc === 'tools' || pc.includes('tool')) return 'tools';
    if (pc === 'raw_materials' || pc.includes('raw')) return 'raw_materials';
    return item.po_category;
  }

  // Check PO number prefix
  if (item.po_no && /^PO-SP-/i.test(item.po_no)) return 'spare_parts';

  const candidateNames = [];
  if (Array.isArray(item.items) && item.items.length > 0) {
    item.items.forEach(it => {
      if (it.raw_material) candidateNames.push(it.raw_material.trim().toLowerCase());
      if (it.item_description) candidateNames.push(it.item_description.trim().toLowerCase());
    });
  }
  if (item.raw_material) {
    item.raw_material.split(',').forEach(s => candidateNames.push(s.trim().toLowerCase()));
  }
  if (item.item_description) {
    candidateNames.push(item.item_description.trim().toLowerCase());
  }

  for (const name of candidateNames) {
    if (name.includes('maintenance spare') || name.includes('maintenance -') || name.startsWith('[maintenance') || name.includes('spare part')) {
      return 'spare_parts';
    }
  }

  if (materialsData && typeof materialsData === 'object') {
    if (Array.isArray(materialsData.spare_parts)) {
      for (const name of candidateNames) {
        if (materialsData.spare_parts.some(m => m.name && (m.name.toLowerCase() === name || name.includes(m.name.toLowerCase())))) {
          return 'spare_parts';
        }
      }
    }
    if (Array.isArray(materialsData.consumable_items)) {
      for (const name of candidateNames) {
        if (materialsData.consumable_items.some(m => m.name && (m.name.toLowerCase() === name || name.includes(m.name.toLowerCase())))) {
          return 'consumable_items';
        }
      }
    }
    if (Array.isArray(materialsData.electric_materials)) {
      for (const name of candidateNames) {
        if (materialsData.electric_materials.some(m => m.name && (m.name.toLowerCase() === name || name.includes(m.name.toLowerCase())))) {
          return 'electric_materials';
        }
      }
    }
    if (Array.isArray(materialsData.tools)) {
      for (const name of candidateNames) {
        if (materialsData.tools.some(m => m.name && (m.name.toLowerCase() === name || name.includes(m.name.toLowerCase())))) {
          return 'tools';
        }
      }
    }
  }

  return 'raw_materials';
}

function getCategoryDisplayName(cat) {
  switch (cat) {
    case 'spare_parts': return 'Spare Tools';
    case 'consumable_items': return 'Consumable Items';
    case 'electric_materials': return 'Electric Materials';
    case 'tools': return 'Tools';
    case 'raw_materials':
    default: return 'Raw Materials';
  }
}

function getCategoryIcon(cat) {
  switch (cat) {
    case 'spare_parts': return '⚙️';
    case 'consumable_items': return '🧰';
    case 'electric_materials': return '⚡';
    case 'tools': return '🛠️';
    case 'raw_materials':
    default: return '📥';
  }
}

function getCategoryFieldLabel(cat) {
  switch (cat) {
    case 'spare_parts': return 'Spare Tool / Part Description *';
    case 'consumable_items': return 'Consumable Item Category *';
    case 'electric_materials': return 'Electric Material Category *';
    case 'tools': return 'Tool Category *';
    case 'raw_materials':
    default: return 'Raw Material Category *';
  }
}

function getCategoryFieldPlaceholder(cat) {
  switch (cat) {
    case 'spare_parts': return 'Search or select Spare Tool / Part...';
    case 'consumable_items': return 'Search or select Consumable Item...';
    case 'electric_materials': return 'Search or select Electric Material...';
    case 'tools': return 'Search or select Tool...';
    case 'raw_materials':
    default: return 'Search or select Raw Material...';
  }
}

function getUnitForCategoryItem(itemName, category) {
  if (!itemName) return (category === 'raw_materials' ? 'Kgs' : 'NOS');
  const cat = category || currentAddPOCategory || 'raw_materials';
  const cleanName = itemName.toString().trim().toLowerCase();

  if (cat === 'spare_parts') {
    if (/oil|coolant|fluid|grease|pail/i.test(cleanName)) return 'Can';
    if (/kit|set/i.test(cleanName)) return 'Set';
    if (/meter|wire|cable/i.test(cleanName)) return 'Meter';
    return 'NOS';
  }

  if (materialsData && Array.isArray(materialsData[cat])) {
    const found = materialsData[cat].find(m => m && m.name && m.name.trim().toLowerCase() === cleanName);
    if (found) {
      const u = found.purchased_unit || found.uom || found.displayed_unit || found.consumed_unit || found.unit;
      if (u) return normalizePOUnit(u);
    }
  }

  if (materialsData) {
    for (const c of ['raw_materials', 'consumable_items', 'electric_materials', 'tools']) {
      if (Array.isArray(materialsData[c])) {
        const found = materialsData[c].find(m => m && m.name && m.name.trim().toLowerCase() === cleanName);
        if (found) {
          const u = found.purchased_unit || found.uom || found.displayed_unit || found.consumed_unit || found.unit;
          if (u) return normalizePOUnit(u);
        }
      }
    }
  }

  if (cat === 'raw_materials') {
    return getUnitForRawMaterial(itemName);
  }
  return 'NOS';
}

function getMaterialsListByCategory(category) {
  const cat = category || currentAddPOCategory || 'raw_materials';
  const itemSet = new Set();

  if (cat === 'raw_materials') {
    PREDEFINED_RAW_MATERIALS.forEach(r => itemSet.add(r));
    customRawMaterials.forEach(r => itemSet.add(r));
    if (materialsData && Array.isArray(materialsData.raw_materials)) {
      materialsData.raw_materials.forEach(m => {
        if (m && m.name && m.name.trim()) itemSet.add(m.name.trim());
      });
    }
    if (Array.isArray(currentPOEntries)) {
      currentPOEntries.forEach(item => {
        if (getPOCategory(item) === 'raw_materials') {
          if (item.raw_material && item.raw_material.trim() && item.raw_material !== '—') {
            item.raw_material.split(',').forEach(s => itemSet.add(s.trim()));
          }
          if (Array.isArray(item.items)) {
            item.items.forEach(it => {
              if (it.raw_material && it.raw_material.trim() && it.raw_material !== '—') {
                itemSet.add(it.raw_material.trim());
              }
            });
          }
        }
      });
    }
  } else if (cat === 'consumable_items') {
    if (materialsData && Array.isArray(materialsData.consumable_items)) {
      materialsData.consumable_items.forEach(m => {
        if (m && m.name && m.name.trim()) itemSet.add(m.name.trim());
      });
    }
    if (Array.isArray(currentPOEntries)) {
      currentPOEntries.forEach(item => {
        if (getPOCategory(item) === 'consumable_items') {
          if (item.raw_material && item.raw_material.trim() && item.raw_material !== '—') {
            item.raw_material.split(',').forEach(s => itemSet.add(s.trim()));
          }
          if (Array.isArray(item.items)) {
            item.items.forEach(it => {
              if (it.raw_material && it.raw_material.trim() && it.raw_material !== '—') {
                itemSet.add(it.raw_material.trim());
              }
            });
          }
        }
      });
    }
  } else if (cat === 'electric_materials') {
    if (materialsData && Array.isArray(materialsData.electric_materials)) {
      materialsData.electric_materials.forEach(m => {
        if (m && m.name && m.name.trim()) itemSet.add(m.name.trim());
      });
    }
    if (Array.isArray(currentPOEntries)) {
      currentPOEntries.forEach(item => {
        if (getPOCategory(item) === 'electric_materials') {
          if (item.raw_material && item.raw_material.trim() && item.raw_material !== '—') {
            item.raw_material.split(',').forEach(s => itemSet.add(s.trim()));
          }
          if (Array.isArray(item.items)) {
            item.items.forEach(it => {
              if (it.raw_material && it.raw_material.trim() && it.raw_material !== '—') {
                itemSet.add(it.raw_material.trim());
              }
            });
          }
        }
      });
    }
  } else if (cat === 'tools') {
    if (materialsData && Array.isArray(materialsData.tools)) {
      materialsData.tools.forEach(m => {
        if (m && m.name && m.name.trim()) itemSet.add(m.name.trim());
      });
    }
    if (Array.isArray(currentPOEntries)) {
      currentPOEntries.forEach(item => {
        if (getPOCategory(item) === 'tools') {
          if (item.raw_material && item.raw_material.trim() && item.raw_material !== '—') {
            item.raw_material.split(',').forEach(s => itemSet.add(s.trim()));
          }
          if (Array.isArray(item.items)) {
            item.items.forEach(it => {
              if (it.raw_material && it.raw_material.trim() && it.raw_material !== '—') {
                itemSet.add(it.raw_material.trim());
              }
            });
          }
        }
      });
    }
  } else if (cat === 'spare_parts') {
    if (materialsData && Array.isArray(materialsData.spare_parts)) {
      materialsData.spare_parts.forEach(m => {
        if (m && m.name && m.name.trim()) itemSet.add(m.name.trim());
      });
    }
    const defaultSpares = [
      'Pneumatic Cylinder Seal Kit 63mm',
      'Hydraulic Oil ISO VG 68 (20L Pail)',
      '3-Phase AC Contactor 32A 415V',
      'Industrial Relay 24V DC 8-Pin w/ Base',
      'Inductive Proximity Sensor M18 PNP NO',
      'Timing Drive Belt HTD-8M 1200mm',
      'Plasma Cutting Nozzle & Electrode Pack'
    ];
    defaultSpares.forEach(s => itemSet.add(s));
    if (Array.isArray(currentPOEntries)) {
      currentPOEntries.forEach(item => {
        if (getPOCategory(item) === 'spare_parts') {
          if (item.raw_material && item.raw_material.trim() && item.raw_material !== '—') {
            item.raw_material.split(',').forEach(s => itemSet.add(s.trim()));
          }
          if (Array.isArray(item.items)) {
            item.items.forEach(it => {
              if (it.raw_material && it.raw_material.trim() && it.raw_material !== '—') {
                itemSet.add(it.raw_material.trim());
              }
            });
          }
        }
      });
    }
  }

  return Array.from(itemSet).filter(Boolean).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
}

function getUnitOptionsHtml(selectedVal) {
  let normalized = (selectedVal || 'Kgs').toString().trim();
  if (normalized.toLowerCase() === "kg's" || normalized.toLowerCase() === "kg") normalized = 'Kgs';
  if (normalized.toLowerCase() === "no's") normalized = 'NOS';

  return PO_UNIT_OPTIONS.map(u => {
    const isSel = (u.toLowerCase() === normalized.toLowerCase()) ? 'selected' : '';
    return `<option value="${escapeHtml(u)}" ${isSel}>${escapeHtml(u)}</option>`;
  }).join('');
}

function getMakeOptionsHtml(selectedVal) {
  const sortedMakes = getAllMakesList();
  if (selectedVal && selectedVal !== '__add_new__' && selectedVal !== '—' && !sortedMakes.some(m => m.toLowerCase() === selectedVal.toString().trim().toLowerCase())) {
    sortedMakes.push(selectedVal.trim());
    sortedMakes.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
  }

  let html = '<option value="">Select Make...</option>';
  html += '<option value="__add_new__" style="font-weight:700; color:var(--accent);">➕ Add New Make...</option>';
  sortedMakes.forEach(m => {
    const isSel = (selectedVal && m.toLowerCase() === selectedVal.toString().trim().toLowerCase()) ? 'selected' : '';
    html += `<option value="${escapeHtml(m)}" ${isSel}>${escapeHtml(m)}</option>`;
  });
  return html;
}

function getRawMaterialOptionsHtml(selectedVal) {
  const sortedRM = getAllRawMaterialsList();
  if (selectedVal && selectedVal !== '__add_new__' && selectedVal !== '—' && !sortedRM.some(r => r.toLowerCase() === selectedVal.toString().trim().toLowerCase())) {
    sortedRM.push(selectedVal.trim());
    sortedRM.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
  }

  let html = '<option value="">Select Raw Material...</option>';
  html += '<option value="__add_new__" style="font-weight:700; color:var(--accent);">➕ Add New Raw Material...</option>';
  sortedRM.forEach(r => {
    const isSel = (selectedVal && r.toLowerCase() === selectedVal.toString().trim().toLowerCase()) ? 'selected' : '';
    html += `<option value="${escapeHtml(r)}" ${isSel}>${escapeHtml(r)}</option>`;
  });
  return html;
}

// ─── Custom White Searchable Dropdowns with Search Logo ────────────────────────
let _activeSearchDropdown = null;

function closeSearchableDropdown() {
  if (_activeSearchDropdown) {
    if (_activeSearchDropdown.parentNode) {
      _activeSearchDropdown.parentNode.removeChild(_activeSearchDropdown);
    }
    _activeSearchDropdown = null;
  }
}

function updateSearchInputIcons(root = document) {
  if (!root) return;
  const target = (root instanceof Element || root instanceof Document) ? root : document;
  const inputs = target.classList?.contains('custom-search-input-field') ? [target] : target.querySelectorAll('.custom-search-input-field');
  inputs.forEach(input => {
    const wrapper = input.closest('.searchable-input-wrapper') || input.parentElement;
    const icon = wrapper ? wrapper.querySelector('.search-input-icon') : null;
    const hasVal = Boolean(input.value && input.value.trim().length > 0);
    if (hasVal) {
      input.classList.add('has-value');
      input.style.paddingLeft = '12px';
      if (icon) icon.style.display = 'none';
    } else {
      input.classList.remove('has-value');
      input.style.paddingLeft = '32px';
      if (icon) icon.style.display = '';
    }
  });
}

document.addEventListener('input', (e) => {
  if (e.target && e.target.classList && e.target.classList.contains('custom-search-input-field')) {
    updateSearchInputIcons(e.target);
  }
});

document.addEventListener('change', (e) => {
  if (e.target && e.target.classList && e.target.classList.contains('custom-search-input-field')) {
    updateSearchInputIcons(e.target);
  }
});

document.addEventListener('click', (e) => {
  if (_activeSearchDropdown && !e.target.closest('.custom-searchable-dropdown') && !e.target.closest('.custom-search-input-field')) {
    closeSearchableDropdown();
  }
});

async function loadCustomOptionsFromServer() {
  try {
    const res = await apiFetch('/purchase/custom-options');
    if (res && res.ok) {
      const data = await res.json();
      if (Array.isArray(data.custom_suppliers)) {
        data.custom_suppliers.forEach(s => {
          if (s && !customSuppliers.some(x => x.toLowerCase() === s.toLowerCase())) {
            customSuppliers.push(s);
          }
        });
        localStorage.setItem('custom_suppliers_list', JSON.stringify(customSuppliers));
      }
      if (Array.isArray(data.custom_makes)) {
        data.custom_makes.forEach(m => {
          if (m && !customMakes.some(x => x.toLowerCase() === m.toLowerCase())) {
            customMakes.push(m);
          }
        });
        localStorage.setItem('custom_makes_list', JSON.stringify(customMakes));
      }
      if (Array.isArray(data.custom_raw_materials)) {
        data.custom_raw_materials.forEach(r => {
          if (r && !customRawMaterials.some(x => x.toLowerCase() === r.toLowerCase())) {
            customRawMaterials.push(r);
          }
        });
        localStorage.setItem('custom_raw_materials_list', JSON.stringify(customRawMaterials));
      }
      populateSupplierDropdowns();
      populateMakeDropdowns();
      populateRawMaterialDropdowns();
    }
  } catch (err) {
    console.warn('Could not load custom options from server:', err);
  }
}

async function handleAddNewCustomOption(type, defaultName = '', inputEl = null, onSelectFn = null) {
  const typeLabels = {
    supplier: 'Supplier',
    make: 'Make',
    raw_material: 'Raw Material'
  };
  const label = typeLabels[type] || 'Item';
  const newName = prompt(`Enter new ${label} name:`, defaultName || '');
  if (!newName || !newName.trim()) return;
  const trimmed = newName.trim();
  if (trimmed === '—' || trimmed === '-') return;

  try {
    const res = await apiFetch('/purchase/custom-options', {
      method: 'POST',
      body: JSON.stringify({ type, name: trimmed })
    });

    if (type === 'supplier') {
      saveCustomSupplier(trimmed, false);
      populateSupplierDropdowns();
    } else if (type === 'make') {
      saveCustomMake(trimmed, false);
      populateMakeDropdowns();
    } else if (type === 'raw_material') {
      saveCustomRawMaterial(trimmed, false);
      populateRawMaterialDropdowns();
      if (typeof loadMaterialsData === 'function') {
        loadMaterialsData(true);
      }
    }

    if (inputEl) {
      inputEl.value = trimmed;
      updateSearchInputIcons(inputEl);
      inputEl.dispatchEvent(new Event('input', { bubbles: true }));
      inputEl.dispatchEvent(new Event('change', { bubbles: true }));
    }

    if (typeof onSelectFn === 'function') {
      onSelectFn(trimmed);
    }

    showToast(`Added new ${label} "${trimmed}"`, 'success');
  } catch (err) {
    console.error(`Error saving custom ${type}:`, err);
    showToast(`Failed to save new ${label}: ${err.message}`, 'error');
  }
}

function showSearchableDropdown(inputEl, getOptionsFn, onSelectFn, addType = null) {
  closeSearchableDropdown();
  if (!inputEl) return;

  // Auto-detect addType if not explicitly passed
  if (!addType) {
    if (inputEl.id === 'po-supplier-select' || inputEl.id === 'igr-supplier-name' || inputEl.id === 'wo-vendor-select' || inputEl.id === 'bpr-supplier') {
      addType = 'supplier';
    } else if (inputEl.classList && inputEl.classList.contains('po-item-make')) {
      addType = 'make';
    } else if (inputEl.classList && inputEl.classList.contains('po-item-raw-material')) {
      addType = 'raw_material';
    }
  }

  const rect = inputEl.getBoundingClientRect();
  const dropdown = document.createElement('div');
  dropdown.className = 'custom-searchable-dropdown';
  dropdown.style.cssText = `
    position: fixed;
    top: ${rect.bottom + 4}px;
    left: ${rect.left}px;
    width: ${rect.width}px;
    max-height: 240px;
    overflow-y: auto;
    background: #ffffff !important;
    border: 1.5px solid #cbd5e1;
    border-radius: 8px;
    box-shadow: 0 12px 30px -4px rgba(0, 0, 0, 0.15), 0 4px 10px rgba(0, 0, 0, 0.05);
    z-index: 100050;
    padding: 6px;
    box-sizing: border-box;
    font-family: inherit;
  `;

  const renderItems = (query = '') => {
    const allOptions = (typeof getOptionsFn === 'function') ? getOptionsFn() : [];
    const q = (query || '').toLowerCase().trim();
    const filtered = q ? allOptions.filter(opt => opt.toLowerCase().includes(q)) : allOptions;

    const typeLabels = {
      supplier: 'Supplier',
      make: 'Make',
      raw_material: 'Raw Material'
    };
    const label = addType ? (typeLabels[addType] || 'Item') : null;

    let headerAddHtml = '';
    if (addType && label) {
      headerAddHtml = `
        <div class="custom-dropdown-add-action" style="padding: 8px 12px; font-size: 0.84rem; font-weight: 700; color: #2563eb; background: #f8fafc; border: 1.5px dashed #93c5fd; border-radius: 6px; cursor: pointer; display: flex; align-items: center; justify-content: flex-start; margin-bottom: 6px; transition: all 0.15s ease;">
          <span>➕ Add New ${label}...</span>
        </div>
      `;
    }

    const exactMatch = allOptions.some(opt => opt.toLowerCase() === q);
    let queryAddHtml = '';
    if (addType && label && q && !exactMatch) {
      queryAddHtml = `
        <div class="custom-dropdown-add-query-action" data-query="${escapeHtml(query.trim())}" style="padding: 8px 12px; font-size: 0.84rem; font-weight: 700; color: #15803d; background: #f0fdf4; border: 1.5px dashed #86efac; border-radius: 6px; cursor: pointer; display: flex; align-items: center; justify-content: flex-start; margin-top: 6px; transition: all 0.15s ease;">
          <span>➕ Add "${escapeHtml(query.trim())}" as new ${label}</span>
        </div>
      `;
    }

    let optionsHtml = '';
    if (filtered.length === 0) {
      optionsHtml = `<div style="padding:10px 12px; font-size:0.82rem; color:#94a3b8; text-align:center; font-weight:500;">No matching options found</div>`;
    } else {
      optionsHtml = filtered.map(opt => {
        const isSelected = inputEl.value.trim().toLowerCase() === opt.toLowerCase();
        return `
          <div class="custom-dropdown-opt" data-value="${escapeHtml(opt)}" style="padding: 8px 12px; font-size: 0.84rem; font-weight: ${isSelected ? '700' : '500'}; color: ${isSelected ? '#2563eb' : '#1e293b'}; background: ${isSelected ? '#eff6ff' : '#ffffff'}; border-radius: 6px; cursor: pointer; display: flex; align-items: center; justify-content: space-between; margin-bottom: 2px; transition: all 0.15s ease;">
            <span>${escapeHtml(opt)}</span>
            ${isSelected ? '<span style="color:#2563eb; font-size:0.8rem;">✓</span>' : ''}
          </div>
        `;
      }).join('');
    }

    dropdown.innerHTML = headerAddHtml + optionsHtml + queryAddHtml;

    // Attach listeners for header add action
    const addBtn = dropdown.querySelector('.custom-dropdown-add-action');
    if (addBtn) {
      addBtn.addEventListener('mousedown', (e) => {
        e.preventDefault();
        closeSearchableDropdown();
        handleAddNewCustomOption(addType, inputEl.value.trim(), inputEl, onSelectFn);
      });
      addBtn.addEventListener('mouseenter', () => {
        addBtn.style.background = '#eff6ff';
      });
      addBtn.addEventListener('mouseleave', () => {
        addBtn.style.background = '#f8fafc';
      });
    }

    // Attach listeners for query add action
    const queryAddBtn = dropdown.querySelector('.custom-dropdown-add-query-action');
    if (queryAddBtn) {
      queryAddBtn.addEventListener('mousedown', (e) => {
        e.preventDefault();
        const qVal = queryAddBtn.getAttribute('data-query');
        closeSearchableDropdown();
        handleAddNewCustomOption(addType, qVal, inputEl, onSelectFn);
      });
      queryAddBtn.addEventListener('mouseenter', () => {
        queryAddBtn.style.background = '#dcfce7';
      });
      queryAddBtn.addEventListener('mouseleave', () => {
        queryAddBtn.style.background = '#f0fdf4';
      });
    }

    dropdown.querySelectorAll('.custom-dropdown-opt').forEach(optEl => {
      optEl.addEventListener('mouseenter', () => {
        optEl.style.background = '#f1f5f9';
        optEl.style.color = '#2563eb';
      });
      optEl.addEventListener('mouseleave', () => {
        const val = optEl.getAttribute('data-value');
        const isSel = inputEl.value.trim().toLowerCase() === (val || '').toLowerCase();
        optEl.style.background = isSel ? '#eff6ff' : '#ffffff';
        optEl.style.color = isSel ? '#2563eb' : '#1e293b';
      });
      optEl.addEventListener('mousedown', (e) => {
        e.preventDefault();
        const selectedVal = optEl.getAttribute('data-value');
        inputEl.value = selectedVal;
        updateSearchInputIcons(inputEl);
        inputEl.dispatchEvent(new Event('input', { bubbles: true }));
        inputEl.dispatchEvent(new Event('change', { bubbles: true }));
        if (onSelectFn) onSelectFn(selectedVal);
        closeSearchableDropdown();
      });
    });
  };

  renderItems(inputEl.value);
  document.body.appendChild(dropdown);
  _activeSearchDropdown = dropdown;

  const updatePos = () => {
    if (!_activeSearchDropdown) return;
    const r = inputEl.getBoundingClientRect();
    dropdown.style.top = `${r.bottom + 4}px`;
    dropdown.style.left = `${r.left}px`;
    dropdown.style.width = `${r.width}px`;
  };

  window.addEventListener('scroll', updatePos, true);
  window.addEventListener('resize', updatePos);

  const inputHandler = () => {
    renderItems(inputEl.value);
  };
  inputEl.addEventListener('input', inputHandler);

  const blurHandler = () => {
    setTimeout(closeSearchableDropdown, 200);
  };
  inputEl.addEventListener('blur', blurHandler, { once: true });
}

function renderPOItemRows(itemsData) {
  const container = document.getElementById('po-items-container');
  if (!container) return;

  const defaultUnit = (currentAddPOCategory === 'raw_materials') ? 'Kgs' : 'NOS';
  const items = Array.isArray(itemsData) && itemsData.length > 0 ? itemsData : [{
    make: '',
    raw_material: '',
    hsn_code: '',
    item_description: '',
    qty: '',
    unit: defaultUnit,
    rate: '',
    basic: 0
  }];

  const canRemove = items.length > 1;

  container.innerHTML = items.map((item, idx) => {
    const qtyVal = (item.qty !== undefined && item.qty !== null && item.qty !== '') ? item.qty : '';
    const rateVal = (item.rate !== undefined && item.rate !== null && item.rate !== '') ? item.rate : '';
    const basicVal = ((parseFloat(qtyVal) || 0) * (parseFloat(rateVal) || 0)).toFixed(2);
    const unitVal = item.unit || (item.raw_material ? getUnitForCategoryItem(item.raw_material, currentAddPOCategory) : defaultUnit);

    return `
      <div class="po-item-card" data-item-index="${idx}" style="background:#ffffff; border:1px solid #cbd5e1; padding:12px; border-radius:6px; position:relative; box-shadow:0 1px 2px rgba(0,0,0,0.03);">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; padding-bottom:6px; border-bottom:1px dashed #e2e8f0;">
          <span style="font-size:0.75rem; font-weight:700; color:#334155; display:flex; align-items:center; gap:6px;">
            <span style="display:inline-block; width:18px; height:18px; line-height:18px; text-align:center; background:#eff6ff; color:var(--accent); border-radius:50%; font-size:0.7rem; font-weight:800;">${idx + 1}</span>
            ITEM #${idx + 1}
          </span>
          ${canRemove ? `<button type="button" class="btn btn-outline btn-sm po-remove-item-btn" data-remove-index="${idx}" style="padding:2px 8px; font-size:0.72rem; color:#dc2626; border-color:#fca5a5; cursor:pointer;" title="Remove this line item">🗑️ Remove Item</button>` : ''}
        </div>

        <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:12px; margin-bottom:10px;">
          <div class="form-group">
            <label class="form-label" style="font-size:0.75rem;">Make Brand *</label>
            <div class="searchable-input-wrapper" style="position:relative; width:100%;">
              <span class="search-input-icon" style="position:absolute; left:10px; top:50%; transform:translateY(-50%); color:#94a3b8; font-size:0.85rem; pointer-events:none; z-index:2;">🔍</span>
              <input class="form-input po-item-make custom-search-input-field" type="text" placeholder="Search or select Make..." value="${escapeHtml(item.make || '')}" style="font-weight:600; padding-left:32px; padding-right:26px;" autocomplete="off">
              <span style="position:absolute; right:10px; top:50%; transform:translateY(-50%); color:#94a3b8; font-size:0.7rem; pointer-events:none;">▼</span>
            </div>
          </div>
          <div class="form-group">
            <label class="form-label po-item-category-label" style="font-size:0.75rem;">${getCategoryFieldLabel(currentAddPOCategory)}</label>
            <div class="searchable-input-wrapper" style="position:relative; width:100%;">
              <span class="search-input-icon" style="position:absolute; left:10px; top:50%; transform:translateY(-50%); color:#94a3b8; font-size:0.85rem; pointer-events:none; z-index:2;">🔍</span>
              <input class="form-input po-item-raw-material custom-search-input-field" type="text" placeholder="${getCategoryFieldPlaceholder(currentAddPOCategory)}" value="${escapeHtml(item.raw_material || '')}" style="font-weight:600; padding-left:32px; padding-right:26px;" autocomplete="off">
              <span style="position:absolute; right:10px; top:50%; transform:translateY(-50%); color:#94a3b8; font-size:0.7rem; pointer-events:none;">▼</span>
            </div>
          </div>
          <div class="form-group">
            <label class="form-label" style="font-size:0.75rem;">HSN Code</label>
            <input class="form-input po-item-hsn" type="text" value="${escapeHtml(item.hsn_code || '')}" placeholder="e.g. 7210 or -">
          </div>
        </div>

        <div class="form-group" style="margin-bottom:10px;">
          <label class="form-label" style="font-size:0.75rem;">Item Full Description / Specification *</label>
          <input class="form-input po-item-desc" type="text" value="${escapeHtml(item.item_description || '')}" placeholder="e.g. 0.6mm Thick x 1220mm with IS 277 -120GSM (24G) Make: SAIL (5 MT x 2 nos)">
        </div>

        <div style="display:grid; grid-template-columns:1fr 1fr 1fr 1fr; gap:12px;">
          <div class="form-group">
            <label class="form-label" style="font-size:0.75rem;">Quantity *</label>
            <input class="form-input po-item-qty po-calc-trigger" type="number" step="0.01" value="${qtyVal}" placeholder="0.00">
          </div>
          <div class="form-group">
            <label class="form-label" style="font-size:0.75rem;">Unit (UOM) *</label>
            <select class="form-select po-item-unit" style="font-weight:600;">
              ${getUnitOptionsHtml(unitVal)}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" style="font-size:0.75rem;">Rate (₹) *</label>
            <input class="form-input po-item-rate po-calc-trigger" type="number" step="0.01" value="${rateVal}" placeholder="0.00">
          </div>
          <div class="form-group">
            <label class="form-label" style="font-size:0.75rem;">Basic Amount (₹)</label>
            <input class="form-input po-item-basic" type="number" step="0.01" readonly value="${basicVal}" placeholder="0.00" style="font-weight:700; background:#f1f5f9;">
          </div>
        </div>
      </div>
    `;
  }).join('');

  attachPOItemCardListeners();
  recalculatePOModalFields();
}

function getPOModalItemsData() {
  const container = document.getElementById('po-items-container');
  if (!container) return [];
  const cards = container.querySelectorAll('.po-item-card');
  const items = [];
  const defaultUnit = (currentAddPOCategory === 'raw_materials') ? 'Kgs' : 'NOS';
  cards.forEach(card => {
    const qtyVal = card.querySelector('.po-item-qty')?.value;
    const rateVal = card.querySelector('.po-item-rate')?.value;
    const q = parseFloat(qtyVal) || 0;
    const r = parseFloat(rateVal) || 0;
    items.push({
      make: card.querySelector('.po-item-make')?.value || '',
      raw_material: card.querySelector('.po-item-raw-material')?.value || '',
      hsn_code: card.querySelector('.po-item-hsn')?.value || '',
      item_description: card.querySelector('.po-item-desc')?.value || '',
      qty: qtyVal !== '' && !isNaN(qtyVal) ? parseFloat(qtyVal) : '',
      unit: card.querySelector('.po-item-unit')?.value || defaultUnit,
      rate: rateVal !== '' && !isNaN(rateVal) ? parseFloat(rateVal) : '',
      basic: q * r
    });
  });
  return items;
}

function attachPOItemCardListeners() {
  const container = document.getElementById('po-items-container');
  if (!container) return;

  container.querySelectorAll('.po-item-card').forEach(card => {
    const rmInput = card.querySelector('.po-item-raw-material');
    const makeInput = card.querySelector('.po-item-make');
    const unitSelect = card.querySelector('.po-item-unit');
    const qtyInput = card.querySelector('.po-item-qty');
    const rateInput = card.querySelector('.po-item-rate');
    const basicInput = card.querySelector('.po-item-basic');

    if (rmInput) {
      const handleRMUpdate = () => {
        const val = rmInput.value.trim();
        if (unitSelect && val) {
          unitSelect.value = getUnitForCategoryItem(val, currentAddPOCategory);
        }
      };
      rmInput.addEventListener('input', handleRMUpdate);
      rmInput.addEventListener('change', handleRMUpdate);
      rmInput.addEventListener('focus', () => {
        showSearchableDropdown(rmInput, () => getMaterialsListByCategory(currentAddPOCategory), (selectedVal) => {
          if (unitSelect && selectedVal) {
            unitSelect.value = getUnitForCategoryItem(selectedVal, currentAddPOCategory);
          }
        }, 'raw_material');
      });
      rmInput.addEventListener('click', () => {
        showSearchableDropdown(rmInput, () => getMaterialsListByCategory(currentAddPOCategory), (selectedVal) => {
          if (unitSelect && selectedVal) {
            unitSelect.value = getUnitForCategoryItem(selectedVal, currentAddPOCategory);
          }
        }, 'raw_material');
      });
    }

    if (makeInput) {
      makeInput.addEventListener('change', () => {
        const val = makeInput.value.trim();
        if (val && val !== '—') {
          saveCustomMake(val);
        }
      });
      makeInput.addEventListener('focus', () => {
        showSearchableDropdown(makeInput, getAllMakesList, (selectedVal) => {
          saveCustomMake(selectedVal);
        }, 'make');
      });
      makeInput.addEventListener('click', () => {
        showSearchableDropdown(makeInput, getAllMakesList, (selectedVal) => {
          saveCustomMake(selectedVal);
        }, 'make');
      });
    }

    const calcItemBasic = () => {
      const q = parseFloat(qtyInput?.value) || 0;
      const r = parseFloat(rateInput?.value) || 0;
      if (basicInput) basicInput.value = (q * r).toFixed(2);
      recalculatePOModalFields();
    };

    if (qtyInput) {
      qtyInput.addEventListener('input', calcItemBasic);
      qtyInput.addEventListener('change', calcItemBasic);
    }
    if (rateInput) {
      rateInput.addEventListener('input', calcItemBasic);
      rateInput.addEventListener('change', calcItemBasic);
    }
  });

  container.querySelectorAll('.po-remove-item-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const idx = parseInt(btn.getAttribute('data-remove-index'), 10);
      const currentItems = getPOModalItemsData();
      if (currentItems.length > 1) {
        currentItems.splice(idx, 1);
        renderPOItemRows(currentItems);
      }
    });
  });

  updateSearchInputIcons(container);
}

function renderWOItemRows(itemsData) {
  const container = document.getElementById('wo-items-container');
  if (!container) return;

  const items = Array.isArray(itemsData) && itemsData.length > 0 ? itemsData : [{
    hsn_code: '-',
    item_description: '',
    qty: '',
    unit: 'Sqmt',
    rate: '',
    basic: 0
  }];

  const canRemove = items.length > 1;

  container.innerHTML = items.map((item, idx) => {
    const qtyVal = (item.qty !== undefined && item.qty !== null && item.qty !== '') ? item.qty : '';
    const rateVal = (item.rate !== undefined && item.rate !== null && item.rate !== '') ? item.rate : '';
    const basicVal = ((parseFloat(qtyVal) || 0) * (parseFloat(rateVal) || 0)).toFixed(2);
    const unitVal = item.unit || 'Sqmt';

    return `
      <div class="wo-item-card" data-item-index="${idx}" style="background:#ffffff; border:1px solid #cbd5e1; padding:12px; border-radius:6px; position:relative; box-shadow:0 1px 2px rgba(0,0,0,0.03);">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; padding-bottom:6px; border-bottom:1px dashed #e2e8f0;">
          <span style="font-size:0.75rem; font-weight:700; color:#334155; display:flex; align-items:center; gap:6px;">
            <span style="display:inline-block; width:18px; height:18px; line-height:18px; text-align:center; background:#eff6ff; color:var(--accent); border-radius:50%; font-size:0.7rem; font-weight:800;">${idx + 1}</span>
            ITEM #${idx + 1}
          </span>
          ${canRemove ? `<button type="button" class="btn btn-outline btn-sm wo-remove-item-btn" data-remove-index="${idx}" style="padding:2px 8px; font-size:0.72rem; color:#dc2626; border-color:#fca5a5; cursor:pointer;" title="Remove this line item">🗑️ Remove Item</button>` : ''}
        </div>

        <div class="form-group" style="margin-bottom:10px;">
          <label class="form-label" style="font-size:0.75rem; font-weight:700; color:#334155;">Work Description &amp; Scope *</label>
          <textarea class="form-input wo-item-desc" rows="2" style="font-size:0.83rem; line-height:1.45; resize:vertical; min-height:58px;" placeholder="e.g. Labour Charges Towards Thermal insulation using Nitrile Rubber Closed Cell with Adhesive gum & tape.&#10;Supreme 9mm Thermal Insulation 10.1 Sqm.">${escapeHtml(item.item_description || item.description || '')}</textarea>
        </div>

        <div style="display:grid; grid-template-columns:1fr 1fr 1fr 1fr 1.2fr; gap:12px;">
          <div class="form-group">
            <label class="form-label" style="font-size:0.75rem;">HSN / SAC Code</label>
            <input class="form-input wo-item-hsn" type="text" value="${escapeHtml(item.hsn_code || '-')}" placeholder="e.g. 9954 or -">
          </div>
          <div class="form-group">
            <label class="form-label" style="font-size:0.75rem;">Quantity *</label>
            <input class="form-input wo-item-qty wo-calc-trigger" type="number" step="0.01" value="${qtyVal}" placeholder="0.00">
          </div>
          <div class="form-group">
            <label class="form-label" style="font-size:0.75rem;">Unit (UOM) *</label>
            <select class="form-select wo-item-unit" style="font-weight:600;">
              ${getUnitOptionsHtml(unitVal)}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" style="font-size:0.75rem;">Rate (₹) *</label>
            <input class="form-input wo-item-rate wo-calc-trigger" type="number" step="0.01" value="${rateVal}" placeholder="0.00">
          </div>
          <div class="form-group">
            <label class="form-label" style="font-size:0.75rem;">Amount (₹)</label>
            <input class="form-input wo-item-basic" type="number" step="0.01" readonly value="${basicVal}" placeholder="0.00" style="font-weight:700; background:#f1f5f9;">
          </div>
        </div>
      </div>
    `;
  }).join('');

  attachWOItemCardListeners();
  recalculateWOModalFields();
}

function getWOModalItemsData() {
  const container = document.getElementById('wo-items-container');
  if (!container) return [];
  const cards = container.querySelectorAll('.wo-item-card');
  const items = [];
  cards.forEach(card => {
    const qtyVal = card.querySelector('.wo-item-qty')?.value;
    const rateVal = card.querySelector('.wo-item-rate')?.value;
    const q = parseFloat(qtyVal) || 0;
    const r = parseFloat(rateVal) || 0;
    items.push({
      hsn_code: card.querySelector('.wo-item-hsn')?.value || '-',
      item_description: card.querySelector('.wo-item-desc')?.value || '',
      qty: qtyVal !== '' && !isNaN(qtyVal) ? parseFloat(qtyVal) : '',
      unit: card.querySelector('.wo-item-unit')?.value || 'Sqmt',
      rate: rateVal !== '' && !isNaN(rateVal) ? parseFloat(rateVal) : '',
      basic: q * r
    });
  });
  return items;
}

function attachWOItemCardListeners() {
  const container = document.getElementById('wo-items-container');
  if (!container) return;

  container.querySelectorAll('.wo-item-card').forEach(card => {
    const qtyInput = card.querySelector('.wo-item-qty');
    const rateInput = card.querySelector('.wo-item-rate');
    const basicInput = card.querySelector('.wo-item-basic');

    const calcItemBasic = () => {
      const q = parseFloat(qtyInput?.value) || 0;
      const r = parseFloat(rateInput?.value) || 0;
      if (basicInput) basicInput.value = (q * r).toFixed(2);
      recalculateWOModalFields();
    };

    if (qtyInput) {
      qtyInput.addEventListener('input', calcItemBasic);
      qtyInput.addEventListener('change', calcItemBasic);
    }
    if (rateInput) {
      rateInput.addEventListener('input', calcItemBasic);
      rateInput.addEventListener('change', calcItemBasic);
    }
  });

  container.querySelectorAll('.wo-remove-item-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const idx = parseInt(btn.getAttribute('data-remove-index'), 10);
      const currentItems = getWOModalItemsData();
      if (currentItems.length > 1) {
        currentItems.splice(idx, 1);
        renderWOItemRows(currentItems);
      }
    });
  });
}

function getAllMakesList() {
  const makeSet = new Set();
  PREDEFINED_MAKES.forEach(m => makeSet.add(m));
  customMakes.forEach(m => makeSet.add(m));

  if (materialsData) {
    ['raw_materials', 'consumable_items', 'electric_materials', 'tools'].forEach(cat => {
      if (Array.isArray(materialsData[cat])) {
        materialsData[cat].forEach(m => {
          if (m && m.make && m.make.trim() && m.make !== '—') makeSet.add(m.make.trim());
        });
      }
    });
  }

  if (Array.isArray(currentPOEntries)) {
    currentPOEntries.forEach(item => {
      if (item.make && item.make.trim() && item.make !== '—') {
        makeSet.add(item.make.trim());
      }
      if (Array.isArray(item.items)) {
        item.items.forEach(it => {
          if (it.make && it.make.trim() && it.make !== '—') {
            makeSet.add(it.make.trim());
          }
        });
      }
    });
  }

  if (Array.isArray(currentIGREntries)) {
    currentIGREntries.forEach(item => {
      if (item.make && item.make.trim() && item.make !== '—') {
        makeSet.add(item.make.trim());
      }
      if (Array.isArray(item.items)) {
        item.items.forEach(it => {
          if (it.make && it.make.trim() && it.make !== '—') {
            makeSet.add(it.make.trim());
          }
        });
      }
    });
  }

  return Array.from(makeSet).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
}

function getAllRawMaterialsList() {
  const rmSet = new Set();
  PREDEFINED_RAW_MATERIALS.forEach(r => rmSet.add(r));
  customRawMaterials.forEach(r => rmSet.add(r));

  if (materialsData) {
    ['raw_materials', 'consumable_items', 'electric_materials', 'tools'].forEach(cat => {
      if (Array.isArray(materialsData[cat])) {
        materialsData[cat].forEach(m => {
          if (m && m.name && m.name.trim()) rmSet.add(m.name.trim());
        });
      }
    });
  }

  if (Array.isArray(currentPOEntries)) {
    currentPOEntries.forEach(item => {
      if (item.raw_material && item.raw_material.trim() && item.raw_material !== '—') {
        rmSet.add(item.raw_material.trim());
      }
      if (Array.isArray(item.items)) {
        item.items.forEach(it => {
          if (it.raw_material && it.raw_material.trim() && it.raw_material !== '—') {
            rmSet.add(it.raw_material.trim());
          }
        });
      }
    });
  }

  if (Array.isArray(currentIGREntries)) {
    currentIGREntries.forEach(item => {
      if (item.raw_material && item.raw_material.trim() && item.raw_material !== '—') {
        rmSet.add(item.raw_material.trim());
      }
      if (Array.isArray(item.items)) {
        item.items.forEach(it => {
          if (it.raw_material && it.raw_material.trim() && it.raw_material !== '—') {
            rmSet.add(it.raw_material.trim());
          }
        });
      }
    });
  }

  return Array.from(rmSet).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
}

function getAllSuppliersList() {
  const supplierSet = new Set();
  PREDEFINED_SUPPLIERS.forEach(s => supplierSet.add(s));
  customSuppliers.forEach(s => supplierSet.add(s));

  if (Array.isArray(currentPOEntries)) {
    currentPOEntries.forEach(item => {
      if (item.supplier && item.supplier.trim() && item.supplier !== '—') {
        supplierSet.add(item.supplier.trim());
      }
    });
  }

  if (Array.isArray(currentWOEntries)) {
    currentWOEntries.forEach(item => {
      const v = item.vendor_name || item.supplier;
      if (v && v.trim() && v !== '—') {
        supplierSet.add(v.trim());
      }
    });
  }

  if (Array.isArray(currentIGREntries)) {
    currentIGREntries.forEach(item => {
      if (item.supplier_name && item.supplier_name.trim() && item.supplier_name !== '—') {
        supplierSet.add(item.supplier_name.trim());
      }
    });
  }

  if (Array.isArray(currentBPREntries)) {
    currentBPREntries.forEach(item => {
      if (item.supplier && item.supplier.trim() && item.supplier !== '—') {
        supplierSet.add(item.supplier.trim());
      }
    });
  }

  return Array.from(supplierSet).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
}

function populateMakeDropdowns() {
  const datalistEl = document.getElementById('make-datalist-options');
  const sortedMakes = getAllMakesList();
  if (datalistEl) {
    datalistEl.innerHTML = sortedMakes.map(m => `<option value="${escapeHtml(m)}"></option>`).join('');
  }
}

function populateRawMaterialDropdowns() {
  const datalistEl = document.getElementById('rawmaterial-datalist-options');
  const sortedRM = getAllRawMaterialsList();
  if (datalistEl) {
    datalistEl.innerHTML = sortedRM.map(r => `<option value="${escapeHtml(r)}"></option>`).join('');
  }
}

function populateSupplierDropdowns() {
  const exportSelect = document.getElementById('export-supplier-select');
  const subpanelSelect = document.getElementById('supplier-subpanel-select');
  const datalistEl = document.getElementById('supplier-datalist-options');
  const sortedSuppliers = getAllSuppliersList();

  if (datalistEl) {
    datalistEl.innerHTML = sortedSuppliers.map(s => `<option value="${escapeHtml(s)}"></option>`).join('');
  }

  const poExportSelect = document.getElementById('po-export-supplier-select');
  const woExportSelect = document.getElementById('wo-export-vendor-select');
  [exportSelect, poExportSelect, woExportSelect, subpanelSelect].forEach(selectEl => {
    if (!selectEl) return;
    const currVal = selectEl.value;

    let html = '<option value="all">All Contractors / Suppliers</option>';
    html += '<option value="__add_new__" style="font-weight:700; color:var(--accent);">➕ Add New Supplier / Contractor...</option>';

    sortedSuppliers.forEach(s => {
      html += `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`;
    });

    selectEl.innerHTML = html;

    if (currVal && Array.from(selectEl.options).some(o => o.value === currVal)) {
      selectEl.value = currVal;
    }
  });
}

const CURRENT_REALTIME_MONTH = MONTH_NAMES[new Date().getMonth()];
const CURRENT_REALTIME_YEAR = String(new Date().getFullYear());

const tabMonthFilters = {
  po: CURRENT_REALTIME_MONTH,
  wo: CURRENT_REALTIME_MONTH,
  igr: CURRENT_REALTIME_MONTH,
  bpr: CURRENT_REALTIME_MONTH,
  abstract: CURRENT_REALTIME_MONTH,
  low_stock: CURRENT_REALTIME_MONTH
};

const tabYearFilters = {
  po: CURRENT_REALTIME_YEAR,
  wo: CURRENT_REALTIME_YEAR,
  igr: CURRENT_REALTIME_YEAR,
  bpr: CURRENT_REALTIME_YEAR,
  abstract: CURRENT_REALTIME_YEAR,
  low_stock: CURRENT_REALTIME_YEAR
};

function getActiveTabKey() {
  if (activeMainTab === 'inventory') {
    return activeSubTab; // 'igr', 'bpr', 'abstract'
  }
  return activeMainTab; // 'po', 'wo', 'low_stock', 'attendence'
}

function updateMonthFilterVisibility() {
  const container = document.getElementById('month-filter-container');
  const select = document.getElementById('month-filter-select');
  const yearContainer = document.getElementById('year-filter-container');
  const yearSelect = document.getElementById('year-filter-select');

  const currentKey = getActiveTabKey();

  // Hide filters on Attendance main tab
  if (currentKey === 'attendence') {
    if (container) {
      container.classList.add('hidden');
      container.style.display = 'none';
    }
    if (yearContainer) {
      yearContainer.classList.add('hidden');
      yearContainer.style.display = 'none';
    }
  } else {
    if (container) {
      container.classList.remove('hidden');
      container.style.display = 'flex';
    }
    if (yearContainer) {
      yearContainer.classList.remove('hidden');
      yearContainer.style.display = 'flex';
    }

    if (select) {
      select.value = tabMonthFilters[currentKey] || CURRENT_REALTIME_MONTH;
    }
    if (yearSelect) {
      yearSelect.value = tabYearFilters[currentKey] || CURRENT_REALTIME_YEAR;
    }
  }
}

function getRealTimeMonth(dateStr) {
  if (!dateStr) return MONTH_NAMES[new Date().getMonth()];
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return MONTH_NAMES[new Date().getMonth()];
  return MONTH_NAMES[d.getMonth()];
}

function getEntryMonthName(item) {
  if (!item) return MONTH_NAMES[new Date().getMonth()];
  if (item.month && MONTH_NAMES.includes(item.month)) {
    return item.month;
  }
  if (item.date) {
    const d = new Date(item.date);
    if (!isNaN(d.getTime())) {
      return MONTH_NAMES[d.getMonth()];
    }
  }
  if (item.created_at) {
    const d = new Date(item.created_at);
    if (!isNaN(d.getTime())) {
      return MONTH_NAMES[d.getMonth()];
    }
  }
  return MONTH_NAMES[new Date().getMonth()];
}

function getEntryYearName(item) {
  if (!item) return String(new Date().getFullYear());
  if (item.year && !isNaN(parseInt(item.year, 10))) {
    return String(item.year);
  }
  const dateStr = item.date || item.created_at;
  if (dateStr) {
    const s = String(dateStr).trim();
    const matchStart = s.match(/^(\d{4})/);
    if (matchStart) return matchStart[1];
    const matchEnd = s.match(/(\d{4})$/);
    if (matchEnd) return matchEnd[1];
    const matchAny = s.match(/(20\d{2}|21\d{2})/);
    if (matchAny) return matchAny[1];
    const d = new Date(s);
    if (!isNaN(d.getFullYear())) return String(d.getFullYear());
  }
  return String(new Date().getFullYear());
}

function filterEntriesBySelectedMonth(entries, selectedMonth) {
  if (!selectedMonth || selectedMonth.toLowerCase() === 'all') {
    return entries || [];
  }
  return (entries || []).filter(item => {
    const itemMonth = getEntryMonthName(item);
    return itemMonth.toLowerCase() === selectedMonth.toLowerCase();
  });
}

function filterEntriesBySelectedMonthAndYear(entries, selectedMonth, selectedYear) {
  let list = entries || [];
  if (selectedMonth && selectedMonth.toLowerCase() !== 'all') {
    list = list.filter(item => {
      const itemMonth = getEntryMonthName(item);
      return itemMonth.toLowerCase() === selectedMonth.toLowerCase();
    });
  }
  if (selectedYear && selectedYear.toLowerCase() !== 'all') {
    list = list.filter(item => {
      const itemYear = getEntryYearName(item);
      return String(itemYear) === String(selectedYear);
    });
  }
  return list;
}

async function initPurchase() {
  const allowedRoles = ['purchase', 'admin', 'manager'];
  currentUser = requireAuth(allowedRoles);
  if (!currentUser) return;

  const params = new URLSearchParams(window.location.search);
  const urlBranch = params.get('branch');
  const storedBranch = sessionStorage.getItem('active_branch') || localStorage.getItem('active_branch');
  currentBranch = (urlBranch || storedBranch || (currentUser && currentUser.branch) || 'maalur').toLowerCase();

  sessionStorage.setItem('active_branch', currentBranch);
  localStorage.setItem('active_branch', currentBranch);

  populateTopbar(currentUser);
  setupLogout();
  setupNotifications();

  const pill = document.getElementById('branch-pill-text');
  if (pill) pill.textContent = capitalize(currentBranch);

  applyRolePermissions();
  setupTopNavigation();
  setupPurchaseTabs();
  recordPurchaseTabHistory(activeMainTab, activePOSubTab, activeSubTab, activeMaterialsSubTab);
  setupMaterialsSubTabs();
  setupLowStockTabEvents();
  setupModalsAndCalculations();

  updateMonthFilterVisibility();

  // Load persistent custom dropdown options (Suppliers, Makes, Raw Materials) from server
  await loadCustomOptionsFromServer();

  // Initial load
  await loadPOEntries();
  await loadWOEntries();
  await loadIGREntries();
  await loadBPREntries();
  await loadAbstractSummary();
  await loadMaterialsData();

  // Real-time periodic auto-refresh every 30 seconds to sync lock/unlock states dynamically
  setInterval(async () => {
    if (document.visibilityState === 'visible') {
      const isModalOpen = !!document.querySelector('.modal-backdrop:not(.hidden), .purchase-modal-backdrop:not(.hidden)');
      await loadPOEntries(true);
      await loadWOEntries(true);
      await loadIGREntries(true);
      await loadBPREntries(true);
      if ((activeMainTab === 'materials' || activeMainTab === 'low_stock') && !isModalOpen) {
        const checkedLowStockCount = document.querySelectorAll('#low-stock-tbody .low-stock-row-checkbox:checked').length;
        if (checkedLowStockCount === 0) {
          await loadMaterialsData(true);
        }
      }
    }
  }, 30000);

  // Trigger URL or stored specified tab/subtab on reload / refresh
  const urlTab = params.get('tab') || sessionStorage.getItem('purchase_active_tab') || localStorage.getItem('purchase_active_tab') || 'po';
  const urlSubTab = params.get('subtab') || (urlTab === 'po'
    ? (sessionStorage.getItem('purchase_active_po_subtab') || localStorage.getItem('purchase_active_po_subtab'))
    : (urlTab === 'materials' 
      ? (sessionStorage.getItem('purchase_active_materials_subtab') || localStorage.getItem('purchase_active_materials_subtab'))
      : (sessionStorage.getItem('purchase_active_inventory_subtab') || localStorage.getItem('purchase_active_inventory_subtab'))));

  activatePurchaseMainTab(urlTab, { pushHistory: false });
  if (urlSubTab) {
    if (urlTab === 'po') {
      switchPOSubTab(urlSubTab, { pushHistory: false });
    } else if (urlTab === 'inventory') {
      switchInventorySubTab(urlSubTab, { pushHistory: false });
    } else if (urlTab === 'materials') {
      switchMaterialsSubTab(urlSubTab, { pushHistory: false });
    }
  } else {
    syncPurchaseURLState({ pushHistory: false });
  }

  // Handle browser Back & Forward navigation
  window.addEventListener('popstate', () => {
    const p = new URLSearchParams(window.location.search);
    const targetBranch = p.get('branch');
    const targetTab = p.get('tab') || 'po';
    const targetSubTab = p.get('subtab') || (targetTab === 'po' ? 'raw_materials' : (targetTab === 'materials' ? 'raw_materials' : 'stock'));

    if (targetBranch && targetBranch.toLowerCase() !== (currentBranch || '').toLowerCase()) {
      currentBranch = targetBranch.toLowerCase();
      sessionStorage.setItem('active_branch', currentBranch);
      localStorage.setItem('active_branch', currentBranch);
      const branchPillText = document.getElementById('branch-pill-text');
      if (branchPillText) branchPillText.textContent = capitalize(currentBranch);
    }

    if (targetTab !== activeMainTab) {
      activatePurchaseMainTab(targetTab, { pushHistory: false });
    }
    if (targetTab === 'po') {
      switchPOSubTab(targetSubTab, { pushHistory: false });
    } else if (targetTab === 'inventory') {
      switchInventorySubTab(targetSubTab, { pushHistory: false });
    } else if (targetTab === 'materials') {
      switchMaterialsSubTab(targetSubTab, { pushHistory: false });
    }
  });

  // Trigger New PO modal if action=newPO query parameter is present
  checkAndTriggerNewPO();
}

let hasHandledNewPO = false;
function checkAndTriggerNewPO() {
  if (hasHandledNewPO) return;
  const params = new URLSearchParams(window.location.search);
  if (params.get('action') === 'newPO') {
    hasHandledNewPO = true;
    const rawMaterialParam = params.get('rawMaterial');
    const unitParam = params.get('unit');
    const categoryParam = params.get('category') || params.get('subtab') || activePOSubTab || 'raw_materials';
    let initialItems = null;
    if (rawMaterialParam) {
      const u = unitParam || (typeof getUnitForCategoryItem === 'function' ? getUnitForCategoryItem(rawMaterialParam, categoryParam) : (typeof getUnitForRawMaterial === 'function' ? getUnitForRawMaterial(rawMaterialParam) : 'Kgs'));
      initialItems = [{
        make: '',
        raw_material: rawMaterialParam,
        hsn_code: '',
        item_description: rawMaterialParam,
        qty: '',
        unit: u,
        rate: '',
        basic: 0
      }];
    }
    const poTab = document.getElementById('tab-btn-po');
    if (poTab && !poTab.classList.contains('active')) poTab.click();
    openAddPOModal(initialItems, categoryParam);
    showToast(`Preparing Purchase Order for ${rawMaterialParam || 'item'}...`, 'info');
  }
}

/** Apply RBAC: "+ New Entry" buttons & editing only for Purchase department users or Admins */
function applyRolePermissions() {
  const isPurchaseUser = currentUser && currentUser.role === 'purchase';
  const openAddPOBtn = document.getElementById('open-add-po-btn');
  const openAddWOBtn = document.getElementById('open-add-wo-btn');
  const openAddIGRBtn = document.getElementById('open-add-igr-btn');
  const openAddBPRBtn = document.getElementById('open-add-bpr-btn');

  if (!isPurchaseUser) {
    if (openAddPOBtn) openAddPOBtn.classList.add('hidden');
    if (openAddWOBtn) openAddWOBtn.classList.add('hidden');
    if (openAddIGRBtn) openAddIGRBtn.classList.add('hidden');
    if (openAddBPRBtn) openAddBPRBtn.classList.add('hidden');
  } else {
    if (openAddPOBtn) openAddPOBtn.classList.remove('hidden');
    if (openAddWOBtn) openAddWOBtn.classList.remove('hidden');
    if (openAddIGRBtn) openAddIGRBtn.classList.remove('hidden');
    if (openAddBPRBtn) openAddBPRBtn.classList.remove('hidden');
  }
}

function setupTopNavigation() {
  const backBtn = document.getElementById('back-btn');
  if (backBtn) {
    backBtn.addEventListener('click', () => {
      // 1. If any modal is open, close it first
      const openModal = document.querySelector('.modal-backdrop:not(.hidden), .po-modal:not(.hidden)');
      if (openModal) {
        openModal.classList.add('hidden');
        return;
      }

      // 2. Sub-tab history navigation (Requirement 1 & 10)
      if (purchaseTabHistory.length > 1) {
        purchaseTabHistory.pop(); // pop current view
        const prev = purchaseTabHistory[purchaseTabHistory.length - 1];

        if (prev.mainTab !== activeMainTab) {
          activatePurchaseMainTab(prev.mainTab, { pushHistory: false, fromHistory: true });
        }
        if (prev.mainTab === 'po' && prev.poSub) {
          switchPOSubTab(prev.poSub, { pushHistory: false, fromHistory: true });
        } else if (prev.mainTab === 'inventory' && prev.invSub) {
          switchInventorySubTab(prev.invSub, { pushHistory: false, fromHistory: true });
        } else if (prev.mainTab === 'materials' && prev.matSub) {
          switchMaterialsSubTab(prev.matSub, { pushHistory: false, fromHistory: true });
        }
      } else {
        // 3. No internal history left -> return to main role dashboard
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

  const refreshBtn = document.getElementById('refresh-btn');
  if (refreshBtn) {
    refreshBtn.addEventListener('click', async () => {
      const icon = refreshBtn.querySelector('.refresh-icon');
      if (icon) {
        icon.style.transform = 'rotate(360deg)';
        setTimeout(() => { icon.style.transform = 'rotate(0deg)'; }, 600);
      }
      try {
        await Promise.all([
          loadPOEntries(),
          loadWOEntries(),
          loadIGREntries(),
          loadBPREntries(),
          loadAbstractSummary(),
          loadMaterialsData(true)
        ]);
        if (activeMainTab === 'low_stock') {
          renderLowStockTable();
        } else if (activeMainTab === 'materials') {
          renderAllMaterialsTables();
        }
        showToast('Purchase workspace refreshed', 'success');
      } catch (err) {
        console.error('Refresh error:', err);
        showToast('Purchase workspace refreshed', 'success');
      }
    });
  }

  const refreshAbstractBtn = document.getElementById('refresh-abstract-btn');
  if (refreshAbstractBtn) {
    refreshAbstractBtn.addEventListener('click', async () => {
      await loadAbstractSummary();
      showToast('Abstract summary updated', 'info');
    });
  }

  const downloadAbstractBtn = document.getElementById('download-abstract-excel-btn');
  if (downloadAbstractBtn) {
    downloadAbstractBtn.addEventListener('click', downloadAbstractExcel);
  }

  const monthSelect = document.getElementById('month-filter-select');
  if (monthSelect) {
    monthSelect.addEventListener('change', async () => {
      const activeKey = getActiveTabKey();
      tabMonthFilters[activeKey] = monthSelect.value;

      if (activeKey === 'po') {
        poCurrentPage = 1;
        await loadPOEntries();
      } else if (activeKey === 'wo') {
        woCurrentPage = 1;
        await loadWOEntries();
      } else if (activeKey === 'igr') {
        igrCurrentPage = 1;
        await loadIGREntries();
      } else if (activeKey === 'bpr') {
        bprCurrentPage = 1;
        await loadBPREntries();
      } else if (activeKey === 'abstract') {
        await loadAbstractSummary();
      } else if (activeKey === 'low_stock') {
        lowStockCurrentPage = 1;
        renderLowStockTable();
      } else {
        updateTabMonthNotices();
      }

      const monthLabel = monthSelect.value === 'all' ? 'All Months' : monthSelect.value;
      showToast(`Filtered ${activeKey.toUpperCase()} tab by ${monthLabel}`, 'info');
    });
  }

  const yearSelect = document.getElementById('year-filter-select');
  if (yearSelect) {
    yearSelect.addEventListener('change', async () => {
      const activeKey = getActiveTabKey();
      tabYearFilters[activeKey] = yearSelect.value;

      if (activeKey === 'po') {
        poCurrentPage = 1;
        await loadPOEntries();
      } else if (activeKey === 'wo') {
        woCurrentPage = 1;
        await loadWOEntries();
      } else if (activeKey === 'igr') {
        igrCurrentPage = 1;
        await loadIGREntries();
      } else if (activeKey === 'bpr') {
        bprCurrentPage = 1;
        await loadBPREntries();
      } else if (activeKey === 'abstract') {
        await loadAbstractSummary();
      } else if (activeKey === 'low_stock') {
        lowStockCurrentPage = 1;
        renderLowStockTable();
      } else {
        updateTabMonthNotices();
      }

      const yearLabel = yearSelect.value === 'all' ? 'All Years' : yearSelect.value;
      showToast(`Filtered ${activeKey.toUpperCase()} tab by year ${yearLabel}`, 'info');
    });
  }

  const exportFromDate = document.getElementById('export-from-date');
  const exportToDate = document.getElementById('export-to-date');
  const exportSupplierSelect = document.getElementById('export-supplier-select');

  [exportFromDate, exportToDate].forEach(el => {
    if (el) {
      el.addEventListener('change', () => {
        if (activeMainTab === 'po') {
          poCurrentPage = 1;
          loadPOEntries(true);
        } else if (activeMainTab === 'wo') {
          woCurrentPage = 1;
          loadWOEntries(true);
        } else if (activeSubTab === 'igr') {
          igrCurrentPage = 1;
          loadIGREntries(true);
        } else if (activeSubTab === 'bpr') {
          bprCurrentPage = 1;
          loadBPREntries(true);
        }
      });
    }
  });

  if (exportSupplierSelect) {
    exportSupplierSelect.addEventListener('change', () => {
      if (exportSupplierSelect.value === '__add_new__') {
        const newSupplier = prompt('Enter new Supplier Name:');
        if (newSupplier && newSupplier.trim()) {
          const cleanName = newSupplier.trim();
          saveCustomSupplier(cleanName);
          populateSupplierDropdowns();
          exportSupplierSelect.value = cleanName;
          showToast(`Added new supplier "${cleanName}"`, 'success');
        } else {
          exportSupplierSelect.value = 'all';
        }
      }

      if (activeMainTab === 'po') {
        poCurrentPage = 1;
        loadPOEntries(true);
      } else if (activeMainTab === 'wo') {
        woCurrentPage = 1;
        loadWOEntries(true);
      } else {
        const activeKey = getActiveTabKey();
        if (activeKey === 'igr') {
          igrCurrentPage = 1;
          loadIGREntries(true);
        } else if (activeKey === 'bpr') {
          bprCurrentPage = 1;
          loadBPREntries(true);
        }
      }
    });
  }

  const exportTermsSelect = document.getElementById('export-terms-select');
  if (exportTermsSelect) {
    exportTermsSelect.addEventListener('change', () => {
      if (activeMainTab === 'po') {
        poCurrentPage = 1;
        loadPOEntries(true);
      } else if (activeMainTab === 'wo') {
        woCurrentPage = 1;
        loadWOEntries(true);
      }
    });
  }

  // PO-specific Calendar & Supplier Export Controls
  const poExportFromDate = document.getElementById('po-export-from-date');
  const poExportToDate = document.getElementById('po-export-to-date');
  const poExportSupplierSelect = document.getElementById('po-export-supplier-select');
  const poExportBtn = document.getElementById('po-export-excel-btn');

  [poExportFromDate, poExportToDate].forEach(el => {
    if (el) {
      ['change', 'input'].forEach(evt => {
        el.addEventListener(evt, () => {
          poCurrentPage = 1;
          loadPOEntries(true);
        });
      });
    }
  });

  if (poExportSupplierSelect) {
    poExportSupplierSelect.addEventListener('change', () => {
      if (poExportSupplierSelect.value === '__add_new__') {
        const newSupplier = prompt('Enter new Supplier Name:');
        if (newSupplier && newSupplier.trim()) {
          const cleanName = newSupplier.trim();
          saveCustomSupplier(cleanName);
          populateSupplierDropdowns();
          poExportSupplierSelect.value = cleanName;
          showToast(`Added new supplier "${cleanName}"`, 'success');
        } else {
          poExportSupplierSelect.value = 'all';
        }
      }
      poCurrentPage = 1;
      loadPOEntries(true);
    });
  }

  const poStatusBtns = document.querySelectorAll('.po-status-btn');
  poStatusBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      poStatusBtns.forEach(b => b.classList.remove('active', 'btn-primary'));
      btn.classList.add('active');
      
      // Update styling based on active state
      poStatusBtns.forEach(b => {
        if (b.classList.contains('active')) {
          b.style.background = '#4f46e5';
          b.style.color = '#fff';
        } else {
          b.style.background = 'transparent';
          b.style.color = '#475569';
        }
      });

      currentPOStatusFilter = btn.getAttribute('data-status') || 'all';
      poCurrentPage = 1;
      loadPOEntries(true);
    });
  });

  if (poExportBtn) {
    poExportBtn.addEventListener('click', exportInventoryToExcel);
  }

  // WO-specific Calendar, Vendor & Status Export Controls
  const woExportFromDate = document.getElementById('wo-export-from-date');
  const woExportToDate = document.getElementById('wo-export-to-date');
  const woExportVendorSelect = document.getElementById('wo-export-vendor-select');
  const woExportTermsSelect = document.getElementById('wo-export-terms-select');
  const woExportBtn = document.getElementById('wo-export-excel-btn');

  [woExportFromDate, woExportToDate].forEach(el => {
    if (el) {
      el.addEventListener('change', () => {
        woCurrentPage = 1;
        loadWOEntries(true);
      });
    }
  });

  if (woExportVendorSelect) {
    woExportVendorSelect.addEventListener('change', () => {
      if (woExportVendorSelect.value === '__add_new__') {
        const newVendor = prompt('Enter new Contractor / Vendor Name:');
        if (newVendor && newVendor.trim()) {
          const cleanName = newVendor.trim();
          saveCustomSupplier(cleanName);
          populateSupplierDropdowns();
          woExportVendorSelect.value = cleanName;
          showToast(`Added new contractor/vendor "${cleanName}"`, 'success');
        } else {
          woExportVendorSelect.value = 'all';
        }
      }
      woCurrentPage = 1;
      loadWOEntries(true);
    });
  }

  if (woExportTermsSelect) {
    woExportTermsSelect.addEventListener('change', () => {
      woCurrentPage = 1;
      loadWOEntries(true);
    });
  }

  const woStatusBtns = document.querySelectorAll('.wo-status-btn');
  woStatusBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      woStatusBtns.forEach(b => b.classList.remove('active', 'btn-primary'));
      btn.classList.add('active');
      
      woStatusBtns.forEach(b => {
        if (b.classList.contains('active')) {
          b.style.background = '#4f46e5';
          b.style.color = '#fff';
        } else {
          b.style.background = 'transparent';
          b.style.color = '#475569';
        }
      });

      currentWOStatusFilter = btn.getAttribute('data-status') || 'all';
      woCurrentPage = 1;
      loadWOEntries(true);
    });
  });

  if (woExportBtn) {
    woExportBtn.addEventListener('click', exportWOExcel);
  }

  const subpanelSupplierSelect = document.getElementById('supplier-subpanel-select');
  if (subpanelSupplierSelect) {
    subpanelSupplierSelect.addEventListener('change', () => {
      if (exportSupplierSelect) exportSupplierSelect.value = subpanelSupplierSelect.value;
      loadSupplierView();
    });
  }

  const exportBtn = document.getElementById('export-excel-btn');
  if (exportBtn) {
    exportBtn.addEventListener('click', exportInventoryToExcel);
  }
}

function activatePurchaseMainTab(tabKey, options = {}) {
  if (!tabKey) return;
  const pushHistory = options.pushHistory === true;
  const changed = activeMainTab !== tabKey;
  activeMainTab = tabKey;
  if (!options.fromHistory) recordPurchaseTabHistory(tabKey, activePOSubTab, activeSubTab, activeMaterialsSubTab);

  const mainTabBtns = document.querySelectorAll('.purchase-tab-btn');
  const poSubtabsBar = document.getElementById('po-subtabs-bar');
  const subtabsBar = document.getElementById('inventory-subtabs-bar');
  const materialsSubtabsBar = document.getElementById('materials-subtabs-bar');
  const attendanceSubtabsBar = document.getElementById('attendance-subtabs-bar');

  mainTabBtns.forEach(b => {
    b.classList.toggle('active', b.dataset.tab === tabKey);
  });

  document.querySelectorAll('.purchase-content-panel').forEach(panel => {
    panel.classList.add('hidden');
  });

  const targetPanel = document.getElementById(`panel-${tabKey}`);
  if (targetPanel) {
    targetPanel.classList.remove('hidden');
  }

  if (tabKey === 'po') {
    poSubtabsBar && poSubtabsBar.classList.remove('hidden');
    subtabsBar && subtabsBar.classList.add('hidden');
    materialsSubtabsBar && materialsSubtabsBar.classList.add('hidden');
    attendanceSubtabsBar && attendanceSubtabsBar.classList.add('hidden');
    updateMonthFilterVisibility();
    switchPOSubTab(activePOSubTab, { pushHistory: false });
  } else if (tabKey === 'wo') {
    poSubtabsBar && poSubtabsBar.classList.add('hidden');
    subtabsBar && subtabsBar.classList.add('hidden');
    materialsSubtabsBar && materialsSubtabsBar.classList.add('hidden');
    attendanceSubtabsBar && attendanceSubtabsBar.classList.add('hidden');
    updateMonthFilterVisibility();
    loadWOEntries(true);
  } else if (tabKey === 'inventory') {
    poSubtabsBar && poSubtabsBar.classList.add('hidden');
    subtabsBar && subtabsBar.classList.remove('hidden');
    materialsSubtabsBar && materialsSubtabsBar.classList.add('hidden');
    attendanceSubtabsBar && attendanceSubtabsBar.classList.add('hidden');
    switchInventorySubTab(activeSubTab, { pushHistory: false });
  } else if (tabKey === 'materials') {
    poSubtabsBar && poSubtabsBar.classList.add('hidden');
    subtabsBar && subtabsBar.classList.add('hidden');
    materialsSubtabsBar && materialsSubtabsBar.classList.remove('hidden');
    attendanceSubtabsBar && attendanceSubtabsBar.classList.add('hidden');
    loadMaterialsData(true);
    switchMaterialsSubTab(activeMaterialsSubTab, { pushHistory: false });
  } else if (tabKey === 'low_stock') {
    poSubtabsBar && poSubtabsBar.classList.add('hidden');
    subtabsBar && subtabsBar.classList.add('hidden');
    materialsSubtabsBar && materialsSubtabsBar.classList.add('hidden');
    attendanceSubtabsBar && attendanceSubtabsBar.classList.add('hidden');
    updateMonthFilterVisibility();
    renderLowStockTable();
  } else if (tabKey === 'attendence') {
    poSubtabsBar && poSubtabsBar.classList.add('hidden');
    subtabsBar && subtabsBar.classList.add('hidden');
    materialsSubtabsBar && materialsSubtabsBar.classList.add('hidden');
    attendanceSubtabsBar && attendanceSubtabsBar.classList.remove('hidden');
    updateMonthFilterVisibility();
    switchAttendanceSubTab(activeAttendanceSubTab);
  } else {
    poSubtabsBar && poSubtabsBar.classList.add('hidden');
    subtabsBar && subtabsBar.classList.add('hidden');
    materialsSubtabsBar && materialsSubtabsBar.classList.add('hidden');
    attendanceSubtabsBar && attendanceSubtabsBar.classList.add('hidden');
    updateMonthFilterVisibility();
  }

  syncPurchaseURLState({ pushHistory: pushHistory && changed });
}

function switchPOSubTab(subtabKey, options = {}) {
  const pushHistory = options.pushHistory === true;
  const changed = activePOSubTab !== subtabKey;
  activePOSubTab = subtabKey || 'raw_materials';
  if (!options.fromHistory) recordPurchaseTabHistory(activeMainTab, activePOSubTab, activeSubTab, activeMaterialsSubTab);

  const poSubTabBtns = document.querySelectorAll('.po-subtab-btn');
  poSubTabBtns.forEach(b => {
    b.classList.toggle('active', b.dataset.subtab === activePOSubTab);
  });

  poCurrentPage = 1;
  loadPOEntries(true);
  syncPurchaseURLState({ pushHistory: pushHistory && changed });
}

function setupPurchaseTabs() {
  const mainTabBtns = document.querySelectorAll('.purchase-tab-btn');
  const poSubTabBtns = document.querySelectorAll('.po-subtab-btn');
  const subTabBtns = document.querySelectorAll('.purchase-subtab-btn');

  mainTabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const tabKey = btn.dataset.tab;
      if (!tabKey) return;
      activatePurchaseMainTab(tabKey, { pushHistory: true });
    });
  });

  poSubTabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const subtabKey = btn.dataset.subtab;
      if (!subtabKey) return;
      switchPOSubTab(subtabKey, { pushHistory: true });
    });
  });

  subTabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const subtabKey = btn.dataset.subtab;
      if (!subtabKey) return;
      switchInventorySubTab(subtabKey, { pushHistory: true });
    });
  });
}

function switchInventorySubTab(subtabKey, options = {}) {
  const pushHistory = options.pushHistory === true;
  const changed = activeSubTab !== subtabKey;
  activeSubTab = subtabKey;
  const subTabBtns = document.querySelectorAll('.purchase-subtab-btn');

  subTabBtns.forEach(b => {
    if (b.dataset.subtab === subtabKey) {
      b.classList.add('active');
    } else {
      b.classList.remove('active');
    }
  });

  document.querySelectorAll('.inventory-subpanel').forEach(subpanel => {
    subpanel.classList.add('hidden');
  });

  const targetSubpanel = document.getElementById(`subpanel-${subtabKey}`);
  if (targetSubpanel) {
    targetSubpanel.classList.remove('hidden');
  }

  // Toggle download-container visibility: show only on igr and bpr sub-tabs
  const dlContainer = document.getElementById('inventory-download-container');
  if (dlContainer) {
    if (subtabKey === 'igr' || subtabKey === 'bpr') {
      dlContainer.style.display = 'flex';
      dlContainer.classList.remove('hidden');
    } else {
      dlContainer.style.display = 'none';
      dlContainer.classList.add('hidden');
    }
  }

  updateMonthFilterVisibility();

  if (subtabKey === 'abstract') {
    loadAbstractSummary();
  }

  syncPurchaseURLState({ pushHistory: pushHistory && changed });
}

// ─── PO CATEGORY SELECTION POPUP LOGIC ──────────────────────────────────────

function openSelectPOCategoryModal(preSelectedCat) {
  const modal = document.getElementById('modal-select-po-category');
  if (!modal) return;

  const targetCategory = preSelectedCat || currentAddPOCategory || activePOSubTab || 'raw_materials';
  const choiceCards = modal.querySelectorAll('.po-category-choice-card');
  choiceCards.forEach(card => {
    const cat = card.dataset.category;
    card.classList.toggle('active-choice', cat === targetCategory);
  });

  modal.classList.remove('hidden');
}

function closeSelectPOCategoryModal() {
  const modal = document.getElementById('modal-select-po-category');
  if (modal) modal.classList.add('hidden');
}

function setupSelectPOCategoryModal() {
  const modal = document.getElementById('modal-select-po-category');
  const closeBtn = document.getElementById('close-select-po-category-modal');
  const cancelBtn = document.getElementById('cancel-select-po-category-modal');
  const choiceCards = modal ? modal.querySelectorAll('.po-category-choice-card') : [];

  [closeBtn, cancelBtn].forEach(b => {
    b && b.addEventListener('click', closeSelectPOCategoryModal);
  });

  choiceCards.forEach(card => {
    card.addEventListener('click', () => {
      const chosenCategory = card.dataset.category;
      if (!chosenCategory) return;

      closeSelectPOCategoryModal();

      // Check if modal-add-po is currently open (user clicked "Change" inside PO modal)
      const poModal = document.getElementById('modal-add-po');
      const isPOModalOpen = poModal && !poModal.classList.contains('hidden');

      if (isPOModalOpen) {
        currentAddPOCategory = chosenCategory;
        updatePOModalCategoryHeader();
        const currentItems = getPOModalItemsData();
        renderPOItemRows(currentItems);
        switchPOSubTab(chosenCategory, { pushHistory: true });
        showToast(`Category switched to ${getCategoryDisplayName(chosenCategory)}`, 'info');
      } else {
        switchPOSubTab(chosenCategory, { pushHistory: true });
        openAddPOModal(null, chosenCategory);
      }
    });
  });
}

// ─── MODALS & CALCULATION LOGIC ─────────────────────────────────────────────

function setupModalsAndCalculations() {
  setupSelectPOCategoryModal();

  // Modal toggles for PO
  const modalAddPO = document.getElementById('modal-add-po');
  const openAddPOBtn = document.getElementById('open-add-po-btn');
  const closeAddPOBtn = document.getElementById('close-add-po-modal');
  const cancelAddPOBtn = document.getElementById('cancel-add-po-modal');
  const savePOBtn = document.getElementById('save-po-btn');
  const addPOItemBtn = document.getElementById('po-add-item-btn');
  const switchCatBtn = document.getElementById('po-switch-category-btn');

  if (openAddPOBtn) {
    openAddPOBtn.addEventListener('click', () => {
      openSelectPOCategoryModal(activePOSubTab);
    });
  }
  if (switchCatBtn) {
    switchCatBtn.addEventListener('click', (e) => {
      e.preventDefault();
      openSelectPOCategoryModal(currentAddPOCategory);
    });
  }
  [closeAddPOBtn, cancelAddPOBtn].forEach(b => {
    b && b.addEventListener('click', () => modalAddPO && modalAddPO.classList.add('hidden'));
  });
  if (savePOBtn) {
    savePOBtn.addEventListener('click', submitPOEntry);
  }
  if (addPOItemBtn) {
    addPOItemBtn.addEventListener('click', () => {
      const currentItems = getPOModalItemsData();
      const defaultUnit = (currentAddPOCategory === 'raw_materials') ? 'Kgs' : 'NOS';
      currentItems.push({
        make: '',
        raw_material: '',
        hsn_code: '',
        item_description: '',
        qty: '',
        unit: defaultUnit,
        rate: '',
        basic: 0
      });
      renderPOItemRows(currentItems);
      const allCards = document.querySelectorAll('#po-items-container .po-item-card');
      if (allCards.length > 0) {
        const lastCard = allCards[allCards.length - 1];
        lastCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        lastCard.querySelector('.po-item-make')?.focus();
      }
    });
  }

  // Auto Calculations & Unit Assignments for PO
  const poDateInput = document.getElementById('po-date');
  const poMonthPreview = document.getElementById('po-month-preview');
  if (poDateInput) {
    poDateInput.addEventListener('change', () => {
      if (poMonthPreview) poMonthPreview.value = getRealTimeMonth(poDateInput.value);
    });
  }

  const poSupplierSelect = document.getElementById('po-supplier-select');
  if (poSupplierSelect) {
    poSupplierSelect.classList.add('custom-search-input-field');
    poSupplierSelect.addEventListener('change', () => {
      const val = poSupplierSelect.value.trim();
      if (val && val !== '—') {
        saveCustomSupplier(val);
        populateSupplierDropdowns();
      }
    });
    poSupplierSelect.addEventListener('focus', () => {
      showSearchableDropdown(poSupplierSelect, getAllSuppliersList, (selectedVal) => {
        saveCustomSupplier(selectedVal);
        populateSupplierDropdowns();
      });
    });
    poSupplierSelect.addEventListener('click', () => {
      showSearchableDropdown(poSupplierSelect, getAllSuppliersList, (selectedVal) => {
        saveCustomSupplier(selectedVal);
        populateSupplierDropdowns();
      });
    });
  }

  document.querySelectorAll('.po-calc-trigger').forEach(el => {
    el.addEventListener('input', recalculatePOModalFields);
    el.addEventListener('change', recalculatePOModalFields);
  });

  const poPaymentTermsSelect = document.getElementById('po-payment-terms-days');
  if (poPaymentTermsSelect) {
    poPaymentTermsSelect.addEventListener('change', handlePOPaymentTermsDaysChange);
  }

  // Modal toggles for WO (Work Order)
  const modalAddWO = document.getElementById('modal-add-wo');
  const openAddWOBtn = document.getElementById('open-add-wo-btn');
  const closeAddWOBtn = document.getElementById('close-add-wo-modal');
  const cancelAddWOBtn = document.getElementById('cancel-add-wo-modal');
  const saveWOBtn = document.getElementById('save-wo-btn');
  const addWOItemBtn = document.getElementById('wo-add-item-btn');

  if (openAddWOBtn) {
    openAddWOBtn.addEventListener('click', openAddWOModal);
  }
  [closeAddWOBtn, cancelAddWOBtn].forEach(b => {
    b && b.addEventListener('click', () => modalAddWO && modalAddWO.classList.add('hidden'));
  });
  if (saveWOBtn) {
    saveWOBtn.addEventListener('click', submitWOEntry);
  }
  if (addWOItemBtn) {
    addWOItemBtn.addEventListener('click', () => {
      const currentItems = getWOModalItemsData();
      currentItems.push({
        hsn_code: '-',
        item_description: '',
        qty: '',
        unit: 'Sqmt',
        rate: '',
        basic: 0
      });
      renderWOItemRows(currentItems);
      const allCards = document.querySelectorAll('#wo-items-container .wo-item-card');
      if (allCards.length > 0) {
        const lastCard = allCards[allCards.length - 1];
        lastCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        lastCard.querySelector('.wo-item-desc')?.focus();
      }
    });
  }

  // Auto Calculations for WO
  const woDateInput = document.getElementById('wo-date');
  const woMonthPreview = document.getElementById('wo-month-preview');
  if (woDateInput) {
    woDateInput.addEventListener('change', () => {
      if (woMonthPreview) woMonthPreview.value = getRealTimeMonth(woDateInput.value);
    });
  }

  const woVendorSelect = document.getElementById('wo-vendor-select');
  if (woVendorSelect) {
    woVendorSelect.classList.add('custom-search-input-field');
    woVendorSelect.addEventListener('change', () => {
      const val = woVendorSelect.value.trim();
      if (val && val !== '—') {
        saveCustomSupplier(val);
        populateSupplierDropdowns();
      }
    });
    woVendorSelect.addEventListener('focus', () => {
      showSearchableDropdown(woVendorSelect, getAllSuppliersList, (selectedVal) => {
        saveCustomSupplier(selectedVal);
        populateSupplierDropdowns();
      });
    });
    woVendorSelect.addEventListener('click', () => {
      showSearchableDropdown(woVendorSelect, getAllSuppliersList, (selectedVal) => {
        saveCustomSupplier(selectedVal);
        populateSupplierDropdowns();
      });
    });
  }

  document.querySelectorAll('.wo-calc-trigger').forEach(el => {
    el.addEventListener('input', recalculateWOModalFields);
    el.addEventListener('change', recalculateWOModalFields);
  });
  // Modal toggles for IGR
  const modalAddIGR = document.getElementById('modal-add-igr');
  const openAddIGRBtn = document.getElementById('open-add-igr-btn');
  const closeAddIGRBtn = document.getElementById('close-add-igr-modal');
  const cancelAddIGRBtn = document.getElementById('cancel-add-igr-modal');
  const saveIGRBtn = document.getElementById('save-igr-btn');
  const addIgrDescBtn = document.getElementById('igr-add-desc-btn');

  if (openAddIGRBtn) {
    openAddIGRBtn.addEventListener('click', () => {
      resetIGRForm();
      const nextSl = currentIGREntries.length + 1;
      const slPreview = document.getElementById('igr-sl-no-preview');
      if (slPreview) slPreview.value = `#${nextSl}`;

      modalAddIGR && modalAddIGR.classList.remove('hidden');
    });
  }
  [closeAddIGRBtn, cancelAddIGRBtn].forEach(b => {
    b && b.addEventListener('click', () => modalAddIGR && modalAddIGR.classList.add('hidden'));
  });

  if (addIgrDescBtn) {
    addIgrDescBtn.addEventListener('click', () => {
      addIGRItemRow('', '');
    });
  }

  // Modal toggles for BPR
  const modalAddBPR = document.getElementById('modal-add-bpr');
  const openAddBPRBtn = document.getElementById('open-add-bpr-btn');
  const closeAddBPRBtn = document.getElementById('close-add-bpr-modal');
  const cancelAddBPRBtn = document.getElementById('cancel-add-bpr-modal');
  const saveBPRBtn = document.getElementById('save-bpr-btn');

  if (openAddBPRBtn) {
    openAddBPRBtn.addEventListener('click', () => {
      resetBPRForm();
      const nextSl = currentBPREntries.length + 1;
      const slPreview = document.getElementById('bpr-sl-no-preview');
      if (slPreview) slPreview.value = `#${nextSl}`;

      modalAddBPR && modalAddBPR.classList.remove('hidden');
    });
  }
  [closeAddBPRBtn, cancelAddBPRBtn].forEach(b => {
    b && b.addEventListener('click', () => modalAddBPR && modalAddBPR.classList.add('hidden'));
  });

  const bprSupplierInput = document.getElementById('bpr-supplier');
  if (bprSupplierInput) {
    bprSupplierInput.classList.add('custom-search-input-field');
    bprSupplierInput.addEventListener('change', () => {
      const val = bprSupplierInput.value.trim();
      if (val && val !== '—') {
        saveCustomSupplier(val);
        populateSupplierDropdowns();
      }
    });
    const openBprSupDropdown = () => {
      showSearchableDropdown(bprSupplierInput, getAllSuppliersList, (selectedVal) => {
        saveCustomSupplier(selectedVal);
        populateSupplierDropdowns();
      });
    };
    bprSupplierInput.addEventListener('focus', openBprSupDropdown);
    bprSupplierInput.addEventListener('click', openBprSupDropdown);
  }

  const addBprItemBtn = document.getElementById('bpr-add-item-btn');
  const bprRoundOffInput = document.getElementById('bpr-round-off');
  if (bprRoundOffInput) {
    bprRoundOffInput.addEventListener('input', calculateBPRTotalOnly);
  }
  if (addBprItemBtn) {
    addBprItemBtn.addEventListener('click', () => addBPRItemRow());
  }

  // Auto Calculations for IGR
  const igrDateInput = document.getElementById('igr-date');
  const igrMonthPreview = document.getElementById('igr-month-preview');
  if (igrDateInput) {
    igrDateInput.addEventListener('change', () => {
      if (igrMonthPreview) igrMonthPreview.value = getRealTimeMonth(igrDateInput.value);
    });
  }

  // Searchable dropdown for Supplier and PO in IGR
  const igrSup = document.getElementById('igr-supplier-name');
  const igrPoSelect = document.getElementById('igr-po-select');

  if (igrSup) {
    const handleSupOpen = () => {
      showSearchableDropdown(igrSup, getAllSuppliersList, (val) => {
        igrSup.value = val;
        fetchAllBranchPOs(true).then(() => {
          if (igrPoSelect && igrPoSelect.value) {
            const validPOs = getPOsForSupplierList(val);
            if (!validPOs.includes(igrPoSelect.value)) {
              igrPoSelect.value = '';
            }
          }
        });
      });
    };
    igrSup.addEventListener('focus', handleSupOpen);
    igrSup.addEventListener('click', handleSupOpen);
  }

  if (igrPoSelect) {
    const handlePoOpen = () => {
      fetchAllBranchPOs().then(() => {
        showSearchableDropdown(igrPoSelect, () => getPOsForSupplierList(igrSup ? igrSup.value : ''), (val) => {
          igrPoSelect.value = val;
          handleIGRPOSelection(val);
        });
      });
    };
    igrPoSelect.addEventListener('focus', handlePoOpen);
    igrPoSelect.addEventListener('click', handlePoOpen);
  }

  // Explicit calculation triggers for Transport, Round Off & Labour
  const igrTransInp = document.getElementById('igr-transport');
  const igrRoundInp = document.getElementById('igr-round-off');
  const igrLabInp = document.getElementById('igr-labour-charges');
  [igrTransInp, igrRoundInp, igrLabInp].forEach(inp => {
    if (inp) {
      inp.addEventListener('input', calculateIGRForm);
      inp.addEventListener('change', calculateIGRForm);
    }
  });

  document.querySelectorAll('.igr-calc-trigger, #igr-tax-mode').forEach(el => {
    el.addEventListener('input', calculateIGRForm);
    el.addEventListener('change', calculateIGRForm);
  });
  document.querySelectorAll('.igr-val-trigger').forEach(el => {
    el.addEventListener('input', calculateIGRTotalOnly);
    el.addEventListener('change', calculateIGRTotalOnly);
  });

  // Save / Update IGR
  if (saveIGRBtn) {
    saveIGRBtn.addEventListener('click', submitIGREntry);
  }

  // Save / Update BPR
  if (saveBPRBtn) {
    saveBPRBtn.addEventListener('click', submitBPREntry);
  }
}

function addIGRItemRow(itemData = {}) {
  const container = document.getElementById('igr-descriptions-container');
  if (!container) return;

  const rowIdx = container.querySelectorAll('.igr-item-card').length + 1;
  const card = document.createElement('div');
  card.className = 'igr-item-card';
  card.style.cssText = 'background:#ffffff; border:1.5px solid #e2e8f0; border-radius:8px; padding:12px; display:flex; flex-direction:column; gap:10px; box-shadow:0 1px 3px rgba(0,0,0,0.03); position:relative;';

  const desc = escapeHtml(itemData.description || '');
  const qtyVal = (itemData.qty !== undefined && itemData.qty !== null && itemData.qty !== '') ? itemData.qty : '';
  const unitVal = itemData.unit || (itemData.description ? getUnitForRawMaterial(itemData.description) : 'NOS');
  const rateVal = (itemData.rate !== undefined && itemData.rate !== null && itemData.rate !== '') ? itemData.rate : '';
  const matVal = (itemData.material_value !== undefined && itemData.material_value !== null && itemData.material_value !== '') ? itemData.material_value : (((parseFloat(qtyVal) || 0) * (parseFloat(rateVal) || 0)) || '');
  const taxableVal = (itemData.taxable_value !== undefined && itemData.taxable_value !== null && itemData.taxable_value !== '') ? itemData.taxable_value : (matVal || '');
  const taxMode = itemData.tax_mode || '18_intra';
  const igstVal = (itemData.igst !== undefined && itemData.igst !== null && itemData.igst !== '') ? itemData.igst : '';
  const cgstVal = (itemData.cgst !== undefined && itemData.cgst !== null && itemData.cgst !== '') ? itemData.cgst : '';
  const sgstVal = (itemData.sgst !== undefined && itemData.sgst !== null && itemData.sgst !== '') ? itemData.sgst : '';

  card.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid #f1f5f9; padding-bottom:6px;">
      <span class="igr-item-card-title" style="font-size:0.8rem; font-weight:700; color:var(--accent);">📌 Item #${rowIdx}</span>
      <button type="button" class="btn-remove-igr-row" style="background:#fee2e2; color:#ef4444; border:1px solid #fca5a5; border-radius:6px; padding:2px 8px; font-size:0.75rem; cursor:pointer; font-weight:700; transition:all 0.15s ease;" title="Remove this item">✕ Remove</button>
    </div>
    
    <div class="form-group" style="margin:0;">
      <label class="form-label" style="font-size:0.75rem; font-weight:700; color:#334155;">Description *</label>
      <input class="form-input igr-item-desc" type="text" placeholder="e.g. Supreme 9mm" value="${desc}">
    </div>

    <div style="display:grid; grid-template-columns: 1fr 1fr 1fr 1fr; gap:10px;">
      <div class="form-group" style="margin:0;">
        <label class="form-label" style="font-size:0.75rem; font-weight:700; color:#334155; white-space:nowrap;">Qty</label>
        <input class="form-input igr-item-qty igr-calc-trigger" type="number" step="0.01" placeholder="0.00" value="${qtyVal}">
      </div>
      <div class="form-group" style="margin:0;">
        <label class="form-label" style="font-size:0.75rem; font-weight:700; color:#334155; white-space:nowrap;">Unit</label>
        <select class="form-select igr-item-unit" style="font-size:0.82rem; font-weight:600;">
          ${getUnitOptionsHtml(unitVal)}
        </select>
      </div>
      <div class="form-group" style="margin:0;">
        <label class="form-label" style="font-size:0.75rem; font-weight:700; color:#334155; white-space:nowrap;">Rate (₹)</label>
        <input class="form-input igr-item-rate igr-calc-trigger" type="number" step="0.01" placeholder="0.00" value="${rateVal}">
      </div>
      <div class="form-group" style="margin:0;">
        <label class="form-label" style="font-size:0.75rem; font-weight:700; color:#334155; white-space:nowrap;">Material Value (₹)</label>
        <input class="form-input igr-item-mat igr-calc-trigger" type="number" step="0.01" placeholder="0.00" value="${matVal}">
      </div>
    </div>

    <div style="display:grid; grid-template-columns: 1.2fr 1.8fr; gap:10px;">
      <div class="form-group" style="margin:0;">
        <label class="form-label" style="font-size:0.75rem; font-weight:700; color:#334155;">Taxable Value (₹)</label>
        <input class="form-input igr-item-taxable igr-calc-trigger" type="number" step="0.01" placeholder="0.00" value="${taxableVal}">
      </div>
      <div class="form-group" style="margin:0;">
        <label class="form-label" style="font-size:0.75rem; font-weight:700; color:#334155;">Tax Mode</label>
        <select class="form-select igr-item-tax-mode" style="font-size:0.82rem; font-weight:600;">
          <option value="18_intra" ${taxMode === '18_intra' || taxMode === 'cgst9_sgst9' ? 'selected' : ''}>18% GST (9% CGST + 9% SGST)</option>
          <option value="18_inter" ${taxMode === '18_inter' || taxMode === 'igst18' ? 'selected' : ''}>18% IGST (Integrated Tax)</option>
          <option value="9_intra" ${taxMode === '9_intra' ? 'selected' : ''}>9% GST (4.5% CGST + 4.5% SGST)</option>
          <option value="9_inter" ${taxMode === '9_inter' ? 'selected' : ''}>9% IGST (Integrated Tax)</option>
          <option value="12_intra" ${taxMode === '12_intra' ? 'selected' : ''}>12% GST (6% CGST + 6% SGST)</option>
          <option value="12_inter" ${taxMode === '12_inter' ? 'selected' : ''}>12% IGST (Integrated Tax)</option>
          <option value="5_intra" ${taxMode === '5_intra' ? 'selected' : ''}>5% GST (2.5% CGST + 2.5% SGST)</option>
          <option value="5_inter" ${taxMode === '5_inter' ? 'selected' : ''}>5% IGST (Integrated Tax)</option>
          <option value="28_intra" ${taxMode === '28_intra' ? 'selected' : ''}>28% GST (14% CGST + 14% SGST)</option>
          <option value="28_inter" ${taxMode === '28_inter' ? 'selected' : ''}>28% IGST (Integrated Tax)</option>
          <option value="0" ${taxMode === '0' ? 'selected' : ''}>0% (Nil / Exempt)</option>
          <option value="custom" ${taxMode === 'custom' ? 'selected' : ''}>Custom / Manual Entry</option>
        </select>
      </div>
    </div>

    <div style="display:grid; grid-template-columns: 1fr 1fr 1fr; gap:10px;">
      <div class="form-group" style="margin:0;">
        <label class="form-label" style="font-size:0.72rem; color:#64748b;">IGST (₹)</label>
        <input class="form-input igr-item-igst igr-val-trigger" type="number" step="0.01" placeholder="0.00" value="${igstVal}">
      </div>
      <div class="form-group" style="margin:0;">
        <label class="form-label" style="font-size:0.72rem; color:#64748b;">CGST (₹)</label>
        <input class="form-input igr-item-cgst igr-val-trigger" type="number" step="0.01" placeholder="0.00" value="${cgstVal}">
      </div>
      <div class="form-group" style="margin:0;">
        <label class="form-label" style="font-size:0.72rem; color:#64748b;">SGST (₹)</label>
        <input class="form-input igr-item-sgst igr-val-trigger" type="number" step="0.01" placeholder="0.00" value="${sgstVal}">
      </div>
    </div>
  `;

  // Remove listener
  const removeBtn = card.querySelector('.btn-remove-igr-row');
  removeBtn.addEventListener('click', () => {
    const allCards = container.querySelectorAll('.igr-item-card');
    if (allCards.length > 1) {
      card.remove();
      renumberIGRCards();
      calculateIGRForm();
    } else {
      card.querySelector('.igr-item-desc').value = '';
      if (card.querySelector('.igr-item-qty')) card.querySelector('.igr-item-qty').value = '';
      if (card.querySelector('.igr-item-rate')) card.querySelector('.igr-item-rate').value = '';
      card.querySelector('.igr-item-mat').value = '';
      card.querySelector('.igr-item-taxable').value = '';
      card.querySelector('.igr-item-igst').value = '';
      card.querySelector('.igr-item-cgst').value = '';
      card.querySelector('.igr-item-sgst').value = '';
      calculateIGRForm();
    }
  });

  const qtyInput = card.querySelector('.igr-item-qty');
  const rateInput = card.querySelector('.igr-item-rate');
  const matInput = card.querySelector('.igr-item-mat');
  const taxableInput = card.querySelector('.igr-item-taxable');
  const taxModeSelect = card.querySelector('.igr-item-tax-mode');
  const igstInput = card.querySelector('.igr-item-igst');
  const cgstInput = card.querySelector('.igr-item-cgst');
  const sgstInput = card.querySelector('.igr-item-sgst');

  function calculateCardTax() {
    const matVal = parseFloat(matInput.value) || 0;
    if (document.activeElement !== taxableInput) {
      taxableInput.value = matVal > 0 ? matVal.toFixed(2) : '';
    }
    const cardTaxable = parseFloat(taxableInput.value) || 0;
    const mode = taxModeSelect.value;
    let cardIgst = 0, cardCgst = 0, cardSgst = 0;

    if (mode === '18_intra' || mode === 'cgst9_sgst9') {
      cardCgst = cardTaxable * 0.09;
      cardSgst = cardTaxable * 0.09;
    } else if (mode === '18_inter' || mode === 'igst18') {
      cardIgst = cardTaxable * 0.18;
    } else if (mode === '9_intra') {
      cardCgst = cardTaxable * 0.045;
      cardSgst = cardTaxable * 0.045;
    } else if (mode === '9_inter') {
      cardIgst = cardTaxable * 0.09;
    } else if (mode === '12_intra') {
      cardCgst = cardTaxable * 0.06;
      cardSgst = cardTaxable * 0.06;
    } else if (mode === '12_inter') {
      cardIgst = cardTaxable * 0.12;
    } else if (mode === '5_intra') {
      cardCgst = cardTaxable * 0.025;
      cardSgst = cardTaxable * 0.025;
    } else if (mode === '5_inter') {
      cardIgst = cardTaxable * 0.05;
    } else if (mode === '28_intra') {
      cardCgst = cardTaxable * 0.14;
      cardSgst = cardTaxable * 0.14;
    } else if (mode === '28_inter') {
      cardIgst = cardTaxable * 0.28;
    } else if (mode === '0') {
      cardIgst = 0;
      cardCgst = 0;
      cardSgst = 0;
    }

    if (mode !== 'custom') {
      igstInput.value = cardIgst > 0 ? cardIgst.toFixed(2) : '';
      cgstInput.value = cardCgst > 0 ? cardCgst.toFixed(2) : '';
      sgstInput.value = cardSgst > 0 ? cardSgst.toFixed(2) : '';
    }

    calculateIGRForm();
  }

  function handleQtyRateCalc() {
    const q = parseFloat(qtyInput.value) || 0;
    const r = parseFloat(rateInput.value) || 0;
    if (q > 0 && r > 0) {
      matInput.value = (q * r).toFixed(2);
    }
    calculateCardTax();
  }

  qtyInput.addEventListener('input', handleQtyRateCalc);
  rateInput.addEventListener('input', handleQtyRateCalc);
  matInput.addEventListener('input', calculateCardTax);
  taxableInput.addEventListener('input', calculateCardTax);
  taxModeSelect.addEventListener('change', calculateCardTax);
  igstInput.addEventListener('input', calculateIGRForm);
  cgstInput.addEventListener('input', calculateIGRForm);
  sgstInput.addEventListener('input', calculateIGRForm);

  container.appendChild(card);
  if (matVal !== '' || taxableVal !== '') {
    calculateCardTax();
  }
}

function renumberIGRCards() {
  const container = document.getElementById('igr-descriptions-container');
  if (!container) return;
  container.querySelectorAll('.igr-item-card').forEach((c, idx) => {
    const t = c.querySelector('.igr-item-card-title');
    if (t) t.textContent = `📌 Item #${idx + 1}`;
  });
}

function getIGRItemsData() {
  const container = document.getElementById('igr-descriptions-container');
  if (!container) return [];
  const cards = container.querySelectorAll('.igr-item-card');
  const items = [];
  cards.forEach(card => {
    const desc = card.querySelector('.igr-item-desc')?.value.trim() || '';
    const qtyRaw = card.querySelector('.igr-item-qty')?.value;
    const qty = (qtyRaw !== undefined && qtyRaw !== null && qtyRaw !== '' && !isNaN(qtyRaw)) ? parseFloat(qtyRaw) : null;
    const unit = card.querySelector('.igr-item-unit')?.value || 'NOS';
    const rateRaw = card.querySelector('.igr-item-rate')?.value;
    const rate = (rateRaw !== undefined && rateRaw !== null && rateRaw !== '' && !isNaN(rateRaw)) ? parseFloat(rateRaw) : null;
    const matVal = parseFloat(card.querySelector('.igr-item-mat')?.value) || 0;
    const taxableVal = parseFloat(card.querySelector('.igr-item-taxable')?.value) || matVal;
    const taxMode = card.querySelector('.igr-item-tax-mode')?.value || '18_intra';
    const igst = parseFloat(card.querySelector('.igr-item-igst')?.value) || 0;
    const cgst = parseFloat(card.querySelector('.igr-item-cgst')?.value) || 0;
    const sgst = parseFloat(card.querySelector('.igr-item-sgst')?.value) || 0;

    if (desc || matVal > 0 || (qty !== null && qty > 0)) {
      items.push({
        description: desc,
        qty: qty !== null && !isNaN(qty) ? qty : null,
        unit,
        rate: rate !== null && !isNaN(rate) ? rate : null,
        material_value: matVal,
        taxable_value: taxableVal,
        tax_mode: taxMode,
        igst,
        cgst,
        sgst
      });
    }
  });
  return items;
}

let _cachedBranchPOs = [];
async function fetchAllBranchPOs(force = false) {
  if (_cachedBranchPOs.length > 0 && !force) return _cachedBranchPOs;
  try {
    const res = await apiFetch(`/purchase/po?branch=${currentBranch}&month=all&year=all&_t=${Date.now()}`);
    if (res && res.ok) {
      _cachedBranchPOs = await res.json();
    }
  } catch (e) {
    console.warn('Could not fetch all branch POs:', e);
  }
  return _cachedBranchPOs;
}

function getPOsForSupplierList(supplierName = '') {
  const list = _cachedBranchPOs.length > 0 ? _cachedBranchPOs : (Array.isArray(currentPOEntries) ? currentPOEntries : []);
  const sName = (supplierName || '').trim().toLowerCase();
  
  let matched = list;
  if (sName) {
    matched = list.filter(p => (p.supplier || '').trim().toLowerCase() === sName);
  }
  
  const poSet = new Set();
  matched.forEach(p => {
    if (p.po_no && p.po_no.trim() && p.po_no !== '—' && p.po_no !== '-') {
      poSet.add(p.po_no.trim());
    }
  });
  
  return Array.from(poSet).sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
}

async function handleIGRPOSelection(poNo) {
  if (!poNo) return;
  const allPOs = await fetchAllBranchPOs();
  const matchingPOs = allPOs.filter(p => (p.po_no || '').trim() === poNo.trim());
  if (matchingPOs.length === 0) return;

  const itemsToPopulate = [];
  let matchedSupplier = '';
  let matchedTerms = '';
  let matchedAdvanceAmount = '';

  matchingPOs.forEach(po => {
    if (!matchedSupplier && po.supplier && po.supplier !== '—') matchedSupplier = po.supplier;
    if (!matchedTerms && po.payment_terms) matchedTerms = po.payment_terms;
    if (!matchedAdvanceAmount && po.advance_amount) matchedAdvanceAmount = po.advance_amount;

    if (Array.isArray(po.items) && po.items.length > 0) {
      po.items.forEach(it => {
        const rawMatName = it.raw_material || it.description || it.item_description || '';
        const unit = it.unit || (it.raw_material ? getUnitForRawMaterial(it.raw_material) : 'NOS');
        const taxMode = po.tax_rate || (Number(po.igst || 0) > 0 ? '18_inter' : '18_intra');

        itemsToPopulate.push({
          description: rawMatName,
          qty: '',
          unit: unit,
          rate: '',
          material_value: '',
          taxable_value: '',
          tax_mode: taxMode,
          igst: '',
          cgst: '',
          sgst: ''
        });
      });
    } else {
      const rawMatName = po.raw_material || po.item_description || '';
      const unit = po.unit || (po.raw_material ? getUnitForRawMaterial(po.raw_material) : 'NOS');
      const taxMode = po.tax_rate || (Number(po.igst || 0) > 0 ? '18_inter' : '18_intra');

      itemsToPopulate.push({
        description: rawMatName,
        qty: '',
        unit: unit,
        rate: '',
        material_value: '',
        taxable_value: '',
        tax_mode: taxMode,
        igst: '',
        cgst: '',
        sgst: ''
      });
    }
  });

  if (itemsToPopulate.length > 0) {
    const container = document.getElementById('igr-descriptions-container');
    if (container) {
      container.innerHTML = '';
      itemsToPopulate.forEach(item => addIGRItemRow(item));
    }
    
    // Auto-set supplier if not set
    if (matchedSupplier) {
      const supInput = document.getElementById('igr-supplier-name');
      if (supInput && !supInput.value.trim()) {
        supInput.value = matchedSupplier;
      }
    }

    // Auto-set payment terms if possible
    if (matchedTerms) {
      const termsSelect = document.getElementById('igr-payment-terms');
      if (termsSelect) {
        const isAdv = /advance/i.test(matchedTerms);
        if (isAdv && Array.from(termsSelect.options).some(o => o.value === 'Advanced')) {
          termsSelect.value = 'Advanced';
          let advAmt = matchedAdvanceAmount || '';
          if (!advAmt) {
            const m = matchedTerms.match(/Paid:\s*([^)]+)/i) || matchedTerms.match(/Advanced\s*[:\-\(]?\s*(?:Paid:\s*)?([0-9.,]+)/i);
            if (m && m[1]) advAmt = m[1].trim();
          }
          const advInput = document.getElementById('igr-advance-amount');
          if (advInput) advInput.value = advAmt;
          if (typeof handleIGRPaymentTermsChange === 'function') handleIGRPaymentTermsChange();
        } else {
          const daysOnly = getPaymentTermsDays(matchedTerms);
          if (Array.from(termsSelect.options).some(o => o.value === daysOnly)) {
            termsSelect.value = daysOnly;
          } else if (Array.from(termsSelect.options).some(o => o.value === matchedTerms)) {
            termsSelect.value = matchedTerms;
          }
          const advInput = document.getElementById('igr-advance-amount');
          if (advInput) advInput.value = '';
          if (typeof handleIGRPaymentTermsChange === 'function') handleIGRPaymentTermsChange();
        }
      }
    }

    // Clear financial fields so user enters fresh values
    ['igr-material-value', 'igr-transport', 'igr-round-off', 'igr-labour-charges', 'igr-taxable-value', 'igr-igst', 'igr-cgst', 'igr-sgst', 'igr-invoice-value'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });

    calculateIGRForm();
    updateSearchInputIcons();
    showToast(`Mapped ${itemsToPopulate.length} Raw Material(s) from PO ${poNo}`, 'success');
  }
}

function resetIGRForm() {
  editingIGRId = null;
  const title = document.getElementById('igr-modal-title');
  const saveBtn = document.getElementById('save-igr-btn');
  if (title) title.textContent = 'New IGR Entry (Inward Goods Receipt)';
  if (saveBtn) saveBtn.textContent = 'Save IGR Entry';

  const today = new Date().toISOString().split('T')[0];
  document.getElementById('igr-date').value = today;
  document.getElementById('igr-month-preview').value = getRealTimeMonth(today);
  document.getElementById('igr-no').value = '';
  document.getElementById('igr-invoice-no-date').value = '';
  document.getElementById('igr-supplier-name').value = '';
  const igrPoSelect = document.getElementById('igr-po-select');
  if (igrPoSelect) igrPoSelect.value = '';
  const igrTerms = document.getElementById('igr-payment-terms');
  if (igrTerms) igrTerms.value = '';
  const igrAdv = document.getElementById('igr-advance-amount');
  if (igrAdv) igrAdv.value = '';
  if (typeof handleIGRPaymentTermsChange === 'function') handleIGRPaymentTermsChange();

  const container = document.getElementById('igr-descriptions-container');
  if (container) {
    container.innerHTML = '';
    addIGRItemRow({});
  }

  document.getElementById('igr-material-value').value = '';
  document.getElementById('igr-transport').value = '';
  document.getElementById('igr-round-off').value = '';
  document.getElementById('igr-labour-charges').value = '';
  document.getElementById('igr-taxable-value').value = '';
  document.getElementById('igr-igst').value = '';
  document.getElementById('igr-cgst').value = '';
  document.getElementById('igr-sgst').value = '';
  document.getElementById('igr-invoice-value').value = '';
  updateSearchInputIcons();
}

function calculateIGRForm() {
  const container = document.getElementById('igr-descriptions-container');
  let totalMat = 0;
  let totalItemsIgst = 0;
  let totalItemsCgst = 0;
  let totalItemsSgst = 0;

  if (container) {
    const cards = container.querySelectorAll('.igr-item-card');
    cards.forEach(card => {
      const mat = parseFloat(card.querySelector('.igr-item-mat')?.value) || 0;
      const igst = parseFloat(card.querySelector('.igr-item-igst')?.value) || 0;
      const cgst = parseFloat(card.querySelector('.igr-item-cgst')?.value) || 0;
      const sgst = parseFloat(card.querySelector('.igr-item-sgst')?.value) || 0;

      totalMat += mat;
      totalItemsIgst += igst;
      totalItemsCgst += cgst;
      totalItemsSgst += sgst;
    });
  }

  const matEl = document.getElementById('igr-material-value');
  if (matEl) matEl.value = totalMat > 0 ? totalMat.toFixed(2) : '';

  const tr = parseFloat(document.getElementById('igr-transport')?.value) || 0;
  const lab = parseFloat(document.getElementById('igr-labour-charges')?.value) || 0;

  // Overall Taxable Value = Total Material + Transport + Labour
  const taxableEl = document.getElementById('igr-taxable-value');
  const overallTaxable = totalMat + tr + lab;
  if (taxableEl && document.activeElement !== taxableEl) {
    taxableEl.value = overallTaxable > 0 ? overallTaxable.toFixed(2) : '';
  }

  // Calculate tax on transport & labour based on first item's tax mode
  const firstCard = container?.querySelector('.igr-item-card');
  const firstTaxMode = firstCard?.querySelector('.igr-item-tax-mode')?.value || '18_intra';
  let extraIgst = 0, extraCgst = 0, extraSgst = 0;
  const extraCharges = tr + lab;

  if (extraCharges > 0) {
    if (firstTaxMode === '18_intra' || firstTaxMode === 'cgst9_sgst9') {
      extraCgst = extraCharges * 0.09;
      extraSgst = extraCharges * 0.09;
    } else if (firstTaxMode === '18_inter' || firstTaxMode === 'igst18') {
      extraIgst = extraCharges * 0.18;
    } else if (firstTaxMode === '9_intra') {
      extraCgst = extraCharges * 0.045;
      extraSgst = extraCharges * 0.045;
    } else if (firstTaxMode === '9_inter') {
      extraIgst = extraCharges * 0.09;
    } else if (firstTaxMode === '12_intra') {
      extraCgst = extraCharges * 0.06;
      extraSgst = extraCharges * 0.06;
    } else if (firstTaxMode === '12_inter') {
      extraIgst = extraCharges * 0.12;
    } else if (firstTaxMode === '5_intra') {
      extraCgst = extraCharges * 0.025;
      extraSgst = extraCharges * 0.025;
    } else if (firstTaxMode === '5_inter') {
      extraIgst = extraCharges * 0.05;
    } else if (firstTaxMode === '28_intra') {
      extraCgst = extraCharges * 0.14;
      extraSgst = extraCharges * 0.14;
    } else if (firstTaxMode === '28_inter') {
      extraIgst = extraCharges * 0.28;
    }
  }

  const finalIgst = totalItemsIgst + extraIgst;
  const finalCgst = totalItemsCgst + extraCgst;
  const finalSgst = totalItemsSgst + extraSgst;

  const igstEl = document.getElementById('igr-igst');
  const cgstEl = document.getElementById('igr-cgst');
  const sgstEl = document.getElementById('igr-sgst');

  if (igstEl && document.activeElement !== igstEl) igstEl.value = finalIgst > 0 ? finalIgst.toFixed(2) : '';
  if (cgstEl && document.activeElement !== cgstEl) cgstEl.value = finalCgst > 0 ? finalCgst.toFixed(2) : '';
  if (sgstEl && document.activeElement !== sgstEl) sgstEl.value = finalSgst > 0 ? finalSgst.toFixed(2) : '';

  calculateIGRTotalOnly();
}

function calculateIGRTotalOnly() {
  const taxable = parseFloat(document.getElementById('igr-taxable-value')?.value) || 0;
  const igst = parseFloat(document.getElementById('igr-igst')?.value) || 0;
  const cgst = parseFloat(document.getElementById('igr-cgst')?.value) || 0;
  const sgst = parseFloat(document.getElementById('igr-sgst')?.value) || 0;
  const roundOff = parseFloat(document.getElementById('igr-round-off')?.value) || 0;

  const total = taxable + igst + cgst + sgst + roundOff;
  const totalEl = document.getElementById('igr-invoice-value');
  if (totalEl) totalEl.value = total !== 0 ? total.toFixed(2) : '';
}

function setElValue(id, val) {
  const el = document.getElementById(id);
  if (el) el.value = val;
}

function resetBPRForm(initialItems) {
  editingBPRId = null;
  const title = document.getElementById('bpr-modal-title');
  const saveBtn = document.getElementById('save-bpr-btn');
  if (title) title.textContent = 'New BPR Entry';
  if (saveBtn) saveBtn.textContent = 'Save BPR Entry';

  const today = new Date().toISOString().split('T')[0];
  setElValue('bpr-date', today);
  setElValue('bpr-month-preview', getRealTimeMonth(today));
  setElValue('bpr-no', '');
  setElValue('bpr-contractor-name', '');
  setElValue('bpr-contractor-address', '');
  setElValue('bpr-job-work', '');
  setElValue('bpr-invoice-no', '');
  setElValue('bpr-invoice-date', '');
  setElValue('bpr-round-off', '');
  setElValue('bpr-invoice-value', '');
  setElValue('bpr-remarks', '');

  const container = document.getElementById('bpr-items-container');
  if (container) {
    container.innerHTML = '';
    if (Array.isArray(initialItems) && initialItems.length > 0) {
      initialItems.forEach(it => addBPRItemRow(it));
    } else {
      addBPRItemRow();
    }
  }
}

function addBPRItemRow(itemData = {}) {
  const container = document.getElementById('bpr-items-container');
  if (!container) return;

  const rowIdx = container.querySelectorAll('.bpr-item-card').length + 1;
  const card = document.createElement('div');
  card.className = 'bpr-item-card';
  card.style.cssText = 'background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px; padding:12px; display:flex; flex-direction:column; gap:10px;';

  const particularsVal = escapeHtml(itemData.particulars || '');
  const descVal = escapeHtml(itemData.description || '');
  const taxableVal = (itemData.taxable_value !== undefined && itemData.taxable_value !== null && itemData.taxable_value !== '') ? itemData.taxable_value : '';
  const taxMode = itemData.tax_mode || ((parseFloat(itemData.cgst) > 0 || parseFloat(itemData.sgst) > 0) ? 'cgst9_sgst9' : 'igst18');
  const igstVal = (itemData.igst !== undefined && itemData.igst !== null && itemData.igst !== '') ? itemData.igst : '';
  const cgstVal = (itemData.cgst !== undefined && itemData.cgst !== null && itemData.cgst !== '') ? itemData.cgst : '';
  const sgstVal = (itemData.sgst !== undefined && itemData.sgst !== null && itemData.sgst !== '') ? itemData.sgst : '';

  card.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid #e2e8f0; padding-bottom:6px;">
      <span class="bpr-item-title" style="font-size:0.78rem; font-weight:800; color:var(--accent); text-transform:uppercase;">Item #${rowIdx}</span>
      <button type="button" class="btn btn-danger btn-sm bpr-remove-item-btn" style="padding:2px 8px; font-size:0.72rem;">Remove</button>
    </div>
    <div style="display:grid; grid-template-columns:1fr 1.5fr; gap:10px;">
      <div class="form-group" style="margin:0;">
        <label class="form-label" style="font-size:0.75rem;">Particulars</label>
        <input class="form-input bpr-item-particulars" type="text" value="${particularsVal}" placeholder="e.g. Labour Charges / Courier">
      </div>
      <div class="form-group" style="margin:0;">
        <label class="form-label" style="font-size:0.75rem;">Description</label>
        <input class="form-input bpr-item-description" type="text" value="${descVal}" placeholder="e.g. Air Compressor Copper Piping Work">
      </div>
    </div>
    <div style="display:grid; grid-template-columns:1.2fr 1.2fr 1fr 1fr 1fr; gap:10px;">
      <div class="form-group" style="margin:0;">
        <label class="form-label" style="font-size:0.75rem;">Taxable Value (₹)</label>
        <input class="form-input bpr-item-taxable" type="number" step="0.01" value="${taxableVal}" placeholder="0.00">
      </div>
      <div class="form-group" style="margin:0;">
        <label class="form-label" style="font-size:0.75rem;">Tax Mode</label>
        <select class="form-select bpr-item-tax-mode">
          <option value="igst18" ${taxMode === 'igst18' ? 'selected' : ''}>IGST @ 18%</option>
          <option value="cgst9_sgst9" ${taxMode === 'cgst9_sgst9' ? 'selected' : ''}>CGST 9% + SGST 9%</option>
          <option value="custom" ${taxMode === 'custom' ? 'selected' : ''}>Custom / Exempted</option>
        </select>
      </div>
      <div class="form-group" style="margin:0;">
        <label class="form-label" style="font-size:0.75rem;">IGST (₹)</label>
        <input class="form-input bpr-item-igst" type="number" step="0.01" value="${igstVal}" placeholder="0.00">
      </div>
      <div class="form-group" style="margin:0;">
        <label class="form-label" style="font-size:0.75rem;">CGST (₹)</label>
        <input class="form-input bpr-item-cgst" type="number" step="0.01" value="${cgstVal}" placeholder="0.00">
      </div>
      <div class="form-group" style="margin:0;">
        <label class="form-label" style="font-size:0.75rem;">SGST (₹)</label>
        <input class="form-input bpr-item-sgst" type="number" step="0.01" value="${sgstVal}" placeholder="0.00">
      </div>
    </div>
  `;

  const recalcCard = () => {
    const taxable = parseFloat(card.querySelector('.bpr-item-taxable').value) || 0;
    const mode = card.querySelector('.bpr-item-tax-mode').value;
    const igstEl = card.querySelector('.bpr-item-igst');
    const cgstEl = card.querySelector('.bpr-item-cgst');
    const sgstEl = card.querySelector('.bpr-item-sgst');

    if (mode === 'igst18') {
      const igst = taxable * 0.18;
      igstEl.value = igst > 0 ? igst.toFixed(2) : '0.00';
      cgstEl.value = '0.00';
      sgstEl.value = '0.00';
    } else if (mode === 'cgst9_sgst9') {
      const cgst = taxable * 0.09;
      const sgst = taxable * 0.09;
      igstEl.value = '0.00';
      cgstEl.value = cgst > 0 ? cgst.toFixed(2) : '0.00';
      sgstEl.value = sgst > 0 ? sgst.toFixed(2) : '0.00';
    }
    calculateBPRTotalOnly();
  };

  card.querySelector('.bpr-item-taxable').addEventListener('input', recalcCard);
  card.querySelector('.bpr-item-tax-mode').addEventListener('change', recalcCard);
  card.querySelectorAll('.bpr-item-igst, .bpr-item-cgst, .bpr-item-sgst').forEach(el => {
    el.addEventListener('input', calculateBPRTotalOnly);
  });

  card.querySelector('.bpr-remove-item-btn').addEventListener('click', () => {
    card.remove();
    updateBPRItemIndices();
    calculateBPRTotalOnly();
  });

  container.appendChild(card);
  updateBPRItemIndices();
}

function updateBPRItemIndices() {
  const cards = document.querySelectorAll('#bpr-items-container .bpr-item-card');
  cards.forEach((card, idx) => {
    const titleEl = card.querySelector('.bpr-item-title');
    if (titleEl) titleEl.textContent = `Item #${idx + 1}`;
    const rmBtn = card.querySelector('.bpr-remove-item-btn');
    if (rmBtn) rmBtn.style.display = cards.length > 1 ? 'inline-block' : 'none';
  });
}

function calculateBPRForm() {
  calculateBPRTotalOnly();
}

function calculateBPRTotalOnly() {
  const cards = document.querySelectorAll('#bpr-items-container .bpr-item-card');
  let total = 0;
  cards.forEach(card => {
    const taxable = parseFloat(card.querySelector('.bpr-item-taxable')?.value) || 0;
    const igst = parseFloat(card.querySelector('.bpr-item-igst')?.value) || 0;
    const cgst = parseFloat(card.querySelector('.bpr-item-cgst')?.value) || 0;
    const sgst = parseFloat(card.querySelector('.bpr-item-sgst')?.value) || 0;
    total += taxable + igst + cgst + sgst;
  });
  const roundOff = parseFloat(document.getElementById('bpr-round-off')?.value) || 0;
  total += roundOff;
  setElValue('bpr-invoice-value', total > 0 ? total.toFixed(2) : '');
}

// ─── PO (PURCHASE ORDER) DATA MODULE ─────────────────────────────────────────

function getPaymentTermsDays(paymentTerms) {
  if (!paymentTerms) return '—';
  const str = paymentTerms.toString().trim();
  const match = str.match(/^(\d+(?:-\d+)?\s*days)\b/i);
  if (match) {
    return match[1];
  }
  const numMatch = str.match(/(\d+(?:-\d+)?\s*days)/i);
  if (numMatch) {
    return numMatch[1];
  }
  return str || '—';
}
window.getPaymentTermsDays = getPaymentTermsDays;

// ─── PO Multi-Item Rendering Helpers (listed one below the other like IGR) ───
function renderPOMakesHtml(item) {
  if (Array.isArray(item.items) && item.items.length > 1) {
    const hasAnyMake = item.items.some(it => it.make);
    if (hasAnyMake) {
      return item.items.map((it, i) => `
        <div style="font-size:0.83rem; margin-bottom:3px; line-height:1.35; white-space:nowrap;">
          <span style="color:#64748b; font-weight:700;">${i + 1}.</span> ${escapeHtml(it.make || '—')}
        </div>
      `).join('');
    }
  }
  const makeList = String(item.make || '').split(',').map(s => s.trim()).filter(Boolean);
  if (makeList.length > 1) {
    return makeList.map((m, i) => `
      <div style="font-size:0.83rem; margin-bottom:3px; line-height:1.35; white-space:nowrap;">
        <span style="color:#64748b; font-weight:700;">${i + 1}.</span> ${escapeHtml(m)}
      </div>
    `).join('');
  }
  return escapeHtml(item.make || '—');
}

function renderPORawMaterialsHtml(item) {
  if (Array.isArray(item.items) && item.items.length > 0) {
    if (item.items.length === 1) {
      const it = item.items[0];
      const name = it.raw_material || it.item_description || item.raw_material || '—';
      return `<strong>${escapeHtml(name)}</strong>`;
    }
    return item.items.map((it, i) => {
      const name = it.raw_material || it.item_description || '—';
      const unitStr = it.unit ? ` ${it.unit}` : '';
      const qtyVal = (it.qty !== undefined && it.qty !== null && it.qty !== '') ? Number(it.qty).toLocaleString('en-IN') : '';
      const basicVal = it.basic !== undefined && it.basic !== null ? `₹${Number(it.basic).toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : '';
      return `
        <div style="font-size:0.83rem; margin-bottom:3px; line-height:1.35; white-space:nowrap;">
          <span style="color:#64748b; font-weight:700;">${i + 1}.</span> <strong>${escapeHtml(name)}</strong>
          ${qtyVal ? `<span style="color:#0284c7; font-weight:600; font-size:0.75rem;">(Qty: ${qtyVal}${escapeHtml(unitStr)})</span>` : ''}
          ${basicVal ? `<span style="color:var(--accent); font-weight:600; font-size:0.75rem;">(${basicVal})</span>` : ''}
        </div>
      `;
    }).join('');
  }
  const rawList = String(item.raw_material || '').split(',').map(s => s.trim()).filter(Boolean);
  if (rawList.length > 1) {
    return rawList.map((m, i) => `
      <div style="font-size:0.83rem; margin-bottom:3px; line-height:1.35; white-space:nowrap;">
        <span style="color:#64748b; font-weight:700;">${i + 1}.</span> <strong>${escapeHtml(m)}</strong>
      </div>
    `).join('');
  }
  return `<strong>${escapeHtml(item.raw_material || '—')}</strong>`;
}

function renderPOUnitsHtml(item) {
  if (Array.isArray(item.items) && item.items.length > 1) {
    return item.items.map((it, i) => `
      <div style="font-size:0.83rem; margin-bottom:3px; line-height:1.35; white-space:nowrap;">
        ${escapeHtml(it.unit || '—')}
      </div>
    `).join('');
  }
  return escapeHtml(item.unit || getUnitForRawMaterial(item.raw_material));
}

function renderPOQtysHtml(item) {
  if (Array.isArray(item.items) && item.items.length > 1) {
    return item.items.map((it, i) => `
      <div style="font-size:0.83rem; margin-bottom:3px; line-height:1.35; white-space:nowrap;">
        ${(it.qty || 0).toLocaleString('en-IN')}
      </div>
    `).join('');
  }
  return (item.qty || 0).toLocaleString('en-IN');
}

function renderPORatesHtml(item) {
  if (Array.isArray(item.items) && item.items.length > 1) {
    return item.items.map((it, i) => `
      <div style="font-size:0.83rem; margin-bottom:3px; line-height:1.35; white-space:nowrap;">
        ₹${(it.rate || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
      </div>
    `).join('');
  }
  return `₹${(item.rate || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
}

function renderPOBasicsHtml(item) {
  if (Array.isArray(item.items) && item.items.length > 1) {
    return item.items.map((it, i) => `
      <div style="font-size:0.83rem; margin-bottom:3px; line-height:1.35; white-space:nowrap;">
        ₹${(it.basic || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
      </div>
    `).join('');
  }
  return `₹${(item.basic || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
}

async function loadPOEntries(silent = false) {
  const tbody = document.getElementById('po-tbody');
  if (!tbody) return;

  if (!silent && currentPOEntries.length === 0) {
    tbody.innerHTML = `<tr><td colspan="21" style="text-align:center; padding:24px; color:var(--text-muted);"><span class="spinner"></span> Loading Purchase Order records...</td></tr>`;
  }

  try {
    const fromDate = (document.getElementById('po-export-from-date')?.value || document.getElementById('export-from-date')?.value || '').trim();
    const toDate = (document.getElementById('po-export-to-date')?.value || document.getElementById('export-to-date')?.value || '').trim();
    const hasDateRange = Boolean(fromDate || toDate);

    const selectedMonth = tabMonthFilters['po'] || 'all';
    const selectedYear = tabYearFilters['po'] || 'all';

    let url = `/purchase/po?branch=${encodeURIComponent(currentBranch)}&_t=${Date.now()}`;
    if (hasDateRange) {
      url += `&month=all&year=all`;
      if (fromDate) url += `&from_date=${encodeURIComponent(fromDate)}`;
      if (toDate) url += `&to_date=${encodeURIComponent(toDate)}`;
    } else {
      url += `&month=${encodeURIComponent(selectedMonth)}&year=${encodeURIComponent(selectedYear)}`;
    }

    const res = await apiFetch(url);
    if (!res || !res.ok) throw new Error('Failed to load PO entries');
    const data = await res.json();
    currentPOEntries = hasDateRange ? (data || []) : filterEntriesBySelectedMonthAndYear(data || [], selectedMonth, selectedYear);

    populateMakeDropdowns();
    populateRawMaterialDropdowns();
    populateSupplierDropdowns();

    const selectedSupplier = document.getElementById('po-export-supplier-select')?.value || document.getElementById('export-supplier-select')?.value || 'all';
    const selectedTerms = document.getElementById('export-terms-select')?.value || 'all';
    let filteredEntries = [...currentPOEntries];

    if (hasDateRange) {
      filteredEntries = filteredEntries.filter(item => {
        const rawDate = item.date || item.po_date || item.created_at || '';
        const d = String(rawDate).split(' ')[0].split('T')[0];
        const rawPoDate = item.po_date || item.date || '';
        const pd = String(rawPoDate).split(' ')[0].split('T')[0];
        const inRange = (val) => {
          if (!val) return false;
          if (fromDate && val < fromDate) return false;
          if (toDate && val > toDate) return false;
          return true;
        };
        return inRange(d) || inRange(pd);
      });
    }

    if (selectedSupplier !== 'all') {
      const sLower = selectedSupplier.toLowerCase();
      filteredEntries = filteredEntries.filter(item => item.supplier && item.supplier.toLowerCase().includes(sLower));
    }

    if (selectedTerms !== 'all') {
      const tLower = selectedTerms.toLowerCase();
      const numMatch = selectedTerms.match(/\d+/);
      const daysNum = numMatch ? numMatch[0] : null;

      filteredEntries = filteredEntries.filter(item => {
        const terms = (item.payment_terms || '').toLowerCase();
        if (terms.includes(tLower)) return true;
        if (tLower.includes('advance')) return terms.includes('advance');
        if (terms.includes('advance')) return false;
        if (daysNum && (new RegExp(`\\b${daysNum}\\b`).test(terms) || terms.includes(daysNum))) return true;
        return false;
      });
    }

    if (currentPOStatusFilter !== 'all') {
      filteredEntries = filteredEntries.filter(item => {
        const s = item.moderation_status || 'approved'; // legacy entries are approved by default
        return s === currentPOStatusFilter;
      });
    }

    if (activePOSubTab) {
      filteredEntries = filteredEntries.filter(item => {
        return getPOCategory(item) === activePOSubTab;
      });
    }

    // Update Stat Cards
    const countEl = document.getElementById('po-stat-count');
    const basicEl = document.getElementById('po-stat-basic-val');
    const gstEl = document.getElementById('po-stat-gst-val');
    const totalEl = document.getElementById('po-stat-total-val');

    let totBasic = 0, totGst = 0, totGrand = 0;
    filteredEntries.forEach(item => {
      totBasic += (item.basic || 0);
      totGst += ((item.cgst || 0) + (item.sgst || 0) + (item.igst || 0));
      totGrand += (item.total || 0);
    });

    if (countEl) countEl.textContent = filteredEntries.length;
    if (basicEl) basicEl.textContent = `₹${totBasic.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
    if (gstEl) gstEl.textContent = `₹${totGst.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
    if (totalEl) totalEl.textContent = `₹${totGrand.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;

    poCurrentPage = renderGenericPagination({
      containerIds: ['po-pagination-top', 'po-pagination-bottom'],
      currentPage: poCurrentPage,
      totalItems: filteredEntries.length,
      pageSize: PURCHASE_PAGE_SIZE,
      onPageChange: (newPage) => {
        poCurrentPage = newPage;
        loadPOEntries(true);
      }
    });

    if (filteredEntries.length === 0) {
      const filterLabel = hasDateRange
        ? `${fromDate || 'Start'} to ${toDate || 'End'}`
        : (selectedMonth || 'All');
      tbody.innerHTML = `<tr><td colspan="21" style="text-align:center; padding:24px; color:var(--text-muted);">No ${getCategoryDisplayName(activePOSubTab)} PO entries found for ${capitalize(currentBranch)} (${filterLabel})</td></tr>`;
      // Still fix offsets so the header sticky columns are properly positioned
      requestAnimationFrame(() => setTimeout(() => { fixStickyRightOffsets(tbody); if (typeof window.initAllTopScrollbars === "function") window.initAllTopScrollbars(); }, 0)); /* po top scrollbar */
      return;
    }

    const startIdx = (poCurrentPage - 1) * PURCHASE_PAGE_SIZE;
    const pagedEntries = filteredEntries.slice(startIdx, startIdx + PURCHASE_PAGE_SIZE);

    tbody.innerHTML = pagedEntries.map((item, idx) => `
      <tr>
        <td style="font-weight:700; color:var(--text-primary); text-align:center;">${startIdx + idx + 1}</td>
        <td style="font-weight:600;">${escapeHtml(item.month || getRealTimeMonth(item.date))}</td>
        <td>${formatDate(item.date)}</td>
        <td style="font-weight:600; color:var(--accent);">${escapeHtml(item.po_no || '—')}</td>
        <td>${formatDate(item.po_date)}</td>
        <td style="font-weight:600; color:#475569;">${escapeHtml(getPaymentTermsDays(item.payment_terms))}</td>
        <td><strong>${escapeHtml(item.supplier || '—')}</strong></td>
        <td style="vertical-align:top;">${renderPOMakesHtml(item)}</td>
        <td style="vertical-align:top;">${renderPORawMaterialsHtml(item)}</td>
        <td style="font-weight:600; text-align:center; white-space:nowrap; vertical-align:top;">${renderPOUnitsHtml(item)}</td>
        <td style="text-align:right; white-space:nowrap; vertical-align:top;">${renderPOQtysHtml(item)}</td>
        <td style="text-align:right; white-space:nowrap; vertical-align:top;">${renderPORatesHtml(item)}</td>
        <td style="text-align:right; font-weight:600; white-space:nowrap; vertical-align:top;">${renderPOBasicsHtml(item)}</td>
        <td style="text-align:right; white-space:nowrap;">₹${(item.cgst || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
        <td style="text-align:right; white-space:nowrap;">₹${(item.sgst || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
        <td style="text-align:right; white-space:nowrap;">₹${(item.igst || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
        <td style="text-align:right; white-space:nowrap;">₹${(item.trans_as_invoice || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
        <td style="text-align:right; font-weight:600; white-space:nowrap;">₹${(item.trans_per_unit || 0).toLocaleString('en-IN', { minimumFractionDigits: 4 })}</td>
        <td style="text-align:right; font-weight:700; color:var(--text-primary); white-space:nowrap;">₹${(item.total || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
        <td class="sticky-col-right sticky-col-right-2 col-asset" style="text-align:center;">${renderAssetHtml(item)}</td>
        <td class="sticky-col-right sticky-col-right-1 col-moderation" style="text-align:center;">${renderModerationHtml(item)}</td>
      </tr>
    `).join('');

    // After layout: measure actual MODERATION width → set ASSET right offset
    requestAnimationFrame(() => setTimeout(() => { fixStickyRightOffsets(tbody); if (typeof window.initAllTopScrollbars === "function") window.initAllTopScrollbars(); }, 0)); /* wo top scrollbar */

  } catch (err) {
    if (!silent) showToast(`Error loading PO: ${err.message}`, 'error');
  }
}

// ─── Collapsible Asset & Moderation Columns (PO & WO) ─────────────────────────
let isPOAssetModOpen = false; // Closed by default
let isWOAssetModOpen = false; // Closed by default

function updatePOAssetModUI(open) {
  isPOAssetModOpen = open;
  const table = document.getElementById('po-table');
  const modTh = document.getElementById('po-th-moderation');

  if (table) {
    if (open) {
      table.classList.remove('asset-mod-collapsed');
    } else {
      table.classList.add('asset-mod-collapsed');
    }
  }

  if (modTh) {
    modTh.title = open ? 'Moderation status' : 'Click to show Asset & Moderation columns';
  }

  if (table) {
    requestAnimationFrame(() => fixStickyRightOffsets(table));
  }
}

function togglePOAssetMod(forceOpen) {
  const nextState = (typeof forceOpen === 'boolean') ? forceOpen : !isPOAssetModOpen;
  updatePOAssetModUI(nextState);
}

function updateWOAssetModUI(open) {
  isWOAssetModOpen = open;
  const table = document.getElementById('wo-table');
  const modTh = document.getElementById('wo-th-moderation');

  if (table) {
    if (open) {
      table.classList.remove('asset-mod-collapsed');
    } else {
      table.classList.add('asset-mod-collapsed');
    }
  }

  if (modTh) {
    modTh.title = open ? 'Moderation status' : 'Click to show Asset & Moderation columns';
  }

  if (table) {
    requestAnimationFrame(() => fixStickyRightOffsets(table));
  }
}

function toggleWOAssetMod(forceOpen) {
  const nextState = (typeof forceOpen === 'boolean') ? forceOpen : !isWOAssetModOpen;
  updateWOAssetModUI(nextState);
}

window.togglePOAssetMod = togglePOAssetMod;
window.toggleWOAssetMod = toggleWOAssetMod;

// ─── Fix sticky right column offsets after render ─────────────────────────────
// Measures the real rendered width of the MODERATION column (sticky-col-right-1)
// and sets the matching right-offset on every ASSET (sticky-col-right-2) cell.
// Must be called after the table is in the DOM and visible.
function fixStickyRightOffsets(tbodyOrTable) {
  try {
    const root = tbodyOrTable
      ? (tbodyOrTable.tagName === 'TABLE' ? tbodyOrTable : tbodyOrTable.closest('table'))
      : null;

    // Collect tables to fix: the specific one, or all PO & WO inventory tables on page
    const targetTbodies = document.querySelectorAll('#po-tbody, #wo-tbody');
    const tables = root ? [root] : Array.from(targetTbodies).map(tb => tb.closest('table')).filter(Boolean);
    if (!tables.length) return;

    tables.forEach(table => {
      // If collapsed, ASSET is hidden, so reset inline offset and exit
      if (table.classList.contains('asset-mod-collapsed')) {
        table.querySelectorAll('th.sticky-col-right-2, td.sticky-col-right-2').forEach(cell => {
          cell.style.right = '';
        });
        return;
      }

      const modTh = table.querySelector('thead th.sticky-col-right-1');
      if (!modTh) return;

      const modWidth = modTh.getBoundingClientRect().width;

      // Guard: if width is 0 the table isn't visible/laid-out yet — retry shortly
      if (modWidth === 0) {
        setTimeout(() => fixStickyRightOffsets(table), 120);
        return;
      }

      table.querySelectorAll('th.sticky-col-right-2, td.sticky-col-right-2').forEach(cell => {
        cell.style.right = modWidth + 'px';
      });
    });
  } catch (e) { /* silent */ }
}

// Re-apply on window resize (debounced 150ms)
(function () {
  let _resizeTimer;
  window.addEventListener('resize', () => {
    clearTimeout(_resizeTimer);
    _resizeTimer = setTimeout(() => fixStickyRightOffsets(null), 150);
  });
})();


// ─── ASSET COLUMN: role-based download/view button ───────────────────────────
function renderAssetHtml(item) {
  const status = item.moderation_status || 'approved'; // legacy entries default to approved

  // Shared button base style — stacked vertically with View button below Download
  const btnDl      = 'width:100%; padding:3px 8px; font-size:0.72rem; font-weight:600; border-radius:4px; cursor:pointer; white-space:nowrap; border:1px solid; line-height:1.3; display:inline-flex; align-items:center; justify-content:center; gap:4px; box-sizing:border-box;';
  const btnView    = 'width:100%; padding:3px 8px; font-size:0.72rem; font-weight:600; border-radius:4px; cursor:pointer; white-space:nowrap; border:1px solid; line-height:1.3; background:#f8fafc; color:#475569; border-color:#cbd5e1; display:inline-flex; align-items:center; justify-content:center; gap:4px; box-sizing:border-box;';
  const btnDraft   = 'width:100%; padding:3px 8px; font-size:0.72rem; font-weight:600; border-radius:4px; cursor:pointer; white-space:nowrap; border:1px solid; line-height:1.3; background:#fffbeb; color:#b45309; border-color:#fcd34d; display:inline-flex; align-items:center; justify-content:center; gap:4px; box-sizing:border-box;';
  const wrap       = 'display:inline-flex; flex-direction:column; gap:4px; align-items:stretch; width:100%; max-width:120px; margin:0 auto;';

  const eyeIconSvg = '<svg width="13" height="13" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" style="display:inline-block; vertical-align:middle; margin-right:3px;"><path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/><path stroke-linecap="round" stroke-linejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/></svg>';

  if (status === 'approved') {
    return `<span style="${wrap}">
      <button onclick="downloadPOPDF(${item.id},'approved')" style="${btnDl} background:#f0fdf4; color:#15803d; border-color:#86efac;" title="Download PO">⬇ Download</button>
      <button onclick="downloadPOPDF(${item.id},'view')"     style="${btnView}" title="View PO">${eyeIconSvg}View</button>
    </span>`;
  }
  if (status === 'rejected') {
    return `<span style="${wrap}">
      <button onclick="downloadPOPDF(${item.id},'rejected')" style="${btnDl} background:#fff1f2; color:#dc2626; border-color:#fca5a5;" title="Download PO">⬇ Download</button>
      <button onclick="downloadPOPDF(${item.id},'view')"     style="${btnView}" title="View PO">${eyeIconSvg}View</button>
    </span>`;
  }
  // pending / revise — Draft Download + View placed cleanly below
  return `<span style="${wrap}">
    <button onclick="downloadPOPDF(${item.id},'draft')" style="${btnDraft}" title="Download Draft PO with DRAFT watermark">📑 Draft Download</button>
    <button onclick="downloadPOPDF(${item.id},'view')"  style="${btnView}"  title="Preview PO">${eyeIconSvg}View</button>
  </span>`;
}

// ─── MODERATION COLUMN: admin buttons / purchase status badge ─────────────────
function renderModerationHtml(item) {
  const status = item.moderation_status || 'approved'; // legacy entries are considered approved
  const isAdminUser = currentUser && (currentUser.role === 'admin' || currentUser.hasAdminPower);

  const badgeApproved = `<span style="display:inline-block; padding:4px 10px; border-radius:12px; background:#dcfce7; color:#15803d; font-size:0.75rem; font-weight:600; white-space:nowrap;">✅ Approved</span>`;
  const badgeRejected = `<span style="display:inline-block; padding:4px 10px; border-radius:12px; background:#fee2e2; color:#991b1b; font-size:0.75rem; font-weight:600; white-space:nowrap;">❌ Rejected</span>`;
  const badgePending  = `<span style="display:inline-block; padding:4px 10px; border-radius:12px; background:#fef3c7; color:#b45309; font-size:0.75rem; font-weight:600; white-space:nowrap;">🕐 Pending</span>`;
  const badgeRevise   = `<span style="display:inline-block; padding:4px 10px; border-radius:12px; background:#e0e7ff; color:#3730a3; font-size:0.75rem; font-weight:600; white-space:nowrap;">🔁 Needs Revision</span>`;

  if (isAdminUser) {
    if (status === 'approved') return badgeApproved;
    if (status === 'rejected') return badgeRejected;
    if (status === 'revise') return `<span style="display:inline-block; padding:4px 10px; border-radius:12px; background:#ede9fe; color:#6d28d9; font-size:0.75rem; font-weight:600; white-space:nowrap;">🔁 Asked Revise</span>`;
    // pending → show 3 buttons
    return `
      <div style="display:flex; flex-direction:column; gap:4px; align-items:center;">
        <button onclick="moderatePO(${item.id}, 'approved')" style="width:100%; padding:3px 0; font-size:0.72rem; font-weight:600; background:#15803d; color:#fff; border:none; border-radius:5px; cursor:pointer; white-space:nowrap;">✅ Approve</button>
        <button onclick="moderatePO(${item.id}, 'rejected')" style="width:100%; padding:3px 0; font-size:0.72rem; font-weight:600; background:#dc2626; color:#fff; border:none; border-radius:5px; cursor:pointer; white-space:nowrap;">❌ Reject</button>
        <button onclick="moderatePO(${item.id}, 'revise')"   style="width:100%; padding:3px 0; font-size:0.72rem; font-weight:600; background:#7c3aed; color:#fff; border:none; border-radius:5px; cursor:pointer; white-space:nowrap;">🔁 Revise</button>
      </div>
    `;
  }

  // Purchase / Manager / others → status badge only
  if (status === 'approved') return badgeApproved;
  if (status === 'rejected') return badgeRejected;
  if (status === 'revise') {
    const isPurchaseUser = currentUser && currentUser.role === 'purchase';
    if (isPurchaseUser) {
      return `<button class="btn btn-sm" onclick="openEditPOModal(${item.id})" style="padding:4px 10px; border-radius:12px; background:#e0e7ff; color:#3730a3; border:1px solid #c7d2fe; font-size:0.75rem; font-weight:600; cursor:pointer; white-space:nowrap; display:inline-flex; align-items:center; gap:4px; box-shadow:0 1px 2px rgba(0,0,0,0.05);" title="Click to Edit/Revise PO">🔁 Needs Revision</button>`;
    }
    return badgeRevise;
  }
  return badgePending;
}

// ─── MODERATE PO: admin calls approve / reject / revise ──────────────────────
window.moderatePO = async function(id, status) {
  const labels = { approved: 'Approve', rejected: 'Reject', revise: 'Send for Revision' };
  if (!confirm(`Are you sure you want to ${labels[status] || status} this PO?`)) return;
  try {
    const res = await apiFetch(`/purchase/po/${id}/moderate`, {
      method: 'PATCH',
      body: JSON.stringify({ status })
    });
    if (!res || !res.ok) {
      const err = res ? await res.json().catch(() => ({})) : {};
      throw new Error(err.error || 'Server error');
    }
    const statusLabels = { approved: '✅ PO Approved', rejected: '❌ PO Rejected', revise: '🔁 Sent for Revision' };
    showToast(statusLabels[status] || 'PO moderated', 'success');
    await loadPOEntries();
  } catch (err) {
    showToast(err.message, 'error');
  }
};
window.renderAssetHtml = renderAssetHtml;
window.renderModerationHtml = renderModerationHtml;

function updatePOModalCategoryHeader() {
  const catTextEl = document.getElementById('po-modal-category-text');
  if (catTextEl) {
    catTextEl.textContent = `${getCategoryIcon(currentAddPOCategory)} ${getCategoryDisplayName(currentAddPOCategory)}`;
  }
  const titleEl = document.getElementById('po-modal-title');
  if (titleEl && !editingPOId) {
    titleEl.textContent = `New PO Entry — ${getCategoryDisplayName(currentAddPOCategory)}`;
  }
}

function openAddPOModal(initialItems, category) {
  editingPOId = null;
  currentAddPOCategory = category || activePOSubTab || 'raw_materials';
  resetPOForm(initialItems);
  updatePOModalCategoryHeader();

  const nextSl = currentPOEntries.length + 1;
  const slPreview = document.getElementById('po-sl-no-preview');
  if (slPreview) slPreview.value = `#${nextSl}`;

  const title = document.getElementById('po-modal-title');
  const saveBtn = document.getElementById('save-po-btn');
  if (title) title.textContent = `New PO Entry — ${getCategoryDisplayName(currentAddPOCategory)}`;
  if (saveBtn) saveBtn.textContent = 'Save PO Entry';

  const today = new Date().toISOString().split('T')[0];
  const dateInput = document.getElementById('po-date');
  if (dateInput) dateInput.value = today;

  const poDateInput = document.getElementById('po-date-input');
  if (poDateInput) poDateInput.value = today;

  const monthPreview = document.getElementById('po-month-preview');
  if (monthPreview) monthPreview.value = getRealTimeMonth(today);

  populateSupplierDropdowns();

  const modal = document.getElementById('modal-add-po');
  modal && modal.classList.remove('hidden');
}

function handlePOPaymentTermsDaysChange() {
  const daysSelect = document.getElementById('po-payment-terms-days');
  const textInput = document.getElementById('po-payment-terms-text');
  const advanceContainer = document.getElementById('po-advance-amount-container');
  const advanceInput = document.getElementById('po-advance-amount');

  if (!daysSelect) return;

  if (daysSelect.value === 'Advanced') {
    if (textInput) textInput.style.display = 'none';
    if (advanceContainer) {
      advanceContainer.style.display = 'flex';
      if (advanceInput) advanceInput.focus();
    }
  } else {
    if (textInput) textInput.style.display = '';
    if (advanceContainer) advanceContainer.style.display = 'none';
  }
}
window.handlePOPaymentTermsDaysChange = handlePOPaymentTermsDaysChange;

function handleIGRPaymentTermsChange() {
  const termsSelect = document.getElementById('igr-payment-terms');
  const advanceContainer = document.getElementById('igr-advance-amount-container');
  const advanceInput = document.getElementById('igr-advance-amount');

  if (!termsSelect) return;

  if (termsSelect.value === 'Advanced') {
    termsSelect.style.flex = '0 0 135px';
    termsSelect.style.minWidth = '125px';
    if (advanceContainer) {
      advanceContainer.style.display = 'flex';
      if (advanceInput) advanceInput.focus();
    }
  } else {
    termsSelect.style.flex = '1';
    termsSelect.style.minWidth = '';
    if (advanceContainer) advanceContainer.style.display = 'none';
  }
}
window.handleIGRPaymentTermsChange = handleIGRPaymentTermsChange;

function resetPOForm(initialItems) {
  editingPOId = null;
  ['po-no', 'po-igr-no', 'po-taxable-preview', 'po-cgst', 'po-sgst', 'po-igst', 'po-trans-as-invoice', 'po-trans-unit-preview', 'po-total-preview', 'po-payment-terms-days', 'po-payment-terms-text', 'po-advance-amount', 'po-supplier-address', 'po-kind-attn', 'po-round-off', 'po-remarks', 'po-delivery-date'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  handlePOPaymentTermsDaysChange();
  const suppEl = document.getElementById('po-supplier-select');
  if (suppEl) suppEl.value = '';

  const taxRateEl = document.getElementById('po-tax-rate');
  if (taxRateEl) taxRateEl.value = '18_intra';

  const transEl = document.getElementById('po-trans-as-invoice');
  if (transEl) transEl.value = '';

  const roundOffEl = document.getElementById('po-round-off');
  if (roundOffEl) roundOffEl.value = '';

  const defaultAddr = "Plot No. 94, KIADB Industrial Area, Malur,\n3rd phase, Sy No. 72, Nosigere village Kasaba Hobli,\nMALUR, Karnataka, 563130, India";
  const warehouseEl = document.getElementById('po-warehouse');
  if (warehouseEl) warehouseEl.value = 'Camduct Warehouse';
  const bNameEl = document.getElementById('po-billing-name');
  if (bNameEl) bNameEl.value = 'Deepak KV';
  const bMobEl = document.getElementById('po-billing-mobile');
  if (bMobEl) bMobEl.value = '9845013267';
  const bAddrEl = document.getElementById('po-billing-address');
  if (bAddrEl) bAddrEl.value = defaultAddr;
  const dNameEl = document.getElementById('po-delivery-name');
  if (dNameEl) dNameEl.value = 'NAVEEN KUMAR S';
  const dMobEl = document.getElementById('po-delivery-mobile');
  if (dMobEl) dMobEl.value = '9845595113';
  const dAddrEl = document.getElementById('po-delivery-address');
  if (dAddrEl) dAddrEl.value = defaultAddr;

  const defaultUnit = (currentAddPOCategory === 'raw_materials') ? 'Kgs' : 'NOS';
  const defaultItems = (Array.isArray(initialItems) && initialItems.length > 0) ? initialItems : [{
    make: '',
    raw_material: '',
    hsn_code: '',
    item_description: '',
    qty: '',
    unit: defaultUnit,
    rate: '',
    basic: 0
  }];

  renderPOItemRows(defaultItems);
  updateSearchInputIcons();

  // Auto-suggest next sequential PO Number based on active Financial Year
  if (!editingPOId && typeof apiFetch === 'function') {
    apiFetch('/api/purchase/next-po-no').then(r => r.ok ? r.json() : null).then(data => {
      if (data && data.next_po_no) {
        const poNoEl = document.getElementById('po-no');
        if (poNoEl && !poNoEl.value) poNoEl.value = data.next_po_no;
      }
    }).catch(() => {});
  }
}

function recalculatePOModalFields() {
  const itemCards = document.querySelectorAll('#po-items-container .po-item-card');
  let totalBasic = 0;
  let totalQty = 0;

  itemCards.forEach(card => {
    const qty = parseFloat(card.querySelector('.po-item-qty')?.value) || 0;
    const rate = parseFloat(card.querySelector('.po-item-rate')?.value) || 0;
    const basic = qty * rate;
    const basicEl = card.querySelector('.po-item-basic');
    if (basicEl) basicEl.value = basic.toFixed(2);

    totalBasic += basic;
    totalQty += qty;
  });

  const trans = parseFloat(document.getElementById('po-trans-as-invoice')?.value) || 0;
  const roundOff = parseFloat(document.getElementById('po-round-off')?.value) || 0;
  const taxableBase = totalBasic + trans;

  const taxSelection = document.getElementById('po-tax-rate')?.value || '18_intra';
  let cgstRate = 0, sgstRate = 0, igstRate = 0;

  if (taxSelection === '18_intra') {
    cgstRate = 0.09;
    sgstRate = 0.09;
  } else if (taxSelection === '18_inter') {
    igstRate = 0.18;
  } else if (taxSelection === '9_intra') {
    cgstRate = 0.045;
    sgstRate = 0.045;
  } else if (taxSelection === '9_inter') {
    igstRate = 0.09;
  } else if (taxSelection === '12_intra') {
    cgstRate = 0.06;
    sgstRate = 0.06;
  } else if (taxSelection === '12_inter') {
    igstRate = 0.12;
  } else if (taxSelection === '5_intra') {
    cgstRate = 0.025;
    sgstRate = 0.025;
  } else if (taxSelection === '5_inter') {
    igstRate = 0.05;
  } else if (taxSelection === '28_intra') {
    cgstRate = 0.14;
    sgstRate = 0.14;
  } else if (taxSelection === '28_inter') {
    igstRate = 0.28;
  } else if (taxSelection === '0') {
    cgstRate = 0;
    sgstRate = 0;
    igstRate = 0;
  }

  const cgst = taxableBase * cgstRate;
  const sgst = taxableBase * sgstRate;
  const igst = taxableBase * igstRate;
  const totalTax = cgst + sgst + igst;

  const taxableBaseEl = document.getElementById('po-taxable-preview');
  if (taxableBaseEl) taxableBaseEl.value = taxableBase.toFixed(2);

  const cgstEl = document.getElementById('po-cgst');
  if (cgstEl) cgstEl.value = cgst.toFixed(2);

  const sgstEl = document.getElementById('po-sgst');
  if (sgstEl) sgstEl.value = sgst.toFixed(2);

  const igstEl = document.getElementById('po-igst');
  if (igstEl) igstEl.value = igst.toFixed(2);

  const transUnit = totalQty > 0 ? (trans / totalQty) : 0;
  const transUnitEl = document.getElementById('po-trans-unit-preview');
  if (transUnitEl) transUnitEl.value = transUnit.toFixed(4);

  const grandTotal = taxableBase + totalTax + roundOff;
  const totalEl = document.getElementById('po-total-preview');
  if (totalEl) totalEl.value = grandTotal.toFixed(2);
}

async function submitPOEntry() {
  const isPurchaseUser = currentUser && currentUser.role === 'purchase';
  const isAdminUser = currentUser && (currentUser.role === 'admin' || currentUser.hasAdminPower);

  if (!isPurchaseUser && !isAdminUser) {
    showToast('Only Purchase Department users or Admin can save PO entries', 'error');
    return;
  }

  const saveBtn = document.getElementById('save-po-btn');
  const date = document.getElementById('po-date').value;
  const po_no = document.getElementById('po-no').value.trim();
  const supplier = document.getElementById('po-supplier-select').value.trim();

  if (!date) {
    showToast('Please select a Date', 'error');
    return;
  }
  if (!supplier) {
    showToast('Please select a Supplier Name', 'error');
    return;
  }

  const itemCards = document.querySelectorAll('#po-items-container .po-item-card');
  if (itemCards.length === 0) {
    showToast('Please add at least one Item', 'error');
    return;
  }

  const items = [];
  let totalQty = 0;
  let totalBasic = 0;

  for (let i = 0; i < itemCards.length; i++) {
    const card = itemCards[i];
    const make = card.querySelector('.po-item-make')?.value.trim() || '';
    const raw_material = card.querySelector('.po-item-raw-material')?.value.trim() || '';
    const hsn_code = card.querySelector('.po-item-hsn')?.value.trim() || '-';
    const item_description = card.querySelector('.po-item-desc')?.value.trim() || '';
    const qty = parseFloat(card.querySelector('.po-item-qty')?.value) || 0;
    const unit = card.querySelector('.po-item-unit')?.value || getUnitForRawMaterial(raw_material);
    const rate = parseFloat(card.querySelector('.po-item-rate')?.value) || 0;
    const basic = qty * rate;

    if (!make) {
      showToast(`Item #${i + 1}: Please select a Make Brand`, 'error');
      return;
    }
    if (!raw_material) {
      showToast(`Item #${i + 1}: Please select a Raw Material Category`, 'error');
      return;
    }
    if (qty <= 0) {
      showToast(`Item #${i + 1}: Please enter a valid Quantity greater than 0`, 'error');
      return;
    }

    saveCustomMake(make);
    saveCustomRawMaterial(raw_material);
    saveCustomSupplier(supplier);

    items.push({
      item_index: i + 1,
      make,
      raw_material,
      hsn_code,
      item_description: item_description || `${raw_material} Make: ${make}`,
      qty,
      unit,
      rate,
      basic
    });

    totalQty += qty;
    totalBasic += basic;
  }

  const paymentTermsDays = document.getElementById('po-payment-terms-days').value;
  const paymentTermsText = document.getElementById('po-payment-terms-text').value.trim();
  const advanceAmountInput = document.getElementById('po-advance-amount');
  const advanceAmount = advanceAmountInput ? advanceAmountInput.value.trim() : '';

  const deliveryDateInput = document.getElementById('po-delivery-date');
  const deliveryDate = deliveryDateInput ? deliveryDateInput.value.trim() : '';

  if (!deliveryDate) {
    showToast('Please enter Delivery Date', 'error');
    if (deliveryDateInput) deliveryDateInput.focus();
    return;
  }

  if (!paymentTermsDays) {
    showToast('Please select Payment Terms', 'error');
    return;
  }

  let payment_terms = '';
  if (paymentTermsDays === 'Advanced') {
    if (!advanceAmount) {
      showToast('Please enter the amount paid', 'error');
      advanceAmountInput && advanceAmountInput.focus();
      return;
    }
    const cleanAmt = advanceAmount.replace(/^₹\s*/, '').trim();
    const formattedAmt = /^Rs\.?|^INR|^₹/i.test(cleanAmt) ? cleanAmt : (/^\d/.test(cleanAmt) ? `₹${cleanAmt}` : cleanAmt);
    payment_terms = `Advanced (Paid: ${formattedAmt})`;
  } else {
    payment_terms = paymentTermsText ? `${paymentTermsDays} ${paymentTermsText}` : paymentTermsDays;
  }
  const primaryItem = items[0];

  const payload = {
    date,
    po_no: po_no || '—',
    po_date: document.getElementById('po-date-input').value || date,
    supplier: supplier || '—',
    supplier_address: document.getElementById('po-supplier-address').value.trim(),
    payment_terms,
    advance_amount: paymentTermsDays === 'Advanced' ? advanceAmount : '',
    warehouse: document.getElementById('po-warehouse').value.trim(),
    kind_attn: document.getElementById('po-kind-attn').value.trim(),
    billing_address: document.getElementById('po-billing-address').value.trim(),
    billing_name: document.getElementById('po-billing-name').value.trim(),
    billing_mobile: document.getElementById('po-billing-mobile').value.trim(),
    delivery_address: document.getElementById('po-delivery-address').value.trim(),
    delivery_name: document.getElementById('po-delivery-name').value.trim(),
    delivery_mobile: document.getElementById('po-delivery-mobile').value.trim(),
    delivery_date: deliveryDate,
    
    // Multi-item payload
    items,

    // Summary fields for table & backward compatibility
    make: items.length === 1 ? primaryItem.make : items.map(x => x.make).filter((v, i, a) => a.indexOf(v) === i).join(', '),
    raw_material: items.length === 1 ? primaryItem.raw_material : items.map(x => x.raw_material).filter((v, i, a) => a.indexOf(v) === i).join(', '),
    item_description: items.length === 1 ? primaryItem.item_description : items.map((it, idx) => `(${idx + 1}) ${it.item_description}`).join(' | '),
    hsn_code: primaryItem.hsn_code,
    unit: primaryItem.unit,
    qty: totalQty,
    rate: items.length === 1 ? primaryItem.rate : (totalQty > 0 ? (totalBasic / totalQty) : primaryItem.rate),
    basic: totalBasic,

    tax_rate: document.getElementById('po-tax-rate')?.value || '18_intra',
    igr_no: document.getElementById('po-igr-no')?.value?.trim() || '',
    cgst: parseFloat(document.getElementById('po-cgst').value) || 0,
    sgst: parseFloat(document.getElementById('po-sgst').value) || 0,
    igst: parseFloat(document.getElementById('po-igst').value) || 0,
    trans_as_invoice: parseFloat(document.getElementById('po-trans-as-invoice').value) || 0,
    round_off: parseFloat(document.getElementById('po-round-off').value) || 0,
    remarks: document.getElementById('po-remarks').value.trim(),
    branch: currentBranch,
    po_category: currentAddPOCategory || 'raw_materials'
  };

  saveBtn.disabled = true;
  saveBtn.textContent = editingPOId ? 'Updating...' : 'Saving...';

  try {
    const isEdit = editingPOId !== null;
    const url = isEdit ? `/purchase/po/${editingPOId}` : '/purchase/po';
    const method = isEdit ? 'PUT' : 'POST';

    const res = await apiFetch(url, {
      method,
      body: JSON.stringify(payload)
    });

    if (!res || !res.ok) {
      const err = res ? await res.json().catch(() => ({})) : {};
      throw new Error(err.error || `Server error (${res ? res.status : 'No response'})`);
    }

    if (supplier) saveCustomSupplier(supplier);

    showToast(isEdit ? 'PO Entry updated successfully' : 'PO Entry created successfully', 'success');
    document.getElementById('modal-add-po').classList.add('hidden');
    resetPOForm();
    switchPOSubTab(currentAddPOCategory, { pushHistory: true });
    await loadPOEntries();
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    saveBtn.disabled = false;
    saveBtn.textContent = editingPOId ? 'Update PO Entry' : 'Save PO Entry';
  }
}

function openEditPOModal(id) {
  const item = currentPOEntries.find(x => String(x.id) === String(id));
  if (!item) return;

  editingPOId = id;
  currentAddPOCategory = item.po_category || getPOCategory(item) || 'raw_materials';
  updatePOModalCategoryHeader();
  populateSupplierDropdowns();

  const modal = document.getElementById('modal-add-po');
  const title = document.getElementById('po-modal-title');
  const saveBtn = document.getElementById('save-po-btn');

  if (title) title.textContent = `Edit PO Entry (#${item.sl_no}) — ${getCategoryDisplayName(currentAddPOCategory)}`;
  if (saveBtn) saveBtn.textContent = 'Update PO Entry';

  const slPreview = document.getElementById('po-sl-no-preview');
  if (slPreview) slPreview.value = `#${item.sl_no}`;

  document.getElementById('po-date').value = item.date ? item.date.split('T')[0] : '';
  document.getElementById('po-month-preview').value = item.month || getRealTimeMonth(item.date);
  document.getElementById('po-no').value = item.po_no || '';
  document.getElementById('po-date-input').value = item.po_date ? item.po_date.split('T')[0] : '';
  document.getElementById('po-supplier-select').value = item.supplier || '';
  if (document.getElementById('po-igr-no')) document.getElementById('po-igr-no').value = item.igr_no || '';

  // Determine tax rate selection
  const taxRateEl = document.getElementById('po-tax-rate');
  if (taxRateEl) {
    if (item.tax_rate) {
      taxRateEl.value = item.tax_rate;
    } else if (Number(item.igst || 0) > 0) {
      taxRateEl.value = '18_inter';
    } else {
      taxRateEl.value = '18_intra';
    }
  }

  document.getElementById('po-trans-as-invoice').value = (item.trans_as_invoice && Number(item.trans_as_invoice) !== 0) ? item.trans_as_invoice : '';
  document.getElementById('po-round-off').value = (item.round_off && Number(item.round_off) !== 0) ? item.round_off : '';

  document.getElementById('po-supplier-address').value = item.supplier_address || '';
  document.getElementById('po-warehouse').value = item.warehouse || 'Camduct Warehouse';
  document.getElementById('po-kind-attn').value = item.kind_attn || '';
  document.getElementById('po-billing-address').value = item.billing_address || '';
  document.getElementById('po-billing-name').value = item.billing_name || 'Deepak KV';
  document.getElementById('po-billing-mobile').value = item.billing_mobile || '9845013267';
  document.getElementById('po-delivery-address').value = item.delivery_address || '';
  document.getElementById('po-delivery-name').value = item.delivery_name || 'NAVEEN KUMAR S';
  document.getElementById('po-delivery-mobile').value = item.delivery_mobile || '9845595113';
  document.getElementById('po-delivery-date').value = item.delivery_date ? item.delivery_date.split('T')[0] : '';
  document.getElementById('po-remarks').value = item.remarks || '';

  const terms = item.payment_terms || '';
  if (/^advanced/i.test(terms.trim())) {
    document.getElementById('po-payment-terms-days').value = 'Advanced';
    let advAmt = item.advance_amount || '';
    if (!advAmt) {
      const m = terms.match(/Paid:\s*([^)]+)/i) || terms.match(/Advanced\s*[:\-\(]?\s*([^)]*)\)?/i);
      if (m && m[1]) advAmt = m[1].trim();
    }
    const advInput = document.getElementById('po-advance-amount');
    if (advInput) advInput.value = advAmt;
    handlePOPaymentTermsDaysChange();
  } else {
    const match = terms.match(/^(\d+(?:-\d+)?\s*days)\b(.*)/i);
    if (match) {
      document.getElementById('po-payment-terms-days').value = match[1].trim();
      document.getElementById('po-payment-terms-text').value = match[2].trim();
    } else {
      const daysSelect = document.getElementById('po-payment-terms-days');
      let matchedOption = '';
      if (daysSelect) {
        for (const opt of daysSelect.options) {
          if (opt.value && terms.toLowerCase().startsWith(opt.value.toLowerCase())) {
            matchedOption = opt.value;
            break;
          }
        }
      }
      if (matchedOption) {
        document.getElementById('po-payment-terms-days').value = matchedOption;
        document.getElementById('po-payment-terms-text').value = terms.slice(matchedOption.length).trim();
      } else {
        document.getElementById('po-payment-terms-days').value = '';
        document.getElementById('po-payment-terms-text').value = terms;
      }
    }
    handlePOPaymentTermsDaysChange();
  }

  // Load items
  if (Array.isArray(item.items) && item.items.length > 0) {
    renderPOItemRows(item.items);
  } else {
    renderPOItemRows([{
      make: item.make || '',
      raw_material: item.raw_material || '',
      hsn_code: item.hsn_code || '',
      item_description: item.item_description || '',
      qty: item.qty || '',
      unit: item.unit || getUnitForCategoryItem(item.raw_material, currentAddPOCategory),
      rate: item.rate || '',
      basic: item.basic || 0
    }]);
  }

  recalculatePOModalFields();
  updateSearchInputIcons();
  modal && modal.classList.remove('hidden');
}

async function deletePOEntry(id) {
  if (!confirm('Are you sure you want to delete this PO entry?')) return;
  try {
    const res = await apiFetch(`/purchase/po/${id}`, { method: 'DELETE' });
    if (!res || !res.ok) {
      const err = res ? await res.json().catch(() => ({})) : {};
      throw new Error(err.error || 'Failed to delete PO entry');
    }
    showToast('PO entry deleted successfully', 'success');
    await loadPOEntries();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

window.openEditPOModal = openEditPOModal;
window.deletePOEntry = deletePOEntry;

// ─── WO (WORK ORDER) DATA MODULE ─────────────────────────────────────────────

function toggleWODesc(btn) {
  const wrapper = btn.closest('.wo-desc-wrapper');
  if (!wrapper) return;
  const textEl = wrapper.querySelector('.wo-desc-text');
  if (!textEl) return;

  if (textEl.classList.contains('wo-desc-clamped')) {
    textEl.classList.remove('wo-desc-clamped');
    textEl.classList.add('wo-desc-expanded');
    btn.textContent = 'Read less';
  } else {
    textEl.classList.remove('wo-desc-expanded');
    textEl.classList.add('wo-desc-clamped');
    btn.textContent = 'Read more';
  }
}
window.toggleWODesc = toggleWODesc;

function renderWODescriptionHtml(rawDesc) {
  const fullDesc = (rawDesc || '').trim();
  if (!fullDesc || fullDesc === '—' || fullDesc === '-') {
    return '—';
  }
  if (fullDesc.length <= 35 && !fullDesc.includes('\n')) {
    return `<div class="wo-desc-wrapper"><div style="line-height:1.4; font-size:0.83rem; word-break:break-word;">${escapeHtml(fullDesc)}</div></div>`;
  }
  return `
    <div class="wo-desc-wrapper">
      <div class="wo-desc-text wo-desc-clamped">
        ${escapeHtml(fullDesc)}
      </div>
      <button type="button" class="btn-wo-desc-toggle" onclick="toggleWODesc(this)">Read more</button>
    </div>
  `;
}

async function loadWOEntries(silent = false) {
  const tbody = document.getElementById('wo-tbody');
  if (!tbody) return;

  if (!silent && currentWOEntries.length === 0) {
    tbody.innerHTML = `<tr><td colspan="22" style="text-align:center; padding:24px; color:var(--text-muted);"><span class="spinner"></span> Loading Work Order records...</td></tr>`;
  }

  try {
    const fromDate = (document.getElementById('wo-export-from-date')?.value || document.getElementById('export-from-date')?.value || '').trim();
    const toDate = (document.getElementById('wo-export-to-date')?.value || document.getElementById('export-to-date')?.value || '').trim();
    const hasDateRange = Boolean(fromDate || toDate);

    const selectedMonth = tabMonthFilters['wo'] || 'all';
    const selectedYear = tabYearFilters['wo'] || 'all';

    let url = `/purchase/wo?branch=${encodeURIComponent(currentBranch)}&_t=${Date.now()}`;
    if (hasDateRange) {
      url += `&month=all&year=all`;
      if (fromDate) url += `&from_date=${encodeURIComponent(fromDate)}`;
      if (toDate) url += `&to_date=${encodeURIComponent(toDate)}`;
    } else {
      url += `&month=${encodeURIComponent(selectedMonth)}&year=${encodeURIComponent(selectedYear)}`;
    }

    const res = await apiFetch(url);
    if (!res || !res.ok) throw new Error('Failed to load WO entries');
    const data = await res.json();
    currentWOEntries = hasDateRange ? (data || []) : filterEntriesBySelectedMonthAndYear(data || [], selectedMonth, selectedYear);

    populateSupplierDropdowns();

    const selectedVendor = document.getElementById('wo-export-vendor-select')?.value || 'all';
    const selectedTerms = document.getElementById('wo-export-terms-select')?.value || 'all';
    let filteredEntries = [...currentWOEntries];

    if (hasDateRange) {
      filteredEntries = filteredEntries.filter(item => {
        const rawDate = item.date || item.wo_date || item.created_at || '';
        const d = String(rawDate).split(' ')[0].split('T')[0];
        const rawWoDate = item.wo_date || item.date || '';
        const wd = String(rawWoDate).split(' ')[0].split('T')[0];
        const inRange = (val) => {
          if (!val) return false;
          if (fromDate && val < fromDate) return false;
          if (toDate && val > toDate) return false;
          return true;
        };
        return inRange(d) || inRange(wd);
      });
    }

    if (selectedVendor !== 'all') {
      const vLower = selectedVendor.toLowerCase();
      filteredEntries = filteredEntries.filter(item => (item.vendor_name && item.vendor_name.toLowerCase().includes(vLower)) || (item.supplier && item.supplier.toLowerCase().includes(vLower)));
    }

    if (selectedTerms !== 'all') {
      const tLower = selectedTerms.toLowerCase();
      const numMatch = selectedTerms.match(/\d+/);
      const daysNum = numMatch ? numMatch[0] : null;

      filteredEntries = filteredEntries.filter(item => {
        const terms = (item.payment_terms || '').toLowerCase();
        if (terms.includes(tLower)) return true;
        if (daysNum && terms.includes(daysNum)) return true;
        return false;
      });
    }

    if (currentWOStatusFilter !== 'all') {
      filteredEntries = filteredEntries.filter(item => {
        const s = item.moderation_status || 'approved';
        return s === currentWOStatusFilter;
      });
    }

    // Update Stat Cards
    const countEl = document.getElementById('wo-stat-count');
    const basicEl = document.getElementById('wo-stat-basic-val');
    const gstEl = document.getElementById('wo-stat-gst-val');
    const totalEl = document.getElementById('wo-stat-total-val');

    let totBasic = 0, totGst = 0, totGrand = 0;
    filteredEntries.forEach(item => {
      totBasic += (item.basic || 0);
      totGst += ((item.cgst || 0) + (item.sgst || 0) + (item.igst || 0));
      totGrand += (item.total || 0);
    });

    if (countEl) countEl.textContent = filteredEntries.length;
    if (basicEl) basicEl.textContent = `₹${totBasic.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
    if (gstEl) gstEl.textContent = `₹${totGst.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
    if (totalEl) totalEl.textContent = `₹${totGrand.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;

    woCurrentPage = renderGenericPagination({
      containerIds: ['wo-pagination-top', 'wo-pagination-bottom'],
      currentPage: woCurrentPage,
      totalItems: filteredEntries.length,
      pageSize: PURCHASE_PAGE_SIZE,
      onPageChange: (newPage) => {
        woCurrentPage = newPage;
        loadWOEntries(true);
      }
    });

    if (filteredEntries.length === 0) {
      tbody.innerHTML = `<tr><td colspan="22" style="text-align:center; padding:24px; color:var(--text-muted);">No Work Order entries found for ${capitalize(currentBranch)} (${selectedMonth})</td></tr>`;
      requestAnimationFrame(() => setTimeout(() => fixStickyRightOffsets(tbody), 0));
      return;
    }

    const startIdx = (woCurrentPage - 1) * PURCHASE_PAGE_SIZE;
    const pagedEntries = filteredEntries.slice(startIdx, startIdx + PURCHASE_PAGE_SIZE);

    tbody.innerHTML = pagedEntries.map((item, idx) => `
      <tr>
        <td style="font-weight:700; color:var(--text-primary); text-align:center;">${startIdx + idx + 1}</td>
        <td style="font-weight:600;">${escapeHtml(item.month || getRealTimeMonth(item.date))}</td>
        <td>${formatDate(item.date)}</td>
        <td style="font-weight:600; color:var(--accent);">${escapeHtml(item.wo_no || '—')}</td>
        <td>${formatDate(item.wo_date || item.date)}</td>
        <td style="font-weight:600; color:#475569;">${escapeHtml(getPaymentTermsDays(item.payment_terms))}</td>
        <td><strong>${escapeHtml(item.vendor_name || item.supplier || '—')}</strong></td>
        <td>${escapeHtml(item.kind_attn || '—')}</td>
        <td>${escapeHtml(item.project_name || '—')}</td>
        <td style="min-width:220px; max-width:320px; vertical-align:top; white-space:normal;">${renderWODescriptionHtml(item.item_description || item.description)}</td>
        <td style="text-align:center;">${escapeHtml(item.hsn_code || '-')}</td>
        <td style="font-weight:600; text-align:center; white-space:nowrap;">${escapeHtml(item.unit || 'Sqmt')}</td>
        <td style="text-align:right; white-space:nowrap;">${(item.qty || 0).toLocaleString('en-IN')}</td>
        <td style="text-align:right; white-space:nowrap;">₹${(item.rate || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
        <td style="text-align:right; font-weight:600; white-space:nowrap;">₹${(item.basic || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
        <td style="text-align:right; white-space:nowrap;">₹${(item.cgst || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
        <td style="text-align:right; white-space:nowrap;">₹${(item.sgst || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
        <td style="text-align:right; white-space:nowrap;">₹${(item.igst || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
        <td style="text-align:right; white-space:nowrap;">₹${(item.round_off || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
        <td style="text-align:right; font-weight:700; color:var(--text-primary); white-space:nowrap;">₹${(item.total || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
        <td class="sticky-col-right sticky-col-right-2 col-asset" style="text-align:center;">${renderWOAssetHtml(item)}</td>
        <td class="sticky-col-right sticky-col-right-1 col-moderation" style="text-align:center;">${renderWOModerationHtml(item)}</td>
      </tr>
    `).join('');

    requestAnimationFrame(() => setTimeout(() => fixStickyRightOffsets(tbody), 0));

  } catch (err) {
    if (!silent) showToast(`Error loading WO: ${err.message}`, 'error');
  }
}

function recalculateWOModalFields() {
  const itemCards = document.querySelectorAll('#wo-items-container .wo-item-card');
  let totalBasic = 0;

  itemCards.forEach(card => {
    const qty = parseFloat(card.querySelector('.wo-item-qty')?.value) || 0;
    const rate = parseFloat(card.querySelector('.wo-item-rate')?.value) || 0;
    const basic = qty * rate;
    const basicEl = card.querySelector('.wo-item-basic');
    if (basicEl) basicEl.value = basic.toFixed(2);

    totalBasic += basic;
  });

  const roundOff = parseFloat(document.getElementById('wo-round-off')?.value) || 0;
  const taxableBase = totalBasic;

  const taxSelection = document.getElementById('wo-tax-rate')?.value || '18_intra';
  let cgstRate = 0, sgstRate = 0, igstRate = 0;

  if (taxSelection === '18_intra') {
    cgstRate = 0.09;
    sgstRate = 0.09;
  } else if (taxSelection === '18_inter') {
    igstRate = 0.18;
  } else if (taxSelection === '9_intra') {
    cgstRate = 0.045;
    sgstRate = 0.045;
  } else if (taxSelection === '9_inter') {
    igstRate = 0.09;
  } else if (taxSelection === '12_intra') {
    cgstRate = 0.06;
    sgstRate = 0.06;
  } else if (taxSelection === '12_inter') {
    igstRate = 0.12;
  } else if (taxSelection === '5_intra') {
    cgstRate = 0.025;
    sgstRate = 0.025;
  } else if (taxSelection === '5_inter') {
    igstRate = 0.05;
  } else if (taxSelection === '28_intra') {
    cgstRate = 0.14;
    sgstRate = 0.14;
  } else if (taxSelection === '28_inter') {
    igstRate = 0.28;
  } else if (taxSelection === '0') {
    cgstRate = 0;
    sgstRate = 0;
    igstRate = 0;
  }

  const cgst = taxableBase * cgstRate;
  const sgst = taxableBase * sgstRate;
  const igst = taxableBase * igstRate;
  const totalTax = cgst + sgst + igst;

  const taxableBaseEl = document.getElementById('wo-taxable-preview');
  if (taxableBaseEl) taxableBaseEl.value = taxableBase.toFixed(2);

  const cgstEl = document.getElementById('wo-cgst');
  if (cgstEl) cgstEl.value = cgst.toFixed(2);

  const sgstEl = document.getElementById('wo-sgst');
  if (sgstEl) sgstEl.value = sgst.toFixed(2);

  const igstEl = document.getElementById('wo-igst');
  if (igstEl) igstEl.value = igst.toFixed(2);

  const grandTotal = taxableBase + totalTax + roundOff;
  const totalEl = document.getElementById('wo-total-preview');
  if (totalEl) totalEl.value = grandTotal.toFixed(2);
}

function resetWOForm(initialItems) {
  editingWOId = null;
  ['wo-no', 'wo-project-name', 'wo-invoice-no', 'wo-invoice-date', 'wo-site-name', 'wo-delivery-date', 'wo-taxable-preview', 'wo-cgst', 'wo-sgst', 'wo-igst', 'wo-total-preview', 'wo-vendor-address', 'wo-kind-attn', 'wo-round-off', 'wo-remarks'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  const vendorEl = document.getElementById('wo-vendor-select');
  if (vendorEl) vendorEl.value = '';

  const taxRateEl = document.getElementById('wo-tax-rate');
  if (taxRateEl) taxRateEl.value = '18_intra';

  const roundOffEl = document.getElementById('wo-round-off');
  if (roundOffEl) roundOffEl.value = '';

  const termsDaysEl = document.getElementById('wo-payment-terms-days');
  if (termsDaysEl) termsDaysEl.value = '15- 30 days';
  const termsTextEl = document.getElementById('wo-payment-terms-text');
  if (termsTextEl) termsTextEl.value = 'from the date invoice submission';

  const defaultBillingAddr = "Plot No. 94, KIADB Industrial Area, Malur,\n3rd phase, Sy No. 72, Nosigere village Kasaba Hobli,, MALUR,\nKarnataka, 563130\nIndia";
  const defaultSiteAddr = "factory Plot no 94, KIADB Industrial Area,\nMalur 3rd Phase, Sy No 72, Nosigere Village, Kasaba Hobli, MALUR,\nKarnataka, 563130\nIndia";

  const bNameEl = document.getElementById('wo-billing-name');
  if (bNameEl) bNameEl.value = 'Deepak KV';
  const bMobEl = document.getElementById('wo-billing-mobile');
  if (bMobEl) bMobEl.value = '9845013267';
  const bAddrEl = document.getElementById('wo-billing-address');
  if (bAddrEl) bAddrEl.value = defaultBillingAddr;

  const sNameEl = document.getElementById('wo-delivery-name');
  if (sNameEl) sNameEl.value = 'NAVEEN KUMAR S';
  const sMobEl = document.getElementById('wo-delivery-mobile');
  if (sMobEl) sMobEl.value = '9845595113';
  const sAddrEl = document.getElementById('wo-site-address');
  if (sAddrEl) sAddrEl.value = defaultSiteAddr;

  const dDateEl = document.getElementById('wo-delivery-date');
  if (dDateEl) dDateEl.value = '';

  const defaultItems = (Array.isArray(initialItems) && initialItems.length > 0) ? initialItems : [{
    hsn_code: '-',
    item_description: '',
    qty: '',
    unit: 'Sqmt',
    rate: '',
    basic: 0
  }];

  renderWOItemRows(defaultItems);
  updateSearchInputIcons();
}

function openAddWOModal(initialItems) {
  editingWOId = null;
  resetWOForm(initialItems);

  const nextSl = currentWOEntries.length + 1;
  const slPreview = document.getElementById('wo-sl-no-preview');
  if (slPreview) slPreview.value = `#${nextSl}`;

  const title = document.getElementById('wo-modal-title');
  const saveBtn = document.getElementById('save-wo-btn');
  if (title) title.textContent = 'New WO Entry';
  if (saveBtn) saveBtn.textContent = 'Save WO Entry';

  const today = new Date().toISOString().split('T')[0];
  const dateInput = document.getElementById('wo-date');
  if (dateInput) dateInput.value = today;

  const woDateInput = document.getElementById('wo-date-input');
  if (woDateInput) woDateInput.value = today;

  const monthPreview = document.getElementById('wo-month-preview');
  if (monthPreview) monthPreview.value = getRealTimeMonth(today);

  populateSupplierDropdowns();

  const modal = document.getElementById('modal-add-wo');
  modal && modal.classList.remove('hidden');
}

function openEditWOModal(id) {
  const item = currentWOEntries.find(x => String(x.id) === String(id));
  if (!item) return;

  editingWOId = id;
  populateSupplierDropdowns();

  const modal = document.getElementById('modal-add-wo');
  const title = document.getElementById('wo-modal-title');
  const saveBtn = document.getElementById('save-wo-btn');

  if (title) title.textContent = `Edit WO Entry (#${item.sl_no || item.id})`;
  if (saveBtn) saveBtn.textContent = 'Update WO Entry';

  const slPreview = document.getElementById('wo-sl-no-preview');
  if (slPreview) slPreview.value = `#${item.sl_no || item.id}`;

  document.getElementById('wo-date').value = item.date ? item.date.split('T')[0] : '';
  document.getElementById('wo-month-preview').value = item.month || getRealTimeMonth(item.date);
  document.getElementById('wo-no').value = item.wo_no || '';
  document.getElementById('wo-date-input').value = item.wo_date ? item.wo_date.split('T')[0] : '';
  document.getElementById('wo-project-name').value = item.project_name || '';
  const woInvNoEl = document.getElementById('wo-invoice-no');
  if (woInvNoEl) woInvNoEl.value = item.invoice_no || item.inv_no || '';
  const woInvDateEl = document.getElementById('wo-invoice-date');
  if (woInvDateEl) woInvDateEl.value = item.invoice_date ? item.invoice_date.split('T')[0] : '';
  document.getElementById('wo-vendor-select').value = item.vendor_name || item.supplier || '';
  document.getElementById('wo-kind-attn').value = item.kind_attn || '';
  document.getElementById('wo-vendor-address').value = item.vendor_address || item.supplier_address || '';

  const terms = item.payment_terms || '';
  const match = terms.match(/^(\d+(?:-\s*\d+)?\s*days)\b(.*)/i);
  if (match) {
    document.getElementById('wo-payment-terms-days').value = match[1].trim();
    document.getElementById('wo-payment-terms-text').value = match[2].trim();
  } else {
    document.getElementById('wo-payment-terms-days').value = '15- 30 days';
    document.getElementById('wo-payment-terms-text').value = terms;
  }

  document.getElementById('wo-billing-address').value = item.billing_address || "Plot No. 94, KIADB Industrial Area, Malur,\n3rd phase, Sy No. 72, Nosigere village Kasaba Hobli,, MALUR,\nKarnataka, 563130\nIndia";
  document.getElementById('wo-billing-name').value = item.billing_name || 'Deepak KV';
  document.getElementById('wo-billing-mobile').value = item.billing_mobile || '9845013267';
  const woSiteNameEl = document.getElementById('wo-site-name');
  if (woSiteNameEl) woSiteNameEl.value = item.site_name || '';
  document.getElementById('wo-site-address').value = item.site_address || item.delivery_address || "factory Plot no 94, KIADB Industrial Area,\nMalur 3rd Phase, Sy No 72, Nosigere Village, Kasaba Hobli, MALUR,\nKarnataka, 563130\nIndia";
  document.getElementById('wo-delivery-name').value = item.site_contact_name || item.delivery_name || 'NAVEEN KUMAR S';
  document.getElementById('wo-delivery-mobile').value = item.site_mobile || item.delivery_mobile || '9845595113';
  document.getElementById('wo-delivery-date').value = item.work_date ? item.work_date.split('T')[0] : (item.delivery_date ? item.delivery_date.split('T')[0] : '');

  const taxRateEl = document.getElementById('wo-tax-rate');
  if (taxRateEl) {
    if (item.tax_rate) {
      taxRateEl.value = item.tax_rate;
    } else if (Number(item.igst || 0) > 0) {
      taxRateEl.value = '18_inter';
    } else {
      taxRateEl.value = '18_intra';
    }
  }

  document.getElementById('wo-round-off').value = (item.round_off && Number(item.round_off) !== 0) ? item.round_off : '';
  document.getElementById('wo-remarks').value = item.remarks || item.notes || '';

  if (Array.isArray(item.items) && item.items.length > 0) {
    renderWOItemRows(item.items);
  } else {
    renderWOItemRows([{
      hsn_code: item.hsn_code || '-',
      item_description: item.item_description || item.description || '',
      qty: item.qty || '',
      unit: item.unit || 'Sqmt',
      rate: item.rate || '',
      basic: item.basic || 0
    }]);
  }

  recalculateWOModalFields();
  updateSearchInputIcons();
  modal && modal.classList.remove('hidden');
}

async function submitWOEntry() {
  const isPurchaseUser = currentUser && currentUser.role === 'purchase';
  const isAdminUser = currentUser && (currentUser.role === 'admin' || currentUser.hasAdminPower);

  if (!isPurchaseUser && !isAdminUser) {
    showToast('Only Purchase Department users or Admin can save Work Orders', 'error');
    return;
  }

  const saveBtn = document.getElementById('save-wo-btn');
  const date = document.getElementById('wo-date').value;
  const wo_no = document.getElementById('wo-no').value.trim();
  const projectNameInput = document.getElementById('wo-project-name');
  const project_name = projectNameInput ? projectNameInput.value.trim() : '';
  const vendor_name = document.getElementById('wo-vendor-select').value.trim();
  const workDateInput = document.getElementById('wo-delivery-date');
  const work_date = workDateInput ? workDateInput.value.trim() : '';

  if (!date) {
    showToast('Please select a Date', 'error');
    return;
  }
  if (!project_name) {
    showToast('Please enter Project Name', 'error');
    if (projectNameInput) projectNameInput.focus();
    return;
  }
  if (!vendor_name) {
    showToast('Please select or enter Contractor / Vendor Name', 'error');
    return;
  }
  if (!work_date) {
    showToast('Please enter Work Date', 'error');
    if (workDateInput) workDateInput.focus();
    return;
  }

  const itemCards = document.querySelectorAll('#wo-items-container .wo-item-card');
  if (itemCards.length === 0) {
    showToast('Please add at least one Work Order Item', 'error');
    return;
  }

  const items = [];
  let totalQty = 0;
  let totalBasic = 0;

  for (let i = 0; i < itemCards.length; i++) {
    const card = itemCards[i];
    const item_description = card.querySelector('.wo-item-desc')?.value.trim() || '';
    const hsn_code = card.querySelector('.wo-item-hsn')?.value.trim() || '-';
    const qty = parseFloat(card.querySelector('.wo-item-qty')?.value) || 0;
    const unit = card.querySelector('.wo-item-unit')?.value || 'Sqmt';
    const rate = parseFloat(card.querySelector('.wo-item-rate')?.value) || 0;
    const basic = qty * rate;

    if (!item_description) {
      showToast(`Item #${i + 1}: Please enter Work Description & Scope`, 'error');
      return;
    }
    if (qty <= 0) {
      showToast(`Item #${i + 1}: Please enter a valid Quantity greater than 0`, 'error');
      return;
    }

    items.push({
      item_index: i + 1,
      item_description,
      hsn_code,
      qty,
      unit,
      rate,
      basic
    });

    totalQty += qty;
    totalBasic += basic;
  }

  const paymentTermsDays = document.getElementById('wo-payment-terms-days').value;
  const paymentTermsText = document.getElementById('wo-payment-terms-text').value.trim();

  const payment_terms = paymentTermsText ? (paymentTermsDays ? `${paymentTermsDays} ${paymentTermsText}` : paymentTermsText) : paymentTermsDays;
  const primaryItem = items[0];

  const payload = {
    date,
    wo_no: wo_no || '—',
    wo_date: document.getElementById('wo-date-input').value || date,
    project_name,
    invoice_no: document.getElementById('wo-invoice-no')?.value.trim() || '',
    inv_no: document.getElementById('wo-invoice-no')?.value.trim() || '',
    invoice_date: document.getElementById('wo-invoice-date')?.value || '',
    vendor_name: vendor_name || '—',
    supplier: vendor_name || '—',
    vendor_address: document.getElementById('wo-vendor-address').value.trim(),
    supplier_address: document.getElementById('wo-vendor-address').value.trim(),
    payment_terms,
    kind_attn: document.getElementById('wo-kind-attn').value.trim(),
    billing_address: document.getElementById('wo-billing-address').value.trim(),
    billing_name: document.getElementById('wo-billing-name').value.trim(),
    billing_mobile: document.getElementById('wo-billing-mobile').value.trim(),
    site_name: document.getElementById('wo-site-name')?.value.trim() || '',
    site_address: document.getElementById('wo-site-address').value.trim(),
    delivery_address: document.getElementById('wo-site-address').value.trim(),
    site_contact_name: document.getElementById('wo-delivery-name').value.trim(),
    delivery_name: document.getElementById('wo-delivery-name').value.trim(),
    site_mobile: document.getElementById('wo-delivery-mobile').value.trim(),
    delivery_mobile: document.getElementById('wo-delivery-mobile').value.trim(),
    work_date,
    delivery_date: work_date,
    
    // Multi-item payload
    items,

    // Summary fields for table & backward compatibility
    item_description: items.length === 1 ? primaryItem.item_description : items.map((it, idx) => `(${idx + 1}) ${it.item_description}`).join(' | '),
    description: items.length === 1 ? primaryItem.item_description : items.map((it, idx) => `(${idx + 1}) ${it.item_description}`).join(' | '),
    hsn_code: primaryItem.hsn_code,
    unit: primaryItem.unit,
    qty: totalQty,
    rate: items.length === 1 ? primaryItem.rate : (totalQty > 0 ? (totalBasic / totalQty) : primaryItem.rate),
    basic: totalBasic,

    tax_rate: document.getElementById('wo-tax-rate')?.value || '18_intra',
    cgst: parseFloat(document.getElementById('wo-cgst').value) || 0,
    sgst: parseFloat(document.getElementById('wo-sgst').value) || 0,
    igst: parseFloat(document.getElementById('wo-igst').value) || 0,
    round_off: parseFloat(document.getElementById('wo-round-off').value) || 0,
    remarks: document.getElementById('wo-remarks').value.trim(),
    notes: document.getElementById('wo-remarks').value.trim(),
    branch: currentBranch
  };

  saveBtn.disabled = true;
  saveBtn.textContent = editingWOId ? 'Updating...' : 'Saving...';

  try {
    const isEdit = editingWOId !== null;
    const url = isEdit ? `/purchase/wo/${editingWOId}` : '/purchase/wo';
    const method = isEdit ? 'PUT' : 'POST';

    const res = await apiFetch(url, {
      method,
      body: JSON.stringify(payload)
    });

    if (!res || !res.ok) {
      const err = res ? await res.json().catch(() => ({})) : {};
      throw new Error(err.error || `Server error (${res ? res.status : 'No response'})`);
    }

    if (vendor_name) saveCustomSupplier(vendor_name);

    showToast(isEdit ? 'WO Entry updated successfully' : 'WO Entry created successfully', 'success');
    document.getElementById('modal-add-wo').classList.add('hidden');
    resetWOForm();
    await loadWOEntries();
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    saveBtn.disabled = false;
    saveBtn.textContent = editingWOId ? 'Update WO Entry' : 'Save WO Entry';
  }
}

async function deleteWOEntry(id) {
  if (!confirm('Are you sure you want to delete this WO entry?')) return;
  try {
    const res = await apiFetch(`/purchase/wo/${id}`, { method: 'DELETE' });
    if (!res || !res.ok) {
      const err = res ? await res.json().catch(() => ({})) : {};
      throw new Error(err.error || 'Failed to delete WO entry');
    }
    showToast('WO entry deleted successfully', 'success');
    await loadWOEntries();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function renderWOAssetHtml(item) {
  const status = item.moderation_status || 'approved';

  const btnDl      = 'width:100%; padding:3px 8px; font-size:0.72rem; font-weight:600; border-radius:4px; cursor:pointer; white-space:nowrap; border:1px solid; line-height:1.3; display:inline-flex; align-items:center; justify-content:center; gap:4px; box-sizing:border-box;';
  const btnView    = 'width:100%; padding:3px 8px; font-size:0.72rem; font-weight:600; border-radius:4px; cursor:pointer; white-space:nowrap; border:1px solid; line-height:1.3; background:#f8fafc; color:#475569; border-color:#cbd5e1; display:inline-flex; align-items:center; justify-content:center; gap:4px; box-sizing:border-box;';
  const btnDraft   = 'width:100%; padding:3px 8px; font-size:0.72rem; font-weight:600; border-radius:4px; cursor:pointer; white-space:nowrap; border:1px solid; line-height:1.3; background:#fffbeb; color:#b45309; border-color:#fcd34d; display:inline-flex; align-items:center; justify-content:center; gap:4px; box-sizing:border-box;';
  const wrap       = 'display:inline-flex; flex-direction:column; gap:4px; align-items:stretch; width:100%; max-width:120px; margin:0 auto;';

  const eyeIconSvg = '<svg width="13" height="13" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" style="display:inline-block; vertical-align:middle; margin-right:3px;"><path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/><path stroke-linecap="round" stroke-linejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/></svg>';

  if (status === 'approved') {
    return `<span style="${wrap}">
      <button onclick="downloadWOPDF(${item.id},'approved')" style="${btnDl} background:#f0fdf4; color:#15803d; border-color:#86efac;" title="Download WO">⬇ Download</button>
      <button onclick="downloadWOPDF(${item.id},'view')"     style="${btnView}" title="View WO">${eyeIconSvg}View</button>
    </span>`;
  }
  if (status === 'rejected') {
    return `<span style="${wrap}">
      <button onclick="downloadWOPDF(${item.id},'rejected')" style="${btnDl} background:#fff1f2; color:#dc2626; border-color:#fca5a5;" title="Download WO">⬇ Download</button>
      <button onclick="downloadWOPDF(${item.id},'view')"     style="${btnView}" title="View WO">${eyeIconSvg}View</button>
    </span>`;
  }
  return `<span style="${wrap}">
    <button onclick="downloadWOPDF(${item.id},'draft')" style="${btnDraft}" title="Download Draft WO with DRAFT watermark">📑 Draft Download</button>
    <button onclick="downloadWOPDF(${item.id},'view')"  style="${btnView}"  title="Preview WO">${eyeIconSvg}View</button>
  </span>`;
}

function renderWOModerationHtml(item) {
  const status = item.moderation_status || 'approved';
  const isAdminUser = currentUser && (currentUser.role === 'admin' || currentUser.hasAdminPower);

  const badgeApproved = `<span style="display:inline-block; padding:4px 10px; border-radius:12px; background:#dcfce7; color:#15803d; font-size:0.75rem; font-weight:600; white-space:nowrap;">✅ Approved</span>`;
  const badgeRejected = `<span style="display:inline-block; padding:4px 10px; border-radius:12px; background:#fee2e2; color:#991b1b; font-size:0.75rem; font-weight:600; white-space:nowrap;">❌ Rejected</span>`;
  const badgePending  = `<span style="display:inline-block; padding:4px 10px; border-radius:12px; background:#fef3c7; color:#b45309; font-size:0.75rem; font-weight:600; white-space:nowrap;">🕐 Pending</span>`;
  const badgeRevise   = `<span style="display:inline-block; padding:4px 10px; border-radius:12px; background:#e0e7ff; color:#3730a3; font-size:0.75rem; font-weight:600; white-space:nowrap;">🔁 Needs Revision</span>`;

  if (isAdminUser) {
    if (status === 'approved') return badgeApproved;
    if (status === 'rejected') return badgeRejected;
    if (status === 'revise') return `<span style="display:inline-block; padding:4px 10px; border-radius:12px; background:#ede9fe; color:#6d28d9; font-size:0.75rem; font-weight:600; white-space:nowrap;">🔁 Asked Revise</span>`;
    return `
      <div style="display:flex; flex-direction:column; gap:4px; align-items:center;">
        <button onclick="moderateWO(${item.id}, 'approved')" style="width:100%; padding:3px 0; font-size:0.72rem; font-weight:600; background:#15803d; color:#fff; border:none; border-radius:5px; cursor:pointer; white-space:nowrap;">✅ Approve</button>
        <button onclick="moderateWO(${item.id}, 'rejected')" style="width:100%; padding:3px 0; font-size:0.72rem; font-weight:600; background:#dc2626; color:#fff; border:none; border-radius:5px; cursor:pointer; white-space:nowrap;">❌ Reject</button>
        <button onclick="moderateWO(${item.id}, 'revise')"   style="width:100%; padding:3px 0; font-size:0.72rem; font-weight:600; background:#7c3aed; color:#fff; border:none; border-radius:5px; cursor:pointer; white-space:nowrap;">🔁 Revise</button>
      </div>
    `;
  }

  if (status === 'approved') return badgeApproved;
  if (status === 'rejected') return badgeRejected;
  if (status === 'revise') {
    const isPurchaseUser = currentUser && currentUser.role === 'purchase';
    if (isPurchaseUser) {
      return `<button class="btn btn-sm" onclick="openEditWOModal(${item.id})" style="padding:4px 10px; border-radius:12px; background:#e0e7ff; color:#3730a3; border:1px solid #c7d2fe; font-size:0.75rem; font-weight:600; cursor:pointer; white-space:nowrap; display:inline-flex; align-items:center; gap:4px; box-shadow:0 1px 2px rgba(0,0,0,0.05);" title="Click to Edit/Revise WO">🔁 Needs Revision</button>`;
    }
    return badgeRevise;
  }
  return badgePending;
}

window.moderateWO = async function(id, status) {
  const labels = { approved: 'Approve', rejected: 'Reject', revise: 'Send for Revision' };
  if (!confirm(`Are you sure you want to ${labels[status] || status} this Work Order?`)) return;
  try {
    const res = await apiFetch(`/purchase/wo/${id}/moderate`, {
      method: 'PATCH',
      body: JSON.stringify({ status })
    });
    if (!res || !res.ok) {
      const err = res ? await res.json().catch(() => ({})) : {};
      throw new Error(err.error || 'Server error');
    }
    const statusLabels = { approved: '✅ WO Approved', rejected: '❌ WO Rejected', revise: '🔁 Sent for Revision' };
    showToast(statusLabels[status] || 'WO moderated', 'success');
    await loadWOEntries();
  } catch (err) {
    showToast(err.message, 'error');
  }
};

async function exportWOExcel() {
  if (typeof XLSX === 'undefined') {
    try {
      await new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = '/vendor/xlsx/xlsx.full.min.js';
        s.onload = resolve;
        s.onerror = () => reject(new Error('Failed to load local XLSX'));
        document.head.appendChild(s);
      });
    } catch (e) {
      showToast('Excel export engine is initializing... Please try again in a moment.', 'warning');
      return;
    }
  }

  const selectedVendor = document.getElementById('wo-export-vendor-select')?.value || 'all';
  const fromDate = document.getElementById('wo-export-from-date')?.value;
  const toDate = document.getElementById('wo-export-to-date')?.value;
  const selectedTerms = document.getElementById('wo-export-terms-select')?.value || 'all';
  let filteredEntries = [...currentWOEntries];

  if (fromDate || toDate) {
    filteredEntries = filteredEntries.filter(item => {
      const d = item.date ? item.date.split('T')[0] : '';
      if (!d) return false;
      if (fromDate && d < fromDate) return false;
      if (toDate && d > toDate) return false;
      return true;
    });
  }

  if (selectedVendor !== 'all') {
    const vLower = selectedVendor.toLowerCase();
    filteredEntries = filteredEntries.filter(item => (item.vendor_name && item.vendor_name.toLowerCase().includes(vLower)) || (item.supplier && item.supplier.toLowerCase().includes(vLower)));
  }

  if (selectedTerms !== 'all') {
    const tLower = selectedTerms.toLowerCase();
    const numMatch = selectedTerms.match(/\d+/);
    const daysNum = numMatch ? numMatch[0] : null;

    filteredEntries = filteredEntries.filter(item => {
      const terms = (item.payment_terms || '').toLowerCase();
      if (terms.includes(tLower)) return true;
      if (daysNum && terms.includes(daysNum)) return true;
      return false;
    });
  }

  if (currentWOStatusFilter !== 'all') {
    filteredEntries = filteredEntries.filter(item => {
      const s = item.moderation_status || 'approved';
      return s === currentWOStatusFilter;
    });
  }

  if (!filteredEntries || filteredEntries.length === 0) {
    showToast('No Work Order entries to export.', 'warning');
    return;
  }

  const wb = XLSX.utils.book_new();
  const headers = [
    'SI NO', 'MONTH', 'DATE', 'WO NO', 'WO DATE', 'PAYMENT TERMS',
    'CONTRACTOR / VENDOR', 'KIND ATTN', 'PROJECT', 'DESCRIPTION', 'HSN',
    'UNIT', 'QTY', 'RATE', 'BASIC', 'CGST', 'SGST', 'IGST', 'ROUND OFF', 'TOTAL', 'STATUS'
  ];

  const rows = [headers];
  filteredEntries.forEach((item, idx) => {
    rows.push([
      idx + 1,
      item.month || getRealTimeMonth(item.date),
      formatDate(item.date),
      item.wo_no || '',
      formatDate(item.wo_date || item.date),
      item.payment_terms || '',
      item.vendor_name || item.supplier || '',
      item.kind_attn || '',
      item.project_name || '',
      item.item_description || item.description || '',
      item.hsn_code || '-',
      item.unit || 'Sqmt',
      item.qty || 0,
      item.rate || 0,
      item.basic || 0,
      item.cgst || 0,
      item.sgst || 0,
      item.igst || 0,
      item.round_off || 0,
      item.total || 0,
      item.moderation_status || 'approved'
    ]);
  });

  const ws = XLSX.utils.aoa_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, 'Work Orders');

  const dateStr = new Date().toISOString().split('T')[0];
  const filename = `Work_Orders_${capitalize(currentBranch)}_${dateStr}.xlsx`;
  XLSX.writeFile(wb, filename);
  showToast(`Downloaded Work Orders Excel (.xlsx) data (${filteredEntries.length} entries)`, 'success');
}

window.openAddWOModal = openAddWOModal;
window.openEditWOModal = openEditWOModal;
window.deleteWOEntry = deleteWOEntry;
window.renderWOAssetHtml = renderWOAssetHtml;
window.renderWOModerationHtml = renderWOModerationHtml;
window.exportWOExcel = exportWOExcel;

// ─── 48-HOUR EDIT STATUS & ACTIONS RENDERER ────────────────────────────────

function renderIGRActionsHtml(item) {
  const isPurchaseUser = currentUser && currentUser.role === 'purchase';
  const isAdminUser = currentUser && (currentUser.role === 'admin' || currentUser.hasAdminPower);
  const isManagerUser = currentUser && currentUser.role === 'manager';

  if (!isPurchaseUser && !isAdminUser && !isManagerUser) return '';

  const createdTime = new Date(item.created_at || item.date).getTime();
  const now = Date.now();
  const ageMs = now - createdTime;
  const isWithin48h = !isNaN(createdTime) && ageMs <= EDIT_WINDOW_MS;
  const hoursLeft = isWithin48h ? Math.ceil((EDIT_WINDOW_MS - ageMs) / (1000 * 60 * 60)) : 0;

  // Manager View: Action column shows ONLY the real-time status/time badge (nothing else)
  if (isManagerUser) {
    if (item.is_unlocked) {
      return `
        <div style="display:flex; align-items:center; justify-content:flex-start;">
          <span style="display:inline-block; padding:4px 10px; border-radius:12px; background:#dcfce7; color:#15803d; font-size:0.75rem; font-weight:600; white-space:nowrap;">🔓 Unlocked</span>
        </div>
      `;
    }
    if (item.edit_requested) {
      return `
        <div style="display:flex; align-items:center; justify-content:flex-start;">
          <span style="display:inline-block; padding:4px 10px; border-radius:12px; background:#fef3c7; color:#b45309; font-size:0.75rem; font-weight:600; white-space:nowrap;">⏳ Requested</span>
        </div>
      `;
    }
    if (isWithin48h) {
      return `
        <div style="display:flex; align-items:center; justify-content:flex-start;">
          <span style="display:inline-block; padding:4px 10px; border-radius:12px; background:#e0e7ff; color:#3730a3; font-size:0.75rem; font-weight:600; white-space:nowrap;">⏱️ ${hoursLeft}h left</span>
        </div>
      `;
    }
    return `
      <div style="display:flex; align-items:center; justify-content:flex-start;">
        <span style="display:inline-block; padding:4px 10px; border-radius:12px; background:#f3f4f6; color:#4b5563; font-size:0.75rem; font-weight:600; white-space:nowrap;">🔒 Locked</span>
      </div>
    `;
  }

  // Admin View: NO Edit or Delete options. Admin ONLY sees status/time badge (e.g. 31h left), or Approve Edit button if edit is requested by Purchase.
  if (isAdminUser) {
    if (item.edit_requested) {
      return `
        <div style="display:flex; align-items:center; gap:6px; flex-wrap:nowrap;">
          <span style="display:inline-block; padding:4px 10px; border-radius:12px; background:#fef3c7; color:#b45309; font-size:0.75rem; font-weight:600; white-space:nowrap;">⏳ Edit Requested</span>
          <button class="btn btn-warning btn-sm" onclick="approveUnlockEntry('igr', ${item.id})" style="padding:3px 10px; font-size:0.75rem; background:#f59e0b; color:#fff; border:none; border-radius:6px; white-space:nowrap; cursor:pointer;">Approve Edit</button>
        </div>
      `;
    }
    if (item.is_unlocked) {
      return `
        <div style="display:flex; align-items:center; gap:6px; flex-wrap:nowrap;">
          <span style="display:inline-block; padding:4px 10px; border-radius:12px; background:#dcfce7; color:#15803d; font-size:0.75rem; font-weight:600; white-space:nowrap;">🔓 Unlocked</span>
          <button class="btn btn-outline btn-sm" onclick="lockEntry('igr', ${item.id})" style="padding:3px 8px; font-size:0.75rem; white-space:nowrap; cursor:pointer;">Lock</button>
        </div>
      `;
    }
    return `
      <div style="display:flex; align-items:center; justify-content:flex-start;">
        <span style="display:inline-block; padding:4px 10px; border-radius:12px; background:${isWithin48h ? '#e0e7ff' : '#f3f4f6'}; color:${isWithin48h ? '#3730a3' : '#4b5563'}; font-size:0.75rem; font-weight:600; white-space:nowrap;">${isWithin48h ? `⏱️ ${hoursLeft}h left` : '🔒 Locked'}</span>
      </div>
    `;
  }

  // Purchase Department user: Neat inline layout with Edit/Delete options when within 48h or unlocked
  if (item.is_unlocked) {
    return `
      <div style="display:flex; align-items:center; gap:6px; flex-wrap:nowrap;">
        <span style="display:inline-block; padding:4px 8px; border-radius:12px; background:#dcfce7; color:#15803d; font-size:0.75rem; font-weight:600; white-space:nowrap;">🔓 Unlocked</span>
        <button class="btn btn-primary btn-sm" onclick="openEditIGRModal(${item.id})" style="padding:3px 8px; font-size:0.75rem; white-space:nowrap;">Edit</button>
        <button class="btn btn-danger btn-sm" onclick="deleteIGREntry(${item.id})" style="padding:3px 8px; font-size:0.75rem; white-space:nowrap;">Delete</button>
      </div>
    `;
  }

  if (isWithin48h) {
    return `
      <div style="display:flex; align-items:center; gap:6px; flex-wrap:nowrap;">
        <span style="display:inline-block; padding:4px 8px; border-radius:12px; background:#e0e7ff; color:#3730a3; font-size:0.75rem; font-weight:600; white-space:nowrap;" title="Editable within 48h of creation">⏱️ ${hoursLeft}h left</span>
        <button class="btn btn-primary btn-sm" onclick="openEditIGRModal(${item.id})" style="padding:3px 8px; font-size:0.75rem; white-space:nowrap;">Edit</button>
        <button class="btn btn-danger btn-sm" onclick="deleteIGREntry(${item.id})" style="padding:3px 8px; font-size:0.75rem; white-space:nowrap;">Delete</button>
      </div>
    `;
  }

  if (item.edit_requested) {
    return `
      <div style="display:flex; align-items:center; gap:6px; flex-wrap:nowrap;">
        <span style="display:inline-block; padding:4px 10px; border-radius:12px; background:#fef3c7; color:#b45309; font-size:0.75rem; font-weight:600; white-space:nowrap;">⏳ Requested (Pending Admin)</span>
      </div>
    `;
  }

  return `
    <div style="display:flex; align-items:center; gap:6px; flex-wrap:nowrap;">
      <span style="display:inline-block; padding:4px 8px; border-radius:12px; background:#fee2e2; color:#991b1b; font-size:0.75rem; font-weight:600; white-space:nowrap;">🔒 Locked</span>
      <button class="btn btn-warning btn-sm" onclick="requestEditAccess('igr', ${item.id})" style="padding:3px 10px; font-size:0.75rem; background:#f59e0b; color:#fff; border:none; border-radius:6px; white-space:nowrap; cursor:pointer;">Request Edit</button>
    </div>
  `;
}

function renderBPRActionsHtml(item) {
  const isPurchaseUser = currentUser && currentUser.role === 'purchase';
  const isAdminUser = currentUser && (currentUser.role === 'admin' || currentUser.hasAdminPower);
  const isManagerUser = currentUser && currentUser.role === 'manager';

  if (!isPurchaseUser && !isAdminUser && !isManagerUser) return '';

  const createdTime = new Date(item.created_at || item.date).getTime();
  const now = Date.now();
  const ageMs = now - createdTime;
  const isWithin48h = !isNaN(createdTime) && ageMs <= EDIT_WINDOW_MS;
  const hoursLeft = isWithin48h ? Math.ceil((EDIT_WINDOW_MS - ageMs) / (1000 * 60 * 60)) : 0;

  // Manager View: Action column shows ONLY the real-time status/time badge (nothing else)
  if (isManagerUser) {
    if (item.is_unlocked) {
      return `
        <div style="display:flex; align-items:center; justify-content:flex-start;">
          <span style="display:inline-block; padding:4px 10px; border-radius:12px; background:#dcfce7; color:#15803d; font-size:0.75rem; font-weight:600; white-space:nowrap;">🔓 Unlocked</span>
        </div>
      `;
    }
    if (item.edit_requested) {
      return `
        <div style="display:flex; align-items:center; justify-content:flex-start;">
          <span style="display:inline-block; padding:4px 10px; border-radius:12px; background:#fef3c7; color:#b45309; font-size:0.75rem; font-weight:600; white-space:nowrap;">⏳ Requested</span>
        </div>
      `;
    }
    if (isWithin48h) {
      return `
        <div style="display:flex; align-items:center; justify-content:flex-start;">
          <span style="display:inline-block; padding:4px 10px; border-radius:12px; background:#e0e7ff; color:#3730a3; font-size:0.75rem; font-weight:600; white-space:nowrap;">⏱️ ${hoursLeft}h left</span>
        </div>
      `;
    }
    return `
      <div style="display:flex; align-items:center; justify-content:flex-start;">
        <span style="display:inline-block; padding:4px 10px; border-radius:12px; background:#f3f4f6; color:#4b5563; font-size:0.75rem; font-weight:600; white-space:nowrap;">🔒 Locked</span>
      </div>
    `;
  }

  // Admin View: NO Edit or Delete options. Admin ONLY sees status/time badge (e.g. 31h left), or Approve Edit button if edit is requested by Purchase.
  if (isAdminUser) {
    if (item.edit_requested) {
      return `
        <div style="display:flex; align-items:center; gap:6px; flex-wrap:nowrap;">
          <span style="display:inline-block; padding:4px 10px; border-radius:12px; background:#fef3c7; color:#b45309; font-size:0.75rem; font-weight:600; white-space:nowrap;">⏳ Edit Requested</span>
          <button class="btn btn-warning btn-sm" onclick="approveUnlockEntry('bpr', ${item.id})" style="padding:3px 10px; font-size:0.75rem; background:#f59e0b; color:#fff; border:none; border-radius:6px; white-space:nowrap; cursor:pointer;">Approve Edit</button>
        </div>
      `;
    }
    if (item.is_unlocked) {
      return `
        <div style="display:flex; align-items:center; gap:6px; flex-wrap:nowrap;">
          <span style="display:inline-block; padding:4px 10px; border-radius:12px; background:#dcfce7; color:#15803d; font-size:0.75rem; font-weight:600; white-space:nowrap;">🔓 Unlocked</span>
          <button class="btn btn-outline btn-sm" onclick="lockEntry('bpr', ${item.id})" style="padding:3px 8px; font-size:0.75rem; white-space:nowrap; cursor:pointer;">Lock</button>
        </div>
      `;
    }
    return `
      <div style="display:flex; align-items:center; justify-content:flex-start;">
        <span style="display:inline-block; padding:4px 10px; border-radius:12px; background:${isWithin48h ? '#e0e7ff' : '#f3f4f6'}; color:${isWithin48h ? '#3730a3' : '#4b5563'}; font-size:0.75rem; font-weight:600; white-space:nowrap;">${isWithin48h ? `⏱️ ${hoursLeft}h left` : '🔒 Locked'}</span>
      </div>
    `;
  }

  // Purchase Department user: Neat inline layout with Edit/Delete options when within 48h or unlocked
  if (item.is_unlocked) {
    return `
      <div style="display:flex; align-items:center; gap:6px; flex-wrap:nowrap;">
        <span style="display:inline-block; padding:4px 8px; border-radius:12px; background:#dcfce7; color:#15803d; font-size:0.75rem; font-weight:600; white-space:nowrap;">🔓 Unlocked</span>
        <button class="btn btn-primary btn-sm" onclick="openEditBPRModal(${item.id})" style="padding:3px 8px; font-size:0.75rem; white-space:nowrap;">Edit</button>
        <button class="btn btn-danger btn-sm" onclick="deleteBPREntry(${item.id})" style="padding:3px 8px; font-size:0.75rem; white-space:nowrap;">Delete</button>
      </div>
    `;
  }

  if (isWithin48h) {
    return `
      <div style="display:flex; align-items:center; gap:6px; flex-wrap:nowrap;">
        <span style="display:inline-block; padding:4px 8px; border-radius:12px; background:#e0e7ff; color:#3730a3; font-size:0.75rem; font-weight:600; white-space:nowrap;" title="Editable within 48h of creation">⏱️ ${hoursLeft}h left</span>
        <button class="btn btn-primary btn-sm" onclick="openEditBPRModal(${item.id})" style="padding:3px 8px; font-size:0.75rem; white-space:nowrap;">Edit</button>
        <button class="btn btn-danger btn-sm" onclick="deleteBPREntry(${item.id})" style="padding:3px 8px; font-size:0.75rem; white-space:nowrap;">Delete</button>
      </div>
    `;
  }

  if (item.edit_requested) {
    return `
      <div style="display:flex; align-items:center; gap:6px; flex-wrap:nowrap;">
        <span style="display:inline-block; padding:4px 10px; border-radius:12px; background:#fef3c7; color:#b45309; font-size:0.75rem; font-weight:600; white-space:nowrap;">⏳ Requested (Pending Admin)</span>
      </div>
    `;
  }

  return `
    <div style="display:flex; align-items:center; gap:6px; flex-wrap:nowrap;">
      <span style="display:inline-block; padding:4px 8px; border-radius:12px; background:#fee2e2; color:#991b1b; font-size:0.75rem; font-weight:600; white-space:nowrap;">🔒 Locked</span>
      <button class="btn btn-warning btn-sm" onclick="requestEditAccess('bpr', ${item.id})" style="padding:3px 10px; font-size:0.75rem; background:#f59e0b; color:#fff; border:none; border-radius:6px; white-space:nowrap; cursor:pointer;">Request Edit</button>
    </div>
  `;
}

// ─── IGR CRUD ─────────────────────────────────────────────────────────────
function renderIGRDescriptionsHtml(item) {
  if (Array.isArray(item.items) && item.items.length > 0) {
    if (item.items.length === 1) {
      const it = item.items[0];
      const qtyStr = (it.qty !== undefined && it.qty !== null && it.qty !== '') ? ` [Qty: ${it.qty}]` : '';
      return escapeHtml((it.description || item.description || '—') + qtyStr);
    }
    return item.items.map((it, i) => `
      <div style="font-size:0.83rem; margin-bottom:3px; line-height:1.35;">
        <span style="color:#64748b; font-weight:700;">${i + 1}.</span> ${escapeHtml(it.description || '—')} 
        ${(it.qty !== undefined && it.qty !== null && it.qty !== '') ? `<span style="color:#0284c7; font-weight:600; font-size:0.75rem;">(Qty: ${it.qty})</span>` : ''}
        ${it.material_value ? `<span style="color:var(--accent); font-weight:600; font-size:0.75rem;">(₹${Number(it.material_value).toLocaleString('en-IN', { minimumFractionDigits: 2 })})</span>` : ''}
      </div>
    `).join('');
  }
  return escapeHtml(item.description || '—');
}

async function loadIGREntries(silent = false) {
  const tbody = document.getElementById('igr-table-body');
  if (!tbody) return;

  const isPurchaseUser = currentUser && currentUser.role === 'purchase';
  const isAdminUser = currentUser && (currentUser.role === 'admin' || currentUser.hasAdminPower);
  const isManagerUser = currentUser && currentUser.role === 'manager';
  const showActions = isPurchaseUser || isAdminUser || isManagerUser;

  const thAction = document.getElementById('th-igr-actions');
  if (thAction) {
    if (showActions) thAction.classList.remove('hidden');
    else thAction.classList.add('hidden');
  }

  const selectedMonth = tabMonthFilters['igr'] || 'all';
  const selectedYear = tabYearFilters['igr'] || 'all';

  try {
    const res = await apiFetch(`/purchase/igr?branch=${currentBranch}&month=${selectedMonth}&year=${selectedYear}`);
    if (!res || !res.ok) throw new Error('Failed to load IGR entries');
    const data = await res.json();

    const filteredData = filterEntriesBySelectedMonthAndYear(data || [], selectedMonth, selectedYear);
    currentIGREntries = filteredData;
    populateSupplierDropdowns();

    const supplierSelect = document.getElementById('export-supplier-select');
    const selectedSupplier = supplierSelect ? supplierSelect.value : 'all';

    let displayData = filteredData;
    if (selectedSupplier !== 'all') {
      const sLower = selectedSupplier.toLowerCase();
      displayData = filteredData.filter(item => item.supplier_name && item.supplier_name.toLowerCase().includes(sLower));
    }

    igrCurrentPage = renderGenericPagination({
      containerIds: ['igr-pagination-top', 'igr-pagination-bottom'],
      currentPage: igrCurrentPage,
      totalItems: displayData.length,
      pageSize: PURCHASE_PAGE_SIZE,
      onPageChange: (newPage) => {
        igrCurrentPage = newPage;
        loadIGREntries(true);
      }
    });

    if (!displayData || displayData.length === 0) {
      const colSpan = showActions ? 17 : 16;
      const monthText = selectedMonth === 'all' ? '' : ` for <strong>${escapeHtml(selectedMonth)}</strong>`;
      const suppText = selectedSupplier === 'all' ? '' : ` for supplier <strong>"${escapeHtml(selectedSupplier)}"</strong>`;
      const msg = isPurchaseUser
        ? `No IGR entries recorded yet${monthText}${suppText}. Click <strong>"New IGR Entry"</strong> to add an entry.`
        : `No IGR entries recorded yet${monthText}${suppText} by the Purchase Department.`;
      tbody.innerHTML = `
        <tr>
          <td colspan="${colSpan}" style="text-align:center; padding:36px 12px; color:var(--text-muted);">
            <div style="font-size:1.8rem; margin-bottom:6px;">📦</div>
            ${msg}
          </td>
        </tr>
      `;
      return;
    }

    const startIdx = (igrCurrentPage - 1) * PURCHASE_PAGE_SIZE;
    const pagedEntries = displayData.slice(startIdx, startIdx + PURCHASE_PAGE_SIZE);

    tbody.innerHTML = pagedEntries.map((item, idx) => `
      <tr>
        <td style="font-weight:700; color:#991b1b; text-align:center;">${startIdx + idx + 1}</td>
        <td style="font-weight:600; color:#991b1b;">${escapeHtml(item.month || getRealTimeMonth(item.date))}</td>
        <td>${formatDate(item.date)}</td>
        <td style="font-weight:600; color:var(--accent);">${escapeHtml(item.igr_no || '—')}</td>
        <td>${escapeHtml(item.invoice_no_date || '—')}</td>
        <td><strong>${escapeHtml(item.supplier_name || '—')}</strong></td>
        <td style="font-weight:600; color:#475569;">${escapeHtml(item.payment_terms || '—')}</td>
        <td>${renderIGRDescriptionsHtml(item)}</td>
        <td style="white-space:nowrap; text-align:right;">₹${item.material_value.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
        <td style="white-space:nowrap; text-align:right;">₹${item.transport.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
        <td style="white-space:nowrap; text-align:right;">₹${item.labour_charges.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
        <td style="font-weight:600; white-space:nowrap; text-align:right;">₹${item.taxable_value.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
        <td style="text-align:center;">${(item.taxable_rate * 100).toFixed(0)}%</td>
        <td style="white-space:nowrap; text-align:right;">₹${item.igst.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
        <td style="white-space:nowrap; text-align:right;">₹${item.cgst.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
        <td style="white-space:nowrap; text-align:right;">₹${item.sgst.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
        <td style="font-weight:700; color:var(--success); white-space:nowrap; text-align:right;">₹${item.invoice_value.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
        ${showActions ? `<td>${renderIGRActionsHtml(item)}</td>` : ''}
      </tr>
    `).join('');
    if (typeof window.initAllTopScrollbars === "function") window.initAllTopScrollbars(); /* igr top scrollbar */
  } catch (err) {
    if (!silent) showToast(`Error loading IGR: ${err.message}`, 'error');
  }
}

function openEditIGRModal(id) {
  const item = currentIGREntries.find(x => String(x.id) === String(id));
  if (!item) return;

  editingIGRId = id;
  const modal = document.getElementById('modal-add-igr');
  const title = document.getElementById('igr-modal-title');
  const saveBtn = document.getElementById('save-igr-btn');
  if (title) title.textContent = 'Edit IGR Entry (Inward Goods Receipt)';
  if (saveBtn) saveBtn.textContent = 'Update IGR Entry';

  const entryDate = item.date ? item.date.split('T')[0] : '';
  const dateEl = document.getElementById('igr-date');
  if (dateEl) dateEl.value = entryDate;
  const monthEl = document.getElementById('igr-month-preview');
  if (monthEl) monthEl.value = item.month || getRealTimeMonth(entryDate);
  const igrNoEl = document.getElementById('igr-no');
  if (igrNoEl) igrNoEl.value = item.igr_no || '';
  const invEl = document.getElementById('igr-invoice-no-date');
  if (invEl) invEl.value = item.invoice_no_date || '';
  const supEl = document.getElementById('igr-supplier-name');
  if (supEl) supEl.value = item.supplier_name || '';

  const terms = item.payment_terms || '';
  const termsSelect = document.getElementById('igr-payment-terms');
  if (termsSelect) {
    if (/^advanced/i.test(terms.trim()) || /advance/i.test(terms.trim())) {
      termsSelect.value = 'Advanced';
      let advAmt = item.advance_amount || '';
      if (!advAmt) {
        const m = terms.match(/Paid:\s*([^)]+)/i) || terms.match(/Advanced\s*[:\-\(]?\s*(?:Paid:\s*)?([0-9.,]+)/i);
        if (m && m[1]) advAmt = m[1].trim();
      }
      const advInput = document.getElementById('igr-advance-amount');
      if (advInput) advInput.value = advAmt;
    } else {
      termsSelect.value = terms;
      const advInput = document.getElementById('igr-advance-amount');
      if (advInput) advInput.value = '';
    }
    if (typeof handleIGRPaymentTermsChange === 'function') handleIGRPaymentTermsChange();
  }

  // Populate dynamic items
  const container = document.getElementById('igr-descriptions-container');
  if (container) {
    container.innerHTML = '';
    if (Array.isArray(item.items) && item.items.length > 0) {
      item.items.forEach(it => {
        addIGRItemRow({
          description: it.description || '',
          qty: it.qty !== undefined && it.qty !== null ? it.qty : '',
          unit: it.unit || 'NOS',
          rate: it.rate !== undefined && it.rate !== null ? it.rate : '',
          material_value: it.material_value !== undefined ? it.material_value : '',
          taxable_value: it.taxable_value !== undefined ? it.taxable_value : it.material_value,
          tax_mode: it.tax_mode || item.tax_mode || '18_intra',
          igst: it.igst,
          cgst: it.cgst,
          sgst: it.sgst
        });
      });
    } else {
      addIGRItemRow({
        description: item.description || '',
        qty: item.qty !== undefined && item.qty !== null ? item.qty : '',
        unit: item.unit || 'NOS',
        rate: item.rate !== undefined && item.rate !== null ? item.rate : '',
        material_value: item.material_value !== undefined ? item.material_value : '',
        taxable_value: item.taxable_value !== undefined ? item.taxable_value : item.material_value,
        tax_mode: item.tax_mode || '18_intra',
        igst: item.igst,
        cgst: item.cgst,
        sgst: item.sgst
      });
    }
  }

  const igrPoSelect = document.getElementById('igr-po-select');
  if (igrPoSelect) igrPoSelect.value = item.po_no || '';

  document.getElementById('igr-material-value').value = item.material_value || '';
  document.getElementById('igr-transport').value = item.transport || '';
  document.getElementById('igr-round-off').value = (item.round_off && Number(item.round_off) !== 0) ? item.round_off : '';
  document.getElementById('igr-labour-charges').value = item.labour_charges || '';
  document.getElementById('igr-taxable-value').value = item.taxable_value || '';
  document.getElementById('igr-igst').value = item.igst || '';
  document.getElementById('igr-cgst').value = item.cgst || '';
  document.getElementById('igr-sgst').value = item.sgst || '';
  document.getElementById('igr-invoice-value').value = item.invoice_value || '';
  updateSearchInputIcons();
  modal && modal.classList.remove('hidden');
}

async function submitIGREntry() {
  const isPurchaseUser = currentUser && currentUser.role === 'purchase';
  const isAdminUser = currentUser && (currentUser.role === 'admin' || currentUser.hasAdminPower);

  if (!isPurchaseUser && !isAdminUser) {
    showToast('Only Purchase Department users or Admin can save IGR entries', 'error');
    return;
  }

  const saveBtn = document.getElementById('save-igr-btn');
  const date = document.getElementById('igr-date').value;
  const igr_no = document.getElementById('igr-no').value.trim();
  const po_no = document.getElementById('igr-po-select')?.value.trim() || '';
  const supplier_name = document.getElementById('igr-supplier-name').value.trim();
  const paymentTermsDays = document.getElementById('igr-payment-terms')?.value.trim() || '';
  const advanceAmountInput = document.getElementById('igr-advance-amount');
  const advanceAmount = advanceAmountInput ? advanceAmountInput.value.trim() : '';

  if (!date) {
    showToast('Please select a Date', 'error');
    return;
  }

  if (!paymentTermsDays) {
    showToast('Please select Payment Terms', 'error');
    return;
  }

  let payment_terms = '';
  if (paymentTermsDays === 'Advanced') {
    if (!advanceAmount) {
      showToast('Please enter the amount paid', 'error');
      advanceAmountInput && advanceAmountInput.focus();
      return;
    }
    const cleanAmt = advanceAmount.replace(/^₹\s*/, '').trim();
    const formattedAmt = /^Rs\.?|^INR|^₹/i.test(cleanAmt) ? cleanAmt : (/^\d/.test(cleanAmt) ? `₹${cleanAmt}` : cleanAmt);
    payment_terms = `Advanced (Paid: ${formattedAmt})`;
  } else {
    payment_terms = paymentTermsDays;
  }

  const items = getIGRItemsData();
  const combinedDesc = items.map(x => x.description).filter(Boolean).join(', ') || document.querySelector('.igr-item-desc')?.value.trim() || '';
  const totalMat = items.reduce((sum, x) => sum + (parseFloat(x.material_value) || 0), 0);

  const dominantTaxMode = items[0]?.tax_mode || '18_intra';
  let taxRateVal = 0.18;
  if (dominantTaxMode.startsWith('18_') || dominantTaxMode === 'igst18') taxRateVal = 0.18;
  else if (dominantTaxMode.startsWith('9_')) taxRateVal = 0.09;
  else if (dominantTaxMode.startsWith('12_')) taxRateVal = 0.12;
  else if (dominantTaxMode.startsWith('5_')) taxRateVal = 0.05;
  else if (dominantTaxMode.startsWith('28_')) taxRateVal = 0.28;
  else if (dominantTaxMode === '0') taxRateVal = 0;
  else if (dominantTaxMode === 'custom') taxRateVal = 0;

  const payload = {
    date,
    igr_no: igr_no || '—',
    po_no,
    invoice_no_date: document.getElementById('igr-invoice-no-date').value.trim(),
    supplier_name: supplier_name || '—',
    payment_terms,
    advance_amount: paymentTermsDays === 'Advanced' ? advanceAmount : '',
    description: combinedDesc,
    items,
    tax_mode: dominantTaxMode,
    material_value: totalMat,
    transport: parseFloat(document.getElementById('igr-transport').value) || 0,
    round_off: parseFloat(document.getElementById('igr-round-off').value) || 0,
    labour_charges: parseFloat(document.getElementById('igr-labour-charges').value) || 0,
    taxable_value: parseFloat(document.getElementById('igr-taxable-value').value) || 0,
    taxable_rate: taxRateVal,
    igst: parseFloat(document.getElementById('igr-igst').value) || 0,
    cgst: parseFloat(document.getElementById('igr-cgst').value) || 0,
    sgst: parseFloat(document.getElementById('igr-sgst').value) || 0,
    invoice_value: parseFloat(document.getElementById('igr-invoice-value').value) || 0,
    branch: currentBranch
  };

  saveBtn.disabled = true;
  saveBtn.textContent = editingIGRId ? 'Updating...' : 'Saving...';

  try {
    const isEdit = editingIGRId !== null;
    const url = isEdit ? `/purchase/igr/${editingIGRId}` : '/purchase/igr';
    const method = isEdit ? 'PUT' : 'POST';

    const res = await apiFetch(url, {
      method,
      body: JSON.stringify(payload)
    });
    if (!res || !res.ok) {
      const err = res ? await res.json().catch(() => ({})) : {};
      throw new Error(err.error || `Server error (${res ? res.status : 'No response'})`);
    }

    if (supplier_name) saveCustomSupplier(supplier_name);
    showToast(isEdit ? 'IGR Entry updated successfully' : 'IGR Entry created successfully', 'success');
    document.getElementById('modal-add-igr').classList.add('hidden');
    resetIGRForm();
    await loadIGREntries();
    await loadAbstractSummary();
    if (typeof loadMaterialsData === 'function') await loadMaterialsData(true);
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    saveBtn.disabled = false;
    saveBtn.textContent = editingIGRId ? 'Update IGR Entry' : 'Save IGR Entry';
  }
}

async function deleteIGREntry(id) {
  const isPurchaseUser = currentUser && currentUser.role === 'purchase';
  const isAdminUser = currentUser && (currentUser.role === 'admin' || currentUser.hasAdminPower);

  if (!isPurchaseUser && !isAdminUser) {
    showToast('Only Purchase Department users or Admin can delete IGR entries', 'error');
    return;
  }

  if (!confirm('Are you sure you want to delete this IGR entry?')) return;
  try {
    const res = await apiFetch(`/purchase/igr/${id}`, { method: 'DELETE' });
    if (!res || !res.ok) throw new Error('Failed to delete IGR entry');
    showToast('IGR Entry deleted', 'info');
    await loadIGREntries();
    await loadAbstractSummary();
    if (typeof loadMaterialsData === 'function') await loadMaterialsData(true);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// ─── BPR CRUD ─────────────────────────────────────────────────────────────

async function loadBPREntries(silent = false) {
  const tbody = document.getElementById('bpr-table-body');
  if (!tbody) return;

  const isPurchaseUser = currentUser && currentUser.role === 'purchase';
  const isAdminUser = currentUser && (currentUser.role === 'admin' || currentUser.hasAdminPower);
  const isManagerUser = currentUser && currentUser.role === 'manager';
  const showActions = isPurchaseUser || isAdminUser || isManagerUser;

  const thAction = document.getElementById('th-bpr-actions');
  if (thAction) {
    if (showActions) thAction.classList.remove('hidden');
    else thAction.classList.add('hidden');
  }

  const selectedMonth = tabMonthFilters['bpr'] || 'all';
  const selectedYear = tabYearFilters['bpr'] || 'all';

  try {
    const res = await apiFetch(`/purchase/bpr?branch=${currentBranch}&month=${selectedMonth}&year=${selectedYear}`);
    if (!res || !res.ok) throw new Error('Failed to load BPR entries');
    const data = await res.json();

    const filteredData = filterEntriesBySelectedMonthAndYear(data || [], selectedMonth, selectedYear);
    currentBPREntries = filteredData;
    populateSupplierDropdowns();

    const supplierSelect = document.getElementById('export-supplier-select');
    const selectedSupplier = supplierSelect ? supplierSelect.value : 'all';

    let displayData = filteredData;
    if (selectedSupplier !== 'all') {
      const sLower = selectedSupplier.toLowerCase();
      displayData = filteredData.filter(item => item.supplier && item.supplier.toLowerCase().includes(sLower));
    }

    bprCurrentPage = renderGenericPagination({
      containerIds: ['bpr-pagination-top', 'bpr-pagination-bottom'],
      currentPage: bprCurrentPage,
      totalItems: displayData.length,
      pageSize: PURCHASE_PAGE_SIZE,
      onPageChange: (newPage) => {
        bprCurrentPage = newPage;
        loadBPREntries(true);
      }
    });

    if (!displayData || displayData.length === 0) {
      const colSpan = showActions ? 17 : 16;
      const monthText = selectedMonth === 'all' ? '' : ` for <strong>${escapeHtml(selectedMonth)}</strong>`;
      const suppText = selectedSupplier === 'all' ? '' : ` for supplier <strong>"${escapeHtml(selectedSupplier)}"</strong>`;
      const msg = isPurchaseUser
        ? `No BPR entries recorded yet${monthText}${suppText}. Click <strong>"New BPR Entry"</strong> to add an entry.`
        : `No BPR entries recorded yet${monthText}${suppText} by the Purchase Department.`;
      tbody.innerHTML = `
        <tr>
          <td colspan="${colSpan}" style="text-align:center; padding:36px 12px; color:var(--text-muted);">
            <div style="font-size:1.8rem; margin-bottom:6px;">📑</div>
            ${msg}
          </td>
        </tr>
      `;
      return;
    }

    const startIdx = (bprCurrentPage - 1) * PURCHASE_PAGE_SIZE;
    const pagedEntries = displayData.slice(startIdx, startIdx + PURCHASE_PAGE_SIZE);

    tbody.innerHTML = pagedEntries.map((item, idx) => `
      <tr>
        <td style="font-weight:700; color:#991b1b; text-align:center;">${startIdx + idx + 1}</td>
        <td style="font-weight:600; color:#991b1b;">${escapeHtml(item.month || getRealTimeMonth(item.date))}</td>
        <td>${formatDate(item.date)}</td>
        <td style="font-weight:600; color:var(--accent);">${escapeHtml(item.bpr_no || '—')}</td>
        <td><strong>${escapeHtml(item.contractor_name || '—')}</strong></td>
        <td>${escapeHtml(item.job_work || '—')}</td>
        <td>${escapeHtml(item.invoice_no_date || '—')}</td>
        <td>${escapeHtml(item.particulars || '—')}</td>
        <td>${escapeHtml(item.description || '—')}</td>
        <td style="font-weight:600; white-space:nowrap; text-align:right;">₹${item.taxable_value.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
        <td style="text-align:center;">${(item.taxable_rate * 100).toFixed(0)}%</td>
        <td style="white-space:nowrap; text-align:right;">₹${item.igst.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
        <td style="white-space:nowrap; text-align:right;">₹${item.cgst.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
        <td style="white-space:nowrap; text-align:right;">₹${item.sgst.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
        <td style="font-weight:700; color:var(--success); white-space:nowrap; text-align:right;">₹${item.invoice_value.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
        <td style="color:var(--text-muted); font-size:0.78rem;">${escapeHtml(item.remarks || '—')}</td>
        ${showActions ? `<td>${renderBPRActionsHtml(item)}</td>` : ''}
      </tr>
    `).join('');
    if (typeof window.initAllTopScrollbars === "function") window.initAllTopScrollbars(); /* bpr top scrollbar */
  } catch (err) {
    if (!silent) showToast(`Error loading BPR: ${err.message}`, 'error');
  }
}

function openEditBPRModal(id) {
  const item = currentBPREntries.find(x => String(x.id) === String(id));
  if (!item) return;

  editingBPRId = id;
  const modal = document.getElementById('modal-add-bpr');
  const title = document.getElementById('bpr-modal-title');
  const saveBtn = document.getElementById('save-bpr-btn');

  if (title) title.textContent = `Edit BPR Entry (#${item.sl_no})`;
  if (saveBtn) saveBtn.textContent = 'Update BPR Entry';

  const slPreview = document.getElementById('bpr-sl-no-preview');
  if (slPreview) slPreview.value = `#${item.sl_no}`;

  document.getElementById('bpr-date').value = item.date ? item.date.split('T')[0] : '';
  document.getElementById('bpr-month-preview').value = item.month || getRealTimeMonth(item.date);
  document.getElementById('bpr-no').value = item.bpr_no || '';
  document.getElementById('bpr-contractor-name').value = item.contractor_name || '';
  const bprAddrEl = document.getElementById('bpr-contractor-address');
  if (bprAddrEl) bprAddrEl.value = item.contractor_address || '';
  document.getElementById('bpr-job-work').value = item.job_work || '';
  const bprSupEl = document.getElementById('bpr-supplier');
  if (bprSupEl) bprSupEl.value = item.supplier || '';
  const bprInvNoEl = document.getElementById('bpr-invoice-no');
  if (bprInvNoEl) bprInvNoEl.value = item.invoice_no || item.invoice_no_date || '';
  const bprInvDateEl = document.getElementById('bpr-invoice-date');
  if (bprInvDateEl) bprInvDateEl.value = item.invoice_date ? item.invoice_date.split('T')[0] : '';

  const bprItemsContainer = document.getElementById('bpr-items-container');
  if (bprItemsContainer) {
    bprItemsContainer.innerHTML = '';
    if (Array.isArray(item.items) && item.items.length > 0) {
      item.items.forEach(it => addBPRItemRow(it));
    } else {
      addBPRItemRow({
        particulars: item.particulars || '',
        description: item.description || '',
        taxable_value: item.taxable_value || '',
        igst: item.igst || '',
        cgst: item.cgst || '',
        sgst: item.sgst || ''
      });
    }
  }

  const bprRoundOffEl = document.getElementById('bpr-round-off');
  if (bprRoundOffEl) bprRoundOffEl.value = (item.round_off && Number(item.round_off) !== 0) ? item.round_off : '';
  document.getElementById('bpr-invoice-value').value = item.invoice_value || '';
  document.getElementById('bpr-remarks').value = item.remarks || '';

  modal && modal.classList.remove('hidden');
}

async function submitBPREntry() {
  const isPurchaseUser = currentUser && currentUser.role === 'purchase';
  const isAdminUser = currentUser && (currentUser.role === 'admin' || currentUser.hasAdminPower);

  if (!isPurchaseUser && !isAdminUser) {
    showToast('Only Purchase Department users or Admin can save BPR entries', 'error');
    return;
  }

  const saveBtn = document.getElementById('save-bpr-btn');
  const date = document.getElementById('bpr-date').value;
  const bpr_no = document.getElementById('bpr-no').value.trim();

  if (!date) {
    showToast('Please select a Date', 'error');
    return;
  }

  const itemCards = document.querySelectorAll('#bpr-items-container .bpr-item-card');
  const items = [];
  let sumTaxable = 0, sumIgst = 0, sumCgst = 0, sumSgst = 0;

  itemCards.forEach(card => {
    const particulars = card.querySelector('.bpr-item-particulars')?.value.trim() || '';
    const description = card.querySelector('.bpr-item-description')?.value.trim() || '';
    const taxable_value = parseFloat(card.querySelector('.bpr-item-taxable')?.value) || 0;
    const tax_mode = card.querySelector('.bpr-item-tax-mode')?.value || 'igst18';
    const igst = parseFloat(card.querySelector('.bpr-item-igst')?.value) || 0;
    const cgst = parseFloat(card.querySelector('.bpr-item-cgst')?.value) || 0;
    const sgst = parseFloat(card.querySelector('.bpr-item-sgst')?.value) || 0;

    sumTaxable += taxable_value;
    sumIgst += igst;
    sumCgst += cgst;
    sumSgst += sgst;

    if (particulars || description || taxable_value > 0 || igst > 0 || cgst > 0 || sgst > 0) {
      items.push({ particulars, description, taxable_value, tax_mode, igst, cgst, sgst });
    }
  });

  const invoiceNo = document.getElementById('bpr-invoice-no')?.value.trim() || '';
  const invoiceDate = document.getElementById('bpr-invoice-date')?.value || '';
  const invoiceNoDateCombined = invoiceDate
    ? (invoiceNo ? `${invoiceNo} (${invoiceDate})` : invoiceDate)
    : invoiceNo;

  const roundOffVal = parseFloat(document.getElementById('bpr-round-off')?.value) || 0;
  const computedInvoiceVal = parseFloat(document.getElementById('bpr-invoice-value').value) || (sumTaxable + sumIgst + sumCgst + sumSgst + roundOffVal);

  const payload = {
    date,
    bpr_no: bpr_no || '—',
    contractor_name: document.getElementById('bpr-contractor-name').value.trim(),
    contractor_address: document.getElementById('bpr-contractor-address')?.value.trim() || '',
    job_work: document.getElementById('bpr-job-work').value.trim(),
    supplier: document.getElementById('bpr-supplier')?.value.trim() || '',
    invoice_no: invoiceNo,
    invoice_date: invoiceDate,
    invoice_no_date: invoiceNoDateCombined,
    items,
    particulars: items.map(x => x.particulars).filter(Boolean).join(', '),
    description: items.map(x => x.description).filter(Boolean).join(', '),
    taxable_value: parseFloat(sumTaxable.toFixed(2)),
    taxable_rate: items.some(x => x.tax_mode !== 'custom') ? 0.18 : 0,
    igst: parseFloat(sumIgst.toFixed(2)),
    cgst: parseFloat(sumCgst.toFixed(2)),
    sgst: parseFloat(sumSgst.toFixed(2)),
    round_off: roundOffVal,
    invoice_value: parseFloat(computedInvoiceVal.toFixed(2)),
    remarks: document.getElementById('bpr-remarks').value.trim(),
    branch: currentBranch
  };

  saveBtn.disabled = true;
  saveBtn.textContent = editingBPRId ? 'Updating...' : 'Saving...';

  try {
    const isEdit = editingBPRId !== null;
    const url = isEdit ? `/purchase/bpr/${editingBPRId}` : '/purchase/bpr';
    const method = isEdit ? 'PUT' : 'POST';

    const res = await apiFetch(url, {
      method,
      body: JSON.stringify(payload)
    });
    if (!res || !res.ok) {
      const err = res ? await res.json().catch(() => ({})) : {};
      throw new Error(err.error || `Server error (${res ? res.status : 'No response'})`);
    }

    if (payload.supplier) saveCustomSupplier(payload.supplier);
    showToast(isEdit ? 'BPR Entry updated successfully' : 'BPR Entry created successfully', 'success');
    document.getElementById('modal-add-bpr').classList.add('hidden');
    resetBPRForm();
    await loadBPREntries();
    await loadAbstractSummary();
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    saveBtn.disabled = false;
    saveBtn.textContent = editingBPRId ? 'Update BPR Entry' : 'Save BPR Entry';
  }
}

async function deleteBPREntry(id) {
  const isPurchaseUser = currentUser && currentUser.role === 'purchase';
  const isAdminUser = currentUser && (currentUser.role === 'admin' || currentUser.hasAdminPower);

  if (!isPurchaseUser && !isAdminUser) {
    showToast('Only Purchase Department users or Admin can delete BPR entries', 'error');
    return;
  }

  if (!confirm('Are you sure you want to delete this BPR entry?')) return;
  try {
    const res = await apiFetch(`/purchase/bpr/${id}`, { method: 'DELETE' });
    if (!res || !res.ok) throw new Error('Failed to delete BPR entry');
    showToast('BPR Entry deleted', 'info');
    await loadBPREntries();
    await loadAbstractSummary();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// ─── REQUEST & UNLOCK HANDLERS ──────────────────────────────────────────────

async function requestEditAccess(type, id) {
  if (currentUser && currentUser.role !== 'purchase') {
    showToast('Only Purchase Department users can request edit access', 'error');
    return;
  }
  try {
    const res = await apiFetch(`/purchase/${type}/${id}/request-edit`, { method: 'POST' });
    if (!res || !res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to request edit access');
    }
    showToast('Edit access request sent to Admin in real time', 'success');
    if (type === 'igr') await loadIGREntries();
    else await loadBPREntries();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function approveUnlockEntry(type, id) {
  const isAdminUser = currentUser && (currentUser.role === 'admin' || currentUser.hasAdminPower);
  if (!isAdminUser) {
    showToast('Only Admin users can grant edit access', 'error');
    return;
  }
  try {
    const res = await apiFetch(`/purchase/${type}/${id}/unlock-edit`, { method: 'POST' });
    if (!res || !res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to unlock entry');
    }
    showToast('Edit access granted to Purchase Department', 'success');
    if (type === 'igr') await loadIGREntries();
    else await loadBPREntries();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function lockEntry(type, id) {
  const isAdminUser = currentUser && (currentUser.role === 'admin' || currentUser.hasAdminPower);
  if (!isAdminUser) {
    showToast('Only Admin users can lock entries', 'error');
    return;
  }
  try {
    const res = await apiFetch(`/purchase/${type}/${id}/lock-edit`, { method: 'POST' });
    if (!res || !res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to lock entry');
    }
    showToast('Entry edit access locked', 'info');
    if (type === 'igr') await loadIGREntries();
    else await loadBPREntries();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// Bind handlers to global window object for inline table button onclick events
window.openEditIGRModal = openEditIGRModal;
window.openEditBPRModal = openEditBPRModal;
window.deleteIGREntry = deleteIGREntry;
window.deleteBPREntry = deleteBPREntry;
window.requestEditAccess = requestEditAccess;
window.approveUnlockEntry = approveUnlockEntry;
window.lockEntry = lockEntry;

function updateTabMonthNotices() {
  const currentKey = getActiveTabKey();
  const selectedMonth = tabMonthFilters[currentKey] || 'all';
  const monthText = selectedMonth === 'all' ? 'All Months' : selectedMonth;
  document.querySelectorAll('.purchase-placeholder-box').forEach(box => {
    let notice = box.querySelector('.month-filter-notice');
    if (!notice) {
      notice = document.createElement('div');
      notice.className = 'month-filter-notice';
      notice.style.marginTop = '12px';
      notice.style.fontSize = '0.82rem';
      notice.style.fontWeight = '600';
      notice.style.color = '#4338ca';
      notice.style.background = '#e0e7ff';
      notice.style.padding = '4px 12px';
      notice.style.borderRadius = '12px';
      notice.style.display = 'inline-block';
      box.appendChild(notice);
    }
    notice.textContent = `📅 Month Filter: ${monthText}`;
  });
}

// ─── ABSTRACT SUMMARY MODULE ────────────────────────────────────────────────

let currentAbstractYear = 2026;

function populateAbstractYearDropdown() {
  const select = document.getElementById('abstract-year-select');
  if (!select) return;
  if (select.children.length === 0) {
    const fragment = document.createDocumentFragment();
    for (let y = 2024; y <= 2075; y++) {
      const opt = document.createElement('option');
      opt.value = y;
      opt.textContent = y;
      fragment.appendChild(opt);
    }
    select.appendChild(fragment);

    select.addEventListener('change', () => {
      currentAbstractYear = parseInt(select.value, 10);
      loadAbstractSummary();
      showToast(`Abstract summary updated for year ${currentAbstractYear}`, 'info');
    });
  }

  select.value = currentAbstractYear;
}

async function loadAbstractSummary() {
  populateAbstractYearDropdown();
  const igrBody = document.getElementById('abstract-igr-tbody');
  const bprBody = document.getElementById('abstract-bpr-tbody');

  if (!igrBody || !bprBody) return;

  igrBody.innerHTML = `<tr><td colspan="2" style="text-align:center; padding:16px; color:var(--text-muted);"><span class="spinner"></span> Loading ${currentAbstractYear} abstract...</td></tr>`;
  bprBody.innerHTML = `<tr><td colspan="2" style="text-align:center; padding:16px; color:var(--text-muted);"><span class="spinner"></span> Loading ${currentAbstractYear} abstract...</td></tr>`;

  try {
    const res = await apiFetch(`/purchase/abstract?branch=${currentBranch}&year=${currentAbstractYear}&_t=${Date.now()}`);
    if (!res || !res.ok) throw new Error('Failed to load Abstract summary');
    const data = await res.json();

    const { igr_summary, igr_grand_total, bpr_summary, bpr_grand_total } = data;

    // Render IGR Abstract
    igrBody.innerHTML = (igr_summary || []).map(row => `
      <tr>
        <td><strong>${escapeHtml(row.month)}</strong></td>
        <td style="text-align:right; font-family:monospace; font-weight:600;">
          ₹${row.total_value.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
        </td>
      </tr>
    `).join('') + `
      <tr class="grand-total-row">
        <td>Grand Total (${currentAbstractYear})</td>
        <td style="text-align:right; font-family:monospace;">
          ₹${(igr_grand_total || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
        </td>
      </tr>
    `;

    // Render BPR Abstract
    bprBody.innerHTML = (bpr_summary || []).map(row => `
      <tr>
        <td><strong>${escapeHtml(row.month)}</strong></td>
        <td style="text-align:right; font-family:monospace; font-weight:600;">
          ₹${row.total_value.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
        </td>
      </tr>
    `).join('') + `
      <tr class="grand-total-row">
        <td>Grand Total (${currentAbstractYear})</td>
        <td style="text-align:right; font-family:monospace;">
          ₹${(bpr_grand_total || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
        </td>
      </tr>
    `;

  } catch (err) {
    showToast(`Error loading Abstract: ${err.message}`, 'error');
  }
}

async function downloadAbstractExcel() {
  showToast(`Preparing ${currentAbstractYear} Inventory Abstract Excel report...`, 'info');
  try {
    const res = await apiFetch(`/purchase/abstract?branch=${currentBranch}&year=${currentAbstractYear}&_t=${Date.now()}`);
    if (!res || !res.ok) throw new Error('Failed to fetch Abstract data');
    const data = await res.json();
    const { igr_summary, igr_grand_total, bpr_summary, bpr_grand_total } = data;

    // Load ExcelJS if not already available
    if (typeof ExcelJS === 'undefined') {
      await new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = 'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js';
        s.onload = resolve;
        s.onerror = reject;
        document.head.appendChild(s);
      });
    }

    const workbook = new ExcelJS.Workbook();
    const ws1 = workbook.addWorksheet(`Abstract ${currentAbstractYear}`, {
      views: [{ showGridLines: true }]
    });

    const thinBorder = {
      top: { style: 'thin', color: { argb: 'FFD3D3D3' } },
      bottom: { style: 'thin', color: { argb: 'FFD3D3D3' } },
      left: { style: 'thin', color: { argb: 'FFD3D3D3' } },
      right: { style: 'thin', color: { argb: 'FFD3D3D3' } }
    };

    const headerFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2F2F2' } };
    const bannerFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE6E6E6' } };
    const boldFont = { bold: true, size: 10, color: { argb: 'FF000000' } };
    const bannerFont = { bold: true, size: 10, color: { argb: 'FF000000' } };
    const titleFont = { bold: true, size: 12, color: { argb: 'FF000000' } };

    // 1. Title
    const r1 = ws1.addRow([`INVENTORY ABSTRACT SUMMARY - ${currentAbstractYear} (${currentBranch.toUpperCase()} BRANCH)`]);
    r1.height = 24;
    ws1.mergeCells(r1.number, 1, r1.number, 7);
    r1.getCell(1).font = titleFont;
    r1.getCell(1).alignment = { horizontal: 'left', vertical: 'middle' };
    ws1.addRow([]);

    // 2. Section Banners (IGR & BPR Side by Side)
    const bannerRow = ws1.addRow(['IGR MONTHLY ABSTRACT', '', '', '', 'BPR MONTHLY ABSTRACT', '', '']);
    bannerRow.height = 22;
    ws1.mergeCells(bannerRow.number, 1, bannerRow.number, 3);
    ws1.mergeCells(bannerRow.number, 5, bannerRow.number, 7);

    [1, 5].forEach(c => {
      const cell = bannerRow.getCell(c);
      cell.font = bannerFont;
      cell.fill = bannerFill;
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      cell.border = thinBorder;
    });

    // 3. Column Headers
    const colRow = ws1.addRow([
      'SL NO', 'MONTH', 'TOTAL INVOICE VALUE (Rs)',
      '',
      'SL NO', 'MONTH', 'TOTAL INVOICE VALUE (Rs)'
    ]);
    colRow.height = 20;

    [1, 2, 3, 5, 6, 7].forEach(c => {
      const cell = colRow.getCell(c);
      cell.fill = headerFill;
      cell.font = boldFont;
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      cell.border = thinBorder;
    });

    // 4. Data Rows (12 Months)
    const calendarMonths = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    calendarMonths.forEach((monthName, idx) => {
      const igrItem = (igr_summary || []).find(r => r.month.toLowerCase() === monthName.toLowerCase());
      const bprItem = (bpr_summary || []).find(r => r.month.toLowerCase() === monthName.toLowerCase());

      const igrVal = igrItem ? (igrItem.total_value || 0) : 0;
      const bprVal = bprItem ? (bprItem.total_value || 0) : 0;

      const dRow = ws1.addRow([
        idx + 1,
        monthName,
        igrVal,
        '',
        idx + 1,
        monthName,
        bprVal
      ]);
      dRow.height = 19;

      [1, 2, 3, 5, 6, 7].forEach(c => {
        dRow.getCell(c).border = thinBorder;
        dRow.getCell(c).font = { size: 10, color: { argb: 'FF000000' } };
      });

      dRow.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };
      dRow.getCell(2).alignment = { horizontal: 'left', vertical: 'middle' };
      dRow.getCell(3).alignment = { horizontal: 'right', vertical: 'middle' };
      dRow.getCell(3).numFmt = '#,##0.00';

      dRow.getCell(5).alignment = { horizontal: 'center', vertical: 'middle' };
      dRow.getCell(6).alignment = { horizontal: 'left', vertical: 'middle' };
      dRow.getCell(7).alignment = { horizontal: 'right', vertical: 'middle' };
      dRow.getCell(7).numFmt = '#,##0.00';
    });

    // 5. Grand Total Row
    const totRow = ws1.addRow([
      '', 'GRAND TOTAL', igr_grand_total || 0,
      '',
      '', 'GRAND TOTAL', bpr_grand_total || 0
    ]);
    totRow.height = 22;

    [1, 2, 3, 5, 6, 7].forEach(c => {
      const cell = totRow.getCell(c);
      cell.fill = headerFill;
      cell.font = boldFont;
      cell.border = {
        top: { style: 'thin', color: { argb: 'FF000000' } },
        bottom: { style: 'double', color: { argb: 'FF000000' } },
        left: { style: 'thin', color: { argb: 'FFD3D3D3' } },
        right: { style: 'thin', color: { argb: 'FFD3D3D3' } }
      };
    });

    totRow.getCell(2).alignment = { horizontal: 'left', vertical: 'middle' };
    totRow.getCell(3).alignment = { horizontal: 'right', vertical: 'middle' };
    totRow.getCell(3).numFmt = '#,##0.00';

    totRow.getCell(6).alignment = { horizontal: 'left', vertical: 'middle' };
    totRow.getCell(7).alignment = { horizontal: 'right', vertical: 'middle' };
    totRow.getCell(7).numFmt = '#,##0.00';

    // Set Column Widths
    ws1.getColumn(1).width = 10;
    ws1.getColumn(2).width = 16;
    ws1.getColumn(3).width = 24;
    ws1.getColumn(4).width = 6;  // Spacer
    ws1.getColumn(5).width = 10;
    ws1.getColumn(6).width = 16;
    ws1.getColumn(7).width = 24;

    // Trigger Download
    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Inventory_Abstract_${capitalize(currentBranch)}_${currentAbstractYear}_${new Date().toISOString().split('T')[0]}.xlsx`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    showToast(`Inventory Abstract Excel (${currentAbstractYear}) downloaded successfully!`, 'success');
  } catch (err) {
    console.error('Error downloading abstract excel:', err);
    showToast('Failed to download Abstract Excel: ' + err.message, 'error');
  }
}

// ─── SUPPLIER VIEW MODULE ───────────────────────────────────────────────────

function loadSupplierView() {
  populateSupplierDropdowns();
  const subpanelSelect = document.getElementById('supplier-subpanel-select');
  const exportSelect = document.getElementById('export-supplier-select');
  const selectedSupplier = subpanelSelect ? subpanelSelect.value : (exportSelect ? exportSelect.value : 'all');

  const statName = document.getElementById('supplier-stat-name');
  const statIgrCount = document.getElementById('supplier-stat-igr-count');
  const statBprCount = document.getElementById('supplier-stat-bpr-count');
  const statTotalVal = document.getElementById('supplier-stat-total-val');

  if (statName) statName.textContent = selectedSupplier === 'all' ? 'All Suppliers' : selectedSupplier;

  let igrMatches = [...(currentIGREntries || [])];
  let bprMatches = [...(currentBPREntries || [])];

  if (selectedSupplier !== 'all') {
    const sLower = selectedSupplier.toLowerCase();
    igrMatches = igrMatches.filter(item => item.supplier_name && item.supplier_name.toLowerCase().includes(sLower));
    bprMatches = bprMatches.filter(item => item.supplier && item.supplier.toLowerCase().includes(sLower));
  }

  if (statIgrCount) statIgrCount.textContent = igrMatches.length;
  if (statBprCount) statBprCount.textContent = bprMatches.length;

  let totalValue = 0;
  igrMatches.forEach(item => totalValue += (item.invoice_value || 0));
  bprMatches.forEach(item => totalValue += (item.invoice_value || 0));
  if (statTotalVal) statTotalVal.textContent = `₹${totalValue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;

  // Render IGR rows for supplier subpanel
  const igrTbody = document.getElementById('supplier-igr-tbody');
  if (igrTbody) {
    if (igrMatches.length === 0) {
      igrTbody.innerHTML = `<tr><td colspan="12" style="text-align:center; padding:20px; color:var(--text-muted);">No IGR entries recorded for ${escapeHtml(selectedSupplier)}</td></tr>`;
    } else {
      igrTbody.innerHTML = igrMatches.map((item, idx) => `
        <tr>
          <td style="font-weight:700; color:#991b1b; text-align:center;">${idx + 1}</td>
          <td>${escapeHtml(item.month || getRealTimeMonth(item.date))}</td>
          <td>${formatDate(item.date)}</td>
          <td style="font-weight:600; color:var(--accent);">${escapeHtml(item.igr_no || '—')}</td>
          <td>${escapeHtml(item.invoice_no_date || '—')}</td>
          <td><strong>${escapeHtml(item.supplier_name || '—')}</strong></td>
          <td>${escapeHtml(item.description || '—')}</td>
          <td>₹${(item.taxable_value || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
          <td>₹${(item.igst || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
          <td>₹${(item.cgst || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
          <td>₹${(item.sgst || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
          <td style="font-weight:700; color:var(--success);">₹${(item.invoice_value || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
        </tr>
      `).join('');
    }
  }

  // Render BPR rows for supplier subpanel
  const bprTbody = document.getElementById('supplier-bpr-tbody');
  if (bprTbody) {
    if (bprMatches.length === 0) {
      bprTbody.innerHTML = `<tr><td colspan="13" style="text-align:center; padding:20px; color:var(--text-muted);">No BPR entries recorded for ${escapeHtml(selectedSupplier)}</td></tr>`;
    } else {
      bprTbody.innerHTML = bprMatches.map((item, idx) => `
        <tr>
          <td style="font-weight:700; color:#991b1b; text-align:center;">${idx + 1}</td>
          <td>${escapeHtml(item.month || getRealTimeMonth(item.date))}</td>
          <td>${formatDate(item.date)}</td>
          <td style="font-weight:600; color:var(--accent);">${escapeHtml(item.bpr_no || '—')}</td>
          <td>${escapeHtml(item.contractor_name || '—')}</td>
          <td><strong>${escapeHtml(item.supplier || '—')}</strong></td>
          <td>${escapeHtml(item.invoice_no_date || '—')}</td>
          <td>${escapeHtml(item.particulars || '—')}</td>
          <td>₹${(item.taxable_value || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
          <td>₹${(item.igst || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
          <td>₹${(item.cgst || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
          <td>₹${(item.sgst || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
          <td style="font-weight:700; color:var(--success);">₹${(item.invoice_value || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
        </tr>
      `).join('');
    }
  }
}

// ─── EXCEL (.XLSX) CALENDAR & SUPPLIER EXPORT ─────────────────────────────

async function exportInventoryToExcel() {
  if (typeof XLSX === 'undefined') {
    showToast('Excel export engine is initializing... Please try again in a moment.', 'warning');
    return;
  }

  let fromDate = '', toDate = '', selectedSupplier = 'all', selectedTerms = 'all';
  if (activeMainTab === 'po') {
    const fromInput = document.getElementById('po-export-from-date') || document.getElementById('export-from-date');
    const toInput = document.getElementById('po-export-to-date') || document.getElementById('export-to-date');
    const supSelect = document.getElementById('po-export-supplier-select') || document.getElementById('export-supplier-select');
    const termsSelect = document.getElementById('export-terms-select');
    fromDate = fromInput ? fromInput.value.trim() : '';
    toDate = toInput ? toInput.value.trim() : '';
    selectedSupplier = supSelect ? supSelect.value.trim() : 'all';
    selectedTerms = termsSelect ? termsSelect.value.trim() : 'all';
  } else {
    const fromDateInput = document.getElementById('export-from-date');
    const toDateInput = document.getElementById('export-to-date');
    const supplierSelect = document.getElementById('export-supplier-select');
    fromDate = fromDateInput ? fromDateInput.value.trim() : '';
    toDate = toDateInput ? toDateInput.value.trim() : '';
    selectedSupplier = supplierSelect ? supplierSelect.value.trim() : 'all';
  }

  const wb = XLSX.utils.book_new();

  const parts = [];
  if (selectedSupplier !== 'all') parts.push(selectedSupplier.replace(/[^a-zA-Z0-9]/g, '_'));
  if (activeMainTab === 'po' && selectedTerms !== 'all') parts.push(selectedTerms.replace(/[^a-zA-Z0-9]/g, '_'));
  if (fromDate || toDate) parts.push(`${fromDate || 'Start'}_to_${toDate || 'End'}`);
  const filterTag = parts.length > 0 ? parts.join('_') : 'All_Records';

  if (activeMainTab === 'po') {
    let entries = [...currentPOEntries];

    if (activePOSubTab) {
      entries = entries.filter(item => getPOCategory(item) === activePOSubTab);
    }

    if (currentPOStatusFilter !== 'all') {
      entries = entries.filter(item => {
        const s = item.moderation_status || 'approved';
        return s === currentPOStatusFilter;
      });
    }

    // 1. Filter by Date Range (or Month & Year if no dates picked)
    if (fromDate || toDate) {
      entries = entries.filter(item => {
        const d = item.date ? item.date.split('T')[0] : '';
        if (!d) return false;
        if (fromDate && d < fromDate) return false;
        if (toDate && d > toDate) return false;
        return true;
      });
    } else {
      const selectedMonth = tabMonthFilters['po'] || 'all';
      const selectedYear = tabYearFilters['po'] || 'all';
      entries = filterEntriesBySelectedMonthAndYear(entries, selectedMonth, selectedYear);
    }

    // 2. Filter by Supplier
    if (selectedSupplier !== 'all') {
      const sLower = selectedSupplier.toLowerCase();
      entries = entries.filter(item => item.supplier && item.supplier.toLowerCase().includes(sLower));
    }

    // 3. Filter by Payment Terms
    if (selectedTerms !== 'all') {
      const tLower = selectedTerms.toLowerCase();
      const numMatch = selectedTerms.match(/\d+/);
      const daysNum = numMatch ? numMatch[0] : null;

      entries = entries.filter(item => {
        const terms = (item.payment_terms || '').toLowerCase();
        if (terms.includes(tLower)) return true;
        if (tLower.includes('advance')) return terms.includes('advance');
        if (terms.includes('advance')) return false;
        if (daysNum && (new RegExp(`\\b${daysNum}\\b`).test(terms) || terms.includes(daysNum))) return true;
        return false;
      });
    }

    if (!entries || entries.length === 0) {
      const suppText = selectedSupplier !== 'all' ? ` for supplier "${selectedSupplier}"` : '';
      const termsText = selectedTerms !== 'all' ? ` with terms "${selectedTerms}"` : '';
      const dateText = (fromDate || toDate) ? ` within ${fromDate || 'Start'} to ${toDate || 'End'}` : '';
      showToast(`No PO entries found${suppText}${termsText}${dateText}.`, 'warning');
      return;
    }

    const headers = [
      'SI NO', 'MONTH', 'DATE', 'PO NO', 'PO DATE', 'SUPPLIER ', 'MAKE', 'PAYMENT TERMS',
      'RAW MATERIAL', 'UNIT', 'QTY', 'Rate', 'BASIC', 'CGST ', 'SGST', 'IGST',
      'TRANS. AS INVOICE', 'TRANS./UNIT', 'TOTAL'
    ];

    let totBasic = 0, totCgst = 0, totSgst = 0, totIgst = 0, totTrans = 0, totGrand = 0;
    const rows = [headers];

    entries.forEach((item, idx) => {
      const basic = item.basic || 0;
      const cgst = item.cgst || 0;
      const sgst = item.sgst || 0;
      const igst = item.igst || 0;
      const trans = item.trans_as_invoice || 0;
      const total = item.total || 0;

      totBasic += basic;
      totCgst += cgst;
      totSgst += sgst;
      totIgst += igst;
      totTrans += trans;
      totGrand += total;

      rows.push([
        idx + 1,
        item.month || getRealTimeMonth(item.date),
        item.date ? item.date.split('T')[0] : '—',
        item.po_no || '—',
        item.po_date ? item.po_date.split('T')[0] : '—',
        item.supplier || '—',
        item.make || '—',
        item.payment_terms || '—',
        item.raw_material || '—',
        item.unit || getUnitForRawMaterial(item.raw_material),
        item.qty || 0,
        item.rate || 0,
        basic,
        cgst,
        sgst,
        igst,
        trans,
        item.trans_per_unit || 0,
        total
      ]);
    });

    rows.push([
      'TOTAL', '', '', '', '', '', '', '', '', '', '', '',
      totBasic, totCgst, totSgst, totIgst, totTrans, '', totGrand
    ]);

    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = [
      { wch: 8 },  { wch: 12 }, { wch: 12 }, { wch: 16 }, { wch: 12 },
      { wch: 24 }, { wch: 16 }, { wch: 16 },
      { wch: 28 }, { wch: 10 }, { wch: 12 }, { wch: 12 }, { wch: 16 },
      { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 20 }, { wch: 16 },
      { wch: 20 }
    ];

    const catTitle = getCategoryDisplayName(activePOSubTab);
    XLSX.utils.book_append_sheet(wb, ws, `PO ${catTitle}`);
    const filename = `PO_${catTitle.replace(/\s+/g, '_')}_${capitalize(currentBranch)}_${filterTag}.xlsx`;
    XLSX.writeFile(wb, filename);
    showToast(`Downloaded PO ${catTitle} Excel (${entries.length} entries)`, 'success');
    return;
  }

  if (activeSubTab === 'igr') {
    let entries = [...currentIGREntries];

    // Date range filter
    if (fromDate || toDate) {
      entries = entries.filter(item => {
        const d = item.date ? item.date.split('T')[0] : '';
        if (!d) return false;
        if (fromDate && d < fromDate) return false;
        if (toDate && d > toDate) return false;
        return true;
      });
    } else {
      const selectedMonth = tabMonthFilters['igr'] || 'all';
      const selectedYear = tabYearFilters['igr'] || 'all';
      entries = filterEntriesBySelectedMonthAndYear(entries, selectedMonth, selectedYear);
    }

    // Supplier filter
    if (selectedSupplier !== 'all') {
      const sLower = selectedSupplier.toLowerCase();
      entries = entries.filter(item => item.supplier_name && item.supplier_name.toLowerCase().includes(sLower));
    }

    if (!entries || entries.length === 0) {
      const suppText = selectedSupplier !== 'all' ? ` for supplier "${selectedSupplier}"` : '';
      const msg = (fromDate || toDate)
        ? `No IGR entries found between ${fromDate || 'Start'} and ${toDate || 'End'}${suppText}.`
        : `No IGR entries found${suppText}.`;
      showToast(msg, 'warning');
      return;
    }

    const headers = [
      'SL NO', 'MONTH', 'DATE', 'IGR NO', 'INVOICE NO & DATE', 'SUPPLIER NAME', 'PAYMENT TERMS',
      'DESCRIPTION', 'MATERIAL VALUE (₹)', 'TRANSPORT (₹)', 'LABOUR CHARGES (₹)',
      'TAXABLE VALUE (₹)', 'TAX RATE (%)', 'IGST (₹)', 'CGST (₹)', 'SGST (₹)', 'INVOICE VALUE (₹)'
    ];

    let totMat = 0, totTr = 0, totLab = 0, totTaxable = 0, totIgst = 0, totCgst = 0, totSgst = 0, totInv = 0;
    const rows = [headers];

    entries.forEach((item, idx) => {
      const mat = item.material_value || 0;
      const tr = item.transport || 0;
      const lab = item.labour_charges || 0;
      const tax = item.taxable_value || 0;
      const igst = item.igst || 0;
      const cgst = item.cgst || 0;
      const sgst = item.sgst || 0;
      const inv = item.invoice_value || 0;

      totMat += mat;
      totTr += tr;
      totLab += lab;
      totTaxable += tax;
      totIgst += igst;
      totCgst += cgst;
      totSgst += sgst;
      totInv += inv;

      rows.push([
        idx + 1,
        item.month || getRealTimeMonth(item.date),
        item.date ? item.date.split('T')[0] : '—',
        item.igr_no || '—',
        item.invoice_no_date || '—',
        item.supplier_name || '—',
        item.payment_terms || '—',
        item.description || '—',
        mat,
        tr,
        lab,
        tax,
        ((item.taxable_rate || 0) * 100).toFixed(0) + '%',
        igst,
        cgst,
        sgst,
        inv
      ]);
    });

    rows.push([
      'TOTAL', '', '', '', '', '', '', 'Grand Total',
      totMat, totTr, totLab, totTaxable, '', totIgst, totCgst, totSgst, totInv
    ]);

    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = [
      { wch: 8 },  { wch: 12 }, { wch: 12 }, { wch: 14 }, { wch: 20 },
      { wch: 24 }, { wch: 16 }, { wch: 30 }, { wch: 18 }, { wch: 14 }, { wch: 18 },
      { wch: 18 }, { wch: 12 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 20 }
    ];

    XLSX.utils.book_append_sheet(wb, ws, 'IGR Inventory');
    const filename = `IGR_Inventory_${capitalize(currentBranch)}_${filterTag}.xlsx`;
    XLSX.writeFile(wb, filename);
    showToast(`Downloaded IGR Excel (${entries.length} entries)`, 'success');

  } else if (activeSubTab === 'bpr') {
    let entries = [...currentBPREntries];

    if (fromDate || toDate) {
      entries = entries.filter(item => {
        const d = item.date ? item.date.split('T')[0] : '';
        if (!d) return false;
        if (fromDate && d < fromDate) return false;
        if (toDate && d > toDate) return false;
        return true;
      });
    } else {
      const selectedMonth = tabMonthFilters['bpr'] || 'all';
      const selectedYear = tabYearFilters['bpr'] || 'all';
      entries = filterEntriesBySelectedMonthAndYear(entries, selectedMonth, selectedYear);
    }

    if (selectedSupplier !== 'all') {
      const sLower = selectedSupplier.toLowerCase();
      entries = entries.filter(item => item.supplier && item.supplier.toLowerCase().includes(sLower));
    }

    if (!entries || entries.length === 0) {
      const suppText = selectedSupplier !== 'all' ? ` for supplier "${selectedSupplier}"` : '';
      const msg = (fromDate || toDate)
        ? `No BPR entries found between ${fromDate || 'Start'} and ${toDate || 'End'}${suppText}.`
        : `No BPR entries found${suppText}.`;
      showToast(msg, 'warning');
      return;
    }

    const headers = [
      'SL NO', 'MONTH', 'DATE', 'BPR NO', 'CONTRACTOR NAME', 'JOB WORK',
      'SUPPLIER', 'INVOICE NO & DATE', 'PARTICULARS', 'DESCRIPTION',
      'TAXABLE VALUE (₹)', 'TAX RATE (%)', 'IGST (₹)', 'CGST (₹)', 'SGST (₹)',
      'INVOICE VALUE (₹)', 'REMARKS'
    ];

    let totTaxable = 0, totIgst = 0, totCgst = 0, totSgst = 0, totInv = 0;
    const rows = [headers];

    entries.forEach((item, idx) => {
      const tax = item.taxable_value || 0;
      const igst = item.igst || 0;
      const cgst = item.cgst || 0;
      const sgst = item.sgst || 0;
      const inv = item.invoice_value || 0;

      totTaxable += tax;
      totIgst += igst;
      totCgst += cgst;
      totSgst += sgst;
      totInv += inv;

      rows.push([
        idx + 1,
        item.month || getRealTimeMonth(item.date),
        item.date ? item.date.split('T')[0] : '—',
        item.bpr_no || '—',
        item.contractor_name || '—',
        item.job_work || '—',
        item.supplier || '—',
        item.invoice_no_date || '—',
        item.particulars || '—',
        item.description || '—',
        tax,
        ((item.taxable_rate || 0) * 100).toFixed(0) + '%',
        igst,
        cgst,
        sgst,
        inv,
        item.remarks || '—'
      ]);
    });

    rows.push([
      'TOTAL', '', '', '', '', '', '', '', '', 'Grand Total',
      totTaxable, '', totIgst, totCgst, totSgst, totInv, ''
    ]);

    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = [
      { wch: 8 },  { wch: 12 }, { wch: 12 }, { wch: 14 }, { wch: 22 },
      { wch: 20 }, { wch: 22 }, { wch: 20 }, { wch: 20 }, { wch: 28 },
      { wch: 18 }, { wch: 12 }, { wch: 14 }, { wch: 14 }, { wch: 14 },
      { wch: 20 }, { wch: 24 }
    ];

    XLSX.utils.book_append_sheet(wb, ws, 'BPR Inventory');
    const filename = `BPR_Inventory_${capitalize(currentBranch)}_${filterTag}.xlsx`;
    XLSX.writeFile(wb, filename);
    showToast(`Downloaded BPR Excel (${entries.length} entries)`, 'success');

  } else if (activeSubTab === 'supplier' || activeSubTab === 'abstract') {
    let igrEntries = [...(currentIGREntries || [])];
    let bprEntries = [...(currentBPREntries || [])];

    if (fromDate || toDate) {
      igrEntries = igrEntries.filter(item => {
        const d = item.date ? item.date.split('T')[0] : '';
        if (!d) return false;
        if (fromDate && d < fromDate) return false;
        if (toDate && d > toDate) return false;
        return true;
      });
      bprEntries = bprEntries.filter(item => {
        const d = item.date ? item.date.split('T')[0] : '';
        if (!d) return false;
        if (fromDate && d < fromDate) return false;
        if (toDate && d > toDate) return false;
        return true;
      });
    }

    if (selectedSupplier !== 'all') {
      const sLower = selectedSupplier.toLowerCase();
      igrEntries = igrEntries.filter(item => item.supplier_name && item.supplier_name.toLowerCase().includes(sLower));
      bprEntries = bprEntries.filter(item => item.supplier && item.supplier.toLowerCase().includes(sLower));
    }

    if (igrEntries.length === 0 && bprEntries.length === 0) {
      const suppText = selectedSupplier !== 'all' ? ` for supplier "${selectedSupplier}"` : '';
      showToast(`No inventory data found${suppText} for the selected criteria.`, 'warning');
      return;
    }

    if (igrEntries.length > 0) {
      const headers = [
        'SL NO', 'MONTH', 'DATE', 'IGR NO', 'INVOICE NO & DATE', 'SUPPLIER NAME',
        'DESCRIPTION', 'MATERIAL VALUE (₹)', 'TRANSPORT (₹)', 'LABOUR CHARGES (₹)',
        'TAXABLE VALUE (₹)', 'TAX RATE (%)', 'IGST (₹)', 'CGST (₹)', 'SGST (₹)', 'INVOICE VALUE (₹)'
      ];
      let totMat = 0, totTr = 0, totLab = 0, totTaxable = 0, totIgst = 0, totCgst = 0, totSgst = 0, totInv = 0;
      const rows = [headers];
      igrEntries.forEach((item, idx) => {
        totMat += item.material_value || 0;
        totTr += item.transport || 0;
        totLab += item.labour_charges || 0;
        totTaxable += item.taxable_value || 0;
        totIgst += item.igst || 0;
        totCgst += item.cgst || 0;
        totSgst += item.sgst || 0;
        totInv += item.invoice_value || 0;

        rows.push([
          idx + 1, item.month || getRealTimeMonth(item.date), item.date ? item.date.split('T')[0] : '—',
          item.igr_no || '—', item.invoice_no_date || '—', item.supplier_name || '—',
          item.description || '—', item.material_value || 0, item.transport || 0,
          item.labour_charges || 0, item.taxable_value || 0,
          ((item.taxable_rate || 0) * 100).toFixed(0) + '%',
          item.igst || 0, item.cgst || 0, item.sgst || 0, item.invoice_value || 0
        ]);
      });
      rows.push(['TOTAL', '', '', '', '', '', 'Grand Total', totMat, totTr, totLab, totTaxable, '', totIgst, totCgst, totSgst, totInv]);
      const wsIgr = XLSX.utils.aoa_to_sheet(rows);
      XLSX.utils.book_append_sheet(wb, wsIgr, 'IGR Entries');
    }

    if (bprEntries.length > 0) {
      const headers = [
        'SL NO', 'MONTH', 'DATE', 'BPR NO', 'CONTRACTOR NAME', 'JOB WORK',
        'SUPPLIER', 'INVOICE NO & DATE', 'PARTICULARS', 'DESCRIPTION',
        'TAXABLE VALUE (₹)', 'TAX RATE (%)', 'IGST (₹)', 'CGST (₹)', 'SGST (₹)',
        'INVOICE VALUE (₹)', 'REMARKS'
      ];
      let totTaxable = 0, totIgst = 0, totCgst = 0, totSgst = 0, totInv = 0;
      const rows = [headers];
      bprEntries.forEach((item, idx) => {
        totTaxable += item.taxable_value || 0;
        totIgst += item.igst || 0;
        totCgst += item.cgst || 0;
        totSgst += item.sgst || 0;
        totInv += item.invoice_value || 0;

        rows.push([
          idx + 1, item.month || getRealTimeMonth(item.date), item.date ? item.date.split('T')[0] : '—',
          item.bpr_no || '—', item.contractor_name || '—', item.job_work || '—',
          item.supplier || '—', item.invoice_no_date || '—', item.particulars || '—',
          item.description || '—', item.taxable_value || 0,
          ((item.taxable_rate || 0) * 100).toFixed(0) + '%',
          item.igst || 0, item.cgst || 0, item.sgst || 0, item.invoice_value || 0,
          item.remarks || '—'
        ]);
      });
      rows.push(['TOTAL', '', '', '', '', '', '', '', '', 'Grand Total', totTaxable, '', totIgst, totCgst, totSgst, totInv, '']);
      const wsBpr = XLSX.utils.aoa_to_sheet(rows);
      XLSX.utils.book_append_sheet(wb, wsBpr, 'BPR Entries');
    }

    const filename = `Supplier_Data_${capitalize(currentBranch)}_${filterTag}.xlsx`;
    XLSX.writeFile(wb, filename);
    showToast(`Downloaded Supplier Excel (${igrEntries.length + bprEntries.length} total entries)`, 'success');
  }
}

window.exportInventoryToExcel = exportInventoryToExcel;

// ─── MATERIALS MODULE LOGIC ──────────────────────────────────────────────────

async function fetchWithAuth(url, options = {}) {
  const token = (typeof getToken === 'function' ? getToken() : null) || sessionStorage.getItem('auth_token');
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {})
  };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  
  return fetch(url, { ...options, headers });
}

async function loadMaterialsData(silent = false) {
  try {
    const res = await apiFetch(`/purchase/materials?branch=${currentBranch}&_t=${Date.now()}`);
    if (res && res.ok) {
      const data = await res.json();
      if (data && typeof data === 'object') {
        materialsData = {
          raw_materials: data.raw_materials || [],
          consumable_items: data.consumable_items || [],
          electric_materials: data.electric_materials || [],
          tools: data.tools || [],
          spare_parts: []
        };
        try {
          const spRes = await apiFetch(`/api/machine-maintenance/spare-parts?branch=${currentBranch}`);
          if (spRes && spRes.ok) {
            const spData = await spRes.json();
            if (spData && Array.isArray(spData.catalog)) {
              materialsData.spare_parts = spData.catalog.map(p => ({
                id: p.id,
                name: p.name,
                code: p.code,
                category: p.category,
                unit: p.unit,
                uom: p.unit,
                unit_cost: p.unit_cost,
                rate: p.unit_cost,
                qty: p.stock_qty || 0
              }));
            }
          }
        } catch (_) {}

        // Guarantee all Haryana quantities are 0 unless explicitly updated
        if (currentBranch === 'haryana') {
          ['consumable_items', 'electric_materials', 'tools'].forEach(cat => {
            if (Array.isArray(materialsData[cat])) {
              materialsData[cat].forEach(item => {
                if (!item.updated_at) item.qty = 0;
              });
            }
          });
        }
      }
    }
  } catch (err) {
    console.error('Error fetching materials data:', err);
    if (!silent && typeof showToast === 'function') {
      showToast('Failed to load materials data', 'error');
    }
  } finally {
    renderAllMaterialsTables();
  }
}

function updateMaterialsActionVisibility() {
  const isPurchase = isPurchaseUserRole();
  const addButtons = [
    document.getElementById('btn-add-raw-material'),
    document.getElementById('btn-add-consumable-item'),
    document.getElementById('btn-add-electric-material'),
    document.getElementById('btn-add-tools')
  ];

  addButtons.forEach(btn => {
    if (btn) {
      btn.style.display = isPurchase ? 'inline-flex' : 'none';
    }
  });
}

function renderAllMaterialsTables() {
  updateMaterialsActionVisibility();
  renderRawMaterialsTable();
  renderConsumableItemsTable();
  renderElectricMaterialsTable();
  renderToolsTable();
  renderLowStockTable();
}

function setupMaterialsSubTabs() {
  const materialsSubTabBtns = document.querySelectorAll('.materials-subtab-btn');
  materialsSubTabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const subtabKey = btn.dataset.subtab;
      if (!subtabKey) return;
      switchMaterialsSubTab(subtabKey, { pushHistory: true });
    });
  });

  // Setup search input listeners
  const rawSearch = document.getElementById('raw-materials-search');
  if (rawSearch) {
    rawSearch.addEventListener('input', () => {
      rawMaterialsCurrentPage = 1;
      renderRawMaterialsTable();
    });
  }

  const conSearch = document.getElementById('consumable-search');
  if (conSearch) {
    conSearch.addEventListener('input', () => {
      consumablesCurrentPage = 1;
      renderConsumableItemsTable();
    });
  }

  const eleSearch = document.getElementById('electric-materials-search');
  if (eleSearch) {
    eleSearch.addEventListener('input', () => {
      electricCurrentPage = 1;
      renderElectricMaterialsTable();
    });
  }

  const toolSearch = document.getElementById('tools-search');
  if (toolSearch) {
    toolSearch.addEventListener('input', () => {
      toolsCurrentPage = 1;
      renderToolsTable();
    });
  }

  // Setup Modal listeners
  const closeModalBtn = document.getElementById('close-update-material-modal');
  const cancelModalBtn = document.getElementById('cancel-update-material-modal');
  const saveModalBtn = document.getElementById('save-update-material-btn');
  const modalBackdrop = document.getElementById('modal-update-material');

  if (closeModalBtn) {
    closeModalBtn.addEventListener('click', () => modalBackdrop.classList.add('hidden'));
  }

  if (cancelModalBtn) {
    cancelModalBtn.addEventListener('click', () => modalBackdrop.classList.add('hidden'));
  }

  if (saveModalBtn) {
    saveModalBtn.addEventListener('click', saveMaterialUpdate);
  }

  // Setup click delegation for edit buttons
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('.btn-update-item');
    if (btn) {
      const category = btn.dataset.category;
      const id = btn.dataset.id;
      if (category && id) {
        openUpdateMaterialModal(category, id);
      }
    }
  });

  // Setup Know the Rate Modal listeners
  const closeKnowRateModal = document.getElementById('close-know-rate-modal');
  const cancelKnowRateModal = document.getElementById('cancel-know-rate-modal');
  const sendKnowRateBtn = document.getElementById('send-know-rate-btn');
  const knowRateSupplierSelect = document.getElementById('know-rate-supplier-select');
  const knowRateModal = document.getElementById('modal-know-rate');

  if (closeKnowRateModal) {
    closeKnowRateModal.addEventListener('click', () => knowRateModal && knowRateModal.classList.add('hidden'));
  }
  if (cancelKnowRateModal) {
    cancelKnowRateModal.addEventListener('click', () => knowRateModal && knowRateModal.classList.add('hidden'));
  }
  if (sendKnowRateBtn) {
    sendKnowRateBtn.addEventListener('click', sendKnowRateEnquiry);
  }
  if (knowRateSupplierSelect) {
    knowRateSupplierSelect.addEventListener('change', () => {
      const selectedSup = knowRateSupplierSelect.value;
      const emailInput = document.getElementById('know-rate-supplier-email');
      if (emailInput && !emailInput.value && selectedSup) {
        const domain = selectedSup.toLowerCase().replace(/[^a-z0-9]/g, '');
        if (domain) emailInput.value = `sales@${domain}.com`;
      }
      updateKnowRateMessageDraft();
    });
  }
  if (knowRateModal) {
    knowRateModal.addEventListener('click', (e) => {
      if (e.target === knowRateModal) {
        knowRateModal.classList.add('hidden');
      }
    });
  }

  // Setup View Enquiries Modal listeners
  const btnViewEnquiries = document.getElementById('btn-view-enquiries');
  const closeEnquiriesModalBtn = document.getElementById('close-view-enquiries-modal');
  const closeEnquiriesFooterBtn = document.getElementById('close-enquiries-footer-btn');
  const enquiriesModalBackdrop = document.getElementById('modal-view-enquiries');

  if (btnViewEnquiries) {
    btnViewEnquiries.addEventListener('click', () => openEnquiriesModal('myself'));
  }
  if (closeEnquiriesModalBtn) {
    closeEnquiriesModalBtn.addEventListener('click', () => enquiriesModalBackdrop && enquiriesModalBackdrop.classList.add('hidden'));
  }
  if (closeEnquiriesFooterBtn) {
    closeEnquiriesFooterBtn.addEventListener('click', () => enquiriesModalBackdrop && enquiriesModalBackdrop.classList.add('hidden'));
  }
  if (enquiriesModalBackdrop) {
    enquiriesModalBackdrop.addEventListener('click', (e) => {
      if (e.target === enquiriesModalBackdrop) {
        enquiriesModalBackdrop.classList.add('hidden');
      }
    });
  }

  // Setup Enquiry Role Tabs click listeners
  document.querySelectorAll('#enquiries-role-tabs-bar .enquiry-role-tab-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const role = btn.dataset.enquiryRole;
      if (role) {
        // Toggle active class on all buttons
        document.querySelectorAll('#enquiries-role-tabs-bar .enquiry-role-tab-btn').forEach(b => {
          b.classList.toggle('active', b.dataset.enquiryRole === role);
        });
        activeEnquiryRoleTab = role;
        enquiriesCurrentPage = 1;
        await loadEnquiriesData(role);
      }
    });
  });

  // Setup Add New Material Button Listeners
  document.getElementById('btn-add-raw-material')?.addEventListener('click', () => openAddMaterialModal('raw_materials'));
  document.getElementById('btn-add-consumable-item')?.addEventListener('click', () => openAddMaterialModal('consumable_items'));
  document.getElementById('btn-add-electric-material')?.addEventListener('click', () => openAddMaterialModal('electric_materials'));
  document.getElementById('btn-add-tool')?.addEventListener('click', () => openAddMaterialModal('tools'));

  // Setup Add Material Modal listeners
  const closeAddMatModalBtn = document.getElementById('close-add-material-modal');
  const cancelAddMatModalBtn = document.getElementById('cancel-add-material-modal');
  const saveAddMatModalBtn = document.getElementById('save-add-material-btn');
  const addMatModalBackdrop = document.getElementById('modal-add-material');

  if (closeAddMatModalBtn) {
    closeAddMatModalBtn.addEventListener('click', () => addMatModalBackdrop && addMatModalBackdrop.classList.add('hidden'));
  }
  if (cancelAddMatModalBtn) {
    cancelAddMatModalBtn.addEventListener('click', () => addMatModalBackdrop && addMatModalBackdrop.classList.add('hidden'));
  }
  if (saveAddMatModalBtn) {
    saveAddMatModalBtn.addEventListener('click', saveAddMaterial);
  }
  if (addMatModalBackdrop) {
    addMatModalBackdrop.addEventListener('click', (e) => {
      if (e.target === addMatModalBackdrop) {
        addMatModalBackdrop.classList.add('hidden');
      }
    });
  }

  // Setup Excel Download listeners for Materials subtabs
  document.getElementById('export-raw-materials-excel-btn')?.addEventListener('click', () => exportMaterialSubTabToExcel('raw_materials'));
  document.getElementById('export-consumables-excel-btn')?.addEventListener('click', () => exportMaterialSubTabToExcel('consumable_items'));
  document.getElementById('export-electric-materials-excel-btn')?.addEventListener('click', () => exportMaterialSubTabToExcel('electric_materials'));
  document.getElementById('export-tools-excel-btn')?.addEventListener('click', () => exportMaterialSubTabToExcel('tools'));
}

function switchMaterialsSubTab(subtabKey, options = {}) {
  const pushHistory = options.pushHistory === true;
  const changed = activeMaterialsSubTab !== subtabKey;
  activeMaterialsSubTab = subtabKey;
  const materialsSubTabBtns = document.querySelectorAll('.materials-subtab-btn');
  materialsSubTabBtns.forEach(b => {
    b.classList.toggle('active', b.dataset.subtab === subtabKey);
  });

  document.querySelectorAll('.materials-subpanel').forEach(panel => {
    panel.classList.add('hidden');
  });

  const targetPanel = document.getElementById(`materials-subpanel-${subtabKey}`);
  if (targetPanel) {
    targetPanel.classList.remove('hidden');
  }

  rawMaterialsCurrentPage = 1;
  consumablesCurrentPage = 1;
  electricCurrentPage = 1;
  toolsCurrentPage = 1;

  renderAllMaterialsTables();
  syncPurchaseURLState({ pushHistory: pushHistory && changed });
}

function renderActiveMaterialsTable() {
  renderAllMaterialsTables();
}

function getAllSystemUnits() {
  const unitsSet = new Set([
    'Kgs', 'NOS', 'Box', 'Set', 'Mtr', 'Meter', 'Ltr', 'Sqmt', 'Rmt', 'Pair', 
    'Pocket', 'Pkt', 'Can', 'Tin', 'Roll', 'Sqm', 'Pcs', 'Coil', 'MT', 'Lumpsum',
    'Bundle', 'Feet', 'Inch', 'Meters', 'Gross', 'Dozen', 'Sheet', 'Tube'
  ]);

  if (materialsData && typeof materialsData === 'object') {
    Object.values(materialsData).forEach(catList => {
      if (Array.isArray(catList)) {
        catList.forEach(item => {
          if (item.uom) unitsSet.add(String(item.uom).trim());
          if (item.purchased_unit) unitsSet.add(String(item.purchased_unit).trim());
          if (item.consumed_unit) unitsSet.add(String(item.consumed_unit).trim());
          if (item.displayed_unit) unitsSet.add(String(item.displayed_unit).trim());
        });
      }
    });
  }

  if (typeof poData !== 'undefined' && Array.isArray(poData)) {
    poData.forEach(po => {
      if (Array.isArray(po.items)) {
        po.items.forEach(it => {
          if (it.uom) unitsSet.add(String(it.uom).trim());
          if (it.unit) unitsSet.add(String(it.unit).trim());
        });
      }
    });
  }

  if (typeof inwardData !== 'undefined' && Array.isArray(inwardData)) {
    inwardData.forEach(inw => {
      if (Array.isArray(inw.items)) {
        inw.items.forEach(it => {
          if (it.uom) unitsSet.add(String(it.uom).trim());
          if (it.unit) unitsSet.add(String(it.unit).trim());
        });
      }
    });
  }

  const map = new Map();
  unitsSet.forEach(u => {
    if (!u) return;
    const lower = u.toLowerCase();
    if (!map.has(lower)) {
      map.set(lower, u);
    } else {
      const existing = map.get(lower);
      if (existing === existing.toLowerCase() && u !== u.toLowerCase()) {
        map.set(lower, u);
      }
    }
  });

  return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
}

function isPurchaseUserRole() {
  const u = currentUser || (typeof getAuthUser === 'function' ? getAuthUser() : null);
  if (u && (u.role === 'admin' || u.role === 'manager')) {
    return false;
  }
  return true;
}

async function exportMaterialSubTabToExcel(subtabKey) {
  try {
    const branch = (currentBranch || (currentUser && currentUser.branch) || 'maalur').toLowerCase();
    const branchName = branch.toUpperCase();
    const dateStr = new Date().toISOString().split('T')[0];

    const catMap = {
      raw_materials: { label: 'Raw Materials', colName: 'RAW MATERIAL NAME' },
      consumable_items: { label: 'Consumable Items', colName: 'CONSUMABLE MATERIAL NAME' },
      electric_materials: { label: 'Electric Materials', colName: 'ELECTRIC MATERIAL NAME' },
      tools: { label: 'Tools', colName: 'TOOL NAME' }
    };

    const catConfig = catMap[subtabKey] || { label: 'Materials', colName: 'MATERIAL NAME' };
    const items = (materialsData && materialsData[subtabKey]) ? materialsData[subtabKey] : [];

    if (typeof ExcelJS === 'undefined' && typeof XLSX === 'undefined') {
      try {
        await new Promise((resolve, reject) => {
          const s = document.createElement('script');
          s.src = 'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js';
          s.onload = resolve;
          s.onerror = () => reject(new Error('Failed to load ExcelJS'));
          document.head.appendChild(s);
        });
      } catch (err) {}
    }

    if (typeof ExcelJS !== 'undefined') {
      const workbook = new ExcelJS.Workbook();
      const ws = workbook.addWorksheet(catConfig.label, { views: [{ showGridLines: true }] });

      const titleRow = ws.addRow([`${catConfig.label.toUpperCase()} INVENTORY - ${branchName} BRANCH`]);
      titleRow.height = 28;
      ws.mergeCells(1, 1, 1, 6);
      titleRow.getCell(1).font = { bold: true, size: 13, color: { argb: 'FFFFFFFF' } };
      titleRow.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
      titleRow.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };

      const subRow = ws.addRow([`Generated on: ${new Date().toLocaleString('en-IN')}`]);
      subRow.height = 18;
      ws.mergeCells(2, 1, 2, 6);
      subRow.getCell(1).font = { italic: true, size: 9, color: { argb: 'FF64748B' } };
      subRow.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };
      ws.addRow([]);

      let headers = ['SL NO', catConfig.colName, 'QTY', 'PURCHASED UNIT', 'CONSUMED UNIT', 'DISPLAYED UNIT'];
      if (subtabKey !== 'raw_materials') {
        headers = ['SL NO', catConfig.colName, 'QTY', 'UOM'];
      }

      const hRow = ws.addRow(headers);
      hRow.height = 24;
      hRow.eachCell(cell => {
        cell.font = { bold: true, size: 9.5, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF334155' } };
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
        cell.border = { top: { style: 'thin' }, left: { style: 'thin' }, bottom: { style: 'medium' }, right: { style: 'thin' } };
      });

      items.forEach((m, idx) => {
        let row;
        if (subtabKey === 'raw_materials') {
          row = ws.addRow([
            idx + 1,
            m.name || '—',
            parseFloat(m.qty) || 0,
            m.purchased_unit || "Kg's",
            m.consumed_unit || "Sqmt",
            m.displayed_unit || "Kg's"
          ]);
        } else {
          row = ws.addRow([
            idx + 1,
            m.name || '—',
            parseFloat(m.qty) || 0,
            m.uom || m.displayed_unit || 'NOS'
          ]);
        }
        row.height = 20;
        row.getCell(1).alignment = { horizontal: 'center' };
        row.getCell(2).alignment = { horizontal: 'left' };
        row.getCell(3).alignment = { horizontal: 'right' };
      });

      for (let c = 1; c <= headers.length; c++) {
        const col = ws.getColumn(c);
        let maxLen = 0;
        col.eachCell({ includeEmpty: false }, cell => {
          const valStr = cell.value ? cell.value.toString() : '';
          if (valStr.length > maxLen) maxLen = valStr.length;
        });
        col.width = Math.max(maxLen + 4, 12);
      }

      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${catConfig.label.replace(/\s+/g, '_')}_${branch}_${dateStr}.xlsx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast(`${catConfig.label} exported successfully`, 'success');
      return;
    }

    if (typeof XLSX !== 'undefined') {
      const wb = XLSX.utils.book_new();
      const rows = [
        [`${catConfig.label.toUpperCase()} INVENTORY - ${branchName} BRANCH`],
        [`Generated on: ${new Date().toLocaleString('en-IN')}`],
        []
      ];
      if (subtabKey === 'raw_materials') {
        rows.push(['SL NO', catConfig.colName, 'QTY', 'PURCHASED UNIT', 'CONSUMED UNIT', 'DISPLAYED UNIT']);
        items.forEach((m, idx) => {
          rows.push([
            idx + 1,
            m.name || '—',
            parseFloat(m.qty) || 0,
            m.purchased_unit || "Kg's",
            m.consumed_unit || "Sqmt",
            m.displayed_unit || "Kg's"
          ]);
        });
      } else {
        rows.push(['SL NO', catConfig.colName, 'QTY', 'UOM']);
        items.forEach((m, idx) => {
          rows.push([
            idx + 1,
            m.name || '—',
            parseFloat(m.qty) || 0,
            m.uom || m.displayed_unit || 'NOS'
          ]);
        });
      }
      const ws = XLSX.utils.aoa_to_sheet(rows);
      XLSX.utils.book_append_sheet(wb, ws, catConfig.label);
      XLSX.writeFile(wb, `${catConfig.label.replace(/\s+/g, '_')}_${branch}_${dateStr}.xlsx`);
      showToast(`${catConfig.label} exported successfully`, 'success');
      return;
    }
  } catch (e) {
    console.error('Failed to export material sub-tab:', e);
    showToast('Failed to export material list: ' + e.message, 'error');
  }
}

function setupLowStockTabEvents() {
  const lowSearch = document.getElementById('low-stock-search');
  if (lowSearch) {
    lowSearch.addEventListener('input', () => {
      lowStockCurrentPage = 1;
      renderLowStockTable();
    });
  }

  const lowRefresh = document.getElementById('refresh-low-stock-btn');
  if (lowRefresh) {
    lowRefresh.addEventListener('click', async () => {
      await loadMaterialsData();
      showToast('Low stock inventory refreshed', 'success');
    });
  }

  const placeTogetherBtn = document.getElementById('place-order-together-btn');
  if (placeTogetherBtn) {
    placeTogetherBtn.addEventListener('click', () => {
      const tbody = document.getElementById('low-stock-tbody');
      if (!tbody) return;
      const checkedBoxes = tbody.querySelectorAll('.low-stock-row-checkbox:checked');
      if (checkedBoxes.length === 0) {
        showToast('Please select multiple raw materials using the checkboxes next to SI NO', 'warning');
        return;
      }

      const items = Array.from(checkedBoxes).map(cb => {
        const matName = cb.getAttribute('data-name');
        const unit = cb.getAttribute('data-unit') || (typeof getUnitForRawMaterial === 'function' ? getUnitForRawMaterial(matName) : 'Kgs');
        const deficit = cb.getAttribute('data-deficit');
        return {
          make: '',
          raw_material: matName,
          hsn_code: '',
          item_description: matName,
          qty: deficit ? parseFloat(deficit) : '',
          unit: unit,
          rate: '',
          basic: 0
        };
      });

      openAddPOModal(items, 'raw_materials');
      showToast(`Preparing Purchase Order for ${items.length} selected materials together...`, 'info');
    });
  }

  // Place Order Together: Consumables
  const placeTogetherConsumablesBtn = document.getElementById('place-order-together-consumables-btn');
  if (placeTogetherConsumablesBtn) {
    placeTogetherConsumablesBtn.addEventListener('click', () => {
      const tbody = document.getElementById('consumable-items-tbody');
      if (!tbody) return;
      const checkedBoxes = tbody.querySelectorAll('.consumable-row-checkbox:checked');
      if (checkedBoxes.length === 0) {
        showToast('Please select multiple consumable items using the checkboxes next to SI NO', 'warning');
        return;
      }

      const items = Array.from(checkedBoxes).map(cb => {
        const matName = cb.getAttribute('data-name');
        const unit = cb.getAttribute('data-uom') || 'NOS';
        return {
          make: '',
          raw_material: matName,
          hsn_code: '',
          item_description: matName,
          qty: '',
          unit: unit,
          rate: '',
          basic: 0
        };
      });

      openAddPOModal(items, 'consumable_items');
      showToast(`Preparing Purchase Order for ${items.length} selected consumable items together...`, 'info');
    });
  }

  const selectAllConsumablesCb = document.getElementById('consumables-select-all');
  if (selectAllConsumablesCb) {
    selectAllConsumablesCb.addEventListener('change', () => {
      const tbody = document.getElementById('consumable-items-tbody');
      if (!tbody) return;
      const checkboxes = tbody.querySelectorAll('.consumable-row-checkbox');
      checkboxes.forEach(cb => {
        cb.checked = selectAllConsumablesCb.checked;
      });
      updateSelectedConsumablesCount();
    });
  }

  // Place Order Together: Electric Materials
  const placeTogetherElectricBtn = document.getElementById('place-order-together-electric-btn');
  if (placeTogetherElectricBtn) {
    placeTogetherElectricBtn.addEventListener('click', () => {
      const tbody = document.getElementById('electric-materials-tbody');
      if (!tbody) return;
      const checkedBoxes = tbody.querySelectorAll('.electric-row-checkbox:checked');
      if (checkedBoxes.length === 0) {
        showToast('Please select multiple electric items using the checkboxes next to SI NO', 'warning');
        return;
      }

      const items = Array.from(checkedBoxes).map(cb => {
        const matName = cb.getAttribute('data-name');
        const unit = cb.getAttribute('data-uom') || 'NOS';
        return {
          make: '',
          raw_material: matName,
          hsn_code: '',
          item_description: matName,
          qty: '',
          unit: unit,
          rate: '',
          basic: 0
        };
      });

      openAddPOModal(items, 'electric_materials');
      showToast(`Preparing Purchase Order for ${items.length} selected electric items together...`, 'info');
    });
  }

  const selectAllElectricCb = document.getElementById('electric-select-all');
  if (selectAllElectricCb) {
    selectAllElectricCb.addEventListener('change', () => {
      const tbody = document.getElementById('electric-materials-tbody');
      if (!tbody) return;
      const checkboxes = tbody.querySelectorAll('.electric-row-checkbox');
      checkboxes.forEach(cb => {
        cb.checked = selectAllElectricCb.checked;
      });
      updateSelectedElectricCount();
    });
  }

  // Place Order Together: Tools
  const placeTogetherToolsBtn = document.getElementById('place-order-together-tools-btn');
  if (placeTogetherToolsBtn) {
    placeTogetherToolsBtn.addEventListener('click', () => {
      const tbody = document.getElementById('tools-tbody');
      if (!tbody) return;
      const checkedBoxes = tbody.querySelectorAll('.tool-row-checkbox:checked');
      if (checkedBoxes.length === 0) {
        showToast('Please select multiple tool items using the checkboxes next to SI NO', 'warning');
        return;
      }

      const items = Array.from(checkedBoxes).map(cb => {
        const matName = cb.getAttribute('data-name');
        const unit = cb.getAttribute('data-uom') || 'NOS';
        return {
          make: '',
          raw_material: matName,
          hsn_code: '',
          item_description: matName,
          qty: '',
          unit: unit,
          rate: '',
          basic: 0
        };
      });

      openAddPOModal(items, 'tools');
      showToast(`Preparing Purchase Order for ${items.length} selected tools together...`, 'info');
    });
  }

  const selectAllToolsCb = document.getElementById('tools-select-all');
  if (selectAllToolsCb) {
    selectAllToolsCb.addEventListener('change', () => {
      const tbody = document.getElementById('tools-tbody');
      if (!tbody) return;
      const checkboxes = tbody.querySelectorAll('.tool-row-checkbox');
      checkboxes.forEach(cb => {
        cb.checked = selectAllToolsCb.checked;
      });
      updateSelectedToolsCount();
    });
  }
}

function updateSelectedLowStockCount() {
  const tbody = document.getElementById('low-stock-tbody');
  const countSpan = document.getElementById('selected-low-stock-count');
  const selectAllCb = document.getElementById('low-stock-select-all');
  if (!tbody) return;

  const checkboxes = tbody.querySelectorAll('.low-stock-row-checkbox');
  const checkedBoxes = tbody.querySelectorAll('.low-stock-row-checkbox:checked');

  if (countSpan) {
    countSpan.textContent = checkedBoxes.length;
  }

  if (selectAllCb && checkboxes.length > 0) {
    selectAllCb.checked = (checkedBoxes.length === checkboxes.length);
    selectAllCb.indeterminate = (checkedBoxes.length > 0 && checkedBoxes.length < checkboxes.length);
  }
}

function updateSelectedConsumablesCount() {
  const tbody = document.getElementById('consumable-items-tbody');
  const countSpan = document.getElementById('selected-consumables-count');
  const selectAllCb = document.getElementById('consumables-select-all');
  if (!tbody) return;

  const checkboxes = tbody.querySelectorAll('.consumable-row-checkbox');
  const checkedBoxes = tbody.querySelectorAll('.consumable-row-checkbox:checked');

  if (countSpan) {
    countSpan.textContent = checkedBoxes.length;
  }

  if (selectAllCb && checkboxes.length > 0) {
    selectAllCb.checked = (checkedBoxes.length === checkboxes.length);
    selectAllCb.indeterminate = (checkedBoxes.length > 0 && checkedBoxes.length < checkboxes.length);
  }
}

function updateSelectedElectricCount() {
  const tbody = document.getElementById('electric-materials-tbody');
  const countSpan = document.getElementById('selected-electric-count');
  const selectAllCb = document.getElementById('electric-select-all');
  if (!tbody) return;

  const checkboxes = tbody.querySelectorAll('.electric-row-checkbox');
  const checkedBoxes = tbody.querySelectorAll('.electric-row-checkbox:checked');

  if (countSpan) {
    countSpan.textContent = checkedBoxes.length;
  }

  if (selectAllCb && checkboxes.length > 0) {
    selectAllCb.checked = (checkedBoxes.length === checkboxes.length);
    selectAllCb.indeterminate = (checkedBoxes.length > 0 && checkedBoxes.length < checkboxes.length);
  }
}

function updateSelectedToolsCount() {
  const tbody = document.getElementById('tools-tbody');
  const countSpan = document.getElementById('selected-tools-count');
  const selectAllCb = document.getElementById('tools-select-all');
  if (!tbody) return;

  const checkboxes = tbody.querySelectorAll('.tool-row-checkbox');
  const checkedBoxes = tbody.querySelectorAll('.tool-row-checkbox:checked');

  if (countSpan) {
    countSpan.textContent = checkedBoxes.length;
  }

  if (selectAllCb && checkboxes.length > 0) {
    selectAllCb.checked = (checkedBoxes.length === checkboxes.length);
    selectAllCb.indeterminate = (checkedBoxes.length > 0 && checkedBoxes.length < checkboxes.length);
  }
}

function renderLowStockTable() {
  const tbody = document.getElementById('low-stock-tbody');
  const countPill = document.getElementById('low-stock-count-pill');
  const tabPill = document.getElementById('low-stock-tab-pill');

  let rawList = (materialsData && materialsData.raw_materials) ? materialsData.raw_materials : [];

  // Strictly filter: ONLY materials that are low stock! In-stock materials MUST NOT appear under low stock tab.
  const lowStockList = [];
  rawList.forEach(mat => {
    const isKg = (mat.displayed_unit || mat.purchased_unit || '').toLowerCase().includes('kg');
    const qty = parseFloat(mat.qty) || 0;
    const hasMinQty = mat.min_qty !== undefined && mat.min_qty !== null && mat.min_qty !== '' && !isNaN(parseFloat(mat.min_qty)) && parseFloat(mat.min_qty) > 0;
    const minQty = hasMinQty ? parseFloat(mat.min_qty) : 0;
    const balanceMTVal = isKg ? (qty / 1000) : 0;
    const comparisonVal = (isKg && minQty < 100) ? balanceMTVal : qty;

    const isLow = hasMinQty ? (comparisonVal < minQty) : (qty === 0);
    if (!isLow) return; // In-stock items are explicitly excluded from Low Stock tab!

    let deficit = 0;
    if (hasMinQty) {
      if (isKg && minQty < 100) {
        deficit = Math.max(0, (minQty * 1000) - qty);
      } else {
        deficit = Math.max(0, minQty - qty);
      }
    } else {
      deficit = 0;
    }

    lowStockList.push({
      ...mat,
      qty,
      isKg,
      balanceMTVal,
      minQty,
      hasMinQty,
      deficit
    });
  });

  // Update tab badge pill
  if (tabPill) {
    if (lowStockList.length > 0) {
      tabPill.textContent = lowStockList.length;
      tabPill.classList.remove('hidden');
      tabPill.style.display = 'inline-block';
    } else {
      tabPill.textContent = '0';
      tabPill.classList.add('hidden');
      tabPill.style.display = 'none';
    }
  }

  // Update header count pill
  if (countPill) {
    countPill.textContent = `${lowStockList.length} Items`;
  }

  if (!tbody) return;

  // Preserve any currently checked raw material names across table re-renders
  const previouslyCheckedNames = new Set(
    Array.from(tbody.querySelectorAll('.low-stock-row-checkbox:checked')).map(cb => cb.getAttribute('data-name'))
  );

  const query = (document.getElementById('low-stock-search')?.value || '').toLowerCase().trim();
  let displayList = lowStockList;
  if (query) {
    displayList = displayList.filter(item => item.name && item.name.toLowerCase().includes(query));
  }

  lowStockCurrentPage = renderGenericPagination({
    containerIds: ['low-stock-pagination-top', 'low-stock-pagination-bottom'],
    currentPage: lowStockCurrentPage,
    totalItems: displayList.length,
    pageSize: PURCHASE_PAGE_SIZE,
    onPageChange: (newPage) => {
      lowStockCurrentPage = newPage;
      renderLowStockTable();
    }
  });

  if (displayList.length === 0) {
    if (lowStockList.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="9" style="text-align:center; padding:36px; background:#f0fdf4; border-radius:8px;">
            <div style="font-size:2rem; margin-bottom:6px;">✅</div>
            <div style="font-size:1rem; font-weight:700; color:#15803d;">All Stock Levels are Healthy</div>
            <div style="font-size:0.82rem; color:#16a34a; margin-top:2px;">No raw materials are currently below their minimum required threshold.</div>
          </td>
        </tr>
      `;
    } else {
      tbody.innerHTML = `
        <tr>
          <td colspan="9" style="text-align:center; padding:32px; color:var(--text-muted);">
            No low stock materials match "${escapeHtml(query)}".
          </td>
        </tr>
      `;
    }
    updateSelectedLowStockCount();
    return;
  }

  const startIdx = (lowStockCurrentPage - 1) * PURCHASE_PAGE_SIZE;
  const pagedList = displayList.slice(startIdx, startIdx + PURCHASE_PAGE_SIZE);

  tbody.innerHTML = pagedList.map((item, idx) => {
    const unitStr = item.displayed_unit || item.purchased_unit || '';
    const deficitStr = item.deficit > 0 ? `+${item.deficit.toLocaleString('en-IN', { maximumFractionDigits: 2 })} ${unitStr}` : '—';
    const balanceMTStr = item.isKg ? `${item.balanceMTVal.toFixed(2)} MT` : '—';
    const minQtyStr = item.hasMinQty ? `${item.minQty.toLocaleString('en-IN')} ${unitStr}` : 'Not Set';
    const deficitVal = item.deficit > 0 ? item.deficit.toFixed(2) : '';
    const isChecked = previouslyCheckedNames.has(item.name);

    return `
      <tr style="border-bottom:1px solid #fee2e2; background:#ffffff;">
        <td style="text-align:center;">
          <div style="display:flex; align-items:center; justify-content:center; gap:6px;">
            <input type="checkbox" class="low-stock-row-checkbox" ${isChecked ? 'checked' : ''} data-name="${escapeHtml(item.name)}" data-unit="${escapeHtml(unitStr)}" data-deficit="${deficitVal}" style="cursor:pointer; width:15px; height:15px;">
            <span style="font-weight:700; color:#b91c1c;">${startIdx + idx + 1}</span>
          </div>
        </td>
        <td style="font-weight:700; color:#1e293b;">${escapeHtml(item.name)}</td>
        <td style="text-align:center; color:#64748b; font-size:0.82rem;">${escapeHtml(unitStr)}</td>
        <td style="text-align:right; font-weight:800; color:#dc2626;">${item.qty.toLocaleString('en-IN')} ${escapeHtml(unitStr)}</td>
        <td style="text-align:right; font-weight:600; color:#475569;">${balanceMTStr}</td>
        <td style="text-align:right; font-weight:700; color:#334155;">${minQtyStr}</td>
        <td style="text-align:right; font-weight:800; color:#dc2626; background:#fef2f2;">${deficitStr}</td>
        <td style="text-align:center;">
          <span class="purchase-tag-pill" style="background:#fee2e2; color:#b91c1c; border-color:#fca5a5; font-size:0.75rem; font-weight:700; padding:2px 8px;">
            ⚠️ Low Stock
          </span>
        </td>
        <td style="text-align:center;">
          <button type="button" class="btn btn-sm btn-place-order-lowstock" data-name="${escapeHtml(item.name)}" data-unit="${escapeHtml(unitStr)}" data-deficit="${deficitVal}" style="background:#fef2f2; color:#dc2626; border:1px solid #fca5a5; padding:5px 12px; font-weight:700; font-size:0.75rem; border-radius:4px; cursor:pointer; display:inline-flex; align-items:center; gap:4px; box-shadow:0 1px 2px rgba(220,38,38,0.1);" title="Place Purchase Order for ${escapeHtml(item.name)}">
            🛒 Place Order
          </button>
        </td>
      </tr>
    `;
  }).join('');

  // Wire row checkbox change events
  tbody.querySelectorAll('.low-stock-row-checkbox').forEach(cb => {
    cb.addEventListener('change', updateSelectedLowStockCount);
  });
  updateSelectedLowStockCount();

  // Wire place order buttons
  tbody.querySelectorAll('.btn-place-order-lowstock').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      const matName = btn.getAttribute('data-name');
      const unit = btn.getAttribute('data-unit') || (typeof getUnitForRawMaterial === 'function' ? getUnitForRawMaterial(matName) : 'Kgs');
      const deficit = btn.getAttribute('data-deficit');

      openAddPOModal([{
        make: '',
        raw_material: matName,
        hsn_code: '',
        item_description: matName,
        qty: deficit ? parseFloat(deficit) : '',
        unit: unit,
        rate: '',
        basic: 0
      }], 'raw_materials');
      showToast(`Preparing Purchase Order for ${matName}...`, 'info');
    });
  });
}

function renderRawMaterialsTable() {
  const tbody = document.getElementById('raw-materials-tbody');
  const countPill = document.getElementById('raw-materials-count-pill');
  if (!tbody) return;

  // Raw materials action column ("Know the rate") is accessible to Admin, Manager, and Purchase department
  const table = tbody.closest('table');
  if (table) {
    const actionTh = table.querySelector('thead tr th:last-child');
    if (actionTh && actionTh.textContent.trim().toUpperCase() === 'ACTION') {
      actionTh.style.display = '';
    }
  }

  let list = materialsData.raw_materials || [];
  const query = (document.getElementById('raw-materials-search')?.value || '').toLowerCase().trim();
  if (query) {
    list = list.filter(item => item.name && item.name.toLowerCase().includes(query));
  }

  if (countPill) countPill.textContent = `${list.length} Items`;

  rawMaterialsCurrentPage = renderGenericPagination({
    containerIds: ['raw-materials-pagination-top', 'raw-materials-pagination-bottom'],
    currentPage: rawMaterialsCurrentPage,
    totalItems: list.length,
    pageSize: PURCHASE_PAGE_SIZE,
    onPageChange: (newPage) => {
      rawMaterialsCurrentPage = newPage;
      renderRawMaterialsTable();
    }
  });

  if (list.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="6" style="text-align:center; padding:32px; color:var(--text-muted);">
          No raw materials match your search criteria.
        </td>
      </tr>`;
    return;
  }

  const startIdx = (rawMaterialsCurrentPage - 1) * PURCHASE_PAGE_SIZE;
  const pagedList = list.slice(startIdx, startIdx + PURCHASE_PAGE_SIZE);

  tbody.innerHTML = pagedList.map((item, idx) => {
    const pUnit = item.purchased_unit || "Kg's";
    const cUnit = item.consumed_unit || (item.name && item.name.toLowerCase().includes('gsm') ? 'Sqmt' : 'Sqmt');
    const dUnit = item.displayed_unit || "Kg's";
    return `
      <tr>
        <td style="font-weight:700; color:var(--text-muted);">${startIdx + idx + 1}</td>
        <td style="font-weight:600; color:var(--text-primary);">${escapeHtml(item.name)}</td>
        <td style="text-align:center;"><span class="unit-badge">${escapeHtml(pUnit)}</span></td>
        <td style="text-align:center;"><span class="unit-badge">${escapeHtml(cUnit)}</span></td>
        <td style="text-align:center;"><span class="unit-badge">${escapeHtml(dUnit)}</span></td>
        <td style="text-align:center;">
          <button class="btn-know-rate" data-name="${escapeHtml(item.name)}" onclick="openKnowRateModal('${escapeHtml(item.name)}')">
            ℹ️ Know the rate
          </button>
        </td>
      </tr>
    `;
  }).join('');
}

function renderConsumableItemsTable() {
  const tbody = document.getElementById('consumable-items-tbody');
  const countPill = document.getElementById('consumables-count-pill');
  if (!tbody) return;

  const previouslyCheckedIds = new Set(
    Array.from(tbody.querySelectorAll('.consumable-row-checkbox:checked')).map(cb => cb.getAttribute('data-id'))
  );

  const showAction = isPurchaseUserRole();
  let list = materialsData.consumable_items || [];
  const query = (document.getElementById('consumable-search')?.value || '').toLowerCase().trim();
  if (query) {
    list = list.filter(item => item.name && item.name.toLowerCase().includes(query));
  }

  if (countPill) countPill.textContent = `${list.length} Items`;

  consumablesCurrentPage = renderGenericPagination({
    containerIds: ['consumables-pagination-top', 'consumables-pagination-bottom'],
    currentPage: consumablesCurrentPage,
    totalItems: list.length,
    pageSize: PURCHASE_PAGE_SIZE,
    onPageChange: (newPage) => {
      consumablesCurrentPage = newPage;
      renderConsumableItemsTable();
    }
  });

  if (list.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="5" style="text-align:center; padding:32px; color:var(--text-muted);">
          No consumable items found.
        </td>
      </tr>`;
    updateSelectedConsumablesCount();
    return;
  }

  const startIdx = (consumablesCurrentPage - 1) * PURCHASE_PAGE_SIZE;
  const pagedList = list.slice(startIdx, startIdx + PURCHASE_PAGE_SIZE);

  tbody.innerHTML = pagedList.map((item, idx) => {
    const isChecked = previouslyCheckedIds.has(String(item.id));
    const uom = item.uom || 'NOS';
    return `
      <tr style="background:#ffffff; border-bottom:1px solid #e2e8f0;">
        <td style="text-align:center;">
          <div style="display:flex; align-items:center; justify-content:center; gap:6px;">
            <input type="checkbox" class="consumable-row-checkbox" ${isChecked ? 'checked' : ''} data-id="${item.id}" data-name="${escapeHtml(item.name)}" data-uom="${escapeHtml(uom)}" style="cursor:pointer; width:15px; height:15px;">
            <span style="font-weight:700; color:#b91c1c;">${startIdx + idx + 1}</span>
          </div>
        </td>
        <td style="font-weight:600; color:var(--text-primary);">${escapeHtml(item.name)}</td>
        <td style="text-align:right; font-weight:700; color:var(--accent);">${item.qty !== undefined ? item.qty : 0}</td>
        <td style="text-align:center;"><span class="unit-badge">${escapeHtml(uom)}</span></td>
        <td style="text-align:center; white-space:nowrap;">
          <div style="display:flex; align-items:center; justify-content:center; gap:6px;">
            <button type="button" class="btn btn-sm btn-place-order-consumable" data-name="${escapeHtml(item.name)}" data-uom="${escapeHtml(uom)}" style="background:#fef2f2; color:#dc2626; border:1px solid #fca5a5; padding:4px 10px; font-weight:700; font-size:0.75rem; border-radius:4px; cursor:pointer; display:inline-flex; align-items:center; gap:4px; box-shadow:0 1px 2px rgba(220,38,38,0.1);" title="Place Purchase Order for ${escapeHtml(item.name)}">
              🛒 Place Order
            </button>
            ${showAction ? `
            <button class="btn-update-item" data-category="consumable_items" data-id="${item.id}" onclick="openUpdateMaterialModal('consumable_items', ${item.id})" style="padding:4px 8px; font-size:0.75rem;" title="Edit item details">
              ✏️
            </button>` : ''}
          </div>
        </td>
      </tr>
    `;
  }).join('');

  // Wire row checkbox change events
  tbody.querySelectorAll('.consumable-row-checkbox').forEach(cb => {
    cb.addEventListener('change', updateSelectedConsumablesCount);
  });
  updateSelectedConsumablesCount();

  // Wire place order buttons
  tbody.querySelectorAll('.btn-place-order-consumable').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      const matName = btn.getAttribute('data-name');
      const uom = btn.getAttribute('data-uom') || 'NOS';
      openAddPOModal([{
        make: '',
        raw_material: matName,
        hsn_code: '',
        item_description: matName,
        qty: '',
        unit: uom,
        rate: '',
        basic: 0
      }], 'consumable_items');
      showToast(`Preparing Purchase Order for ${matName}...`, 'info');
    });
  });
}

function renderElectricMaterialsTable() {
  const tbody = document.getElementById('electric-materials-tbody');
  const countPill = document.getElementById('electric-materials-count-pill');
  if (!tbody) return;

  const previouslyCheckedIds = new Set(
    Array.from(tbody.querySelectorAll('.electric-row-checkbox:checked')).map(cb => cb.getAttribute('data-id'))
  );

  const showAction = isPurchaseUserRole();
  let list = materialsData.electric_materials || [];
  const query = (document.getElementById('electric-materials-search')?.value || '').toLowerCase().trim();

  if (query) {
    list = list.filter(item => item.name && item.name.toLowerCase().includes(query));
  }

  if (countPill) countPill.textContent = `${list.length} Items`;

  electricCurrentPage = renderGenericPagination({
    containerIds: ['electric-pagination-top', 'electric-pagination-bottom'],
    currentPage: electricCurrentPage,
    totalItems: list.length,
    pageSize: PURCHASE_PAGE_SIZE,
    onPageChange: (newPage) => {
      electricCurrentPage = newPage;
      renderElectricMaterialsTable();
    }
  });

  if (list.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="5" style="text-align:center; padding:32px; color:var(--text-muted);">
          No electric material items found.
        </td>
      </tr>`;
    updateSelectedElectricCount();
    return;
  }

  const startIdx = (electricCurrentPage - 1) * PURCHASE_PAGE_SIZE;
  const pagedList = list.slice(startIdx, startIdx + PURCHASE_PAGE_SIZE);

  tbody.innerHTML = pagedList.map((item, idx) => {
    const isChecked = previouslyCheckedIds.has(String(item.id));
    const uom = item.uom || 'NOS';
    return `
      <tr style="background:#ffffff; border-bottom:1px solid #e2e8f0;">
        <td style="text-align:center;">
          <div style="display:flex; align-items:center; justify-content:center; gap:6px;">
            <input type="checkbox" class="electric-row-checkbox" ${isChecked ? 'checked' : ''} data-id="${item.id}" data-name="${escapeHtml(item.name)}" data-uom="${escapeHtml(uom)}" style="cursor:pointer; width:15px; height:15px;">
            <span style="font-weight:700; color:#b91c1c;">${startIdx + idx + 1}</span>
          </div>
        </td>
        <td style="font-weight:600; color:var(--text-primary);">${escapeHtml(item.name)}</td>
        <td style="text-align:right; font-weight:700; color:var(--accent);">${item.qty !== undefined ? item.qty : 0}</td>
        <td style="text-align:center;"><span class="unit-badge">${escapeHtml(uom)}</span></td>
        <td style="text-align:center; white-space:nowrap;">
          <div style="display:flex; align-items:center; justify-content:center; gap:6px;">
            <button type="button" class="btn btn-sm btn-place-order-electric" data-name="${escapeHtml(item.name)}" data-uom="${escapeHtml(uom)}" style="background:#fef2f2; color:#dc2626; border:1px solid #fca5a5; padding:4px 10px; font-weight:700; font-size:0.75rem; border-radius:4px; cursor:pointer; display:inline-flex; align-items:center; gap:4px; box-shadow:0 1px 2px rgba(220,38,38,0.1);" title="Place Purchase Order for ${escapeHtml(item.name)}">
              🛒 Place Order
            </button>
            ${showAction ? `
            <button class="btn-update-item" data-category="electric_materials" data-id="${item.id}" onclick="openUpdateMaterialModal('electric_materials', ${item.id})" style="padding:4px 8px; font-size:0.75rem;" title="Edit item details">
              ✏️
            </button>` : ''}
          </div>
        </td>
      </tr>
    `;
  }).join('');

  // Wire row checkbox change events
  tbody.querySelectorAll('.electric-row-checkbox').forEach(cb => {
    cb.addEventListener('change', updateSelectedElectricCount);
  });
  updateSelectedElectricCount();

  // Wire place order buttons
  tbody.querySelectorAll('.btn-place-order-electric').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      const matName = btn.getAttribute('data-name');
      const uom = btn.getAttribute('data-uom') || 'NOS';
      openAddPOModal([{
        make: '',
        raw_material: matName,
        hsn_code: '',
        item_description: matName,
        qty: '',
        unit: uom,
        rate: '',
        basic: 0
      }], 'electric_materials');
      showToast(`Preparing Purchase Order for ${matName}...`, 'info');
    });
  });
}

function renderToolsTable() {
  const tbody = document.getElementById('tools-tbody');
  const countPill = document.getElementById('tools-count-pill');
  if (!tbody) return;

  const previouslyCheckedIds = new Set(
    Array.from(tbody.querySelectorAll('.tool-row-checkbox:checked')).map(cb => cb.getAttribute('data-id'))
  );

  const showAction = isPurchaseUserRole();
  let list = materialsData.tools || [];
  const query = (document.getElementById('tools-search')?.value || '').toLowerCase().trim();

  if (query) {
    list = list.filter(item => item.name && item.name.toLowerCase().includes(query));
  }

  if (countPill) countPill.textContent = `${list.length} Items`;

  toolsCurrentPage = renderGenericPagination({
    containerIds: ['tools-pagination-top', 'tools-pagination-bottom'],
    currentPage: toolsCurrentPage,
    totalItems: list.length,
    pageSize: PURCHASE_PAGE_SIZE,
    onPageChange: (newPage) => {
      toolsCurrentPage = newPage;
      renderToolsTable();
    }
  });

  if (list.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="5" style="text-align:center; padding:32px; color:var(--text-muted);">
          No tool items found.
        </td>
      </tr>`;
    updateSelectedToolsCount();
    return;
  }

  const startIdx = (toolsCurrentPage - 1) * PURCHASE_PAGE_SIZE;
  const pagedList = list.slice(startIdx, startIdx + PURCHASE_PAGE_SIZE);

  tbody.innerHTML = pagedList.map((item, idx) => {
    const isChecked = previouslyCheckedIds.has(String(item.id));
    const uom = item.uom || 'NOS';
    return `
      <tr style="background:#ffffff; border-bottom:1px solid #e2e8f0;">
        <td style="text-align:center;">
          <div style="display:flex; align-items:center; justify-content:center; gap:6px;">
            <input type="checkbox" class="tool-row-checkbox" ${isChecked ? 'checked' : ''} data-id="${item.id}" data-name="${escapeHtml(item.name)}" data-uom="${escapeHtml(uom)}" style="cursor:pointer; width:15px; height:15px;">
            <span style="font-weight:700; color:#b91c1c;">${startIdx + idx + 1}</span>
          </div>
        </td>
        <td style="font-weight:600; color:var(--text-primary);">${escapeHtml(item.name)}</td>
        <td style="text-align:right; font-weight:700; color:var(--accent);">${item.qty !== undefined ? item.qty : 0}</td>
        <td style="text-align:center;"><span class="unit-badge">${escapeHtml(uom)}</span></td>
        <td style="text-align:center; white-space:nowrap;">
          <div style="display:flex; align-items:center; justify-content:center; gap:6px;">
            <button type="button" class="btn btn-sm btn-place-order-tool" data-name="${escapeHtml(item.name)}" data-uom="${escapeHtml(uom)}" style="background:#fef2f2; color:#dc2626; border:1px solid #fca5a5; padding:4px 10px; font-weight:700; font-size:0.75rem; border-radius:4px; cursor:pointer; display:inline-flex; align-items:center; gap:4px; box-shadow:0 1px 2px rgba(220,38,38,0.1);" title="Place Purchase Order for ${escapeHtml(item.name)}">
              🛒 Place Order
            </button>
            ${showAction ? `
            <button class="btn-update-item" data-category="tools" data-id="${item.id}" onclick="openUpdateMaterialModal('tools', ${item.id})" style="padding:4px 8px; font-size:0.75rem;" title="Edit item details">
              ✏️
            </button>` : ''}
          </div>
        </td>
      </tr>
    `;
  }).join('');

  // Wire row checkbox change events
  tbody.querySelectorAll('.tool-row-checkbox').forEach(cb => {
    cb.addEventListener('change', updateSelectedToolsCount);
  });
  updateSelectedToolsCount();

  // Wire place order buttons
  tbody.querySelectorAll('.btn-place-order-tool').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      const matName = btn.getAttribute('data-name');
      const uom = btn.getAttribute('data-uom') || 'NOS';
      openAddPOModal([{
        make: '',
        raw_material: matName,
        hsn_code: '',
        item_description: matName,
        qty: '',
        unit: uom,
        rate: '',
        basic: 0
      }], 'tools');
      showToast(`Preparing Purchase Order for ${matName}...`, 'info');
    });
  });
}

function handleKnowRate(materialName) {
  showToast(`ℹ️ "Know the rate" feature for "${materialName}" will be configured soon.`, 'info');
}

function openUpdateMaterialModal(category, itemId) {
  const list = materialsData[category] || [];
  const item = list.find(i => String(i.id) === String(itemId));
  if (!item) {
    showToast('Material item not found', 'error');
    return;
  }

  const categoryEl = document.getElementById('update-material-category');
  const idEl = document.getElementById('update-material-id');
  const nameEl = document.getElementById('update-material-name');
  const qtyEl = document.getElementById('update-material-qty');
  const uomSelect = document.getElementById('update-material-uom');
  const titleEl = document.getElementById('update-material-modal-title');
  const modal = document.getElementById('modal-update-material');

  if (categoryEl) categoryEl.value = category;
  if (idEl) idEl.value = itemId;
  if (nameEl) nameEl.value = item.name || '';
  if (qtyEl) qtyEl.value = item.qty !== undefined ? item.qty : 0;
  if (titleEl) titleEl.textContent = `Edit Material: ${item.name}`;

  if (uomSelect) {
    uomSelect.innerHTML = '';
    const allUnits = getAllSystemUnits();
    const itemUom = item.uom || item.displayed_unit || item.purchased_unit || 'NOS';
    
    if (!allUnits.some(u => u.toLowerCase() === String(itemUom).toLowerCase())) {
      allUnits.push(itemUom);
      allUnits.sort((a, b) => a.localeCompare(b));
    }

    allUnits.forEach(u => {
      const opt = document.createElement('option');
      opt.value = u;
      opt.textContent = u;
      uomSelect.appendChild(opt);
    });

    const matchOpt = Array.from(uomSelect.options).find(o => o.value.toLowerCase() === String(itemUom).toLowerCase());
    if (matchOpt) {
      uomSelect.value = matchOpt.value;
    } else {
      uomSelect.value = itemUom;
    }
  }

  if (modal) {
    modal.classList.remove('hidden');
  }
}

async function saveMaterialUpdate() {
  const category = document.getElementById('update-material-category')?.value;
  const id = document.getElementById('update-material-id')?.value;
  const qtyRaw = document.getElementById('update-material-qty')?.value;
  const uom = document.getElementById('update-material-uom')?.value || 'NOS';

  if (!category || !id) return;

  const qty = parseFloat(qtyRaw);
  if (isNaN(qty) || qty < 0) {
    showToast('Please enter a valid non-negative quantity', 'warning');
    return;
  }

  try {
    const res = await apiFetch(`/purchase/materials/${category}/${id}?branch=${currentBranch}`, {
      method: 'PUT',
      body: JSON.stringify({ qty, uom, branch: currentBranch })
    });

    if (res && res.ok) {
      const data = await res.json();
      if (data && data.success) {
        // Update local memory state immediately
        const list = materialsData[category] || [];
        const item = list.find(i => String(i.id) === String(id));
        if (item) {
          item.qty = qty;
          item.uom = uom;
          if (category === 'raw_materials') {
            item.displayed_unit = uom;
          }
        }
        renderAllMaterialsTables();
        const modal = document.getElementById('modal-update-material');
        if (modal) modal.classList.add('hidden');
        showToast(`Updated "${item ? item.name : 'Item'}" stock to ${qty} ${uom}`, 'success');
        return;
      }
    }
    showToast('Failed to update material item', 'error');
  } catch (err) {
    console.error('Error saving material update:', err);
    showToast('Failed to save material update: ' + err.message, 'error');
  }
}

function openAddMaterialModal(category) {
  if (!isPurchaseUserRole()) {
    showToast('Only Purchase Department can add new materials. Admin and Manager have view-only access.', 'warning');
    return;
  }

  const modal = document.getElementById('modal-add-material');
  if (!modal) return;

  const categoryInput = document.getElementById('add-material-category');
  const modalTitle = document.getElementById('add-material-modal-title');
  const modalIcon = document.getElementById('add-material-modal-icon');
  const nameLabel = document.getElementById('add-material-name-label');
  const nameInput = document.getElementById('add-material-name');
  const rawFields = document.getElementById('add-raw-material-fields');
  const standardFields = document.getElementById('add-standard-material-fields');

  const rawPurchased = document.getElementById('add-raw-purchased-unit');
  const rawConsumed = document.getElementById('add-raw-consumed-unit');
  const rawDisplayed = document.getElementById('add-raw-displayed-unit');
  const stdQty = document.getElementById('add-material-qty');
  const stdUom = document.getElementById('add-material-uom');

  if (categoryInput) categoryInput.value = category;
  if (nameInput) {
    nameInput.value = '';
  }
  if (stdQty) stdQty.value = '0';

  const allUnits = getAllSystemUnits();

  function populateUnitSelect(selectEl, defaultVal) {
    if (!selectEl) return;
    selectEl.innerHTML = '';
    allUnits.forEach(u => {
      const opt = document.createElement('option');
      opt.value = u;
      opt.textContent = u;
      if (u.toLowerCase() === defaultVal.toLowerCase()) opt.selected = true;
      selectEl.appendChild(opt);
    });
  }

  const categoryConfig = {
    raw_materials: {
      title: 'Add New Raw Material',
      icon: '📥',
      label: 'Raw Material Name / Specification *',
      placeholder: 'e.g. 120gsm 28G or SS 14G'
    },
    consumable_items: {
      title: 'Add New Consumable Item',
      icon: '🧰',
      label: 'Consumable Item Description *',
      placeholder: 'e.g. Drilling Bit (14MM) or Cutting Wheel 4"'
    },
    electric_materials: {
      title: 'Add New Electrical Material',
      icon: '⚡',
      label: 'Electrical Item Description *',
      placeholder: 'e.g. 2.5 Sqmm Copper Wire (Red) or 32A MCB'
    },
    tools: {
      title: 'Add New Tool',
      icon: '🛠️',
      label: 'Tool Description / Asset Name *',
      placeholder: 'e.g. Heavy Duty Spanner 19mm or Rivet Gun'
    }
  };

  const config = categoryConfig[category] || categoryConfig.raw_materials;
  if (modalTitle) modalTitle.textContent = config.title;
  if (modalIcon) modalIcon.textContent = config.icon;
  if (nameLabel) nameLabel.textContent = config.label;
  if (nameInput) nameInput.placeholder = config.placeholder;

  if (category === 'raw_materials') {
    if (rawFields) rawFields.classList.remove('hidden');
    if (standardFields) standardFields.classList.add('hidden');
    populateUnitSelect(rawPurchased, "Kg's");
    populateUnitSelect(rawConsumed, 'Sqmt');
    populateUnitSelect(rawDisplayed, "Kg's");
  } else {
    if (rawFields) rawFields.classList.add('hidden');
    if (standardFields) standardFields.classList.remove('hidden');
    populateUnitSelect(stdUom, 'NOS');
  }

  modal.classList.remove('hidden');
  setTimeout(() => nameInput?.focus(), 50);
}

async function saveAddMaterial() {
  const category = document.getElementById('add-material-category')?.value;
  const nameInput = document.getElementById('add-material-name');
  const name = nameInput ? nameInput.value.trim() : '';

  if (!category) return;
  if (!name) {
    showToast('Please enter a material name or description', 'warning');
    nameInput?.focus();
    return;
  }

  // Check if item already exists locally
  const currentList = materialsData[category] || [];
  if (currentList.some(item => item.name && item.name.toLowerCase() === name.toLowerCase())) {
    showToast(`An item named "${name}" already exists in this category`, 'warning');
    return;
  }

  let payload = { name, branch: currentBranch };

  if (category === 'raw_materials') {
    payload.purchased_unit = document.getElementById('add-raw-purchased-unit')?.value || "Kg's";
    payload.consumed_unit = document.getElementById('add-raw-consumed-unit')?.value || "Sqmt";
    payload.displayed_unit = document.getElementById('add-raw-displayed-unit')?.value || "Kg's";
  } else {
    const qtyVal = parseFloat(document.getElementById('add-material-qty')?.value);
    payload.qty = isNaN(qtyVal) || qtyVal < 0 ? 0 : qtyVal;
    payload.uom = document.getElementById('add-material-uom')?.value || 'NOS';
  }

  try {
    const res = await apiFetch(`/purchase/materials/${category}?branch=${currentBranch}`, {
      method: 'POST',
      body: JSON.stringify(payload)
    });

    if (res && res.ok) {
      const data = await res.json();
      if (data && data.success && data.item) {
        if (!materialsData[category]) materialsData[category] = [];
        const existingIdx = materialsData[category].findIndex(i => i.id === data.item.id || (i.name && i.name.toLowerCase() === data.item.name.toLowerCase()));
        if (existingIdx >= 0) {
          materialsData[category][existingIdx] = data.item;
        } else {
          materialsData[category].push(data.item);
        }

        if (category === 'raw_materials') {
          if (!customRawMaterials.includes(name)) {
            customRawMaterials.push(name);
            localStorage.setItem('custom_raw_materials_list', JSON.stringify(customRawMaterials));
          }
        }

        populateRawMaterialDropdowns();
        populateMakeDropdowns();
        populateSupplierDropdowns();
        renderAllMaterialsTables();
        if (typeof loadMaterialsData === 'function') {
          loadMaterialsData(true);
        }
        const modal = document.getElementById('modal-add-material');
        if (modal) modal.classList.add('hidden');
        showToast(data.message || `Added "${name}" successfully!`, 'success');
        return;
      }
    }

    const errData = res ? await res.json().catch(() => ({})) : {};
    showToast(errData.error || 'Failed to add material item', 'error');
  } catch (err) {
    console.error('Error adding material item:', err);
    showToast('Failed to add material: ' + err.message, 'error');
  }
}

window.openAddMaterialModal = openAddMaterialModal;
window.saveAddMaterial = saveAddMaterial;

function openKnowRateModal(materialName) {
  const matNameInput = document.getElementById('know-rate-material-name');
  const supplierSelect = document.getElementById('know-rate-supplier-select');
  const emailInput = document.getElementById('know-rate-supplier-email');
  const modal = document.getElementById('modal-know-rate');

  if (matNameInput) matNameInput.value = materialName || '';
  if (emailInput) emailInput.value = '';

  if (supplierSelect) {
    supplierSelect.innerHTML = '<option value="">Select Supplier...</option>';
    const supplierSet = new Set();
    if (typeof PREDEFINED_SUPPLIERS !== 'undefined' && Array.isArray(PREDEFINED_SUPPLIERS)) {
      PREDEFINED_SUPPLIERS.forEach(s => supplierSet.add(s));
    }
    if (typeof customSuppliers !== 'undefined' && Array.isArray(customSuppliers)) {
      customSuppliers.forEach(s => supplierSet.add(s));
    }
    if (typeof currentPOEntries !== 'undefined' && Array.isArray(currentPOEntries)) {
      currentPOEntries.forEach(item => {
        if (item.supplier && item.supplier.trim() && item.supplier !== '—') {
          supplierSet.add(item.supplier.trim());
        }
      });
    }
    if (typeof currentIGREntries !== 'undefined' && Array.isArray(currentIGREntries)) {
      currentIGREntries.forEach(item => {
        if (item.supplier_name && item.supplier_name.trim() && item.supplier_name !== '—') {
          supplierSet.add(item.supplier_name.trim());
        }
      });
    }
    const suppliers = Array.from(supplierSet).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
    suppliers.forEach(s => {
      const opt = document.createElement('option');
      opt.value = s;
      opt.textContent = s;
      supplierSelect.appendChild(opt);
    });
  }

  updateKnowRateMessageDraft();

  if (modal) {
    modal.classList.remove('hidden');
  }
}

function updateKnowRateMessageDraft() {
  const matName = document.getElementById('know-rate-material-name')?.value || 'Raw Material';
  const supplierName = document.getElementById('know-rate-supplier-select')?.value || 'Supplier';
  const msgTextarea = document.getElementById('know-rate-message');

  if (msgTextarea) {
    msgTextarea.value = `Dear ${supplierName && supplierName !== 'Supplier' ? supplierName : 'Sir/Madam'},\n\nWe would like to inquire about the current market rate, availability, and lead time for the raw material item: "${matName}".\n\nPlease reply with your official quotation at your earliest convenience.\n\nThank you,\nCamDuct KNND Purchase Department`;
  }
}

function handleKnowRate(materialName) {
  openKnowRateModal(materialName);
}

function saveLocalRateEnquiry(data) {
  try {
    const u = currentUser || (typeof getAuthUser === 'function' ? getAuthUser() : null);
    const userRole = u ? (u.role || 'purchase').toLowerCase() : 'purchase';
    const userId = u ? (u.id || u.username || 1) : 1;
    const userName = u ? (u.full_name || u.username || 'User') : 'User';

    const localList = JSON.parse(localStorage.getItem('local_rate_enquiries') || '[]');
    const record = {
      id: 'local_' + Date.now(),
      material_name: String(data.material_name).trim(),
      supplier_name: String(data.supplier_name).trim(),
      supplier_email: String(data.supplier_email || '').trim(),
      message: String(data.message).trim(),
      sent_by_role: userRole,
      sent_by_user_id: userId,
      sent_by_user_name: userName,
      created_at: new Date().toISOString()
    };
    localList.unshift(record);
    localStorage.setItem('local_rate_enquiries', JSON.stringify(localList));
  } catch (e) {
    console.error('Error saving local rate enquiry:', e);
  }
}

async function sendKnowRateEnquiry() {
  const materialName = document.getElementById('know-rate-material-name')?.value || 'Raw Material';
  const supplierName = document.getElementById('know-rate-supplier-select')?.value;
  const supplierEmail = document.getElementById('know-rate-supplier-email')?.value?.trim();
  const message = document.getElementById('know-rate-message')?.value?.trim();

  if (!supplierName) {
    showToast('Please choose a supplier from the dropdown', 'warning');
    return;
  }

  if (!supplierEmail) {
    showToast('Please enter the supplier email ID', 'warning');
    return;
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(supplierEmail)) {
    showToast('Please enter a valid supplier email address', 'warning');
    return;
  }

  if (!message) {
    showToast('Please enter an enquiry message', 'warning');
    return;
  }

  try {
    const res = await apiFetch(`/purchase/materials/enquiry?branch=${currentBranch}`, {
      method: 'POST',
      body: JSON.stringify({
        material_name: materialName,
        supplier_name: supplierName,
        supplier_email: supplierEmail,
        message: message,
        branch: currentBranch
      })
    });

    if (res && res.ok) {
      const data = await res.json();
      if (data && data.success) {
        const modal = document.getElementById('modal-know-rate');
        if (modal) modal.classList.add('hidden');
        showToast(`✉️ Rate enquiry for "${materialName}" sent to ${supplierName} (${supplierEmail}) successfully!`, 'success');
        return;
      }
    }
  } catch (err) {
    console.warn('Backend server response error, storing enquiry locally:', err);
  }

  // Fallback to local storage ONLY if backend request failed
  saveLocalRateEnquiry({
    material_name: materialName,
    supplier_name: supplierName,
    supplier_email: supplierEmail,
    message: message
  });

  const modal = document.getElementById('modal-know-rate');
  if (modal) modal.classList.add('hidden');
  showToast(`✉️ Rate enquiry for "${materialName}" sent to ${supplierName} (${supplierEmail}) successfully!`, 'success');
}

let activeEnquiryRoleTab = 'myself';

async function openEnquiriesModal(roleTab = 'myself') {
  activeEnquiryRoleTab = roleTab;
  const modal = document.getElementById('modal-view-enquiries');
  const tabsBar = document.getElementById('enquiries-role-tabs-bar');

  if (tabsBar) tabsBar.classList.remove('hidden');
  document.querySelectorAll('#enquiries-role-tabs-bar .enquiry-role-tab-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.enquiryRole === roleTab);
  });

  if (modal) modal.classList.remove('hidden');
  await loadEnquiriesData(activeEnquiryRoleTab);
}

async function loadEnquiriesData(roleFilter = 'myself') {
  const tbody = document.getElementById('enquiries-table-tbody');
  if (!tbody) return;

  tbody.innerHTML = `
    <tr>
      <td colspan="4" style="text-align:center; padding:24px; color:var(--text-muted);">
        ⌛ Loading enquiries...
      </td>
    </tr>`;

  let serverList = null;
  try {
    const queryParam = `?branch=${currentBranch}&role=${roleFilter}&_t=${Date.now()}`;
    const res = await apiFetch(`/purchase/materials/enquiries${queryParam}`);

    if (res && res.ok) {
      serverList = await res.json();
    }
  } catch (err) {
    console.warn('Backend endpoint unavailable, falling back to local data:', err);
  }

  let listToDisplay = [];
  if (Array.isArray(serverList)) {
    listToDisplay = serverList;
  } else {
    const u = currentUser || (typeof getAuthUser === 'function' ? getAuthUser() : null);
    const userRole = u ? (u.role || 'purchase').toLowerCase() : 'purchase';
    const localList = JSON.parse(localStorage.getItem('local_rate_enquiries') || '[]');
    const branchLocal = localList.filter(e => (e.branch || 'maalur').toLowerCase() === currentBranch.toLowerCase());

    if (userRole === 'admin') {
      if (roleFilter === 'myself') {
        listToDisplay = branchLocal.filter(e => e.sent_by_role === 'admin');
      } else if (roleFilter === 'manager') {
        listToDisplay = branchLocal.filter(e => e.sent_by_role === 'manager');
      } else if (roleFilter === 'purchase') {
        listToDisplay = branchLocal.filter(e => e.sent_by_role === 'purchase');
      } else {
        listToDisplay = branchLocal;
      }
    } else if (userRole === 'manager') {
      listToDisplay = branchLocal.filter(e => e.sent_by_role === 'manager');
    } else {
      listToDisplay = branchLocal.filter(e => e.sent_by_role === 'purchase');
    }
  }

  listToDisplay.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  renderEnquiriesTable(listToDisplay);
}

function renderEnquiriesTable(list = []) {
  const tbody = document.getElementById('enquiries-table-tbody');
  if (!tbody) return;

  enquiriesCurrentPage = renderGenericPagination({
    containerIds: ['enquiries-pagination-top', 'enquiries-pagination-bottom'],
    currentPage: enquiriesCurrentPage,
    totalItems: Array.isArray(list) ? list.length : 0,
    pageSize: PURCHASE_PAGE_SIZE,
    onPageChange: (newPage) => {
      enquiriesCurrentPage = newPage;
      renderEnquiriesTable(list);
    }
  });

  if (!Array.isArray(list) || list.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="4" style="text-align:center; padding:32px; color:var(--text-muted);">
          No sent rate enquiries found.
        </td>
      </tr>`;
    return;
  }

  const startIdx = (enquiriesCurrentPage - 1) * PURCHASE_PAGE_SIZE;
  const pagedList = list.slice(startIdx, startIdx + PURCHASE_PAGE_SIZE);

  tbody.innerHTML = pagedList.map((item, idx) => `
    <tr>
      <td style="font-weight:700; color:var(--text-muted);">${startIdx + idx + 1}</td>
      <td style="font-weight:600; color:var(--text-primary);">${escapeHtml(item.material_name || '')}</td>
      <td style="font-weight:600; color:var(--accent);">${escapeHtml(item.supplier_name || '')}</td>
      <td style="font-size:0.85rem; color:var(--text-secondary); white-space:pre-wrap; max-width:320px;">${escapeHtml(item.message || '')}</td>
    </tr>
  `).join('');
}

async function exportMaterialSubTabToExcel(category) {
  if (typeof XLSX === 'undefined') {
    try {
      await new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = '/vendor/xlsx/xlsx.full.min.js';
        s.onload = resolve;
        s.onerror = () => reject(new Error('Failed to load local XLSX'));
        document.head.appendChild(s);
      });
    } catch (e) {
      showToast('Excel export engine is initializing... Please try again in a moment.', 'warning');
      return;
    }
  }

  const categoryNames = {
    raw_materials: 'Raw Materials Inventory',
    consumable_items: 'Consumable Items Inventory',
    electric_materials: 'Electric Materials Inventory',
    tools: 'Tools Inventory'
  };

  const searchInputIds = {
    raw_materials: 'raw-materials-search',
    consumable_items: 'consumable-search',
    electric_materials: 'electric-materials-search',
    tools: 'tools-search'
  };

  let list = (materialsData && materialsData[category]) ? materialsData[category] : [];
  const searchEl = document.getElementById(searchInputIds[category]);
  const query = (searchEl?.value || '').toLowerCase().trim();
  if (query) {
    list = list.filter(item => item.name && item.name.toLowerCase().includes(query));
  }

  if (!list || list.length === 0) {
    showToast(`No material items available to export for ${categoryNames[category] || 'Materials'}.`, 'warning');
    return;
  }

  const wb = XLSX.utils.book_new();

  if (category === 'raw_materials') {
    const headers = ['SL NO', 'RAW MATERIAL NAME'];
    const rows = [headers];
    list.forEach((item, idx) => {
      rows.push([idx + 1, item.name || '']);
    });
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = [{ wch: 10 }, { wch: 45 }];
    XLSX.utils.book_append_sheet(wb, ws, 'Raw Materials');
  } else {
    const headers = ['SI NO', 'DESCRIPTION', 'QTY', 'UOM'];
    const rows = [headers];
    list.forEach((item, idx) => {
      rows.push([
        idx + 1,
        item.name || '',
        item.qty !== undefined ? item.qty : 0,
        item.uom || 'NOS'
      ]);
    });
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = [{ wch: 10 }, { wch: 45 }, { wch: 14 }, { wch: 14 }];
    const sheetName = category.replace('_', ' ').replace(/\b\w/g, c => c.toUpperCase());
    XLSX.utils.book_append_sheet(wb, ws, sheetName);
  }

  const dateStr = new Date().toISOString().split('T')[0];
  const catFileName = category.split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join('_');
  const filename = `${catFileName}_${capitalize(currentBranch)}_${dateStr}.xlsx`;

  XLSX.writeFile(wb, filename);
  showToast(`Downloaded ${categoryNames[category] || 'Materials'} Excel (.xlsx) data (${list.length} items)`, 'success');
}

function numberToIndianWords(amount) {
  const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  function convertHundreds(n) {
    let str = '';
    if (n >= 100) {
      str += ones[Math.floor(n / 100)] + ' Hundred ';
      n %= 100;
    }
    if (n >= 20) {
      str += tens[Math.floor(n / 10)] + ' ';
      n %= 10;
    }
    if (n > 0) {
      str += ones[n] + ' ';
    }
    return str;
  }

  if (!amount || isNaN(amount)) return 'Zero';
  const rupees = Math.floor(amount);
  const paise = Math.round((amount - rupees) * 100);

  let result = '';
  if (rupees >= 10000000) {
    result += convertHundreds(Math.floor(rupees / 10000000)) + 'Crore ';
  }
  if (rupees % 10000000 >= 100000) {
    result += convertHundreds(Math.floor((rupees % 10000000) / 100000)) + 'Lakh ';
  }
  if (rupees % 100000 >= 1000) {
    result += convertHundreds(Math.floor((rupees % 100000) / 1000)) + 'Thousand ';
  }
  if (rupees % 1000 > 0) {
    result += convertHundreds(rupees % 1000);
  }
  if (rupees === 0) result = 'Zero ';

  result = result.trim() + ' Rupees';
  if (paise > 0) {
    result += ' and ' + convertHundreds(paise).trim() + ' Paise';
  }
  return result + ' Only';
}

async function downloadPOPDF(id, mode) {
  // mode: 'approved' (no watermark) | 'rejected' (NOT APPROVED watermark) | 'draft' (DRAFT watermark) | 'view' (preview, no download)
  mode = mode || 'view';
  const item = currentPOEntries.find(x => String(x.id) === String(id));
  if (!item) {
    showToast('PO entry not found', 'error');
    return;
  }

  showToast('Generating Purchase Order PDF...', 'info');

  const poDateFormatted = item.po_date ? formatDate(item.po_date) : formatDate(item.date);
  const deliveryDateFormatted = item.delivery_date ? formatDate(item.delivery_date) : poDateFormatted;
  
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
        make: item.make,
        raw_material: item.raw_material,
        hsn_code: item.hsn_code,
        item_description: item.item_description,
        qty: item.qty,
        unit: item.unit || 'Kgs',
        rate: item.rate,
        basic: item.basic
      }];

  const totalTaxAmt = cgstAmt + sgstAmt + igstAmt;
  const sgstPct = taxableVal > 0 && sgstAmt > 0 ? ((sgstAmt / taxableVal) * 100).toFixed(((sgstAmt / taxableVal) * 100) % 1 === 0 ? 0 : 1) : '9';
  const cgstPct = taxableVal > 0 && cgstAmt > 0 ? ((cgstAmt / taxableVal) * 100).toFixed(((cgstAmt / taxableVal) * 100) % 1 === 0 ? 0 : 1) : '9';
  const igstPct = taxableVal > 0 && igstAmt > 0 ? ((igstAmt / taxableVal) * 100).toFixed(((igstAmt / taxableVal) * 100) % 1 === 0 ? 0 : 1) : '18';
  const totalTaxPct = taxableVal > 0 && totalTaxAmt > 0 ? Math.round((totalTaxAmt / taxableVal) * 100) : 18;

  const formatINR = (val) => Number(val || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const poTableRowsHtml = poItems.map((pItem, pIdx) => {
    const rmName = (pItem.raw_material && pItem.raw_material !== '—') ? pItem.raw_material.trim() : '';
    let descText = (pItem.item_description || '').trim();
    const makeText = (pItem.make && pItem.make !== '—') ? pItem.make.trim() : '';
    const lQty = Number(pItem.qty || 0);
    const lRate = Number(pItem.rate || 0);
    const lBasic = Number(pItem.basic || (lQty * lRate));
    const lUnit = pItem.unit || 'Kgs';
    const lHsn = pItem.hsn_code || '-';

    return `
      <tr style="border-bottom: 1px solid #dee2e6;">
        <td style="text-align:center; padding:9px 6px; font-size:12px; vertical-align:top;">${pIdx + 1}</td>
        <td style="padding:9px 8px; font-size:12px; line-height:1.4; vertical-align:top;">
          ${rmName ? `<div style="font-weight:bold; color:#000; margin-bottom:2px;">${escapeHtml(rmName)}</div>` : ''}
          ${descText && descText.toLowerCase() !== rmName.toLowerCase() ? `<div style="font-weight:normal;">${escapeHtml(descText)}</div>` : ''}
          ${makeText ? `<div style="color:#555; font-size:11px; margin-top:3px;">Make: ${escapeHtml(makeText)}</div>` : ''}
        </td>
        <td style="text-align:center; padding:9px 6px; font-size:12px; vertical-align:top;">${escapeHtml(lHsn)}</td>
        <td style="text-align:center; padding:9px 6px; font-size:12px; line-height:1.3; vertical-align:top;">
          <div>${lQty.toLocaleString('en-IN')}</div>
          <div style="color:#444; font-size:11.5px;">${escapeHtml(lUnit)}</div>
        </td>
        <td style="text-align:right; padding:9px 8px; font-size:12px; vertical-align:top;">₹ ${formatINR(lRate)}</td>
        <td style="text-align:center; padding:9px 6px; font-size:12px; vertical-align:top;">GST @ ${totalTaxPct}%</td>
        <td style="text-align:right; padding:9px 8px; font-size:12px; font-weight:bold; vertical-align:top;">₹ ${formatINR(lBasic)}</td>
      </tr>
    `;
  }).join('');

  const element = document.createElement('div');
  element.style.width = '794px';
  element.style.padding = '0';
  element.style.margin = '0';
  element.style.fontFamily = "Arial, Helvetica, sans-serif";
  element.style.color = "#000000";
  element.style.background = "#ffffff";
  element.style.boxSizing = "border-box";

  element.innerHTML = `
    <style>
      .po-wrapper { font-family: Arial, Helvetica, sans-serif; font-size: 12px; color: #000; line-height: 1.4; width: 794px; box-sizing: border-box; }
      .po-page { width: 794px; min-height: 1115px; height: 1115px; max-height: 1115px; box-sizing: border-box; position: relative; padding: 24px 32px 20px 32px; background: #ffffff; display: flex; flex-direction: column; justify-content: space-between; }
      .po-title-text { font-size: 28px; font-weight: bold; color: #000; margin: 0 0 6px 0; line-height: 1.1; }
      .po-no-box { background: #e9ecef; padding: 8px 12px; font-size: 14.5px; font-weight: bold; color: #000; border-radius: 2px; display: inline-block; min-width: 220px; }
      .card-header-bar { background: #e9ecef; padding: 6px 10px; font-weight: bold; font-size: 13px; color: #000; border-radius: 2px; margin-bottom: 8px; }
      .card-body-text { font-size: 12px; line-height: 1.45; color: #111; word-break: break-word; }
      .po-table { width: 100%; border-collapse: collapse; margin-bottom: 12px; }
      .po-table th { background: transparent; border-top: 1px solid #ced4da; border-bottom: 1px solid #ced4da; padding: 9px 7px; font-size: 12.5px; font-weight: bold; color: #000; }
      .wm-container { position: absolute; top: 0; left: 0; width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; pointer-events: none; z-index: 9999; }
      .wm-container span { font-size: 92px; font-weight: 900; color: rgba(0,0,0,0.11); transform: rotate(-35deg); letter-spacing: 6px; text-transform: uppercase; white-space: nowrap; font-family: Arial, sans-serif; }
      .wm-draft { position: absolute; top: 0; left: 0; width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; pointer-events: none; z-index: 9999; }
      .wm-draft span { font-size: 96px; font-weight: 900; color: rgba(0,0,0,0.11); transform: rotate(-35deg); letter-spacing: 8px; text-transform: uppercase; white-space: nowrap; font-family: Arial Black, Arial, sans-serif; border: 10px solid rgba(0,0,0,0.11); padding: 6px 24px; border-radius: 8px; line-height: 1; }
      .footer-block { width: 100%; border-top: 1px solid #dee2e6; padding-top: 8px; font-size: 10px; color: #333; line-height: 1.4; text-align: center; }
    </style>

    <div class="po-wrapper">
      <!-- PAGE 1 -->
      <div class="po-page">
        ${mode === 'draft'    ? '<div class="wm-draft"><span>DRAFT</span></div>' : ''}
        ${mode === 'rejected' ? '<div class="wm-container"><span>Not Approved</span></div>' : ''}
        
        <div>
          <!-- Header Table -->
          <table style="width:100%; border-collapse:collapse; margin-bottom:14px;">
            <tr>
              <td style="vertical-align:top; width:45%;">
                <div class="po-title-text">Purchase Order</div>
                <div class="po-no-box">
                  ${escapeHtml(item.po_no || 'PO-001')}<br>
                  <span style="font-size:12.5px; font-weight:normal;">Date: ${poDateFormatted}</span>
                </div>
              </td>
              <td style="vertical-align:top; text-align:right; width:55%;">
                <img src="/images/camduct_logo_official.jpg" style="height:78px; max-width:450px; display:inline-block;" />
              </td>
            </tr>
          </table>

          <!-- 3 Box Details -->
          <table style="width:100%; border-collapse:collapse; table-layout:fixed; margin-bottom:14px;">
            <tr>
              <td style="width:33.33%; vertical-align:top; padding:0 10px 0 0;">
                <div class="card-header-bar">Order To</div>
                <div class="card-body-text">
                  <strong style="font-size:12.5px; color:#000;">${escapeHtml(item.supplier || '—')}</strong><br>
                  ${escapeHtml(item.supplier_address || '—').replace(/\n/g, '<br>')}<br><br>
                  <strong>Payment Terms :</strong> ${escapeHtml(item.payment_terms || '—')}<br>
                  <strong>Warehouse :</strong> ${escapeHtml(item.warehouse || 'Camduct Warehouse')}
                </div>
              </td>
              <td style="width:33.33%; vertical-align:top; padding:0 6px;">
                <div class="card-header-bar">Billing Details</div>
                <div class="card-body-text">
                  <strong>Address</strong> ${escapeHtml(item.billing_address || 'Plot No. 94, KIADB Industrial Area, Malur, 3rd phase, Sy No. 72, Nosigere village Kasaba Hobli, MALUR, Karnataka, 563130, India').replace(/\n/g, '<br>')}<br><br>
                  <strong>Name :</strong> ${escapeHtml(item.billing_name || 'Deepak KV')}<br>
                  <strong>Mobile :</strong> ${escapeHtml(item.billing_mobile || '9845013267')}
                </div>
              </td>
              <td style="width:33.33%; vertical-align:top; padding:0 0 0 10px;">
                <div class="card-header-bar">Delivery Details</div>
                <div class="card-body-text">
                  <strong>Address</strong> ${escapeHtml(item.delivery_address || 'Plot No. 94, KIADB Industrial Area, Malur, 3rd phase, Sy No. 72, Nosigere village Kasaba Hobli, MALUR, Karnataka, 563130, India').replace(/\n/g, '<br>')}<br><br>
                  <strong>Contact Name :</strong> ${escapeHtml(item.delivery_name || 'NAVEEN KUMAR S')}<br>
                  <strong>Mobile :</strong> ${escapeHtml(item.delivery_mobile || '9845595113')}<br>
                  <strong>Delivery Date :</strong> ${deliveryDateFormatted}
                </div>
              </td>
            </tr>
          </table>

          <!-- Kind Attn -->
          <div style="font-size:13px; font-weight:bold; margin:14px 0 12px 0; color:#000;">
            Kind Attn : ${escapeHtml(item.kind_attn || 'Mr. Ankush / 9066861960')}
          </div>

          <!-- Line Items Table -->
          <table class="po-table">
            <thead>
              <tr>
                <th style="width:8%; text-align:center;">Item Code</th>
                <th style="width:40%; text-align:left;">Description</th>
                <th style="width:10%; text-align:center;">HSN Code</th>
                <th style="width:10%; text-align:center;">Qty</th>
                <th style="width:10%; text-align:right;">Rate</th>
                <th style="width:10%; text-align:center;">Tax</th>
                <th style="width:12%; text-align:right;">Amount</th>
              </tr>
            </thead>
            <tbody>
              ${poTableRowsHtml}
            </tbody>
          </table>

          <!-- Summary Table -->
          <div style="width:100%; margin-bottom:12px; overflow:hidden;">
            <table style="width:400px; float:right; border-collapse:collapse; font-size:12px;">
              <tr>
                <td style="padding:5px 8px; color:#222; text-align:left; width:62%;">Total Amount</td>
                <td style="padding:5px 8px; font-weight:bold; color:#000; text-align:right; width:38%;">₹ ${formatINR(basicAmt)}</td>
              </tr>
              <tr>
                <td style="padding:5px 8px; color:#222; text-align:left;">Transportation charges - Extra at actuals</td>
                <td style="padding:5px 8px; font-weight:bold; color:#000; text-align:right;">₹ ${formatINR(transAmt)}</td>
              </tr>
              ${sgstAmt > 0 ? `
              <tr>
                <td style="padding:5px 8px; color:#222; text-align:left;">Input State Tax @ ${sgstPct}% on ₹ ${formatINR(taxableVal)}</td>
                <td style="padding:5px 8px; font-weight:bold; color:#000; text-align:right;">₹ ${formatINR(sgstAmt)}</td>
              </tr>` : ''}
              ${cgstAmt > 0 ? `
              <tr>
                <td style="padding:5px 8px; color:#222; text-align:left;">Input Central Tax @ ${cgstPct}% on ₹ ${formatINR(taxableVal)}</td>
                <td style="padding:5px 8px; font-weight:bold; color:#000; text-align:right;">₹ ${formatINR(cgstAmt)}</td>
              </tr>` : ''}
              ${igstAmt > 0 ? `
              <tr>
                <td style="padding:5px 8px; color:#222; text-align:left;">Input Integrated Tax @ ${igstPct}% on ₹ ${formatINR(taxableVal)}</td>
                <td style="padding:5px 8px; font-weight:bold; color:#000; text-align:right;">₹ ${formatINR(igstAmt)}</td>
              </tr>` : ''}
              <tr>
                <td style="padding:5px 8px; color:#222; text-align:left;">Round off</td>
                <td style="padding:5px 8px; font-weight:bold; color:#000; text-align:right;">₹ ${formatINR(roundOffAmt)}</td>
              </tr>
              <tr style="background:#e9ecef;">
                <td style="font-weight:bold; font-size:13.5px; padding:8px 10px; text-align:right; background:#e9ecef;">GRAND TOTAL</td>
                <td style="font-weight:bold; font-size:14px; padding:8px 10px; text-align:right; background:#e9ecef;">₹ ${formatINR(grandTotal)}</td>
              </tr>
            </table>
            <div style="clear:both;"></div>
          </div>

          <!-- Total in Words -->
          <div style="background:#e9ecef; padding:9px 12px; font-size:12.5px; font-weight:bold; margin-bottom:12px; border-radius:2px;">
            Final Total in words : ${words}
          </div>

          <div style="font-size:12px; margin-bottom:14px;">
            <strong>Notes:</strong> ${escapeHtml(item.remarks || '')}
          </div>
        </div>

        <!-- Page 1 Footer -->
        <div class="footer-block">
          <div style="margin-bottom:2px;">🌐 www.camduct.in</div>
          Plot No. 94, KIADB Industrial Area, Malur, 3rd phase, Sy No. 72, Nosigere village Kasaba Hobli,, MALUR, Karnataka, 563130.<br>
          <table style="width:100%; border-collapse:collapse; margin-top:3px;">
            <tr>
              <td style="width:20%;"></td>
              <td style="width:60%; text-align:center; font-size:10px;">GSTIN: 29AACCC6025E2ZW, CIN No: U28999KA2005PTC036503</td>
              <td style="width:20%; text-align:right; font-size:10px; color:#555; white-space:nowrap;">Page 1 of 2</td>
            </tr>
          </table>
        </div>
      </div>

      <!-- EXPLICIT HTML2PDF PAGE BREAK -->
      <div class="html2pdf__page-break" style="page-break-before: always; height: 0; line-height: 0; clear: both;"></div>

      <!-- PAGE 2 -->
      <div class="po-page">
        ${mode === 'draft'    ? '<div class="wm-draft"><span>DRAFT</span></div>' : ''}
        ${mode === 'rejected' ? '<div class="wm-container"><span>Not Approved</span></div>' : ''}
        
        <div>
          <div style="border-bottom:1px solid #adb5bd; padding-bottom:8px; margin-bottom:16px; font-size:17px; font-weight:bold;">
            Purchase Order - ${escapeHtml(item.po_no || 'PO-001')}
          </div>

          <div style="margin-bottom:16px; font-size:12.5px;">
            <strong style="font-size:13.5px;">Remarks:</strong>
            <ol style="margin:6px 0 10px 20px; padding:0; line-height:1.5;">
              <li>Please submit 3 Copies of Invoice to our office. ( 1 Original + 2 Copy)</li>
              <li>Please provide Test Certificate 1 Copy to site along with material and 1 Copy to office with invoice.</li>
            </ol>
          </div>

          <div style="background:#e9ecef; padding:8px 12px; font-weight:bold; font-size:13.5px; border-radius:2px; margin-bottom:12px;">
            Terms and Conditions
          </div>

          <ol style="font-size:11px; line-height:1.55; padding-left:20px; margin:0 0 16px 0; text-align:justify; color:#111;">
            <li style="margin-bottom:5px;">This order should be acknowledged immediately and the delivery period should be confirmed. Our order reference No. and date should be mentioned in all future correspondence pertaining to this case.</li>
            <li style="margin-bottom:5px;">While dispatching material ordered our Purchase Order Number Prefix letter must be visibly marked on packages.</li>
            <li style="margin-bottom:5px;">All dispatch advices must be sent with packing particulars giving full details of the material and our order reference etc., IN TRIPLICATE copies of which one is to be kept in the packing case and the other two copies to us with your bill etc., This is very essential to connect the order and to check-up contents for acceptance of the supplies.</li>
            <li style="margin-bottom:5px;">All consignment by rail or by lorry should be addressed to our company and not to self unless otherwise stated by our order in writing. Any dispatches made contrary to this, resulting in incurring extra charges in taking delivery of the consignment at actuals, will be debited to your account.</li>
            <li style="margin-bottom:5px;">While dispatching the consignment by lorry you have to give a delivery challan and invoice mentioning Your as well as our CIN, GSTIN & IEC No. to avoid detention of the consignment and imposing of penalty by Sales Tax Authorities at check posts for want of such information.</li>
            <li style="margin-bottom:5px;">Part supplies are not accepted by our customers and hence please see that the supplies are effected in full as per order within the accepted delivery period. Otherwise payment cannot be obtained by us from our customers till receipt of balance materials and in turn we cannot effect payment of your bills.</li>
            <li style="margin-bottom:5px;">Price at which order has been placed with you should be firm throughout the contract period as no enhancement or revision in the price will be acceptable by us. Terms are F.O.R. destination or as per our instruction given in writing.</li>
            <li style="margin-bottom:5px;">Your bill duly signed should be sent in triplicate along with dispatch documents direct to us for effecting payment within 30 days from the date of receipt of the material in full and should condition. Drafts drawn on us will not be honored nor V.P.P. accepted unless otherwise agreed to by us in writing in advance.</li>
            <li style="margin-bottom:5px;">Consignment shall be insured by you unless otherwise agreed to by us in writing if so, immediately after dispatch you have to send us a brief telegram/fax with all particulars R.R./PWD or L.R. to enable us to insure the consignment with our underwriters or with our customer's insurance companies. If this is not followed or overlooked it will be considered as the goods have dispatched at your risk and responsibility and loss if any will be debited to your account.</li>
            <li style="margin-bottom:5px;">Goods should be dispatched within the time stipulated by us in our order and /or in your order. Acceptance, otherwise we are at liberty to cancel the order and Purchase the material in the open market at your risk and responsibility.</li>
            <li style="margin-bottom:5px;">In the case of Government orders the actual penalty and or liquidated damages as applicable shall be debited to your account. Disputes if any will be Bangalore Jurisdiction.</li>
            <li style="margin-bottom:5px;">INSPECTION: All goods have to be tested and inspected by your responsible officer and test chart/certificate should be sent to us giving full particulars and the accuracy up to which tested in the case of graded matchings. All machines/materials have to be tested separately and a test chart issued by the A.I.O., of D.G.S. & D. Inspection Department, New Delhi (wherever applicable) should be sent to us with your Bill, without which the machine or the goods will not be accepted by our customers. All the supplied is/are to be guaranteed for 12 months from the date of supply by you for the satisfactory performance of the same.</li>
          </ol>

          <div style="border:1px solid #444; padding:8px; text-align:center; font-size:12px; font-weight:bold; margin:14px 0 16px 0;">
            This is system generated document, signature not required
          </div>
        </div>

        <!-- Page 2 Footer -->
        <div class="footer-block">
          <div style="margin-bottom:2px;">🌐 www.camduct.in</div>
          Plot No. 94, KIADB Industrial Area, Malur, 3rd phase, Sy No. 72, Nosigere village Kasaba Hobli,, MALUR, Karnataka, 563130.<br>
          <table style="width:100%; border-collapse:collapse; margin-top:3px;">
            <tr>
              <td style="width:20%;"></td>
              <td style="width:60%; text-align:center; font-size:10px;">GSTIN: 29AACCC6025E2ZW, CIN No: U28999KA2005PTC036503</td>
              <td style="width:20%; text-align:right; font-size:10px; color:#555; white-space:nowrap;">Page 2 of 2</td>
            </tr>
          </table>
        </div>
      </div>
    </div>
  `;

  if (window.html2pdf) {
    let filenameStr;
    if (mode === 'rejected') filenameStr = `PO_${item.po_no || item.id}_NOT_APPROVED.pdf`;
    else if (mode === 'draft') filenameStr = `PO_${item.po_no || item.id}_DRAFT.pdf`;
    else filenameStr = `PO_${item.po_no || item.id}.pdf`;

    const opt = {
      margin:       [0, 0, 0, 0],
      filename:     filenameStr,
      image:        { type: 'jpeg', quality: 0.98 },
      html2canvas:  { scale: 2, useCORS: true, logging: false, scrollY: 0 },
      jsPDF:        { unit: 'mm', format: 'a4', orientation: 'portrait' },
      pagebreak:    { mode: ['css', 'legacy'], before: '.html2pdf__page-break' }
    };

    const pdfWorker = window.html2pdf().set(opt).from(element);

    if (mode === 'view') {
      // Open as blob preview in new tab — no download
      pdfWorker.outputPdf('bloburl').then(blobUrl => {
        window.open(blobUrl, '_blank');
        showToast('PO preview opened in new tab', 'info');
      }).catch(err => {
        console.error('html2pdf preview error:', err);
        fallbackPrintPO(element, item.po_no);
      });
    } else {
      pdfWorker.save().then(() => {
        let toastMsg;
        if (mode === 'draft')    toastMsg = '📑 Draft PO downloaded!';
        else if (mode === 'approved') toastMsg = '✅ PO downloaded!';
        else                    toastMsg = '📄 PO downloaded!';
        showToast(toastMsg, 'success');

        // If draft, fire notification to Admin & Manager via API
        if (mode === 'draft') {
          apiFetch(`/purchase/po/${id}/draft-download`, { method: 'POST' }).catch(() => {});
        }
      }).catch(err => {
        console.error('html2pdf error:', err);
        fallbackPrintPO(element, item.po_no);
      });
    }
  } else {
    fallbackPrintPO(element, item.po_no);
  }
}

function fallbackPrintPO(element, poNo) {
  const win = window.open('', '_blank');
  win.document.write('<html><head><title>PO ' + (poNo || '') + '</title></head><body>' + element.innerHTML + '</body></html>');
  win.document.close();
  win.focus();
  setTimeout(() => { win.print(); }, 500);
}

// ─── WO (WORK ORDER) PDF GENERATOR ───────────────────────────────────────────

async function downloadWOPDF(id, mode) {
  // mode: 'approved' (no watermark) | 'rejected' (NOT APPROVED watermark) | 'draft' (DRAFT watermark) | 'view' (preview, no download)
  mode = mode || 'view';
  const item = currentWOEntries.find(x => String(x.id) === String(id));
  if (!item) {
    showToast('Work Order entry not found', 'error');
    return;
  }

  showToast('Generating Work Order PDF...', 'info');

  const woDateFormatted = item.wo_date ? formatDate(item.wo_date) : formatDate(item.date);
  
  const basicAmt = Number(item.basic || 0);
  const taxableVal = basicAmt;
  const cgstAmt = Number(item.cgst || 0);
  const sgstAmt = Number(item.sgst || 0);
  const igstAmt = Number(item.igst || 0);
  const roundOffAmt = Number(item.round_off || 0);
  const grandTotal = Number(item.total || (taxableVal + cgstAmt + sgstAmt + igstAmt + roundOffAmt));
  const words = numberToIndianWords(grandTotal);

  const woItems = Array.isArray(item.items) && item.items.length > 0
    ? item.items
    : [{
        item_index: 1,
        hsn_code: item.hsn_code || '-',
        item_description: item.item_description || item.description || '',
        qty: item.qty,
        unit: item.unit || 'Sqmt',
        rate: item.rate,
        basic: item.basic
      }];

  const totalTaxAmt = cgstAmt + sgstAmt + igstAmt;
  const sgstPct = taxableVal > 0 && sgstAmt > 0 ? ((sgstAmt / taxableVal) * 100).toFixed(((sgstAmt / taxableVal) * 100) % 1 === 0 ? 0 : 1) : '9';
  const cgstPct = taxableVal > 0 && cgstAmt > 0 ? ((cgstAmt / taxableVal) * 100).toFixed(((cgstAmt / taxableVal) * 100) % 1 === 0 ? 0 : 1) : '9';
  const igstPct = taxableVal > 0 && igstAmt > 0 ? ((igstAmt / taxableVal) * 100).toFixed(((igstAmt / taxableVal) * 100) % 1 === 0 ? 0 : 1) : '18';
  const totalTaxPct = taxableVal > 0 && totalTaxAmt > 0 ? Math.round((totalTaxAmt / taxableVal) * 100) : 18;

  const formatINR = (val) => Number(val || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const woTableRowsHtml = woItems.map((wItem, wIdx) => {
    let descText = (wItem.item_description || wItem.description || '').trim();
    const lQty = Number(wItem.qty || 0);
    const lRate = Number(wItem.rate || 0);
    const lBasic = Number(wItem.basic || (lQty * lRate));
    const lUnit = wItem.unit || 'Sqmt';
    const lHsn = wItem.hsn_code || '-';

    return `
      <tr style="border-bottom: 1px solid #dee2e6;">
        <td style="text-align:center; padding:9px 6px; font-size:12px; vertical-align:top;">${wIdx + 1}</td>
        <td style="padding:9px 8px; font-size:12px; line-height:1.45; vertical-align:top; white-space:pre-wrap;">${escapeHtml(descText)}</td>
        <td style="text-align:center; padding:9px 6px; font-size:12px; vertical-align:top;">${escapeHtml(lHsn)}</td>
        <td style="text-align:center; padding:9px 6px; font-size:12px; line-height:1.3; vertical-align:top; white-space:nowrap;">
          <div>${lQty.toLocaleString('en-IN')} ${escapeHtml(lUnit)}</div>
        </td>
        <td style="text-align:right; padding:9px 8px; font-size:12px; vertical-align:top; white-space:nowrap;">₹ ${formatINR(lRate)}</td>
        <td style="text-align:right; padding:9px 8px; font-size:12px; font-weight:bold; vertical-align:top; white-space:nowrap;">₹ ${formatINR(lBasic)}</td>
      </tr>
    `;
  }).join('');

  const element = document.createElement('div');
  element.style.width = '794px';
  element.style.padding = '0';
  element.style.margin = '0';
  element.style.fontFamily = "Arial, Helvetica, sans-serif";
  element.style.color = "#000000";
  element.style.background = "#ffffff";
  element.style.boxSizing = "border-box";

  const defaultBillingAddr = "Plot No. 94, KIADB Industrial Area, Malur,\n3rd phase, Sy No. 72, Nosigere village Kasaba Hobli,, MALUR,\nKarnataka, 563130\nIndia";
  const defaultSiteAddr = "factory Plot no 94, KIADB Industrial Area,\nMalur 3rd Phase, Sy No 72, Nosigere Village, Kasaba Hobli, MALUR,\nKarnataka, 563130\nIndia";

  element.innerHTML = `
    <style>
      .wo-wrapper { font-family: Arial, Helvetica, sans-serif; font-size: 12px; color: #000; line-height: 1.4; width: 794px; box-sizing: border-box; }
      .wo-page { width: 794px; min-height: 1115px; height: 1115px; max-height: 1115px; box-sizing: border-box; position: relative; padding: 24px 32px 20px 32px; background: #ffffff; display: flex; flex-direction: column; justify-content: space-between; }
      .wo-title-text { font-size: 28px; font-weight: bold; color: #000; margin: 0 0 6px 0; line-height: 1.1; }
      .wo-no-box { background: #e9ecef; padding: 8px 12px; font-size: 13.5px; font-weight: bold; color: #000; border-radius: 2px; display: inline-block; min-width: 230px; line-height: 1.35; }
      .card-header-bar { background: #e9ecef; padding: 6px 10px; font-weight: bold; font-size: 13px; color: #000; border-radius: 2px; margin-bottom: 8px; }
      .card-body-text { font-size: 11.5px; line-height: 1.45; color: #111; word-break: break-word; }
      .wo-table { width: 100%; border-collapse: collapse; margin-bottom: 12px; }
      .wo-table th { background: transparent; border-top: 1px solid #ced4da; border-bottom: 1px solid #ced4da; padding: 9px 7px; font-size: 12.5px; font-weight: bold; color: #000; }
      .wm-container { position: absolute; top: 0; left: 0; width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; pointer-events: none; z-index: 9999; }
      .wm-container span { font-size: 92px; font-weight: 900; color: rgba(0,0,0,0.11); transform: rotate(-35deg); letter-spacing: 6px; text-transform: uppercase; white-space: nowrap; font-family: Arial, sans-serif; }
      .wm-draft { position: absolute; top: 0; left: 0; width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; pointer-events: none; z-index: 9999; }
      .wm-draft span { font-size: 96px; font-weight: 900; color: rgba(0,0,0,0.11); transform: rotate(-35deg); letter-spacing: 8px; text-transform: uppercase; white-space: nowrap; font-family: Arial Black, Arial, sans-serif; border: 10px solid rgba(0,0,0,0.11); padding: 6px 24px; border-radius: 8px; line-height: 1; }
      .footer-block { width: 100%; border-top: 1px solid #dee2e6; padding-top: 8px; font-size: 10px; color: #333; line-height: 1.4; text-align: center; }
    </style>

    <div class="wo-wrapper">
      <!-- PAGE 1 -->
      <div class="wo-page">
        ${mode === 'draft'    ? '<div class="wm-draft"><span>DRAFT</span></div>' : ''}
        ${mode === 'rejected' ? '<div class="wm-container"><span>Not Approved</span></div>' : ''}
        
        <div>
          <!-- Header Table -->
          <table style="width:100%; border-collapse:collapse; margin-bottom:14px;">
            <tr>
              <td style="vertical-align:top; width:46%;">
                <div class="wo-title-text">Work Order</div>
                <div class="wo-no-box">
                  ${escapeHtml(item.wo_no || 'WO-0024/2026-27-')}<br>
                  ${item.project_name ? `<span style="font-size:12.5px; font-weight:bold; color:#1e293b;">${escapeHtml(item.project_name)}</span><br>` : ''}
                  <span style="font-size:12.5px; font-weight:normal;">Date: ${woDateFormatted}</span>
                </div>
              </td>
              <td style="vertical-align:top; text-align:right; width:54%;">
                <img src="/images/camduct_logo_official.jpg" style="height:78px; max-width:450px; display:inline-block;" />
              </td>
            </tr>
          </table>

          <!-- 3 Box Details: Order To | Billing Details | Order Details -->
          <table style="width:100%; border-collapse:collapse; table-layout:fixed; margin-bottom:14px;">
            <tr>
              <td style="width:33.33%; vertical-align:top; padding:0 10px 0 0;">
                <div class="card-header-bar">Order To</div>
                <div class="card-body-text">
                  <strong style="font-size:12.5px; color:#000;">${escapeHtml(item.vendor_name || item.supplier || '—')}</strong><br>
                  ${escapeHtml(item.vendor_address || item.supplier_address || '—').replace(/\n/g, '<br>')}<br><br>
                  <strong>Payment terms :</strong> ${escapeHtml(item.payment_terms || '15- 30 days from the date invoice submission')}
                </div>
              </td>
              <td style="width:33.33%; vertical-align:top; padding:0 6px;">
                <div class="card-header-bar">Billing Details</div>
                <div class="card-body-text">
                  <strong>Address</strong><br>${escapeHtml(item.billing_address || defaultBillingAddr).replace(/\n/g, '<br>')}<br><br>
                  <strong>Name :</strong> ${escapeHtml(item.billing_name || 'Deepak KV')}<br>
                  <strong>Mobile :</strong> ${escapeHtml(item.billing_mobile || '9845013267')}
                </div>
              </td>
              <td style="width:33.33%; vertical-align:top; padding:0 0 0 10px;">
                <div class="card-header-bar">Order Details</div>
                <div class="card-body-text">
                  <strong>Site Address</strong><br>${escapeHtml(item.site_address || item.delivery_address || defaultSiteAddr).replace(/\n/g, '<br>')}<br><br>
                  <strong>Contact Name :</strong> ${escapeHtml(item.site_contact_name || item.delivery_name || 'NAVEEN KUMAR S')}<br>
                  <strong>Mobile :</strong> ${escapeHtml(item.site_mobile || item.delivery_mobile || '9845595113')}
                </div>
              </td>
            </tr>
          </table>

          <!-- Kind Attn -->
          <div style="font-size:13px; font-weight:bold; margin:14px 0 12px 0; color:#000;">
            Kind Attn: ${escapeHtml(item.kind_attn || 'Mr. Sabu')}
          </div>

          <!-- Line Items Table -->
          <table class="wo-table">
            <thead>
              <tr>
                <th style="width:8%; text-align:center;">Item code</th>
                <th style="width:48%; text-align:left;">Description</th>
                <th style="width:12%; text-align:center;">HSN Code</th>
                <th style="width:12%; text-align:center;">Qty</th>
                <th style="width:10%; text-align:right;">Rate</th>
                <th style="width:10%; text-align:right;">Amount</th>
              </tr>
            </thead>
            <tbody>
              ${woTableRowsHtml}
            </tbody>
          </table>

          <!-- Summary Table -->
          <div style="width:100%; margin-bottom:12px; overflow:hidden;">
            <table style="width:420px; float:right; border-collapse:collapse; font-size:12px;">
              <tr>
                <td style="padding:5px 8px; color:#222; text-align:left; width:65%;">Total Amount</td>
                <td style="padding:5px 8px; font-weight:bold; color:#000; text-align:right; width:35%;">₹ ${formatINR(basicAmt)}</td>
              </tr>
              ${sgstAmt > 0 ? `
              <tr>
                <td style="padding:5px 8px; color:#222; text-align:left;">Input State Tax @ ${sgstPct}% on ₹ ${formatINR(taxableVal)}</td>
                <td style="padding:5px 8px; font-weight:bold; color:#000; text-align:right;">₹ ${formatINR(sgstAmt)}</td>
              </tr>` : ''}
              ${cgstAmt > 0 ? `
              <tr>
                <td style="padding:5px 8px; color:#222; text-align:left;">Input Central Tax @ ${cgstPct}% on ₹ ${formatINR(taxableVal)}</td>
                <td style="padding:5px 8px; font-weight:bold; color:#000; text-align:right;">₹ ${formatINR(cgstAmt)}</td>
              </tr>` : ''}
              ${igstAmt > 0 ? `
              <tr>
                <td style="padding:5px 8px; color:#222; text-align:left;">Input Integrated Tax @ ${igstPct}% on ₹ ${formatINR(taxableVal)}</td>
                <td style="padding:5px 8px; font-weight:bold; color:#000; text-align:right;">₹ ${formatINR(igstAmt)}</td>
              </tr>` : ''}
              <tr>
                <td style="padding:5px 8px; color:#222; text-align:left;">Round off</td>
                <td style="padding:5px 8px; font-weight:bold; color:#000; text-align:right;">₹ ${formatINR(roundOffAmt)}</td>
              </tr>
              <tr style="background:#e9ecef;">
                <td style="font-weight:bold; font-size:13.5px; padding:8px 10px; text-align:right; background:#e9ecef;">GRAND TOTAL</td>
                <td style="font-weight:bold; font-size:14px; padding:8px 10px; text-align:right; background:#e9ecef;">₹ ${formatINR(grandTotal)}</td>
              </tr>
            </table>
            <div style="clear:both;"></div>
          </div>

          <!-- Total in Words -->
          <div style="background:#e9ecef; padding:9px 12px; font-size:12.5px; font-weight:bold; margin-bottom:12px; border-radius:2px;">
            Final Total in words : ${words}
          </div>

          <div style="font-size:12px; margin-bottom:14px;">
            <strong>Notes:</strong> ${escapeHtml(item.remarks || item.notes || '')}
          </div>
        </div>

        <!-- Page 1 Footer -->
        <div class="footer-block">
          <div style="margin-bottom:2px;">🌐 www.camduct.in</div>
          Plot No. 94, KIADB Industrial Area, Malur, 3rd phase, Sy No. 72, Nosigere village Kasaba Hobli,, MALUR, Karnataka, 563130.<br>
          <table style="width:100%; border-collapse:collapse; margin-top:3px;">
            <tr>
              <td style="width:20%;"></td>
              <td style="width:60%; text-align:center; font-size:10px;">GSTIN: 29AACCC6025E2ZW, PAN No: 29AACCC6025E2</td>
              <td style="width:20%; text-align:right; font-size:10px; color:#555; white-space:nowrap;">Page 1 of 2</td>
            </tr>
          </table>
        </div>
      </div>

      <!-- EXPLICIT HTML2PDF PAGE BREAK -->
      <div class="html2pdf__page-break" style="page-break-before: always; height: 0; line-height: 0; clear: both;"></div>

      <!-- PAGE 2 -->
      <div class="wo-page">
        ${mode === 'draft'    ? '<div class="wm-draft"><span>DRAFT</span></div>' : ''}
        ${mode === 'rejected' ? '<div class="wm-container"><span>Not Approved</span></div>' : ''}
        
        <div>
          <div style="background:#e9ecef; padding:8px 12px; font-weight:bold; font-size:13.5px; border-radius:2px; margin-bottom:14px;">
            Terms and Conditions
          </div>

          <div style="margin-bottom:14px;">
            <div style="font-weight:bold; font-size:11.5px; margin-bottom:4px; text-transform:uppercase;">COMPLIANCE WITH GOVT. RULES AND REGULATIONS ss</div>
            <div style="font-size:10.5px; line-height:1.55; text-align:justify; color:#111; margin-bottom:6px;">
              You shallensure compliance with all statutes, law, rules and regulations of the Centraland/or State Govt. such as contract labour (regulation & Abolition) Act1970. Workmen compensation Act 1923,industrial Dispute Act, payment of Wages Act 1936, Minimum Wages Act 1948,Employees Provident Fund Act 1952, etc., in connection with the work menengaged by you for the jobs at the work site as well as take adequate personalaccident coverage for them. You willproduce documentary evidence confirming compliance with the various statutoryrequirements applicable to you, as and when required by us. In the event you fail to comply with theabove, forcing us thereby to face financial liabilities, we reserve the rightto deduct the quantum of such liabilities from the amount payable to youagainst your bills.
            </div>
            <div style="font-size:10.5px; line-height:1.55; text-align:justify; color:#111; margin-bottom:6px;">
              You willcover all your employees’ workmen under ESI scheme. Please inform us about your ESI scheme codeNo. for our records. In case you are notregistered, please note that we will deduct 6.25% of the value of your billsfor labour towards ESI contribution.
            </div>
            <div style="font-size:10.5px; line-height:1.55; text-align:justify; color:#111;">
              In case ofindividual works we will deduct 6.25% of your bill value towards ESIcontribution.
            </div>
          </div>

          <div style="margin-bottom:14px;">
            <div style="font-weight:bold; font-size:11.5px; margin-bottom:4px; text-transform:uppercase;">INDEMNITY</div>
            <div style="font-size:10.5px; line-height:1.55; text-align:justify; color:#111;">
              Your workmenwill observe the disciplines to the standard set by the establishment at thejob site. You will indemnify us againstany injury/loss/damage to the persons/property of our/our clients/othercontractors at the work site caused by your workmen either accidentally or bynegligence. Also you will be solelyresponsible for any consequent damages/claims arising out of any injurydamage/loss to your workmen/property while they are at the job site.
            </div>
          </div>

          <div style="margin-bottom:14px;">
            <div style="font-weight:bold; font-size:11.5px; margin-bottom:4px; text-transform:uppercase;">TAXES & DUTY</div>
            <div style="font-size:10.5px; line-height:1.55; text-align:justify; color:#111; margin-bottom:6px;">
              The rates tobe quoted by you shall be firm and shall cover and include all statutory leviesarising from Acts passed by the parliament or by state legislature. The rates shall further be deemed to includethe statutory levies arising from such Acts. Central or state, which may come into force subsequently. You shall note that no claim for enhancementof rates, on the ground that existing statutory levies have come into effect oran any other ground will be entertained on any account.
            </div>
            <div style="font-size:10.5px; line-height:1.55; text-align:justify; color:#111;">
              It is furtherunderstood that by interpretation of the existing law or any other amendmentthereof, if any higher new levies and taxes imposed by the Central/State Govt.or Local Sectors in respect of this contract the same be to your account.
            </div>
          </div>

          <div style="border:1px solid #444; padding:8px; text-align:center; font-size:12px; font-weight:bold; margin:16px 0 16px 0;">
            This is system generated document, signature not required
          </div>
        </div>

        <!-- Page 2 Footer -->
        <div class="footer-block">
          <div style="margin-bottom:2px;">🌐 www.camduct.in</div>
          Plot No. 94, KIADB Industrial Area, Malur, 3rd phase, Sy No. 72, Nosigere village Kasaba Hobli,, MALUR, Karnataka, 563130.<br>
          <table style="width:100%; border-collapse:collapse; margin-top:3px;">
            <tr>
              <td style="width:20%;"></td>
              <td style="width:60%; text-align:center; font-size:10px;">GSTIN: 29AACCC6025E2ZW, PAN No: 29AACCC6025E2</td>
              <td style="width:20%; text-align:right; font-size:10px; color:#555; white-space:nowrap;">Page 2 of 2</td>
            </tr>
          </table>
        </div>
      </div>
    </div>
  `;

  if (window.html2pdf) {
    let filenameStr;
    if (mode === 'rejected') filenameStr = `WO_${item.wo_no || item.id}_NOT_APPROVED.pdf`;
    else if (mode === 'draft') filenameStr = `WO_${item.wo_no || item.id}_DRAFT.pdf`;
    else filenameStr = `WO_${item.wo_no || item.id}.pdf`;

    const opt = {
      margin:       [0, 0, 0, 0],
      filename:     filenameStr,
      image:        { type: 'jpeg', quality: 0.98 },
      html2canvas:  { scale: 2, useCORS: true, logging: false, scrollY: 0 },
      jsPDF:        { unit: 'mm', format: 'a4', orientation: 'portrait' },
      pagebreak:    { mode: ['css', 'legacy'], before: '.html2pdf__page-break' }
    };

    const pdfWorker = window.html2pdf().set(opt).from(element);

    if (mode === 'view') {
      pdfWorker.outputPdf('bloburl').then(blobUrl => {
        window.open(blobUrl, '_blank');
        showToast('Work Order preview opened in new tab', 'info');
      }).catch(err => {
        console.error('html2pdf preview error:', err);
        fallbackPrintWO(element, item.wo_no);
      });
    } else {
      pdfWorker.save().then(() => {
        let toastMsg;
        if (mode === 'draft')    toastMsg = '📑 Draft Work Order downloaded!';
        else if (mode === 'approved') toastMsg = '✅ Work Order downloaded!';
        else                    toastMsg = '📄 Work Order downloaded!';
        showToast(toastMsg, 'success');

        if (mode === 'draft') {
          apiFetch(`/purchase/wo/${id}/draft-download`, { method: 'POST' }).catch(() => {});
        }
      }).catch(err => {
        console.error('html2pdf error:', err);
        fallbackPrintWO(element, item.wo_no);
      });
    }
  } else {
    fallbackPrintWO(element, item.wo_no);
  }
}

function fallbackPrintWO(element, woNo) {
  const win = window.open('', '_blank');
  win.document.write('<html><head><title>Work Order ' + (woNo || '') + '</title></head><body>' + element.innerHTML + '</body></html>');
  win.document.close();
  win.focus();
  setTimeout(() => { win.print(); }, 500);
}

window.downloadPOPDF = downloadPOPDF;
window.downloadWOPDF = downloadWOPDF;
window.handleKnowRate = handleKnowRate;
window.openKnowRateModal = openKnowRateModal;
window.openUpdateMaterialModal = openUpdateMaterialModal;
window.openEnquiriesModal = openEnquiriesModal;
window.exportMaterialSubTabToExcel = exportMaterialSubTabToExcel;

window.placeOrderForMaterial = function(rawMaterialName, unit, category) {
  const cat = category || 'raw_materials';
  const u = unit || (typeof getUnitForCategoryItem === 'function' ? getUnitForCategoryItem(rawMaterialName, cat) : (typeof getUnitForRawMaterial === 'function' ? getUnitForRawMaterial(rawMaterialName) : 'Kgs'));
  openAddPOModal([{
    make: '',
    raw_material: rawMaterialName,
    hsn_code: '',
    item_description: rawMaterialName,
    qty: '',
    unit: u,
    rate: '',
    basic: 0
  }], cat);
};

// Initialize on DOM load
document.addEventListener('DOMContentLoaded', () => {
  initPurchase();

  // Setup click listeners for collapsed table strips
  ['po-table', 'wo-table'].forEach(tableId => {
    const tbl = document.getElementById(tableId);
    if (!tbl) return;
    tbl.addEventListener('click', (e) => {
      if (!tbl.classList.contains('asset-mod-collapsed')) return;
      const cell = e.target.closest('th.col-moderation, td.col-moderation');
      if (cell) {
        if (tableId === 'po-table') togglePOAssetMod(true);
        else toggleWOAssetMod(true);
      }
    });
  });

  // Fallback trigger for action=newPO
  setTimeout(() => {
    checkAndTriggerNewPO();
  }, 600);

  setupAttendanceModule();
});

// ─── ATTENDANCE MODULE (Staff, SUISPL, ABSIPL, Security) ───────────────────

const ATT_SUBTAB_LABELS = {
  staff: 'Staff',
  suispl: 'SUISPL',
  absipl: 'ABSIPL',
  security: 'Security'
};

function setupAttendanceModule() {
  const datePicker = document.getElementById('att-date-picker');
  if (datePicker && !datePicker.value) {
    datePicker.value = new Date().toISOString().split('T')[0];
  }

  document.querySelectorAll('.attendance-subtab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      switchAttendanceSubTab(btn.dataset.subtab || 'staff');
    });
  });

  if (datePicker) {
    datePicker.addEventListener('change', () => loadAttendanceData());
  }

  const searchEl = document.getElementById('att-search-input');
  if (searchEl) {
    searchEl.addEventListener('input', () => renderAttendanceTable());
  }

  const uploadBtn = document.getElementById('att-upload-btn');
  const uploadInput = document.getElementById('att-upload-file');
  if (uploadBtn && uploadInput) {
    uploadBtn.addEventListener('click', () => uploadInput.click());
    uploadInput.addEventListener('change', async () => {
      if (!uploadInput.files || !uploadInput.files[0]) return;
      await uploadAttendanceWorkbook(uploadInput.files[0]);
      uploadInput.value = '';
    });
  }

  const saveAllBtn = document.getElementById('att-save-all-btn');
  if (saveAllBtn) {
    saveAllBtn.addEventListener('click', saveAllAttendanceRows);
  }

  const dlAttBtn = document.getElementById('att-download-excel-btn');
  if (dlAttBtn) {
    dlAttBtn.addEventListener('click', downloadAttendanceExcel);
  }

  const addModal = document.getElementById('modal-add-attendance');
  const openAddBtn = document.getElementById('att-add-member-btn');
  const closeAddBtn = document.getElementById('close-add-att-modal');
  const cancelAddBtn = document.getElementById('cancel-add-att-modal');
  const saveAddBtn = document.getElementById('save-add-att-modal');

  if (openAddBtn && addModal) {
    openAddBtn.addEventListener('click', () => {
      document.getElementById('att-m-ecode').value = '';
      document.getElementById('att-m-name').value = '';
      document.getElementById('att-m-dept').value = activeAttendanceSubTab === 'security' ? 'Security' : 'Production';
      document.getElementById('att-m-shift').value = activeAttendanceSubTab === 'security' ? 'Day' : 'GS';
      document.getElementById('att-m-status').value = 'Present';
      document.getElementById('att-m-in').value = '';
      document.getElementById('att-m-out').value = '';
      document.getElementById('att-m-remarks').value = '';
      addModal.classList.remove('hidden');
    });
  }
  [closeAddBtn, cancelAddBtn].forEach(b => {
    b && b.addEventListener('click', () => addModal && addModal.classList.add('hidden'));
  });
  if (saveAddBtn) {
    saveAddBtn.addEventListener('click', async () => {
      const name = document.getElementById('att-m-name').value.trim();
      if (!name) {
        showToast('Please enter Member Name', 'error');
        return;
      }
      const date = document.getElementById('att-date-picker')?.value || new Date().toISOString().split('T')[0];
      const payload = {
        branch: currentBranch,
        category: activeAttendanceSubTab,
        date,
        e_code: document.getElementById('att-m-ecode').value.trim(),
        name,
        department: document.getElementById('att-m-dept').value.trim() || 'General',
        shift: document.getElementById('att-m-shift').value.trim() || 'GS',
        in_time: document.getElementById('att-m-in').value.trim(),
        out_time: document.getElementById('att-m-out').value.trim(),
        status: document.getElementById('att-m-status').value,
        remarks: document.getElementById('att-m-remarks').value.trim()
      };
      try {
        saveAddBtn.disabled = true;
        const res = await apiFetch('/purchase/attendance', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        if (!res || !res.ok) throw new Error('Failed to save attendance');
        addModal.classList.add('hidden');
        showToast('Member attendance saved', 'success');
        await loadAttendanceData();
      } catch (err) {
        showToast(err.message, 'error');
      } finally {
        saveAddBtn.disabled = false;
      }
    });
  }
}

function switchAttendanceSubTab(subtabKey) {
  activeAttendanceSubTab = subtabKey || 'staff';
  document.querySelectorAll('.attendance-subtab-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.subtab === activeAttendanceSubTab);
  });
  const titleEl = document.getElementById('att-panel-title');
  if (titleEl) {
    titleEl.textContent = `Daily Attendance — ${ATT_SUBTAB_LABELS[activeAttendanceSubTab] || 'Staff'}`;
  }
  loadAttendanceData();
}

async function loadAttendanceData() {
  const datePicker = document.getElementById('att-date-picker');
  const date = (datePicker && datePicker.value) ? datePicker.value : new Date().toISOString().split('T')[0];
  if (datePicker && !datePicker.value) datePicker.value = date;

  try {
    const res = await apiFetch(`/purchase/attendance?branch=${encodeURIComponent(currentBranch)}&category=${encodeURIComponent(activeAttendanceSubTab)}&date=${encodeURIComponent(date)}`);
    if (!res || !res.ok) throw new Error('Failed to load attendance data');
    const data = await res.json();
    currentAttendanceRecords = data.records || [];
    renderAttendanceTable();
  } catch (err) {
    console.error('Attendance load error:', err);
    showToast(err.message, 'error');
  }
}

function renderAttendanceTable() {
  const tbody = document.getElementById('att-table-body');
  if (!tbody) return;

  const q = (document.getElementById('att-search-input')?.value || '').trim().toLowerCase();
  const list = currentAttendanceRecords.filter(r => {
    if (!q) return true;
    return `${r.e_code || ''} ${r.name || ''} ${r.department || ''} ${r.status || ''} ${r.remarks || ''}`.toLowerCase().includes(q);
  });

  // Update KPI counts
  const totalCount = currentAttendanceRecords.length;
  const presentCount = currentAttendanceRecords.filter(r => /^present$/i.test(r.status || '')).length;
  const absentCount = currentAttendanceRecords.filter(r => /absent/i.test(r.status || '')).length;
  const otherCount = totalCount - presentCount - absentCount;

  const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  setTxt('att-kpi-total', totalCount);
  setTxt('att-kpi-present', presentCount);
  setTxt('att-kpi-absent', absentCount);
  setTxt('att-kpi-other', otherCount);

  if (list.length === 0) {
    tbody.innerHTML = `<tr><td colspan="12" style="text-align:center; padding:30px; color:#64748b;">No members or attendance records found for <strong>${escapeHtml(ATT_SUBTAB_LABELS[activeAttendanceSubTab] || '')}</strong> on this date. Upload the Attendance Excel workbook or click <strong>➕ Add Member</strong>.</td></tr>`;
    return;
  }

  const statuses = ['Present', 'Absent', 'Absent (No OutPunch)', 'Leave', 'Week Off', 'Holiday', 'Pending'];
  tbody.innerHTML = list.map((r, idx) => {
    const stVal = r.status || 'Pending';
    const stOpts = statuses.includes(stVal) ? statuses : [stVal, ...statuses];
    return `
      <tr class="att-member-row" data-idx="${idx}">
        <td style="text-align:center; font-weight:600; color:#64748b;">${escapeHtml(String(r.sno || idx + 1))}</td>
        <td style="font-weight:700; color:#1e40af;">${escapeHtml(r.e_code || '—')}</td>
        <td style="font-weight:700; color:#0f172a;">${escapeHtml(r.name || '')}</td>
        <td>${escapeHtml(r.department || 'General')}</td>
        <td><input type="text" class="form-input att-row-shift" value="${escapeHtml(r.shift || 'GS')}" style="width:68px; padding:3px 6px; font-size:0.78rem;"></td>
        <td><input type="text" class="form-input att-row-in" value="${escapeHtml(r.in_time || '')}" placeholder="09:00" style="width:76px; padding:3px 6px; font-size:0.78rem;"></td>
        <td><input type="text" class="form-input att-row-out" value="${escapeHtml(r.out_time || '')}" placeholder="18:00" style="width:76px; padding:3px 6px; font-size:0.78rem;"></td>
        <td style="font-size:0.78rem; color:#475569;">${escapeHtml(r.work_dur || '—')}</td>
        <td style="font-size:0.78rem; color:#475569;">${escapeHtml(r.ot || '—')}</td>
        <td>
          <select class="form-select att-row-status" style="padding:3px 6px; font-size:0.78rem; font-weight:700;">
            ${stOpts.map(s => `<option value="${escapeHtml(s)}" ${s === stVal ? 'selected' : ''}>${escapeHtml(s)}</option>`).join('')}
          </select>
        </td>
        <td><input type="text" class="form-input att-row-remarks" value="${escapeHtml(r.remarks || '')}" placeholder="Remarks..." style="width:100%; min-width:130px; padding:3px 6px; font-size:0.78rem;"></td>
        <td style="text-align:center;">
          <button type="button" class="btn btn-primary btn-xs att-save-row-btn" data-name="${escapeHtml(r.name || '')}" data-ecode="${escapeHtml(r.e_code || '')}" data-dept="${escapeHtml(r.department || 'General')}" data-sno="${escapeHtml(String(r.sno || idx + 1))}" style="padding:4px 10px; font-size:0.74rem; font-weight:700;">Save</button>
        </td>
      </tr>
    `;
  }).join('');

  tbody.querySelectorAll('.att-save-row-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const tr = btn.closest('tr');
      const date = document.getElementById('att-date-picker')?.value || new Date().toISOString().split('T')[0];
      const payload = {
        branch: currentBranch,
        category: activeAttendanceSubTab,
        date,
        sno: btn.dataset.sno,
        e_code: btn.dataset.ecode,
        name: btn.dataset.name,
        department: btn.dataset.dept,
        shift: tr.querySelector('.att-row-shift')?.value.trim() || 'GS',
        in_time: tr.querySelector('.att-row-in')?.value.trim() || '',
        out_time: tr.querySelector('.att-row-out')?.value.trim() || '',
        status: tr.querySelector('.att-row-status')?.value || 'Present',
        remarks: tr.querySelector('.att-row-remarks')?.value.trim() || ''
      };
      try {
        btn.disabled = true;
        btn.textContent = '...';
        const res = await apiFetch('/purchase/attendance', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        if (!res || !res.ok) throw new Error('Failed to save');
        showToast(`Saved attendance for ${payload.name}`, 'success');
        await loadAttendanceData();
      } catch (err) {
        showToast(err.message, 'error');
        btn.disabled = false;
        btn.textContent = 'Save';
      }
    });
  });
}

async function saveAllAttendanceRows() {
  const tbody = document.getElementById('att-table-body');
  if (!tbody) return;
  const rows = tbody.querySelectorAll('.att-member-row');
  if (rows.length === 0) {
    showToast('No attendance rows to save', 'info');
    return;
  }
  const date = document.getElementById('att-date-picker')?.value || new Date().toISOString().split('T')[0];
  const records = [];
  rows.forEach(tr => {
    const btn = tr.querySelector('.att-save-row-btn');
    if (!btn) return;
    records.push({
      sno: btn.dataset.sno,
      e_code: btn.dataset.ecode,
      name: btn.dataset.name,
      department: btn.dataset.dept,
      shift: tr.querySelector('.att-row-shift')?.value.trim() || 'GS',
      in_time: tr.querySelector('.att-row-in')?.value.trim() || '',
      out_time: tr.querySelector('.att-row-out')?.value.trim() || '',
      status: tr.querySelector('.att-row-status')?.value || 'Present',
      remarks: tr.querySelector('.att-row-remarks')?.value.trim() || ''
    });
  });

  const saveAllBtn = document.getElementById('att-save-all-btn');
  try {
    if (saveAllBtn) { saveAllBtn.disabled = true; saveAllBtn.textContent = 'Saving...'; }
    const res = await apiFetch('/purchase/attendance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ branch: currentBranch, category: activeAttendanceSubTab, date, records })
    });
    if (!res || !res.ok) throw new Error('Failed to save daily attendance');
    showToast(`Saved ${records.length} attendance records for ${date}`, 'success');
    await loadAttendanceData();
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    if (saveAllBtn) { saveAllBtn.disabled = false; saveAllBtn.textContent = '💾 Save All Daily Attendance'; }
  }
}

async function uploadAttendanceWorkbook(file) {
  const uploadBtn = document.getElementById('att-upload-btn');
  try {
    if (uploadBtn) { uploadBtn.disabled = true; uploadBtn.textContent = '⏳ Uploading...'; }
    const fd = new FormData();
    fd.append('file', file);
    fd.append('branch', currentBranch);

    const token = sessionStorage.getItem('auth_token') || localStorage.getItem('auth_token');
    const res = await fetch('/api/purchase/attendance/upload', {
      method: 'POST',
      headers: token ? { 'Authorization': `Bearer ${token}` } : {},
      body: fd
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Upload failed');

    if (data.primary_date) {
      const datePicker = document.getElementById('att-date-picker');
      if (datePicker) datePicker.value = data.primary_date;
    }
    showToast(`Imported ${data.imported_count} attendance records (Staff: ${data.categories.staff}, SUISPL: ${data.categories.suispl}, ABSIPL: ${data.categories.absipl}, Security: ${data.categories.security})`, 'success');
    await loadAttendanceData();
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    if (uploadBtn) { uploadBtn.disabled = false; uploadBtn.innerHTML = '<span>📤 Upload Attendance Excel</span>'; }
  }
}

async function downloadAttendanceExcel() {
  const btn = document.getElementById('att-download-excel-btn');
  const fromDate = document.getElementById('att-export-from')?.value || '';
  const toDate = document.getElementById('att-export-to')?.value || '';
  const origHtml = btn ? btn.innerHTML : '';

  try {
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = '<span>⏳ Downloading...</span>';
    }
    let url = `/purchase/attendance/export?branch=${encodeURIComponent(currentBranch)}`;
    if (fromDate) url += `&from_date=${encodeURIComponent(fromDate)}`;
    if (toDate) url += `&to_date=${encodeURIComponent(toDate)}`;

    const res = await apiFetch(url);
    if (!res || !res.ok) {
      const err = res ? await res.json().catch(() => ({})) : {};
      throw new Error(err.error || 'Failed to download Attendance Excel');
    }
    const blob = await res.blob();
    const dlUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = dlUrl;
    const rangeTag = (fromDate || toDate) ? `${fromDate || 'Start'}_to_${toDate || 'End'}` : 'All_Dates';
    a.download = `CamDuct_${currentBranch}_Attendance_${rangeTag}.xlsx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(dlUrl);
    showToast('Attendance Excel downloaded successfully', 'success');
  } catch (err) {
    showToast(err.message || 'Download failed', 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = origHtml;
    }
  }
}

