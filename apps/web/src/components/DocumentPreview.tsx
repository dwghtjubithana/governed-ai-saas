"use client";

import React, { useState, useEffect, useCallback } from "react";
import dynamic from "next/dynamic";
import * as XLSX from "xlsx";
import { Button } from "./ui/Button";
import { Badge } from "./ui/Badge";

// Dynamically import react-pdf to avoid SSR issues with DOMMatrix
const Document = dynamic(
  () => import("react-pdf").then((mod) => {
    // Set up PDF.js worker after import
    mod.pdfjs.GlobalWorkerOptions.workerSrc = `//unpkg.com/pdfjs-dist@${mod.pdfjs.version}/build/pdf.worker.min.mjs`;
    return mod.Document;
  }),
  { ssr: false }
);

const Page = dynamic(
  () => import("react-pdf").then((mod) => mod.Page),
  { ssr: false }
);

interface DocumentPreviewProps {
  url: string;
  format: "pdf" | "docx" | "xlsx";
  filename: string;
  onClose?: () => void;
  onDownload?: () => void;
}

export function DocumentPreview({
  url,
  format,
  filename,
  onClose,
  onDownload,
}: DocumentPreviewProps) {
  const [numPages, setNumPages] = useState<number>(0);
  const [pageNumber, setPageNumber] = useState<number>(1);
  const [scale, setScale] = useState<number>(1.0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [excelData, setExcelData] = useState<string[][][] | null>(null);
  const [activeSheet, setActiveSheet] = useState<number>(0);
  const [sheetNames, setSheetNames] = useState<string[]>([]);

  // Set loading to false for DOCX since there's nothing to load
  useEffect(() => {
    if (format === "docx") {
      setLoading(false);
    }
  }, [format]);

  // Load Excel file
  useEffect(() => {
    if (format !== "xlsx") return;

    const loadExcel = async () => {
      setLoading(true);
      setError(null);
      try {
        const response = await fetch(url);
        const arrayBuffer = await response.arrayBuffer();
        const workbook = XLSX.read(arrayBuffer, { type: "array" });

        const sheets: string[][][] = [];
        const names: string[] = [];

        workbook.SheetNames.forEach((sheetName) => {
          names.push(sheetName);
          const worksheet = workbook.Sheets[sheetName];
          const jsonData = XLSX.utils.sheet_to_json<string[]>(worksheet, {
            header: 1,
            defval: "",
          });
          sheets.push(jsonData);
        });

        setSheetNames(names);
        setExcelData(sheets);
        setLoading(false);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load spreadsheet");
        setLoading(false);
      }
    };

    loadExcel();
  }, [url, format]);

  const onDocumentLoadSuccess = useCallback(({ numPages }: { numPages: number }) => {
    setNumPages(numPages);
    setLoading(false);
  }, []);

  const onDocumentLoadError = useCallback((err: Error) => {
    setError(err.message);
    setLoading(false);
  }, []);

  const goToPrevPage = () => setPageNumber((p) => Math.max(p - 1, 1));
  const goToNextPage = () => setPageNumber((p) => Math.min(p + 1, numPages));
  const zoomIn = () => setScale((s) => Math.min(s + 0.25, 2.5));
  const zoomOut = () => setScale((s) => Math.max(s - 0.25, 0.5));

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[var(--bg-primary)]">
      {/* Header */}
      <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-default)] bg-[var(--bg-secondary)]">
        <div className="flex items-center gap-4">
          <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${
            format === "pdf" ? "bg-red-500/10 text-red-500" :
            format === "docx" ? "bg-blue-500/10 text-blue-500" :
            "bg-green-500/10 text-green-500"
          }`}>
            <span className="text-sm font-bold">{format.toUpperCase()}</span>
          </div>
          <div>
            <h2 className="text-lg font-semibold text-[var(--text-primary)]">{filename}</h2>
            <div className="flex items-center gap-2 mt-1">
              <Badge variant={format === "pdf" ? "error" : format === "docx" ? "info" : "success"}>
                {format.toUpperCase()}
              </Badge>
              {format === "pdf" && numPages > 0 && (
                <span className="text-xs text-[var(--text-tertiary)]">{numPages} pages</span>
              )}
              {format === "xlsx" && sheetNames.length > 0 && (
                <span className="text-xs text-[var(--text-tertiary)]">{sheetNames.length} sheets</span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {onDownload && (
            <Button variant="secondary" size="sm" onClick={onDownload}>
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
              </svg>
              Download
            </Button>
          )}
          {onClose && (
            <Button variant="ghost" size="sm" onClick={onClose}>
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </Button>
          )}
        </div>
      </div>

      {/* PDF Controls */}
      {format === "pdf" && !loading && !error && (
        <div className="flex items-center justify-center gap-4 px-6 py-3 border-b border-[var(--border-default)] bg-[var(--bg-tertiary)]">
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={goToPrevPage} disabled={pageNumber <= 1}>
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
              </svg>
            </Button>
            <span className="text-sm text-[var(--text-secondary)] min-w-[80px] text-center">
              Page {pageNumber} of {numPages}
            </span>
            <Button variant="ghost" size="sm" onClick={goToNextPage} disabled={pageNumber >= numPages}>
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
              </svg>
            </Button>
          </div>

          <div className="w-px h-6 bg-[var(--border-default)]" />

          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={zoomOut} disabled={scale <= 0.5}>
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM13 10H7" />
              </svg>
            </Button>
            <span className="text-sm text-[var(--text-secondary)] min-w-[60px] text-center">
              {Math.round(scale * 100)}%
            </span>
            <Button variant="ghost" size="sm" onClick={zoomIn} disabled={scale >= 2.5}>
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM10 7v6m3-3H7" />
              </svg>
            </Button>
          </div>
        </div>
      )}

      {/* Excel Sheet Tabs */}
      {format === "xlsx" && sheetNames.length > 1 && !loading && !error && (
        <div className="flex items-center gap-2 px-6 py-3 border-b border-[var(--border-default)] bg-[var(--bg-tertiary)] overflow-x-auto">
          {sheetNames.map((name, index) => (
            <button
              key={name}
              onClick={() => setActiveSheet(index)}
              className={`px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-all ${
                activeSheet === index
                  ? "bg-[var(--accent-success)] text-white"
                  : "bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {name}
            </button>
          ))}
        </div>
      )}

      {/* Content Area */}
      <div className="flex-1 overflow-auto p-6">
        {loading && (
          <div className="flex items-center justify-center h-full">
            <div className="flex flex-col items-center gap-4">
              <div className="w-12 h-12 border-3 border-[var(--accent-primary)] border-t-transparent rounded-full animate-spin" />
              <p className="text-sm text-[var(--text-secondary)]">Loading document...</p>
            </div>
          </div>
        )}

        {error && (
          <div className="flex items-center justify-center h-full">
            <div className="text-center max-w-md">
              <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-[var(--accent-error)]/10 flex items-center justify-center">
                <svg className="w-8 h-8 text-[var(--accent-error)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <h3 className="text-lg font-semibold text-[var(--text-primary)]">Failed to load document</h3>
              <p className="text-sm text-[var(--text-secondary)] mt-2">{error}</p>
              {onDownload && (
                <Button variant="primary" className="mt-4" onClick={onDownload}>
                  Download Instead
                </Button>
              )}
            </div>
          </div>
        )}

        {/* PDF Viewer */}
        {format === "pdf" && !loading && !error && (
          <div className="flex justify-center">
            <Document
              file={url}
              onLoadSuccess={onDocumentLoadSuccess}
              onLoadError={onDocumentLoadError}
              loading={null}
              className="shadow-2xl"
            >
              <Page
                pageNumber={pageNumber}
                scale={scale}
                renderTextLayer={false}
                renderAnnotationLayer={false}
                className="bg-white"
              />
            </Document>
          </div>
        )}

        {/* Excel Viewer */}
        {format === "xlsx" && excelData && !loading && !error && (
          <div className="bg-[var(--bg-secondary)] rounded-xl border border-[var(--border-default)] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <tbody>
                  {excelData[activeSheet]?.map((row, rowIndex) => (
                    <tr key={rowIndex} className={rowIndex === 0 ? "bg-[var(--bg-tertiary)]" : ""}>
                      {row.map((cell, cellIndex) => {
                        const CellTag = rowIndex === 0 ? "th" : "td";
                        return (
                          <CellTag
                            key={cellIndex}
                            className={`px-4 py-2 border border-[var(--border-subtle)] text-sm ${
                              rowIndex === 0
                                ? "font-semibold text-[var(--text-primary)] text-left"
                                : "text-[var(--text-secondary)]"
                            }`}
                          >
                            {cell}
                          </CellTag>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {excelData[activeSheet]?.length === 0 && (
              <div className="p-8 text-center text-[var(--text-tertiary)]">
                This sheet is empty
              </div>
            )}
          </div>
        )}

        {/* DOCX Info (can't preview directly, show download option) */}
        {format === "docx" && !loading && (
          <div className="flex items-center justify-center h-full">
            <div className="text-center max-w-md">
              <div className="w-20 h-20 mx-auto mb-6 rounded-2xl bg-blue-500/10 flex items-center justify-center">
                <svg className="w-10 h-10 text-blue-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
              </div>
              <h3 className="text-xl font-semibold text-[var(--text-primary)]">Word Document</h3>
              <p className="text-sm text-[var(--text-secondary)] mt-2 mb-6">
                DOCX files cannot be previewed directly in the browser.
                Download the file to view it in Microsoft Word or another compatible application.
              </p>
              {onDownload && (
                <Button variant="primary" shimmer onClick={onDownload}>
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                  </svg>
                  Download DOCX
                </Button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// Compact preview card for embedding in pages
interface DocumentPreviewCardProps {
  format: "pdf" | "docx" | "xlsx";
  filename: string;
  onPreview: () => void;
  onDownload: () => void;
  loading?: boolean;
}

export function DocumentPreviewCard({
  format,
  filename,
  onPreview,
  onDownload,
  loading = false,
}: DocumentPreviewCardProps) {
  return (
    <div className="flex items-center justify-between p-4 rounded-xl bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] hover:border-[var(--accent-primary)]/30 transition-colors">
      <div className="flex items-center gap-4">
        <div className={`w-12 h-12 rounded-lg flex items-center justify-center ${
          format === "pdf" ? "bg-red-500/10 text-red-500" :
          format === "docx" ? "bg-blue-500/10 text-blue-500" :
          "bg-green-500/10 text-green-500"
        }`}>
          <span className="text-sm font-bold">{format.toUpperCase()}</span>
        </div>
        <div>
          <p className="font-medium text-[var(--text-primary)]">{filename}</p>
          <p className="text-xs text-[var(--text-tertiary)]">
            {format === "pdf" ? "PDF Document" : format === "docx" ? "Word Document" : "Excel Spreadsheet"}
          </p>
        </div>
      </div>
      <div className="flex items-center gap-2">
        {format !== "docx" && (
          <Button variant="ghost" size="sm" onClick={onPreview} disabled={loading}>
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
            </svg>
            Preview
          </Button>
        )}
        <Button variant="secondary" size="sm" onClick={onDownload} loading={loading}>
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
          </svg>
          Download
        </Button>
      </div>
    </div>
  );
}
