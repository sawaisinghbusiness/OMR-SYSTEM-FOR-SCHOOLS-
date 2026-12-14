// Operator workflow: Home → Test (key + marks) → Evaluate a folder → Reports.
// Plain DOM, no framework; every API call goes through the shared `api` helper.

import { svg } from './icons.js';
const ICON_NAMES = { plus: 'plus', edit: 'edit', scan: 'evaluate', report: 'reports', students: 'students', sheet: 'sheets', folder: 'folder', play: 'play',
  check: 'check', alert: 'alert', x: 'x', download: 'download', arrow: 'arrow', zoomIn: 'zoomIn', zoomOut: 'zoomOut', newTest: 'newTest', key: 'key', trash: 'trash', copy: 'copy', save: 'save', upload: 'upload', database: 'database' };
export const icon = (name, cls = '') => svg(ICON_NAMES[name] || name, cls);

const FORMATS = [
  { id: 'BHASKAR-PRINTED-1', label: 'Bhaskar printed sheet — 100 questions, options 1–5', questions: 100, options: 5, roll: 5 },
  { id: 'KV-100-AD-8R-1', label: 'KV sheet — 100 questions, options A–D, 8-digit roll', questions: 100, options: 4, roll: 8 },
];
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const niceDate = v => v ? v.split('-').reverse().join('/') : '';
const num = v => v === '' || v == null ? '' : Number(v).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const letters = t => t?.template_id === 'KV-100-AD-8R-1' || t?.letters === true || t?.sheet_design?.design?.option_labels === 'letters';
const showAnswer = (t, v) => v == null ? '' : letters(t) ? ('ABCDE'[v - 1] || v) : String(v);
const parseAnswer = (t, text) => {
  const v = String(text || '').trim().toUpperCase();
  if (!v) return null;
  if (letters(t) && v.length === 1 && 'ABCDE'.slice(0, t.options || 5).includes(v)) return 'ABCDE'.indexOf(v) + 1;
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= (t.options || 5) ? n : undefined;
};
function parseList(text, max) {
  const out = new Set();
  for (const part of String(text || '').split(/[,\s]+/).filter(Boolean)) {
    const m = part.match(/^(\d+)(?:-(\d+))?$/);
    if (!m) throw Error(`"${part}" is not a question number or range like 10-25`);
    const a = Number(m[1]), b = Number(m[2] || m[1]);
    if (a < 1 || b > max || a > b) throw Error(`Questions must be between 1 and ${max}`);
    for (let q = a; q <= b; q++) out.add(q);
  }
  return [...out].sort((x, y) => x - y);
}
function ranges(list) {
  const out = [];
  for (const q of list) { const last = out.at(-1); if (last && q === last[1] + 1) last[1] = q; else out.push([q, q]); }
  return out.map(([a, b]) => a === b ? String(a) : `${a}-${b}`).join(', ');
}

// ------------------------------------------------------------------- dialogs
function modal(html, cls = '') {
  const d = document.createElement('dialog');
  d.className = 'wf-modal ' + cls;
  d.innerHTML = html;
  document.body.append(d);
  d.addEventListener('close', () => d.remove());
  d.showModal();
  return d;
}
function confirmBox(title, text, okLabel = 'Continue', danger = false) {
  return new Promise(resolve => {
    const d = modal(`<form method="dialog" class="wf-confirm"><h2>${title}</h2><p>${text}</p><div class="wf-actions"><button value="no" class="secondary">Cancel</button><button value="yes" class="${danger ? 'danger' : ''}">${okLabel}</button></div></form>`);
    d.addEventListener('close', () => resolve(d.returnValue === 'yes'));
  });
}

