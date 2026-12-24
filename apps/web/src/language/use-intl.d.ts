import type { Language, Messages } from '@caresim/lang';

// With this, asking for a word that English does not have fails the build.
declare module 'use-intl' {
  interface AppConfig {
    Locale: Language;
    Messages: Messages;
  }
}
