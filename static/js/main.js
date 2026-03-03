/* ── State ─────────────────────────────────────────────── */
const state = { filename: null, charts: [], currentView: 'steps' };

/* ── DOM refs ─────────────────────────────────────────── */
const dropzone    = document.getElementById('dropzone');
const fileInput   = document.getElementById('fileInput');
const fileInfo    = document.getElementById('fileInfo');
const fileName    = document.getElementById('fileName');
const fileMeta    = document.getElementById('fileMeta');
const stepCols    = document.getElementById('step-columns');
const col1Sel     = document.getElementById('col1');
const col2Sel     = document.getElementById('col2');
const autoBinChk  = document.getElementById('autoBin');
const btnAnalyze  = document.getElementById('btnAnalyze');
const loader      = document.getElementById('loader');
const results     = document.getElementById('results');
const btnReset    = document.getElementById('btnReset');

/* ── Drag & Drop ──────────────────────────────────────── */
['dragenter','dragover'].forEach(e =>
    dropzone.addEventListener(e, ev => { ev.preventDefault(); dropzone.classList.add('drag-over'); }));
['dragleave','drop'].forEach(e =>
    dropzone.addEventListener(e, ev => { ev.preventDefault(); dropzone.classList.remove('drag-over'); }));
dropzone.addEventListener('drop', ev => { const f = ev.dataTransfer.files[0]; if (f) uploadFile(f); });
fileInput.addEventListener('change', () => { if (fileInput.files[0]) uploadFile(fileInput.files[0]); });

/* ── Upload ───────────────────────────────────────────── */
async function uploadFile(file) {
    const fd = new FormData();
    fd.append('file', file);
    showLoader(true);
    try {
        const res  = await fetch('/api/upload', { method: 'POST', body: fd });
        const data = await res.json();
        if (!res.ok || data.error) { showToast(data.error || 'Error al cargar'); return; }
        state.filename = data.filename;
        fileName.textContent = file.name;
        fileMeta.textContent = `${data.rows} filas · ${data.cols} columnas`;
        fileInfo.style.display = 'flex';
        populateSelectors(data.columns);
        stepCols.style.display = 'block';
        stepCols.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } catch { showToast('Error de conexión al subir el archivo.'); }
    finally { showLoader(false); }
}

function populateSelectors(columns) {
    [col1Sel, col2Sel].forEach(sel => {
        sel.innerHTML = '<option value="">— Selecciona columna —</option>';
        columns.forEach(c => {
            const o = document.createElement('option');
            o.value = c; o.textContent = c;
            sel.appendChild(o);
        });
    });
}

[col1Sel, col2Sel].forEach(sel =>
    sel.addEventListener('change', () => { btnAnalyze.disabled = !(col1Sel.value && col2Sel.value); }));

/* ── Analyze ──────────────────────────────────────────── */
btnAnalyze.addEventListener('click', async () => {
    if (!state.filename || !col1Sel.value || !col2Sel.value) return;
    showLoader(true);
    results.style.display = 'none';
    destroyCharts();
    try {
        const res  = await fetch('/api/analyze', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                filename:       state.filename,
                col1:           col1Sel.value,
                col2:           col2Sel.value,
                auto_bin:       autoBinChk.checked
            })
        });
        const data = await res.json();
        if (!res.ok || data.error) { showToast(data.error || 'Error en el análisis'); return; }
        renderResults(data);
        results.style.display = 'block';
        results.scrollIntoView({ behavior: 'smooth' });
    } catch { showToast('Error de conexión durante el análisis.'); }
    finally { showLoader(false); }
});

/* ── View toggle ──────────────────────────────────────── */
function showView(v) {
    state.currentView = v;
    document.getElementById('btnStepView').classList.toggle('active',  v === 'steps');
    document.getElementById('btnTableView').classList.toggle('active', v === 'tables');
    document.getElementById('view-steps').style.display  = v === 'steps'  ? 'block' : 'none';
    document.getElementById('view-tables').style.display = v === 'tables' ? 'block' : 'none';
}

/* ── Render all results ───────────────────────────────── */
function renderResults(d) {
    renderCoerceMessages(d.messages || []);
    renderCards(d);
    renderDecision(d);
    renderSteps(d.steps);
    renderTable('contingencyTable',  d.contingency, false);
    renderTable('expectedTable',     d.expected, true);
    renderPctTable(d.contingency_pct);
    renderExpectedWarning(d.chi_square);
    renderInterpretation(d);
    renderCharts(d);
    showView('steps');
    activateTab('contingency');
}

