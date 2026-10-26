import pandas as pd
import json

path = r'Documents/Accounts/Outstanding statement.xls'
df = pd.read_excel(path, sheet_name='Suppliers', header=None)

parties = []
current_party = None
party_records = {}

for i, row in df.iterrows():
    val_a = str(row[0]).strip() if pd.notna(row[0]) else ''
    val_b = str(row[1]).strip() if pd.notna(row[1]) else ''
    val_c = str(row[2]).strip() if pd.notna(row[2]) else ''
    val_d = str(row[3]).strip() if pd.notna(row[3]) else ''
    val_e = str(row[4]).strip() if pd.notna(row[4]) else ''
    val_g = str(row[6]).strip() if pd.notna(row[6]) else ''
    val_h = str(row[7]).strip() if pd.notna(row[7]) else ''
    
    # Check if this row is a Party header
    if not val_a and not val_b and val_c and val_c not in ['Pending Bills', "Party's Name", 'Suppliers', '']:
        current_party = val_c
        if current_party not in party_records:
            party_records[current_party] = []
    elif current_party:
        # Check if line item
        if val_a or val_b or val_c or val_g:
            party_records[current_party].append({
                'row': i,
                'col0': val_a,
                'ref': val_b,
                'party_or_type': val_c,
                'vch_no': val_d,
                'vch_amt': val_e,
                'opening': val_g,
                'pending': val_h
            })

print(f"Total parties/vendors identified: {len(party_records)}")
summary = []
for p, rows in party_records.items():
    # find total pending amount (usually the row where opening and pending are totaled)
    totals = [r['pending'] for r in rows if not r['col0'] and not r['ref'] and r['pending']]
    total_val = totals[-1] if totals else 'Unknown'
    summary.append({'party': p, 'num_entries': len(rows), 'total_pending': total_val})

for s in summary:
    print(f"- {s['party']} | Entries: {s['num_entries']} | Pending: {s['total_pending']}")
