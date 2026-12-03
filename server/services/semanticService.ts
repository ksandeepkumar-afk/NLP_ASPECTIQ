/**
 * AspectIQ 3.0 — Semantic Search, Topic Discovery & Adaptive Aspect Discovery Service
 * Uses @google/genai gemini-embedding-2 embeddings + cosine similarity + silhouette-adaptive
 * cosine k-means clustering + LLM theme naming + cluster curation (rename/merge/split/reject).
 */

import { Type } from '@google/genai';
import { historyDb } from '../storage/database.ts';
import { defaultStatementProvider } from './geminiNlpProvider.ts';
import type { AspectSentiment, OverallSentiment } from './inferenceProvider.ts';

const EMBEDDING_MODEL = 'gemini-embedding-2';

export interface SemanticDocumentInput {
  statementId: string;
  text: string;
  overallSentiment: OverallSentiment;
}

export interface SemanticSearchMatch {
  statementId: string;
  text: string;
  overallSentiment: OverallSentiment;
  similarityScore: number;
}

export interface TopicClusterResult {
  clusterId: string;
  approximateLabel: string;
  statementCount: number;
  representativeExamples: Array<{
    statementId: string;
    text: string;
    overallSentiment: OverallSentiment;
  }>;
  sentimentDistribution: Record<OverallSentiment, number>;
  disclaimer: string;
}

export interface DiscoveryExpressionInput {
  statementId: string;
  expression: string;
  originalText: string;
  sentiment: AspectSentiment | OverallSentiment;
}

export interface AspectClusterMember {
  memberId: string;
  statementId: string;
  expression: string;
  originalText: string;
  sentiment: AspectSentiment | OverallSentiment;
  similarityToCentroid: number;
}

export interface DiscoveredAspectCluster {
  clusterId: string;
  aspectName: string;
  status: 'active' | 'rejected' | 'merged';
  size: number;
  cohesionScore: number;
  representativePhrases: string[];
  sentimentDistribution: Record<'Positive' | 'Negative' | 'Neutral' | 'Mixed', number>;
  members: AspectClusterMember[];
}

export interface AspectDiscoveryRun {
  runId: string;
  createdAt: string;
  datasetName: string;
  embeddingModel: string;
  totalExpressionsClustered: number;
  kSelected: number;
  meanSilhouetteScore: number | null;
  methodologyExplanation: string;
  clusters: DiscoveredAspectCluster[];
}

function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

function normalizeVector(v: number[]): number[] {
  let norm = 0;
  for (let i = 0; i < v.length; i += 1) {
    norm += v[i] * v[i];
  }
  const denom = Math.sqrt(norm);
  if (denom === 0) return v;
  return v.map((val) => val / denom);
}

async function embedTexts(texts: string[], operationLabel = 'embed_texts'): Promise<number[][]> {
  const ai = defaultStatementProvider.getClient();
  const vectors: number[][] = new Array(texts.length);
  const CONCURRENCY = 8;
  const started = performance.now();

  try {
    for (let i = 0; i < texts.length; i += CONCURRENCY) {
      const slice = texts.slice(i, i + CONCURRENCY);
      const sliceVectors = await Promise.all(
        slice.map(async (text) => {
          const result = await ai.models.embedContent({
            model: EMBEDDING_MODEL,
            contents: text,
          });
          const values = result.embeddings?.[0]?.values ?? [];
          if (values.length === 0) {
            throw new Error('Embedding model returned an empty vector.');
          }
          return normalizeVector(values);
        })
      );
      for (let j = 0; j < sliceVectors.length; j += 1) {
        vectors[i + j] = sliceVectors[j];
      }
    }

    try {
      historyDb.logApiDiagnostic({
        operation: `${operationLabel}(${texts.length})`,
        modelName: EMBEDDING_MODEL,
        status: 'success',
        latencyMs: performance.now() - started,
        promptTokens: null,
        outputTokens: null,
        errorMessage: null,
      });
    } catch {
      // ignore diagnostics write failure
    }

    return vectors;
  } catch (err) {
    try {
      historyDb.logApiDiagnostic({
        operation: `${operationLabel}(${texts.length})`,
        modelName: EMBEDDING_MODEL,
        status: 'error',
        latencyMs: performance.now() - started,
        promptTokens: null,
        outputTokens: null,
        errorMessage: err instanceof Error ? err.message.slice(0, 300) : 'Embedding failed',
      });
    } catch {
      // ignore
    }
    throw err;
  }
}

