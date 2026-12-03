import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  Download,
  Edit3,
  GitMerge,
  Info,
  Layers,
  Loader2,
  Play,
  RotateCcw,
  Scissors,
  Trash2,
} from 'lucide-react';
import { OPTIONAL_BATCH_EXAMPLES } from '../../data/sampleDataset';
import {
  curateAspectClusterApi,
  fetchAspectDiscoveryRuns,
  fetchStoredBatchAnalytics,
  runAspectDiscoveryApi,
} from '../../services/modelAdapter';
import { exportAspectDiscoveryJson } from '../../services/reportExport';
import {
  AspectDiscoveryRun,
  BatchAnalysisResult,
  DashboardSection,
  DiscoveredAspectCluster,
  StoredBatchSummary,
} from '../../types/absa';

interface AspectDiscoveryViewProps {
  activeBatch: BatchAnalysisResult | null;
  onNavigate?: (section: DashboardSection) => void;
}

export function AspectDiscoveryView({ activeBatch }: AspectDiscoveryViewProps) {
  const [storedBatches, setStoredBatches] = useState<StoredBatchSummary[]>([]);
  const [runs, setRuns] = useState<AspectDiscoveryRun[]>([]);
  const [activeRun, setActiveRun] = useState<AspectDiscoveryRun | null>(null);
  const [selectedClusterId, setSelectedClusterId] = useState<string | null>(null);

  const [sourceMode, setSourceMode] = useState<'batch' | 'custom'>('batch');
  const [selectedBatchId, setSelectedBatchId] = useState<string>(activeBatch?.datasetId ?? '');
  const [customTexts, setCustomTexts] = useState<string>('');
  const [customDatasetName, setCustomDatasetName] = useState<string>('Custom Opinion Expressions');
  const [requestedK, setRequestedK] = useState<string>('');

  const [isLoading, setIsLoading] = useState(true);
  const [isDiscovering, setIsDiscovering] = useState(false);
  const [isCurating, setIsCurating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Cluster curation controls
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [mergeSourceId, setMergeSourceId] = useState<string>('');
  const [mergeTargetId, setMergeTargetId] = useState<string>('');

  const combinedBatches = useMemo(() => {
    const map = new Map<string, BatchAnalysisResult>();
    for (const b of storedBatches) {
      if (b.payload && Array.isArray(b.payload.results)) {
        map.set(b.batchId, b.payload);
      }
    }
    if (activeBatch) {
      map.set(activeBatch.datasetId, activeBatch);
    }
    return Array.from(map.values()).sort((a, b) => b.analyzedAt.localeCompare(a.analyzedAt));
  }, [storedBatches, activeBatch]);

  const loadInitial = useCallback(async () => {
    setIsLoading(true);
    try {
      const [batches, discoveryRuns] = await Promise.all([
        fetchStoredBatchAnalytics(),
        fetchAspectDiscoveryRuns(),
      ]);
      setStoredBatches(batches);
      setRuns(discoveryRuns);
      if (discoveryRuns.length > 0 && !activeRun) {
        setActiveRun(discoveryRuns[0]);
        setSelectedClusterId(discoveryRuns[0].clusters[0]?.clusterId ?? null);
      }
      if (!selectedBatchId && batches.length > 0) {
        setSelectedBatchId(batches[0].batchId);
      } else if (!selectedBatchId && activeBatch) {
        setSelectedBatchId(activeBatch.datasetId);
      }
      if (batches.length === 0 && !activeBatch) {
        setSourceMode('custom');
      }
    } finally {
      setIsLoading(false);
    }
  }, [activeBatch, activeRun, selectedBatchId]);

  useEffect(() => {
    loadInitial();
  }, [loadInitial]);

  useEffect(() => {
    if (activeBatch && !selectedBatchId) {
      setSelectedBatchId(activeBatch.datasetId);
      setSourceMode('batch');
    }
  }, [activeBatch, selectedBatchId]);

  const handleRunDiscovery = async () => {
    setErrorMsg(null);
    const parsedK = requestedK.trim() ? Number(requestedK) : undefined;
    if (parsedK !== undefined && (Number.isNaN(parsedK) || parsedK < 2 || parsedK > 12)) {
      setErrorMsg('Cluster count k must be between 2 and 12, or leave blank for auto silhouette selection.');
      return;
    }

    setIsDiscovering(true);
    try {
      let resp;
      if (sourceMode === 'batch') {
        if (!selectedBatchId) {
          setErrorMsg('Select an analyzed batch dataset or switch to Custom Texts.');
          return;
        }
        resp = await runAspectDiscoveryApi({
          batchId: selectedBatchId,
          requestedK: parsedK,
        });
      } else {
        const lines = customTexts
          .replace(/\r\n/g, '\n')
          .split('\n')
          .map((l) => l.trim())
          .filter((l) => l.length >= 3);
        if (lines.length < 3) {
          setErrorMsg('Enter at least 3 opinion expressions or statements (one per line).');
          return;
        }
        resp = await runAspectDiscoveryApi({
          datasetName: customDatasetName.trim() || 'Custom Opinion Expressions',
          texts: lines,
          requestedK: parsedK,
        });
      }

      if (!resp.ok || !resp.run) {
        setErrorMsg(resp.errorMessage ?? 'Adaptive aspect discovery failed.');
        return;
      }

      setRuns((prev) => [resp.run!, ...prev]);
      setActiveRun(resp.run);
      setSelectedClusterId(resp.run.clusters[0]?.clusterId ?? null);
    } finally {
      setIsDiscovering(false);
    }
  };

  const applyCuration = async (params: {
    action: 'rename' | 'reject' | 'restore' | 'merge' | 'split';
    clusterId: string;
    newName?: string;
    targetClusterId?: string;
  }) => {
    if (!activeRun) return;
    setErrorMsg(null);
    setIsCurating(true);
    try {
      const resp = await curateAspectClusterApi({
        runId: activeRun.runId,
        ...params,
      });
      if (!resp.ok || !resp.run) {
        setErrorMsg(resp.errorMessage ?? 'Failed to curate aspect cluster.');
        return;
      }
      setActiveRun(resp.run);
      setRuns((prev) => prev.map((r) => (r.runId === resp.run!.runId ? resp.run! : r)));
      setRenamingId(null);
      setRenameDraft('');
      setMergeSourceId('');
      setMergeTargetId('');
    } finally {
      setIsCurating(false);
    }
  };

  const activeClusters = useMemo(
    () => (activeRun ? activeRun.clusters.filter((c) => c.status !== 'merged') : []),
    [activeRun]
  );

  const selectedCluster: DiscoveredAspectCluster | null = useMemo(() => {
    if (!activeRun) return null;
    return (
      activeRun.clusters.find((c) => c.clusterId === selectedClusterId) ??
      activeRun.clusters[0] ??
      null
    );
  }, [activeRun, selectedClusterId]);

  const maxClusterSize = Math.max(1, ...activeClusters.map((c) => c.size));

  return (
    <div className="space-y-6">
      {/* Methodology & Controls */}
      <section className="bg-white border border-[#E6E1D8] rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(28,25,23,0.04)] space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 pb-4 border-b border-[#EFECE6]">
          <div className="space-y-1">
            <h2 className="font-display text-lg font-semibold text-[#1C1917]">
              Adaptive Aspect Discovery &amp; Human Curation
            </h2>
            <p className="text-xs sm:text-sm text-[#57534E] leading-relaxed max-w-3xl">
              Groups opinion spans and statements via embeddings and silhouette-tuned clustering,
              letting you rename, merge, split, or reject discovered themes.
            </p>
          </div>

          {activeRun && (
            <button
              type="button"
              onClick={() => exportAspectDiscoveryJson(activeRun)}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#44403C] bg-[#FAF8F5] hover:bg-[#F4F1EA] border border-[#E6E1D8] rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Export Discovery JSON</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
          <div className="lg:col-span-3 space-y-1.5">
            <span className="text-xs font-medium text-[#57534E] block">Input Source</span>
            <div className="flex items-center gap-1 p-1 bg-[#F4F1EA] border border-[#E6E1D8] rounded-lg">
              <button
                type="button"
                onClick={() => setSourceMode('batch')}
                className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  sourceMode === 'batch'
                    ? 'bg-white text-[#0F766E] shadow-[0_1px_2px_rgba(28,25,23,0.06)] font-semibold'
                    : 'text-[#57534E] hover:text-[#1C1917]'
                }`}
              >
                Persisted Batch
              </button>
              <button
                type="button"
                onClick={() => setSourceMode('custom')}
                className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  sourceMode === 'custom'
                    ? 'bg-white text-[#0F766E] shadow-[0_1px_2px_rgba(28,25,23,0.06)] font-semibold'
                    : 'text-[#57534E] hover:text-[#1C1917]'
                }`}
              >
                Custom Texts
              </button>
            </div>
          </div>

          {sourceMode === 'batch' ? (
            <div className="lg:col-span-5 space-y-1.5">
              <label htmlFor="discovery-batch-select" className="text-xs font-medium text-[#57534E] block">
                Analyzed Batch Dataset
              </label>
              <select
                id="discovery-batch-select"
                value={selectedBatchId}
                onChange={(e) => setSelectedBatchId(e.target.value)}
                className="w-full px-3 py-2 text-xs text-[#1C1917] bg-[#FAF8F5] border border-[#DED8CE] rounded-lg"
              >
                {combinedBatches.length === 0 ? (
                  <option value="">No persisted batches found</option>
                ) : (
                  combinedBatches.map((b) => (
                    <option key={b.datasetId} value={b.datasetId}>
                      {b.datasetName} ({b.totalStatementsAnalyzed} statements · {b.totalAspectsExtracted} aspects)
                    </option>
                  ))
                )}
              </select>
            </div>
          ) : (
            <div className="lg:col-span-5 space-y-1.5">
              <label htmlFor="discovery-dataset-name" className="text-xs font-medium text-[#57534E] block">
                Discovery Collection Label
              </label>
              <input
                id="discovery-dataset-name"
                type="text"
                value={customDatasetName}
                onChange={(e) => setCustomDatasetName(e.target.value)}
                placeholder="Collection name"
                className="w-full px-3 py-2 text-xs text-[#1C1917] bg-[#FAF8F5] border border-[#DED8CE] rounded-lg"
              />
            </div>
          )}

          <div className="lg:col-span-2 space-y-1.5">
            <label htmlFor="discovery-k" className="text-xs font-medium text-[#57534E] block">
              Clusters (k, optional)
            </label>
            <input
              id="discovery-k"
              type="number"
              min={2}
              max={12}
              value={requestedK}
              onChange={(e) => setRequestedK(e.target.value)}
              placeholder="Auto (silhouette)"
              className="w-full px-3 py-2 text-xs text-[#1C1917] bg-[#FAF8F5] border border-[#DED8CE] rounded-lg font-mono tabular-nums"
            />
          </div>

          <div className="lg:col-span-2 flex justify-end">
            <button
              type="button"
              disabled={isDiscovering}
              onClick={handleRunDiscovery}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 shadow-[0_1px_2px_rgba(15,118,110,0.2)]"
            >
              {isDiscovering ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Play className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>Discover Aspects</span>
            </button>
          </div>
        </div>

        {sourceMode === 'custom' && (
          <div className="space-y-2 pt-3 border-t border-[#EFECE6]">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="discovery-custom-texts" className="text-xs font-medium text-[#44403C]">
                Paste statements or aspect expressions (one per line, min 3)
              </label>
              <button
                type="button"
                onClick={() => setCustomTexts(OPTIONAL_BATCH_EXAMPLES.join('\n'))}
                className="text-xs font-medium text-[#0F766E] hover:text-[#115E59] transition-colors whitespace-nowrap"
              >
                Load unannotated example set
              </button>
            </div>
            <textarea
              id="discovery-custom-texts"
              rows={4}
              value={customTexts}
              onChange={(e) => setCustomTexts(e.target.value)}
              placeholder="My phone dies in two hours after a full charge.&#10;Camera captures sharp night portraits...&#10;Waiting forty minutes for support chat..."
              className="w-full p-3 text-xs text-[#1C1917] bg-[#FAF8F5] focus:bg-white border border-[#DED8CE] rounded-lg placeholder:text-[#8C867E]"
            />
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="p-3.5 bg-[#FDF1EE] border border-[#F4D0C8] rounded-xl text-xs text-[#9E3520] flex items-start gap-2.5"
          >
            <AlertCircle className="w-4 h-4 text-[#C84B31] mt-0.5 shrink-0" aria-hidden="true" />
            <p>{errorMsg}</p>
          </div>
        )}
      </section>

      {/* Saved Runs Selector */}
      {runs.length > 0 && (
        <section className="bg-white border border-[#E6E1D8] rounded-xl px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-[0_1px_2px_rgba(28,25,23,0.03)]">
          <div className="text-xs text-[#57534E]">
            <span className="font-semibold text-[#1C1917]">Saved Discovery Runs ({runs.length})</span>
            {activeRun && (
              <span>
                {' '}· Active: <span className="text-[#1C1917] font-medium">{activeRun.datasetName}</span> ·{' '}
                <span className="font-mono tabular-nums">k = {activeRun.kSelected}</span> ·{' '}
                Silhouette:{' '}
                <span className="font-mono tabular-nums text-[#0F766E] font-medium">
                  {activeRun.meanSilhouetteScore !== null ? activeRun.meanSilhouetteScore.toFixed(3) : 'N/A'}
                </span>
              </span>
            )}
          </div>
          <select
            aria-label="Select saved discovery run"
            value={activeRun?.runId ?? ''}
            onChange={(e) => {
              const found = runs.find((r) => r.runId === e.target.value) ?? null;
              setActiveRun(found);
              setSelectedClusterId(found?.clusters[0]?.clusterId ?? null);
            }}
            className="px-3 py-1.5 text-xs text-[#1C1917] bg-[#FAF8F5] border border-[#DED8CE] rounded-lg"
          >
            {runs.map((r) => (
              <option key={r.runId} value={r.runId}>
                {r.datasetName} · k={r.kSelected} ({r.totalExpressionsClustered} items) ·{' '}
                {new Date(r.createdAt).toLocaleDateString()}
              </option>
            ))}
          </select>
        </section>
      )}

      {isLoading ? (
        <section className="bg-white border border-[#E6E1D8] rounded-xl p-10 text-center text-xs text-[#78716C]">
          Loading saved discovery runs and batches...
        </section>
      ) : !activeRun ? (
        <section className="bg-white border border-[#E6E1D8] rounded-xl p-12 text-center space-y-3 shadow-[0_1px_2px_rgba(28,25,23,0.03)]">
          <div className="w-11 h-11 rounded-xl bg-[#F3F0FA] border border-[#DDD6F0] flex items-center justify-center mx-auto">
            <Layers className="w-5 h-5 text-[#5D4A96]" aria-hidden="true" />
          </div>
          <h3 className="font-display text-lg font-semibold text-[#1C1917]">
            No Aspect Discovery Runs Yet
          </h3>
          <p className="text-xs text-[#78716C] max-w-md mx-auto leading-relaxed">
            Run Adaptive Aspect Discovery on a processed batch dataset or custom statements above to
            uncover emergent latent themes without fixed category labels.
          </p>
        </section>
      ) : (
        <div className="space-y-6 animate-enter">
          {/* Methodology Summary & Merge Bar */}
          <section className="bg-white border border-[#E6E1D8] rounded-xl p-5 space-y-4 shadow-[0_1px_2px_rgba(28,25,23,0.03)]">
            <div className="flex items-start gap-2.5 text-xs text-[#44403C]">
              <Info className="w-4 h-4 text-[#0F766E] mt-0.5 shrink-0" aria-hidden="true" />
              <p className="leading-relaxed">{activeRun.methodologyExplanation}</p>
            </div>

            {activeClusters.filter((c) => c.status === 'active').length >= 2 && (
              <div className="pt-3 border-t border-[#EFECE6] flex flex-wrap items-center gap-3 text-xs">
                <span className="font-medium text-[#44403C] inline-flex items-center gap-1.5">
                  <GitMerge className="w-3.5 h-3.5 text-[#5D4A96]" aria-hidden="true" />
                  Merge Clusters:
                </span>
                <select
                  aria-label="Merge source cluster"
                  value={mergeSourceId}
                  onChange={(e) => setMergeSourceId(e.target.value)}
                  className="px-2.5 py-1.5 text-[#1C1917] bg-[#FAF8F5] border border-[#DED8CE] rounded-lg"
                >
                  <option value="">Source cluster...</option>
                  {activeClusters
                    .filter((c) => c.status === 'active')
                    .map((c) => (
                      <option key={c.clusterId} value={c.clusterId}>
                        {c.aspectName} ({c.size})
                      </option>
                    ))}
                </select>
                <span className="text-[#78716C]">into</span>
                <select
                  aria-label="Merge target cluster"
                  value={mergeTargetId}
                  onChange={(e) => setMergeTargetId(e.target.value)}
                  className="px-2.5 py-1.5 text-[#1C1917] bg-[#FAF8F5] border border-[#DED8CE] rounded-lg"
                >
                  <option value="">Target cluster...</option>
                  {activeClusters
                    .filter((c) => c.status === 'active' && c.clusterId !== mergeSourceId)
                    .map((c) => (
                      <option key={c.clusterId} value={c.clusterId}>
                        {c.aspectName} ({c.size})
                      </option>
                    ))}
                </select>
                <button
                  type="button"
                  disabled={isCurating || !mergeSourceId || !mergeTargetId}
                  onClick={() =>
                    applyCuration({
                      action: 'merge',
                      clusterId: mergeSourceId,
                      targetClusterId: mergeTargetId,
                    })
                  }
                  className="px-3.5 py-1.5 font-semibold text-white bg-[#6D59A8] hover:bg-[#5D4A96] disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap"
                >
                  Merge
                </button>
              </div>
            )}
          </section>

          {/* Two-column Clusters Visualization + Member Inspector */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-6 bg-white border border-[#E6E1D8] rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(28,25,23,0.04)] space-y-4">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#EFECE6]">
                <h3 className="font-display text-base font-semibold text-[#1C1917]">
                  Discovered Aspect Clusters ({activeClusters.length})
                </h3>
                <span className="text-xs font-mono text-[#78716C] tabular-nums">
                  {activeRun.totalExpressionsClustered} spans
                </span>
              </div>

              <div className="space-y-3">
                {activeClusters.map((cluster) => {
                  const isSelected = selectedCluster?.clusterId === cluster.clusterId;
                  const isRejected = cluster.status === 'rejected';
                  const pos = cluster.sentimentDistribution.Positive ?? 0;
                  const neg = cluster.sentimentDistribution.Negative ?? 0;
                  const neu = (cluster.sentimentDistribution.Neutral ?? 0) + (cluster.sentimentDistribution.Mixed ?? 0);
                  const total = Math.max(1, cluster.size);
                  const barScale = (cluster.size / maxClusterSize) * 100;

                  return (
                    <div
                      key={cluster.clusterId}
                      onClick={() => setSelectedClusterId(cluster.clusterId)}
                      className={`p-3.5 rounded-xl border cursor-pointer transition-colors space-y-2.5 ${
                        isSelected
                          ? 'bg-[#EEF6F5] border-[#0F766E]/45'
                          : 'bg-[#FAF8F5] border-[#E6E1D8] hover:border-[#C7C0B5]'
                      } ${isRejected ? 'opacity-60' : ''}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          {renamingId === cluster.clusterId ? (
                            <div
                              className="flex items-center gap-2"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <input
                                type="text"
                                value={renameDraft}
                                onChange={(e) => setRenameDraft(e.target.value)}
                                className="flex-1 px-2.5 py-1 text-xs text-[#1C1917] bg-white border border-[#0F766E] rounded"
                                aria-label="New cluster name"
                              />
                              <button
                                type="button"
                                disabled={isCurating || !renameDraft.trim()}
                                onClick={() =>
                                  applyCuration({
                                    action: 'rename',
                                    clusterId: cluster.clusterId,
                                    newName: renameDraft.trim(),
                                  })
                                }
                                className="p-1.5 text-[#236B4B] hover:bg-[#EBF5EF] rounded"
                                title="Save name"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <p className="text-sm font-semibold text-[#1C1917] truncate">
                              {cluster.aspectName}
                            </p>
                          )}
                          <p className="text-xs text-[#57534E] tabular-nums mt-0.5">
                            <span>{cluster.size} members</span>
                            <span aria-hidden="true"> · </span>
                            <span>Cohesion {cluster.cohesionScore.toFixed(2)}</span>
                            <span aria-hidden="true"> · </span>
                            <span className={isRejected ? 'text-[#B43D25] font-medium' : 'text-[#236B4B] font-medium'}>
                              {isRejected ? 'Rejected' : 'Active'}
                            </span>
                          </p>
                        </div>

                        <div
                          className="flex items-center gap-1 shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            disabled={isCurating}
                            onClick={() => {
                              setRenamingId(cluster.clusterId);
                              setRenameDraft(cluster.aspectName);
                            }}
                            className="p-1.5 text-[#78716C] hover:text-[#1C1917] rounded hover:bg-[#EAE5DC]"
                            title="Rename cluster"
                            aria-label={`Rename ${cluster.aspectName}`}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          {cluster.size >= 4 && !isRejected && (
                            <button
                              type="button"
                              disabled={isCurating}
                              onClick={() =>
                                applyCuration({ action: 'split', clusterId: cluster.clusterId })
                              }
                              className="p-1.5 text-[#78716C] hover:text-[#0F766E] rounded hover:bg-[#EAE5DC]"
                              title="Split cluster into two sub-themes"
                              aria-label={`Split ${cluster.aspectName}`}
                            >
                              <Scissors className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={isCurating}
                            onClick={() =>
                              applyCuration({
                                action: isRejected ? 'restore' : 'reject',
                                clusterId: cluster.clusterId,
                              })
                            }
                            className={`p-1.5 rounded hover:bg-[#EAE5DC] ${
                              isRejected
                                ? 'text-[#236B4B]'
                                : 'text-[#78716C] hover:text-[#B43D25]'
                            }`}
                            title={isRejected ? 'Restore cluster' : 'Reject cluster'}
                            aria-label={isRejected ? `Restore ${cluster.aspectName}` : `Reject ${cluster.aspectName}`}
                          >
                            {isRejected ? (
                              <RotateCcw className="w-3.5 h-3.5" />
                            ) : (
                              <Trash2 className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </div>

                      <div className="h-2 bg-[#EAE5DC] rounded-full overflow-hidden">
                        <div className="h-full flex" style={{ width: `${barScale}%` }}>
                          {pos > 0 && (
                            <div
                              className="h-full bg-[#2E7D5B]"
                              style={{ width: `${(pos / total) * 100}%` }}
                            />
                          )}
                          {neu > 0 && (
                            <div
                              className="h-full bg-[#A8A29E]"
                              style={{ width: `${(neu / total) * 100}%` }}
                            />
                          )}
                          {neg > 0 && (
                            <div
                              className="h-full bg-[#C84B31]"
                              style={{ width: `${(neg / total) * 100}%` }}
                            />
                          )}
                        </div>
                      </div>

                      <p className="text-[11px] text-[#78716C] truncate">
                        Keywords: {cluster.representativePhrases.join(' · ') || 'None'}
                      </p>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Selected Cluster Member Evidence Inspector */}
            <section className="lg:col-span-6 bg-white border border-[#E6E1D8] rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(28,25,23,0.04)] space-y-4">
              {selectedCluster ? (
                <>
                  <div className="pb-3 border-b border-[#EFECE6] flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs text-[#78716C]">
                        Cluster ID {selectedCluster.clusterId} · Cosine Cohesion{' '}
                        <span className="font-mono tabular-nums text-[#1C1917] font-medium">
                          {selectedCluster.cohesionScore.toFixed(3)}
                        </span>
                      </p>
                      <h3 className="font-display text-base font-semibold text-[#1C1917] mt-0.5">
                        {selectedCluster.aspectName}
                      </h3>
                    </div>
                    <span className="text-xs font-mono text-[#57534E] tabular-nums whitespace-nowrap">
                      +{selectedCluster.sentimentDistribution.Positive ?? 0} / ~
                      {(selectedCluster.sentimentDistribution.Neutral ?? 0) +
                        (selectedCluster.sentimentDistribution.Mixed ?? 0)}{' '}
                      / -{selectedCluster.sentimentDistribution.Negative ?? 0}
                    </span>
                  </div>

                  <div className="space-y-3 max-h-[540px] overflow-y-auto pr-1">
                    {selectedCluster.members.map((m) => (
                      <div
                        key={m.memberId}
                        className="py-3 border-b border-[#EFECE6] last:border-b-0 space-y-1.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2 text-[#78716C]">
                          <span className="font-mono text-[#44403C]">
                            {m.statementId} ·{' '}
                            <span
                              className={
                                m.sentiment === 'Positive'
                                  ? 'text-[#236B4B] font-semibold'
                                  : m.sentiment === 'Negative'
                                  ? 'text-[#B43D25] font-semibold'
                                  : 'text-[#57534E] font-medium'
                              }
                            >
                              {m.sentiment}
                            </span>
                          </span>
                          <span className="font-mono tabular-nums">
                            cos = {m.similarityToCentroid.toFixed(3)}
                          </span>
                        </div>
                        <p className="font-semibold text-[#0F766E]">"{m.expression}"</p>
                        <p className="text-[#44403C] leading-relaxed">{m.originalText}</p>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <p className="text-xs text-[#78716C]">Select a cluster to inspect grouped expressions.</p>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
