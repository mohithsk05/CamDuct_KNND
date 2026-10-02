import openpyxl
import io
import pandas as pd
import json
import re
import datetime
import traceback

def clean_str(val):
    if val is None:
        return ""
    return str(val).strip()

def extract_otf_and_party(particulars_str):
    particulars_str = clean_str(particulars_str)
    m = re.match(r'^(\d{4,6})\s+(.*)$', particulars_str)
    if m:
        return m.group(1), m.group(2)
    return "", particulars_str

def extract_site(consignee_str, consignee_addr_str, party_name):
    addr = clean_str(consignee_addr_str)
    cons = clean_str(consignee_str)
    
    m = re.match(r'^\d{4,6}\s+(.*)$', cons)
    if m:
        cons = m.group(1)
        
    full_text = f"{cons} {addr}"
    
    m_site = re.search(r'Site\s*[:\-]+\s*([^,\n]+(?:,\s*[^,\n]+)?)', full_text, re.IGNORECASE)
    if m_site:
        site_name = m_site.group(1).strip()
        site_name = re.sub(r'^[Cc]/[Oo]\s+', '', site_name).strip()
        if site_name:
            return site_name
            
    m_proj = re.search(r'Project\s+Site\s*[:\-]+\s*([^,\n]+(?:,\s*[^,\n]+)?)', full_text, re.IGNORECASE)
    if m_proj:
        site_name = m_proj.group(1).strip()
        site_name = re.sub(r'^[Cc]/[Oo]\s+', '', site_name).strip()
        if site_name:
            return site_name

    if cons and cons.lower() != party_name.lower():
        return cons
        
    parts = [p.strip() for p in addr.split(',') if p.strip()]
    if parts:
        return parts[0]
    return party_name