function runCosineKMeans(
  vectors: number[][],
  k: number
): { assignments: number[]; centroids: number[][]; silhouette: number | null } {
  const n = vectors.length;
  const dim = vectors[0]?.length ?? 0;
  if (n === 0 || dim === 0 || k <= 0) {
    return { assignments: [], centroids: [], silhouette: null };
  }

  // Farthest-first deterministic seeding over unit vectors for better separation
  const centroids: number[][] = [[...vectors[0]]];
  while (centroids.length < k) {
    let bestIdx = 0;
    let lowestMaxSim = Infinity;
    for (let i = 0; i < n; i += 1) {
      let maxSim = -Infinity;
      for (const c of centroids) {
        const s = cosineSimilarity(vectors[i], c);
        if (s > maxSim) maxSim = s;
      }
      if (maxSim < lowestMaxSim) {
        lowestMaxSim = maxSim;
        bestIdx = i;
      }
    }
    centroids.push([...vectors[bestIdx]]);
  }

  const assignments = new Array<number>(n).fill(0);
  for (let iter = 0; iter < 15; iter += 1) {
    let changed = false;
    for (let i = 0; i < n; i += 1) {
      let bestCluster = 0;
      let bestSim = -Infinity;
      for (let c = 0; c < k; c += 1) {
        const sim = cosineSimilarity(vectors[i], centroids[c]);
        if (sim > bestSim) {
          bestSim = sim;
          bestCluster = c;
        }
      }
      if (assignments[i] !== bestCluster) {
        assignments[i] = bestCluster;
        changed = true;
      }
    }
    if (!changed && iter > 0) break;

    for (let c = 0; c < k; c += 1) {
      const sum = new Array<number>(dim).fill(0);
      let count = 0;
      for (let i = 0; i < n; i += 1) {
        if (assignments[i] === c) {
          count += 1;
          for (let d = 0; d < dim; d += 1) {
            sum[d] += vectors[i][d] ?? 0;
          }
        }
      }
      if (count > 0) {
        centroids[c] = normalizeVector(sum);
      }
    }
  }

  // Compute cosine-distance silhouette score when k >= 2 and n > k
  let silhouette: number | null = null;
  const activeClusters = new Set(assignments);
  if (activeClusters.size >= 2 && n > activeClusters.size) {
    let silSum = 0;
    let validCount = 0;
    for (let i = 0; i < n; i += 1) {
      const ownCluster = assignments[i];
      let ownDistSum = 0;
      let ownCount = 0;
      const otherDistSums = new Map<number, { sum: number; count: number }>();

      for (let j = 0; j < n; j += 1) {
        if (i === j) continue;
        const dist = 1 - cosineSimilarity(vectors[i], vectors[j]);
        const cJ = assignments[j];
        if (cJ === ownCluster) {
          ownDistSum += dist;
          ownCount += 1;
        } else {
          const entry = otherDistSums.get(cJ) ?? { sum: 0, count: 0 };
          entry.sum += dist;
          entry.count += 1;
          otherDistSums.set(cJ, entry);
        }
      }

      if (ownCount === 0 || otherDistSums.size === 0) continue;
      const a = ownDistSum / ownCount;
      let b = Infinity;
      for (const entry of otherDistSums.values()) {
        const avg = entry.sum / entry.count;
        if (avg < b) b = avg;
      }
      const denom = Math.max(a, b);
      if (denom > 0) {
        silSum += (b - a) / denom;
        validCount += 1;
      }
    }
    if (validCount > 0) {
      silhouette = Number((silSum / validCount).toFixed(3));
    }
  }

  return { assignments, centroids, silhouette };
}

