# MedSupply APK Supabase Configuration Investigation

Date: 2026-11-26

## Finding

The installed APK cannot access Supabase because the **Expo public Supabase variables were not supplied to the EAS Build environment** used for the APK.

The app source does not fall back to a hard-coded Supabase URL or key. It reads both values only from:

- `EXPO_PUBLIC_SUPABASE_URL`
- `EXPO_PUBLIC_SUPABASE_ANON_KEY`

At bundle/module initialization, missing variables set `supabase` to `null`. The login service then explicitly throws `Supabase is not configured`, which is the message seen in the APK.

This is a build-time configuration issue, not evidence of a Supabase database, authentication, or RLS outage.

## Evidence

### Runtime source

- `MedSupply/src/lib/supabase.ts`
  - Reads the URL and key with `process.env.EXPO_PUBLIC_SUPABASE_URL` and `process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY`.
  - Trims and validates both values.
  - Sets `supabase` to `null` when either value is missing.
  - The resulting login/login-restoration failure is reported to the UI.
- `MedSupply/src/app/models/auth_service.ts`
  - Login checks `if (!supabase)` and throws `Supabase is not configured`.
  - Registration, session restoration, logout, profile, and password operations are similarly unavailable while `supabase` is `null`.

### Environment files

- `.env` is absent.
- `.env.local` is absent.
- `.env.development`, `.env.preview`, and `.env.production` are absent.
- Only `.env.example` exists.
- `.env.example` is a template; it is not read as runtime configuration.
- `.gitignore` explicitly ignores `.env` and `.env*.local`, so a real local `.env` would not be included in a source upload and will not exist in a clean EAS cloud checkout.

For secrecy, actual variable values are intentionally omitted from this report.

### Expo and EAS configuration

- `MedSupply/app.json` contains the Expo project ID and Android configuration, but no Supabase variables and no `extra` values used to provide them.
- No `app.config.ts` or `app.config.js` exists.
- `MedSupply/eas.json` defines `development`, `preview`, and `production` build profiles, but none provides an `env` block or otherwise supplies the Supabase variables.
- The repository therefore does not configure the variables for an APK build in `app.json`, `app.config.*`, or `eas.json`.
- The preview APK path documented in `README.md` uses `eas build --platform android --profile preview`; that profile also has no environment configuration.
- The EAS remote variable list could not be inspected from this workspace because no usable authenticated EAS CLI is currently available to this shell. Nevertheless, the repository and local shell contain no configured/available values, and the installed APK symptom confirms that the actual build did not receive both variables.

## Why local development works

Local Expo development can load a real `.env` file from the developer machine. The repository intentionally does not contain that file and does not expose its values. A working local `.env` also does not transfer to an EAS cloud build unless its variables are separately configured for EAS.

Consequently, the current code is correctly configured to read public Expo variables, but it is missing the cloud/build-side configuration that is specific to EAS.

## Affected files/configuration

1. `MedSupply/src/lib/supabase.ts` — consumes build-time environment variables and sets Supabase to `null` when absent.
2. `MedSupply/src/app/models/auth_service.ts` — reports "Supabase is not configured" when the client is absent.
3. `MedSupply/.env.example` — provides a template only; it is not a production environment source.
4. `MedSupply/.gitignore` — intentionally excludes real `.env` files.
5. `MedSupply/eas.json` — has no Supabase environment variables in any build profile.
6. `MedSupply/app.json` — does not provide the variables through `extra` or another configuration mechanism.
7. EAS project environment variables — missing or not assigned to the build profile/environment.

## Minimum required fix

The minimum fix is to make both of these variables available during the Android APK build:

- `EXPO_PUBLIC_SUPABASE_URL`
- `EXPO_PUBLIC_SUPABASE_ANON_KEY`

They must be supplied as **build-time environment variables** to the same EAS environment/profile used for the APK. After configuration, rebuild the APK. Rebuilding is necessary because Expo `EXPO_PUBLIC_*` values are included in the JavaScript bundle at build time.

No `.env` secret, database migration, RLS change, or app source fallback is required for this configuration issue. Do not add the Supabase secret/service-role key to an Expo app; the public/publishable key is the key intended for the browser/mobile client.

## Correct EAS Build configuration

### Option 1: EAS Dashboard or EAS environment variables

Configure both names as project environment variables in Expo/EAS:

- `EXPO_PUBLIC_SUPABASE_URL`
- `EXPO_PUBLIC_SUPABASE_ANON_KEY`

Assign them to the environment used by the APK build:

- `preview` if building with `--profile preview`
- `production` if building with `--profile production`
- both environments if either APK profile can be used

A preview build can also be validated with:

```text
EAS: eas env:create --environment preview --name EXPO_PUBLIC_SUPABASE_URL
EAS: eas env:create --environment preview --name EXPO_PUBLIC_SUPABASE_ANON_KEY
```

The values must be entered through EAS securely, and the equivalent production variables must be created for production builds.

### Option 2: Explicit build-profile environment block

For non-sensitive public values, `eas.json` profiles may explicitly include the public URL and publishable key, for example conceptually:

```json
{
  "build": {
    "preview": {
      "distribution": "internal",
      "env": {
        "EXPO_PUBLIC_SUPABASE_URL": "<configured public Supabase URL>",
        "EXPO_PUBLIC_SUPABASE_ANON_KEY": "<configured public/publishable key>"
      }
    },
    "production": {
      "autoIncrement": true,
      "env": {
        "EXPO_PUBLIC_SUPABASE_URL": "<configured public Supabase URL>",
        "EXPO_PUBLIC_SUPABASE_ANON_KEY": "<configured public/publishable key>"
      }
    }
  }
}
```

For this project, configuring variables through EAS environments is preferable to committing the value into `eas.json`, even though these Expo variables are client-public.

### Verification before rebuilding

An authenticated EAS CLI can verify names only without printing values:

```text
eas env:list --environment preview
eas env:list --environment production
```

Both required names should appear in the environment used by the selected profile. Then generate a fresh APK build and verify login. Do not merely reinstall an APK produced before the variables were configured; it must be rebuilt with the values available to the Metro/Expo bundler.

## Follow-up check: 2026-11-26

Both variable names are present in `MedSupply/.env.example`, but there is still:

- no real `.env` file,
- no `.env.local`, `.env.development`, `.env.preview`, or `.env.production` file,
- no Supabase `env` block in `MedSupply/eas.json`, and
- no Supabase value in `app.json` or an `app.config.*` file.

There is no evidence of a new configuration file or changed build-profile configuration. Expo does not treat `.env.example` as the runtime `.env` source for a build. Although `.env.example` is useful documentation, it does not supply `EXPO_PUBLIC_*` variables to an EAS APK bundle.

Therefore, adding values directly to `.env.example` does not resolve the installed-APK issue. The exact previous APK still cannot receive the variables. A real `.env` for local development or, for an EAS build, profile/EAS environment variables are still required, followed by a fresh APK build.
