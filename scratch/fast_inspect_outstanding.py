import pandas as pd
import sys

print("Reading Outstanding statement.xls...", flush=True)
path = r'Documents/Accounts/Outstanding statement.xls'
df = pd.read_excel(path, sheet_name='Suppliers', header=None)
print("Read successfully! Rows:", len(df), flush=True)

parties = []
for i, row in df.iterrows():
    c0 = str(row[0]).strip() if pd.notna(row[0]) else ''
    c1 = str(row[1]).strip() if pd.notna(row[1]) else ''
    c2 = str(row[2]).strip() if pd.notna(row[2]) else ''
    if not c0 and not c1 and c2 and c2 not in ['Pending Bills', "Party's Name", 'Suppliers', '']:
        parties.append((i, c2))

print(f"Parties ({len(parties)}):", flush=True)
for row_idx, p in parties:
    print(f"  Row {row_idx}: {p}", flush=True)
