import pandas as pd
import openpyxl
import os

def update_master():
    master_path = 'Documents/Accounts/Billing_data.xlsx'
    aug_path = 'Documents/Accounts/Aug_2026_Billing_Data.xlsx'
    out_master_path = 'Documents/Accounts/Billing_data_updated.xlsx'

    wb = openpyxl.load_workbook(master_path)
    sheet = wb['Billing Data']
    print(f"Master file max_row before update: {sheet.max_row}")

    aug_df = pd.read_excel(aug_path, sheet_name='Billing Data')
    print(f"August rows to append: {len(aug_df)}")

    rows_to_keep = []

    for r in range(1, sheet.max_row + 1):
        row_vals = [sheet.cell(r, c).value for c in range(1, 14)]
        if r == 1:
            continue
        if r == 2:
            rows_to_keep.append(row_vals)
            continue
        
        month_val = str(row_vals[1]).strip() if len(row_vals) > 1 and row_vals[1] is not None else ""
        date_val = str(row_vals[2]) if len(row_vals) > 2 and row_vals[2] is not None else ""
        
        # Keep non-August 2026 rows
        if month_val.lower() == 'august' and '2026' in date_val:
            continue
        else:
            rows_to_keep.append(row_vals)

    print(f"Existing rows kept: {len(rows_to_keep)}")

    last_si_no = 0
    if len(rows_to_keep) > 1 and isinstance(rows_to_keep[-1][0], (int, float)):
        last_si_no = int(rows_to_keep[-1][0])
    else:
        last_si_no = len(rows_to_keep) - 1

    curr_si = last_si_no + 1
    for _, row in aug_df.iterrows():
        r_list = list(row.values)
        r_list[0] = curr_si
        rows_to_keep.append(r_list)
        curr_si += 1

    wb_new = openpyxl.Workbook()
    ws_new = wb_new.active
    ws_new.title = 'Billing Data'

    ws_new.append([])

    for r_list in rows_to_keep:
        ws_new.append(r_list)

    # Save to out_master_path
    wb_new.save(out_master_path)
    print(f"[OK] Saved updated master file to: {out_master_path}")

    # Try saving to master_path if unlocked
    try:
        wb_new.save(master_path)
        print(f"[OK] Overwrote main Master file: {master_path}")
    except PermissionError:
        print(f"[NOTICE] {master_path} is currently locked by Excel. The updated master file has been safely saved to {out_master_path}")

if __name__ == '__main__':
    update_master()
