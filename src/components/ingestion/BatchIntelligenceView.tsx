import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Layers,
  Loader2,
  Play,
  RotateCcw,
  Search,
  Sparkles,
  Upload,
} from 'lucide-react';
import { OPTIONAL_BATCH_EXAMPLES } from '../../data/sampleDataset';
import {
  buildCsvDatasetPreview,
  parseCsvFileToDocument,
  parseManualBatchInput,
} from '../../services/csvParser';
import {
  analyzeBatchProgressive,
  discoverTopicClusters,
  searchSemanticStatements,
} from '../../services/modelAdapter';
import {
  downloadCsvIngestionTemplate,
  exportFailedRowsCsv,
  exportPredictionsCsv,
  exportSummaryReportCsv,
  exportSummaryReportJson,
} from '../../services/reportExport';
import {
  BatchAnalysisResult,
  CsvDatasetPreview,
  OverallSentiment,
  ParsedCsvDocument,
  SemanticSearchMatch,
  TopicClusterResult,
} from '../../types/absa';
import { SentimentLabel } from '../common/SentimentLabel';
import { SpanHighlightedText } from '../common/SpanHighlightedText';

interface BatchIntelligenceViewProps {
  activeBatch: BatchAnalysisResult | null;
  onBatchCleared: () => void;
  onBatchAnalyzed: (result: BatchAnalysisResult) => void;
  draftManualText?: string;
  onDraftManualTextChange?: (text: string) => void;
  savedParsedDoc?: ParsedCsvDocument | null;
  onSavedParsedDocChange?: (doc: ParsedCsvDocument | null) => void;
}

const PAGE_SIZE = 20;

