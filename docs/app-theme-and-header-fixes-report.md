# App Theme and Header Standardization Report

## Scope

Standardized the main MedSupply app surfaces around the visual reference already used by the Admin Dashboard:

- App background: `#F4F8FF`
- App surface/card: `#FFFFFF`
- Accent: `#208AEF`
- Shared header/background: `#F4F8FF`

## Implemented

- Added a centralized theme module at `src/app/styles/theme.ts`.
- Updated the root Expo status bar to use the centralized header/background color with a dark status-bar style and no translucent status area.
- Updated the shared `AppHeader` to consume app language reactively, remain direction-aware, and add safe-area top padding (`insets.top + 14`).
- Updated shared Header colors/icons for readable contrast against the light header background.
- Imported centralized constants into shared layout/component style files.
- Replaced conflicting main container, card, grid, notification, detail, search, store, and product surfaces with `APP_BACKGROUND` or `APP_SURFACE`.
- Preserved `#208AEF` for active controls, primary actions, and status selections because it is the app accent rather than a page surface.

## Header behavior

- The shared Header uses the current app language, falling back to the explicit `language` prop when supplied.
- Arabic mode reverses the header direction and uses the forward back icon.
- English mode uses row direction and the back icon.
- Safe-area top padding is added inside the shared Header, avoiding a separate parent safe-area offset.

## Validation

- VS Code diagnostics were checked for the root layout, shared theme, shared Header, Home, Search, and Product Detail files.
- No diagnostics were reported in the checked modified files.
- Full visual validation requires running the Expo app on Android/iOS and rotating or toggling language.