export async function runSemanticSearch(params: {
  query: string;
  documents: SemanticDocumentInput[];
  topK?: number;
}): Promise<{
  query: string;
  embeddingModel: string;
  matches: SemanticSearchMatch[];
}> {
  const docs = params.documents.slice(0, 200);
  if (docs.length === 0) {
    return { query: params.query, embeddingModel: EMBEDDING_MODEL, matches: [] };
  }

  const allVectors = await embedTexts([params.query, ...docs.map((d) => d.text)], 'semantic_search');
  const queryVec = allVectors[0] ?? [];
  const docVecs = allVectors.slice(1);

  const scored: SemanticSearchMatch[] = docs.map((doc, idx) => ({
    statementId: doc.statementId,
    text: doc.text,
    overallSentiment: doc.overallSentiment,
    similarityScore: Number(cosineSimilarity(queryVec, docVecs[idx] ?? []).toFixed(4)),
  }));

  scored.sort((a, b) => b.similarityScore - a.similarityScore);
  const topK = Math.max(1, Math.min(params.topK ?? 10, scored.length));

  return {
    query: params.query,
    embeddingModel: EMBEDDING_MODEL,
    matches: scored.slice(0, topK),
  };
}

export async function runTopicClustering(params: {
  documents: SemanticDocumentInput[];
}): Promise<{
  embeddingModel: string;
  clusters: TopicClusterResult[];
}> {
  const docs = params.documents.slice(0, 150);
  if (docs.length === 0) {
    return { embeddingModel: EMBEDDING_MODEL, clusters: [] };
  }

  const vectors = await embedTexts(docs.map((d) => d.text), 'topic_clustering');
  const k = Math.min(Math.max(2, Math.round(Math.sqrt(docs.length / 2))), 6, docs.length);
  const { assignments, centroids } = runCosineKMeans(vectors, k);

  const grouped = new Map<number, Array<{ doc: SemanticDocumentInput; simToCentroid: number }>>();
  for (let i = 0; i < docs.length; i += 1) {
    const c = assignments[i];
    const list = grouped.get(c) ?? [];
    list.push({
      doc: docs[i],
      simToCentroid: cosineSimilarity(vectors[i], centroids[c] ?? []),
    });
    grouped.set(c, list);
  }

  const nonEmptyClusters = Array.from(grouped.entries())
    .map(([clusterIdx, items]) => {
      items.sort((a, b) => b.simToCentroid - a.simToCentroid);
      const counts: Record<OverallSentiment, number> = {
        Positive: 0,
        Negative: 0,
        Neutral: 0,
        Mixed: 0,
      };
      for (const item of items) {
        counts[item.doc.overallSentiment] += 1;
      }
      return { clusterIdx, items, counts };
    })
    .sort((a, b) => b.items.length - a.items.length);

  const ai = defaultStatementProvider.getClient();
  const labelInput = nonEmptyClusters.map((c, idx) => ({
    clusterId: `TOPIC-${idx + 1}`,
    samples: c.items.slice(0, 4).map((x) => x.doc.text),
  }));

  const labelMap = new Map<string, string>();
  try {
    const resp = await ai.models.generateContent({
      model: defaultStatementProvider.getModelName(),
      contents: [
        'Provide a concise 2-5 word approximate topic label for each cluster of statements.',
        JSON.stringify(labelInput),
      ].join('\n\n'),
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            required: ['clusterId', 'label'],
            properties: {
              clusterId: { type: Type.STRING },
              label: { type: Type.STRING },
            },
          },
        },
      },
    });
    const parsedLabels = JSON.parse((resp.text ?? '[]').trim()) as Array<{
      clusterId?: string;
      label?: string;
    }>;
    for (const item of parsedLabels) {
      if (item.clusterId && item.label) {
        labelMap.set(item.clusterId, item.label.trim());
      }
    }
  } catch {
    // Fallback to generic numbered cluster label if labeling fails
  }

  const clusters: TopicClusterResult[] = nonEmptyClusters.map((c, idx) => {
    const clusterId = `TOPIC-${idx + 1}`;
    return {
      clusterId,
      approximateLabel: labelMap.get(clusterId) ?? `Topic Cluster ${idx + 1}`,
      statementCount: c.items.length,
      representativeExamples: c.items.slice(0, 3).map((x) => ({
        statementId: x.doc.statementId,
        text: x.doc.text,
        overallSentiment: x.doc.overallSentiment,
      })),
      sentimentDistribution: c.counts,
      disclaimer:
        'Approximate cluster label inferred from embedding proximity; clusters are exploratory groupings rather than verified ground truth.',
    };
  });

  return {
    embeddingModel: EMBEDDING_MODEL,
    clusters,
  };
}

