// Android 8 is the oldest version that can hash the passphrase with SHA-256. Phones get arm64. The "emulator" build profile sets UWOL_ABIS=x86_64.
const abis = (process.env.UWOL_ABIS || 'arm64-v8a').split(',');

module.exports = ({ config }) => ({
  ...config,
  plugins: [...config.plugins, ['expo-build-properties', { android: { minSdkVersion: 26, buildArchs: abis } }]],
});
