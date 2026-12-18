# Rollcall for Vercel

The `vercel` branch contains the React app and a Vercel Function at `/api/college`. The separate `main` branch hosts compiled GitHub Pages files.

## Deploy from this branch

Select the `vercel` branch as the deployment source, keep the repository root as the project root, and use Vite with `npm run build` and output directory `dist`. Check the deployment's source branch before promoting it. Alternatively, clone just this branch and run the Vercel CLI from its root.

```sh
git clone --single-branch --branch vercel https://github.com/preetambs9538-commits/rollcall.git rollcall-vercel
cd rollcall-vercel
npm ci
npm run build
npm test
npx vercel --prod
```

Manual imports and offline storage work without provider setup. Saved data is local to the browser and site origin. Export a backup from the old site before switching domains.

## College sign-in needs provider registration

The existing HTTP portal cannot be used with this integration. No compatible college provider has been confirmed. Ask the college for an OAuth 2.0 confidential web client with authorization code, PKCE S256, client_secret_post, and permission to read the signed-in student's attendance. Register the exact HTTPS production site root including its trailing slash as the callback. Students enter their credentials on the college site.

Set these server-side production environment variables in Vercel, then redeploy. Keep secrets out of Git and all VITE_ variables.

| Variable | Value |
| --- | --- |
| ROLLCALL_ORIGIN | HTTPS production origin without a path |
| COLLEGE_CLIENT_ID | Registered OAuth client ID |
| COLLEGE_CLIENT_SECRET | Registered high-entropy client secret |
| COLLEGE_AUTHORIZE_URL | Official HTTPS authorization endpoint |
| COLLEGE_TOKEN_URL | Official HTTPS token endpoint |
| COLLEGE_ATTENDANCE_URL | Official HTTPS courses endpoint accepting a Bearer access token |
| COLLEGE_SCOPE | Optional provider scope, defaults to attendance.read |

The course endpoint must accept semester_type and slot_year (2026-27) and return records understood by src/data.ts. Adapt the response mapping to the approved API before launch if necessary. Test with an authorized account before sharing. The integration requests attendance only. Accepting a replacement can remove previously saved marks, history and timetable for that semester.

The browser receives a secure HttpOnly transaction cookie for up to 180 seconds. The function exchanges the code and fetches attendance in one request. It does not persist access tokens or return them to the browser. Token validity and the college login session are controlled by the provider. Refresh starts a new authorization flow. Without configuration the function returns 503 and the app keeps saved records.
