// Keep the API package version distinct from the version of the workspace.
export const apiVersion = '0.3.0';
export function deployedRevision(): string | null {
  const revision = process.env.VERCEL_GIT_COMMIT_SHA || process.env.OROSI_REVISION || process.env.GITHUB_SHA;
  return revision && /^[a-f0-9]{40}$/i.test(revision) ? revision : null;
}
