// Global state
let currentSessionId = null;
let sessionData = null;

// DOM Elements
const uploadSection = document.getElementById('upload-section');
const resultsSection = document.getElementById('results-section');
const audioFileInput = document.getElementById('audio-file');
const uploadBtn = document.getElementById('upload-btn');
const uploadStatus = document.getElementById('upload-status');

const transcriptText = document.getElementById('transcript-text');
const summaryText = document.getElementById('summary-text');
const predictedQuestions = document.getElementById('predicted-questions');
const userQuestionInput = document.getElementById('user-question');
const askBtn = document.getElementById('ask-btn');
const qaStatus = document.getElementById('qa-status');
const qaHistory = document.getElementById('qa-history');

const printBtn = document.getElementById('print-btn');
const printTitle = document.getElementById('print-title');
const printBody = document.getElementById('print-body');

// Tab switching
const tabBtns = document.querySelectorAll('.tab-btn');
const tabContents = document.querySelectorAll('.tab-content');

tabBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    const tabName = btn.dataset.tab;

    // Remove active class from all tabs
    tabBtns.forEach(b => b.classList.remove('active'));
    tabContents.forEach(c => c.classList.remove('active'));

    // Add active class to clicked tab
    btn.classList.add('active');
    document.getElementById(`${tabName}-tab`).classList.add('active');

    // Update print preview when switching to export tab
    if (tabName === 'export') {
      updatePrintPreview();
    }
  });
});

// Upload handler
uploadBtn.addEventListener('click', async () => {
  const file = audioFileInput.files[0];

  if (!file) {
    showStatus(uploadStatus, 'error', '請選擇音檔');
    return;
  }

  const formData = new FormData();
  formData.append('audio', file);

  uploadBtn.disabled = true;
  showStatus(uploadStatus, 'info', '處理中... 這可能需要幾分鐘，請稍候');

  try {
    const response = await fetch('/api/upload', {
      method: 'POST',
      body: formData,
    });

    if (!response.ok) {
      let errorMessage = 'Upload failed';
      try {
        const error = await response.json();
        errorMessage = error.error || error.details || errorMessage;
      } catch (e) {
        // If response is not JSON, use status text
        errorMessage = response.statusText || errorMessage;
      }
      throw new Error(errorMessage);
    }

    const data = await response.json();
    currentSessionId = data.sessionId;
    sessionData = data;

    // Display results
    displayResults(data);

    showStatus(uploadStatus, 'success', '✓ 處理完成！');
    resultsSection.classList.remove('hidden');

    // Scroll to results
    resultsSection.scrollIntoView({ behavior: 'smooth' });

  } catch (error) {
    console.error('Upload error:', error);
    showStatus(uploadStatus, 'error', '處理失敗: ' + error.message);
  } finally {
    uploadBtn.disabled = false;
  }
});

// Display results
function displayResults(data) {
  // Transcript
  transcriptText.textContent = data.transcript;

  // Summary
  summaryText.innerHTML = formatMarkdown(data.summary);

  // Predicted Questions
  predictedQuestions.innerHTML = '';
  data.predictedQuestions.forEach(item => {
    const questionEl = document.createElement('div');
    questionEl.className = 'question-item';
    questionEl.innerHTML = `
      <div class="question">❓ ${item.question}</div>
      <div class="hint">💡 ${item.hint}</div>
    `;
    questionEl.addEventListener('click', () => {
      userQuestionInput.value = item.question;
      askQuestion();
      // Switch to Q&A tab
      document.querySelector('.tab-btn[data-tab="qa"]').click();
      userQuestionInput.focus();
    });
    predictedQuestions.appendChild(questionEl);
  });

  // Clear previous Q&A history
  qaHistory.innerHTML = '';
}

// Ask question handler
askBtn.addEventListener('click', askQuestion);
userQuestionInput.addEventListener('keypress', (e) => {
  if (e.key === 'Enter') {
    askQuestion();
  }
});

