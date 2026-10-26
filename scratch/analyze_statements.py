import pandas as pd
import json

print("=== 1. ANALYZING Outstanding statement.xls ===")
path1 = r'Documents/Accounts/Outstanding statement.xls'
xl1 = pd.ExcelFile(path1)
print("Sheets in Outstanding statement.xls:", xl1.sheet_names)

for sheet in xl1.sheet_names:
    df1 = xl1.parse(sheet, header=None)
    print(f"\n--- Sheet: {sheet} (Shape: {df1.shape}) ---")
    
    # Let's inspect unique transaction descriptions and party names
    parties = []
    current_party = None
    txn_types = set()
    
    for idx, row in df1.iterrows():
        c0 = str(row[0]).strip() if pd.notna(row[0]) else ''
        c1 = str(row[1]).strip() if pd.notna(row[1]) else ''
        c2 = str(row[2]).strip() if pd.notna(row[2]) else ''
        c3 = str(row[3]).strip() if pd.notna(row[3]) else ''
        c4 = str(row[4]).strip() if pd.notna(row[4]) else ''
        c6 = str(row[6]).strip() if pd.notna(row[6]) else ''
        c7 = str(row[7]).strip() if pd.notna(row[7]) else ''
        
        if not c0 and not c1 and c2 and c2 not in ['Pending Bills', "Party's Name", 'Suppliers']:
            current_party = c2
            parties.append(current_party)
        elif c2 and c2 not in ['Purchase', 'Payment', '']:
            txn_types.add(c2)

    print(f"Total Parties: {len(parties)}")
    print("Parties:", parties)
    print("Distinct transaction/voucher notes:", txn_types)

print("\n=== 2. ANALYZING Payable_statement.xlsx ===")
path2 = r'Documents/Accounts/Payable_statement.xlsx'
xl2 = pd.ExcelFile(path2)
print("Sheets in Payable_statement.xlsx:", xl2.sheet_names)

for sheet in xl2.sheet_names:
    df2 = xl2.parse(sheet)
    print(f"\n--- Sheet: {sheet} (Shape: {df2.shape}) ---")
    print("Columns:", [c for c in df2.columns if not str(c).startswith('Unnamed')])
    # Show first few non-empty rows
    clean_df = df2.dropna(how='all')
    print(clean_df.head(10).to_string())

