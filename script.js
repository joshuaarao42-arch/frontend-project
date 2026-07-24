const API_BASE_URL = 'https://api.example.com/v1';

// Flip to false once the real backend is live and tested
const USE_MOCK_DATA = true;

let currentAnalysisResult = null;
let historyStore = JSON.parse(localStorage.getItem('cdo_fact_history')) || [];
let lineChartInstance = null;
let donutChartInstance = null;

const claimInput = document.getElementById('claimInput');
const categorySelect = document.getElementById('categorySelect');
const charCount = document.getElementById('charCount');
const analyzeBtn = document.getElementById('analyzeBtn');

const resultPanel = document.getElementById('resultPanel');
const verdictBadge = document.getElementById('verdictBadge');
const processingTime = document.getElementById('processingTime');
const confidenceText = document.getElementById('confidenceText');
const confidenceBar = document.getElementById('confidenceBar');
const explanationText = document.getElementById('explanationText');
const evidenceList = document.getElementById('evidenceList');

const historyWrap = document.getElementById('historyWrap');
const historyList = document.getElementById('historyList');
const toast = document.getElementById('toast');

const feedbackBlock = document.getElementById('feedbackBlock');
const feedbackChoices = document.getElementById('feedbackChoices');
const feedbackYes = document.getElementById('feedbackYes');
const feedbackNo = document.getElementById('feedbackNo');
const feedbackDetail = document.getElementById('feedbackDetail');
const feedbackComment = document.getElementById('feedbackComment');
const feedbackSubmitBtn = document.getElementById('feedbackSubmitBtn');
const feedbackThanks = document.getElementById('feedbackThanks');

let selectedFeedbackValue = null;

const statTotalVal = document.getElementById('statTotalVal');
const statTotalTrend = document.getElementById('statTotalTrend');
const statTopCatVal = document.getElementById('statTopCatVal');
const statCatTrend = document.getElementById('statCatTrend');
const statCredVal = document.getElementById('statCredVal');
const statCredTrend = document.getElementById('statCredTrend');
const statFakeVal = document.getElementById('statFakeVal');
const statFakeTrend = document.getElementById('statFakeTrend');
const topicsTableBody = document.getElementById('topicsTableBody');

document.addEventListener('DOMContentLoaded', () => {
  renderHistory();

  claimInput.addEventListener('input', () => {
    const count = claimInput.value.length;
    charCount.textContent = `${count} / 800`;
  });

  claimInput.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      analyzeClaim();
    }
  });
});

function toggleAnalyticsSection() {
  const wrap = document.querySelector('.dashboard-wrap');
  const isExpanded = wrap.classList.toggle('open');

  if (isExpanded) {
    fetchLiveAnalytics();
  }
}

