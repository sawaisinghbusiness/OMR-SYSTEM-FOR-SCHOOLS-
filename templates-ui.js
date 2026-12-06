// OMR template screens: list, one page per template, and the create/edit editor.
// Printable templates are generated-Bhaskar geometry the app both prints and reads.
// KV and legacy Bhaskar are measured printed papers: shown, never edited.

const PRINTED = {
  kv: {name: 'KV printed science sheet', spec: '100 questions · A–D · 8-digit roll · CLASS and SECTION',
    use: 'Evaluates student scans', detail: 'Use this template with your existing KV sheets.',
    action: '<a class="button" href="#edit/new:KV-100-AD-8R-1">Create a KV test</a>'},
  legacy: {name: 'Printed Bhaskar sheet', spec: '100 questions · 1–5 · 5-digit roll · round markers',
    use: 'Evaluates student scans', detail: 'The existing printed Bhaskar answer sheet. Its bubble positions were measured from real scans, so it cannot be edited here. Option 5 is usually set to mean “not attempted”.',
    action: '<a class="button" href="#edit/new:BHASKAR-PRINTED-1">Create a test with this sheet</a>'},
};
const blankDesign = {institute: '', title: 'ANSWER SHEET', fields: ['STUDENT NAME', 'TEST DATE', 'BATCH', 'SUBJECT'], instructions: ['Fill one circle completely with black/blue pen.', 'Do not fold, crop markers or make stray marks.'], option_labels: 'numbers', write_boxes: true, footer: ''};
const spec = t => `${t.questions} questions · ${t.options} options · ${t.roll_digits}-digit roll · ${t.sets_enabled ? 'set codes A–D' : 'no set codes'}`;

export async function templateScreens(main, route, h) {
  const [, id = '', extra = ''] = route;
  if (!id) return list(main, h);
  if (PRINTED[id]) return printedPage(main, id, h);
  if (id === 'new') return editor(main, null, extra || null, h);
  if (extra === 'edit') return editor(main, id, null, h);
  return detail(main, id, h);
}

function checkBadge(t, h) {
  const c = t.self_check || {};
  if (c.passed) return h.state('Self-check passed', 'ready');
  if (c.cases) return h.state('Self-check failed', 'review');
  return h.state('Not checked yet', 'queued');
}

async function list(main, h) {
  const items = await h.api('/api/v1/sheet-templates'); if (!h.current()) return;
  const row = t => `<div class="tpl-row"><span class="tpl-main"><a href="#templates/${encodeURIComponent(t.id)}"><strong>${h.esc(t.name)}</strong></a>${t.is_default ? '<em class="tpl-tag">Default</em>' : ''}<small>${h.esc(spec(t))}</small></span><span class="tpl-use">Prints sheets · evaluates student scans<small>${t.used_by ? `Used by ${t.used_by} test${t.used_by > 1 ? 's' : ''}` : 'Not used yet'}</small></span>${checkBadge(t, h)}<button type="button" class="secondary" data-template-pdf="${h.esc(String(t.id))}" data-template-name="${h.esc(t.name)}" aria-label="Download PDF: ${h.esc(t.name)}">Download PDF</button></div>`;
  const printed = Object.entries(PRINTED).map(([key, p]) => `<a class="tpl-row" href="#templates/${key}"><span class="tpl-main"><strong>${p.name}</strong><small>${p.spec}</small></span><span class="tpl-use">${p.use}</span>${h.state('Read only', 'queued')}<span aria-hidden="true" class="tpl-go">→</span></a>`).join('');
  main.innerHTML = h.heading('OMR templates', '', '<button type="button" class="secondary" id="tplSaveAll">Download all to folder</button> <a class="button" href="#templates/new">New template</a>') +
    `<section class="panel"><div class="panel-title"><h2>Printable templates</h2></div><div class="tpl-list">${items.map(row).join('') || '<div class="empty"><h3>No templates yet</h3></div>'}</div></section>` +
    `<section class="panel"><div class="panel-title"><h2>Existing printed papers</h2></div><div class="tpl-list">${printed}</div></section>`;
  for (const button of main.querySelectorAll("[data-template-pdf]")) {
    button.onclick = async () => {
      button.disabled = true;
      try { await h.download("/api/v1/sheet-templates/" + encodeURIComponent(button.dataset.templatePdf) + "/sheet.pdf", fileName(button.dataset.templateName)); }
      finally { button.disabled = false; }
    };
  }
  const saveAll = main.querySelector('#tplSaveAll');
  saveAll.onclick = async () => {
    saveAll.disabled = true;
    try {
      if (window.pywebview?.api?.save_templates_to_folder) {
        // Desktop: Windows folder picker, then every template is saved there as its own PDF.
        const r = await window.pywebview.api.save_templates_to_folder();
        if (r.error) throw Error(r.error);
        if (r.saved) h.toast(`${r.files.length} template PDF${r.files.length === 1 ? '' : 's'} saved in ${r.folder}`);
      } else {
        for (const t of items) await h.download(`/api/v1/sheet-templates/${encodeURIComponent(t.id)}/sheet.pdf`, fileName(t.name));
      }
    } catch (e) { h.toast(e.message, true); }
    finally { saveAll.disabled = false; }
  };
}

