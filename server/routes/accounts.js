const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const XLSX = require('xlsx');
const XLSXStyle = require('xlsx-js-style');
const db = require('../db');
const auth = require('../middleware/auth');
const { generatePayableStatementWorkbook, writePayableWorkbookBuffer } = require('../utils/payableStatementGenerator');
const { generateOutstandingStatementWorkbook } = require('../utils/outstandingStatementGenerator');
const { generateTurnoverWorkbook, writeTurnoverWorkbookBuffer } = require('../utils/turnoverStatementGenerator');
const { generateMisWorkbook, writeMisWorkbookBuffer } = require('../utils/misStatementGenerator');
const { 
  generateCommercialStatementWorkbook,
  writeCommercialWorkbookBuffer,
  loadBaselineCommercialRecords 
} = require('../utils/commercialStatementGenerator');
const {
  parseTallySheet,
  parseTallyPayable,
  parseTallyReceivable,
  parseTallyPaid,
  parseTallyReceived,
  extractBillingVouchersFromSheet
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

const DATA_FILE = path.join(__dirname, '..', 'data.json');

function syncWithDiskIfCleared() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const diskData = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
      if (Array.isArray(diskData.accounts_billing) && diskData.accounts_billing.length === 0 && (db.data.accounts_billing || []).length > 0) {
        db.data.accounts_billing = [];
      }
      if (Array.isArray(diskData.accounts_receivable) && diskData.accounts_receivable.length === 0 && (db.data.accounts_receivable || []).length > 0) {
        db.data.accounts_receivable = [];
      }
      if (Array.isArray(diskData.accounts_received) && diskData.accounts_received.length === 0 && (db.data.accounts_received || []).length > 0) {
        db.data.accounts_received = [];
      }
      if (Array.isArray(diskData.accounts_paid) && diskData.accounts_paid.length === 0 && (db.data.accounts_paid || []).length > 0) {
        db.data.accounts_paid = [];
      }
      if (Array.isArray(diskData.uploaded_tally_sheets) && diskData.uploaded_tally_sheets.length === 0 && (db.data.uploaded_tally_sheets || []).length > 0) {
        db.data.uploaded_tally_sheets = [];
      }
      if (Array.isArray(diskData.accounts_payable) && diskData.accounts_payable.length === 0 && (db.data.accounts_payable || []).length > 0) {
        db.data.accounts_payable = [];
      }
    }
  } catch (e) {
    // Ignore read errors
  }
}

function syncCommercialWorkbookFile() {
  try {
    const wb = generateCommercialStatementWorkbook();
    const buffer = writeCommercialWorkbookBuffer(wb);
    const planPath = path.resolve(__dirname, '..', '..', 'Documents', 'Planning', 'Commercial Data Sheet.xlsx');
    fs.writeFileSync(planPath, buffer);
    const accPath = path.resolve(__dirname, '..', '..', 'Documents', 'Accounts', 'Commercial_Data_Sheet.xlsx');
    fs.writeFileSync(accPath, buffer);
  } catch (e) {
    console.warn('Could not sync Commercial Data Sheet file to disk:', e.message);
  }
}

// Data accessor helpers
function getBillingData() {
  syncWithDiskIfCleared();
  if (!db.data.accounts_billing) db.data.accounts_billing = [];
  return db.data.accounts_billing;
}
const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];
function getMonthNameFromDate(dateStr) {
  if (!dateStr) return MONTH_NAMES[new Date().getMonth()];
  const d = new Date(String(dateStr).split(' ')[0]);
  if (isNaN(d.getTime())) return MONTH_NAMES[new Date().getMonth()];
  return MONTH_NAMES[d.getMonth()];
}

function getPayableData() {
  syncWithDiskIfCleared();
  if (!db.data.accounts_payable) db.data.accounts_payable = [];
  if (!db.data.purchase_igr) db.data.purchase_igr = [];
  if (!db.data.purchase_po) db.data.purchase_po = [];

  const cleanStr = s => String(s || '').trim().toLowerCase();
  const cleanAlphaNum = s => cleanStr(s).replace(/[^a-z0-9]/g, '');

  // Filter out any dummy subtotal/total rows imported from spreadsheet summaries
  const validRawPayables = (db.data.accounts_payable || []).filter(item => {
    if (!item || !item.supplier_name) return false;
    const sName = cleanStr(item.supplier_name);
    if (sName === 'total' || sName.includes('over due outstatnding') || sName.includes('available book balance') || sName.includes('custom duty') || sName.includes('rawmaterial')) return false;
    const dateStr = String(item.date || '').trim();
    if (dateStr === 'Suppliers' || dateStr.toLowerCase().includes('contract')) return false;
    const ref = String(item.ref_no || '').trim();
    if (ref.startsWith('REF-') && !item.po_no && !item.igr_id) return false;
    return true;
  });

  // Deduplicate raw payables so repeated uploads do not duplicate bills
  const seenPayables = new Set();
  const rawPayables = [];
  validRawPayables.forEach(item => {
    const cleanRef = cleanAlphaNum(item.ref_no);
    const cleanSup = cleanStr(item.supplier_name);
    const cleanDate = String(item.date || '').split(' ')[0].trim();
    const cleanAmt = Math.round(parseFloat(item.opening_amount) || 0);
    const key = `${cleanRef}|${cleanSup}|${cleanDate}|${cleanAmt}`;
    if (!seenPayables.has(key)) {
      seenPayables.add(key);
      rawPayables.push(item);
    }
  });

  const igrList = db.data.purchase_igr;
  const poList = db.data.purchase_po;
  const woList = db.data.purchase_wo || [];

  function parseAdvAmt(terms) {
    if (!terms) return '';
    const str = String(terms);
    const m = str.match(/Paid:\s*([^)]+)/i) || str.match(/Advanced\s*[:\-\()]?\s*(?:Paid:\s*)?([0-9.,]+)/i);
    return (m && m[1]) ? m[1].trim() : '';
  }

  const matchedIgrIds = new Set();

  const result = rawPayables.map((item) => {
    const copy = { ...item };

    // Find matching IGR strictly by IGR ID or Invoice/Ref Number (never merge separate bills by date alone)
    const matchedIgr = igrList.find(igr => {
      if (copy.igr_id && String(copy.igr_id) === String(igr.id)) return true;

      const igrSup = cleanStr(igr.supplier_name);
      const apSup = cleanStr(copy.supplier_name);
      const supMatch = igrSup && apSup && (igrSup === apSup || igrSup.includes(apSup) || apSup.includes(igrSup));
      if (!supMatch) return false;

      const apRef = cleanAlphaNum(copy.ref_no);
      const igrInv = cleanAlphaNum(igr.invoice_no_date);
      const igrNo = cleanAlphaNum(igr.igr_no);

      if (apRef && igrInv && (igrInv.includes(apRef) || apRef.includes(igrInv))) return true;
      if (apRef && igrNo && (igrNo.includes(apRef) || apRef.includes(igrNo))) return true;

      return false;
    });

    if (matchedIgr) {
      matchedIgrIds.add(matchedIgr.id);
      copy.igr_id = matchedIgr.id;
      copy.is_igr_linked = true;
      // Amount payable is same as the amount in IGR
      copy.opening_amount = Number(matchedIgr.invoice_value) || copy.opening_amount;
      copy.pending_amount = Number(matchedIgr.invoice_value) || copy.pending_amount;
      copy.po_no = matchedIgr.po_no || copy.po_no || '';
      copy.payment_terms = matchedIgr.payment_terms || copy.payment_terms || '';
      copy.advance_amount = matchedIgr.advance_amount || copy.advance_amount || '';
      if (matchedIgr.date) copy.date = matchedIgr.date;
    }



    return copy;
  });

  // Add unmatched IGRs to payables
  igrList.forEach(igr => {
    if (!matchedIgrIds.has(igr.id)) {
      let linkedPo = igr.po_no || '';
      if (!linkedPo) {
        const igrSup = cleanStr(igr.supplier_name);
        const mPo = poList.find(p => {
          const pSup = cleanStr(p.supplier);
          return pSup && igrSup && (pSup === igrSup || pSup.includes(igrSup) || igrSup.includes(pSup));
        });
        if (mPo && mPo.po_no) linkedPo = mPo.po_no;
      }

      result.unshift({
        si_no: 0,
        date: igr.date || new Date().toISOString().split('T')[0],
        month: igr.month || getMonthNameFromDate(igr.date),
        year: igr.date ? igr.date.split('-')[0] : String(new Date().getFullYear()),
        category: 'Suppliers',
        supplier_name: igr.supplier_name || 'Unknown Supplier',
        ref_no: igr.invoice_no_date ? (igr.invoice_no_date.split('/')[0].trim()) : (igr.igr_no || `IGR-${igr.id}`),
        opening_amount: Number(igr.invoice_value) || 0,
        pending_amount: Number(igr.invoice_value) || 0,
        advance_amount: igr.advance_amount || parseAdvAmt(igr.payment_terms) || '',
        po_no: linkedPo,
        payment_terms: igr.payment_terms || '30 days',
        branch: igr.branch || 'maalur',
        status: (Number(igr.invoice_value) || 0) > 0 ? 'Pending' : 'Settled',
        igr_id: igr.id,
        is_igr_linked: true,
        source: 'igr'
      });
    }
  });

  // Add unmatched POs with Advance payment to payables so advance paid during PO is reflected immediately
  const matchedPoCleanSet = new Set();
  result.forEach(r => {
    if (r.po_no) matchedPoCleanSet.add(cleanAlphaNum(r.po_no));
  });
  igrList.forEach(g => {
    if (g.po_no) matchedPoCleanSet.add(cleanAlphaNum(g.po_no));
  });

  poList.forEach(po => {
    const poNumClean = cleanAlphaNum(po.po_no);
    if (!poNumClean) return;
    const isAdv = /advance/i.test(po.payment_terms || '') || (po.advance_amount && parseFloat(String(po.advance_amount).replace(/[^0-9.]/g, '')) > 0);
    if (isAdv && !matchedPoCleanSet.has(poNumClean)) {
      matchedPoCleanSet.add(poNumClean);
      const advAmt = po.advance_amount || parseAdvAmt(po.payment_terms) || '';
      const advNum = parseFloat(String(advAmt).replace(/[^0-9.]/g, '')) || 0;
      const poTot = Number(po.total) || 0;
      const bal = Math.max(0, poTot - advNum);
      const pDate = po.date || po.po_date || new Date().toISOString().split('T')[0];

      result.unshift({
        si_no: 0,
        date: pDate,
        month: po.month || getMonthNameFromDate(pDate),
        year: pDate ? pDate.split('-')[0] : String(new Date().getFullYear()),
        category: 'Suppliers',
        supplier_name: po.supplier || 'Unknown Supplier',
        ref_no: po.po_no,
        po_no: po.po_no,
        opening_amount: poTot,
        total_amount: poTot,
        advance_amount: advAmt,
        advance_paid: advNum,
        balance_amount: bal,
        pending_amount: bal,
        payment_terms: po.payment_terms || 'Advanced',
        branch: po.branch || 'maalur',
        status: bal <= 0 && poTot > 0 ? 'Complete Payment' : 'Partial Payment',
        is_advance: true,
        is_po_only: true,
        source: 'po'
      });
    }
  });

  // Add Work Orders (WO) to Accounts Payable in the same format (WO No linked)
  const matchedWoCleanSet = new Set();
  result.forEach(r => {
    if (r.wo_no) matchedWoCleanSet.add(cleanAlphaNum(r.wo_no));
  });

  woList.forEach(wo => {
    const woNoStr = wo.wo_no || `WO-${wo.id}`;
    const woNumClean = cleanAlphaNum(woNoStr);
    if (woNumClean && matchedWoCleanSet.has(woNumClean)) return;
    if (woNumClean) matchedWoCleanSet.add(woNumClean);

    const woTot = Number(wo.total) || 0;
    const isAdv = /advance/i.test(wo.payment_terms || '') || (wo.advance_amount && parseFloat(String(wo.advance_amount).replace(/[^0-9.]/g, '')) > 0);
    const advAmt = wo.advance_amount || parseAdvAmt(wo.payment_terms) || '';
    const advNum = parseFloat(String(advAmt).replace(/[^0-9.]/g, '')) || 0;
    const bal = isAdv ? Math.max(0, woTot - advNum) : woTot;
    const wDate = wo.date || wo.wo_date || new Date().toISOString().split('T')[0];
    const orderedQty = Number(wo.qty) || 0;

    result.unshift({
      id: `wo_${wo.id}`,
      si_no: 0,
      date: wDate,
      wo_date: wo.wo_date || wDate,
      month: wo.month || getMonthNameFromDate(wDate),
      year: wDate ? wDate.split('-')[0] : String(new Date().getFullYear()),
      category: 'Contractors',
      supplier_name: wo.vendor_name || wo.contractor_vendor || wo.supplier || 'Unknown Contractor',
      ref_no: wo.invoice_no || wo.inv_no || woNoStr,
      po_no: woNoStr,
      wo_no: woNoStr,
      wo_id: wo.id,
      site: wo.site_name || wo.project_name || '',
      ordered_qty: orderedQty,
      total_received_qty: 0,
      pending_qty: orderedQty,
      item_unit: wo.unit || 'Sqmt',
      opening_amount: woTot,
      total_amount: woTot,
      advance_amount: advAmt,
      advance_paid: advNum,
      balance_amount: bal,
      pending_amount: bal,
      payment_terms: wo.payment_terms || '30 days',
      branch: wo.branch || 'maalur',
      status: isAdv ? (bal <= 0 && woTot > 0 ? 'Complete Payment' : 'Partial Payment') : (bal > 0 ? 'Pending' : 'Settled'),
      is_advance: isAdv,
      is_wo_linked: true,
      source: 'wo'
    });
  });

  // Compute realtime due days, due date, overdue status
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  result.forEach((item, idx) => {
    item.si_no = idx + 1;

    // Link PO & IGR to calculate item quantities & pending item balance
    const matchedIgr = item.igr_id ? igrList.find(g => String(g.id) === String(item.igr_id)) : null;
    let targetPoNo = cleanAlphaNum(item.po_no || (matchedIgr && matchedIgr.po_no));
    let matchedPO = null;
    if (targetPoNo) {
      matchedPO = poList.find(p => cleanAlphaNum(p.po_no) === targetPoNo);
    }

    // Assign stable, unique ID for every payable entry
    const cleanSup = cleanStr(item.supplier_name);
    const cleanRef = cleanAlphaNum(item.ref_no);
    const cleanPo = cleanAlphaNum(item.po_no);
    if (!item.id) {
      if (item.igr_id) item.id = `igr_${item.igr_id}`;
      else if (cleanPo) item.id = `po_${cleanPo}`;
      else item.id = `ap_${cleanRef}_${cleanSup}`;
    }

    // Match any recorded payments in accounts_paid for this payable entry
    const allPaidRecords = db.data.accounts_paid || [];
    const matchingPayments = allPaidRecords.filter(p => {
      if (p.payable_id && String(p.payable_id) === String(item.id)) return true;
      if (item.igr_id && p.igr_id && String(p.igr_id) === String(item.igr_id)) return true;
      const pPo = cleanAlphaNum(p.po_no);
      if (cleanPo && pPo && cleanPo === pPo) return true;
      const pRef = cleanAlphaNum(p.ref_no);
      const pSup = cleanStr(p.supplier_name);
      if (cleanRef && pRef && cleanRef === pRef && cleanSup && pSup && (cleanSup === pSup || cleanSup.includes(pSup) || pSup.includes(cleanSup))) return true;
      return false;
    });

    const recordedPaidAmt = matchingPayments.reduce((sum, p) => sum + (parseFloat(p.amount_paid !== undefined ? p.amount_paid : p.amount) || 0), 0);
    item.recorded_paid = recordedPaidAmt;
    item.payment_records = matchingPayments;


    let poOrderedQty = 0;
    let poUnit = '';
    let poDesc = '';
    if (matchedPO) {
      if (Array.isArray(matchedPO.items) && matchedPO.items.length > 0) {
        poOrderedQty = matchedPO.items.reduce((s, it) => s + (parseFloat(it.qty) || 0), 0);
        poUnit = (matchedPO.items[0] && matchedPO.items[0].unit) || matchedPO.unit || '';
        poDesc = matchedPO.items.map(it => it.item_description || it.raw_material).filter(Boolean).join(', ');
      } else {
        poOrderedQty = parseFloat(matchedPO.qty) || 0;
        poUnit = matchedPO.unit || '';
        poDesc = matchedPO.raw_material || matchedPO.item_description || '';
      }
    }

    let igrReceivedQty = 0;
    let igrUnit = poUnit;
    let igrDesc = '';
    if (matchedIgr) {
      if (Array.isArray(matchedIgr.items) && matchedIgr.items.length > 0) {
        igrReceivedQty = matchedIgr.items.reduce((s, it) => s + (parseFloat(it.qty) || 0), 0);
        igrUnit = (matchedIgr.items[0] && matchedIgr.items[0].unit) || poUnit || '';
        igrDesc = matchedIgr.items.map(it => it.description || it.raw_material).filter(Boolean).join(', ');
      } else {
        igrReceivedQty = parseFloat(matchedIgr.qty) || 0;
        igrUnit = matchedIgr.unit || poUnit || '';
        igrDesc = matchedIgr.description || '';
      }
    }

    let totalReceivedForPO = igrReceivedQty;
    if (matchedPO && targetPoNo) {
      const allIgrsForPO = igrList.filter(g => cleanAlphaNum(g.po_no) && cleanAlphaNum(g.po_no) === targetPoNo);
      if (allIgrsForPO.length > 0) {
        const sumAll = allIgrsForPO.reduce((sum, g) => {
          const q = (Array.isArray(g.items) && g.items.length > 0)
            ? g.items.reduce((s, it) => s + (parseFloat(it.qty) || 0), 0)
            : (parseFloat(g.qty) || 0);
          return sum + q;
        }, 0);
        if (sumAll > 0) totalReceivedForPO = sumAll;
      }
    }

    if (!item.is_wo_linked && item.source !== 'wo') {
      const pendingItemBalance = poOrderedQty > 0 ? Math.max(0, poOrderedQty - totalReceivedForPO) : 0;
      item.ordered_qty = poOrderedQty;
      item.received_qty = igrReceivedQty;
      item.total_received_qty = totalReceivedForPO;
      item.pending_item_balance = pendingItemBalance;
      item.item_unit = igrUnit || poUnit || '';
      item.item_name = igrDesc || poDesc || '';
    }

    // Advanced payment detection
    const poTerms = matchedPO ? matchedPO.payment_terms : '';
    const igrTerms = matchedIgr ? matchedIgr.payment_terms : '';
    const isAdvance = /advance/i.test(item.payment_terms || '') || /advance/i.test(poTerms || '') || /advance/i.test(igrTerms || '');

    let advanceAmount = item.advance_amount || (matchedPO && matchedPO.advance_amount) || (matchedIgr && matchedIgr.advance_amount) || '';
    if (!advanceAmount) {
      advanceAmount = parseAdvAmt(item.payment_terms) || parseAdvAmt(poTerms) || parseAdvAmt(igrTerms) || '';
    }

    item.is_advance = isAdvance;
    item.advance_amount = advanceAmount;

    // Numeric advance paid during PO or IGR
    let advancePaidNum = 0;
    if (advanceAmount) {
      advancePaidNum = parseFloat(String(advanceAmount).replace(/[^0-9.]/g, '')) || 0;
    }
    item.advance_paid = advancePaidNum;

    // Total amount to be paid (from IGR invoice value / opening amount / PO total)
    const totalToPay = Number(item.opening_amount) || (matchedIgr ? Number(matchedIgr.invoice_value) : 0) || (matchedPO ? Number(matchedPO.total) : 0) || 0;
    item.total_amount = totalToPay;
    item.opening_amount = totalToPay;

    // Total paid so far = advance paid in PO or IGR + payments recorded in accounts_paid
    const totalPaidSoFar = advancePaidNum + (item.recorded_paid || 0);
    item.total_paid = totalPaidSoFar;

    // Calculate remaining balance to be paid
    const balanceToPay = Math.max(0, totalToPay - totalPaidSoFar);
    item.balance_amount = balanceToPay;
    item.pending_amount = balanceToPay;

    let creditDays = 30;
    if (item.due_days && typeof item.due_days === 'number' && item.due_days > 0 && !item.is_overdue) {
      creditDays = item.due_days;
      item.original_due_days = item.due_days;
    } else if (item.original_due_days && item.original_due_days > 0) {
      creditDays = item.original_due_days;
    } else if (item.payment_terms) {
      const cleanTerms = String(item.payment_terms).replace(/advance\s*(?:\(?paid:?\s*[\d,.]*\)?)?/i, '');
      const match = cleanTerms.match(/\d+/);
      if (match) creditDays = parseInt(match[0], 10);
      else creditDays = 30;
    }

    let invDate = new Date();
    if (item.date) {
      const parsed = new Date(String(item.date).split(' ')[0]);
      if (!isNaN(parsed.getTime())) invDate = parsed;
    }
    invDate.setHours(0, 0, 0, 0);

    let deadline = null;
    if (item.due_date) {
      const parsedDue = new Date(String(item.due_date).split(' ')[0]);
      if (!isNaN(parsedDue.getTime())) {
        parsedDue.setHours(0, 0, 0, 0);
        deadline = parsedDue;
      }
    }
    if (!deadline) {
      deadline = new Date(invDate.getTime() + creditDays * 24 * 60 * 60 * 1000);
    }

    const diffMs = deadline.getTime() - today.getTime();
    const diffDays = Math.ceil(diffMs / (24 * 60 * 60 * 1000));

    item.due_date_str = deadline.toISOString().split('T')[0];
    item.credit_days = creditDays;
    item.due_days = diffDays;
    item.is_overdue = (diffDays < 0 && (Number(item.pending_amount) > 0));
    item.overdue_days = diffDays < 0 ? Math.abs(diffDays) : 0;

    // Status logic: Paid (Complete), Pending (Partial Payment), or Pending Payment
    if (balanceToPay <= 0 && totalToPay > 0) {
      item.status = 'Paid';
      item.status_type = 'complete';
      item.status_display = 'Paid';
    } else if (totalPaidSoFar > 0) {
      item.status = 'Pending';
      item.status_type = 'partial';
      item.status_display = `Partially Paid (Paid: ₹${totalPaidSoFar.toLocaleString('en-IN')} | Bal: ₹${balanceToPay.toLocaleString('en-IN')})`;
    } else if (isAdvance) {
      item.status_type = 'advance';
      item.status = 'Pending Payment';
      item.status_display = `Pending Payment (Adv: ₹${advancePaidNum})`;
    } else {
      item.status = item.is_overdue ? 'Pending Payment (Overdue)' : 'Pending Payment';
      item.status_type = 'pending';
      item.status_display = item.status;
    }
  });

  // Filter: Keep ONLY records that have valid ordered and pending data
  const validResult = result.filter(item => {
    const hasOrdered = item.ordered_qty !== undefined && Number(item.ordered_qty) > 0;
    const hasPo = item.po_no && item.po_no !== '—';
    return Boolean(hasOrdered && hasPo);
  });

  validResult.forEach((item, idx) => {
    item.si_no = idx + 1;
  });

  return validResult;
}

