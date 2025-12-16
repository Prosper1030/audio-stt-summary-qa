require('dotenv').config();
const express = require('express');
const multer = require('multer');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const OpenAI = require('openai');
const ffmpeg = require('fluent-ffmpeg');
const ffmpegInstaller = require('@ffmpeg-installer/ffmpeg');

// Set ffmpeg path
ffmpeg.setFfmpegPath(ffmpegInstaller.path);

const app = express();
const PORT = process.env.PORT || 3000;

// Initialize OpenAI
const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static('public'));

// Create uploads directory if it doesn't exist
const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadsDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, uniqueSuffix + '-' + file.originalname);
  }
});

const upload = multer({
  storage: storage,
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const allowedExts = ['.mp3', '.wav', '.m4a', '.mp4', '.mpeg', '.mpga', '.webm'];

    console.log('File upload attempt:', {
      filename: file.originalname,
      mimetype: file.mimetype,
      extension: ext
    });

    if (allowedExts.includes(ext)) {
      return cb(null, true);
    } else {
      cb(new Error('Only audio/video files (mp3, wav, m4a, mp4) are allowed!'));
    }
  },
  limits: { fileSize: 100 * 1024 * 1024 } // 100MB limit (will be processed before sending to OpenAI)
});

// Store sessions in memory (in production, use a database)
const sessions = new Map();

// Helper function to extract audio from video
function extractAudioFromVideo(videoPath) {
  return new Promise((resolve, reject) => {
    const outputPath = videoPath.replace(path.extname(videoPath), '-audio.mp3');

    console.log('Extracting audio from video...');
    ffmpeg(videoPath)
      .output(outputPath)
      .audioCodec('libmp3lame')
      .audioBitrate('128k')
      .noVideo()
      .on('end', () => {
        console.log('Audio extraction completed');
        resolve(outputPath);
      })
      .on('error', (err) => {
        console.error('Error extracting audio:', err);
        reject(err);
      })
      .run();
  });
}

// Helper function to check if file is video
function isVideoFile(filename) {
  const videoExtensions = ['.mp4', '.avi', '.mov', '.mkv', '.webm', '.mpeg'];
  const ext = path.extname(filename).toLowerCase();
  return videoExtensions.includes(ext);
}

// Helper function to compress audio if file is too large
function compressAudio(inputPath) {
  return new Promise((resolve, reject) => {
    const outputPath = inputPath.replace(path.extname(inputPath), '-compressed.mp3');

    console.log('Compressing audio to reduce file size...');
    ffmpeg(inputPath)
      .output(outputPath)
      .audioCodec('libmp3lame')
      .audioBitrate('64k') // Lower bitrate for smaller size
      .audioFrequency(16000) // Lower sample rate (sufficient for speech)
      .on('end', () => {
        console.log('Audio compression completed');
        resolve(outputPath);
      })
      .on('error', (err) => {
        console.error('Error compressing audio:', err);
        reject(err);
      })
      .run();
  });
}

