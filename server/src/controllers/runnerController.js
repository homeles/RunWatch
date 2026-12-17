import { successResponse, errorResponse } from '../utils/responseHandler.js';
import * as runnerService from '../services/runnerService.js';

// Sanitize external values before embedding in log messages to prevent log injection.
const sanitizeLog = (v) => (v == null ? '' : String(v).replace(/[\r\n\t\x00-\x1F\x7F]/g, ' '));

const VALID_STATUSES = new Set(['all', 'online', 'busy', 'idle', 'offline']);

// Check all installations rather than treating the first one as authoritative.
export async function checkRunnersStatus(req, res) {
  try {
    const { readable, coverage } = await runnerService.getFleet();
    return successResponse(
      res,
      {
        available: readable,
        reason: readable
          ? 'Runner inventory available'
          : coverage.warnings[0] ||
            'No accessible runners or runner groups. Check the GitHub App installations and permissions.',
      },
      'Runner permission status'
    );
  } catch {
    return successResponse(res, {
      available: false,
      reason: 'Could not load the GitHub App installations. Check permissions and retry.',
    });
  }
}

/**
 * GET /runners
 * Query params: status (all|online|busy|idle|offline), label, group
 */
export const listRunners = async (req, res) => {
  try {
    const { status = 'all', label = '', group = '' } = req.query;

    if (!VALID_STATUSES.has(status)) {
      return errorResponse(res, `Invalid status filter: ${sanitizeLog(status)}`, 400);
    }

    const { runners: inventory, groups, hostedRunners, coverage } = await runnerService.getFleet();
    let runners = inventory;

    if (status !== 'all') {
      runners = runners.filter((r) => (status === 'online' ? r.status !== 'offline' : r.status === status));
    }

    if (label) {
      const labelFilter = String(label).slice(0, 100).toLowerCase();
      runners = runners.filter((r) => r.labels.some((l) => l.toLowerCase().includes(labelFilter)));
    }

    if (group) {
      const groupFilter = String(group).slice(0, 100).toLowerCase();
      runners = runners.filter((r) => r.runnerGroup && r.runnerGroup.toLowerCase().includes(groupFilter));
    }

    // Enrich busy runners with active workflow/job info from RunWatch DB
    runners = await runnerService.enrichRunnersWithActiveJobs(runners);

    const summary = {
      total: runners.length,
      online: runners.filter((r) => r.status === 'idle').length,
      busy: runners.filter((r) => r.status === 'busy').length,
      offline: runners.filter((r) => r.status === 'offline').length,
    };

    const cacheInfo = runnerService.getCacheInfo();

    return successResponse(
      res,
      { runners, summary, cache: cacheInfo, groups, hostedRunners, coverage },
      'Runners fetched successfully'
    );
  } catch (error) {
    console.error('runnerController.listRunners error:', error);
    return errorResponse(res, 'Failed to fetch runners', 500, error);
  }
};

/**
 * POST /runners/cache/invalidate
 * Force-clear the runner cache so the next GET /runners fetches fresh data.
 */
export const invalidateCache = async (req, res) => {
  runnerService.invalidateCache();
  return successResponse(res, { invalidated: true }, 'Runner cache invalidated');
};

/**
 * GET /runners/:runnerId
 */
export const getRunner = async (req, res) => {
  try {
    const { runnerId } = req.params;

    if (!/^\d+$/.test(runnerId)) {
      return errorResponse(res, 'Invalid runner ID', 400);
    }

    const runner = await runnerService.getRunnerById(runnerId);

    if (!runner) {
      return errorResponse(res, 'Runner not found', 404);
    }

    return successResponse(res, runner, 'Runner fetched successfully');
  } catch (error) {
    const safeRunnerId = Number(req.params?.runnerId);
    console.error(
      'runnerController.getRunner error:',
      Number.isFinite(safeRunnerId) ? safeRunnerId : '[invalid]',
      error
    );
    return errorResponse(res, 'Failed to fetch runner', 500, error);
  }
};