/**
 * AspectIQ 3.0 — Adaptive Aspect Discovery
 * Clusters opinion expressions/sentences via gemini-embedding-2 + silhouette-selected
 * cosine k-means, discovers recurring aspect themes without hardcoded categories,
 * and persists clusters for interactive human curation (rename, merge, split, reject).
 */
export async function discoverAspectClusters(params: {
  datasetName: string;
  items: DiscoveryExpressionInput[];
  requestedK?: number;
}): Promise<AspectDiscoveryRun> {
  const cleanItems = params.items
    .filter((it) => it.expression.trim().length >= 2)
    .slice(0, 180);

  if (cleanItems.length < 3) {
    throw new Error('At least 3 opinion expressions or statements are required for aspect discovery.');
  }

  const vectors = await embedTexts(
    cleanItems.map((it) => it.expression),
    'aspect_discovery'
  );

  // Adaptive k selection via cosine silhouette score when requestedK is not fixed
  let bestResult = runCosineKMeans(vectors, 2);
  let bestK = 2;

  if (typeof params.requestedK === 'number' && params.requestedK >= 2) {
    bestK = Math.min(params.requestedK, cleanItems.length);
    bestResult = runCosineKMeans(vectors, bestK);
  } else {
    const minK = 2;
    const maxK = Math.min(8, Math.max(2, Math.floor(cleanItems.length / 2)));
    let bestSil = -Infinity;
    for (let k = minK; k <= maxK; k += 1) {
      const candidate = runCosineKMeans(vectors, k);
      const score = candidate.silhouette ?? -0.5;
      if (score > bestSil) {
        bestSil = score;
        bestResult = candidate;
        bestK = k;
      }
    }
  }

  const grouped = new Map<number, AspectClusterMember[]>();
  for (let i = 0; i < cleanItems.length; i += 1) {
    const c = bestResult.assignments[i] ?? 0;
    const sim = Number(cosineSimilarity(vectors[i], bestResult.centroids[c] ?? []).toFixed(4));
    const list = grouped.get(c) ?? [];
    list.push({
      memberId: `MEM-${i + 1}`,
      statementId: cleanItems[i].statementId,
      expression: cleanItems[i].expression,
      originalText: cleanItems[i].originalText,
      sentiment: cleanItems[i].sentiment,
      similarityToCentroid: sim,
    });
    grouped.set(c, list);
  }

  const orderedGroups = Array.from(grouped.values())
    .map((members) => {
      members.sort((a, b) => b.similarityToCentroid - a.similarityToCentroid);
      const cohesion =
        members.reduce((acc, m) => acc + m.similarityToCentroid, 0) / Math.max(1, members.length);
      const dist = { Positive: 0, Negative: 0, Neutral: 0, Mixed: 0 };
      for (const m of members) {
        if (m.sentiment in dist) {
          dist[m.sentiment as keyof typeof dist] += 1;
        } else {
          dist.Neutral += 1;
        }
      }
      return {
        members,
        cohesionScore: Number(cohesion.toFixed(3)),
        sentimentDistribution: dist,
      };
    })
    .sort((a, b) => b.members.length - a.members.length);

  // Infer domain-agnostic aspect theme names from representative expressions
  const ai = defaultStatementProvider.getClient();
  const labelPayload = orderedGroups.map((grp, idx) => ({
    clusterId: `ASP-CL-${idx + 1}`,
    expressions: grp.members.slice(0, 5).map((m) => m.expression),
  }));

  const nameMap = new Map<string, string>();
  try {
    const resp = await ai.models.generateContent({
      model: defaultStatementProvider.getModelName(),
      contents: [
        'Infer a concise, domain-agnostic 1-4 word aspect theme name (e.g. "Thermal Performance", "Battery Endurance", "Delivery Speed", "Pricing Transparency") describing what the grouped expressions evaluate.',
        JSON.stringify(labelPayload),
      ].join('\n\n'),
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            required: ['clusterId', 'aspectName'],
            properties: {
              clusterId: { type: Type.STRING },
              aspectName: { type: Type.STRING },
            },
          },
        },
      },
    });
    const parsed = JSON.parse((resp.text ?? '[]').trim()) as Array<{
      clusterId?: string;
      aspectName?: string;
    }>;
    for (const row of parsed) {
      if (row.clusterId && row.aspectName) {
        nameMap.set(row.clusterId, row.aspectName.trim());
      }
    }
  } catch {
    // Keep numbered fallback if naming fails; clustering itself already succeeded
  }

  const clusters: DiscoveredAspectCluster[] = orderedGroups.map((grp, idx) => {
    const clusterId = `ASP-CL-${idx + 1}`;
    return {
      clusterId,
      aspectName: nameMap.get(clusterId) ?? `Discovered Theme ${idx + 1}`,
      status: 'active',
      size: grp.members.length,
      cohesionScore: grp.cohesionScore,
      representativePhrases: Array.from(new Set(grp.members.slice(0, 4).map((m) => m.expression))),
      sentimentDistribution: grp.sentimentDistribution,
      members: grp.members,
    };
  });

  const run: AspectDiscoveryRun = {
    runId: `DISC-${Date.now()}`,
    createdAt: new Date().toISOString(),
    datasetName: params.datasetName,
    embeddingModel: EMBEDDING_MODEL,
    totalExpressionsClustered: cleanItems.length,
    kSelected: clusters.length,
    meanSilhouetteScore: bestResult.silhouette,
    methodologyExplanation: `Generated L2-normalized dense embeddings with ${EMBEDDING_MODEL} for ${cleanItems.length} opinion expressions, then ran farthest-first seeded cosine k-means clustering. Selected k=${clusters.length} clusters${
      bestResult.silhouette !== null
        ? ` by maximizing mean cosine silhouette score (${bestResult.silhouette})`
        : ''
    }. Theme names were synthesized from the top centroid-aligned expressions without hardcoded domain taxonomies.`,
    clusters,
  };

  historyDb.saveAspectDiscoveryRun(run);
  return run;
}

