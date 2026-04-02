# Architecture Overview

WhatsApp sales bot: incoming messages are handled in `backend/server.js` (`handleIncomingMessage` → `attachIncomingMessageLogger`).

```
Customer Message
      ↓
Conversation state load (history + collected fields + language hint)
      ↓
OpenAI GPT-4o-mini
      (system prompt: store + product catalog JSON + session “collected” state
       + full message history; model also infers language_detected in its JSON)
      ↓
Structured response parser
      (JSON parse, optional markdown-fence strip — parseShoppingLlmJson)
      ↓
Action handler
      • mergeCollected → update in-memory state
      • sendBotReply → WhatsApp + chat log
      • sendProductImages (when user asks for images and a product is confirmed)
      • writeOrdersArray (when orderComplete + validated fields)
```

## Components (short)

| Stage | Role |
|--------|------|
| **State** | `conversationFlowState` Map: `history`, `collected`, `suggestedProducts`, `language`. |
| **LLM** | `callShoppingConversationLLM` — `gpt-4o-mini`, `max_tokens: 1000`, JSON response format. |
| **Parser** | `stripMarkdownCodeFence` + `parseShoppingLlmJson`. |
| **Actions** | `sendBotReply`, `sendProductImages`, order persistence (same shape as legacy `orders.json`). |

Catalog and store context are built in `buildSystemPrompt` / `buildProductSummaryForPrompt`; store name and website come from `readStoreSettings()`.
