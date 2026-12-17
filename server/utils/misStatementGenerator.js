const XLSXStyle = require('xlsx-js-style');

const FY_MONTHS = [
  { num: 4, abbr: 'APR', full: 'April', short: 'Apr' },
  { num: 5, abbr: 'MAY', full: 'May', short: 'May' },
  { num: 6, abbr: 'JUNE', full: 'June', short: 'Jun' },
  { num: 7, abbr: 'JULY', full: 'July', short: 'Jul' },
  { num: 8, abbr: 'AUGUST', full: 'August', short: 'Aug' },
  { num: 9, abbr: 'SEPTEMBER', full: 'September', short: 'Sep' },
  { num: 10, abbr: 'OCTOBER', full: 'October', short: 'Oct' },
  { num: 11, abbr: 'NOVEMBER', full: 'November', short: 'Nov' },
  { num: 12, abbr: 'DECEMBER', full: 'December', short: 'Dec' },
  { num: 1, abbr: 'JANUARY', full: 'January', short: 'Jan' },
  { num: 2, abbr: 'FEBRUARY', full: 'February', short: 'Feb' },
  { num: 3, abbr: 'MARCH', full: 'March', short: 'Mar' },
];

const SALES_VOUCHERS = [
  'Freight Outward',
  'Freight Outward IGST',
  'KNND GST SALES',
  'Camair GST SALES',
  'Others GST SALES',
  'Pressure Testing GST sales',
  'Scrap GST sales',
  'GST SEZ SALES',
  'KNND IGST SALES',
  'Others IGST SALES',
  'Pressure Testing IGST sales',
  'Stock Transfer',
  'Credit Note',
];

const PURCHASE_PRIMARY_VOUCHERS = [
  'Local Purchase (Coil)',
  'Local Purchase (Aluminium Coil)',
  'Local Purchase (GI L Angle)',
  'Local Purchase (Insulation)',
  'Local Purchase (Others)',
  'Intersate Purchase (Coil)',
  'Intersate Purchase (Insulation)',
  'Intersate Purchase (PU Chemical)',
  'Intersate Purchase (Others)',
  'Purchase Import',
  'Job Work Charges (insulation)',
  'Local Purchase (Corners)',
  'Store Consumed',
  'Repair maintenance P&M ',
];

const PURCHASE_OTHER_VOUCHERS = [
  'Carriage Inward',
  'Repair maintenance ',
  'Consumables (Co2)',
  'Weighment',
  'Loading & unlaoding',
  'Repair maintenance P&M (Transport)',
  'Other Expenses P&M',
  'Custom Duty',
  'Local Purchase (Stationery)',
];

const STAFF_SALARY_VOUCHERS = [
  'Salaries & Wages',
  'Conveyance - Staff ',
  'Bonus /Incentive',
  'Gratuity_ LIC Group Gratuity Scheme ',
  "PF Payable-Employer's Contribution",
  'EDLIS Administation & Inspection, Pension',
  'PF Adminstration Charges (A/c No.2)',
  'Labour Welfare Expenses',
  "ESI Employer's Contribution",
];

const STAFF_DIRECTOR_VOUCHERS = [
  'Directors Remuneration',
  'Directors Conveyance',
  'Directors Vehicles Maintenance (Repairs) ',
  'Directors Drivers Salary',
  'Directors Mediclaim',
  'Directors Training',
  'Taxi Hire Charges',
  'Incentives',
  "Employee's Benefit Exps ESOP",
];

const STAFF_OTHER_VOUCHERS = [
  'Rent (Anish)',
  'Travel Conveyance Local',
  'Travel Conveyance Outstation',
  'Foreign Travel',
  'Conveyance - Petrol',
  'Telephone Allowance - Airtel  Corporate Connection',
  'Staff Medical Allowance',
  'Staff Welfare Expenses',
  'Food & Brewerage',
  'Estamping',
  'Staff Boarding & Loadging',
];

const FACTORY_OH_VOUCHERS = [
  'Outsource Manpower Charges',
  'Outsource Manpower OT Charges',
  'Outsource Manpower Bonus',
  'Outsource Manpower Gratuity',
  'Repairs & Maintenance - Factory',
  'Repairs & Maintenance - Test',
  'Repairs & Maintenance - Civil Work',
  'Repairs & Maintenance - CC TV',
  'Repair maintenance (Electric)',
  'Repair maintenance (Car)',
  'Food & Brewerage (Employees)',
  'Security Charges',
  'Refreshment Charges',
  'Consumables',
  "Employees's Welfare Expenses",
  "Employee's Medical Allowance",
  '__HDR_RENT__',
  'Insurance',
  'Prepaid Insurance',
  'Rate & Taxes',
  'Rent',
  '__BLANK__',
  '__HDR_POWER__',
  'Electricity Charges',
  'Repairs & Maintenance -D G Set',
];

const ADMIN_COMM_VOUCHERS = ['Mobile & Internet ', 'Courier Charges'];
const ADMIN_COMP_VOUCHERS = ['Computer & Accessories ', 'Hiring Charges (lease Lap tops)', 'Software Maintenance/Upgrade'];
const ADMIN_PRINT_VOUCHERS = ['Printing Charges', 'Stationery', 'Sanitary'];
const ADMIN_AUDIT_VOUCHERS = ['Legal & professional Charges', 'Auditors out of pocket exps, Local conveyance'];
const ADMIN_FIN_VOUCHERS = ['Bank Charges'];
const ADMIN_OTHER_VOUCHERS = [
  'Carriage Outward',
  'Miscelleneous Expense',
  'Coil Testing',
  'Subscription/Membership ',
  'Refreshment Charges (others)',
  'Donation',
  'Fines, penalty & Damages',
  'Pooja Expenses',
  'Food & Brewerage (Others)',
  'Boarding & Loadging',
  'Prasad Conveyance',
  'Cleaning Charges',
  'Transportation Chrg ',
  'Maddur Expenses ',
  'Travel Fare',
];

const THIN_BORDER = {
  top: { style: 'thin', color: { rgb: 'CBD5E1' } },
  bottom: { style: 'thin', color: { rgb: 'CBD5E1' } },
  left: { style: 'thin', color: { rgb: 'CBD5E1' } },
  right: { style: 'thin', color: { rgb: 'CBD5E1' } },
};

const MED_BORDER = {
  top: { style: 'medium', color: { rgb: '1F4E78' } },
  bottom: { style: 'medium', color: { rgb: '1F4E78' } },
  left: { style: 'thin', color: { rgb: 'CBD5E1' } },
  right: { style: 'thin', color: { rgb: 'CBD5E1' } },
};

const FMT_INR = '₹#,##0;[RED]"(₹"#,##0")";-';
const FMT_NUM = '#,##0;(#,##0);-';
const FMT_PCT = '0.0%;[RED](0.0%);-';