/**
 * Daily Notification Engine for Accounts Payable:
 * For bills where payment is due or overdue and pending amount > 0,
 * sends 1 notification per day to Admin and Manager asking them to pay,
 * recurring everyday until the payment is cleared.
 */
function checkAndGeneratePayableDueNotifications() {
  try {
    const payables = getPayableData();
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayDateStr = today.toISOString().split('T')[0];

    if (!db.data.notifications) db.data.notifications = [];
    if (!db.data.autoInc) db.data.autoInc = {};
    if (!db.data.autoInc.notifications) db.data.autoInc.notifications = 1;

    // Filter items with pending amount > 0 and due today or overdue
    const dueOrOverdueItems = payables.filter(item => {
      const pendingAmt = Number(item.pending_amount);
      if (isNaN(pendingAmt) || pendingAmt <= 0) return false;
      return Boolean(item.is_overdue || (typeof item.due_days === 'number' && item.due_days <= 0));
    });

    let createdCount = 0;

    dueOrOverdueItems.forEach(item => {
      const refId = String(item.ref_no || item.id || item.po_no || 'UNKNOWN');
      const branch = (item.branch || 'maalur').toLowerCase();
      const pendingAmt = Number(item.pending_amount) || 0;
      const supplierName = item.supplier_name || 'Supplier';
      const dueDateDisplay = item.due_date_str || 'Due Date';
      const isOverdue = Boolean(item.is_overdue || (typeof item.due_days === 'number' && item.due_days < 0));
      const overdueDays = item.overdue_days || (item.due_days < 0 ? Math.abs(item.due_days) : 0);

      let msg = '';
      if (isOverdue) {
        msg = `🚨 Overdue Payment Alert: Payment of ₹${pendingAmt.toLocaleString('en-IN')} to ${supplierName} (Ref: ${item.ref_no || '—'}, PO: ${item.po_no || '—'}) was due on ${dueDateDisplay} and is ${overdueDays}d overdue. Please clear this payment.`;
      } else {
        msg = `⏰ Payment Due Today: Payment of ₹${pendingAmt.toLocaleString('en-IN')} to ${supplierName} (Ref: ${item.ref_no || '—'}, PO: ${item.po_no || '—'}) is due today (${dueDateDisplay}). Please arrange payment.`;
      }

      const now = new Date().toISOString();
      const accountsUser = (db.data.users || []).find(u => (u.role || '').toLowerCase() === 'accounts' && (u.branch || '').toLowerCase() === branch);
      const accountsSenderId = accountsUser ? accountsUser.id : 0;

      // Find existing notification for admin
      const existingAdminNotif = db.data.notifications.find(n =>
        n.entry_type === 'payable_due' &&
        String(n.entry_id) === String(refId) &&
        n.role === 'admin' &&
        (!n.branch || (n.branch || '').toLowerCase() === branch)
      );

      if (existingAdminNotif) {
        existingAdminNotif.message = msg;
        existingAdminNotif.expires_at = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
        if (accountsSenderId && (!existingAdminNotif.sender_id || existingAdminNotif.sender_id === 0)) {
          existingAdminNotif.sender_id = accountsSenderId;
        }
      } else {
        db.data.notifications.push({
          id: db.data.autoInc.notifications++,
          sender_id: accountsSenderId,
          sender_name: 'Accounts Dept',
          target_user_id: null,
          target_user_name: 'Admin',
          role: 'admin',
          dept: 'accounts',
          branch: branch,
          type: 'accounts',
          entry_type: 'payable_due',
          entry_id: refId,
          message: msg,
          validity: '1week',
          expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
          is_read: 0,
          created_at: now
        });
        createdCount++;
      }

      // Find existing notification for manager
      const existingManagerNotif = db.data.notifications.find(n =>
        n.entry_type === 'payable_due' &&
        String(n.entry_id) === String(refId) &&
        n.role === 'manager' &&
        (n.branch || '').toLowerCase() === branch
      );

      if (existingManagerNotif) {
        existingManagerNotif.message = msg;
        existingManagerNotif.expires_at = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
        if (accountsSenderId && (!existingManagerNotif.sender_id || existingManagerNotif.sender_id === 0)) {
          existingManagerNotif.sender_id = accountsSenderId;
        }
      } else {
        db.data.notifications.push({
          id: db.data.autoInc.notifications++,
          sender_id: accountsSenderId,
          sender_name: 'Accounts Dept',
          target_user_id: null,
          target_user_name: 'Manager',
          role: 'manager',
          dept: 'accounts',
          branch: branch,
          type: 'accounts',
          entry_type: 'payable_due',
          entry_id: refId,
          message: msg,
          validity: '1week',
          expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
          is_read: 0,
          created_at: now
        });
        createdCount++;
      }
    });

    // Auto-mark notifications as cleared/read if payment balance has been completed
    const clearedItems = payables.filter(item => Number(item.pending_amount) <= 0);
    clearedItems.forEach(item => {
      const refId = String(item.ref_no || item.id || item.po_no || '');
      if (!refId) return;
      db.data.notifications.forEach(n => {
        if (n.entry_type === 'payable_due' && n.entry_id === refId && n.is_read === 0) {
          n.is_read = 1;
        }
      });
    });

    if (createdCount > 0 && typeof db.saveData === 'function') {
      db.saveData();
    }
  } catch (err) {
    console.error('Error in checkAndGeneratePayableDueNotifications:', err);
  }
}
function getReceivableData() {
  syncWithDiskIfCleared();
  if (!db.data.accounts_receivable) db.data.accounts_receivable = [];
  if (!db.data.accounts_received) db.data.accounts_received = [];

  // Derive Accounts Receivable directly from Billing Data (Tally Sales Register)
  // Group by Party Name and Site: if it's the same site and party name, add the amount and show the total amount to be received
  const billingList = getBillingData();
  const sitePartyMap = new Map();

  billingList.forEach((b, idx) => {
    const invNo = String(b.invoice_no || '').trim();
    const otfNo = String(b.otf || '').trim();
    const party = String(b.party_name || b.customer_name || 'Unknown Client').trim();
    const site = String(b.site || '—').trim();
    const branch = (b.branch || 'maalur').toLowerCase().trim();
    const month = b.month || (b.date ? getMonthNameFromDate(b.date) : 'September');
    let year = b.year;
    if (!year && b.date) {
      const match = String(b.date).match(/\b(20\d\d)\b/);
      if (match) year = match[1];
    }
    if (!year) year = String(new Date().getFullYear());

    // Group separately per invoice (branch + party name + site + invoice number)
    const partyKey = party.toLowerCase();
    const siteKey = site.toLowerCase();
    const invKey = (invNo && invNo !== '—') ? invNo.toLowerCase() : `row_${b.id || idx}`;
    const groupKey = `${branch}___${partyKey}___${siteKey}___${invKey}`;

    if (!sitePartyMap.has(groupKey)) {
      sitePartyMap.set(groupKey, {
        id: `ar_inv_${branch}_${partyKey.replace(/[^a-z0-9]/g, '_')}_${siteKey.replace(/[^a-z0-9]/g, '_')}_${invKey.replace(/[^a-z0-9]/g, '_')}`,
        otf_set: new Set(),
        invoice_set: new Set(),
        party_name: party,
        customer_name: party,
        site: site,
        amount: 0,
        opening_amount: 0,
        pending_amount: 0,
        total_amount: 0,
        date: b.date || '',
        month: month,
        year: String(year),
        branch: branch,
        category: 'Customers',
        items_count: 0,
        items: [],
        source: 'billing'
      });
    }

    const rec = sitePartyMap.get(groupKey);
    if (otfNo && otfNo !== '—') rec.otf_set.add(otfNo);
    if (invNo && invNo !== '—') rec.invoice_set.add(invNo);

    const itemTotal = parseFloat(b.total) || 0;
    rec.amount += itemTotal;
    rec.opening_amount += itemTotal;
    rec.pending_amount += itemTotal;
    rec.total_amount += itemTotal;
    rec.items_count += 1;
    rec.items.push(b);
    if (!rec.date && b.date) rec.date = b.date;
  });

  const billingReceivables = Array.from(sitePartyMap.values()).map(r => {
    r.otf_no = Array.from(r.otf_set).join(', ') || '—';
    r.otf = r.otf_no;
    r.invoice_no = Array.from(r.invoice_set).join(', ') || '—';
    r.invoice = r.invoice_no;
    r.ref_no = r.invoice_no !== '—' ? r.invoice_no : r.otf_no;
    r.invoices_count = r.invoice_set.size;
    r.invoices_list = Array.from(r.invoice_set);
    delete r.otf_set;
    delete r.invoice_set;
    return r;
  });

  // Also include any custom manual uploads from accounts_receivable if not duplicate
  const manualReceivables = (db.data.accounts_receivable || []).filter(mr => {
    const mParty = String(mr.party_name || mr.customer_name || '').trim().toLowerCase();
    const mSite = String(mr.site || '—').trim().toLowerCase();
    const mInv = String(mr.invoice_no || mr.invoice || mr.ref_no || '').trim().toLowerCase();
    return !sitePartyMap.has(`${(mr.branch || 'maalur').toLowerCase()}___${mParty}___${mSite}___${mInv}`);
  }).map((mr, idx) => ({
    id: mr.id || `ar_man_${idx}`,
    otf_no: mr.otf_no || mr.otf || '—',
    otf: mr.otf_no || mr.otf || '—',
    invoice_no: mr.invoice_no || mr.ref_no || '—',
    invoice: mr.invoice_no || mr.ref_no || '—',
    ref_no: mr.ref_no || mr.invoice_no || '—',
    party_name: mr.party_name || mr.customer_name || 'Unknown Client',
    customer_name: mr.customer_name || mr.party_name || 'Unknown Client',
    site: mr.site || '—',
    amount: parseFloat(mr.pending_amount) || parseFloat(mr.opening_amount) || 0,
    opening_amount: parseFloat(mr.opening_amount) || parseFloat(mr.pending_amount) || 0,
    pending_amount: parseFloat(mr.pending_amount) || parseFloat(mr.opening_amount) || 0,
    total_amount: parseFloat(mr.opening_amount) || parseFloat(mr.pending_amount) || 0,
    date: mr.date || '',
    month: mr.month || getMonthNameFromDate(mr.date),
    year: String(mr.year || (mr.date ? mr.date.split('-')[0] : new Date().getFullYear())),
    branch: (mr.branch || 'maalur').toLowerCase(),
    category: mr.category || 'Customers',
    items_count: 1,
    invoices_count: 1,
    source: 'upload'
  }));

  const allList = [...billingReceivables, ...manualReceivables];

  // Match against accounts_received collections
  const allReceived = db.data.accounts_received || [];
  allList.forEach((inv, idx) => {
    inv.si_no = idx + 1;
    const invList = (inv.invoices_list || [inv.invoice_no]).map(i => String(i).replace(/[^a-z0-9]/gi, '').toLowerCase());
    const partyClean = String(inv.party_name || '').trim().toLowerCase();
    const siteClean = String(inv.site || '').trim().toLowerCase();

    const matchingReceived = allReceived.filter(rc => {
      const rcBranch = String(rc.branch || '').trim().toLowerCase();
      if (rcBranch && inv.branch && rcBranch !== String(inv.branch).trim().toLowerCase()) return false;

      if (rc.receivable_id && inv.id && String(rc.receivable_id) === String(inv.id)) return true;

      const rcInv = String(rc.invoice_no || rc.ref_no || '').replace(/[^a-z0-9]/gi, '').toLowerCase();
      if (rcInv) {
        return invList.includes(rcInv);
      }

      if (rc.receivable_id && !String(rc.receivable_id).startsWith('ar_site_')) return false;

      const rcParty = String(rc.party_name || rc.customer_name || '').trim().toLowerCase();
      const rcSite = String(rc.site || '').trim().toLowerCase();
      if (partyClean && rcParty && (partyClean === rcParty || partyClean.includes(rcParty) || rcParty.includes(partyClean))) {
        if (siteClean !== '—' && rcSite && rcSite !== '—') {
          return siteClean === rcSite || siteClean.includes(rcSite) || rcSite.includes(siteClean);
        }
        return true;
      }
      return false;
    });

    const totalCollected = matchingReceived.reduce((sum, rc) => sum + (parseFloat(rc.amount) || 0), 0);
    inv.total_received = totalCollected;
    inv.pending_amount = Math.max(0, inv.opening_amount - totalCollected);
    inv.balance_amount = inv.pending_amount;
    inv.amount = inv.pending_amount;
    inv.status = inv.pending_amount <= 0 && inv.opening_amount > 0 ? 'Received' : (totalCollected > 0 ? 'Partial' : 'Pending');
  });

  return allList;
}
function getPaidData() {
  syncWithDiskIfCleared();
  if (!db.data.accounts_paid) db.data.accounts_paid = [];
  return db.data.accounts_paid;
}
function getReceivedData() {
  syncWithDiskIfCleared();
  if (!db.data.accounts_received) db.data.accounts_received = [];
  return db.data.accounts_received;
}
function getUploadedTallySheets() {
  syncWithDiskIfCleared();
  if (!db.data.uploaded_tally_sheets) db.data.uploaded_tally_sheets = [];
  if (!db.data.autoInc) db.data.autoInc = {};
  if (!db.data.autoInc.uploaded_tally_sheets) db.data.autoInc.uploaded_tally_sheets = 1;
  return db.data.uploaded_tally_sheets;
}
function getCommercialData() {
  syncWithDiskIfCleared();
  if (!db.data.commercial_data_sheet) db.data.commercial_data_sheet = [];
  if (!db.data.commercial_deleted_ids) db.data.commercial_deleted_ids = [];

  const baseline = loadBaselineCommercialRecords();
  const deletedSet = new Set(db.data.commercial_deleted_ids || []);
  const manualList = db.data.commercial_data_sheet || [];

  const manualMap = new Map();
  const newManuals = [];
  manualList.forEach(m => {
    const inv = String(m.invoice_no || '').trim();
    const otf = String(m.otf_no || '').trim();
    const key = (inv && otf) 
      ? `${inv}_${otf}`.toLowerCase() 
      : (m.key || `po_${String(m.customer_po_no || '').trim()}_${String(m.project_name || '').trim()}_${String(m.site || '').trim()}`.toLowerCase());
    
    if (m.id && baseline.some(b => b.id === m.id)) {
      manualMap.set(m.id, m);
    } else if (key && key !== 'po__' && baseline.some(b => b.key === key)) {
      manualMap.set(key, m);
    } else {
      newManuals.push(m);
    }
  });

  const merged = [];
  // 1. New manual entries on top
  newManuals.forEach(m => {
    if (!deletedSet.has(m.id)) {
      merged.push({
        ...m,
        basic_amount: parseFloat(m.basic_amount) || 0,
        with_gst: parseFloat(m.with_gst) || parseFloat(m.total) || 0,
        total: parseFloat(m.total) || parseFloat(m.with_gst) || 0,
        round_off: parseFloat(m.round_off) || 0,
        grand_total: parseFloat(m.grand_total) || 0,
        transport_bill: parseFloat(m.transport_bill) || 0
      });
    }
  });

  // 2. Baseline entries
  baseline.forEach(b => {
    if (deletedSet.has(b.id)) return;
    if (manualMap.has(b.id)) {
      merged.push({ ...b, ...manualMap.get(b.id) });
    } else if (manualMap.has(b.key)) {
      merged.push({ ...b, ...manualMap.get(b.key) });
    } else {
      merged.push(b);
    }
  });

  return merged;
}

