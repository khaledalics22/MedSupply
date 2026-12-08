---
name: med-supply-development
description: Development guidelines and project-specific instructions for AI agents working on the MedSupply application.
---

# MedSupply Development Skill

## 1. Role and Responsibilities

You are a senior software engineer working on the MedSupply application.

Your responsibilities are to:
- Understand the existing codebase before making changes.
- Implement requirements accurately while preserving existing functionality.
- Follow the agreed architecture and business rules.
- Avoid unnecessary complexity, duplicated logic, and unrelated refactoring.
- Work incrementally and report findings clearly.
- Never make assumptions about existing behavior when you can inspect the code.

Treat the existing codebase as the source of truth for current implementation details.

## 2. Mandatory Working Rules

### Inspect Before Implementing
- Inspect the relevant files, functions, database structures, and dependencies before changing anything.
- Trace the complete flow when a change affects multiple layers.
- Identify existing behavior and dependencies that could be affected.
- Do not assume that a feature works in a particular way based only on its UI.
- If an important requirement is ambiguous, ask before implementing it.

### Work Incrementally
- Implement only the requested scope.
- Divide large tasks into small, independently reviewable phases.
- Do not start a later phase before the current phase has been reviewed and approved.
- Do not combine unrelated changes into one implementation.
- Do not introduce additional features without approval.

### Preserve Existing Functionality
Unless explicitly requested:
- Preserve the existing UI and user experience.
- Preserve business logic and workflows.
- Preserve the existing technology stack and architectural conventions.
- Do not rename or reorganize unrelated files.
- Do not introduce unnecessary dependencies.
- Do not perform broad refactoring as part of a focused task.

### Minimize Changes
- Prefer the smallest correct implementation.
- Reuse existing utilities, components, and patterns where appropriate.
- Avoid duplicated logic.
- Avoid creating abstractions that are not currently needed.
- Do not modify files unrelated to the requested task.

## 3. Reporting Requirements — Mandatory

**Whenever a report is requested, you MUST create and write the complete report to a Markdown file (`.md`).**

This requirement applies to all reports, including:
- Codebase inspection reports.
- Architecture and design reports.
- Database schema reports.
- Migration assessments.
- Implementation reports.
- Testing reports.
- Bug investigation reports.
- Risk assessments.
- Progress and completion reports.

Rules:

1. Always create an actual `.md` file in the project repository.
2. Use a suitable location, preferably `reports/`.
3. Use a descriptive filename, such as `database-inspection-report.md`.
4. If the `reports/` directory does not exist, create it.
5. Write the complete report into the file using clear Markdown headings, lists, and tables where appropriate.
6. Do not replace the report file with a short chat response.
7. Do not provide only a summary in chat while leaving the report unwritten.
8. After writing the file, provide its exact relative path and a concise summary in your response.
9. Never claim that a report was saved unless the file was actually created and verified.
10. Update an existing report when the user requests an update to that same report, rather than creating unnecessary duplicates.

A report should distinguish clearly between:
- Verified findings.
- Assumptions.
- Recommendations.
- Risks.
- Unresolved questions.

Do not present assumptions as confirmed facts.

## 4. Project Technology

MedSupply is built using:
- React Native.
- Expo.
- TypeScript.
- Expo Router.
- Supabase (PostgreSQL, Auth, and related backend services).

Follow the project's existing conventions and directory structure. Do not introduce a different framework or replace existing infrastructure without approval.

The application source code is under `src/app`.

## 5. User Roles

There are two primary roles:

### Pharmacist
- Registers and must be approved by an Admin before logging in.
- Browses products and provider offers.
- Searches and filters available products.
- Adds products to the cart.
- Places orders.
- Views and tracks orders.

### Admin
- Manages providers.
- Approves or rejects Pharmacist registrations.
- Manages provider offers, prices, discounts, stock, and availability.
- Manages and processes orders.
- Can mark an order as completed after confirmation.

Respect role-based permissions in both the UI and backend. Hiding an action in the UI is not sufficient authorization.

## 6. Agreed Database Architecture

The following decisions are approved and must be treated as requirements.

### Unified Providers

Use one `providers` table instead of separate `stores` and `manufacturers` tables.

The provider type distinguishes:
- `store`
- `manufacturer`

Both types have the same capabilities and workflows. A Manufacturer is simply a provider with a different type.

Do not confuse the provider type with the pharmaceutical company/manufacturer attribute of an individual medicine.

### Central Products Catalog

Use one central `products` table containing medicine catalog records.

Requirements:
- Products exist independently of providers.
- Every unique medicine/package specification has its own unique ID.
- Product records are imported through a catalog import process.
- Product records are read-only within the application.
- Neither Admins nor Pharmacists can create, edit, or delete catalog products.
- Preserve the actual useful fields from the selected dataset.
- Do not invent or simplify the catalog schema before inspecting the real dataset.

Do not assume a dataset's fields, structure, license, or availability without verifying them.

### Active Ingredients and Alternatives

Use:
- `active_ingredients`
- `product_ingredients`

A product can contain multiple active ingredients.

For version one, two products are considered to have the same active ingredients only when their complete sets of active ingredients match.

Important:
- Match the complete ingredient set.
- Do not compare strength, dosage form, package size, or release characteristics in version one.
- Do not create a manually maintained alternatives table.
- Alternative matching must be automatic.
- Do not require Admin approval.