function colLetter(idx) {
  let s = '';
  let n = idx + 1;
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function vCell(v, { fill, font, align, numFmt, border } = {}) {
  const cell = { v: v === undefined || v === null ? '' : v, t: typeof v === 'number' ? 'n' : 's', s: {} };
  if (fill) cell.s.fill = { fgColor: { rgb: fill } };
  if (font) cell.s.font = font;
  if (align) cell.s.alignment = align;
  if (numFmt) cell.s.numFmt = numFmt;
  cell.s.border = border || THIN_BORDER;
  return cell;
}

function fCell(f, cached = 0, { fill, font, align, numFmt, border } = {}) {
  const cell = { f, v: cached, t: typeof cached === 'number' ? 'n' : 's', s: {} };
  if (fill) cell.s.fill = { fgColor: { rgb: fill } };
  if (font) cell.s.font = font;
  if (align) cell.s.alignment = align;
  if (numFmt) cell.s.numFmt = numFmt;
  cell.s.border = border || THIN_BORDER;
  return cell;
}

function parseDateParts(dateStr, fallbackMonth, fallbackYear) {
  const s = String(dateStr || '').trim();
  let y = 0;
  let m = 0;
  const iso = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (iso) {
    y = parseInt(iso[1], 10);
    m = parseInt(iso[2], 10);
  } else {
    const dmy = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
    if (dmy) {
      m = parseInt(dmy[2], 10);
      y = parseInt(dmy[3], 10);
      if (y < 100) y += 2000;
    }
  }
  if (!m && fallbackMonth) {
    const ml = String(fallbackMonth).trim().toLowerCase();
    const found = FY_MONTHS.find(fm => fm.full.toLowerCase() === ml || fm.short.toLowerCase() === ml);
    if (found) m = found.num;
  }
  if (!y && fallbackYear) {
    const yn = parseInt(fallbackYear, 10);
    if (!Number.isNaN(yn)) y = yn;
  }
  return { year: y, monthNum: m };
}

function resolveFyStartYear(yearParam, rows) {
  const explicit = parseInt(yearParam, 10);
  if (!Number.isNaN(explicit) && explicit >= 2000) return explicit;
  const years = [];
  for (const r of rows) {
    const { year, monthNum } = parseDateParts(r.date || r.entry_date, r.month, r.year);
    if (year >= 2000) years.push(monthNum >= 1 && monthNum <= 3 ? year - 1 : year);
  }
  if (years.length > 0) return Math.max(...years);
  const now = new Date();
  return now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
}

function mapSalesVoucher(row) {
  const party = String(row.party_name || row.customer_name || row.customer || '').toLowerCase();
  const prod = String(row.product || '').toLowerCase();
  const zone = String(row.zone || '').toLowerCase();
  const isInter = zone && !zone.includes('ka') && !zone.includes('local');

  if (prod.includes('stock transfer') || party.includes('stock transfer') || party.includes('haryana')) return 'Stock Transfer';
  if (prod.includes('pressure')) return isInter ? 'Pressure Testing IGST sales' : 'Pressure Testing GST sales';
  if (prod.includes('scrap')) return 'Scrap GST sales';
  if (party.includes('knnd')) return isInter ? 'KNND IGST SALES' : 'KNND GST SALES';
  if (party.includes('camair')) return 'Camair GST SALES';
  return isInter ? 'Others IGST SALES' : 'Others GST SALES';
}

function mapPurchaseVoucher(rec) {
  const text = [rec.raw_material, rec.item_description, rec.po_category, rec.category, rec.description].filter(Boolean).join(' ').toUpperCase();
  if (text.includes('LABOUR') || text.includes('INSULATION') && text.includes('CHARGES') || rec.wo_no) return 'Job Work Charges (insulation)';
  if (text.includes('ALUMINIUM') || text.includes('ALU')) return 'Local Purchase (Aluminium Coil)';
  if (text.includes('GSM') || text.includes('COIL')) return 'Local Purchase (Coil)';
  if (text.includes('CORNER')) return 'Local Purchase (Corners)';
  if (text.includes('INSUL') || text.includes('ARMAFLEX') || text.includes('KFLEX') || text.includes('SUPREME')) return 'Local Purchase (Insulation)';
  if (text.includes('ANGLE')) return 'Local Purchase (GI L Angle)';
  if (text.includes('FREIGHT') || text.includes('TRANS')) return 'Carriage Inward';
  return 'Local Purchase (Others)';
}

function mapMaintToMisSheet(m) {
  const text = `${m.category || ''} ${m.title || ''}`.toLowerCase();
  // Staff Cost items from Operations & Administration
  if (text.includes('director') && text.includes('convey')) return { sheet: 'Staff Cost', voucher: 'Directors Conveyance' };
  if (text.includes('director') || text.includes('remuneration')) return { sheet: 'Staff Cost', voucher: 'Directors Remuneration' };
  if (text.includes('salary') || text.includes('salaries') || text.includes('wages')) return { sheet: 'Staff Cost', voucher: 'Salaries & Wages' };
  if (text.includes('pf') && text.includes('admin')) return { sheet: 'Staff Cost', voucher: 'PF Adminstration Charges (A/c No.2)' };
  if (text.includes('pf') || text.includes('provident')) return { sheet: 'Staff Cost', voucher: "PF Payable-Employer's Contribution" };
  if (text.includes('esi')) return { sheet: 'Staff Cost', voucher: "ESI Employer's Contribution" };
  if (text.includes('bonus') || text.includes('incentive')) return { sheet: 'Staff Cost', voucher: 'Bonus /Incentive' };
  if (text.includes('gratuity')) return { sheet: 'Staff Cost', voucher: 'Gratuity_ LIC Group Gratuity Scheme ' };
  if (text.includes('taxi')) return { sheet: 'Staff Cost', voucher: 'Taxi Hire Charges' };
  if (text.includes('petrol') || (text.includes('convey') && !text.includes('local'))) return { sheet: 'Staff Cost', voucher: 'Conveyance - Petrol' };
  if (text.includes('convey') || text.includes('local travel')) return { sheet: 'Staff Cost', voucher: 'Travel Conveyance Local' };
  if (text.includes('medical')) return { sheet: 'Staff Cost', voucher: 'Staff Medical Allowance' };
  if (text.includes('welfare')) return { sheet: 'Staff Cost', voucher: 'Staff Welfare Expenses' };
  if (text.includes('boarding') || text.includes('lodging')) return { sheet: 'Staff Cost', voucher: 'Staff Boarding & Loadging' };
  if (text.includes('rent') && (text.includes('staff') || text.includes('anish') || text.includes('employee') || text.includes('room'))) {
    return { sheet: 'Staff Cost', voucher: 'Rent (Anish)' };
  }
  // Factory Overhead items
  if (text.includes('outsource') && text.includes('ot')) return { sheet: 'Factory Overhead', voucher: 'Outsource Manpower OT Charges' };
  if (text.includes('outsource') || text.includes('manpower')) return { sheet: 'Factory Overhead', voucher: 'Outsource Manpower Charges' };
  if (text.includes('electric') || text.includes('bescom')) return { sheet: 'Factory Overhead', voucher: 'Electricity Charges' };
  if (text.includes('diesel') || text.includes('dg') || text.includes('generator')) return { sheet: 'Factory Overhead', voucher: 'Repairs & Maintenance -D G Set' };
  if (text.includes('security')) return { sheet: 'Factory Overhead', voucher: 'Security Charges' };
  if (text.includes('rent')) return { sheet: 'Factory Overhead', voucher: 'Rent' };
  if (text.includes('blade') || text.includes('nozzle') || text.includes('consumable') || text.includes('oil') || text.includes('machine')) {
    return { sheet: 'Factory Overhead', voucher: 'Repairs & Maintenance - Factory' };
  }
  if (text.includes('vehicle')) return { sheet: 'Factory Overhead', voucher: 'Repair maintenance (Car)' };
  if (text.includes('dinner') || text.includes('food') || text.includes('water')) return { sheet: 'Factory Overhead', voucher: 'Food & Brewerage (Employees)' };
  if (text.includes('tea') || text.includes('coffee') || text.includes('snack') || text.includes('refresh')) return { sheet: 'Factory Overhead', voucher: 'Refreshment Charges' };
  // Admin & Finance Cost items
  if (text.includes('freight') || text.includes('porter') || text.includes('transport')) return { sheet: 'Admin & Finance Cost', voucher: 'Carriage Outward' };
  if (text.includes('travel') || text.includes('auto') || text.includes('fare')) return { sheet: 'Admin & Finance Cost', voucher: 'Travel Fare' };
  if (text.includes('print') || text.includes('stationery')) return { sheet: 'Admin & Finance Cost', voucher: 'Stationery' };
  if (text.includes('courier')) return { sheet: 'Admin & Finance Cost', voucher: 'Courier Charges' };
  if (text.includes('clean')) return { sheet: 'Admin & Finance Cost', voucher: 'Cleaning Charges' };
  return { sheet: 'Admin & Finance Cost', voucher: 'Miscelleneous Expense' };
}

/**
 * Build the `Detailed` ledger sheet (Columns A..H: Tally, MIS Sheet, Date, Particulars, Voucher Type, Basic value, Narration, Month).
 */
function buildDetailedSheet(detailedRows) {
  const headers = ['Tally', 'MIS Sheet', 'Date', 'Particulars', 'Voucher Type', 'Basic value', 'Narration', 'Month'];
  const headerRow = headers.map(h =>
    vCell(h, { fill: '1F4E78', font: { bold: true, color: { rgb: 'FFFFFF' }, sz: 10 }, align: { horizontal: 'center', vertical: 'center' } })
  );
  const aoa = [headerRow];

  detailedRows.forEach((d, idx) => {
    const r = idx + 2;
    const isSales = d.misSheet === 'Sales';
    const valFill = isSales ? 'FBE5D6' : 'E2F0D9';
    aoa.push([
      vCell(d.tally),
      vCell(d.misSheet),
      vCell(d.date, { align: { horizontal: 'center' } }),
      vCell(d.particulars),
      vCell(d.voucherType),
      vCell(Number(d.basicValue || 0), { fill: valFill, align: { horizontal: 'right' }, numFmt: '#,##0.00' }),
      vCell(d.narration),
      fCell(`IF(C${r}="","",TEXT(C${r},"mmmm"))`, d.monthFull || '', { align: { horizontal: 'center' } }),
    ]);
  });

  const ws = XLSXStyle.utils.aoa_to_sheet(aoa);
  ws['!cols'] = [{ wch: 18 }, { wch: 20 }, { wch: 13 }, { wch: 28 }, { wch: 30 }, { wch: 16 }, { wch: 44 }, { wch: 12 }];
  return ws;
}

/**
 * Build `Sales`, `Purchase`, `Staff Cost`, `Factory Overhead`, or `Admin & Finance Cost` using SUMIFS against `Detailed`.
 */
function buildScheduleSheet(title, colStartRow, rowSpecs, totalLabel = 'Total') {
  const aoa = [];
  for (let r = 1; r < colStartRow - 1; r++) aoa.push([]);

  if (colStartRow === 3) {
    aoa.push([vCell(''), vCell('Camduct India Pvt Ltd', { fill: '17365D', font: { bold: true, color: { rgb: 'FFFFFF' }, sz: 11 } })]);
  } else {
    aoa[0] = [vCell(''), vCell('Camduct India Pvt Ltd', { fill: '17365D', font: { bold: true, color: { rgb: 'FFFFFF' }, sz: 11 } })];
  }

  const hdrRow = [
    vCell(''),
    vCell('Particulars', { fill: '1F4E78', font: { bold: true, color: { rgb: 'FFFFFF' }, sz: 10 } }),
    ...FY_MONTHS.map(fm => vCell(fm.full, { fill: '1F4E78', font: { bold: true, color: { rgb: 'FFFFFF' }, sz: 10 }, align: { horizontal: 'center' } })),
    vCell('Consolidated', { fill: '1F4E78', font: { bold: true, color: { rgb: 'FFFFFF' }, sz: 10 }, align: { horizontal: 'center' } }),
  ];
  aoa.push(hdrRow);

  rowSpecs.forEach((spec, idx) => {
    const excelRow = colStartRow + 1 + idx;
    if (spec.kind === 'blank') {
      aoa.push([]);
      return;
    }
    if (spec.kind === 'header') {
      aoa.push([vCell(''), vCell(spec.label, { fill: 'C5E0B4', font: { bold: true, sz: 10 } })]);
      return;
    }
    if (spec.kind === 'subtotal') {
      const row = [vCell(''), vCell(spec.label, { fill: 'C5E0B4', font: { bold: true, sz: 10 }, border: MED_BORDER })];
      for (let m = 0; m < 12; m++) {
        const col = colLetter(2 + m);
        row.push(fCell(`SUM(${col}${spec.from}:${col}${spec.to})`, 0, { fill: 'C5E0B4', font: { bold: true }, numFmt: FMT_NUM, border: MED_BORDER }));
      }
      row.push(fCell(`SUM(C${excelRow}:N${excelRow})`, 0, { fill: 'C5E0B4', font: { bold: true }, numFmt: FMT_NUM, border: MED_BORDER }));
      aoa.push(row);
      return;
    }
    if (spec.kind === 'total') {
      const row = [vCell(''), vCell(spec.label || totalLabel, { fill: 'EAF2F8', font: { bold: true, sz: 10 }, border: MED_BORDER })];
      for (let m = 0; m < 12; m++) {
        const col = colLetter(2 + m);
        const fStr = spec.formulaCols ? spec.formulaCols(col) : `SUM(${col}${spec.from}:${col}${spec.to})`;
        row.push(fCell(fStr, 0, { fill: 'EAF2F8', font: { bold: true }, numFmt: FMT_NUM, border: MED_BORDER }));
      }
      row.push(fCell(`SUM(C${excelRow}:N${excelRow})`, 0, { fill: 'EAF2F8', font: { bold: true }, numFmt: FMT_NUM, border: MED_BORDER }));
      aoa.push(row);
      return;
    }
    // Standard line item referencing Detailed! via SUMIFS
    const row = [vCell(''), vCell(spec.label, { font: { sz: 10 } })];
    FY_MONTHS.forEach(fm => {
      row.push(
        fCell(`SUMIFS(Detailed!$F:$F,Detailed!$E:$E,$B${excelRow},Detailed!$H:$H,"${fm.full}")`, 0, { align: { horizontal: 'right' }, numFmt: FMT_NUM })
      );
    });
    row.push(fCell(`SUM(C${excelRow}:N${excelRow})`, 0, { fill: 'EDEDED', font: { bold: true }, align: { horizontal: 'right' }, numFmt: FMT_NUM }));
    aoa.push(row);
  });

  const ws = XLSXStyle.utils.aoa_to_sheet(aoa);
  ws['!cols'] = [{ wch: 3 }, { wch: 38 }, ...Array(12).fill({ wch: 13 }), { wch: 15 }];
  return ws;
}

/**
 * Build the `Stock` month-end physical stock sheet from `purchase_materials`.
 */
function buildStockSheet(fyStartYear, stockTotalsByCat, manualInputs = {}) {
  const manualClosing = manualInputs.closingStock || {};
  const monthEnds = [
    `30-Apr-${fyStartYear}`, `31-May-${fyStartYear}`, `30-Jun-${fyStartYear}`, `31-Jul-${fyStartYear}`,
    `31-Aug-${fyStartYear}`, `30-Sep-${fyStartYear}`, `31-Oct-${fyStartYear}`, `30-Nov-${fyStartYear}`,
    `31-Dec-${fyStartYear}`, `31-Jan-${fyStartYear + 1}`, `28-Feb-${fyStartYear + 1}`, `31-Mar-${fyStartYear + 1}`,
  ];
  const curCalMonth = new Date().getMonth() + 1;
  const activeColIdx = FY_MONTHS.findIndex(fm => fm.num === curCalMonth);
  const colIdxToPopulate = activeColIdx >= 0 ? activeColIdx : 8; // default Dec

  const aoa = [
    [vCell('Month End Physical Stock', { fill: '17365D', font: { bold: true, color: { rgb: 'FFFFFF' }, sz: 12 } })],
    [vCell(''), vCell('Camduct India Pvt Ltd, Malur', { font: { bold: true, sz: 10 } })],
    [vCell(''), vCell('Particulars', { fill: '1F4E78', font: { bold: true, color: { rgb: 'FFFFFF' }, sz: 10 } }),
      ...monthEnds.map(d => vCell(d, { fill: '1F4E78', font: { bold: true, color: { rgb: 'FFFFFF' }, sz: 10 }, align: { horizontal: 'center' } }))],
    [],
  ];

  const mkSubRow = (label, from, to) => {
    const r = [vCell(''), vCell(label, { fill: 'C5E0B4', font: { bold: true } })];
    for (let m = 0; m < 12; m++) {
      const col = colLetter(2 + m);
      r.push(fCell(`SUM(${col}${from}:${col}${to})`, 0, { fill: 'C5E0B4', font: { bold: true }, numFmt: FMT_NUM }));
    }
    return r;
  };
  const mkItemRow = (label, val, catKey = null) => {
    const r = [vCell(''), vCell(label)];
    for (let m = 0; m < 12; m++) {
      const mName = FY_MONTHS[m].full;
      const mc = manualClosing[mName] || {};
      let cellVal = null;
      if (catKey && Number(mc[catKey]) > 0) {
        cellVal = Number(mc[catKey]);
      } else if (m === colIdxToPopulate && Number(val) > 0) {
        cellVal = Number(val);
      }
      r.push(vCell(cellVal, { align: { horizontal: 'right' }, numFmt: FMT_NUM }));
    }
    return r;
  };

  aoa.push(mkSubRow('Coil, Spares & Scrap', 6, 14));
  aoa.push(mkItemRow('GI Coil (120 GSM)', stockTotalsByCat.gi120, 'coilSpares'));
  aoa.push(mkItemRow('Slitted Coil', stockTotalsByCat.slit));
  aoa.push(mkItemRow('Aluminium Coil', stockTotalsByCat.alu));
  aoa.push(mkItemRow('GI Coil (275 GSM)', stockTotalsByCat.gi275));
  aoa.push(mkItemRow('Sheets (GI, Alu. & SS)', stockTotalsByCat.sheets));
  aoa.push(mkItemRow('Spares', stockTotalsByCat.spares));
  aoa.push(mkItemRow('VCD Spares', 0));
  aoa.push(mkItemRow('MS L- Angle and Threaded Rod', stockTotalsByCat.angles));
  aoa.push(mkItemRow('Scrap', stockTotalsByCat.scrap));
  aoa.push([]);

  aoa.push(mkSubRow('Insulation', 17, 25));
  ['Kflex', 'Orient Thermobreak', 'Supreme ', 'Armaflex ', 'Armasound', 'Aerocell ', 'Paramount', 'Aerolam', 'Packing and wrapping '].forEach((lbl, idx) => {
    aoa.push(mkItemRow(lbl, idx === 0 ? stockTotalsByCat.insulation : 0, idx === 0 ? 'insulation' : null));
  });
  aoa.push([]);
  aoa.push(mkItemRow('Finished & Semi Finished Goods', 0, 'finishedGoods'));
  aoa.push([]);
  aoa.push(mkItemRow('Others', 0, 'others'));
  aoa.push([]);

  const totRow = [vCell(''), vCell('Total', { fill: 'EAF2F8', font: { bold: true }, border: MED_BORDER })];
  for (let m = 0; m < 12; m++) {
    const col = colLetter(2 + m);
    totRow.push(fCell(`SUM(${col}5,${col}16,${col}27,${col}29)`, 0, { fill: 'EAF2F8', font: { bold: true }, numFmt: FMT_NUM, border: MED_BORDER }));
  }
  aoa.push(totRow);

  const ws = XLSXStyle.utils.aoa_to_sheet(aoa);
  ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 13 } }];
  ws['!cols'] = [{ wch: 3 }, { wch: 32 }, ...Array(12).fill({ wch: 14 })];
  return ws;
}