function recomputeClusterStats(members: AspectClusterMember[]): {
  size: number;
  representativePhrases: string[];
  sentimentDistribution: Record<'Positive' | 'Negative' | 'Neutral' | 'Mixed', number>;
} {
  const dist = { Positive: 0, Negative: 0, Neutral: 0, Mixed: 0 };
  for (const m of members) {
    if (m.sentiment in dist) dist[m.sentiment as keyof typeof dist] += 1;
    else dist.Neutral += 1;
  }
  const sorted = [...members].sort((a, b) => b.similarityToCentroid - a.similarityToCentroid);
  return {
    size: members.length,
    representativePhrases: Array.from(new Set(sorted.slice(0, 4).map((m) => m.expression))),
    sentimentDistribution: dist,
  };
}

export async function curateAspectCluster(params: {
  runId: string;
  action: 'rename' | 'reject' | 'restore' | 'merge' | 'split';
  clusterId: string;
  newName?: string;
  targetClusterId?: string;
}): Promise<AspectDiscoveryRun> {
  const run = historyDb.getAspectDiscoveryRun<AspectDiscoveryRun>(params.runId);
  if (!run) {
    throw new Error('Aspect discovery run not found.');
  }

  const clusters = [...run.clusters];
  const idx = clusters.findIndex((c) => c.clusterId === params.clusterId);
  if (idx === -1) {
    throw new Error(`Cluster ${params.clusterId} not found.`);
  }

  if (params.action === 'rename') {
    const clean = params.newName?.trim();
    if (!clean || clean.length < 2) {
      throw new Error('Cluster name must be at least 2 characters.');
    }
    clusters[idx] = { ...clusters[idx], aspectName: clean };
  } else if (params.action === 'reject') {
    clusters[idx] = { ...clusters[idx], status: 'rejected' };
  } else if (params.action === 'restore') {
    clusters[idx] = { ...clusters[idx], status: 'active' };
  } else if (params.action === 'merge') {
    if (!params.targetClusterId || params.targetClusterId === params.clusterId) {
      throw new Error('Select a different target cluster to merge into.');
    }
    const targetIdx = clusters.findIndex((c) => c.clusterId === params.targetClusterId);
    if (targetIdx === -1) {
      throw new Error('Target cluster not found.');
    }
    const combinedMembers = [...clusters[targetIdx].members, ...clusters[idx].members];
    const stats = recomputeClusterStats(combinedMembers);
    const avgCohesion =
      (clusters[targetIdx].cohesionScore * clusters[targetIdx].size +
        clusters[idx].cohesionScore * clusters[idx].size) /
      Math.max(1, combinedMembers.length);

    clusters[targetIdx] = {
      ...clusters[targetIdx],
      ...stats,
      cohesionScore: Number(avgCohesion.toFixed(3)),
      members: combinedMembers,
    };
    clusters[idx] = { ...clusters[idx], status: 'merged' };
  } else if (params.action === 'split') {
    const source = clusters[idx];
    if (source.members.length < 2) {
      throw new Error('Cluster must contain at least 2 members to split.');
    }

    let leftMembers: AspectClusterMember[] = [];
    let rightMembers: AspectClusterMember[] = [];

    if (defaultStatementProvider.isAvailable()) {
      const vecs = await embedTexts(
        source.members.map((m) => m.expression),
        'aspect_cluster_split'
      );
      const splitRes = runCosineKMeans(vecs, 2);
      source.members.forEach((m, mIdx) => {
        if (splitRes.assignments[mIdx] === 0) leftMembers.push(m);
        else rightMembers.push(m);
      });
    }

    // Fallback deterministic bisect if k-means put all items in one bucket
    if (leftMembers.length === 0 || rightMembers.length === 0) {
      const mid = Math.ceil(source.members.length / 2);
      leftMembers = source.members.slice(0, mid);
      rightMembers = source.members.slice(mid);
    }

    const leftStats = recomputeClusterStats(leftMembers);
    const rightStats = recomputeClusterStats(rightMembers);
    const splitId = `${source.clusterId}-B`;

    clusters[idx] = {
      ...source,
      ...leftStats,
      aspectName: `${source.aspectName} (Part A)`,
      members: leftMembers,
    };
    clusters.splice(idx + 1, 0, {
      clusterId: splitId,
      aspectName: `${source.aspectName} (Part B)`,
      status: 'active',
      cohesionScore: source.cohesionScore,
      ...rightStats,
      members: rightMembers,
    });
  }

  const updated: AspectDiscoveryRun = { ...run, clusters };
  historyDb.saveAspectDiscoveryRun(updated);
  return updated;
}
