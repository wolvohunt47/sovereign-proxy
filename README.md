# Sovereign Proxy (MVP)

A reverse-proxy that sanitizes PII (Personally Identifiable Information) from OpenAI/LLM API requests before they leave your infrastructure.

## Features
- **PII Redaction:** Automatically detects and replaces Credit Cards, Emails, and Phone Numbers with tokens (e.g., `[EMAIL_1]`).
- **Audit Logging:** Logs all sanitized requests for compliance.
- **Pass-through:** Forwards the cleaned request to OpenAI and returns the response.

## Setup

1. **Install Dependencies:**
   ```bash
   npm install
   ```

2. **Environment Variables:**
   Copy `.env.example` to `.env` and set your OpenAI Key (optional, for testing passthrough).
   ```bash
   cp .env.example .env
   ```

3. **Run:**
   ```bash
   npm run dev
   ```

## Usage

Point your LLM client (e.g., LangChain, curl) to this proxy instead of `https://api.openai.com`.

**Example Request:**
```bash
curl http://localhost:3000/v1/chat/completions \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer sk-..." \
  -d '{
    "model": "gpt-3.5-turbo",
    "messages": [{"role": "user", "content": "My email is himanshu@example.com, can you summarize this?"}]
  }'
```

**What the Proxy Sends to OpenAI:**
`"My email is [EMAIL_1], can you summarize this?"`

**What is Logged:**
Original request, Redacted request, Timestamp, IP.