/**
 * Build the `MIS Monthly Summary` sheet linking `Sales`, `Purchase`, `Factory Overhead`, `Staff Cost`, `Admin & Finance Cost`, `Stock`, and `Capital Expenditure`.
 */
function buildMisMonthlySummarySheet(manualInputs = {}) {
  const openingStockVal = Number(manualInputs.openingStock || 0);
  const manualProv = manualInputs.provisions || {};
  const aoa = [
    [vCell('CAMDUCT INDIA PVT LTD', { fill: '17365D', font: { bold: true, color: { rgb: 'FFFFFF' }, sz: 12 } })],
    [
      vCell('Particulars', { fill: '1F4E78', font: { bold: true, color: { rgb: 'FFFFFF' } } }),
      ...FY_MONTHS.map(fm => vCell(fm.abbr, { fill: '1F4E78', font: { bold: true, color: { rgb: 'FFFFFF' } }, align: { horizontal: 'center' } })),
      vCell('Consolidated', { fill: '1F4E78', font: { bold: true, color: { rgb: 'FFFFFF' } }, align: { horizontal: 'center' } }),
      vCell('%', { fill: '1F4E78', font: { bold: true, color: { rgb: 'FFFFFF' } }, align: { horizontal: 'center' } }),
    ],
  ];

  // Row 3: Opening Stock
  const r3 = [vCell('Opening Stock'), vCell(openingStockVal, { numFmt: FMT_INR })];
  for (let m = 1; m < 12; m++) {
    const prev = colLetter(m);
    r3.push(fCell(`IF(${prev}17<>"",${prev}17,${prev}3)`, 0, { numFmt: FMT_INR }));
  }
  r3.push(fCell('B3', 0, { fill: 'FFF2CC', numFmt: FMT_INR }));
  aoa.push(r3);

  // Helper for linked rows
  const linkRow = (label, refFn, fill) => {
    const r = [vCell(label, { fill })];
    for (let m = 0; m < 12; m++) {
      const mCol = colLetter(2 + m); // C..N in schedule sheets
      r.push(fCell(refFn(mCol), 0, { fill, numFmt: FMT_INR }));
    }
    const rowNum = aoa.length + 1;
    r.push(fCell(`SUM(B${rowNum}:M${rowNum})`, 0, { fill: fill || 'FFF2CC', font: { bold: true }, numFmt: FMT_INR }));
    return r;
  };

  aoa.push(linkRow('Sales', (mc) => `Sales!${mc}19`));
  aoa.push(linkRow('Stock Transfer', (mc) => `Sales!${mc}17`, 'C5E0B4'));
  aoa.push([]);

  // Row 7: Sales Total
  const r7 = [vCell('Sales Total', { font: { bold: true } })];
  for (let m = 0; m < 12; m++) {
    const c = colLetter(1 + m);
    r7.push(fCell(`${c}4+${c}5`, 0, { font: { bold: true }, numFmt: FMT_INR }));
  }
  r7.push(fCell('SUM(B7:M7)', 0, { fill: 'FFF2CC', font: { bold: true }, numFmt: FMT_INR }));
  aoa.push(r7);

  aoa.push(linkRow('Purchase', (mc) => `Purchase!${mc}32`));
  aoa.push([]);

  // Row 10: Purchase Total
  const r10 = [vCell('Purchase Total', { font: { bold: true } })];
  for (let m = 0; m < 12; m++) {
    const c = colLetter(1 + m);
    r10.push(fCell(`SUM(${c}8:${c}9)`, 0, { font: { bold: true }, numFmt: FMT_INR }));
  }
  r10.push(fCell('SUM(B10:M10)', 0, { fill: 'FFF2CC', font: { bold: true }, numFmt: FMT_INR }));
  aoa.push(r10);

  aoa.push([vCell('Direct Expenses', { font: { bold: true } })]);
  aoa.push(linkRow('Factory Overhead', (mc) => `'Factory Overhead'!${mc}31`));
  aoa.push(linkRow('Staff Cost', (mc) => `'Staff Cost'!${mc}43`));
  aoa.push([]);

  // Row 15: Sub Total Direct Expenses
  const r15 = [vCell('Sub Total', { fill: 'EAF2F8', font: { bold: true } })];
  for (let m = 0; m < 12; m++) {
    const c = colLetter(1 + m);
    r15.push(fCell(`SUM(${c}12:${c}14)`, 0, { fill: 'EAF2F8', font: { bold: true }, numFmt: FMT_INR }));
  }
  r15.push(fCell('SUM(B15:M15)', 0, { fill: 'EAF2F8', font: { bold: true }, numFmt: FMT_INR }));
  aoa.push(r15);
  aoa.push([]);

  // Row 17: Closing Stock
  const r17 = [vCell('Closing Stock')];
  for (let m = 0; m < 12; m++) {
    const sc = colLetter(2 + m);
    r17.push(fCell(`IF(Stock!${sc}31=0,"",Stock!${sc}31)`, 0, { numFmt: FMT_INR }));
  }
  r17.push(fCell('IFERROR(LOOKUP(2,1/(B17:M17<>""),B17:M17),"")', 0, { fill: 'FFF2CC', font: { bold: true }, numFmt: FMT_INR }));
  aoa.push(r17);
  aoa.push([]);

  // Row 19: Gross Profit
  const r19 = [vCell('Gross Profit', { fill: 'EAF2F8', font: { bold: true } })];
  for (let m = 0; m < 12; m++) {
    const c = colLetter(1 + m);
    r19.push(fCell(`IF(${c}17="","",(${c}7+${c}17)-(${c}3+${c}10+${c}15))`, 0, { fill: 'EAF2F8', font: { bold: true }, numFmt: FMT_INR }));
  }
  r19.push(fCell('IF(N17="","",(N7+N17)-(N3+N10+N15))', 0, { fill: 'EAF2F8', font: { bold: true }, numFmt: FMT_INR }));
  r19.push(fCell('IFERROR(N19/N7,0)', 0, { fill: 'EAF2F8', font: { bold: true }, numFmt: FMT_PCT }));
  aoa.push(r19);

  aoa.push([vCell('Indirect Expenses', { font: { bold: true } })]);
  aoa.push(linkRow('Carriage Outward', (mc) => `'Admin & Finance Cost'!${mc}26`));
  aoa.push(linkRow('Communication Expenses', (mc) => `'Admin & Finance Cost'!${mc}4`));
  aoa.push(linkRow('Repairs & Maintenance (computer)', (mc) => `'Admin & Finance Cost'!${mc}8`));
  aoa.push(linkRow('Printing, Stationery & Sanitary', (mc) => `'Admin & Finance Cost'!${mc}13`));
  aoa.push(linkRow('Audit, Legal & Professional Charges', (mc) => `'Admin & Finance Cost'!${mc}18`));
  aoa.push(linkRow('Finance Cost', (mc) => `'Admin & Finance Cost'!${mc}22`));
  aoa.push(linkRow('Other Expenses', (mc) => `'Admin & Finance Cost'!${mc}25`));
  aoa.push([]);

  // Row 29: Sub Total Indirect
  const r29 = [vCell('Sub Total', { fill: 'EAF2F8', font: { bold: true } })];
  for (let m = 0; m < 12; m++) {
    const c = colLetter(1 + m);
    r29.push(fCell(`SUM(${c}21:${c}28)`, 0, { fill: 'EAF2F8', font: { bold: true }, numFmt: FMT_INR }));
  }
  r29.push(fCell('SUM(B29:M29)', 0, { fill: 'EAF2F8', font: { bold: true }, numFmt: FMT_INR }));
  aoa.push(r29);

  aoa.push([vCell('Provision', { font: { bold: true } })]);
  [
    { lbl: 'Audit Fees', key: 'auditFees' },
    { lbl: 'Depreciation', key: 'depreciation' },
    { lbl: 'Gratuity', key: 'gratuity' },
    { lbl: 'Property Tax', key: 'propertyTax' },
  ].forEach(({ lbl, key }, idx) => {
    const rowNum = 31 + idx;
    const r = [vCell(lbl), ...FY_MONTHS.map(fm => vCell(Number((manualProv[fm.full] || {})[key] || 0), { numFmt: FMT_INR }))];
    r.push(fCell(`SUM(B${rowNum}:M${rowNum})`, 0, { fill: 'FFF2CC', numFmt: FMT_INR }));
    aoa.push(r);
  });

  // Row 35: Sub Total Provisions
  const r35 = [vCell('Sub Total', { fill: 'EAF2F8', font: { bold: true } })];
  for (let m = 0; m < 12; m++) {
    const c = colLetter(1 + m);
    r35.push(fCell(`SUM(${c}31:${c}34)`, 0, { fill: 'EAF2F8', font: { bold: true }, numFmt: FMT_INR }));
  }
  r35.push(fCell('SUM(B35:M35)', 0, { fill: 'EAF2F8', font: { bold: true }, numFmt: FMT_INR }));
  aoa.push(r35);
  aoa.push([]);

  // Row 37: Capital purchase
  aoa.push(linkRow('Capital purchase (CapEx; excluded from P&L)', (mc) => `'Capital Expenditure'!${mc}10`));
  aoa.push([]);

  // Row 39: Net Profit
  const r39 = [vCell('Net Profit', { font: { bold: true } })];
  for (let m = 0; m < 12; m++) {
    const c = colLetter(1 + m);
    r39.push(fCell(`IF(${c}19="","",${c}19-${c}29-${c}35)`, 0, { fill: 'FFFF00', font: { bold: true }, numFmt: FMT_INR, border: MED_BORDER }));
  }
  r39.push(fCell('IF(N19="","",N19-N29-N35)', 0, { fill: 'FFFF00', font: { bold: true }, numFmt: FMT_INR, border: MED_BORDER }));
  r39.push(fCell('IFERROR(N39/N7,0)', 0, { fill: 'EAF2F8', font: { bold: true }, numFmt: FMT_PCT, border: MED_BORDER }));
  aoa.push(r39);

  const ws = XLSXStyle.utils.aoa_to_sheet(aoa);
  ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 13 } }];
  ws['!cols'] = [{ wch: 36 }, ...Array(13).fill({ wch: 15 }), { wch: 9 }];
  return ws;
}