// ---------------------------------------------------------------------- home
export async function homeScreen(main, h) {
  const [tests, students, st] = await Promise.all([
    h.api('/api/v1/tests'), h.api('/api/v1/students').catch(() => []),
    h.config?.desktop ? h.api('/desktop/status').catch(() => null) : Promise.resolve(null)]);
  if (!h.current()) return;
  const sheets = tests.reduce((n, t) => n + (t.sheets || 0), 0);
  const review = tests.reduce((n, t) => n + (t.review || 0), 0);
  const checked = tests.filter(t => t.sheets).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const latest = checked[0];
  const batches = Object.entries(students.reduce((m, s) => (m[s.batch] = (m[s.batch] || 0) + 1, m), {})).sort((a, b) => b[1] - a[1]);
  const institute = st?.institute || 'OMR Reader';
  const now = new Date();
  const hindiDate = now.toLocaleDateString('hi-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const engDate = now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
  const fixList = tests.filter(t => t.review);
  // A row of OMR bubbles, one filled per question, as the banner's signature.
  const bubbles = 'ABCDABCDBCADCABD'.split('').map((c, i) => `<span class="${'1011001010110100'[i] === '1' ? 'on' : ''}">${c}</span>`).join('');
  const stat = (n, label, cls = '', href = '') => `<${href ? `a href="${href}"` : 'div'} class="hm-num ${cls}"><b>${Number(n).toLocaleString('en-IN')}</b><span>${label}</span></${href ? 'a' : 'div'}>`;
  main.innerHTML = `
  <section class="hm-board">
    <div class="hm-board-main">
      <p class="hm-date"><span>${h.esc(hindiDate)}</span><span class="hm-date-en">${h.esc(engDate)}</span></p>
      <h1>${h.esc(institute)}</h1>
      <p class="hm-sub">OMR checking desk · ${tests.length ? `${tests.length} test${tests.length === 1 ? '' : 's'} so far` : 'ready for your first test'}</p>
      <div class="hm-cta"><a class="hm-btn hm-btn-hot" href="#edit/new">${icon('plus')}New test</a><a class="hm-btn" href="#evaluate">${icon('scan')}Check OMR sheets</a><a class="hm-btn hm-btn-line" href="#reports">${icon('report')}Reports</a></div>
    </div>
    <div class="hm-scores">
      ${stat(sheets, 'Sheets checked')}${stat(students.length, 'Students', '', '#students')}${stat(tests.length, 'Tests', '', '#tests')}${stat(review, 'Need correction', review ? 'hot' : '', review && fixList[0] ? '#evaluate/' + fixList[0].id : '')}
    </div>
    <div class="hm-bubbles" aria-hidden="true">${bubbles}</div>
  </section>
  ${fixList.length ? `<a class="hm-alert" href="#evaluate/${fixList[0].id}"><span class="hm-alert-icon">${icon('alert')}</span><span><b>${review} sheet${review === 1 ? '' : 's'} need${review === 1 ? 's' : ''} correction</b> · ${fixList.slice(0, 2).map(t => `${h.esc(t.name)} (${t.review})`).join(', ')}${fixList.length > 2 ? '…' : ''}</span><span class="hm-alert-go">Fix now ${icon('arrow')}</span></a>` : ''}
  <div class="hm-grid">
    <section class="hm-card hm-result" id="hmResult">
      <div class="hm-card-head"><div><p class="hm-kicker">Latest result</p><h2>${latest ? h.esc(latest.name) : 'No result yet'}</h2></div>${latest ? `<a class="hm-link" href="#reports/${latest.id}">Full mark list ${icon('arrow')}</a>` : ''}</div>
      <div class="hm-result-body">${latest ? '<div class="skeleton"></div>' : `<div class="hm-empty"><p>Check a test’s OMR sheets and the toppers will show here.</p><a class="button" href="#evaluate">Check OMR sheets</a></div>`}</div>
    </section>
    <aside class="hm-side">
      <section class="hm-card hm-batches"><div class="hm-card-head"><div><p class="hm-kicker">Batches</p><h2>${batches.length} batch${batches.length === 1 ? '' : 'es'} · ${students.length} students</h2></div><a class="hm-link" href="#students">Students ${icon('arrow')}</a></div>
        ${batches.length ? `<ul>${batches.slice(0, 6).map(([b, n], i) => `<li><span class="hm-dot c${i % 6}"></span><span class="hm-bname">${h.esc(b)}</span><b>${n}</b></li>`).join('')}</ul>${batches.length > 6 ? `<p class="hm-more">+${batches.length - 6} more</p>` : ''}` : `<div class="hm-empty"><p>Add students so names and ranks show in reports.</p><a class="button secondary" href="#students">Add students</a></div>`}
      </section>
      <nav class="hm-quick" aria-label="More">
        <a href="#templates" class="q1">${icon('sheet')}<span>OMR sheets<small>Print blank sheets</small></span></a>
        <a href="#tests" class="q2">${icon('edit')}<span>All tests<small>Edit or delete</small></span></a>
        <a href="#backup" class="q3">${icon('database')}<span>Backup<small>Export · Import</small></span></a>
        <a href="#students" class="q4">${icon('students')}<span>Students<small>Roll numbers</small></span></a>
      </nav>
    </aside>
  </div>
  <section class="hm-card hm-tests">
    <div class="hm-card-head"><div><p class="hm-kicker">Tests</p><h2>Recent tests</h2></div><a class="hm-link" href="#tests">All tests ${icon('arrow')}</a></div>
    ${tests.length ? `<div class="hm-test-list">${tests.slice(0, 6).map(t => {
      const tag = t.review ? `<span class="hm-tag red">${t.review} to correct</span>` : t.sheets ? `<span class="hm-tag green">${t.sheets} checked</span>` : `<span class="hm-tag grey">Not checked</span>`;
      const d = (t.date || '').split('-');
      return `<div class="hm-test"><div class="hm-cal"><b>${d[2] || '–'}</b><span>${d[1] ? new Date(2000, +d[1] - 1, 1).toLocaleString('en', { month: 'short' }) : ''}</span></div>
        <div class="hm-test-info"><strong>${h.esc(t.name)}</strong><small>${t.questions} questions · ${t.sheets || 0} sheets</small></div>${tag}
        <div class="hm-test-actions"><a class="button secondary" href="#edit/${t.id}">Edit</a><a class="button secondary" href="#evaluate/${t.id}">Check</a><a class="button" href="#reports/${t.id}">Report</a></div></div>`;
    }).join('')}</div>` : `<div class="hm-empty"><p>No tests yet. Make one, add the answer key, and start checking.</p><a class="button" href="#edit/new">New test</a></div>`}
  </section>`;
  if (!latest) return;
  // Toppers of the latest checked test.
  const box = main.querySelector('#hmResult .hm-result-body');
  try {
    const r = await h.api(`/api/v1/tests/${latest.id}/report?kind=consolidated&names=true`);
    if (!h.current() || !box.isConnected) return;
    const k = name => r.keys.indexOf(name);
    const rows = r.rows.map(c => ({ roll: c[k('roll')], name: c[k('name')], marks: Number(c[k('marks')]), pct: Number(c[k('percentage')]), rank: c[k('rank')] }));
    if (!rows.length) { box.innerHTML = `<div class="hm-empty"><p>Sheets are read; results show after corrections are done.</p><a class="button" href="#evaluate/${latest.id}">Open</a></div>`; return; }
    const marks = rows.map(x => x.marks), avg = marks.reduce((a, b) => a + b, 0) / marks.length;
    const top = [...rows].sort((a, b) => b.marks - a.marks).slice(0, 5);
    box.innerHTML = `<div class="hm-result-stats"><div><span>Students</span><b>${rows.length}</b></div><div><span>Highest</span><b>${num(Math.max(...marks))}</b></div><div><span>Average</span><b>${num(avg)}</b></div><div><span>Out of</span><b>${num(r.maximum)}</b></div></div>
      <ol class="hm-top">${top.map((x, i) => `<li class="p${i + 1}"><span class="hm-rank">${x.rank || i + 1}</span><span class="hm-who"><strong>${x.name ? h.esc(x.name) : 'Roll ' + h.esc(x.roll)}</strong><small>Roll ${h.esc(x.roll)}</small></span><span class="hm-bar"><i style="width:${Math.max(4, Math.min(100, x.pct || 0))}%"></i></span><b class="hm-marks">${num(x.marks)}</b><span class="hm-pct">${num(x.pct)}%</span></li>`).join('')}</ol>`;
  } catch (e) { if (box.isConnected) box.innerHTML = `<p class="hm-more">${h.esc(e.message)}</p>`; }
}

// ----------------------------------------------------------------- all tests
export async function testsScreen(main, h) {
  const tests = await h.api('/api/v1/tests');
  if (!h.current()) return;
  main.innerHTML = `<div id="tsPage">
  <div class="wf-head"><div><p class="wf-eyebrow">Tests</p><h1>All tests</h1></div><div class="wf-head-actions"><a class="button" href="#edit/new">New test</a></div></div>
  ${tests.length ? `<section class="wf-card wf-flush"><div class="wf-table-scroll"><table class="wf-table wf-tests"><thead><tr><th>Test</th><th>Date</th><th class="n">Questions</th><th class="n">Sheets</th><th>Status</th><th></th></tr></thead><tbody>
    ${tests.map(t => `<tr><td><a class="wf-strong-link" href="#edit/${t.id}">${h.esc(t.name)}</a></td><td>${niceDate(t.date)}</td><td class="n">${t.questions}</td><td class="n">${t.sheets || 0}</td>
      <td>${!Object.keys(t.keys || {}).length ? '<span class="wf-chip warn">No answer key</span>' : t.review ? `<span class="wf-chip warn">${t.review} need correction</span>` : t.sheets ? '<span class="wf-chip ok">Evaluated</span>' : '<span class="wf-chip idle">Ready to evaluate</span>'}</td>
      <td><div class="wf-row-actions end"><a class="button secondary" href="#edit/${t.id}">Edit</a><a class="button secondary" href="#evaluate/${t.id}">Evaluate</a><a class="button secondary" href="#reports/${t.id}">Report</a>
      <button type="button" class="icon-btn danger-text" data-delete="${t.id}" aria-label="Delete ${h.esc(t.name)}" title="Delete">${icon('trash')}</button></div></td></tr>`).join('')}
  </tbody></table></div></section>` : `<div class="wf-card wf-empty-big">${icon('newTest', 'big')}<h2>No tests yet</h2><p>Create a test with its answer key to start evaluating.</p><a class="button" href="#edit/new">New test</a></div>`}</div>`;
  main.querySelector('#tsPage').onclick = async e => {
    const b = e.target.closest('[data-delete]'); if (!b) return;
    const t = tests.find(x => x.id === b.dataset.delete);
    if (!await confirmBox('Delete this test?', `“${h.esc(t.name)}” and its ${t.sheets || 0} evaluated sheets will be removed from this computer. Scan folders are not touched.`, 'Delete test', true)) return;
    try { await h.api(`/api/v1/tests/${t.id}/delete`, { method: 'POST' }); h.toast('Test deleted'); testsScreen(main, h); } catch (err) { h.toast(err.message, true); }
  };
}

// --------------------------------------------------------------- test editor
export async function editorScreen(main, id, h) {
  const [tests, templates] = await Promise.all([h.api('/api/v1/tests'), h.api('/api/v1/sheet-templates').catch(() => [])]);
  if (!h.current()) return;
  const isNew = !id || id.startsWith('new');
  const wanted = isNew && id?.includes(':') ? id.split(':')[1] : null;
  let test = isNew ? null : await h.api('/api/v1/tests/' + id);
  if (!h.current()) return;
  const formats = [...FORMATS, ...templates.map(t => ({ id: 'BC-OMR-1', template: t.id, label: `${t.name} — ${t.questions} questions, options ${t.design?.option_labels === 'letters' ? 'A–' + 'ABCDE'[t.options - 1] : '1–' + t.options}`, questions: t.questions, options: t.options, roll: t.roll_digits, sets: t.sets_enabled, letters: t.design?.option_labels === 'letters' }))];
  const draft = test ? {
    name: test.name, date: test.date, test_code: test.test_code, questions: test.questions,
    blank: test.blank_penalty || 0, fifth: test.fifth_policy, format: formats.findIndex(f => f.id === test.template_id && (!f.template || f.template === test.sheet_template_id)),
  } : { name: '', date: today(), test_code: '01', questions: 100, blank: 0, fifth: wanted === 'BHASKAR-PRINTED-1' ? 'unattempted' : 'answer', format: Math.max(0, formats.findIndex(f => wanted?.startsWith('tpl-') ? f.template === wanted.slice(4) : f.id === wanted)) };
  if (draft.format < 0) draft.format = 0;
  const fmt = () => formats[draft.format] || formats[0];
  const fake = () => test || { options: fmt().options, template_id: fmt().id, sets_enabled: !!fmt().sets, letters: !!fmt().letters };
  const defaults = { marks: test?.correct_marks ?? 2, negative: test?.negative_marks ?? 0 };
  let rules = Array.from({ length: draft.questions }, (_, q) => ({
    marks: test?.question_meta?.[q]?.marks ?? defaults.marks, negative: test?.question_meta?.[q]?.negative ?? defaults.negative,
    subject: test?.question_meta?.[q]?.subject || '', cancelled: !!test?.question_meta?.[q]?.cancelled }));
  const keys = {}; for (const [k, v] of Object.entries(test?.keys || {})) keys[k] = [...v];
  let set = 'A', flagged = new Set(), dirty = false;
  const sets = () => (fake().sets_enabled ? ['A', 'B', 'C', 'D'] : ['A']);
  const keyOf = s => (keys[s] ||= Array(draft.questions).fill(null));

  main.innerHTML = `
  <div class="wf-head"><div><p class="wf-eyebrow">${isNew ? 'New test' : 'Edit test'}</p><h1 id="edTitle">${h.esc(test?.name || 'New test')}</h1></div>
    <div class="wf-head-actions"><label class="wf-picker"><span class="sr-only">Open a test</span><select id="edPick"><option value="new">New test</option>${tests.length ? `<optgroup label="Saved tests">${tests.map(t => `<option value="${t.id}" ${t.id === test?.id ? 'selected' : ''}>${h.esc(t.name)}</option>`).join('')}</optgroup>` : ''}</select></label></div></div>
  <div class="ed">
    <section class="ed-section">
      <header class="ed-section-head"><span class="ed-num">1</span><div><h2>Test details</h2><p>Name, date and the answer sheet the students fill.</p></div></header>
      <div class="ed-grid">
        <div class="field span2"><label for="edName">Test name</label><input id="edName" maxlength="150" value="${h.esc(draft.name)}" placeholder="e.g. 1st Grade Hindi Test 05"></div>
        <div class="field"><label for="edDate">Test date</label><input id="edDate" type="date" value="${draft.date}"></div>
        <div class="field"><label for="edCode">T.NO on sheet</label><input id="edCode" inputmode="numeric" maxlength="2" value="${h.esc(draft.test_code)}"></div>
        <div class="field span2"><label for="edFormat">Answer sheet</label><select id="edFormat" ${test ? 'disabled' : ''}>${formats.map((f, i) => `<option value="${i}" ${i === draft.format ? 'selected' : ''}>${h.esc(f.label)}</option>`).join('')}</select>${test ? '<small class="ed-help">Fixed after saving. Use “Save as new test” for another sheet.</small>' : ''}</div>
        <div class="field"><label for="edQuestions">Questions</label><input id="edQuestions" type="number" min="1" max="${fmt().questions}" value="${draft.questions}"></div>
        <div class="field"><label>Maximum marks</label><output id="edMax" class="ed-output">0</output></div>
      </div>
    </section>
    <section class="ed-section">
      <header class="ed-section-head"><span class="ed-num">2</span><div><h2>Marking</h2><p>Applies to every question. Change single questions in the answer key below.</p></div></header>
      <div class="ed-grid ed-marking">
        <div class="field"><label for="edMarks">Correct answer</label><div class="ed-affix"><span>+</span><input id="edMarks" type="number" step="0.01" min="0" value="${defaults.marks}"></div></div>
        <div class="field"><label for="edNeg">Wrong answer</label><div class="ed-affix"><span>−</span><input id="edNeg" type="number" step="0.01" min="0" value="${defaults.negative}"></div></div>
        <div class="field"><label for="edBlank">Left blank</label><div class="ed-affix"><span>−</span><input id="edBlank" type="number" step="0.01" min="0" value="${draft.blank}"></div></div>
        <div class="field ed-apply"><button type="button" class="secondary" id="edApplyAll">Apply to all questions</button></div>
        <label class="wf-check span4"><input type="checkbox" id="edFifth" ${draft.fifth === 'unattempted' ? 'checked' : ''}> Last option on the sheet means “not attempted” (no marks, no deduction)</label>
      </div>
    </section>
    <section class="ed-section">
      <header class="ed-section-head"><span class="ed-num">3</span><div><h2>Answer key</h2><p>Click the correct option for each question, or read it from a filled key sheet.</p></div><span class="ed-keystate" id="edKeyCount"></span></header>
      <div class="ed-keyread">
        <span class="ed-keyread-icon">${icon('key')}</span>
        <div><strong>Read answer key from a scan</strong><span>Fill one OMR sheet with the correct answers, scan it and select the image or PDF.</span></div>
        <label class="button secondary wf-file">${icon('upload')} Select key scan<input type="file" id="edKeyFile" accept=".jpg,.jpeg,.png,.pdf" hidden></label>
      </div>
      <div class="ed-keyread">
        <span class="ed-keyread-icon">${icon('sheet')}</span>
        <div><strong>Fill answer key from a CSV or Excel file</strong><span>Download the format, type the answers (and marks if they differ), then upload it.</span></div>
        <button type="button" class="quiet" id="edKeyFormat">${icon('download')} Download format</button>
        <label class="button secondary wf-file">${icon('upload')} Upload key file<input type="file" id="edKeyCsv" accept=".csv,.xlsx,.txt,.tsv" hidden></label>
      </div>
      <div id="edKeyNote" class="wf-note" hidden></div>
      <div class="ed-options">
        <details class="ed-more"><summary>Subjects <small>optional · for subject-wise report</small></summary><div class="ed-more-body"><div id="edSubjects" class="wf-subjects"></div><button type="button" class="quiet" id="edAddSubject">${icon('plus')} Add subject</button></div></details>
        <details class="ed-more"><summary>Cancel questions <small>optional · full marks to everyone</small></summary><div class="ed-more-body"><div class="wf-inline"><input id="edCancel" placeholder="e.g. 12, 40-42" aria-label="Questions to cancel"><button type="button" class="secondary" id="edCancelApply">Apply</button></div></div></details>
      </div>
      <div class="ed-keybar"><div class="wf-set-tabs" id="edSets"></div></div>
      <div class="wf-keygrid-wrap"><table class="wf-keygrid"><thead><tr><th>Q</th><th>Correct option</th><th>Subject</th><th>Marks</th><th>Wrong −</th><th>Cancel</th></tr>
        <tr class="wf-allrow"><th colspan="2">All questions <small>type once, fills every row</small></th><td><input class="wf-cell" id="edAllSubject" maxlength="40" placeholder="Subject" aria-label="Subject for all questions"></td><td><input class="wf-cell num" id="edAllMarks" type="number" step="0.01" min="0" aria-label="Marks for all questions"></td><td><input class="wf-cell num" id="edAllNeg" type="number" step="0.01" min="0" aria-label="Wrong-answer deduction for all questions"></td><td><input type="checkbox" id="edAllCancel" aria-label="Cancel all questions" hidden></td></tr></thead><tbody id="edRows"></tbody></table></div>
    </section>
    <footer class="ed-footer">
      <span id="edState" class="wf-muted" role="status"></span>
      <button type="button" class="quiet danger-text" id="edDelete" ${isNew ? 'hidden' : ''}>${icon('trash')} Delete</button>
      <button type="button" class="secondary" id="edSaveAs" ${isNew ? 'hidden' : ''}>${icon('copy')} Save as new test</button>
      <button type="button" id="edSave">${icon('save')} Save test</button>
    </footer>
  </div>`;

  const $ = s => main.querySelector(s);
  const markDirty = () => { dirty = true; $('#edState').textContent = 'Unsaved changes'; };
  const maxMarks = () => rules.reduce((n, r) => n + Number(r.marks || 0), 0);
  const drawMax = () => { $('#edMax').textContent = num(maxMarks()); };
  function drawSets() {
    const list = sets();
    $('#edSets').innerHTML = list.length > 1 ? list.map(s => `<button type="button" data-set="${s}" aria-pressed="${s === set}">Set ${s}</button>`).join('') : '';
  }
  function drawCount() {
    const key = keyOf(set); const missing = key.filter((a, q) => a == null && !rules[q].cancelled).length;
    $('#edKeyCount').innerHTML = missing ? `<span class="wf-warn">${missing} answer${missing === 1 ? "" : "s"} missing</span>` : `${icon('check')} All answers set`;
  }
  function drawRows() {
    const t = fake(); const key = keyOf(set); const opts = Array.from({ length: t.options }, (_, i) => i + 1);
    $('#edRows').innerHTML = rules.map((r, q) => `
      <tr data-q="${q}" class="${r.cancelled ? 'cancelled' : ''} ${flagged.has(q + 1) ? 'flagged' : ''}">
        <th>${q + 1}</th>
        <td><div class="wf-bubbles" role="radiogroup" aria-label="Question ${q + 1} answer">${opts.map(o => `<button type="button" role="radio" data-a="${o}" aria-checked="${key[q] === o}">${showAnswer(t, o)}</button>`).join('')}</div></td>
        <td><input class="wf-cell" data-f="subject" value="${h.esc(r.subject)}" maxlength="40" aria-label="Question ${q + 1} subject"></td>
        <td><input class="wf-cell num" data-f="marks" type="number" step="0.01" min="0" value="${r.marks}" aria-label="Question ${q + 1} marks"></td>
        <td><input class="wf-cell num" data-f="negative" type="number" step="0.01" min="0" value="${r.negative}" aria-label="Question ${q + 1} deduction"></td>
        <td><input type="checkbox" data-f="cancelled" ${r.cancelled ? 'checked' : ''} aria-label="Cancel question ${q + 1}"></td>
      </tr>`).join('');
    drawCount(); drawMax(); drawAll();
  }
  function drawAll() {
    const same = f => rules.every(r => r[f] === rules[0][f]) ? rules[0][f] : '';
    $('#edAllMarks').value = same('marks'); $('#edAllNeg').value = same('negative'); $('#edAllSubject').value = same('subject');
    $('#edAllMarks').placeholder = $('#edAllNeg').placeholder = rules.length > 1 && (same('marks') === '' || same('negative') === '') ? 'mixed' : '';
  }
  function subjectRanges() {
    const out = [];
    rules.forEach((r, q) => { const last = out.at(-1); if (last && last.name === r.subject && last.to === q) last.to = q + 1; else out.push({ name: r.subject, from: q + 1, to: q + 1 }); });
    return out.filter(x => x.name);
  }
  function drawSubjects(list = subjectRanges()) {
    $('#edSubjects').innerHTML = list.map((s, i) => `<div class="wf-subject" data-i="${i}"><input placeholder="Subject" value="${h.esc(s.name)}" data-k="name" maxlength="40"><input inputmode="numeric" value="${s.from}" data-k="from" aria-label="From question"><span>to</span><input inputmode="numeric" value="${s.to}" data-k="to" aria-label="To question"><button type="button" class="quiet" data-remove aria-label="Remove subject">${icon('x')}</button></div>`).join('') ||
      '<p class="wf-muted">No subjects. All questions count as one.</p>';
  }
  function applySubjects() {
    const rows = [...main.querySelectorAll('.wf-subject')].map(el => ({ name: el.querySelector('[data-k=name]').value.trim(), from: Number(el.querySelector('[data-k=from]').value), to: Number(el.querySelector('[data-k=to]').value) }));
    rules.forEach(r => r.subject = '');
    for (const s of rows) {
      if (!s.name) continue;
      if (!(s.from >= 1 && s.to <= rules.length && s.from <= s.to)) { h.toast(`${s.name}: use questions 1 to ${rules.length}`, true); continue; }
      for (let q = s.from; q <= s.to; q++) rules[q - 1].subject = s.name;
    }
    markDirty(); drawRows();
  }
  function resize(n) {
    n = Math.max(1, Math.min(fmt().questions, Number(n) || 1));
    rules = Array.from({ length: n }, (_, q) => rules[q] || { marks: Number($('#edMarks').value) || 0, negative: Number($('#edNeg').value) || 0, subject: rules.at(-1)?.subject || '', cancelled: false });
    for (const s of Object.keys(keys)) keys[s] = Array.from({ length: n }, (_, q) => keys[s][q] ?? null);
    draft.questions = n; drawRows(); drawSubjects();
  }

  drawSets(); drawRows(); drawSubjects();
  $('#edPick').onchange = async e => {
    if (dirty && !await confirmBox('Leave without saving?', 'Your changes to this test are not saved.', 'Leave')) { e.target.value = test?.id || 'new'; return; }
    location.hash = 'edit/' + e.target.value;
  };
  $('#edName').oninput = e => { $('#edTitle').textContent = e.target.value || 'New test'; markDirty(); };
  for (const sel of ['#edDate', '#edCode', '#edBlank', '#edFifth']) $(sel).onchange = markDirty;
  $('#edFormat').onchange = e => { draft.format = Number(e.target.value); main.querySelectorAll('.ed-options details').forEach(d => d.open = false); $('#edQuestions').max = fmt().questions; for (const k of Object.keys(keys)) delete keys[k]; set = 'A'; drawSets(); resize(Math.min(draft.questions, fmt().questions)); markDirty(); };
  $('#edQuestions').onchange = e => { resize(e.target.value); e.target.value = draft.questions; markDirty(); };
  // Changing the default marking updates every question that still had the old default; edited questions keep theirs.
  let lastMarks = Number($('#edMarks').value), lastNeg = Number($('#edNeg').value);
  for (const [sel, f] of [['#edMarks', 'marks'], ['#edNeg', 'negative']]) $(sel).onchange = e => {
    const v = Number(e.target.value), old = f === 'marks' ? lastMarks : lastNeg;
    if (!(v >= 0) || e.target.value === '') { e.target.value = old; return h.toast('Enter a number 0 or more', true); }
    const n = rules.filter(r => r[f] === old).length; rules.forEach(r => { if (r[f] === old) r[f] = v; });
    if (f === 'marks') lastMarks = v; else lastNeg = v;
    drawRows(); markDirty(); if (n) h.toast(`${f === 'marks' ? 'Marks' : 'Wrong-answer deduction'} set to ${num(v)} for ${n === rules.length ? 'all' : n} questions`);
  };
  for (const [sel, f] of [['#edAllMarks', 'marks'], ['#edAllNeg', 'negative']]) $(sel).onchange = e => {
    if (e.target.value === '') return drawAll(); const v = Number(e.target.value);
    if (!(v >= 0)) { drawAll(); return h.toast('Enter a number 0 or more', true); }
    rules.forEach(r => { r[f] = v; }); if (f === 'marks') { lastMarks = v; $('#edMarks').value = v; } else { lastNeg = v; $('#edNeg').value = v; } drawRows(); markDirty(); h.toast(`${f === 'marks' ? 'Marks' : 'Wrong −'} ${num(v)} applied to all ${rules.length} questions`);
  };
  $('#edAllSubject').onchange = e => { const v = e.target.value.trim(); rules.forEach(r => { r.subject = v; }); drawRows(); drawSubjects(); markDirty(); };
  $('#edApplyAll').onclick = () => { const m = Number($('#edMarks').value), n = Number($('#edNeg').value); if (!(m >= 0 && n >= 0)) return h.toast('Enter marks as numbers', true); rules.forEach(r => { r.marks = m; r.negative = n; }); lastMarks = m; lastNeg = n; drawRows(); markDirty(); h.toast(`+${num(m)} / −${num(n)} applied to all ${rules.length} questions`); };
  $('#edSets').onclick = e => { const b = e.target.closest('[data-set]'); if (!b) return; set = b.dataset.set; drawSets(); drawRows(); };
  $('#edRows').addEventListener('click', e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const q = Number(b.closest('tr').dataset.q), key = keyOf(set), a = Number(b.dataset.a);
    key[q] = key[q] === a ? null : a; flagged.delete(q + 1);
    b.closest('tr').classList.remove('flagged');
    b.parentElement.querySelectorAll('button').forEach(x => x.setAttribute('aria-checked', Number(x.dataset.a) === key[q]));
    drawCount(); markDirty();
  });
  $('#edRows').addEventListener('change', e => {
    const f = e.target.dataset.f; if (!f) return; const tr = e.target.closest('tr'); const q = Number(tr.dataset.q);
    if (f === 'cancelled') { rules[q].cancelled = e.target.checked; tr.classList.toggle('cancelled', e.target.checked); drawCount(); }
    else if (f === 'subject') { rules[q].subject = e.target.value.trim(); drawSubjects(); }
    else { const v = Number(e.target.value); if (!(v >= 0)) { e.target.value = rules[q][f]; return h.toast('Enter a number 0 or more', true); } rules[q][f] = v; drawMax(); }
    markDirty();
  });
  $('#edAddSubject').onclick = () => { const list = subjectRanges(); const from = (list.at(-1)?.to || 0) + 1; list.push({ name: '', from: Math.min(from, rules.length), to: rules.length }); drawSubjects(list); main.querySelector('.wf-subject:last-child input')?.focus(); };
  $('#edSubjects').addEventListener('change', applySubjects);
  $('#edSubjects').addEventListener('click', e => { if (e.target.closest('[data-remove]')) { e.target.closest('.wf-subject').remove(); applySubjects(); drawSubjects(); } });
  $('#edCancel').value = ranges(rules.map((r, q) => r.cancelled ? q + 1 : 0).filter(Boolean));
  $('#edCancelApply').onclick = () => { try { const list = parseList($('#edCancel').value, rules.length); rules.forEach((r, q) => r.cancelled = list.includes(q + 1)); drawRows(); markDirty(); h.toast(list.length ? `${list.length} questions cancelled: full marks to everyone` : 'No cancelled questions'); } catch (err) { h.toast(err.message, true); } };

  function payload() {
    const name = $('#edName').value.trim(), code = $('#edCode').value.trim().padStart(2, '0');
    if (name.length < 2) throw Error('Enter the test name');
    if (!/^\d{2}$/.test(code)) throw Error('T.NO must be a number like 05');
    const used = Object.fromEntries(Object.entries(keys).filter(([, v]) => v.some(a => a != null)));
    if (!Object.keys(used).length) throw Error('Enter the answer key: click an answer for each question, or read it from a key scan');
    for (const [s, v] of Object.entries(used)) {
      const missing = v.map((a, q) => a == null && !rules[q].cancelled ? q + 1 : 0).filter(Boolean);
      if (missing.length) throw Error(`Set ${s}: answer missing for question ${ranges(missing)}`);
    }
    return { name, date: $('#edDate').value || today(), test_code: code, questions: rules.length, blank_penalty: Number($('#edBlank').value) || 0,
      fifth_policy: $('#edFifth').checked ? 'unattempted' : 'answer', keys: Object.fromEntries(Object.entries(used).map(([s, v]) => [s, v.map(a => a ?? 1)])),
      rules: rules.map(r => ({ marks: Number(r.marks) || 0, negative: Number(r.negative) || 0, subject: r.subject, cancelled: r.cancelled })) };
  }
  async function create(body) {
    const f = fmt();
    return h.api('/api/v1/tests', { method: 'POST', body: JSON.stringify({ name: body?.name || $('#edName').value.trim(), date: $('#edDate').value || today(), questions: rules.length, template_questions: f.questions,
      template_id: f.id, sheet_template_id: f.template || null, options: f.options, roll_digits: f.roll, test_code: ($('#edCode').value || '01').padStart(2, '0'),
      correct_marks: Number($('#edMarks').value) || 1, negative_marks: Number($('#edNeg').value) || 0, fifth_policy: $('#edFifth').checked ? 'unattempted' : 'answer' }) });
  }
  async function save(asNew = false) {
    let body; try { body = payload(); } catch (err) { h.toast(err.message, true); return; }
    if (asNew && body.name === test?.name) body.name += ' (copy)';
    const button = asNew ? $('#edSaveAs') : $('#edSave'); button.disabled = true; $('#edState').textContent = 'Saving…';
    try {
      let target = asNew || !test ? await create(body) : test;
      const saved = await h.api(`/api/v1/tests/${target.id}/setup`, { method: 'PUT', body: JSON.stringify(body) });
      dirty = false; $('#edState').textContent = `Saved · max. marks ${num(saved.maximum_marks)}`;
      h.toast(asNew ? 'Saved as a new test' : 'Test saved');
      if (asNew || !test) location.hash = 'edit/' + target.id; else test = saved;
    } catch (err) { $('#edState').textContent = ''; h.toast(err.message, true); }
    finally { button.disabled = false; }
  }
  $('#edSave').onclick = () => save(false);
  $('#edSaveAs').onclick = () => save(true);
  $('#edDelete').onclick = async () => {
    if (!await confirmBox('Delete this test?', `“${h.esc(test.name)}” and all its evaluated sheets will be removed from this computer. Your scan folders are not touched.`, 'Delete test', true)) return;
    try { await h.api(`/api/v1/tests/${test.id}/delete`, { method: 'POST' }); h.toast('Test deleted'); location.hash = 'edit'; } catch (err) { h.toast(err.message, true); }
  };
  $('#edKeyFile').onchange = async e => {
    const file = e.target.files[0]; e.target.value = ''; if (!file) return;
    const note = $('#edKeyNote'); note.hidden = false; note.className = 'wf-note'; note.textContent = 'Reading the key…';
    try {
      if (!test) {
        if ($('#edName').value.trim().length < 2) throw Error('Enter the test name first');
        test = await create(); history.replaceState(null, '', '#edit/' + test.id);
        main.querySelector('.wf-eyebrow').textContent = 'Edit test';
        $('#edPick').insertAdjacentHTML('beforeend', `<option value="${test.id}" selected>${h.esc(test.name)}</option>`);
        $('#edSaveAs').hidden = false; $('#edDelete').hidden = false; $('#edFormat').disabled = true;
      }
      const form = new FormData(); form.append('file', file);
      const r = await h.api(`/api/v1/tests/${test.id}/key-scan`, { method: 'POST', body: form });
      const target = r.set_code && sets().includes(r.set_code) ? r.set_code : 'A'; set = target;
      const key = keyOf(target); r.draft.forEach((a, q) => { if (q < key.length) key[q] = a ?? null; });
      flagged = new Set(r.issues.filter(i => i.question).map(i => i.question));
      r.draft.forEach((a, q) => { if (a == null && q < key.length) flagged.add(q + 1); });
      drawSets(); drawRows(); markDirty();
      const other = r.issues.filter(i => !i.question).map(i => i.type.replace(/_/g, ' '));
      note.className = 'wf-note ' + (flagged.size || other.length ? 'warn' : 'ok');
      note.innerHTML = `${icon(flagged.size ? 'alert' : 'check')} Read ${r.draft.filter(a => a != null).length} answers into set ${target}.` +
        (flagged.size ? ` Check the highlighted questions: ${ranges([...flagged].sort((a, b) => a - b))}.` : ' Check them, then save.') + (other.length ? ` Note: ${h.esc(other.join(', '))}.` : '');
    } catch (err) { note.className = 'wf-note error'; note.textContent = err.message; }
  };
  $('#edKeyFormat').onclick = async () => {
    const t = fake(), list = sets(), cell = v => /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v);
    const head = ['question', ...(list.length > 1 ? list.map(s => 'answer_' + s) : ['answer']), 'marks', 'wrong', 'subject', 'cancel'];
    const lines = rules.map((r, q) => [q + 1, ...list.map(s => showAnswer(t, keys[s]?.[q])), r.marks, r.negative, r.subject, r.cancelled ? 'yes' : ''].map(cell).join(','));
    const name = ($('#edName').value.trim() || 'answer-key').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') + '-key.csv';
    try { await saveFile(new Blob(['\ufeff' + [head.join(','), ...lines].join('\r\n') + '\r\n'], { type: 'text/csv' }), name); }
    catch (err) { h.toast(err.message, true); }
  };
  $('#edKeyCsv').onchange = async e => {
    const file = e.target.files[0]; e.target.value = ''; if (!file) return;
    const note = $('#edKeyNote'); note.hidden = false; note.className = 'wf-note'; note.textContent = 'Reading the file…';
    try {
      const form = new FormData(); form.append('file', file);
      const { rows } = await h.api('/api/v1/tables/read', { method: 'POST', body: form });
      const r = readKeyTable(rows, fake(), sets(), fmt().questions);
      if (r.count > rules.length) { resize(r.count); $('#edQuestions').value = draft.questions; }
      let filled = 0;
      for (const row of r.rows) {
        const q = row.q - 1; if (q >= rules.length) continue;
        for (const [s, a] of Object.entries(row.answers)) { keyOf(s)[q] = a; if (a != null) filled++; }
        if (row.marks != null) rules[q].marks = row.marks;
        if (row.negative != null) rules[q].negative = row.negative;
        if (row.subject != null) rules[q].subject = row.subject;
        if (row.cancelled != null) rules[q].cancelled = row.cancelled;
      }
      flagged = new Set(r.rows.filter(x => Object.values(x.answers).some(a => a == null) && !rules[x.q - 1]?.cancelled).map(x => x.q));
      set = Object.keys(r.rows[0]?.answers || { A: 1 })[0] || 'A';
      drawSets(); drawRows(); drawSubjects(); markDirty();
      note.className = 'wf-note ' + (flagged.size || r.problems.length ? 'warn' : 'ok');
      note.innerHTML = `${icon(flagged.size || r.problems.length ? 'alert' : 'check')} Filled ${filled} answers for ${r.rows.length} questions from ${h.esc(file.name)}.` +
        (flagged.size ? ` No answer for question ${ranges([...flagged].sort((a, b) => a - b))}.` : ' Check them, then save.') + (r.problems.length ? ' ' + h.esc(r.problems.slice(0, 3).join(' ')) : '');
    } catch (err) { note.className = 'wf-note error'; note.textContent = err.message; }
  };
  return () => dirty;
}

