/** @type {import('@commitlint/types').UserConfig} */
export default {
  extends: ['@commitlint/config-conventional'],
  plugins: [
    {
      rules: {
        // Every commit must reference a GitHub issue (or PR) — matches this
        // repo's "closes #NN" convention. "closes #42" parses as a footer
        // (Token #value), so check body and footer both.
        'issue-reference': ({ body, footer }) => {
          const present = /#\d+/.test(`${body ?? ''}\n${footer ?? ''}`);
          return [
            present,
            'commit must reference a GitHub issue, e.g. "closes #42"',
          ];
        },
      },
    },
  ],
  rules: {
    'type-enum': [
      2,
      'always',
      [
        'feat',
        'fix',
        'docs',
        'style',
        'refactor',
        'test',
        'chore',
        'perf',
        'ci',
        'build',
      ],
    ],
    'issue-reference': [2, 'always'],
  },
};
