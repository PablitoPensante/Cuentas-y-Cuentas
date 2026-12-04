# Graph Report - Cuentas-y-Cuentas  (2026-12-03)

## Corpus Check
- 51 files · ~57,773 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 4 file(s) not represented in the graph (top: (none) 2, .example 1, .jsonc 1)

## Summary
- 652 nodes · 1370 edges · 49 communities (35 shown, 14 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 15 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `8d182833`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- App.tsx
- 20261129010000_financial_plans_and_shared_expenses.sql
- lib/receiptRecognition.ts
- excel.ts
- deploy-pages.yml
- updateCoordinator.ts
- supabase.ts
- useModalBehavior
- compilerOptions
- useDailyReminder
- compilerOptions
- devDependencies
- toDate
- readableAppError
- package.json
- create-users.mjs
- migrate-supabase.mjs
- finance.ts
- public.goal_entries
- scripts
- create-managed-profile/index.ts
- client
- .oxlintrc.json
- overrides
- createFinancialPlan
- MoneyInput
- App
- tsconfig.json
- TransactionModal
- schema.sql
- deviceBiometrics.ts
- ProfileModal
- public.move_savings_funds
- public.goal_entries
- public.accounts
- public.financial_contacts
- GoalEditModal
- accountBalance
- vite
- public.transfer_between_accounts
- Analytics
- listArchivedAccounts

## God Nodes (most connected - your core abstractions)
1. `App()` - 95 edges
2. `client()` - 54 edges
3. `readableAppError()` - 21 edges
4. `currentUserId()` - 21 edges
5. `validateExcelWorkbook()` - 21 edges
6. `compilerOptions` - 18 edges
7. `useModalBehavior()` - 17 edges
8. `public.shared_expenses` - 16 edges
9. `public.shared_group_members` - 16 edges
10. `useFormDraft()` - 15 edges

## Surprising Connections (you probably didn't know these)
- `openReceipt()` --calls--> `createSignedReceiptUrl()`  [EXTRACTED]
  src/App.tsx → src/services/financeService.ts
- `transactions_transfer_group_idx` --indexes--> `public.transactions`  [EXTRACTED]
  supabase/migrations/20261130000000_capital_account_and_transfers.sql → supabase/schema.sql
- `App()` --calls--> `useDailyReminder()`  [EXTRACTED]
  src/App.tsx → src/hooks/useDailyReminder.ts
- `App()` --calls--> `addGoalEntry()`  [EXTRACTED]
  src/App.tsx → src/services/financeService.ts
- `App()` --calls--> `addSharedSettlement()`  [EXTRACTED]
  src/App.tsx → src/services/financeService.ts

## Import Cycles
- None detected.

## Communities (49 total, 14 thin omitted)

### Community 0 - "App.tsx"
Cohesion: 0.08
Nodes (30): ACTIVITY_EVENTS, applySession(), clearPrivateData(), appToday, clearPersistedLastActivity(), demoGoals, goalEntryDate, headerDate (+22 more)

### Community 1 - "20261129010000_financial_plans_and_shared_expenses.sql"
Cohesion: 0.10
Nodes (32): financial_contacts_owner_idx, financial_contacts_owner_profile_uidx, financial_contacts_set_updated_at, public.can_manage_shared_expense(), public.create_shared_expense_group(), public.financial_contacts, public.is_shared_group_admin(), public.is_shared_group_member() (+24 more)

### Community 2 - "lib/receiptRecognition.ts"
Cohesion: 0.12
Nodes (30): ACCEPTED_IMAGE_TYPES, buildReceiptProposal(), clamp01(), cleanOcrText(), escapeRegExp(), extractAmount(), extractDate(), extractLabeledValue() (+22 more)

### Community 3 - "excel.ts"
Cohesion: 0.10
Nodes (40): exceljs, ExcelModule(), chooseImport(), chooseModel(), exportExcel(), dateToIso(), DEFAULT_EXCEL_MODEL, escapeRegExp() (+32 more)

### Community 4 - "deploy-pages.yml"
Cohesion: 0.06
Nodes (34): env, runs-on, steps, concurrency, cancel-in-progress, group, environment, needs (+26 more)

### Community 5 - "updateCoordinator.ts"
Cohesion: 0.10
Nodes (20): react@^19.3.1, react, PwaUpdatePrompt(), BeforePwaUpdateDetail, BeforeUpdateHandler, beforeUpdateHandlers, prepareForPwaUpdate(), publishPwaUpdateSignal() (+12 more)

### Community 6 - "supabase.ts"
Cohesion: 0.33
Nodes (5): @supabase/supabase-js@^2.119.2, @supabase/supabase-js, anonKey, supabaseConfigured, url

### Community 7 - "useModalBehavior"
Cohesion: 0.15
Nodes (14): GoalCreateModal(), GoalEntryModal(), submit(), SavingsWithdrawModal(), SharedExpenseModal(), SharedGroupModal(), SharedPaymentModal(), submit() (+6 more)

### Community 8 - "compilerOptions"
Cohesion: 0.10
Nodes (19): compilerOptions, allowArbitraryExtensions, allowImportingTsExtensions, erasableSyntaxOnly, jsx, lib, module, moduleDetection (+11 more)

### Community 9 - "useDailyReminder"
Cohesion: 0.20
Nodes (12): DailyReminderController, localDateKey(), NotificationPermissionState, permissionState(), readPreferences(), ReminderPreferences, storageKey(), useDailyReminder() (+4 more)

### Community 10 - "compilerOptions"
Cohesion: 0.12
Nodes (16): compilerOptions, allowImportingTsExtensions, erasableSyntaxOnly, lib, module, moduleDetection, noEmit, noFallthroughCasesInSwitch (+8 more)

### Community 11 - "devDependencies"
Cohesion: 0.17
Nodes (15): devDependencies, oxlint@^1.94.0, @types/node@^26.6.6, @types/react@^19.3.0, @types/react-dom@^19.3.0, typescript@~7.0.2, name, private (+7 more)

### Community 12 - "toDate"
Cohesion: 0.24
Nodes (12): EmptyState(), formatFileSize(), GoalHistoryModal(), GoalsPanel(), Movements(), planStatusLabel(), ReceiptButton(), openReceipt() (+4 more)

### Community 13 - "readableAppError"
Cohesion: 0.16
Nodes (17): AccountModal(), findArchivedByName(), restoreConflict(), submit(), saveAccountOrder(), calculateSharedTransfers(), isMissingAuthSession(), OwnerProfilesPanel() (+9 more)

### Community 14 - "package.json"
Cohesion: 0.20
Nodes (10): dependencies, exceljs@^4.4.0, lucide-react@^1.84.0, react-dom@^19.3.1, react-router-dom@^7.18.7, tesseract.js@^6.0.1, lucide-react, react-dom (+2 more)

### Community 15 - "create-users.mjs"
Cohesion: 0.29
Nodes (7): admin, created, ensureUser(), findUser(), missing, required, users

### Community 16 - "migrate-supabase.mjs"
Cohesion: 0.20
Nodes (4): env, envPath, onlyDatabase, projectDir

### Community 17 - "finance.ts"
Cohesion: 0.14
Nodes (24): capitalAccount, RECEIPT_EXTENSIONS, starterCategories, Account, ArchivedAccount, Category, ExcelMapping, ExcelModel (+16 more)

### Community 18 - "public.goal_entries"
Cohesion: 0.22
Nodes (4): public.restore_account(), goal_entries_goal_date_idx, public.goal_entries, public.set_savings_goal_total()

### Community 19 - "scripts"
Cohesion: 0.29
Nodes (7): scripts, build, db:migrate, db:push, dev, lint, preview

### Community 21 - "client"
Cohesion: 0.11
Nodes (26): saveExpenseCategory(), saveImportedExcelModel(), saveSharedSettlement(), addSharedSettlement(), client(), createCategory(), createSharedExpense(), createSignedReceiptUrl() (+18 more)

### Community 22 - ".oxlintrc.json"
Cohesion: 0.33
Nodes (5): plugins, rules, react/only-export-components, react/rules-of-hooks, $schema

### Community 23 - "overrides"
Cohesion: 0.40
Nodes (5): uuid, overrides, exceljs, workbox-build, glob

### Community 24 - "createFinancialPlan"
Cohesion: 0.16
Nodes (16): importExcelRows(), saveGoalConfig(), saveGoalEntry(), saveNewGoal(), withdrawSavings(), addGoalEntry(), addTransactions(), createFinancialGoal() (+8 more)

### Community 25 - "MoneyInput"
Cohesion: 0.31
Nodes (8): CapitalTransferModal(), submit(), MoneyInput(), MoneyInputProps, copInteger, formatCopInput(), MAX_COP_AMOUNT, parseCopInput()

### Community 26 - "App"
Cohesion: 0.10
Nodes (32): App(), refreshSharedLedger(), removeAccount(), removeSharedExpense(), removeSharedGroup(), removeTransaction(), saveAccount(), saveCapitalTransfer() (+24 more)

### Community 33 - "TransactionModal"
Cohesion: 0.40
Nodes (4): TransactionModal(), analyzeReceipt(), chooseReceipt(), submit()

### Community 34 - "schema.sql"
Cohesion: 0.20
Nodes (15): on_auth_user_email_changed, public.sync_profile_email(), on_auth_user_created, public.categories, public.excel_models, public.handle_new_user(), public.is_owner(), public.profiles (+7 more)

### Community 35 - "deviceBiometrics.ts"
Cohesion: 0.21
Nodes (14): AppLock(), CategorySettingsSection(), resetForm(), submit(), SettingsScreen(), registerPasskey(), credentialKey(), deviceBiometricsSupported() (+6 more)

### Community 36 - "ProfileModal"
Cohesion: 0.48
Nodes (7): ProfileModal(), saveInfo(), savePassword(), readableAuthError(), changeOwnPassword(), requestEmailChange(), updateOwnProfile()

### Community 39 - "public.accounts"
Cohesion: 0.33
Nodes (6): accounts_assign_sort_order, public.assign_account_sort_order(), accounts_track_deactivation, accounts_user_archived_idx, public.track_account_deactivation(), public.accounts

### Community 40 - "public.financial_contacts"
Cohesion: 0.40
Nodes (3): financial_goals_linked_account_unique, public.create_savings_plan_with_pocket(), public.financial_goals

### Community 42 - "accountBalance"
Cohesion: 0.21
Nodes (10): accountBalance(), AccountRow(), Accounts(), confirmRemove(), archivedAccountKindLabel(), ArchivedAccountsModal(), restore(), Dashboard() (+2 more)

### Community 43 - "vite"
Cohesion: 0.29
Nodes (6): vite@^8.4.0, vite-plugin-pwa@^2.0.0, @vitejs/plugin-react@^6.3.0, vite, vite-plugin-pwa, @vitejs/plugin-react

### Community 48 - "listArchivedAccounts"
Cohesion: 0.50
Nodes (4): restoreArchivedAccount(), listArchivedAccounts(), mapAccountRow(), restoreAccount()

## Knowledge Gaps
- **14 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `updateCoordinator.ts` to `App.tsx`, `useModalBehavior`, `useDailyReminder`, `devDependencies`, `MoneyInput`?**
  _High betweenness centrality (0.071) - this node is a cross-community bridge._
- **Should `App.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.07661290322580645 - nodes in this community are weakly interconnected._
- **Why does `App()` connect `App` to `App.tsx`, `TransactionModal`, `deviceBiometrics.ts`, `excel.ts`, `ProfileModal`, `updateCoordinator.ts`, `useModalBehavior`, `GoalEditModal`, `accountBalance`, `useDailyReminder`, `toDate`, `readableAppError`, `Analytics`, `listArchivedAccounts`, `client`, `createFinancialPlan`, `MoneyInput`?**
  _High betweenness centrality (0.049) - this node is a cross-community bridge._
- **Should `20261129010000_financial_plans_and_shared_expenses.sql` be split into smaller, more focused modules?**
  _Cohesion score 0.10434782608695652 - nodes in this community are weakly interconnected._
- **Why does `lucide-react` connect `package.json` to `App.tsx`, `devDependencies`?**
  _High betweenness centrality (0.024) - this node is a cross-community bridge._
- **Should `lib/receiptRecognition.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.12436974789915967 - nodes in this community are weakly interconnected._
- **Should `excel.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.09830866807610994 - nodes in this community are weakly interconnected._