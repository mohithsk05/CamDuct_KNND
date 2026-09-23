const fs = require('fs');
const path = require('path');

const planningCode = fs.readFileSync(path.join(__dirname, '../public/js/planning.js'), 'utf8');

const sampleDbProjects = [
  {"id":2,"job_no":"CD-KNND-26-001","branch":"maalur","customer_name":"KNND","customer_type":"knnd","project_name":"Adwithya","place":"Bangalore","zone":"KA (Karnataka)","location":"Ground Floor","po_quantity":0,"po_items":"[]","drawing_path":"1790137597587_drawing.png","drawing_name":"drawing.png","status":"approved","revise_remark":null,"billing_items":null,"insulation_items":null,"submitted_by":5,"reviewed_by":null,"created_at":"2026-09-23T04:26:37.596Z","updated_at":"2026-09-23T04:26:37.596Z","location_edit_requested":false,"location_unlocked_at":null,"submitted_by_name":"Planning - Maalur","reviewed_by_name":null},
  {"id":1,"job_no":"CD-KNND-26-001","branch":"maalur","customer_name":"KNND","customer_type":"knnd","project_name":"Adwithya","place":"Bangalore","zone":"KA (Karnataka)","location":"7F","po_quantity":1,"po_items":"[{\"product\":\"Box Duct with TDF\",\"qty\":109,\"unit\":\"sqmt\",\"rate\":null}]","drawing_path":"1790075359730_drawing.png","drawing_name":"drawing.png","status":"approved","revise_remark":null,"billing_items":"[{\"product\":\"Box Duct with TDF\",\"qty\":109,\"unit\":\"sqmt\",\"rate\":null,\"material\":\"120gsm 24G\"}]","insulation_items":null,"submitted_by":5,"reviewed_by":null,"created_at":"2026-09-22T11:09:19.744Z","updated_at":"2026-09-22T11:10:39.082Z","area_list_path":"/uploads/1790075439005_Area_sheet.xlsx","area_list_name":"Area_sheet.xlsx","numbering_drawing_path":"/uploads/1790075439006_OTF.xlsx","numbering_drawing_name":"OTF.xlsx","conversion_status":"not_converted","billing_qty":109,"billing_unit":"sqmt","billing_rate":null,"location_edit_requested":false,"location_unlocked_at":null,"submitted_by_name":"Planning - Maalur","reviewed_by_name":null}
];

const elements = {};
function createMockElement(id) {
  return {
    id,
    classList: { add: () => {}, remove: () => {}, contains: () => false },
    style: {},
    addEventListener: () => {},
    querySelector: (sel) => createMockElement(sel),
    querySelectorAll: (sel) => [],
    appendChild: () => {},
    setAttribute: () => {},
    getAttribute: () => null,
    cloneNode: () => createMockElement(id),
    replaceWith: () => {},
    getBoundingClientRect: () => ({ top: 0, bottom: 0, left: 0, right: 0, width: 100, height: 30 }),
    value: '',
    innerHTML: '',
    textContent: '',
    children: [],
    options: [],
  };
}

const document = {
  getElementById: (id) => {
    if (!elements[id]) elements[id] = createMockElement(id);
    return elements[id];
  },
  querySelector: (sel) => createMockElement(sel),
  querySelectorAll: (sel) => [],
  createElement: (tag) => createMockElement(tag),
  addEventListener: () => {},
  body: createMockElement('body')
};

const window = {
  location: { search: '?branch=maalur', href: 'http://localhost:5001/planning.html?branch=maalur' },
  addEventListener: () => {},
  history: { replaceState: () => {} },
};

const sessionStorage = {
  getItem: (k) => null,
  setItem: (k, v) => {},
  removeItem: (k) => {}
};
const localStorage = {
  getItem: (k) => null,
  setItem: (k, v) => {},
  removeItem: (k) => {}
};

function requireAuth() {
  return { id: 5, role: 'planning', branch: 'maalur', full_name: 'Planning - Maalur' };
}
function setupLogout() {}
function populateTopbar() {}
function setupNotifications() {}
function showToast(msg) { console.log('Toast:', msg); }
function capitalize(s) { return s; }
function getToken() { return 'fake_token'; }

async function apiFetch(url) {
  console.log('Mock apiFetch called with:', url);
  return {
    ok: true,
    json: async () => sampleDbProjects
  };
}

const context = {
  document,
  window,
  sessionStorage,
  localStorage,
  requireAuth,
  setupLogout,
  populateTopbar,
  setupNotifications,
  showToast,
  capitalize,
  getToken,
  apiFetch,
  console,
  setTimeout,
  clearTimeout,
  setInterval,
  clearInterval,
  URL,
  URLSearchParams,
  Date,
  Math,
  String,
  Number,
  Array,
  Object,
  Set,
  RegExp,
  JSON
};

const vm = require('vm');
vm.createContext(context);

(async () => {
  try {
    vm.runInContext(planningCode, context);
    console.log('Script loaded.');
    // Let event loop tick for async loadProjects
    await new Promise(r => setTimeout(r, 500));
    console.log('Projects list innerHTML length:', elements['projects-list'] ? elements['projects-list'].innerHTML.length : 0);
    console.log('cnt-all textContent:', elements['cnt-all'] ? elements['cnt-all'].textContent : null);
    console.log('cnt-accepted textContent:', elements['cnt-accepted'] ? elements['cnt-accepted'].textContent : null);
    console.log('cnt-conv-not-converted textContent:', elements['cnt-conv-not-converted'] ? elements['cnt-conv-not-converted'].textContent : null);
    console.log('Rendered projects list preview:', elements['projects-list'].innerHTML.slice(0, 300));
  } catch (err) {
    console.error('Execution failed:', err);
  }
})();
