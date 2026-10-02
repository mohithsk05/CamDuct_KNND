import pandas as pd
import json
import sys
import traceback

def main():
    with open('scratch/output.txt', 'w', encoding='utf-8') as out:
        def log(*args):
            msg = " ".join(map(str, args))
            out.write(msg + "\n")

        log("Loading Billing_data.xlsx...")
        billing_raw = pd.read_excel('Documents/Accounts/Billing_data.xlsx', sheet_name='Billing Data', header=1, engine='openpyxl')
        log("Billing Data shape:", billing_raw.shape)

        products = billing_raw['PRODUCT'].dropna().unique().tolist()
        raw_materials = billing_raw['RAW MATERIAL'].dropna().unique().tolist()
        units = billing_raw['UNITS'].dropna().unique().tolist()

        log("\n--- Existing Products in Billing_data.xlsx ---")
        for p in sorted(map(str, products)):
            log(" -", p)

        log("\n--- Existing Raw Materials in Billing_data.xlsx ---")
        for rm in sorted(map(str, raw_materials)):
            log(" -", rm)

        log("\n--- Existing Units ---")
        log(units)

        # Print existing PRODUCT + RAW MATERIAL mapping from Billing_data.xlsx
        mapping_df = billing_raw[['PRODUCT', 'RAW MATERIAL', 'UNITS']].dropna(how='all').drop_duplicates()
        log(f"\nUnique PRODUCT/RM combinations in Billing_data: {len(mapping_df)}")
        for _, r in mapping_df.iterrows():
            log(f"  Prod: {r['PRODUCT']} | RM: {r['RAW MATERIAL']} | Unit: {r['UNITS']}")

        log("\nLoading Aug Sales 2026.xls...")
        raw_aug = pd.read_excel('Documents/Accounts/Aug Sales 2026.xls', engine='openpyxl')
        header_row_idx = 9
        col_names = raw_aug.iloc[header_row_idx].values
        aug_df = raw_aug.iloc[header_row_idx+1:].copy()
        aug_df.columns = col_names

        parsed_items = []
        current_invoice = None

        for idx, row in aug_df.iterrows():
            p = row['Particulars']
            v_no = row['Voucher No.']
            dt = row['Date']
            qty = row['Quantity']
            rate = row['Rate']
            val = row['Value']
            
            if pd.isna(p) and pd.isna(v_no) and pd.isna(qty) and pd.isna(val):
                continue
                
            if pd.notna(v_no) and str(v_no).strip() != '':
                current_invoice = {
                    'Date': str(dt),
                    'Voucher No.': str(v_no).strip(),
                    'Party Name': str(p).strip() if pd.notna(p) else '',
                    'Buyer': str(row['Buyer']).strip() if pd.notna(row['Buyer']) else '',
                    'Consignee': str(row['Consignee']).strip() if pd.notna(row['Consignee']) else '',
                    'Consignee Address': str(row['Consignee Address']).strip() if pd.notna(row['Consignee Address']) else '',
                    'Order No': str(row['Order No. & Date']).strip() if pd.notna(row['Order No. & Date']) else '',
                }
            elif current_invoice is not None and pd.notna(p):
                p_str = str(p).strip()
                if (pd.isna(qty) or str(qty).strip() == '') and (pd.isna(val) or str(val).strip() == ''):
                    if parsed_items and parsed_items[-1]['Invoice No'] == current_invoice['Voucher No.']:
                        parsed_items[-1]['Item Name'] += " " + p_str
                else:
                    parsed_items.append({
                        'Invoice No': current_invoice['Voucher No.'],
                        'Date': current_invoice['Date'],
                        'Party Name': current_invoice['Party Name'],
                        'Buyer': current_invoice['Buyer'],
                        'Consignee': current_invoice['Consignee'],
                        'Consignee Address': current_invoice['Consignee Address'],
                        'Order No': current_invoice['Order No'],
                        'Item Name': p_str,
                        'Quantity': qty,
                        'Rate': rate,
                        'Value': val,
                    })

        log(f"\nParsed {len(parsed_items)} line items from Aug Sales 2026.xls")

        df_aug_parsed = pd.DataFrame(parsed_items)
        unique_items = sorted(df_aug_parsed['Item Name'].unique().tolist())
        log("\n--- Unique Tally Item Names in Aug Sales 2026.xls ---")
        for item in unique_items:
            log(" *", item)

if __name__ == '__main__':
    try:
        main()
        print("SUCCESS")
    except Exception as e:
        print("ERROR:", e)
        traceback.print_exc()