// POST /api/upload - Upload audio file and process
app.post('/api/upload', upload.single('audio'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    console.log('File uploaded:', req.file.filename);

    let audioPath = req.file.path;
    let extractedAudioPath = null;
    let compressedAudioPath = null;

    // Step 0: Extract audio if it's a video file
    if (isVideoFile(req.file.filename)) {
      console.log('Video file detected, extracting audio...');
      try {
        extractedAudioPath = await extractAudioFromVideo(req.file.path);
        audioPath = extractedAudioPath;
      } catch (error) {
        throw new Error('Failed to extract audio from video: ' + error.message);
      }
    }

    // Step 0.5: Compress audio if file is too large (>20MB)
    const fileStats = fs.statSync(audioPath);
    const fileSizeInMB = fileStats.size / (1024 * 1024);
    console.log(`Audio file size: ${fileSizeInMB.toFixed(2)} MB`);

    if (fileSizeInMB > 20) {
      console.log('File is too large for OpenAI API, compressing...');
      try {
        compressedAudioPath = await compressAudio(audioPath);
        audioPath = compressedAudioPath;
        const newStats = fs.statSync(audioPath);
        console.log(`Compressed file size: ${(newStats.size / (1024 * 1024)).toFixed(2)} MB`);
      } catch (error) {
        throw new Error('Failed to compress audio: ' + error.message);
      }
    }

    // Step 1: Transcribe audio using Whisper
    console.log('Starting transcription...');
    const transcription = await openai.audio.transcriptions.create({
      file: fs.createReadStream(audioPath),
      model: 'whisper-1',
      response_format: 'verbose_json',
    });

    const transcript = transcription.text;
    console.log('Transcription completed. Length:', transcript.length);

    // Step 2: Correct transcript using GPT
    console.log('Correcting transcript...');
    const correctionPrompt = `請修正以下語音轉文字的逐字稿：
1. 去除口語贅字（例如：呃、那個、嗯等）
2. 加上適當的標點符號
3. 進行合理的分段
4. 保持原意不變

逐字稿：
${transcript}

請直接輸出修正後的文稿，不需要其他說明。`;

    const correctionResponse = await openai.chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [{ role: 'user', content: correctionPrompt }],
      temperature: 0.3,
    });

    const correctedTranscript = correctionResponse.choices[0].message.content;
    console.log('Transcript corrected');

    // Step 3: Generate summary
    console.log('Generating summary...');
    const summaryPrompt = `請根據以下文稿，產生：
1. 條列重點（3-7 點，每點簡潔明確）
2. 段落摘要（2-3 段，完整描述主要內容）

文稿：
${correctedTranscript}

請以以下格式回覆：
### 條列重點
- [重點1]
- [重點2]
...

### 段落摘要
[摘要段落1]

[摘要段落2]`;

    const summaryResponse = await openai.chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [{ role: 'user', content: summaryPrompt }],
      temperature: 0.5,
    });

    const summary = summaryResponse.choices[0].message.content;
    console.log('Summary generated');

    // Step 4: Generate predicted questions
    console.log('Generating predicted questions...');
    const questionsPrompt = `根據以下文稿內容，預測 5-10 個可能的問題，並提供簡短答案或方向提示。

文稿：
${correctedTranscript}

請以以下 JSON 格式回覆（只輸出 JSON，不要其他文字）：
[
  {
    "question": "問題內容",
    "hint": "簡短答案或方向提示"
  }
]`;

    const questionsResponse = await openai.chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [{ role: 'user', content: questionsPrompt }],
      temperature: 0.7,
      response_format: { type: "json_object" }
    });

    let predictedQuestions = [];
    try {
      const questionsContent = questionsResponse.choices[0].message.content;
      const parsed = JSON.parse(questionsContent);
      predictedQuestions = parsed.questions || parsed;
    } catch (e) {
      console.error('Failed to parse questions JSON:', e);
      predictedQuestions = [
        { question: "這段內容的主要重點是什麼？", hint: "請參考摘要部分" }
      ];
    }

    console.log('Predicted questions generated');

    // Create session
    const sessionId = Date.now().toString();
    sessions.set(sessionId, {
      transcript: correctedTranscript,
      originalTranscript: transcript,
      summary: summary,
      predictedQuestions: predictedQuestions,
      qaHistory: [],
      filename: req.file.originalname,
      createdAt: new Date(),
    });

    // Clean up uploaded files
    if (fs.existsSync(req.file.path)) {
      fs.unlinkSync(req.file.path);
    }
    if (extractedAudioPath && fs.existsSync(extractedAudioPath)) {
      fs.unlinkSync(extractedAudioPath);
    }
    if (compressedAudioPath && fs.existsSync(compressedAudioPath)) {
      fs.unlinkSync(compressedAudioPath);
    }

    res.json({
      sessionId,
      transcript: correctedTranscript,
      summary,
      predictedQuestions,
    });

  } catch (error) {
    console.error('Error processing audio:', error);

    // Clean up files on error
    if (req.file && fs.existsSync(req.file.path)) {
      fs.unlinkSync(req.file.path);
    }
    if (extractedAudioPath && fs.existsSync(extractedAudioPath)) {
      fs.unlinkSync(extractedAudioPath);
    }
    if (compressedAudioPath && fs.existsSync(compressedAudioPath)) {
      fs.unlinkSync(compressedAudioPath);
    }

    res.status(500).json({
      error: 'Failed to process audio',
      details: error.message
    });
  }
});

// POST /api/qa - Ask a question
app.post('/api/qa', async (req, res) => {
  try {
    const { sessionId, question } = req.body;

    if (!sessionId || !question) {
      return res.status(400).json({ error: 'Missing sessionId or question' });
    }

    const session = sessions.get(sessionId);
    if (!session) {
      return res.status(404).json({ error: 'Session not found' });
    }

    console.log('Processing Q&A for session:', sessionId);

    // Use GPT to answer based on transcript and summary
    const qaPrompt = `你是一個問答助手。根據以下文稿內容和摘要來回答使用者的問題。

文稿：
${session.transcript}

摘要：
${session.summary}

使用者問題：${question}

請提供：
1. 完整的回答
2. 引用的原文段落（從文稿中找出相關的句子或段落）

以以下 JSON 格式回覆（只輸出 JSON）：
{
  "answer": "你的回答",
  "citations": ["引用的原文句子1", "引用的原文句子2"]
}`;

    const qaResponse = await openai.chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [{ role: 'user', content: qaPrompt }],
      temperature: 0.4,
      response_format: { type: "json_object" }
    });

    const result = JSON.parse(qaResponse.choices[0].message.content);

    // Save to QA history
    const qaEntry = {
      question,
      answer: result.answer,
      citations: result.citations || [],
      timestamp: new Date(),
    };
    session.qaHistory.push(qaEntry);

    res.json(qaEntry);

  } catch (error) {
    console.error('Error in Q&A:', error);
    res.status(500).json({
      error: 'Failed to process question',
      details: error.message
    });
  }
});

// GET /api/session/:id - Get session data
app.get('/api/session/:id', (req, res) => {
  const session = sessions.get(req.params.id);
  if (!session) {
    return res.status(404).json({ error: 'Session not found' });
  }

  res.json({
    transcript: session.transcript,
    summary: session.summary,
    predictedQuestions: session.predictedQuestions,
    qaHistory: session.qaHistory,
    filename: session.filename,
    createdAt: session.createdAt,
  });
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
