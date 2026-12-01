module.exports = {
  root: true,
  extends: '@react-native',
  ignorePatterns: [
    'node_modules/',
    'android/',
    'ios/',
    'web/dist/',
    'coverage/',
  ],
  rules: {
    'prettier/prettier': 'off',
  },
};
