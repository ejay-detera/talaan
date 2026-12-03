-- Migration 0006: Update default model identifier to Gemini 3.1 Flash Lite (SAM Phase 3 — ADR-0006)
alter table public.pages alter column model set default 'gemini-3.1-flash-lite';
alter table public.reminders alter column model set default 'gemini-3.1-flash-lite';
