import { useMemo, useState } from 'react';
import {
  AlertCircle,
  Download,
  Loader2,
  MessageSquare,
  Play,
  RotateCcw,
  Sparkles,
  Upload,
} from 'lucide-react';
import { OPTIONAL_CONVERSATION_EXAMPLE } from '../../data/sampleDataset';
import {
  buildCsvDatasetPreview,
  parseCsvFileToDocument,
  parsePastedConversation,
} from '../../services/csvParser';
import { analyzeConversation } from '../../services/modelAdapter';
import { exportConversationJson } from '../../services/reportExport';
import {
  ConversationAnalysisResult,
  ConversationMessageInput,
  ParsedCsvDocument,
} from '../../types/absa';
import { SentimentLabel } from '../common/SentimentLabel';

interface ConversationAnalyzerViewProps {
  activeConversation: ConversationAnalysisResult | null;
  onConversationAnalyzed: (result: ConversationAnalysisResult) => void;
  draftTitle?: string;
  onDraftTitleChange?: (title: string) => void;
  draftPastedText?: string;
  onDraftPastedTextChange?: (text: string) => void;
}

export function ConversationAnalyzerView({
  activeConversation,
  onConversationAnalyzed,
  draftTitle,
  onDraftTitleChange,
  draftPastedText,
  onDraftPastedTextChange,
}: ConversationAnalyzerViewProps) {
  const [inputMode, setInputMode] = useState<'paste' | 'csv'>('paste');
  const [internalTitle, setInternalTitle] = useState('Customer Support Thread');
  const [internalPastedText, setInternalPastedText] = useState('');

  const title = draftTitle !== undefined ? draftTitle : internalTitle;
  const setTitle = (val: string) => {
    if (onDraftTitleChange) onDraftTitleChange(val);
    else setInternalTitle(val);
  };

  const pastedText = draftPastedText !== undefined ? draftPastedText : internalPastedText;
  const setPastedText = (val: string) => {
    if (onDraftPastedTextChange) onDraftPastedTextChange(val);
    else setInternalPastedText(val);
  };

  // CSV state
  const [parsedDoc, setParsedDoc] = useState<ParsedCsvDocument | null>(null);
  const [selectedColumn, setSelectedColumn] = useState<string | null>(null);
  const [speakerColumn, setSpeakerColumn] = useState<string | null>(null);
  const [timestampColumn, setTimestampColumn] = useState<string | null>(null);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [selectedMsgIdx, setSelectedMsgIdx] = useState<number | null>(null);

  const parsedPastedMessages = useMemo(
    () => parsePastedConversation(pastedText),
    [pastedText]
  );

  const csvPreview = useMemo(() => {
    if (!parsedDoc) return null;
    return buildCsvDatasetPreview(parsedDoc, selectedColumn, speakerColumn, timestampColumn);
  }, [parsedDoc, selectedColumn, speakerColumn, timestampColumn]);

  const csvMessages: ConversationMessageInput[] = useMemo(() => {
    if (!csvPreview) return [];
    return csvPreview.rows
      .filter((r) => r.text.length >= 2)
      .map((r) => ({
        messageId: r.statementId,
        speaker: r.speaker,
        timestamp: r.timestamp,
        text: r.text,
      }));
  }, [csvPreview]);

  const messagesToAnalyze = inputMode === 'paste' ? parsedPastedMessages : csvMessages;

  const handleCsvSelected = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setErrorMessage(null);
    const doc = await parseCsvFileToDocument(file);
    setParsedDoc(doc);
    setSelectedColumn(doc.selectedColumn);
    setSpeakerColumn(doc.speakerColumn);
    setTimestampColumn(doc.timestampColumn);
    setTitle(file.name.replace(/\.csv$/i, ''));
    event.target.value = '';
  };

  const handleRunAnalysis = async (e: React.FormEvent) => {
    e.preventDefault();
    if (messagesToAnalyze.length < 2) {
      setErrorMessage('Provide at least 2 chronological messages to analyze a conversation.');
      return;
    }

    setIsAnalyzing(true);
    setErrorMessage(null);
    setSelectedMsgIdx(null);

    try {
      const resp = await analyzeConversation({
        title: title.trim() || 'Conversation Analysis',
        messages: messagesToAnalyze,
      });
      if (!resp.ok || !resp.conversation) {
        setErrorMessage(resp.errorMessage ?? 'Conversation analysis failed.');
        return;
      }
      onConversationAnalyzed(resp.conversation);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const timelineGeometry = useMemo(() => {
    if (!activeConversation || activeConversation.messages.length === 0) return null;
    const width = 720;
    const height = 180;
    const padX = 36;
    const padY = 28;
    const n = activeConversation.messages.length;
    const plotW = width - padX * 2;
    const plotH = height - padY * 2;

    const points = activeConversation.messages.map((m, idx) => {
      const x = n === 1 ? width / 2 : padX + (idx / (n - 1)) * plotW;
      const y = padY + ((1 - m.sentimentTrendScore) / 2) * plotH;
      return { x, y, message: m };
    });

    const polyline = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    return { width, height, padX, padY, points, polyline };
  }, [activeConversation]);

  return (
    <div className="space-y-6">
      {/* Header & Input Card */}
      <section className="bg-white border border-[#E6E1D8] rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(28,25,23,0.04)] space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[#EFECE6]">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#1C1917]">
              Chronological Conversation Analyzer
            </h2>
            <p className="text-xs sm:text-sm text-[#57534E] mt-0.5">
              Paste a multi-turn thread or upload a message CSV to track sentiment shifts, repeated
              topics, and disagreements.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="inline-flex items-center p-1 bg-[#F4F1EA] border border-[#E6E1D8] rounded-lg">
              <button
                type="button"
                onClick={() => setInputMode('paste')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  inputMode === 'paste'
                    ? 'bg-white text-[#0F766E] shadow-[0_1px_2px_rgba(28,25,23,0.06)] font-semibold'
                    : 'text-[#57534E] hover:text-[#1C1917]'
                }`}
              >
                Paste Conversation
              </button>
              <button
                type="button"
                onClick={() => setInputMode('csv')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  inputMode === 'csv'
                    ? 'bg-white text-[#0F766E] shadow-[0_1px_2px_rgba(28,25,23,0.06)] font-semibold'
                    : 'text-[#57534E] hover:text-[#1C1917]'
                }`}
              >
                Upload Messages CSV
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setInputMode('paste');
                setPastedText(OPTIONAL_CONVERSATION_EXAMPLE);
                setErrorMessage(null);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0F766E] bg-[#EEF6F5] hover:bg-[#E1F0EE] border border-[#CBE2DF] rounded-lg transition-colors whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Load Example Thread</span>
            </button>
          </div>
        </div>

        <form onSubmit={handleRunAnalysis} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1.5 text-xs">
              <span className="font-medium text-[#44403C]">Conversation Title</span>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3 py-2 text-xs text-[#1C1917] bg-[#FAF8F5] focus:bg-white border border-[#DED8CE] rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
              />
            </label>
          </div>

          {inputMode === 'paste' ? (
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#44403C]">
                Messages (one per line; optional &ldquo;Speaker: message&rdquo; prefix)
              </span>
              <textarea
                rows={7}
                value={pastedText}
                onChange={(e) => {
                  setPastedText(e.target.value);
                  setErrorMessage(null);
                }}
                placeholder="Customer: My phone battery drains rapidly.&#10;Support: Let me help check your diagnostics..."
                className="w-full px-4 py-3 text-sm text-[#1C1917] bg-[#FAF8F5] focus:bg-white border border-[#DED8CE] rounded-xl placeholder:text-[#8C867E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] leading-relaxed"
              />
            </label>
          ) : (
            <div className="space-y-4">
              <label className="flex flex-col items-center justify-center border border-dashed border-[#D3CCC0] hover:border-[#0F766E] rounded-xl py-8 px-6 cursor-pointer transition-colors bg-[#FAF8F5] hover:bg-[#F4F1EA]/60">
                <Upload className="w-5 h-5 text-[#0F766E] mb-2" aria-hidden="true" />
                <span className="text-xs font-medium text-[#1C1917]">
                  Choose a conversation .csv file (preserves chronological row order)
                </span>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleCsvSelected}
                  className="sr-only"
                />
              </label>

              {csvPreview && !csvPreview.fatalError && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                  <label className="block space-y-1">
                    <span className="font-medium text-[#44403C]">Message Text Column</span>
                    <select
                      value={selectedColumn ?? ''}
                      onChange={(e) => setSelectedColumn(e.target.value || null)}
                      className="w-full px-3 py-2 text-[#1C1917] bg-[#FAF8F5] border border-[#DED8CE] rounded-lg"
                    >
                      <option value="">-- Select message column --</option>
                      {csvPreview.headers.map((h) => (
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
                      onChange={(e) => setSpeakerColumn(e.target.value || null)}
                      className="w-full px-3 py-2 text-[#1C1917] bg-[#FAF8F5] border border-[#DED8CE] rounded-lg"
                    >
                      <option value="">None (Do not invent speakers)</option>
                      {csvPreview.headers.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block space-y-1">
                    <span className="font-medium text-[#44403C]">Timestamp Column (Optional)</span>
                    <select
                      value={timestampColumn ?? ''}
                      onChange={(e) => setTimestampColumn(e.target.value || null)}
                      className="w-full px-3 py-2 text-[#1C1917] bg-[#FAF8F5] border border-[#DED8CE] rounded-lg"
                    >
                      <option value="">None</option>
                      {csvPreview.headers.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="text-xs text-[#78716C] font-mono tabular-nums">
              {messagesToAnalyze.length} chronological message
              {messagesToAnalyze.length === 1 ? '' : 's'} detected
            </span>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setPastedText('');
                  setParsedDoc(null);
                  setErrorMessage(null);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#57534E] hover:text-[#1C1917] bg-white hover:bg-[#F4F1EA] border border-[#E6E1D8] rounded-lg transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Clear</span>
              </button>

              <button
                type="submit"
                disabled={isAnalyzing || messagesToAnalyze.length < 2}
                className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shadow-[0_1px_2px_rgba(15,118,110,0.2)]"
              >
                {isAnalyzing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Play className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                )}
                <span>{isAnalyzing ? 'Analyzing Thread...' : 'Analyze Conversation'}</span>
              </button>
            </div>
          </div>
        </form>

        {errorMessage && (
          <div
            role="alert"
            className="p-4 rounded-xl border bg-[#FDF1EE] border-[#F4D0C8] text-[#9E3520] text-xs flex items-start gap-2.5"
          >
            <AlertCircle className="w-4 h-4 text-[#C84B31] mt-0.5 shrink-0" aria-hidden="true" />
            <p>{errorMessage}</p>
          </div>
        )}
      </section>

      {/* Empty State */}
      {!activeConversation && !isAnalyzing && (
        <section className="bg-white border border-[#E6E1D8] rounded-xl p-10 text-center space-y-2 shadow-[0_1px_2px_rgba(28,25,23,0.03)]">
          <MessageSquare className="w-6 h-6 text-[#78716C] mx-auto" aria-hidden="true" />
          <h3 className="font-display text-sm font-semibold text-[#1C1917]">
            No Conversation Analyzed Yet
          </h3>
          <p className="text-xs text-[#78716C] max-w-md mx-auto leading-relaxed">
            Paste a dialogue or upload a messages CSV above to generate a sentiment timeline,
            topic breakdown, emotional tone shifts, and message-level classifications.
          </p>
        </section>
      )}

      {/* Results View */}
      {activeConversation && (
        <div className="space-y-6 animate-enter">
          {/* Summary & Disclaimer */}
          <section className="bg-white border border-[#E6E1D8] rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(28,25,23,0.04)] space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#EFECE6]">
              <div>
                <h3 className="font-display text-base font-semibold text-[#1C1917]">
                  {activeConversation.title}
                </h3>
                <p className="text-xs text-[#78716C] mt-0.5 tabular-nums">
                  {activeConversation.totalMessages} messages ·{' '}
                  {activeConversation.hasExplicitSpeakers
                    ? 'Explicit speakers preserved'
                    : 'No speaker identities provided'}{' '}
                  · {activeConversation.processingTimeMs} ms
                </p>
              </div>
              <button
                type="button"
                onClick={() => exportConversationJson(activeConversation)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#44403C] bg-[#FAF8F5] hover:bg-[#F4F1EA] border border-[#E6E1D8] rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Export Conversation JSON</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-sm">
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-[#78716C]">Overall Conversation Summary</p>
                <p className="text-[#1C1917] leading-relaxed">{activeConversation.overallSummary}</p>
              </div>
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-[#78716C]">Conversation-Wide Trend</p>
                <p className="text-[#44403C] leading-relaxed">
                  {activeConversation.sentimentTrendSummary}
                </p>
              </div>
            </div>

            <p className="text-xs text-[#78716C] pt-2 border-t border-[#EFECE6]">
              {activeConversation.disclaimer}
            </p>
          </section>

          {/* Conversation Sentiment Timeline Chart */}
          {timelineGeometry && (
            <section className="bg-white border border-[#E6E1D8] rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(28,25,23,0.04)] space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#EFECE6]">
                <div>
                  <h3 className="font-display text-base font-semibold text-[#1C1917]">
                    Conversation Sentiment Timeline
                  </h3>
                  <p className="text-xs text-[#78716C] mt-0.5">
                    Chronological polarity trajectory (+1 Positive, 0 Neutral/Mixed, -1 Negative).
                    Click any point to inspect the message.
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto">
                <svg
                  viewBox={`0 0 ${timelineGeometry.width} ${timelineGeometry.height}`}
                  className="w-full min-w-[480px] h-48"
                  role="img"
                  aria-label="Conversation sentiment timeline across messages"
                >
                  <line
                    x1={timelineGeometry.padX}
                    y1={timelineGeometry.padY}
                    x2={timelineGeometry.width - timelineGeometry.padX}
                    y2={timelineGeometry.padY}
                    stroke="#E6E1D8"
                    strokeDasharray="4 4"
                  />
                  <line
                    x1={timelineGeometry.padX}
                    y1={timelineGeometry.height / 2}
                    x2={timelineGeometry.width - timelineGeometry.padX}
                    y2={timelineGeometry.height / 2}
                    stroke="#CFC8BC"
                  />
                  <line
                    x1={timelineGeometry.padX}
                    y1={timelineGeometry.height - timelineGeometry.padY}
                    x2={timelineGeometry.width - timelineGeometry.padX}
                    y2={timelineGeometry.height - timelineGeometry.padY}
                    stroke="#E6E1D8"
                    strokeDasharray="4 4"
                  />

                  <text x="6" y={timelineGeometry.padY + 4} fill="#236B4B" fontSize="10" fontFamily="IBM Plex Mono, monospace">
                    +1
                  </text>
                  <text x="10" y={timelineGeometry.height / 2 + 3} fill="#78716C" fontSize="10" fontFamily="IBM Plex Mono, monospace">
                    0
                  </text>
                  <text
                    x="6"
                    y={timelineGeometry.height - timelineGeometry.padY + 4}
                    fill="#B43D25"
                    fontSize="10"
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    -1
                  </text>

                  {timelineGeometry.points.length > 1 && (
                    <polyline
                      fill="none"
                      stroke="#0F766E"
                      strokeWidth="2"
                      points={timelineGeometry.polyline}
                    />
                  )}

                  {timelineGeometry.points.map((pt) => {
                    const fill =
                      pt.message.sentiment === 'Positive'
                        ? '#2E7D5B'
                        : pt.message.sentiment === 'Negative'
                        ? '#C84B31'
                        : pt.message.sentiment === 'Mixed'
                        ? '#B46914'
                        : '#8C867E';
                    const isSelected = selectedMsgIdx === pt.message.index;
                    return (
                      <g
                        key={pt.message.messageId}
                        className="cursor-pointer"
                        onClick={() => setSelectedMsgIdx(pt.message.index)}
                      >
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={isSelected ? 7 : 5}
                          fill={fill}
                          stroke="#FFFFFF"
                          strokeWidth="2"
                        />
                        <text
                          x={pt.x}
                          y={timelineGeometry.height - 6}
                          textAnchor="middle"
                          fill="#78716C"
                          fontSize="10"
                          fontFamily="IBM Plex Mono, monospace"
                        >
                          #{pt.message.index}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>

              {selectedMsgIdx !== null && (
                <div className="p-4 bg-[#FAF8F5] border border-[#E6E1D8] rounded-xl text-xs space-y-1">
                  {(() => {
                    const msg = activeConversation.messages.find(
                      (m) => m.index === selectedMsgIdx
                    );
                    if (!msg) return null;
                    return (
                      <>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#1C1917]">
                            Message #{msg.index}
                            {msg.speaker ? ` · ${msg.speaker}` : ''}
                          </span>
                          <SentimentLabel polarity={msg.sentiment} />
                        </div>
                        <p className="text-[#1C1917] leading-relaxed">{msg.text}</p>
                        <p className="text-[#57534E]">
                          {msg.commentTypes.join(', ')} · Tone: {msg.tone} · Emotion: {msg.emotion}
                        </p>
                      </>
                    );
                  })()}
                </div>
              )}
            </section>
          )}

          {/* Collective Insights Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <section className="bg-white border border-[#E6E1D8] rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(28,25,23,0.04)] space-y-4">
              <h3 className="font-display text-sm font-semibold text-[#1C1917] pb-2 border-b border-[#EFECE6]">
                Repeated Topics &amp; Subjects
              </h3>
              {activeConversation.repeatedTopics.length > 0 && (
                <ul className="space-y-2 text-xs">
                  {activeConversation.repeatedTopics.map((t, i) => (
                    <li key={i} className="flex items-center justify-between gap-3">
                      <span className="font-medium text-[#1C1917]">{t.topic}</span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono text-[#78716C] tabular-nums">
                          {t.mentionCount}x
                        </span>
                        <SentimentLabel polarity={t.dominantSentiment} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[#EFECE6] text-xs">
                <div className="space-y-1">
                  <p className="font-semibold text-[#236B4B]">Main Positive Subjects</p>
                  {activeConversation.mainPositiveSubjects.length === 0 ? (
                    <p className="text-[#78716C]">None highlighted</p>
                  ) : (
                    <ul className="space-y-1 text-[#44403C]">
                      {activeConversation.mainPositiveSubjects.map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ul>
                  )}
                </div>
                <div className="space-y-1">
                  <p className="font-semibold text-[#B43D25]">Main Negative Subjects</p>
                  {activeConversation.mainNegativeSubjects.length === 0 ? (
                    <p className="text-[#78716C]">None highlighted</p>
                  ) : (
                    <ul className="space-y-1 text-[#44403C]">
                      {activeConversation.mainNegativeSubjects.map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </section>

            <section className="bg-white border border-[#E6E1D8] rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(28,25,23,0.04)] space-y-4">
              <h3 className="font-display text-sm font-semibold text-[#1C1917] pb-2 border-b border-[#EFECE6]">
                Tone Shifts &amp; Potential Disagreements
              </h3>
              <div className="space-y-3 text-xs">
                <div>
                  <p className="font-medium text-[#78716C] mb-1">Changes in Emotional Tone</p>
                  {activeConversation.emotionalToneShifts.length === 0 ? (
                    <p className="text-[#78716C]">No notable tone transitions recorded.</p>
                  ) : (
                    <ul className="space-y-1 text-[#1C1917] list-disc pl-4">
                      {activeConversation.emotionalToneShifts.map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="pt-3 border-t border-[#EFECE6]">
                  <p className="font-medium text-[#78716C] mb-1">Potential Points of Disagreement</p>
                  {activeConversation.disagreementPoints.length === 0 ? (
                    <p className="text-[#78716C]">No explicit disagreements identified.</p>
                  ) : (
                    <ul className="space-y-1 text-[#1C1917] list-disc pl-4">
                      {activeConversation.disagreementPoints.map((d, i) => (
                        <li key={i}>{d}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </section>
          </div>

          {/* Message-Level Chronological Table */}
          <section className="bg-white border border-[#E6E1D8] rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(28,25,23,0.04)]">
            <div className="px-6 py-4 border-b border-[#EFECE6]">
              <h3 className="font-display text-base font-semibold text-[#1C1917]">
                Message-by-Message Breakdown
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F4F1EA] border-b border-[#E6E1D8] text-[#57534E] font-semibold">
                    <th className="py-3 px-6 whitespace-nowrap">#</th>
                    <th className="py-3 px-4 whitespace-nowrap">Speaker / Time</th>
                    <th className="py-3 px-4">Message</th>
                    <th className="py-3 px-4 whitespace-nowrap">Sentiment</th>
                    <th className="py-3 px-4 whitespace-nowrap">Comment Type · Tone · Emotion</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE6]">
                  {activeConversation.messages.map((m) => (
                    <tr key={m.messageId} className="hover:bg-[#FAF8F5] transition-colors">
                      <td className="py-3.5 px-6 font-mono text-[#78716C] tabular-nums align-top">
                        {m.index}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap align-top">
                        <p className="font-semibold text-[#1C1917]">
                          {m.speaker ?? 'Unspecified'}
                        </p>
                        {m.timestamp && (
                          <p className="font-mono text-[#78716C] text-[11px]">{m.timestamp}</p>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-[#1C1917] max-w-md align-top space-y-1">
                        <p className="leading-relaxed">{m.text}</p>
                        <p className="text-[#57534E]">{m.explanation}</p>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap align-top space-y-1">
                        <SentimentLabel polarity={m.sentiment} />
                        {m.reliability && (
                          <p className="text-[11px] text-[#78716C] font-mono tabular-nums">
                            {m.reliability.evidenceStrength}
                            {m.reliability.modelConfidence !== null
                              ? ` · ${(m.reliability.modelConfidence * 100).toFixed(0)}%`
                              : ''}
                          </p>
                        )}
                      </td>
                      <td className="py-3.5 px-4 align-top space-y-0.5">
                        <p className="font-medium text-[#1C1917]">{m.commentTypes.join(', ')}</p>
                        <p className="text-[#57534E]">
                          Tone: {m.tone} · Emotion: {m.emotion}
                        </p>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
