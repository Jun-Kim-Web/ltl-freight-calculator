// 기록 저장 배열
let history = [];

// 로컬 스토리지에서 기록 불러오기
function loadHistoryFromStorage() {
    try {
        const savedHistory = localStorage.getItem('ltlCalculatorHistory');
        if (savedHistory) {
            history = JSON.parse(savedHistory);
            renderHistoryTable();
        }
    } catch (error) {
        console.warn('Failed to load history from storage:', error);
        history = [];
    }
}

// 로컬 스토리지에 기록 저장
function saveHistoryToStorage() {
    try {
        localStorage.setItem('ltlCalculatorHistory', JSON.stringify(history));
    } catch (error) {
        console.warn('Failed to save history to storage:', error);
    }
}

// 상수 정의
const VALIDATION_LIMITS = {
    MAX_VALUE: 10000,
    MIN_VALUE: 0.01,
    MAX_DIMENSION: 1000, // 최대 치수 (인치)
    MAX_WEIGHT: 10000    // 최대 무게 (파운드)
};

// LTL Class 기준: NMFC 13단계 밀도 기준 (Docket 2025-1, 2025-07-19 시행)
// 각 구간은 하한 포함 (예: 밀도 50 이상 → Class 50, 35 이상 50 미만 → Class 55)
const FREIGHT_CLASS_RANGES = [
    { minDensity: 50, class: 50 },
    { minDensity: 35, class: 55 },
    { minDensity: 30, class: 60 },
    { minDensity: 22.5, class: 65 },
    { minDensity: 15, class: 70 },
    { minDensity: 12, class: 85 },
    { minDensity: 10, class: 92.5 },
    { minDensity: 8, class: 100 },
    { minDensity: 6, class: 125 },
    { minDensity: 4, class: 175 },
    { minDensity: 2, class: 250 },
    { minDensity: 1, class: 300 }
];

// 부피 변환 상수 (in³ → ft³)
const CUBIC_INCHES_PER_CUBIC_FOOT = 1728;

// 입력값 검증 함수
function validateInput(value, fieldName, type = 'general') {
    if (isNaN(value) || value <= 0) {
        throw new Error(`Please enter a valid positive number for ${fieldName}`);
    }
    
    const maxValue = type === 'dimension' ? VALIDATION_LIMITS.MAX_DIMENSION : 
                    type === 'weight' ? VALIDATION_LIMITS.MAX_WEIGHT : 
                    VALIDATION_LIMITS.MAX_VALUE;
    
    if (value > maxValue) {
        throw new Error(`${fieldName} value is too large. Maximum value is ${maxValue.toLocaleString()}`);
    }
    
    if (value < VALIDATION_LIMITS.MIN_VALUE) {
        throw new Error(`${fieldName} value is too small. Minimum value is ${VALIDATION_LIMITS.MIN_VALUE}`);
    }
    
    return true;
}

// Google Analytics 이벤트 전송 (gtag가 없거나 차단된 경우 무시)
function trackEvent(name, params) {
    if (typeof window.gtag === 'function') {
        window.gtag('event', name, params);
    }
}

// LTL Class 결정 함수
function determineFreightClass(density) {
    for (const range of FREIGHT_CLASS_RANGES) {
        if (density >= range.minDensity) {
            return range.class;
        }
    }
    return 400; // 기본값 (가장 낮은 밀도)
}

// ---------- 팔레트 줄 (여러 팔레트 입력) ----------
const MAX_PALLET_ROWS = 20;
const MAX_QUANTITY = 100;
const PALLET_FIELDS = [
    { key: 'qty', label: 'Qty', placeholder: '1', step: '1', min: '1' },
    { key: 'length', label: 'Length (in)', placeholder: 'e.g., 48' },
    { key: 'width', label: 'Width (in)', placeholder: 'e.g., 40' },
    { key: 'height', label: 'Height (in)', placeholder: 'e.g., 36' },
    { key: 'weight', label: 'Weight each (lbs)', placeholder: 'e.g., 500' }
];

function getPalletRows() {
    return Array.from(document.querySelectorAll('#palletRows .pallet-row'));
}

