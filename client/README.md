# RunWatch client

The React client uses React Router, Socket.IO, and CRACO. For the user walkthrough, see the [dashboard guide](../docs/dashboard.md). To run the client and server locally, follow the [development instructions](../README.md#development).

## Views and routes

[App.js](src/App.js) defines the routes. [Layout.jsx](src/common/components/Layout.jsx) renders the organization selector, main navigation, GitHub App API counter, and connection status.

| View | Route | Component |
| --- | --- | --- |
| Repository board | `/` | [Dashboard](src/features/dashboard/Dashboard.jsx) |
| Repository | `/repository/:repoName` | [RepositoryView](src/features/repository/RepositoryView.jsx) |
| Workflow history | `/workflow-history/:repoName/:workflowName` | [WorkflowHistory](src/features/workflows/WorkflowHistory.jsx) |
| Run details | `/workflow/:id` | [WorkflowDetails](src/features/workflows/WorkflowDetails.jsx) |
| Runners | `/runners` | [RunnersView](src/features/runners/RunnersView.jsx) |
| Runner groups | `/runners?view=groups` | [RunnerGroups](src/features/runners/RunnerGroups.jsx) |
| Statistics | `/stats` | [RepositoryStats](src/features/stats/RepositoryStats.jsx) |
| Settings | `/settings` | [Settings](src/features/settings/Settings.jsx) |

Use the [run and repository path helpers](src/common/utils/runs.js) to encode names such as `acme-cloud/web-platform` as one route parameter. [RunnerNavigation](src/features/runners/RunnerNavigation.jsx) builds URLs that preserve the organization and selected runner or group.

The [organization context](src/common/context/OrgContext.js) reads the `org` query parameter for the board, runner inventory, and statistics. Detail views use the repository owner. Settings has its own installation selector for imports.

## Data and live updates

[apiService.js](src/api/apiService.js) uses `REACT_APP_API_URL`. [socketService.js](src/api/socketService.js) opens one Socket.IO connection per tab at `/socket.io` using `REACT_APP_WEBSOCKET_URL` or the page origin. The [API counter](src/common/components/GitHubQuota.jsx) subscribes to `githubQuota` events and refreshes the shared snapshot every minute while the tab is visible. The [GitHub Pages demo](https://homeles.github.io/RunWatch/) builds from the `demo` branch. It replaces both services with sample data at build time and uses hash routes so deep links survive a page reload.

## Client checks

Run these commands in `client/` after installing dependencies:

```bash
npm test -- --ci --watchAll=false --runInBand
npx tsc --noEmit
npx eslint src/ --ext .js,.jsx,.ts,.tsx
npm run build
```

The production build goes in `client/build/`. The [nginx configuration](nginx.conf) sends direct requests for client routes to `index.html` and proxies API and Socket.IO requests to the server.
