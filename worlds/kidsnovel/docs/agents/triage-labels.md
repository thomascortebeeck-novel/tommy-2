# Triage Labels — kidsnovel

Five canonical roles. Strings match label names exactly.

| Label | Meaning |
|---|---|
| `needs-triage` | Maintainer must evaluate before anything else |
| `needs-info` | Waiting on reporter for more detail |
| `ready-for-agent` | Fully specified, AFK-ready (an agent can pick it up cold) |
| `ready-for-human` | Needs human implementation (taste / UX / arch decision) |
| `wontfix` | Will not be actioned |

## How the AFK runner uses these

When AFK gets set up, only issues labelled `ready-for-agent` are picked up.
Issues labelled `ready-for-human` (including the final QA issue) are left for you.

## How to create the labels

One-time, from the repo root:

```sh
gh label create needs-triage --color "ededed" --description "Maintainer must evaluate"
gh label create needs-info --color "fbca04" --description "Waiting on reporter"
gh label create ready-for-agent --color "0e8a16" --description "Agent-ready, fully specified"
gh label create ready-for-human --color "1d76db" --description "Needs human (taste, UX, arch)"
gh label create wontfix --color "cccccc" --description "Will not be actioned"
```
