# CamDuct KNND — Enterprise Inventory & Project Operations Management System

> **A comprehensive, multi-branch, role-based enterprise operations platform tailored for HVAC duct manufacturing, project engineering, inventory control, and financial operations.**

---

## 📋 Table of Contents

1. [Executive Summary](#-executive-summary)
2. [Key Highlights & Capabilities](#-key-highlights--capabilities)
3. [System Architecture & Technology Stack](#-system-architecture--technology-stack)
4. [Security & Two-Tier Authentication](#-security--two-tier-authentication)
5. [Roles, Branches & Access Matrix](#-roles-branches--access-matrix)
6. [Departmental Modules & Workflows](#-departmental-modules--workflows)
   - [1. Planning Department](#1-planning-department)
   - [2. Purchase & Procurement Department](#2-purchase--procurement-department)
   - [3. Consumption Department](#3-consumption-department)
   - [4. Accounts & Finance Department](#4-accounts--finance-department)
   - [5. Admin & Management Portal](#5-admin--management-portal)
   - [6. Notifications & Broadcast Alert Engine](#6-notifications--broadcast-alert-engine)
7. [Enterprise Pagination System](#-enterprise-pagination-system)
8. [Database Architecture & Data Persistence](#-database-architecture--data-persistence)
9. [API Route Reference](#-api-route-reference)
10. [Directory Structure](#-directory-structure)
11. [Quick Start & Local Deployment](#-quick-start--local-deployment)
12. [Default System Credentials](#-default-system-credentials)
13. [Maintenance, Backup & Operational Best Practices](#-maintenance-backup--operational-best-practices)

---

## 🏢 Executive Summary

**CamDuct KNND** is a real-time operational ERP and inventory management platform designed specifically for industrial duct manufacturing plants. The platform coordinates and synchronizes activities across multiple branches (**Maalur** and **Haryana**), bridging the workflow between engineering, planning, procurement, storekeeping, consumption, and financial accounts.

```mermaid
graph LR
    Gate[🚪 Common Gate Access] --> Portal[🔐 Role-Based Portal]
    Portal --> Planning[📐 Planning Dept]
    Portal --> Purchase[🛒 Purchase Dept]
    Portal --> Consumption[⚡ Consumption Dept]
    Portal --> Accounts[💼 Accounts Dept]
    Portal --> Admin[🛡️ Admin / Management]

    Planning -- "Job No / Drawings / PO Items" --> Admin
    Admin -- "Approve / Revise" --> Planning
    Planning -- "Location Edit Requests" --> Accounts
    Accounts -- "Unlock 48h Window" --> Planning
    Purchase -- "Stock Receipts (IGR/BPR)" --> Consumption
    Consumption -- "Deduct Raw Materials" --> Stock[(📦 Branch Stock)]
    Purchase -- "PO & Inward Data" --> Accounts
    Accounts -- "Reconciliation & Ledgers" --> Balance[(⚖️ Balance Statements)]
```

---

## ✨ Key Highlights & Capabilities

- **Two-Tier Authentication Pipeline**: External perimeter gate firewall combined with role-authenticated portal credentials.
- **Multi-Branch Isolation**: Strict separation of project records, material stores, stock logs, and notifications between **Maalur** and **Haryana** branches, with global visibility for Top Management / Admin.
- **Location-Level 48-Hour Auto-Lock**: Project locations created by Planning feature an independent 48-hour editing window. After 48 hours, locations auto-lock and require explicit authorization from Admin, Manager, or Accounts to unlock.
- **Independent Floor / Location Accordion Controls**: Floor-level arrow toggles (`▶ / ▼`) allow expanding and collapsing each floor's details independently within project records.
- **Interactive Multi-Sheet Drawing & Area List Viewer**: In-browser rendering of `.xlsx`, `.pdf`, and image drawings with high-resolution scaling, sheet switching, duct number search (`🔢 Duct No.`), and zoom controls.
- **Work Order (WO) Clamped Descriptions**: Technical descriptions in Work Orders are clamped to 2 lines with interactive **"Read More" / "Read Less"** toggles for optimal scannability.
- **Streamlined Factory Consumption Interface**: Standardized uniform column headers and an expandable/collapsible Action & Lock column with arrow toggles (`▶ / ◀`) defaulted to collapsed.
- **Comprehensive 6-Module Accounts & Finance Suite**:
  - **Accounts Payable (AP)**: Multi-tab tracking (**Advance**, **Pending**, **Overdue**) enriched automatically with PO & IGR ordered/received quantities and advance amounts.
  - **Accounts Receivable (AR)**: Customer invoices, opening balances, pending receivables, and overdue days.
  - **Billing Data (Tally Sales Register)**: Ingestion and multi-column parsing of monthly Tally sales register sheets.
  - **Amount Paid**: Supplier disbursement and bank debit tracking with voucher details.
  - **Amount Received**: Client collection tracking with voucher details.
  - **Balance Summary Statements**: Real-time side-by-side reconciliation between payables/paid and receivables/collected.
- **Standardized Enterprise Pagination Widget**: Right-aligned pill pagination widget (`1–50 of X < >`) placed directly above table columns across all departments and subtabs.
- **Excel & Tally Upload / Download Engine**: Multi-format Excel ingestion (`.xls`, `.xlsx`), upload history inspection, and clean Excel report export across custom date ranges and parties.
- **Planning Requests Command Center for Accounts**: A dedicated queue inside the Accounts module to inspect pending location unlock requests across project locations with instant authorization.
- **Intelligent Notification Center**: Automated operational alerts, customizable validity durations (1 day to 1 year), and role/user-scoped notifications.

---

## 🏗️ System Architecture & Technology Stack

```
┌─────────────────────────────────────────────────────────────┐
│                      Frontend Layer                         │
│  - Vanilla HTML5, Modern CSS3 (Glassmorphism & CSS Grid)    │
│  - Modular ES6+ JavaScript (auth.js, accounts.js, etc.)     │
│  - SheetJS (XLSX) In-Browser Document & Duct Parser         │
│  - Custom Pagination & Accordion Engines                    │
└──────────────────────────────┬──────────────────────────────┘
                               │ HTTP / REST / JSON
┌──────────────────────────────▼──────────────────────────────┐
│                    Node.js Express Backend                  │
│  - Express 4.x REST API Engine                              │
│  - JWT (JSON Web Tokens) with 12h Stateful Expiration       │
│  - Multer Multi-Part Storage Engine for CAD/Drawings/Excel  │
│  - Custom Tally Sheet Normalization Parser (tallyParser.js) │
│  - Dynamic Port Conflict Resolver                           │
└──────────────────────────────┬──────────────────────────────┘
                               │ SQLite-Compatible Object Engine
┌──────────────────────────────▼──────────────────────────────┐
│                  Data Persistence Layer                     │
│  - db.js SQL Mock Engine (Prepared Statements & AST Filter) │
│  - Atomic JSON File Storage (data.json)                     │
│  - Branch-Isolated Material Master Catalog                  │
└─────────────────────────────────────────────────────────────┘
```

### Technology Matrix

| Layer | Component | Version / Library | Purpose |
|---|---|---|---|
| **Frontend** | Base UI | HTML5 / CSS3 / Vanilla JS | High-speed, responsive, dependency-free UI |
| **Frontend** | Document Engine | `xlsx.full.min.js` (SheetJS) | Client-side spreadsheet parsing & Duct searching |
| **Backend** | Server Runtime | Node.js (v18+) | Core asynchronous backend execution |
| **Backend** | API Framework | Express.js `^4.18.2` | REST endpoints, static asset delivery, middleware |
| **Security** | Authentication | `jsonwebtoken ^9.0.2` & `bcryptjs ^2.4.3` | Token issuance, verification & password hashing |
| **Uploads** | File Ingestion | `multer ^1.4.5-lts.1` | Drawing, Area List, PO, and Tally Excel ingestion |
| **Parsing** | Tally Normalizer | `server/utils/tallyParser.js` | Parsing raw Tally registers into structured JSON |
| **Storage** | DB Engine | Custom Prepared SQL Engine (`db.js`) | Zero-configuration portable database storage |

---

## 🔐 Security & Two-Tier Authentication

CamDuct KNND implements a **defense-in-depth two-tier authentication architecture**:

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Gate as 🚪 Gate Login (index.html)
    participant Portal as 🔐 Portal (portal.html)
    participant Server as ⚙️ Express Backend
    participant Dept as 🏢 Target Dashboard

    User->>Gate: Submit Gate Credentials (camduct / camduct@2024)
    Server-->>Gate: Validated -> Returns Gate JWT Token (12h)
    Gate->>Portal: Redirects to Entry Portal
    User->>Portal: Submit Role Credentials (e.g. plan_maalur / plan@24)
    Server-->>Portal: Validated -> Returns Role JWT Token (12h)
    Portal->>Dept: Redirects to Planning / Purchase / Accounts / Dashboard
```

1. **Tier 1 — Gate Security**: Protects the entire company boundary against unauthorized external network access.
2. **Tier 2 — Departmental Role Authentication**: Authenticates role identity, branch jurisdiction, and active power delegation.

---

## 👥 Roles, Branches & Access Matrix

| Role Identifier | Role Name | Branch Scope | Primary Capabilities |
|---|---|---|---|
| `admin` | System Administrator / Owner | Global (All Branches) | Full read/write, Review approvals, Power delegation, Password management, Location unlocks |
| `manager` | Branch Manager | Branch (`maalur` / `haryana`) | Branch supervision, Project review, Location unlocks, Department oversight |
| `planning` | Planning Department | Branch (`maalur` / `haryana`) | Job No generation, Location creation, Drawing & Area list uploads, Billing & Insulation quantities, Edit requests |
| `purchase` | Purchase Department | Branch (`maalur` / `haryana`) | Purchase Orders (PO), Work Orders (WO), Inward Goods Receipts (IGR), Bill Processing Registers (BPR), Rate Enquiries |
| `consumption` | Consumption Department | Branch (`maalur` / `haryana`) | Raw material & consumable deductions, Stock consumption logging, Column lock toggling |
| `accounts` | Accounts Department | Branch (`maalur` / `haryana`) | Financial ledgers (AP/AR/Billing/Paid/Received/Balance), Tally uploads, Planning Requests queue & Location unlocks |
| `security` | Gate / Logistics | Branch (`maalur` / `haryana`) | Gate pass logs, Delivery verification, Inward parcel tracking |
| `gate` | Perimeter Firewall | Company-wide | Initial firewall authentication |

---

## 📑 Departmental Modules & Workflows

---

### 1. 📐 Planning Department

The Planning Department is the origin of every manufacturing order.

```mermaid
stateDiagram-v2
    [*] --> LocationCreated: Planning creates Location under Job No
    LocationCreated --> Editable48h: 48-Hour Timer Starts
    
    state Editable48h {
        [*] --> UploadDrawings: Upload Drawings & Area List
        UploadDrawings --> EnterPO: Specify PO Items & Quantities
        EnterPO --> EnterBilling: Submit Billing & Insulation Quantities
    }

    Editable48h --> Locked: 48 Hours Expire
    Editable48h --> UnderReview: Submit for Approval

    state Locked {
        [*] --> RequestEdit: Planning clicks "Request for Edit"
        RequestEdit --> NotificationSent: Alerts sent to Admin, Manager & Accounts
        NotificationSent --> AwaitingUnlock: Accounts / Admin reviews in Planning Requests
    }

    AwaitingUnlock --> Editable48h: Admin/Manager/Accounts clicks "Unlock" (New 48h Window)
    UnderReview --> Approved: Admin approves project
    UnderReview --> Revised: Admin requests revision with remark
    Revised --> UploadDrawings: Re-upload drawing & revise
```

#### Core Planning Features:
- **Intelligent Sequence Job Numbers**:
  - Automatically generates formatted sequences (e.g., `#CD-KNND-26-001`, `#CD-OTH-26-002`).
  - Supports adding multiple locations (e.g., `Ground Floor`, `1st Floor`, `Basement`) under a single Job Number.
- **Floor-Level Accordion Arrow (`▶ / ▼`)**:
  - Each floor/location has its own independent toggle arrow button.
  - Clicking the arrow expands or collapses the floor's item cards, drawings, and billing details without affecting other floors.
- **48-Hour Location Edit Window**:
  - Each location maintains its own independent timer:
    - **Within 48h**: Displayed with green badge `✏️ Editable (Xh Ym left)`.
    - **After 48h**: Automatically changes to red badge `🔒 Locked`.
  - When locked, Planning can click **`🔒 Request for Edit`** to broadcast an unlock request to Admin, Manager, and Accounts.
- **Unified Location Authorization**:
  - Editing PO items, drawings, billing quantities, and insulation quantities is governed by the location-level lock.
- **Interactive Document & Excel Viewer**:
  - Click any drawing or Area List pill to open the built-in document previewer.
  - Multi-sheet selector tabs (`📊 Sheet 1`, `📊 Sheet 2`).
  - **Duct Search Feature (`🔢 Duct No.`)**: Real-time filtering by duct identifier (e.g., `P-12`, `D-04`) with highlight counter.
  - Fullscreen expansion, zoom in/out (`30% - 250%`), and auto **Fit Width** calculations.
- **Pill Pagination Widget**:
  - Standardized 50 items per page with right-aligned `start–end of total < >` controls.

---

### 2. 🛒 Purchase & Procurement Department

The Purchase module handles the complete procurement lifecycle:

```mermaid
graph TD
    RE[📝 Rate Enquiry] --> PO[📄 Purchase Order - PO]
    RE --> WO[🔨 Work Order - WO]
    PO --> IGR[📥 Inward Goods Receipt - IGR]
    IGR --> BPR[🧾 Bill Processing Register - BPR]
    BPR --> Stock[📦 Stock Updated in Warehouse]
```

- **Purchase Orders (PO)**: Generate supplier POs with supplier details, item descriptions, rates, taxes, delivery terms, and advance payment specifications.
- **Work Orders (WO)**:
  - Generate contractor and fabrication work orders.
  - **Clamped Descriptions**: Long technical descriptions are clamped to 2 lines with an interactive **"Read More" / "Read Less"** button toggle to prevent oversized table rows.
- **Inward Goods Receipt (IGR)**: Record incoming consignments, verify physical delivery against supplier delivery challans, and upload delivery documents.
- **Bill Processing Register (BPR)**: Match vendor invoices with IGRs for three-way accounting verification.
- **Time-Locked Transactions**: IGR, BPR, PO, and WO entries feature lock protection to ensure transaction integrity.
- **Categorized Material Masters**: Real-time catalog by branch for:
  - **Raw Materials** (GI Sheets, Stainless Steel Coils, Aluminum Sheets)
  - **Consumable Items** (Cleats, Corners, Flanges, Screws, Sealants)
  - **Electric Materials** (Motors, Cables, Switches, Sensors)
  - **Tools & Hardware** (Benders, Cutters, Drills, Blades)
- **Top & Bottom Pagination**: Positioned directly above columns on the right side across all Purchase subtabs.

---

### 3. ⚡ Consumption Department

The Consumption Department tracks factory-floor stock depletion:

- **Real-Time Deductions**: Log sheet metal and consumable consumption by Job Number and location.
- **Stock Validation**: Automatically prevents over-consumption beyond available warehouse inventory.
- **Standardized Column Headers**: Clean, uniform styling matching the enterprise design system.
- **Collapsible Action & Lock Column**:
  - Action & Lock column includes an interactive arrow toggle (`▶ / ◀`).
  - Defaults to closed/collapsed for maximum table workspace and clean scannability.
- **Pill Pagination**: Standard 50-item right-aligned widget directly above table columns.

---

### 4. 💼 Accounts & Finance Department

The Accounts module manages accounts payable, receivables, billing registers, payments, collections, balance reconciliation, and administrative authorization:

```mermaid
graph TD
    subgraph AccountsModule [💼 Accounts Department Suite]
        AP[1. Accounts Payable - AP]
        AR[2. Accounts Receivable - AR]
        BD[3. Billing Data - Sales Register]
        PD[4. Amount Paid - Outward]
        RC[5. Amount Received - Inward]
        BAL[6. Balance Summary Statements]
        REQ[📋 Planning Requests Queue]
    end

    AP --> BAL
    PD --> BAL
    AR --> BAL
    RC --> BAL
    REQ --> |Unlock 48h Window| PlanningDept[📐 Planning Department]
```

#### The Six Accounts Submodules:

1. **Accounts Payable (AP)**:
   - Tracks supplier bills, PO references, categories, and due dates.
   - Categorized internal subtabs:
     - **1. Advance Bills**: Bills with advance payment terms.
     - **2. Pending Bills**: Active bills within credit payment periods.
     - **3. Overdue Bills**: Bills exceeding credit due dates.
   - **Automatic Enrichment**: Links POs and IGRs to compute Ordered Qty, Received Qty, and Pending Item Balance automatically.
   - Tally/Excel upload (`/api/accounts/upload-payable`) with month/year deduplication.
   - Excel report export with date range and supplier filtering.

2. **Accounts Receivable (AR)**:
   - Tracks customer & client invoices, opening amounts, pending receivables, and due days.
   - Tally/Excel upload (`/api/accounts/upload-receivable`).
   - Excel report export with date range and client filtering.

3. **Billing Data (Tally Sales Register)**:
   - Ingests and displays Tally Sales Registers.
   - Detailed columns: SI NO, Month, Date, OTF, Invoice No, Party Name, Site, Product, Raw Material, Units, Qty, Price, Total (₹).
   - Tally/Excel upload (`/api/accounts/upload-tally-sheet`).
   - Excel report export with date range and party filtering.

4. **Amount Paid (Payments Made to Suppliers)**:
   - Tracks supplier disbursements, bank debits, and settlement vouchers.
   - Columns: SI NO, Date, Voucher No., Supplier Name, Voucher Type, Reference Details, Amount Paid (₹), Payment Mode.
   - Tally/Excel upload (`/api/accounts/upload-paid`).
   - Excel report export with date range and supplier filtering.

5. **Amount Received (Client Collections & Receipts)**:
   - Tracks client payment receipts, bank credits, and collection vouchers.
   - Columns: SI NO, Date, Voucher No., Client Name, Voucher Type, Reference Details, Amount Received (₹), Payment Mode.
   - Tally/Excel upload (`/api/accounts/upload-received`).
   - Excel report export with date range and customer filtering.

6. **Balance Summary Statements**:
   - Real-time side-by-side reconciliation:
     - **To be PAID**: `[Payables − Amount Paid] = Remaining Balance Due`.
     - **To Be Collected**: `[Receivables − Amount Received] = Remaining Balance Due`.
   - Real-time KPI summaries: Total Invoiced Due, Total Settled, Remaining Balance Due, Total Parties.
   - Excel report export with date range and party filtering.

#### Additional Accounts Features:
- **Uploaded Tally Sheets History Modal**: Inspect previous uploads, view upload metadata, download original raw files, or delete old sheets.
- **Top & Bottom Right-Aligned Pagination**: Placed just above the table columns on the right side across all 6 subpanels.
- **Planning Requests Queue**: Displays pending location edit requests with instant one-click `🔓 Unlock` functionality.

---

### 5. 🛡️ Admin & Management Portal

The executive dashboard provides end-to-end operational governance:
- **Project Approval Engine**: One-click approval (`✅ Approve`), revision request (`🔄 Revise` with detailed remark), or rejection (`❌ Reject`).
- **Power Delegation (Admin Authority)**: Top management can temporarily delegate Admin permissions to a Branch Manager during travel or absence.
- **User Management**: Add new staff, assign department roles, update branch allocations, and reset passwords.
- **Excel Export**: Clean, multi-column reporting across date ranges for ERP integration and executive audits.

---

### 6. 🔔 Notifications & Broadcast Alert Engine

A unified messaging infrastructure spanning all departments:
- **Automated Workflow Notifications**: Dispatched when projects are submitted, reviewed, revised, approved, or when edit locks are requested/unlocked.
- **Custom Broadcast Messages**: Send messages to all users, specific roles, or individual employees.
- **Configurable Validity Periods**: Messages support retention durations (`1day`, `3day`, `5day`, `1week`, `1month`, `1year`) and auto-expire cleanly.
- **Mark All as Read**: One-click clearance with optimistic badge updates.

---

## 📄 Enterprise Pagination System

CamDuct KNND implements a uniform, high-performance pagination engine across all departments:

```
┌────────────────────────────────────────────────────────────────────────┐
│                              [ 1–50 of 248  ‹  › ] (Top Right Aligned) │
├────────────────────────────────────────────────────────────────────────┤
│ SI NO │ Date       │ Reference No. │ Party Name       │ Amount (₹) ... │
├───────┼────────────┼───────────────┼──────────────────┼────────────────┤
│ 1     │ 2026-10-01 │ PO-26-001     │ Steel Suppliers  │ ₹ 1,50,000.00  │
│ ...   │ ...        │ ...           │ ...              │ ...            │
│ 50    │ 2026-10-15 │ PO-26-050     │ Coil Traders     │ ₹ 84,200.00    │
├───────┴────────────┴───────────────┴──────────────────┴────────────────┤
│ Showing 50 records per page                  [ 1–50 of 248  ‹  › ]     │
└────────────────────────────────────────────────────────────────────────┘
```

- **Placement**: Directly above table columns on the right side, as well as mirrored in the bottom table footer.
- **Page Size**: Standardized to **50 records per page**.
- **Continuous SI NO Numbering**: Sequential numbering across pages (`startIdx + idx + 1`).
- **State Preservation**: Resets cleanly to Page 1 upon switching subtabs, toggling views, or updating filters.

---

## 📊 Database Architecture & Data Persistence

The backend utilizes an optimized, zero-dependency schema persistence engine in `server/db.js` that maps to `server/data.json`:

```mermaid
erDiagram
    USERS ||--o{ NOTIFICATIONS : receives
    USERS ||--o{ PROJECTS : submits
    PROJECTS ||--o{ NOTIFICATIONS : triggers
    USERS ||--o{ PURCHASE_PO : creates
    PURCHASE_PO ||--o{ PURCHASE_IGR : receives
    PURCHASE_IGR ||--o{ PURCHASE_BPR : bills
    PURCHASE_PO ||--o{ ACCOUNTS_PAYABLE : enriches
    TALLY_SHEETS ||--o{ ACCOUNTS_BILLING : parses

    PROJECTS {
        int id PK
        string job_no
        string branch
        string customer_name
        string project_name
        string place
        string location
        int po_quantity
        string po_items
        string drawing_path
        string status
        string billing_items
        string insulation_items
        boolean location_edit_requested
        string location_unlocked_at
        datetime created_at
        datetime updated_at
    }

    USERS {
        int id PK
        string username
        string password
        string role
        string branch
        string full_name
        datetime created_at
    }

    ACCOUNTS_PAYABLE {
        int si_no
        string date
        string month
        string year
        string supplier_name
        string ref_no
        string po_no
        float opening_amount
        float pending_amount
        string payment_terms
        string branch
        string status
    }

    ACCOUNTS_BILLING {
        int si_no
        string month
        string date
        string otf
        string invoice_no
        string party_name
        string site
        string product
        string raw_material
        string units
        float qty
        float price
        float total_amount
        string branch
    }

    NOTIFICATIONS {
        int id PK
        int sender_id
        string target_user_id
        string role
        string branch
        string type
        string message
        string validity
        int is_read
        datetime created_at
    }
```

---

## 🌐 API Route Reference

### 🔑 Authentication (`/api/auth`)
| Method | Route | Access | Description |
|---|---|---|---|
| `POST` | `/api/auth/gate` | Public | First-tier gate firewall verification |
| `POST` | `/api/auth/login` | Gate Token | Second-tier role & branch login |
| `GET` | `/api/auth/me` | Bearer Token | Retrieves current user session & power delegation |
| `POST` | `/api/auth/logout` | Bearer Token | Terminates current session |

### 📐 Planning (`/api/planning`)
| Method | Route | Access | Description |
|---|---|---|---|
| `GET` | `/api/planning/next-job-no` | Planning / Admin | Calculates next sequence or reuses Job No |
| `GET` | `/api/planning/projects` | Authenticated | Lists projects filtered by branch and query |
| `POST` | `/api/planning/projects` | Planning / Admin | Creates a new project / location entry with files |
| `PATCH` | `/api/planning/projects/:id/review` | Admin Only | Approves, rejects, or requests revision |
| `PATCH` | `/api/planning/projects/:id/po` | Planning / Admin | Updates PO items (enforces 48h location lock) |
| `PATCH` | `/api/planning/projects/:id/quantities` | Planning / Admin | Saves Billing & Insulation quantities |
| `POST` | `/api/planning/projects/:id/request-location-edit` | Planning | Requests location unlock from Admin/Manager/Accounts |
| `POST` | `/api/planning/projects/:id/unlock-location` | Admin / Mgr / Accounts | Unlocks location and grants a new 48-hour window |
| `GET` | `/api/planning/location-edit-requests` | Admin / Mgr / Accounts | Lists pending location edit requests for Accounts queue |
| `GET` | `/api/planning/drawing/:filename` | Authenticated | Serves CAD/Drawing/Excel file with access check |
| `GET` | `/api/planning/export` | Authenticated | Generates clean multi-column Excel summary |

### 🛒 Purchase & Procurement (`/api/purchase`)
| Method | Route | Access | Description |
|---|---|---|---|
| `GET` | `/api/purchase/materials` | Authenticated | Fetches branch material catalog & stock quantities |
| `POST` | `/api/purchase/materials/:category` | Purchase / Admin | Adds a new material to the catalog |
| `PUT` | `/api/purchase/materials/:category/:id` | Purchase / Admin | Updates material specs or threshold |
| `GET` | `/api/purchase/po` | Purchase / Admin | Lists Purchase Orders |
| `POST` | `/api/purchase/po` | Purchase / Admin | Creates a new Purchase Order |
| `PUT` | `/api/purchase/po/:id` | Purchase / Admin | Updates a Purchase Order |
| `DELETE` | `/api/purchase/po/:id` | Purchase / Admin | Deletes a Purchase Order |
| `GET` | `/api/purchase/wo` | Purchase / Admin | Lists Work Orders |
| `POST` | `/api/purchase/wo` | Purchase / Admin | Creates a new Work Order |
| `PUT` | `/api/purchase/wo/:id` | Purchase / Admin | Updates a Work Order |
| `DELETE` | `/api/purchase/wo/:id` | Purchase / Admin | Deletes a Work Order |
| `GET` | `/api/purchase/igr` | Purchase / Admin | Lists Inward Goods Receipts |
| `POST` | `/api/purchase/igr` | Purchase / Admin | Records an IGR entry |
| `GET` | `/api/purchase/bpr` | Purchase / Admin | Lists Bill Processing Registers |
| `POST` | `/api/purchase/bpr` | Purchase / Admin | Records a BPR entry |
| `GET` | `/api/purchase/materials/enquiries` | Purchase / Admin | Lists active vendor rate enquiries |
| `POST` | `/api/purchase/materials/enquiry` | Purchase / Admin | Creates a new rate enquiry |
| `GET` | `/api/purchase/export` | Purchase / Admin | Exports procurement data to Excel |

### ⚡ Consumption (`/api/consumption`)
| Method | Route | Access | Description |
|---|---|---|---|
| `GET` | `/api/consumption/entries` | Consumption / Admin | Retrieves stock consumption log |
| `POST` | `/api/consumption/entry` | Consumption / Admin | Logs raw material / consumable deduction |
| `PUT` | `/api/consumption/entries/:id` | Consumption / Admin | Updates consumption log entry |
| `POST` | `/api/consumption/entries/:id/request-edit` | Consumption | Requests edit unlock for logged entry |
| `POST` | `/api/consumption/entries/:id/unlock` | Admin / Manager | Unlocks consumption log entry |

### 💼 Accounts & Finance (`/api/accounts`)
| Method | Route | Access | Description |
|---|---|---|---|
| `GET` | `/api/accounts/payable-data` | Accounts / Admin | Retrieves Accounts Payable records with PO enrichment |
| `POST` | `/api/accounts/upload-payable` | Accounts Only | Ingests and parses Accounts Payable Tally Excel sheet |
| `GET` | `/api/accounts/po-details/:po_no` | Accounts / Admin | Fetches PO details for modal inspection |
| `GET` | `/api/accounts/receivable-data` | Accounts / Admin | Retrieves Accounts Receivable records |
| `POST` | `/api/accounts/upload-receivable` | Accounts Only | Ingests and parses Accounts Receivable Tally Excel sheet |
| `GET` | `/api/accounts/billing-data` | Accounts / Admin | Retrieves Billing Data (Sales Register) records |
| `POST` | `/api/accounts/upload-tally-sheet` | Accounts Only | Ingests and parses Tally Sales Register Excel sheet |
| `GET` | `/api/accounts/paid-data` | Accounts / Admin | Retrieves Amount Paid disbursement records |
| `POST` | `/api/accounts/upload-paid` | Accounts Only | Ingests and parses Amount Paid Tally Excel sheet |
| `GET` | `/api/accounts/received-data` | Accounts / Admin | Retrieves Amount Received collection records |
| `POST` | `/api/accounts/upload-received` | Accounts Only | Ingests and parses Amount Received Tally Excel sheet |
| `GET` | `/api/accounts/balance-data` | Accounts / Admin | Retrieves reconciled balance comparison data |
| `GET` | `/api/accounts/uploaded-tally-sheets` | Accounts / Admin | Lists history of all uploaded Tally sheets |
| `GET` | `/api/accounts/uploaded-tally-sheets/:id/raw` | Accounts / Admin | Returns raw parsed contents of an uploaded sheet |
| `GET` | `/api/accounts/uploaded-tally-sheets/:id/download` | Accounts / Admin | Downloads the original uploaded Excel file |
| `GET` | `/api/accounts/download-report` | Accounts / Admin | Exports customized filtered Excel report |
| `GET` | `/api/accounts/download-billing-data` | Accounts / Admin | Exports Sales Register Excel report |

### 👥 Users & Notifications (`/api/users`)
| Method | Route | Access | Description |
|---|---|---|---|
| `GET` | `/api/users/notifications` | Authenticated | Retrieves user/role-scoped notification inbox |
| `PATCH` | `/api/users/notifications/read-all` | Authenticated | Marks all notifications as read |
| `POST` | `/api/users/send-notification` | Authenticated | Dispatches custom targeted or broadcast alert |
| `GET` | `/api/users` | Admin / Manager | Lists users within management scope |
| `POST` | `/api/users` | Admin Only | Creates a new staff user profile |
| `PATCH` | `/api/users/:id/password` | Admin Only | Resets a user's password |
| `POST` | `/api/users/authority/grant` | Admin Only | Grants temporary Admin delegation |
| `POST` | `/api/users/authority/revert` | Admin Only | Reverts delegated Admin authority |

---

## 📁 Directory Structure

```
CamDuct_KNND/
├── package.json                   # Project metadata, dependencies & scripts
├── README.md                      # Complete system documentation
│
├── public/                        # Frontend UI assets & application pages
│   ├── index.html                 # Tier-1 Gate Authentication interface
│   ├── portal.html                # Tier-2 Role-based login interface
│   ├── admin-dashboard.html       # Executive Admin Management Portal
│   ├── manager-dashboard.html     # Branch Manager Operations Portal
│   ├── dept-dashboard.html        # Department Access Hub
│   ├── planning.html              # Planning Department application page
│   ├── purchase.html              # Purchase & Procurement application page
│   ├── consumption.html           # Factory Store & Consumption page
│   ├── accounts.html              # Accounts Department & Finance Suite
│   │
│   ├── css/                       # Design system stylesheets
│   │   ├── base.css               # Core CSS variables, typography & layout
│   │   ├── login.css              # Authentication view styling
│   │   ├── planning.css           # Planning card styles, drawing pills & badges
│   │   ├── purchase.css           # Purchase forms, registers, WO clamp styles & tables
│   │   ├── consumption.css        # Consumption layout, clean columns & toggle styling
│   │   └── accounts.css           # Ledgers, tab system, pagination & modal styling
│   │
│   └── js/                        # Client-side business logic
│       ├── auth.js                # Token management, navigation & notifications
│       ├── planning.js            # Planning lifecycle, Excel viewer, floor accordion & 48h locks
│       ├── purchase.js            # PO/WO/IGR/BPR logic, WO Read More toggles & stock sync
│       ├── consumption.js         # Material consumption logs, column arrow toggles & stock deduction
│       ├── accounts.js            # Ledgers, Tally uploads, pagination widget & Planning Requests modal
│       └── dashboard.js           # Admin & Manager analytics and approvals
│
└── server/                        # Backend Node.js Express application
    ├── app.js                     # Server entry point, port management & middleware
    ├── db.js                      # Database mock layer, SQL parsing & mutations
    ├── data.json                  # Atomic JSON storage database
    ├── materials_seed.json        # Default material catalog master data
    ├── middleware/
    │   └── auth.js                # JWT token validation & role-guard middleware
    ├── routes/
    │   ├── auth.js                # Gate & role authentication endpoints
    │   ├── planning.js            # Planning endpoints, file uploads & 48h lock
    │   ├── purchase.js            # Procurement & material endpoints
    │   ├── consumption.js         # Consumption tracking endpoints
    │   ├── accounts.js            # Complete financial ledger & Tally endpoints
    │   └── users.js               # Staff profiles, passwords & notifications
    ├── utils/
    │   └── tallyParser.js         # Tally Sales, AP, AR, Paid, Received Excel parsers
    └── uploads/                   # Uploaded drawings, Area Lists, PO & Tally documents
```

---

## 🚀 Quick Start & Local Deployment

### Prerequisites
- **Node.js**: `v18.0.0` or higher installed
- **npm**: `v9.0.0` or higher installed

### Step-by-Step Setup

1. **Clone or Navigate to the Workspace**:
   ```bash
   cd c:/Users/Mohith/OneDrive/Desktop/CamDuct_KNND
   ```

2. **Install Dependencies**:
   ```bash
   npm install
   ```

3. **Start the Application Server**:
   ```bash
   npm run dev
   ```

4. **Access the Application in Browser**:
   - Open: `http://localhost:5001`
   - You will see the **Gate Access** interface.

---

## 🔑 Default System Credentials

### Tier-1: Gate Access
| Field | Value |
|---|---|
| **Gate Username** | `camduct` |
| **Gate Password** | `camduct@2024` |

---

### Tier-2: Department & Management Credentials

| Role | Department | Username | Password | Branch Scope |
|---|---|---|---|---|
| **Admin** | Top Management | `admin` | `admin@2024` | Global (All Branches) |
| **Manager** | Branch Management | `manager_maalur` | `mgr_maalur@24` | Maalur Branch |
| **Manager** | Branch Management | `manager_haryana` | `mgr_haryana@24` | Haryana Branch |
| **Planning** | Engineering & Planning | `plan_maalur` | `plan@24` | Maalur Branch |
| **Planning** | Engineering & Planning | `plan_haryana` | `plan@24h` | Haryana Branch |
| **Purchase** | Procurement & Stores | `purchase_maalur` | `purchase@24` | Maalur Branch |
| **Purchase** | Procurement & Stores | `purchase_haryana` | `purchase@24h` | Haryana Branch |
| **Consumption** | Factory Storekeeping | `consume_maalur` | `consume@24` | Maalur Branch |
| **Consumption** | Factory Storekeeping | `consume_haryana` | `consume@24h` | Haryana Branch |
| **Accounts** | Finance & Accounts | `accounts_maalur` | `accounts@24` | Maalur Branch |
| **Accounts** | Finance & Accounts | `accounts_haryana` | `accounts@24h` | Haryana Branch |
| **Security** | Gate / Logistics | `security_maalur` | `security@24` | Maalur Branch |
| **Security** | Gate / Logistics | `security_haryana` | `security@24h` | Haryana Branch |

---

## 🔄 Maintenance, Backup & Operational Best Practices

### 1. Database Backups
- The entire system state resides in `server/data.json`.
- To create a backup snapshot, simply copy `server/data.json` to a secure backup directory or storage archive:
  ```powershell
  # PowerShell Snapshot Backup
  Copy-Item server/data.json "server/backups/data_$(Get-Date -Format 'yyyyMMdd_HHmmss').json"
  ```

### 2. Document & Upload Storage
- Uploaded CAD files, area lists, drawings, and Tally Excel registers are stored in `server/uploads/`.
- Ensure periodic archiving of this directory alongside database backups.

### 3. Automatic Port Management
- `server/app.js` includes an automatic port clearing routine. If port `5001` is held by a dangling process from a previous session, it automatically frees the port upon server startup.

---

<div align="center">
  <sub><strong>CamDuct KNND Operations Platform</strong> &copy; 2024-2026. All Rights Reserved. Built for Industrial Engineering & Manufacturing Excellence.</sub>
</div>
