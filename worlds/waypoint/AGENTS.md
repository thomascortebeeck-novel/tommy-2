# Waypoint — Agent and AI guidelines

This file helps humans and AI agents work consistently on the Waypoint app (Flutter, Firebase).

## Project overview

- **Waypoint** is a premium multi-day trekking and travel navigation app (Flutter, Firebase, go_router, Provider).
- **Repo:** Flutter app in `lib/`; Firebase config and rules at root; branding and architecture documented in markdown.

## Where to look first

| Goal | Document or rule |
|------|-------------------|
| **Where does code go?** (models, services, screens, features) | [architecture.md](architecture.md) and [.cursor/rules/architecture.mdc](.cursor/rules/architecture.mdc) |
| **Colors, fonts, layout tokens** | [BRANDING_GUIDELINES.md](BRANDING_GUIDELINES.md) and [.cursor/rules/waypoint-branding.mdc](.cursor/rules/waypoint-branding.mdc) |
| **Screen layout** (centered content, max-width, back button) | [.cursor/rules/page-layout.mdc](.cursor/rules/page-layout.mdc) |
| **After making changes** (analyze, run app) | [.cursor/rules/verify-after-edits.mdc](.cursor/rules/verify-after-edits.mdc) |
| **Dead code and optimizations** (Mapbox deprecated; remove unused code, look for duplication) | [.cursor/rules/dead-code-and-optimization.mdc](.cursor/rules/dead-code-and-optimization.mdc) |
| **Project rules index** | [.cursor/rules/waypoint-project.mdc](.cursor/rules/waypoint-project.mdc) |

## Conventions to follow

- **Branding:** Use `package:waypoint/theme/waypoint_colors.dart` (or `lib/core/theme/colors.dart`) for colors; no hardcoded hex for brand. Use WaypointSpacing, WaypointBreakpoints, WaypointRadius for layout.
- **New screens/tabs:** Centered content, max-width (e.g. 900px), horizontal padding by breakpoint (16 mobile, 24 desktop). See page-layout and waypoint-branding rules.
- **Structure:** Put models in `lib/models/`, services in `lib/services/`, screens in `lib/presentation/` or `lib/features/`, shared UI in `lib/components/`. See architecture.md.
- **Verification:** Run the analyzer and run (or hot restart) the app after code changes; fix any errors before considering the task done.
- **Mapbox:** Treat as deprecated; do not add new Mapbox code. When refactoring, check for dead code (unused imports, methods, files) and simple optimizations (duplication, heavy work). See dead-code-and-optimization.mdc.

## Running the app and verification

- `flutter pub get` then `flutter run` or `flutter run -d chrome`.
- After structural changes (e.g. removing a widget field), use **hot restart** (capital `R`) instead of hot reload to avoid "Const class cannot remove fields" errors.
- **Before considering a task done:** Run `flutter analyze`, then `flutter test`, then run (or hot reload) the app. See [.cursor/rules/verify-after-edits.mdc](.cursor/rules/verify-after-edits.mdc).

## Adding a new API key or secret

1. **Do not commit** the key to the repo. Add it as a **GitHub repository secret**: Repo → Settings → Secrets and variables → Actions → New repository secret.
2. **Use it in the app** via `String.fromEnvironment('MY_KEY', defaultValue: '')` and pass the value at build time with `--dart-define=MY_KEY=...`. In CI, use `${{ secrets.MY_KEY }}` in the workflow and pass it to `flutter build`.
3. **Document it** in `.github/DEPLOYMENT_HOSTING.md` (or `DEPLOYMENT_IOS_ANDROID.md`) in the secrets table so others know to set it.
