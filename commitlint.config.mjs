export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'header-max-length': [2, 'always', 100],
    'subject-case': [0],
    'scope-enum': [
      2,
      'always',
      ['app', 'ui', 'i18n', 'parsers', 'cli', 'tauri', 'build', 'deps', 'docs', 'test', 'ci', 'release'],
    ],
  },
}
