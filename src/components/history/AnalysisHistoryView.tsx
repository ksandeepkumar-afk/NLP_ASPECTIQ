import { useCallback, useEffect, useState } from 'react';
import {
  Database,
  Download,
  ExternalLink,
  Search,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  deleteHistoryRecord,
  deletePredictionFeedback,
  fetchHistory,
  fetchHistoryRecord,
  fetchPredictionFeedback,
} from '../../services/modelAdapter';
import {
  exportConversationJson,
  exportPredictionsCsv,
  exportSingleStatementJson,
} from '../../services/reportExport';
import {
  BatchAnalysisResult,
  ConversationAnalysisResult,
  HistorySummaryRecord,
  PredictionFeedbackRecord,
  StatementAnalysisOutput,
} from '../../types/absa';
import { SentimentLabel } from '../common/SentimentLabel';

interface AnalysisHistoryViewProps {
  onReopenStatement: (stmt: StatementAnalysisOutput) => void;
  onOpenExplainability: (stmt: StatementAnalysisOutput) => void;
  onReopenBatch: (batch: BatchAnalysisResult) => void;
  onReopenConversation: (conv: ConversationAnalysisResult) => void;
}

export function AnalysisHistoryView({
  onReopenStatement,
  onOpenExplainability,
  onReopenBatch,
  onReopenConversation,
}: AnalysisHistoryViewProps) {
  const [records, setRecords] = useState<HistorySummaryRecord[]>([]);
  const [feedbackRows, setFeedbackRows] = useState<PredictionFeedbackRecord[]>([]);
  const [storageEngine, setStorageEngine] = useState('SQLite (node:sqlite)');
  const [searchQuery, setSearchQuery] = useState('');
  const [sentimentFilter, setSentimentFilter] = useState('All');
  const [dateFilter, setDateFilter] = useState('');
  const [isLoading, setIsLoading] = useState(true);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [hist, fb] = await Promise.all([
        fetchHistory({
          search: searchQuery,
          sentiment: sentimentFilter,
          date: dateFilter,
        }),
        fetchPredictionFeedback(),
      ]);
      setRecords(hist.records);
      setStorageEngine(hist.storageEngine);
      setFeedbackRows(fb);
    } finally {
      setIsLoading(false);
    }
  }, [searchQuery, sentimentFilter, dateFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleReopen = async (id: string) => {
    const res = await fetchHistoryRecord(id);
    if (!res) return;
    if (res.sourceType === 'statement') {
      onReopenStatement(res.payload as StatementAnalysisOutput);
    } else if (res.sourceType === 'batch') {
      onReopenBatch(res.payload as BatchAnalysisResult);
    } else if (res.sourceType === 'conversation') {
      onReopenConversation(res.payload as ConversationAnalysisResult);
    }
  };

  const handleInspectExplainability = async (id: string) => {
    const res = await fetchHistoryRecord(id);
    if (!res || res.sourceType !== 'statement') return;
    onOpenExplainability(res.payload as StatementAnalysisOutput);
  };

  const handleExport = async (id: string) => {
    const res = await fetchHistoryRecord(id);
    if (!res) return;
    if (res.sourceType === 'statement') {
      exportSingleStatementJson(res.payload as StatementAnalysisOutput);
    } else if (res.sourceType === 'batch') {
      exportPredictionsCsv(res.payload as BatchAnalysisResult);
    } else if (res.sourceType === 'conversation') {
      exportConversationJson(res.payload as ConversationAnalysisResult);
    }
  };

  const handleDelete = async (id: string) => {
    const ok = await deleteHistoryRecord(id);
    if (ok) {
      setRecords((prev) => prev.filter((r) => r.id !== id));
    }
  };

  const handleDeleteFeedback = async (id: string) => {
    const ok = await deletePredictionFeedback(id);
    if (ok) {
      setFeedbackRows((prev) => prev.filter((f) => f.id !== id));
    }
  };

  return (
    <div className="space-y-6">
      {/* Persistence Info & Filter Bar */}
      <section className="bg-white border border-[#E6E1D8] rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(28,25,23,0.04)] space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[#EFECE6]">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#1C1917]">
              Analysis History &amp; Saved Reports
            </h2>
            <p className="text-xs text-[#78716C] mt-0.5 flex items-center gap-1.5">
              <Database className="w-3.5 h-3.5 text-[#0F766E] shrink-0" aria-hidden="true" />
              <span>
                Persisted locally via <code className="font-mono text-[#1C1917]">{storageEngine}</code>
              </span>
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <label className="relative block">
            <Search
              className="w-3.5 h-3.5 text-[#78716C] absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search ID, text, comment type, aspect..."
              className="w-full pl-8 pr-3 py-2 text-[#1C1917] bg-[#FAF8F5] focus:bg-white border border-[#DED8CE] rounded-lg placeholder:text-[#8C867E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
            />
          </label>

          <select
            aria-label="Filter history by sentiment"
            value={sentimentFilter}
            onChange={(e) => setSentimentFilter(e.target.value)}
            className="px-3 py-2 text-[#1C1917] bg-[#FAF8F5] border border-[#DED8CE] rounded-lg"
          >
            <option value="All">All Sentiments</option>
            <option value="Positive">Positive</option>
            <option value="Negative">Negative</option>
            <option value="Mixed">Mixed</option>
            <option value="Neutral">Neutral</option>
          </select>

          <input
            type="date"
            aria-label="Filter history by date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="px-3 py-2 text-[#1C1917] bg-[#FAF8F5] border border-[#DED8CE] rounded-lg"
          />
        </div>
      </section>

      {/* History Table */}
      <section className="bg-white border border-[#E6E1D8] rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(28,25,23,0.04)]">
        {isLoading ? (
          <div className="p-8 text-center text-xs text-[#78716C]">Loading analysis history...</div>
        ) : records.length === 0 ? (
          <div className="p-10 text-center text-xs text-[#78716C] space-y-1">
            <p className="font-semibold text-[#1C1917] text-sm">No Matching History Records</p>
            <p>
              Run a statement, batch, or conversation analysis to store persistent results here.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#F4F1EA] border-b border-[#E6E1D8] text-[#57534E] font-semibold">
                  <th className="py-3 px-6 whitespace-nowrap">Analysis ID</th>
                  <th className="py-3 px-4 whitespace-nowrap">Date &amp; Time</th>
                  <th className="py-3 px-4">Original Input</th>
                  <th className="py-3 px-4 whitespace-nowrap">Sentiment</th>
                  <th className="py-3 px-4 whitespace-nowrap">Comment Type · Main Aspects</th>
                  <th className="py-3 px-4 whitespace-nowrap">Status</th>
                  <th className="py-3 px-6 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE6]">
                {records.map((rec) => (
                  <tr key={rec.id} className="hover:bg-[#FAF8F5] transition-colors">
                    <td className="py-3.5 px-6 font-mono text-[#44403C] whitespace-nowrap align-top">
                      {rec.id}
                      <span className="block text-[11px] font-sans text-[#78716C]">
                        {rec.sourceType}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-[#78716C] whitespace-nowrap tabular-nums align-top">
                      {new Date(rec.createdAt).toLocaleString()}
                    </td>
                    <td className="py-3.5 px-4 text-[#1C1917] max-w-sm align-top">
                      <p className="line-clamp-2 leading-relaxed">{rec.inputPreview}</p>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap align-top">
                      <SentimentLabel polarity={rec.overallSentiment} />
                    </td>
                    <td className="py-3.5 px-4 align-top space-y-0.5 max-w-xs">
                      <p className="font-medium text-[#1C1917] truncate">
                        {rec.commentTypes.join(', ')}
                      </p>
                      <p className="text-[#57534E] truncate">
                        {rec.mainAspects.length > 0 ? rec.mainAspects.join(', ') : 'No aspects'}
                      </p>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap text-[#236B4B] font-medium align-top">
                      {rec.status}
                    </td>
                    <td className="py-3.5 px-6 text-right whitespace-nowrap align-top">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleReopen(rec.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[#0F766E] bg-[#EEF6F5] hover:bg-[#E1F0EE] border border-[#CBE2DF] rounded-md whitespace-nowrap font-medium"
                          title="Reopen result"
                        >
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                          <span>Open</span>
                        </button>
                        {rec.sourceType === 'statement' && (
                          <button
                            type="button"
                            onClick={() => handleInspectExplainability(rec.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[#5D4A96] bg-[#F3F0FA] hover:bg-[#E7E1F6] border border-[#DDD6F0] rounded-md whitespace-nowrap font-medium"
                            title="Inspect in Explainability Explorer"
                          >
                            <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                            <span>Explain</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleExport(rec.id)}
                          className="p-1.5 text-[#57534E] hover:text-[#1C1917] bg-[#FAF8F5] hover:bg-[#F4F1EA] border border-[#E6E1D8] rounded-md"
                          title="Export report"
                          aria-label={`Export ${rec.id}`}
                        >
                          <Download className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(rec.id)}
                          className="p-1.5 text-[#B43D25] bg-[#FDF1EE] hover:bg-[#FAE3DD] border border-[#F4D0C8] rounded-md"
                          title="Delete record"
                          aria-label={`Delete ${rec.id}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Prediction Feedback & Structured Corrections Log */}
      <section className="bg-white border border-[#E6E1D8] rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(28,25,23,0.04)]">
        <div className="px-6 py-4 border-b border-[#EFECE6]">
          <h3 className="font-display text-sm font-semibold text-[#1C1917]">
            Dataset Review &amp; Structured Corrections Log ({feedbackRows.length})
          </h3>
          <p className="text-xs text-[#78716C] mt-0.5">
            Structured aspect/sentiment corrections feed local Evaluation Lab adaptive retraining
            experiments.
          </p>
        </div>

        {feedbackRows.length === 0 ? (
          <div className="p-6 text-xs text-[#78716C]">No user feedback flags recorded yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#F4F1EA] border-b border-[#E6E1D8] text-[#57534E] font-semibold">
                  <th className="py-2.5 px-6">Feedback ID</th>
                  <th className="py-2.5 px-4">Statement</th>
                  <th className="py-2.5 px-4">Predicted → Corrected</th>
                  <th className="py-2.5 px-4">Aspect / Issue</th>
                  <th className="py-2.5 px-4">Verdict</th>
                  <th className="py-2.5 px-6 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE6]">
                {feedbackRows.map((fb) => (
                  <tr key={fb.id} className="hover:bg-[#FAF8F5]">
                    <td className="py-3 px-6 font-mono text-[#78716C] whitespace-nowrap align-top">
                      {fb.id}
                      <span className="block text-[11px] font-sans text-[#78716C]">
                        {fb.feedbackType ?? 'accuracy_flag'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-[#1C1917] max-w-sm align-top">
                      <p className="line-clamp-2">{fb.inputText}</p>
                      {fb.notes && <p className="text-[#57534E] mt-0.5">{fb.notes}</p>}
                    </td>
                    <td className="py-3 px-4 text-[#44403C] whitespace-nowrap align-top">
                      <span>{fb.predictedSentiment}</span>
                      {fb.correctedSentiment && (
                        <span className="text-[#0F766E] font-semibold">
                          {' '}→ {fb.correctedSentiment}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-[#44403C] align-top">
                      {fb.correctedAspect || fb.originalAspect ? (
                        <span>
                          {fb.originalAspect ?? '--'} →{' '}
                          <span className="font-semibold text-[#1C1917]">
                            {fb.correctedAspect ?? '--'}
                          </span>
                        </span>
                      ) : (
                        <span>{fb.reportedIssue ?? '--'}</span>
                      )}
                      {fb.extractionIncorrect && (
                        <span className="block text-[11px] text-[#9A560B] font-medium">
                          Extraction flagged
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap font-semibold align-top">
                      <span className={fb.isCorrect ? 'text-[#236B4B]' : 'text-[#B43D25]'}>
                        {fb.isCorrect ? 'Accurate' : 'Correction Logged'}
                      </span>
                    </td>
                    <td className="py-3 px-6 text-right whitespace-nowrap align-top">
                      <button
                        type="button"
                        onClick={() => handleDeleteFeedback(fb.id)}
                        className="p-1.5 text-[#B43D25] bg-[#FDF1EE] hover:bg-[#FAE3DD] border border-[#F4D0C8] rounded-md"
                        title="Delete feedback record"
                        aria-label={`Delete feedback ${fb.id}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
