import { useState } from 'react';
import { Check, CheckCircle2, ChevronDown, ChevronUp, MessageSquare, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import type { ReviewStage } from '../s1000d/types';
import { useStudioStore } from '../store/useStudioStore';
import { ReviewStateLabel, ValidationStateLabel } from './StatusBadge';

const REVIEW_STAGES: Array<{ id: ReviewStage; label: string }> = [
  { id: 'pdf_extraction_review', label: '1. PDF Extraction Review' },
  { id: 'content_classification_review', label: '2. Content Classification Review' },
  { id: 'xml_structure_review', label: '3. XML Structure Review' },
  { id: 'technical_content_review', label: '4. Technical Content Review' },
  { id: 'schema_validation_review', label: '5. Schema Validation Review' },
  { id: 'brex_validation_review', label: '6. BREX Validation Review' },
  { id: 'final_approval', label: '7. Final Approval' },
];

export function HumanReviewView() {
  const { user } = useAuth();
  const activeProjectId = useStudioStore((s) => s.activeProjectId);
  const dataModules = useStudioStore((s) => s.dataModules);
  const activeModuleId = useStudioStore((s) => s.activeModuleId);
  const setActiveModuleId = useStudioStore((s) => s.setActiveModuleId);
  const sourceDocuments = useStudioStore((s) => s.sourceDocuments);
  const updateReviewStage = useStudioStore((s) => s.updateReviewStage);
  const addReviewComment = useStudioStore((s) => s.addReviewComment);
  const toggleCommentResolved = useStudioStore((s) => s.toggleCommentResolved);
  const submitApproval = useStudioStore((s) => s.submitApproval);

  const [commentText, setCommentText] = useState('');
  const [commentStage, setCommentStage] = useState<ReviewStage>('technical_content_review');
  const [approvalNotes, setApprovalNotes] = useState('');
  const [minimizedPanels, setMinimizedPanels] = useState<Record<string, boolean>>({});
  const togglePanel = (key: string) => setMinimizedPanels((prev) => ({ ...prev, [key]: !prev[key] }));

  const modules = dataModules.filter((m) => m.projectId === activeProjectId);
  const activeModule = modules.find((m) => m.id === activeModuleId) || modules[0];
  const sourceDoc = sourceDocuments.find((d) => d.id === activeModule?.sourceDocumentId);
  const reviewerEmail = user?.email || 'lead.reviewer@studio.local';

  if (!activeModule) {
    return <div className="p-8 text-center text-sm text-slate-500">No data modules available for review.</div>;
  }

  const handleAddComment = () => {
    if (!commentText.trim()) return;
    addReviewComment(activeModule.id, commentStage, commentText.trim(), undefined, reviewerEmail);
    setCommentText('');
  };

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-display font-bold text-slate-900 dark:text-slate-100">
            Mandatory Human Review &amp; Approval Workflow
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Compare original PDF extracted text with S1000D XML and visual structure before sign-off. Any post-approval edit automatically invalidates prior approval.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <select
            aria-label="Select data module for human review"
            value={activeModule.id}
            onChange={(e) => setActiveModuleId(e.target.value)}
            className="h-9 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 text-xs font-mono"
          >
            {modules.map((m) => (
              <option key={m.id} value={m.id}>
                {m.dmCode} (v{m.currentVersionNumber})
              </option>
            ))}
          </select>
          <ValidationStateLabel status={activeModule.validationStatus} />
          <ReviewStateLabel status={activeModule.reviewStatus} />
        </div>
      </div>

      {/* 7-Stage Checklist */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-display font-semibold">7-Stage Review Gate Checklist</h2>
          <button
            type="button"
            onClick={() => togglePanel('checklist')}
            aria-expanded={!minimizedPanels.checklist}
            aria-label={minimizedPanels.checklist ? 'Expand 7-Stage Review Gate Checklist' : 'Minimize 7-Stage Review Gate Checklist'}
            className="h-6 w-6 inline-flex items-center justify-center rounded border border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {minimizedPanels.checklist ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          </button>
        </div>
        {!minimizedPanels.checklist && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs mt-3">
            {REVIEW_STAGES.map((st) => {
              const state = activeModule.reviewStages[st.id];
              return (
                <div
                  key={st.id}
                  className="p-3 rounded border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2"
                >
                  <div>
                    <div className="font-medium text-slate-900 dark:text-slate-100">{st.label}</div>
                    <div className="text-[11px] font-mono text-slate-500 uppercase mt-0.5">{state}</div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label={`Accept ${st.label}`}
                      onClick={() => updateReviewStage(activeModule.id, st.id, 'accepted', reviewerEmail)}
                      className={`p-1 rounded border ${
                        state === 'accepted'
                          ? 'border-emerald-500 bg-emerald-50 text-emerald-700'
                          : 'border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Reject ${st.label}`}
                      onClick={() => updateReviewStage(activeModule.id, st.id, 'rejected', reviewerEmail)}
                      className={`p-1 rounded border ${
                        state === 'rejected'
                          ? 'border-red-500 bg-red-50 text-red-700'
                          : 'border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Side-by-Side Comparison: Source PDF vs Visual Summary vs XML */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
        <section className={`rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col ${minimizedPanels.sourcePdf ? '' : 'max-h-96'}`}>
          <div className="flex items-center justify-between gap-2 mb-2">
            <h3 className="text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase">
              1. Original PDF Extracted Content
            </h3>
            <button
              type="button"
              onClick={() => togglePanel('sourcePdf')}
              aria-expanded={!minimizedPanels.sourcePdf}
              aria-label={minimizedPanels.sourcePdf ? 'Expand Original PDF panel' : 'Minimize Original PDF panel'}
              className="h-6 w-6 inline-flex items-center justify-center rounded border border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {minimizedPanels.sourcePdf ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
            </button>
          </div>
          {!minimizedPanels.sourcePdf && (
            <div className="flex-1 overflow-y-auto space-y-2 text-xs">
              {sourceDoc ? (
                sourceDoc.extractedBlocks.map((b) => (
                  <div key={b.id} className="p-2 rounded border border-slate-100 dark:border-slate-800">
                    <div className="font-mono text-[10px] text-slate-400">
                      p.{b.pageNumber} · {b.rawCategory}
                    </div>
                    <div className="mt-0.5 text-slate-800 dark:text-slate-200">{b.originalText}</div>
                  </div>
                ))
              ) : (
                <p className="text-slate-500">No linked source PDF blocks.</p>
              )}
            </div>
          )}
        </section>

        <section className={`rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col ${minimizedPanels.visualSummary ? '' : 'max-h-96'}`}>
          <div className="flex items-center justify-between gap-2 mb-2">
            <h3 className="text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase">
              2. Structured Visual Blocks
            </h3>
            <button
              type="button"
              onClick={() => togglePanel('visualSummary')}
              aria-expanded={!minimizedPanels.visualSummary}
              aria-label={minimizedPanels.visualSummary ? 'Expand Structured Visual Blocks panel' : 'Minimize Structured Visual Blocks panel'}
              className="h-6 w-6 inline-flex items-center justify-center rounded border border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {minimizedPanels.visualSummary ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
            </button>
          </div>
          {!minimizedPanels.visualSummary && (
            <div className="flex-1 overflow-y-auto space-y-2 text-xs">
              <div className="font-semibold text-sm">{activeModule.techName}</div>
              <div className="text-slate-500 mb-2">{activeModule.infoName}</div>
              {activeModule.documentModel.blocks.map((blk) => (
                <div key={blk.id} className="p-2 rounded border border-slate-100 dark:border-slate-800">
                  <div className="font-mono text-[10px] text-blue-700 dark:text-blue-400 uppercase">{blk.type}</div>
                  <div className="mt-0.5">
                    {'title' in blk && blk.title ? <strong>{blk.title}: </strong> : null}
                    {'text' in blk ? blk.text : blk.type === 'table' ? `${blk.rows.length} row table` : ''}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className={`rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col ${minimizedPanels.xmlSummary ? '' : 'max-h-96'}`}>
          <div className="flex items-center justify-between gap-2 mb-2">
            <h3 className="text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase">
              3. Generated S1000D XML
            </h3>
            <button
              type="button"
              onClick={() => togglePanel('xmlSummary')}
              aria-expanded={!minimizedPanels.xmlSummary}
              aria-label={minimizedPanels.xmlSummary ? 'Expand Generated S1000D XML panel' : 'Minimize Generated S1000D XML panel'}
              className="h-6 w-6 inline-flex items-center justify-center rounded border border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {minimizedPanels.xmlSummary ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
            </button>
          </div>
          {!minimizedPanels.xmlSummary && (
            <pre className="flex-1 overflow-y-auto whitespace-pre-wrap break-words font-mono text-[11px] bg-slate-50 dark:bg-slate-950 p-2.5 rounded border border-slate-200 dark:border-slate-800">
              {activeModule.xmlContent}
            </pre>
          )}
        </section>
      </div>

      {/* Reviewer Comments & Approval Sign-off */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-display font-semibold flex items-center gap-2">
              <MessageSquare className="w-4 h-4" />
              <span>Reviewer Comments ({activeModule.reviewComments.length})</span>
            </h2>
            <button
              type="button"
              onClick={() => togglePanel('comments')}
              aria-expanded={!minimizedPanels.comments}
              aria-label={minimizedPanels.comments ? 'Expand Reviewer Comments panel' : 'Minimize Reviewer Comments panel'}
              className="h-6 w-6 inline-flex items-center justify-center rounded border border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {minimizedPanels.comments ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
            </button>
          </div>
          {!minimizedPanels.comments && (
            <>
          <div className="flex gap-2">
            <select
              value={commentStage}
              onChange={(e) => setCommentStage(e.target.value as ReviewStage)}
              className="h-8 px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            >
              {REVIEW_STAGES.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.label}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              placeholder="Add review observation or correction request..."
              className="flex-1 h-8 px-2.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            />
            <button
              type="button"
              onClick={handleAddComment}
              className="h-8 px-3 rounded bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium whitespace-nowrap"
            >
              Add Comment
            </button>
          </div>

          <div className="space-y-2 max-h-56 overflow-y-auto">
            {activeModule.reviewComments.map((c) => (
              <div
                key={c.id}
                className="p-2.5 rounded border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-2 text-xs"
              >
                <div>
                  <div className="text-slate-500">
                    {c.authorEmail} · {c.stage}
                  </div>
                  <div className={`mt-1 ${c.resolved ? 'line-through text-slate-400' : ''}`}>{c.comment}</div>
                </div>
                <button
                  type="button"
                  onClick={() => toggleCommentResolved(activeModule.id, c.id)}
                  className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] whitespace-nowrap"
                >
                  {c.resolved ? 'Reopen' : 'Mark Resolved'}
                </button>
              </div>
            ))}
          </div>
            </>
          )}
        </section>

        <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-display font-semibold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" />
              <span>Version Approval Sign-Off (v{activeModule.currentVersionNumber})</span>
            </h2>
            <button
              type="button"
              onClick={() => togglePanel('signoff')}
              aria-expanded={!minimizedPanels.signoff}
              aria-label={minimizedPanels.signoff ? 'Expand Approval Sign-Off panel' : 'Minimize Approval Sign-Off panel'}
              className="h-6 w-6 inline-flex items-center justify-center rounded border border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {minimizedPanels.signoff ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
            </button>
          </div>
          {!minimizedPanels.signoff && (
            <>
          <p className="text-xs text-slate-500">
            Human review approval records editorial and technical verification by the named reviewer. It does not constitute airworthiness or regulatory authority certification.
          </p>

          <textarea
            rows={3}
            value={approvalNotes}
            onChange={(e) => setApprovalNotes(e.target.value)}
            placeholder="Approval notes or corrective action remarks..."
            className="w-full p-2.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
          />

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => submitApproval(activeModule.id, 'approved', approvalNotes, reviewerEmail)}
              className="h-9 px-4 rounded bg-emerald-700 hover:bg-emerald-800 text-xs font-medium text-white whitespace-nowrap"
            >
              Approve Reviewed Version
            </button>
            <button
              type="button"
              onClick={() => submitApproval(activeModule.id, 'changes_requested', approvalNotes, reviewerEmail)}
              className="h-9 px-4 rounded border border-amber-400 text-amber-900 dark:text-amber-300 text-xs font-medium hover:bg-amber-50 dark:hover:bg-amber-950/30 whitespace-nowrap"
            >
              Request Corrections
            </button>
            <button
              type="button"
              onClick={() => submitApproval(activeModule.id, 'rejected', approvalNotes, reviewerEmail)}
              className="h-9 px-4 rounded border border-red-300 text-red-700 dark:text-red-400 text-xs font-medium hover:bg-red-50 dark:hover:bg-red-950/30 whitespace-nowrap"
            >
              Reject
            </button>
          </div>

          {activeModule.approvalRecords.length > 0 && (
            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1.5 text-xs">
              <div className="font-semibold text-slate-600 dark:text-slate-400">Approval History</div>
              {activeModule.approvalRecords.map((a) => (
                <div key={a.id} className="p-2 rounded border border-slate-200 dark:border-slate-800">
                  <div className="flex justify-between font-mono">
                    <span>
                      v{a.versionNumber} · {a.decision.toUpperCase()} {a.invalidated ? '(INVALIDATED)' : ''}
                    </span>
                    <span className="text-slate-400">{a.createdAt.slice(0, 10)}</span>
                  </div>
                  <div className="text-slate-500 mt-0.5">
                    {a.reviewerEmail} {a.notes ? `— ${a.notes}` : ''}
                    {a.invalidationReason ? ` (${a.invalidationReason})` : ''}
                  </div>
                </div>
              ))}
            </div>
          )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