async function analyzeClaim() {
  const claimText = claimInput.value.trim();
  const category = categorySelect.value;

  if (!claimText) {
    showToast('Please enter a news claim first.');
    claimInput.focus();
    return;
  }

  setLoadingState(true);
  const startTime = performance.now();

  try {
    let data;

    if (USE_MOCK_DATA) {
      // Mock mode: simulate network delay so the loading state is visible
      await new Promise((resolve) => setTimeout(resolve, 1100));
      data = generateMockAnalysis(claimText, category);
    } else {
      // Real backend call
      const response = await fetch(`${API_BASE_URL}/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ claim: claimText, category: category || null })
      });

      if (!response.ok) {
        // Try to read a backend-provided error message, fall back to status text
        let backendMessage = '';
        try {
          const errBody = await response.json();
          backendMessage = errBody.message || errBody.error || '';
        } catch (_) { /* body wasn't JSON, ignore */ }

        throw new Error(backendMessage || `Server responded with ${response.status}`);
      }

      data = await response.json();
    }

    const endTime = performance.now();
    const duration = ((endTime - startTime) / 1000).toFixed(1) + 's';

    currentAnalysisResult = { ...data, timeTaken: duration, rawInput: claimText };
    renderResult(currentAnalysisResult);

    saveToHistory({
      id: Date.now(),
      claim: claimText,
      verdict: data.verdict,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    });

  } catch (error) {
    console.error('Error during credibility check:', error);
    if (error.name === 'TypeError') {
      // fetch throws a TypeError on network failure (server down, CORS, offline, etc.)
      showToast('Cannot reach the credibility service. Is the backend running?');
    } else {
      showToast(error.message || 'Failed to connect to credibility service.');
    }
  } finally {
    setLoadingState(false);
  }
}

async function fetchLiveAnalytics() {
  try {
    let data;

    if (USE_MOCK_DATA) {
      data = generateMockAnalytics();
    } else {
      const response = await fetch(`${API_BASE_URL}/analytics`);
      if (!response.ok) throw new Error(`Server responded with ${response.status}`);
      data = await response.json();
    }

    statTotalVal.textContent = data.stats.total_searches;
    statTotalTrend.textContent = data.stats.total_trend;
    statTotalTrend.className = `badge-tag ${data.stats.total_trend.includes('▲') ? 'up' : 'down'}`;

    statTopCatVal.textContent = data.stats.top_category;
    statCatTrend.textContent = data.stats.cat_trend;
    statCatTrend.className = `badge-tag ${data.stats.cat_trend.includes('▲') ? 'up' : 'down'}`;

    statCredVal.textContent = data.stats.credibility_rate;
    statCredTrend.textContent = data.stats.cred_trend;
    statCredTrend.className = `badge-tag ${data.stats.cred_trend.includes('▲') ? 'up' : 'down'}`;

    statFakeVal.textContent = data.stats.fake_rate;
    statFakeTrend.textContent = data.stats.fake_trend;
    statFakeTrend.className = `badge-tag ${data.stats.fake_trend.includes('▲') ? 'up' : 'down'}`;

    renderLineChart(data.chart_trends);
    renderDonutChart(data.chart_distribution);

    topicsTableBody.innerHTML = '';
    data.topics.forEach((topic) => {
      const tr = document.createElement('tr');
      tr.onclick = () => {
        claimInput.value = topic.query;
        charCount.textContent = `${topic.query.length} / 800`;
        analyzeClaim();
      };

      tr.innerHTML = `
        <td class="topic-name">${escapeHtml(topic.query)}</td>
        <td><span class="cat-pill">${escapeHtml(topic.category)}</span></td>
        <td class="font-mono">${topic.count}</td>
        <td><span class="verdict-sm ${topic.verdict}">${topic.verdict.replace('-', ' ').toUpperCase()}</span></td>
      `;
      topicsTableBody.appendChild(tr);
    });

  } catch (error) {
    console.warn('Analytics server offline:', error);
  }
}

function renderLineChart(trendData) {
  const ctx = document.getElementById('lineChartCanvas').getContext('2d');
  
  if (lineChartInstance) lineChartInstance.destroy();

  lineChartInstance = new Chart(ctx, {
    type: 'line',
    data: {
      labels: trendData.labels,
      datasets: [
        {
          label: 'Search Volume',
          data: trendData.values,
          borderColor: '#1e50e2',
          backgroundColor: 'rgba(30, 80, 226, 0.08)',
          borderWidth: 2.5,
          tension: 0.4,
          fill: true,
          pointRadius: 3,
          pointHoverRadius: 6
        },
        {
          label: 'Verified Baseline',
          data: trendData.baseline_values,
          borderColor: '#93c5fd',
          borderWidth: 1.5,
          borderDash: [4, 4],
          tension: 0.4,
          fill: false,
          pointRadius: 0
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { grid: { display: false }, ticks: { font: { family: 'JetBrains Mono', size: 10 } } },
        y: { grid: { color: '#f1f5f9' }, ticks: { font: { family: 'JetBrains Mono', size: 10 } } }
      }
    }
  });
}

function renderDonutChart(distData) {
  const ctx = document.getElementById('donutChartCanvas').getContext('2d');

  if (donutChartInstance) donutChartInstance.destroy();

  donutChartInstance = new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels: distData.labels,
      datasets: [{
        data: distData.values,
        backgroundColor: ['#86efac', '#93c5fd', '#fef08a', '#cbd5e1', '#38bdf8', '#f472b6'],
        borderWidth: 2,
        borderColor: '#ffffff'
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: 'right',
          labels: { font: { family: 'Inter', size: 10 }, boxWidth: 10 }
        }
      },
      cutout: '68%'
    }
  });
}

function renderResult(data) {
  resetFeedbackUI();

  verdictBadge.className = 'verdict ' + data.verdict;
  verdictBadge.textContent = data.verdict.replace('-', ' ').toUpperCase();

  processingTime.textContent = data.timeTaken;
  confidenceText.textContent = `${data.confidence}%`;
  confidenceBar.style.width = `${data.confidence}%`;

  explanationText.textContent = data.explanation;

  evidenceList.innerHTML = '';
  data.evidence.forEach((item, index) => {
    const li = document.createElement('li');
    const sourceHtml = item.url 
      ? `<a href="${item.url}" target="_blank" rel="noopener">${escapeHtml(item.source)} ↗</a>`
      : escapeHtml(item.source);

    li.innerHTML = `
      <div class="ev-icon">${index + 1}</div>
      <div>
        <div class="ev-source">${sourceHtml}</div>
        <div class="ev-text">${escapeHtml(item.text)}</div>
        <div class="ev-meta">
          <span class="reliability">${item.reliability} Verified</span>
        </div>
      </div>
    `;
    evidenceList.appendChild(li);
  });

  resultPanel.classList.add('show');
  resultPanel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function resetFeedbackUI() {
  selectedFeedbackValue = null;
  feedbackYes.classList.remove('selected');
  feedbackNo.classList.remove('selected');
  feedbackDetail.classList.remove('show');
  feedbackThanks.classList.remove('show');
  feedbackChoices.style.display = 'flex';
  feedbackComment.value = '';
  feedbackSubmitBtn.disabled = false;
  feedbackSubmitBtn.textContent = 'Submit feedback';
}

function selectFeedback(value) {
  selectedFeedbackValue = value;
  feedbackYes.classList.toggle('selected', value === 'correct');
  feedbackNo.classList.toggle('selected', value === 'incorrect');
  feedbackDetail.classList.add('show');
}

async function submitFeedback() {
  if (!selectedFeedbackValue || !currentAnalysisResult) return;

  const payload = {
    claim: currentAnalysisResult.rawInput,
    verdict: currentAnalysisResult.verdict,
    confidence: currentAnalysisResult.confidence,
    feedback: selectedFeedbackValue,          // "correct" | "incorrect"
    comment: feedbackComment.value.trim() || null,
    timestamp: new Date().toISOString()
  };

  feedbackSubmitBtn.disabled = true;
  feedbackSubmitBtn.textContent = 'Sending...';

  try {
    if (USE_MOCK_DATA) {
      // Mock mode: just simulate a short delay
      await new Promise((resolve) => setTimeout(resolve, 500));
    } else {
      const response = await fetch(`${API_BASE_URL}/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (!response.ok) throw new Error(`Server responded with ${response.status}`);
    }

    feedbackChoices.style.display = 'none';
    feedbackDetail.classList.remove('show');
    feedbackThanks.classList.add('show');

  } catch (error) {
    console.error('Error submitting feedback:', error);
    showToast('Failed to send feedback. Please try again.');
    feedbackSubmitBtn.disabled = false;
    feedbackSubmitBtn.textContent = 'Submit feedback';
  }
}

function filterTopicsTable() {
  const input = document.getElementById('topicSearchInput').value.toLowerCase();
  const rows = document.querySelectorAll('#topicsTableBody tr');

  rows.forEach((row) => {
    const text = row.textContent.toLowerCase();
    row.style.display = text.includes(input) ? '' : 'none';
  });
}

function setLoadingState(isLoading) {
  if (isLoading) {
    analyzeBtn.disabled = true;
    analyzeBtn.innerHTML = `
      <div class="dots"><span></span><span></span><span></span></div>
      Analyzing live sources...
    `;
  } else {
    analyzeBtn.disabled = false;
    analyzeBtn.innerHTML = `
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
      Analyze credibility
    `;
  }
}

function resetForm() {
  claimInput.value = '';
  categorySelect.value = '';
  charCount.textContent = '0 / 800';
  resultPanel.classList.remove('show');
  currentAnalysisResult = null;
  resetFeedbackUI();
  claimInput.focus();
}

function saveToHistory(item) {
  historyStore.unshift(item);
  if (historyStore.length > 5) historyStore.pop();
  localStorage.setItem('cdo_fact_history', JSON.stringify(historyStore));
  renderHistory();
}

function renderHistory() {
  if (historyStore.length === 0) {
    historyWrap.style.display = 'none';
    return;
  }

  historyWrap.style.display = 'block';
  historyList.innerHTML = '';

  historyStore.forEach((item) => {
    const div = document.createElement('div');
    div.className = 'history-item';
    div.onclick = () => {
      claimInput.value = item.claim;
      charCount.textContent = `${item.claim.length} / 800`;
      analyzeClaim();
    };

    div.innerHTML = `
      <div class="history-badge ${item.verdict}"></div>
      <div class="history-text">${escapeHtml(item.claim)}</div>
      <div class="history-time">${item.timestamp}</div>
    `;
    historyList.appendChild(div);
  });
}

function clearHistory() {
  historyStore = [];
  localStorage.removeItem('cdo_fact_history');
  renderHistory();
  showToast('History cleared');
}

function copyResult() {
  if (!currentAnalysisResult) return;

  const textToCopy = `
[CDO Fact-Check Result]
Claim: "${currentAnalysisResult.rawInput}"
Verdict: ${currentAnalysisResult.verdict.toUpperCase()}
Confidence: ${currentAnalysisResult.confidence}%
Explanation: ${currentAnalysisResult.explanation}
  `.trim();

  navigator.clipboard.writeText(textToCopy).then(() => {
    showToast('Result copied to clipboard!');
  }).catch(() => {
    showToast('Failed to copy.');
  });
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add('show');
  setTimeout(() => { toast.classList.remove('show'); }, 2500);
}

function escapeHtml(str) {
  return str.replace(/[&<>"']/g, (m) => {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[m];
  });
}

function generateMockAnalysis(claim, category) {
  return {
    verdict: 'credible',
    confidence: 94,
    explanation: `Cross-referenced against verified live news indexes for Cagayan de Oro. Statements match official bulletins issued for local ${category || 'public'} advisories.`,
    evidence: [
      {
        source: 'CDO City Information Office',
        url: 'https://cagayandeoro.gov.ph',
        text: 'Press release confirms details matching the submitted news claim.',
        reliability: '99%'
      },
      {
        source: 'Mindanao Post (Verified Media)',
        url: 'https://example.com/news',
        text: 'Corroborating on-ground reporting confirms accuracy.',
        reliability: '92%'
      }
    ]
  };
}

function generateMockAnalytics() {
  return {
    stats: {
      total_searches: '4,635',
      total_trend: '▼ 12%',
      top_category: 'Weather',
      cat_trend: '▲ 24%',
      credibility_rate: '78.4%',
      cred_trend: '▲ 7%',
      fake_rate: '21.6%',
      fake_trend: '▼ 18%'
    },
    chart_trends: {
      labels: ['25 Nov', '26 Nov', '27 Nov', '28 Nov', '29 Nov', '30 Nov', '1 Dec'],
      values: [700, 850, 1050, 720, 980, 1080, 740],
      baseline_values: [610, 640, 750, 1050, 540, 700, 1060]
    },
    chart_distribution: {
      labels: ['Weather', 'Class', 'Traffic', 'Government', 'Social', 'Other'],
      values: [1076, 982, 968, 910, 897, 865]
    },
    topics: [
      { query: 'PAGASA Heavy Rainfall Warning CDO', category: 'Weather', count: '1,240', verdict: 'credible' },
      { query: 'City-wide Class Suspension Announcement', category: 'Class', count: '980', verdict: 'not-credible' },
      { query: 'Coastal Road Traffic Re-routing', category: 'Traffic', count: '850', verdict: 'credible' },
      { query: 'Local Subsidy Distribution Schedule', category: 'Government', count: '620', verdict: 'unverifiable' }
    ]
  };
}