# Optional tenant QR signing

The QR flow is optional; the existing contract app and its normal in-office signing process remain available. It supports both a public Vercel deployment and the original local office service.

## Deploy online with Vercel

1. Push this project to GitHub and import the repository into Vercel. The Vercel build publishes only the tenant signing page and API; it does not publish the staff contract-management app.
2. Connect an Upstash Redis database to the Vercel project. Confirm `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` are set in Vercel's environment variables.
3. Generate an administrator secret with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` and add it to Vercel as `SIGNING_ADMIN_TOKEN`. Set `SIGNING_PUBLIC_URL` to the Vercel HTTPS domain, for example `https://your-project.vercel.app`.
4. Set `SIGNING_ADMIN_ORIGINS` in Vercel to the local staff app origins: `http://127.0.0.1:4173,http://localhost:4173,http://127.0.0.1:5502,http://localhost:5502`. The `5502` origins are for VS Code Live Server. Keep the administrator secret private; do not put it in `app-config.js` or commit it.
5. Deploy the updated `code.gs` as a new version of the Google Apps Script web app configured in `app-config.js`.
6. `SIGNING_API_URL` in the local `app-config.js` should be the Vercel HTTPS domain. Run the staff app locally with `npm start` (or use Live Server on an origin listed above), open a saved contract, and choose **Show Optional Tenant Signing QR**. Staff enter the administrator secret when prompted. Tenants can scan the QR using any internet connection; they do not need the office Wi-Fi.

QR links are random, contract-specific, single-use, and expire after one hour. Vercel stores active signing sessions in Upstash Redis for up to three hours so they remain available across serverless instances. This temporary session includes contract details and the tenant's submitted signature; the signed Google Doc and PDF are stored in Google Drive by Apps Script. Vercel API execution is configured for up to 240 seconds.

## Use locally in the office

1. Install Node.js 18 or newer, then run `npm install` once from the project folder.
2. Run `npm start` and open `http://127.0.0.1:4173` on the office computer.
3. Choose **Show Optional Tenant Signing QR**. Tenants must connect to the office Wi-Fi for a locally generated QR.

Do not expose the local Node service or port 4173 to the public internet. The local service keeps pending sessions in memory, so stopping it invalidates them.

## Signed document output

Both deployment modes require a linked, editable Google Doc. After a tenant signs, Apps Script adds the signature to the Google Doc, uploads a PDF copy named with `_Signed.pdf` beside the Doc, and updates the contract row with the signed file links and `Signed` status. The original PDF is retained. The app reports completion only after the backend confirms both files were updated.