/* ── Coerce messages ──────────────────────────────────── */
function renderCoerceMessages(msgs) {
    const el = document.getElementById('coerceMessages');
    el.innerHTML = msgs.map(m => `
        <div class="msg-banner ${m.type}">
            <span class="msg-banner-icon">${m.type === 'info' ? 'ℹ️' : '⚠️'}</span>
            <span>${escHtml(m.text)}</span>
        </div>`).join('');
}

/* ── Cards ────────────────────────────────────────────── */
function renderCards(d) {
    const pVal = d.chi_square.p_value;
    const pStr = pVal < 0.0001 ? '< 0.0001' : pVal.toFixed(4);
    const cards = [
        { label: 'N observaciones', value: d.meta.n, sub: `${d.meta.missing} faltantes eliminados` },
        { label: 'χ² estadístico',  value: d.chi_square.statistic.toFixed(3), sub: `gl = ${d.chi_square.dof}` },
        { label: 'Valor p',         value: pStr, sub: d.hypothesis.significant ? '✓ Significativo α=0.05' : '✗ No significativo' },
        { label: 'V de Cramer',     value: d.cramers_v.value.toFixed(3), sub: d.cramers_v.interpretation.strength }
    ];
    document.getElementById('summaryCards').innerHTML = cards.map((c, i) =>
        `<div class="card" style="animation-delay:${i*0.07}s">
            <div class="card-label">${c.label}</div>
            <div class="card-value">${c.value}</div>
            <div class="card-sub">${c.sub}</div>
        </div>`).join('');
}

/* ── Decision box ─────────────────────────────────────── */
function renderDecision(d) {
    const box = document.getElementById('decisionBox');
    const sig = d.hypothesis.significant;
    box.className = `decision-box ${sig ? 'significant' : 'not-significant'}`;
    box.innerHTML = `
        <div class="decision-title">${sig ? '✓ Asociación estadísticamente significativa' : '✗ Sin evidencia de asociación'}</div>
        <div class="decision-text">${d.hypothesis.conclusion}</div>`;
}

/* ═══════════════════════════════════════════════════════
   PASO A PASO RENDERING
   ═══════════════════════════════════════════════════════ */
function renderSteps(steps) {
    const track = document.getElementById('stepsTrack');
    track.innerHTML = '';
    steps.forEach((step, idx) => {
        const card = document.createElement('div');
        card.className = 'step-card';
        card.style.animationDelay = `${idx * 0.06}s`;

        const badgeClass = idx === 0 ? '' : 'done';
        card.innerHTML = `
            <div class="step-card-header" onclick="toggleStep(this)">
                <div class="step-card-title">
                    <span class="step-badge ${badgeClass}">${step.id.replace('step','P')}</span>
                    <span>${step.title}</span>
                </div>
                <span class="step-chevron">▾</span>
            </div>
            <div class="step-card-body">
                ${renderStepBody(step)}
            </div>`;

        // Open first step by default
        if (idx === 0) card.classList.add('open');
        track.appendChild(card);
    });

    // Animate Cramér bar after DOM insert
    setTimeout(() => {
        const bar = document.getElementById('cramerBarStep');
        if (bar) bar.style.width = bar.dataset.target;
    }, 400);
}

function toggleStep(header) {
    const card = header.closest('.step-card');
    const wasOpen = card.classList.contains('open');
    card.classList.toggle('open', !wasOpen);
    // If step8 Cramér bar, animate
    if (!wasOpen) {
        setTimeout(() => {
            const bar = document.getElementById('cramerBarStep');
            if (bar) bar.style.width = bar.dataset.target;
        }, 150);
    }
}