/**
 * Build the `MIS Dashboard` executive sheet referencing `MIS Monthly Summary`.
 */
function buildMisDashboardSheet(fyStartYear) {
  const fyLabel = `${fyStartYear}–${String(fyStartYear + 1).slice(-2)}`;
  const hdrStyle = { fill: '1F4E78', font: { bold: true, color: { rgb: 'FFFFFF' }, sz: 10 }, align: { horizontal: 'center', vertical: 'center' } };
  const valStyle = { fill: 'EAF2F8', font: { bold: true, sz: 13, color: { rgb: '17365D' } }, align: { horizontal: 'center', vertical: 'center' } };

  const aoa = [
    [vCell('CAMDUCT INDIA PRIVATE LIMITED | MANAGEMENT MIS DASHBOARD', { fill: '17365D', font: { bold: true, color: { rgb: 'FFFFFF' }, sz: 13 }, align: { horizontal: 'center' } })],
    [vCell(`FY ${fyLabel} | April ${fyStartYear} to March ${fyStartYear + 1} | Values in INR (₹)`, { font: { bold: true, sz: 10 }, align: { horizontal: 'center' } })],
    [fCell(`'MIS Monthly Summary'!A1&" | Latest activity month: "&IFERROR(LOOKUP(2,1/('MIS Monthly Summary'!B7:M7<>0),'MIS Monthly Summary'!B2:M2),"No data")`, 'CAMDUCT INDIA PVT LTD', { font: { bold: true, sz: 10 } })],
    [],
    [
      vCell('Sales incl. stock transfer', hdrStyle), vCell('', hdrStyle), vCell('', hdrStyle),
      vCell('Gross Profit', hdrStyle), vCell('', hdrStyle), vCell('', hdrStyle),
      vCell('Gross Profit Margin', hdrStyle), vCell('', hdrStyle), vCell('', hdrStyle),
      vCell('Net Profit (MIS)', hdrStyle), vCell('', hdrStyle), vCell('', hdrStyle),
    ],
    [
      fCell("='MIS Monthly Summary'!N7", 0, { ...valStyle, numFmt: FMT_INR }), vCell('', valStyle), vCell('', valStyle),
      fCell("='MIS Monthly Summary'!N19", 0, { ...valStyle, numFmt: FMT_INR }), vCell('', valStyle), vCell('', valStyle),
      fCell("='MIS Monthly Summary'!O19", 0, { ...valStyle, numFmt: FMT_PCT }), vCell('', valStyle), vCell('', valStyle),
      fCell("='MIS Monthly Summary'!N39", 0, { ...valStyle, numFmt: FMT_INR }), vCell('', valStyle), vCell('', valStyle),
    ],
    Array(12).fill(vCell('', valStyle)),
    [],
    [
      vCell('Closing Stock – latest recorded', hdrStyle), vCell('', hdrStyle), vCell('', hdrStyle),
      vCell('Purchase & Other Purchase Cost', hdrStyle), vCell('', hdrStyle), vCell('', hdrStyle),
      vCell('Indirect Expenses', hdrStyle), vCell('', hdrStyle), vCell('', hdrStyle),
      vCell('Capital Expenditure', hdrStyle), vCell('', hdrStyle), vCell('', hdrStyle),
    ],
    [
      fCell("='MIS Monthly Summary'!N17", 0, { ...valStyle, numFmt: FMT_INR }), vCell('', valStyle), vCell('', valStyle),
      fCell("='MIS Monthly Summary'!N10", 0, { ...valStyle, numFmt: FMT_INR }), vCell('', valStyle), vCell('', valStyle),
      fCell("='MIS Monthly Summary'!N29", 0, { ...valStyle, numFmt: FMT_INR }), vCell('', valStyle), vCell('', valStyle),
      fCell("='MIS Monthly Summary'!N37", 0, { ...valStyle, numFmt: FMT_INR }), vCell('', valStyle), vCell('', valStyle),
    ],
    Array(12).fill(vCell('', valStyle)),
    [],
    [vCell('MONTH-WISE PERFORMANCE', { fill: '17365D', font: { bold: true, color: { rgb: 'FFFFFF' }, sz: 11 } })],
    [
      vCell('Month', hdrStyle),
      vCell('Sales', hdrStyle),
      vCell('Purchase', hdrStyle),
      vCell('Gross Profit', hdrStyle),
      vCell('Net Profit', hdrStyle),
      vCell('Closing Stock', hdrStyle),
    ],
  ];

  FY_MONTHS.forEach((fm, idx) => {
    const col = colLetter(1 + idx);
    aoa.push([
      vCell(fm.abbr, { font: { bold: true }, align: { horizontal: 'center' } }),
      fCell(`'MIS Monthly Summary'!${col}7`, 0, { numFmt: FMT_INR }),
      fCell(`'MIS Monthly Summary'!${col}10`, 0, { numFmt: FMT_INR }),
      fCell(`'MIS Monthly Summary'!${col}19`, 0, { numFmt: FMT_INR }),
      fCell(`'MIS Monthly Summary'!${col}39`, 0, { numFmt: FMT_INR }),
      fCell(`'MIS Monthly Summary'!${col}17`, 0, { numFmt: FMT_INR }),
    ]);
  });

  aoa.push([], []);
  aoa.push([vCell('MANAGEMENT CHECKS', { fill: '17365D', font: { bold: true, color: { rgb: 'FFFFFF' }, sz: 11 } })]);
  aoa.push([vCell('Stock data status', { font: { bold: true } }), fCell(`=IF('MIS Monthly Summary'!N17="","Closing stock not entered","Latest stock value linked")`, 'Latest stock value linked')]);
  aoa.push([vCell('Profit status', { font: { bold: true } }), fCell(`=IF('MIS Monthly Summary'!N19="","Gross profit pending stock update","Gross profit calculated using latest recorded closing stock")`, 'Gross profit calculated')]);
  aoa.push([vCell('Capital expenditure', { font: { bold: true } }), vCell('Capital purchases are shown separately and excluded from MIS net profit.')]);

  const ws = XLSXStyle.utils.aoa_to_sheet(aoa);
  ws['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 11 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 11 } },
    { s: { r: 2, c: 0 }, e: { r: 2, c: 11 } },
    { s: { r: 4, c: 0 }, e: { r: 4, c: 2 } }, { s: { r: 4, c: 3 }, e: { r: 4, c: 5 } },
    { s: { r: 4, c: 6 }, e: { r: 4, c: 8 } }, { s: { r: 4, c: 9 }, e: { r: 4, c: 11 } },
    { s: { r: 5, c: 0 }, e: { r: 6, c: 2 } }, { s: { r: 5, c: 3 }, e: { r: 6, c: 5 } },
    { s: { r: 5, c: 6 }, e: { r: 6, c: 8 } }, { s: { r: 5, c: 9 }, e: { r: 6, c: 11 } },
    { s: { r: 8, c: 0 }, e: { r: 8, c: 2 } }, { s: { r: 8, c: 3 }, e: { r: 8, c: 5 } },
    { s: { r: 8, c: 6 }, e: { r: 8, c: 8 } }, { s: { r: 8, c: 9 }, e: { r: 8, c: 11 } },
    { s: { r: 9, c: 0 }, e: { r: 10, c: 2 } }, { s: { r: 9, c: 3 }, e: { r: 10, c: 5 } },
    { s: { r: 9, c: 6 }, e: { r: 10, c: 8 } }, { s: { r: 9, c: 9 }, e: { r: 10, c: 11 } },
    { s: { r: 12, c: 0 }, e: { r: 12, c: 5 } },
    { s: { r: 28, c: 0 }, e: { r: 28, c: 5 } },
    { s: { r: 29, c: 1 }, e: { r: 29, c: 5 } },
    { s: { r: 30, c: 1 }, e: { r: 30, c: 5 } },
    { s: { r: 31, c: 1 }, e: { r: 31, c: 5 } },
  ];
  ws['!cols'] = Array(12).fill({ wch: 15 });
  ws['!cols'][0] = { wch: 22 };
  return ws;
}

