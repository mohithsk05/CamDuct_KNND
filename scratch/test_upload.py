import urllib.request
import json
import uuid

# 1. Login
login_data = json.dumps({'username': 'accounts_maalur', 'password': 'accounts@24'}).encode('utf-8')
login_req = urllib.request.Request('http://127.0.0.1:5001/api/auth/login', data=login_data, headers={'Content-Type': 'application/json'})

with urllib.request.urlopen(login_req) as res:
    token = json.loads(res.read().decode('utf-8'))['token']
    print("Login OK! Token:", token[:20])

# 2. Upload file
with open('Documents/Accounts/Aug Sales 2026.xls', 'rb') as f:
    file_bytes = f.read()

boundary = '----WebKitFormBoundary' + uuid.uuid4().hex
body = []

body.append(f'--{boundary}\r\n'.encode('utf-8'))
body.append(f'Content-Disposition: form-data; name="tally_file"; filename="Aug Sales 2026.xls"\r\n'.encode('utf-8'))
body.append(f'Content-Type: application/vnd.ms-excel\r\n\r\n'.encode('utf-8'))
body.append(file_bytes)
body.append(f'\r\n--{boundary}\r\n'.encode('utf-8'))
body.append(f'Content-Disposition: form-data; name="branch"\r\n\r\nmaalur\r\n'.encode('utf-8'))
body.append(f'--{boundary}--\r\n'.encode('utf-8'))

payload = b''.join(body)

upload_req = urllib.request.Request(
    'http://127.0.0.1:5001/api/accounts/upload-tally-sheet?branch=maalur',
    data=payload,
    headers={
        'Authorization': f'Bearer {token}',
        'Content-Type': f'multipart/form-data; boundary={boundary}',
        'Content-Length': str(len(payload))
    }
)

try:
    with urllib.request.urlopen(upload_req) as up_res:
        res_text = up_res.read().decode('utf-8')
        print("Upload Response Status:", up_res.status)
        print("Upload Response Text:", res_text)
except Exception as e:
    print("Upload Error:", e)
    if hasattr(e, 'read'):
        print("Error Response Body:", e.read().decode('utf-8'))
