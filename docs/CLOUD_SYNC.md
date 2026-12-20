# Cloud Backup and Sync

## Status and dependencies

Cloud Sync is optional. IndexedDB remains the source of truth for local features and continues to work when the Supabase variables are empty, the user is signed out, Sync is disabled, or the network is unavailable.

The implementation uses Supabase Auth (email magic link), Postgres metadata tables with row-level security, and a private Storage bucket for raw stroke payloads. The browser receives only the project URL and publishable key. No service-role or secret key is used by this app.

This repository does not currently have a dedicated Supabase project attached. The migration is committed but has **not** been applied to a live project, and live Auth/Storage/RLS integration has not been verified.

## Configure a dedicated Supabase project

1. Create a Supabase project specifically for MyHandwriting. Do not reuse a database belonging to another application.
2. In the project, open **SQL Editor** and run the migration at **supabase/migrations/20261220000000_cloud_sync.sql** from this repository.
3. Run **supabase/tests/cloud_sync_security.sql** in SQL Editor. It raises an exception if required RLS, owner-bound policies, the private bucket, or the SECURITY INVOKER RPC is missing.
4. In **Authentication → URL Configuration**, set the Site URL to the production app origin and add the production and preview Settings URLs to the redirect allow list. The email link returns to /settings.
5. Copy the Project URL and the **publishable** key (the sb_publishable_... key) into your deployment environment:
   - NEXT_PUBLIC_SUPABASE_URL
   - NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
6. Redeploy the app. Keep both values empty in local-only deployments.
7. Open Settings → Cloud backup and sync, sign in, review the data disclosure, and explicitly tick the consent checkbox before pressing **Enable Cloud Sync**.

Never place a service-role key, secret key, database password, or other privileged credential in a NEXT_PUBLIC_ variable, browser source, or repository file.

## Data included

When the user explicitly enables Sync, the app may upload:
- Glyph catalog metadata.
- Glyph sample metadata and its raw stroke payload.
- Composition sample metadata and its linked stroke payload, when present.
- Collection session metadata, including user-entered notes.
- Saved Studio source text, render settings, seed, and render manifest (the text typed into a saved Studio project is included).
- Font project metadata.

App appearance preferences and exported PNG/SVG/PDF files are not uploaded. The local database is never deleted by disabling or disconnecting Cloud Sync.

Raw stroke data is uploaded as JSON to the private myhandwriting-sync bucket. Object names follow:

    <owner-uuid>/<project-uuid>/<sample-uuid>/<revision>/<operation-uuid>.json

The first path segment is checked against auth.uid() by Storage RLS. A private bucket is required; object retrieval remains protected by Storage policies.

## Sync behavior

- Sync starts only after the consent checkbox and **Enable Cloud Sync** action.
- Local edits are written to IndexedDB first. When Sync is enabled they also create a durable outbox operation with a stable operation UUID and the base revision.
- Each operation captures an immutable metadata/stroke snapshot before its first network attempt. Retries reuse that snapshot and the same operation UUID.
- Retry delay grows exponentially with jitter and is capped at 15 minutes. Failed operations remain in the outbox.
- Sync runs when requested manually, when the app becomes visible, and after the browser reports an online event. It is not a background daemon while the browser is closed.
- Remote revisions are compared with the local base revision. A mismatch preserves both snapshots in IndexedDB and shows a conflict resolver.
- Deletes are represented as tombstones in the remote metadata table. They do not silently erase the other device's local record until the change is synchronized.
- After a successful upload, older object revisions for that entity are removed. The newest revision remains private in Storage.

The device is bound to the first Cloud account that enables Sync. Signing in to a different account is blocked to prevent local data from one account being uploaded to another. Delete the linked account's Cloud data explicitly before linking this device to another account.

## Controls

**Disable Sync** pauses uploads and downloads but leaves Cloud data, the local database, and the account link in place.

**Disconnect** pauses Sync and signs out on this device. Local and Cloud data remain. Reconnect with the same account to continue.

**Delete Cloud data** requires confirmation and deletes this app's Cloud project and files for the signed-in account. It also clears this device's Sync outbox/link metadata. It does not delete local IndexedDB records. Deleting Cloud data cannot be undone.

## Verification

Automated repository checks cover:
- Sync stays out of the outbox while opt-in is off.
- Outbox entries keep stable operation IDs and immutable snapshots.
- Exponential retry delay and jitter bounds.
- IndexedDB schema migration to the conflict store.
- SQL security contract: RLS enabled on every sync metadata table, owner checks on policies, private Storage bucket and owner-folder policies, idempotency fingerprint, and a SECURITY INVOKER RPC.
- No service-role key reference in the browser Sync client/UI.

A live Supabase project is required to complete this integration matrix:

| Scenario | Expected result |
|---|---|
| Edit offline, reconnect | Local edit stays available; outbox retries on reconnect |
| Retry same operation ID | One remote revision is applied; duplicate request returns its original result |
| Two devices edit the same revision | Conflict is recorded; user can keep this device or use Cloud version |
| Use another user's row/object ID | RLS/Storage rejects the request |
| Upload fails part-way | Operation remains failed and retries without replacing its immutable snapshot |
| Restore on a second device | Catalog, metadata, and private stroke payloads are downloaded into IndexedDB |
| Delete Cloud data | Cloud rows and files are removed after confirmation; local records remain |

The SQL security check is a schema/policy assertion, not a substitute for testing requests with two real Auth users. Complete the live matrix after configuring the dedicated project.
