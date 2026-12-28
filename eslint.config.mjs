import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: ['dist/**/*', 'dev-dist/**/*', 'node_modules/**/*', 'src/**/*', 'public/**/*', 'android/**/*', 'ios/**/*'],
  },
  firebaseRulesPlugin.configs['flat/recommended'],
];