// Read an answer-key table: question, answer (or answer_A…answer_D), marks, wrong, subject, cancel. Headings may vary.
function readKeyTable(rows, t, sets, maxQuestions) {
  const k = v => String(v || '').toLowerCase().replace(/[\s_.\-:#()]+/g, '');
  const isQ = x => ['q', 'qno', 'question', 'questionno', 'questionnumber', 'que', 'sno', 'srno', 'प्रश्न', 'प्रश्नसंख्या', 'क्रम'].includes(x);
  let hi = rows.slice(0, 5).findIndex(r => r.some(c => isQ(k(c)) || /^(answer|ans|key|correct|उत्तर)/.test(k(c))));
  const head = hi >= 0 ? rows[hi].map(k) : [];
  const col = test => head.findIndex(test);
  const qCol = hi >= 0 ? col(isQ) : 0;
  const answerCols = {};
  for (const s of sets) { const i = col(x => x === 'answer' + s.toLowerCase() || x === 'ans' + s.toLowerCase() || x === 'set' + s.toLowerCase() || x === 'key' + s.toLowerCase()); if (i >= 0) answerCols[s] = i; }
  if (!Object.keys(answerCols).length) { const i = hi >= 0 ? col(x => /^(answer|ans|key|correct|correctoption|option|उत्तर|सहीउत्तर)/.test(x)) : 1; answerCols[sets[0]] = i >= 0 ? i : (qCol === 0 ? 1 : 0); }
  const marksCol = col(x => /^(marks?|correctmarks|plus|अंक)$/.test(x)), negCol = col(x => /^(wrong|negative|neg|minus|deduction|negativemarks|wrongmarks|ऋणात्मक)/.test(x));
  const subjCol = col(x => /^(subject|विषय)$/.test(x)), cancelCol = col(x => /^(cancel|cancelled|canceled|bonus|रद्द)/.test(x));
  const out = [], problems = [], seen = new Set();
  const body = rows.slice(hi + 1);
  body.forEach((r, i) => {
    const line = hi + 2 + i, get = c => c >= 0 && c < r.length ? String(r[c]).trim() : '';
    const qText = qCol >= 0 ? get(qCol) : String(i + 1), q = Number(qText);
    if (!qText && Object.values(answerCols).every(c => !get(c))) return;
    if (!Number.isInteger(q) || q < 1) { problems.push(`Row ${line}: “${qText}” is not a question number.`); return; }
    if (q > maxQuestions) { problems.push(`Question ${q} is more than this sheet's ${maxQuestions}.`); return; }
    if (seen.has(q)) { problems.push(`Question ${q} appears twice; the last row was used.`); }
    seen.add(q);
    const answers = {};
    for (const [s, c] of Object.entries(answerCols)) {
      const v = get(c), a = parseAnswer(t, v);
      if (a === undefined) { problems.push(`Q${q}: “${v}” is not an option.`); answers[s] = null; } else answers[s] = a;
    }
    const n = c => { const v = get(c); if (v === '') return null; const x = Number(v); if (!(x >= 0)) { problems.push(`Q${q}: “${v}” is not a number.`); return null; } return x; };
    const cancel = cancelCol >= 0 ? /^(y|yes|true|1|x|✓|हाँ|हां|cancel|cancelled)$/i.test(get(cancelCol)) : null;
    out.push({ q, answers, marks: marksCol >= 0 ? n(marksCol) : null, negative: negCol >= 0 ? n(negCol) : null, subject: subjCol >= 0 ? get(subjCol) : null, cancelled: cancel });
  });
  if (!out.length) throw Error('No questions found. Download the format and fill the answer column.');
  // A set column left empty in the file is not used.
  for (const s of Object.keys(answerCols)) if (out.every(x => x.answers[s] == null)) out.forEach(x => delete x.answers[s]);
  if (out.every(x => !Object.keys(x.answers).length)) throw Error('The answer column is empty. Type 1–5 (or A–E) for each question.');
  return { rows: out, count: Math.max(...out.map(x => x.q)), problems };
}

// Save a file made in the page: the desktop app shows a Save dialog, a browser downloads it.
function saveFile(blob, name) {
  if (window.pywebview?.api?.save_data) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = async () => { try { const r = await window.pywebview.api.save_data(name, String(reader.result).split(',')[1]); if (r?.error) throw Error(r.error); resolve(r); } catch (e) { reject(e); } };
      reader.onerror = () => reject(Error('Could not prepare the file')); reader.readAsDataURL(blob);
    });
  }
  const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  return Promise.resolve({ saved: true });
}

