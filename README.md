# CamDuct KNND — Enterprise Inventory & Project Operations Management System

> **A comprehensive, multi-branch, role-based enterprise operations platform tailored for HVAC duct manufacturing, project engineering, inventory control, machine maintenance, and financial operations.**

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
   - [3. Consumption & Scrap Management](#3-consumption--scrap-management)
   - [4. Dispatch Department](#4-dispatch-department)
   - [5. Accounts, Turnover & MIS Finance Suite](#5-accounts-turnover--mis-finance-suite)
   - [6. Machine Maintenance Management System](#6-machine-maintenance-management-system)
   - [7. Operation and Administration Department](#7-operation-and-administration-department)
   - [8. Admin & Management Portal, Overviews & FY Archive](#8-admin--management-portal-overviews--fy-archive)
   - [9. Notifications, Reply Threading & Broadcast Alert Engine](#9-notifications-reply-threading--broadcast-alert-engine)
   - [10. Unified Enterprise UI, Role Tiers & Interactive Guide Book](#-unified-enterprise-ui-role-tiers--interactive-guide-book)
7. [Synchronized Dual-Scroller UI (Top & Bottom)](#-synchronized-dual-scroller-ui-top--bottom)
8. [Enterprise Pagination System](#-enterprise-pagination-system)
9. [Database Architecture, Optimization & Persistence](#-database-architecture-optimization--persistence)
10. [API Route Reference](#-api-route-reference)
11. [Directory Structure](#-directory-structure)
12. [Quick Start & Local Deployment](#-quick-start--local-deployment)
13. [Default System Credentials](#-default-system-credentials)
14. [Maintenance, Backup & Operational Best Practices](#-maintenance-backup--operational-best-practices)

---

## 🏢 Executive Summary

**CamDuct KNND** is a real-time operational ERP and inventory management platform designed specifically for industrial duct manufacturing plants. The platform coordinates and synchronizes activities across multiple branches (**Maalur** and **Haryana**), bridging the workflow between engineering, planning, procurement, storekeeping, consumption, factory machine maintenance, administration, and financial accounts.

```mermaid
graph LR
    Gate[🚪 Common Gate Access] --> Portal[🔐 Role-Based Portal]
    Portal --> Planning[📐 Planning Dept]
    Portal --> Purchase[🛒 Purchase & Attendance]
    Portal --> Consumption[⚡ Consumption & Scrap]
    Portal --> Dispatch[🚚 Dispatch Dept]
    Portal --> Accounts[💼 Accounts, Turnover & MIS]
    Portal --> Maint[🛠️ Machine Maintenance]
    Portal --> OpAdmin[🏢 Operation & Admin]
    Portal --> SecEHS[🛡️ Security & 🦺 EH&S]
    Portal --> Admin[👑 Admin / Management]

    Planning -- "Job No / Area Lists / Targets" --> Admin
    Planning -- "Approved Area Lists" --> Dispatch
    Admin -- "Approve / Revise" --> Planning
    Planning -- "Location Edit Requests" --> Accounts
    Accounts -- "Unlock 48h Window" --> Planning
    Purchase -- "Stock Receipts (IGR / Rollback)" --> Stock[(📦 Branch Stock)]
    Consumption -- "Deduct Raw Materials & Scrap" --> Stock
    Purchase -- "PO / WO / BPR" --> Accounts
    Dispatch -- "Cumulative Reports & DC" --> Accounts
    OpAdmin -- "Staff Cost / Overheads" --> Accounts
    Accounts -- "Receivable / Payable / Turnover / MIS" --> Balance[(⚖️ Financial Reports)]
    Maint -- "Breakdowns & Spares PO" --> Admin
    Admin -- "Assign Work Orders" --> Maint
    Admin -- "FY Archive ZIP & Cleanup" --> Archive[(🗄️ Backup & Restart)]
```

---

## ✨ Key Highlights & Capabilities

- **Two-Tier Authentication Pipeline**: External perimeter gate firewall combined with role-authenticated portal credentials.
- **Multi-Branch Isolation**: Strict separation of project records, material stores, stock logs, machine registries, and notifications between **Maalur** and **Haryana** branches, with global visibility for Top Management / Admin.
- **Preventive & Breakdown Machine Maintenance Management System**:
  - Pre-registered catalog of **65 manufacturing machines** with serial numbers, installation dates, makes, locations, and maintenance spend.
  - Three-tier technical checklists: **Mechanical** (General, Pneumatic, Hydraulics), **Electrical**, and **Electronics**.
  - Dynamic searchable dropdowns for all makes and machines.
  - Granular role separation: **Admin** exclusively assigns work orders; **Maintenance Department** logs breakdowns, conducts inspections, and records repairs; **Manager** monitors view-only.
- **Synchronized Dual-Scroller UI (Top & Bottom)**: High-fidelity Windows/WebKit horizontal scrollbars with interactive stepper buttons (`◀` and `▶`), light track, and dark rounded pill thumb across Purchase (PO, WO, IGR, BPR), Consumption, Accounts, and Maintenance tables.
- **Uniform Department Grid Home Screens**: Harmonized tile layouts across Admin (`Admin Home`), Manager (`Manager Home`), and Department logins (`Home`) with a single unified Design System (`tokens.css`, `icons.js`, `components.css`, `ui-shell.js`), Light/Dark theme support, role-based visual tiers, and zero stray floating text.
- **Role-Specific Interactive Guide Book**: Built into the Design System header (`Guide Book`), defaulting to the logged-in portal's step-by-step instructions (with a switcher dropdown on Admin/Manager to view Manager and branch Department guide books).
- **EH&S Statutory Records & Periodicity Compliance**: 6 Safety Record formats, 11 periodic HSE Checklists (Daily, Weekly, Monthly, Yearly), real-time `Pending` yellow-item sync tab, and sheet view/download.
- **WhatsApp-Style Notification Replies & Sent/Received Separation**: Clicking **Reply** on any notification pins/quotes the original message inside the Send Notification modal, automatically resolves and locks the target recipient(s), and cleanly routes department-generated alerts into that department's **Sent** tab rather than **Received**.
- **Location-Level 48-Hour Auto-Lock**: Project locations created by Planning feature an independent 48-hour editing window. After 48 hours, locations auto-lock and require explicit authorization from Admin, Manager, or Accounts to unlock.
- **Independent Floor / Location Accordion Controls**: Floor-level arrow toggles (`▶ / ▼`) allow expanding and collapsing each floor's details independently within project records.
- **Interactive Multi-Sheet Drawing & Area List Viewer**: In-browser rendering of `.xlsx`, `.pdf`, and image drawings with high-resolution scaling, sheet switching, duct number search (`🔢 Duct No.`), and zoom controls.
- **Work Order (WO) Clamped Descriptions**: Technical descriptions in Work Orders are clamped to 2 lines with interactive **"Read More" / "Read Less"** toggles for optimal scannability.
- **Streamlined Factory Consumption Interface**: Standardized uniform column headers and an expandable/collapsible Action & Lock column with arrow toggles (`▶ / ◀`) defaulted to collapsed.
- **Comprehensive Accounts, Turnover & 15-Sheet MIS Suite**:
  - **Commercial Data Entry & Export**: Basic amount, transport billed/expense, CGST/SGST, round-off, grand total, and customer name with color-coded Excel download.
  - **Accounts Payable (AP) — PO & WO**: Multi-tab tracking (**PO Advance / Pending / Overdue** + **WO Advance / Pending / Overdue**) with real-time due days, weekly payment aging, and styled Excel export with a dedicated `WO` sheet.
  - **Accounts Receivable (AR)**: Per-invoice received status tracking (even across shared OTF or site names), opening balances, pending receivables, and overdue days.
  - **Billing Data, Amount Paid, Amount Received & Outstanding Statement**: Color-coded Excel downloads matching company templates.
  - **28-Sheet Turnover Data & 15-Sheet MIS Data**: Automated financial year workbooks (`MIS Dashboard`, `MIS Monthly Summary`, `Sales`, `Purchase`, `Staff Cost`, `Factory Overhead`, `Admin & Finance Cost`, `Stock`, `Capital Expenditure`, `Detailed`, `Coil and Insulation`, etc.) using dynamic `SUMIFS` formulas, Operations & Administration cost routing, and backup manual input modals inside the Admin **📊 MIS** tab.
- **Dispatch Click-and-Drag Selection & Formatted Cumulative Report**:
  - Interactive hold-and-drag box selection for duct parts, batch-wise dispatch tracking (`Status A, B, C...`), and **ExcelJS** Cumulative Dispatch Excel download preserving the *DUCT MEASUREMENT / PACKING LIST* layout, borders, and embedded CamDuct logo.
- **Attendance Upload & Purchase Safeguards**:
  - Daily Attendance `.xlsx` workbook upload across **Staff**, **SUISPL**, **ABSIPL**, and **Security**; editable **In Stock** balances; IGR deletion rollback restoring exact prior stock quantities; mandatory validation in PO/WO; and uniform BPR multi-item entry.
- **FY Archive, Live `data.json` Snapshot & Year-End Cleanup**:
  - One-click all-department **FY Archive ZIP** export, **Download Live `data.json`** snapshot backup, and safe **Year-End Cleanup** that removes completed projects, settled transactions, and old uploads while preserving incomplete work and master stock.
- **Standardized Enterprise Pagination Widget**: Right-aligned pill pagination widget (`1–50 of X < >`) placed directly above table columns across all departments and subtabs.
- **Database Size Optimization & Safeguards**: `server/data.json` optimized from 61 MB down to 0.81 MB with automated notification capping (max 300 entries) in `server/db.js`.

---

## 🏗️ System Architecture & Technology Stack

```
┌─────────────────────────────────────────────────────────────┐
│                      Frontend Layer                         │
│  - Vanilla HTML5, Modern CSS3 (Glassmorphism & CSS Grid)    │
│  - Modular ES6+ JavaScript (auth.js, machine-maintenance.js)│
│  - SheetJS (XLSX) In-Browser Document & Duct Parser         │
│  - Custom Searchable Dropdown & Dual-Scroller Engines       │
└──────────────────────────────┬──────────────────────────────┘
                               │ HTTP / REST / JSON
┌────────────────────────────────────────▼────────────────────────────┐
│                    Node.js Express Backend                          │
│  - Express 4.x REST API Engine                                      │
│  - JWT (JSON Web Tokens) with 12h Stateful Expiration               │
│  - Multer Multi-Part Storage Engine for CAD/Drawings/Excel          │
│  - Custom Tally Sheet Normalization Parser (tallyParser.js)         │
│  - Machine Maintenance Route Controller (machine_maintenance.js)    │
│  - Dynamic Port Conflict Resolver                                   │
└──────────────────────────────┬──────────────────────────────────────┘
                               │ SQLite-Compatible Object Engine
┌──────────────────────────────▼──────────────────────────────┐
│                  Data Persistence Layer                     │
│  - db.js SQL Mock Engine (Prepared Statements & AST Filter) │
│  - Atomic JSON File Storage (data.json)                     │
│  - Automatic Notification Buffer Bounding (max 300)         │
│  - Branch-Isolated Material & Machine Masters               │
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
| **Backend** | Excel & Archive Engine | `exceljs`, `xlsx-js-style`, `xlsx`, `server/utils/zipUtil.js` | Multi-sheet formula workbooks, logo embedding & ZIP archives |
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
    participant Dept as 🏢 Target Home

    User->>Gate: Submit Gate Credentials (camduct / camduct@2024)
    Server-->>Gate: Validated -> Returns Gate JWT Token (12h)
    Gate->>Portal: Redirects to Entry Portal
    User->>Portal: Submit Role Credentials (e.g. maintainance_maalur / maint@24)
    Server-->>Portal: Validated -> Returns Role JWT Token (12h)
    Portal->>Dept: Redirects to Planning / Purchase / Maintenance / Home
```

1. **Tier 1 — Gate Security**: Protects the entire company boundary against unauthorized external network access.
2. **Tier 2 — Departmental Role Authentication**: Authenticates role identity, branch jurisdiction, and active power delegation.

---

## 👥 Roles, Branches & Access Matrix

| Role Identifier | Role Name | Branch Scope | Primary Capabilities |
|---|---|---|---|
| `admin` | System Administrator / Owner | Global (All Branches) | Full read/write, Review approvals, Power delegation, **Exclusive Work Order Assignment**, Password management, Location unlocks |
| `manager` | Branch Manager | Branch (`maalur` / `haryana`) | Branch supervision, View-only monitoring across Maintenance, Project review, Location unlocks, Department oversight |
| `planning` | Planning Department | Branch (`maalur` / `haryana`) | Job No generation, Location creation, Drawing & Area list uploads, Billing & Insulation quantities, Edit requests |
| `purchase` | Purchase Department | Branch (`maalur` / `haryana`) | Purchase Orders (PO), Work Orders (WO), Inward Goods Receipts (IGR), Bill Processing Registers (BPR), Rate Enquiries |
| `consumption` | Consumption Department | Branch (`maalur` / `haryana`) | Raw material & consumable deductions, Stock consumption logging, Column lock toggling |
| `accounts` | Accounts Department | Branch (`maalur` / `haryana`) | Financial ledgers (AP/AR/Billing/Paid/Received/Balance), Tally uploads, Planning Requests queue & Location unlocks |
| `maintainance` | Maintenance Department | Branch (`maalur` / `haryana`) | 65-Machine registry, Breakdown reporting, Inspection execution, Repair logs, Schedule management, Checklist config |
| `operation_admin`| Operation & Administration | Branch (`maalur` / `haryana`) | Operational overheads, Administrative workflows, Facility operations |
| `security` | Gate / Logistics | Branch (`maalur` / `haryana`) | Gate pass logs, Delivery verification, Inward parcel tracking |
| `gate` | Perimeter Firewall | Company-wide | Initial firewall authentication |

---

## 📑 Departmental Modules & Workflows

---

### 1. 📐 Planning Department

The Planning Department is the origin of every manufacturing order.

#### Core Planning Features:
- **Intelligent Sequence Job Numbers**: Automatically generates formatted sequences (e.g., `#CD-KNND-26-001`, `#CD-OTH-26-002`) with multi-location support.
- **Floor-Level Accordion Arrow (`▶ / ▼`)**: Independent expand/collapse toggle for each floor's items, drawings, and billing specifications.
- **48-Hour Location Edit Window**: Green badge `✏️ Editable` transitioning to red badge `🔒 Locked` after 48h with one-click `🔒 Request for Edit`.
- **Interactive Document & Excel Viewer**: Multi-sheet tabs, duct search (`🔢 Duct No.`), zoom (`30% - 250%`), and auto **Fit Width**.

---

### 2. 🛒 Purchase & Procurement Department

The Purchase module handles the complete procurement, stores, and attendance lifecycle:
- **Purchase Orders (PO)**: Vendor PO generation with mandatory delivery date validation, rate, tax, and advance payment terms.
- **Work Orders (WO)**: Contractor fabrication orders with mandatory project/work date, invoice date/number, site name, inline vendor creation, **2-line clamped descriptions**, and **"Read More" / "Read Less"** toggles.
- **Inward Goods Receipt (IGR)**: Consignment recording, physical verification, challan uploads, and **automatic stock rollback** when an IGR entry is deleted.
- **Bill Processing Register (BPR)**: 3-way invoice matching against IGR/PO with separate invoice number & date fields, inline supplier/item addition, and contractor address.
- **Stock & Balance Management**: Editable **In Stock** balances for Purchase & Consumption users across Raw Materials, Consumables, Electric Materials, and Tools.
- **Daily Attendance**: Upload daily Attendance Excel workbooks and track **Staff**, **SUISPL**, **ABSIPL**, and **Security** attendance records.
- **Dual-Scroller Sync**: Synchronized top and bottom horizontal scrollers across PO, WO, IGR, and BPR.

---

### 3. ⚡ Consumption & Scrap Management

The Consumption Department tracks factory-floor stock depletion and scrap:
- **Material-Specific Formulas**: Accurate consumption in Kg and Sqmt based on material type/gauge, plus Scrap in Kg and net scrap balance tracking.
- **Real-Time Deductions**: Deduct raw sheet metal and consumables against specific Job Numbers and locations, with editable **In Stock** balances.
- **Collapsible Action & Lock Column**: Interactive toggle arrow (`▶ / ◀`), defaulted to collapsed for high workspace density.
- **Dual-Scroller Sync**: Synchronized top and bottom scrollbars for wide ledger inspection.

---

### 4. 🚚 Dispatch Department

The Dispatch module manages finished duct deliveries from factory to site:
- **Hold-and-Drag Selection**: Click, hold, and drag across duct boxes to select multiple items quickly for dispatch.
- **Batch Dispatch Tracking**: Assigns sequential dispatch batches (`Status A, B, C...`) with DC No, Dispatch Date, Vehicle No, Driver/Transporter, and cumulative quantities.
- **Formatted Cumulative Dispatch Report (`.xlsx`)**: Powered by **ExcelJS**, exporting both the `Cumulative Report` summary and the `Area_<location>` sheet matching the **DUCT MEASUREMENT / PACKING LIST** template with borders, wrapped headers, and embedded CamDuct logo.

---

### 5. 💼 Accounts, Turnover & MIS Finance Suite

The Accounts module manages payables, receivables, billing, commercial entries, collections, reconciliation, Turnover, and MIS reporting:
1. **Commercial Data Entry**: Basic amount, transport billed/expense, CGST/SGST, round-off, grand total, and customer name with color-coded Excel export.
2. **Accounts Payable (AP) — PO & WO**: **PO Advance / Pending / Overdue** and **WO Advance / Pending / Overdue** tabs with real-time due days, weekly aging, and styled Excel download (including a `WO` sheet).
3. **Accounts Receivable (AR)**: Per-invoice received status tracking (even under shared OTF or site names), opening amounts, pending balances, and overdue days.
4. **Billing Data (Tally Sales Register)**: Ingests monthly sales registers with multi-column metadata parsing and color-coded Excel export.
5. **Amount Paid & Amount Received**: Tracks supplier disbursements, client collection receipts, and settlement vouchers.
6. **Outstanding Statement & Balance Summary**: Reconciled payable/receivable statement export matching company templates.
7. **28-Sheet Turnover Data & 15-Sheet MIS Data**: Automated financial year Excel workbooks with dynamic `SUMIFS` formulas across `MIS Dashboard`, `MIS Monthly Summary`, `Sales`, `Purchase`, `Staff Cost`, `Factory Overhead`, `Admin & Finance Cost`, `Stock`, `Capital Expenditure`, `Detailed`, and `Coil and Insulation`.
8. **Planning Requests Queue**: Inspects pending location edit requests with one-click `🔓 Unlock` functionality.

---

### 6. 🛠️ Machine Maintenance Management System

A preventive and breakdown maintenance management system designed specifically for industrial duct manufacturing operations.

```mermaid
graph TD
    subgraph MachineMaintenanceSuite [🛠️ Machine Maintenance Module]
        DASH[1. Maintenance Home & KPIs]
        REG[2. Machine Register - 65 Machines]
        INSP[3. Technical Inspection Checklists]
        CONF[4. Checklist Configuration Engine]
        SCH[5. Maintenance Schedules]
        WO[6. Breakdown Work Orders]
        SP[7. Spare Parts & History Details]
    end

    REG --> INSP
    CONF --> INSP
    SCH --> INSP
    WO --> |Assign Tech - Admin Only| Tech[Technician Execution]
    Tech --> |Log Repair - Spares & Cost| WO
    INSP --> SP
```

#### Key Functional Submodules:

1. **Machine Register (65 Manufacturing Machines)**:
   - Pre-loaded with all factory machines across production lines (SLM-01, VPCM-01, AC-01, etc.).
   - Attributes: Tag Number, Machine Name, Make, Quantity, Department, Location/Bay, Installation Date, Serial Number, Responsible Person, Status (`Operational`, `Under Maintenance`, `Out of Service`, `Not in Use`), Maintenance Spent, Last & Next Maintenance.
   - **Dynamic Make Filter**: Searchable dropdown automatically populates all unique manufacturer makes and incorporates newly registered machine makes instantly.

2. **Technical Inspection Checklists (3 Inspection Domains)**:
   - **Domain 01: Mechanical**:
     - *General Maintenance (12 Checks)*: Cleaning, Screw Tightness, Stroke, Belt Condition, Greasing, Oil Level, Lubrication, Coolers, Plasma Cutting, Welding, Joint Status, Heater Status.
     - *Pneumatics (4 Checks)*: Air Pressure, Filter Cleaning, Oil Refilling, Valves.
     - *Hydraulics (5 Checks)*: Pump Health, Motor Temperature, Oil Status, Oil Temperature, Leakage.
   - **Domain 02: Electrical (10 Checks)**:
     - Motor Temperature, Relay Health, Transformer Health, Contactor Status, Switch Status, Sensor Health, Input Voltage, Current Status, Energy Consumption, Cable Status.
   - **Domain 03: Electronics (5 Checks)**:
     - Servo Motor Status, VFD Status, Display Status, Sensors, Encoder Status.
   - **Inspection Form Execution**:
     - Interactive **Pass / Fail / NA** toggle buttons.
     - Actual reading inputs with units (Bar, °C, V, A, kWh).
     - Observations and domain remarks.
     - **Clean Form Reset**: On clicking **"✓ Complete & Save Inspection"**, the inspection is saved, data refreshes, and the form resets cleanly to `-- Choose Machine --` with the initial guide placeholder without jumping away to other tabs.

3. **Checklist Configuration Engine**:
   - Tailors checklists per machine (e.g., Plasma cutters enable plasma checks; mechanical benders disable electronic checks; hydraulic presses enable hydraulic checks).
   - Add custom checkpoints to any category/subcategory.
   - Activate or deactivate standard checkpoint templates safely while preserving historical records.

4. **Maintenance Scheduling**:
   - Tracks **Weekly**, **Monthly**, and **Yearly** preventive maintenance schedules.
   - Dynamic filtering by Frequency and Schedule Status (`Scheduled`, `Due Soon`, `Overdue`, `Completed`).
   - One-click **"Start Inspection"** from scheduled tasks.

5. **Breakdown Work Orders & Strict Role Governance**:
   - **Admin Only**: Authorized to assign reported work orders to technicians (`Assign Tech` modal). Manager and Maintenance Department cannot assign.
   - **Maintenance Department ("🔧 Fixed" Action & Machine Restoration)**: Once Admin assigns the technician, the action changes to a green **"🔧 Fixed"** button for the Maintenance Department. Clicking and submitting repair details immediately marks the work order `Fixed`, restores the machine status back to `Operational` in the register, updates total maintenance expenditure, and removes it from active breakdown and critical lists across all dashboards.
   - **Manager**: View-only monitoring across all work orders and machine logs. Admin and Manager do not perform maintenance data entry.

6. **Spare Parts Catalog & Purchase Department Integration**:
   - **➕ Add Spare Part**: Direct catalog registration modal for new mechanical parts, electrical components, hydraulic valves, fluids, tools, and hardware with custom code, category, unit, unit rate, and minimum stock threshold.
   - **📦 Order Spares (PO Entry) & Admin Approval Workflow**: Maintenance Department generates official PO entries for spare parts, tools, and consumables.
     - **Status Flow**: When generated, the PO is initially saved with status `⏳ Pending Admin Approval` (`moderation_status: 'pending'`).
     - **Purchase Department Integration**: Real-time display under the **⚙️ Spare Tools** PO subtab in Purchase Department. Non-admin purchase staff can view all PO details in real time but do not perform approval/rejection tasks.
     - **Admin Moderation**: Admin reviews the PO under Purchase Dept -> PO -> Spare Tools subtab with `✅ Approve`, `❌ Reject`, or `🔁 Revise` actions.
     - **Automated Stock Increment**: Upon Admin approval, the ordered spare parts stock in the Maintenance Catalog is automatically credited and updated, and a notification is dispatched back to Maintenance.
     - **Watermark Compliance**: Pending and revision POs bear the official `DRAFT` watermark; rejected POs bear `NOT APPROVED`; and approved POs produce clean, official purchase orders.
   - **Spare Parts & Tools Purchase Orders Table**: Real-time tracking table in Maintenance Department under *Spare Parts & History* showing PO Number, Date, Part Name, Category, Quantity, Unit Rate, Total Cost, Supplier, and Live Admin Approval Status with full PO details view.
   - **Full Inspection Details Modal**: Clicking **"View"** in history displays the complete inspection record, checkpoint statuses, measurements, observations, and technician notes.

---

### 7. 🏢 Operation and Administration Department

- Accessible via role `operation_admin` (`opadmin_maalur` / `opadmin@24`).
- **Petty Cash Management**: Denomination note-count & physical total calculation without opening limits.
- **Staff & Welfare Vouchers**: 24-hour edit/delete window with automated notifications to Admin and Manager.
- **Operations & Overheads Excel Export**: Styled multi-sheet workbook export shared with Accounts' Maintenance & Operational Overheads Summary, plus automatic routing of Staff Cost, Factory Overhead, and Admin Cost entries into the 15-sheet **MIS Data** workbook.

---

### 8. 🛡️ Admin & Management Portal, Overviews & FY Archive

The executive Home provides centralized operational oversight:
- **Unified Sidebar & Department Overviews**: Dedicated overview panels for Planning, Purchase, Consumption, Accounts, Dispatch, Balance, Scrap, Operation & Administration, Maintainance, Security, EH&S, **Turnover Data**, and **MIS** (with backup input modals for Opening/Closing Stock, Staff Cost, Provisions, Factory Fixed Bills, and Capital Expenditure).
- **Project Approval Engine**: One-click approval (`✅ Approve`), revision request (`🔄 Revise`), or rejection (`❌ Reject`).
- **Power Delegation (Admin Authority)**: Top management can delegate Admin permissions to Branch Managers per branch (`REVERT POWER` in top bar).
- **FY Archive, Live `data.json` Backup & Year-End Cleanup**: Downloads all department Excel reports and disk uploads as a single ZIP, exports live `server/data.json` snapshots, and safely cleans completed projects and settled transactions while protecting incomplete work and master stock.
- **User Management**: Staff user creation, branch assignment, and password resets.

---

### 9. 🔔 Notifications, Reply Threading & Broadcast Alert Engine

A real-time messaging and alert infrastructure spanning Admin, Manager, and every department:
- **Clean Sent vs. Received Isolation**: Notifications and automated schedule/due alerts generated by a department (such as EH&S Schedule Monitor, Accounts Payable due alerts, Planning, Purchase, Consumption, Dispatch, and Maintainance alerts) are attributed to that department's sender identity so they appear under the department's **Sent** tab (and never clutter its **Received** tab), while Admin and Manager receive them normally.
- **WhatsApp-Style Reply & Pinned Quote Preview**: Every notification row displays a **Reply** action beside its sender/timestamp metadata. Clicking **Reply** opens the Send Notification modal with the original message pinned/quoted, automatically resolves and locks the right recipient(s) (sender user or branch department), and preserves quoted context in both Received/Sent lists and the Notification Details modal.
- **Custom Broadcast Messages & Configurable Validity**: Targeted alerts by user, multi-select recipients, or company-wide broadcast with configurable expiration periods (`1day` to `1year`).

---

## 🎨 Unified Enterprise UI, Role Tiers & Interactive Guide Book

All portals share a token-driven UI layer (`tokens.css`, `icons.js`, `components.css`, `ui-shell.js`) with **Light / Dark** mode switching:
- **Unified Sidebar, Breadcrumbs & Global Quick Jump**: Left navigation labeled **Home**, Overview, and permitted modules; breadcrumbs (`CamDuct KNND > Branch > Home`); and Quick Jump module search.
- **Role-Based Visual Tiers**:
  - **Tier 1 — Admin**: Deep Indigo accent, high-contrast executive sidebar, solid CTAs, power delegation controls.
  - **Tier 2 — Manager**: Crisp Slate Blue accent, view-only oversight focus.
  - **Tier 3 — Departments**: Clean Teal accent shared uniformly across all department portals.
- **Interactive Guide Book (`public/js/guide-book.js`)**: Accessible from `style-guide.html` (via the **Guide Book** button), showing step-by-step plain-language walkthroughs for **Admin** (with dropdown to inspect **Manager** and all branch departments), **Manager** (with dropdown for branch departments), and each individual **Department**.

---

## 🔄 Synchronized Dual-Scroller UI (Top & Bottom)

All data-intensive tables feature synchronized top and bottom horizontal scrollbars styled after Windows/WebKit design standards:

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

- **Features**:
  - Stepper arrow buttons (`◀` decrement and `▶` increment) at both edges.
  - Dark rounded pill thumb (`#8b8b8b` default, `#64748b` hover).
  - Bidirectional 1-to-1 synchronized scrolling.
  - Active across: Purchase (PO, WO, IGR, BPR), Consumption, Accounts, and Machine Register.

---

## 📄 Enterprise Pagination System

- **Standard**: 50 items per page with right-aligned `start–end of total < >` controls.
- Continuous sequential numbering across pages.
- Preserved cleanly across tab switches and filters.

---

## 📊 Database Architecture, Optimization & Persistence

The database operates through `server/db.js` backed by `server/data.json`:

### Performance & Size Optimization
- Historical notification logs were pruned from **95,000+ entries (61 MB)** down to **150 entries (0.81 MB)**.
- Added an automatic bounding safeguard in `server/db.js` (`saveData()`):
  ```javascript
  function saveData() {
    if (Array.isArray(data.notifications) && data.notifications.length > 300) {
      data.notifications = data.notifications.slice(-300);
    }
    fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), 'utf-8');
  }
  ```
- Ensures GitHub file size limits (50 MB warning / 100 MB block) are permanently respected.

---

## 🌐 API Route Reference

### 🔑 Authentication (`/api/auth`)
| Method | Route | Access | Description |
|---|---|---|---|
| `POST` | `/api/auth/gate` | Public | First-tier gate firewall verification |
| `POST` | `/api/auth/login` | Gate Token | Second-tier role & branch login |
| `GET` | `/api/auth/me` | Bearer Token | Retrieves user session & active power delegation |
| `POST` | `/api/auth/logout` | Bearer Token | Terminates session |

### 🛠️ Machine Maintenance (`/api/machine-maintenance`)
| Method | Route | Access | Description |
|---|---|---|---|
| `GET` | `/api/machine-maintenance/machines` | Authenticated | Lists machines with branch, search, status, and make filters |
| `POST` | `/api/machine-maintenance/machines` | Maintenance Dept | Registers a new machine |
| `PUT` | `/api/machine-maintenance/machines/:id` | Maintenance Dept | Updates machine specifications or status |
| `GET` | `/api/machine-maintenance/templates` | Authenticated | Fetches master inspection templates (Mechanical, Electrical, Electronics) |
| `POST` | `/api/machine-maintenance/templates/check` | Admin Only | Adds a custom checkpoint to the master template |
| `DELETE`| `/api/machine-maintenance/templates/check/:id` | Admin Only | Deactivates a checkpoint in the template |
| `GET` | `/api/machine-maintenance/machines/:id/checklist`| Authenticated | Retrieves tailored checklist for a specific machine |
| `PUT` | `/api/machine-maintenance/machines/:id/checklist`| Maintenance Dept | Updates custom active/inactive checklist for a machine |
| `GET` | `/api/machine-maintenance/inspections` | Authenticated | Lists completed inspection logs |
| `POST` | `/api/machine-maintenance/inspections` | Maintenance Dept | Submits a completed inspection with readings and remarks |
| `GET` | `/api/machine-maintenance/schedules` | Authenticated | Lists maintenance schedules with frequency & status filters |
| `POST` | `/api/machine-maintenance/schedules` | Maintenance Dept | Creates a new maintenance schedule |
| `PUT` | `/api/machine-maintenance/schedules/:id` | Maintenance Dept | Updates or completes a schedule |
| `GET` | `/api/machine-maintenance/work-orders` | Authenticated | Lists breakdown work orders |
| `POST` | `/api/machine-maintenance/work-orders` | Maintenance Dept | Reports a machine breakdown work order |
| `PUT` | `/api/machine-maintenance/work-orders/:id/assign` | **Admin Only** | Assigns technician, priority, and target date |
| `PUT` | `/api/machine-maintenance/work-orders/:id/repair` | Maintenance Dept | Logs repair completion, spare parts consumed, cost & hours |
| `GET` | `/api/machine-maintenance/spare-parts` | Authenticated | Lists spare parts inventory and stock |
| `GET` | `/api/machine-maintenance/dashboard-stats` | Authenticated | Retrieves real-time KPI metrics for dashboard |

### 📐 Planning (`/api/planning`)
| Method | Route | Access | Description |
|---|---|---|---|
| `GET` | `/api/planning/next-job-no` | Planning / Admin | Calculates sequence or reuses Job No |
| `GET` | `/api/planning/projects` | Authenticated | Lists projects filtered by branch |
| `POST` | `/api/planning/projects` | Planning / Admin | Creates project / location entry with files |
| `PATCH` | `/api/planning/projects/:id/review` | Admin Only | Approves, rejects, or requests revision |
| `POST` | `/api/planning/projects/:id/unlock-location` | Admin / Mgr / Accounts | Unlocks location with a new 48-hour window |

### 🛒 Purchase & Procurement (`/api/purchase`)
| Method | Route | Access | Description |
|---|---|---|---|
| `GET` | `/api/purchase/po` | Purchase / Admin | Lists Purchase Orders |
| `POST` | `/api/purchase/po` | Purchase / Admin | Creates a Purchase Order |
| `GET` | `/api/purchase/wo` | Purchase / Admin | Lists Work Orders |
| `POST` | `/api/purchase/wo` | Purchase / Admin | Creates a Work Order |
| `GET` | `/api/purchase/igr` | Purchase / Admin | Lists Inward Goods Receipts |
| `GET` | `/api/purchase/bpr` | Purchase / Admin | Lists Bill Processing Registers |

### ⚡ Consumption (`/api/consumption`)
| Method | Route | Access | Description |
|---|---|---|---|
| `GET` | `/api/consumption/entries` | Consumption / Admin | Retrieves stock consumption log |
| `POST` | `/api/consumption/entry` | Consumption / Admin | Logs raw material / consumable deduction |

### 💼 Accounts & Finance (`/api/accounts`)
| Method | Route | Access | Description |
|---|---|---|---|
| `GET` | `/api/accounts/payable-data` | Accounts / Admin | Retrieves Accounts Payable with PO enrichment |
| `POST` | `/api/accounts/upload-payable` | Accounts Only | Ingests and parses AP Tally Excel sheet |
| `GET` | `/api/accounts/receivable-data` | Accounts / Admin | Retrieves Accounts Receivable records |
| `GET` | `/api/accounts/billing-data` | Accounts / Admin | Retrieves Tally Sales Register records |
| `GET` | `/api/accounts/paid-data` | Accounts / Admin | Retrieves Amount Paid disbursement records |
| `GET` | `/api/accounts/received-data` | Accounts / Admin | Retrieves Amount Received collection records |
| `GET` | `/api/accounts/balance-data` | Accounts / Admin | Retrieves reconciled balance comparison data |
| `GET` | `/api/accounts/turnover-data` | Accounts / Admin | Computes Turnover analytics for Admin Overview |
| `GET` | `/api/accounts/download-turnover` | Accounts / Admin | Downloads 28-sheet Turnover Data `.xlsx` workbook |
| `GET` | `/api/accounts/mis-data` | Accounts / Admin | Computes 12-month MIS summary & KPIs |
| `GET` / `POST` | `/api/accounts/mis-inputs` | Accounts / Admin | Reads/saves manual MIS backup inputs (`Stock`, `Staff Cost`, `Provisions`, `CapEx`) |
| `GET` | `/api/accounts/download-mis` | Accounts / Admin | Downloads 15-sheet MIS Data `.xlsx` workbook |

### 🚚 Dispatch & 📦 FY Archive (`/api/dispatch`, `/api/archive`)
| Method | Route | Access | Description |
|---|---|---|---|
| `GET` | `/api/dispatch/projects/:jobNo/report/excel` | Dispatch / Admin | Downloads ExcelJS-formatted Cumulative Dispatch `.xlsx` with logo & borders |
| `GET` | `/api/archive/download-fy-zip` | Admin Only | Downloads complete Financial Year ZIP archive across all departments |
| `GET` | `/api/archive/download-db` | Admin Only | Downloads live `server/data.json` snapshot |
| `POST` | `/api/archive/clean-fy-data` | Admin Only | Safely cleans completed projects, settled transactions & uploads for new FY |

---

## 📁 Directory Structure

```
CamDuct_KNND/
├── package.json                     # Project metadata, dependencies & scripts
├── README.md                        # Complete system documentation
│
├── public/                          # Frontend UI assets & application pages
│   ├── index.html                   # Tier-1 Gate Authentication interface
│   ├── portal.html                  # Tier-2 Role-based login interface
│   ├── admin-dashboard.html         # Executive Admin Home portal
│   ├── manager-dashboard.html       # Branch Manager Home portal
│   ├── dept-dashboard.html          # Department Home hub
│   ├── planning.html                # Planning Department application page
│   ├── purchase.html                # Purchase & Procurement application page
│   ├── consumption.html             # Factory Store & Consumption page
│   ├── accounts.html                # Accounts Department & Finance Suite
│   ├── machine-maintenance.html     # Preventive & Breakdown Maintenance Suite
│   ├── maintenance.html             # Operation & Administration expenses page
│   ├── style-guide.html             # Design System & Interactive Guide Book page
│   │
│   ├── css/                         # Design system stylesheets
│   │   ├── tokens.css               # Design tokens, color palettes & Light/Dark variables
│   │   ├── base.css                 # Core resets, typography & dual-scrollers
│   │   ├── components.css           # Unified buttons, modals, tabs, tables & notification styles
│   │   ├── dashboard.css            # Home tile grid styling & power modals
│   │   ├── login.css                # Gate & Portal authentication styles
│   │   ├── planning.css             # Planning card styles, drawing pills & badges
│   │   ├── purchase.css             # Purchase forms, registers & WO clamp styles
│   │   ├── consumption.css          # Consumption layout & collapsible columns
│   │   ├── accounts.css             # Ledgers, tab system & pagination styling
│   │   ├── maintenance.css          # Operation & Administration styling
│   │   └── machine-maintenance.css  # Checklists, domain cards, badges & searchable dropdowns
│   │
│   └── js/                          # Client-side business logic
│       ├── icons.js                 # Unified stroke SVG icon library (`ErpIcons`)
│       ├── ui-shell.js              # Collapsible sidebar, breadcrumbs, Quick Jump & role tiers
│       ├── guide-book.js            # Role-specific interactive ERP Guide Book content
│       ├── auth.js                  # Token management, navigation, notifications & Reply modal
│       ├── planning.js              # Planning lifecycle, Excel viewer & 10h locks
│       ├── purchase.js              # PO/WO/IGR/BPR logic & stock synchronization
│       ├── consumption.js           # Material consumption logs & stock deduction
│       ├── accounts.js              # Ledgers, Tally uploads & Planning Requests
│       ├── scrap.js                 # Scrap ledger & sales tracking
│       ├── maintenance.js           # Operation & Administration expense workflows
│       ├── machine-maintenance.js   # Machine registry, checklists, work orders & consumables
│       └── dashboard.js             # Home tile routing, power grants, Dispatch, Balance & EH&S
│
└── server/                          # Backend Node.js Express application
    ├── app.js                       # Server entry point, port management & middleware
    ├── db.js                        # Database mock layer, SQL parsing & bounded notifications
    ├── data.json                    # Atomic JSON storage database
    ├── middleware/
    │   └── auth.js                  # JWT token validation & role-guard middleware
    └── routes/
        ├── auth.js                  # Gate & role authentication endpoints
        ├── planning.js              # Planning endpoints, file uploads & location locks
        ├── purchase.js              # Procurement & material endpoints
        ├── consumption.js           # Consumption tracking endpoints
        ├── dispatch.js              # Section-wise dispatch & Cumulative Excel export
        ├── scrap.js                 # Scrap generation & sales endpoints
        ├── accounts.js              # Financial ledgers, Tally, Turnover & MIS endpoints
        ├── maintenance.js           # Operation & Administration endpoints
        ├── machine_maintenance.js   # Preventive & Breakdown Maintenance controller
        ├── ehs.js                   # EH&S Safety Records & HSE Compliance periodicity routes
        ├── archive.js               # FY Archive ZIP & Year-End cleanup routes
        └── users.js                 # Staff profiles, passwords, authority & notifications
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
   # Or directly:
   node server/app.js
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
| **Maintainance** | Factory Machine Maintenance | `maintainance_maalur` | `maintainance@24` | Maalur Branch |
| **Maintainance** | Factory Machine Maintenance | `maintainance_haryana` | `maintainance@24h` | Haryana Branch |
| **Dispatch** | Finished Goods Dispatch | `dispatch_maalur` | `dispatch@24` | Maalur Branch |
| **Dispatch** | Finished Goods Dispatch | `dispatch_haryana` | `dispatch@24h` | Haryana Branch |
| **Operation & Admin** | Operation & Administration | `opadmin_maalur` | `opadmin@24` | Maalur Branch |
| **Operation & Admin** | Operation & Administration | `opadmin_haryana` | `opadmin@24h` | Haryana Branch |
| **Security** | Gate / Logistics | `security_maalur` | `security@24` | Maalur Branch |
| **Security** | Gate / Logistics | `security_haryana` | `security@24h` | Haryana Branch |
| **EH&S** | Environment, Health & Safety | `ehs_maalur` | `EHS@24` | Maalur Branch |
| **EH&S** | Environment, Health & Safety | `ehs_haryana` | `EHS@24h` | Haryana Branch |

---

## 🔄 Maintenance, Backup & Operational Best Practices

### 1. Database Backups & Cloud Deployment
- The entire system state resides in `server/data.json` and `server/uploads/`.
- **Live Snapshot**: Admins can download `server/data.json` anytime from **FY Archive & Backup → 💾 Download Live `data.json`**, or download the full **FY Archive ZIP**.
- **Demo Hosting**: Deployable on **Render (Free)** using `npm install` and `node server/app.js` (`process.env.PORT || 5001`).
- **Production Hosting**: Recommended on a **DigitalOcean Droplet** (`2 GiB RAM / 50 GiB SSD`) with **PM2**, **Nginx**, and automated `data.json` backups so live data and uploads persist permanently.

### 2. Automated Notification Cap
- `server/db.js` enforces an automatic limit of 300 entries on notifications during `saveData()`, preventing storage bloat and ensuring sub-second git operations.

### 3. Document & Upload Storage
- Uploaded CAD files, area lists, drawings, and Tally Excel registers are stored in `server/uploads/`.
- Ensure periodic archiving of this directory alongside database backups.

### 4. Automatic Port Management
- `server/app.js` includes an automatic port clearing routine. If port `5001` is held by a dangling process from a previous session, it automatically frees the port upon server startup.

---

<div align="center">
  <sub><strong>CamDuct KNND Operations Platform</strong> &copy; 2024-2026. All Rights Reserved. Built for Industrial Engineering & Manufacturing Excellence.</sub>
</div>