function wordPanel(t) {
  return `<section class="panel tpl-word"><div class="panel-title"><h2>Edit in Word</h2></div><div class="panel-body">
    <ol class="tpl-word-steps"><li>Download the Word file and open it in Word.</li><li>Change the institute name, title, colour, logo, writing lines, instructions or footer.</li><li>Save it and upload it here. The preview updates by itself.</li></ol>
    <div class="toolbar"><button type="button" class="secondary" id="tplWordGet">Download Word file</button>
    <label class="button wf-file">Upload edited Word file<input type="file" id="tplWordPut" accept=".docx" hidden></label></div>
    <p class="subtle tpl-word-note">The sheet itself (corner squares and bubbles) is locked in the page header, so it cannot shift. Edit only the text boxes and the logo.</p>
    <div id="tplWordResult" class="wf-note" hidden></div></div></section>`;
}

function bindWord(t, h, reload) {
  const $ = s => document.querySelector(s);
  $('#tplWordGet').onclick = () => h.download(`/api/v1/sheet-templates/${t.id}/sheet.docx`, fileName(t.name).replace(/\.pdf$/, '.docx'));
  $('#tplWordPut').onchange = async e => {
    const file = e.target.files[0]; e.target.value = ''; if (!file) return;
    const box = $('#tplWordResult'); box.hidden = false; box.className = 'wf-note'; box.textContent = 'Reading the Word file and checking the sheet…';
    try {
      const form = new FormData(); form.append('file', file);
      const r = await h.api(`/api/v1/sheet-templates/${t.id}/word`, {method: 'POST', body: form});
      const names = {institute: 'institute name', title: 'title', fields: 'writing lines', instructions: 'instructions', footer: 'footer', header_color: 'colour', institute_size: 'text size', header_align: 'alignment', show_logo: 'logo on/off', logo: 'logo'};
      h.toast(r.changed.length ? 'Updated from Word: ' + r.changed.map(k => names[k] || k).join(', ') : 'No changes found in the Word file');
      reload();
    } catch (err) { box.className = 'wf-note error'; box.textContent = err.message; }
  };
}

function draftWordPanel() {
  return `<section class="panel tpl-word"><div class="panel-title"><h2>Edit in Word</h2></div><div class="panel-body">
    <ol class="tpl-word-steps"><li>Download this design as a Word file and open it in Word.</li><li>Change the institute name, title, colour, logo, writing lines, instructions or footer, then save.</li><li>Upload it here. The fields below and the preview fill in by themselves; then click Save.</li></ol>
    <div class="toolbar"><button type="button" class="secondary" id="tplDraftWordGet">Download as Word</button>
    <label class="button wf-file">Upload edited Word file<input type="file" id="tplDraftWordPut" accept=".docx" hidden></label></div>
    <p class="subtle tpl-word-note">The sheet itself (corner squares and bubbles) is locked in the page header. Edit only the text boxes and the logo. If Word says “the selection is locked”, click Enable Editing in the yellow bar, or check that Office is activated.</p>
    <div id="tplDraftWordResult" class="wf-note" hidden></div></div></section>`;
}

function saveBlob(blob, name) {
  if (window.pywebview?.api?.save_data) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = async () => { try { const r = await window.pywebview.api.save_data(name, String(reader.result).split(',')[1]); if (r.error) throw Error(r.error); resolve(r); } catch (e) { reject(e); } };
      reader.onerror = () => reject(Error('Could not prepare the file')); reader.readAsDataURL(blob);
    });
  }
  const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  return Promise.resolve({saved: true});
}

