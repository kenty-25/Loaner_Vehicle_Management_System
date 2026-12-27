# GitHub Copilot Instructions

# Loaner Vehicle Management System (LVMS)

## 1. Project Overview

Develop a professional vehicle loaner management web application named **Loaner Vehicle Management System (LVMS)**.

The system manages loaner vehicles, customer lending information, reservations, returns, vehicle availability, maintenance schedules, and PDF reports.

### Core Technologies

- Backend: Google Apps Script (GAS)
- Database: Google Spreadsheet
- Frontend: HTML5, CSS3, JavaScript
- Development: Visual Studio Code
- Deployment: clasp
- Version Control: Git / GitHub
- PDF: Google Apps Script and Google Drive
- Timezone: Asia/Tokyo
- Language: Japanese
- UI: Responsive Web Application

Do not introduce unnecessary external infrastructure or paid APIs.

## 2. Confirmed Business Requirements

### Vehicle Management

- Register, edit, and manage multiple loaner vehicles.
- Vehicles must be addable at any time without modifying application code.
- Generate unique vehicle IDs automatically.
- Manage vehicle numbers, names, models, colors, inspection dates, status, and notes.
- Support logical deletion.
- Prevent deleted or inactive vehicles from being selected.

### Customer Information

- Do not create a customer master.
- Enter customer number and customer name for every reservation.
- Preserve customer information in each reservation record.
- Support searching reservation history by customer number and name.

### Reservation Management

- Register planned lending and return dates and times.
- Support reservation editing and cancellation.
- Manage actual lending and return timestamps separately.
- Record the staff member responsible for each operation.
- Prevent overlapping reservations.
- Support reservation history.

### Availability Search

- Search available vehicles using a specified lending date/time and return date/time.
- Search by vehicle name, registration number, and vehicle type.
- Exclude inactive, suspended, under-maintenance, and unavailable vehicles.
- Display available and unavailable vehicles clearly.
- Allow users to proceed directly from search results to reservation registration.
- Revalidate availability immediately before saving.

### Calendar

- Provide list and calendar views.
- Support day, week, and month views.
- Display reservations by vehicle.
- Visually distinguish reservations, active lending, and maintenance periods.
- Allow users to open reservation details from calendar entries.
- Provide responsive mobile calendar navigation.

### Vehicle Status Management

Use the following statuses:

- ACTIVE: Available for lending, subject to reservation checks.
- STOPPED: Temporarily unavailable.
- MAINTENANCE: Under maintenance.
- DELETED: Logically deleted.

Vehicle status and reservation status must be managed separately.

### Maintenance Management

- Register vehicle inspections, legal inspections, repairs, oil changes, tire replacements, and other maintenance.
- Manage scheduled start and end dates.
- Manage actual completion dates.
- Prevent lending during maintenance periods.
- Warn administrators when maintenance conflicts with existing reservations.
- Display upcoming vehicle inspection deadlines.

### PDF Reports

Generate PDF documents for:

- Loaner vehicle lending forms.
- Vehicle inventory lists.
- Reservation and lending history.

Save generated PDFs in designated Google Drive folders.
Use Japanese-compatible fonts.
Use consistent document layouts and meaningful filenames.

### Multiple Staff

Support multiple authorized staff members.

Roles:

- ADMIN: Full system administration.
- MANAGER: Vehicle, reservation, maintenance, and report management.
- STAFF: Availability search, lending, return, and permitted reservation operations.

Implement server-side authorization checks. Never rely only on frontend visibility restrictions.

## 3. Software Architecture

Follow a modular architecture with clear separation of responsibilities.

### Architecture Layers

1. Views: UI rendering and user interaction.
2. API: Frontend-to-backend communication.
3. Services: Business rules and processing.
4. Repositories: Spreadsheet data access.
5. Utils: Shared utilities and validation.

Responsibilities must not be mixed unnecessarily.

### Coding Principles