async function askQuestion() {
  const question = userQuestionInput.value.trim();

  if (!question) {
    showStatus(qaStatus, 'error', '請輸入問題');
    return;
  }

  if (!currentSessionId) {
    showStatus(qaStatus, 'error', '請先上傳音檔');
    return;
  }

  askBtn.disabled = true;
  showStatus(qaStatus, 'info', '思考中...');

  try {
    const response = await fetch('/api/qa', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        sessionId: currentSessionId,
        question: question,
      }),
    });

    if (!response.ok) {
      let errorMessage = 'Q&A failed';
      try {
        const error = await response.json();
        errorMessage = error.error || error.details || errorMessage;
      } catch (e) {
        errorMessage = response.statusText || errorMessage;
      }
      throw new Error(errorMessage);
    }

    const data = await response.json();

    // Add to history
    addQAToHistory(data);

    // Clear input and status
    userQuestionInput.value = '';
    showStatus(qaStatus, 'success', '✓ 回答完成');

    // Scroll to latest Q&A
    qaHistory.lastElementChild.scrollIntoView({ behavior: 'smooth' });

  } catch (error) {
    console.error('Q&A error:', error);
    showStatus(qaStatus, 'error', '回答失敗: ' + error.message);
  } finally {
    askBtn.disabled = false;
  }
}

// Add Q&A to history
function addQAToHistory(qaData) {
  const qaItem = document.createElement('div');
  qaItem.className = 'qa-item';

  let citationsHtml = '';
  if (qaData.citations && qaData.citations.length > 0) {
    citationsHtml = `
      <div class="qa-citations">
        <h4>📌 引用來源：</h4>
        ${qaData.citations.map(c => `<div class="citation">"${c}"</div>`).join('')}
      </div>
    `;
  }

  qaItem.innerHTML = `
    <div class="qa-question">Q: ${qaData.question}</div>
    <div class="qa-answer">A: ${qaData.answer}</div>
    ${citationsHtml}
  `;

  qaHistory.appendChild(qaItem);
}

// Show status message
function showStatus(element, type, message) {
  element.textContent = message;
  element.className = `status ${type}`;
  element.style.display = message ? 'block' : 'none';
}

// Format markdown (simple version)
function formatMarkdown(text) {
  // Convert headers
  text = text.replace(/### (.*?)$/gm, '<h3>$1</h3>');
  text = text.replace(/## (.*?)$/gm, '<h2>$1</h2>');
  text = text.replace(/# (.*?)$/gm, '<h1>$1</h1>');

  // Convert lists
  text = text.replace(/^- (.*?)$/gm, '<li>$1</li>');
  text = text.replace(/(<li>.*<\/li>)/s, '<ul>$1</ul>');

  // Convert line breaks
  text = text.replace(/\n\n/g, '</p><p>');
  text = '<p>' + text + '</p>';

  // Clean up empty paragraphs
  text = text.replace(/<p>\s*<\/p>/g, '');

  return text;
}

// Print functionality
printBtn.addEventListener('click', () => {
  window.print();
});

function updatePrintPreview() {
  if (!sessionData) {
    printBody.innerHTML = '<p>沒有資料可匯出</p>';
    return;
  }

  const filename = sessionData.filename || 'Audio Notes';
  printTitle.textContent = filename;

  let content = `
    <h2>📝 逐字稿</h2>
    <div style="white-space: pre-wrap; line-height: 1.8; margin-bottom: 30px; padding: 15px; background: #f9f9f9; border-radius: 4px;">
      ${sessionData.transcript}
    </div>

    <h2>📊 重點摘要</h2>
    <div style="margin-bottom: 30px; line-height: 1.8;">
      ${formatMarkdown(sessionData.summary)}
    </div>
  `;

  // Add Q&A history if exists
  const qaItems = qaHistory.children;
  if (qaItems.length > 0) {
    content += '<h2>💬 問答記錄</h2>';
    Array.from(qaItems).forEach((item, index) => {
      const question = item.querySelector('.qa-question').textContent;
      const answer = item.querySelector('.qa-answer').textContent;
      const citations = item.querySelectorAll('.citation');

      content += `
        <div style="margin-bottom: 20px; padding: 15px; border: 1px solid #e0e0e0; border-radius: 4px;">
          <p style="font-weight: 600; color: #667eea; margin-bottom: 10px;">${question}</p>
          <p style="margin-bottom: 10px;">${answer}</p>
      `;

      if (citations.length > 0) {
        content += '<div style="background: #fffbf0; padding: 10px; border-left: 3px solid #ffc107; margin-top: 10px;">';
        content += '<p style="font-size: 0.9em; color: #666; margin-bottom: 5px;">📌 引用來源：</p>';
        citations.forEach(c => {
          content += `<p style="font-style: italic; color: #555; margin: 5px 0;">${c.textContent}</p>`;
        });
        content += '</div>';
      }

      content += '</div>';
    });
  }

  printBody.innerHTML = content;
}

// Auto-focus on question input when switching to Q&A tab
document.querySelector('.tab-btn[data-tab="qa"]').addEventListener('click', () => {
  setTimeout(() => userQuestionInput.focus(), 100);
});