function renderStepBody(step) {
    let html = '';

    // Description
    if (step.description) {
        html += `<p class="step-desc">${step.description}</p>`;
    }

    // Formula box
    const formulaKey = step.type === 'cramers' ? 'formula_numeric' : 'formula';
    if (step[formulaKey] || step.formula) {
        html += `<div class="formula-box"><span>📐</span><span>${step.formula_numeric || step.formula}</span></div>`;
    }

    switch (step.type) {

        case 'info_table':
            html += `<div class="table-scroll"><table class="info-table">`;
            step.table.rows.forEach(row => {
                html += `<tr><td>${escHtml(row[0])}</td><td>${escHtml(row[1])}</td></tr>`;
            });
            html += `</table></div>`;
            break;

        case 'contingency':
        case 'formula_table': {
            const { headers, rows, total_row_idx } = step.table;
            html += `<div class="table-scroll"><table class="stat-table"><thead><tr>`;
            headers.forEach((h, i) => {
                html += `<th class="${i===0?'row-header':''}">${typeof h === 'string' ? escHtml(h) : h}</th>`;
            });
            html += `</tr></thead><tbody>`;
            rows.forEach((row, ri) => {
                const isTotalRow = ri === total_row_idx;
                html += `<tr class="${isTotalRow ? 'total-row' : ''}">`;
                row.forEach((cell, ci) => {
                    const cls = ci === 0 ? 'row-header' : (ci === row.length-1 && step.type==='contingency' ? 'total-col' : '');
                    html += `<td class="${cls}">${escHtml(String(cell))}</td>`;
                });
                html += '</tr>';
            });
            html += `</tbody></table></div>`;

            // Assumption for step3
            if (step.assumption !== undefined) {
                const a = step.assumption;
                const ok = a.ok;
                html += `<div class="assumption-badge ${ok?'ok':'warning'}">
                    ${ok ? '✓' : '⚠️'} ${a.low_cells} de ${a.total_cells} celdas con E < 5 (${a.pct}%)
                    ${ok ? '— supuesto cumplido' : '— supuesto incumplido, resultados pueden no ser fiables'}
                </div>`;
            }
            break;
        }

        case 'contrib_table': {
            const { headers, rows } = step.table;
            // find max contrib for coloring
            let maxContrib = 0;
            rows.forEach(row => row.slice(1).forEach(cell => { if (typeof cell === 'object') maxContrib = Math.max(maxContrib, cell.value); }));

            html += `<div class="table-scroll"><table class="stat-table"><thead><tr>`;
            headers.forEach((h, i) => html += `<th class="${i===0?'row-header':''}">${escHtml(String(h))}</th>`);
            html += `</tr></thead><tbody>`;
            rows.forEach(row => {
                html += '<tr>';
                row.forEach((cell, ci) => {
                    if (ci === 0) {
                        html += `<td class="row-header">${escHtml(String(cell))}</td>`;
                    } else {
                        const pct = cell.value / maxContrib;
                        const cls = pct > 0.66 ? 'high' : pct > 0.33 ? 'mid' : 'low';
                        html += `<td>
                            <div class="contrib-cell-wrap">
                                <span class="contrib-formula">${escHtml(cell.formula)}</span>
                                <span class="contrib-value ${cls}">${cell.value.toFixed(4)}</span>
                            </div>
                        </td>`;
                    }
                });
                html += '</tr>';
            });
            html += `</tbody></table></div>`;
            html += `<div class="chi2-sum-row">
                Σ todas las contribuciones = <strong>χ² = ${step.chi2_sum}</strong>
            </div>`;
            break;
        }

        case 'formula_result':
            html += `<div class="formula-result-display">
                <div class="formula-result-symbol">${step.symbol} =</div>
                <div class="formula-result-value">${step.result}</div>
                <div class="formula-result-expr">${step.formula}</div>
            </div>`;
            break;

        case 'decision': {
            const sig = step.significant;
            const pStr = step.p_value < 0.0001 ? '< 0.0001' : step.p_value.toFixed(6);
            html += `<div class="decision-grid">
                <div class="decision-cell">
                    <div class="decision-cell-label">Estadístico χ²(${step.dof})</div>
                    <div class="decision-cell-val" style="color:var(--accent)">${step.chi2}</div>
                </div>
                <div class="decision-cell">
                    <div class="decision-cell-label">Valor p</div>
                    <div class="decision-cell-val" style="color:${sig?'var(--blue)':'var(--red)'}">${pStr}</div>
                </div>
                <div class="decision-cell">
                    <div class="decision-cell-label">Nivel α</div>
                    <div class="decision-cell-val">${step.alpha}</div>
                </div>
                <div class="decision-cell">
                    <div class="decision-cell-label">Decisión</div>
                    <div class="decision-cell-val" style="color:${sig?'var(--blue)':'var(--red)'}">${sig ? 'Rechazar H₀' : 'No rechazar H₀'}</div>
                </div>
            </div>
            <div class="decision-conclusion ${sig?'sig':'nosig'}">
                ${sig
                    ? `<strong>Se rechaza H₀.</strong> Con p = ${pStr} &lt; α = ${step.alpha}, existe evidencia estadística de asociación entre las variables.`
                    : `<strong>No se rechaza H₀.</strong> Con p = ${pStr} ≥ α = ${step.alpha}, no hay evidencia suficiente para afirmar asociación.`
                }
            </div>`;
            break;
        }

        case 'cramers': {
            const v     = step.value;
            const interp = step.interpretation;
            const pct   = Math.min(100, v * 100);
            html += `
            <div class="cramers-display">
                <div class="cramers-row">
                    <span class="cramers-val">${v.toFixed(4)}</span>
                    <span class="cramers-label">V de Cramer</span>
                </div>
                <div class="cramers-bar-wrap">
                    <div class="cramers-bar" id="cramerBarStep"
                         data-target="${pct.toFixed(1)}%"
                         style="width:0%; background:${interp.color}">
                    </div>
                </div>
                <div class="cramers-scale">
                    <span>0 — Sin asociación</span>
                    <span>0.5</span>
                    <span>1 — Perfecta</span>
                </div>
                <div class="cramers-strength" style="color:${interp.color}; border-color:${interp.color}; background:${interp.color}22">
                    ${interp.strength}
                </div>
            </div>
            <p class="step-desc" style="margin-top:0.75rem; margin-bottom:0">${interp.description}</p>
            `;
            break;
        }
    }

    return html;
}