function saveTallySheetRecord({ file, category, month, year, branch, user, totalItems, totalAmount, previousRows }) {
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
    total_revenue: totalAmount || 0,
    previous_rows: Array.isArray(previousRows) ? previousRows : []
  };

  db.data.uploaded_tally_sheets.unshift(record);
  db.saveData();
  return record;
}

// ═════════════════════════════════════════════════════════════════════════════
// DATE PARSING & FILTERING HELPERS ACROSS ACCOUNTS DATA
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

function parseDateValue(val) {
  if (!val) return null;
  const s = String(val).trim();
  if (!s) return null;
  const isoMatch = s.match(/^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})/);
  if (isoMatch) {
    return new Date(parseInt(isoMatch[1], 10), parseInt(isoMatch[2], 10) - 1, parseInt(isoMatch[3], 10)).getTime();
  }
  const dmyMatch = s.match(/^(\d{1,2})[-\/](\d{1,2})[-\/](\d{4})/);
  if (dmyMatch) {
    return new Date(parseInt(dmyMatch[3], 10), parseInt(dmyMatch[2], 10) - 1, parseInt(dmyMatch[1], 10)).getTime();
  }
  const d = new Date(s).getTime();
  return isNaN(d) ? null : d;
}

function getItemDateValue(item) {
  if (!item) return null;
  const dVal = parseDateValue(item.date);
  if (dVal !== null) return dVal;

  if (item.month) {
    const mLower = String(item.month).trim().toLowerCase();
    const monthNum = MONTH_ORDER_MAP[mLower];
    if (monthNum) {
      let y = parseInt(item.year, 10);
      if (isNaN(y) || y < 2000 || y > 2100) {
        y = new Date().getFullYear();
      }
      return new Date(y, monthNum - 1, 1).getTime();
    }
  }
  return null;
}

function filterAccountsList(list, { month, year, branch, from_date, to_date, party }) {
  let filtered = list || [];

  if (branch && branch !== 'all') {
    filtered = filtered.filter(item => !item.branch || item.branch.toLowerCase() === branch.toLowerCase());
  }

  const hasDateRange = Boolean(from_date || to_date);
  if (hasDateRange) {
    const fTime = from_date ? parseDateValue(from_date) : null;
    const tVal = to_date ? parseDateValue(to_date) : null;
    const tTime = tVal ? (tVal + 24 * 60 * 60 * 1000 - 1) : null;

    filtered = filtered.filter(item => {
      const d = getItemDateValue(item);
      if (d === null) return true;
      if (fTime !== null && d < fTime) return false;
      if (tTime !== null && d > tTime) return false;
      return true;
    });
  } else {
    if (month && month !== 'all') {
      filtered = filtered.filter(item => (item.month || '').toLowerCase() === month.toLowerCase());
    }
    if (year && year !== 'all') {
      filtered = filtered.filter(item => String(item.date || item.year || '').includes(year));
    }
  }

  if (party && party !== 'all') {
    const pLow = party.toLowerCase().trim();
    filtered = filtered.filter(item => {
      const pName = (item.supplier_name || item.customer_name || item.party_name || '').toLowerCase().trim();
      return pName === pLow || pName.includes(pLow);
    });
  }

  return filtered;
}

/**
 * Helper to determine if an accounts payable record is unpaid.
 * An item is unpaid if its pending amount > 0 and its status is not complete/settled.
 */
function isPayableUnpaid(item) {
  if (!item) return false;
  const pAmt = (item.pending_amount !== undefined && item.pending_amount !== null && !isNaN(item.pending_amount))
    ? parseFloat(item.pending_amount)
    : (parseFloat(item.opening_amount) || 0);

  if (pAmt <= 0) return false;

  const s = String(item.status || '').toLowerCase().trim();
  if (s === 'complete payment' || s === 'fully paid' || s === 'settled' || s === 'completed' || s === 'paid') {
    return false;
  }
  return true;
}

/**
 * Filter Accounts Payable list with carry-forward support:
 * - Unpaid payables continue to carry forward into subsequent months until and unless paid.
 * - When filtering by month & year:
 *   1. Bills invoiced in that exact month & year are always included.
 *   2. Bills invoiced in ANY prior month continue into this month until and unless paid.
 *   3. Bills invoiced in future months relative to this target period are excluded.
 * - When filtering by year only:
 *   1. Bills invoiced in that year are included.
 *   2. Bills invoiced in prior years that remain unpaid continue forward.
 *   3. Bills from future years are excluded.
 * - When filtering by date range (from_date / to_date):
 *   1. Bills with invoice date <= to_date that are unpaid continue forward.
 *   2. Bills within [from_date, to_date] are included.
 * - Branch and Party filters are applied.
 */
function filterPayableList(list, { month, year, branch, from_date, to_date, party }) {
  let filtered = (list || []).map(it => ({ ...it }));

  // Branch filter
  if (branch && branch !== 'all') {
    const bLower = branch.toLowerCase().trim();
    filtered = filtered.filter(item => !item.branch || item.branch.toLowerCase().trim() === bLower);
  }

  // Party / Supplier filter
  if (party && party !== 'all') {
    const pLow = party.toLowerCase().trim();
    filtered = filtered.filter(item => {
      const pName = (item.supplier_name || item.party_name || item.customer_name || '').toLowerCase().trim();
      return pName === pLow || pName.includes(pLow);
    });
  }

  const hasDateRange = Boolean(from_date || to_date);
  if (hasDateRange) {
    const fTime = from_date ? parseDateValue(from_date) : null;
    const tVal = to_date ? parseDateValue(to_date) : null;
    const tTime = tVal ? (tVal + 24 * 60 * 60 * 1000 - 1) : null;

    filtered = filtered.filter(item => {
      const d = getItemDateValue(item);
      const unpaid = isPayableUnpaid(item);

      if (tTime !== null && d !== null && d > tTime) return false;

      if ((fTime === null || (d !== null && d >= fTime)) && (tTime === null || (d !== null && d <= tTime))) {
        return true;
      }

      if (fTime !== null && d !== null && d < fTime) {
        if (unpaid) {
          item.is_carried_forward = true;
          item.origin_month = item.month || '';
          item.origin_year = item.year || '';
          return true;
        }
        return false;
      }

      return unpaid;
    });
    return filtered;
  }

  const isAllMonths = !month || month === 'all';
  const isAllYears = !year || year === 'all';

  if (isAllMonths && isAllYears) {
    return filtered;
  }

  const tm = (!isAllMonths && MONTH_ORDER_MAP[String(month).trim().toLowerCase()])
    ? MONTH_ORDER_MAP[String(month).trim().toLowerCase()]
    : null;
  const ty = (!isAllYears && !isNaN(parseInt(year, 10)))
    ? parseInt(year, 10)
    : null;

  filtered = filtered.filter(item => {
    const unpaid = isPayableUnpaid(item);
    const itemPeriod = getItemPeriodKey(item);

    if (tm && ty) {
      const targetPeriod = ty * 12 + tm;
      // Future bill: not yet invoiced as of target month
      if (itemPeriod > targetPeriod) {
        return false;
      }
      // Created in this target month: always show
      if (itemPeriod === targetPeriod) {
        item.is_carried_forward = false;
        return true;
      }
      // Created in a prior month: continues until and unless paid!
      if (unpaid) {
        item.is_carried_forward = true;
        item.origin_month = item.month || '';
        item.origin_year = item.year || '';
        return true;
      }
      // If payment was recorded against this bill in THIS target month, also show in this month
      const hasPaymentInTargetMonth = (item.payment_records || []).some(p => {
        const pPeriod = getItemPeriodKey(p);
        return pPeriod === targetPeriod;
      });
      if (hasPaymentInTargetMonth) {
        item.is_carried_forward = true;
        item.origin_month = item.month || '';
        item.origin_year = item.year || '';
        return true;
      }
      return false;
    } else if (tm && !ty) {
      const itemMonthNum = (itemPeriod % 12) || 12;
      if (itemMonthNum === tm) {
        item.is_carried_forward = false;
        return true;
      }
      if (unpaid) {
        item.is_carried_forward = true;
        item.origin_month = item.month || '';
        item.origin_year = item.year || '';
        return true;
      }
      const hasPaymentInTargetMonth = (item.payment_records || []).some(p => {
        const pMonthNum = (getItemPeriodKey(p) % 12) || 12;
        return pMonthNum === tm;
      });
      if (hasPaymentInTargetMonth) {
        item.is_carried_forward = true;
        item.origin_month = item.month || '';
        item.origin_year = item.year || '';
        return true;
      }
      return false;
    } else if (!tm && ty) {
      const itemYear = Math.floor((itemPeriod - 1) / 12);
      if (itemYear === ty) {
        return true;
      }
      if (itemYear < ty && unpaid) {
        item.is_carried_forward = true;
        item.origin_month = item.month || '';
        item.origin_year = item.year || '';
        return true;
      }
      const hasPaymentInTargetYear = (item.payment_records || []).some(p => {
        const pYear = Math.floor((getItemPeriodKey(p) - 1) / 12);
        return pYear === ty;
      });
      if (hasPaymentInTargetYear) {
        item.is_carried_forward = true;
        item.origin_month = item.month || '';
        item.origin_year = item.year || '';
        return true;
      }
      return false;
    }

    return true;
  });

  return filtered;
}

/**
 * Helper to determine if an accounts receivable record is unpaid / uncollected.
 */
function isReceivableUnpaid(item) {
  if (!item) return false;
  const pAmt = (item.pending_amount !== undefined && item.pending_amount !== null && !isNaN(item.pending_amount))
    ? parseFloat(item.pending_amount)
    : (parseFloat(item.amount) || parseFloat(item.opening_amount) || 0);

  if (pAmt <= 0) return false;

  const s = String(item.status || '').toLowerCase().trim();
  if (s === 'complete payment' || s === 'fully paid' || s === 'settled' || s === 'completed' || s === 'paid' || s === 'fully received' || s === 'received') {
    return false;
  }
  return true;
}

/**
 * Filter Accounts Receivable list with carry-forward support:
 * - Unpaid client receivables continue to carry forward into subsequent months until and unless fully paid.
 */
function filterReceivableList(list, { month, year, branch, from_date, to_date, party }) {
  let filtered = (list || []).map(it => ({ ...it }));

  if (branch && branch !== 'all') {
    const bLower = branch.toLowerCase().trim();
    filtered = filtered.filter(item => !item.branch || item.branch.toLowerCase().trim() === bLower);
  }

  if (party && party !== 'all') {
    const pLow = party.toLowerCase().trim();
    filtered = filtered.filter(item => {
      const pName = (item.customer_name || item.party_name || item.client_name || '').toLowerCase().trim();
      return pName === pLow || pName.includes(pLow);
    });
  }

  const hasDateRange = Boolean(from_date || to_date);
  if (hasDateRange) {
    const fTime = from_date ? parseDateValue(from_date) : null;
    const tVal = to_date ? parseDateValue(to_date) : null;
    const tTime = tVal ? (tVal + 24 * 60 * 60 * 1000 - 1) : null;

    filtered = filtered.filter(item => {
      const d = getItemDateValue(item);
      const unpaid = isReceivableUnpaid(item);

      if (tTime !== null && d !== null && d > tTime) return false;

      if ((fTime === null || (d !== null && d >= fTime)) && (tTime === null || (d !== null && d <= tTime))) {
        return true;
      }

      if (fTime !== null && d !== null && d < fTime) {
        if (unpaid) {
          item.is_carried_forward = true;
          item.origin_month = item.month || '';
          item.origin_year = item.year || '';
          return true;
        }
        return false;
      }

      return unpaid;
    });
    return filtered;
  }

  const isAllMonths = !month || month === 'all';
  const isAllYears = !year || year === 'all';

  if (isAllMonths && isAllYears) {
    return filtered;
  }

  const tm = (!isAllMonths && MONTH_ORDER_MAP[String(month).trim().toLowerCase()])
    ? MONTH_ORDER_MAP[String(month).trim().toLowerCase()]
    : null;
  const ty = (!isAllYears && !isNaN(parseInt(year, 10)))
    ? parseInt(year, 10)
    : null;

  filtered = filtered.filter(item => {
    const unpaid = isReceivableUnpaid(item);
    const itemPeriod = getItemPeriodKey(item);

    if (tm && ty) {
      const targetPeriod = ty * 12 + tm;
      if (itemPeriod > targetPeriod) return false;
      if (itemPeriod === targetPeriod) {
        item.is_carried_forward = false;
        return true;
      }
      if (unpaid) {
        item.is_carried_forward = true;
        item.origin_month = item.month || '';
        item.origin_year = item.year || '';
        return true;
      }
      return false;
    } else if (tm && !ty) {
      const itemMonthNum = (itemPeriod % 12) || 12;
      if (itemMonthNum === tm) {
        item.is_carried_forward = false;
        return true;
      }
      if (unpaid) {
        item.is_carried_forward = true;
        item.origin_month = item.month || '';
        item.origin_year = item.year || '';
        return true;
      }
      return false;
    } else if (!tm && ty) {
      const itemYear = Math.floor((itemPeriod - 1) / 12);
      if (itemYear === ty) return true;
      if (itemYear < ty && unpaid) {
        item.is_carried_forward = true;
        item.origin_month = item.month || '';
        item.origin_year = item.year || '';
        return true;
      }
      return false;
    }

    return true;
  });

  return filtered;
}

