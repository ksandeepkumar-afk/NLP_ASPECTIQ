import { useCallback, useEffect, useState } from 'react';
import { Activity, Database, RefreshCw, ShieldAlert } from 'lucide-react';
import { fetchSystemDiagnostics } from '../../services/modelAdapter';
import { SystemDiagnosticsReport } from '../../types/absa';

export function SystemDiagnosticsView() {
  const [diag, setDiag] = useState<SystemDiagnosticsReport | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const loadDiagnostics = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await fetchSystemDiagnostics();
      setDiag(data);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDiagnostics();
  }, [loadDiagnostics]);

  if (isLoading && !diag) {
    return (
      <section className="bg-white border border-[#E6E1D8] rounded-xl p-10 text-center text-xs text-[#78716C] shadow-[0_1px_2px_rgba(28,25,23,0.03)]">
        Loading runtime and API diagnostics...
      </section>
    );
  }

  if (!diag) {
    return (
      <section className="bg-[#FDF1EE] border border-[#F4D0C8] rounded-xl p-10 text-center text-xs text-[#9E3520] space-y-3">
        <ShieldAlert className="w-6 h-6 mx-auto text-[#C84B31]" aria-hidden="true" />
        <p>Unable to reach `/api/diagnostics` on the Express server.</p>
        <button
          type="button"
          onClick={loadDiagnostics}
          className="px-4 py-2 text-xs font-semibold text-[#1C1917] bg-white hover:bg-[#F4F1EA] border border-[#E6E1D8] rounded-lg"
        >
          Retry
        </button>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      {/* Runtime & Provider Overview */}
      <section className="bg-white border border-[#E6E1D8] rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(28,25,23,0.04)] space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#EFECE6]">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#1C1917]">
              Model &amp; System Diagnostics
            </h2>
            <p className="text-xs text-[#78716C] mt-0.5">
              Live server-side runtime inventory, SQLite table counts, and Gemini API call logs
            </p>
          </div>
          <button
            type="button"
            onClick={loadDiagnostics}
            disabled={isLoading}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#44403C] bg-[#FAF8F5] hover:bg-[#F4F1EA] border border-[#E6E1D8] rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Refresh Telemetry</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          <div>
            <span className="text-[#78716C] block">Active Backend Runtime</span>
            <span className="font-semibold text-[#1C1917] block mt-0.5">{diag.activeBackend}</span>
            <span className="font-mono text-[#57534E]">{diag.runtime}</span>
          </div>
          <div>
            <span className="text-[#78716C] block">Primary NLP &amp; Embeddings</span>
            <span className="font-semibold text-[#1C1917] block mt-0.5">{diag.providerName}</span>
            <span className="font-mono text-[#0F766E]">{diag.embeddingModel}</span>
          </div>
          <div>
            <span className="text-[#78716C] block">Credentials Status</span>
            <span
              className={`font-semibold block mt-0.5 ${
                diag.inferenceReady ? 'text-[#236B4B]' : 'text-[#B43D25]'
              }`}
            >
              {diag.inferenceReady ? 'Server Inference Configured' : 'GEMINI_API_KEY Missing'}
            </span>
            <span className="text-[#78716C]">Keys never exposed to browser</span>
          </div>
          <div>
            <span className="text-[#78716C] block">Storage Engine</span>
            <span className="font-semibold text-[#1C1917] block mt-0.5">{diag.storageEngine}</span>
            <span className="font-mono text-[#57534E]">.data/aspectiq.db</span>
          </div>
        </div>

        <div className="pt-4 border-t border-[#EFECE6] space-y-2 text-xs text-[#57534E]">
          <p>
            <span className="font-semibold text-[#1C1917]">Architecture Clarification:</span>{' '}
            {diag.secondaryPythonBackendNote}
          </p>
          <p>
            <span className="font-semibold text-[#1C1917]">Calibration Policy:</span>{' '}
            {diag.calibrationPolicy}
          </p>
          <p>
            <span className="font-semibold text-[#1C1917]">Privacy Notice:</span>{' '}
            {diag.privacyNotice}
          </p>
        </div>
      </section>

      {/* SQLite Counts + API Usage Metrics */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-5 bg-white border border-[#E6E1D8] rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(28,25,23,0.04)] space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-[#EFECE6]">
            <Database className="w-4 h-4 text-[#0F766E] shrink-0" aria-hidden="true" />
            <h3 className="font-display text-sm font-semibold text-[#1C1917]">
              Persisted SQLite Repository Counts
            </h3>
          </div>
          <div className="space-y-2.5 text-xs">
            {[
              ['Statement & History Entries', diag.tableCounts.analysisHistory],
              ['Batch Ingestion Runs', diag.tableCounts.batchRuns],
              ['Conversation Threads', diag.tableCounts.conversationRuns],
              ['User Feedback & Corrections', diag.tableCounts.feedbackRecords],
              ['Evaluation & Lab Runs', diag.tableCounts.evaluationRuns],
              ['Aspect Discovery Runs', diag.tableCounts.aspectDiscoveryRuns],
              ['Logged API Diagnostics Events', diag.tableCounts.diagnosticsEvents],
            ].map(([label, count]) => (
              <div
                key={String(label)}
                className="flex items-center justify-between py-1.5 border-b border-[#EFECE6] last:border-b-0"
              >
                <span className="text-[#44403C]">{label}</span>
                <span className="font-mono font-semibold text-[#1C1917] tabular-nums">{count}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="lg:col-span-7 bg-white border border-[#E6E1D8] rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(28,25,23,0.04)] space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-[#EFECE6]">
            <Activity className="w-4 h-4 text-[#5D4A96] shrink-0" aria-hidden="true" />
            <h3 className="font-display text-sm font-semibold text-[#1C1917]">
              Upstream Inference Latency &amp; Token Telemetry
            </h3>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs pb-2">
            <div>
              <span className="text-[#78716C] block">Calls Logged</span>
              <span className="font-mono text-lg font-bold text-[#1C1917] tabular-nums">
                {diag.apiUsageSummary.totalCallsLogged}
              </span>
            </div>
            <div>
              <span className="text-[#78716C] block">Success / Failed</span>
              <span className="font-mono text-lg font-bold tabular-nums">
                <span className="text-[#236B4B]">{diag.apiUsageSummary.successfulCalls}</span>
                <span className="text-[#A8A29E]"> / </span>
                <span className="text-[#B43D25]">{diag.apiUsageSummary.failedCalls}</span>
              </span>
            </div>
            <div>
              <span className="text-[#78716C] block">Avg Latency</span>
              <span className="font-mono text-lg font-bold text-[#0F766E] tabular-nums">
                {diag.apiUsageSummary.avgLatencyMs !== null
                  ? `${diag.apiUsageSummary.avgLatencyMs} ms`
                  : '--'}
              </span>
            </div>
            <div>
              <span className="text-[#78716C] block">Prompt Tokens</span>
              <span className="font-mono font-semibold text-[#1C1917] tabular-nums">
                {diag.apiUsageSummary.totalPromptTokens.toLocaleString()}
              </span>
            </div>
            <div>
              <span className="text-[#78716C] block">Output Tokens</span>
              <span className="font-mono font-semibold text-[#1C1917] tabular-nums">
                {diag.apiUsageSummary.totalOutputTokens.toLocaleString()}
              </span>
            </div>
          </div>
        </section>
      </div>

      {/* Recent API Call Log */}
      <section className="bg-white border border-[#E6E1D8] rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(28,25,23,0.04)]">
        <div className="px-6 py-4 border-b border-[#EFECE6]">
          <h3 className="font-display text-sm font-semibold text-[#1C1917]">
            Recent Server Call Diagnostics ({diag.recentLogs.length})
          </h3>
        </div>
        {diag.recentLogs.length === 0 ? (
          <div className="p-6 text-xs text-[#78716C]">
            No API diagnostics events logged yet. Run an analysis or aspect discovery query to log
            real server latency and token counts.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#F4F1EA] border-b border-[#E6E1D8] text-[#57534E] font-semibold">
                  <th className="py-2.5 px-6">Timestamp</th>
                  <th className="py-2.5 px-4">Operation</th>
                  <th className="py-2.5 px-4">Model</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Latency</th>
                  <th className="py-2.5 px-6 text-right">Tokens (In / Out)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE6] font-mono tabular-nums">
                {diag.recentLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-[#FAF8F5]">
                    <td className="py-2.5 px-6 text-[#78716C] whitespace-nowrap">
                      {new Date(log.timestamp).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-4 font-sans font-medium text-[#1C1917]">
                      {log.operation}
                    </td>
                    <td className="py-2.5 px-4 text-[#44403C]">{log.modelName}</td>
                    <td className="py-2.5 px-4 font-sans">
                      <span
                        className={
                          log.status === 'success'
                            ? 'text-[#236B4B] font-semibold'
                            : 'text-[#B43D25] font-semibold'
                        }
                      >
                        {log.status}
                      </span>
                      {log.errorMessage && (
                        <span className="block text-[11px] text-[#B43D25] truncate max-w-xs">
                          {log.errorMessage}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right text-[#1C1917]">{log.latencyMs} ms</td>
                    <td className="py-2.5 px-6 text-right text-[#44403C]">
                      {log.promptTokens ?? '--'} / {log.outputTokens ?? '--'}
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