/**
 * Build the complete 15-sheet MIS Data workbook matching the sample template.
 */
function generateMisWorkbook({
  billingList = [],
  commercialList = [],
  poList = [],
  woList = [],
  maintenanceList = [],
  materialsByBranch = {},
  manualInputs = {},
  branch = 'maalur',
  year = 'all',
} = {}) {
  const fyStartYear = resolveFyStartYear(year, [...billingList, ...commercialList, ...poList, ...maintenanceList]);

  // Assemble Detailed rows from live ERP data
  const detailedRows = [];
  commercialList.forEach(c => {
    const { monthNum } = parseDateParts(c.entry_date, c.month, c.year);
    const fm = FY_MONTHS.find(x => x.num === monthNum);
    const basic = Number(c.basic_amount || 0);
    const freight = Number(c.transport_bill || 0);
    if (basic > 0) {
      detailedRows.push({
        tally: 'Sales Account', misSheet: 'Sales', date: c.entry_date || '',
        particulars: c.customer_name || c.project_name || 'Customer',
        voucherType: mapSalesVoucher(c), basicValue: basic,
        narration: `Inv ${c.invoice_no || ''} | ${c.project_name || c.site || ''}`,
        monthFull: fm ? fm.full : (c.month || ''),
      });
    }
    if (freight > 0) {
      detailedRows.push({
        tally: 'Sales Account', misSheet: 'Sales', date: c.entry_date || '',
        particulars: c.customer_name || c.project_name || 'Customer',
        voucherType: 'Freight Outward', basicValue: freight,
        narration: `Freight Inv ${c.invoice_no || ''}`,
        monthFull: fm ? fm.full : (c.month || ''),
      });
    }
  });

  billingList.forEach(b => {
    const { monthNum } = parseDateParts(b.date, b.month, b.year);
    const fm = FY_MONTHS.find(x => x.num === monthNum);
    const amt = Number(b.total || 0);
    if (amt <= 0) return;
    detailedRows.push({
      tally: 'Sales Account', misSheet: 'Sales', date: b.date || '',
      particulars: b.party_name || 'Customer',
      voucherType: mapSalesVoucher(b), basicValue: amt,
      narration: `${b.product || ''} | ${b.site || ''} | Inv ${b.invoice_no || ''}`,
      monthFull: fm ? fm.full : (b.month || ''),
    });
  });

  [...poList, ...woList].filter(r => String(r.moderation_status || '').toLowerCase() !== 'rejected').forEach(p => {
    const { monthNum } = parseDateParts(p.po_date || p.wo_date || p.date, p.month, p.year);
    const fm = FY_MONTHS.find(x => x.num === monthNum);
    const basic = Number(p.basic || p.total || 0);
    const trans = Number(p.trans_as_invoice || 0);
    if (basic > 0) {
      detailedRows.push({
        tally: 'Purchase Account', misSheet: 'Purchase', date: p.po_date || p.wo_date || p.date || '',
        particulars: p.supplier || p.vendor_name || 'Supplier',
        voucherType: mapPurchaseVoucher(p), basicValue: basic,
        narration: `${p.po_no || p.wo_no || ''} | ${p.raw_material || p.description || ''}`,
        monthFull: fm ? fm.full : (p.month || ''),
      });
    }
    if (trans > 0) {
      detailedRows.push({
        tally: 'Direct Expenses', misSheet: 'Purchase', date: p.po_date || p.date || '',
        particulars: p.supplier || 'Supplier',
        voucherType: 'Carriage Inward', basicValue: trans,
        narration: `Transport for ${p.po_no || ''}`,
        monthFull: fm ? fm.full : (p.month || ''),
      });
    }
  });

  maintenanceList.forEach(m => {
    const { monthNum } = parseDateParts(m.date, m.month, m.year);
    const fm = FY_MONTHS.find(x => x.num === monthNum);
    const mapped = mapMaintToMisSheet(m);
    detailedRows.push({
      tally: mapped.sheet === 'Staff Cost' ? 'Staff Cost' : (mapped.sheet === 'Factory Overhead' ? 'Factory Overhead' : 'Indirect Expenses'),
      misSheet: mapped.sheet, date: m.date || '',
      particulars: m.payee || 'Cash / Bank',
      voucherType: mapped.voucher, basicValue: Number(m.amount || 0),
      narration: `${m.category || ''} - ${m.title || ''}`,
      monthFull: fm ? fm.full : (m.month || ''),
    });
  });

  // Manual Staff Cost & Factory Fixed Bills -> Detailed (rolls up into Staff Cost & Factory Overhead via SUMIFS)
  const manualStaff = manualInputs.staffCost || {};
  const STAFF_MAP = [
    ['salariesWages', 'Salaries & Wages'],
    ['directorsRemuneration', 'Directors Remuneration'],
    ['directorsConveyance', 'Directors Conveyance'],
    ['pfEsi', "PF Payable-Employer's Contribution"],
    ['rentStaff', 'Rent (Anish)'],
    ['otherStaffCost', 'Staff Welfare Expenses'],
  ];
  FY_MONTHS.forEach(fm => {
    const sc = manualStaff[fm.full] || {};
    STAFF_MAP.forEach(([k, vType]) => {
      const amt = Number(sc[k] || 0);
      if (amt > 0) {
        detailedRows.push({
          tally: 'Staff Cost', misSheet: 'Staff Cost', date: '',
          particulars: 'MIS Manual Entry', voucherType: vType, basicValue: amt,
          narration: `Manual Staff Cost (${fm.full})`, monthFull: fm.full,
        });
      }
    });
    const ff = (manualInputs.factoryFixed || {})[fm.full] || {};
    [
      ['outsourceManpower', 'Outsource Manpower Charges'],
      ['outsourceOt', 'Outsource Manpower OT Charges'],
      ['securityCharges', 'Security Charges'],
      ['electricityCharges', 'Electricity Charges'],
    ].forEach(([k, vType]) => {
      const amt = Number(ff[k] || 0);
      if (amt > 0) {
        detailedRows.push({
          tally: 'Factory Overhead', misSheet: 'Factory Overhead', date: '',
          particulars: 'MIS Manual Entry', voucherType: vType, basicValue: amt,
          narration: `Manual Factory Fixed Bill (${fm.full})`, monthFull: fm.full,
        });
      }
    });
  });

  // Stock valuation by category from purchase_materials
  const brKey = branch === 'all' ? ['maalur', 'haryana'] : [branch.toLowerCase()];
  const stockTotals = { gi120: 0, slit: 0, alu: 0, gi275: 0, sheets: 0, spares: 0, angles: 0, scrap: 0, insulation: 0 };
  brKey.forEach(bk => {
    const mats = materialsByBranch[bk] || {};
    (mats.raw_materials || []).forEach(mat => {
      const val = (Number(mat.qty) || 0) * (Number(mat.rate) || 0);
      const n = String(mat.name || mat.item_name || '').toLowerCase();
      if (n.includes('275')) stockTotals.gi275 += val;
      else if (n.includes('slit')) stockTotals.slit += val;
      else if (n.includes('alu')) stockTotals.alu += val;
      else if (n.includes('sheet')) stockTotals.sheets += val;
      else if (n.includes('angle') || n.includes('rod')) stockTotals.angles += val;
      else if (n.includes('insul') || n.includes('kflex') || n.includes('arma')) stockTotals.insulation += val;
      else stockTotals.gi120 += val;
    });
    [...(mats.consumable_items || []), ...(mats.electric_materials || []), ...(mats.tools || [])].forEach(mat => {
      stockTotals.spares += (Number(mat.qty) || 0) * (Number(mat.rate) || 0);
    });
  });

  // Schedule sheets
  const salesWs = buildScheduleSheet('Sales', 3, [
    { kind: 'blank' },
    { kind: 'header', label: 'Sales Accounts' },
    ...SALES_VOUCHERS.map(v => ({ kind: 'item', label: v })),
    { kind: 'total', label: 'Total', formulaCols: (c) => `SUM(${c}6:${c}16)-${c}18` },
  ]);

  const purchaseWs = buildScheduleSheet('Purchase', 3, [
    { kind: 'blank' },
    { kind: 'subtotal', label: 'Purchase Accounts', from: 6, to: 19 },
    ...PURCHASE_PRIMARY_VOUCHERS.map(v => ({ kind: 'item', label: v })),
    { kind: 'blank' },
    { kind: 'subtotal', label: 'Other Purchase Cost', from: 22, to: 30 },
    ...PURCHASE_OTHER_VOUCHERS.map(v => ({ kind: 'item', label: v })),
    { kind: 'blank' },
    { kind: 'total', label: 'Total', formulaCols: (c) => `${c}5+${c}21` },
  ]);

  const staffWs = buildScheduleSheet('Staff Cost', 3, [
    { kind: 'header', label: 'STAFF COST' },
    { kind: 'blank' },
    ...STAFF_SALARY_VOUCHERS.map(v => ({ kind: 'item', label: v })),
    { kind: 'blank' },
    { kind: 'subtotal', label: 'Total Salary   A', from: 6, to: 15 },
    { kind: 'blank' },
    ...STAFF_DIRECTOR_VOUCHERS.map(v => ({ kind: 'item', label: v })),
    { kind: 'blank' },
    { kind: 'subtotal', label: 'Total Directors Remuneration  B', from: 18, to: 26 },
    { kind: 'blank' },
    ...STAFF_OTHER_VOUCHERS.map(v => ({ kind: 'item', label: v })),
    { kind: 'subtotal', label: 'Total C', from: 30, to: 40 },
    { kind: 'blank' },
    { kind: 'total', label: 'Total', formulaCols: (c) => `${c}16+${c}28+${c}41` },
  ]);

  const factorySpecs = [{ kind: 'blank' }, { kind: 'header', label: 'Factory Maintenance' }];
  FACTORY_OH_VOUCHERS.forEach(v => {
    if (v === '__BLANK__') factorySpecs.push({ kind: 'blank' });
    else if (v === '__HDR_RENT__') factorySpecs.push({ kind: 'header', label: 'Rent, Rate & Taxes and Insurance' });
    else if (v === '__HDR_POWER__') factorySpecs.push({ kind: 'header', label: 'Power & DG set Charges' });
    else factorySpecs.push({ kind: 'item', label: v });
  });
  factorySpecs.push({ kind: 'blank' }, { kind: 'total', label: 'Total', from: 5, to: 30 });
  const factoryWs = buildScheduleSheet('Factory Overhead', 2, factorySpecs);

  const adminWs = buildScheduleSheet('Admin & Finance Cost', 2, [
    { kind: 'blank' },
    { kind: 'subtotal', label: 'Communication Expenses', from: 5, to: 6 },
    ...ADMIN_COMM_VOUCHERS.map(v => ({ kind: 'item', label: v })),
    { kind: 'blank' },
    { kind: 'subtotal', label: 'Repairs & Maintenance (computer)', from: 9, to: 11 },
    ...ADMIN_COMP_VOUCHERS.map(v => ({ kind: 'item', label: v })),
    { kind: 'blank' },
    { kind: 'subtotal', label: 'Printing, Stationery & Sanitary', from: 14, to: 16 },
    ...ADMIN_PRINT_VOUCHERS.map(v => ({ kind: 'item', label: v })),
    { kind: 'blank' },
    { kind: 'subtotal', label: 'Audit, Legal & Professional Charges', from: 19, to: 20 },
    ...ADMIN_AUDIT_VOUCHERS.map(v => ({ kind: 'item', label: v })),
    { kind: 'blank' },
    { kind: 'subtotal', label: 'Finance Cost', from: 23, to: 23 },
    ...ADMIN_FIN_VOUCHERS.map(v => ({ kind: 'item', label: v })),
    { kind: 'blank' },
    { kind: 'subtotal', label: 'Other Expenses', from: 27, to: 40 },
    ...ADMIN_OTHER_VOUCHERS.map(v => ({ kind: 'item', label: v })),
    { kind: 'total', label: 'Total', formulaCols: (c) => `${c}4+${c}8+${c}13+${c}18+${c}22+${c}25+${c}26` },
  ]);

  const stockWs = buildStockSheet(fyStartYear, stockTotals, manualInputs);

  const capExItems = Array.isArray(manualInputs.capitalExpenditure) ? manualInputs.capitalExpenditure : [];
  const capExByMonth = Object.fromEntries(FY_MONTHS.map(fm => [fm.full, 0]));
  capExItems.forEach(item => {
    const { monthNum } = parseDateParts(item.date, item.month, item.year);
    const fm = FY_MONTHS.find(x => x.num === monthNum);
    if (fm) capExByMonth[fm.full] += Number(item.amount || 0);
  });

  const capExWs = XLSXStyle.utils.aoa_to_sheet([
    ['', 'Capital Expenditure'],
    ['', 'Camduct India Pvt Ltd, Malur'],
    ['', 'Cost Sheet for the period', ...FY_MONTHS.map(fm => fm.short)],
    [],
    ['', 'Capital expenditure', ...FY_MONTHS.map(fm => capExByMonth[fm.full] || 0)],
    ['', 'New Machine (reclassified from MIS provision)', ...Array(12).fill(0)],
    [], [], [],
    ['', 'Total', ...FY_MONTHS.map((_, i) => fCell(`SUM(${colLetter(2 + i)}5:${colLetter(2 + i)}9)`, 0, { fill: 'EAF2F8', font: { bold: true }, numFmt: FMT_NUM }))],
  ]);

  const reviewWs = XLSXStyle.utils.aoa_to_sheet([
    ['MIS REVIEW – CORRECTIONS & USER GUIDANCE'],
    [],
    ['Area', 'Review finding / correction', 'Action / treatment', 'Status'],
    ['Dynamic Detailed Links', 'Sample workbook used hardcoded row ranges in SUMIF.', 'Added Month column on Detailed and switched all schedules to SUMIFS.', 'Fixed'],
    ['Gross Profit Margin', 'Margin denominator should use Sales Total.', 'Formula calculates Gross Profit / Sales Total via IFERROR.', 'Fixed'],
    ['Capital Expenditure', 'CapEx excluded from P&L Net Profit.', 'Capital purchases tracked separately on Capital Expenditure sheet.', 'Fixed'],
  ]);

  const boardWs = XLSXStyle.utils.aoa_to_sheet([
    ['CAM DUCT INDIA PRIVATE LIMITED'],
    ['MIS Statement (Board Summary)'],
    [],
    ['Particulars', `FY ${fyStartYear - 1}-${String(fyStartYear).slice(-2)}`, `FY ${fyStartYear}-${String(fyStartYear + 1).slice(-2)}`],
    ['Sales Total', 0, fCell("='MIS Monthly Summary'!N7", 0, { numFmt: FMT_INR })],
    ['Purchase Total', 0, fCell("='MIS Monthly Summary'!N10", 0, { numFmt: FMT_INR })],
    ['Direct Expenses', 0, fCell("='MIS Monthly Summary'!N15", 0, { numFmt: FMT_INR })],
    ['Closing Stock', 0, fCell("='MIS Monthly Summary'!N17", 0, { numFmt: FMT_INR })],
    ['Gross Profit', 0, fCell("='MIS Monthly Summary'!N19", 0, { fill: 'FFFF00', font: { bold: true }, numFmt: FMT_INR })],
    ['Indirect Expenses', 0, fCell("='MIS Monthly Summary'!N29", 0, { numFmt: FMT_INR })],
    ['Net Profit', 0, fCell("='MIS Monthly Summary'!N39", 0, { fill: 'FFFF00', font: { bold: true }, numFmt: FMT_INR })],
  ]);

  const capDetailedWs = XLSXStyle.utils.aoa_to_sheet([
    ['Tally', 'MIS Sheet', 'Date', 'Particulars', 'Voucher Type', 'Basic value', 'Narration'],
    ...capExItems.map(item => [
      'Capital Expenditure',
      'Capital Expenditure',
      item.date || '',
      item.particulars || '',
      item.voucherType || 'Plant & Machinery',
      Number(item.amount || 0),
      item.narration || '',
    ]),
  ]);

  // Coil and Insulation sheet
  const coilGauges = ['120gsm 18G', '120gsm 20G', '120gsm 22G', '120gsm 24G', '120gsm Slit 20G', '120gsm Slit 22G', '120gsm Slit 24G', '120gsm Slit 26G'];
  const coilAoa = [
    [vCell('GST PURCHASE @ 18 % (Coil)', { fill: '17365D', font: { bold: true, color: { rgb: 'FFFFFF' } } })],
    ['Month', ...coilGauges, 'Grand Total'].map(h => vCell(h, { fill: '1F4E78', font: { bold: true, color: { rgb: 'FFFFFF' } } })),
  ];
  FY_MONTHS.forEach((fm, idx) => {
    const r = idx + 3;
    const row = [vCell(fm.full)];
    coilGauges.forEach(g => {
      const amt = [...poList].filter(p => {
        const { monthNum } = parseDateParts(p.po_date || p.date, p.month, p.year);
        return monthNum === fm.num && String(p.raw_material || '').toLowerCase().includes(g.toLowerCase());
      }).reduce((s, p) => s + Number(p.basic || p.total || 0), 0);
      row.push(vCell(amt, { numFmt: FMT_INR }));
    });
    row.push(fCell(`SUM(B${r}:I${r})`, 0, { fill: 'E2F0D9', font: { bold: true }, numFmt: FMT_INR }));
    coilAoa.push(row);
  });
  const coilGt = [vCell('Grand Total', { fill: '1F4E78', font: { bold: true, color: { rgb: 'FFFFFF' } } })];
  for (let c = 1; c <= 9; c++) {
    coilGt.push(fCell(`SUM(${colLetter(c)}3:${colLetter(c)}14)`, 0, { fill: '1F4E78', font: { bold: true, color: { rgb: 'FFFFFF' } }, numFmt: FMT_INR }));
  }
  coilAoa.push(coilGt);
  const coilWs = XLSXStyle.utils.aoa_to_sheet(coilAoa);
  coilWs['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 9 } }];
  coilWs['!cols'] = [{ wch: 16 }, ...Array(9).fill({ wch: 16 })];

  const wb = XLSXStyle.utils.book_new();
  XLSXStyle.utils.book_append_sheet(wb, buildMisDashboardSheet(fyStartYear), 'MIS Dashboard');
  XLSXStyle.utils.book_append_sheet(wb, reviewWs, 'Review Notes');
  XLSXStyle.utils.book_append_sheet(wb, boardWs, 'MIS Board Summary');
  XLSXStyle.utils.book_append_sheet(wb, buildMisMonthlySummarySheet(manualInputs), 'MIS Monthly Summary');
  XLSXStyle.utils.book_append_sheet(wb, salesWs, 'Sales');
  XLSXStyle.utils.book_append_sheet(wb, purchaseWs, 'Purchase');
  XLSXStyle.utils.book_append_sheet(wb, staffWs, 'Staff Cost');
  XLSXStyle.utils.book_append_sheet(wb, factoryWs, 'Factory Overhead');
  XLSXStyle.utils.book_append_sheet(wb, adminWs, 'Admin & Finance Cost');
  XLSXStyle.utils.book_append_sheet(wb, stockWs, 'Stock');
  XLSXStyle.utils.book_append_sheet(wb, capExWs, 'Capital Expenditure');
  XLSXStyle.utils.book_append_sheet(wb, buildDetailedSheet(detailedRows), 'Detailed');
  XLSXStyle.utils.book_append_sheet(wb, XLSXStyle.utils.aoa_to_sheet([['Draft / Pending Month Notes']]), 'Sheet1');
  XLSXStyle.utils.book_append_sheet(wb, capDetailedWs, 'Capital detailed');
  XLSXStyle.utils.book_append_sheet(wb, coilWs, 'Coil and Insulation');
  return wb;
}

function writeMisWorkbookBuffer(wb) {
  return XLSXStyle.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

module.exports = {
  generateMisWorkbook,
  writeMisWorkbookBuffer,
};