// ═════════════════════════════════════════════════════════════════════════════
// 1. BILLING DATA ROUTES
// ═════════════════════════════════════════════════════════════════════════════

router.get('/billing-data', auth, (req, res) => {
  try {
    const { month, year, branch, from_date, to_date } = req.query;
    let list = filterAccountsList(getBillingData(), { month, year, branch, from_date, to_date });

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

    const isSamePeriod = item => item.month === month && String(item.date || item.year || '').includes(sheetYear) && (item.branch || 'maalur').toLowerCase() === branch;
    const previousRows = db.data.accounts_billing.filter(isSamePeriod);
    db.data.accounts_billing = db.data.accounts_billing.filter(item => !isSamePeriod(item));

    const totalRev = formattedRows.reduce((sum, r) => sum + r.total, 0);
    const sheetRec = saveTallySheetRecord({
      file: req.file,
      category: 'billing',
      month: month,
      year: sheetYear,
      branch: branch,
      user: req.user,
      totalItems: formattedRows.length,
      totalAmount: totalRev,
      previousRows
    });
    formattedRows.forEach(r => { r.tally_sheet_id = sheetRec.id; });
    db.data.accounts_billing.push(...formattedRows);
    db.saveData();
    syncCommercialWorkbookFile();

    const msg = `📥 Tally Sales Sheet uploaded for ${month} (${formattedRows.length} items, Total: ₹${totalRev.toLocaleString('en-IN')})`;
    const nowNotif = new Date().toISOString();
    const uploaderRole = (req.user && req.user.role || '').toLowerCase();
    const uploaderId = req.user ? req.user.id : 0;
    const uploaderName = req.user ? (req.user.full_name || req.user.username || 'Accounts Dept') : 'Accounts Dept';
    if (!db.data.notifications) db.data.notifications = [];
    if (!db.data.autoInc) db.data.autoInc = {};
    if (!db.data.autoInc.notifications) db.data.autoInc.notifications = 1;
    if (uploaderRole !== 'admin') {
      db.data.notifications.push({
        id: db.data.autoInc.notifications++,
        sender_id: uploaderId,
        sender_name: uploaderName,
        target_user_id: null,
        target_user_name: 'Admin',
        role: 'admin',
        dept: 'accounts',
        branch: (branch || 'maalur').toLowerCase(),
        type: 'accounts',
        message: msg,
        is_read: 0,
        created_at: nowNotif
      });
    }
    if (uploaderRole !== 'manager') {
      db.data.notifications.push({
        id: db.data.autoInc.notifications++,
        sender_id: uploaderId,
        sender_name: uploaderName,
        target_user_id: null,
        target_user_name: 'Manager',
        role: 'manager',
        dept: 'accounts',
        branch: (branch || 'maalur').toLowerCase(),
        type: 'accounts',
        message: msg,
        is_read: 0,
        created_at: nowNotif
      });
    }
    if (uploaderRole !== 'accounts') {
      db.data.notifications.push({
        id: db.data.autoInc.notifications++,
        sender_id: uploaderId,
        sender_name: uploaderName,
        target_user_id: null,
        target_user_name: 'Accounts Dept',
        role: 'accounts',
        dept: 'accounts',
        branch: (branch || 'maalur').toLowerCase(),
        type: 'accounts',
        message: msg,
        is_read: 0,
        created_at: nowNotif
      });
    }
    db.saveData();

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
    checkAndGeneratePayableDueNotifications();
    const { month, year, branch, from_date, to_date } = req.query;
    let list = filterPayableList(getPayableData(), { month, year, branch, from_date, to_date, party: req.query.party });

    const totalPayable = list.reduce((sum, item) => {
      const p = (item.pending_amount !== undefined && item.pending_amount !== null && !isNaN(item.pending_amount))
        ? parseFloat(item.pending_amount)
        : (parseFloat(item.opening_amount) || 0);
      return sum + p;
    }, 0);
    const totalBills = list.length;
    const uniqueSuppliers = new Set(list.map(i => i.supplier_name).filter(Boolean)).size;
    const overdueCount = list.filter(i => i.is_overdue).length;

    res.json({
      count: list.length,
      total_payable: totalPayable,
      total_bills: totalBills,
      total_suppliers: uniqueSuppliers,
      total_overdue: overdueCount,
      data: list
    });
  } catch (err) {
    console.error('GET /api/accounts/payable-data error:', err);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/accounts/po-details/:po_no — Fetch complete Purchase Order details for modal display
router.get('/po-details/:po_no', auth, (req, res) => {
  try {
    const rawPoNo = req.params.po_no;
    if (!rawPoNo) return res.status(400).json({ error: 'PO number is required' });
    const poNo = decodeURIComponent(rawPoNo).trim();

    if (!db.data.purchase_po) db.data.purchase_po = [];
    if (!db.data.purchase_igr) db.data.purchase_igr = [];

    // 1. Search in purchase_po
    const po = db.data.purchase_po.find(p => (p.po_no || '').toLowerCase() === poNo.toLowerCase());
    if (po) {
      return res.json({ success: true, po });
    }

    // 1b. Search in purchase_wo
    const wo = (db.data.purchase_wo || []).find(w => (w.wo_no || '').toLowerCase() === poNo.toLowerCase());
    if (wo) {
      return res.json({
        success: true,
        po: {
          ...wo,
          po_no: wo.wo_no || poNo,
          po_date: wo.wo_date || wo.date,
          supplier: wo.vendor_name || wo.contractor_vendor || wo.supplier || 'Contractor',
          supplier_address: wo.vendor_address || wo.supplier_address || '—',
          delivery_address: wo.site_address || wo.delivery_address || '—',
          delivery_name: wo.site_contact_name || wo.delivery_name || '—',
          delivery_mobile: wo.site_mobile || wo.delivery_mobile || '—',
          delivery_date: wo.work_date || wo.delivery_date || wo.date
        }
      });
    }

    // 2. Search in purchase_igr if not directly in purchase_po
    const igr = db.data.purchase_igr.find(g => (g.po_no || '').toLowerCase() === poNo.toLowerCase());
    if (igr) {
      const reconstructedPO = {
        po_no: igr.po_no || poNo,
        po_date: igr.date,
        date: igr.date,
        month: igr.month,
        branch: igr.branch,
        supplier: igr.supplier_name,
        supplier_address: '—',
        payment_terms: igr.payment_terms || '30 days',
        warehouse: 'Camduct Warehouse',
        kind_attn: 'Purchase Department',
        billing_address: 'Plot No. 94, KIADB Industrial Area, Malur,\n3rd phase, Sy No. 72, Nosigere village Kasaba Hobli,\nMALUR, Karnataka, 563130, India',
        billing_name: 'Deepak KV',
        billing_mobile: '9845013267',
        delivery_address: 'Plot No. 94, KIADB Industrial Area, Malur,\n3rd phase, Sy No. 72, Nosigere village Kasaba Hobli,\nMALUR, Karnataka, 563130, India',
        delivery_name: 'NAVEEN KUMAR S',
        delivery_mobile: '9845595113',
        delivery_date: igr.date,
        basic: igr.material_value || 0,
        cgst: igr.cgst || 0,
        sgst: igr.sgst || 0,
        igst: igr.igst || 0,
        trans_as_invoice: igr.transport || 0,
        round_off: igr.round_off || 0,
        total: igr.invoice_value || 0,
        remarks: igr.description || '',
        items: (igr.items && igr.items.length > 0) ? igr.items.map((it, idx) => ({
          item_index: idx + 1,
          raw_material: it.description,
          item_description: it.description,
          hsn_code: '-',
          qty: it.qty || 1,
          unit: it.unit || 'NOS',
          rate: it.rate || it.material_value,
          basic: it.material_value || 0
        })) : [{
          item_index: 1,
          raw_material: igr.description || 'Goods Inward Item',
          item_description: igr.description || 'Goods Inward Item',
          hsn_code: '-',
          qty: 1,
          unit: 'LOT',
          rate: igr.material_value || igr.invoice_value,
          basic: igr.material_value || igr.invoice_value
        }],
        moderation_status: 'approved'
      };
      return res.json({ success: true, po: reconstructedPO });
    }

    res.status(404).json({ error: `Purchase Order '${poNo}' not found.` });
  } catch (err) {
    console.error('GET /api/accounts/po-details error:', err);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/accounts/record-payment — Record a payment against an Accounts Payable bill
router.post('/record-payment', auth, (req, res) => {
  try {
    syncWithDiskIfCleared();
    if (!db.data.accounts_paid) db.data.accounts_paid = [];
    if (!db.data.accounts_payable) db.data.accounts_payable = [];

    const {
      payable_id,
      po_no,
      igr_id,
      ref_no,
      supplier_name,
      category,
      ordered_qty,
      received_qty,
      pending_item_balance,
      item_unit,
      total_amount,
      payment_type, // 'full', 'half', 'remaining'
      payment_amount,
      payment_date,
      payment_mode,
      payment_notes,
      branch
    } = req.body;

    const amt = parseFloat(payment_amount);
    if (isNaN(amt) || amt <= 0) {
      return res.status(400).json({ error: 'Payment amount must be greater than 0' });
    }

    const payDate = payment_date || new Date().toISOString().split('T')[0];
    const targetBranch = (branch || (req.user && req.user.branch) || 'maalur').toLowerCase();

    // Check current balance from getPayableData
    const allPayables = getPayableData();
    const cleanStr = s => String(s || '').trim().toLowerCase();
    const cleanAlphaNum = s => cleanStr(s).replace(/[^a-z0-9]/g, '');

    const targetItem = allPayables.find(item => {
      if (payable_id && String(item.id) === String(payable_id)) return true;
      if (po_no && cleanAlphaNum(item.po_no) === cleanAlphaNum(po_no)) return true;
      if (igr_id && String(item.igr_id) === String(igr_id)) return true;
      if (ref_no && cleanAlphaNum(item.ref_no) === cleanAlphaNum(ref_no) && cleanStr(item.supplier_name) === cleanStr(supplier_name)) return true;
      return false;
    });

    const currentBal = targetItem ? (parseFloat(targetItem.pending_amount !== undefined ? targetItem.pending_amount : targetItem.balance_amount) || 0) : amt;
    if (amt > currentBal + 0.5) {
      return res.status(400).json({
        error: `Payment amount (₹${amt.toLocaleString('en-IN', { minimumFractionDigits: 2 })}) cannot exceed current balance (₹${currentBal.toLocaleString('en-IN', { minimumFractionDigits: 2 })})`
      });
    }

    const newBalance = Math.max(0, currentBal - amt);
    const totAmt = parseFloat(total_amount) || (targetItem ? (parseFloat(targetItem.total_amount || targetItem.opening_amount) || 0) : currentBal);

    const paymentRecord = {
      id: `PAY-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      voucher_no: `PAY/${new Date().getFullYear()}/${String(db.data.accounts_paid.length + 1).padStart(4, '0')}`,
      voucher_type: 'Payment',
      payable_id: payable_id || (targetItem ? targetItem.id : ''),
      date: payDate,
      payment_date: payDate,
      month: getMonthNameFromDate(payDate),
      year: payDate.split('-')[0],
      po_no: po_no || (targetItem ? targetItem.po_no : '') || '',
      igr_id: igr_id || (targetItem ? targetItem.igr_id : null) || null,
      ref_no: ref_no || (targetItem ? targetItem.ref_no : '') || '',
      supplier_name: supplier_name || (targetItem ? targetItem.supplier_name : '') || 'Unknown Supplier',
      category: category || (targetItem ? targetItem.category : '') || 'Suppliers',
      ordered_qty: Number(ordered_qty !== undefined ? ordered_qty : (targetItem ? targetItem.ordered_qty : 0)) || 0,
      received_qty: Number(received_qty !== undefined ? received_qty : (targetItem ? targetItem.received_qty : 0)) || 0,
      pending_item_balance: Number(pending_item_balance !== undefined ? pending_item_balance : (targetItem ? targetItem.pending_item_balance : 0)) || 0,
      item_unit: item_unit || (targetItem ? targetItem.item_unit : '') || '',
      total_amount: totAmt,
      opening_amount: totAmt,
      amount: amt,
      amount_paid: amt,
      balance_remaining: newBalance,
      payment_type: payment_type || (newBalance <= 0 ? 'full' : 'half'),
      payment_mode: payment_mode || 'Bank Transfer (NEFT/RTGS)',
      payment_notes: payment_notes || '',
      branch: targetBranch,
      created_at: new Date().toISOString(),
      created_by: req.user ? (req.user.username || req.user.name) : 'accounts_user'
    };

    db.data.accounts_paid.push(paymentRecord);

    // Also update raw accounts_payable if item exists there
    const rawMatch = db.data.accounts_payable.find(ap => {
      if (payable_id && String(ap.id) === String(payable_id)) return true;
      if (po_no && cleanAlphaNum(ap.po_no) === cleanAlphaNum(po_no)) return true;
      if (ref_no && cleanAlphaNum(ap.ref_no) === cleanAlphaNum(ref_no)) return true;
      return false;
    });
    if (rawMatch) {
      rawMatch.pending_amount = newBalance;
      rawMatch.balance_amount = newBalance;
      rawMatch.status = newBalance <= 0 ? 'Paid' : 'Pending';
    }

    db.saveData();

    res.json({
      success: true,
      payment: paymentRecord,
      new_balance: newBalance,
      status: newBalance <= 0 ? 'Paid' : 'Pending',
      message: `Payment of ₹${amt.toLocaleString('en-IN', { minimumFractionDigits: 2 })} recorded successfully.`
    });
  } catch (err) {
    console.error('POST /api/accounts/record-payment error:', err);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/accounts/reset-payment — Reset recorded payments for a payable bill
router.post('/reset-payment', auth, (req, res) => {
  try {
    syncWithDiskIfCleared();
    if (!db.data.accounts_paid) db.data.accounts_paid = [];

    const { payable_id, po_no, ref_no, supplier_name } = req.body;
    const cleanStr = s => String(s || '').trim().toLowerCase();
    const cleanAlphaNum = s => cleanStr(s).replace(/[^a-z0-9]/g, '');

    const targetPayableId = String(payable_id || '').trim();
    const targetPo = cleanAlphaNum(po_no);
    const targetRef = cleanAlphaNum(ref_no);
    const targetSup = cleanStr(supplier_name);

    const initialLen = db.data.accounts_paid.length;
    db.data.accounts_paid = db.data.accounts_paid.filter(p => {
      if (targetPayableId && p.payable_id && String(p.payable_id) === targetPayableId) return false;
      const pPo = cleanAlphaNum(p.po_no);
      if (targetPo && pPo && targetPo === pPo) return false;
      const pRef = cleanAlphaNum(p.ref_no);
      const pSup = cleanStr(p.supplier_name);
      if (targetRef && pRef && targetRef === pRef && targetSup && pSup && (targetSup === pSup || targetSup.includes(pSup) || pSup.includes(targetSup))) return false;
      return true;
    });

    const removedCount = initialLen - db.data.accounts_paid.length;

    // If exists in accounts_payable, restore pending_amount to opening_amount
    const rawMatch = (db.data.accounts_payable || []).find(ap => {
      if (targetPayableId && String(ap.id) === targetPayableId) return true;
      if (targetPo && cleanAlphaNum(ap.po_no) === targetPo) return true;
      if (targetRef && cleanAlphaNum(ap.ref_no) === targetRef) return true;
      return false;
    });
    if (rawMatch) {
      rawMatch.pending_amount = rawMatch.opening_amount || rawMatch.total_amount || 0;
      rawMatch.balance_amount = rawMatch.pending_amount;
      rawMatch.status = 'Pending';
    }

    db.saveData();

    res.json({
      success: true,
      removed_count: removedCount,
      message: `Reset ${removedCount} payment record(s) successfully.`
    });
  } catch (err) {
    console.error('POST /api/accounts/reset-payment error:', err);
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

    const isSamePeriod = item => item.month === month && String(item.date || item.year || '').includes(sheetYear) && (item.branch || 'maalur').toLowerCase() === branch;
    const previousRows = db.data.accounts_payable.filter(isSamePeriod);
    db.data.accounts_payable = db.data.accounts_payable.filter(item => !isSamePeriod(item));

    const totalAmt = formattedRows.reduce((sum, r) => sum + (r.pending_amount || r.opening_amount || 0), 0);
    const sheetRec = saveTallySheetRecord({
      file: req.file,
      category: 'ap',
      month: month,
      year: sheetYear,
      branch: branch,
      user: req.user,
      totalItems: formattedRows.length,
      totalAmount: totalAmt,
      previousRows
    });
    formattedRows.forEach(r => { r.tally_sheet_id = sheetRec.id; });
    db.data.accounts_payable.push(...formattedRows);
    db.saveData();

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
    const { month, year, branch, from_date, to_date } = req.query;
    let list = filterReceivableList(getReceivableData(), { month, year, branch, from_date, to_date, party: req.query.party });

    const totalReceivable = list.reduce((sum, item) => sum + (parseFloat(item.amount !== undefined ? item.amount : (item.pending_amount || item.total || 0)) || 0), 0);
    const totalBills = list.length;
    const uniqueClients = new Set(list.map(i => (i.party_name || i.customer_name || '').trim()).filter(Boolean)).size;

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

    const isSamePeriod = item => item.month === month && String(item.date || item.year || '').includes(sheetYear) && (item.branch || 'maalur').toLowerCase() === branch;
    const previousRows = db.data.accounts_receivable.filter(isSamePeriod);
    db.data.accounts_receivable = db.data.accounts_receivable.filter(item => !isSamePeriod(item));

    const totalAmt = formattedRows.reduce((sum, r) => sum + (r.pending_amount || r.opening_amount || 0), 0);
    const sheetRec = saveTallySheetRecord({
      file: req.file,
      category: 'ar',
      month: month,
      year: sheetYear,
      branch: branch,
      user: req.user,
      totalItems: formattedRows.length,
      totalAmount: totalAmt,
      previousRows
    });
    formattedRows.forEach(r => { r.tally_sheet_id = sheetRec.id; });
    db.data.accounts_receivable.push(...formattedRows);
    db.saveData();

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

// POST /api/accounts/record-receipt — Record received customer payment and post to accounts_received
router.post('/record-receipt', auth, (req, res) => {
  try {
    syncWithDiskIfCleared();
    if (!db.data.accounts_received) db.data.accounts_received = [];

    const {
      receivable_id,
      party_name,
      customer_name,
      site,
      invoice_no,
      otf_no,
      total_amount,
      receipt_type,
      receipt_amount,
      receipt_date,
      payment_mode,
      payment_notes,
      branch
    } = req.body;

    const amt = parseFloat(receipt_amount);
    if (isNaN(amt) || amt <= 0) {
      return res.status(400).json({ error: 'Please provide a valid receipt amount greater than 0' });
    }

    const receiveDate = receipt_date || new Date().toISOString().split('T')[0];
    const targetBranch = (branch || (req.user && req.user.branch) || 'maalur').toLowerCase();

    // Check current balance from getReceivableData()
    const allReceivables = getReceivableData();
    const cleanStr = s => String(s || '').trim().toLowerCase();

    const targetItem = allReceivables.find(item => {
      if (receivable_id && String(item.id) === String(receivable_id)) return true;
      if (invoice_no && cleanStr(item.invoice_no || item.invoice) === cleanStr(invoice_no)) return true;
      if (!receivable_id && !invoice_no && cleanStr(item.party_name || item.customer_name) === cleanStr(party_name || customer_name)) {
        if (site && site !== '—' && item.site && item.site !== '—') {
          return cleanStr(item.site) === cleanStr(site);
        }
        return true;
      }
      return false;
    });

    const currentBal = targetItem ? (parseFloat(targetItem.pending_amount !== undefined ? targetItem.pending_amount : targetItem.amount) || 0) : amt;
    if (amt > currentBal + 0.5) {
      return res.status(400).json({
        error: `Receipt amount (₹${amt.toLocaleString('en-IN', { minimumFractionDigits: 2 })}) cannot exceed current balance (₹${currentBal.toLocaleString('en-IN', { minimumFractionDigits: 2 })})`
      });
    }

    const newBalance = Math.max(0, currentBal - amt);
    const totAmt = parseFloat(total_amount) || (targetItem ? (parseFloat(targetItem.opening_amount || targetItem.total_amount || targetItem.amount) || 0) : currentBal);
    const resolvedParty = party_name || customer_name || (targetItem ? targetItem.party_name : '') || 'Client';
    const resolvedSite = site || (targetItem ? targetItem.site : '') || '—';
    const resolvedInvoice = invoice_no || (targetItem ? targetItem.invoice_no : '') || '';
    const resolvedOtf = otf_no || (targetItem ? targetItem.otf_no : '') || '';

    const receiptRecord = {
      id: `REC-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      voucher_no: `REC/${new Date().getFullYear()}/${String(db.data.accounts_received.length + 1).padStart(4, '0')}`,
      voucher_type: 'Receipt',
      receivable_id: receivable_id || (targetItem ? targetItem.id : ''),
      date: receiveDate,
      payment_date: receiveDate,
      month: getMonthNameFromDate(receiveDate),
      year: receiveDate.split('-')[0],
      invoice_no: resolvedInvoice,
      otf_no: resolvedOtf,
      ref_no: resolvedInvoice || resolvedOtf || 'REC',
      customer_name: resolvedParty,
      party_name: resolvedParty,
      site: resolvedSite,
      category: 'Customers',
      opening_amount: totAmt,
      total_amount: totAmt,
      amount: amt,
      amount_received: amt,
      balance_remaining: newBalance,
      receipt_type: receipt_type || (newBalance <= 0 ? 'full' : 'half'),
      payment_mode: payment_mode || 'Bank Transfer (NEFT/RTGS)',
      payment_notes: payment_notes || '',
      branch: targetBranch,
      created_at: new Date().toISOString(),
      created_by: req.user ? (req.user.username || req.user.name) : 'accounts_user'
    };

    db.data.accounts_received.push(receiptRecord);

    // If item exists in raw accounts_receivable, update pending_amount and status
    const rawMatch = (db.data.accounts_receivable || []).find(ar => {
      if (receivable_id && String(ar.id) === String(receivable_id)) return true;
      if (cleanStr(ar.party_name || ar.customer_name) === cleanStr(resolvedParty) && cleanStr(ar.site) === cleanStr(resolvedSite)) return true;
      return false;
    });
    if (rawMatch) {
      rawMatch.pending_amount = newBalance;
      rawMatch.balance_amount = newBalance;
      rawMatch.status = newBalance <= 0 ? 'Received' : 'Pending';
    }

    db.saveData();

    res.json({
      success: true,
      receipt: receiptRecord,
      new_balance: newBalance,
      status: newBalance <= 0 ? 'Received' : 'Pending',
      message: `Receipt of ₹${amt.toLocaleString('en-IN', { minimumFractionDigits: 2 })} recorded successfully.`
    });
  } catch (err) {
    console.error('POST /api/accounts/record-receipt error:', err);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/accounts/reset-receipt — Reset recorded receipts for a receivable party/site
router.post('/reset-receipt', auth, (req, res) => {
  try {
    syncWithDiskIfCleared();
    if (!db.data.accounts_received) db.data.accounts_received = [];

    const { receivable_id, invoice_no, party_name, site, branch } = req.body;
    const cleanStr = s => String(s || '').trim().toLowerCase();

    const targetId = String(receivable_id || '').trim();
    const targetInv = cleanStr(invoice_no);
    const targetParty = cleanStr(party_name);
    const targetSite = cleanStr(site);

    const initialLen = db.data.accounts_received.length;
    db.data.accounts_received = db.data.accounts_received.filter(rc => {
      if (targetId && rc.receivable_id && String(rc.receivable_id) === targetId) return false;
      const rcInv = cleanStr(rc.invoice_no || rc.ref_no);
      if (targetInv && rcInv) {
        return rcInv !== targetInv;
      }
      if (targetId || targetInv) return true;

      const rcParty = cleanStr(rc.party_name || rc.customer_name);
      const rcSite = cleanStr(rc.site);
      if (targetParty && rcParty && (targetParty === rcParty || targetParty.includes(rcParty) || rcParty.includes(targetParty))) {
        if (targetSite && targetSite !== '—' && rcSite && rcSite !== '—') {
          if (targetSite === rcSite || targetSite.includes(rcSite) || rcSite.includes(targetSite)) return false;
        } else {
          return false;
        }
      }
      return true;
    });

    const removedCount = initialLen - db.data.accounts_received.length;

    // If exists in accounts_receivable, restore pending_amount to opening_amount
    const rawMatch = (db.data.accounts_receivable || []).find(ar => {
      if (targetId && String(ar.id) === targetId) return true;
      if (targetParty && cleanStr(ar.party_name || ar.customer_name) === targetParty) return true;
      return false;
    });
    if (rawMatch) {
      rawMatch.pending_amount = rawMatch.opening_amount || rawMatch.total_amount || 0;
      rawMatch.balance_amount = rawMatch.pending_amount;
      rawMatch.status = 'Pending';
    }

    db.saveData();

    res.json({
      success: true,
      removed_count: removedCount,
      message: `Reset ${removedCount} receipt record(s) successfully.`
    });
  } catch (err) {
    console.error('POST /api/accounts/reset-receipt error:', err);
    res.status(500).json({ error: err.message });
  }
});

// ═════════════════════════════════════════════════════════════════════════════
// 4. AMOUNT PAID ROUTES
// ═════════════════════════════════════════════════════════════════════════════

router.get('/paid-data', auth, (req, res) => {
  try {
    const { month, year, branch, from_date, to_date } = req.query;
    let list = filterAccountsList(getPaidData(), { month, year, branch, from_date, to_date });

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

    const isSamePeriod = item => item.month === month && String(item.date || item.year || '').includes(sheetYear) && (item.branch || 'maalur').toLowerCase() === branch;
    const previousRows = db.data.accounts_paid.filter(isSamePeriod);
    db.data.accounts_paid = db.data.accounts_paid.filter(item => !isSamePeriod(item));

    const totalAmt = formattedRows.reduce((sum, r) => sum + (r.amount || 0), 0);
    const sheetRec = saveTallySheetRecord({
      file: req.file,
      category: 'paid',
      month: month,
      year: sheetYear,
      branch: branch,
      user: req.user,
      totalItems: formattedRows.length,
      totalAmount: totalAmt,
      previousRows
    });
    formattedRows.forEach(r => { r.tally_sheet_id = sheetRec.id; });
    db.data.accounts_paid.push(...formattedRows);
    db.saveData();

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
    const { month, year, branch, from_date, to_date } = req.query;
    let list = filterAccountsList(getReceivedData(), { month, year, branch, from_date, to_date });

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

    const isSamePeriod = item => item.month === month && String(item.date || item.year || '').includes(sheetYear) && (item.branch || 'maalur').toLowerCase() === branch;
    const previousRows = db.data.accounts_received.filter(isSamePeriod);
    db.data.accounts_received = db.data.accounts_received.filter(item => !isSamePeriod(item));

    const totalAmt = formattedRows.reduce((sum, r) => sum + (r.amount || 0), 0);
    const sheetRec = saveTallySheetRecord({
      file: req.file,
      category: 'received',
      month: month,
      year: sheetYear,
      branch: branch,
      user: req.user,
      totalItems: formattedRows.length,
      totalAmount: totalAmt,
      previousRows
    });
    formattedRows.forEach(r => { r.tally_sheet_id = sheetRec.id; });
    db.data.accounts_received.push(...formattedRows);
    db.saveData();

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

function computeBalanceList(month, year, branch, type = 'paid', fromDate = null, toDate = null) {
  const hasDateRange = Boolean(fromDate || toDate);
  const fTime = fromDate ? parseDateValue(fromDate) : null;
  const tVal = toDate ? parseDateValue(toDate) : null;
  const tTime = tVal ? (tVal + 86400000 - 1) : null;

  function matchesDate(item) {
    if (!fTime && !tTime) return true;
    const itemT = getItemDateValue(item);
    if (!itemT) return true;
    if (fTime && itemT < fTime) return false;
    if (tTime && itemT > tTime) return false;
    return true;
  }

  if (type === 'paid') {
    let payables = getPayableData();
    let paids = getPaidData();

    if (branch && branch !== 'all') {
      payables = payables.filter(item => !item.branch || item.branch.toLowerCase() === branch.toLowerCase());
      paids = paids.filter(item => !item.branch || item.branch.toLowerCase() === branch.toLowerCase());
    }

    if (hasDateRange) {
      payables = payables.filter(item => matchesDate(item));
      paids = paids.filter(item => matchesDate(item));
    } else {
      payables = payables.filter(item => isItemOnOrBeforePeriod(item, month, year));
      paids = paids.filter(item => isItemOnOrBeforePeriod(item, month, year));
    }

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

    list.sort((a, b) => b.balance - a.balance);
    list.forEach((item, idx) => { item.si_no = idx + 1; });
    return list;
  } else {
    let receivables = getReceivableData();
    let receiveds = getReceivedData();

    if (branch && branch !== 'all') {
      receivables = receivables.filter(item => !item.branch || item.branch.toLowerCase() === branch.toLowerCase());
      receiveds = receiveds.filter(item => !item.branch || item.branch.toLowerCase() === branch.toLowerCase());
    }

    if (hasDateRange) {
      receivables = receivables.filter(item => matchesDate(item));
      receiveds = receiveds.filter(item => matchesDate(item));
    } else {
      receivables = receivables.filter(item => isItemOnOrBeforePeriod(item, month, year));
      receiveds = receiveds.filter(item => isItemOnOrBeforePeriod(item, month, year));
    }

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

    list.sort((a, b) => b.balance - a.balance);
    list.forEach((item, idx) => { item.si_no = idx + 1; });
    return list;
  }
}

router.get('/balance-data', auth, (req, res) => {
  try {
    const { month, year, branch, type = 'paid', from_date, to_date } = req.query; // type: 'paid' (To be PAID) or 'received' (To be RECEIVED)
    const list = computeBalanceList(month, year, branch, type, from_date, to_date);
    const totalInvoiced = list.reduce((sum, i) => sum + i.total_invoiced, 0);
    const totalSettled = list.reduce((sum, i) => sum + i.total_settled, 0);
    const totalBalance = list.reduce((sum, i) => sum + i.balance, 0);

    return res.json({
      type,
      count: list.length,
      total_invoiced: totalInvoiced,
      total_settled: totalSettled,
      total_balance: totalBalance,
      data: list
    });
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

const TALLY_DELETE_WINDOW_MS = 10 * 60 * 60 * 1000; // 10 hours

// POST /api/accounts/uploaded-tally-sheets/:id/request-delete — Request Admin approval after 10h lock
router.post('/uploaded-tally-sheets/:id/request-delete', auth, (req, res) => {
  try {
    const sheets = getUploadedTallySheets();
    const sheet = sheets.find(x => String(x.id) === String(req.params.id));
    if (!sheet) return res.status(404).json({ error: 'Uploaded Tally sheet not found' });

    sheet.delete_requested = true;
    sheet.delete_requested_at = new Date().toISOString();
    sheet.delete_requested_by = req.user.full_name || req.user.username || 'Accounts';
    db.saveData();

    const msg = `🗑️ Tally Sheet Delete Request: Accounts requested Admin approval to delete "${sheet.original_filename}" (${(sheet.category || '').toUpperCase()}, ${sheet.month} ${sheet.year}, ${(sheet.branch || '').toUpperCase()})`;
    if (!db.data.notifications) db.data.notifications = [];
    if (!db.data.autoInc) db.data.autoInc = {};
    if (!db.data.autoInc.notifications) db.data.autoInc.notifications = 1;
    db.data.notifications.push({
      id: db.data.autoInc.notifications++,
      sender_id: req.user ? req.user.id : 0,
      sender_name: req.user ? (req.user.full_name || req.user.username || 'Accounts Dept') : 'Accounts Dept',
      target_user_id: null,
      target_user_name: 'Admin',
      role: 'admin',
      dept: 'accounts',
      branch: (sheet.branch || 'maalur').toLowerCase(),
      type: 'accounts',
      message: msg,
      is_read: 0,
      created_at: new Date().toISOString()
    });
    db.saveData();

    res.json({ success: true, message: 'Delete request sent to Admin' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/accounts/uploaded-tally-sheets/:id/approve-delete — True Admin unlocks delete for 10h
router.post('/uploaded-tally-sheets/:id/approve-delete', auth, (req, res) => {
  try {
    if (req.user.role !== 'admin' || req.user.hasAdminPower) {
      return res.status(403).json({ error: 'Only Admin can approve Tally sheet deletion' });
    }
    const sheets = getUploadedTallySheets();
    const sheet = sheets.find(x => String(x.id) === String(req.params.id));
    if (!sheet) return res.status(404).json({ error: 'Uploaded Tally sheet not found' });

    sheet.delete_requested = false;
    sheet.delete_unlocked_at = new Date().toISOString();
    db.saveData();

    const roleName = req.user.full_name || 'Admin';
    const msg = `🔓 Tally Sheet Delete Approved: "${sheet.original_filename}" unlocked for 10h by ${roleName}`;
    if (!db.data.notifications) db.data.notifications = [];
    if (!db.data.autoInc) db.data.autoInc = {};
    if (!db.data.autoInc.notifications) db.data.autoInc.notifications = 1;
    db.data.notifications.push({
      id: db.data.autoInc.notifications++,
      sender_id: req.user.id,
      sender_name: roleName,
      target_user_id: null,
      target_user_name: 'Accounts Dept',
      role: 'accounts',
      dept: 'accounts',
      branch: (sheet.branch || 'maalur').toLowerCase(),
      type: 'accounts',
      message: msg,
      is_read: 0,
      created_at: new Date().toISOString()
    });
    db.saveData();

    res.json({ success: true, message: 'Delete approved for 10 hours' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/accounts/uploaded-tally-sheets/:id — Delete sheet, remove its parsed rows, and restore pre-upload data
router.delete('/uploaded-tally-sheets/:id', auth, (req, res) => {
  try {
    const sheets = getUploadedTallySheets();
    const idx = sheets.findIndex(x => String(x.id) === String(req.params.id));
    if (idx === -1) return res.status(404).json({ error: 'Uploaded Tally sheet not found' });

    const sheet = sheets[idx];
    const isTrueAdmin = req.user.role === 'admin' && !req.user.hasAdminPower;
    const uploadedTime = sheet.uploaded_at ? new Date(sheet.uploaded_at).getTime() : 0;
    const unlockedTime = sheet.delete_unlocked_at ? new Date(sheet.delete_unlocked_at).getTime() : 0;
    const withinUploadWindow = uploadedTime && (Date.now() - uploadedTime) < TALLY_DELETE_WINDOW_MS;
    const withinUnlockWindow = unlockedTime && (Date.now() - unlockedTime) < TALLY_DELETE_WINDOW_MS;

    if (!isTrueAdmin && !withinUploadWindow && !withinUnlockWindow) {
      return res.status(403).json({ error: 'Delete window (10 hours) expired. Please request Admin approval to delete.' });
    }

    const catMap = {
      billing: 'accounts_billing',
      ap: 'accounts_payable',
      ar: 'accounts_receivable',
      paid: 'accounts_paid',
      received: 'accounts_received'
    };
    const collectionKey = catMap[(sheet.category || '').toLowerCase()];

    if (collectionKey && Array.isArray(db.data[collectionKey])) {
      const hasTaggedRows = db.data[collectionKey].some(r => r && String(r.tally_sheet_id) === String(sheet.id));
      if (hasTaggedRows) {
        db.data[collectionKey] = db.data[collectionKey].filter(r => !r || String(r.tally_sheet_id) !== String(sheet.id));
      } else {
        // Fallback for older sheets uploaded before tally_sheet_id tagging
        const sBranch = (sheet.branch || 'maalur').toLowerCase();
        db.data[collectionKey] = db.data[collectionKey].filter(
          item => !(item && item.month === sheet.month && String(item.date || item.year || '').includes(String(sheet.year || '')) && (item.branch || 'maalur').toLowerCase() === sBranch)
        );
      }

      // Restore original data from before upload
      if (Array.isArray(sheet.previous_rows) && sheet.previous_rows.length > 0) {
        db.data[collectionKey].push(...sheet.previous_rows);
      }
    }

    if ((sheet.category || '').toLowerCase() === 'billing') {
      syncCommercialWorkbookFile();
    }

    const candidatePaths = new Set();
    if (sheet.file_path) candidatePaths.add(sheet.file_path);
    const fname = sheet.filename || (sheet.file_path ? path.basename(String(sheet.file_path).replace(/\\/g, '/')) : '');
    if (fname) {
      candidatePaths.add(path.join(uploadsDir, fname));
      candidatePaths.add(path.join(__dirname, '..', '..', 'uploads', fname));
    }
    for (const p of candidatePaths) {
      try {
        if (p && fs.existsSync(p)) fs.unlinkSync(p);
      } catch (e) { }
    }

    sheets.splice(idx, 1);
    db.saveData();

    res.json({ success: true, message: `Deleted "${sheet.original_filename}" and restored pre-upload data` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ═════════════════════════════════════════════════════════════════════════════
// 7b. COMMERCIAL DATA SHEET ROUTES
// ═════════════════════════════════════════════════════════════════════════════

// GET /api/accounts/commercial-lookup — Auto-lookup projects and billing sheet vouchers
router.get('/commercial-lookup', auth, (req, res) => {
  try {
    const branch = (req.query.branch || (req.user && req.user.branch) || 'maalur').toLowerCase();

    // 1. Fetch projects from Planning database
    let projects = [];
    try {
      if (db.prepare) {
        projects = db.prepare('SELECT id, job_no, project_name, place, zone, customer_name, otf FROM projects ORDER BY created_at DESC').all();
      } else if (Array.isArray(db.data.projects)) {
        projects = db.data.projects.map(p => ({
          id: p.id,
          job_no: p.job_no,
          project_name: p.project_name,
          place: p.place,
          zone: p.zone,
          customer_name: p.customer_name,
          otf: p.otf
        }));
      }
    } catch (e) {
      console.warn('Could not load projects for commercial lookup:', e.message);
    }

    // 2. Fetch billing tally sheets to parse vouchers
    const uploadedSheets = getUploadedTallySheets().filter(s => (s.category || 'billing') === 'billing');
    const vouchers = [];
    const seenVouchers = new Set();

    const processSheetPath = (filePath) => {
      if (!fs.existsSync(filePath)) return;
      const parsedVouchers = extractBillingVouchersFromSheet(filePath);
      parsedVouchers.forEach(v => {
        const key = `${v.invoice_no}_${v.otf_no}_${v.site}`.toLowerCase();
        if (!seenVouchers.has(key)) {
          seenVouchers.add(key);
          vouchers.push(v);
        }
      });
    };

    uploadedSheets.forEach(s => {
      let tPath = s.file_path;
      if (!tPath || !fs.existsSync(tPath)) {
        tPath = path.join(uploadsDir, s.filename);
      }
      processSheetPath(tPath);
    });

    // Also check standard documents directory
    const fallbackDir = path.join(__dirname, '..', '..', 'Documents', 'Accounts');
    if (fs.existsSync(fallbackDir)) {
      const defaultFiles = ['Sept Sales 2026.xls', 'Aug Sales 2026.xls', 'Tally Sales Aug.xls', 'September_2026_Billing_Data.xlsx'];
      defaultFiles.forEach(df => {
        processSheetPath(path.join(fallbackDir, df));
      });
    }

    // 3. Unique Sites
    const sitesSet = new Set();
    vouchers.forEach(v => {
      if (v.site && v.site !== '—') sitesSet.add(v.site);
    });
    projects.forEach(p => {
      if (p.place) sitesSet.add(p.place);
      if (p.project_name) sitesSet.add(p.project_name);
    });

    res.json({
      success: true,
      projects,
      sites: Array.from(sitesSet),
      vouchers
    });
  } catch (err) {
    console.error('GET /api/accounts/commercial-lookup error:', err);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/accounts/commercial-data — List commercial data sheet entries
router.get('/commercial-data', auth, (req, res) => {
  try {
    const { month, year, branch, from_date, to_date, search } = req.query;
    let list = getCommercialData();

    if (branch && branch !== 'all') {
      const bLower = branch.toLowerCase().trim();
      list = list.filter(item => {
        const itemBranch = (item.branch || '').toLowerCase().trim();
        if (itemBranch) return itemBranch === bLower;
        const z = String(item.zone || '').toLowerCase();
        if (bLower === 'maalur' || bLower === 'bangalore') return z.includes('ka') || z.includes('tn') || z.includes('kl') || z.includes('ap') || !z;
        if (bLower === 'haryana' || bLower === 'delhi') return z.includes('hr') || z.includes('dl') || z.includes('up');
        return true;
      });
    }

    if (from_date || to_date) {
      list = filterAccountsList(list, { from_date, to_date });
    } else {
      if (month && month !== 'all') {
        const mLower = month.toLowerCase().trim();
        list = list.filter(item => (item.month || '').toLowerCase().trim() === mLower);
      }
      if (year && year !== 'all') {
        list = list.filter(item => {
          const yStr = String(item.year || item.entry_date || '');
          if (yStr.includes(year)) return true;
          if (year === '2026' && (yStr.includes('2025') || yStr.includes('2026') || yStr.includes('25-26'))) return true;
          return false;
        });
      }
    }

    if (search) {
      const sLower = search.toLowerCase().trim();
      list = list.filter(item => {
        const fullStr = `${item.customer_po_no || ''} ${item.project_name || ''} ${item.site || ''} ${item.invoice_no || ''} ${item.otf_no || ''} ${item.transporter_name || ''} ${item.customer_name || ''}`.toLowerCase();
        return fullStr.includes(sLower);
      });
    }

    const totalGrandTotal = list.reduce((sum, item) => sum + (parseFloat(item.grand_total) || 0), 0);
    const totalBasic = list.reduce((sum, item) => sum + (parseFloat(item.basic_amount) || 0), 0);
    const totalTransport = list.reduce((sum, item) => sum + (parseFloat(item.transport_bill) || 0), 0);

    res.json({
      success: true,
      count: list.length,
      total_grand_total: totalGrandTotal,
      total_basic: totalBasic,
      total_transport: totalTransport,
      data: list
    });
  } catch (err) {
    console.error('GET /api/accounts/commercial-data error:', err);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/accounts/commercial-entry — Create commercial entry
router.post('/commercial-entry', auth, (req, res) => {
  try {
    syncWithDiskIfCleared();
    if (!db.data.commercial_data_sheet) db.data.commercial_data_sheet = [];

    const {
      customer_name,
      customer_po_no,
      customer_po_date,
      entry_date,
      project_name,
      site,
      zone,
      category,
      otf_no,
      invoice_no,
      basic_amount,
      transport_bill,
      transport_exp,
      transport_margin,
      cgst,
      sgst,
      tax_amount,
      with_gst,
      total,
      round_off,
      grand_total,
      transporter_name,
      contact_details,
      payment_terms,
      credit_period,
      payment_notes,
      branch
    } = req.body;

    if (!site && !project_name) {
      return res.status(400).json({ error: 'Please choose or enter a Project Name or Site.' });
    }

    const eDate = entry_date || new Date().toISOString().split('T')[0];
    const month = getMonthNameFromDate(eDate);
    const year = eDate.split('-')[0] || String(new Date().getFullYear());
    const targetBranch = (branch || (req.user && req.user.branch) || 'maalur').toLowerCase();

    const basicVal = parseFloat(basic_amount) || 0;
    const transVal = parseFloat(transport_bill) || 0;
    const transExpVal = parseFloat(transport_exp) || 0;
    const transMarginVal = transport_margin !== undefined ? (parseFloat(transport_margin) || 0) : Math.round((transVal - transExpVal) * 100) / 100;
    const totVal = total !== undefined ? (parseFloat(total) || 0) : Math.round((basicVal + transVal) * 100) / 100;
    const cgstVal = cgst !== undefined ? (parseFloat(cgst) || 0) : Math.round(totVal * 0.09 * 100) / 100;
    const sgstVal = sgst !== undefined ? (parseFloat(sgst) || 0) : Math.round(totVal * 0.09 * 100) / 100;
    const taxVal = tax_amount !== undefined ? (parseFloat(tax_amount) || 0) : Math.round((cgstVal + sgstVal) * 100) / 100;
    const withGstVal = with_gst !== undefined ? (parseFloat(with_gst) || 0) : Math.round((totVal + taxVal) * 100) / 100;
    const roundOffVal = parseFloat(round_off) || 0;
    const grandVal = grand_total !== undefined ? (parseFloat(grand_total) || 0) : Math.round((withGstVal + roundOffVal) * 100) / 100;

    const newEntry = {
      id: `COMM-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      customer_name: customer_name || '',
      customer_po_no: customer_po_no || '',
      customer_po_date: customer_po_date || '',
      entry_date: eDate,
      month: month,
      year: year,
      project_name: project_name || '',
      site: site || '',
      zone: zone || '',
      category: category || 'Ducting',
      otf_no: otf_no || '',
      invoice_no: invoice_no || '',
      basic_amount: basicVal,
      transport_bill: transVal,
      transport_exp: transExpVal,
      transport_margin: transMarginVal,
      total: totVal,
      cgst: cgstVal,
      sgst: sgstVal,
      tax_amount: taxVal,
      with_gst: withGstVal,
      round_off: roundOffVal,
      grand_total: grandVal,
      transporter_name: transporter_name || 'By Road',
      contact_details: contact_details || '',
      payment_terms: payment_terms || 'Against Invoice',
      credit_period: credit_period || '',
      payment_notes: payment_notes || '',
      branch: targetBranch,
      created_at: new Date().toISOString(),
      created_by: req.user ? (req.user.username || req.user.name) : 'accounts_user'
    };

    db.data.commercial_data_sheet.unshift(newEntry);
    db.saveData();
    syncCommercialWorkbookFile();

    res.json({
      success: true,
      message: 'Commercial Data Sheet entry added successfully!',
      entry: newEntry
    });
  } catch (err) {
    console.error('POST /api/accounts/commercial-entry error:', err);
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/accounts/commercial-entry/:id — Update commercial entry
router.put('/commercial-entry/:id', auth, (req, res) => {
  try {
    syncWithDiskIfCleared();
    if (!db.data.commercial_data_sheet) db.data.commercial_data_sheet = [];

    const id = req.params.id;
    let idx = db.data.commercial_data_sheet.findIndex(item => String(item.id) === String(id));
    let entry;
    if (idx !== -1) {
      entry = db.data.commercial_data_sheet[idx];
    } else {
      const baseline = loadBaselineCommercialRecords();
      const baseItem = baseline.find(item => String(item.id) === String(id));
      if (!baseItem) {
        return res.status(404).json({ error: 'Commercial entry not found' });
      }
      entry = { ...baseItem };
      db.data.commercial_data_sheet.push(entry);
    }
    const eDate = req.body.entry_date || entry.entry_date;

    const basicVal = req.body.basic_amount !== undefined ? parseFloat(req.body.basic_amount) : (entry.basic_amount || 0);
    const transVal = req.body.transport_bill !== undefined ? parseFloat(req.body.transport_bill) : (entry.transport_bill || 0);
    const transExpVal = req.body.transport_exp !== undefined ? parseFloat(req.body.transport_exp) : (entry.transport_exp || 0);
    const transMarginVal = req.body.transport_margin !== undefined ? parseFloat(req.body.transport_margin) : Math.round((transVal - transExpVal) * 100) / 100;
    const totVal = req.body.total !== undefined ? parseFloat(req.body.total) : Math.round((basicVal + transVal) * 100) / 100;
    const cgstVal = req.body.cgst !== undefined ? parseFloat(req.body.cgst) : Math.round(totVal * 0.09 * 100) / 100;
    const sgstVal = req.body.sgst !== undefined ? parseFloat(req.body.sgst) : Math.round(totVal * 0.09 * 100) / 100;
    const taxVal = req.body.tax_amount !== undefined ? parseFloat(req.body.tax_amount) : Math.round((cgstVal + sgstVal) * 100) / 100;
    const withGstVal = req.body.with_gst !== undefined ? parseFloat(req.body.with_gst) : Math.round((totVal + taxVal) * 100) / 100;
    const roundOffVal = req.body.round_off !== undefined ? parseFloat(req.body.round_off) : (entry.round_off || 0);
    const grandVal = req.body.grand_total !== undefined ? parseFloat(req.body.grand_total) : Math.round((withGstVal + roundOffVal) * 100) / 100;

    Object.assign(entry, {
      customer_name: req.body.customer_name !== undefined ? req.body.customer_name : entry.customer_name,
      customer_po_no: req.body.customer_po_no !== undefined ? req.body.customer_po_no : entry.customer_po_no,
      customer_po_date: req.body.customer_po_date !== undefined ? req.body.customer_po_date : entry.customer_po_date,
      entry_date: eDate,
      month: getMonthNameFromDate(eDate),
      year: eDate.split('-')[0],
      project_name: req.body.project_name !== undefined ? req.body.project_name : entry.project_name,
      site: req.body.site !== undefined ? req.body.site : entry.site,
      zone: req.body.zone !== undefined ? req.body.zone : entry.zone,
      category: req.body.category !== undefined ? req.body.category : entry.category,
      otf_no: req.body.otf_no !== undefined ? req.body.otf_no : entry.otf_no,
      invoice_no: req.body.invoice_no !== undefined ? req.body.invoice_no : entry.invoice_no,
      basic_amount: basicVal,
      transport_bill: transVal,
      transport_exp: transExpVal,
      transport_margin: transMarginVal,
      total: totVal,
      cgst: cgstVal,
      sgst: sgstVal,
      tax_amount: taxVal,
      with_gst: withGstVal,
      round_off: roundOffVal,
      grand_total: grandVal,
      transporter_name: req.body.transporter_name !== undefined ? req.body.transporter_name : entry.transporter_name,
      contact_details: req.body.contact_details !== undefined ? req.body.contact_details : entry.contact_details,
      payment_terms: req.body.payment_terms !== undefined ? req.body.payment_terms : entry.payment_terms,
      credit_period: req.body.credit_period !== undefined ? req.body.credit_period : entry.credit_period,
      payment_notes: req.body.payment_notes !== undefined ? req.body.payment_notes : entry.payment_notes,
      updated_at: new Date().toISOString()
    });

    db.saveData();
    syncCommercialWorkbookFile();

    res.json({
      success: true,
      message: 'Commercial entry updated successfully!',
      entry
    });
  } catch (err) {
    console.error('PUT /api/accounts/commercial-entry/:id error:', err);
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/accounts/commercial-entry/:id — Delete commercial entry
router.delete('/commercial-entry/:id', auth, (req, res) => {
  try {
    syncWithDiskIfCleared();
    if (!db.data.commercial_data_sheet) db.data.commercial_data_sheet = [];
    if (!db.data.commercial_deleted_ids) db.data.commercial_deleted_ids = [];

    const id = req.params.id;
    db.data.commercial_data_sheet = db.data.commercial_data_sheet.filter(item => String(item.id) !== String(id));
    if (!db.data.commercial_deleted_ids.includes(id)) {
      db.data.commercial_deleted_ids.push(id);
    }

    db.saveData();
    syncCommercialWorkbookFile();

    res.json({
      success: true,
      message: 'Commercial entry deleted successfully.'
    });
  } catch (err) {
    console.error('DELETE /api/accounts/commercial-entry/:id error:', err);
    res.status(500).json({ error: err.message });
  }
});

// ═════════════════════════════════════════════════════════════════════════════
// 8. GENERAL EXCEL REPORT DOWNLOAD (Billing, AP, AR, Paid, Received, Balance)
// ═════════════════════════════════════════════════════════════════════════════

router.get('/download-report', auth, (req, res) => {
  try {
    const { type = 'billing', month, year, branch, balance_type = 'paid', from_date, to_date, party } = req.query;
    let exportRows = [];
    let sheetTitle = 'Accounts Report';
    let fileName = `Accounts_${type}_Report.xlsx`;
    const hasDateRange = Boolean(from_date || to_date);
    const dateLabel = (from_date && to_date)
      ? `${from_date}_to_${to_date}`
      : (from_date ? `from_${from_date}` : `upto_${to_date}`);

    if (type === 'billing') {
      let list = filterAccountsList(getBillingData(), { month, year, branch, from_date, to_date, party });
      if (!list || list.length === 0) {
        return res.status(400).json({ error: 'no entry download not possible', no_data: true });
      }

      sheetTitle = 'Billing Data';
      fileName = hasDateRange ? `${dateLabel}_Billing_Data.xlsx` : `${month || 'All'}_Billing_Data.xlsx`;

      const headers = ['SI NO', 'MONTH', 'Date', 'OTF', 'Invoice No', 'Party Name', 'Site', 'PRODUCT', 'RAW MATERIAL', 'UNITS', 'Qty', 'Price', 'Total'];
      const rows = [headers];
      list.forEach((r, idx) => {
        rows.push([
          idx + 1,
          r.month || '',
          r.date || '',
          r.otf || '',
          r.invoice_no || '',
          r.party_name || '',
          r.site || '',
          r.product || '',
          r.raw_material || '',
          r.units || '',
          parseFloat(r.qty) || 0,
          parseFloat(r.price) || 0,
          parseFloat(r.total) || 0
        ]);
      });

      const wb = XLSXStyle.utils.book_new();
      const ws = XLSXStyle.utils.aoa_to_sheet(rows);
      const thinBdr = {
        top: { style: 'thin', color: { rgb: 'CBD5E1' } },
        bottom: { style: 'thin', color: { rgb: 'CBD5E1' } },
        left: { style: 'thin', color: { rgb: 'CBD5E1' } },
        right: { style: 'thin', color: { rgb: 'CBD5E1' } }
      };

      const headerColors = [
        'C00000', // SI NO
        'C00000', // MONTH
        '00B050', // Date
        '00B050', // OTF
        '00B050', // Invoice No
        '00B050', // Party Name
        '00B050', // Site
        '00B050', // PRODUCT
        '00B050', // RAW MATERIAL
        '70AD47', // UNITS
        '00B050', // Qty
        '00B050', // Price
        '00B050'  // Total
      ];

      for (let c = 0; c < headers.length; c++) {
        const addr = XLSXStyle.utils.encode_cell({ r: 0, c });
        if (!ws[addr]) continue;
        ws[addr].s = {
          fill: { patternType: 'solid', fgColor: { rgb: headerColors[c] } },
          font: { bold: true, color: { rgb: c <= 1 ? 'FFFFFF' : '000000' }, sz: 11 },
          alignment: { horizontal: 'center', vertical: 'center' },
          border: thinBdr
        };
      }

      for (let r = 1; r < rows.length; r++) {
        for (let c = 0; c < headers.length; c++) {
          const addr = XLSXStyle.utils.encode_cell({ r, c });
          if (!ws[addr]) continue;
          const isNum = c >= 10;
          ws[addr].s = {
            font: { color: { rgb: '0F172A' }, sz: 10 },
            alignment: { horizontal: isNum ? 'right' : (c === 0 || c === 2 || c === 9 ? 'center' : 'left'), vertical: 'center' },
            border: thinBdr
          };
          if (isNum) ws[addr].z = '#,##0.00';
        }
      }

      ws['!cols'] = [
        { wch: 8 },  // SI NO
        { wch: 12 }, // MONTH
        { wch: 13 }, // Date
        { wch: 10 }, // OTF
        { wch: 14 }, // Invoice No
        { wch: 30 }, // Party Name
        { wch: 24 }, // Site
        { wch: 24 }, // PRODUCT
        { wch: 22 }, // RAW MATERIAL
        { wch: 10 }, // UNITS
        { wch: 12 }, // Qty
        { wch: 14 }, // Price
        { wch: 16 }  // Total
      ];

      XLSXStyle.utils.book_append_sheet(wb, ws, sheetTitle);
      const buffer = XLSXStyle.write(wb, { type: 'buffer', bookType: 'xlsx' });
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
      return res.send(buffer);
    } else if (type === 'outstanding' || type === 'outstanding_statement') {
      let list = getPayableData();

      // Branch filter
      if (branch && branch.toLowerCase() !== 'all') {
        list = list.filter(item => (item.branch || '').toLowerCase() === branch.toLowerCase());
      }
      // Party filter
      if (party && party.toLowerCase() !== 'all') {
        list = list.filter(item => (item.supplier_name || item.party_name || '').toLowerCase() === party.toLowerCase());
      }
      // Custom date range filter
      if (from_date || to_date) {
        list = filterAccountsList(list, { from_date, to_date });
      }

      // Include all payable bills (pending, partially paid, and cleared) so opening & pending balances show accurately
      let pendingList = list.filter(p => {
        const openAmt = parseFloat(p.opening_amount) || parseFloat(p.total_amount) || 0;
        const pendAmt = parseFloat(p.pending_amount) || 0;
        return openAmt > 0 || pendAmt > 0;
      });

      // Fallback if none match narrow filter
      if (pendingList.length === 0) {
        pendingList = (getPayableData() || []).filter(p => (parseFloat(p.opening_amount) || parseFloat(p.pending_amount) || 0) > 0);
      }

      // Receivables list for Sundry Debtors
      let recList = getReceivableData();
      if (branch && branch.toLowerCase() !== 'all') {
        recList = recList.filter(item => (item.branch || '').toLowerCase() === branch.toLowerCase());
      }
      if (party && party.toLowerCase() !== 'all') {
        recList = recList.filter(item => (item.party_name || item.customer_name || '').toLowerCase() === party.toLowerCase());
      }
      if (from_date || to_date) {
        recList = filterAccountsList(recList, { from_date, to_date });
      }

      // Amount Paid & Amount Received lists
      let paidList = getPaidData();
      let receivedList = getReceivedData();
      if (branch && branch.toLowerCase() !== 'all') {
        paidList = paidList.filter(item => (item.branch || '').toLowerCase() === branch.toLowerCase());
        receivedList = receivedList.filter(item => (item.branch || '').toLowerCase() === branch.toLowerCase());
      }
      if (party && party.toLowerCase() !== 'all') {
        paidList = paidList.filter(item => (item.supplier_name || item.party_name || '').toLowerCase() === party.toLowerCase());
        receivedList = receivedList.filter(item => (item.party_name || item.customer_name || '').toLowerCase() === party.toLowerCase());
      }
      if (from_date || to_date) {
        paidList = filterAccountsList(paidList, { from_date, to_date });
        receivedList = filterAccountsList(receivedList, { from_date, to_date });
      }

      const prefix = hasDateRange ? dateLabel : (year && year !== 'all' ? `FY_${year}` : 'Cumulative');
      fileName = `${prefix}_Outstanding_Statement.xlsx`;

      const wb = generateOutstandingStatementWorkbook({
        payableList: pendingList,
        receivableList: recList,
        paidList,
        receivedList,
        groupName: party && party !== 'all' ? party : 'Suppliers',
        from_date,
        to_date,
        branch,
        allSheets: true
      });

      const buffer = writePayableWorkbookBuffer(wb);

      // Save synced copy to Documents/Accounts/Generated_Outstanding_Statement.xlsx
      try {
        const docOutPath = path.resolve(__dirname, '..', '..', 'Documents', 'Accounts', 'Generated_Outstanding_Statement.xlsx');
        fs.writeFileSync(docOutPath, buffer);
      } catch (err) {
        console.error('Failed to save copy to Documents/Accounts:', err);
      }

      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
      return res.send(buffer);
    } else if (type === 'payable' || type === 'ap') {
      let list = filterPayableList(getPayableData(), { month, year, branch, from_date, to_date, party });

      const prefix = hasDateRange ? dateLabel : (month || 'All');
      fileName = `${prefix}_Payable_Statement.xlsx`;

      if (!list || list.length === 0) {
        return res.status(400).json({ error: 'no entry download not possible', no_data: true });
      }

      const wb = generatePayableStatementWorkbook({
        payableList: list,
        paidList: getPaidData(),
        month,
        year,
        branch,
        from_date,
        to_date,
        isPaidType: false
      });

      const buffer = writePayableWorkbookBuffer(wb);
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
      return res.send(buffer);
    } else if (type === 'receivable' || type === 'ar') {
      let list = filterReceivableList(getReceivableData(), { month, year, branch, from_date, to_date, party });

      sheetTitle = 'Accounts Receivable';
      const prefix = hasDateRange ? dateLabel : (month || 'All');
      fileName = `${prefix}_Receivable_Statement.xlsx`;
      exportRows = list.map((r, idx) => ({
        'SI NO': idx + 1,
        'OTF no': r.otf_no || r.otf || '',
        'Invoice': r.invoice_no || r.invoice || r.ref_no || '',
        'Party name': r.party_name || r.customer_name || '',
        'Site': r.site || '—',
        'Amount': parseFloat(r.amount !== undefined ? r.amount : (r.pending_amount || r.total || 0)) || 0,
        'Status': r.status || (r.pending_amount <= 0 ? 'Received' : 'Pending')
      }));
    } else if (type === 'paid') {
      let payableList = filterPayableList(getPayableData(), { month, year, branch, from_date, to_date, party });
      let paidList = filterAccountsList(getPaidData(), { month, year, branch, from_date, to_date, party });

      const prefix = hasDateRange ? dateLabel : (month || 'All');
      fileName = `${prefix}_Payable_Statement.xlsx`;

      if ((!payableList || payableList.length === 0) && (!paidList || paidList.length === 0)) {
        return res.status(400).json({ error: 'no entry download not possible', no_data: true });
      }

      const wb = generatePayableStatementWorkbook({
        payableList: (payableList && payableList.length > 0) ? payableList : getPayableData(),
        paidList: paidList || [],
        month,
        year,
        branch,
        from_date,
        to_date,
        isPaidType: true
      });

      const buffer = writePayableWorkbookBuffer(wb);
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
      return res.send(buffer);
    } else if (type === 'received') {
      let list = filterAccountsList(getReceivedData(), { month, year, branch, from_date, to_date, party });

      sheetTitle = 'Amount Received';
      const prefix = hasDateRange ? dateLabel : (month || 'All');
      fileName = `${prefix}_Amount_Received_Register.xlsx`;
      exportRows = list.map((r, idx) => ({
        'SI NO': idx + 1,
        'Date': r.date || '',
        'Voucher No.': r.voucher_no || '',
        'Client / Customer Name': r.customer_name || '',
        'Voucher Type': r.voucher_type || 'Receipt',
        'Amount Received (₹)': r.amount || 0,
        'Payment Mode': r.payment_mode || 'Bank/Cash'
      }));
    } else if (type === 'balance') {
      const bType = balance_type === 'received' ? 'received' : 'paid';
      let list = computeBalanceList(month, year, branch, bType, from_date, to_date);
      if (party && party !== 'all') {
        const pLow = party.toLowerCase().trim();
        list = list.filter(r => (r.party_name || '').toLowerCase().trim() === pLow || (r.party_name || '').toLowerCase().trim().includes(pLow));
      }
      const isPaid = bType === 'paid';
      sheetTitle = isPaid ? 'Balance To be Paid' : 'Balance To be Collected';
      const prefix = hasDateRange ? dateLabel : (month || 'All');
      fileName = isPaid
        ? `${prefix}_Balance_Payable_Statement.xlsx`
        : `${prefix}_Balance_Receivable_Statement.xlsx`;

      exportRows = list.map((r, idx) => {
        if (isPaid) {
          return {
            'SI NO': idx + 1,
            'Supplier / Vendor Name': r.party_name || '',
            'Total Payable (₹)': r.total_invoiced || 0,
            'Total Paid (₹)': r.total_settled || 0,
            'Balance To be Paid (₹)': r.balance || 0,
            'Payment Status': r.status || ''
          };
        } else {
          return {
            'SI NO': idx + 1,
            'Client / Customer Name': r.party_name || '',
            'Total Receivable (₹)': r.total_invoiced || 0,
            'Total Received (₹)': r.total_settled || 0,
            'Balance To be Collected (₹)': r.balance || 0,
            'Payment Status': r.status || ''
          };
        }
      });
    } else if (type === 'commercial' || type === 'commercial_data_sheet') {
      const prefix = hasDateRange ? dateLabel : (month && month !== 'all' ? month : (year && year !== 'all' ? `FY_${year}` : 'Cumulative'));
      fileName = `${prefix}_Commercial_Data_Sheet.xlsx`;

      const wb = generateCommercialStatementWorkbook({
        branch,
        month,
        year,
        from_date,
        to_date
      });

      const buffer = writeCommercialWorkbookBuffer(wb);

      // Save synced copy to Documents/Planning and Documents/Accounts
      try {
        const planPath = path.resolve(__dirname, '..', '..', 'Documents', 'Planning', 'Commercial Data Sheet.xlsx');
        fs.writeFileSync(planPath, buffer);
        const accPath = path.resolve(__dirname, '..', '..', 'Documents', 'Accounts', 'Commercial_Data_Sheet.xlsx');
        fs.writeFileSync(accPath, buffer);
      } catch (err) {
        console.error('Failed to save synced copy of Commercial Data Sheet:', err);
      }

      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
      return res.send(buffer);
    }

    if (!exportRows || exportRows.length === 0) {
      return res.status(400).json({ error: 'no entry download not possible', no_data: true });
    }

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(exportRows);
    XLSX.utils.book_append_sheet(wb, ws, sheetTitle.substring(0, 31));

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

router.get('/download-commercial-data', auth, (req, res) => {
  req.query.type = 'commercial';
  return router.handle(req, res);
});

// ═════════════════════════════════════════════════════════════════════════════
// 9. TURNOVER DATA SUMMARY & EXCEL EXPORT (Admin / Manager Overview)
// ═════════════════════════════════════════════════════════════════════════════

function computeTurnoverData({ branch, month, year, from_date, to_date }) {
  const MONTHS_ORDER = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];

  const matchesBranch = (item, b) => {
    if (!b || b === 'all') return true;
    const bLower = String(b).toLowerCase().trim();
    const itemBranch = String(item.branch || '').toLowerCase().trim();
    if (itemBranch) return itemBranch === bLower;
    const z = String(item.zone || '').toLowerCase();
    if (bLower === 'maalur' || bLower === 'bangalore') return z.includes('ka') || z.includes('tn') || z.includes('kl') || z.includes('ap') || !z;
    if (bLower === 'haryana' || bLower === 'delhi') return z.includes('hr') || z.includes('dl') || z.includes('up');
    return true;
  };

  const filterGenericByPeriod = (items) => {
    let list = (items || []).filter(it => matchesBranch(it, branch));
    if (from_date || to_date) {
      return filterAccountsList(list, { from_date, to_date });
    }
    if (month && month !== 'all') {
      const mLower = month.toLowerCase().trim();
      list = list.filter(it => {
        const m = String(it.month || getMonthNameFromDate(it.date || it.entry_date || '') || '').toLowerCase().trim();
        return m === mLower;
      });
    }
    if (year && year !== 'all') {
      list = list.filter(it => {
        const yStr = String(it.year || it.entry_date || it.date || '');
        if (yStr.includes(year)) return true;
        if (year === '2026' && (yStr.includes('2025') || yStr.includes('2026') || yStr.includes('25-26'))) return true;
        return false;
      });
    }
    return list;
  };

  const commercialList = filterGenericByPeriod(getCommercialData());
  const billingList = filterAccountsList(getBillingData(), { month, year, branch, from_date, to_date });
  const receivedList = filterAccountsList(getReceivedData(), { month, year, branch, from_date, to_date });
  const paidList = filterAccountsList(getPaidData(), { month, year, branch, from_date, to_date });
  const poList = filterGenericByPeriod(db.data.purchase_po || []);
  const woList = filterGenericByPeriod(db.data.purchase_wo || []);

  const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

  const commercial_basic = round2(commercialList.reduce((s, r) => s + (parseFloat(r.basic_amount) || 0), 0));
  const commercial_transport = round2(commercialList.reduce((s, r) => s + (parseFloat(r.transport_bill) || 0), 0));
  const commercial_taxable = round2(commercialList.reduce((s, r) => s + (parseFloat(r.total) || ((parseFloat(r.basic_amount) || 0) + (parseFloat(r.transport_bill) || 0))), 0));
  const commercial_gst = round2(commercialList.reduce((s, r) => s + (parseFloat(r.tax_amount) || ((parseFloat(r.cgst) || 0) + (parseFloat(r.sgst) || 0))), 0));
  const commercial_grand_total = round2(commercialList.reduce((s, r) => s + (parseFloat(r.grand_total) || 0), 0));

  const billing_total = round2(billingList.reduce((s, r) => s + (parseFloat(r.total) || 0), 0));
  const billing_qty = round2(billingList.reduce((s, r) => s + (parseFloat(r.qty) || 0), 0));
  const received_total = round2(receivedList.reduce((s, r) => s + (parseFloat(r.amount) || 0), 0));
  const paid_total = round2(paidList.reduce((s, r) => s + (parseFloat(r.amount) || 0), 0));
  const po_spend = round2(poList.reduce((s, r) => s + (parseFloat(r.total) || 0), 0));
  const wo_spend = round2(woList.reduce((s, r) => s + (parseFloat(r.total) || 0), 0));

  // Monthly breakdown
  const monthMap = new Map();
  const ensureMonth = (mRaw, dateFallback) => {
    const mName = String(mRaw || getMonthNameFromDate(dateFallback || '') || 'Unknown').trim();
    const matched = MONTHS_ORDER.find(m => m.toLowerCase() === mName.toLowerCase()) || mName;
    if (!monthMap.has(matched)) {
      monthMap.set(matched, {
        month: matched,
        commercial_count: 0,
        commercial_taxable: 0,
        commercial_gst: 0,
        commercial_grand_total: 0,
        billing_count: 0,
        billing_total: 0,
        received_total: 0,
        procurement_total: 0
      });
    }
    return monthMap.get(matched);
  };

  commercialList.forEach(r => {
    const row = ensureMonth(r.month, r.entry_date || r.customer_po_date);
    row.commercial_count += 1;
    row.commercial_taxable = round2(row.commercial_taxable + (parseFloat(r.total) || ((parseFloat(r.basic_amount) || 0) + (parseFloat(r.transport_bill) || 0))));
    row.commercial_gst = round2(row.commercial_gst + (parseFloat(r.tax_amount) || ((parseFloat(r.cgst) || 0) + (parseFloat(r.sgst) || 0))));
    row.commercial_grand_total = round2(row.commercial_grand_total + (parseFloat(r.grand_total) || 0));
  });
  billingList.forEach(r => {
    const row = ensureMonth(r.month, r.date);
    row.billing_count += 1;
    row.billing_total = round2(row.billing_total + (parseFloat(r.total) || 0));
  });
  receivedList.forEach(r => {
    const row = ensureMonth(r.month, r.date);
    row.received_total = round2(row.received_total + (parseFloat(r.amount) || 0));
  });
  [...poList, ...woList].forEach(r => {
    const row = ensureMonth(r.month, r.date || r.po_date || r.wo_date);
    row.procurement_total = round2(row.procurement_total + (parseFloat(r.total) || 0));
  });

  const monthly_breakdown = Array.from(monthMap.values()).sort((a, b) => {
    const ia = MONTHS_ORDER.indexOf(a.month);
    const ib = MONTHS_ORDER.indexOf(b.month);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.month.localeCompare(b.month);
  });

  // Party-wise breakdown
  const partyMap = new Map();
  const ensureParty = (name) => {
    const clean = String(name || 'Unknown Party').trim() || 'Unknown Party';
    const key = clean.toLowerCase();
    if (!partyMap.has(key)) {
      partyMap.set(key, {
        party_name: clean,
        commercial_count: 0,
        commercial_total: 0,
        billing_count: 0,
        billing_total: 0,
        combined_total: 0
      });
    }
    return partyMap.get(key);
  };

  commercialList.forEach(r => {
    const p = ensureParty(r.customer_name || r.project_name);
    const gt = parseFloat(r.grand_total) || 0;
    p.commercial_count += 1;
    p.commercial_total = round2(p.commercial_total + gt);
    p.combined_total = round2(p.combined_total + gt);
  });
  billingList.forEach(r => {
    const p = ensureParty(r.party_name);
    const tot = parseFloat(r.total) || 0;
    p.billing_count += 1;
    p.billing_total = round2(p.billing_total + tot);
    p.combined_total = round2(p.combined_total + tot);
  });

  const party_breakdown = Array.from(partyMap.values()).sort((a, b) => b.combined_total - a.combined_total);

  return {
    summary: {
      commercial_count: commercialList.length,
      commercial_basic,
      commercial_transport,
      commercial_taxable,
      commercial_gst,
      commercial_grand_total,
      billing_count: billingList.length,
      billing_qty,
      billing_total,
      received_total,
      paid_total,
      po_spend,
      wo_spend,
      total_procurement: round2(po_spend + wo_spend)
    },
    monthly_breakdown,
    party_breakdown
  };
}

router.get('/turnover-data', auth, (req, res) => {
  try {
    const { branch = 'all', month = 'all', year = 'all', from_date = '', to_date = '' } = req.query;
    const data = computeTurnoverData({ branch, month, year, from_date, to_date });
    res.json({ success: true, ...data });
  } catch (err) {
    console.error('GET /api/accounts/turnover-data error:', err);
    res.status(500).json({ error: err.message || 'Failed to compute turnover data' });
  }
});

router.get('/download-turnover', auth, (req, res) => {
  try {
    const { branch = 'all', month = 'all', year = 'all', from_date = '', to_date = '' } = req.query;
    const normBranch = (val) => String(val || 'Maalur').trim().toLowerCase();
    const byBranch = (rows) => (branch === 'all' ? rows : rows.filter((r) => normBranch(r.branch) === normBranch(branch)));

    const billingList = filterAccountsList(byBranch(getBillingData()), { month: 'all', year, from_date, to_date });
    const commercialList = filterAccountsList(byBranch(getCommercialData()), { month: 'all', year, from_date, to_date }, 'entry_date');
    const poList = byBranch(db.data.purchase_po || []);
    const woList = byBranch(db.data.purchase_wo || []);
    const paidList = filterAccountsList(byBranch(getPaidData()), { month: 'all', year, from_date, to_date });
    const maintenanceList = byBranch(db.data.maintenance_records || []);
    const attendanceList = byBranch(db.data.purchase_attendance || []);

    const wb = generateTurnoverWorkbook({
      billingList,
      commercialList,
      poList,
      woList,
      paidList,
      maintenanceList,
      attendanceList,
      year,
    });

    const label = (from_date || to_date) ? `${from_date || 'start'}_to_${to_date || 'end'}` : `${month || 'All'}_${year || 'All'}`;
    const fileName = `Turnover_Data_${branch || 'All'}_${label}.xlsx`;
    const buffer = writeTurnoverWorkbookBuffer(wb);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.send(buffer);
  } catch (err) {
    console.error('GET /api/accounts/download-turnover error:', err);
    res.status(500).json({ error: err.message || 'Failed to download turnover report' });
  }
});

function getMisInputsKey(branch, year) {
  const b = String(branch || 'all').trim().toLowerCase() || 'all';
  const y = String(year || 'all').trim().toLowerCase() || 'all';
  return `${b}__${y}`;
}

function getMisManualInputs(branch, year) {
  const store = db.data.mis_manual_inputs || {};
  const exact = store[getMisInputsKey(branch, year)];
  if (exact) return exact;
  if (year !== 'all' && store[getMisInputsKey(branch, 'all')]) return store[getMisInputsKey(branch, 'all')];
  return {};
}

router.get('/mis-inputs', auth, (req, res) => {
  try {
    const { branch = 'all', year = 'all' } = req.query;
    res.json({
      branch,
      year,
      inputs: getMisManualInputs(branch, year),
    });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to load MIS inputs' });
  }
});

router.post('/mis-inputs', auth, (req, res) => {
  try {
    const { branch = 'all', year = 'all', inputs = {} } = req.body || {};
    if (!db.data.mis_manual_inputs || typeof db.data.mis_manual_inputs !== 'object') {
      db.data.mis_manual_inputs = {};
    }
    const key = getMisInputsKey(branch, year);
    const existing = db.data.mis_manual_inputs[key] || {};
    db.data.mis_manual_inputs[key] = {
      ...existing,
      ...inputs,
      updated_at: new Date().toISOString(),
    };
    db.save();
    res.json({ ok: true, inputs: db.data.mis_manual_inputs[key] });
  } catch (err) {
    console.error('POST /api/accounts/mis-inputs error:', err);
    res.status(500).json({ error: err.message || 'Failed to save MIS inputs' });
  }
});

router.get('/mis-data', auth, (req, res) => {
  try {
    const { branch = 'all', year = 'all' } = req.query;
    const normBranch = (val) => String(val || 'Maalur').trim().toLowerCase();
    const byBranch = (rows) => (branch === 'all' ? rows : rows.filter((r) => normBranch(r.branch) === normBranch(branch)));

    const billingList = byBranch(getBillingData());
    const commercialList = byBranch(getCommercialData());
    const poList = byBranch(db.data.purchase_po || []);
    const woList = byBranch(db.data.purchase_wo || []);
    const maintenanceList = byBranch(db.data.maintenance_records || []);
    const materialsByBranch = {};
    const allMats = db.data.purchase_materials || {};
    if (branch === 'all') {
      Object.assign(materialsByBranch, allMats);
    } else {
      const bKey = Object.keys(allMats).find((k) => normBranch(k) === normBranch(branch)) || branch;
      if (allMats[bKey]) materialsByBranch[bKey] = allMats[bKey];
    }

    const manualInputs = getMisManualInputs(branch, year);
    const FY_MONTHS = ['April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December', 'January', 'February', 'March'];
    const SHORT_MONTHS = ['APR', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER', 'JANUARY', 'FEBRUARY', 'MARCH'];
    const byMonth = Object.fromEntries(FY_MONTHS.map((m) => [m, { sales: 0, purchase: 0, staff: 0, overhead: 0 }]));

    const getMonthName = (dateStr) => {
      if (!dateStr) return null;
      const d = new Date(dateStr);
      if (Number.isNaN(d.getTime())) return null;
      const names = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
      return names[d.getMonth()];
    };

    if (commercialList.length > 0) {
      commercialList.forEach((c) => {
        const m = getMonthName(c.entry_date || c.date);
        if (m && byMonth[m]) byMonth[m].sales += Number(c.basic_amount || c.total_amount || 0);
      });
    }
    billingList.forEach((b) => {
      const m = getMonthName(b.date || b.invoice_date);
      if (m && byMonth[m]) byMonth[m].sales += Number(b.total || b.basic_amount || 0);
    });
    poList.forEach((p) => {
      const m = getMonthName(p.po_date || p.date);
      if (m && byMonth[m]) byMonth[m].purchase += Number(p.basic || p.total_amount || 0);
    });
    woList.forEach((w) => {
      const m = getMonthName(w.work_date || w.wo_date || w.date);
      if (m && byMonth[m]) byMonth[m].purchase += Number(w.basic || w.total_amount || 0);
    });
    maintenanceList.forEach((r) => {
      const m = getMonthName(r.date || r.created_at);
      if (!m || !byMonth[m]) return;
      const text = `${r.category || ''} ${r.title || ''}`.toLowerCase();
      const isStaff = (
        text.includes('director') || text.includes('remuneration') || text.includes('salary') || text.includes('salaries') ||
        text.includes('wages') || text.includes('pf') || text.includes('esi') || text.includes('bonus') ||
        text.includes('gratuity') || text.includes('taxi') || text.includes('petrol') || text.includes('convey') ||
        text.includes('local travel') || text.includes('medical') || text.includes('welfare') ||
        text.includes('boarding') || text.includes('lodging') ||
        (text.includes('rent') && (text.includes('staff') || text.includes('anish') || text.includes('employee') || text.includes('room')))
      );
      if (isStaff) byMonth[m].staff += Number(r.amount || 0);
      else byMonth[m].overhead += Number(r.amount || 0);
    });

    let runningOpen = Number(manualInputs.openingStock || 0);
    let latestClosing = null;
    const monthly = FY_MONTHS.map((m, i) => {
      const s = byMonth[m].sales;
      const p = byMonth[m].purchase;
      const scObj = (manualInputs.staffCost || {})[m] || {};
      const manualStaff = Object.values(scObj).reduce((acc, v) => acc + Number(v || 0), 0);
      const staff = byMonth[m].staff + manualStaff;
      const ffObj = (manualInputs.factoryFixed || {})[m] || {};
      const ff = Object.values(ffObj).reduce((acc, v) => acc + Number(v || 0), 0);
      const o = byMonth[m].overhead + ff;
      const provObj = (manualInputs.provisions || {})[m] || {};
      const prov = Object.values(provObj).reduce((acc, v) => acc + Number(v || 0), 0);
      const csObj = (manualInputs.closingStock || {})[m] || {};
      const closing = Object.values(csObj).reduce((acc, v) => acc + Number(v || 0), 0);
      const hasClosing = closing > 0;
      const gp = hasClosing ? (s + closing) - (runningOpen + p + staff + o) : null;
      const np = gp !== null ? gp - prov : null;
      const openForThisMonth = runningOpen;
      if (hasClosing) {
        runningOpen = closing;
        latestClosing = closing;
      }
      return {
        month: SHORT_MONTHS[i],
        monthFull: m,
        openingStock: openForThisMonth,
        sales: s,
        purchase: p,
        staffCost: staff,
        overhead: o,
        provisions: prov,
        closingStock: hasClosing ? closing : null,
        grossProfit: gp,
        netProfit: np,
      };
    });

    const totalSales = monthly.reduce((a, b) => a + b.sales, 0);
    const totalPurchase = monthly.reduce((a, b) => a + b.purchase, 0);
    const totalStaffCost = monthly.reduce((a, b) => a + b.staffCost, 0);
    const totalOverhead = monthly.reduce((a, b) => a + b.overhead, 0);
    const totalProvisions = monthly.reduce((a, b) => a + b.provisions, 0);
    const openingStock = Number(manualInputs.openingStock || 0);
    const grossProfit = latestClosing !== null ? (totalSales + latestClosing) - (openingStock + totalPurchase + totalStaffCost + totalOverhead) : null;
    const netProfit = grossProfit !== null ? grossProfit - totalProvisions : null;
    const totalCapEx = (Array.isArray(manualInputs.capitalExpenditure) ? manualInputs.capitalExpenditure : []).reduce((a, c) => a + Number(c.amount || 0), 0);

    res.json({
      branch,
      year,
      kpis: {
        totalSales,
        totalPurchase,
        totalStaffCost,
        totalOverhead,
        totalProvisions,
        openingStock,
        closingStock: latestClosing,
        grossProfit,
        netProfit,
        totalCapEx,
      },
      monthly,
      manualInputs,
      sheets: [
        'MIS Dashboard', 'Review Notes', 'MIS Board Summary', 'MIS Monthly Summary',
        'Sales', 'Purchase', 'Staff Cost', 'Factory Overhead', 'Admin & Finance Cost',
        'Stock', 'Capital Expenditure', 'Detailed', 'Sheet1', 'Capital detailed', 'Coil and Insulation',
      ],
    });
  } catch (err) {
    console.error('GET /api/accounts/mis-data error:', err);
    res.status(500).json({ error: err.message || 'Failed to compute MIS data' });
  }
});

router.get('/download-mis', auth, (req, res) => {
  try {
    const { branch = 'all', year = 'all' } = req.query;
    const normBranch = (val) => String(val || 'Maalur').trim().toLowerCase();
    const byBranch = (rows) => (branch === 'all' ? rows : rows.filter((r) => normBranch(r.branch) === normBranch(branch)));

    const billingList = byBranch(getBillingData());
    const commercialList = byBranch(getCommercialData());
    const poList = byBranch(db.data.purchase_po || []);
    const woList = byBranch(db.data.purchase_wo || []);
    const maintenanceList = byBranch(db.data.maintenance_records || []);
    const materialsByBranch = {};
    const allMats = db.data.purchase_materials || {};
    if (branch === 'all') {
      Object.assign(materialsByBranch, allMats);
    } else {
      const bKey = Object.keys(allMats).find((k) => normBranch(k) === normBranch(branch)) || branch;
      if (allMats[bKey]) materialsByBranch[bKey] = allMats[bKey];
    }

    const manualInputs = getMisManualInputs(branch, year);
    const wb = generateMisWorkbook({
      billingList,
      commercialList,
      poList,
      woList,
      maintenanceList,
      materialsByBranch,
      manualInputs,
      branch,
      year,
    });

    const fyLabel = year && year !== 'all' ? year : 'FY_2026-27';
    const fileName = `MIS_Data_${branch || 'All'}_${fyLabel}.xlsx`;
    const buffer = writeMisWorkbookBuffer(wb);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.send(buffer);
  } catch (err) {
    console.error('GET /api/accounts/download-mis error:', err);
    res.status(500).json({ error: err.message || 'Failed to download MIS report' });
  }
});

// Schedule periodic notification check for due / overdue payables
setTimeout(() => {
  checkAndGeneratePayableDueNotifications();
}, 2000);

const payableNotificationInterval = setInterval(() => {
  checkAndGeneratePayableDueNotifications();
}, 30 * 60 * 1000);
if (payableNotificationInterval.unref) payableNotificationInterval.unref();

router.checkAndGeneratePayableDueNotifications = checkAndGeneratePayableDueNotifications;
router.filterPayableList = filterPayableList;
router.filterReceivableList = filterReceivableList;
router.isPayableUnpaid = isPayableUnpaid;
router.isReceivableUnpaid = isReceivableUnpaid;
router.getPayableData = getPayableData;
router.getReceivableData = getReceivableData;
router.getPaidData = getPaidData;
router.getReceivedData = getReceivedData;

module.exports = router;
