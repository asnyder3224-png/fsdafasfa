# Huddle: your own chat app with accounts

Runs on its own server. No Claude, no third-party services, no dependencies.

## Try it on your computer
    node server.js
Open http://localhost:3000, create an account, chat.

## Put it online (so your iPhone and friends can use it)
Deploy this folder to any Node host (Render, Railway, Fly.io, a VPS). Settings:
- Start command: `node server.js`
- It uses the PORT the host provides.
- Keep the data file on a persistent disk (set DATA_FILE=/path/on/disk/data.json), or accounts and messages reset on redeploy.
- The host must serve it over HTTPS.

## Install on iPhone
Open your site's address in Safari, tap Share, then Add to Home Screen.

## Notes
Passwords are hashed with scrypt. Login attempts are rate limited. Data is stored in one JSON file, which suits small groups, not thousands of users.