export function BatchIntelligenceView({
  activeBatch,
  onBatchCleared,
  onBatchAnalyzed,
  draftManualText,
  onDraftManualTextChange,
  savedParsedDoc,
  onSavedParsedDocChange,
}: BatchIntelligenceViewProps) {
  const [inputMode, setInputMode] = useState<'csv' | 'paste'>('csv');
  const [internalManualText, setInternalManualText] = useState('');
  const [excludeManualDuplicates, setExcludeManualDuplicates] = useState(true);

  const manualBatchText =
    draftManualText !== undefined ? draftManualText : internalManualText;
  const setManualBatchText = (val: string) => {
    if (onDraftManualTextChange) onDraftManualTextChange(val);
    else setInternalManualText(val);
  };

  const [internalParsedDoc, setInternalParsedDoc] = useState<ParsedCsvDocument | null>(null);
  const parsedDoc = savedParsedDoc !== undefined ? savedParsedDoc : internalParsedDoc;
  const setParsedDoc = (doc: ParsedCsvDocument | null) => {
    if (onSavedParsedDocChange) onSavedParsedDocChange(doc);
    else setInternalParsedDoc(doc);
  };

  const [selectedColumn, setSelectedColumn] = useState<string | null>(
    parsedDoc?.selectedColumn ?? null
  );
  const [speakerColumn, setSpeakerColumn] = useState<string | null>(
    parsedDoc?.speakerColumn ?? null
  );
  const [timestampColumn, setTimestampColumn] = useState<string | null>(
    parsedDoc?.timestampColumn ?? null
  );
  const [entityColumn, setEntityColumn] = useState<string | null>(
    parsedDoc?.entityColumn ?? null
  );
  const [excludeCsvDuplicates, setExcludeCsvDuplicates] = useState(true);
  const [excludeInvalidTimestamps, setExcludeInvalidTimestamps] = useState(false);
  const [isParsing, setIsParsing] = useState(false);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  // Batch Results Filtering, Sorting & Pagination
  const [sentimentFilter, setSentimentFilter] = useState<'All' | OverallSentiment>('All');
  const [commentTypeFilter, setCommentTypeFilter] = useState<string>('All');
  const [emotionFilter, setEmotionFilter] = useState<string>('All');
  const [toneFilter, setToneFilter] = useState<string>('All');
  const [aspectFilter, setAspectFilter] = useState<string>('All');
  const [keywordQuery, setKeywordQuery] = useState('');
  const [sortBy, setSortBy] = useState<'order' | 'sentiment' | 'aspects'>('order');
  const [page, setPage] = useState(1);

  // Semantic Search & Topic Discovery state
  const [semanticQuery, setSemanticQuery] = useState('');
  const [isSearchingSemantic, setIsSearchingSemantic] = useState(false);
  const [semanticMatches, setSemanticMatches] = useState<SemanticSearchMatch[] | null>(null);
  const [semanticError, setSemanticError] = useState<string | null>(null);

  const [isClusteringTopics, setIsClusteringTopics] = useState(false);
  const [topicClusters, setTopicClusters] = useState<TopicClusterResult[] | null>(null);
  const [topicError, setTopicError] = useState<string | null>(null);

  const manualParsed = useMemo(() => parseManualBatchInput(manualBatchText), [manualBatchText]);
  const manualRowsReady = useMemo(
    () =>
      manualParsed.rows.filter(
        (r) => r.isValid || (r.isDuplicate && !excludeManualDuplicates)
      ),
    [manualParsed.rows, excludeManualDuplicates]
  );

  const preview: CsvDatasetPreview | null = useMemo(() => {
    if (!parsedDoc) return null;
    return buildCsvDatasetPreview(
      parsedDoc,
      selectedColumn,
      speakerColumn,
      timestampColumn,
      entityColumn
    );
  }, [parsedDoc, selectedColumn, speakerColumn, timestampColumn, entityColumn]);

  const csvRowsReady = useMemo(() => {
    if (!preview) return [];
    return preview.rows.filter((r) => {
      const textReady = r.isValid || (r.isDuplicate && !excludeCsvDuplicates);
      if (!textReady) return false;
      if (excludeInvalidTimestamps && r.timestampStatus === 'invalid') return false;
      return true;
    });
  }, [preview, excludeCsvDuplicates, excludeInvalidTimestamps]);

  const resetDownstreamExplore = () => {
    setSemanticMatches(null);
    setTopicClusters(null);
    setSemanticError(null);
    setTopicError(null);
    setPage(1);
  };

  const handleFileSelected = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    onBatchCleared();
    resetDownstreamExplore();
    setAnalysisError(null);
    setIsParsing(true);
    try {
      const doc = await parseCsvFileToDocument(file);
      setParsedDoc(doc);
      setSelectedColumn(doc.selectedColumn);
      setSpeakerColumn(doc.speakerColumn);
      setTimestampColumn(doc.timestampColumn);
      setEntityColumn(doc.entityColumn);
    } finally {
      setIsParsing(false);
      event.target.value = '';
    }
  };

  const handleRunBatch = async (
    datasetName: string,
    inputMethod: 'csv_upload' | 'manual_batch',
    rows: typeof csvRowsReady
  ) => {
    if (rows.length === 0) return;
    setIsAnalyzing(true);
    setAnalysisError(null);
    resetDownstreamExplore();
    setProgress({ done: 0, total: rows.length });

    try {
      const resp = await analyzeBatchProgressive({
        datasetName,
        inputMethod,
        rows,
        onProgress: (done, total) => setProgress({ done, total }),
      });

      if (!resp.ok || !resp.batch) {
        setAnalysisError(resp.errorMessage ?? 'Batch analysis failed.');
        return;
      }

      onBatchAnalyzed(resp.batch);
    } finally {
      setIsAnalyzing(false);
      setProgress(null);
    }
  };

  const handleSemanticSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBatch || semanticQuery.trim().length < 2) return;
    setIsSearchingSemantic(true);
    setSemanticError(null);
    try {
      const resp = await searchSemanticStatements({
        query: semanticQuery.trim(),
        documents: activeBatch.results.map((r) => ({
          statementId: r.statementId,
          text: r.originalText,
          overallSentiment: r.overallSentiment,
        })),
        topK: 8,
      });
      if (!resp.ok) {
        setSemanticError(resp.errorMessage ?? 'Semantic search failed.');
        return;
      }
      setSemanticMatches(resp.matches);
    } finally {
      setIsSearchingSemantic(false);
    }
  };

  const handleTopicClustering = async () => {
    if (!activeBatch) return;
    setIsClusteringTopics(true);
    setTopicError(null);
    try {
      const resp = await discoverTopicClusters(
        activeBatch.results.map((r) => ({
          statementId: r.statementId,
          text: r.originalText,
          overallSentiment: r.overallSentiment,
        }))
      );
      if (!resp.ok) {
        setTopicError(resp.errorMessage ?? 'Topic clustering failed.');
        return;
      }
      setTopicClusters(resp.clusters);
    } finally {
      setIsClusteringTopics(false);
    }
  };

  const filteredAndSortedRows = useMemo(() => {
    if (!activeBatch) return [];
    const q = keywordQuery.trim().toLowerCase();

    const filtered = activeBatch.results.filter((stmt) => {
      if (sentimentFilter !== 'All' && stmt.overallSentiment !== sentimentFilter) return false;
      if (commentTypeFilter !== 'All' && !stmt.commentTypes.includes(commentTypeFilter))
        return false;
      if (emotionFilter !== 'All' && stmt.emotion !== emotionFilter) return false;
      if (toneFilter !== 'All' && stmt.tone !== toneFilter) return false;
      if (
        aspectFilter !== 'All' &&
        !stmt.aspects.some((a) => a.aspectCategory === aspectFilter)
      ) {
        return false;
      }
      if (q) {
        const hit =
          stmt.originalText.toLowerCase().includes(q) ||
          stmt.statementId.toLowerCase().includes(q) ||
          (stmt.speaker && stmt.speaker.toLowerCase().includes(q)) ||
          stmt.aspects.some(
            (a) =>
              a.aspectCategory.toLowerCase().includes(q) ||
              (a.aspectTerm && a.aspectTerm.toLowerCase().includes(q))
          );
        if (!hit) return false;
      }
      return true;
    });

    if (sortBy === 'sentiment') {
      return [...filtered].sort((a, b) => a.overallSentiment.localeCompare(b.overallSentiment));
    }
    if (sortBy === 'aspects') {
      return [...filtered].sort((a, b) => b.aspects.length - a.aspects.length);
    }
    return filtered;
  }, [
    activeBatch,
    sentimentFilter,
    commentTypeFilter,
    emotionFilter,
    toneFilter,
    aspectFilter,
    keywordQuery,
    sortBy,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSortedRows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedRows = filteredAndSortedRows.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );

  const sentimentTotal = activeBatch
    ? Math.max(
        1,
        activeBatch.sentimentCounts.Positive +
          activeBatch.sentimentCounts.Negative +
          activeBatch.sentimentCounts.Mixed +
          activeBatch.sentimentCounts.Neutral
      )
    : 1;

  return (
    <div className="space-y-6">
      {/* Step 1: Dataset Ingestion */}
      <section className="bg-white border border-[#E6E1D8] rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(28,25,23,0.04)] space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[#EFECE6]">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#1C1917]">
              Batch Dataset Ingestion
            </h2>
            <p className="text-xs sm:text-sm text-[#57534E] mt-0.5">
              Upload a CSV dataset or paste multiple lines to run aspect extraction, clustering,
              and semantic search.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="inline-flex items-center p-1 bg-[#F4F1EA] border border-[#E6E1D8] rounded-lg">
              <button
                type="button"
                onClick={() => setInputMode('csv')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  inputMode === 'csv'
                    ? 'bg-white text-[#0F766E] shadow-[0_1px_2px_rgba(28,25,23,0.06)] font-semibold'
                    : 'text-[#57534E] hover:text-[#1C1917]'
                }`}
              >
                CSV Upload
              </button>
              <button
                type="button"
                onClick={() => setInputMode('paste')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  inputMode === 'paste'
                    ? 'bg-white text-[#0F766E] shadow-[0_1px_2px_rgba(28,25,23,0.06)] font-semibold'
                    : 'text-[#57534E] hover:text-[#1C1917]'
                }`}
              >
                Paste Statements
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setInputMode('paste');
                setManualBatchText(OPTIONAL_BATCH_EXAMPLES.join('\n'));
                setAnalysisError(null);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0F766E] bg-[#EEF6F5] hover:bg-[#E1F0EE] border border-[#CBE2DF] rounded-lg transition-colors whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Load Example Batch</span>
            </button>

            <button
              type="button"
              onClick={downloadCsvIngestionTemplate}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#44403C] bg-white hover:bg-[#F4F1EA] border border-[#E6E1D8] rounded-lg transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>CSV Template</span>
            </button>
          </div>
        </div>

        {inputMode === 'csv' ? (
          <div className="space-y-4">
            <label className="flex flex-col items-center justify-center border border-dashed border-[#D3CCC0] hover:border-[#0F766E] rounded-xl py-8 px-6 cursor-pointer transition-colors bg-[#FAF8F5] hover:bg-[#F4F1EA]/60">
              <Upload className="w-5 h-5 text-[#0F766E] mb-2" aria-hidden="true" />
              <span className="text-sm font-medium text-[#1C1917]">
                {isParsing ? 'Parsing CSV...' : 'Choose a UTF-8 .csv file'}
              </span>
              <span className="text-xs text-[#78716C] mt-1">
                Auto-detects text, ID, speaker, entity, and timestamp columns (max 5 MB, 500 rows)
              </span>
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={handleFileSelected}
                disabled={isParsing || isAnalyzing}
                className="sr-only"
              />
            </label>

            {preview && preview.fatalError && (
              <div
                role="alert"
                className="p-4 bg-[#FDF1EE] border border-[#F4D0C8] rounded-xl text-xs text-[#9E3520] flex items-start gap-2.5"
              >
                <AlertCircle className="w-4 h-4 text-[#C84B31] mt-0.5 shrink-0" aria-hidden="true" />
                <p>{preview.fatalError}</p>
              </div>
            )}

            {preview && !preview.fatalError && (
              <div className="space-y-4 pt-3 border-t border-[#EFECE6]">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
                  <label className="block space-y-1">
                    <span className="font-medium text-[#44403C]">
                      Input Text Column {preview.autoDetected ? '(Auto-detected)' : ''}
                    </span>
                    <select
                      value={selectedColumn ?? ''}
                      onChange={(e) => {
                        const next = e.target.value || null;
                        setSelectedColumn(next);
                        if (parsedDoc) {
                          setParsedDoc({ ...parsedDoc, selectedColumn: next });
                        }
                        onBatchCleared();
                      }}
                      className="w-full px-3 py-2 text-[#1C1917] bg-[#FAF8F5] border border-[#DED8CE] rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                    >
                      <option value="">-- Select text column --</option>
                      {preview.headers.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block space-y-1">
                    <span className="font-medium text-[#44403C]">Entity / Product (Optional)</span>
                    <select
                      value={entityColumn ?? ''}
                      onChange={(e) => {
                        const next = e.target.value || null;
                        setEntityColumn(next);
                        if (parsedDoc) {
                          setParsedDoc({ ...parsedDoc, entityColumn: next });
                        }
                      }}
                      className="w-full px-3 py-2 text-[#1C1917] bg-[#FAF8F5] border border-[#DED8CE] rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                    >
                      <option value="">None</option>
                      {preview.headers.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block space-y-1">
                    <span className="font-medium text-[#44403C]">Speaker Column (Optional)</span>
                    <select
                      value={speakerColumn ?? ''}
                      onChange={(e) => {
                        const next = e.target.value || null;
                        setSpeakerColumn(next);
                        if (parsedDoc) {
                          setParsedDoc({ ...parsedDoc, speakerColumn: next });
                        }
                      }}
                      className="w-full px-3 py-2 text-[#1C1917] bg-[#FAF8F5] border border-[#DED8CE] rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                    >
                      <option value="">None</option>
                      {preview.headers.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block space-y-1">
                    <span className="font-medium text-[#44403C]">
                      Date / Timestamp Column (Optional)
                    </span>
                    <select
                      value={timestampColumn ?? ''}
                      onChange={(e) => {
                        const next = e.target.value || null;
                        setTimestampColumn(next);
                        if (parsedDoc) {
                          setParsedDoc({ ...parsedDoc, timestampColumn: next });
                        }
                      }}
                      className="w-full px-3 py-2 text-[#1C1917] bg-[#FAF8F5] border border-[#DED8CE] rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                    >
                      <option value="">None</option>
                      {preview.headers.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 text-xs">
                  <div className="flex flex-wrap items-center gap-4">
                    <span className="font-mono text-[#57534E] tabular-nums">
                      {preview.totalRows} total · {preview.validRows} valid ·{' '}
                      {preview.duplicateRows} duplicates · {preview.invalidRows} invalid
                    </span>
                    {preview.timestampColumn && (
                      <span className="font-mono text-[#0F766E] tabular-nums">
                        Dates ({preview.timestampColumn}): {preview.validTimestampRows} valid ·{' '}
                        {preview.missingTimestampRows} missing ·{' '}
                        <span
                          className={
                            preview.invalidTimestampRows > 0 ? 'text-[#B43D25] font-semibold' : ''
                          }
                        >
                          {preview.invalidTimestampRows} invalid
                        </span>
                      </span>
                    )}
                    {preview.duplicateRows > 0 && (
                      <label className="inline-flex items-center gap-1.5 text-[#44403C] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={excludeCsvDuplicates}
                          onChange={(e) => setExcludeCsvDuplicates(e.target.checked)}
                          className="rounded border-[#DED8CE] text-[#0F766E] focus:ring-[#0F766E]"
                        />
                        <span>Skip duplicates</span>
                      </label>
                    )}
                    {preview.invalidTimestampRows > 0 && (
                      <label className="inline-flex items-center gap-1.5 text-[#9E3520] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={excludeInvalidTimestamps}
                          onChange={(e) => setExcludeInvalidTimestamps(e.target.checked)}
                          className="rounded border-[#F4D0C8] text-[#B43D25] focus:ring-[#B43D25]"
                        />
                        <span>Skip invalid-date rows ({preview.invalidTimestampRows})</span>
                      </label>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={isAnalyzing || !preview.selectedColumn || csvRowsReady.length === 0}
                    onClick={() =>
                      handleRunBatch(preview.fileName, 'csv_upload', csvRowsReady)
                    }
                    className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shadow-[0_1px_2px_rgba(15,118,110,0.2)]"
                  >
                    {isAnalyzing ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Play className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    )}
                    <span>
                      {isAnalyzing
                        ? 'Processing Batch...'
                        : `Analyze ${csvRowsReady.length} Records`}
                    </span>
                  </button>
                </div>

                {preview.timestampErrors.length > 0 && (
                  <div
                    role="status"
                    className="p-3.5 bg-[#FDF6E9] border border-[#EFE0BF] rounded-xl text-xs text-[#7C4508] space-y-2"
                  >
                    <p className="font-semibold flex items-center gap-1.5">
                      <AlertCircle className="w-3.5 h-3.5 text-[#B46914] shrink-0" aria-hidden="true" />
                      <span>
                        {preview.invalidTimestampRows} row(s) contain unrecognized date formats
                        (valid dates are normalized to ISO-8601; invalid dates are excluded from
                        Temporal Intelligence unless skipped above):
                      </span>
                    </p>
                    <ul className="space-y-1 font-mono text-[11px] pl-5 list-disc">
                      {preview.timestampErrors.slice(0, 6).map((err) => (
                        <li key={`${err.rowNumber}-${err.statementId}`}>
                          Row {err.rowNumber} ({err.statementId}): &ldquo;{err.rawTimestamp}&rdquo; —{' '}
                          <span className="font-sans">{err.error}</span>
                        </li>
                      ))}
                    </ul>
                    {preview.timestampErrors.length > 6 && (
                      <p className="text-[11px] text-[#9A560B]">
                        ...and {preview.timestampErrors.length - 6} more invalid date row(s).
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <textarea
              rows={6}
              value={manualBatchText}
              onChange={(e) => {
                setManualBatchText(e.target.value);
                setAnalysisError(null);
              }}
              placeholder="Paste multiple statements, comments, or feedback (one per line)..."
              className="w-full px-4 py-3 text-sm text-[#1C1917] bg-[#FAF8F5] focus:bg-white border border-[#DED8CE] rounded-xl placeholder:text-[#8C867E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] leading-relaxed"
            />
            <div className="flex flex-wrap items-center justify-between gap-4 text-xs">
              <div className="flex items-center gap-4">
                <span className="font-mono text-[#57534E] tabular-nums">
                  {manualRowsReady.length} valid statements ready
                </span>
                {manualParsed.duplicateCount > 0 && (
                  <label className="inline-flex items-center gap-1.5 text-[#44403C] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={excludeManualDuplicates}
                      onChange={(e) => setExcludeManualDuplicates(e.target.checked)}
                      className="rounded border-[#DED8CE] text-[#0F766E] focus:ring-[#0F766E]"
                    />
                    <span>Skip duplicates ({manualParsed.duplicateCount})</span>
                  </label>
                )}
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setManualBatchText('');
                    onBatchCleared();
                    resetDownstreamExplore();
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#57534E] hover:text-[#1C1917] bg-white hover:bg-[#F4F1EA] border border-[#E6E1D8] rounded-lg transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Clear</span>
                </button>
                <button
                  type="button"
                  disabled={isAnalyzing || manualRowsReady.length === 0}
                  onClick={() =>
                    handleRunBatch(
                      `Manual Batch (${manualRowsReady.length} records)`,
                      'manual_batch',
                      manualRowsReady
                    )
                  }
                  className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-50 rounded-lg transition-colors shadow-[0_1px_2px_rgba(15,118,110,0.2)]"
                >
                  {isAnalyzing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Play className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span>
                    {isAnalyzing
                      ? 'Processing Batch...'
                      : `Analyze ${manualRowsReady.length} Statements`}
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Live Progress Indicator */}
        {isAnalyzing && progress && (
          <div className="space-y-2 pt-2">
            <div className="flex items-center justify-between text-xs text-[#44403C] tabular-nums">
              <span>Processing records in controlled chunks...</span>
              <span className="font-mono font-medium">
                {progress.done} / {progress.total}
              </span>
            </div>
            <div className="h-2 w-full bg-[#EFECE6] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#0F766E] transition-all duration-200"
                style={{ width: `${Math.round((progress.done / progress.total) * 100)}%` }}
              />
            </div>
          </div>
        )}

        {analysisError && (
          <div
            role="alert"
            className="p-4 bg-[#FDF1EE] border border-[#F4D0C8] rounded-xl text-xs text-[#9E3520] flex items-start gap-2.5"
          >
            <AlertCircle className="w-4 h-4 text-[#C84B31] mt-0.5 shrink-0" aria-hidden="true" />
            <p>{analysisError}</p>
          </div>
        )}
      </section>

      {/* Empty State */}
      {!activeBatch && !isAnalyzing && (
        <section className="bg-white border border-[#E6E1D8] rounded-xl p-10 text-center space-y-2 shadow-[0_1px_2px_rgba(28,25,23,0.03)]">
          <FileSpreadsheet className="w-6 h-6 text-[#78716C] mx-auto" aria-hidden="true" />
          <h3 className="font-display text-sm font-semibold text-[#1C1917]">
            No Batch Dataset Analyzed Yet
          </h3>
          <p className="text-xs text-[#78716C] max-w-md mx-auto leading-relaxed">
            Upload a CSV or paste multiple statements above to view sentiment distribution charts,
            top aspect breakdowns, semantic search, and downloadable reports.
          </p>
        </section>
      )}

      {/* Active Batch Results */}
      {activeBatch && (
        <div className="space-y-6 animate-enter">
          {/* Batch Metrics, Visual Breakdown & Export Strip */}
          <section className="bg-white border border-[#E6E1D8] rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(28,25,23,0.04)] space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div>
                <h3 className="font-display text-base font-semibold text-[#1C1917]">
                  {activeBatch.datasetName}
                </h3>
                <p className="text-xs text-[#78716C] mt-0.5 tabular-nums">
                  {activeBatch.totalSubmitted} total records ·{' '}
                  {activeBatch.totalStatementsAnalyzed} succeeded · {activeBatch.failedCount}{' '}
                  failed · {activeBatch.processingTimeMs} ms
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => exportPredictionsCsv(activeBatch)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] rounded-lg transition-colors whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Results CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() => exportSummaryReportCsv(activeBatch)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#44403C] bg-[#FAF8F5] hover:bg-[#F4F1EA] border border-[#E6E1D8] rounded-lg transition-colors whitespace-nowrap"
                >
                  <span>Summary CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() => exportSummaryReportJson(activeBatch)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#44403C] bg-[#FAF8F5] hover:bg-[#F4F1EA] border border-[#E6E1D8] rounded-lg transition-colors whitespace-nowrap"
                >
                  <span>JSON</span>
                </button>
                {activeBatch.failedCount > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      exportFailedRowsCsv(activeBatch.datasetName, activeBatch.failedRows)
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#B43D25] bg-[#FDF1EE] hover:bg-[#FAE3DD] border border-[#F4D0C8] rounded-lg transition-colors whitespace-nowrap"
                  >
                    <span>Error Report ({activeBatch.failedCount})</span>
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs pt-3 border-t border-[#EFECE6]">
              <div className="p-3 bg-[#EBF5EF]/60 border border-[#CBE5D6] rounded-lg">
                <span className="text-[#236B4B] block font-medium">Positive</span>
                <span className="font-mono text-lg font-semibold text-[#1D543B] tabular-nums">
                  {activeBatch.sentimentCounts.Positive}
                </span>
              </div>
              <div className="p-3 bg-[#FDF1EE]/70 border border-[#F4D0C8] rounded-lg">
                <span className="text-[#B43D25] block font-medium">Negative</span>
                <span className="font-mono text-lg font-semibold text-[#9E3520] tabular-nums">
                  {activeBatch.sentimentCounts.Negative}
                </span>
              </div>
              <div className="p-3 bg-[#FDF6E9]/80 border border-[#EFE0BF] rounded-lg">
                <span className="text-[#9A560B] block font-medium">Mixed</span>
                <span className="font-mono text-lg font-semibold text-[#8A4D09] tabular-nums">
                  {activeBatch.sentimentCounts.Mixed}
                </span>
              </div>
              <div className="p-3 bg-[#F4F1EA] border border-[#E6E1D8] rounded-lg">
                <span className="text-[#5C5752] block font-medium">Neutral</span>
                <span className="font-mono text-lg font-semibold text-[#3E3A36] tabular-nums">
                  {activeBatch.sentimentCounts.Neutral}
                </span>
              </div>
              <div className="p-3 bg-[#FAF8F5] border border-[#E6E1D8] rounded-lg">
                <span className="text-[#78716C] block font-medium">Aspects Extracted</span>
                <span className="font-mono text-lg font-semibold text-[#1C1917] tabular-nums">
                  {activeBatch.totalAspectsExtracted}
                </span>
              </div>
              <div className="p-3 bg-[#FAF8F5] border border-[#E6E1D8] rounded-lg">
                <span className="text-[#78716C] block font-medium">Top Emotion</span>
                <span className="font-semibold text-sm text-[#1C1917] truncate block pt-1">
                  {activeBatch.emotionSummary[0]?.label ?? '--'}
                </span>
              </div>
            </div>

            {/* Real Sentiment & Aspect Distribution Visuals */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-3 border-t border-[#EFECE6]">
              <div className="lg:col-span-5 space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <p className="font-semibold text-[#1C1917]">Sentiment Distribution</p>
                  <span className="font-mono text-[11px] text-[#78716C] tabular-nums">
                    {activeBatch.totalStatementsAnalyzed} statements
                  </span>
                </div>
                <div className="h-3 w-full rounded-full overflow-hidden flex bg-[#F4F1EA] border border-[#E6E1D8]">
                  {activeBatch.sentimentCounts.Positive > 0 && (
                    <div
                      className="bg-[#2E7D5B]"
                      style={{
                        width: `${(activeBatch.sentimentCounts.Positive / sentimentTotal) * 100}%`,
                      }}
                      title={`Positive: ${activeBatch.sentimentCounts.Positive}`}
                    />
                  )}
                  {activeBatch.sentimentCounts.Mixed > 0 && (
                    <div
                      className="bg-[#B46914]"
                      style={{
                        width: `${(activeBatch.sentimentCounts.Mixed / sentimentTotal) * 100}%`,
                      }}
                      title={`Mixed: ${activeBatch.sentimentCounts.Mixed}`}
                    />
                  )}
                  {activeBatch.sentimentCounts.Neutral > 0 && (
                    <div
                      className="bg-[#A8A29E]"
                      style={{
                        width: `${(activeBatch.sentimentCounts.Neutral / sentimentTotal) * 100}%`,
                      }}
                      title={`Neutral: ${activeBatch.sentimentCounts.Neutral}`}
                    />
                  )}
                  {activeBatch.sentimentCounts.Negative > 0 && (
                    <div
                      className="bg-[#C84B31]"
                      style={{
                        width: `${(activeBatch.sentimentCounts.Negative / sentimentTotal) * 100}%`,
                      }}
                      title={`Negative: ${activeBatch.sentimentCounts.Negative}`}
                    />
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#57534E] tabular-nums">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-xs bg-[#2E7D5B]" aria-hidden="true" />
                    Positive {Math.round((activeBatch.sentimentCounts.Positive / sentimentTotal) * 100)}%
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-xs bg-[#B46914]" aria-hidden="true" />
                    Mixed {Math.round((activeBatch.sentimentCounts.Mixed / sentimentTotal) * 100)}%
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-xs bg-[#A8A29E]" aria-hidden="true" />
                    Neutral {Math.round((activeBatch.sentimentCounts.Neutral / sentimentTotal) * 100)}%
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-xs bg-[#C84B31]" aria-hidden="true" />
                    Negative {Math.round((activeBatch.sentimentCounts.Negative / sentimentTotal) * 100)}%
                  </span>
                </div>
              </div>

              <div className="lg:col-span-7 space-y-2 text-xs">
                <p className="font-semibold text-[#1C1917]">Top Extracted Aspects</p>
                {activeBatch.aspectSummary.length === 0 ? (
                  <p className="text-[#78716C]">No recurring aspect categories extracted.</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-2">
                    {activeBatch.aspectSummary.slice(0, 6).map((asp) => {
                      const total = Math.max(1, asp.totalMentions);
                      return (
                        <div key={asp.aspectCategory} className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-[#1C1917] truncate">
                              {asp.aspectCategory}
                            </span>
                            <span className="font-mono text-[11px] text-[#78716C] tabular-nums shrink-0">
                              +{asp.positiveCount} / ~{asp.neutralCount} / -{asp.negativeCount}
                            </span>
                          </div>
                          <div className="h-1.5 w-full rounded-full overflow-hidden flex bg-[#F4F1EA]">
                            {asp.positiveCount > 0 && (
                              <div
                                className="bg-[#2E7D5B]"
                                style={{ width: `${(asp.positiveCount / total) * 100}%` }}
                              />
                            )}
                            {asp.neutralCount > 0 && (
                              <div
                                className="bg-[#A8A29E]"
                                style={{ width: `${(asp.neutralCount / total) * 100}%` }}
                              />
                            )}
                            {asp.negativeCount > 0 && (
                              <div
                                className="bg-[#C84B31]"
                                style={{ width: `${(asp.negativeCount / total) * 100}%` }}
                              />
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Semantic Search & Topic Discovery */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-6 bg-white border border-[#E6E1D8] rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(28,25,23,0.04)] space-y-4">
              <div className="pb-3 border-b border-[#EFECE6]">
                <h3 className="font-display text-base font-semibold text-[#1C1917]">
                  Semantic Search
                </h3>
                <p className="text-xs text-[#78716C] mt-0.5">
                  Find conceptually related statements using dense embeddings without exact keyword
                  matches.
                </p>
              </div>

              <form onSubmit={handleSemanticSearch} className="flex gap-2">
                <input
                  type="text"
                  value={semanticQuery}
                  onChange={(e) => setSemanticQuery(e.target.value)}
                  placeholder='e.g. "Poor battery performance"'
                  className="flex-1 px-3 py-2 text-xs text-[#1C1917] bg-[#FAF8F5] focus:bg-white border border-[#DED8CE] rounded-lg placeholder:text-[#8C867E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                />
                <button
                  type="submit"
                  disabled={isSearchingSemantic || semanticQuery.trim().length < 2}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
                >
                  {isSearchingSemantic ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Search className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span>Search</span>
                </button>
              </form>

              {semanticError && <p className="text-xs text-[#B43D25]">{semanticError}</p>}

              {semanticMatches && (
                <ul className="divide-y divide-[#EFECE6] text-xs max-h-72 overflow-y-auto">
                  {semanticMatches.map((m) => (
                    <li key={m.statementId} className="py-2.5 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[#78716C]">{m.statementId}</span>
                        <div className="flex items-center gap-2">
                          <SentimentLabel polarity={m.overallSentiment} />
                          <span className="font-mono text-[#0F766E] font-medium tabular-nums">
                            sim {(m.similarityScore * 100).toFixed(1)}%
                          </span>
                        </div>
                      </div>
                      <p className="text-[#1C1917] leading-relaxed">{m.text}</p>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="lg:col-span-6 bg-white border border-[#E6E1D8] rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(28,25,23,0.04)] space-y-4">
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#EFECE6]">
                <div>
                  <h3 className="font-display text-base font-semibold text-[#1C1917]">
                    Topic Discovery &amp; Clustering
                  </h3>
                  <p className="text-xs text-[#78716C] mt-0.5">
                    Groups statements via cosine clustering into approximate thematic topics.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={isClusteringTopics || activeBatch.results.length < 3}
                  onClick={handleTopicClustering}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#6D59A8] hover:bg-[#5D4A96] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  {isClusteringTopics ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Layers className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span>{isClusteringTopics ? 'Clustering...' : 'Cluster Topics'}</span>
                </button>
              </div>

              {topicError && <p className="text-xs text-[#B43D25]">{topicError}</p>}

              {topicClusters && (
                <div className="space-y-3 max-h-72 overflow-y-auto">
                  {topicClusters.map((c) => (
                    <div
                      key={c.clusterId}
                      className="p-3.5 bg-[#FAF8F5] border border-[#E6E1D8] rounded-xl space-y-2 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#1C1917]">
                          {c.approximateLabel} (Approximate)
                        </span>
                        <span className="font-mono text-[#78716C] tabular-nums">
                          {c.statementCount} statements
                        </span>
                      </div>
                      <p className="text-[#57534E] tabular-nums">
                        +{c.sentimentDistribution.Positive} Positive ·{' '}
                        {c.sentimentDistribution.Negative} Negative ·{' '}
                        {c.sentimentDistribution.Mixed} Mixed ·{' '}
                        {c.sentimentDistribution.Neutral} Neutral
                      </p>
                      <ul className="space-y-1 text-[#44403C]">
                        {c.representativeExamples.map((ex) => (
                          <li key={ex.statementId} className="truncate">
                            &ldquo;{ex.text}&rdquo;
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Filterable, Sortable, Paginated Batch Table */}
          <section className="bg-white border border-[#E6E1D8] rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(28,25,23,0.04)]">
            <div className="p-5 border-b border-[#EFECE6] space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-base font-semibold text-[#1C1917]">
                    Processed Records ({filteredAndSortedRows.length})
                  </h3>
                  <p className="text-xs text-[#78716C] mt-0.5 tabular-nums">
                    Page {safePage} of {totalPages}
                  </p>
                </div>

                <div className="flex items-center gap-2 text-xs">
                  <ArrowUpDown className="w-3.5 h-3.5 text-[#78716C]" aria-hidden="true" />
                  <select
                    aria-label="Sort results"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as 'order' | 'sentiment' | 'aspects')}
                    className="px-3 py-1.5 text-[#1C1917] bg-[#FAF8F5] border border-[#DED8CE] rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                  >
                    <option value="order">Sort: Original Order</option>
                    <option value="sentiment">Sort: Sentiment</option>
                    <option value="aspects">Sort: Most Aspects</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 text-xs">
                <input
                  type="search"
                  value={keywordQuery}
                  onChange={(e) => {
                    setKeywordQuery(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Keyword search..."
                  className="px-3 py-1.5 text-[#1C1917] bg-[#FAF8F5] border border-[#DED8CE] rounded-lg placeholder:text-[#8C867E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                />

                <select
                  aria-label="Filter by Sentiment"
                  value={sentimentFilter}
                  onChange={(e) => {
                    setSentimentFilter(e.target.value as 'All' | OverallSentiment);
                    setPage(1);
                  }}
                  className="px-2.5 py-1.5 text-[#1C1917] bg-[#FAF8F5] border border-[#DED8CE] rounded-lg"
                >
                  <option value="All">All Sentiments</option>
                  <option value="Positive">Positive</option>
                  <option value="Negative">Negative</option>
                  <option value="Mixed">Mixed</option>
                  <option value="Neutral">Neutral</option>
                </select>

                <select
                  aria-label="Filter by Comment Type"
                  value={commentTypeFilter}
                  onChange={(e) => {
                    setCommentTypeFilter(e.target.value);
                    setPage(1);
                  }}
                  className="px-2.5 py-1.5 text-[#1C1917] bg-[#FAF8F5] border border-[#DED8CE] rounded-lg"
                >
                  <option value="All">All Comment Types</option>
                  {activeBatch.commentTypeSummary.map((item) => (
                    <option key={item.label} value={item.label}>
                      {item.label} ({item.count})
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filter by Emotion"
                  value={emotionFilter}
                  onChange={(e) => {
                    setEmotionFilter(e.target.value);
                    setPage(1);
                  }}
                  className="px-2.5 py-1.5 text-[#1C1917] bg-[#FAF8F5] border border-[#DED8CE] rounded-lg"
                >
                  <option value="All">All Emotions</option>
                  {activeBatch.emotionSummary.map((item) => (
                    <option key={item.label} value={item.label}>
                      {item.label} ({item.count})
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filter by Tone"
                  value={toneFilter}
                  onChange={(e) => {
                    setToneFilter(e.target.value);
                    setPage(1);
                  }}
                  className="px-2.5 py-1.5 text-[#1C1917] bg-[#FAF8F5] border border-[#DED8CE] rounded-lg"
                >
                  <option value="All">All Tones</option>
                  {activeBatch.toneSummary.map((item) => (
                    <option key={item.label} value={item.label}>
                      {item.label} ({item.count})
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filter by Aspect"
                  value={aspectFilter}
                  onChange={(e) => {
                    setAspectFilter(e.target.value);
                    setPage(1);
                  }}
                  className="px-2.5 py-1.5 text-[#1C1917] bg-[#FAF8F5] border border-[#DED8CE] rounded-lg"
                >
                  <option value="All">All Aspects</option>
                  {activeBatch.aspectSummary.map((item) => (
                    <option key={item.aspectCategory} value={item.aspectCategory}>
                      {item.aspectCategory} ({item.totalMentions})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F4F1EA] border-b border-[#E6E1D8] text-[#57534E] font-semibold">
                    <th className="py-3 px-6 whitespace-nowrap">ID</th>
                    <th className="py-3 px-4">Statement</th>
                    <th className="py-3 px-4 whitespace-nowrap">Sentiment</th>
                    <th className="py-3 px-4 whitespace-nowrap">Comment · Tone · Emotion</th>
                    <th className="py-3 px-6">Aspects</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE6]">
                  {pagedRows.map((stmt) => (
                    <tr key={stmt.statementId} className="hover:bg-[#FAF8F5] transition-colors">
                      <td className="py-3.5 px-6 font-mono text-[#78716C] whitespace-nowrap align-top">
                        {stmt.statementId}
                        {stmt.entity && (
                          <span className="block text-[#0F766E] font-sans font-medium">
                            {stmt.entity}
                          </span>
                        )}
                        {stmt.speaker && (
                          <span className="block text-[#57534E] font-sans">{stmt.speaker}</span>
                        )}
                        {stmt.timestamp && (
                          <span
                            className="block text-[#78716C] text-[11px]"
                            title={stmt.timestamp}
                          >
                            {stmt.timestamp.length >= 10 && /^\d{4}-\d{2}-\d{2}/.test(stmt.timestamp)
                              ? stmt.timestamp.slice(0, 10)
                              : stmt.timestamp}
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 max-w-md align-top space-y-1">
                        <p className="text-[#1C1917] leading-relaxed">
                          <SpanHighlightedText text={stmt.originalText} aspects={stmt.aspects} />
                        </p>
                        <p className="text-[#57534E]">{stmt.insights.interpretation}</p>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap align-top space-y-1">
                        <SentimentLabel polarity={stmt.overallSentiment} />
                        {stmt.reliability && (
                          <p className="text-[11px] text-[#78716C] font-mono tabular-nums">
                            {stmt.reliability.evidenceStrength} ·{' '}
                            {stmt.reliability.modelConfidence !== null
                              ? `${(stmt.reliability.modelConfidence * 100).toFixed(0)}% est.`
                              : '--'}
                          </p>
                        )}
                      </td>
                      <td className="py-3.5 px-4 align-top space-y-0.5">
                        <p className="font-medium text-[#1C1917]">{stmt.commentTypes.join(', ')}</p>
                        <p className="text-[#57534E]">
                          {stmt.tone} · {stmt.emotion}
                        </p>
                      </td>
                      <td className="py-3.5 px-6 align-top">
                        {stmt.aspects.length === 0 ? (
                          <span className="text-[#78716C]">None</span>
                        ) : (
                          <ul className="space-y-1">
                            {stmt.aspects.map((a) => (
                              <li key={a.id} className="flex items-center gap-1.5 whitespace-nowrap">
                                <span className="font-medium text-[#1C1917]">
                                  {a.aspectCategory}
                                </span>
                                <span className="text-[#A8A29E]" aria-hidden="true">
                                  —
                                </span>
                                <SentimentLabel polarity={a.sentiment} />
                              </li>
                            ))}
                          </ul>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {totalPages > 1 && (
              <div className="px-6 py-3 border-t border-[#EFECE6] flex items-center justify-between text-xs bg-[#FAF8F5]">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-[#44403C] bg-white hover:bg-[#F4F1EA] border border-[#E6E1D8] disabled:opacity-40 rounded-md"
                >
                  <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Previous</span>
                </button>
                <span className="font-mono text-[#57534E] tabular-nums">
                  {safePage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-[#44403C] bg-white hover:bg-[#F4F1EA] border border-[#E6E1D8] disabled:opacity-40 rounded-md"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
