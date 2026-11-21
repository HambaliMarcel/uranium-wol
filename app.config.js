// ABIs to build. Phones are arm64-v8a. The "emulator" EAS profile sets UWOL_ABIS=x86_64 for the Android emulator.
const abis = (process.env.UWOL_ABIS || 'arm64-v8a').split(',').map((s) => s.trim()).filter(Boolean);

module.exports = ({ config }) => ({
  ...config,
  plugins: [
    [
      'expo-build-properties',
      { android: { usesCleartextTraffic: true, buildArchs: abis } },
    ],
  ],
});
