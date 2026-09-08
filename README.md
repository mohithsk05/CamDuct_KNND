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
   - [2. Purchase Department](#2-purchase-department)
   - [3. Consumption Department](#3-consumption-department)
   - [4. Accounts Department](#4-accounts-department)
   - [5. Admin & Management Portal](#5-admin--management-portal)
   - [6. Notifications & Broadcast Alert Engine](#6-notifications--broadcast-alert-engine)
7. [Database Architecture & Data Persistence](#-database-architecture--data-persistence)
8. [API Route Reference](#-api-route-reference)
9. [Directory Structure](#-directory-structure)
10. [Quick Start & Local Deployment](#-quick-start--local-deployment)
11. [Default System Credentials](#-default-system-credentials)
12. [Maintenance, Backup & Operational Best Practices](#-maintenance-backup--operational-best-practices)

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

    Planning -- "Job No / Drawings / PO" --> Admin
    Admin -- "Approve / Revise" --> Planning
    Planning -- "Location Edit Requests" --> Accounts
    Accounts -- "Unlock 48h Window" --> Planning
    Purchase -- "Stock Receipts (IGR/BPR)" --> Consumption
    Consumption -- "Deduct Raw Materials" --> Stock[(📦 Branch Stock)]
```

---

## ✨ Key Highlights & Capabilities

- **Two-Tier Authentication Pipeline**: External gate firewall combined with role-authenticated portal credentials.
- **Multi-Branch Isolation**: Strict separation of project records, material stores, stock logs, and notifications between **Maalur** and **Haryana** branches, with global visibility for Top Management / Admin.
- **Location-Level 48-Hour Auto-Lock**: Project locations created by the Planning department have a 48-hour editing window. After 48 hours, locations auto-lock and require explicit authorization from Admin, Manager, or Accounts to unlock.
- **Interactive Multi-Sheet Drawing & Area List Viewer**: In-browser rendering of `.xlsx`, `.pdf`, and image drawings with high-resolution scaling, sheet switching, duct number search (`🔢 Duct No.`), and zoom controls.
- **Hierarchical Approval Workflows**: Two-way revision cycles (Approved, Revised with Remarks, Rejected) between Planning and Management.
- **Comprehensive Material Inventory Management**: Purchase Orders (PO), Inward Goods Receipts (IGR), Bill Processing Registers (BPR), and Rate Enquiries with time-based lock protection.
- **Planning Requests Command Center for Accounts**: A dedicated queue inside the Accounts module to inspect pending location unlock requests across project locations with instant authorization.
- **Intelligent Notification Center**: Automated operational alerts, customizable validity durations (1 day, 3 days, 1 week, etc.), and role/user-scoped notifications.

---

## 🏗️ System Architecture & Technology Stack

```
┌─────────────────────────────────────────────────────────────┐
│                      Frontend Layer                         │
│  - Vanilla HTML5, Modern CSS3 (Glassmorphism & CSS Grid)    │
│  - Modular ES6+ JavaScript (auth.js, planning.js, etc.)     │
│  - SheetJS (XLSX) In-Browser Document & Duct Parser         │
└──────────────────────────────┬──────────────────────────────┘
                               │ HTTP / REST / JSON
┌──────────────────────────────▼──────────────────────────────┐
│                    Node.js Express Backend                  │
│  - Express 4.x REST API Engine                              │
│  - JWT (JSON Web Tokens) with 12h Stateful Expiration       │
│  - Multer Multi-Part Storage Engine for CAD/Drawings/Excel  │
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
| **Uploads** | File Ingestion | `multer ^1.4.5-lts.1` | Drawing, Area List, and PO document ingestion |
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
    Portal->>Dept: Redirects to Planning / Purchase / Dashboard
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
| `purchase` | Purchase Department | Branch (`maalur` / `haryana`) | Purchase Orders (PO), Inward Goods Receipts (IGR), Bill Processing Registers (BPR), Rate Enquiries |
| `consumption` | Consumption Department | Branch (`maalur` / `haryana`) | Raw material & consumable deductions, Stock consumption logging |
| `accounts` | Accounts Department | Branch (`maalur` / `haryana`) | Financial ledgers (AP/AR), Month filters, Planning Requests queue inspection & Location unlocks |
| `gate` | Gate Access | Company-wide | Initial firewall authentication |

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
- **48-Hour Location Edit Window**:
  - Each location maintains its own independent timer:
    - **Within 48h**: Displayed with green badge `✏️ Editable (Xh Ym left)`.
    - **After 48h**: Automatically changes to red badge `🔒 Locked`.
  - When locked, Planning can click **`🔒 Request for Edit`** to broadcast an unlock request to Admin, Manager, and Accounts.
- **Unified Location Authorization**:
  - Editing PO items, drawings, billing quantities, and insulation quantities is governed by the single location-level lock.
- **Interactive Document & Excel Viewer**:
  - Click any drawing or Area List pill to open the built-in document previewer.
  - Multi-sheet selector tabs (`📊 Sheet 1`, `📊 Sheet 2`).
  - **Duct Search Feature (`🔢 Duct No.`)**: Real-time filtering by duct identifier (e.g., `P-12`, `D-04`) with highlight counter.
  - Fullscreen expansion, zoom in/out (`30% - 250%`), and auto **Fit Width** calculations.

---

### 2. 🛒 Purchase Department

The Purchase module handles the complete procurement lifecycle:

```mermaid
graph TD
    RE[📝 Rate Enquiry] --> PO[📄 Purchase Order]
    PO --> IGR[📥 Inward Goods Receipt - IGR]
    IGR --> BPR[🧾 Bill Processing Register - BPR]
    BPR --> Stock[📦 Stock Updated in Warehouse]
```

- **Purchase Orders (PO)**: Generate supplier POs with supplier details, item descriptions, rates, taxes, and delivery terms.
- **Inward Goods Receipt (IGR)**: Record incoming consignments, verify physical delivery against supplier delivery challans, and upload delivery documents.
- **Bill Processing Register (BPR)**: Match vendor invoices with IGRs for three-way accounting verification.
- **Time-Locked Transactions**: IGR and BPR entries feature lock protection to ensure transaction integrity after entry.
- **Categorized Material Masters**: Real-time catalog by branch for:
  - **Raw Materials** (GI Sheets, Stainless Steel Coils, Aluminum Sheets)
  - **Consumable Items** (Cleats, Corners, Flanges, Screws, Sealants)
  - **Electric Materials** (Motors, Cables, Switches, Sensors)
  - **Tools & Hardware** (Benders, Cutters, Drills, Blades)

---

### 3. ⚡ Consumption Department

The Consumption Department tracks factory-floor stock depletion:
- **Real-Time Deductions**: Log sheet metal and consumable consumption by Job Number and location.
- **Stock Validation**: Automatically prevents over-consumption beyond available warehouse inventory.
- **Material Balance Ledger**: View opening balance, received quantities, consumed quantities, and current closing stock per branch.

---

### 4. 💼 Accounts Department

The Accounts module manages accounts payable, receivables, and administrative authorization:

```mermaid
graph LR
    AccountsHeader[💼 Accounts Header] --> ReqBtn[📋 Planning Requests Button]
    ReqBtn --> Modal[🗂️ Planning Requests Modal]
    Modal --> Table[Table: S.No | Job No | Customer | Date | Branch | Place | Location | Action]
    Table --> UnlockBtn[🔓 Unlock Action]
    UnlockBtn --> Granted[✅ 48-Hour Edit Window Reset for Location]
```

#### Accounts Features:
- **Ledger Subtabs**:
  - **Accounts Payable (AP)**: Track supplier invoices, vendor payments, due dates, and settlement status.
  - **Accounts Receivable (AR)**: Track customer billing, project milestones, collections, and outstanding dues.
- **Month Filtering**: Seamless filtering across all financial records by calendar month.
- **Planning Requests Queue**:
  - Displays a live badge with the count of pending location edit requests from the Planning department.
  - Clicking **`📋 Planning Requests`** opens a modal table displaying:
    - `S.No`, `Job No`, `Customer`, `Date`, `Branch`, `Project / Place`, `Location`, and an `🔓 Unlock` button.
  - Clicking **`🔓 Unlock`** instantly grants another 48-hour editing window to the Planning team and dispatches confirmation notifications.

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

### 🛒 Purchase & Inventory (`/api/purchase`)
| Method | Route | Access | Description |
|---|---|---|---|
| `GET` | `/api/purchase/materials` | Authenticated | Fetches branch material catalog & stock quantities |
| `GET` | `/api/purchase/po` | Purchase / Admin | Lists all Purchase Orders |
| `POST` | `/api/purchase/po` | Purchase / Admin | Creates a new Purchase Order |
| `GET` | `/api/purchase/igr` | Purchase / Admin | Lists Inward Goods Receipts |
| `POST` | `/api/purchase/igr` | Purchase / Admin | Records an IGR entry |
| `GET` | `/api/purchase/bpr` | Purchase / Admin | Lists Bill Processing Registers |
| `POST` | `/api/purchase/bpr` | Purchase / Admin | Records a BPR entry |
| `GET` | `/api/purchase/rate-enquiries` | Purchase / Admin | Lists active vendor rate enquiries |

### ⚡ Consumption (`/api/consumption`)
| Method | Route | Access | Description |
|---|---|---|---|
| `GET` | `/api/consumption/entries` | Consumption / Admin | Retrieves stock consumption log |
| `POST` | `/api/consumption/entries` | Consumption / Admin | Logs raw material / consumable deduction |

### 👥 Users & Notifications (`/api/users`)
| Method | Route | Access | Description |
|---|---|---|---|
| `GET` | `/api/users/notifications` | Authenticated | Retrieves user/role-scoped notification inbox |
| `PATCH` | `/api/users/notifications/read-all` | Authenticated | Marks all notifications as read |
| `POST` | `/api/users/send-notification` | Authenticated | Dispatches custom targeted or broadcast alert |
| `GET` | `/api/users` | Admin / Manager | Lists users within management scope |
| `POST` | `/api/users` | Admin Only | Creates a new staff user profile |
| `PATCH` | `/api/users/:id/password` | Admin Only | Resets a user's password |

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
│   ├── accounts.html              # Accounts Department & Planning Requests page
│   │
│   ├── css/                       # Design system stylesheets
│   │   ├── base.css               # Core CSS variables, typography & layout
│   │   ├── login.css              # Authentication view styling
│   │   ├── planning.css           # Planning card styles, drawing pills & badges
│   │   ├── purchase.css           # Purchase forms, registers & tables
│   │   └── accounts.css           # Ledgers, tab system & request modal styling
│   │
│   └── js/                        # Client-side business logic
│       ├── auth.js                # Token management, navigation & notifications
│       ├── planning.js            # Planning lifecycle, Excel viewer & 48h locks
│       ├── purchase.js            # PO/IGR/BPR forms, validation & stock updates
│       ├── consumption.js         # Material consumption logs & stock deduction
│       ├── accounts.js            # Ledgers, month filters & Planning Requests modal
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
    │   └── users.js               # Staff profiles, passwords & notifications
    └── uploads/                   # Uploaded drawings, Area Lists & PO documents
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
  ```bash
  # Example backup command (PowerShell)
  Copy-Item server/data.json "server/backups/data_$(Get-Date -Format 'yyyyMMdd_HHmmss').json"
  ```

### 2. Document & Upload Storage
- Uploaded CAD files, area lists, and drawings are stored in `server/uploads/`.
- Ensure periodic archiving of this directory alongside database backups.

### 3. Automatic Port Management
- `server/app.js` includes an automatic port clearing routine. If port `5001` is held by a dangling process from a previous session, it automatically frees the port upon server startup.

---

<div align="center">
  <sub><strong>CamDuct KNND Operations Platform</strong> &copy; 2024-2026. All Rights Reserved. Built for Industrial Engineering & Manufacturing Excellence.</sub>
</div>
