"use client";

import { useState, useCallback, useMemo } from "react";

interface DataTableEditorProps {
  files: Record<string, string>;
  projectName?: string;
  onFilesChange?: (files: Record<string, string>) => void;
  readOnly?: boolean;
}

type DataRow = Record<string, string>;

/**
 * Parse CSV string into array of objects
 */
function parseCSV(csv: string): { headers: string[]; rows: DataRow[] } {
  const lines = csv.trim().split("\n");
  if (lines.length === 0) return { headers: [], rows: [] };

  // Parse headers
  const headers = parseCSVLine(lines[0]);

  // Parse rows
  const rows: DataRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const values = parseCSVLine(lines[i]);
    const row: DataRow = {};
    headers.forEach((header, index) => {
      row[header] = values[index] || "";
    });
    rows.push(row);
  }

  return { headers, rows };
}

/**
 * Parse a single CSV line handling quoted values
 */
function parseCSVLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    const nextChar = line[i + 1];

    if (char === '"') {
      if (inQuotes && nextChar === '"') {
        current += '"';
        i++; // Skip next quote
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === "," && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += char;
    }
  }
  result.push(current.trim());

  return result;
}

/**
 * Convert data back to CSV string
 */
function toCSV(headers: string[], rows: DataRow[]): string {
  const escapeValue = (val: string) => {
    if (val.includes(",") || val.includes('"') || val.includes("\n")) {
      return `"${val.replace(/"/g, '""')}"`;
    }
    return val;
  };

  const headerLine = headers.map(escapeValue).join(",");
  const dataLines = rows.map((row) =>
    headers.map((h) => escapeValue(row[h] || "")).join(",")
  );

  return [headerLine, ...dataLines].join("\n");
}

/**
 * Parse JSON array into table format
 */
function parseJSON(json: string): { headers: string[]; rows: DataRow[] } {
  try {
    const data = JSON.parse(json);
    if (!Array.isArray(data) || data.length === 0) {
      return { headers: [], rows: [] };
    }

    // Extract headers from first object
    const headers = Object.keys(data[0]).filter(
      (key) => typeof data[0][key] !== "object"
    );

    const rows: DataRow[] = data.map((item) => {
      const row: DataRow = {};
      headers.forEach((header) => {
        row[header] = String(item[header] ?? "");
      });
      return row;
    });

    return { headers, rows };
  } catch {
    return { headers: [], rows: [] };
  }
}

/**
 * Data Table Editor Component
 * A spreadsheet-like editor for CSV/JSON data files
 * Used for finance_analysis and trading_analysis projects
 */