// ------------------------------------------------------------------ evaluate
let evalRun = null;
export function stopEvaluation() { if (evalRun) evalRun.stop = true; }

export async function evaluateScreen(main, id, h) {
  const tests = await h.api('/api/v1/tests');
  if (!h.current()) return;
  if (!tests.length) { main.innerHTML = `<div class="wf-card wf-empty-big">${icon('scan', 'big')}<h1>Create a test first</h1><p>Save the test with its answer key, then come back to evaluate the sheets.</p><a class="button" href="#edit/new">New test</a></div>`; return; }
  const test = tests.find(t => t.id === id) || tests[0];
  if (test.id !== id) history.replaceState(null, '', '#evaluate/' + test.id);
  const desktop = !!(h.config.desktop && window.pywebview?.api?.evaluate_file);
  let files = [], selection = '', sheets = [], selected = null, previewUrl = null, filter = 'all';
  const state = new Map(); // file name -> {status, error}

  main.innerHTML = `<div id="evPage">
  <div class="wf-head"><div><p class="wf-eyebrow">Evaluate</p><h1>Read answer sheets</h1></div>
    <div class="wf-head-actions"><a class="button secondary" href="#reports/${test.id}">${icon('report')} Reports</a></div></div>
  <section class="wf-card wf-evalbar">
    <div class="field"><label for="evTest">Test</label><select id="evTest">${tests.map(t => `<option value="${t.id}" ${t.id === test.id ? 'selected' : ''}>${h.esc(t.name)}</option>`).join('')}</select></div>
    <div class="field wf-folder"><label>Answer sheets folder</label><div class="wf-folder-row"><span id="evFolder" class="wf-path">No folder selected</span>
      <button type="button" class="secondary" id="evChoose">${icon('folder')} Choose folder</button>${desktop ? '' : '<input type="file" id="evInput" webkitdirectory multiple hidden>'}</div></div>
    <div class="wf-evalbuttons"><button type="button" id="evStart" disabled>${icon('play')} Evaluate</button><button type="button" class="secondary" id="evStop" hidden>Stop</button></div>
  </section>
  <section class="wf-progress" id="evProgress" hidden><div class="wf-progress-text"><span id="evNow"></span><span id="evCount"></span></div><div class="wf-bar"><span id="evBar"></span></div></section>
  <div class="wf-evalgrid">
    <section class="wf-card wf-sheetlist">
      <div class="wf-card-head"><div class="wf-filters" id="evFilters"></div>
        <div class="wf-search"><span aria-hidden="true">${icon('search')}</span><input type="search" id="evSearch" placeholder="Search by roll number, name, file or T.NO" aria-label="Search answer sheets"></div>
        <div class="wf-row-actions"><button type="button" class="quiet" id="evClear">New evaluation</button><button type="button" class="secondary" id="evCsv">${icon('download')} Export CSV</button></div></div>
      <div class="wf-table-scroll"><table class="wf-table"><thead><tr><th>#</th><th>File</th><th>Roll No</th><th>T.NO</th><th>Marks</th><th>Status</th><th>Problem</th></tr></thead><tbody id="evRows"></tbody></table></div>
    </section>
    <section class="wf-card wf-preview"><div class="wf-card-head"><h2 id="evPrevTitle">Preview</h2><div class="wf-row-actions" id="evPrevActions"></div></div><div class="wf-preview-box" id="evPreview"><p class="wf-muted">Choose a folder or click a sheet to see it here.</p></div></section>
  </div></div>`;
  const $ = s => main.querySelector(s);
  const statusChip = s => ({ ready: `<span class="wf-chip ok">${icon('check')}Read</span>`, review: `<span class="wf-chip warn">${icon('alert')}Correct</span>`,
    failed: `<span class="wf-chip bad">${icon('x')}Failed</span>`, same: '<span class="wf-chip">Duplicate file</span>', excluded: '<span class="wf-chip">Excluded</span>', reading: '<span class="wf-chip run"><i></i>Reading</span>', waiting: '<span class="wf-chip idle">Waiting</span>' }[s] || '');

  async function loadSheets() { sheets = (await h.api(`/api/v1/tests/${test.id}/evaluation`)).sheets; }
  function rows() {
    const done = new Set(sheets.map(s => s.filename));
    const out = sheets.map(s => ({ kind: 'sheet', key: s.id, name: s.filename + (s.page > 1 ? ` · page ${s.page}` : ''), sheet: s, status: s.status }));
    files.forEach((f, i) => { if (!done.has(f.name)) { const st = state.get(f.name); out.push({ kind: 'file', key: 'f' + i, index: i, name: f.name, status: st?.status || 'waiting', error: st?.error }); } });
    return out;
  }
  function draw() {
    const all = rows(); const count = k => all.filter(r => r.status === k).length;
    const tabs = [['all', 'All', all.length], ['review', 'Need correction', count('review')], ['ready', 'Read', count('ready')], ['failed', 'Failed', count('failed')]];
    $('#evFilters').innerHTML = tabs.map(([k, l, n]) => `<button type="button" data-filter="${k}" aria-pressed="${filter === k}">${l} <b>${n}</b></button>`).join('');
    all.forEach((r, i) => { r.n = i + 1; });
    const q = ($('#evSearch')?.value || '').trim().toLowerCase();
    const match = r => !q || [r.name, r.sheet?.roll, r.sheet?.roll?.replace(/^0+/, ''), r.sheet?.name, r.sheet?.test_code].some(v => v && String(v).toLowerCase().includes(q));
    const list = (filter === 'all' ? all : all.filter(r => r.status === filter)).filter(match);
    $('#evRows').innerHTML = !list.length && q ? `<tr><td colspan="7" class="wf-muted wf-empty-row">No sheet matches “${h.esc(q)}”.</td></tr>` : list.map((r) => {
      const s = r.sheet;
      const problem = s ? (s.problems.length ? `<button type="button" class="wf-link" data-fix="${s.id}">${h.esc(s.problems[0])}${s.problems.length > 1 ? ` +${s.problems.length - 1}` : ''}</button>` : `<button type="button" class="wf-link quiet-link" data-fix="${s.id}">View</button>`) : h.esc(r.error || '');
      return `<tr data-key="${r.key}" class="${selected === r.key ? 'selected' : ''} st-${r.status}"><td>${r.n}</td><td class="wf-file-cell" title="${h.esc(r.name)}">${h.esc(r.name)}</td><td>${h.esc(s?.roll || '')}</td><td>${h.esc(s?.test_code || '')}</td><td>${s?.marks != null ? num(s.marks) : ''}</td><td>${statusChip(r.status)}</td><td>${problem}</td></tr>`;
    }).join('') || `<tr><td colspan="7" class="wf-muted wf-center">${files.length || sheets.length ? 'Nothing in this view.' : 'Choose the folder that has the scanned OMR sheets.'}</td></tr>`;
    $('#evStart').disabled = !rows().some(r => r.kind === 'file' && ['waiting', 'failed'].includes(r.status)) || !!evalRun;
  }
  async function showImage(url, title, actions = '') {
    $('#evPrevTitle').textContent = title; $('#evPrevActions').innerHTML = actions;
    $('#evPreview').innerHTML = url ? `<img src="${url}" alt="${h.esc(title)}">` : '<p class="wf-muted">No preview for this file.</p>';
  }
  async function preview(row) {
    selected = row.key; draw();
    if (row.kind === 'sheet') {
      try { const blob = await h.api(`/api/v1/sheets/${row.sheet.id}/image`, { blob: true }); if (previewUrl) URL.revokeObjectURL(previewUrl); previewUrl = URL.createObjectURL(blob);
        await showImage(previewUrl, row.name, `<button type="button" class="secondary" data-fix="${row.sheet.id}">${row.sheet.status === 'review' ? 'Correct sheet' : 'Open sheet'}</button>`); } catch (e) { h.toast(e.message, true); }
      return;
    }
    if (desktop) { const r = await window.pywebview.api.preview_file(selection, row.index); await showImage(r.image, row.name); if (r.error) $('#evPreview').innerHTML = `<p class="wf-muted">${h.esc(r.error)}</p>`; }
    else { const f = files[row.index]; if (previewUrl) URL.revokeObjectURL(previewUrl); previewUrl = /\.(jpe?g|png)$/i.test(f.name) ? URL.createObjectURL(f.file) : null; await showImage(previewUrl, row.name); }
  }
  async function readOne(file) {
    if (desktop) { const r = await window.pywebview.api.evaluate_file(selection, file.index, test.id); if (r.error) throw Error(r.error); return r; }
    const form = new FormData(); form.append('file', file.file, file.name);
    return h.api(`/api/v1/tests/${test.id}/evaluate-file`, { method: 'POST', body: form });
  }
  async function run() {
    const queue = rows().filter(r => r.kind === 'file' && ['waiting', 'failed'].includes(r.status));
    if (!queue.length) return;
    evalRun = { stop: false }; const run = evalRun;
    $('#evStart').hidden = true; $('#evStop').hidden = false; $('#evChoose').disabled = true; $('#evProgress').hidden = false;
    let n = 0, failed = 0;
    for (const item of queue) {
      if (run.stop || !h.current()) break;
      n++; state.set(item.name, { status: 'reading' }); $('#evNow').textContent = 'Reading ' + item.name;
      $('#evCount').textContent = `${n} of ${queue.length}`; $('#evBar').style.width = `${(n - 1) / queue.length * 100}%`;
      selected = item.key; draw(); preview(item).catch(() => {});
      try {
        const r = await readOne({ ...files[item.index], index: item.index });
        state.delete(item.name);
        for (const s of r.sheets) { const at = sheets.findIndex(x => x.id === s.id); if (at >= 0) sheets[at] = s; else sheets.push({ ...s, filename: item.name }); }
        if (r.already && r.same_as && r.same_as !== item.name) state.set(item.name, { status: 'same', error: 'Same file as ' + r.same_as });
        else if (r.already) h.toast(`${item.name} was already evaluated`);
      } catch (e) { failed++; state.set(item.name, { status: 'failed', error: e.message }); }
      if (h.current()) draw();
    }
    evalRun = null;
    if (!h.current()) return;
    $('#evBar').style.width = '100%'; $('#evStart').hidden = false; $('#evStop').hidden = true; $('#evChoose').disabled = false;
    await loadSheets().catch(() => {}); draw();
    const review = sheets.filter(s => s.status === 'review').length;
    $('#evNow').innerHTML = run.stop ? 'Stopped. Click Evaluate to continue with the remaining files.' :
      `${icon('check')} Done. ${sheets.filter(s => s.status === 'ready').length} sheets read` + (review ? `, <b>${review} need correction</b> — click a problem to fix it.` : '.') + (failed ? ` ${failed} files could not be read.` : '');
    $('#evCount').textContent = '';
  }

  await loadSheets(); draw();
  if (sheets.length) $('#evFolder').textContent = `${sheets.length} sheets already evaluated for this test`;
  $('#evTest').onchange = e => { if (evalRun) { h.toast('Stop the current evaluation first', true); e.target.value = test.id; return; } location.hash = 'evaluate/' + e.target.value; };
  $('#evChoose').onclick = async () => {
    if (!desktop) { $('#evInput').click(); return; }
    try { const r = await window.pywebview.api.choose_folder(); if (r.error) throw Error(r.error); if (r.cancelled) return;
      selection = r.selection; files = r.files.map((f, i) => ({ ...f, index: i })); state.clear(); $('#evFolder').textContent = `${r.folder} · ${files.length} files`; draw();
      if (files.length) preview(rows().find(x => x.kind === 'file') || rows()[0]); else h.toast('No PDF, JPG or PNG files in this folder', true);
    } catch (e) { h.toast(e.message, true); }
  };
  if (!desktop) $('#evInput').onchange = e => {
    files = [...e.target.files].filter(f => /\.(pdf|zip|jpe?g|png)$/i.test(f.name)).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })).map((f, i) => ({ name: f.name, size: f.size, file: f, index: i }));
    state.clear(); $('#evFolder').textContent = `${files.length} files selected`; draw();
  };
  $('#evStart').onclick = run;
  $('#evStop').onclick = () => { if (evalRun) { evalRun.stop = true; $('#evNow').textContent = 'Stopping after this file…'; } };
  $('#evSearch').oninput = () => draw();
  $('#evFilters').onclick = e => { const b = e.target.closest('[data-filter]'); if (b) { filter = b.dataset.filter; draw(); } };
  $('#evPage').addEventListener('click', e => {
    const fix = e.target.closest('[data-fix]'); if (fix) { e.stopPropagation(); openCorrection(fix.dataset.fix); return; }
    const tr = e.target.closest('#evRows tr[data-key]'); if (tr) { const row = rows().find(r => r.key === tr.dataset.key); if (row) preview(row); }
  });
  $('#evCsv').onclick = () => h.download(`/api/v1/tests/${test.id}/evaluation.csv`, `${test.name.replace(/[^\w.-]+/g, '-')}-evaluation.csv`);
  $('#evClear').onclick = async () => {
    if (!sheets.length) return h.toast('Nothing evaluated yet for this test');
    if (!await confirmBox('Start a new evaluation?', `The ${sheets.length} evaluated sheets of “${h.esc(test.name)}” and their corrections will be removed. The test and answer key stay. Scan files are not touched.`, 'Remove and start again', true)) return;
    try { await h.api(`/api/v1/tests/${test.id}/clear-evaluation`, { method: 'POST' }); sheets = []; state.clear(); draw(); h.toast('Ready for a new evaluation'); } catch (e) { h.toast(e.message, true); }
  };

  async function openCorrection(sheetId) {
    const full = await h.api(`/api/v1/tests/${test.id}`);
    const s = sheets.find(x => x.id === sheetId); if (!s) return;
    const t = full; const q = t.questions; const flaggedQ = new Set((await h.api(`/api/v1/sheets/${sheetId}`)).issues?.filter(i => i.question).map(i => i.question) || []);
    const d = modal(`
      <div class="wf-fix">
        <header><div><h2>${h.esc(s.filename)}${s.page > 1 ? ' · page ' + s.page : ''}</h2><p class="${s.problems.length ? 'wf-warn' : 'wf-muted'}">${s.problems.length ? icon('alert') + h.esc(s.problems.join(' · ')) : 'No problems found on this sheet.'}</p></div>
          <div class="wf-row-actions"><button type="button" class="quiet danger-text" data-act="exclude">Exclude sheet</button><button type="button" class="secondary" data-act="close">Cancel</button><button type="button" data-act="save">${icon('check')} Save</button></div></header>
        <div class="wf-fix-body">
          <form class="wf-fix-fields" autocomplete="off">
            <div class="wf-fix-ids">
              <label>Roll No<input name="roll" inputmode="numeric" maxlength="8" value="${h.esc((s.roll || '').replace(/\?/g, ''))}" class="${/roll/i.test(s.problems.join()) ? 'flag' : ''}"></label>
              <label>T.NO<input name="test_code" inputmode="numeric" maxlength="2" value="${h.esc((s.test_code || '').replace(/\?/g, ''))}" class="${/T\.NO/.test(s.problems.join()) ? 'flag' : ''}"></label>
              ${t.sets_enabled ? `<label>Set<select name="set_code">${Object.keys(t.keys).map(k => `<option ${k === s.set_code ? 'selected' : ''}>${k}</option>`).join('')}</select></label>` : ''}
            </div>
            <p class="wf-muted small">Type ${letters(t) ? 'A–' + 'ABCDE'[t.options - 1] : '1–' + t.options}; leave empty for no answer. Highlighted answers need a look.</p>
            <div class="wf-fix-answers">${Array.from({ length: q }, (_, i) => `<label class="${flaggedQ.has(i + 1) ? 'flag' : ''}"><span>${i + 1}</span><input data-q="${i}" maxlength="1" value="${showAnswer(t, s.answers[i])}"></label>`).join('')}</div>
            <p class="wf-error" role="alert"></p>
          </form>
          <div class="wf-fix-scan"><div class="wf-zoom" hidden><span></span><img alt="Enlarged part of the sheet"></div>
            <div class="wf-scan-tools"><button type="button" class="quiet" data-zoom="1.2">${icon('zoomIn')}</button><button type="button" class="quiet" data-zoom="0.83">${icon('zoomOut')}</button></div>
            <div class="wf-scan"><img alt="Scanned sheet"></div></div>
        </div>
      </div>`, 'wf-fix-modal');
    let scale = 1, cropUrl = null;
    const img = d.querySelector('.wf-scan img');
    h.api(`/api/v1/sheets/${sheetId}/image`, { blob: true }).then(b => { img.src = URL.createObjectURL(b); }).catch(() => {});
    d.addEventListener('close', () => { if (img.src) URL.revokeObjectURL(img.src); if (cropUrl) URL.revokeObjectURL(cropUrl); });
    const zoomTo = async field => {
      const box = d.querySelector('.wf-zoom');
      try { const b = await h.api(`/api/v1/sheets/${sheetId}/crop/${field}`, { blob: true }); if (cropUrl) URL.revokeObjectURL(cropUrl); cropUrl = URL.createObjectURL(b);
        box.hidden = false; box.querySelector('img').src = cropUrl; box.querySelector('span').textContent = field === 'roll' ? 'Roll No' : field === 'code' ? 'T.NO' : 'Question ' + field.slice(1); } catch { box.hidden = true; }
    };
    d.querySelector('form').addEventListener('focusin', e => { const i = e.target; if (i.dataset.q) zoomTo('q' + (Number(i.dataset.q) + 1)); else if (i.name === 'roll') zoomTo('roll'); else if (i.name === 'test_code') zoomTo('code'); });
    d.querySelector('form').addEventListener('input', e => { const i = e.target; if (!i.dataset.q) return; if (i.value && parseAnswer(t, i.value) === undefined) i.value = ''; else if (i.value) { const next = d.querySelector(`[data-q="${Number(i.dataset.q) + 1}"]`); next?.focus(); next?.select(); } });
    d.querySelector('.wf-scan-tools').onclick = e => { const b = e.target.closest('[data-zoom]'); if (!b) return; scale = Math.max(.5, Math.min(4, scale * Number(b.dataset.zoom))); img.style.width = scale * 100 + '%'; };
    d.querySelector('form').onsubmit = e => e.preventDefault();
    const first = d.querySelector('.wf-fix-answers .flag input') || d.querySelector('.flag') ; setTimeout(() => (first?.matches?.('input') ? first : first?.querySelector?.('input'))?.focus(), 50);
    d.querySelector('header').onclick = async e => {
      const act = e.target.closest('[data-act]')?.dataset.act; if (!act) return;
      if (act === 'close') { d.close(); return; }
      const form = d.querySelector('form'); const answers = [...form.querySelectorAll('[data-q]')].map(i => parseAnswer(t, i.value) ?? null);
      const body = { revision: s.revision, roll: form.roll.value.trim(), test_code: form.test_code.value.trim(), set_code: form.set_code?.value || '', answers, status: act === 'exclude' ? 'excluded' : 'ready' };
      e.target.closest('button').disabled = true;
      try {
        const saved = await h.api(`/api/v1/sheets/${sheetId}/correct`, { method: 'PATCH', body: JSON.stringify(body) });
        const at = sheets.findIndex(x => x.id === sheetId); sheets[at] = saved; await loadSheets(); draw(); d.close();
        h.toast(act === 'exclude' ? 'Sheet excluded from results' : 'Sheet corrected');
        const next = sheets.find(x => x.status === 'review'); if (next && act === 'save') openCorrection(next.id);
      } catch (err) { form.querySelector('.wf-error').textContent = err.message; e.target.closest('button').disabled = false; }
    };
  }
}

