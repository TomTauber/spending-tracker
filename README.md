# Spending tracker

A small web app for an iPhone home screen. It shows what is left this month in each bucket, and stores everything in a Google Sheet that an AI assistant can also read and update.

Plain HTML, CSS and JavaScript. No framework, no build step.

## Set it up

### 1. Google Sheet and Apps Script

1. Open <https://sheets.new> to make an empty Sheet.
2. Choose **Extensions > Apps Script**. Delete what is in the editor, paste all of [`apps-script/Code.gs`](apps-script/Code.gs), and save.
3. Pick **setup** in the function menu at the top and press **Run**. Google asks for permission the first time. If it says the app isn't verified, choose **Advanced > Go to (project name)**: it is your own script, and it can only open this one Sheet.
4. Copy the secret key from the execution log. Keep it in a password manager. Do not put it in this repo.
5. Choose **Deploy > New deployment**, click the gear, and pick **Web app**. Set **Execute as: Me** and **Who has access: Anyone**, then **Deploy**.
6. Copy the web app URL. It ends in `/exec`.

"Anyone" lets the phone reach the script without a Google sign-in. Without the key it only answers "bad_key".

### 2. GitHub Pages

1. Put the `/exec` URL in [`config.js`](config.js). The URL can be public; the key cannot.
2. Push this folder to a new public GitHub repo.
3. In the repo, open **Settings > Pages**. Under **Branch**, choose **main** and **/ (root)**, then **Save**.
4. After a minute or two the app is at `https://YOUR-NAME.github.io/REPO-NAME/`.

### 3. iPhone

1. Open that address in Safari.
2. Tap **Share > Add to Home Screen > Add**.
3. Open the app **from the home screen icon**, then type the key. The icon has its own storage, so a key typed in Safari does not carry over.

## Use it

- **Log a purchase:** tap the bucket, type the amount, tap **Save**. **Add note** and **Undo** appear for a few seconds. To cancel, swipe the pad down or tap outside it.
- **Extra money:** the same, with **Received** selected.
- **Lost money, or money with no bucket:** log it, tap **Add note**, then change **Kind** or **Bucket**.
- **Open a bucket:** tap it, then **Entries**. Change its limit, set the amount spent, or tap an entry to edit or delete it.
- **Past months:** tap **History**.

Extra money can go in as **Received** in a bucket or as a higher limit. Use one, not both, or it counts twice.

With no connection, changes wait on the phone and are sent later.

## Use it with an AI assistant

Give the assistant access to the Sheet (for Claude, the Google Sheets connector) and say "40 on food". The **Read me** tab in the Sheet tells it how to add rows. The app picks up changes when it opens, and every minute while it is open.

## Maintain it

- **Lost or leaked key:** run `showKey` or `changeKey` in the Apps Script editor.
- **Changed Code.gs:** choose **Deploy > Manage deployments > Edit > Version: New version > Deploy**. A *new deployment* would change the URL.
- **Try it without Google:** `node dev/server.mjs`
- **Run the tests:** `node --test dev/tracker.test.mjs`
