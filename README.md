# Calorie tracker

A weekly calorie counter that runs as a phone app. It gives you one budget for the whole week, a bar for each day, a weekly recap, barcode scanning, and a weight chart.

## Turn on the website

1. In this repo, open **Settings > Pages**.
2. Under **Build and deployment**, choose **Deploy from a branch**, then `main` and `/ (root)`, and save.
3. After a minute or two the app is at `https://<your-username>.github.io/<repo-name>/`.

## Put it on your phone

- **iPhone:** open the link in Safari, tap Share, then **Add to Home Screen**.
- **Android:** open the link in Chrome, tap the menu, then **Add to Home screen**.

Do this before you log anything, because the home screen app can keep its own separate data.

## Your data

Meals and weights are stored in the browser on your device (IndexedDB). Nothing is uploaded to this repo. Use **Settings > Backup** to save a copy or move to a new phone.

The app contacts two outside services:

- **Open Food Facts**, when you scan a barcode it hasn't seen. Only the barcode number is sent.
- **Anthropic**, only if you add your own API key in Settings for photo estimates. The key stays on your device and is left out of backups. Never commit a key to this repo.

## Files

There is no build step. Edit and push.

| File | What it is |
| --- | --- |
| `index.html` | Screens and styles |
| `app.js` | App logic |
| `sw.js` | Offline support |
| `manifest.webmanifest`, `icons/` | Home screen name and icons |
| `vendor/` | ZXing barcode reader and the Figtree font, with their licenses |

To run it locally: `python3 -m http.server`, then open `http://localhost:8000`.
