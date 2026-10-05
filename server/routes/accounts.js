const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const XLSX = require('xlsx');
const db = require('../db');
const auth = require('../middleware/auth');
const {
  parseTallySheet,
  parseTallyPayable,
  parseTallyReceivable,
  parseTallyPaid,
  parseTallyReceived
} = require('../utils/tallyParser');

// Upload directory setup
const uploadsDir = path.join(__dirname, '..', 'uploads');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadsDir),
  filename: (req, file, cb) => {
    const ts = Date.now();
    const safe = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    cb(null, `${ts}_tally_${safe}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ext === '.xls' || ext === '.xlsx' || ext === '.csv') {
      return cb(null, true);
    }
    cb(new Error('Only Excel files (.xls, .xlsx) are allowed'), false);
  }
});

// Data accessor helpers
function getBillingData() {
  if (!db.data.accounts_billing) db.data.accounts_billing = [];
  return db.data.accounts_billing;
}
function getPayableData() {
  if (!db.data.accounts_payable) db.data.accounts_payable = [];
  return db.data.accounts_payable;
}
function getReceivableData() {
  if (!db.data.accounts_receivable) db.data.accounts_receivable = [];
  return db.data.accounts_receivable;
}
function getPaidData() {
  if (!db.data.accounts_paid) db.data.accounts_paid = [];
  return db.data.accounts_paid;
}
function getReceivedData() {
  if (!db.data.accounts_received) db.data.accounts_received = [];
  return db.data.accounts_received;
}
function getUploadedTallySheets() {
  if (!db.data.uploaded_tally_sheets) db.data.uploaded_tally_sheets = [];
  if (!db.data.autoInc) db.data.autoInc = {};
  if (!db.data.autoInc.uploaded_tally_sheets) db.data.autoInc.uploaded_tally_sheets = 1;
  return db.data.uploaded_tally_sheets;
}

function saveTallySheetRecord({ file, category, month, year, branch, user, totalItems, totalAmount }) {
  if (!db.data.uploaded_tally_sheets) db.data.uploaded_tally_sheets = [];
  if (!db.data.autoInc) db.data.autoInc = {};
  if (!db.data.autoInc.uploaded_tally_sheets) db.data.autoInc.uploaded_tally_sheets = 1;

  const now = new Date();
  const dateStr = now.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) + ', ' + now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });

  const record = {
    id: db.data.autoInc.uploaded_tally_sheets++,
    category: category,
    original_filename: file.originalname,
    filename: file.filename,
    file_path: file.path,
    uploaded_at: now.toISOString(),
    date_str: dateStr,
    month: month,
    year: String(year),
    branch: branch,
    uploaded_by: user ? (user.full_name || user.username || 'Accounts') : 'Accounts',
    total_items: totalItems,
    total_revenue: totalAmount || 0
  };

  db.data.uploaded_tally_sheets.unshift(record);
  db.saveData();
  return record;
}

// ═════════════════════════════════════════════════════════════════════════════
// 1. BILLING DATA ROUTES
// ═════════════════════════════════════════════════════════════════════════════

router.get('/billing-data', auth, (req, res) => {
  try {
    const { month, year, branch } = req.query;
    let list = getBillingData();

    if (month && month !== 'all') {
      list = list.filter(item => (item.month || '').toLowerCase() === month.toLowerCase());
    }
    if (year && year !== 'all') {
      list = list.filter(item => String(item.date || item.year || '').includes(year));
    }
    if (branch && branch !== 'all') {
      list = list.filter(item => !item.branch || item.branch.toLowerCase() === branch.toLowerCase());
    }

    const totalRevenue = list.reduce((sum, item) => sum + (parseFloat(item.total) || 0), 0);
    const totalQty = list.reduce((sum, item) => sum + (parseFloat(item.qty) || 0), 0);
    const uniqueInvoices = new Set(list.map(i => i.invoice_no).filter(Boolean)).size;

    res.json({
      count: list.length,
      total_revenue: totalRevenue,
      total_qty: totalQty,
      total_invoices: uniqueInvoices,
      data: list
    });
  } catch (err) {
    console.error('GET /api/accounts/billing-data error:', err);
    res.status(500).json({ error: err.message });
  }
});

router.post('/upload-tally-sheet', auth, upload.single('tally_file'), (req, res) => {
  try {
    if (req.user && (req.user.role === 'admin' || req.user.role === 'manager')) {
      return res.status(403).json({ error: 'Only Accounts department users are permitted to upload Tally sheets.' });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'Please upload a Tally sales Excel file (.xls, .xlsx)' });
    }

    const filePath = req.file.path;
    const branch = (req.body.branch || req.query.branch || req.user.branch || 'maalur').toLowerCase();

    const parsedRows = parseTallySheet(filePath);
    if (!parsedRows || parsedRows.length === 0) {
      return res.status(422).json({ error: 'No valid sales line items could be parsed from the uploaded file.' });
    }

    const currentBilling = getBillingData();
    let startSiNo = currentBilling.length > 0 ? (Math.max(...currentBilling.map(b => b.si_no || 0)) + 1) : 1;

    const formattedRows = parsedRows.map((r) => {
      r.si_no = startSiNo++;
      r.branch = branch;
      return r;
    });

    const month = formattedRows[0].month;
    let sheetYear = String(new Date().getFullYear());
    if (formattedRows[0] && formattedRows[0].date) {
      const match = String(formattedRows[0].date).match(/\b(20\d\d)\b/);
      if (match) sheetYear = match[1];
    }

    db.data.accounts_billing = db.data.accounts_billing.filter(
      item => !(item.month === month && String(item.date || item.year || '').includes(sheetYear) && (item.branch || 'maalur').toLowerCase() === branch)
    );
    db.data.accounts_billing.push(...formattedRows);
    db.saveData();

    const totalRev = formattedRows.reduce((sum, r) => sum + r.total, 0);
    saveTallySheetRecord({
      file: req.file,
      category: 'billing',
      month: month,
      year: sheetYear,
      branch: branch,
      user: req.user,
      totalItems: formattedRows.length,
      totalAmount: totalRev
    });

    const msg = `📥 Tally Sales Sheet uploaded for ${month} (${formattedRows.length} items, Total: ₹${totalRev.toLocaleString('en-IN')})`;
    db.prepare(`INSERT INTO notifications (role, branch, type, message, project_id) VALUES ('admin', NULL, 'accounts', ?, NULL)`).run(msg);
    db.prepare(`INSERT INTO notifications (role, branch, type, message, project_id) VALUES ('accounts', ?, 'accounts', ?, NULL)`).run(branch, msg);

    res.json({
      success: true,
      message: `Tally Sheet uploaded & parsed successfully! Processed ${formattedRows.length} line items for ${month}.`,
      month: month,
      year: sheetYear,
      count: formattedRows.length,
      total_revenue: totalRev,
      preview: formattedRows.slice(0, 10)
    });
  } catch (err) {
    console.error('POST /api/accounts/upload-tally-sheet error:', err);
    res.status(500).json({ error: err.message || 'Failed to parse Tally file' });
  }
});

// ═════════════════════════════════════════════════════════════════════════════
// 2. ACCOUNTS PAYABLE (AP) ROUTES
// ═════════════════════════════════════════════════════════════════════════════

router.get('/payable-data', auth, (req, res) => {
  try {
    const { month, year, branch } = req.query;
    let list = getPayableData();

    if (branch && branch !== 'all') {
      list = list.filter(item => !item.branch || item.branch.toLowerCase() === branch.toLowerCase());
    }
    // Only filter by month/year if explicitly requested and not 'all'
    if (month && month !== 'all') {
      list = list.filter(item => (item.month || '').toLowerCase() === month.toLowerCase());
    }
    if (year && year !== 'all') {
      list = list.filter(item => String(item.date || item.year || '').includes(year));
    }

    const totalPayable = list.reduce((sum, item) => sum + (parseFloat(item.pending_amount) || parseFloat(item.opening_amount) || 0), 0);
    const totalBills = list.length;
    const uniqueSuppliers = new Set(list.map(i => i.supplier_name).filter(Boolean)).size;

    res.json({
      count: list.length,
      total_payable: totalPayable,
      total_bills: totalBills,
      total_suppliers: uniqueSuppliers,
      data: list
    });
  } catch (err) {
    console.error('GET /api/accounts/payable-data error:', err);
    res.status(500).json({ error: err.message });
  }
});

router.post('/upload-payable', auth, upload.single('tally_file'), (req, res) => {
  try {
    if (req.user && (req.user.role === 'admin' || req.user.role === 'manager')) {
      return res.status(403).json({ error: 'Only Accounts department users are permitted to upload Tally sheets.' });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'Please upload a Payable Excel file (.xls, .xlsx)' });
    }

    const filePath = req.file.path;
    const branch = (req.body.branch || req.query.branch || req.user.branch || 'maalur').toLowerCase();

    const parsedRows = parseTallyPayable(filePath);
    if (!parsedRows || parsedRows.length === 0) {
      return res.status(422).json({ error: 'No valid payable items could be parsed from the file.' });
    }

    const currentPayables = getPayableData();
    let startSiNo = currentPayables.length > 0 ? (Math.max(...currentPayables.map(b => b.si_no || 0)) + 1) : 1;

    const formattedRows = parsedRows.map((r) => {
      r.si_no = startSiNo++;
      r.branch = branch;
      return r;
    });

    const month = formattedRows[0].month;
    const sheetYear = formattedRows[0].year || String(new Date().getFullYear());

    db.data.accounts_payable = db.data.accounts_payable.filter(
      item => !(item.month === month && String(item.date || item.year || '').includes(sheetYear) && (item.branch || 'maalur').toLowerCase() === branch)
    );
    db.data.accounts_payable.push(...formattedRows);
    db.saveData();

    const totalAmt = formattedRows.reduce((sum, r) => sum + (r.pending_amount || r.opening_amount || 0), 0);
    saveTallySheetRecord({
      file: req.file,
      category: 'ap',
      month: month,
      year: sheetYear,
      branch: branch,
      user: req.user,
      totalItems: formattedRows.length,
      totalAmount: totalAmt
    });

    res.json({
      success: true,
      message: `Accounts Payable uploaded successfully! Parsed ${formattedRows.length} bills for ${month} ${sheetYear}.`,
      month: month,
      year: sheetYear,
      count: formattedRows.length,
      total_amount: totalAmt,
      preview: formattedRows.slice(0, 10)
    });
  } catch (err) {
    console.error('POST /api/accounts/upload-payable error:', err);
    res.status(500).json({ error: err.message || 'Failed to parse Payable file' });
  }
});

// ═════════════════════════════════════════════════════════════════════════════
// 3. ACCOUNTS RECEIVABLE (AR) ROUTES
// ═════════════════════════════════════════════════════════════════════════════

router.get('/receivable-data', auth, (req, res) => {
  try {
    const { month, year, branch } = req.query;
    let list = getReceivableData();

    if (month && month !== 'all') {
      list = list.filter(item => (item.month || '').toLowerCase() === month.toLowerCase());
    }
    if (year && year !== 'all') {
      list = list.filter(item => String(item.date || item.year || '').includes(year));
    }
    if (branch && branch !== 'all') {
      list = list.filter(item => !item.branch || item.branch.toLowerCase() === branch.toLowerCase());
    }

    const totalReceivable = list.reduce((sum, item) => sum + (parseFloat(item.pending_amount) || parseFloat(item.opening_amount) || 0), 0);
    const totalBills = list.length;
    const uniqueClients = new Set(list.map(i => i.customer_name).filter(Boolean)).size;

    res.json({
      count: list.length,
      total_receivable: totalReceivable,
      total_bills: totalBills,
      total_clients: uniqueClients,
      data: list
    });
  } catch (err) {
    console.error('GET /api/accounts/receivable-data error:', err);
    res.status(500).json({ error: err.message });
  }
});

router.post('/upload-receivable', auth, upload.single('tally_file'), (req, res) => {
  try {
    if (req.user && (req.user.role === 'admin' || req.user.role === 'manager')) {
      return res.status(403).json({ error: 'Only Accounts department users are permitted to upload Tally sheets.' });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'Please upload an Accounts Receivable Excel file (.xls, .xlsx)' });
    }

    const filePath = req.file.path;
    const branch = (req.body.branch || req.query.branch || req.user.branch || 'maalur').toLowerCase();

    const parsedRows = parseTallyReceivable(filePath);
    if (!parsedRows || parsedRows.length === 0) {
      return res.status(422).json({ error: 'No valid receivable items could be parsed from the file.' });
    }

    const currentRec = getReceivableData();
    let startSiNo = currentRec.length > 0 ? (Math.max(...currentRec.map(b => b.si_no || 0)) + 1) : 1;

    const formattedRows = parsedRows.map((r) => {
      r.si_no = startSiNo++;
      r.branch = branch;
      return r;
    });

    const month = formattedRows[0].month;
    const sheetYear = formattedRows[0].year || String(new Date().getFullYear());

    db.data.accounts_receivable = db.data.accounts_receivable.filter(
      item => !(item.month === month && String(item.date || item.year || '').includes(sheetYear) && (item.branch || 'maalur').toLowerCase() === branch)
    );
    db.data.accounts_receivable.push(...formattedRows);
    db.saveData();

    const totalAmt = formattedRows.reduce((sum, r) => sum + (r.pending_amount || r.opening_amount || 0), 0);
    saveTallySheetRecord({
      file: req.file,
      category: 'ar',
      month: month,
      year: sheetYear,
      branch: branch,
      user: req.user,
      totalItems: formattedRows.length,
      totalAmount: totalAmt
    });

    res.json({
      success: true,
      message: `Accounts Receivable uploaded successfully! Parsed ${formattedRows.length} bills for ${month} ${sheetYear}.`,
      month: month,
      year: sheetYear,
      count: formattedRows.length,
      total_amount: totalAmt,
      preview: formattedRows.slice(0, 10)
    });
  } catch (err) {
    console.error('POST /api/accounts/upload-receivable error:', err);
    res.status(500).json({ error: err.message || 'Failed to parse Receivable file' });
  }
});

// ═════════════════════════════════════════════════════════════════════════════
// 4. AMOUNT PAID ROUTES
// ═════════════════════════════════════════════════════════════════════════════

router.get('/paid-data', auth, (req, res) => {
  try {
    const { month, year, branch } = req.query;
    let list = getPaidData();

    if (month && month !== 'all') {
      list = list.filter(item => (item.month || '').toLowerCase() === month.toLowerCase());
    }
    if (year && year !== 'all') {
      list = list.filter(item => String(item.date || item.year || '').includes(year));
    }
    if (branch && branch !== 'all') {
      list = list.filter(item => !item.branch || item.branch.toLowerCase() === branch.toLowerCase());
    }

    const totalPaid = list.reduce((sum, item) => sum + (parseFloat(item.amount) || 0), 0);
    const uniqueSuppliers = new Set(list.map(i => i.supplier_name).filter(Boolean)).size;

    res.json({
      count: list.length,
      total_paid: totalPaid,
      total_transactions: list.length,
      total_suppliers: uniqueSuppliers,
      data: list
    });
  } catch (err) {
    console.error('GET /api/accounts/paid-data error:', err);
    res.status(500).json({ error: err.message });
  }
});

router.post('/upload-paid', auth, upload.single('tally_file'), (req, res) => {
  try {
    if (req.user && (req.user.role === 'admin' || req.user.role === 'manager')) {
      return res.status(403).json({ error: 'Only Accounts department users are permitted to upload Tally sheets.' });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'Please upload an Amount Paid Excel file (.xls, .xlsx)' });
    }

    const filePath = req.file.path;
    const branch = (req.body.branch || req.query.branch || req.user.branch || 'maalur').toLowerCase();

    const parsedRows = parseTallyPaid(filePath);
    if (!parsedRows || parsedRows.length === 0) {
      return res.status(422).json({ error: 'No valid paid payment entries could be parsed from the file.' });
    }

    const currentPaid = getPaidData();
    let startSiNo = currentPaid.length > 0 ? (Math.max(...currentPaid.map(b => b.si_no || 0)) + 1) : 1;

    const formattedRows = parsedRows.map((r) => {
      r.si_no = startSiNo++;
      r.branch = branch;
      return r;
    });

    const month = formattedRows[0].month;
    const sheetYear = formattedRows[0].year || String(new Date().getFullYear());

    db.data.accounts_paid = db.data.accounts_paid.filter(
      item => !(item.month === month && String(item.date || item.year || '').includes(sheetYear) && (item.branch || 'maalur').toLowerCase() === branch)
    );
    db.data.accounts_paid.push(...formattedRows);
    db.saveData();

    const totalAmt = formattedRows.reduce((sum, r) => sum + (r.amount || 0), 0);
    saveTallySheetRecord({
      file: req.file,
      category: 'paid',
      month: month,
      year: sheetYear,
      branch: branch,
      user: req.user,
      totalItems: formattedRows.length,
      totalAmount: totalAmt
    });

    res.json({
      success: true,
      message: `Amount Paid sheet uploaded successfully! Parsed ${formattedRows.length} payment entries for ${month} ${sheetYear}.`,
      month: month,
      year: sheetYear,
      count: formattedRows.length,
      total_amount: totalAmt,
      preview: formattedRows.slice(0, 10)
    });
  } catch (err) {
    console.error('POST /api/accounts/upload-paid error:', err);
    res.status(500).json({ error: err.message || 'Failed to parse Paid file' });
  }
});

// ═════════════════════════════════════════════════════════════════════════════
// 5. AMOUNT RECEIVED ROUTES
// ═════════════════════════════════════════════════════════════════════════════

router.get('/received-data', auth, (req, res) => {
  try {
    const { month, year, branch } = req.query;
    let list = getReceivedData();

    if (month && month !== 'all') {
      list = list.filter(item => (item.month || '').toLowerCase() === month.toLowerCase());
    }
    if (year && year !== 'all') {
      list = list.filter(item => String(item.date || item.year || '').includes(year));
    }
    if (branch && branch !== 'all') {
      list = list.filter(item => !item.branch || item.branch.toLowerCase() === branch.toLowerCase());
    }

    const totalReceived = list.reduce((sum, item) => sum + (parseFloat(item.amount) || 0), 0);
    const uniqueClients = new Set(list.map(i => i.customer_name).filter(Boolean)).size;

    res.json({
      count: list.length,
      total_received: totalReceived,
      total_transactions: list.length,
      total_clients: uniqueClients,
      data: list
    });
  } catch (err) {
    console.error('GET /api/accounts/received-data error:', err);
    res.status(500).json({ error: err.message });
  }
});

router.post('/upload-received', auth, upload.single('tally_file'), (req, res) => {
  try {
    if (req.user && (req.user.role === 'admin' || req.user.role === 'manager')) {
      return res.status(403).json({ error: 'Only Accounts department users are permitted to upload Tally sheets.' });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'Please upload an Amount Received Excel file (.xls, .xlsx)' });
    }

    const filePath = req.file.path;
    const branch = (req.body.branch || req.query.branch || req.user.branch || 'maalur').toLowerCase();

    const parsedRows = parseTallyReceived(filePath);
    if (!parsedRows || parsedRows.length === 0) {
      return res.status(422).json({ error: 'No valid received receipts could be parsed from the file.' });
    }

    const currentReceived = getReceivedData();
    let startSiNo = currentReceived.length > 0 ? (Math.max(...currentReceived.map(b => b.si_no || 0)) + 1) : 1;

    const formattedRows = parsedRows.map((r) => {
      r.si_no = startSiNo++;
      r.branch = branch;
      return r;
    });

    const month = formattedRows[0].month;
    const sheetYear = formattedRows[0].year || String(new Date().getFullYear());

    db.data.accounts_received = db.data.accounts_received.filter(
      item => !(item.month === month && String(item.date || item.year || '').includes(sheetYear) && (item.branch || 'maalur').toLowerCase() === branch)
    );
    db.data.accounts_received.push(...formattedRows);
    db.saveData();

    const totalAmt = formattedRows.reduce((sum, r) => sum + (r.amount || 0), 0);
    saveTallySheetRecord({
      file: req.file,
      category: 'received',
      month: month,
      year: sheetYear,
      branch: branch,
      user: req.user,
      totalItems: formattedRows.length,
      totalAmount: totalAmt
    });

    res.json({
      success: true,
      message: `Amount Received sheet uploaded successfully! Parsed ${formattedRows.length} receipt entries for ${month} ${sheetYear}.`,
      month: month,
      year: sheetYear,
      count: formattedRows.length,
      total_amount: totalAmt,
      preview: formattedRows.slice(0, 10)
    });
  } catch (err) {
    console.error('POST /api/accounts/upload-received error:', err);
    res.status(500).json({ error: err.message || 'Failed to parse Received file' });
  }
});

// ═════════════════════════════════════════════════════════════════════════════
// 6. BALANCE CALCULATION ROUTES (To be PAID & To be RECEIVED)
// Balance is carry-forwarded across months until cleared (cumulative as-of period)
// ═════════════════════════════════════════════════════════════════════════════

const MONTH_ORDER_MAP = {
  'january': 1, 'jan': 1,
  'february': 2, 'feb': 2,
  'march': 3, 'mar': 3,
  'april': 4, 'apr': 4,
  'may': 5,
  'june': 6, 'jun': 6,
  'july': 7, 'jul': 7,
  'august': 8, 'aug': 8,
  'september': 9, 'sep': 9, 'sept': 9,
  'october': 10, 'oct': 10,
  'november': 11, 'nov': 11,
  'december': 12, 'dec': 12
};

function getItemPeriodKey(item) {
  let y = 0;
  let m = 0;

  if (item.year && !isNaN(parseInt(item.year, 10))) {
    const py = parseInt(item.year, 10);
    if (py >= 2000 && py <= 2100) y = py;
  }
  if (!y && item.date) {
    const match = String(item.date).match(/\b(20\d\d)\b/);
    if (match) y = parseInt(match[1], 10);
  }
  if (!y) y = new Date().getFullYear();

  if (item.month) {
    const cleanM = String(item.month).trim().toLowerCase();
    if (MONTH_ORDER_MAP[cleanM]) {
      m = MONTH_ORDER_MAP[cleanM];
    }
  }
  if (!m && item.date) {
    const dStr = String(item.date).trim();
    for (const [k, v] of Object.entries(MONTH_ORDER_MAP)) {
      const regex = new RegExp(`\\b${k}\\b`, 'i');
      if (regex.test(dStr)) {
        m = v;
        break;
      }
    }
    if (!m) {
      const ymd = dStr.match(/^(\d{4})[\-\/\.](\d{1,2})/);
      if (ymd) {
        m = parseInt(ymd[2], 10);
      } else {
        const dmy = dStr.match(/^(\d{1,2})[\-\/\.](\d{1,2})[\-\/\.](\d{2,4})/);
        if (dmy) {
          m = parseInt(dmy[2], 10);
        }
      }
    }
  }
  if (!m || m < 1 || m > 12) m = 1;

  return y * 12 + m;
}

function isItemOnOrBeforePeriod(item, targetMonth, targetYear) {
  if (!targetMonth || targetMonth === 'all') {
    if (!targetYear || targetYear === 'all') {
      return true;
    }
    const ty = parseInt(targetYear, 10);
    if (isNaN(ty)) return true;
    const targetPeriod = ty * 12 + 12;
    return getItemPeriodKey(item) <= targetPeriod;
  }

  const tm = MONTH_ORDER_MAP[String(targetMonth).trim().toLowerCase()];
  if (!tm) return true;

  const ty = (targetYear && targetYear !== 'all' && !isNaN(parseInt(targetYear, 10)))
    ? parseInt(targetYear, 10)
    : new Date().getFullYear();

  const targetPeriod = ty * 12 + tm;
  return getItemPeriodKey(item) <= targetPeriod;
}

router.get('/balance-data', auth, (req, res) => {
  try {
    const { month, year, branch, type = 'paid' } = req.query; // type: 'paid' (To be PAID) or 'received' (To be RECEIVED)

    if (type === 'paid') {
      // Balance To be PAID = Accounts Payable - Amount Paid (Carry forwarded until settled)
      let payables = getPayableData();
      let paids = getPaidData();

      if (branch && branch !== 'all') {
        payables = payables.filter(item => !item.branch || item.branch.toLowerCase() === branch.toLowerCase());
        paids = paids.filter(item => !item.branch || item.branch.toLowerCase() === branch.toLowerCase());
      }

      // Filter cumulatively up to the selected month & year
      payables = payables.filter(item => isItemOnOrBeforePeriod(item, month, year));
      paids = paids.filter(item => isItemOnOrBeforePeriod(item, month, year));

      // Group by supplier
      const supplierMap = {};

      payables.forEach(p => {
        const rawName = (p.supplier_name || 'Unknown Supplier').trim();
        const key = rawName.toLowerCase();
        if (!supplierMap[key]) {
          supplierMap[key] = { party_name: rawName, total_invoiced: 0, total_settled: 0, balance: 0, invoices: [] };
        }
        const amt = parseFloat(p.pending_amount) || parseFloat(p.opening_amount) || 0;
        supplierMap[key].total_invoiced += amt;
        supplierMap[key].invoices.push({ ref_no: p.ref_no, date: p.date, amount: amt, month: p.month, year: p.year });
      });

      paids.forEach(p => {
        const rawName = (p.supplier_name || 'Unknown Supplier').trim();
        const key = rawName.toLowerCase();
        if (!supplierMap[key]) {
          supplierMap[key] = { party_name: rawName, total_invoiced: 0, total_settled: 0, balance: 0, invoices: [] };
        }
        const amt = parseFloat(p.amount) || 0;
        supplierMap[key].total_settled += amt;
      });

      const list = Object.values(supplierMap).map((item, idx) => {
        item.si_no = idx + 1;
        item.balance = Math.max(0, item.total_invoiced - item.total_settled);
        item.status = item.balance <= 0 ? 'Fully Paid' : (item.total_settled > 0 ? 'Partially Paid' : 'Pending Payment');
        return item;
      });

      // Sort by balance descending (highest pending balance first)
      list.sort((a, b) => b.balance - a.balance);
      list.forEach((item, idx) => { item.si_no = idx + 1; });

      const totalInvoiced = list.reduce((sum, i) => sum + i.total_invoiced, 0);
      const totalSettled = list.reduce((sum, i) => sum + i.total_settled, 0);
      const totalBalance = list.reduce((sum, i) => sum + i.balance, 0);

      return res.json({
        type: 'paid',
        count: list.length,
        total_invoiced: totalInvoiced,
        total_settled: totalSettled,
        total_balance: totalBalance,
        data: list
      });

    } else {
      // Balance To be RECEIVED = Accounts Receivable - Amount Received (Carry forwarded until collected)
      let receivables = getReceivableData();
      let receiveds = getReceivedData();

      if (branch && branch !== 'all') {
        receivables = receivables.filter(item => !item.branch || item.branch.toLowerCase() === branch.toLowerCase());
        receiveds = receiveds.filter(item => !item.branch || item.branch.toLowerCase() === branch.toLowerCase());
      }

      // Filter cumulatively up to the selected month & year
      receivables = receivables.filter(item => isItemOnOrBeforePeriod(item, month, year));
      receiveds = receiveds.filter(item => isItemOnOrBeforePeriod(item, month, year));

      // Group by client
      const clientMap = {};

      receivables.forEach(r => {
        const rawName = (r.customer_name || 'Unknown Client').trim();
        const key = rawName.toLowerCase();
        if (!clientMap[key]) {
          clientMap[key] = { party_name: rawName, total_invoiced: 0, total_settled: 0, balance: 0, invoices: [] };
        }
        const amt = parseFloat(r.pending_amount) || parseFloat(r.opening_amount) || 0;
        clientMap[key].total_invoiced += amt;
        clientMap[key].invoices.push({ ref_no: r.ref_no, date: r.date, amount: amt, month: r.month, year: r.year });
      });

      receiveds.forEach(r => {
        const rawName = (r.customer_name || 'Unknown Client').trim();
        const key = rawName.toLowerCase();
        if (!clientMap[key]) {
          clientMap[key] = { party_name: rawName, total_invoiced: 0, total_settled: 0, balance: 0, invoices: [] };
        }
        const amt = parseFloat(r.amount) || 0;
        clientMap[key].total_settled += amt;
      });

      const list = Object.values(clientMap).map((item, idx) => {
        item.si_no = idx + 1;
        item.balance = Math.max(0, item.total_invoiced - item.total_settled);
        item.status = item.balance <= 0 ? 'Fully Received' : (item.total_settled > 0 ? 'Partially Received' : 'Pending Collection');
        return item;
      });

      // Sort by balance descending
      list.sort((a, b) => b.balance - a.balance);
      list.forEach((item, idx) => { item.si_no = idx + 1; });

      const totalInvoiced = list.reduce((sum, i) => sum + i.total_invoiced, 0);
      const totalSettled = list.reduce((sum, i) => sum + i.total_settled, 0);
      const totalBalance = list.reduce((sum, i) => sum + i.balance, 0);

      return res.json({
        type: 'received',
        count: list.length,
        total_invoiced: totalInvoiced,
        total_settled: totalSettled,
        total_balance: totalBalance,
        data: list
      });
    }
  } catch (err) {
    console.error('GET /api/accounts/balance-data error:', err);
    res.status(500).json({ error: err.message });
  }
});

// ═════════════════════════════════════════════════════════════════════════════
// 7. UPLOADED TALLY SHEETS INSPECTOR & DOWNLOAD
// ═════════════════════════════════════════════════════════════════════════════

router.get('/uploaded-tally-sheets', auth, (req, res) => {
  try {
    const { category, month, year, branch } = req.query;
    let list = getUploadedTallySheets();

    if (category && category !== 'all') {
      list = list.filter(s => (s.category || 'billing').toLowerCase() === category.toLowerCase());
    }
    if (month && month !== 'all') {
      list = list.filter(s => (s.month || '').toLowerCase() === month.toLowerCase());
    }
    if (year && year !== 'all') {
      list = list.filter(s => String(s.date_str || s.uploaded_at || s.year || '').includes(year));
    }
    if (branch && branch !== 'all') {
      list = list.filter(s => !s.branch || s.branch.toLowerCase() === branch.toLowerCase());
    }

    res.json({ success: true, count: list.length, data: list });
  } catch (err) {
    console.error('GET /api/accounts/uploaded-tally-sheets error:', err);
    res.status(500).json({ error: err.message });
  }
});

router.get('/uploaded-tally-sheets/:id/raw', auth, (req, res) => {
  try {
    const list = getUploadedTallySheets();
    const record = list.find(s => String(s.id) === String(req.params.id));
    if (!record) return res.status(404).json({ error: 'Uploaded sheet record not found' });

    let targetPath = record.file_path;
    if (!targetPath || !fs.existsSync(targetPath)) {
      targetPath = path.join(uploadsDir, record.filename);
    }
    if (!fs.existsSync(targetPath)) {
      targetPath = path.join(__dirname, '..', '..', 'Documents', 'Accounts', record.original_filename);
    }
    if (!fs.existsSync(targetPath)) {
      return res.status(404).json({ error: 'Sheet file not found on server disk' });
    }

    const wb = XLSX.readFile(targetPath, { cellDates: true });
    const sheetNames = wb.SheetNames;
    const sheetsData = {};

    sheetNames.forEach(name => {
      const ws = wb.Sheets[name];
      const data = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
      sheetsData[name] = data;
    });

    res.json({
      success: true,
      id: record.id,
      original_filename: record.original_filename,
      date_str: record.date_str,
      sheet_names: sheetNames,
      sheets: sheetsData
    });
  } catch (err) {
    console.error('Error viewing raw tally sheet:', err);
    res.status(500).json({ error: err.message || 'Failed to read sheet file' });
  }
});

router.get('/uploaded-tally-sheets/:id/download', (req, res) => {
  try {
    const list = getUploadedTallySheets();
    const record = list.find(s => String(s.id) === String(req.params.id));
    if (!record) return res.status(404).json({ error: 'Uploaded sheet record not found' });

    let targetPath = record.file_path;
    if (!targetPath || !fs.existsSync(targetPath)) {
      targetPath = path.join(uploadsDir, record.filename);
    }
    if (!fs.existsSync(targetPath)) {
      targetPath = path.join(__dirname, '..', '..', 'Documents', 'Accounts', record.original_filename);
    }
    if (!fs.existsSync(targetPath)) {
      return res.status(404).json({ error: 'Sheet file not found on disk' });
    }

    res.download(targetPath, record.original_filename);
  } catch (err) {
    console.error('Error downloading tally sheet:', err);
    res.status(500).json({ error: err.message });
  }
});

// ═════════════════════════════════════════════════════════════════════════════
// 8. GENERAL EXCEL REPORT DOWNLOAD (Billing, AP, AR, Paid, Received, Balance)
// ═════════════════════════════════════════════════════════════════════════════

router.get('/download-report', auth, (req, res) => {
  try {
    const { type = 'billing', month, year, branch, balance_type = 'paid' } = req.query;
    let exportRows = [];
    let sheetTitle = 'Accounts Report';
    let fileName = `Accounts_${type}_Report.xlsx`;

    if (type === 'billing') {
      let list = getBillingData();
      if (month && month !== 'all') list = list.filter(i => (i.month || '').toLowerCase() === month.toLowerCase());
      if (year && year !== 'all') list = list.filter(i => String(i.date || i.year || '').includes(year));
      if (branch && branch !== 'all') list = list.filter(i => !i.branch || i.branch.toLowerCase() === branch.toLowerCase());

      sheetTitle = 'Billing Data';
      fileName = `${month || 'All'}_Billing_Data.xlsx`;
      exportRows = list.map((r, idx) => ({
        'SI NO': idx + 1,
        'MONTH': r.month || '',
        'Date': r.date || '',
        'OTF': r.otf || '',
        'Invoice No': r.invoice_no || '',
        'Party Name': r.party_name || '',
        'Site': r.site || '',
        'PRODUCT': r.product || '',
        'RAW MATERIAL': r.raw_material || '',
        'UNITS': r.units || '',
        'Qty': r.qty || 0,
        'Price': r.price || 0,
        'Total': r.total || 0
      }));
    } else if (type === 'payable' || type === 'ap') {
      let list = getPayableData();
      if (month && month !== 'all') list = list.filter(i => (i.month || '').toLowerCase() === month.toLowerCase());
      if (year && year !== 'all') list = list.filter(i => String(i.date || i.year || '').includes(year));
      if (branch && branch !== 'all') list = list.filter(i => !i.branch || i.branch.toLowerCase() === branch.toLowerCase());

      sheetTitle = 'Accounts Payable';
      fileName = `${month || 'All'}_Payable_Statement.xlsx`;
      exportRows = list.map((r, idx) => ({
        'SI NO': idx + 1,
        'Date': r.date || '',
        'Ref. No.': r.ref_no || '',
        'Supplier / Vendor Name': r.supplier_name || '',
        'Opening Amount': r.opening_amount || 0,
        'Pending Amount (₹)': r.pending_amount || 0,
        'Due Days': r.due_days || 0,
        'Status': r.status || 'Pending'
      }));
    } else if (type === 'receivable' || type === 'ar') {
      let list = getReceivableData();
      if (month && month !== 'all') list = list.filter(i => (i.month || '').toLowerCase() === month.toLowerCase());
      if (year && year !== 'all') list = list.filter(i => String(i.date || i.year || '').includes(year));
      if (branch && branch !== 'all') list = list.filter(i => !i.branch || i.branch.toLowerCase() === branch.toLowerCase());

      sheetTitle = 'Accounts Receivable';
      fileName = `${month || 'All'}_Receivable_Statement.xlsx`;
      exportRows = list.map((r, idx) => ({
        'SI NO': idx + 1,
        'Date': r.date || '',
        'Ref. No.': r.ref_no || '',
        'Client / Customer Name': r.customer_name || '',
        'Opening Amount': r.opening_amount || 0,
        'Pending Amount (₹)': r.pending_amount || 0,
        'Due Days': r.due_days || 0,
        'Status': r.status || 'Pending'
      }));
    } else if (type === 'paid') {
      let list = getPaidData();
      if (month && month !== 'all') list = list.filter(i => (i.month || '').toLowerCase() === month.toLowerCase());
      if (year && year !== 'all') list = list.filter(i => String(i.date || i.year || '').includes(year));
      if (branch && branch !== 'all') list = list.filter(i => !i.branch || i.branch.toLowerCase() === branch.toLowerCase());

      sheetTitle = 'Amount Paid';
      fileName = `${month || 'All'}_Amount_Paid_Register.xlsx`;
      exportRows = list.map((r, idx) => ({
        'SI NO': idx + 1,
        'Date': r.date || '',
        'Voucher No.': r.voucher_no || '',
        'Supplier / Vendor Name': r.supplier_name || '',
        'Voucher Type': r.voucher_type || 'Payment',
        'Amount Paid (₹)': r.amount || 0,
        'Payment Mode': r.payment_mode || 'Bank/Cash'
      }));
    } else if (type === 'received') {
      let list = getReceivedData();
      if (month && month !== 'all') list = list.filter(i => (i.month || '').toLowerCase() === month.toLowerCase());
      if (year && year !== 'all') list = list.filter(i => String(i.date || i.year || '').includes(year));
      if (branch && branch !== 'all') list = list.filter(i => !i.branch || i.branch.toLowerCase() === branch.toLowerCase());

      sheetTitle = 'Amount Received';
      fileName = `${month || 'All'}_Amount_Received_Register.xlsx`;
      exportRows = list.map((r, idx) => ({
        'SI NO': idx + 1,
        'Date': r.date || '',
        'Voucher No.': r.voucher_no || '',
        'Client / Customer Name': r.customer_name || '',
        'Voucher Type': r.voucher_type || 'Receipt',
        'Amount Received (₹)': r.amount || 0,
        'Payment Mode': r.payment_mode || 'Bank/Cash'
      }));
    }

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(exportRows);
    XLSX.utils.book_append_sheet(wb, ws, sheetTitle);

    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.send(buffer);
  } catch (err) {
    console.error('GET /api/accounts/download-report error:', err);
    res.status(500).json({ error: err.message || 'Failed to download report' });
  }
});

// Backward compatibility download
router.get('/download-billing-data', auth, (req, res) => {
  req.query.type = 'billing';
  return router.handle(req, res);
});

module.exports = router;
