# Optional tenant QR signing

The normal in-office signing workflow remains available. The optional QR flow opens a mobile-first signing page hosted by Google Apps Script; tenants can use it over the internet without joining office Wi-Fi.

## Start the staff app

Run `npm start` and open `http://127.0.0.1:4173`. This is only a local static host for the staff interface; it does not store sessions or handle tenant signatures. The tenant page and signing backend run in Google Apps Script.

## Apps Script setup

1. In the Apps Script project connected to the contract spreadsheet, replace `code.gs` with the updated workspace version and add three HTML files named `TenantSign`, `TenantSignCss`, and `TenantSignJs`. Copy the matching `.html` workspace files into those Apps Script HTML files.
2. Run/authorize the script as its owner for Sheets, Drive, and Docs access, then deploy a new web-app version that executes as the spreadsheet owner. The deployed URL must match `WEB_APP_URL` in `app-config.js`.
3. Creating a tenant QR changes the linked Google Doc and existing PDF to **Anyone with the link — Viewer**. Confirm that this is appropriate for the contract before creating the QR.
4. Open the staff contract app, select a saved contract that has an editable Google Doc, and click **Show Optional Tenant Signing QR**. The QR opens the Apps Script tenant page. A successful signature updates the Doc, uploads a `_Signed.pdf`, and updates the ledger.

Apps Script creates a hidden `_TENANT_SIGNING_SESSIONS` sheet in the master spreadsheet when the first QR is created. Links are contract-specific, single-use, and expire after one hour. Expired and completed session rows are cleaned up after their retention period. Sessions left in `processing` or `failed` are retained and block another QR for that contract until an administrator checks the Doc and ledger and clears the session.

## Access and privacy

Anyone who obtains a tenant QR/link can open that contract's signing page until the link expires. The source Doc, existing PDF, and generated signed PDF are also viewable by anyone who obtains their Drive links. Do not share the QR or document links outside the intended tenant. Do not broaden the web-app audience without reviewing the access controls on the existing Apps Script API: it also serves staff actions and contract data.

The staff app generates QR images in the browser using a QR library loaded from jsDelivr; the signing URL is encoded locally and is not sent to a QR-generation service.

## Signed document output

The flow requires a linked, editable Google Doc. Apps Script adds the tenant signature to that Doc, uploads a PDF named with `_Signed.pdf` beside the Doc, and updates the contract row with the signed file links and `Signed` status. Completion is reported only after both file updates and the ledger update succeed. If an update fails after processing starts, the session is marked as needing staff attention to prevent a replay; an administrator must inspect the document and ledger and clear the failed session before another QR can be created.
