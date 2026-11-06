# CamDuct KNND — Full Stack Software Engineering Documentation
## Enterprise Industrial Operations, Project Planning, Procurement, Machine Maintenance & Financial Ledger ERP System

---

## 📑 Document Control & Metadata

| Specification | Details |
|---|---|
| **System Name** | CamDuct KNND Enterprise Operations & Inventory Management Platform |
| **System Codebase** | `CamDuct_KNND` |
| **Release Version** | `2.4.0-PROD` |
| **Classification** | Full-Stack Engineering & Technical Architecture Manual |
| **Target Audience** | Senior Full-Stack Engineers, Software Architects, DevOps & Technical Leads |
| **Runtime Environment** | Node.js (LTS v18+ / v20+ / v24+) on Windows Server & Linux (POSIX) |
| **Frontend Stack** | Modular ES6+ JavaScript, Vanilla HTML5, CSS3 Glassmorphism Architecture |
| **Backend Stack** | Node.js, Express.js REST API, SQLite-Compatible In-Memory Query AST Engine, Atomic JSON Persistence |
| **Deployment Port** | Self-healing dynamic bind at `http://localhost:5001` (with rogue process auto-recovery) |

---

## 📑 Table of Contents

1. [Executive Architecture Summary](#1-executive-architecture-summary)
2. [High-Level System Architecture (HLD)](#2-high-level-system-architecture-hld)
   - 2.1 [Two-Tier Authentication Perimeter](#21-two-tier-authentication-perimeter)
   - 2.2 [Multi-Branch Physical Isolation Architecture](#22-multi-branch-physical-isolation-architecture)
   - 2.3 [Dynamic Power & Authority Delegation Engine](#23-dynamic-power--authority-delegation-engine)
3. [Frontend Architecture & Client-Side Engineering](#3-frontend-architecture--client-side-engineering)
   - 3.1 [Zero-Framework Modular SPA/MPA Hybrid Design](#31-zero-framework-modular-spampa-hybrid-design)
   - 3.2 [Client State Management & Session Lifecycle](#32-client-state-management--session-lifecycle)
   - 3.3 [Synchronized Dual-Scroller Engine (`initDualScrollSync`)](#33-synchronized-dual-scroller-engine-initdualscrollsync)
   - 3.4 [In-Browser SheetJS Document & CAD Duct Parser](#34-in-browser-sheetjs-document--cad-duct-parser)
   - 3.5 [Standardized Enterprise Pagination Widget](#35-standardized-enterprise-pagination-widget)
   - 3.6 [Dynamic Filter Dropdown Engine & Floor Accordion Mechanics](#36-dynamic-filter-dropdown-engine--floor-accordion-mechanics)
4. [Backend Architecture & Server-Side Engineering](#4-backend-architecture--server-side-engineering)
   - 4.1 [Express REST Service Pipeline & Modular Routing](#41-express-rest-service-pipeline--modular-routing)
   - 4.2 [Self-Healing Dynamic Port Discovery & Process Guard](#42-self-healing-dynamic-port-discovery--process-guard)
   - 4.3 [JWT Token Lifecycle & Role Verification Middleware](#43-jwt-token-lifecycle--role-verification-middleware)
   - 4.4 [Multi-Part File Storage Engine (`multer`)](#44-multi-part-file-storage-engine-multer)
5. [Database Architecture & Persistence Engine](#5-database-architecture--persistence-engine)
   - 5.1 [In-Memory SQLite Mock Engine Architecture (`db.js`)](#51-in-memory-sqlite-mock-engine-architecture-dbjs)
   - 5.2 [AST Query Engine Parser & Mutation Dispatcher](#52-ast-query-engine-parser--mutation-dispatcher)
   - 5.3 [Atomic JSON File Storage & Memory Synchronization](#53-atomic-json-file-storage--memory-synchronization)
   - 5.4 [High-Performance Ring Buffer & Database Bounding Safeguard](#54-high-performance-ring-buffer--database-bounding-safeguard)
   - 5.5 [Complete Data Dictionary & Schema Specification](#55-complete-data-dictionary--schema-specification)
6. [Departmental Modules, Workflows & Algorithms](#6-departmental-modules-workflows--algorithms)
   - 6.1 [Planning Department & 48-Hour Auto-Lock Engine](#61-planning-department--48-hour-auto-lock-engine)
   - 6.2 [Purchase & Procurement Department (PO, WO, IGR, BPR)](#62-purchase--procurement-department-po-wo-igr-bpr)
   - 6.3 [Consumption Department & Atomic Material Depletion Engine](#63-consumption-department--atomic-material-depletion-engine)
   - 6.4 [Accounts & Financial Ledger Suite (AP, AR, Billing, Paid, Received, Balance)](#64-accounts--financial-ledger-suite-ap-ar-billing-paid-received-balance)
   - 6.5 [Machine Maintenance Management Suite (Registry, Checklists, Schedules, Work Orders)](#65-machine-maintenance-management-suite)
   - 6.6 [Operation & Administration Department](#66-operation--administration-department)
   - 6.7 [Executive Management Portal & Decision Engine](#67-executive-management-portal--decision-engine)
   - 6.8 [Notifications & Broadcast Engine](#68-notifications--broadcast-engine)
   - 6.9 [Cold-Storage Financial Year Archival Engine](#69-cold-storage-financial-year-archival-engine)
7. [Comprehensive REST API Reference](#7-comprehensive-rest-api-reference)
8. [Security Architecture & Role-Based Access Control (RBAC)](#8-security-architecture--role-based-access-control-rbac)
9. [DevOps, Deployment, Environment & Troubleshooting Manual](#9-devops-deployment-environment--troubleshooting-manual)

---

## 1. Executive Architecture Summary

**CamDuct KNND** is an industrial-grade enterprise resource planning (ERP) and project manufacturing operations platform specifically engineered for industrial HVAC duct fabrication plants.

### Engineering Challenges Solved
1. **Multi-Facility Isolation with Unified Oversight**: The system physically isolates operations across separate manufacturing plants (**Maalur Branch** in Karnataka and **Haryana Branch** in North India) while providing global management visibility to Executive Leadership (`admin`).
2. **Deterministic Manufacturing Lifecycle Tracking**: An end-to-end chain of custody running from architectural drawing upload $\to$ Job Number generation $\to$ raw material procurement $\to$ store ingestion (IGR) $\to$ factory-floor consumption $\to$ preventive machine maintenance $\to$ financial settlement.
3. **Low-Latency, Zero-Dependency Edge Performance**: Eliminates heavyweight client-side web frameworks (e.g., React, Angular, Vue) in favor of high-performance native DOM manipulation, eliminating framework hydration overhead and yielding sub-50ms render times even on low-spec shop-floor industrial terminals.
4. **Self-Healing Infrastructure**: Built-in runtime port clearing and process discovery that prevents `EADDRINUSE` server crash loops during local restarts.

---

## 2. High-Level System Architecture (HLD)

The system is structured as a three-tier decoupled client-server architecture:

```
┌─────────────────────────────────────────────────────────────────────────────────┐
│                          PRESENTATION LAYER (CLIENT)                            │
│                                                                                 │
│  ┌───────────────────────┐  ┌────────────────────────┐  ┌────────────────────┐  │
│  │  Tier-1 Gate Firewall │  │ Tier-2 Role Portal     │  │ Department Apps    │  │
│  │  (public/index.html)  │  │ (public/portal.html)   │  │ (planning, purchase│  │
│  └───────────┬───────────┘  └───────────┬────────────┘  │  accounts, etc.)   │  │
│              │                          │               └─────────┬──────────┘  │
│              └──────────────────────────┼─────────────────────────┘             │
│                                         │ Native Fetch API / FormData           │
└─────────────────────────────────────────┼───────────────────────────────────────┘
                                          │ HTTP 1.1 / JSON / REST
┌─────────────────────────────────────────▼───────────────────────────────────────┐
│                       APPLICATION & API LAYER (NODE.JS)                         │
│                                                                                 │
│   ┌─────────────────────────────────────────────────────────────────────────┐   │
│   │                      Express Server (server/app.js)                     │   │
│   │   - Netstat Rogue Process Killer on EADDRINUSE                          │   │
│   │   - Static Asset Dispatcher (/public, /vendor/xlsx)                     │   │
│   │   - Global CORS & JSON / URL-Encoded Parsers                            │   │
│   └────────────────────────────────────┬────────────────────────────────────┘   │
│                                        │                                        │
│   ┌────────────────────────────────────▼────────────────────────────────────┐   │
│   │                    Authentication & Guard Pipeline                      │   │
│   │   - server/middleware/auth.js: JWT Verification (Bearer / Query Token)  │   │
│   │   - Dynamic Authority Delegation Escalator (req.user.hasAdminPower)     │   │
│   └────────────────────────────────────┬────────────────────────────────────┘   │
│                                        │                                        │
│   ┌────────────────────────────────────▼────────────────────────────────────┐   │
│   │                         Route Controllers                               │   │
│   │   - /api/auth                (auth.js)                                  │   │
│   │   - /api/planning            (planning.js)                              │   │
│   │   - /api/purchase            (purchase.js)                              │   │
│   │   - /api/consumption         (consumption.js)                           │   │
│   │   - /api/accounts            (accounts.js)                              │   │
│   │   - /api/machine-maintenance (machine_maintenance.js)                   │   │
│   │   - /api/maintenance         (maintenance.js)                           │   │
│   │   - /api/users               (users.js)                                 │   │
│   │   - /api/dispatch            (dispatch.js)                              │   │
│   │   - /api/archive             (archive.js)                               │   │
│   └────────────────────────────────────┬────────────────────────────────────┘   │
│                                        │                                        │
│   ┌────────────────────────────────────▼────────────────────────────────────┐   │
│   │                         Business Domain Engines                         │   │
│   │   - server/utils/tallyParser.js (Tally Sheet Ingestion)                 │   │
│   │   - server/utils/payableStatementGenerator.js (Payable Excel Generator) │   │
│   │   - server/utils/outstandingStatementGenerator.js (Tally Outstanding)   │   │
│   │   - server/utils/financialYear.js (FY Archiving & Partitioning)         │   │
│   └────────────────────────────────────┬────────────────────────────────────┘   │
└────────────────────────────────────────┼────────────────────────────────────────┘
                                         │ Synchronous Memory Calls / AST Queries
┌────────────────────────────────────────▼────────────────────────────────────────┐
│                        DATA PERSISTENCE LAYER (DB.JS)                           │
│                                                                                 │
│   ┌─────────────────────────────────────────────────────────────────────────┐   │
│   │                    SQLite Mock Query Engine (server/db.js)              │   │
│   │   - db.prepare(sql).get() / all() / run() AST Query Parser              │   │
│   │   - In-Memory Collection Storage (db.data.*)                            │   │
│   │   - Ring-Buffer Notification Pruner (Bounded Max 300)                   │   │
│   └────────────────────────────────────┬────────────────────────────────────┘   │
│                                        │ fs.writeFileSync(Atomic JSON)          │
│   ┌────────────────────────────────────▼────────────────────────────────────┐   │
│   │                       Atomic Disk Storage (data.json)                   │   │
│   │   - Single Source of Truth Document: server/data.json                   │   │
│   │   - Binary / CAD / Excel Upload Store: server/uploads/*                 │   │
│   └─────────────────────────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────────────────────────┘
```

---

### 2.1 Two-Tier Authentication Perimeter

The platform implements a **defense-in-depth two-tier authentication architecture**:

```mermaid
sequenceDiagram
    autonumber
    actor Client as 👤 Operator Browser
    participant GateUI as 🚪 Gate UI (index.html)
    participant PortalUI as 🔐 Portal UI (portal.html)
    participant AuthAPI as ⚙️ Express Auth API (/api/auth)
    participant JWT as 🔑 JWT Engine
    participant TargetApp as 🏢 Department App (planning.html, etc.)

    Note over Client,GateUI: TIER 1: External Firewall Perimeter
    Client->>GateUI: Enters Gate Credentials (camduct / camduct@2024)
    GateUI->>AuthAPI: POST /api/auth/gate { username, password }
    AuthAPI->>JWT: Sign Token { role: 'gate', type: 'gate_token' } (12h TTL)
    JWT-->>AuthAPI: Return gateToken
    AuthAPI-->>GateUI: 200 OK + { gateToken }
    GateUI->>PortalUI: Save gateToken in sessionStorage & Redirect

    Note over Client,PortalUI: TIER 2: Department Role Authentication
    Client->>PortalUI: Enters Role Credentials (e.g. plan_maalur / plan@24)
    PortalUI->>AuthAPI: POST /api/auth/login { username, password } (Headers: Bearer gateToken)
    AuthAPI->>AuthAPI: Validate gateToken
    AuthAPI->>AuthAPI: Validate user hash with bcryptjs
    AuthAPI->>JWT: Sign Token { id, username, role, branch } (12h TTL)
    JWT-->>AuthAPI: Return authToken
    AuthAPI-->>PortalUI: 200 OK + { token, user: { role, branch, ... } }
    PortalUI->>TargetApp: Save authToken in localStorage/sessionStorage & Redirect
    TargetApp->>AuthAPI: GET /api/auth/me (Headers: Bearer authToken)
    AuthAPI-->>TargetApp: Return user context & permissions
```

1. **Tier-1 (Gate Firewall)**: Protects the system perimeter. Any attempt to reach application endpoints without a valid gate token is rejected with `401 Unauthorized`.
2. **Tier-2 (Role Authentication)**: Validates role identity, branch jurisdiction, and active power delegation, generating a cryptographically signed HMAC-SHA256 JWT containing `{ id, username, role, branch, iat, exp }`.

---

### 2.2 Multi-Branch Physical Isolation Architecture

CamDuct operates two distinct manufacturing facilities:
- **Maalur Branch (`maalur`)**: Heavy duct fabrication, plasma cutting, longitudinal seam forming, and primary raw material storage in Karnataka.
- **Haryana Branch (`haryana`)**: Regional fabrication plant servicing North Indian infrastructure projects.

#### Isolation Guarantees:
- **Database Level**: Projects, purchase orders, material inventories, consumption logs, accounts ledgers, machine maintenance registers, and notification queues carry an immutable `branch` string property (`maalur` or `haryana`).
- **Query Level**: All departmental queries filter explicitly by `branch = req.user.branch`.
- **Global Elevation**: Executive accounts (`admin`) have global jurisdiction (`branch = 'all'`), permitting aggregate cross-plant audits and plant switching via dynamic UI branch pickers.

---

### 2.3 Dynamic Power & Authority Delegation Engine

To facilitate executive travel and seamless operational continuity, the platform features a **Dynamic Power Delegation Subsystem** in `server/middleware/auth.js` and `server/routes/users.js`:

```mermaid
stateDiagram-v2
    [*] --> StandardRole: Manager Logs In
    StandardRole --> ElevatedAdmin: Admin Delegates Power (POST /api/users/delegate-admin)
    ElevatedAdmin --> StandardRole: Admin Revokes Power (POST /api/users/revoke-admin)
    ElevatedAdmin --> StandardRole: Server Restart (Auto-Revoked on Cold Boot)
```

1. **Delegation Mechanism**: When `admin` delegates power to a specific Branch Manager, a state record is written to `db.data.admin_authority = { manager_id, manager_name, granted_at, branch }`.
2. **Dynamic Request Elevation**: In `server/middleware/auth.js`, every incoming request dynamically checks `db.data.admin_authority`. If `authority.manager_id == req.user.id`, the middleware mutates the runtime request context:
   ```javascript
   req.user.hasAdminPower = true;
   req.user.role = 'admin'; // Temporarily elevates role to admin
   ```
3. **Safety Guard (Ephemeral by Design)**: In `server/db.js`, on server startup:
   ```javascript
   data.admin_authority = null;
   saveData();
   ```
   Authority delegation is strictly session-bound and does not persist across server restarts, preventing accidental permanent privilege escalation.

---

## 3. Frontend Architecture & Client-Side Engineering

### 3.1 Zero-Framework Modular SPA/MPA Hybrid Design

The client layer is built using a **Multi-Page Application (MPA)** architecture with **Single-Page Application (SPA)** interactivity within each department:

- **Core Pages**:
  - `public/index.html`: Gate authentication barrier.
  - `public/portal.html`: Department credentials dispatcher.
  - `public/admin-dashboard.html`: Executive 5-row control grid.
  - `public/manager-dashboard.html`: Branch Manager 4-row operational grid.
  - `public/dept-dashboard.html`: Departmental hub grid.
  - `public/planning.html`: Engineering drawing viewer and location lock manager.
  - `public/purchase.html`: Procurement, PO/WO issuance, IGR receipts, and BPR ledger.
  - `public/consumption.html`: Raw material depletion ledger.
  - `public/accounts.html`: Financial suite (AP/AR/Billing/Paid/Received/Balance).
  - `public/machine-maintenance.html`: 65-machine preventive/breakdown maintenance suite.

---

### 3.2 Client State Management & Session Lifecycle

The client manages session state through `public/js/auth.js`:
- `sessionStorage.getItem('gateToken')`: Persists Tier-1 gate authentication.
- `localStorage.getItem('token')` / `sessionStorage.getItem('token')`: Persists Tier-2 JWT.
- `localStorage.getItem('user')`: Serialized JSON holding `{ id, username, role, branch, full_name }`.
- `apiFetch(url, options)`: Global wrapper around `window.fetch` that automatically attaches `Authorization: Bearer <token>`, handles HTTP 401 token expirations, and redirects users to `portal.html` if the session is invalidated.

---

### 3.3 Synchronized Dual-Scroller Engine (`initDualScrollSync`)

Wide data tables (Purchase PO/WO/IGR/BPR, Consumption, Accounts, and Machine Register) frequently exceed 15–20 columns. To eliminate tedious vertical scrolling to reach horizontal scrollbars, the application implements a custom **Synchronized Dual-Scroller Engine** in `public/js/base.js` / department scripts:

```
┌────────────────────────────────────────────────────────────────────────┐
│ [◀] ══════════════════════════ [   THUMB   ] ═════════════════════ [▶] │ (Top Scroller)
├────────────────────────────────────────────────────────────────────────┤
│ Tag No │ Machine Name │ Make │ Department │ Location │ Status │ ...   │
├────────┼──────────────┼──────┼────────────┼──────────┼────────┼───────┤
│ SLM-01 │ STARTER LINE │ FORM │ Production │ Main Bay │ Active │ ...   │
├────────────────────────────────────────────────────────────────────────┤
│ [◀] ══════════════════════════ [   THUMB   ] ═════════════════════ [▶] │ (Bottom Scroller)
└────────────────────────────────────────────────────────────────────────┘
```

#### Technical Implementation Details:
```javascript
function initDualScrollSync(containerId, topScrollerId, topTrackId) {
  const container = document.getElementById(containerId);
  const topScroller = document.getElementById(topScrollerId);
  const topTrack = document.getElementById(topTrackId);
  if (!container || !topScroller || !topTrack) return;

  function syncWidths() {
    topTrack.style.width = container.scrollWidth + 'px';
  }

  let isSyncingTop = false;
  let isSyncingContainer = false;

  topScroller.addEventListener('scroll', () => {
    if (!isSyncingTop) {
      isSyncingContainer = true;
      container.scrollLeft = topScroller.scrollLeft;
    }
    isSyncingTop = false;
  });

  container.addEventListener('scroll', () => {
    if (!isSyncingContainer) {
      isSyncingTop = true;
      topScroller.scrollLeft = container.scrollLeft;
    }
    isSyncingContainer = false;
  });

  new ResizeObserver(syncWidths).observe(container);
  syncWidths();
}
```
- **Loop Prevention**: Mutually exclusive boolean flags (`isSyncingTop`, `isSyncingContainer`) prevent infinite feedback loops during scroll event propagation.
- **Dynamic Resize Observation**: `ResizeObserver` monitors changes in table width (such as column toggling or data pagination) and synchronizes the top dummy track's scroll width in real-time.

---

### 3.4 In-Browser SheetJS Document & CAD Duct Parser

In `public/js/planning.js`, drawings and area calculation sheets uploaded as `.xlsx`, `.xls`, or `.pdf` are rendered directly in the browser using SheetJS (`xlsx.full.min.js`):

```mermaid
flowchart TD
    Upload[📁 Upload Area List / Drawing] --> Server[Server Storage /server/uploads]
    Server --> Fetch[Client Fetches ArrayBuffer]
    Fetch --> SheetJS[SheetJS: XLSX.read binary]
    SheetJS --> Tabs[Extract SheetNames -> Render Multi-Tab UI]
    Tabs --> Render[Convert Active Sheet to HTML Table]
    Render --> DuctSearch{🔢 Duct No Search Filter}
    DuctSearch --> Highlight[Highlight & Filter Matching Rows]
    Render --> ZoomEngine[🔍 Zoom Engine: 30% to 250% Transform]
```

- **Interactive Multi-Sheet Navigation**: Generates tab buttons for each worksheet in multi-tab workbooks.
- **Duct Number Regex Filtering**: Scans row cells using alphanumeric normalization to isolate specific ducts without full-page reloads.
- **Affine Transform Zoom Engine**: Applies CSS `transform: scale(zoomFactor)` and `transform-origin: top left` with coordinate auto-centering and **Fit Width** calculation.

---

### 3.5 Standardized Enterprise Pagination Widget

All departmental tables feature an identical, high-density enterprise pagination widget rendered via `renderGenericPagination()`:

```
┌─────────────────────────────────────────────────────────────┐
│ Showing 1–50 of 255 items                   [◀] 1 2 3 [▶]   │
└─────────────────────────────────────────────────────────────┘
```

#### Pagination Design Rules:
1. **Fixed Page Size**: Standardized at 50 records per page (`ACCOUNTS_PAGE_SIZE = 50`).
2. **Global Row Indices**: Serial numbers continue seamlessly across pages:
   $$\text{Row SI} = (\text{Current Page} - 1) \times \text{Page Size} + \text{Local Index} + 1$$
3. **Dual Placement**: Rendered synchronously at both top and bottom of table views.
4. **State Preservation**: Resets to Page 1 on filter modification, but preserves page location during data updates.

---

### 3.6 Dynamic Filter Dropdown Engine & Floor Accordion Mechanics

- **Floor Accordion Engine (`planning.js`)**: Within a single Job Number, multiple floors (Ground Floor, 1st Floor, Basement, Roof) each contain distinct duct specifications and drawings. Independent expand/collapse toggle arrows (`▶ / ▼`) manage visibility per floor, avoiding massive DOM layout recalculation spikes.
- **Dynamic Searchable Dropdown Engine (`machine-maintenance.js`)**: Transforms select elements into searchable combos. When a user inputs a custom machine make during registration, the engine dynamically incorporates the new make into the global filter index without page reloads.

---

## 4. Backend Architecture & Server-Side Engineering

### 4.1 Express REST Service Pipeline & Modular Routing

The server entry point is `server/app.js`. It configures standard Express middlewares and mounts modular route controllers:

```javascript
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

app.use('/api/auth',                require('./routes/auth'));
app.use('/api/planning',            require('./routes/planning'));
app.use('/api/users',               require('./routes/users'));
app.use('/api/purchase',            require('./routes/purchase'));
app.use('/api/consumption',         require('./routes/consumption'));
app.use('/api/accounts',            require('./routes/accounts'));
app.use('/api/maintenance',         require('./routes/maintenance'));
app.use('/api/machine-maintenance', require('./routes/machine_maintenance'));
app.use('/api/dispatch',            require('./routes/dispatch'));
app.use('/api/archive',             require('./routes/archive'));
```

---

### 4.2 Self-Healing Dynamic Port Discovery & Process Guard

During rapid local iterations or system restarts, Node.js processes can be orphaned, holding TCP port `5001` open and preventing subsequent server launches (`EADDRINUSE`).

`server/app.js` incorporates an automated self-healing port clearance routine:

```javascript
function killProcessOnPort(port) {
  try {
    if (process.platform === 'win32') {
      const out = execSync('netstat -ano').toString();
      const lines = out.split('\n');
      const pids = new Set();
      lines.forEach(line => {
        if (line.includes(`:${port}`) && (line.includes('LISTENING') || line.includes('ESTABLISHED'))) {
          const parts = line.trim().split(/\s+/);
          const pid = parts[parts.length - 1];
          if (pid && !isNaN(pid) && pid !== '0' && pid !== String(process.pid)) {
            pids.add(pid);
          }
        }
      });
      pids.forEach(pid => {
        try {
          execSync(`taskkill /F /PID ${pid}`);
          console.log(`⚡ Automatically freed existing server process (PID ${pid}) on port ${port}.`);
        } catch (e) {}
      });
    } else {
      execSync(`lsof -t -i:${port} | xargs kill -9 2>/dev/null || true`);
    }
  } catch (e) {}
}
```
If an `EADDRINUSE` error event is trapped, the server enters a retry backoff loop (up to 5 attempts), kills the rogue process, and rebinds cleanly.

---

### 4.3 JWT Token Lifecycle & Role Verification Middleware

Located at `server/middleware/auth.js`:
- Evaluates token from `Authorization: Bearer <token>` or `?token=<token>`.
- Decodes signature using `JWT_SECRET`.
- Validates token age against 12-hour maximum stateful validity.
- Dynamically checks `db.data.admin_authority` to elevate managers during delegated sessions.

---

### 4.4 Multi-Part File Storage Engine (`multer`)

All binary and document uploads (engineering drawings, CAD area calculations, signed delivery challans, and Tally accounting registers) are processed via `multer`:
- Files are saved to `server/uploads/`.
- File naming strategy: `${timestamp}_${category}_${sanitizedFilename}` to prevent path collisions and directory traversal attacks.
- Supported file types: `.pdf`, `.xls`, `.xlsx`, `.csv`, `.png`, `.jpg`, `.dwg`.

---

## 5. Database Architecture & Persistence Engine

### 5.1 In-Memory SQLite Mock Engine Architecture (`db.js`)

`server/db.js` implements a zero-dependency, ultra-fast in-memory database engine providing a prepared-statement syntax identical to `better-sqlite3`:

```javascript
const db = {
  prepare(sql) {
    const cleanSql = sql.replace(/\s+/g, ' ').trim();
    return {
      get(...args)  { return executeQuery(cleanSql, args)[0] || undefined; },
      all(...args)  { return executeQuery(cleanSql, args); },
      run(...args)  { return executeMutation(cleanSql, args); }
    };
  }
};
```

---

### 5.2 AST Query Engine Parser & Mutation Dispatcher

The query execution functions (`executeQuery` and `executeMutation`) parse SQL statements through pattern matching:
- **`SELECT` Queries**: Extract target tables, apply parameter substitutions (`?`), and filter arrays in memory using JavaScript predicate functions.
- **`INSERT` Mutations**: Auto-increment IDs via `db.data.autoInc[table]++`, append records to the target array, and trigger an atomic persistence flush (`saveData()`).
- **`UPDATE` / `DELETE` Mutations**: Locate items by primary key, apply updates, and invoke `saveData()`.

---

### 5.3 Atomic JSON File Storage & Memory Synchronization

All application collections are stored in a single JSON document at `server/data.json`:
- **Read Strategy**: On server initialization, `fs.readFileSync(DATA_FILE, 'utf-8')` parses `data.json` into memory (`data = JSON.parse(raw)`).
- **Write Strategy**: Whenever a mutation occurs:
  ```javascript
  function saveData() {
    if (Array.isArray(data.notifications) && data.notifications.length > 300) {
      data.notifications = data.notifications.slice(-300);
    }
    fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), 'utf-8');
  }
  ```

---

### 5.4 High-Performance Ring Buffer & Database Bounding Safeguard

#### Problem Statement:
Automated notification routines (payment reminders, project approvals, edit requests) generate substantial event streams. Left unconstrained, `data.json` ballooned to **68 MB (97,000+ records)**, causing GitHub file-size limit warnings and slow I/O.

#### Solution:
`server/db.js` enforces a strict **ring-buffer bound** in `saveData()`:
1. `data.notifications` is bounded to the **most recent 300 entries** (`data.notifications.slice(-300)`).
2. Background interval (`autoCleanupNotifications()`) runs every 60 seconds to purge expired notifications (`expires_at < now`).
3. **Result**: `data.json` size was reduced from **68 MB to 0.81 MB**, ensuring sub-second git operations and instant memory serialization.

---

### 5.5 Complete Data Dictionary & Schema Specification

The `server/data.json` file contains 16 primary entity collections:

| Collection Key | Entity Description | Primary Key | Key Attributes |
|---|---|---|---|
| `users` | System staff accounts | `id` (int) | `username`, `password` (bcrypt), `role`, `branch`, `full_name`, `plain_password` |
| `projects` | Planning manufacturing orders | `id` (int) | `job_no`, `project_name`, `client_name`, `branch`, `status`, `floors` (array), `location_unlocked_at` |
| `purchase_po` | Vendor Purchase Orders | `id` (int) | `po_no`, `supplier`, `date`, `month`, `branch`, `total`, `items` (array), `payment_terms`, `advance_amount` |
| `purchase_wo` | Contractor Work Orders | `id` (int) | `wo_no`, `contractor`, `date`, `month`, `branch`, `total`, `description`, `rate` |
| `purchase_igr` | Inward Goods Receipts | `id` (int) | `igr_no`, `po_no`, `supplier_name`, `date`, `month`, `invoice_no_date`, `invoice_value`, `items` (array) |
| `purchase_bpr` | Bill Processing Registers | `id` (int) | `bpr_no`, `po_no`, `igr_no`, `supplier`, `invoice_no`, `date`, `month`, `net_payable` |
| `purchase_materials` | Branch Store Catalogs | Hierarchical | `maalur`: `{ raw_materials, consumable_items, electric_materials, tools }`, `haryana`: `{ ... }` |
| `consumption_entries` | Stock deduction ledger | `id` (int) | `date`, `job_no`, `branch`, `category`, `item_name`, `consumed_qty`, `unit`, `logged_by` |
| `accounts_payable` | Supplier unpaid liabilities | `id` (int) | `ref_no`, `supplier_name`, `date`, `month`, `year`, `opening_amount`, `pending_amount`, `due_days`, `status` |
| `accounts_receivable` | Client open invoices | `id` (int) | `ref_no`, `customer_name`, `date`, `month`, `year`, `opening_amount`, `pending_amount`, `status` |
| `accounts_billing` | Tally Sales Register entries | `id` (int) | `date`, `month`, `invoice_no`, `party_name`, `product`, `raw_material`, `qty`, `price`, `total` |
| `accounts_paid` | Supplier disbursements | `id` (int) | `date`, `month`, `voucher_no`, `party_name`, `amount`, `payment_mode`, `bank_account` |
| `accounts_received` | Client collection receipts | `id` (int) | `date`, `month`, `voucher_no`, `party_name`, `amount`, `payment_mode`, `bank_account` |
| `machines` | Factory machine catalog | `id` (int) | `tag_number`, `machine_name`, `make`, `department`, `location`, `status`, `maint_spent` |
| `maintenance_records` | Inspection & repair history | `id` (int) | `machine_id`, `tag_number`, `type` (`inspection`/`repair`), `date`, `checkpoints` (array), `technician` |
| `notifications` | System alerts & broadcasts | `id` (int) | `sender_name`, `target_user_name`, `role`, `branch`, `message`, `validity`, `created_at` |

---

## 6. Departmental Modules, Workflows & Algorithms

### 6.1 Planning Department & 48-Hour Auto-Lock Engine

```mermaid
stateDiagram-v2
    [*] --> Created: Project Created by Planning Dept
    Created --> Editable: Initial 48-Hour Window Active
    Editable --> Locked: 48 Hours Elapsed (System Lock)
    Locked --> UnlockRequested: Planning Requests Unlock (POST /request-location-edit)
    UnlockRequested --> Editable: Admin / Mgr / Accounts Unlocks (POST /unlock-location)
    Editable --> Finalized: Admin Approves Project (PATCH /review)
```

#### 48-Hour Lock Algorithm (`server/routes/planning.js`):
1. **Creation**: When a location is added, `location_created_at = new Date().toISOString()` and `location_unlocked_at = null`.
2. **Lock Window Evaluation**:
   $$\text{Base Timestamp} = \text{location\_unlocked\_at} \;\;\|\;\; \text{location\_created\_at}$$
   $$\Delta t = \text{Now} - \text{Base Timestamp}$$
   - If $\Delta t \le 48 \text{ hours}$ (172,800,000 ms): Status is `Editable`. Client shows green badge `✏️ Editable`.
   - If $\Delta t > 48 \text{ hours}$: Status is `Locked`. Client shows red badge `🔒 Locked`, hides form inputs, and renders `Request for Edit` button.
3. **Unlock Authorization**: Upon approval by Admin, Manager, or Accounts, `location_unlocked_at = new Date().toISOString()`, granting a fresh 48-hour editing window.

---

### 6.2 Purchase & Procurement Department (PO, WO, IGR, BPR)

The procurement suite coordinates the acquisition of raw sheet metal (GI coils, SS coils), insulation materials, and contractor labor:

```mermaid
flowchart LR
    PO[1. Purchase Order PO] --> IGR[2. Inward Goods Receipt IGR]
    IGR --> BPR[3. Bill Processing Register BPR]
    BPR --> AP[4. Accounts Payable AP]

    WO[1b. Work Order WO - Contractor] --> AP
```

- **Purchase Order (PO)**: Generates vendor POs with itemized quantities, rates, GST modes (IGST vs CGST/SGST), and advance payment terms.
- **Work Order (WO)**: Issues contractor fabrication orders. Descriptions are clamped to 2 lines via CSS with client-side **"Read More" / "Read Less"** toggles.
- **Inward Goods Receipt (IGR)**: Physical store receiving. Automatically calculates `ordered_qty` vs `received_qty` and determines pending balances.
- **Bill Processing Register (BPR)**: Accounting verification matching vendor invoice value against physical inward receipt before dispatching to Accounts Payable.

---

### 6.3 Consumption Department & Atomic Material Depletion Engine

Factory floor foremen record sheet metal and consumable usage against specific projects:
- **Inventory Depletion Formula**:
  $$\text{New Stock Qty} = \text{Current Stock Qty} - \text{Consumed Qty}$$
- **Safety Threshold Alerts**: If $\text{New Stock Qty} \le \text{Minimum Threshold}$, a high-priority notification is dispatched to the Purchase Department.
- **Lockable Action Column**: Feature toggle (`▶ / ◀`) collapses the actions column to prioritize ledger visibility on narrow displays.

---

### 6.4 Accounts & Financial Ledger Suite

The Accounts department comprises 6 sub-modules, Tally sheet ingestion, and financial statements:

```mermaid
graph TD
    subgraph AccountsSuite [💼 Accounts Department Suite]
        AP[1. Accounts Payable AP]
        AR[2. Accounts Receivable AR]
        BILL[3. Tally Sales Register]
        PAID[4. Amount Paid Ledger]
        REC[5. Amount Received Ledger]
        BAL[6. Balance Reconciliation]
    end

    PO_IGR[(Purchase PO & IGR)] --> AP
    TallyExcel[(Tally Excel Ingestion)] --> BILL
    AP --> BAL
    PAID --> BAL
    AR --> BAL
    REC --> BAL
```

#### The Carry-Forward Non-Cumulative Payables Algorithm
A critical requirement of industrial accounting:
> *"Unpaid payables must continue forward into subsequent months until paid, but each bill/IGR must remain its own distinct separate line item—amounts must never be added together or made cumulative."*

#### Mathematical Period Calculation:
Given target filter parameters ($\text{TargetMonth } tm, \text{TargetYear } ty$):
$$\text{Target Period Key} = ty \times 12 + tm$$
$$\text{Item Period Key} = \text{ItemYear} \times 12 + \text{ItemMonth}$$

#### Filter Rule Evaluation (`filterPayableList` in `server/routes/accounts.js`):
1. **Case 1: Item Period > Target Period**:
   The bill was invoiced in a future month relative to the active view $\to$ **Exclude** (`return false`).
2. **Case 2: Item Period == Target Period**:
   The bill originated in this exact month $\to$ **Include** (`is_carried_forward = false`, `return true`).
3. **Case 3: Item Period < Target Period**:
   The bill originated in an earlier month:
   - If $\text{Pending Amount} > 0$ and $\text{Status} \notin \{\text{"Complete Payment"}, \text{"Settled"}\}$:
     $\to$ **Include as separate row** (`is_carried_forward = true`, `origin_month = item.month`, `return true`).
   - If bill is fully settled:
     $\to$ **Exclude** (`return false`).
4. **Strict Non-Cumulative Guarantee**:
   - Subtotal rows (`REF-*` summaries from earlier imports) are filtered out via `ref.startsWith('REF-') && !po_no && !igr_id`.
   - Raw bills are deduplicated by `cleanRef | cleanSup | cleanDate | cleanAmt`.
   - Separate IGRs for the same supplier across different dates remain distinct line items with their own individual invoice amounts.

---

### 6.5 Machine Maintenance Management Suite

The Machine Maintenance module oversees **65 industrial manufacturing machines**:

```mermaid
graph TD
    MR[1. Machine Register - 65 Machines] --> INSP[2. Technical Checklists]
    SCH[3. Preventive Schedules] --> INSP
    BRK[4. Breakdown Work Orders] --> ASSIGN[Admin Assigns Tech]
    ASSIGN --> FIX[Maintenance Repairs & Fixes]
    FIX --> MR
    SP[5. Spare Parts Catalog] --> FIX
    SP --> PO[Order Spares -> Purchase Dept]
```

#### 1. Machine Asset Registry (65 Machines):
- Pre-populated with factory machines: Spiral Duct Formers, CNC Plasma Cutters, Hydraulic Folders, Lockformers, Spot Welders.
- Fields: Tag Number (e.g. `SLM-01`), Machine Name, Make, Bay Location, Serial No, Status (`Operational`, `Under Maintenance`, `Out of Service`), Total Maintenance Spend.

#### 2. Three Technical Inspection Domains (27 Checkpoints):
1. **Mechanical Domain (12 checks)**: Cleaning, screw tightness, stroke, belt condition, greasing, oil level, lubrication, coolers, plasma cutting, welding, joint status, heater status.
   - *Pneumatics (4 checks)*: Air pressure, filter cleaning, oil refilling, valves.
   - *Hydraulics (5 checks)*: Pump health, motor temperature, oil status, oil temperature, leakage.
2. **Electrical Domain (10 checks)**: Motor temperature, relay health, transformer, contactors, switches, sensors, voltage, current, energy consumption, cables.
3. **Electronics Domain (5 checks)**: Servo motor, VFD, display, sensors, encoder.

#### 3. Strict Role-Governed Repair Lifecycles:
- **Breakdown Reporting**: Maintenance Department logs breakdown $\to$ Status becomes `Under Maintenance`.
- **Technician Assignment (Admin Only)**: Only `admin` can assign technicians and set repair target dates.
- **Repair Completion (Maintenance Only)**: Once assigned, Maintenance submits repair details (spares used, hours, technician notes). The system marks the order `Fixed`, restores machine status to `Operational`, and accumulates repair cost into `machine.maint_spent`.

---

### 6.6 Operation & Administration Department

- Account: `opadmin_maalur` / `opadmin@24`.
- Manages operational overheads, logistics facilities, and infrastructure upkeep without interfering with manufacturing machine records.

---

### 6.7 Executive Management Portal & Decision Engine

- **Approval Workflow**: Admin reviews project submissions from Planning (`Approve`, `Revise`, `Reject`).
- **Administrative Delegation**: Grants temporary Admin powers to Branch Managers.
- **Credential Governance**: Master password resets and user account provisioning.

---

### 6.8 Notifications & Broadcast Engine

- **Workflow Notifications**: System-generated alerts on project reviews, breakdowns, and approvals.
- **Broadcast System**: Targeted messaging by role (`admin`, `manager`, `purchase`, etc.) or individual user.
- **Configurable TTL**: Auto-purged after expiration (`1day` to `1year`).

---

### 6.9 Cold-Storage Financial Year Archival Engine

Located in `server/routes/archive.js`:
- Compresses completed projects, closed payables/receivables, and historical registers into a versioned archive package (`CamDuct_Archive_FY_YYYY-YY.zip`).
- Permits cold-storage retrieval and historical ledger auditing without burdening the active database.

---

## 7. Comprehensive REST API Reference

### 🔑 Authentication Services (`/api/auth`)

| Method | Endpoint | Authorization | Request Body / Query | Success Response | Status |
|---|---|---|---|---|---|
| `POST` | `/api/auth/gate` | Public | `{ username, password }` | `{ success: true, token }` | `200` |
| `POST` | `/api/auth/login` | Gate Token | `{ username, password }` | `{ success: true, token, user }` | `200` |
| `GET` | `/api/auth/me` | Bearer Token | None | `{ success: true, user }` | `200` |
| `POST` | `/api/auth/logout`| Bearer Token | None | `{ success: true }` | `200` |

---

### 📐 Planning Services (`/api/planning`)

| Method | Endpoint | Authorization | Parameters | Description |
|---|---|---|---|---|
| `GET` | `/api/planning/next-job-no` | Planning / Admin | `?branch=maalur` | Computes sequential Job No |
| `GET` | `/api/planning/projects` | Authenticated | `?branch=maalur&status=all` | Lists branch projects |
| `POST` | `/api/planning/projects` | Planning / Admin | Multipart `FormData` | Creates project, floors & drawings |
| `PATCH`| `/api/planning/projects/:id/review` | Admin Only | `{ status: 'approved' }` | Approves or requests revision |
| `POST` | `/api/planning/projects/:id/request-location-edit` | Planning | `{ floor_index, reason }` | Queues location unlock request |
| `POST` | `/api/planning/projects/:id/unlock-location` | Admin / Mgr / Accounts | `{ floor_index }` | Grants new 48-hour edit window |

---

### 🛒 Purchase & Procurement Services (`/api/purchase`)

| Method | Endpoint | Authorization | Parameters | Description |
|---|---|---|---|---|
| `GET` | `/api/purchase/po` | Purchase / Admin | `?branch=maalur&month=all` | Retrieves Purchase Orders |
| `POST` | `/api/purchase/po` | Purchase / Admin | `{ po_no, supplier, items, total }` | Creates Purchase Order |
| `GET` | `/api/purchase/wo` | Purchase / Admin | `?branch=maalur&month=all` | Retrieves Work Orders |
| `POST` | `/api/purchase/wo` | Purchase / Admin | `{ wo_no, contractor, description }`| Creates Work Order |
| `GET` | `/api/purchase/igr` | Purchase / Admin | `?branch=maalur&month=all` | Retrieves Inward Goods Receipts |
| `POST` | `/api/purchase/igr` | Purchase / Admin | `{ igr_no, po_no, invoice_value }` | Records Inward Goods Receipt |
| `GET` | `/api/purchase/bpr` | Purchase / Admin | `?branch=maalur&month=all` | Retrieves Bill Processing entries |
| `POST` | `/api/purchase/bpr` | Purchase / Admin | `{ bpr_no, po_no, igr_no, amount }` | Creates Bill Processing entry |

---

### ⚡ Consumption Services (`/api/consumption`)

| Method | Endpoint | Authorization | Parameters | Description |
|---|---|---|---|---|
| `GET` | `/api/consumption/entries` | Consumption / Admin | `?branch=maalur&job_no=...` | Retrieves material deduction log |
| `POST` | `/api/consumption/entry` | Consumption / Admin | `{ date, job_no, items: [...] }` | Atomically deducts warehouse stock |

---

### 💼 Accounts & Financial Ledger Services (`/api/accounts`)

| Method | Endpoint | Authorization | Parameters | Description |
|---|---|---|---|---|
| `GET` | `/api/accounts/payable-data` | Accounts / Admin | `?branch=maalur&month=Nov&year=2026` | Retrieves AP with carry-forward |
| `POST` | `/api/accounts/upload-payable` | Accounts Only | Multipart `tally_file` | Ingests and parses AP Excel sheet |
| `GET` | `/api/accounts/receivable-data` | Accounts / Admin | `?branch=maalur&month=all` | Retrieves open customer receivables |
| `GET` | `/api/accounts/billing-data` | Accounts / Admin | `?branch=maalur&month=all` | Retrieves Tally Sales Register entries |
| `GET` | `/api/accounts/paid-data` | Accounts / Admin | `?branch=maalur&month=all` | Retrieves supplier disbursements |
| `GET` | `/api/accounts/received-data` | Accounts / Admin | `?branch=maalur&month=all` | Retrieves customer collections |
| `GET` | `/api/accounts/balance-data` | Accounts / Admin | `?branch=maalur&type=paid` | Reconciled balance statements |
| `GET` | `/api/accounts/download-report` | Accounts / Admin | `?type=payable&month=Nov` | Generates formatted Excel workbook |

---

### 🛠️ Machine Maintenance Services (`/api/machine-maintenance`)

| Method | Endpoint | Authorization | Parameters | Description |
|---|---|---|---|---|
| `GET` | `/api/machine-maintenance/machines` | Authenticated | `?branch=maalur&make=FORM` | Lists 65 manufacturing machines |
| `POST` | `/api/machine-maintenance/machines` | Maintenance Dept | `{ tag_number, machine_name, make }`| Registers new factory machine |
| `PUT` | `/api/machine-maintenance/machines/:id` | Maintenance Dept | Machine property object | Updates machine metadata / status |
| `GET` | `/api/machine-maintenance/inspections` | Authenticated | `?machine_id=5` | Retrieves inspection history logs |
| `POST` | `/api/machine-maintenance/inspections` | Maintenance Dept | `{ machine_id, checkpoints, readings }`| Submits technical checklist |
| `GET` | `/api/machine-maintenance/schedules` | Authenticated | `?frequency=monthly` | Lists maintenance schedules |
| `POST` | `/api/machine-maintenance/schedules` | Maintenance Dept | `{ machine_id, frequency, due_date }`| Configures maintenance schedule |
| `GET` | `/api/machine-maintenance/work-orders` | Authenticated | `?status=pending` | Lists breakdown work orders |
| `POST` | `/api/machine-maintenance/work-orders` | Maintenance Dept | `{ machine_id, breakdown_details }` | Reports machine breakdown |
| `PUT` | `/api/machine-maintenance/work-orders/:id/assign` | **Admin Only** | `{ technician, priority, due_date }` | Assigns technician to work order |
| `PUT` | `/api/machine-maintenance/work-orders/:id/repair` | Maintenance Dept | `{ repair_details, spares_used, cost }`| Marks work order Fixed & updates spend |
| `GET` | `/api/machine-maintenance/spare-parts` | Authenticated | `?category=mechanical` | Lists maintenance spare parts catalog |

---

## 8. Security Architecture & Role-Based Access Control (RBAC)

### RBAC Permission Matrix

| Department / Role | Gate Access | Planning View/Edit | Purchase PO/WO | Store Depletion | Accounts Ledgers | Maint Entry | Assign Maint WO | Approve Projects |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| `gate` | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| `admin` | ✅ | ✅ / ✅ | ✅ / ✅ | ✅ / ✅ | ✅ / ✅ | ✅ (View) | ✅ **Exclusive** | ✅ **Exclusive** |
| `manager` | ✅ | ✅ / ❌ | ✅ (View) | ✅ (View) | ✅ (View) | ✅ (View) | ❌ | ❌ |
| `planning` | ✅ | ✅ / ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| `purchase` | ✅ | ❌ | ✅ / ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| `consumption` | ✅ | ❌ | ❌ | ✅ / ✅ | ❌ | ❌ | ❌ | ❌ |
| `accounts` | ✅ | ✅ (Unlock) | ❌ | ❌ | ✅ / ✅ | ❌ | ❌ | ❌ |
| `maintainance`| ✅ | ❌ | ❌ | ❌ | ❌ | ✅ / ✅ | ❌ | ❌ |
| `operation_admin`| ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| `security` | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| `ehs` | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |

---

## 9. DevOps, Deployment, Environment & Troubleshooting Manual

### 9.1 Local Development Environment

```bash
# 1. Clone repository
git clone https://github.com/mohithsk05/CamDuct_KNND.git
cd CamDuct_KNND

# 2. Install production dependencies
npm install

# 3. Launch application server (default: http://localhost:5001)
npm start
```

---

### 9.2 Production Deployment Setup

For enterprise production deployments (Windows Server or Ubuntu Linux), manage the process with **PM2**:

```bash
# Install PM2 process manager globally
npm install -g pm2

# Start server under PM2 cluster with automated restart
pm2 start server/app.js --name "camduct-erp" --watch --ignore-watch="server/data.json server/uploads"

# Save PM2 process list for auto-boot
pm2 save
pm2 startup
```

---

### 9.3 Environment Variables Reference

| Variable | Default Value | Purpose |
|---|---|---|
| `PORT` | `5001` | TCP port for Express server listener |
| `JWT_SECRET` | `camduct_knnd_secret_2024` | Cryptographic secret for signing auth tokens |
| `NODE_ENV` | `production` | Runtime mode (`development` / `production`) |

---

### 9.4 Full-Stack Troubleshooting Playbook

#### Scenario A: Port `5001` Conflict (`EADDRINUSE`)
- **Symptom**: Server reports `Port 5001 is currently occupied`.
- **Automated Fix**: `server/app.js` runs `netstat -ano`, identifies the holding PID, executes `taskkill /F /PID <pid>`, and retries binding automatically.
- **Manual Override (PowerShell)**:
  ```powershell
  Get-Process -Id (Get-NetTCPConnection -LocalPort 5001).OwningProcess | Stop-Process -Force
  ```

#### Scenario B: Database File Bloat (`data.json`)
- **Symptom**: Git shows `File server/data.json is larger than 50 MB`.
- **Cause**: Accumulation of historical notification logs.
- **Fix**: The system automatically limits `data.notifications` to the latest 300 entries on every `saveData()` flush. To immediately compact manually:
  ```bash
  node -e "const d=require('./server/db'); d.saveData(); console.log('Compacted successfully');"
  ```

#### Scenario C: Location Accidental Lockout in Planning
- **Symptom**: Planning user cannot edit floor area lists after 48 hours.
- **Fix**: Planning user clicks `🔒 Request for Edit`. Admin, Branch Manager, or Accounts user navigates to the Planning Requests queue and clicks `🔓 Unlock`, granting an immediate new 48-hour edit window.

---

<div align="center">
  <sub><strong>CamDuct KNND Engineering Manual</strong> &bull; Industrial Ducts Manufacturing Platform &bull; Version 2.4.0-PROD</sub>
</div>

