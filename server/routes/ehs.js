const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');
const { execFileSync } = require('child_process');
const multer = require('multer');
const XLSX = require('xlsx');
const auth = require('../middleware/auth');
const db = require('../db');

// Ensure upload directory exists
const uploadsEhsDir = path.join(__dirname, '..', 'uploads', 'ehs');
if (!fs.existsSync(uploadsEhsDir)) fs.mkdirSync(uploadsEhsDir, { recursive: true });

// Configure Multer storage for uploaded forms
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadsEhsDir),
  filename: (req, file, cb) => {
    const ts = Date.now();
    const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    cb(null, `${ts}_${safeName}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 25 * 1024 * 1024 } // 25 MB max
});

// Middleware: Only EH&S department user can add, upload, or delete entries
function requireEhsDept(req, res, next) {
  const role = (req.user && req.user.role ? req.user.role : '').toLowerCase();
  if (role !== 'ehs') {
    return res.status(403).json({
      error: 'Access denied. Only EH&S Department can add, upload, or delete records.'
    });
  }
  next();
}

// Middleware: Only Admin (or delegated Admin) can authorize corrective actions
function requireAdminUser(req, res, next) {
  const role = (req.user && req.user.role ? req.user.role : '').toLowerCase();
  if (role !== 'admin' && !(req.user && req.user.hasAdminPower)) {
    return res.status(403).json({
      error: 'Access denied. Only Admin can authorize HSE corrective actions.'
    });
  }
  next();
}

// Ensure database collections exist
function ensureEhsCollections() {
  if (!db.data.ehs_compliance_records) db.data.ehs_compliance_records = [];
  if (!db.data.ehs_hse_checklists) db.data.ehs_hse_checklists = [];
  if (!db.data.autoInc) db.data.autoInc = {};
  if (!db.data.autoInc.ehs_records) db.data.autoInc.ehs_records = 1;
  if (!db.data.autoInc.ehs_checklists) db.data.autoInc.ehs_checklists = 1;
}

// Map template filenames on disk
const TEMPLATES_MAP = {
  // Safety & Compliance Records (6 Subtabs)
  'induction': {
    filename: '1-Induct Training Attendance Format.docx',
    downloadName: '1-Induct Training Attendance Format.docx',
    dir: path.join(__dirname, '..', '..', 'Documents', 'EH&S')
  },
  'screening': {
    filename: '2-Screening of Worker Format.docx',
    downloadName: '2-Screening of Worker Format.docx',
    dir: path.join(__dirname, '..', '..', 'Documents', 'EH&S')
  },
  'near_miss': {
    filename: '3-F11 - Near Miss Reporting Form_V0.docx',
    downloadName: '3-F11 - Near Miss Reporting Form_V0.docx',
    dir: path.join(__dirname, '..', '..', 'Documents', 'EH&S')
  },
  'incident': {
    filename: '4-Occupational Incident reporting Form.docx',
    downloadName: '4-Occupational Incident reporting Form.docx',
    dir: path.join(__dirname, '..', '..', 'Documents', 'EH&S')
  },
  'ppe': {
    filename: '5-F03 - PPE Request & Issue Form_V0.docx',
    downloadName: '5-F03 - PPE Request & Issue Form_V0.docx',
    dir: path.join(__dirname, '..', '..', 'Documents', 'EH&S')
  },
  'first_aid': {
    filename: '6-First-Aid-Kit-Checklist.png',
    downloadName: '6-First-Aid-Kit-Checklist.png',
    dir: path.join(__dirname, '..', '..', 'Documents', 'EH&S')
  },

  // HSE Compliance (11 Checklists)
  'hse_grinding': {
    filename: '7-F06 - Inspection Checklist for Grinding Machine.docx',
    downloadName: '7-F06 - Inspection Checklist for Grinding Machine.docx',
    dir: path.join(__dirname, '..', '..', 'Documents', 'EH&S', 'HSE Compliance')
  },
  'hse_drilling': {
    filename: '8-F07 - Inspection Chicklist for Drilling Machine_V0.docx',
    downloadName: '8-F07 - Inspection Checklist for Drilling Machine_V0.docx',
    dir: path.join(__dirname, '..', '..', 'Documents', 'EH&S', 'HSE Compliance')
  },
  'hse_cutting': {
    filename: '9-F08 - Inspection Checklist for Cutting Machine_V0.docx',
    downloadName: '9-F08 - Inspection Checklist for Cutting Machine_V0.docx',
    dir: path.join(__dirname, '..', '..', 'Documents', 'EH&S', 'HSE Compliance')
  },
  'hse_gss': {
    filename: '10-F13 - Pre-start Inspection Checklist for GSS_V0.docx',
    downloadName: '10-F13 - Pre-start Inspection Checklist for GSS_V0.docx',
    dir: path.join(__dirname, '..', '..', 'Documents', 'EH&S', 'HSE Compliance')
  },
  'hse_toolbox': {
    filename: '11-F27 - Toolbox Talk Form_V0.docx',
    downloadName: '11-F27 - Toolbox Talk Form_V0.docx',
    dir: path.join(__dirname, '..', '..', 'Documents', 'EH&S', 'HSE Compliance')
  },
  'hse_fire_extinguisher': {
    filename: '12-Fire Extinguisher Inspection chekclist',
    downloadName: '12-Fire Extinguisher Inspection Checklist.xlsx',
    dir: path.join(__dirname, '..', '..', 'Documents', 'EH&S', 'HSE Compliance')
  },
  'hse_harness': {
    filename: '12-Inspection Checklist for Full Body Harness.docx',
    downloadName: '12-Inspection Checklist for Full Body Harness.docx',
    dir: path.join(__dirname, '..', '..', 'Documents', 'EH&S', 'HSE Compliance')
  },
  'hse_gas_cutting': {
    filename: '13-Inspection Checklist for Gas Cutting Equipment Set.docx',
    downloadName: '13-Inspection Checklist for Gas Cutting Equipment Set.docx',
    dir: path.join(__dirname, '..', '..', 'Documents', 'EH&S', 'HSE Compliance')
  },
  'hse_ladder': {
    filename: '14-Inspection checklist for Ladder.docx',
    downloadName: '14-Inspection checklist for Ladder.docx',
    dir: path.join(__dirname, '..', '..', 'Documents', 'EH&S', 'HSE Compliance')
  },
  'hse_db': {
    filename: '15-DB Inspection Checklist.docx',
    downloadName: '15-DB Inspection Checklist.docx',
    dir: path.join(__dirname, '..', '..', 'Documents', 'EH&S', 'HSE Compliance')
  },
  'hse_chemical': {
    filename: '16-Chemical Storage Inspection Checklist',
    downloadName: '16-Chemical Storage Inspection Checklist.pdf',
    dir: path.join(__dirname, '..', '..', 'Documents', 'EH&S', 'HSE Compliance')
  }
};

// Safely parse record dates across YYYY-MM-DD, DD/MM/YYYY, DD-MM-YYYY, ISO
function parseRecordDate(dateStr, fallbackIso) {
  const s = (dateStr || '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    const d = new Date(s);
    if (!isNaN(d.getTime())) return d;
  }
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (dmy) {
    let yr = Number(dmy[3]);
    if (yr < 100) yr += 2000;
    const d = new Date(yr, Number(dmy[2]) - 1, Number(dmy[1]));
    if (!isNaN(d.getTime())) return d;
  }
  const d = new Date(s || fallbackIso);
  return isNaN(d.getTime()) ? new Date(fallbackIso || Date.now()) : d;
}

function decodeXmlEntities(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&apos;/g, "'");
}

// Parse DOCX XML into clean text paragraphs and structured tables
function parseDocxXmlStructure(buffer) {
  if (!buffer || buffer.length < 30 || buffer.readUInt32LE(0) !== 0x04034b50) {
    return null;
  }

  let docXml = '';
  let offset = 0;
  while (offset < buffer.length - 30) {
    if (buffer.readUInt32LE(offset) === 0x04034b50) {
      const compMethod = buffer.readUInt16LE(offset + 8);
      const compSize = buffer.readUInt32LE(offset + 18);
      const fnLen = buffer.readUInt16LE(offset + 26);
      const extraLen = buffer.readUInt16LE(offset + 28);
      const fn = buffer.toString('utf8', offset + 30, offset + 30 + fnLen);
      const dataOffset = offset + 30 + fnLen + extraLen;
      if (fn === 'word/document.xml') {
        const compData = buffer.slice(dataOffset, dataOffset + compSize);
        docXml = compMethod === 8 ? zlib.inflateRawSync(compData).toString('utf8') : compData.toString('utf8');
        break;
      }
      offset = dataOffset + (compSize > 0 ? compSize : 1);
    } else {
      offset++;
    }
  }
  if (!docXml) return null;

  // Replace Word SDT checkboxes <w:sdt> that are checked with a visible token [CHECKED]
  let normalizedXml = docXml.replace(/<w:sdt\b[\s\S]*?<\/w:sdt>/g, (sdt) => {
    if (/<w14:checked[^>]*w14:val="1"/i.test(sdt) || /<w:checked\b/i.test(sdt)) {
      return ' [CHECKED] ' + sdt;
    }
    return sdt;
  });

  const bodyMatch = normalizedXml.match(/<w:body>([\s\S]*)<\/w:body>/);
  const body = bodyMatch ? bodyMatch[1] : normalizedXml;

  const extractCellText = (xmlFrag) => {
    const ps = xmlFrag.match(/<w:p\b[\s\S]*?<\/w:p>/g) || [];
    const lines = ps.map(p => {
      const pWithBr = p.replace(/<w:br\b[^>]*\/>/g, '\n');
      const ts = pWithBr.match(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g) || [];
      return decodeXmlEntities(ts.map(t => t.replace(/<[^>]+>/g, '')).join('')).trim();
    }).filter(Boolean);
    return lines.join('\n').trim();
  };

  const tables = [];
  const paragraphs = [];
  let idx = 0;

  while (idx < body.length) {
    const nextTbl = body.indexOf('<w:tbl', idx);
    const nextP = body.indexOf('<w:p', idx);
    if (nextTbl === -1 && nextP === -1) break;

    if (nextTbl !== -1 && (nextP === -1 || nextTbl < nextP)) {
      const endTbl = body.indexOf('</w:tbl>', nextTbl);
      if (endTbl === -1) break;
      const tblXml = body.slice(nextTbl, endTbl + 8);
      const rows = (tblXml.match(/<w:tr\b[\s\S]*?<\/w:tr>/g) || []).map(tr => {
        const cells = tr.match(/<w:tc\b[\s\S]*?<\/w:tc>/g) || [];
        return cells.map(tc => extractCellText(tc));
      });
      tables.push(rows);
      rows.forEach(r => r.forEach(c => { if (c) paragraphs.push(c); }));
      idx = endTbl + 8;
    } else {
      const endP = body.indexOf('</w:p>', nextP);
      if (endP === -1) break;
      const pXml = body.slice(nextP, endP + 6);
      const ts = pXml.match(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g) || [];
      const txt = decodeXmlEntities(ts.map(t => t.replace(/<[^>]+>/g, '')).join('')).trim();
      if (txt) paragraphs.push(txt);
      idx = endP + 6;
    }
  }

  return {
    fullText: paragraphs.join('\n'),
    paragraphs,
    tables
  };
}

// Extract text from PDF (Node zlib fallback + Python pymupdf for selectable PDFs)
function extractPdfText(filePath, buffer) {
  let fullText = '';
  try {
    fullText = execFileSync('python', [
      '-c',
      'import sys, fitz; doc = fitz.open(sys.argv[1]); print("\\n".join(page.get_text("text") for page in doc))',
      filePath
    ], { encoding: 'utf8', timeout: 8000 }).trim();
  } catch (e) {
    // Fallback to raw FlateDecode scan in Node
    const str = buffer.toString('binary');
    const streamMatches = str.match(/\/Filter\s*\/FlateDecode[\s\S]*?stream[\r\n]+([\s\S]*?)endstream/g);
    if (streamMatches) {
      streamMatches.forEach(sm => {
        try {
          const start = sm.indexOf('stream\r\n') !== -1 ? sm.indexOf('stream\r\n') + 8 : sm.indexOf('stream\n') + 7;
          const end = sm.lastIndexOf('endstream');
          const raw = Buffer.from(sm.slice(start, end), 'binary');
          const decomp = zlib.inflateSync(raw).toString('utf8');
          const texts = decomp.match(/\((.*?)\)/g);
          if (texts) fullText += texts.map(t => t.replace(/[()]/g, '')).join(' ') + '\n';
        } catch (_) { }
      });
    }
  }
  return fullText.trim();
}

// Clean template underscore / blank lines and static boilerplate labels from extracted strings
const TEMPLATE_BOILERPLATE_RE = /^(?:Date\s*:?|Time\s*:?|Date\s*:\s*Time\s*:?|LocationDate|Location\s*:?\s*Date\s*:?|Photograph|Root\s*Cause(?:\s*for\s*Incident)?\s*:?|Corrective\s*measure(?:\s*to\s*stop\s*incident)?\s*:?|\(Taken\/Suggested\s*for\s*corrective\s*measure\)|e-mail\/phone\s*:?|Date\s*Investigated|First\s*Aid\s*Details\s*:?|Date\s*Reported|Incident\s*Description\s*:?|Signature\s*:?|Signature\s*:\s*Date\s*:?|PPE\s*REQUIREMENTS|The\s+following\s+safety\s+topics.*|Name\s*&?\s*Signature\s*:?|Project\s*:?|Location\s*:?|Supervisors?\s*Name\s*:?|\(Optional\)|[-–—./:\s]+)$/i;

function cleanFieldVal(v) {
  if (!v) return '';
  let s = String(v)
    .replace(/_{2,}/g, '')
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .trim();
  if (!s || TEMPLATE_BOILERPLATE_RE.test(s)) return '';
  return s;
}

// Parse text / structured DOCX content into exact subtab fields and validate non-blank data
function parseSubtabUploadData(subtab, structured, rawText) {
  const text = (rawText || '').trim();
  const lower = text.toLowerCase();
  if (!text) return { valid: false };

  // Extract same-line text immediately after a label without crossing newlines
  const cleanLineAfterLabel = (pattern) => {
    const m = text.match(pattern);
    if (!m || !m[1]) return '';
    return cleanFieldVal(m[1]);
  };

  if (subtab === 'induction') {
    const matchesTemplate = lower.includes('induction') || lower.includes('inducted workmen') || lower.includes('attendance sheet');
    if (!matchesTemplate) return { valid: false };

    const project_name = cleanLineAfterLabel(/^Project[ \t]*:[ \t]*([^\n\r]*?)(?:[ \t]+Date[ \t]*:|$)/im);
    const dateMatch = text.match(/\bDate[ \t]*:[ \t]*([^\n\r\t]*?)(?:[ \t]+Time[ \t]*:|$)/im);
    const timeMatch = text.match(/\bTime[ \t]*:[ \t]*([^\n\r]*)/im);
    const totalMatch = cleanLineAfterLabel(/Total[ \t]+number[ \t]+of[ \t]+inducted[ \t]+workmen[ \t]*:[ \t]*([^\n\r]*)/im);
    const cumulMatch = cleanLineAfterLabel(/Cumulative[ \t]+number[ \t]+of[ \t]+inducted[ \t]+workmen[ \t]*:[ \t]*([^\n\r]*)/im);
    const condMatch = cleanLineAfterLabel(/Conducted[ \t]*by[ \t]*:?[ \t]*(?:Name[ \t]*&?[ \t]*Signature[ \t]*:?[ \t]*)?([^\n\r]*)/im);

    const attendees = [];
    if (structured && Array.isArray(structured.tables)) {
      const attTable = structured.tables.find(t => t[0] && t[0].some(c => /Age\/Sex/i.test(c)) && t[0].some(c => /Designation/i.test(c)));
      if (attTable) {
        attTable.slice(1).forEach((row) => {
          const name = cleanFieldVal(row[1]);
          if (name && !/^\d+\.?\s*(EHS rules|Housekeeping|Reporting|Electrical|Safety|Ladder|Importance|First Aid|Welding|CV-19)/i.test(name)) {
            attendees.push({
              s_no: cleanFieldVal(row[0]) || String(attendees.length + 1),
              name,
              age_sex: cleanFieldVal(row[2]),
              designation: cleanFieldVal(row[3]),
              organization: cleanFieldVal(row[4]),
              signature: cleanFieldVal(row[5])
            });
          }
        });
      }
    }

    const record_date = dateMatch ? cleanFieldVal(dateMatch[1]) : '';
    const training_time = timeMatch ? cleanFieldVal(timeMatch[1]) : '';
    const hasData = Boolean(project_name || record_date || training_time || totalMatch || condMatch || attendees.length > 0);
    if (!hasData) return { valid: false };

    return {
      valid: true,
      parsedFields: {
        project_name,
        record_date,
        training_time,
        conducted_by_name: condMatch,
        conducted_by_signature: condMatch,
        total_inducted: totalMatch ? (Number(totalMatch.replace(/\D/g, '')) || attendees.length || '') : (attendees.length || ''),
        cumulative_inducted: cumulMatch ? (Number(cumulMatch.replace(/\D/g, '')) || '') : '',
        topics_covered: [
          '1 EHS rules at project site', '2 Housekeeping', '3 Reporting of Hazards',
          '4 Electrical safety', '5 Safety while work at height', '6 Ladder & scaffold safety',
          '7 Importance of PPE & its use', '8 First Aid & Fire prevention',
          '9 Welding & Gas cutting', '10. CV-19 Precautions'
        ].filter(tp => text.includes('[CHECKED] ' + tp) || text.includes('☑ ' + tp) || text.includes('✓ ' + tp)),
        attendees
      }
    };
  }

  if (subtab === 'screening') {
    const matchesTemplate = lower.includes('screening of worker') || lower.includes('workmen') || lower.includes('contractor');
    if (!matchesTemplate) return { valid: false };

    const worker_id = cleanLineAfterLabel(/Worker[ \t]*ID[ \t]*No[ \t]*[:\-]?[ \t]*([^\n\r]*?)(?:[ \t]+Date|$)/im);
    const scrDate = cleanLineAfterLabel(/Worker[ \t]*ID[ \t]*No[\s\S]*?Date[ \t]*[:\-]?[ \t]*([^\n\r]*)/im);
    const contractor_name = cleanLineAfterLabel(/Name[ \t]*of[ \t]*the[ \t]*Contractor[^:\n\r]*:[ \t]*([^\n\r]*)/im);
    const worker_name = cleanLineAfterLabel(/Full[ \t]*Name[ \t]*of[ \t]*the[ \t]*workmen[ \t]*:[ \t]*([^\n\r]*)/im);
    const father_husband_name = cleanLineAfterLabel(/Father[ \t]*\/[ \t]*Husband.?s[ \t]*Name[ \t]*:[ \t]*([^\n\r]*)/im);
    const permanent_address = cleanLineAfterLabel(/Permanent[ \t]*Address[ \t]*:[ \t]*([^\n\r]*)/im);
    const present_address = cleanLineAfterLabel(/Present[ \t]*Address[ \t]*:[ \t]*([^\n\r]*)/im);
    const blood_group = cleanLineAfterLabel(/Blood[ \t]*group[ \t]*[:\-]?[ \t]*([^\n\r\t]*)/im);
    const suitability = cleanLineAfterLabel(/Suitable[ \t]*for[ \t]*employment[ \t]*as[ \t]*[:\-]?[ \t]*([^\n\r]*)/im);

    const hasData = Boolean(worker_name || worker_id || contractor_name || father_husband_name || permanent_address || suitability);
    if (!hasData) return { valid: false };

    return {
      valid: true,
      parsedFields: {
        worker_id,
        record_date: scrDate,
        contractor_name,
        worker_name,
        father_husband_name,
        permanent_address,
        present_address,
        blood_group,
        suitability
      }
    };
  }

  if (subtab === 'near_miss') {
    const matchesTemplate = lower.includes('near miss') || lower.includes('f11');
    if (!matchesTemplate) return { valid: false };

    const incident_description = cleanLineAfterLabel(/Near[ \t]*Miss[ \t]*Incident[ \t]*Description[ \t]*:[ \t]*([^\n\r]*)/im);
    const location = cleanLineAfterLabel(/Near[ \t]*Miss[ \t]*incident[ \t]*place[^:\n\r]*:[ \t]*([^\n\r]*)/im)
      || cleanLineAfterLabel(/^Location[ \t]*:[ \t]*([^\n\r]*)/im);
    const root_cause = cleanLineAfterLabel(/Root[ \t]*Cause[ \t]*for[ \t]*Incident[ \t]*:[ \t]*(?:\(Optional\)[ \t]*)?([^\n\r]*)/im);
    const corrective_measure = cleanLineAfterLabel(/Corrective[ \t]*measure[ \t]*to[ \t]*stop[ \t]*incident[ \t]*:[ \t]*(?:\(Taken\/Suggested[^\)]*\)[ \t]*)?([^\n\r]*)/im);
    const employee_name = cleanLineAfterLabel(/Name[ \t]*of[ \t]*Employee[ \t]*[:\-]?[ \t]*([^\n\r]*?)(?:[ \t]+Location|[ \t]+Date|$)/im);
    const nmDate = cleanLineAfterLabel(/\bDate[ \t]*[:\-]?[ \t]*([0-9\/\-]+)/im);
    const supervisor_name = cleanLineAfterLabel(/Supervisors?[ \t]*Name[ \t]*[:\-]?[ \t]*([^\n\r]*?)(?:[ \t]+e-mail|$)/im);
    const contact = cleanLineAfterLabel(/e-mail\/phone[ \t]*[:\-]?[ \t]*([^\n\r]*)/im);

    const hasData = Boolean(incident_description || location || corrective_measure || employee_name || nmDate);
    if (!hasData) return { valid: false };

    return {
      valid: true,
      parsedFields: {
        incident_description,
        location,
        root_cause,
        corrective_measure,
        employee_name,
        record_date: nmDate,
        supervisor_name,
        contact_info: contact
      }
    };
  }

  if (subtab === 'incident') {
    const matchesTemplate = lower.includes('occupational incident') || lower.includes('injured person') || lower.includes('first aid details');
    if (!matchesTemplate) return { valid: false };

    let injured_person_name = '';
    let injured_department = '';
    let location = '';
    let incident_description = '';
    let first_aid_details = '';
    let record_date = '';

    if (structured && Array.isArray(structured.tables) && structured.tables[0]) {
      const tbl = structured.tables[0];
      tbl.forEach(row => {
        if (row.some(c => /^Name$/i.test(c.trim()))) {
          const idx = row.findIndex(c => /^Name$/i.test(c.trim()));
          if (!injured_person_name && row[idx + 1] && !/^(?:Name|Department)$/i.test(row[idx + 1].trim())) {
            injured_person_name = cleanFieldVal(row[idx + 1]);
          }
        }
        if (row.some(c => /^Department$/i.test(c.trim()))) {
          const idx = row.findIndex(c => /^Department$/i.test(c.trim()));
          if (!injured_department && row[idx + 1] && !/^(?:Department|Job Title)$/i.test(row[idx + 1].trim())) {
            injured_department = cleanFieldVal(row[idx + 1]);
          }
        }
        if (/^Incident Date & Time$/i.test((row[0] || '').trim()) && row[1]) {
          const candidate = cleanFieldVal(row[1]);
          if (!/Onsite Investigation/i.test(candidate)) record_date = candidate;
        }
        if (/^Location of Incident$/i.test((row[0] || '').trim()) && row[1]) {
          const candidate = cleanFieldVal(row[1]);
          if (!/Date Investigated/i.test(candidate)) location = candidate;
        }
        if (/Incident Description/i.test(row[0] || '')) {
          const afterLabel = (row[0] || '').replace(/.*?Incident Description\s*:?\s*/i, '').trim();
          incident_description = cleanFieldVal(afterLabel);
        }
        if (/First Aid Details/i.test(row[0] || '')) {
          const afterLabel = (row[0] || '').replace(/.*?First Aid Details\s*:?\s*/i, '').trim();
          first_aid_details = cleanFieldVal(afterLabel);
        }
      });
    }

    if (!incident_description) incident_description = cleanLineAfterLabel(/^Incident[ \t]*Description[ \t]*:[ \t]*([^\n\r]*)/im);
    if (!first_aid_details) first_aid_details = cleanLineAfterLabel(/^First[ \t]*Aid[ \t]*Details[ \t]*:[ \t]*([^\n\r]*)/im);
    if (!location) location = cleanLineAfterLabel(/^Location[ \t]*of[ \t]*Incident[ \t]*:[ \t]*([^\n\r]*)/im);

    const hasData = Boolean(injured_person_name || incident_description || first_aid_details || location || record_date);
    if (!hasData) return { valid: false };

    return {
      valid: true,
      parsedFields: {
        injured_person_name,
        injured_department,
        location,
        incident_description,
        first_aid_details,
        record_date
      }
    };
  }

  if (subtab === 'ppe') {
    const matchesTemplate = lower.includes('ppe') || lower.includes('personal protective equipment');
    if (!matchesTemplate) return { valid: false };

    const certMatch = text.match(/certifies[ \t]+that[ \t]+I[ \t]+([^\n\r]+?)[ \t]+of[ \t]+([^\n\r]+?)[ \t]+need[ \t]+the[ \t]+following/im);
    const certifies_name = cleanFieldVal(certMatch ? certMatch[1] : '') || cleanLineAfterLabel(/Employees?[ \t]*Name[ \t]*:[ \t]*([^\n\r]*?)(?:[ \t]+Signature|$)/im);
    const department_contractor = cleanFieldVal(certMatch ? certMatch[2] : '');
    const employee_name = cleanLineAfterLabel(/Employees?[ \t]*Name[ \t]*:[ \t]*([^\n\r]*?)(?:[ \t]+Signature|$)/im) || certifies_name;
    const signature = cleanLineAfterLabel(/Signature[ \t]*:[ \t]*([^\n\r]*?)(?:[ \t]+Date|$)/im);
    const issue_date = cleanLineAfterLabel(/Date[ \t]*:[ \t]*([0-9\/\-]+)/im);
    const any_other = cleanLineAfterLabel(/Any[ \t]*other[ \t]*:[ \t]*([^\n\r]*)/im);

    const ALL_PPE = [
      'Safety Helmet', 'Safety Glasses', 'Ear Plugs', 'Reflective Jacket',
      'Allen Key Set', 'Cut Resistance Glove', 'Wire Stripper', 'Dust Mask',
      'Safety Shoes', 'Electrical Insulated Gloves', 'Electrical Insulated Tools', 'LOTO Kit',
      'Safety Kit Bag', 'Tool Pouch', 'Multi Meter 600 V CAT IV', 'First Aid Kit',
      'Head Lamp', 'Voltage Proximity Sensor (50-1000V)', 'Riding jacket', 'Crash Helmet',
      'Ground Fault Circuit Interrupter (GFCI)-10mA'
    ];
    const ppe_items = ALL_PPE.filter(item => {
      const escaped = item.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(`(?:\\[CHECKED\\]|☑|✓|✔|☒|\\[x\\]|\\(x\\))\\s*${escaped}`, 'i');
      return re.test(text);
    });

    const hasData = Boolean(certifies_name || employee_name || department_contractor || issue_date || any_other || ppe_items.length > 0);
    if (!hasData) return { valid: false };

    return {
      valid: true,
      parsedFields: {
        certifies_name: certifies_name || employee_name,
        department_contractor,
        employee_name: employee_name || certifies_name,
        employee_signature: signature,
        record_date: issue_date,
        ppe_items,
        any_other
      }
    };
  }

  if (subtab === 'first_aid') {
    const matchesTemplate = lower.includes('first aid') || lower.includes('bocw') || lower.includes('sterilized dressings');
    if (!matchesTemplate) return { valid: false };

    const box_location = cleanLineAfterLabel(/(?:Box\s*Location|Location)\s*:\s*([^\n\r]+)/i);
    const inspector_name = cleanLineAfterLabel(/(?:Inspected\s*By|Inspector)\s*:\s*([^\n\r]+)/i);
    const record_date = cleanLineAfterLabel(/Date\s*:\s*([0-9\/\-]+)/i);
    const remarks = cleanLineAfterLabel(/Remarks\s*:\s*([^\n\r]+)/i);

    const hasData = Boolean(box_location || inspector_name || record_date || remarks);
    if (!hasData) return { valid: false };

    return {
      valid: true,
      parsedFields: {
        box_location,
        inspector_name,
        record_date,
        remarks
      }
    };
  }

  return { valid: false };
}

// ─── 1. GET /api/ehs/template-download — Download Blank Official Template ────
router.get('/template-download', (req, res) => {
  try {
    const type = req.query.type;
    const config = TEMPLATES_MAP[type];
    if (!config) {
      return res.status(404).json({ error: 'Template not found' });
    }

    const filePath = path.join(config.dir, config.filename);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'Template file missing on server' });
    }

    res.download(filePath, config.downloadName);
  } catch (err) {
    console.error('Error downloading EHS template:', err);
    res.status(500).json({ error: err.message });
  }
});

// ─── 2. GET /api/ehs/metrics — Summary KPIs ──────────────────────────────────
router.get('/metrics', auth, (req, res) => {
  try {
    ensureEhsCollections();
    const branch = (req.query.branch || req.user.branch || 'maalur').toLowerCase();

    const allBranchRecords = db.data.ehs_compliance_records.filter(r =>
      branch === 'all' || (r.branch || 'maalur').toLowerCase() === branch
    );
    const allBranchChecklists = db.data.ehs_hse_checklists.filter(c =>
      branch === 'all' || (c.branch || 'maalur').toLowerCase() === branch
    );

    // Optional month & year filtering for period counts
    const filterByPeriod = (arr, dateField) => {
      let out = arr;
      if (req.query.month && req.query.month !== 'all') {
        out = out.filter(item => {
          const d = parseRecordDate(item[dateField], item.created_at);
          return d.toLocaleString('en-US', { month: 'long' }).toLowerCase() === req.query.month.toLowerCase();
        });
      }
      if (req.query.year && req.query.year !== 'all') {
        out = out.filter(item => {
          const d = parseRecordDate(item[dateField], item.created_at);
          return String(d.getFullYear()) === String(req.query.year);
        });
      }
      return out;
    };

    const records = filterByPeriod(allBranchRecords, 'record_date');
    const checklists = filterByPeriod(allBranchChecklists, 'inspection_date');

    // Calculate safe days overall
    const ltiIncidents = allBranchRecords.filter(r => {
      if (r.subtab !== 'incident') return false;
      const sevStr = Array.isArray(r.severity_list) ? r.severity_list.join(' ') : (r.severity || '');
      return /lost time|fatality|serious/i.test(sevStr);
    });
    let safeDays = 210;
    if (ltiIncidents.length > 0) {
      const dates = ltiIncidents.map(i => parseRecordDate(i.record_date, i.created_at).getTime()).filter(t => !isNaN(t));
      if (dates.length > 0) {
        const latestLti = Math.max(...dates);
        safeDays = Math.max(0, Math.floor((Date.now() - latestLti) / (1000 * 60 * 60 * 24)));
      }
    }

    const inductions = records.filter(r => r.subtab === 'induction').length;
    const screenings = records.filter(r => r.subtab === 'screening').length;
    const nearMisses = records.filter(r => r.subtab === 'near_miss').length;
    const ppeIssues = records.filter(r => r.subtab === 'ppe').length;

    res.json({
      branch,
      safe_days: safeDays,
      total_records: records.length,
      total_checklists: checklists.length,
      inductions,
      screenings,
      near_misses: nearMisses,
      ppe_issues: ppeIssues
    });
  } catch (err) {
    console.error('Error fetching EHS metrics:', err);
    res.status(500).json({ error: err.message });
  }
});

// ─── 3. GET /api/ehs/records — List Records for a Subtab ─────────────────────
router.get('/records', auth, (req, res) => {
  try {
    ensureEhsCollections();
    const branch = (req.query.branch || req.user.branch || 'maalur').toLowerCase();
    const subtab = req.query.subtab;

    let list = db.data.ehs_compliance_records || [];
    if (subtab) {
      list = list.filter(r => r.subtab === subtab);
    }
    if (branch && branch !== 'all') {
      list = list.filter(r => (r.branch || 'maalur').toLowerCase() === branch);
    }

    if (req.query.month && req.query.month !== 'all') {
      list = list.filter(r => {
        const d = parseRecordDate(r.record_date, r.created_at);
        const m = d.toLocaleString('en-US', { month: 'long' });
        return m.toLowerCase() === req.query.month.toLowerCase();
      });
    }
    if (req.query.year && req.query.year !== 'all') {
      list = list.filter(r => {
        const d = parseRecordDate(r.record_date, r.created_at);
        return String(d.getFullYear()) === String(req.query.year);
      });
    }

    if (req.query.search && req.query.search.trim()) {
      const q = req.query.search.trim().toLowerCase();
      list = list.filter(r => {
        const clone = { ...r };
        delete clone.photograph_data_url; // avoid scanning image base64
        return JSON.stringify(clone).toLowerCase().includes(q);
      });
    }

    list.sort((a, b) => parseRecordDate(b.record_date, b.created_at) - parseRecordDate(a.record_date, a.created_at));
    res.json(list);
  } catch (err) {
    console.error('Error fetching EHS records:', err);
    res.status(500).json({ error: err.message });
  }
});

// ─── 4. POST /api/ehs/records — Direct Software Entry (EH&S Dept Only) ────────
router.post('/records', auth, requireEhsDept, (req, res) => {
  try {
    ensureEhsCollections();
    const subtab = req.body.subtab;
    if (!subtab) {
      return res.status(400).json({ error: 'Subtab category is required' });
    }

    const branch = (req.body.branch || req.user.branch || 'maalur').toLowerCase();
    const id = db.data.autoInc.ehs_records++;

    const prefixMap = {
      'induction': 'IND',
      'screening': 'SCR',
      'near_miss': 'NM',
      'incident': 'INC',
      'ppe': 'PPE',
      'first_aid': 'FA'
    };
    const code = prefixMap[subtab] || 'REC';
    const record_no = `EHS-${code}-${new Date().getFullYear()}-${String(id).padStart(4, '0')}`;

    const newRecord = {
      ...req.body,
      id,
      record_no,
      subtab,
      branch,
      entry_mode: 'direct',
      created_by: req.user.full_name || req.user.username,
      created_at: new Date().toISOString(),
      record_date: req.body.record_date || ''
    };

    db.data.ehs_compliance_records.unshift(newRecord);
    db.saveData();

    res.status(201).json({ success: true, record: newRecord });
  } catch (err) {
    console.error('Error creating EHS record:', err);
    res.status(500).json({ error: err.message });
  }
});

// ─── 5. POST /api/ehs/upload-record — Upload Filled Document (EH&S Dept Only) ─
router.post('/upload-record', auth, requireEhsDept, upload.single('document_file'), (req, res) => {
  try {
    ensureEhsCollections();
    if (!req.file) {
      return res.status(400).json({ error: 'No document file provided for upload' });
    }

    const subtab = req.body.subtab;
    if (!subtab) {
      fs.unlinkSync(req.file.path);
      return res.status(400).json({ error: 'Subtab category is required' });
    }

    const ext = path.extname(req.file.originalname).toLowerCase();
    const buffer = fs.readFileSync(req.file.path);
    let structured = null;
    let extractedText = '';

    if (ext === '.docx') {
      structured = parseDocxXmlStructure(buffer);
      extractedText = structured ? structured.fullText : '';
    } else if (ext === '.xlsx' || ext === '.xls') {
      try {
        const wb = XLSX.read(buffer, { type: 'buffer' });
        extractedText = wb.SheetNames.map(s => XLSX.utils.sheet_to_txt(wb.Sheets[s])).join('\n').trim();
      } catch (_) {
        extractedText = '';
      }
    } else if (ext === '.pdf') {
      extractedText = extractPdfText(req.file.path, buffer);
    } else if (['.png', '.jpg', '.jpeg', '.webp'].includes(ext)) {
      // Images cannot have their handwritten/scanned text verified without OCR; reject honestly instead of storing dummy data
      fs.unlinkSync(req.file.path);
      return res.status(400).json({
        error: 'Unable to read text/data from the uploaded image automatically. Please upload the filled official DOCX/PDF/XLSX document or enter the data using Add Entry.'
      });
    } else {
      fs.unlinkSync(req.file.path);
      return res.status(400).json({
        error: 'Unsupported file format. Please upload the filled .docx, .pdf, or .xlsx format.'
      });
    }

    const result = parseSubtabUploadData(subtab, structured, extractedText);
    if (!result.valid) {
      fs.unlinkSync(req.file.path);
      return res.status(400).json({
        error: 'Unable to read valid filled data for this format from the uploaded file. Please ensure the file matches the official template and contains filled entries, then re-upload.'
      });
    }

    const branch = (req.body.branch || req.user.branch || 'maalur').toLowerCase();
    const id = db.data.autoInc.ehs_records++;

    const prefixMap = {
      'induction': 'IND',
      'screening': 'SCR',
      'near_miss': 'NM',
      'incident': 'INC',
      'ppe': 'PPE',
      'first_aid': 'FA'
    };
    const code = prefixMap[subtab] || 'REC';
    const record_no = `EHS-${code}-${new Date().getFullYear()}-${String(id).padStart(4, '0')}`;

    const newRecord = {
      id,
      record_no,
      subtab,
      branch,
      entry_mode: 'upload',
      original_filename: req.file.originalname,
      attachment_url: `/api/ehs/attachment/${req.file.filename}`,
      file_size_bytes: req.file.size,
      created_by: req.user.full_name || req.user.username,
      created_at: new Date().toISOString(),
      ...result.parsedFields,
      record_date: result.parsedFields.record_date || new Date().toISOString().split('T')[0]
    };

    db.data.ehs_compliance_records.unshift(newRecord);
    db.saveData();

    res.status(201).json({ success: true, record: newRecord });
  } catch (err) {
    console.error('Error in EHS document upload:', err);
    if (req.file && fs.existsSync(req.file.path)) {
      try { fs.unlinkSync(req.file.path); } catch (_) { }
    }
    res.status(500).json({ error: 'Unable to read data from the uploaded file. Please re-upload.' });
  }
});

// ─── 6. GET /api/ehs/attachment/:filename — Download/View Uploaded Attachment ─
router.get('/attachment/:filename', (req, res) => {
  try {
    const filename = path.basename(req.params.filename);
    const filePath = path.join(uploadsEhsDir, filename);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'Attachment file not found' });
    }
    res.sendFile(filePath);
  } catch (err) {
    console.error('Error serving EHS attachment:', err);
    res.status(500).json({ error: err.message });
  }
});

// ─── 7. DELETE /api/ehs/records/:id — Delete Record (EH&S Dept Only) ──────────
router.delete('/records/:id', auth, requireEhsDept, (req, res) => {
  try {
    ensureEhsCollections();
    const id = Number(req.params.id);
    const idx = db.data.ehs_compliance_records.findIndex(r => r.id === id);
    if (idx === -1) {
      return res.status(404).json({ error: 'Record not found' });
    }

    const rec = db.data.ehs_compliance_records[idx];
    if (rec.attachment_url) {
      const fn = path.basename(rec.attachment_url);
      const fp = path.join(uploadsEhsDir, fn);
      if (fs.existsSync(fp)) {
        try { fs.unlinkSync(fp); } catch (_) { }
      }
    }

    db.data.ehs_compliance_records.splice(idx, 1);
    db.saveData();
    res.json({ success: true, message: 'Record deleted successfully' });
  } catch (err) {
    console.error('Error deleting record:', err);
    res.status(500).json({ error: err.message });
  }
});

// ─── 8. GET /api/ehs/checklists — List HSE Checklists for Selected Type ──────
router.get('/checklists', auth, (req, res) => {
  try {
    ensureEhsCollections();
    const branch = (req.query.branch || req.user.branch || 'maalur').toLowerCase();
    const checklist_type = req.query.checklist_type;

    let list = db.data.ehs_hse_checklists || [];
    if (checklist_type) {
      list = list.filter(c => c.checklist_type === checklist_type);
    }
    if (branch && branch !== 'all') {
      list = list.filter(c => (c.branch || 'maalur').toLowerCase() === branch);
    }

    if (req.query.month && req.query.month !== 'all') {
      list = list.filter(c => {
        const d = parseRecordDate(c.inspection_date, c.created_at);
        const m = d.toLocaleString('en-US', { month: 'long' });
        return m.toLowerCase() === req.query.month.toLowerCase();
      });
    }
    if (req.query.year && req.query.year !== 'all') {
      list = list.filter(c => {
        const d = parseRecordDate(c.inspection_date, c.created_at);
        return String(d.getFullYear()) === String(req.query.year);
      });
    }

    if (req.query.search && req.query.search.trim()) {
      const q = req.query.search.trim().toLowerCase();
      list = list.filter(c => JSON.stringify(c).toLowerCase().includes(q));
    }

    list.sort((a, b) => parseRecordDate(b.inspection_date, b.created_at) - parseRecordDate(a.inspection_date, a.created_at));
    res.json(list);
  } catch (err) {
    console.error('Error fetching HSE checklists:', err);
    res.status(500).json({ error: err.message });
  }
});

// Canonical checklist catalog & periodicity schedule (weekly | monthly | yearly — advisory)
const HSE_CHECKLIST_CATALOG = [
  { id: 'hse_grinding', label: '1. Grinding Machine Inspection (F06)', docNo: 'F06, Version 0', periodicity: 'monthly', cadenceLabel: 'Monthly' },
  { id: 'hse_drilling', label: '2. Drilling Machine Inspection (F07)', docNo: 'F07, Version 0', periodicity: 'monthly', cadenceLabel: 'Monthly' },
  { id: 'hse_cutting', label: '3. Cutting Machine Inspection (F08)', docNo: 'F08, Version 0', periodicity: 'monthly', cadenceLabel: 'Monthly' },
  { id: 'hse_gss', label: '4. Gas Suppression System Pre-start (F13)', docNo: 'F13, Version 0', periodicity: 'weekly', cadenceLabel: 'Weekly' },
  { id: 'hse_toolbox', label: '5. Toolbox Talk Form (F27)', docNo: 'F27, Version 0', periodicity: 'weekly', cadenceLabel: 'Weekly' },
  { id: 'hse_fire_extinguisher', label: '6. Fire Extinguisher Inspection Checklist', docNo: 'Standard Plant Checklist', periodicity: 'monthly', cadenceLabel: 'Monthly' },
  { id: 'hse_harness', label: '7. Full Body Harness Inspection Checklist', docNo: 'FBH Standard', periodicity: 'monthly', cadenceLabel: 'Monthly' },
  { id: 'hse_gas_cutting', label: '8. Gas Cutting Equipment Set Checklist', docNo: 'Standard Plant Checklist', periodicity: 'weekly', cadenceLabel: 'Weekly' },
  { id: 'hse_ladder', label: '9. Ladder Inspection Checklist', docNo: 'Standard Plant Checklist', periodicity: 'monthly', cadenceLabel: 'Monthly' },
  { id: 'hse_db', label: '10. Distribution Box (DB) Inspection Checklist', docNo: 'PW-HS-FLT-02', periodicity: 'weekly', cadenceLabel: 'Weekly' },
  { id: 'hse_chemical', label: '11. Chemical Storage Inspection Checklist', docNo: 'Chemical Storage Standard', periodicity: 'monthly', cadenceLabel: 'Monthly' }
];

function getIsoWeekKey(d) {
  const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((date - yearStart) / 86400000) + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function getMonthKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function isChecklistActionRequired(rec) {
  const st = String((rec && rec.compliance_status) || '').trim().toLowerCase();
  if (!st) return false;
  return st.includes('action') || st.includes('unfit') || st.includes('fail') || st.includes('partial');
}

function evaluateChecklistPeriodicity(records, def, now = new Date()) {
  const sorted = [...records].sort((a, b) =>
    parseRecordDate(b.inspection_date, b.reperformed_at || b.created_at) -
    parseRecordDate(a.inspection_date, a.reperformed_at || a.created_at)
  );
  const latest = sorted[0] || null;
  const latestDate = latest ? parseRecordDate(latest.inspection_date, latest.reperformed_at || latest.created_at) : null;
  const daysSince = latestDate ? Math.floor((now.getTime() - latestDate.getTime()) / 86400000) : Infinity;

  let periodKey = getMonthKey(now);
  let isOverdue = false;

  if (def.periodicity === 'weekly') {
    periodKey = getIsoWeekKey(now);
    isOverdue = !latestDate || (getIsoWeekKey(latestDate) !== periodKey && daysSince >= 7);
  } else if (def.periodicity === 'yearly') {
    periodKey = String(now.getFullYear());
    isOverdue = !latestDate || (String(latestDate.getFullYear()) !== periodKey && (daysSince >= 365 || now.getMonth() >= 1));
  } else {
    periodKey = getMonthKey(now);
    isOverdue = !latestDate || (getMonthKey(latestDate) !== periodKey && (daysSince >= 30 || now.getDate() >= 7));
  }

  return {
    id: def.id,
    label: def.label,
    docNo: def.docNo,
    periodicity: def.periodicity,
    cadenceLabel: def.cadenceLabel,
    periodKey,
    lastPerformedDate: latestDate ? latestDate.toISOString().split('T')[0] : null,
    isOverdue,
    totalCount: records.length,
    actionRequiredCount: records.filter(isChecklistActionRequired).length,
    pendingClearanceCount: records.filter(r => isChecklistActionRequired(r) && r.capa_status !== 'clearance_granted').length,
    clearedReadyCount: records.filter(r => isChecklistActionRequired(r) && r.capa_status === 'clearance_granted').length
  };
}

function upsertStrictRoleHseNotification({ role, branch, entry_type, entry_id, sender_id = 0, sender_name = 'EH&S Compliance Monitor', target_user_name, message, expiresDays = 7 }) {
  if (!db.data.notifications) db.data.notifications = [];
  if (!db.data.autoInc) db.data.autoInc = {};
  if (!db.data.autoInc.notifications) db.data.autoInc.notifications = 1;

  const cleanBranch = (branch || 'maalur').toLowerCase();
  const expiresAt = new Date(Date.now() + expiresDays * 24 * 60 * 60 * 1000).toISOString();
  const existing = db.data.notifications.find(n =>
    n.entry_type === entry_type &&
    String(n.entry_id) === String(entry_id) &&
    n.role === role &&
    (n.branch || '').toLowerCase() === cleanBranch
  );

  if (existing) {
    let changed = false;
    if (existing.message !== message) {
      existing.message = message;
      changed = true;
    }
    if (!existing.strict_role) {
      existing.strict_role = true;
      changed = true;
    }
    if (!existing.expires_at) {
      existing.expires_at = expiresAt;
      changed = true;
    }
    return changed;
  }

  db.data.notifications.push({
    id: db.data.autoInc.notifications++,
    sender_id,
    sender_name,
    target_user_id: null,
    target_user_name: target_user_name || role.toUpperCase(),
    role,
    strict_role: true,
    dept: 'ehs',
    branch: cleanBranch,
    type: 'ehs',
    entry_type,
    entry_id: String(entry_id),
    message,
    validity: `${expiresDays}day`,
    expires_at: expiresAt,
    is_read: 0,
    created_at: new Date().toISOString()
  });
  return true;
}

/**
 * Advisory Periodicity Monitor for HSE Checklists:
 * Checks Weekly / Monthly / Yearly schedules per branch & checklist type.
 * If not performed within schedule, notifies Admin, Manager, and EH&S Dept (once per period per role).
 */
function checkAndGenerateHsePeriodicityNotifications() {
  try {
    ensureEhsCollections();
    const now = new Date();
    const branches = ['maalur', 'haryana'];
    const allChecklists = db.data.ehs_hse_checklists || [];
    let dirty = false;

    for (const branch of branches) {
      for (const def of HSE_CHECKLIST_CATALOG) {
        const subset = allChecklists.filter(c =>
          (c.branch || 'maalur').toLowerCase() === branch &&
          c.checklist_type === def.id
        );
        const status = evaluateChecklistPeriodicity(subset, def, now);
        const refId = `${branch}:${def.id}:${status.periodKey}`;

        if (status.isOverdue) {
          const branchTitle = branch.charAt(0).toUpperCase() + branch.slice(1);
          const msg = `⏰ Overdue HSE Checklist (${def.cadenceLabel}): "${def.label}" (${def.docNo}) for ${branchTitle} Branch has not been performed on schedule (${status.periodKey}). ${status.lastPerformedDate ? `Last performed: ${status.lastPerformedDate}.` : 'No audit logged yet.'} (Advisory notification — please plan inspection.)`;

          for (const target of [
            { role: 'admin', label: 'Admin' },
            { role: 'manager', label: 'Manager' },
            { role: 'ehs', label: 'EH&S Dept' }
          ]) {
            if (upsertStrictRoleHseNotification({
              role: target.role,
              branch,
              entry_type: 'hse_periodicity_overdue',
              entry_id: refId,
              sender_id: 0,
              sender_name: 'EH&S Schedule Monitor',
              target_user_name: target.label,
              message: msg,
              expiresDays: 7
            })) {
              dirty = true;
            }
          }
        } else {
          // Clear any open overdue notifications for this branch & checklist once performed
          const prefix = `${branch}:${def.id}:`;
          (db.data.notifications || []).forEach(n => {
            if (n.entry_type === 'hse_periodicity_overdue' && String(n.entry_id || '').startsWith(prefix) && n.is_read === 0) {
              n.is_read = 1;
              dirty = true;
            }
          });
        }
      }
    }

    if (dirty && typeof db.saveData === 'function') {
      db.saveData();
    }
  } catch (err) {
    console.error('Error in checkAndGenerateHsePeriodicityNotifications:', err);
  }
}

// ─── 8B. GET /api/ehs/checklists/periodicity-status — Advisory Schedule Status ─
router.get('/checklists/periodicity-status', auth, (req, res) => {
  try {
    ensureEhsCollections();
    checkAndGenerateHsePeriodicityNotifications();
    const branch = (req.query.branch || req.user.branch || 'maalur').toLowerCase();
    const now = new Date();
    const allChecklists = (db.data.ehs_hse_checklists || []).filter(c =>
      branch === 'all' || (c.branch || 'maalur').toLowerCase() === branch
    );

    const items = {};
    for (const def of HSE_CHECKLIST_CATALOG) {
      const subset = allChecklists.filter(c => c.checklist_type === def.id);
      items[def.id] = evaluateChecklistPeriodicity(subset, def, now);
    }

    res.json({ branch, items });
  } catch (err) {
    console.error('Error computing HSE periodicity status:', err);
    res.status(500).json({ error: err.message });
  }
});

// ─── 9. POST /api/ehs/checklists — Direct Entry (EH&S Dept Only) ─────────────
router.post('/checklists', auth, requireEhsDept, (req, res) => {
  try {
    ensureEhsCollections();
    const checklist_type = req.body.checklist_type;
    if (!checklist_type) {
      return res.status(400).json({ error: 'Checklist type is required' });
    }

    const branch = (req.body.branch || req.user.branch || 'maalur').toLowerCase();
    const id = db.data.autoInc.ehs_checklists++;
    const checklist_no = `HSE-CHK-${new Date().getFullYear()}-${String(id).padStart(4, '0')}`;

    const newChecklist = {
      ...req.body,
      id,
      checklist_no,
      checklist_type,
      branch,
      created_by: req.user.full_name || req.user.username,
      created_at: new Date().toISOString(),
      inspection_date: req.body.inspection_date || ''
    };

    const actionReq = isChecklistActionRequired(newChecklist);
    newChecklist.capa_status = actionReq ? 'pending_admin_clearance' : 'none';

    db.data.ehs_hse_checklists.unshift(newChecklist);

    if (actionReq) {
      const def = HSE_CHECKLIST_CATALOG.find(d => d.id === checklist_type) || { label: checklist_type };
      const target = newChecklist.tool_serial || newChecklist.project_name || newChecklist.location || newChecklist.jobsite_name || 'Plant Inspection';
      const branchTitle = branch.charAt(0).toUpperCase() + branch.slice(1);
      upsertStrictRoleHseNotification({
        role: 'admin',
        branch,
        entry_type: 'hse_action_required',
        entry_id: String(id),
        sender_id: req.user.id,
        sender_name: req.user.full_name || 'EH&S Dept',
        target_user_name: 'Admin',
        message: `⚠️ Corrective Action Required (${def.label} — ${checklist_no}, ${branchTitle}): Audit for "${target}" was logged as "${newChecklist.compliance_status}". Admin authorization is required so EH&S can complete remediation and re-perform the checklist.`,
        expiresDays: 30
      });
    }

    db.saveData();
    checkAndGenerateHsePeriodicityNotifications();

    res.status(201).json({ success: true, record: newChecklist });
  } catch (err) {
    console.error('Error creating HSE checklist entry:', err);
    res.status(500).json({ error: err.message });
  }
});

// ─── 9B. POST /api/ehs/checklists/:id/authorize-action — Admin CAPA Clearance ─
router.post('/checklists/:id/authorize-action', auth, requireAdminUser, (req, res) => {
  try {
    ensureEhsCollections();
    const id = Number(req.params.id);
    const rec = db.data.ehs_hse_checklists.find(c => c.id === id);
    if (!rec) {
      return res.status(404).json({ error: 'Checklist record not found' });
    }
    if (!isChecklistActionRequired(rec)) {
      return res.status(400).json({ error: 'This checklist does not currently require corrective action.' });
    }

    const remarks = req.body && req.body.capa_remarks ? String(req.body.capa_remarks).trim() : '';
    const adminName = req.user.full_name || req.user.username || 'Admin';

    rec.capa_status = 'clearance_granted';
    rec.capa_cleared_by = adminName;
    rec.capa_cleared_at = new Date().toISOString();
    rec.capa_remarks = remarks;

    // Mark Admin action-required notification as read
    (db.data.notifications || []).forEach(n => {
      if (n.entry_type === 'hse_action_required' && String(n.entry_id) === String(id)) {
        n.is_read = 1;
      }
    });

    // Notify EH&S Dept that Admin has granted corrective action clearance
    const def = HSE_CHECKLIST_CATALOG.find(d => d.id === rec.checklist_type) || { label: rec.checklist_type };
    const branch = (rec.branch || 'maalur').toLowerCase();
    const branchTitle = branch.charAt(0).toUpperCase() + branch.slice(1);
    upsertStrictRoleHseNotification({
      role: 'ehs',
      branch,
      entry_type: 'hse_capa_cleared',
      entry_id: String(id),
      sender_id: req.user.id,
      sender_name: adminName,
      target_user_name: 'EH&S Dept',
      message: `🛠️ Corrective Action Cleared (${def.label} — ${rec.checklist_no}, ${branchTitle}): Admin (${adminName}) authorized corrective action${remarks ? ` ("${remarks}")` : ''}. Complete remediation and click "Re-Perform Checklist" to mark the result Passed.`,
      expiresDays: 30
    });

    db.saveData();
    res.json({ success: true, record: rec });
  } catch (err) {
    console.error('Error authorizing HSE corrective action:', err);
    res.status(500).json({ error: err.message });
  }
});

// ─── 9C. PUT /api/ehs/checklists/:id/reperform — EH&S Re-Audit After Clearance ─
router.put('/checklists/:id/reperform', auth, requireEhsDept, (req, res) => {
  try {
    ensureEhsCollections();
    const id = Number(req.params.id);
    const idx = db.data.ehs_hse_checklists.findIndex(c => c.id === id);
    if (idx === -1) {
      return res.status(404).json({ error: 'Checklist record not found' });
    }

    const existing = db.data.ehs_hse_checklists[idx];
    if (existing.capa_status !== 'clearance_granted') {
      return res.status(403).json({
        error: 'Admin corrective action clearance is required before re-performing this checklist.'
      });
    }

    const historyEntry = {
      inspection_date: existing.inspection_date || '',
      inspector_name: existing.inspector_name || '',
      compliance_status: existing.compliance_status || '',
      capa_cleared_by: existing.capa_cleared_by || '',
      capa_cleared_at: existing.capa_cleared_at || '',
      capa_remarks: existing.capa_remarks || '',
      archived_at: new Date().toISOString()
    };

    const reperformHistory = Array.isArray(existing.reperform_history) ? [...existing.reperform_history, historyEntry] : [historyEntry];
    const ehsActor = req.user.full_name || req.user.username || 'EH&S Dept';

    const updated = {
      ...existing,
      ...req.body,
      id: existing.id,
      checklist_no: existing.checklist_no,
      checklist_type: existing.checklist_type,
      branch: existing.branch,
      created_by: existing.created_by,
      created_at: existing.created_at,
      reperformed_by: ehsActor,
      reperformed_at: new Date().toISOString(),
      reperform_history: reperformHistory
    };

    const stillActionReq = isChecklistActionRequired(updated);
    updated.capa_status = stillActionReq ? 'pending_admin_clearance' : 'closed_passed';

    db.data.ehs_hse_checklists[idx] = updated;

    // Clear previous CAPA cleared notification for this record
    (db.data.notifications || []).forEach(n => {
      if ((n.entry_type === 'hse_capa_cleared' || n.entry_type === 'hse_action_required') && String(n.entry_id) === String(id)) {
        n.is_read = 1;
      }
    });

    const def = HSE_CHECKLIST_CATALOG.find(d => d.id === updated.checklist_type) || { label: updated.checklist_type };
    const branch = (updated.branch || 'maalur').toLowerCase();
    const branchTitle = branch.charAt(0).toUpperCase() + branch.slice(1);

    if (stillActionReq) {
      upsertStrictRoleHseNotification({
        role: 'admin',
        branch,
        entry_type: 'hse_action_required',
        entry_id: String(id),
        sender_id: req.user.id,
        sender_name: ehsActor,
        target_user_name: 'Admin',
        message: `⚠️ Re-Audit Still Action Required (${def.label} — ${updated.checklist_no}, ${branchTitle}): Checklist re-inspection remains "${updated.compliance_status}". Further Admin clearance is required.`,
        expiresDays: 30
      });
    } else {
      for (const target of [
        { role: 'admin', label: 'Admin' },
        { role: 'manager', label: 'Manager' }
      ]) {
        upsertStrictRoleHseNotification({
          role: target.role,
          branch,
          entry_type: 'hse_capa_closed',
          entry_id: String(id),
          sender_id: req.user.id,
          sender_name: ehsActor,
          target_user_name: target.label,
          message: `✅ Corrective Action Completed & Passed (${def.label} — ${updated.checklist_no}, ${branchTitle}): EH&S (${ehsActor}) re-performed the checklist and verified result as "${updated.compliance_status}".`,
          expiresDays: 7
        });
      }
    }

    db.saveData();
    checkAndGenerateHsePeriodicityNotifications();

    res.json({ success: true, record: updated });
  } catch (err) {
    console.error('Error re-performing HSE checklist:', err);
    res.status(500).json({ error: err.message });
  }
});

// ─── 10. DELETE /api/ehs/checklists/:id — Delete Checklist (EH&S Dept Only) ──
router.delete('/checklists/:id', auth, requireEhsDept, (req, res) => {
  try {
    ensureEhsCollections();
    const id = Number(req.params.id);
    const idx = db.data.ehs_hse_checklists.findIndex(c => c.id === id);
    if (idx === -1) {
      return res.status(404).json({ error: 'Checklist record not found' });
    }

    db.data.ehs_hse_checklists.splice(idx, 1);
    (db.data.notifications || []).forEach(n => {
      if (['hse_action_required', 'hse_capa_cleared', 'hse_capa_closed'].includes(n.entry_type) && String(n.entry_id) === String(id)) {
        n.is_read = 1;
      }
    });
    db.saveData();
    checkAndGenerateHsePeriodicityNotifications();
    res.json({ success: true, message: 'Checklist deleted successfully' });
  } catch (err) {
    console.error('Error deleting checklist:', err);
    res.status(500).json({ error: err.message });
  }
});

// Run periodic HSE overdue check on startup & every 15 minutes
checkAndGenerateHsePeriodicityNotifications();
const hsePeriodicityInterval = setInterval(checkAndGenerateHsePeriodicityNotifications, 15 * 60 * 1000);
if (hsePeriodicityInterval.unref) hsePeriodicityInterval.unref();

router.checkAndGenerateHsePeriodicityNotifications = checkAndGenerateHsePeriodicityNotifications;
router.HSE_CHECKLIST_CATALOG = HSE_CHECKLIST_CATALOG;

module.exports = router;