function addPalletRow() {
    const container = document.getElementById('palletRows');
    if (!container) return;
    if (getPalletRows().length >= MAX_PALLET_ROWS) {
        alert(`You can add up to ${MAX_PALLET_ROWS} pallet lines.`);
        return;
    }

    const row = document.createElement('div');
    row.className = 'pallet-row';

    const head = document.createElement('div');
    head.className = 'pallet-row-head';
    const label = document.createElement('span');
    label.className = 'pallet-label';
    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'remove-pallet-btn';
    removeBtn.textContent = '✕ Remove';
    removeBtn.addEventListener('click', () => removePalletRow(row));
    head.append(label, removeBtn);

    const fields = document.createElement('div');
    fields.className = 'pallet-fields';
    PALLET_FIELDS.forEach(f => {
        const wrap = document.createElement('label');
        wrap.className = 'pallet-field';
        const text = document.createElement('span');
        text.textContent = f.label;
        const input = document.createElement('input');
        input.type = 'number';
        input.inputMode = 'decimal';
        input.dataset.field = f.key;
        input.placeholder = f.placeholder;
        input.min = f.min || '0';
        input.step = f.step || 'any';
        if (f.key === 'qty') input.value = '1';
        wrap.append(text, input);
        fields.appendChild(wrap);
    });

    row.append(head, fields);
    container.appendChild(row);
    renumberPalletRows();
    return row;
}

function removePalletRow(row) {
    if (getPalletRows().length <= 1) return;
    row.remove();
    renumberPalletRows();
}

function renumberPalletRows() {
    const rows = getPalletRows();
    rows.forEach((row, i) => {
        row.querySelector('.pallet-label').textContent = `Pallet line ${i + 1}`;
        const btn = row.querySelector('.remove-pallet-btn');
        btn.setAttribute('aria-label', `Remove pallet line ${i + 1}`);
        btn.hidden = rows.length <= 1;
    });
}

// 입력된 팔레트 줄을 읽고 검증 (완전히 빈 줄은 건너뜀)
function readPalletLines() {
    const lines = [];
    getPalletRows().forEach((row, i) => {
        const get = key => row.querySelector(`[data-field="${key}"]`).value.trim();
        const raw = { length: get('length'), width: get('width'), height: get('height'), weight: get('weight') };
        if (!raw.length && !raw.width && !raw.height && !raw.weight) return;

        const name = `Pallet line ${i + 1}`;
        const qtyText = get('qty');
        const qty = qtyText === '' ? 1 : Number(qtyText);
        if (!Number.isInteger(qty) || qty < 1 || qty > MAX_QUANTITY) {
            throw new Error(`${name}: Qty must be a whole number from 1 to ${MAX_QUANTITY}`);
        }

        const length = parseFloat(raw.length);
        const width = parseFloat(raw.width);
        const height = parseFloat(raw.height);
        const weight = parseFloat(raw.weight);
        validateInput(length, `${name} Length`, 'dimension');
        validateInput(width, `${name} Width`, 'dimension');
        validateInput(height, `${name} Height`, 'dimension');
        validateInput(weight, `${name} Weight`, 'weight');

        const unitVolume = (length * width * height) / CUBIC_INCHES_PER_CUBIC_FOOT;
        const density = weight / unitVolume;
        lines.push({
            qty, length, width, height, weight,
            totalVolume: unitVolume * qty,
            totalWeight: weight * qty,
            density,
            freightClass: determineFreightClass(density)
        });
    });

    if (lines.length === 0) {
        throw new Error('Please enter the length, width, height and weight of at least one pallet');
    }
    return lines;
}

function formatNumber(n) {
    return Number(n.toFixed(2)).toLocaleString('en-US');
}

function calculateFreightClass() {
    try {
        const lines = readPalletLines();

        // 전체 화물: 총 무게 ÷ 총 부피
        const totalPieces = lines.reduce((s, l) => s + l.qty, 0);
        const totalWeight = lines.reduce((s, l) => s + l.totalWeight, 0);
        const totalVolume = lines.reduce((s, l) => s + l.totalVolume, 0);
        const density = totalWeight / totalVolume;
        const freightClass = determineFreightClass(density);
        const multiLine = lines.length > 1;

        let lineTable = '';
        if (multiLine) {
            const rows = lines.map((l, i) => `
                <tr>
                    <td>${i + 1}</td>
                    <td>${l.qty} × ${l.length}" × ${l.width}" × ${l.height}"</td>
                    <td>${formatNumber(l.totalWeight)}</td>
                    <td>${l.totalVolume.toFixed(2)}</td>
                    <td>${l.density.toFixed(2)}</td>
                    <td>${l.freightClass}</td>
                </tr>`).join('');
            lineTable = `
            <div class="line-table-container">
                <table class="line-table">
                    <thead>
                        <tr><th>Line</th><th>Pallets</th><th>Weight (lbs)</th><th>Volume (ft³)</th><th>Density</th><th>Class</th></tr>
                    </thead>
                    <tbody>${rows}</tbody>
                </table>
            </div>
            <p class="result-note">The shipment class uses total weight ÷ total cubic feet. If the pallet lines are different commodities, your carrier may class each line separately.</p>`;
        }

        document.getElementById('result').innerHTML = `
            <h3>📦 Result</h3>
            <p><strong>${multiLine || totalPieces > 1 ? 'Shipment Freight Class' : 'Freight Class'}</strong>: ${freightClass}</p>
            <p><strong>Density</strong>: ${density.toFixed(2)} lbs/ft³</p>
            <p><strong>Volume</strong>: ${totalVolume.toFixed(2)} ft³</p>
            ${totalPieces > 1 ? `<p><strong>Total</strong>: ${totalPieces} pallets, ${formatNumber(totalWeight)} lbs</p>` : ''}
            ${lineTable}
            <p class="history-notice">✅ Calculation saved to history</p>
            <p class="result-note">Based on the NMFC 13-tier density scale (Docket 2025-1, effective July 19, 2025). Items with handling, stowability or liability concerns may carry a different class; your carrier confirms the final class.</p>
        `;

        // 기록 업데이트
        updateHistoryList(lines, totalWeight, totalVolume, density, freightClass);
        saveHistoryToStorage();

        // GA 이벤트: 계산 성공
        trackEvent('calculate_freight_class', {
            freight_class: String(freightClass),
            density: Number(density.toFixed(2)),
            pallet_lines: lines.length,
            total_pieces: totalPieces
        });
    } catch (error) {
        document.getElementById('result').innerHTML =
            `<p style="color: red;">⚠️ ${error.message}</p>`;

        // GA 이벤트: 입력 오류
        trackEvent('calculation_error', { error_message: error.message });
    }
}

