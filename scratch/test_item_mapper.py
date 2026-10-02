import json
import re

with open('scratch/aug_items.json', 'r', encoding='utf-8') as f:
    items = json.load(f)

def parse_tally_item(item_name):
    name = item_name.strip()
    
    # 1. Box Duct with TDF / Plain Duct
    # e.g., "24G TDF Plain Duct", "20G TDF Plain Duct ( L-Shape )", "22G ALUMINUM DUCT (L - Shape)"
    if 'TDF Plain Duct' in name or 'TDF PLAIN DUCT' in name or ('ALUMINUM DUCT' in name.upper() and 'ROUND' not in name.upper()):
        prod = "Box Duct with TDF"
        if '24G' in name or '24g' in name:
            rm = "120gsm 24G"
        elif '22G' in name or '22g' in name:
            if 'ALUMINUM' in name.upper() or 'ALU' in name.upper():
                rm = "Alu. 0.8mm"
            else:
                rm = "120gsm 22G"
        elif '20G' in name or '20g' in name:
            rm = "120gsm 20G"
        elif '18G' in name or '18g' in name:
            rm = "120gsm 18G"
        elif '26G' in name or '26g' in name:
            rm = "120gsm 26G"
        else:
            rm = "120gsm 24G"
        unit = "Sqmt"
        return prod, rm, unit

    # 2. Spiral Oval Duct / Coupling
    if 'Spiral Oval Duct Coupling' in name:
        prod = "Spiral Oval Duct Coupling"
        if '20G' in name:
            rm = "120gsm Slit 20G"
        elif '22G' in name:
            rm = "120gsm Slit 22G"
        else:
            rm = "120gsm Slit 20G"
        unit = "Sqmt"
        return prod, rm, unit

    if 'Spiral Oval Duct' in name or 'SPIRAL OVAL DUCT' in name.upper():
        if 'VCD' in name.upper():
            prod = "Spiral Oval VCD"
            rm = "120gsm 20G"
            unit = "Sqmt"
            return prod, rm, unit
        prod = "Spiral Oval Duct"
        if '22G' in name:
            rm = "120gsm Slit 22G"
        elif '24G' in name:
            rm = "120gsm Slit 24G"
        elif '20G' in name:
            rm = "120gsm Slit 20G"
        else:
            rm = "120gsm Slit 22G"
        unit = "Sqmt"
        return prod, rm, unit

    # 3. Round Duct / Spiral Round Duct / Collars / Flanges / Couplings
    if 'Spiral Round Duct' in name or ('Round Duct' in name and 'Collar' not in name and 'Flange' not in name):
        prod = "Spiral Round Duct"
        if '24G' in name or '24g' in name:
            rm = "120gsm Slit 24G"
        elif '22G' in name or '22g' in name:
            rm = "120gsm Slit 22G"
        else:
            rm = "120gsm Slit 24G"
        unit = "Sqmt"
        return prod, rm, unit

    if 'Round Duct Collar' in name or 'Round Collar' in name:
        match = re.search(r'(\d+mm\s*Dia)', name, re.IGNORECASE)
        dia = match.group(1) if match else ""
        prod = f"Round Collar {dia}".strip()
        rm = "120gsm 24G"
        unit = "Nos"
        return prod, rm, unit

    if 'Round Flange' in name:
        match = re.search(r'(\d+mm\s*Dia)', name, re.IGNORECASE)
        dia = match.group(1) if match else ""
        prod = f"Round Flange {dia}".strip()
        if '18g' in name.lower():
            rm = "120gsm 18G"
        else:
            rm = "120gsm 24G"
        unit = "Nos"
        return prod, rm, unit

    if 'Round Cuppling' in name or 'Round Coupling' in name:
        prod = "Round Coupling"
        rm = "120gsm 22G" if '22g' in name.lower() else "120gsm 24G"
        unit = "Nos"
        return prod, rm, unit

    # 4. Mixing Box
    if 'Mixing Box' in name:
        # Check if with insulation
        if 'Insulation' in name or 'Insu' in name:
            prod = "Mixing Box with Insulation"
            # Extract dimensions if present
            dim_match = re.search(r'\(([\d\w\.\s\+xX]+)\)', name)
            if dim_match:
                prod = f"Mixing Box ({dim_match.group(1)})"
            rm = "120gsm 24G + Insulation"
        else:
            dim_match = re.search(r'\(([\d\w\.\s\+xX]+)\)', name)
            if dim_match:
                prod = f"Mixing Box ({dim_match.group(1)})"
            else:
                prod = "Mixing Box"
            rm = "120gsm 24G"
        unit = "Nos"
        return prod, rm, unit

    # 5. Insulation & Flange Insulation
    if 'Insulation' in name or 'INSULATION' in name or 'Rubber Foam' in name or 'Acoustic' in name:
        is_flange = 'Flange' in name
        is_foil = 'Aluminium Foil' in name or 'Alu.Foil' in name or 'Alu. Foil' in name
        is_gc = 'GC Cloth' in name
        is_acou = 'Acoustic' in name
        
        thick = ""
        thick_match = re.search(r'(\d+\s*mm)', name, re.IGNORECASE)
        if thick_match:
            thick = thick_match.group(1).replace(" ", "")

        if is_flange:
            prod = "Insulation Flange"
        else:
            prod = "Insulation"

        if is_acou:
            rm = f"Insu Supreme {thick} Acou." if thick else "Insu Supreme Acou."
        elif is_foil:
            rm = f"Insu Supreme Thermal {thick} Al. Foil" if thick else "Insu Supreme Thermal Al. Foil"
        elif is_gc:
            rm = f"Insu Supreme Thermal {thick} Glass Cloth" if thick else "Insu Supreme Thermal Glass Cloth"
        else:
            rm = f"Insu Supreme Thermal {thick}" if thick else "Insu Supreme Thermal"

        unit = "Sqmt"
        return prod, rm, unit

    # 6. VCD (Volume Control Damper) & Butterfly Damper
    if 'VCD' in name:
        if '20G' in name:
            prod = "VCD (Alu. Blade)"
            rm = "120gsm 20G"
        else:
            prod = "VCD (Alu. Blade)"
            rm = "Alu. 1.0mm"
        unit = "Sqmt"
        return prod, rm, unit

    if 'Butterfly Damper' in name:
        prod = "Butterfly Damper"
        rm = name
        unit = "Nos"
        return prod, rm, unit

    # 7. Plain Sheet & Slitted Coil / GI Coil
    if 'Plain Sheet' in name:
        prod = "Plain Sheet"
        if 'Aluminium' in name or 'Alu' in name:
            rm = "Alu. 0.8mm"
        elif '22G' in name:
            rm = "120gsm 22G"
        elif '24G' in name:
            rm = "120gsm 24G"
        else:
            rm = "120gsm 24G"
        unit = "Sqmt"
        return prod, rm, unit

    if 'Slitted Coil' in name:
        prod = "Slitted Coil"
        rm = "120gsm Slit 18G" if '18G' in name else "120gsm Slit 24G"
        unit = "kg"
        return prod, rm, unit

    if 'GI Coil' in name:
        prod = "GI Coil"
        rm = name
        unit = "kg"
        return prod, rm, unit

    # 8. Accessories (Polythene Wrapping, TDC Corner, Cleats, Gasket, Tape, Clamps)
    if 'Polythene Wrapping' in name:
        return "Stretch Film", "Polythene wrapping", "Sqmt"
    if 'TDC Corner' in name:
        return "Corners 25mm", "Corners 25mm", "Nos"
    if 'Cleats' in name:
        return "Cleats", "Cleats", "Rmt"
    if 'Gasket' in name:
        return "Gasket", "Gasket", "Rmt"
    if 'Tape' in name:
        return "Insulation Tape", name, "Nos"
    if 'MS Angle Clamp' in name or 'C-Clamps' in name:
        return "C-Clamps", "MS Angle Clamp", "Nos"
    if 'Cable Tie' in name:
        return "Cable Tie", name, "Nos"
    if 'Pre-Insulated MS Pipes' in name:
        return "Pre-Insulated MS Pipes", name, "Rmt"
    if 'Pressure Testing' in name:
        return "Services", "Pressure Testing", "Job"

    # 9. Tools / Hardware
    tool_keywords = ['Spanner', 'Allen Key', 'Dril Bit', 'File', 'Hacksaw', 'Hammer', 'Machine', 'Plier', 'Rivit Gun', 'Tester']
    if any(tk in name for tk in tool_keywords):
        return "Tools & Equipment", name, "Nos"

    # Default fallback
    return name, name, "Nos"

results = []
for item in items:
    p, rm, u = parse_tally_item(item)
    results.append({'Original Item': item, 'PRODUCT': p, 'RAW MATERIAL': rm, 'UNITS': u})

print(f"Mapped {len(results)} items:")
for r in results:
    print(f"[{r['Original Item']}] -> PROD: '{r['PRODUCT']}' | RM: '{r['RAW MATERIAL']}' | UNIT: '{r['UNITS']}'")
