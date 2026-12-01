# Graph Report - Cuentas-y-Cuentas  (2026-11-30)

## Corpus Check
- cluster-only mode — file stats not available

## Summary
- 565 nodes · 1171 edges · 33 communities (25 shown, 8 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 14 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `c8290745`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- Community 0
- Community 1
- Community 2
- Community 3
- Community 4
- Community 5
- Community 6
- Community 7
- Community 8
- Community 9
- Community 10
- Community 11
- Community 12
- Community 13
- Community 14
- Community 15
- Community 16
- Community 17
- Community 18
- Community 19
- Community 20
- Community 21
- Community 22
- Community 23
- Community 24
- Community 25
- Community 26
- Community 27

## God Nodes (most connected - your core abstractions)
1. `App()` - 79 edges
2. `client()` - 45 edges
3. `validateExcelWorkbook()` - 21 edges
4. `currentUserId()` - 19 edges
5. `compilerOptions` - 18 edges
6. `public.shared_expenses` - 16 edges
7. `public.shared_group_members` - 16 edges
8. `useModalBehavior()` - 15 edges
9. `useFormDraft()` - 15 edges
10. `compilerOptions` - 15 edges

## Surprising Connections (you probably didn't know these)
- `App()` --calls--> `useDailyReminder()`  [EXTRACTED]
  src/App.tsx → src/hooks/useDailyReminder.ts
- `removeAccount()` --calls--> `deactivateAccount()`  [EXTRACTED]
  src/App.tsx → src/services/financeService.ts
- `removeSharedGroup()` --calls--> `deleteSharedExpenseGroup()`  [EXTRACTED]
  src/App.tsx → src/services/financeService.ts
- `saveCapitalTransfer()` --calls--> `transferBetweenAccounts()`  [EXTRACTED]
  src/App.tsx → src/services/financeService.ts
- `saveGoalConfig()` --calls--> `updateFinancialPlan()`  [EXTRACTED]
  src/App.tsx → src/services/financeService.ts

## Import Cycles
- None detected.

## Communities (33 total, 8 thin omitted)

### Community 0 - "Community 0"
Cohesion: 0.05
Nodes (90): App(), applySession(), clearPrivateData(), importExcelRows(), refreshSharedLedger(), removeAccount(), removeSharedExpense(), removeSharedGroup() (+82 more)

### Community 1 - "Community 1"
Cohesion: 0.06
Nodes (56): public.set_savings_goal_total(), public.transaction_receipts, financial_contacts_owner_idx, financial_contacts_owner_profile_uidx, financial_contacts_set_updated_at, public.can_manage_shared_expense(), public.create_shared_expense_group(), public.financial_contacts (+48 more)

### Community 2 - "Community 2"
Cohesion: 0.10
Nodes (34): formatFileSize(), TransactionModal(), analyzeReceipt(), chooseReceipt(), ACCEPTED_IMAGE_TYPES, buildReceiptProposal(), clamp01(), cleanOcrText() (+26 more)

### Community 3 - "Community 3"
Cohesion: 0.11
Nodes (36): exceljs, ExcelModule(), chooseImport(), chooseModel(), exportExcel(), dateToIso(), escapeRegExp(), ExcelRowError (+28 more)

### Community 4 - "Community 4"
Cohesion: 0.06
Nodes (34): env, runs-on, steps, concurrency, cancel-in-progress, group, environment, needs (+26 more)

### Community 5 - "Community 5"
Cohesion: 0.10
Nodes (20): react@^19.3.1, react, PwaUpdatePrompt(), BeforePwaUpdateDetail, BeforeUpdateHandler, beforeUpdateHandlers, prepareForPwaUpdate(), publishPwaUpdateSignal() (+12 more)

### Community 6 - "Community 6"
Cohesion: 0.08
Nodes (26): appToday, demoGoals, demoModel, goalEntryDate, headerDate, money, NewFinancialGoalInput, RECEIPT_TYPES (+18 more)

### Community 7 - "Community 7"
Cohesion: 0.14
Nodes (15): AccountModal(), GoalCreateModal(), GoalEntryModal(), submit(), SavingsAdjustModal(), SharedExpenseModal(), SharedGroupModal(), SharedPaymentModal() (+7 more)

### Community 8 - "Community 8"
Cohesion: 0.10
Nodes (19): compilerOptions, allowArbitraryExtensions, allowImportingTsExtensions, erasableSyntaxOnly, jsx, lib, module, moduleDetection (+11 more)

### Community 9 - "Community 9"
Cohesion: 0.20
Nodes (12): DailyReminderController, localDateKey(), NotificationPermissionState, permissionState(), readPreferences(), ReminderPreferences, storageKey(), useDailyReminder() (+4 more)

### Community 10 - "Community 10"
Cohesion: 0.12
Nodes (16): compilerOptions, allowImportingTsExtensions, erasableSyntaxOnly, lib, module, moduleDetection, noEmit, noFallthroughCasesInSwitch (+8 more)

### Community 11 - "Community 11"
Cohesion: 0.17
Nodes (15): devDependencies, oxlint@^1.94.0, @types/node@^26.6.6, @types/react@^19.3.0, @types/react-dom@^19.3.0, typescript@~7.0.2, name, private (+7 more)

### Community 12 - "Community 12"
Cohesion: 0.20
Nodes (13): calculateSharedTransfers(), Dashboard(), EmptyState(), GoalHistoryModal(), GoalsPanel(), Movements(), planStatusLabel(), SharedExpensesModule() (+5 more)

### Community 13 - "Community 13"
Cohesion: 0.25
Nodes (10): submit(), isMissingAuthSession(), OwnerProfilesPanel(), removeProfile(), submit(), readableAppError(), SettingsScreen(), createManagedProfile() (+2 more)

### Community 14 - "Community 14"
Cohesion: 0.20
Nodes (10): dependencies, exceljs@^4.4.0, lucide-react@^1.84.0, react-dom@^19.3.1, react-router-dom@^7.18.7, tesseract.js@^6.0.1, lucide-react, react-dom (+2 more)

### Community 15 - "Community 15"
Cohesion: 0.22
Nodes (9): @supabase/supabase-js@^2.119.2, @supabase/supabase-js, admin, created, ensureUser(), findUser(), missing, required (+1 more)

### Community 16 - "Community 16"
Cohesion: 0.20
Nodes (4): env, envPath, onlyDatabase, projectDir

### Community 17 - "Community 17"
Cohesion: 0.43
Nodes (6): MoneyInput(), MoneyInputProps, copInteger, formatCopInput(), MAX_COP_AMOUNT, parseCopInput()

### Community 18 - "Community 18"
Cohesion: 0.29
Nodes (6): vite@^8.4.0, vite-plugin-pwa@^2.0.0, @vitejs/plugin-react@^6.3.0, vite, vite-plugin-pwa, @vitejs/plugin-react

### Community 19 - "Community 19"
Cohesion: 0.29
Nodes (7): scripts, build, db:migrate, db:push, dev, lint, preview

### Community 21 - "Community 21"
Cohesion: 0.48
Nodes (7): ProfileModal(), saveInfo(), savePassword(), readableAuthError(), changeOwnPassword(), requestEmailChange(), updateOwnProfile()

### Community 22 - "Community 22"
Cohesion: 0.33
Nodes (5): plugins, rules, react/only-export-components, react/rules-of-hooks, $schema

### Community 23 - "Community 23"
Cohesion: 0.40
Nodes (5): uuid, overrides, exceljs, workbox-build, glob

### Community 24 - "Community 24"
Cohesion: 0.40
Nodes (5): accountBalance(), AccountRow(), Accounts(), CapitalTransferModal(), submit()

### Community 26 - "Community 26"
Cohesion: 1.00
Nodes (3): ReceiptButton(), openReceipt(), createSignedReceiptUrl()

## Knowledge Gaps
- **8 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `Community 5` to `Community 6`, `Community 7`, `Community 9`, `Community 11`, `Community 17`?**
  _High betweenness centrality (0.082) - this node is a cross-community bridge._
- **Should `Community 0` be split into smaller, more focused modules?**
  _Cohesion score 0.05176116838487973 - nodes in this community are weakly interconnected._
- **Why does `App()` connect `Community 0` to `Community 2`, `Community 3`, `Community 5`, `Community 6`, `Community 7`, `Community 9`, `Community 12`, `Community 13`, `Community 21`, `Community 24`, `Community 25`?**
  _High betweenness centrality (0.049) - this node is a cross-community bridge._
- **Should `Community 1` be split into smaller, more focused modules?**
  _Cohesion score 0.058544303797468354 - nodes in this community are weakly interconnected._
- **Why does `lucide-react` connect `Community 14` to `Community 11`, `Community 6`?**
  _High betweenness centrality (0.026) - this node is a cross-community bridge._
- **Should `Community 2` be split into smaller, more focused modules?**
  _Cohesion score 0.09639953542392567 - nodes in this community are weakly interconnected._
- **Should `Community 3` be split into smaller, more focused modules?**
  _Cohesion score 0.11025641025641025 - nodes in this community are weakly interconnected._