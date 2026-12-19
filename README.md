# PBB: The Takeover, online house

Housemates join from a link on their phone. They don't need an account or a sign-in. Kuya opens a separate page and types a secret code.

## Files
- `server.js`: the house server. It has no other dependencies.
- `adapter.js`: connects each screen to the server.
- `index.html`: Kuya's screen and the housemate screen.
- `practice.html`: the one-device practice game.
- `package.json`: tells the host how to start the server.

## Put it online for free (Render)
1. **Upload the files to GitHub.**
   1. Sign in at github.com, or make a free account.
   2. Click **New repository**, name it `pbb-house`, and click **Create repository**.
   3. Click **uploading an existing file**, drag in all 5 files, and click **Commit changes**.
2. **Create the web service.**
   1. Go to render.com and sign up with your GitHub account.
   2. Click **New +**, then **Web Service**, and pick the `pbb-house` repository.
3. **Fill in the settings.**
   - Language: **Node**
   - Build command: `npm install`
   - Start command: `node server.js`
   - Instance type: **Free**
   - Under **Environment Variables**, add `KUYA_PIN` with a secret code only you know, for example `kuya2026`.
4. **Deploy.** Click **Deploy Web Service** and wait for **Live**. You get a link like `https://pbb-house-xxxx.onrender.com`.

## On the day
- **Kuya:** open `https://YOUR-LINK.onrender.com/kuya` on a laptop and type your code.
- **Housemates:** open `https://YOUR-LINK.onrender.com` on their phones. You can send it in the group chat or turn it into a QR code.
- **Before the event:** Render's free plan sleeps after 15 minutes with no visitors, and the first visit after that takes about a minute. Open Kuya's page about 5 minutes early. While Kuya's page stays open, it keeps the house awake.
- **Restarts:** if the server ever restarts, Kuya's open screen puts the saved game back automatically. Keep Kuya's tab open.

## Run it on your own laptop instead
1. Install Node.js from nodejs.org.
2. In this folder, run `node server.js`.
3. Kuya opens `http://localhost:8080/kuya`. Phones on the same Wi-Fi open the address that the window prints.