def parse_item_details(item_name):
    name = clean_str(item_name)
    name_upper = name.upper()
    
    if 'TDF PLAIN DUCT' in name_upper or ('ALUMINUM DUCT' in name_upper and 'ROUND' not in name_upper) or ('ALUMINIUM DUCT' in name_upper and 'ROUND' not in name_upper):
        prod = "Box Duct with TDF"
        if '24G' in name_upper:
            rm = "120gsm 24G"
        elif '22G' in name_upper:
            if 'ALUMINUM' in name_upper or 'ALU' in name_upper:
                rm = "Alu. 0.8mm"
            else:
                rm = "120gsm 22G"
        elif '20G' in name_upper:
            rm = "120gsm 20G"
        elif '18G' in name_upper:
            rm = "120gsm 18G"
        elif '26G' in name_upper:
            rm = "120gsm 26G"
        else:
            rm = "120gsm 24G"
        return prod, rm, "Sqmt"

    if 'SPIRAL OVAL DUCT COUPLING' in name_upper or 'SPIRAL OVAL COUPLING' in name_upper:
        prod = "Spiral Oval Duct Coupling"
        rm = "120gsm Slit 20G" if '20G' in name_upper else "120gsm Slit 22G"
        return prod, rm, "Sqmt"

    if 'SPIRAL OVAL' in name_upper:
        if 'VCD' in name_upper:
            return "Spiral Oval VCD", "120gsm 20G", "Sqmt"
        prod = "Spiral Oval Duct"
        if '22G' in name_upper:
            rm = "120gsm Slit 22G"
        elif '24G' in name_upper:
            rm = "120gsm Slit 24G"
        elif '20G' in name_upper:
            rm = "120gsm Slit 20G"
        else:
            rm = "120gsm Slit 22G"
        return prod, rm, "Sqmt"

    if 'SPIRAL ROUND DUCT' in name_upper or ('ROUND DUCT' in name_upper and 'COLLAR' not in name_upper and 'FLANGE' not in name_upper and 'COUPLING' not in name_upper and 'CUPPLING' not in name_upper):
        prod = "Spiral Round Duct"
        if '24G' in name_upper:
            rm = "120gsm Slit 24G"
        elif '22G' in name_upper:
            rm = "120gsm Slit 22G"
        else:
            rm = "120gsm Slit 24G"
        return prod, rm, "Sqmt"

    if 'ROUND DUCT COLLAR' in name_upper or 'ROUND COLLAR' in name_upper:
        m = re.search(r'(\d+MM\s*DIA)', name_upper)
        dia = m.group(1).title() if m else ""
        prod = f"Round Collar {dia}".strip() if dia else "Round Collar"
        return prod, "120gsm 24G", "Nos"

    if 'ROUND FLANGE' in name_upper:
        m = re.search(r'(\d+MM\s*DIA)', name_upper)
        dia = m.group(1).title() if m else ""
        prod = f"Round Flange {dia}".strip() if dia else "Round Flange"
        rm = "120gsm 18G" if '18G' in name_upper else "120gsm 24G"
        return prod, rm, "Nos"

    if 'ROUND CUPPLING' in name_upper or 'ROUND COUPLING' in name_upper:
        return "Round Coupling", "120gsm 22G" if '22G' in name_upper else "120gsm 24G", "Nos"

    if 'MIXING BOX' in name_upper:
        dim_match = re.search(r'\(([\d\w\.\s\+xX]+)\)', name)
        dim_str = dim_match.group(1) if dim_match else ""
        if 'INSULATION' in name_upper or 'INSU' in name_upper:
            prod = f"Mixing Box ({dim_str})" if dim_str else "Mixing Box with Insulation"
            rm = "120gsm 24G + Insulation"
        else:
            prod = f"Mixing Box ({dim_str})" if dim_str else "Mixing Box"
            rm = "120gsm 24G"
        return prod, rm, "Nos"

    if 'INSULATION' in name_upper or 'RUBBER FOAM' in name_upper or 'ACOUSTIC' in name_upper:
        is_flange = 'FLANGE' in name_upper
        is_foil = 'ALUM' in name_upper or 'ALU' in name_upper or 'FOIL' in name_upper
        is_gc = 'GC CLOTH' in name_upper or 'GLASS CLOTH' in name_upper
        is_acou = 'ACOUSTIC' in name_upper
        
        thick_m = re.search(r'(\d+)\s*MM', name_upper)
        thick = f"{thick_m.group(1)}mm" if thick_m else ""

        prod = "Insulation Flange" if is_flange else "Insulation"

        if is_acou:
            rm = f"Insu Supreme {thick} Acou." if thick else "Insu Supreme Acou."
        elif is_foil:
            rm = f"Insu Supreme Thermal {thick} Al. Foil" if thick else "Insu Supreme Thermal Al. Foil"
        elif is_gc:
            rm = f"Insu Supreme Thermal {thick} Glass Cloth" if thick else "Insu Supreme Thermal Glass Cloth"
        else:
            rm = f"Insu Supreme Thermal {thick}" if thick else "Insu Supreme Thermal"

        return prod, rm, "Sqmt"

    if 'VCD' in name_upper:
        rm = "120gsm 20G" if '20G' in name_upper else "Alu. 1.0mm"
        return "VCD (Alu. Blade)", rm, "Sqmt"

    if 'BUTTERFLY DAMPER' in name_upper:
        return "Butterfly Damper", name, "Nos"

    if 'PLAIN SHEET' in name_upper:
        if 'ALU' in name_upper:
            rm = "Alu. 0.8mm"
        elif '22G' in name_upper:
            rm = "120gsm 22G"
        else:
            rm = "120gsm 24G"
        return "Plain Sheet", rm, "Sqmt"

    if 'SLITTED COIL' in name_upper:
        return "Slitted Coil", "120gsm Slit 18G" if '18G' in name_upper else "120gsm Slit 24G", "kg"

    if 'GI COIL' in name_upper:
        return "GI Coil", name, "kg"

    if 'POLYTHENE WRAPPING' in name_upper:
        return "Stretch Film", "Polythene wrapping", "Sqmt"
    if 'TDC CORNER' in name_upper:
        return "Corners 25mm", "Corners 25mm", "Nos"
    if 'CLEATS' in name_upper:
        return "Cleats", "Cleats", "Rmt"
    if 'GASKET' in name_upper:
        return "Gasket", "Gasket", "Rmt"
    if 'TAPE' in name_upper:
        return "Insulation Tape", name, "Nos"
    if 'C-CLAMPS' in name_upper or 'MS ANGLE CLAMP' in name_upper:
        return "C-Clamps", "MS Angle Clamp", "Nos"
    if 'CABLE TIE' in name_upper:
        return "Cable Tie", name, "Nos"
    if 'PRE-INSULATED MS PIPES' in name_upper:
        return "Pre-Insulated MS Pipes", name, "Rmt"
    if 'PRESSURE TESTING' in name_upper:
        return "Services", "Pressure Testing", "Job"

    tool_keywords = ['SPANNER', 'ALLEN KEY', 'DRIL BIT', 'FILE', 'HACKSAW', 'HAMMER', 'MACHINE', 'PLIER', 'RIVIT GUN', 'TESTER']
    if any(tk in name_upper for tk in tool_keywords):
        return "Tools & Equipment", name, "Nos"

    return name, name, "Nos"

