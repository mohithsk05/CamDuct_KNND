import pandas as pd
import json

df = pd.read_excel('Documents/Accounts/Billing_data.xlsx', sheet_name='Billing Data', header=None, engine='openpyxl')

# Row 1 is header: ['SI NO', 'MONTH', 'Date', 'OTF', 'Invoice No', 'Party Name', 'Site', 'PRODUCT', 'RAW MATERIAL', 'UNITS', 'Qty', 'Price', 'Total', ...]
header = df.iloc[1].tolist()
print("Header row:", header)

data_df = df.iloc[2:].copy()
data_df.columns = header

# Drop rows without PRODUCT or RAW MATERIAL
prod_col = 'PRODUCT'
rm_col = 'RAW MATERIAL'
unit_col = 'UNITS'

pairs = data_df[[prod_col, rm_col, unit_col]].dropna(how='all').drop_duplicates()

mapping_list = []
for _, r in pairs.iterrows():
    p = str(r[prod_col]).strip() if pd.notna(r[prod_col]) else ''
    rm = str(r[rm_col]).strip() if pd.notna(r[rm_col]) else ''
    u = str(r[unit_col]).strip() if pd.notna(r[unit_col]) else ''
    if p or rm:
        mapping_list.append({
            'PRODUCT': p,
            'RAW MATERIAL': rm,
            'UNITS': u
        })

with open('scratch/existing_mappings.json', 'w', encoding='utf-8') as f:
    json.dump(mapping_list, f, indent=2)

print(f"SUCCESS: Saved {len(mapping_list)} unique PRODUCT/RM/UNITS mappings to scratch/existing_mappings.json")
