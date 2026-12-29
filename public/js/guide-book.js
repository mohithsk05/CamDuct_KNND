/**
 * guide-book.js — Role-Specific Easy-to-Read Interactive ERP Guide Books
 * Strictly read-only documentation: no business logic or state mutations.
 */
(function (global) {
  'use strict';

  const DEPT_LIST = [
    { key: 'planning', label: 'Planning', icon: 'clipboardList' },
    { key: 'purchase', label: 'Purchase', icon: 'shoppingCart' },
    { key: 'consumption', label: 'Consumption', icon: 'wrench' },
    { key: 'accounts', label: 'Accounts', icon: 'briefcase' },
    { key: 'dispatch', label: 'Dispatch', icon: 'truck' },
    { key: 'balance', label: 'Balance', icon: 'scale' },
    { key: 'scrap', label: 'Scrap', icon: 'recycle' },
    { key: 'operation_admin', label: 'Operation & Administration', icon: 'building2' },
    { key: 'maintenance', label: 'Maintainance', icon: 'settings' },
    { key: 'security', label: 'Security', icon: 'shield' },
    { key: 'ehs', label: 'EH&S', icon: 'hardHat' }
  ];

  const ROLE_GUIDES = {
    admin: {
      key: 'admin',
      title: 'Admin Portal Guide Book',
      badge: 'Full System Control',
      icon: 'crown',
      subtitle: 'Complete, simple step-by-step walkthrough for Admins — from signing in to managing branches, approvals, permissions, users, and yearly backups.',
      sections: [
        {
          heading: '1. Logging In (Step by Step)',
          icon: 'logIn',
          summary: 'Two quick security steps to open your Admin workspace.',
          steps: [
            { title: 'Company Gate Screen', text: 'Open the website, enter the company gate username and password, then click Access System.' },
            { title: 'Admin Entry Portal', text: 'Enter your Admin username and password, then click Sign In. You can click the eye icon to check your password.' },
            { title: 'Choose Your Branch', text: 'After login, select either Maalur or Haryana branch card to open its dedicated Home screen.' }
          ]
        },
        {
          heading: '2. Branch Selection & Power Delegation',
          icon: 'zap',
          summary: 'Control branches and temporarily hand over Admin power when away.',
          steps: [
            { title: 'Switch Branch Anytime', text: 'Click Switch Branch at the top-right of Admin Home (or Back in the top bar) to switch between Maalur and Haryana.' },
            { title: 'Transfer Admin Power', text: 'On the Branch Selection card, click Transfer Admin Power to temporarily elevate that branch Manager while Admin is away. Click again to revoke it.' },
            { title: 'Tile Power Settings', text: 'On each department tile, click the Power button to tick which other departments that role can access (or click Revert to remove access).' }
          ]
        },
        {
          heading: '3. Home Screen & Department Controls',
          icon: 'layoutGrid',
          summary: 'Every department in your selected branch is one click away from the Tile Grid or Left Sidebar.',
          steps: [
            { title: 'Overview', text: 'See branch-wide summaries across Planning, Purchase, Consumption, Accounts, Dispatch, Balance, Scrap, Overheads, Maintainance, and Security with Month/Year filters and Excel exports.' },
            { title: 'Planning Approvals', text: 'Review uploaded drawings and project details, then click Approve, Revise (with remarks), or Reject. Export Planning data by date range.' },
            { title: 'Purchase & Consumption', text: 'Approve or review POs, Work Orders, IGR/BPR Inventory, Low Stock alerts, Materials, Attendance, and Daily Consumption / Scrap recovery.' },
            { title: 'Accounts, Balance & Scrap', text: 'Inspect Tally AP/AR ledgers, Billing, Payments Paid/Received, Commercial sheets, Outstanding Statements, Live Stock Balances, and Scrap Sales.' },
            { title: 'Dispatch, Overheads & Maintainance', text: 'Track section-wise Dispatch challans & Area Lists, Operation & Admin petty cash/vouchers, and Machine Register, Inspections, Work Orders & Consumables.' },
            { title: 'Security & EH&S', text: 'Monitor Security gate status, EH&S Safety Records (6 formats), HSE Compliance checklists (Daily/Weekly/Monthly), and the Pending actions tab.' }
          ]
        },
        {
          heading: '4. Admin-Only System Tools',
          icon: 'archive',
          summary: 'Tools exclusively managed by Admin.',
          steps: [
            { title: 'FY Archive & Backup', text: 'Select a Financial Year (1 April to 1 April), click Download All Files as ZIP for safekeeping, and safely clean completed project storage.' },
            { title: 'Users Management', text: 'View all users in the selected branch, click Add User to create an account, reveal/reset passwords, or remove unwanted accounts.' }
          ]
        },
        {
          heading: '5. Top Bar & Daily Helpers',
          icon: 'bell',
          summary: 'Quick tools available on every screen.',
          steps: [
            { title: 'Notifications Bell & Reply', text: 'View Received alerts and Sent messages separately. Click Reply on any notification to quote it cleanly (like WhatsApp) with the sender auto-selected, click Mark all read, resize the panel, or click Send Notification to message anyone.' },
            { title: 'Left Sidebar & Quick Jump', text: 'Collapse/expand the left menu, filter modules by name, or use the top Quick Jump box to move between departments fast.' },
            { title: 'Light/Dark Mode, Refresh & Logout', text: 'Use the Sun/Moon icon to switch Light or Dark mode, Refresh to reload live data, and Logout when finished.' }
          ]
        }
      ]
    },

    manager: {
      key: 'manager',
      title: 'Manager Portal Guide Book',
      badge: 'Branch Oversight & Reports',
      icon: 'briefcase',
      subtitle: 'Simple, clear guide for Branch Managers — from signing in to reviewing every department, downloading reports, and handling delegated authority.',
      sections: [
        {
          heading: '1. Logging In (Step by Step)',
          icon: 'logIn',
          summary: 'Your account opens directly into your assigned branch.',
          steps: [
            { title: 'Company Gate Screen', text: 'Enter the gate username and password, then click Access System.' },
            { title: 'Manager Portal Sign In', text: 'Enter your branch Manager credentials and click Sign In. Your branch (Maalur or Haryana) loads automatically.' }
          ]
        },
        {
          heading: '2. Home Screen & View-Only Access',
          icon: 'layoutGrid',
          summary: 'Track all branch operations safely without accidental edits.',
          steps: [
            { title: 'Department Grid & Left Sidebar', text: 'Click any tile on Manager Home or use the left sidebar to inspect departments in your branch.' },
            { title: 'View-Only Safety', text: 'By default, Manager mode lets you inspect records, ledgers, machine histories, dispatch lists, and checklists without altering department entries.' },
            { title: 'Users List', text: 'Open the Users tile to view accounts active in your branch (when enabled by Admin).' }
          ]
        },
        {
          heading: '3. Checking Departments & Downloading Reports',
          icon: 'download',
          summary: 'Filter by month/year and download Excel or PDF reports.',
          steps: [
            { title: 'Overview & Pending Checks', text: 'Use the Overview tile to compare department numbers side-by-side, or open EH&S Pending to see yellow overdue/pending compliance items.' },
            { title: 'Date, Month & Year Filters', text: 'Pick a Month, Year, or From/To date range at the top of pages like Planning, Purchase, Consumption, Accounts, Dispatch, and Maintainance.' },
            { title: 'Excel & Area List Exports', text: 'Click Download Excel (.xlsx), Outstanding Statement, or Cumulative Report whenever you need offline copies for meetings.' }
          ]
        },
        {
          heading: '4. Temporary Admin Authority (If Granted)',
          icon: 'rotateCcw',
          summary: 'What changes when Admin temporarily transfers Admin Power to you.',
          steps: [
            { title: 'Branch Admin Mode', text: 'If Admin clicks Transfer Admin Power for your branch, you automatically receive Admin controls for that branch (approvals, power grants, FY archive).' },
            { title: 'REVERT POWER Button', text: 'A red REVERT POWER button appears in the top bar. Click it anytime to return Admin Authority back to the Admin.' }
          ]
        },
        {
          heading: '5. Top Bar & Daily Helpers',
          icon: 'bell',
          summary: 'Same clean controls on every screen.',
          steps: [
            { title: 'Notifications Bell & Reply', text: 'Click the bell to check Received alerts or Sent messages, click Reply on any alert to send a quoted response straight to the right sender/department, mark alerts read, or click Send Notification.' },
            { title: 'Theme, Back, Refresh & Logout', text: 'Switch Light/Dark theme with the Sun/Moon button, use Back to return to the tile grid, Refresh for fresh data, and Logout when done.' }
          ]
        }
      ]
    },

    planning: {
      key: 'planning',
      title: 'Planning Department Guide Book',
      badge: 'Projects & Drawings',
      icon: 'clipboardList',
      subtitle: 'Step-by-step guide for uploading drawings, submitting projects, entering quantities, and tracking approvals.',
      sections: [
        {
          heading: '1. Logging In & Workspace',
          icon: 'logIn',
          summary: 'Enter through Gate Login, then Planning credentials to open your branch Planning page.',
          steps: [
            { title: 'Company Gate & Portal Login', text: 'Sign in on the gate screen first, then enter your branch Planning username and password.' },
            { title: 'Filter by Month & Year', text: 'Use the Month and Year dropdowns at the top to view projects for a specific period or All Months / All Years.' }
          ]
        },
        {
          heading: '2. Uploading Drawings & Submitting Projects',
          icon: 'upload',
          summary: 'Create new project entries for Admin approval.',
          steps: [
            { title: 'Upload Drawing Zone', text: 'Drag and drop or click the Upload Drawing box (supports PNG, JPG, PDF, DWG, XLSX, DXF).' },
            { title: 'Fill Project Details', text: 'Enter Project Name, Customer Name, Place, Job No. (e.g. CD-KNND-26-001), OTF, and optional PO Product Items.' },
            { title: 'Submit for Approval', text: 'Click Submit for Approval. Status starts as Pending until Admin reviews it.' }
          ]
        },
        {
          heading: '3. Filtering Projects & Reading Status Tabs',
          icon: 'filter',
          summary: 'Find any project in seconds.',
          steps: [
            { title: 'Status Tabs', text: 'Switch between All Status, Accepted, and Rejected to track approval progress.' },
            { title: 'Bifurcation & Conversion Tabs', text: 'Filter by KNND vs Others, or by Conversion Status (All Conversion, Converted, Not Converted).' },
            { title: 'Revisions', text: 'If Admin marks a project as Revise, read the remark banner on the project card, update it, and resubmit.' }
          ]
        },
        {
          heading: '4. Post-Approval Actions & Exports',
          icon: 'fileText',
          summary: 'Complete quantities and upload files once a project is approved.',
          steps: [
            { title: 'PO, Billing & Insulation Quantities', text: 'Inside an approved project card, click Update PO Details, Billing Quantity (attach Area List .xlsx & Numbering Drawing .xlsx), or Insulation Quantity.' },
            { title: 'Conversion Status', text: 'Click Conversion Status to mark a job as Converted (PO Received) and upload the Customer PO Document.' },
            { title: 'View & Download', text: 'Open Project Details to export PDF/Excel, or use the top From/To date bar to Download Excel (.xlsx) across projects (Admin/Manager).' }
          ]
        }
      ]
    },

    purchase: {
      key: 'purchase',
      title: 'Purchase Department Guide Book',
      badge: 'PO, Inventory & Attendance',
      icon: 'shoppingCart',
      subtitle: 'Complete guide for managing Purchase Orders, Work Orders, IGR/BPR Inventory, Low Stock alerts, Materials Master, and Attendance.',
      sections: [
        {
          heading: '1. Logging In & Top Filters',
          icon: 'logIn',
          summary: 'Sign in with your branch Purchase credentials and pick Month/Year.',
          steps: [
            { title: 'Gate & Portal Sign In', text: 'Log in via Gate -> Purchase credentials. Your branch opens automatically.' },
            { title: 'Month & Year Filter', text: 'Use the top Month and Year dropdowns to scope POs, inventory entries, and attendance.' }
          ]
        },
        {
          heading: '2. PO & WO (Purchase Orders & Work Orders)',
          icon: 'layers',
          summary: 'Raise orders neatly by category.',
          steps: [
            { title: 'PO Subtabs', text: 'Under the PO tab, pick Raw Materials, Consumable Items, Electric Materials, Tools, or Spare Tools.' },
            { title: 'Create & Print/View Orders', text: 'Add supplier, items, quantities, rates, and taxes. Save or view formatted PO/WO documents anytime.' },
            { title: 'WO Tab', text: 'Switch to WO to log and track service/job Work Orders.' }
          ]
        },
        {
          heading: '3. Inventory, Low Stock & Materials Master',
          icon: 'package',
          summary: 'Keep incoming goods and stock levels accurate.',
          steps: [
            { title: 'Inventory Subtabs', text: 'Inside Inventory, switch between IGR (Incoming Goods Receipt), BPR (Branch/Production Issue), and Abstract summaries.' },
            { title: 'Low Stock Alerts', text: 'Open the Low Stock tab (shows red alert count) to spot items running below minimum threshold and reorder promptly.' },
            { title: 'Materials Tab', text: 'Browse or manage master lists under Raw Materials, Consumable Items, Electric Materials, and Tools.' }
          ]
        },
        {
          heading: '4. Attendance, Notifications & Exports',
          icon: 'download',
          summary: 'Track daily attendance and download Excel sheets.',
          steps: [
            { title: 'Attendence Tab', text: 'Switch between Staff, SUISPL, ABSIPL, and Security subtabs to view or record attendance.' },
            { title: 'Export & Balance Access', text: 'Use date filters inside tabs to export Excel (.xlsx). You can also view Balance and Scrap modules from the left sidebar.' }
          ]
        }
      ]
    },

    consumption: {
      key: 'consumption',
      title: 'Consumption Department Guide Book',
      badge: 'Material Usage & Scrap',
      icon: 'wrench',
      subtitle: 'Easy guide for logging raw material feed, production sheets, and automatically calculating scrap.',
      sections: [
        {
          heading: '1. Logging In & Header Controls',
          icon: 'logIn',
          summary: 'Open the Consumption Workspace and filter by period or Job No.',
          steps: [
            { title: 'Sign In', text: 'Enter Gate credentials -> branch Consumption login.' },
            { title: 'Month, Year & Job Filter', text: 'Filter entries by Month/Year, or use the top From/To dates and searchable Job No dropdown before exporting.' }
          ]
        },
        {
          heading: '2. Recording New Consumption',
          icon: 'plus',
          summary: 'Log every sheet or coil consumed against a job.',
          steps: [
            { title: 'Open Entry Form', text: 'Click New Consumption Entry at the top-right of the Consumption Workspace card.' },
            { title: 'Select Material, Job & Feed Qty', text: 'Pick the Raw Material, Job No., Product, and enter Feed Quantity and output details — scrap & fold percentages calculate automatically.' },
            { title: 'Save & Lock Status', text: 'Save the entry. Scroll wide tables comfortably using both the top and bottom horizontal scrollbars.' }
          ]
        },
        {
          heading: '3. Scrap Recovery & Exports',
          icon: 'recycle',
          summary: 'Jump to the Scrap Ledger or export data.',
          steps: [
            { title: 'Scrap Recovery & Sales', text: 'Click Scrap Recovery & Sales in the workspace header to view generated scrap and sales outflow.' },
            { title: 'Download Excel (.xlsx)', text: 'Click Download Excel (.xlsx) in the top toolbar to export filtered consumption records for your selected dates and Job No.' }
          ]
        }
      ]
    },

    accounts: {
      key: 'accounts',
      title: 'Accounts Department Guide Book',
      badge: 'Ledgers, Billing & Tally',
      icon: 'briefcase',
      subtitle: 'Clear walkthrough of AP, AR, Billing, Payments, Balance, Commercial Sheets, Tally uploads, and Overheads.',
      sections: [
        {
          heading: '1. Main Tabs Overview',
          icon: 'bookOpen',
          summary: 'Two top-level tabs organize your entire Accounts workspace.',
          steps: [
            { title: 'Ledger Tab', text: 'Houses 7 financial subtabs: Accounts Payable (AP), Accounts Receivable (AR), Billing Data, Amount Paid, Amount Received, Balance, and Commercial Data Sheet.' },
            { title: 'Maintenance & Overheads Hub Tab', text: 'Quick bridge to review plant petty cash, vouchers, and operational overhead totals recorded by Operation & Administration.' }
          ]
        },
        {
          heading: '2. Uploading & Viewing Tally Sheets',
          icon: 'upload',
          summary: 'Import Tally Excel (.xls/.xlsx) files into AP, AR, Billing, Paid, or Received.',
          steps: [
            { title: 'Upload Tally Sheet', text: 'Inside AP, AR, Billing Data, Amount Paid, or Amount Received, click Upload Tally Sheet and choose your Excel export.' },
            { title: 'Inspect Uploaded Sheet', text: 'Click Uploaded Tally Sheet beside the section heading anytime to preview the original uploaded spreadsheet.' }
          ]
        },
        {
          heading: '3. Tracking Payments, Collections & Planning Requests',
          icon: 'creditCard',
          summary: 'Reconcile supplier bills, customer receipts, and pending planning approvals.',
          steps: [
            { title: 'AP & AR Tracking', text: 'Monitor supplier dues (including PO Advance / IGR Linked tags) in AP and customer invoices in AR.' },
            { title: 'Planning Requests Button', text: 'When Planning requests arise (badged in red at top-right), click Planning Requests to review and act on them.' },
            { title: 'Outstanding Statement (.xlsx)', text: 'Click Outstanding Statement (.xlsx) in the header to generate the Tally-formatted outstanding statement.' }
          ]
        }
      ]
    },

    dispatch: {
      key: 'dispatch',
      title: 'Dispatch Department Guide Book',
      badge: 'Section-Wise Delivery & DC',
      icon: 'truck',
      subtitle: 'Simple guide for viewing approved project Area Lists and updating section-wise dispatches (Batch A, B, C...).',
      sections: [
        {
          heading: '1. Finding Projects Ready for Dispatch',
          icon: 'search',
          summary: 'All projects from Planning appear automatically in Dispatch.',
          steps: [
            { title: 'Filter Tabs & Search', text: 'Use All, In Progress, or Completed filter tabs, Month/Year dropdowns, or type Job No / Customer in the search box.' },
            { title: 'PO Document & Area List', text: 'Click PO DOC to preview the customer PO, or View Area List to see every Duct No., size, item spec, and current Pending/Dispatched status.' }
          ]
        },
        {
          heading: '2. Updating Section-Wise Dispatch (Batches A, B, C...)',
          icon: 'truck',
          summary: 'Send parts in multiple consignments until 100% of parts are delivered.',
          steps: [
            { title: 'Click Update Dispatch', text: 'On any location row, click Update Dispatch to open the consignment entry modal.' },
            { title: 'Enter Dispatch Details & Select Parts', text: 'Set the Dispatch Date, Delivery Challan (DC) No., select the Duct parts being sent in this batch (marked A, then B, C...), and verify Qty / SQMT.' },
            { title: 'Save & Repeat', text: 'Click Save. Previous batches stay recorded while remaining pending parts stay ready for the next dispatch.' }
          ]
        },
        {
          heading: '3. Cumulative Dispatch Report',
          icon: 'download',
          summary: 'Full combined record of every batch for a project.',
          steps: [
            { title: 'View Cumulative Report', text: 'Click View Report / Cumulative Report to inspect all A, B, C... dispatch batches together with cumulative totals.' },
            { title: 'Download Excel', text: 'Download the cumulative dispatch summary sheet directly to Excel for gate pass and billing.' }
          ]
        }
      ]
    },

    balance: {
      key: 'balance',
      title: 'Balance Department Guide Book',
      badge: 'Real-Time Stock Balances',
      icon: 'scale',
      subtitle: 'Quick guide to check live remaining stock across Raw Materials, Consumables, Electric Materials, and Tools.',
      sections: [
        {
          heading: '1. Choosing Stock Categories',
          icon: 'layers',
          summary: 'Switch tabs to inspect each inventory category.',
          steps: [
            { title: '4 Category Subtabs', text: 'Click Raw Materials, Consumable Materials, Electric Materials, or Tools. Each tab displays a live item count badge.' },
            { title: 'Search Items', text: 'Type any material or tool name in the top search box to filter the balance table instantly.' }
          ]
        },
        {
          heading: '2. Filtering & Exporting Balance Reports',
          icon: 'download',
          summary: 'Check date windows and export individual or combined sheets.',
          steps: [
            { title: 'Date Range & Refresh', text: 'Pick From / To dates to inspect stock movement for a period, and click Refresh for the latest live totals.' },
            { title: 'Export Options', text: 'Download the active category sheet or export all 4 subtabs together into one Excel workbook.' }
          ]
        }
      ]
    },

    scrap: {
      key: 'scrap',
      title: 'Scrap Department Guide Book',
      badge: 'Generation & Sales Ledger',
      icon: 'recycle',
      subtitle: 'How to monitor scrap generated from production, record scrap sales, and track yard stock balance.',
      sections: [
        {
          heading: '1. Reading Scrap KPI Summary Cards',
          icon: 'barChart3',
          summary: 'Four live summary tiles at the top show your yard status at a glance.',
          steps: [
            { title: 'Generated, Sold & Balance', text: 'Check Total Scrap Generated (Kg), Total Scrap Sold (Kg & Sales Outflow), Current Scrap Balance in factory yard, and Total Scrap Area & Average %.' }
          ]
        },
        {
          heading: '2. Switching Ledgers & Recording a Sale',
          icon: 'creditCard',
          summary: 'View generation history or log outgoing scrap sales.',
          steps: [
            { title: 'Subtabs', text: 'Use Scrap Details (From Consumption) to audit where scrap originated, and Scrap Sold & Outflow Ledger to review sales.' },
            { title: 'Record Scrap Sale', text: 'Click + Record Scrap Sale, enter buyer details, weight, rate, date, and save — yard balance updates immediately.' },
            { title: 'Download Excel (.xlsx)', text: 'Click Download Excel (.xlsx) to export the scrap ledger.' }
          ]
        }
      ]
    },

    operation_admin: {
      key: 'operation_admin',
      title: 'Operation & Administration Guide Book',
      badge: 'Overheads & Petty Cash Hub',
      icon: 'building2',
      subtitle: 'Step-by-step guide for recording daily plant expenses, staff welfare, petty vouchers, utilities, logistics, and auditing petty cash.',
      sections: [
        {
          heading: '1. KPI Ribbon & Period Filters',
          icon: 'barChart3',
          summary: 'Monitor monthly totals before adding new claims.',
          steps: [
            { title: 'Month & Year Filters', text: 'Choose Month and Year in the header to filter all expense tables and KPI totals.' },
            { title: '3 Executive KPIs', text: 'Track Total Overheads Outflow, Petty Cash in Box (expected drawer balance), and Staff Welfare Spent.' }
          ]
        },
        {
          heading: '2. Five Operational Expense Subtabs',
          icon: 'layers',
          summary: 'Every factory expense has its own organized tab.',
          steps: [
            { title: '1. Staff & Workers', text: 'Track Tea/Coffee/Snacks, Meals, Drinking Water & Maint., Safety Gears, First Aid Kits, and Rents using Category and Item dropdowns.' },
            { title: '2. Petty Vouchers & 3. Facility, Utilities & Power', text: 'Log small voucher payouts, electricity, water, generator fuel, and premise utility bills.' },
            { title: '4. Logistics & 5. Petty Cash', text: 'Record local transport/site logistics and reconcile physical Petty Cash drawer cash counts.' }
          ]
        },
        {
          heading: '3. Recording Entries & Exporting',
          icon: 'plus',
          summary: 'Add records quickly and export to Excel.',
          steps: [
            { title: 'Record Expense / Claim', text: 'Click + Record Expense / Claim (or + Add Staff Expense inside Staff & Workers), fill amount, payment mode (Cash/Bank), and save.' },
            { title: 'Export Excel (.xlsx)', text: 'Click Export Excel (.xlsx) in the header anytime to download clean accounts-ready expense sheets.' }
          ]
        }
      ]
    },

    maintenance: {
      key: 'maintenance',
      title: 'Maintainance Department Guide Book',
      badge: 'Machines, Inspections & Spares',
      icon: 'settings',
      subtitle: 'Complete guide for machine registration, daily/monthly checklists, breakdown work orders, spare parts, and consumables.',
      sections: [
        {
          heading: '1. Home & Live Machine Status',
          icon: 'barChart3',
          summary: 'See the health of all plant machinery in real time.',
          steps: [
            { title: '8 KPI Tiles', text: 'Monitor Total Machines, Operational, Under Maintenance, Out of Service, Not in Use, Open Work Orders, Overdue Maintenance, and Maint. Spent (YTD).' },
            { title: 'Month/Year & Breakdown Shortcut', text: 'Filter by Month/Year, or click Report Breakdown / Execute Inspection right from the top header.' }
          ]
        },
        {
          heading: '2. Machine Register & Inspections',
          icon: 'clipboardList',
          summary: 'Manage machines and run preventive checklists.',
          steps: [
            { title: 'Machine Register Tab', text: 'Browse all plant machines. Click any Tag Number link (e.g. SLM-01) to pop open that machine’s complete consumables & replaced parts history.' },
            { title: 'Inspection Checklist & Config', text: 'Run checklists under Inspection Checklist (failed checks automatically raise Breakdown Work Orders) and customize check items in Checklist Config.' },
            { title: 'Maintenance Schedule', text: 'Track upcoming and overdue preventive schedules so machines stay operational.' }
          ]
        },
        {
          heading: '3. Work Orders, Spare Parts & Consumables',
          icon: 'wrench',
          summary: 'Track repairs and spare parts replaced on every machine.',
          steps: [
            { title: 'Breakdowns & Work Orders', text: 'Assign technicians, record root cause/actions, spares used, downtime hours, and close repairs.' },
            { title: 'Spare Parts & History', text: 'Manage spare parts catalog and historical usage across work orders.' },
            { title: 'Consumables Tab', text: 'Click Add, choose a Machine Tag Number (auto-fills Machine Name & shows previous view-only history), pick Parts Replaced, set Date, and save. Click Read More in Remarks to view itemized lists line-by-line.' }
          ]
        }
      ]
    },

    security: {
      key: 'security',
      title: 'Security Department Guide Book',
      badge: 'Gate & Premise Security',
      icon: 'shield',
      subtitle: 'Simple overview of the Security workspace, branch status tiles, and topbar notifications.',
      sections: [
        {
          heading: '1. Logging In & Active Branch View',
          icon: 'logIn',
          summary: 'Sign in via Gate -> Security credentials for your branch.',
          steps: [
            { title: 'Workspace Summary Cards', text: 'View Module Status (Active), Gate Logs Today, Visitor Passes Active, and Active Branch.' }
          ]
        },
        {
          heading: '2. Notifications & Top Bar Controls',
          icon: 'bell',
          summary: 'Stay connected with Admin, Manager, and other departments.',
          steps: [
            { title: 'Bell Alerts & Reply', text: 'Click the Notification Bell to check Received instructions or Sent messages, click Reply on any alert to quote and answer the sender directly, or use Send Notification to update Admin/Manager.' },
            { title: 'Theme, Refresh & Logout', text: 'Use the Sun/Moon toggle for Light/Dark mode, Refresh to update, and Logout when ending your shift.' }
          ]
        }
      ]
    },

    ehs: {
      key: 'ehs',
      title: 'EH&S Department Guide Book',
      badge: 'Safety & HSE Compliance',
      icon: 'hardHat',
      subtitle: 'Clear guide for managing Safety Records, periodic HSE Checklists (Daily, Weekly, Monthly), and Pending items.',
      sections: [
        {
          heading: '1. Three Main EH&S Tabs',
          icon: 'layers',
          summary: 'Everything in Environment, Health & Safety is grouped into three tabs.',
          steps: [
            { title: 'Safety Records', text: 'Contains 6 statutory formats: 1-Induct Training Attendance, 2-Screening of Worker, 3-Near Miss Reporting (F11), 4-Occupational Incident Reporting, 5-PPE Request & Issue (F03), and 6-First-Aid-Kit Checklist.' },
            { title: 'HSE Compliance', text: 'Use the dropdown to pick any of the 11 equipment & plant checklists (Grinding, Drilling, Cutting, Gas Suppression Pre-start F13, Toolbox Talk, Fire Extinguisher, Harness, Gas Cutting, Ladder, DB Box, Chemical Storage).' },
            { title: 'Pending Tab', text: 'Automatically collects all yellow/pending compliance items from every checklist in one place so nothing gets missed (updating either tab syncs both).' }
          ]
        },
        {
          heading: '2. Adding Entries, Viewing & Downloading Sheets',
          icon: 'download',
          summary: 'Keep daily, weekly, and monthly logs up to date.',
          steps: [
            { title: 'Add Checklist / Record Entry', text: 'Click Add Entry, complete the daily/weekly/monthly check fields (for Gas Suppression daily sheets, missing a day flags that day automatically), and save.' },
            { title: 'View & Download', text: 'Click View on any record to inspect the formatted sheet, and click Download to save a copy. Filter by Month/Year anytime in the top bar.' },
            { title: 'EH&S Alerts, Sent Tab & Replies', text: 'Overdue schedule alerts generated by EH&S appear in your Sent tab (not Received). Incoming instructions or Admin approvals appear in Received — click Reply on any alert to send a quoted response directly.' }
          ]
        }
      ]
    }
  };

  function getGuideMetaList(userPortalType) {
    if (userPortalType === 'admin') {
      return [
        { key: 'admin', label: 'Admin Portal (Default)', icon: 'crown', group: 'Portal' },
        { key: 'manager', label: 'Manager Portal', icon: 'briefcase', group: 'Portal' },
        ...DEPT_LIST.map(d => ({ ...d, group: 'Departments' }))
      ];
    }
    if (userPortalType === 'manager') {
      return [
        { key: 'manager', label: 'Manager Portal (Default)', icon: 'briefcase', group: 'Portal' },
        ...DEPT_LIST.map(d => ({ ...d, group: 'Departments' }))
      ];
    }
    return [];
  }

  function resolveUserPortalKey(user) {
    if (!user) return 'admin';
    const role = String(user.role || '').toLowerCase();
    if (role === 'admin' || user.hasAdminPower) return 'admin';
    if (role === 'manager') return 'manager';
    if (role === 'maintainance' || role === 'maintenance') return 'maintenance';
    if (ROLE_GUIDES[role]) return role;
    return 'planning';
  }

  function renderGuideBookHTML(guideKey, userPortalKey, branchName) {
    const guide = ROLE_GUIDES[guideKey] || ROLE_GUIDES.admin;
    const icons = global.ErpIcons;
    const svg = (name, size) => (icons ? icons.svg(name, size) : '');
    const branchLabel = branchName ? branchName.charAt(0).toUpperCase() + branchName.slice(1) : 'Maalur';

    const canSwitchOthers = userPortalKey === 'admin' || userPortalKey === 'manager';
    const dropdownItems = getGuideMetaList(userPortalKey);

    let dropdownHtml = '';
    if (canSwitchOthers && dropdownItems.length > 0) {
      const portalOpts = dropdownItems.filter(x => x.group === 'Portal');
      const deptOpts = dropdownItems.filter(x => x.group === 'Departments');
      dropdownHtml = `
        <div class="gb-switcher">
          <label class="gb-switcher-label" for="gb-other-select">${svg('bookOpen', 14)} Other Guide Books</label>
          <select id="gb-other-select" class="form-select gb-switcher-select" aria-label="Other Guide Books">
            <optgroup label="Portals">
              ${portalOpts.map(o => `<option value="${o.key}" ${o.key === guideKey ? 'selected' : ''}>${o.label}</option>`).join('')}
            </optgroup>
            <optgroup label="${branchLabel} Branch Departments">
              ${deptOpts.map(o => `<option value="${o.key}" ${o.key === guideKey ? 'selected' : ''}>${o.label}</option>`).join('')}
            </optgroup>
          </select>
        </div>
      `;
    }

    const tocHtml = guide.sections.map((sec, i) => `
      <a href="#gb-sec-${i}" class="gb-toc-pill">${svg(sec.icon, 13)}<span>${sec.heading}</span></a>
    `).join('');

    const sectionsHtml = guide.sections.map((sec, idx) => `
      <article class="gb-section-card" id="gb-sec-${idx}">
        <div class="gb-section-head">
          <div class="gb-section-icon">${svg(sec.icon, 18)}</div>
          <div>
            <h3>${sec.heading}</h3>
            <p>${sec.summary}</p>
          </div>
        </div>
        <div class="gb-steps-grid">
          ${sec.steps.map((st, sIdx) => `
            <div class="gb-step-item">
              <div class="gb-step-num">${sIdx + 1}</div>
              <div class="gb-step-body">
                <div class="gb-step-title">${st.title}</div>
                <p class="gb-step-text">${st.text}</p>
              </div>
            </div>
          `).join('')}
        </div>
      </article>
    `).join('');

    return `
      <div class="gb-container">
        <div class="gb-hero">
          <div class="gb-hero-left">
            <div class="gb-badges-row">
              <span class="erp-tier-badge">${svg(guide.icon, 13)} ${guide.badge}</span>
              <span class="dept-grid-branch-pill">${branchLabel} Branch</span>
            </div>
            <h2>${guide.title}</h2>
            <p class="gb-subtitle">${guide.subtitle}</p>
          </div>
          <div class="gb-hero-right">
            ${dropdownHtml}
          </div>
        </div>

        <nav class="gb-toc" aria-label="Guide Book Sections">
          ${tocHtml}
        </nav>

        <div class="gb-sections-list">
          ${sectionsHtml}
        </div>
      </div>
    `;
  }

  global.ErpGuideBook = {
    DEPT_LIST,
    ROLE_GUIDES,
    resolveUserPortalKey,
    getGuideMetaList,
    renderGuideBookHTML
  };
})(window);