def main():
    out_log = open('scratch/fast_log.txt', 'w', encoding='utf-8')
    def log(msg):
        out_log.write(str(msg) + "\n")
        out_log.flush()

    try:
        log("Loading workbook with BytesIO openpyxl...")
        with open('Documents/Accounts/Aug Sales 2026.xls', 'rb') as f:
            wb = openpyxl.load_workbook(io.BytesIO(f.read()), data_only=True)
        sheet = wb.active
        log(f"Opened sheet {sheet.title}, max_row={sheet.max_row}, max_column={sheet.max_column}")

        parsed_rows = []
        current_inv = None

        # Helper to get cell value
        def get_val(r, c):
            return sheet.cell(row=r, column=c).value

        for r in range(11, sheet.max_row + 1):
            dt = get_val(r, 1)
            p = get_val(r, 2)
            buyer = get_val(r, 3)
            consignee = get_val(r, 5)
            consignee_addr = get_val(r, 6)
            v_no = get_val(r, 7)
            order_no = get_val(r, 10)
            qty = get_val(r, 20)
            rate = get_val(r, 22)
            val = get_val(r, 23)

            p_str = clean_str(p)
            v_no_str = clean_str(v_no)

            if not p_str and not v_no_str and qty is None and val is None:
                continue

            if v_no_str != '':
                otf, party_name = extract_otf_and_party(p_str)
                site = extract_site(consignee, consignee_addr, party_name)
                
                # Format Date
                if isinstance(dt, (datetime.datetime, pd.Timestamp)):
                    dt_str = dt.strftime('%Y-%m-%d 00:00:00')
                else:
                    dt_str = str(dt) if dt else ""

                current_inv = {
                    'Date': dt_str,
                    'OTF': otf,
                    'Invoice No': v_no_str,
                    'Party Name': party_name,
                    'Site': site,
                    'Order No': clean_str(order_no)
                }
            elif current_inv is not None and p_str != '':
                is_qty_empty = (qty is None or str(qty).strip() == '')
                is_val_empty = (val is None or str(val).strip() == '')

                if is_qty_empty and is_val_empty:
                    if parsed_rows and parsed_rows[-1]['Invoice No'] == current_inv['Invoice No']:
                        parsed_rows[-1]['Raw Item Name'] += ' ' + p_str
                        prod, rm, u = parse_item_details(parsed_rows[-1]['Raw Item Name'])
                        parsed_rows[-1]['PRODUCT'] = prod
                        parsed_rows[-1]['RAW MATERIAL'] = rm
                        parsed_rows[-1]['UNITS'] = u
                else:
                    prod, rm, unit = parse_item_details(p_str)
                    try:
                        q_val = float(qty) if qty is not None else 0.0
                    except:
                        q_val = 0.0
                    try:
                        p_val = float(rate) if rate is not None else 0.0
                    except:
                        p_val = 0.0
                    try:
                        t_val = float(val) if val is not None else q_val * p_val
                    except:
                        t_val = q_val * p_val

                    parsed_rows.append({
                        'MONTH': 'August',
                        'Date': current_inv['Date'],
                        'OTF': current_inv['OTF'],
                        'Invoice No': current_inv['Invoice No'],
                        'Party Name': current_inv['Party Name'],
                        'Site': current_inv['Site'],
                        'PRODUCT': prod,
                        'RAW MATERIAL': rm,
                        'UNITS': unit,
                        'Qty': q_val,
                        'Price': p_val,
                        'Total': t_val,
                        'Raw Item Name': p_str
                    })

        log(f"Successfully parsed {len(parsed_rows)} billing rows!")
        df_out = pd.DataFrame(parsed_rows)
        log(f"Total August Sales Value: ₹{df_out['Total'].sum():,.2f}")
        df_out.to_csv('scratch/aug_billing_data_preview.csv', index=False, encoding='utf-8-sig')
        log("Saved preview to scratch/aug_billing_data_preview.csv")

    except Exception as e:
        log(f"ERROR: {e}")
        log(traceback.format_exc())
    finally:
        out_log.close()

if __name__ == '__main__':
    main()
