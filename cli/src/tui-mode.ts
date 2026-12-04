// ---------------------------------------------------------------------------
// Dual-mode TUI decision, copied from Nx's shouldUseDynamicLifeCycle:
//   env override → !stdout.isTTY → isCI() → explicit flag → interactive
// Pure and injectable so the whole precedence matrix is unit-tested.
// ---------------------------------------------------------------------------

export type TuiMode = 'interactive' | 'static';

/** CI detection env list — the same signals Nx checks. */
export const CI_ENV_VARS = [
  'CI',
  'GITHUB_ACTIONS',
  'JENKINS_URL',
  'GITLAB_CI',
  'BUILDKITE',
  'TF_BUILD',
  'CIRCLECI',
  'TEAMCITY_VERSION',
  'TRAVIS',
] as const;

export function isCi(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return CI_ENV_VARS.some((name) => {
    const value = env[name];
    return value !== undefined && value !== '' && value !== 'false';
  });
}

export interface TuiModeInput {
  env: Record<string, string | undefined>;
  stdoutIsTTY: boolean;
  staticFlag: boolean;
}

export function resolveTuiMode({
  env,
  stdoutIsTTY,
  staticFlag,
}: TuiModeInput): TuiMode {
  const override = env.ZLP_TUI;
  if (override === 'interactive' || override === 'static') return override;
  if (!stdoutIsTTY) return 'static';
  if (isCi(env)) return 'static';
  if (staticFlag) return 'static';
  return 'interactive';
}
