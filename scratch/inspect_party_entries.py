import pandas as pd

path = r'Documents/Accounts/Outstanding statement.xls'
df = pd.read_excel(path, sheet_name='Suppliers', header=None)

current_party = None
party_data = {}

for i, row in df.iterrows():
    c0 = str(row[0]).strip() if pd.notna(row[0]) else ''
    c1 = str(row[1]).strip() if pd.notna(row[1]) else ''
    c2 = str(row[2]).strip() if pd.notna(row[2]) else ''
    c3 = str(row[3]).strip() if pd.notna(row[3]) else ''
    c4 = str(row[4]).strip() if pd.notna(row[4]) else ''
    c6 = str(row[6]).strip() if pd.notna(row[6]) else ''
    c7 = str(row[7]).strip() if pd.notna(row[7]) else ''
    c8 = str(row[8]).strip() if pd.notna(row[8]) else ''
    c9 = str(row[9]).strip() if pd.notna(row[9]) else ''
    
    if not c0 and not c1 and c2 and c2 not in ['Pending Bills', "Party's Name", 'Suppliers', '']:
        current_party = c2
        party_data[current_party] = []
    elif current_party:
        if any([c0, c1, c2, c3, c4, c6, c7]):
            party_data[current_party].append({
                'date': c0,
                'ref': c1,
                'type_or_desc': c2,
                'vch_no': c3,
                'amount': c4 or c6 or c7,
                'due': c8,
                'overdue': c9
            })

for p, entries in party_data.items():
    print(f"\n==========================================")
    print(f"PARTY: {p}")
    print(f"Entries count: {len(entries)}")
    for e in entries[:6]:  # print first 6 entries
        print(f"  {e}")
    if len(entries) > 6:
        print(f"  ... and {len(entries)-6} more entries. Last entry: {entries[-1]}")
