import traceback
import sys

try:
    import pandas as pd
    p = r'Documents/Accounts/Payable_statement.xlsx'
    xl = pd.ExcelFile(p)
    print("Sheets:", xl.sheet_names)
    for s in xl.sheet_names:
        print("Parsing", s)
        df = xl.parse(s)
        print("Parsed", s, df.shape)
except Exception:
    traceback.print_exc()
