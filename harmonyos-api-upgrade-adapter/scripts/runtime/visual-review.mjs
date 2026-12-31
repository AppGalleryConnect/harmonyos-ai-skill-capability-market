import { requireValue, textValue } from './contracts.mjs';

// A witness identifies one observed node in this capture, including its position on screen.
export function matchesLayoutWitness(layout, witness) {
  if (!witness || !['text', 'key', 'type', 'id', 'accessibilityId'].includes(witness.attribute) ||
    !textValue(witness.value) || !textValue(witness.bounds)) return false;
  const pending = [layout];
  while (pending.length) {
    const node = pending.pop();
    if (node?.attributes?.[witness.attribute] === witness.value && node.attributes.bounds === witness.bounds) return true;
    if (Array.isArray(node?.children)) for (const child of node.children) pending.push(child);
  }
  return false;
}

// This validates a host's explicit review record, not whether the host truly saw an image.
// A hash or a repeated page name alone never constitutes that record.
export function requireCaptureReview(judgments, phase, caseId, capture) {
  const matches = (judgments?.reviews ?? []).filter(r => r.phase === phase && r.caseId === caseId && r.captureId === capture.captureId);
  requireValue(matches.length === 1, `缺少唯一逐图审阅记录: ${phase}/${caseId}/${capture.captureId}`);
  const review = matches[0];
  requireValue(textValue(judgments.reviewer) && review.status === 'REVIEWED' &&
    review.screenshotSha256 === capture.screenshotSha256 && review.layoutSha256 === capture.layoutSha256 &&
    textValue(review.imageObservation) && textValue(review.layoutObservation), '图片及布局尚未逐项审阅或审阅身份过期');
  requireValue(capture.layoutWitnessVerified !== false, '逐图审阅缺少与本张布局匹配的节点属性和 bounds');
  const at = Date.parse(review.reviewedAt);
  requireValue(Number.isFinite(at) && Number.isFinite(capture.time) && at >= capture.time * 1000 && at <= Date.now(), '逐图审阅时间无效');
  return review;
}

export function requireVisualReviews(judgments, phase, testCase, captures, paired, assertion) {
  const ids = testCase.capturePoints.filter(cp => cp.assertionIds.includes(assertion.id)).map(cp => cp.id);
  for (const id of ids) {
    const capture = captures.find(cp => cp.captureId === id);
    requireValue(capture, '缺少待审阅图片: ' + id);
    requireCaptureReview(judgments, phase, testCase.id, capture);
    if (paired) {
      const other = paired.captures.find(cp => cp.captureId === id);
      requireValue(paired.valid && other, '前后视觉判定缺少匹配基线图');
      requireCaptureReview(judgments, 'before', testCase.id, other);
    }
  }
}
