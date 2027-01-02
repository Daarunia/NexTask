import type { CapacitorConfig } from '@capacitor/cli'

/** App Android de NexTask : interface de src/mobile, compilée dans build/mobile. */
const config: CapacitorConfig = {
  appId: 'com.daarunia.nextask',
  appName: 'NexTask',
  webDir: 'build/mobile',
  android: { path: 'mobile/android' },
  plugins: {
    LocalNotifications: { smallIcon: 'ic_stat_nextask' },
  },
}

export default config
