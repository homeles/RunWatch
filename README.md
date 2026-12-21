# RunWatch

RunWatch is a self-hosted dashboard for GitHub Actions. See which workflows are failing across your organizations, follow a run to its failed step, and check which runner groups can take a queued job.

[Try the demo](https://homeles.github.io/RunWatch/) · [Dashboard guide](docs/dashboard.md) · [Set up RunWatch](#setup-instructions) · [Docker Compose](#docker-deployment) · [Helm](helm/runwatch/README.md) · [Development](#development)

<picture>
  <source media="(max-width: 600px)" srcset="docs/images/dashboard/mobile.png">
  <img alt="RunWatch repository board with the failed CI run #284 in acme-cloud/web-platform" src="docs/images/dashboard/board.png">
</picture>

## Usage

### Using the repository board

Open **Workflows**. The board puts repositories with the newest matching runs first, across all pages. Press `/` to find a repository or workflow. Select **Failed** to see workflows whose latest run failed. The history tiles still show up to ten runs, oldest to newest.

In the example above, select **CI** in `acme-cloud/web-platform` to see how often it fails. Select **#284** to go straight to the failed job. The [dashboard guide](docs/dashboard.md#find-a-recurring-failure) follows that run to step 4 and the GitHub job logs.

| To do this | Start here |
| --- | --- |
| Pin repositories, change the sort order, or flag long queues | [Workflows](docs/dashboard.md#customize-the-board) |
| Check why an idle runner can't take a job | [Runners and runner groups](docs/dashboard.md#check-which-repositories-can-use-a-runner) |
| Compare pass rates or export a CSV | [Statistics](docs/dashboard.md#compare-repositories-and-export-a-report) |
| Import earlier workflow runs or check sync errors | [Settings](docs/dashboard.md#import-workflow-history) |
| Find a missing run or refresh a stuck status | [Troubleshoot missing or stale runs](docs/dashboard.md#find-a-missing-or-stale-run) |

### GitHub App API budget

Select **API** next to **Live** for each installation's remaining REST core requests, usage, and reset time. With multiple installations and **All organizations** selected, **API · lowest** shows the installation with the lowest percentage left. GitHub does not pool these limits. [Read the counter and its warnings](docs/dashboard.md#check-the-github-app-api-budget).

**Live** means the browser has a Socket.IO connection to RunWatch. It does not confirm webhook delivery from GitHub.

## Setup instructions

For a local Docker Compose deployment, you need Git, Docker with the Compose plugin, and a GitHub App installed on the repositories you want to monitor. GitHub must be able to reach the webhook URL for live updates. You can import history without waiting for a webhook.

### Environment configuration

```bash
git clone https://github.com/homeles/RunWatch.git
cd RunWatch
cp .env.example .env
```

Edit the root `.env` file. Keep it and the App private key out of version control. Generate a different random value for each password, the admin token, and the webhook secret. For example, run `openssl rand -hex 32` once per value.

| Variable | What to set |
| --- | --- |
| `MONGO_ROOT_USERNAME`, `MONGO_ROOT_PASSWORD` | Credentials for MongoDB initialization. Use a different account for RunWatch. |
| `MONGO_APP_USERNAME`, `MONGO_APP_PASSWORD` | Credentials for the application database user. Use a URL-safe password, such as a random hex string. |
| `MONGODB_URI` | For a server outside Compose, supply a literal connection string with the application credentials. Compose builds its own URI from the variables above. |
| `ADMIN_API_TOKEN` | An independent secret for database backup and restore. It does not protect the entire dashboard. |
| `GITHUB_APP_ID`, `GITHUB_APP_PRIVATE_KEY_PATH` | The App ID and the path to its private key on the host. Compose mounts the file read-only. |
| `GITHUB_WEBHOOK_SECRET` | The same secret you set on the GitHub App. |
| `CLIENT_URL` | The browser origin, including the scheme and any nonstandard port. The Compose default is `http://localhost`. |
| `REACT_APP_API_URL`, `REACT_APP_WEBSOCKET_URL` | For local Compose, use `http://localhost/api` and `ws://localhost`. For HTTPS, use `https://` and `wss://` with your host. |

Keep `NODE_ENV=production` for deployment. If you change the browser origin, update all three client URLs and rebuild the Compose client. A browser on another machine interprets `localhost` as that machine, not the Docker host.

### GitHub webhook configuration

1. Create or edit a GitHub App. Set its webhook URL to `https://<your-webhook-host>/api/webhooks/github` and use the secret from `GITHUB_WEBHOOK_SECRET`.
2. Under **Permissions & events**, grant the read permissions below for the views you use. Subscribe to **Workflow run** and **Workflow job**. RunWatch uses the run event for the workflow outcome and the job event for job and step updates.
3. Install the App on each organization and select the repositories to monitor. For an existing installation, approve any requested permission changes.
4. Set the App ID and private key path in `.env`.

| GitHub App permission | Access | Used for |
| --- | --- | --- |
| Repository: Actions | Read | Workflow history, jobs, and syncs |
| Repository: Metadata | Read | Repository information |
| Organization: Self-hosted runners | Read | Organization runners, runner groups, and membership |
| Repository: Administration | Read | Repository-level self-hosted runners |

Configure the webhook on the App once. You do not need a second webhook on each repository. If you use a public webhook proxy, forward only the webhook endpoint and keep the dashboard and the rest of the API private.

## Deployment

### Docker deployment

The [Compose file](docker-compose.yml) starts MongoDB, the Node.js server, and nginx with the React client. By default, it publishes host ports 80 and 5001. Restrict both to trusted clients before you start. MongoDB stays on the Compose network.

```bash
docker compose up -d --build
docker compose ps
curl -fsS http://localhost/api/health
```

The health endpoint returns `{"status":"ok"}`. Open [RunWatch](http://localhost) and check **Settings** for the GitHub App connection. To populate an empty board, [import workflow history](docs/dashboard.md#import-workflow-history) or run a workflow in an installed repository.

Use `docker compose logs -f server` to follow server logs. `docker compose down` stops the stack and keeps the database volume. The optional [deploy script](deploy.sh) uses the `docker-compose` command. Its `clean` command also deletes the volumes, including stored history.

For Kubernetes, see the [Helm chart](helm/runwatch/README.md). The chart requires an external MongoDB instance.

### Runners and runner groups

The [runner inventory](docs/dashboard.md#check-which-repositories-can-use-a-runner) shows what connected installations can see. An organization group and an inherited enterprise group can both be named `Default`. GitHub can also return a different ID for the same inherited group in each organization.

To show a shared enterprise group once across organizations, set `RUNWATCH_RUNNER_ENTERPRISES` in the Compose `.env` file. Use the enterprise slug as the key and the connected organization names as the values. Keep the single quotes around the JSON.

```dotenv
RUNWATCH_RUNNER_ENTERPRISES='{"acme":["acme-cloud","acme-mobile","acme-platform"]}'
```

Update the map when organizations move, then recreate the server with `docker compose up -d server`. The map identifies related organizations. It grants no access. RunWatch matches inherited groups by enterprise and name. Without the map, it keeps them separate. Organization-owned groups always stay separate.

RunWatch checks repository-level runners for the first 100 repositories per installation. This limit does not apply to organization runner groups. RunWatch reads up to 10,000 entries per group or membership list and up to 1,000 selected repository names per group and organization. An incomplete result is not an empty list.

<details>
<summary>Optional enterprise catalog for groups shared with no connected organizations</summary>

Organization installations cannot see unshared enterprise groups. If you need the full catalog, first review [GitHub's enterprise runner group permissions](https://docs.github.com/en/enterprise-cloud@latest/rest/actions/self-hosted-runner-groups#list-self-hosted-runner-groups-for-an-enterprise) with your enterprise administrator. The classic `manage_runners:enterprise` scope allows writes, even though RunWatch only sends GET requests.

Keep the organization map above. Mount the approved secret as a read-only file in the server container and set `RUNWATCH_ENTERPRISE_TOKEN_FILE` in the server environment to its container path. The default Compose file does not pass this variable or mount the file. Never put the token value in the client, repository, or Compose file.

The catalog can reveal group members and selected organizations to anyone who can open RunWatch. Restrict dashboard access accordingly. If the catalog is unavailable, RunWatch reports only what connected installations can see.

</details>

## Architecture

The Express server verifies GitHub webhook signatures and stores workflow runs and jobs in MongoDB. Socket.IO notifies connected browsers when records change. The React client reads the updated data through nginx, which proxies `/api` and `/socket.io` to the server.

The repository board requires MongoDB 5.2 or newer for `$top` and `$topN`. Use a supported MongoDB release. Update the client and server together.

| Endpoint | Response |
| --- | --- |
| `GET /api/board` | Repository pages with up to ten recent runs per workflow. Supports `org`, `search`, `status`, `sort=recent` or `sort=name`, `pinned`, `page`, and `pageSize`. |
| `GET /api/runners` | Runner inventory, group membership, access policies, coverage warnings, and cache age. Both runner tabs share a two-minute cache. |
| `GET /api/stats` | Totals and daily outcomes. Set `days` to `7`, `30`, `90`, or `0` for all history. Use `daily` for charts. `recentRuns` contains at most 100 runs. |
| `GET /api/github/rate-limits` | One REST core reading per GitHub App installation. The server reads GitHub response headers and shares a fallback check when readings are missing or stale. |

## Security

RunWatch does not provide user sign-in. Put the dashboard, Socket.IO, and API behind an authenticated proxy or restrict them to a trusted network. A CORS allowlist is not authentication.

- In production, Express and Socket.IO require `CLIENT_URL`. Development also allows `http://localhost:3000`. Clients without an `Origin` header can connect.
- The server uses Helmet, trusts one proxy hop, and limits general API traffic to 1,000 requests per IP per 15 minutes. `/api/sync` has a separate limit of 10 requests per IP per minute. GitHub webhook delivery is exempt from the general limit.
- The server limits ordinary JSON requests to 10 MB. The restore endpoint accepts up to 100 MB after authentication.
- Compose initializes an application database user and keeps the MongoDB port off the host network.

### Accessing backup and restore endpoints

Use **Settings** > **Database** or supply `ADMIN_API_TOKEN` as a bearer token or an `X-Admin-Token` header. Keep backups private. To save a backup from a local deployment:

```bash
curl -fsS -H "Authorization: Bearer $ADMIN_API_TOKEN" \
	-o backup.json http://localhost/api/database/backup
```

**Restore replaces the collections in the file.** Back up the current database before you restore. Check the response for errors in each collection.

```bash
curl -fsS -H "Authorization: Bearer $ADMIN_API_TOKEN" \
	-H 'Content-Type: application/json' \
	--data-binary @backup.json http://localhost/api/database/restore
```

## Development

Use Node.js 24 LTS (24.15 or newer) for development. The client tools also support Node.js 22.22.2 or newer on the 22.x line and Node.js 26+. For a native server, set `NODE_ENV=development` and `PORT=5001` in the root `.env`. Set `MONGODB_URI` to a database reachable from the host. The Compose hostname `mongodb` is internal to the Compose network. The server does not expand variable references in `.env`.

In one terminal, start the server:

```bash
cd server
npm ci
npm run dev
```

In another terminal, start the client:

```bash
cd client
npm ci --include=dev
npm run dev
```

Open [the development client](http://localhost:3000). Vite proxies `/api` and `/socket.io` to the server on port 5001. See the [client guide](client/README.md) for routes and checks. Run `npm test` in `server/` for the server tests.

## License

[MIT](LICENSE)
