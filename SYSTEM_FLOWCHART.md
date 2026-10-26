# CamDuct KNND System Flowchart

```mermaid
flowchart TD
    User([User]) --> GatePage[Gate access page]
    GatePage --> GateAPI[POST /api/auth/gate]
    GateAPI --> GateOK{Gate credentials valid?}
    GateOK -- No --> GatePage
    GateOK -- Yes --> Portal[Role and branch portal]
    Portal --> RoleAPI[POST /api/auth/login]
    RoleAPI --> RoleOK{User credentials valid?}
    RoleOK -- No --> Portal
    RoleOK -- Yes --> RoleToken[Issue 12-hour JWT with role, branch and grants]
    RoleToken --> Session[Store session in browser]
    Session --> PageRouter{Role / permission}

    PageRouter --> PlanningUI[Planning]
    PageRouter --> PurchaseUI[Purchase]
    PageRouter --> ConsumptionUI[Consumption]
    PageRouter --> AccountsUI[Accounts]
    PageRouter --> MaintenanceUI[Maintenance & Overheads Hub]
    PageRouter --> ManagerUI[Manager dashboard]
    PageRouter --> AdminUI[Admin dashboard]

    PlanningUI --> PlanningAPI[/api/planning]
    PurchaseUI --> PurchaseAPI[/api/purchase]
    ConsumptionUI --> ConsumptionAPI[/api/consumption]
    AccountsUI --> AccountsAPI[/api/accounts]
    MaintenanceUI --> MaintenanceAPI[/api/maintenance]
    ManagerUI --> PlanningAPI
    ManagerUI --> PurchaseAPI
    ManagerUI --> UsersAPI[/api/users]
    AdminUI --> PlanningAPI
    AdminUI --> PurchaseAPI
    AdminUI --> AccountsAPI
    AdminUI --> UsersAPI

    PlanningAPI --> ProjectStart[Create project / location and upload drawings]
    ProjectStart --> JobBranch[Assign job number and branch scope]
    JobBranch --> CustomerType{Customer type?}
    CustomerType -- KNND --> AutoApproved[Mark approved]
    CustomerType -- Other --> PendingReview[Mark pending]
    AutoApproved --> PlanningDetails[Add PO, area list, drawings and quantities]
    PendingReview --> Review{Admin reviews project}
    Review -- Approve --> PlanningDetails
    Review -- Revise --> ReviseLoop[Notify Planning with remarks]
    ReviseLoop --> PlanningDetails
    Review -- Reject --> Rejected[Project rejected]
    PlanningDetails --> LocationWindow[48-hour location edit window]
    LocationWindow --> LocationEditable{Window active or authorized?}
    LocationEditable -- Yes --> SaveProject[Save project updates]
    LocationEditable -- No --> EditRequest[Planning requests location unlock]
    EditRequest --> NotifyApprovers[Notify Admin, Manager and Accounts]
    NotifyApprovers --> UnlockDecision{Authorized user unlocks?}
    UnlockDecision -- Yes --> NewWindow[Start new 48-hour window]
    NewWindow --> PlanningDetails
    UnlockDecision -- No --> LocationWindow

    PurchaseAPI --> Procurement[Create and manage PO / WO]
    Procurement --> Receive[Record IGR and received materials]
    Receive --> StockIncrease[Increase branch material stock]
    StockIncrease --> BillRegister[Record BPR and invoice details]
    Procurement --> RateEnquiry[Vendor rate enquiries / material catalog]

    ConsumptionAPI --> ConsumeEntry[Log material consumption by job and location]
    ConsumeEntry --> MaterialFound{Matching branch material found?}
    MaterialFound -- Yes --> StockDecrease[Subtract consumed quantity from branch material stock]
    MaterialFound -- No --> ConsumptionSaved[Save consumption entry]
    StockDecrease --> LowStock{Below minimum threshold?}
    LowStock -- Yes --> LowStockAlert[Notify Purchase to replenish]
    LowStock -- No --> ConsumptionSaved
    LowStockAlert --> ConsumptionSaved

    AccountsAPI --> AccountsWork{Accounts workflow}
    AccountsWork --> APAR[View / upload payable and receivable ledgers]
    AccountsWork --> PlanningQueue[Review pending Planning unlock requests]
    PlanningQueue --> UnlockDecision
    AccountsWork --> Tally[Upload and parse Tally sheets]

    UsersAPI --> UserAdmin[Manage staff, passwords, grants and delegated authority]
    UsersAPI --> Notifications[Read, send and mark notifications]
    ProjectStart -. workflow alert .-> Notifications
    Review -. review result .-> Notifications
    EditRequest -. unlock request .-> Notifications
    Receive -. receipt alert .-> Notifications
    ConsumptionSaved -. consumption alert .-> Notifications

    PlanningAPI --> AuthCheck[Verify JWT, role and branch permissions]
    PurchaseAPI --> AuthCheck
    ConsumptionAPI --> AuthCheck
    AccountsAPI --> AuthCheck
    MaintenanceAPI --> AuthCheck
    UsersAPI --> AuthCheck
    AuthCheck --> DataStore[(server/data.json)]
    PlanningAPI --> UploadStore[(server/uploads)]
    AccountsAPI --> UploadStore
    MaintenanceAPI --> UploadStore
    DataStore --> APIResponse[JSON response]
    UploadStore --> APIResponse
    APIResponse --> Session
```

## Runtime Shape

- Browser pages are served from `public/` by the Express application.
- Frontend JavaScript calls the REST APIs and includes the user's JWT on authenticated requests.
- The API checks token validity and applies role and branch rules before reading or changing operational data.
- Operational records and branch-specific material stock are persisted in `server/data.json`; uploaded project and finance files are stored in `server/uploads/`.
- Notifications are created by workflow events and are delivered through the shared user notification API.

## Authentication Note

The UI presents Gate Access followed by the role portal. The gate endpoint issues a gate token, but the current role-login route does not validate that token before issuing the role JWT. The diagram reflects this distinction rather than implying the gate token is enforced by the role-login API.