# Implementation Plan: [FEATURE]

**Branch**: `[###-feature-name]` | **Date**: [DATE] | **Spec**: [link]

**Input**: Feature specification from `/specs/[###-feature-name]/spec.md`

**Note**: This template is filled in by the `/speckit-plan` command. See `.specify/templates/plan-template.md` for the execution workflow.

## Summary

[Extract from feature spec: primary requirement + technical approach from research]

## Technical Context

<!--
  ACTION REQUIRED: Replace the content in this section with the technical details
  for the project. The structure here is presented in advisory capacity to guide
  the iteration process.
-->

**Language/Version**: TypeScript, Deno [зафиксировать версию для фичи]

**Primary Dependencies**: `supabase-js` [добавить согласованные зависимости фичи]

**Storage**: Supabase PostgreSQL [указать затронутые данные и миграции]

**Testing**: `deno test` [указать тестовые пути, зависимости и ручные проверки]

**Target Platform**: Supabase Edge Functions, Telegram Bot API

**Project Type**: Telegram-бот с HTTPS-вебхуком

**Performance Goals**: [указать согласованные цели, применимые к фиче]

**Constraints**: [права доступа, сохранность данных, границы фичи]

**Scale/Scope**: [согласованный объём DEV-версии]

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

[Gates determined based on constitution file]

## Project Structure

### Documentation (this feature)

```text
specs/[###-feature]/
├── plan.md              # This file (/speckit-plan command output)
├── research.md          # Phase 0 output (/speckit-plan command)
├── data-model.md        # Phase 1 output (/speckit-plan command)
├── quickstart.md        # Phase 1 output (/speckit-plan command)
├── contracts/           # Phase 1 output (/speckit-plan command)
└── tasks.md             # Phase 2 output (/speckit-tasks command - NOT created by /speckit-plan)
```

### Source Code (repository root)

[Укажите фактические пути затронутых файлов. Для новых модулей укажите
назначение. Покажите только применимые части: обработчик вебхука и модули
бота в `supabase/functions/`, SQL-миграции в `supabase/migrations/`,
юнит-тесты и интеграционные тесты.]

**Structure Decision**: [Опишите, где проходит граница Telegram, сценариев
бота и PostgreSQL для этой фичи.]

## Complexity Tracking

> **Fill ONLY if Constitution Check has violations that must be justified**

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| [e.g., 4th project] | [current need] | [why 3 projects insufficient] |
| [e.g., Repository pattern] | [specific problem] | [why direct DB access insufficient] |
