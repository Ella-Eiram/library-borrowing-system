// Run once on your laptop:  npm run gmail:token
// It opens Google's sign-in page, you allow "Send email on your behalf", and it prints the
// GMAIL_REFRESH_TOKEN to put in .env and in Render's Environment. Needs GMAIL_CLIENT_ID and
// GMAIL_CLIENT_SECRET in .env first (from a "Desktop app" OAuth client in Google Cloud).
import http from 'node:http';
import { exec } from 'node:child_process';
import { config } from '../src/config.js';

const SCOPE = 'https://www.googleapis.com/auth/gmail.send'; // send only: cannot read your inbox
const PORT = 3999;
const REDIRECT = `http://127.0.0.1:${PORT}`;

if (!config.gmailClientId || !config.gmailClientSecret) {
  console.error('Add GMAIL_CLIENT_ID and GMAIL_CLIENT_SECRET to .env first (see README, "Email").');
  process.exit(1);
}

const authUrl = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
  client_id: config.gmailClientId,
  redirect_uri: REDIRECT,
  response_type: 'code',
  scope: SCOPE,
  access_type: 'offline', // gives a refresh token
  prompt: 'consent', // always give a new refresh token
  login_hint: config.gmailUser,
});

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, REDIRECT);
  const code = url.searchParams.get('code');
  if (!code) {
    res.end(url.searchParams.get('error') ? `Google said: ${url.searchParams.get('error')}` : 'Waiting for Google...');
    return;
  }
  try {
    const r = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code, client_id: config.gmailClientId, client_secret: config.gmailClientSecret,
        redirect_uri: REDIRECT, grant_type: 'authorization_code',
      }),
    });
    const data = await r.json();
    if (!data.refresh_token) throw new Error(JSON.stringify(data));
    res.end('Done! Go back to the terminal and copy GMAIL_REFRESH_TOKEN. You can close this tab.');
    console.log('\nAdd this line to .env and to Render > Environment:\n');
    console.log(`GMAIL_REFRESH_TOKEN=${data.refresh_token}\n`);
  } catch (err) {
    res.end('Something went wrong; see the terminal.');
    console.error('Could not get the token:', err.message);
  }
  server.close();
});

server.listen(PORT, '127.0.0.1', () => {
  console.log('Opening Google sign-in. If the browser does not open, copy this link into it:\n');
  console.log(authUrl + '\n');
  const opener = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'start ""' : 'xdg-open';
  exec(`${opener} "${authUrl}"`);
});