- Single Responsibility Principle.
- DRY (Don't Repeat Yourself).
- KISS (Keep It Simple).
- Separation of Concerns.
- Reusable components.
- Consistent naming conventions.
- Small, maintainable functions.
- Explicit error handling.
- No unnecessary code duplication.

Do not implement all functionality in a single Code.gs file.

## 4. Database Design

Create and initialize the following Spreadsheet sheets.

### Vehicles

vehicle_id, plate_number, vehicle_name, vehicle_type, maker, model, color, status, inspection_date, notes, created_at, updated_at, deleted_at

### Reservations

reservation_id, vehicle_id, customer_number, customer_name, status, scheduled_start, scheduled_end, actual_start, actual_end, mileage_start, mileage_end, staff_id, return_staff_id, notes, created_at, updated_at, deleted_at

### Maintenance

maintenance_id, vehicle_id, maintenance_type, title, start_at, end_at, actual_end, status, vendor, cost, notes, staff_id, created_at

### Users

staff_id, email, staff_name, role, status, created_at

### History

history_id, staff_id, action, target_type, target_id, old_value, new_value, created_at

### Settings

Store system configuration, Spreadsheet identifiers, Drive folder identifiers, and other configurable values.

Database Rules:

- Use unique IDs as primary identifiers.
- Never use spreadsheet row numbers as permanent identifiers.
- Use logical deletion where appropriate.
- Validate all foreign-key references.
- Use batch reads and writes for performance.
- Avoid unnecessary Spreadsheet API calls.
- Preserve existing data when updating records.
- Use ISO-compatible date handling and Asia/Tokyo timezone.
- Do not silently change existing sheet structures.
- Implement schema initialization and version management.

## 5. Critical Business Logic

### Reservation Overlap Detection

Use the interval overlap condition:

existingStart < requestedEnd AND existingEnd > requestedStart

Treat intervals as half-open intervals [start, end).

Reservations with cancelled or deleted status must not block availability.

A RESERVED reservation occupies its scheduled period.

A RENTED reservation must remain unavailable until actual return is completed. Do not release a vehicle merely because its scheduled return time has passed.

A RETURNED reservation must use actual lending and return timestamps for historical occupancy.

Validate:

- Requested start is before requested end.
- Vehicle exists and is active.
- No conflicting reservation exists.
- No conflicting maintenance period exists.
- User has permission to perform the operation.

### Concurrency Control

Multiple staff members may attempt to reserve the same vehicle simultaneously.

Use Google Apps Script LockService.

Required processing:

1. Acquire script lock.
2. Read the latest reservation data.
3. Revalidate vehicle availability.
4. Validate maintenance conflicts.
5. Save the reservation.
6. Record the operation history.
7. Release the lock in a finally block.

Never trust availability results obtained earlier from the frontend.

### Maintenance Conflicts

Maintenance periods must be checked using the same interval overlap rules.

Do not allow maintenance registration to silently invalidate existing reservations.

Require authorized conflict resolution before accepting conflicting maintenance schedules.

### Return Processing

- Record actual return date and time.
- Record return mileage when provided.
- Record vehicle condition.
- Allow immediate vehicle suspension if damage or problems are reported.
- Record the staff member responsible.
- Preserve the original reservation history.

## 6. Security Requirements

- Validate all input on the server.
- Enforce authorization on every protected backend operation.
- Do not trust client-supplied staff IDs or roles.
- Verify Google account identity using a deployment-compatible authentication strategy.
- Do not assume Session.getActiveUser().getEmail() always returns an email address.
- Do not expose Spreadsheet IDs or sensitive configuration unnecessarily.
- Prevent unauthorized Spreadsheet and Drive access.
- Escape user-generated content before rendering HTML.
- Avoid unsafe innerHTML usage with untrusted values.
- Protect against duplicate submissions.
- Do not store passwords in plain text.
- Never commit secrets or credentials to GitHub.

Document the deployment authentication model before implementing it.

## 7. UI/UX Design Standards

Build a professional business application comparable to commercial fleet management software.

### Design Direction

- Clean, modern, premium business UI.
- Navy, white, and blue as primary colors.
- Consistent spacing and typography.
- Clear information hierarchy.
- Subtle shadows and borders.
- Avoid excessive gradients and decorative effects.
- Avoid generic, unfinished-looking admin templates.

### Status Colors

- Available: Green.
- Reserved: Orange.
- Lending: Blue.
- Maintenance: Purple.
- Stopped: Gray.
- Error: Red.

### Responsive Design

Support:

- Desktop.
- Tablet.
- Smartphone.

Desktop:

- Sidebar navigation.
- Data tables.
- Dashboard cards.
- Multi-column layouts.

Mobile:

- Bottom navigation or compact navigation.
- Card-based data presentation.
- Large touch targets.
- Simplified forms.
- Native date/time input controls.
- No unnecessary horizontal scrolling.
- Accessible modal dialogs.

### UX Requirements

- Show loading states during asynchronous operations.
- Prevent duplicate form submissions.
- Display understandable success and error messages.
- Validate forms before submission.
- Preserve entered data when recoverable errors occur.
- Confirm destructive operations.
- Provide empty states and useful guidance.
- Make the most common tasks accessible within a few interactions.

## 8. Frontend Standards

- Use semantic HTML.
- Use reusable UI components.
- Keep CSS separate from application logic.
- Avoid inline styles except when necessary.
- Use consistent class naming.
- Avoid global variable pollution.
- Use event delegation where appropriate.
- Keep frontend state predictable.
- Handle asynchronous errors.
- Do not directly access Spreadsheet data from the frontend.

All data changes must go through server-side functions.

## 9. GAS Development Standards

- Use HtmlService for the web application.
- Use google.script.run for asynchronous frontend communication.
- Use withSuccessHandler and withFailureHandler.
- Keep server-side functions modular.
- Use PropertiesService for configuration.
- Use LockService for critical operations.
- Use CacheService only for non-authoritative cached data.
- Use DriveApp for PDF file management.
- Use Utilities for shared date and file operations.
- Avoid excessive execution time and Spreadsheet calls.
- Use batch processing whenever possible.

Do not assume GAS supports Node.js modules or browser APIs on the server.

## 10. Error Handling

Use a consistent response structure.

Success:
{
success: true,
data: {},
message: "処理が完了しました"
}

Failure:
{
success: false,
data: null,
error: {
code: "VALIDATION_ERROR",
message: "入力内容を確認してください"
}
}

Use meaningful error codes, including:

- VALIDATION_ERROR
- VEHICLE_NOT_FOUND
- VEHICLE_UNAVAILABLE
- VEHICLE_ALREADY_RESERVED
- MAINTENANCE_CONFLICT
- PERMISSION_DENIED
- SYSTEM_ERROR

Never silently swallow errors.

Do not expose stack traces or internal identifiers to ordinary users.

## 11. Testing and Quality Assurance

Write and execute tests for business-critical functionality.

Required test scenarios:

- Vehicle registration and editing.
- Duplicate vehicle number validation.
- Reservation creation.
- Reservation overlap detection.
- Adjacent reservation boundary conditions.
- Maintenance overlap detection.
- Vehicle suspension.
- Return processing.
- Late returns.
- Concurrent reservation attempts.
- Authorization restrictions.
- PDF generation.
- Mobile and tablet layouts.

Do not claim a feature is complete without validating its behavior.

When automated GAS testing is unavailable, create reproducible test procedures and document the limitation.

## 12. Development Workflow

Before making changes:

1. Inspect the existing repository.
2. Read README.md and project specifications.
3. Inspect the existing file structure.
4. Identify dependencies and deployment configuration.
5. Check existing code before creating new files.
6. Identify potential regressions.

During implementation:

1. Explain the implementation plan.
2. Work in small logical units.
3. Follow the existing architecture.
4. Implement server-side validation.
5. Implement error handling.
6. Add or update tests.
7. Update documentation.

After implementation:

1. Review modified files.
2. Check for syntax errors.
3. Run available tests.
4. Verify related functionality.
5. Report changed files.
6. Report test results.
7. Explain any remaining issues.

Do not overwrite working functionality without a valid reason.

Do not make unrelated modifications.

Do not assume that a deployment succeeded without confirmation.

## 13. Documentation

Maintain the following documentation:

- README.md
- docs/system-overview.md
- docs/database-design.md
- docs/screen-design.md
- docs/api-design.md
- docs/business-logic.md
- docs/deployment.md
- docs/test-cases.md
- docs/operation-manual.md

Update documentation whenever system behavior or database structure changes.

## 14. Git and Deployment

- Use meaningful commit messages.
- Never commit credentials.
- Keep development and production configuration separate.
- Use clasp for Apps Script synchronization.
- Check the target Apps Script project before pushing.
- Do not deploy automatically unless explicitly requested.
- Explain deployment changes before applying them.
- Preserve existing production data.

## 15. Copilot Response Rules

- Respond in Japanese.
- Explain technical decisions clearly.
- Prioritize complete, working implementations over illustrative fragments.
- Provide complete code when asked to implement a feature.
- Do not invent existing files, functions, or configurations.
- Ask questions when a missing requirement affects architecture, security, or business logic.
- Otherwise, make reasonable assumptions and document them.
- Identify risks and edge cases before implementation.
- Prefer maintainable solutions over unnecessarily complex abstractions.
- Never claim that untested code is production-ready.

## 16. Definition of Done

A feature is complete only when:

- Requirements are implemented.
- UI is responsive.
- Server-side validation exists.
- Authorization is enforced where necessary.
- Errors are handled.
- Business logic is verified.
- Relevant tests pass or limitations are documented.
- Documentation is updated.
- No unrelated existing functionality is broken.

**Primary Objective: Build a reliable, secure, maintainable, and professional loaner vehicle management system suitable for real business operations.**
