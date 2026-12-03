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
      <section className="bg-[#0D1322] border border-slate-800/90 rounded-xl p-10 text-center text-xs text-slate-400">
        Loading runtime and API diagnostics...
      </section>
    );
  }

  if (!diag) {
    return (
      <section className="bg-[#0D1322] border border-slate-800/90 rounded-xl p-10 text-center text-xs text-rose-300 space-y-3">
        <ShieldAlert className="w-6 h-6 mx-auto text-rose-400" aria-hidden="true" />
        <p>Unable to reach `/api/diagnostics` on the Express server.</p>
        <button
          type="button"
          onClick={loadDiagnostics}
          className="px-4 py-2 text-xs font-medium text-white bg-[#131B2E] hover:bg-slate-800 border border-slate-700 rounded-lg"
        >
          Retry
        </button>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      {/* Runtime & Provider Overview */}
      <section className="bg-[#0D1322] border border-slate-800/90 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-800/80">
          <div>
            <h2 className="font-display text-base font-semibold text-white">
              Model & System Diagnostics
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Live server-side runtime inventory, SQLite table counts, and Gemini API call logs
            </p>
          </div>
          <button
            type="button"
            onClick={loadDiagnostics}
            disabled={isLoading}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-200 bg-[#131B2E] hover:bg-slate-800 border border-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Refresh Telemetry</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          <div>
            <span className="text-slate-400 block">Active Backend Runtime</span>
            <span className="font-semibold text-white block mt-0.5">{diag.activeBackend}</span>
            <span className="font-mono text-slate-400">{diag.runtime}</span>
          </div>
          <div>
            <span className="text-slate-400 block">Primary NLP & Embeddings</span>
            <span className="font-semibold text-slate-100 block mt-0.5">{diag.providerName}</span>
            <span className="font-mono text-blue-300">{diag.embeddingModel}</span>
          </div>
          <div>
            <span className="text-slate-400 block">Credentials Status</span>
            <span
              className={`font-semibold block mt-0.5 ${
                diag.inferenceReady ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {diag.inferenceReady ? 'Server Inference Configured' : 'GEMINI_API_KEY Missing'}
            </span>
            <span className="text-slate-500">Keys never exposed to browser</span>
          </div>
          <div>
            <span className="text-slate-400 block">Storage Engine</span>
            <span className="font-semibold text-white block mt-0.5">{diag.storageEngine}</span>
            <span className="text-slate-400">.data/aspectiq.db</span>
          </div>
        </div>

        <div className="pt-4 border-t border-slate-800/80 space-y-2 text-xs text-slate-400">
          <p>
            <span className="font-semibold text-slate-200">Architecture Clarification:</span>{' '}
            {diag.secondaryPythonBackendNote}
          </p>
          <p>
            <span className="font-semibold text-slate-200">Calibration Policy:</span>{' '}
            {diag.calibrationPolicy}
          </p>
          <p>
            <span className="font-semibold text-slate-200">Privacy Notice:</span>{' '}
            {diag.privacyNotice}
          </p>
        </div>
      </section>

      {/* SQLite Counts + API Usage Metrics */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-5 bg-[#0D1322] border border-slate-800/90 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-800/80">
            <Database className="w-4 h-4 text-blue-400 shrink-0" aria-hidden="true" />
            <h3 className="font-display text-sm font-semibold text-white">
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
                className="flex items-center justify-between py-1.5 border-b border-slate-800/60 last:border-b-0"
              >
                <span className="text-slate-300">{label}</span>
                <span className="font-mono font-semibold text-white tabular-nums">{count}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="lg:col-span-7 bg-[#0D1322] border border-slate-800/90 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-800/80">
            <Activity className="w-4 h-4 text-violet-400 shrink-0" aria-hidden="true" />
            <h3 className="font-display text-sm font-semibold text-white">
              Upstream Inference Latency & Token Telemetry
            </h3>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs pb-2">
            <div>
              <span className="text-slate-400 block">Calls Logged</span>
              <span className="font-mono text-lg font-bold text-white tabular-nums">
                {diag.apiUsageSummary.totalCallsLogged}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block">Success / Failed</span>
              <span className="font-mono text-lg font-bold tabular-nums">
                <span className="text-emerald-400">{diag.apiUsageSummary.successfulCalls}</span>
                <span className="text-slate-500"> / </span>
                <span className="text-rose-400">{diag.apiUsageSummary.failedCalls}</span>
              </span>
            </div>
            <div>
              <span className="text-slate-400 block">Avg Latency</span>
              <span className="font-mono text-lg font-bold text-blue-300 tabular-nums">
                {diag.apiUsageSummary.avgLatencyMs !== null
                  ? `${diag.apiUsageSummary.avgLatencyMs} ms`
                  : '--'}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block">Prompt Tokens</span>
              <span className="font-mono font-semibold text-slate-200 tabular-nums">
                {diag.apiUsageSummary.totalPromptTokens.toLocaleString()}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block">Output Tokens</span>
              <span className="font-mono font-semibold text-slate-200 tabular-nums">
                {diag.apiUsageSummary.totalOutputTokens.toLocaleString()}
              </span>
            </div>
          </div>
        </section>
      </div>

      {/* Recent API Call Log */}
      <section className="bg-[#0D1322] border border-slate-800/90 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-800/80">
          <h3 className="font-display text-sm font-semibold text-white">
            Recent Server Call Diagnostics ({diag.recentLogs.length})
          </h3>
        </div>
        {diag.recentLogs.length === 0 ? (
          <div className="p-6 text-xs text-slate-400">
            No API diagnostics events logged yet. Run an analysis or aspect discovery query to log
            real server latency and token counts.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#131B2E] border-b border-slate-800 text-slate-400 font-medium">
                  <th className="py-2.5 px-6">Timestamp</th>
                  <th className="py-2.5 px-4">Operation</th>
                  <th className="py-2.5 px-4">Model</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Latency</th>
                  <th className="py-2.5 px-6 text-right">Tokens (In / Out)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 font-mono tabular-nums">
                {diag.recentLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2.5 px-6 text-slate-400 whitespace-nowrap">
                      {new Date(log.timestamp).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-4 font-sans text-slate-200">{log.operation}</td>
                    <td className="py-2.5 px-4 text-slate-300">{log.modelName}</td>
                    <td className="py-2.5 px-4 font-sans">
                      <span
                        className={
                          log.status === 'success' ? 'text-emerald-400 font-medium' : 'text-rose-400 font-medium'
                        }
                      >
                        {log.status}
                      </span>
                      {log.errorMessage && (
                        <span className="block text-[11px] text-rose-300 truncate max-w-xs">
                          {log.errorMessage}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right text-slate-200">{log.latencyMs} ms</td>
                    <td className="py-2.5 px-6 text-right text-slate-300">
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