/* ── Tables view ──────────────────────────────────────── */
function renderTable(targetId, tableData, isExpected) {
    const { index, columns, values, row_totals, col_totals, grand_total } = tableData;
    let html = '<table class="stat-table"><thead><tr><th class="row-header"></th>';
    columns.forEach(c => html += `<th>${escHtml(String(c))}</th>`);
    html += '<th class="total-col">Total</th></tr></thead><tbody>';
    values.forEach((row, ri) => {
        html += `<tr><td class="row-header">${escHtml(String(index[ri]))}</td>`;
        row.forEach(v => {
            const low = isExpected && v < 5;
            html += `<td class="${low ? 'cell-low' : ''}">${isExpected ? Number(v).toFixed(2) : v}</td>`;
        });
        html += `<td class="total-col">${!isExpected && row_totals ? row_totals[ri] : '—'}</td></tr>`;
    });
    if (!isExpected && col_totals) {
        html += '<tr class="total-row"><td class="row-header">Total</td>';
        col_totals.forEach(t => html += `<td>${t}</td>`);
        html += `<td class="total-col">${grand_total}</td></tr>`;
    }
    html += '</tbody></table>';
    document.getElementById(targetId).innerHTML = html;
}

function renderPctTable(tableData) {
    const { index, columns, values } = tableData;
    let html = '<table class="stat-table"><thead><tr><th class="row-header"></th>';
    columns.forEach(c => html += `<th>${escHtml(String(c))}</th>`);
    html += '<th class="total-col">Total</th></tr></thead><tbody>';
    values.forEach((row, ri) => {
        html += `<tr><td class="row-header">${escHtml(String(index[ri]))}</td>`;
        row.forEach(v => html += `<td class="cell-pct">${v}%</td>`);
        html += '<td class="total-col">100%</td></tr>';
    });
    html += '</tbody></table>';
    document.getElementById('percentagesTable').innerHTML = html;
}

function renderExpectedWarning(chi) {
    const el = document.getElementById('expectedWarning');
    if (chi.warning) {
        el.innerHTML = `<div class="decision-box not-significant" style="margin-top:1rem">
            <div class="decision-title">⚠ Supuesto incumplido</div>
            <div class="decision-text">${chi.low_expected_pct}% de celdas con E &lt; 5. Considera agrupar categorías o usar la prueba exacta de Fisher.</div>
        </div>`;
    } else {
        el.innerHTML = `<div class="decision-box significant" style="margin-top:1rem">
            <div class="decision-title">✓ Supuesto cumplido</div>
            <div class="decision-text">Todas las frecuencias esperadas son ≥ 5.</div>
        </div>`;
    }
}

