import pandas as pd
import json

# Load Billing_data.xlsx
df_billing = pd.read_excel('Documents/Accounts/Billing_data.xlsx', sheet_name='Billing Data', header=None, engine='openpyxl')
header = df_billing.iloc[1].tolist()
bdata = df_billing.iloc[2:].copy()
bdata.columns = header

# Create dictionary of existing items and their PRODUCT, RAW MATERIAL, UNITS
# Let's inspect how previous months mapped items
known_mappings = {}

for _, row in bdata.iterrows():
    p = str(row['PRODUCT']).strip() if pd.notna(row['PRODUCT']) else ''
    rm = str(row['RAW MATERIAL']).strip() if pd.notna(row['RAW MATERIAL']) else ''
    u = str(row['UNITS']).strip() if pd.notna(row['UNITS']) else ''
    
    if p or rm:
        # Save combination
        key = f"{p} ||| {rm}"
        if key not in known_mappings:
            known_mappings[key] = u

print(f"Loaded {len(known_mappings)} unique product-rm pairs from existing Billing Data.")

# Also let's check how Tally sales items were mapped in August 2025 or previous months
# Let's check Tally Sales Aug.xls
raw_tally_aug = pd.read_excel('Documents/Accounts/Tally Sales Aug.xls', engine='openpyxl')
print("Tally Sales Aug.xls shape:", raw_tally_aug.shape)

# Print sample product-rm pairs from Billing Data
sample_pairs = list(known_mappings.keys())[:30]
print("\nSample existing PRODUCT ||| RAW MATERIAL:")
for sp in sample_pairs:
    print(" -", sp)