function updateHistoryList(lines, totalWeight, volume, density, freightClass) {
    try {
        const dimensions = lines
            .map(l => `${l.qty > 1 ? l.qty + '× ' : ''}${l.length}" x ${l.width}" x ${l.height}"${lines.length > 1 ? ` @ ${l.weight} lbs` : ''}`)
            .join(' + ');
        history.push({
            id: history.length + 1,
            dimensions,
            weight: `${formatNumber(totalWeight)} lbs${lines.length > 1 || lines[0].qty > 1 ? ' total' : ''}`,
            volume: volume.toFixed(2),
            density: density.toFixed(2),
            class: freightClass
        });

        renderHistoryTable();
    } catch (error) {
        console.error('Error updating history:', error);
    }
}

function renderHistoryTable() {
    try {
        const tbody = document.getElementById('historyBody');
        if (!tbody) throw new Error('History table body not found');
        
        tbody.innerHTML = '';

        history.forEach(item => {
            const row = document.createElement('tr');
            row.innerHTML = `
                <td>${item.id}</td>
                <td>${item.dimensions}<br>${item.weight}</td>
                <td>${item.volume}</td>
                <td>${item.density}</td>
                <td>${item.class}</td>
            `;
            tbody.appendChild(row);
        });
    } catch (error) {
        console.error('Error rendering history table:', error);
    }
}

function resetHistory() {
    try {
        if (confirm("Clear all calculation history?")) {
            history = [];
            const tbody = document.getElementById('historyBody');
            if (tbody) tbody.innerHTML = '';
            saveHistoryToStorage(); // 로컬 스토리지도 초기화
        }
    } catch (error) {
        console.error('Error resetting history:', error);
    }
}

function copyHistory() {
    try {
        if (history.length === 0) {
            alert("No history to copy!");
            return;
        }

        let text = "Freight Class Calculation History\n\n";
        text += "No.\tDimensions\t\tWeight\tVolume\tDensity\tClass\n";
        text += "----------------------------------------------------------\n";
        
        history.forEach(item => {
            text += `${item.id}\t${item.dimensions}\t${item.weight}\t${item.volume}\t${item.density}\t${item.class}\n`;
        });

        navigator.clipboard.writeText(text)
            .then(() => {
                trackEvent('copy_history', { rows: history.length });
                alert("History copied as tab-separated text!");
            })
            .catch(err => {
                console.error("Copy failed:", err);
                alert("Failed to copy history. Please try again.");
            });
    } catch (error) {
        console.error('Error copying history:', error);
        alert("An error occurred while copying history.");
    }
}

// 페이지 로드 시 입력 필드 초기화 및 기록 불러오기
document.addEventListener('DOMContentLoaded', function() {
    // 첫 팔레트 줄 만들기
    const container = document.getElementById('palletRows');
    if (container) {
        container.innerHTML = '';
        addPalletRow();
        // 입력 칸에서 Enter를 누르면 계산
        container.addEventListener('keydown', e => {
            if (e.key === 'Enter' && e.target.tagName === 'INPUT') {
                e.preventDefault();
                calculateFreightClass();
            }
        });
    }

    // 저장된 기록 불러오기
    loadHistoryFromStorage();
});