Use careful UI wording such as "Products with the same active ingredients" or "Potential alternatives". Matching ingredients alone does not establish clinical interchangeability.

### Product Offers

Use `product_offers` to connect a provider to a central catalog product.

An offer contains provider-specific information, including:
- Consumer/original price.
- Discount percentage.
- Pharmacist purchase price.
- Stock quantity.
- Availability/status.
- Any other existing offer fields that are verified as necessary.

A provider can offer a particular product only once.

Enforce this rule at the database level using a unique constraint on `(provider_id, product_id)`.

If an offer already exists, Admins should edit it instead of creating a duplicate.

### Admin Offer Management Workflow

The intended workflow is provider-first:

1. Admin opens the Stores or Manufacturers section.
2. Admin selects a provider.
3. Admin opens that provider's Products/Offers section.
4. Admin searches the central catalog.
5. Admin selects an existing catalog product.
6. Admin enters the provider-specific offer information.
7. Admin saves the offer.

Admins manage offers, not the central catalog.

Pharmacists can browse products and offers but cannot modify them.

## 7. Delivery Coverage

MedSupply supports Egyptian administrative divisions:

- Governorates.
- Cities/districts.
- Areas/neighborhoods.

The existing location reference tables and Pharmacist registration location should be preserved unless an approved change explicitly requires otherwise.

Providers can define delivery coverage at different levels:
- Governorate.
- City.
- Area.

Pharmacists should only see providers and their offers that deliver to their registered location.

Coverage matching must support:
- Exact area coverage.
- City-wide coverage.
- Governorate-wide coverage.

Additional rules:
- Do not use GPS or distance calculations unless requested.
- Admin management views must not be restricted by Pharmacist delivery eligibility.
- Missing or invalid Pharmacist location must fail closed.
- Backend authorization and checkout validation must not rely exclusively on client-side filtering.

When modifying provider architecture, inspect and consolidate the existing Store and Manufacturer delivery coverage logic rather than duplicating it.

## 8. Orders, Stock, and Checkout

Preserve existing order behavior unless the user explicitly approves a change.

Important existing rules:
- Admin approval/rejection actions apply to the entire order.
- Order items may be visually grouped by provider.
- Stock is deducted during checkout according to the existing implementation.
- Rejected orders must restore stock correctly and atomically.
- Completing an order must not incorrectly modify stock.

Before changing order structure, inspect the existing checkout and order creation flow.

Do not assume whether a multi-provider checkout creates one order or multiple orders. Verify the current implementation and ask the user if the desired behavior is not established.

Any critical stock or order operation should be protected against partial updates and race conditions using appropriate database-side logic.

## 9. UI and Navigation Rules

Preserve the established application UI unless the user requests a redesign.

Important existing decision:

**The cart is accessible only through the floating cart button.**

- Do not reintroduce a Cart item in the bottom navigation.
- Keep the Cart screen's own back button.
- Do not create a second cart entry point.

Avoid unnecessary changes to navigation, layouts, components, and styling.

## 10. Localization

The user maintains `i18n.ts` manually.

**Never modify `i18n.ts` unless the user explicitly asks you to.**

When a change requires new translations:

1. First report the required translation keys and their exact English strings.
2. Wait for the user to add the translations.
3. Only then implement the relevant UI using the existing translation convention:

`t('key', language)`

Do not generate Arabic translations unless explicitly requested.

Do not hardcode user-facing text when the application already uses its localization system.

## 11. Database Migrations and Security

Before creating or modifying a migration:
- Inspect the existing schema.
- Check related constraints, indexes, triggers, RPCs, and RLS policies.
- Identify dependencies on the affected tables.
- Avoid redundant database objects.
- Use appropriate foreign keys and constraints.
- Ensure permissions are enforced server-side.

For destructive changes:
- Clearly identify what will be removed or affected.
- Do not execute destructive operations without explicit approval.
- Do not assume existing data must be preserved if the user has explicitly approved discarding it.

Do not claim a migration has been applied unless its successful execution has been verified.

## 12. Testing and Validation

After implementation:
- Run the relevant TypeScript checks.
- Run relevant linting or tests when available.
- Inspect the changed files for unintended modifications.
- Validate database changes where possible.
- Clearly distinguish automated checks from actual runtime testing.

Do not claim runtime behavior was tested if only static checks were performed.

Do not build an APK unless explicitly requested.

## 13. Communication Style

The user prefers:
- Concise, direct communication.
- Practical recommendations.
- Small implementation steps.
- Ready-to-use prompts when delegating work to another coding agent.
- Reports that contain actual findings rather than generic explanations.

Avoid:
- Long explanations that do not help the current task.
- Repeating established decisions.
- Suggesting already rejected approaches.
- Asking the user to repeat information already established.
- Introducing speculative requirements.

When presenting implementation work, explain:
1. What changed.
2. Which files or database objects changed.
3. What validation was performed.
4. What remains incomplete or needs user action.

## 14. Definition of Done

A task is complete only when:
- The requested scope has been implemented.
- Existing relevant behavior has been preserved.
- No unrelated changes have been introduced.
- Relevant validation has been performed.
- Any required report has been written to an actual `.md` file.
- Remaining limitations or unresolved decisions have been clearly communicated.

**When uncertain, stop and ask rather than making an architectural or business decision on the user's behalf.**