function bindDraftWord(h, draft, fill) {
  const $ = s => document.querySelector(s);
  $('#tplDraftWordGet').onclick = async e => {
    const b = e.currentTarget; b.disabled = true;
    try {
      const d = draft(); d.name ||= 'OMR template'; d.design.institute ||= 'Institute name'; d.design.title ||= 'ANSWER SHEET';
      const blob = await h.api('/api/v1/sheet-templates/draft.docx', {method: 'POST', body: JSON.stringify(d), blob: true});
      const r = await saveBlob(blob, fileName(d.name).replace(/\.pdf$/, '.docx')); if (r.saved) h.toast('Word file saved');
    } catch (err) { h.toast(err.message, true); } finally { b.disabled = false; }
  };
  $('#tplDraftWordPut').onchange = async e => {
    const file = e.target.files[0]; e.target.value = ''; if (!file) return;
    const box = $('#tplDraftWordResult'); box.hidden = false; box.className = 'wf-note'; box.textContent = 'Reading the Word file…';
    try {
      const form = new FormData(); form.append('file', file);
      const r = await h.api('/api/v1/sheet-templates/word-read', {method: 'POST', body: form});
      fill(r); box.className = 'wf-note ok'; box.textContent = 'Filled in from Word. Check the preview, then click Save.';
    } catch (err) { box.className = 'wf-note error'; box.textContent = err.message; }
  };
}

