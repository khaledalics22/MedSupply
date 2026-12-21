# Step 3.7.6.5 — Native Android Firebase Messaging

## Files Changed

- `MedSupply/app.json`
  - Added `android.googleServicesFile: "./google-services.json"`.
  - Preserved `android.package: "com.khalidali11.MedSupply"`.
  - Preserved the `expo-notifications` plugin.
- `MedSupply/.gitignore`
  - Added `/google-services.json` to exclude the Firebase Android configuration from Git.

## Firebase Package Verification

Static verification confirmed:

- Expo Android package: `com.khalidali11.MedSupply`
- Firebase Android package in `google-services.json`: `com.khalidali11.MedSupply`
- Package names match: yes
- `googleServicesFile` points to `./google-services.json`: yes
- `expo-notifications` plugin remains configured: yes

No Firebase API keys, project identifiers, mobile app identifiers, or other credential values are included in this report.

## Git Ignore Verification

`git check-ignore -v google-services.json` reported:

- Rule: `.gitignore:47:/google-services.json`
- Status: ignored

The Firebase file is not copied into `.env.example`, source code, or reports.

## EAS Native Build

A fresh EAS Android build is required. The current installed APK/native build does not contain the Firebase/Google Services configuration, which caused the runtime Firebase Messaging instance failure. Rebuilding with the `android.googleServicesFile` setting allows Expo/EAS to include the Google Services configuration and native Firebase Messaging setup.

Existing EAS FCM V1 credentials should remain unchanged. This step only configures the Android app's local Google Services file and native build integration.

## Database and Migration Constraints

- No Supabase connection was made.
- No RPC or notification database code was changed.
- No SQL migration was created or applied.
- `database_schema.json` was not changed.

## Validation

- `app.json` parsed successfully.
- TypeScript validation (`./node_modules/.bin/tsc --noEmit`) passed with no output.
- Firebase package, app package, config path, and notification plugin checks passed.
- Expo, Docker, and EAS were not started.

## Remaining Manual Verification

1. Create a fresh EAS Android preview/build.
2. Install the rebuilt APK on the Android device.
3. Grant notification permission and sign in as Admin or Pharmacist.
4. Confirm the new `[push]` token-acquisition and RPC diagnostics appear.
5. Confirm registration creates an active row in `admin_push_devices`.