export function DataTableEditor({
  files,
  projectName,
  onFilesChange,
  readOnly = false,
}: DataTableEditorProps) {
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [sortColumn, setSortColumn] = useState<string | null>(null);
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");
  const [editingCell, setEditingCell] = useState<{ row: number; col: string } | null>(null);

  // Get list of data files
  const dataFiles = useMemo(() => {
    return Object.entries(files)
      .filter(([path]) => {
        const ext = path.split(".").pop()?.toLowerCase() || "";
        return ["csv", "json", "tsv"].includes(ext);
      })
      .map(([path, content]) => {
        const ext = path.split(".").pop()?.toLowerCase() || "";
        return { path, content, format: ext as "csv" | "json" | "tsv" };
      });
  }, [files]);

  // Select first file by default
  const activeFile = selectedFile || dataFiles[0]?.path || null;
  const activeFileData = dataFiles.find((f) => f.path === activeFile);

  // Parse data
  const { headers, rows } = useMemo(() => {
    if (!activeFileData) return { headers: [], rows: [] };

    if (activeFileData.format === "json") {
      return parseJSON(activeFileData.content);
    } else {
      return parseCSV(activeFileData.content);
    }
  }, [activeFileData]);

  // Sort rows
  const sortedRows = useMemo(() => {
    if (!sortColumn) return rows;

    return [...rows].sort((a, b) => {
      const aVal = a[sortColumn] || "";
      const bVal = b[sortColumn] || "";

      // Try numeric sort
      const aNum = parseFloat(aVal.replace(/[^0-9.-]/g, ""));
      const bNum = parseFloat(bVal.replace(/[^0-9.-]/g, ""));

      if (!isNaN(aNum) && !isNaN(bNum)) {
        return sortDirection === "asc" ? aNum - bNum : bNum - aNum;
      }

      // Fallback to string sort
      return sortDirection === "asc"
        ? aVal.localeCompare(bVal)
        : bVal.localeCompare(aVal);
    });
  }, [rows, sortColumn, sortDirection]);

  // Handle cell edit
  const handleCellChange = useCallback(
    (rowIndex: number, column: string, value: string) => {
      if (!activeFile || !onFilesChange || readOnly) return;

      const newRows = [...rows];
      newRows[rowIndex] = { ...newRows[rowIndex], [column]: value };

      let newContent: string;
      if (activeFileData?.format === "json") {
        newContent = JSON.stringify(newRows, null, 2);
      } else {
        newContent = toCSV(headers, newRows);
      }

      onFilesChange({
        ...files,
        [activeFile]: newContent,
      });
    },
    [activeFile, files, rows, headers, activeFileData, onFilesChange, readOnly]
  );

  // Handle sort
  const handleSort = (column: string) => {
    if (sortColumn === column) {
      setSortDirection(sortDirection === "asc" ? "desc" : "asc");
    } else {
      setSortColumn(column);
      setSortDirection("asc");
    }
  };

  // Add new row
  const handleAddRow = useCallback(() => {
    if (!activeFile || !onFilesChange || readOnly) return;

    const newRow: DataRow = {};
    headers.forEach((h) => (newRow[h] = ""));

    const newRows = [...rows, newRow];

    let newContent: string;
    if (activeFileData?.format === "json") {
      newContent = JSON.stringify(newRows, null, 2);
    } else {
      newContent = toCSV(headers, newRows);
    }

    onFilesChange({
      ...files,
      [activeFile]: newContent,
    });
  }, [activeFile, files, rows, headers, activeFileData, onFilesChange, readOnly]);

  // Delete row
  const handleDeleteRow = useCallback(
    (rowIndex: number) => {
      if (!activeFile || !onFilesChange || readOnly) return;

      const newRows = rows.filter((_, i) => i !== rowIndex);

      let newContent: string;
      if (activeFileData?.format === "json") {
        newContent = JSON.stringify(newRows, null, 2);
      } else {
        newContent = toCSV(headers, newRows);
      }

      onFilesChange({
        ...files,
        [activeFile]: newContent,
      });
    },
    [activeFile, files, rows, headers, activeFileData, onFilesChange, readOnly]
  );

  if (dataFiles.length === 0) {
    return (
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-8 text-center">
        <div className="w-16 h-16 rounded-2xl bg-[var(--bg-tertiary)] flex items-center justify-center mx-auto mb-4">
          <svg className="w-8 h-8 text-[var(--text-tertiary)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
          </svg>
        </div>
        <p className="text-sm text-[var(--text-secondary)]">No data files found</p>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-[var(--border-subtle)] overflow-hidden">
      {/* Toolbar */}
      <div className="flex items-center justify-between px-4 py-2 bg-[var(--bg-secondary)] border-b border-[var(--border-subtle)]">
        <div className="flex items-center gap-2">
          {/* File selector */}
          {dataFiles.length > 1 && (
            <select
              value={activeFile || ""}
              onChange={(e) => setSelectedFile(e.target.value)}
              className="px-2 py-1 text-xs rounded-md bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] text-[var(--text-secondary)]"
            >
              {dataFiles.map((file) => (
                <option key={file.path} value={file.path}>
                  {file.path}
                </option>
              ))}
            </select>
          )}

          {!readOnly && (
            <>
              <div className="w-px h-4 bg-[var(--border-subtle)]" />
              <button
                onClick={handleAddRow}
                className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] rounded-md transition-colors"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                </svg>
                Add Row
              </button>
            </>
          )}
        </div>

        <div className="flex items-center gap-4 text-xs text-[var(--text-tertiary)]">
          <span>{rows.length} rows</span>
          <span>{headers.length} columns</span>
          <span className="px-2 py-1 rounded bg-[var(--bg-tertiary)]">
            {activeFileData?.format.toUpperCase()}
          </span>
          {!readOnly && (
            <span className="text-[var(--accent-success)]">Editable</span>
          )}
        </div>
      </div>

      {/* Table */}
      <div className="overflow-auto" style={{ maxHeight: "500px" }}>
        <table className="w-full border-collapse">
          <thead className="sticky top-0 bg-[var(--bg-secondary)]">
            <tr>
              {!readOnly && <th className="w-10"></th>}
              {headers.map((header) => (
                <th
                  key={header}
                  onClick={() => handleSort(header)}
                  className="px-4 py-3 text-left text-xs font-semibold text-[var(--text-secondary)] border-b border-[var(--border-subtle)] cursor-pointer hover:bg-[var(--bg-tertiary)] select-none"
                >
                  <div className="flex items-center gap-2">
                    {header}
                    {sortColumn === header && (
                      <svg
                        className={`w-3 h-3 transition-transform ${
                          sortDirection === "desc" ? "rotate-180" : ""
                        }`}
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                      >
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 15l7-7 7 7" />
                      </svg>
                    )}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sortedRows.map((row, rowIndex) => (
              <tr
                key={rowIndex}
                className="hover:bg-[var(--bg-tertiary)] border-b border-[var(--border-subtle)]"
              >
                {!readOnly && (
                  <td className="px-2">
                    <button
                      onClick={() => handleDeleteRow(rowIndex)}
                      className="p-1 text-[var(--text-tertiary)] hover:text-[var(--accent-error)] rounded transition-colors"
                      title="Delete row"
                    >
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                      </svg>
                    </button>
                  </td>
                )}
                {headers.map((header) => (
                  <td
                    key={header}
                    className="px-4 py-2 text-sm text-[var(--text-primary)]"
                    onClick={() => !readOnly && setEditingCell({ row: rowIndex, col: header })}
                  >
                    {editingCell?.row === rowIndex && editingCell?.col === header ? (
                      <input
                        type="text"
                        value={row[header] || ""}
                        onChange={(e) => handleCellChange(rowIndex, header, e.target.value)}
                        onBlur={() => setEditingCell(null)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === "Escape") {
                            setEditingCell(null);
                          }
                        }}
                        autoFocus
                        className="w-full px-2 py-1 bg-[var(--bg-secondary)] border border-[var(--accent-primary)] rounded text-sm focus:outline-none"
                      />
                    ) : (
                      <span className={!readOnly ? "cursor-text" : ""}>
                        {row[header] || (
                          <span className="text-[var(--text-tertiary)]">-</span>
                        )}
                      </span>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Footer */}
      {activeFile && (
        <div className="px-4 py-2 bg-[var(--bg-tertiary)] border-t border-[var(--border-subtle)] flex items-center justify-between">
          <span className="text-xs font-mono text-[var(--text-tertiary)]">{activeFile}</span>
          {projectName && (
            <span className="text-xs text-[var(--text-tertiary)]">{projectName}</span>
          )}
        </div>
      )}
    </div>
  );
}
