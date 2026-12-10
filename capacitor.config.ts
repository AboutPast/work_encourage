import type { CapacitorConfig } from '@capacitor/cli';
import type {} from '@capgo/capacitor-updater';

const config: CapacitorConfig = {
  appId: 'com.workencourager.app',
  appName: '上班鼓励器',
  webDir: 'work/android-dist',
  android: {
    allowMixedContent: false,
    backgroundColor: '#f3f6f4',
  },
  plugins: {
    CapacitorUpdater: {
      autoUpdate: false,
      statsUrl: '',
      autoDeletePrevious: false,
      appReadyTimeout: 15000,
    },
  },
};

export default config;
