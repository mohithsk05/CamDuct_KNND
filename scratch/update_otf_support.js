const fs = require('fs');
const path = require('path');

const planningJsPath = path.join(__dirname, '../public/js/planning.js');
const serverPlanningJsPath = path.join(__dirname, '../server/routes/planning.js');
const serverDbJsPath = path.join(__dirname, '../server/db.js');

// 1. Update public/js/planning.js
let planJs = fs.readFileSync(planningJsPath, 'utf8');

// Update 1.1: handleFileSelected - populate s-otf when revising
if (!planJs.includes("document.getElementById('s-otf').value = revisingProject.otf")) {
  planJs = planJs.replace(
    "document.getElementById('s-job-no').readOnly = true;",
    "document.getElementById('s-job-no').readOnly = true;\n    if (document.getElementById('s-otf')) document.getElementById('s-otf').value = revisingProject.otf || '';"
  );
}

// Update 1.2: handleFileSelected - clear s-otf when new project
if (!planJs.includes("document.getElementById('s-otf').value = '';")) {
  planJs = planJs.replace(
    "document.getElementById('s-job-no').readOnly = false;\n    fetchNextJobNo();",
    "document.getElementById('s-job-no').readOnly = false;\n    if (document.getElementById('s-otf')) document.getElementById('s-otf').value = '';\n    fetchNextJobNo();"
  );
}

// Update 1.3: confirmBtn click - read otf and append to formData
if (!planJs.includes("formData.append('otf', otf);")) {
  planJs = planJs.replace(
    "const formData = new FormData();\n        formData.append('job_no', jobNo);",
    "const otf = (document.getElementById('s-otf')?.value || '').trim();\n\n        const formData = new FormData();\n        formData.append('job_no', jobNo);\n        formData.append('otf', otf);"
  );
}

// Update 1.4: confirmBtn click - clear s-otf on reset
if (!planJs.includes("document.getElementById('s-otf').value = '';\n        document.getElementById('s-customer').value")) {
  planJs = planJs.replace(
    "document.getElementById('s-job-no').readOnly = false;\n        document.getElementById('s-customer').value = '';",
    "document.getElementById('s-job-no').readOnly = false;\n        if (document.getElementById('s-otf')) document.getElementById('s-otf').value = '';\n        document.getElementById('s-customer').value = '';"
  );
}

// Update 1.5: projectGroupsMap - set otf
if (!planJs.includes("otf: p.otf || '',")) {
  planJs = planJs.replace(
    "job_no: p.job_no,",
    "job_no: p.job_no,\n        otf: p.otf || '',"
  );
}

// Update 1.6: card header badge for OTF
if (!planJs.includes("group.otf || latestProj.otf")) {
  planJs = planJs.replace(
    "<span style=\"font-family: monospace; font-weight: 700; color: var(--accent); letter-spacing: 0.3px;\">#${escapeHtml(group.job_no)}</span>",
    "<span style=\"font-family: monospace; font-weight: 700; color: var(--accent); letter-spacing: 0.3px;\">#${escapeHtml(group.job_no)}</span>\n          ${(group.otf || latestProj.otf) ? `<span style=\"background:#fff7ed; color:#c2410c; border:1px solid #ffedd5; font-weight:700; padding:2px 8px; border-radius:4px; font-size:0.75rem;\">OTF: ${escapeHtml(group.otf || latestProj.otf)}</span>` : ''}"
  );
}

fs.writeFileSync(planningJsPath, planJs, 'utf8');
console.log('public/js/planning.js updated for OTF!');

// 2. Update server/routes/planning.js
let sPlanJs = fs.readFileSync(serverPlanningJsPath, 'utf8');

if (!sPlanJs.includes("const { job_no, otf,")) {
  sPlanJs = sPlanJs.replace(
    "const { job_no, customer_name,",
    "const { job_no, otf, customer_name,"
  );
}

if (!sPlanJs.includes("INSERT INTO projects (job_no, otf,")) {
  sPlanJs = sPlanJs.replace(
    "INSERT INTO projects (job_no, branch, customer_name, customer_type, project_name, place, zone, location, po_quantity, po_items, drawing_path, drawing_name, status, submitted_by)\n      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    "INSERT INTO projects (job_no, otf, branch, customer_name, customer_type, project_name, place, zone, location, po_quantity, po_items, drawing_path, drawing_name, status, submitted_by)\n      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
  );
  sPlanJs = sPlanJs.replace(
    ".run(\n      job_no,\n      branch.toLowerCase(),",
    ".run(\n      job_no,\n      otf || null,\n      branch.toLowerCase(),"
  );
}

if (!sPlanJs.includes("job_no = ?, otf = ?,")) {
  sPlanJs = sPlanJs.replace(
    "job_no = ?, customer_name = ?, customer_type = ?, project_name = ?,",
    "job_no = ?, otf = ?, customer_name = ?, customer_type = ?, project_name = ?,"
  );
  sPlanJs = sPlanJs.replace(
    ".run(\n    job_no, customer_name,",
    ".run(\n    job_no, otf || null, customer_name,"
  );
}

fs.writeFileSync(serverPlanningJsPath, sPlanJs, 'utf8');
console.log('server/routes/planning.js updated for OTF!');

// 3. Update server/db.js
let dbJs = fs.readFileSync(serverDbJsPath, 'utf8');

if (!dbJs.includes("otf: otf || null,")) {
  // Update INSERT INTO projects
  dbJs = dbJs.replace(
    "let job_no, branch, customer_name,",
    "let job_no, otf, branch, customer_name,"
  );
  dbJs = dbJs.replace(
    "if (args.length === 14) {",
    "if (sql.includes('otf')) {\n      [job_no, otf, branch, customer_name, customer_type, project_name, place, zone, location, po_quantity, po_items, drawing_path, drawing_name, status, submitted_by] = args;\n    } else if (args.length === 14) {"
  );
  dbJs = dbJs.replace(
    "branch: (branch || 'maalur').toLowerCase(),",
    "otf: otf || null,\n      branch: (branch || 'maalur').toLowerCase(),"
  );

  // Update UPDATE projects
  dbJs = dbJs.replace(
    "const [job_no, customer_name, customer_type,",
    "let job_no, otf, customer_name, customer_type;\n    if (sql.includes('otf = ?')) {\n      [job_no, otf, customer_name, customer_type, project_name, place, zone, location, po_quantity, po_items, drawing_path, drawing_name] = args;\n    } else {\n      [job_no, customer_name, customer_type, project_name, place, zone, location, po_quantity, po_items, drawing_path, drawing_name] = args;\n    }"
  );
  dbJs = dbJs.replace(
    "p.job_no = job_no;\n      p.customer_name = customer_name;",
    "p.job_no = job_no;\n      if (otf !== undefined) p.otf = otf;\n      p.customer_name = customer_name;"
  );
}

fs.writeFileSync(serverDbJsPath, dbJs, 'utf8');
console.log('server/db.js updated for OTF!');
