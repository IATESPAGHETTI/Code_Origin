// PullRequestDetail's analysis/tests/CI results used to live only in that
// component's local useState, so navigating to another sidebar tab and back
// (or between PRs) unmounted the page and threw the results away, forcing a
// full re-analyze + re-run of tests/CI every time. This module-level cache
// keeps the last result per PR id for the lifetime of the SPA session, so
// switching tabs just re-renders from cache instead of re-fetching.
const cache = new Map();

export function getCachedAnalysis(prId) {
  return cache.get(String(prId));
}

export function setCachedAnalysis(prId, data) {
  cache.set(String(prId), { ...getCachedAnalysis(prId), ...data });
}
