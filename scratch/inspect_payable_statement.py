import pandas as pd

p = r'Documents/Accounts/Payable_statement.xlsx'
xl = pd.ExcelFile(p)

for sheet in xl.sheet_names:
    print(f"\n=================== SHEET: {sheet} ===================")
    df = xl.parse(sheet)
    clean = df.dropna(how='all')
    print("Shape:", clean.shape)
    print("Columns:", [str(c) for c in clean.columns])
    print(clean.head(15).to_string())