function fileName(name) {
  return (String(name || 'OMR template').replace(/[<>:"\\/|?*\x00-\x1f]+/g, ' ').trim() || 'OMR template') + '.pdf';
}

function printedPage(main, key, h) {
  const p = PRINTED[key];
  main.innerHTML = '<a href="#templates" class="breadcrumb">OMR templates</a>' + h.heading(p.name, p.spec) +
    `<section class="panel"><div class="panel-body tpl-printed"><dl class="tpl-spec"><div><dt>What it does</dt><dd>${p.use}</dd></div></dl><p>${p.detail}</p><div class="toolbar">${p.action}</div></div></section>`;
}

async function detail(main, id, h) {
  const t = await h.api('/api/v1/sheet-templates/' + id); if (!h.current()) return;
  const d = t.design, c = t.self_check || {};
  main.innerHTML = '<a href="#templates" class="breadcrumb">OMR templates</a>' +
    h.heading(h.esc(t.name), h.esc(spec(t)) + ` · revision ${t.revision}`, `<div class="toolbar"><a class="button secondary" href="#templates/${t.id}/edit">Edit</a><button class="secondary" id="tplPdf">Blank PDF ↓</button><a class="button" href="#new/t/${t.id}">Use in a new test</a></div>`) +
    `<div class="tpl-layout"><section class="panel tpl-preview-panel"><div class="panel-title"><h2>Sheet preview</h2></div><div class="panel-body"><div class="tpl-preview" id="tplPreview" aria-busy="true"></div></div></section>
    <div class="tpl-side">
      ${wordPanel(t)}
      <section class="panel"><div class="panel-title"><h2>Paper</h2>${t.is_default ? '<em class="tpl-tag">Default</em>' : ''}</div><div class="panel-body"><dl class="tpl-spec"><div><dt>Questions</dt><dd>${t.questions}</dd></div><div><dt>Options</dt><dd>${t.options === 5 ? '1–5' : '1–4'}</dd></div><div><dt>Roll digits</dt><dd>${t.roll_digits}</dd></div><div><dt>Set codes</dt><dd>${t.sets_enabled ? 'A–D' : 'None'}</dd></div><div><dt>Used by</dt><dd>${t.used_by} test${t.used_by === 1 ? '' : 's'}</dd></div><div><dt>Logo</dt><dd>${t.has_logo ? 'Custom' : 'Bhaskar logo'}</dd></div></dl></div></section>
      <section class="panel"><div class="panel-title"><h2>Header</h2></div><div class="panel-body"><dl class="tpl-spec tpl-spec-wide"><div><dt>Institute</dt><dd>${h.esc(d.institute)}</dd></div><div><dt>Title</dt><dd>${h.esc(d.title)}</dd></div><div><dt>Writing lines</dt><dd>${h.esc(d.fields.join(' · ') || '—')}</dd></div><div><dt>Instructions</dt><dd>${d.instructions.map(h.esc).join('<br>') || '—'}</dd></div></dl></div></section>
      <section class="panel"><div class="panel-title"><h2>Reading check</h2>${checkBadge(t, h)}</div><div class="panel-body">${c.cases ? `<ul class="tpl-checks">${c.cases.map(x => `<li data-ok="${x.passed}">${x.passed ? '✓' : '✕'} ${h.esc(x.case)}${x.problems.length ? ' · ' + h.esc(x.problems.join(', ')) : ''}</li>`).join('')}</ul><p class="subtle">Print one copy and scan it below before using it with students.</p>` : '<p class="subtle">This template is checked the next time it is saved.</p>'}
        <form id="tplScan" class="tpl-scan"><label class="field">Check a printed and scanned copy<input type="file" name="file" accept=".jpg,.jpeg,.png,.pdf" required></label><button type="submit" class="secondary">Read scan</button></form><div id="tplScanResult" role="status"></div></div></section>
      ${t.is_default ? '' : `<button type="button" class="quiet danger-text" id="tplArchive">Archive template</button>`}
    </div></div>`;
  h.api(`/api/v1/sheet-templates/${t.id}/preview.png`, {blob: true}).then(blob => {
    const box = document.querySelector('#tplPreview'); if (!box) return;
    const url = URL.createObjectURL(blob); box.removeAttribute('aria-busy');
    box.innerHTML = `<img src="${url}" alt="Preview of the ${h.esc(t.name)} answer sheet">`;
  }).catch(e => h.toast(e.message, true));
  bindWord(t, h, () => detail(main, id, h));
  document.querySelector('#tplPdf').onclick = () => h.download(`/api/v1/sheet-templates/${t.id}/sheet.pdf`, fileName(t.name));
  document.querySelector('#tplScan').onsubmit = e => {
    e.preventDefault(); h.busy(e.currentTarget, async () => {
      const r = await h.api(`/api/v1/sheet-templates/${t.id}/check-scan`, {method: 'POST', body: new FormData(e.target)});
      const box = document.querySelector('#tplScanResult'); box.className = 'format-check'; box.dataset.state = r.matches ? 'ok' : 'mismatch';
      box.innerHTML = r.matches ? `<strong>Scan matches this template.</strong><span>Roll ${h.esc(r.roll)} · T.NO. ${h.esc(r.test_code)}${t.sets_enabled ? ' · set ' + h.esc(r.set_code || '?') : ''} · ${r.answered} of ${r.questions} answers read${r.flagged ? ` · ${r.flagged} need review` : ''}</span>` : `<strong>Scan does not match</strong><p>${h.esc(r.message)}</p>`;
    });
  };
  document.querySelector('#tplArchive')?.addEventListener('click', async () => {
    if (!confirm('Archive this template? Existing tests keep their own copy of the sheet.')) return;
    try { await h.api(`/api/v1/sheet-templates/${t.id}/archive`, {method: 'POST'}); location.hash = 'templates'; h.toast('Template archived'); } catch (e) { h.toast(e.message, true); }
  });
}

async function editor(main, id, fromId, h) {
  const source = id || fromId ? await h.api('/api/v1/sheet-templates/' + (id || fromId)) : null; if (!h.current()) return;
  const t = source ? {...source, design: {...blankDesign, ...source.design}} : {name: '', questions: 100, options: 5, roll_digits: 5, sets_enabled: true, design: {...blankDesign}, used_by: 0, has_logo: false};
  if (fromId) { t.name = t.name + ' (copy)'; t.used_by = 0; }
  const locked = !!id && t.used_by > 0, d = t.design;
  const sel = (name, values, current, label) => `<div class="field"><label for="${name}">${label}</label><select id="${name}" name="${name}" ${locked ? 'disabled' : ''}>${values.map(([v, l]) => `<option value="${v}" ${String(current) === String(v) ? 'selected' : ''}>${l}</option>`).join('')}</select></div>`;
  main.innerHTML = `<a href="${id ? '#templates/' + id : '#templates'}" class="breadcrumb">${id ? h.esc(t.name) : 'OMR templates'}</a>` + h.heading(id ? 'Edit template' : 'New template', '') +
    `<div class="tpl-layout"><form id="tplForm" class="panel" novalidate><div class="tpl-word-inline">${draftWordPanel()}</div>
      <section class="panel-body form-section"><h2>Template</h2>${h.field('Template name', 'tplName', 'text', t.name, 'required minlength="2" maxlength="80" placeholder="e.g. Weekly test · 60 questions"')}</section>
      <section class="panel-body form-section"><h2>Paper</h2>${locked ? `<p class="hint">${t.used_by} test${t.used_by > 1 ? 's use' : ' uses'} this template, so its questions, options, roll digits and set codes are fixed. Printed sheets must keep matching. Use “Copy to change paper” to make a new template with different paper settings.</p>` : ''}
        <div class="form-grid">${h.field('Printed questions', 'tplQuestions', 'number', t.questions, `required min="10" max="120" step="1" ${locked ? 'disabled' : ''}`)}${sel('tplOptions', [[5, '5 options'], [4, '4 options']], t.options, 'Options per question')}${sel('tplRoll', [[4, '4 digits'], [5, '5 digits'], [6, '6 digits']], t.roll_digits, 'Roll number digits')}</div>
        <label class="scanner-checkbox"><input type="checkbox" id="tplSets" ${t.sets_enabled ? 'checked' : ''} ${locked ? 'disabled' : ''}>Print SET CODE bubbles (A–D) for different question-paper sets</label></section>
      <section class="panel-body form-section"><h2>Header</h2>
        ${h.field('Institute name', 'tplInstitute', 'text', d.institute, 'required maxlength="60" placeholder="भास्कर क्लासेज, बाड़मेर"')}
        ${h.field('Sheet title', 'tplTitle', 'text', d.title, 'required maxlength="40"')}
        <div class="form-grid tpl-grid3">
          <div class="field"><label for="tplSize">Institute text size</label><select id="tplSize">${[['large', 'Large'], ['medium', 'Medium'], ['small', 'Small']].map(([v, l]) => `<option value="${v}" ${(d.institute_size || 'large') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
          <div class="field"><label for="tplAlign">Alignment</label><select id="tplAlign"><option value="center" ${d.header_align !== 'left' ? 'selected' : ''}>Centre</option><option value="left" ${d.header_align === 'left' ? 'selected' : ''}>Left</option></select></div>
          <div class="field"><label for="tplColor">Header colour</label><div class="tpl-colors" id="tplColors">${['#000000', '#1b2a6b', '#0b5394', '#7a1f1f', '#1d5e3a'].map(c => `<button type="button" class="tpl-swatch" data-color="${c}" style="background:${c}" aria-label="Colour ${c}" aria-pressed="${(d.header_color || '#000000').toLowerCase() === c}"></button>`).join('')}<input type="color" id="tplColor" value="${h.esc(d.header_color || '#000000')}" aria-label="Custom colour"></div></div>
        </div>
        <label class="scanner-checkbox"><input type="checkbox" id="tplShowLogo" ${d.show_logo !== false ? 'checked' : ''}>Print the logo at the top left</label>
        <fieldset class="tpl-fieldset"><legend>Writing lines on the sheet</legend><div class="form-grid">${[0, 1, 2, 3].map(i => h.field('Line ' + (i + 1), 'tplField' + i, 'text', d.fields[i] || '', 'maxlength="24"')).join('')}</div><small class="subtle">With four lines, lines 2 and 3 share one row. Leave a line blank to drop it.</small></fieldset>
        ${[0, 1, 2].map(i => h.field('Instruction ' + (i + 1), 'tplInstruction' + i, 'text', d.instructions[i] || '', 'maxlength="70"')).join('')}</section>
      <section class="panel-body form-section"><h2>Labels printed on the sheet</h2>
        <div class="form-grid">${h.field('Roll number label', 'tplRollLabel', 'text', d.roll_label || 'ROLL NO.', 'required maxlength="14"')}${h.field('Test number label', 'tplCodeLabel', 'text', d.code_label || 'T.NO.', 'required maxlength="8"')}
        ${h.field('Set code label', 'tplSetLabel', 'text', d.set_label || 'SET CODE (fill one)', 'required maxlength="24"')}${h.field('Signature label', 'tplSignLabel', 'text', d.signature_label || 'Signature', 'required maxlength="16"')}</div></section>
      <section class="panel-body form-section"><h2>Bottom of the sheet</h2>
        ${h.field('Footer line (address, phone)', 'tplFooter', 'text', d.footer || '', 'maxlength="110" placeholder="e.g. भास्कर क्लासेज, विष्णु कॉलोनी, बाड़मेर · Contact 89492 87751"')}
        <label class="scanner-checkbox"><input type="checkbox" id="tplTestLine" ${d.show_test_line !== false ? 'checked' : ''}>Print the test name and details above the answers</label>
        <label class="scanner-checkbox"><input type="checkbox" id="tplPrintNote" ${d.show_print_note !== false ? 'checked' : ''}>Print the “print at 100%” note at the bottom</label></section>
      <section class="panel-body form-section"><h2>Bubbles</h2>
        <div class="form-grid"><div class="field"><label for="tplLabels">Option labels printed in bubbles</label><select id="tplLabels"><option value="numbers" ${d.option_labels !== 'letters' ? 'selected' : ''}>Numbers: 1 2 3 4 5</option><option value="letters" ${d.option_labels === 'letters' ? 'selected' : ''}>Letters: A B C D E</option></select></div></div>
        <label class="scanner-checkbox"><input type="checkbox" id="tplBoxes" ${d.write_boxes !== false ? 'checked' : ''}>Boxes above Roll No. and T.NO. bubbles for writing the digits</label>
        <p class="tpl-locked">${'Fixed so every sheet reads correctly: the four corner squares, the small code strip at the top, and the position and size of every bubble. Everything else on this page can be changed.'}</p></section>
      <section class="panel-body form-section"><h2>Logo</h2><p class="subtle">PNG or JPEG, up to 1 MB. It is printed in the top-left box; the Bhaskar logo is used when none is added.</p>
        <div class="toolbar"><input type="file" id="tplLogo" accept=".png,.jpg,.jpeg" aria-label="Logo image">${t.has_logo && id ? '<button type="button" class="quiet" id="tplLogoRemove">Use Bhaskar logo</button>' : ''}</div></section>
      <div class="panel-body tpl-actions"><span id="tplStatus" class="subtle" role="status"></span>${id ? `<button type="button" class="secondary" id="tplSaveNew">${locked ? 'Copy to change paper' : 'Save as new template'}</button>` : ''}<button type="submit">${id ? 'Save changes' : 'Create template'}</button></div>
    </form>
    <section class="panel tpl-preview-panel"><div class="panel-title"><h2>Live preview</h2><span class="subtle" id="tplPreviewState"></span></div><div class="panel-body"><div class="tpl-preview" id="tplPreview"></div></div></section></div>`;
  const form = document.querySelector('#tplForm'), $ = s => document.querySelector(s);

  const body = () => ({name: $('#tplName').value.trim(), questions: Number($('#tplQuestions').value), options: Number($('#tplOptions').value),
    roll_digits: Number($('#tplRoll').value), sets_enabled: $('#tplSets').checked,
    design: {institute: $('#tplInstitute').value.trim(), title: $('#tplTitle').value.trim(),
      fields: [0, 1, 2, 3].map(i => $('#tplField' + i).value.trim()).filter(Boolean),
      instructions: [0, 1, 2].map(i => $('#tplInstruction' + i).value.trim()).filter(Boolean),
      option_labels: $('#tplLabels').value, write_boxes: $('#tplBoxes').checked, footer: $('#tplFooter').value.trim(),
      show_logo: $('#tplShowLogo').checked, header_align: $('#tplAlign').value, header_color: $('#tplColor').value, institute_size: $('#tplSize').value,
      roll_label: $('#tplRollLabel').value.trim() || 'ROLL NO.', code_label: $('#tplCodeLabel').value.trim() || 'T.NO.',
      set_label: $('#tplSetLabel').value.trim() || 'SET CODE (fill one)', signature_label: $('#tplSignLabel').value.trim() || 'Signature',
      show_test_line: $('#tplTestLine').checked, show_print_note: $('#tplPrintNote').checked}});
  let timer = null, previewUrl = null, seq = 0;
  async function refresh() {
    if (!form.isConnected) return;
    const mine = ++seq, state = $('#tplPreviewState'); if (!state) return; state.textContent = 'Updating…';
    try {
      const b = body();
      if (!Number.isInteger(b.questions) || b.questions < 10 || b.questions > 120) {
        state.textContent = 'Enter 10–120 whole questions to update the preview.';
        return;
      }
      const sampleHeader = !b.design.institute || !b.design.title;
      b.design.institute ||= $('#tplInstitute').placeholder;
      b.design.title ||= blankDesign.title;
      const blob = await h.api('/api/v1/sheet-templates/draft-preview.png', {method: 'POST', body: JSON.stringify({...b, name: 'Preview', template_id: id || fromId || null}), blob: true});
      if (mine !== seq || !$('#tplPreview')) return;
      if (previewUrl) URL.revokeObjectURL(previewUrl); previewUrl = URL.createObjectURL(blob);
      $('#tplPreview').innerHTML = `<img src="${previewUrl}" alt="Live preview of the answer sheet">`; state.textContent = sampleHeader ? 'Sample header' : 'Up to date';
    } catch (e) { if (mine === seq) state.textContent = e.message; }
  }
  const queue = () => { ++seq; clearTimeout(timer); timer = setTimeout(refresh, 350); };
  bindDraftWord(h, () => ({...body(), template_id: id || fromId || null}), fill => {
    const d = fill.design, set = (sel, v) => { if (v !== undefined && $(sel)) $(sel).value = v; };
    set('#tplInstitute', d.institute); set('#tplTitle', d.title); set('#tplFooter', d.footer);
    if (d.fields) [0, 1, 2, 3].forEach(i => set('#tplField' + i, d.fields[i] || ''));
    if (d.instructions) [0, 1, 2].forEach(i => set('#tplInstruction' + i, d.instructions[i] || ''));
    set('#tplColor', d.header_color); set('#tplAlign', d.header_align); set('#tplSize', d.institute_size);
    if (d.show_logo !== undefined) $('#tplShowLogo').checked = d.show_logo;
    if (fill.logo) fetch(fill.logo).then(r => r.blob()).then(b => { const dt = new DataTransfer(); dt.items.add(new File([b], 'logo-from-word.png', {type: 'image/png'})); $('#tplLogo').files = dt.files; });
    markSwatch(); queue();
  });
  $('#tplColors').addEventListener('click', e => { const b = e.target.closest('[data-color]'); if (!b) return; $('#tplColor').value = b.dataset.color; markSwatch(); queue(); });
  const markSwatch = () => form.querySelectorAll('.tpl-swatch').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.color === $('#tplColor').value.toLowerCase())));
  $('#tplColor').addEventListener('input', markSwatch);
  form.addEventListener('input', queue); form.addEventListener('change', queue);
  refresh();
  const showCheck = e => {
    const c = e.detail?.self_check; $('#tplStatus').innerHTML = c ? 'Not saved. Reading check: ' + c.cases.filter(x => !x.passed).map(x => h.esc(x.case + ' (' + x.problems.join(', ') + ')')).join('; ') : '';
  };
  async function save(asNew) {
    if (!form.reportValidity()) return;
    const b = body(); if (asNew && id) b.name = b.name === t.name ? t.name + ' (new)' : b.name;
    const status = $('#tplStatus'); status.textContent = 'Printing and reading back the sheet…';
    try {
      const saved = await h.api(asNew || !id ? '/api/v1/sheet-templates' : '/api/v1/sheet-templates/' + id, {method: asNew || !id ? 'POST' : 'PUT', body: JSON.stringify(b)});
      const logo = $('#tplLogo').files[0];
      if (logo) { const data = new FormData(); data.append('file', logo); await h.api(`/api/v1/sheet-templates/${saved.id}/logo`, {method: 'POST', body: data}); }
      h.toast(asNew || !id ? 'Template created. Reading check passed.' : 'Template saved. Reading check passed.'); location.hash = 'templates/' + saved.id;
    } catch (e) { status.textContent = e.message; showCheck(e); }
  }
  form.onsubmit = e => { e.preventDefault(); save(false); };
  // Locked paper fields: open an unlocked copy instead of saving the same geometry again.
  $('#tplSaveNew')?.addEventListener('click', () => { if (locked) location.hash = 'templates/new/' + id; else save(true); });
  $('#tplLogoRemove')?.addEventListener('click', async () => { try { await h.api(`/api/v1/sheet-templates/${id}/logo/remove`, {method: 'POST'}); h.toast('Bhaskar logo restored'); h.render(); } catch (e) { h.toast(e.message, true); } });
}

export function templateOptions(templates) {
  return templates.filter(t => !t.is_default).map(t => `<option value="tpl:${t.id}">${t.name.replace(/[<>&"]/g, '')} · ${t.questions} questions</option>`).join('');
}
