import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.sagar.nutritrack.app',
  appName: 'NutriTrack',
  webDir: 'dist',
  ios: {
    // Native bridge results can contain OAuth bearer tokens; never print plugin payloads.
    loggingBehavior: 'none',
    // Safe-area spacing is handled by the web layout; avoid applying a second
    // native inset around the WKWebView content.
    contentInset: 'never',
    preferredContentMode: 'mobile',
    // Keep the native WKWebView scroll view enabled so long pages remain
    // reachable in the installed iOS app.
    scrollEnabled: true,
  },
  server: {
    androidScheme: 'https',
  },
  plugins: {
    SocialLogin: {
      providers: {
        google: true,
        facebook: false,
        apple: false,
        twitter: false,
        telegram: false,
        linkedin: false,
        tiktok: false,
      },
    },
    SplashScreen: {
      launchAutoHide: true,
      launchShowDuration: 1000,
      backgroundColor: '#0B0D12',
    },
    LocalNotifications: {
      smallIcon: 'ic_stat_icon',
      iconColor: '#8B7CFF',
      presentationOptions: ['sound', 'banner', 'list'],
    },
    CapacitorSQLite: {
      iosDatabaseLocation: 'Library/CapacitorDatabase',
      iosIsEncryption: false,
    },
  },
};

export default config;
