# Email reply — how the system works (slide 4 in detail) + two remaining asks

> Note: I don't send email (admin-only rule) — this is ready to paste and send.
> Replaces `EMAIL-REQUEST-PACKAGES.md` (its two asks are folded in at the end).

---

**Subject:** RE: Fonts, video remarks — and how the localization engine works

Dear Peter,

Thank you for the font package and for the team's review — both very helpful.

**The remarks are clear and fixable.** The point about the Russian text
running over more lines than the original is a fair one; that is already
corrected: headlines and body text are now automatically fitted to occupy the
same space as the English original, so each language keeps the layout your
designers intended. Updated videos are attached.

## How it works (the detail behind slide 4)

The short version: **we no longer edit the finished videos — we re-render them
from your own After Effects projects, with only the text changed.** The
design, animation, footage and audio are never touched, so a localized video
is the original video, in another language.

Five steps, and what runs each one:

**1. Reading your project.** A script opens your master After Effects file and
lists every text layer it contains — what it says, in which font, size and
position. This replaces a designer clicking through hundreds of layers, and it
never misses one.
*Tool: Adobe After Effects, driven by a script instead of by hand.*

**2. Preparing the translations.** The English text is exported into a simple
workbook per language. Our AI assistant (Claude, by Anthropic) prepares a
first draft of each translation, and **your team reviews and approves** it.
Nothing is published on an AI translation alone — the approved text is what
gets used.
*Tool: AI drafting + your approval, in a plain spreadsheet-style file.*

**3. Creating the language version of the project.** A second script takes
your approved text and produces a language version of your After Effects
project: text replaced, bold/light styling preserved, and headlines
automatically resized when a language runs longer than English, so the layout
stays as designed. You receive these project files too — they are normal
After Effects projects your designers can open and edit.
*Tool: After Effects scripting.*

**4. Rendering.** After Effects renders the video from your original design
(using the "render engine" mode, so it runs unattended — no one sitting at a
screen), and the video is packaged into a final MP4 with the original
soundtrack, in the same quality settings as your masters.
*Tools: After Effects render engine + ffmpeg, the standard video encoder.*

**5. Automatic quality control.** Every rendered video is compared with the
approved original, frame by frame. Outside the areas where the text changed,
the two must be identical; the check also verifies length, frame rate and
audio. A video that does not pass is not delivered — it goes back for
correction. This is what lets us stand behind 3,216 videos rather than
spot-checking a sample.
*Tool: an automated comparison script; results reviewed by us.*

**Where the AI helps, and where it does not.** The AI (Claude) does the
*thinking* work: mapping your projects, drafting translations for your review,
diagnosing anything the quality check flags, and building and maintaining the
automation itself. The *repetitive* work — replace text, render, encode,
check, name, deliver — is done by deterministic automation: same input, same
result, every time. In other words: the AI sets it up and watches it; the
machine does the 3,216 repetitions.

**What this means for Wolf Oil.** There is nothing for your team to install,
run or maintain. You provide the master projects and approve translations; you
receive the finished MP4s and the editable After Effects project per language.
The engine stays with us as a managed service, so future copy changes or extra
languages are simply re-runs.

## Two things we still need

1. **A legacy icon folder.** All Champion product-display projects reference
   one 2024 asset folder that wasn't part of the folders you shared:
   `Anna Tyo\STUDIO FOLDER 2022\FAIRS & EVENTS\AMF 2024\WL-CH_Interactive
   screen content_1372801503\CH_AMF_Interactive Product Display_1463305303\
   motion graphics\_links`
   It contains the small vector icons used by the animated elements (for
   example `CH_icon-ev.ai`, the rotating disc in the E-Pulse videos). In the
   attached versions that element is a temporary reconstruction; with the
   original file it renders natively.

2. **A Cyrillic font for Russian.** Geogrotesque has no Cyrillic characters,
   so Russian currently uses a close-matching substitute. If your brand team
   has a preferred Cyrillic typeface (or a Geogrotesque Cyrillic licence),
   we'll switch to it — we'd rather follow your brand guidelines than choose
   for you.

Happy to walk your team through any of the above on a call.

Best regards,
Thomas Cortebeeck
thomas@novel-experience.com
