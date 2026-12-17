# Use the RunWatch dashboard

The examples use sample data. In `acme-cloud/web-platform`, CI run #284 failed. Start on the [repository board](#find-a-workflow) to see what happened, or go straight to [the failed step](#inspect-a-failed-step).

[Runner access](#check-which-repositories-can-use-a-runner) · [API budget](#check-the-github-app-api-budget) · [Statistics](#compare-repositories-and-export-a-report) · [History sync](#import-workflow-history) · [Missing runs](#find-a-missing-or-stale-run)

## Find a workflow

1. Open **Workflows**. Choose an organization in the header or keep **All organizations**.
2. Press `/` and enter a repository or workflow name. To find workflows whose latest run failed, select **Failed**.
3. On a repository card, select the workflow name for its history. To skip history, select a run tile or the latest status badge.

![Repository board with two failed workflows and two queued workflows across six repositories](images/dashboard/board.png)

The status counts describe **one latest run per workflow**. Each row keeps up to ten runs, oldest on the left and newest on the right. The outline marks the latest run. If the newest tile is green, an older red tile won't put the workflow in **Failed**. Open the workflow history to find past failures.

The footer counts individual jobs for the selected organization, regardless of the board filters. In the example, two workflows are queued, but eleven jobs are queued. A workflow can have several jobs, including jobs that wait while another job runs.

### Customize the board

- **Order.** RunWatch sorts repositories by the newest matching run before splitting the results into pages. For a stable order, open **Filters** and set **Repository order** to **Name A–Z**.
- **Page size.** Under **Filters**, set **Repositories per page**. Each card initially shows up to three workflows. Use the link at the bottom of the card to see the rest.
- **Pins.** Use the pin icon on a card, then select **Pinned** to show only pinned repositories. Select **Pinned only** to return to the full board. You can pin up to 30 repositories.
- **Queue warning.** Under **Filters**, set how long a run can stay queued before the board flags it. The default is five minutes. This changes the warning, not the queue on GitHub.

Your browser saves your pins, page size, and queue warning. Sharing a board URL does not copy these preferences to another browser.

<details>
<summary>See the board on a phone</summary>

![Narrow layout with navigation below the organization selector and one repository card per row](images/dashboard/mobile.png)

</details>

## Compare workflows in a repository

Select the repository name on a card. **Run outcomes** covers all stored history for that repository. **Daily runs** shows the last 30 days.

Sort the workflow table by **Most failures** to find frequent failures, or by **Lowest pass rate** to account for differences in run volume. Open **Filters** to search by workflow name or file. Select a link in **Latest failed step** to inspect that failure, even if the workflow has since passed.

<details>
<summary>See the repository view</summary>

![The web-platform repository with four workflows, pass rates, and links to their latest failed steps](images/dashboard/repository.png)

</details>

## Find a recurring failure

1. Select the workflow name, such as **CI**. Choose a branch and run status to narrow the history.
2. Open **Filters** to choose a trigger or search for a run number, label, or failed step.
3. Check **Recurring failure**. Select the link in that panel to open the most recent run with that failure. You can also select a duration bar or a run number.

![CI history with a median duration of 3 minutes 22 seconds and four failures of the same step in 14 runs](images/dashboard/history.png)

In the example, **Run integration tests** failed in 4 of 14 runs. If three jobs in one matrix run fail at the same named step, RunWatch counts it once. The panel uses all matching runs, not just the five rows on the page.

**Run duration** shows up to 30 recent matching runs. The median uses completed runs in the chart with recorded durations. Select the run count beside the workflow name for statistics across the full workflow history, including the 95th percentile duration.

## Inspect a failed step

1. Open the failed run. When GitHub reports a failed step, RunWatch opens the failed job. Select **Jump to failed step** to focus that step.
2. Select a job in **Job timeline** to show or hide its steps. Compare the timing bars to see which jobs ran in parallel.
3. Select **View job logs** to read the output on GitHub. Use **Previous run** to compare with the preceding run when available.

![Run 284 with the test job expanded and step 4, Run integration tests, marked as failed](images/dashboard/failed-run.png)

Run #284 took 4 minutes 17 seconds. The `test` job took 1 minute 45 seconds, but the failed step took only 17 seconds. If GitHub did not report step details, use **View on GitHub** to investigate the run.

## Check which repositories can use a runner

1. Open **Runners**. Search for a runner or select a label. Use **Idle**, **Busy**, or **Offline** to narrow the self-hosted list.
2. Select the runner name to see its organizations and labels. Select the group name in its row to open **Runner groups**.
3. Under **Organization access**, check the repository selection, public repository policy, and workflow restrictions. Compare the labels in the job's `runs-on` setting with the runner's labels.
4. Select a member to return to its expanded runner row. Copy the URL to share the selection, or use the browser's Back button to return to the group.

<details>
<summary>See the shared runner in the inventory</summary>

![One idle macOS runner shared by three organizations, one busy Linux runner, and a separate larger GitHub-hosted pool](images/dashboard/runners.png)

</details>

![The enterprise Default group allows all eligible repositories in two organizations but only acme-mobile/client in the third](images/dashboard/runner-groups.png)

In this example, `macOS-build-01` appears in three organizations but counts as one idle runner. In `acme-mobile`, only `acme-mobile/client` has repository access through this group. An idle runner is not necessarily eligible for a queued job. Larger GitHub-hosted runners appear separately and do not count as idle self-hosted capacity.

To start with a group, open **Runners** and select **Runner groups**. Search by group, organization, or member. Check **Enterprise** or **Organization** before choosing a group named `Default`. The two groups can have different policies.

Both tabs use the same two-minute cache. **Refresh** requests fresh data from GitHub. If the inventory is incomplete, open **View warnings** before treating a missing runner as offline. See [runner discovery and coverage](../README.md#runners-and-runner-groups) for the limits of an organization installation.

## Check the GitHub App API budget

Select **API** beside **Live**. The panel shows requests used, requests left, the limit, and the time until each installation resets. Use **Refresh API limits** to refresh the readings.

![API panel showing three independent installation budgets and a lowest remaining percentage of 63.8% for acme-platform](images/dashboard/api-budget.png)

With one organization selected, the header shows that installation's remaining requests and limit. With **All organizations** and multiple installations, **API · lowest** follows the lowest remaining **percentage**. In this example, `acme-platform` has 9,564 of 15,000 requests left. The other installations cannot lend it requests.

The counter turns amber at 25% remaining and red at 10%. A stale reading is the last known value. **Unavailable** means RunWatch has no current reading, not that GitHub returned zero. If the header warns about partial data, check each installation before starting a large import.

RunWatch reads the rate-limit headers on GitHub responses and sends changes to the browser over Socket.IO. Visible tabs also refresh a shared snapshot every minute. The server checks `GET /rate_limit` only when it lacks a recent reading.

The counter tracks the installation's REST core requests, including calls outside this RunWatch instance. It excludes GraphQL, search, secondary limits, and the optional enterprise credential. The [public demo](https://homeles.github.io/RunWatch/) shows simulated API usage and reset times. It does not connect to a GitHub App.

## Compare repositories and export a report

1. Open **Statistics** and choose an organization or **All organizations**.
2. Select **Last 7 days**, **Last 30 days**, **Last 90 days**, or **All history**. Date ranges use UTC calendar days.
3. Sort by **Most failures**, **Most runs**, **Lowest pass rate**, or **Repository A–Z**. Select a repository name to open its workflows.
4. Select **Export CSV** to download all repositories in the selected organization and date range, including rows outside the preview.

<details>
<summary>See a 30-day report</summary>

![Statistics for 325 stored runs across six repositories with a pass rate of 87.5 percent](images/dashboard/statistics.png)

</details>

In the report, 265 runs passed and 38 failed. The pass rate is `265 ÷ (265 + 38) = 87.5%`, not `265 ÷ 325`. Failures include timeouts and startup failures. Skipped, cancelled, and active runs do not enter the calculation.

The totals and CSV cover the selected range. **Daily outcomes** shows seven days for the seven-day range and the latest 14 days otherwise.

## Import workflow history

Webhooks bring in new events. To import earlier runs, use **Settings**. A sync can update existing records and consume GitHub API requests.

1. Under **Sync workflow history**, verify **Organization**. This selector is independent of the board filter.
2. Set **History per workflow**. For example, a limit of 50 applies to each workflow in every accessible repository, not to the organization as a whole.
3. Check the previous sync size and errors. Select **Review sync** to check the scope without starting an import.
4. Select **Start sync** to confirm. Follow the progress, then open **Details** in **Sync history** to check the results.

![Settings showing the previous sync size, a limit of 50 runs per workflow, database health, and three sync records](images/dashboard/settings.png)

Under **Database**, check the stored run count and storage use. **Back up** and **Restore** require the admin token. Back up current data before restoring. A restore replaces the collections included in the file.

## Find a missing or stale run

**Live** means the browser is connected to the RunWatch server. It does not confirm that GitHub delivered a webhook.

1. On **Workflows**, select **All organizations**. Open **Filters** and select **Clear filters** to clear search, status, and pinned-only mode. Search for the repository and open the workflow history. The board shows only the most recent ten runs per workflow.
2. If the run exists but looks stale, expand its action menu in **Run history** and select **Sync run**. **Refresh** rereads RunWatch's stored data. **Sync run** requests an update from GitHub.
3. If the run is missing, open the repository and select **Sync runs**. For an organization with no stored history, [import workflow history](#import-workflow-history).
4. If new events still don't arrive, check the GitHub App installation's repository access and its recent `workflow_run` and `workflow_job` deliveries. See [webhook configuration](../README.md#github-webhook-configuration).

For several stuck runs, **Workflows** > **Filters** > **Sync stale runs** checks up to 50 queued or running records with no update for over an hour. It covers **all organizations**, regardless of the board filter. Review the confirmation before continuing.

**Delete run** removes the stored run from RunWatch after confirmation. It does not delete the GitHub Actions run.

[Back to the RunWatch README](../README.md)
