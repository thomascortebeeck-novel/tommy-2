# whatsapp-exports

Drop cleaned WhatsApp `.txt` exports here for voice calibration.

## Cleanup pattern

Raw WhatsApp export line shape:
```
[28/05/2026, 14:32:11] Thomas Cortebeeck: I'll wire it into the dbt model tonight
[28/05/2026, 14:33:02] Jeroen: nice
```

Steps:
1. Keep only **my** lines (the ones with my name after the timestamp).
2. Strip timestamps and the `Thomas Cortebeeck:` prefix.
3. Save as `<context>-<lang>.txt` (e.g. `client-en.txt`, `julissa-nl.txt`, `peer-tech.txt`).

Cleaned line shape:
```
I'll wire it into the dbt model tonight
```

## What good samples look like

- 5 to 30 lines per file
- One register per file (don't mix client + casual in one)
- At least one Dutch file if I write Dutch regularly to that person
- Skip one-word replies ("ok", "yes", "👍"); keep the substantive ones

## Filename convention

```
client-en.txt
client-nl.txt
julissa-mixed.txt
peer-tech.txt
casual-nl.txt
```

## DO NOT commit

- Other people's messages
- Phone numbers, addresses or anything identifying third parties
- Anything covered by NDA or client confidentiality

If in doubt, leave it out. The kit gets better with 50 clean lines than 500 messy ones.
