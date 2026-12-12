# Backend setup (messages, visit counts, team roles)

The backend is optional. Without it the site and dashboard work as before. It adds:
- a contact form and "Report an error" form on the site, with a Messages inbox in the dashboard;
- page-view and buy-button counts (no cookies, no IP addresses stored, "Do Not Track" respected);
- team roles: owner, editor, support.

It is one Cloudflare Worker (`api/`) and one free D1 database. The tables create themselves on first use.

## Steps (all in a browser)
1. Cloudflare dashboard, Storage & Databases, D1, Create database. Name it `specgrid`. Copy the database ID.
2. In GitHub, open `api/wrangler.jsonc`, replace `REPLACE_WITH_YOUR_D1_DATABASE_ID` with that ID and commit.
3. Cloudflare dashboard, Workers & Pages, Create, import the `SpecGrid` repository. Name the Worker `specgrid-api`, set the root directory to `api`, and keep the default deploy command (`npx wrangler deploy`).
4. Open `https://specgrid-api.<your-subdomain>.workers.dev/api/health`. It should show `{"ok":true}`.
5. If your public site or admin addresses differ from the ones in `api/wrangler.jsonc` (`ALLOWED_ORIGINS`), edit them there. If the Worker has another address, paste it in the admin under Support & contact.
6. In the admin, Support & contact: paste the backend address and save. The site then shows the contact form and starts counting visits.
7. Optional: in the Worker settings add a secret called `IP_SALT` (any long random text) to strengthen the daily visitor hash.

## Roles
- Owner: the GitHub account that owns the repository. Everything, including the team.
- Editor: messages and visit numbers.
- Support: messages only (cannot delete).

Roles control the backend only. They do not limit changes to devices, pages and settings, which are saved to GitHub: anyone whose token can write to the repository can change those. Support and editor staff can log in with a GitHub token that has no repository access.

## Limits
- Visit numbers are page views, not unique visitors.
- No email notifications. New messages show on the dashboard.
- Messages are stored until you delete them. Tell visitors how you use their email (see your Privacy Policy page).

## Tests
`node --no-warnings api/test.mjs` runs the backend checks on an in-memory database.
