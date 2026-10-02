import urllib.request
import json

try:
    # 1. Login
    login_data = json.dumps({'username': 'admin', 'password': 'admin@2024'}).encode('utf-8')
    login_req = urllib.request.Request('http://localhost:5001/api/auth/login', data=login_data, headers={'Content-Type': 'application/json'})

    with urllib.request.urlopen(login_req) as login_res:
        login_body = json.loads(login_res.read().decode('utf-8'))
        token = login_body['token']
        print('[OK] Login successful! Role:', login_body['user']['role'])

    # 2. Call GET /api/accounts/billing-data
    data_req = urllib.request.Request('http://localhost:5001/api/accounts/billing-data', headers={'Authorization': f'Bearer {token}'})
    with urllib.request.urlopen(data_req) as data_res:
        res = json.loads(data_res.read().decode('utf-8'))
        print('[OK] Billing Data API Status:', data_res.status)
        print('Total Record Count:', res['count'])
        print(f"Total Revenue: Rs. {res['total_revenue']:,.2f}")
        print('Sample Item 0:', res['data'][0] if res['data'] else 'None')

    # 3. Test Download endpoint
    dl_req = urllib.request.Request('http://localhost:5001/api/accounts/download-billing-data', headers={'Authorization': f'Bearer {token}'})
    with urllib.request.urlopen(dl_req) as dl_res:
        excel_bytes = dl_res.read()
        print('[OK] Download API Status:', dl_res.status)
        print('Downloaded Excel Size:', len(excel_bytes), 'bytes')
        print('Content-Disposition:', dl_res.headers.get('Content-Disposition'))

except Exception as e:
    print('API Test Error:', e)
