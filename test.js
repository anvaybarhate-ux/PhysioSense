const fetch = require('node-fetch');
async function run() {
    const res = await fetch('http://localhost:5001/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'T', email: 'test1@t.com', password: 'abc', role: 'patient' })
    });
    console.log(await res.json());
}
run();
