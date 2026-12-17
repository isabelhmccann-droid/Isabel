# Isabel

A clean, high-performance Expo + React Native starter for Isabel's new Android app.

## What is already set up

- Expo SDK 59 with React Native 0.89 and TypeScript.
- Android-first app configuration and the New Architecture enabled.
- EAS Build profiles for installable APKs and production Android App Bundles.
- GitHub Actions checks on every push and pull request.
- Optional one-click APK build workflow from the GitHub Actions tab.
- A small, dependency-light starter screen that is easy to replace as the app idea takes shape.

## First-time setup

You only need to do this once:

1. Install **Node.js 22.13 or newer** and Git.
2. Install dependencies: `npm install`.
3. Start the app: `npx expo start`. Install **Expo Go** on an Android phone and scan the QR code to preview it.
4. Create/sign in to an Expo account at [expo.dev](https://expo.dev), then run `npx eas-cli login`.
5. Link this repository to the Expo account: `npx eas-cli init`. Choose the existing app/project if one is shown, otherwise create a new project. This writes the EAS project ID into the app config.
6. Build an installable Android APK:

```bash
npx eas-cli build --platform android --profile preview
```

When the build finishes, Expo provides a download link for the APK. Open that link on the Android phone to install it. Android may ask you to allow installs from the browser.

## Build profiles

| Profile | Output | Use |
| --- | --- | --- |
| `development` | Development client | Native development and debugging |
| `preview` | APK | Easy phone testing and sharing |
| `production` | AAB | Google Play submission |

## Easy APK build from GitHub

To build without running commands locally:

1. In GitHub, open **Settings → Secrets and variables → Actions**.
2. Add a repository secret named `EXPO_TOKEN`. Create the token from your Expo account settings.
3. Make sure the one-time `eas init` step above is complete and committed.
4. Open **Actions → Build Android APK → Run workflow**.

The workflow starts an EAS cloud build. The APK download link appears in the workflow log and on the Expo build page.

## Everyday development

- Edit `App.tsx` to build the app's screens.
- Keep reusable UI in `src/components` and app features in `src/features` as the project grows.
- Run `npx expo install <package>` for Expo/native packages. This selects versions compatible with the installed SDK.
- Run `npx expo-doctor` before important builds.
- Keep secrets and API keys out of Git. Use Expo environment variables or a secure backend for private values.

## Performance defaults

The starter deliberately avoids heavy UI libraries and unnecessary native dependencies. It uses TypeScript, React Native's native components, the Expo New Architecture, and EAS cloud builds. Add libraries only when a real feature needs them.

## Project structure

```
App.tsx
app.json
eas.json
index.js
src/
  components/
  features/
.github/workflows/
```

## Important

This repository is a fresh starter, not a finished product yet. The app's actual purpose, screens, branding, data model, and backend should be decided before adding feature-specific code.
