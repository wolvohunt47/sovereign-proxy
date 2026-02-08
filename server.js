const express = require('express');
const bodyParser = require('body-parser');
const axios = require('axios');
const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
require('dotenv').config();
const { validateLicense } = require('./gumroad-validator');

const app = express();
const PORT = process.env.PORT || 3000;

// Setup Logging
const LOG_FILE = path.join(__dirname, 'audit.jsonl');

// Serve Static Demo Files
app.use(express.static('public'));
app.use(bodyParser.json());

// --- 1. The Redaction Engine (Advanced) ---
const PATTERNS = {
    EMAIL: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g,
    CREDIT_CARD: /\b(?:\d{4}[- ]?){3}\d{4}\b/g,
    PHONE: /\b\d{3}[-.]?\d{3}[-.]?\d{4}\b/g,
    SSN: /\b\d{3}-\d{2}-\d{4}\b/g,
    // Add more here (e.g. Names via NLP later)
};

function redactPII(text) {
    let redactedText = text || "";
    const map = {}; 

    // Helper to replace and store
    const replacer = (regex, type) => {
        redactedText = redactedText.replace(regex, (match) => {
            const existingToken = Object.keys(map).find(key => map[key] === match);
            if (existingToken) return existingToken;

            // Increase UUID length from 4 to 8 for production safety
            const token = `[${type}_${uuidv4().slice(0, 8)}]`;
            map[token] = match;
            return token;
        });
    };

    replacer(PATTERNS.EMAIL, 'EMAIL');
    replacer(PATTERNS.CREDIT_CARD, 'CREDIT_CARD');
    replacer(PATTERNS.PHONE, 'PHONE');
    replacer(PATTERNS.SSN, 'SSN');

    return { redactedText, map };
}

// --- 2. The Deanonymizer (The Magic) ---
function restorePII(text, map) {
    let restoredText = text || "";
    // Reverse the map: Find [EMAIL_123] and replace with himanshu@example.com
    for (const [token, originalValue] of Object.entries(map)) {
        // Global replace of the token
        restoredText = restoredText.split(token).join(originalValue);
    }
    return restoredText;
}

// --- 3. Audit Logger ---
function logAudit(requestId, userId, leaksBlocked) {
    if (!leaksBlocked || Object.keys(leaksBlocked).length === 0) return; // Don't log clean requests

    const safeUserId = userId ? String(userId) : 'anon';

    const entry = {
        timestamp: new Date().toISOString(),
        requestId,
        userId: safeUserId.slice(0, 10),
        blocked_items: Object.keys(leaksBlocked).length,
        leak_types: Object.keys(leaksBlocked) 
    };

    fs.appendFile(LOG_FILE, JSON.stringify(entry) + '\n', (err) => {
        if (err) console.error("Logging Error:", err);
    });
}

// --- 4. Auth Middleware ---
const authenticate = async (req, res, next) => {
    try {
        const authHeader = req.headers['authorization'];
        
        // Dev/Test Mode
        if (authHeader === 'Bearer test-key') { 
            req.licenseKey = 'test-key'; 
            return next(); 
        }

        // Production Mode
        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            return res.status(401).json({ error: 'Missing Authorization Header. Format: Bearer <LICENSE_KEY>' });
        }
        
        const parts = authHeader.split(' ');
        if (parts.length !== 2 || !parts[1]) {
            return res.status(401).json({ error: 'Malformed Authorization Header. Missing Key.' });
        }

        const licenseKey = parts[1];
        const isValid = await validateLicense(licenseKey);
        
        if (isValid) {
            req.licenseKey = licenseKey;
            next();
        } else {
            console.warn(`[Auth] Invalid Key Attempt: ${licenseKey.slice(0, 5)}...`);
            res.status(403).json({ error: 'License Key Invalid or Expired.' });
        }
    } catch (error) {
        console.error("[Auth] Middleware Error:", error.message);
        res.status(500).json({ error: "Internal Auth Error" });
    }
};

// --- 5. The Main Handler ---
app.post('/v1/chat/completions', authenticate, async (req, res) => {
    const requestId = uuidv4();
    const { model, messages, stream } = req.body;

    console.log(`[${requestId}] Processing Request...`);

    try {
        // Step A: Redact the Input
        let redactionMap = {};
        const cleanMessages = messages.map(msg => {
            if (msg.role === 'user') {
                const { redactedText, map } = redactPII(msg.content);
                Object.assign(redactionMap, map); // Merge maps
                return { ...msg, content: redactedText };
            }
            return msg;
        });

        // Step B: Log the Block
        logAudit(requestId, req.licenseKey, redactionMap);

        // Step C: Forward to Real OpenAI (or Mock if no key provided)
        let aiResponseText = "";
        
        // Check for User's OpenAI Key in headers (Pass-through)
        // Or use System Key from .env
        const openAIKey = req.headers['x-openai-key'] || process.env.OPENAI_API_KEY;

        if (openAIKey && openAIKey.startsWith('sk-')) {
            try {
                // REAL CALL
                const response = await axios.post('https://api.openai.com/v1/chat/completions', {
                    model, messages: cleanMessages, stream: false
                }, {
                    headers: { 'Authorization': `Bearer ${openAIKey}`, 'Content-Type': 'application/json' }
                });
                aiResponseText = response.data.choices[0].message.content;
            } catch (openaiErr) {
                // Return actual OpenAI error to user gracefully
                console.error("[OpenAI] API Error:", openaiErr.response ? openaiErr.response.data : openaiErr.message);
                return res.status(openaiErr.response ? openaiErr.response.status : 502).json({
                    error: "Upstream (OpenAI) Error",
                    details: openaiErr.response ? openaiErr.response.data : openaiErr.message
                });
            }
        } else {
            // MOCK CALL (For Demo/Testing)
            aiResponseText = `This is a secure response. I received your message about ${cleanMessages[cleanMessages.length-1].content}. I processed it safely.`;
        }

        // Step D: Restore PII (Deanonymize) - UNLESS "X-Raw-Output" header is present (for Debugging/Demo)
        let finalResponseText = aiResponseText;
        if (req.headers['x-raw-output'] !== 'true') {
            finalResponseText = restorePII(aiResponseText, redactionMap);
        } else {
            // In Raw Mode, we append the Redaction Map to the response for visibility
            console.log(`[${requestId}] Raw Mode Active. Skipping Deanonymization.`);
        }

        // Step E: Send back to User
        const responseBody = {
            id: "chatcmpl-" + requestId,
            object: "chat.completion",
            created: Date.now(),
            model: model,
            choices: [{
                index: 0,
                message: { role: "assistant", content: finalResponseText },
                finish_reason: "stop"
            }],
            usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 }
        };

        res.json(responseBody);

    } catch (error) {
        console.error(`[${requestId}] Error:`, error.message);
        res.status(500).json({ error: "Proxy Error", details: error.message });
    }
});

app.listen(PORT, () => {
    console.log(`🔒 Sovereign Proxy v1.0 (Enterprise) running on port ${PORT}`);
});