function renderInterpretation(d) {
    const v = d.cramers_v;
    document.getElementById('interpretationContent').innerHTML = `
        <div class="interp-block">
            <div class="interp-heading">Hipótesis del contraste</div>
            <div class="interp-text">
                <strong>H₀:</strong> "${escHtml(d.meta.col1)}" y "${escHtml(d.meta.col2)}" son independientes.<br>
                <strong>H₁:</strong> Existe asociación entre las variables.<br><br>
                χ²(${d.chi_square.dof}) = ${d.chi_square.statistic.toFixed(4)}, p = ${d.chi_square.p_value.toFixed(6)}
            </div>
        </div>
        <div class="interp-block">
            <div class="interp-heading">
                V de Cramer
                <span class="interp-badge">V = ${v.value.toFixed(4)}</span>
                <span class="interp-badge" style="color:${v.interpretation.color}; border-color:${v.interpretation.color}">${v.interpretation.strength}</span>
            </div>
            <div class="interp-text">${v.interpretation.description}</div>
            <div class="cramers-bar-wrap-sm">
                <div class="cramers-bar-sm" id="cramersBarTab" style="width:0%; background:${v.interpretation.color}"></div>
            </div>
        </div>
        <div class="interp-block">
            <div class="interp-heading">Conclusión</div>
            <div class="interp-text">
                Con χ²(${d.chi_square.dof}) = ${d.chi_square.statistic.toFixed(3)}, p = ${d.chi_square.p_value.toFixed(4)},
                V = ${v.value.toFixed(4)} (${v.interpretation.strength.toLowerCase()}):
                ${d.hypothesis.significant
                    ? `<strong>se concluye asociación estadísticamente significativa</strong> entre la modalidad y la satisfacción.`
                    : `<strong>no se encontró evidencia de asociación</strong> entre las variables (α = 0.05).`
                }
            </div>
        </div>`;

    // Animate when tab opens
    document.querySelector('[data-tab="interpretation"]').addEventListener('click', () => {
        setTimeout(() => {
            const bar = document.getElementById('cramersBarTab');
            if (bar) bar.style.width = `${Math.min(100, v.value * 100)}%`;
        }, 150);
    }, { once: false });
}

/* ── Charts ───────────────────────────────────────────── */
const PALETTE = ['#c8f53a','#4b8fff','#ff8c42','#a855f7','#22d3ee','#f472b6','#34d399','#fb923c'];

function destroyCharts() { state.charts.forEach(c => c.destroy()); state.charts = []; }

function renderCharts(d) {
    destroyCharts();
    const makeChart = (id, distObj) => {
        const ctx = document.getElementById(id).getContext('2d');
        const labels = Object.keys(distObj);
        const values = Object.values(distObj);
        state.charts.push(new Chart(ctx, {
            type: 'bar',
            data: {
                labels,
                datasets: [{
                    data: values,
                    backgroundColor: labels.map((_,i) => PALETTE[i%PALETTE.length]+'cc'),
                    borderColor:     labels.map((_,i) => PALETTE[i%PALETTE.length]),
                    borderWidth: 1.5, borderRadius: 6
                }]
            },
            options: {
                responsive: true,
                plugins: {
                    legend: { display: false },
                    tooltip: { backgroundColor:'#1c1c27', titleColor:'#e8e8f0', bodyColor:'#7a7a9a', borderColor:'#2a2a3a', borderWidth:1 }
                },
                scales: {
                    x: { ticks:{ color:'#7a7a9a', font:{family:'DM Sans',size:12} }, grid:{color:'#2a2a3a'} },
                    y: { beginAtZero:true, ticks:{ color:'#7a7a9a', font:{family:'DM Mono',size:11} }, grid:{color:'#2a2a3a'} }
                }
            }
        }));
    };
    makeChart('chartCol1', d.distributions.col1);
    makeChart('chartCol2', d.distributions.col2);
}

/* ── Tabs (table view) ────────────────────────────────── */
document.querySelectorAll('.tab').forEach(tab =>
    tab.addEventListener('click', () => activateTab(tab.dataset.tab)));

function activateTab(name) {
    document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.dataset.tab === name));
    document.querySelectorAll('.tab-panel').forEach(p => p.classList.toggle('active', p.id === `tab-${name}`));
}

/* ── Reset ────────────────────────────────────────────── */
btnReset.addEventListener('click', () => {
    state.filename = null;
    fileInfo.style.display = 'none';
    stepCols.style.display = 'none';
    results.style.display = 'none';
    fileInput.value = '';
    document.getElementById('coerceMessages').innerHTML = '';
    col1Sel.innerHTML = col2Sel.innerHTML = '<option value="">— Selecciona columna —</option>';
    btnAnalyze.disabled = true;
    destroyCharts();
    window.scrollTo({ top: 0, behavior: 'smooth' });
});

/* ── Helpers ──────────────────────────────────────────── */
function showLoader(show) { loader.style.display = show ? 'flex' : 'none'; }
function showToast(msg) {
    const t = document.createElement('div');
    t.className = 'toast'; t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 4500);
}
function escHtml(str) {
    return String(str)
        .replace(/&/g,'&amp;').replace(/</g,'&lt;')
        .replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}