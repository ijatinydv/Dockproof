# Dockproof deployment and agent handoff

The owner will deploy manually. The project is a single Node 24 web service. No database, API keys, background jobs, persistent disks or separate static site are needed. The repository contains no live URL or claim of a successful public deployment.

## Owner checklist

1. Open the [Render dashboard](https://dashboard.render.com/), select **New → Blueprint**, and connect [ijatinydv/Dockproof](https://github.com/ijatinydv/Dockproof) on `main`. Use [render.yaml](../render.yaml) at the repository root.
2. Review the plan before applying. Expect exactly one **Free** Node web service in Singapore. Keep it on one instance. Check available [free usage and billing limits](https://render.com/docs/free) on the account. Stop if the preview shows a paid resource or a charge.
3. Apply the Blueprint. Wait for the first deployment to become Live. Copy the actual HTTPS service URL from Render. The name may receive a suffix. Use the assigned hostname for all demo links.
4. Visit `/healthz` on that hostname. Expect HTTP 200 and `{"status":"ok"}`. Open the site once before the judging session. [Free services](https://render.com/docs/free) can spin down after 15 minutes without requests and take time to resume.
5. Run the checks below. After future code pushes, use **Manual Deploy → Deploy latest commit** when ready. Automatic code deployments are off. Verify the deployed commit in the dashboard before recording.

### Manual fallback

If Blueprint import is unavailable, use **New → Web Service** instead. Do not provision both. Choose the same repository, main branch, Node runtime, Singapore region and Free instance. Leave root directory blank. Use these settings from the Blueprint.

| Field | Value |
| --- | --- |
| Build command | `npm ci --include=dev --ignore-scripts --no-audit --no-fund && npm run check` |
| Start command | `npm start` |
| Health check | `/healthz` |
| Auto-deploy | Off |

Render supplies [RENDER_EXTERNAL_URL](https://render.com/docs/environment-variables) and [PORT](https://render.com/docs/web-services#port-binding). Leave both at their platform defaults. Keep the Node engine in package.json. If another HTTPS proxy is used later, set DOCKPROOF_ORIGIN to its exact HTTPS origin, preserve Host and forward to PORT. Without a public origin the server deliberately binds to 127.0.0.1.

## Verification for the next agent

Use Node 24.12 or later within major 24. Run from the repository root.

```sh
npm ci
npm run check
npm run smoke
```

The smoke command starts and closes an ephemeral local server. Once the owner provides the deployed address, replace the example hostname below with that URL.

```sh
npm run smoke -- https://YOUR-SERVICE.onrender.com
```

The probe checks health, static assets, two fresh visitors, the $50 dispute, rejection of bad work, same-session recovery and reset isolation. It resets only its two temporary desks. Use only an owner-authorized deployment.

- Open normal and private browser windows. Run different invoices concurrently. Stop one and confirm the other finishes. Reload each, then reset one and check that the other retains its own report.
- Exercise impersonation, fake reviews, bad work and farming. Compare Recover audit against Try another checker. Confirm only recovery uses the reduced score. Check the custom invoice conflict, mobile layout and return controls.
- If health works but commands fail, check the assigned HTTPS hostname, cookies and Origin. For build failures inspect the first failed command and Node version. If the deployment is unhealthy, revert to a known good deploy through Render. Do not disable origin validation or upgrade the plan to work around a failure.

## Scope and constraints

This is a synthetic hackathon demo with anonymous cookie sessions. Same-profile tabs share a desk. No persistent accounts or durable history. Idle sessions expire after 20 minutes. Restarts, free-service sleep and redeployments can erase history. Keep one instance. Provide only invented data. Never paste cookies, credentials or real invoices into reports. The desk allows 120 simultaneous sessions, 30 finished runs per session and 60 commands per minute per visitor, with Stop exempt. Capacity and rate limits are local safeguards.

## Copy into the next agent

> Read README.md, docs/deployment.md, docs/code-tour.md and ARCHITECTURE.md. Inspect git status and the recent commits. The owner handles deployment. Do not provision resources, enable spending, publish or submit. Run npm run check and npm run smoke. When the owner supplies the deployed URL, run the hosted smoke check and browser checklist. Record the actual URL, deployed commit, results and limitations. Report failures honestly. If authorized to fix issues, preserve existing work, add regression tests and commit and push each verified change. Phase 8 still needs the final one-page summary, truthful AI disclosure, recording and submission verification. Read docs/demo.md and docs/submission.md before that stage. In the original workspace, phases/STATUS.md is local and intentionally ignored. A fresh clone will not include it.
