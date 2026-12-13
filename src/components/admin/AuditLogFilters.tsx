"use client";

import React from "react";
import { RotateCcw } from "lucide-react";
import { AUDIT_ACTIONS } from "@/lib/security/audit";

const ACTION_OPTIONS = AUDIT_ACTIONS;

interface AuditLogFiltersProps {
  action: string;
  status: string;
  from: string;
  to: string;
  onActionChange: (v: string) => void;
  onStatusChange: (v: string) => void;
  onFromChange: (v: string) => void;
  onToChange: (v: string) => void;
  onReset: () => void;
}

export function AuditLogFilters({
  action,
  status,
  from,
  to,
  onActionChange,
  onStatusChange,
  onFromChange,
  onToChange,
  onReset,
}: AuditLogFiltersProps) {
  return (
    <div className="p-4 sm:p-5 border-b border-rule bg-sheet grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
      <label className="space-y-1 text-xs font-semibold text-muted block">
        <span>Action</span>
        <select
          aria-label="Filter by action"
          value={action}
          onChange={(e) => onActionChange(e.target.value)}
          className="w-full min-h-[48px] px-3 rounded-row border border-rule bg-sheet text-sm font-medium text-pencil"
        >
          <option value="">All actions</option>
          {ACTION_OPTIONS.map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </select>
      </label>

      <label className="space-y-1 text-xs font-semibold text-muted block">
        <span>Outcome</span>
        <select
          aria-label="Filter by status"
          value={status}
          onChange={(e) => onStatusChange(e.target.value)}
          className="w-full min-h-[48px] px-3 rounded-row border border-rule bg-sheet text-sm font-medium text-pencil"
        >
          <option value="">All statuses</option>
          <option value="success">Success</option>
          <option value="denied">Denied</option>
          <option value="error">Error</option>
        </select>
      </label>

      <label className="space-y-1 text-xs font-semibold text-muted block">
        <span>From Date</span>
        <input
          type="date"
          aria-label="From date"
          value={from}
          onChange={(e) => onFromChange(e.target.value)}
          className="w-full min-h-[48px] px-3 rounded-row border border-rule bg-sheet text-sm font-medium text-pencil tabular-nums"
        />
      </label>

      <label className="space-y-1 text-xs font-semibold text-muted block">
        <span>To Date</span>
        <input
          type="date"
          aria-label="To date"
          value={to}
          onChange={(e) => onToChange(e.target.value)}
          className="w-full min-h-[48px] px-3 rounded-row border border-rule bg-sheet text-sm font-medium text-pencil tabular-nums"
        />
      </label>

      <button
        type="button"
        onClick={onReset}
        className="inline-flex items-center justify-center gap-2 min-h-[48px] px-4 rounded-row border border-rule bg-paper text-sm font-semibold text-pencil hover:bg-rule/40 transition-colors cursor-pointer"
      >
        <RotateCcw className="w-4 h-4" aria-hidden="true" />
        <span>Clear Filters</span>
      </button>
    </div>
  );
}