// ------------------------------------------------------------------- reports
export async function reportsScreen(main, id, h) {
  const tests = await h.api('/api/v1/tests');
  if (!h.current()) return;
  if (!tests.length) { main.innerHTML = `<div class="wf-card wf-empty-big">${icon('report', 'big')}<h1>No tests yet</h1><p>Create a test and evaluate its sheets to see the mark list.</p><a class="button" href="#edit/new">New test</a></div>`; return; }
  const test = tests.find(t => t.id === id) || tests[0];
  if (test.id !== id) history.replaceState(null, '', '#reports/' + test.id);
  const saved = JSON.parse(localStorage.getItem('omr-report') || '{}');
  main.innerHTML = `
  <div class="wf-head"><div><p class="wf-eyebrow">Reports</p><h1>Mark list</h1></div></div>
  <section class="wf-card wf-reportbar">
    <div class="field"><label for="rpTest">Test</label><select id="rpTest">${tests.map(t => `<option value="${t.id}" ${t.id === test.id ? 'selected' : ''}>${h.esc(t.name)}</option>`).join('')}</select></div>
    <div class="field"><label for="rpKind">Report format</label><select id="rpKind">
      <option value="consolidated">Consolidated</option><option value="subject">Subject-wise breakup</option>
      <option value="consolidated_rw">Consolidated – right, wrong counts</option><option value="subject_rw">Subject-wise – right, wrong counts</option></select></div>
    <div class="wf-toggles"><label class="wf-switch"><input type="checkbox" id="rpNames"><span></span>With student names</label>
      <label class="wf-switch"><input type="checkbox" id="rpGroup"><span></span>Group & rank by class</label></div>
    <button type="button" id="rpGo">${icon('report')} Generate report</button>
  </section>
  <div class="wf-export" id="rpExport" hidden><span id="rpInfo" class="wf-muted"></span><div class="wf-row-actions">
    <button type="button" class="secondary" data-fmt="xlsx">${icon('download')} Excel</button><button type="button" class="secondary" data-fmt="pdf">${icon('download')} PDF</button><button type="button" class="secondary" data-fmt="csv">${icon('download')} CSV</button><a class="button quiet" href="#test/${test.id}/results">Student report cards</a></div></div>
  <section class="wf-paper" id="rpPaper"><p class="wf-muted wf-center">Choose the format and click Generate report.</p></section>`;
  const $ = s => main.querySelector(s);
  $('#rpKind').value = saved.kind || 'consolidated_rw'; $('#rpNames').checked = saved.names ?? true; $('#rpGroup').checked = !!saved.group;
  const query = () => `kind=${$('#rpKind').value}&names=${$('#rpNames').checked}&group=${$('#rpGroup').checked && $('#rpNames').checked}`;
  $('#rpNames').onchange = () => { $('#rpGroup').disabled = !$('#rpNames').checked; };
  $('#rpGroup').disabled = !$('#rpNames').checked;
  $('#rpTest').onchange = e => { location.hash = 'reports/' + e.target.value; };
  async function generate() {
    localStorage.setItem('omr-report', JSON.stringify({ kind: $('#rpKind').value, names: $('#rpNames').checked, group: $('#rpGroup').checked }));
    const b = $('#rpGo'); b.disabled = true; $('#rpPaper').innerHTML = '<p class="wf-muted wf-center">Preparing…</p>';
    try {
      const d = await h.api(`/api/v1/tests/${test.id}/report?${query()}`);
      if (!h.current()) return;
      const notes = [];
      if (d.pending) notes.push(`<a href="#evaluate/${test.id}">${d.pending} sheets still need correction</a> and are not in this list`);
      if (d.names) notes.push(`Names found for ${d.named} of ${d.scored} roll numbers` + (d.named < d.scored ? ' — <a href="#students">add missing students</a>' : ''));
      $('#rpInfo').innerHTML = notes.join(' · ');
      $('#rpExport').hidden = !d.rows.length;
      if (!d.rows.length) { $('#rpPaper').innerHTML = `<p class="wf-muted wf-center">No evaluated sheets yet. <a href="#evaluate/${test.id}">Evaluate this test</a>.</p>`; return; }
      const groupIdx = d.keys.indexOf('class');
      let body = '', lastGroup = null;
      for (const row of d.rows) {
        if (d.grouped && row[groupIdx] !== lastGroup) { lastGroup = row[groupIdx]; body += `<tr class="wf-group"><td colspan="${d.columns.length}">Class: ${h.esc(lastGroup || 'Not in student list')}</td></tr>`; }
        body += '<tr>' + row.map((c, i) => `<td class="${['marks', 'rank'].includes(d.keys[i]) ? 'strong' : ''} ${typeof c === 'number' ? 'n' : ''}">${h.esc(typeof c === 'number' ? num(c) : c)}</td>`).join('') + '</tr>';
      }
      $('#rpPaper').innerHTML = `<header class="wf-paper-head"><div><h2>Mark List</h2><p>${h.esc(d.test)}</p><p class="wf-muted">${niceDate(d.date)} · Max. marks ${num(d.maximum)} · ${d.scored} students</p></div><img src="assets/logo.webp" alt=""><span class="wf-kind">${h.esc(d.kind_label)}</span></header>
        <div class="wf-table-scroll"><table class="wf-table wf-marklist"><thead><tr>${d.columns.map((c, i) => `<th class="${i > 1 ? 'n' : ''}">${h.esc(c)}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table></div>`;
    } catch (e) { $('#rpPaper').innerHTML = `<p class="error">${h.esc(e.message)}</p>`; }
    finally { b.disabled = false; }
  }
  $('#rpGo').onclick = generate;
  for (const el of ['#rpKind', '#rpNames', '#rpGroup']) $(el).addEventListener('change', () => { if (!$('#rpExport').hidden) generate(); });
  $('#rpExport').onclick = e => { const b = e.target.closest('[data-fmt]'); if (!b) return; h.download(`/api/v1/tests/${test.id}/report.${b.dataset.fmt}?${query()}`, `${test.name.replace(/[^\w.-]+/g, '-')}-mark-list.${b.dataset.fmt}`); };
  if (test.sheets) generate();
}
