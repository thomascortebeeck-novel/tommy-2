# WhatsApp Integration

Goal: feed real WhatsApp message history into the personality reference so AI drafts match how I *actually* write, not just how I described the way I write.

There is no first-party WhatsApp connector for Claude chat today. Three practical paths, ordered from cleanest to most powerful.

---

## Path 1 — Manual export (recommended for voice calibration)

Cleanest, no infrastructure, no third-party trust. Best fit for the goal of "help Claude understand my style."

### Steps

1. On phone, open WhatsApp.
2. Open a chat that shows a representative side of my voice (work message to a client, casual to Julissa, technical to a peer in Dutch / English / French).
3. Tap contact / group name → **Export Chat** → **Without Media**.
4. WhatsApp emails a `.txt` file. Save it.
5. Drop the file into `whatsapp-exports/` in this project.
6. **Strip the other person's lines** before committing. Only my side. See `whatsapp-exports/README.md` for the cleanup pattern.
7. In the AI prompt, reference: *"Use voice samples in whatsapp-exports/ for cadence calibration."*

### Privacy note
The other people in those chats didn't agree to have their messages run through AI. Stripping their lines before saving sidesteps it cleanly. Don't skip this step.

### Suggested sample mix
- 1 client / work message (professional register)
- 1 casual chat with Julissa or close friends (informal register)
- 1 technical thread with a peer (builder register)
- 1 Dutch chat (Belgian register)
- Optional: 1 French chat (NL/FR market texture)

Five short exports give the kit enough range without becoming a giant dump.

---

## Path 2 — WhatsApp Channel Plugin for Claude Code

Not for chat-history reading. For *remote-driving* Claude Code from anywhere via WhatsApp. Worth knowing it exists if I want to fire prompts from the phone.

### Install

```
claude plugin marketplace add Rich627/whatsapp-claude-plugin
claude plugin install whatsapp@whatsapp-claude-plugin
```

Then in Claude Code:
```
/whatsapp:configure <my-phone-number>
```

Pair like adding WhatsApp to a new laptop (scan QR via linked-device flow).

### What this gives me
- Send prompts to a running Claude Code session from WhatsApp.
- Voice transcription built in.
- Tool-approval relay (approve destructive ops from the phone).

### What this does NOT give me
- Access to my WhatsApp message history.
- Any connection to Claude chat (this is Claude Code only).

### Privacy note
Once paired, Claude Code has linked-device-level access to incoming messages on that number. Fine if I control the machine, worth knowing.

---

## Path 3 — Third-party MCPs (skip for personal use)

Servers like Wassenger, EZContact, Composio expose WhatsApp through MCP. All built around the **WhatsApp Business API**, meaning a business phone number, not personal WhatsApp. Wrong fit for "read my personal history." Park this until KidsNovel or AI Web Atelier needs a business comms layer.

Open-source bridge `lharries/whatsapp-mcp` does work on personal WhatsApp via WhatsApp Web, but:
- DIY (run a local Go bridge, scan QR)
- Grey area on Meta's ToS
- Read access to *all* personal chats handed to an OSS project

Not worth it for this goal. If I ever want it, the install instructions are on the GitHub repo.

---

## Decision tree

| I want to… | Use |
| --- | --- |
| Calibrate AI to my writing voice | Path 1 (manual export) |
| Fire prompts at Claude Code from my phone | Path 2 (plugin) |
| Build a business comms automation | Path 3 (third-party MCP) |
| Read all personal chat history into AI | Skip. Privacy cost too high. |

---

## Next steps in this project

1. Export 3 to 5 chats per Path 1.
2. Clean them per `whatsapp-exports/README.md`.
3. Add a "Voice samples" reference line in `PERSONALITY.md` section 11 once samples are in.
4. (Optional) Test calibration: ask Claude to draft a post using kit + samples, compare to a draft using kit alone. The delta tells me whether samples helped.
