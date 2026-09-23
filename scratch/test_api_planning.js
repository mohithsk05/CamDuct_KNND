const http = require('http');

async function loginAndGetProjects() {
  const loginData = JSON.stringify({ username: 'plan_maalur', password: 'plan@24' });

  const loginReq = http.request('http://localhost:5001/api/auth/login', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(loginData)
    }
  }, (res) => {
    let body = '';
    res.on('data', chunk => body += chunk);
    res.on('end', () => {
      console.log('Login response status:', res.statusCode);
      const parsed = JSON.parse(body);
      console.log('Login user:', parsed.user);
      const token = parsed.token;

      // Now fetch /api/planning/projects?branch=maalur
      const projReq = http.request('http://localhost:5001/api/planning/projects?branch=maalur', {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${token}`
        }
      }, (pres) => {
        let pbody = '';
        pres.on('data', chunk => pbody += chunk);
        pres.on('end', () => {
          console.log('Projects response status:', pres.statusCode);
          console.log('Projects response body:', pbody);
        });
      });
      projReq.end();
    });
  });

  loginReq.write(loginData);
  loginReq.end();
}

loginAndGetProjects();
