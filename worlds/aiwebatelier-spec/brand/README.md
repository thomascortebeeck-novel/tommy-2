# personality-branding

Personal brand kit + voice calibration setup for AI-assisted content (LinkedIn, blog, newsletter, replies, any personalized output).

## Files

- **[PERSONALITY.md](PERSONALITY.md)** — the voice kit. Voice rules, content pillars, post archetypes, pre-publish checklist, annotated example. Drop into any AI tool as project knowledge.
- **[design-system/](design-system/)** — the **visual** kit ("Studio Human"). Colour, type, motion, components, logo, plus paste-ready tokens. Start at [`design-system/DESIGN-SYSTEM.md`](design-system/DESIGN-SYSTEM.md). PERSONALITY = how it sounds; design-system = how it looks.
- **[style-references/](style-references/)** — swipe files: analysed style breakdowns of writers Thomas follows, with a steal-vs-leave mapping against PERSONALITY.md. Start with [`style-references/magali-de-reu.md`](style-references/magali-de-reu.md).
- **[WHATSAPP-INTEGRATION.md](WHATSAPP-INTEGRATION.md)** — how to feed real message history into the kit for voice calibration. Three paths, ranked.
- **[whatsapp-exports/](whatsapp-exports/)** — cleaned chat exports used as voice samples. See `whatsapp-exports/README.md` for the cleanup pattern.

## Quick start

1. Upload `PERSONALITY.md` to a Claude Project (or paste at the top of a chat).
2. Brief: *"Using my personality kit, draft a LinkedIn post about [topic]. Archetype A from section 06."*
3. Run output through the pre-publish checklist in section 10.
4. When a post lands well, copy the opener into section 11. When something flops, add a rule that prevents it.

## Workflow notes

- The kit is a sparring partner, not a constitution. Override anything that doesn't fit a specific draft.
- For voice calibration beyond the rules, export 3 to 5 WhatsApp chats per `WHATSAPP-INTEGRATION.md` Path 1 and drop them in `whatsapp-exports/`.
- For remote-driving Claude Code from WhatsApp, see Path 2 in the integration doc.
